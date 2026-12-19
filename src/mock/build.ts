import type { MockColumn, MockField, MockFile } from "./types";

export const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");

export function hexBytes(bytes: Uint8Array, start: number, length: number): string {
  return Array.from(bytes.slice(start, start + length), hex2).join(" ");
}

export function writeU16LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

export function writeU32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function writeI16LE(bytes: Uint8Array, offset: number, value: number): void {
  writeU16LE(bytes, offset, value < 0 ? value + 0x10000 : value);
}

export function writeI32LE(bytes: Uint8Array, offset: number, value: number): void {
  writeU32LE(bytes, offset, value < 0 ? value + 0x100000000 : value);
}

export function writeF64LE(bytes: Uint8Array, offset: number, value: number): void {
  new DataView(bytes.buffer, bytes.byteOffset + offset, 8).setFloat64(0, value, true);
}

export function writeF32LE(bytes: Uint8Array, offset: number, value: number): void {
  new DataView(bytes.buffer, bytes.byteOffset + offset, 4).setFloat32(0, value, true);
}

export function writeAscii(bytes: Uint8Array, offset: number, text: string, maxLength = text.length): void {
  const count = Math.min(text.length, maxLength);
  for (let i = 0; i < count; i++) bytes[offset + i] = text.charCodeAt(i) & 0x7f;
}

export function asciiBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0x7f;
  return out;
}

let crcTable: number[] | null = null;

export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable.push(c >>> 0);
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crcTable[(crc ^ b) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function fieldAtOffset(file: MockFile, offset: number): MockField | undefined {
  return file.fields.find((f) => offset >= f.start && offset < f.start + f.length);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n.toLocaleString("en-US")} B`;
  return `${(n / 1024).toLocaleString("en-US", { maximumFractionDigits: 2 })} KB`;
}

export function formatNumber(n: number, digits: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** PRD 12: CSV neutralises cells that begin with =, +, - or @, except plain numbers. */
export function csvCell(value: string): string {
  const plainNumber = /^-?\d+(\.\d+)?$/.test(value);
  let safe = value;
  if (!plainNumber && /^[=+\-@]/.test(safe)) safe = `'${safe}`;
  if (/[",\n\r]/.test(safe)) safe = `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function makeCsv(columns: MockColumn[], rows: Record<string, string>[]): string {
  const head = columns.map((c) => csvCell(c.unit ? `${c.label} (${c.unit})` : c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => csvCell(row[c.key] ?? "")).join(",")).join("\n");
  return `${head}\n${body}\n`;
}

export function computeStats(files: MockFile[]): { unexplainedPct: number; strongPct: number } {
  let total = 0;
  let unexplained = 0;
  let strong = 0;
  for (const file of files) {
    for (const field of file.fields) {
      total += field.length;
      if (field.evidence === "unexplained") unexplained += field.length;
      if (field.evidence === "proven" || field.evidence === "anchored") strong += field.length;
    }
  }
  if (!total) return { unexplainedPct: 0, strongPct: 0 };
  return {
    unexplainedPct: Math.round((unexplained / total) * 100),
    strongPct: Math.round((strong / total) * 100),
  };
}

export function makeJsonSummary(run: {
  exampleId: string;
  title: string;
  files: MockFile[];
  heldOutId: string | null;
  heldOut: string;
  rebuilt: number;
  total: number;
  unexplainedPct: number;
  strongPct: number;
  table: { columns: MockColumn[]; rows: Record<string, string>[] };
  open: { range: string; what: string; evidence: string; label: string; ambiguous?: boolean }[];
}): string {
  return JSON.stringify(
    {
      format: "rosetta-run",
      version: 1,
      example: run.exampleId,
      title: run.title,
      figures: {
        rebuilt: `${run.rebuilt} / ${run.total}`,
        heldOut: run.heldOut,
        unexplainedPct: run.unexplainedPct,
        provenOrAnchoredPct: run.strongPct,
      },
      files: run.files.map((f) => ({
        name: f.name,
        bytes: f.bytes.length,
        heldOut: f.id === run.heldOutId,
        fields: f.fields.map((field) => ({
          name: field.name,
          type: field.type,
          start: field.start,
          length: field.length,
          evidence: field.evidence,
          value: field.value,
          why: field.why,
          ...(field.ambiguous ? { ambiguous: field.ambiguous } : {}),
        })),
      })),
      table: {
        columns: run.table.columns,
        rows: run.table.rows,
      },
      open: run.open,
    },
    null,
    2,
  );
}
