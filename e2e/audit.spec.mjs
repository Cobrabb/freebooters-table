import { test, expect } from "@playwright/test";

test("judge has no edit history or undo interface", async ({ page }) => {
  const api = page.request;
  expect((await api.post("/auth/pin", { data: { pin: "787878" } })).ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.locator("#table-app")).toBeVisible();
  await expect(page.locator("#open-deleted")).toHaveCount(0);
  for (const suffix of ["?type=character&id=x", "/deleted", "/rolls", "/entry/1"]) {
    expect((await api.get("/api/history" + suffix)).status()).toBe(404);
  }
  expect((await api.post("/api/history/entry/1/revert")).status()).toBe(404);
});
