import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireJudge,
  type AuthedRequest,
} from "../auth/middleware.js";
import {
  listDeathLog,
  updateDeathLogEntry,
  type DeathLogEntry,
} from "./store.js";

export type DeathLogEventSink = {
  broadcastDeathLog?: (payload: unknown) => void;
};

export function publicDeathLogEntry(entry: DeathLogEntry) {
  return {
    id: entry.id,
    characterId: entry.characterId,
    characterName: entry.characterName,
    ownerName: entry.ownerName,
    class: entry.className,
    level: entry.level,
    location: entry.location,
    cause: entry.cause,
    diedAt: entry.diedAt,
    updatedAt: entry.updatedAt,
  };
}

/** GET /api/death-log (anyone at the table), PATCH /api/death-log/:id (judge). */
export function createDeathLogRouter(
  env: AppEnv,
  db: AppDatabase,
  events: DeathLogEventSink = {},
): Router {
  const router = Router();

  router.get("/", (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      canEdit: isJudgeSession(req.session),
      entries: listDeathLog(db).map(publicDeathLogEntry),
    });
  });

  router.patch("/:id", requireJudge(env, db), (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const entry = updateDeathLogEntry(db, String(req.params.id), {
      location: body.location,
      locationId: body.locationId,
      cause: body.cause,
    });
    if (!entry) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    const payload = publicDeathLogEntry(entry);
    events.broadcastDeathLog?.({ type: "deathlog.updated", entry: payload });
    res.json({ ok: true, entry: payload });
  });

  return router;
}
