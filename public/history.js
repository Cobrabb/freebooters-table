/**
 * Judge-only edit history: per-document entries with Revert, and the list of
 * deleted documents with Restore. Backed by /api/history.
 */

const ACTION_LABELS = {
  create: "Created",
  update: "Edited",
  archive: "Archived",
  unarchive: "Unarchived",
  dead: "Marked dead",
  restore: "Restored",
  owner: "Owner changed",
  offerable: "Offer changed",
  delete: "Deleted",
  revert: "Reverted",
  undelete: "Undeleted",
};

const TYPE_LABELS = {
  character: "Character",
  note: "Note",
  whiteboard: "Whiteboard",
  shop: "Shop",
};

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === "className") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "onClick") node.addEventListener("click", value);
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

function actorLabel(actor) {
  const name = actor?.name || (actor?.role === "judge" ? "Judge" : "Unknown");
  const role = actor?.role && actor.role !== "anon" ? ` (${actor.role})` : "";
  return `${name}${role}`;
}

function actorDetail(actor) {
  const bits = [];
  if (actor?.ip) bits.push(`IP ${actor.ip}`);
  if (actor?.sessionId) bits.push(`session ${actor.sessionId}`);
  if (actor?.playerId) bits.push(`player ${actor.playerId}`);
  if (actor?.userAgent) bits.push(actor.userAgent);
  return bits.join(" · ");
}

async function api(path, init) {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function openModal(titleText) {
  const overlay = el("div", {
    className: "ft-modal-overlay",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": titleText,
  });
  const panel = el("div", { className: "ft-modal ft-history-modal" });
  const head = el("div", { className: "ft-history-head" });
  const title = el("h2", { className: "ft-modal-title", text: titleText });
  const close = el("button", {
    type: "button",
    className: "ghost-btn",
    text: "Close",
    onClick: () => cleanup(),
  });
  head.append(title, close);
  const status = el("p", { className: "ft-history-status", "aria-live": "polite" });
  const list = el("ol", { className: "ft-history-list" });
  panel.append(head, status, list);
  overlay.append(panel);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) cleanup();
  });
  function onKey(event) {
    if (event.key === "Escape") cleanup();
  }
  function cleanup() {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  }
  document.addEventListener("keydown", onKey);
  document.body.append(overlay);
  return { list, status, close: cleanup };
}

function renderChanges(entry) {
  if (!entry.changes?.length) return null;
  const rows = el("ul", { className: "ft-history-changes" });
  for (const change of entry.changes) {
    const before = change.before ?? "—";
    const after = change.after ?? "—";
    rows.append(
      el("li", {}, [
        el("code", { className: "ft-history-path", text: change.path }),
        el("span", { className: "ft-history-before", text: before || "\"\"" }),
        el("span", { className: "ft-history-arrow", text: "→", "aria-hidden": "true" }),
        el("span", { className: "ft-history-after", text: after || "\"\"" }),
      ]),
    );
  }
  if (entry.moreChanges > 0) {
    rows.append(el("li", { className: "ft-history-more", text: `+${entry.moreChanges} more` }));
  }
  return rows;
}

function entryHeader(entry, extra) {
  const action = ACTION_LABELS[entry.action] || entry.action;
  const bits = [action];
  if (entry.saveCount > 1) bits.push(`${entry.saveCount} saves`);
  if (entry.revertOf) bits.push(`of #${entry.revertOf}`);
  return el("div", { className: "ft-history-entry-head" }, [
    el("strong", { className: "ft-history-action", text: bits.join(" · ") }),
    el("span", { className: "ft-history-who", text: `by ${actorLabel(entry.actor)}` }),
    el("time", {
      className: "ft-history-time",
      datetime: entry.lastAt || entry.at,
      text: formatTime(entry.lastAt || entry.at),
    }),
    extra,
  ]);
}

/**
 * @param {{ onReverted?: (result: { type: string, id: string, undeleted: boolean }) => void }} opts
 */
export function createHistoryViewer({ onReverted } = {}) {
  async function revert(entry, ui, reload) {
    if (!window.confirm("Are you sure?")) return;
    ui.status.textContent = "";
    try {
      const data = await api(`/api/history/entry/${entry.id}/revert`, { method: "POST" });
      onReverted?.({ type: data.type, id: data.id, undeleted: data.undeleted });
      await reload();
    } catch (err) {
      ui.status.textContent = `Revert failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  async function openForDocument({ type, id, name }) {
    const label = `History · ${name || TYPE_LABELS[type] || "Document"}`;
    const ui = openModal(label);
    async function reload() {
      ui.list.replaceChildren();
      let data;
      try {
        data = await api(`/api/history?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`);
      } catch (err) {
        ui.status.textContent = `Could not load history: ${err instanceof Error ? err.message : String(err)}`;
        return;
      }
      if (!data.entries.length) {
        ui.status.textContent = "No edits recorded.";
        return;
      }
      for (const entry of data.entries) {
        const revertBtn = entry.revertible && entry.action !== "delete"
          ? el("button", {
              type: "button",
              className: "ghost-btn ft-history-revert",
              text: "Revert",
              onClick: () => revert(entry, ui, reload),
            })
          : null;
        ui.list.append(
          el("li", { className: "ft-history-entry", "data-entry-id": String(entry.id) }, [
            entryHeader(entry, revertBtn),
            el("p", { className: "ft-history-detail", text: actorDetail(entry.actor) }),
            renderChanges(entry),
          ]),
        );
      }
    }
    await reload();
  }

  async function openDeleted() {
    const ui = openModal("Deleted");
    async function reload() {
      ui.list.replaceChildren();
      let data;
      try {
        data = await api("/api/history/deleted");
      } catch (err) {
        ui.status.textContent = `Could not load: ${err instanceof Error ? err.message : String(err)}`;
        return;
      }
      if (!data.entries.length) {
        ui.status.textContent = "Nothing deleted.";
        return;
      }
      for (const entry of data.entries) {
        const pre = el("pre", { className: "ft-history-snapshot" });
        pre.hidden = true;
        const view = el("button", {
          type: "button",
          className: "ghost-btn",
          text: "View",
          onClick: async () => {
            if (!pre.hidden) {
              pre.hidden = true;
              return;
            }
            try {
              const full = await api(`/api/history/entry/${entry.id}`);
              pre.textContent = JSON.stringify(full.entry.snapshot?.state ?? null, null, 2);
              pre.hidden = false;
            } catch (err) {
              ui.status.textContent = `Could not load: ${err instanceof Error ? err.message : String(err)}`;
            }
          },
        });
        const restore = entry.restorable
          ? el("button", {
              type: "button",
              className: "ghost-btn ft-history-revert",
              text: "Restore",
              onClick: () => revert(entry, ui, reload),
            })
          : null;
        const actions = el("span", { className: "ft-history-actions" }, [view, restore]);
        ui.list.append(
          el("li", { className: "ft-history-entry", "data-entry-id": String(entry.id) }, [
            el("div", { className: "ft-history-entry-head" }, [
              el("strong", {
                className: "ft-history-action",
                text: `${TYPE_LABELS[entry.entityType] || entry.entityType} · ${entry.entityName || entry.entityId}`,
              }),
              el("span", { className: "ft-history-who", text: `by ${actorLabel(entry.actor)}` }),
              el("time", { className: "ft-history-time", datetime: entry.at, text: formatTime(entry.at) }),
              actions,
            ]),
            el("p", { className: "ft-history-detail", text: actorDetail(entry.actor) }),
            pre,
          ]),
        );
      }
    }
    await reload();
  }

  return { openForDocument, openDeleted };
}
