import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { REVISION_CONFLICT } from "../db/revision.js";
import {
  createCharacter,
  getCharacter,
  updateCharacter,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-revision-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

const owner = "player_oooooooooooooooo";
const judge = "player_jjjjjjjjjjjjjjjj";

const sheet = createCharacter(db, owner, "Silverlocke", "Sam");
assert.equal(sheet.revision, 1);

// Happy path bumps revision
const first = updateCharacter(
  db,
  sheet.id,
  owner,
  { silver_on_hand: 50 },
  { expectedRevision: 1 },
);
assert.equal(first.ok, true);
if (first.ok) {
  assert.equal(first.character.revision, 2);
  assert.equal(first.character.document.silver_on_hand, 50);
}

// Missing expected revision → conflict
const missing = updateCharacter(db, sheet.id, owner, { silver_on_hand: 60 });
assert.equal(missing.ok, false);
if (!missing.ok) {
  assert.equal(missing.error, REVISION_CONFLICT);
  assert.equal(missing.revision, 2);
}

// Stale base loses (concurrent silver: judge vs player)
const playerWrite = updateCharacter(
  db,
  sheet.id,
  owner,
  { silver_on_hand: 80 },
  { expectedRevision: 2 },
);
assert.equal(playerWrite.ok, true);
if (playerWrite.ok) {
  assert.equal(playerWrite.character.revision, 3);
  assert.equal(playerWrite.character.document.silver_on_hand, 80);
}

const judgeStale = updateCharacter(
  db,
  sheet.id,
  judge,
  { silver_on_hand: 999 },
  { asJudge: true, expectedRevision: 2 },
);
assert.equal(judgeStale.ok, false);
if (!judgeStale.ok) {
  assert.equal(judgeStale.error, REVISION_CONFLICT);
  assert.equal(judgeStale.revision, 3);
  assert.equal(judgeStale.character?.document.silver_on_hand, 80);
}

const latest = getCharacter(db, sheet.id);
assert.equal(latest?.revision, 3);
assert.equal(latest?.document.silver_on_hand, 80);

// Winner with fresh revision succeeds
const judgeFresh = updateCharacter(
  db,
  sheet.id,
  judge,
  { silver_on_hand: 25 },
  { asJudge: true, expectedRevision: 3 },
);
assert.equal(judgeFresh.ok, true);
if (judgeFresh.ok) {
  assert.equal(judgeFresh.character.revision, 4);
  assert.equal(judgeFresh.character.document.silver_on_hand, 25);
}

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log("characters/revision.selftest: ok");
