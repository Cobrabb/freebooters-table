import assert from "node:assert/strict";
import test from "node:test";
import {
  abilityMod, classResourceMaxes, memorizedSpellLimit, emptyDocument,
  applyClassResourceCurrents, clampClassResourcesAfterMaxChange,
} from "./document.js";

test("temporary scores and all class maxima match the playbooks", () => {
  assert.deepEqual(Array.from({ length: 21 }, (_, score) => abilityMod(score)),
    [-3,-3,-3,-3,-2,-2,-1,-1,-1,0,0,0,0,1,1,1,2,2,3,3,3]);
  for (let level = 1; level <= 20; level++) {
    for (let INT = -3; INT <= 3; INT++) {
      const WIS = -INT;
      for (const moves of [[], ["veteran"], ["wizard"], ["veteran", "wizard"]]) {
        assert.deepEqual(classResourceMaxes({ level, INT, WIS, advanced_moves: moves }), {
          favor: Math.max(1, level + WIS),
          power: Math.max(1, level + INT),
          cunning: Math.max(1, level + INT),
          mettle: level + (moves.includes("veteran") ? 2 : 1),
        });
        assert.equal(memorizedSpellLimit(level, INT, moves),
          moves.includes("wizard") ? Math.max(0, level + INT) : level + 1);
      }
    }
  }
});

test("patch and level-change paths preserve penalties and cap Power", () => {
  const base = { ...emptyDocument(), level: 4, INT: 1, WIS: 1 };
  for (const [level, current, expected, power] of [
    [6, 2, 2, 2], [2, 5, 3, 3], [2, 7, 3, 3], [4, 0, 0, 0],
  ]) {
    const values = { favor: current, cunning: current, mettle: current, power: current };
    const patched = { ...base, level, ...values };
    const adjusted = { ...patched };
    applyClassResourceCurrents(patched, base, values);
    clampClassResourcesAfterMaxChange(adjusted, classResourceMaxes(base));
    for (const doc of [patched, adjusted]) {
      assert.deepEqual([doc.favor, doc.cunning, doc.mettle, doc.power],
        [expected, expected, expected, power]);
    }
  }
});
