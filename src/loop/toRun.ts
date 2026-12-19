import type { AnalysisResult, Anchor } from "../engine";
import type { Finding, Sample } from "../analyse/types";
import type { MockChart, MockColumn, MockDigest, MockField, MockFile, MockOpenItem, MockRound, MockRun, RunState } from "../mock/types";
import { formatBytes } from "../mock/build";
import type { LoopResult, LoopRound } from "./controller";
import { buildTableFromAnalysis, jsonFromAnalysis } from "../export/table";
import { csvFromColumns } from "../export/csv";

function rangeHex(start: number, length: number): string {
  const startText = `0x${start.toString(16).toUpperCase().padStart(4, "0")}`;
  if (length <= 1) return startText;
  return `${startText}–0x${(start + length - 1).toString(16).toUpperCase().padStart(4, "0")}`;
}

function truncate(text: string, max = 64): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function mapLoopRound(round: LoopRound): MockRound {
  return {
    n: round.n,
    verdict: round.verdict,
    what: round.what,
    result: round.result,
    reason: round.reason,
    model: round.model,
    inputTokens: round.inputTokens,
    outputTokens: round.outputTokens,
    ms: round.ms,
    ...(round.after ? { after: round.after } : {}),
    ...(round.failure
      ? {
          failure: {
            file: round.failure.file,
            offset: round.failure.offset,
            expected: round.failure.expected,
            actual: round.failure.actual,
            field: round.failure.field,
          },
        }
      : {}),
  };
}

export function filesFromAnalysis(
  analysis: AnalysisResult,
  originalFiles: Sample[],
  heldOutId: string | null,
): MockFile[] {
  return originalFiles.map((original, sampleIndex) => {
    const sample = analysis.samples.find((s) => s.name === original.name);
    const id = original.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
    if (!sample) {
      return {
        id,
        name: original.name,
        bytes: original.bytes,
        heldOut: id === heldOutId,
        fields: [
          {
            id: `${sampleIndex}-body`,
            name: "body",
            type: "unknown · toEnd",
            start: 0,
            length: original.bytes.length,
            evidence: "unexplained",
            value: `${formatBytes(original.bytes.length)} unexplained`,
            why: "Located, not decoded.",
          },
        ],
      };
    }
    const fields: MockField[] = sample.fields.map((field) => ({
      id: `${sampleIndex}-${field.path}`,
      name: field.name,
      type: field.type,
      start: field.start,
      length: field.length,
      evidence: field.evidence,
      value: truncate(field.value),
      why: field.why,
      ...(field.ambiguous ? { ambiguous: field.ambiguous } : {}),
    }));
    return { id, name: original.name, bytes: original.bytes, fields, heldOut: id === heldOutId };
  });
}

function openFromAnalysis(analysis: AnalysisResult): MockOpenItem[] {
  const sample = analysis.samples[0];
  if (!sample) return [];
  return sample.fields
    .filter((field) => field.ambiguous)
    .map((field) => ({
      range: rangeHex(field.start, field.length),
      what: `${field.name}: ${field.ambiguous}. Both readings fit equally well.`,
      evidence: field.evidence,
      label: field.evidence === "proven" ? "E3" : field.evidence === "anchored" ? "E2" : field.evidence === "consistent" ? "E1" : "E0",
      ambiguous: true,
    }));
}

export function buildInitialLiveRun(options: {
  files: Sample[];
  title: string;
  kind: string;
  note: string;
  digest: MockDigest;
  exampleId: string;
}): MockRun {
  const heldOutId = options.files.length >= 4 ? (options.files[options.files.length - 1]?.name.toLowerCase().replace(/[^a-z0-9]/g, "-") ?? null) : null;
  const files: MockFile[] = options.files.map((file, index) => {
    const id = file.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
    return {
      id,
      name: file.name,
      bytes: file.bytes,
      heldOut: id === heldOutId,
      fields: [
        {
          id: `${index}-body`,
          name: "body",
          type: "unknown · toEnd",
          start: 0,
          length: file.bytes.length,
          evidence: "unexplained",
          value: `${formatBytes(file.bytes.length)} unexplained`,
          why: "Located, not decoded.",
        },
      ],
    };
  });
  const training = files.filter((f) => !f.heldOut).length;
  const columns: MockColumn[] = [];
  const rows: Record<string, string>[] = [];
  return {
    exampleId: options.exampleId,
    title: options.title,
    kind: options.kind,
    state: "normal",
    engine: "real",
    files,
    heldOutId,
    heldOut: heldOutId ? "waiting" : "none",
    rebuilt: training,
    total: files.length,
    unexplainedPct: 100,
    strongPct: 0,
    rounds: [],
    table: { columns, rows },
    open: [{ range: "0x0000–end", what: "Nothing explained yet. Every byte is still unknown.", evidence: "unexplained", label: "E0" }],
    digest: options.digest,
    note: options.note,
    exports: { csv: "", json: "" },
  };
}

export function mergeAnalysisIntoRun(run: MockRun, analysis: AnalysisResult, originalFiles: Sample[]): MockRun {
  const files = filesFromAnalysis(analysis, originalFiles, run.heldOutId);
  return {
    ...run,
    files,
    unexplainedPct: analysis.unexplainedPct,
    strongPct: analysis.strongPct,
  };
}

export function buildRunFromLoop(options: {
  result: LoopResult;
  files: Sample[];
  title: string;
  kind: string;
  exampleId: string;
  note: string;
  digest: MockDigest;
  anchors: Anchor[];
  recorded?: boolean;
}): MockRun {
  const { result } = options;
  const heldOutId = options.files.length >= 4 ? (options.files[options.files.length - 1]?.name.toLowerCase().replace(/[^a-z0-9]/g, "-") ?? null) : null;
  const mockFiles = filesFromAnalysis(result.analysis, options.files, heldOutId);
  const table = buildTableFromAnalysis(result.analysis, 0);
  const columns = table.columns;
  const rows = table.rows;
  const chart: MockChart | undefined = table.chart;
  const rounds = result.rounds.map(mapLoopRound);
  const state: RunState = result.stopped === "model_unavailable" ? "model-unavailable" : "normal";
  const open: MockOpenItem[] = openFromAnalysis(result.analysis);
  if (open.length === 0 && result.figures.unexplainedPct > 0) {
    open.push({ range: "0x0000–end", what: "Some bytes remain unexplained.", evidence: "unexplained", label: "E0" });
  }
  const digest: MockDigest = {
    ...options.digest,
    anchors: options.anchors.map((a) => ({ sample: a.sample, value: a.value, label: a.label, hits: a.hits ?? [] })),
  };
  const base: Omit<MockRun, "exports"> = {
    exampleId: options.exampleId,
    title: options.title,
    kind: options.kind,
    state,
    engine: "real",
    recorded: options.recorded,
    files: mockFiles,
    heldOutId,
    heldOut: result.figures.heldOut,
    rebuilt: result.figures.rebuilt,
    total: result.figures.total,
    unexplainedPct: result.figures.unexplainedPct,
    strongPct: result.figures.strongPct,
    rounds,
    table: { columns, rows },
    ...(chart ? { chart } : {}),
    open,
    digest,
    note: options.note,
  };
  const exports = {
    csv: csvFromColumns(columns, rows),
    json: jsonFromAnalysis(result.analysis, {
      title: options.title,
      exampleId: options.exampleId,
      figures: {
        rebuilt: `${result.figures.rebuilt} / ${result.figures.total}`,
        heldOut: result.figures.heldOut,
        unexplainedPct: result.figures.unexplainedPct,
        provenOrAnchoredPct: result.figures.strongPct,
      },
    }),
  };
  return { ...base, exports };
}

export function digestPreviewFromFindings(files: Sample[], findings: Finding[], anchors: Anchor[]): MockDigest {
  const training = files.length >= 4 ? files.slice(0, -1) : files;
  const excerpts: { sample: number; offset: number; hex: string }[] = [];
  let used = 0;
  const add = (sample: number, offset: number, length: number) => {
    const file = training[sample];
    if (!file) return;
    const size = Math.min(length, file.bytes.length - offset);
    if (size <= 0 || used + size > 4096) return;
    excerpts.push({ sample, offset, hex: Array.from(file.bytes.subarray(offset, offset + size), (b) => b.toString(16).toUpperCase().padStart(2, "0")).join("") });
    used += size;
  };
  training.forEach((file, i) => {
    add(i, 0, Math.min(48, file.bytes.length));
    if (i < 2 && file.bytes.length > 64) add(i, 48, 48);
  });
  return {
    findings: findings.slice(0, 40).map((f) => ({ id: f.id, kind: f.kind, text: f.text })),
    excerpts,
    anchors: anchors.map((a) => ({ sample: a.sample, value: a.value, label: a.label, hits: a.hits ?? [] })),
  };
}
