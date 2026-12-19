import type { EvidenceKey } from "../data/site";
import {
  computeStats,
  crc32,
  formatBytes,
  formatNumber,
  hexBytes,
  makeCsv,
  makeJsonSummary,
  writeAscii,
  writeF32LE,
  writeF64LE,
  writeI16LE,
  writeI32LE,
  writeU16LE,
  writeU32LE,
} from "./build";
import type {
  MockChart,
  MockColumn,
  MockExample,
  MockField,
  MockFile,
  MockRound,
  MockRun,
  RunState,
} from "./types";

/* ------------------------------------------------------------------ */
/* SPC spectra (mock bytes laid out after docs/ground-truth-spc.md)   */
/* ------------------------------------------------------------------ */

type SpcSpec = {
  name: string;
  memo: string;
  points: number;
  firstX: number;
  lastX: number;
  size: number;
  peaks: { x: number; width: number; amp: number }[];
  heldOut?: boolean;
};

const SPC_SPECS: SpcSpec[] = [
  { name: "HENE25.SPC", memo: "HeNe laser", points: 51, firstX: 15820, lastX: 15815, size: 2040, peaks: [{ x: 15816.8, width: 0.35, amp: 780 }] },
  { name: "HENE27.SPC", memo: "HeNe laser", points: 51, firstX: 15820, lastX: 15815, size: 2040, peaks: [{ x: 15816.9, width: 0.35, amp: 820 }] },
  { name: "KRY3.SPC", memo: "Krypton Lamps", points: 151, firstX: 15590, lastX: 15575, size: 2443, peaks: [{ x: 15583.4, width: 0.9, amp: 640 }, { x: 15587.9, width: 0.7, amp: 420 }] },
  { name: "KRY4.SPC", memo: "Krypton Lamps", points: 251, firstX: 15500, lastX: 15475, size: 2843, peaks: [{ x: 15488.6, width: 0.9, amp: 700 }, { x: 15493.2, width: 0.7, amp: 390 }] },
  { name: "KRY5.SPC", memo: "Krypton Lamps", points: 501, firstX: 17050, lastX: 17000, size: 3843, peaks: [{ x: 17031.2, width: 1.1, amp: 760 }, { x: 17038.4, width: 0.8, amp: 350 }] },
  { name: "RUBY18.SPC", memo: "Big Ruby crystal", points: 501, firstX: 14700, lastX: 14200, size: 3846, peaks: [{ x: 14462, width: 6, amp: 690 }, { x: 14411, width: 4, amp: 300 }] },
  { name: "MERC.SPC", memo: "Mercury lamp, exit: 20um, entrance: 200um", points: 3001, firstX: 20000, lastX: 17000, size: 13871, peaks: [{ x: 18332, width: 14, amp: 880 }, { x: 17350, width: 10, amp: 620 }, { x: 17287, width: 10, amp: 590 }], heldOut: true },
];

const SPC_EXPONENT = 28;

function spcValues(spec: SpcSpec, fileIndex: number): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < spec.points; i++) {
    const xv = spec.points === 1 ? spec.firstX : spec.firstX + ((spec.lastX - spec.firstX) * i) / (spec.points - 1);
    let yv = 8 + ((i * 37 + fileIndex * 53) % 11);
    for (const peak of spec.peaks) {
      const d = (xv - peak.x) / peak.width;
      yv += peak.amp * Math.exp(-0.5 * d * d);
    }
    x.push(xv);
    y.push(yv);
  }
  return { x, y };
}

function makeSpcFile(spec: SpcSpec, fileIndex: number): MockFile {
  const id = spec.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
  const bytes = new Uint8Array(spec.size);
  const { y } = spcValues(spec, fileIndex);
  const logOffset = 512 + 32 + 4 * spec.points;

  bytes[0] = 0x20;
  bytes[1] = 0x4b;
  bytes[2] = 0x00;
  bytes[3] = SPC_EXPONENT;
  writeU32LE(bytes, 4, spec.points);
  writeF64LE(bytes, 8, spec.firstX);
  writeF64LE(bytes, 16, spec.lastX);
  writeU32LE(bytes, 24, 1);
  bytes[28] = 0;
  bytes[29] = 0;
  const packedDate = (2014 << 20) | (6 << 16) | (15 << 11) | (10 << 6) | 30;
  writeU32LE(bytes, 32, packedDate);
  writeAscii(bytes, 88, spec.memo, 129);
  writeU32LE(bytes, 248, logOffset);
  for (let i = 0; i < spec.points; i++) {
    const raw = Math.max(0, Math.round((y[i] as number) * 16));
    writeI32LE(bytes, 544 + 4 * i, raw);
  }
  const logText = `Log block\nMemo: ${spec.memo}\nGalactic spectrometer · 2014-06-15 10:30\n`;
  writeAscii(bytes, logOffset, logText, Math.min(logText.length, spec.size - logOffset));
  const repeat = "spectrum recorded; calibration checked\n";
  let cursor = logOffset + logText.length;
  while (cursor + repeat.length < Math.min(spec.size, logOffset + 420)) {
    writeAscii(bytes, cursor, repeat);
    cursor += repeat.length;
  }

  const fields: MockField[] = [
    { id: `${id}-flags`, name: "flags", type: "u8", start: 0, length: 1, evidence: "consistent", value: "0x20", why: "Same byte opens every file; plausible header flags." },
    { id: `${id}-version`, name: "version", type: "u8", start: 1, length: 1, evidence: "consistent", value: "0x4B", why: "Constant across files, matches the SPC version marker." },
    { id: `${id}-exptype`, name: "experimentType", type: "u8", start: 2, length: 1, evidence: "consistent", value: "0", why: "Plausible small enum; no independent confirmation." },
    { id: `${id}-exponent`, name: "exponent", type: "i8", start: 3, length: 1, evidence: "consistent", value: String(SPC_EXPONENT), why: "Signed exponent used to scale every Y value." },
    { id: `${id}-points`, name: "points", type: "u32 · countOf yValues", start: 4, length: 4, evidence: "proven", value: String(spec.points), why: "Recalculated from the Y value count in every file." },
    { id: `${id}-firstx`, name: "firstX", type: "f64", start: 8, length: 8, evidence: "consistent", value: `${formatNumber(spec.firstX, 1)} cm⁻¹`, why: "Plausible wavenumber; varies across files." },
    { id: `${id}-lastx`, name: "lastX", type: "f64", start: 16, length: 8, evidence: "consistent", value: `${formatNumber(spec.lastX, 1)} cm⁻¹`, why: "X runs evenly between firstX and lastX." },
    { id: `${id}-subfiles`, name: "subfiles", type: "u32", start: 24, length: 4, evidence: "consistent", value: "1", why: "One subfile in every sample." },
    { id: `${id}-xunits`, name: "xUnits", type: "u8", start: 28, length: 1, evidence: "consistent", value: "0", why: "Small constant." },
    { id: `${id}-yunits`, name: "yUnits", type: "u8", start: 29, length: 1, evidence: "consistent", value: "0", why: "Small constant." },
    { id: `${id}-pad-a`, name: "pad", type: "pad", start: 30, length: 2, evidence: "consistent", value: "2 zero bytes", why: "Zero padding of known length." },
    { id: `${id}-date`, name: "date", type: "u32 · packed date", start: 32, length: 4, evidence: "consistent", value: "2014-06-15 10:30", why: "Decodes to a believable date; hour and minute unconfirmed." },
    { id: `${id}-pad-b`, name: "pad", type: "pad", start: 36, length: 52, evidence: "consistent", value: "52 zero bytes", why: "Zero padding of known length." },
    { id: `${id}-memo`, name: "memo", type: "ascii · 130 B", start: 88, length: 130, evidence: "consistent", value: spec.memo, why: "Zero-terminated ASCII in every file." },
    { id: `${id}-pad-c`, name: "pad", type: "pad", start: 218, length: 30, evidence: "consistent", value: "30 zero bytes", why: "Zero padding of known length." },
    { id: `${id}-logoffset`, name: "logOffset", type: "u32 · offsetOf log", start: 248, length: 4, evidence: "proven", value: String(logOffset), why: "Recalculated as 512 + 32 + 4 × points in every file." },
    { id: `${id}-pad-d`, name: "pad", type: "pad", start: 252, length: 260, evidence: "consistent", value: "260 zero bytes", why: "Zero padding of known length." },
    { id: `${id}-subheader`, name: "subfileHeader", type: "bytes · 32 B", start: 512, length: 32, evidence: "consistent", value: "32 B", why: "Parses in every sample; contents not named yet." },
    { id: `${id}-yvalues`, name: "yValues", type: "i32[] · × 2^(exponent−32)", start: 544, length: 4 * spec.points, evidence: "anchored", value: `${spec.points} points`, why: "Peak positions match wavenumbers you typed in." },
    { id: `${id}-log`, name: "log", type: "text · to end", start: logOffset, length: spec.size - logOffset, evidence: "consistent", value: `${formatBytes(spec.size - logOffset)} text`, why: "Strings analyser reads the log; trailing zeros are padding." },
  ];

  return { id, name: spec.name, bytes, fields, heldOut: spec.heldOut };
}

function spcTable(): { columns: MockColumn[]; rows: Record<string, string>[]; chart: MockChart } {
  const spec = SPC_SPECS[0] as SpcSpec;
  const { x, y } = spcValues(spec, 0);
  const rows = x.map((xv, i) => ({
    wavenumber: formatNumber(xv, 2),
    intensity: formatNumber(y[i] as number, 2),
  }));
  return {
    columns: [
      { key: "wavenumber", label: "Wavenumber", evidence: "anchored", unit: "cm⁻¹" },
      { key: "intensity", label: "Intensity", evidence: "anchored" },
    ],
    rows,
    chart: {
      title: "HENE25.SPC · 51 points",
      xLabel: "Wavenumber (cm⁻¹)",
      yLabel: "Intensity",
      points: x.map((xv, i) => ({ x: xv, y: y[i] as number })),
      note: "Peak positions are anchored by the known He-Ne line.",
    },
  };
}

function buildSpcBase(): MockRun {
  const files = SPC_SPECS.map(makeSpcFile);
  const heldOut = files.find((f) => f.heldOut) ?? null;
  const stats = computeStats(files);
  const training = files.length - (heldOut ? 1 : 0);
  const { columns, rows, chart } = spcTable();
  const rounds: MockRound[] = [
    {
      n: 1,
      verdict: "accepted",
      what: "Header of 512 bytes, then a data region to the end",
      result: "100% → 74% unexplained",
      reason: "All files share a 512-byte header; bytes 36 to 511 are zero in every sample.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1240,
      outputTokens: 640,
      ms: 1820,
      after: { unexplainedPct: 74, strongPct: 12, rebuilt: training },
    },
    {
      n: 2,
      verdict: "rejected",
      what: "Records of 8 bytes with a trailing zero word",
      result: "Differs at 0x220 in KRY3.SPC",
      reason: "The point count varies per file, so a fixed record length cannot fit all of them.",
      model: "glm-latest",
      inputTokens: 1180,
      outputTokens: 520,
      ms: 1490,
      failure: { file: "KRY3.SPC", offset: 0x220, expected: "00 00 00 00", actual: "2C 01 00 00", field: "yValues" },
    },
    {
      n: 3,
      verdict: "accepted",
      what: "Y values as int32 scaled by 2^(exponent − 32)",
      result: "74% → 22% unexplained",
      reason: "The shared exponent in the header scales every point; peaks land on the known lines.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1460,
      outputTokens: 710,
      ms: 2040,
      after: { unexplainedPct: 22, strongPct: 54, rebuilt: training },
    },
    {
      n: 4,
      verdict: "rejected",
      what: "Log block fixed at 512 bytes at the end of the file",
      result: "Differs at 0x2EC in HENE25.SPC",
      reason: "Log blocks differ in length; their start follows the point count instead.",
      model: "kimi-k3p1-pro-ultrafast",
      inputTokens: 1390,
      outputTokens: 480,
      ms: 1630,
      failure: { file: "HENE25.SPC", offset: 0x2ec, expected: "4C 6F 67 20", actual: "00 00 00 00", field: "log" },
    },
    {
      n: 5,
      verdict: "accepted",
      what: "Log block runs to the end; logOffset derived from points",
      result: "22% → 4% unexplained",
      reason: "512 + 32 + 4 × points equals logOffset in every training file.",
      model: "glm-latest",
      inputTokens: 1510,
      outputTokens: 560,
      ms: 1710,
      after: { unexplainedPct: 4, strongPct: 57, rebuilt: training },
    },
    {
      n: 6,
      verdict: "accepted",
      what: "Memo as zero-terminated ASCII and reserved areas as zero padding",
      result: "4% → 0% unexplained",
      reason: "Every remaining byte is either the memo, a zero pad or decoded log text.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1320,
      outputTokens: 430,
      ms: 1580,
      after: { unexplainedPct: 0, strongPct: stats.strongPct, rebuilt: training },
    },
  ];

  const digest = {
    findings: [
      { id: "al-1", kind: "alignment", text: "All 7 files share a 512-byte header and 32-byte subfile header." },
      { id: "st-1", kind: "strings", text: "Zero-terminated ASCII memo at 0x0058 in every file." },
      { id: "sz-1", kind: "size relation", text: "u32 at 0x00F8 equals 512 + 32 + 4 × u32 at 0x0004." },
      { id: "rp-1", kind: "record period", text: "4-byte little-endian integers from 0x0220 to the log offset." },
      { id: "nt-1", kind: "number types", text: "int32 column with smooth peaks; shared scale from signed byte at 0x0003." },
      { id: "pad-1", kind: "zero padding", text: "Zero runs at 0x001E–0x001F, 0x0024–0x0057, 0x00DA–0x00F7 and 0x00FC–0x01FF." },
    ],
    excerpts: [
      { sample: 0, offset: 0, hex: hexBytes((files[0] as MockFile).bytes, 0, 16) },
      { sample: 0, offset: 0x220, hex: hexBytes((files[0] as MockFile).bytes, 0x220, 16) },
      { sample: 2, offset: 0x220, hex: hexBytes((files[2] as MockFile).bytes, 0x220, 16) },
    ],
    anchors: [{ sample: 0, value: "15820", label: "First wavenumber", hits: [8] }],
  };

  const base: Omit<MockRun, "exports"> = {
    exampleId: "spc",
    title: "Galactic SPC spectra",
    kind: "Real format",
    state: "normal",
    files,
    heldOutId: heldOut?.id ?? null,
    heldOut: heldOut ? "passed" : "none",
    rebuilt: files.length,
    total: files.length,
    unexplainedPct: stats.unexplainedPct,
    strongPct: stats.strongPct,
    rounds,
    table: { columns, rows },
    chart,
    open: [
      { range: "0x0002–0x0003", what: "Experiment type: one u16 or two u8. Both fit equally well.", evidence: "consistent", label: "E1", ambiguous: true },
      { range: "0x001C–0x001F", what: "X and Y unit codes and two reserved bytes. Not independently confirmed.", evidence: "consistent", label: "E1" },
      { range: "0x0200–0x021F", what: "Subfile header contents. Parses cleanly; field names not yet known.", evidence: "consistent", label: "E1" },
    ],
    digest,
    note: "Infrared spectra from a 1990s spectrometer.",
  };
  const exports = {
    csv: makeCsv(columns, rows),
    json: makeJsonSummary({ ...base, files, table: { columns, rows } }),
  };
  return { ...base, exports };
}

/* ------------------------------------------------------------------ */
/* Data logger (generated, level 1)                                    */
/* ------------------------------------------------------------------ */

const LOGGER_COUNTS = [3, 4, 5, 6, 7];

function makeLoggerFile(fileIndex: number): MockFile {
  const id = `logger-${String(fileIndex + 1).padStart(2, "0")}`;
  const count = LOGGER_COUNTS[fileIndex] as number;
  const device = "STN-04A";
  const size = 4 + 2 + 2 + 1 + device.length + count * 7 + 4;
  const bytes = new Uint8Array(size);
  writeAscii(bytes, 0, "TLOG");
  writeU16LE(bytes, 4, 2);
  writeU16LE(bytes, 6, count);
  bytes[8] = device.length;
  writeAscii(bytes, 9, device);
  let offset = 9 + device.length;
  const startTime = 1561975200 + fileIndex * 86400;
  const fields: MockField[] = [
    { id: `${id}-magic`, name: "magic", type: "const", start: 0, length: 4, evidence: "consistent", value: "TLOG", why: "The same 4 bytes open every file." },
    { id: `${id}-version`, name: "version", type: "u16", start: 4, length: 2, evidence: "consistent", value: "2", why: "Constant across files, plausible as a version." },
    { id: `${id}-count`, name: "count", type: "u16 · countOf readings", start: 6, length: 2, evidence: "proven", value: String(count), why: "Recalculated from the records in every file." },
    { id: `${id}-namelen`, name: "nameLen", type: "u8 · lengthOf device", start: 8, length: 1, evidence: "proven", value: String(device.length), why: "Recalculated from the device name in every file." },
    { id: `${id}-device`, name: "device", type: "ascii", start: 9, length: device.length, evidence: "consistent", value: device, why: "Clean ASCII in every file." },
  ];
  for (let i = 0; i < count; i++) {
    const time = startTime + i * 600;
    const temp = 2341 - i * 23 - fileIndex * 4 + (i % 2 ? 5 : 0);
    const hum = 58 + i + fileIndex;
    const iso = new Date(time * 1000).toISOString().slice(0, 16).replace("T", " ");
    writeU32LE(bytes, offset, time);
    writeI16LE(bytes, offset + 4, temp);
    bytes[offset + 6] = hum;
    fields.push(
      { id: `${id}-time-${i}`, name: `readings[${i}].time`, type: "u32 · unix seconds", start: offset, length: 4, evidence: "consistent", value: iso, why: "Reads as believable dates. Nothing confirms them.", record: i },
      { id: `${id}-temp-${i}`, name: `readings[${i}].temperature`, type: "s16 × 0.01 °C", start: offset + 4, length: 2, evidence: "anchored", value: `${(temp / 100).toFixed(2)} °C`, why: "Same column as the anchored 23.41 °C value.", record: i },
      { id: `${id}-hum-${i}`, name: `readings[${i}].humidity`, type: "u8 · %", start: offset + 6, length: 1, evidence: "consistent", value: `${hum} %`, why: "Smooth values between 0 and 100.", record: i },
    );
    offset += 7;
  }
  const crc = crc32(bytes.slice(0, size - 4));
  writeU32LE(bytes, size - 4, crc);
  fields.push({ id: `${id}-crc`, name: "crc", type: "crc32 · start to crc", start: size - 4, length: 4, evidence: "proven", value: `0x${crc.toString(16).toUpperCase().padStart(8, "0")}`, why: "Checksum recalculated and matching in every file." });
  return { id, name: `logger-0${fileIndex + 1}.log`, bytes, fields, heldOut: fileIndex === LOGGER_COUNTS.length - 1 };
}

function buildLoggerBase(): MockRun {
  const files = LOGGER_COUNTS.map((_, i) => makeLoggerFile(i));
  const heldOut = files.find((f) => f.heldOut) ?? null;
  const stats = computeStats(files);
  const training = files.length - (heldOut ? 1 : 0);

  const columns: MockColumn[] = [
    { key: "time", label: "Time (UTC)", evidence: "consistent" },
    { key: "temperature_c", label: "Temperature", evidence: "anchored", unit: "°C" },
    { key: "humidity_pct", label: "Humidity", evidence: "consistent", unit: "%" },
  ];
  const first = files[0] as MockFile;
  const rows = LOGGER_COUNTS.slice(0, 3).map((_, i) => {
    const rec = first.fields.filter((f) => f.record === i);
    const time = rec.find((f) => f.name.endsWith(".time"))?.value ?? "";
    const temp = rec.find((f) => f.name.endsWith(".temperature"))?.value.replace(" °C", "") ?? "";
    const hum = rec.find((f) => f.name.endsWith(".humidity"))?.value.replace(" %", "") ?? "";
    return { time, temperature_c: temp, humidity_pct: hum };
  });

  const last = files[LOGGER_COUNTS.length - 2] as MockFile;
  const count = LOGGER_COUNTS[LOGGER_COUNTS.length - 2] as number;
  const chartPoints = Array.from({ length: count }, (_, i) => {
    const value = last.fields.find((f) => f.name === `readings[${i}].temperature`)?.value.replace(" °C", "") ?? "0";
    return { x: i + 1, y: Number(value) };
  });
  const chart: MockChart = {
    title: `${last.name} · ${count} readings`,
    xLabel: "Reading",
    yLabel: "Temperature (°C)",
    points: chartPoints,
    note: "Temperature rises and falls smoothly across the record.",
  };

  const rounds: MockRound[] = [
    {
      n: 1,
      verdict: "accepted",
      what: "Header of 16 bytes, then fixed 7-byte records",
      result: "100% → 14% unexplained",
      reason: "Records repeat every 7 bytes and the count matches the remaining length.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 980,
      outputTokens: 470,
      ms: 1310,
      after: { unexplainedPct: 14, strongPct: 22, rebuilt: training },
    },
    {
      n: 2,
      verdict: "rejected",
      what: "count read as u32 at offset 0x04",
      result: "Differs at 0x05 in logger-03.log",
      reason: "The next field starts at 0x08; a 32-bit count would overlap the device length.",
      model: "glm-latest",
      inputTokens: 1040,
      outputTokens: 390,
      ms: 1120,
      failure: { file: "logger-03.log", offset: 0x05, expected: "00 00", actual: "04 00", field: "count" },
    },
    {
      n: 3,
      verdict: "accepted",
      what: "CRC-32 at the end; count and nameLen derived",
      result: "14% → 0% unexplained",
      reason: "CRC matches in all training files and both derived lengths recalculate exactly.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1120,
      outputTokens: 520,
      ms: 1450,
      after: { unexplainedPct: 0, strongPct: stats.strongPct, rebuilt: training },
    },
  ];

  const digest = {
    findings: [
      { id: "al-1", kind: "alignment", text: "All files open with ASCII TLOG and a constant version 2." },
      { id: "rp-1", kind: "record period", text: "Records repeat every 7 bytes after the device name." },
      { id: "sz-1", kind: "size relation", text: "u16 at 0x06 equals (file size − 20) / 7." },
      { id: "cs-1", kind: "checksum", text: "CRC-32 of the leading bytes matches the last 4 bytes in every file." },
      { id: "nt-1", kind: "number types", text: "u32 unix timestamps, s16 temperature × 0.01, u8 humidity 0–100." },
      { id: "an-1", kind: "anchor", text: "23.41 °C found as 2341 at 0x0015 in logger-01.log." },
    ],
    excerpts: [
      { sample: 0, offset: 0, hex: hexBytes((files[0] as MockFile).bytes, 0, 16) },
      { sample: 1, offset: 0, hex: hexBytes((files[1] as MockFile).bytes, 0, 16) },
    ],
    anchors: [{ sample: 0, value: "23.41", label: "Screen reading (°C)", hits: [0x15] }],
  };

  const base: Omit<MockRun, "exports"> = {
    exampleId: "logger",
    title: "Data logger",
    kind: "Generated, level 1",
    state: "normal",
    files,
    heldOutId: heldOut?.id ?? null,
    heldOut: heldOut ? "passed" : "none",
    rebuilt: files.length,
    total: files.length,
    unexplainedPct: stats.unexplainedPct,
    strongPct: stats.strongPct,
    rounds,
    table: { columns, rows },
    chart,
    open: [
      { range: "0x0004–0x0005", what: "Version is constant at 2. Believable, not proven.", evidence: "consistent", label: "E1" },
      { range: "0x0009–0x000F", what: "Device name repeats in every file. Clean ASCII.", evidence: "consistent", label: "E1" },
      { range: "0x000A–0x000D", what: "Timestamps: one u32 unix time, or a date and a counter. Ambiguous.", evidence: "consistent", label: "E1", ambiguous: true },
    ],
    digest,
    note: "From a weather logger on a school roof.",
  };
  const exports = {
    csv: makeCsv(columns, rows),
    json: makeJsonSummary({ ...base, files, table: { columns, rows } }),
  };
  return { ...base, exports };
}

/* ------------------------------------------------------------------ */
/* Instrument export (generated, level 2)                              */
/* ------------------------------------------------------------------ */

const EXPORT_POINTS = [8, 10, 12, 14, 16];

function exportValues(fileIndex: number, count: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => ({
    x: i * 0.5,
    y: Number((1.2 + 0.8 * Math.sin((i + fileIndex) * 0.7) + fileIndex * 0.1).toFixed(3)),
  }));
}

function makeExportFile(fileIndex: number): MockFile {
  const id = `export-${String(fileIndex + 1).padStart(2, "0")}`;
  const name = `cal-${String.fromCharCode(65 + fileIndex)}`;
  const count = EXPORT_POINTS[fileIndex] as number;
  const calCount = 4;
  const size = 4 + 2 + 1 + name.length + 2 + calCount * 8 + 2 + count * 8 + 4;
  const bytes = new Uint8Array(size);
  writeAscii(bytes, 0, "IXP2");
  writeU16LE(bytes, 4, 1);
  bytes[6] = name.length;
  writeAscii(bytes, 7, name);
  const calOffset = 7 + name.length;
  writeU16LE(bytes, calOffset, calCount);
  const calX = [0, 1, 2, 3];
  const calY = [0.5, 0.75, 1.0, 1.25];
  for (let i = 0; i < calCount; i++) {
    writeF32LE(bytes, calOffset + 2 + i * 8, calX[i] as number);
    writeF32LE(bytes, calOffset + 6 + i * 8, (calY[i] as number) + fileIndex * 0.01);
  }
  const pointCountOffset = calOffset + 2 + calCount * 8;
  writeU16LE(bytes, pointCountOffset, count);
  const pointsOffset = pointCountOffset + 2;
  const values = exportValues(fileIndex, count);
  values.forEach((pt, i) => {
    writeF32LE(bytes, pointsOffset + i * 8, pt.x);
    writeF32LE(bytes, pointsOffset + i * 8 + 4, pt.y);
  });
  const crc = crc32(bytes.slice(0, size - 4));
  writeU32LE(bytes, size - 4, crc);

  const fields: MockField[] = [
    { id: `${id}-magic`, name: "magic", type: "const", start: 0, length: 4, evidence: "consistent", value: "IXP2", why: "The same 4 bytes open every file." },
    { id: `${id}-version`, name: "version", type: "u16", start: 4, length: 2, evidence: "consistent", value: "1", why: "Constant across files." },
    { id: `${id}-namelen`, name: "nameLen", type: "u8 · lengthOf name", start: 6, length: 1, evidence: "proven", value: String(name.length), why: "Recalculated from the name in every file." },
    { id: `${id}-name`, name: "name", type: "ascii", start: 7, length: name.length, evidence: "consistent", value: name, why: "Clean ASCII in every file." },
    { id: `${id}-calcount`, name: "calCount", type: "u16 · countOf calibration", start: calOffset, length: 2, evidence: "proven", value: String(calCount), why: "Recalculated from the calibration table." },
    { id: `${id}-calibration`, name: "calibration", type: "f32[4] × 2", start: calOffset + 2, length: calCount * 8, evidence: "consistent", value: `${calCount} pairs`, why: "Monotonic pairs; plausible calibration curve." },
    { id: `${id}-pointcount`, name: "pointCount", type: "u16 · countOf points", start: pointCountOffset, length: 2, evidence: "proven", value: String(count), why: "Recalculated from the point table in every file." },
    { id: `${id}-points`, name: "points", type: "f32 pairs", start: pointsOffset, length: count * 8, evidence: "anchored", value: `${count} pairs`, why: "Matches values you typed in from the printout." },
    { id: `${id}-crc`, name: "crc", type: "crc32 · start to crc", start: size - 4, length: 4, evidence: "proven", value: `0x${crc.toString(16).toUpperCase().padStart(8, "0")}`, why: "Checksum recalculated and matching in every file." },
  ];
  return { id, name: `export-0${fileIndex + 1}.ixp`, bytes, fields, heldOut: fileIndex === EXPORT_POINTS.length - 1 };
}

function buildExportBase(): MockRun {
  const files = EXPORT_POINTS.map((_, i) => makeExportFile(i));
  const heldOut = files.find((f) => f.heldOut) ?? null;
  const stats = computeStats(files);
  const training = files.length - (heldOut ? 1 : 0);
  const first = files[0] as MockFile;
  const firstValues = exportValues(0, EXPORT_POINTS[0] as number);
  const columns: MockColumn[] = [
    { key: "x", label: "X", evidence: "anchored" },
    { key: "y", label: "Y", evidence: "anchored" },
  ];
  const rows = firstValues.map((p) => ({ x: formatNumber(p.x, 1), y: formatNumber(p.y, 3) }));
  const chart: MockChart = {
    title: `${first.name} · ${firstValues.length} points`,
    xLabel: "X",
    yLabel: "Y",
    points: firstValues,
    note: "The signal follows the calibration table.",
  };

  const rounds: MockRound[] = [
    {
      n: 1,
      verdict: "accepted",
      what: "Header with a length-prefixed name and a calibration table",
      result: "100% → 18% unexplained",
      reason: "The name length explains the variable header; four f32 pairs follow the table count.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1310,
      outputTokens: 690,
      ms: 1920,
      after: { unexplainedPct: 18, strongPct: 30, rebuilt: training },
    },
    {
      n: 2,
      verdict: "rejected",
      what: "pointCount read as u32 at the table end",
      result: "Differs at 0x2B in export-02.ixp",
      reason: "The points start one byte later; a 32-bit count would swallow the first point byte.",
      model: "minimax-m4",
      inputTokens: 1220,
      outputTokens: 410,
      ms: 1350,
      failure: { file: "export-02.ixp", offset: 0x2b, expected: "00 00 00 00", actual: "0A 00 00 00", field: "pointCount" },
    },
    {
      n: 3,
      verdict: "accepted",
      what: "Points as f32 pairs; calibration as four f32 pairs",
      result: "18% → 6% unexplained",
      reason: "The remaining length is exactly 8 × pointCount in every file.",
      model: "deepseek-v4p1-flash-1214-ultrafast",
      inputTokens: 1440,
      outputTokens: 630,
      ms: 1760,
      after: { unexplainedPct: 6, strongPct: 61, rebuilt: training },
    },
    {
      n: 4,
      verdict: "accepted",
      what: "CRC-32 at the end; nameLen, calCount and pointCount derived",
      result: "6% → 0% unexplained",
      reason: "The CRC matches in every training file and all three counts recalculate.",
      model: "glm-latest",
      inputTokens: 1280,
      outputTokens: 470,
      ms: 1520,
      after: { unexplainedPct: 0, strongPct: stats.strongPct, rebuilt: training },
    },
  ];

  const digest = {
    findings: [
      { id: "al-1", kind: "alignment", text: "All files open with IXP2 and version 1." },
      { id: "st-1", kind: "strings", text: "Length-prefixed ASCII name at 0x0007 in every file." },
      { id: "sz-1", kind: "size relation", text: "Remaining length after the calibration table is 2 + 8 × count + 4." },
      { id: "nt-1", kind: "number types", text: "f32 pairs in the calibration table and in the point table." },
      { id: "cs-1", kind: "checksum", text: "CRC-32 of the leading bytes matches the last 4 bytes in every file." },
      { id: "an-1", kind: "anchor", text: "0.5 and 1.2 found as f32 pairs at 0x002C in export-01.ixp." },
    ],
    excerpts: [
      { sample: 0, offset: 0, hex: hexBytes((files[0] as MockFile).bytes, 0, 16) },
      { sample: 0, offset: 0x2b, hex: hexBytes((files[0] as MockFile).bytes, 0x2b, 16) },
    ],
    anchors: [{ sample: 0, value: "1.2", label: "Printed Y value", hits: [0x30] }],
  };

  const base: Omit<MockRun, "exports"> = {
    exampleId: "export",
    title: "Instrument export",
    kind: "Generated, level 2",
    state: "normal",
    files,
    heldOutId: heldOut?.id ?? null,
    heldOut: heldOut ? "passed" : "none",
    rebuilt: files.length,
    total: files.length,
    unexplainedPct: stats.unexplainedPct,
    strongPct: stats.strongPct,
    rounds,
    table: { columns, rows },
    chart,
    open: [
      { range: "0x0002–0x0003", what: "Two reserved bytes before the name length. Constant at zero.", evidence: "consistent", label: "E1" },
      { range: "0x0029–0x002A", what: "Calibration table units are not named. Pairs are monotonic.", evidence: "consistent", label: "E1" },
      { range: "0x002B–0x002C", what: "pointCount: u16 or two u8. Ambiguous.", evidence: "consistent", label: "E1", ambiguous: true },
    ],
    digest,
    note: "Exported by a bench instrument, printout kept.",
  };
  const exports = {
    csv: makeCsv(columns, rows),
    json: makeJsonSummary({ ...base, files, table: { columns, rows } }),
  };
  return { ...base, exports };
}

/* ------------------------------------------------------------------ */
/* States from PRD 9.4                                                 */
/* ------------------------------------------------------------------ */

export function applyMockState(base: MockRun, state: RunState): MockRun {
  if (state === "normal") return base;
  const heldOut = base.heldOutId !== null;
  const training = base.files.length - (heldOut ? 1 : 0);
  const rejected = base.rounds.find((r) => r.verdict === "rejected");

  switch (state) {
    case "no-progress": {
      const firstRound: MockRound = rejected
        ? { ...rejected, n: 1, result: "No accepted step yet" }
        : { ...(base.rounds[0] as MockRound), n: 1, verdict: "rejected", result: "No accepted step yet", after: undefined };
      return {
        ...base,
        state,
        heldOut: "waiting",
        rebuilt: training,
        total: training,
        unexplainedPct: 100,
        strongPct: 0,
        rounds: [firstRound],
        open: [
          { range: "0x0000–end", what: "Nothing explained yet. Every byte is still unknown.", evidence: "unexplained", label: "E0" },
          ...base.open,
        ],
      };
    }
    case "compressed": {
      return {
        ...base,
        state,
        heldOut: "waiting",
        rebuilt: training,
        total: training,
        unexplainedPct: Math.max(12, base.unexplainedPct),
        strongPct: Math.max(0, base.strongPct - 8),
        rounds: base.rounds.slice(0, 2),
        open: [
          { range: "0x0200–0x02FF", what: "High entropy with a zlib header. Rosetta stops at this border.", evidence: "unexplained", label: "E0" },
          ...base.open,
        ],
      };
    }
    case "unrelated": {
      const other = base.files.find((f) => !f.heldOut) ?? (base.files[0] as MockFile);
      const diffFile = base.files[2] ?? other;
      const after = base.rounds.find((r) => r.after)?.after;
      return {
        ...base,
        state,
        heldOut: "waiting",
        rebuilt: training,
        total: training,
        unexplainedPct: after?.unexplainedPct ?? 34,
        strongPct: after?.strongPct ?? 20,
        rounds: base.rounds.slice(0, 2),
        unrelated: {
          fileId: diffFile.id,
          note: `${diffFile.name} differs from the other ${base.files.length - 1} files from byte 0x0003 onward. Removing it lets the run continue on the rest.`,
        },
      };
    }
    case "model-unavailable": {
      return {
        ...base,
        state,
        heldOut: "waiting" as "waiting",
        rebuilt: training,
        total: training,
        unexplainedPct: 34,
        strongPct: 41,
        rounds: [],
      };
    }
    case "budget": {
      const kept = base.rounds.slice(0, 3);
      const lastAfter = [...kept].reverse().find((r) => r.after)?.after;
      return {
        ...base,
        state,
        heldOut: "waiting",
        rebuilt: training,
        total: training,
        unexplainedPct: lastAfter?.unexplainedPct ?? 22,
        strongPct: lastAfter?.strongPct ?? 54,
        rounds: kept,
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public example list                                                 */
/* ------------------------------------------------------------------ */

let spcBase: MockRun | null = null;
let loggerBase: MockRun | null = null;
let exportBase: MockRun | null = null;

const BAR: Record<string, [EvidenceKey, number][]> = {
  spc: [["consistent", 8], ["proven", 6], ["anchored", 10], ["consistent", 20], ["anchored", 40], ["consistent", 16]],
  logger: [["consistent", 10], ["proven", 6], ["consistent", 14], ["anchored", 50], ["proven", 8]],
  export: [["consistent", 8], ["proven", 8], ["consistent", 12], ["anchored", 18], ["consistent", 30], ["unexplained", 8], ["proven", 6]],
};

export const EXAMPLES: MockExample[] = [
  {
    id: "spc",
    name: "Galactic SPC spectra",
    kind: "Real",
    filesLabel: "7 files",
    note: "Infrared spectra from a 1990s spectroscopy format. The format is publicly documented, so a model may already know it.",
    bar: BAR.spc as [EvidenceKey, number][],
    build: (state) => applyMockState((spcBase ??= buildSpcBase()), state),
  },
  {
    id: "logger",
    name: "Data logger",
    kind: "Generated, level 1",
    filesLabel: "5 files",
    note: "A format made up for the benchmark: a header, a record count, fixed records and a checksum. No model has seen it.",
    bar: BAR.logger as [EvidenceKey, number][],
    build: (state) => applyMockState((loggerBase ??= buildLoggerBase()), state),
  },
  {
    id: "export",
    name: "Instrument export",
    kind: "Generated, level 2",
    filesLabel: "5 files",
    note: "Another made-up format, with a length-prefixed name and a calibration table before the readings.",
    bar: BAR.export as [EvidenceKey, number][],
    build: (state) => applyMockState((exportBase ??= buildExportBase()), state),
  },
];

export function exampleById(id: string | null): MockExample | undefined {
  return EXAMPLES.find((e) => e.id === id);
}

/** Build a run for a user-dropped set of files. Phase B has no engine yet, so every byte is E0. */
export function buildCustomRun(files: { name: string; bytes: Uint8Array }[], note: string): MockRun {
  const mockFiles: MockFile[] = files.map((f, i) => ({
    id: `custom-${i}`,
    name: f.name,
    bytes: f.bytes,
    fields: [
      {
        id: `custom-${i}-all`,
        name: "unknown",
        type: "bytes · to end",
        start: 0,
        length: f.bytes.length,
        evidence: "unexplained",
        value: `${formatBytes(f.bytes.length)} unexplained`,
        why: "The analysis engine arrives in Phase C. Nothing is decoded yet.",
      },
    ],
  }));
  const first = mockFiles[0] as MockFile;
  const columns: MockColumn[] = [];
  const rows: Record<string, string>[] = [];
  const base: Omit<MockRun, "exports"> = {
    exampleId: "custom",
    title: "Your files",
    kind: "Custom",
    state: "no-progress",
    files: mockFiles,
    heldOutId: null,
    heldOut: "none",
    rebuilt: mockFiles.length,
    total: mockFiles.length,
    unexplainedPct: 100,
    strongPct: 0,
    rounds: [],
    table: { columns, rows },
    open: [{ range: "0x0000–end", what: "Nothing explained yet. The analysis engine is not connected in this preview.", evidence: "unexplained", label: "E0" }],
    digest: {
      findings: [{ id: "f0", kind: "files", text: `${mockFiles.length} files added in the browser.` }],
      excerpts: [{ sample: 0, offset: 0, hex: hexBytes(first.bytes, 0, Math.min(16, first.bytes.length)) }],
      anchors: [],
    },
    note,
  };
  const exports = {
    csv: makeCsv(columns, rows),
    json: makeJsonSummary({ ...base, files: mockFiles, table: { columns, rows } }),
  };
  return { ...base, exports };
}

/** The generated logger files, exposed for the live proposal loop in the UI. */
export function loggerSampleFiles(): { name: string; bytes: Uint8Array }[] {
  return (loggerBase ??= buildLoggerBase()).files.map((f) => ({ name: f.name, bytes: f.bytes }));
}
