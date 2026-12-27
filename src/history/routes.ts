import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireJudge, type AuthedRequest } from "../auth/middleware.js";
import { getCharacter } from "../characters/store.js";
import { summaryPayload } from "../characters/routes.js";
import { getNote } from "../notes/store.js";
import { summaryForBroadcast as noteBroadcast } from "../notes/routes.js";
import { getWhiteboard } from "../whiteboards/store.js";
import { summaryForBroadcast as boardBroadcast } from "../whiteboards/routes.js";
import { getShop, toShopSummary } from "../shops/store.js";
import { syncDeathLog } from "../deathLog/store.js";
import type { DeathLogEventSink } from "../deathLog/routes.js";
import type { JsonPath, PatchOp } from "./diff.js";
import { isHistoryEntityType, type HistoryEntityType } from "./entities.js";
import {
  getEntry,
  isRevertible,
  listDeleted,
  listEntityHistory,
  listRolls,
  revertEntry,
  type EditLogRow,
} from "./log.js";

export type HistoryEventSink = DeathLogEventSink & {
  broadcastCharacter?: (payload: unknown) => void;
  broadcastNote?: (payload: unknown) => void;
  broadcastWhiteboard?: (payload: unknown) => void;
  broadcastShop?: (payload: unknown) => void;
};

const VALUE_MAX = 300;
const CHANGES_MAX = 60;

function pathLabel(path: JsonPath): string {
  const parts = path[0] === "document" ? path.slice(1) : path;
  let out = "";
  for (const part of parts) {
    out += typeof part === "number" ? `[${part}]` : out ? `.${part}` : part;
  }
  return out || "(whole document)";
}

function valueLabel(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text === undefined) return "";
  return text.length > VALUE_MAX ? `${text.slice(0, VALUE_MAX)}…` : text;
}

type Change = { path: string; before: string | null; after: string | null };

function opValue(op: PatchOp | undefined): string | null {
  if (!op || op.op === "del") return null;
  if (op.op === "len") return `${op.value} item(s)`;
  return valueLabel(op.value);
}

function summarizeChanges(row: EditLogRow): { changes: Change[]; more: number } {
  if (!row.patch_json) return { changes: [], more: 0 };
  const patch = JSON.parse(row.patch_json) as PatchOp[];
  const inverse = JSON.parse(row.inverse_json || "[]") as PatchOp[];
  const before = new Map<string, PatchOp>();
  for (const op of inverse) before.set(JSON.stringify(op.path), op);
  const changes: Change[] = patch.slice(0, CHANGES_MAX).map((op) => {
    const key = JSON.stringify(op.path);
    const prior = before.get(key);
    return {
      path: pathLabel(op.path),
      before: prior ? opValue(prior) : op.op === "set" ? null : "",
      after: opValue(op),
    };
  });
  return { changes, more: Math.max(0, patch.length - CHANGES_MAX) };
}

function presentEntry(row: EditLogRow) {
  const { changes, more } = summarizeChanges(row);
  return {
    id: row.id,
    at: row.at,
    lastAt: row.last_at,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityName: row.entity_name,
    action: row.action,
    actor: {
      role: row.actor_role,
      name: row.actor_name,
      playerId: row.actor_player_id,
      sessionId: row.session_id,
      ip: row.ip,
      userAgent: row.user_agent,
    },
    source: row.source,
    revBefore: row.rev_before,
    revAfter: row.rev_after,
    saveCount: row.save_count,
    revertOf: row.revert_of,
    changes,
    moreChanges: more,
    revertible: isRevertible(row),
  };
}

function broadcastEntity(
  db: AppDatabase,
  events: HistoryEventSink,
  type: HistoryEntityType,
  id: string,
  created: boolean,
): void {
  if (type === "character") {
    const c = getCharacter(db, id);
    if (!c) return;
    events.broadcastCharacter?.({
      type: created ? "character.created" : "character.updated",
      character: { ...summaryPayload(c), document: c.document },
    });
  } else if (type === "note") {
    const n = getNote(db, id);
    if (!n) return;
    events.broadcastNote?.({
      type: created ? "note.created" : "note.updated",
      note: noteBroadcast(n, !created),
    });
  } else if (type === "whiteboard") {
    const b = getWhiteboard(db, id);
    if (!b) return;
    events.broadcastWhiteboard?.({
      type: created ? "whiteboard.created" : "whiteboard.updated",
      board: boardBroadcast(b, !created),
    });
  } else {
    const s = getShop(db, id);
    if (!s) return;
    events.broadcastShop?.({
      type: created ? "shop.created" : "shop.updated",
      shop: { ...toShopSummary(s), document: s.active ? s.document : undefined },
    });
  }
}

/** Judge-only edit history: per-document entries, deleted documents, dice rolls, revert. */
export function createHistoryRouter(
  env: AppEnv,
  db: AppDatabase,
  events: HistoryEventSink = {},
): Router {
  const router = Router();
  router.use(requireJudge(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const type = String(req.query.type ?? "");
    const id = String(req.query.id ?? "");
    if (!isHistoryEntityType(type) || !id) {
      res.status(400).json({ ok: false, error: "bad_entity" });
      return;
    }
    res.json({
      ok: true,
      entries: listEntityHistory(db, type, id).map(presentEntry),
    });
  });

  router.get("/deleted", (_req: AuthedRequest, res) => {
    const entries = listDeleted(db).map((row) => ({
      ...presentEntry(row),
      restorable: !getEntityExists(db, row),
    }));
    res.json({ ok: true, entries });
  });

  router.get("/rolls", (_req: AuthedRequest, res) => {
    res.json({
      ok: true,
      rolls: listRolls(db).map((row) => ({
        ...presentEntry(row),
        roll: row.snapshot_json ? JSON.parse(row.snapshot_json) : null,
      })),
    });
  });

  router.get("/entry/:entryId", (req: AuthedRequest, res) => {
    const row = getEntry(db, Number(req.params.entryId));
    if (!row) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    res.json({
      ok: true,
      entry: {
        ...presentEntry(row),
        patch: row.patch_json ? JSON.parse(row.patch_json) : null,
        inverse: row.inverse_json ? JSON.parse(row.inverse_json) : null,
        snapshot: row.snapshot_json ? JSON.parse(row.snapshot_json) : null,
      },
    });
  });

  router.post("/entry/:entryId/revert", (req: AuthedRequest, res) => {
    let deathLogChanged = false;
    const result = db.transaction(() => {
      const reverted = revertEntry(db, Number(req.params.entryId));
      if (reverted.ok && reverted.type === "character") {
        deathLogChanged = syncDeathLog(db, reverted.id);
      }
      return reverted;
    })();
    if (deathLogChanged) events.broadcastDeathLog?.({ type: "deathlog.updated" });
    if (!result.ok) {
      const status =
        result.error === "not_found" ? 404 : result.error === "exists" ? 409 : 400;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    broadcastEntity(db, events, result.type, result.id, result.undeleted);
    const entry = result.entryId ? getEntry(db, result.entryId) : null;
    res.json({
      ok: true,
      type: result.type,
      id: result.id,
      undeleted: result.undeleted,
      entry: entry ? presentEntry(entry) : null,
    });
  });

  return router;
}

function getEntityExists(db: AppDatabase, row: EditLogRow): boolean {
  if (row.entity_type === "character") return !!getCharacter(db, row.entity_id);
  if (row.entity_type === "note") return !!getNote(db, row.entity_id);
  if (row.entity_type === "whiteboard") return !!getWhiteboard(db, row.entity_id);
  if (row.entity_type === "shop") return !!getShop(db, row.entity_id);
  return false;
}
