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
  updateCharacter,
} from "../characters/store.js";
import {
  DEATH_TEXT_MAX,
  listDeathLog,
  recordDeath,
  removeLatestDeath,
  syncDeathLog,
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
assert.equal(schema.value, "18");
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

const dead = markCharacterDead(db, doomed.id, ownerId);
assert.equal(dead.ok, true);
if (!dead.ok) throw new Error("mark dead failed");
const entry = recordDeath(db, dead.character, {
  location: "  The Drowned   Crypt ",
  cause: "Eaten by a ghoul",
});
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
const quietEntry = recordDeath(db, quietDead.character);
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

// Sync (history revert): un-dead drops the entry, re-dead adds a blank one.
db.prepare(`UPDATE characters SET dead = 0, archived = 0 WHERE id = ?`).run(doomed.id);
assert.equal(syncDeathLog(db, doomed.id), true);
assert.equal(listDeathLog(db).length, 0);
db.prepare(`UPDATE characters SET dead = 1, archived = 1 WHERE id = ?`).run(doomed.id);
assert.equal(syncDeathLog(db, doomed.id), true);
assert.equal(syncDeathLog(db, doomed.id), false);
assert.deepEqual(
  listDeathLog(db).map((e) => [e.characterId, e.location, e.cause]),
  [[doomed.id, "", ""]],
);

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
