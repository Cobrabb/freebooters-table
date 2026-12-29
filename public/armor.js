export function armorSlot(item) {
  const slot = item?.equipment?.slot;
  return slot === "armor" || slot === "shield" ? slot : null;
}

function selectedArmor(gear) {
  const selected = new Map();
  for (const item of gear) {
    const slot = armorSlot(item);
    if (!slot || item.equipped === false) continue;
    // Saved choices take precedence over legacy rows. Break ties in inventory order.
    if (!selected.has(slot) || (item.equipped && !selected.get(slot).equipped)) {
      selected.set(slot, item);
    }
  }
  return selected;
}

// Materialize defaults so removing an equipped item doesn't equip a spare.
export function normalizeEquipment(gear) {
  const selected = selectedArmor(gear);
  for (const item of gear) {
    const slot = armorSlot(item);
    if (slot) item.equipped = selected.get(slot) === item;
    else if (item.equipment?.slot === "weapon") item.equipped ??= false;
    else delete item.equipped;
  }
}

export function itemArmor(item) {
  return item.equipment?.value ?? 0;
}

export function armorFromGear(gear) {
  if (!Array.isArray(gear)) return 0;
  let total = 0;
  for (const item of selectedArmor(gear).values()) total += itemArmor(item);
  return total;
}
