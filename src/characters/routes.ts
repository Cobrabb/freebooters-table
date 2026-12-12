import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  createCharacter,
  getCharacter,
  listCharacters,
  setCharacterArchived,
  touchOwnerName,
  updateCharacter,
} from "./store.js";

export type CharacterEventSink = {
  broadcastCharacter?: (payload: unknown) => void;
};

function summaryPayload(character: {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  document: { class: string; level: number };
  archived: boolean;
  updatedAt: string;
}) {
  return {
    id: character.id,
    ownerId: character.ownerId,
    ownerName: character.ownerName,
    name: character.name,
    class: character.document.class,
    level: character.document.level,
    archived: character.archived,
    updatedAt: character.updatedAt,
  };
}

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
    const body = (req.body ?? {}) as { name?: unknown; ownerName?: unknown };
    const name = typeof body.name === "string" ? body.name : undefined;
    const ownerName =
      typeof body.ownerName === "string" ? body.ownerName : "Player";
    const character = createCharacter(db, playerId, name, ownerName);
    events.broadcastCharacter?.({
      type: "character.created",
      character: summaryPayload(character),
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

    if (typeof body.archived === "boolean") {
      const result = setCharacterArchived(db, id, playerId, body.archived);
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
          ...summaryPayload(result.character),
          document: result.character.document,
        },
      });
      res.json({
        ok: true,
        character: { ...result.character, ownedByMe: true },
      });
      return;
    }

    if (typeof body.ownerName === "string") {
      touchOwnerName(db, playerId, body.ownerName);
    }

    let patch: Record<string, unknown>;
    if (body.document && typeof body.document === "object") {
      patch = body.document as Record<string, unknown>;
    } else {
      const { archived: _a, ownerName: _o, ...rest } = body;
      patch = rest;
    }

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
        ...summaryPayload(result.character),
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
