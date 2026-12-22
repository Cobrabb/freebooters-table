import type { AppDatabase } from "../db/client.js";
import { isCharacterOfferedTo } from "../offers/store.js";
import { isJudgeOwner } from "../judge/owners.js";

export function canViewCharacter(
  db: AppDatabase,
  character: { id: string; ownerId: string },
  playerId: string,
  asJudge: boolean,
): boolean {
  if (asJudge) return true;
  if (character.ownerId === playerId) return true;
  if (!isJudgeOwner(db, character.ownerId)) return true;
  return isCharacterOfferedTo(db, playerId, character.id);
}
