#!/usr/bin/env node
/**
 * Run named data migrations against a SQLite file.
 *
 * Local (default):
 *   npm run db:migrate
 *   npm run db:migrate -- --db ./data/app.db
 *
 * Prod: ONLY with Jacob's explicit OK. Always backup-first.
 *   npm run db:backup:prod
 *   npm run db:migrate -- --prod --jacob-ok
 *
 * Lists migrations:
 *   npm run db:migrate -- --list
 */
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = path.join(ROOT, "scripts", "migrations");

function parseArgs(argv) {
  const out = {
    prod: false,
    db: null,
    list: false,
    jacobOk: false,
    skipBackup: false,
    only: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--prod") out.prod = true;
    else if (a === "--db") out.db = argv[++i];
    else if (a === "--list") out.list = true;
    else if (a === "--jacob-ok") out.jacobOk = true;
    else if (a === "--skip-backup") out.skipBackup = true;
    else if (a === "--only") out.only = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`unknown arg: ${a}`);
  }
  return out;
}

function localDbPath(explicit) {
  if (explicit) return path.resolve(explicit);
  return path.resolve(
    process.env.DATABASE_PATH || path.join(ROOT, "data", "app.db"),
  );
}

async function loadMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+.*\.mjs$/.test(f))
    .sort();
  const migrations = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(MIGRATIONS_DIR, file)).href);
    if (!mod.id || typeof mod.up !== "function") {
      throw new Error(`${file}: must export { id, up }`);
    }
    migrations.push({ file, id: String(mod.id), description: mod.description || "", up: mod.up });
  }
  return migrations;
}

function ensureMeta(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);
}

function appliedSet(db) {
  ensureMeta(db);
  const row = db
    .prepare(`SELECT value FROM meta WHERE key = 'data_migrations'`)
    .get();
  if (!row?.value) return new Set();
  try {
    const parsed = JSON.parse(row.value);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function recordApplied(db, id) {
  const set = appliedSet(db);
  set.add(id);
  db.prepare(
    `INSERT INTO meta (key, value) VALUES ('data_migrations', @value)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run({ value: JSON.stringify([...set]) });
}

function runBackup(prod) {
  const script = path.join(ROOT, "scripts", "db-backup.mjs");
  const args = [script, ...(prod ? ["--prod"] : [])];
  const r = spawnSync(process.execPath, args, {
    cwd: ROOT,
    env: process.env,
    encoding: "utf8",
    stdio: "inherit",
  });
  if (r.status !== 0) {
    throw new Error("backup failed; refusing to migrate");
  }
}

function resolveProdDbPath() {
  // Prefer newest permanent, else scratch latest from a just-run backup.
  const permanent = path.join(ROOT, "data", "backups", "permanent");
  const scratch = path.join(ROOT, "data", "backups", "scratch", "prod-latest.db");
  const files = fs.existsSync(permanent)
    ? fs
        .readdirSync(permanent)
        .filter((n) => n.startsWith("prod-") && n.endsWith(".db"))
        .map((n) => ({
          n,
          full: path.join(permanent, n),
          m: fs.statSync(path.join(permanent, n)).mtimeMs,
        }))
        .sort((a, b) => b.m - a.m)
    : [];
  if (files[0]) return files[0].full;
  if (fs.existsSync(scratch)) return scratch;
  throw new Error(
    "no local prod backup found after backup step; aborting (will not touch Fly volume)",
  );
}

function usage() {
  console.log(`Usage:
  npm run db:migrate [-- --db <path>] [--only <id>]
  npm run db:migrate -- --list
  npm run db:migrate -- --prod --jacob-ok   # ONLY with Jacob's explicit OK

Always backs up first (unless --skip-backup). Prod migrate edits a *local copy*
of the pulled DB by default path resolution after backup — use a dedicated
apply path only when Jacob has approved pushing changes to Fly.`);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  usage();
  process.exit(0);
}

const migrations = await loadMigrations();
if (args.list) {
  for (const m of migrations) {
    console.log(`${m.id}\t${m.file}\t${m.description}`);
  }
  process.exit(0);
}

if (args.prod && !args.jacobOk) {
  console.error(
    "Refusing prod migrate without --jacob-ok (needs Jacob's explicit OK).",
  );
  process.exit(1);
}

if (!args.skipBackup) {
  console.log(args.prod ? "Backing up prod first…" : "Backing up local DB first…");
  runBackup(args.prod);
}

let dbPath;
if (args.prod) {
  // Safety: this tool migrates a *local* copy from the backup pull.
  // Applying back onto Fly is a separate, explicit Jacob-approved step.
  dbPath = args.db ? path.resolve(args.db) : resolveProdDbPath();
  console.log(
    `Migrating LOCAL COPY of prod backup: ${dbPath}\n(Does not write the Fly volume. Push/restore only with Jacob's OK.)`,
  );
} else {
  dbPath = localDbPath(args.db);
}

if (!fs.existsSync(dbPath)) {
  console.error(`database not found: ${dbPath}`);
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

try {
  const done = appliedSet(db);
  let ran = 0;
  for (const m of migrations) {
    if (args.only && m.id !== args.only) continue;
    if (done.has(m.id)) {
      console.log(`skip ${m.id} (already applied)`);
      continue;
    }
    console.log(`apply ${m.id}: ${m.description || m.file}`);
    const result = m.up(db) || {};
    recordApplied(db, m.id);
    ran += 1;
    if (result.summary) console.log(`  ${result.summary}`);
  }
  console.log(ran ? `Done. Applied ${ran} migration(s).` : "Nothing to apply.");
} finally {
  db.close();
}
