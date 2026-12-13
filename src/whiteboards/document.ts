/**
 * Player whiteboard document — signature_pad stroke groups plus canvas size.
 */

import { parseVisibility, type NoteVisibility } from "../notes/document.js";

export type WhiteboardVisibility = NoteVisibility;

export const WHITEBOARD_VISIBILITIES: WhiteboardVisibility[] = [
  "private",
  "public",
  "open",
];

/** Default canvas CSS pixels: fits a small/medium table pane without scrolling. */
export const WHITEBOARD_WIDTH = 1280;
export const WHITEBOARD_HEIGHT = 520;

/** Cap persisted stroke groups (undo still covers ≥10 on a typical board). */
export const WHITEBOARD_STROKES_MAX = 400;

/** Hard cap on serialized document JSON (UTF-16 code units). */
export const WHITEBOARD_JSON_MAX = 180_000;

export const WHITEBOARD_UNDO_MIN = 10;

export type WhiteboardPoint = {
  x: number;
  y: number;
  time: number;
  pressure: number;
};

export type WhiteboardStroke = {
  dotSize: number;
  minWidth: number;
  maxWidth: number;
  penColor: string;
  velocityFilterWeight: number;
  compositeOperation: string;
  points: WhiteboardPoint[];
};

export type WhiteboardDocument = {
  width: number;
  height: number;
  strokes: WhiteboardStroke[];
};

export function emptyWhiteboardDocument(): WhiteboardDocument {
  return {
    width: WHITEBOARD_WIDTH,
    height: WHITEBOARD_HEIGHT,
    strokes: [],
  };
}

export { parseVisibility };

function clampSize(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePoint(raw: unknown): WhiteboardPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const x = Number(row.x);
  const y = Number(row.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const time = Number(row.time);
  const pressure = Number(row.pressure);
  return {
    x,
    y,
    time: Number.isFinite(time) ? time : 0,
    pressure: Number.isFinite(pressure) ? pressure : 0.5,
  };
}

function normalizeStroke(raw: unknown): WhiteboardStroke | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const pointsRaw = Array.isArray(row.points) ? row.points : [];
  const points: WhiteboardPoint[] = [];
  for (const p of pointsRaw) {
    const point = normalizePoint(p);
    if (point) points.push(point);
  }
  const minWidth = Number(row.minWidth);
  const maxWidth = Number(row.maxWidth);
  const dotSize = Number(row.dotSize);
  const velocity = Number(row.velocityFilterWeight);
  const penColor = typeof row.penColor === "string" ? row.penColor : "#111111";
  const composite =
    typeof row.compositeOperation === "string"
      ? row.compositeOperation
      : "source-over";
  return {
    dotSize: Number.isFinite(dotSize) ? dotSize : 0,
    minWidth: Number.isFinite(minWidth) ? minWidth : 1,
    maxWidth: Number.isFinite(maxWidth) ? maxWidth : 2,
    penColor: penColor.slice(0, 32),
    velocityFilterWeight: Number.isFinite(velocity) ? velocity : 0.7,
    compositeOperation: composite.slice(0, 32),
    points,
  };
}

function normalizeStrokes(raw: unknown): WhiteboardStroke[] {
  if (!Array.isArray(raw)) return [];
  const out: WhiteboardStroke[] = [];
  for (const item of raw) {
    const stroke = normalizeStroke(item);
    if (stroke) out.push(stroke);
    if (out.length >= WHITEBOARD_STROKES_MAX) break;
  }
  return out;
}

export function mergeWhiteboardDocument(
  base: WhiteboardDocument,
  patch: Record<string, unknown>,
): WhiteboardDocument {
  const next: WhiteboardDocument = {
    width: base.width,
    height: base.height,
    strokes: base.strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({ ...p })),
    })),
  };

  if ("width" in patch) {
    next.width = clampSize(patch.width, WHITEBOARD_WIDTH, 240, WHITEBOARD_WIDTH);
  }
  if ("height" in patch) {
    next.height = clampSize(
      patch.height,
      WHITEBOARD_HEIGHT,
      160,
      WHITEBOARD_HEIGHT,
    );
  }
  if ("strokes" in patch) next.strokes = normalizeStrokes(patch.strokes);

  return next;
}

export function whiteboardJsonSize(doc: WhiteboardDocument): number {
  return JSON.stringify(doc).length;
}
