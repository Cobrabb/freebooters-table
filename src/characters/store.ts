import { recordDeath, removeLatestDeath } from "../deathLog/store.js";
import { newEquipment, signedArmorTags } from "../gear/armor.js";
import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  assertExpectedRevision,
  nextRevision,
  REVISION_CONFLICT,
} from "../db/revision.js";
import {
  emptyDocument,
  mergeDocument,
  type CharacterDocument,
} from "./document.js";
import { recordChange, tracked, trackedCreate, type Args } from "../history/log.js";
import { loadEntity } from "../history/entities.js";

export type CharacterRow = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  archived: boolean;
  dead: boolean;
  inheritanceClaimed: boolean;
  offerable: boolean;
  document: CharacterDocument;
  revision: number;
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
  offerable: boolean;
  stash: number;
  revision: number;
  updatedAt: string;
};

export type InheritanceOffer = {
  characterId: string;
  name: string;
  stash: number;
};

export type CharacterWriteOpts = {
  /** Server-generated inventory from a shop or character creation only. */
  serverCreatedGear?: boolean;
  asJudge?: boolean;
  /** Client-held revision; stale or missing → conflict. */
  expectedRevision?: number;
  /** When false, missing expectedRevision is allowed (rare admin paths). */
  requireRevision?: boolean;
};

export type CharacterWriteResult =
  | { ok: true; character: CharacterRow }
  | { ok: false; error: string; revision?: number; character?: CharacterRow };

type CharacterDbRow = {
  id: string;
  owner_id: string;
  owner_name?: string | null;
  name: string;
  archived?: number | null;
  dead?: number | null;
  inheritance_claimed?: number | null;
  offerable?: number | null;
  document_json: string;
  revision?: number | null;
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
  // Identify pre-property rows in the revision returned to the editor.
  document.gear.forEach((item, i) => { item.gearId ??= "legacy-" + i; });
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: (row.owner_name || "Player").trim() || "Player",
    name: document.character_name || row.name,
    archived: Number(row.archived) === 1,
    dead: Number(row.dead) === 1,
    inheritanceClaimed: Number(row.inheritance_claimed) === 1,
    offerable: Number(row.offerable) === 1,
    document,
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSummary(full: CharacterRow): CharacterSummary {
  // Dead freebooters always count as archived in roster payloads.
  const archived = full.archived || full.dead;
  return {
    id: full.id,
    ownerId: full.ownerId,
    ownerName: full.ownerName,
    name: full.name,
    class: full.document.class,
    level: full.document.level,
    archived,
    dead: full.dead,
    inheritanceClaimed: full.inheritanceClaimed,
    offerable: full.offerable,
    stash: Math.max(
      0,
      Math.min(100, Math.floor(Number(full.document.silver_in_stash) || 0)),
    ),
    revision: full.revision,
    updatedAt: full.updatedAt,
  };
}

function conflictResult(existing: CharacterRow): CharacterWriteResult {
  return {
    ok: false,
    error: REVISION_CONFLICT,
    revision: existing.revision,
    character: existing,
  };
}

function gateWrite(
  existing: CharacterRow,
  ownerId: string,
  opts: CharacterWriteOpts,
): CharacterWriteResult | null {
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision !== false },
  );
  if (!check.ok) return conflictResult(existing);
  return null;
}

const CHARACTER_SELECT = `SELECT id, owner_id, owner_name, name, archived, dead, inheritance_claimed, offerable, document_json, revision, created_at, updated_at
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

function createCharacterUntracked(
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
    `INSERT INTO characters (id, owner_id, owner_name, name, archived, dead, inheritance_claimed, offerable, document_json, revision, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?, 1, ?, ?)`,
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

// Gear rows can be deleted or reordered. Bind Judge settings to the saved
// item ID, never to an array index or a player-editable name.
function authorizeGear(base: CharacterDocument, gear: unknown[], opts: CharacterWriteOpts) {
  const saved = new Map(base.gear.map(item => [item.gearId, item]));
  return gear.slice(0, 40).map(item => {
    if (!item || typeof item !== "object") return item;
    const { gearId: id, equipment, ...fields } = item as Record<string, unknown>;
    const gearId = typeof id === "string" ? id : "";
    const previous = saved.get(gearId);
    saved.delete(gearId);
    if (!previous) {
      if (typeof fields.tags === "string") fields.tags = signedArmorTags(fields.tags);
      const settings = opts.asJudge || opts.serverCreatedGear ? equipment : undefined;
      return { ...fields, gearId: randomUUID(), equipment: newEquipment(settings) };
    }
    if (!opts.asJudge) return { ...fields, gearId, equipment: previous.equipment };
    // A previously untracked item needs a permanent ID when its settings are saved.
    const permanentId = gearId.startsWith("legacy-") && equipment ? randomUUID() : gearId;
    return { ...fields, gearId: permanentId, equipment: equipment == null && !previous.equipment ? undefined : newEquipment(equipment) };
  });
}

function updateCharacterUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  patch: Record<string, unknown>,
  opts: CharacterWriteOpts = {},
): CharacterWriteResult {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  const gated = gateWrite(existing, ownerId, opts);
  if (gated) return gated;

  if (Array.isArray(patch.gear)) {
    patch = { ...patch, gear: authorizeGear(existing.document, patch.gear, opts) };
  }
  const document = mergeDocument(existing.document, patch);
  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  let changes = 0;
  if (opts.asJudge) {
    changes = db
      .prepare(
        `UPDATE characters
         SET name = ?, document_json = ?, updated_at = ?, revision = ?
         WHERE id = ? AND revision = ?`,
      )
      .run(
        document.character_name,
        JSON.stringify(document),
        now,
        revision,
        id,
        existing.revision,
      ).changes;
  } else {
    changes = db
      .prepare(
        `UPDATE characters
         SET name = ?, document_json = ?, updated_at = ?, revision = ?
         WHERE id = ? AND owner_id = ? AND revision = ?`,
      )
      .run(
        document.character_name,
        JSON.stringify(document),
        now,
        revision,
        id,
        ownerId,
        existing.revision,
      ).changes;
  }

  if (changes === 0) {
    const latest = getCharacter(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

function setCharacterArchivedUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  archived: boolean,
  opts: CharacterWriteOpts = {},
): CharacterWriteResult {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }
  // Only judges may restore (unarchive) a sheet.
  if (!archived && !opts.asJudge) {
    return { ok: false, error: "judge_required" };
  }
  // Dead freebooters stay archived via normal unarchive — use restoreDeadCharacter.
  if (!archived && existing.dead) {
    return { ok: false, error: "dead" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision === true },
  );
  if (!check.ok) return conflictResult(existing);

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  let changes = 0;
  if (opts.asJudge) {
    changes = db
      .prepare(
        `UPDATE characters SET archived = ?, updated_at = ?, revision = ?
         WHERE id = ? AND revision = ?`,
      )
      .run(archived ? 1 : 0, now, revision, id, existing.revision).changes;
  } else {
    changes = db
      .prepare(
        `UPDATE characters SET archived = ?, updated_at = ?, revision = ?
         WHERE id = ? AND owner_id = ? AND revision = ?`,
      )
      .run(
        archived ? 1 : 0,
        now,
        revision,
        id,
        ownerId,
        existing.revision,
      ).changes;
  }

  if (changes === 0) {
    const latest = getCharacter(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

/**
 * Judge-only: clear dead + archived so a freebooter can return to the active roster.
 * Resets inheritance_claimed so a later death can offer stash again.
 */
function restoreDeadCharacterUntracked(
  db: AppDatabase,
  id: string,
  opts: CharacterWriteOpts = {},
): CharacterWriteResult {
  if (!opts.asJudge) {
    return { ok: false, error: "judge_required" };
  }
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!existing.dead) {
    return { ok: false, error: "not_dead" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision === true },
  );
  if (!check.ok) return conflictResult(existing);

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE characters
       SET archived = 0, dead = 0, inheritance_claimed = 0, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(now, revision, id, existing.revision).changes;

  if (changes === 0) {
    const latest = getCharacter(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

/** Judge: toggle inheritance_claimed on a dead freebooter (debug / mistake fix). */
function setInheritanceClaimedUntracked(
  db: AppDatabase,
  id: string,
  claimed: boolean,
  opts: CharacterWriteOpts = {},
): CharacterWriteResult {
  if (!opts.asJudge) {
    return { ok: false, error: "judge_required" };
  }
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!existing.dead) {
    return { ok: false, error: "not_dead" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision === true },
  );
  if (!check.ok) return conflictResult(existing);

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE characters
       SET inheritance_claimed = ?, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(claimed ? 1 : 0, now, revision, id, existing.revision).changes;

  if (changes === 0) {
    const latest = getCharacter(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
  }

  return { ok: true, character: getCharacter(db, id)! };
}

/** Mark a character dead and archive them. Stash 0 auto-claims inheritance. */
function markCharacterDeadUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  opts: CharacterWriteOpts = {},
): CharacterWriteResult {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (!opts.asJudge && existing.ownerId !== ownerId) {
    return { ok: false, error: "forbidden" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision === true },
  );
  if (!check.ok) return conflictResult(existing);

  if (existing.dead) return { ok: false, error: "dead" };

  const stash = Math.max(
    0,
    Math.min(100, Math.floor(Number(existing.document.silver_in_stash) || 0)),
  );
  const claimed = stash <= 0 ? 1 : existing.inheritanceClaimed ? 1 : 0;
  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  let changes = 0;
  if (opts.asJudge) {
    changes = db
      .prepare(
        `UPDATE characters
         SET archived = 1, dead = 1, inheritance_claimed = ?, updated_at = ?, revision = ?
         WHERE id = ? AND revision = ?`,
      )
      .run(claimed, now, revision, id, existing.revision).changes;
  } else {
    changes = db
      .prepare(
        `UPDATE characters
         SET archived = 1, dead = 1, inheritance_claimed = ?, updated_at = ?, revision = ?
         WHERE id = ? AND owner_id = ? AND revision = ?`,
      )
      .run(claimed, now, revision, id, ownerId, existing.revision).changes;
  }

  if (changes === 0) {
    const latest = getCharacter(db, id);
    if (!latest) return { ok: false, error: "not_found" };
    return conflictResult(latest);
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

function claimInheritanceUntracked(
  db: AppDatabase,
  characterId: string,
  ownerId: string,
): { ok: true } | { ok: false; error: string } {
  const existing = getCharacter(db, characterId);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.ownerId !== ownerId) return { ok: false, error: "forbidden" };
  if (!existing.dead) return { ok: false, error: "not_dead" };
  if (existing.inheritanceClaimed) return { ok: false, error: "already_claimed" };
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters SET inheritance_claimed = 1, updated_at = ?, revision = ?
     WHERE id = ? AND owner_id = ?`,
  ).run(now, nextRevision(existing.revision), characterId, ownerId);
  return { ok: true };
}

/** Judge: move every sheet from a disconnected seat to a connected player. */
function transferSeatOwnershipUntracked(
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
      `UPDATE characters SET owner_id = ?, owner_name = ?, updated_at = ?, revision = revision + 1 WHERE owner_id = ?`,
    )
    .run(
      toOwnerId,
      label.trim().slice(0, 32) || "Player",
      new Date().toISOString(),
      fromOwnerId,
    );
  return { ok: true, moved: result.changes };
}

/** Judge: move one sheet to a new owner. Clears offerable. */
function setCharacterOwnerUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  ownerName: string,
): CharacterWriteResult {
  const existing = getCharacter(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  const target = String(ownerId || "").trim();
  if (!target) return { ok: false, error: "bad_owner" };
  const label = ownerName.trim().slice(0, 32) || "Player";
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters
     SET owner_id = ?, owner_name = ?, offerable = 0, updated_at = ?, revision = ?
     WHERE id = ?`,
  ).run(target, label, now, nextRevision(existing.revision), id);
  return { ok: true, character: getCharacter(db, id)! };
}

/** Permanently remove a character sheet (judge power). */
function deleteCharacterUntracked(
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

export function createCharacter(...args: Args<typeof createCharacterUntracked>): CharacterRow {
  return trackedCreate(args[0], "character", () => createCharacterUntracked(...args));
}

export function updateCharacter(...args: Args<typeof updateCharacterUntracked>): CharacterWriteResult {
  return tracked(args[0], "character", args[1], "update", () => updateCharacterUntracked(...args));
}

export function setCharacterArchived(
  ...args: Args<typeof setCharacterArchivedUntracked>
): CharacterWriteResult {
  return tracked(args[0], "character", args[1], args[3] ? "archive" : "unarchive", () =>
    setCharacterArchivedUntracked(...args),
  );
}

export function restoreDeadCharacter(
  ...args: Args<typeof restoreDeadCharacterUntracked>
): CharacterWriteResult {
  const [db, id] = args;
  return tracked(db, "character", id, "restore", () => {
    const result = restoreDeadCharacterUntracked(...args);
    if (result.ok) removeLatestDeath(db, id);
    return result;
  });
}

export function setInheritanceClaimed(
  ...args: Args<typeof setInheritanceClaimedUntracked>
): CharacterWriteResult {
  return tracked(args[0], "character", args[1], "update", () =>
    setInheritanceClaimedUntracked(...args),
  );
}

export function markCharacterDead(
  db: AppDatabase,
  id: string,
  ownerId: string,
  opts: CharacterWriteOpts & { location?: unknown; locationId?: unknown; cause?: unknown } = {},
) {
  return tracked(db, "character", id, "dead", () => {
    const result = markCharacterDeadUntracked(db, id, ownerId, opts);
    if (!result.ok) return result;
    return { ...result, death: recordDeath(db, result.character, opts) };
  });
}

export function claimInheritance(
  ...args: Args<typeof claimInheritanceUntracked>
): ReturnType<typeof claimInheritanceUntracked> {
  return tracked(args[0], "character", args[1], "update", () => claimInheritanceUntracked(...args));
}

export function transferSeatOwnership(
  ...args: Args<typeof transferSeatOwnershipUntracked>
): ReturnType<typeof transferSeatOwnershipUntracked> {
  const [db, fromOwnerId] = args;
  return db.transaction(() => {
    const ids = (
      db.prepare(`SELECT id FROM characters WHERE owner_id = ?`).all(fromOwnerId) as Array<{
        id: string;
      }>
    ).map((row) => row.id);
    const before = new Map(ids.map((id) => [id, loadEntity(db, "character", id)]));
    const result = transferSeatOwnershipUntracked(...args);
    if (result.ok) {
      for (const id of ids) {
        recordChange(db, "character", id, "owner", before.get(id) ?? null, loadEntity(db, "character", id));
      }
    }
    return result;
  })();
}

export function setCharacterOwner(...args: Args<typeof setCharacterOwnerUntracked>): CharacterWriteResult {
  return tracked(args[0], "character", args[1], "owner", () => setCharacterOwnerUntracked(...args));
}

/** Permanently remove a character sheet (judge power). History keeps the full sheet. */
export function deleteCharacter(
  ...args: Args<typeof deleteCharacterUntracked>
): ReturnType<typeof deleteCharacterUntracked> {
  return tracked(args[0], "character", args[1], "delete", () => deleteCharacterUntracked(...args));
}
