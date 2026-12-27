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
  abilityMarksAtCap,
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
import { parseExpectedRevision, REVISION_CONFLICT } from "../db/revision.js";
import { stripPlayerLockedFields } from "./document.js";
import { bankStash } from "./stash.js";
import { canViewCharacter } from "./access.js";
import { isJudgeOwner, rememberJudgeOwner } from "../judge/owners.js";
import {
  isCharacterOfferedTo,
  setCharacterOfferable,
  takeOfferedSheet,
} from "../offers/store.js";
import {
  createCharacter,
  deleteCharacter,
  getCharacter,
  listCharacters,
  markCharacterDead,
  restoreDeadCharacter,
  setCharacterArchived,
  setInheritanceClaimed,
  touchOwnerName,
  updateCharacter,
  type CharacterRow,
  type CharacterWriteResult,
} from "./store.js";
import { recordDeath, removeLatestDeath } from "../deathLog/store.js";
import {
  publicDeathLogEntry,
  type DeathLogEventSink,
} from "../deathLog/routes.js";

export type CharacterEventSink = DeathLogEventSink & {
  broadcastCharacter?: (payload: unknown) => void;
  broadcastOffer?: (payload: unknown) => void;
};

export function summaryPayload(character: {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  document: { class: string; level: number; silver_in_stash?: number };
  archived: boolean;
  dead?: boolean;
  inheritanceClaimed?: boolean;
  offerable?: boolean;
  revision?: number;
  updatedAt: string;
}) {
  const dead = !!character.dead;
  return {
    id: character.id,
    ownerId: character.ownerId,
    ownerName: character.ownerName,
    name: character.name,
    class: character.document.class,
    level: character.document.level,
    archived: !!character.archived || dead,
    dead,
    inheritanceClaimed: !!character.inheritanceClaimed,
    offerable: !!character.offerable,
    stash: Math.max(
      0,
      Math.min(
        100,
        Math.floor(Number(character.document.silver_in_stash) || 0),
      ),
    ),
    revision: character.revision ?? 1,
    updatedAt: character.updatedAt,
  };
}

function writeStatus(result: CharacterWriteResult): number {
  if (result.ok) return 200;
  if (result.error === "not_found") return 404;
  if (result.error === "forbidden") return 403;
  if (result.error === "judge_required") return 403;
  if (result.error === REVISION_CONFLICT) return 409;
  return 400;
}

function conflictPayload(
  result: Extract<CharacterWriteResult, { ok: false }>,
  playerId: string,
  asJudge: boolean,
) {
  const character = result.character;
  if (!character) {
    return {
      ok: false as const,
      error: result.error,
      revision: result.revision,
    };
  }
  const ownedByMe = character.ownerId === playerId;
  return {
    ok: false as const,
    error: result.error,
    revision: result.revision ?? character.revision,
    character: {
      ...character,
      ownedByMe,
      canEdit: ownedByMe || asJudge,
    },
  };
}

function readExpectedRevision(body: Record<string, unknown>): number | undefined {
  return (
    parseExpectedRevision(body.expectedRevision) ??
    parseExpectedRevision(body.revision)
  );
}

function characterResponse(
  db: AppDatabase,
  character: CharacterRow,
  playerId: string,
  asJudge: boolean,
) {
  const ownedByMe = character.ownerId === playerId;
  const dead = !!character.dead;
  const offeredToMe = isCharacterOfferedTo(db, playerId, character.id);
  return {
    ...character,
    archived: !!character.archived || dead,
    dead,
    ownedByMe,
    canEdit: ownedByMe || asJudge,
    judgeOwned: isJudgeOwner(db, character.ownerId),
    offeredToMe,
    canTake: offeredToMe && !asJudge,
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
    if (asJudge) rememberJudgeOwner(db, playerId);
    const characters = listCharacters(db)
      .filter((c) => canViewCharacter(db, c, playerId, asJudge))
      .map((c) => {
        const ownedByMe = c.ownerId === playerId;
        const offeredToMe = isCharacterOfferedTo(db, playerId, c.id);
        return {
          ...c,
          ownedByMe,
          canEdit: ownedByMe || asJudge,
          judgeOwned: isJudgeOwner(db, c.ownerId),
          offeredToMe,
          canTake: offeredToMe && !asJudge,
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
    if (isJudgeSession(req.session)) rememberJudgeOwner(db, playerId);
    const character = createCharacter(db, playerId, name, ownerName);
    events.broadcastCharacter?.({
      type: "character.created",
      character: summaryPayload(character),
    });
    res.status(201).json({
      ok: true,
      character: characterResponse(db, character, playerId, isJudgeSession(req.session)),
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
      {
        asJudge,
        expectedRevision: readExpectedRevision(body),
        requireRevision: false,
      },
    );
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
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
      character: characterResponse(db, result.character, playerId, asJudge),
    });
  });

  /**
   * Player (or judge) sets ability-score mark count anytime.
   * Body: { ability: "strength", count: 0..5 }. Filling 5 clears marks and
   * raises permanent and temporary by 1. Judge sessions store the count
   * without raising the score. Marks are rejected at 18.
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
    if (abilityMarksAtCap(character.document, ability as AbilityScoreKey)) {
      res.status(400).json({ ok: false, error: "ability_at_max" });
      return;
    }

    const nextDoc = setAbilityMarkCount(
      character.document,
      ability as AbilityScoreKey,
      count,
      { raiseOnFill: !asJudge },
    );
    const result = updateCharacter(
      db,
      id,
      playerId,
      nextDoc as unknown as Record<string, unknown>,
      {
        asJudge,
        expectedRevision: readExpectedRevision(body),
        requireRevision: false,
      },
    );
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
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
      character: characterResponse(db, result.character, playerId, asJudge),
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

    const body = (req.body ?? {}) as Record<string, unknown>;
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
      {
        asJudge,
        expectedRevision: readExpectedRevision(body),
        requireRevision: true,
      },
    );
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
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
      retired: banked.retired,
      character: characterResponse(db, result.character, playerId, asJudge),
    });
  });

  /** Mark Dead (confirm client-side) → archive + dead flag for inheritance. */
  router.post("/:id/dead", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { result, death } = db.transaction(() => {
      const marked = markCharacterDead(db, id, playerId, {
        asJudge,
        expectedRevision: readExpectedRevision(body),
        requireRevision: false,
      });
      return {
        result: marked,
        death: marked.ok
          ? recordDeath(db, marked.character, {
              location: body.location,
              cause: body.cause,
            })
          : null,
      };
    })();
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
      return;
    }

    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        ...summaryPayload(result.character),
        document: result.character.document,
      },
    });
    if (death) {
      events.broadcastDeathLog?.({
        type: "deathlog.updated",
        entry: publicDeathLogEntry(death),
      });
    }

    res.json({
      ok: true,
      character: characterResponse(db, result.character, playerId, asJudge),
    });
  });

  /** Judge-only: un-dead + unarchive a freebooter (debug / player mistake). */
  router.post("/:id/restore", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    if (!asJudge) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = db.transaction(() => {
      const restored = restoreDeadCharacter(db, id, {
        asJudge: true,
        expectedRevision: readExpectedRevision(body),
        requireRevision: false,
      });
      if (restored.ok) removeLatestDeath(db, id);
      return restored;
    })();
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, true)
            : { ok: false, error: result.error },
        );
      return;
    }

    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        ...summaryPayload(result.character),
        document: result.character.document,
      },
    });
    events.broadcastDeathLog?.({ type: "deathlog.removed", characterId: id });

    res.json({
      ok: true,
      character: characterResponse(db, result.character, playerId, true),
    });
  });

  /** Judge: mark a judge-owned sheet available for offer, or not. */
  router.post("/:id/offerable", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    if (!asJudge) {
      res.status(403).json({ ok: false, error: "judge_required" });
      return;
    }
    rememberJudgeOwner(db, playerId);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.offerable !== "boolean") {
      res.status(400).json({ ok: false, error: "bad_offerable" });
      return;
    }
    const result = setCharacterOfferable(db, id, body.offerable);
    if (!result.ok) {
      res
        .status(result.error === "not_found" ? 404 : 400)
        .json({ ok: false, error: result.error });
      return;
    }
    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        ...summaryPayload(result.character!),
        document: result.character!.document,
      },
    });
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({
      ok: true,
      character: characterResponse(db, result.character!, playerId, true),
    });
  });

  /** Offered player takes control of one offered judge sheet. */
  router.post("/:id/take", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    if (asJudge) {
      res.status(403).json({ ok: false, error: "player_required" });
      return;
    }
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const ownerName =
      typeof body.ownerName === "string" ? body.ownerName : "Player";
    const result = takeOfferedSheet(db, playerId, id, ownerName);
    if (!result.ok) {
      const status =
        result.error === "not_found"
          ? 404
          : result.error === "no_offer" || result.error === "not_offered"
            ? 403
            : 400;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastCharacter?.({
      type: "character.updated",
      character: {
        ...summaryPayload(result.character!),
        document: result.character!.document,
      },
    });
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({
      ok: true,
      character: characterResponse(db, result.character!, playerId, false),
    });
  });

  router.get("/:id/level-up", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (!canViewCharacter(db, character, playerId, asJudge)) {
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
      favoredWeapons: doc.favored_weapons || [],
      expertise: doc.expertise || [],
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
      const choice =
        typeof body.choice === "string" ? body.choice : undefined;
      choices = { kind: "odd", moveId, choice };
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
      {
        asJudge,
        expectedRevision: readExpectedRevision(body),
        requireRevision: false,
      },
    );
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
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
      character: characterResponse(db, result.character, playerId, asJudge),
      levelUp: applied.result.summary,
    });
  });

  router.get("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    if (asJudge) rememberJudgeOwner(db, playerId);
    const id = String(req.params.id);
    const character = getCharacter(db, id);
    if (!character) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    if (!canViewCharacter(db, character, playerId, asJudge)) {
      res.status(404).json({ ok: false, error: "not_found" });
      return;
    }
    res.json({
      ok: true,
      character: characterResponse(db, character, playerId, asJudge),
    });
  });

  router.patch("/:id", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const asJudge = isJudgeSession(req.session);
    const id = String(req.params.id);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedRevision = readExpectedRevision(body);

    if (typeof body.archived === "boolean") {
      const result = setCharacterArchived(
        db,
        id,
        playerId,
        body.archived,
        {
          asJudge,
          expectedRevision,
          requireRevision: false,
        },
      );
      if (!result.ok) {
        const status = writeStatus(result);
        res
          .status(status)
          .json(
            result.error === REVISION_CONFLICT
              ? conflictPayload(result, playerId, asJudge)
              : { ok: false, error: result.error },
          );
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
        character: characterResponse(db, result.character, playerId, asJudge),
      });
      return;
    }

    if (typeof body.inheritanceClaimed === "boolean") {
      if (!asJudge) {
        res.status(403).json({ ok: false, error: "judge_required" });
        return;
      }
      const result = setInheritanceClaimed(db, id, body.inheritanceClaimed, {
        asJudge: true,
        expectedRevision,
        requireRevision: false,
      });
      if (!result.ok) {
        const status = writeStatus(result);
        res
          .status(status)
          .json(
            result.error === REVISION_CONFLICT
              ? conflictPayload(result, playerId, true)
              : { ok: false, error: result.error },
          );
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
        character: characterResponse(db, result.character, playerId, true),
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
      const {
        archived: _a,
        ownerName: _o,
        expectedRevision: _e,
        revision: _r,
        ...rest
      } = body;
      patch = rest;
    }

    // Players cannot PATCH class / heritage / hp_max / xp / level or class
    // feature choices (UI locks + server ignore). Judges may edit freely.
    // Level-up uses POST, not PATCH.
    if (!asJudge) {
      patch = stripPlayerLockedFields(patch);
    }

    const result = updateCharacter(db, id, playerId, patch, {
      asJudge,
      expectedRevision,
      requireRevision: true,
    });
    if (!result.ok) {
      const status = writeStatus(result);
      res
        .status(status)
        .json(
          result.error === REVISION_CONFLICT
            ? conflictPayload(result, playerId, asJudge)
            : { ok: false, error: result.error },
        );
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
      character: characterResponse(db, result.character, playerId, asJudge),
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
