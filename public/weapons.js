// FotF 2019 Marketplace, pages 9-10. Only entries marked 2h require two hands.
const weapons = new Map([
  ["blackjack/sap", { slot: "weapon", damage: "1", hands: 1 }],
  ["staff", { slot: "weapon", damage: "1d4", hands: 2 }],
  ["knife", { slot: "weapon", damage: "1d4", hands: 1 }],
  ["hatchet", { slot: "weapon", damage: "1d4", hands: 1 }],
  ["dagger", { slot: "weapon", damage: "1d4", hands: 1 }],
  ["club/cudgel", { slot: "weapon", damage: "1d6", hands: 1 }],
  ["mace", { slot: "weapon", damage: "1d6", hands: 1 }],
  ["shortsword", { slot: "weapon", damage: "1d6", hands: 1 }],
  ["warhammer", { slot: "weapon", damage: "1d6", hands: 1 }],
  ["pick", { slot: "weapon", damage: "1d6", hands: 1 }],
  ["axe", { slot: "weapon", damage: "1d8", hands: 1 }],
  ["sword", { slot: "weapon", damage: "1d8", hands: 1 }],
  ["spear", { slot: "weapon", damage: "1d8", hands: 1 }],
  ["flail", { slot: "weapon", damage: "1d8", hands: 1 }],
  ["polearm", { slot: "weapon", damage: "1d10", hands: 2 }],
  ["great hammer", { slot: "weapon", damage: "1d10", hands: 2 }],
  ["great axe", { slot: "weapon", damage: "1d10", hands: 2 }],
  ["great sword", { slot: "weapon", damage: "1d10", hands: 2 }],
  ["throwing knife", { slot: "weapon", damage: "1d4", hands: 1 }],
  ["sling", { slot: "weapon", damage: "1d4", hands: 1 }],
  ["shortbow", { slot: "weapon", damage: "1d6", hands: 2 }],
  ["light crossbow", { slot: "weapon", damage: "1d6", hands: 2 }],
  ["longbow", { slot: "weapon", damage: "1d8", hands: 2 }],
  ["heavy crossbow", { slot: "weapon", damage: "1d8", hands: 2 }],
  ["prybar or shovel", { slot: "weapon", damage: "1d6", hands: 2 }],
]);

export function catalogWeapon(name) {
  const weapon = weapons.get(name.trim().toLowerCase());
  return weapon ? { ...weapon } : null;
}

export function parseDamage(raw) {
  if (typeof raw !== "string" || raw.length > 32) return null;
  const damage = raw.trim().toLowerCase().replace(/\s*([+-])\s*/g, "$1");
  return /^(?:\d+|[1-9]\d*d[1-9]\d*(?:[+-]\d+)?)$/.test(damage) ? damage : null;
}
