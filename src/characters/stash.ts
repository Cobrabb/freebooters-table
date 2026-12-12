import type { CharacterDocument } from "./document.js";

export const STASH_COST_SP = 100;
export const STASH_MAX = 100;
export const INHERIT_SILVER_PER_STASH = 10;

export type BankStashResult =
  | {
      ok: true;
      document: CharacterDocument;
      retired: boolean;
    }
  | {
      ok: false;
      error: "insufficient_silver" | "stash_full";
    };

/**
 * Bank It: spend 100 sp from on-hand → +1 stash circle + 1 XP.
 * At 100 circles the freebooter can retire.
 */
export function bankStash(doc: CharacterDocument): BankStashResult {
  const onHand = Math.max(0, Math.floor(Number(doc.silver_on_hand) || 0));
  const stash = Math.max(
    0,
    Math.min(STASH_MAX, Math.floor(Number(doc.silver_in_stash) || 0)),
  );
  if (stash >= STASH_MAX) {
    return { ok: false, error: "stash_full" };
  }
  if (onHand < STASH_COST_SP) {
    return { ok: false, error: "insufficient_silver" };
  }
  const next: CharacterDocument = {
    ...doc,
    silver_on_hand: onHand - STASH_COST_SP,
    silver_in_stash: stash + 1,
    xp: Math.max(0, Math.min(300, Math.floor(Number(doc.xp) || 0) + 1)),
  };
  return {
    ok: true,
    document: next,
    retired: next.silver_in_stash >= STASH_MAX,
  };
}

/** Inheritance from a dead freebooter: 1 XP or 10 sp per stash circle. */
export function inheritanceAmounts(stashCircles: number): {
  xp: number;
  silver: number;
} {
  const n = Math.max(0, Math.floor(Number(stashCircles) || 0));
  return {
    xp: n,
    silver: n * INHERIT_SILVER_PER_STASH,
  };
}

/**
 * Split stash circles between XP and silver.
 * Each circle is either 1 XP or 10 sp; xpCircles + silverCircles must equal stash.
 */
export function splitInheritance(
  stashCircles: number,
  xpCircles: number,
  silverCircles: number,
):
  | { ok: true; xp: number; silver: number; xpCircles: number; silverCircles: number }
  | { ok: false; error: "invalid_split" } {
  const stash = Math.max(0, Math.floor(Number(stashCircles) || 0));
  const xp = Math.floor(Number(xpCircles));
  const silverParts = Math.floor(Number(silverCircles));
  if (
    !Number.isFinite(xp) ||
    !Number.isFinite(silverParts) ||
    xp < 0 ||
    silverParts < 0 ||
    xp + silverParts !== stash
  ) {
    return { ok: false, error: "invalid_split" };
  }
  return {
    ok: true,
    xp,
    silver: silverParts * INHERIT_SILVER_PER_STASH,
    xpCircles: xp,
    silverCircles: silverParts,
  };
}
