import {
  analyseSamples,
  compareBytes,
  parseFile,
  writeParsed,
  type AnalysisResult,
  type Anchor,
  type DecodedNode,
  type Rdl,
} from "../src/engine";
import type { GeneratedFormat } from "./generators";
import type { LoopResult } from "../src/loop/controller";

export type BorderSig = {
  root: { start: number; length: number }[];
  record?: { offset: number; length: number }[];
};

export function decodedBorderSignature(rdl: Rdl, sampleBytes: Uint8Array): BorderSig {
  const parsed = parseFile(rdl, sampleBytes);
  const root = parsed.root;
  const children = root.kind === "container" ? root.children : [root];
  const rootSig = children.map((c) => ({ start: c.start, length: c.end - c.start }));
  let record: BorderSig["record"];
  let best: DecodedNode | null = null;
  const findArray = (node: DecodedNode) => {
    if (node.kind !== "container") return;
    if (node.nodeType === "array") {
      const first = node.children[0];
      if (first && first.kind === "container" && first.nodeType === "struct") {
        if (!best || node.children.length > (best as { children?: DecodedNode[] }).children!.length) best = node;
      }
    }
    for (const child of node.children) findArray(child);
  };
  findArray(root);
  if (best) {
    const arrayNode = best as { children: DecodedNode[] };
    const first = arrayNode.children[0];
    if (first && first.kind === "container") {
      record = first.children.map((c) => ({ offset: c.start - first.start, length: c.end - c.start }));
    }
  }
  return { root: rootSig, ...(record ? { record } : {}) };
}

export function truthBorders(format: GeneratedFormat): BorderSig {
  return decodedBorderSignature(format.trueRdl, format.files[0]!.bytes);
}

export function compareBorders(candidate: Rdl, format: GeneratedFormat): { root: boolean; record: boolean; all: boolean } {
  try {
    const got = decodedBorderSignature(candidate, format.files[0]!.bytes);
    const want = truthBorders(format);
    const root = JSON.stringify(got.root) === JSON.stringify(want.root);
    const record = JSON.stringify(got.record ?? null) === JSON.stringify(want.record ?? null);
    return { root, record, all: root && record };
  } catch {
    return { root: false, record: false, all: false };
  }
}

export function bordersMatch(candidate: Rdl, format: GeneratedFormat): boolean {
  return compareBorders(candidate, format).all;
}

function walkLeaves(node: DecodedNode, cb: (leaf: Extract<DecodedNode, { kind: "leaf" }>) => void): void {
  if (node.kind === "leaf") {
    cb(node);
    return;
  }
  for (const child of node.children) walkLeaves(child, cb);
}

function proofSpans(rdl: Rdl, sampleBytes: Uint8Array): Set<string> {
  const spans = new Set<string>();
  const parsed = parseFile(rdl, sampleBytes);
  walkLeaves(parsed.root, (leaf) => {
    if (leaf.checksumMatched || leaf.derived) {
      spans.add(`${leaf.start}:${leaf.end}:${leaf.checksumMatched ? "checksum" : "derived"}`);
    }
  });
  return spans;
}

/** Counts fields labelled Proven that do not correspond to a true derived or checksum field. */
export function provenWrongCount(analysis: AnalysisResult, format: GeneratedFormat): number {
  try {
    const truth = proofSpans(format.trueRdl, format.files[0]!.bytes);
    const sample = analysis.samples[0];
    if (!sample) return 0;
    let wrong = 0;
    walkLeaves(sample.parsed.root, (leaf) => {
      if (analysis.evidenceByPath[leaf.path] !== "proven") return;
      const key = `${leaf.start}:${leaf.end}:${leaf.checksumMatched ? "checksum" : "derived"}`;
      if (!truth.has(key)) wrong++;
    });
    return wrong;
  } catch {
    return 0;
  }
}

export type RunMetrics = {
  mode: "analysers-only" | "nexus-auto";
  decoded: boolean;
  rebuilt: number;
  total: number;
  heldOut: "passed" | "failed" | "none" | "waiting";
  unexplainedPct: number;
  strongPct: number;
  bordersCorrect: boolean;
  rootBordersCorrect: boolean;
  recordBordersCorrect: boolean;
  provenWrong: number;
  trainingInvariant: boolean;
  rounds: number;
  acceptedRounds: number;
  rejectedRounds: number;
  models: string[];
  inputTokens: number;
  outputTokens: number;
  ms: number;
  stopped: string;
  error?: string;
};

export function evaluateBaselineRdl(rdl: Rdl, format: GeneratedFormat, anchors: Anchor[], ms: number): RunMetrics {
  const training = format.files.slice(0, -1);
  const held = format.files[format.files.length - 1]!;
  const base: RunMetrics = {
    mode: "analysers-only",
    decoded: false,
    rebuilt: 0,
    total: format.files.length,
    heldOut: "waiting",
    unexplainedPct: 100,
    strongPct: 0,
    bordersCorrect: false,
    rootBordersCorrect: false,
    recordBordersCorrect: false,
    provenWrong: 0,
    trainingInvariant: false,
    rounds: 0,
    acceptedRounds: 0,
    rejectedRounds: 0,
    models: [],
    inputTokens: 0,
    outputTokens: 0,
    ms,
    stopped: "fixed-rules",
  };
  try {
    const trainAnalysis = analyseSamples(rdl, training, anchors);
    const trainingInvariant = trainAnalysis.rebuilt === training.length && trainAnalysis.mismatches.length === 0;
    let rebuiltHeld = false;
    try {
      const parsed = parseFile(rdl, held.bytes);
      rebuiltHeld = compareBytes(held.bytes, writeParsed(parsed)) === null;
    } catch {
      rebuiltHeld = false;
    }
    const allAnalysis = rebuiltHeld ? analyseSamples(rdl, format.files, anchors) : trainAnalysis;
    const heldSample = allAnalysis.samples[format.files.length - 1];
    let heldUnexplained = 100;
    if (heldSample) {
      let total = 0;
      let unexplained = 0;
      for (const field of heldSample.fields) {
        total += field.length;
        if (field.evidence === "unexplained") unexplained += field.length;
      }
      heldUnexplained = total ? Math.round((unexplained / total) * 1000) / 10 : 100;
    }
    const heldPassed = rebuiltHeld && heldUnexplained <= trainAnalysis.unexplainedPct + 5;
    const finalAnalysis = heldPassed ? allAnalysis : trainAnalysis;
    const figures = {
      rebuilt: training.length + (heldPassed ? 1 : 0),
      heldOut: heldPassed ? ("passed" as const) : ("failed" as const),
      unexplainedPct: heldPassed ? allAnalysis.unexplainedPct : trainAnalysis.unexplainedPct,
      strongPct: heldPassed ? allAnalysis.strongPct : trainAnalysis.strongPct,
    };
    return {
      ...base,
      rebuilt: figures.rebuilt,
      heldOut: figures.heldOut,
      unexplainedPct: figures.unexplainedPct,
      strongPct: figures.strongPct,
      decoded: heldPassed && figures.unexplainedPct === 0,
      ...(() => {
        const borders = compareBorders(rdl, format);
        return { bordersCorrect: borders.all, rootBordersCorrect: borders.root, recordBordersCorrect: borders.record };
      })(),
      provenWrong: provenWrongCount(finalAnalysis, format),
      trainingInvariant,
    };
  } catch (error) {
    return { ...base, error: error instanceof Error ? error.message : String(error) };
  }
}

export function evaluateLoopResult(result: LoopResult, format: GeneratedFormat, ms: number): RunMetrics {
  const accepted = result.rounds.filter((r) => r.verdict === "accepted");
  const rejected = result.rounds.filter((r) => r.verdict === "rejected");
  return {
    mode: "nexus-auto",
    decoded: result.figures.heldOut === "passed" && result.figures.unexplainedPct === 0,
    rebuilt: result.figures.rebuilt,
    total: result.figures.total,
    heldOut: result.figures.heldOut,
    unexplainedPct: result.figures.unexplainedPct,
    strongPct: result.figures.strongPct,
    ...(() => {
      const borders = compareBorders(result.rdl, format);
      return { bordersCorrect: borders.all, rootBordersCorrect: borders.root, recordBordersCorrect: borders.record };
    })(),
    provenWrong: provenWrongCount(result.analysis, format),
    trainingInvariant: result.trainingAnalysis.rebuilt === format.files.length - 1 && result.trainingAnalysis.mismatches.length === 0,
    rounds: result.rounds.length,
    acceptedRounds: accepted.length,
    rejectedRounds: rejected.length,
    models: [...new Set(result.rounds.map((r) => r.model).filter((m) => m !== "unknown"))],
    inputTokens: result.rounds.reduce((s, r) => s + r.inputTokens, 0),
    outputTokens: result.rounds.reduce((s, r) => s + r.outputTokens, 0),
    ms,
    stopped: result.stopped,
  };
}
