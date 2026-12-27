import {
  abilityMod,
  applyCarryCapacity,
  clampClassResourcesAfterMaxChange,
  classResourceMaxes,
  MAX_EXPERTISE,
  MAX_FAVORED_WEAPONS,
} from "../characters/document.js";
import type { CharacterDocument } from "../characters/document.js";
import {
  advancedMovesForClass,
  getAdvancedMove,
  hitDieForClass,
  normalizePlaybookClass,
  type AbilityScoreKey,
  type AdvancedMove,
  type MarkableAbility,
} from "./advancedMoves.js";
import {
  canRetakeChoiceBackedMove,
  CHOICE_BACKED_MOVE_IDS,
  choiceOptionsForMove,
  getStartingMove,
  isChoiceBackedMoveId,
  type ChoiceBackedMoveId,
} from "./startingMoves.js";

export type { MarkableAbility, AbilityScoreKey };

export const MARKABLE_ABILITIES: MarkableAbility[] = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
];

export const ABILITY_SCORE_KEYS: AbilityScoreKey[] = [
  ...MARKABLE_ABILITIES,
  "luck",
];

/** Circles under each ability before the max rises (playbook / Roll20 sheet). */
export const ABILITY_MARK_CAPACITY = 5;

/** XP needed to exceed before Level Up is legal: 5 + (5 × current level). */
export function xpThreshold(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return 5 + 5 * lv;
}

export function canLevelUp(doc: CharacterDocument): boolean {
  return doc.xp > xpThreshold(doc.level) && doc.level < 20;
}

export function levelUpKind(
  newLevel: number,
): "even" | "odd" {
  return newLevel % 2 === 0 ? "even" : "odd";
}

function scoreKeyMax(key: AbilityScoreKey): keyof CharacterDocument {
  return `${key}_max` as keyof CharacterDocument;
}

export function getAbilityMax(
  doc: CharacterDocument,
  key: AbilityScoreKey,
): number {
  const maxKey = scoreKeyMax(key);
  const raw = doc[maxKey];
  const max = typeof raw === "number" ? raw : Number(raw);
  if (Number.isFinite(max)) return Math.max(3, Math.min(18, Math.floor(max)));
  return Math.max(3, Math.min(18, Math.floor(doc[key])));
}

export function getAbilityMarks(
  doc: CharacterDocument,
  key: AbilityScoreKey,
): number {
  const marks = doc.ability_marks?.[key];
  return Math.max(0, Math.min(ABILITY_MARK_CAPACITY, Math.floor(Number(marks) || 0)));
}

export type AbilityMarkCountOptions = {
  /**
   * When true (default), filling the 5th mark raises the ability and clears
   * the track. Judge sheet edits pass false so the count is stored as-is.
   */
  raiseOnFill?: boolean;
};

/** Permanent or temporary ability already at the 18 cap — marks cannot advance. */
export function abilityMarksAtCap(
  doc: CharacterDocument,
  key: AbilityScoreKey,
): boolean {
  const current = Math.floor(Number(doc[key]) || 0);
  return getAbilityMax(doc, key) >= 18 || current >= 18;
}

/**
 * Set mark circles under an ability (0–5). Players may mark anytime
 * (level-up, move results, downtime, etc.). Filling the 5th mark clears
 * the track and raises permanent and temporary by 1, unless `raiseOnFill`
 * is false (judge edit). At 18 the track is left unchanged.
 */
export function setAbilityMarkCount(
  doc: CharacterDocument,
  key: AbilityScoreKey,
  count: number,
  opts: AbilityMarkCountOptions = {},
): CharacterDocument {
  const next = structuredClone(doc);
  ensureAbilityMaxes(next);
  if (!next.ability_marks) next.ability_marks = emptyMarks();
  recomputeMods(next);
  const prevMax = classResourceMaxes(next);
  if (!ABILITY_SCORE_KEYS.includes(key)) return recomputeMods(next, prevMax);
  if (abilityMarksAtCap(next, key)) return recomputeMods(next, prevMax);

  const raiseOnFill = opts.raiseOnFill !== false;
  const target = Math.max(
    0,
    Math.min(ABILITY_MARK_CAPACITY, Math.floor(Number(count) || 0)),
  );
  if (raiseOnFill && target >= ABILITY_MARK_CAPACITY) {
    const maxKey = scoreKeyMax(key);
    const oldMax = getAbilityMax(next, key);
    const newMax = Math.min(18, oldMax + 1);
    (next as Record<string, unknown>)[maxKey] = newMax;
    next.ability_marks[key] = 0;
    // Filling the track raises permanent and temporary by 1.
    next[key] = Math.min(18, Math.floor(Number(next[key]) || 0) + 1);
  } else {
    next.ability_marks[key] = target;
  }
  return recomputeMods(next, prevMax);
}

/** Mark one circle under an ability; on the 5th mark, raise max by 1 and clear marks. */
export function markAbility(
  doc: CharacterDocument,
  key: AbilityScoreKey,
): CharacterDocument {
  return setAbilityMarkCount(doc, key, getAbilityMarks(doc, key) + 1);
}

function emptyMarks(): CharacterDocument["ability_marks"] {
  return {
    strength: 0,
    constitution: 0,
    dexterity: 0,
    intelligence: 0,
    wisdom: 0,
    charisma: 0,
    luck: 0,
  };
}

export function ensureAbilityMaxes(doc: CharacterDocument): void {
  if (!doc.ability_marks) doc.ability_marks = emptyMarks();
  for (const key of ABILITY_SCORE_KEYS) {
    const maxKey = scoreKeyMax(key);
    const existing = doc[maxKey];
    if (typeof existing !== "number" || !Number.isFinite(existing)) {
      (doc as Record<string, unknown>)[maxKey] = Math.max(
        3,
        Math.min(18, Math.floor(doc[key])),
      );
    }
    const max = getAbilityMax(doc, key);
    (doc as Record<string, unknown>)[maxKey] = max;
    doc[key] = Math.max(3, Math.min(max, Math.floor(doc[key])));
    doc.ability_marks[key] = getAbilityMarks(doc, key);
  }
}

function recomputeMods(
  doc: CharacterDocument,
  prevMax?: ReturnType<typeof classResourceMaxes>,
): CharacterDocument {
  doc.STR = abilityMod(doc.strength);
  doc.CON = abilityMod(doc.constitution);
  doc.DEX = abilityMod(doc.dexterity);
  doc.INT = abilityMod(doc.intelligence);
  doc.WIS = abilityMod(doc.wisdom);
  doc.CHA = abilityMod(doc.charisma);
  doc.LUC = abilityMod(doc.luck);
  applyCarryCapacity(doc);
  if (prevMax) clampClassResourcesAfterMaxChange(doc, prevMax);
  return doc;
}

function refillClassResources(doc: CharacterDocument): void {
  const max = classResourceMaxes(doc);
  doc.favor = max.favor;
  doc.cunning = max.cunning;
  doc.mettle = max.mettle;
  doc.power = max.power;
}

/** Heal burned Luck toward max (Lucky Dog: 1d6 instead of 1). */
export function regainBurnedLuck(
  doc: CharacterDocument,
  amount: number,
): { doc: CharacterDocument; healed: number } {
  const next = structuredClone(doc);
  ensureAbilityMaxes(next);
  const max = getAbilityMax(next, "luck");
  const before = next.luck;
  next.luck = Math.min(max, next.luck + Math.max(0, Math.floor(amount)));
  return { doc: recomputeMods(next), healed: next.luck - before };
}

export function alignmentAllows(
  alignment: string,
  allowed: string[] | undefined,
): boolean {
  if (!allowed || allowed.length === 0) return true;
  const a = alignment.toLowerCase();
  return allowed.some((opt) => a.includes(opt.toLowerCase()));
}

function takenChoicesFor(
  doc: CharacterDocument,
  moveId: ChoiceBackedMoveId,
): string[] {
  if (moveId === "favor_weapon") {
    return Array.isArray(doc.favored_weapons) ? [...doc.favored_weapons] : [];
  }
  return Array.isArray(doc.expertise) ? [...doc.expertise] : [];
}

function choiceBackedEligible(
  doc: CharacterDocument,
  moveId: ChoiceBackedMoveId,
): { ok: true } | { ok: false; error: string } {
  const starting = getStartingMove(moveId);
  if (!starting) return { ok: false, error: "unknown_move" };
  if (normalizePlaybookClass(doc.class) !== starting.class) {
    return { ok: false, error: "move_not_in_playbook" };
  }
  const taken = takenChoicesFor(doc, moveId);
  if (!canRetakeChoiceBackedMove(moveId, doc.class, taken)) {
    return { ok: false, error: "move_already_taken" };
  }
  return { ok: true };
}

export function moveEligible(
  doc: CharacterDocument,
  moveId: string,
  atLevel: number,
): { ok: true } | { ok: false; error: string } {
  if (isChoiceBackedMoveId(moveId)) {
    return choiceBackedEligible(doc, moveId);
  }

  const move = getAdvancedMove(moveId);
  if (!move) return { ok: false, error: "unknown_move" };
  const cls = advancedMovesForClass(doc.class);
  if (!cls.some((m) => m.id === moveId)) {
    return { ok: false, error: "move_not_in_playbook" };
  }
  if ((doc.advanced_moves || []).includes(moveId)) {
    return { ok: false, error: "move_already_taken" };
  }
  const pre = move.prerequisite;
  if (!pre) return { ok: true };
  if (pre.minLevel && atLevel < pre.minLevel) {
    return { ok: false, error: "level_too_low" };
  }
  if (pre.minMod) {
    for (const [abil, need] of Object.entries(pre.minMod) as Array<
      [AbilityScoreKey, number]
    >) {
      if (abilityMod(doc[abil]) < need) {
        return { ok: false, error: "mod_too_low" };
      }
    }
  }
  if (!alignmentAllows(doc.alignment, pre.alignments)) {
    return { ok: false, error: "alignment_mismatch" };
  }
  return { ok: true };
}

export type LevelUpChoices =
  | {
      kind: "even";
      abilities: [MarkableAbility, MarkableAbility];
    }
  | {
      kind: "odd";
      moveId: string;
      /** Required for Favor Weapon / Tricks of the Trade retakes. */
      choice?: string;
    };

export type LevelUpResult = {
  document: CharacterDocument;
  summary: {
    fromLevel: number;
    toLevel: number;
    kind: "even" | "odd";
    xpSpent: number;
    luckHealed: number;
    hpGained?: number;
    hitDieRoll?: number;
    markedAbilities?: MarkableAbility[];
    moveId?: string;
    choice?: string;
  };
};

export type LevelUpOptions = {
  /** Judge/testing: allow level-up even when XP ≤ threshold. */
  bypassXp?: boolean;
};

export type LevelUpError =
  | "xp_insufficient"
  | "max_level"
  | "bad_choices"
  | "abilities_must_differ"
  | "luck_not_allowed"
  | "unknown_ability"
  | "unknown_move"
  | "move_not_in_playbook"
  | "move_already_taken"
  | "level_too_low"
  | "mod_too_low"
  | "alignment_mismatch";

function validateOddChoice(
  doc: CharacterDocument,
  moveId: string,
  choice: string | undefined,
): { ok: true; choice?: string } | { ok: false; error: LevelUpError } {
  if (!isChoiceBackedMoveId(moveId)) {
    return { ok: true };
  }
  const taken = takenChoicesFor(doc, moveId);
  const options = choiceOptionsForMove(moveId, taken);
  const picked = String(choice || "").trim();
  if (!picked || !options.includes(picked)) {
    return { ok: false, error: "bad_choices" };
  }
  return { ok: true, choice: picked };
}

/**
 * Apply Level Up when XP > 5+(5×level) and the player has time to reflect.
 * Judge sessions may pass `{ bypassXp: true }` to skip the XP gate (testing).
 * On success, spend the current-level threshold XP and keep any remainder.
 * 1) spend XP cost (threshold for current level)
 * 2) level +1
 * 3) regain burned Luck (1, or 1d6 with Lucky Dog)
 * 4) even: mark 2 different abilities (not Luck); max HP += HD + CON (min 1)
 * 5) odd: choose a new Advanced Move (or retake Favor Weapon / Tricks)
 * 6) refill class resources (Favor, Cunning, mettle, power) to their new
 *    maxima — Level Up only happens in the safety of town
 */
export function applyLevelUp(
  doc: CharacterDocument,
  choices: LevelUpChoices,
  rng: { rollDie: (sides: number) => number },
  opts: LevelUpOptions = {},
): { ok: true; result: LevelUpResult } | { ok: false; error: LevelUpError } {
  if (doc.level >= 20) return { ok: false, error: "max_level" };
  if (!opts.bypassXp && !canLevelUp(doc)) {
    return { ok: false, error: "xp_insufficient" };
  }

  const fromLevel = doc.level;
  const toLevel = fromLevel + 1;
  const kind = levelUpKind(toLevel);
  if (choices.kind !== kind) return { ok: false, error: "bad_choices" };

  let next = structuredClone(doc);
  ensureAbilityMaxes(next);
  if (!Array.isArray(next.advanced_moves)) next.advanced_moves = [];
  if (!Array.isArray(next.favored_weapons)) next.favored_weapons = [];
  if (!Array.isArray(next.expertise)) next.expertise = [];
  recomputeMods(next);

  const xpSpent = xpThreshold(fromLevel);
  next.xp = Math.max(0, Math.floor(Number(next.xp) || 0) - xpSpent);
  next.level = toLevel;

  const luckyDog = next.advanced_moves.includes("lucky_dog");
  const luckAmount = luckyDog ? rng.rollDie(6) : 1;
  const luckResult = regainBurnedLuck(next, luckAmount);
  next = luckResult.doc;
  const luckHealed = luckResult.healed;

  const summary: LevelUpResult["summary"] = {
    fromLevel,
    toLevel,
    kind,
    xpSpent,
    luckHealed,
  };

  if (kind === "even") {
    if (choices.kind !== "even") return { ok: false, error: "bad_choices" };
    const [a, b] = choices.abilities;
    if (a === b) return { ok: false, error: "abilities_must_differ" };
    if (!MARKABLE_ABILITIES.includes(a) || !MARKABLE_ABILITIES.includes(b)) {
      return { ok: false, error: "unknown_ability" };
    }
    next = markAbility(next, a);
    next = markAbility(next, b);
    summary.markedAbilities = [a, b];

    const sides = hitDieForClass(next.class);
    const hitDieRoll = rng.rollDie(sides);
    const conMod = abilityMod(next.constitution);
    const hpGained = Math.max(1, hitDieRoll + conMod);
    next.hp_max = Math.max(0, next.hp_max + hpGained);
    next.hp = Math.max(0, Math.floor(Number(next.hp) || 0) + hpGained);
    summary.hitDieRoll = hitDieRoll;
    summary.hpGained = hpGained;
  } else {
    if (choices.kind !== "odd") return { ok: false, error: "bad_choices" };
    const eligible = moveEligible(next, choices.moveId, toLevel);
    if (!eligible.ok) {
      return { ok: false, error: eligible.error as LevelUpError };
    }
    const choiceCheck = validateOddChoice(
      next,
      choices.moveId,
      choices.choice,
    );
    if (!choiceCheck.ok) return choiceCheck;

    if (isChoiceBackedMoveId(choices.moveId) && choiceCheck.choice) {
      if (choices.moveId === "favor_weapon") {
        next.favored_weapons = [
          ...next.favored_weapons,
          choiceCheck.choice,
        ].slice(0, MAX_FAVORED_WEAPONS);
      } else {
        next.expertise = [...next.expertise, choiceCheck.choice].slice(
          0,
          MAX_EXPERTISE,
        );
      }
      summary.choice = choiceCheck.choice;
    } else {
      next.advanced_moves = [...next.advanced_moves, choices.moveId];
    }
    summary.moveId = choices.moveId;
  }

  next = recomputeMods(next);
  refillClassResources(next);
  return { ok: true, result: { document: next, summary } };
}

export type LevelUpMoveOption = (AdvancedMove | {
  id: string;
  name: string;
  class: NonNullable<ReturnType<typeof normalizePlaybookClass>>;
  text: string;
  prerequisite?: undefined;
}) & {
  eligible: boolean;
  reason?: string;
  /** Present for Favor Weapon / Tricks of the Trade. */
  choiceBacked?: boolean;
  choices?: string[];
};

export function availableAdvancedMoves(
  doc: CharacterDocument,
  atLevel = doc.level,
): LevelUpMoveOption[] {
  const taken = new Set(doc.advanced_moves || []);
  const advanced: LevelUpMoveOption[] = advancedMovesForClass(doc.class).map(
    (m) => {
      if (taken.has(m.id)) {
        return { ...m, eligible: false, reason: "already_taken" };
      }
      const check = moveEligible(
        { ...doc, advanced_moves: doc.advanced_moves || [] },
        m.id,
        atLevel,
      );
      if (!check.ok) {
        return { ...m, eligible: false, reason: check.error };
      }
      return { ...m, eligible: true };
    },
  );

  const repeatables: LevelUpMoveOption[] = [];
  for (const id of CHOICE_BACKED_MOVE_IDS) {
    const starting = getStartingMove(id);
    if (!starting) continue;
    if (normalizePlaybookClass(doc.class) !== starting.class) continue;
    const check = moveEligible(doc, id, atLevel);
    const takenChoices = takenChoicesFor(doc, id);
    const options = choiceOptionsForMove(id, takenChoices);
    repeatables.push({
      id: starting.id,
      name: starting.name,
      class: starting.class,
      text: starting.text,
      choiceBacked: true,
      choices: options,
      eligible: check.ok,
      reason: check.ok ? undefined : check.error,
    });
  }

  return [...repeatables, ...advanced];
}
