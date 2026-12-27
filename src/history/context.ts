import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import { requestActor, type RequestActor } from "../auth/actor.js";
import type { SessionRecord } from "../auth/session.js";

export type EditContext = {
  /** Resolved when a write is recorded, after `requireSession` has run. */
  actor: () => RequestActor;
  /** `METHOD /path` of the request that made the edit. */
  source: string | null;
};

const storage = new AsyncLocalStorage<EditContext>();

export const SYSTEM_ACTOR: RequestActor = {
  role: "anon",
  playerId: null,
  displayName: "System",
  sessionId: null,
  ip: "",
  userAgent: null,
};

export function runWithEditContext<T>(ctx: EditContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function currentEditContext(): EditContext | null {
  return storage.getStore() ?? null;
}

/**
 * Must run after body parsing: the body parser's stream callbacks would
 * otherwise drop the async context before the route handler runs.
 */
export function editContextMiddleware() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const raw = req.originalUrl || req.url || "/";
    const q = raw.indexOf("?");
    const path = q === -1 ? raw : raw.slice(0, q);
    storage.run(
      {
        actor: () =>
          requestActor(req, (req as Request & { session?: SessionRecord }).session ?? null),
        source: `${req.method} ${path}`,
      },
      next,
    );
  };
}
