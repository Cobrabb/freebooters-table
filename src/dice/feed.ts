export type PublicRollPart = {
  formula: string;
  results: number[];
  faces: { sides: number; value: number }[];
  modifier: number;
  total: number;
};

export type CombinedPublicRoll = PublicRollPart & {
  parts?: PublicRollPart[];
};

/** One table action becomes one public roll. A single formula stays ungrouped. */
export function combinePublicRolls(
  parts: PublicRollPart[],
): CombinedPublicRoll | null {
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    const only = parts[0]!;
    return {
      formula: only.formula,
      results: [...only.results],
      faces: only.faces.map((face) => ({ ...face })),
      modifier: only.modifier,
      total: only.total,
    };
  }
  return {
    formula: parts.map((part) => part.formula).join(" · "),
    results: parts.flatMap((part) => part.results),
    faces: parts.flatMap((part) => part.faces.map((face) => ({ ...face }))),
    modifier: 0,
    total: parts.reduce((sum, part) => sum + part.total, 0),
    parts: parts.map((part) => ({
      formula: part.formula,
      results: [...part.results],
      faces: part.faces.map((face) => ({ ...face })),
      modifier: part.modifier,
      total: part.total,
    })),
  };
}
