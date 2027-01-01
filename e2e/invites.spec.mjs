import { test, expect } from "@playwright/test";

test("only a Judge can prepare a player invitation", async ({ page }) => {
  for (const pin of ["665544", "787878"]) {
    await page.context().clearCookies();
    expect((await page.request.post("/auth/pin", { data: { pin } })).ok()).toBeTruthy();
    await page.goto("/");
    await expect(page.locator("#table-app")).toBeVisible();
    if (pin === "665544") await expect(page.locator("#invite-player")).toBeHidden();
  }
  const emails = new Set();
  await page.route("**/auth/invites", route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { emails: [...emails] } });
    const { email } = request.postDataJSON();
    if (request.method() === "DELETE") emails.delete(email);
    else emails.add(email);
    return route.fulfill({ json: { email } });
  });
  await page.getByRole("button", { name: "Guest List" }).click();
  await expect(page.locator("#invite-email")).toBeHidden();
  await expect(page.locator("#guest-status")).toHaveText("No Google guests yet.");
  await page.getByText("Invite Player", { exact: true }).click();
  await page.locator("#invite-email").fill("guest@gmail.com");
  await page.getByRole("button", { name: "Save player access" }).click();
  await expect(page.locator("#invite-message")).toHaveValue(
    `Join my Freebooters table at ${page.url()} and sign in with Google using guest@gmail.com.`,
  );
  const revoke = page.getByRole("button", { name: "Revoke access for guest@gmail.com" });
  page.once("dialog", dialog => dialog.dismiss());
  await revoke.click();
  await expect(revoke).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await revoke.click();
  await expect(page.locator("#guest-status")).toContainText("Google access removed");
  await expect(revoke).toHaveCount(0);
  await expect(page.locator("#invite-message")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#invite-dialog")).toBeHidden();
});
