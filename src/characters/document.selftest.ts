import assert from "node:assert/strict";
import {
  armorBonusFromTags,
  armorFromGear,
} from "../gear/armor.js";
import {
  abilityMod,
  classLoadBase,
  emptyDocument,
  mergeDocument,
  parseDiscipleGearDescription,
  parseSpellGearDescription,
  powerMax,
  stripPlayerLockedFields,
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

// Player PATCH must not spoof locked identity / progression fields.
const stripped = stripPlayerLockedFields({
  class: "Thief",
  heritage: "elf — secret",
  hp_max: 99,
  xp: 50,
  level: 9,
  hp: 4,
  armor: 1,
  appearance: "scarred",
});
assert.equal("class" in stripped, false);
assert.equal("heritage" in stripped, false);
assert.equal("hp_max" in stripped, false);
assert.equal("xp" in stripped, false);
assert.equal("level" in stripped, false);
assert.equal(stripped.hp, 4);
assert.equal(stripped.armor, 1);
assert.equal(stripped.appearance, "scarred");

const lockedBase = mergeDocument(emptyDocument("Locked"), {
  hp: 1,
  hp_max: 10,
});
const lockedKept = mergeDocument(lockedBase, stripped);
assert.equal(lockedKept.class, "Fighter");
assert.equal(lockedKept.level, 1);
assert.equal(lockedKept.xp, 0);
assert.equal(lockedKept.hp_max, 10); // player cannot spoof max
assert.equal(lockedKept.hp, 4);
// Armor is derived from gear tags — empty gear → 0 (patch armor ignored).
assert.equal(lockedKept.armor, 0);

// HP never exceeds max; raising max alone does not auto-bump current.
const overHp = mergeDocument(emptyDocument("Over"), { hp: 12, hp_max: 8 });
assert.equal(overHp.hp_max, 8);
assert.equal(overHp.hp, 8);
const raisedMax = mergeDocument(overHp, { hp_max: 14 });
assert.equal(raisedMax.hp_max, 14);
assert.equal(raisedMax.hp, 8); // unchanged — only level-up bumps current
const loweredMax = mergeDocument(raisedMax, { hp_max: 5 });
assert.equal(loweredMax.hp_max, 5);
assert.equal(loweredMax.hp, 5); // clamped down with max

assert.equal(armorBonusFromTags("1 armor"), 1);
assert.equal(armorBonusFromTags("awkward, 3 armor"), 3);
assert.equal(armorBonusFromTags("small, +1 armor"), 1);
assert.equal(armorBonusFromTags("armor"), 0);
assert.equal(
  armorFromGear([
    { tags: "1 armor" },
    { tags: "+1 armor" },
  ]),
  2,
);

const armored = mergeDocument(emptyDocument("Armored"), {
  gear: [
    { description: "Leather armor", weight: 1, tags: "1 armor", uses: null },
    { description: "Shield", weight: 2, tags: "+1 armor", uses: null },
  ],
  armor: 99,
});
assert.equal(armored.armor, 2);

// Prod Charles Disciple gear → class feature fields (not a possession).
const prodDisciple =
  "Disciple of Zimvance (Light/Life): Can't Stop Won't Stop Healing";
assert.deepEqual(parseDiscipleGearDescription(prodDisciple), {
  deity: "Zimvance",
  domains: ["Light", "Life"],
  tenet: "Can't Stop Won't Stop Healing",
});
const fromGear = mergeDocument(emptyDocument("Charles"), {
  class: "Cleric",
  gear: [
    { description: "Mace", weight: 1, tags: "weapon", uses: null },
    { description: prodDisciple, weight: 0, tags: "feature", uses: null },
  ],
});
assert.equal(fromGear.deity, "Zimvance");
assert.deepEqual(fromGear.domains, ["Light", "Life"]);
assert.equal(fromGear.tenet, "Can't Stop Won't Stop Healing");
assert.equal(fromGear.gear.length, 1);
assert.equal(fromGear.gear[0]?.description, "Mace");
assert.ok(!fromGear.gear.some((g) => /Disciple of/i.test(g.description)));

// Power max = level + INT (minimum 1).
assert.equal(powerMax(1, 1), 2);
assert.equal(powerMax(1, -2), 1);
assert.equal(powerMax(4, 0), 4);
assert.equal(parseSpellGearDescription("Spell: Blight Ray"), "Blight Ray");
assert.equal(parseSpellGearDescription("Spellbook"), null);

// Prod MC Spell-Hammer: Spell: gear → spells[]; power seeded to max.
const fromSpellGear = mergeDocument(emptyDocument("MC Spell-Hammer"), {
  class: "Magic-User",
  level: 1,
  intelligence: 15,
  gear: [
    { description: "Spellbook", weight: 1, tags: "", uses: null },
    { description: "Spell: Blight Ray", weight: 0, tags: "spell", uses: null },
    {
      description: "Spell: Tendril of Quicksilver",
      weight: 0,
      tags: "spell",
      uses: null,
    },
  ],
});
assert.equal(fromSpellGear.INT, 1);
assert.equal(fromSpellGear.power, 2);
assert.deepEqual(fromSpellGear.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
]);
assert.ok(fromSpellGear.gear.some((g) => g.description === "Spellbook"));
assert.ok(!fromSpellGear.gear.some((g) => /^Spell:/i.test(g.description)));

// Add spell inserts a blank name; keep that draft row until it is named or removed.
const withDraftSpell = mergeDocument(fromSpellGear, {
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: true },
    { name: "", memorized: true },
    { name: "   ", memorized: false },
  ],
});
assert.deepEqual(withDraftSpell.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "", memorized: true },
  { name: "", memorized: false },
]);

const namedDraftSpell = mergeDocument(withDraftSpell, {
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: true },
    { name: "Mirror Image", memorized: true },
    { name: "", memorized: false },
  ],
});
assert.deepEqual(namedDraftSpell.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "Mirror Image", memorized: true },
  { name: "", memorized: false },
]);

const removedDraftSpell = mergeDocument(namedDraftSpell, {
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: true },
    { name: "Mirror Image", memorized: true },
  ],
});
assert.deepEqual(removedDraftSpell.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "Mirror Image", memorized: true },
]);

// Named duplicates still collapse; blank string entries are not draft rows.
const dedupedSpells = mergeDocument(emptyDocument("Dedup"), {
  class: "Magic-User",
  spells: [
    "Blight Ray",
    { name: "blight ray", memorized: false },
    "",
    { name: "Charm", memorized: true },
  ],
});
assert.deepEqual(dedupedSpells.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Charm", memorized: true },
]);

// Carry capacity = class load + current STR modifier (not a stored +2).
assert.equal(classLoadBase("Cleric"), 8);
assert.equal(classLoadBase("Fighter"), 10);
assert.equal(classLoadBase("Thief"), 6);
assert.equal(classLoadBase("Magic-User"), 4);
assert.equal(classLoadBase("Magic User"), 4);
assert.equal(classLoadBase("Bard"), null);

const freshFighter = emptyDocument("Fresh");
assert.equal(freshFighter.class, "Fighter");
assert.equal(freshFighter.STR, 0);
assert.equal(freshFighter.capacity_mod, 10);
assert.equal(freshFighter.capacity, 10);

const cleric = mergeDocument(emptyDocument("Cleric"), {
  class: "Cleric",
  strength: 15,
  strength_max: 15,
  capacity: 2,
  capacity_mod: 2,
});
assert.equal(cleric.STR, 1);
assert.equal(cleric.capacity_mod, 8);
assert.equal(cleric.capacity, 9);

const thief = mergeDocument(emptyDocument("Thief"), {
  class: "Thief",
  strength: 6,
  strength_max: 6,
});
assert.equal(thief.STR, -1);
assert.equal(thief.capacity_mod, 6);
assert.equal(thief.capacity, 5);

const mage = mergeDocument(emptyDocument("Mage"), {
  class: "Magic User",
  strength: 18,
  strength_max: 18,
});
assert.equal(mage.STR, 3);
assert.equal(mage.capacity_mod, 4);
assert.equal(mage.capacity, 7);

// STR score change updates capacity; a patched capacity number does not stick.
const burnedStr = mergeDocument(mage, { strength: 8, capacity: 99, capacity_mod: 2 });
assert.equal(burnedStr.STR, -1);
assert.equal(burnedStr.capacity_mod, 4);
assert.equal(burnedStr.capacity, 3);

console.log("document.selftest: ok");
