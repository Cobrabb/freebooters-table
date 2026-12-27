import type { IncomingMessage } from "node:http";
import { readPlayerId } from "./player.js";
import {
  clientIp,
  clientUserAgent,
  parseCookies,
  type SessionRecord,
} from "./session.js";

/** Client-set label cookie (`public/app.js`); not a credential. */
export const DISPLAY_NAME_COOKIE = "ft_display_name";

export type ActorRole = "judge" | "player" | "anon";

/** Who made a request. Never holds PINs or cookie secrets. */
export type RequestActor = {
  role: ActorRole;
  playerId: string | null;
  displayName: string | null;
  /** Short prefix of the stored session id (itself a sha256 of the token). */
  sessionId: string | null;
  ip: string;
  userAgent: string | null;
};

const SESSION_ID_CHARS = 12;

export function shortSessionId(sessionId: string | null | undefined): string | null {
  if (!sessionId) return null;
  return sessionId.slice(0, SESSION_ID_CHARS);
}

export function readDisplayName(req: IncomingMessage): string | null {
  const raw = parseCookies(req.headers.cookie)[DISPLAY_NAME_COOKIE];
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32);
  return cleaned || null;
}

export function requestActor(
  req: IncomingMessage & { ip?: string; session?: SessionRecord | null },
  session: SessionRecord | null = req.session ?? null,
): RequestActor {
  return {
    role: session ? session.role : "anon",
    playerId: readPlayerId(req) ?? session?.playerId ?? null,
    displayName: readDisplayName(req),
    sessionId: shortSessionId(session?.id),
    ip: clientIp(req),
    userAgent: clientUserAgent(req),
  };
}
