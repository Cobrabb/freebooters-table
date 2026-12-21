/**
 * Shared treasure / dungeon result summaries and detail markup.
 */

import { treasureLineText } from "./treasure-md.js";

export const ORIGINS = [
  ["caves", "caves/caverns"],
  ["ruined", "ruined settlement"],
  ["prison", "prison"],
  ["mine", "mine"],
  ["crypt", "crypt/tomb"],
  ["lair", "lair/den/hideout"],
  ["stronghold", "stronghold/fortress"],
  ["temple", "temple/sanctuary"],
  ["archive", "archive/laboratory"],
  ["unknown", "origin unknown"],
];

export function originLabel(origin) {
  const found = ORIGINS.find(([id]) => id === origin);
  return found ? found[1] : String(origin || "");
}

function uniqueAreasText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${value ?? ""} unique areas`;
  return n === 1 ? "1 unique area" : `${n} unique areas`;
}

export function treasureFormSummary(batch) {
  const bits = [];
  const damage = String(batch?.damage ?? "").trim();
  const amount = Number(batch?.amount);
  if (damage) bits.push(damage);
  if (Number.isFinite(amount)) bits.push(`amount ${amount}`);
  bits.push(batch?.column === "owned" ? "owned" : "inherent");
  if (batch?.wealthy) bits.push("wealthy");
  return bits.join(", ");
}

export function treasureResultSummary(batch) {
  const lines = Array.isArray(batch?.lines) ? batch.lines : [];
  if (!lines.length) return "none";
  const first = treasureLineText(lines[0]);
  if (lines.length === 1) return first;
  return `${first} · ${lines.length} items`;
}

export function treasureCollapsedSummary(batch) {
  return `Treasure Generator · ${treasureFormSummary(batch)} · ${treasureResultSummary(batch)}`;
}

export function dungeonFormSummary(result) {
  const origin =
    result?.dungeon?.originLabel ||
    originLabel(result?.origin) ||
    String(result?.origin || "");
  const unique = result?.dungeon?.uniqueAreas ?? result?.uniqueAreas;
  return `${origin}, ${uniqueAreasText(unique)}`;
}

export function dungeonResultSummary(dungeon) {
  return String(dungeon?.name || "").trim() || "dungeon";
}

export function dungeonCollapsedSummary(result) {
  return `Dungeon Generator · ${dungeonFormSummary(result)} · ${dungeonResultSummary(result?.dungeon)}`;
}

export function creatureFormSummary(result) {
  const bits = [];
  const name = String(result?.nameChoice || "").trim();
  if (name) bits.push(name);
  bits.push(result?.category && result.category !== "roll" ? result.category : "rolled type");
  bits.push(result?.size && result.size !== "roll" ? result.size : "rolled size");
  if (result?.wild) bits.push("wild");
  return bits.join(", ");
}

export function creatureResultSummary(creature) {
  return String(creature?.name || "").trim() || "monster";
}

export function creatureCollapsedSummary(result) {
  return `Monster Generator · ${creatureFormSummary(result)} · ${creatureResultSummary(result?.creature)}`;
}

function formatMod(modifier) {
  if (!modifier) return "";
  return modifier > 0 ? ` + ${modifier}` : ` − ${Math.abs(modifier)}`;
}

export function groupedRollParts(roll) {
  return Array.isArray(roll?.parts) && roll.parts.length > 1 ? roll.parts : null;
}

export function formatRollPart(part) {
  const mod = Number(part?.modifier) || 0;
  return `${part?.formula ?? ""} [${(part?.results || []).join(", ")}]${formatMod(mod)} = ${part?.total ?? ""}`;
}

export function diceResultSummary(roll) {
  const source = roll?.roll && roll.type === "dice" ? roll.roll : roll;
  const roller = String(source?.roller || "Judge");
  const formula = String(source?.formula || "");
  const results = Array.isArray(source?.results) ? source.results.join(", ") : "";
  const mod = Number(source?.modifier) || 0;
  return `${roller} · ${formula} [${results}]${formatMod(mod)} = ${source?.total ?? ""}`;
}

export function diceCollapsedSummary(roll) {
  const source = roll?.roll && roll.type === "dice" ? roll.roll : roll;
  const parts = groupedRollParts(source);
  if (!parts) return `Dice Roller · ${diceResultSummary(source)}`;
  const roller = String(source?.roller || "Judge");
  return `Dice Roller · ${roller} · ${parts.length} rolls`;
}

export function collapsedResultSummary(result) {
  if (result?.type === "dice") return diceCollapsedSummary(result);
  if (result?.type === "dungeon") return dungeonCollapsedSummary(result);
  if (result?.type === "creature") return creatureCollapsedSummary(result);
  return treasureCollapsedSummary(result);
}

export function renderDiceParts(roll, className = "tables-pane__dice-parts") {
  const source = roll?.roll && roll.type === "dice" ? roll.roll : roll;
  const parts = groupedRollParts(source);
  const list = document.createElement("ul");
  list.className = className;
  for (const part of parts || []) {
    const li = document.createElement("li");
    li.textContent = formatRollPart(part);
    list.append(li);
  }
  return list;
}

/** Grouped rolls list each part. A single roll shows roller, formula, faces, and total. */
export function renderDiceDetail(roll, className = "tables-pane__dice-parts") {
  const source = roll?.roll && roll.type === "dice" ? roll.roll : roll;
  if (groupedRollParts(source)) return renderDiceParts(source, className);
  const list = document.createElement("ul");
  list.className = className;
  const li = document.createElement("li");
  li.textContent = diceResultSummary(source);
  list.append(li);
  return list;
}

export function addFact(list, label, value) {
  if (value == null || value === "") return;
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = String(value);
  list.append(dt, dd);
}

export function renderTreasureLines(lines, classNames = {}) {
  const list = document.createElement("ul");
  list.className = classNames.batch || "tables-pane__batch";
  for (const line of Array.isArray(lines) ? lines : []) {
    const li = document.createElement("li");
    const item = document.createElement("span");
    item.className = classNames.item || "tables-pane__item";
    const spells = Array.isArray(line.spells) ? line.spells.filter(Boolean) : [];
    const spellText = spells.length ? ` (${spells.join("; ")})` : "";
    item.textContent = `${line.item ?? ""}${spellText}`;
    const value = document.createElement("span");
    value.className = classNames.value || "tables-pane__value";
    const amount = Number(line.value);
    value.textContent = `${Number.isFinite(amount) ? amount : 0} sp`;
    li.append(item, value);
    list.append(li);
  }
  return list;
}

export function renderDungeonDetail(dungeon, classNames = {}) {
  const wrap = document.createElement("div");
  wrap.className = classNames.wrap || "tables-pane__dungeon-detail";
  if (!dungeon) return wrap;

  const overview = document.createElement("dl");
  overview.className = classNames.overview || "tables-pane__overview";
  addFact(overview, "Name", dungeon.name);
  addFact(overview, "Origin", dungeon.originLabel);
  addFact(overview, "Unique areas", dungeon.uniqueAreas);
  addFact(overview, "Situation", dungeon.situation);
  addFact(overview, "Entrance", dungeon.entrance);
  addFact(overview, "Cause of ruin", dungeon.causeOfRuin);
  addFact(
    overview,
    "Themes",
    Array.isArray(dungeon.themes) ? dungeon.themes.join("; ") : "",
  );
  for (const row of Array.isArray(dungeon.overview) ? dungeon.overview : []) {
    addFact(overview, row.label, row.value);
  }
  wrap.append(overview);

  const rooms = Array.isArray(dungeon.rooms) ? dungeon.rooms : [];
  for (const room of rooms) {
    const card = document.createElement("article");
    card.className = classNames.room || "tables-pane__room";
    const title = document.createElement("h3");
    title.textContent = `${room.index}. ${room.kind} — ${room.area ?? ""}`;
    card.append(title);

    const facts = document.createElement("dl");
    facts.className = classNames.overview || "tables-pane__overview";
    addFact(facts, "Exits", Array.isArray(room.exits) ? room.exits.length : 0);
    if (Array.isArray(room.dangers) && room.dangers.length) {
      addFact(facts, "Dangers", room.dangers.join("; "));
    }
    if (Array.isArray(room.discoveries) && room.discoveries.length) {
      addFact(facts, "Discoveries", room.discoveries.join("; "));
    }
    addFact(facts, "Dressing", room.dressing);
    if (Array.isArray(room.exits) && room.exits.length) {
      addFact(
        facts,
        "Exit connections",
        room.exits.map((exit, i) => `${i + 1}. ${exit.connection ?? ""}`).join("; "),
      );
    }
    card.append(facts);
    wrap.append(card);
  }
  return wrap;
}

export function renderCreatureDetail(creature, classNames = {}) {
  const wrap = document.createElement("div");
  wrap.className = classNames.wrap || "tables-pane__dungeon-detail";
  if (!creature) return wrap;

  const notation = document.createElement("p");
  notation.className = classNames.notation || "tables-pane__notation";
  notation.textContent = String(creature.notation || "");
  wrap.append(notation);

  const overview = document.createElement("dl");
  overview.className = classNames.overview || "tables-pane__overview";
  addFact(overview, "Name", creature.name);
  addFact(overview, "Type", creature.kind);
  addFact(overview, "HP", creature.hp);
  addFact(overview, "Armor", creature.armor);
  addFact(overview, "Damage", creature.damage);
  addFact(overview, "Appearing", creature.appearing);
  addFact(overview, "Booty", creature.booty);
  addFact(overview, "Wants", creature.wants);
  addFact(
    overview,
    "Moves",
    Array.isArray(creature.moves) ? creature.moves.join("; ") : "",
  );
  wrap.append(overview);
  return wrap;
}
