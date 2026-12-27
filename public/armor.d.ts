export function tagsHaveArmorStat(tags: string): boolean;
export function armorBonusFromTags(tags: string): number;
export function armorFromGear(gear: ReadonlyArray<{ tags?: string | null }>): number;
