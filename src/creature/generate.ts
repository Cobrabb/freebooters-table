/**
 * Judge creature generator. Follows Beasts & Booty create-a-creature steps in order.
 * Dice are rolled through the caller so they can be published.
 */

import { parseFormula, type RollResult } from "../dice/roll.js";
import { rollTreasure } from "../treasure/booty.js";
import {
  ABILITY,
  ACTIVITY,
  ADJECTIVE,
  AGE,
  ALIGNMENT,
  ASPECT,
  ATTACK,
  BEAST_HABITAT,
  BEASTS,
  CATEGORIES,
  COLOR,
  COMMON_TAGS,
  DAMAGE_SOURCES,
  DEFENSE,
  ELEMENT,
  FEARSOME,
  HUMANOID_SUB,
  HUMANOIDS,
  LEGENDARY,
  MAGIC_TYPE,
  MONSTER_SUB,
  ODDITY,
  SIZE_ROWS,
  SIZE_STATS,
  SIZES,
  SUPERNATURAL,
  TOUGHNESS,
  UNCOMMON_TAGS,
  WANTS_BY_ACTIVITY,
  categoryFromRoll,
  lookup,
  type CreatureCategory,
  type CreatureSize,
} from "./tables.js";

export type CreatureRoller = (formula: string) => RollResult;

export type CreatureRequest = {
  name?: string;
  category?: CreatureCategory | "roll";
  size?: CreatureSize | "roll";
  wild?: boolean;
  safety?: number;
  roll: CreatureRoller;
};

export type CreatureResult = {
  name: string;
  category: CreatureCategory;
  categoryChoice: CreatureCategory | "roll";
  sizeChoice: CreatureSize | "roll";
  kind: string;
  alignment: string;
  size: CreatureSize;
  range: string;
  quantity: "solitary" | "group" | "horde";
  appearing: string;
  tags: string[];
  description: string;
  hp: number;
  armor: number;
  damage: string;
  damageFormula: string;
  booty: string;
  wants: string;
  moves: string[];
  notation: string;
  toughness: string;
  attack: string;
  defense: string;
  activity: string;
  wild: boolean;
};

const DIE_STEPS = [0, 2, 3, 4, 6, 8, 10, 12];
const MAX_DEPTH = 8;

function firstWord(text: string): string {
  return text.split("/")[0]?.trim() || text;
}

function titleCase(text: string): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function unique(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function dieIndex(formula: string): number {
  if (formula === "1") return 0;
  const match = /^1d(\d+)$/.exec(formula);
  if (!match) return 0;
  const sides = Number(match[1]);
  const index = DIE_STEPS.indexOf(sides);
  return index >= 0 ? index : 0;
}

function shiftDie(formula: string, shift: number): string {
  const next = Math.max(0, Math.min(DIE_STEPS.length - 1, dieIndex(formula) + shift));
  return next === 0 ? "1" : `1d${DIE_STEPS[next]}`;
}

function formatDamage(die: string, bonus: number, twice: boolean): string {
  if (die === "1") {
    const total = (twice ? 2 : 1) + bonus;
    return String(Math.max(1, total));
  }
  const dice = twice ? die.replace(/^1d/, "2d") : die;
  if (!bonus) return dice;
  return bonus > 0 ? `${dice}+${bonus}` : `${dice}${bonus}`;
}

function rollableDamage(formula: string): string | null {
  if (parseFormula(formula)) return formula;
  const flat = Number(formula);
  if (Number.isInteger(flat) && flat >= 1) return null;
  return null;
}

export function generateCreature(opts: CreatureRequest): CreatureResult {
  const categoryChoice = opts.category && opts.category !== "roll" ? opts.category : "roll";
  if (categoryChoice !== "roll" && !CATEGORIES.includes(categoryChoice)) {
    throw new Error("bad_category");
  }
  const sizeChoice = opts.size && opts.size !== "roll" ? opts.size : "roll";
  if (sizeChoice !== "roll" && !SIZES.includes(sizeChoice)) {
    throw new Error("bad_size");
  }
  const wild = opts.wild === true;
  const safetyRaw = opts.safety ?? 0;
  if (!Number.isInteger(safetyRaw) || safetyRaw < -1 || safetyRaw > 2) {
    throw new Error("bad_safety");
  }
  const givenName = typeof opts.name === "string" ? opts.name.trim().slice(0, 48) : "";

  const roll = (formula: string) => opts.roll(formula).total;
  const pick = (rows: Parameters<typeof lookup>[0]) => lookup(rows, roll("1d12"));

  function pickSlash(text: string): string {
    const parts = text.split("/").map((part) => part.trim()).filter(Boolean);
    if (parts.length <= 1) return text;
    const index = Math.min(parts.length - 1, Math.floor(((roll("1d12") - 1) * parts.length) / 12));
    return parts[index]!;
  }

  function rollTwice(depth: number): string[] {
    if (depth > MAX_DEPTH) return [];
    return [pickAndResolve(ABILITY, depth + 1), pickAndResolve(ABILITY, depth + 1)];
  }

  function pickAndResolve(rows: typeof ABILITY, depth: number): string {
    const text = pick(rows);
    if (text === "roll twice") return rollTwice(depth).join(" and ");
    if (text === "based on aspect") return firstWord(pick(ASPECT));
    if (text === "based on element") return firstWord(pick(ELEMENT));
    if (text === "magic type") {
      const magic = pick(MAGIC_TYPE);
      if (magic === "element") return firstWord(pick(ELEMENT));
      return firstWord(magic);
    }
    return firstWord(text);
  }

  function rollOddity(depth: number): string {
    const text = pick(ODDITY);
    if (text === "roll twice" && depth < MAX_DEPTH) {
      return `${firstWord(lookup(ODDITY, roll("1d10+1")))} and ${firstWord(lookup(ODDITY, roll("1d10+1")))}`;
    }
    return firstWord(text);
  }

  function rollBeast(): { habitat: string; kind: string } {
    const habitat = pick(BEAST_HABITAT);
    const kind = pickSlash(lookup(BEASTS[habitat] ?? BEASTS.earthbound!, roll("1d12")));
    return { habitat, kind };
  }

  let category: CreatureCategory;
  if (categoryChoice === "roll") {
    let total = roll("1d12");
    if (wild) total = Math.max(1, Math.min(12, total + safetyRaw));
    category = categoryFromRoll(total);
  } else {
    category = categoryChoice;
  }

  let kind = "human";
  let sizeHint: CreatureSize | null = null;
  let quantityHint: "group" | null = null;
  const impliedTags: string[] = [];
  let intelligent = category === "humanoid" || category === "human";

  if (category === "monster") {
    const sub = pick(MONSTER_SUB);
    if (sub === "legendary") {
      const row = pick(LEGENDARY);
      if (row === "oddity + huge") {
        kind = `${rollOddity(0)} oddity`;
        sizeHint = "huge";
      } else if (row === "dragon/titan + color") {
        kind = `${firstWord(pick(COLOR))} ${pickSlash("dragon/titan")}`;
        sizeHint = "huge";
      } else if (row === "dragon/titan + beast") {
        kind = `${pickSlash("dragon/titan")} ${rollBeast().kind}`;
        sizeHint = "huge";
      } else if (row === "dragon/titan") {
        kind = pickSlash("dragon/titan");
        sizeHint = "huge";
      } else {
        kind = rollBeast().kind;
        sizeHint = "huge";
      }
    } else if (sub === "supernatural") {
      const row = pick(SUPERNATURAL);
      if (row === "elemental (element)") {
        kind = `${firstWord(pick(ELEMENT))} elemental`;
        impliedTags.push("magical");
      } else if (row === "divine/demonic lord") {
        kind = pickSlash("divine lord/demonic lord");
        impliedTags.push("divine");
        intelligent = true;
      } else if (row === "wight/wraith" || row === "wisp/ghost/specter") {
        kind = pickSlash(row);
        impliedTags.push("undead");
      } else {
        kind = pickSlash(row);
      }
    } else {
      const row = pick(FEARSOME);
      if (row === "beast + ability") {
        kind = `${rollBeast().kind} (${pickAndResolve(ABILITY, 0)})`;
      } else if (row === "beast + oddity") {
        kind = `${rollOddity(0)} ${rollBeast().kind}`;
      } else if (row === "beast + large") {
        kind = rollBeast().kind;
        sizeHint = "large";
      } else {
        kind = pickSlash(row);
        if (row === "slime/ooze") impliedTags.push("amorphous");
      }
    }
  } else if (category === "beast") {
    const beast = rollBeast();
    kind = beast.kind;
    if (beast.habitat === "airborne") impliedTags.push("flying");
  } else if (category === "humanoid") {
    const sub = pick(HUMANOID_SUB);
    const row = lookup(HUMANOIDS[sub] ?? HUMANOIDS.common!, roll("1d12"));
    if (row === "human + monster") {
      kind = "human with monstrous traits";
    } else if (row === "human + beast") {
      kind = `human with ${rollBeast().kind} traits`;
    } else if (row === "werebeast") {
      kind = `were${rollBeast().kind}`;
    } else if (row === "cyclops/giant" || row === "ogre/troll") {
      kind = pickSlash(row);
      sizeHint = "large";
    } else if (row === "halfling" || row === "dwarf/gnome") {
      kind = pickSlash(row);
      sizeHint = "small";
    } else if (row === "mixed party") {
      kind = "mixed party";
      quantityHint = "group";
    } else if (row === "major undead" || row === "minor undead") {
      kind = row;
      impliedTags.push("undead");
    } else {
      kind = pickSlash(row);
    }
  }

  let size: CreatureSize;
  if (sizeChoice !== "roll") size = sizeChoice;
  else if (sizeHint) size = sizeHint;
  else size = lookup(SIZE_ROWS, roll("1d12")) as CreatureSize;

  const stats = SIZE_STATS[size];
  let quantityRoll = roll("1d12");
  let quantityRow =
    stats.quantity.find((row) => quantityRoll >= row.min && quantityRoll <= row.max) ??
    stats.quantity[0]!;
  if (quantityHint === "group") {
    quantityRow = stats.quantity.find((row) => row.tag === "group") ?? quantityRow;
  }
  const appearing =
    quantityRow.appearing === "1" ? "1" : String(opts.roll(quantityRow.appearing).total);

  const toughnessRoll = roll("1d12");
  const toughness = TOUGHNESS.find(
    (row) => toughnessRoll >= row.min && toughnessRoll <= row.max,
  )!;
  let hp = Math.max(1, Math.ceil(quantityRow.hp * toughness.hpMult));
  let die = shiftDie(quantityRow.damage, toughness.dieShift);
  let damageBonus = toughness.damageBonus;
  const twice = toughness.twice;

  const attackRoll = roll("1d12");
  const attacks =
    attackRoll === 12
      ? [roll("1d10+1"), roll("1d10+1")].map(
          (n) => ATTACK.find((row) => n >= row.min && n <= row.max) ?? ATTACK[0]!,
        )
      : [ATTACK.find((row) => attackRoll >= row.min && attackRoll <= row.max) ?? ATTACK[0]!];
  const attackTags: string[] = [];
  let pierce = false;
  let ignoresArmor = false;
  for (const attack of attacks) {
    damageBonus += attack.damageBonus;
    if (attack.tag) attackTags.push(attack.tag);
    if (attack.pierce) pierce = true;
    if (attack.ignoresArmor) ignoresArmor = true;
  }

  const defenseRoll = roll("1d12");
  const defense = DEFENSE.find((row) => defenseRoll >= row.min && defenseRoll <= row.max)!;
  let armor = defense.armor;

  const featureTags: string[] = [...impliedTags];
  const featureRolls: number[] = [];
  const firstFeature = roll("1d12");
  if (firstFeature === 11) featureRolls.push(roll("1d10"), roll("1d10"));
  else if (firstFeature === 12) featureRolls.push(roll("1d10"), roll("1d10"), roll("1d10"));
  else featureRolls.push(firstFeature);

  for (const n of featureRolls) {
    let tag = lookup(COMMON_TAGS, n);
    if (tag === "unusual") tag = lookup(UNCOMMON_TAGS, roll("1d12"));
    if (tag === "vulnerable" || tag === "resistant" || tag === "immune") {
      tag = `${tag} (${firstWord(pick(DAMAGE_SOURCES))})`;
    }
    featureTags.push(tag);
  }

  if (featureTags.some((tag) => tag === "cautious")) {
    hp = Math.max(1, hp - Math.ceil(quantityRow.hp * 0.25));
  }
  if (featureTags.some((tag) => tag === "divine")) {
    hp = Math.max(1, Math.ceil(hp * 1.25));
    damageBonus += 2;
  }
  if (featureTags.some((tag) => tag === "devious")) {
    damageBonus -= 1;
  }

  const adjective = pick(ADJECTIVE);
  const age = pick(AGE);
  const alignment = pick(ALIGNMENT);
  const activity = pick(ACTIVITY);
  const color = pick(COLOR);

  const tags = unique([
    ...featureTags,
    ...(quantityRow.tag !== "solitary" ? [] : []),
  ]);
  const otherTags = tags.filter((tag) => tag !== alignment && tag !== size && tag !== quantityRow.tag);

  let damage = formatDamage(die, damageBonus, twice);
  if (pierce) damage = `${damage} + 1d3 pierce`;
  const damageBits = [stats.range, ...unique(attackTags)];
  if (ignoresArmor && !damageBits.includes("ignores armor")) damageBits.push("ignores armor");

  const owned = intelligent || featureTags.includes("intelligent");
  const bootyFormula = rollableDamage(formatDamage(die, 0, twice));
  let booty = "none";
  if (bootyFormula) {
    const treasure = rollTreasure({
      damage: bootyFormula,
      amount: 1,
      wealthy: false,
      column: owned ? "owned" : "inherent",
      roll: (formula) => opts.roll(formula),
    });
    const items = treasure.lines
      .map((line) => line.item)
      .filter((item) => item && !/^nothing\b/i.test(item));
    if (items.length) booty = items.join(", ");
  }
  if (featureTags.includes("hoarder") && booty !== "none") booty = `${booty} (hoard)`;

  const wants = WANTS_BY_ACTIVITY[activity] ?? `to keep ${firstWord(activity)}`;
  const description = `a ${firstWord(adjective)}, ${firstWord(age)}, ${firstWord(color)} ${kind}, ${activity}.`;

  const moves: string[] = [];
  if (featureTags.includes("stealthy")) moves.push("Wait and watch in silence");
  if (featureTags.includes("organized")) moves.push("Set a plan and stick to it");
  if (featureTags.includes("intelligent")) moves.push("See the bigger picture");
  if (featureTags.includes("devious")) moves.push("Trick them into a worse position");
  if (featureTags.includes("flying")) moves.push("Take to the air");
  if (featureTags.includes("magical")) moves.push(`Work ${firstWord(pick(MAGIC_TYPE))} magic`);
  if (featureTags.includes("planar")) moves.push("Call on its home plane");
  if (featureTags.includes("terrifying")) moves.push("Strike fear into those who behold it");
  if (featureTags.includes("cautious")) moves.push("Stay out of harm's way");
  if (quantityRow.tag === "horde") moves.push("Attack as a horde");
  else if (quantityRow.tag === "group") moves.push("Attack as a group");
  if (attacks.some((attack) => attack.text === "deterring")) moves.push("Keep enemies at bay");
  if (attacks.some((attack) => attack.text === "ranged")) moves.push("Strike from a distance");
  moves.push(`Focus on ${activity}`);
  if (kind.includes("(")) moves.push(`Use ${kind.slice(kind.indexOf("(") + 1, kind.indexOf(")"))}`);
  const filled = unique(moves);
  while (filled.length < 3) {
    const extra = [
      "Press the attack",
      "Defend its ground",
      "Flee when overmatched",
      "Seize an opening",
    ][filled.length]!;
    if (!filled.includes(extra)) filled.push(extra);
    else break;
  }
  const finalMoves = filled.slice(0, 5);

  const name = givenName || titleCase(`${firstWord(adjective)} ${kind.replace(/\s*\(.*\)$/, "")}`);
  const tagLine = unique([alignment, size, quantityRow.tag, ...otherTags]).join(", ");
  const attackName = category === "humanoid" || category === "human" ? "weapon" : "bite";
  const notation = `${name} (${tagLine}): ${description} HP ${hp}; Armor ${armor}; Damage ${attackName} ${damage} (${damageBits.join(", ")}); Booty ${booty}; Wants ${wants}; Moves ${finalMoves.map((move) => `▸ ${move}`).join(" ")}`;

  return {
    name,
    category,
    categoryChoice,
    sizeChoice,
    kind,
    alignment,
    size,
    range: stats.range,
    quantity: quantityRow.tag,
    appearing: quantityRow.tag === "horde" ? `${appearing} per wave` : appearing,
    tags: unique([alignment, size, quantityRow.tag, ...otherTags]),
    description,
    hp,
    armor,
    damage: `${attackName} ${damage} (${damageBits.join(", ")})`,
    damageFormula: formatDamage(die, damageBonus, twice),
    booty,
    wants,
    moves: finalMoves,
    notation,
    toughness: toughness.text,
    attack: unique(attacks.map((attack) => attack.text)).join(", "),
    defense: defense.text,
    activity,
    wild,
  };
}
