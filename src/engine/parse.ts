import { checksumBytes, computeChecksum } from "./checksums";
import {
  nodeName,
  RdlError,
  validateRdl,
  type ArrayNode,
  type ChecksumNode,
  type Derivation,
  type Endian,
  type Node,
  type Rdl,
  type StructNode,
  type SwitchNode,
  type TextNode,
  type TimeNode,
} from "./rdl";

export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_ARRAY_ITEMS = 100_000;
export const MAX_DEPTH = 8;
export const PARSE_TIMEOUT_MS = 2000;

export class ParseError extends Error {
  code: string;
  offset?: number;
  field?: string;

  constructor(message: string, code: string, offset?: number, field?: string) {
    super(message);
    this.name = "ParseError";
    this.code = code;
    this.offset = offset;
    this.field = field;
  }
}

export type DecodedLeaf = {
  kind: "leaf";
  path: string;
  name: string;
  nodeType: Node["type"];
  start: number;
  end: number;
  raw: Uint8Array;
  value: bigint | number | string | null;
  display: string;
  numeric?: number | null;
  derived?: boolean;
  unit?: string;
  ambiguous?: string;
  checksumMatched?: boolean;
  caseKey?: string;
};

export type DecodedContainer = {
  kind: "container";
  path: string;
  name: string;
  nodeType: "struct" | "array" | "switch";
  start: number;
  end: number;
  children: DecodedNode[];
  caseKey?: string;
};

export type DecodedNode = DecodedLeaf | DecodedContainer;

export type ParsedFile = {
  root: DecodedNode;
  bytes: Uint8Array;
  endian: Endian;
  rdl: Rdl;
};

type ScopeEntry = { node: DecodedNode; start: number; end: number };
type Scope = Map<string, ScopeEntry>;

class Cursor {
  bytes: Uint8Array;
  offset = 0;
  endian: Endian;
  private ops = 0;
  private started = Date.now();

  constructor(bytes: Uint8Array, endian: Endian) {
    this.bytes = bytes;
    this.endian = endian;
  }

  tick(): void {
    this.ops++;
    if ((this.ops & 0x3ff) === 0 && Date.now() - this.started > PARSE_TIMEOUT_MS) {
      throw new ParseError("Parsing took longer than 2 seconds.", "timeout", this.offset);
    }
  }

  remaining(): number {
    return this.bytes.length - this.offset;
  }

  take(length: number, field: string): Uint8Array {
    this.tick();
    if (!Number.isInteger(length) || length < 0) {
      throw new ParseError(`Field ${field} has an invalid length.`, "invalid_length", this.offset, field);
    }
    if (this.offset + length > this.bytes.length) {
      throw new ParseError(
        `Field ${field} needs ${length} bytes at 0x${this.offset.toString(16)}, but only ${this.remaining()} remain.`,
        "truncated",
        this.offset,
        field,
      );
    }
    const out = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }
}

function readUnsigned(raw: Uint8Array, endian: Endian): bigint {
  let value = 0n;
  if (endian === "le") {
    for (let i = raw.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(raw[i] as number);
  } else {
    for (const byte of raw) value = (value << 8n) | BigInt(byte);
  }
  return value;
}

function readSigned(raw: Uint8Array, endian: Endian): bigint {
  const unsigned = readUnsigned(raw, endian);
  const bits = BigInt(raw.length * 8);
  const sign = 1n << (bits - 1n);
  return unsigned & sign ? unsigned - (1n << bits) : unsigned;
}

function decodeText(bytes: Uint8Array, encoding: TextNode["encoding"], field: string, offset: number): string {
  if (encoding === "ascii") {
    for (let i = 0; i < bytes.length; i++) {
      if ((bytes[i] as number) > 0x7f) {
        throw new ParseError(
          `Field ${field} is not clean ASCII at byte 0x${(offset + i).toString(16)}.`,
          "text_decode",
          offset + i,
          field,
        );
      }
    }
    let out = "";
    for (const byte of bytes) out += String.fromCharCode(byte);
    return out;
  }
  if (encoding === "utf16le" && bytes.length % 2 !== 0) {
    throw new ParseError(`Field ${field} has an odd byte count for UTF-16LE.`, "text_decode", offset, field);
  }
  try {
    const decoder = new TextDecoder(encoding === "utf8" ? "utf-8" : "utf-16le", { fatal: true });
    return decoder.decode(bytes);
  } catch {
    throw new ParseError(`Field ${field} does not decode cleanly as ${encoding}.`, "text_decode", offset, field);
  }
}

function displayText(value: string): string {
  const cut = value.indexOf("\0");
  return cut >= 0 ? value.slice(0, cut) : value;
}

function resolveInteger(node: number | string, scopeChain: Scope[], field: string, offset: number): number {
  if (typeof node === "number") return node;
  if (typeof node !== "string") throw new ParseError(`Field ${field} needs an integer reference.`, "invalid_reference", offset, field);
  const entry = lookup(scopeChain, node);
  if (!entry) throw new ParseError(`Field ${field} refers to unknown field "${node}".`, "unknown_reference", offset, field);
  const leaf = entry.node;
  if (leaf.kind !== "leaf" || typeof leaf.value !== "bigint") {
    throw new ParseError(`Field ${field} refers to "${node}", which is not an integer.`, "invalid_reference", offset, field);
  }
  return Number(leaf.value);
}

function lookup(scopeChain: Scope[], name: string): ScopeEntry | undefined {
  const clean = name.includes(".") ? (name.split(".").pop() as string) : name;
  for (const scope of scopeChain) {
    const direct = scope.get(name) ?? scope.get(clean);
    if (direct) return direct;
  }
  return undefined;
}

function lengthOf(node: number | string, field: string, scopeChain: Scope[], cursor: Cursor, offset: number): number {
  if (node === "toEnd") return cursor.remaining();
  if (typeof node === "number") {
    if (!Number.isInteger(node) || node < 0) throw new ParseError(`Field ${field} has an invalid length.`, "invalid_length", offset, field);
    return node;
  }
  if (typeof node === "string") {
    return resolveInteger(node, scopeChain, field, offset);
  }
  throw new ParseError(`Field ${field} has an invalid length.`, "invalid_length", offset, field);
}

function parseNode(
  node: Node,
  path: string,
  fallbackName: string,
  cursor: Cursor,
  parentScope: Scope[],
  depth: number,
): DecodedNode {
  if (depth > MAX_DEPTH) {
    throw new ParseError("Description is nested deeper than 8 levels.", "max_depth", cursor.offset, fallbackName);
  }
  cursor.tick();
  const name = nodeName(node, fallbackName);
  const start = cursor.offset;

  switch (node.type) {
    case "struct":
      return parseStruct(node, path, name, cursor, parentScope, depth);
    case "int": {
      const raw = cursor.take(node.bits / 8, name);
      if (node.derived) {
        const signed = node.signed === true;
        const value = signed ? readSigned(raw, node.endian ?? cursor.endian) : readUnsigned(raw, node.endian ?? cursor.endian);
        return {
          kind: "leaf",
          path,
          name,
          nodeType: "int",
          start,
          end: cursor.offset,
          raw: raw.slice(),
          value,
          display: value.toString(),
          numeric: Number(value),
          derived: true,
          unit: node.unit,
          ambiguous: node.ambiguous,
        };
      }
      const endian = node.endian ?? cursor.endian;
      const signed = node.signed === true;
      const value = signed ? readSigned(raw, endian) : readUnsigned(raw, endian);
      let numeric = Number(value);
      let display = value.toString();
      if (node.scaleExp) {
        const expEntry = lookup(parentScope, node.scaleExp.field);
        if (!expEntry) {
          throw new ParseError(`Field ${name} scales by unknown field "${node.scaleExp.field}".`, "unknown_reference", start, name);
        }
        const expLeaf = expEntry.node;
        if (expLeaf.kind !== "leaf" || typeof expLeaf.value !== "bigint") {
          throw new ParseError(`Field ${name} scales by "${node.scaleExp.field}", which is not an integer.`, "invalid_reference", start, name);
        }
        const exponent = Number(expLeaf.value) + (node.scaleExp.bias ?? 0);
        numeric = Number(value) * Math.pow(2, exponent);
        display = formatNumber(numeric, node.unit);
      } else if (node.scale !== undefined || node.offset !== undefined) {
        numeric = Number(value) * (node.scale ?? 1) + (node.offset ?? 0);
        display = formatNumber(numeric, node.unit);
      } else if (node.unit) {
        display = `${value.toString()} ${node.unit}`;
      }
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "int",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value,
        display,
        numeric,
        unit: node.unit,
        ambiguous: node.ambiguous,
      };
    }
    case "float": {
      const raw = cursor.take(node.bits / 8, name);
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const endian = node.endian ?? cursor.endian;
      const value = node.bits === 32 ? view.getFloat32(0, endian === "le") : view.getFloat64(0, endian === "le");
      const display = Object.is(value, -0) ? "-0" : String(value);
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "float",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value,
        display,
        numeric: value,
        unit: node.unit,
        ambiguous: node.ambiguous,
      };
    }
    case "text": {
      let length: number;
      let terminator = false;
      if (node.length === undefined && node.zeroTerminated) {
        let i = cursor.offset;
        while (i < cursor.bytes.length && cursor.bytes[i] !== 0) i++;
        if (i >= cursor.bytes.length) {
          throw new ParseError(`Field ${name} has no zero terminator.`, "text_decode", cursor.offset, name);
        }
        length = i - cursor.offset + 1;
        terminator = true;
      } else {
        length = lengthOf(node.length ?? 0, name, parentScope, cursor, start);
      }
      const raw = cursor.take(length, name);
      const content = terminator ? raw.subarray(0, raw.length - 1) : raw;
      const full = decodeText(content, node.encoding, name, start);
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "text",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value: full,
        display: displayText(full),
        unit: node.unit,
        ambiguous: node.ambiguous,
      };
    }
    case "const": {
      const expected = hexToBytes(node.hex);
      const raw = cursor.take(expected.length, name);
      for (let i = 0; i < expected.length; i++) {
        if (raw[i] !== expected[i]) {
          throw new ParseError(
            `Field ${name} expects constant ${node.hex}, but found ${bytesToHex(raw)} at 0x${start.toString(16)}.`,
            "const_mismatch",
            start + i,
            name,
          );
        }
      }
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "const",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value: node.hex.toLowerCase(),
        display: node.hex.toUpperCase(),
      };
    }
    case "pad": {
      const length = lengthOf(node.length, name, parentScope, cursor, start);
      const raw = cursor.take(length, name);
      for (let i = 0; i < raw.length; i++) {
        if (raw[i] !== 0) {
          throw new ParseError(
            `Field ${name} is padding, but byte 0x${(start + i).toString(16)} is not zero.`,
            "pad_not_zero",
            start + i,
            name,
          );
        }
      }
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "pad",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value: null,
        display: `${length} zero bytes`,
      };
    }
    case "unknown": {
      const length = lengthOf(node.length, name, parentScope, cursor, start);
      const raw = cursor.take(length, name);
      return {
        kind: "leaf",
        path,
        name,
        nodeType: "unknown",
        start,
        end: cursor.offset,
        raw: raw.slice(),
        value: null,
        display: `${length} unexplained bytes`,
        ambiguous: node.ambiguous,
      };
    }
    case "array":
      return parseArray(node, path, name, cursor, parentScope, depth);
    case "switch":
      return parseSwitch(node, path, name, cursor, parentScope, depth);
    case "checksum":
      return parseChecksum(node, path, name, cursor, parentScope, start);
    case "time":
      return parseTime(node, path, name, cursor);
  }
}

function parseStruct(
  node: StructNode,
  path: string,
  name: string,
  cursor: Cursor,
  parentScope: Scope[],
  depth: number,
): DecodedContainer {
  const start = cursor.offset;
  const local: Scope = new Map();
  const scopeChain: Scope[] = [local, ...parentScope];
  const children: DecodedNode[] = [];
  for (const fieldNode of node.fields) {
    const fieldName = nodeName(fieldNode, `field${children.length}`);
    const fieldPath = path ? `${path}.${fieldName}` : fieldName;
    const decoded = parseNode(fieldNode, fieldPath, fieldName, cursor, scopeChain, depth + 1);
    children.push(decoded);
    local.set(fieldName, { node: decoded, start: decoded.start, end: decoded.end });
  }

  // Resolve derived fields now that every sibling is known.
  node.fields.forEach((fieldNode, i) => {
    if (fieldNode.type !== "int" || !fieldNode.derived) return;
    const decoded = children[i] as DecodedNode;
    if (decoded.kind !== "leaf" || typeof decoded.value !== "bigint") return;
    const computed = computeDerived(fieldNode.derived, decoded.name, scopeChain, cursor.bytes.length, decoded.start);
    if (computed !== decoded.value) {
      throw new ParseError(
        `Field ${decoded.name} says ${decoded.value.toString()}, but ${describeDerived(fieldNode.derived)} gives ${computed.toString()}.`,
        "derived_mismatch",
        decoded.start,
        decoded.name,
      );
    }
    decoded.value = computed;
    decoded.numeric = Number(computed);
    decoded.display = computed.toString();
  });

  return { kind: "container", path, name, nodeType: "struct", start, end: cursor.offset, children };
}

function computeDerived(derived: Derivation, field: string, scopeChain: Scope[], fileSize: number, offset: number): bigint {
  const add = BigInt(derived.add ?? 0);
  if ("fileSize" in derived) return BigInt(fileSize) + add;
  const targetName = "lengthOf" in derived ? derived.lengthOf : "countOf" in derived ? derived.countOf : derived.offsetOf;
  const entry = lookup(scopeChain, targetName);
  if (!entry) throw new ParseError(`Field ${field} refers to unknown field "${targetName}".`, "unknown_reference", offset, field);
  if ("lengthOf" in derived) return BigInt(entry.end - entry.start) + add;
  if ("offsetOf" in derived) return BigInt(entry.start) + add;
  const target = entry.node;
  if (target.kind !== "container") {
    throw new ParseError(`Field ${field} counts "${targetName}", which is not an array.`, "invalid_reference", offset, field);
  }
  return BigInt(target.children.length) + add;
}

function describeDerived(derived: Derivation): string {
  if ("fileSize" in derived) return "fileSize";
  if ("lengthOf" in derived) return `lengthOf ${derived.lengthOf}`;
  if ("offsetOf" in derived) return `offsetOf ${derived.offsetOf}`;
  return `countOf ${derived.countOf}`;
}

function parseArray(
  node: ArrayNode,
  path: string,
  name: string,
  cursor: Cursor,
  parentScope: Scope[],
  depth: number,
): DecodedContainer {
  const start = cursor.offset;
  const items: DecodedNode[] = [];
  if (node.count === "toEnd") {
    while (cursor.offset < cursor.bytes.length) {
      const before = cursor.offset;
      if (items.length >= MAX_ARRAY_ITEMS) {
        throw new ParseError(`Array ${name} has more than ${MAX_ARRAY_ITEMS} items.`, "max_items", start, name);
      }
      const itemPath = `${path}[${items.length}]`;
      items.push(parseNode(node.item, itemPath, `${name}[${items.length}]`, cursor, parentScope, depth + 1));
      if (cursor.offset === before) {
        throw new ParseError(`Array ${name} has an item that consumes no bytes.`, "invalid_length", before, name);
      }
    }
  } else {
    const count = resolveInteger(node.count, parentScope, name, start);
    if (!Number.isInteger(count) || count < 0) {
      throw new ParseError(`Array ${name} has an invalid count.`, "invalid_length", start, name);
    }
    if (count > MAX_ARRAY_ITEMS) {
      throw new ParseError(`Array ${name} has more than ${MAX_ARRAY_ITEMS} items.`, "max_items", start, name);
    }
    for (let i = 0; i < count; i++) {
      const itemPath = `${path}[${i}]`;
      items.push(parseNode(node.item, itemPath, `${name}[${i}]`, cursor, parentScope, depth + 1));
    }
  }
  return { kind: "container", path, name, nodeType: "array", start, end: cursor.offset, children: items };
}

function parseSwitch(
  node: SwitchNode,
  path: string,
  name: string,
  cursor: Cursor,
  parentScope: Scope[],
  depth: number,
): DecodedNode {
  const start = cursor.offset;
  const entry = lookup(parentScope, node.on);
  if (!entry) throw new ParseError(`Switch ${name} refers to unknown field "${node.on}".`, "unknown_reference", start, name);
  const leaf = entry.node;
  let key: string;
  if (leaf.kind === "leaf" && (typeof leaf.value === "bigint" || typeof leaf.value === "number")) {
    key = leaf.value.toString();
  } else if (leaf.kind === "leaf" && typeof leaf.value === "string") {
    key = leaf.value;
  } else {
    throw new ParseError(`Switch ${name} cannot read field "${node.on}".`, "invalid_reference", start, name);
  }
  const chosen = node.cases[key] ?? node.default;
  if (!chosen) {
    throw new ParseError(`Switch ${name} has no case for value "${key}".`, "switch_no_case", start, name);
  }
  const decoded = parseNode(chosen, path, name, cursor, parentScope, depth + 1);
  decoded.caseKey = key;
  return decoded;
}

function parseChecksum(
  node: ChecksumNode,
  path: string,
  name: string,
  cursor: Cursor,
  parentScope: Scope[],
  start: number,
): DecodedLeaf {
  const size = checksumBytes(node.algorithm);
  const raw = cursor.take(size, name);
  const encoding = node.encoding ?? (size === 4 ? `u32${cursor.endian}` : size === 2 ? `u16${cursor.endian}` : "u8");
  const endian: Endian = encoding.endsWith("be") ? "be" : "le";
  const stored = Number(encoding === "u8" ? readUnsigned(raw, "le") : readUnsigned(raw, endian));
  const from = resolveRangeOffset(node.from, 0, parentScope, name, start);
  const to = node.to === undefined || node.to === "self" || node.to === name ? start : resolveToOffset(node.to, parentScope, name, start);
  if (to < from) throw new ParseError(`Checksum ${name} has a negative range.`, "invalid_range", start, name);
  const computed = computeChecksum(node.algorithm, cursor.bytes.subarray(from, to));
  if (computed !== stored) {
    throw new ParseError(
      `Checksum ${name} is 0x${stored.toString(16)}, but the ${node.algorithm} of 0x${from.toString(16)}–0x${to.toString(16)} is 0x${computed.toString(16)}.`,
      "checksum_mismatch",
      start,
      name,
    );
  }
  return {
    kind: "leaf",
    path,
    name,
    nodeType: "checksum",
    start,
    end: cursor.offset,
    raw: raw.slice(),
    value: stored,
    display: `0x${stored.toString(16).toUpperCase().padStart(size * 2, "0")}`,
    checksumMatched: true,
  };
}

function resolveToOffset(ref: string | number, scopeChain: Scope[], field: string, checksumStart: number): number {
  if (typeof ref === "number") return ref;
  if (ref === "start") return 0;
  if (ref === "self") return checksumStart;
  const entry = lookup(scopeChain, ref);
  if (!entry) throw new ParseError(`Field ${field} refers to unknown field "${ref}".`, "unknown_reference", checksumStart, field);
  // A field whose end touches the checksum (for example an array of records) means "up to its end".
  return entry.end === checksumStart ? entry.end : entry.start;
}

function resolveRangeOffset(
  ref: string | number | undefined,
  fallback: number,
  scopeChain: Scope[],
  field: string,
  offset: number,
): number {
  if (ref === undefined) return fallback;
  if (ref === "start") return 0;
  if (typeof ref === "number") return ref;
  if (ref === "self") return offset;
  const entry = lookup(scopeChain, ref);
  if (!entry) throw new ParseError(`Field ${field} refers to unknown field "${ref}".`, "unknown_reference", offset, field);
  return entry.start;
}

function parseTime(node: TimeNode, path: string, name: string, cursor: Cursor): DecodedLeaf {
  const start = cursor.offset;
  const raw = cursor.take(node.bits / 8, name);
  const endian = node.endian ?? cursor.endian;
  const rawValue = node.signed ? readSigned(raw, endian) : readUnsigned(raw, endian);
  let ms: number;
  switch (node.epoch) {
    case "unix-s":
      ms = Number(rawValue) * 1000;
      break;
    case "unix-ms":
      ms = Number(rawValue);
      break;
    case "filetime":
      ms = Number((rawValue - 116444736000000000n) / 10000n);
      break;
    case "ole":
      ms = Math.round((Number(rawValue) - 25569) * 86400000);
      break;
  }
  const date = new Date(ms);
  const display = Number.isNaN(date.getTime()) ? rawValue.toString() : date.toISOString().replace(".000Z", "Z");
  return {
    kind: "leaf",
    path,
    name,
    nodeType: "time",
    start,
    end: cursor.offset,
    raw: raw.slice(),
    value: Number(rawValue),
    display,
    numeric: Number(rawValue),
    unit: node.unit,
    ambiguous: node.ambiguous,
  };
}

function formatNumber(value: number, unit?: string): string {
  const text = Number.isFinite(value)
    ? value.toLocaleString("en-US", { maximumFractionDigits: 6, useGrouping: false })
    : String(value);
  return unit ? `${text} ${unit}` : text;
}

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

export function parseFile(rdlInput: Rdl | unknown, bytes: Uint8Array): ParsedFile {
  if (bytes.length > MAX_FILE_BYTES) {
    throw new ParseError(`File is ${bytes.length} bytes, over the 1 MB limit.`, "file_too_large", 0);
  }
  let rdl: Rdl;
  try {
    rdl = validateRdl(rdlInput);
  } catch (error) {
    if (error instanceof RdlError) throw new ParseError(error.message, "invalid_rdl", 0);
    throw error;
  }
  const cursor = new Cursor(bytes, rdl.endian);
  const root = parseNode(rdl.root, "", nodeName(rdl.root, "root"), cursor, [], 0);
  if (cursor.offset !== bytes.length) {
    throw new ParseError(
      `The description ended at 0x${cursor.offset.toString(16)}, but the file has ${bytes.length} bytes (${cursor.remaining()} left over).`,
      "trailing_bytes",
      cursor.offset,
    );
  }
  return { root, bytes, endian: rdl.endian, rdl };
}
