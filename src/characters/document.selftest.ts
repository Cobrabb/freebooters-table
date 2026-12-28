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
  cunningMax,
  favorMax,
  mettleMax,
  memorizedSpellLimit,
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
  favored_weapons: ["great sword"],
  expertise: ["Locks"],
  deity: "Mother of Pearls",
  domains: ["sea", "wealth"],
  tenet: "Tithe the tide",
  hp: 4,
  armor: 1,
  appearance: "scarred",
});
assert.equal("class" in stripped, false);
assert.equal("heritage" in stripped, false);
assert.equal("hp_max" in stripped, false);
assert.equal("xp" in stripped, false);
assert.equal("level" in stripped, false);
for (const key of ["favored_weapons", "expertise", "deity", "domains", "tenet"]) {
  assert.equal(key in stripped, false);
}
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

// A client cannot stack slots by sending multiple equipped flags.
const duplicates = mergeDocument(armored, { gear: [
  { description: "Leather armor", tags: "+1 armor", equipped: true },
  { description: "Plate", tags: "4 armor", equipped: true },
  { description: "Shield", tags: "1 armor", equipped: true },
  { description: "Buckler", tags: "+1 armor", equipped: true },
  { description: "Rope", equipped: true },
] });
assert.equal(duplicates.armor, 2);
assert.deepEqual(duplicates.gear.map(g => g.equipped), [true, false, true, false, undefined]);
const spares = mergeDocument(duplicates, { gear: duplicates.gear.filter(g => !g.equipped) });
assert.equal(spares.armor, 0);
const custom = mergeDocument(armored, { gear: [
  { description: "Cloak", equipment: { slot: "armor", value: 2 } },
  { description: "Ward", tags: "3 armor", equipment: { slot: "shield" } },
  { description: "Broken shield", tags: "+1 armor", equipment: { slot: "none" } },
] });
assert.equal(custom.armor, 5);
assert.equal(custom.gear[2]?.equipped, undefined);
assert.equal(mergeDocument(custom, {}).armor, 5);
assert.equal(mergeDocument(spares, { armor: 99 }).armor, 0);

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
// Level 1 Study count is 2; the named draft row stays, extra Mem is cleared.
assert.deepEqual(namedDraftSpell.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "Mirror Image", memorized: false },
  { name: "", memorized: false },
]);

const removedDraftSpell = mergeDocument(namedDraftSpell, {
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: true },
    { name: "Mirror Image", memorized: false },
  ],
});
assert.deepEqual(removedDraftSpell.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "Mirror Image", memorized: false },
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

// Class resource maxima.
assert.equal(favorMax(1, 2), 3);
assert.equal(favorMax(1, -2), 1);
assert.equal(cunningMax(1, 1), 2);
assert.equal(cunningMax(1, -2), 1);
assert.equal(mettleMax(1, []), 2);
assert.equal(mettleMax(1, ["veteran"]), 3);
assert.equal(mettleMax(4, ["deflect_blows"]), 5);

const freshCleric = mergeDocument(emptyDocument("Charles"), {
  class: "Cleric",
  level: 1,
  wisdom: 17,
  wisdom_max: 17,
});
assert.equal(freshCleric.WIS, 2);
assert.equal(freshCleric.favor, 3);

const spentFavor = mergeDocument(freshCleric, { favor: 1 });
assert.equal(spentFavor.favor, 1);
const favorRaisedWis = mergeDocument(spentFavor, { wisdom: 18, wisdom_max: 18 });
assert.equal(favorRaisedWis.WIS, 3);
assert.equal(favorRaisedWis.favor, 1); // max rose; current stays
const favorHeld = mergeDocument(favorRaisedWis, { favor: 9 });
assert.equal(favorHeld.favor, 4); // Favor cannot be held above max
const favorWisFell = mergeDocument(favorHeld, { wisdom: 8, wisdom_max: 17 });
assert.equal(favorWisFell.WIS, -1);
assert.equal(favorWisFell.favor, 1); // max fell; Favor clamps (min 1)

const thiefCunning = mergeDocument(emptyDocument("Delyth"), {
  class: "Thief",
  level: 1,
  intelligence: 14,
  intelligence_max: 14,
});
assert.equal(thiefCunning.INT, 1);
assert.equal(thiefCunning.cunning, 2);
const spentCunning = mergeDocument(thiefCunning, { cunning: 1 });
assert.equal(spentCunning.cunning, 1);
const cunningIntUp = mergeDocument(spentCunning, {
  intelligence: 16,
  intelligence_max: 16,
});
assert.equal(cunningIntUp.INT, 2);
assert.equal(cunningIntUp.cunning, 1); // max rose; current stays
const cunningIntDown = mergeDocument(
  mergeDocument(cunningIntUp, { cunning: 3 }),
  { intelligence: 8, intelligence_max: 14 },
);
assert.equal(cunningIntDown.INT, -1);
assert.equal(cunningIntDown.cunning, 1); // max fell below current

const fighterMettle = mergeDocument(emptyDocument("Nada"), {
  class: "Fighter",
  level: 1,
});
assert.equal(fighterMettle.mettle, 2);
const veteranMettle = mergeDocument(fighterMettle, {
  advanced_moves: ["veteran"],
});
assert.equal(mettleMax(veteranMettle.level, veteranMettle.advanced_moves), 3);
assert.equal(veteranMettle.mettle, 2); // Veteran raises max, not current
const spentMettle = mergeDocument(veteranMettle, { mettle: 1 });
const mettleLevelDown = mergeDocument(spentMettle, { mettle: 3, level: 1 });
assert.equal(mettleLevelDown.mettle, 3);
const droppedLevel = mergeDocument(
  mergeDocument(emptyDocument("Vet"), {
    class: "Fighter",
    level: 3,
    advanced_moves: ["veteran"],
    mettle: 5,
  }),
  { level: 1 },
);
assert.equal(droppedLevel.mettle, 3); // max fell from 5 to 3

// Casting bonuses never increase the Power stored on a sheet.
const overPower = mergeDocument(emptyDocument("Overpower"), {
  class: "Magic-User",
  level: 2,
  intelligence: 13,
  intelligence_max: 13,
  power: 6,
});
assert.equal(overPower.INT, 1);
assert.equal(powerMax(overPower.level, overPower.INT), 3);
assert.equal(overPower.power, 3);
assert.equal(mergeDocument(overPower, { power: 2 }).power, 2);
const overPowerIntDown = mergeDocument(overPower, {
  intelligence: 8,
  intelligence_max: 13,
});
assert.equal(overPowerIntDown.INT, -1);
assert.equal(powerMax(overPowerIntDown.level, overPowerIntDown.INT), 1);
assert.equal(overPowerIntDown.power, 1);

const atMaxPower = mergeDocument(emptyDocument("AtMax"), {
  class: "Magic-User",
  level: 2,
  intelligence: 13,
  intelligence_max: 13,
  power: 3,
});
const atMaxPowerDown = mergeDocument(atMaxPower, {
  intelligence: 8,
  intelligence_max: 13,
});
assert.equal(atMaxPowerDown.power, 1); // was at max; clamp when max falls

// Study spellbook: memorize level + 1; Wizard uses level + INT instead.
assert.equal(memorizedSpellLimit(1, 2, []), 2);
assert.equal(memorizedSpellLimit(1, -3, []), 2);
assert.equal(memorizedSpellLimit(3, 1, ["wizard"]), 4);
assert.equal(memorizedSpellLimit(3, 0, ["wizard"]), 3);
assert.equal(memorizedSpellLimit(3, -3, ["wizard"]), 0);
assert.equal(memorizedSpellLimit(4, 2, ["enchanter"]), 5);

const overMemorized = mergeDocument(emptyDocument("Overspell"), {
  class: "Magic-User",
  level: 1,
  intelligence: 16,
  intelligence_max: 16,
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: true },
    { name: "Mirror Image", memorized: true },
  ],
});
assert.equal(overMemorized.INT, 2);
assert.deepEqual(overMemorized.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: true },
  { name: "Mirror Image", memorized: false },
]);

const wizardMemorized = mergeDocument(emptyDocument("Wizardly"), {
  class: "Magic-User",
  level: 3,
  intelligence: 16,
  intelligence_max: 16,
  advanced_moves: ["wizard"],
  spells: [
    { name: "A", memorized: true },
    { name: "B", memorized: true },
    { name: "C", memorized: true },
    { name: "D", memorized: true },
    { name: "E", memorized: true },
    { name: "F", memorized: true },
  ],
});
assert.equal(wizardMemorized.INT, 2);
assert.equal(
  wizardMemorized.spells.filter((s) => s.memorized).length,
  5,
);
assert.equal(wizardMemorized.spells[5]!.memorized, false);

const wizardIntDrop = mergeDocument(wizardMemorized, {
  intelligence: 8,
  intelligence_max: 16,
});
assert.equal(wizardIntDrop.INT, -1);
assert.equal(
  wizardIntDrop.spells.filter((s) => s.memorized).length,
  2,
);

const forgottenOk = mergeDocument(overMemorized, {
  spells: [
    { name: "Blight Ray", memorized: true },
    { name: "Tendril of Quicksilver", memorized: false },
    { name: "Mirror Image", memorized: false },
  ],
});
assert.deepEqual(forgottenOk.spells, [
  { name: "Blight Ray", memorized: true },
  { name: "Tendril of Quicksilver", memorized: false },
  { name: "Mirror Image", memorized: false },
]);

console.log("document.selftest: ok");
