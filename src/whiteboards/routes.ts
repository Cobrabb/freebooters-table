import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import { parseExpectedRevision, REVISION_CONFLICT } from "../db/revision.js";
import { parseVisibility, type WhiteboardVisibility } from "./document.js";
import {
  canEditWhiteboard,
  canViewWhiteboard,
  createWhiteboard,
  deleteWhiteboard,
  getWhiteboard,
  listVisibleWhiteboards,
  setWhiteboardArchived,
  toWhiteboardSummary,
  updateWhiteboard,
  type WhiteboardRow,
  type WhiteboardWriteResult,
} from "./store.js";
import { isJudgeOwner, rememberJudgeOwner } from "../judge/owners.js";

export type WhiteboardEventSink = {
  broadcastWhiteboard?: (payload: unknown) => void;
};

function writeStatus(result: WhiteboardWriteResult): number {
  if (result.ok) return 200;
  if (result.error === "not_found") return 404;
  if (result.error === "forbidden") return 403;
  if (result.error === "judge_required") return 403;
  if (result.error === "too_large") return 413;
  if (result.error === REVISION_CONFLICT) return 409;
  return 400;
}

function readExpectedRevision(body: Record<string, unknown>): number | undefined {
  return (
    parseExpectedRevision(body.expectedRevision) ??
    parseExpectedRevision(body.revision)
  );
}

function boardFlags(
  db: AppDatabase,
  board: WhiteboardRow,
  playerId: string,
  asJudge: boolean,
) {
  const ownedByMe = board.ownerId === playerId;
  const judgeOwned = isJudgeOwner(db, board.ownerId);
  return {
    ownedByMe,
    canEdit: canEditWhiteboard(board, playerId, asJudge, judgeOwned),
    canView: canViewWhiteboard(board, playerId, asJudge, judgeOwned),
    judgeOwned,
  };
}

function boardResponse(
  db: AppDatabase,
  board: WhiteboardRow,
  playerId: string,
  asJudge: boolean,
) {
  return {
    ...board,
    ...boardFlags(db, board, playerId, asJudge),
  };
}

export function summaryForBroadcast(board: WhiteboardRow, includeDocument: boolean) {
  const summary = toWhiteboardSummary(board);
  if (!includeDocument) return summary;
  if (board.visibility === "private") return summary;
  return { ...summary, document: board.document };
}

function conflictPayload(
  db: AppDatabase,
  result: Extract<WhiteboardWriteResult, { ok: false }>,
  playerId: string,
  asJudge: boolean,
) {
  const board = result.board;
  if (!board) {
    return {
      ok: false as const,
      error: result.error,
      revision: result.revision,
    };
  }
  return {
    ok: false as const,
    error: result.error,
    revision: result.revision ?? board.revision,
    board: boardResponse(db, board, playerId, asJudge),
  };
}

export function createWhiteboardsRouter(
  env: AppEnv,
  db: AppDatabase,
  events: WhiteboardEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    if (asJudge) rememberJudgeOwner(db, playerId);
    const whiteboards = listVisibleWhiteboards(
      db,
      playerId,
      asJudge,
      (ownerId) => isJudgeOwner(db, ownerId),
    ).map((b) => ({
      ...b,
      ownedByMe: b.ownerId === playerId,
      canEdit: canEditWhiteboard(
        b,
        playerId,
        asJudge,
        isJudgeOwner(db, b.ownerId),
      ),
      judgeOwned: isJudgeOwner(db, b.ownerId),
    }));
    res.json({
      ok: true,
      playerId,
      isJudge: asJudge,
      whiteboards,
    });
  });

  router.post("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const body = (req.body ?? {}) as {
      name?: unknown;
      ownerName?: unknown;
      visibility?: unknown;
    };
    const name = typeof body.name === "string" ? body.name : undefined;
    const ownerName =
      typeof body.ownerName === "string" ? body.ownerName : "Player";
    const visibility: WhiteboardVisibility =
      parseVisibility(body.visibility) ?? "private";
    if (isJudgeSession(req.session)) rememberJudgeOwner(db, playerId);
    const board = createWhiteboard(db, playerId, name, ownerName, visibility);
    events.broadcastWhiteboard?.({
      type: "whiteboard.created",
      board: summaryForBroadcast(board, false),
    });
    res.status(201).json({
      ok: true,
      board: boardResponse(db, board, playerId, isJudgeSession(req.session)),
    });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const board = getWhiteboard(db, id);
    if (!board) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (
      !canViewWhiteboard(
        board,
        playerId,
        asJudge,
        isJudgeOwner(db, board.ownerId),
      )
    ) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }
    res.json({
      ok: true,
      board: boardResponse(db, board, playerId, asJudge),
    });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedRevision = readExpectedRevision(body);

    if (typeof body.archived === "boolean") {
      const result = setWhiteboardArchived(db, id, playerId, body.archived, {
        asJudge,
        expectedRevision,
        requireRevision: false,
      });
      if (!result.ok) {
        res
          .status(writeStatus(result))
          .json(
            result.error === REVISION_CONFLICT
              ? conflictPayload(db, result, playerId, asJudge)
              : { ok: false, error: result.error },
          );
        return;
      }
      events.broadcastWhiteboard?.({
        type: "whiteboard.updated",
        board: summaryForBroadcast(result.board, true),
      });
      res.json({
        ok: true,
        board: boardResponse(db, result.board, playerId, asJudge),
      });
      return;
    }

    const existing = getWhiteboard(db, id);
    if (!existing) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (
      !canEditWhiteboard(
        existing,
        playerId,
        asJudge,
        isJudgeOwner(db, existing.ownerId),
      )
    ) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }

    const result = updateWhiteboard(db, id, playerId, body, {
      asJudge,
      expectedRevision,
      requireRevision: true,
    });
    if (!result.ok) {
      res
        .status(writeStatus(result))
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(db, result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
      return;
    }

    events.broadcastWhiteboard?.({
      type: "whiteboard.updated",
      board: summaryForBroadcast(result.board, true),
    });
    res.json({
      ok: true,
      board: boardResponse(db, result.board, playerId, asJudge),
    });
  });

  router.delete("/:id", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const result = deleteWhiteboard(db, id);
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastWhiteboard?.({
      type: "whiteboard.deleted",
      boardId: id,
    });
    res.json({ ok: true, id });
  });

  return router;
}
