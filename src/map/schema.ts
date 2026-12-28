import { z } from "zod";

const number = z.number();
const box = { x: number, y: number, width: number, height: number, angle: number };
const color = z.string().regex(/^(transparent|#[\da-f]{3,8})$/i);
const label = z.string().trim().min(1).max(200);

export const place = z.object({
  poi_id: label,
  name: label,
  type: label,
  status: label.optional(),
  tags: z.array(label).nullish().transform(tags => tags ?? []),
  description: z.string(),
  ...box,
});

// Only allow public geometry and display fields through, never Obsidian metadata.
export const worldMap = z.object({
  background: color,
  elements: z.array(z.object({
    ...box,
    type: z.enum(["line", "ellipse", "rectangle", "freedraw", "diamond", "text"]),
    points: z.array(z.tuple([number, number])).optional(),
    strokeColor: color, backgroundColor: color, strokeWidth: number,
    opacity: number, seed: number, roughness: number, fillStyle: label,
    text: z.string().optional(), fontSize: number.optional(),
  })).min(1),
  places: z.array(place),
});
