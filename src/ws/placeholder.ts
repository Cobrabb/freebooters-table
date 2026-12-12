import type { Server as HttpServer } from "node:http";
import { WebSocketServer } from "ws";

/**
 * Attach a no-op WebSocket upgrade path so the process shape matches the
 * planned stack (HTTP + WS + SQLite). Presence/dice auth land in later slices.
 */
export function attachPlaceholderWebSocket(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (socket) => {
    socket.send(
      JSON.stringify({
        type: "hello",
        message:
          "WebSocket scaffold only — presence and dice arrive in later slices.",
      }),
    );
    socket.close();
  });

  return wss;
}
