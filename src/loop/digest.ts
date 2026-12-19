import type { Anchor, Rdl } from "../engine";
import type { Finding, Sample } from "../analyse/types";
import type { ProposeRequest } from "./schema";

export type Counterexample = {
  sample: string;
  offset: number;
  expected: string;
  actual: string;
  field?: string;
  message?: string;
};

function hexSlice(bytes: Uint8Array, offset: number, length: number): string {
  const slice = bytes.subarray(offset, Math.min(bytes.length, offset + length));
  return Array.from(slice, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join("");
}

export function buildDigest(options: {
  runId: string;
  round: number;
  mode: "structure" | "naming";
  description: Rdl;
  files: Sample[];
  findings: Finding[];
  anchors: Anchor[];
  failures: Counterexample[];
  note?: string;
}): ProposeRequest {
  const excerpts: { sample: number; offset: number; hex: string }[] = [];
  let bytesUsed = 0;
  const addExcerpt = (sample: number, offset: number, length: number) => {
    const file = options.files[sample];
    if (!file) return;
    const size = Math.min(length, file.bytes.length - offset);
    if (size <= 0 || bytesUsed + size > 4096 || excerpts.length >= 16) return;
    excerpts.push({ sample, offset, hex: hexSlice(file.bytes, offset, size) });
    bytesUsed += size;
  };

  // Show the start of each training file, plus a second slice of the first two files.
  options.files.forEach((file, index) => {
    addExcerpt(index, 0, Math.min(48, file.bytes.length));
    if (index < 2 && file.bytes.length > 64) addExcerpt(index, 48, 48);
  });
  // If a finding suggests a data offset, show bytes around it too.
  const dataStartFinding = options.findings.find((f) => f.kind === "count" || f.kind === "offset");
  const dataStart = typeof dataStartFinding?.data?.headerSize === "number" ? dataStartFinding.data.headerSize : undefined;
  if (dataStart !== undefined && dataStart > 0) addExcerpt(0, dataStart, 48);

  const findings = options.findings.slice(0, 40).map((f) => ({
    id: f.id,
    kind: f.kind,
    text: f.text,
    ...(f.byteStart !== undefined ? { byteStart: f.byteStart } : {}),
    ...(f.byteEnd !== undefined ? { byteEnd: f.byteEnd } : {}),
    ...(f.confidence !== undefined ? { confidence: f.confidence } : {}),
    ...(f.data ? { data: f.data } : {}),
  }));

  const anchors = options.anchors.slice(0, 20).map((a) => ({
    sample: a.sample,
    value: a.value,
    ...(a.label ? { label: a.label } : {}),
    hits: a.hits ?? [],
  }));

  const failures = options.failures.slice(0, 5).map((f) => ({ ...f }));

  return {
    runId: options.runId,
    round: options.round,
    mode: options.mode,
    description: options.description as unknown as Record<string, unknown>,
    findings,
    excerpts,
    anchors,
    failures,
    ...(options.note ? { note: options.note.slice(0, 500) } : {}),
  };
}
