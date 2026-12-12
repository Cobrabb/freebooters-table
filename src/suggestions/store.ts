import type { AppDatabase } from "../db/client.js";

/**
 * Suggestion / feedback persistence for Slice B + judge moderation (Slice C).
 * Table names: `suggestions`, `suggestion_votes`.
 */

export type SuggestionRow = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  plusCount: number;
  createdAt: string;
  updatedAt: string;
};

export function listSuggestions(db: AppDatabase): SuggestionRow[] {
  const rows = db
    .prepare(
      `SELECT id, author_id AS authorId, author_name AS authorName, body,
              plus_count AS plusCount, created_at AS createdAt,
              updated_at AS updatedAt
       FROM suggestions
       ORDER BY created_at DESC`,
    )
    .all() as SuggestionRow[];
  return rows;
}

export function getSuggestion(
  db: AppDatabase,
  id: string,
): SuggestionRow | null {
  const row = db
    .prepare(
      `SELECT id, author_id AS authorId, author_name AS authorName, body,
              plus_count AS plusCount, created_at AS createdAt,
              updated_at AS updatedAt
       FROM suggestions WHERE id = ?`,
    )
    .get(id) as SuggestionRow | undefined;
  return row ?? null;
}

export function deleteSuggestion(
  db: AppDatabase,
  id: string,
): { ok: true; id: string } | { ok: false; error: string } {
  const existing = getSuggestion(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  db.prepare(`DELETE FROM suggestion_votes WHERE suggestion_id = ?`).run(id);
  db.prepare(`DELETE FROM suggestions WHERE id = ?`).run(id);
  return { ok: true, id };
}

export function clearAllSuggestions(db: AppDatabase): { cleared: number } {
  const countRow = db
    .prepare(`SELECT COUNT(*) AS n FROM suggestions`)
    .get() as { n: number };
  const cleared = Number(countRow?.n ?? 0);
  db.exec(`DELETE FROM suggestion_votes; DELETE FROM suggestions;`);
  return { cleared };
}
