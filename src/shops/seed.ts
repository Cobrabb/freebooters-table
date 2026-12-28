import { catalogEquipment } from "../gear/armor.js";
/**
 * Default marketplace shops from FotF2e Basic Rules (3-13-2019) Marketplace.
 * One shop per item type. Seeded when the shops table is empty.
 *
 * Silver null = not listed (e.g. punch/kick, spellbook, formula-priced services).
 */

import type { ShopItem } from "./document.js";

export type SeedShop = {
  id: string;
  name: string;
  active: boolean;
  items: Omit<ShopItem, "id">[];
};

function item(
  description: string,
  silver: number | null,
  weight: number,
  tags: string,
  uses: number | null = null,
): Omit<ShopItem, "id"> {
  return { description, silver, weight, tags, uses, equipment: catalogEquipment(description) };
}

/** FotF Marketplace catalog, split by type. */
export const DEFAULT_SHOPS: SeedShop[] = [
  {
    id: "seed-melee-weapons",
    name: "Melee Weapons",
    active: true,
    items: [
      item("punch/kick", null, 0, "hand"),
      item("blackjack/sap", 3, 0, "hand, stun, damage 1"),
      item("staff", 6, 1, "close, 2h, damage 1d4"),
      item("knife", 6, 0, "precise, hand, damage 1d4"),
      item("hatchet", 10, 1, "throw, close, near, damage 1d4"),
      item("dagger", 12, 0, "hand, precise, 1 pierce, damage 1d4"),
      item("club/cudgel", 8, 1, "close, stun, damage 1d6"),
      item("mace", 12, 1, "close, forceful, stun, damage 1d6"),
      item("shortsword", 12, 1, "close, damage 1d6"),
      item("warhammer", 12, 1, "close, 1 pierce, damage 1d6"),
      item("pick", 18, 1, "close, awkward, 2 pierce, damage 1d6"),
      item("axe", 16, 2, "close, damage 1d8"),
      item("sword", 18, 2, "close, damage 1d8"),
      item("spear", 16, 2, "throw, reach, near, damage 1d8"),
      item("flail", 20, 2, "close, forceful, damage 1d8"),
      item("polearm", 24, 3, "reach, awkward, 2h, damage 1d10"),
      item("great hammer", 26, 4, "close, forceful, rare, 2h, damage 1d10"),
      item("great axe", 30, 3, "close, rare, 2h, damage 1d10"),
      item("great sword", 38, 3, "close, reach, rare, 2h, damage 1d10"),
    ],
  },
  {
    id: "seed-ranged-weapons",
    name: "Ranged Weapons",
    active: true,
    items: [
      item("throwing knife", 8, 0, "throw, hand, near, precise, damage 1d4"),
      item("sling", 6, 0, "near, far, damage 1d4"),
      item("shortbow", 16, 1, "near, far, 2h, damage 1d6"),
      item("light crossbow", 20, 1, "near, far, reload, 1 pierce, 2h, damage 1d6"),
      item("longbow", 24, 1, "near, far, 2h, damage 1d8"),
      item("heavy crossbow", 30, 1, "near, far, reload, 2 pierce, 2h, damage 1d8"),
    ],
  },
  {
    id: "seed-ammunition",
    name: "Ammunition",
    active: true,
    items: [
      item("slingstones", 1, 0, "3 ammo, ammunition, for sling", 3),
      item("arrows", 6, 0, "3 ammo, ammunition, for bows", 3),
      item("bolts", 16, 1, "3 ammo, ammunition, for crossbows", 3),
    ],
  },
  {
    id: "seed-armor-shields",
    name: "Armor & Shields",
    active: true,
    items: [
      item("leather armor", 30, 1, "1 armor"),
      item("scale armor", 60, 3, "2 armor"),
      item("chainmail", 90, 2, "2 armor"),
      item("splint armor", 120, 4, "awkward, 3 armor"),
      item("plate armor", 200, 6, "awkward, rare, 4 armor"),
      item("buckler", 15, 1, "small, +1 armor"),
      item("shield", 25, 2, "+1 armor"),
    ],
  },
  {
    id: "seed-containers",
    name: "Containers",
    active: true,
    items: [
      item("waterskin", 1, 0, ""),
      item("belt pouch", 1, 0, ""),
      item("large sack", 1, 0, ""),
      item("shoulder bag", 2, 0, ""),
      item("backpack", 5, 0, ""),
      item("scrollcase", 2, 0, ""),
      item("quiver", 4, 0, ""),
      item("saddlebags", 7, 1, ""),
    ],
  },
  {
    id: "seed-provisions",
    name: "Provisions",
    active: true,
    items: [
      item("rations", 4, 1, "7 uses", 7),
      item("spirits (1 pint)", 15, 0, ""),
      item("grog (1 quart)", 1, 1, ""),
      item("fine wine (1 pint)", 10, 0, ""),
      item("poor meal", 1, 0, "feeds 3"),
      item("hearty meal", 1, 0, ""),
      item("feast", 12, 0, "feeds 6"),
    ],
  },
  {
    id: "seed-clothing",
    name: "Clothing",
    active: true,
    items: [
      item("poor clothes", 1, 0, "worn"),
      item("common clothes", 3, 0, "worn"),
      item("quality clothes", 10, 0, "worn"),
      item("official vestment", 20, 0, "worn"),
      item("winter cloak", 5, 0, "worn"),
      item("exquisite clothes", 50, 0, "worn"),
    ],
  },
  {
    id: "seed-gear",
    name: "Gear",
    active: true,
    items: [
      item("adventuring gear", 20, 2, "5 uses", 5),
      item("rope", 3, 1, "50 feet"),
      item("animal snare", 2, 1, ""),
      item("bedroll", 2, 1, ""),
      item("animal trap", 4, 1, ""),
      item("fishing net", 4, 1, ""),
      item("fishing pole", 3, 0, ""),
      item("grappling hook", 7, 1, ""),
      item("tent", 7, 3, ""),
    ],
  },
  {
    id: "seed-illumination",
    name: "Illumination",
    active: true,
    items: [
      item("tinderbox", 3, 0, "includes flint, steel, tinder"),
      item("candles", 2, 0, "dim, 3 duration, 5 uses", 5),
      item("torches", 3, 1, "3 duration, 3 uses", 3),
      item("lantern", 15, 1, "5 duration, needs oil"),
      item("flask of lamp oil", 5, 1, "burn, fragile, 2 uses", 2),
    ],
  },
  {
    id: "seed-tools",
    name: "Tools",
    active: true,
    items: [
      item("whetstone", 1, 0, ""),
      item("prybar or shovel", 5, 2, "1d6 damage, close, awkward, 2h"),
      item("pole", 2, 1, "10' long"),
      item("lockpicks", 10, 0, ""),
      item("writing kit", 10, 0, ""),
      item("crafting tools", 20, 1, "specify craft"),
      item("mapping tools", 12, 0, ""),
    ],
  },
  {
    id: "seed-specialty-items",
    name: "Specialty Items",
    active: true,
    items: [
      item("antitoxin", 10, 0, "1 use", 1),
      item("bandages", 3, 0, "slow, heal 1, 3 uses", 3),
      item("herbs & poultices", 10, 1, "slow, heal 1d4, 2 uses", 2),
      item("healer's kit", 24, 1, "slow, heal 1d6, 2 uses", 2),
      item("healing potion", 50, 0, "rare, fragile, heal 1d8, 1 use", 1),
      item("book", 12, 1, "6 uses", 6),
      item("spellbook", null, 1, "magic-user starting gear"),
      item("spell component", 2, 0, "1 use, grants +1 power", 1),
    ],
  },
  {
    id: "seed-lodging",
    name: "Lodging",
    active: true,
    items: [
      item("camping/squatting", null, 0, "heal 2d4 +CON per week"),
      item("poor inn", 8, 0, "-CHA/week, meals included, heal 2d6 +CON per week"),
      item("modest inn", 16, 0, "-CHA/week, meals included, heal 2d8 +CON per week"),
      item(
        "comfortable inn",
        32,
        0,
        "-CHA/week, meals included, heal 2d10 +CON per week",
      ),
    ],
  },
  {
    id: "seed-services-wages",
    name: "Services & Wages",
    active: true,
    items: [
      item("repairs", null, 0, "1/4 list cost of item"),
      item("custom item", null, 0, "2x listed cost of item"),
      item("hireling", null, 0, "1 share of the booty"),
      item("porter", 1, 0, "1/day"),
      item("unskilled laborer", 8, 0, "1/week"),
      item("town watch", 10, 0, "1/week, room and board included"),
      item("soldier", 12, 0, "1/week, room and board included"),
      item("skilled laborer", 14, 0, "1/week"),
      item("healer", 16, 0, "1/week"),
      item("specialist", 18, 0, "1/week"),
      item('"companion"', null, 0, "10-CHA/night"),
      item("entertainer", null, 0, "1-3/performance"),
      item("armed escort (safe route)", 2, 0, "per guard per day"),
      item("armed escort (unsafe route)", 4, 0, "per guard per day"),
      item("armed escort (dangerous route)", 8, 0, "per guard per day"),
      item("armed escort (perilous route)", 10, 0, "per guard per day"),
      item("common murder", 25, 0, ""),
      item("assassination", 120, 0, ""),
    ],
  },
  {
    id: "seed-transport",
    name: "Transport",
    active: true,
    items: [
      item("donkey/mule", 25, 0, "cap. 12, 8 hp"),
      item("packhorse", 40, 0, "cap. 18, 12 hp"),
      item("riding horse", 150, 0, "cap. 14, 10 hp, fast"),
      item("warhorse", 300, 0, "cap. 22, 16 hp"),
      item("cart", 40, 0, "cap. 32"),
      item("wagon", 80, 0, "cap. 40"),
      item("raft/sledge", 30, 0, "cap. 16"),
      item("barge", 100, 0, "cap. 52"),
      item("river boat", 200, 0, "cap. 80"),
      item("merchant ship", 5000, 0, "cap. 500"),
      item("war ship", 20000, 0, "cap. 250"),
    ],
  },
  {
    id: "seed-passage",
    name: "Passage",
    active: true,
    items: [
      item("passage (safe route)", 1, 0, "1/day"),
      item("passage (unsafe route)", 5, 0, "1/day"),
      item("passage (dangerous route)", 10, 0, "1/day"),
      item("passage (perilous route)", 20, 0, "1/day"),
    ],
  },
  {
    id: "seed-real-estate",
    name: "Real Estate",
    active: true,
    items: [
      item("hovel", 50, 0, ""),
      item("cottage", 250, 0, ""),
      item("house", 2500, 0, ""),
      item("manse", 10000, 0, ""),
      item("keep/tower", 75000, 0, ""),
      item("castle/citadel", 250000, 0, ""),
      item("grand castle", 500000, 0, ""),
      item("upkeep", null, 0, "1% of cost per month"),
    ],
  },
];
