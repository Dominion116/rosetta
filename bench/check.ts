import type { Node, Rdl } from "../src/engine";
import type { GeneratedFormat } from "./generators";

export function fieldKind(node: Node): string {
  switch (node.type) {
    case "time":
      return "int";
    case "int":
    case "float":
    case "const":
    case "text":
    case "checksum":
    case "array":
    case "pad":
    case "unknown":
    case "struct":
    case "switch":
      return node.type;
  }
}

function fixedLength(node: Node): number | null {
  switch (node.type) {
    case "const":
      return node.hex.length / 2;
    case "int":
    case "time":
      return node.bits / 8;
    case "float":
      return node.bits / 8;
    case "checksum": {
      if (node.algorithm === "crc32" || node.algorithm === "adler32") return 4;
      if (node.algorithm.startsWith("crc16")) return 2;
      return 1;
    }
    case "pad":
    case "unknown":
      return typeof node.length === "number" ? node.length : null;
    case "text":
      return typeof node.length === "number" ? node.length : null;
    default:
      return null;
  }
}

/** Field borders only: offsets, lengths and kind families, ignoring names, scales and units. */
export function borderSignature(rdl: Rdl): GeneratedFormat["borders"] {
  const root = rdl.root;
  const rootBorders: GeneratedFormat["borders"]["root"] = [];
  let record: GeneratedFormat["borders"]["record"];
  if (root.type === "struct") {
    let offset = 0;
    for (const field of root.fields) {
      const kind = fieldKind(field);
      const length = kind === "array" ? -1 : (fixedLength(field) ?? -1);
      rootBorders.push({ start: offset, length, kind });
      if (field.type === "array" && field.item.type === "struct" && !record) {
        let itemOffset = 0;
        record = field.item.fields.map((itemField) => {
          const itemLength = fixedLength(itemField) ?? -1;
          const border = { offset: itemOffset, length: itemLength, kind: fieldKind(itemField) };
          itemOffset += itemLength;
          return border;
        });
      }
      if (length > 0) offset += length;
    }
  }
  return { root: rootBorders, ...(record ? { record } : {}) };
}
