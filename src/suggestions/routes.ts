import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireJudge,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import {
  clearAllSuggestions,
  deleteSuggestion,
  listSuggestions,
} from "./store.js";

export type SuggestionEventSink = {
  broadcastSuggestion?: (payload: unknown) => void;
};

/**
 * Feedback list + judge moderation.
 * Create/+1 land in Slice B; this slice ships judge-gated remove / mass-clear
 * and a read stub so the feedback PR can align on `/api/suggestions`.
 */
export function createSuggestionsRouter(
  env: AppEnv,
  db: AppDatabase,
  events: SuggestionEventSink = {},
): Router {
  const router = Router();

  router.get("/", requireSession(env, db), (req: AuthedRequest, res) => {
    const suggestions = listSuggestions(db);
    res.json({
      ok: true,
      isJudge: isJudgeSession(req.session),
      suggestions,
    });
  });

  /** Judge: permanently remove one suggestion. */
  router.delete(
    "/:id",
    requireJudge(env, db),
    (req: AuthedRequest, res) => {
      const id = String(req.params.id);
      const result = deleteSuggestion(db, id);
      if (!result.ok) {
        res.status(404).json({ ok: false, error: result.error });
        return;
      }
      events.broadcastSuggestion?.({
        type: "suggestion.deleted",
        suggestionId: id,
      });
      res.json({ ok: true, id });
    },
  );

  /** Judge: mass-clear every suggestion (and votes). */
  router.delete("/", requireJudge(env, db), (_req: AuthedRequest, res) => {
    const { cleared } = clearAllSuggestions(db);
    events.broadcastSuggestion?.({
      type: "suggestion.cleared",
      cleared,
    });
    res.json({ ok: true, cleared });
  });

  return router;
}
