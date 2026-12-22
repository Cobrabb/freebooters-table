import type { AppDatabase } from "../db/client.js";

/** Remember a player id that authenticated as judge. */
export function rememberJudgeOwner(db: AppDatabase, playerId: string): void {
  const id = String(playerId || "").trim();
  if (!id) return;
  db.prepare(
    `INSERT OR IGNORE INTO judge_owners (player_id) VALUES (?)`,
  ).run(id);
}

export function isJudgeOwner(db: AppDatabase, ownerId: string): boolean {
  const id = String(ownerId || "").trim();
  if (!id) return false;
  const row = db
    .prepare(`SELECT player_id FROM judge_owners WHERE player_id = ?`)
    .get(id) as { player_id: string } | undefined;
  return !!row;
}

export function listJudgeOwnerIds(db: AppDatabase): string[] {
  const rows = db
    .prepare(`SELECT player_id FROM judge_owners`)
    .all() as Array<{ player_id: string }>;
  return rows.map((r) => r.player_id);
}

/** Copy judge player ids already stored on sessions (schema backfill). */
export function backfillJudgeOwnersFromSessions(db: AppDatabase): void {
  db.exec(`
    INSERT OR IGNORE INTO judge_owners (player_id)
    SELECT DISTINCT player_id FROM sessions
    WHERE role = 'judge'
      AND player_id IS NOT NULL
      AND TRIM(player_id) != ''
  `);
}
