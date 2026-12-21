import assert from "node:assert/strict";
import { combinePublicRolls, type PublicRollPart } from "./feed.js";

function part(
  formula: string,
  results: number[],
  sides: number,
  modifier = 0,
): PublicRollPart {
  return {
    formula,
    results,
    faces: results.map((value) => ({ sides, value })),
    modifier,
    total: results.reduce((sum, value) => sum + value, 0) + modifier,
  };
}

assert.equal(combinePublicRolls([]), null);

const single = combinePublicRolls([part("2d6", [3, 5], 6)]);
assert.ok(single);
assert.equal(single.formula, "2d6");
assert.deepEqual(single.results, [3, 5]);
assert.equal(single.total, 8);
assert.equal(single.parts, undefined);

const grouped = combinePublicRolls([
  part("1d6", [4], 6),
  part("1d12", [9], 12),
  part("1d20+1", [7], 20, 1),
]);
assert.ok(grouped);
assert.equal(grouped.formula, "1d6 · 1d12 · 1d20+1");
assert.deepEqual(grouped.results, [4, 9, 7]);
assert.equal(grouped.faces.length, 3);
assert.deepEqual(grouped.faces[1], { sides: 12, value: 9 });
assert.equal(grouped.modifier, 0);
assert.equal(grouped.total, 21);
assert.equal(grouped.parts?.length, 3);
assert.equal(grouped.parts?.[2]?.formula, "1d20+1");
assert.deepEqual(grouped.parts?.[2]?.results, [7]);
assert.equal(grouped.parts?.[2]?.total, 8);

console.log("feed.selftest: ok");
