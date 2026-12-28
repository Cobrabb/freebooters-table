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
      { description: "Plate", weight: 6, tags: "awkward, rare, 4 armor" },
      { description: "Buckler", weight: 1, tags: "+1 armor", equipped: false },
      { description: "Rope", weight: 1, tags: "" },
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

  const equip = name => page.getByRole("checkbox", { name: "Equipped? " + name, exact: true });
  await expect(equip("Scale armor")).toBeChecked();
  await expect(equip("Shield")).toBeChecked();
  await expect(equip("Rope")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await equip("Plate").check();
  await expect(equip("Scale armor")).not.toBeChecked();
  await expect(armor).toHaveValue("5");
  await equip("Buckler").check();
  await expect(equip("Shield")).not.toBeChecked();
  await expect(armor).toHaveValue("5");
  await equip("Plate").uncheck();
  // A resize during the pending save must preserve the selection.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(armor).toHaveValue("1");
  await expect.poll(async () => {
    const { character } = await (await api.get(path)).json();
    return [character.document.armor, character.document.carried,
      ...character.document.gear.slice(0, 4).map(item => item.equipped)];
  }).toEqual([1, 13, false, false, false, true]);
  await openSheet();
  await expect(equip("Buckler")).toBeChecked();
  await expect(armor).toHaveValue("1");
});
