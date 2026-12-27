import { test, expect } from "@playwright/test";

test("gear tags update armor and survive reopening", async ({ page }) => {
  const api = page.request;
  const login = await api.post("/auth/pin", { data: { pin: "787878" } });
  expect(login.ok()).toBeTruthy();
  const name = "Armor test";
  const created = await api.post("/api/characters", { data: { name } });
  const { character } = await created.json();
  const path = "/api/characters/" + character.id;
  const setup = await api.patch(path, { data: {
    expectedRevision: character.revision,
    document: { armor: 99, gear: [
      { description: "Scale armor", weight: 3, tags: "2 armor", uses: null },
      { description: "Shield", weight: 2, tags: "", uses: null },
    ] },
  } });
  expect(setup.ok()).toBeTruthy();
  async function openSheet() {
    await page.goto("/");
    await page.locator("#table-app").waitFor();
    if (!(await page.locator("#create-character").isVisible())) {
      await page.getByText("Characters", { exact: true }).first().click();
    }
    const group = page.locator(".player-group:not(.disconnected) .player-carrot")
      .filter({ hasText: /1 sheet\b/ });
    await group.waitFor();
    if (await group.getAttribute("aria-expanded") === "false") await group.click();
    await page.locator(".character-item").filter({ hasText: name })
      .getByRole("button", { name: "Open", exact: true }).click();
  }
  await openSheet();
  const armor = page.getByLabel("Armor", { exact: true });
  await expect(armor).toHaveValue("2");
  const tags = page.locator(".ft-gear-tags").nth(1);
  const write = page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === "PATCH");
  await tags.fill("+1 ARMOR, hands 1");
  await expect(armor).toHaveValue("3");
  expect((await write).ok()).toBeTruthy();
  const { character: saved } = await (await api.get(path)).json();
  expect(saved.document.armor).toBe(3);
  await openSheet();
  await expect(tags).toHaveValue("+1 ARMOR, hands 1");
  await expect(armor).toHaveValue("3");
});
