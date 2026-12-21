import assert from "node:assert/strict";
import { parseFormula, rollDice, type RollResult } from "../dice/roll.js";
import { generateCreature, type CreatureRoller } from "./generate.js";
import { categoryFromRoll, lookup, SIZE_ROWS } from "./tables.js";

assert.equal(categoryFromRoll(1), "monster");
assert.equal(categoryFromRoll(4), "beast");
assert.equal(categoryFromRoll(8), "humanoid");
assert.equal(categoryFromRoll(12), "human");
assert.equal(lookup(SIZE_ROWS, 1), "tiny");
assert.equal(lookup(SIZE_ROWS, 12), "huge");

function minRoller(): { roll: CreatureRoller; formulas: string[] } {
  const formulas: string[] = [];
  const roll: CreatureRoller = (formula) => {
    formulas.push(formula);
    const spec = parseFormula(formula);
    assert.ok(spec, formula);
    const results = spec!.dice.flatMap((die) => Array.from({ length: die.count }, () => 1));
    const total = results.reduce((n, v) => n + v, 0) + spec!.modifier;
    return {
      formula: spec!.canonical,
      results,
      faces: spec!.dice.flatMap((die) =>
        Array.from({ length: die.count }, () => ({ sides: die.sides, value: 1 })),
      ),
      modifier: spec!.modifier,
      total,
      dice: spec!.dice,
    } satisfies RollResult;
  };
  return { roll, formulas };
}

{
  const { roll, formulas } = minRoller();
  const creature = generateCreature({ roll });
  assert.equal(creature.category, "monster");
  assert.equal(creature.size, "huge");
  assert.ok(creature.name.length > 0);
  assert.ok(creature.hp >= 1);
  assert.ok(creature.armor >= 0);
  assert.ok(creature.moves.length >= 3 && creature.moves.length <= 5);
  assert.match(creature.notation, /^.+ \(.+\): .+\. HP \d+; Armor \d+; Damage .+; Booty .+; Wants .+; Moves /);
  assert.ok(formulas.length > 0);
}

{
  const { roll } = minRoller();
  const creature = generateCreature({
    name: "Milkspider",
    category: "beast",
    size: "tiny",
    roll,
  });
  assert.equal(creature.name, "Milkspider");
  assert.equal(creature.category, "beast");
  assert.equal(creature.size, "tiny");
  assert.equal(creature.quantity, "solitary");
}

{
  const { roll } = minRoller();
  assert.throws(() => generateCreature({ category: "dragon" as "beast", roll }));
  assert.throws(() => generateCreature({ size: "giant" as "huge", roll }));
  assert.throws(() => generateCreature({ safety: 9, roll }));
}

for (let i = 0; i < 40; i += 1) {
  const creature = generateCreature({
    wild: i % 2 === 0,
    safety: 0,
    roll: (formula) => {
      const spec = parseFormula(formula);
      assert.ok(spec, formula);
      return rollDice(spec!);
    },
  });
  assert.ok(creature.hp >= 1, creature.notation);
  assert.ok(!/Damage \w+ 0 /.test(creature.notation), creature.notation);
  assert.equal(creature.notation.includes(creature.name), true);
  assert.ok(creature.moves.length >= 3);
}

console.log("creature generate.selftest: ok");
