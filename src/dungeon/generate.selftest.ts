import assert from "node:assert/strict";
import { parseFormula, rollDice, type RollResult } from "../dice/roll.js";
import { generateDungeon, type DungeonRoller } from "./generate.js";
import { ORIGINS, lookup, EXIT_COUNT, areaFromExploration } from "./tables.js";

assert.equal(lookup(EXIT_COUNT, 1), "1");
assert.equal(lookup(EXIT_COUNT, 12), "6");
assert.equal(areaFromExploration(1).kind, "common");
assert.equal(areaFromExploration(13).kind, "unique");
assert.equal(areaFromExploration(17).discoveryFormula, "1d4");

function minRoller(): { roll: DungeonRoller; formulas: string[] } {
  const formulas: string[] = [];
  const roll: DungeonRoller = (formula) => {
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

for (const origin of ORIGINS) {
  const { roll, formulas } = minRoller();
  const dungeon = generateDungeon({ origin: origin.id, uniqueAreas: 1, roll });
  assert.equal(dungeon.origin, origin.id);
  assert.equal(dungeon.uniqueAreas, 1);
  assert.ok(dungeon.rooms.length >= 1, origin.id);
  assert.equal(dungeon.rooms.filter((room) => room.kind === "unique").length, 1);
  assert.equal(dungeon.rooms.at(-1)?.kind, "unique");
  for (const room of dungeon.rooms) {
    assert.ok(room.exits.length >= 1, `${origin.id} room ${room.index} exits`);
    assert.equal(room.exits.length, Number(lookup(EXIT_COUNT, 1)));
    assert.ok(room.area.length > 0);
    assert.equal("connections" in room, false);
  }
  assert.ok(formulas.length > 0);
  assert.equal(
    dungeon.rooms.some((room) =>
      [...room.discoveries, room.area, room.dressing].some((text) =>
        /booty table/i.test(text),
      ),
    ),
    false,
  );
}

{
  const { roll } = minRoller();
  const dungeon = generateDungeon({ origin: "crypt", uniqueAreas: 2, roll });
  assert.equal(dungeon.rooms.filter((room) => room.kind === "unique").length, 2);
}

{
  const { roll } = minRoller();
  assert.throws(() => generateDungeon({ origin: "caves", uniqueAreas: 0, roll }));
}

{
  let shrineArea = "";
  let unresolved: string[] = [];
  for (let i = 0; i < 80 && !shrineArea; i += 1) {
    const dungeon = generateDungeon({
      origin: "prison",
      uniqueAreas: 6,
      roll: (formula) => {
        const spec = parseFormula(formula);
        assert.ok(spec, formula);
        return rollDice(spec!);
      },
    });
    const shrine = dungeon.rooms.find((room) => room.area.startsWith("Shrine of"));
    if (shrine) {
      shrineArea = shrine.area;
      unresolved = dungeon.unresolved;
    }
  }
  assert.ok(shrineArea, "prison unique areas include a shrine");
  assert.equal(shrineArea.includes("ELEMENT/ASPECT"), false);
  assert.match(shrineArea, /^Shrine of \[.+ \/ .+\]$/);
  assert.equal(unresolved.includes("ELEMENT/ASPECT"), false);
}

console.log("dungeon generate.selftest: ok");
