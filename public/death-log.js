import { suggestPlaces } from "./death-places.js";
/**
 * Death Log modal: every freebooter who died, newest first.
 * Anyone can read; judges edit where/how inline (explicit Save / Cancel).
 */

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

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function classLevel(entry) {
  const parts = [];
  if (entry.level != null) parts.push(`Lv ${entry.level}`);
  if (entry.class) parts.push(entry.class);
  return parts.join(" ") || "—";
}

export function createDeathLog() {
  /** @type {HTMLElement | null} */
  let overlay = null;
  /** @type {HTMLElement | null} */
  let body = null;
  let entries = [];
  let canEdit = false;
  /** @type {string | null} */
  let editingId = null;
  let loadSeq = 0;

  function onKey(event) {
    if (event.key === "Escape" && !editingId) close();
  }

  function close() {
    document.removeEventListener("keydown", onKey);
    overlay?.remove();
    overlay = null;
    body = null;
    editingId = null;
  }

  async function load() {
    const seq = ++loadSeq;
    try {
      const res = await fetch("/api/death-log", { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (seq !== loadSeq) return;
      entries = Array.isArray(data.entries) ? data.entries : [];
      canEdit = !!data.canEdit;
      render();
    } catch (err) {
      console.error("death log load failed", err);
      if (seq !== loadSeq || !body) return;
      body.replaceChildren(
        el("p", { className: "death-log-status err", text: "Could not load the Death Log" }),
      );
    }
  }

  async function save(id, location, cause, row, locationId) {
    row.querySelectorAll("input, select, textarea, button").forEach((n) => {
      n.disabled = true;
    });
    try {
      const res = await fetch(`/api/death-log/${encodeURIComponent(id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location, cause, locationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      entries = entries.map((e) => (e.id === id ? data.entry : e));
      editingId = null;
      render();
    } catch (err) {
      console.error("death log save failed", err);
      row.querySelectorAll("input, select, textarea, button").forEach((n) => {
        n.disabled = false;
      });
    }
  }

  function cell(label, content, extra = "") {
    return el("td", { className: `death-log-cell ${extra}`.trim(), "data-label": label }, [
      content,
    ]);
  }

  function rowEl(entry) {
    const row = el("tr", { className: "death-log-row", "data-id": entry.id });
    const editing = canEdit && editingId === entry.id;
    const name = el("strong", { text: entry.characterName || "Unnamed Freebooter" });
    row.append(
      cell("Character", name, "death-log-name"),
      cell("Owner", entry.ownerName || "Player"),
      cell("Class/Level", classLevel(entry)),
    );
    if (editing) {
      const where = el("input", {
        type: "text",
        maxlength: "200",
        className: "death-log-input death-log-where",
        "aria-label": "Where",
      });
      where.value = entry.location || "";
      const picker = el("select", { className: "death-log-input", "aria-label": "Map location" });
      picker.hidden = true;
      const selectedLocation = suggestPlaces(where, picker);
      const how = el("textarea", {
        maxlength: "200",
        rows: "2",
        className: "death-log-input death-log-how",
        "aria-label": "How",
      });
      how.value = entry.cause || "";
      row.classList.add("editing");
      row.append(
        cell("Where", el("div", {}, [picker, where])),
        cell("How", how),
        cell("When", formatWhen(entry.diedAt)),
        cell(
          "",
          el("div", { className: "death-log-actions" }, [
            el("button", {
              type: "button",
              className: "ghost-btn death-log-save",
              text: "Save",
              onClick: () => void save(entry.id, where.value.trim(), how.value.trim(), row, selectedLocation()),
            }),
            el("button", {
              type: "button",
              className: "ghost-btn death-log-cancel",
              text: "Cancel",
              onClick: () => {
                editingId = null;
                render();
              },
            }),
          ]),
          "death-log-action-cell",
        ),
      );
      queueMicrotask(() => where.focus());
      return row;
    }
    row.append(
      cell("Where", entry.location || "—", "death-log-text"),
      cell("How", entry.cause || "—", "death-log-text"),
      cell("When", formatWhen(entry.diedAt)),
    );
    if (canEdit) {
      row.append(
        cell(
          "",
          el("button", {
            type: "button",
            className: "ghost-btn death-log-edit",
            text: "Edit",
            "aria-label": `Edit ${entry.characterName || "entry"}`,
            onClick: () => {
              editingId = entry.id;
              render();
            },
          }),
          "death-log-action-cell",
        ),
      );
    }
    return row;
  }

  function render() {
    if (!body) return;
    if (entries.length === 0) {
      body.replaceChildren(el("p", { className: "death-log-status", text: "No deaths yet." }));
      return;
    }
    const headers = ["Character", "Owner", "Class/Level", "Where", "How", "When"];
    if (canEdit) headers.push("");
    const table = el("table", { className: "death-log-table" }, [
      el("thead", {}, [
        el(
          "tr",
          {},
          headers.map((h) => el("th", { scope: "col", text: h })),
        ),
      ]),
      el("tbody", {}, entries.map(rowEl)),
    ]);
    body.replaceChildren(table);
  }

  function open() {
    if (overlay) {
      void load();
      return;
    }
    overlay = el("div", {
      className: "death-log-overlay",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "death-log-title",
    });
    body = el("div", { className: "death-log-body" });
    const panel = el("div", { className: "death-log-panel" }, [
      el("header", { className: "death-log-head" }, [
        el("h2", { id: "death-log-title", className: "death-log-title", text: "Death Log 🪦" }),
        el("button", {
          type: "button",
          className: "ghost-btn death-log-close",
          text: "Close",
          onClick: close,
        }),
      ]),
      body,
    ]);
    overlay.append(panel);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay && !editingId) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
    void load();
  }

  return {
    open,
    close,
    /** Realtime nudge: refetch while open, but never clobber an edit in progress. */
    refresh() {
      if (overlay && !editingId) void load();
    },
    isOpen: () => !!overlay,
  };
}
