import assert from "node:assert/strict";
import {
  creatureMarkdownFilename,
  dungeonMarkdownFilename,
  formatCreatureMarkdown,
  formatDungeonMarkdown,
  formatTreasureMarkdown,
  treasureLineText,
  treasureMarkdownFilename,
} from "../../public/treasure-md.js";

assert.equal(
  treasureLineText({ item: "currency ×2", value: 18, spells: [] }),
  "currency ×2 — 18 sp",
);
assert.equal(
  treasureLineText({ item: "spell scroll", value: 40, spells: ["Light"] }),
  "spell scroll (Light) — 40 sp",
);

const md = formatTreasureMarkdown([
  {
    damage: "2d6",
    amount: 1,
    column: "inherent",
    wealthy: false,
    lines: [
      { item: "currency ×1", value: 12, spells: [] },
      { item: "leather", value: 5, spells: [] },
    ],
  },
]);

assert.equal(
  md,
  `# Treasure

2d6, amount 1, inherent

- currency ×1 — 12 sp
- leather — 5 sp
`,
);

assert.match(treasureMarkdownFilename(new Date("2026-12-20T19:05:07")), /^treasure-20261220-190507\.md$/);
assert.match(dungeonMarkdownFilename(new Date("2026-12-20T19:05:07")), /^dungeon-20261220-190507\.md$/);
assert.match(creatureMarkdownFilename(new Date("2026-12-20T19:05:07")), /^monster-20261220-190507\.md$/);

const dungeonMd = formatDungeonMarkdown({
  origin: "caves",
  uniqueAreas: 1,
  dungeon: {
    name: "The Archive",
    originLabel: "caves/caverns",
    uniqueAreas: 1,
    situation: "aboveground",
    entrance: "sealed shut",
    causeOfRuin: "arcane disaster",
    themes: ["nature/growth", "worship/sacrifice"],
    overview: [
      { label: "Cave type", value: "burrowed by monster" },
      { label: "Main entrance", value: "cave mouth" },
    ],
    rooms: [
      {
        index: 1,
        kind: "common",
        area: "collapsed area",
        dangers: ["hazard: unnatural: demonic power/effect"],
        discoveries: [],
        dressing: "sound/odor",
        exits: [{ connection: "hole/pit/sinkhole" }],
      },
      {
        index: 2,
        kind: "unique",
        area: "Midden",
        dangers: [],
        discoveries: ["feature: pit/fissure/chasm"],
        dressing: "sound/odor",
        exits: [{ connection: "tunnel" }, { connection: "crack/fissure/chasm" }],
      },
    ],
  },
});

assert.equal(
  dungeonMd,
  `# The Archive

caves/caverns, 1 unique area

## Facts

- Situation: aboveground
- Entrance: sealed shut
- Cause of ruin: arcane disaster
- Themes: nature/growth; worship/sacrifice
- Cave type: burrowed by monster
- Main entrance: cave mouth

## 1. common — collapsed area

- Dangers: hazard: unnatural: demonic power/effect
- Dressing: sound/odor
- Exits: 1
- Exit connections: 1. hole/pit/sinkhole

## 2. unique — Midden

- Discoveries: feature: pit/fissure/chasm
- Dressing: sound/odor
- Exits: 2
- Exit connections: 1. tunnel; 2. crack/fissure/chasm
`,
);

const creatureMd = formatCreatureMarkdown({
  creature: {
    name: "Milkspider",
    notation:
      "Milkspider (neutral, tiny, horde, stealthy): a pale arachnid. HP 1; Armor 0; Damage bite 1 (touch); Booty none; Wants to lay in provisions; Moves ▸ Wait and watch in silence",
    kind: "spider",
    hp: 1,
    armor: 0,
    damage: "bite 1 (touch)",
    appearing: "8 per wave",
    booty: "none",
    wants: "to lay in provisions",
    moves: ["Wait and watch in silence", "Entrap them in sticky webs"],
  },
});

assert.equal(
  creatureMd,
  `# Milkspider

Milkspider (neutral, tiny, horde, stealthy): a pale arachnid. HP 1; Armor 0; Damage bite 1 (touch); Booty none; Wants to lay in provisions; Moves ▸ Wait and watch in silence

## Facts

- Type: spider
- HP: 1
- Armor: 0
- Damage: bite 1 (touch)
- Appearing: 8 per wave
- Booty: none
- Wants: to lay in provisions

## Moves

- Wait and watch in silence
- Entrap them in sticky webs
`,
);

console.log("treasure-md selftest ok");
