import { test, expect } from "@playwright/test";

test("gear properties survive conflicting tags and reopening", async ({ page }) => {
  const api = page.request;
  const login = await api.post("/auth/pin", { data: { pin: "787878" } });
  expect(login.ok()).toBeTruthy();
  const name = "Armor test";
  const created = await api.post("/api/characters", { data: { name } });
  const { character } = await created.json();
  const path = "/api/characters/" + character.id;
  const setup = await api.patch(path, { data: {
    expectedRevision: character.revision,
    document: { class: "Fighter", strength: 16, strength_max: 16, armor: 99, gear: [
      { description: "Scale armor", equipment: { slot: "armor", value: 2 }, weight: 3, tags: "2 armor", uses: null },
      { description: "Shield", equipment: { slot: "shield", value: 1 }, weight: 2, tags: "", uses: null },
      { description: "Plate", equipment: { slot: "armor", value: 4 }, weight: 6, tags: "awkward, rare, 4 armor" },
      { description: "Buckler", equipment: { slot: "shield", value: 1 }, weight: 1, tags: "+1 armor", equipped: false },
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
  await expect(armor).toHaveValue("3");
  const load = page.locator(".ft-section-gear .ft-load-row input");
  await expect(load.nth(0)).toHaveValue("10");
  await expect(load.nth(1)).toHaveValue("12");
  await expect(load.nth(2)).toHaveValue("13");
  await page.getByLabel("STR temporary").fill("8");
  await expect(load.nth(1)).toHaveValue("9");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.capacity).toBe(9);
  await openSheet();
  await expect(load.nth(1)).toHaveValue("9");
  await expect(load.nth(2)).toHaveValue("13");
  const tags = page.locator(".ft-gear-tags").nth(1);
  const write = page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === "PATCH");
  await tags.fill("99 armor");
  await expect(armor).toHaveValue("3");
  expect((await write).ok()).toBeTruthy();
  const { character: saved } = await (await api.get(path)).json();
  expect(saved.document.armor).toBe(3);
  await openSheet();
  await expect(tags).toHaveValue("99 armor");
  await expect(armor).toHaveValue("3");

  const equip = name => page.getByRole("checkbox", { name: "Equipped " + name, exact: true });
  for (const name of ["Scale armor", "Shield"]) {
    await expect(page.locator(".ft-equipped").filter({ has: equip(name) })).toHaveText("Equipped");
  }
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

  await page.setViewportSize({ width: 390, height: 844 });
  const settings = page.getByRole("button", { name: "Item settings for Rope" });
  await settings.click();
  const slot = page.getByLabel("Equipment type");
  await slot.selectOption("armor");
  await page.getByLabel("Armor value").fill("3");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(equip("Rope")).toBeChecked();
  await expect(armor).toHaveValue("4");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.armor).toBe(4);
  await openSheet();
  await settings.click();
  await expect(slot).toHaveValue("armor");
  await expect(page.getByLabel("Armor value")).toHaveValue("3");
  await slot.selectOption("none");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(equip("Rope")).toHaveCount(0);
  await expect(armor).toHaveValue("1");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.gear[4].equipment.slot).toBe("none");
  await settings.click();
  await slot.selectOption("shield");
  await page.getByLabel("Armor value").fill("2");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await equip("Rope").check();
  await expect(equip("Buckler")).not.toBeChecked();
  await expect(armor).toHaveValue("2");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.armor).toBe(2);
  await settings.click();
  await expect(slot.locator('option[value="auto"]')).toHaveCount(0);
  await slot.selectOption("none");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(armor).toHaveValue("0");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.gear[4].equipment).toEqual({ slot: "none" });

  const weight = page.locator(".ft-section-gear .ft-gear-row").nth(4).getByLabel("Weight");
  await weight.fill("-4");
  await expect(weight).toHaveValue("0");
  await expect(load.nth(2)).toHaveValue("12");
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.gear[4].weight).toBe(0);
  await openSheet();
  await expect(weight).toHaveValue("0");
  await expect(load.nth(2)).toHaveValue("12");
  for (const name of ["Rope", "Plate"]) {
    await page.getByRole("button", { name: "Item settings for " + name, exact: true }).click();
    await slot.selectOption("weapon");
    const damage = page.getByLabel("Damage", { exact: true });
    await damage.fill("2d");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(damage).toBeFocused();
    await damage.fill("2d8+1");
    await page.getByRole("combobox", { name: "Hands", exact: true }).selectOption("2");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(equip(name)).not.toBeChecked();
    await equip(name).check();
  }
  await expect.poll(async () => (await (await api.get(path)).json()).character.document.gear
    .filter(g => g.equipment.slot === "weapon" && g.equipped).length).toBe(2);
  await openSheet();
  await expect(equip("Rope")).toBeChecked();
  await expect(equip("Plate")).toBeChecked();
  await expect(page.getByText("2d8+1 damage · 2 hands", { exact: true })).toHaveCount(2);
  await expect(armor).toHaveValue("0");
});

test("players can equip gear but cannot set Judge overrides", async ({ page, playwright, baseURL }) => {
  const player = page.request;
  const judge = await playwright.request.newContext({ baseURL });
  let path;
  try {
    await player.post("/auth/pin", { data: { pin: "665544" } });
    await judge.post("/auth/pin", { data: { pin: "787878" } });
    const { character } = await (await player.post("/api/characters", { data: { name: "Warden" } })).json();
    path = "/api/characters/" + character.id;
    let revision = character.revision;
    async function save(api, gear) {
      const response = await api.patch(path, { data: { expectedRevision: revision, document: { gear } } });
      expect(response.ok()).toBeTruthy();
      const { character: saved } = await (await player.get(path)).json();
      revision = saved.revision;
      return saved.document;
    }
    const ring = { description: "Ring", equipment: { slot: "shield", value: 2 } };
    const doc = await save(judge, [{ description: "Rope" }, ring]);
    expect(doc.armor).toBe(2);
    const item = doc.gear[1];
    const forged = { ...item, equipment: { ...item.equipment, slot: "armor", value: 90 } };
    const edited = await save(player, [{ ...forged, equipped: false }, forged, ring]);
    expect(edited.armor).toBe(0);
    expect(edited.gear[0].equipment).toEqual(item.equipment);
    expect(edited.gear[1].equipment).toEqual({ slot: "none" });
    expect(edited.gear[2].equipment).toEqual({ slot: "none" });
    expect((await save(player, [{ ...edited.gear[0], equipped: true }])).armor).toBe(2);
    const weapon = { slot: "weapon", damage: "1d6", hands: 1 };
    const blade = (await save(judge, [{ description: "Blade", equipment: weapon }])).gear[0];
    const armed = await save(player, [{ ...blade, equipped: true, equipment: { ...weapon, damage: "9d99" } }]);
    expect(armed.gear[0].equipment).toEqual(weapon);
    expect(armed.gear[0].equipped).toBe(true);
  } finally {
    if (path) await judge.delete(path);
    await judge.dispose();
  }
});

test("player shop shows full weapon details below the name", async ({ page }) => {
  await page.request.post("/auth/pin", { data: { pin: "665544" } });
  await page.goto("/");
  await page.locator("#table-app").waitFor();
  const shop = page.locator(".shop-item").filter({ hasText: "Ranged Weapons" });
  if (!(await shop.isVisible())) await page.getByText("Shops", { exact: true }).first().click();
  await shop.getByRole("button", { name: "Open", exact: true }).click();
  const row = page.locator(".ft-shop-row").filter({ hasText: "heavy crossbow" });
  await expect(row.locator(".ft-shop-meta")).toContainText("1d8 damage · 2 hands · wt 1 · near, far, reload, 2 pierce");
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(row.getByRole("button", { name: "Buy" })).toBeVisible();
    expect(await row.evaluate(node => {
      const name = node.querySelector(".ft-shop-desc");
      const meta = node.querySelector(".ft-shop-meta");
      return meta.getBoundingClientRect().top >= name.getBoundingClientRect().bottom &&
        meta.scrollWidth <= meta.clientWidth && meta.scrollHeight <= meta.clientHeight;
    })).toBe(true);
  }
});

test("Judge sets shop equipment independently of tags", async ({ page }) => {
  const api = page.request;
  await api.post("/auth/pin", { data: { pin: "787878" } });
  const { shop } = await (await api.post("/api/shops", { data: {
    name: "Armor fixture", items: [{ description: "Parasol", tags: "99 armor", silver: 1 }],
  } })).json();
  const path = "/api/shops/" + shop.id;
  try {
    await page.goto("/");
    await page.locator("#table-app").waitFor();
    if (!(await page.locator("#create-shop").isVisible())) {
      await page.getByText("Shops", { exact: true }).first().click();
    }
    await page.locator(".shop-item").filter({ hasText: shop.name })
      .getByRole("button", { name: "Open", exact: true }).click();
    await page.getByRole("button", { name: "Item settings for Parasol" }).click();
    const slot = page.getByLabel("Equipment type");
    await expect(slot).toHaveValue("none");
    await slot.selectOption("shield");
    await page.getByLabel("Armor value").fill("2");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect.poll(async () => (await (await api.get(path)).json()).shop.document.items[0].equipment)
      .toEqual({ slot: "shield", value: 2 });
  } finally {
    await api.delete(path);
  }
});
