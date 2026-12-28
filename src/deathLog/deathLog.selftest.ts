import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  createCharacter,
  getCharacter,
  markCharacterDead,
  restoreDeadCharacter,
  updateCharacter,
} from "../characters/store.js";
import {
  DEATH_TEXT_MAX,
  listDeathLog,
  removeLatestDeath,
  updateDeathLogEntry,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-death-log-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

let db = openDatabase(env);

const schema = db
  .prepare("SELECT value FROM meta WHERE key = ?")
  .get("schema_version") as { value: string };
assert.equal(schema.value, "19");
assert.deepEqual(listDeathLog(db), []);

const ownerId = "player_aaaaaaaaaaaaaaaa";
const doomed = createCharacter(db, ownerId, "Brannoc", "Jacob");
const leveled = updateCharacter(
  db,
  doomed.id,
  ownerId,
  { class: "Fighter", level: 3 },
  { requireRevision: false },
);
assert.equal(leveled.ok, true);

const dead = markCharacterDead(db, doomed.id, ownerId, {
  location: "  The Drowned   Crypt ",
  cause: "Eaten by a ghoul",
});
assert.equal(dead.ok, true);
const entry = dead.death;
assert.equal(entry.characterId, doomed.id);
assert.equal(entry.characterName, "Brannoc");
assert.equal(entry.ownerName, "Jacob");
assert.equal(entry.className, "Fighter");
assert.equal(entry.level, 3);
assert.equal(entry.location, "The Drowned Crypt");
assert.equal(entry.cause, "Eaten by a ghoul");

// Where/how are optional.
const quiet = createCharacter(db, ownerId, "Silent Sal", "Jacob");
const quietDead = markCharacterDead(db, quiet.id, ownerId);
if (!quietDead.ok) throw new Error("mark dead failed");
const quietEntry = quietDead.death;
assert.equal(quietEntry.location, "");
assert.equal(quietEntry.cause, "");
assert.equal(listDeathLog(db).length, 2);

// Judge edit: partial patch keeps the other field; text is clamped.
const edited = updateDeathLogEntry(db, entry.id, { cause: "Ghoul, then a second ghoul" });
assert.equal(edited?.location, "The Drowned Crypt");
assert.equal(edited?.cause, "Ghoul, then a second ghoul");
const clamped = updateDeathLogEntry(db, entry.id, { location: "x".repeat(500) });
assert.equal(clamped?.location.length, DEATH_TEXT_MAX);
assert.equal(updateDeathLogEntry(db, "missing", { cause: "x" }), null);

// Renaming or deleting the sheet keeps the snapshot.
db.prepare(`UPDATE characters SET name = 'Renamed' WHERE id = ?`).run(doomed.id);
assert.equal(
  listDeathLog(db).find((e) => e.id === entry.id)?.characterName,
  "Brannoc",
);

// Restore removes that character's latest death only.
removeLatestDeath(db, quiet.id);
assert.deepEqual(
  listDeathLog(db).map((e) => e.characterId),
  [doomed.id],
);

const sailor = createCharacter(db, ownerId, "Sailor", "Jacob");
db.exec("CREATE TEMP TRIGGER fail_insert BEFORE INSERT ON death_log BEGIN SELECT RAISE(ABORT, 'insert failed'); END");
assert.throws(() => markCharacterDead(db, sailor.id, ownerId), /insert failed/);
assert.deepEqual(getCharacter(db, sailor.id), sailor);
db.exec("DROP TRIGGER fail_insert");
const fallen = markCharacterDead(db, sailor.id, ownerId);
assert.equal(fallen.ok, true);
db.exec("CREATE TEMP TRIGGER fail_delete BEFORE DELETE ON death_log BEGIN SELECT RAISE(ABORT, 'delete failed'); END");
const restore = () => restoreDeadCharacter(db, sailor.id, { asJudge: true });
assert.throws(restore, /delete failed/);
assert.deepEqual(getCharacter(db, sailor.id), fallen.character);
assert.ok(listDeathLog(db).some(e => e.id === fallen.death.id));
db.exec("DROP TRIGGER fail_delete");
assert.equal(restore().ok, true);
db.close();
db = openDatabase(env);
assert.equal(getCharacter(db, sailor.id)?.dead, false);
assert.ok(!listDeathLog(db).some(e => e.characterId === sailor.id));

// First boot with the table backfills sheets that were already dead.
const legacy = createCharacter(db, ownerId, "Old Gil", "Jacob");
updateCharacter(
  db,
  legacy.id,
  ownerId,
  { class: "Thief", level: 2 },
  { requireRevision: false },
);
markCharacterDead(db, legacy.id, ownerId);
db.exec(`DROP TABLE death_log`);
db.close();
db = openDatabase(env);
const backfilled = listDeathLog(db);
assert.deepEqual(
  new Set(backfilled.map((e) => e.characterId)),
  new Set([doomed.id, quiet.id, legacy.id]),
);
const gil = backfilled.find((e) => e.characterId === legacy.id);
assert.equal(gil?.className, "Thief");
assert.equal(gil?.level, 2);
assert.equal(gil?.location, "");
assert.equal(gil?.diedAt, getCharacter(db, legacy.id)?.updatedAt);

// Later boots do not re-add entries.
db.close();
db = openDatabase(env);
assert.equal(listDeathLog(db).length, 3);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("deathLog selftest ok");
