import { expect, test } from "@playwright/test";
import { NewCampaignSchema } from "@dnd/shared";
import { CAMPAIGN_TEMPLATES } from "../src/components/campaign-templates";

test("every built-in story brief fits the campaign creation API", () => {
  for (const { name, setting, tone, premise } of CAMPAIGN_TEMPLATES) {
    const draft = NewCampaignSchema.safeParse({ name, setting, tone, premise });
    expect(draft.success, `${name}: ${draft.error?.message ?? ""}`).toBe(true);
  }
});

test("a prepared one-off opens a fresh table at the selected level without sending the private plan",async({page})=>{
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  await page.getByLabel("Scenario template").selectOption("remembered-glass");
  await page.getByText(/^Character levels ·/).click();
  await expect(page.getByLabel("Target session duration")).toHaveCount(0);
  await page.getByLabel("Character level").selectOption("4");
  await page.getByLabel("Minimum players").fill("3");
  await expect(page.getByLabel("Player experience")).toHaveValue("beginner");
  const creating=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/campaigns" && req.method()==="POST");
  await page.getByRole("button",{name:"Load adventure"}).click();
  const payload=(await creating).postDataJSON();
  expect(payload).toMatchObject({preparedAdventure:"remembered-glass",levelRange:{min:4,max:4},partyRange:{min:3,max:4},playerExperience:"beginner"});
  expect(payload).not.toHaveProperty("premise");
  expect(payload).not.toHaveProperty("blueprint");
  await expect(page.getByRole("heading",{name:"Waiting room"})).toBeVisible();
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.getByLabel("Player experience")).toHaveValue("beginner");
});

test("campaign setup keeps template spoilers hidden while sending the full brief", async ({ page }) => {
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);

  const scenario = page.getByLabel("Scenario template");
  const reveal = page.getByRole("checkbox", { name: /Show campaign hook/ });
  const brief = page.getByLabel("Story brief (optional)");
  await expect(reveal).toBeHidden();
  await expect(brief).toHaveCount(0);

  await scenario.selectOption("missing-christmas-star");
  await page.getByText("Customize the setting and story").click();
  await expect(reveal).not.toBeChecked();
  await reveal.check();
  await expect(brief).toHaveValue(CAMPAIGN_TEMPLATES.find(({ id }) => id === "missing-christmas-star")!.premise);
  await scenario.selectOption("gingerbread-uprising");
  await page.getByText("Customize the setting and story").click();
  await expect(reveal).not.toBeChecked();
  await expect(brief).toHaveCount(0);

  await page.getByRole("combobox", { name: "Setting", exact: true }).selectOption("A winter festival");
  await page.getByRole("combobox", { name: "Atmosphere", exact: true }).selectOption({ label: "Custom atmosphere…" });
  await page.getByLabel("Custom atmosphere", { exact: true }).fill("Festive, with a hint of danger");
  await reveal.check();
  const editedBrief = `${await brief.inputValue()} End with a shared feast.`;
  await brief.fill(editedBrief);
  await reveal.uncheck();
  await expect(brief).toHaveCount(0);

  const creation = page.waitForRequest((request) =>
    request.method() === "POST" && new URL(request.url()).pathname === "/api/campaigns");
  await page.getByRole("button", { name: "Generate campaign" }).click();
  expect((await creation).postDataJSON()).toMatchObject({
    setting: "A winter festival",
    tone: "Festive, with a hint of danger",
    premise: editedBrief,
  });
  await expect(page.getByRole("heading", { name: "Waiting room" })).toBeVisible();
});
