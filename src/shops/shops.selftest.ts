import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  createCharacter,
  getCharacter,
  updateCharacter,
} from "../characters/store.js";
import { parseSilver } from "./document.js";
import { DEFAULT_SHOPS } from "./seed.js";
import {
  buyShopItem,
  countShops,
  createShop,
  deleteShop,
  getShop,
  listVisibleShops,
  seedDefaultShops,
  updateShop,
} from "./store.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ft-shops-"));
const dbPath = path.join(tmpDir, "test.db");
const env = {
  databasePath: dbPath,
  dataDir: tmpDir,
} as unknown as AppEnv;

const db = openDatabase(env);

assert.equal(parseSilver(""), null);
assert.equal(parseSilver(null), null);
assert.equal(parseSilver("  "), null);
assert.equal(parseSilver(12), 12);
assert.equal(parseSilver("7"), 7);

assert.equal(countShops(db), 0);
const seeded = seedDefaultShops(db);
assert.equal(seeded, DEFAULT_SHOPS.length);
assert.equal(countShops(db), DEFAULT_SHOPS.length);
assert.equal(seedDefaultShops(db), 0);

const melee = getShop(db, "seed-melee-weapons");
assert.ok(melee);
assert.equal(melee!.active, true);
assert.ok(melee!.document.items.length >= 18);
const punch = melee!.document.items.find((i) => i.description === "punch/kick");
assert.equal(punch?.silver, null);
const dagger = melee!.document.items.find((i) => i.description === "dagger");
assert.equal(dagger?.silver, 12);

const playerVisible = listVisibleShops(db, false);
assert.ok(playerVisible.every((s) => s.active));
assert.equal(playerVisible.length, DEFAULT_SHOPS.length);

const owner = "player_shop_owner_aaaa";
const sheet = createCharacter(db, owner, "Buyer", "Ada");

const funded = updateCharacter(
  db,
  sheet.id,
  owner,
  { silver_on_hand: 100 },
  { expectedRevision: sheet.revision },
);
assert.equal(funded.ok, true);

const buyOk = buyShopItem(
  db,
  "seed-melee-weapons",
  dagger!.id,
  sheet.id,
  owner,
  { expectedRevision: funded.ok ? funded.character.revision : 0 },
);
assert.equal(buyOk.ok, true);
if (buyOk.ok) {
  assert.equal(buyOk.character.document.silver_on_hand, 100 - 12);
  assert.ok(
    buyOk.character.document.gear.some((g) => g.description === "dagger"),
  );
}

const leather = getShop(db, "seed-armor-shields")!.document.items.find(
  (i) => i.description === "leather armor",
);
assert.ok(leather);
const buyArmor = buyShopItem(
  db,
  "seed-armor-shields",
  leather!.id,
  sheet.id,
  owner,
  { expectedRevision: buyOk.ok ? buyOk.character.revision : 0 },
);
assert.equal(buyArmor.ok, true);
if (buyArmor.ok) {
  assert.equal(buyArmor.character.document.armor, 1);
  assert.ok(
    buyArmor.character.document.gear.some(
      (g) => g.description === "leather armor" && g.tags === "1 armor",
    ),
  );
}

const warShip = getShop(db, "seed-transport")!.document.items.find(
  (i) => i.description === "war ship",
);
assert.ok(warShip);
const broke = buyShopItem(
  db,
  "seed-transport",
  warShip!.id,
  sheet.id,
  owner,
  {
    expectedRevision: buyArmor.ok ? buyArmor.character.revision : 0,
  },
);
assert.equal(broke.ok, false);
if (!broke.ok) assert.equal(broke.error, "insufficient_silver");

const notListed = buyShopItem(
  db,
  "seed-melee-weapons",
  punch!.id,
  sheet.id,
  owner,
  {
    expectedRevision: getCharacter(db, sheet.id)!.revision,
  },
);
assert.equal(notListed.ok, false);
if (!notListed.ok) assert.equal(notListed.error, "not_listed");

const deactivated = updateShop(
  db,
  "seed-melee-weapons",
  { active: false },
  { expectedRevision: melee!.revision, requireRevision: true },
);
assert.equal(deactivated.ok, true);
const buyInactive = buyShopItem(
  db,
  "seed-melee-weapons",
  dagger!.id,
  sheet.id,
  owner,
  { expectedRevision: getCharacter(db, sheet.id)!.revision },
);
assert.equal(buyInactive.ok, false);
if (!buyInactive.ok) assert.equal(buyInactive.error, "shop_inactive");

const custom = createShop(
  db,
  "Curio",
  [
    { description: "lucky pebble", silver: 2, weight: 0, tags: "", uses: null },
    { description: "display only", silver: null, weight: 0, tags: "", uses: null },
  ],
  true,
);
assert.equal(custom.document.items.length, 2);
assert.equal(custom.document.items[0]?.silver, 2);
assert.equal(custom.document.items[1]?.silver, null);

const deleted = deleteShop(db, custom.id);
assert.equal(deleted.ok, true);
assert.equal(getShop(db, custom.id), null);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("shops.selftest: ok");
