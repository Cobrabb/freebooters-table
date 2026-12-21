/**
 * Beasts & Booty (3-6-2019) creature-creation tables, book pages 2–7.
 * Oddity comes from the Basic Rules details table referenced by "oddity".
 */

export type TableRow = { min: number; max: number; text: string };

const r = (min: number, max: number, text: string): TableRow => ({ min, max, text });
const one = (n: number, text: string): TableRow => r(n, n, text);

export function lookup(rows: TableRow[], total: number): string {
  const hit = rows.find((row) => total >= row.min && total <= row.max);
  return hit?.text ?? `roll ${total}`;
}

export const CATEGORIES = ["monster", "beast", "humanoid", "human"] as const;
export type CreatureCategory = (typeof CATEGORIES)[number];

export const SIZES = ["tiny", "small", "medium", "large", "huge"] as const;
export type CreatureSize = (typeof SIZES)[number];

export const SIZE_ROWS: TableRow[] = [
  one(1, "tiny"),
  r(2, 3, "small"),
  r(4, 9, "medium"),
  r(10, 11, "large"),
  one(12, "huge"),
];

export type SizeStats = {
  size: CreatureSize;
  range: string;
  quantity: { min: number; max: number; tag: "solitary" | "group" | "horde"; appearing: string; hp: number; damage: string }[];
};

export const SIZE_STATS: Record<CreatureSize, SizeStats> = {
  tiny: {
    size: "tiny",
    range: "touch",
    quantity: [
      { min: 1, max: 1, tag: "solitary", appearing: "1", hp: 4, damage: "1d3" },
      { min: 2, max: 6, tag: "group", appearing: "1d6+1", hp: 2, damage: "1d2" },
      { min: 7, max: 12, tag: "horde", appearing: "3d6", hp: 1, damage: "1" },
    ],
  },
  small: {
    size: "small",
    range: "close",
    quantity: [
      { min: 1, max: 2, tag: "solitary", appearing: "1", hp: 6, damage: "1d6" },
      { min: 3, max: 8, tag: "group", appearing: "1d6+1", hp: 3, damage: "1d4" },
      { min: 9, max: 12, tag: "horde", appearing: "3d6", hp: 2, damage: "1d3" },
    ],
  },
  medium: {
    size: "medium",
    range: "close",
    quantity: [
      { min: 1, max: 3, tag: "solitary", appearing: "1", hp: 8, damage: "1d8" },
      { min: 4, max: 9, tag: "group", appearing: "1d6+1", hp: 6, damage: "1d6" },
      { min: 10, max: 12, tag: "horde", appearing: "3d6", hp: 4, damage: "1d6" },
    ],
  },
  large: {
    size: "large",
    range: "reach",
    quantity: [
      { min: 1, max: 8, tag: "solitary", appearing: "1", hp: 16, damage: "1d10" },
      { min: 9, max: 11, tag: "group", appearing: "1d6+1", hp: 12, damage: "1d8" },
      { min: 12, max: 12, tag: "horde", appearing: "3d6", hp: 8, damage: "1d8" },
    ],
  },
  huge: {
    size: "huge",
    range: "near",
    quantity: [
      { min: 1, max: 10, tag: "solitary", appearing: "1", hp: 32, damage: "1d12" },
      { min: 11, max: 12, tag: "group", appearing: "1d6+1", hp: 24, damage: "1d10" },
    ],
  },
};

export const TOUGHNESS: {
  min: number;
  max: number;
  text: string;
  hpMult: number;
  dieShift: number;
  damageBonus: number;
  twice: boolean;
}[] = [
  { min: 1, max: 1, text: "fragile/weak/sheltered", hpMult: 0.5, dieShift: -2, damageBonus: 0, twice: false },
  { min: 2, max: 3, text: "domesticated/civilized", hpMult: 0.75, dieShift: -1, damageBonus: 0, twice: false },
  { min: 4, max: 7, text: "tough/wild/uncivilized", hpMult: 1, dieShift: 0, damageBonus: 0, twice: false },
  { min: 8, max: 10, text: "predator/warrior", hpMult: 1.5, dieShift: 0, damageBonus: 1, twice: false },
  { min: 11, max: 11, text: "leader/veteran/durable", hpMult: 2, dieShift: 1, damageBonus: 1, twice: false },
  { min: 12, max: 12, text: "legendary/ancient", hpMult: 4, dieShift: 0, damageBonus: 2, twice: true },
];

export const ATTACK: {
  min: number;
  max: number;
  text: string;
  tag: string | null;
  damageBonus: number;
  pierce: boolean;
  ignoresArmor: boolean;
}[] = [
  { min: 1, max: 4, text: "mundane", tag: null, damageBonus: 0, pierce: false, ignoresArmor: false },
  { min: 5, max: 5, text: "deterring", tag: "reach", damageBonus: 0, pierce: false, ignoresArmor: false },
  { min: 6, max: 6, text: "ranged", tag: "near/far", damageBonus: 0, pierce: false, ignoresArmor: false },
  { min: 7, max: 7, text: "hard-hitting", tag: "forceful", damageBonus: 0, pierce: false, ignoresArmor: false },
  { min: 8, max: 8, text: "slicing/ripping", tag: "messy", damageBonus: 0, pierce: false, ignoresArmor: false },
  { min: 9, max: 9, text: "vicious/brutal", tag: null, damageBonus: 1, pierce: false, ignoresArmor: false },
  { min: 10, max: 10, text: "penetrating", tag: "1d3 pierce", damageBonus: 0, pierce: true, ignoresArmor: false },
  { min: 11, max: 11, text: "inescapable", tag: "ignores armor", damageBonus: 0, pierce: false, ignoresArmor: true },
];

export const DEFENSE: { min: number; max: number; text: string; armor: number }[] = [
  { min: 1, max: 4, text: "skin/cloth", armor: 0 },
  { min: 5, max: 7, text: "hide/fur/leather/thin shell", armor: 1 },
  { min: 8, max: 9, text: "chainmail/scales/thick shell", armor: 2 },
  { min: 10, max: 10, text: "scale armor/carapace/bone", armor: 3 },
  { min: 11, max: 11, text: "plate armor/thick carapace", armor: 4 },
  { min: 12, max: 12, text: "dragonscale/enchanted armor", armor: 5 },
];

export const COMMON_TAGS: TableRow[] = [
  one(1, "vulnerable"),
  one(2, "resistant"),
  one(3, "stealthy"),
  one(4, "organized"),
  one(5, "intelligent"),
  one(6, "devious"),
  one(7, "cautious"),
  one(8, "hoarder"),
  r(9, 10, "unusual"),
  one(11, "roll twice"),
  one(12, "roll thrice"),
];

export const UNCOMMON_TAGS: TableRow[] = [
  r(1, 3, "flying"),
  r(4, 5, "undead"),
  one(6, "amorphous"),
  one(7, "immune"),
  one(8, "construct"),
  one(9, "magical"),
  one(10, "planar"),
  one(11, "terrifying"),
  one(12, "divine"),
];

export const MONSTER_SUB: TableRow[] = [
  one(1, "legendary"),
  r(2, 3, "supernatural"),
  r(4, 12, "fearsome"),
];

export const LEGENDARY: TableRow[] = [
  r(1, 2, "oddity + huge"),
  r(3, 4, "dragon/titan + color"),
  r(5, 6, "dragon/titan + beast"),
  r(7, 9, "dragon/titan"),
  r(10, 12, "beast + huge"),
];

export const SUPERNATURAL: TableRow[] = [
  one(1, "divine/demonic lord"),
  r(2, 3, "elemental (element)"),
  r(4, 6, "imp/demon"),
  r(7, 8, "wight/wraith"),
  r(9, 12, "wisp/ghost/specter"),
];

export const FEARSOME: TableRow[] = [
  r(1, 3, "beast + ability"),
  r(4, 5, "beast + oddity"),
  r(6, 7, "beast + large"),
  r(8, 10, "slime/ooze"),
  r(11, 12, "plant/fungus"),
];

export const BEAST_HABITAT: TableRow[] = [
  r(1, 2, "water-going"),
  r(3, 5, "airborne"),
  r(6, 12, "earthbound"),
];

export const BEASTS: Record<string, TableRow[]> = {
  "water-going": [
    one(1, "whale"),
    one(2, "squid/octopus"),
    one(3, "dolphin/shark"),
    one(4, "alligator/crocodile"),
    one(5, "turtle"),
    one(6, "clam/crab/lobster"),
    one(7, "fish"),
    one(8, "frog/toad"),
    one(9, "eel/snake"),
    one(10, "clam/oyster/snail"),
    one(11, "jelly/anemone"),
    one(12, "insect/barnacle"),
  ],
  airborne: [
    one(1, "pteranadon"),
    one(2, "condor"),
    one(3, "eagle/owl"),
    one(4, "hawk/falcon"),
    one(5, "crow/raven"),
    one(6, "heron/crane/stork"),
    one(7, "gull/waterbird"),
    one(8, "songbird/parrot"),
    one(9, "chicken/duck/goose"),
    one(10, "bee/wasp/hornet"),
    one(11, "locust/dragonfly/moth"),
    one(12, "gnat/mosquito/firefly"),
  ],
  earthbound: [
    one(1, "dinosaur/megafauna"),
    one(2, "elephant/mammoth"),
    one(3, "ox/rhinoceros"),
    one(4, "bear/ape/gorilla"),
    one(5, "deer/horse/camel"),
    one(6, "cat/lion/panther"),
    one(7, "dog/wolf/boar/pig"),
    one(8, "snake/lizard/armadillo"),
    one(9, "mouse/rat/weasel"),
    one(10, "ant/centipede/scorpion"),
    one(11, "snail/slug/worm"),
    one(12, "termite/tick/louse"),
  ],
};

export const HUMANOID_SUB: TableRow[] = [
  r(1, 2, "rare"),
  r(3, 5, "uncommon"),
  r(6, 12, "common"),
];

export const HUMANOIDS: Record<string, TableRow[]> = {
  rare: [
    r(1, 2, "human + monster"),
    r(3, 4, "major undead"),
    r(5, 6, "werebeast"),
    r(7, 8, "human + beast"),
    r(9, 10, "fey/fairy"),
    r(11, 12, "elf"),
  ],
  uncommon: [
    one(1, "cyclops/giant"),
    r(2, 3, "ogre/troll"),
    r(4, 7, "minor undead"),
    one(8, "lizardfolk/merfolk"),
    one(9, "catfolk/birdfolk"),
    r(10, 12, "dwarf/gnome"),
  ],
  common: [
    r(1, 2, "orc/hobgoblin/gnoll"),
    r(3, 5, "goblin/kobold"),
    r(6, 7, "half-elf/half-orc"),
    r(8, 9, "halfling"),
    r(10, 12, "mixed party"),
  ],
};

export const ODDITY: TableRow[] = [
  one(1, "bright/garish/harsh"),
  one(2, "geometric/concentric"),
  one(3, "web/network"),
  one(4, "crystalline/glassy"),
  one(5, "fungal/slimy/moldy"),
  one(6, "gaseous/misty/smoky"),
  one(7, "mirage/illusion"),
  one(8, "volcanic/explosive"),
  one(9, "magnetic/repellant"),
  one(10, "multilevel/tiered"),
  one(11, "absurd/impossible"),
  one(12, "roll twice"),
];

export const ABILITY: TableRow[] = [
  one(1, "bless/curse"),
  one(2, "entrap/paralyze"),
  one(3, "levitate/fly/teleport"),
  one(4, "telepathy/mind control"),
  one(5, "mimic/camouflage"),
  one(6, "seduce/hypnotize"),
  one(7, "dissolve/disintegrate"),
  one(8, "based on aspect"),
  one(9, "based on element"),
  one(10, "drain life/drain magic"),
  one(11, "magic type"),
  one(12, "roll twice"),
];

export const ACTIVITY: TableRow[] = [
  one(1, "laying trap/ambush"),
  one(2, "fighting/at war"),
  one(3, "prowling/on patrol"),
  one(4, "hunting/foraging"),
  one(5, "eating/resting"),
  one(6, "arguing/infighting"),
  one(7, "traveling/searching"),
  one(8, "trading/negotiating"),
  one(9, "fleeing/running away"),
  one(10, "building/excavating"),
  one(11, "sleeping/unconscious"),
  one(12, "nursing injury/dying"),
];

export const ADJECTIVE: TableRow[] = [
  one(1, "slick/slimy"),
  one(2, "rough/hard/sharp"),
  one(3, "smooth/soft/dull"),
  one(4, "corroded/rusty"),
  one(5, "rotten/decaying"),
  one(6, "broken/brittle"),
  one(7, "stinking/smelly"),
  one(8, "weak/thin/drained"),
  one(9, "strong/fat/full"),
  one(10, "pale/poor/shallow"),
  one(11, "dark/rich/deep"),
  one(12, "colorful"),
];

export const AGE: TableRow[] = [
  one(1, "unborn/nascent"),
  one(2, "being born/budding"),
  one(3, "newborn/blossoming"),
  r(4, 6, "young/green"),
  r(7, 9, "mature/ripe"),
  one(10, "old/going soft"),
  one(11, "dead/withered/ancient"),
  one(12, "dust/pre-historic"),
];

export const ALIGNMENT: TableRow[] = [
  r(1, 2, "evil"),
  r(3, 4, "chaotic"),
  r(5, 8, "neutral"),
  r(9, 10, "lawful"),
  r(11, 12, "good"),
];

export const ASPECT: TableRow[] = [
  one(1, "war/discord"),
  one(2, "hate/envy"),
  one(3, "power/strength"),
  one(4, "trickery/dexterity"),
  one(5, "time/constitution"),
  one(6, "lore/intelligence"),
  one(7, "nature/wisdom"),
  one(8, "culture/charisma"),
  one(9, "luck/fortune"),
  one(10, "love/admiration"),
  one(11, "peace/balance"),
  one(12, "glory/divinity"),
];

export const COLOR: TableRow[] = [
  one(1, "white/bright/pale"),
  one(2, "red/pink/maroon"),
  one(3, "orange/peach"),
  one(4, "yellow/mustard/ochre"),
  one(5, "green/chartreuse/sage"),
  one(6, "blue/aquamarine/indigo"),
  one(7, "violet/purple"),
  one(8, "gray/slate"),
  one(9, "brown/beige/tan"),
  one(10, "black/dark"),
  one(11, "metallic/prismatic"),
  one(12, "transparent/clear"),
];

export const ELEMENT: TableRow[] = [
  one(1, "void"),
  one(2, "death/darkness"),
  r(3, 4, "fire/metal/smoke"),
  r(5, 6, "earth/stone/vegetation"),
  r(7, 8, "water/ice/mist"),
  r(9, 10, "air/wind/storm"),
  one(11, "life/light"),
  one(12, "stars/cosmos"),
];

export const MAGIC_TYPE: TableRow[] = [
  one(1, "necromancy"),
  r(2, 3, "evocation/destruction"),
  one(4, "conjuration/summoning"),
  one(5, "illusion/glamour"),
  one(6, "enchantment/artifice"),
  one(7, "transformation"),
  one(8, "warding/binding"),
  r(9, 10, "element"),
  one(11, "restoration/healing"),
  one(12, "divination/scrying"),
];

export const DAMAGE_SOURCES: TableRow[] = [
  one(1, "fire"),
  one(2, "cold"),
  one(3, "piercing"),
  one(4, "acid"),
  one(5, "lightning"),
  one(6, "poison"),
  one(7, "magic"),
  one(8, "silver"),
  one(9, "holy"),
  one(10, "iron"),
  one(11, "wood"),
  one(12, "light"),
];

export const WANTS_BY_ACTIVITY: Record<string, string> = {
  "laying trap/ambush": "to spring a trap",
  "fighting/at war": "to win the fight",
  "prowling/on patrol": "to hold its ground",
  "hunting/foraging": "to lay in provisions",
  "eating/resting": "to be left alone",
  "arguing/infighting": "to settle a score",
  "traveling/searching": "to find what it seeks",
  "trading/negotiating": "to bargain",
  "fleeing/running away": "to escape",
  "building/excavating": "to finish its work",
  "sleeping/unconscious": "to keep sleeping",
  "nursing injury/dying": "to survive",
};

export function categoryFromRoll(total: number): CreatureCategory {
  if (total <= 3) return "monster";
  if (total <= 7) return "beast";
  if (total <= 9) return "humanoid";
  return "human";
}

export function categoryLabel(category: CreatureCategory | "roll"): string {
  if (category === "roll") return "rolled type";
  return category;
}

export function sizeLabel(size: CreatureSize | "roll"): string {
  if (size === "roll") return "rolled size";
  return size;
}
