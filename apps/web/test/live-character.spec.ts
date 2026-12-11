import { expect, test, type APIResponse, type Page } from "@playwright/test";
import type { Character, SessionResponse, TableState } from "@dnd/shared";

test.use({
  baseURL: async ({}, use) => {
    await use(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}`);
  },
});

async function json<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

test("enemy options update after moving into melee and spending an attack", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A barricaded road", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  await page.getByLabel("Your name").fill("Guard");
  const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
  await page.getByRole("button", { name: "Join the table" }).click();
  const { token } = await (await joined).json() as SessionResponse;
  const headers = { authorization: `Bearer ${token}` };
  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Guard", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: { layout: "barricaded-approach", monsters: [{ kind: "zombie", count: 1 }] },
  }));
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  const target = state.combat?.combatants.find(({ kind }) => kind === "monster");
  expect(target).toBeDefined();
  // If the fighter won initiative, give the zombie one turn to reach the barricade.
  if (target?.zoneId === "enemy") {
    await json(await request.post("/api/table/combat/actions", {
      headers, data: { kind: "end-turn", turnId: state.combat?.turn?.id },
    }));
  }

  const enemies = page.getByRole("region", { name: "Enemy options" });
  const zombie = enemies.getByRole("button", { name: /Zombie.*Barricade.*10 ft away/ });
  await zombie.click();
  await expect(enemies.getByText(/Out of range/)).toBeVisible();
  await enemies.getByRole("button", { name: "Move to Barricade · 10 ft (20 ft movement)" }).click();
  await expect(enemies.getByRole("button", { name: /Zombie.*Same zone/ })).toHaveAttribute("aria-expanded", "true");
  await enemies.getByRole("button", { name: /Choose Attack/ }).click();

  const actions = page.getByRole("form", { name: "Combat actions" });
  await expect(actions.getByRole("combobox", { name: "Target", exact: true })).toHaveValue(target!.id);
  const rollAttack = actions.getByRole("button", { name: "Roll attack", exact: true });
  await expect(rollAttack).toHaveAccessibleDescription(/Dice: d20[+-]\d+ to hit · 1d\d+[+-]\d+ damage on hit/);
  const attackResponse = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/combat/actions") && response.request().postDataJSON()?.kind === "attack");
  await rollAttack.click();
  expect((await attackResponse).ok()).toBe(true);
  await expect(enemies.getByText(/Your action has already been used/)).toBeVisible();
  const afterAttack = await json<TableState>(await request.get("/api/table", { headers }));
  const attackMessage = afterAttack.messages.findLast(({ toolEvents }) =>
    toolEvents.some(({ name }) => name === "attack"));
  const attack = (attackMessage?.toolEvents[0].result as { attack: { attack: { natural: number; total: number } } }).attack.attack;
  const attackDice = page.locator(".roll-result").filter({ hasText: /Attack · d20/ }).last();
  await expect(attackDice.locator(".roll-face")).toHaveText(String(attack.natural));
  await expect(attackDice.locator("strong")).toHaveText(`= ${attack.total}`);

  await page.getByRole("tab", { name: "Character" }).click();
  const prompt = page.getByRole("dialog", { name: "Saving throw" });
  await json(await request.post("/api/table/combat/saves", {
    headers: hostHeaders, data: { targetId: state.turn.activeCombatantId, ability: "dex", dc: 13, reason: "Falling rubble" },
  }));
  await expect(prompt.getByText("Falling rubble · DC 13")).toBeVisible();
  await expect(prompt.getByText(/Your character sheet: d20/)).toBeVisible();
  await prompt.getByRole("button", { name: "Roll saving throw" }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByRole("tab", { name: "Character" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Story" }).click();
  await expect(page.getByText(/Guard — Dexterity save for Falling rubble/)).toBeVisible();
  await expect(page.locator(".roll-result").filter({ hasText: /Save · d20/ })).toBeVisible();
});

test("a player proposes an improvised action and the host resolves it after reloading", async ({ page, browser, baseURL, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined gatehouse", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const dmPage = await browser.newPage({ baseURL });
  await dmPage.addInitScript(({ token, campaign, me }) => {
    if (localStorage.getItem("lorekeeper.sessions.v1")) return;
    localStorage.setItem("lorekeeper.sessions.v1", JSON.stringify([{
      token, campaignId: campaign.id, campaignName: campaign.name, joinCode: campaign.joinCode,
      role: me.role, playerName: me.name, playerId: me.id, updatedAt: campaign.updatedAt,
    }]));
    sessionStorage.setItem("lorekeeper.current.v1", token);
  }, { token: host.token, campaign: host.state.campaign, me: host.state.me });
  await dmPage.goto("/#/table");

  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  await page.getByLabel("Your name").fill("Ada");
  const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
  await page.getByRole("button", { name: "Join the table" }).click();
  const { token } = await (await joined).json() as SessionResponse;
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${token}` },
    data: { name: "Ada", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: { monsters: [{ kind: "giant_rat", count: 1 }] },
  }));

  const composer = page.getByRole("textbox", { name: "What do you do?" });
  await composer.fill("I drop the loose stone next to the giant rat.");
  await page.getByRole("button", { name: "Act", exact: true }).click();
  await expect(page.getByRole("button", { name: "Withdraw proposal" })).toBeVisible();
  await expect(composer).toBeDisabled();

  const panel = dmPage.getByRole("region", { name: "Pending combat proposal" });
  await expect(panel.getByText("I drop the loose stone next to the giant rat.")).toBeVisible();
  await dmPage.reload();
  await panel.getByLabel("Resolution").selectOption("ruling");
  await panel.getByLabel("Outcome", { exact: true }).fill("The stone clips the giant rat.");
  await panel.getByLabel("Apply damage").check();
  await panel.getByLabel("Damage target").selectOption({ label: "Giant Rat" });
  await panel.getByLabel("Damage amount").fill("2");
  await panel.getByRole("button", { name: "Apply ruling" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByText(/The stone clips the giant rat.*2 bludgeoning damage/)).toBeVisible();
  await expect(composer).toBeEnabled();
  await dmPage.close();
});

test("open character sheets follow live progression, spell slots, and temporary armor", async ({ page: priestPage, browser, baseURL, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A roadside chapel", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const join = async (page: Page, name: string, className: "cleric" | "fighter") => {
    await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
    await page.getByLabel("Your name").fill(name);
    const joinedResponse = page.waitForResponse((response) => response.url().endsWith("/api/join"));
    await page.getByRole("button", { name: "Join the table" }).click();
    const { token } = await (await joinedResponse).json() as SessionResponse;
    const headers = { authorization: `Bearer ${token}` };
    const hero = await json<Character>(await request.post("/api/table/characters", {
      headers, data: { name, className, ancestry: "Human" },
    }));
    await expect(page.getByText("Live", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Character" }).click();
    await expect(page.locator(".sheet").getByRole("heading", { name })).toBeVisible();
    return { hero, headers, sheet: page.locator(".sheet") };
  };

  const guardPage = await browser.newPage({ baseURL });
  const priest = await join(priestPage, "Priest", "cleric");
  const guard = await join(guardPage, "Guard", "fighter");
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));

  // Hold an older response after the server has committed and broadcast it.
  // A subsequent XP event must remain authoritative when that response arrives.
  let releaseResponse = () => {};
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve; });
  let prepCommitted = () => {};
  const prepared = new Promise<void>((resolve) => { prepCommitted = resolve; });
  await priestPage.route("**/prepared-spells", async (route) => {
    const response = await route.fetch();
    prepCommitted();
    await responseGate;
    await route.fulfill({ response });
  }, { times: 1 });
  const prepare = priestPage.getByRole("button", { name: "Prepare spells", exact: true });
  const ward = priestPage.getByRole("checkbox", { name: /Shield of Faith/ });
  try {
    // Keep only Shield of Faith prepared so the combat action is predictable.
    const checked = priestPage.locator(".prepared-panel input:checked");
    while (await checked.count()) {
      await checked.first().uncheck();
    }
    await ward.check();
    await prepare.click();
    await prepared;
    await json(await request.post(`/api/table/characters/${priest.hero.id}/xp`, {
      headers: hostHeaders, data: { amount: 50 },
    }));
    await expect(priest.sheet.getByText("50 XP", { exact: true })).toBeVisible();
  } finally {
    releaseResponse();
  }
  await expect(prepare).toBeEnabled();
  await expect(priest.sheet.getByText("50 XP", { exact: true })).toBeVisible();
  for (const { hero, amount } of [{ hero: priest.hero, amount: 2650 }, { hero: guard.hero, amount: 2700 }]) {
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, {
      headers: hostHeaders, data: { amount },
    }));
  }
  await expect(priest.sheet.getByText(/Level 4 Cleric/)).toBeVisible();
  await expect(guard.sheet.getByText(/Level 4 Fighter/)).toBeVisible();

  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: { monsters: [{ kind: "giant_rat", count: 1 }] },
  }));
  const table = async () => json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  let state = await table();
  // The server resolves monster turns itself. If the guard won initiative,
  // ending that turn brings up the priest, regardless of the initiative rolls.
  if (state.turn.activeCombatantId === guard.hero.id) {
    await json(await request.post("/api/table/combat/actions", {
      headers: guard.headers, data: { kind: "end-turn", turnId: state.combat?.turn?.id },
    }));
    state = await table();
  }
  expect(state.turn.activeCombatantId).toBe(priest.hero.id);
  await json(await request.post("/api/table/combat/actions", {
    headers: priest.headers, data: {
      kind: "spell", spell: "shield_of_faith", slotLevel: 1, targetId: guard.hero.id, turnId: state.combat?.turn?.id,
    },
  }));
  const armor = guard.sheet.locator(".stat").filter({ hasText: "Armor" }).locator("strong");
  await expect(armor).toHaveText(String(guard.hero.ac + 2));
  await expect(priest.sheet.locator(".slot-row").first()).toContainText("3/4");
  await json(await request.post("/api/table/combat/actions", {
    headers: priest.headers, data: { kind: "dodge", turnId: state.combat?.turn?.id },
  }));
  await expect(priest.sheet.getByText("Conditions: dodging")).toBeVisible();

  await guardPage.reload();
  await expect(guardPage.getByText("Live", { exact: true })).toBeVisible();
  await guardPage.getByRole("tab", { name: "Character" }).click();
  await expect(armor).toHaveText(String(guard.hero.ac + 2));

  const concentration = (await table()).combat?.combatants.find(({ id }) => id === priest.hero.id)?.concentration;
  expect(concentration).toBeDefined();
  await json(await request.post("/api/table/combat/concentration/end", {
    headers: priest.headers, data: { characterId: priest.hero.id, id: concentration?.id },
  }));
  await expect(armor).toHaveText(String(guard.hero.ac));
  await json(await request.post("/api/table/end-combat", { headers: hostHeaders }));
  await expect(priest.sheet.getByText("Conditions: dodging")).toHaveCount(0);
  await expect(priest.sheet.locator(".slot-row").first()).toContainText("3/4");
});
