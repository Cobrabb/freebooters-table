import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Response } from "express";
import type { AppEnv } from "../config/env.js";
import { parseCookies } from "./session.js";

export const PLAYER_COOKIE = "ft_player";
const PLAYER_TTL_SEC = 60 * 60 * 24 * 365; // 1 year — ownership across re-PIN

function cookieFlags(env: AppEnv, maxAge: number): string[] {
  const parts = ["Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (env.secureCookies) parts.push("Secure");
  return parts;
}

/** Stable player id for character ownership (survives new session cookies). */
export function resolvePlayerId(
  req: IncomingMessage,
  res: Response,
  env: AppEnv,
): string {
  const authenticated = (req as IncomingMessage & { session?: { playerId?: string | null } }).session?.playerId;
  if (authenticated) return authenticated;
  const cookies = parseCookies(req.headers.cookie);
  const existing = cookies[PLAYER_COOKIE]?.trim();
  if (existing && !existing.startsWith("google_") && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
    return existing;
  }
  const id = randomBytes(18).toString("base64url");
  res.append(
    "Set-Cookie",
    [`${PLAYER_COOKIE}=${encodeURIComponent(id)}`, ...cookieFlags(env, PLAYER_TTL_SEC)].join(
      "; ",
    ),
  );
  return id;
}

export function readPlayerId(req: IncomingMessage): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const existing = cookies[PLAYER_COOKIE]?.trim();
  if (existing && !existing.startsWith("google_") && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) return existing;
  return null;
}
