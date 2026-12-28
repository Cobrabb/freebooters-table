export function classLoadBase(className: string): number | null;
export function applyCarryCapacity(doc: {
  class: string;
  STR: number;
  capacity_mod: number;
  capacity: number;
}): void;
export function carriedWeight(gear: readonly { weight: number }[]): number;
