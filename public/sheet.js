/**
 * App-bound Freebooters sheet — modern desktop layout (not Roll20 CSS).
 * Single-sheet frame is width-capped so a future dual side-by-side view can
 * place two `.ft-sheet` roots without fields stretching forever.
 */

const CLASSES = ["Cleric", "Fighter", "Magic User", "Thief"];

function abilityMod(score) {
  const s = Math.floor(Number(score));
  if (!Number.isFinite(s)) return 0;
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

const ABILITY_KEYS = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
  "luck",
];

function ensureAbilityMaxes(doc) {
  for (const key of ABILITY_KEYS) {
    const maxKey = `${key}_max`;
    if (doc[maxKey] === undefined || doc[maxKey] === null || doc[maxKey] === "") {
      doc[maxKey] = doc[key];
    }
  }
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "className") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function")
      node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function field(label, input, extraClass = "") {
  return el("label", { className: `ft-field ${extraClass}`.trim() }, [
    el("span", { className: "ft-label", text: label }),
    input,
  ]);
}

function section(title, bodyClass, children) {
  return el("section", { className: `ft-section ${bodyClass}`.trim() }, [
    el("header", { className: "ft-section-head" }, [
      el("h2", { className: "ft-section-title", text: title }),
    ]),
    el("div", { className: "ft-section-body" }, children),
  ]);
}

export function renderCharacterSheet({
  mount,
  character,
  readOnly,
  judgeMode = false,
  onChange,
}) {
  mount.replaceChildren();
  const doc = structuredClone(character.document);
  ensureAbilityMaxes(doc);
  let saveTimer = 0;

  const root = el("div", {
    className: `ft-sheet ${readOnly ? "ft-readonly" : ""}`,
  });

  function scheduleSave() {
    if (readOnly) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => onChange?.(collect()), 350);
  }

  function collect() {
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    doc.STR = abilityMod(doc.strength);
    doc.CON = abilityMod(doc.constitution);
    doc.DEX = abilityMod(doc.dexterity);
    doc.INT = abilityMod(doc.intelligence);
    doc.WIS = abilityMod(doc.wisdom);
    doc.CHA = abilityMod(doc.charisma);
    doc.LUC = abilityMod(doc.luck);
    doc.capacity = doc.STR + Number(doc.capacity_mod || 0);
    return doc;
  }

  function bindNumber(key, input) {
    input.value = String(doc[key] ?? "");
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      doc[key] = Number(input.value);
      if (
        ABILITY_KEYS.includes(key) ||
        ABILITY_KEYS.some((a) => `${a}_max` === key) ||
        key === "capacity_mod"
      ) {
        refreshDerived();
      }
      scheduleSave();
    });
    return input;
  }

  function bindText(key, input) {
    input.value = String(doc[key] ?? "");
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      doc[key] = input.value;
      scheduleSave();
    });
    return input;
  }

  const modSpans = {};
  const capacityInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
  });
  const carriedInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
  });

  function refreshDerived() {
    for (const [abil, modKey] of [
      ["strength", "STR"],
      ["constitution", "CON"],
      ["dexterity", "DEX"],
      ["intelligence", "INT"],
      ["wisdom", "WIS"],
      ["charisma", "CHA"],
      ["luck", "LUC"],
    ]) {
      const mod = abilityMod(doc[abil]);
      doc[modKey] = mod;
      if (modSpans[modKey]) modSpans[modKey].textContent = String(mod);
    }
    doc.capacity = doc.STR + Number(doc.capacity_mod || 0);
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    capacityInput.value = String(doc.capacity);
    carriedInput.value = String(doc.carried);
  }

  const classSelect = el("select", { className: "ft-input ft-input-select" });
  for (const c of CLASSES) {
    classSelect.append(el("option", { value: c, text: c }));
  }
  classSelect.value = doc.class || "Fighter";
  classSelect.disabled = readOnly;
  classSelect.addEventListener("change", () => {
    doc.class = classSelect.value;
    scheduleSave();
  });

  const nameInput = bindText(
    "character_name",
    el("input", {
      type: "text",
      className: "ft-input ft-input-name",
      maxlength: "64",
      placeholder: "Character name",
      "aria-label": "Character name",
    }),
  );

  const banner = el("p", {
    className: "ft-sheet-banner",
    text: readOnly
      ? "Read-only — not your character."
      : judgeMode
        ? "Judge mode — you can edit any sheet. Changes save automatically."
        : "You own this sheet — changes save automatically.",
  });

  // 1. Identity
  const identity = el("header", { className: "ft-identity" }, [
    el("div", { className: "ft-identity-main" }, [
      el("p", { className: "ft-sheet-kicker", text: "Freebooters on the Frontier" }),
      nameInput,
    ]),
    el("div", { className: "ft-identity-meta" }, [
      field(
        "Level",
        bindNumber(
          "level",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
            min: "1",
            max: "20",
          }),
        ),
        "ft-field-compact",
      ),
      field("Class", classSelect, "ft-field-class"),
    ]),
    banner,
  ]);

  // 2. Vitals (combat-facing)
  const vitals = section("Vitals", "ft-section-vitals", [
    el("div", { className: "ft-vitals-grid" }, [
      field(
        "HP",
        bindNumber(
          "hp",
          el("input", { type: "number", className: "ft-input ft-input-num" }),
        ),
        "ft-field-stat",
      ),
      field(
        "HP max",
        bindNumber(
          "hp_max",
          el("input", { type: "number", className: "ft-input ft-input-num" }),
        ),
        "ft-field-stat",
      ),
      field(
        "Armor",
        bindNumber(
          "armor",
          el("input", { type: "number", className: "ft-input ft-input-num" }),
        ),
        "ft-field-stat",
      ),
      field(
        "XP",
        bindNumber(
          "xp",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
            min: "0",
            max: "200",
          }),
        ),
        "ft-field-stat",
      ),
    ]),
  ]);

  function abilityBlock(label, scoreKey, modKey) {
    const maxKey = `${scoreKey}_max`;
    const mod = el("span", {
      className: "ft-mod",
      text: String(doc[modKey] ?? 0),
    });
    modSpans[modKey] = mod;
    return el("div", { className: "ft-ability" }, [
      el("span", { className: "ft-ability-name", text: label }),
      el("div", { className: "ft-ability-scores" }, [
        el("label", { className: "ft-ability-slot" }, [
          el("span", { className: "ft-ability-slot-label", text: "perm" }),
          bindNumber(
            maxKey,
            el("input", {
              type: "number",
              className: "ft-input ft-input-num",
              min: "3",
              max: "18",
              "aria-label": `${label} permanent`,
            }),
          ),
        ]),
        el("label", { className: "ft-ability-slot" }, [
          el("span", { className: "ft-ability-slot-label", text: "temp" }),
          bindNumber(
            scoreKey,
            el("input", {
              type: "number",
              className: "ft-input ft-input-num",
              min: "-6",
              max: "18",
              "aria-label": `${label} temporary`,
            }),
          ),
        ]),
      ]),
      el("span", { className: "ft-mod-wrap" }, [
        el("span", { className: "ft-mod-label", text: "mod" }),
        mod,
      ]),
    ]);
  }

  // 3. Abilities — permanent (max) + temporary (current); mod from temp
  const abilities = section("Abilities", "ft-section-abilities", [
    el("p", {
      className: "ft-hint",
      text: "Permanent is your max. Temporary is current (burns lower this). Mod uses temporary.",
    }),
    el("div", { className: "ft-abilities" }, [
      abilityBlock("STR", "strength", "STR"),
      abilityBlock("CON", "constitution", "CON"),
      abilityBlock("DEX", "dexterity", "DEX"),
      abilityBlock("INT", "intelligence", "INT"),
      abilityBlock("WIS", "wisdom", "WIS"),
      abilityBlock("CHA", "charisma", "CHA"),
      abilityBlock("Luck", "luck", "LUC"),
    ]),
  ]);

  // 4. Persona
  const persona = section("Persona", "ft-section-persona", [
    el("div", { className: "ft-persona-grid" }, [
      field(
        "Appearance",
        bindText(
          "appearance",
          el("textarea", {
            className: "ft-input ft-textarea",
            rows: "3",
          }),
        ),
      ),
      field(
        "Traits",
        bindText(
          "traits",
          el("textarea", { className: "ft-input ft-textarea", rows: "3" }),
        ),
      ),
      field(
        "Heritage",
        bindText(
          "heritage",
          el("textarea", { className: "ft-input ft-textarea", rows: "3" }),
        ),
      ),
      field(
        "Alignment",
        bindText(
          "alignment",
          el("textarea", { className: "ft-input ft-textarea", rows: "3" }),
        ),
      ),
    ]),
  ]);

  const gearList = el("div", { className: "ft-gear-list" });

  function bindGearField(index, key, input) {
    const item = doc.gear[index];
    input.value =
      item[key] === null || item[key] === undefined ? "" : String(item[key]);
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      if (key === "weight" || key === "uses") {
        const n =
          input.value === "" ? (key === "uses" ? null : 0) : Number(input.value);
        doc.gear[index][key] = n;
      } else {
        doc.gear[index][key] = input.value;
      }
      refreshDerived();
      scheduleSave();
    });
    return input;
  }

  function renderGear() {
    gearList.replaceChildren();
    (doc.gear || []).forEach((item, index) => {
      const row = el("div", { className: "ft-gear-row" }, [
        bindGearField(
          index,
          "description",
          el("input", {
            type: "text",
            className: "ft-input ft-gear-desc",
            placeholder: "Item",
          }),
        ),
        el("span", { className: "ft-gear-unit", text: "wt" }),
        bindGearField(
          index,
          "weight",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
          }),
        ),
        bindGearField(
          index,
          "tags",
          el("input", {
            type: "text",
            className: "ft-input ft-gear-tags",
            placeholder: "tags",
          }),
        ),
        el("span", { className: "ft-gear-unit", text: "uses" }),
        bindGearField(
          index,
          "uses",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
          }),
        ),
      ]);
      if (!readOnly) {
        row.append(
          el("button", {
            type: "button",
            className: "ghost-btn ft-gear-remove",
            text: "×",
            "aria-label": "Remove gear",
            onClick: () => {
              doc.gear.splice(index, 1);
              renderGear();
              refreshDerived();
              scheduleSave();
            },
          }),
        );
      }
      gearList.append(row);
    });
  }

  renderGear();

  const addGear = el("button", {
    type: "button",
    className: "ghost-btn ft-add-gear",
    text: "Add gear",
    onClick: () => {
      if (readOnly) return;
      doc.gear.push({ description: "", weight: 0, tags: "", uses: null });
      renderGear();
      scheduleSave();
    },
  });
  if (readOnly) addGear.disabled = true;

  // 5. Gear & load
  const gear = section("Gear & load", "ft-section-gear", [
    gearList,
    addGear,
    el("div", { className: "ft-load-row" }, [
      field(
        "Load mod",
        bindNumber(
          "capacity_mod",
          el("input", { type: "number", className: "ft-input ft-input-num" }),
        ),
        "ft-field-stat",
      ),
      field("Capacity", capacityInput, "ft-field-stat"),
      field("Carried", carriedInput, "ft-field-stat"),
    ]),
    el("p", {
      className: "ft-hint",
      text: "Capacity = STR mod + Load. Over capacity (up to 2×) is −1 ongoing; you cannot carry more than 2×.",
    }),
  ]);

  // 6. Treasure
  const treasure = section("Treasure", "ft-section-treasure", [
    el("div", { className: "ft-treasure-grid" }, [
      field(
        "Silver on hand",
        bindNumber(
          "silver_on_hand",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num ft-input-silver",
            min: "0",
          }),
        ),
        "ft-field-stat",
      ),
      field(
        "Stash circles",
        bindNumber(
          "silver_in_stash",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num ft-input-silver",
            min: "0",
            max: "100",
          }),
        ),
        "ft-field-stat",
      ),
    ]),
    el("p", {
      className: "ft-hint",
      text: "1 stash circle = 100 sp = 1 XP (enter 0–100).",
    }),
  ]);

  root.append(identity, vitals, abilities, persona, gear, treasure);
  mount.append(root);
  refreshDerived();

  return {
    applyDocument(nextDoc) {
      Object.assign(doc, nextDoc);
      ensureAbilityMaxes(doc);
      renderCharacterSheet({
        mount,
        character: { ...character, document: doc },
        readOnly,
        judgeMode,
        onChange,
      });
    },
    destroy() {
      window.clearTimeout(saveTimer);
      mount.replaceChildren();
    },
  };
}
