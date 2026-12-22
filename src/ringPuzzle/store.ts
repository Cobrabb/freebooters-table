/**
 * One-off SQLite row for The Turning Vault ring puzzle.
 * Not a generic puzzle store.
 */
import type { AppDatabase } from "../db/client.js";
import { nextRevision } from "../db/revision.js";
import {
  RING_DEFAULT_LAYOUT,
  layoutIsPlayable,
  prepareRingLayout,
  ringBestRoute,
  ringGetR,
  ringSafeRoute,
  ringStartKey,
  ringState,
  ringTransition,
  validRingLayout,
  type PreparedRingLayout,
  type RingAction,
  type RingLayout,
  RING_ACTIONS,
  RING_EXIT,
} from "./engine.js";
import { RING_PUZZLE_ONE_OFF } from "./oneOff.js";

void RING_PUZZLE_ONE_OFF;

export type RingHistoryEntry = {
  k: number;
  fire: number;
  freeNorth: boolean;
};

export type RingPuzzleRow = {
  layout: RingLayout;
  k: number;
  fire: number;
  history: RingHistoryEntry[];
  freeNorth: boolean;
  lockedPlayerId: string | null;
  lastAction: string | null;
  lastEntryA: number | null;
  lastFromK: number | null;
  revision: number;
};

export type RingPublicView = {
  revision: number;
  layout: RingLayout;
  k: number;
  traveler: ReturnType<typeof ringState>;
  freeNorth: boolean;
  lockedPlayerId: string | null;
  lastAction: string | null;
  lastEntryA: number | null;
  lastFromK: number | null;
  done: boolean;
  available: Record<RingAction, boolean>;
};

type StoredRow = {
  layout_json: string;
  k: number;
  fire: number;
  history_json: string;
  free_north: number;
  locked_player_id: string | null;
  last_action: string | null;
  last_entry_a: number | null;
  last_from_k: number | null;
  revision: number;
};

function parseHistory(raw: string): RingHistoryEntry[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RingHistoryEntry =>
        !!item &&
        typeof item === "object" &&
        typeof (item as RingHistoryEntry).k === "number" &&
        typeof (item as RingHistoryEntry).fire === "number" &&
        typeof (item as RingHistoryEntry).freeNorth === "boolean",
    );
  } catch {
    return [];
  }
}

function parseLayout(raw: string): RingLayout {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (validRingLayout(parsed)) return { p: parsed.p, t: parsed.t };
  } catch {
    // Fall through to the original vault.
  }
  return {
    p: RING_DEFAULT_LAYOUT.p.map((ring) => ring.slice()),
    t: RING_DEFAULT_LAYOUT.t.slice(),
  };
}

function readRow(db: AppDatabase): StoredRow {
  ensureRingPuzzleRow(db);
  return db
    .prepare(
      `SELECT layout_json, k, fire, history_json, free_north, locked_player_id,
              last_action, last_entry_a, last_from_k, revision
       FROM ring_puzzle WHERE id = 1`,
    )
    .get() as StoredRow;
}

function toPuzzle(row: StoredRow): RingPuzzleRow {
  return {
    layout: parseLayout(row.layout_json),
    k: row.k,
    fire: row.fire,
    history: parseHistory(row.history_json),
    freeNorth: row.free_north !== 0,
    lockedPlayerId: row.locked_player_id,
    lastAction: row.last_action,
    lastEntryA: row.last_entry_a,
    lastFromK: row.last_from_k,
    revision: row.revision,
  };
}

export function ensureRingPuzzleRow(db: AppDatabase): void {
  db.prepare(
    `INSERT OR IGNORE INTO ring_puzzle (
       id, layout_json, k, fire, history_json, free_north, locked_player_id,
       last_action, last_entry_a, last_from_k, revision, updated_at
     ) VALUES (1, ?, ?, 0, '[]', 1, NULL, NULL, NULL, NULL, 1, datetime('now'))`,
  ).run(JSON.stringify(RING_DEFAULT_LAYOUT), ringStartKey());
}

export function getRingPuzzle(db: AppDatabase): RingPuzzleRow {
  return toPuzzle(readRow(db));
}

export function preparedLayout(row: RingPuzzleRow): PreparedRingLayout {
  return prepareRingLayout(row.layout);
}

export function toRingPublicView(row: RingPuzzleRow): RingPublicView {
  const c = preparedLayout(row);
  const traveler = ringState(row.k);
  const done = traveler.r === RING_EXIT;
  const available = {
    in: false,
    out: false,
    cw: false,
    ccw: false,
  };
  if (!done) {
    for (const action of RING_ACTIONS) {
      available[action] = !!ringTransition(c, row.k, action);
    }
  }
  return {
    revision: row.revision,
    layout: row.layout,
    k: row.k,
    traveler,
    freeNorth: row.freeNorth,
    lockedPlayerId: row.lockedPlayerId,
    lastAction: row.lastAction,
    lastEntryA: row.lastEntryA,
    lastFromK: row.lastFromK,
    done,
    available,
  };
}

function writeRow(
  db: AppDatabase,
  next: Omit<RingPuzzleRow, "revision"> & { revision: number },
): RingPuzzleRow {
  db.prepare(
    `UPDATE ring_puzzle SET
       layout_json = ?, k = ?, fire = ?, history_json = ?, free_north = ?,
       locked_player_id = ?, last_action = ?, last_entry_a = ?, last_from_k = ?,
       revision = ?, updated_at = datetime('now')
     WHERE id = 1`,
  ).run(
    JSON.stringify(next.layout),
    next.k,
    next.fire,
    JSON.stringify(next.history),
    next.freeNorth ? 1 : 0,
    next.lockedPlayerId,
    next.lastAction,
    next.lastEntryA,
    next.lastFromK,
    next.revision,
  );
  return getRingPuzzle(db);
}

export type RingMoveResult =
  | { ok: true; puzzle: RingPuzzleRow }
  | { ok: false; error: string };

export function applyRingMove(
  db: AppDatabase,
  playerId: string,
  action: string,
): RingMoveResult {
  const current = getRingPuzzle(db);
  if (current.lockedPlayerId && current.lockedPlayerId !== playerId) {
    return { ok: false, error: "locked" };
  }

  if (action === "free") {
    if (ringGetR(current.k) !== RING_EXIT) {
      return { ok: false, error: "unavailable" };
    }
    if (current.lockedPlayerId !== playerId) {
      return { ok: false, error: "locked" };
    }
    const puzzle = writeRow(db, {
      ...current,
      freeNorth: !current.freeNorth,
      lastAction: "free",
      lastEntryA: current.freeNorth ? 4 : 0,
      lastFromK: current.k,
      revision: nextRevision(current.revision),
    });
    return { ok: true, puzzle };
  }

  if (!RING_ACTIONS.includes(action as RingAction)) {
    return { ok: false, error: "bad_action" };
  }

  if (!current.lockedPlayerId && action !== "in") {
    return { ok: false, error: "first_step_inward" };
  }

  const c = preparedLayout(current);
  const next = ringTransition(c, current.k, action);
  if (!next) return { ok: false, error: "unavailable" };

  const lockedPlayerId = current.lockedPlayerId ?? playerId;
  const puzzle = writeRow(db, {
    layout: current.layout,
    k: next.k,
    fire: current.fire + next.burn,
    history: [
      ...current.history,
      { k: current.k, fire: current.fire, freeNorth: current.freeNorth },
    ],
    freeNorth: true,
    lockedPlayerId,
    lastAction: action,
    lastEntryA: next.entryA,
    lastFromK: current.k,
    revision: nextRevision(current.revision),
  });
  return { ok: true, puzzle };
}

export function resetRingPuzzle(db: AppDatabase): RingPuzzleRow {
  const current = getRingPuzzle(db);
  return writeRow(db, {
    layout: current.layout,
    k: ringStartKey(),
    fire: 0,
    history: [],
    freeNorth: true,
    lockedPlayerId: null,
    lastAction: "reset",
    lastEntryA: null,
    lastFromK: current.k,
    revision: nextRevision(current.revision),
  });
}

export function undoRingPuzzle(db: AppDatabase): RingMoveResult {
  const current = getRingPuzzle(db);
  const prev = current.history[current.history.length - 1];
  if (!prev) return { ok: false, error: "unavailable" };
  const history = current.history.slice(0, -1);
  const puzzle = writeRow(db, {
    layout: current.layout,
    k: prev.k,
    fire: prev.fire,
    history,
    freeNorth: prev.freeNorth,
    lockedPlayerId: history.length === 0 ? null : current.lockedPlayerId,
    lastAction: "undo",
    lastEntryA: null,
    lastFromK: current.k,
    revision: nextRevision(current.revision),
  });
  return { ok: true, puzzle };
}

export function installRingLayout(
  db: AppDatabase,
  layout: RingLayout,
): RingPuzzleRow {
  const current = getRingPuzzle(db);
  return writeRow(db, {
    layout: { p: layout.p.map((ring) => ring.slice()), t: layout.t.slice() },
    k: ringStartKey(),
    fire: 0,
    history: [],
    freeNorth: true,
    lockedPlayerId: null,
    lastAction: "layout",
    lastEntryA: null,
    lastFromK: current.k,
    revision: nextRevision(current.revision),
  });
}

function burnTotal(path: Array<{ burn: number }>): number {
  return path.reduce((a, n) => a + n.burn, 0);
}

function summary(path: Array<{ burn: number }> | null): string {
  return path ? `${path.length} moves · ${burnTotal(path)} fire` : "No route";
}

const ACTION_NAME: Record<string, string> = {
  in: "Inward",
  out: "Outward",
  cw: "Clockwise",
  ccw: "Counterclockwise",
};

export function ringGmSnapshot(db: AppDatabase) {
  const row = getRingPuzzle(db);
  const c = preparedLayout(row);
  const p = ringSafeRoute(c);
  const b = ringSafeRoute(c, ringStartKey(), { bonus: true });
  const noCenter = ringSafeRoute(c, ringStartKey(), { depth: 5 });
  const center = ringSafeRoute(c, ringStartKey(), { center: true });
  let verification =
    "Damage-free from entrance: " +
    (p ? `${p.length} moves` : "not possible") +
    " · Without center: " +
    (noCenter ? `${noCenter.length} moves` : "not possible") +
    " · With ember: " +
    (b ? `${b.length} moves` : "not possible") +
    ".";
  if (
    center &&
    !ringSafeRoute(c, ringStartKey(), { center: true, noChoiceOut: true })
  ) {
    verification +=
      " Shortest safe route to heart: " +
      center.length +
      " moves. All safe routes to the heart require choosing outward when inward is also safe.";
  }
  const remaining = ringBestRoute(c, row.k);
  return {
    fire: row.fire,
    historyLength: row.history.length,
    layout: row.layout,
    verification,
    remaining: "Optimal remaining route (least fire first): " + summary(remaining) + ".",
    hint: remaining
      ? remaining.length
        ? `${ACTION_NAME[remaining[0]!.action] ?? remaining[0]!.action} · ${summary(remaining)}.`
        : "The vault has been shut down."
      : "No route found.",
    routes: {
      remaining,
      initial: ringBestRoute(c, ringStartKey()),
      bonus: ringBestRoute(c, ringStartKey(), true),
    },
  };
}

export function loadVerifiedRingLayout(
  db: AppDatabase,
  raw: unknown,
): RingMoveResult {
  if (!validRingLayout(raw)) {
    return { ok: false, error: "invalid_layout" };
  }
  const cfg = prepareRingLayout(raw);
  if (!layoutIsPlayable(cfg)) {
    return { ok: false, error: "unverified_layout" };
  }
  return { ok: true, puzzle: installRingLayout(db, raw) };
}
