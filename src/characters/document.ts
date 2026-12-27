import { armorFromGear } from "../gear/armor.js";

export type GearItem = {
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
};

export const ABILITY_SCORE_KEYS = [
  "strength",
  "constitution",
  "dexterity",
  "intelligence",
  "wisdom",
  "charisma",
  "luck",
] as const;

export type AbilityScoreKey = (typeof ABILITY_SCORE_KEYS)[number];

export const ABILITY_MAX_KEYS = [
  "strength_max",
  "constitution_max",
  "dexterity_max",
  "intelligence_max",
  "wisdom_max",
  "charisma_max",
  "luck_max",
] as const;

export type AbilityMaxKey = (typeof ABILITY_MAX_KEYS)[number];

/** Permanent (max) field for a temporary/current ability key. */
export function abilityMaxKey(score: AbilityScoreKey): AbilityMaxKey {
  return `${score}_max` as AbilityMaxKey;
}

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
  /** Temporary / current ability scores (mods use these). */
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
  /** Fighter favored weapon types (Favor Weapon choices; stackable). */
  favored_weapons: string[];
  /** Thief expertise areas (Tricks of the Trade choices; stackable). */
  expertise: string[];
  /** Cleric Disciple deity name (class feature, not gear). */
  deity: string;
  /** Cleric deity domains (two linked domains). */
  domains: string[];
  /** Cleric Disciple tenet. */
  tenet: string;
  /** Magic-User spellbook entries (class feature, not gear). */
  spells: SpellEntry[];
  /**
   * Magic-User current power (casting budget). Max is computed as
   * level + INT (minimum 1); current may briefly exceed max (e.g. Thaumaturge).
   */
  power: number;
  /**
   * Cleric current Favor. Max is computed as level + WIS (minimum 1).
   * Current cannot be held above max.
   */
  favor: number;
  /**
   * Thief current Cunning. Max is computed as level + INT (minimum 1).
   */
  cunning: number;
  /**
   * Fighter current mettle. Max is computed as level + 1, or level + 2
   * with the Veteran advanced move.
   */
  mettle: number;
  STR: number;
  CON: number;
  DEX: number;
  INT: number;
  WIS: number;
  CHA: number;
  LUC: number;
};

/** One inscribed spell; memorized flag tracks Study Spellbook / accidents. */
export type SpellEntry = {
  name: string;
  memorized: boolean;
};

/** Modifier from the temporary (current) score. Temporary may fall below 3 when burned. */
export function abilityMod(score: number): number {
  const s = Math.floor(Number(score));
  if (!Number.isFinite(s)) return 0;
  if (s <= 3) return -3;
  if (s <= 5) return -2;
  if (s <= 8) return -1;
  if (s <= 12) return 0;
  if (s <= 15) return 1;
  if (s <= 17) return 2;
  return 3;
}

/** Magic-User power maximum: current level + INT (minimum 1). */
export function powerMax(level: number, intMod: number): number {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const mod = Math.floor(Number(intMod) || 0);
  return Math.max(1, lv + mod);
}

/** Cleric Favor maximum: current level + WIS modifier (minimum 1). */
export function favorMax(level: number, wisMod: number): number {
  return powerMax(level, wisMod);
}

/** Thief Cunning maximum: current level + INT modifier (minimum 1). */
export function cunningMax(level: number, intMod: number): number {
  return powerMax(level, intMod);
}

/**
 * Fighter mettle maximum: current level + 1, or current level + 2 with Veteran.
 * Playbook states no separate minimum.
 */
export function mettleMax(
  level: number,
  advancedMoves: readonly string[] | null | undefined,
): number {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const veteran = Array.isArray(advancedMoves) && advancedMoves.includes("veteran");
  return lv + (veteran ? 2 : 1);
}

/**
 * Magic-User Study spellbook memorized count: level + 1, or level + INT
 * with the Wizard advanced move. Playbook states no separate minimum;
 * a memorized count cannot be negative.
 */
export function memorizedSpellLimit(
  level: number,
  intMod: number,
  advancedMoves: readonly string[] | null | undefined,
): number {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const wizard =
    Array.isArray(advancedMoves) && advancedMoves.includes("wizard");
  if (!wizard) return lv + 1;
  const mod = Math.floor(Number(intMod) || 0);
  return Math.max(0, lv + mod);
}

/**
 * Keep at most `limit` named memorized spells. Later extras in list order
 * are unmarked. Unnamed draft rows do not occupy a memorized slot.
 */
export function clampMemorizedSpells(
  spells: SpellEntry[],
  limit: number,
): SpellEntry[] {
  const cap = Math.max(0, Math.floor(Number(limit) || 0));
  let kept = 0;
  return spells.map((spell) => {
    if (!spell.memorized) return spell;
    if (!String(spell.name || "").trim()) return spell;
    if (kept < cap) {
      kept += 1;
      return spell;
    }
    return { ...spell, memorized: false };
  });
}

export function classResourceMaxes(doc: {
  level: number;
  WIS: number;
  INT: number;
  advanced_moves?: readonly string[] | null;
}): {
  favor: number;
  cunning: number;
  mettle: number;
  power: number;
} {
  return {
    favor: favorMax(doc.level, doc.WIS),
    cunning: cunningMax(doc.level, doc.INT),
    mettle: mettleMax(doc.level, doc.advanced_moves),
    power: powerMax(doc.level, doc.INT),
  };
}

function readResourceCurrent(value: unknown, fallback: number): number {
  return Math.max(0, Math.floor(asNumber(value, fallback)));
}

/**
 * Apply stored/patched class-resource currents.
 * Favor is always held at or below max.
 * Cunning, mettle, and power keep current when max rises; if max falls
 * below current, clamp — except power that already exceeded the previous max
 * (shipped Thaumaturge exceed).
 */
export function applyClassResourceCurrents(
  next: CharacterDocument,
  base: CharacterDocument,
  patch: Record<string, unknown>,
): void {
  const nextMax = classResourceMaxes(next);
  const prevMax = classResourceMaxes(base);
  const fullLoad =
    Object.prototype.hasOwnProperty.call(patch, "class") &&
    Object.prototype.hasOwnProperty.call(patch, "level");

  const resolve = (
    key: "favor" | "cunning" | "mettle" | "power",
    max: number,
  ): number => {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      return readResourceCurrent(patch[key], max);
    }
    if (fullLoad) return max;
    return readResourceCurrent(next[key], max);
  };

  next.favor = Math.min(resolve("favor", nextMax.favor), nextMax.favor);
  next.cunning = resolve("cunning", nextMax.cunning);
  next.mettle = resolve("mettle", nextMax.mettle);
  next.power = resolve("power", nextMax.power);

  if (nextMax.cunning < prevMax.cunning && next.cunning > nextMax.cunning) {
    next.cunning = nextMax.cunning;
  }
  if (nextMax.mettle < prevMax.mettle && next.mettle > nextMax.mettle) {
    next.mettle = nextMax.mettle;
  }
  if (
    nextMax.power < prevMax.power &&
    next.power > nextMax.power &&
    next.power <= prevMax.power
  ) {
    next.power = nextMax.power;
  }
}

/** Clamp currents after level / ability / Veteran changes. Does not raise current. */
export function clampClassResourcesAfterMaxChange(
  doc: CharacterDocument,
  prevMax: { favor: number; cunning: number; mettle: number; power: number },
): void {
  const nextMax = classResourceMaxes(doc);
  doc.favor = Math.min(
    readResourceCurrent(doc.favor, nextMax.favor),
    nextMax.favor,
  );
  doc.cunning = readResourceCurrent(doc.cunning, nextMax.cunning);
  doc.mettle = readResourceCurrent(doc.mettle, nextMax.mettle);
  doc.power = readResourceCurrent(doc.power, nextMax.power);
  if (nextMax.cunning < prevMax.cunning && doc.cunning > nextMax.cunning) {
    doc.cunning = nextMax.cunning;
  }
  if (nextMax.mettle < prevMax.mettle && doc.mettle > nextMax.mettle) {
    doc.mettle = nextMax.mettle;
  }
  if (
    nextMax.power < prevMax.power &&
    doc.power > nextMax.power &&
    doc.power <= prevMax.power
  ) {
    doc.power = nextMax.power;
  }
}

/**
 * Class Load (carry base). Capacity = this + STR modifier.
 * Cleric 8, Fighter 10, Thief 6, Magic-User 4.
 * Null when the class is not one of those four.
 */
export function classLoadBase(className: string): number | null {
  const n = String(className || "").trim().toLowerCase();
  if (n.startsWith("fight")) return 10;
  if (n.startsWith("cler")) return 8;
  if (n.startsWith("thief")) return 6;
  if (n.startsWith("magic")) return 4;
  return null;
}

/** Set Load from class (when recognized) and Capacity from STR + Load. */
export function applyCarryCapacity(doc: CharacterDocument): void {
  const load = classLoadBase(doc.class);
  if (load != null) doc.capacity_mod = load;
  else if (!Number.isFinite(doc.capacity_mod)) doc.capacity_mod = 0;
  const str = Number(doc.STR);
  doc.capacity = (Number.isFinite(str) ? str : 0) + doc.capacity_mod;
}

export function isMagicUserClass(className: string): boolean {
  return /^magic/i.test(String(className || "").trim());
}

function clampPermanent(score: number): number {
  return Math.max(3, Math.min(18, Math.floor(score)));
}

/** Temporary scores may burn below 3; keep a wide but finite range. */
function clampTemporary(score: number): number {
  return Math.max(-6, Math.min(18, Math.floor(score)));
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
  const doc: CharacterDocument = {
    character_name: name,
    level: 1,
    class: "Fighter",
    silver_on_hand: 0,
    silver_in_stash: 0,
    gear: [],
    capacity_mod: 0,
    capacity: 0,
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
    favored_weapons: [],
    expertise: [],
    deity: "",
    domains: [],
    tenet: "",
    spells: [],
    power: 1,
    favor: 1,
    cunning: 1,
    mettle: 2,
    STR: mod,
    CON: mod,
    DEX: mod,
    INT: mod,
    WIS: mod,
    CHA: mod,
    LUC: mod,
  };
  applyCarryCapacity(doc);
  const maxes = classResourceMaxes(doc);
  doc.favor = maxes.favor;
  doc.cunning = maxes.cunning;
  doc.mettle = maxes.mettle;
  doc.power = maxes.power;
  return doc;
}

function asNumber(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export const MAX_FAVORED_WEAPONS = 3;
export const MAX_EXPERTISE = 5;
export const MAX_DOMAINS = 2;
export const MAX_SPELLS = 40;

/** Prod / chargen shape: gear row `Spell: Blight Ray`, tags: "spell". */
export const SPELL_GEAR_RE = /^Spell:\s*(.+)$/i;

/** Unique string list (preserves order); used for favored weapons / expertise. */
function normalizeChoiceList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const value = item.trim().slice(0, 64);
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function extractExpertiseFromGearRaw(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const found: string[] = [];
  for (const item of raw) {
    const row =
      item && typeof item === "object"
        ? (item as Record<string, unknown>)
        : null;
    const desc = row ? asString(row.description) : "";
    const m = /^Expertise:\s*(.+)$/i.exec(desc);
    if (!m?.[1]) continue;
    const value = m[1].trim();
    if (value) found.push(value);
  }
  return normalizeChoiceList(found, MAX_EXPERTISE);
}

export function parseSpellGearDescription(description: string): string | null {
  const m = SPELL_GEAR_RE.exec(String(description || "").trim());
  if (!m?.[1]) return null;
  const name = m[1].trim().slice(0, 80);
  return name || null;
}

/** Legacy chargen wrote starting spells as gear `Spell: …` (all memorized). */
export function extractSpellsFromGearRaw(raw: unknown): SpellEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SpellEntry[] = [];
  for (const item of raw) {
    const row =
      item && typeof item === "object"
        ? (item as Record<string, unknown>)
        : null;
    const desc = row ? asString(row.description) : "";
    const name = parseSpellGearDescription(desc);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, memorized: true });
    if (out.length >= MAX_SPELLS) break;
  }
  return out;
}

function normalizeSpells(raw: unknown): SpellEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SpellEntry[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const name = item.trim().slice(0, 80);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, memorized: true });
    } else if (item && typeof item === "object") {
      const row = item as Record<string, unknown>;
      const name = asString(row.name).trim().slice(0, 80);
      // Keep unnamed draft rows so Add spell can wait for a name or Remove.
      if (name) {
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
      }
      out.push({ name, memorized: Boolean(row.memorized) });
    }
    if (out.length >= MAX_SPELLS) break;
  }
  return out;
}

/**
 * Prod shape (Charles / Jeff, inspected 2026-12-13):
 *   Disciple of Zimvance (Light/Life): Can't Stop Won't Stop Healing
 * tags: "feature". Domain (with deity/tenet) is a class feature, not gear.
 */
export const DISCIPLE_GEAR_RE =
  /^Disciple of\s+(.+?)\s+\(([^/]+)\/([^)]+)\):\s*(.+)$/i;

export type DiscipleFields = {
  deity: string;
  domains: string[];
  tenet: string;
};

export function parseDiscipleGearDescription(
  description: string,
): DiscipleFields | null {
  const m = DISCIPLE_GEAR_RE.exec(String(description || "").trim());
  if (!m) return null;
  const deity = m[1]!.trim().slice(0, 80);
  const d1 = m[2]!.trim().slice(0, 40);
  const d2 = m[3]!.trim().slice(0, 40);
  const tenet = m[4]!.trim().slice(0, 120);
  if (!deity || !d1 || !d2 || !tenet) return null;
  return { deity, domains: [d1, d2], tenet };
}

export function extractDiscipleFromGearRaw(
  raw: unknown,
): DiscipleFields | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    const row =
      item && typeof item === "object"
        ? (item as Record<string, unknown>)
        : null;
    const desc = row ? asString(row.description) : "";
    const parsed = parseDiscipleGearDescription(desc);
    if (parsed) return parsed;
  }
  return null;
}

function isLegacyFeatureGear(description: string): boolean {
  return (
    /^Expertise:\s*/i.test(description) ||
    DISCIPLE_GEAR_RE.test(description.trim()) ||
    SPELL_GEAR_RE.test(description.trim())
  );
}

function normalizeGear(raw: unknown): GearItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 40)
    .map((item) => {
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
    })
    // Expertise / Disciple Domain are class features, not possessions.
    .filter((item) => !isLegacyFeatureGear(item.description));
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
          key !== "advanced_moves" &&
          key !== "favored_weapons" &&
          key !== "expertise" &&
          key !== "domains" &&
          key !== "spells",
      ),
    ),
  } as CharacterDocument;

  const rawGear = "gear" in patch ? patch.gear : next.gear;
  if ("gear" in patch) next.gear = normalizeGear(patch.gear);
  else next.gear = normalizeGear(next.gear);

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
  if ("favored_weapons" in patch) {
    next.favored_weapons = normalizeChoiceList(
      patch.favored_weapons,
      MAX_FAVORED_WEAPONS,
    );
  } else if (!Array.isArray(next.favored_weapons)) {
    next.favored_weapons = [];
  } else {
    next.favored_weapons = normalizeChoiceList(
      next.favored_weapons,
      MAX_FAVORED_WEAPONS,
    );
  }
  if ("expertise" in patch) {
    next.expertise = normalizeChoiceList(patch.expertise, MAX_EXPERTISE);
  } else if (!Array.isArray(next.expertise)) {
    next.expertise = extractExpertiseFromGearRaw(rawGear);
  } else {
    next.expertise = normalizeChoiceList(next.expertise, MAX_EXPERTISE);
    if (next.expertise.length === 0) {
      next.expertise = extractExpertiseFromGearRaw(rawGear);
    }
  }

  const legacyDisciple = extractDiscipleFromGearRaw(rawGear);
  if ("domains" in patch) {
    next.domains = normalizeChoiceList(patch.domains, MAX_DOMAINS);
  } else if (!Array.isArray(next.domains)) {
    next.domains = legacyDisciple?.domains ?? [];
  } else {
    next.domains = normalizeChoiceList(next.domains, MAX_DOMAINS);
    if (next.domains.length === 0 && legacyDisciple) {
      next.domains = legacyDisciple.domains;
    }
  }
  next.deity = asString(next.deity, "").trim().slice(0, 80);
  next.tenet = asString(next.tenet, "").trim().slice(0, 120);
  if (!next.deity && legacyDisciple) next.deity = legacyDisciple.deity;
  if (!next.tenet && legacyDisciple) next.tenet = legacyDisciple.tenet;

  const legacySpells = extractSpellsFromGearRaw(rawGear);
  if ("spells" in patch) {
    next.spells = normalizeSpells(patch.spells);
  } else if (!Array.isArray(next.spells)) {
    next.spells = legacySpells;
  } else {
    next.spells = normalizeSpells(next.spells);
    if (next.spells.length === 0 && legacySpells.length > 0) {
      next.spells = legacySpells;
    }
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
  // Current HP never exceeds max. Manual/judge hp_max edits do not auto-bump
  // current HP — only even level-up (applyLevelUp) raises both by the same delta.
  next.hp_max = Math.max(0, Math.floor(asNumber(next.hp_max, 0)));
  next.hp = Math.max(0, Math.floor(asNumber(next.hp, 0)));
  next.hp = Math.min(next.hp, next.hp_max);
  next.appearance = asString(next.appearance).slice(0, 2000);
  next.traits = asString(next.traits).slice(0, 2000);
  next.heritage = asString(next.heritage).slice(0, 2000);
  next.alignment = asString(next.alignment).slice(0, 2000);

  // Legacy sheets stored one score per ability (no *_max). Detect a full
  // legacy ability block so partial patches (e.g. only luck) keep permanent.
  const patchHasMax = ABILITY_MAX_KEYS.some((k) =>
    Object.prototype.hasOwnProperty.call(patch, k),
  );
  const legacyAbilityCount = ABILITY_SCORE_KEYS.filter((k) =>
    Object.prototype.hasOwnProperty.call(patch, k),
  ).length;
  const legacyAbilities = !patchHasMax && legacyAbilityCount >= 7;

  for (const key of ABILITY_SCORE_KEYS) {
    const maxKey = abilityMaxKey(key);
    const current = asNumber(next[key], 10);
    let permanent: number;
    if (Object.prototype.hasOwnProperty.call(patch, maxKey)) {
      permanent = asNumber(patch[maxKey], current);
    } else if (legacyAbilities) {
      permanent = current;
    } else {
      permanent = asNumber(next[maxKey], current);
    }
    next[maxKey] = clampPermanent(permanent);
    next[key] = clampTemporary(current);
  }

  next.STR = abilityMod(next.strength);
  next.CON = abilityMod(next.constitution);
  next.DEX = abilityMod(next.dexterity);
  next.INT = abilityMod(next.intelligence);
  next.WIS = abilityMod(next.wisdom);
  next.CHA = abilityMod(next.charisma);
  next.LUC = abilityMod(next.luck);
  // Load and capacity follow class + current STR. Patched numbers do not stick.
  applyCarryCapacity(next);
  next.carried = next.gear.reduce((sum, g) => sum + (Number(g.weight) || 0), 0);
  next.gear = normalizeGear(next.gear);
  // Armor is derived from gear tag statistics (e.g. "1 armor", "+1 armor"),
  // same way carried is derived from gear weights.
  next.armor = armorFromGear(next.gear);

  applyClassResourceCurrents(next, base, patch);

  if (isMagicUserClass(next.class)) {
    next.spells = clampMemorizedSpells(
      next.spells,
      memorizedSpellLimit(next.level, next.INT, next.advanced_moves),
    );
  }

  return next;
}

/**
 * Fields players cannot change via sheet PATCH (chargen / level-up / judge only).
 * Level-up POST still writes these through updateCharacter directly.
 */
export const PLAYER_LOCKED_DOCUMENT_KEYS = [
  "class",
  "heritage",
  "hp_max",
  "xp",
  "level",
  "favored_weapons",
  "expertise",
  "deity",
  "domains",
  "tenet",
] as const;

export type PlayerLockedDocumentKey =
  (typeof PLAYER_LOCKED_DOCUMENT_KEYS)[number];

/** Drop player-locked keys from a PATCH body so owners cannot spoof them. */
export function stripPlayerLockedFields(
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...patch };
  for (const key of PLAYER_LOCKED_DOCUMENT_KEYS) {
    delete next[key];
  }
  return next;
}
