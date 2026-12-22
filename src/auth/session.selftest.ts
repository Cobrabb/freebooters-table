import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage } from "node:http";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  SESSION_COOKIE,
  clientUserAgent,
  createSession,
  readSessionFromRequest,
} from "./session.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-session-ua-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
  sessionSecret: "selftest-session-secret",
  sessionTtlSec: 3600,
} as unknown as AppEnv;

const db = openDatabase(env);

const cols = db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{
  name: string;
}>;
const colNames = new Set(cols.map((c) => c.name));
assert.equal(colNames.has("user_agent"), true);
assert.equal(colNames.has("player_id"), true);

const schema = db
  .prepare(`SELECT value FROM meta WHERE key = ?`)
  .get("schema_version") as { value: string };
assert.equal(schema.value, "16");

function fakeReq(opts: {
  cookie?: string;
  userAgent?: string;
}): IncomingMessage {
  return {
    headers: {
      cookie: opts.cookie,
      "user-agent": opts.userAgent,
    },
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as IncomingMessage;
}

assert.equal(
  clientUserAgent(fakeReq({ userAgent: "  TestBrowser/1.0  " })),
  "TestBrowser/1.0",
);
assert.equal(clientUserAgent(fakeReq({})), null);

const created = createSession(db, env, "127.0.0.1", "player", {
  userAgent: "LoginBrowser/2.0",
  playerId: "RFfvyh9yGR9-SmaWoXUwJRTf",
});
assert.equal(created.record.userAgent, "LoginBrowser/2.0");
assert.equal(created.record.playerId, "RFfvyh9yGR9-SmaWoXUwJRTf");

const stored = db
  .prepare(
    `SELECT user_agent AS userAgent, player_id AS playerId FROM sessions WHERE id = ?`,
  )
  .get(created.record.id) as { userAgent: string; playerId: string };
assert.equal(stored.userAgent, "LoginBrowser/2.0");
assert.equal(stored.playerId, "RFfvyh9yGR9-SmaWoXUwJRTf");

const reread = readSessionFromRequest(
  db,
  env,
  fakeReq({
    cookie: `${SESSION_COOKIE}=${encodeURIComponent(created.token)}`,
    userAgent: "LaterBrowser/3.0",
  }),
);
assert.ok(reread);
assert.equal(reread?.userAgent, "LaterBrowser/3.0");
assert.equal(reread?.playerId, "RFfvyh9yGR9-SmaWoXUwJRTf");

// Existing session with no UA / player_id picks them up on the next request.
const legacy = createSession(db, env, "10.0.0.1", "player");
db.prepare(
  `UPDATE sessions SET user_agent = NULL, player_id = NULL WHERE id = ?`,
).run(legacy.record.id);
const filled = readSessionFromRequest(
  db,
  env,
  fakeReq({
    cookie: `${SESSION_COOKIE}=${encodeURIComponent(legacy.token)}; ft_player=abcdefghijklmnopqrstuvwx`,
    userAgent: "NextRequestBrowser/4.0",
  }),
);
assert.ok(filled);
assert.equal(filled?.userAgent, "NextRequestBrowser/4.0");
assert.equal(filled?.playerId, "abcdefghijklmnopqrstuvwx");

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("session.selftest: ok");
