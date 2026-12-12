import { Router } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireJudge, type AuthedRequest } from "../auth/middleware.js";

/**
 * Judge-only tools: SQLite backup download.
 * Character edit/archive/delete and suggestion moderation live on their routers
 * but also require judge sessions where noted.
 */
export function createJudgeRouter(env: AppEnv, db: AppDatabase): Router {
  const router = Router();
  router.use(requireJudge(env, db));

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
