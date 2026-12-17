/**
 * Migration 005 rewrites stored carry capacity on character rows.
 */
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationUrl = pathToFileURL(
  path.resolve(here, "../../scripts/migrations/005-class-carry-capacity.mjs"),
).href;
const { up } = (await import(migrationUrl)) as {
  up: (db: Database.Database) => { summary?: string };
};

const db = new Database(":memory:");
db.exec(`
  CREATE TABLE characters (
    id TEXT PRIMARY KEY,
    document_json TEXT NOT NULL,
    updated_at TEXT
  );
  CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    document_json TEXT NOT NULL
  );
`);

function insert(id: string, doc: unknown): void {
  db.prepare(
    `INSERT INTO characters (id, document_json, updated_at) VALUES (?, ?, 'old')`,
  ).run(id, JSON.stringify(doc));
}

insert("fighter", {
  class: "Fighter",
  strength: 16,
  STR: 0,
  capacity_mod: 2,
  capacity: 2,
  gear: [{ description: "sword", weight: 1 }],
});
insert("cleric", {
  class: "Cleric",
  strength: 10,
  STR: 0,
  capacity_mod: 2,
  capacity: 2,
});
insert("thief", {
  class: "thief",
  strength: 6,
  STR: 0,
  capacity_mod: 2,
  capacity: 1,
});
insert("mage", {
  class: "Magic User",
  strength: 18,
  STR: 1,
  capacity_mod: 2,
  capacity: 3,
});
insert("already", {
  class: "Magic-User",
  strength: 9,
  STR: 0,
  capacity_mod: 4,
  capacity: 4,
});
insert("no-score", {
  class: "Fighter",
  STR: 1,
  capacity_mod: 2,
  capacity: 3,
});
insert("bard", {
  class: "Bard",
  strength: 10,
  STR: 0,
  capacity_mod: 3,
  capacity: 3,
});
db.prepare(
  `INSERT INTO characters (id, document_json, updated_at) VALUES ('bad-json', '{', 'old')`,
).run();

db.prepare(`INSERT INTO notes (id, document_json) VALUES ('n1', ?)`).run(
  JSON.stringify({ capacity_mod: 4, capacity: 4 }),
);

const first = up(db);
assert.match(String(first.summary), /set carry capacity on 5 character/);
assert.match(String(first.summary), /unrecognized/);

function doc(id: string): Record<string, unknown> & { updated_at: string } {
  const row = db
    .prepare(`SELECT document_json, updated_at FROM characters WHERE id = ?`)
    .get(id) as { document_json: string; updated_at: string };
  return {
    ...(JSON.parse(row.document_json) as Record<string, unknown>),
    updated_at: row.updated_at,
  };
}

const fighter = doc("fighter");
assert.equal(fighter.STR, 2);
assert.equal(fighter.capacity_mod, 10);
assert.equal(fighter.capacity, 12);
assert.equal(
  (fighter.gear as Array<{ description: string }>)[0]?.description,
  "sword",
);
assert.notEqual(fighter.updated_at, "old");

const cleric = doc("cleric");
assert.equal(cleric.capacity_mod, 8);
assert.equal(cleric.capacity, 8);
assert.equal(cleric.STR, 0);

const thief = doc("thief");
assert.equal(thief.STR, -1);
assert.equal(thief.capacity_mod, 6);
assert.equal(thief.capacity, 5);

const mage = doc("mage");
assert.equal(mage.STR, 3);
assert.equal(mage.capacity_mod, 4);
assert.equal(mage.capacity, 7);

const already = doc("already");
assert.equal(already.updated_at, "old");
assert.equal(already.capacity, 4);

const noScore = doc("no-score");
assert.equal(noScore.STR, 1);
assert.equal(noScore.capacity_mod, 10);
assert.equal(noScore.capacity, 11);

const bard = doc("bard");
assert.equal(bard.capacity_mod, 3);
assert.equal(bard.capacity, 3);
assert.equal(bard.updated_at, "old");

const note = JSON.parse(
  (
    db.prepare(`SELECT document_json FROM notes WHERE id = 'n1'`).get() as {
      document_json: string;
    }
  ).document_json,
) as { capacity_mod: number; capacity: number };
assert.equal(note.capacity_mod, 4);
assert.equal(note.capacity, 4);

const second = up(db);
assert.match(String(second.summary), /set carry capacity on 0 character/);

console.log("carry.selftest: ok");
