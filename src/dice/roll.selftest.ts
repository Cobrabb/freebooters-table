import assert from "node:assert/strict";
import { parseFormula, rollDice } from "./roll.js";

function expectParse(
  input: string,
  expected: { dice: { count: number; sides: number }[]; modifier: number; canonical: string },
) {
  const got = parseFormula(input);
  assert.ok(got, `expected parse of ${JSON.stringify(input)}`);
  assert.deepEqual(got, expected);
}

expectParse("1d20", { dice: [{ count: 1, sides: 20 }], modifier: 0, canonical: "1d20" });
expectParse("2d6", { dice: [{ count: 2, sides: 6 }], modifier: 0, canonical: "2d6" });
expectParse("3d7 + -1", {
  dice: [{ count: 3, sides: 7 }],
  modifier: -1,
  canonical: "3d7-1",
});
expectParse("3d7+-1", {
  dice: [{ count: 3, sides: 7 }],
  modifier: -1,
  canonical: "3d7-1",
});
expectParse("1d20+2", {
  dice: [{ count: 1, sides: 20 }],
  modifier: 2,
  canonical: "1d20+2",
});
expectParse("2d6+1d4-1", {
  dice: [
    { count: 2, sides: 6 },
    { count: 1, sides: 4 },
  ],
  modifier: -1,
  canonical: "2d6+1d4-1",
});
expectParse("3d100", {
  dice: [{ count: 3, sides: 100 }],
  modifier: 0,
  canonical: "3d100",
});

assert.equal(parseFormula("0d6"), null);
assert.equal(parseFormula("1d1"), null);
assert.equal(parseFormula("21d6"), null);
assert.equal(parseFormula("d20"), null);
assert.equal(parseFormula("1d20 + foo"), null);

const rolled = rollDice(parseFormula("3d7 + -1")!);
assert.equal(rolled.faces.length, 3);
assert.equal(rolled.modifier, -1);
assert.equal(rolled.formula, "3d7-1");
assert.equal(
  rolled.total,
  rolled.results.reduce((a, b) => a + b, 0) - 1,
);
for (const face of rolled.faces) {
  assert.equal(face.sides, 7);
  assert.ok(face.value >= 1 && face.value <= 7);
}

console.log("roll.selftest: ok");
