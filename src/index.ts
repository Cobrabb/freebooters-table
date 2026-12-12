import { createServer } from "node:http";
import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { openDatabase } from "./db/client.js";
import { attachPlaceholderWebSocket } from "./ws/placeholder.js";

const db = openDatabase(env);
const app = createApp(env, db);
const server = createServer(app);

attachPlaceholderWebSocket(server, env, db);

server.listen(env.port, env.host, () => {
  console.log(
    `Freebooters table listening on http://${env.host}:${env.port}`,
  );
  console.log(`SQLite: ${env.databasePath}`);
  console.log("PIN session auth enabled (hashed SITE_PIN; HttpOnly cookie).");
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
