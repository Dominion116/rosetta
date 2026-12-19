import type { ChecksumAlgorithm } from "./rdl";

function tableCrc32(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

const CRC32_TABLE = tableCrc32();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (CRC32_TABLE[(crc ^ b) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function crc16(bytes: Uint8Array, poly: number, init: number, refin: boolean, xorout: number): number {
  let crc = init & 0xffff;
  for (const byte of bytes) {
    if (refin) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ reflect16(poly) : crc >>> 1;
    } else {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ poly) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return (crc ^ xorout) & 0xffff;
}

function reflect16(value: number): number {
  let out = 0;
  for (let i = 0; i < 16; i++) if (value & (1 << i)) out |= 1 << (15 - i);
  return out;
}

export function crc16CcittFalse(bytes: Uint8Array): number {
  return crc16(bytes, 0x1021, 0xffff, false, 0x0000);
}

export function crc16Modbus(bytes: Uint8Array): number {
  return crc16(bytes, 0x8005, 0xffff, true, 0x0000);
}

export function crc16Arc(bytes: Uint8Array): number {
  return crc16(bytes, 0x8005, 0x0000, true, 0x0000);
}

export function sum8(bytes: Uint8Array): number {
  let sum = 0;
  for (const b of bytes) sum = (sum + b) & 0xff;
  return sum;
}

export function xor8(bytes: Uint8Array): number {
  let out = 0;
  for (const b of bytes) out ^= b;
  return out & 0xff;
}

export function computeChecksum(algorithm: ChecksumAlgorithm, bytes: Uint8Array): number {
  switch (algorithm) {
    case "crc32":
      return crc32(bytes);
    case "adler32":
      return adler32(bytes);
    case "crc16-ccitt-false":
      return crc16CcittFalse(bytes);
    case "crc16-modbus":
      return crc16Modbus(bytes);
    case "crc16-arc":
      return crc16Arc(bytes);
    case "sum8":
      return sum8(bytes);
    case "xor8":
      return xor8(bytes);
  }
}

export function checksumBytes(algorithm: ChecksumAlgorithm): 1 | 2 | 4 {
  if (algorithm === "crc32" || algorithm === "adler32") return 4;
  if (algorithm.startsWith("crc16")) return 2;
  return 1;
}
