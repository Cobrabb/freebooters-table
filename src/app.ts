import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./db/client.js";
import type { AppEnv } from "./config/env.js";
import { createAuthRouter } from "./auth/routes.js";
import { requireSession, type AuthedRequest } from "./auth/middleware.js";
import { PinRateLimiter } from "./auth/rateLimit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(env: AppEnv, db: AppDatabase) {
  const app = express();
  const limiter = new PinRateLimiter(
    env.pinMaxFailures,
    env.pinWindowMs,
    env.pinLockoutMs,
  );

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "64kb" }));

  // Public liveness — no session, no PIN details.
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
      auth: "pin-session",
      database: {
        path: env.databasePath,
        schemaVersion,
      },
    });
  });

  app.use("/auth", createAuthRouter(env, db, env.sitePinHash, limiter));

  // Gated REST surface — expand in later slices.
  const api = express.Router();
  api.use(requireSession(env, db));
  api.get("/ping", (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      pong: true,
      sessionId: req.session!.id,
    });
  });
  app.use("/api", api);

  const publicDir = path.resolve(__dirname, "../public");
  app.use(express.static(publicDir));

  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  return app;
}
