import assert from "node:assert/strict";
import {
  armorFromGear,
  catalogArmorTags,
} from "./armor.js";

assert.equal(catalogArmorTags("Leather armor"), "+1 armor");
assert.equal(catalogArmorTags("SHIELD"), "+1 armor");
assert.equal(catalogArmorTags("fine leather armor"), "+1 armor");
assert.equal(catalogArmorTags("rope"), null);

assert.equal(armorFromGear([
  { description: "Shield", tags: "+1 armor", equipped: true },
  { description: "Chainmail", tags: "2 armor" },
  { equipment: { slot: "armor" }, tags: "+4 armor" },
]), 0);
assert.equal(armorFromGear([
  { equipment: { slot: "armor", value: 2 }, tags: "+99 armor" },
  { equipment: { slot: "shield", value: 1 }, tags: "" },
]), 3);

console.log("armor.selftest: ok");
