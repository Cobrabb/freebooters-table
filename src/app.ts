import express from "express";
import { mapRouter } from "./map/routes.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./db/client.js";
import type { AppEnv } from "./config/env.js";
import { createAuthRouter } from "./auth/routes.js";
import {
  isJudgeSession,
  requireSession,
  type AuthedRequest,
} from "./auth/middleware.js";
import { PinRateLimiter } from "./auth/rateLimit.js";
import {
  createCharacterRouter,
  type CharacterEventSink,
} from "./characters/routes.js";
import {
  createChargenRouter,
  type ChargenEventSink,
} from "./chargen/routes.js";
import {
  createJudgeRouter,
  type JudgeEventSink,
} from "./judge/routes.js";
import {
  createSuggestionsRouter,
  type SuggestionEventSink,
} from "./suggestions/routes.js";
import {
  createNotesRouter,
  type NoteEventSink,
} from "./notes/routes.js";
import {
  createShopsRouter,
  type ShopEventSink,
} from "./shops/routes.js";
import { seedDefaultShops } from "./shops/store.js";
import {
  createWhiteboardsRouter,
  type WhiteboardEventSink,
} from "./whiteboards/routes.js";
import { createPlaybookRouter } from "./playbooks/routes.js";
import {
  createRingPuzzleRouter,
  type RingPuzzleEventSink,
} from "./ringPuzzle/routes.js";
import { createDeathLogRouter } from "./deathLog/routes.js";
import { resolvePlayerId } from "./auth/player.js";
import { clientUserAgent, readSessionFromRequest } from "./auth/session.js";
import { isMobileUserAgent } from "./mobile/detect.js";
import { requestLogger } from "./http/requestLog.js";
import { editContextMiddleware } from "./history/context.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(
  env: AppEnv,
  db: AppDatabase,
  events: CharacterEventSink &
    ChargenEventSink &
    SuggestionEventSink &
    JudgeEventSink &
    NoteEventSink &
    ShopEventSink &
    WhiteboardEventSink &
    RingPuzzleEventSink & {
      broadcastOffer?: (payload: unknown) => void;
      disconnectSessions?: (ids: Set<string>) => void;
    } = {},
) {
  const app = express();
  const limiter = new PinRateLimiter(
    env.pinMaxFailures,
    env.pinWindowMs,
    env.pinLockoutMs,
  );

  seedDefaultShops(db);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(requestLogger());
  app.use("/api/map", mapRouter(env, db));
  app.use(express.json({ limit: "512kb" }));
  app.use(editContextMiddleware());

  app.get("/health", (_req, res) => {
    let schemaVersion: string | null = null;
    try {
      const row = db
        .prepare("SELECT value FROM meta WHERE key = ?")
        .get("schema_version") as { value: string } | undefined;
      schemaVersion = row?.value ?? null;
    } catch {
      schemaVersion = null;
    }

    res.json({
      ok: true,
      service: "freebooters-table",
      env: env.nodeEnv,
      sitePinConfigured: true,
      judgePinConfigured: true,
      auth: "pin-session",
      database: {
        path: env.databasePath,
        schemaVersion,
      },
    });
  });

  app.use(
    "/auth",
    createAuthRouter(env, db, env.sitePinHash, limiter, env.judgePinHash, ids => events.disconnectSessions?.(ids)),
  );

  const api = express.Router();
  api.use(requireSession(env, db));
  api.get("/ping", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const role = req.session!.role;
    res.json({
      ok: true,
      pong: true,
      sessionId: req.session!.id,
      playerId,
      role,
      isJudge: isJudgeSession(req.session),
    });
  });
  api.use("/characters", createCharacterRouter(env, db, events));
  api.use("/chargen", createChargenRouter(env, db, events));
  api.use("/notes", createNotesRouter(env, db, events));
  api.use("/whiteboards", createWhiteboardsRouter(env, db, events));
  api.use("/suggestions", createSuggestionsRouter(env, db, events));
  api.use("/shops", createShopsRouter(env, db, events));
  api.use("/judge", createJudgeRouter(env, db, events));
  api.use("/playbooks", createPlaybookRouter(env, db));
  api.use("/ring-puzzle", createRingPuzzleRouter(env, db, events));
  api.use("/death-log", createDeathLogRouter(env, db, events));
  app.use("/api", api);

  const publicDir = path.resolve(__dirname, "../public");
  app.get("/rough.js", (_, res) => {
    res.sendFile(path.resolve(__dirname, "../node_modules/roughjs/bundled/rough.js"));
  });

  function sendPinPage(res: express.Response): void {
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, "/");
  }

  // One-off page. One-off pages are not linked from the main table.
  app.get(["/ring-puzzle", "/ring-puzzle.html"], (req, res) => {
    const session = readSessionFromRequest(db, env, req);
    if (!session) {
      sendPinPage(res);
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(path.join(publicDir, "ring-puzzle.html"));
  });

  function requestIsMobile(req: express.Request): boolean {
    return isMobileUserAgent(clientUserAgent(req));
  }

  app.get(["/", "/index.html", "/mobile.html"], (req, res, next) => {
    res.setHeader("Vary", "User-Agent");
    res.setHeader("Cache-Control", "no-store");
    const mobile = requestIsMobile(req);
    const pathName = req.path;

    if (pathName === "/mobile.html") {
      if (!mobile) {
        res.redirect(302, "/");
        return;
      }
      res.sendFile(path.join(publicDir, "mobile.html"));
      return;
    }

    if (pathName === "/index.html") {
      res.sendFile(path.join(publicDir, "index.html"));
      return;
    }

    if (mobile) {
      res.sendFile(path.join(publicDir, "mobile.html"));
      return;
    }

    next();
  });

  app.use(express.static(publicDir));

  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  return app;
}
