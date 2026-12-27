import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:43127";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: {
    baseURL,
    channel: process.platform === "win32" ? "msedge" : undefined,
    actionTimeout: 5000,
  },
  webServer: {
    command: "node scripts/test-server.mjs",
    url: baseURL + "/health",
    reuseExistingServer: false,
  },
});
