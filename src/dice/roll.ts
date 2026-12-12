import { randomInt } from "node:crypto";

/** Standard polyhedra used for tray shortcuts and shaped visuals. */
export const STANDARD_SIDES = new Set([4, 6, 8, 10, 12, 20, 100]);

const MAX_DICE = 20;
const MIN_SIDES = 2;
const MAX_SIDES = 1000;
const MAX_MOD_ABS = 9999;

export type DieSpec = { count: number; sides: number };

export type FormulaSpec = {
  dice: DieSpec[];
  modifier: number;
  canonical: string;
};

export type DieFace = { sides: number; value: number };

export type RollResult = {
  formula: string;
  results: number[];
  faces: DieFace[];
  modifier: number;
  total: number;
  dice: DieSpec[];
};

/**
 * Parse formulas like `1d20`, `2d6`, `3d7 + -1`, `2d6+1d4+2`.
 * Die pools are joined with `+`; trailing signed integers are modifiers.
 * Face size may be any integer 2–1000 (weird faces allowed). Max 20 dice.
 */
export function parseFormula(raw: string): FormulaSpec | null {
  if (typeof raw !== "string") return null;
  const compact = raw.trim().replace(/\s+/g, "");
  if (!compact || compact.length > 64) return null;

  const match =
    /^((?:\d{1,2}d\d{1,4})(?:\+\d{1,2}d\d{1,4})*)((?:[+-]-?\d{1,5})*)$/i.exec(
      compact,
    );
  if (!match) return null;

  const dicePart = match[1];
  const modPart = match[2] ?? "";

  const dice: DieSpec[] = [];
  for (const piece of dicePart.split("+")) {
    const dm = /^(\d{1,2})d(\d{1,4})$/i.exec(piece);
    if (!dm) return null;
    const count = Number(dm[1]);
    const sides = Number(dm[2]);
    if (!Number.isInteger(count) || count < 1 || count > MAX_DICE) return null;
    if (!Number.isInteger(sides) || sides < MIN_SIDES || sides > MAX_SIDES) {
      return null;
    }
    dice.push({ count, sides });
  }

  const totalDice = dice.reduce((n, d) => n + d.count, 0);
  if (totalDice < 1 || totalDice > MAX_DICE) return null;

  let modifier = 0;
  if (modPart) {
    const mods = modPart.match(/[+-]-?\d{1,5}/g);
    if (!mods || mods.join("") !== modPart) return null;
    for (const m of mods) {
      const sign = m[0] === "-" ? -1 : 1;
      const value = Number(m.slice(1));
      if (!Number.isInteger(value)) return null;
      modifier += sign * value;
    }
  }
  if (Math.abs(modifier) > MAX_MOD_ABS) return null;

  const diceCanon = dice.map((d) => `${d.count}d${d.sides}`).join("+");
  const modCanon =
    modifier === 0
      ? ""
      : modifier > 0
        ? `+${modifier}`
        : `${modifier}`;
  return {
    dice,
    modifier,
    canonical: `${diceCanon}${modCanon}`,
  };
}

export function rollDice(spec: FormulaSpec): RollResult {
  const faces: DieFace[] = [];
  for (const die of spec.dice) {
    if (!Number.isInteger(die.count) || die.count < 1 || die.count > MAX_DICE) {
      throw new Error("Die count must be 1–20");
    }
    if (
      !Number.isInteger(die.sides) ||
      die.sides < MIN_SIDES ||
      die.sides > MAX_SIDES
    ) {
      throw new Error(`Unsupported die: d${die.sides}`);
    }
    for (let i = 0; i < die.count; i += 1) {
      faces.push({
        sides: die.sides,
        value: randomInt(1, die.sides + 1),
      });
    }
  }
  if (faces.length > MAX_DICE) {
    throw new Error("Too many dice");
  }

  const results = faces.map((f) => f.value);
  const sum = results.reduce((a, b) => a + b, 0) + spec.modifier;
  return {
    formula: spec.canonical,
    results,
    faces,
    modifier: spec.modifier,
    total: sum,
    dice: spec.dice,
  };
}

/** @deprecated Prefer STANDARD_SIDES; kept for older call sites. */
export const ALLOWED_SIDES = STANDARD_SIDES;
