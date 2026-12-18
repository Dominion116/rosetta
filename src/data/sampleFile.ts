import type { EvidenceKey } from "./site";

/**
 * A made-up weather-logger file used by the landing page's three-register demo.
 * It follows the example description in PRD 7.2. It is illustration only, and has
 * nothing to do with the SPC ground truth.
 */

export type DemoField = {
  id: string;
  name: string;
  type: string;
  start: number;
  length: number;
  evidence: EvidenceKey;
  value: string;
  why: string;
  /** Index of the reading this field belongs to, for the meaning table. */
  record?: number;
};

const enc = new TextEncoder();

function u16(n: number): number[] {
  return [n & 0xff, (n >> 8) & 0xff];
}
function u32(n: number): number[] {
  return [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
}

let crcTable: number[] | null = null;
function crc32(bytes: number[]): number {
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

const readings = [
  { time: 1561975200, temp: 2341, hum: 58 },
  { time: 1561976100, temp: 2318, hum: 60 },
  { time: 1561977000, temp: 2295, hum: 61 },
];
const device = "STN-04A";

function build(): { bytes: number[]; fields: DemoField[] } {
  const bytes: number[] = [];
  const fields: DemoField[] = [];
  const push = (f: Omit<DemoField, "start" | "length">, data: number[]) => {
    fields.push({ ...f, start: bytes.length, length: data.length });
    bytes.push(...data);
  };

  push(
    { id: "magic", name: "magic", type: "const", evidence: "consistent", value: "TLOG", why: "The same 4 bytes open every file." },
    [...enc.encode("TLOG")],
  );
  push(
    { id: "version", name: "version", type: "u16", evidence: "consistent", value: "2", why: "Constant across files, plausible as a version." },
    u16(2),
  );
  push(
    { id: "count", name: "count", type: "u16 · countOf readings", evidence: "proven", value: String(readings.length), why: "Recalculated from the records in every file." },
    u16(readings.length),
  );
  push(
    { id: "nameLen", name: "nameLen", type: "u8 · lengthOf device", evidence: "proven", value: String(device.length), why: "Recalculated from the device name in every file." },
    [device.length],
  );
  push(
    { id: "device", name: "device", type: "ascii", evidence: "consistent", value: device, why: "Clean ASCII in every file." },
    [...enc.encode(device)],
  );
  readings.forEach((r, i) => {
    const iso = new Date(r.time * 1000).toISOString().slice(0, 16).replace("T", " ");
    push(
      { id: `time${i}`, name: `readings[${i}].time`, type: "u32 · unix seconds", evidence: "consistent", value: iso, why: "Reads as believable dates. Nothing confirms them.", record: i },
      u32(r.time),
    );
    push(
      {
        id: `temp${i}`,
        name: `readings[${i}].temperature`,
        type: "s16 × 0.01 °C",
        evidence: i === 0 ? "anchored" : "consistent",
        value: `${(r.temp / 100).toFixed(2)} °C`,
        why: i === 0 ? "Matches 23.41 °C, a value you typed in." : "Same column as an anchored value.",
        record: i,
      },
      u16(r.temp),
    );
    push(
      { id: `hum${i}`, name: `readings[${i}].humidity`, type: "u8 · %", evidence: "consistent", value: `${r.hum} %`, why: "Smooth values between 0 and 100.", record: i },
      [r.hum],
    );
  });
  const crc = crc32(bytes);
  push(
    { id: "crc", name: "crc", type: "crc32 · start to crc", evidence: "proven", value: `0x${crc.toString(16).toUpperCase().padStart(8, "0")}`, why: "Checksum recalculated and matching in every file." },
    u32(crc),
  );
  return { bytes, fields };
}

export const DEMO_FILE = build();

export const fieldAt = (offset: number): DemoField | undefined =>
  DEMO_FILE.fields.find((f) => offset >= f.start && offset < f.start + f.length);

export const hex2 = (n: number) => n.toString(16).toUpperCase().padStart(2, "0");
