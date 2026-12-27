import { randomUUID } from "node:crypto";
import type { AppDatabase } from "../db/client.js";
import {
  assertExpectedRevision,
  nextRevision,
  REVISION_CONFLICT,
} from "../db/revision.js";
import {
  emptyNoteDocument,
  mergeNoteDocument,
  parseVisibility,
  type NoteDocument,
  type NoteVisibility,
} from "./document.js";
import { tracked, trackedCreate, type Args } from "../history/log.js";

export type NoteRow = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  visibility: NoteVisibility;
  archived: boolean;
  document: NoteDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type NoteSummary = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  visibility: NoteVisibility;
  archived: boolean;
  showCarry: boolean;
  revision: number;
  updatedAt: string;
};

export type NoteWriteOpts = {
  asJudge?: boolean;
  expectedRevision?: number;
  requireRevision?: boolean;
  /** When true, any player may write (open notes). */
  asCollaborator?: boolean;
};

export type NoteWriteResult =
  | { ok: true; note: NoteRow }
  | { ok: false; error: string; revision?: number; note?: NoteRow };

type NoteDbRow = {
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

function parseRow(row: NoteDbRow): NoteRow {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(row.document_json) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  const document = mergeNoteDocument(emptyNoteDocument(), parsed);
  const visibility = parseVisibility(row.visibility) ?? "private";
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: (row.owner_name || "Player").trim() || "Player",
    name: (row.name || "Note").trim() || "Note",
    visibility,
    archived: Number(row.archived) === 1,
    document,
    revision: Math.max(1, Math.floor(Number(row.revision) || 1)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toNoteSummary(full: NoteRow): NoteSummary {
  return {
    id: full.id,
    ownerId: full.ownerId,
    ownerName: full.ownerName,
    name: full.name,
    visibility: full.visibility,
    archived: full.archived,
    showCarry: !!full.document.showCarry,
    revision: full.revision,
    updatedAt: full.updatedAt,
  };
}

function conflictResult(existing: NoteRow): NoteWriteResult {
  return {
    ok: false,
    error: REVISION_CONFLICT,
    revision: existing.revision,
    note: existing,
  };
}

/** Owner or judge always; collaborators only when visibility is open. */
export function canViewNote(
  note: NoteRow | NoteSummary,
  playerId: string,
  asJudge: boolean,
  judgeOwned = false,
): boolean {
  if (asJudge) return true;
  if (note.ownerId === playerId) return true;
  if (judgeOwned) return false;
  return note.visibility === "public" || note.visibility === "open";
}

export function canEditNote(
  note: NoteRow | NoteSummary,
  playerId: string,
  asJudge: boolean,
  judgeOwned = false,
): boolean {
  if (asJudge) return true;
  if (note.ownerId === playerId) return true;
  if (judgeOwned) return false;
  return note.visibility === "open";
}

function gateWrite(
  existing: NoteRow,
  ownerId: string,
  opts: NoteWriteOpts,
): NoteWriteResult | null {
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

const NOTE_SELECT = `SELECT id, owner_id, owner_name, name, visibility, archived, document_json, revision, created_at, updated_at
       FROM notes`;

export function listNotes(db: AppDatabase): NoteRow[] {
  const rows = db
    .prepare(`${NOTE_SELECT} ORDER BY updated_at DESC`)
    .all() as NoteDbRow[];
  return rows.map(parseRow);
}

export function listVisibleNotes(
  db: AppDatabase,
  playerId: string,
  asJudge: boolean,
  isJudgeOwned: (ownerId: string) => boolean = () => false,
): NoteSummary[] {
  return listNotes(db)
    .filter((n) =>
      canViewNote(n, playerId, asJudge, isJudgeOwned(n.ownerId)),
    )
    .map(toNoteSummary);
}

export function getNote(db: AppDatabase, id: string): NoteRow | null {
  const row = db
    .prepare(`${NOTE_SELECT} WHERE id = ?`)
    .get(id) as NoteDbRow | undefined;
  return row ? parseRow(row) : null;
}

function createNoteUntracked(
  db: AppDatabase,
  ownerId: string,
  name?: string,
  ownerName = "Player",
  visibility: NoteVisibility = "private",
): NoteRow {
  const id = randomUUID();
  const document = emptyNoteDocument();
  const now = new Date().toISOString();
  const label = ownerName.trim().slice(0, 32) || "Player";
  const title = (name?.trim() || "Note").slice(0, 64);
  const vis = parseVisibility(visibility) ?? "private";
  db.prepare(
    `INSERT INTO notes (id, owner_id, owner_name, name, visibility, archived, document_json, revision, created_at, updated_at)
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
  return getNote(db, id)!;
}

function updateNoteUntracked(
  db: AppDatabase,
  id: string,
  actorId: string,
  patch: Record<string, unknown>,
  opts: NoteWriteOpts = {},
): NoteWriteResult {
  const existing = getNote(db, id);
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
    // Only owner/judge may rename; collaborators edit body/carry only.
    if (opts.asJudge || existing.ownerId === actorId) {
      const cleaned = patch.name.trim().slice(0, 64);
      if (cleaned) name = cleaned;
    }
  }

  let visibility = existing.visibility;
  if ("visibility" in patch) {
    const nextVis = parseVisibility(patch.visibility);
    if (!nextVis) return { ok: false, error: "invalid_visibility" };
    // Collaborators may echo the current visibility in a body save; only
    // owner/judge may change it.
    if (nextVis !== existing.visibility) {
      if (!(opts.asJudge || existing.ownerId === actorId)) {
        return { ok: false, error: "forbidden" };
      }
      visibility = nextVis;
    }
  }

  const docPatch =
    patch.document && typeof patch.document === "object"
      ? (patch.document as Record<string, unknown>)
      : patch;
  // Strip meta keys that are not document fields.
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
  const document = mergeNoteDocument(existing.document, rest);

  const now = new Date().toISOString();
  const revision = nextRevision(existing.revision);
  const changes = db
    .prepare(
      `UPDATE notes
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
    const again = getNote(db, id);
    return again ? conflictResult(again) : { ok: false, error: "not_found" };
  }
  return { ok: true, note: getNote(db, id)! };
}

function setNoteArchivedUntracked(
  db: AppDatabase,
  id: string,
  actorId: string,
  archived: boolean,
  opts: NoteWriteOpts = {},
): NoteWriteResult {
  const existing = getNote(db, id);
  if (!existing) return { ok: false, error: "not_found" };

  // Only judges may restore (unarchive).
  if (!archived && !opts.asJudge) {
    return { ok: false, error: "judge_required" };
  }
  // Owner or judge may archive.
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
      `UPDATE notes SET archived = ?, updated_at = ?, revision = ?
       WHERE id = ? AND revision = ?`,
    )
    .run(archived ? 1 : 0, now, revision, id, existing.revision).changes;
  if (changes === 0) {
    const again = getNote(db, id);
    return again ? conflictResult(again) : { ok: false, error: "not_found" };
  }
  return { ok: true, note: getNote(db, id)! };
}

/** Permanently remove a note (judge power). */
function deleteNoteUntracked(
  db: AppDatabase,
  id: string,
): { ok: true; id: string } | { ok: false; error: string } {
  const existing = getNote(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  db.prepare(`DELETE FROM notes WHERE id = ?`).run(id);
  return { ok: true, id };
}

/** Judge: move one note to a new owner. */
function setNoteOwnerUntracked(
  db: AppDatabase,
  id: string,
  ownerId: string,
  ownerName: string,
): NoteWriteResult {
  const existing = getNote(db, id);
  if (!existing) return { ok: false, error: "not_found" };
  const target = String(ownerId || "").trim();
  if (!target) return { ok: false, error: "bad_owner" };
  const label = ownerName.trim().slice(0, 32) || "Player";
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE notes
     SET owner_id = ?, owner_name = ?, updated_at = ?, revision = ?
     WHERE id = ?`,
  ).run(target, label, now, nextRevision(existing.revision), id);
  return { ok: true, note: getNote(db, id)! };
}

export function touchNoteOwnerName(
  db: AppDatabase,
  ownerId: string,
  ownerName: string,
): void {
  const label = ownerName.trim().slice(0, 32) || "Player";
  db.prepare(`UPDATE notes SET owner_name = ? WHERE owner_id = ?`).run(
    label,
    ownerId,
  );
}

export function createNote(...args: Args<typeof createNoteUntracked>): NoteRow {
  return trackedCreate(args[0], "note", () => createNoteUntracked(...args));
}

export function updateNote(...args: Args<typeof updateNoteUntracked>): NoteWriteResult {
  return tracked(args[0], "note", args[1], "update", () => updateNoteUntracked(...args));
}

export function setNoteArchived(...args: Args<typeof setNoteArchivedUntracked>): NoteWriteResult {
  return tracked(args[0], "note", args[1], args[3] ? "archive" : "unarchive", () =>
    setNoteArchivedUntracked(...args),
  );
}

/** Permanently remove (judge power). History keeps the full document. */
export function deleteNote(
  ...args: Args<typeof deleteNoteUntracked>
): ReturnType<typeof deleteNoteUntracked> {
  return tracked(args[0], "note", args[1], "delete", () => deleteNoteUntracked(...args));
}

export function setNoteOwner(...args: Args<typeof setNoteOwnerUntracked>): NoteWriteResult {
  return tracked(args[0], "note", args[1], "owner", () => setNoteOwnerUntracked(...args));
}
