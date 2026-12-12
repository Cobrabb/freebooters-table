import type { Server as HttpServer } from "node:http";
import { WebSocketServer } from "ws";
import type { AppDatabase } from "../db/client.js";
import type { AppEnv } from "../config/env.js";
import { readSessionFromRequest } from "../auth/session.js";

/**
 * WebSocket upgrade at /ws — session cookie required.
 * Presence/dice payloads arrive in later slices.
 */
export function attachPlaceholderWebSocket(
  server: HttpServer,
  env: AppEnv,
  db: AppDatabase,
): WebSocketServer {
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
        }
      ).sessionId = session.id;
      done(true);
    },
  });

  wss.on("connection", (socket, req) => {
    const sessionId = (
      req as typeof req & {
        sessionId?: string;
      }
    ).sessionId;
    socket.send(
      JSON.stringify({
        type: "hello",
        sessionId,
        message:
          "Authenticated WebSocket scaffold — presence and dice arrive later.",
      }),
    );
    socket.close();
  });

  return wss;
}
