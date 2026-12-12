import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  emptyChargenState,
  type ChargenState,
} from "./engine.js";

export type ChargenRow = {
  id: string;
  ownerId: string;
  state: ChargenState;
  characterId: string | null;
  createdAt: string;
  updatedAt: string;
};

export function ensureChargenSchema(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chargen_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      state_json TEXT NOT NULL,
      character_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chargen_sessions_owner_idx
      ON chargen_sessions (owner_id);
  `);
}

function parse(row: {
  id: string;
  owner_id: string;
  state_json: string;
  character_id: string | null;
  created_at: string;
  updated_at: string;
}): ChargenRow {
  let state: ChargenState = emptyChargenState();
  try {
    state = JSON.parse(row.state_json) as ChargenState;
  } catch {
    state = emptyChargenState();
  }
  return {
    id: row.id,
    ownerId: row.owner_id,
    state,
    characterId: row.character_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createChargenSession(
  db: AppDatabase,
  ownerId: string,
  initialState?: ChargenState,
): ChargenRow {
  ensureChargenSchema(db);
  const id = randomUUID();
  const now = new Date().toISOString();
  const state = initialState ?? emptyChargenState();
  db.prepare(
    `INSERT INTO chargen_sessions (id, owner_id, state_json, character_id, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?)`,
  ).run(id, ownerId, JSON.stringify(state), now, now);
  return getChargenSession(db, id)!;
}

export function getChargenSession(
  db: AppDatabase,
  id: string,
): ChargenRow | null {
  ensureChargenSchema(db);
  const row = db
    .prepare(
      `SELECT id, owner_id, state_json, character_id, created_at, updated_at
       FROM chargen_sessions WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        owner_id: string;
        state_json: string;
        character_id: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? parse(row) : null;
}

export function saveChargenSession(
  db: AppDatabase,
  id: string,
  ownerId: string,
  state: ChargenState,
  characterId?: string | null,
): ChargenRow | null {
  ensureChargenSchema(db);
  const existing = getChargenSession(db, id);
  if (!existing || existing.ownerId !== ownerId) return null;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE chargen_sessions
     SET state_json = ?, updated_at = ?, character_id = COALESCE(?, character_id)
     WHERE id = ? AND owner_id = ?`,
  ).run(
    JSON.stringify(state),
    now,
    characterId === undefined ? null : characterId,
    id,
    ownerId,
  );
  return getChargenSession(db, id);
}

/** Abandon an in-progress session. Refuses if a sheet was already committed. */
export function deleteChargenSession(
  db: AppDatabase,
  id: string,
  ownerId: string,
): { ok: true } | { ok: false; error: "not_found" | "already_committed" } {
  ensureChargenSchema(db);
  const existing = getChargenSession(db, id);
  if (!existing || existing.ownerId !== ownerId) {
    return { ok: false, error: "not_found" };
  }
  if (existing.characterId) {
    return { ok: false, error: "already_committed" };
  }
  db.prepare(
    `DELETE FROM chargen_sessions WHERE id = ? AND owner_id = ? AND character_id IS NULL`,
  ).run(id, ownerId);
  return { ok: true };
}
