import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  claimInheritance,
  createCharacter,
  findInheritanceOffer,
  updateCharacter,
} from "../characters/store.js";
import {
  buildCharacterDocument,
  chooseStep,
  decisionHistory,
  emptyChargenState,
  rollStep,
  stepView,
  type LockedRoll,
} from "./engine.js";
import {
  createChargenSession,
  deleteChargenSession,
  getChargenSession,
  saveChargenSession,
} from "./store.js";

export type ChargenEventSink = {
  broadcastRoll?: (event: {
    roller: string;
    rollerId: string;
    formula: string;
    results: number[];
    faces?: { sides: number; value: number }[];
    modifier?: number;
    total: number;
    context?: string;
  }) => void;
  broadcastCharacter?: (payload: unknown) => void;
};

function publicSession(row: NonNullable<ReturnType<typeof getChargenSession>>) {
  return {
    id: row.id,
    ownerId: row.ownerId,
    characterId: row.characterId,
    current: row.state.current,
    step: stepView(row.state),
    history: decisionHistory(row.state),
    state: row.state,
    updatedAt: row.updatedAt,
  };
}

function emitRolls(
  events: ChargenEventSink,
  roller: string,
  rolls: LockedRoll[],
  context: string,
) {
  for (const roll of rolls) {
    events.broadcastRoll?.({
      roller,
      rollerId: "chargen",
      formula: roll.formula,
      results: roll.results,
      faces: roll.faces,
      modifier: roll.modifier ?? 0,
      total: roll.total,
      context,
    });
  }
}

export function createChargenRouter(
  env: AppEnv,
  db: AppDatabase,
  events: ChargenEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.post("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const offer = findInheritanceOffer(db, playerId);
    const initial = emptyChargenState(offer);
    const session = createChargenSession(db, playerId, initial);
    res.status(201).json({ ok: true, session: publicSession(session) });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const session = getChargenSession(db, id);
    if (!session || session.ownerId !== playerId) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    res.json({ ok: true, session: publicSession(session) });
  });

  router.post("/:id/choose", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const session = getChargenSession(db, id);
    if (!session || session.ownerId !== playerId) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (session.characterId) {
      res.status(409).json({ ok: false, error: "already_committed" });
      return;
    }
    try {
      const next = chooseStep(session.state, (req.body ?? {}) as Record<string, unknown>);
      const saved = saveChargenSession(db, id, playerId, next);
      res.json({ ok: true, session: publicSession(saved!) });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "choose_failed",
      });
    }
  });

  router.post("/:id/roll", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const session = getChargenSession(db, id);
    if (!session || session.ownerId !== playerId) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (session.characterId) {
      res.status(409).json({ ok: false, error: "already_committed" });
      return;
    }
    const rollerName =
      typeof (req.body as { displayName?: unknown })?.displayName === "string"
        ? String((req.body as { displayName: string }).displayName).slice(0, 32)
        : "Freebooter";
    try {
      const outcome = rollStep(
        session.state,
        (req.body ?? {}) as Record<string, unknown>,
      );
      emitRolls(events, rollerName, outcome.broadcasts, outcome.context);
      const saved = saveChargenSession(db, id, playerId, outcome.state);
      res.json({
        ok: true,
        session: publicSession(saved!),
        rolls: outcome.broadcasts,
        context: outcome.context,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "roll_failed",
      });
    }
  });

  router.delete("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const result = deleteChargenSession(db, id, playerId);
    if (!result.ok) {
      const status = result.error === "already_committed" ? 409 : 404;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, abandoned: true });
  });

  router.post("/:id/commit", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const session = getChargenSession(db, id);
    if (!session || session.ownerId !== playerId) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (session.characterId) {
      res.status(409).json({ ok: false, error: "already_committed" });
      return;
    }
    if (session.state.current !== "done" || !session.state.name) {
      res.status(400).json({ ok: false, error: "incomplete" });
      return;
    }
    try {
      const document = buildCharacterDocument(session.state);
      const ownerName =
        typeof (req.body as { ownerName?: unknown })?.ownerName === "string"
          ? String((req.body as { ownerName: string }).ownerName)
          : "Player";
      const character = createCharacter(
        db,
        playerId,
        document.character_name,
        ownerName,
      );
      const updated = updateCharacter(db, character.id, playerId, document, {
        expectedRevision: character.revision,
      });
      if (!updated.ok) {
        res.status(500).json({ ok: false, error: "commit_failed" });
        return;
      }
      if (session.state.inheritance?.characterId) {
        claimInheritance(db, session.state.inheritance.characterId, playerId);
      }
      saveChargenSession(db, id, playerId, session.state, character.id);
      events.broadcastCharacter?.({
        type: "character.created",
        character: {
          id: updated.character.id,
          ownerId: updated.character.ownerId,
          ownerName: updated.character.ownerName,
          name: updated.character.name,
          class: updated.character.document.class,
          level: updated.character.document.level,
          archived: updated.character.archived,
          revision: updated.character.revision,
          updatedAt: updated.character.updatedAt,
        },
      });
      res.status(201).json({
        ok: true,
        character: { ...updated.character, ownedByMe: true },
        sessionId: id,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "commit_failed",
      });
    }
  });

  return router;
}
