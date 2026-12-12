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
  name: string;
  document: CharacterDocument;
  createdAt: string;
  updatedAt: string;
};

export type CharacterSummary = {
  id: string;
  ownerId: string;
  name: string;
  class: string;
  level: number;
  updatedAt: string;
};

function parseRow(row: {
  id: string;
  owner_id: string;
  name: string;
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
    name: document.character_name || row.name,
    document,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listCharacters(db: AppDatabase): CharacterSummary[] {
  const rows = db
    .prepare(
      `SELECT id, owner_id, name, document_json, created_at, updated_at
       FROM characters ORDER BY updated_at DESC`,
    )
    .all() as Array<{
    id: string;
    owner_id: string;
    name: string;
    document_json: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((row) => {
    const full = parseRow(row);
    return {
      id: full.id,
      ownerId: full.ownerId,
      name: full.name,
      class: full.document.class,
      level: full.document.level,
      updatedAt: full.updatedAt,
    };
  });
}

export function getCharacter(
  db: AppDatabase,
  id: string,
): CharacterRow | null {
  const row = db
    .prepare(
      `SELECT id, owner_id, name, document_json, created_at, updated_at
       FROM characters WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        owner_id: string;
        name: string;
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
): CharacterRow {
  const id = randomUUID();
  const document = emptyDocument(name?.trim() || "Unnamed Freebooter");
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO characters (id, owner_id, name, document_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    ownerId,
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
): { ok: true; character: CharacterRow } | { ok: false; error: string } {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.ownerId !== ownerId) return { ok: false, error: "forbidden" };

  const document = mergeDocument(existing.document, patch);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters
     SET name = ?, document_json = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`,
  ).run(document.character_name, JSON.stringify(document), now, id, ownerId);

  return { ok: true, character: getCharacter(db, id)! };
}
