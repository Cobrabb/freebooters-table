import assert from "node:assert/strict";
import {
  canRetakeChoiceBackedMove,
  choiceOptionsForMove,
  CLERIC_STARTING_MOVES,
  FIGHTER_STARTING_MOVES,
  heritageMoveFor,
  isChoiceBackedMoveId,
  MAGIC_USER_STARTING_MOVES,
  parseHeritageKey,
  sheetAbilitiesFor,
  startingMovesForClass,
  THIEF_STARTING_MOVES,
} from "./startingMoves.js";
import { getAdvancedMove } from "./advancedMoves.js";

assert.equal(FIGHTER_STARTING_MOVES.length, 4);
assert.equal(THIEF_STARTING_MOVES.length, 6);
assert.equal(CLERIC_STARTING_MOVES.length, 5);
assert.equal(MAGIC_USER_STARTING_MOVES.length, 4);

assert.ok(startingMovesForClass("Fighter").some((m) => m.id === "favor_weapon"));
assert.ok(
  startingMovesForClass("Magic User").some((m) => m.id === "cast_a_spell"),
);
assert.ok(startingMovesForClass("thief").some((m) => m.id === "backstab"));
assert.equal(startingMovesForClass("bard").length, 0);

assert.equal(parseHeritageKey("elf — When you move…"), "elf");
assert.equal(parseHeritageKey("Halfling"), "halfling");
assert.equal(parseHeritageKey("dwarf"), "dwarf");
assert.equal(parseHeritageKey("custom folk"), null);

const elf = heritageMoveFor("elf — When you move, you have perfect balance.");
assert.ok(elf);
assert.equal(elf?.id, "heritage_elf");
assert.match(elf?.text || "", /perfect balance/);

const human = heritageMoveFor("human");
assert.ok(human);
assert.match(human?.text || "", /Wrap Up/);

const sheet = sheetAbilitiesFor("Cleric", "dwarf");
assert.equal(sheet.class, "Cleric");
assert.equal(sheet.starting.length, 5);
assert.equal(sheet.heritage?.heritage, "dwarf");
assert.ok(sheet.starting.some((m) => m.id === "lay_on_hands"));

// Gained advanced lookup still works for sheet filtering
assert.ok(getAdvancedMove("deflect_blows"));
assert.equal(getAdvancedMove("favor_weapon"), undefined); // starting ≠ advanced

assert.equal(isChoiceBackedMoveId("favor_weapon"), true);
assert.equal(isChoiceBackedMoveId("tricks_of_the_trade"), true);
assert.equal(isChoiceBackedMoveId("deflect_blows"), false);
assert.ok(canRetakeChoiceBackedMove("favor_weapon", "Fighter", ["sword"]));
assert.equal(
  canRetakeChoiceBackedMove("favor_weapon", "Thief", []),
  false,
);
assert.ok(
  choiceOptionsForMove("tricks_of_the_trade", ["Stealth"]).includes("Locks"),
);
assert.ok(
  !choiceOptionsForMove("tricks_of_the_trade", ["Stealth"]).includes("Stealth"),
);

console.log("startingMoves.selftest: ok");
