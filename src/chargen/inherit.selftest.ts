import assert from "node:assert/strict";
import {
  buildCharacterDocument,
  chooseStep,
  decisionHistory,
  emptyChargenState,
  rollStep,
  stepView,
  type ChargenState,
} from "./engine.js";
import { chargenTables } from "./tables.js";

// No dead freebooter → chargen starts at class (inherit hidden).
{
  const plain = emptyChargenState();
  assert.equal(plain.current, "class");
  assert.equal(plain.inheritanceOffer, undefined);
  const hist = decisionHistory(plain);
  assert.equal(hist[0]?.id, "class");
  assert.ok(!hist.some((e) => e.id === "inherit"));
}

const offer = {
  characterId: "dead-1",
  name: "Old Boots",
  stash: 4,
};

let state = emptyChargenState(offer);
assert.equal(state.current, "inherit");
assert.equal(state.inheritanceOffer?.stash, 4);

{
  const view = stepView(state);
  assert.equal(view.id, "inherit");
  assert.equal(view.mode, "choose");
  const opts = view.options as { xp: number; silver: number };
  assert.equal(opts.xp, 4);
  assert.equal(opts.silver, 40);
}

{
  const hist = decisionHistory(state);
  assert.equal(hist[0]?.pending, true);
  assert.equal(hist[0]?.id, "inherit");
}

state = chooseStep(state, { choice: "xp" });
assert.equal(state.current, "class");
assert.equal(state.inheritance?.choice, "xp");
assert.equal(state.inheritance?.stash, 4);
assert.equal(state.lockedSteps.inherit, true);

function bumpFor(s: ChargenState) {
  if (s.heritage === "human") return { strength: 1, luck: 1 };
  const favored = chargenTables.favoredByHeritage[s.heritage!]!;
  return { [favored[0]!]: 1, [favored[1] || favored[0]!]: 1 };
}

state = rollStep(state).state; // class
state = rollStep(state).state; // heritage
state = rollStep(state).state; // abilities
state = chooseStep(state, { skip: true });
state = chooseStep(state, { bumps: bumpFor(state) });
state = rollStep(state).state; // hp
state = chooseStep(state, { luckBurn: false });
state = rollStep(state).state; // alignment
state = rollStep(state).state; // traits
state = rollStep(state).state; // appearance
state = chooseStep(state, { keepAll: true, gender: "nonbinary" });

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
const shoppingSilver = state.silver?.total ?? 0;
state = chooseStep(state, { name: "Heir" });
assert.equal(state.current, "done");

const docXp = buildCharacterDocument(state);
assert.equal(docXp.xp, 4);
assert.equal(docXp.silver_on_hand, shoppingSilver);

// Silver inheritance path
let silverState = emptyChargenState(offer);
silverState = chooseStep(silverState, { choice: "silver" });
assert.equal(silverState.inheritance?.choice, "silver");
silverState = rollStep(silverState).state;
silverState = rollStep(silverState).state;
silverState = rollStep(silverState).state;
silverState = chooseStep(silverState, { skip: true });
silverState = chooseStep(silverState, { bumps: bumpFor(silverState) });
silverState = rollStep(silverState).state;
silverState = chooseStep(silverState, { luckBurn: false });
silverState = rollStep(silverState).state;
silverState = rollStep(silverState).state;
silverState = rollStep(silverState).state;
silverState = chooseStep(silverState, { keepAll: true, gender: "nonbinary" });
if (silverState.class === "Fighter") {
  silverState = chooseStep(silverState, { weapon: "axe" });
} else if (silverState.class === "Thief") {
  silverState = chooseStep(silverState, { expertise: "Locks" });
} else if (silverState.class === "Cleric") {
  silverState = chooseStep(silverState, {
    deity: "Moon",
    domain1: "Night",
    domain2: "Secrets",
    tenet: "Keep vigil",
  });
} else {
  silverState = rollStep(silverState).state;
  silverState = chooseStep(silverState, { acceptSpells: true });
}
silverState = rollStep(silverState).state;
silverState = rollStep(silverState).state;
const shop = silverState.silver?.total ?? 0;
silverState = chooseStep(silverState, { name: "Heir Two" });
const docSilver = buildCharacterDocument(silverState);
assert.equal(docSilver.xp, 0);
assert.equal(docSilver.silver_on_hand, shop + 40);

// Zero / missing stash offer stays on class
assert.equal(emptyChargenState({ ...offer, stash: 0 }).current, "class");
assert.equal(emptyChargenState(null).current, "class");

console.log("inherit.selftest: ok");
