import { Router } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireJudge, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import { transferSeatOwnership } from "../characters/store.js";

/**
 * Judge-only tools: SQLite backup download + seat takeover.
 * Character edit/archive/delete and suggestion moderation live on their routers
 * but also require judge sessions where noted.
 */
export function createJudgeRouter(env: AppEnv, db: AppDatabase): Router {
  const router = Router();
  router.use(requireJudge(env, db));

  /**
   * Cookie-clear reconnect: move a disconnected player's sheets onto a
   * connected player's ft_player id.
   * Body: { fromOwnerId, toOwnerId, toOwnerName? }
   * Judge cannot transfer their own seat / sheets (Slice M).
   */
  router.post("/takeover-seat", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fromOwnerId =
      typeof body.fromOwnerId === "string" ? body.fromOwnerId.trim() : "";
    const toOwnerId =
      typeof body.toOwnerId === "string" ? body.toOwnerId.trim() : "";
    const toOwnerName =
      typeof body.toOwnerName === "string" ? body.toOwnerName : undefined;
    if (!fromOwnerId || !toOwnerId) {
      res.status(400).json({ ok: false, error: "bad_owner" });
      return;
    }
    const judgePlayerId = resolvePlayerId(req, res, env);
    if (fromOwnerId === judgePlayerId) {
      res.status(400).json({ ok: false, error: "cannot_transfer_own_seat" });
      return;
    }
    const result = transferSeatOwnership(db, fromOwnerId, toOwnerId, toOwnerName, {
      forbidFromOwnerId: judgePlayerId,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, moved: result.moved, fromOwnerId, toOwnerId });
  });

  router.get("/backup", async (_req: AuthedRequest, res) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `freebooters-backup-${stamp}.db`;
    const tmpPath = path.join(os.tmpdir(), `ft-backup-${process.pid}-${stamp}.db`);

    try {
      await db.backup(tmpPath);
      res.setHeader("Content-Type", "application/vnd.sqlite3");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename}"`,
      );
      const stream = fs.createReadStream(tmpPath);
      stream.on("close", () => {
        fs.unlink(tmpPath, () => {});
      });
      stream.on("error", () => {
        fs.unlink(tmpPath, () => {});
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: "backup_failed" });
        } else {
          res.destroy();
        }
      });
      stream.pipe(res);
    } catch {
      fs.unlink(tmpPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: "backup_failed" });
      }
    }
  });

  return router;
}
