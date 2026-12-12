/**
 * App-bound Freebooters sheet (adapted from assets/template).
 */

const CLASSES = ["Cleric", "Fighter", "Magic User", "Thief"];

function abilityMod(score) {
  const s = Math.max(3, Math.min(18, Math.floor(Number(score) || 10)));
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "className") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child == null) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function field(label, input) {
  return el("label", { className: "ft-field" }, [
    el("span", { className: "ft-label", text: label }),
    input,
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
  let saveTimer = 0;

  const root = el("div", {
    className: `ft-sheet sheet-col ${readOnly ? "ft-readonly" : ""}`,
  });
  const banner = el("p", {
    className: "ft-sheet-banner",
    text: readOnly
      ? "Viewing read-only (not your character). Edits are disabled."
      : judgeMode
        ? "Judge mode — you can edit any sheet. Changes save automatically."
        : "You own this sheet — changes save automatically.",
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
      if (["strength", "constitution", "dexterity", "intelligence", "wisdom", "charisma", "luck", "capacity_mod"].includes(key)) {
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
  const capacityInput = el("input", { type: "number", disabled: "true" });
  const carriedInput = el("input", { type: "number", disabled: "true" });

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

  const classSelect = el("select");
  for (const c of CLASSES) {
    classSelect.append(el("option", { value: c, text: c }));
  }
  classSelect.value = doc.class || "Fighter";
  classSelect.disabled = readOnly;
  classSelect.addEventListener("change", () => {
    doc.class = classSelect.value;
    scheduleSave();
  });

  const titleBar = el("div", { className: "sheet-row sheet-black sheet-pad sheet-title-bar" }, [
    el("div", { className: "sheet-row sheet-pad sheet-title" }, [
      el("h1", { text: "Level" }),
      bindNumber("level", el("input", { type: "number", min: "1", max: "20" })),
      classSelect,
    ]),
    el("div", { className: "sheet-pad" }, [
      el("h1", {}, [
        el("a", {
          href: "https://goo.gl/MhWaoi",
          target: "_blank",
          rel: "noreferrer",
          text: "Freebooters on the Frontier",
        }),
      ]),
    ]),
  ]);

  const nameRow = el("div", { className: "ft-name-row sheet-pad" }, [
    field(
      "Character name",
      bindText("character_name", el("input", { type: "text", maxlength: "64" })),
    ),
  ]);

  const gearList = el("div", { className: "ft-gear-list" });

  function renderGear() {
    gearList.replaceChildren();
    (doc.gear || []).forEach((item, index) => {
      const row = el("div", { className: "ft-gear-row" }, [
        bindGearField(index, "description", el("input", { type: "text", placeholder: "item description" })),
        el("span", { text: "wt." }),
        bindGearField(index, "weight", el("input", { type: "number" })),
        bindGearField(index, "tags", el("input", { type: "text", placeholder: "tags" })),
        el("span", { text: "uses" }),
        bindGearField(index, "uses", el("input", { type: "number" })),
      ]);
      if (!readOnly) {
        const remove = el("button", {
          type: "button",
          className: "ghost-btn",
          text: "×",
          onClick: () => {
            doc.gear.splice(index, 1);
            renderGear();
            refreshDerived();
            scheduleSave();
          },
        });
        row.append(remove);
      }
      gearList.append(row);
    });
  }

  function bindGearField(index, key, input) {
    const item = doc.gear[index];
    input.value =
      item[key] === null || item[key] === undefined ? "" : String(item[key]);
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      if (key === "weight" || key === "uses") {
        const n = input.value === "" ? (key === "uses" ? null : 0) : Number(input.value);
        doc.gear[index][key] = n;
      } else {
        doc.gear[index][key] = input.value;
      }
      refreshDerived();
      scheduleSave();
    });
    return input;
  }

  renderGear();

  const addGear = el("button", {
    type: "button",
    className: "ghost-btn",
    text: "Add gear",
    onClick: () => {
      if (readOnly) return;
      doc.gear.push({ description: "", weight: 0, tags: "", uses: null });
      renderGear();
      scheduleSave();
    },
  });
  if (readOnly) addGear.disabled = true;

  const booty = el("div", { className: "sheet-col sheet-booty sheet-border sheet-pad" }, [
    el("div", { className: "sheet-row" }, [
      el("div", { className: "sheet-pad", style: "flex:2" }, [
        el("span", { className: "sheet-h2", text: "Gear" }),
        gearList,
        addGear,
      ]),
      el("div", { className: "sheet-col sheet-center sheet-pad" }, [
        el("span", { className: "sheet-h2", text: "Silver on Hand" }),
        el("div", { className: "sheet-sack" }, [
          bindNumber("silver_on_hand", el("input", { type: "number", min: "0" })),
        ]),
        el("span", { className: "sheet-h2", text: "Silver in Stash" }),
        el("span", {
          className: "sheet-h3",
          text: "(1 circle = 100sp = 1XP) — enter circles 0–100",
        }),
        bindNumber(
          "silver_in_stash",
          el("input", { type: "number", min: "0", max: "100" }),
        ),
      ]),
    ]),
    el("div", { className: "sheet-row sheet-pad" }, [
      field(
        "Load (capacity mod)",
        bindNumber("capacity_mod", el("input", { type: "number" })),
      ),
      field("Capacity (STR+Load)", capacityInput),
      field("Carried", carriedInput),
    ]),
  ]);

  const notes = el("div", { className: "sheet-row sheet-pad" }, [
    field("Appearance", bindText("appearance", el("textarea", { className: "sheet-notes", rows: "4" }))),
    field("Traits", bindText("traits", el("textarea", { className: "sheet-notes", rows: "4" }))),
    field("Heritage", bindText("heritage", el("textarea", { className: "sheet-notes", rows: "4" }))),
    field("Alignment", bindText("alignment", el("textarea", { className: "sheet-notes", rows: "4" }))),
  ]);

  function abilityBlock(label, scoreKey, modKey) {
    const mod = el("span", {
      className: "sheet-readonly-field",
      text: String(doc[modKey] ?? 0),
    });
    modSpans[modKey] = mod;
    return el("div", { className: "ft-ability" }, [
      el("span", { className: "sheet-h2", text: label }),
      bindNumber(scoreKey, el("input", { type: "number", min: "3", max: "18" })),
      el("span", { text: "mod " }),
      mod,
    ]);
  }

  const combat = el("div", { className: "sheet-row sheet-pad" }, [
    field("Armor", bindNumber("armor", el("input", { type: "number" }))),
    field("HP", bindNumber("hp", el("input", { type: "number" }))),
    field("HP max", bindNumber("hp_max", el("input", { type: "number" }))),
    field("XP", bindNumber("xp", el("input", { type: "number", min: "0", max: "200" }))),
  ]);

  const abilities = el("div", { className: "ft-abilities sheet-pad" }, [
    abilityBlock("STR", "strength", "STR"),
    abilityBlock("CON", "constitution", "CON"),
    abilityBlock("DEX", "dexterity", "DEX"),
    abilityBlock("INT", "intelligence", "INT"),
    abilityBlock("WIS", "wisdom", "WIS"),
    abilityBlock("CHA", "charisma", "CHA"),
    abilityBlock("Luck", "luck", "LUC"),
  ]);

  root.append(
    banner,
    titleBar,
    el("hr"),
    nameRow,
    booty,
    el("hr"),
    notes,
    el("hr"),
    combat,
    abilities,
  );
  mount.append(root);
  refreshDerived();

  return {
    applyDocument(nextDoc) {
      Object.assign(doc, nextDoc);
      // Full re-render keeps UI simple when remote updates arrive.
      renderCharacterSheet({
        mount,
        character: { ...character, document: doc },
        readOnly,
        onChange,
      });
    },
    destroy() {
      window.clearTimeout(saveTimer);
      mount.replaceChildren();
    },
  };
}
