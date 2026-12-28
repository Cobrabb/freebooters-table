import { catalogEquipment, newEquipment } from "../gear/armor.js";
import type { Equipment } from "../../public/armor.js";

/**
 * Shop document — catalog rows with optional sell prices (silver).
 * Blank / null silver means the item is not listed for sale.
 */

export type ShopItem = {
  id: string;
  equipment?: Equipment;
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
  /** Sell price in silver pieces; null = not listed. */
  silver: number | null;
};

export type ShopDocument = {
  items: ShopItem[];
};

export const SHOP_ITEM_MAX = 80;
export const SHOP_NAME_MAX = 64;

export function emptyShopDocument(): ShopDocument {
  return { items: [] };
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function newItemId(): string {
  return `si_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

/** Parse sell price: blank / null / undefined / "" → not listed. */
export function parseSilver(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function normalizeShopItem(
  raw: unknown,
  fallbackId?: string,
): ShopItem | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const description = asString(row.description).trim().slice(0, 200);
  if (!description) return null;
  const idRaw = asString(row.id).trim();
  const id = (idRaw || fallbackId || newItemId()).slice(0, 64);
  const usesRaw = row.uses;
  let uses: number | null = null;
  if (usesRaw !== null && usesRaw !== undefined && usesRaw !== "") {
    const n = Math.floor(Number(usesRaw));
    uses = Number.isFinite(n) ? n : null;
  }
  return {
    id,
    description,
    equipment: row.equipment == null ? catalogEquipment(description) : newEquipment(row.equipment),
    weight: asNumber(row.weight, 0),
    tags: asString(row.tags).slice(0, 200),
    uses,
    silver: parseSilver(row.silver),
  };
}

export function normalizeShopItems(raw: unknown): ShopItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ShopItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (out.length >= SHOP_ITEM_MAX) break;
    const item = normalizeShopItem(entry);
    if (!item) continue;
    let id = item.id;
    if (seen.has(id)) id = newItemId();
    seen.add(id);
    out.push({ ...item, id });
  }
  return out;
}

export function mergeShopDocument(
  base: ShopDocument,
  patch: Record<string, unknown>,
): ShopDocument {
  if ("items" in patch) {
    return { items: normalizeShopItems(patch.items) };
  }
  return {
    items: base.items.map((item) => ({ ...item })),
  };
}

/** Gear-shaped possession from a shop listing (no silver field). */
export function shopItemToGear(item: ShopItem): {
  equipment: Equipment;
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
} {
  return {
    description: item.description,
    equipment: item.equipment ? newEquipment(item.equipment) : catalogEquipment(item.description),
    weight: item.weight,
    tags: item.tags,
    uses: item.uses,
  };
}
