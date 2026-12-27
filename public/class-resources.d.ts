type Moves = readonly string[] | null | undefined;
type Maxes = { favor: number; cunning: number; power: number; mettle: number };

export function abilityMod(score: number): number;
export function powerMax(level: number, intMod: number): number;
export function favorMax(level: number, wisMod: number): number;
export function cunningMax(level: number, intMod: number): number;
export function mettleMax(level: number, advancedMoves: Moves): number;
export function memorizedSpellLimit(level: number, intMod: number, advancedMoves: Moves): number;
export function classResourceMaxes(doc: {
  level: number; INT: number; WIS: number; advanced_moves?: Moves;
}): Maxes;
export function resourceCurrent(key: keyof Maxes, current: number, previousMax: number, nextMax: number): number;
