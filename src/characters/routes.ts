import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  createCharacter,
  getCharacter,
  listCharacters,
  updateCharacter,
} from "./store.js";

export type CharacterEventSink = {
  broadcastCharacter?: (payload: unknown) => void;
};

export function createCharacterRouter(
  env: AppEnv,
  db: AppDatabase,
  events: CharacterEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  router.get("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const characters = listCharacters(db).map((c) => ({
      ...c,
      ownedByMe: c.ownerId === playerId,
    }));
    res.json({ ok: true, playerId, characters });
  });

  router.post("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const name =
      typeof (req.body as { name?: unknown })?.name === "string"
        ? (req.body as { name: string }).name
        : undefined;
    const character = createCharacter(db, playerId, name);
    events.broadcastCharacter?.({
      type: "character.created",
      character: {
        id: character.id,
        ownerId: character.ownerId,
        name: character.name,
        class: character.document.class,
        level: character.document.level,
        updatedAt: character.updatedAt,
      },
    });
    res.status(201).json({
      ok: true,
      character: {
        ...character,
        ownedByMe: true,
      },
    });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    res.json({
      ok: true,
      character: {
        ...character,
        ownedByMe: character.ownerId === playerId,
      },
    });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch =
      body.document && typeof body.document === "object"
        ? (body.document as Record<string, unknown>)
        : body;

    const result = updateCharacter(db, id, playerId, patch);
    if (!result.ok) {
      const status =
        result.error === "not_found"
          ? 404
          : result.error === "forbidden"
            ? 403
            : 400;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }

    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        id: result.character.id,
        ownerId: result.character.ownerId,
        name: result.character.name,
        class: result.character.document.class,
        level: result.character.document.level,
        updatedAt: result.character.updatedAt,
        document: result.character.document,
      },
    });

    res.json({
      ok: true,
      character: {
        ...result.character,
        ownedByMe: true,
      },
    });
  });

  return router;
}
