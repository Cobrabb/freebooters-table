import { randomInt } from "node:crypto";

export const ALLOWED_SIDES = new Set([4, 6, 8, 10, 12, 20, 100]);

export type DieSpec = { count: number; sides: number };

export type RollResult = {
  formula: string;
  results: number[];
  total: number;
  dice: DieSpec[];
};

const FORMULA_RE = /^\s*(\d{1,2})d(4|6|8|10|12|20|100)\s*$/i;

/** Parse formulas like `1d20`, `2d6`, `3d100`. Max 20 dice per request. */
export function parseFormula(formula: string): DieSpec | null {
  const m = FORMULA_RE.exec(formula);
  if (!m) return null;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  if (!Number.isInteger(count) || count < 1 || count > 20) return null;
  if (!ALLOWED_SIDES.has(sides)) return null;
  return { count, sides };
}

export function rollDice(specs: DieSpec[]): RollResult {
  const results: number[] = [];
  for (const spec of specs) {
    if (!ALLOWED_SIDES.has(spec.sides)) {
      throw new Error(`Unsupported die: d${spec.sides}`);
    }
    if (!Number.isInteger(spec.count) || spec.count < 1 || spec.count > 20) {
      throw new Error("Die count must be 1–20");
    }
    for (let i = 0; i < spec.count; i += 1) {
      results.push(randomInt(1, spec.sides + 1));
    }
  }
  const formula = specs.map((s) => `${s.count}d${s.sides}`).join("+");
  const total = results.reduce((a, b) => a + b, 0);
  return { formula, results, total, dice: specs };
}
