import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.use({
  viewport: { width: 390, height: 844 },
  userAgent: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148",
  hasTouch: true,
});

test.beforeEach(async ({ page }) => {
  const login = await page.request.post("/auth/pin", { data: { pin: "787878" } });
  expect(login.ok()).toBeTruthy();
  // Exercise mobile browsers without a native save picker.
  await page.addInitScript(() => { window.showSaveFilePicker = undefined; });
  const ready = page.waitForEvent("websocket", ws => ws.url().endsWith("/ws"))
    .then(ws => ws.waitForEvent("framereceived", frame => JSON.parse(frame.payload).type === "welcome"));
  await page.goto("/");
  await ready;
  await expect(page.locator("#judge-tool")).toHaveValue("dice");
});

async function selectTool(page, tool) {
  await page.locator("#judge-tool").selectOption(tool);
  await expect(page.locator(".mobile-tool:visible")).toHaveAttribute("data-tool", tool);
}

test("switching tools preserves inputs and dice history until Leave", async ({ page }) => {
  const rows = page.locator("#recent-results button");
  const before = await rows.count();
  await page.getByTitle("Roll 2d6").tap();
  await expect(rows).toHaveCount(before + 1);
  await selectTool(page, "treasure");
  await page.locator("#treasure-damage").fill("1d6");
  await selectTool(page, "creature");
  await selectTool(page, "dungeon");
  await selectTool(page, "treasure");
  await expect(page.locator("#treasure-damage")).toHaveValue("1d6");
  await rows.first().tap();
  await expect(page.locator("#result-detail")).toContainText("2d6");
  await expect(page.locator("#result-md")).toBeHidden();
  await page.locator("#result-overlay").tap({ position: { x: 5, y: 5 } });
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#result-detail")).toBeEmpty();
  await page.locator("#logout").tap();
  await expect(rows).toHaveCount(0);
  await expect(page.locator("#judge-tool")).toHaveValue("dice");
  await expect(page.locator("#treasure-damage")).toHaveValue("");
});

test("recent results reopen newest first and download the selected generator output", async ({ page }) => {
  const rows = page.locator("#recent-results button").filter({ hasText: /Generator ·/ });
  await selectTool(page, "treasure");
  await page.locator("#treasure-damage").fill("1d6");
  await page.locator("#treasure-roll").tap();
  await expect(rows).toHaveCount(1);
  const treasure = await rows.first().innerText();
  await selectTool(page, "dungeon");
  await page.locator("#dungeon-generate").tap();
  await expect(rows).toHaveCount(2);
  await selectTool(page, "creature");
  await page.locator("#creature-name").fill("Marsh Warden");
  await page.locator("#creature-generate").tap();
  await expect(rows).toHaveCount(3);
  await expect(rows.last()).toHaveText(treasure);

  for (const [index, prefix, heading] of [
    [2, "treasure", /^# Treasure/m],
    [0, "monster", /^# Marsh Warden/m],
    [1, "dungeon", /^# .+/m],
  ]) {
    await rows.nth(index).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.locator("#result-detail").tap();
    const pending = page.waitForEvent("download");
    await page.locator("#result-md").tap();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp("^" + prefix + "-.+[.]md$"));
    expect(await readFile(await download.path(), "utf8")).toMatch(heading);
    await page.locator("#result-close").tap();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.locator("#result-detail")).toBeEmpty();
  }
});

