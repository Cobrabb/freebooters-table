import type { AppDatabase } from "../db/client.js";
import { claimInheritance, createCharacter, updateCharacter } from "../characters/store.js";
import { buildCharacterDocument } from "./engine.js";
import { getChargenSession, saveChargenSession } from "./store.js";

export class FinalizationError extends Error {
  constructor(code: "not_found" | "already_committed" | "incomplete" | "inheritance_unavailable") {
    super(code);
  }
}

/** Throw on every failed write so SQLite rolls back the sheet, inheritance and history together. */
export function finalizeCharacterCreation(
  db: AppDatabase, sessionId: string, playerId: string, ownerName: string,
) {
  return db.transaction(() => {
    const session = getChargenSession(db, sessionId);
    if (!session || session.ownerId !== playerId) throw new FinalizationError("not_found");
    if (session.characterId) throw new FinalizationError("already_committed");
    const { state } = session;
    if (state.current !== "done" || !state.name || !state.abilities || !state.class) {
      throw new FinalizationError("incomplete");
    }

    const document = buildCharacterDocument(state);
    if (state.inheritance) {
      const claim = claimInheritance(db, state.inheritance.characterId, playerId);
      if (!claim.ok) throw new FinalizationError("inheritance_unavailable");
    }

    const sheet = createCharacter(db, playerId, document.character_name, ownerName);
    const updated = updateCharacter(db, sheet.id, playerId, document, {
      expectedRevision: sheet.revision,
      serverCreatedGear: true,
    });
    if (!updated.ok) throw new Error("Could not populate generated sheet");
    const saved = saveChargenSession(db, sessionId, playerId, state, sheet.id);
    if (saved?.characterId !== sheet.id) throw new Error("Could not link generated sheet");
    return updated.character;
  }).immediate();
}
