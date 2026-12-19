import { validateRdl, RdlError, type Derivation, type Node, type Rdl, type StructNode } from "../engine";
import type { Patch, PatchOp } from "./schema";

type Located = { parent: StructNode; index: number; node: Node };

function findByName(node: Node, name: string): Located | null {
  if (node.type === "struct") {
    for (let i = 0; i < node.fields.length; i++) {
      const field = node.fields[i] as Node;
      if (field.name === name) return { parent: node, index: i, node: field };
      const nested = findByName(field, name);
      if (nested) return nested;
    }
  } else if (node.type === "array") {
    return findByName(node.item, name);
  } else if (node.type === "switch") {
    for (const caseNode of Object.values(node.cases)) {
      const found = findByName(caseNode, name);
      if (found) return found;
    }
    if (node.default) return findByName(node.default, name);
  }
  return null;
}

function locate(root: Node, target: string | undefined): Located | null {
  if (root.type !== "struct") return null;
  if (!target || target === "/" || target === "root" || target === "body" || target === "") {
    const unknownIndex = root.fields.findIndex((f) => f.type === "unknown");
    if (unknownIndex >= 0 && (!target || target === "body" || target === "/" || target === "root" || target === "")) {
      return { parent: root, index: unknownIndex, node: root.fields[unknownIndex] as Node };
    }
    if (!target) return null;
  }
  const clean = target.replace(/^\//, "").replace(/^root\.?/, "");
  const parts = clean.split(/[./]+/).filter(Boolean);
  if (parts.length === 0) return null;

  let current: Node = root;
  let parent: StructNode | null = null;
  let index = -1;
  for (const part of parts) {
    if (part === "item" || part === "[]") {
      if (current.type === "array") {
        current = current.item;
        parent = null;
        index = -1;
        continue;
      }
    }
    if (current.type === "struct") {
      const i = current.fields.findIndex((f) => f.name === part);
      if (i < 0) {
        parent = null;
        break;
      }
      parent = current;
      index = i;
      current = current.fields[i] as Node;
      continue;
    }
    if (current.type === "array") {
      // Allow targeting a field inside the array item struct directly.
      const item = current.item;
      if (item.type === "struct") {
        const i = item.fields.findIndex((f) => f.name === part);
        if (i >= 0) {
          parent = item;
          index = i;
          current = item.fields[i] as Node;
          continue;
        }
      }
    }
    parent = null;
    break;
  }
  if (parent && index >= 0) return { parent, index, node: current };
  return findByName(root, target);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function applyOp(rdl: Rdl, op: PatchOp): Rdl {
  const next = clone(rdl);
  const root = next.root;
  if (root.type !== "struct") {
    if (op.op === "replace" || op.op === "split" || op.op === "retype") {
      const fields = op.fields ?? (op.node ? [op.node] : null);
      if (!fields) throw new RdlError(`${op.op} needs fields or node`);
      next.root = { type: "struct", fields: fields as Node[] };
      return next;
    }
    throw new RdlError(`${op.op} needs a struct root`);
  }

  if (op.op === "replace" || op.op === "split") {
    const located = locate(root, op.target);
    let fields = op.fields ?? (op.node ? [op.node] : null);
    if (fields && fields.length === 1) {
      const only = fields[0] as Record<string, unknown>;
      if (only.type === "struct" && !only.name && Array.isArray(only.fields)) {
        fields = only.fields as Node[];
      }
    }
    if (!fields || fields.length === 0) throw new RdlError(`${op.op} needs a non-empty fields array or a node`);
    if (located) {
      located.parent.fields.splice(located.index, 1, ...(fields as Node[]));
    } else if (!op.target || op.target === "/" || op.target === "root") {
      root.fields = fields as Node[];
    } else {
      throw new RdlError(`${op.op} target "${op.target}" was not found`);
    }
    return next;
  }

  if (op.op === "retype") {
    if (!op.node) throw new RdlError("retype needs node");
    const located = locate(root, op.target);
    if (!located) throw new RdlError(`retype target "${op.target ?? ""}" was not found`);
    located.parent.fields[located.index] = op.node as Node;
    return next;
  }

  if (op.op === "rename") {
    const located = locate(root, op.target);
    if (!located) throw new RdlError(`rename target "${op.target ?? ""}" was not found`);
    if (op.name) located.node.name = op.name;
    if (op.unit) located.node.unit = op.unit;
    return next;
  }

  if (op.op === "setDerived") {
    if (!op.derived) throw new RdlError("setDerived needs derived");
    const located = locate(root, op.target);
    if (!located) throw new RdlError(`setDerived target "${op.target ?? ""}" was not found`);
    if (located.node.type !== "int") throw new RdlError(`setDerived target "${op.target}" is not an int`);
    located.node.derived = op.derived as Derivation;
    return next;
  }

  throw new RdlError(`Unknown op "${(op as { op: string }).op}"`);
}

export function applyPatch(rdl: Rdl, patch: Patch): Rdl {
  let next = rdl;
  for (const op of patch.ops) {
    next = applyOp(next, op);
  }
  return validateRdl(next);
}

export function describePatchOps(patch: Patch): string {
  return patch.ops.map((op) => (op.target ? `${op.op} ${op.target}` : op.op)).join(", ");
}
