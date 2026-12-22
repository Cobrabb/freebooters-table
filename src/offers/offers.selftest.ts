import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { createCharacter, getCharacter } from "../characters/store.js";
import { canViewCharacter } from "../characters/access.js";
import { rememberJudgeOwner } from "../judge/owners.js";
import { createNote, canViewNote, listVisibleNotes } from "../notes/store.js";
import { isJudgeOwner } from "../judge/owners.js";
import {
  getActiveOffer,
  listOfferableSheets,
  offerAvailableSheets,
  cancelOffer,
  setCharacterOfferable,
  takeOfferedSheet,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-offers-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

const schema = db
  .prepare("SELECT value FROM meta WHERE key = ?")
  .get("schema_version") as { value: string };
assert.equal(schema.value, "15");

const judgeId = "judge_aaaaaaaaaaaaaaaa";
const playerId = "player_bbbbbbbbbbbbbbbb";
const otherId = "player_cccccccccccccccc";
rememberJudgeOwner(db, judgeId);

const spareA = createCharacter(db, judgeId, "Spare A", "Judge");
const spareB = createCharacter(db, judgeId, "Spare B", "Judge");
const follower = createCharacter(db, judgeId, "Follower", "Judge");
const playerSheet = createCharacter(db, playerId, "Hero", "Bea");

assert.equal(canViewCharacter(db, spareA, playerId, false), false);
assert.equal(canViewCharacter(db, spareA, judgeId, true), true);
assert.equal(canViewCharacter(db, playerSheet, otherId, false), true);

const judgeNote = createNote(db, judgeId, "Prep", "Judge", "public");
assert.equal(
  canViewNote(judgeNote, playerId, false, isJudgeOwner(db, judgeNote.ownerId)),
  false,
);
assert.equal(
  listVisibleNotes(db, playerId, false, (id) => isJudgeOwner(db, id)).some(
    (n) => n.id === judgeNote.id,
  ),
  false,
);

assert.equal(setCharacterOfferable(db, spareA.id, true).ok, true);
assert.equal(setCharacterOfferable(db, spareB.id, true).ok, true);
assert.equal(setCharacterOfferable(db, playerSheet.id, true).ok, false);
assert.equal(listOfferableSheets(db).length, 2);

const offered = offerAvailableSheets(db, playerId);
assert.equal(offered.ok, true);
assert.equal(getActiveOffer(db)?.playerId, playerId);
assert.equal(canViewCharacter(db, spareA, playerId, false), true);
assert.equal(canViewCharacter(db, spareB, playerId, false), true);
assert.equal(canViewCharacter(db, follower, playerId, false), false);
assert.equal(canViewCharacter(db, spareA, otherId, false), false);

const second = offerAvailableSheets(db, otherId);
assert.equal(second.ok, false);
if (!second.ok) assert.equal(second.error, "offer_active");
assert.equal(getActiveOffer(db)?.playerId, playerId);

const cancelled = cancelOffer(db);
assert.equal(cancelled.ok, true);
assert.equal(getActiveOffer(db), null);
assert.equal(canViewCharacter(db, spareA, playerId, false), false);
assert.equal(canViewCharacter(db, spareB, playerId, false), false);

const reoffered = offerAvailableSheets(db, playerId);
assert.equal(reoffered.ok, true);

const taken = takeOfferedSheet(db, playerId, spareA.id, "Bea");
assert.equal(taken.ok, true);
assert.equal(getCharacter(db, spareA.id)?.ownerId, playerId);
assert.equal(getCharacter(db, spareB.id)?.ownerId, judgeId);
assert.equal(getActiveOffer(db), null);
assert.equal(canViewCharacter(db, spareB, playerId, false), false);
assert.equal(
  canViewCharacter(db, getCharacter(db, spareA.id)!, playerId, false),
  true,
);

const afterTake = cancelOffer(db);
assert.equal(afterTake.ok, true);
assert.equal(getCharacter(db, spareA.id)?.ownerId, playerId);
assert.equal(getActiveOffer(db), null);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("offers.selftest: ok");
