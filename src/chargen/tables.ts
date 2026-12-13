import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const chargenTables = JSON.parse(
  readFileSync(join(here, "tables.json"), "utf8"),
) as ChargenTables;

export type RangeRow<T extends string> = {
  min: number;
  max: number;
} & Record<T, string>;

export type ChargenTables = {
  classTable: Array<{ min: number; max: number; class: string }>;
  heritageByClass: Record<
    string,
    Array<{ min: number; max: number; heritage: string }>
  >;
  heritageMoves: Record<string, string>;
  favoredByHeritage: Record<string, string[]>;
  /** Basic Rules “useful abilities” key — abilities that matter most per class. */
  usefulAbilitiesByClass: Record<string, string[]>;
  /** Basic Rules ability modifier table (score ranges → mod). */
  abilityModifierRows: Array<{ min: number; max: number; mod: number }>;
  hitDieByClass: Record<string, number>;
  alignmentByClass: Record<
    string,
    Array<{ min: number; max: number; alignment: string }>
  >;
  alignmentMeta: Record<
    string,
    { goal: string; virtues: number; vices: number }
  >;
  traits: Array<{ min: number; max: number; virtue: string; vice: string }>;
  appearance: Record<
    string,
    Array<{ min: number; max: number; detail: string }>
  >;
  fighterWeapons: string[];
  thiefExpertise: string[];
  randomItems: Array<{
    min: number;
    max: number;
    item: string;
    /** Carry weight from Basic Rules random-item table (incl. fine items). */
    weight: number;
  }>;
  spellParts: {
    templates: Array<{ min: number; max: number; pattern: string }>;
    form: string[];
    element: string[];
    adjective: string[];
    wiz1: string[];
    wiz2: string[];
  };
};

export const ABILITIES = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
  "luck",
] as const;

export type AbilityKey = (typeof ABILITIES)[number];

export function pickRange<T extends { min: number; max: number }>(
  rows: T[],
  roll: number,
): T | null {
  return rows.find((r) => roll >= r.min && roll <= r.max) ?? null;
}

export function classKey(name: string): string {
  const n = name.trim().toLowerCase();
  if (n.startsWith("magic")) return "Magic-User";
  if (n.startsWith("fight")) return "Fighter";
  if (n.startsWith("thief")) return "Thief";
  if (n.startsWith("cler")) return "Cleric";
  return name;
}
