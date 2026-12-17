/**
 * Set each character's carry capacity from class Load + STR modifier.
 *
 * Load: Cleric 8, Fighter 10, Thief 6, Magic-User 4.
 * Capacity = STR modifier + Load.
 *
 * STR modifier is taken from the strength score (same table as the sheet).
 * If strength is missing, the stored STR modifier is used.
 * Unrecognized classes are left unchanged. Notes are not touched.
 */
export const id = "005-class-carry-capacity";
export const description =
  "Set capacity to class load + STR modifier (Cleric 8, Fighter 10, Thief 6, Magic-User 4)";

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

function classLoadBase(className) {
  const n = String(className || "").trim().toLowerCase();
  if (n.startsWith("fight")) return 10;
  if (n.startsWith("cler")) return 8;
  if (n.startsWith("thief")) return 6;
  if (n.startsWith("magic")) return 4;
  return null;
}

function strModOf(doc) {
  if (Number.isFinite(Number(doc.strength))) return abilityMod(doc.strength);
  if (Number.isFinite(Number(doc.STR))) return Math.floor(Number(doc.STR));
  return 0;
}

export function up(db) {
  const rows = db
    .prepare(`SELECT id, document_json FROM characters`)
    .all();
  const update = db.prepare(
    `UPDATE characters SET document_json = @document_json, updated_at = datetime('now') WHERE id = @id`,
  );

  let characters = 0;
  let unrecognized = 0;

  const tx = db.transaction(() => {
    for (const row of rows) {
      let doc;
      try {
        doc = JSON.parse(row.document_json);
      } catch {
        continue;
      }
      if (!doc || typeof doc !== "object") continue;

      const load = classLoadBase(doc.class);
      if (load == null) {
        unrecognized += 1;
        continue;
      }

      const strMod = strModOf(doc);
      const capacity = strMod + load;
      const hasStrength = Number.isFinite(Number(doc.strength));
      const nextStr = hasStrength
        ? strMod
        : Number.isFinite(Number(doc.STR))
          ? Math.floor(Number(doc.STR))
          : strMod;

      if (
        Number(doc.capacity_mod) === load &&
        Number(doc.capacity) === capacity &&
        Number(doc.STR) === nextStr
      ) {
        continue;
      }

      doc.capacity_mod = load;
      doc.capacity = capacity;
      doc.STR = nextStr;
      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  const skipped =
    unrecognized > 0 ? `; left ${unrecognized} unrecognized class(es)` : "";
  return {
    summary: `set carry capacity on ${characters} character(s)${skipped}`,
  };
}
