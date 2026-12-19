import { describe, expect, it } from "vitest";
import { generateLevel1 } from "../bench/generators";
import { runAnalysersSync, type Sample } from "../src/analyse";
import { runLoop, INITIAL_RDL, type LoopRound } from "../src/loop/controller";
import { applyPatch } from "../src/loop/patch";
import { buildDigest } from "../src/loop/digest";
import type { ProposeRequest, ProposeResponse } from "../src/loop/schema";
import type { Rdl } from "../src/engine";

const SAMPLE_RESPONSE = (patch: unknown, model = "scripted-model"): ProposeResponse => ({
  patches: [patch as ProposeResponse["patches"][number]],
  model,
  usage: { input: 100, output: 50 },
  ms: 12,
});

describe("analysers on a generated level 1 format", () => {
  const format = generateLevel1(7, 5);
  const training = format.files.slice(0, 4);
  const findings = runAnalysersSync(training, []);

  it("finds the record period, count relation, timestamp and column types", () => {
    const texts = findings.map((f) => `${f.kind}: ${f.text}`).join("\n");
    expect(texts).toMatch(/record-period: Records repeat every 8 bytes/);
    expect(texts).toMatch(/count: u16 LE at 0x0006 equals the record count/);
    expect(texts).toMatch(/timestamp: u32 LE at record offset 0 is increasing unix seconds/);
    expect(texts).toMatch(/number-type: s16 LE at record offset 4 is smooth/);
    expect(texts).toMatch(/number-type: u8 at record offset 6 is smooth/);
    expect(texts).toMatch(/number-type: u8 at record offset 7 is constant 0/);
    expect(texts).toMatch(/strings: ASCII string "DLG1"/);
  });

  it("keeps findings within the digest limit", () => {
    expect(findings.length).toBeLessThanOrEqual(40);
  });

  it("finds a known value across types and scales", () => {
    const file = format.files[0]!;
    const tempRaw = new DataView(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength).getInt16(12, true);
    const value = (tempRaw / 100).toFixed(2);
    const anchored = runAnalysersSync([file], [{ sample: 0, value, label: "Screen reading" }]);
    const anchorFinding = anchored.find((f) => f.kind === "anchor");
    expect(anchorFinding).toBeDefined();
    expect(anchorFinding?.text).toContain("0x000c");
  });
});

describe("proposal loop", () => {
  const format = generateLevel1(7, 5);
  const training = format.files.slice(0, 4);
  const trueRdl = format.trueRdl;
  const rootFields = trueRdl.root.type === "struct" ? trueRdl.root.fields : [];

  it("decodes the generated level 1 format from a replace patch and passes the held-out test", async () => {
    const seen: ProposeRequest[] = [];
    const rounds: LoopRound[] = [];
    const result = await runLoop({
      files: format.files,
      propose: async (request) => {
        seen.push(request);
        return SAMPLE_RESPONSE({ ops: [{ op: "replace", target: "body", fields: rootFields }], reason: "Full layout from the findings.", findings: ["f1"] });
      },
      onRound: (round) => rounds.push(round),
    });
    expect(seen.length).toBe(1);
    expect(result.stopped).toBe("solved");
    expect(result.rounds[0]?.verdict).toBe("accepted");
    expect(result.heldOut?.passed).toBe(true);
    expect(result.heldOut?.name).toBe(format.files[4]?.name);
    expect(result.figures.rebuilt).toBe(5);
    expect(result.figures.total).toBe(5);
    expect(result.figures.heldOut).toBe("passed");
    expect(result.figures.unexplainedPct).toBe(0);
    expect(result.figures.strongPct).toBeGreaterThan(0);
    expect(rounds).toHaveLength(1);
    // The held-out file never reaches the model.
    for (const excerpt of seen[0]!.excerpts) expect(excerpt.sample).toBeLessThan(4);
    expect(seen[0]!.description).toEqual(INITIAL_RDL);
  });

  it("rejects a patch with a wrong derived relation and recovers on the next round", async () => {
    const wrongFields = JSON.parse(JSON.stringify(rootFields)) as unknown[];
    const wrongRdl = {
      rdl: 1,
      endian: "le",
      root: { type: "struct", fields: wrongFields },
    } as Rdl;
    if (wrongRdl.root.type === "struct") {
      const count = wrongRdl.root.fields.find((f) => f.name === "count");
      if (count?.type === "int") count.derived = { countOf: "records", add: 1 };
    }
    let call = 0;
    const result = await runLoop({
      files: format.files,
      propose: async () => {
        call++;
        if (call === 1) {
          return SAMPLE_RESPONSE({
            ops: [{ op: "replace", target: "body", fields: wrongRdl.root.type === "struct" ? wrongRdl.root.fields : [] }],
            reason: "Guess count with an offset.",
            findings: [],
          });
        }
        return SAMPLE_RESPONSE({ ops: [{ op: "replace", target: "body", fields: rootFields }], reason: "Corrected.", findings: [] });
      },
    });
    expect(result.rounds[0]?.verdict).toBe("rejected");
    expect(result.rounds[0]?.failure?.file).toBe(training[0]?.name);
    expect(result.rounds[0]?.failure?.offset).toBe(6);
    expect(result.rounds[1]?.verdict).toBe("accepted");
    expect(result.stopped).toBe("solved");
  });

  it("stops after three rounds without progress and keeps the best description", async () => {
    const stuck = await runLoop({
      files: format.files,
      propose: async () => SAMPLE_RESPONSE({ ops: [{ op: "rename", target: "body", name: "stillUnknown" }], reason: "no change", findings: [] }),
    });
    expect(stuck.rounds).toHaveLength(3);
    expect(stuck.stopped).toBe("no_progress");
    expect(stuck.figures.unexplainedPct).toBe(100);
  });

  it("reports model unavailable without crashing", async () => {
    const result = await runLoop({
      files: format.files,
      propose: async () => {
        throw new Error("Model unavailable");
      },
    });
    expect(result.stopped).toBe("model_unavailable");
    expect(result.rounds[0]?.result).toBe("Model unavailable");
    expect(result.figures.heldOut).toBe("waiting");
  });

  it("treats unusable model output as a rejected round and retries until no progress", async () => {
    const result = await runLoop({
      files: format.files,
      propose: async () => {
        const error = new Error("Nexus Auto did not return a usable patch.") as Error & { code: string };
        error.code = "bad_model_output";
        throw error;
      },
    });
    expect(result.stopped).toBe("no_progress");
    expect(result.rounds).toHaveLength(3);
    expect(result.rounds[0]?.result).toBe("Reply was not a usable patch");
  });
});

describe("patch application and digest limits", () => {
  it("applies replace, retype, rename and setDerived", () => {
    const start: Rdl = INITIAL_RDL;
    const replaced = applyPatch(start, {
      ops: [{ op: "replace", target: "body", fields: [{ name: "a", type: "int", bits: 16 }, { name: "b", type: "int", bits: 16 }] }],
      reason: "split",
      findings: [],
    });
    expect(replaced.root.type === "struct" && replaced.root.fields.length).toBe(2);
    const retyped = applyPatch(replaced, {
      ops: [{ op: "retype", target: "b", node: { name: "b", type: "int", bits: 32 } }],
      reason: "wider",
      findings: [],
    });
    expect(retyped.root.type === "struct" && retyped.root.fields[1]?.type === "int" && retyped.root.fields[1].bits).toBe(32);
    const renamed = applyPatch(retyped, { ops: [{ op: "rename", target: "a", name: "alpha", unit: "°C" }], reason: "name", findings: [] });
    expect(renamed.root.type === "struct" && renamed.root.fields[0]?.name).toBe("alpha");
    const derived = applyPatch(renamed, {
      ops: [{ op: "setDerived", target: "alpha", derived: { fileSize: true } }],
      reason: "relation",
      findings: [],
    });
    expect(derived.root.type === "struct" && derived.root.fields[0]?.type === "int" && derived.root.fields[0].derived).toEqual({ fileSize: true });
    expect(() => applyPatch(start, { ops: [{ op: "rename", target: "missing", name: "x" }], reason: "bad", findings: [] })).toThrow();
  });

  it("flattens an anonymous struct in replace and accepts a checksum to a field ending at the checksum", () => {
    const replaced = applyPatch(INITIAL_RDL, {
      ops: [{ op: "replace", target: "body", fields: [{ type: "struct", fields: [{ name: "magic", type: "const", hex: "544C4F47" }, { name: "rest", type: "unknown", length: "toEnd" }] }] as unknown as Record<string, unknown>[] }],
      reason: "wrapped",
      findings: [],
    });
    expect(replaced.root.type === "struct" && replaced.root.fields.map((f) => f.name)).toEqual(["magic", "rest"]);
  });

  it("caps findings, excerpts and failures in the digest", () => {
    const big: Sample = { name: "big", bytes: new Uint8Array(5000) };
    const files = Array.from({ length: 12 }, (_, i) => ({ name: `f${i}`, bytes: big.bytes }));
    const digest = buildDigest({
      runId: "r",
      round: 1,
      mode: "structure",
      description: INITIAL_RDL,
      files,
      findings: Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, kind: "strings", text: "x" })),
      anchors: [{ sample: 0, value: "1" }],
      failures: Array.from({ length: 9 }, (_, i) => ({ sample: `s${i}`, offset: 0, expected: "a", actual: "b" })),
      note: "n".repeat(900),
    });
    expect(digest.findings.length).toBeLessThanOrEqual(40);
    expect(digest.failures.length).toBeLessThanOrEqual(5);
    expect(digest.note?.length).toBeLessThanOrEqual(500);
    const totalBytes = digest.excerpts.reduce((sum, e) => sum + e.hex.length / 2, 0);
    expect(totalBytes).toBeLessThanOrEqual(4096);
  });
});
