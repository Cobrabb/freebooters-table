/**
 * Move Magic-User spells from gear → document fields, and seed power.
 *
 * Prod MC Spell-Hammer (MC Hammer) inspected 2026-12-13:
 *   gear: "Spell: Blight Ray" / "Spell: Tendril of Quicksilver" (tags: spell)
 *   class: Magic-User, level 1, INT +1 → power max = 2
 *
 * Power max = level + INT (minimum 1). Current starts at max.
 * Spellbook item (weight 1) stays as gear; only `Spell: …` rows move.
 */
export const id = "003-magic-user-spells";
export const description =
  "Move Spell: … gear rows into spells[]; seed power = level + INT (min 1)";

const SPELL_GEAR_RE = /^Spell:\s*(.+)$/i;

function parseSpell(description) {
  const m = SPELL_GEAR_RE.exec(String(description || "").trim());
  if (!m?.[1]) return null;
  const name = m[1].trim().slice(0, 80);
  return name || null;
}

function abilityMod(score) {
  const s = Math.floor(Number(score));
  if (!Number.isFinite(s)) return 0;
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

function powerMax(level, intMod) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const mod = Math.floor(Number(intMod) || 0);
  return Math.max(1, lv + mod);
}

function isMagicUser(className) {
  return /^magic/i.test(String(className || "").trim());
}

export function up(db) {
  const rows = db
    .prepare(`SELECT id, name, document_json FROM characters`)
    .all();
  const update = db.prepare(
    `UPDATE characters SET document_json = @document_json, updated_at = datetime('now') WHERE id = @id`,
  );

  let characters = 0;
  let removed = 0;
  let seeded = 0;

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
      const kept = [];
      const fromGear = [];
      const seen = new Set();
      for (const item of gear) {
        const name = parseSpell(item?.description);
        if (name) {
          const key = name.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            fromGear.push({ name, memorized: true });
          }
          removed += 1;
          continue;
        }
        kept.push(item);
      }

      const existing = Array.isArray(doc.spells) ? doc.spells : null;
      let spells =
        existing && existing.length > 0
          ? existing
          : fromGear.length > 0
            ? fromGear
            : Array.isArray(doc.spells)
              ? doc.spells
              : [];

      // Normalize string-only legacy shapes.
      spells = spells
        .map((s) => {
          if (typeof s === "string") {
            const name = s.trim().slice(0, 80);
            return name ? { name, memorized: true } : null;
          }
          if (s && typeof s === "object" && typeof s.name === "string") {
            const name = s.name.trim().slice(0, 80);
            return name ? { name, memorized: Boolean(s.memorized) } : null;
          }
          return null;
        })
        .filter(Boolean)
        .slice(0, 40);

      const intMod =
        Number.isFinite(Number(doc.INT))
          ? Math.floor(Number(doc.INT))
          : abilityMod(doc.intelligence);
      const max = powerMax(doc.level, intMod);
      const hadPower = Number.isFinite(Number(doc.power));
      const power = hadPower
        ? Math.max(0, Math.floor(Number(doc.power)))
        : max;

      const gearChanged = fromGear.length > 0;
      const spellsChanged =
        !existing ||
        JSON.stringify(existing) !== JSON.stringify(spells);
      const powerChanged = !hadPower || Number(doc.power) !== power;
      const isMu = isMagicUser(doc.class);

      if (!gearChanged && !spellsChanged && !powerChanged && !isMu) {
        continue;
      }
      // Non–Magic-Users: only rewrite if we stripped Spell: gear rows.
      if (!isMu && !gearChanged) continue;

      if (isMu || gearChanged) {
        doc.spells = spells;
        if (!hadPower || isMu) doc.power = power;
        if (!hadPower && isMu) seeded += 1;
      }
      if (gearChanged) {
        doc.gear = kept;
        doc.carried = kept.reduce((sum, g) => sum + (Number(g.weight) || 0), 0);
      }

      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  return {
    summary: `migrated spells/power on ${characters} character(s); removed ${removed} Spell: gear row(s); seeded power on ${seeded}`,
  };
}
