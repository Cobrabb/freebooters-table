/**
 * Guided Basic Rules chargen wizard — choose or roll; no rerolls.
 * Opens as a right-hand pane so the table stays usable.
 */

export function createChargenWizard({
  root,
  getDisplayName,
  onCommitted,
  onStatus,
}) {
  let sessionId = null;
  let session = null;
  let starting = false;
  /** @type {{ rolls: Array<{ formula: string; results: number[]; total: number; modifier?: number }>; context: string } | null} */
  let lastRoll = null;
  let abandoning = false;

  const pane = document.createElement("aside");
  pane.className = "chargen-pane";
  pane.hidden = true;
  pane.setAttribute("aria-label", "Character creation");
  pane.innerHTML = `
    <div class="chargen-pane__shell" role="region" aria-labelledby="chargen-title">
      <header class="chargen-pane__header">
        <h2 id="chargen-title">Roll up a character</h2>
        <button type="button" class="ghost-btn chargen-pane__cancel" aria-label="Cancel character creation">
          Cancel
        </button>
      </header>
      <p class="chargen-pane__progress panel-note"></p>
      <div class="chargen-pane__last-roll" hidden aria-live="polite"></div>
      <div class="chargen-pane__history" aria-label="Decision history"></div>
      <div class="chargen-pane__body"></div>
      <footer class="chargen-pane__actions"></footer>
    </div>
  `;
  root.append(pane);

  const body = pane.querySelector(".chargen-pane__body");
  const historyEl = pane.querySelector(".chargen-pane__history");
  const actions = pane.querySelector(".chargen-pane__actions");
  const progress = pane.querySelector(".chargen-pane__progress");
  const lastRollEl = pane.querySelector(".chargen-pane__last-roll");
  pane
    .querySelector(".chargen-pane__cancel")
    ?.addEventListener("click", () => {
      cancel().catch(fail);
    });

  function setOpen(open) {
    pane.hidden = !open;
    root.classList.toggle("chargen-pane-open", open);
  }

  function clearLocal() {
    sessionId = null;
    session = null;
    lastRoll = null;
    if (lastRollEl) {
      lastRollEl.hidden = true;
      lastRollEl.replaceChildren();
    }
  }

  async function abandonServerSession(id) {
    if (!id) return;
    try {
      await api(`/${id}`, { method: "DELETE" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Already gone or already committed — local close is still fine.
      if (msg !== "not_found" && msg !== "already_committed") throw err;
    }
  }

  async function cancel() {
    if (abandoning) return;
    if (!window.confirm("Are you sure?")) return;
    abandoning = true;
    const id = sessionId;
    try {
      // Only abandon uncommitted sessions; committed sheets stay.
      if (id && !session?.characterId) {
        await abandonServerSession(id);
      }
      clearLocal();
      setOpen(false);
      body?.replaceChildren();
      historyEl?.replaceChildren();
      actions?.replaceChildren();
      if (progress) progress.textContent = "";
    } finally {
      abandoning = false;
    }
  }

  function closeAfterCommit() {
    clearLocal();
    setOpen(false);
    body?.replaceChildren();
    historyEl?.replaceChildren();
    actions?.replaceChildren();
    if (progress) progress.textContent = "";
  }

  async function api(path, init) {
    const res = await fetch(`/api/chargen${path}`, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...init,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function isInProgress() {
    return starting || !pane.hidden;
  }

  async function start() {
    starting = true;
    try {
      if (sessionId && !session?.characterId) {
        await abandonServerSession(sessionId);
        clearLocal();
      }
      const data = await api("/", {
        method: "POST",
        body: "{}",
      });
      sessionId = data.session.id;
      session = data.session;
      lastRoll = null;
      setOpen(true);
      render();
    } finally {
      starting = false;
    }
  }

  async function choose(payload) {
    const data = await api(`/${sessionId}/choose`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    session = data.session;
    render();
  }

  async function roll(payload = {}) {
    const data = await api(`/${sessionId}/roll`, {
      method: "POST",
      body: JSON.stringify({ ...payload, displayName: getDisplayName() }),
    });
    session = data.session;
    if (Array.isArray(data.rolls) && data.rolls.length > 0) {
      lastRoll = {
        rolls: data.rolls,
        context: typeof data.context === "string" ? data.context : "",
      };
    }
    render();
  }

  async function commit() {
    const data = await api(`/${sessionId}/commit`, {
      method: "POST",
      body: JSON.stringify({ ownerName: getDisplayName() }),
    });
    closeAfterCommit();
    onCommitted?.(data.character);
  }

  function renderLastRoll() {
    if (!lastRollEl) return;
    if (!lastRoll || lastRoll.rolls.length === 0) {
      lastRollEl.hidden = true;
      lastRollEl.replaceChildren();
      return;
    }
    lastRollEl.hidden = false;
    lastRollEl.replaceChildren();

    const label = document.createElement("p");
    label.className = "chargen-pane__last-roll-label";
    label.textContent = lastRoll.context
      ? `Previous roll (${lastRoll.context.replace(/^chargen:/, "")})`
      : "Previous roll";
    lastRollEl.append(label);

    const list = document.createElement("ul");
    list.className = "chargen-pane__last-roll-list";
    for (const r of lastRoll.rolls) {
      const li = document.createElement("li");
      const faces = Array.isArray(r.results) ? r.results.join(", ") : "";
      const mod =
        typeof r.modifier === "number" && r.modifier !== 0
          ? ` ${r.modifier > 0 ? "+" : ""}${r.modifier}`
          : "";
      li.textContent = faces
        ? `${r.formula} → [${faces}]${mod} = ${r.total}`
        : `${r.formula} = ${r.total}`;
      list.append(li);
    }
    lastRollEl.append(list);
  }

  function renderHistory() {
    if (!historyEl) return;
    historyEl.replaceChildren();
    const entries = Array.isArray(session?.history) ? session.history : [];
    if (entries.length === 0) {
      historyEl.hidden = true;
      return;
    }
    historyEl.hidden = false;

    const heading = document.createElement("p");
    heading.className = "chargen-pane__history-label";
    heading.textContent = "Decisions";
    historyEl.append(heading);

    const list = document.createElement("ol");
    list.className = "chargen-pane__history-list";
    for (const entry of entries) {
      const li = document.createElement("li");
      li.className = entry.pending
        ? "chargen-pane__history-item chargen-pane__history-item--next"
        : "chargen-pane__history-item";

      const name = document.createElement("span");
      name.className = "chargen-pane__history-name";
      name.textContent = entry.pending ? `Next · ${entry.name}` : entry.name;

      const result = document.createElement("span");
      result.className = "chargen-pane__history-result";
      result.textContent = entry.pending ? "Choose or roll below" : entry.result || "—";

      li.append(name, result);
      list.append(li);
    }
    historyEl.append(list);
  }

  function render() {
    if (!session) return;
    const step = session.step;
    progress.textContent = `Step: ${step.title}${step.locked ? " (locked)" : ""} · No rerolls`;
    body.replaceChildren();
    actions.replaceChildren();
    renderLastRoll();
    renderHistory();

    if (step.id === "done") {
      const p = document.createElement("p");
      p.textContent = "Character complete. Commit to create the sheet.";
      body.append(p);
      addBtn("Commit to table", () => commit().catch(fail), true);
      addBtn("Cancel", () => cancel().catch(fail));
      return;
    }

    if (step.mode === "chooseOrRoll") {
      const choices = step.options?.choices || [];
      for (const c of choices) {
        addBtn(`Choose ${c}`, () => choose({ choice: c }).catch(fail));
      }
      if (!step.locked) {
        addBtn(`Roll ${step.options?.die || ""}`, () => roll().catch(fail), true);
      }
    } else if (step.mode === "roll") {
      if (step.id === "hp" && session.state.hp && !session.state.lockedSteps?.hp) {
        const p = document.createElement("p");
        p.textContent = `HP roll: ${session.state.hp.total} (die ${session.state.hp.die} + CON ${session.state.hp.conMod}). Optional: burn 1 temporary Luck for +1 HP.`;
        body.append(p);
        addBtn("Keep HP", () => choose({ luckBurn: false }).catch(fail), true);
        addBtn("Burn Luck +1 HP", () => choose({ luckBurn: true }).catch(fail));
      } else if (
        step.id === "appearance" &&
        session.state.appearance &&
        !session.state.lockedSteps?.appearance
      ) {
        renderAppearanceFinalize();
      } else if (!step.locked) {
        addBtn("Roll (shared table)", () => roll().catch(fail), true);
      }
    } else if (step.mode === "choose") {
      if (step.id === "inherit") {
        renderInherit(step);
      } else {
        renderChooseExtras(step);
      }
    } else if (step.mode === "derived") {
      addBtn(
        "Continue",
        () => {
          api(`/${sessionId}`).then((d) => {
            session = d.session;
            render();
          });
        },
        true,
      );
    } else if (step.mode === "input") {
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 64;
      input.placeholder = "Character name";
      input.className = "chargen-pane__input";
      body.append(input);
      addBtn(
        "Set name",
        () => {
          choose({ name: input.value }).catch(fail);
        },
        true,
      );
    }

    addBtn("Cancel", () => cancel().catch(fail));
  }

  function renderInherit(step) {
    const stash = Number(step.options?.stash) || 0;
    const silverPer = Number(step.options?.silverPerCircle) || 10;
    const name = step.options?.name || "the dead freebooter";
    const line = document.createElement("p");
    line.textContent = `${name} · ${stash} stash`;
    body.append(line);

    const form = document.createElement("div");
    form.className = "chargen-pane__inherit";

    const xpLabel = document.createElement("label");
    xpLabel.textContent = "XP";
    const xpInput = document.createElement("input");
    xpInput.type = "number";
    xpInput.min = "0";
    xpInput.max = String(stash);
    xpInput.step = "1";
    xpInput.value = String(stash);
    xpInput.className = "chargen-pane__input chargen-pane__input--num";
    xpLabel.append(xpInput);

    const silverLabel = document.createElement("label");
    silverLabel.textContent = "Silver circles";
    const silverInput = document.createElement("input");
    silverInput.type = "number";
    silverInput.min = "0";
    silverInput.max = String(stash);
    silverInput.step = "1";
    silverInput.value = "0";
    silverInput.className = "chargen-pane__input chargen-pane__input--num";
    silverLabel.append(silverInput);

    const summary = document.createElement("p");
    summary.className = "panel-note";

    function readSplit() {
      const xp = Math.floor(Number(xpInput.value));
      const silverCircles = Math.floor(Number(silverInput.value));
      return { xp, silverCircles };
    }

    function syncSummary() {
      const { xp, silverCircles } = readSplit();
      const ok =
        Number.isFinite(xp) &&
        Number.isFinite(silverCircles) &&
        xp >= 0 &&
        silverCircles >= 0 &&
        xp + silverCircles === stash;
      const sp = (Number.isFinite(silverCircles) ? silverCircles : 0) * silverPer;
      summary.textContent = ok
        ? `${xp} XP + ${sp} sp`
        : `Must total ${stash} circles`;
      confirmBtn.disabled = !ok;
    }

    // Keep the two fields complementary when one changes (still editable both ways).
    xpInput.addEventListener("input", () => {
      const xp = Math.max(0, Math.min(stash, Math.floor(Number(xpInput.value) || 0)));
      xpInput.value = String(xp);
      silverInput.value = String(stash - xp);
      syncSummary();
    });
    silverInput.addEventListener("input", () => {
      const silverCircles = Math.max(
        0,
        Math.min(stash, Math.floor(Number(silverInput.value) || 0)),
      );
      silverInput.value = String(silverCircles);
      xpInput.value = String(stash - silverCircles);
      syncSummary();
    });

    form.append(xpLabel, silverLabel, summary);
    body.append(form);

    let confirmBtn = null;
    confirmBtn = addBtn(
      "Take inheritance",
      () => {
        const { xp, silverCircles } = readSplit();
        if (xp + silverCircles !== stash) return;
        choose({ xp, silverCircles }).catch(fail);
      },
      true,
    );
    syncSummary();
  }

  function titleAbility(key) {
    const s = String(key || "");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
  }

  function formatMod(mod) {
    const n = Number(mod);
    if (!Number.isFinite(n)) return String(mod);
    if (n > 0) return `+${n}`;
    return String(n);
  }

  /** Basic Rules hints: class-useful abilities + score→modifier breakpoints. */
  function renderAbilityScoreHints(step) {
    const opts = step.options || {};
    const hints = document.createElement("div");
    hints.className = "chargen-pane__stat-hints";

    const useful = Array.isArray(opts.usefulAbilities) ? opts.usefulAbilities : [];
    const className = opts.className || session?.state?.class || "";
    if (useful.length > 0) {
      const usefulLine = document.createElement("p");
      usefulLine.className = "panel-note chargen-pane__stat-hint";
      const names = useful.map(titleAbility).join(", ");
      usefulLine.textContent = className
        ? `${className} useful: ${names}`
        : `Useful: ${names}`;
      hints.append(usefulLine);
    }

    const rows = Array.isArray(opts.abilityModifierRows)
      ? opts.abilityModifierRows
      : [];
    const changeScores = Array.isArray(opts.modChangeScores)
      ? opts.modChangeScores
      : [];
    if (rows.length > 0 || changeScores.length > 0) {
      const modLine = document.createElement("p");
      modLine.className = "panel-note chargen-pane__stat-hint";
      if (changeScores.length > 0) {
        modLine.textContent = `Mod changes at ${changeScores.join(", ")}`;
      } else {
        modLine.textContent = "Modifier table";
      }
      if (rows.length > 0) {
        const detail = rows
          .map((r) => {
            const range =
              r.min === r.max ? String(r.min) : `${r.min}–${r.max}`;
            return `${range} ${formatMod(r.mod)}`;
          })
          .join(" · ");
        modLine.textContent += ` (${detail})`;
      }
      hints.append(modLine);
    }

    if (hints.childNodes.length > 0) body.append(hints);
  }

  function renderChooseExtras(step) {
    if (step.id === "swap") {
      renderAbilityScoreHints(step);
      addBtn("Skip swap", () => choose({ skip: true }).catch(fail));
      const scores = step.options?.scores || {};
      const abs = step.options?.abilities || [];
      const a = document.createElement("select");
      const b = document.createElement("select");
      for (const key of abs) {
        for (const sel of [a, b]) {
          const opt = document.createElement("option");
          opt.value = key;
          opt.textContent = `${key} (${scores[key]})`;
          sel.append(opt);
        }
      }
      body.append(a, b);
      addBtn("Swap", () => choose({ a: a.value, b: b.value }).catch(fail), true);
      return;
    }
    if (step.id === "heritageBonus") {
      renderAbilityScoreHints(step);
      const favored = step.options?.favored || [];
      const heritage = step.options?.heritage || "human";
      const note = document.createElement("p");
      note.className = "panel-note";
      note.textContent =
        heritage === "human"
          ? "Pick two abilities for +1 each."
          : "Pick two favored for +1 each, or one favored for +2.";
      body.append(note);
      const picks = document.createElement("div");
      picks.className = "chargen-pane__bumps";
      const values = {};
      for (const ab of [
        "strength",
        "constitution",
        "dexterity",
        "intelligence",
        "wisdom",
        "charisma",
        "luck",
      ]) {
        if (heritage !== "human" && !favored.includes(ab)) continue;
        const label = document.createElement("label");
        label.textContent = ab;
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "2";
        input.value = "0";
        input.addEventListener("change", () => {
          values[ab] = Number(input.value) || 0;
        });
        label.append(input);
        picks.append(label);
      }
      body.append(picks);
      addBtn("Apply bumps", () => choose({ bumps: values }).catch(fail), true);
      return;
    }
    if (step.id === "classMove") {
      const opts = step.options || {};
      if (opts.type === "fighter") {
        for (const w of opts.weapons || []) {
          addBtn(w, () => choose({ weapon: w }).catch(fail));
        }
      } else if (opts.type === "thief") {
        for (const e of opts.expertise || []) {
          addBtn(e, () => choose({ expertise: e }).catch(fail));
        }
      } else if (opts.type === "cleric") {
        const fields = {};
        for (const f of ["deity", "domain1", "domain2", "tenet"]) {
          const input = document.createElement("input");
          input.className = "chargen-pane__input";
          input.placeholder = f;
          input.addEventListener("change", () => {
            fields[f] = input.value;
          });
          body.append(input);
        }
        addBtn("Save disciple", () => choose(fields).catch(fail), true);
      } else if (opts.type === "magic-user") {
        const spells = session.state.classMove?.spells;
        if (Array.isArray(spells) && spells.length >= 2) {
          const p = document.createElement("p");
          p.textContent = `Spells (locked): ${spells.join("; ")}`;
          body.append(p);
          addBtn(
            "Accept spells",
            () => choose({ acceptSpells: true }).catch(fail),
            true,
          );
        } else {
          addBtn("Roll 2 spell names", () => roll().catch(fail), true);
        }
      }
    }
  }

  function renderAppearanceFinalize() {
    const appearance = session.state.appearance;
    if (!appearance) return;
    const p = document.createElement("p");
    p.textContent = `Details: ${appearance.details.join(", ")}. Choose gender, then drop one detail or keep all.`;
    body.append(p);

    const genders = ["female", "male", "nonbinary"];
    /** @type {string | null} */
    let gender = null;
    const genderRow = document.createElement("div");
    genderRow.className = "chargen-pane__actions";
    for (const g of genders) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ghost-btn";
      btn.textContent = g;
      btn.addEventListener("click", () => {
        gender = g;
        for (const child of genderRow.querySelectorAll("button")) {
          child.classList.toggle("die-btn-wide", child === btn);
        }
      });
      genderRow.append(btn);
    }
    body.append(genderRow);

    const requireGender = (payload) => {
      if (!gender) {
        fail(new Error("choose_gender_first"));
        return;
      }
      choose({ ...payload, gender }).catch(fail);
    };

    for (const d of appearance.details) {
      addBtn(`Drop “${d}”`, () => requireGender({ drop: d }));
    }
    addBtn("Keep all", () => requireGender({ keepAll: true }), true);
  }

  function addBtn(label, onClick, primary = false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = primary ? "die-btn die-btn-wide" : "ghost-btn";
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    actions.append(btn);
    return btn;
  }

  function fail(err) {
    if (err instanceof Error && err.message === "inheritance_unavailable") {
      onStatus?.("That inheritance is no longer available. Cancel and start a new character.", "err");
      return;
    }
    onStatus?.(
      `Chargen: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }

  return { start, close: cancel, cancel, isInProgress };
}
