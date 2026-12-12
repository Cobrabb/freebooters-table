import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  cleanAuthorName,
  cleanFeedbackBody,
  clearFeedback,
  createFeedback,
  deleteFeedback,
  listFeedback,
  listVotedFeedbackIds,
  upvoteFeedback,
  type FeedbackItem,
} from "./store.js";

export type FeedbackEventSink = {
  broadcastFeedback?: (payload: unknown) => void;
};

function publicItem(
  item: FeedbackItem,
  playerId: string,
  votedIds: Set<string>,
) {
  return {
    id: item.id,
    authorId: item.authorId,
    authorName: item.authorName,
    body: item.body,
    votes: item.votes,
    votedByMe: votedIds.has(item.id),
    ownedByMe: item.authorId === playerId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function createFeedbackRouter(
  env: AppEnv,
  db: AppDatabase,
  events: FeedbackEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const votedIds = listVotedFeedbackIds(db, playerId);
    const items = listFeedback(db).map((item) =>
      publicItem(item, playerId, votedIds),
    );
    res.json({ ok: true, playerId, items });
  });

  router.post("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const body = cleanFeedbackBody(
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
    const item = createFeedback(db, playerId, authorName, body);
    const payload = publicItem(item, playerId, new Set());
    events.broadcastFeedback?.({
      type: "feedback.created",
      item: {
        id: item.id,
        authorId: item.authorId,
        authorName: item.authorName,
        body: item.body,
        votes: item.votes,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      },
    });
    res.status(201).json({ ok: true, item: payload });
  });

  // Slice C: judge mass-clear — POST /api/feedback/clear
  // Store helper: clearFeedback(db). Wire judge session auth in Slice C.
  router.post("/clear", (_req: AuthedRequest, res) => {
    // TODO(Slice C): require judge session, then:
    //   const { deleted } = clearFeedback(db);
    //   events.broadcastFeedback?.({ type: "feedback.cleared" });
    //   res.json({ ok: true, deleted });
    void clearFeedback;
    res.status(403).json({ ok: false, error: "judge_required" });
  });

  router.post("/:id/upvote", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const result = upvoteFeedback(db, id, playerId);
    if (!result.ok) {
      const status = result.error === "not_found" ? 404 : 400;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    const votedIds = listVotedFeedbackIds(db, playerId);
    const payload = publicItem(result.item, playerId, votedIds);
    events.broadcastFeedback?.({
      type: "feedback.updated",
      item: {
        id: result.item.id,
        authorId: result.item.authorId,
        authorName: result.item.authorName,
        body: result.item.body,
        votes: result.item.votes,
        createdAt: result.item.createdAt,
        updatedAt: result.item.updatedAt,
      },
    });
    res.json({ ok: true, item: payload });
  });

  // Slice C: judge remove one — DELETE /api/feedback/:id
  // Store helper: deleteFeedback(db, id). Wire judge session auth in Slice C.
  router.delete("/:id", (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    // TODO(Slice C): require judge session, then:
    //   const result = deleteFeedback(db, id);
    //   if (!result.ok) return res.status(404).json({ ok: false, error: "not_found" });
    //   events.broadcastFeedback?.({ type: "feedback.deleted", id });
    //   res.json({ ok: true, id });
    void deleteFeedback;
    void id;
    res.status(403).json({ ok: false, error: "judge_required" });
  });

  return router;
}
