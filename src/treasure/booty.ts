/**
 * Beasts & Booty (3-6-2019) treasure tables, book pages 10–13.
 * The caller rolls every die so those rolls can be published without the result text.
 */

import { rollWizardSpellName } from "../chargen/engine.js";

export const BOOTY_MAX = 16;
/** Initial booty rolls requested in one press. Larger values are rejected. */
export const MAX_TREASURE_AMOUNT = 200;
/** Extra "roll again" booty rolls after the requested amount. */
export const MAX_ROLL_AGAINS = 40;
const MAX_DEPTH = 16;

export type TreasureColumn = "inherent" | "owned";

export type TreasureLine = {
  item: string;
  value: number;
  spells: string[];
};

export type DieRoll = {
  formula: string;
  results: number[];
  faces: { sides: number; value: number }[];
  modifier: number;
  total: number;
};

export type TreasureRoller = (formula: string) => DieRoll;

type Quality = "normal" | "fine" | "exquisite";

type Flags = {
  quality: Quality;
  magical: boolean;
  jewelled: boolean;
  monster: boolean;
  shield: boolean;
};

type Resolved = { text: string; flags: Flags; spells: string[] };

type RerollTable =
  | "property"
  | "incidental"
  | "common"
  | "useful"
  | "art"
  | "armor";

type ItemColumn = "incidental" | "common" | "useful";
type ValColumn = "trade" | "art" | "gem" | "rarity" | "unique";

type Node =
  | { type: "text"; text: string }
  | { type: "nothing" }
  | { type: "currency" }
  | { type: "oneRation" }
  | { type: "rations"; divisor: number | null }
  | { type: "bodyPart" }
  | { type: "item"; categoryDie: string }
  | { type: "itemColumn"; column: ItemColumn; rowDie: string }
  | { type: "valuable"; categoryDie: string }
  | { type: "valuableColumn"; column: ValColumn; rowDie: string }
  | { type: "weapon" }
  | { type: "armor" }
  | { type: "specialty"; suffix: "tools" | "supplies" | "supply" }
  | { type: "bookScroll" }
  | { type: "spellScroll" }
  | { type: "spellbook" }
  | { type: "foodstuffs" }
  | {
      type: "reroll";
      table: RerollTable;
      die: string;
      quality?: Quality;
      shield?: boolean;
    }
  | {
      type: "flagged";
      quality?: Quality;
      magical?: boolean;
      jewelled?: boolean;
      monster?: boolean;
      node: Node;
    }
  | { type: "unresolved"; text: string };

type Band<T> = { min: number; max: number; value: T };

const text = (value: string): Node => ({ type: "text", text: value });

function blankFlags(): Flags {
  return {
    quality: "normal",
    magical: false,
    jewelled: false,
    monster: false,
    shield: false,
  };
}

function raiseQuality(current: Quality, next: Quality | undefined): Quality {
  if (!next) return current;
  const rank: Record<Quality, number> = { normal: 0, fine: 1, exquisite: 2 };
  return rank[next] > rank[current] ? next : current;
}

function mergeFlags(
  flags: Flags,
  extra: {
    quality?: Quality;
    magical?: boolean;
    jewelled?: boolean;
    monster?: boolean;
    shield?: boolean;
  },
): Flags {
  return {
    quality: raiseQuality(flags.quality, extra.quality),
    magical: flags.magical || extra.magical === true,
    jewelled: flags.jewelled || extra.jewelled === true,
    monster: flags.monster || extra.monster === true,
    shield: flags.shield || extra.shield === true,
  };
}

function pickBand<T>(bands: Band<T>[], roll: number): T | null {
  return bands.find((band) => roll >= band.min && roll <= band.max)?.value ?? null;
}

function pickNode(bands: Band<Node>[], roll: number): Node {
  return pickBand(bands, roll) ?? { type: "text", text: `unresolved ${roll}` };
}

const BODY_PART: Band<string>[] = [
  { min: 1, max: 3, value: "skin/hide/fur/shell" },
  { min: 4, max: 4, value: "blood/ichor" },
  { min: 5, max: 5, value: "internal organ" },
  { min: 6, max: 6, value: "gland/sac/node" },
  { min: 7, max: 7, value: "apendage/limb" },
  { min: 8, max: 8, value: "sinew/muscle/bone" },
  { min: 9, max: 9, value: "teeth/tusk/horns" },
  { min: 10, max: 10, value: "ears/nose/tongue" },
  { min: 11, max: 11, value: "eyes/sensory organs" },
  { min: 12, max: 12, value: "brain" },
];

const PROPERTY: Band<Node>[] = [
  { min: 1, max: 2, value: text("protection/ward") },
  { min: 3, max: 3, value: text("spice/perfume") },
  { min: 4, max: 4, value: text("ink/dye/stain") },
  { min: 5, max: 5, value: text("narcotic/aphrodisiac") },
  { min: 6, max: 7, value: text("poison") },
  { min: 8, max: 9, value: text("curative/restorative") },
  { min: 10, max: 10, value: text("spell component") },
  { min: 11, max: 11, value: { type: "specialty", suffix: "supply" } },
  {
    min: 12,
    max: 12,
    value: { type: "reroll", table: "property", die: "1d10+1", quality: "fine" },
  },
];

const SPECIALTY: Band<string>[] = [
  { min: 1, max: 1, value: "cookery/brewing" },
  { min: 2, max: 3, value: "poison/alchemy" },
  { min: 4, max: 4, value: "stealth/espionage" },
  { min: 5, max: 5, value: "cartography/navigation" },
  { min: 6, max: 6, value: "travel/transportation" },
  { min: 7, max: 7, value: "architecture" },
  { min: 8, max: 8, value: "smithing/forging" },
  { min: 9, max: 9, value: "engineering" },
  { min: 10, max: 10, value: "healing/apothecary" },
  { min: 11, max: 11, value: "divination" },
  { min: 12, max: 12, value: "invention/wizardry" },
];

const WEAPON: Band<string>[] = [
  { min: 1, max: 1, value: "staff" },
  { min: 2, max: 3, value: "knife/dagger/shortsword" },
  { min: 4, max: 5, value: "club/cudgel/mace" },
  { min: 6, max: 6, value: "spear/flail/polearm" },
  { min: 7, max: 8, value: "sword/axe/warhammer" },
  { min: 9, max: 9, value: "great weapon" },
  { min: 10, max: 11, value: "sling/bow/crossbow" },
  { min: 12, max: 12, value: "exotic/unusual" },
];

const ARMOR: Band<Node>[] = [
  { min: 1, max: 2, value: text("buckler/shield") },
  { min: 3, max: 3, value: text("furs/hide") },
  { min: 4, max: 6, value: text("leather") },
  { min: 7, max: 7, value: text("scale armor") },
  { min: 8, max: 8, value: text("chainmail") },
  { min: 9, max: 9, value: text("splint armor") },
  { min: 10, max: 10, value: text("plate armor") },
  {
    min: 11,
    max: 11,
    value: { type: "reroll", table: "armor", die: "1d8+2", shield: true },
  },
  {
    min: 12,
    max: 12,
    value: { type: "reroll", table: "armor", die: "1d10", quality: "fine" },
  },
];

const columnDie = "1d12";

const INCIDENTAL: Band<Node>[] = [
  { min: 1, max: 1, value: text("decanter/vessel/cup") },
  { min: 2, max: 2, value: text("pots/pans/cauldron") },
  { min: 3, max: 3, value: text("dishware/utensils") },
  { min: 4, max: 4, value: text("tools/hardware") },
  { min: 5, max: 5, value: text("bedding") },
  { min: 6, max: 6, value: text("trophy/keepsake") },
  { min: 7, max: 7, value: text("candlestick/lamp") },
  { min: 8, max: 8, value: text("rope/chain/net") },
  { min: 9, max: 9, value: text("rug/mat/carpet") },
  { min: 10, max: 10, value: text("flag/banner") },
  {
    min: 11,
    max: 11,
    value: { type: "reroll", table: "incidental", die: "1d10", quality: "fine" },
  },
  {
    min: 12,
    max: 12,
    value: { type: "itemColumn", column: "common", rowDie: columnDie },
  },
];

const COMMON: Band<Node>[] = [
  { min: 1, max: 1, value: text("footwear/shoes/boots") },
  { min: 2, max: 2, value: text("clothing/gloves/cloak") },
  { min: 3, max: 3, value: text("hat/helmet/mask") },
  { min: 4, max: 4, value: text("trinket/charm/talisman") },
  { min: 5, max: 5, value: text("grog/spirits/wine") },
  { min: 6, max: 6, value: text("pouch/pack/saddlebags") },
  { min: 7, max: 7, value: text("box/barrel/coffer/chest") },
  { min: 8, max: 8, value: text("soap/musk/perfume") },
  { min: 9, max: 9, value: text("holy/arcane symbol") },
  { min: 10, max: 10, value: text("conveyance/cart/wagon") },
  {
    min: 11,
    max: 11,
    value: { type: "reroll", table: "common", die: "1d10", quality: "fine" },
  },
  {
    min: 12,
    max: 12,
    value: { type: "itemColumn", column: "useful", rowDie: columnDie },
  },
];

const USEFUL: Band<Node>[] = [
  { min: 1, max: 1, value: text("evidence/message/map") },
  { min: 2, max: 2, value: text("tools/crowbar/shovel") },
  { min: 3, max: 3, value: { type: "foodstuffs" } },
  { min: 4, max: 4, value: { type: "bookScroll" } },
  { min: 5, max: 5, value: text("key/lockpick/password") },
  { min: 6, max: 6, value: text("healing supplies") },
  { min: 7, max: 7, value: text("illumination") },
  { min: 8, max: 8, value: text("fuel/ammunition") },
  { min: 9, max: 9, value: { type: "specialty", suffix: "tools" } },
  { min: 10, max: 10, value: { type: "unresolved", text: "weapon/armor" } },
  {
    min: 11,
    max: 11,
    value: { type: "reroll", table: "useful", die: "1d10", quality: "fine" },
  },
  { min: 12, max: 12, value: { type: "valuable", categoryDie: columnDie } },
];

const TRADE: Band<Node>[] = [
  { min: 1, max: 1, value: text("grain/lumber/stone") },
  { min: 2, max: 2, value: text("preserved food") },
  { min: 3, max: 3, value: text("pottery/glassware") },
  { min: 4, max: 4, value: text("furs/hides/textiles") },
  { min: 5, max: 5, value: text("herbs/ingredients") },
  { min: 6, max: 6, value: text("raw ore/ingots") },
  { min: 7, max: 7, value: text("beer/wine/spirits") },
  { min: 8, max: 8, value: text("spices/tea/tobacco") },
  {
    min: 9,
    max: 9,
    value: { type: "flagged", monster: true, node: { type: "bodyPart" } },
  },
  { min: 10, max: 10, value: text("contraband") },
  { min: 11, max: 11, value: { type: "unresolved", text: "weapons/armor" } },
  { min: 12, max: 12, value: { type: "specialty", suffix: "supplies" } },
];

const ART: Band<Node>[] = [
  {
    min: 1,
    max: 1,
    value: {
      type: "flagged",
      quality: "fine",
      node: { type: "itemColumn", column: "common", rowDie: columnDie },
    },
  },
  {
    min: 2,
    max: 2,
    value: {
      type: "flagged",
      quality: "exquisite",
      node: { type: "itemColumn", column: "common", rowDie: columnDie },
    },
  },
  { min: 3, max: 3, value: text("desk/table/shelving") },
  { min: 4, max: 4, value: text("dresser/armoire") },
  { min: 5, max: 5, value: text("sculpture/painting") },
  { min: 6, max: 6, value: text("carpet/rug/tapestry") },
  { min: 7, max: 7, value: text("idol/statue/figurine") },
  { min: 8, max: 8, value: text("mirror/hourglass") },
  { min: 9, max: 9, value: text("musical instrument") },
  {
    min: 10,
    max: 10,
    value: { type: "reroll", table: "art", die: "2d4+1", quality: "fine" },
  },
  {
    min: 11,
    max: 11,
    value: { type: "reroll", table: "art", die: "2d4+1", quality: "exquisite" },
  },
  {
    min: 12,
    max: 12,
    value: { type: "valuableColumn", column: "rarity", rowDie: columnDie },
  },
];

const GEM: Band<Node>[] = [
  { min: 1, max: 1, value: text("uncut/small/flawed gem") },
  { min: 2, max: 2, value: text("handful of gems/jewels") },
  { min: 3, max: 3, value: text("large gem/jewel") },
  { min: 4, max: 4, value: text("charm/holy symbol") },
  { min: 5, max: 5, value: text("ring/earrings") },
  { min: 6, max: 6, value: text("bracelet/anklet/armlet") },
  { min: 7, max: 7, value: text("necklace/amulet/periapt") },
  { min: 8, max: 8, value: text("broach/buckle/pin") },
  { min: 9, max: 9, value: text("circlet/tiara/crown") },
  { min: 10, max: 10, value: text("scepter/sign of office") },
  {
    min: 11,
    max: 11,
    value: { type: "flagged", jewelled: true, node: { type: "armor" } },
  },
  {
    min: 12,
    max: 12,
    value: { type: "flagged", jewelled: true, node: { type: "weapon" } },
  },
];

const RARITY: Band<Node>[] = [
  { min: 1, max: 2, value: text("salve/ointment/potion/elixir") },
  { min: 3, max: 3, value: { type: "spellScroll" } },
  {
    min: 4,
    max: 4,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "incidental", rowDie: columnDie },
    },
  },
  {
    min: 5,
    max: 5,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "common", rowDie: "1d10" },
    },
  },
  {
    min: 6,
    max: 6,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "useful", rowDie: "1d10" },
    },
  },
  {
    min: 7,
    max: 7,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "valuableColumn", column: "gem", rowDie: columnDie },
    },
  },
  {
    min: 8,
    max: 8,
    value: { type: "flagged", magical: true, node: text("wand/staff/rod/orb") },
  },
  { min: 9, max: 9, value: { type: "spellbook" } },
  {
    min: 10,
    max: 10,
    value: { type: "flagged", magical: true, node: { type: "weapon" } },
  },
  {
    min: 11,
    max: 11,
    value: { type: "flagged", magical: true, node: { type: "armor" } },
  },
  { min: 12, max: 12, value: text("divine symbol/object") },
];

const UNIQUE: Band<Node>[] = [
  {
    min: 1,
    max: 1,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "incidental", rowDie: columnDie },
    },
  },
  {
    min: 2,
    max: 2,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "common", rowDie: "1d10" },
    },
  },
  {
    min: 3,
    max: 4,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "itemColumn", column: "useful", rowDie: "1d10" },
    },
  },
  {
    min: 5,
    max: 5,
    value: {
      type: "flagged",
      magical: true,
      node: { type: "valuableColumn", column: "gem", rowDie: columnDie },
    },
  },
  {
    min: 6,
    max: 6,
    value: { type: "flagged", magical: true, node: text("wand/staff/rod/orb") },
  },
  {
    min: 7,
    max: 8,
    value: { type: "flagged", magical: true, node: { type: "weapon" } },
  },
  {
    min: 9,
    max: 10,
    value: { type: "flagged", magical: true, node: { type: "armor" } },
  },
  { min: 11, max: 12, value: text("divine symbol/relic") },
];

const ITEM_COLUMNS: Record<ItemColumn, Band<Node>[]> = {
  incidental: INCIDENTAL,
  common: COMMON,
  useful: USEFUL,
};

const VAL_COLUMNS: Record<ValColumn, Band<Node>[]> = {
  trade: TRADE,
  art: ART,
  gem: GEM,
  rarity: RARITY,
  unique: UNIQUE,
};

const REROLL_TABLES: Record<RerollTable, Band<Node>[]> = {
  property: PROPERTY,
  incidental: INCIDENTAL,
  common: COMMON,
  useful: USEFUL,
  art: ART,
  armor: ARMOR,
};

type BootySide = { node: Node; again: boolean };
type BootyRow = { inherent: BootySide; owned: BootySide; value: string };

const side = (node: Node, again = false): BootySide => ({ node, again });

const BOOTY: BootyRow[] = [
  {
    inherent: side({ type: "nothing" }),
    owned: side({ type: "nothing" }),
    value: "0",
  },
  {
    inherent: side({ type: "oneRation" }),
    owned: side({ type: "currency" }),
    value: "1d4",
  },
  {
    inherent: side({ type: "bodyPart" }),
    owned: side({ type: "item", categoryDie: "1d10" }),
    value: "2d6",
  },
  {
    inherent: side({ type: "rations", divisor: 5 }),
    owned: side({ type: "currency" }, true),
    value: "4d6",
  },
  {
    inherent: side({ type: "bodyPart" }),
    owned: side({ type: "currency" }),
    value: "(4d6) x 2",
  },
  {
    inherent: side({ type: "rations", divisor: 4 }),
    owned: side({ type: "item", categoryDie: "1d12" }, true),
    value: "(6d6) x 2",
  },
  {
    inherent: side({ type: "bodyPart" }),
    owned: side({ type: "valuable", categoryDie: "1d10" }),
    value: "(3d8) x 5",
  },
  {
    inherent: side({ type: "rations", divisor: 3 }),
    owned: side({ type: "currency" }, true),
    value: "(4d8) x 5",
  },
  {
    inherent: side({ type: "rations", divisor: 2 }),
    owned: side({ type: "currency" }),
    value: "(5d8) x 5",
  },
  {
    inherent: side({ type: "bodyPart" }, true),
    owned: side({ type: "valuable", categoryDie: "1d12" }, true),
    value: "(6d8) x 5",
  },
  {
    inherent: side({ type: "rations", divisor: null }),
    owned: side({ type: "valuable", categoryDie: "1d12" }),
    value: "(8d8) x 5",
  },
  {
    inherent: side({ type: "bodyPart" }, true),
    owned: side({ type: "currency" }, true),
    value: "(10d8) x 5",
  },
  {
    inherent: side({ type: "bodyPart" }),
    owned: side({ type: "valuable", categoryDie: "1d12" }),
    value: "(5d10) x 10",
  },
  {
    inherent: side({ type: "bodyPart" }, true),
    owned: side({ type: "valuable", categoryDie: "1d12" }, true),
    value: "(6d10) x 10",
  },
  {
    inherent: side({ type: "bodyPart" }),
    owned: side({ type: "valuable", categoryDie: "1d8+4" }),
    value: "(8d10) x 10",
  },
  {
    inherent: side({ type: "bodyPart" }, true),
    owned: side({ type: "valuable", categoryDie: "1d6+6" }, true),
    value: "(10d10) x 10",
  },
];

/** 37 → [16, 16, 5]. Totals below 1 are not on the table. */
export function splitBootyRoll(total: number): number[] {
  if (!Number.isInteger(total) || total < 1) return [];
  if (total <= BOOTY_MAX) return [total];
  const sixteens = Math.floor(total / BOOTY_MAX);
  const leftover = total % BOOTY_MAX;
  const parts = Array.from({ length: sixteens }, () => BOOTY_MAX);
  if (leftover > 0) parts.push(leftover);
  return parts;
}

function itemColumnName(roll: number): ItemColumn | null {
  if (roll >= 1 && roll <= 4) return "incidental";
  if (roll >= 5 && roll <= 8) return "common";
  if (roll >= 9 && roll <= 12) return "useful";
  return null;
}

function valuableColumnName(roll: number): ValColumn | null {
  if (roll >= 1 && roll <= 3) return "trade";
  if (roll >= 4 && roll <= 6) return "art";
  if (roll >= 7 && roll <= 9) return "gem";
  if (roll >= 10 && roll <= 11) return "rarity";
  if (roll === 12) return "unique";
  return null;
}

function listedValue(expr: string, roll: TreasureRoller): number {
  if (expr === "0") return 0;
  const multiplied = /^\((\d+d\d+)\) x (\d+)$/.exec(expr);
  if (multiplied) {
    return roll(multiplied[1]!).total * Number(multiplied[2]);
  }
  const simple = /^(\d+d\d+)$/.exec(expr);
  if (!simple) throw new Error(`bad_value:${expr}`);
  return roll(simple[1]!).total;
}

function scaleValue(listed: number, quality: Quality): number {
  if (quality === "exquisite") return listed * 2;
  if (quality === "fine") return Math.round(listed * 1.5);
  return listed;
}

function decorate(label: string, flags: Flags): string {
  const bits: string[] = [];
  if (flags.monster) bits.push("monster");
  if (flags.magical) bits.push("magical");
  if (flags.jewelled) bits.push("jewelled");
  if (flags.quality === "fine") bits.push("fine");
  if (flags.quality === "exquisite") bits.push("exquisite");
  let textOut = bits.length > 0 ? `${bits.join(" ")} ${label}` : label;
  if (flags.shield) textOut = `${textOut} + shield`;
  return textOut;
}

function resolveNode(
  node: Node,
  flags: Flags,
  depth: number,
  roll: TreasureRoller,
): Resolved {
  if (depth > MAX_DEPTH) return { text: "unresolved", flags, spells: [] };

  switch (node.type) {
    case "text":
      return { text: node.text, flags, spells: [] };
    case "nothing":
      return { text: "nothing", flags, spells: [] };
    case "currency":
      return { text: "currency", flags, spells: [] };
    case "oneRation":
      return { text: "1 ration", flags, spells: [] };
    case "rations":
      return {
        text:
          node.divisor == null
            ? "(HP) rations"
            : `(HP/${node.divisor}) rations`,
        flags,
        spells: [],
      };
    case "unresolved":
      return { text: node.text, flags, spells: [] };
    case "flagged":
      return resolveNode(node.node, mergeFlags(flags, node), depth, roll);
    case "foodstuffs": {
      const count = roll("1d6").total;
      return { text: `foodstuffs (${count} rations)`, flags, spells: [] };
    }
    case "bookScroll":
      return {
        text: "book/scroll",
        flags,
        spells: [rollWizardSpellName(roll)],
      };
    case "spellScroll":
      return {
        text: "spell scroll",
        flags,
        spells: [rollWizardSpellName(roll)],
      };
    case "spellbook": {
      const count = Math.max(0, roll("2d4").total);
      const spells: string[] = [];
      for (let i = 0; i < count; i += 1) spells.push(rollWizardSpellName(roll));
      return { text: "spellbook", flags, spells };
    }
    case "specialty": {
      const specialtyRoll = roll("1d12").total;
      const picked =
        pickBand(SPECIALTY, specialtyRoll) ?? `unresolved ${specialtyRoll}`;
      const label =
        node.suffix === "supply"
          ? `supply (${picked})`
          : node.suffix === "tools"
            ? `${picked} tools`
            : `${picked} supplies`;
      return { text: label, flags, spells: [] };
    }
    case "bodyPart": {
      const partRoll = roll("1d12").total;
      const part = pickBand(BODY_PART, partRoll) ?? `unresolved ${partRoll}`;
      const prop = resolveNode(
        pickNode(PROPERTY, roll("1d12").total),
        flags,
        depth + 1,
        roll,
      );
      return {
        text: `${part} (${prop.text})`,
        flags: prop.flags,
        spells: prop.spells,
      };
    }
    case "weapon": {
      const n = roll("1d12").total;
      return {
        text: pickBand(WEAPON, n) ?? `unresolved ${n}`,
        flags,
        spells: [],
      };
    }
    case "armor":
      return resolveNode(
        pickNode(ARMOR, roll("1d12").total),
        flags,
        depth + 1,
        roll,
      );
    case "item": {
      const n = roll(node.categoryDie).total;
      const column = itemColumnName(n);
      if (!column) return { text: `item ${n}`, flags, spells: [] };
      return resolveNode(
        { type: "itemColumn", column, rowDie: columnDie },
        flags,
        depth + 1,
        roll,
      );
    }
    case "itemColumn":
      return resolveNode(
        pickNode(ITEM_COLUMNS[node.column], roll(node.rowDie).total),
        flags,
        depth + 1,
        roll,
      );
    case "valuable": {
      const n = roll(node.categoryDie).total;
      const column = valuableColumnName(n);
      if (!column) return { text: `valuable ${n}`, flags, spells: [] };
      return resolveNode(
        { type: "valuableColumn", column, rowDie: columnDie },
        flags,
        depth + 1,
        roll,
      );
    }
    case "valuableColumn":
      return resolveNode(
        pickNode(VAL_COLUMNS[node.column], roll(node.rowDie).total),
        flags,
        depth + 1,
        roll,
      );
    case "reroll":
      return resolveNode(
        pickNode(REROLL_TABLES[node.table], roll(node.die).total),
        mergeFlags(flags, { quality: node.quality, shield: node.shield }),
        depth + 1,
        roll,
      );
    default:
      return { text: "unresolved", flags, spells: [] };
  }
}

export function rollTreasure(input: {
  damage: string;
  amount: number;
  wealthy: boolean;
  column: TreasureColumn;
  roll: TreasureRoller;
}): { lines: TreasureLine[] } {
  const { damage, amount, wealthy, column, roll } = input;
  const lines: TreasureLine[] = [];
  if (!Number.isInteger(amount) || amount <= 0) return { lines };

  let extras = 0;

  const oneInitial = (fromAgain: boolean) => {
    if (fromAgain) {
      extras += 1;
      if (extras > MAX_ROLL_AGAINS) return;
    }
    const first = roll(damage).total;
    const total = wealthy ? Math.max(first, roll(damage).total) : first;
    if (total < 1) {
      lines.push({ item: `roll ${total}`, value: 0, spells: [] });
      return;
    }
    for (const piece of splitBootyRoll(total)) {
      const row = BOOTY[piece - 1];
      if (!row) continue;
      const entry = row[column];
      const resolved = resolveNode(entry.node, blankFlags(), 0, roll);
      const listed = listedValue(row.value, roll);
      lines.push({
        item: decorate(resolved.text, resolved.flags),
        value: scaleValue(listed, resolved.flags.quality),
        spells: resolved.spells,
      });
      if (entry.again) oneInitial(true);
    }
  };

  const count = Math.min(amount, MAX_TREASURE_AMOUNT);
  for (let i = 0; i < count; i += 1) oneInitial(false);
  return { lines: collapseTreasureLines(lines) };
}

/** One nothing line, then one currency line, then every other item in order. */
export function collapseTreasureLines(lines: TreasureLine[]): TreasureLine[] {
  let nothingCount = 0;
  let nothingValue = 0;
  let currencyCount = 0;
  let currencyValue = 0;
  const rest: TreasureLine[] = [];
  for (const line of lines) {
    if (line.item === "nothing" && line.spells.length === 0) {
      nothingCount += 1;
      nothingValue += line.value;
      continue;
    }
    if (line.item === "currency" && line.spells.length === 0) {
      currencyCount += 1;
      currencyValue += line.value;
      continue;
    }
    rest.push(line);
  }
  const summary: TreasureLine[] = [];
  if (nothingCount > 0) {
    summary.push({
      item: `nothing ×${nothingCount}`,
      value: nothingValue,
      spells: [],
    });
  }
  if (currencyCount > 0) {
    summary.push({
      item: `currency ×${currencyCount}`,
      value: currencyValue,
      spells: [],
    });
  }
  return [...summary, ...rest];
}
