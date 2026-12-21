import assert from "node:assert/strict";
import { formatTreasureMarkdown, treasureLineText, treasureMarkdownFilename } from "../../public/treasure-md.js";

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

console.log("treasure-md selftest ok");
