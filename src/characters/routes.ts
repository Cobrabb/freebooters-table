import { Router } from "express";
import { randomInt } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  ABILITY_SCORE_KEYS,
  applyLevelUp,
  availableAdvancedMoves,
  canLevelUp,
  levelUpKind,
  MARKABLE_ABILITIES,
  setAbilityMarkCount,
  type AbilityScoreKey,
  type LevelUpChoices,
  type MarkableAbility,
  xpThreshold,
} from "../playbooks/leveling.js";
import { stripPlayerLockedFields } from "./document.js";
import { bankStash } from "./stash.js";
import {
  createCharacter,
  deleteCharacter,
  getCharacter,
  listCharacters,
  markCharacterDead,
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
  document: { class: string; level: number; silver_in_stash?: number };
  archived: boolean;
  dead?: boolean;
  inheritanceClaimed?: boolean;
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
    dead: !!character.dead,
    inheritanceClaimed: !!character.inheritanceClaimed,
    stash: Math.max(
      0,
      Math.min(
        100,
        Math.floor(Number(character.document.silver_in_stash) || 0),
      ),
    ),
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
    const asJudge = isJudgeSession(req.session);
    const characters = listCharacters(db).map((c) => {
      const ownedByMe = c.ownerId === playerId;
      return {
        ...c,
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      };
    });
    res.json({
      ok: true,
      playerId,
      isJudge: asJudge,
      characters,
    });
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
        canEdit: true,
      },
    });
  });

  /**
   * Owner or judge awards XP without a free-form PATCH (xp is player-locked).
   * Body: { delta?: number } — defaults to +1; clamped to [0, 300].
   */
  router.post("/:id/xp", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (character.ownerId !== playerId && !asJudge) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDelta =
      body.delta === undefined || body.delta === null ? 1 : Number(body.delta);
    const delta = Math.floor(rawDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      res.status(400).json({ ok: false, error: "bad_delta" });
      return;
    }

    const current = Math.floor(Number(character.document.xp) || 0);
    const nextXp = Math.max(0, Math.min(300, current + delta));
    const result = updateCharacter(
      db,
      id,
      playerId,
      { xp: nextXp },
      { asJudge },
    );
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

    const ownedByMe = result.character.ownerId === playerId;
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
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  /**
   * Player (or judge) sets ability-score mark count anytime.
   * Body: { ability: "strength", count: 0..5 }. Filling 5 clears marks and
   * raises permanent and temporary by 1.
   */
  router.post("/:id/ability-marks", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (character.ownerId !== playerId && !asJudge) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const ability =
      typeof body.ability === "string" ? body.ability.trim().toLowerCase() : "";
    if (!ABILITY_SCORE_KEYS.includes(ability as AbilityScoreKey)) {
      res.status(400).json({ ok: false, error: "unknown_ability" });
      return;
    }
    const count = Math.floor(Number(body.count));
    if (!Number.isFinite(count) || count < 0 || count > 5) {
      res.status(400).json({ ok: false, error: "bad_count" });
      return;
    }

    const nextDoc = setAbilityMarkCount(
      character.document,
      ability as AbilityScoreKey,
      count,
    );
    const result = updateCharacter(
      db,
      id,
      playerId,
      nextDoc as unknown as Record<string, unknown>,
      { asJudge },
    );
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

    const ownedByMe = result.character.ownerId === playerId;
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
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  /**
   * Bank It: spend 100 silver on hand → +1 stash circle + 1 XP (soft sheet update).
   */
  router.post("/:id/stash", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (character.ownerId !== playerId && !asJudge) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }
    if (character.archived) {
      res.status(400).json({ ok: false, error: "archived" });
      return;
    }

    const banked = bankStash(character.document);
    if (!banked.ok) {
      res.status(400).json({ ok: false, error: banked.error });
      return;
    }

    const result = updateCharacter(
      db,
      id,
      playerId,
      {
        silver_on_hand: banked.document.silver_on_hand,
        silver_in_stash: banked.document.silver_in_stash,
        xp: banked.document.xp,
      },
      { asJudge },
    );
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

    const ownedByMe = result.character.ownerId === playerId;
    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        ...summaryPayload(result.character),
        document: result.character.document,
      },
    });

    res.json({
      ok: true,
      retired: banked.retired,
      character: {
        ...result.character,
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  /** Mark Dead (confirm client-side) → archive + dead flag for inheritance. */
  router.post("/:id/dead", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const result = markCharacterDead(db, id, playerId, { asJudge });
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

    const ownedByMe = result.character.ownerId === playerId;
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
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  router.get("/:id/level-up", (req: AuthedRequest, res) => {
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    const doc = character.document;
    const threshold = xpThreshold(doc.level);
    const xpEligible = canLevelUp(doc);
    const belowCap = doc.level < 20;
    // Judges may open Level Up for testing even without enough XP.
    const eligible = belowCap && (xpEligible || asJudge);
    const nextLevel = doc.level + 1;
    const kind = eligible ? levelUpKind(nextLevel) : null;
    res.json({
      ok: true,
      level: doc.level,
      xp: doc.xp,
      threshold,
      eligible,
      xpEligible,
      judgeBypass: asJudge && belowCap && !xpEligible,
      nextLevel: eligible ? nextLevel : null,
      kind,
      markableAbilities: MARKABLE_ABILITIES,
      moves: availableAdvancedMoves(doc, eligible ? nextLevel : doc.level),
      advancedMoves: doc.advanced_moves || [],
    });
  });

  router.post("/:id/level-up", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (character.ownerId !== playerId && !asJudge) {
      res.status(403).json({ ok: false, error: "forbidden" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = body.kind === "even" || body.kind === "odd" ? body.kind : null;
    if (!kind) {
      res.status(400).json({ ok: false, error: "bad_choices" });
      return;
    }

    let choices: LevelUpChoices;
    if (kind === "even") {
      const abilities = Array.isArray(body.abilities)
        ? body.abilities.map(String)
        : [];
      if (abilities.length !== 2) {
        res.status(400).json({ ok: false, error: "bad_choices" });
        return;
      }
      choices = {
        kind: "even",
        abilities: abilities as [MarkableAbility, MarkableAbility],
      };
    } else {
      const moveId = typeof body.moveId === "string" ? body.moveId : "";
      if (!moveId) {
        res.status(400).json({ ok: false, error: "bad_choices" });
        return;
      }
      choices = { kind: "odd", moveId };
    }

    const applied = applyLevelUp(
      character.document,
      choices,
      { rollDie: (sides) => randomInt(1, sides + 1) },
      { bypassXp: asJudge },
    );
    if (!applied.ok) {
      res.status(400).json({ ok: false, error: applied.error });
      return;
    }

    const result = updateCharacter(
      db,
      id,
      playerId,
      applied.result.document as unknown as Record<string, unknown>,
      { asJudge },
    );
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

    const ownedByMe = result.character.ownerId === playerId;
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
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
      levelUp: applied.result.summary,
    });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    const ownedByMe = character.ownerId === playerId;
    res.json({
      ok: true,
      character: {
        ...character,
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (typeof body.archived === "boolean") {
      const result = setCharacterArchived(
        db,
        id,
        playerId,
        body.archived,
        { asJudge },
      );
      if (!result.ok) {
        const status =
          result.error === "not_found"
            ? 404
            : result.error === "forbidden"
              ? 403
              : result.error === "judge_required"
                ? 403
                : 400;
        res.status(status).json({ ok: false, error: result.error });
        return;
      }
      const ownedByMe = result.character.ownerId === playerId;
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
          ownedByMe,
          canEdit: ownedByMe || asJudge,
        },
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

    // Players cannot PATCH class / heritage / hp_max / xp / level (UI locks +
    // server ignore). Judges may edit freely. Level-up uses POST, not PATCH.
    if (!asJudge) {
      patch = stripPlayerLockedFields(patch);
    }

    const result = updateCharacter(db, id, playerId, patch, { asJudge });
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

    const ownedByMe = result.character.ownerId === playerId;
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
        ownedByMe,
        canEdit: ownedByMe || asJudge,
      },
    });
  });

  /** Permanent delete — judge only. */
  router.delete("/:id", (req: AuthedRequest, res) => {
    if (!isJudgeSession(req.session)) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const result = deleteCharacter(db, id);
    if (!result.ok) {
      res.status(404).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastCharacter?.({
      type: "character.deleted",
      characterId: id,
    });
    res.json({ ok: true, id });
  });

  return router;
}
