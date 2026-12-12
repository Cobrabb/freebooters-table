import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { isSixDigitPin, verifyPin } from "./pin.js";
import { PinRateLimiter } from "./rateLimit.js";
import { requireSession, type AuthedRequest } from "./middleware.js";
import {
  clearSessionCookie,
  clientIp,
  createSession,
  destroySession,
  setSessionCookie,
} from "./session.js";
import { resolvePlayerId } from "./player.js";

export function createAuthRouter(
  env: AppEnv,
  db: AppDatabase,
  pinHash: string,
  limiter: PinRateLimiter,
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

    if (!verifyPin(pin, pinHash)) {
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

    limiter.recordSuccess(ip);
    const { token, record } = createSession(db, env, ip);
    setSessionCookie(res, env, token);
    const playerId = resolvePlayerId(req, res, env);
    res.json({
      ok: true,
      playerId,
      session: {
        expiresAt: record.expiresAt,
      },
    });
  });

  router.post("/logout", (req, res) => {
    destroySession(db, env, req);
    clearSessionCookie(res, env);
    res.json({ ok: true });
  });

  router.get("/me", requireSession(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    res.json({
      ok: true,
      playerId,
      session: {
        id: req.session!.id,
        expiresAt: req.session!.expiresAt,
        createdAt: req.session!.createdAt,
      },
    });
  });


  return router;
}
