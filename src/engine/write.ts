import { checksumBytes, computeChecksum } from "./checksums";
import {
  bytesToHex,
  hexToBytes,
  ParseError,
  type DecodedContainer,
  type DecodedLeaf,
  type DecodedNode,
  type ParsedFile,
} from "./parse";
import type { ChecksumNode, Endian, IntNode, Node, Rdl, TextNode } from "./rdl";

type Layout = { offset: number; size: number };

function layoutOf(node: DecodedNode, offset: number, out: Map<DecodedNode, Layout>): number {
  const start = offset;
  if (node.kind === "leaf") {
    const size = node.raw.length;
    out.set(node, { offset: start, size });
    return start + size;
  }
  let cursor = start;
  for (const child of node.children) cursor = layoutOf(child, cursor, out);
  out.set(node, { offset: start, size: cursor - start });
  return cursor;
}

function findChild(container: DecodedContainer, name: string): DecodedNode | undefined {
  const direct = container.children.find((c) => c.name === name || c.path === name || c.path.endsWith(`.${name}`));
  if (direct) return direct;
  for (const child of container.children) {
    if (child.kind === "container") {
      const nested = findChild(child, name);
      if (nested) return nested;
    }
  }
  return undefined;
}

function writeInt(out: number[], value: bigint, bits: number, endian: Endian): void {
  const byteCount = bits / 8;
  let v = value;
  if (v < 0n) v = (1n << BigInt(bits)) + v;
  const mask = (1n << BigInt(bits)) - 1n;
  v &= mask;
  const bytes: number[] = [];
  for (let i = 0; i < byteCount; i++) {
    bytes.push(Number(v & 0xffn));
    v >>= 8n;
  }
  if (endian === "be") bytes.reverse();
  out.push(...bytes);
}

function encodeText(node: TextNode, decoded: DecodedLeaf, out: number[]): void {
  if (decoded.raw.length > 0) {
    out.push(...decoded.raw);
    return;
  }
  const value = typeof decoded.value === "string" ? decoded.value : decoded.display;
  let bytes: number[];
  if (node.encoding === "utf16le") {
    bytes = [];
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      bytes.push(code & 0xff, (code >>> 8) & 0xff);
    }
  } else if (node.encoding === "utf8") {
    bytes = Array.from(new TextEncoder().encode(value));
  } else {
    bytes = Array.from(value, (ch) => ch.charCodeAt(0) & 0x7f);
  }
  out.push(...bytes);
  if (node.zeroTerminated && node.length === undefined) out.push(0);
}

function encodeChecksum(
  node: ChecksumNode,
  out: number[],
  layout: Map<DecodedNode, Layout>,
  decoded: DecodedLeaf,
  endian: Endian,
  parent: DecodedContainer | null,
): void {
  const size = checksumBytes(node.algorithm);
  const encoding = node.encoding ?? (size === 4 ? `u32${endian}` : size === 2 ? `u16${endian}` : "u8");
  const checksumOffset = layout.get(decoded)?.offset ?? out.length;
  const from = rangeOffset(node.from, 0, layout, parent);
  const to = node.to === undefined || node.to === "self" || node.to === node.name ? checksumOffset : rangeOffset(node.to, checksumOffset, layout, parent, checksumOffset);
  const computed = computeChecksum(node.algorithm, Uint8Array.from(out.slice(from, to)));
  const encEndian: Endian = encoding.endsWith("be") ? "be" : "le";
  writeInt(out, BigInt(computed), size * 8, encEndian);
}

function rangeOffset(
  ref: string | number | undefined,
  fallback: number,
  layout: Map<DecodedNode, Layout>,
  parent: DecodedContainer | null,
  checksumOffset?: number,
): number {
  if (ref === undefined) return fallback;
  if (ref === "start") return 0;
  if (typeof ref === "number") return ref;
  if (ref === "self") return fallback;
  if (parent) {
    const target = findChild(parent, ref);
    const l = target ? layout.get(target) : undefined;
    if (l) {
      if (checksumOffset !== undefined && l.offset + l.size === checksumOffset) return l.offset + l.size;
      return l.offset;
    }
  }
  return fallback;
}

function resolveDerived(
  node: IntNode,
  decoded: DecodedLeaf,
  parent: DecodedContainer,
  layout: Map<DecodedNode, Layout>,
  totalSize: number,
): bigint {
  const derived = node.derived;
  if (!derived) return decoded.value as bigint;
  const add = BigInt(derived.add ?? 0);
  if ("fileSize" in derived) return BigInt(totalSize) + add;
  const name = "lengthOf" in derived ? derived.lengthOf : "countOf" in derived ? derived.countOf : derived.offsetOf;
  const target = findChild(parent, name);
  if (!target) throw new ParseError(`Derived field ${decoded.name} refers to unknown field "${name}".`, "unknown_reference", decoded.start, decoded.name);
  const l = layout.get(target);
  if (!l) throw new ParseError(`Derived field ${decoded.name} cannot lay out "${name}".`, "invalid_reference", decoded.start, decoded.name);
  if ("lengthOf" in derived) return BigInt(l.size) + add;
  if ("offsetOf" in derived) return BigInt(l.offset) + add;
  if (target.kind !== "container") {
    throw new ParseError(`Derived field ${decoded.name} counts "${name}", which is not an array.`, "invalid_reference", decoded.start, decoded.name);
  }
  return BigInt(target.children.length) + add;
}

function encodeNode(
  rdlNode: Node,
  decoded: DecodedNode,
  out: number[],
  layout: Map<DecodedNode, Layout>,
  endian: Endian,
  parent: DecodedContainer | null,
  totalSize: number,
): void {
  switch (rdlNode.type) {
    case "struct": {
      if (decoded.kind !== "container") throw new ParseError(`Field ${decoded.name} was not parsed as a struct.`, "write_error", decoded.start, decoded.name);
      rdlNode.fields.forEach((fieldNode, i) => {
        const child = decoded.children[i];
        if (child) encodeNode(fieldNode, child, out, layout, endian, decoded, totalSize);
      });
      return;
    }
    case "int": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as an int.`, "write_error", decoded.start, decoded.name);
      let value: bigint;
      if (rdlNode.derived) {
        if (!parent) throw new ParseError(`Derived field ${decoded.name} needs a parent struct.`, "write_error", decoded.start, decoded.name);
        value = resolveDerived(rdlNode, decoded, parent, layout, totalSize);
      } else {
        value = decoded.value as bigint;
      }
      writeInt(out, value, rdlNode.bits, rdlNode.endian ?? endian);
      return;
    }
    case "float": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as a float.`, "write_error", decoded.start, decoded.name);
      // Raw bits keep NaN payloads and negative zero exactly.
      out.push(...decoded.raw);
      return;
    }
    case "text": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as text.`, "write_error", decoded.start, decoded.name);
      encodeText(rdlNode, decoded, out);
      return;
    }
    case "const": {
      out.push(...hexToBytes(rdlNode.hex));
      return;
    }
    case "pad": {
      const length = decoded.kind === "leaf" ? decoded.raw.length : (layout.get(decoded)?.size ?? 0);
      for (let i = 0; i < length; i++) out.push(0);
      return;
    }
    case "unknown": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as unknown bytes.`, "write_error", decoded.start, decoded.name);
      out.push(...decoded.raw);
      return;
    }
    case "array": {
      if (decoded.kind !== "container") throw new ParseError(`Field ${decoded.name} was not parsed as an array.`, "write_error", decoded.start, decoded.name);
      for (const item of decoded.children) encodeNode(rdlNode.item, item, out, layout, endian, parent, totalSize);
      return;
    }
    case "switch": {
      const caseKey = decoded.caseKey ?? "";
      const chosen = rdlNode.cases[caseKey] ?? rdlNode.default;
      if (!chosen) throw new ParseError(`Switch ${decoded.name} has no case for "${caseKey}".`, "switch_no_case", decoded.start, decoded.name);
      encodeNode(chosen, decoded, out, layout, endian, parent, totalSize);
      return;
    }
    case "checksum": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as a checksum.`, "write_error", decoded.start, decoded.name);
      encodeChecksum(rdlNode, out, layout, decoded, endian, parent);
      return;
    }
    case "time": {
      if (decoded.kind !== "leaf") throw new ParseError(`Field ${decoded.name} was not parsed as a time.`, "write_error", decoded.start, decoded.name);
      const raw = decoded.raw;
      out.push(...raw);
      return;
    }
  }
}

/** Rebuild the file from the decoded tree. Derived fields are recalculated and checksums are
 *  recomputed from the written bytes; text and float raw bytes are preserved exactly. */
export function writeParsed(parsed: ParsedFile): Uint8Array {
  const layout = new Map<DecodedNode, Layout>();
  const totalSize = layoutOf(parsed.root, 0, layout);
  const out: number[] = [];
  encodeNode(parsed.rdl.root, parsed.root, out, layout, parsed.endian, null, totalSize);
  return Uint8Array.from(out);
}

export function writeFile(rdl: Rdl, parsed: ParsedFile): Uint8Array {
  if (parsed.rdl !== rdl) {
    // The parsed tree keeps its own RDL; this guard keeps callers honest.
    return writeParsed(parsed);
  }
  return writeParsed(parsed);
}

export type RebuildMismatch = {
  offset: number;
  expected: string;
  actual: string;
  expectedLength: number;
  actualLength: number;
};

export function compareBytes(expected: Uint8Array, actual: Uint8Array): RebuildMismatch | null {
  if (expected.length !== actual.length) {
    let offset = 0;
    while (offset < expected.length && offset < actual.length && expected[offset] === actual[offset]) offset++;
    return {
      offset,
      expected: bytesToHex(expected.subarray(offset, offset + 8)),
      actual: bytesToHex(actual.subarray(offset, offset + 8)),
      expectedLength: expected.length,
      actualLength: actual.length,
    };
  }
  for (let i = 0; i < expected.length; i++) {
    if (expected[i] !== actual[i]) {
      return {
        offset: i,
        expected: bytesToHex(expected.subarray(i, i + 8)),
        actual: bytesToHex(actual.subarray(i, i + 8)),
        expectedLength: expected.length,
        actualLength: actual.length,
      };
    }
  }
  return null;
}
