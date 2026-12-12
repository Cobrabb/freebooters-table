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
  dead: boolean;
  inheritanceClaimed: boolean;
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
  dead: boolean;
  inheritanceClaimed: boolean;
  stash: number;
  updatedAt: string;
};

export type InheritanceOffer = {
  characterId: string;
  name: string;
  stash: number;
};

type CharacterDbRow = {
  id: string;
  owner_id: string;
  owner_name?: string | null;
  name: string;
  archived?: number | null;
  dead?: number | null;
  inheritance_claimed?: number | null;
  document_json: string;
  created_at: string;
  updated_at: string;
};

function parseRow(row: CharacterDbRow): CharacterRow {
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
    dead: Number(row.dead) === 1,
    inheritanceClaimed: Number(row.inheritance_claimed) === 1,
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
    dead: full.dead,
    inheritanceClaimed: full.inheritanceClaimed,
    stash: Math.max(
      0,
      Math.min(100, Math.floor(Number(full.document.silver_in_stash) || 0)),
    ),
    updatedAt: full.updatedAt,
  };
}

const CHARACTER_SELECT = `SELECT id, owner_id, owner_name, name, archived, dead, inheritance_claimed, document_json, created_at, updated_at
       FROM characters`;

export function listCharacters(db: AppDatabase): CharacterSummary[] {
  const rows = db
    .prepare(`${CHARACTER_SELECT} ORDER BY updated_at DESC`)
    .all() as CharacterDbRow[];

  return rows.map((row) => toSummary(parseRow(row)));
}

export function getCharacter(
  db: AppDatabase,
  id: string,
): CharacterRow | null {
  const row = db
    .prepare(`${CHARACTER_SELECT} WHERE id = ?`)
    .get(id) as CharacterDbRow | undefined;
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
    `INSERT INTO characters (id, owner_id, owner_name, name, archived, dead, inheritance_claimed, document_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`,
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
  // Only judges may restore (unarchive) a sheet.
  if (!archived && !opts.asJudge) {
    return { ok: false, error: "judge_required" };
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

/** Mark a character dead and archive them. Stash 0 auto-claims inheritance. */
export function markCharacterDead(
  db: AppDatabase,
  id: string,
  ownerId: string,
  opts: { asJudge?: boolean } = {},
): { ok: true; character: CharacterRow } | { ok: false; error: string } {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }

  const stash = Math.max(
    0,
    Math.min(100, Math.floor(Number(existing.document.silver_in_stash) || 0)),
  );
  const claimed = stash <= 0 ? 1 : existing.inheritanceClaimed ? 1 : 0;
  const now = new Date().toISOString();
  if (opts.asJudge) {
    db.prepare(
      `UPDATE characters
       SET archived = 1, dead = 1, inheritance_claimed = ?, updated_at = ?
       WHERE id = ?`,
    ).run(claimed, now, id);
  } else {
    db.prepare(
      `UPDATE characters
       SET archived = 1, dead = 1, inheritance_claimed = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).run(claimed, now, id, ownerId);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

/** Latest unclaimed dead character with stash ≥ 1 for chargen inheritance. */
export function findInheritanceOffer(
  db: AppDatabase,
  ownerId: string,
): InheritanceOffer | null {
  const rows = db
    .prepare(
      `${CHARACTER_SELECT}
       WHERE owner_id = ? AND dead = 1 AND inheritance_claimed = 0
       ORDER BY updated_at DESC`,
    )
    .all(ownerId) as CharacterDbRow[];

  for (const row of rows) {
    const full = parseRow(row);
    const stash = Math.max(
      0,
      Math.min(100, Math.floor(Number(full.document.silver_in_stash) || 0)),
    );
    if (stash >= 1) {
      return {
        characterId: full.id,
        name: full.name,
        stash,
      };
    }
  }
  return null;
}

export function claimInheritance(
  db: AppDatabase,
  characterId: string,
  ownerId: string,
): { ok: true } | { ok: false; error: string } {
  const existing = getCharacter(db, characterId);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.ownerId !== ownerId) return { ok: false, error: "forbidden" };
  if (!existing.dead) return { ok: false, error: "not_dead" };
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters SET inheritance_claimed = 1, updated_at = ? WHERE id = ? AND owner_id = ?`,
  ).run(now, characterId, ownerId);
  return { ok: true };
}

/** Judge: move every sheet from a disconnected seat to a connected player. */
export function transferSeatOwnership(
  db: AppDatabase,
  fromOwnerId: string,
  toOwnerId: string,
  toOwnerName?: string,
  opts: { forbidFromOwnerId?: string } = {},
): { ok: true; moved: number } | { ok: false; error: string } {
  if (!fromOwnerId || !toOwnerId) return { ok: false, error: "bad_owner" };
  if (fromOwnerId === toOwnerId) return { ok: false, error: "same_owner" };
  if (opts.forbidFromOwnerId && fromOwnerId === opts.forbidFromOwnerId) {
    return { ok: false, error: "cannot_transfer_own_seat" };
  }
  const label =
    (toOwnerName || "").trim().slice(0, 32) ||
    (
      db
        .prepare(
          `SELECT owner_name FROM characters WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 1`,
        )
        .get(toOwnerId) as { owner_name?: string } | undefined
    )?.owner_name ||
    "Player";
  const result = db
    .prepare(
      `UPDATE characters SET owner_id = ?, owner_name = ?, updated_at = ? WHERE owner_id = ?`,
    )
    .run(toOwnerId, label.trim().slice(0, 32) || "Player", new Date().toISOString(), fromOwnerId);
  return { ok: true, moved: result.changes };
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
