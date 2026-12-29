import { normalizeWeight, readWeightInput } from "./load.js";
import { editEquipment, equipmentSummary } from "./gear-settings.js";
/**
 * Shop surface — judge edit catalog; players buy listed (priced) items.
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

function emptyDoc() {
  return { items: [] };
}

function normalizeItem(raw, index = 0) {
  const usesRaw = raw?.uses;
  let uses = null;
  if (usesRaw !== null && usesRaw !== undefined && usesRaw !== "") {
    const n = Math.floor(Number(usesRaw));
    uses = Number.isFinite(n) ? n : null;
  }
  let silver = null;
  if (
    raw?.silver !== null &&
    raw?.silver !== undefined &&
    String(raw.silver).trim() !== ""
  ) {
    const n = Math.floor(Number(raw.silver));
    silver = Number.isFinite(n) && n >= 0 ? n : null;
  }
  return {
    id: String(raw?.id || `tmp-${index}`),
    description: String(raw?.description ?? ""),
    weight: normalizeWeight(raw?.weight),
    tags: String(raw?.tags ?? ""),
    equipment: { ...(raw?.equipment ?? { slot: "none" }) },
    uses,
    silver,
  };
}

function normalizeDoc(raw) {
  const items = Array.isArray(raw?.items)
    ? raw.items.map((item, i) => normalizeItem(item, i))
    : [];
  return { items };
}

/**
 * Modal: pick which owned character is shopping.
 * Resolves with character id or null if cancelled.
 */
export function pickShoppingCharacter(characters) {
  const list = (characters || []).filter(
    (c) => c && !c.archived && !c.dead && (c.ownedByMe || c.canEdit),
  );
  if (list.length === 0) return Promise.resolve(null);
  if (list.length === 1) return Promise.resolve(list[0].id);

  return new Promise((resolve) => {
    const overlay = el("div", {
      className: "ft-modal-overlay",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Character",
    });
    const panel = el("div", { className: "ft-modal" });
    const title = el("h2", { className: "ft-modal-title", text: "Character" });
    const choices = el("div", { className: "ft-modal-choices" });
    for (const c of list) {
      const btn = el("button", {
        type: "button",
        className: "ghost-btn ft-modal-choice",
        text: `${c.name || "Freebooter"} · ${c.class || "?"} ${c.level ?? ""}`.trim(),
        onClick: () => {
          cleanup();
          resolve(c.id);
        },
      });
      choices.append(btn);
    }
    const cancel = el("button", {
      type: "button",
      className: "ghost-btn",
      text: "Cancel",
      onClick: () => {
        cleanup();
        resolve(null);
      },
    });
    panel.append(title, choices, cancel);
    overlay.append(panel);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        cleanup();
        resolve(null);
      }
    });
    function onKey(event) {
      if (event.key === "Escape") {
        cleanup();
        resolve(null);
      }
    }
    function cleanup() {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
    }
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
  });
}

export function renderShopSheet({
  mount,
  shop,
  readOnly,
  isJudge = false,
  onChange,
  onBuy,
  onServerSync,
}) {
  mount.replaceChildren();
  const doc = normalizeDoc(shop.document);
  let saveTimer = 0;
  /** @type {HTMLInputElement | null} */
  let nameInput = null;
  /** @type {HTMLInputElement | null} */
  let activeInput = null;
  /** @type {HTMLElement | null} */
  let itemList = null;

  const root = el("div", {
    className: `ft-sheet ft-shop-sheet ${readOnly ? "ft-readonly" : ""}`,
  });

  function currentRevision() {
    return Math.max(1, Math.floor(Number(shop.revision) || 1));
  }

  function noteServerShop(serverShop) {
    if (!serverShop) return;
    if (serverShop.revision != null) shop.revision = serverShop.revision;
    onServerSync?.(serverShop);
  }

  function scheduleSave() {
    if (readOnly || !isJudge) return;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(
      () => onChange?.(collect(), { expectedRevision: currentRevision() }),
      350,
    );
  }

  function collect() {
    return {
      name: nameInput?.value?.trim() || shop.name || "Shop",
      active: !!activeInput?.checked,
      document: {
        items: structuredClone(doc.items || []),
      },
    };
  }

  function patchItem(index, key, input) {
    if (key === "weight") {
      doc.items[index].weight = readWeightInput(input);
    } else if (key === "uses") {
      const raw = input.value.trim();
      doc.items[index].uses = raw && Number.isFinite(Number(raw)) ? Math.floor(Number(raw)) : null;
    } else if (key === "silver") {
      const raw = input.value.trim();
      if (raw === "") doc.items[index].silver = null;
      else {
        const n = Math.floor(Number(raw));
        doc.items[index].silver = Number.isFinite(n) && n >= 0 ? n : null;
      }
    } else {
      doc.items[index][key] = input.value;
    }
    scheduleSave();
  }

  function renderItems() {
    if (!itemList) return;
    itemList.replaceChildren();
    (doc.items || []).forEach((item, index) => {
      const listed = item.silver != null;
      if (readOnly && !listed) return;

      const priceLabel =
        item.silver == null ? "—" : `${item.silver} sp`;

      const rowChildren = [
        readOnly || !isJudge ? el("strong", { className: "ft-shop-desc", text: item.description }) : el("input", {
          className: "ft-input ft-shop-desc",
          value: item.description,
          onInput: (e) => patchItem(index, "description", e.target),
        }),
      ];

      if (isJudge && !readOnly) {
        rowChildren.push(
          el("span", { className: "ft-gear-unit", text: "wt" }),
          el("input", {
            className: "ft-input ft-shop-wt",
            min: "0",
            type: "number",
            step: "any",
            value: String(item.weight ?? 0),
            onInput: (e) => patchItem(index, "weight", e.target),
          }),
          el("input", {
            className: "ft-input ft-shop-tags",
            value: item.tags || "",
            onInput: (e) => patchItem(index, "tags", e.target),
          }),
          el("span", { className: "ft-gear-unit", text: "uses" }),
          el("input", {
            className: "ft-input ft-shop-uses",
            type: "number",
            value: item.uses == null ? "" : String(item.uses),
            onInput: (e) => patchItem(index, "uses", e.target),
          }),
          el("span", { className: "ft-gear-unit", text: "sp" }),
          el("input", {
            className: "ft-input ft-shop-silver",
            type: "number",
            min: "0",
            step: "1",
            value: item.silver == null ? "" : String(item.silver),
            onInput: (e) => patchItem(index, "silver", e.target),
          }),
          el("button", {
            type: "button",
            className: "ghost-btn ft-gear-remove",
            text: "×",
            "aria-label": "Remove item",
            onClick: () => {
              doc.items.splice(index, 1);
              renderItems();
              scheduleSave();
            },
          }),
        );
      } else {
        const tags = item.equipment.slot === "armor" || item.equipment.slot === "shield"
          ? item.tags.split(/,\s*/).filter(tag => !/^[+-]?\d+\s+armor$/i.test(tag)).join(", ")
          : item.tags;
        rowChildren.push(
          el("span", { className: "ft-shop-meta",
            text: [equipmentSummary(item), "wt " + item.weight, tags].filter(Boolean).join(" \u00b7 "),
          }),
          el("span", { className: "ft-shop-price", text: priceLabel }),
        );
        if (listed) {
          rowChildren.push(
            el("button", {
              type: "button",
              className: "ghost-btn ft-shop-buy",
              text: "Buy",
              onClick: () => onBuy?.(item),
            }),
          );
        }
      }

      const row = el(
        "div",
        {
          className: `ft-shop-row ${listed ? "is-listed" : "is-unlisted"}`,
        },
        rowChildren,
      );
      if (isJudge && !readOnly) {
        row.classList.add("ft-judge-gear");
        row.prepend(el("button", {
          type: "button", text: "*", title: "Item settings",
          className: "ft-gear-settings" + (item.equipment.slot === "none" ? "" : " has-settings"),
          "aria-label": "Item settings for " + (item.description || "item " + (index + 1)),
          "aria-haspopup": "dialog",
          onClick: () => editEquipment(root, () => doc.items[index], () => {
            renderItems();
            scheduleSave();
          }),
        }));
      }
      itemList.append(row);
    });
  }

  const toolbar = el("div", { className: "ft-shop-toolbar" });
  nameInput = el("input", {
    className: "ft-input ft-shop-title",
    value: shop.name || "Shop",
    disabled: readOnly || !isJudge ? "disabled" : undefined,
    onInput: () => scheduleSave(),
  });
  toolbar.append(
    el("label", { className: "ft-field ft-field-shop-title" }, [
      el("span", { className: "ft-label", text: "Shop" }),
      nameInput,
    ]),
  );

  if (isJudge) {
    activeInput = el("input", {
      type: "checkbox",
      checked: shop.active ? "checked" : undefined,
      disabled: readOnly ? "disabled" : undefined,
      onChange: () => scheduleSave(),
    });
    toolbar.append(
      el("label", { className: "ft-shop-active" }, [
        activeInput,
        el("span", { text: "Active" }),
      ]),
    );
  } else {
    toolbar.append(
      el("span", {
        className: "ft-shop-status",
        text: shop.active ? "Active" : "",
      }),
    );
  }

  itemList = el("div", { className: "ft-shop-list" });
  renderItems();

  const bodyChildren = [toolbar, itemList];
  if (isJudge && !readOnly) {
    bodyChildren.push(
      el("button", {
        type: "button",
        className: "ghost-btn ft-add-gear",
        text: "Add item",
        onClick: () => {
          doc.items.push({
            id: `tmp-${Date.now()}`,
            description: "",
            weight: 0,
            tags: "",
            equipment: { slot: "none" },
            uses: null,
            silver: null,
          });
          renderItems();
          scheduleSave();
        },
      }),
    );
  }

  root.append(...bodyChildren);
  mount.append(root);

  return {
    destroy() {
      window.clearTimeout(saveTimer);
      mount.replaceChildren();
    },
    applyServer(serverShop, { soft = false } = {}) {
      if (!serverShop) return;
      noteServerShop(serverShop);
      if (serverShop.name != null && nameInput && document.activeElement !== nameInput) {
        nameInput.value = serverShop.name;
        shop.name = serverShop.name;
      }
      if (typeof serverShop.active === "boolean") {
        shop.active = serverShop.active;
        if (activeInput && document.activeElement !== activeInput) {
          activeInput.checked = serverShop.active;
        }
      }
      if (serverShop.document && !soft) {
        const next = normalizeDoc(serverShop.document);
        const focused = itemList?.contains?.(document.activeElement);
        if (!focused) {
          doc.items = next.items;
          renderItems();
        }
      }
      shop.document = doc;
    },
    getShop() {
      return {
        ...shop,
        name: nameInput?.value?.trim() || shop.name,
        active: activeInput ? !!activeInput.checked : shop.active,
        document: collect().document,
        revision: currentRevision(),
      };
    },
  };
}
