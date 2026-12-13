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

console.log("armor.selftest: ok");
