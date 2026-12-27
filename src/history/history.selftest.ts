import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import type { RequestActor } from "../auth/actor.js";
import { createCharacter, deleteCharacter, getCharacter, updateCharacter } from "../characters/store.js";
import { createNote, deleteNote, getNote, updateNote } from "../notes/store.js";
import { createWhiteboard, updateWhiteboard } from "../whiteboards/store.js";
import { applyPatch, diff } from "./diff.js";
import { runWithEditContext } from "./context.js";
import {
  getEntry,
  listDeleted,
  listEntityHistory,
  listRolls,
  recordRoll,
  revertEntry,
} from "./log.js";

// diff / applyPatch round-trip, including array growth and shrink.
{
  const a = { n: 1, list: [1, 2, 3], o: { x: "a", gone: true }, strokes: [{ p: [1] }] };
  const b = { n: 2, list: [1, 9], o: { x: "b", added: [1] }, strokes: [{ p: [1] }, { p: [2] }] };
  assert.deepEqual(applyPatch(a, diff(a, b)), b);
  assert.deepEqual(applyPatch(b, diff(b, a)), a);
  const appended = diff(a.strokes, b.strokes);
  assert.deepEqual(appended, [{ op: "set", path: [1], value: { p: [2] } }]);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-history-"));
const env = {
  databasePath: path.join(tmpDir, "test.db"),
  dataDir: tmpDir,
} as unknown as AppEnv;
const db = openDatabase(env);

function actor(name: string, sessionId: string, role: RequestActor["role"] = "player"): RequestActor {
  return {
    role,
    playerId: `pid_${name}`,
    displayName: name,
    sessionId,
    ip: "203.0.113.9",
    userAgent: `UA ${name}`,
  };
}
const mira = actor("Mira", "sess_mira_000");
const judge = actor("Judge", "sess_judge_00", "judge");
const as = <T>(who: RequestActor, fn: () => T): T =>
  runWithEditContext({ actor: () => who, source: "TEST" }, fn);

const owner = "pid_Mira";
const character = as(mira, () => createCharacter(db, owner, "Mira's Freebooter", "Mira"));
let history = listEntityHistory(db, "character", character.id);
assert.equal(history.length, 1);
assert.equal(history[0]!.action, "create");
assert.equal(history[0]!.actor_name, "Mira");

// Two quick saves by the same session fold into one update row.
let rev = character.revision;
for (const silver of [10, 25]) {
  const r = as(mira, () =>
    updateCharacter(db, character.id, owner, { silver_on_hand: silver }, { expectedRevision: rev }),
  );
  assert.ok(r.ok);
  rev = r.ok ? r.character.revision : rev;
}
history = listEntityHistory(db, "character", character.id);
assert.equal(history.length, 2, "rapid autosaves coalesce");
const playerEdit = history[0]!;
assert.equal(playerEdit.action, "update");
assert.equal(playerEdit.save_count, 2);
assert.equal(playerEdit.actor_name, "Mira");
assert.equal(playerEdit.ip, "203.0.113.9");
assert.equal(playerEdit.user_agent, "UA Mira");
assert.equal(playerEdit.rev_before, character.revision);
assert.equal(playerEdit.rev_after, rev);
assert.ok(playerEdit.patch_json!.includes("silver_on_hand"));

// A stale (409) save leaves no row.
const stale = as(mira, () =>
  updateCharacter(db, character.id, owner, { silver_on_hand: 99 }, { expectedRevision: 1 }),
);
assert.equal(stale.ok, false);
assert.equal(listEntityHistory(db, "character", character.id).length, 2);

// Judge reverts the player's edit: silver goes back, a new row records it.
const reverted = as(judge, () => revertEntry(db, playerEdit.id));
assert.ok(reverted.ok);
const afterRevert = getCharacter(db, character.id)!;
assert.equal(afterRevert.document.silver_on_hand, character.document.silver_on_hand);
assert.equal(afterRevert.revision, rev + 1);
history = listEntityHistory(db, "character", character.id);
assert.equal(history[0]!.action, "revert");
assert.equal(history[0]!.revert_of, playerEdit.id);
assert.equal(history[0]!.actor_role, "judge");
assert.equal(getEntry(db, playerEdit.id)!.save_count, 2, "reverted row is untouched");

// Delete keeps the full document; undelete brings it back.
const note = as(mira, () => createNote(db, owner, "Map notes", "Mira", "public"));
const noteSaved = as(mira, () =>
  updateNote(db, note.id, owner, { body: "Cave entrance behind the waterfall." }, {
    expectedRevision: note.revision,
  }),
);
assert.ok(noteSaved.ok);
as(judge, () => deleteNote(db, note.id));
assert.equal(getNote(db, note.id), null);
const deleted = listDeleted(db).find((row) => row.entity_id === note.id)!;
assert.equal(deleted.entity_type, "note");
const snapshot = JSON.parse(deleted.snapshot_json!);
assert.equal(snapshot.state.document.body, "Cave entrance behind the waterfall.");
assert.equal(snapshot.state.name, "Map notes");
const undeleted = as(judge, () => revertEntry(db, deleted.id));
assert.ok(undeleted.ok && undeleted.undeleted);
assert.equal(getNote(db, note.id)!.document.body, "Cave entrance behind the waterfall.");
assert.equal(as(judge, () => revertEntry(db, deleted.id)).ok, false, "cannot undelete twice");

as(judge, () => deleteCharacter(db, character.id));
assert.ok(listDeleted(db).some((row) => row.entity_id === character.id));

// Whiteboard strokes are stored as deltas, not the whole board.
const board = as(mira, () => createWhiteboard(db, owner, "Board", "Mira", "public"));
const stroke = { points: [{ x: 1, y: 2, time: 0 }], color: "#000", width: 2 };
const drew = as(mira, () =>
  updateWhiteboard(db, board.id, owner, { document: { strokes: [stroke] } }, {
    expectedRevision: board.revision,
  }),
);
assert.ok(drew.ok);
const boardEdit = listEntityHistory(db, "whiteboard", board.id)[0]!;
assert.equal(boardEdit.action, "update");
assert.ok(boardEdit.patch_json!.length < 400);

// Writes outside a request are attributed to the system.
const sys = updateNote(db, note.id, owner, { body: "x" }, { asJudge: true, requireRevision: false });
assert.ok(sys.ok);
assert.equal(listEntityHistory(db, "note", note.id)[0]!.actor_name, "System");

// Rolls.
recordRoll(db, { id: "roll-1", roller: "Mira", formula: "2d6", results: [3, 4], total: 7 }, mira);
const roll = listRolls(db)[0]!;
assert.equal(roll.actor_name, "Mira");
assert.equal(JSON.parse(roll.snapshot_json!).total, 7);

// Append-only.
assert.throws(() => db.prepare(`DELETE FROM edit_log`).run(), /append-only/);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("history.selftest: ok");
