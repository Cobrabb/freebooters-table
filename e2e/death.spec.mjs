import { test, expect } from "@playwright/test";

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
