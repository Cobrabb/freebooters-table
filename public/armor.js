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

// The sheet counts all inventory rows. Move effects are handled during play.
export function armorFromGear(gear) {
  if (!Array.isArray(gear)) return 0;
  return gear.reduce((sum, item) => sum + armorBonusFromTags(item?.tags), 0);
}
