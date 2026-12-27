import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import type { RequestActor } from "../auth/actor.js";
import { createCharacter, deleteCharacter, getCharacter, updateCharacter } from "../characters/store.js";
import { createNote, deleteNote, getNote, updateNote } from "../notes/store.js";
import { runWithEditContext } from "./context.js";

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

const rows = () => db.prepare("SELECT * FROM edit_log ORDER BY id").all() as Array<{
  action: string; actor_name: string; source: string; entity_id: string;
  rev_before: number; rev_after: number; snapshot_json: string;
}>;
assert.equal(rows()[0]!.actor_name, "Mira");
assert.equal(rows()[0]!.action, "create");
const save = (silver: number, expectedRevision: number) => as(mira, () =>
  updateCharacter(db, character.id, owner, { silver_on_hand: silver }, { expectedRevision }));
const saved = save(25, character.revision);
assert.ok(saved.ok);
const edit = rows()[1]!;
assert.equal(edit.source, "TEST");
assert.equal(edit.entity_id, character.id);
assert.equal(edit.rev_before, character.revision);
assert.equal(edit.rev_after, saved.character.revision);
assert.equal(save(30, character.revision).ok, false);
assert.ok(save(25, saved.character.revision).ok);
assert.equal(rows().length, 2);

const note = createNote(db, owner, "Map", "Mira", "private");
assert.equal(rows().at(-1)!.actor_name, "System");
const gear = [{ description: "Torch", weight: 1, tags: "", uses: 3 }];
assert.ok(updateNote(db, note.id, owner, { body: "Tunnel", gear }, { expectedRevision: note.revision }).ok);
assert.deepEqual(getNote(db, note.id)!.document.gear, gear);
db.exec("CREATE TRIGGER reject_log BEFORE INSERT ON edit_log BEGIN SELECT RAISE(ABORT, 'blocked'); END");
assert.throws(() => deleteCharacter(db, character.id), /blocked/);
assert.equal(getCharacter(db, character.id)!.document.silver_on_hand, 25);
db.exec("DROP TRIGGER reject_log");
as(judge, () => deleteNote(db, note.id));
assert.equal(getNote(db, note.id), null);
const deletion = rows().at(-1)!;
assert.equal(deletion.actor_name, "Judge");
assert.equal(deletion.action, "delete");
const snapshot = JSON.parse(deletion.snapshot_json);
assert.equal(snapshot.state.document.body, "Tunnel");
assert.deepEqual(snapshot.state.document.gear, gear);
db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
