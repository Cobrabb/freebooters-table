import assert from "node:assert/strict";
import {
  abilityMod,
  emptyDocument,
  mergeDocument,
} from "./document.js";

assert.equal(abilityMod(3), -3);
assert.equal(abilityMod(2), -3);
assert.equal(abilityMod(10), 0);
assert.equal(abilityMod(18), 3);

const fresh = emptyDocument("Tester");
assert.equal(fresh.luck, 10);
assert.equal(fresh.luck_max, 10);

// Legacy sheet: single scores, no *_max → permanent copies current.
const legacy = mergeDocument(emptyDocument("Legacy"), {
  character_name: "Legacy",
  strength: 14,
  constitution: 12,
  dexterity: 9,
  intelligence: 11,
  wisdom: 8,
  charisma: 13,
  luck: 15,
});
assert.equal(legacy.strength, 14);
assert.equal(legacy.strength_max, 14);
assert.equal(legacy.luck, 15);
assert.equal(legacy.luck_max, 15);
assert.equal(legacy.STR, 1);

// Partial burn patch must not collapse permanent luck.
const burned = mergeDocument(legacy, { luck: 14 });
assert.equal(burned.luck, 14);
assert.equal(burned.luck_max, 15);
assert.equal(burned.LUC, 1);

// Modern full document with explicit maxes.
const modern = mergeDocument(emptyDocument("Modern"), {
  strength: 9,
  strength_max: 12,
  constitution: 10,
  constitution_max: 10,
  dexterity: 10,
  dexterity_max: 10,
  intelligence: 10,
  intelligence_max: 10,
  wisdom: 10,
  wisdom_max: 10,
  charisma: 10,
  charisma_max: 10,
  luck: 7,
  luck_max: 11,
});
assert.equal(modern.strength, 9);
assert.equal(modern.strength_max, 12);
assert.equal(modern.luck, 7);
assert.equal(modern.luck_max, 11);

console.log("document.selftest: ok");
