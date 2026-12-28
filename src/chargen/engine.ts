import { carriedWeight } from "../../public/load.js";
import { randomInt } from "node:crypto";
import {
  abilityMod,
  applyCarryCapacity,
  classLoadBase,
  emptyDocument,
  classResourceMaxes,
  powerMax,
  type CharacterDocument,
  type GearItem,
} from "../characters/document.js";
import { splitInheritance } from "../characters/stash.js";
import { armorFromGear, catalogArmorTags, catalogEquipment } from "../gear/armor.js";
import { parseFormula, rollDice } from "../dice/roll.js";
import { DEFAULT_SHOPS } from "../shops/seed.js";
import {
  ABILITIES,
  chargenTables,
  classKey,
  pickRange,
  type AbilityKey,
} from "./tables.js";

export type ChargenStepId =
  | "inherit"
  | "class"
  | "heritage"
  | "abilities"
  | "swap"
  | "heritageBonus"
  | "modifiers"
  | "hp"
  | "alignment"
  | "traits"
  | "appearance"
  | "classMove"
  | "capacity"
  | "gear"
  | "silver"
  | "name"
  | "done";

export const STEP_ORDER_CORE: ChargenStepId[] = [
  "class",
  "heritage",
  "abilities",
  "swap",
  "heritageBonus",
  "modifiers",
  "hp",
  "alignment",
  "traits",
  "appearance",
  "classMove",
  "capacity",
  "gear",
  "silver",
  "name",
  "done",
];

/** @deprecated use stepOrder(state) — kept for callers that ignore inheritance. */
export const STEP_ORDER: ChargenStepId[] = STEP_ORDER_CORE;

export type InheritanceOffer = {
  characterId: string;
  name: string;
  stash: number;
};

export type InheritanceChoice = InheritanceOffer & {
  /** Stash circles taken as XP (1 circle = 1 XP). */
  xp: number;
  /** Stash circles taken as silver (1 circle = 10 sp). */
  silverCircles: number;
};

export function stepOrder(state: ChargenState): ChargenStepId[] {
  if (state.inheritanceOffer || state.inheritance || state.current === "inherit") {
    return ["inherit", ...STEP_ORDER_CORE];
  }
  return STEP_ORDER_CORE;
}

export type LockedRoll = {
  formula: string;
  results: number[];
  total: number;
  faces?: { sides: number; value: number }[];
  modifier?: number;
};

export type ChargenState = {
  current: ChargenStepId;
  class?: string;
  heritage?: string;
  heritageMove?: string;
  /** Permanent (max) ability scores. */
  abilities?: Record<AbilityKey, number>;
  /** Temporary (current) ability scores; mods and burns use these. */
  abilitiesTemp?: Record<AbilityKey, number>;
  abilityRolls?: LockedRoll[];
  swap?: { a: AbilityKey; b: AbilityKey } | null;
  heritageBonus?: { mode: string; bumps: Partial<Record<AbilityKey, number>> };
  modifiers?: Record<AbilityKey, number>;
  hp?: { die: number; conMod: number; roll: LockedRoll; luckBurn: boolean; total: number };
  alignment?: string;
  goal?: string;
  virtueCount?: number;
  viceCount?: number;
  traits?: { virtues: string[]; vices: string[]; rolls: LockedRoll[] };
  appearance?: {
    details: string[];
    dropped?: string | null;
    gender?: string;
    rolls: LockedRoll[];
  };
  classMove?: Record<string, unknown>;
  capacity?: number;
  gear?: { items: GearItem[]; rolls: LockedRoll[] };
  silver?: { roll: LockedRoll; total: number };
  name?: string;
  /** Present when chargen starts after a dead freebooter with unclaimed stash. */
  inheritanceOffer?: InheritanceOffer;
  /** Resolved inheritance choice (applied on commit). */
  inheritance?: InheritanceChoice;
  lockedSteps: Partial<Record<ChargenStepId, true>>;
};

export function emptyChargenState(
  inheritanceOffer?: InheritanceOffer | null,
): ChargenState {
  if (inheritanceOffer && inheritanceOffer.stash >= 1) {
    return {
      current: "inherit",
      inheritanceOffer: {
        characterId: inheritanceOffer.characterId,
        name: inheritanceOffer.name.slice(0, 64),
        stash: Math.max(0, Math.min(100, Math.floor(inheritanceOffer.stash))),
      },
      lockedSteps: {},
    };
  }
  return { current: "class", lockedSteps: {} };
}

/** Human titles for history rows (step name, not dice). */
export const STEP_TITLES: Record<ChargenStepId, string> = {
  inherit: "Inheritance",
  class: "Class",
  heritage: "Heritage",
  abilities: "Ability scores",
  swap: "Ability swap",
  heritageBonus: "Heritage ability bumps",
  modifiers: "Modifiers",
  hp: "Hit points",
  alignment: "Alignment",
  traits: "Traits",
  appearance: "Appearance",
  classMove: "Class signature",
  capacity: "Capacity",
  gear: "Starting gear",
  silver: "Shopping silver",
  name: "Name",
  done: "Ready",
};

export type DecisionHistoryEntry = {
  id: ChargenStepId;
  name: string;
  /** Compact result text — scores/choices, never full dice faces. */
  result: string | null;
  /** True for the upcoming decision (always listed first). */
  pending: boolean;
};

function abilityScoreLine(scores: Record<AbilityKey, number>): string {
  const short: Record<AbilityKey, string> = {
    strength: "STR",
    constitution: "CON",
    dexterity: "DEX",
    intelligence: "INT",
    wisdom: "WIS",
    charisma: "CHA",
    luck: "Luck",
  };
  return ABILITIES.map((k) => `${short[k]} ${scores[k]}`).join(" ");
}

function formatStepResult(
  id: ChargenStepId,
  state: ChargenState,
): string | null {
  switch (id) {
    case "inherit": {
      if (!state.inheritance) return null;
      const { xp, silverCircles, name } = state.inheritance;
      const parts: string[] = [];
      if (xp > 0) parts.push(`${xp} XP`);
      if (silverCircles > 0) parts.push(`${silverCircles * 10} sp`);
      if (parts.length === 0) return `nothing from ${name}`;
      return `${parts.join(" + ")} from ${name}`;
    }
    case "class":
      return state.class ?? null;
    case "heritage":
      if (!state.heritage) return null;
      return state.heritageMove
        ? `${state.heritage} — ${state.heritageMove}`
        : state.heritage;
    case "abilities": {
      if (!state.abilities) return null;
      const temps = state.abilitiesTemp ?? state.abilities;
      // Prefer current (temp) line; annotate Luck max when burn already diverged.
      if (temps.luck !== state.abilities.luck) {
        return abilityScoreLine(temps).replace(
          `Luck ${temps.luck}`,
          `Luck ${temps.luck}/${state.abilities.luck}`,
        );
      }
      return abilityScoreLine(temps);
    }
    case "swap":
      if (state.swap === undefined) return null;
      if (state.swap === null) return "Skipped";
      return `${state.swap.a} ↔ ${state.swap.b}`;
    case "heritageBonus": {
      const bumps = state.heritageBonus?.bumps;
      if (!bumps) return null;
      const parts = Object.entries(bumps)
        .filter(([, n]) => (n ?? 0) > 0)
        .map(([k, n]) => `+${n} ${k}`);
      return parts.length ? parts.join(", ") : "None";
    }
    case "modifiers":
      return state.modifiers
        ? ABILITIES.map((k) => {
            const m = state.modifiers![k];
            const sign = m > 0 ? `+${m}` : String(m);
            return `${k.slice(0, 3).toUpperCase()} ${sign}`;
          }).join(" ")
        : null;
    case "hp":
      if (!state.hp) return null;
      return state.hp.luckBurn
        ? `${state.hp.total} (burned Luck)`
        : String(state.hp.total);
    case "alignment":
      if (!state.alignment) return null;
      return state.goal
        ? `${state.alignment} — ${state.goal}`
        : state.alignment;
    case "traits": {
      if (!state.traits) return null;
      const virtues = state.traits.virtues.map((v) => `Virtue: ${v}`);
      const vices = state.traits.vices.map((v) => `Vice: ${v}`);
      const parts = [...virtues, ...vices];
      return parts.length ? parts.join("; ") : "None";
    }
    case "appearance": {
      if (!state.appearance?.gender && !state.lockedSteps.appearance) {
        return null;
      }
      if (!state.appearance) return null;
      const bits = [...state.appearance.details];
      if (state.appearance.dropped) {
        bits.push(`dropped: ${state.appearance.dropped}`);
      }
      if (state.appearance.gender) {
        bits.push(`Gender: ${state.appearance.gender}`);
      }
      return bits.join("; ");
    }
    case "classMove": {
      const move = state.classMove;
      if (!move || !state.lockedSteps.classMove) return null;
      if (typeof move.weapon === "string") return move.weapon;
      if (typeof move.expertise === "string") return move.expertise;
      if (Array.isArray(move.spells)) return move.spells.join("; ");
      if (typeof move.deity === "string") {
        const domains = [move.domain1, move.domain2]
          .filter((d) => typeof d === "string" && d)
          .join(", ");
        const tenet = typeof move.tenet === "string" ? move.tenet : "";
        return [move.deity, domains, tenet].filter(Boolean).join(" · ");
      }
      return "Chosen";
    }
    case "capacity":
      return state.capacity !== undefined ? String(state.capacity) : null;
    case "gear":
      if (!state.gear?.items?.length) return null;
      return state.gear.items.map((i) => i.description).join("; ");
    case "silver":
      return state.silver ? `${state.silver.total} sp` : null;
    case "name":
      return state.name ?? null;
    case "done":
      return state.name ? "Ready to commit" : null;
  }
}

/**
 * Decision history for the chargen pane: next decision first, then prior
 * completed steps newest-first. Results are compact choices/scores — no dice.
 */
export function decisionHistory(state: ChargenState): DecisionHistoryEntry[] {
  const order = stepOrder(state);
  const current = state.current;
  const currentIdx = order.indexOf(current);
  const entries: DecisionHistoryEntry[] = [];

  if (current !== "done") {
    entries.push({
      id: current,
      name: STEP_TITLES[current],
      result: null,
      pending: true,
    });
  } else {
    entries.push({
      id: "done",
      name: STEP_TITLES.done,
      result: formatStepResult("done", state),
      pending: false,
    });
  }

  for (let i = currentIdx - 1; i >= 0; i -= 1) {
    const id = order[i]!;
    if (id === "done") continue;
    const result = formatStepResult(id, state);
    if (result === null) continue;
    entries.push({
      id,
      name: STEP_TITLES[id],
      result,
      pending: false,
    });
  }

  return entries;
}

function rollFormula(formula: string): LockedRoll {
  const spec = parseFormula(formula);
  if (!spec) throw new Error(`bad_formula:${formula}`);
  const rolled = rollDice(spec);
  return {
    formula: rolled.formula,
    results: rolled.results,
    total: rolled.total,
    faces: rolled.faces,
    modifier: rolled.modifier,
  };
}

function randDie(sides: number): number {
  return randomInt(1, sides + 1);
}

export function legalClasses(): string[] {
  return ["Fighter", "Thief", "Cleric", "Magic-User"];
}

export function legalHeritages(className: string): string[] {
  const rows = chargenTables.heritageByClass[classKey(className)] ?? [];
  return [...new Set(rows.map((r) => r.heritage))];
}

export function legalAlignments(className: string): string[] {
  const rows = chargenTables.alignmentByClass[classKey(className)] ?? [];
  return [...new Set(rows.map((r) => r.alignment))];
}

export type StepView = {
  id: ChargenStepId;
  title: string;
  mode: "choose" | "chooseOrRoll" | "roll" | "derived" | "input" | "done";
  locked: boolean;
  options?: unknown;
  summary?: unknown;
};

export function stepView(state: ChargenState): StepView {
  const id = state.current;
  const locked = !!state.lockedSteps[id];
  switch (id) {
    case "inherit": {
      const offer = state.inheritanceOffer;
      const stash = offer?.stash ?? 0;
      return {
        id,
        title: "Inheritance",
        mode: "choose",
        locked,
        options: {
          characterId: offer?.characterId,
          name: offer?.name,
          stash,
          maxXp: stash,
          maxSilver: stash * 10,
          silverPerCircle: 10,
        },
        summary: state.inheritance,
      };
    }
    case "class":
      return {
        id,
        title: "Class",
        mode: "chooseOrRoll",
        locked,
        options: { die: "1d12", choices: legalClasses() },
        summary: state.class,
      };
    case "heritage":
      return {
        id,
        title: "Heritage",
        mode: "chooseOrRoll",
        locked,
        options: {
          die: "1d12",
          choices: state.class ? legalHeritages(state.class) : [],
          moves: chargenTables.heritageMoves,
        },
        summary: state.heritage
          ? { heritage: state.heritage, move: state.heritageMove }
          : undefined,
      };
    case "abilities":
      return {
        id,
        title: "Ability scores (3d6 in order)",
        mode: "roll",
        locked,
        options: { abilities: ABILITIES, formula: "3d6" },
        summary: {
          permanent: state.abilities,
          temporary: state.abilitiesTemp ?? state.abilities,
        },
      };
    case "swap":
      return {
        id,
        title: "One ability swap (optional)",
        mode: "choose",
        locked,
        options: {
          abilities: ABILITIES,
          scores: state.abilitiesTemp ?? state.abilities,
          permanent: state.abilities,
          ...abilityScoreHints(state),
        },
        summary: state.swap,
      };
    case "heritageBonus":
      return {
        id,
        title: "Heritage ability bumps",
        mode: "choose",
        locked,
        options: {
          heritage: state.heritage,
          favored: state.heritage
            ? chargenTables.favoredByHeritage[state.heritage]
            : [],
          scores: state.abilitiesTemp ?? state.abilities,
          permanent: state.abilities,
          ...abilityScoreHints(state),
        },
        summary: state.heritageBonus,
      };
    case "modifiers":
      return {
        id,
        title: "Modifiers (derived)",
        mode: "derived",
        locked,
        summary: state.modifiers,
      };
    case "hp":
      return {
        id,
        title: "Hit points",
        mode: "roll",
        locked,
        options: {
          hitDie: state.class
            ? chargenTables.hitDieByClass[classKey(state.class)]
            : null,
          conMod: state.modifiers?.constitution ?? 0,
          luckBurnOptional: true,
        },
        summary: state.hp,
      };
    case "alignment":
      return {
        id,
        title: "Alignment",
        mode: "chooseOrRoll",
        locked,
        options: {
          die: "1d12",
          choices: state.class ? legalAlignments(state.class) : [],
          meta: chargenTables.alignmentMeta,
        },
        summary: state.alignment
          ? {
              alignment: state.alignment,
              goal: state.goal,
              virtues: state.virtueCount,
              vices: state.viceCount,
            }
          : undefined,
      };
    case "traits":
      return {
        id,
        title: "Traits (virtues & vices)",
        mode: "roll",
        locked,
        options: {
          virtues: state.virtueCount ?? 0,
          vices: state.viceCount ?? 0,
        },
        summary: state.traits,
      };
    case "appearance":
      return {
        id,
        title: "Appearance",
        mode: "roll",
        locked,
        options: { rolls: 3, mayDropOne: true },
        summary: state.appearance,
      };
    case "classMove":
      return {
        id,
        title: "Class signature choices",
        mode: "choose",
        locked,
        options: classMoveOptions(state),
        summary: state.classMove,
      };
    case "capacity":
      return {
        id,
        title: "Capacity (derived)",
        mode: "derived",
        locked,
        summary: state.capacity,
      };
    case "gear":
      return {
        id,
        title: "Starting gear",
        mode: "roll",
        locked,
        options: { note: "Class kit + table rolls + random item" },
        summary: state.gear,
      };
    case "silver":
      return {
        id,
        title: "Shopping silver",
        mode: "roll",
        locked,
        options: {
          formula: "2d6",
          luckScore:
            state.abilitiesTemp?.luck ?? state.abilities?.luck ?? 10,
          thiefDouble: classKey(state.class || "") === "Thief",
        },
        summary: state.silver,
      };
    case "name":
      return {
        id,
        title: "Name",
        mode: "input",
        locked,
        summary: state.name,
      };
    case "done":
      return { id, title: "Ready to sit at the table", mode: "done", locked: true };
  }
}

/** FotF Basic Rules hints shown while picking ability scores (swap / heritage bumps). */
function abilityScoreHints(state: ChargenState) {
  const cls = state.class ? classKey(state.class) : "";
  const useful = cls
    ? (chargenTables.usefulAbilitiesByClass[cls] ?? [])
    : [];
  /** Raw scores at which the modifier changes when the score increases into that value. */
  const modChangeScores = chargenTables.abilityModifierRows
    .filter((row) => row.min > 3)
    .map((row) => row.min);
  return {
    className: cls || null,
    usefulAbilities: useful,
    abilityModifierRows: chargenTables.abilityModifierRows,
    modChangeScores,
  };
}

function classMoveOptions(state: ChargenState) {
  const cls = classKey(state.class || "");
  if (cls === "Fighter") {
    return { type: "fighter", weapons: chargenTables.fighterWeapons };
  }
  if (cls === "Thief") {
    return { type: "thief", expertise: chargenTables.thiefExpertise };
  }
  if (cls === "Cleric") {
    return { type: "cleric", fields: ["deity", "domain1", "domain2", "tenet"] };
  }
  if (cls === "Magic-User") {
    return { type: "magic-user", spellsToRoll: 2 };
  }
  return { type: "none" };
}

function advance(state: ChargenState): void {
  const order = stepOrder(state);
  const idx = order.indexOf(state.current);
  state.current = order[Math.min(idx + 1, order.length - 1)]!;
}

function applyClass(state: ChargenState, cls: string): void {
  state.class = classKey(cls);
  state.lockedSteps.class = true;
  advance(state);
}

function applyHeritage(state: ChargenState, heritage: string): void {
  const h = heritage.toLowerCase();
  state.heritage = h;
  state.heritageMove = chargenTables.heritageMoves[h] ?? "";
  state.lockedSteps.heritage = true;
  advance(state);
}

function applyAlignment(state: ChargenState, alignment: string): void {
  const a = alignment.toLowerCase();
  const meta = chargenTables.alignmentMeta[a];
  if (!meta) throw new Error("invalid_alignment");
  state.alignment = a;
  state.goal = meta.goal;
  state.virtueCount = meta.virtues;
  state.viceCount = meta.vices;
  state.lockedSteps.alignment = true;
  advance(state);
}

export function chooseStep(
  state: ChargenState,
  payload: Record<string, unknown>,
): ChargenState {
  const step = state.current;
  if (state.lockedSteps[step] && step !== "swap" && step !== "name") {
    throw new Error("step_locked");
  }

  if (step === "inherit") {
    const offer = state.inheritanceOffer;
    if (!offer || offer.stash < 1) throw new Error("no_inheritance");

    let xpCircles: number;
    let silverCircles: number;

    // Preferred: explicit split of stash circles between XP and silver.
    if (payload.xp != null || payload.silverCircles != null) {
      xpCircles = Math.floor(Number(payload.xp));
      silverCircles = Math.floor(Number(payload.silverCircles));
    } else if (payload.choice === "xp") {
      // Legacy all-XP / all-silver payloads still accepted.
      xpCircles = offer.stash;
      silverCircles = 0;
    } else if (payload.choice === "silver") {
      xpCircles = 0;
      silverCircles = offer.stash;
    } else {
      throw new Error("invalid_choice");
    }

    const split = splitInheritance(offer.stash, xpCircles, silverCircles);
    if (!split.ok) throw new Error("invalid_split");

    state.inheritance = {
      characterId: offer.characterId,
      name: offer.name,
      stash: offer.stash,
      xp: split.xpCircles,
      silverCircles: split.silverCircles,
    };
    state.lockedSteps.inherit = true;
    advance(state);
    return state;
  }

  if (step === "class") {
    const cls = String(payload.choice || "");
    if (!legalClasses().includes(classKey(cls))) throw new Error("invalid_choice");
    applyClass(state, cls);
    return state;
  }
  if (step === "heritage") {
    const h = String(payload.choice || "").toLowerCase();
    if (!state.class || !legalHeritages(state.class).includes(h)) {
      throw new Error("invalid_choice");
    }
    applyHeritage(state, h);
    return state;
  }
  if (step === "swap") {
    if (payload.skip) {
      state.swap = null;
      state.lockedSteps.swap = true;
      advance(state);
      return state;
    }
    const a = String(payload.a || "") as AbilityKey;
    const b = String(payload.b || "") as AbilityKey;
    if (!state.abilities || !ABILITIES.includes(a) || !ABILITIES.includes(b)) {
      throw new Error("invalid_choice");
    }
    if (a === b) throw new Error("invalid_choice");
    ensureAbilityTemps(state);
    const next = { ...state.abilities };
    const tmp = next[a];
    next[a] = next[b];
    next[b] = tmp;
    state.abilities = next;
    const temps = { ...(state.abilitiesTemp as Record<AbilityKey, number>) };
    const tmpCur = temps[a];
    temps[a] = temps[b];
    temps[b] = tmpCur;
    state.abilitiesTemp = temps;
    state.swap = { a, b };
    state.lockedSteps.swap = true;
    advance(state);
    return state;
  }
  if (step === "heritageBonus") {
    const bumps = (payload.bumps || {}) as Partial<Record<AbilityKey, number>>;
    const heritage = state.heritage || "human";
    const favored = new Set(chargenTables.favoredByHeritage[heritage] ?? []);
    const entries = ABILITIES.filter((k) => (bumps[k] || 0) > 0).map((k) => ({
      k,
      n: Number(bumps[k]) || 0,
    }));
    const total = entries.reduce((s, e) => s + e.n, 0);
    if (heritage === "human") {
      if (total !== 2 || entries.length !== 2 || entries.some((e) => e.n !== 1)) {
        throw new Error("invalid_heritage_bonus");
      }
    } else {
      const okTwo =
        total === 2 &&
        entries.length === 2 &&
        entries.every((e) => e.n === 1 && favored.has(e.k));
      const okOne =
        total === 2 &&
        entries.length === 1 &&
        entries[0]!.n === 2 &&
        favored.has(entries[0]!.k);
      if (!okTwo && !okOne) throw new Error("invalid_heritage_bonus");
    }
    ensureAbilityTemps(state);
    const scores = { ...(state.abilities as Record<AbilityKey, number>) };
    const temps = { ...(state.abilitiesTemp as Record<AbilityKey, number>) };
    for (const e of entries) {
      scores[e.k] = Math.min(18, scores[e.k] + e.n);
      temps[e.k] = Math.min(18, temps[e.k] + e.n);
    }
    state.abilities = scores;
    state.abilitiesTemp = temps;
    state.heritageBonus = {
      mode: heritage === "human" ? "any_two_plus_1" : "favored",
      bumps,
    };
    state.lockedSteps.heritageBonus = true;
    // modifiers next
    advance(state);
    deriveModifiers(state);
    return state;
  }
  if (step === "alignment") {
    const a = String(payload.choice || "").toLowerCase();
    if (!state.class || !legalAlignments(state.class).includes(a)) {
      throw new Error("invalid_choice");
    }
    applyAlignment(state, a);
    return state;
  }
  if (step === "appearance" && (payload.drop || payload.keepAll)) {
    if (!state.appearance) throw new Error("roll_first");
    const gender = String(payload.gender || "")
      .trim()
      .toLowerCase();
    if (!["female", "male", "nonbinary"].includes(gender)) {
      throw new Error("choose_gender");
    }
    state.appearance.gender = gender;
    if (payload.drop) {
      const drop = String(payload.drop);
      if (!state.appearance.details.includes(drop)) {
        throw new Error("invalid_choice");
      }
      state.appearance.dropped = drop;
      state.appearance.details = state.appearance.details.filter(
        (d) => d !== drop,
      );
    } else {
      state.appearance.dropped = null;
    }
    state.lockedSteps.appearance = true;
    advance(state);
    return state;
  }
  if (step === "classMove") {
    const cls = classKey(state.class || "");
    if (cls === "Fighter") {
      const weapon = String(payload.weapon || "");
      if (!chargenTables.fighterWeapons.includes(weapon)) {
        throw new Error("invalid_choice");
      }
      state.classMove = { type: "fighter", weapon };
    } else if (cls === "Thief") {
      const expertise = String(payload.expertise || "");
      if (!chargenTables.thiefExpertise.includes(expertise)) {
        throw new Error("invalid_choice");
      }
      state.classMove = { type: "thief", expertise };
    } else if (cls === "Cleric") {
      const deity = String(payload.deity || "").trim().slice(0, 80);
      const domain1 = String(payload.domain1 || "").trim().slice(0, 40);
      const domain2 = String(payload.domain2 || "").trim().slice(0, 40);
      const tenet = String(payload.tenet || "").trim().slice(0, 120);
      if (!deity || !domain1 || !domain2 || !tenet) throw new Error("invalid_choice");
      state.classMove = { type: "cleric", deity, domain1, domain2, tenet };
    } else if (cls === "Magic-User") {
      // spells should already be rolled into classMove
      const spells = (state.classMove as { spells?: string[] } | undefined)
        ?.spells;
      if (!spells || spells.length < 2) {
        throw new Error("roll_first");
      }
    } else {
      throw new Error("invalid_state");
    }
    state.lockedSteps.classMove = true;
    advance(state);
    deriveCapacity(state);
    return state;
  }
  if (step === "hp" && typeof payload.luckBurn === "boolean" && state.hp) {
    // finalize after roll with optional luck burn choice
    state.hp.luckBurn = payload.luckBurn;
    if (payload.luckBurn) {
      ensureAbilityTemps(state);
      const temps = state.abilitiesTemp!;
      // Burn temporary Luck only — permanent (max) stays put.
      temps.luck = temps.luck - 1;
      state.abilitiesTemp = temps;
      // Max HP must rise by 1 (FotF chargen: burn 1 Luck to increase HP by 1).
      state.hp.total = state.hp.total + 1;
      if (state.hp.total < 1) state.hp.total = 1;
      deriveModifiers(state);
    }
    state.lockedSteps.hp = true;
    advance(state);
    return state;
  }
  if (step === "name") {
    const name = String(payload.name || "").trim().slice(0, 64);
    if (!name) throw new Error("invalid_choice");
    state.name = name;
    state.lockedSteps.name = true;
    advance(state);
    return state;
  }
  throw new Error("choose_not_allowed");
}

function ensureAbilityTemps(state: ChargenState): void {
  if (!state.abilities) return;
  if (!state.abilitiesTemp) {
    state.abilitiesTemp = { ...state.abilities };
  }
}

function currentAbility(
  state: ChargenState,
  key: AbilityKey,
): number {
  ensureAbilityTemps(state);
  return state.abilitiesTemp?.[key] ?? state.abilities![key];
}

function deriveModifiers(state: ChargenState): void {
  if (!state.abilities) return;
  ensureAbilityTemps(state);
  const mods = {} as Record<AbilityKey, number>;
  for (const k of ABILITIES) {
    mods[k] = abilityMod(currentAbility(state, k));
  }
  state.modifiers = mods;
  state.lockedSteps.modifiers = true;
  if (state.current === "modifiers") advance(state);
}

function deriveCapacity(state: ChargenState): void {
  const strMod = state.modifiers?.strength ?? 0;
  state.capacity = strMod + (classLoadBase(state.class || "") ?? 0);
  state.lockedSteps.capacity = true;
  if (state.current === "capacity") advance(state);
}

/** Appearance table keys in tables.json are lowercase (`fighter`, `magic-user`). */
function appearanceClassKey(className: string): string {
  return classKey(className).toLowerCase();
}

function resolveAppearanceDetail(
  className: string,
  roll: number,
  depth = 0,
): string {
  if (depth > 3) return "notable feature";
  const rows = chargenTables.appearance[appearanceClassKey(className)] ?? [];
  const row = pickRange(rows, roll);
  if (!row) return "notable feature";
  if (row.detail.startsWith("CROSS:")) {
    const other = row.detail.slice(6);
    const mapped =
      other === "thief"
        ? "Thief"
        : other === "magic-user"
          ? "Magic-User"
          : other === "fighter"
            ? "Fighter"
            : className;
    return resolveAppearanceDetail(mapped, randDie(100), depth + 1);
  }
  return row.detail;
}

function traitFromRoll(roll: number, kind: "virtue" | "vice"): string {
  const row = pickRange(chargenTables.traits, roll);
  if (!row) return kind;
  return kind === "virtue" ? row.virtue : row.vice;
}

/** Wizard spell name from the Spell Name table. `roll` supplies each die. */
export function rollWizardSpellName(
  roll: (formula: string) => { total: number },
): string {
  const tRoll = roll("1d12");
  const tmpl = pickRange(chargenTables.spellParts.templates, tRoll.total);
  if (!tmpl) throw new Error("spell_template");
  const parts = chargenTables.spellParts;
  const word = (key: "form" | "element" | "adjective" | "wiz1" | "wiz2") => {
    const r = roll("1d100");
    const picked = parts[key][r.total - 1];
    if (!picked) throw new Error("spell_part");
    return picked;
  };
  const form = word("form");
  const element = word("element");
  const adjective = word("adjective");
  const wizard = `${word("wiz1")}${word("wiz2")}`.replace(/--/g, "-");
  return tmpl.pattern
    .replace("{form}", form)
    .replace("{element}", element)
    .replace("{adjective}", adjective)
    .replace("{wizard}", wizard);
}

function makeSpellName(): { name: string; rolls: LockedRoll[] } {
  const rolls: LockedRoll[] = [];
  const name = rollWizardSpellName((formula) => {
    const rolled = rollFormula(formula);
    rolls.push(rolled);
    return rolled;
  });
  return { name, rolls };
}

export type RollOutcome = {
  state: ChargenState;
  broadcasts: LockedRoll[];
  context: string;
};

export function rollStep(
  state: ChargenState,
  payload: Record<string, unknown> = {},
): RollOutcome {
  const step = state.current;
  if (state.lockedSteps[step] && step !== "appearance" && step !== "classMove" && step !== "hp") {
    throw new Error("step_locked");
  }
  const broadcasts: LockedRoll[] = [];

  if (step === "class") {
    const rolled = rollFormula("1d12");
    broadcasts.push(rolled);
    const row = pickRange(chargenTables.classTable, rolled.total);
    if (!row) throw new Error("roll_failed");
    applyClass(state, row.class);
    return { state, broadcasts, context: "chargen:class" };
  }
  if (step === "heritage") {
    if (!state.class) throw new Error("invalid_state");
    const rolled = rollFormula("1d12");
    broadcasts.push(rolled);
    const row = pickRange(
      chargenTables.heritageByClass[classKey(state.class)],
      rolled.total,
    );
    if (!row) throw new Error("roll_failed");
    applyHeritage(state, row.heritage);
    return { state, broadcasts, context: "chargen:heritage" };
  }
  if (step === "abilities") {
    const abilities = {} as Record<AbilityKey, number>;
    const abilityRolls: LockedRoll[] = [];
    for (const ab of ABILITIES) {
      const rolled = rollFormula("3d6");
      broadcasts.push(rolled);
      abilityRolls.push(rolled);
      abilities[ab] = rolled.total;
    }
    // Rolled scores fill permanent (max) and temporary (current) alike.
    state.abilities = abilities;
    state.abilitiesTemp = { ...abilities };
    state.abilityRolls = abilityRolls;
    state.lockedSteps.abilities = true;
    advance(state);
    return { state, broadcasts, context: "chargen:abilities" };
  }
  if (step === "hp") {
    if (!state.class || !state.modifiers) throw new Error("invalid_state");
    const sides = chargenTables.hitDieByClass[classKey(state.class)];
    const rolled = rollFormula(`1d${sides}`);
    broadcasts.push(rolled);
    const conMod = state.modifiers.constitution;
    const total = Math.max(1, rolled.total + conMod);
    state.hp = {
      die: sides,
      conMod,
      roll: rolled,
      luckBurn: false,
      total,
    };
    // wait for choose luckBurn finalize — stay on hp until choose
    return { state, broadcasts, context: "chargen:hp" };
  }
  if (step === "alignment") {
    if (!state.class) throw new Error("invalid_state");
    const rolled = rollFormula("1d12");
    broadcasts.push(rolled);
    const row = pickRange(
      chargenTables.alignmentByClass[classKey(state.class)],
      rolled.total,
    );
    if (!row) throw new Error("roll_failed");
    applyAlignment(state, row.alignment);
    return { state, broadcasts, context: "chargen:alignment" };
  }
  if (step === "traits") {
    const virtues: string[] = [];
    const vices: string[] = [];
    const rolls: LockedRoll[] = [];
    for (let i = 0; i < (state.virtueCount || 0); i += 1) {
      const rolled = rollFormula("1d100");
      broadcasts.push(rolled);
      rolls.push(rolled);
      virtues.push(traitFromRoll(rolled.total, "virtue"));
    }
    for (let i = 0; i < (state.viceCount || 0); i += 1) {
      const rolled = rollFormula("1d100");
      broadcasts.push(rolled);
      rolls.push(rolled);
      vices.push(traitFromRoll(rolled.total, "vice"));
    }
    state.traits = { virtues, vices, rolls };
    state.lockedSteps.traits = true;
    advance(state);
    return { state, broadcasts, context: "chargen:traits" };
  }
  if (step === "appearance") {
    if (!state.class) throw new Error("invalid_state");
    const details: string[] = [];
    const rolls: LockedRoll[] = [];
    for (let i = 0; i < 3; i += 1) {
      const rolled = rollFormula("1d100");
      broadcasts.push(rolled);
      rolls.push(rolled);
      details.push(resolveAppearanceDetail(state.class, rolled.total));
    }
    // Gender is a plain player choice later — do not derive/suggest from dice.
    state.appearance = { details, rolls, dropped: null };
    // not locked until gender + drop/keep choose
    return { state, broadcasts, context: "chargen:appearance" };
  }
  if (step === "classMove" && classKey(state.class || "") === "Magic-User") {
    const existing = (state.classMove as { spells?: string[] } | undefined)
      ?.spells;
    if (existing && existing.length >= 2) {
      throw new Error("step_locked");
    }
    const spells: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const made = makeSpellName();
      spells.push(made.name);
      broadcasts.push(...made.rolls);
    }
    state.classMove = { type: "magic-user", spells };
    return { state, broadcasts, context: "chargen:spells" };
  }
  if (step === "gear") {
    return rollGear(state, broadcasts);
  }
  if (step === "silver") {
    if (!state.abilities) throw new Error("invalid_state");
    const rolled = rollFormula("2d6");
    broadcasts.push(rolled);
    // Shopping silver uses Luck score (current), not LUC.
    let total = rolled.total + currentAbility(state, "luck");
    if (classKey(state.class || "") === "Thief") total *= 2;
    state.silver = { roll: rolled, total };
    state.lockedSteps.silver = true;
    advance(state);
    return { state, broadcasts, context: "chargen:silver" };
  }
  throw new Error("roll_not_allowed");
}

function gearItem(
  description: string,
  weight = 0,
  tags = "",
  uses: number | null = null,
) {
  return { description, weight, tags, uses, equipment: catalogEquipment(description) };
}

/** Prefer FotF/seed armor tags when the item is known armor/shield gear. */
function gearItemWithArmor(
  description: string,
  weight = 0,
  tags = "",
  uses: number | null = null,
) {
  const armorTags = catalogArmorTags(description);
  return gearItem(description, weight, armorTags ?? tags, uses);
}

/** Marketplace seed row for an item description (case-insensitive). */
export function catalogShopItem(description: string) {
  const key = description.trim().toLowerCase();
  for (const shop of DEFAULT_SHOPS) {
    const found = shop.items.find((i) => i.description.toLowerCase() === key);
    if (found) return found;
  }
  return null;
}

function rollGear(state: ChargenState, broadcasts: LockedRoll[]): RollOutcome {
  if (!state.class) throw new Error("invalid_state");
  const cls = classKey(state.class);
  const items: GearItem[] = [];
  const rolls: LockedRoll[] = [];

  const pushRoll = (formula: string) => {
    const r = rollFormula(formula);
    broadcasts.push(r);
    rolls.push(r);
    return r;
  };

  const rations = pushRoll("1d6");
  if (cls === "Magic-User") {
    items.push(gearItem("Spellbook", 1));
    items.push(gearItem("Shoulder bag", 0));
  } else {
    items.push(gearItem("Backpack", 0));
  }
  items.push(gearItem("Waterskin", 0));
  items.push(gearItem("Rations", 1, "food", rations.total));

  if (cls === "Fighter") {
    const weapon =
      (state.classMove as { weapon?: string } | undefined)?.weapon || "sword";
    const shopWeapon = catalogShopItem(weapon);
    items.push(
      gearItem(weapon, shopWeapon?.weight ?? 1, shopWeapon?.tags ?? "weapon"),
    );
    items.push(gearItem("Knife", 0, "weapon"));
    const garb = pushRoll("1d6");
    items.push(
      gearItem(garb.total <= 3 ? "Poor clothes" : "Common clothes", 0),
    );
    const armor = pushRoll("1d6");
    items.push(
      gearItemWithArmor(
        armor.total <= 2
          ? "Leather armor"
          : armor.total <= 4
            ? "Scale armor"
            : "Chainmail",
        armor.total <= 2 ? 1 : armor.total <= 4 ? 3 : 2,
      ),
    );
    const other = pushRoll("1d6");
    if (other.total <= 3) items.push(gearItemWithArmor("Buckler", 1));
    else if (other.total <= 5) items.push(gearItemWithArmor("Shield", 2));
    else items.push(gearItem("Adventuring gear", 2));
  } else if (cls === "Thief") {
    items.push(gearItem("Knife", 0, "weapon"));
    const garb = pushRoll("1d6");
    items.push(
      gearItem(
        garb.total === 1
          ? "Rags"
          : garb.total <= 3
            ? "Poor clothes"
            : garb.total <= 5
              ? "Common clothes"
              : "Quality clothes",
        0,
      ),
    );
    const weapon = pushRoll("1d6");
    const w =
      weapon.total <= 2
        ? ["Dagger", 0]
        : weapon.total === 3
          ? ["Blackjack/sap", 0]
          : weapon.total === 4
            ? ["Club/cudgel", 1]
            : weapon.total === 5
              ? ["Shortsword", 1]
              : ["Sling", 0];
    items.push(gearItem(String(w[0]), Number(w[1]), "weapon"));
    const other = pushRoll("1d6");
    if (other.total === 1) items.push(gearItem("Flint & steel", 0));
    else if (other.total <= 3) items.push(gearItem("Lockpicks", 0, "tools"));
    else if (other.total <= 5)
      items.push(gearItemWithArmor("Leather armor", 1));
    else items.push(gearItem("Adventuring gear", 2));
  } else if (cls === "Cleric") {
    items.push(gearItem("Holy symbol", 0, "holy"));
    const garb = pushRoll("1d6");
    items.push(
      gearItem(
        garb.total === 1
          ? "Rags"
          : garb.total === 2
            ? "Hooded tunic"
            : garb.total <= 5
              ? "Cap & cassock"
              : "Priestly vestments",
        0,
      ),
    );
    const weapon = pushRoll("1d6");
    const pick =
      weapon.total <= 2
        ? "Staff"
        : weapon.total <= 4
          ? "Club/cudgel"
          : weapon.total === 5
            ? "Mace"
            : "Spear";
    items.push(gearItem(pick, pick === "Staff" || pick === "Club/cudgel" ? (pick === "Staff" ? 1 : 1) : pick === "Spear" ? 2 : 1, "weapon"));
    const other = pushRoll("1d6");
    if (other.total === 1) {
      const sp = pushRoll("1d6");
      items.push(gearItem(`Collection cup (+${sp.total} sp)`, 0));
    } else if (other.total <= 3) items.push(gearItem("Holy book", 1));
    else if (other.total <= 5)
      items.push(gearItemWithArmor("Leather armor", 1));
    else items.push(gearItemWithArmor("Chainmail", 2));
  } else {
    // Magic-User
    const garb = pushRoll("1d6");
    items.push(
      gearItem(
        garb.total <= 3
          ? "Shabby robes"
          : garb.total <= 5
            ? "Common robes"
            : "Quality robes",
        0,
      ),
    );
    const weapon = pushRoll("1d6");
    items.push(
      gearItem(
        weapon.total <= 2 ? "Knife" : weapon.total <= 5 ? "Staff" : "Dagger",
        weapon.total <= 5 && weapon.total >= 3 ? 1 : 0,
        "weapon",
      ),
    );
    const other = pushRoll("1d6");
    if (other.total === 1) items.push(gearItem("Antitoxin", 0));
    else if (other.total <= 3) items.push(gearItem("Writing kit", 0));
    else if (other.total <= 5) {
      const books = pushRoll("1d4");
      items.push(gearItem(`${books.total} books`, books.total));
    } else {
      const uses = pushRoll("1d6");
      items.push(gearItem("Spell components", 0, "magic", uses.total));
    }
    const head = pushRoll("1d6");
    items.push(
      gearItem(
        head.total === 1
          ? "Turban"
          : head.total === 2
            ? "Skullcap"
            : head.total <= 4
              ? "Hood"
              : "Pointy hat",
        0,
      ),
    );
  }

  const rand = pushRoll("1d100");
  const itemRow = pickRange(chargenTables.randomItems, rand.total);
  items.push(
    gearItemWithArmor(
      itemRow?.item || "Curious trinket",
      typeof itemRow?.weight === "number" ? itemRow.weight : 0,
    ),
  );

  // Thief Expertise, Cleric Disciple, and Magic-User spells are class
  // features — stored on the character document, not as gear/possessions.

  state.gear = { items, rolls };
  state.lockedSteps.gear = true;
  advance(state);
  return { state, broadcasts, context: "chargen:gear" };
}

export function buildCharacterDocument(state: ChargenState): CharacterDocument {
  if (!state.abilities || !state.class || !state.name) {
    throw new Error("incomplete");
  }
  const doc = emptyDocument(state.name);
  doc.class = classKey(state.class);
  doc.level = 1;
  doc.heritage = `${state.heritage ?? ""}${state.heritageMove ? ` — ${state.heritageMove}` : ""}`;
  doc.alignment = `${state.alignment ?? ""}${state.goal ? ` — ${state.goal}` : ""}`;
  doc.traits = [
    ...(state.traits?.virtues.map((v) => `Virtue: ${v}`) ?? []),
    ...(state.traits?.vices.map((v) => `Vice: ${v}`) ?? []),
  ].join("; ");
  const appearanceBits = [
    ...(state.appearance?.details ?? []),
    state.appearance?.gender ? `Gender: ${state.appearance.gender}` : "",
  ].filter(Boolean);
  doc.appearance = appearanceBits.join("; ");
  ensureAbilityTemps(state);
  const permanent = state.abilities;
  const temporary = state.abilitiesTemp!;
  doc.strength_max = permanent.strength;
  doc.constitution_max = permanent.constitution;
  doc.dexterity_max = permanent.dexterity;
  doc.intelligence_max = permanent.intelligence;
  doc.wisdom_max = permanent.wisdom;
  doc.charisma_max = permanent.charisma;
  doc.luck_max = permanent.luck;
  doc.strength = temporary.strength;
  doc.constitution = temporary.constitution;
  doc.dexterity = temporary.dexterity;
  doc.intelligence = temporary.intelligence;
  doc.wisdom = temporary.wisdom;
  doc.charisma = temporary.charisma;
  doc.luck = temporary.luck;
  doc.STR = abilityMod(doc.strength);
  doc.CON = abilityMod(doc.constitution);
  doc.DEX = abilityMod(doc.dexterity);
  doc.INT = abilityMod(doc.intelligence);
  doc.WIS = abilityMod(doc.wisdom);
  doc.CHA = abilityMod(doc.charisma);
  doc.LUC = abilityMod(doc.luck);
  // Burn-luck-for-HP writes the raised total into both max and current.
  doc.hp_max = state.hp?.total ?? 1;
  doc.hp = doc.hp_max;
  applyCarryCapacity(doc);
  // Also handle creation sessions rolled before gear carried explicit properties.
  doc.gear = (state.gear?.items ?? []).map(item => ({
    ...item, equipment: item.equipment ?? catalogEquipment(item.description),
  }));
  doc.carried = carriedWeight(doc.gear);
  doc.armor = armorFromGear(doc.gear);
  doc.silver_on_hand = state.silver?.total ?? 0;
  doc.favored_weapons = [];
  doc.expertise = [];
  doc.deity = "";
  doc.domains = [];
  doc.tenet = "";
  doc.spells = [];
  doc.power = 1;
  const classMove = state.classMove as
    | {
        type?: string;
        weapon?: string;
        expertise?: string;
        deity?: string;
        domain1?: string;
        domain2?: string;
        tenet?: string;
        spells?: string[];
      }
    | undefined;
  if (classMove?.type === "fighter" && typeof classMove.weapon === "string") {
    doc.favored_weapons = [classMove.weapon];
  }
  if (classMove?.type === "thief" && typeof classMove.expertise === "string") {
    doc.expertise = [classMove.expertise];
  }
  if (classMove?.type === "cleric") {
    doc.deity = String(classMove.deity || "").trim().slice(0, 80);
    doc.domains = [classMove.domain1, classMove.domain2]
      .map((d) => String(d || "").trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 2);
    doc.tenet = String(classMove.tenet || "").trim().slice(0, 120);
  }
  if (classMove?.type === "magic-user" && Array.isArray(classMove.spells)) {
    const seen = new Set<string>();
    for (const raw of classMove.spells) {
      const name = String(raw || "").trim().slice(0, 80);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      doc.spells.push({ name, memorized: true });
      if (doc.spells.length >= 40) break;
    }
    doc.power = powerMax(doc.level, doc.INT);
  }
  const resourceMax = classResourceMaxes(doc);
  doc.favor = resourceMax.favor;
  doc.cunning = resourceMax.cunning;
  doc.mettle = resourceMax.mettle;
  if (classMove?.type !== "magic-user") {
    doc.power = resourceMax.power;
  }
  if (state.inheritance) {
    const split = splitInheritance(
      state.inheritance.stash,
      state.inheritance.xp,
      state.inheritance.silverCircles,
    );
    if (split.ok) {
      doc.silver_on_hand += split.silver;
      doc.xp = Math.max(0, Math.min(300, split.xp));
    }
  }
  return doc;
}
