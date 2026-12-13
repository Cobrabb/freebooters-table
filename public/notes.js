/**
 * Player note surface — freetext + optional carry section (sheet-sized).
 */

const VISIBILITY_OPTIONS = [
  { value: "private", label: "Private" },
  { value: "public", label: "Public" },
  { value: "open", label: "Open" },
];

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

function emptyDoc() {
  return {
    body: "",
    showCarry: false,
    capacity_mod: 0,
    capacity: 0,
    carried: 0,
    gear: [],
  };
}

function normalizeDoc(raw) {
  const base = emptyDoc();
  if (!raw || typeof raw !== "object") return base;
  const gear = Array.isArray(raw.gear)
    ? raw.gear.map((item) => ({
        description: String(item?.description ?? ""),
        weight: Number(item?.weight) || 0,
        tags: String(item?.tags ?? ""),
        uses:
          item?.uses === null || item?.uses === undefined || item?.uses === ""
            ? null
            : Number.isFinite(Number(item.uses))
              ? Math.floor(Number(item.uses))
              : null,
      }))
    : [];
  const capacity_mod = Number(raw.capacity_mod) || 0;
  return {
    body: typeof raw.body === "string" ? raw.body : "",
    showCarry: !!raw.showCarry,
    capacity_mod,
    capacity: capacity_mod,
    carried: gear.reduce((sum, g) => sum + (Number(g.weight) || 0), 0),
    gear,
  };
}

export function renderNoteSheet({
  mount,
  note,
  readOnly,
  canSetVisibility = false,
  onChange,
  onServerSync,
}) {
  mount.replaceChildren();
  const doc = normalizeDoc(note.document);
  let saveTimer = 0;
  /** @type {HTMLTextAreaElement | null} */
  let bodyInput = null;
  /** @type {HTMLInputElement | null} */
  let nameInput = null;
  /** @type {HTMLSelectElement | null} */
  let visibilitySelect = null;
  /** @type {HTMLElement | null} */
  let carrySection = null;
  /** @type {HTMLElement | null} */
  let gearList = null;
  /** @type {HTMLInputElement | null} */
  let capacityModInput = null;
  /** @type {HTMLInputElement | null} */
  let capacityInput = null;
  /** @type {HTMLInputElement | null} */
  let carriedInput = null;
  /** @type {HTMLButtonElement | null} */
  let carryToggle = null;

  const root = el("div", {
    className: `ft-sheet ft-note-sheet ${readOnly ? "ft-readonly" : ""}`,
  });

  function currentRevision() {
    return Math.max(1, Math.floor(Number(note.revision) || 1));
  }

  function noteServerNote(serverNote) {
    if (!serverNote) return;
    if (serverNote.revision != null) note.revision = serverNote.revision;
    onServerSync?.(serverNote);
  }

  function scheduleSave() {
    if (readOnly) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(
      () => onChange?.(collect(), { expectedRevision: currentRevision() }),
      350,
    );
  }

  function collect() {
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    doc.capacity = Number(doc.capacity_mod) || 0;
    /** @type {Record<string, unknown>} */
    const payload = {
      document: {
        body: bodyInput?.value ?? doc.body,
        showCarry: !!doc.showCarry,
        capacity_mod: Number(doc.capacity_mod) || 0,
        capacity: Number(doc.capacity_mod) || 0,
        carried: doc.carried,
        gear: structuredClone(doc.gear || []),
      },
    };
    // Collaborators on open notes edit body/carry only — omit meta they
    // cannot change so the server does not treat the echo as a rename/ACL write.
    if (canSetVisibility) {
      payload.name = nameInput?.value?.trim() || note.name || "Note";
      payload.visibility =
        visibilitySelect?.value || note.visibility || "private";
    }
    return payload;
  }

  function syncCarryTotals() {
    doc.carried = (doc.gear || []).reduce(
      (sum, g) => sum + (Number(g.weight) || 0),
      0,
    );
    doc.capacity = Number(doc.capacity_mod) || 0;
    if (carriedInput) carriedInput.value = String(doc.carried);
    if (capacityInput) capacityInput.value = String(doc.capacity);
    if (capacityModInput)
      capacityModInput.value = String(doc.capacity_mod ?? 0);
  }

  function bindGearField(index, key, input) {
    const item = doc.gear[index];
    if (!item) return input;
    if (key === "weight" || key === "uses") {
      input.value =
        item[key] === null || item[key] === undefined ? "" : String(item[key]);
    } else {
      input.value = String(item[key] ?? "");
    }
    input.disabled = readOnly;
    input.addEventListener("input", () => {
      if (readOnly) return;
      if (key === "weight") {
        doc.gear[index][key] = Number(input.value) || 0;
        syncCarryTotals();
      } else if (key === "uses") {
        const raw = input.value.trim();
        doc.gear[index][key] =
          raw === "" ? null : Math.floor(Number(raw)) || 0;
      } else {
        doc.gear[index][key] = input.value;
      }
      scheduleSave();
    });
    return input;
  }

  function renderGear() {
    if (!gearList) return;
    gearList.replaceChildren();
    (doc.gear || []).forEach((item, index) => {
      const row = el("div", { className: "ft-gear-row" }, [
        bindGearField(
          index,
          "description",
          el("input", {
            type: "text",
            className: "ft-input ft-gear-desc",
            "aria-label": "Gear description",
          }),
        ),
        el("span", { className: "ft-gear-unit", text: "wt" }),
        bindGearField(
          index,
          "weight",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
            "aria-label": "Weight",
          }),
        ),
        bindGearField(
          index,
          "tags",
          el("input", {
            type: "text",
            className: "ft-input ft-gear-tags",
            "aria-label": "Tags",
          }),
        ),
        el("span", { className: "ft-gear-unit", text: "uses" }),
        bindGearField(
          index,
          "uses",
          el("input", {
            type: "number",
            className: "ft-input ft-input-num",
            "aria-label": "Uses",
          }),
        ),
        readOnly
          ? null
          : el("button", {
              type: "button",
              className: "ghost-btn ft-gear-remove",
              text: "×",
              "aria-label": "Remove gear",
              onClick: () => {
                doc.gear.splice(index, 1);
                renderGear();
                syncCarryTotals();
                scheduleSave();
              },
            }),
      ]);
      gearList.append(row);
    });
  }

  function setCarryVisible(show) {
    doc.showCarry = !!show;
    if (carrySection) carrySection.hidden = !doc.showCarry;
    if (carryToggle) {
      carryToggle.textContent = doc.showCarry ? "Hide carry" : "Carry";
    }
  }

  nameInput = el("input", {
    type: "text",
    className: "ft-input ft-note-title",
    maxlength: "64",
    "aria-label": "Note title",
  });
  nameInput.value = note.name || "Note";
  nameInput.disabled = readOnly || !canSetVisibility;
  nameInput.addEventListener("input", () => {
    if (readOnly || !canSetVisibility) return;
    scheduleSave();
  });

  visibilitySelect = el("select", {
    className: "ft-input ft-input-select",
    "aria-label": "Visibility",
  });
  for (const opt of VISIBILITY_OPTIONS) {
    const option = el("option", { value: opt.value, text: opt.label });
    if ((note.visibility || "private") === opt.value) {
      option.selected = true;
    }
    visibilitySelect.append(option);
  }
  visibilitySelect.disabled = readOnly || !canSetVisibility;
  visibilitySelect.addEventListener("change", () => {
    if (readOnly || !canSetVisibility) return;
    scheduleSave();
  });

  carryToggle = el("button", {
    type: "button",
    className: "ghost-btn ft-note-carry-toggle",
    text: doc.showCarry ? "Hide carry" : "Carry",
    onClick: () => {
      if (readOnly) return;
      setCarryVisible(!doc.showCarry);
      scheduleSave();
    },
  });
  if (readOnly) carryToggle.disabled = true;

  gearList = el("div", { className: "ft-gear-list" });
  capacityModInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
  });
  capacityModInput.disabled = readOnly;
  capacityModInput.addEventListener("input", () => {
    if (readOnly) return;
    doc.capacity_mod = Number(capacityModInput.value) || 0;
    syncCarryTotals();
    scheduleSave();
  });
  capacityInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
    "aria-label": "Capacity",
  });
  carriedInput = el("input", {
    type: "number",
    className: "ft-input ft-input-num",
    disabled: "true",
    "aria-label": "Carried",
  });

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

  carrySection = el("section", { className: "ft-section ft-section-gear" }, [
    el("header", { className: "ft-section-head" }, [
      el("h2", { className: "ft-section-title", text: "Carry" }),
    ]),
    el("div", { className: "ft-section-body" }, [
      gearList,
      addGear,
      el("div", { className: "ft-load-row" }, [
        field("Load mod", capacityModInput, "ft-field-stat"),
        field("Capacity", capacityInput, "ft-field-stat"),
        field("Carried", carriedInput, "ft-field-stat"),
      ]),
    ]),
  ]);
  carrySection.hidden = !doc.showCarry;

  bodyInput = el("textarea", {
    className: "ft-textarea ft-note-body",
    "aria-label": "Note body",
    spellcheck: "true",
  });
  bodyInput.value = doc.body || "";
  bodyInput.disabled = readOnly;
  bodyInput.addEventListener("input", () => {
    if (readOnly) return;
    doc.body = bodyInput.value;
    scheduleSave();
  });

  renderGear();
  syncCarryTotals();

  const toolbar = el("div", { className: "ft-note-toolbar" }, [
    field("Title", nameInput, "ft-field-note-title"),
    field("Visibility", visibilitySelect, "ft-field-stat"),
    carryToggle,
  ]);

  root.append(
    el("p", { className: "ft-sheet-kicker", text: "Note" }),
    toolbar,
    carrySection,
    el("section", { className: "ft-section ft-section-note-body" }, [
      el("div", { className: "ft-section-body" }, [bodyInput]),
    ]),
  );
  mount.append(root);

  function applyDocument(nextDoc, opts = {}) {
    const active = document.activeElement;
    const preserveFocus = opts.preserveFocus !== false;
    const next = normalizeDoc(nextDoc);
    const bodyFocused = bodyInput === active;
    Object.assign(doc, next);
    if (!bodyFocused || !preserveFocus) {
      bodyInput.value = doc.body || "";
    } else {
      doc.body = bodyInput.value;
    }
    if (nameInput && nameInput !== active && note.name != null) {
      // title comes from note meta; applyDocument only refreshes document
    }
    setCarryVisible(doc.showCarry);
    if (!(gearList?.contains?.(active))) {
      renderGear();
    }
    syncCarryTotals();
    if (opts.revision != null) note.revision = opts.revision;
  }

  function applyNote(serverNote, opts = {}) {
    if (!serverNote) return;
    if (serverNote.name != null && nameInput && nameInput !== document.activeElement) {
      nameInput.value = serverNote.name;
      note.name = serverNote.name;
    }
    if (
      serverNote.visibility != null &&
      visibilitySelect &&
      visibilitySelect !== document.activeElement
    ) {
      visibilitySelect.value = serverNote.visibility;
      note.visibility = serverNote.visibility;
    }
    if (serverNote.document) {
      applyDocument(serverNote.document, opts);
    }
    if (serverNote.revision != null) note.revision = serverNote.revision;
  }

  return {
    destroy() {
      window.clearTimeout(saveTimer);
      mount.replaceChildren();
    },
    applyDocument,
    applyNote,
    setRevision(revision) {
      if (revision != null) note.revision = revision;
    },
  };
}
