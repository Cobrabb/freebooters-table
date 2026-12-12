/**
 * Shared optimistic-locking helpers for model writes.
 * Callers store a monotonic revision on the row; clients send expectedRevision
 * with PATCH/write. Stale bases fail with conflict (HTTP 409).
 */

export const REVISION_CONFLICT = "conflict" as const;

export type RevisionConflict = {
  ok: false;
  error: typeof REVISION_CONFLICT;
  revision: number;
};

/** Parse a client-supplied expected revision; undefined if absent/invalid. */
export function parseExpectedRevision(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

/**
 * Require expected === current. Missing expected is also a conflict when
 * `require` is true (character document writes).
 */
export function assertExpectedRevision(
  current: number,
  expected: number | undefined,
  opts: { require?: boolean } = {},
): { ok: true } | RevisionConflict {
  const require = opts.require !== false;
  if (expected === undefined) {
    if (require) {
      return { ok: false, error: REVISION_CONFLICT, revision: current };
    }
    return { ok: true };
  }
  if (expected !== current) {
    return { ok: false, error: REVISION_CONFLICT, revision: current };
  }
  return { ok: true };
}

export function nextRevision(current: number): number {
  return Math.max(0, Math.floor(Number(current) || 0)) + 1;
}
