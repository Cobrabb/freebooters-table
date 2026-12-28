import assert from "node:assert/strict";
import { classLoadBase } from "../characters/document.js";
import {
  armorFromGear,
  catalogArmorTags,
  tagsHaveArmorStat,
} from "../gear/armor.js";
import {
  buildCharacterDocument,
  catalogShopItem,
  chooseStep,
  decisionHistory,
  emptyChargenState,
  rollStep,
  stepView,
  type ChargenState,
} from "./engine.js";
import { chargenTables } from "./tables.js";

function bumpFor(state: ChargenState) {
  if (state.heritage === "human") return { strength: 1, luck: 1 };
  const favored = chargenTables.favoredByHeritage[state.heritage!]!;
  return { [favored[0]!]: 1, [favored[1] || favored[0]!]: 1 };
}

let state = emptyChargenState();
{
  const hist = decisionHistory(state);
  assert.equal(hist[0]?.pending, true);
  assert.equal(hist[0]?.id, "class");
  assert.equal(hist.length, 1);
}
state = rollStep(state).state; // class
assert.ok(state.class);
{
  const hist = decisionHistory(state);
  assert.equal(hist[0]?.pending, true);
  assert.equal(hist[0]?.id, "heritage");
  assert.equal(hist[1]?.id, "class");
  assert.equal(hist[1]?.result, state.class);
  assert.equal(hist[1]?.pending, false);
  assert.ok(!String(hist[1]?.result).includes("d12"));
}
state = rollStep(state).state; // heritage
assert.ok(state.heritage);
state = rollStep(state).state; // abilities
assert.equal(Object.keys(state.abilities || {}).length, 7);
assert.equal(Object.keys(state.abilitiesTemp || {}).length, 7);
{
  const swapView = stepView(state);
  assert.equal(swapView.id, "swap");
  const opts = swapView.options as {
    usefulAbilities?: string[];
    modChangeScores?: number[];
    abilityModifierRows?: unknown[];
  };
  const useful = chargenTables.usefulAbilitiesByClass[state.class!]!;
  assert.deepEqual(opts.usefulAbilities, useful);
  assert.deepEqual(opts.modChangeScores, [4, 6, 9, 13, 16, 18]);
  assert.equal(opts.abilityModifierRows?.length, 7);
}
state = chooseStep(state, { skip: true }); // swap
{
  const bumpView = stepView(state);
  assert.equal(bumpView.id, "heritageBonus");
  const opts = bumpView.options as {
    usefulAbilities?: string[];
    modChangeScores?: number[];
  };
  assert.deepEqual(
    opts.usefulAbilities,
    chargenTables.usefulAbilitiesByClass[state.class!]!,
  );
  assert.deepEqual(opts.modChangeScores, [4, 6, 9, 13, 16, 18]);
}
state = chooseStep(state, { bumps: bumpFor(state) });
assert.ok(state.modifiers);
state = rollStep(state).state; // hp
assert.ok(state.hp);
state = chooseStep(state, { luckBurn: false });
assert.equal(state.abilitiesTemp?.luck, state.abilities?.luck);
state = rollStep(state).state; // alignment
assert.ok(state.alignment);
state = rollStep(state).state; // traits
state = rollStep(state).state; // appearance
assert.equal(state.appearance?.gender, undefined);
state = chooseStep(state, {
  keepAll: true,
  gender: "nonbinary",
});
assert.equal(state.appearance?.gender, "nonbinary");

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
  state = rollStep(state).state; // spells
  const spells = (state.classMove as { spells?: string[] } | undefined)?.spells;
  assert.ok(spells && spells.length === 2);
  assert.equal(state.lockedSteps.classMove, undefined);
  state = chooseStep(state, { acceptSpells: true });
  assert.equal(state.lockedSteps.classMove, true);
  assert.notEqual(state.current, "classMove");
}

state = rollStep(state).state; // gear
state = rollStep(state).state; // silver
state = chooseStep(state, { name: "Test Freebooter" });
assert.equal(state.current, "done");
{
  const hist = decisionHistory(state);
  assert.equal(hist[0]?.id, "done");
  assert.ok(hist.some((e) => e.id === "name" && e.result === "Test Freebooter"));
  // Reverse chrono after the head: name is the latest completed step.
  const prior = hist.filter((e) => e.id !== "done");
  assert.equal(prior[0]?.id, "name");
  for (const entry of prior) {
    assert.equal(entry.pending, false);
    assert.ok(entry.result && !/\bd\d+\b/.test(entry.result));
  }
}
const doc = buildCharacterDocument(state);
assert.equal(doc.character_name, "Test Freebooter");
assert.ok(doc.hp_max >= 1);
assert.equal(doc.luck_max, state.abilities?.luck);
assert.equal(doc.luck, state.abilitiesTemp?.luck);
assert.ok(doc.gear.length > 0);
assert.ok(
  !doc.gear.some((g) => /^Expertise:/i.test(g.description)),
  "expertise must not be gear",
);
assert.ok(
  !doc.gear.some((g) => /^Disciple of\s+/i.test(g.description)),
  "disciple/domain must not be gear",
);
assert.ok(
  !doc.gear.some((g) => /^Spell:/i.test(g.description)),
  "spells must not be gear",
);
if (doc.class === "Fighter") {
  assert.ok(doc.favored_weapons.length >= 1);
  assert.equal(doc.expertise.length, 0);
} else if (doc.class === "Thief") {
  assert.deepEqual(doc.expertise, ["Stealth"]);
  assert.equal(doc.favored_weapons.length, 0);
} else if (doc.class === "Cleric") {
  assert.equal(doc.deity, "Sun");
  assert.deepEqual(doc.domains, ["Light", "Mercy"]);
  assert.equal(doc.tenet, "Aid the wounded");
} else if (doc.class === "Magic-User") {
  assert.equal(doc.spells.length, 2);
  assert.ok(doc.spells.every((s) => s.memorized && s.name));
  assert.equal(doc.power, Math.max(1, doc.level + doc.INT));
  assert.ok(doc.gear.some((g) => /^Spellbook$/i.test(g.description)));
}
if (doc.class === "Cleric") {
  assert.equal(doc.favor, Math.max(1, doc.level + doc.WIS));
} else if (doc.class === "Thief") {
  assert.equal(doc.cunning, Math.max(1, doc.level + doc.INT));
} else if (doc.class === "Fighter") {
  assert.equal(doc.mettle, doc.level + 1);
}
// Random items (incl. fine) must use table weights, not always 0.
{
  const byName = new Map(
    chargenTables.randomItems.map((r) => [r.item.toLowerCase(), r.weight]),
  );
  for (const g of doc.gear) {
    const key = g.description.toLowerCase();
    if (!byName.has(key)) continue;
    assert.equal(
      g.weight,
      byName.get(key),
      `random item weight for ${g.description}`,
    );
  }
}
// Display tags cannot change the generated properties.
assert.equal(armorFromGear(doc.gear.map(g => ({ ...g, tags: "99 armor" }))), doc.armor);
{
  for (const g of doc.gear) {
    const catalog = catalogArmorTags(g.description);
    if (!catalog) continue;
    assert.ok(
      tagsHaveArmorStat(g.tags),
      `armor tags for ${g.description}: ${g.tags}`,
    );
    assert.equal(g.tags, catalog);
  }
  assert.equal(doc.armor, armorFromGear(doc.gear));
}
{
  const load = classLoadBase(doc.class);
  assert.equal(load != null, true);
  assert.equal(doc.capacity_mod, load);
  assert.equal(doc.capacity, doc.STR + (load ?? 0));
}
// Fighter favored weapon gear row uses the marketplace catalog's weight/tags.
for (const weapon of chargenTables.fighterWeapons) {
  const catalog = catalogShopItem(weapon);
  assert.ok(catalog, `catalog row for ${weapon}`);
  const fighter: ChargenState = {
    ...emptyChargenState(),
    current: "gear",
    class: "Fighter",
    classMove: { type: "fighter", weapon },
  };
  const row = rollStep(fighter).state.gear?.items.find(
    (g) => g.description === weapon,
  );
  assert.ok(row, `gear row for ${weapon}`);
  assert.equal(row.weight, catalog.weight, `weight for ${weapon}`);
  assert.equal(row.tags, catalog.tags, `tags for ${weapon}`);
}
console.log("chargen.selftest: ok", doc.class, doc.heritage.split("—")[0]?.trim());
