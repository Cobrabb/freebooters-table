export type GearItem = {
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
};

export type AbilityMarks = {
  strength: number;
  constitution: number;
  dexterity: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
  luck: number;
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
  /** Permanent maxima; current scores may be lower when burned. */
  strength_max: number;
  constitution_max: number;
  dexterity_max: number;
  intelligence_max: number;
  wisdom_max: number;
  charisma_max: number;
  luck_max: number;
  /** Circles marked toward raising each ability max (0–5). */
  ability_marks: AbilityMarks;
  /** Advanced Move ids taken from the class playbook. */
  advanced_moves: string[];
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

function emptyMarks(): AbilityMarks {
  return {
    strength: 0,
    constitution: 0,
    dexterity: 0,
    intelligence: 0,
    wisdom: 0,
    charisma: 0,
    luck: 0,
  };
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
    strength_max: base,
    constitution_max: base,
    dexterity_max: base,
    intelligence_max: base,
    wisdom_max: base,
    charisma_max: base,
    luck_max: base,
    ability_marks: emptyMarks(),
    advanced_moves: [],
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

function normalizeMarks(raw: unknown, fallback: AbilityMarks): AbilityMarks {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = emptyMarks();
  for (const key of Object.keys(out) as Array<keyof AbilityMarks>) {
    out[key] = Math.max(
      0,
      Math.min(5, Math.floor(asNumber(src[key], fallback[key] ?? 0))),
    );
  }
  return out;
}

function normalizeMoveIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const id = item.trim().slice(0, 64);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 20) break;
  }
  return out;
}

const SCORE_KEYS = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
  "luck",
] as const;

/** Deep-merge patch onto base; recompute mods/capacity/carried. */
export function mergeDocument(
  base: CharacterDocument,
  patch: Record<string, unknown>,
): CharacterDocument {
  const next: CharacterDocument = {
    ...base,
    ...Object.fromEntries(
      Object.entries(patch).filter(
        ([key]) =>
          key in base &&
          key !== "gear" &&
          key !== "ability_marks" &&
          key !== "advanced_moves",
      ),
    ),
  } as CharacterDocument;

  if ("gear" in patch) next.gear = normalizeGear(patch.gear);
  if ("ability_marks" in patch) {
    next.ability_marks = normalizeMarks(patch.ability_marks, base.ability_marks);
  } else if (!next.ability_marks) {
    next.ability_marks = emptyMarks();
  } else {
    next.ability_marks = normalizeMarks(next.ability_marks, emptyMarks());
  }
  if ("advanced_moves" in patch) {
    next.advanced_moves = normalizeMoveIds(patch.advanced_moves);
  } else if (!Array.isArray(next.advanced_moves)) {
    next.advanced_moves = [];
  } else {
    next.advanced_moves = normalizeMoveIds(next.advanced_moves);
  }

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
  next.xp = Math.max(0, Math.min(300, Math.floor(asNumber(next.xp, 0))));
  next.capacity_mod = asNumber(next.capacity_mod, 2);
  next.armor = asNumber(next.armor, 0);
  next.hp = asNumber(next.hp, 0);
  next.hp_max = asNumber(next.hp_max, 0);
  next.appearance = asString(next.appearance).slice(0, 2000);
  next.traits = asString(next.traits).slice(0, 2000);
  next.heritage = asString(next.heritage).slice(0, 2000);
  next.alignment = asString(next.alignment).slice(0, 2000);

  for (const key of SCORE_KEYS) {
    const maxKey = `${key}_max` as const;
    const scoreFallback = asNumber(next[key], 10);
    let max = asNumber(next[maxKey], scoreFallback);
    max = Math.max(3, Math.min(18, Math.floor(max)));
    let current = Math.max(3, Math.min(18, Math.floor(scoreFallback)));
    if (current > max) max = current;
    next[maxKey] = max;
    next[key] = Math.min(max, current);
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
