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
  judge_required: "Judge only",
  roll_failed: "Treasure roll failed",
};

export function createTablesPane({ root, getDisplayName, getIsJudge, onStatus }) {
  let column = "inherent";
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
      <div class="tables-pane__tool">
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
  const toggleButtons = [...pane.querySelectorAll(".tables-pane__toggle button")];

  function setOpen(open) {
    pane.hidden = !open;
    root.classList.toggle("tables-pane-open", open);
  }

  function setError(message) {
    if (!errorEl) return;
    errorEl.textContent = message || "";
    errorEl.hidden = !message;
  }

  function setColumn(next) {
    column = next === "owned" ? "owned" : "inherent";
    for (const button of toggleButtons) {
      button.setAttribute("aria-pressed", button.dataset.column === column ? "true" : "false");
    }
  }

  function syncDownload() {
    if (mdBtn) mdBtn.disabled = batches.length === 0;
  }

  function clearResults() {
    batches = [];
    resultsEl?.replaceChildren();
    setError("");
    syncDownload();
  }

  function clearAndClose() {
    busy = false;
    if (rollBtn) rollBtn.disabled = false;
    if (damageInput) damageInput.value = "";
    if (amountInput) amountInput.value = "1";
    if (wealthyInput) wealthyInput.checked = false;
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

  async function rollTreasure() {
    if (busy || !getIsJudge?.()) return;
    const damage = damageInput?.value.trim() ?? "";
    const amountRaw = (amountInput?.value ?? "").trim();
    if (!damage) {
      setError(ERRORS.bad_damage);
      onStatus?.(ERRORS.bad_damage, "err");
      return;
    }
    if (!/^-?\d+$/.test(amountRaw)) {
      setError(ERRORS.bad_amount);
      onStatus?.(ERRORS.bad_amount, "err");
      return;
    }
    const amount = Number(amountRaw);
    const wealthy = !!wealthyInput?.checked;
    setError("");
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
        setError(message);
        onStatus?.(message, "err");
        return;
      }
      setError("");
      onStatus?.("", "");
      const lines = Array.isArray(data.lines) ? data.lines : [];
      batches.push({ damage, amount, wealthy, column, lines });
      appendLines(lines);
      syncDownload();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Treasure roll failed";
      setError(message);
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
      setError(message);
      onStatus?.(message, "err");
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
      setError(message);
      onStatus?.(message, "err");
    });
  });
  mdBtn?.addEventListener("click", () => {
    downloadMarkdown().catch((err) => {
      const message = err instanceof Error ? err.message : "Download failed";
      setError(message);
      onStatus?.(message, "err");
    });
  });

  return { open, isOpen, clearAndClose };
}