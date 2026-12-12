import { Router } from "express";
import { requireSession } from "../auth/middleware.js";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  advancedMovesForClass,
  ALL_ADVANCED_MOVES,
  normalizePlaybookClass,
} from "./advancedMoves.js";

/** Catalog of playbook Advanced Moves (read-only). */
export function createPlaybookRouter(env: AppEnv, db: AppDatabase): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/moves", (req, res) => {
    const className =
      typeof req.query.class === "string" ? req.query.class : "";
    if (className) {
      const key = normalizePlaybookClass(className);
      if (!key) {
        res.status(400).json({ ok: false, error: "unknown_class" });
        return;
      }
      res.json({ ok: true, class: key, moves: advancedMovesForClass(key) });
      return;
    }
    res.json({ ok: true, moves: ALL_ADVANCED_MOVES });
  });

  return router;
}
