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
};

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

export function clientIp(req: IncomingMessage): string {
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length > 0) {
    return xf.split(",")[0]!.trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

function normalizeRole(raw: unknown): SessionRole {
  return raw === "judge" ? "judge" : "player";
}

export function createSession(
  db: AppDatabase,
  env: AppEnv,
  ip: string,
  role: SessionRole = "player",
): { token: string; record: SessionRecord } {
  const token = randomBytes(32).toString("base64url");
  const id = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + env.sessionTtlSec * 1000);
  const createdAt = now.toISOString();
  const expiresAt = expires.toISOString();
  const sessionRole = normalizeRole(role);

  db.prepare(
    `INSERT INTO sessions (id, created_at, expires_at, last_seen_at, ip, role)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, createdAt, expiresAt, createdAt, ip, sessionRole);

  return {
    token: signToken(token, env.sessionSecret),
    record: {
      id,
      createdAt,
      expiresAt,
      lastSeenAt: createdAt,
      ip,
      role: sessionRole,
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
              last_seen_at AS lastSeenAt, ip, role
       FROM sessions WHERE id = ?`,
    )
    .get(id) as
    | (Omit<SessionRecord, "role"> & { role?: string | null })
    | undefined;
  if (!row) return null;
  if (Date.parse(row.expiresAt) <= Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(id);
    return null;
  }
  const lastSeenAt = new Date().toISOString();
  db.prepare(`UPDATE sessions SET last_seen_at = ? WHERE id = ?`).run(
    lastSeenAt,
    id,
  );
  return {
    id: row.id,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastSeenAt,
    ip: row.ip,
    role: normalizeRole(row.role),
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
