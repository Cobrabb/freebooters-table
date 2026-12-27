import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppEnv } from "../config/env.js";

export type AppDatabase = Database.Database;

export function openDatabase(env: AppEnv): AppDatabase {
  fs.mkdirSync(path.dirname(env.databasePath), { recursive: true });
  fs.mkdirSync(env.dataDir, { recursive: true });

  const db = new Database(env.databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  // Close before spawning db-migrate so SQLite isn't locked; reopen after.
  db.close();
  applyDataMigrations(env.databasePath);
  const ready = new Database(env.databasePath);
  ready.pragma("journal_mode = WAL");
  ready.pragma("foreign_keys = ON");
  return ready;
}

function repoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const fromDist = path.resolve(here, "..", "..");
  if (fs.existsSync(path.join(fromDist, "scripts", "db-migrate.mjs"))) {
    return fromDist;
  }
  return process.cwd();
}

/** Pending data migrations (scripts/migrations) on boot — CI deploy on main applies them on Fly. */
function applyDataMigrations(databasePath: string): void {
  const script = path.join(repoRoot(), "scripts", "db-migrate.mjs");
  if (!fs.existsSync(script)) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("scripts/db-migrate.mjs missing in production image");
    }
    return;
  }
  const r = spawnSync(
    process.execPath,
    [script, "--db", databasePath, "--skip-backup"],
    { stdio: "inherit", env: process.env },
  );
  if (r.status !== 0) {
    throw new Error("data migrations failed");
  }
}

function migrate(db: AppDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT,
      name TEXT,
      document_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      ip TEXT
    );

    CREATE INDEX IF NOT EXISTS sessions_expires_at_idx
      ON sessions (expires_at);
  `);

  const cols = db
    .prepare(`PRAGMA table_info(characters)`)
    .all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("archived")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN archived INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!colNames.has("owner_name")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN owner_name TEXT NOT NULL DEFAULT 'Player'`,
    );
  }
  if (!colNames.has("dead")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN dead INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!colNames.has("inheritance_claimed")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN inheritance_claimed INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!colNames.has("revision")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN revision INTEGER NOT NULL DEFAULT 1`,
    );
  }
  if (!colNames.has("offerable")) {
    db.exec(
      `ALTER TABLE characters ADD COLUMN offerable INTEGER NOT NULL DEFAULT 0`,
    );
  }

  // Feedback / suggestions (Slice B). Judge moderation (Slice C) uses these names.
  db.exec(`
    CREATE TABLE IF NOT EXISTS suggestions (
      id TEXT PRIMARY KEY NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT 'Player',
      body TEXT NOT NULL,
      plus_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suggestion_votes (
      suggestion_id TEXT NOT NULL,
      voter_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (suggestion_id, voter_id),
      FOREIGN KEY (suggestion_id) REFERENCES suggestions(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS suggestions_created_at_idx
      ON suggestions (created_at DESC);
  `);

  const sessionCols = db
    .prepare(`PRAGMA table_info(sessions)`)
    .all() as Array<{ name: string }>;
  const sessionColNames = new Set(sessionCols.map((c) => c.name));
  if (!sessionColNames.has("role")) {
    db.exec(
      `ALTER TABLE sessions ADD COLUMN role TEXT NOT NULL DEFAULT 'player'`,
    );
  }
  if (!sessionColNames.has("user_agent")) {
    db.exec(`ALTER TABLE sessions ADD COLUMN user_agent TEXT`);
  }
  if (!sessionColNames.has("player_id")) {
    db.exec(`ALTER TABLE sessions ADD COLUMN player_id TEXT`);
  }

  // Player notes (personal / packhorse sheets) — visibility + optional carry.
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT 'Player',
      name TEXT NOT NULL DEFAULT 'Note',
      visibility TEXT NOT NULL DEFAULT 'private',
      archived INTEGER NOT NULL DEFAULT 0,
      document_json TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS notes_owner_id_idx ON notes (owner_id);
    CREATE INDEX IF NOT EXISTS notes_updated_at_idx ON notes (updated_at DESC);
  `);

  // Marketplace shops — priced catalogs (judge-managed; seed when empty).
  db.exec(`
    CREATE TABLE IF NOT EXISTS shops (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL DEFAULT 'Shop',
      active INTEGER NOT NULL DEFAULT 0,
      document_json TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS shops_active_idx ON shops (active);
    CREATE INDEX IF NOT EXISTS shops_name_idx ON shops (name COLLATE NOCASE);
  `);

  // Player whiteboards — same visibility/archive lifecycle as notes.
  // Merge-time: always-permanent prod backup first; CI on main applies this.
  db.exec(`
    CREATE TABLE IF NOT EXISTS whiteboards (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT 'Player',
      name TEXT NOT NULL DEFAULT 'Whiteboard',
      visibility TEXT NOT NULL DEFAULT 'private',
      archived INTEGER NOT NULL DEFAULT 0,
      document_json TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS whiteboards_owner_id_idx ON whiteboards (owner_id);
    CREATE INDEX IF NOT EXISTS whiteboards_updated_at_idx ON whiteboards (updated_at DESC);
  `);

  // Judge-owned documents + spare-sheet offers. Additive; CI on main applies this.
  db.exec(`
    CREATE TABLE IF NOT EXISTS judge_owners (
      player_id TEXT PRIMARY KEY NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sheet_offer (
      id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
      player_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sheet_offer_items (
      character_id TEXT PRIMARY KEY NOT NULL
    );
  `);
  db.exec(`
    INSERT OR IGNORE INTO judge_owners (player_id)
    SELECT DISTINCT player_id FROM sessions
    WHERE role = 'judge'
      AND player_id IS NOT NULL
      AND TRIM(player_id) != ''
  `);

  // One-off ring puzzle state. Not a generic puzzle table.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ring_puzzle (
      id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
      layout_json TEXT NOT NULL,
      k INTEGER NOT NULL,
      fire INTEGER NOT NULL DEFAULT 0,
      history_json TEXT NOT NULL DEFAULT '[]',
      free_north INTEGER NOT NULL DEFAULT 1,
      locked_player_id TEXT,
      last_action TEXT,
      last_entry_a INTEGER,
      last_from_k INTEGER,
      revision INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Edit history (src/history). Rows are never deleted; the newest `update`
  // row for a document may absorb same-session autosaves within 60 s.
  // Additive; CI on main applies this.
  db.exec(`
    CREATE TABLE IF NOT EXISTS edit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      last_at TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_name TEXT,
      action TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_player_id TEXT,
      actor_name TEXT,
      session_id TEXT,
      ip TEXT,
      user_agent TEXT,
      source TEXT,
      rev_before INTEGER,
      rev_after INTEGER,
      save_count INTEGER NOT NULL DEFAULT 1,
      patch_json TEXT,
      inverse_json TEXT,
      snapshot_json TEXT,
      revert_of INTEGER
    );

    CREATE INDEX IF NOT EXISTS edit_log_entity_idx
      ON edit_log (entity_type, entity_id, id);
    CREATE INDEX IF NOT EXISTS edit_log_action_idx ON edit_log (action, id);

    CREATE TRIGGER IF NOT EXISTS edit_log_append_only
      BEFORE DELETE ON edit_log
      BEGIN
        SELECT RAISE(ABORT, 'edit_log is append-only');
      END;
  `);

  // Death Log: one row per death, snapshotting the sheet so renames and
  // deletes keep history. Additive; first creation backfills existing dead
  // sheets (no where/how). CI on main applies this.
  const hadDeathLog = !!db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'death_log'`)
    .get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS death_log (
      id TEXT PRIMARY KEY NOT NULL,
      character_id TEXT NOT NULL,
      character_name TEXT NOT NULL DEFAULT '',
      owner_id TEXT,
      owner_name TEXT NOT NULL DEFAULT 'Player',
      class TEXT NOT NULL DEFAULT '',
      level INTEGER,
      location TEXT NOT NULL DEFAULT '',
      cause TEXT NOT NULL DEFAULT '',
      died_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS death_log_died_at_idx ON death_log (died_at DESC);
    CREATE INDEX IF NOT EXISTS death_log_character_id_idx ON death_log (character_id);
  `);
  if (!hadDeathLog) {
    db.exec(`
      INSERT INTO death_log (id, character_id, character_name, owner_id, owner_name, class, level, location, cause, died_at, updated_at)
      SELECT lower(hex(randomblob(16))), id, COALESCE(NULLIF(name, ''), 'Unnamed Freebooter'),
        owner_id, owner_name,
        COALESCE(json_extract(document_json, '$.class'), ''),
        CAST(json_extract(document_json, '$.level') AS INTEGER),
        '', '', updated_at, updated_at
      FROM characters
      WHERE dead = 1 AND json_valid(document_json)
    `);
  }

  const upsertSchema = db.prepare(
    `INSERT INTO meta (key, value) VALUES (@key, @value)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  upsertSchema.run({ key: "schema_version", value: "18" });
}
