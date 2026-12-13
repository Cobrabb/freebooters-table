/**
 * Armor as an item statistic (FotF Marketplace tags), summed into sheet armor.
 *
 * Seed shop examples: "1 armor", "2 armor", "awkward, 3 armor", "+1 armor".
 * Same pattern as weapon stats in tags ("damage 1d6", "1 pierce").
 */

/** Canonical tags for known armor/shield gear (lowercase description keys). */
export const ARMOR_GEAR_TAGS: Readonly<Record<string, string>> = {
  "leather armor": "1 armor",
  "scale armor": "2 armor",
  chainmail: "2 armor",
  "splint armor": "awkward, 3 armor",
  "plate armor": "awkward, rare, 4 armor",
  buckler: "small, +1 armor",
  shield: "+1 armor",
  // Chargen random-item names (same armor as marketplace equivalents).
  "fine leather armor": "1 armor",
  "battered shield": "+1 armor",
};

/** Parse armor bonus numbers from a tags string (e.g. "awkward, 3 armor" → 3). */
export function armorBonusFromTags(tags: string): number {
  const text = String(tags || "");
  let total = 0;
  const re = /([+-]?\d+)\s+armor\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) total += n;
  }
  return total;
}

/** Sum armor statistics across gear rows. */
export function armorFromGear(
  gear: ReadonlyArray<{ tags?: string | null }>,
): number {
  if (!Array.isArray(gear)) return 0;
  return gear.reduce(
    (sum, g) => sum + armorBonusFromTags(String(g?.tags ?? "")),
    0,
  );
}

/** Look up FotF/seed armor tags by item description (case-insensitive). */
export function catalogArmorTags(description: string): string | null {
  const key = String(description || "")
    .trim()
    .toLowerCase();
  if (!key) return null;
  return ARMOR_GEAR_TAGS[key] ?? null;
}

/** True when tags already encode a numeric armor statistic. */
export function tagsHaveArmorStat(tags: string): boolean {
  return /([+-]?\d+)\s+armor\b/i.test(String(tags || ""));
}
