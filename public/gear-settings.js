import { itemArmor } from "./armor.js";
import { catalogWeapon, parseDamage } from "./weapons.js";

export function equipmentSummary(item) {
  const equipment = item.equipment;
  if (!equipment || equipment.slot === "none") return "";
  if (equipment.slot === "weapon") {
    return `${equipment.damage} damage · ${equipment.hands === 2 ? "2 hands" : "1 hand"}`;
  }
  const amount = itemArmor(item);
  return (amount > 0 ? "+" : "") + amount + " armor";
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

export function editEquipment(root, getItem, onApply) {
  const item = getItem();
  const original = JSON.stringify(item);
  const previousSlot = item.equipment?.slot ?? "none";
  const choice = el("select", { className: "ft-input" }, [
    el("option", { value: "none", text: "Not equippable" }),
    el("option", { value: "armor", text: "Armor" }),
    el("option", { value: "shield", text: "Shield" }),
    el("option", { value: "weapon", text: "Weapon" }),
  ]);
  choice.value = previousSlot;
  const value = el("input", {
    type: "number", step: "1", className: "ft-input",
    placeholder: "0",
    value: item.equipment?.value ?? "",
  });
  const weapon = previousSlot === "weapon" ? item.equipment : catalogWeapon(item.description || "");
  const damage = el("input", {
    className: "ft-input", placeholder: "1d6", maxlength: "32", value: weapon?.damage ?? "",
  });
  const hands = el("select", { className: "ft-input" }, [
    el("option", { value: "1", text: "1 hand" }),
    el("option", { value: "2", text: "2 hands" }),
  ]);
  hands.value = String(weapon?.hands ?? 1);
  const armorField = field("Armor value", value);
  const damageField = field("Damage", damage);
  const handsField = field("Hands", hands);
  const hint = el("small");
  function preview() {
    value.disabled = !["armor", "shield"].includes(choice.value);
    armorField.hidden = value.disabled;
    damageField.hidden = handsField.hidden = choice.value !== "weapon";
    hint.textContent = choice.value === "weapon" ? "Use dice such as 1d6 or 2d8+1, or a fixed amount."
      : value.disabled ? "" : "A blank value counts as 0. Tags do not affect armor.";
  }
  choice.addEventListener("change", preview);
  preview();
  const dialog = el("dialog", { className: "ft-gear-dialog", "aria-label": "Item settings" });
  const form = el("form", { className: "ft-modal" }, [
    el("h2", { className: "ft-modal-title", text: item.description || "Unnamed item" }),
    field("Equipment type", choice),
    armorField, damageField, handsField,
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
    if (choice.value === "weapon") {
      const parsed = parseDamage(damage.value);
      if (!parsed) {
        hint.textContent = "Enter damage such as 1d6, 2d8+1 or 1.";
        damage.focus();
        return;
      }
      current.equipment = { slot: "weapon", damage: parsed, hands: Number(hands.value) };
    } else {
      current.equipment = { slot: choice.value };
      if (!value.disabled) current.equipment.value = value.value === "" ? 0 : value.valueAsNumber;
    }
    if (previousSlot !== choice.value) delete current.equipped;
    dialog.close();
    onApply();
  });
  dialog.append(form);
  dialog.addEventListener("close", () => dialog.remove());
  root.append(dialog);
  dialog.showModal();
}
