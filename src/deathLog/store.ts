import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import { getCharacter, type CharacterRow } from "../characters/store.js";

export const DEATH_TEXT_MAX = 200;

export type DeathLogEntry = {
  id: string;
  characterId: string;
  characterName: string;
  ownerId: string | null;
  ownerName: string;
  className: string;
  level: number | null;
  location: string;
  cause: string;
  diedAt: string;
  updatedAt: string;
};

type DeathLogDbRow = {
  id: string;
  character_id: string;
  character_name: string;
  owner_id: string | null;
  owner_name: string;
  class: string;
  level: number | null;
  location: string;
  cause: string;
  died_at: string;
  updated_at: string;
};

const DEATH_LOG_SELECT = `SELECT id, character_id, character_name, owner_id, owner_name, class, level, location, cause, died_at, updated_at
  FROM death_log`;

function parseRow(row: DeathLogDbRow): DeathLogEntry {
  return {
    id: row.id,
    characterId: row.character_id,
    characterName: row.character_name,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    className: row.class,
    level: row.level == null ? null : Number(row.level),
    location: row.location,
    cause: row.cause,
    diedAt: row.died_at,
    updatedAt: row.updated_at,
  };
}

/** Trim + clamp free text; non-strings become "". */
export function cleanDeathText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, DEATH_TEXT_MAX);
}

export function listDeathLog(db: AppDatabase): DeathLogEntry[] {
  const rows = db
    .prepare(`${DEATH_LOG_SELECT} ORDER BY died_at DESC, rowid DESC`)
    .all() as DeathLogDbRow[];
  return rows.map(parseRow);
}

export function getDeathLogEntry(
  db: AppDatabase,
  id: string,
): DeathLogEntry | null {
  const row = db.prepare(`${DEATH_LOG_SELECT} WHERE id = ?`).get(id) as
    | DeathLogDbRow
    | undefined;
  return row ? parseRow(row) : null;
}

/** Snapshot the sheet at the moment of death so renames/deletes keep the log intact. */
export function recordDeath(
  db: AppDatabase,
  character: CharacterRow,
  details: { location?: unknown; cause?: unknown } = {},
): DeathLogEntry {
  const id = randomUUID();
  const doc = character.document as { class?: unknown; level?: unknown };
  const level = Math.floor(Number(doc.level));
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO death_log (id, character_id, character_name, owner_id, owner_name, class, level, location, cause, died_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    character.id,
    character.name || "Unnamed Freebooter",
    character.ownerId,
    character.ownerName || "Player",
    typeof doc.class === "string" ? doc.class : "",
    Number.isFinite(level) && level > 0 ? level : null,
    cleanDeathText(details.location),
    cleanDeathText(details.cause),
    now,
    now,
  );
  return getDeathLogEntry(db, id)!;
}

/** Judge restore undoes a death: drop that character's newest entry. */
export function removeLatestDeath(db: AppDatabase, characterId: string): void {
  db.prepare(
    `DELETE FROM death_log WHERE id = (
       SELECT id FROM death_log WHERE character_id = ?
       ORDER BY died_at DESC, rowid DESC LIMIT 1
     )`,
  ).run(characterId);
}

/**
 * Keep "dead sheet ⇔ log entry" after writes that flip `dead` outside the
 * Dead/Restore routes (history revert / undelete). Returns whether it changed.
 */
export function syncDeathLog(db: AppDatabase, characterId: string): boolean {
  const character = getCharacter(db, characterId);
  if (!character) return false;
  const logged = !!db
    .prepare(`SELECT 1 FROM death_log WHERE character_id = ? LIMIT 1`)
    .get(characterId);
  if (character.dead && !logged) {
    recordDeath(db, character);
    return true;
  }
  if (!character.dead && logged) {
    removeLatestDeath(db, characterId);
    return true;
  }
  return false;
}

export function updateDeathLogEntry(
  db: AppDatabase,
  id: string,
  patch: { location?: unknown; cause?: unknown },
): DeathLogEntry | null {
  const existing = getDeathLogEntry(db, id);
  if (!existing) return null;
  const location =
    patch.location === undefined
      ? existing.location
      : cleanDeathText(patch.location);
  const cause =
    patch.cause === undefined ? existing.cause : cleanDeathText(patch.cause);
  db.prepare(
    `UPDATE death_log SET location = ?, cause = ?, updated_at = ? WHERE id = ?`,
  ).run(location, cause, new Date().toISOString(), id);
  return getDeathLogEntry(db, id);
}
