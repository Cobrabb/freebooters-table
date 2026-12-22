/**
 * Judge tools pane: treasure, dungeon, and monster generators, with combined results.
 */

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
  groupedRollParts,
  renderCreatureDetail,
  renderDiceParts,
  renderDungeonDetail,
  renderTreasureLines,
} from "./judge-results.js";

const ERRORS = {
  bad_damage: "Damage roll not accepted",
  bad_amount: "Amount must be an integer",
  amount_too_large: "Amount is too large",
  bad_column: "Choose inherent or owned",
  bad_wealthy: "Wealthy must be yes or no",
  bad_origin: "Choose an origin",
  bad_unique_areas: "Unique areas must be an integer",
  bad_category: "Choose a type",
  bad_size: "Choose a size",
  bad_wild: "Wild must be yes or no",
  bad_safety: "Safety must be from -1 to 2",
  judge_required: "Judge only",
  roll_failed: "Roll failed",
};

const CREATURE_CATEGORIES = [
  ["roll", "Roll type"],
  ["monster", "monster"],
  ["beast", "beast"],
  ["humanoid", "humanoid"],
  ["human", "human"],
];
const CREATURE_SIZES = [
  ["roll", "Roll size"],
  ["tiny", "tiny"],
  ["small", "small"],
  ["medium", "medium"],
  ["large", "large"],
  ["huge", "huge"],
];

export function createTablesPane({ root, getDisplayName, getIsJudge, onStatus }) {
  let column = "inherent";
  let busy = false;
  let resultSeq = 0;
  let offerPlayerId = "";
  let offerMenuOpen = false;
  /** @type {Array<{ id: string, type: "treasure" | "dungeon" | "creature" | "dice", damage?: string, amount?: number, wealthy?: boolean, column?: string, lines?: object[], origin?: string, uniqueAreas?: number, dungeon?: object, nameChoice?: string, category?: string, size?: string, wild?: boolean, creature?: object, roll?: object }>} */
  let results = [];

  const pane = document.createElement("aside");
  pane.className = "tables-pane";
  pane.hidden = true;
  pane.setAttribute("aria-label", "Judge Tools");
  pane.innerHTML = `
    <div class="tables-pane__shell" role="region" aria-labelledby="tables-title">
      <header class="tables-pane__header">
        <h2 id="tables-title">Judge Tools</h2>
        <button type="button" class="ghost-btn tables-pane__close">Close</button>
      </header>
      <div class="tables-pane__tools">
        <details class="tables-pane__carrot" open>
          <summary class="tables-pane__carrot-summary">
            <span class="carrot" aria-hidden="true"></span>
            <span>Treasure Generator</span>
          </summary>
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
            <button type="button" class="die-btn die-btn-wide tables-pane__roll">Roll treasure</button>
            <p class="tables-pane__error" hidden role="alert"></p>
          </div>
        </details>
        <details class="tables-pane__carrot" open>
          <summary class="tables-pane__carrot-summary">
            <span class="carrot" aria-hidden="true"></span>
            <span>Dungeon Generator</span>
          </summary>
          <div class="tables-pane__tool tables-pane__dungeon">
            <div class="tables-pane__controls">
              <label class="tables-pane__field tables-pane__field-grow">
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
          </div>
        </details>
        <details class="tables-pane__carrot" open>
          <summary class="tables-pane__carrot-summary">
            <span class="carrot" aria-hidden="true"></span>
            <span>Monster Generator</span>
          </summary>
          <div class="tables-pane__tool tables-pane__creature">
            <div class="tables-pane__controls">
              <label class="tables-pane__field">
                Name
                <input type="text" class="tables-pane__creature-name" maxlength="48" autocomplete="off" spellcheck="false" />
              </label>
              <label class="tables-pane__field">
                Type
                <select class="tables-pane__creature-category">
                  ${CREATURE_CATEGORIES.map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}
                </select>
              </label>
              <label class="tables-pane__field">
                Size
                <select class="tables-pane__creature-size">
                  ${CREATURE_SIZES.map(([id, label]) => `<option value="${id}">${label}</option>`).join("")}
                </select>
              </label>
              <label class="tables-pane__field tables-pane__check">
                <input type="checkbox" class="tables-pane__creature-wild" />
                wild encounter
              </label>
            </div>
            <button type="button" class="die-btn die-btn-wide tables-pane__creature-generate">Generate monster</button>
            <p class="tables-pane__creature-error" hidden role="alert"></p>
          </div>
        </details>
        <details class="tables-pane__carrot" open>
          <summary class="tables-pane__carrot-summary">
            <span class="carrot" aria-hidden="true"></span>
            <span>Offer sheets</span>
          </summary>
          <div class="tables-pane__tool tables-pane__offer">
            <button type="button" class="die-btn die-btn-wide tables-pane__offer-send">Offer</button>
            <div class="tables-pane__offer-pick">
              <span class="tables-pane__offer-pick-label">Player</span>
              <button type="button" class="ghost-btn tables-pane__offer-player" aria-haspopup="listbox" aria-expanded="false"></button>
              <div class="tables-pane__offer-player-menu" hidden role="listbox"></div>
            </div>
            <p class="tables-pane__offer-error" hidden role="alert"></p>
          </div>
        </details>
      </div>
      <div class="tables-pane__results" aria-live="polite"></div>
    </div>
  `;
  root.append(pane);

  const damageInput = pane.querySelector(".tables-pane__damage");
  const amountInput = pane.querySelector(".tables-pane__amount");
  const wealthyInput = pane.querySelector(".tables-pane__wealthy");
  const rollBtn = pane.querySelector(".tables-pane__roll");
  const errorEl = pane.querySelector(".tables-pane__error");
  const resultsEl = pane.querySelector(".tables-pane__results");
  const toggleButtons = [...pane.querySelectorAll(".tables-pane__toggle[aria-label='Inherent or owned'] button")];
  const originInput = pane.querySelector(".tables-pane__origin");
  const uniqueInput = pane.querySelector(".tables-pane__unique");
  const generateBtn = pane.querySelector(".tables-pane__generate");
  const dungeonErrorEl = pane.querySelector(".tables-pane__dungeon-error");
  const creatureNameInput = pane.querySelector(".tables-pane__creature-name");
  const creatureCategoryInput = pane.querySelector(".tables-pane__creature-category");
  const creatureSizeInput = pane.querySelector(".tables-pane__creature-size");
  const creatureWildInput = pane.querySelector(".tables-pane__creature-wild");
  const creatureBtn = pane.querySelector(".tables-pane__creature-generate");
  const creatureErrorEl = pane.querySelector(".tables-pane__creature-error");
  const offerPlayerBtn = pane.querySelector(".tables-pane__offer-player");
  const offerPlayerMenu = pane.querySelector(".tables-pane__offer-player-menu");
  const offerBtn = pane.querySelector(".tables-pane__offer-send");
  const offerErrorEl = pane.querySelector(".tables-pane__offer-error");
  let offerActive = false;

  function setOpen(open) {
    pane.hidden = !open;
    root.classList.toggle("tables-pane-open", open);
    if (open) refreshOffer().catch(() => {});
  }

  async function refreshOffer() {
    if (!getIsJudge?.()) return;
    const res = await fetch("/api/judge/offer", { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const players = Array.isArray(data.players) ? data.players : [];
    offerActive = !!(data.offer && data.offer.playerId);
    if (offerBtn) offerBtn.textContent = offerActive ? "Cancel Offer" : "Offer";
    if (!players.some((player) => player.playerId === offerPlayerId)) {
      offerPlayerId = players[0]?.playerId || "";
    }
    renderOfferPlayers(players);
  }

  function renderOfferPlayers(players) {
    const selected = players.find((player) => player.playerId === offerPlayerId);
    if (offerPlayerBtn) {
      offerPlayerBtn.textContent = selected?.name || "Player";
      offerPlayerBtn.setAttribute("aria-expanded", String(offerMenuOpen));
    }
    if (!offerPlayerMenu) return;
    offerPlayerMenu.hidden = !offerMenuOpen;
    offerPlayerMenu.replaceChildren(
      ...players.map((player) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ghost-btn manage-item";
        btn.textContent = player.name || "Player";
        btn.setAttribute("role", "option");
        btn.addEventListener("click", (event) => {
          event.stopPropagation();
          offerPlayerId = player.playerId;
          offerMenuOpen = false;
          renderOfferPlayers(players);
        });
        return btn;
      }),
    );
  }

  async function sendOffer() {
    setError(offerErrorEl, "");
    if (offerActive) {
      const res = await fetch("/api/judge/offer/cancel", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = "Cancel failed";
        setError(offerErrorEl, message);
        onStatus?.(message, "err");
        return;
      }
      await refreshOffer();
      return;
    }
    const playerId = offerPlayerId || "";
    const res = await fetch("/api/judge/offer", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        data.error === "no_sheets"
          ? "No sheets available"
          : data.error === "bad_owner"
            ? "Choose a player"
            : data.error === "offer_active"
              ? "Offer already active"
              : "Offer failed";
      setError(offerErrorEl, message);
      onStatus?.(message, "err");
      await refreshOffer();
      return;
    }
    await refreshOffer();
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

  function downloadButton(label, onClick) {
    const download = document.createElement("button");
    download.type = "button";
    download.className = "ghost-btn tables-pane__md";
    download.textContent = label;
    download.addEventListener("click", (event) => {
      event.preventDefault();
      onClick().catch((err) => {
        const message = err instanceof Error ? err.message : "Download failed";
        setError(errorEl, message);
        onStatus?.(message, "err");
      });
    });
    return download;
  }

  function renderResults() {
    if (!resultsEl) return;
    const openIds = new Set(
      [...resultsEl.querySelectorAll("details[open]")].map((el) => el.dataset.resultId),
    );
    resultsEl.replaceChildren();
    for (const result of results) {
      if (result.type === "dice" && !groupedRollParts(result.roll)) {
        const row = document.createElement("div");
        row.className = "tables-pane__result tables-pane__dice-row";
        row.dataset.resultId = result.id;
        row.textContent = collapsedResultSummary(result);
        resultsEl.append(row);
        continue;
      }

      const details = document.createElement("details");
      details.className = "tables-pane__carrot tables-pane__result";
      details.dataset.resultId = result.id;
      if (openIds.has(result.id)) details.open = true;

      const summary = document.createElement("summary");
      summary.className = "tables-pane__carrot-summary";
      const carrot = document.createElement("span");
      carrot.className = "carrot";
      carrot.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "tables-pane__result-summary";
      label.textContent = collapsedResultSummary(result);
      summary.append(carrot, label);
      details.append(summary);

      const body = document.createElement("div");
      body.className = "tables-pane__result-body";
      if (result.type === "treasure") {
        body.append(
          downloadButton("Download .md", () => downloadTreasureResult(result)),
        );
        body.append(renderTreasureLines(result.lines));
      } else if (result.type === "dungeon") {
        body.append(
          downloadButton("Download .md", () => downloadDungeonResult(result)),
        );
        body.append(renderDungeonDetail(result.dungeon));
      } else if (result.type === "creature") {
        body.append(
          downloadButton("Download .md", () => downloadCreatureResult(result)),
        );
        body.append(renderCreatureDetail(result.creature));
      } else {
        body.append(renderDiceParts(result.roll));
      }
      details.append(body);
      resultsEl.append(details);
    }
  }

  function clearResults() {
    results = [];
    resultsEl?.replaceChildren();
    setError(errorEl, "");
    setError(dungeonErrorEl, "");
    setError(creatureErrorEl, "");
  }

  function clearAndClose() {
    busy = false;
    if (rollBtn) rollBtn.disabled = false;
    if (generateBtn) generateBtn.disabled = false;
    if (creatureBtn) creatureBtn.disabled = false;
    if (damageInput) damageInput.value = "";
    if (amountInput) amountInput.value = "1";
    if (wealthyInput) wealthyInput.checked = false;
    if (originInput) originInput.value = "caves";
    if (uniqueInput) uniqueInput.value = "1";
    if (creatureNameInput) creatureNameInput.value = "";
    if (creatureCategoryInput) creatureCategoryInput.value = "roll";
    if (creatureSizeInput) creatureSizeInput.value = "roll";
    if (creatureWildInput) creatureWildInput.checked = false;
    setColumn("inherent");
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

  function addResult(result) {
    resultSeq += 1;
    results.unshift({ id: `result-${resultSeq}`, ...result });
    renderResults();
  }

  function addDiceRoll(roll) {
    if (!getIsJudge?.() || !roll) return;
    if (roll.id && results.some((item) => item.type === "dice" && item.roll?.id === roll.id)) {
      return;
    }
    addResult({ type: "dice", roll });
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
      addResult({ type: "treasure", damage, amount, wealthy, column, lines });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Treasure roll failed";
      setError(errorEl, message);
      onStatus?.(message, "err");
    } finally {
      busy = false;
      if (rollBtn) rollBtn.disabled = false;
    }
  }

  async function downloadTreasureResult(result) {
    if (!result || result.type !== "treasure") return;
    await downloadTreasureMarkdown(formatTreasureMarkdown([result]));
  }

  async function downloadDungeonResult(result) {
    if (!result || result.type !== "dungeon") return;
    await downloadTreasureMarkdown(
      formatDungeonMarkdown(result),
      dungeonMarkdownFilename(),
    );
  }

  async function downloadCreatureResult(result) {
    if (!result || result.type !== "creature") return;
    await downloadTreasureMarkdown(
      formatCreatureMarkdown(result),
      creatureMarkdownFilename(),
    );
  }

  async function generateCreature() {
    if (busy || !getIsJudge?.()) return;
    const name = creatureNameInput?.value.trim() ?? "";
    const category = creatureCategoryInput?.value ?? "roll";
    const size = creatureSizeInput?.value ?? "roll";
    const wild = !!creatureWildInput?.checked;
    if (!CREATURE_CATEGORIES.some(([id]) => id === category)) {
      setError(creatureErrorEl, ERRORS.bad_category);
      onStatus?.(ERRORS.bad_category, "err");
      return;
    }
    if (!CREATURE_SIZES.some(([id]) => id === size)) {
      setError(creatureErrorEl, ERRORS.bad_size);
      onStatus?.(ERRORS.bad_size, "err");
      return;
    }
    setError(creatureErrorEl, "");
    busy = true;
    if (creatureBtn) creatureBtn.disabled = true;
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
          displayName: getDisplayName?.() || "Judge",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = ERRORS[data.error] || `Monster generation failed (${res.status})`;
        setError(creatureErrorEl, message);
        onStatus?.(message, "err");
        return;
      }
      setError(creatureErrorEl, "");
      onStatus?.("", "");
      addResult({
        type: "creature",
        nameChoice: name,
        category,
        size,
        wild,
        creature: data.creature,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Monster generation failed";
      setError(creatureErrorEl, message);
      onStatus?.(message, "err");
    } finally {
      busy = false;
      if (creatureBtn) creatureBtn.disabled = false;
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
      addResult({
        type: "dungeon",
        origin,
        uniqueAreas,
        dungeon: data.dungeon,
      });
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
  rollBtn?.addEventListener("click", () => {
    rollTreasure().catch((err) => {
      const message = err instanceof Error ? err.message : "Treasure roll failed";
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
  creatureBtn?.addEventListener("click", () => {
    generateCreature().catch((err) => {
      const message = err instanceof Error ? err.message : "Monster generation failed";
      setError(creatureErrorEl, message);
      onStatus?.(message, "err");
    });
  });
  offerBtn?.addEventListener("click", () => {
    sendOffer().catch((err) => {
      const message = err instanceof Error ? err.message : "Offer failed";
      setError(offerErrorEl, message);
      onStatus?.(message, "err");
    });
  });
  offerPlayerBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    offerMenuOpen = !offerMenuOpen;
    refreshOffer().catch(() => {});
  });
  document.addEventListener("click", () => {
    if (!offerMenuOpen) return;
    offerMenuOpen = false;
    if (offerPlayerMenu) offerPlayerMenu.hidden = true;
    offerPlayerBtn?.setAttribute("aria-expanded", "false");
  });

  return { open, isOpen, clearAndClose, addDiceRoll, refreshOffer };
}
