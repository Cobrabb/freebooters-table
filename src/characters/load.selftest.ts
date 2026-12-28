import { normalizeShopItem } from "../shops/document.js";
import assert from "node:assert/strict";
import { emptyDocument, mergeDocument } from "./document.js";
import { emptyNoteDocument, mergeNoteDocument } from "../notes/document.js";

const gear = [
  { description: "Shield", weight: 2, equipped: false, uses: 4 },
  { description: "Rations", weight: 0.5, uses: 3 },
];
const custom = mergeDocument(emptyDocument(), {
  class: "Bard", strength: 8, strength_max: 16, capacity_mod: 7,
  capacity: 99, carried: 99, gear,
});
assert.deepEqual([custom.capacity_mod, custom.capacity, custom.carried], [7, 6, 2.5]);
const fighter = mergeDocument(custom, { class: " Fighter ", strength: 16, gear: [] });
assert.deepEqual([fighter.capacity_mod, fighter.capacity, fighter.carried], [10, 12, 0]);
const note = mergeNoteDocument(emptyNoteDocument(), {
  capacity_mod: 7, STR: 2, class: "Fighter", carried: 99, gear,
});
assert.deepEqual([note.capacity, note.carried], [7, 2.5]);

const mixed = [{ description: "Bag", weight: -3 }, { description: "Ore", weight: 42.5 }];
for (const doc of [
  mergeDocument(fighter, { gear: mixed }),
  mergeNoteDocument(note, { gear: mixed }),
]) {
  assert.equal(doc.gear[0].weight, 0);
  assert.equal(doc.carried, 42.5);
}
assert.equal(normalizeShopItem(mixed[0])?.weight, 0);
assert.equal(normalizeShopItem(mixed[1])?.weight, 42.5);
