// Pure rules used directly by both the browser sheet and the Node server.
export function abilityMod(score) {
  const s = Math.floor(Number(score));
  if (!Number.isFinite(s)) return 0;
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

/** Power max = level + INT (minimum 1). */
export function powerMax(level, intMod) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const mod = Math.floor(Number(intMod) || 0);
  return Math.max(1, lv + mod);
}

/** Favor max = level + WIS (minimum 1). */
export function favorMax(level, wisMod) {
  return powerMax(level, wisMod);
}

/** Cunning max = level + INT (minimum 1). */
export function cunningMax(level, intMod) {
  return powerMax(level, intMod);
}

/** mettle max = level + 1, or level + 2 with Veteran. */
export function mettleMax(level, advancedMoves) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const veteran = Array.isArray(advancedMoves) && advancedMoves.includes("veteran");
  return lv + (veteran ? 2 : 1);
}

/** Study spellbook: level + 1, or level + INT with Wizard. */
export function memorizedSpellLimit(level, intMod, advancedMoves) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const wizard = Array.isArray(advancedMoves) && advancedMoves.includes("wizard");
  if (!wizard) return lv + 1;
  const mod = Math.floor(Number(intMod) || 0);
  return Math.max(0, lv + mod);
}

export function classResourceMaxes({ level, WIS, INT, advanced_moves }) {
  return {
    favor: favorMax(level, WIS),
    cunning: cunningMax(level, INT),
    mettle: mettleMax(level, advanced_moves),
    power: powerMax(level, INT),
  };
}

// Callers parse the current value first. Raising a maximum never refills it.
// Casting bonuses apply to one spell and never increase stored Power.
export function resourceCurrent(key, current, previousMax, nextMax) {
  if (key === "favor" || key === "power") return Math.min(current, nextMax);
  if (nextMax >= previousMax) return current;
  return Math.min(current, nextMax);
}
