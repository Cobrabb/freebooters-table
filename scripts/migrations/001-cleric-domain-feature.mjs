/**
 * Move Cleric Disciple (deity / domains / tenet) from gear → document fields.
 *
 * Matches prod Charles (Jeff) row inspected 2026-12-13:
 *   description: "Disciple of Zimvance (Light/Life): Can't Stop Won't Stop Healing"
 *   tags: "feature"
 */
export const id = "001-cleric-domain-feature";
export const description =
  "Move Disciple of … (domain1/domain2): tenet gear rows into deity/domains/tenet";

const DISCIPLE_GEAR_RE =
  /^Disciple of\s+(.+?)\s+\(([^/]+)\/([^)]+)\):\s*(.+)$/i;

function parseDisciple(description) {
  const m = DISCIPLE_GEAR_RE.exec(String(description || "").trim());
  if (!m) return null;
  const deity = m[1].trim().slice(0, 80);
  const d1 = m[2].trim().slice(0, 40);
  const d2 = m[3].trim().slice(0, 40);
  const tenet = m[4].trim().slice(0, 120);
  if (!deity || !d1 || !d2 || !tenet) return null;
  return { deity, domains: [d1, d2], tenet };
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
      let found = null;
      for (const item of gear) {
        const parsed = parseDisciple(item?.description);
        if (parsed) {
          found = parsed;
          removed += 1;
          continue;
        }
        kept.push(item);
      }
      if (!found) continue;

      if (!doc.deity) doc.deity = found.deity;
      if (!Array.isArray(doc.domains) || doc.domains.length === 0) {
        doc.domains = found.domains;
      }
      if (!doc.tenet) doc.tenet = found.tenet;
      doc.gear = kept;
      doc.carried = kept.reduce((sum, g) => sum + (Number(g.weight) || 0), 0);

      update.run({
        id: row.id,
        document_json: JSON.stringify(doc),
      });
      characters += 1;
    }
  });
  tx();

  return {
    summary: `moved Disciple gear → features on ${characters} character(s); removed ${removed} gear row(s)`,
  };
}
