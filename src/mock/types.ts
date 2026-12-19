import type { EvidenceKey } from "../data/site";

/** Typed mock run. It mirrors the shape the engine and loop will produce in Phases C and D,
 *  so wiring the real run in later replaces the mock without redesigning screens. */

export type MockField = {
  id: string;
  name: string;
  type: string;
  start: number;
  length: number;
  evidence: EvidenceKey;
  value: string;
  why: string;
  /** Row index for meaning tables. */
  record?: number;
  /** Alternative reading when a field is ambiguous (PRD 5.3 rule 6). */
  ambiguous?: string;
};

export type MockFile = {
  id: string;
  name: string;
  bytes: Uint8Array;
  fields: MockField[];
  heldOut?: boolean;
};

export type MockRound = {
  n: number;
  verdict: "accepted" | "rejected";
  what: string;
  result: string;
  reason: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  ms: number;
  after?: { unexplainedPct: number; strongPct: number; rebuilt: number };
  failure?: { file: string; offset: number; expected: string; actual: string; field: string };
};

export type MockColumn = { key: string; label: string; evidence: EvidenceKey; unit?: string };

export type MockChart = {
  title: string;
  xLabel: string;
  yLabel: string;
  points: { x: number; y: number }[];
  note: string;
};

export type MockOpenItem = {
  range: string;
  what: string;
  evidence: EvidenceKey;
  label: string;
  ambiguous?: boolean;
};

export type MockDigest = {
  findings: { id: string; kind: string; text: string }[];
  excerpts: { sample: number; offset: number; hex: string }[];
  anchors: { sample: number; value: string; label?: string; hits?: number[] }[];
};

export type RunState =
  | "normal"
  | "no-progress"
  | "compressed"
  | "unrelated"
  | "model-unavailable"
  | "budget";

export type MockRun = {
  exampleId: string;
  title: string;
  kind: string;
  state: RunState;
  recorded?: boolean;
  /** "real" when fields, evidence and figures come from the RDL engine. */
  engine?: "real" | "mock";
  files: MockFile[];
  heldOutId: string | null;
  heldOut: "waiting" | "passed" | "failed" | "none";
  rebuilt: number;
  total: number;
  unexplainedPct: number;
  strongPct: number;
  rounds: MockRound[];
  table: { columns: MockColumn[]; rows: Record<string, string>[] };
  chart?: MockChart;
  open: MockOpenItem[];
  digest: MockDigest;
  note: string;
  exports: { csv: string; json: string };
  unrelated?: { fileId: string; note: string };
};

export type MockExample = {
  id: string;
  name: string;
  kind: string;
  filesLabel: string;
  note: string;
  bar: [EvidenceKey, number][];
  build: (state: RunState) => MockRun;
};
