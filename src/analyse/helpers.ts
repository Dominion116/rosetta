import type { Sample } from "./types";

export function readUint(bytes: Uint8Array, offset: number, width: number, endian: "le" | "be"): number {
  let value = 0;
  if (endian === "le") {
    for (let i = width - 1; i >= 0; i--) value = value * 256 + (bytes[offset + i] ?? 0);
  } else {
    for (let i = 0; i < width; i++) value = value * 256 + (bytes[offset + i] ?? 0);
  }
  return value;
}

export function readInt(bytes: Uint8Array, offset: number, width: number, endian: "le" | "be", signed: boolean): number {
  const raw = readUint(bytes, offset, width, endian);
  if (!signed) return raw;
  const limit = Math.pow(2, width * 8 - 1);
  return raw >= limit ? raw - limit * 2 : raw;
}

export function hex(bytes: Uint8Array, start: number, length: number): string {
  return Array.from(bytes.slice(start, start + length), (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

export function hex2(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, "0");
}

export function minLength(files: Sample[]): number {
  return files.reduce((min, f) => Math.min(min, f.bytes.length), Number.POSITIVE_INFINITY);
}

export function commonPrefix(files: Sample[]): number {
  if (files.length === 0) return 0;
  const limit = minLength(files);
  let i = 0;
  outer: for (; i < limit; i++) {
    const b = files[0]!.bytes[i];
    for (let f = 1; f < files.length; f++) {
      if (files[f]!.bytes[i] !== b) break outer;
    }
  }
  return i;
}

export function commonSuffix(files: Sample[]): number {
  if (files.length === 0) return 0;
  const limit = minLength(files);
  let i = 0;
  outer: for (; i < limit; i++) {
    const b = files[0]!.bytes[files[0]!.bytes.length - 1 - i];
    for (let f = 1; f < files.length; f++) {
      if (files[f]!.bytes[files[f]!.bytes.length - 1 - i] !== b) break outer;
    }
  }
  return i;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}
