import { createServer } from "node:http";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { openDatabase } from "./db/client.js";
import { attachTableRealtime } from "./ws/tableRealtime.js";
import type { CharacterEventSink } from "./characters/routes.js";
import type { ChargenEventSink } from "./chargen/routes.js";
import type { JudgeEventSink } from "./judge/routes.js";
import type { NoteEventSink } from "./notes/routes.js";
import type { SuggestionEventSink } from "./suggestions/routes.js";
import type { ShopEventSink } from "./shops/routes.js";
import type { WhiteboardEventSink } from "./whiteboards/routes.js";
import type { RingPuzzleEventSink } from "./ringPuzzle/routes.js";

const db = openDatabase(env);
const events: CharacterEventSink &
  ChargenEventSink &
  SuggestionEventSink &
  JudgeEventSink &
  NoteEventSink &
  ShopEventSink &
  WhiteboardEventSink &
  RingPuzzleEventSink & {
    broadcastOffer?: (payload: unknown) => void;
    disconnectSessions?: (ids: Set<string>) => void;
  } = {};
const app = createApp(env, db, events);
const server = createServer(app);

const hub = attachTableRealtime(server, env, db);
events.disconnectSessions = hub.disconnectSessions;
events.broadcastCharacter = (payload) => hub.broadcastCharacter(payload);
events.broadcastSuggestion = (payload) => hub.broadcastSuggestion(payload);
events.broadcastNote = (payload) => hub.broadcastNote(payload);
events.broadcastShop = (payload) => hub.broadcastShop(payload);
events.broadcastWhiteboard = (payload) => hub.broadcastWhiteboard(payload);
events.broadcastOffer = (payload) => hub.broadcastOffer(payload);
events.broadcastRingPuzzle = (payload) => hub.broadcastRingPuzzle(payload);
events.broadcastDeathLog = (payload) => hub.broadcastDeathLog(payload);
events.setPlayerDisplayName = (playerId, displayName) =>
  hub.setPlayerDisplayName(playerId, displayName);
events.broadcastRoll = (partial) =>
  hub.broadcastRoll({
    ...partial,
    faces: partial.faces ?? [],
    modifier: partial.modifier ?? 0,
  });

server.listen(env.port, env.host, () => {
  console.log(
    `Freebooters table listening on http://${env.host}:${env.port}`,
  );
  console.log(`SQLite: ${env.databasePath}`);
  console.log(
    "PIN session + presence/dice + sheets + notes + whiteboards + chargen + suggestions + shops + judge powers enabled.",
  );
});

function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down…`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
