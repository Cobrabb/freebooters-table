import { randomBytes, createHash } from "node:crypto";
import { existsSync, writeFileSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { parse } from "dotenv";

for (const target of ["local", "prod"]) {
  const file = ".env.map-" + target;
  if (!existsSync(file)) {
    const token = randomBytes(32).toString("hex");
    const hash = createHash("sha256").update(token).digest("hex");
    writeFileSync(file, `MAP_SYNC_TOKEN=${token}\nMAP_SYNC_SHA256=${hash}\n`, { flag: "wx", mode: 0o600 });
    console.log("Created", file);
  }
}

if (process.argv.includes("--stage")) {
  const { MAP_SYNC_TOKEN: token } = parse(readFileSync(".env.map-prod"));
  if (!/^[a-f0-9]{64}$/.test(token)) throw Error("Invalid production map token");
  const digest = createHash("sha256").update(token).digest("hex");
  const bin = join(homedir(), ".fly", "bin", process.platform === "win32" ? "flyctl.exe" : "flyctl");
  const result = spawnSync(existsSync(bin) ? bin : "flyctl",
    ["secrets", "import", "--stage", "-a", "freebooters-table"],
    { input: "MAP_SYNC_SHA256=" + digest + "\n", stdio: ["pipe", "inherit", "inherit"] });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
