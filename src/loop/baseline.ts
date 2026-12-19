import { validateRdl, type Node, type Rdl, type StructNode } from "../engine";
import { runAnalysersSync } from "../analyse/analysers";
import type { Finding, Sample } from "../analyse/types";
import type { Anchor } from "../engine";
import { INITIAL_RDL } from "./controller";

function hexBytes(bytes: Uint8Array, start: number, length: number): string {
  return Array.from(bytes.subarray(start, start + length), (b) => b.toString(16).toUpperCase().padStart(2, "0")).join("");
}

function num(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}
function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Analysers and fixed rules alone, with no model call. Turns the findings into an RDL
 * description for fixed-header, fixed-record formats; otherwise falls back to one
 * unknown block. Used as the baseline in the PRD 13.2 benchmark.
 */
export function buildBaselineRdl(
  files: Sample[],
  anchors: Anchor[] = [],
  findingsInput?: Finding[],
): Rdl {
  try {
    const findings = findingsInput ?? runAnalysersSync(files, anchors);
    if (files.length === 0) return INITIAL_RDL;
    const first = files[0]!;
    const periodFinding = findings.find((f) => f.kind === "record-period");
    const countFinding = findings.find((f) => f.kind === "count");
    const checksumFinding = findings.find((f) => f.kind === "checksum");
    const timestampFinding = findings.find((f) => f.kind === "timestamp");
    const magicFinding = findings.find((f) => f.kind === "strings" && f.byteStart === 0 && typeof f.data?.text === "string");

    const period = num(periodFinding?.data?.period);
    const countData = countFinding?.data;
    const countOffset = num(countData?.offset);
    const countWidth = num(countData?.width);
    const countEndian = str(countData?.endian) === "be" ? "be" : "le";
    const headerSize = num(countData?.headerSize) ?? num(findings.find((f) => f.kind === "size")?.data?.headerSize);
    if (!period || countOffset === undefined || countWidth === undefined || headerSize === undefined) {
      return INITIAL_RDL;
    }

    const headerSpecials: { start: number; length: number; node: Node }[] = [];
    if (magicFinding) {
      const text = str(magicFinding.data?.text) ?? "";
      const start = magicFinding.byteStart ?? 0;
      if (text.length >= 2 && start === 0) {
        headerSpecials.push({
          start,
          length: text.length,
          node: { name: "magic", type: "const", hex: hexBytes(first.bytes, start, text.length) },
        });
      }
    }
    headerSpecials.push({
      start: countOffset,
      length: countWidth,
      node: {
        name: "count",
        type: "int",
        bits: (countWidth * 8) as 8 | 16 | 32 | 64,
        ...(countEndian === "be" ? { endian: "be" as const } : {}),
        derived: { countOf: "records" },
      },
    });
    headerSpecials.sort((a, b) => a.start - b.start);

    const specialAt = (offset: number) => headerSpecials.find((s) => s.start === offset);
    const insideSpecial = (offset: number) => headerSpecials.some((s) => offset > s.start && offset < s.start + s.length);
    const constantAt = (offset: number) => files.every((f) => f.bytes[offset] === first.bytes[offset]);

    const headerFields: Node[] = [];
    let cursor = 0;
    while (cursor < headerSize) {
      const special = specialAt(cursor);
      if (special) {
        headerFields.push(special.node);
        cursor += special.length;
        continue;
      }
      const constant = constantAt(cursor);
      let end = cursor + 1;
      while (end < headerSize && !specialAt(end) && !insideSpecial(end) && constantAt(end) === constant) end++;
      const length = end - cursor;
      if (constant) {
        headerFields.push({ name: `h${cursor}`, type: "const", hex: hexBytes(first.bytes, cursor, length) });
      } else {
        headerFields.push({ name: `h${cursor}`, type: "unknown", length });
      }
      cursor = end;
    }

    // Record item fields from timestamp and number-type findings.
    const recordNodes = new Map<number, { node: Node; length: number }>();
    if (timestampFinding) {
      const recordOffset = num(timestampFinding.data?.recordOffset) ?? 0;
      const width = num(timestampFinding.data?.width) ?? 4;
      const endian = str(timestampFinding.data?.endian) === "be" ? "be" : "le";
      const epoch = (str(timestampFinding.data?.epoch) ?? "unix-s") as "unix-s";
      recordNodes.set(recordOffset, {
        length: width,
        node: { name: `r${recordOffset}`, type: "time", bits: (width * 8) as 32 | 64, epoch, ...(endian === "be" ? { endian: "be" as const } : {}) },
      });
    }
    for (const finding of findings.filter((f) => f.kind === "number-type")) {
      const recordOffset = num(finding.data?.recordOffset);
      const width = num(finding.data?.width);
      if (recordOffset === undefined || width === undefined || recordNodes.has(recordOffset)) continue;
      if (recordOffset + width > period) continue;
      if (typeof finding.data?.constant === "number") {
        recordNodes.set(recordOffset, {
          length: 1,
          node: { name: `r${recordOffset}`, type: "const", hex: (finding.data.constant as number).toString(16).toUpperCase().padStart(2, "0") },
        });
        continue;
      }
      const endian = str(finding.data?.endian) === "be" ? "be" : "le";
      if (width === 2) {
        recordNodes.set(recordOffset, {
          length: 2,
          node: {
            name: `r${recordOffset}`,
            type: "int",
            bits: 16,
            signed: true,
            scale: 0.01,
            ...(endian === "be" ? { endian: "be" as const } : {}),
          },
        });
      } else if (width === 1) {
        recordNodes.set(recordOffset, { length: 1, node: { name: `r${recordOffset}`, type: "int", bits: 8 } });
      }
    }

    const recordFields: Node[] = [];
    cursor = 0;
    while (cursor < period) {
      const known = recordNodes.get(cursor);
      if (known) {
        recordFields.push(known.node);
        cursor += known.length;
        continue;
      }
      let end = cursor + 1;
      while (end < period && !recordNodes.has(end)) end++;
      recordFields.push({ name: `r${cursor}`, type: "unknown", length: end - cursor });
      cursor = end;
    }

    const rootFields: Node[] = [...headerFields];
    rootFields.push({
      name: "records",
      type: "array",
      count: "count",
      item: { type: "struct", fields: recordFields } as StructNode,
    });

    if (checksumFinding) {
      const algorithm = (str(checksumFinding.data?.algorithm) ?? "crc32") as "crc32";
      const width = num(checksumFinding.data?.width) ?? 4;
      const endian = str(checksumFinding.data?.endian) === "be" ? "be" : "le";
      const encoding = width === 4 ? (`u32${endian}` as "u32le" | "u32be") : width === 2 ? (`u16${endian}` as "u16le" | "u16be") : "u8";
      rootFields.push({ name: "crc", type: "checksum", algorithm, from: "start", to: "crc", encoding });
    }

    return validateRdl({ rdl: 1, endian: "le", root: { type: "struct", fields: rootFields } });
  } catch {
    return INITIAL_RDL;
  }
}
