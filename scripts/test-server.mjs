import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const dir = mkdtempSync(join(tmpdir(), "freebooters-e2e-"));
Object.assign(process.env, {
  NODE_ENV: "test", HOST: "127.0.0.1", PORT: "43127",
  DATA_DIR: dir, DATABASE_PATH: join(dir, "test.db"),
  SESSION_SECRET: randomUUID(), SECURE_COOKIES: "false",
  SITE_PIN: "665544", JUDGE_PIN: "787878", SITE_PIN_HASH: "", JUDGE_PIN_HASH: "",
});
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
await import("../dist/index.js");
