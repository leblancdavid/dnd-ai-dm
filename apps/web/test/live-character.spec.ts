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
