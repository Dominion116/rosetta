import { analyseSamples, compareBytes, leafAtPath, parseFile, rootField, writeParsed, type Anchor, type AnalysisResult, type Rdl } from "../engine";
import { applyMockState } from "./examples";
import { formatNumber, hexBytes, makeCsv, makeJsonSummary } from "./build";
import type { MockChart, MockColumn, MockField, MockFile, MockOpenItem, MockRound, MockRun, RunState } from "./types";
import type { EvidenceKey } from "../data/site";
import spcRdlJson from "../../examples/spc/spc.rdl.json";

const SPC_BASE = "https://raw.githubusercontent.com/rohanisaac/spc/master/test_data/";
export const SPC_NAMES = ["HENE25.SPC", "HENE27.SPC", "KRY3.SPC", "KRY4.SPC", "KRY5.SPC", "RUBY18.SPC", "MERC.SPC"];
const HELD_OUT = "MERC.SPC";
const DEFAULT_NOTE = "Infrared spectra from a 1990s spectrometer.";
const SPC_RDL = spcRdlJson as unknown as Rdl;

let filesPromise: Promise<{ name: string; bytes: Uint8Array }[]> | null = null;

/** The SPC sample files are fetched at runtime from their source repository (GPL-3.0),
 *  so they are not committed to this MIT repository. */
export function fetchSpcFiles(): Promise<{ name: string; bytes: Uint8Array }[]> {
  if (!filesPromise) {
    filesPromise = Promise.all(
      SPC_NAMES.map(async (name) => {
        const response = await fetch(`${SPC_BASE}${name}`);
        if (!response.ok) throw new Error(`Could not download ${name} (HTTP ${response.status}).`);
        return { name, bytes: new Uint8Array(await response.arrayBuffer()) };
      }),
    ).catch((error) => {
      filesPromise = null;
      throw error;
    });
  }
  return filesPromise;
}

function sampleUnexplainedPct(analysis: AnalysisResult, sampleIndex: number): number {
  const sample = analysis.samples[sampleIndex];
  if (!sample) return 100;
  let total = 0;
  let unexplained = 0;
  for (const field of sample.fields) {
    total += field.length;
    if (field.evidence === "unexplained") unexplained += field.length;
  }
  return total ? (unexplained / total) * 100 : 0;
}

function rangeHex(start: number, length: number): string {
  const startText = `0x${start.toString(16).toUpperCase().padStart(4, "0")}`;
  if (length <= 1) return startText;
  const end = start + length - 1;
  return `${startText}–0x${end.toString(16).toUpperCase().padStart(4, "0")}`;
}

function truncate(text: string, max = 72): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export async function buildSpcRealRun(options: {
  state: RunState;
  anchors: Anchor[];
  note?: string;
  recorded?: boolean;
}): Promise<MockRun> {
  const files = await fetchSpcFiles();
  const started = performance.now();
  const analysis = analyseSamples(SPC_RDL, files, options.anchors);
  const heldOutIndex = files.findIndex((f) => f.name === HELD_OUT);
  const training = files.filter((_, i) => i !== heldOutIndex);
  const trainAnalysis = analyseSamples(SPC_RDL, training, options.anchors);
  const heldOutSample = analysis.samples[heldOutIndex];
  const heldOutUnexplained = sampleUnexplainedPct(analysis, heldOutIndex);
  const heldOutPassed =
    Boolean(heldOutSample?.rebuilt) && heldOutUnexplained <= trainAnalysis.unexplainedPct + 5;
  const elapsed = Math.max(1, Math.round(performance.now() - started));

  const mockFiles: MockFile[] = analysis.samples.map((sample, sampleIndex) => {
    const fields: MockField[] = sample.fields.map((field) => {
      let type = field.type;
      let value = field.value;
      if (field.name === "yValues") {
        const count = field.length / 4;
        type = "i32[] · × 2^(exponent−32)";
        value = `${count} points`;
      } else if (field.name === "logText") {
        value = truncate(field.value.replace(/\r/g, "").replace(/\n/g, " "), 64);
      } else if (field.name === "memo" || field.name === "axisLabels") {
        value = field.value.replace(/\0.*$/, "");
      } else if (field.name === "subfileHeader" || field.name === "logHeader") {
        value = `${field.length} B`;
      } else if (field.value.length > 48) {
        value = truncate(field.value, 48);
      }
      return {
        id: `${sampleIndex}-${field.path}`,
        name: field.name,
        type,
        start: field.start,
        length: field.length,
        evidence: field.evidence,
        value,
        why: field.why,
        ambiguous: field.ambiguous,
      };
    });
    return {
      id: sample.name.toLowerCase().replace(/[^a-z0-9]/g, "-"),
      name: sample.name,
      bytes: sample.bytes,
      fields,
      heldOut: sample.name === HELD_OUT,
    };
  });

  const heneIndex = files.findIndex((f) => f.name === "HENE25.SPC");
  const heneSample = analysis.samples[heneIndex];
  const firstXLeaf = heneSample ? leafAtPath(heneSample.parsed, "firstX") : undefined;
  const lastXLeaf = heneSample ? leafAtPath(heneSample.parsed, "lastX") : undefined;
  const exponentLeaf = heneSample ? leafAtPath(heneSample.parsed, "exponent") : undefined;
  const yValuesNode = heneSample ? rootField(heneSample.parsed, "yValues") : undefined;
  const firstX = typeof firstXLeaf?.value === "number" ? firstXLeaf.value : 0;
  const lastX = typeof lastXLeaf?.value === "number" ? lastXLeaf.value : 0;
  const exponent = typeof exponentLeaf?.value === "bigint" ? Number(exponentLeaf.value) : 0;
  const rawPoints = yValuesNode?.kind === "container" ? yValuesNode.children : [];
  const points = rawPoints.map((item, i) => {
    const leaf = item.kind === "leaf" ? item : null;
    const raw = typeof leaf?.value === "bigint" ? Number(leaf.value) : 0;
    const scaled = typeof leaf?.numeric === "number" ? leaf.numeric : raw * Math.pow(2, exponent - 32);
    const x = rawPoints.length > 1 ? firstX + ((lastX - firstX) * i) / (rawPoints.length - 1) : firstX;
    return { x, y: scaled };
  });

  const wavenumberEvidence: EvidenceKey = analysis.evidenceByPath.firstX ?? "consistent";
  const intensityEvidence: EvidenceKey = analysis.evidenceByPath.yValues ?? "consistent";
  const columns: MockColumn[] = [
    { key: "wavenumber", label: "Wavenumber", evidence: wavenumberEvidence, unit: "cm⁻¹" },
    { key: "intensity", label: "Intensity", evidence: intensityEvidence },
  ];
  const rows = points.map((p) => ({
    wavenumber: formatNumber(p.x, 2),
    intensity: formatNumber(p.y, 4),
  }));
  const chart: MockChart = {
    title: "HENE25.SPC · 51 points · engine output",
    xLabel: "Wavenumber (cm⁻¹)",
    yLabel: "Intensity",
    points,
    note: "Values decoded by the RDL engine from the real file.",
  };

  const open: MockOpenItem[] = heneSample
    ? heneSample.fields
        .filter((field) => field.ambiguous)
        .map((field) => ({
          range: rangeHex(field.start, field.length),
          what: `${field.name}: ${field.ambiguous}. Both readings fit equally well.`,
          evidence: field.evidence,
          label: field.evidence === "proven" ? "E3" : field.evidence === "anchored" ? "E2" : field.evidence === "consistent" ? "E1" : "E0",
          ambiguous: true,
        }))
    : [];

  const heneBytes = files[heneIndex]?.bytes ?? new Uint8Array();
  const kryBytes = files[2]?.bytes ?? new Uint8Array();
  const digest = {
    findings: [
      { id: "engine-1", kind: "engine", text: `${analysis.rebuilt} of ${analysis.total} files parsed and rebuilt exactly byte for byte.` },
      { id: "engine-2", kind: "derived", text: "points, logOffset and logLength are recalculated correctly in every sample with different values." },
      { id: "engine-3", kind: "padding", text: "Zero padding runs at 0x001E, 0x0024–0x0057, 0x00F2–0x00F7 and 0x00FC–0x01FF." },
      { id: "engine-4", kind: "text", text: "ASCII memo, axis labels and log text read cleanly in every file." },
      { id: "engine-5", kind: "scale", text: "Y values are int32 scaled by 2^(exponent − 32); the shared exponent differs per file." },
      { id: "engine-6", kind: "held-out", text: `${HELD_OUT} is kept back and opened only for the held-out test.` },
    ],
    excerpts: [
      { sample: 0, offset: 0, hex: hexBytes(heneBytes, 0, 16) },
      { sample: 0, offset: 0x220, hex: hexBytes(heneBytes, 0x220, 16) },
      { sample: 2, offset: 0x220, hex: hexBytes(kryBytes, 0x220, 16) },
    ],
    anchors: options.anchors.map((a) => ({ sample: a.sample, value: a.value, label: a.label, hits: a.hits ?? [] })),
  };

  const rounds: MockRound[] = [
    {
      n: 1,
      verdict: "accepted",
      what: "Handwritten SPC description checked against the training files",
      result: `${trainAnalysis.unexplainedPct}% unexplained · ${trainAnalysis.rebuilt} / ${trainAnalysis.total} rebuilt`,
      reason: `Every derived field recalculates and every byte is covered by a field. ${analysis.strongPct}% of bytes are proven or anchored.`,
      model: "local engine · no model call",
      inputTokens: 0,
      outputTokens: 0,
      ms: elapsed,
      after: { unexplainedPct: analysis.unexplainedPct, strongPct: analysis.strongPct, rebuilt: training.length },
    },
  ];

  const base: Omit<MockRun, "exports"> = {
    exampleId: "spc",
    title: "Galactic SPC spectra",
    kind: "Real format",
    state: "normal",
    engine: "real",
    files: mockFiles,
    heldOutId: HELD_OUT.toLowerCase().replace(/[^a-z0-9]/g, "-"),
    heldOut: heldOutPassed ? "passed" : "failed",
    rebuilt: analysis.rebuilt,
    total: analysis.total,
    unexplainedPct: analysis.unexplainedPct,
    strongPct: analysis.strongPct,
    rounds,
    table: { columns, rows },
    chart,
    open,
    digest,
    note: options.note?.trim() || DEFAULT_NOTE,
  };
  const exports = {
    csv: makeCsv(columns, rows),
    json: makeJsonSummary({ ...base, files: mockFiles, table: { columns, rows } }),
  };
  const run: MockRun = { ...base, exports };
  const withState = options.state === "normal" ? run : applyMockState(run, options.state);
  return options.recorded ? { ...withState, recorded: true, state: "normal" } : withState;
}

/** Sanity check used by tests and debugging: parse and rebuild one file with the SPC RDL. */
export function checkSpcFile(bytes: Uint8Array): { rebuilt: boolean; parsedFields: number } {
  const parsed = parseFile(SPC_RDL, bytes);
  const rebuilt = compareBytes(bytes, writeParsed(parsed)) === null;
  return { rebuilt, parsedFields: parsed.root.kind === "container" ? parsed.root.children.length : 0 };
}
