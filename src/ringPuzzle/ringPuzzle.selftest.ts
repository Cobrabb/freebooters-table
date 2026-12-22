/**
 * One-off ring puzzle checks. Not a shared puzzle test suite.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  RING_DEFAULT_LAYOUT,
  prepareRingLayout,
  ringStartKey,
  ringTransition,
} from "./engine.js";
import {
  applyRingMove,
  getRingPuzzle,
  resetRingPuzzle,
  toRingPublicView,
} from "./store.js";
import { RING_PUZZLE_ONE_OFF } from "./oneOff.js";

assert.equal(RING_PUZZLE_ONE_OFF, true);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-ring-"));
const db = openDatabase({
  databasePath: path.join(tmpDir, "test.db"),
  dataDir: tmpDir,
} as unknown as AppEnv);

const schema = db
  .prepare("SELECT value FROM meta WHERE key = ?")
  .get("schema_version") as { value: string };
assert.equal(schema.value, "16");

const c = prepareRingLayout(RING_DEFAULT_LAYOUT);
const start = ringStartKey();
assert.equal(ringTransition(c, start, "out"), null);
assert.ok(ringTransition(c, start, "in"));

const playerA = "player_aaaaaaaaaaaaaaaa";
const playerB = "player_bbbbbbbbbbbbbbbb";

const blocked = applyRingMove(db, playerA, "cw");
assert.equal(blocked.ok, false);

const first = applyRingMove(db, playerA, "in");
assert.equal(first.ok, true);
if (first.ok) {
  assert.equal(first.puzzle.lockedPlayerId, playerA);
  assert.notEqual(first.puzzle.k, start);
}

const stolen = applyRingMove(db, playerB, "out");
assert.equal(stolen.ok, false);
if (!stolen.ok) assert.equal(stolen.error, "locked");

const view = toRingPublicView(getRingPuzzle(db));
assert.equal(view.lockedPlayerId, playerA);
assert.equal("fire" in view, false);

resetRingPuzzle(db);
const after = getRingPuzzle(db);
assert.equal(after.k, start);
assert.equal(after.lockedPlayerId, null);

db.close();
console.log("ring puzzle selftest ok");
