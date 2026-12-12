import { config as loadDotenv } from "dotenv";
import path from "node:path";

loadDotenv();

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

/** Six-digit numeric site PIN. Full auth lands in the pin-session slice. */
function parseSitePin(raw: string): string {
  if (!/^\d{6}$/.test(raw)) {
    throw new Error("SITE_PIN must be exactly 6 digits");
  }
  return raw;
}

const dataDir = path.resolve(requireEnv("DATA_DIR", "./data"));
const databasePath = path.resolve(
  requireEnv("DATABASE_PATH", path.join(dataDir, "app.db")),
);

export const env = {
  port: parsePort(requireEnv("PORT", "3000")),
  host: requireEnv("HOST", "127.0.0.1"),
  dataDir,
  databasePath,
  /** Loaded for the upcoming auth slice; not enforced on requests yet. */
  sitePin: parseSitePin(requireEnv("SITE_PIN", "123456")),
  sessionSecret: requireEnv(
    "SESSION_SECRET",
    "dev-only-change-me-before-any-real-use",
  ),
  nodeEnv: process.env.NODE_ENV ?? "development",
} as const;

export type AppEnv = typeof env;
