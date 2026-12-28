export function classLoadBase(className: string): number | null;
export function applyCarryCapacity(doc: {
  class: string;
  STR: number;
  capacity_mod: number;
  capacity: number;
}): void;
export function normalizeWeight(value: unknown): number;
export function readWeightInput(input: { value: string }): number;
export function carriedWeight(gear: readonly { weight: number }[]): number;
