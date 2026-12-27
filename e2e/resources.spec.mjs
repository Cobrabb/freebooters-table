import { test, expect } from "@playwright/test";

for (const [klass, field, maximum, entered, saved] of [
  ["Cleric", "Favor", 3, 9, 3],
  ["Thief", "Cunning", 6, 2, 2],
  ["Fighter", "mettle", 6, 1, 1],
  ["Magic-User", "Power", 6, 8, 6],
]) {
  test(klass + " displays and saves " + field, async ({ page }) => {
    const api = page.request;
    const login = await api.post("/auth/pin", { data: { pin: "787878" } });
    expect(login.ok()).toBeTruthy();
    const name = "Test " + field;
    const created = await api.post("/api/characters", { data: { name } });
    const { character } = await created.json();
    const path = "/api/characters/" + character.id;
    const key = field.toLowerCase();
    const setup = await api.patch(path, { data: {
      expectedRevision: character.revision,
      document: {
        class: klass, level: 4, intelligence: 16, intelligence_max: 16,
        wisdom: 8, wisdom_max: 8, [key]: 2,
        advanced_moves: klass === "Fighter" ? ["veteran"] : [],
      },
    } });
    expect(setup.ok()).toBeTruthy();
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
    const input = page.getByLabel(field, { exact: true });
    await expect(input).toHaveValue("2/" + maximum);
    const write = page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === "PATCH");
    await input.fill(String(entered));
    await input.blur();
    await expect(input).toHaveValue(saved + "/" + maximum);
    expect((await write).ok()).toBeTruthy();
    const persisted = await (await api.get(path)).json();
    expect(persisted.character.document[key]).toBe(saved);
  });
}
