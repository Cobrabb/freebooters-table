import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { createSession, SESSION_COOKIE } from "../auth/session.js";
import { attachTableRealtime } from "../ws/tableRealtime.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import type { RequestActor } from "../auth/actor.js";
import { createCharacter, deleteCharacter, getCharacter, updateCharacter } from "../characters/store.js";
import { createNote, getNote, updateNote } from "../notes/store.js";
import { createWhiteboard, deleteWhiteboard, updateWhiteboard } from "../whiteboards/store.js";
import { createShop, updateShop } from "../shops/store.js";
import { runWithEditContext } from "./context.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-history-"));
const env = {
  databasePath: path.join(tmpDir, "test.db"),
  dataDir: tmpDir,
  sessionSecret: "audit-selftest", sessionTtlSec: 3600,
} as unknown as AppEnv;
let db = openDatabase(env);

function actor(name: string, sessionId: string, role: RequestActor["role"] = "player"): RequestActor {
  return {
    role,
    playerId: `pid_${name}`,
    displayName: name,
    sessionId,
    ip: "203.0.113.9",
    userAgent: `UA ${name}`,
  };
}
const mira = actor("Mira", "sess_mira_000");
const as = <T>(who: RequestActor, fn: () => T): T =>
  runWithEditContext({ actor: () => who, source: "TEST" }, fn);

const owner = "pid_Mira";
const character = as(mira, () => createCharacter(db, owner, "Mira's Freebooter", "Mira"));

const rows = () => db.prepare("SELECT * FROM edit_log ORDER BY id").all() as Array<{
  at: number; changes_json: string; snapshot_json: string; session_id: string;
}>;
const changes = () => JSON.parse(rows().at(-1)!.changes_json);
assert.ok(Number.isInteger(rows()[0]!.at));
assert.equal(rows()[0]!.session_id, mira.sessionId);
const initial = JSON.parse(rows()[0]!.snapshot_json).state.document;
for (const field of ["appearance", "traits", "STR", "armor", "capacity", "carried"]) {
  assert.ok(!(field in initial));
}
let rev = character.revision;
for (const silver of [10, 25]) {
  const result = as(mira, () => updateCharacter(db, character.id, owner,
    { silver_on_hand: silver }, { expectedRevision: rev }));
  assert.ok(result.ok);
  rev = result.character.revision;
}
assert.equal(rows().length, 3);
assert.deepEqual(changes(), [{ path: ["document", "silver_on_hand"], before: 10, after: 25 }]);
assert.ok(updateCharacter(db, character.id, owner, { appearance: "Red cloak", traits: "Bold" },
  { expectedRevision: rev }).ok);
assert.equal(changes().length, 2);
assert.ok(changes().every((entry: Change) => entry.omitted));
type Change = { omitted?: boolean };

const note = createNote(db, owner, "Map", "Mira", "public");
for (const body of ["Eastern gate", "Western gate"]) {
  assert.ok(updateNote(db, note.id, owner, { body }, { requireRevision: false }).ok);
  assert.deepEqual(changes(), [{ path: ["document", "body"], omitted: true }]);
}
assert.equal(rows().length, 7);
assert.equal(getNote(db, note.id)!.document.body, "Western gate");
const item = { description: "Spell: Mist", tags: "", weight: 3, uses: null };
for (const gear of [[item], []]) {
  assert.ok(updateNote(db, note.id, owner, { gear }, { requireRevision: false }).ok);
  assert.deepEqual(changes(), [{ path: ["document", "gear", "0"],
    ...(gear.length ? { after: item } : { before: item }) }]);
}
assert.doesNotMatch(JSON.stringify(rows()), /Eastern gate|Western gate|Red cloak|Bold|203\.0|UA Mira/);
const shop = createShop(db, "Market", [{ ...item, silver: 5 }], true);
assert.ok(updateShop(db, shop.id, { active: false }, { expectedRevision: shop.revision }).ok);
assert.deepEqual(changes(), [{ path: ["active"], before: true, after: false }]);
const count = rows().length;
const board = as(mira, () => createWhiteboard(db, owner, "Board", "Mira", "public"));
const stroke = { points: [{ x: 1, y: 2, time: 0 }], color: "#000", width: 2 };
const drew = as(mira, () =>
  updateWhiteboard(db, board.id, owner, { document: { strokes: [stroke] } }, {
    expectedRevision: board.revision,
  }),
);
assert.ok(drew.ok);

assert.ok(deleteWhiteboard(db, board.id).ok);
assert.equal(rows().length, count);
assert.deepEqual(db.pragma("index_list(edit_log)"), []);

// Both kinds of rolls still reach the feed without writing to SQLite.
const server = createServer();
const hub = attachTableRealtime(server, env, db);
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address !== "string");
const { token } = createSession(db, env);
const socket = new WebSocket("ws://127.0.0.1:" + address.port + "/ws", {
  headers: { Cookie: SESSION_COOKIE + "=" + encodeURIComponent(token) },
});
async function receive() {
  const [data] = await once(socket, "message", { signal: AbortSignal.timeout(3000) });
  return JSON.parse(String(data));
}
try {
  assert.equal((await receive()).type, "welcome");
  socket.send(JSON.stringify({ type: "roll", formula: "1d6" }));
  assert.equal((await receive()).type, "roll");
  hub.broadcastRoll({ roller: "Judge", rollerId: "judge", formula: "1d6",
    results: [4], faces: [{ sides: 6, value: 4 }], modifier: 0, total: 4 });
  assert.equal((await receive()).total, 4);
  assert.equal(rows().length, count);
} finally {
  socket.terminate();
  server.close();
}

// Simulate a legacy installation, then boot twice to prove only the old log is discarded.
db.exec(`
  DROP TABLE edit_log;
  CREATE TABLE edit_log(id INTEGER PRIMARY KEY, inverse_json TEXT);
  INSERT INTO edit_log VALUES (1, 'legacy');
  CREATE TRIGGER edit_log_append_only BEFORE DELETE ON edit_log
    BEGIN SELECT RAISE(ABORT, 'append-only'); END;
  ALTER TABLE sessions ADD COLUMN ip TEXT;
  ALTER TABLE sessions ADD COLUMN user_agent TEXT;
  INSERT INTO sessions(id, created_at, expires_at, last_seen_at, role, ip, user_agent)
    VALUES ('test', 'a', 'b', 'c', 'judge', 'example', 'browser');
  UPDATE meta SET value='18' WHERE key='schema_version';
`);
db.close();
db = openDatabase(env);
assert.equal(rows().length, 0);
assert.equal(db.prepare("SELECT role FROM sessions WHERE id='test'").pluck().get(), "judge");
for (const table of ["sessions", "edit_log"]) {
  const columns = db.prepare("SELECT name FROM pragma_table_info(?)").pluck().all(table);
  assert.ok(!columns.includes("ip") && !columns.includes("user_agent"));
}
assert.equal(getCharacter(db, character.id)!.document.silver_on_hand, 25);
assert.ok(deleteCharacter(db, character.id).ok);
db.close();
db = openDatabase(env);
assert.equal(rows().length, 1);
assert.equal(JSON.parse(rows()[0]!.snapshot_json).state.document.appearance, "Red cloak");
db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
