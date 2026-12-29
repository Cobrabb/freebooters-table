import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { compile } from "../../scripts/map-sync.mjs";
import { createApp } from "../app.ts";
import { env } from "../config/env.ts";
import { hashPin } from "../auth/pin.ts";
import { openDatabase } from "../db/client.ts";
import { recordDeath, removeLatestDeath, updateDeathLogEntry } from "../deathLog/store.ts";
import { initializeDeathPlaces } from "./deaths.ts";

const element = {
  type: "rectangle", x: 10, y: 20, width: 50, height: 50, angle: 0,
  strokeColor: "transparent", backgroundColor: "transparent", strokeWidth: 1,
  seed: 1, roughness: 1, opacity: 100, fillStyle: "solid",
  link: "[[Places/Map/Descriptions/private-file.md]]", customData: "private",
};
const drawing = "```json\n" + JSON.stringify({
  appState: { viewBackgroundColor: "#ffffff" },
  elements: [element, { ...element, isDeleted: true }],
}) + "\n```";
const source = [
  "```", "---", "publish: true", "poi_id: home-base-trefhalen", "name: Trefhalen", "type: Town",
  "status: visited", "tags: [market, inn]", "secret: private", "---", "```",
  "## Description:", "A town.", "## GM Notes:", "private",
].join("\r\n");
const map = compile(drawing, () => source);
for (const [common, expected] of [["", "Town"], ["Salted Tombs", "Salted Tombs"]]) {
  const safe = compile(drawing, () => source.replace("name: Trefhalen", "name: Secret\ncommon_name: " + common));
  assert.equal(safe.places[0].name, expected);
  assert.doesNotMatch(JSON.stringify(safe), /Secret/);
}
assert.equal(map.elements.length, 1);
assert.equal(map.places[0].description, "A town.");
assert.doesNotMatch(JSON.stringify(map), /private|Places\//);
const untagged = compile(drawing, () => source.replace("tags: [market, inn]\r\n", ""));
assert.deepEqual(untagged.places[0].tags, []);
const hidden = compile(drawing, () => source.replace("true", "false"));
assert.deepEqual(hidden.places, []);

const dir = mkdtempSync(join(tmpdir(), "map-test-"));
const token = randomBytes(32).toString("hex");
const config = { ...env, dataDir: dir, databasePath: join(dir, "test.db"),
  mapSyncHash: createHash("sha256").update(token).digest("hex"),
  sitePinHash: hashPin("123123"), judgePinHash: hashPin("123456") };
const db = openDatabase(config);
const server = createApp(config, db).listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const call = (url, cookie = "", body) => fetch(base + url, {
    method: body ? url === "/auth/pin" ? "POST" : "PUT" : "GET",
    headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  async function login(pin) {
    const res = await call("/auth/pin", "", { pin });
    return res.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  }
  const judge = await login("123456"), player = await login("123123");
  const upload = (data, key = token, path = "/api/map") => fetch(base + path, {
    method: "PUT", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const publish = async data => assert.equal((await upload(data)).status, 200);
  assert.equal((await call("/api/map")).status, 401);
  assert.equal((await call("/api/map", player, map)).status, 401);
  assert.equal((await call("/api/map", judge, map)).status, 401);
  assert.equal((await upload(map, "a".repeat(64))).status, 401);
  await publish(map);
  const view = await (await call("/api/map", player)).json();
  assert.doesNotMatch(JSON.stringify(view), /poi_id|home-base-trefhalen|private-file/);
  assert.doesNotMatch(await (await call("/map.js", player)).text(), /poi_id|home-base-trefhalen/);
  const { id } = view.places[0];
  assert.ok(Number.isSafeInteger(id));
  assert.equal(view.initialId, id);
  const edit = { id, revision: 0, body: "Rumours" };
  assert.equal((await call("/api/map/notes?id=home-base-trefhalen", player)).status, 404);
  assert.equal((await call("/api/map/notes", player, { ...edit, id: "home-base-trefhalen" })).status, 400);
  assert.equal((await upload(edit, token, "/api/map/notes")).status, 401);
  assert.equal((await fetch(base + "/api/map/notes?id=town", {
    headers: { Authorization: "Bearer " + token },
  })).status, 401);
  assert.equal((await call("/api/map/notes", player, edit)).status, 200);
  assert.equal((await call("/api/map/notes", judge, edit)).status, 409);
  const read = () => call("/api/map/notes?id=" + id, judge);
  const fallen = async () => (await (await read()).json()).fallen;
  assert.deepEqual(await fallen(), { entries: [], more: 0 });
  assert.deepEqual(await (await call("/api/map/locations", player)).json(), [{ id, name: "Trefhalen" }]);
  const deaths = [];
  for (let i = 1; i <= 5; i++) {
    const entry = recordDeath(db, { id: "pc" + i, name: "Hero " + i, ownerId: null,
      document: { class: "Fighter", level: i } }, { location: "Trefhalen", locationId: id });
    deaths.push(entry);
  }
  assert.deepEqual((await fallen()).entries.map(e => e.level), [5, 4, 3, 2, 1]);
  assert.equal((await fallen()).more, 0);
  recordDeath(db, { id: "pc6", name: "Six", ownerId: null, document: { class: "Thief", level: 3 } },
    { location: "trefhalen" });
  const six = await fallen();
  assert.deepEqual(six.entries[0], { name: "Six", class: "Thief", level: 3 });
  assert.deepEqual(six.entries.slice(1).map(e => e.level), [5, 4, 3]);
  assert.equal(six.more, 2);
  const rename = { id, previous: null, alias: " The Hollow " };
  assert.equal((await call("/api/map/name", player, { ...rename, alias: "x".repeat(61) })).status, 400);
  const names = async () => (await call("/api/map/places", player)).json();
  assert.equal((await call("/api/map/name", player, rename)).status, 200);
  assert.equal((await call("/api/map/name", judge, rename)).status, 409);
  assert.deepEqual(await names(), ["The Hollow"]);
  assert.deepEqual(await fallen(), six);
  updateDeathLogEntry(db, deaths[0].id, { location: "Trefhalen", cause: "Changed only" });
  assert.deepEqual(await fallen(), six);
  updateDeathLogEntry(db, deaths[0].id, { location: "Elsewhere" });
  assert.equal((await fallen()).more, 0);
  removeLatestDeath(db, "pc6");
  assert.equal((await fallen()).entries.length, 4);
  assert.equal((await (await read()).json()).alias, "The Hollow");
  await publish(hidden);
  assert.deepEqual(await names(), []);
  assert.equal((await call("/api/map/name", player, rename)).status, 404);
  assert.equal((await read()).status, 404);
  map.places[0].x += 100;
  await publish(map);
  assert.equal((await (await read()).json()).body, "Rumours");
  assert.deepEqual(await names(), ["The Hollow"]);
  assert.equal((await call("/api/map/name", player, { id, previous: "The Hollow", alias: "" })).status, 200);
  assert.deepEqual(await names(), ["Trefhalen"]);
  // Recreate the pre-feature state with an old log and an already published map.
  db.exec("DROP TABLE death_places");
  db.prepare("UPDATE death_log SET location=? WHERE id=?").run("Ancient Temple", deaths[0].id);
  map.places[0].name = "Dark Pyramid";
  await publish(map);
  initializeDeathPlaces(db);
  initializeDeathPlaces(db);
  assert.deepEqual((await fallen()).entries.map(e => e.name), ["Hero 1"]);
  assert.equal(db.prepare("SELECT location FROM death_log WHERE id=?").get(deaths[0].id).location, "Ancient Temple");
} finally {
  server.close();
  db.close();
  rmSync(dir, { recursive: true });
}
