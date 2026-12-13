/**
 * Give known armor/shield gear FotF Marketplace armor tags and recompute
 * character sheet armor from those tag statistics.
 *
 * Prod (2026-12-13): chargen wrote tags "armor" with sheet armor=0 —
 * Delyth Leather armor → 1; Nada Leather+Shield → 2; Charles Leather → 1.
 */
export const id = "003-armor-gear-stats";
export const description =
  "Set armor/shield gear tags from FotF catalog and recompute sheet armor";

/** Same catalog as src/gear/armor.ts (kept inline for migration isolation). */
const ARMOR_GEAR_TAGS = {
  "leather armor": "1 armor",
  "scale armor": "2 armor",
  chainmail: "2 armor",
  "splint armor": "awkward, 3 armor",
  "plate armor": "awkward, rare, 4 armor",
  buckler: "small, +1 armor",
  shield: "+1 armor",
  "fine leather armor": "1 armor",
  "battered shield": "+1 armor",
};

function tagsHaveArmorStat(tags) {
  return /([+-]?\d+)\s+armor\b/i.test(String(tags || ""));
}

function armorBonusFromTags(tags) {
  const text = String(tags || "");
  let total = 0;
  const re = /([+-]?\d+)\s+armor\b/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) total += n;
  }
  return total;
}

function armorFromGear(gear) {
  if (!Array.isArray(gear)) return 0;
  return gear.reduce(
    (sum, g) => sum + armorBonusFromTags(String(g?.tags ?? "")),
    0,
  );
}

export function up(db) {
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
      let tagsChanged = false;
      for (const g of gear) {
        const key = String(g?.description || "")
          .trim()
          .toLowerCase();
        const catalog = ARMOR_GEAR_TAGS[key];
        if (!catalog) continue;
        if (tagsHaveArmorStat(g.tags)) continue;
        g.tags = catalog;
        tagsChanged = true;
        items += 1;
      }
      const nextArmor = armorFromGear(gear);
      const armorChanged = Number(doc.armor) !== nextArmor;
      if (!tagsChanged && !armorChanged) continue;
      doc.armor = nextArmor;
      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  return {
    summary: `set armor tags on ${items} gear row(s); recomputed armor on ${characters} character(s)`,
  };
}
