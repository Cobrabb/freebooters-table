import assert from "node:assert/strict";
import { parseFormula } from "../dice/roll.js";
import {
  MAX_ROLL_AGAINS,
  rollTreasure,
  splitBootyRoll,
  type TreasureRoller,
} from "./booty.js";

assert.deepEqual(splitBootyRoll(37), [16, 16, 5]);
assert.deepEqual(splitBootyRoll(32), [16, 16]);
assert.deepEqual(splitBootyRoll(16), [16]);
assert.deepEqual(splitBootyRoll(17), [16, 1]);
assert.deepEqual(splitBootyRoll(1), [1]);
assert.deepEqual(splitBootyRoll(0), []);
assert.deepEqual(splitBootyRoll(-4), []);

function script(totals: number[]) {
  const formulas: string[] = [];
  let i = 0;
  const roll: TreasureRoller = (formula) => {
    formulas.push(formula);
    assert.ok(parseFormula(formula), formula);
    assert.equal(/[a-z]/i.test(formula.replace(/d/gi, "")), false, formula);
    if (i >= totals.length) {
      throw new Error(`unexpected roll ${formula} after ${formulas.join(", ")}`);
    }
    const spec = parseFormula(formula)!;
    const total = totals[i]!;
    i += 1;
    return {
      formula: spec.canonical,
      results: [total],
      faces: [{ sides: spec.dice[0]!.sides, value: total }],
      modifier: spec.modifier,
      total,
    };
  };
  return {
    roll,
    formulas,
    done() {
      assert.equal(i, totals.length, `unused totals, formulas ${formulas.join(", ")}`);
    },
  };
}

{
  const s = script([3, 9, 4]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: true,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(s.formulas, ["1d8", "1d8", "5d8"]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]!.item, "(HP/2) rations");
  assert.equal(lines[0]!.value, 20);
  assert.deepEqual(lines[0]!.spells, []);
}

{
  const s = script([2, 5]);
  const { lines } = rollTreasure({
    damage: "1d6+2",
    amount: 1,
    wealthy: false,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "1 ration");
  assert.equal(lines[0]!.value, 5);
}

{
  const s = script([2, 5]);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "currency ×1");
  assert.equal(lines[0]!.value, 5);
}

{
  // 17 = 16 + 1. Row 16 rolls again; the follow-up is a fresh damage roll of 1.
  const s = script([17, 1, 1, 2, 1]);
  const { lines } = rollTreasure({
    damage: "1d12",
    amount: 1,
    wealthy: false,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(
    lines.map((line) => line.item),
    ["nothing ×2", "skin/hide/fur/shell (protection/ward)"],
  );
  assert.deepEqual(
    lines.map((line) => line.value),
    [0, 20],
  );
}

{
  const s = script([3, 9, 5, 7]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "key/lockpick/password");
  assert.equal(lines[0]!.item.includes("key/"), true);
  assert.equal(lines[0]!.value, 7);
}

{
  const s = script([6, 9, 4, 1, 1, 1, 1, 1, 1, 3, 1]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "nothing ×1");
  assert.equal(lines[0]!.value, 0);
  assert.equal(lines[1]!.item, "book/scroll");
  assert.deepEqual(lines[1]!.spells, ["Acid Armor"]);
  assert.equal(lines[1]!.value, 6);
}

{
  const s = script([6, 9, 10, 8, 1]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "nothing ×1");
  assert.equal(lines[1]!.item, "weapon/armor");
  assert.equal(lines[1]!.item.includes("staff"), false);
}

{
  const s = script([7, 10, 3, 1, 1, 1, 1, 1, 1, 2]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "spell scroll");
  assert.deepEqual(lines[0]!.spells, ["Acid Armor"]);
  assert.equal(s.formulas[1], "1d10");
}

{
  const s = script([7, 10, 10, 2, 4]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "magical knife/dagger/shortsword");
  assert.equal(lines[0]!.value, 20);
}

{
  const s = script([3, 1, 11, 1, 10]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "fine decanter/vessel/cup");
  assert.equal(lines[0]!.value, 15);
}

{
  const s = script([7, 4, 2, 1, 2]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "exquisite footwear/shoes/boots");
  assert.equal(lines[0]!.value, 20);
}

{
  const s = script([15, 12, 6, 3]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(s.formulas[1], "1d8+4");
  assert.equal(lines[0]!.item, "magical wand/staff/rod/orb");
  assert.equal(lines[0]!.value, 30);
}

{
  const s = script([16, 12, 6, 2, 1]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(s.formulas[1], "1d6+6");
  assert.equal(lines[0]!.item, "nothing ×1");
  assert.equal(lines[1]!.item, "magical wand/staff/rod/orb");
}

{
  const s = script([3, 6, 11, 4, 5]);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 1,
    wealthy: false,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "gland/sac/node (supply (stealth/espionage))");
  assert.equal(lines[0]!.value, 5);
}

{
  const s = script([7, 7, 11, 11, 8, 4]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "jewelled chainmail + shield");
  assert.equal(s.formulas.includes("1d8+2"), true);
}

{
  const s = script([6, 9, 3, 4, 3, 1]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "nothing ×1");
  assert.equal(lines[1]!.item, "foodstuffs (4 rations)");
  assert.equal(lines[1]!.value, 6);
}

{
  const s = script([1, 1]);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 2,
    wealthy: false,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(lines, [
    { item: "nothing ×2", value: 0, spells: [] },
  ]);
}

{
  const s = script([]);
  assert.deepEqual(
    rollTreasure({
      damage: "1d6",
      amount: 0,
      wealthy: false,
      column: "owned",
      roll: s.roll,
    }).lines,
    [],
  );
  assert.deepEqual(
    rollTreasure({
      damage: "1d6",
      amount: -3,
      wealthy: true,
      column: "owned",
      roll: s.roll,
    }).lines,
    [],
  );
  s.done();
}

{
  const s = script([0]);
  const { lines } = rollTreasure({
    damage: "1d4-10",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "roll 0");
  assert.equal(lines[0]!.value, 0);
}

{
  const s = script([4, 9, 1]);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "nothing ×1");
  assert.equal(lines[0]!.value, 0);
  assert.equal(lines[1]!.item, "currency ×1");
  assert.equal(lines[1]!.value, 9);
}

{
  // Every owned 4 says roll again. Cap stops the chain.
  const totals = Array.from({ length: (MAX_ROLL_AGAINS + 1) * 2 }, (_, n) =>
    n % 2 === 0 ? 4 : 3,
  );
  const s = script(totals);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(lines, [
    {
      item: `currency ×${MAX_ROLL_AGAINS + 1}`,
      value: 3 * (MAX_ROLL_AGAINS + 1),
      spells: [],
    },
  ]);
}

{
  // Rarity → incidental 12 → common 12 → useful 12 → valuable → rarity …
  const totals = [7, 10];
  for (let i = 0; i < 12; i += 1) totals.push(4, 12, 12, 12, 10);
  totals.push(5);
  const s = script(totals);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  assert.equal(lines.length, 1);
  assert.match(lines[0]!.item, /unresolved/);
  assert.ok(s.formulas.length < totals.length);
}

{
  const s = script([
    11, 10, 9, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 3,
  ]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 1,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.equal(lines[0]!.item, "spellbook");
  assert.equal(lines[0]!.spells.length, 2);
  assert.deepEqual(lines[0]!.spells, ["Acid Armor", "Acid Armor"]);
}

{
  // 125 sp, 25 sp, and nothing → nothing ×1, then currency ×2 at 150 sp.
  // A separate item stays its own line and is not added into the silver.
  const s = script([2, 125, 3, 1, 1, 4, 2, 25, 1]);
  const { lines } = rollTreasure({
    damage: "1d8",
    amount: 4,
    wealthy: false,
    column: "owned",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(lines, [
    { item: "nothing ×1", value: 0, spells: [] },
    { item: "currency ×2", value: 150, spells: [] },
    { item: "decanter/vessel/cup", value: 4, spells: [] },
  ]);
}

{
  const s = script([2, 3, 2, 4]);
  const { lines } = rollTreasure({
    damage: "1d6",
    amount: 2,
    wealthy: false,
    column: "inherent",
    roll: s.roll,
  });
  s.done();
  assert.deepEqual(
    lines.map((line) => line.item),
    ["1 ration", "1 ration"],
  );
  assert.deepEqual(
    lines.map((line) => line.value),
    [3, 4],
  );
}

console.log("booty.selftest ok");
