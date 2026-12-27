import type { AppDatabase } from "../db/client.js";
import type { RequestActor } from "../auth/actor.js";
import { currentEditContext, SYSTEM_ACTOR } from "./context.js";
import { applyPatch, diff, jsonEqual, type PatchOp } from "./diff.js";
import {
  insertEntity,
  loadEntity,
  writeEntity,
  type EntityState,
  type HistoryEntityType,
  type LoadedEntity,
} from "./entities.js";

/** Parameters of a store write, so tracked wrappers keep its exact signature. */
export type Args<F extends (...args: never[]) => unknown> = Parameters<F>;

/** Autosaves from one session on one document within this window share a row. */
export const COALESCE_MS = 60_000;

export type EditAction =
  | "create"
  | "update"
  | "archive"
  | "unarchive"
  | "dead"
  | "restore"
  | "owner"
  | "offerable"
  | "delete"
  | "revert"
  | "undelete"
  | "roll";

export type EditLogRow = {
  id: number;
  at: string;
  last_at: string;
  entity_type: string;
  entity_id: string;
  entity_name: string | null;
  action: EditAction;
  actor_role: string;
  actor_player_id: string | null;
  actor_name: string | null;
  session_id: string | null;
  ip: string | null;
  user_agent: string | null;
  source: string | null;
  rev_before: number | null;
  rev_after: number | null;
  save_count: number;
  patch_json: string | null;
  inverse_json: string | null;
  snapshot_json: string | null;
  revert_of: number | null;
};

export type EntitySnapshot = {
  state: EntityState;
  revision: number;
  createdAt: string;
};

function currentActor(): { actor: RequestActor; source: string | null } {
  const ctx = currentEditContext();
  if (!ctx) return { actor: SYSTEM_ACTOR, source: null };
  return { actor: ctx.actor(), source: ctx.source };
}

function insertRow(
  db: AppDatabase,
  row: Omit<EditLogRow, "id" | "at" | "last_at" | "save_count" | "actor_role" | "actor_player_id" | "actor_name" | "session_id" | "ip" | "user_agent" | "source">,
  actor: RequestActor,
  source: string | null,
): number {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO edit_log (
         at, last_at, entity_type, entity_id, entity_name, action,
         actor_role, actor_player_id, actor_name, session_id, ip, user_agent, source,
         rev_before, rev_after, save_count, patch_json, inverse_json, snapshot_json, revert_of
       ) VALUES (
         @at, @at, @entity_type, @entity_id, @entity_name, @action,
         @actor_role, @actor_player_id, @actor_name, @session_id, @ip, @user_agent, @source,
         @rev_before, @rev_after, 1, @patch_json, @inverse_json, @snapshot_json, @revert_of
       )`,
    )
    .run({
      ...row,
      at: now,
      actor_role: actor.role,
      actor_player_id: actor.playerId,
      actor_name: actor.displayName,
      session_id: actor.sessionId,
      ip: actor.ip || null,
      user_agent: actor.userAgent,
      source,
    });
  return Number(result.lastInsertRowid);
}

function latestRow(db: AppDatabase, type: string, id: string): EditLogRow | null {
  return (
    (db
      .prepare(
        `SELECT * FROM edit_log WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC LIMIT 1`,
      )
      .get(type, id) as EditLogRow | undefined) ?? null
  );
}

function snapshotOf(entity: LoadedEntity): string {
  const snap: EntitySnapshot = {
    state: entity.state,
    revision: entity.revision,
    createdAt: entity.createdAt,
  };
  return JSON.stringify(snap);
}

/** Try to fold this save into the newest row (same session, same document, within the window). */
function coalesce(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  before: LoadedEntity,
  after: LoadedEntity,
  actor: RequestActor,
): boolean {
  if (!actor.sessionId) return false;
  const last = latestRow(db, type, id);
  if (!last || last.action !== "update") return false;
  if (last.session_id !== actor.sessionId) return false;
  if (last.rev_after !== before.revision) return false;
  if (Date.now() - Date.parse(last.last_at) > COALESCE_MS) return false;
  const inverse = JSON.parse(last.inverse_json || "[]") as PatchOp[];
  const start = applyPatch(before.state, inverse);
  db.prepare(
    `UPDATE edit_log
     SET last_at = ?, rev_after = ?, save_count = save_count + 1,
         patch_json = ?, inverse_json = ?, entity_name = ?
     WHERE id = ?`,
  ).run(
    new Date().toISOString(),
    after.revision,
    JSON.stringify(diff(start, after.state)),
    JSON.stringify(diff(after.state, start)),
    after.name,
    last.id,
  );
  return true;
}

/** Record the change between two loads of one document. No row when nothing changed. */
export function recordChange(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  action: EditAction,
  before: LoadedEntity | null,
  after: LoadedEntity | null,
  extra: { revertOf?: number } = {},
): number | null {
  if (!before && !after) return null;
  if (before && after && jsonEqual(before.state, after.state)) return null;
  const { actor, source } = currentActor();
  if (before && !after) {
    return insertRow(
      db,
      {
        entity_type: type,
        entity_id: id,
        entity_name: before.name,
        action: "delete",
        rev_before: before.revision,
        rev_after: null,
        patch_json: null,
        inverse_json: null,
        snapshot_json: snapshotOf(before),
        revert_of: extra.revertOf ?? null,
      },
      actor,
      source,
    );
  }
  if (!before && after) {
    return insertRow(
      db,
      {
        entity_type: type,
        entity_id: id,
        entity_name: after.name,
        action: action === "undelete" ? "undelete" : "create",
        rev_before: null,
        rev_after: after.revision,
        patch_json: null,
        inverse_json: null,
        snapshot_json: snapshotOf(after),
        revert_of: extra.revertOf ?? null,
      },
      actor,
      source,
    );
  }
  const b = before!;
  const a = after!;
  if (action === "update" && coalesce(db, type, id, b, a, actor)) return null;
  return insertRow(
    db,
    {
      entity_type: type,
      entity_id: id,
      entity_name: a.name,
      action,
      rev_before: b.revision,
      rev_after: a.revision,
      patch_json: JSON.stringify(diff(b.state, a.state)),
      inverse_json: JSON.stringify(diff(a.state, b.state)),
      snapshot_json: null,
      revert_of: extra.revertOf ?? null,
    },
    actor,
    source,
  );
}

/**
 * Run a store write and log what it changed in the same transaction.
 * Failed or no-op writes leave no row.
 */
export function tracked<T>(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  action: EditAction | ((before: LoadedEntity | null, after: LoadedEntity | null) => EditAction),
  write: () => T,
): T {
  return db.transaction(() => {
    const before = loadEntity(db, type, id);
    const result = write();
    const after = loadEntity(db, type, id);
    const resolved = typeof action === "function" ? action(before, after) : action;
    recordChange(db, type, id, resolved, before, after);
    return result;
  })();
}

/** Log a newly inserted document; `create` returns its id. */
export function trackedCreate<T extends { id: string }>(
  db: AppDatabase,
  type: HistoryEntityType,
  create: () => T,
): T {
  return db.transaction(() => {
    const created = create();
    recordChange(db, type, created.id, "create", null, loadEntity(db, type, created.id));
    return created;
  })();
}

export type RollRecord = {
  id: string;
  roller: string;
  formula: string;
  results: number[];
  total: number;
  context?: string;
  parts?: unknown;
};

export function recordRoll(db: AppDatabase, roll: RollRecord, actor?: RequestActor): void {
  const ctx = actor ? { actor, source: "WS roll" } : currentActor();
  insertRow(
    db,
    {
      entity_type: "roll",
      entity_id: roll.id,
      entity_name: roll.context ?? roll.formula,
      action: "roll",
      rev_before: null,
      rev_after: null,
      patch_json: null,
      inverse_json: null,
      snapshot_json: JSON.stringify(roll),
      revert_of: null,
    },
    { ...ctx.actor, displayName: ctx.actor.displayName ?? roll.roller },
    ctx.source,
  );
}

export function listEntityHistory(
  db: AppDatabase,
  type: string,
  id: string,
  limit = 200,
): EditLogRow[] {
  return db
    .prepare(
      `SELECT * FROM edit_log WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(type, id, limit) as EditLogRow[];
}

export function listDeleted(db: AppDatabase, limit = 100): EditLogRow[] {
  return db
    .prepare(
      `SELECT * FROM edit_log WHERE action = 'delete' ORDER BY id DESC LIMIT ?`,
    )
    .all(limit) as EditLogRow[];
}

export function listRolls(db: AppDatabase, limit = 200): EditLogRow[] {
  return db
    .prepare(`SELECT * FROM edit_log WHERE entity_type = 'roll' ORDER BY id DESC LIMIT ?`)
    .all(limit) as EditLogRow[];
}

export function getEntry(db: AppDatabase, entryId: number): EditLogRow | null {
  return (
    (db.prepare(`SELECT * FROM edit_log WHERE id = ?`).get(entryId) as EditLogRow | undefined) ??
    null
  );
}

export function isRevertible(row: EditLogRow): boolean {
  if (row.action === "delete") return !!row.snapshot_json;
  if (row.action === "create" || row.action === "roll" || row.action === "undelete") return false;
  return !!row.inverse_json;
}

export type RevertResult =
  | { ok: true; type: HistoryEntityType; id: string; undeleted: boolean; entryId: number | null }
  | { ok: false; error: string };

/**
 * Undo one entry as a new revision: apply its inverse patch to the live
 * document, or re-create a deleted document from its snapshot. The log only
 * grows; the reverted row is untouched.
 */
export function revertEntry(db: AppDatabase, entryId: number): RevertResult {
  return db.transaction((): RevertResult => {
    const entry = getEntry(db, entryId);
    if (!entry) return { ok: false, error: "not_found" };
    const type = entry.entity_type as HistoryEntityType;
    if (!["character", "note", "whiteboard", "shop"].includes(type)) {
      return { ok: false, error: "not_revertible" };
    }
    if (!isRevertible(entry)) return { ok: false, error: "not_revertible" };
    const id = entry.entity_id;
    const current = loadEntity(db, type, id);

    if (entry.action === "delete") {
      if (current) return { ok: false, error: "exists" };
      const snap = JSON.parse(entry.snapshot_json!) as EntitySnapshot;
      insertEntity(db, type, id, snap.state, snap.revision + 1, snap.createdAt);
      const logged = recordChange(db, type, id, "undelete", null, loadEntity(db, type, id), {
        revertOf: entry.id,
      });
      return { ok: true, type, id, undeleted: true, entryId: logged };
    }

    if (!current) return { ok: false, error: "gone" };
    const inverse = JSON.parse(entry.inverse_json!) as PatchOp[];
    const target = applyPatch(current.state, inverse);
    if (jsonEqual(target, current.state)) return { ok: false, error: "no_change" };
    writeEntity(db, type, id, target, current.revision + 1);
    const logged = recordChange(db, type, id, "revert", current, loadEntity(db, type, id), {
      revertOf: entry.id,
    });
    return { ok: true, type, id, undeleted: false, entryId: logged };
  })();
}
