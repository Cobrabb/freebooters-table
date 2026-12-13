import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  claimInheritance,
  createCharacter,
  findInheritanceOffer,
  getCharacter,
  listCharacters,
  markCharacterDead,
  restoreDeadCharacter,
  setCharacterArchived,
  setInheritanceClaimed,
  transferSeatOwnership,
  updateCharacter,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-archive-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

const ownerA = "player_aaaaaaaaaaaaaaaa";
const ownerB = "player_bbbbbbbbbbbbbbbb";

const living = createCharacter(db, ownerA, "Alive", "Ada");
assert.equal(living.archived, false);
assert.equal(living.dead, false);

const archived = setCharacterArchived(db, living.id, ownerA, true);
assert.equal(archived.ok, true);

// Owner cannot unarchive
const ownerRestore = setCharacterArchived(db, living.id, ownerA, false);
assert.equal(ownerRestore.ok, false);
if (!ownerRestore.ok) assert.equal(ownerRestore.error, "judge_required");

// Judge can unarchive
const judgeRestore = setCharacterArchived(db, living.id, ownerA, false, {
  asJudge: true,
});
assert.equal(judgeRestore.ok, true);
if (judgeRestore.ok) assert.equal(judgeRestore.character.archived, false);

// Stash then die → inheritance offer
const doomed = createCharacter(db, ownerA, "Doomed", "Ada");
const doomedFresh = getCharacter(db, doomed.id);
assert.ok(doomedFresh);
const stashed = updateCharacter(
  db,
  doomed.id,
  ownerA,
  {
    silver_in_stash: 5,
    silver_on_hand: 0,
  },
  { expectedRevision: doomedFresh!.revision },
);
assert.equal(stashed.ok, true);

assert.equal(findInheritanceOffer(db, ownerA), null);

const dead = markCharacterDead(db, doomed.id, ownerA);
assert.equal(dead.ok, true);
if (dead.ok) {
  assert.equal(dead.character.dead, true);
  assert.equal(dead.character.archived, true);
  assert.equal(dead.character.inheritanceClaimed, false);
}

const offer = findInheritanceOffer(db, ownerA);
assert.ok(offer);
assert.equal(offer?.characterId, doomed.id);
assert.equal(offer?.stash, 5);

const claimed = claimInheritance(db, doomed.id, ownerA);
assert.equal(claimed.ok, true);
assert.equal(findInheritanceOffer(db, ownerA), null);

// Dead freebooters stay archived via normal unarchive
const deadUnarchive = setCharacterArchived(db, doomed.id, ownerA, false, {
  asJudge: true,
});
assert.equal(deadUnarchive.ok, false);
if (!deadUnarchive.ok) assert.equal(deadUnarchive.error, "dead");
const stillDead = getCharacter(db, doomed.id);
assert.equal(stillDead?.dead, true);
assert.equal(stillDead?.archived, true);

// Roster summary always reports dead sheets as archived
const listed = listCharacters(db).find((c) => c.id === doomed.id);
assert.ok(listed);
assert.equal(listed?.dead, true);
assert.equal(listed?.archived, true);

// Non-judge cannot restore dead
const playerRestore = restoreDeadCharacter(db, doomed.id);
assert.equal(playerRestore.ok, false);
if (!playerRestore.ok) assert.equal(playerRestore.error, "judge_required");

// Judge can toggle inheritance claimed (mistake fix)
const unclaim = setInheritanceClaimed(db, doomed.id, false, { asJudge: true });
assert.equal(unclaim.ok, true);
if (unclaim.ok) assert.equal(unclaim.character.inheritanceClaimed, false);
assert.ok(findInheritanceOffer(db, ownerA));

const reclaim = setInheritanceClaimed(db, doomed.id, true, { asJudge: true });
assert.equal(reclaim.ok, true);
if (reclaim.ok) assert.equal(reclaim.character.inheritanceClaimed, true);
assert.equal(findInheritanceOffer(db, ownerA), null);

// Judge restore: un-dead + unarchive
const revived = restoreDeadCharacter(db, doomed.id, { asJudge: true });
assert.equal(revived.ok, true);
if (revived.ok) {
  assert.equal(revived.character.dead, false);
  assert.equal(revived.character.archived, false);
  assert.equal(revived.character.inheritanceClaimed, false);
}
const revivedListed = listCharacters(db).find((c) => c.id === doomed.id);
assert.equal(revivedListed?.dead, false);
assert.equal(revivedListed?.archived, false);

// Restore on living sheet fails
const livingRestore = restoreDeadCharacter(db, living.id, { asJudge: true });
assert.equal(livingRestore.ok, false);
if (!livingRestore.ok) assert.equal(livingRestore.error, "not_dead");

// Dead with 0 stash auto-claims
const zero = createCharacter(db, ownerA, "Zero", "Ada");
const zeroDead = markCharacterDead(db, zero.id, ownerA);
assert.equal(zeroDead.ok, true);
if (zeroDead.ok) {
  assert.equal(zeroDead.character.dead, true);
  assert.equal(zeroDead.character.archived, true);
  assert.equal(zeroDead.character.inheritanceClaimed, true);
}
assert.equal(findInheritanceOffer(db, ownerA), null);

// Seat takeover moves ownership (including unclaimed inheritance on dead sheets)
const heir = createCharacter(db, ownerA, "Heirloom", "Ada");
const heirFresh = getCharacter(db, heir.id);
assert.ok(heirFresh);
const heirStashed = updateCharacter(
  db,
  heir.id,
  ownerA,
  { silver_in_stash: 5, silver_on_hand: 0 },
  { expectedRevision: heirFresh!.revision },
);
assert.equal(heirStashed.ok, true);
const heirDead = markCharacterDead(db, heir.id, ownerA);
assert.equal(heirDead.ok, true);
if (heirDead.ok) {
  assert.equal(heirDead.character.dead, true);
  assert.equal(heirDead.character.inheritanceClaimed, false);
}
assert.ok(findInheritanceOffer(db, ownerA));
assert.equal(findInheritanceOffer(db, ownerB), null);

const seatChar = createCharacter(db, ownerA, "Seat", "Ada");
const moved = transferSeatOwnership(db, ownerA, ownerB, "Bea");
assert.equal(moved.ok, true);
if (moved.ok) assert.ok(moved.moved >= 1);

const after = getCharacter(db, seatChar.id);
assert.equal(after?.ownerId, ownerB);
assert.equal(after?.ownerName, "Bea");

const heirAfter = getCharacter(db, heir.id);
assert.equal(heirAfter?.ownerId, ownerB);
assert.equal(heirAfter?.ownerName, "Bea");
assert.equal(heirAfter?.inheritanceClaimed, false);
assert.equal(findInheritanceOffer(db, ownerA), null);
const offerB = findInheritanceOffer(db, ownerB);
assert.ok(offerB);
assert.equal(offerB?.characterId, heir.id);
assert.equal(offerB?.stash, 5);

// Slice M: judge cannot transfer their own seat
const judgeSeat = createCharacter(db, ownerB, "JudgeSheet", "Judge");
const blocked = transferSeatOwnership(db, ownerB, ownerA, "Ada", {
  forbidFromOwnerId: ownerB,
});
assert.equal(blocked.ok, false);
if (!blocked.ok) assert.equal(blocked.error, "cannot_transfer_own_seat");
assert.equal(getCharacter(db, judgeSeat.id)?.ownerId, ownerB);

// forbidFromOwnerId does not block transferring someone else's seat
const other = createCharacter(db, ownerA, "Other", "Ada");
const allowed = transferSeatOwnership(db, ownerA, ownerB, "Judge", {
  forbidFromOwnerId: ownerB,
});
assert.equal(allowed.ok, true);
assert.equal(getCharacter(db, other.id)?.ownerId, ownerB);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log("archive.selftest: ok");
