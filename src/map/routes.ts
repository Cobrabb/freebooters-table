import { Router, json } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { requireSession } from "../auth/middleware.js";
import { worldMap } from "./schema.js";
import { fallenAt, initializeDeathPlaces } from "./deaths.js";

export function mapRouter(env: AppEnv, db: AppDatabase) {
  const router = Router();
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_map (id INTEGER PRIMARY KEY, document TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS map_notes (
      poi_id TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS map_published (poi_id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS map_names (poi_id TEXT PRIMARY KEY, alias TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS map_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, poi_id TEXT UNIQUE NOT NULL
    );
    INSERT INTO map_locations (poi_id)
      SELECT poi_id FROM map_notes EXCEPT SELECT poi_id FROM map_locations;
  `);
  initializeDeathPlaces(db);
  const current = db.prepare("SELECT document FROM world_map WHERE id=1");
  const published = db.prepare("SELECT id, poi_id, alias FROM map_locations JOIN map_published USING(poi_id) LEFT JOIN map_names USING(poi_id)");
  const readNotes = db.prepare(`SELECT body, revision, alias FROM map_notes LEFT JOIN map_names USING(poi_id)
    JOIN map_published USING(poi_id) JOIN map_locations USING(poi_id) WHERE id=?`);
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
      const identify = db.prepare("INSERT OR IGNORE INTO map_locations (poi_id) VALUES (?)");
      db.exec("DELETE FROM map_published");
      const publish = db.prepare("INSERT OR IGNORE INTO map_published VALUES (?)");
      for (const poi of map.places) {
        ensure.run(poi.poi_id);
        identify.run(poi.poi_id);
        publish.run(poi.poi_id);
      }
    })();
    res.json({ places: map.places.length });
  });

  router.use(requireSession(env, db), json({ limit: "512kb" }));
  router.put("/name", (req, res) => {
    const parsed = z.object({ id: z.int().positive(), alias: z.string().trim().max(60),
      previous: z.string().nullable() }).safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const { id, alias, previous } = parsed.data;
    const result = db.transaction(() => {
      const row = db.prepare(`SELECT poi_id, alias FROM map_locations JOIN map_published USING(poi_id)
        LEFT JOIN map_names USING(poi_id) WHERE id=?`).get(id) as { poi_id: string; alias: string | null } | undefined;
      if (!row) return 404;
      if (row.alias !== previous) return 409;
      if (alias) db.prepare("INSERT OR REPLACE INTO map_names VALUES (?, ?)").run(row.poi_id, alias);
      else db.prepare("DELETE FROM map_names WHERE poi_id=?").run(row.poi_id);
      return 200;
    })();
    if (result !== 200) return res.sendStatus(result);
    res.json({ alias: alias || null });
  });
  router.get(["/", "/places", "/locations"], (req, res) => {
    const row = current.get() as { document: string } | undefined;
    res.set("Cache-Control", "no-store");
    if (!row) return res.json(null);
    const map = worldMap.parse(JSON.parse(row.document));
    const locations = published.all() as { id: number; poi_id: string; alias: string | null }[];
    const ids = new Map(locations.map(location => [location.poi_id, location.id]));
    const aliases = new Map(locations.map(location => [location.poi_id, location.alias]));
    const places = map.places.map(({ poi_id, ...fields }) => ({ ...fields, id: ids.get(poi_id), alias: aliases.get(poi_id) }));
    if (req.path === "/places") return res.json(places.map(({ alias, name }) => alias || name));
    if (req.path === "/locations") return res.json(places.map(({ id, alias, name }) => ({ id, name: alias || name })));
    res.json({ background: map.background, elements: map.elements, places,
      initialId: ids.get("home-base-trefhalen") });
  });
  router.get("/notes", (req, res) => {
    const id = typeof req.query.id === "string" && /^[1-9]\d*$/.test(req.query.id) ? Number(req.query.id) : NaN;
    const note = Number.isSafeInteger(id) && readNotes.get(id);
    if (!note) return res.sendStatus(404);
    res.set("Cache-Control", "no-store").json({ ...note, fallen: fallenAt(db, id) });
  });
  const edit = z.object({ id: z.int().positive(), body: z.string().max(20000), revision: z.int().nonnegative() });
  router.put("/notes", (req, res) => {
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const { id, body, revision } = parsed.data;
    const updated = db.prepare(`UPDATE map_notes SET body=?, revision=revision+1
      WHERE poi_id=(SELECT poi_id FROM map_locations JOIN map_published USING(poi_id) WHERE id=?)
        AND revision=?
      RETURNING body, revision`).get(body, id, revision);
    if (!updated) return res.sendStatus(409);
    res.json(updated);
  });
  return router;
}
