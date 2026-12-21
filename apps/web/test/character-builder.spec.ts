import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { characterNamePools, type Character, type SessionResponse } from "@dnd/shared";
import { SPELLS } from "@dnd/rules-engine";

test.use({
  baseURL: async ({}, use) => {
    await use(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}`);
  },
});

async function joinBuilder(page: Page, request: APIRequestContext, level = 1) {
  const response = await request.post("/api/campaigns", {
    data: { setting: "A roadside inn", tone: "heroic", levelRange: { min: level, max: level } },
  });
  expect(response.ok()).toBe(true);
  const host: SessionResponse = await response.json();
  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  await page.getByLabel("Your name").fill("Robin");
  await page.getByRole("button", { name: "Join the table" }).click();
  await page.getByRole("tab", { name: "Character" }).click();
  return host;
}

test("the optional player tutorial supports chapters, captions and returning to the game", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const host = await (await request.post("/api/campaigns", {
    data: { setting: "A snowy forest", tone: "festive", playerExperience: "beginner" },
  })).json() as SessionResponse;
  const media: string[] = [];
  page.on("request", request => { if (request.url().includes("/tutorial/")) media.push(request.url()); });
  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  const launch = page.getByRole("button", { name: /How to play/ });
  await expect(launch).toBeVisible();
  expect(media).toHaveLength(0);
  await launch.click();
  const dialog = page.getByRole("dialog", { name: "Your first adventure" });
  const video = dialog.locator("video");
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate(v => v.textTracks[0]?.cues?.length ?? 0)).toBeGreaterThan(40);
  await dialog.getByLabel("Jump to chapter").selectOption("11");
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(210);
  await dialog.getByText("Read the transcript").click();
  await expect(dialog.getByRole("heading", { name: "Your first fight" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close tutorial" })).toBeInViewport();
  await dialog.getByRole("button", { name: "Close tutorial" }).click();
  await expect(video).toHaveCount(0);
  await page.getByLabel("Your name").fill("Robin");
  await page.getByRole("button", { name: "Join the table" }).click();
  await page.getByRole("button", { name: "Set up character" }).waitFor();
  await launch.click();
  await expect(dialog).toBeVisible();
  const start = await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  });
  expect(start.ok()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.route("**/tutorial/adventure.mp4", route => route.abort());
  await launch.click();
  await expect(dialog.getByText(/video couldn’t play/)).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Take a seat" })).toBeVisible();
});

test("new players can join a beginner table and switch build modes on a phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await request.post("/api/campaigns", {
    data: { setting: "A snowy forest", tone: "festive", playerExperience: "beginner" },
  });
  const host: SessionResponse = await response.json();
  await page.goto("/");
  await page.getByLabel("Theme").selectOption("christmas-light");
  await page.reload();
  await expect(page.getByLabel("Theme")).toHaveValue("christmas-light");
  await expect(page.locator(".hero-copy")).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "Join a table" }).click();
  await page.getByLabel("Table code", { exact: true }).fill(host.state.campaign.joinCode);
  await page.getByLabel("Your name").fill("Robin");
  await page.getByRole("button", { name: "Join the table" }).click();
  await page.getByRole("tab", { name: "Character" }).click();
  await expect(page.getByRole("button", { name: "Quick build" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Guided build" }).click();
  await expect(page.getByRole("heading", { name: "Step 1 of 4: Basics" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("both builders show the learning curve before choosing a class", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await joinBuilder(page, request);
  const classes = page.getByRole("combobox", { name: "Class", exact: true });
  await expect(classes).toHaveValue("fighter");
  await expect(classes).toHaveAccessibleDescription(/A good first hero/);
  await expect(classes.getByRole("option")).toHaveText([
    "Fighter · Easy", "Rogue · Easy", "Barbarian · Easy",
    "Cleric · Moderate", "Ranger · Moderate", "Bard · Moderate", "Monk · Moderate", "Paladin · Moderate", "Warlock · Moderate",
    "Wizard · Advanced", "Druid · Advanced", "Sorcerer · Advanced",
  ]);
  const cards = page.getByRole("group", { name: "How do you want to play?" }).getByRole("button");
  await expect(cards).toHaveText([/Fighter · Easy/, /Rogue · Easy/, /Cleric · Moderate/, /Wizard · Advanced/]);
  await cards.last().click();
  await expect(classes).toHaveAccessibleDescription(/spellbook/);
  await page.getByRole("button", { name: "Quick build" }).click();
  await expect(classes).toHaveValue("wizard");
  await expect(cards.last()).toHaveAttribute("aria-pressed", "true");
  await classes.selectOption("druid");
  await expect(classes).toHaveAccessibleDescription(/animal forms/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("guided build preserves choices when going back and saves the reviewed character", async ({ page, request }) => {
  await joinBuilder(page, request);
  const next = page.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeDisabled();
  await page.getByLabel("Name", { exact: true }).fill("Ash");
  await expect(next).toBeDisabled();
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await expect(next).toBeDisabled();
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await page.getByRole("button", { name: /^Sneak and scout/ }).click();
  await expect(page.getByRole("combobox", { name: "Class", exact: true })).toHaveValue("rogue");
  await next.click();
  await page.getByText("Customize ability scores").click();
  await page.getByLabel("Dexterity base score").selectOption("14");
  await next.click();
  await expect(page.getByLabel("Appearance (optional)")).toHaveValue(/\S/);
  await expect(page.getByLabel("Public background (optional)")).toHaveValue(/\S/);
  await expect(page.getByLabel("Backstory (optional)")).toHaveValue(/\S/);
  await page.getByLabel("Appearance (optional)").fill("A silver clasp holds their cloak.");
  await page.getByLabel("Public background (optional)").fill("They worked on the river ferries.");
  await page.getByLabel("Backstory (optional)").fill("Looking for a missing sibling.");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByText("Customize ability scores").click();
  await expect(page.getByLabel("Dexterity base score")).toHaveValue("14");
  await next.click();
  await expect(page.getByLabel("Backstory (optional)")).toHaveValue("Looking for a missing sibling.");
  await next.click();
  await expect(page.getByRole("heading", { name: "Step 4 of 4: Review" })).toBeFocused();
  await expect(page.getByText(/Level 1 Human Rogue · Female/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Starting hero" })).toContainText("Sneak Attack");
  await page.getByRole("button", { name: "Enter the story" }).click();
  const sheet = page.locator(".sheet");
  await expect(sheet.getByRole("heading", { name: "Ash" })).toBeVisible();
  await sheet.getByText("Character profile", { exact: true }).click();
  await expect(sheet.getByText(/A silver clasp holds their cloak/)).toBeVisible();
  await expect(sheet.getByText(/They worked on the river ferries/)).toBeVisible();
  await sheet.getByText("Backstory", { exact: true }).click();
  await expect(sheet.getByText("Looking for a missing sibling.")).toBeVisible();
});

test("review previews the equipped shield and fighting style and saves both with the subclass", async ({ page, request }) => {
  await joinBuilder(page, request, 3);
  await page.getByLabel("Name", { exact: true }).fill("Vale");
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  const next = page.getByRole("button", { name: "Next", exact: true });
  for (let step = 0; step < 3; step++) await next.click();
  const ac = page.locator(".preview-stats div").filter({ hasText: "Armor class" }).locator("dd");
  await expect(ac).toHaveText("16");
  await page.getByLabel("Starting equipment").selectOption("guard");
  await expect(ac).toHaveText("18");
  await page.getByLabel("Fighting style").selectOption("defense");
  await expect(ac).toHaveText("19");
  await page.getByLabel("Subclass").selectOption("champion");
  const created = page.waitForResponse(r => r.url().endsWith("/api/table/characters") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enter the story" }).click();
  expect(await (await created).json()).toMatchObject({ ac: 19, supplies: { equipment: { shield: "shield" } },
    martialTraining: { archetype: "champion", styles: ["defense"] } });
});

test("a level 3 Life cleric previews domain spells and keeps all six regular preparations", async ({ page, request }) => {
  await joinBuilder(page, request, 3);
  await page.getByLabel("Name", { exact: true }).fill("Vale");
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await page.getByRole("combobox", { name: "Class", exact: true }).selectOption("cleric");
  for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Subclass").selectOption("life");
  await page.getByText("Full character details").click();
  const spells = page.locator(".creator-options .spell-chip");
  await expect(spells.filter({ hasText: "Spiritual Weapon" })).toHaveCount(1);
  await expect(spells.filter({ hasText: "Sacred Flame" })).toHaveCount(1);
  const created = page.waitForResponse(r => r.url().endsWith("/api/table/characters") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enter the story" }).click();
  const hero: Character = await (await created).json();
  expect(hero.divineDomain).toBe("life");
  expect(hero.preparedSpells).toHaveLength(6);
  expect(hero.preparedSpells).not.toContain("spiritual_weapon");
  expect(hero.preparedSpells).toContain("healing_word");
});

test("guided level 3 creation previews and saves Draconic Resilience", async ({ page, request }) => {
  await joinBuilder(page, request, 3);
  await page.getByLabel("Name", { exact: true }).fill("Vale");
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await page.getByRole("combobox", { name: "Class", exact: true }).selectOption("sorcerer");
  for (let step = 0; step < 3; step++) await page.getByRole("button", { name: "Next", exact: true }).click();
  const score = (label: string) => page.locator(".preview-stats div").filter({ hasText: label }).locator("dd");
  const hp = Number(await score("Hit points").innerText());
  const ac = Number(await score("Armor class").innerText());
  await page.getByLabel("Sorcerer dragon ancestor").selectOption("silver");
  await expect(score("Hit points")).toHaveText(String(hp + 3));
  await expect(score("Armor class")).toHaveText(String(ac + 3));
  const created = page.waitForResponse(r => r.url().endsWith("/api/table/characters") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enter the story" }).click();
  expect(await (await created).json()).toMatchObject({
    level: 3, hp: hp + 3, maxHp: hp + 3, ac: ac + 3, supplies: { draconicBloodline: "silver" },
  });
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  await expect(page.locator(".sheet").getByRole("button", { name: "About Draconic Resilience" })).toBeVisible();
});

test("quick build saves a higher-level caster without manual choices", async ({ page, request }) => {
  await joinBuilder(page, request, 5);
  await page.getByRole("button", { name: "Quick build", exact: true }).click();
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("male");
  const name = page.getByLabel("Name", { exact: true });
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await expect(name).toHaveValue(/^\S+ \S+$/);
  const humanName = await name.inputValue();
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("half_elf");
  await expect(name).not.toHaveValue(humanName);
  const halfElfName = await name.inputValue();
  await page.getByRole("button", { name: "Portrait: crown" }).click();
  await page.getByRole("button", { name: /^Cast spells/ }).click();
  await expect(page.getByRole("region", { name: "Starting hero" })).toContainText("Cantrip");
  const level = page.getByLabel("Starting level", { exact: true });
  await expect(level).toHaveValue("5");
  await expect(level).not.toBeEditable();
  await expect(name).toHaveValue(halfElfName);
  await page.getByText("Stats and starting gear").click();
  await expect(page.getByText(/^Starting gear: Quarterstaff.*Spellbook.*Potion of Healing/)).toBeVisible();
  const created = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/characters") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Create character", exact: true }).click();
  const response = await created;
  expect(response.ok(), await response.text()).toBe(true);
  const character: Character = await response.json();
  expect(character).toMatchObject({
    name: halfElfName,
    gender: "male",
    level: 5,
    xp: 6500,
    proficiencyBonus: 3,
    asiTaken: 1,
    abilities: { int: 18 },
    supplies: { healingPotions: 1, equipment: { weapon: "quarterstaff", armor: null } },
    backstory: expect.stringMatching(/\S/),
    profile: { portrait: "crown", appearance: expect.stringMatching(/\S/), background: expect.stringMatching(/\S/) },
  });
  expect(character.hp).toBe(character.maxHp);
  expect(new Set(character.skills).size).toBe(4);
  expect(character.preparedSpells.length).toBeGreaterThan(0);
  const sheet = page.locator(".sheet");
  await expect(sheet.getByRole("heading", { name: character.name })).toBeVisible();
  const spell = SPELLS[character.preparedSpells[0]];
  const sheetHelp = sheet.getByRole("button", { name: `About ${spell.name}`, exact: true });
  await sheetHelp.focus();
  await sheetHelp.press("Enter");
  await expect(sheet.getByText(spell.description, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet.getByText(spell.description, { exact: true })).toBeHidden();

  const preparation = page.locator(".prepared-option").filter({
    has: page.getByRole("button", { name: `About ${spell.name}`, exact: true }),
  });
  const checkbox = preparation.getByRole("checkbox");
  await expect(checkbox).toBeChecked();
  await preparation.getByRole("button", { name: `About ${spell.name}`, exact: true }).click();
  await expect(preparation.getByText(spell.description, { exact: true })).toBeVisible();
  await expect(checkbox).toBeChecked();
});

test("the waiting room starts only after all players stay ready for the countdown", async ({ page, request }) => {
  const host = await joinBuilder(page, request);
  const joined = await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Rowan" },
  });
  expect(joined.ok()).toBe(true);
  const other: SessionResponse = await joined.json();
  const headers = { Authorization: `Bearer ${other.token}` };
  const otherCharacter = await request.post("/api/table/characters", {
    headers, data: { name: "Rowan", ancestry: "Human", className: "fighter", gender: "male" },
  });
  expect(otherCharacter.ok(), await otherCharacter.text()).toBe(true);

  await page.getByRole("button", { name: "Quick build", exact: true }).click();
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await page.getByRole("button", { name: "Create character", exact: true }).click();
  await page.getByRole("tab", { name: "Waiting room" }).click();

  const ready = page.getByRole("button", { name: "Ready", exact: true });
  const cancel = page.getByRole("button", { name: "Cancel ready", exact: true });
  const timer = page.getByRole("timer");
  await ready.click();
  await expect(page.getByText("1 of 2 players ready.")).toBeVisible();
  await expect(timer).toHaveCount(0);

  const otherReady = await request.patch("/api/table/ready", { headers, data: { ready: true } });
  expect(otherReady.ok()).toBe(true);
  await expect(timer).toHaveText(/Starting in \d+s/);
  const firstCountdown = (await (await request.get("/api/table", { headers })).json()) as SessionResponse["state"];
  expect(firstCountdown.lobby.countdown!.endsAt - firstCountdown.lobby.countdown!.serverTime).toBeGreaterThan(8_000);
  await cancel.click();
  await expect(page.getByText("1 of 2 players ready.")).toBeVisible();
  await expect(timer).toHaveCount(0);

  await ready.click();
  await expect(timer).toHaveText(/Starting in \d+s/);
  const secondCountdown = (await (await request.get("/api/table", { headers })).json()) as SessionResponse["state"];
  expect(secondCountdown.lobby.countdown!.endsAt).toBeGreaterThan(firstCountdown.lobby.countdown!.endsAt);
  await expect(page.getByText("The session has started.")).toBeVisible({ timeout: 12_000 });
  await expect(page.locator(".story-column")).toBeVisible();
});

test("random profiles follow ancestry while preserving player edits", async ({ page, request }) => {
  await joinBuilder(page, request);
  await page.getByRole("button", { name: "Quick build", exact: true }).click();
  const gender = page.getByRole("combobox", { name: "Gender", exact: true });
  await gender.selectOption("male");
  const ancestry = page.getByRole("combobox", { name: "Ancestry", exact: true });
  await ancestry.selectOption("dragonborn");
  await page.getByText("Character profile (optional)", { exact: true }).click();
  const randomize = page.getByRole("button", { name: "Random profile", exact: true });
  const appearance = page.getByLabel("Appearance (optional)");
  const background = page.getByLabel("Public background (optional)");

  await randomize.click();
  await expect(appearance).toHaveValue(/scales|muzzle/i);
  await expect(background).not.toHaveValue("");
  await expect(background).toHaveValue(/\bHe\b/);
  const firstAppearance = await appearance.inputValue();
  const firstBackground = await background.inputValue();
  await randomize.click();
  await expect(appearance).not.toHaveValue(firstAppearance);
  await expect(background).not.toHaveValue(firstBackground);
  await gender.selectOption("female");
  await expect(background).toHaveValue(/\bShe\b/);
  await expect(background).not.toHaveValue(/\b(?:they|them|their)\b/i);

  await background.fill("They repair old musical instruments.");
  await ancestry.selectOption("tiefling");
  await expect(appearance).toHaveValue(/horn/i);
  await expect(background).toHaveValue("They repair old musical instruments.");

  await appearance.fill("Their scarf is covered in tiny stars.");
  await ancestry.selectOption("high_elf");
  await expect(appearance).toHaveValue("Their scarf is covered in tiny stars.");
  await randomize.click();
  await expect(appearance).toHaveValue(/pointed ear/i);
  const rolledAppearance = await appearance.inputValue();
  const rolledBackground = await background.inputValue();
  const created = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/characters") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Create character", exact: true }).click();
  const response = await created;
  expect(response.ok(), await response.text()).toBe(true);
  expect(await response.json()).toMatchObject({
    lineage: { key: "high_elf" },
    gender: "female",
    profile: { appearance: rolledAppearance, background: rolledBackground },
  });
});

test("quick build rolls names for the selected gender and saves an edited name", async ({ page, request }) => {
  await joinBuilder(page, request);
  await page.getByRole("button", { name: "Quick build", exact: true }).click();
  const gender = page.getByRole("combobox", { name: "Gender", exact: true });
  const ancestry = page.getByRole("combobox", { name: "Ancestry", exact: true });
  const name = page.getByLabel("Name", { exact: true });
  const randomName = page.getByRole("button", { name: "Random name", exact: true });
  await expect(name).toHaveValue("");
  await expect(randomName).toBeDisabled();
  await gender.selectOption("male");
  await gender.press("Tab");
  await expect(ancestry).toBeFocused();
  await expect(name).toHaveValue("");
  await expect(randomName).toBeDisabled();
  await ancestry.selectOption("half_elf");
  const original = await name.inputValue();
  expect(characterNamePools.half_elf.first.male).toContain(original.split(" ")[0]);
  await gender.selectOption("female");
  const femaleName = await name.inputValue();
  expect(characterNamePools.half_elf.first.female).toContain(femaleName.split(" ")[0]);
  await randomName.click();
  await expect(name).not.toHaveValue(femaleName);
  expect(characterNamePools.half_elf.first.female).toContain((await name.inputValue()).split(" ")[0]);
  await name.fill("");
  await expect(page.getByRole("button", { name: "Create character", exact: true })).toBeDisabled();
  await name.fill("Ash Voss");
  await gender.selectOption("male");
  await ancestry.selectOption("high_elf");
  await expect(name).toHaveValue("Ash Voss");
  await page.getByText("Character profile (optional)", { exact: true }).click();
  await page.getByLabel("Appearance (optional)").fill("Their boots are flecked with silver paint.");
  await page.getByRole("button", { name: "Create character", exact: true }).click();
  const sheet = page.locator(".sheet");
  await expect(sheet.getByRole("heading", { name: "Ash Voss" })).toBeVisible();
  await sheet.getByText("Character profile", { exact: true }).click();
  await expect(sheet.getByText(/Their boots are flecked with silver paint/)).toBeVisible();

  await sheet.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByLabel("Appearance (optional)").fill("");
  await page.getByLabel("Public background (optional)").fill("They used to paint stage scenery.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const partyProfile = page.locator(".party-member").filter({ hasText: "Ash Voss" });
  await partyProfile.getByText("Character profile", { exact: true }).click();
  await expect(partyProfile.getByText(/They used to paint stage scenery/)).toBeVisible();
  await expect(partyProfile.getByText(/silver paint/)).toHaveCount(0);
  await expect(sheet.getByText(/· Female ·/)).toBeVisible();
});
