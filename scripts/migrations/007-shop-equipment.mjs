import { catalogWeapon } from "../../public/weapons.js";

export const id = "007-shop-equipment";
export const description = "Set marketplace weapon damage and hands, and sign shop armor tags";

export function up(db) {
  let changed = 0;
  const update = db.prepare(`UPDATE shops SET document_json = ?, revision = revision + 1,
    updated_at = ? WHERE id = ?`);
  db.transaction(() => {
    for (const row of db.prepare("SELECT id, document_json FROM shops").all()) {
      const doc = JSON.parse(row.document_json);
      let dirty = false;
      for (const item of doc.items ?? []) {
        const original = item.tags ?? "";
        let tags = original.replace(/(?<![\w.+-])(\d+)(?=\s+armor\b)/gi, "+$1");
        const weapon = catalogWeapon(item.description ?? "");
        if (weapon && (!item.equipment || item.equipment.slot === "none")) {
          item.equipment = weapon;
          tags = tags.split(/,\s*/).filter(tag =>
            tag !== "damage " + weapon.damage && tag !== weapon.damage + " damage" &&
            !(weapon.hands === 2 && tag === "2h")
          ).join(", ");
          dirty = true;
        }
        if (tags !== original) {
          item.tags = tags;
          dirty = true;
        }
      }
      if (dirty) {
        update.run(JSON.stringify(doc), new Date().toISOString(), row.id);
        changed++;
      }
    }
  })();
  return { summary: `updated ${changed} shop(s)` };
}
