import { test, expect } from "@playwright/test";

test("Judge can replace existing death text from the full map list and still type freely", async ({ page }) => {
  const api = page.request;
  await api.post("/auth/pin", { data: { pin: "787878" } });
  const { character } = await (await api.post("/api/characters", {
    data: { name: "Test Cartographer" },
  })).json();
  await api.post("/api/characters/" + character.id + "/dead", {
    data: { location: "Down a well" },
  });
  await page.route("**/api/map/locations", route => route.fulfill({
    json: [{ id: 7, name: "Salted Tombs" }, { id: 8, name: "Old Ferry" }],
  }));
  await page.goto("/");
  await page.locator("#open-death-log").click();
  const row = page.locator(".death-log-row").filter({ hasText: "Test Cartographer" });
  await row.getByText("Edit").click();
  const picker = row.getByRole("combobox", { name: "Map location" });
  await expect(picker).toBeVisible();
  await picker.selectOption({ label: "Salted Tombs" });
  await expect(row.locator(".death-log-where")).toHaveValue("Salted Tombs");
  const patch = page.waitForRequest(r => r.method() === "PATCH" && r.url().includes("/api/death-log/"));
  await row.getByText("Save").click();
  expect((await patch).postDataJSON().locationId).toBe(7);
  await expect(row.getByText("Salted Tombs", { exact: true })).toBeVisible();
  await row.getByText("Edit").click();
  await row.locator(".death-log-where").fill("In a barrel");
  await row.getByText("Save").click();
  await expect(row.getByText("In a barrel", { exact: true })).toBeVisible();
});

test("Judge Restore clears a single death after a repeated request", async ({ page }) => {
  const api = page.request;
  await api.post("/auth/pin", { data: { pin: "787878" } });
  const { character } = await (await api.post("/api/characters", {
    data: { name: "Test Mariner" },
  })).json();
  const path = "/api/characters/" + character.id;
  await page.goto("/");
  await page.locator("#open-death-log").click();
  const cause = page.getByText("Lost at sea", { exact: true });
  const dead = await api.post(path + "/dead", { data: { cause: "Lost at sea" } });
  const { character: fallen } = await dead.json();
  expect(fallen.dead).toBe(true);
  await expect(cause).toBeVisible();
  expect((await api.post(path + "/restore", {
    data: { expectedRevision: character.revision },
  })).status()).toBe(409);
  const retry = await api.post(path + "/dead", { data: {} });
  expect.soft(retry.status()).toBe(400);
  const restored = await api.post(path + "/restore", {
    data: { expectedRevision: fallen.revision },
  });
  expect((await restored.json()).character).toMatchObject({ dead: false, archived: false });
  await expect(cause).toHaveCount(0);
  const { entries } = await (await api.get("/api/death-log")).json();
  expect(entries.filter(e => e.characterId === character.id)).toEqual([]);
});
