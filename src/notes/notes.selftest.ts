import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { NOTE_BODY_MAX } from "./document.js";
import {
  canEditNote,
  canViewNote,
  createNote,
  deleteNote,
  getNote,
  listVisibleNotes,
  setNoteArchived,
  updateNote,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-notes-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

const ownerA = "player_aaaaaaaaaaaaaaaa";
const ownerB = "player_bbbbbbbbbbbbbbbb";

const privateNote = createNote(db, ownerA, "Secrets", "Ada", "private");
assert.equal(privateNote.visibility, "private");
assert.equal(privateNote.document.showCarry, false);

assert.equal(canViewNote(privateNote, ownerA, false), true);
assert.equal(canViewNote(privateNote, ownerB, false), false);
assert.equal(canViewNote(privateNote, ownerB, true), true);
assert.equal(canEditNote(privateNote, ownerB, false), false);
assert.equal(canEditNote(privateNote, ownerB, true), true);

const visibleToB = listVisibleNotes(db, ownerB, false);
assert.equal(
  visibleToB.some((n) => n.id === privateNote.id),
  false,
);
const visibleJudge = listVisibleNotes(db, ownerB, true);
assert.equal(
  visibleJudge.some((n) => n.id === privateNote.id),
  true,
);

const publicNote = createNote(db, ownerA, "Map", "Ada", "public");
assert.equal(canViewNote(publicNote, ownerB, false), true);
assert.equal(canEditNote(publicNote, ownerB, false), false);

const openNote = createNote(db, ownerA, "Packhorse", "Ada", "open");
assert.equal(canViewNote(openNote, ownerB, false), true);
assert.equal(canEditNote(openNote, ownerB, false), true);

const collab = updateNote(
  db,
  openNote.id,
  ownerB,
  {
    document: {
      body: "oats and rope",
      showCarry: true,
      gear: [{ description: "oats", weight: 1, tags: "", uses: null }],
      capacity_mod: 4,
    },
  },
  { expectedRevision: openNote.revision },
);
assert.equal(collab.ok, true);
if (collab.ok) {
  assert.equal(collab.note.document.body, "oats and rope");
  assert.equal(collab.note.document.showCarry, true);
  assert.equal(collab.note.document.carried, 1);
  assert.equal(collab.note.document.capacity, 4);
  assert.equal(collab.note.document.gear.length, 1);
}

// Collaborator may echo the current visibility (body saves include it)
const echoVis = updateNote(
  db,
  openNote.id,
  ownerB,
  {
    visibility: "open",
    document: { body: "oats and rope — topped up" },
  },
  { expectedRevision: collab.ok ? collab.note.revision : 0 },
);
assert.equal(echoVis.ok, true);
if (echoVis.ok) {
  assert.equal(echoVis.note.visibility, "open");
  assert.equal(echoVis.note.document.body, "oats and rope — topped up");
}

// Collaborator cannot change visibility
const visDenied = updateNote(
  db,
  openNote.id,
  ownerB,
  { visibility: "private" },
  { expectedRevision: echoVis.ok ? echoVis.note.revision : 0 },
);
assert.equal(visDenied.ok, false);
if (!visDenied.ok) assert.equal(visDenied.error, "forbidden");

// Hide carry without clearing gear
const hidden = updateNote(
  db,
  openNote.id,
  ownerA,
  { document: { showCarry: false } },
  {
    expectedRevision: getNote(db, openNote.id)!.revision,
  },
);
assert.equal(hidden.ok, true);
if (hidden.ok) {
  assert.equal(hidden.note.document.showCarry, false);
  assert.equal(hidden.note.document.gear.length, 1);
  assert.equal(hidden.note.document.body, "oats and rope — topped up");
}

// Body size cap
const huge = "x".repeat(NOTE_BODY_MAX + 50);
const capped = updateNote(
  db,
  openNote.id,
  ownerA,
  { document: { body: huge } },
  { expectedRevision: getNote(db, openNote.id)!.revision },
);
assert.equal(capped.ok, true);
if (capped.ok) {
  assert.equal(capped.note.document.body.length, NOTE_BODY_MAX);
}

// Archive / judge restore
const archived = setNoteArchived(db, privateNote.id, ownerA, true);
assert.equal(archived.ok, true);

const ownerRestore = setNoteArchived(db, privateNote.id, ownerA, false);
assert.equal(ownerRestore.ok, false);
if (!ownerRestore.ok) assert.equal(ownerRestore.error, "judge_required");

const judgeRestore = setNoteArchived(db, privateNote.id, ownerA, false, {
  asJudge: true,
});
assert.equal(judgeRestore.ok, true);
if (judgeRestore.ok) assert.equal(judgeRestore.note.archived, false);

// Public peep cannot edit
const peepEdit = updateNote(
  db,
  publicNote.id,
  ownerB,
  { document: { body: "nope" } },
  { expectedRevision: publicNote.revision },
);
assert.equal(peepEdit.ok, false);
if (!peepEdit.ok) assert.equal(peepEdit.error, "forbidden");

// Judge delete
const gone = deleteNote(db, publicNote.id);
assert.equal(gone.ok, true);
assert.equal(getNote(db, publicNote.id), null);

// Revision conflict
const fresh = getNote(db, openNote.id)!;
const conflict = updateNote(
  db,
  openNote.id,
  ownerA,
  { document: { body: "stale" } },
  { expectedRevision: fresh.revision - 1 },
);
assert.equal(conflict.ok, false);
if (!conflict.ok) assert.equal(conflict.error, "conflict");

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("notes.selftest: ok");
