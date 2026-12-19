import { compareBytes, writeParsed } from "./write";
import {
  parseFile,
  type DecodedContainer,
  type DecodedLeaf,
  type DecodedNode,
  type ParsedFile,
} from "./parse";
import type { ArrayNode, Node, Rdl } from "./rdl";
import type { EvidenceKey } from "../data/site";

export type Anchor = { sample: number; value: string; label?: string; hits?: number[] };

export type FieldEvidence = {
  path: string;
  name: string;
  type: string;
  start: number;
  length: number;
  evidence: EvidenceKey;
  value: string;
  why: string;
  ambiguous?: string;
  derived?: boolean;
};

export type SampleResult = {
  name: string;
  bytes: Uint8Array;
  parsed: ParsedFile;
  rebuilt: boolean;
  fields: FieldEvidence[];
};

export type AnalysisResult = {
  rdl: Rdl;
  samples: SampleResult[];
  evidenceByPath: Record<string, EvidenceKey>;
  whyByPath: Record<string, string>;
  rebuilt: number;
  total: number;
  mismatches: { sample: string; offset: number; expected: string; actual: string; field?: string }[];
  unexplainedPct: number;
  strongPct: number;
  score: number;
  nodeCount: number;
};

const LEVELS: EvidenceKey[] = ["unexplained", "consistent", "anchored", "proven"];
const rank: Record<EvidenceKey, number> = { unexplained: 0, consistent: 1, anchored: 2, proven: 3 };

function walkLeaves(rdlNode: Node, decoded: DecodedNode, cb: (rdlNode: Node, leaf: DecodedLeaf) => void): void {
  if (rdlNode.type === "struct") {
    if (decoded.kind !== "container") return;
    rdlNode.fields.forEach((field, i) => {
      const child = decoded.children[i];
      if (child) walkLeaves(field, child, cb);
    });
    return;
  }
  if (rdlNode.type === "array") {
    if (decoded.kind !== "container") return;
    for (const item of decoded.children) walkLeaves(rdlNode.item, item, cb);
    return;
  }
  if (rdlNode.type === "switch") {
    const chosen = rdlNode.cases[decoded.caseKey ?? ""] ?? rdlNode.default;
    if (chosen) walkLeaves(chosen, decoded, cb);
    return;
  }
  if (decoded.kind === "leaf") cb(rdlNode, decoded);
}

function collectArrayStats(
  rdlNode: Node,
  decoded: DecodedNode,
  sampleIndex: number,
  out: Map<string, { node: ArrayNode; counts: number[]; samples: number[] }>,
): void {
  if (rdlNode.type === "struct" && decoded.kind === "container") {
    rdlNode.fields.forEach((field, i) => {
      const child = decoded.children[i];
      if (child) collectArrayStats(field, child, sampleIndex, out);
    });
  } else if (rdlNode.type === "array" && decoded.kind === "container") {
    const entry = out.get(decoded.path) ?? { node: rdlNode, counts: [], samples: [] };
    entry.counts.push(decoded.children.length);
    entry.samples.push(sampleIndex);
    out.set(decoded.path, entry);
    for (const item of decoded.children) collectArrayStats(rdlNode.item, item, sampleIndex, out);
  } else if (rdlNode.type === "switch") {
    const chosen = rdlNode.cases[decoded.caseKey ?? ""] ?? rdlNode.default;
    if (chosen) collectArrayStats(chosen, decoded, sampleIndex, out);
  }
}

function isReadableText(bytes: Uint8Array): boolean {
  for (const b of bytes) {
    if (b === 9 || b === 10 || b === 13) continue;
    if (b < 32 || b > 126) return false;
  }
  return true;
}

function describeDerived(rdlNode: Node): string {
  if (rdlNode.type !== "int" || !rdlNode.derived) return "";
  const d = rdlNode.derived;
  if ("fileSize" in d) return "fileSize";
  if ("lengthOf" in d) return `lengthOf ${d.lengthOf}`;
  if ("offsetOf" in d) return `offsetOf ${d.offsetOf}`;
  return `countOf ${d.countOf}`;
}

function describeNode(rdlNode: Node): string {
  switch (rdlNode.type) {
    case "int": {
      const sign = rdlNode.signed ? "i" : "u";
      let out = `${sign}${rdlNode.bits}`;
      if (rdlNode.derived) out += ` · ${describeDerived(rdlNode)}`;
      if (rdlNode.scaleExp) out += ` · × 2^(${rdlNode.scaleExp.field}${rdlNode.scaleExp.bias ? (rdlNode.scaleExp.bias > 0 ? "+" : "") + rdlNode.scaleExp.bias : ""})`;
      else if (rdlNode.scale !== undefined || rdlNode.offset !== undefined) out += ` · × ${rdlNode.scale ?? 1}${rdlNode.offset ? ` + ${rdlNode.offset}` : ""}`;
      return out;
    }
    case "float":
      return `f${rdlNode.bits}`;
    case "text":
      return `${rdlNode.encoding} text`;
    case "const":
      return "const";
    case "array":
      return `array · ${rdlNode.count}`;
    case "switch":
      return "switch";
    case "checksum":
      return rdlNode.algorithm;
    case "time":
      return `time · ${rdlNode.epoch}`;
    case "pad":
      return "pad";
    case "unknown":
      return "bytes";
    case "struct":
      return "struct";
  }
}

function aggregateEvidence(children: EvidenceKey[]): EvidenceKey {
  if (children.length === 0) return "consistent";
  const counts = new Map<EvidenceKey, number>();
  for (const c of children) counts.set(c, (counts.get(c) ?? 0) + 1);
  let best: EvidenceKey = children[0] as EvidenceKey;
  let bestCount = -1;
  for (const level of LEVELS) {
    const count = counts.get(level) ?? 0;
    if (count >= bestCount && count > 0) {
      best = level;
      bestCount = count;
    }
  }
  return best;
}

function anchorMatches(leaf: DecodedLeaf, anchor: Anchor): boolean {
  if (anchor.hits && anchor.hits.some((h) => h >= leaf.start && h < leaf.end)) return true;
  const text = anchor.value.trim();
  if (text.length === 0) return false;
  if (leaf.nodeType === "text") {
    const full = typeof leaf.value === "string" ? leaf.value : leaf.display;
    return leaf.display === text || full === text;
  }
  const num = Number(text);
  if (Number.isFinite(num)) {
    if (typeof leaf.numeric === "number" && Math.abs(leaf.numeric - num) <= Math.max(1e-9, Math.abs(num) * 1e-9)) {
      return true;
    }
    if (typeof leaf.value === "bigint" && Number.isInteger(num) && leaf.value === BigInt(num)) return true;
    if (typeof leaf.value === "number" && leaf.value === num) return true;
  }
  return leaf.display === text;
}

function leafReason(
  rdlNode: Node,
  level: EvidenceKey,
  stats: { distinctValues: number; samples: number; constantLength?: number; arrayRule?: boolean },
): string {
  const node = rdlNode;
  if (level === "proven") {
    if (node.type === "checksum") return `Checksum recalculated and matching in ${stats.samples} samples.`;
    return `Recalculated as ${describeDerived(node)} in every sample, with ${stats.distinctValues} different values.`;
  }
  if (level === "anchored") return "Matches a known value you supplied.";
  if (level === "unexplained") {
    if (node.type === "unknown") return "Located, not decoded.";
    if (node.type === "const") return "Constant longer than 16 bytes that is not readable text.";
    if (stats.arrayRule) return "Long run of plain u8 values with no anchor or relation.";
    return "Nothing explains these bytes yet.";
  }
  // consistent
  if (node.type === "pad") return "Zero padding of known length in every sample.";
  if (node.type === "const") return "Constant bytes matching every sample.";
  if (node.type === "text") return "Reads cleanly in every sample.";
  if (node.type === "int" && node.derived) return "Recalculated relation has the same value in every sample.";
  if (node.type === "checksum") return "Checksum matches, but fewer than two samples confirm it.";
  if (node.type === "struct") return "Parses cleanly in every sample; fields are listed inside.";
  if (node.type === "array") return "Parses in every sample; no independent confirmation.";
  return "Parses in every sample; no independent confirmation.";
}

export function analyseSamples(
  rdlInput: Rdl | unknown,
  samplesInput: { name: string; bytes: Uint8Array }[],
  anchors: Anchor[] = [],
): AnalysisResult {
  const parsedSamples: SampleResult[] = [];
  const mismatches: AnalysisResult["mismatches"] = [];
  const leafStats = new Map<string, { rdlNode: Node; leaves: { sample: number; leaf: DecodedLeaf }[] }>();
  const arrayStats = new Map<string, { node: ArrayNode; counts: number[]; samples: number[] }>();
  let rdl: Rdl | null = null;

  samplesInput.forEach((sample, sampleIndex) => {
    const parsed = parseFile(rdlInput, sample.bytes);
    rdl = parsed.rdl;
    const rebuiltBytes = writeParsed(parsed);
    const mismatch = compareBytes(sample.bytes, rebuiltBytes);
    if (mismatch) {
      const field = findLeafAt(parsed.root, mismatch.offset)?.path;
      mismatches.push({ sample: sample.name, ...mismatch, field });
    }
    parsedSamples.push({ name: sample.name, bytes: sample.bytes, parsed, rebuilt: mismatch === null, fields: [] });
    walkLeaves(parsed.rdl.root, parsed.root, (rdlNode, leaf) => {
      const entry = leafStats.get(leaf.path) ?? { rdlNode, leaves: [] };
      entry.leaves.push({ sample: sampleIndex, leaf });
      leafStats.set(leaf.path, entry);
    });
    collectArrayStats(parsed.rdl.root, parsed.root, sampleIndex, arrayStats);
  });

  const evidenceByPath: Record<string, EvidenceKey> = {};
  const whyByPath: Record<string, string> = {};
  const ambiguousByPath: Record<string, string | undefined> = {};
  const derivedByPath: Record<string, boolean> = {};

  // Anchored leaves first, so the array u8 rule knows whether any item is anchored.
  const anchoredPaths = new Set<string>();
  for (const [path, stat] of leafStats) {
    for (const { sample, leaf } of stat.leaves) {
      const sampleAnchors = anchors.filter((a) => a.sample === sample);
      if (sampleAnchors.some((a) => anchorMatches(leaf, a))) anchoredPaths.add(path);
    }
    ambiguousByPath[path] = stat.rdlNode.ambiguous;
    derivedByPath[path] = stat.rdlNode.type === "int" && stat.rdlNode.derived !== undefined;
  }

  const arrayRulePaths = new Set<string>();
  for (const [arrayPath, stat] of arrayStats) {
    const item = stat.node.item;
    if (item.type === "int" && item.bits === 8 && !item.signed && !item.derived) {
      const maxItems = Math.max(...stat.counts);
      if (maxItems > 16) {
        const anyAnchored = [...anchoredPaths].some((p) => p.startsWith(`${arrayPath}[`));
        if (!anyAnchored) {
          arrayRulePaths.add(arrayPath);
        }
      }
    }
  }

  for (const [path, stat] of leafStats) {
    const rdlNode = stat.rdlNode;
    const samples = stat.leaves.length;
    const distinct = new Set(stat.leaves.map((l) => l.leaf.value?.toString() ?? l.leaf.display)).size;
    let level: EvidenceKey;
    if (rdlNode.type === "unknown") level = "unexplained";
    else if (rdlNode.type === "pad") level = "consistent";
    else if (rdlNode.type === "const") {
      const raw = stat.leaves[0]?.leaf.raw ?? new Uint8Array();
      level = raw.length > 16 && !isReadableText(raw) ? "unexplained" : "consistent";
    } else if (rdlNode.type === "checksum") {
      level = samples >= 2 ? "proven" : "consistent";
    } else if (rdlNode.type === "int" && rdlNode.derived) {
      level = samples >= 2 && distinct >= 2 ? "proven" : "consistent";
    } else if (anchoredPaths.has(path)) {
      level = "anchored";
    } else {
      level = "consistent";
    }
    const arrayParent = path.replace(/\[\d+\]$/, "");
    const arrayRule = arrayRulePaths.has(arrayParent) && /\[\d+\]$/.test(path);
    if (arrayRule) level = "unexplained";
    evidenceByPath[path] = level;
    whyByPath[path] = leafReason(rdlNode, level, {
      distinctValues: distinct,
      samples,
      constantLength: stat.leaves[0]?.leaf.raw.length,
      arrayRule,
    });
  }

  // Containers inherit an aggregate of their children.
  const aggregate = (decoded: DecodedNode): EvidenceKey => {
    if (decoded.kind === "leaf") {
      return evidenceByPath[decoded.path] ?? "unexplained";
    }
    const childLevels = decoded.children.map((child) => aggregate(child));
    const level = aggregateEvidence(childLevels);
    evidenceByPath[decoded.path] = level;
    whyByPath[decoded.path] = whyForContainer(decoded, level);
    return level;
  };

  for (const sample of parsedSamples) {
    aggregate(sample.parsed.root);
    sample.fields = topLevelFields(sample.parsed, evidenceByPath, whyByPath);
  }

  // Byte-level statistics and score.
  let totalBytes = 0;
  let unexplainedBytes = 0;
  let strongBytes = 0;
  let pointsSum = 0;
  for (const sample of parsedSamples) {
    walkLeaves(sample.parsed.rdl.root, sample.parsed.root, (_rdlNode, leaf) => {
      const level = evidenceByPath[leaf.path] ?? "unexplained";
      const length = leaf.end - leaf.start;
      totalBytes += length;
      pointsSum += rank[level] * length;
      if (level === "unexplained") unexplainedBytes += length;
      if (level === "proven" || level === "anchored") strongBytes += length;
    });
  }
  const avgPoints = totalBytes ? pointsSum / totalBytes : 0;
  const nodeCount = countRdlNodes(rdl as unknown as Rdl);
  const score = avgPoints - 0.002 * nodeCount;
  const round1 = (v: number) => Math.round(v * 10) / 10;

  return {
    rdl: rdl as unknown as Rdl,
    samples: parsedSamples,
    evidenceByPath,
    whyByPath,
    rebuilt: parsedSamples.filter((s) => s.rebuilt).length,
    total: parsedSamples.length,
    mismatches,
    unexplainedPct: totalBytes ? round1((unexplainedBytes / totalBytes) * 100) : 0,
    strongPct: totalBytes ? round1((strongBytes / totalBytes) * 100) : 0,
    score,
    nodeCount,
  };
}

function whyForContainer(decoded: DecodedContainer, level: EvidenceKey): string {
  if (level === "unexplained") {
    return decoded.nodeType === "array"
      ? "Contains unexplained items."
      : "Contains unexplained bytes.";
  }
  if (decoded.nodeType === "struct") return "Parses cleanly in every sample; fields are listed inside.";
  if (level === "proven") return "Recalculated and matching in every sample.";
  if (level === "anchored") return "Contains a value that matches something you supplied.";
  return "Parses in every sample; no independent confirmation.";
}

function countRdlNodes(rdl: Rdl): number {
  const count = (node: Node): number => {
    switch (node.type) {
      case "struct":
        return 1 + node.fields.reduce((s, f) => s + count(f), 0);
      case "array":
        return 1 + count(node.item);
      case "switch":
        return 1 + Object.values(node.cases).reduce((s, n) => s + count(n), 0) + (node.default ? count(node.default) : 0);
      default:
        return 1;
    }
  };
  return count(rdl.root);
}

export function topLevelFields(
  parsed: ParsedFile,
  evidenceByPath: Record<string, EvidenceKey>,
  whyByPath: Record<string, string>,
): FieldEvidence[] {
  const root = parsed.root;
  const rootRdl = parsed.rdl.root;
  const children = root.kind === "container" ? root.children : [root];
  return children.map((child, index) => {
    let rdlNode: Node = rootRdl.type === "struct" ? (rootRdl.fields[index] ?? rootRdl) : rootRdl;
    if (rdlNode.type === "switch") {
      rdlNode = rdlNode.cases[child.caseKey ?? ""] ?? rdlNode.default ?? rdlNode;
    }
    const leaf = child.kind === "leaf" ? child : null;
    const value = leaf
      ? leaf.display
      : child.kind === "container"
        ? child.nodeType === "array"
          ? `${child.children.length} items`
          : `${child.children.length} fields`
        : "";
    return {
      path: child.path,
      name: child.name,
      type: describeNode(rdlNode),
      start: child.start,
      length: child.end - child.start,
      evidence: evidenceByPath[child.path] ?? "unexplained",
      value,
      why: whyByPath[child.path] ?? "No explanation yet.",
      ambiguous: rdlNode.ambiguous,
      derived: rdlNode.type === "int" && rdlNode.derived !== undefined,
    };
  });
}

export function findLeafAt(node: DecodedNode, offset: number): DecodedLeaf | undefined {
  if (node.kind === "leaf") {
    return offset >= node.start && offset < node.end ? node : undefined;
  }
  for (const child of node.children) {
    if (offset >= child.start && offset < child.end) return findLeafAt(child, offset);
  }
  return undefined;
}

export function leafAtPath(parsed: ParsedFile, path: string): DecodedLeaf | undefined {
  let current: DecodedNode | undefined = parsed.root;
  if (path === "") return current.kind === "leaf" ? current : undefined;
  const segments = path.split(".");
  for (const segment of segments) {
    if (!current || current.kind !== "container") return undefined;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[(\d+)\])?$/.exec(segment);
    if (!match) return undefined;
    const name = match[1];
    const index = match[2];
    if (index !== undefined) {
      const arrayNode: DecodedNode | undefined = current.children.find((c) => c.name === name);
      if (!arrayNode || arrayNode.kind !== "container") return undefined;
      current = arrayNode.children[Number(index)];
    } else {
      current = current.children.find((c) => c.name === name);
    }
  }
  return current?.kind === "leaf" ? current : undefined;
}

export function rootField(parsed: ParsedFile, name: string): DecodedNode | undefined {
  return parsed.root.kind === "container" ? parsed.root.children.find((c) => c.name === name) : undefined;
}

export function findLeafAtForRdl(_rdl: Rdl, parsed: ParsedFile, offset: number): DecodedLeaf | undefined {
  return findLeafAt(parsed.root, offset);
}
