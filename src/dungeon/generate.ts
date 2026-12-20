/**
 * Judge dungeon generator. Dice are rolled through the caller so they can be
 * published. Booty tables are not rolled; amount dice are.
 */

import { parseFormula, type RollResult } from "../dice/roll.js";
import {
  ACTIVITY,
  BEAST_HABITAT,
  BEASTS,
  CAUSE_OF_RUIN,
  CREATURE_KIND,
  DANGER_ELEMENT,
  DANGER_KIND,
  DANGER_MAGIC,
  DETAILS_ABILITY,
  DETAILS_ASPECT,
  DETAILS_ELEMENT,
  DETAILS_MAGIC,
  ENTRANCE,
  EXIT_COUNT,
  HAZARD_KIND,
  HAZARD_NATURAL,
  HAZARD_TRAP,
  HAZARD_UNNATURAL,
  HUMANOID_KIND,
  HUMANOIDS,
  LEADER_KIND,
  LEADERS,
  MAX_DEPTH,
  MAX_ROOMS,
  MAX_UNIQUE_AREAS,
  MONSTER_KIND,
  MONSTERS,
  NAME_TEMPLATE,
  NAME_WORDS,
  ODDITY,
  ORIGINS,
  SITUATION,
  THEME_CATEGORY,
  THEMES,
  TYPE_TABLES,
  areaFromExploration,
  lookup,
  lookupD100Pair,
  originFromRoll,
  originLabel,
  type DungeonTypeTables,
  type OriginId,
  type TableRow,
} from "./tables.js";

export type DungeonRoller = (formula: string) => RollResult;

export type DungeonExit = { connection: string };

export type DungeonRoom = {
  index: number;
  kind: "common" | "unique";
  explorationRoll: number;
  area: string;
  dangers: string[];
  discoveries: string[];
  dressing: string;
  exits: DungeonExit[];
};

export type DungeonResult = {
  name: string;
  origin: OriginId;
  originLabel: string;
  uniqueAreas: number;
  situation: string;
  entrance: string;
  extraEntrances: string[];
  causeOfRuin: string;
  themes: string[];
  overview: { label: string; value: string }[];
  rooms: DungeonRoom[];
  unresolved: string[];
};

const UNRESOLVED_MARKERS = [
  "[NAME]",
  "ALIGNMENT",
  "COMMON ITEM",
  "USEFUL ITEM",
  "HORDE",
  "GROUP",
  "DEMIGOD/SAINT",
  "MARTYR/SAINT",
  "Roll up an NPC",
  "monster body part",
  "adjacent dungeon",
  "Dungeon Entrance",
  "Gateway to underlands",
  "hidden find",
];

function themeCountForUniqueAreas(uniqueAreas: number): number {
  if (uniqueAreas <= 1) return 2;
  if (uniqueAreas <= 4) return 3;
  if (uniqueAreas <= 8) return 4;
  return 5;
}

export function generateDungeon(opts: {
  origin: OriginId;
  uniqueAreas: number;
  roll: DungeonRoller;
}): DungeonResult {
  if (!ORIGINS.some((o) => o.id === opts.origin)) {
    throw new Error("bad_origin");
  }
  if (
    !Number.isInteger(opts.uniqueAreas) ||
    opts.uniqueAreas < 1 ||
    opts.uniqueAreas > MAX_UNIQUE_AREAS
  ) {
    throw new Error("bad_unique_areas");
  }

  const unresolved = new Set<string>();
  const ctx: Ctx = {
    roll: opts.roll,
    origin: opts.origin,
    unresolved,
    depth: 0,
    page: opts.origin,
  };

  const name = rollName(ctx);
  const situation = lookup(SITUATION, rollDie(ctx,"1d12"));
  const entranceRoll = rollDie(ctx,"1d12");
  let entrance = lookup(ENTRANCE, entranceRoll);
  const extraEntrances: string[] = [];
  if (entranceRoll >= 11) {
    const count = rollDie(ctx,"1d6+1");
    for (let i = 0; i < count; i += 1) {
      extraEntrances.push(lookup(ENTRANCE, rollDie(ctx,"1d10")));
    }
    entrance = `multiple entrances: ${extraEntrances.join("; ")}`;
  }
  const causeOfRuin = lookup(CAUSE_OF_RUIN, rollDie(ctx,"1d12"));
  const themes: string[] = [];
  const themeCount = themeCountForUniqueAreas(opts.uniqueAreas);
  for (let i = 0; i < themeCount; i += 1) {
    themes.push(rollTheme(ctx));
  }

  const overview = rollOverview(ctx);
  if (opts.origin === "lair") {
    ctx.occupant = overview.find((row) => row.label === "Main occupant")?.value;
  }
  ctx.builder = overview.find((row) => row.label === "Builder")?.value;

  const rooms: DungeonRoom[] = [];
  let exploration = 0;
  let uniqueFound = 0;
  while (uniqueFound < opts.uniqueAreas && rooms.length < MAX_ROOMS) {
    const explorationRoll = rollDie(ctx,"1d12") + exploration;
    const contents = areaFromExploration(explorationRoll);
    const rolledArea = rollArea(ctx, contents.kind);
    const area = rolledArea.area;
    const page = TYPE_TABLES[rolledArea.page === "lair" ? "unknown" : rolledArea.page];
    const dangers: string[] = [];
    for (let i = 0; i < contents.dangers; i += 1) dangers.push(rollDanger(ctx));
    let discoveryCount = contents.discoveries;
    if (contents.discoveryFormula) {
      discoveryCount = rollDie(ctx,contents.discoveryFormula);
    }
    const discoveries: string[] = [];
    const discoveryTables =
      ctx.origin === "lair" ? tablesForRoom(ctx).discovery : page.discovery;
    for (let i = 0; i < discoveryCount; i += 1) {
      discoveries.push(rollDiscovery(ctx, discoveryTables));
    }
    const dressing = rollDressing(ctx, discoveryTables.dressing);
    const exitCount = Number(lookup(EXIT_COUNT, rollDie(ctx,"1d12")));
    const exits: DungeonExit[] = [];
    const connectionTable =
      ctx.origin === "lair" ? tablesForRoom(ctx).connection : page.connection;
    for (let i = 0; i < exitCount; i += 1) {
      exits.push({
        connection: expand(ctx, lookup(connectionTable, rollDie(ctx,"1d12")), "dungeon"),
      });
    }
    rooms.push({
      index: rooms.length + 1,
      kind: contents.kind,
      explorationRoll,
      area,
      dangers,
      discoveries,
      dressing,
      exits,
    });
    if (contents.kind === "unique") uniqueFound += 1;
    if (contents.explorationDelta === "reset") exploration = 0;
    else exploration += contents.explorationDelta;
  }

  return {
    name,
    origin: opts.origin,
    originLabel: originLabel(opts.origin),
    uniqueAreas: opts.uniqueAreas,
    situation,
    entrance,
    extraEntrances,
    causeOfRuin,
    themes,
    overview,
    rooms,
    unresolved: [...unresolved],
  };
}

type Ctx = {
  roll: DungeonRoller;
  origin: OriginId;
  unresolved: Set<string>;
  depth: number;
  page: OriginId;
  occupant?: string;
  builder?: string;
  lairKind?: OriginId;
  prevailing?: "good" | "lawful" | "neutral" | "chaotic" | "evil";
};

function die(ctx: Ctx, formula: string): number {
  const spec = parseFormula(formula);
  if (!spec) throw new Error(`bad_formula:${formula}`);
  return ctx.roll(formula).total;
}

function rollDie(ctx: Ctx, formula: string): number {
  return die(ctx, formula);
}

function noteUnresolved(ctx: Ctx, text: string): void {
  for (const marker of UNRESOLVED_MARKERS) {
    if (text.includes(marker)) ctx.unresolved.add(marker);
  }
}

function rollName(ctx: Ctx): string {
  const template = lookup(NAME_TEMPLATE, rollDie(ctx,"1d12"));
  let name = template;
  if (name.includes("[PLACE]")) {
    name = name.replaceAll("[PLACE]", lookupD100Pair(NAME_WORDS, rollDie(ctx,"1d100")).place);
  }
  if (name.includes("[ADJECTIVE]")) {
    name = name.replaceAll(
      "[ADJECTIVE]",
      lookupD100Pair(NAME_WORDS, rollDie(ctx,"1d100")).adjective,
    );
  }
  if (name.includes("[NOUN]")) {
    const noun = lookupD100Pair(NAME_WORDS, rollDie(ctx,"1d100")).noun;
    if (noun === "[NAME]") ctx.unresolved.add("[NAME]");
    name = name.replaceAll("[NOUN]", noun);
  }
  return name;
}

function rollTheme(ctx: Ctx): string {
  const category = lookup(THEME_CATEGORY, rollDie(ctx,"1d12"));
  const rows = THEMES[category] ?? THEMES.Grim!;
  let theme = lookup(rows, rollDie(ctx,"1d12"));
  if (theme === "roll GRIM, turn it up to 11") {
    theme = `${lookup(THEMES.Grim!, rollDie(ctx,"1d12"))}, turn it up to 11`;
  }
  return expand(ctx, theme, "details");
}

function rollOverview(ctx: Ctx): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (ctx.origin === "temple") {
    rows.push({ label: "Alignment", value: rollAlignment(ctx) });
  }
  const tables = TYPE_TABLES[ctx.origin];
  for (const entry of tables.overview) {
    let value = lookup(entry.rows, rollDie(ctx,"1d12"));
    if (value === "roll 1d10 twice and combine" || value === "roll 1d10 twice") {
      const a = lookup(entry.rows, rollDie(ctx,"1d10"));
      const b = lookup(entry.rows, rollDie(ctx,"1d10"));
      value = `${expand(ctx, a, "details")} + ${expand(ctx, b, "details")}`;
    } else {
      value = expand(ctx, value, "details");
    }
    rows.push({ label: entry.label, value });
  }
  if (ctx.origin === "lair") {
    let occupant = lookup(TYPE_TABLES.lair.occupant, rollDie(ctx,"1d12"));
    if (occupant === "roll 1d8 twice and combine") {
      const a = lookup(TYPE_TABLES.lair.occupant, rollDie(ctx,"1d8"));
      const b = lookup(TYPE_TABLES.lair.occupant, rollDie(ctx,"1d8"));
      occupant = `${expand(ctx, a, "creature")} + ${expand(ctx, b, "creature")}`;
    } else {
      occupant = expand(ctx, occupant, "creature");
    }
    rows.push({ label: "Main occupant", value: occupant });
  }
  return rows;
}

function rollAlignment(ctx: Ctx): string {
  // Prevailing alignment is not established during dungeon generation.
  // Roll the 1d12, leave the matrix unresolved.
  rollDie(ctx,"1d12");
  ctx.unresolved.add("ALIGNMENT");
  return "ALIGNMENT";
}

function ensureLairKind(ctx: Ctx): OriginId {
  if (ctx.lairKind) return ctx.lairKind;
  const rolled = lookup(TYPE_TABLES.lair.commonKind, rollDie(ctx,"1d12"));
  ctx.lairKind = rolled as OriginId;
  return ctx.lairKind;
}

function tablesForRoom(ctx: Ctx): DungeonTypeTables {
  if (ctx.origin === "lair") {
    return TYPE_TABLES[ensureLairKind(ctx) === "lair" ? "unknown" : ensureLairKind(ctx)];
  }
  return TYPE_TABLES[ctx.origin];
}

function pageId(ctx: Ctx): OriginId {
  if (ctx.origin === "lair") return ensureLairKind(ctx);
  return ctx.origin;
}

function rollArea(
  ctx: Ctx,
  kind: "common" | "unique",
): { area: string; page: OriginId } {
  if (kind === "unique") {
    const uniqueTable =
      ctx.origin === "lair" ? TYPE_TABLES.lair.unique : TYPE_TABLES[ctx.origin].unique;
    return resolveAreaText(
      ctx,
      lookup(uniqueTable, rollDie(ctx, "1d12")),
      "unique",
      ctx.origin === "lair" ? pageId(ctx) : ctx.origin,
    );
  }
  const startPage = pageId(ctx);
  const commonTable =
    ctx.origin === "lair" ? TYPE_TABLES[startPage === "lair" ? "unknown" : startPage].common : TYPE_TABLES[ctx.origin].common;
  return resolveAreaText(
    ctx,
    lookup(commonTable, rollDie(ctx, "1d12")),
    "common",
    startPage,
  );
}

function resolveAreaText(
  ctx: Ctx,
  text: string,
  kind: "common" | "unique",
  current: OriginId,
): { area: string; page: OriginId } {
  if (ctx.depth >= MAX_DEPTH) return { area: text, page: current };
  const rollOn = matchRollOn(text);
  if (rollOn) {
    ctx.depth += 1;
    const next = TYPE_TABLES[rollOn];
    const rolled =
      kind === "unique"
        ? lookup(next.unique, rollDie(ctx, "1d12"))
        : lookup(next.common, rollDie(ctx, "1d12"));
    const resolved = resolveAreaText(ctx, rolled, kind, rollOn);
    ctx.depth -= 1;
    return resolved;
  }
  if (/different COMMON AREA table/i.test(text) || /different UNIQUE AREA table/i.test(text)) {
    ctx.depth += 1;
    let next = originFromRoll(rollDie(ctx, "1d12"));
    for (let i = 0; i < 12 && next === current; i += 1) {
      next = originFromRoll(rollDie(ctx, "1d12"));
    }
    if (next === "lair") next = originFromRoll(rollDie(ctx, "1d12"));
    const page = next === "lair" ? "unknown" : next;
    const table = TYPE_TABLES[page];
    const rolled =
      kind === "unique"
        ? lookup(table.unique, rollDie(ctx, "1d12"))
        : lookup(table.common, rollDie(ctx, "1d12"));
    const resolved = resolveAreaText(ctx, rolled, kind, page);
    ctx.depth -= 1;
    return { area: `${originLabel(next)}: ${resolved.area}`, page: resolved.page };
  }
  return { area: expand(ctx, text, "details"), page: current };
}

function matchRollOn(text: string): OriginId | null {
  const map: Record<string, OriginId> = {
    "CAVES/CAVERNS": "caves",
    PRISON: "prison",
    MINE: "mine",
    "CRYPT/TOMB": "crypt",
    "STRONGHOLD/FORTRESS": "stronghold",
    "TEMPLE/SANCTUARY": "temple",
    "ARCHIVE/LABORATORY": "archive",
  };
  const m = /^roll on ([A-Z/]+)$/.exec(text);
  if (!m) return null;
  return map[m[1]!] ?? null;
}

function rollDiscovery(ctx: Ctx, tables: { feature: TableRow[]; find: TableRow[] }): string {
  const kind = rollDie(ctx,"1d12");
  if (kind <= 8) return `feature: ${expand(ctx, lookup(tables.feature, rollDie(ctx,"1d12")), "details")}`;
  return `find: ${expand(ctx, lookup(tables.find, rollDie(ctx,"1d12")), "details")}`;
}

function rollDressing(ctx: Ctx, rows: TableRow[]): string {
  if (!rows.length) return "";
  const text = lookup(rows, rollDie(ctx,"1d12"));
  if (text === "roll 1d10 twice") {
    const a = expand(ctx, lookup(rows, rollDie(ctx,"1d10")), "details");
    const b = expand(ctx, lookup(rows, rollDie(ctx,"1d10")), "details");
    return `${a}; ${b}`;
  }
  return expand(ctx, text, "details");
}

function rollDanger(ctx: Ctx): string {
  const kind = lookup(DANGER_KIND, rollDie(ctx,"1d12"));
  if (kind === "hazard") return `hazard: ${rollHazard(ctx)}`;
  if (kind === "leader") return `leader: ${rollLeader(ctx)}`;
  return `creature: ${rollCreature(ctx, true)}`;
}

function rollHazard(ctx: Ctx): string {
  const kind = lookup(HAZARD_KIND, rollDie(ctx,"1d12"));
  const table =
    kind === "unnatural" ? HAZARD_UNNATURAL : kind === "natural" ? HAZARD_NATURAL : HAZARD_TRAP;
  let text = lookup(table, rollDie(ctx,"1d12"));
  if (text === "roll 1d10+1 twice") {
    const a = expand(ctx, lookup(table, rollDie(ctx,"1d10+1")), "danger");
    const b = expand(ctx, lookup(table, rollDie(ctx,"1d10+1")), "danger");
    return `${kind}: ${a}; ${b}`;
  }
  return `${kind}: ${expand(ctx, text, "danger")}`;
}

function rollLeader(ctx: Ctx): string {
  const kind = lookup(LEADER_KIND, rollDie(ctx,"1d12"));
  return `${kind} ${lookup(LEADERS[kind]!, rollDie(ctx,"1d12"))}`;
}

function rollCreature(ctx: Ctx, withActivity: boolean): string {
  const kind = lookup(CREATURE_KIND, rollDie(ctx,"1d12"));
  let text = "";
  if (kind === "beast") text = rollBeast(ctx);
  else if (kind === "human") {
    ctx.unresolved.add("Roll up an NPC");
    text = "human (Roll up an NPC)";
  } else if (kind === "humanoid") {
    const group = lookup(HUMANOID_KIND, rollDie(ctx,"1d12"));
    text = `humanoid ${group}: ${expand(ctx, lookup(HUMANOIDS[group]!, rollDie(ctx,"1d12")), "creature")}`;
  } else {
    text = rollMonster(ctx, null);
  }
  if (withActivity) text += `, ${lookup(ACTIVITY, rollDie(ctx,"1d12"))}`;
  return text;
}

function rollBeast(ctx: Ctx): string {
  const habitat = lookup(BEAST_HABITAT, rollDie(ctx,"1d12"));
  return `beast ${habitat}: ${lookup(BEASTS[habitat]!, rollDie(ctx,"1d12"))}`;
}

function rollMonster(ctx: Ctx, force: "unusual" | "rare" | "legendary" | null): string {
  const kind = force ?? lookup(MONSTER_KIND, rollDie(ctx,"1d12"));
  let text = lookup(MONSTERS[kind]!, rollDie(ctx,"1d12"));
  if (text === "UNUSUAL + large") text = `${rollMonster(ctx, "unusual")} + large`;
  else if (text === "RARE + large") text = `${rollMonster(ctx, "rare")} + large`;
  else if (text === "UNUSUAL + dragon (huge)") {
    text = `${rollMonster(ctx, "unusual")} + dragon (huge)`;
  } else if (text === "RARE + dragon (huge)") {
    text = `${rollMonster(ctx, "rare")} + dragon (huge)`;
  } else {
    text = expand(ctx, text, "creature");
  }
  return `monster ${kind}: ${text}`;
}

type ExpandMode = "details" | "danger" | "creature" | "dungeon";

function expand(ctx: Ctx, text: string, mode: ExpandMode): string {
  if (ctx.depth >= MAX_DEPTH) return text;
  noteUnresolved(ctx, text);
  let out = text;

  out = out.replace(/\[BUILDER\]/g, ctx.builder ?? "[BUILDER]");
  out = out.replace(/\[OCCUPANT\]/g, ctx.occupant ?? "[OCCUPANT]");

  out = replaceToken(out, "ODDITY", () => rollOddity(ctx));
  out = out.replace(/\bELEMENT\/ASPECT\b/g, () => {
    const element = lookup(DETAILS_ELEMENT, rollDie(ctx, "1d12"));
    const aspect = lookup(DETAILS_ASPECT, rollDie(ctx, "1d12"));
    return `${element} / ${aspect}`;
  });
  out = replaceToken(out, "ASPECT", () => lookup(DETAILS_ASPECT, rollDie(ctx,"1d12")));
  out = replaceToken(out, "ABILITY", () => rollAbility(ctx));
  out = replaceToken(out, "MAGIC TYPE", () =>
    lookup(mode === "danger" ? DANGER_MAGIC : DETAILS_MAGIC, rollDie(ctx,"1d12")),
  );
  out = replaceToken(out, "ELEMENT", () =>
    lookup(mode === "danger" ? DANGER_ELEMENT : DETAILS_ELEMENT, rollDie(ctx, "1d12")),
  );
  out = replaceToken(out, "RESOURCE", () => {
    const resource = TYPE_TABLES.mine.overview.find((row) => row.label === "Resource");
    return expand(ctx, lookup(resource!.rows, rollDie(ctx,"1d12")), "details");
  });
  out = replaceToken(out, "CREATURE", () => rollCreature(ctx, false));
  out = out.replace(/\bMONSTER, UNUSUAL\b/g, () => rollMonster(ctx, "unusual"));
  out = out.replace(/\bMONSTER, RARE\b/g, () => rollMonster(ctx, "rare"));
  out = out.replace(/\bMONSTER, LEGENDARY\b/g, () => rollMonster(ctx, "legendary"));
  out = replaceToken(out, "MONSTER", () => rollMonster(ctx, null));
  out = replaceToken(out, "BEASTS", () => `${rollBeast(ctx)}; ${rollBeast(ctx)}`);
  out = replaceToken(out, "BEAST", () => rollBeast(ctx));
  out = replaceToken(out, "UNUSUAL", () => rollMonster(ctx, "unusual"));
  out = replaceToken(out, "RARE", () => rollMonster(ctx, "rare"));
  out = replaceToken(out, "LEGENDARY", () => rollMonster(ctx, "legendary"));

  out = out.replace(
    /(\d+d\d+(?:\+\d+)?)\s+(?:on\s+)?BOOTY(?:\s+table)?/gi,
    (_all, formula: string) => `${rollDie(ctx,formula)} booty`,
  );
  out = out.replace(/\bBOOTY\b/g, "booty");

  out = out.replace(/\b(\d+d\d+(?:\+\d+)?)\b/g, (formula) => {
    if (!parseFormula(formula)) return formula;
    return String(rollDie(ctx,formula));
  });

  noteUnresolved(ctx, out);
  return out;
}

function replaceToken(text: string, token: string, roll: () => string): string {
  const pattern = new RegExp(`\\b${token}\\b`, "g");
  return text.replace(pattern, () => roll());
}

function rollOddity(ctx: Ctx): string {
  let text = lookup(ODDITY, rollDie(ctx,"1d12"));
  if (text === "roll 1d10+1 twice") {
    const a = lookup(ODDITY, rollDie(ctx,"1d10+1"));
    const b = lookup(ODDITY, rollDie(ctx,"1d10+1"));
    text = `${a}; ${b}`;
  }
  return text;
}

function rollAbility(ctx: Ctx): string {
  let text = lookup(DETAILS_ABILITY, rollDie(ctx,"1d12"));
  if (text === "roll 1d10+1 twice") {
    const a = expand(ctx, lookup(DETAILS_ABILITY, rollDie(ctx,"1d10+1")), "details");
    const b = expand(ctx, lookup(DETAILS_ABILITY, rollDie(ctx,"1d10+1")), "details");
    return `${a}; ${b}`;
  }
  return expand(ctx, text, "details");
}

