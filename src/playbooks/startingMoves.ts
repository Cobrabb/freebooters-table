/**
 * Starting (default) class Moves from FotF 2e playbooks — “You start with all of these.”
 * Text is faithful to the playbook PDFs (not the older Roll20 HTML).
 */

import type { PlaybookClass } from "./advancedMoves.js";
import { normalizePlaybookClass } from "./advancedMoves.js";
import { chargenTables } from "../chargen/tables.js";
import {
  MAX_EXPERTISE,
  MAX_FAVORED_WEAPONS,
} from "../characters/document.js";

/** Starting moves that can be taken again on odd level-ups with a fresh choice. */
export const CHOICE_BACKED_MOVE_IDS = [
  "favor_weapon",
  "tricks_of_the_trade",
] as const;

export type ChoiceBackedMoveId = (typeof CHOICE_BACKED_MOVE_IDS)[number];

export function isChoiceBackedMoveId(id: string): id is ChoiceBackedMoveId {
  return (CHOICE_BACKED_MOVE_IDS as readonly string[]).includes(id);
}

export function getStartingMove(id: string): StartingMove | undefined {
  return ALL_STARTING_MOVES.find((m) => m.id === id);
}

/** Catalog options still available for a choice-backed retake. */
export function choiceOptionsForMove(
  moveId: ChoiceBackedMoveId,
  taken: string[],
): string[] {
  const have = new Set(taken.map((t) => t.toLowerCase()));
  if (moveId === "favor_weapon") {
    return chargenTables.fighterWeapons.filter((w) => !have.has(w.toLowerCase()));
  }
  return chargenTables.thiefExpertise.filter((e) => !have.has(e.toLowerCase()));
}

export function canRetakeChoiceBackedMove(
  moveId: ChoiceBackedMoveId,
  className: string,
  taken: string[],
): boolean {
  const move = getStartingMove(moveId);
  if (!move) return false;
  const cls = normalizePlaybookClass(className);
  if (!cls || move.class !== cls) return false;
  const max =
    moveId === "favor_weapon" ? MAX_FAVORED_WEAPONS : MAX_EXPERTISE;
  if (taken.length >= max) return false;
  return choiceOptionsForMove(moveId, taken).length > 0;
}

export type StartingMove = {
  id: string;
  name: string;
  class: PlaybookClass;
  text: string;
};

export type HeritageMove = {
  id: string;
  heritage: string;
  name: string;
  text: string;
};

function move(
  id: string,
  name: string,
  cls: PlaybookClass,
  text: string,
): StartingMove {
  return { id, name, class: cls, text };
}

/** Fighter starting Moves — FotF2e_playbook_fighter.pdf */
export const FIGHTER_STARTING_MOVES: StartingMove[] = [
  move(
    "favor_weapon",
    "Favor Weapon",
    "Fighter",
    "You’ve spent years training with a particular instrument of the warrior’s art, until it has become an extension of your being. Each time you take this move, choose 1 specific type of weapon (longsword, spear, great axe, throwing knife, longbow, etc.) with which you are intimately familiar, and write it below. These are your favored weapons.\n\nMettle represents the focus and discipline required to face down your foes in mortal combat. Your maximum mettle is equal to your current level +1. When you take a moment to catch your breath and focus your thoughts, reset your mettle to its maximum.\n\nWhen you make any move with a favored weapon, before you roll you may spend 1 mettle to take +1 to that roll.",
  ),
  move(
    "revel_in_battle",
    "Revel in Battle",
    "Fighter",
    "When you Fight or Shoot or Throw and roll a 10+, you may spend mettle to add 1 or more of the following effects to the move result, at a cost of 1 mettle per effect:\n• Strike hard: increase damage dealt by +STR in this instance\n• Strike true: ignore +DEX worth of your target’s armor in this instance\n• Gain momentum: take +1 forward against your next target\n• Coordinate: grant an ally of your choosing +1 forward against your target\n• Handicap: inflict a condition—stunned, hindered, etc.—of your choice on your foe (subject to Judge approval), with a Duration of +INT (minimum 1)\n\nWhen you Fight or Shoot or Throw and roll a 12+, you regain 1 mettle in addition to all other effects.",
  ),
  move(
    "bend_bars_lift_gates",
    "Bend Bars, Lift Gates",
    "Fighter",
    "When you use pure strength to destroy or remove an inanimate obstacle, burn 1 Strength and roll +STR: on a 10+, choose 3 from the list below; on a 7-9, choose 2; on a 6-, mark XP and choose 1.\n• It doesn’t take a long time\n• Nothing of value is damaged in the process\n• You don’t attract unwanted attention\n• You can fix the thing again without much effort",
  ),
  move(
    "no_guts_no_glory",
    "No Guts, No Glory",
    "Fighter",
    "When you charge into battle against overwhelming odds, burn 1 Wisdom and roll +WIS: on a 10+, choose 3 from the list below; on a 7-9, choose 2; on a 6-, mark XP and choose 1.\n• You have +1 Armor until you’re incapacitated\n• The opposition is interested only in you until you’re incapacitated, or until a greater threat presents itself (whichever comes first)\n• You take +1 ongoing until you suffer damage\n• All allies witness to your courage/foolhardiness take +1 forward",
  ),
];

/** Thief starting Moves — FotF2e_playbook_thief.pdf */
export const THIEF_STARTING_MOVES: StartingMove[] = [
  move(
    "tricks_of_the_trade",
    "Tricks of the Trade",
    "Thief",
    "You walk the byways between right and wrong, a shadowy realm where unorthodox methods of acqusition and elusion are what get the job done. Each time you take this move, choose 1 area of expertise:\nStealth · Locks · Poison · Disguise · Acrobatics · Traps · Treasure · Negotiation\n\nCunning represents how clever and prepared you are at any given moment. Your maximum cunning is equal to your current level, +INT (minimum of 1).\n\nWhen you take the time to brood in silence and plot your next move, reset your cunning to its current maximum.\n\nWhen you make any move that falls within an area of your expertise, after you roll you may increase the result by 1 for each point of cunning you choose to spend.",
  ),
  move(
    "hide_in_shadows",
    "Hide in Shadows",
    "Thief",
    "When you are out of sight and remain quiet and still, you may spend 1 cunning to go unnoticed until you act or until someone is right on top of you (whichever comes first).",
  ),
  move(
    "move_silently",
    "Move Silently",
    "Thief",
    "When you sneak from one place to another, name a destination within sight and roll +DEX: on a 10+, you get there and take +1 forward against whomever failed to notice you; on a 7-9, choose 1 from the list below.\n• They notice you before you get there, but you have the upper hand and take +1 forward\n• You have to stop when you’re only part way there, or else they’ll notice you\n• They notice you as soon as you reach your goal, and you take -1 forward",
  ),
  move(
    "pick_locks_or_disarm_traps",
    "Pick Locks or Disarm Traps",
    "Thief",
    "When you attempt to neutralize or circumvent a mechanical device with the proper tools, roll +DEX: on a 10+, you do it, as well as could be expected; on a 7-9, you do it, but the Judge chooses 1 from the list below.\n• Your tampering attracts unwanted attention\n• It’ll work, but there’s a hitch (ask the Judge what)\n• You expend resources of the Judge’s choice (tools, ability points, etc.)",
  ),
  move(
    "purloin",
    "Purloin",
    "Thief",
    "When you surreptitiously swipe something out from under someone’s nose, roll +DEX: on a 10+, it’s yours, and they won’t notice until they look for it; on a 7-9, it’s yours, but they notice it’s gone right away.",
  ),
  move(
    "backstab",
    "Backstab",
    "Thief",
    "When you use a hand weapon to attack a surprised or defenseless target, you can choose to simply deal your damage or roll +DEX: on a 10+, you deal your damage and choose 2 from the list below; on a 7-9, you deal your damage and choose 1.\n• You slip back out of reach after striking\n• You deal your damage twice\n• You create an advantage—describe it, and the next person to exploit it takes +1 forward",
  ),
];

/** Cleric starting Moves — FotF2e_playbook_cleric.pdf */
export const CLERIC_STARTING_MOVES: StartingMove[] = [
  move(
    "disciple",
    "Disciple",
    "Cleric",
    "You are a vessel of divine will, charged with promoting and defending your faith. Your deity has the same alignment as you, and 2 linked domains—those parts of existence over which they hold sway (darkness & war, love & the moon, etc.). Name your deity and write down their domains. Then, write 1 tenet by which the faithful strive to abide (“Always help those in need,” “Destroy enemies of the faith,” etc.).\n\nFavor represents your current standing in the eyes of your deity. The maximum favor you may hold at any time is equal to your current level +WIS (minimum of 1). You start play with maximum favor.\n\nWhen you make any move roll that falls within the domain of your deity, you may spend favor before you roll the dice to increase the result by +1 for each point of favor spent.",
  ),
  move(
    "pray",
    "Pray",
    "Cleric",
    "When you take the necessary time to commune with your deity, say what that looks like and roll +WIS, taking +1 if you bear your holy symbol, and +1 if you occupy a place dedicated to your faith: on a 10+, your prayers are heard—restore your favor to maximum; on a 7-9, gain 1 favor. You may only Pray once per day.",
  ),
  move(
    "convert",
    "Convert",
    "Cleric",
    "When you convince a nonbeliever to join your faith, gain 1 XP or 2 favor (your choice).",
  ),
  move(
    "lay_on_hands",
    "Lay on Hands",
    "Cleric",
    "When you call upon the power of your deity to heal a living thing with which you are in skin-to-skin contact, roll +WIS: on a 10+, they heal points equal to double your current favor; on a 7-9, you may burn 1 Constitution to heal points equal to your current favor. Points healed must be ability or hit points, your choice. You may not Lay Hands on a creature of opposite Alignment (Good opposes Evil; Lawful opposes Chaotic).",
  ),
  move(
    "invoke",
    "Invoke",
    "Cleric",
    "When you call upon your deity to manifest their power in a particular way, say what you want to have happen and how it falls within at least one of your deity’s domains. The Judge will assign your request hubris from 0 (rote) to 6 (miraculous). Then, roll -hubris, +1 if you bear your holy symbol: on a 10+, your request is granted with duration 3, and may be made permanent if you perma-burn 1 ability point per point of hubris; on a 7-9, your request is granted with duration 1, but your deity demands proof of devotion—the Judge chooses 1 from the list below.\n• Sacrifice: take -1 ongoing to Pray until you destroy or tithe something of the Judge’s choosing (silver, blood, something of symbolic significance to your faith, etc.)\n• Exemplify: take -1 ongoing to Invoke until you satisfy your tenet\n• Atone: take -1 ongoing to Invoke until you gain at least 1 favor\n• Evangelize: take -1 ongoing to Invoke until you Convert a nonbeliever\n• Endure: burn 1d4 points of an ability of the Judge’s choice\n• Redeem: you may not Invoke again until you complete a trial of the Judge’s choosing\n• Suffer: perma-burn 1 point of an ability of the Judge’s choice",
  ),
];

/** Magic-User starting Moves — FotF2e_playbook_magic-user.pdf */
export const MAGIC_USER_STARTING_MOVES: StartingMove[] = [
  move(
    "spellcaster",
    "Spellcaster",
    "Magic-User",
    "You are a student of the sorcerous arts. You start with 2 spells, memorized and inscribed in your spellbook. Roll them up on the Spell Name table.\n\nPower represents your ability to manipulate arcane energy. Your power is equal to your current level +INT (minimum of 1). Each time you Cast a Spell, you start with full power and must decide how to distribute that power among the four aspects of the spell (Effect, Range, Area of effect, Duration).\n\nThe effect column includes both a descriptive tag and suggested numerical modifier or number of dice (i.e., a moderate effect costs 2 power and might be used to create a +2 to a move roll, +2 armor, or 2d6 worth of damage). But spell effects are not limited to numbers! Use your imagination and work with the Judge to determine a spell’s effect level.",
  ),
  move(
    "study_spellbook",
    "Study Spellbook",
    "Magic-User",
    "When you spend a few hours studying your spellbook, you forget all memorized spells and memorize a number of spells equal to your level +1. Make a note of which those are.",
  ),
  move(
    "inscribe",
    "Inscribe",
    "Magic-User",
    "When you spend 1 week of downtime copying a new spell from another source, add it to your own spellbook.",
  ),
  move(
    "cast_a_spell",
    "Cast a Spell",
    "Magic-User",
    "When you cast a memorized spell, say what effect you want to create within the scope of the spell’s name, spend power to define it, and roll +INT, +1 per point of unspent power: on a 10+, it does what you want; on a 9-, you suffer an arcane accident according to your roll:\n• 9 Disturbance! The spell works as intended, but your casting draws unwanted attention.\n• 8 Vacuity! The spell works as intended, but you forget it and may not cast it again until you re-memorize it.\n• 7 Perplexity! The spell works as intended, but you burn 1d4 Intelligence.\n• 6 Misfire! Mark XP. The spell works, but affects a target other than the intended target.\n• 5 Disruption! Mark XP. The spell fails and you forget it, but arcane forces temporarily warp reality for the worse, in proportion to the spell’s intended effect.\n• 4 Disaster! Mark XP. The spell fails and you forget it, but someone or something nearby (which might be you or an ally) suffers a permanent affliction or alteration of the Judge’s choosing, in proportion to the spell’s intended effect.\n• 3- Incursion! Mark XP. The spell fails, you forget it, and some annoying, troublesome, or dangerous arcane force is released into this world. Left unchecked, it will worsen.\n\nAll questions raised by the results of your roll are answered by the Judge.\n\nWhen you successfully cast a spell of duration greater than your INT, you suffer -1 ongoing to all rolls until you choose to end the spell, are forced to do so, or its duration runs out.",
  ),
];

export const ALL_STARTING_MOVES: StartingMove[] = [
  ...FIGHTER_STARTING_MOVES,
  ...THIEF_STARTING_MOVES,
  ...CLERIC_STARTING_MOVES,
  ...MAGIC_USER_STARTING_MOVES,
];

const HERITAGE_KEYS = ["human", "halfling", "dwarf", "elf"] as const;

export function startingMovesForClass(className: string): StartingMove[] {
  const key = normalizePlaybookClass(className);
  if (!key) return [];
  return ALL_STARTING_MOVES.filter((m) => m.class === key);
}

/** Parse "elf — When you…" / "Elf" / free-text into a heritage key when known. */
export function parseHeritageKey(heritageField: string): string | null {
  const raw = String(heritageField || "").trim().toLowerCase();
  if (!raw) return null;
  const head = raw.split(/[—–\-]/)[0]?.trim() ?? raw;
  for (const key of HERITAGE_KEYS) {
    if (head === key || head.startsWith(`${key} `) || head.startsWith(`${key},`)) {
      return key;
    }
  }
  return null;
}

export function heritageMoveFor(heritageField: string): HeritageMove | null {
  const key = parseHeritageKey(heritageField);
  if (!key) return null;
  const fromTable = chargenTables.heritageMoves[key];
  const dashSplit = String(heritageField || "").split(/[—–]/);
  const fromDoc =
    dashSplit.length > 1 ? dashSplit.slice(1).join("—").trim() : "";
  const text = fromDoc || fromTable || "";
  if (!text) return null;
  const label = key.charAt(0).toUpperCase() + key.slice(1);
  return {
    id: `heritage_${key}`,
    heritage: key,
    name: `${label} heritage`,
    text,
  };
}

export function sheetAbilitiesFor(
  className: string,
  heritageField: string,
): {
  class: PlaybookClass | null;
  starting: StartingMove[];
  heritage: HeritageMove | null;
} {
  return {
    class: normalizePlaybookClass(className),
    starting: startingMovesForClass(className),
    heritage: heritageMoveFor(heritageField),
  };
}
