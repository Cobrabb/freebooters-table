/**
 * Migration 006 seeds Favor, Cunning, and mettle on existing sheets.
 */
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationUrl = pathToFileURL(
  path.resolve(here, "../../scripts/migrations/006-class-resources.mjs"),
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
`);

function insert(id: string, doc: unknown): void {
  db.prepare(
    `INSERT INTO characters (id, document_json, updated_at) VALUES (?, ?, 'old')`,
  ).run(id, JSON.stringify(doc));
}

insert("charles", {
  class: "Cleric",
  level: 1,
  wisdom: 17,
  WIS: 2,
});
insert("delyth", {
  class: "Thief",
  level: 1,
  intelligence: 14,
  INT: 1,
});
insert("nada", {
  class: "Fighter",
  level: 1,
  advanced_moves: [],
});
insert("vet", {
  class: "Fighter",
  level: 3,
  advanced_moves: ["veteran"],
});
insert("spent", {
  class: "Cleric",
  level: 2,
  wisdom: 16,
  WIS: 2,
  favor: 1,
});
insert("over-favor", {
  class: "Cleric",
  level: 1,
  wisdom: 10,
  WIS: 0,
  favor: 9,
});
insert("mage", {
  class: "Magic-User",
  level: 1,
  intelligence: 16,
  INT: 2,
  power: 5,
});

const first = up(db);
assert.match(String(first.summary), /seeded class resources on 7 character/);

function doc(id: string): Record<string, unknown> & { updated_at: string } {
  const row = db
    .prepare(`SELECT document_json, updated_at FROM characters WHERE id = ?`)
    .get(id) as { document_json: string; updated_at: string };
  return {
    ...(JSON.parse(row.document_json) as Record<string, unknown>),
    updated_at: row.updated_at,
  };
}

const charles = doc("charles");
assert.equal(charles.favor, 3);
assert.equal(charles.cunning, 1);
assert.equal(charles.mettle, 2);
assert.notEqual(charles.updated_at, "old");

const delyth = doc("delyth");
assert.equal(delyth.cunning, 2);
assert.equal(delyth.favor, 1);

const nada = doc("nada");
assert.equal(nada.mettle, 2);

const vet = doc("vet");
assert.equal(vet.mettle, 5);

const spent = doc("spent");
assert.equal(spent.favor, 1);
assert.equal(spent.cunning, 2);
assert.equal(spent.mettle, 3);

const overFavor = doc("over-favor");
assert.equal(overFavor.favor, 1);

const mage = doc("mage");
assert.equal(mage.power, 5);
assert.equal(mage.favor, 1);
assert.equal(mage.updated_at === "old", false);

const second = up(db);
assert.match(String(second.summary), /seeded class resources on 0 character/);

console.log("resources.selftest: ok");
