import assert from "node:assert/strict";
import { emptyDocument, mergeDocument } from "./document.js";
import {
  bankStash,
  inheritanceAmounts,
  splitInheritance,
  STASH_COST_SP,
  STASH_MAX,
} from "./stash.js";

const base = mergeDocument(emptyDocument("Banker"), {
  silver_on_hand: 250,
  silver_in_stash: 3,
  xp: 2,
});

const once = bankStash(base);
assert.equal(once.ok, true);
if (once.ok) {
  assert.equal(once.document.silver_on_hand, 250 - STASH_COST_SP);
  assert.equal(once.document.silver_in_stash, 4);
  assert.equal(once.document.xp, 3);
  assert.equal(once.retired, false);
}

const broke = bankStash(
  mergeDocument(emptyDocument("Broke"), { silver_on_hand: 50, silver_in_stash: 1 }),
);
assert.equal(broke.ok, false);
if (!broke.ok) assert.equal(broke.error, "insufficient_silver");

const full = bankStash(
  mergeDocument(emptyDocument("Retiree"), {
    silver_on_hand: 500,
    silver_in_stash: STASH_MAX,
  }),
);
assert.equal(full.ok, false);
if (!full.ok) assert.equal(full.error, "stash_full");

const last = bankStash(
  mergeDocument(emptyDocument("Almost"), {
    silver_on_hand: 100,
    silver_in_stash: 99,
    xp: 10,
  }),
);
assert.equal(last.ok, true);
if (last.ok) {
  assert.equal(last.document.silver_in_stash, 100);
  assert.equal(last.retired, true);
  assert.equal(last.document.xp, 11);
}

const amounts = inheritanceAmounts(7);
assert.equal(amounts.xp, 7);
assert.equal(amounts.silver, 70);

const splitOk = splitInheritance(7, 3, 4);
assert.equal(splitOk.ok, true);
if (splitOk.ok) {
  assert.equal(splitOk.xp, 3);
  assert.equal(splitOk.silver, 40);
  assert.equal(splitOk.xpCircles, 3);
  assert.equal(splitOk.silverCircles, 4);
}

const splitBad = splitInheritance(7, 2, 2);
assert.equal(splitBad.ok, false);

console.log("stash.selftest: ok");
