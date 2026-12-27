import type { AppDatabase } from "../db/client.js";
import { currentEditContext, SYSTEM_ACTOR } from "./context.js";
import { loadEntity, type HistoryEntityType, type LoadedEntity } from "./entities.js";

export type Args<F extends (...args: never[]) => unknown> = Parameters<F>;
type EditAction = "create" | "update" | "archive" | "unarchive" | "dead" | "restore"
  | "owner" | "offerable" | "delete";

const calculated = ["capacity", "carried", "armor", "STR", "CON", "DEX", "INT", "WIS", "CHA", "LUC"];

// Only the audit projection loses text. Compare the original strings to catch
// equal-length edits, including changes made alongside structured updates.
function project(type: HistoryEntityType, entity: LoadedEntity) {
  const document = { ...(entity.state.document as Record<string, unknown>) };
  if (type !== "shop") {
    for (const key of calculated) delete document[key];
  }
  const narrative = type === "note" ? ["body"] : type === "character" ? ["appearance", "traits"] : [];
  const text = new Map<string, unknown>();
  for (const key of narrative) {
    text.set(key, document[key]);
    delete document[key];
  }
  return { state: { ...entity.state, document }, text };
}

type Change = { path: string[]; before?: unknown; after?: unknown; omitted?: true };

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

// JSON values only. Absent before/after means added/removed, distinct from null.
function collect(changes: Change[], path: string[], before: unknown, after: unknown): void {
  if (before === after) return;
  if (isObject(before) && isObject(after) && Array.isArray(before) === Array.isArray(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      collect(changes, [...path, key], before[key], after[key]);
    }
  } else {
    changes.push({ path, before, after });
  }
}

export function recordChange(
  db: AppDatabase,
  type: HistoryEntityType,
  id: string,
  action: EditAction,
  before: LoadedEntity | null,
  after: LoadedEntity | null,
): void {
  if (!before && !after) return;
  let changesJson = null;
  let snapshotJson = null;
  if (before && after) {
    const start = project(type, before);
    const end = project(type, after);
    const changes: Change[] = [];
    collect(changes, [], start.state, end.state);
    for (const [key, value] of start.text) {
      if (value !== end.text.get(key)) changes.push({ path: ["document", key], omitted: true });
    }
    if (!changes.length) return;
    changesJson = JSON.stringify(changes);
  } else if (after) {
    snapshotJson = JSON.stringify({ state: project(type, after).state });
  } else {
    snapshotJson = JSON.stringify(before);
  }

  const context = currentEditContext();
  const actor = context?.actor() ?? SYSTEM_ACTOR;
  db.prepare(`
    INSERT INTO edit_log (
      at, entity_type, entity_id, action, actor_role, actor_player_id, actor_name,
      session_id, source, rev_before, rev_after, changes_json, snapshot_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    Date.now(), type, id, action, actor.role, actor.playerId, actor.displayName,
    actor.sessionId, context?.source ?? null, before?.revision ?? null, after?.revision ?? null,
    changesJson, snapshotJson,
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
  action: EditAction,
  write: () => T,
): T {
  return db.transaction(() => {
    const before = loadEntity(db, type, id);
    const result = write();
    const after = loadEntity(db, type, id);
    recordChange(db, type, id, action, before, after);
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
