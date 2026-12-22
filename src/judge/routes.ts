import { Router } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireJudge, type AuthedRequest } from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  getCharacter,
  listCharacters,
  setCharacterOwner,
  setInheritanceClaimed,
  touchOwnerName,
  transferSeatOwnership,
} from "../characters/store.js";
import {
  getNote,
  setNoteOwner,
  touchNoteOwnerName,
} from "../notes/store.js";
import {
  getWhiteboard,
  setWhiteboardOwner,
  touchWhiteboardOwnerName,
} from "../whiteboards/store.js";
import { isJudgeOwner, rememberJudgeOwner } from "./owners.js";
import {
  getActiveOffer,
  listOfferableSheets,
  offerAvailableSheets,
  cancelOffer,
} from "../offers/store.js";
import { removeOfferItem } from "../offers/store.js";
import { combinePublicRolls, type PublicRollPart } from "../dice/feed.js";
import { parseFormula, rollDice } from "../dice/roll.js";
import {
  MAX_TREASURE_AMOUNT,
  rollTreasure,
  type TreasureColumn,
} from "../treasure/booty.js";
import { generateDungeon } from "../dungeon/generate.js";
import { MAX_UNIQUE_AREAS, ORIGINS, type OriginId } from "../dungeon/tables.js";
import { generateCreature } from "../creature/generate.js";
import {
  CATEGORIES,
  SIZES,
  type CreatureCategory,
  type CreatureSize,
} from "../creature/tables.js";

export type JudgeEventSink = {
  /** Live presence rename for a connected ft_player id. */
  setPlayerDisplayName?: (playerId: string, displayName: string) => boolean;
  broadcastCharacter?: (payload: unknown) => void;
  broadcastNote?: (payload: unknown) => void;
  broadcastWhiteboard?: (payload: unknown) => void;
  broadcastOffer?: (payload: unknown) => void;
  /** Public dice only. Treasure lines stay on the judge's HTTP response. */
  broadcastRoll?: (event: {
    roller: string;
    rollerId: string;
    formula: string;
    results: number[];
    faces?: { sides: number; value: number }[];
    modifier?: number;
    total: number;
    parts?: PublicRollPart[];
  }) => void;
};

/**
 * Judge-only tools: SQLite backup download + seat takeover + player edits.
 * Character edit/archive/delete and suggestion moderation live on their routers
 * but also require judge sessions where noted.
 */
export function createJudgeRouter(
  env: AppEnv,
  db: AppDatabase,
  events: JudgeEventSink = {},
): Router {
  const router = Router();
  router.use(requireJudge(env, db));
  router.use((req: AuthedRequest, res, next) => {
    rememberJudgeOwner(db, resolvePlayerId(req, res, env));
    next();
  });

  /**
   * Cookie-clear reconnect: move a disconnected player's sheets onto a
   * connected player's ft_player id.
   * Body: { fromOwnerId, toOwnerId, toOwnerName? }
   * Judge cannot transfer their own seat / sheets (Slice M).
   */
  router.post("/takeover-seat", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fromOwnerId =
      typeof body.fromOwnerId === "string" ? body.fromOwnerId.trim() : "";
    const toOwnerId =
      typeof body.toOwnerId === "string" ? body.toOwnerId.trim() : "";
    const toOwnerName =
      typeof body.toOwnerName === "string" ? body.toOwnerName : undefined;
    if (!fromOwnerId || !toOwnerId) {
      res.status(400).json({ ok: false, error: "bad_owner" });
      return;
    }
    const judgePlayerId = resolvePlayerId(req, res, env);
    if (fromOwnerId === judgePlayerId) {
      res.status(400).json({ ok: false, error: "cannot_transfer_own_seat" });
      return;
    }
    const result = transferSeatOwnership(db, fromOwnerId, toOwnerId, toOwnerName, {
      forbidFromOwnerId: judgePlayerId,
    });
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, moved: result.moved, fromOwnerId, toOwnerId });
  });

  /**
   * Edit player-level properties (display name + dead-sheet inheritance flags).
   * Body: {
   *   ownerId: string,
   *   displayName?: string,
   *   inheritance?: { characterId: string, claimed: boolean }[]
   * }
   */
  router.post("/player", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const ownerId =
      typeof body.ownerId === "string" ? body.ownerId.trim() : "";
    if (!ownerId) {
      res.status(400).json({ ok: false, error: "bad_owner" });
      return;
    }

    let displayName: string | undefined;
    if (typeof body.displayName === "string") {
      displayName = body.displayName.trim().slice(0, 32);
      if (!displayName) {
        res.status(400).json({ ok: false, error: "bad_display_name" });
        return;
      }
      touchOwnerName(db, ownerId, displayName);
      touchNoteOwnerName(db, ownerId, displayName);
      touchWhiteboardOwnerName(db, ownerId, displayName);
      events.setPlayerDisplayName?.(ownerId, displayName);
    }

    const updatedById = new Map<string, Record<string, unknown>>();
    const inheritanceRaw = body.inheritance;
    if (Array.isArray(inheritanceRaw)) {
      for (const entry of inheritanceRaw) {
        if (!entry || typeof entry !== "object") continue;
        const row = entry as Record<string, unknown>;
        const characterId =
          typeof row.characterId === "string" ? row.characterId.trim() : "";
        if (!characterId || typeof row.claimed !== "boolean") continue;
        const existing = getCharacter(db, characterId);
        if (!existing || existing.ownerId !== ownerId) {
          res.status(400).json({ ok: false, error: "bad_inheritance" });
          return;
        }
        const result = setInheritanceClaimed(db, characterId, row.claimed, {
          asJudge: true,
        });
        if (!result.ok) {
          res.status(400).json({ ok: false, error: result.error });
          return;
        }
        const summary = {
          id: result.character.id,
          ownerId: result.character.ownerId,
          ownerName: result.character.ownerName,
          name: result.character.name,
          class: result.character.document.class,
          level: result.character.document.level,
          archived: !!result.character.archived || !!result.character.dead,
          dead: !!result.character.dead,
          inheritanceClaimed: !!result.character.inheritanceClaimed,
          stash: Math.max(
            0,
            Math.min(
              100,
              Math.floor(
                Number(result.character.document.silver_in_stash) || 0,
              ),
            ),
          ),
          revision: result.character.revision,
          updatedAt: result.character.updatedAt,
          document: result.character.document,
        };
        updatedById.set(summary.id, summary);
      }
    }

    // Roster name refresh for all sheets on this seat after a display-name edit.
    if (displayName) {
      for (const summary of listCharacters(db)) {
        if (summary.ownerId !== ownerId) continue;
        if (updatedById.has(summary.id)) {
          updatedById.get(summary.id)!.ownerName = displayName;
          continue;
        }
        updatedById.set(summary.id, {
          ...summary,
          ownerName: displayName,
        });
      }
    }

    const updatedCharacters = [...updatedById.values()];
    for (const character of updatedCharacters) {
      events.broadcastCharacter?.({
        type: "character.updated",
        character,
      });
    }

    res.json({
      ok: true,
      ownerId,
      displayName: displayName ?? undefined,
      characters: updatedCharacters,
    });
  });

  /**
   * Roll treasure. Dice are broadcast on the public roll path.
   * The item list is returned only to this judge request.
   * Body: { damage, amount, wealthy?, column: "inherent" | "owned", displayName? }
   */
  router.post("/treasure", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const damage = typeof body.damage === "string" ? body.damage : "";
    if (!parseFormula(damage)) {
      res.status(400).json({ ok: false, error: "bad_damage" });
      return;
    }
    if (
      typeof body.amount !== "number" ||
      !Number.isInteger(body.amount) ||
      !Number.isSafeInteger(body.amount)
    ) {
      res.status(400).json({ ok: false, error: "bad_amount" });
      return;
    }
    if (body.amount > MAX_TREASURE_AMOUNT) {
      res.status(400).json({ ok: false, error: "amount_too_large" });
      return;
    }
    const column: TreasureColumn | null =
      body.column === "inherent" || body.column === "owned" ? body.column : null;
    if (!column) {
      res.status(400).json({ ok: false, error: "bad_column" });
      return;
    }
    if (body.wealthy !== undefined && typeof body.wealthy !== "boolean") {
      res.status(400).json({ ok: false, error: "bad_wealthy" });
      return;
    }

    const playerId = resolvePlayerId(req, res, env);
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : "Judge";

    const published: PublicRollPart[] = [];
    try {
      const outcome = rollTreasure({
        damage,
        amount: body.amount,
        wealthy: body.wealthy === true,
        column,
        roll(formula) {
          const spec = parseFormula(formula);
          if (!spec) throw new Error(`bad_formula:${formula}`);
          const rolled = rollDice(spec);
          published.push({
            formula: rolled.formula,
            results: rolled.results,
            faces: rolled.faces,
            modifier: rolled.modifier,
            total: rolled.total,
          });
          return rolled;
        },
      });
      publishTableRolls(events, displayName, playerId, published);
      res.json({ ok: true, lines: outcome.lines });
    } catch {
      publishTableRolls(events, displayName, playerId, published);
      res.status(400).json({ ok: false, error: "roll_failed" });
    }
  });

  /**
   * Generate a dungeon. Dice are broadcast on the public roll path.
   * The dungeon listing is returned only to this judge request.
   * Body: { origin, uniqueAreas, displayName? }
   */
  router.post("/dungeon", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const origin = typeof body.origin === "string" ? body.origin : "";
    if (!ORIGINS.some((entry) => entry.id === origin)) {
      res.status(400).json({ ok: false, error: "bad_origin" });
      return;
    }
    if (
      typeof body.uniqueAreas !== "number" ||
      !Number.isInteger(body.uniqueAreas) ||
      !Number.isSafeInteger(body.uniqueAreas)
    ) {
      res.status(400).json({ ok: false, error: "bad_unique_areas" });
      return;
    }
    if (body.uniqueAreas < 1 || body.uniqueAreas > MAX_UNIQUE_AREAS) {
      res.status(400).json({ ok: false, error: "bad_unique_areas" });
      return;
    }

    const playerId = resolvePlayerId(req, res, env);
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : "Judge";

    const published: PublicRollPart[] = [];
    try {
      const dungeon = generateDungeon({
        origin: origin as OriginId,
        uniqueAreas: body.uniqueAreas,
        roll(formula) {
          const spec = parseFormula(formula);
          if (!spec) throw new Error(`bad_formula:${formula}`);
          const rolled = rollDice(spec);
          published.push({
            formula: rolled.formula,
            results: rolled.results,
            faces: rolled.faces,
            modifier: rolled.modifier,
            total: rolled.total,
          });
          return rolled;
        },
      });
      publishTableRolls(events, displayName, playerId, published);
      res.json({ ok: true, dungeon });
    } catch {
      publishTableRolls(events, displayName, playerId, published);
      res.status(400).json({ ok: false, error: "roll_failed" });
    }
  });

  /**
   * Generate a creature. Dice are broadcast on the public roll path.
   * The creature listing is returned only to this judge request.
   * Body: { name?, category?, size?, wild?, safety?, displayName? }
   */
  router.post("/creature", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const categoryRaw = typeof body.category === "string" ? body.category : "roll";
    const category =
      categoryRaw === "roll" || CATEGORIES.includes(categoryRaw as CreatureCategory)
        ? (categoryRaw as CreatureCategory | "roll")
        : null;
    if (!category) {
      res.status(400).json({ ok: false, error: "bad_category" });
      return;
    }
    const sizeRaw = typeof body.size === "string" ? body.size : "roll";
    const size =
      sizeRaw === "roll" || SIZES.includes(sizeRaw as CreatureSize)
        ? (sizeRaw as CreatureSize | "roll")
        : null;
    if (!size) {
      res.status(400).json({ ok: false, error: "bad_size" });
      return;
    }
    if (body.wild !== undefined && typeof body.wild !== "boolean") {
      res.status(400).json({ ok: false, error: "bad_wild" });
      return;
    }
    const wild = body.wild === true;
    let safety = 0;
    if (body.safety !== undefined) {
      if (
        typeof body.safety !== "number" ||
        !Number.isInteger(body.safety) ||
        body.safety < -1 ||
        body.safety > 2
      ) {
        res.status(400).json({ ok: false, error: "bad_safety" });
        return;
      }
      safety = body.safety;
    }
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 48) : "";

    const playerId = resolvePlayerId(req, res, env);
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim()
        ? body.displayName.trim().slice(0, 32)
        : "Judge";

    const published: PublicRollPart[] = [];
    try {
      const creature = generateCreature({
        name,
        category,
        size,
        wild,
        safety,
        roll(formula) {
          const spec = parseFormula(formula);
          if (!spec) throw new Error(`bad_formula:${formula}`);
          const rolled = rollDice(spec);
          published.push({
            formula: rolled.formula,
            results: rolled.results,
            faces: rolled.faces,
            modifier: rolled.modifier,
            total: rolled.total,
          });
          return rolled;
        },
      });
      publishTableRolls(events, displayName, playerId, published);
      res.json({ ok: true, creature });
    } catch {
      publishTableRolls(events, displayName, playerId, published);
      res.status(400).json({ ok: false, error: "roll_failed" });
    }
  });

  router.get("/backup", async (_req: AuthedRequest, res) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `freebooters-backup-${stamp}.db`;
    const tmpPath = path.join(os.tmpdir(), `ft-backup-${process.pid}-${stamp}.db`);

    try {
      await db.backup(tmpPath);
    } catch {
      fs.unlink(tmpPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: "backup_failed" });
      }
      return;
    }
    res.setHeader("Content-Type", "application/vnd.sqlite3");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`,
    );
    const stream = fs.createReadStream(tmpPath);
    stream.on("close", () => {
      fs.unlink(tmpPath, () => {});
    });
    stream.on("error", () => {
      fs.unlink(tmpPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: "backup_failed" });
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });

  router.get("/offer", (req: AuthedRequest, res) => {
    const offer = getActiveOffer(db);
    const sheets = listOfferableSheets(db).map((c) => ({
      id: c.id,
      name: c.name,
      class: c.document.class,
      level: c.document.level,
    }));
    res.json({
      ok: true,
      sheets,
      offer: offer
        ? {
            playerId: offer.playerId,
            characterIds: offer.characterIds,
            createdAt: offer.createdAt,
          }
        : null,
      players: listOfferTargets(db),
    });
  });

  router.post("/offer", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const playerId =
      typeof body.playerId === "string" ? body.playerId.trim() : "";
    const result = offerAvailableSheets(db, playerId);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({ ok: true, offer: result.offer });
  });

  router.post("/offer/cancel", (_req: AuthedRequest, res) => {
    cancelOffer(db);
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({ ok: true, offer: null });
  });

  router.post("/seize", (req: AuthedRequest, res) => {
    const judgeId = resolvePlayerId(req, res, env);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = typeof body.kind === "string" ? body.kind : "";
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const ownerName =
      typeof body.ownerName === "string" && body.ownerName.trim()
        ? body.ownerName.trim()
        : "Judge";
    const currentOwnerId = documentOwnerId(db, kind, id);
    if (currentOwnerId && isJudgeOwner(db, currentOwnerId)) {
      res.json({ ok: true, kind, id });
      return;
    }
    const moved = transferDocument(db, kind, id, judgeId, ownerName);
    if (!moved.ok) {
      res
        .status(moved.error === "not_found" ? 404 : 400)
        .json({ ok: false, error: moved.error });
      return;
    }
    if (kind === "character") removeOfferItem(db, id);
    broadcastMoved(events, kind, moved.payload);
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({ ok: true, kind, id });
  });

  router.post("/grant", (req: AuthedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = typeof body.kind === "string" ? body.kind : "";
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const playerId =
      typeof body.playerId === "string" ? body.playerId.trim() : "";
    const ownerName =
      typeof body.ownerName === "string" ? body.ownerName : "Player";
    if (!playerId) {
      res.status(400).json({ ok: false, error: "bad_owner" });
      return;
    }
    if (isJudgeOwner(db, playerId)) {
      res.status(400).json({ ok: false, error: "cannot_grant_judge" });
      return;
    }
    const moved = transferDocument(db, kind, id, playerId, ownerName);
    if (!moved.ok) {
      res
        .status(moved.error === "not_found" ? 404 : 400)
        .json({ ok: false, error: moved.error });
      return;
    }
    if (kind === "character") removeOfferItem(db, id);
    broadcastMoved(events, kind, moved.payload);
    events.broadcastOffer?.({ type: "offer.updated" });
    res.json({ ok: true, kind, id, playerId });
  });

  return router;
}

function listOfferTargets(
  db: AppDatabase,
): Array<{ playerId: string; name: string }> {
  const names = new Map<string, string>();
  const add = (playerId: string, name: string) => {
    if (!playerId || isJudgeOwner(db, playerId)) return;
    if (!names.has(playerId)) names.set(playerId, name || "Player");
  };
  const chars = db
    .prepare(
      `SELECT owner_id, owner_name FROM characters ORDER BY updated_at DESC`,
    )
    .all() as Array<{ owner_id: string; owner_name: string }>;
  for (const row of chars) add(row.owner_id, row.owner_name);
  const notes = db
    .prepare(`SELECT owner_id, owner_name FROM notes ORDER BY updated_at DESC`)
    .all() as Array<{ owner_id: string; owner_name: string }>;
  for (const row of notes) add(row.owner_id, row.owner_name);
  const boards = db
    .prepare(
      `SELECT owner_id, owner_name FROM whiteboards ORDER BY updated_at DESC`,
    )
    .all() as Array<{ owner_id: string; owner_name: string }>;
  for (const row of boards) add(row.owner_id, row.owner_name);
  const sessions = db
    .prepare(
      `SELECT player_id FROM sessions
       WHERE role = 'player' AND player_id IS NOT NULL AND TRIM(player_id) != ''`,
    )
    .all() as Array<{ player_id: string }>;
  for (const row of sessions) add(row.player_id, names.get(row.player_id) || "Player");
  return [...names.entries()].map(([playerId, name]) => ({ playerId, name }));
}

function documentOwnerId(
  db: AppDatabase,
  kind: string,
  id: string,
): string | null {
  if (!id) return null;
  if (kind === "character") return getCharacter(db, id)?.ownerId ?? null;
  if (kind === "note") return getNote(db, id)?.ownerId ?? null;
  if (kind === "whiteboard") return getWhiteboard(db, id)?.ownerId ?? null;
  return null;
}

function transferDocument(
  db: AppDatabase,
  kind: string,
  id: string,
  ownerId: string,
  ownerName: string,
):
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; error: string } {
  if (!id) return { ok: false, error: "not_found" };
  if (kind === "character") {
    const result = setCharacterOwner(db, id, ownerId, ownerName);
    if (!result.ok) return result;
    const c = result.character;
    return {
      ok: true,
      payload: {
        id: c.id,
        ownerId: c.ownerId,
        ownerName: c.ownerName,
        name: c.name,
        class: c.document.class,
        level: c.document.level,
        archived: c.archived || c.dead,
        dead: c.dead,
        offerable: c.offerable,
        revision: c.revision,
        updatedAt: c.updatedAt,
        document: c.document,
      },
    };
  }
  if (kind === "note") {
    if (!getNote(db, id)) return { ok: false, error: "not_found" };
    const result = setNoteOwner(db, id, ownerId, ownerName);
    if (!result.ok) return result;
    const n = result.note;
    return {
      ok: true,
      payload: {
        id: n.id,
        ownerId: n.ownerId,
        ownerName: n.ownerName,
        name: n.name,
        visibility: n.visibility,
        archived: n.archived,
        revision: n.revision,
        updatedAt: n.updatedAt,
      },
    };
  }
  if (kind === "whiteboard") {
    if (!getWhiteboard(db, id)) return { ok: false, error: "not_found" };
    const result = setWhiteboardOwner(db, id, ownerId, ownerName);
    if (!result.ok) return result;
    const b = result.board;
    return {
      ok: true,
      payload: {
        id: b.id,
        ownerId: b.ownerId,
        ownerName: b.ownerName,
        name: b.name,
        visibility: b.visibility,
        archived: b.archived,
        revision: b.revision,
        updatedAt: b.updatedAt,
      },
    };
  }
  return { ok: false, error: "bad_kind" };
}

function broadcastMoved(
  events: JudgeEventSink,
  kind: string,
  payload: Record<string, unknown>,
): void {
  if (kind === "character") {
    events.broadcastCharacter?.({ type: "character.updated", character: payload });
    return;
  }
  if (kind === "note") {
    events.broadcastNote?.({ type: "note.updated", note: payload });
    return;
  }
  if (kind === "whiteboard") {
    events.broadcastWhiteboard?.({ type: "whiteboard.updated", board: payload });
  }
}

function publishTableRolls(
  events: JudgeEventSink,
  roller: string,
  rollerId: string,
  parts: PublicRollPart[],
): void {
  const combined = combinePublicRolls(parts);
  if (!combined) return;
  events.broadcastRoll?.({
    roller,
    rollerId,
    formula: combined.formula,
    results: combined.results,
    faces: combined.faces,
    modifier: combined.modifier,
    total: combined.total,
    parts: combined.parts,
  });
}
