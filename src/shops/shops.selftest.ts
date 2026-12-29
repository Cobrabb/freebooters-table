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
import { parseSilver, normalizeShopItem, shopItemToGear } from "./document.js";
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

const unusual = normalizeShopItem({
  description: "Lantern", tags: "99 armor", equipment: { slot: "shield", value: 2 },
})!;
assert.equal(unusual.tags, "+99 armor");
assert.equal(normalizeShopItem({ description: "Vest", tags: "rare, 2 armor, +1 armor, -1 armor" })!.tags,
  "rare, +2 armor, +1 armor, -1 armor");
assert.deepEqual(shopItemToGear(unusual).equipment, { slot: "shield", value: 2 });
assert.deepEqual(shopItemToGear(normalizeShopItem({ description: "Plate armor", tags: "" })!).equipment,
  { slot: "armor", value: 4 });
assert.deepEqual(shopItemToGear(normalizeShopItem({ description: "Rope", tags: "9 armor" })!).equipment,
  { slot: "none" });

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
  const bought = buyArmor.character.document.gear;
  assert.deepEqual(bought.at(-1)?.equipment, { slot: "armor", value: 1 });
  const retag = updateCharacter(db, sheet.id, owner, {
    gear: bought.map(g => ({ ...g, tags: "+99 armor" })),
  }, { expectedRevision: buyArmor.character.revision });
  assert.ok(retag.ok);
  assert.equal(retag.character.document.armor, 1);
  assert.deepEqual(retag.character.document.gear[0]?.equipment, { slot: "weapon", damage: "1d4", hands: 1 });
  assert.ok(
    buyArmor.character.document.gear.some(
      (g) => g.description === "leather armor" && g.tags === "+1 armor",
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
    expectedRevision: getCharacter(db, sheet.id)!.revision,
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

// Previously saved possessions ignore armor tags on a normal player edit.
const legacy = createCharacter(db, owner, "Legacy", "Ada");
db.prepare("UPDATE characters SET document_json = ? WHERE id = ?").run(
  JSON.stringify({ gear: [{ description: "Vest", tags: "2 armor" }] }), legacy.id,
);
const existing = getCharacter(db, legacy.id)!;
assert.equal(existing.document.armor, 0);
const changed = updateCharacter(db, legacy.id, owner, {
  gear: [{ ...existing.document.gear[0], tags: "3 armor" }, { tags: "+99 armor" }],
}, { expectedRevision: existing.revision });
assert.ok(changed.ok);
assert.equal(changed.character.document.armor, 0);
assert.deepEqual(changed.character.document.gear[1]?.equipment, { slot: "none" });

const promoted = updateCharacter(db, legacy.id, "judge", {
  gear: changed.character.document.gear.map(g => ({ ...g, equipment: { slot: "shield", value: 2 } })),
}, { expectedRevision: changed.character.revision, asJudge: true });
assert.ok(promoted.ok);
assert.ok(!promoted.character.document.gear[0]?.gearId?.startsWith("legacy-"));
const reordered = updateCharacter(db, legacy.id, owner, {
  gear: [...promoted.character.document.gear].reverse(),
}, { expectedRevision: promoted.character.revision });
assert.ok(reordered.ok);
assert.equal(reordered.character.document.gear[1]?.description, "Vest");
assert.equal(reordered.character.document.gear[1]?.equipment?.value, 2);

const deleted = deleteShop(db, custom.id);
assert.equal(deleted.ok, true);
assert.equal(getShop(db, custom.id), null);

const migration = new URL("../../scripts/migrations/007-shop-equipment.mjs", import.meta.url);
const { up } = await import(migration.href);
const legacyShop = { items: [
  { description: "staff", tags: "close, 2h, damage 1d4", silver: 6, equipment: { slot: "none" } },
  { description: "prybar or shovel", tags: "1d6 damage, close, awkward, 2h" },
  { description: "knife", tags: "special", equipment: { slot: "weapon", damage: "2d8+1", hands: 1 } },
  { description: "leather armor", tags: "1 armor" },
] };
db.prepare("UPDATE shops SET document_json = ? WHERE id = ?").run(JSON.stringify(legacyShop), melee.id);
const characters = () => db.prepare("SELECT id, document_json FROM characters ORDER BY id").all();
const before = characters();
up(db);
const migrated = getShop(db, melee.id)!;
const stock = migrated.document.items;
assert.deepEqual(stock[0]?.equipment, { slot: "weapon", damage: "1d4", hands: 2 });
assert.equal(stock[0]?.tags, "close");
assert.equal(stock[0]?.silver, 6);
assert.deepEqual(stock[1]?.equipment, { slot: "weapon", damage: "1d6", hands: 2 });
assert.equal(stock[1]?.tags, "close, awkward");
assert.deepEqual(stock[2]?.equipment, legacyShop.items[2]?.equipment);
assert.equal(stock[3]?.tags, "+1 armor");
up(db);
assert.equal(getShop(db, melee.id)?.revision, migrated.revision);
assert.deepEqual(characters(), before);

db.close();
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("shops.selftest: ok");
