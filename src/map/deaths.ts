import type { AppDatabase } from "../db/client.js";

function key(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

// Only match public labels. A duplicate name cannot identify a marker safely.
function publishedNames(db: AppDatabase) {
  const rows = db.prepare(`SELECT l.id, n.alias, json_extract(p.value, '$.name') AS name
    FROM world_map w, json_each(w.document, '$.places') p
    JOIN map_locations l ON l.poi_id = json_extract(p.value, '$.poi_id')
    JOIN map_published USING (poi_id) LEFT JOIN map_names n USING (poi_id)
    WHERE w.id = 1`).all() as { id: number; name: string; alias: string | null }[];
  const names = new Map<string, number | null>();
  for (const row of rows) {
    for (const label of [row.name, row.alias]) {
      if (!label) continue;
      const k = key(label);
      names.set(k, names.has(k) && names.get(k) !== row.id ? null : row.id);
    }
  }
  return names;
}

export function initializeDeathPlaces(db: AppDatabase) {
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='death_places'").get()) return;
    db.exec(`CREATE TABLE death_places (
      death_id TEXT PRIMARY KEY REFERENCES death_log(id) ON DELETE CASCADE,
      location_id INTEGER NOT NULL REFERENCES map_locations(id)
    );
    CREATE INDEX death_places_location ON death_places(location_id);`);
    const names = publishedNames(db);
    const insert = db.prepare("INSERT INTO death_places VALUES (?, ?)");
    const deaths = db.prepare("SELECT id, location FROM death_log WHERE location <> ''").all() as
      { id: string; location: string }[];
    for (const death of deaths) {
      const label = key(death.location);
      // Jacob identified the old Ancient Temple entries as Dark Pyramid.
      const id = names.get(label === "ancient temple" ? "dark pyramid" : label);
      if (id) insert.run(death.id, id);
    }
  })();
}

export function linkDeath(db: AppDatabase, deathId: string, location: string, locationId: unknown) {
  // Standalone character stores can run without the map router.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='death_places'").get()) return;
  db.prepare("DELETE FROM death_places WHERE death_id=?").run(deathId);
  if (!location) return;
  const id = locationId === undefined ? publishedNames(db).get(key(location)) : locationId;
  if (typeof id !== "number" || !Number.isSafeInteger(id)) return;
  db.prepare(`INSERT INTO death_places
    SELECT ?, id FROM map_locations JOIN map_published USING(poi_id) WHERE id=?`).run(deathId, id);
}

export function fallenAt(db: AppDatabase, id: number) {
  const rows = db.prepare(`SELECT d.character_name AS name, d.class, d.level, count(*) OVER () AS total
    FROM death_places p JOIN death_log d ON d.id=p.death_id
    WHERE p.location_id=? ORDER BY d.died_at DESC, d.rowid DESC LIMIT 5`).all(id) as
    { name: string; class: string; level: number | null; total: number }[];
  const total = rows[0]?.total ?? 0;
  const entries = rows.slice(0, total > 5 ? 4 : 5).map(({ name, class: role, level }) => ({ name, class: role, level }));
  return { entries, more: total - entries.length };
}
