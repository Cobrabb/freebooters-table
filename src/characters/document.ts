export type GearItem = {
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
};

/** App-bound Freebooters sheet document (Roll20 attr_* mapped without prefix). */
export type CharacterDocument = {
  character_name: string;
  level: number;
  class: string;
  silver_on_hand: number;
  silver_in_stash: number;
  gear: GearItem[];
  capacity_mod: number;
  capacity: number;
  carried: number;
  appearance: string;
  traits: string;
  heritage: string;
  alignment: string;
  xp: number;
  armor: number;
  hp: number;
  hp_max: number;
  strength: number;
  constitution: number;
  dexterity: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  luck: number;
  STR: number;
  CON: number;
  DEX: number;
  INT: number;
  WIS: number;
  CHA: number;
  LUC: number;
};

export function abilityMod(score: number): number {
  const s = Math.max(3, Math.min(18, Math.floor(score)));
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

export function emptyDocument(name = "Unnamed Freebooter"): CharacterDocument {
  const base = 10;
  const mod = abilityMod(base);
  return {
    character_name: name,
    level: 1,
    class: "Fighter",
    silver_on_hand: 0,
    silver_in_stash: 0,
    gear: [],
    capacity_mod: 2,
    capacity: mod + 2,
    carried: 0,
    appearance: "",
    traits: "",
    heritage: "",
    alignment: "",
    xp: 0,
    armor: 0,
    hp: 0,
    hp_max: 0,
    strength: base,
    constitution: base,
    dexterity: base,
    intelligence: base,
    wisdom: base,
    charisma: base,
    luck: base,
    STR: mod,
    CON: mod,
    DEX: mod,
    INT: mod,
    WIS: mod,
    CHA: mod,
    LUC: mod,
  };
}

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function normalizeGear(raw: unknown): GearItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).map((item) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<
      string,
      unknown
    >;
    return {
      description: asString(row.description).slice(0, 200),
      weight: asNumber(row.weight, 0),
      tags: asString(row.tags).slice(0, 120),
      uses:
        row.uses === null || row.uses === undefined || row.uses === ""
          ? null
          : asNumber(row.uses, 0),
    };
  });
}

/** Deep-merge patch onto base; recompute mods/capacity/carried. */
export function mergeDocument(
  base: CharacterDocument,
  patch: Record<string, unknown>,
): CharacterDocument {
  const next: CharacterDocument = {
    ...base,
    ...Object.fromEntries(
      Object.entries(patch).filter(([key]) => key in base && key !== "gear"),
    ),
  } as CharacterDocument;

  if ("gear" in patch) next.gear = normalizeGear(patch.gear);

  next.character_name = asString(next.character_name, base.character_name).slice(
    0,
    64,
  );
  next.class = asString(next.class, base.class).slice(0, 32);
  next.level = Math.max(1, Math.min(20, asNumber(next.level, 1)));
  next.silver_on_hand = Math.max(0, asNumber(next.silver_on_hand, 0));
  next.silver_in_stash = Math.max(
    0,
    Math.min(100, Math.floor(asNumber(next.silver_in_stash, 0))),
  );
  next.xp = Math.max(0, Math.min(200, Math.floor(asNumber(next.xp, 0))));
  next.capacity_mod = asNumber(next.capacity_mod, 2);
  next.armor = asNumber(next.armor, 0);
  next.hp = asNumber(next.hp, 0);
  next.hp_max = asNumber(next.hp_max, 0);
  next.appearance = asString(next.appearance).slice(0, 2000);
  next.traits = asString(next.traits).slice(0, 2000);
  next.heritage = asString(next.heritage).slice(0, 2000);
  next.alignment = asString(next.alignment).slice(0, 2000);

  for (const key of [
    "strength",
    "constitution",
    "dexterity",
    "intelligence",
    "wisdom",
    "charisma",
    "luck",
  ] as const) {
    next[key] = Math.max(3, Math.min(18, asNumber(next[key], 10)));
  }

  next.STR = abilityMod(next.strength);
  next.CON = abilityMod(next.constitution);
  next.DEX = abilityMod(next.dexterity);
  next.INT = abilityMod(next.intelligence);
  next.WIS = abilityMod(next.wisdom);
  next.CHA = abilityMod(next.charisma);
  next.LUC = abilityMod(next.luck);
  next.capacity = next.STR + next.capacity_mod;
  next.carried = next.gear.reduce((sum, g) => sum + (Number(g.weight) || 0), 0);
  next.gear = normalizeGear(next.gear);

  return next;
}
