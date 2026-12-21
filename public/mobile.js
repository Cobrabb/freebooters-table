import { connectTableSocket } from "./realtime.js";

const MOBILE_UA =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i;
const POLYHEDRAL = [4, 6, 8, 10, 12, 20, 100];
const JUDGE_NAME = "Judge";
const ORIGINS = [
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
const DUNGEON_ERRORS = {
  bad_origin: "Choose an origin",
  bad_unique_areas: "Unique areas must be an integer",
  judge_required: "Judge only",
  roll_failed: "Roll failed",
};

const gate = document.getElementById("gate");
const judgeMobile = document.getElementById("judge-mobile");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const logoutBtn = document.getElementById("logout");
const diceLayer = document.getElementById("dice-layer");
const diceTray = document.getElementById("dice-tray");
const rollFeed = document.getElementById("roll-feed");
const dungeonOrigin = document.getElementById("dungeon-origin");
const dungeonUnique = document.getElementById("dungeon-unique");
const dungeonGenerate = document.getElementById("dungeon-generate");
const dungeonError = document.getElementById("dungeon-error");
const dungeonResults = document.getElementById("dungeon-results");

/** @type {ReturnType<typeof connectTableSocket> | null} */
let socketClient = null;
let dungeonBusy = false;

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

function resetDungeonTool() {
  dungeonBusy = false;
  if (dungeonGenerate instanceof HTMLButtonElement) dungeonGenerate.disabled = false;
  if (dungeonOrigin instanceof HTMLSelectElement) dungeonOrigin.value = "caves";
  if (dungeonUnique instanceof HTMLInputElement) dungeonUnique.value = "1";
  setDungeonError("");
  dungeonResults?.replaceChildren();
}

function addDungeonFact(list, label, value) {
  if (value == null || value === "") return;
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = String(value);
  list.append(dt, dd);
}

function renderDungeon(dungeon) {
  dungeonResults?.replaceChildren();
  if (!dungeonResults || !dungeon) return;

  const overview = document.createElement("dl");
  overview.className = "dungeon-overview";
  addDungeonFact(overview, "Name", dungeon.name);
  addDungeonFact(overview, "Origin", dungeon.originLabel);
  addDungeonFact(overview, "Unique areas", dungeon.uniqueAreas);
  addDungeonFact(overview, "Situation", dungeon.situation);
  addDungeonFact(overview, "Entrance", dungeon.entrance);
  addDungeonFact(overview, "Cause of ruin", dungeon.causeOfRuin);
  addDungeonFact(
    overview,
    "Themes",
    Array.isArray(dungeon.themes) ? dungeon.themes.join("; ") : "",
  );
  for (const row of Array.isArray(dungeon.overview) ? dungeon.overview : []) {
    addDungeonFact(overview, row.label, row.value);
  }
  dungeonResults.append(overview);

  const rooms = Array.isArray(dungeon.rooms) ? dungeon.rooms : [];
  for (const room of rooms) {
    const card = document.createElement("article");
    card.className = "dungeon-room";
    const title = document.createElement("h3");
    title.textContent = `${room.index}. ${room.kind} — ${room.area ?? ""}`;
    card.append(title);

    const facts = document.createElement("dl");
    facts.className = "dungeon-overview";
    addDungeonFact(facts, "Exits", Array.isArray(room.exits) ? room.exits.length : 0);
    if (Array.isArray(room.dangers) && room.dangers.length) {
      addDungeonFact(facts, "Dangers", room.dangers.join("; "));
    }
    if (Array.isArray(room.discoveries) && room.discoveries.length) {
      addDungeonFact(facts, "Discoveries", room.discoveries.join("; "));
    }
    addDungeonFact(facts, "Dressing", room.dressing);
    if (Array.isArray(room.exits) && room.exits.length) {
      addDungeonFact(
        facts,
        "Exit connections",
        room.exits.map((exit, i) => `${i + 1}. ${exit.connection ?? ""}`).join("; "),
      );
    }
    card.append(facts);
    dungeonResults.append(card);
  }
  overview.scrollIntoView({ block: "nearest" });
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
    renderDungeon(data.dungeon);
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
  resetDungeonTool();
  if (gate) gate.hidden = false;
  if (judgeMobile) judgeMobile.hidden = true;
  if (gateStatus) {
    gateStatus.textContent = message;
    gateStatus.classList.toggle("ok", kind === "ok");
    gateStatus.classList.toggle("err", kind === "err");
  }
}

function facesForRoll(roll) {
  if (Array.isArray(roll.faces) && roll.faces.length > 0) {
    return roll.faces;
  }
  const sidesGuess = Number(
    String(roll.formula || "").match(/d(\d+)/i)?.[1] || 6,
  );
  return (roll.results || []).map((value) => ({
    sides: sidesGuess,
    value,
  }));
}

function formatMod(modifier) {
  if (!modifier) return "";
  return modifier > 0 ? ` + ${modifier}` : ` − ${Math.abs(modifier)}`;
}

function landDice(roll) {
  if (!diceLayer) return;
  const cluster = document.createElement("div");
  cluster.className = "dice-cluster";
  cluster.style.left = `${10 + Math.random() * 45}%`;
  cluster.style.top = `${16 + Math.random() * 40}%`;

  const label = document.createElement("div");
  label.className = "dice-cluster-label";
  label.textContent = `${roll.roller} · ${roll.formula}`;
  cluster.append(label);

  for (const face of facesForRoll(roll)) {
    const die = document.createElement("span");
    die.className = `die ${dieShapeClass(face.sides)}`;
    die.dataset.sides = String(face.sides);
    die.textContent = String(face.value);
    cluster.append(die);
  }

  const total = document.createElement("div");
  total.className = "dice-total";
  const mod = Number(roll.modifier) || 0;
  total.textContent = `${formatMod(mod)} = ${roll.total}`.trim();
  cluster.append(total);

  diceLayer.append(cluster);
  window.setTimeout(() => {
    cluster.classList.add("fade");
    window.setTimeout(() => cluster.remove(), 700);
  }, 8000);
}

function prependFeed(roll) {
  if (!rollFeed) return;
  const li = document.createElement("li");
  const when = new Date(roll.timestamp || Date.now()).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  li.innerHTML = `<strong></strong> <span class="formula"></span> <span class="results"></span> <span class="when"></span>`;
  li.querySelector("strong").textContent = roll.roller;
  li.querySelector(".formula").textContent = roll.formula;
  const mod = Number(roll.modifier) || 0;
  li.querySelector(".results").textContent =
    `[${(roll.results || []).join(", ")}]${formatMod(mod)} = ${roll.total}`;
  li.querySelector(".when").textContent = when;
  rollFeed.prepend(li);
  while (rollFeed.children.length > 20) {
    rollFeed.lastElementChild?.remove();
  }
}

function handleRoll(roll, { historic = false } = {}) {
  prependFeed(roll);
  if (!historic) landDice(roll);
}

function requestRoll(formula) {
  socketClient?.roll(formula);
}

function buildDiceTray() {
  if (!diceTray) return;
  diceTray.replaceChildren();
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

function startRealtime() {
  socketClient?.close();
  socketClient = connectTableSocket({
    displayName: () => JUDGE_NAME,
    onRoll(roll, meta) {
      handleRoll(roll, meta);
    },
  });
}

function showJudgeDice() {
  if (gate) gate.hidden = true;
  if (judgeMobile) judgeMobile.hidden = false;
  fillDungeonOrigins();
  buildDiceTray();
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

logoutBtn?.addEventListener("click", async () => {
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
