import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import type { SessionRecord } from "../auth/session.js";
import { requestLogger } from "./requestLog.js";

const lines: string[] = [];
const app = express();
app.set("trust proxy", 1);
app.use(requestLogger((line) => lines.push(line)));
app.use(express.json());

const session: SessionRecord = {
  id: "abcdef0123456789abcdef0123456789",
  createdAt: "",
  expiresAt: "",
  lastSeenAt: "",
  ip: null,
  role: "player",
  userAgent: null,
  playerId: "player_ABCDEFGHIJKLMNOP",
};

const api = express.Router();
api.use((req, _res, next) => {
  (req as typeof req & { session?: SessionRecord }).session = session;
  next();
});
api.patch("/characters/:id", (_req, res) => {
  res.json({ ok: true });
});
api.get("/characters", (_req, res) => {
  res.json({ ok: true });
});
app.use("/api", api);
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});
app.use(express.static("public"));

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

await fetch(`${base}/api/characters/c1?pin=665544`, {
  method: "PATCH",
  headers: {
    "Content-Type": "application/json",
    "User-Agent": 'Mozilla/5.0 Selftest" role=judge',
    "Fly-Client-IP": "203.0.113.7",
    Cookie: "ft_session=secret-cookie; ft_display_name=Alice%20%22A%22",
  },
  body: JSON.stringify({ document: { notes: "hunter2" }, pin: "665544" }),
});
await settle();

assert.equal(lines.length, 1);
const line = lines[0]!;
assert.match(line, /^\[req\] PATCH \/api\/characters\/c1 200 [\d.]+ms /);
assert.match(line, / route=\/api\/characters\/:id /);
assert.match(line, / role=player /);
assert.match(line, / name="Alice \\"A\\"" /);
assert.match(line, / pid=player_ABCDEFGHIJKLMNOP /);
assert.match(line, / sess=abcdef012345 /);
assert.match(line, / ip="203\.0\.113\.7" /);
assert.match(line, / ua="Mozilla\/5\.0 Selftest\\" role=judge"$/);
assert.ok(!line.includes("secret-cookie"), "cookie values are not logged");
assert.ok(!line.includes("665544"), "query string and body are not logged");
assert.ok(!line.includes("hunter2"), "body is not logged");

lines.length = 0;
await fetch(`${base}/api/characters`);
await fetch(`${base}/health`);
await fetch(`${base}/styles.css`);
await settle();
assert.equal(lines.length, 0, "polls, health and static files are quiet");

lines.length = 0;
await fetch(`${base}/api/nope`);
await settle();
assert.equal(lines.length, 1);
assert.match(lines[0]!, /^\[req\] GET \/api\/nope 404 /);

server.close();
console.log("requestLog.selftest: ok");
