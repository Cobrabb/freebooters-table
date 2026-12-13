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
import { parseVisibility, type NoteVisibility } from "./document.js";
import {
  canEditNote,
  canViewNote,
  createNote,
  deleteNote,
  getNote,
  listVisibleNotes,
  setNoteArchived,
  toNoteSummary,
  updateNote,
  type NoteRow,
  type NoteWriteResult,
} from "./store.js";

export type NoteEventSink = {
  broadcastNote?: (payload: unknown) => void;
};

function writeStatus(result: NoteWriteResult): number {
  if (result.ok) return 200;
  if (result.error === "not_found") return 404;
  if (result.error === "forbidden") return 403;
  if (result.error === "judge_required") return 403;
  if (result.error === REVISION_CONFLICT) return 409;
  return 400;
}

function readExpectedRevision(body: Record<string, unknown>): number | undefined {
  return (
    parseExpectedRevision(body.expectedRevision) ??
    parseExpectedRevision(body.revision)
  );
}

function noteFlags(note: NoteRow, playerId: string, asJudge: boolean) {
  const ownedByMe = note.ownerId === playerId;
  return {
    ownedByMe,
    canEdit: canEditNote(note, playerId, asJudge),
    canView: canViewNote(note, playerId, asJudge),
  };
}

function noteResponse(note: NoteRow, playerId: string, asJudge: boolean) {
  return {
    ...note,
    ...noteFlags(note, playerId, asJudge),
  };
}

function summaryForBroadcast(note: NoteRow, includeDocument: boolean) {
  const summary = toNoteSummary(note);
  if (!includeDocument) return summary;
  // Never put private body on the shared wire — peepers refetch via GET.
  if (note.visibility === "private") return summary;
  return { ...summary, document: note.document };
}

function conflictPayload(
  result: Extract<NoteWriteResult, { ok: false }>,
  playerId: string,
  asJudge: boolean,
) {
  const note = result.note;
  if (!note) {
    return {
      ok: false as const,
      error: result.error,
      revision: result.revision,
    };
  }
  return {
    ok: false as const,
    error: result.error,
    revision: result.revision ?? note.revision,
    note: noteResponse(note, playerId, asJudge),
  };
}

export function createNotesRouter(
  env: AppEnv,
  db: AppDatabase,
  events: NoteEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const notes = listVisibleNotes(db, playerId, asJudge).map((n) => ({
      ...n,
      ownedByMe: n.ownerId === playerId,
      canEdit: canEditNote(n, playerId, asJudge),
    }));
    res.json({
      ok: true,
      playerId,
      isJudge: asJudge,
      notes,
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
    const visibility: NoteVisibility =
      parseVisibility(body.visibility) ?? "private";
    const note = createNote(db, playerId, name, ownerName, visibility);
    events.broadcastNote?.({
      type: "note.created",
      note: summaryForBroadcast(note, false),
    });
    res.status(201).json({
      ok: true,
      note: noteResponse(note, playerId, isJudgeSession(req.session)),
    });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const note = getNote(db, id);
    if (!note) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (!canViewNote(note, playerId, asJudge)) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }
    res.json({
      ok: true,
      note: noteResponse(note, playerId, asJudge),
    });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedRevision = readExpectedRevision(body);

    if (typeof body.archived === "boolean") {
      const result = setNoteArchived(db, id, playerId, body.archived, {
        asJudge,
        expectedRevision,
        requireRevision: false,
      });
      if (!result.ok) {
        res
          .status(writeStatus(result))
          .json(
            result.error === REVISION_CONFLICT
              ? conflictPayload(result, playerId, asJudge)
              : { ok: false, error: result.error },
          );
        return;
      }
      events.broadcastNote?.({
        type: "note.updated",
        note: summaryForBroadcast(result.note, true),
      });
      res.json({
        ok: true,
        note: noteResponse(result.note, playerId, asJudge),
      });
      return;
    }

    const result = updateNote(db, id, playerId, body, {
      asJudge,
      expectedRevision,
      requireRevision: true,
    });
    if (!result.ok) {
      res
        .status(writeStatus(result))
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
      return;
    }

    events.broadcastNote?.({
      type: "note.updated",
      note: summaryForBroadcast(result.note, true),
    });
    res.json({
      ok: true,
      note: noteResponse(result.note, playerId, asJudge),
    });
  });

  router.delete("/:id", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const result = deleteNote(db, id);
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastNote?.({
      type: "note.deleted",
      noteId: id,
    });
    res.json({ ok: true, id });
  });

  return router;
}
