import type { Rdl } from "../src/engine";
import type { Sample } from "../src/analyse/types";

export type GeneratedFormat = {
  id: string;
  level: 1 | 2 | 3;
  files: Sample[];
  trueRdl: Rdl;
  /** Ground truth for border checks. Never sent to the model or analysers. */
  borders: {
    root: { start: number; length: number; kind: string }[];
    record?: { offset: number; length: number; kind: string }[];
  };
};

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function u16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}
function u32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function i16(bytes: Uint8Array, offset: number, value: number): void {
  u16(bytes, offset, value < 0 ? value + 0x10000 : value);
}

/** Level 1: fixed 8-byte header and fixed 8-byte records. No strings, no checksum. */
export function generateLevel1(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const files: Sample[] = [];
  const counts = Array.from({ length: sampleCount }, (_, i) => 12 + i * 3 + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const size = 8 + count * 8;
    const bytes = new Uint8Array(size);
    bytes.set([0x44, 0x4c, 0x47, 0x31]); // "DLG1"
    u16(bytes, 4, 2);
    u16(bytes, 6, count);
    let time = 1700000000 + seed * 100000 + fileIndex * 86400 + Math.floor(rand() * 3600);
    for (let i = 0; i < count; i++) {
      const off = 8 + i * 8;
      time += 600;
      const temp = Math.round(2200 + 180 * Math.sin((i + fileIndex + seed) * 0.27) + fileIndex * 15 + (seed % 7) * 3);
      const humidity = Math.round(55 + 12 * Math.sin((i + fileIndex) * 0.21) + fileIndex);
      u32(bytes, off, time);
      i16(bytes, off + 4, temp);
      bytes[off + 6] = humidity & 0xff;
      bytes[off + 7] = 0;
    }
    files.push({ name: `log-${String(fileIndex + 1).padStart(2, "0")}.dlg`, bytes });
  });

  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "444C4731" },
        { name: "version", type: "int", bits: 16 },
        { name: "count", type: "int", bits: 16, derived: { countOf: "records" } },
        {
          name: "records",
          type: "array",
          count: "count",
          item: {
            type: "struct",
            fields: [
              { name: "time", type: "time", bits: 32, epoch: "unix-s" },
              { name: "temperature", type: "int", bits: 16, signed: true, scale: 0.01, unit: "°C" },
              { name: "humidity", type: "int", bits: 8, unit: "%" },
              { name: "status", type: "int", bits: 8 },
            ],
          },
        },
      ],
    },
  };

  return {
    id: `level1-${seed}`,
    level: 1,
    files,
    trueRdl,
    borders: {
      root: [
        { start: 0, length: 4, kind: "const" },
        { start: 4, length: 2, kind: "int" },
        { start: 6, length: 2, kind: "int" },
        { start: 8, length: files[0]!.bytes.length - 8, kind: "array" },
      ],
      record: [
        { offset: 0, length: 4, kind: "int" },
        { offset: 4, length: 2, kind: "int" },
        { offset: 6, length: 1, kind: "int" },
        { offset: 7, length: 1, kind: "int" },
      ],
    },
  };
}

export function formatForBench(seed: number): GeneratedFormat {
  return generateLevel1(seed, 5);
}
