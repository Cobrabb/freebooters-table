#!/usr/bin/env node
/**
 * Reusable SQLite pull/backup for agents and humans.
 *
 * One-liners:
 *   npm run db:backup              # local DB
 *   npm run db:backup:prod         # live Fly DB → this machine
 *
 * Retention:
 *   - Permanent copies live under data/backups/permanent/ (gitignored).
 *   - Inspect/debug pulls: a new permanent file only if the newest
 *     permanent is missing or older than 24 hours; otherwise scratch
 *     (data/backups/scratch/, overwritten).
 *   - Merge of a PR that contains a migration: always write a new
 *     permanent file, even if one is <24h old:
 *       npm run db:backup:prod:always-permanent
 *       npm run db:backup:prod -- --always-permanent
 *   - --permanent is an alias of --always-permanent. --scratch forces scratch.
 *
 * Prod migrate is applied by CI/boot on Fly after merge to main — do not
 * hand-migrate the live volume.
 *
 * Prod paths (first that works):
 *   1) Judge HTTP backup (PIN) — no flyctl needed
 *   2) Fly SSH + better-sqlite3 snapshot + sftp get (needs FLY_API_TOKEN)
 *
 * This script never migrates. Do not commit backup files.
 */
import Database from "better-sqlite3";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKUP_ROOT = path.join(ROOT, "data", "backups");
const PERMANENT_DIR = path.join(BACKUP_ROOT, "permanent");
const SCRATCH_DIR = path.join(BACKUP_ROOT, "scratch");
const APP = "freebooters-table";
const PROD_DB = "/app/data/app.db";
const PROD_TMP = "/app/data/_ft_backup_tmp.db";
const PROD_URL =
  process.env.FEEDBACK_BASE_URL ||
  process.env.PROD_BASE_URL ||
  "https://freebooters-table.fly.dev";
const DAY_MS = 24 * 60 * 60 * 1000;

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function ensureDirs() {
  fs.mkdirSync(PERMANENT_DIR, { recursive: true });
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
}

function parseArgs(argv) {
  const out = {
    prod: false,
    db: null,
    scratch: false,
    permanent: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--prod") out.prod = true;
    else if (a === "--db") out.db = argv[++i];
    else if (a === "--scratch") out.scratch = true;
    else if (a === "--permanent" || a === "--always-permanent") {
      out.permanent = true;
    }
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`unknown arg: ${a}`);
  }
  if (out.scratch && out.permanent) {
    throw new Error("use only one of --scratch or --always-permanent");
  }
  return out;
}

function localDbPath(explicit) {
  if (explicit) return path.resolve(explicit);
  return path.resolve(
    process.env.DATABASE_PATH || path.join(ROOT, "data", "app.db"),
  );
}

function listDbFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".db"))
    .map((name) => {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      return { name, full, mtimeMs: st.mtimeMs, size: st.size };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/** Decide permanent vs scratch; returns { kind, destPath, reason }. */
function chooseDestination(label, opts = {}) {
  ensureDirs();
  if (opts.permanent) {
    return {
      kind: "permanent",
      destPath: path.join(PERMANENT_DIR, `${label}-${stamp()}.db`),
      reason: "--always-permanent",
    };
  }
  if (opts.scratch) {
    return {
      kind: "scratch",
      destPath: path.join(SCRATCH_DIR, `${label}-latest.db`),
      reason: "--scratch",
    };
  }
  const newest = listDbFiles(PERMANENT_DIR)[0];
  if (!newest || Date.now() - newest.mtimeMs >= DAY_MS) {
    return {
      kind: "permanent",
      destPath: path.join(PERMANENT_DIR, `${label}-${stamp()}.db`),
      reason: newest
        ? `last permanent older than 24h (${newest.name})`
        : "no permanent backup yet",
    };
  }
  return {
    kind: "scratch",
    destPath: path.join(SCRATCH_DIR, `${label}-latest.db`),
    reason: `last permanent within 24h (${newest.name}); scratch only`,
  };
}

async function writeViaSqliteBackup(srcPath, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
  const db = new Database(srcPath, { readonly: true, fileMustExist: true });
  try {
    await db.backup(destPath);
  } finally {
    db.close();
  }
}

function reportSaved(destPath, kind, reason) {
  const size = fs.statSync(destPath).size;
  console.log(`Saved ${kind} backup → ${destPath} (${size} bytes)`);
  console.log(`Retention: ${reason}`);
  console.log("Do not commit (data/backups is gitignored).");
  return destPath;
}

async function backupLocal(srcPath, label, opts = {}) {
  if (!fs.existsSync(srcPath)) {
    throw new Error(`database not found: ${srcPath}`);
  }
  const { kind, destPath, reason } = chooseDestination(label, opts);
  await writeViaSqliteBackup(srcPath, destPath);
  // Only reuse a complete, standalone local snapshot. Explicit checkpoints
  // must always get their own dated file, even when nothing changed.
  if (kind === "permanent" && !opts.permanent) {
    const previous = listDbFiles(PERMANENT_DIR).find(
      ({ name, full }) => name.startsWith(label + "-") && full !== destPath,
    );
    const standalone = (file) =>
      ["-wal", "-shm", "-journal"].every((ext) => !fs.existsSync(file + ext));
    if (
      previous && previous.size === fs.statSync(destPath).size &&
      standalone(previous.full) && standalone(destPath) &&
      fs.readFileSync(previous.full).equals(fs.readFileSync(destPath))
    ) {
      fs.unlinkSync(destPath);
      console.log("Reusing identical local backup:", previous.full);
      return previous.full;
    }
  }
  return reportSaved(destPath, kind, reason);
}

function flyBin() {
  for (const name of ["flyctl", "fly"]) {
    const r = spawnSync("which", [name], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  const home = path.join(process.env.HOME || "", ".fly", "bin", "flyctl");
  if (fs.existsSync(home)) return home;
  throw new Error("flyctl not found on PATH");
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
  if (r.status !== 0) {
    const err = (r.stderr || r.stdout || "").trim() || `exit ${r.status}`;
    throw new Error(`${cmd} ${args.join(" ")} failed: ${err}`);
  }
  return r;
}

async function backupProdViaJudge(destPath) {
  const pin = process.env.JUDGE_PIN || "787878";
  const base = PROD_URL.replace(/\/$/, "");
  const authRes = await fetch(`${base}/auth/pin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin }),
  });
  if (!authRes.ok) {
    throw new Error(`judge auth failed: HTTP ${authRes.status}`);
  }
  const cookie = authRes.headers.getSetCookie?.() ?? [];
  const raw = authRes.headers.get("set-cookie") || cookie.join("; ");
  if (!raw) throw new Error("judge auth: no session cookie");
  // Keep only name=value pairs for Cookie header.
  const cookieHeader = raw
    .split(/,(?=\s*[^;=]+=)/)
    .map((part) => part.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");

  const bak = await fetch(`${base}/api/judge/backup`, {
    headers: { Cookie: cookieHeader },
  });
  if (!bak.ok) {
    throw new Error(`judge backup failed: HTTP ${bak.status}`);
  }
  const buf = Buffer.from(await bak.arrayBuffer());
  if (buf.length < 100 || buf.subarray(0, 15).toString("utf8") !== "SQLite format 3") {
    throw new Error("judge backup: response is not a SQLite file");
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
}

function backupProdViaFly(destPath) {
  if (!process.env.FLY_API_TOKEN && process.env.FLY_KEY) {
    process.env.FLY_API_TOKEN = process.env.FLY_KEY;
  }
  if (!process.env.FLY_API_TOKEN) {
    throw new Error(
      "FLY_API_TOKEN (or FLY_KEY) is not set for Fly fallback path",
    );
  }
  const fly = flyBin();
  const remoteJs = [
    `import Database from 'better-sqlite3';`,
    `import fs from 'node:fs';`,
    `const db = new Database('${PROD_DB}', { fileMustExist: true });`,
    `try { db.backup('${PROD_TMP}'); } finally { db.close(); }`,
    `fs.accessSync('${PROD_TMP}');`,
    `console.log('ok');`,
  ].join("");

  run(fly, [
    "ssh",
    "console",
    "--app",
    APP,
    "-C",
    `node --input-type=module -e ${JSON.stringify(remoteJs)}`,
  ]);
  run(fly, ["ssh", "sftp", "get", "--app", APP, PROD_TMP, destPath], {
    stdio: "inherit",
  });
  try {
    run(fly, [
      "ssh",
      "console",
      "--app",
      APP,
      "-C",
      `rm -f ${PROD_TMP}`,
    ]);
  } catch {
    console.warn(`warning: could not remove remote temp ${PROD_TMP}`);
  }
}

async function backupProd(opts = {}) {
  const { kind, destPath, reason } = chooseDestination("prod", opts);
  console.log(`Pulling prod SQLite from ${PROD_URL}…`);
  try {
    await backupProdViaJudge(destPath);
    console.log("Source: judge HTTP backup");
  } catch (err) {
    console.warn(
      `Judge HTTP backup failed (${err instanceof Error ? err.message : err}); trying Fly SSH…`,
    );
    backupProdViaFly(destPath);
    console.log("Source: Fly SSH snapshot + sftp");
  }
  return reportSaved(destPath, kind, reason);
}

function usage() {
  console.log(`Usage:
  npm run db:backup [-- --db <path>] [--scratch|--always-permanent]
  npm run db:backup:prod [-- --scratch|--always-permanent]
  npm run db:backup:prod:always-permanent

Inspect pulls: 24h permanent cadence (else scratch).
Merge of a migration PR: --always-permanent (even if last permanent is <24h).
CI deploy on main applies migrations on Fly; do not hand-migrate prod.`);
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  usage();
  process.exit(0);
}

try {
  if (args.prod) {
    await backupProd(args);
  } else {
    await backupLocal(localDbPath(args.db), "local", args);
  }
} catch (err) {
  console.error(String(err instanceof Error ? err.message : err));
  process.exit(1);
}
