/**
 * Fix carry weights for chargen random items (incl. fine quality) that were
 * written with weight 0. Matches exact gear description to tables.json names.
 *
 * Prod examples (2026-12-13): Nada "bag of salt" 0→1; Charles "iron shackles" 0→1.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const id = "002-random-item-weights";
export const description =
  "Set random-item (incl. fine) gear weights from chargen tables";

function loadWeightMap() {
  const here = dirname(fileURLToPath(import.meta.url));
  const tablesPath = join(here, "..", "..", "src", "chargen", "tables.json");
  const tables = JSON.parse(readFileSync(tablesPath, "utf8"));
  const map = new Map();
  for (const row of tables.randomItems || []) {
    if (typeof row.item !== "string") continue;
    const wt = Number(row.weight);
    map.set(row.item.toLowerCase(), Number.isFinite(wt) ? wt : 0);
  }
  return map;
}

export function up(db) {
  const weights = loadWeightMap();
  const rows = db
    .prepare(`SELECT id, name, document_json FROM characters`)
    .all();
  const update = db.prepare(
    `UPDATE characters SET document_json = @document_json, updated_at = datetime('now') WHERE id = @id`,
  );

  let characters = 0;
  let items = 0;

  const tx = db.transaction(() => {
    for (const row of rows) {
      let doc;
      try {
        doc = JSON.parse(row.document_json);
      } catch {
        continue;
      }
      if (!doc || typeof doc !== "object") continue;
      const gear = Array.isArray(doc.gear) ? doc.gear : [];
      let changed = false;
      for (const g of gear) {
        const key = String(g?.description || "").toLowerCase();
        if (!weights.has(key)) continue;
        const expected = weights.get(key);
        if (Number(g.weight) === expected) continue;
        g.weight = expected;
        changed = true;
        items += 1;
      }
      if (!changed) continue;
      doc.carried = gear.reduce((sum, g) => sum + (Number(g.weight) || 0), 0);
      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  return {
    summary: `fixed weights on ${items} gear row(s) across ${characters} character(s)`,
  };
}
