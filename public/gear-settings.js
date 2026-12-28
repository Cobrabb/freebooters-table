import { armorSlot, armorBonusFromTags } from "./armor.js";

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

export function editEquipment(root, getItem, onApply) {
  const item = getItem();
  const old = item.equipment;
  const legacy = !old || (old.slot !== "none" && old.value == null);
  const original = JSON.stringify(item);
  const previousSlot = armorSlot(item);
  const automatic = legacy && armorSlot({ ...item, equipment: undefined });
  const choice = el("select", { className: "ft-input" }, [
    legacy ? el("option", { value: "auto", text: "Automatic (" + (automatic || "not equippable") + ")" }) : null,
    el("option", { value: "none", text: "Not equippable" }),
    el("option", { value: "armor", text: "Armor" }),
    el("option", { value: "shield", text: "Shield" }),
  ]);
  choice.value = item.equipment?.slot ?? "auto";
  const value = el("input", {
    type: "number", step: "1", className: "ft-input",
    placeholder: legacy ? "From tags (" + armorBonusFromTags(item.tags) + ")" : "0",
    value: item.equipment?.value ?? "",
  });
  const hint = el("small");
  function preview() {
    value.disabled = !["armor", "shield"].includes(choice.value);
    hint.textContent = !legacy ? "Only the equipment type and value affect armor. Tags are descriptive."
      : value.disabled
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
    const current = getItem();
    if (JSON.stringify(current) !== original) {
      hint.textContent = "This item changed. Close and reopen its settings.";
      return;
    }
    if (choice.value === "auto") {
      delete current.equipment;
    } else {
      current.equipment = { slot: choice.value };
      if (!value.disabled && (!legacy || value.value !== "")) {
        current.equipment.value = value.value === "" ? 0 : value.valueAsNumber;
      }
    }
    if (previousSlot !== armorSlot(current)) delete current.equipped;
    dialog.close();
    onApply();
  });
  dialog.append(form);
  dialog.addEventListener("close", () => dialog.remove());
  root.append(dialog);
  dialog.showModal();
}
