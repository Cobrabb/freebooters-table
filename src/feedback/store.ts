import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";

export type FeedbackItem = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  votes: number;
  createdAt: string;
  updatedAt: string;
};

const BODY_MAX = 280;
const NAME_MAX = 32;

export function cleanFeedbackBody(raw: unknown): string | null {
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
  author_id: string;
  author_name: string;
  body: string;
  votes: number | bigint;
  created_at: string;
  updated_at: string;
}): FeedbackItem {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    body: row.body,
    votes: Number(row.votes) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listFeedback(db: AppDatabase): FeedbackItem[] {
  const rows = db
    .prepare(
      `SELECT f.id, f.author_id, f.author_name, f.body, f.created_at, f.updated_at,
              COUNT(v.voter_id) AS votes
       FROM feedback f
       LEFT JOIN feedback_votes v ON v.feedback_id = f.id
       GROUP BY f.id
       ORDER BY votes DESC, f.created_at DESC`,
    )
    .all() as Array<{
    id: string;
    author_id: string;
    author_name: string;
    body: string;
    votes: number | bigint;
    created_at: string;
    updated_at: string;
  }>;
  return rows.map(mapRow);
}

export function getFeedback(
  db: AppDatabase,
  id: string,
): FeedbackItem | null {
  const row = db
    .prepare(
      `SELECT f.id, f.author_id, f.author_name, f.body, f.created_at, f.updated_at,
              COUNT(v.voter_id) AS votes
       FROM feedback f
       LEFT JOIN feedback_votes v ON v.feedback_id = f.id
       WHERE f.id = ?
       GROUP BY f.id`,
    )
    .get(id) as
    | {
        id: string;
        author_id: string;
        author_name: string;
        body: string;
        votes: number | bigint;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapRow(row) : null;
}

export function listVotedFeedbackIds(
  db: AppDatabase,
  voterId: string,
): Set<string> {
  const rows = db
    .prepare(`SELECT feedback_id FROM feedback_votes WHERE voter_id = ?`)
    .all(voterId) as Array<{ feedback_id: string }>;
  return new Set(rows.map((r) => r.feedback_id));
}

export function createFeedback(
  db: AppDatabase,
  authorId: string,
  authorName: string,
  body: string,
): FeedbackItem {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO feedback (id, author_id, author_name, body, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, authorId, authorName, body, now, now);
  return getFeedback(db, id)!;
}

export function upvoteFeedback(
  db: AppDatabase,
  id: string,
  voterId: string,
):
  | { ok: true; item: FeedbackItem; votedByMe: boolean }
  | { ok: false; error: "not_found" | "own_card" } {
  const existing = getFeedback(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.authorId === voterId) return { ok: false, error: "own_card" };

  const already = db
    .prepare(
      `SELECT 1 AS ok FROM feedback_votes WHERE feedback_id = ? AND voter_id = ?`,
    )
    .get(id, voterId) as { ok: number } | undefined;

  if (already) {
    db.prepare(
      `DELETE FROM feedback_votes WHERE feedback_id = ? AND voter_id = ?`,
    ).run(id, voterId);
  } else {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO feedback_votes (feedback_id, voter_id, created_at)
       VALUES (?, ?, ?)`,
    ).run(id, voterId, now);
  }

  db.prepare(`UPDATE feedback SET updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    id,
  );

  const item = getFeedback(db, id)!;
  return { ok: true, item, votedByMe: !already };
}

/** Slice C: judge remove one suggestion. */
export function deleteFeedback(
  db: AppDatabase,
  id: string,
): { ok: true } | { ok: false; error: "not_found" } {
  const result = db.prepare(`DELETE FROM feedback WHERE id = ?`).run(id);
  if (result.changes === 0) return { ok: false, error: "not_found" };
  return { ok: true };
}

/** Slice C: judge mass-clear all suggestions. */
export function clearFeedback(db: AppDatabase): { deleted: number } {
  const result = db.prepare(`DELETE FROM feedback`).run();
  return { deleted: result.changes };
}
