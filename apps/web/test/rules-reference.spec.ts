import { expect, test } from "@playwright/test";

test.use({
  baseURL: async ({}, use) => {
    await use(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}`);
  },
});

test("the monster reference distinguishes playable stat blocks from reference-only entries", async ({ page }) => {
  await page.goto("/#/rules/monsters");
  await page.getByLabel("Game support").selectOption("playable");
  await page.getByRole("searchbox", { name: "Search monsters" }).fill("Zombie");
  await page.getByRole("link", { name: /^Zombie .*Partial engine support/ }).click();
  await expect(page.getByRole("heading", { name: "Zombie", exact: true })).toBeVisible();
  await expect(page.getByText("Undead Fortitude.", { exact: true })).toBeVisible();

  await page.goto("/#/rules/monsters/ancient-red-dragon");
  await expect(page.getByRole("heading", { name: "Ancient Red Dragon", exact: true })).toBeVisible();
  await expect(page.getByText(/CR 24 · Reference only/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Legendary actions" })).toBeVisible();
});
