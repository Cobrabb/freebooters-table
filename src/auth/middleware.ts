import type { NextFunction, Request, Response } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { readSessionFromRequest, type SessionRecord } from "./session.js";

export type AuthedRequest = Request & { session?: SessionRecord };

export function requireSession(env: AppEnv, db: AppDatabase) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const session = readSessionFromRequest(db, env, req);
    if (!session) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    req.session = session;
    next();
  };
}
