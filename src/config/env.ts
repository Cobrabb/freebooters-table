import { config as loadDotenv } from "dotenv";
import path from "node:path";
import { hashPin } from "../auth/pin.js";

if (process.env.NODE_ENV !== "production") loadDotenv();

function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function parsePort(raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${raw}`);
  }
  return port;
}

function parseSitePin(raw: string): string {
  if (!/^\d{6}$/.test(raw)) {
    throw new Error("SITE_PIN must be exactly 6 digits");
  }
  return raw;
}

function parsePositiveInt(name: string, raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid ${name}: ${raw}`);
  }
  return n;
}

const dataDir = path.resolve(requireEnv("DATA_DIR", "./data"));
const databasePath = path.resolve(
  requireEnv("DATABASE_PATH", path.join(dataDir, "app.db")),
);

const nodeEnv = process.env.NODE_ENV ?? "development";
const production = nodeEnv === "production";
const sessionSecret = requireEnv(
  "SESSION_SECRET",
  "dev-only-change-me-before-any-real-use",
);

if (production && (sessionSecret.length < 32 || sessionSecret === "dev-only-change-me-before-any-real-use")) {
  throw new Error("Set a unique SESSION_SECRET of at least 32 characters");
}

/**
 * Prefer SITE_PIN_HASH / JUDGE_PIN_HASH (scrypt$…) in longer-lived envs.
 * Otherwise hash the plaintext once at boot and keep only the hash in memory.
 * Never log PIN values.
 */
function resolvePinHash(
  hashEnvName: string,
  pinEnvName: string,
  defaultPin: string,
): string {
  const preexisting = process.env[hashEnvName]?.trim();
  if (preexisting) {
    if (!preexisting.startsWith("scrypt$")) {
      throw new Error(
        `${hashEnvName} must use the scrypt$… format from hashPin()`,
      );
    }
    return preexisting;
  }
  const pin = parseSitePin(requireEnv(pinEnvName, production ? undefined : defaultPin));
  if (production && ["665544", "787878"].includes(pin)) throw new Error("Development PIN in production");
  return hashPin(pin);
}

export const env = {
  mapSyncHash: production ? process.env.MAP_SYNC_SHA256 :
    loadDotenv({ path: ".env.map-local", processEnv: {} }).parsed?.MAP_SYNC_SHA256,
  port: parsePort(requireEnv("PORT", "3000")),
  host: requireEnv("HOST", "127.0.0.1"),
  dataDir,
  databasePath,
  /** scrypt hash only — plaintext player PIN is not retained after boot. */
  sitePinHash: resolvePinHash("SITE_PIN_HASH", "SITE_PIN", "665544"),
  /** scrypt hash only — plaintext judge PIN is not retained after boot. */
  judgePinHash: resolvePinHash("JUDGE_PIN_HASH", "JUDGE_PIN", "787878"),
  sessionSecret,
  sessionTtlSec: parsePositiveInt(
    "SESSION_TTL_SEC",
    requireEnv("SESSION_TTL_SEC", String(60 * 60 * 24 * 7)),
  ),
  pinMaxFailures: parsePositiveInt(
    "PIN_MAX_FAILURES",
    requireEnv("PIN_MAX_FAILURES", "5"),
  ),
  pinWindowMs: parsePositiveInt(
    "PIN_WINDOW_MS",
    requireEnv("PIN_WINDOW_MS", String(15 * 60 * 1000)),
  ),
  pinLockoutMs: parsePositiveInt(
    "PIN_LOCKOUT_MS",
    requireEnv("PIN_LOCKOUT_MS", String(15 * 60 * 1000)),
  ),
  secureCookies:
    process.env.SECURE_COOKIES === "true" || nodeEnv === "production",
  nodeEnv,
} as const;

export type AppEnv = typeof env;
