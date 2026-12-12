import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireJudge,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  cleanAuthorName,
  cleanSuggestionBody,
  clearAllSuggestions,
  createSuggestion,
  deleteSuggestion,
  listSuggestions,
  listVotedSuggestionIds,
  updateSuggestion,
  upvoteSuggestion,
  type SuggestionRow,
} from "./store.js";

export type SuggestionEventSink = {
  broadcastSuggestion?: (payload: unknown) => void;
};

function publicSuggestion(
  row: SuggestionRow,
  playerId: string,
  votedIds: Set<string>,
) {
  return {
    id: row.id,
    authorId: row.authorId,
    authorName: row.authorName,
    body: row.body,
    plusCount: row.plusCount,
    /** Alias for UI that still says “votes”. */
    votes: row.plusCount,
    votedByMe: votedIds.has(row.id),
    ownedByMe: row.authorId === playerId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Player create/+1/edit + list, plus judge remove / mass-clear on the same paths:
 * PATCH /api/suggestions/:id (owner), DELETE /api/suggestions/:id and DELETE /api/suggestions.
 */
export function createSuggestionsRouter(
  env: AppEnv,
  db: AppDatabase,
  events: SuggestionEventSink = {},
): Router {
  const router = Router();

  router.get("/", requireSession(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const votedIds = listVotedSuggestionIds(db, playerId);
    const suggestions = listSuggestions(db).map((row) =>
      publicSuggestion(row, playerId, votedIds),
    );
    res.json({
      ok: true,
      playerId,
      isJudge: isJudgeSession(req.session),
      suggestions,
    });
  });

  router.post("/", requireSession(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const body = cleanSuggestionBody(
      (req.body as { body?: unknown; text?: unknown })?.body ??
        (req.body as { text?: unknown })?.text,
    );
    if (!body) {
      res.status(400).json({ ok: false, error: "invalid_body" });
      return;
    }
    const authorName = cleanAuthorName(
      (req.body as { authorName?: unknown })?.authorName,
    );
    const suggestion = createSuggestion(db, playerId, authorName, body);
    const payload = publicSuggestion(suggestion, playerId, new Set());
    events.broadcastSuggestion?.({
      type: "suggestion.created",
      suggestion: {
        id: suggestion.id,
        authorId: suggestion.authorId,
        authorName: suggestion.authorName,
        body: suggestion.body,
        plusCount: suggestion.plusCount,
        createdAt: suggestion.createdAt,
        updatedAt: suggestion.updatedAt,
      },
    });
    res.status(201).json({ ok: true, suggestion: payload });
  });

  /** Judge: mass-clear every suggestion (and votes). */
  router.delete("/", requireJudge(env, db), (_req: AuthedRequest, res) => {
    const { cleared } = clearAllSuggestions(db);
    events.broadcastSuggestion?.({
      type: "suggestion.cleared",
      cleared,
    });
    res.json({ ok: true, cleared });
  });

  /** Owner: edit own suggestion body. */
  router.patch("/:id", requireSession(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const body = cleanSuggestionBody(
      (req.body as { body?: unknown; text?: unknown })?.body ??
        (req.body as { text?: unknown })?.text,
    );
    if (!body) {
      res.status(400).json({ ok: false, error: "invalid_body" });
      return;
    }
    const result = updateSuggestion(db, id, playerId, body);
    if (!result.ok) {
      const status = result.error === "not_found" ? 404 : 403;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    const votedIds = listVotedSuggestionIds(db, playerId);
    const payload = publicSuggestion(result.suggestion, playerId, votedIds);
    events.broadcastSuggestion?.({
      type: "suggestion.updated",
      suggestion: {
        id: result.suggestion.id,
        authorId: result.suggestion.authorId,
        authorName: result.suggestion.authorName,
        body: result.suggestion.body,
        plusCount: result.suggestion.plusCount,
        createdAt: result.suggestion.createdAt,
        updatedAt: result.suggestion.updatedAt,
      },
    });
    res.json({ ok: true, suggestion: payload });
  });

  router.post(
    "/:id/upvote",
    requireSession(env, db),
    (req: AuthedRequest, res) => {
      const playerId = resolvePlayerId(req, res, env);
      const id = String(req.params.id);
      const result = upvoteSuggestion(db, id, playerId);
      if (!result.ok) {
        const status = result.error === "not_found" ? 404 : 400;
        res.status(status).json({ ok: false, error: result.error });
        return;
      }
      const votedIds = listVotedSuggestionIds(db, playerId);
      const payload = publicSuggestion(result.suggestion, playerId, votedIds);
      events.broadcastSuggestion?.({
        type: "suggestion.updated",
        suggestion: {
          id: result.suggestion.id,
          authorId: result.suggestion.authorId,
          authorName: result.suggestion.authorName,
          body: result.suggestion.body,
          plusCount: result.suggestion.plusCount,
          createdAt: result.suggestion.createdAt,
          updatedAt: result.suggestion.updatedAt,
        },
      });
      res.json({ ok: true, suggestion: payload });
    },
  );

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

  return router;
}
