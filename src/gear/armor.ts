import { catalogWeapon, parseDamage } from "../../public/weapons.js";
import type { Equipment } from "../../public/armor.js";

// 2019 Marketplace values. Tags remain display text on newly created possessions.
const catalog = new Map<string, Equipment>([
  ["leather armor", { slot: "armor", value: 1 }],
  ["fine leather armor", { slot: "armor", value: 1 }],
  ["scale armor", { slot: "armor", value: 2 }],
  ["chainmail", { slot: "armor", value: 2 }],
  ["splint armor", { slot: "armor", value: 3 }],
  ["plate armor", { slot: "armor", value: 4 }],
  ["buckler", { slot: "shield", value: 1 }],
  ["shield", { slot: "shield", value: 1 }],
  ["battered shield", { slot: "shield", value: 1 }],
  ["heirloom shield", { slot: "shield", value: 1 }],
]);

export function catalogEquipment(description: string): Equipment {
  const match = catalog.get(description.trim().toLowerCase());
  return match ? { ...match } : catalogWeapon(description) ?? { slot: "none" };
}

export function newEquipment(raw: unknown): Equipment {
  if (raw && typeof raw === "object") {
    const { slot, value, damage, hands } = raw as Record<string, unknown>;
    if (slot === "weapon") {
      const parsed = parseDamage(damage);
      if (parsed && (hands === 1 || hands === 2)) return { slot, damage: parsed, hands };
    }
    if (slot === "armor" || slot === "shield") {
      return { slot, value: typeof value === "number" && Number.isSafeInteger(value) ? value : 0 };
    }
  }
  return { slot: "none" };
}

export function signedArmorTags(tags: string): string {
  return tags.replace(/(?<![\w.+-])(\d+)(?=\s+armor\b)/gi, "+$1");
}

/** Canonical tags for known armor/shield gear (lowercase description keys). */
export const ARMOR_GEAR_TAGS: Readonly<Record<string, string>> = {
  "leather armor": "+1 armor",
  "scale armor": "+2 armor",
  chainmail: "+2 armor",
  "splint armor": "awkward, +3 armor",
  "plate armor": "awkward, rare, +4 armor",
  buckler: "small, +1 armor",
  shield: "+1 armor",
  // Chargen random-item names (same armor as marketplace equivalents).
  "fine leather armor": "+1 armor",
  "battered shield": "+1 armor",
  "heirloom shield": "+1 armor",
};

export { armorFromGear } from "../../public/armor.js";

/** Look up FotF/seed armor tags by item description (case-insensitive). */
export function catalogArmorTags(description: string): string | null {
  const key = String(description || "")
    .trim()
    .toLowerCase();
  if (!key) return null;
  return ARMOR_GEAR_TAGS[key] ?? null;
}
