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

export { armorBonusFromTags, armorFromGear, tagsHaveArmorStat } from "../../public/armor.js";

/** Look up FotF/seed armor tags by item description (case-insensitive). */
export function catalogArmorTags(description: string): string | null {
  const key = String(description || "")
    .trim()
    .toLowerCase();
  if (!key) return null;
  return ARMOR_GEAR_TAGS[key] ?? null;
}
