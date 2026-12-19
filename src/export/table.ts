import type { AnalysisResult, DecodedContainer, DecodedLeaf, DecodedNode } from "../engine";
import type { EvidenceKey } from "../data/site";
import type { MockChart, MockColumn } from "../mock/types";

function leafCell(leaf: DecodedLeaf): string {
  if (leaf.nodeType === "time") return leaf.display;
  if (leaf.nodeType === "text") return leaf.display;
  if (typeof leaf.numeric === "number" && Number.isFinite(leaf.numeric)) {
    if (typeof leaf.value === "bigint" && leaf.numeric === Number(leaf.value)) return leaf.value.toString();
    return Number(leaf.numeric.toFixed(6)).toString();
  }
  return leaf.display;
}

function evidenceOf(analysis: AnalysisResult, path: string): EvidenceKey {
  return analysis.evidenceByPath[path] ?? "consistent";
}

function largestRecordArray(node: DecodedNode): DecodedContainer | null {
  if (node.kind !== "container") return null;
  let best: DecodedContainer | null = null;
  const consider = (candidate: DecodedContainer) => {
    if (candidate.nodeType !== "array" || candidate.children.length < 2) return;
    const first = candidate.children[0];
    if (!first || first.kind !== "container" || first.nodeType !== "struct") return;
    if (!best || candidate.children.length > best.children.length) best = candidate;
  };
  if (node.nodeType === "array") consider(node);
  for (const child of node.children) {
    const found = largestRecordArray(child);
    if (found && (!best || found.children.length > best.children.length)) best = found;
  }
  return best;
}

export function buildTableFromAnalysis(
  analysis: AnalysisResult,
  sampleIndex = 0,
): { columns: MockColumn[]; rows: Record<string, string>[]; chart?: MockChart; sampleName: string } {
  const sample = analysis.samples[sampleIndex];
  if (!sample) return { columns: [], rows: [], sampleName: "" };
  const records = largestRecordArray(sample.parsed.root);
  if (records) {
    const firstItem = records.children[0];
    if (firstItem && firstItem.kind === "container") {
      const fields = firstItem.children.filter((c): c is DecodedLeaf => c.kind === "leaf");
      const columns: MockColumn[] = fields.map((field) => ({
        key: field.name,
        label: field.name.replace(/_/g, " "),
        evidence: evidenceOf(analysis, field.path),
      }));
      const rows: Record<string, string>[] = [];
      for (const item of records.children) {
        if (item.kind !== "container") continue;
        const row: Record<string, string> = {};
        for (const field of item.children) {
          if (field.kind === "leaf") row[field.name] = leafCell(field);
        }
        rows.push(row);
      }
      return { columns, rows, chart: buildChart(sample.name, columns, rows), sampleName: sample.name };
    }
  }
  // Fall back to top-level fields as a single row.
  const fields = sample.fields.filter((f) => f.evidence !== "unexplained");
  const columns: MockColumn[] = fields.map((f) => ({ key: f.path, label: f.name, evidence: f.evidence }));
  const row: Record<string, string> = {};
  for (const f of fields) row[f.path] = f.value;
  return { columns, rows: fields.length ? [row] : [], sampleName: sample.name };
}

function buildChart(sampleName: string, columns: MockColumn[], rows: Record<string, string>[]): MockChart | undefined {
  if (rows.length < 2) return undefined;
  const numeric = columns
    .map((column) => {
      const values = rows.map((row) => Number(row[column.key]));
      const valid = values.filter((v) => Number.isFinite(v));
      if (valid.length < rows.length * 0.8) return null;
      const min = Math.min(...valid);
      const max = Math.max(...valid);
      return { column, values, range: max - min };
    })
    .filter((c): c is { column: MockColumn; values: number[]; range: number } => c !== null && c.range > 0);
  if (numeric.length === 0) return undefined;
  // Prefer a temperature-like column, otherwise the one with the widest range.
  const y =
    numeric.find((c) => /temp|value|signal|pressure|reading/i.test(c.column.label)) ??
    [...numeric].sort((a, b) => b.range - a.range)[0]!;
  return {
    title: `${sampleName} · ${rows.length} rows`,
    xLabel: "Row",
    yLabel: y.column.label,
    points: y.values.map((value, i) => ({ x: i + 1, y: value })),
    note: "Values decoded by the RDL engine from the real file.",
  };
}

export function jsonFromAnalysis(
  analysis: AnalysisResult,
  meta: { title: string; exampleId: string; figures: Record<string, unknown> },
): string {
  return JSON.stringify(
    {
      format: "rosetta-run",
      version: 1,
      example: meta.exampleId,
      title: meta.title,
      figures: meta.figures,
      description: analysis.rdl,
      score: analysis.score,
      nodeCount: analysis.nodeCount,
      samples: analysis.samples.map((sample) => ({
        name: sample.name,
        bytes: sample.bytes.length,
        rebuilt: sample.rebuilt,
        fields: sample.fields.map((field) => ({
          name: field.name,
          path: field.path,
          type: field.type,
          start: field.start,
          length: field.length,
          evidence: field.evidence,
          value: field.value,
          why: field.why,
          ...(field.ambiguous ? { ambiguous: field.ambiguous } : {}),
        })),
      })),
    },
    null,
    2,
  );
}
