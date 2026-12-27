import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { isSixDigitPin, verifyPin } from "./pin.js";
import { PinRateLimiter } from "./rateLimit.js";
import { requireSession, type AuthedRequest } from "./middleware.js";
import {
  clearSessionCookie,
  clientIp,
  clientUserAgent,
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
): Router {
  const router = Router();

  router.post("/pin", (req, res) => {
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
    const { token, record } = createSession(db, env, ip, role, {
      userAgent: clientUserAgent(req),
      playerId,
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
  });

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
