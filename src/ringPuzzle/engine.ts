/**
 * One-off ring puzzle engine for The Turning Vault.
 * Not a generic puzzle framework; a later puzzle should be written from scratch.
 */

export const RING_COUNT = 5;
export const RING_CENTER = 6;
export const RING_EXIT = 7;
export const RING_BONUS = 1 << 21;
export const RING_ROT_MASK = 32767;
export const RING_ACTIONS = ["in", "out", "cw", "ccw"] as const;
export type RingAction = (typeof RING_ACTIONS)[number];

export type RingLayout = {
  p: number[][];
  t: number[];
};

export type PreparedRingLayout = RingLayout & {
  masks: number[][];
};

export type RingTransition = {
  k: number;
  burn: number;
  entryA: number;
};

export type RingTraveler = {
  r: number;
  a: number;
  rot: number[];
  bonus: boolean;
};

export const RING_DEFAULT_LAYOUT: RingLayout = {
  p: [[4], [0, 2, 5, 7], [0, 2, 3, 6], [3, 5, 6, 7], [5]],
  t: [-2, -2, -1, 2, 3],
};

const N = RING_COUNT;
const CENTER = RING_CENTER;
const EXIT = RING_EXIT;
const BONUS = RING_BONUS;
const ROT_MASK = RING_ROT_MASK;
const ACTIONS = RING_ACTIONS;
const MOVE_BASE = 1 << 23;

export function ringMod(n: number): number {
  return (n + 8) % 8;
}

export function ringStartKey(): number {
  return 4 << 15;
}

export function ringGetR(k: number): number {
  return (k >> 18) & 7;
}

export function ringGetA(k: number): number {
  return (k >> 15) & 7;
}

export function ringGetRot(k: number, i: number): number {
  return (k >> (3 * i)) & 7;
}

export function ringState(k: number): RingTraveler {
  return {
    r: ringGetR(k),
    a: ringGetA(k),
    rot: Array.from({ length: N }, (_, i) => ringGetRot(k, i)),
    bonus: !!(k & BONUS),
  };
}

export function prepareRingLayout(c: RingLayout): PreparedRingLayout {
  const masks = c.p.map((p) => p.reduce((m, a) => m | (1 << a), 0));
  return {
    ...c,
    masks: masks.map((m) =>
      Array.from({ length: 8 }, (_, n) => ((m << n) | (m >> (8 - n))) & 255),
    ),
  };
}

export function ringSafe(
  c: PreparedRingLayout,
  k: number,
  r: number,
  a: number,
): boolean {
  return !!(c.masks[r - 1]![ringGetRot(k, r - 1)]! & (1 << a));
}

export function ringTransition(
  c: PreparedRingLayout,
  k: number,
  action: string,
  trackBonus = true,
): RingTransition | null {
  let r = ringGetR(k);
  let a = ringGetA(k);
  let rot = k & ROT_MASK;
  let bonus = trackBonus ? k & BONUS : 0;
  let burn = 0;
  let entryA = a;
  if (r === EXIT) return null;
  if (action === "cw" || action === "ccw") {
    if (r < 1 || r > N) return null;
    const sign = action === "cw" ? 1 : -1;
    let n = 0;
    do {
      a = ringMod(a + sign);
      n++;
    } while (
      n < 8 &&
      !ringSafe(c, k, r, a) &&
      !(r === 1 && (a === 0 || a === 4))
    );
    if (n === 8) return null;
    burn = n;
  } else if (action === "in" || action === "out") {
    const wasCenter = r === CENTER;
    r += action === "in" ? 1 : -1;
    if (r < 0 || r > CENTER) return null;
    if (r === 0) {
      if (a === 0) r = EXIT;
      else if (a !== 4) return null;
    } else if (r === CENTER) {
      if (trackBonus) bonus = BONUS;
    } else {
      if (wasCenter && r === N && c.p[N - 1]!.length === 1) {
        a = ringMod(c.p[N - 1]![0]! + ringGetRot(k, N - 1));
      }
      entryA = a;
      burn = ringSafe(c, k, r, a) ? 0 : 1;
      const sh = 3 * (r - 1);
      const t = c.t[r - 1]!;
      rot = (rot & ~(7 << sh)) | (ringMod(ringGetRot(k, r - 1) + t) << sh);
      a = ringMod(a + t);
    }
  } else {
    return null;
  }
  return { k: rot | (a << 15) | (r << 18) | bonus, burn, entryA };
}

type RouteOpts = {
  bonus?: boolean;
  center?: boolean;
  noChoiceOut?: boolean;
  depth?: number;
};

type PrevNode = { from: number; action: string; burn: number } | null;

function reconstruct(
  prev: Map<number, PrevNode>,
  k: number,
): Array<{ k: number; action: string; burn: number }> {
  const path: Array<{ k: number; action: string; burn: number }> = [];
  while (prev.get(k)) {
    const n = prev.get(k)!;
    path.push({ k, action: n.action, burn: n.burn });
    k = n.from;
  }
  return path.reverse();
}

export function ringSafeRoute(
  c: PreparedRingLayout,
  from = ringStartKey(),
  opts: RouteOpts = {},
): Array<{ k: number; action: string; burn: number }> | null {
  const track = !!opts.bonus;
  const initial = track ? from : from & ~BONUS;
  const q = [initial];
  const prev = new Map<number, PrevNode>([[initial, null]]);
  for (let i = 0; i < q.length; i++) {
    const k = q[i]!;
    const r = ringGetR(k);
    if (opts.center ? r === CENTER : r === EXIT && (!track || k & BONUS)) {
      return reconstruct(prev, k);
    }
    for (const action of ["in", "out"] as const) {
      if (opts.noChoiceOut && action === "out") {
        const inward = ringTransition(c, k, "in", track);
        if (inward && !inward.burn) continue;
      }
      const n = ringTransition(c, k, action, track);
      if (
        !n ||
        n.burn ||
        prev.has(n.k) ||
        (ringGetR(n.k) !== EXIT && ringGetR(n.k) > (opts.depth ?? CENTER))
      ) {
        continue;
      }
      prev.set(n.k, { from: k, action, burn: 0 });
      q.push(n.k);
    }
  }
  return null;
}

function candidate(count: number): PreparedRingLayout {
  const p = Array.from({ length: N }, (_, i) => {
    const a = i === 0 ? [4] : [];
    while (a.length < (i === 0 || i === N - 1 ? 1 : count)) {
      const v = (Math.random() * 8) | 0;
      if (!a.includes(v)) a.push(v);
    }
    return a.sort((x, y) => x - y);
  });
  const turns = [-3, -2, -1, 1, 2, 3];
  return prepareRingLayout({
    p,
    t: Array.from({ length: N }, () => turns[(Math.random() * 6) | 0]!),
  });
}

function evaluate(
  c: PreparedRingLayout,
  min: number,
  max: number,
  depth: number,
): Array<{ k: number; action: string; burn: number }> | null {
  const path = ringSafeRoute(c, ringStartKey(), { depth: N });
  if (!path || path.length < min || path.length > max) return null;
  const any = ringSafeRoute(c);
  if (!any || any.length !== path.length) return null;
  if (depth > 1 && ringSafeRoute(c, ringStartKey(), { depth: depth - 1 })) {
    return null;
  }
  return path;
}

function centerChallenge(
  c: PreparedRingLayout,
  p: Array<{ k: number; action: string; burn: number }>,
): boolean {
  const center = ringSafeRoute(c, ringStartKey(), { center: true });
  if (!center || ringSafeRoute(c, ringStartKey(), { center: true, noChoiceOut: true })) {
    return false;
  }
  const bonus = ringSafeRoute(c, ringStartKey(), { bonus: true });
  if (
    !bonus ||
    bonus.length <= p.length ||
    bonus.filter((n) => ringGetR(n.k) === CENTER).length !== 1
  ) {
    return false;
  }
  return true;
}

function mutateCandidate(
  base: RingLayout,
  count: number,
): PreparedRingLayout {
  const q: RingLayout = { p: base.p.map((p) => p.slice()), t: base.t.slice() };
  if (Math.random() < 0.5) {
    q.p = q.p.map((p) => p.map((a) => ringMod(-a)));
    q.t = q.t.map((t) => -t);
  }
  for (let i = 1; i < N - 1; i++) {
    while (q.p[i]!.length > count) {
      q.p[i]!.splice((Math.random() * q.p[i]!.length) | 0, 1);
    }
    while (q.p[i]!.length < count) {
      const v = (Math.random() * 8) | 0;
      if (!q.p[i]!.includes(v)) q.p[i]!.push(v);
    }
  }
  const changes = 1 + ((Math.random() * 4) | 0);
  const turns = [-3, -2, -1, 1, 2, 3];
  for (let j = 0; j < changes; j++) {
    if (Math.random() < 0.25) {
      q.t[(Math.random() * N) | 0] = turns[(Math.random() * 6) | 0]!;
    } else {
      const i = 1 + ((Math.random() * (N - 1)) | 0);
      const p = q.p[i]!;
      const idx = (Math.random() * p.length) | 0;
      const available = Array.from({ length: 8 }, (_, a) => a).filter(
        (a) => !p.includes(a),
      );
      if (available.length) {
        p[idx] = available[(Math.random() * available.length) | 0]!;
      }
    }
  }
  q.p.forEach((p) => p.sort((a, b) => a - b));
  return prepareRingLayout(q);
}

export function ringLayoutSignature(c: RingLayout): string {
  return JSON.stringify({ p: c.p, t: c.t });
}

class Heap {
  a: Array<[number, number]> = [];
  push(k: number, d: number): void {
    const a = this.a;
    let i = a.length;
    a.push([k, d]);
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p]![1] <= d) break;
      a[i] = a[p]!;
      i = p;
    }
    a[i] = [k, d];
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      let i = 0;
      while (2 * i + 1 < a.length) {
        let j = 2 * i + 1;
        if (j + 1 < a.length && a[j + 1]![1] < a[j]![1]) j++;
        if (a[j]![1] >= last[1]) break;
        a[i] = a[j]!;
        i = j;
      }
      a[i] = last;
    }
    return top;
  }
}

export function ringBestRoute(
  c: PreparedRingLayout,
  from = ringStartKey(),
  bonus = false,
): Array<{ k: number; action: string; burn: number }> | null {
  const safePath = ringSafeRoute(c, from, { bonus });
  if (safePath) return safePath;
  const initial = bonus ? from : from & ~BONUS;
  const dist = new Map<number, number>([[initial, 0]]);
  const prev = new Map<number, PrevNode>([[initial, null]]);
  const heap = new Heap();
  heap.push(initial, 0);
  while (heap.a.length) {
    const [k, d] = heap.pop();
    if (d !== dist.get(k)) continue;
    if (ringGetR(k) === EXIT && (!bonus || k & BONUS)) {
      return reconstruct(prev, k);
    }
    for (const action of ACTIONS) {
      const n = ringTransition(c, k, action, bonus);
      if (!n) continue;
      const nd = d + n.burn * MOVE_BASE + 1;
      if (nd >= (dist.get(n.k) ?? Infinity)) continue;
      dist.set(n.k, nd);
      prev.set(n.k, { from: k, action, burn: n.burn });
      heap.push(n.k, nd);
    }
  }
  return null;
}

export function validRingLayout(q: unknown): q is RingLayout {
  if (!q || typeof q !== "object") return false;
  const layout = q as RingLayout;
  return (
    Array.isArray(layout.p) &&
    layout.p.length === N &&
    layout.p.every(
      (p) =>
        Array.isArray(p) &&
        p.length >= 1 &&
        p.length <= 8 &&
        new Set(p).size === p.length &&
        p.every((v) => Number.isInteger(v) && v >= 0 && v < 8),
    ) &&
    layout.p[0]!.length === 1 &&
    layout.p[0]![0] === 4 &&
    layout.p[N - 1]!.length === 1 &&
    layout.p.slice(1, N - 1).every((p) => p.length >= 2) &&
    Array.isArray(layout.t) &&
    layout.t.length === N &&
    layout.t.every((t) => Number.isInteger(t) && t !== 0 && Math.abs(t) <= 3)
  );
}

export function layoutIsPlayable(c: PreparedRingLayout): boolean {
  const p = ringSafeRoute(c, ringStartKey(), { depth: N });
  if (!p || !centerChallenge(c, p)) return false;
  const any = ringSafeRoute(c);
  return !!any && any.length === p.length;
}

export async function generateRingLayout(opts: {
  min: number;
  max: number;
  count: number;
  depth: number;
  current: RingLayout;
}): Promise<{ layout: PreparedRingLayout; moves: number } | null> {
  const { min, max, count, depth, current } = opts;
  const preparedCurrent = prepareRingLayout(current);
  let found: { q: PreparedRingLayout; p: Array<{ k: number; action: string; burn: number }> } | null =
    null;
  let attempts = 0;
  const limit = 250000;
  const deadline = Date.now() + 8500;
  while (attempts < limit && Date.now() < deadline && !found) {
    for (
      let j = 0;
      j < 1000 && attempts < limit && Date.now() < deadline;
      j++, attempts++
    ) {
      const q =
        Math.random() < 0.8
          ? mutateCandidate(Math.random() < 0.5 ? RING_DEFAULT_LAYOUT : current, count)
          : candidate(count);
      if (ringLayoutSignature(q) === ringLayoutSignature(preparedCurrent)) continue;
      const p = evaluate(q, min, max, depth);
      if (!p || !centerChallenge(q, p)) continue;
      found = { q, p };
      break;
    }
    if (!found) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (!found) return null;
  return { layout: found.q, moves: found.p.length };
}

export function ringAvailableActions(
  c: PreparedRingLayout,
  k: number,
): Record<RingAction, RingTransition | null> {
  return {
    in: ringTransition(c, k, "in"),
    out: ringTransition(c, k, "out"),
    cw: ringTransition(c, k, "cw"),
    ccw: ringTransition(c, k, "ccw"),
  };
}
