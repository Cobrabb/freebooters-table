// Match signed armor stats in free-form gear tags. Each scan gets its own cursor.
function armorStats(tags) {
  return String(tags || "").matchAll(/([+-]?\d+)\s+armor\b/gi);
}

export function tagsHaveArmorStat(tags) {
  return !armorStats(tags).next().done;
}

export function armorBonusFromTags(tags) {
  let total = 0;
  for (const match of armorStats(tags)) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

// Marketplace shields use a leading +. Also recognize named shields with custom stats.
export function armorSlot(item) {
  const slot = item?.equipment?.slot;
  if (slot === "none") return null;
  if (slot === "armor" || slot === "shield") return slot;
  const stat = armorStats(item?.tags).next().value;
  if (!stat) return null;
  if (/\b(shield|buckler)\b/i.test(item.description)) return "shield";
  if (/\b(armor|armour|chainmail)\b/i.test(item.description)) return "armor";
  return stat[1].startsWith("+") ? "shield" : "armor";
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
    else delete item.equipped;
  }
}

export function itemArmor(item) {
  return item.equipment?.value ?? armorBonusFromTags(item.tags);
}

export function armorFromGear(gear) {
  if (!Array.isArray(gear)) return 0;
  let total = 0;
  for (const item of selectedArmor(gear).values()) total += itemArmor(item);
  return total;
}
