/**
 * Minimal JSON diff/patch for edit history. A patch is a list of ops on
 * paths of object keys and array indexes; `diff(b, a)` is the inverse of
 * `diff(a, b)`. Arrays diff by index, so appending a whiteboard stroke or a
 * gear row stores only the new item.
 */

export type JsonPath = Array<string | number>;

export type PatchOp =
  | { op: "set"; path: JsonPath; value: unknown }
  | { op: "del"; path: JsonPath }
  | { op: "len"; path: JsonPath; value: number };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!jsonEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a).filter((k) => a[k] !== undefined);
    const bKeys = Object.keys(b).filter((k) => b[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    for (const key of aKeys) {
      if (!(key in b) || !jsonEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

export function diff(a: unknown, b: unknown, path: JsonPath = [], out: PatchOp[] = []): PatchOp[] {
  if (jsonEqual(a, b)) return out;
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const key of Object.keys(a)) {
      if (a[key] !== undefined && (!(key in b) || b[key] === undefined)) {
        out.push({ op: "del", path: [...path, key] });
      }
    }
    for (const key of Object.keys(b)) {
      if (b[key] === undefined) continue;
      if (!(key in a) || a[key] === undefined) {
        out.push({ op: "set", path: [...path, key], value: clone(b[key]) });
      } else {
        diff(a[key], b[key], [...path, key], out);
      }
    }
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const shared = Math.min(a.length, b.length);
    for (let i = 0; i < shared; i += 1) diff(a[i], b[i], [...path, i], out);
    for (let i = shared; i < b.length; i += 1) {
      out.push({ op: "set", path: [...path, i], value: clone(b[i]) });
    }
    if (b.length < a.length) out.push({ op: "len", path, value: b.length });
    return out;
  }
  out.push({ op: "set", path, value: clone(b) });
  return out;
}

function container(parent: Record<string | number, unknown>, key: string | number, next: string | number) {
  const existing = parent[key];
  if (existing && typeof existing === "object") return existing as Record<string | number, unknown>;
  const created: unknown = typeof next === "number" ? [] : {};
  parent[key] = created;
  return created as Record<string | number, unknown>;
}

/** Apply ops to a copy of `doc`. Paths that no longer fit are created as needed. */
export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  let root: unknown = clone(doc);
  for (const op of ops) {
    if (op.path.length === 0) {
      if (op.op === "set") root = clone(op.value);
      else if (op.op === "len" && Array.isArray(root)) root.length = op.value;
      continue;
    }
    if (!root || typeof root !== "object") root = typeof op.path[0] === "number" ? [] : {};
    let parent = root as Record<string | number, unknown>;
    for (let i = 0; i < op.path.length - 1; i += 1) {
      parent = container(parent, op.path[i]!, op.path[i + 1]!);
    }
    const last = op.path[op.path.length - 1]!;
    if (op.op === "set") {
      if (Array.isArray(parent) && typeof last === "number" && last > parent.length) {
        parent.push(clone(op.value));
      } else {
        parent[last] = clone(op.value);
      }
    } else if (op.op === "del") {
      if (Array.isArray(parent) && typeof last === "number") parent.splice(last, 1);
      else delete parent[last];
    } else {
      const target = parent[last];
      if (Array.isArray(target) && target.length > op.value) target.length = op.value;
    }
  }
  return root as T;
}
