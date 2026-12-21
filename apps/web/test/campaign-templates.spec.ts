import { expect, test } from "@playwright/test";
import { CHRISTMAS_ADVENTURES, NewCampaignSchema, PREPARED_ADVENTURES } from "@dnd/shared";
import { CAMPAIGN_TEMPLATES } from "../src/components/campaign-templates";

test("every built-in story brief fits the campaign creation API", () => {
  for (const { name, setting, tone, premise } of CAMPAIGN_TEMPLATES) {
    const draft = NewCampaignSchema.safeParse({ name, setting, tone, premise });
    expect(draft.success, `${name}: ${draft.error?.message ?? ""}`).toBe(true);
  }
});

test("prepared templates share one list and keep their settings separate from editable briefs",async({page})=>{
  await page.setViewportSize({width:360,height:740});
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  const ready=page.getByRole("button",{name:/Ready to play/});
  await expect(ready).toHaveAttribute("aria-pressed","true");
  const prepared=page.getByLabel("Campaign template");
  await expect(prepared.locator(":scope > option")).toHaveText(PREPARED_ADVENTURES.map(item=>item.title));
  await expect(page.getByLabel("Scenario template")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
  await prepared.selectOption("ready-midnight-sleigh-express");
  await expect(page.getByLabel("Campaign length")).toHaveValue("one-off");
  await expect(page.getByLabel("Campaign length").locator("option:disabled")).toHaveCount(3);
  await expect(page.getByLabel("Target session duration").locator("option:disabled")).toHaveCount(0);
  await page.getByLabel("Target session duration").selectOption("4");
  const generate=page.getByRole("button",{name:/Generate a campaign/});
  await generate.click();
  await expect(prepared).toHaveCount(0);
  const templates=page.getByLabel("Scenario template");
  await expect(templates.locator('option[value^="ready-"]')).toHaveCount(0);
  for(const {storyId} of CHRISTMAS_ADVENTURES) await expect(templates.locator(`option[value="${storyId}"]`)).toHaveCount(1);
  await templates.selectOption("custom");
  await page.getByLabel("Custom scenario prompt").fill("Find the lost bell.");
  await page.getByLabel("Campaign length").selectOption("short");
  await ready.click();
  await expect(prepared).toHaveValue("ready-midnight-sleigh-express");
  await expect(page.getByLabel("Target session duration")).toHaveValue("4");
  await generate.click();
  await expect(page.getByLabel("Custom scenario prompt")).toHaveValue("Find the lost bell.");
  await expect(page.getByLabel("Campaign length")).toHaveValue("short");
});

for(const [id,language,level,max] of [["remembered-glass","adult",4,4],["christmas-star","children",5,8]] as const)
test(`${id} opens a fresh table at the selected level without sending the private plan`,async({page})=>{
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  const duration=page.getByLabel("Target session duration");
  await duration.selectOption("4");
  await page.getByLabel("Campaign template").selectOption(id);
  await expect(duration).toHaveValue("1");
  await expect(duration.locator("option:disabled")).toHaveText(["2 hours","3 hours","4 hours"]);
  await page.getByText(/^Character levels ·/).click();
  await page.getByLabel("Character level").selectOption(String(level));
  await page.getByLabel("Minimum players").fill("3");
  await expect(page.getByLabel("Player experience")).toHaveValue("beginner");
  const creating=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/campaigns" && req.method()==="POST");
  await page.getByRole("button",{name:"Load adventure"}).click();
  const payload=(await creating).postDataJSON();
  expect(payload).toMatchObject({preparedAdventure:id,length:"one-off",oneOffHours:1,storyLanguage:language,levelRange:{min:level,max:level},partyRange:{min:3,max},playerExperience:"beginner"});
  expect(payload).not.toHaveProperty("premise");
  expect(payload).not.toHaveProperty("blueprint");
  await expect(page.getByRole("heading",{name:"Waiting room"})).toBeVisible();
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.getByLabel("Player experience")).toHaveValue("beginner");
});

test("a returning family can load a four-hour adventure with alternate puzzles",async({page})=>{
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  await page.getByLabel("Campaign template").selectOption("ready-snow-globe-heist");
  const alternate=page.getByLabel(/Use alternate puzzles/);
  await alternate.check();
  await page.getByLabel("Campaign template").selectOption("ready-gingerbread-uprising");
  await expect(alternate).not.toBeChecked();
  await alternate.check();
  await page.getByLabel("Target session duration").selectOption("4");
  const request=page.waitForRequest(req=>new URL(req.url()).pathname==="/api/campaigns" && req.method()==="POST");
  await page.getByRole("button",{name:"Load adventure"}).click();
  const data=(await request).postDataJSON();
  expect(data).toMatchObject({preparedAdventure:"ready-gingerbread-uprising",alternatePuzzles:true,
    storyLanguage:"children",oneOffHours:4,levelRange:{min:3,max:3},partyRange:{min:2,max:8}});
  expect(data).not.toHaveProperty("blueprint");
  await expect(page.getByRole("heading",{name:"Waiting room"})).toBeVisible();
});

test("campaign setup keeps template spoilers hidden while sending the full brief", async ({ page }) => {
  await page.goto(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/#/dm/new`);
  await page.getByRole("button",{name:/Generate a campaign/}).click();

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
