import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import express from "express";
import WebSocket from "ws";
import { attachTableRealtime } from "../dist/ws/tableRealtime.js";
import { OAuth2Client } from "google-auth-library";
import { openDatabase } from "../dist/db/client.js";
import { createAuthRouter } from "../dist/auth/routes.js";
import { PinRateLimiter } from "../dist/auth/rateLimit.js";
import { hashPin } from "../dist/auth/pin.js";

const dataDir = mkdtempSync(join(tmpdir(), "ft-google-"));
const env = { dataDir, databasePath: join(dataDir, "test.db"), sessionSecret: "test",
  sessionTtlSec: 600, judgePinHash: hashPin("111111") };
const db = openDatabase(env);
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_PLAYER_EMAILS = "player@gmail.com, Judge@gmail.com,PLAYER@gmail.com";
process.env.GOOGLE_JUDGE_EMAIL = "judge@gmail.com";
const app = express();
app.use(express.json());
for (const mode of ["on", "off"]) {
  process.env.PIN_ENABLED = String(mode === "on");
  app.use("/" + mode, createAuthRouter(env, db, hashPin("222222"), new PinRateLimiter(5, 60000, 60000),
    env.judgePinHash, ids => hub.disconnectSessions(ids)));
}
const server = app.listen(0, "127.0.0.1");
const hub = attachTableRealtime(server, env, db);
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
function post(path, credential, cookie = "") {
  return fetch(base + path, {method:"POST", headers:{"Content-Type":"application/json",
    "X-Table-Login":"google", cookie}, body: JSON.stringify({credential, pin:"222222"})});
}
try {
  assert.equal((await post("/on/google","malformed")).status, 401);
  OAuth2Client.prototype.verifyIdToken = async ({idToken, audience}) => {
    assert.equal(audience, "test-client");
    return {getPayload: () => ({email:idToken + "@gmail.com", email_verified:true, sub:idToken})};
  };
  assert.equal((await post("/on/google","guest")).status,403);
  assert.equal((await post("/off/pin")).status,403);
  for (const role of ["judge","player"]) {
    const res = await post("/on/google", role);
    const cookie = res.headers.get("set-cookie").split(";")[0] + "; ft_player=abcdefghijklmnopqrstuvwx";
    const {playerId} = await res.json();
    const me = await (await fetch(base+"/on/me",{headers:{cookie}})).json();
    assert.equal(me.role,role);
    assert.match(playerId,/^google_/);
    assert.equal(me.playerId,playerId);
    assert.equal((await (await post("/off/google",role)).json()).playerId,playerId);
    const pin = await (await post("/on/pin", null, "ft_player="+playerId)).json();
    assert.equal(pin.role,"player");
    assert.notEqual(pin.playerId,playerId);
  }
  const invite = (cookie, email, method = "POST") => fetch(base+"/on/invites", {
    method, headers:{"Content-Type":"application/json","X-Table-Invite":"player",cookie},
    body:JSON.stringify({email}),
  });
  const session = async role => (await post("/on/google",role)).headers.get("set-cookie").split(";")[0];
  assert.equal((await invite("", "guest@gmail.com")).status,401);
  assert.equal((await invite(await session("player"), "guest@gmail.com")).status,403);
  const judge = await session("judge");
  assert.equal((await invite(judge, "bad")).status,400);
  assert.equal((await invite(judge, "judge@gmail.com")).status,400);
  for (const address of [" Guest@Gmail.com ", "guest@gmail.com"]) {
    assert.deepEqual(await (await invite(judge,address)).json(), {email:"guest@gmail.com"});
  }
  assert.equal((await (await post("/off/google","guest")).json()).role,"player");
  assert.equal((await post("/on/google","stranger")).status,403);
  const list = cookie => fetch(base+"/on/invites", {headers:{cookie}});
  const me = cookie => fetch(base+"/on/me", {headers:{cookie}});
  const player = await session("player");
  const guest = await session("guest");
  assert.equal((await list("")).status,401);
  assert.equal((await list(player)).status,403);
  assert.deepEqual((await (await list(judge)).json()).emails,["guest@gmail.com","player@gmail.com"]);
  assert.equal((await invite(player,"guest@gmail.com","DELETE")).status,403);
  assert.equal((await invite(judge,"JUDGE@gmail.com","DELETE")).status,400);
  const socket = new WebSocket(base.replace("http:", "ws:") + "/ws", {headers:{cookie:guest}});
  await once(socket, "open", {signal:AbortSignal.timeout(5000)});
  const closed = once(socket, "close", {signal:AbortSignal.timeout(5000)});
  assert.equal((await invite(judge,"guest@gmail.com","DELETE")).status,204);
  await closed;
  assert.equal((await me(guest)).status,401);
  assert.equal((await me(player)).status,200);
  assert.equal((await post("/off/google","guest")).status,403);
  assert.equal((await invite(judge,"player@gmail.com","DELETE")).status,204);
  assert.equal((await me(player)).status,401);
  assert.equal((await post("/off/google","player")).status,403);
  assert.deepEqual((await (await list(judge)).json()).emails,[]);
  assert.equal((await invite(judge,"player@gmail.com")).status,200);
  assert.equal((await post("/off/google","player")).status,200);
  assert.equal((await me(player)).status,401);
  console.log("Google and PIN routes passed");
} finally {
  for (const socket of hub.wss.clients) socket.terminate();
  hub.wss.close();
  server.close();
  db.close();
  rmSync(dataDir,{recursive:true});
}
