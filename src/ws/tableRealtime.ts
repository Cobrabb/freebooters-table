import type { Server as HttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { readSessionFromRequest, type SessionRecord } from "../auth/session.js";
import { requestActor, type RequestActor } from "../auth/actor.js";
import { actorLogFields } from "../http/requestLog.js";
import { recordRoll } from "../history/log.js";
import { readPlayerId } from "../auth/player.js";
import { touchOwnerName } from "../characters/store.js";
import { touchNoteOwnerName } from "../notes/store.js";
import { touchWhiteboardOwnerName } from "../whiteboards/store.js";
import { parseFormula, rollDice } from "../dice/roll.js";
import { isJudgeOwner } from "../judge/owners.js";
import { isCharacterOfferedTo } from "../offers/store.js";
import type { SessionRole } from "../auth/session.js";

export type PresencePerson = {
  id: string;
  displayName: string;
  sessionId: string;
  playerId: string | null;
};

export type RollPart = {
  formula: string;
  results: number[];
  faces: { sides: number; value: number }[];
  modifier: number;
  total: number;
};

export type RollEvent = {
  id: string;
  roller: string;
  rollerId: string;
  formula: string;
  results: number[];
  faces: { sides: number; value: number }[];
  modifier: number;
  total: number;
  context?: string;
  /** Present when one table action published several formulas together. */
  parts?: RollPart[];
  timestamp: string;
};

type ClientState = {
  id: string;
  sessionId: string;
  playerId: string | null;
  role: SessionRole;
  displayName: string;
  socket: WebSocket;
  lastHeartbeat: number;
  /** Identity captured from the upgrade request (IP, user agent, session). */
  actor: RequestActor;
};

const ROLL_FEED_LIMIT = 20;
const HEARTBEAT_MS = 30_000;

function send(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

/** One stdout line per WebSocket action, same identity fields as `[req]` lines. */
function logWs(client: ClientState, action: string, extra: string): void {
  const actor = { ...client.actor, displayName: client.displayName };
  console.log(
    ["[ws]", action, extra, actorLogFields(actor)].filter(Boolean).join(" "),
  );
}

function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().slice(0, 32);
  return name.length > 0 ? name : null;
}

export type TableRealtimeHub = {
  wss: WebSocketServer;
  broadcastCharacter: (payload: unknown) => void;
  broadcastSuggestion: (payload: unknown) => void;
  broadcastNote: (payload: unknown) => void;
  broadcastShop: (payload: unknown) => void;
  broadcastWhiteboard: (payload: unknown) => void;
  broadcastOffer: (payload: unknown) => void;
  broadcastRingPuzzle: (payload: unknown) => void;
  broadcastDeathLog: (payload: unknown) => void;
  broadcastRoll: (event: Omit<RollEvent, "id" | "timestamp">) => void;
  /** Judge: update live presence displayName for an ft_player id. */
  setPlayerDisplayName: (playerId: string, displayName: string) => boolean;
};

/**
 * Authenticated `/ws` hub: presence join/leave/rename + authoritative dice.
 */
export function attachTableRealtime(
  server: HttpServer,
  env: AppEnv,
  db: AppDatabase,
): TableRealtimeHub {
  const clients = new Map<string, ClientState>();
  const recentRolls: RollEvent[] = [];

  const wss = new WebSocketServer({
    server,
    path: "/ws",
    verifyClient: (info, done) => {
      const session = readSessionFromRequest(db, env, info.req);
      if (!session) {
        done(false, 401, "Unauthorized");
        return;
      }
      (
        info.req as typeof info.req & {
          sessionId?: string;
          sessionRole?: SessionRole;
        }
      ).sessionId = session.id;
      (
        info.req as typeof info.req & { sessionRecord?: SessionRecord }
      ).sessionRecord = session;
      (
        info.req as typeof info.req & {
          sessionRole?: SessionRole;
        }
      ).sessionRole = session.role;
      done(true);
    },
  });

  /** HTTP rolls take the caller from the request context; socket rolls pass it. */
  function logRoll(event: RollEvent, actor?: RequestActor): void {
    try {
      recordRoll(
        db,
        {
          id: event.id,
          roller: event.roller,
          formula: event.formula,
          results: event.results,
          total: event.total,
          context: event.context,
          parts: event.parts,
        },
        actor,
      );
    } catch (err) {
      console.error("roll history write failed", err);
    }
  }

  function presenceSnapshot(): PresencePerson[] {
    return [...clients.values()].map((c) => ({
      id: c.id,
      displayName: c.displayName,
      sessionId: c.sessionId,
      playerId: c.playerId,
    }));
  }

  function broadcast(payload: unknown, exceptId?: string): void {
    const raw = JSON.stringify(payload);
    for (const client of clients.values()) {
      if (exceptId && client.id === exceptId) continue;
      if (client.socket.readyState === client.socket.OPEN) {
        client.socket.send(raw);
      }
    }
  }

  function ownerIdFrom(payload: unknown, key: "character" | "note" | "board"): string | null {
    if (!payload || typeof payload !== "object") return null;
    const doc = (payload as Record<string, unknown>)[key];
    if (!doc || typeof doc !== "object") return null;
    const ownerId = (doc as { ownerId?: unknown }).ownerId;
    return typeof ownerId === "string" && ownerId ? ownerId : null;
  }

  function docIdFrom(
    payload: unknown,
    nested: "character" | "note" | "board",
    flat: string,
  ): string | null {
    if (!payload || typeof payload !== "object") return null;
    const rec = payload as Record<string, unknown>;
    if (typeof rec[flat] === "string") return rec[flat] as string;
    const doc = rec[nested];
    if (doc && typeof doc === "object" && typeof (doc as { id?: unknown }).id === "string") {
      return (doc as { id: string }).id;
    }
    return null;
  }

  function clientSeesJudgeDoc(
    client: ClientState,
    ownerId: string | null,
    characterId: string | null,
    allowOffer: boolean,
  ): boolean {
    if (client.role === "judge") return true;
    if (!ownerId) return true;
    if (client.playerId && client.playerId === ownerId) return true;
    if (!isJudgeOwner(db, ownerId)) return true;
    if (
      allowOffer &&
      client.playerId &&
      characterId &&
      isCharacterOfferedTo(db, client.playerId, characterId)
    ) {
      return true;
    }
    return false;
  }

  function broadcastFiltered(
    payload: unknown,
    nested: "character" | "note" | "board",
    flat: string,
    allowOffer: boolean,
  ): void {
    const ownerId = ownerIdFrom(payload, nested);
    const id = docIdFrom(payload, nested, flat);
    const raw = JSON.stringify(payload);
    for (const client of clients.values()) {
      if (!clientSeesJudgeDoc(client, ownerId, id, allowOffer)) continue;
      if (client.socket.readyState === client.socket.OPEN) {
        client.socket.send(raw);
      }
    }
  }

  function broadcastPresence(): void {
    broadcast({ type: "presence", people: presenceSnapshot() });
  }

  wss.on("connection", (socket, req) => {
    const sessionId = (
      req as typeof req & {
        sessionId?: string;
      }
    ).sessionId;
    const sessionRole =
      (
        req as typeof req & {
          sessionRole?: SessionRole;
        }
      ).sessionRole ?? "player";
    if (!sessionId) {
      socket.close(4401, "Unauthorized");
      return;
    }

    const sessionRecord =
      (req as typeof req & { sessionRecord?: SessionRecord }).sessionRecord ??
      null;
    const client: ClientState = {
      id: randomUUID(),
      sessionId,
      playerId: readPlayerId(req),
      role: sessionRole,
      displayName: "Player",
      socket,
      lastHeartbeat: Date.now(),
      actor: requestActor(req, sessionRecord),
    };
    clients.set(client.id, client);

    send(socket, {
      type: "welcome",
      selfId: client.id,
      people: presenceSnapshot(),
      recentRolls: [...recentRolls],
    });
    broadcast(
      {
        type: "presence.join",
        person: {
          id: client.id,
          displayName: client.displayName,
          sessionId: client.sessionId,
          playerId: client.playerId,
        },
        people: presenceSnapshot(),
      },
      client.id,
    );

    socket.on("message", (data) => {
      let msg: unknown;
      try {
        msg = JSON.parse(String(data));
      } catch {
        send(socket, { type: "error", error: "invalid_json" });
        return;
      }
      if (!msg || typeof msg !== "object") {
        send(socket, { type: "error", error: "invalid_message" });
        return;
      }

      const type = (msg as { type?: unknown }).type;
      client.lastHeartbeat = Date.now();

      if (type === "hello" || type === "rename") {
        const name = cleanName((msg as { displayName?: unknown }).displayName);
        if (!name) {
          send(socket, { type: "error", error: "invalid_display_name" });
          return;
        }
        const prev = client.displayName;
        client.displayName = name;
        if (prev !== name || type === "hello") {
          logWs(client, type, "");
        }
        if (client.playerId) {
          touchOwnerName(db, client.playerId, name);
          touchNoteOwnerName(db, client.playerId, name);
          touchWhiteboardOwnerName(db, client.playerId, name);
        }
        if (type === "hello") {
          send(socket, {
            type: "hello.ok",
            selfId: client.id,
            displayName: client.displayName,
            people: presenceSnapshot(),
            recentRolls: [...recentRolls],
          });
        }
        if (prev !== name || type === "hello") {
          broadcast({
            type: "presence.rename",
            id: client.id,
            displayName: client.displayName,
            people: presenceSnapshot(),
          });
        }
        return;
      }

      if (type === "heartbeat") {
        send(socket, { type: "heartbeat.ok", ts: Date.now() });
        return;
      }

      if (type === "roll") {
        const formulaRaw = (msg as { formula?: unknown }).formula;
        const contextRaw = (msg as { context?: unknown }).context;
        if (typeof formulaRaw !== "string") {
          send(socket, { type: "error", error: "invalid_formula" });
          return;
        }
        const spec = parseFormula(formulaRaw);
        if (!spec) {
          send(socket, {
            type: "error",
            error: "unsupported_formula",
            hint: "Use NdS[+NdS…][+/-mod], e.g. 3d7 + -1 (N 1–20, S 2–1000)",
          });
          return;
        }
        const rolled = rollDice(spec);
        const event: RollEvent = {
          id: randomUUID(),
          roller: client.displayName,
          rollerId: client.id,
          formula: rolled.formula,
          results: rolled.results,
          faces: rolled.faces,
          modifier: rolled.modifier,
          total: rolled.total,
          context:
            typeof contextRaw === "string"
              ? contextRaw.trim().slice(0, 80) || undefined
              : undefined,
          timestamp: new Date().toISOString(),
        };
        recentRolls.unshift(event);
        if (recentRolls.length > ROLL_FEED_LIMIT) {
          recentRolls.length = ROLL_FEED_LIMIT;
        }
        broadcast({ type: "roll", ...event });
        logWs(
          client,
          "roll",
          `formula=${JSON.stringify(event.formula)} total=${event.total}`,
        );
        logRoll(event, { ...client.actor, displayName: client.displayName });
        return;
      }

      send(socket, { type: "error", error: "unknown_type" });
    });

    const onLeave = () => {
      if (!clients.delete(client.id)) return;
      broadcast({
        type: "presence.leave",
        id: client.id,
        people: presenceSnapshot(),
      });
    };

    socket.on("close", onLeave);
    socket.on("error", onLeave);
  });

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const client of clients.values()) {
      if (now - client.lastHeartbeat > HEARTBEAT_MS * 3) {
        client.socket.terminate();
      }
    }
  }, HEARTBEAT_MS);
  sweep.unref?.();

  wss.on("close", () => clearInterval(sweep));

  return {
    wss,
    broadcastCharacter(payload: unknown) {
      broadcastFiltered(payload, "character", "characterId", true);
    },
    broadcastSuggestion(payload: unknown) {
      broadcast(payload);
    },
    broadcastNote(payload: unknown) {
      broadcastFiltered(payload, "note", "noteId", false);
    },
    broadcastShop(payload: unknown) {
      broadcast(payload);
    },
    broadcastWhiteboard(payload: unknown) {
      broadcastFiltered(payload, "board", "boardId", false);
    },
    broadcastOffer(payload: unknown) {
      broadcast(payload);
    },
    broadcastRingPuzzle(payload: unknown) {
      broadcast(payload);
    },
    broadcastDeathLog(payload: unknown) {
      broadcast(payload);
    },
    broadcastRoll(partial) {
      const event: RollEvent = {
        id: randomUUID(),
        ...partial,
        faces: partial.faces ?? [],
        modifier: partial.modifier ?? 0,
        timestamp: new Date().toISOString(),
      };
      recentRolls.unshift(event);
      if (recentRolls.length > ROLL_FEED_LIMIT) {
        recentRolls.length = ROLL_FEED_LIMIT;
      }
      broadcast({ type: "roll", ...event });
      logRoll(event);
    },
    setPlayerDisplayName(playerId: string, displayName: string) {
      const name = cleanName(displayName);
      if (!playerId || !name) return false;
      let changed = false;
      for (const client of clients.values()) {
        if (client.playerId !== playerId) continue;
        if (client.displayName === name) continue;
        client.displayName = name;
        changed = true;
        broadcast({
          type: "presence.rename",
          id: client.id,
          displayName: name,
          people: presenceSnapshot(),
        });
      }
      return changed;
    },
  };
}

/** @deprecated use attachTableRealtime */
export const attachPlaceholderWebSocket = attachTableRealtime;
