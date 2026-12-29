import { Router, json } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession } from "../auth/middleware.js";
import { worldMap } from "./schema.js";

export function mapRouter(env: AppEnv, db: AppDatabase) {
  const router = Router();
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_map (id INTEGER PRIMARY KEY, document TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS map_notes (
      poi_id TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS map_published (poi_id TEXT PRIMARY KEY);
  `);
  const current = db.prepare("SELECT document FROM world_map WHERE id=1");
  const readNotes = db.prepare("SELECT body, revision FROM map_notes JOIN map_published USING(poi_id) WHERE poi_id=?");
  router.put("/", (req, res, next) => {
    const token = req.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const hash = env.mapSyncHash;
    if (!token || !hash || !/^[a-f0-9]{64}$/.test(hash) ||
        !timingSafeEqual(createHash("sha256").update(token).digest(), Buffer.from(hash, "hex"))) {
      return res.sendStatus(401);
    }
    next();
  }, json({ limit: "12mb" }), (req, res) => {
    const parsed = worldMap.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const map = parsed.data;
    db.transaction(() => {
      db.prepare("INSERT OR REPLACE INTO world_map VALUES (1, ?)").run(JSON.stringify(map));
      const ensure = db.prepare("INSERT OR IGNORE INTO map_notes (poi_id) VALUES (?)");
      db.exec("DELETE FROM map_published");
      const publish = db.prepare("INSERT OR IGNORE INTO map_published VALUES (?)");
      for (const poi of map.places) {
        ensure.run(poi.poi_id);
        publish.run(poi.poi_id);
      }
    })();
    res.json({ places: map.places.length });
  });

  router.use(requireSession(env, db), json({ limit: "512kb" }));
  router.get("/", (_, res) => {
    const row = current.get() as { document: string } | undefined;
    res.set("Cache-Control", "no-store").type("json").send(row?.document ?? "null");
  });
  router.get("/notes", (req, res) => {
    const note = typeof req.query.id === "string" && readNotes.get(req.query.id);
    if (!note) return res.sendStatus(404);
    res.set("Cache-Control", "no-store").json(note);
  });
  const edit = z.object({ id: z.string(), body: z.string().max(20000), revision: z.int().nonnegative() });
  router.put("/notes", (req, res) => {
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const { id, body, revision } = parsed.data;
    const updated = db.prepare(`UPDATE map_notes SET body=?, revision=revision+1
      WHERE poi_id=? AND revision=? AND poi_id IN (SELECT poi_id FROM map_published)
      RETURNING body, revision`).get(body, id, revision);
    if (!updated) return res.sendStatus(409);
    res.json(updated);
  });
  return router;
}
