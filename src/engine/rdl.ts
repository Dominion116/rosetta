/** Rosetta Description Language (RDL) types and validation. PRD section 7 plus the two
 *  additions in CLAUDE.md: shared exponent scaling (`scaleExp`) and zero padding (`pad`). */

export type Endian = "le" | "be";

export type ChecksumAlgorithm =
  | "crc32"
  | "adler32"
  | "crc16-ccitt-false"
  | "crc16-modbus"
  | "crc16-arc"
  | "sum8"
  | "xor8";

export type Derivation =
  | { lengthOf: string; add?: number }
  | { countOf: string; add?: number }
  | { offsetOf: string; add?: number }
  | { fileSize: true; add?: number };

export type ScaleExp = { field: string; bias?: number };

export type Epoch = "unix-s" | "unix-ms" | "filetime" | "ole";

export type TextEncoding = "ascii" | "utf8" | "utf16le";

type Common = {
  name?: string;
  unit?: string;
  /** Notes an alternative reading that fits equally well (PRD 5.3 rule 6). */
  ambiguous?: string;
};

export type StructNode = Common & { type: "struct"; fields: Node[] };
export type IntNode = Common & {
  type: "int";
  bits: 8 | 16 | 32 | 64;
  signed?: boolean;
  endian?: Endian;
  scale?: number;
  offset?: number;
  scaleExp?: ScaleExp;
  derived?: Derivation;
};
export type FloatNode = Common & { type: "float"; bits: 32 | 64; endian?: Endian };
export type TextNode = Common & {
  type: "text";
  encoding: TextEncoding;
  length?: number | string | "toEnd";
  zeroTerminated?: boolean;
};
export type ConstNode = Common & { type: "const"; hex: string };
export type ArrayNode = Common & { type: "array"; count: number | string | "toEnd"; item: Node };
export type SwitchNode = Common & {
  type: "switch";
  on: string;
  cases: Record<string, Node>;
  default?: Node;
};
export type ChecksumNode = Common & {
  type: "checksum";
  algorithm: ChecksumAlgorithm;
  from?: string | number;
  to?: string | number;
  encoding?: "u32le" | "u32be" | "u16le" | "u16be" | "u8";
};
export type TimeNode = Common & {
  type: "time";
  bits: 32 | 64;
  signed?: boolean;
  endian?: Endian;
  epoch: Epoch;
};
export type UnknownNode = Common & { type: "unknown"; length: number | string | "toEnd" };
export type PadNode = Common & { type: "pad"; length: number | string | "toEnd" };

export type Node =
  | StructNode
  | IntNode
  | FloatNode
  | TextNode
  | ConstNode
  | ArrayNode
  | SwitchNode
  | ChecksumNode
  | TimeNode
  | UnknownNode
  | PadNode;

export type Rdl = {
  rdl: 1;
  endian: Endian;
  root: Node;
};

export class RdlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RdlError";
  }
}

const ENDIANS: Endian[] = ["le", "be"];
const CHECKSUMS: ChecksumAlgorithm[] = [
  "crc32",
  "adler32",
  "crc16-ccitt-false",
  "crc16-modbus",
  "crc16-arc",
  "sum8",
  "xor8",
];
const EPOCHS: Epoch[] = ["unix-s", "unix-ms", "filetime", "ole"];
const ENCODINGS: TextEncoding[] = ["ascii", "utf8", "utf16le"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkLength(value: unknown, where: string, allowToEnd: boolean): void {
  if (value === undefined) return;
  if (value === "toEnd") {
    if (!allowToEnd) throw new RdlError(`${where}: length "toEnd" is not allowed here`);
    return;
  }
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0) throw new RdlError(`${where}: length must be a non-negative integer`);
    return;
  }
  if (typeof value === "string") {
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(value)) throw new RdlError(`${where}: invalid field reference "${value}"`);
    return;
  }
  throw new RdlError(`${where}: invalid length`);
}

function validateDerivation(value: unknown, where: string): void {
  if (!isRecord(value)) throw new RdlError(`${where}: derived must be an object`);
  const keys = Object.keys(value).filter((k) => k !== "add");
  if (keys.length !== 1) throw new RdlError(`${where}: derived needs exactly one of lengthOf, countOf, offsetOf or fileSize`);
  const key = keys[0];
  if (!["lengthOf", "countOf", "offsetOf", "fileSize"].includes(key as string)) {
    throw new RdlError(`${where}: unknown derived kind "${key}"`);
  }
  if (key === "fileSize") {
    if (value.fileSize !== true) throw new RdlError(`${where}: fileSize must be true`);
  } else if (typeof value[key as string] !== "string") {
    throw new RdlError(`${where}: ${key} must name a field`);
  }
  if (value.add !== undefined && (typeof value.add !== "number" || !Number.isInteger(value.add))) {
    throw new RdlError(`${where}: derived add must be an integer`);
  }
}

export function validateNode(node: unknown, where: string, depth = 0): Node {
  if (depth > 16) throw new RdlError(`${where}: description is nested too deeply`);
  if (!isRecord(node)) throw new RdlError(`${where}: node must be an object`);
  const type = node.type;
  if (typeof type !== "string") throw new RdlError(`${where}: node needs a type`);
  if (node.name !== undefined && typeof node.name !== "string") throw new RdlError(`${where}: name must be a string`);

  switch (type) {
    case "struct": {
      if (!Array.isArray(node.fields)) throw new RdlError(`${where}: struct needs a fields array`);
      const seen = new Set<string>();
      node.fields.forEach((field, i) => {
        if (!isRecord(field) || typeof field.name !== "string" || !field.name) {
          throw new RdlError(`${where}.fields[${i}]: every field needs a name`);
        }
        if (seen.has(field.name)) throw new RdlError(`${where}: duplicate field name "${field.name}"`);
        seen.add(field.name);
        validateNode(field, `${where}.${field.name}`, depth + 1);
      });
      return node as unknown as StructNode;
    }
    case "int": {
      if (![8, 16, 32, 64].includes(node.bits as number)) throw new RdlError(`${where}: int bits must be 8, 16, 32 or 64`);
      if (node.endian !== undefined && !ENDIANS.includes(node.endian as Endian)) throw new RdlError(`${where}: invalid endian`);
      if (node.scale !== undefined && typeof node.scale !== "number") throw new RdlError(`${where}: scale must be a number`);
      if (node.offset !== undefined && typeof node.offset !== "number") throw new RdlError(`${where}: offset must be a number`);
      if (node.scaleExp !== undefined) {
        if (!isRecord(node.scaleExp) || typeof node.scaleExp.field !== "string") {
          throw new RdlError(`${where}: scaleExp needs a field`);
        }
        if (node.scaleExp.bias !== undefined && typeof node.scaleExp.bias !== "number") {
          throw new RdlError(`${where}: scaleExp bias must be a number`);
        }
        if (node.derived !== undefined) throw new RdlError(`${where}: scaleExp cannot be combined with derived`);
      }
      if (node.derived !== undefined) validateDerivation(node.derived, where);
      return node as unknown as IntNode;
    }
    case "float": {
      if (![32, 64].includes(node.bits as number)) throw new RdlError(`${where}: float bits must be 32 or 64`);
      if (node.endian !== undefined && !ENDIANS.includes(node.endian as Endian)) throw new RdlError(`${where}: invalid endian`);
      return node as unknown as FloatNode;
    }
    case "text": {
      if (!ENCODINGS.includes(node.encoding as TextEncoding)) throw new RdlError(`${where}: invalid text encoding`);
      checkLength(node.length, where, true);
      if (node.length === undefined && node.zeroTerminated !== true) {
        throw new RdlError(`${where}: text needs a length or zeroTerminated: true`);
      }
      return node as unknown as TextNode;
    }
    case "const": {
      if (typeof node.hex !== "string" || !/^[0-9a-fA-F]*$/.test(node.hex) || node.hex.length % 2 !== 0) {
        throw new RdlError(`${where}: const needs an even-length hex string`);
      }
      return node as unknown as ConstNode;
    }
    case "array": {
      if (node.count !== "toEnd") {
        if (typeof node.count !== "number" && typeof node.count !== "string") throw new RdlError(`${where}: array count is invalid`);
        if (typeof node.count === "number" && (!Number.isInteger(node.count) || node.count < 0)) {
          throw new RdlError(`${where}: array count must be a non-negative integer`);
        }
      }
      validateNode(node.item, `${where}[]`, depth + 1);
      return node as unknown as ArrayNode;
    }
    case "switch": {
      if (typeof node.on !== "string") throw new RdlError(`${where}: switch needs an on field`);
      if (!isRecord(node.cases)) throw new RdlError(`${where}: switch needs cases`);
      for (const [key, value] of Object.entries(node.cases)) {
        validateNode(value, `${where}.${key}`, depth + 1);
      }
      if (node.default !== undefined) validateNode(node.default, `${where}.default`, depth + 1);
      return node as unknown as SwitchNode;
    }
    case "checksum": {
      if (!CHECKSUMS.includes(node.algorithm as ChecksumAlgorithm)) throw new RdlError(`${where}: unknown checksum algorithm`);
      if (node.encoding !== undefined && !["u32le", "u32be", "u16le", "u16be", "u8"].includes(node.encoding as string)) {
        throw new RdlError(`${where}: invalid checksum encoding`);
      }
      return node as unknown as ChecksumNode;
    }
    case "time": {
      if (![32, 64].includes(node.bits as number)) throw new RdlError(`${where}: time bits must be 32 or 64`);
      if (!EPOCHS.includes(node.epoch as Epoch)) throw new RdlError(`${where}: unknown time epoch`);
      if (node.endian !== undefined && !ENDIANS.includes(node.endian as Endian)) throw new RdlError(`${where}: invalid endian`);
      return node as unknown as TimeNode;
    }
    case "unknown":
    case "pad": {
      checkLength(node.length, where, true);
      if (node.length === undefined) throw new RdlError(`${where}: ${type} needs a length`);
      return node as unknown as UnknownNode | PadNode;
    }
    default:
      throw new RdlError(`${where}: unknown node type "${type}"`);
  }
}

export function validateRdl(value: unknown): Rdl {
  if (!isRecord(value)) throw new RdlError("RDL must be an object");
  if (value.rdl !== 1) throw new RdlError("RDL must declare rdl: 1");
  if (!ENDIANS.includes(value.endian as Endian)) throw new RdlError("RDL endian must be le or be");
  validateNode(value.root, "root");
  return value as unknown as Rdl;
}

export function isDerivedNode(node: Node): node is IntNode & { derived: Derivation } {
  return node.type === "int" && node.derived !== undefined;
}

export function nodeName(node: Node, fallback: string): string {
  return node.name && node.name.length > 0 ? node.name : fallback;
}

export function countNodes(node: Node): number {
  switch (node.type) {
    case "struct":
      return 1 + node.fields.reduce((sum, field) => sum + countNodes(field), 0);
    case "array":
      return 1 + countNodes(node.item);
    case "switch":
      return (
        1 +
        Object.values(node.cases).reduce((sum, n) => sum + countNodes(n), 0) +
        (node.default ? countNodes(node.default) : 0)
      );
    default:
      return 1;
  }
}
