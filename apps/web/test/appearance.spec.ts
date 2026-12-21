import { expect, test } from "@playwright/test";

test("menus center over narrow controls, fit phones and stay native in forced colors", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  await page.getByRole("button",{name:/Generate a campaign/}).click();
  const theme = page.getByRole("combobox", { name: "Theme", exact: true });
  const scenario = page.getByLabel("Scenario template");
  const submit = page.getByRole("button", { name: "Generate campaign" });
  const frame = () => submit.evaluate(button => getComputedStyle(button, "::after").maskImage);
  async function checkPopup(control: typeof theme) {
    await control.click();
    const bounds = await control.evaluate(select => {
      const frame = (select.closest(".theme-picker") ?? select).getBoundingClientRect();
      const popup = getComputedStyle(select, "::picker(select)");
      const row = select.querySelector("option:checked")!.getBoundingClientRect();
      const left = row.left - parseFloat(popup.paddingLeft) - parseFloat(popup.borderLeftWidth);
      const width = parseFloat(popup.width);
      const minimum = 14 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const expected = Math.min(innerWidth - 24, Math.max(frame.width, minimum));
      const centered = frame.left + (frame.width - expected) / 2;
      return { width, expected, left, target: Math.max(12, Math.min(centered, innerWidth - 12 - expected)) };
    });
    expect(Math.abs(bounds.width - bounds.expected)).toBeLessThan(1);
    expect(Math.abs(bounds.left - bounds.target)).toBeLessThan(1);
    await page.keyboard.press("Escape");
  }
  await checkPopup(theme);
  await checkPopup(scenario);
  await theme.selectOption("christmas");
  await expect(theme.locator("option:checked")).toHaveText("Christmas Tree · Dark");
  await theme.selectOption({ label: "Christmas Santa · Dark" });
  await page.reload();
  await page.getByRole("button",{name:/Generate a campaign/}).click();
  await expect(theme).toHaveValue("christmas-santa");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(scenario).toHaveCSS("appearance", "base-select");
  await scenario.click();
  await expect(page.locator("select:open")).toHaveCount(1);
  await expect(scenario.locator("option:checked")).toHaveCSS("font-weight", "700");
  await page.keyboard.press("Escape");
  await expect(scenario).toBeFocused();
  expect(await frame()).not.toBe("none");
  await expect(submit).toBeEnabled();

  await page.emulateMedia({ forcedColors: "active" });
  await expect(scenario).toHaveCSS("appearance", "auto");
  expect(await frame()).toBe("none");

  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ forcedColors: "none" });
  await expect(scenario).toHaveCSS("appearance", "base-select");
  await checkPopup(theme);
  await checkPopup(scenario);
  expect(await frame()).toBe("none");
  await theme.selectOption("moonstone");
  await expect(theme).toHaveValue("moonstone");
  await expect(submit).toHaveCSS("min-height", "44px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
