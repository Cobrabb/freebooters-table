import { connectTableSocket } from "./realtime.js";
import {
  downloadTreasureMarkdown,
  formatTreasureMarkdown,
} from "./treasure-md.js";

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

const gate = document.getElementById("gate");
const judgeMobile = document.getElementById("judge-mobile");
const gateStatus = document.getElementById("gate-status");
const pinForm = document.getElementById("pin-form");
const pinInput = document.getElementById("pin");
const logoutBtn = document.getElementById("logout");
const diceLayer = document.getElementById("dice-layer");
const diceTray = document.getElementById("dice-tray");
const rollFeed = document.getElementById("roll-feed");
const treasureDamage = document.getElementById("treasure-damage");
const treasureAmount = document.getElementById("treasure-amount");
const treasureWealthy = document.getElementById("treasure-wealthy");
const treasureRollBtn = document.getElementById("treasure-roll");
const treasureMdBtn = document.getElementById("treasure-md");
const treasureError = document.getElementById("treasure-error");
const treasureResults = document.getElementById("treasure-results");
const treasureToggleButtons = [
  ...document.querySelectorAll(".mobile-treasure__toggle button"),
];

/** @type {ReturnType<typeof connectTableSocket> | null} */
let socketClient = null;
let treasureColumn = "inherent";
let treasureBusy = false;
/** @type {{ damage: string, amount: number, wealthy: boolean, column: string, lines: object[] }[]} */
let treasureBatches = [];

function isMobileUserAgent(userAgent) {
  return MOBILE_UA.test(String(userAgent || ""));
}

function dieShapeClass(sides) {
  if (POLYHEDRAL.includes(sides)) return `die-d${sides}`;
  return "die-square";
}

function showGate(message = "", kind = "") {
  socketClient?.close();
  socketClient = null;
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

function groupedParts(roll) {
  return Array.isArray(roll.parts) && roll.parts.length > 1 ? roll.parts : null;
}

function formatRollPart(part) {
  const mod = Number(part.modifier) || 0;
  return `${part.formula} [${(part.results || []).join(", ")}]${formatMod(mod)} = ${part.total}`;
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
  const parts = groupedParts(roll);
  if (parts) {
    li.innerHTML = `<details class="roll-group"><summary class="roll-carrot"><span class="carrot" aria-hidden="true"></span> <strong></strong> <span class="when"></span></summary><span class="results"></span></details>`;
    li.querySelector("strong").textContent = roll.roller;
    li.querySelector(".results").textContent = parts.map(formatRollPart).join(" · ");
  } else {
    li.innerHTML = `<strong></strong> <span class="formula"></span> <span class="results"></span> <span class="when"></span>`;
    li.querySelector("strong").textContent = roll.roller;
    li.querySelector(".formula").textContent = roll.formula;
    const mod = Number(roll.modifier) || 0;
    li.querySelector(".results").textContent =
      `[${(roll.results || []).join(", ")}]${formatMod(mod)} = ${roll.total}`;
  }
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

function syncTreasureDownload() {
  if (treasureMdBtn) treasureMdBtn.disabled = treasureBatches.length === 0;
}

function appendTreasureLines(lines) {
  if (!treasureResults) return;
  const list = document.createElement("ul");
  list.className = "mobile-treasure__batch";
  for (const line of lines) {
    const li = document.createElement("li");
    const item = document.createElement("span");
    item.className = "mobile-treasure__item";
    const spells = Array.isArray(line.spells) ? line.spells.filter(Boolean) : [];
    const spellText = spells.length ? ` (${spells.join("; ")})` : "";
    item.textContent = `${line.item ?? ""}${spellText}`;
    const value = document.createElement("span");
    value.className = "mobile-treasure__value";
    const amount = Number(line.value);
    value.textContent = `${Number.isFinite(amount) ? amount : 0} sp`;
    li.append(item, value);
    list.append(li);
  }
  treasureResults.append(list);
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
    treasureBatches.push({
      damage,
      amount,
      wealthy,
      column: treasureColumn,
      lines,
    });
    appendTreasureLines(lines);
    syncTreasureDownload();
  } catch (err) {
    setTreasureError(err instanceof Error ? err.message : "Treasure roll failed");
  } finally {
    treasureBusy = false;
    if (treasureRollBtn) treasureRollBtn.disabled = false;
  }
}

async function downloadTreasure() {
  if (!treasureBatches.length) return;
  try {
    await downloadTreasureMarkdown(formatTreasureMarkdown(treasureBatches));
  } catch (err) {
    setTreasureError(err instanceof Error ? err.message : "Download failed");
  }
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

for (const button of treasureToggleButtons) {
  button.addEventListener("click", () => setTreasureColumn(button.dataset.column));
}
treasureRollBtn?.addEventListener("click", () => {
  rollTreasure().catch((err) => {
    setTreasureError(err instanceof Error ? err.message : "Treasure roll failed");
  });
});
treasureMdBtn?.addEventListener("click", () => {
  downloadTreasure().catch((err) => {
    setTreasureError(err instanceof Error ? err.message : "Download failed");
  });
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
