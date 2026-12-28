import { armorFromGear, armorSlot, normalizeEquipment, itemArmor, armorBonusFromTags } from "./armor.js";
import { abilityMod, classResourceMaxes, memorizedSpellLimit, resourceCurrent } from "./class-resources.js";

// The editor can have new scores before the saved derived modifiers update.
function sheetMaxes(doc) {
  return classResourceMaxes({
    level: doc.level,
    advanced_moves: doc.advanced_moves,
    INT: abilityMod(doc.intelligence),
    WIS: abilityMod(doc.wisdom),
  });
}

/**
 * App-bound Freebooters sheet — modern desktop layout (not Roll20 CSS).
 * Single-sheet frame is width-capped so a future dual side-by-side view can
 * place two `.ft-sheet` roots without fields stretching forever.
 */

/** Values match the server's class names (chargen saves "Magic-User"). */
const CLASSES = [
  { value: "Cleric", label: "Cleric" },
  { value: "Fighter", label: "Fighter" },
  { value: "Magic-User", label: "Magic User" },
  { value: "Thief", label: "Thief" },
];

const MARKABLE = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
];

const ABILITY_LABELS = {
  strength: "STR",
  constitution: "CON",
  dexterity: "DEX",
  intelligence: "INT",
  wisdom: "WIS",
  charisma: "CHA",
  luck: "LUCK",
};

const ABILITY_MARK_CAPACITY = 5;

/** Per-character class-feature choices the judge may edit; caps mirror the server. */
const CHOICE_LIST_MOVES = {
  favor_weapon: { field: "favored_weapons", max: 3, label: "Weapon" },
  tricks_of_the_trade: { field: "expertise", max: 5, label: "Expertise" },
};
const MAX_DOMAINS = 2;

const PENCIL_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`;

function cleanChoiceList(values, max) {
  const seen = new Set();
  const out = [];
  for (const raw of values) {
    const value = String(raw ?? "").trim().slice(0, 64);
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function xpThreshold(level) {
  return 5 + 5 * Math.max(1, Math.floor(Number(level) || 1));
}

function namedMemorizedCount(spells, skipIndex = -1) {
  if (!Array.isArray(spells)) return 0;
  let n = 0;
  spells.forEach((spell, index) => {
    if (index === skipIndex) return;
    if (spell?.memorized && String(spell.name || "").trim()) n += 1;
  });
  return n;
}

function clampDocMemorizedSpells(doc) {
  if (!isMagicUserClass(doc.class) || !Array.isArray(doc.spells)) return false;
  const limit = memorizedSpellLimit(doc.level, doc.INT, doc.advanced_moves);
  let kept = 0;
  let changed = false;
  for (const spell of doc.spells) {
    if (!spell?.memorized) continue;
    if (!String(spell.name || "").trim()) continue;
    if (kept < limit) {
      kept += 1;
      continue;
    }
    spell.memorized = false;
    changed = true;
  }
  return changed;
}

function isMagicUserClass(className) {
  return /^magic/i.test(String(className || "").trim());
}

function isClericClass(className) {
  return /^cler/i.test(String(className || "").trim());
}

function isThiefClass(className) {
  return /^thief/i.test(String(className || "").trim());
}

function isFighterClass(className) {
  return /^fight/i.test(String(className || "").trim());
}

/** Dropdown value for a stored class; older sheets saved "Magic User". */
function classOptionValue(className) {
  const raw = String(className || "").trim();
  if (!raw) return "Fighter";
  if (isMagicUserClass(raw)) return "Magic-User";
  if (isClericClass(raw)) return "Cleric";
  if (isThiefClass(raw)) return "Thief";
  if (isFighterClass(raw)) return "Fighter";
  return raw;
}

function formatCurrentMax(current, max) {
  const cur = Math.max(0, Math.floor(Number(current) || 0));
  const cap = Math.max(0, Math.floor(Number(max) || 0));
  return `${cur}/${cap}`;
}

/** Current-only parse: `2` or `2/3`. Max in the field is ignored. */
function parseCurrentOnly(raw) {
  const s = String(raw ?? "").trim();
  const pair = /^(\d+)\/\d+$/.exec(s);
  if (pair) return Number(pair[1]);
  const only = /^(\d+)$/.exec(s);
  if (only) return Number(only[1]);
  return null;
}

/** Judge HP must be two integers with a slash between them, e.g. 9/10. */
function parseJudgeHpPair(raw) {
  const m = /^(\d+)\/(\d+)$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  return { hp: Number(m[1]), hp_max: Number(m[2]) };
}

/** Class Load. Capacity = this + STR. Matches src/characters/document.ts. */
function classLoadBase(className) {
  const n = String(className || "").trim().toLowerCase();
  if (n.startsWith("fight")) return 10;
  if (n.startsWith("cler")) return 8;
  if (n.startsWith("thief")) return 6;
  if (n.startsWith("magic")) return 4;
  return null;
}

function applyCarry(doc) {
  const load = classLoadBase(doc.class);
  if (load != null) doc.capacity_mod = load;
  else if (!Number.isFinite(Number(doc.capacity_mod))) doc.capacity_mod = 0;
  const str = Number(doc.STR);
  doc.capacity = (Number.isFinite(str) ? str : 0) + Number(doc.capacity_mod || 0);
}

/** Heritage field stores "name — ability"; sheet shows name only (abilities → Slice I). */
function heritageDisplayName(raw) {
  const s = String(raw ?? "");
  const sep = " — ";
  const i = s.indexOf(sep);
  return (i >= 0 ? s.slice(0, i) : s).trim();
}

function setHeritageDisplayName(doc, name) {
  const raw = String(doc.heritage ?? "");
  const sep = " — ";
  const i = raw.indexOf(sep);
  const suffix = i >= 0 ? raw.slice(i) : "";
  doc.heritage = `${String(name ?? "").trim()}${suffix}`;
}

function ensureLevelingFields(doc) {
  if (!doc.ability_marks || typeof doc.ability_marks !== "object") {
    doc.ability_marks = {
      strength: 0,
      constitution: 0,
      dexterity: 0,
      intelligence: 0,
      wisdom: 0,
      charisma: 0,
      luck: 0,
    };
  }
  if (!Array.isArray(doc.advanced_moves)) doc.advanced_moves = [];
  if (!Array.isArray(doc.favored_weapons)) doc.favored_weapons = [];
  if (!Array.isArray(doc.expertise)) doc.expertise = [];
  if (!Array.isArray(doc.domains)) doc.domains = [];
  if (typeof doc.deity !== "string") doc.deity = "";
  if (typeof doc.tenet !== "string") doc.tenet = "";
  if (!Array.isArray(doc.spells)) doc.spells = [];
  if (!Number.isFinite(Number(doc.power))) doc.power = 1;
  const maxima = sheetMaxes(doc);
  for (const key of ["favor", "cunning", "mettle"]) {
    if (!Number.isFinite(Number(doc[key]))) doc[key] = maxima[key];
  }
  for (const key of [...MARKABLE, "luck"]) {
    const maxKey = `${key}_max`;
    if (
      doc[maxKey] === undefined ||
      doc[maxKey] === null ||
      doc[maxKey] === "" ||
      !Number.isFinite(Number(doc[maxKey]))
    ) {
      doc[maxKey] = Number(doc[key]) || 10;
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

/** Dead confirm with optional where/how. Resolves null on cancel. */
function askDeathDetails() {
  return new Promise((resolve) => {
    const overlay = el("div", {
      className: "ft-modal-overlay",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Are you sure?",
    });
    const location = el("input", {
      type: "text",
      maxlength: "200",
      className: "ft-input ft-dead-where",
      autocomplete: "off",
    });
    const cause = el("textarea", {
      maxlength: "200",
      rows: "2",
      className: "ft-input ft-textarea ft-dead-how",
    });
    const form = el("form", { className: "ft-modal ft-dead-modal" }, [
      el("h2", { className: "ft-modal-title", text: "Are you sure?" }),
      field("Where", location),
      field("How", cause),
      el("div", { className: "ft-dead-modal-actions" }, [
        el("button", {
          type: "button",
          className: "ghost-btn",
          text: "Cancel",
          onClick: () => finish(null),
        }),
        el("button", {
          type: "submit",
          className: "ghost-btn danger-btn ft-dead-confirm",
          text: "Dead",
        }),
      ]),
    ]);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      finish({ location: location.value.trim(), cause: cause.value.trim() });
    });
    overlay.append(form);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    function onKey(event) {
      if (event.key === "Escape") finish(null);
    }
    function finish(value) {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      resolve(value);
    }
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
    location.focus();
  });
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
  /** Session is judge — Level Up may bypass XP (own sheet or others). */
  isJudge = judgeMode,
  onChange,
  /** Fired after Dead archives the sheet (soft — caller closes tab). */
  onMarkedDead,
  /** Soft sync after specialized writes (xp/marks/stash) — refresh revision. */
  onServerSync,
  /** Called with this sheet's view so a remount replaces the caller's handle. */
  onView,
}) {
  mount.replaceChildren();
  const doc = structuredClone(character.document);
  ensureLevelingFields(doc);
  let saveTimer = 0;
  let levelUpBusy = false;
  /** Player-owned sheets lock class / heritage / hp_max / xp / level; judges edit freely. */
  const playerFieldLock = !isJudge;
  /** @type {Map<string, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>} */
  const fieldInputs = new Map();
  /** @type {HTMLTextAreaElement | null} */
  let heritageInput = null;

  const root = el("div", {
    className: `ft-sheet ${readOnly ? "ft-readonly" : ""}`,
  });

  function currentRevision() {
    return Math.max(1, Math.floor(Number(character.revision) || 1));
  }

  function noteServerCharacter(serverCharacter) {
    if (!serverCharacter) return;
    if (serverCharacter.revision != null) {
      character.revision = serverCharacter.revision;
    }
    onServerSync?.(serverCharacter);
  }

  function scheduleSave() {
    if (readOnly) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(
      () => onChange?.(collect(), { expectedRevision: currentRevision() }),
      350,
    );
  }

  /** Current HP never exceeds max; manual max edits do not auto-raise current. */
  function clampHpFields() {
    const max = Math.max(0, Math.floor(Number(doc.hp_max) || 0));
    let hp = Math.floor(Number(doc.hp) || 0);
    if (!Number.isFinite(hp)) hp = 0;
    doc.hp_max = max;
    doc.hp = Math.max(0, Math.min(hp, max));
  }

  function collect() {
    ensureLevelingFields(doc);
    clampHpFields();
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    doc.armor = armorFromGear(doc.gear);
    doc.STR = abilityMod(doc.strength);
    doc.CON = abilityMod(doc.constitution);
    doc.DEX = abilityMod(doc.dexterity);
    doc.INT = abilityMod(doc.intelligence);
    doc.WIS = abilityMod(doc.wisdom);
    doc.CHA = abilityMod(doc.charisma);
    doc.LUC = abilityMod(doc.luck);
    applyCarry(doc);
    refreshDerived();
    clampDocMemorizedSpells(doc);
    return doc;
  }

  function remount(nextDoc) {
    window.clearTimeout(saveTimer);
    Object.assign(doc, nextDoc);
    // Keep the same character object so a save that lands on this sheet
    // (or the one it replaces) updates the revision the new sheet reads.
    character.document = doc;
    renderCharacterSheet({
      mount,
      character,
      readOnly,
      judgeMode,
      isJudge,
      onChange,
      onMarkedDead,
      onServerSync,
      onView,
    });
  }

  function bindNumber(key, input, { locked = false } = {}) {
    fieldInputs.set(key, input);
    input.value = String(doc[key] ?? "");
    input.disabled = readOnly || locked;
    input.addEventListener("input", () => {
      if (readOnly || locked) return;
      doc[key] = Number(input.value);
      if (
        [
          "strength",
          "constitution",
          "dexterity",
          "intelligence",
          "wisdom",
          "charisma",
          "luck",
          "level",
        ].includes(key)
      ) {
        refreshDerived();
      }
      if (typeof syncAbilityUi === "function") {
        const scoreKey = key.endsWith("_max") ? key.slice(0, -4) : key;
        if ([...MARKABLE, "luck"].includes(scoreKey)) syncAbilityUi(scoreKey);
      }
      scheduleSave();
    });
    return input;
  }

  function bindText(key, input, { locked = false } = {}) {
    fieldInputs.set(key, input);
    input.value = String(doc[key] ?? "");
    input.disabled = readOnly || locked;
    input.addEventListener("input", () => {
      if (readOnly || locked) return;
      doc[key] = input.value;
      scheduleSave();
    });
    return input;
  }

  /**
   * Soft in-place document apply — keep DOM mounted; skip overwriting the
   * focused field so typing is not yanked by remote/WS patches.
   */
  function softApplyDocument(nextDoc, { preserveFocus = true } = {}) {
    if (!nextDoc || typeof nextDoc !== "object") return;
    const active = document.activeElement;
    const hasMarks = Object.prototype.hasOwnProperty.call(
      nextDoc,
      "ability_marks",
    );

    const combinedKeys = new Set([
      "hp",
      "hp_max",
      "favor",
      "cunning",
      "mettle",
      "power",
    ]);
    for (const [key, input] of fieldInputs) {
      if (combinedKeys.has(key)) continue;
      if (nextDoc[key] === undefined) continue;
      // Keep in-progress typing; next save may 409 and refresh cleanly.
      if (preserveFocus && active === input) continue;
      doc[key] = nextDoc[key];
      input.value = String(nextDoc[key] ?? "");
    }
    if (nextDoc.hp !== undefined && Number.isFinite(Number(nextDoc.hp))) {
      doc.hp = Math.max(0, Math.floor(Number(nextDoc.hp)));
    }
    if (nextDoc.hp_max !== undefined && Number.isFinite(Number(nextDoc.hp_max))) {
      doc.hp_max = Math.max(0, Math.floor(Number(nextDoc.hp_max)));
    }

    if (nextDoc.heritage !== undefined) {
      if (!(preserveFocus && heritageInput && active === heritageInput)) {
        doc.heritage = nextDoc.heritage;
        if (heritageInput) {
          heritageInput.value = heritageDisplayName(doc.heritage);
        }
      }
    }

    if (nextDoc.class !== undefined) {
      const classEl = fieldInputs.get("class");
      if (!(preserveFocus && classEl && active === classEl)) {
        doc.class = nextDoc.class;
        if (classEl) classEl.value = classOptionValue(doc.class);
      }
    }

    if (hasMarks && nextDoc.ability_marks && typeof nextDoc.ability_marks === "object") {
      ensureLevelingFields(doc);
      doc.ability_marks = {
        ...doc.ability_marks,
        ...nextDoc.ability_marks,
      };
    }
    for (const key of [...MARKABLE, "luck"]) {
      if (typeof syncAbilityUi === "function") syncAbilityUi(key);
    }

    if (Array.isArray(nextDoc.gear)) {
      const gearFocused = gearList.contains?.(active);
      doc.gear = structuredClone(nextDoc.gear);
      if (!gearFocused || gearList.children.length !== doc.gear.length) renderGear();
      else syncEquipment();
    }

    if (Array.isArray(nextDoc.advanced_moves)) {
      doc.advanced_moves = [...nextDoc.advanced_moves];
    }
    const choicesBefore = choiceFieldsSnapshot(doc);
    if (Array.isArray(nextDoc.favored_weapons)) {
      doc.favored_weapons = [...nextDoc.favored_weapons];
    }
    if (Array.isArray(nextDoc.expertise)) {
      doc.expertise = [...nextDoc.expertise];
    }
    if (Array.isArray(nextDoc.domains)) {
      doc.domains = [...nextDoc.domains];
    }
    if (typeof nextDoc.deity === "string") doc.deity = nextDoc.deity;
    if (typeof nextDoc.tenet === "string") doc.tenet = nextDoc.tenet;
    if (choiceFieldsSnapshot(doc) !== choicesBefore && !editingMoveId) {
      renderAbilitiesList();
    }
    if (Array.isArray(nextDoc.spells)) {
      const spellsFocused = spellList?.contains?.(active);
      doc.spells = structuredClone(nextDoc.spells);
      if (!spellsFocused && typeof renderSpells === "function") renderSpells();
    }
    for (const key of ["power", "favor", "cunning", "mettle"]) {
      if (nextDoc[key] !== undefined && Number.isFinite(Number(nextDoc[key]))) {
        const resourceEl = fieldInputs.get(key);
        if (!(preserveFocus && resourceEl && active === resourceEl)) {
          doc[key] = Math.max(0, Math.floor(Number(nextDoc[key])));
        }
      }
    }

    if (typeof syncStashControls === "function") syncStashControls();
    if (typeof syncXpControls === "function") syncXpControls();
    refreshDerived();
  }

  const modSpans = {};
  const loadModInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
  });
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
  const armorInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
  });

  /** @type {HTMLElement | null} */
  let spellList = null;
  /** @type {(() => void) | null} */
  let renderSpells = null;
  let previousMaxes = sheetMaxes(doc);

  function currentResourceMax(key) {
    return sheetMaxes(doc)[key] ?? 0;
  }

  function syncCombinedFields() {
    const active = document.activeElement;
    const hpEl = fieldInputs.get("hp");
    if (hpEl && active !== hpEl) {
      hpEl.value = formatCurrentMax(doc.hp, doc.hp_max);
    }
    for (const key of ["favor", "cunning", "mettle", "power"]) {
      const input = fieldInputs.get(key);
      if (!input || active === input) continue;
      input.value = formatCurrentMax(doc[key], currentResourceMax(key));
    }
  }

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
    applyCarry(doc);
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    doc.armor = armorFromGear(doc.gear);
    const maxima = classResourceMaxes(doc);
    for (const key of ["favor", "cunning", "mettle", "power"]) {
      const current = Math.max(0, Math.floor(Number(doc[key]) || 0));
      doc[key] = resourceCurrent(key, current, previousMaxes[key], maxima[key]);
    }
    previousMaxes = maxima;
    syncCombinedFields();
    const memorizedClamped = clampDocMemorizedSpells(doc);
    if (memorizedClamped && typeof renderSpells === "function") {
      renderSpells();
    } else if (typeof syncSpellMemorizedUi === "function") {
      syncSpellMemorizedUi();
    }
    loadModInput.value = String(doc.capacity_mod);
    capacityInput.value = String(doc.capacity);
    carriedInput.value = String(doc.carried);
    armorInput.value = String(doc.armor);
  }

  const classSelect = el("select", { className: "ft-input ft-input-select" });
  for (const c of CLASSES) {
    classSelect.append(el("option", { value: c.value, text: c.label }));
  }
  classSelect.value = classOptionValue(doc.class);
  classSelect.disabled = readOnly || playerFieldLock;
  fieldInputs.set("class", classSelect);
  classSelect.addEventListener("change", () => {
    if (readOnly || playerFieldLock) return;
    doc.class = classSelect.value;
    onChange?.(collect(), { expectedRevision: currentRevision() });
    // Class change reshapes playbook UI — full remount is intentional here.
    remount(doc);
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
          { locked: playerFieldLock },
        ),
        "ft-field-compact",
      ),
      field("Class", classSelect, "ft-field-class"),
    ]),
    banner,
  ]);

  const xpInput = bindNumber(
    "xp",
    el("input", {
      type: "number",
      className: "ft-input ft-input-num",
      min: "0",
      max: "300",
    }),
  );
  const xpCurrentValue = el("span", {
    className: "ft-xp-current-value",
    text: String(doc.xp ?? 0),
  });
  const xpCurrent = el("div", { className: "ft-xp-current" }, [
    el("span", { className: "ft-xp-current-label", text: "Current XP" }),
    isJudge && !readOnly ? xpInput : xpCurrentValue,
  ]);
  const levelUpBtn = el("button", {
    type: "button",
    className: "ft-btn ft-level-up-btn",
    text: "Level Up",
    onClick: () => openLevelUpPanel(),
  });

  function syncXpControls() {
    const threshold = xpThreshold(doc.level);
    const belowCap = Number(doc.level) < 20;
    const canLevel = Number(doc.xp) > threshold && belowCap;
    xpInput.value = String(doc.xp ?? 0);
    xpCurrentValue.textContent = String(doc.xp ?? 0);
    if (!readOnly) {
      levelUpBtn.disabled = !(canLevel || (!!isJudge && belowCap));
    }
  }

  let xpBusy = false;

  const markXpBtn = el("button", {
    type: "button",
    className: "ghost-btn",
    text: "Mark XP",
  });

  async function awardXpDelta(delta = 1) {
    if (readOnly || xpBusy) return;
    xpBusy = true;
    markXpBtn.disabled = true;
    const prev = Math.floor(Number(doc.xp) || 0);
    // Optimistic in-place bump — do not remount the sheet.
    doc.xp = Math.max(0, Math.min(300, prev + delta));
    syncXpControls();
    try {
      const res = await fetch(`/api/characters/${character.id}/xp`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delta,
          expectedRevision: currentRevision(),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.character) {
        softApplyDocument(data.character.document ?? {}, {
          preserveFocus: true,
        });
        noteServerCharacter(data.character);
        throw new Error(data.error || "conflict");
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const serverXp = Math.floor(Number(data.character?.document?.xp));
      if (Number.isFinite(serverXp)) {
        doc.xp = serverXp;
        syncXpControls();
      }
      noteServerCharacter(data.character);
    } catch (err) {
      console.error("award xp failed", err);
      if (String(err?.message || err) !== "conflict") {
        doc.xp = prev;
        syncXpControls();
      }
    } finally {
      xpBusy = false;
      if (!readOnly) markXpBtn.disabled = false;
    }
  }

  // XP is locked on player PATCH — owners/judges use POST /xp.
  markXpBtn.addEventListener("click", () => {
    void awardXpDelta(1);
  });
  if (readOnly) {
    markXpBtn.disabled = true;
    levelUpBtn.disabled = true;
  }
  xpInput.addEventListener("input", () => {
    syncXpControls();
  });
  syncXpControls();

  // Current XP left of Mark XP; no Level Up explainer text.
  const xpActions = [xpCurrent, markXpBtn, levelUpBtn];

  function bindCurrentOnly(key, input) {
    function applyCurrent(current) {
      const max = currentResourceMax(key);
      doc[key] = resourceCurrent(key, current, max, max);
    }
    fieldInputs.set(key, input);
    input.value = formatCurrentMax(doc[key], currentResourceMax(key));
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      if (readOnly) return;
      const current = parseCurrentOnly(input.value);
      if (current == null) return;
      applyCurrent(current);
      scheduleSave();
    });
    input.addEventListener("blur", () => {
      if (!readOnly) {
        const current = parseCurrentOnly(input.value);
        if (current != null) {
          applyCurrent(current);
          scheduleSave();
        }
      }
      input.value = formatCurrentMax(doc[key], currentResourceMax(key));
    });
    return input;
  }

  const hpInput = el("input", {
    type: "text",
    inputmode: "numeric",
    className: "ft-input ft-input-num ft-input-pair",
    "aria-label": "HP",
  });
  fieldInputs.set("hp", hpInput);
  fieldInputs.set("hp_max", hpInput);
  hpInput.value = formatCurrentMax(doc.hp, doc.hp_max);
  hpInput.disabled = readOnly;
  if (isJudge) {
    const commitJudgeHp = () => {
      if (readOnly) {
        hpInput.value = formatCurrentMax(doc.hp, doc.hp_max);
        return;
      }
      const pair = parseJudgeHpPair(hpInput.value);
      if (!pair) {
        hpInput.value = formatCurrentMax(doc.hp, doc.hp_max);
        return;
      }
      doc.hp_max = pair.hp_max;
      doc.hp = pair.hp;
      clampHpFields();
      hpInput.value = formatCurrentMax(doc.hp, doc.hp_max);
      scheduleSave();
    };
    hpInput.addEventListener("change", commitJudgeHp);
    hpInput.addEventListener("blur", commitJudgeHp);
  } else {
    hpInput.addEventListener("input", () => {
      if (readOnly) return;
      const current = parseCurrentOnly(hpInput.value);
      if (current == null) return;
      doc.hp = current;
      clampHpFields();
      scheduleSave();
    });
    hpInput.addEventListener("blur", () => {
      if (!readOnly) {
        const current = parseCurrentOnly(hpInput.value);
        if (current != null) {
          doc.hp = current;
          clampHpFields();
          scheduleSave();
        }
      }
      hpInput.value = formatCurrentMax(doc.hp, doc.hp_max);
    });
  }

  const favorInput = bindCurrentOnly(
    "favor",
    el("input", {
      type: "text",
      inputmode: "numeric",
      className: "ft-input ft-input-num ft-input-pair",
      "aria-label": "Favor",
    }),
  );
  const cunningInput = bindCurrentOnly(
    "cunning",
    el("input", {
      type: "text",
      inputmode: "numeric",
      className: "ft-input ft-input-num ft-input-pair",
      "aria-label": "Cunning",
    }),
  );
  const mettleInput = bindCurrentOnly(
    "mettle",
    el("input", {
      type: "text",
      inputmode: "numeric",
      className: "ft-input ft-input-num ft-input-pair",
      "aria-label": "mettle",
    }),
  );
  const powerInput = bindCurrentOnly(
    "power",
    el("input", {
      type: "text",
      inputmode: "numeric",
      className: "ft-input ft-input-num ft-input-pair",
      "aria-label": "Power",
    }),
  );

  const classResourceField = isClericClass(doc.class)
    ? field("Favor", favorInput, "ft-field-stat")
    : isThiefClass(doc.class)
      ? field("Cunning", cunningInput, "ft-field-stat")
      : isFighterClass(doc.class)
        ? field("mettle", mettleInput, "ft-field-stat")
        : isMagicUserClass(doc.class)
          ? field("Power", powerInput, "ft-field-stat")
          : null;

  // 2. Vitals (combat-facing) — armor is derived from gear tag statistics.
  armorInput.value = String(doc.armor ?? 0);
  const vitalsFields = [
    field("HP", hpInput, "ft-field-stat"),
    field("Armor", armorInput, "ft-field-stat"),
  ];
  if (classResourceField) vitalsFields.push(classResourceField);
  const vitals = section("Vitals", "ft-section-vitals", [
    el("div", { className: "ft-vitals-grid" }, vitalsFields),
    el("div", { className: "ft-xp-actions" }, xpActions),
  ]);

  let marksBusy = false;

  /** @type {Record<string, { boxes: HTMLInputElement[]; perm: HTMLInputElement; temp: HTMLInputElement; markBtn: HTMLButtonElement; row: HTMLElement }>} */
  const abilityUi = {};

  function getMarkCount(scoreKey) {
    return Math.max(
      0,
      Math.min(
        ABILITY_MARK_CAPACITY,
        Math.floor(Number(doc.ability_marks?.[scoreKey]) || 0),
      ),
    );
  }

  function abilityAtCap(scoreKey) {
    const maxKey = `${scoreKey}_max`;
    const perm = Math.floor(Number(doc[maxKey]) || 0);
    const temp = Math.floor(Number(doc[scoreKey]) || 0);
    return perm >= 18 || temp >= 18;
  }

  function marksLocked(scoreKey) {
    return readOnly || abilityAtCap(scoreKey);
  }

  function applyLocalMarkCount(scoreKey, nextCount, { raiseOnFill }) {
    ensureLevelingFields(doc);
    const target = Math.max(
      0,
      Math.min(ABILITY_MARK_CAPACITY, Math.floor(Number(nextCount) || 0)),
    );
    if (raiseOnFill && target >= ABILITY_MARK_CAPACITY) {
      const maxKey = `${scoreKey}_max`;
      const oldMax = Math.floor(Number(doc[maxKey]) || 0);
      doc[maxKey] = Math.min(18, oldMax + 1);
      doc.ability_marks[scoreKey] = 0;
      doc[scoreKey] = Math.min(18, Math.floor(Number(doc[scoreKey]) || 0) + 1);
    } else {
      doc.ability_marks[scoreKey] = target;
    }
  }

  function syncAbilityUi(scoreKey) {
    const ui = abilityUi[scoreKey];
    if (!ui) return;
    const marks = getMarkCount(scoreKey);
    const maxKey = `${scoreKey}_max`;
    const locked = marksLocked(scoreKey);
    const judgeEdit = !!isJudge && !readOnly && !abilityAtCap(scoreKey);
    ui.row.setAttribute(
      "aria-label",
      `${ABILITY_LABELS[scoreKey] || scoreKey} marks ${marks}/${ABILITY_MARK_CAPACITY}`,
    );
    ui.boxes.forEach((box, idx) => {
      box.checked = idx < marks;
      box.disabled = !judgeEdit;
      box.classList.toggle("ft-mark-editable", judgeEdit);
      box.classList.toggle("ft-mark-capped", abilityAtCap(scoreKey));
      if (judgeEdit) {
        box.removeAttribute("aria-hidden");
        box.tabIndex = 0;
      } else {
        box.setAttribute("aria-hidden", "true");
        box.tabIndex = -1;
      }
    });
    if (document.activeElement !== ui.perm) {
      ui.perm.value = String(doc[maxKey] ?? "");
    }
    if (document.activeElement !== ui.temp) {
      ui.temp.value = String(doc[scoreKey] ?? "");
    }
    ui.markBtn.disabled = locked;
    refreshDerived();
  }

  function marksRow(scoreKey) {
    const marks = getMarkCount(scoreKey);
    const boxes = [];
    const judgeEdit = !!isJudge && !readOnly && !abilityAtCap(scoreKey);
    const row = el("div", {
      className: "ft-marks",
      role: "group",
      "aria-label": `${ABILITY_LABELS[scoreKey] || scoreKey} marks ${marks}/${ABILITY_MARK_CAPACITY}`,
    });
    for (let i = 1; i <= ABILITY_MARK_CAPACITY; i++) {
      const box = el("input", {
        type: "checkbox",
        className: judgeEdit ? "ft-mark ft-mark-editable" : "ft-mark",
        disabled: judgeEdit ? undefined : "true",
        "aria-hidden": judgeEdit ? undefined : "true",
        tabindex: judgeEdit ? "0" : "-1",
        "aria-label": judgeEdit
          ? `${ABILITY_LABELS[scoreKey] || scoreKey} mark ${i}`
          : undefined,
      });
      box.checked = i <= marks;
      if (judgeEdit) {
        const markIndex = i;
        box.addEventListener("change", () => {
          const nextCount = box.checked ? markIndex : markIndex - 1;
          void persistAbilityMarkCount(scoreKey, nextCount);
        });
      }
      boxes.push(box);
      row.append(box);
    }
    return { row, boxes };
  }

  function syncAllAbilityUi() {
    for (const key of [...MARKABLE, "luck"]) syncAbilityUi(key);
  }

  async function persistAbilityMarkCount(ability, nextCount) {
    if (readOnly || marksBusy || abilityAtCap(ability)) {
      syncAbilityUi(ability);
      return;
    }
    marksBusy = true;

    const snapshot = {
      marks: getMarkCount(ability),
      perm: Number(doc[`${ability}_max`]),
      temp: Number(doc[ability]),
    };
    const raiseOnFill = !isJudge;
    const count = Math.max(
      0,
      Math.min(ABILITY_MARK_CAPACITY, Math.floor(Number(nextCount) || 0)),
    );
    applyLocalMarkCount(ability, count, { raiseOnFill });
    syncAbilityUi(ability);

    try {
      const res = await fetch(
        `/api/characters/${character.id}/ability-marks`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ability,
            count,
            expectedRevision: currentRevision(),
          }),
        },
      );
      const data = await res.json();
      if (res.status === 409 && data.character) {
        softApplyDocument(data.character.document ?? {}, {
          preserveFocus: true,
        });
        noteServerCharacter(data.character);
        throw new Error("conflict");
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const serverDoc = data.character?.document;
      if (serverDoc) {
        ensureLevelingFields(serverDoc);
        doc.ability_marks[ability] = serverDoc.ability_marks?.[ability] ?? 0;
        doc[`${ability}_max`] = serverDoc[`${ability}_max`];
        doc[ability] = serverDoc[ability];
        for (const key of ["favor", "cunning", "mettle", "power"]) {
          if (Number.isFinite(Number(serverDoc[key]))) {
            doc[key] = Math.max(0, Math.floor(Number(serverDoc[key])));
            const resourceEl = fieldInputs.get(key);
            if (resourceEl && document.activeElement !== resourceEl) {
              resourceEl.value = formatCurrentMax(
                doc[key],
                currentResourceMax(key),
              );
            }
          }
        }
        syncAbilityUi(ability);
      }
      noteServerCharacter(data.character);
    } catch (err) {
      console.error("ability marks failed", err);
      if (String(err?.message || err) !== "conflict") {
        doc.ability_marks[ability] = snapshot.marks;
        doc[`${ability}_max`] = snapshot.perm;
        doc[ability] = snapshot.temp;
        syncAbilityUi(ability);
      }
    } finally {
      marksBusy = false;
      syncAllAbilityUi();
    }
  }

  async function persistAbilityMark(ability) {
    if (readOnly || marksBusy || abilityAtCap(ability)) return;
    const current = getMarkCount(ability);
    const nextCount = Math.min(ABILITY_MARK_CAPACITY, current + 1);
    await persistAbilityMarkCount(ability, nextCount);
  }

  function abilityBlock(label, scoreKey, modKey) {
    const maxKey = `${scoreKey}_max`;
    const mod = el("span", {
      className: "ft-mod",
      text: String(doc[modKey] ?? 0),
    });
    modSpans[modKey] = mod;
    const { row, boxes } = marksRow(scoreKey);
    const permInput = bindNumber(
      maxKey,
      el("input", {
        type: "number",
        className: "ft-input ft-input-num",
        min: "3",
        max: "18",
        "aria-label": `${label} permanent`,
      }),
    );
    const tempInput = bindNumber(
      scoreKey,
      el("input", {
        type: "number",
        className: "ft-input ft-input-num",
        min: "-6",
        max: "18",
        "aria-label": `${label} temporary`,
      }),
    );
    const markBtn = el("button", {
      type: "button",
      className: "ghost-btn ft-mark-btn",
      text: "Mark",
      "aria-label": `Mark ${label}`,
      disabled: marksLocked(scoreKey) ? "true" : undefined,
      onClick: () => {
        void persistAbilityMark(scoreKey);
      },
    });
    abilityUi[scoreKey] = {
      boxes,
      perm: permInput,
      temp: tempInput,
      markBtn,
      row,
    };
    return el("div", { className: "ft-ability" }, [
      el("div", { className: "ft-ability-heading" }, [
        el("span", { className: "ft-ability-name", text: label }),
        markBtn,
      ]),
      row,
      el("div", { className: "ft-ability-scores" }, [
        el("label", { className: "ft-ability-slot" }, [
          el("span", { className: "ft-ability-slot-label", text: "perm" }),
          permInput,
        ]),
        el("label", { className: "ft-ability-slot" }, [
          el("span", { className: "ft-ability-slot-label", text: "temp" }),
          tempInput,
        ]),
      ]),
      el("span", { className: "ft-mod-wrap" }, [
        el("span", { className: "ft-mod-label", text: "mod" }),
        mod,
      ]),
    ]);
  }

  // 3. Ability scores (STR…LUCK) + mark checkboxes (judge-editable)
  const abilityScores = section("Ability Scores", "ft-section-abilities", [
    el("div", { className: "ft-abilities" }, [
      abilityBlock("STR", "strength", "STR"),
      abilityBlock("CON", "constitution", "CON"),
      abilityBlock("DEX", "dexterity", "DEX"),
      abilityBlock("INT", "intelligence", "INT"),
      abilityBlock("WIS", "wisdom", "WIS"),
      abilityBlock("CHA", "charisma", "CHA"),
      abilityBlock("LUCK", "luck", "LUC"),
    ]),
  ]);
  syncAllAbilityUi();

  // 4. Unified Abilities: class defaults + heritage + gained advanced only
  const abilitiesList = el("div", { className: "ft-moves-list ft-abilities-list" });
  const abilitiesStatus = el("p", {
    className: "ft-hint",
    text: "",
    hidden: "true",
  });

  function choiceListForMove(moveId) {
    if (moveId === "favor_weapon") {
      return Array.isArray(doc.favored_weapons) ? doc.favored_weapons : [];
    }
    if (moveId === "tricks_of_the_trade") {
      return Array.isArray(doc.expertise) ? doc.expertise : [];
    }
    if (moveId === "disciple") {
      const bits = [];
      if (doc.deity) bits.push(doc.deity);
      if (Array.isArray(doc.domains) && doc.domains.length) {
        bits.push(doc.domains.join(" / "));
      }
      if (doc.tenet) bits.push(doc.tenet);
      return bits;
    }
    if (moveId === "spellcaster") {
      return Array.isArray(doc.spells)
        ? doc.spells.map((s) => s.name).filter(Boolean)
        : [];
    }
    return [];
  }

  /** Judge-only: edit per-character choices behind a class move (never the move text). */
  const canEditChoices = !!isJudge && !readOnly;
  /** @type {null | { starting: any[], heritage: any, gainedAdvanced: any[], choiceOptions: Record<string, string[]> }} */
  let abilitiesCatalog = null;
  /** @type {string | null} */
  let editingMoveId = null;

  function isChoiceEditableMove(moveId) {
    return moveId in CHOICE_LIST_MOVES || moveId === "disciple";
  }

  function choiceFieldsSnapshot(source) {
    return JSON.stringify([
      source.favored_weapons,
      source.expertise,
      source.deity,
      source.domains,
      source.tenet,
    ]);
  }

  function saveMoveChoices(moveId, values) {
    if (!canEditChoices) return;
    const listMove = CHOICE_LIST_MOVES[moveId];
    if (listMove) {
      doc[listMove.field] = cleanChoiceList(values.list, listMove.max);
    } else if (moveId === "disciple") {
      doc.deity = String(values.deity ?? "").trim().slice(0, 80);
      doc.domains = cleanChoiceList(values.domains, MAX_DOMAINS);
      doc.tenet = String(values.tenet ?? "").trim().slice(0, 120);
    }
    editingMoveId = null;
    window.clearTimeout(saveTimer);
    onChange?.(collect(), { expectedRevision: currentRevision() });
    renderAbilitiesList();
  }

  function cancelMoveChoices() {
    editingMoveId = null;
    renderAbilitiesList();
  }

  function choiceEditorKeys(event, save) {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelMoveChoices();
    }
  }

  function choiceEditorActions(save, leading = []) {
    return el("div", { className: "ft-choice-actions" }, [
      ...leading,
      el("button", {
        type: "button",
        className: "ghost-btn ft-choice-save",
        text: "Save",
        onClick: save,
      }),
      el("button", {
        type: "button",
        className: "ghost-btn",
        text: "Cancel",
        onClick: cancelMoveChoices,
      }),
    ]);
  }

  function choiceListEditor(move) {
    const { field: docField, max, label } = CHOICE_LIST_MOVES[move.id];
    const options = abilitiesCatalog?.choiceOptions?.[move.id] ?? [];
    const listId = `ft-choice-options-${character.id}-${move.id}`;
    const draft = [...(Array.isArray(doc[docField]) ? doc[docField] : [])];
    if (!draft.length) draft.push("");
    const rows = el("div", { className: "ft-choice-rows" });
    const wrap = el("div", { className: "ft-choice-editor" });
    const save = () => saveMoveChoices(move.id, { list: draft });

    const addBtn = el("button", {
      type: "button",
      className: "ghost-btn ft-choice-add",
      text: "Add",
      onClick: () => {
        if (draft.length >= max) return;
        draft.push("");
        renderRows();
        rows.querySelector(".ft-choice-row:last-child input")?.focus();
      },
    });

    function renderRows() {
      rows.replaceChildren();
      draft.forEach((value, index) => {
        const input = el("input", {
          type: "text",
          className: "ft-input ft-choice-input",
          maxlength: "64",
          list: options.length ? listId : undefined,
          "aria-label": `${label} ${index + 1}`,
        });
        input.value = value;
        input.addEventListener("input", () => {
          draft[index] = input.value;
        });
        input.addEventListener("keydown", (e) => choiceEditorKeys(e, save));
        rows.append(
          el("div", { className: "ft-choice-row" }, [
            input,
            el("button", {
              type: "button",
              className: "ghost-btn ft-choice-remove",
              text: "×",
              "aria-label": `Remove ${label.toLowerCase()} ${index + 1}`,
              onClick: () => {
                draft.splice(index, 1);
                renderRows();
              },
            }),
          ]),
        );
      });
      addBtn.hidden = draft.length >= max;
    }
    renderRows();

    wrap.append(
      rows,
      options.length
        ? el(
            "datalist",
            { id: listId },
            options.map((o) => el("option", { value: o })),
          )
        : null,
      choiceEditorActions(save, [addBtn]),
    );
    return wrap;
  }

  function discipleEditor() {
    const deity = el("input", {
      type: "text",
      className: "ft-input ft-choice-input",
      maxlength: "80",
    });
    deity.value = doc.deity || "";
    const domains = [0, 1].map((i) => {
      const input = el("input", {
        type: "text",
        className: "ft-input ft-choice-input",
        maxlength: "64",
        "aria-label": `Domain ${i + 1}`,
      });
      input.value = (Array.isArray(doc.domains) ? doc.domains[i] : "") || "";
      return input;
    });
    const tenet = el("input", {
      type: "text",
      className: "ft-input ft-choice-input",
      maxlength: "120",
    });
    tenet.value = doc.tenet || "";
    const save = () =>
      saveMoveChoices("disciple", {
        deity: deity.value,
        domains: domains.map((d) => d.value),
        tenet: tenet.value,
      });
    for (const input of [deity, ...domains, tenet]) {
      input.addEventListener("keydown", (e) => choiceEditorKeys(e, save));
    }
    return el("div", { className: "ft-choice-editor" }, [
      field("Deity", deity),
      el("div", { className: "ft-field" }, [
        el("span", { className: "ft-label", text: "Domains" }),
        el("div", { className: "ft-choice-row" }, domains),
      ]),
      field("Tenet", tenet),
      choiceEditorActions(save),
    ]);
  }

  function moveCard(move, kindLabel, { open = false } = {}) {
    const picks = choiceListForMove(move.id);
    const editing = canEditChoices && editingMoveId === move.id;
    const editBtn =
      canEditChoices && isChoiceEditableMove(move.id) && !editing
        ? el("button", {
            type: "button",
            className: "ghost-btn icon-btn ft-move-edit",
            "aria-label": `Edit ${move.name}`,
            title: `Edit ${move.name}`,
            onClick: (event) => {
              event.preventDefault();
              event.stopPropagation();
              editingMoveId = move.id;
              renderAbilitiesList();
            },
          })
        : null;
    if (editBtn) editBtn.innerHTML = PENCIL_SVG;

    let choiceBody = null;
    if (editing) {
      choiceBody =
        move.id === "disciple" ? discipleEditor() : choiceListEditor(move);
    } else if (picks.length) {
      choiceBody = el("ul", { className: "ft-move-choice-list" }, [
        ...picks.map((p) => el("li", { text: p })),
      ]);
    }

    const card = el(
      "details",
      { className: `ft-move is-${kindLabel}`, "data-move-id": move.id },
      [
        el("summary", {}, [
          el("span", {
            className: "ft-move-kind",
            text: kindLabel,
          }),
          el("span", {
            className: "ft-move-name",
            text: move.name,
          }),
          picks.length
            ? el("span", {
                className: "ft-move-picks",
                text: picks.join(", "),
              })
            : null,
          move.prerequisite
            ? el("span", {
                className: "ft-move-prereq",
                text: formatPrereq(move.prerequisite),
              })
            : null,
          editBtn,
        ]),
        el("p", { className: "ft-move-text", text: move.text }),
        choiceBody,
      ],
    );
    if (open || editing) card.open = true;
    return card;
  }

  function renderAbilitiesList() {
    if (!abilitiesCatalog) return;
    const openIds = new Set(
      [...abilitiesList.querySelectorAll("details.ft-move[open]")].map((d) =>
        d.getAttribute("data-move-id"),
      ),
    );
    const { starting, heritage, gainedAdvanced } = abilitiesCatalog;
    const card = (move, kind) =>
      moveCard(move, kind, { open: openIds.has(move.id) });
    abilitiesList.replaceChildren(
      ...starting.map((move) => card(move, "class")),
      ...(heritage ? [card(heritage, "heritage")] : []),
      ...gainedAdvanced.map((move) => card(move, "advanced")),
    );
    abilitiesList
      .querySelector(".ft-choice-editor input")
      ?.focus({ preventScroll: true });
  }

  async function loadAbilitiesCatalog() {
    try {
      const gained = (doc.advanced_moves || []).join(",");
      const qs = new URLSearchParams({
        class: doc.class || "",
        heritage: doc.heritage || "",
        gained,
      });
      const res = await fetch(`/api/playbooks/abilities?${qs}`, {
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      abilitiesCatalog = {
        starting: data.starting || [],
        heritage: data.heritage || null,
        gainedAdvanced: data.gainedAdvanced || [],
        choiceOptions: data.choiceOptions || {},
      };
      renderAbilitiesList();

      abilitiesStatus.hidden = true;
      abilitiesStatus.textContent = "";
    } catch (err) {
      abilitiesStatus.hidden = false;
      abilitiesStatus.textContent = `Could not load abilities: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
  }

  function formatPrereq(pre) {
    const bits = [];
    if (pre.minLevel) bits.push(`lv ${pre.minLevel}+`);
    if (pre.minMod) {
      for (const [k, v] of Object.entries(pre.minMod)) {
        bits.push(`${ABILITY_LABELS[k] || k} +${v}`);
      }
    }
    if (pre.alignments?.length) bits.push(pre.alignments.join("/"));
    return bits.length ? `[${bits.join("; ")}]` : "";
  }

  const abilities = section("Abilities", "ft-section-moves", [
    abilitiesStatus,
    abilitiesList,
  ]);
  void loadAbilitiesCatalog();

  // Magic-User Spells section. Power lives on the vitals row.
  spellList = el("div", { className: "ft-spell-list" });

  renderSpells = function renderSpellsFn() {
    spellList.replaceChildren();
    if (!Array.isArray(doc.spells)) doc.spells = [];
    clampDocMemorizedSpells(doc);
    const memLimit = memorizedSpellLimit(doc.level, doc.INT, doc.advanced_moves);
    const memCount = namedMemorizedCount(doc.spells);
    doc.spells.forEach((spell, index) => {
      const mem = el("input", {
        type: "checkbox",
        className: "ft-spell-memorized",
        "aria-label": "Memorized",
      });
      mem.checked = Boolean(spell.memorized);
      const named = Boolean(String(spell.name || "").trim());
      mem.disabled =
        readOnly || (!mem.checked && named && memCount >= memLimit);
      mem.addEventListener("change", () => {
        if (readOnly) return;
        if (mem.checked) {
          const namedNow = Boolean(String(doc.spells[index].name || "").trim());
          const others = namedMemorizedCount(doc.spells, index);
          const limit = memorizedSpellLimit(
            doc.level,
            doc.INT,
            doc.advanced_moves,
          );
          if (namedNow && others >= limit) {
            mem.checked = false;
            return;
          }
        }
        doc.spells[index].memorized = mem.checked;
        syncSpellMemorizedUi();
        scheduleSave();
      });
      const nameInput = el("input", {
        type: "text",
        className: "ft-input ft-spell-name",
        maxlength: "80",
        placeholder: "Spell name",
        "aria-label": "Spell name",
      });
      nameInput.value = String(spell.name || "");
      nameInput.disabled = readOnly;
      nameInput.addEventListener("input", () => {
        if (readOnly) return;
        doc.spells[index].name = nameInput.value;
        clampDocMemorizedSpells(doc);
        syncSpellMemorizedUi();
        scheduleSave();
        void loadAbilitiesCatalog();
      });
      const row = el("div", { className: "ft-spell-row" }, [
        el("label", { className: "ft-spell-mem-label" }, [
          mem,
          el("span", { text: "Mem" }),
        ]),
        nameInput,
      ]);
      if (!readOnly) {
        row.append(
          el("button", {
            type: "button",
            className: "ghost-btn ft-spell-remove",
            text: "×",
            "aria-label": "Remove spell",
            onClick: () => {
              doc.spells.splice(index, 1);
              renderSpells();
              scheduleSave();
              void loadAbilitiesCatalog();
            },
          }),
        );
      }
      spellList.append(row);
    });
  };
  function syncSpellMemorizedUi() {
    if (!spellList) return;
    clampDocMemorizedSpells(doc);
    const memLimit = memorizedSpellLimit(doc.level, doc.INT, doc.advanced_moves);
    const memCount = namedMemorizedCount(doc.spells);
    const boxes = spellList.querySelectorAll(".ft-spell-memorized");
    boxes.forEach((box, index) => {
      const spell = doc.spells[index];
      if (!spell) return;
      box.checked = Boolean(spell.memorized);
      const named = Boolean(String(spell.name || "").trim());
      box.disabled =
        readOnly || (!box.checked && named && memCount >= memLimit);
    });
  }
  renderSpells();

  const addSpell = el("button", {
    type: "button",
    className: "ghost-btn ft-add-spell",
    text: "Add spell",
    onClick: () => {
      if (readOnly) return;
      if (!Array.isArray(doc.spells)) doc.spells = [];
      const atLimit =
        namedMemorizedCount(doc.spells) >=
        memorizedSpellLimit(doc.level, doc.INT, doc.advanced_moves);
      doc.spells.push({ name: "", memorized: !atLimit });
      renderSpells();
      scheduleSave();
    },
  });
  if (readOnly) addSpell.disabled = true;

  const spellsSection = section("Spells", "ft-section-spells", [
    spellList,
    addSpell,
  ]);
  if (!isMagicUserClass(doc.class)) {
    spellsSection.hidden = true;
  }

  const levelUpPanel = el("div", {
    className: "ft-level-up-panel",
    hidden: "true",
  });

  async function openLevelUpPanel() {
    if (readOnly || levelUpBusy) return;
    levelUpPanel.hidden = false;
    levelUpPanel.replaceChildren(
      el("p", { className: "ft-hint", text: "Checking Level Up…" }),
    );
    try {
      const res = await fetch(`/api/characters/${character.id}/level-up`, {
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok || !data.eligible) {
        levelUpPanel.replaceChildren(
          el("p", {
            className: "ft-hint",
            text: data.error
              ? `Cannot level up (${data.error}).`
              : `Need XP greater than ${
                  data.threshold ?? xpThreshold(doc.level)
                }.`,
          }),
          el("button", {
            type: "button",
            className: "ghost-btn",
            text: "Close",
            onClick: () => {
              levelUpPanel.hidden = true;
            },
          }),
        );
        return;
      }
      renderLevelUpForm(data);
    } catch (err) {
      levelUpPanel.replaceChildren(
        el("p", {
          className: "ft-hint",
          text: `Level Up failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        }),
      );
    }
  }

  function renderLevelUpForm(data) {
    const nextLevel = data.nextLevel;
    const kind = data.kind;
    const title = el("h3", {
      className: "ft-level-up-title",
      text: `Level Up → ${nextLevel} (${kind})`,
    });

    const formBody = el("div", { className: "ft-level-up-form" });
    /** @type {string[]} */
    let selectedAbilities = [];
    /** @type {string | null} */
    let selectedMove = null;
    /** @type {string | null} */
    let selectedChoice = null;
    /** @type {Set<string>} */
    const choiceBackedIds = new Set();

    if (kind === "even") {
      for (const key of data.markableAbilities || MARKABLE) {
        const box = el("label", { className: "ft-level-up-option" }, [
          el("input", {
            type: "checkbox",
            value: key,
            onChange: (ev) => {
              const checked = ev.target.checked;
              if (checked) {
                if (selectedAbilities.length >= 2) {
                  ev.target.checked = false;
                  return;
                }
                selectedAbilities = [...selectedAbilities, key];
              } else {
                selectedAbilities = selectedAbilities.filter((a) => a !== key);
              }
            },
          }),
          el("span", { text: ABILITY_LABELS[key] || key }),
        ]);
        formBody.append(box);
      }
    } else {
      const moves = (data.moves || []).filter((m) => m.eligible);
      const choicePop = el("div", {
        className: "ft-level-up-choice-pop",
        hidden: "true",
      });
      /** @type {HTMLElement | null} */
      let choiceHost = null;

      function hideChoicePop() {
        selectedChoice = null;
        choicePop.hidden = true;
        choicePop.replaceChildren();
        if (choicePop.parentElement) choicePop.remove();
        choiceHost = null;
      }

      function showChoicePop(move, host) {
        const options = Array.isArray(move.choices) ? move.choices : [];
        choicePop.replaceChildren();
        selectedChoice = null;
        if (!options.length) {
          hideChoicePop();
          return;
        }
        const list = el("div", { className: "ft-level-up-choice-list" });
        for (const opt of options) {
          list.append(
            el("label", { className: "ft-level-up-choice-option" }, [
              el("input", {
                type: "radio",
                name: "ft-move-choice",
                value: opt,
                onChange: () => {
                  selectedChoice = opt;
                },
              }),
              el("span", { text: opt }),
            ]),
          );
        }
        choicePop.append(list);
        if (choiceHost !== host) {
          if (choicePop.parentElement) choicePop.remove();
          host.append(choicePop);
          choiceHost = host;
        }
        choicePop.hidden = false;
      }

      if (!moves.length) {
        formBody.append(
          el("p", {
            className: "ft-hint",
            text: "No eligible Advanced Moves (check prerequisites / already taken).",
          }),
        );
      }
      for (const move of moves) {
        if (move.choiceBacked) choiceBackedIds.add(move.id);
        const row = el(
          "label",
          { className: "ft-level-up-option ft-level-up-move" },
          [
            el("input", {
              type: "radio",
              name: "ft-adv-move",
              value: move.id,
              onChange: () => {
                selectedMove = move.id;
                if (move.choiceBacked) showChoicePop(move, block);
                else hideChoicePop();
              },
            }),
            el("span", {}, [
              el("strong", { text: move.name }),
              el("span", {
                className: "ft-move-text",
                text: ` — ${move.text.slice(0, 140)}${
                  move.text.length > 140 ? "…" : ""
                }`,
              }),
            ]),
          ],
        );
        const block = el("div", { className: "ft-level-up-move-block" }, [
          row,
        ]);
        formBody.append(block);
      }
    }

    const errLine = el("p", { className: "ft-hint ft-level-up-err", text: "" });
    const confirm = el("button", {
      type: "button",
      className: "ft-btn",
      text: "Confirm Level Up",
      onClick: async () => {
        if (levelUpBusy) return;
        errLine.textContent = "";
        /** @type {Record<string, unknown>} */
        let body;
        if (kind === "even") {
          if (selectedAbilities.length !== 2) {
            errLine.textContent = "Pick exactly 2 different abilities.";
            return;
          }
          body = { kind: "even", abilities: selectedAbilities };
        } else {
          if (!selectedMove) {
            errLine.textContent = "Pick an Advanced Move.";
            return;
          }
          body = { kind: "odd", moveId: selectedMove };
          if (choiceBackedIds.has(selectedMove)) {
            if (!selectedChoice) {
              errLine.textContent = "Pick a choice.";
              return;
            }
            body.choice = selectedChoice;
          }
        }
        levelUpBusy = true;
        confirm.disabled = true;
        try {
          body.expectedRevision = currentRevision();
          const res = await fetch(`/api/characters/${character.id}/level-up`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const payload = await res.json();
          if (res.status === 409 && payload.character) {
            softApplyDocument(payload.character.document ?? {}, {
              preserveFocus: false,
            });
            noteServerCharacter(payload.character);
            errLine.textContent = "Conflict — refreshed; try again.";
            levelUpBusy = false;
            confirm.disabled = false;
            return;
          }
          if (!res.ok) {
            errLine.textContent = `Failed: ${payload.error || res.status}`;
            levelUpBusy = false;
            confirm.disabled = false;
            return;
          }
          const next = payload.character?.document;
          if (next) {
            Object.assign(doc, next);
            ensureLevelingFields(doc);
            noteServerCharacter(payload.character);
            remount(doc);
          }
        } catch (err) {
          errLine.textContent = `Failed: ${
            err instanceof Error ? err.message : String(err)
          }`;
          levelUpBusy = false;
          confirm.disabled = false;
        }
      },
    });

    const cancel = el("button", {
      type: "button",
      className: "ghost-btn",
      text: "Cancel",
      onClick: () => {
        levelUpPanel.hidden = true;
      },
    });

    levelUpPanel.replaceChildren(
      title,
      formBody,
      errLine,
      el("div", { className: "ft-xp-actions" }, [confirm, cancel]),
    );
  }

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
        (() => {
          const input = el("textarea", {
            className: "ft-input ft-textarea",
            rows: "2",
            "aria-label": "Heritage",
          });
          // Name only — heritage ability text is not listed here (Slice I).
          input.value = heritageDisplayName(doc.heritage);
          input.disabled = readOnly || playerFieldLock;
          heritageInput = input;
          input.addEventListener("input", () => {
            if (readOnly || playerFieldLock) return;
            setHeritageDisplayName(doc, input.value);
            scheduleSave();
          });
          return input;
        })(),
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

  function editEquipment(index) {
    const item = doc.gear[index];
    const original = JSON.stringify(item);
    const previousSlot = armorSlot(item);
    const automatic = armorSlot({ ...item, equipment: undefined });
    const choice = el("select", { className: "ft-input" }, [
      el("option", { value: "auto", text: "Automatic (" + (automatic || "not equippable") + ")" }),
      el("option", { value: "none", text: "Not equippable" }),
      el("option", { value: "armor", text: "Armor" }),
      el("option", { value: "shield", text: "Shield" }),
    ]);
    choice.value = item.equipment?.slot ?? "auto";
    const value = el("input", {
      type: "number", step: "1", className: "ft-input",
      placeholder: "From tags (" + armorBonusFromTags(item.tags) + ")",
      value: item.equipment?.value ?? "",
    });
    const hint = el("small");
    function preview() {
      value.disabled = !["armor", "shield"].includes(choice.value);
      hint.textContent = value.disabled
        ? "Choose Armor or Shield to set a custom value."
        : "Leave blank to use the tags. A custom value replaces the tagged armor.";
    }
    choice.addEventListener("change", preview);
    preview();
    const dialog = el("dialog", { className: "ft-gear-dialog", "aria-label": "Item settings" });
    const form = el("form", { className: "ft-modal" }, [
      el("h2", { className: "ft-modal-title", text: item.description || "Unnamed item" }),
      field("Equipment type", choice),
      field("Armor value", value),
      hint,
      el("div", { className: "ft-dead-modal-actions" }, [
        el("button", { type: "button", className: "ghost-btn", text: "Cancel", onClick: () => dialog.close() }),
        el("button", { type: "submit", text: "Apply" }),
      ]),
    ]);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const current = doc.gear[index];
      if (JSON.stringify(current) !== original) {
        hint.textContent = "This item changed. Close and reopen its settings.";
        return;
      }
      if (choice.value === "auto") {
        delete current.equipment;
        delete current.gearId;
      } else {
        current.equipment = { slot: choice.value };
        if (!value.disabled && value.value !== "") current.equipment.value = value.valueAsNumber;
      }
      if (previousSlot !== armorSlot(current)) delete current.equipped;
      dialog.close();
      syncEquipment();
      refreshDerived();
      scheduleSave();
    });
    dialog.append(form);
    dialog.addEventListener("close", () => dialog.remove());
    root.append(dialog);
    dialog.showModal();
  }

  function syncEquipment() {
    normalizeEquipment(doc.gear);
    doc.gear.forEach((item, index) => {
      const row = gearList.children[index];
      const settings = row.querySelector(".ft-gear-settings");
      if (settings) {
        settings.setAttribute("aria-label", "Item settings for " + (item.description || "item " + (index + 1)));
        settings.classList.toggle("has-settings", !!item.equipment);
      }
      const label = row.querySelector(".ft-equipped");
      const slot = armorSlot(item);
      if (!slot) {
        label?.remove();
        return;
      }
      const box = label?.querySelector("input") ?? el("input", { type: "checkbox" });
      box.checked = item.equipped;
      box.disabled = readOnly;
      box.setAttribute("aria-label", "Equipped? " + (item.description || slot));
      const summary = "Equipped? ? " + (slot === "shield" ? "Shield" : "Armor") + " (" + itemArmor(item) + ")";
      if (label) {
        label.lastChild.textContent = summary;
        return;
      }
      box.addEventListener("change", () => {
        const current = doc.gear[index];
        if (box.checked) {
          const target = armorSlot(current);
          for (const other of doc.gear) {
            if (armorSlot(other) === target) other.equipped = false;
          }
        }
        current.equipped = box.checked;
        syncEquipment();
        refreshDerived();
        scheduleSave();
      });
      row.append(el("label", { className: "ft-equipped" }, [box, summary]));
    });
  }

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
        syncEquipment();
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
      if (isJudge && !readOnly) {
        row.classList.add("ft-judge-gear");
        row.prepend(el("button", {
          type: "button", className: "ft-gear-settings", text: "*",
          title: "Item settings", "aria-haspopup": "dialog",
          onClick: () => editEquipment(index),
        }));
      }
      gearList.append(row);
    });
    syncEquipment();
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
      field("Load mod", loadModInput, "ft-field-stat"),
      field("Capacity", capacityInput, "ft-field-stat"),
      field("Carried", carriedInput, "ft-field-stat"),
    ]),
  ]);

  // 6. Treasure — stash is a button (Bank It), not free-form input
  const silverOnHandInput = bindNumber(
    "silver_on_hand",
    el("input", {
      type: "number",
      className: "ft-input ft-input-num ft-input-silver",
      min: "0",
    }),
  );
  const stashDisplay = el("input", {
    type: "number",
    className: "ft-input ft-input-num ft-input-silver",
    min: "0",
    max: "100",
    readOnly: "true",
    "aria-label": "Stash circles",
  });
  stashDisplay.disabled = true;

  const addSilverAmount = el("input", {
    type: "number",
    className: "ft-input ft-input-num ft-input-silver ft-add-silver-amount",
    value: "0",
  });
  const addSilverBtn = el("button", {
    type: "button",
    className: "ghost-btn ft-add-silver-btn",
    text: "Add Silver:",
  });
  addSilverAmount.disabled = readOnly;
  addSilverBtn.disabled = readOnly;

  const retireNote = el("p", {
    className: "ft-retire-note",
    text: "Congratulations, you can retire",
    hidden: "true",
  });

  let stashBusy = false;
  let deadBusy = false;

  const stashBtn = el("button", {
    type: "button",
    className: "ghost-btn ft-stash-btn",
    text: "Stash",
  });
  const deadBtn = el("button", {
    type: "button",
    className: "ghost-btn danger-btn ft-dead-btn",
    text: "Dead",
  });

  function syncStashControls() {
    const stash = Math.max(
      0,
      Math.min(100, Math.floor(Number(doc.silver_in_stash) || 0)),
    );
    const onHand = Math.max(0, Math.floor(Number(doc.silver_on_hand) || 0));
    stashDisplay.value = String(stash);
    silverOnHandInput.value = String(doc.silver_on_hand ?? onHand);
    const atMax = stash >= 100;
    retireNote.hidden = !atMax;
    if (readOnly || stashBusy) {
      stashBtn.disabled = true;
    } else {
      stashBtn.disabled = atMax || onHand < 100;
    }
    if (readOnly || deadBusy) {
      deadBtn.disabled = true;
    } else {
      deadBtn.disabled = false;
    }
  }

  silverOnHandInput.addEventListener("input", () => {
    syncStashControls();
  });

  function addSilverFromField() {
    if (readOnly) return;
    const amount = Number(addSilverAmount.value);
    const add = Number.isFinite(amount) ? amount : 0;
    const current = Number(doc.silver_on_hand);
    const next = Math.max(
      0,
      (Number.isFinite(current) ? current : 0) + add,
    );
    doc.silver_on_hand = next;
    silverOnHandInput.value = String(next);
    addSilverAmount.value = "0";
    syncStashControls();
    scheduleSave();
  }

  addSilverBtn.addEventListener("click", () => {
    addSilverFromField();
  });

  async function bankStashOnce() {
    if (readOnly || stashBusy) return;
    stashBusy = true;
    stashBtn.disabled = true;
    const prevOnHand = Math.floor(Number(doc.silver_on_hand) || 0);
    const prevStash = Math.floor(Number(doc.silver_in_stash) || 0);
    const prevXp = Math.floor(Number(doc.xp) || 0);
    // Optimistic in-place bump — do not remount the sheet.
    if (prevOnHand >= 100 && prevStash < 100) {
      doc.silver_on_hand = prevOnHand - 100;
      doc.silver_in_stash = prevStash + 1;
      doc.xp = Math.max(0, Math.min(300, prevXp + 1));
      syncStashControls();
      syncXpControls();
    }
    try {
      const res = await fetch(`/api/characters/${character.id}/stash`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: currentRevision() }),
      });
      const data = await res.json();
      if (res.status === 409 && data.character) {
        softApplyDocument(data.character.document ?? {}, {
          preserveFocus: true,
        });
        noteServerCharacter(data.character);
        throw new Error("conflict");
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const serverDoc = data.character?.document;
      if (serverDoc) {
        doc.silver_on_hand = serverDoc.silver_on_hand;
        doc.silver_in_stash = serverDoc.silver_in_stash;
        doc.xp = serverDoc.xp;
        syncStashControls();
        syncXpControls();
      }
      noteServerCharacter(data.character);
    } catch (err) {
      console.error("stash failed", err);
      if (String(err?.message || err) !== "conflict") {
        doc.silver_on_hand = prevOnHand;
        doc.silver_in_stash = prevStash;
        doc.xp = prevXp;
        syncStashControls();
        syncXpControls();
      }
    } finally {
      stashBusy = false;
      syncStashControls();
    }
  }

  async function markDead() {
    if (readOnly || deadBusy) return;
    const details = await askDeathDetails();
    if (!details) return;
    deadBusy = true;
    deadBtn.disabled = true;
    try {
      const res = await fetch(`/api/characters/${character.id}/dead`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedRevision: currentRevision(),
          location: details.location,
          cause: details.cause,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      onMarkedDead?.(data.character);
    } catch (err) {
      console.error("mark dead failed", err);
      deadBusy = false;
      deadBtn.disabled = false;
    }
  }

  stashBtn.addEventListener("click", () => {
    void bankStashOnce();
  });
  deadBtn.addEventListener("click", () => {
    void markDead();
  });
  if (readOnly) {
    stashBtn.disabled = true;
    deadBtn.disabled = true;
  }
  syncStashControls();

  const treasure = section("Treasure", "ft-section-treasure", [
    el("div", { className: "ft-treasure-grid" }, [
      field("Silver on hand", silverOnHandInput, "ft-field-stat"),
      field("Stash", stashDisplay, "ft-field-stat"),
    ]),
    el("div", { className: "ft-add-silver-row" }, [addSilverBtn, addSilverAmount]),
    el("div", { className: "ft-stash-actions" }, [stashBtn, deadBtn]),
    retireNote,
  ]);

  root.append(
    identity,
    vitals,
    levelUpPanel,
    abilityScores,
    abilities,
    spellsSection,
    persona,
    gear,
    treasure,
  );
  mount.append(root);
  refreshDerived();

  const view = {
    applyDocument(nextDoc, opts = {}) {
      softApplyDocument(nextDoc, {
        preserveFocus: opts.preserveFocus !== false,
      });
      if (opts.revision != null) {
        character.revision = opts.revision;
      }
    },
    softApplyTreasure(nextDoc) {
      softApplyDocument(
        {
          silver_on_hand: nextDoc?.silver_on_hand,
          silver_in_stash: nextDoc?.silver_in_stash,
          xp: nextDoc?.xp,
        },
        { preserveFocus: true },
      );
    },
    setRevision(revision) {
      if (revision != null) character.revision = revision;
    },
    getRevision() {
      return currentRevision();
    },
    destroy() {
      window.clearTimeout(saveTimer);
      mount.replaceChildren();
    },
  };
  onView?.(view);
  return view;
}
