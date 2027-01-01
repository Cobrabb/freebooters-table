import { test, expect } from "@playwright/test";

test("only a Judge can prepare a player invitation", async ({ page }) => {
  for (const pin of ["665544", "787878"]) {
    await page.context().clearCookies();
    expect((await page.request.post("/auth/pin", { data: { pin } })).ok()).toBeTruthy();
    await page.goto("/");
    await expect(page.locator("#table-app")).toBeVisible();
    if (pin === "665544") await expect(page.locator("#invite-player")).toBeHidden();
  }
  await page.route("**/auth/invites", route => route.fulfill({
    json: { email: route.request().postDataJSON().email },
  }));
  await page.getByRole("button", { name: "Invite Player" }).click();
  await page.locator("#invite-email").fill("guest@gmail.com");
  await page.getByRole("button", { name: "Save player access" }).click();
  await expect(page.locator("#invite-message")).toHaveValue(
    `Join my Freebooters table at ${page.url()} and sign in with Google using guest@gmail.com.`,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#invite-dialog")).toBeHidden();
});
