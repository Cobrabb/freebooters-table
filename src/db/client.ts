import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { AppEnv } from "../config/env.js";

export type AppDatabase = Database.Database;

export function openDatabase(env: AppEnv): AppDatabase {
  fs.mkdirSync(path.dirname(env.databasePath), { recursive: true });
  fs.mkdirSync(env.dataDir, { recursive: true });

  const db = new Database(env.databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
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

  const upsertSchema = db.prepare(
    `INSERT INTO meta (key, value) VALUES (@key, @value)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  upsertSchema.run({ key: "schema_version", value: "4" });
}
