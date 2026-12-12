import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDatabase } from "./db/client.js";
import type { AppEnv } from "./config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(env: AppEnv, db: AppDatabase) {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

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
      // Confirms PIN config is loaded without exposing the value.
      sitePinConfigured: /^\d{6}$/.test(env.sitePin),
      database: {
        path: env.databasePath,
        schemaVersion,
      },
    });
  });

  const publicDir = path.resolve(__dirname, "../public");
  app.use(express.static(publicDir));

  // Placeholder shell only — SPA deep routes arrive with the table UI slice.
  app.get("/", (_req, res) => {
    res.sendFile(path.join(publicDir, "index.html"));
  });

  return app;
}
