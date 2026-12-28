import { carriedWeight, normalizeWeight } from "../../public/load.js";
/**
 * Player note document — freetext body plus optional carry/gear section
 * matching the character sheet load UI.
 */

export type NoteGearItem = {
  description: string;
  weight: number;
  tags: string;
  uses: number | null;
};

export type NoteVisibility = "private" | "public" | "open";

export const NOTE_VISIBILITIES: NoteVisibility[] = [
  "private",
  "public",
  "open",
];

/** Hard cap on freetext body (UTF-16 code units ≈ JS string length). */
export const NOTE_BODY_MAX = 32_000;

export type NoteDocument = {
  body: string;
  /** When true, carry section is shown above the freetext. Hiding does not clear gear. */
  showCarry: boolean;
  capacity_mod: number;
  capacity: number;
  carried: number;
  gear: NoteGearItem[];
};

export function emptyNoteDocument(): NoteDocument {
  return {
    body: "",
    showCarry: false,
    capacity_mod: 0,
    capacity: 0,
    carried: 0,
    gear: [],
  };
}

function clampBody(raw: unknown): string {
  if (typeof raw !== "string") return "";
  if (raw.length <= NOTE_BODY_MAX) return raw;
  return raw.slice(0, NOTE_BODY_MAX);
}

function normalizeGear(raw: unknown): NoteGearItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const row =
      item && typeof item === "object"
        ? (item as Record<string, unknown>)
        : {};
    const usesRaw = row.uses;
    let uses: number | null = null;
    if (usesRaw !== null && usesRaw !== undefined && usesRaw !== "") {
      const n = Math.floor(Number(usesRaw));
      uses = Number.isFinite(n) ? n : null;
    }
    return {
      description: typeof row.description === "string" ? row.description : "",
      weight: normalizeWeight(row.weight),
      tags: typeof row.tags === "string" ? row.tags : "",
      uses,
    };
  });
}

export function parseVisibility(raw: unknown): NoteVisibility | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "private" || v === "public" || v === "open") return v;
  return null;
}

/** Merge patch onto base; recompute carried from gear. */
export function mergeNoteDocument(
  base: NoteDocument,
  patch: Record<string, unknown>,
): NoteDocument {
  const next: NoteDocument = {
    ...base,
    gear: base.gear.map((g) => ({ ...g, weight: normalizeWeight(g.weight) })),
  };

  if ("body" in patch) next.body = clampBody(patch.body);
  if ("showCarry" in patch) next.showCarry = !!patch.showCarry;
  if ("capacity_mod" in patch) {
    const n = Number(patch.capacity_mod);
    next.capacity_mod = Number.isFinite(n) ? n : next.capacity_mod;
  }
  if ("gear" in patch) next.gear = normalizeGear(patch.gear);

  next.carried = carriedWeight(next.gear);
  // Capacity is load-mod driven for notes (no STR score); keep capacity field in sync.
  next.capacity = Number(next.capacity_mod) || 0;

  return next;
}
