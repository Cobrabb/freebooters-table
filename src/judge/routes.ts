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
  setInheritanceClaimed,
  touchOwnerName,
  transferSeatOwnership,
} from "../characters/store.js";
import { touchNoteOwnerName } from "../notes/store.js";
import { touchWhiteboardOwnerName } from "../whiteboards/store.js";

export type JudgeEventSink = {
  /** Live presence rename for a connected ft_player id. */
  setPlayerDisplayName?: (playerId: string, displayName: string) => boolean;
  broadcastCharacter?: (payload: unknown) => void;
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

  return router;
}
