export type Weapon = { slot: "weapon"; damage: string; hands: 1 | 2; value?: never };
export function catalogWeapon(name: string): Weapon | null;
export function parseDamage(raw: unknown): string | null;
