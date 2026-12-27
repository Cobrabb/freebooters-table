import assert from "node:assert/strict";
import { emptyDocument, mergeDocument } from "../characters/document.js";
import {
  advancedMovesForClass,
  FIGHTER_ADVANCED_MOVES,
  THIEF_ADVANCED_MOVES,
  CLERIC_ADVANCED_MOVES,
  MAGIC_USER_ADVANCED_MOVES,
} from "./advancedMoves.js";
import {
  applyLevelUp,
  canLevelUp,
  abilityMarksAtCap,
  markAbility,
  setAbilityMarkCount,
  xpThreshold,
} from "./leveling.js";

assert.equal(xpThreshold(1), 10);
assert.equal(xpThreshold(2), 15);
assert.equal(xpThreshold(3), 20);

assert.equal(FIGHTER_ADVANCED_MOVES.length, 13);
assert.equal(THIEF_ADVANCED_MOVES.length, 12);
assert.equal(CLERIC_ADVANCED_MOVES.length, 8);
assert.equal(MAGIC_USER_ADVANCED_MOVES.length, 10);
assert.ok(advancedMovesForClass("Magic User").some((m) => m.id === "wizard"));
assert.ok(advancedMovesForClass("fighter").some((m) => m.id === "intimidate"));
assert.ok(
  !advancedMovesForClass("fighter").some((m) => m.id === "prestidigitator"),
);
assert.ok(advancedMovesForClass("Magic-User").some((m) => m.id === "magician"));

let doc = emptyDocument("Test");
assert.equal(canLevelUp(doc), false);
doc = mergeDocument(doc, { xp: 10 });
assert.equal(canLevelUp(doc), false); // need > 10
doc = mergeDocument(doc, { xp: 11 });
assert.equal(canLevelUp(doc), true);

// Even level-up (1 → 2): mark two abilities + HP; spend threshold XP (10), keep remainder
const even = applyLevelUp(
  doc,
  { kind: "even", abilities: ["strength", "constitution"] },
  { rollDie: () => 5 },
);
assert.equal(even.ok, true);
if (!even.ok) throw new Error("even failed");
assert.equal(even.result.document.level, 2);
assert.equal(even.result.summary.kind, "even");
assert.equal(even.result.summary.xpSpent, 10);
assert.equal(even.result.document.xp, 1); // 11 − 10
assert.equal(even.result.summary.luckHealed, 0); // already at max
assert.equal(even.result.summary.hitDieRoll, 5);
assert.equal(even.result.summary.hpGained, 5); // 5 + CON 0
assert.equal(even.result.document.hp_max, 5);
assert.equal(even.result.document.hp, 5); // current rises with max
assert.equal(even.result.document.ability_marks.strength, 1);
assert.equal(even.result.document.ability_marks.constitution, 1);

// Wounded even level-up: current rises by the same delta as max (not to full).
doc = mergeDocument(emptyDocument("Wounded"), {
  xp: 11,
  hp: 3,
  hp_max: 10,
});
const wounded = applyLevelUp(
  doc,
  { kind: "even", abilities: ["strength", "dexterity"] },
  { rollDie: () => 4 },
);
assert.equal(wounded.ok, true);
if (!wounded.ok) throw new Error("wounded failed");
assert.equal(wounded.result.summary.hpGained, 4);
assert.equal(wounded.result.document.hp_max, 14);
assert.equal(wounded.result.document.hp, 7); // 3 + 4, not filled to 14
// Persist path still clamps without undoing the level-up bump.
const persisted = mergeDocument(doc, wounded.result.document as unknown as Record<string, unknown>);
assert.equal(persisted.hp_max, 14);
assert.equal(persisted.hp, 7);

// Larger remainder kept (25 XP at L1 → spend 10 → 15)
doc = mergeDocument(emptyDocument("Rich"), { xp: 25 });
const rich = applyLevelUp(
  doc,
  { kind: "even", abilities: ["dexterity", "wisdom"] },
  { rollDie: () => 3 },
);
assert.equal(rich.ok, true);
if (!rich.ok) throw new Error("rich failed");
assert.equal(rich.result.summary.xpSpent, 10);
assert.equal(rich.result.document.xp, 15);

// Burn luck then regain on next level
doc = mergeDocument(even.result.document, {
  xp: 16,
  luck: 8,
  luck_max: 10,
});
assert.equal(canLevelUp(doc), true);
const odd = applyLevelUp(
  doc,
  { kind: "odd", moveId: "deflect_blows" },
  { rollDie: () => 3 },
);
assert.equal(odd.ok, true);
if (!odd.ok) throw new Error("odd failed");
assert.equal(odd.result.document.level, 3);
assert.equal(odd.result.summary.kind, "odd");
assert.equal(odd.result.summary.xpSpent, 15); // threshold for level 2
assert.equal(odd.result.document.xp, 1); // 16 − 15
assert.equal(odd.result.summary.luckHealed, 1);
assert.equal(odd.result.document.luck, 9);
assert.deepEqual(odd.result.document.advanced_moves, ["deflect_blows"]);

// Cannot take same move twice
doc = mergeDocument(odd.result.document, { xp: 50 });
const again = applyLevelUp(
  doc,
  { kind: "odd", moveId: "deflect_blows" },
  { rollDie: () => 1 },
);
assert.equal(again.ok, false);

// Mark ability fills to raise max (perm + temp always +1)
let marked = emptyDocument("Marks");
for (let i = 0; i < 4; i++) marked = markAbility(marked, "dexterity");
assert.equal(marked.ability_marks.dexterity, 4);
assert.equal(marked.dexterity_max, 10);
marked = markAbility(marked, "dexterity");
assert.equal(marked.ability_marks.dexterity, 0);
assert.equal(marked.dexterity_max, 11);
assert.equal(marked.dexterity, 11);

// Burned temp still rises by 1 when the track fills
let burned = mergeDocument(emptyDocument("Burned"), {
  strength: 7,
  strength_max: 10,
  ability_marks: {
    strength: 4,
    constitution: 0,
    dexterity: 0,
    intelligence: 0,
    wisdom: 0,
    charisma: 0,
    luck: 0,
  },
});
burned = markAbility(burned, "strength");
assert.equal(burned.ability_marks.strength, 0);
assert.equal(burned.strength_max, 11);
assert.equal(burned.strength, 8);

// Player can set mark count directly (Mark button posts current+1)
let toggled = emptyDocument("Toggle");
toggled = setAbilityMarkCount(toggled, "wisdom", 3);
assert.equal(toggled.ability_marks.wisdom, 3);
toggled = setAbilityMarkCount(toggled, "wisdom", 1);
assert.equal(toggled.ability_marks.wisdom, 1);
toggled = setAbilityMarkCount(toggled, "wisdom", 5);
assert.equal(toggled.ability_marks.wisdom, 0);
assert.equal(toggled.wisdom_max, 11);
assert.equal(toggled.wisdom, 11);

// Judge edit: store 0–5 without raising the score
let judgeMarks = emptyDocument("JudgeMarks");
judgeMarks = setAbilityMarkCount(judgeMarks, "charisma", 5, {
  raiseOnFill: false,
});
assert.equal(judgeMarks.ability_marks.charisma, 5);
assert.equal(judgeMarks.charisma_max, 10);
assert.equal(judgeMarks.charisma, 10);
judgeMarks = setAbilityMarkCount(judgeMarks, "charisma", 2, {
  raiseOnFill: false,
});
assert.equal(judgeMarks.ability_marks.charisma, 2);
assert.equal(judgeMarks.charisma, 10);

// 18 is the cap: marks do not change and the score does not rise
let capped = mergeDocument(emptyDocument("Capped"), {
  intelligence: 18,
  intelligence_max: 18,
  ability_marks: {
    strength: 0,
    constitution: 0,
    dexterity: 0,
    intelligence: 3,
    wisdom: 0,
    charisma: 0,
    luck: 0,
  },
});
assert.equal(abilityMarksAtCap(capped, "intelligence"), true);
capped = setAbilityMarkCount(capped, "intelligence", 5);
assert.equal(capped.ability_marks.intelligence, 3);
assert.equal(capped.intelligence, 18);
assert.equal(capped.intelligence_max, 18);
capped = markAbility(capped, "intelligence");
assert.equal(capped.ability_marks.intelligence, 3);
assert.equal(capped.intelligence, 18);

// Lucky Dog heals 1d6 luck
doc = mergeDocument(emptyDocument("Lucky"), {
  class: "Thief",
  level: 2,
  xp: 20,
  luck: 5,
  luck_max: 12,
  advanced_moves: ["lucky_dog"],
});
const lucky = applyLevelUp(
  doc,
  { kind: "odd", moveId: "feint" },
  { rollDie: (sides) => (sides === 6 ? 4 : 1) },
);
assert.equal(lucky.ok, true);
if (!lucky.ok) throw new Error("lucky failed");
assert.equal(lucky.result.summary.luckHealed, 4);
assert.equal(lucky.result.document.luck, 9);
assert.equal(lucky.result.summary.xpSpent, 15);
assert.equal(lucky.result.document.xp, 5); // 20 − 15

// Bad choice kind rejected
doc = mergeDocument(emptyDocument("Bad"), { xp: 11 });
const bad = applyLevelUp(
  doc,
  { kind: "odd", moveId: "deflect_blows" },
  { rollDie: () => 1 },
);
assert.equal(bad.ok, false);

// Player without enough XP cannot level
doc = mergeDocument(emptyDocument("Poor"), { xp: 3 });
const poor = applyLevelUp(
  doc,
  { kind: "even", abilities: ["strength", "constitution"] },
  { rollDie: () => 2 },
);
assert.equal(poor.ok, false);
if (poor.ok) throw new Error("poor should fail");
assert.equal(poor.error, "xp_insufficient");

// Judge bypass: level up regardless of XP; spend what you can (clamp at 0)
doc = mergeDocument(emptyDocument("Judge"), { xp: 3 });
const judged = applyLevelUp(
  doc,
  { kind: "even", abilities: ["strength", "dexterity"] },
  { rollDie: () => 4 },
  { bypassXp: true },
);
assert.equal(judged.ok, true);
if (!judged.ok) throw new Error("judge bypass failed");
assert.equal(judged.result.document.level, 2);
assert.equal(judged.result.summary.xpSpent, 10);
assert.equal(judged.result.document.xp, 0); // 3 − 10 clamped
assert.equal(canLevelUp(mergeDocument(emptyDocument("StillPoor"), { xp: 3 })), false);

// Favor Weapon retake stacks a new choice (not gear / not advanced_moves)
let fighter = mergeDocument(emptyDocument("Blade"), {
  class: "Fighter",
  level: 2,
  xp: 20,
  favored_weapons: ["sword"],
});
const favorAgain = applyLevelUp(
  fighter,
  { kind: "odd", moveId: "favor_weapon", choice: "spear" },
  { rollDie: () => 1 },
);
assert.equal(favorAgain.ok, true);
if (!favorAgain.ok) throw new Error("favor retake failed");
assert.deepEqual(favorAgain.result.document.favored_weapons, ["sword", "spear"]);
assert.equal(favorAgain.result.summary.choice, "spear");
assert.ok(
  !(favorAgain.result.document.advanced_moves || []).includes("favor_weapon"),
);

// Missing / illegal choice rejected
fighter = mergeDocument(emptyDocument("NoPick"), {
  class: "Fighter",
  level: 2,
  xp: 20,
  favored_weapons: ["sword"],
});
assert.equal(
  applyLevelUp(
    fighter,
    { kind: "odd", moveId: "favor_weapon" },
    { rollDie: () => 1 },
  ).ok,
  false,
);
assert.equal(
  applyLevelUp(
    fighter,
    { kind: "odd", moveId: "favor_weapon", choice: "sword" },
    { rollDie: () => 1 },
  ).ok,
  false,
);

// Tricks of the Trade stacks expertise
let thief = mergeDocument(emptyDocument("Sneak"), {
  class: "Thief",
  level: 2,
  xp: 20,
  expertise: ["Stealth"],
});
const tricksAgain = applyLevelUp(
  thief,
  { kind: "odd", moveId: "tricks_of_the_trade", choice: "Locks" },
  { rollDie: () => 1 },
);
assert.equal(tricksAgain.ok, true);
if (!tricksAgain.ok) throw new Error("tricks retake failed");
assert.deepEqual(tricksAgain.result.document.expertise, ["Stealth", "Locks"]);
assert.ok(
  !(tricksAgain.result.document.advanced_moves || []).includes(
    "tricks_of_the_trade",
  ),
);

// Raising STR across a modifier step updates carry capacity.
let carrier = mergeDocument(emptyDocument("Carrier"), {
  class: "Fighter",
  strength: 12,
  strength_max: 12,
  capacity_mod: 2,
  capacity: 2,
});
assert.equal(carrier.capacity, 10);
carrier = setAbilityMarkCount(carrier, "strength", 5);
assert.equal(carrier.strength, 13);
assert.equal(carrier.STR, 1);
assert.equal(carrier.capacity_mod, 10);
assert.equal(carrier.capacity, 11);

// Level-up refills every class resource to its new maximum (town rest).
let cleric = mergeDocument(emptyDocument("Favor"), {
  class: "Cleric",
  wisdom: 17,
  wisdom_max: 17,
  favor: 1,
  xp: 11,
});
assert.equal(cleric.favor, 1);
const clericEven = applyLevelUp(
  cleric,
  { kind: "even", abilities: ["strength", "constitution"] },
  { rollDie: () => 4 },
);
assert.equal(clericEven.ok, true);
if (!clericEven.ok) throw new Error("cleric even failed");
assert.equal(clericEven.result.document.level, 2);
assert.equal(clericEven.result.document.WIS, 2);
assert.equal(clericEven.result.document.favor, 4);

let thiefLevel = mergeDocument(emptyDocument("Cunning"), {
  class: "Thief",
  intelligence: 14,
  intelligence_max: 14,
  cunning: 1,
  xp: 11,
});
const thiefEven = applyLevelUp(
  thiefLevel,
  { kind: "even", abilities: ["dexterity", "charisma"] },
  { rollDie: () => 3 },
);
assert.equal(thiefEven.ok, true);
if (!thiefEven.ok) throw new Error("thief even failed");
assert.equal(thiefEven.result.document.level, 2);
assert.equal(thiefEven.result.document.cunning, 3);

let fighterLevel = mergeDocument(emptyDocument("Mettle"), {
  class: "Fighter",
  mettle: 1,
  xp: 11,
});
const fighterEven = applyLevelUp(
  fighterLevel,
  { kind: "even", abilities: ["strength", "dexterity"] },
  { rollDie: () => 3 },
);
assert.equal(fighterEven.ok, true);
if (!fighterEven.ok) throw new Error("fighter even failed");
assert.equal(fighterEven.result.document.level, 2);
assert.equal(fighterEven.result.document.mettle, 3);

let mageLevel = mergeDocument(emptyDocument("Power"), {
  class: "Magic-User",
  intelligence: 16,
  intelligence_max: 16,
  power: 1,
  xp: 11,
});
const mageEven = applyLevelUp(
  mageLevel,
  { kind: "even", abilities: ["intelligence", "wisdom"] },
  { rollDie: () => 3 },
);
assert.equal(mageEven.ok, true);
if (!mageEven.ok) throw new Error("mage even failed");
assert.equal(mageEven.result.document.level, 2);
assert.equal(mageEven.result.document.power, 4);

// Odd level-up taking Veteran refills mettle to the Veteran maximum.
let vet = mergeDocument(emptyDocument("Vet"), {
  class: "Fighter",
  level: 2,
  xp: 20,
  mettle: 2,
});
const vetOdd = applyLevelUp(
  vet,
  { kind: "odd", moveId: "veteran" },
  { rollDie: () => 1 },
);
assert.equal(vetOdd.ok, true);
if (!vetOdd.ok) throw new Error("veteran failed");
assert.equal(vetOdd.result.document.level, 3);
assert.ok(vetOdd.result.document.advanced_moves.includes("veteran"));
assert.equal(vetOdd.result.document.mettle, 5);

// Judge free level-up (no XP) also refills; power lowered as a penalty returns.
let penalized = mergeDocument(emptyDocument("Penalized"), {
  class: "Magic-User",
  level: 3,
  intelligence: 13,
  intelligence_max: 13,
  power: 0,
  xp: 0,
});
const judgeMage = applyLevelUp(
  penalized,
  { kind: "even", abilities: ["intelligence", "wisdom"] },
  { rollDie: () => 2 },
  { bypassXp: true },
);
assert.equal(judgeMage.ok, true);
if (!judgeMage.ok) throw new Error("judge level-up failed");
assert.equal(judgeMage.result.document.level, 4);
assert.equal(judgeMage.result.document.power, 5);

console.log("leveling.selftest: ok");
