import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  WHITEBOARD_HEIGHT,
  WHITEBOARD_STROKES_MAX,
  WHITEBOARD_UNDO_MIN,
  WHITEBOARD_WIDTH,
} from "./document.js";
import {
  canEditWhiteboard,
  canViewWhiteboard,
  createWhiteboard,
  deleteWhiteboard,
  getWhiteboard,
  listVisibleWhiteboards,
  setWhiteboardArchived,
  updateWhiteboard,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-whiteboards-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

const schema = db
  .prepare("SELECT value FROM meta WHERE key = ?")
  .get("schema_version") as { value: string };
assert.equal(schema.value, "16");

const ownerA = "player_aaaaaaaaaaaaaaaa";
const ownerB = "player_bbbbbbbbbbbbbbbb";

const privateBoard = createWhiteboard(db, ownerA, "Secrets", "Ada", "private");
assert.equal(privateBoard.visibility, "private");
assert.equal(privateBoard.document.width, WHITEBOARD_WIDTH);
assert.equal(privateBoard.document.height, WHITEBOARD_HEIGHT);
assert.equal(privateBoard.document.strokes.length, 0);

assert.equal(canViewWhiteboard(privateBoard, ownerA, false), true);
assert.equal(canViewWhiteboard(privateBoard, ownerB, false), false);
assert.equal(canViewWhiteboard(privateBoard, ownerB, true), true);
assert.equal(canEditWhiteboard(privateBoard, ownerB, false), false);
assert.equal(canEditWhiteboard(privateBoard, ownerB, true), true);

const visibleToB = listVisibleWhiteboards(db, ownerB, false);
assert.equal(
  visibleToB.some((b) => b.id === privateBoard.id),
  false,
);
const visibleJudge = listVisibleWhiteboards(db, ownerB, true);
assert.equal(
  visibleJudge.some((b) => b.id === privateBoard.id),
  true,
);

const publicBoard = createWhiteboard(db, ownerA, "Map", "Ada", "public");
assert.equal(canViewWhiteboard(publicBoard, ownerB, false), true);
assert.equal(canEditWhiteboard(publicBoard, ownerB, false), false);

const openBoard = createWhiteboard(db, ownerA, "Table", "Ada", "open");
assert.equal(canViewWhiteboard(openBoard, ownerB, false), true);
assert.equal(canEditWhiteboard(openBoard, ownerB, false), true);

function stroke(color: string, n: number) {
  return {
    dotSize: 0,
    minWidth: 2,
    maxWidth: 4,
    penColor: color,
    velocityFilterWeight: 0.7,
    compositeOperation: "source-over",
    points: [
      { x: n, y: n, time: n, pressure: 0.5 },
      { x: n + 4, y: n + 2, time: n + 10, pressure: 0.5 },
    ],
  };
}

const collab = updateWhiteboard(
  db,
  openBoard.id,
  ownerB,
  {
    document: {
      strokes: [stroke("#e53935", 1), stroke("#1e88e5", 2)],
    },
  },
  { expectedRevision: openBoard.revision },
);
assert.equal(collab.ok, true);
if (collab.ok) {
  assert.equal(collab.board.document.strokes.length, 2);
  assert.equal(collab.board.document.strokes[0]?.penColor, "#e53935");
}

const visDenied = updateWhiteboard(
  db,
  openBoard.id,
  ownerB,
  { visibility: "private" },
  { expectedRevision: collab.ok ? collab.board.revision : 0 },
);
assert.equal(visDenied.ok, false);
if (!visDenied.ok) assert.equal(visDenied.error, "forbidden");

const history = Array.from({ length: WHITEBOARD_UNDO_MIN + 2 }, (_, i) =>
  stroke("#111111", i + 1),
);
const stacked = updateWhiteboard(
  db,
  openBoard.id,
  ownerA,
  { document: { strokes: history } },
  { expectedRevision: getWhiteboard(db, openBoard.id)!.revision },
);
assert.equal(stacked.ok, true);
if (stacked.ok) {
  assert.equal(stacked.board.document.strokes.length, WHITEBOARD_UNDO_MIN + 2);
}

let current = getWhiteboard(db, openBoard.id)!;
for (let i = 0; i < WHITEBOARD_UNDO_MIN; i++) {
  const undone = current.document.strokes.slice(0, -1);
  const result = updateWhiteboard(
    db,
    openBoard.id,
    ownerA,
    { document: { strokes: undone } },
    { expectedRevision: current.revision },
  );
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("undo failed");
  current = result.board;
}
assert.equal(current.document.strokes.length, 2);

const tooMany = Array.from({ length: WHITEBOARD_STROKES_MAX + 40 }, (_, i) =>
  stroke("#43a047", i),
);
const capped = updateWhiteboard(
  db,
  openBoard.id,
  ownerA,
  { document: { strokes: tooMany } },
  { expectedRevision: current.revision },
);
assert.equal(capped.ok, true);
if (capped.ok) {
  assert.equal(capped.board.document.strokes.length, WHITEBOARD_STROKES_MAX);
}

const archived = setWhiteboardArchived(db, privateBoard.id, ownerA, true);
assert.equal(archived.ok, true);

const ownerRestore = setWhiteboardArchived(db, privateBoard.id, ownerA, false);
assert.equal(ownerRestore.ok, false);
if (!ownerRestore.ok) assert.equal(ownerRestore.error, "judge_required");

const judgeRestore = setWhiteboardArchived(db, privateBoard.id, ownerA, false, {
  asJudge: true,
});
assert.equal(judgeRestore.ok, true);
if (judgeRestore.ok) assert.equal(judgeRestore.board.archived, false);

const peepEdit = updateWhiteboard(
  db,
  publicBoard.id,
  ownerB,
  { document: { strokes: [stroke("#000000", 1)] } },
  { expectedRevision: publicBoard.revision },
);
assert.equal(peepEdit.ok, false);
if (!peepEdit.ok) assert.equal(peepEdit.error, "forbidden");

const gone = deleteWhiteboard(db, publicBoard.id);
assert.equal(gone.ok, true);
assert.equal(getWhiteboard(db, publicBoard.id), null);

const fresh = getWhiteboard(db, openBoard.id)!;
const conflict = updateWhiteboard(
  db,
  openBoard.id,
  ownerA,
  { document: { strokes: [] } },
  { expectedRevision: fresh.revision - 1 },
);
assert.equal(conflict.ok, false);
if (!conflict.ok) assert.equal(conflict.error, "conflict");

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("whiteboards.selftest: ok");
