import assert from "node:assert/strict";
import { abilityMod } from "../characters/document.js";
import {
  buildCharacterDocument,
  chooseStep,
  emptyChargenState,
  rollStep,
  type ChargenState,
} from "./engine.js";
import { chargenTables } from "./tables.js";

function bumpFor(state: ChargenState) {
  if (state.heritage === "human") return { strength: 1, luck: 1 };
  const favored = chargenTables.favoredByHeritage[state.heritage!]!;
  return { [favored[0]!]: 1, [favored[1] || favored[0]!]: 1 };
}

function advanceToHp(): ChargenState {
  let state = emptyChargenState();
  state = rollStep(state).state; // class
  state = rollStep(state).state; // heritage
  state = rollStep(state).state; // abilities
  assert.ok(state.abilities);
  assert.ok(state.abilitiesTemp);
  for (const key of Object.keys(state.abilities)) {
    assert.equal(
      state.abilitiesTemp![key as keyof typeof state.abilities],
      state.abilities[key as keyof typeof state.abilities],
    );
  }
  state = chooseStep(state, { skip: true }); // swap
  state = chooseStep(state, { bumps: bumpFor(state) });
  state = rollStep(state).state; // hp
  assert.ok(state.hp);
  assert.equal(state.hp.luckBurn, false);
  return state;
}

// Burn luck: temporary luck −1, permanent unchanged, HP +1.
{
  let state = advanceToHp();
  const hpBefore = state.hp!.total;
  const luckPerm = state.abilities!.luck;
  const luckTemp = state.abilitiesTemp!.luck;

  state = chooseStep(state, { luckBurn: true });
  assert.equal(state.hp!.luckBurn, true);
  assert.equal(state.hp!.total, hpBefore + 1, "HP must rise by 1 when luck is burned");
  assert.equal(state.abilities!.luck, luckPerm, "permanent luck unchanged");
  assert.equal(state.abilitiesTemp!.luck, luckTemp - 1, "temporary luck −1");
  assert.equal(state.modifiers!.luck, abilityMod(luckTemp - 1));

  // Finish enough of chargen to commit a document and prove HP sticks.
  state = rollStep(state).state; // alignment
  state = rollStep(state).state; // traits
  state = rollStep(state).state; // appearance
  state = chooseStep(state, { keepAll: true, gender: "female" });
  if (state.class === "Fighter") {
    state = chooseStep(state, { weapon: "sword" });
  } else if (state.class === "Thief") {
    state = chooseStep(state, { expertise: "Stealth" });
  } else if (state.class === "Cleric") {
    state = chooseStep(state, {
      deity: "Sun",
      domain1: "Light",
      domain2: "Mercy",
      tenet: "Aid the wounded",
    });
  } else {
    state = rollStep(state).state;
    state = chooseStep(state, { acceptSpells: true });
  }
  state = rollStep(state).state; // gear
  state = rollStep(state).state; // silver
  state = chooseStep(state, { name: "Burn Tester" });
  assert.equal(state.current, "done");

  const doc = buildCharacterDocument(state);
  assert.equal(doc.hp_max, hpBefore + 1);
  assert.equal(doc.hp, hpBefore + 1);
  assert.equal(doc.luck_max, luckPerm);
  assert.equal(doc.luck, luckTemp - 1);
}

// Keep HP: no luck burn, totals unchanged.
{
  let state = advanceToHp();
  const hpBefore = state.hp!.total;
  const luckPerm = state.abilities!.luck;
  const luckTemp = state.abilitiesTemp!.luck;
  state = chooseStep(state, { luckBurn: false });
  assert.equal(state.hp!.luckBurn, false);
  assert.equal(state.hp!.total, hpBefore);
  assert.equal(state.abilities!.luck, luckPerm);
  assert.equal(state.abilitiesTemp!.luck, luckTemp);
}

console.log("burn-luck-hp.selftest: ok");
