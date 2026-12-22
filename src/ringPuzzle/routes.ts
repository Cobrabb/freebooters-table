/**
 * HTTP routes for the one-off ring puzzle. Not a generic puzzle API.
 */
import { Router } from "express";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import {
  isJudgeSession,
  requireJudge,
  requireSession,
  type AuthedRequest,
} from "../auth/middleware.js";
import { resolvePlayerId } from "../auth/player.js";
import {
  RING_DEFAULT_LAYOUT,
  generateRingLayout,
  ringBestRoute,
  ringStartKey,
  ringState,
} from "./engine.js";
import {
  applyRingMove,
  getRingPuzzle,
  installRingLayout,
  loadVerifiedRingLayout,
  preparedLayout,
  resetRingPuzzle,
  ringGmSnapshot,
  toRingPublicView,
  undoRingPuzzle,
} from "./store.js";
import { RING_PUZZLE_ONE_OFF } from "./oneOff.js";

void RING_PUZZLE_ONE_OFF;

export type RingPuzzleEventSink = {
  broadcastRingPuzzle?: (payload: unknown) => void;
};

function publicPayload(
  db: AppDatabase,
  req: AuthedRequest,
  playerId: string,
) {
  const puzzle = getRingPuzzle(db);
  return {
    ok: true,
    oneOff: true,
    isJudge: isJudgeSession(req.session),
    playerId,
    puzzle: toRingPublicView(puzzle),
  };
}

const NAMES = ["Outer ring", "Second ring", "Third ring", "Fourth ring", "Inner ring"];
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const ACTION_NAME: Record<string, string> = {
  in: "Inward",
  out: "Outward",
  cw: "Clockwise",
  ccw: "Counterclockwise",
};

function place(k: number): string {
  const q = ringState(k);
  if (q.r === 0) return "South entrance";
  if (q.r === 7) return "Northern treasure";
  if (q.r === 6) return "Heart of the vault";
  return `${NAMES[q.r - 1]} · ${COMPASS[q.a]}`;
}

function routeLines(
  path: Array<{ k: number; action: string; burn: number }> | null,
) {
  if (!path) return [];
  return path.map(
    (n) =>
      `${ACTION_NAME[n.action] ?? n.action} → ${place(n.k)}${n.burn ? ` · +${n.burn} fire` : ""}`,
  );
}

export function createRingPuzzleRouter(
  env: AppEnv,
  db: AppDatabase,
  events: RingPuzzleEventSink = {},
): Router {
  const router = Router();
  router.use(requireSession(env, db));

  function emit(dbNow: AppDatabase): void {
    events.broadcastRingPuzzle?.({
      type: "ringPuzzle.updated",
      oneOff: true,
      puzzle: toRingPublicView(getRingPuzzle(dbNow)),
    });
  }

  router.get("/", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    res.json(publicPayload(db, req, playerId));
  });

  router.post("/move", (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const action = (req.body as { action?: unknown } | undefined)?.action;
    if (typeof action !== "string") {
      res.status(400).json({ ok: false, error: "bad_action" });
      return;
    }
    const result = applyRingMove(db, playerId, action);
    if (!result.ok) {
      const status = result.error === "locked" ? 403 : 400;
      res.status(status).json({ ok: false, error: result.error });
      return;
    }
    emit(db);
    res.json(publicPayload(db, req, playerId));
  });

  router.get("/gm", requireJudge(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const snap = ringGmSnapshot(db);
    const c = preparedLayout(getRingPuzzle(db));
    const k = getRingPuzzle(db).k;
    res.json({
      ...publicPayload(db, req, playerId),
      gm: {
        ...snap,
        currentSolution: routeLines(ringBestRoute(c, k)),
        initialSolution: routeLines(ringBestRoute(c)),
        bonusSolution: routeLines(ringBestRoute(c, ringStartKey(), true)),
      },
    });
  });

  router.post("/reset", requireJudge(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    resetRingPuzzle(db);
    emit(db);
    res.json(publicPayload(db, req, playerId));
  });

  router.post("/undo", requireJudge(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const result = undoRingPuzzle(db);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    emit(db);
    res.json(publicPayload(db, req, playerId));
  });

  router.post("/default", requireJudge(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    installRingLayout(db, RING_DEFAULT_LAYOUT);
    emit(db);
    res.json({
      ...publicPayload(db, req, playerId),
      message: "Original layout restored.",
    });
  });

  router.post("/load", requireJudge(env, db), (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const body = req.body as { layout?: unknown } | undefined;
    let raw = body?.layout;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        res.status(400).json({ ok: false, error: "invalid_layout" });
        return;
      }
    }
    const result = loadVerifiedRingLayout(db, raw);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    emit(db);
    res.json({
      ...publicPayload(db, req, playerId),
      message: "Verified layout loaded.",
    });
  });

  router.post("/generate", requireJudge(env, db), async (req: AuthedRequest, res) => {
    const playerId = resolvePlayerId(req, res, env);
    const body = (req.body ?? {}) as {
      min?: unknown;
      max?: unknown;
      count?: unknown;
      depth?: unknown;
    };
    const min = Number(body.min);
    const max = Number(body.max);
    const count = Number(body.count);
    const depth = Number(body.depth);
    if (
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min < 4 ||
      max > 60 ||
      max < min ||
      ![3, 4, 5, 6].includes(count) ||
      ![1, 2, 3, 4, 5].includes(depth)
    ) {
      res.status(400).json({ ok: false, error: "bad_generate" });
      return;
    }
    const current = getRingPuzzle(db).layout;
    const found = await generateRingLayout({ min, max, count, depth, current });
    if (!found) {
      res.status(409).json({ ok: false, error: "no_layout" });
      return;
    }
    installRingLayout(db, { p: found.layout.p, t: found.layout.t });
    emit(db);
    res.json({
      ...publicPayload(db, req, playerId),
      message: `Verified ${found.moves}-move damage-free vault generated.`,
    });
  });

  return router;
}
