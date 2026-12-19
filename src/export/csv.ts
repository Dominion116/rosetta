import type { MockColumn } from "../mock/types";

/** PRD 12: CSV neutralises cells that begin with =, +, - or @, except plain numbers. */
export function csvCell(value: string): string {
  const plainNumber = /^-?\d+(\.\d+)?$/.test(value);
  let safe = value;
  if (!plainNumber && /^[=+\-@]/.test(safe)) safe = `'${safe}`;
  if (/[",\n\r]/.test(safe)) safe = `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function csvFromColumns(columns: MockColumn[], rows: Record<string, string>[]): string {
  const head = columns.map((c) => csvCell(c.unit ? `${c.label} (${c.unit})` : c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => csvCell(row[c.key] ?? "")).join(",")).join("\n");
  return `${head}\n${body}\n`;
}
