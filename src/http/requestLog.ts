import type { NextFunction, Request, Response } from "express";
import type { SessionRecord } from "../auth/session.js";
import { requestActor, type RequestActor } from "../auth/actor.js";

/**
 * GETs the table polls every 2 s. Logging them would bury the real actions,
 * so only their failures are logged.
 */
const QUIET_POLLS = new Set(["/api/characters", "/api/ring-puzzle"]);

export type LogWriter = (line: string) => void;

function quote(value: string): string {
  return JSON.stringify(value);
}

/** `key=value` fields; free text is JSON-quoted so a name or UA can't break the line. */
export function actorLogFields(actor: RequestActor): string {
  const parts = [`role=${actor.role}`];
  if (actor.displayName) parts.push(`name=${quote(actor.displayName)}`);
  if (actor.playerId) parts.push(`pid=${actor.playerId}`);
  if (actor.sessionId) parts.push(`sess=${actor.sessionId}`);
  parts.push(`ip=${quote(actor.ip)}`);
  parts.push(`ua=${quote(actor.userAgent ?? "")}`);
  return parts.join(" ");
}

function requestPath(req: Request): string {
  const raw = req.originalUrl || req.url || "/";
  const q = raw.indexOf("?");
  return q === -1 ? raw : raw.slice(0, q);
}

/** Only API and auth calls; pages, static assets and `/health` are skipped. */
export function shouldLogRequest(path: string): boolean {
  return path.startsWith("/api/") || path === "/api" || path.startsWith("/auth/");
}

function isQuietPoll(method: string, path: string, status: number): boolean {
  return method === "GET" && QUIET_POLLS.has(path) && status < 400;
}

function routePattern(req: Request): string | null {
  const route = (req as Request & { route?: { path?: unknown } }).route;
  if (!route || typeof route.path !== "string") return null;
  return `${req.baseUrl}${route.path === "/" ? "" : route.path}` || "/";
}

/**
 * One stdout line per API/auth request: who (role, display name, player id,
 * short session id), client IP, user agent, method, path, status, duration.
 * Bodies, query strings, PINs and cookie values are never logged.
 */
export function requestLogger(write: LogWriter = (line) => console.log(line)) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const path = requestPath(req);
    if (!shouldLogRequest(path)) {
      next();
      return;
    }
    const started = process.hrtime.bigint();
    res.once("close", () => {
      const status = res.statusCode;
      if (isQuietPoll(req.method, path, status)) return;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const session = (req as Request & { session?: SessionRecord }).session ?? null;
      const route = routePattern(req);
      const fields = [
        "[req]",
        req.method,
        path,
        String(status),
        `${ms.toFixed(1)}ms`,
      ];
      if (!res.writableFinished) fields.push("aborted");
      if (route && route !== path) fields.push(`route=${route}`);
      fields.push(actorLogFields(requestActor(req, session)));
      write(fields.join(" "));
    });
    next();
  };
}
