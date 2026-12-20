/**
 * Dungeon generation tables from FotF2e Plumb the Depths, plus Oddity and the
 * other capital-letter detail tables from the Basic Rules (3-13-2019).
 */

export type OriginId =
  | "caves"
  | "ruined"
  | "prison"
  | "mine"
  | "crypt"
  | "lair"
  | "stronghold"
  | "temple"
  | "archive"
  | "unknown";

export type TableRow = { min: number; max: number; text: string };

export const ORIGINS: { id: OriginId; label: string; rollMin: number; rollMax: number }[] =
  [
    { id: "caves", label: "caves/caverns", rollMin: 1, rollMax: 1 },
    { id: "ruined", label: "ruined settlement", rollMin: 2, rollMax: 2 },
    { id: "prison", label: "prison", rollMin: 3, rollMax: 3 },
    { id: "mine", label: "mine", rollMin: 4, rollMax: 4 },
    { id: "crypt", label: "crypt/tomb", rollMin: 5, rollMax: 5 },
    { id: "lair", label: "lair/den/hideout", rollMin: 6, rollMax: 6 },
    { id: "stronghold", label: "stronghold/fortress", rollMin: 7, rollMax: 7 },
    { id: "temple", label: "temple/sanctuary", rollMin: 8, rollMax: 8 },
    { id: "archive", label: "archive/laboratory", rollMin: 9, rollMax: 9 },
    { id: "unknown", label: "origin unknown", rollMin: 10, rollMax: 12 },
  ];

export function originFromRoll(total: number): OriginId {
  const hit = ORIGINS.find((o) => total >= o.rollMin && total <= o.rollMax);
  return hit?.id ?? "unknown";
}

export function originLabel(id: OriginId): string {
  return ORIGINS.find((o) => o.id === id)?.label ?? id;
}

export function lookup(rows: TableRow[], total: number): string {
  const hit = rows.find((row) => total >= row.min && total <= row.max);
  return hit?.text ?? `roll ${total}`;
}

export function lookupD100Pair(
  rows: { place: string; adjective: string; noun: string }[],
  total: number,
): { place: string; adjective: string; noun: string } {
  const index = Math.min(49, Math.max(0, Math.ceil(total / 2) - 1));
  return rows[index]!;
}

const r = (min: number, max: number, text: string): TableRow => ({ min, max, text });
const one = (n: number, text: string): TableRow => r(n, n, text);

export const NAME_TEMPLATE: TableRow[] = [
  r(1, 2, "The [PLACE]"),
  r(3, 4, "(The) [ADJECTIVE] [PLACE]"),
  r(5, 6, "(The) [PLACE] of (the) [NOUN]"),
  r(7, 8, "(The) [NOUN]'s [PLACE]"),
  r(9, 10, "[PLACE] of the [ADJECTIVE] [NOUN]"),
  r(11, 12, "The [ADJECTIVE] [NOUN]"),
];

export const NAME_WORDS: { place: string; adjective: string; noun: string }[] = [
  { place: "Archive", adjective: "Ancient", noun: "[NAME]" },
  { place: "Blight", adjective: "Ashen", noun: "Arm" },
  { place: "Boneyard", adjective: "Black", noun: "Ash" },
  { place: "Catacomb", adjective: "Bloody", noun: "Beast" },
  { place: "Cave(s)", adjective: "Blue", noun: "Behemoth" },
  { place: "Cavern(s)", adjective: "Broken", noun: "Blood" },
  { place: "Citadel", adjective: "Burning", noun: "Child" },
  { place: "Cliff", adjective: "Cracked", noun: "Cinder" },
  { place: "Crack", adjective: "Dark", noun: "Corpse" },
  { place: "Crag", adjective: "Dead", noun: "Crystal" },
  { place: "Crypt", adjective: "Doomed", noun: "Dagger" },
  { place: "Curse", adjective: "Endless", noun: "Death" },
  { place: "Deep", adjective: "Evil", noun: "Demon" },
  { place: "Delve", adjective: "Fallen", noun: "Devil" },
  { place: "Den", adjective: "Far", noun: "Doom" },
  { place: "Finger", adjective: "Fearsome", noun: "Dragon" },
  { place: "Fist", adjective: "Floating", noun: "Eye" },
  { place: "Fort", adjective: "Forbidden", noun: "Fear" },
  { place: "Fortress", adjective: "Forgotten", noun: "Finger" },
  { place: "Grave", adjective: "Frozen", noun: "Fire" },
  { place: "Haunt", adjective: "Ghostly", noun: "Foot" },
  { place: "Hold", adjective: "Gloomy", noun: "Frog" },
  { place: "Hole(s)", adjective: "Gray", noun: "Ghost" },
  { place: "Hollow(s)", adjective: "Grim", noun: "Giant" },
  { place: "Home", adjective: "Hidden", noun: "Goblin" },
  { place: "House", adjective: "High", noun: "God" },
  { place: "Jaws", adjective: "Holy", noun: "Hand" },
  { place: "Keep", adjective: "Iron", noun: "Head" },
  { place: "Lair", adjective: "Jagged", noun: "Heart" },
  { place: "Maw", adjective: "Lonely", noun: "Horror" },
  { place: "Maze", adjective: "Lost", noun: "Hero" },
  { place: "Mountain", adjective: "Low", noun: "Horn" },
  { place: "Mouth", adjective: "Misty", noun: "King" },
  { place: "Peak", adjective: "Petrified", noun: "Knave" },
  { place: "Pit", adjective: "Red", noun: "Priest" },
  { place: "Remnant", adjective: "Screaming", noun: "Prophet" },
  { place: "Retreat", adjective: "Sharp", noun: "Queen" },
  { place: "Ruin", adjective: "Shattered", noun: "Shard" },
  { place: "Shrine", adjective: "Shifting", noun: "Skull" },
  { place: "Skull", adjective: "Shivering", noun: "Souls" },
  { place: "Spire", adjective: "Shrouded", noun: "Spear" },
  { place: "Temple", adjective: "Stoney", noun: "Spirit" },
  { place: "Throne", adjective: "Sunken", noun: "Stone" },
  { place: "Tomb", adjective: "Thorny", noun: "Sword" },
  { place: "Tooth", adjective: "Thundering", noun: "Troll" },
  { place: "Tower", adjective: "Unholy", noun: "Warrior" },
  { place: "Tunnel(s)", adjective: "White", noun: "Water" },
  { place: "Vault", adjective: "Wicked", noun: "Witch" },
  { place: "Warren", adjective: "Withered", noun: "Wizard" },
  { place: "Wreck", adjective: "Yellow", noun: "Worm" },
];

export const THEME_CATEGORY: TableRow[] = [
  r(1, 2, "Hopeful"),
  r(3, 6, "Mysterious"),
  r(7, 11, "Grim"),
  one(12, "Gonzo"),
];

export const THEMES: Record<string, TableRow[]> = {
  Hopeful: [
    one(1, "nature/growth"),
    one(2, "law/order"),
    one(3, "beauty/wonder"),
    one(4, "healing/recovery"),
    one(5, "protection/defense"),
    one(6, "completion"),
    one(7, "inheritance/legacy"),
    one(8, "balance/harmony"),
    one(9, "light/life"),
    one(10, "prophecy"),
    one(11, "divine influence"),
    one(12, "transcendence"),
  ],
  Mysterious: [
    one(1, "burglary/theft"),
    one(2, "desire/obsession"),
    one(3, "secrets/deception"),
    one(4, "imitation/mimicry"),
    one(5, "inversion/reversal"),
    one(6, "ELEMENT"),
    one(7, "transformation"),
    one(8, "shadow/spirits"),
    one(9, "cryptic knowledge"),
    one(10, "madness"),
    one(11, "magic"),
    one(12, "magic"),
  ],
  Grim: [
    one(1, "pride/hubris"),
    one(2, "hunger/gluttony"),
    one(3, "greed/avarice"),
    one(4, "wildness/savagery"),
    one(5, "worship/sacrifice"),
    one(6, "forbidden knowledge"),
    one(7, "control/dominance"),
    one(8, "pain/torture"),
    one(9, "wrath/war"),
    one(10, "tragedy/loss"),
    one(11, "chaos/corruption"),
    one(12, "darkness/death"),
  ],
  Gonzo: [
    one(1, "constructs/robots"),
    one(2, "unexpected sentience"),
    one(3, "space/time travel"),
    one(4, "advanced technology"),
    one(5, "utter insanity"),
    one(6, "alien life"),
    one(7, "cosmic alignment"),
    one(8, "other dimension(s)"),
    one(9, "other plane(s)"),
    one(10, "unspeakable horrors"),
    one(11, "elder gods/demons"),
    one(12, "roll GRIM, turn it up to 11"),
  ],
};

export const SITUATION: TableRow[] = [
  r(1, 2, "aboveground"),
  r(3, 4, "partially above and partially belowground"),
  r(5, 11, "belowground"),
  one(12, "extraordinary (floating, ephemeral, etc.)"),
];

export const ENTRANCE: TableRow[] = [
  one(1, "sealed shut"),
  one(2, "purposely hidden"),
  r(3, 4, "concealed by natural feature/terrain"),
  r(5, 6, "buried (in earth, rubble, etc.)"),
  one(7, "blocked by obstacle/out of reach"),
  r(8, 10, "clear/obvious"),
  r(11, 12, "multiple entrances"),
];

export const CAUSE_OF_RUIN: TableRow[] = [
  one(1, "arcane disaster"),
  one(2, "damnation/curse"),
  r(3, 4, "earthquake/flood/fire"),
  r(5, 6, "plague/famine/drought"),
  one(7, "overrun by monsters"),
  one(8, "hubris"),
  r(9, 10, "war/invasion"),
  one(11, "depleted resources"),
  one(12, "better prospects elsewhere"),
];

export type AreaContents = {
  kind: "common" | "unique";
  dangers: number;
  discoveries: number;
  discoveryFormula?: string;
  explorationDelta: number | "reset";
};

export function areaFromExploration(total: number): AreaContents {
  if (total <= 3) {
    return { kind: "common", dangers: 1, discoveries: 0, explorationDelta: 3 };
  }
  if (total <= 6) {
    return { kind: "common", dangers: 1, discoveries: 1, explorationDelta: 2 };
  }
  if (total <= 8) {
    return { kind: "common", dangers: 1, discoveries: 2, explorationDelta: 1 };
  }
  if (total <= 11) {
    return { kind: "common", dangers: 0, discoveries: 0, explorationDelta: 1 };
  }
  if (total === 12) {
    return { kind: "common", dangers: 0, discoveries: 1, explorationDelta: 1 };
  }
  if (total === 13) {
    return { kind: "unique", dangers: 1, discoveries: 0, explorationDelta: "reset" };
  }
  if (total === 14) {
    return { kind: "unique", dangers: 0, discoveries: 0, explorationDelta: "reset" };
  }
  if (total === 15) {
    return { kind: "unique", dangers: 1, discoveries: 1, explorationDelta: "reset" };
  }
  if (total === 16) {
    return { kind: "unique", dangers: 1, discoveries: 2, explorationDelta: "reset" };
  }
  return {
    kind: "unique",
    dangers: 0,
    discoveries: 0,
    discoveryFormula: "1d4",
    explorationDelta: "reset",
  };
}

export const EXIT_COUNT: TableRow[] = [
  one(1, "1"),
  r(2, 5, "2"),
  r(6, 8, "3"),
  r(9, 10, "4"),
  one(11, "5"),
  one(12, "6"),
];

/** Basic Rules details tables. */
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
  one(12, "roll 1d10+1 twice"),
];

export const DETAILS_ELEMENT: TableRow[] = [
  one(1, "void"),
  one(2, "death/darkness"),
  r(3, 4, "fire/metal/smoke"),
  r(5, 6, "earth/stone/vegetation"),
  r(7, 8, "water/ice/mist"),
  r(9, 10, "air/wind/storm"),
  one(11, "life/light"),
  one(12, "stars/cosmos"),
];

export const DETAILS_ASPECT: TableRow[] = [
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

export const DETAILS_MAGIC: TableRow[] = [
  one(1, "necromancy"),
  r(2, 3, "evocation/destruction"),
  one(4, "conjuration/summoning"),
  one(5, "illusion/glamour"),
  one(6, "enchantment/artifice"),
  one(7, "transformation"),
  one(8, "warding/binding"),
  r(9, 10, "elemental"),
  one(11, "restoration/healing"),
  one(12, "divination/scrying"),
];

export const DETAILS_ABILITY: TableRow[] = [
  one(1, "bless/curse"),
  one(2, "entrap/paralyze"),
  one(3, "levitate/fly/teleport"),
  one(4, "telepathy/mind control"),
  one(5, "mimic/camouflage"),
  one(6, "seduce/hypnotize"),
  one(7, "dissolve/disintegrate"),
  one(8, "based on ASPECT"),
  one(9, "based on ELEMENT"),
  one(10, "drain life/drain magic"),
  one(11, "MAGIC TYPE"),
  one(12, "roll 1d10+1 twice"),
];

/** Alignment detail table: 1d12 × prevailing alignment (g l n c e). */
export const ALIGNMENT_MATRIX: Record<number, [string, string, string, string, string]> = {
  1: ["good", "good", "good", "good", "good"],
  2: ["good", "good", "lawful", "good", "lawful"],
  3: ["good", "lawful", "lawful", "lawful", "lawful"],
  4: ["good", "lawful", "neutral", "neutral", "neutral"],
  5: ["good", "lawful", "neutral", "neutral", "neutral"],
  6: ["lawful", "lawful", "neutral", "chaotic", "chaotic"],
  7: ["lawful", "lawful", "neutral", "chaotic", "chaotic"],
  8: ["neutral", "neutral", "neutral", "chaotic", "evil"],
  9: ["neutral", "neutral", "neutral", "chaotic", "evil"],
  10: ["chaotic", "neutral", "chaotic", "chaotic", "evil"],
  11: ["chaotic", "evil", "chaotic", "evil", "evil"],
  12: ["evil", "evil", "evil", "evil", "evil"],
};

export const DANGER_ELEMENT: TableRow[] = [
  r(1, 2, "death/void/darkness"),
  r(3, 4, "air/sky/stars"),
  r(5, 6, "earth/stone/plants"),
  r(7, 8, "fire/metal/smoke"),
  r(9, 10, "water/ice/mist"),
  r(11, 12, "life/spirit/light"),
];

export const DANGER_MAGIC: TableRow[] = [
  r(1, 2, "divination"),
  r(3, 4, "enchantment"),
  r(5, 6, "evocation"),
  r(7, 8, "illusion"),
  r(9, 10, "necromancy"),
  r(11, 12, "summoning"),
];

export const HAZARD_KIND: TableRow[] = [
  one(1, "unnatural"),
  r(2, 8, "natural"),
  r(9, 12, "trap"),
];

export const HAZARD_UNNATURAL: TableRow[] = [
  one(1, "demonic power/effect"),
  one(2, "thought/mind control"),
  one(3, "blight/curse/corruption"),
  one(4, "mimicry"),
  r(5, 6, "planar power/effect (ELEMENT)"),
  r(7, 11, "magical power/effect (MAGIC TYPE)"),
  one(12, "divine test/influence"),
];

export const HAZARD_NATURAL: TableRow[] = [
  one(1, "cave-in/collapse"),
  one(2, "poison/disease"),
  one(3, "unexpected pitfall"),
  one(4, "dangerous angle/slope"),
  one(5, "treacherous footing"),
  one(6, "slick/slippery floor"),
  one(7, "precarious position"),
  one(8, "vulnerable position"),
  one(9, "fog/mist/smoke"),
  one(10, "structural weakness"),
  one(11, "tight/narrow space"),
  one(12, "roll 1d10+1 twice"),
];

export const HAZARD_TRAP: TableRow[] = [
  one(1, "ambush"),
  one(2, "alarm"),
  one(3, "ensnaring/paralyzing"),
  one(4, "pit"),
  one(5, "crushing"),
  one(6, "piercing/slashing"),
  one(7, "asphyxiating"),
  one(8, "soporific/confusing"),
  one(9, "poisonous (gas, etc.)"),
  one(10, "ELEMENT-based"),
  one(11, "MAGIC TYPE-based"),
  one(12, "roll 1d10+1 twice"),
];

export const DANGER_KIND: TableRow[] = [
  r(1, 5, "hazard"),
  r(6, 11, "creature"),
  one(12, "leader"),
];

export const CREATURE_KIND: TableRow[] = [
  r(1, 4, "beast"),
  r(5, 6, "human"),
  r(7, 8, "humanoid"),
  r(9, 12, "monster"),
];

export const BEAST_HABITAT: TableRow[] = [
  r(1, 7, "earthbound"),
  r(8, 10, "airborne"),
  r(11, 12, "water-going"),
];

export const BEASTS: Record<string, TableRow[]> = {
  earthbound: [
    one(1, "termite/tick/louse"),
    one(2, "snail/slug/worm"),
    one(3, "ant/centipede/scorpion"),
    one(4, "snake/lizard"),
    one(5, "vole/rat/weasel"),
    one(6, "boar/pig"),
    one(7, "dog/fox/wolf"),
    one(8, "cat/lion/panther"),
    one(9, "deer/horse/camel"),
    one(10, "ox/rhino"),
    one(11, "bear/ape/gorilla"),
    one(12, "mammoth/dinosaur"),
  ],
  airborne: [
    one(1, "gnat/mosquito/firefly"),
    one(2, "moth/locust/dragonfly"),
    one(3, "bee/wasp/hornet"),
    one(4, "chicken/duck/goose"),
    one(5, "songbird/parrot"),
    one(6, "gull/waterbird"),
    one(7, "heron/crane/stork"),
    one(8, "crow/raven"),
    one(9, "hawk/falcon/eagle"),
    one(10, "owl/vulture/condor"),
    one(11, "bat"),
    one(12, "pterosaur"),
  ],
  "water-going": [
    one(1, "insect"),
    one(2, "jelly/amoeba/anemone"),
    one(3, "clam/oyster/snail"),
    one(4, "eel/snake"),
    one(5, "frog/toad"),
    one(6, "fish"),
    one(7, "crab/lobster"),
    one(8, "turtle"),
    one(9, "alligator/crocodile"),
    one(10, "dolphin/shark"),
    one(11, "squid/octopus"),
    one(12, "whale"),
  ],
};

export const HUMANOID_KIND: TableRow[] = [
  r(1, 7, "common"),
  r(8, 10, "uncommon"),
  r(11, 12, "hybrid"),
];

export const HUMANOIDS: Record<string, TableRow[]> = {
  common: [
    r(1, 3, "halfling (small)"),
    r(4, 5, "goblin/kobold (small)"),
    r(6, 7, "dwarf/gnome (small)"),
    r(8, 9, "orc/hobgoblin/gnoll"),
    r(10, 11, "half-elf/half-orc, etc."),
    one(12, "elf"),
  ],
  uncommon: [
    one(1, "fey (tiny)"),
    r(2, 3, "catfolk/dogfolk"),
    r(4, 6, "lizardfolk/merfolk"),
    one(7, "birdfolk"),
    r(8, 10, "ogre/troll (large)"),
    r(11, 12, "cyclops/giant (large)"),
  ],
  hybrid: [
    r(1, 2, "centaur"),
    r(3, 4, "werewolf/werebear"),
    one(5, "werecreature (human + BEAST)"),
    r(6, 10, "human + BEAST"),
    r(10, 12, "human + 2 BEASTS"),
  ],
};

export const MONSTER_KIND: TableRow[] = [
  r(1, 7, "unusual"),
  r(8, 11, "rare"),
  one(12, "legendary"),
];

export const MONSTERS: Record<string, TableRow[]> = {
  unusual: [
    r(1, 3, "plant/fungus"),
    r(4, 5, "undead human"),
    one(6, "undead humanoid"),
    r(7, 8, "BEAST + BEAST"),
    r(9, 10, "BEAST + ABILITY"),
    r(10, 12, "BEAST + 2 ABILITIES"),
  ],
  rare: [
    r(1, 3, "slime/ooze (amorphous)"),
    r(4, 6, "creation (construct)"),
    r(7, 9, "BEAST + ODDITY"),
    r(10, 12, "unnatural entity"),
  ],
  legendary: [
    r(1, 3, "dragon/colossus (huge)"),
    r(4, 6, "UNUSUAL + large"),
    r(7, 9, "RARE + large"),
    one(10, "BEAST + dragon (huge)"),
    one(11, "UNUSUAL + dragon (huge)"),
    one(12, "RARE + dragon (huge)"),
  ],
};

export const ACTIVITY: TableRow[] = [
  one(1, "laying trap/ambush"),
  one(2, "fighting/at war"),
  one(3, "prowling/on patrol"),
  one(4, "hunting/foraging"),
  one(5, "eating/resting"),
  one(6, "crafting/praying"),
  one(7, "traveling/relocating"),
  one(8, "exploring/lost"),
  one(9, "returning home"),
  one(10, "building/excavating"),
  one(11, "sleeping"),
  one(12, "dying"),
];

export const LEADER_KIND: TableRow[] = [
  r(1, 6, "human"),
  r(7, 10, "humanoid"),
  r(11, 12, "other"),
];

export const LEADERS: Record<string, TableRow[]> = {
  human: [
    one(1, "scavenger/robber"),
    one(2, "wanted criminal"),
    one(3, "bandit chief"),
    one(4, "mercenary captain"),
    one(5, "adventurer"),
    one(6, "shaman/priest/cultist"),
    one(7, "high priest/oracle"),
    one(8, "sage/alchemist"),
    one(9, "boss/lord/chief"),
    one(10, "warchief/warlord"),
    one(11, "wizard/witch/warlock"),
    one(12, "figure of renown"),
  ],
  humanoid: [
    one(1, "scavenger/robber"),
    one(2, "wanted criminal"),
    one(3, "bandit chief"),
    one(4, "mercenary captain"),
    one(5, "adventurer"),
    one(6, "shaman/priest/cultist"),
    one(7, "high priest/oracle"),
    one(8, "sage/alchemist"),
    one(9, "boss/lord/chief"),
    one(10, "warchief/warlord"),
    one(11, "wizard/witch/warlock"),
    one(12, "figure of renown"),
  ],
  other: [
    one(1, "vermin lord"),
    r(2, 3, "spirit/specter/ghost"),
    r(4, 5, "undead lieutenant"),
    r(6, 7, "undead lord/lich"),
    r(8, 9, "demon"),
    one(10, "monster lord"),
    one(11, "demon lord/devil"),
    one(12, "alien interloper"),
  ],
};

export type DiscoveryTables = { feature: TableRow[]; find: TableRow[]; dressing: TableRow[] };

export type DungeonTypeTables = {
  overview: { label: string; rows: TableRow[] }[];
  connection: TableRow[];
  common: TableRow[];
  unique: TableRow[];
  discovery: DiscoveryTables;
};

const FEATURE_FIND = (feature: TableRow[], find: TableRow[], dressing: TableRow[]): DiscoveryTables => ({
  feature,
  find,
  dressing,
});

export const TYPE_TABLES: Record<Exclude<OriginId, "lair">, DungeonTypeTables> & {
  lair: DungeonTypeTables & { commonKind: TableRow[]; occupant: TableRow[] };
} = {
  caves: {
    overview: [
      {
        label: "Cave type",
        rows: [
          one(1, "burrowed by MONSTER"),
          r(2, 3, "formed by lava tubes"),
          one(4, "solutional (limestone)"),
          one(5, "solutional (chalk)"),
          one(6, "solutional (dolomite)"),
          one(7, "solutional (salt)"),
          r(8, 9, "eroded by water"),
          one(10, "formed by glacier"),
          one(11, "formed by earthquake"),
          one(12, "crystalline"),
        ],
      },
      {
        label: "Main entrance",
        rows: [
          r(1, 6, "cave mouth"),
          r(7, 9, "crevice/chasm/gorge"),
          r(10, 11, "sinkhole"),
          one(12, "swallow hole"),
        ],
      },
    ],
    connection: [
      one(1, "hole/pit/sinkhole"),
      one(2, "crack/fissure/chasm"),
      one(3, "tube/crawlspace"),
      one(4, "gap/dropoff"),
      one(5, "watercourse"),
      r(6, 10, "tunnel"),
      one(11, "shaft/chimney"),
      one(12, "adjacent area"),
    ],
    common: [
      one(1, "collapsed area"),
      r(2, 3, "tunnel network"),
      r(4, 6, "cave/room"),
      one(7, "gallery"),
      r(8, 9, "cavern/chamber"),
      one(10, "cave cluster (1d4+1 caves)"),
      one(11, "multi-level cavern (1d4+1 levels)"),
      one(12, "roll on different COMMON AREA table"),
    ],
    unique: [
      one(1, "Midden"),
      one(2, "Bottomless Cave"),
      one(3, "Ice Cave"),
      one(4, "Underground Maze"),
      one(5, "Bandit Hideout"),
      r(6, 7, "Lair of the MONSTER"),
      one(8, "Vast Cavern (holds 1d4 structures)"),
      one(9, "Strange Cavern (ODDITY)"),
      one(10, "Lake of Lava"),
      one(11, "Gateway to underlands (wilderness)"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "pit/fissure/chasm"),
        one(2, "treacherous/slippery"),
        one(3, "dramatic slope"),
        one(4, "dense columns"),
        one(5, "pockets/depressions"),
        one(6, "natural alcoves/niches"),
        one(7, "vertical space"),
        one(8, "ledges/ramps/bridges"),
        one(9, "precipice/overlook"),
        one(10, "multi-level space"),
        one(11, "advantageous position"),
        one(12, "ODDITY"),
      ],
      [
        one(1, "lair of CREATURE"),
        one(2, "edible fungi/lichen"),
        one(3, "bioluminescent fungi"),
        one(4, "evidence of inhabitant"),
        one(5, "sign of danger"),
        one(6, "1d4 explorers"),
        r(7, 8, "spring/stream/pool"),
        one(9, "cascade/waterfall"),
        one(10, "campsite/supplies"),
        one(11, "1d4+1 BOOTY"),
        one(12, "1d6+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "signs of battle/struggle"),
        one(3, "remains of CREATURE"),
        one(4, "remains of explorer"),
        one(5, "silt/mud"),
        one(6, "rubble/debris"),
        one(7, "geologic pattern"),
        one(8, "fungi/lichen"),
        r(9, 10, "stalagmites/stalactites"),
        one(11, "crystal/calcite formation"),
        one(12, "breeze"),
      ],
    ),
  },
  prison: {
    overview: [
      {
        label: "Builder",
        rows: [
          r(1, 2, "surface civilization"),
          r(3, 4, "underworld civilization"),
          r(5, 6, "religious order"),
          r(7, 8, "monarch/overlord"),
          r(9, 10, "wizard/lunatic"),
          one(11, "sorcerer-king/queen"),
          one(12, "extraplanar entity"),
        ],
      },
      {
        label: "Prisoners",
        rows: [
          one(1, "unspeakable horror"),
          one(2, "demons/devil"),
          one(3, "terrible monsters"),
          one(4, "lunatics"),
          one(5, "poor/indigent"),
          r(6, 9, "criminal underclass"),
          one(10, "insurgents/traitors"),
          one(11, "religious minority"),
          one(12, "research subjects"),
        ],
      },
    ],
    connection: [
      one(1, "collapsed passage"),
      one(2, "window/hole/pit"),
      one(3, "fissure/broken wall"),
      r(4, 5, "door/gate to passage"),
      r(6, 9, "locked door/gate to adjacent area"),
      one(10, "shaft/chute"),
      one(11, "secret passage"),
      one(12, "escape tunnel"),
    ],
    common: [
      one(1, "latrine/midden/dump"),
      r(2, 3, "passageway"),
      one(4, "guardpost/checkpoint/gateway"),
      r(5, 7, "cellblock"),
      one(8, "storeroom"),
      one(9, "mess/kitchen/larder"),
      one(10, "yard/common area/well"),
      one(11, "barracks/quarters/kennels"),
      one(12, "workshops"),
    ],
    unique: [
      one(1, "Burial Pits"),
      one(2, "Oubliette"),
      one(3, "Sealed Cellblock"),
      one(4, "Torture Chamber"),
      one(5, "Quarry/Excavation Site"),
      one(6, "Hall of Judgment"),
      one(7, "Hall of Subjugation"),
      one(8, "Shrine of [ELEMENT/ASPECT]"),
      one(9, "Administrative Offices"),
      one(10, "Warden's Quarters"),
      one(11, "Mine Entrance (adjacent dungeon)"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "pit/fissure/chasm"),
        one(2, "obstacle"),
        r(3, 4, "locked door/gate"),
        one(5, "uneven/broken floor"),
        one(6, "barred wall/window"),
        one(7, "alcoves/niches"),
        one(8, "ledges/stairs/catwalks"),
        one(9, "wall carving/statue"),
        one(10, "iron bars/rings/rungs"),
        one(11, "close quarters/chokepoint"),
        one(12, "window/airshaft"),
      ],
      [
        one(1, "lair of CREATURE"),
        one(2, "evidence of inhabitant"),
        one(3, "1d4 prisoners/escapees"),
        r(4, 5, "COMMON ITEM"),
        one(6, "USEFUL ITEM"),
        one(7, "map/message"),
        one(8, "key to obstacle"),
        r(9, 10, "fountain/well/pool"),
        one(11, "1d4+1 BOOTY"),
        one(12, "1d6+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "waste"),
        one(3, "scrawled warning"),
        one(4, "signs of battle/struggle"),
        one(5, "remains of CREATURE"),
        r(6, 7, "remains of prisoners"),
        one(8, "rubble/debris"),
        one(9, "rotten food/supplies"),
        one(10, "signage/plaque"),
        one(11, "furniture"),
        one(12, "breeze"),
      ],
    ),
  },
  mine: {
    overview: [
      {
        label: "Builder",
        rows: [
          r(1, 2, "surface civilization"),
          r(3, 4, "underworld civilization"),
          r(5, 7, "dwarf/gnome"),
          one(8, "magnate/merchant"),
          one(9, "religious order"),
          one(10, "monarch/overlord"),
          one(11, "wizard/lunatic"),
          one(12, "sorcerer-king/queen"),
        ],
      },
      {
        label: "Resource",
        rows: [
          one(1, "salt/mineral"),
          r(2, 3, "clay/stone/limestone"),
          r(4, 6, "copper/tin/iron/lead"),
          r(7, 8, "silver/gold"),
          one(9, "gems"),
          one(10, "mithril/special ore"),
          one(11, "magical/planar"),
          one(12, "unusual (ODDITY)"),
        ],
      },
    ],
    connection: [
      r(1, 2, "dead-end tunnel"),
      one(3, "out-of-reach opening"),
      one(4, "fissure/crack/cave"),
      one(5, "waterway/bridge"),
      r(6, 8, "tunnel"),
      r(9, 10, "shaft/chute"),
      one(11, "secret passage"),
      one(12, "adit to surface/outside"),
    ],
    common: [
      one(1, "collapsed area"),
      one(2, "waste pits (tailings, etc.)"),
      r(3, 6, "mining tunnel network"),
      one(7, "natural caves/cavern/chasm"),
      one(8, "underground stream/river/pool/lake"),
      one(9, "miners' quarters/common rooms"),
      one(10, "holding/processing area (for RESOURCE)"),
      one(11, "storeroom/workshop"),
      one(12, "roll on different COMMON AREA table"),
    ],
    unique: [
      one(1, "Pit of Doom"),
      one(2, "Labyrinth"),
      one(3, "Excavation Site"),
      one(4, "Great Chasm/Bridge"),
      one(5, "Reservoir/Cistern/Aqueduct/Canal"),
      one(6, "Vast Cavern (holds 1d4 structures)"),
      one(7, "Strange Cavern (ODDITY)"),
      one(8, "Enchanted Pool (ABILITY)"),
      one(9, "Mother Lode/Treasure Vault"),
      one(10, "Gateway to underlands (wilderness)"),
      one(11, "Extraplanar Portal"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "pit/fissure/chasm"),
        one(2, "uneven/broken floor"),
        one(3, "rubble heaps"),
        one(4, "locked door/gate"),
        one(5, "alcoves/niches"),
        one(6, "ledges/stairs/walkways"),
        one(7, "wall carving/statue"),
        one(8, "processing equipment"),
        one(9, "fountain/well/pool"),
        one(10, "obstacle/puzzle"),
        one(11, "elevator/winch"),
        one(12, "airshaft"),
      ],
      [
        one(1, "mining tools/supplies"),
        one(2, "pictographic narrative"),
        one(3, "lair of CREATURE"),
        one(4, "evidence of CREATURE"),
        one(5, "COMMON ITEM"),
        one(6, "USEFUL ITEM"),
        one(7, "map/message"),
        one(8, "key to obstacle/puzzle"),
        r(9, 10, "vein/seam (RESOURCE)"),
        one(11, "1d4+1 BOOTY"),
        one(12, "1d6+1 BOOTY"),
      ],
      [
        one(1, "sound (direction)"),
        one(2, "scrawled warning"),
        one(3, "signs of battle/struggle"),
        one(4, "remains of CREATURE"),
        one(5, "remains of miners"),
        one(6, "broken tools"),
        one(7, "signage/inscription"),
        one(8, "tailings/waste"),
        one(9, "temperature change"),
        one(10, "odor (direction)"),
        one(11, "breeze (direction)"),
        one(12, "ODDITY"),
      ],
    ),
  },
  crypt: {
    overview: [
      {
        label: "Builder",
        rows: [
          r(1, 5, "surface civilization"),
          r(6, 7, "underworld civilization"),
          r(8, 9, "religious order"),
          one(10, "monarch/overlord"),
          one(11, "wizard/lunatic"),
          one(12, "sorcerer-king/queen"),
        ],
      },
      {
        label: "Burial subject",
        rows: [
          one(1, "fiend/demon/devil"),
          one(2, "horror/abomination"),
          one(3, "commoners"),
          r(4, 5, "hero/martyr"),
          r(6, 7, "minor noble"),
          r(8, 9, "monarch/overlord"),
          r(10, 11, "high priest/saint"),
          one(12, "roll 1d10 twice and combine"),
        ],
      },
    ],
    connection: [
      one(1, "sealed passage"),
      r(2, 3, "dead-end passage"),
      one(4, "out-of-reach opening"),
      one(5, "fissure/crack/cave"),
      one(6, "pit/shaft"),
      r(7, 9, "open passage"),
      one(10, "adjacent area"),
      one(11, "tomb robbers' tunnel"),
      one(12, "secret passage"),
    ],
    common: [
      one(1, "collapsed area"),
      one(2, "false treasure vault/tomb (+trap)"),
      r(3, 4, "passage (+trap)"),
      one(5, "crypt-lined passage/chamber"),
      r(6, 7, "passage"),
      r(8, 10, "chamber"),
      one(11, "gallery"),
      one(12, "roll on different COMMON AREA table"),
    ],
    unique: [
      one(1, "Maze"),
      one(2, "Catacombs"),
      one(3, "Well Room"),
      one(4, "Sacrificial Chamber"),
      one(5, "Shrine of [ELEMENT/ASPECT]"),
      one(6, "Mortuary Temple"),
      one(7, "Necropolis"),
      one(8, "Hall of Offerings"),
      one(9, "Burial Vault"),
      one(10, "Secret Burial Vault"),
      one(11, "Treasure Vault"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "pit/fissure/chasm"),
        r(2, 3, "sealed opening/door"),
        one(4, "obstacle/puzzle"),
        one(5, "uneven/broken floor"),
        one(6, "alcoves/niches"),
        one(7, "ledges/stairs/ramps"),
        r(8, 9, "wall carving/statue"),
        one(10, "vertical space"),
        one(11, "multi-level space"),
        one(12, "airshaft/lightshaft"),
      ],
      [
        one(1, "embalming supplies"),
        one(2, "pictographic narrative"),
        one(3, "1d4 tomb robbers"),
        one(4, "lair of CREATURE"),
        one(5, "map/message"),
        one(6, "key to obstacle/puzzle"),
        r(7, 8, "sarcophagus/reliquary"),
        one(9, "1d6+1 BOOTY"),
        one(10, "1d8+1 BOOTY"),
        one(11, "1d10+1 BOOTY"),
        one(12, "1d12+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "scrawled warning"),
        one(3, "remains of CREATURE"),
        one(4, "remains of robbers"),
        one(5, "vandalized statues"),
        one(6, "religious iconography"),
        one(7, "mural/mosaic"),
        one(8, "pots/urns"),
        one(9, "inscription/epitaph"),
        one(10, "broken/open coffins"),
        one(11, "platform/dais/altar"),
        one(12, "breeze"),
      ],
    ),
  },
  lair: {
    overview: [
      {
        label: "Entrance via",
        rows: [
          one(1, "underwater"),
          one(2, "dense thicket/forest"),
          r(3, 6, "tunnel/cave/grotto"),
          one(7, "natural labyrinth/maze"),
          one(8, "hut/shack/homestead"),
          one(9, "abandoned temple"),
          r(10, 11, "tower/fortification"),
          one(12, "ruined keep/castle"),
        ],
      },
    ],
    occupant: [
      r(1, 2, "BEAST (HORDE)"),
      one(3, "bandits/smugglers"),
      one(4, "wanted criminal"),
      one(5, "humanoid (GROUP)"),
      one(6, "cult (chaotic/evil)"),
      one(7, "wizard/witch"),
      r(8, 9, "MONSTER, UNUSUAL"),
      one(10, "MONSTER, RARE"),
      one(11, "MONSTER, LEGENDARY"),
      one(12, "roll 1d8 twice and combine"),
    ],
    commonKind: [
      r(1, 3, "caves"),
      r(4, 6, "ruined"),
      one(7, "prison"),
      one(8, "mine"),
      one(9, "crypt"),
      one(10, "stronghold"),
      r(11, 12, "unknown"),
    ],
    connection: [],
    common: [],
    unique: [
      one(1, "Waste Pit/Midden"),
      one(2, "Burial Ground/Boneyard"),
      one(3, "Guardroom/Ambuscade"),
      one(4, "Storeroom/Larder"),
      one(5, "Well Room/Watering Hole"),
      one(6, "Barracks/Brood Pit"),
      one(7, "Shrine of [ELEMENT/ASPECT]"),
      one(8, "Armory/Trophy Room"),
      one(9, "Audience Room"),
      one(10, "[OCCUPANT]'s Quarters/Lair"),
      one(11, "Strongroom/Treasure Hoard"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND([], [], []),
  },
  stronghold: {
    overview: [
      {
        label: "Builder",
        rows: [
          r(1, 5, "surface civilization"),
          r(6, 7, "underworld civilization"),
          one(8, "religious figure"),
          r(9, 10, "monarch/overlord"),
          one(11, "wizard/lunatic"),
          one(12, "sorcerer-king/queen"),
        ],
      },
      {
        label: "Enemy of builder",
        rows: [
          one(1, "otherworldly force"),
          r(2, 4, "creature horde"),
          r(5, 6, "rival religion"),
          r(7, 11, "rival faction/culture"),
          one(12, "rebels/insurgents"),
        ],
      },
    ],
    connection: [
      one(1, "window/opening"),
      r(2, 3, "ladder/stairwell"),
      r(4, 5, "door/gate to passage"),
      r(6, 8, "passage"),
      r(9, 10, "locked door/gate to adjacent area"),
      r(11, 12, "secret passage"),
    ],
    common: [
      one(1, "latrine/midden/dump"),
      r(2, 3, "fortified gate/guardpost"),
      r(4, 5, "passageways"),
      one(6, "common quarters"),
      one(7, "storeroom"),
      one(8, "mess/kitchen/larder"),
      one(9, "courtyard/well room"),
      r(10, 11, "barracks/stables/kennels/aviary"),
      one(12, "workshops"),
    ],
    unique: [
      one(1, "Dungeon/Torture Chamber"),
      one(2, "Menagerie/Arena"),
      one(3, "Feasting Hall"),
      one(4, "Shrine/Temple of [ELEMENT/ASPECT]"),
      one(5, "Armory"),
      one(6, "Trophy Hall/Hall of Ancestors"),
      one(7, "Audience/Throne Room"),
      one(8, "Advisor's/Lieutenant's Quarters"),
      one(9, "Leader's/Lord's Quarters"),
      one(10, "Secret Room"),
      one(11, "Treasure Chamber"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "machilocations/murder holes"),
        one(2, "obstacle"),
        r(3, 4, "locked door/gate"),
        r(5, 6, "alcoves/niches"),
        one(7, "balcony/stairs/ramps"),
        one(8, "statue/carving"),
        r(9, 10, "well/fountain"),
        one(11, "vantage point"),
        one(12, "defensible position"),
      ],
      [
        one(1, "lair of CREATURE"),
        one(2, "evidence of CREATURE"),
        one(3, "prisoner/escapee"),
        one(4, "map/message/record"),
        one(5, "COMMON ITEM"),
        r(6, 7, "USEFUL ITEM"),
        one(8, "key to obstacle"),
        one(9, "supply stockpile"),
        one(10, "weapons/armor"),
        one(11, "1d6+1 BOOTY"),
        one(12, "1d8+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "signs of battle/struggle"),
        one(3, "remains of CREATURE"),
        one(4, "rubble/debris"),
        one(5, "pillars/columns"),
        one(6, "emblem/banner/crest"),
        one(7, "light source"),
        one(8, "firepit/braziers"),
        one(9, "signage/plaque"),
        one(10, "furniture"),
        r(11, 12, "roll 1d10 twice"),
      ],
    ),
  },
  temple: {
    overview: [
      {
        label: "Builder",
        rows: [
          one(1, "alien/otherworldly religion"),
          r(2, 3, "forgotten religion"),
          r(4, 7, "ancient religion"),
          r(8, 12, "active religion"),
        ],
      },
      {
        label: "Domain of deity",
        rows: [
          r(1, 3, "ELEMENT"),
          r(4, 5, "ASPECT"),
          r(6, 9, "ELEMENT + ASPECT"),
          one(10, "ODDITY"),
          one(11, "ODDITY + ELEMENT"),
          one(12, "ODDITY + ASPECT"),
        ],
      },
    ],
    connection: [
      r(1, 2, "locked door"),
      one(3, "curtained opening"),
      one(4, "elaborate doorway"),
      one(5, "curving hall"),
      r(6, 7, "passage"),
      r(8, 10, "opening to adjacent area"),
      r(11, 12, "secret passage"),
    ],
    common: [
      one(1, "latrine/waste disposal"),
      r(2, 3, "passage"),
      one(4, "alcove-lined passage"),
      r(5, 8, "chamber/gallery"),
      one(9, "dormitory/sleeping cells"),
      one(10, "mess/kitchen/larder"),
      one(11, "storeroom"),
      one(12, "roll on different COMMON AREA table"),
    ],
    unique: [
      one(1, "Vestry"),
      one(2, "Lay Temple"),
      one(3, "Shrine of [DEMIGOD/SAINT]"),
      one(4, "Blessed Well/Font/Pool"),
      one(5, "Hall of Offerings"),
      one(6, "Sacrificial Chamber"),
      one(7, "Crypt of [MARTYR/SAINT]"),
      one(8, "Library/Scriptorium"),
      one(9, "High Priest's Quarters"),
      one(10, "Sanctum of Mysteries"),
      one(11, "Oracle"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "round/circular space"),
        one(2, "geometric space"),
        r(3, 4, "impressive space"),
        one(5, "windows/clerestory"),
        one(6, "alcoves/niches"),
        one(7, "ledges/stairs/ramps"),
        r(8, 9, "idol/statue/carving"),
        one(10, "vertical space"),
        one(11, "multi-level space"),
        one(12, "airshaft/lightshaft"),
      ],
      [
        r(1, 2, "pictographic narrative"),
        one(3, "omen/sign/prediction"),
        one(4, "1d4 lay members"),
        r(5, 6, "COMMON ITEM"),
        one(7, "USEFUL ITEM"),
        r(8, 9, "robes/vestments"),
        one(10, "books/scrolls"),
        one(11, "offerings (2d4 BOOTY)"),
        one(12, "reliquary (2d6 BOOTY)"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "religious iconography"),
        one(3, "intricate details"),
        one(4, "vaulted ceiling/dome"),
        one(5, "statues"),
        one(6, "mural/mosaic"),
        r(7, 8, "light source"),
        one(9, "firepit/braziers"),
        one(10, "inscription/epitaph"),
        one(11, "columns/pillars"),
        one(12, "platform/dais/altar"),
      ],
    ),
  },
  archive: {
    overview: [
      {
        label: "Builder",
        rows: [
          one(1, "otherworldly entity"),
          r(2, 3, "scholar"),
          r(4, 6, "alchemist/enchanter"),
          r(7, 10, "wizard/warlock"),
          one(11, "guild/convocation"),
          one(12, "lich"),
        ],
      },
      {
        label: "Primary subject",
        rows: [
          one(1, "botany/biology"),
          one(2, "zoology/cryptozoology"),
          one(3, "astrology/astronomy"),
          r(4, 5, "ELEMENT"),
          r(6, 8, "MAGIC TYPE"),
          one(9, "ODDITY"),
          one(10, "otherworldly studies"),
          r(11, 12, "roll 1d10 twice"),
        ],
      },
    ],
    connection: [
      one(1, "ladder/stairwell"),
      r(2, 3, "passage"),
      r(4, 5, "door to passage"),
      r(6, 7, "door/opening to adjacent area"),
      r(8, 10, "locked door to adjacent area"),
      one(11, "secret passage"),
      one(12, "magic door/portal"),
    ],
    common: [
      one(1, "latrine/waste disposal"),
      r(2, 3, "hallway/passage"),
      r(4, 6, "chamber/room"),
      one(7, "mess/kitchen/larder"),
      one(8, "garden/herbarium"),
      one(9, "reading room/study"),
      one(10, "workshops"),
      one(11, "supply closet"),
      one(12, "roll on different COMMON AREA table"),
    ],
    unique: [
      one(1, "Chamber of [ODDITY]"),
      one(2, "Specimen Collection"),
      one(3, "Hall of Curiosities"),
      one(4, "Hall of Lore"),
      one(5, "Amphitheater"),
      one(6, "Library/Scriptorium"),
      one(7, "Laboratory"),
      one(8, "Observatory/Scrying Chamber"),
      one(9, "[BUILDER]'s Quarters"),
      one(10, "Summoning Chamber"),
      one(11, "Secret Library"),
      one(12, "roll on different UNIQUE AREA table"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "round/circular space"),
        one(2, "geometric space"),
        one(3, "windows/clerestory"),
        one(4, "alcoves/niches"),
        one(5, "reading nook"),
        one(6, "veranda/balcony"),
        one(7, "vertical space"),
        one(8, "multi-level space"),
        r(9, 10, "well/pool/fountain"),
        one(11, "ODDITY"),
        one(12, "airshaft/lightshaft"),
      ],
      [
        one(1, "escaped/lost specimen"),
        one(2, "map/notes/formula"),
        one(3, "COMMON ITEM"),
        one(4, "USEFUL ITEM"),
        one(5, "monster body part"),
        r(6, 8, "books/scrolls"),
        one(9, "alchemical/magical supplies"),
        one(10, "1d4+1 BOOTY"),
        one(11, "1d6+1 BOOTY"),
        one(12, "1d8+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "rugs/carpets"),
        one(3, "quiet"),
        one(4, "statues/carvings"),
        one(5, "mural/mosaic"),
        one(6, "light source"),
        one(7, "firepit/braziers"),
        r(8, 9, "furniture"),
        one(10, "astrological/occult/arcane symbols"),
        r(11, 12, "roll 1d10 twice"),
      ],
    ),
  },
  ruined: {
    overview: [
      {
        label: "Builder",
        rows: [
          one(1, "kobold/goblin/orc"),
          r(2, 6, "human"),
          one(7, "halfling"),
          one(8, "dwarf"),
          one(9, "elf"),
          r(10, 11, "beast people"),
          one(12, "strange/otherworldly"),
        ],
      },
      {
        label: "Settlement type",
        rows: [
          r(1, 2, "unknown"),
          r(3, 4, "village"),
          r(5, 7, "keep/castle"),
          r(8, 10, "town"),
          r(11, 12, "city"),
        ],
      },
    ],
    connection: [
      one(1, "sinkhole/fissure"),
      one(2, "natural barrier/obstacle"),
      r(3, 4, "difficult/treacherous terrain"),
      r(5, 12, "adjacent area"),
    ],
    common: [
      one(1, "sewers/midden/dump"),
      one(2, "settlement defenses (walls, moat, etc.)"),
      r(3, 4, "shacks/slums/poor quarter"),
      r(5, 6, "homes/residential quarter"),
      r(7, 8, "watering hole/well/cistern/aqueduct"),
      one(9, "workshops/industrial quarter"),
      one(10, "shops/market/mercantile quarter"),
      one(11, "docks/trading post/caravansary"),
      one(12, "temple/religious quarter"),
    ],
    unique: [
      one(1, "Graveyard/Necropolis"),
      one(2, "Monument/Statue/Obelisk"),
      one(3, "Gallows/Arena/Theater"),
      one(4, "Main Marketplace/Bazaar"),
      one(5, "Main Plaza/Parade Ground"),
      one(6, "Guardhouse/Barracks"),
      one(7, "Shrine/Temple (ELEMENT/ASPECT)"),
      one(8, "Shaman's Hut/Library/Wizard's Tower"),
      one(9, "Leader's Hut/Palace"),
      r(10, 12, "Dungeon Entrance"),
    ],
    discovery: FEATURE_FIND(
      [
        r(1, 2, "potholes/pitfalls"),
        one(3, "barrier/obstacle"),
        one(4, "hiding places"),
        one(5, "unstable/rickety structure"),
        r(6, 7, "treacherous footing"),
        r(8, 9, "hidden find"),
        one(10, "water source/feature"),
        one(11, "vantage point"),
        one(12, "defensible position"),
      ],
      [
        one(1, "lair of CREATURE"),
        r(2, 3, "evidence of CREATURE"),
        one(4, "evidence of explorers"),
        one(5, "1d4 explorer(s)"),
        r(6, 7, "COMMON ITEM"),
        r(8, 9, "USEFUL ITEM"),
        one(10, "1d4+1 BOOTY"),
        one(11, "1d6+1 BOOTY"),
        one(12, "1d8+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "signs of battle/struggle"),
        one(3, "remains of CREATURE"),
        one(4, "remains of inhabitants"),
        one(5, "broken furniture"),
        one(6, "broken pillars/columns"),
        one(7, "statue/monument"),
        one(8, "signage/plaque"),
        one(9, "emblem/banner/crest"),
        one(10, "religious iconography"),
        r(11, 12, "roll 1d10 twice"),
      ],
    ),
  },
  unknown: {
    overview: [
      {
        label: "Entrance via",
        rows: [
          one(1, "underwater"),
          one(2, "dense thicket/forest"),
          r(3, 4, "tunnel/cave/grotto"),
          r(5, 6, "crevice/ravine/cliff face"),
          one(7, "natural labyrinth/maze"),
          one(8, "hut/shack/homestead"),
          one(9, "abandoned temple"),
          one(10, "tower/fortification"),
          r(11, 12, "ruined keep/castle"),
        ],
      },
      {
        label: "Additional theme",
        rows: [
          r(1, 2, "cryptic knowledge"),
          one(3, "inversion/reversal"),
          r(4, 5, "secrets/deception"),
          r(6, 7, "magic"),
          r(8, 9, "chaos/corruption"),
          one(10, "madness"),
          one(11, "other plane(s)"),
          one(12, "other dimension(s)"),
        ],
      },
    ],
    connection: [
      one(1, "dead-end passage"),
      one(2, "locked door to adjacent area"),
      one(3, "fissure/crack/cave"),
      one(4, "out-of-reach opening"),
      one(5, "pit/shaft/crawlspace"),
      r(6, 7, "door to passage"),
      r(8, 9, "door to adjacent area"),
      r(10, 11, "passage"),
      one(12, "secret passage"),
    ],
    common: [
      r(1, 3, "roll on CAVES/CAVERNS"),
      one(4, "roll on PRISON"),
      one(5, "roll on MINE"),
      r(6, 7, "roll on CRYPT/TOMB"),
      one(8, "roll on STRONGHOLD/FORTRESS"),
      r(9, 10, "roll on TEMPLE/SANCTUARY"),
      r(11, 12, "roll on ARCHIVE/LABORATORY"),
    ],
    unique: [
      one(1, "roll on CAVES/CAVERNS"),
      one(2, "roll on PRISON"),
      one(3, "roll on MINE"),
      one(4, "roll on CRYPT/TOMB"),
      one(5, "roll on STRONGHOLD/FORTRESS"),
      one(6, "roll on TEMPLE/SANCTUARY"),
      one(7, "roll on ARCHIVE/LABORATORY"),
      one(8, "Hall of [ASPECT]"),
      one(9, "Vault of [ELEMENT]"),
      one(10, "Chamber of [ODDITY]"),
      one(11, "Sanctum"),
      one(12, "Treasure Vault"),
    ],
    discovery: FEATURE_FIND(
      [
        one(1, "pit/fissure/chasm"),
        r(2, 3, "obstacle/puzzle"),
        one(4, "treacherous footing"),
        one(5, "sloping/slanting floor"),
        one(6, "round/geometric space"),
        one(7, "multi-level space"),
        one(8, "alcoves/niches"),
        one(9, "idol/statue/carving"),
        one(10, "well/pool/fountain"),
        one(11, "ODDITY"),
        one(12, "magic door/portal"),
      ],
      [
        one(1, "lair of CREATURE"),
        one(2, "evidence of CREATURE"),
        one(3, "cryptic runes/glyphs"),
        one(4, "1d4 rival explorer(s)"),
        one(5, "map/message"),
        one(6, "key to obstacle"),
        one(7, "COMMON ITEM"),
        one(8, "USEFUL ITEM"),
        one(9, "1d6+1 BOOTY"),
        one(10, "1d8+1 BOOTY"),
        one(11, "1d10+1 BOOTY"),
        one(12, "1d12+1 BOOTY"),
      ],
      [
        one(1, "sound/odor"),
        one(2, "statues/carvings"),
        one(3, "mural/mosaic"),
        one(4, "remains of CREATURE"),
        one(5, "light source"),
        one(6, "furniture"),
        one(7, "altar/platform/dais"),
        one(8, "occult/arcane symbols"),
        one(9, "minor ODDITY"),
        one(10, "breeze"),
        r(11, 12, "roll 1d10 twice"),
      ],
    ),
  },
};

export const MAX_UNIQUE_AREAS = 24;
export const MAX_ROOMS = 120;
export const MAX_DEPTH = 12;
