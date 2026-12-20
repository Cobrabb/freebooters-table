/**
 * Seed Cleric Favor, Thief Cunning, and Fighter mettle on existing sheets.
 *
 * Prod sheets inspected 2026-12-20 (schema 12):
 *   Charles (Cleric L1, WIS +2) — no favor field
 *   Delyth (Thief L1, INT +1) — no cunning field
 *   Nada (Fighter L1, no Veteran) — no mettle field
 *   MC Spell-Hammer (Magic-User) — power already stored
 *
 * Maxima:
 *   Favor = level + WIS (minimum 1)
 *   Cunning = level + INT (minimum 1)
 *   mettle = level + 1, or level + 2 with Veteran
 *   Power = level + INT (minimum 1); existing power is left as stored
 *
 * Missing currents start at maximum. Stored currents are kept, except Favor
 * is clamped to its maximum. Power that already exceeds max is left alone.
 */
export const id = "006-class-resources";
export const description =
  "Seed favor, cunning, and mettle currents; keep existing power";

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

function abilityModOf(doc, scoreKey, modKey) {
  if (Number.isFinite(Number(doc[scoreKey]))) return abilityMod(doc[scoreKey]);
  if (Number.isFinite(Number(doc[modKey]))) return Math.floor(Number(doc[modKey]));
  return 0;
}

function levelOf(doc) {
  return Math.max(1, Math.floor(Number(doc.level) || 1));
}

function poolMax(level, mod) {
  return Math.max(1, levelOf({ level }) + Math.floor(Number(mod) || 0));
}

function mettleMax(doc) {
  const lv = levelOf(doc);
  const moves = Array.isArray(doc.advanced_moves) ? doc.advanced_moves : [];
  return lv + (moves.includes("veteran") ? 2 : 1);
}

function hasCurrent(doc, key) {
  return Number.isFinite(Number(doc[key]));
}

export function up(db) {
  const rows = db
    .prepare(`SELECT id, document_json FROM characters`)
    .all();
  const update = db.prepare(
    `UPDATE characters SET document_json = @document_json, updated_at = datetime('now') WHERE id = @id`,
  );

  let characters = 0;
  let seededFavor = 0;
  let seededCunning = 0;
  let seededMettle = 0;

  const tx = db.transaction(() => {
    for (const row of rows) {
      let doc;
      try {
        doc = JSON.parse(row.document_json);
      } catch {
        continue;
      }
      if (!doc || typeof doc !== "object") continue;

      const wis = abilityModOf(doc, "wisdom", "WIS");
      const intel = abilityModOf(doc, "intelligence", "INT");
      const favorCap = poolMax(doc.level, wis);
      const cunningCap = poolMax(doc.level, intel);
      const mettleCap = mettleMax(doc);

      let changed = false;

      if (!hasCurrent(doc, "favor")) {
        doc.favor = favorCap;
        seededFavor += 1;
        changed = true;
      } else {
        const favor = Math.min(
          favorCap,
          Math.max(0, Math.floor(Number(doc.favor))),
        );
        if (Number(doc.favor) !== favor) {
          doc.favor = favor;
          changed = true;
        }
      }

      if (!hasCurrent(doc, "cunning")) {
        doc.cunning = cunningCap;
        seededCunning += 1;
        changed = true;
      }

      if (!hasCurrent(doc, "mettle")) {
        doc.mettle = mettleCap;
        seededMettle += 1;
        changed = true;
      }

      if (!changed) continue;

      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  return {
    summary: `seeded class resources on ${characters} character(s); favor ${seededFavor}, cunning ${seededCunning}, mettle ${seededMettle}`,
  };
}
