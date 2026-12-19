import type { Rdl } from "../src/engine";
import type { Sample } from "../src/analyse/types";
import { generateLevel1, type GeneratedFormat } from "./generators";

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
function i32(bytes: Uint8Array, offset: number, value: number): void {
  u32(bytes, offset, value < 0 ? value + 0x100000000 : value);
}
function ascii(text: string): number[] {
  return Array.from(text, (c) => c.charCodeAt(0));
}
function crc32(bytes: Uint8Array): number {
  let table = crcTable;
  if (!table) {
    table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table.push(c >>> 0);
    }
    crcTable = table;
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = (table[(crc ^ b) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
let crcTable: number[] | null = null;

const COUNTS = [8, 10, 12, 14, 16];

/* ---------------- Level 1B: fixed 8-byte header and fixed 12-byte records ---------------- */
function generateLevel1B(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const files: Sample[] = [];
  const counts = COUNTS.slice(0, sampleCount).map((c) => c + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const size = 8 + count * 12;
    const bytes = new Uint8Array(size);
    bytes.set(ascii("RLOG"));
    u16(bytes, 4, count);
    u16(bytes, 6, 5);
    let time = 1710000000 + seed * 50000 + fileIndex * 86400;
    for (let i = 0; i < count; i++) {
      const off = 8 + i * 12;
      time += 900;
      u32(bytes, off, time);
      i16(bytes, off + 4, Math.round(2000 + 250 * Math.sin((i + fileIndex) * 0.3) + fileIndex * 12));
      u16(bytes, off + 6, Math.round((100 + 6 * Math.sin((i + fileIndex) * 0.25) + fileIndex * 0.5) * 10));
      i16(bytes, off + 8, Math.round((3.3 + 0.1 * Math.sin((i + fileIndex) * 0.4) + fileIndex * 0.01) * 1000));
      bytes[off + 10] = 1;
      bytes[off + 11] = 0;
    }
    files.push({ name: `run-${String(fileIndex + 1).padStart(2, "0")}.rlog`, bytes });
  });
  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "524C4F47" },
        { name: "count", type: "int", bits: 16, derived: { countOf: "records" } },
        { name: "version", type: "const", hex: "0500" },
        {
          name: "records",
          type: "array",
          count: "count",
          item: {
            type: "struct",
            fields: [
              { name: "time", type: "time", bits: 32, epoch: "unix-s" },
              { name: "temperature", type: "int", bits: 16, signed: true, scale: 0.01, unit: "°C" },
              { name: "pressure", type: "int", bits: 16, scale: 0.1, unit: "kPa" },
              { name: "voltage", type: "int", bits: 16, signed: true, scale: 0.001, unit: "V" },
              { name: "status", type: "const", hex: "01" },
              { name: "pad", type: "pad", length: 1 },
            ],
          },
        },
      ],
    },
  };
  return { id: `level1b-${seed}`, level: 1, files, trueRdl, borders: { root: [] } };
}

/* ---------------- Level 2A: variable header with a string and count ---------------- */
function generateLevel2A(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const names = ["lab-a", "bench-02", "field-3", "north", "west-05"];
  const files: Sample[] = [];
  const counts = COUNTS.slice(0, sampleCount).map((c) => c + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const name = names[fileIndex % names.length] as string;
    const headerLen = 4 + 2 + 1 + name.length + 2;
    const size = headerLen + count * 10;
    const bytes = new Uint8Array(size);
    bytes.set(ascii("L2A1"));
    u16(bytes, 4, 2);
    bytes[6] = name.length;
    bytes.set(ascii(name), 7);
    const countOff = 7 + name.length;
    u16(bytes, countOff, count);
    let time = 1715000000 + seed * 10000 + fileIndex * 86400;
    for (let i = 0; i < count; i++) {
      const off = headerLen + i * 10;
      time += 600;
      u32(bytes, off, time);
      i16(bytes, off + 4, Math.round(2100 + 180 * Math.sin((i + fileIndex) * 0.28) + fileIndex * 10));
      u16(bytes, off + 6, Math.round((99 + 4 * Math.sin((i + fileIndex) * 0.22) + fileIndex * 0.4) * 10));
      bytes[off + 8] = Math.round(50 + 10 * Math.sin((i + fileIndex) * 0.2) + fileIndex);
      bytes[off + 9] = 0;
    }
    files.push({ name: `sensor-${fileIndex + 1}.l2a`, bytes });
  });
  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "4C324131" },
        { name: "version", type: "int", bits: 16 },
        { name: "nameLen", type: "int", bits: 8, derived: { lengthOf: "name" } },
        { name: "name", type: "text", encoding: "ascii", length: "nameLen" },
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
              { name: "pressure", type: "int", bits: 16, scale: 0.1, unit: "kPa" },
              { name: "humidity", type: "int", bits: 8, unit: "%" },
              { name: "status", type: "int", bits: 8 },
            ],
          },
        },
      ],
    },
  };
  return { id: `level2a-${seed}`, level: 2, files, trueRdl, borders: { root: [] } };
}

/* ---------------- Level 2B: variable header with string and calibration table ---------------- */
function generateLevel2B(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const labels = ["cal-A", "cal-BB", "cal-CCC", "cal-DDDD", "cal-EEEEE"];
  const files: Sample[] = [];
  const counts = COUNTS.slice(0, sampleCount).map((c) => c + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const label = labels[fileIndex % labels.length] as string;
    const headerLen = 4 + 2 + 1 + label.length + 1 + 12 + 2;
    const size = headerLen + count * 8;
    const bytes = new Uint8Array(size);
    bytes.set(ascii("L2B2"));
    u16(bytes, 4, 1);
    bytes[6] = label.length;
    bytes.set(ascii(label), 7);
    let off = 7 + label.length;
    bytes[off] = 3;
    off++;
    const xs = [0, 100, 200];
    for (let c = 0; c < 3; c++) {
      u16(bytes, off + c * 4, xs[c] as number);
      u16(bytes, off + c * 4 + 2, (c === 0 ? 0 : 50 * c + fileIndex * 2) & 0xffff);
    }
    off += 12;
    u16(bytes, off, count);
    off += 2;
    let time = 1719000000 + seed * 10000 + fileIndex * 43200;
    for (let i = 0; i < count; i++) {
      const ro = headerLen + i * 8;
      time += 300;
      u32(bytes, ro, time);
      i16(bytes, ro + 4, Math.round((1200 + 300 * Math.sin((i + fileIndex) * 0.35) + fileIndex * 25)));
      bytes[ro + 6] = 1 + ((i + fileIndex) % 3);
      bytes[ro + 7] = 1;
    }
    files.push({ name: `export-${fileIndex + 1}.l2b`, bytes });
  });
  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "4C324232" },
        { name: "version", type: "int", bits: 16 },
        { name: "labelLen", type: "int", bits: 8, derived: { lengthOf: "label" } },
        { name: "label", type: "text", encoding: "ascii", length: "labelLen" },
        { name: "calCount", type: "int", bits: 8 },
        {
          name: "calibration",
          type: "array",
          count: 3,
          item: {
            type: "struct",
            fields: [
              { name: "x", type: "int", bits: 16 },
              { name: "y", type: "int", bits: 16 },
            ],
          },
        },
        { name: "count", type: "int", bits: 16, derived: { countOf: "records" } },
        {
          name: "records",
          type: "array",
          count: "count",
          item: {
            type: "struct",
            fields: [
              { name: "time", type: "time", bits: 32, epoch: "unix-s" },
              { name: "value", type: "int", bits: 16, signed: true, scale: 0.01 },
              { name: "channel", type: "int", bits: 8 },
              { name: "quality", type: "const", hex: "01" },
            ],
          },
        },
      ],
    },
  };
  return { id: `level2b-${seed}`, level: 2, files, trueRdl, borders: { root: [] } };
}

/* ---------------- Level 3A: offsets, record variants and checksum ---------------- */
function generateLevel3A(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const files: Sample[] = [];
  const counts = COUNTS.slice(0, sampleCount).map((c) => c + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const size = 16 + count * 12 + 4;
    const bytes = new Uint8Array(size);
    bytes.set(ascii("L3A1"));
    u16(bytes, 4, 1);
    u16(bytes, 6, count);
    u32(bytes, 8, 16);
    let time = 1722000000 + seed * 10000 + fileIndex * 86400;
    for (let i = 0; i < count; i++) {
      const off = 16 + i * 12;
      const kind = i % 4 === 3 ? 2 : 1;
      time += 600;
      bytes[off] = kind;
      u32(bytes, off + 1, time);
      if (kind === 1) {
        i16(bytes, off + 5, Math.round(2000 + 200 * Math.sin((i + fileIndex) * 0.3) + fileIndex * 15));
        bytes[off + 7] = 1 + ((i + fileIndex) % 2);
      } else {
        i32(bytes, off + 5, Math.round(1500 + 300 * Math.cos((i + fileIndex) * 0.4) + fileIndex * 20));
        bytes[off + 9] = 2;
      }
    }
    const crc = crc32(bytes.subarray(0, size - 4));
    u32(bytes, size - 4, crc);
    files.push({ name: `variant-${fileIndex + 1}.l3a`, bytes });
  });
  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "4C334131" },
        { name: "version", type: "int", bits: 16 },
        { name: "count", type: "int", bits: 16, derived: { countOf: "records" } },
        { name: "dataOffset", type: "int", bits: 32, derived: { offsetOf: "records" } },
        { name: "pad", type: "pad", length: 4 },
        {
          name: "records",
          type: "array",
          count: "count",
          item: {
            type: "struct",
            fields: [
              { name: "kind", type: "int", bits: 8 },
              { name: "time", type: "time", bits: 32, epoch: "unix-s" },
              {
                name: "payload",
                type: "switch",
                on: "kind",
                cases: {
                  "1": {
                    type: "struct",
                    fields: [
                      { name: "value", type: "int", bits: 16, signed: true, scale: 0.01 },
                      { name: "channel", type: "int", bits: 8 },
                      { name: "pad", type: "pad", length: 4 },
                    ],
                  },
                  "2": {
                    type: "struct",
                    fields: [
                      { name: "value", type: "int", bits: 32, signed: true, scale: 0.001 },
                      { name: "channel", type: "int", bits: 8 },
                      { name: "pad", type: "pad", length: 2 },
                    ],
                  },
                },
              },
            ],
          },
        },
        { name: "crc", type: "checksum", algorithm: "crc32", from: "start", to: "crc" },
      ],
    },
  };
  return { id: `level3a-${seed}`, level: 3, files, trueRdl, borders: { root: [] } };
}

/* ---------------- Level 3B: offsets, record variants and checksum ---------------- */
function generateLevel3B(seed: number, sampleCount = 5): GeneratedFormat {
  const rand = seeded(seed);
  const files: Sample[] = [];
  const counts = COUNTS.slice(0, sampleCount).map((c) => c + Math.floor(rand() * 2));
  counts.forEach((count, fileIndex) => {
    const size = 20 + count * 10 + 4;
    const bytes = new Uint8Array(size);
    bytes.set(ascii("L3B2"));
    u16(bytes, 4, 1);
    u16(bytes, 6, count);
    u32(bytes, 8, 20);
    let time = 1725000000 + seed * 10000 + fileIndex * 43200;
    for (let i = 0; i < count; i++) {
      const off = 20 + i * 10;
      const kind = i % 4 === 3 ? 2 : 1;
      time += 450;
      bytes[off] = kind;
      u32(bytes, off + 1, time);
      if (kind === 1) {
        i16(bytes, off + 5, Math.round(1800 + 220 * Math.sin((i + fileIndex) * 0.32) + fileIndex * 10));
        bytes[off + 7] = 1;
      } else {
        i32(bytes, off + 5, Math.round(900 + 400 * Math.cos((i + fileIndex) * 0.3) + fileIndex * 30));
        bytes[off + 9] = 2;
      }
    }
    const crc = crc32(bytes.subarray(0, size - 4));
    u32(bytes, size - 4, crc);
    files.push({ name: `frame-${fileIndex + 1}.l3b`, bytes });
  });
  const trueRdl: Rdl = {
    rdl: 1,
    endian: "le",
    root: {
      type: "struct",
      fields: [
        { name: "magic", type: "const", hex: "4C334232" },
        { name: "version", type: "int", bits: 16 },
        { name: "count", type: "int", bits: 16, derived: { countOf: "records" } },
        { name: "dataOffset", type: "int", bits: 32, derived: { offsetOf: "records" } },
        { name: "pad", type: "pad", length: 8 },
        {
          name: "records",
          type: "array",
          count: "count",
          item: {
            type: "struct",
            fields: [
              { name: "kind", type: "int", bits: 8 },
              { name: "time", type: "time", bits: 32, epoch: "unix-s" },
              {
                name: "payload",
                type: "switch",
                on: "kind",
                cases: {
                  "1": {
                    type: "struct",
                    fields: [
                      { name: "value", type: "int", bits: 16, signed: true, scale: 0.01 },
                      { name: "flags", type: "int", bits: 8 },
                      { name: "pad", type: "pad", length: 2 },
                    ],
                  },
                  "2": {
                    type: "struct",
                    fields: [
                      { name: "value", type: "int", bits: 32, signed: true, scale: 0.001 },
                      { name: "flags", type: "int", bits: 8 },
                    ],
                  },
                },
              },
            ],
          },
        },
        { name: "crc", type: "checksum", algorithm: "crc32", from: "start", to: "crc" },
      ],
    },
  };
  return { id: `level3b-${seed}`, level: 3, files, trueRdl, borders: { root: [] } };
}

export function generateBenchmarkFormats(): GeneratedFormat[] {
  return [
    generateLevel1(7, 5),
    generateLevel1B(11, 5),
    generateLevel2A(21, 5),
    generateLevel2B(31, 5),
    generateLevel3A(41, 5),
    generateLevel3B(51, 5),
  ];
}
