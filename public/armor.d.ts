import type { Weapon } from "./weapons.js";
export type Equipment = Weapon | { slot: "armor" | "shield" | "none"; value?: number };
export function itemArmor(item: ArmorItem): number;
type ArmorItem = { equipment?: Equipment; description?: string; tags?: string | null; equipped?: boolean };
export function armorSlot(item: ArmorItem): "armor" | "shield" | null;
export function normalizeEquipment(gear: ArmorItem[]): void;
export function armorFromGear(gear: ReadonlyArray<ArmorItem>): number;
