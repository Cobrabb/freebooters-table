/**
 * Guided Basic Rules chargen wizard — choose or roll; no rerolls.
 */

export function createChargenWizard({
  root,
  getDisplayName,
  onCommitted,
  onStatus,
}) {
  let sessionId = null;
  let session = null;

  const overlay = document.createElement("div");
  overlay.className = "chargen-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="chargen-panel" role="dialog" aria-modal="true" aria-labelledby="chargen-title">
      <header class="chargen-header">
        <h2 id="chargen-title">Roll up a character</h2>
        <button type="button" class="ghost-btn chargen-close" aria-label="Close">×</button>
      </header>
      <p class="chargen-progress panel-note"></p>
      <div class="chargen-body"></div>
      <footer class="chargen-actions"></footer>
    </div>
  `;
  root.append(overlay);

  const body = overlay.querySelector(".chargen-body");
  const actions = overlay.querySelector(".chargen-actions");
  const progress = overlay.querySelector(".chargen-progress");
  overlay.querySelector(".chargen-close")?.addEventListener("click", close);

  function close() {
    overlay.hidden = true;
    sessionId = null;
    session = null;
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

  async function start() {
    const data = await api("/", {
      method: "POST",
      body: "{}",
    });
    sessionId = data.session.id;
    session = data.session;
    overlay.hidden = false;
    render();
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
    render();
  }

  async function commit() {
    const data = await api(`/${sessionId}/commit`, {
      method: "POST",
      body: JSON.stringify({ ownerName: getDisplayName() }),
    });
    close();
    onCommitted?.(data.character);
  }

  function render() {
    if (!session) return;
    const step = session.step;
    progress.textContent = `Step: ${step.title}${step.locked ? " (locked)" : ""} · No rerolls`;
    body.replaceChildren();
    actions.replaceChildren();

    const summary = document.createElement("div");
    summary.className = "chargen-summary";
    summary.textContent = summarizeState(session.state);
    body.append(summary);

    if (step.id === "done") {
      const p = document.createElement("p");
      p.textContent = "Character complete. Commit to create the sheet.";
      body.append(p);
      addBtn("Commit to table", () => commit().catch(fail), true);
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
        p.textContent = `HP roll: ${session.state.hp.total} (die ${session.state.hp.die} + CON ${session.state.hp.conMod}). Optional: burn 1 Luck for +1 HP.`;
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
      renderChooseExtras(step);
    } else if (step.mode === "derived") {
      addBtn("Continue", () => {
        // derived steps auto-advance server-side; refresh
        api(`/${sessionId}`).then((d) => {
          session = d.session;
          render();
        });
      }, true);
    } else if (step.mode === "input") {
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 64;
      input.placeholder = "Character name";
      input.className = "chargen-input";
      body.append(input);
      addBtn("Set name", () => {
        choose({ name: input.value }).catch(fail);
      }, true);
    }
  }

  function renderChooseExtras(step) {
    if (step.id === "swap") {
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
      picks.className = "chargen-bumps";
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
          input.className = "chargen-input";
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
          addBtn("Accept spells", () => choose({ acceptSpells: true }).catch(fail), true);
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
    genderRow.className = "chargen-actions";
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
  }

  function fail(err) {
    onStatus?.(
      `Chargen: ${err instanceof Error ? err.message : String(err)}`,
      "err",
    );
  }

  function summarizeState(state) {
    const bits = [];
    if (state.class) bits.push(state.class);
    if (state.heritage) bits.push(state.heritage);
    if (state.alignment) bits.push(state.alignment);
    if (state.abilities) {
      bits.push(
        `STR ${state.abilities.strength} CON ${state.abilities.constitution} DEX ${state.abilities.dexterity} INT ${state.abilities.intelligence} WIS ${state.abilities.wisdom} CHA ${state.abilities.charisma} Luck ${state.abilities.luck}`,
      );
    }
    if (state.hp) bits.push(`HP ${state.hp.total}`);
    if (state.silver) bits.push(`${state.silver.total} sp`);
    if (state.name) bits.push(state.name);
    return bits.join(" · ") || "Begin with class.";
  }

  return { start, close };
}
