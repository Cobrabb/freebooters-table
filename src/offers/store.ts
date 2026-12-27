import type { AppDatabase } from "../db/client.js";
import { nextRevision } from "../db/revision.js";
import {
  getCharacter,
  type CharacterRow,
} from "../characters/store.js";
import { isJudgeOwner } from "../judge/owners.js";
import { tracked, type Args } from "../history/log.js";

export type ActiveOffer = {
  playerId: string;
  characterIds: string[];
  createdAt: string;
};

export type OfferWriteResult =
  | { ok: true; offer: ActiveOffer | null; character?: CharacterRow }
  | { ok: false; error: string };

function offerableJudgeSheets(db: AppDatabase): CharacterRow[] {
  const rows = db
    .prepare(
      `SELECT id FROM characters
       WHERE offerable = 1 AND archived = 0 AND dead = 0
       ORDER BY updated_at DESC`,
    )
    .all() as Array<{ id: string }>;
  const out: CharacterRow[] = [];
  for (const row of rows) {
    const character = getCharacter(db, row.id);
    if (!character) continue;
    if (!isJudgeOwner(db, character.ownerId)) continue;
    out.push(character);
  }
  return out;
}

export function listOfferableSheets(db: AppDatabase): CharacterRow[] {
  return offerableJudgeSheets(db);
}

export function getActiveOffer(db: AppDatabase): ActiveOffer | null {
  const row = db
    .prepare(
      `SELECT player_id, created_at FROM sheet_offer WHERE id = 1`,
    )
    .get() as { player_id: string; created_at: string } | undefined;
  if (!row) return null;
  const items = db
    .prepare(`SELECT character_id FROM sheet_offer_items`)
    .all() as Array<{ character_id: string }>;
  const characterIds: string[] = [];
  for (const item of items) {
    const character = getCharacter(db, item.character_id);
    if (!character) continue;
    if (!isJudgeOwner(db, character.ownerId)) continue;
    characterIds.push(character.id);
  }
  if (characterIds.length === 0) {
    clearOffer(db);
    return null;
  }
  return {
    playerId: row.player_id,
    characterIds,
    createdAt: row.created_at,
  };
}

export function isCharacterOfferedTo(
  db: AppDatabase,
  playerId: string,
  characterId: string,
): boolean {
  const offer = getActiveOffer(db);
  if (!offer) return false;
  if (offer.playerId !== playerId) return false;
  return offer.characterIds.includes(characterId);
}

export function clearOffer(db: AppDatabase): void {
  db.prepare(`DELETE FROM sheet_offer_items`).run();
  db.prepare(`DELETE FROM sheet_offer`).run();
}

export function removeOfferItem(db: AppDatabase, characterId: string): void {
  db.prepare(`DELETE FROM sheet_offer_items WHERE character_id = ?`).run(
    characterId,
  );
  const remaining = db
    .prepare(`SELECT character_id FROM sheet_offer_items LIMIT 1`)
    .get() as { character_id: string } | undefined;
  if (!remaining) clearOffer(db);
}

function setCharacterOfferableUntracked(
  db: AppDatabase,
  characterId: string,
  offerable: boolean,
): OfferWriteResult {
  const character = getCharacter(db, characterId);
  if (!character) return { ok: false, error: "not_found" };
  if (!isJudgeOwner(db, character.ownerId)) {
    return { ok: false, error: "not_judge_sheet" };
  }
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE characters
     SET offerable = ?, updated_at = ?, revision = ?
     WHERE id = ?`,
  ).run(
    offerable ? 1 : 0,
    now,
    nextRevision(character.revision),
    characterId,
  );
  if (!offerable) removeOfferItem(db, characterId);
  return { ok: true, offer: getActiveOffer(db), character: getCharacter(db, characterId)! };
}

export function offerAvailableSheets(
  db: AppDatabase,
  playerId: string,
): OfferWriteResult {
  const target = String(playerId || "").trim();
  if (!target) return { ok: false, error: "bad_owner" };
  if (isJudgeOwner(db, target)) return { ok: false, error: "cannot_offer_judge" };
  const tx = db.transaction((): OfferWriteResult => {
    if (getActiveOffer(db)) return { ok: false, error: "offer_active" };
    const sheets = offerableJudgeSheets(db);
    if (sheets.length === 0) return { ok: false, error: "no_sheets" };
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO sheet_offer (id, player_id, created_at) VALUES (1, ?, ?)`,
    ).run(target, now);
    const insert = db.prepare(
      `INSERT INTO sheet_offer_items (character_id) VALUES (?)`,
    );
    for (const sheet of sheets) insert.run(sheet.id);
    return { ok: true, offer: getActiveOffer(db) };
  });
  return tx.immediate();
}

export function cancelOffer(db: AppDatabase): OfferWriteResult {
  const tx = db.transaction((): OfferWriteResult => {
    clearOffer(db);
    return { ok: true, offer: null };
  });
  return tx.immediate();
}

function takeOfferedSheetUntracked(
  db: AppDatabase,
  playerId: string,
  characterId: string,
  ownerName: string,
): OfferWriteResult {
  const label = ownerName.trim().slice(0, 32) || "Player";
  const tx = db.transaction((): OfferWriteResult => {
    const offer = getActiveOffer(db);
    if (!offer || offer.playerId !== playerId) {
      return { ok: false, error: "no_offer" };
    }
    if (!offer.characterIds.includes(characterId)) {
      return { ok: false, error: "not_offered" };
    }
    const character = getCharacter(db, characterId);
    if (!character) return { ok: false, error: "not_found" };
    if (!isJudgeOwner(db, character.ownerId)) {
      return { ok: false, error: "not_judge_sheet" };
    }
    const now = new Date().toISOString();
    const moved = db
      .prepare(
        `UPDATE characters
         SET owner_id = ?, owner_name = ?, offerable = 0, updated_at = ?, revision = ?
         WHERE id = ? AND owner_id = ?`,
      )
      .run(
        playerId,
        label,
        now,
        nextRevision(character.revision),
        characterId,
        character.ownerId,
      );
    if (moved.changes !== 1) {
      return { ok: false, error: "not_judge_sheet" };
    }
    clearOffer(db);
    return {
      ok: true,
      offer: null,
      character: getCharacter(db, characterId)!,
    };
  });
  return tx.immediate();
}

export function setCharacterOfferable(
  ...args: Args<typeof setCharacterOfferableUntracked>
): OfferWriteResult {
  return tracked(args[0], "character", args[1], "offerable", () =>
    setCharacterOfferableUntracked(...args),
  );
}

export function takeOfferedSheet(...args: Args<typeof takeOfferedSheetUntracked>): OfferWriteResult {
  return tracked(args[0], "character", args[2], "owner", () => takeOfferedSheetUntracked(...args));
}
