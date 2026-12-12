import { randomUUID } from "node:crypto";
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

const BODY_MAX = 280;
const NAME_MAX = 32;

export function cleanSuggestionBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const body = raw.trim().replace(/\s+/g, " ").slice(0, BODY_MAX);
  return body.length > 0 ? body : null;
}

export function cleanAuthorName(raw: unknown): string {
  if (typeof raw !== "string") return "Player";
  const name = raw.trim().slice(0, NAME_MAX);
  return name.length > 0 ? name : "Player";
}

function mapRow(row: {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  plusCount: number | bigint;
  createdAt: string;
  updatedAt: string;
}): SuggestionRow {
  return {
    id: row.id,
    authorId: row.authorId,
    authorName: row.authorName,
    body: row.body,
    plusCount: Number(row.plusCount) || 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const SELECT_ROW = `SELECT id, author_id AS authorId, author_name AS authorName, body,
              plus_count AS plusCount, created_at AS createdAt,
              updated_at AS updatedAt
       FROM suggestions`;

export function listSuggestions(db: AppDatabase): SuggestionRow[] {
  const rows = db
    .prepare(
      `${SELECT_ROW}
       ORDER BY plus_count DESC, created_at DESC`,
    )
    .all() as Array<{
    id: string;
    authorId: string;
    authorName: string;
    body: string;
    plusCount: number | bigint;
    createdAt: string;
    updatedAt: string;
  }>;
  return rows.map(mapRow);
}

export function getSuggestion(
  db: AppDatabase,
  id: string,
): SuggestionRow | null {
  const row = db
    .prepare(`${SELECT_ROW} WHERE id = ?`)
    .get(id) as
    | {
        id: string;
        authorId: string;
        authorName: string;
        body: string;
        plusCount: number | bigint;
        createdAt: string;
        updatedAt: string;
      }
    | undefined;
  return row ? mapRow(row) : null;
}

export function listVotedSuggestionIds(
  db: AppDatabase,
  voterId: string,
): Set<string> {
  const rows = db
    .prepare(
      `SELECT suggestion_id FROM suggestion_votes WHERE voter_id = ?`,
    )
    .all(voterId) as Array<{ suggestion_id: string }>;
  return new Set(rows.map((r) => r.suggestion_id));
}

export function createSuggestion(
  db: AppDatabase,
  authorId: string,
  authorName: string,
  body: string,
): SuggestionRow {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO suggestions
       (id, author_id, author_name, body, plus_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, authorId, authorName, body, now, now);
  return getSuggestion(db, id)!;
}

/** Owner: replace suggestion body text. */
export function updateSuggestion(
  db: AppDatabase,
  id: string,
  authorId: string,
  body: string,
):
  | { ok: true; suggestion: SuggestionRow }
  | { ok: false; error: "not_found" | "forbidden" } {
  const existing = getSuggestion(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.authorId !== authorId) return { ok: false, error: "forbidden" };

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE suggestions
     SET body = ?, updated_at = ?
     WHERE id = ?`,
  ).run(body, now, id);

  return { ok: true, suggestion: getSuggestion(db, id)! };
}

export function upvoteSuggestion(
  db: AppDatabase,
  id: string,
  voterId: string,
):
  | { ok: true; suggestion: SuggestionRow; votedByMe: boolean }
  | { ok: false; error: "not_found" | "own_card" } {
  const existing = getSuggestion(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.authorId === voterId) return { ok: false, error: "own_card" };

  const already = db
    .prepare(
      `SELECT 1 AS ok FROM suggestion_votes
       WHERE suggestion_id = ? AND voter_id = ?`,
    )
    .get(id, voterId) as { ok: number } | undefined;

  const now = new Date().toISOString();
  if (already) {
    db.prepare(
      `DELETE FROM suggestion_votes WHERE suggestion_id = ? AND voter_id = ?`,
    ).run(id, voterId);
    db.prepare(
      `UPDATE suggestions
       SET plus_count = MAX(plus_count - 1, 0), updated_at = ?
       WHERE id = ?`,
    ).run(now, id);
  } else {
    db.prepare(
      `INSERT INTO suggestion_votes (suggestion_id, voter_id, created_at)
       VALUES (?, ?, ?)`,
    ).run(id, voterId, now);
    db.prepare(
      `UPDATE suggestions
       SET plus_count = plus_count + 1, updated_at = ?
       WHERE id = ?`,
    ).run(now, id);
  }

  const suggestion = getSuggestion(db, id)!;
  return { ok: true, suggestion, votedByMe: !already };
}

/** Judge: permanently remove one suggestion. */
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

/** Judge: mass-clear every suggestion (and votes). */
export function clearAllSuggestions(db: AppDatabase): { cleared: number } {
  const countRow = db
    .prepare(`SELECT COUNT(*) AS n FROM suggestions`)
    .get() as { n: number };
  const cleared = Number(countRow?.n ?? 0);
  db.exec(`DELETE FROM suggestion_votes; DELETE FROM suggestions;`);
  return { cleared };
}
