import { createHash } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { Router, type Response } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { isSixDigitPin, verifyPin } from "./pin.js";
import { PinRateLimiter } from "./rateLimit.js";
import { requireJudge, requireSession, type AuthedRequest } from "./middleware.js";
import {
  clearSessionCookie,
  clientIp,
  createSession,
  destroySession,
  readSessionFromRequest,
  setSessionCookie,
  type SessionRole,
} from "./session.js";
import { resolvePlayerId } from "./player.js";
import { rememberJudgeOwner } from "../judge/owners.js";

export function createAuthRouter(
  env: AppEnv,
  db: AppDatabase,
  pinHash: string,
  limiter: PinRateLimiter,
  judgePinHash: string = env.judgePinHash,
  disconnectSessions?: (ids: Set<string>) => void,
): Router {
  const router = Router();

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const judge = process.env.GOOGLE_JUDGE_EMAIL?.trim().toLowerCase();
  const players = new Set(process.env.GOOGLE_PLAYER_EMAILS?.toLowerCase().split(",").map(s => s.trim()));
  const google = clientId && judge ? new OAuth2Client(clientId) : null;
  const pinEnabled = process.env.PIN_ENABLED !== "false";
  if (!pinEnabled && !google) throw new Error("Configure Google before disabling PIN access");

  router.get("/config", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ clientId: google ? clientId : null, pinEnabled });
  });

  const invited = db.prepare("SELECT 1 FROM google_invites WHERE email = ?");
  const revoked = db.prepare("SELECT 1 FROM google_revocations WHERE email = ?");
  function allowed(email: string) {
    return (players.has(email) || !!invited.get(email)) && !revoked.get(email);
  }
  router.use("/invites", requireJudge(env, db), (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!google) return res.sendStatus(503);
    next();
  });
  router.get("/invites", (_req, res) => {
    const emails = new Set(players);
    for (const row of db.prepare("SELECT email FROM google_invites").all() as {email:string}[]) {
      emails.add(row.email);
    }
    res.json({ emails: [...emails].filter(email => email && email !== judge && allowed(email)).sort() });
  });
  router.all("/invites", (req, res) => {
    if (req.method !== "POST" && req.method !== "DELETE") return res.sendStatus(405);
    if (!req.is("application/json") || req.get("X-Table-Invite") !== "player") return res.sendStatus(403);
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (email === judge || email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
      return res.sendStatus(400);
    }
    if (req.method === "DELETE") {
      if (!allowed(email)) return res.sendStatus(404);
      const removed = db.transaction(() => {
        db.prepare("DELETE FROM google_invites WHERE email = ?").run(email);
        // Override configured addresses without requiring a redeploy.
        db.prepare("INSERT OR IGNORE INTO google_revocations (email) VALUES (?)").run(email);
        // Older Google sessions cannot be attributed to a specific address.
        return db.prepare(`DELETE FROM sessions WHERE role = 'player' AND
          (google_email = ? OR (google_email IS NULL AND player_id GLOB 'google_*'))
          RETURNING id`).all(email) as {id:string}[];
      })();
      disconnectSessions?.(new Set(removed.map(row => row.id)));
      return res.sendStatus(204);
    }
    db.transaction(() => {
      db.prepare("DELETE FROM google_revocations WHERE email = ?").run(email);
      if (!players.has(email)) db.prepare("INSERT OR IGNORE INTO google_invites (email) VALUES (?)").run(email);
    })();
    res.set("Cache-Control", "no-store").json({ email });
  });

  router.post("/google", async (req, res) => {
    if (!google || !clientId) return res.sendStatus(404);
    // Require a same-origin fetch, never a cross-site form POST.
    if (!req.is("application/json") || req.get("X-Table-Login") !== "google") return res.sendStatus(403);
    const credential = req.body?.credential;
    if (typeof credential !== "string" || credential.length > 8192) return res.sendStatus(400);
    let payload;
    try {
      payload = (await google.verifyIdToken({ idToken: credential, audience: clientId })).getPayload();
    } catch {
      return res.sendStatus(401);
    }
    const email = payload?.email?.toLowerCase();
    if (!payload?.sub || !payload.email_verified || !email ||
        (!email.endsWith("@gmail.com") && !payload.hd) ||
        (email !== judge && !allowed(email))) return res.sendStatus(403);
    const playerId = "google_" + createHash("sha256").update(payload.sub).digest("base64url");
    login(req, res, email === judge ? "judge" : "player", playerId, email);
  });

  router.post("/pin", (req, res) => {
    if (!pinEnabled) return res.sendStatus(403);
    const ip = clientIp(req);
    const limited = limiter.check(ip);
    if (!limited.ok) {
      res.setHeader("Retry-After", String(limited.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: "too_many_attempts",
        retryAfterSec: limited.retryAfterSec,
      });
      return;
    }

    const pin = (req.body as { pin?: unknown } | undefined)?.pin;
    if (!isSixDigitPin(pin)) {
      const after = limiter.recordFailure(ip);
      if (!after.ok) {
        res.setHeader("Retry-After", String(after.retryAfterSec));
        res.status(429).json({
          ok: false,
          error: "too_many_attempts",
          retryAfterSec: after.retryAfterSec,
        });
        return;
      }
      res.status(400).json({ ok: false, error: "invalid_pin_format" });
      return;
    }

    // Verify both hashes (no PIN values in logs). Prefer judge when both match.
    const playerOk = verifyPin(pin, pinHash);
    const judgeOk = verifyPin(pin, judgePinHash);
    if (!playerOk && !judgeOk) {
      const after = limiter.recordFailure(ip);
      if (!after.ok) {
        res.setHeader("Retry-After", String(after.retryAfterSec));
        res.status(429).json({
          ok: false,
          error: "too_many_attempts",
          retryAfterSec: after.retryAfterSec,
        });
        return;
      }
      res.status(401).json({ ok: false, error: "invalid_pin" });
      return;
    }

    const role: SessionRole = judgeOk ? "judge" : "player";
    limiter.recordSuccess(ip);
    const playerId = resolvePlayerId(req, res, env);
    login(req, res, role, playerId);
  });

  function login(req: AuthedRequest, res: Response, role: SessionRole, playerId: string, googleEmail?: string) {
    const { token, record } = createSession(db, env, role, {
      playerId, googleEmail,
    });
    if (role === "judge") rememberJudgeOwner(db, playerId);
    (req as AuthedRequest).session = record;
    setSessionCookie(res, env, token);
    res.json({
      ok: true,
      playerId,
      role: record.role,
      isJudge: record.role === "judge",
      session: {
        expiresAt: record.expiresAt,
        role: record.role,
      },
    });
  }

  router.post("/logout", (req: AuthedRequest, res) => {
    req.session = readSessionFromRequest(db, env, req) ?? undefined;
    destroySession(db, env, req);
    clearSessionCookie(res, env);
    res.json({ ok: true });
  });

  router.get("/me", requireSession(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const role = req.session!.role;
    res.json({
      ok: true,
      playerId,
      role,
      isJudge: role === "judge",
      session: {
        id: req.session!.id,
        expiresAt: req.session!.expiresAt,
        createdAt: req.session!.createdAt,
        role,
      },
    });
  });

  return router;
}
