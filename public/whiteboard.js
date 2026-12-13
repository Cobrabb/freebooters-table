/**
 * Player whiteboard — signature_pad strokes, save on stroke-end.
 */

import SignaturePad from "/vendor/signature_pad.js";

const VISIBILITY_OPTIONS = [
  { value: "private", label: "Private" },
  { value: "public", label: "Public" },
  { value: "open", label: "Open" },
];

const COLORS = [
  { value: "#e53935", label: "Red" },
  { value: "#fb8c00", label: "Orange" },
  { value: "#fdd835", label: "Yellow" },
  { value: "#43a047", label: "Green" },
  { value: "#1e88e5", label: "Blue" },
  { value: "#8e24aa", label: "Purple" },
  { value: "#111111", label: "Black" },
  { value: "#9e9e9e", label: "Grey" },
  { value: "#6d4c41", label: "Brown" },
];

const SIZES = [
  { id: "s", label: "S", brush: 3, eraser: 8 },
  { id: "m", label: "M", brush: 7, eraser: 16 },
  { id: "l", label: "L", brush: 14, eraser: 28 },
];

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 520;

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
  return { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, strokes: [] };
}

function normalizeDoc(raw) {
  const base = emptyDoc();
  if (!raw || typeof raw !== "object") return base;
  const strokes = Array.isArray(raw.strokes) ? raw.strokes : [];
  return {
    width: Number(raw.width) || CANVAS_WIDTH,
    height: Number(raw.height) || CANVAS_HEIGHT,
    strokes: strokes.map((s) => ({
      ...s,
      points: Array.isArray(s?.points) ? s.points.map((p) => ({ ...p })) : [],
    })),
  };
}

function cloneStrokes(strokes) {
  return (strokes || []).map((s) => ({
    ...s,
    points: Array.isArray(s?.points) ? s.points.map((p) => ({ ...p })) : [],
  }));
}

export function renderWhiteboardSheet({
  mount,
  board,
  readOnly,
  canSetVisibility = false,
  onChange,
  onServerSync,
}) {
  mount.replaceChildren();
  const doc = normalizeDoc(board.document);
  let color = COLORS[6].value;
  let sizeId = "m";
  let tool = "brush";
  let drawing = false;
  /** @type {SignaturePad | null} */
  let pad = null;
  /** @type {HTMLInputElement | null} */
  let nameInput = null;
  /** @type {HTMLSelectElement | null} */
  let visibilitySelect = null;
  /** @type {HTMLButtonElement | null} */
  let undoBtn = null;

  const root = el("div", {
    className: `ft-sheet ft-whiteboard-sheet ${readOnly ? "ft-readonly" : ""}`,
  });

  function currentRevision() {
    return Math.max(1, Math.floor(Number(board.revision) || 1));
  }

  function sizeSpec() {
    return SIZES.find((s) => s.id === sizeId) || SIZES[1];
  }

  function applyTool() {
    if (!pad) return;
    const spec = sizeSpec();
    const width = tool === "eraser" ? spec.eraser : spec.brush;
    pad.penColor = color;
    pad.minWidth = Math.max(0.5, width * 0.55);
    pad.maxWidth = width;
    pad.compositeOperation =
      tool === "eraser" ? "destination-out" : "source-over";
  }

  function collect() {
    const strokes = pad ? pad.toData() : cloneStrokes(doc.strokes);
    doc.strokes = cloneStrokes(strokes);
    return {
      name: nameInput?.value?.trim() || board.name || "Whiteboard",
      visibility: visibilitySelect?.value || board.visibility || "private",
      document: {
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        strokes: cloneStrokes(strokes),
      },
    };
  }

  function saveStrokes() {
    if (readOnly) return;
    const payload = collect();
    onChange?.(payload, { expectedRevision: currentRevision() });
  }

  function syncUndo() {
    const n = pad ? pad.toData().length : doc.strokes.length;
    if (undoBtn) undoBtn.disabled = readOnly || n === 0;
  }

  function loadStrokes(strokes) {
    doc.strokes = cloneStrokes(strokes || []);
    if (pad) pad.fromData(doc.strokes, { clear: true });
    syncUndo();
  }

  nameInput = el("input", {
    type: "text",
    className: "ft-input ft-note-title",
    maxlength: "64",
    "aria-label": "Whiteboard title",
  });
  nameInput.value = board.name || "Whiteboard";
  nameInput.disabled = readOnly || !canSetVisibility;
  nameInput.addEventListener("change", () => {
    if (readOnly || !canSetVisibility) return;
    saveStrokes();
  });

  visibilitySelect = el("select", {
    className: "ft-input ft-input-select",
    "aria-label": "Visibility",
  });
  for (const opt of VISIBILITY_OPTIONS) {
    const option = el("option", { value: opt.value, text: opt.label });
    if ((board.visibility || "private") === opt.value) option.selected = true;
    visibilitySelect.append(option);
  }
  visibilitySelect.disabled = readOnly || !canSetVisibility;
  visibilitySelect.addEventListener("change", () => {
    if (readOnly || !canSetVisibility) return;
    saveStrokes();
  });

  const colorRow = el("div", { className: "ft-wb-colors", role: "listbox" });
  const colorBtns = [];
  for (const c of COLORS) {
    const btn = el("button", {
      type: "button",
      className: "ft-wb-swatch",
      "aria-label": c.label,
      title: c.label,
      onClick: () => {
        if (readOnly) return;
        color = c.value;
        tool = "brush";
        applyTool();
        paintChrome();
      },
    });
    btn.style.background = c.value;
    btn.dataset.color = c.value;
    colorBtns.push(btn);
    colorRow.append(btn);
  }

  const sizeRow = el("div", { className: "ft-wb-sizes" });
  const sizeBtns = [];
  for (const s of SIZES) {
    const btn = el("button", {
      type: "button",
      className: "ghost-btn ft-wb-size",
      text: s.label,
      "aria-label": s.label,
      onClick: () => {
        if (readOnly) return;
        sizeId = s.id;
        applyTool();
        paintChrome();
      },
    });
    btn.dataset.size = s.id;
    sizeBtns.push(btn);
    sizeRow.append(btn);
  }

  const eraserBtn = el("button", {
    type: "button",
    className: "ghost-btn ft-wb-tool",
    text: "Eraser",
    onClick: () => {
      if (readOnly) return;
      tool = tool === "eraser" ? "brush" : "eraser";
      applyTool();
      paintChrome();
    },
  });

  undoBtn = el("button", {
    type: "button",
    className: "ghost-btn ft-wb-tool",
    text: "Undo",
    onClick: () => {
      if (readOnly || !pad) return;
      const data = pad.toData();
      if (!data.length) return;
      data.pop();
      pad.fromData(data);
      doc.strokes = cloneStrokes(data);
      syncUndo();
      saveStrokes();
    },
  });

  function paintChrome() {
    for (const btn of colorBtns) {
      btn.classList.toggle("is-active", btn.dataset.color === color);
    }
    for (const btn of sizeBtns) {
      btn.classList.toggle("is-active", btn.dataset.size === sizeId);
    }
    eraserBtn.classList.toggle("is-active", tool === "eraser");
    syncUndo();
  }

  const canvas = el("canvas", {
    className: "ft-whiteboard-canvas",
    width: String(CANVAS_WIDTH),
    height: String(CANVAS_HEIGHT),
    "aria-label": "Whiteboard",
  });
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const canvasWrap = el("div", { className: "ft-whiteboard-canvas-wrap" }, [
    canvas,
  ]);

  const tools = el("div", { className: "ft-wb-tools" }, [
    colorRow,
    sizeRow,
    eraserBtn,
    undoBtn,
  ]);
  if (readOnly) {
    tools.querySelectorAll("button").forEach((b) => {
      b.disabled = true;
    });
  }

  const toolbar = el("div", { className: "ft-note-toolbar" }, [
    field("Title", nameInput, "ft-field-note-title"),
    field("Visibility", visibilitySelect, "ft-field-stat"),
  ]);

  root.append(
    el("p", { className: "ft-sheet-kicker", text: "Whiteboard" }),
    toolbar,
    tools,
    canvasWrap,
  );
  mount.append(root);

  pad = new SignaturePad(canvas, {
    minWidth: 2,
    maxWidth: 7,
    penColor: color,
    backgroundColor: "rgb(247, 243, 232)",
    throttle: 8,
  });
  applyTool();
  loadStrokes(doc.strokes);
  if (readOnly) pad.off();

  pad.addEventListener("beginStroke", () => {
    drawing = true;
  });
  pad.addEventListener("endStroke", () => {
    drawing = false;
    doc.strokes = cloneStrokes(pad.toData());
    syncUndo();
    saveStrokes();
  });

  paintChrome();

  function applyDocument(nextDoc, opts = {}) {
    if (drawing && opts.preserveFocus !== false) return;
    const next = normalizeDoc(nextDoc);
    Object.assign(doc, next);
    loadStrokes(doc.strokes);
    if (opts.revision != null) board.revision = opts.revision;
  }

  function applyBoard(serverBoard, opts = {}) {
    if (!serverBoard) return;
    if (
      serverBoard.name != null &&
      nameInput &&
      nameInput !== document.activeElement
    ) {
      nameInput.value = serverBoard.name;
      board.name = serverBoard.name;
    }
    if (
      serverBoard.visibility != null &&
      visibilitySelect &&
      visibilitySelect !== document.activeElement
    ) {
      visibilitySelect.value = serverBoard.visibility;
      board.visibility = serverBoard.visibility;
    }
    if (serverBoard.document) {
      applyDocument(serverBoard.document, opts);
    }
    if (serverBoard.revision != null) board.revision = serverBoard.revision;
  }

  return {
    destroy() {
      pad?.off();
      pad = null;
      mount.replaceChildren();
    },
    applyDocument,
    applyBoard,
    applyNote: applyBoard,
    setRevision(revision) {
      if (revision != null) board.revision = revision;
    },
  };
}
