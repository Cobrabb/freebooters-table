/**
 * Judge submenu for rolling on book tables. Results stay in this pane.
 */

import {
  downloadTreasureMarkdown,
  formatTreasureMarkdown,
} from "./treasure-md.js";

const ERRORS = {
  bad_damage: "Damage roll not accepted",
  bad_amount: "Amount must be an integer",
  amount_too_large: "Amount is too large",
  bad_column: "Choose inherent or owned",
  bad_wealthy: "Wealthy must be yes or no",
  bad_origin: "Choose an origin",
  bad_unique_areas: "Unique areas must be an integer",
  judge_required: "Judge only",
  roll_failed: "Roll failed",
};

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

export function createTablesPane({ root, getDisplayName, getIsJudge, onStatus }) {
  let column = "inherent";
  let tool = "treasure";
  let busy = false;
  /** @type {{ damage: string, amount: number, wealthy: boolean, column: string, lines: object[] }[]} */
  let batches = [];

  const pane = document.createElement("aside");
  pane.className = "tables-pane";
  pane.hidden = true;
  pane.setAttribute("aria-label", "Roll Against Table");
  pane.innerHTML = `
    <div class="tables-pane__shell" role="region" aria-labelledby="tables-title">
      <header class="tables-pane__header">
        <h2 id="tables-title">Roll Against Table</h2>
        <button type="button" class="ghost-btn tables-pane__close">Close</button>
      </header>
      <div class="tables-pane__toggle tables-pane__tools" role="group" aria-label="Table tool">
        <button type="button" data-tool="treasure" aria-pressed="true">Treasure</button>
        <button type="button" data-tool="dungeon" aria-pressed="false">Dungeon</button>
      </div>
      <div class="tables-pane__tool tables-pane__treasure">
        <div class="tables-pane__controls">
          <label class="tables-pane__field">
            Damage Roll
            <input type="text" class="tables-pane__damage" maxlength="64" autocomplete="off" spellcheck="false" />
          </label>
          <label class="tables-pane__field">
            Amount
            <input type="number" class="tables-pane__amount" step="1" value="1" />
          </label>
          <label class="tables-pane__field tables-pane__check">
            <input type="checkbox" class="tables-pane__wealthy" />
            creature is wealthy
          </label>
          <div class="tables-pane__toggle" role="group" aria-label="Inherent or owned">
            <button type="button" data-column="inherent" aria-pressed="true">Inherent</button>
            <button type="button" data-column="owned" aria-pressed="false">Owned</button>
          </div>
        </div>
        <div class="tables-pane__actions">
          <button type="button" class="die-btn die-btn-wide tables-pane__roll">Roll treasure</button>
          <button type="button" class="ghost-btn tables-pane__md" disabled>Download to md</button>
        </div>
        <p class="tables-pane__error" hidden role="alert"></p>
        <div class="tables-pane__results" aria-live="polite"></div>
      </div>
      <div class="tables-pane__tool tables-pane__dungeon" hidden>
        <div class="tables-pane__controls">
          <label class="tables-pane__field">
            Origin
            <select class="tables-pane__origin">
              ${ORIGINS.map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}
            </select>
          </label>
          <label class="tables-pane__field">
            Unique areas
            <input type="number" class="tables-pane__unique" step="1" min="1" max="24" value="1" />
          </label>
        </div>
        <button type="button" class="die-btn die-btn-wide tables-pane__generate">Generate dungeon</button>
        <p class="tables-pane__dungeon-error" hidden role="alert"></p>
        <div class="tables-pane__dungeon-results" aria-live="polite"></div>
      </div>
    </div>
  `;
  root.append(pane);

  const damageInput = pane.querySelector(".tables-pane__damage");
  const amountInput = pane.querySelector(".tables-pane__amount");
  const wealthyInput = pane.querySelector(".tables-pane__wealthy");
  const rollBtn = pane.querySelector(".tables-pane__roll");
  const mdBtn = pane.querySelector(".tables-pane__md");
  const errorEl = pane.querySelector(".tables-pane__error");
  const resultsEl = pane.querySelector(".tables-pane__results");
  const toggleButtons = [...pane.querySelectorAll(".tables-pane__toggle[aria-label='Inherent or owned'] button")];
  const toolButtons = [...pane.querySelectorAll(".tables-pane__tools button")];
  const treasureTool = pane.querySelector(".tables-pane__treasure");
  const dungeonTool = pane.querySelector(".tables-pane__dungeon");
  const originInput = pane.querySelector(".tables-pane__origin");
  const uniqueInput = pane.querySelector(".tables-pane__unique");
  const generateBtn = pane.querySelector(".tables-pane__generate");
  const dungeonErrorEl = pane.querySelector(".tables-pane__dungeon-error");
  const dungeonResultsEl = pane.querySelector(".tables-pane__dungeon-results");

  function setOpen(open) {
    pane.hidden = !open;
    root.classList.toggle("tables-pane-open", open);
  }

  function setError(el, message) {
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
  }

  function setColumn(next) {
    column = next === "owned" ? "owned" : "inherent";
    for (const button of toggleButtons) {
      button.setAttribute("aria-pressed", button.dataset.column === column ? "true" : "false");
    }
  }

  function setTool(next) {
    tool = next === "dungeon" ? "dungeon" : "treasure";
    for (const button of toolButtons) {
      button.setAttribute("aria-pressed", button.dataset.tool === tool ? "true" : "false");
    }
    if (treasureTool) treasureTool.hidden = tool !== "treasure";
    if (dungeonTool) dungeonTool.hidden = tool !== "dungeon";
  }

  function syncDownload() {
    if (mdBtn) mdBtn.disabled = batches.length === 0;
  }

  function clearResults() {
    batches = [];
    resultsEl?.replaceChildren();
    dungeonResultsEl?.replaceChildren();
    setError(errorEl, "");
    setError(dungeonErrorEl, "");
    syncDownload();
  }

  function clearAndClose() {
    busy = false;
    if (rollBtn) rollBtn.disabled = false;
    if (generateBtn) generateBtn.disabled = false;
    if (damageInput) damageInput.value = "";
    if (amountInput) amountInput.value = "1";
    if (wealthyInput) wealthyInput.checked = false;
    if (originInput) originInput.value = "caves";
    if (uniqueInput) uniqueInput.value = "1";
    setColumn("inherent");
    setTool("treasure");
    clearResults();
    setOpen(false);
  }

  function open() {
    if (!getIsJudge?.()) return;
    setOpen(true);
  }

  function isOpen() {
    return !pane.hidden;
  }

  function appendLines(lines) {
    const list = document.createElement("ul");
    list.className = "tables-pane__batch";
    for (const line of lines) {
      const li = document.createElement("li");
      const item = document.createElement("span");
      item.className = "tables-pane__item";
      const spells = Array.isArray(line.spells) ? line.spells.filter(Boolean) : [];
      const spellText = spells.length ? ` (${spells.join("; ")})` : "";
      item.textContent = `${line.item ?? ""}${spellText}`;
      const value = document.createElement("span");
      value.className = "tables-pane__value";
      const amount = Number(line.value);
      value.textContent = `${Number.isFinite(amount) ? amount : 0} sp`;
      li.append(item, value);
      list.append(li);
    }
    resultsEl?.append(list);
    list.scrollIntoView({ block: "nearest" });
  }

  function addFact(list, label, value) {
    if (value == null || value === "") return;
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    dd.textContent = String(value);
    list.append(dt, dd);
  }

  function renderDungeon(dungeon) {
    dungeonResultsEl?.replaceChildren();
    if (!dungeonResultsEl || !dungeon) return;

    const overview = document.createElement("dl");
    overview.className = "tables-pane__overview";
    addFact(overview, "Name", dungeon.name);
    addFact(overview, "Origin", dungeon.originLabel);
    addFact(overview, "Unique areas", dungeon.uniqueAreas);
    addFact(overview, "Situation", dungeon.situation);
    addFact(overview, "Entrance", dungeon.entrance);
    addFact(overview, "Cause of ruin", dungeon.causeOfRuin);
    addFact(overview, "Themes", Array.isArray(dungeon.themes) ? dungeon.themes.join("; ") : "");
    for (const row of Array.isArray(dungeon.overview) ? dungeon.overview : []) {
      addFact(overview, row.label, row.value);
    }
    dungeonResultsEl.append(overview);

    const rooms = Array.isArray(dungeon.rooms) ? dungeon.rooms : [];
    for (const room of rooms) {
      const card = document.createElement("article");
      card.className = "tables-pane__room";
      const title = document.createElement("h3");
      title.textContent = `${room.index}. ${room.kind} — ${room.area ?? ""}`;
      card.append(title);

      const facts = document.createElement("dl");
      facts.className = "tables-pane__overview";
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
      dungeonResultsEl.append(card);
    }
    overview.scrollIntoView({ block: "nearest" });
  }

  async function rollTreasure() {
    if (busy || !getIsJudge?.()) return;
    const damage = damageInput?.value.trim() ?? "";
    const amountRaw = (amountInput?.value ?? "").trim();
    if (!damage) {
      setError(errorEl, ERRORS.bad_damage);
      onStatus?.(ERRORS.bad_damage, "err");
      return;
    }
    if (!/^-?\d+$/.test(amountRaw)) {
      setError(errorEl, ERRORS.bad_amount);
      onStatus?.(ERRORS.bad_amount, "err");
      return;
    }
    const amount = Number(amountRaw);
    const wealthy = !!wealthyInput?.checked;
    setError(errorEl, "");
    busy = true;
    if (rollBtn) rollBtn.disabled = true;
    try {
      const res = await fetch("/api/judge/treasure", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          damage,
          amount,
          wealthy,
          column,
          displayName: getDisplayName?.() || "Judge",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = ERRORS[data.error] || `Treasure roll failed (${res.status})`;
        setError(errorEl, message);
        onStatus?.(message, "err");
        return;
      }
      setError(errorEl, "");
      onStatus?.("", "");
      const lines = Array.isArray(data.lines) ? data.lines : [];
      batches.push({ damage, amount, wealthy, column, lines });
      appendLines(lines);
      syncDownload();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Treasure roll failed";
      setError(errorEl, message);
      onStatus?.(message, "err");
    } finally {
      busy = false;
      if (rollBtn) rollBtn.disabled = false;
    }
  }

  async function downloadMarkdown() {
    if (!batches.length) return;
    try {
      await downloadTreasureMarkdown(formatTreasureMarkdown(batches));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Download failed";
      setError(errorEl, message);
      onStatus?.(message, "err");
    }
  }

  async function generateDungeon() {
    if (busy || !getIsJudge?.()) return;
    const origin = originInput?.value ?? "";
    const uniqueRaw = (uniqueInput?.value ?? "").trim();
    if (!ORIGINS.some(([id]) => id === origin)) {
      setError(dungeonErrorEl, ERRORS.bad_origin);
      onStatus?.(ERRORS.bad_origin, "err");
      return;
    }
    if (!/^\d+$/.test(uniqueRaw)) {
      setError(dungeonErrorEl, ERRORS.bad_unique_areas);
      onStatus?.(ERRORS.bad_unique_areas, "err");
      return;
    }
    const uniqueAreas = Number(uniqueRaw);
    setError(dungeonErrorEl, "");
    busy = true;
    if (generateBtn) generateBtn.disabled = true;
    try {
      const res = await fetch("/api/judge/dungeon", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          uniqueAreas,
          displayName: getDisplayName?.() || "Judge",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = ERRORS[data.error] || `Dungeon generation failed (${res.status})`;
        setError(dungeonErrorEl, message);
        onStatus?.(message, "err");
        return;
      }
      setError(dungeonErrorEl, "");
      onStatus?.("", "");
      renderDungeon(data.dungeon);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Dungeon generation failed";
      setError(dungeonErrorEl, message);
      onStatus?.(message, "err");
    } finally {
      busy = false;
      if (generateBtn) generateBtn.disabled = false;
    }
  }

  pane.querySelector(".tables-pane__close")?.addEventListener("click", () => {
    clearAndClose();
  });
  for (const button of toggleButtons) {
    button.addEventListener("click", () => setColumn(button.dataset.column));
  }
  for (const button of toolButtons) {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  }
  rollBtn?.addEventListener("click", () => {
    rollTreasure().catch((err) => {
      const message = err instanceof Error ? err.message : "Treasure roll failed";
      setError(errorEl, message);
      onStatus?.(message, "err");
    });
  });
  mdBtn?.addEventListener("click", () => {
    downloadMarkdown().catch((err) => {
      const message = err instanceof Error ? err.message : "Download failed";
      setError(errorEl, message);
      onStatus?.(message, "err");
    });
  });
  generateBtn?.addEventListener("click", () => {
    generateDungeon().catch((err) => {
      const message = err instanceof Error ? err.message : "Dungeon generation failed";
      setError(dungeonErrorEl, message);
      onStatus?.(message, "err");
    });
  });

  return { open, isOpen, clearAndClose };
}
