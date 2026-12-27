import { test, expect } from "@playwright/test";

test("a player can commit a fighter exactly once", async ({ page }) => {
  page.on("dialog", dialog => dialog.accept("Ada"));
  const button = name => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await page.locator("#pin").fill("665544");
  await button("Unlock").click();
  const create = page.locator("#create-character");
  await create.waitFor({ state: "attached" });
  await page.locator("#table-app").waitFor();
  if (!(await create.isVisible())) await page.getByText("Characters", { exact: true }).first().click();
  await create.click();

  async function step(name) {
    const control = button(name);
    const old = await control.elementHandle();
    await control.click();
    // Consecutive rolls have identical labels. Wait for the next render.
    await page.waitForFunction(el => !el.isConnected, old, { timeout: 5000 });
  }
  const roll = () => step("Roll (shared table)");
  await step("Choose Fighter");
  await step("Choose human");
  await roll();
  await step("Skip swap");
  await page.getByLabel("strength", { exact: true }).fill("1");
  await page.getByLabel("luck", { exact: true }).fill("1");
  await step("Apply bumps");
  await roll();
  await step("Keep HP");
  await step("Roll 1d12");
  await roll();
  await roll();
  await button("nonbinary").click();
  await step("Keep all");
  await step("sword");
  await roll();
  await roll();
  await page.getByPlaceholder("Character name").fill("Rowan");
  await step("Set name");
  const response = page.waitForResponse(/\/commit$/);
  await button("Commit to table").click();
  const committed = await response;
  expect(committed.status()).toBe(201);
  const { character } = await committed.json();
  expect(character.name).toBe("Rowan");
  await expect(page.getByText("Rowan", { exact: true }).first()).toBeVisible();
  expect((await page.request.post(committed.url(), { data: {} })).status()).toBe(409);
  const list = await (await page.request.get("/api/characters")).json();
  expect(list.characters.map(c => c.id)).toEqual([character.id]);
});
