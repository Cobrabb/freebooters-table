import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  emptyDocument,
  mergeDocument,
  type CharacterDocument,
} from "./document.js";

export type CharacterRow = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  archived: boolean;
  document: CharacterDocument;
  createdAt: string;
  updatedAt: string;
};

export type CharacterSummary = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  class: string;
  level: number;
  archived: boolean;
  updatedAt: string;
};

function parseRow(row: {
  id: string;
  owner_id: string;
  owner_name?: string | null;
  name: string;
  archived?: number | null;
  document_json: string;
  created_at: string;
  updated_at: string;
}): CharacterRow {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.document_json) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const document = mergeDocument(emptyDocument(row.name), parsed);
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: (row.owner_name || "Player").trim() || "Player",
    name: document.character_name || row.name,
    archived: Number(row.archived) === 1,
    document,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSummary(full: CharacterRow): CharacterSummary {
  return {
    id: full.id,
    ownerId: full.ownerId,
    ownerName: full.ownerName,
    name: full.name,
    class: full.document.class,
    level: full.document.level,
    archived: full.archived,
    updatedAt: full.updatedAt,
  };
}

export function listCharacters(db: AppDatabase): CharacterSummary[] {
  const rows = db
    .prepare(
      `SELECT id, owner_id, owner_name, name, archived, document_json, created_at, updated_at
       FROM characters ORDER BY updated_at DESC`,
    )
    .all() as Array<{
    id: string;
    owner_id: string;
    owner_name: string | null;
    name: string;
    archived: number | null;
    document_json: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((row) => toSummary(parseRow(row)));
}

export function getCharacter(
  db: AppDatabase,
  id: string,
): CharacterRow | null {
  const row = db
    .prepare(
      `SELECT id, owner_id, owner_name, name, archived, document_json, created_at, updated_at
       FROM characters WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        owner_id: string;
        owner_name: string | null;
        name: string;
        archived: number | null;
        document_json: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? parseRow(row) : null;
}

export function createCharacter(
  db: AppDatabase,
  ownerId: string,
  name?: string,
  ownerName = "Player",
): CharacterRow {
  const id = randomUUID();
  const document = emptyDocument(name?.trim() || "Unnamed Freebooter");
  const now = new Date().toISOString();
  const label = ownerName.trim().slice(0, 32) || "Player";
  db.prepare(
    `INSERT INTO characters (id, owner_id, owner_name, name, archived, document_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
  ).run(
    id,
    ownerId,
    label,
    document.character_name,
    JSON.stringify(document),
    now,
    now,
  );
  return getCharacter(db, id)!;
}

export function updateCharacter(
  db: AppDatabase,
  id: string,
  ownerId: string,
  patch: Record<string, unknown>,
  opts: { asJudge?: boolean } = {},
): { ok: true; character: CharacterRow } | { ok: false; error: string } {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }

  const document = mergeDocument(existing.document, patch);
  const now = new Date().toISOString();
  if (opts.asJudge) {
    db.prepare(
      `UPDATE characters
       SET name = ?, document_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(document.character_name, JSON.stringify(document), now, id);
  } else {
    db.prepare(
      `UPDATE characters
       SET name = ?, document_json = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).run(document.character_name, JSON.stringify(document), now, id, ownerId);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

export function setCharacterArchived(
  db: AppDatabase,
  id: string,
  ownerId: string,
  archived: boolean,
  opts: { asJudge?: boolean } = {},
): { ok: true; character: CharacterRow } | { ok: false; error: string } {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }

  const now = new Date().toISOString();
  if (opts.asJudge) {
    db.prepare(
      `UPDATE characters SET archived = ?, updated_at = ? WHERE id = ?`,
    ).run(archived ? 1 : 0, now, id);
  } else {
    db.prepare(
      `UPDATE characters SET archived = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
    ).run(archived ? 1 : 0, now, id, ownerId);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

/** Permanently remove a character sheet (judge power). */
export function deleteCharacter(
  db: AppDatabase,
  id: string,
): { ok: true; id: string } | { ok: false; error: string } {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  db.prepare(`DELETE FROM characters WHERE id = ?`).run(id);
  return { ok: true, id };
}

/** Refresh stored owner display name for all of a player's characters. */
export function touchOwnerName(
  db: AppDatabase,
  ownerId: string,
  ownerName: string,
): void {
  const label = ownerName.trim().slice(0, 32) || "Player";
  db.prepare(`UPDATE characters SET owner_name = ? WHERE owner_id = ?`).run(
    label,
    ownerId,
  );
}
