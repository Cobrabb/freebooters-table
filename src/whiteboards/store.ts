import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  assertExpectedRevision,
  nextRevision,
  REVISION_CONFLICT,
} from "../db/revision.js";
import {
  emptyWhiteboardDocument,
  mergeWhiteboardDocument,
  parseVisibility,
  whiteboardJsonSize,
  WHITEBOARD_JSON_MAX,
  type WhiteboardDocument,
  type WhiteboardVisibility,
} from "./document.js";
import { tracked, trackedCreate, type Args } from "../history/log.js";

export type WhiteboardRow = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  visibility: WhiteboardVisibility;
  archived: boolean;
  document: WhiteboardDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type WhiteboardSummary = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  visibility: WhiteboardVisibility;
  archived: boolean;
  strokeCount: number;
  revision: number;
  updatedAt: string;
};

export type WhiteboardWriteOpts = {
  asJudge?: boolean;
  expectedRevision?: number;
  requireRevision?: boolean;
  asCollaborator?: boolean;
};

export type WhiteboardWriteResult =
  | { ok: true; board: WhiteboardRow }
  | { ok: false; error: string; revision?: number; board?: WhiteboardRow };

type WhiteboardDbRow = {
  id: string;
  owner_id: string;
  owner_name?: string | null;
  name: string;
  visibility?: string | null;
  archived?: number | null;
  document_json: string;
  revision?: number | null;
  created_at: string;
  updated_at: string;
};

function parseRow(row: WhiteboardDbRow): WhiteboardRow {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.document_json) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const document = mergeWhiteboardDocument(emptyWhiteboardDocument(), parsed);
  const visibility = parseVisibility(row.visibility) ?? "private";
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: (row.owner_name || "Player").trim() || "Player",
    name: (row.name || "Whiteboard").trim() || "Whiteboard",
    visibility,
    archived: Number(row.archived) === 1,
    document,
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toWhiteboardSummary(full: WhiteboardRow): WhiteboardSummary {
  return {
    id: full.id,
    ownerId: full.ownerId,
    ownerName: full.ownerName,
    name: full.name,
    visibility: full.visibility,
    archived: full.archived,
    strokeCount: full.document.strokes.length,
    revision: full.revision,
    updatedAt: full.updatedAt,
  };
}

function conflictResult(existing: WhiteboardRow): WhiteboardWriteResult {
  return {
    ok: false,
    error: REVISION_CONFLICT,
    revision: existing.revision,
    board: existing,
  };
}

export function canViewWhiteboard(
  board: WhiteboardRow | WhiteboardSummary,
  playerId: string,
  asJudge: boolean,
  judgeOwned = false,
): boolean {
  if (asJudge) return true;
  if (board.ownerId === playerId) return true;
  if (judgeOwned) return false;
  return board.visibility === "public" || board.visibility === "open";
}

export function canEditWhiteboard(
  board: WhiteboardRow | WhiteboardSummary,
  playerId: string,
  asJudge: boolean,
  judgeOwned = false,
): boolean {
  if (asJudge) return true;
  if (board.ownerId === playerId) return true;
  if (judgeOwned) return false;
  return board.visibility === "open";
}

function gateWrite(
  existing: WhiteboardRow,
  ownerId: string,
  opts: WhiteboardWriteOpts,
): WhiteboardWriteResult | null {
  const allowed =
    opts.asJudge ||
    existing.ownerId === ownerId ||
    (opts.asCollaborator && existing.visibility === "open");
  if (!allowed) {
    return { ok: false, error: "forbidden" };
  }
  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision !== false },
  );
  if (!check.ok) return conflictResult(existing);
  return null;
}

const BOARD_SELECT = `SELECT id, owner_id, owner_name, name, visibility, archived, document_json, revision, created_at, updated_at
       FROM whiteboards`;

export function listWhiteboards(db: AppDatabase): WhiteboardRow[] {
  const rows = db
    .prepare(`${BOARD_SELECT} ORDER BY updated_at DESC`)
    .all() as WhiteboardDbRow[];
  return rows.map(parseRow);
}

export function listVisibleWhiteboards(
  db: AppDatabase,
  playerId: string,
  asJudge: boolean,
  isJudgeOwned: (ownerId: string) => boolean = () => false,
): WhiteboardSummary[] {
  return listWhiteboards(db)
    .filter((b) =>
      canViewWhiteboard(b, playerId, asJudge, isJudgeOwned(b.ownerId)),
    )
    .map(toWhiteboardSummary);
}

export function getWhiteboard(db: AppDatabase, id: string): WhiteboardRow | null {
  const row = db
    .prepare(`${BOARD_SELECT} WHERE id = ?`)
    .get(id) as WhiteboardDbRow | undefined;
  return row ? parseRow(row) : null;
}

function createWhiteboardUntracked(
  db: AppDatabase,
  ownerId: string,
  name?: string,
  ownerName = "Player",
  visibility: WhiteboardVisibility = "private",
): WhiteboardRow {
  const id = randomUUID();
  const document = emptyWhiteboardDocument();
  const now = new Date().toISOString();
  const label = ownerName.trim().slice(0, 32) || "Player";
  const title = (name?.trim() || "Whiteboard").slice(0, 64);
  const vis = parseVisibility(visibility) ?? "private";
  db.prepare(
    `INSERT INTO whiteboards (id, owner_id, owner_name, name, visibility, archived, document_json, revision, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, 1, ?, ?)`,
  ).run(
    id,
    ownerId,
    label,
    title,
    vis,
    JSON.stringify(document),
    now,
    now,
  );
  return getWhiteboard(db, id)!;
}

function updateWhiteboardUntracked(
  db: AppDatabase,
  id: string,
  actorId: string,
  patch: Record<string, unknown>,
  opts: WhiteboardWriteOpts = {},
): WhiteboardWriteResult {
  const existing = getWhiteboard(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  if (existing.archived && !opts.asJudge) {
    return { ok: false, error: "archived" };
  }

  const collaborator =
    !opts.asJudge &&
    existing.ownerId !== actorId &&
    existing.visibility === "open";
  const gate = gateWrite(existing, actorId, {
    ...opts,
    asCollaborator: collaborator || opts.asCollaborator,
  });
  if (gate) return gate;

  let name = existing.name;
  if (typeof patch.name === "string") {
    if (opts.asJudge || existing.ownerId === actorId) {
      const cleaned = patch.name.trim().slice(0, 64);
      if (cleaned) name = cleaned;
    }
  }

  let visibility = existing.visibility;
  if ("visibility" in patch) {
    if (!(opts.asJudge || existing.ownerId === actorId)) {
      return { ok: false, error: "forbidden" };
    }
    const nextVis = parseVisibility(patch.visibility);
    if (!nextVis) return { ok: false, error: "invalid_visibility" };
    visibility = nextVis;
  }

  const docPatch =
    patch.document && typeof patch.document === "object"
      ? (patch.document as Record<string, unknown>)
      : patch;
  const rest: Record<string, unknown> = { ...docPatch };
  for (const key of [
    "name",
    "visibility",
    "archived",
    "expectedRevision",
    "revision",
    "document",
  ]) {
    delete rest[key];
  }
  const document = mergeWhiteboardDocument(existing.document, rest);
  if (whiteboardJsonSize(document) > WHITEBOARD_JSON_MAX) {
    return { ok: false, error: "too_large" };
  }

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE whiteboards
       SET name = ?, visibility = ?, document_json = ?, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(
      name,
      visibility,
      JSON.stringify(document),
      now,
      revision,
      id,
      existing.revision,
    ).changes;
  if (changes === 0) {
    const again = getWhiteboard(db, id);
    return again ? conflictResult(again) : { ok: false, error: "not_found" };
  }
  return { ok: true, board: getWhiteboard(db, id)! };
}

function setWhiteboardArchivedUntracked(
  db: AppDatabase,
  id: string,
  actorId: string,
  archived: boolean,
  opts: WhiteboardWriteOpts = {},
): WhiteboardWriteResult {
  const existing = getWhiteboard(db, id);
  if (!existing) return { ok: false, error: "not_found" };

  if (!archived && !opts.asJudge) {
    return { ok: false, error: "judge_required" };
  }
  if (archived && !opts.asJudge && existing.ownerId !== actorId) {
    return { ok: false, error: "forbidden" };
  }

  const check = assertExpectedRevision(
    existing.revision,
    opts.expectedRevision,
    { require: opts.requireRevision === true },
  );
  if (!check.ok) return conflictResult(existing);

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE whiteboards SET archived = ?, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(archived ? 1 : 0, now, revision, id, existing.revision).changes;
  if (changes === 0) {
    const again = getWhiteboard(db, id);
    return again ? conflictResult(again) : { ok: false, error: "not_found" };
  }
  return { ok: true, board: getWhiteboard(db, id)! };
}

function deleteWhiteboardUntracked(
  db: AppDatabase,
  id: string,
): { ok: true; id: string } | { ok: false; error: string } {
  const existing = getWhiteboard(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  db.prepare(`DELETE FROM whiteboards WHERE id = ?`).run(id);
  return { ok: true, id };
}

/** Judge: move one whiteboard to a new owner. */
function setWhiteboardOwnerUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  ownerName: string,
): WhiteboardWriteResult {
  const existing = getWhiteboard(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  const target = String(ownerId || "").trim();
  if (!target) return { ok: false, error: "bad_owner" };
  const label = ownerName.trim().slice(0, 32) || "Player";
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE whiteboards
     SET owner_id = ?, owner_name = ?, updated_at = ?, revision = ?
     WHERE id = ?`,
  ).run(target, label, now, nextRevision(existing.revision), id);
  return { ok: true, board: getWhiteboard(db, id)! };
}

export function touchWhiteboardOwnerName(
  db: AppDatabase,
  ownerId: string,
  ownerName: string,
): void {
  const label = ownerName.trim().slice(0, 32) || "Player";
  db.prepare(`UPDATE whiteboards SET owner_name = ? WHERE owner_id = ?`).run(
    label,
    ownerId,
  );
}

export function createWhiteboard(...args: Args<typeof createWhiteboardUntracked>): WhiteboardRow {
  return trackedCreate(args[0], "whiteboard", () => createWhiteboardUntracked(...args));
}

export function updateWhiteboard(...args: Args<typeof updateWhiteboardUntracked>): WhiteboardWriteResult {
  return tracked(args[0], "whiteboard", args[1], "update", () => updateWhiteboardUntracked(...args));
}

export function setWhiteboardArchived(...args: Args<typeof setWhiteboardArchivedUntracked>): WhiteboardWriteResult {
  return tracked(args[0], "whiteboard", args[1], args[3] ? "archive" : "unarchive", () =>
    setWhiteboardArchivedUntracked(...args),
  );
}

/** Permanently remove (judge power). History keeps the full document. */
export function deleteWhiteboard(
  ...args: Args<typeof deleteWhiteboardUntracked>
): ReturnType<typeof deleteWhiteboardUntracked> {
  return tracked(args[0], "whiteboard", args[1], "delete", () => deleteWhiteboardUntracked(...args));
}

export function setWhiteboardOwner(...args: Args<typeof setWhiteboardOwnerUntracked>): WhiteboardWriteResult {
  return tracked(args[0], "whiteboard", args[1], "owner", () => setWhiteboardOwnerUntracked(...args));
}
