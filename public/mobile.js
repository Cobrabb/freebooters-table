import { connectTableSocket } from "./realtime.js";
import {
  creatureMarkdownFilename,
  downloadTreasureMarkdown,
  dungeonMarkdownFilename,
  formatCreatureMarkdown,
  formatDungeonMarkdown,
  formatTreasureMarkdown,
} from "./treasure-md.js";
import {
  ORIGINS,
  collapsedResultSummary,
  renderCreatureDetail,
  renderDiceDetail,
  renderDungeonDetail,
  renderTreasureLines,
} from "./judge-results.js";
import { createDeathLog } from "./death-log.js";

const TREASURE_ERRORS = {
  bad_damage: "Damage roll not accepted",
  bad_amount: "Amount must be an integer",
  amount_too_large: "Amount is too large",
  bad_column: "Choose inherent or owned",
  bad_wealthy: "Wealthy must be yes or no",
  judge_required: "Judge only",
  roll_failed: "Treasure roll failed",
};

const MOBILE_UA =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;
const POLYHEDRAL = [4, 6, 8, 10, 12, 20, 100];
const JUDGE_NAME = "Judge";
const DUNGEON_ERRORS = {
  bad_origin: "Choose an origin",
  bad_unique_areas: "Unique areas must be an integer",
  judge_required: "Judge only",
  roll_failed: "Roll failed",
};

const CREATURE_ERRORS = {
  bad_category: "Choose a type",
  bad_size: "Choose a size",
  bad_wild: "Wild must be yes or no",
  bad_safety: "Safety must be from -1 to 2",
  judge_required: "Judge only",
  roll_failed: "Roll failed",
};

const CREATURE_CATEGORIES = ["roll", "monster", "beast", "humanoid", "human"];
const CREATURE_SIZES = ["roll", "tiny", "small", "medium", "large", "huge"];

const gate = document.getElementById("gate");
const judgeMobile = document.getElementById("judge-mobile");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const logoutBtn = document.getElementById("logout");
const deathLogBtn = document.getElementById("open-death-log");
const deathLog = createDeathLog();
const diceTray = document.getElementById("dice-tray");
const toolSelect = document.getElementById("judge-tool");
const toolDice = document.getElementById("tool-dice");
const toolTreasure = document.getElementById("tool-treasure");
const toolDungeon = document.getElementById("tool-dungeon");
const toolCreature = document.getElementById("tool-creature");
const creatureName = document.getElementById("creature-name");
const creatureCategory = document.getElementById("creature-category");
const creatureSize = document.getElementById("creature-size");
const creatureWild = document.getElementById("creature-wild");
const creatureGenerate = document.getElementById("creature-generate");
const creatureError = document.getElementById("creature-error");
const dungeonOrigin = document.getElementById("dungeon-origin");
const dungeonUnique = document.getElementById("dungeon-unique");
const dungeonGenerate = document.getElementById("dungeon-generate");
const dungeonError = document.getElementById("dungeon-error");
const treasureDamage = document.getElementById("treasure-damage");
const treasureAmount = document.getElementById("treasure-amount");
const treasureWealthy = document.getElementById("treasure-wealthy");
const treasureRollBtn = document.getElementById("treasure-roll");
const treasureError = document.getElementById("treasure-error");
const treasureToggleButtons = [
  ...document.querySelectorAll(".mobile-treasure__toggle button"),
];
const recentResults = document.getElementById("recent-results");
const resultOverlay = document.getElementById("result-overlay");
const resultMdBtn = document.getElementById("result-md");
const resultCloseBtn = document.getElementById("result-close");
const resultDetail = document.getElementById("result-detail");
const resultError = document.getElementById("result-error");

/** @type {ReturnType<typeof connectTableSocket> | null} */
let socketClient = null;
let dungeonBusy = false;
let treasureColumn = "inherent";
let treasureBusy = false;
let creatureBusy = false;
let resultSeq = 0;
let activeResultId = null;
/** @type {Array<{ id: string, type: "treasure" | "dungeon" | "creature" | "dice", damage?: string, amount?: number, wealthy?: boolean, column?: string, lines?: object[], origin?: string, uniqueAreas?: number, dungeon?: object, nameChoice?: string, category?: string, size?: string, wild?: boolean, creature?: object, roll?: object }>} */
let results = [];

function isMobileUserAgent(userAgent) {
  return MOBILE_UA.test(String(userAgent || ""));
}

function dieShapeClass(sides) {
  if (POLYHEDRAL.includes(sides)) return `die-d${sides}`;
  return "die-square";
}

function setDungeonError(message) {
  if (!dungeonError) return;
  dungeonError.textContent = message || "";
  dungeonError.hidden = !message;
}

function setCreatureError(message) {
  if (!creatureError) return;
  creatureError.textContent = message || "";
  creatureError.hidden = !message;
}

function fillDungeonOrigins() {
  if (!(dungeonOrigin instanceof HTMLSelectElement)) return;
  if (dungeonOrigin.options.length > 0) return;
  for (const [id, label] of ORIGINS) {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = label;
    dungeonOrigin.append(option);
  }
}

function setResultError(message) {
  if (!resultError) return;
  resultError.textContent = message || "";
  resultError.hidden = !message;
}

function closeResultOverlay() {
  activeResultId = null;
  if (resultOverlay) resultOverlay.hidden = true;
  resultDetail?.replaceChildren();
  if (resultDetail) resultDetail.scrollTop = 0;
  if (resultMdBtn) resultMdBtn.hidden = true;
  setResultError("");
}

function resetTools() {
  dungeonBusy = false;
  treasureBusy = false;
  creatureBusy = false;
  if (dungeonGenerate instanceof HTMLButtonElement) dungeonGenerate.disabled = false;
  if (treasureRollBtn) treasureRollBtn.disabled = false;
  if (creatureGenerate instanceof HTMLButtonElement) creatureGenerate.disabled = false;
  if (dungeonOrigin instanceof HTMLSelectElement) dungeonOrigin.value = "caves";
  if (dungeonUnique instanceof HTMLInputElement) dungeonUnique.value = "1";
  if (treasureDamage instanceof HTMLInputElement) treasureDamage.value = "";
  if (treasureAmount instanceof HTMLInputElement) treasureAmount.value = "1";
  if (treasureWealthy instanceof HTMLInputElement) treasureWealthy.checked = false;
  if (creatureName instanceof HTMLInputElement) creatureName.value = "";
  if (creatureCategory instanceof HTMLSelectElement) creatureCategory.value = "roll";
  if (creatureSize instanceof HTMLSelectElement) creatureSize.value = "roll";
  if (creatureWild instanceof HTMLInputElement) creatureWild.checked = false;
  setTreasureColumn("inherent");
  setDungeonError("");
  setTreasureError("");
  setCreatureError("");
  results = [];
  recentResults?.replaceChildren();
  closeResultOverlay();
  if (toolSelect instanceof HTMLSelectElement) toolSelect.value = "dice";
  setActiveTool("dice");
}

function setActiveTool(next) {
  const tool =
    next === "treasure" || next === "dungeon" || next === "creature" ? next : "dice";
  if (toolSelect instanceof HTMLSelectElement) toolSelect.value = tool;
  if (toolDice) toolDice.hidden = tool !== "dice";
  if (toolTreasure) toolTreasure.hidden = tool !== "treasure";
  if (toolDungeon) toolDungeon.hidden = tool !== "dungeon";
  if (toolCreature) toolCreature.hidden = tool !== "creature";
}

function resultById(id) {
  return results.find((item) => item.id === id) ?? null;
}

function renderResults() {
  if (!recentResults) return;
  recentResults.replaceChildren();
  for (const result of results) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mobile-result";
    button.dataset.resultId = result.id;
    const carrot = document.createElement("span");
    carrot.className = "carrot";
    carrot.setAttribute("aria-hidden", "true");
    const summary = document.createElement("span");
    summary.className = "mobile-result__summary";
    summary.textContent = collapsedResultSummary(result);
    button.append(carrot, summary);
    button.addEventListener("click", () => openResult(result.id));
    recentResults.append(button);
  }
}

function addResult(result) {
  resultSeq += 1;
  results.unshift({ id: `result-${resultSeq}`, ...result });
  renderResults();
}

function addDiceRoll(roll) {
  if (!roll) return;
  if (roll.id && results.some((item) => item.type === "dice" && item.roll?.id === roll.id)) {
    return;
  }
  addResult({ type: "dice", roll });
}

function openResult(id) {
  const result = resultById(id);
  if (!result || !resultOverlay || !resultDetail) return;
  activeResultId = result.id;
  resultDetail.replaceChildren();
  if (result.type === "dice") {
    resultDetail.append(renderDiceDetail(result.roll, "mobile-dice-parts"));
    if (resultMdBtn) resultMdBtn.hidden = true;
  } else if (result.type === "treasure") {
    resultDetail.append(
      renderTreasureLines(result.lines, {
        batch: "mobile-treasure__batch",
        item: "mobile-treasure__item",
        value: "mobile-treasure__value",
      }),
    );
    if (resultMdBtn) resultMdBtn.hidden = false;
  } else if (result.type === "creature") {
    resultDetail.append(
      renderCreatureDetail(result.creature, {
        wrap: "dungeon-results",
        overview: "dungeon-overview",
        notation: "creature-notation",
      }),
    );
    if (resultMdBtn) resultMdBtn.hidden = false;
  } else {
    resultDetail.append(
      renderDungeonDetail(result.dungeon, {
        wrap: "dungeon-results",
        overview: "dungeon-overview",
        room: "dungeon-room",
      }),
    );
    if (resultMdBtn) resultMdBtn.hidden = false;
  }
  setResultError("");
  resultOverlay.hidden = false;
  resultDetail.scrollTop = 0;
}

async function generateCreature() {
  if (creatureBusy) return;
  const name = creatureName instanceof HTMLInputElement ? creatureName.value.trim() : "";
  const category =
    creatureCategory instanceof HTMLSelectElement ? creatureCategory.value : "roll";
  const size = creatureSize instanceof HTMLSelectElement ? creatureSize.value : "roll";
  const wild = creatureWild instanceof HTMLInputElement ? creatureWild.checked : false;
  if (!CREATURE_CATEGORIES.includes(category)) {
    setCreatureError(CREATURE_ERRORS.bad_category);
    return;
  }
  if (!CREATURE_SIZES.includes(size)) {
    setCreatureError(CREATURE_ERRORS.bad_size);
    return;
  }
  setCreatureError("");
  creatureBusy = true;
  if (creatureGenerate instanceof HTMLButtonElement) creatureGenerate.disabled = true;
  try {
    const res = await fetch("/api/judge/creature", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        category,
        size,
        wild,
        safety: 0,
        displayName: JUDGE_NAME,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCreatureError(
        CREATURE_ERRORS[data.error] || `Monster generation failed (${res.status})`,
      );
      return;
    }
    setCreatureError("");
    addResult({
      type: "creature",
      nameChoice: name,
      category,
      size,
      wild,
      creature: data.creature,
    });
  } catch (err) {
    setCreatureError(err instanceof Error ? err.message : "Monster generation failed");
  } finally {
    creatureBusy = false;
    if (creatureGenerate instanceof HTMLButtonElement) creatureGenerate.disabled = false;
  }
}

async function generateDungeon() {
  if (dungeonBusy) return;
  const origin = dungeonOrigin instanceof HTMLSelectElement ? dungeonOrigin.value : "";
  const uniqueRaw =
    dungeonUnique instanceof HTMLInputElement ? dungeonUnique.value.trim() : "";
  if (!ORIGINS.some(([id]) => id === origin)) {
    setDungeonError(DUNGEON_ERRORS.bad_origin);
    return;
  }
  if (!/^\d+$/.test(uniqueRaw)) {
    setDungeonError(DUNGEON_ERRORS.bad_unique_areas);
    return;
  }
  const uniqueAreas = Number(uniqueRaw);
  setDungeonError("");
  dungeonBusy = true;
  if (dungeonGenerate instanceof HTMLButtonElement) dungeonGenerate.disabled = true;
  try {
    const res = await fetch("/api/judge/dungeon", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin,
        uniqueAreas,
        displayName: JUDGE_NAME,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setDungeonError(
        DUNGEON_ERRORS[data.error] || `Dungeon generation failed (${res.status})`,
      );
      return;
    }
    setDungeonError("");
    addResult({
      type: "dungeon",
      origin,
      uniqueAreas,
      dungeon: data.dungeon,
    });
  } catch (err) {
    setDungeonError(err instanceof Error ? err.message : "Dungeon generation failed");
  } finally {
    dungeonBusy = false;
    if (dungeonGenerate instanceof HTMLButtonElement) dungeonGenerate.disabled = false;
  }
}

function showGate(message = "", kind = "") {
  socketClient?.close();
  socketClient = null;
  resetTools();
  if (gate) gate.hidden = false;
  if (judgeMobile) judgeMobile.hidden = true;
  if (gateStatus) {
    gateStatus.textContent = message;
    gateStatus.classList.toggle("ok", kind === "ok");
    gateStatus.classList.toggle("err", kind === "err");
  }
}

function requestRoll(formula) {
  socketClient?.roll(formula);
}

function buildDiceTray() {
  if (!diceTray) return;
  diceTray.replaceChildren();
  const twoD6 = document.createElement("button");
  twoD6.type = "button";
  twoD6.className = "die-btn die-btn-wide die-btn-shape die-d6";
  twoD6.textContent = "2d6";
  twoD6.title = "Roll 2d6";
  twoD6.addEventListener("click", () => requestRoll("2d6"));
  diceTray.append(twoD6);
  for (const sides of POLYHEDRAL) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `die-btn die-btn-shape ${dieShapeClass(sides)}`;
    btn.textContent = `d${sides}`;
    btn.addEventListener("click", () => requestRoll(`1d${sides}`));
    diceTray.append(btn);
  }

  const form = document.createElement("form");
  form.className = "dice-custom";
  form.innerHTML = `
    <label class="visually-hidden" for="dice-formula">Dice formula</label>
    <input id="dice-formula" name="formula" type="text" maxlength="64"
      autocomplete="off" spellcheck="false" />
    <button type="submit" class="die-btn die-btn-wide">Roll</button>
  `;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = form.querySelector("input");
    const formula = (input?.value || "").trim();
    if (!formula) return;
    requestRoll(formula);
  });
  diceTray.append(form);
}

function setTreasureError(message) {
  if (!treasureError) return;
  treasureError.textContent = message || "";
  treasureError.hidden = !message;
}

function setTreasureColumn(next) {
  treasureColumn = next === "owned" ? "owned" : "inherent";
  for (const button of treasureToggleButtons) {
    button.setAttribute(
      "aria-pressed",
      button.dataset.column === treasureColumn ? "true" : "false",
    );
  }
}

async function rollTreasure() {
  if (treasureBusy) return;
  const damage =
    treasureDamage instanceof HTMLInputElement ? treasureDamage.value.trim() : "";
  const amountRaw =
    treasureAmount instanceof HTMLInputElement ? treasureAmount.value.trim() : "";
  if (!damage) {
    setTreasureError(TREASURE_ERRORS.bad_damage);
    return;
  }
  if (!/^-?\d+$/.test(amountRaw)) {
    setTreasureError(TREASURE_ERRORS.bad_amount);
    return;
  }
  const amount = Number(amountRaw);
  const wealthy =
    treasureWealthy instanceof HTMLInputElement ? treasureWealthy.checked : false;
  setTreasureError("");
  treasureBusy = true;
  if (treasureRollBtn) treasureRollBtn.disabled = true;
  try {
    const res = await fetch("/api/judge/treasure", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        damage,
        amount,
        wealthy,
        column: treasureColumn,
        displayName: JUDGE_NAME,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setTreasureError(
        TREASURE_ERRORS[data.error] || `Treasure roll failed (${res.status})`,
      );
      return;
    }
    const lines = Array.isArray(data.lines) ? data.lines : [];
    addResult({
      type: "treasure",
      damage,
      amount,
      wealthy,
      column: treasureColumn,
      lines,
    });
  } catch (err) {
    setTreasureError(err instanceof Error ? err.message : "Treasure roll failed");
  } finally {
    treasureBusy = false;
    if (treasureRollBtn) treasureRollBtn.disabled = false;
  }
}

async function downloadActiveResult() {
  const result = resultById(activeResultId);
  if (!result) return;
  try {
    if (result.type === "treasure") {
      await downloadTreasureMarkdown(formatTreasureMarkdown([result]));
    } else if (result.type === "dungeon") {
      await downloadTreasureMarkdown(
        formatDungeonMarkdown(result),
        dungeonMarkdownFilename(),
      );
    } else if (result.type === "creature") {
      await downloadTreasureMarkdown(
        formatCreatureMarkdown(result),
        creatureMarkdownFilename(),
      );
    } else {
      return;
    }
    setResultError("");
  } catch (err) {
    setResultError(err instanceof Error ? err.message : "Download failed");
  }
}

function startRealtime() {
  socketClient?.close();
  socketClient = connectTableSocket({
    displayName: () => JUDGE_NAME,
    onRoll(roll) {
      addDiceRoll(roll);
    },
    onDeathLog() {
      deathLog.refresh();
    },
  });
}

function showJudgeDice() {
  if (gate) gate.hidden = true;
  if (judgeMobile) judgeMobile.hidden = false;
  fillDungeonOrigins();
  buildDiceTray();
  setActiveTool(toolSelect instanceof HTMLSelectElement ? toolSelect.value : "dice");
  startRealtime();
}

async function readSession() {
  const res = await fetch("/api/ping", { credentials: "same-origin" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

async function routeSession(session) {
  if (!session) {
    showGate();
    return;
  }
  if (!session.isJudge) {
    location.replace("/index.html");
    return;
  }
  showJudgeDice();
}

for (const button of treasureToggleButtons) {
  button.addEventListener("click", () => setTreasureColumn(button.dataset.column));
}
treasureRollBtn?.addEventListener("click", () => {
  rollTreasure().catch((err) => {
    setTreasureError(err instanceof Error ? err.message : "Treasure roll failed");
  });
});
toolSelect?.addEventListener("change", () => {
  setActiveTool(toolSelect instanceof HTMLSelectElement ? toolSelect.value : "dice");
});
resultMdBtn?.addEventListener("click", () => {
  downloadActiveResult().catch((err) => {
    setResultError(err instanceof Error ? err.message : "Download failed");
  });
});
resultCloseBtn?.addEventListener("click", () => {
  closeResultOverlay();
});
resultOverlay?.addEventListener("click", (event) => {
  if (event.target === resultOverlay) closeResultOverlay();
});

async function boot() {
  if (!isMobileUserAgent(navigator.userAgent)) {
    location.replace("/");
    return;
  }
  try {
    const session = await readSession();
    await routeSession(session);
  } catch {
    showGate("Could not reach the server", "err");
  }
}

pinForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const pin = pinInput instanceof HTMLInputElement ? pinInput.value.trim() : "";

  try {
    const res = await fetch("/auth/pin", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data.error === "too_many_attempts"
          ? `Too many attempts — retry in ${data.retryAfterSec}s`
          : data.error === "invalid_pin"
            ? "Wrong PIN"
            : data.error ?? `HTTP ${res.status}`;
      showGate(msg, "err");
      return;
    }
    if (pinInput instanceof HTMLInputElement) pinInput.value = "";
    await routeSession(data);
  } catch {
    showGate("PIN request failed", "err");
  }
});

dungeonGenerate?.addEventListener("click", () => {
  generateDungeon().catch((err) => {
    setDungeonError(err instanceof Error ? err.message : "Dungeon generation failed");
  });
});

creatureGenerate?.addEventListener("click", () => {
  generateCreature().catch((err) => {
    setCreatureError(err instanceof Error ? err.message : "Monster generation failed");
  });
});

deathLogBtn?.addEventListener("click", () => deathLog.open());

logoutBtn?.addEventListener("click", async () => {
  deathLog.close();
  socketClient?.close();
  socketClient = null;
  try {
    await fetch("/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    // Still return to the gate if the network blips.
  }
  showGate();
});

boot();
