import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Response } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";

export const SESSION_COOKIE = "ft_session";

export type SessionRole = "player" | "judge";

export type SessionRecord = {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  ip: string | null;
  role: SessionRole;
  userAgent: string | null;
  playerId: string | null;
};

const USER_AGENT_MAX = 512;
/** Same cookie `auth/player.ts` uses; parsed here to avoid a circular import. */
const PLAYER_COOKIE = "ft_player";
const PLAYER_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function signToken(token: string, secret: string): string {
  const sig = createHash("sha256")
    .update(`${token}.${secret}`, "utf8")
    .digest("base64url");
  return `${token}.${sig}`;
}

function unsignToken(value: string, secret: string): string | null {
  const idx = value.lastIndexOf(".");
  if (idx <= 0) return null;
  const token = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  const expected = createHash("sha256")
    .update(`${token}.${secret}`, "utf8")
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  return token;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const raw = trimmed.slice(eq + 1).trim();
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

/**
 * Fly's proxy sets `Fly-Client-IP` to the real caller; the first
 * `X-Forwarded-For` entry is client-supplied and can be spoofed.
 */
export function clientIp(req: IncomingMessage & { ip?: string }): string {
  const fly = req.headers["fly-client-ip"];
  const flyValue = (Array.isArray(fly) ? fly[0] : fly)?.trim();
  if (flyValue) return flyValue;
  if (typeof req.ip === "string" && req.ip) return req.ip;
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length > 0) {
    return xf.split(",")[0]!.trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

export function clientUserAgent(req: IncomingMessage): string | null {
  const raw = req.headers["user-agent"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, USER_AGENT_MAX);
  return trimmed.length > 0 ? trimmed : null;
}

function clientPlayerId(req: IncomingMessage): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const existing = cookies[PLAYER_COOKIE]?.trim();
  if (existing && PLAYER_ID_RE.test(existing)) return existing;
  return null;
}

function normalizeOptionalText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeRole(raw: unknown): SessionRole {
  return raw === "judge" ? "judge" : "player";
}

export function createSession(
  db: AppDatabase,
  env: AppEnv,
  ip: string,
  role: SessionRole = "player",
  client: { userAgent?: string | null; playerId?: string | null } = {},
): { token: string; record: SessionRecord } {
  const token = randomBytes(32).toString("base64url");
  const id = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + env.sessionTtlSec * 1000);
  const createdAt = now.toISOString();
  const expiresAt = expires.toISOString();
  const sessionRole = normalizeRole(role);
  const userAgent =
    normalizeOptionalText(client.userAgent)?.slice(0, USER_AGENT_MAX) ?? null;
  const playerId = normalizeOptionalText(client.playerId);

  db.prepare(
    `INSERT INTO sessions (id, created_at, expires_at, last_seen_at, ip, role, user_agent, player_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, createdAt, expiresAt, createdAt, ip, sessionRole, userAgent, playerId);

  return {
    token: signToken(token, env.sessionSecret),
    record: {
      id,
      createdAt,
      expiresAt,
      lastSeenAt: createdAt,
      ip,
      role: sessionRole,
      userAgent,
      playerId,
    },
  };
}

export function readSessionFromRequest(
  db: AppDatabase,
  env: AppEnv,
  req: IncomingMessage,
): SessionRecord | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return null;
  const token = unsignToken(raw, env.sessionSecret);
  if (!token) return null;
  const id = hashToken(token);
  const row = db
    .prepare(
      `SELECT id, created_at AS createdAt, expires_at AS expiresAt,
              last_seen_at AS lastSeenAt, ip, role,
              user_agent AS userAgent, player_id AS playerId
       FROM sessions WHERE id = ?`,
    )
    .get(id) as
    | (Omit<SessionRecord, "role" | "userAgent" | "playerId"> & {
        role?: string | null;
        userAgent?: string | null;
        playerId?: string | null;
      })
    | undefined;
  if (!row) return null;
  if (Date.parse(row.expiresAt) <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(id);
    return null;
  }
  const lastSeenAt = new Date().toISOString();
  const userAgent = clientUserAgent(req) ?? normalizeOptionalText(row.userAgent);
  const playerId = clientPlayerId(req) ?? normalizeOptionalText(row.playerId);
  db.prepare(
    `UPDATE sessions
     SET last_seen_at = ?, user_agent = ?, player_id = ?
     WHERE id = ?`,
  ).run(lastSeenAt, userAgent, playerId, id);
  return {
    id: row.id,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastSeenAt,
    ip: row.ip,
    role: normalizeRole(row.role),
    userAgent,
    playerId,
  };
}

export function destroySession(
  db: AppDatabase,
  env: AppEnv,
  req: IncomingMessage,
): void {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE];
  if (!raw) return;
  const token = unsignToken(raw, env.sessionSecret);
  if (!token) return;
  db.prepare(`DELETE FROM sessions WHERE id = ?`).run(hashToken(token));
}

export function setSessionCookie(
  res: Response,
  env: AppEnv,
  signedToken: string,
): void {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(signedToken)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${env.sessionTtlSec}`,
  ];
  if (env.secureCookies) {
    parts.push("Secure");
  }
  res.append("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(res: Response, env: AppEnv): void {
  const parts = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (env.secureCookies) {
    parts.push("Secure");
  }
  res.append("Set-Cookie", parts.join("; "));
}
