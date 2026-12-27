import { Router } from "express";
import { requireSession } from "../auth/middleware.js";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  advancedMovesForClass,
  ALL_ADVANCED_MOVES,
  getAdvancedMove,
  normalizePlaybookClass,
} from "./advancedMoves.js";
import { sheetAbilitiesFor } from "./startingMoves.js";
import { chargenTables } from "../chargen/tables.js";

/** Catalog of playbook Moves (read-only). */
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

  /**
   * Unified sheet Abilities payload: class starting moves, heritage move,
   * and gained advanced moves only (ungained stay hidden).
   */
  router.get("/abilities", (req, res) => {
    const className =
      typeof req.query.class === "string" ? req.query.class : "";
    const heritage =
      typeof req.query.heritage === "string" ? req.query.heritage : "";
    const gainedRaw =
      typeof req.query.gained === "string" ? req.query.gained : "";
    const gainedIds = gainedRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (className && !normalizePlaybookClass(className)) {
      res.status(400).json({ ok: false, error: "unknown_class" });
      return;
    }

    const sheet = sheetAbilitiesFor(className, heritage);
    const gainedAdvanced = gainedIds
      .map((id) => getAdvancedMove(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    res.json({
      ok: true,
      class: sheet.class,
      starting: sheet.starting,
      heritage: sheet.heritage,
      gainedAdvanced,
      choiceOptions: {
        favor_weapon: chargenTables.fighterWeapons,
        tricks_of_the_trade: chargenTables.thiefExpertise,
      },
    });
  });

  return router;
}
