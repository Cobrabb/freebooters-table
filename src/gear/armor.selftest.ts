import assert from "node:assert/strict";
import {
  ARMOR_GEAR_TAGS,
  armorBonusFromTags,
  armorFromGear,
  catalogArmorTags,
  tagsHaveArmorStat,
} from "./armor.js";

assert.equal(catalogArmorTags("Leather armor"), "1 armor");
assert.equal(catalogArmorTags("SHIELD"), "+1 armor");
assert.equal(catalogArmorTags("fine leather armor"), "1 armor");
assert.equal(catalogArmorTags("rope"), null);

assert.equal(tagsHaveArmorStat("armor"), false);
assert.equal(tagsHaveArmorStat("1 armor"), true);
assert.equal(tagsHaveArmorStat("awkward, 3 armor"), true);

assert.equal(armorBonusFromTags(ARMOR_GEAR_TAGS["scale armor"]!), 2);
assert.equal(armorBonusFromTags(ARMOR_GEAR_TAGS.buckler!), 1);

assert.equal(
  armorFromGear([
    { tags: "1 armor" },
    { tags: "weapon" },
    { tags: "+1 armor" },
  ]),
  2,
);

assert.equal(armorBonusFromTags("4 ARMOR, worn, unwieldy, rare"), 4);
assert.equal(armorBonusFromTags("+1 armor, hands 1, small"), 1);
assert.equal(armorBonusFromTags("2 armor, -1 armor, 5 armory"), 1);
assert.equal(armorBonusFromTags("-2 armor"), -2);
// Legacy inventories default to the first item in each slot.
assert.equal(armorFromGear([
  { tags: "1 armor" }, { tags: "2 armor" }, { tags: null }, {},
]), 1);
assert.equal(armorFromGear([
  { tags: "1 armor", equipped: false }, { tags: "3 armor", equipped: true },
  { tags: "+1 armor", equipped: false },
]), 3);
assert.equal(armorFromGear([
  { tags: "1 armor", equipped: true }, { tags: "3 armor", equipped: true },
  { description: "Tower shield", tags: "2 armor", equipped: true },
  { description: "Buckler", tags: "+1 armor", equipped: true },
]), 3);

console.log("armor.selftest: ok");
