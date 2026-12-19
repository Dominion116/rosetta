import { describe, expect, it } from "vitest";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  adler32,
  analyseSamples,
  compareBytes,
  computeChecksum,
  crc16Arc,
  crc16CcittFalse,
  crc16Modbus,
  crc32,
  leafAtPath,
  parseFile,
  ParseError,
  rootField,
  scoreFrom,
  shouldKeepPatch,
  sum8,
  writeParsed,
  xor8,
  type Rdl,
} from "../src/engine";

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function u16le(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff];
}
function u32le(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}
function i16le(v: number): number[] {
  return u16le(v < 0 ? v + 0x10000 : v);
}

function expectParseError(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ParseError);
    expect((error as ParseError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ParseError ${code}`);
}

const ROUNDTRIP_RDL: Rdl = {
  rdl: 1,
  endian: "le",
  root: {
    type: "struct",
    fields: [
      { name: "magic", type: "const", hex: "CAFE" },
      { name: "version", type: "int", bits: 16 },
      { name: "count", type: "int", bits: 16, derived: { countOf: "readings" } },
      { name: "nameLen", type: "int", bits: 8, derived: { lengthOf: "name" } },
      { name: "name", type: "text", encoding: "ascii", length: "nameLen" },
      {
        name: "readings",
        type: "array",
        count: "count",
        item: {
          type: "struct",
          fields: [
            { name: "time", type: "time", bits: 32, epoch: "unix-s" },
            { name: "temperature", type: "int", bits: 16, signed: true, scale: 0.01, unit: "°C" },
            { name: "humidity", type: "int", bits: 8, unit: "%" },
          ],
        },
      },
      { name: "crc", type: "checksum", algorithm: "crc32", from: "start", to: "crc" },
    ],
  },
};

function makeRoundtripFile(device: string, readings: { time: number; temp: number; hum: number }[]): Uint8Array {
  const body: number[] = [...ascii("CAFE").slice(0, 0), 0xca, 0xfe, ...u16le(2), ...u16le(readings.length), device.length, ...ascii(device)];
  for (const r of readings) {
    body.push(...u32le(r.time), ...i16le(r.temp), r.hum);
  }
  const crc = crc32(Uint8Array.from(body));
  return Uint8Array.from([...body, ...u32le(crc)]);
}

describe("checksums", () => {
  const input = ascii("123456789");
  it("matches published test vectors", () => {
    expect(crc32(input)).toBe(0xcbf43926);
    expect(adler32(input)).toBe(0x091e01de);
    expect(crc16CcittFalse(input)).toBe(0x29b1);
    expect(crc16Modbus(input)).toBe(0x4b37);
    expect(crc16Arc(input)).toBe(0xbb3d);
    expect(sum8(input)).toBe(0xdd);
    expect(xor8(input)).toBe(0x31);
  });
  it("dispatches by algorithm name", () => {
    expect(computeChecksum("crc32", input)).toBe(0xcbf43926);
    expect(computeChecksum("crc16-ccitt-false", input)).toBe(0x29b1);
    expect(computeChecksum("xor8", input)).toBe(0x31);
  });
});

describe("RDL engine roundtrip", () => {
  const file = makeRoundtripFile("STN-04A", [
    { time: 1561975200, temp: 2341, hum: 58 },
    { time: 1561976100, temp: 2318, hum: 60 },
  ]);

  it("parses derived fields and scaled values while keeping the raw integer", () => {
    const parsed = parseFile(ROUNDTRIP_RDL, file);
    const count = leafAtPath(parsed, "count");
    const nameLen = leafAtPath(parsed, "nameLen");
    const temp = leafAtPath(parsed, "readings[0].temperature");
    expect(count?.value).toBe(2n);
    expect(nameLen?.value).toBe(7n);
    expect(temp?.value).toBe(2341n);
    expect(temp?.numeric).toBe(23.41);
    expect(temp?.display).toBe("23.41 °C");
    expect(leafAtPath(parsed, "name")?.display).toBe("STN-04A");
    expect(leafAtPath(parsed, "readings[0].time")?.display).toBe("2019-07-01T10:00:00Z");
  });

  it("rebuilds the file byte for byte", () => {
    const parsed = parseFile(ROUNDTRIP_RDL, file);
    const rebuilt = writeParsed(parsed);
    expect(compareBytes(file, rebuilt)).toBeNull();
  });

  it("recalculates derived fields instead of copying the stored value", () => {
    const parsed = parseFile(ROUNDTRIP_RDL, file);
    const count = leafAtPath(parsed, "count");
    if (count) count.value = 999n;
    expect(compareBytes(file, writeParsed(parsed))).toBeNull();
  });

  it("rejects a deliberately wrong derived relation", () => {
    const wrong: Rdl = structuredClone(ROUNDTRIP_RDL);
    const root = wrong.root;
    if (root.type !== "struct") throw new Error("root");
    const count = root.fields.find((f) => f.name === "count");
    if (count?.type !== "int") throw new Error("count");
    count.derived = { countOf: "readings", add: 1 };
    expectParseError(() => parseFile(wrong, file), "derived_mismatch");
  });

  it("rejects a checksum that does not match", () => {
    const bad = file.slice();
    bad[bad.length - 1] ^= 0xff;
    expectParseError(() => parseFile(ROUNDTRIP_RDL, bad), "checksum_mismatch");
  });

  it("rejects a wrong constant, trailing bytes, truncation and empty input", () => {
    const badMagic = file.slice();
    badMagic[0] = 0;
    expectParseError(() => parseFile(ROUNDTRIP_RDL, badMagic), "const_mismatch");
    expectParseError(() => parseFile(ROUNDTRIP_RDL, Uint8Array.from([...file, 0])), "trailing_bytes");
    expectParseError(() => parseFile(ROUNDTRIP_RDL, file.slice(0, 5)), "truncated");
    expectParseError(() => parseFile(ROUNDTRIP_RDL, new Uint8Array()), "truncated");
  });
});

describe("exactness details (PRD 7.3)", () => {
  it("keeps float raw bits, including NaN payloads and negative zero", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: {
        type: "struct",
        fields: [
          { name: "nan", type: "float", bits: 32 },
          { name: "negZero", type: "float", bits: 64 },
        ],
      },
    };
    const bytes = Uint8Array.from([0x01, 0x00, 0xc0, 0x7f, 0, 0, 0, 0, 0, 0, 0, 0x80]);
    const parsed = parseFile(rdl, bytes);
    expect(compareBytes(bytes, writeParsed(parsed))).toBeNull();
    expect(leafAtPath(parsed, "negZero")?.display).toBe("-0");
  });

  it("uses BigInt for 64-bit integers", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "big", type: "int", bits: 64 }] },
    };
    const value = 9007199254740993n;
    const bytes = new Uint8Array(8);
    let v = value;
    for (let i = 0; i < 8; i++) {
      bytes[i] = Number(v & 0xffn);
      v >>= 8n;
    }
    const parsed = parseFile(rdl, bytes);
    expect(leafAtPath(parsed, "big")?.value).toBe(value);
    expect(compareBytes(bytes, writeParsed(parsed))).toBeNull();
  });

  it("fails on text that does not decode cleanly, and never uses a replacement character", () => {
    const asciiRdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "text", type: "text", encoding: "ascii", length: 2 }] },
    };
    expectParseError(() => parseFile(asciiRdl, Uint8Array.from([0x41, 0xff])), "text_decode");
    const utf8Rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "text", type: "text", encoding: "utf8", length: 2 }] },
    };
    expectParseError(() => parseFile(utf8Rdl, Uint8Array.from([0xc3, 0x28])), "text_decode");
  });

  it("fails on non-zero padding", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "pad", type: "pad", length: 3 }] },
    };
    expect(compareBytes(Uint8Array.from([0, 0, 0]), writeParsed(parseFile(rdl, Uint8Array.from([0, 0, 0]))))).toBeNull();
    expectParseError(() => parseFile(rdl, Uint8Array.from([0, 1, 0])), "pad_not_zero");
  });

  it("fails clearly when a switch has no matching case", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: {
        type: "struct",
        fields: [
          { name: "kind", type: "int", bits: 8 },
          {
            name: "body",
            type: "switch",
            on: "kind",
            cases: { "1": { type: "struct", fields: [{ name: "a", type: "int", bits: 16 }] } },
          },
        ],
      },
    };
    expectParseError(() => parseFile(rdl, Uint8Array.from([2, 0, 0])), "switch_no_case");
    const parsed = parseFile(rdl, Uint8Array.from([1, 0x34, 0x12]));
    expect(leafAtPath(parsed, "body.a")?.value).toBe(0x1234n);
    expect(compareBytes(Uint8Array.from([1, 0x34, 0x12]), writeParsed(parsed))).toBeNull();
  });

  it("handles shared exponent scaling from another field", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: {
        type: "struct",
        fields: [
          { name: "exp", type: "int", bits: 8, signed: true },
          { name: "value", type: "int", bits: 32, signed: true, scaleExp: { field: "exp", bias: -32 } },
        ],
      },
    };
    const bytes = Uint8Array.from([28, 0x00, 0x10, 0x00, 0x00]);
    const parsed = parseFile(rdl, bytes);
    const value = leafAtPath(parsed, "value");
    expect(value?.value).toBe(4096n);
    expect(value?.numeric).toBe(256);
    expect(compareBytes(bytes, writeParsed(parsed))).toBeNull();
  });
});

describe("limits and hostile descriptions", () => {
  it("rejects files over 1 MB, arrays over 100,000 items and nesting deeper than 8", () => {
    const tiny: Rdl = { rdl: 1, endian: "le", root: { type: "struct", fields: [{ name: "x", type: "unknown", length: "toEnd" }] } };
    expectParseError(() => parseFile(tiny, new Uint8Array(1024 * 1024 + 1)), "file_too_large");
    const hugeArray: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "items", type: "array", count: 100001, item: { type: "int", bits: 8 } }] },
    };
    expectParseError(() => parseFile(hugeArray, new Uint8Array(10)), "max_items");
    let deep: Rdl["root"] = { type: "struct", fields: [{ name: "leaf", type: "int", bits: 8 }] };
    for (let i = 0; i < 10; i++) deep = { type: "struct", fields: [{ name: `s${i}`, ...deep }] };
    expectParseError(() => parseFile({ rdl: 1, endian: "le", root: deep }, Uint8Array.from([1])), "max_depth");
  });

  it("turns random bytes into parse errors, never crashes", () => {
    let seed = 12345;
    for (let i = 0; i < 50; i++) {
      const bytes = new Uint8Array(64);
      for (let j = 0; j < bytes.length; j++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        bytes[j] = seed >>> 24;
      }
      try {
        parseFile(ROUNDTRIP_RDL, bytes);
      } catch (error) {
        expect(error).toBeInstanceOf(ParseError);
      }
    }
  });
});

describe("evidence rules (PRD 5.2 and 5.3)", () => {
  it("marks raw unknown bytes E0 and long constants E0 unless readable text", () => {
    const unknownRdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "raw", type: "unknown", length: 4 }] },
    };
    const a = analyseSamples(unknownRdl, [
      { name: "a", bytes: Uint8Array.from([1, 2, 3, 4]) },
      { name: "b", bytes: Uint8Array.from([5, 6, 7, 8]) },
    ]);
    expect(a.evidenceByPath.raw).toBe("unexplained");

    const longConst: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "c", type: "const", hex: "01".repeat(20) }] },
    };
    const bytes = Uint8Array.from(Array(20).fill(1));
    expect(analyseSamples(longConst, [{ name: "a", bytes }, { name: "b", bytes }]).evidenceByPath.c).toBe("unexplained");

    const readable: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "c", type: "const", hex: Buffer.from("ROSETTA READABLE CONST").toString("hex") }] },
    };
    const text = ascii("ROSETTA READABLE CONST");
    expect(analyseSamples(readable, [{ name: "a", bytes: text }, { name: "b", bytes: text }]).evidenceByPath.c).toBe("consistent");
  });

  it("marks a run of more than 16 plain u8 values E0 unless anchored", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: [{ name: "run", type: "array", count: 20, item: { type: "int", bits: 8 } }] },
    };
    const bytes = Uint8Array.from(Array.from({ length: 20 }, (_, i) => i + 1));
    const plain = analyseSamples(rdl, [{ name: "a", bytes }]);
    expect(plain.evidenceByPath.run).toBe("unexplained");
    expect(plain.evidenceByPath["run[0]"]).toBe("unexplained");
    const anchored = analyseSamples(rdl, [{ name: "a", bytes }], [{ sample: 0, value: "7" }]);
    expect(anchored.evidenceByPath["run[6]"]).toBe("anchored");
    expect(anchored.evidenceByPath["run[0]"]).toBe("consistent");
  });

  it("marks a derived relation E1 when its value is the same in every sample, and E3 when values differ", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: {
        type: "struct",
        fields: [
          { name: "count", type: "int", bits: 8, derived: { countOf: "items" } },
          { name: "items", type: "array", count: "count", item: { type: "int", bits: 16 } },
        ],
      },
    };
    const same = Uint8Array.from([2, 1, 0, 2, 0]);
    const sameResult = analyseSamples(rdl, [
      { name: "a", bytes: same },
      { name: "b", bytes: same },
    ]);
    expect(sameResult.evidenceByPath.count).toBe("consistent");

    const other = Uint8Array.from([3, 1, 0, 2, 0, 3, 0]);
    const diffResult = analyseSamples(rdl, [
      { name: "a", bytes: same },
      { name: "b", bytes: other },
    ]);
    expect(diffResult.evidenceByPath.count).toBe("proven");
  });

  it("marks checksums E3 with two samples and E1 with one", () => {
    const file = makeRoundtripFile("A", [{ time: 1, temp: 100, hum: 50 }]);
    const one = analyseSamples(ROUNDTRIP_RDL, [{ name: "a", bytes: file }]);
    expect(one.evidenceByPath.crc).toBe("consistent");
    const two = analyseSamples(ROUNDTRIP_RDL, [
      { name: "a", bytes: file },
      { name: "b", bytes: makeRoundtripFile("B", [{ time: 2, temp: 200, hum: 51 }]) },
    ]);
    expect(two.evidenceByPath.crc).toBe("proven");
  });

  it("anchors a decoded value that matches a value supplied by the user", () => {
    const file = makeRoundtripFile("A", [{ time: 1561975200, temp: 2341, hum: 58 }]);
    const result = analyseSamples(ROUNDTRIP_RDL_SAFE(), [{ name: "a", bytes: file }], [
      { sample: 0, value: "23.41", label: "Screen reading" },
    ]);
    expect(result.evidenceByPath["readings[0].temperature"]).toBe("anchored");
    expect(result.evidenceByPath["readings[0].humidity"]).toBe("consistent");
  });

  it("reports ambiguous fields and computes the score with the node penalty", () => {
    const rdl: Rdl = {
      rdl: 1,
      endian: "le",
      root: {
        type: "struct",
        fields: [{ name: "x", type: "int", bits: 32, ambiguous: "one u32 or two u16" }],
      },
    };
    const result = analyseSamples(rdl, [{ name: "a", bytes: Uint8Array.from([1, 2, 3, 4]) }]);
    expect(result.samples[0]?.fields[0]?.ambiguous).toBe("one u32 or two u16");
    expect(result.score).toBeCloseTo(1 - 0.002 * 2, 6);
    expect(scoreFrom(4, 4, 2)).toBeCloseTo(0.996, 6);
    expect(shouldKeepPatch(0.5, 0.5015, true)).toBe(true);
    expect(shouldKeepPatch(0.5, 0.5005, true)).toBe(false);
    expect(shouldKeepPatch(0.5, 0.9, false)).toBe(false);
  });

  it("checks every accepted description rebuilds every sample", () => {
    const a = makeRoundtripFile("A", [{ time: 1, temp: 100, hum: 50 }]);
    const b = makeRoundtripFile("B", [{ time: 2, temp: 200, hum: 51 }, { time: 3, temp: 250, hum: 52 }]);
    const result = analyseSamples(ROUNDTRIP_RDL, [
      { name: "a", bytes: a },
      { name: "b", bytes: b },
    ]);
    expect(result.rebuilt).toBe(2);
    expect(result.mismatches).toEqual([]);
    expect(result.unexplainedPct).toBe(0);
  });
});

function ROUNDTRIP_RDL_SAFE(): Rdl {
  return ROUNDTRIP_RDL;
}

/* ------------------------------------------------------------------ */
/* Real SPC files                                                      */
/* ------------------------------------------------------------------ */

const SPC_FILES: { name: string; sha256: string }[] = [
  { name: "HENE25.SPC", sha256: "c2efc1ece065ebf0f525b6289a115bbf970a65bb102fddca0ec35ceff5c4d817" },
  { name: "HENE27.SPC", sha256: "2f2f1a330bf397592d407bff2e380e597884e943ef459066f93dc7018fb9568e" },
  { name: "KRY3.SPC", sha256: "bed9c612e2873ec64256b295c5af96c86833a3331e64a550c7a7c7c9d403affb" },
  { name: "KRY4.SPC", sha256: "1bd0b2321c0c3209daf9b01374b8565769574e2ed18871ae46e0fb1880220139" },
  { name: "KRY5.SPC", sha256: "233b8bed159a318c723ce94e62d5e2827d361cef442d507beaaece131c35cb5f" },
  { name: "RUBY18.SPC", sha256: "0d5420e0e121c2dd665d61c5b7c7c87425913bc2a2bc013daeb7f5eeadc2b238" },
  { name: "MERC.SPC", sha256: "8790e687a43c39e8b181ae09d055c8d1b1c8ae1821b2fc16ffca7c6362ff2c35" },
];

async function loadSpcFiles(): Promise<{ name: string; bytes: Uint8Array }[]> {
  const cacheDir = process.env.SPC_DIR ?? join(process.cwd(), "tests", ".cache", "spc");
  if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
  const files: { name: string; bytes: Uint8Array }[] = [];
  for (const file of SPC_FILES) {
    const path = join(cacheDir, file.name);
    if (!existsSync(path)) {
      const url = `https://raw.githubusercontent.com/rohanisaac/spc/master/test_data/${file.name}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not download ${file.name}: HTTP ${response.status}`);
      writeFileSync(path, Buffer.from(await response.arrayBuffer()));
    }
    const bytes = new Uint8Array(readFileSync(path));
    const hash = createHash("sha256").update(bytes).digest("hex");
    expect(hash).toBe(file.sha256);
    files.push({ name: file.name, bytes });
  }
  return files;
}

describe("real SPC example", () => {
  it(
    "rebuilds all 7 real SPC files exactly with the handwritten RDL",
    async () => {
      const rdl = JSON.parse(readFileSync(join(process.cwd(), "examples/spc/spc.rdl.json"), "utf8")) as Rdl;
      const files = await loadSpcFiles();
      const result = analyseSamples(rdl, files, [{ sample: 0, value: "15820", label: "First wavenumber", hits: [8] }]);

      expect(result.rebuilt).toBe(7);
      expect(result.total).toBe(7);
      expect(result.mismatches).toEqual([]);
      expect(result.unexplainedPct).toBe(0);

      // Evidence levels come from the engine, not from the mock.
      expect(result.evidenceByPath.points).toBe("proven");
      expect(result.evidenceByPath.logOffset).toBe("proven");
      expect(result.evidenceByPath.logLength).toBe("proven");
      expect(result.evidenceByPath.padB).toBe("consistent");
      expect(result.evidenceByPath.yValues).toBe("consistent");
      expect(result.evidenceByPath.logText).toBe("consistent");
      expect(result.evidenceByPath.firstX).toBe("anchored");

      const merc = result.samples.find((s) => s.name === "MERC.SPC");
      expect(merc?.rebuilt).toBe(true);
      const yValues = rootField(merc!.parsed, "yValues");
      expect(yValues?.kind).toBe("container");
      if (yValues?.kind === "container") expect(yValues.children.length).toBe(3001);
      expect(leafAtPath(result.samples[0]!.parsed, "memo")?.display).toBe("HeNe laser");
      expect(leafAtPath(result.samples[0]!.parsed, "logText")?.display.startsWith("[SCAN PARAM]")).toBe(true);
      expect(leafAtPath(merc!.parsed, "points")?.value).toBe(3001n);
    },
    60_000,
  );

  it(
    "recalculates SPC derived fields on rebuild and rejects a truncated file",
    async () => {
      const rdl = JSON.parse(readFileSync(join(process.cwd(), "examples/spc/spc.rdl.json"), "utf8")) as Rdl;
      const files = await loadSpcFiles();
      const hene = files[0]!;
      const parsed = parseFile(rdl, hene.bytes);
      const points = leafAtPath(parsed, "points");
      if (points) points.value = 0n;
      expect(compareBytes(hene.bytes, writeParsed(parsed))).toBeNull();
      expectParseError(() => parseFile(rdl, hene.bytes.slice(0, 100)), "truncated");
      expectParseError(() => parseFile(rdl, hene.bytes.slice(0, hene.bytes.length - 5)), "derived_mismatch");
    },
    60_000,
  );
});
