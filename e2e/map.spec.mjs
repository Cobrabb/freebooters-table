import { test, expect } from "@playwright/test";

test("pencil edits the current name inline, supports cancel and restores the published name", async ({ page }) => {
  await page.request.post("/auth/pin", { data: { pin: "665544" } });
  const place = { id: 1, name: "Trefhalen", type: "Town", status: "visited", tags: [],
    x: 0, y: 0, width: 80, height: 80, alias: null };
  await page.route("**/api/map", route => route.fulfill({ json: { places: [place], elements: [] } }));
  await page.route("**/api/map/notes?*", route => route.fulfill({
    json: { revision: 0, body: "", alias: place.alias },
  }));
  await page.route("**/api/map/name", route => {
    place.alias = route.request().postDataJSON().alias || null;
    return route.fulfill({ json: { alias: place.alias } });
  });
  await page.goto("/");
  await page.locator("#open-map").click();
  const pencil = page.getByRole("button", { name: "Rename location" });
  const input = page.getByRole("textbox", { name: "Location name" });
  await pencil.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Trefhalen");
  await input.fill("Haven");
  await input.press("Enter");
  await expect(page.locator("#world-map h2")).toContainText("Haven");
  await expect(page.locator("#world-map aside")).not.toContainText("Trefhalen");
  await pencil.click();
  await expect(input).toHaveValue("Haven");
  await input.fill("Discard");
  await input.press("Escape");
  await pencil.click();
  await expect(input).toHaveValue("Haven");
  await input.fill("");
  await page.getByRole("button", { name: "Save location name" }).click();
  await expect(page.locator("#world-map h2")).toContainText("Trefhalen");
});
