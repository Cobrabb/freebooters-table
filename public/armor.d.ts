export function tagsHaveArmorStat(tags: string): boolean;
export function armorBonusFromTags(tags: string): number;
type ArmorItem = { description?: string; tags?: string | null; equipped?: boolean };
export function armorSlot(item: ArmorItem): "armor" | "shield" | null;
export function normalizeEquipment(gear: ArmorItem[]): void;
export function armorFromGear(gear: ReadonlyArray<ArmorItem>): number;
