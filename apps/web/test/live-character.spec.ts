import { expect, test, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";
import { CHRISTMAS_ADVENTURES, STORY_PAGE_SIZE, campaignProgress } from "@dnd/shared";
import { encounterLayout } from "@dnd/rules-engine";
import type { CampaignPlay, Character, SessionResponse, TableState } from "@dnd/shared";

test.use({
  baseURL: async ({}, use) => {
    await use(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}`);
  },
});

test("the host can choose a story language when creating a campaign and change it later", async ({ page }) => {
  await page.goto("/#/dm/new");
  await expect(page.getByLabel("Exploration turns")).toHaveValue("individual");
  await page.getByRole("button",{name:/Generate a campaign/}).click();
  const language = page.getByLabel("Story language");
  await expect(language).toHaveValue("adult");
  await language.selectOption("children");
  await page.getByRole("button", { name: "Generate campaign" }).click();
  await page.getByRole("tab", { name: "Settings" }).click();
  const turns=page.getByLabel("Exploration turns");
  await expect(turns).toHaveValue("individual");
  await turns.selectOption("shared");
  await expect(page.getByLabel("Turns per split-party group")).toBeVisible();
  await turns.selectOption("individual");
  await expect(page.getByLabel("Turns per split-party group")).toHaveCount(0);
  await expect(language).toHaveValue("children");

  const saved = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/story-language") && response.request().method() === "PATCH");
  await language.selectOption("youth");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(language).toHaveValue("youth");
});

test("campaign experience sets the combat view without restricting a fighter's actions", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A guard post", tone: "heroic", playerExperience: "beginner" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Guard" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const headers = { authorization: `Bearer ${player.token}` };
  expect(player.state.play.session.playerExperience).toBe("beginner");
  expect((await request.patch("/api/table/player-experience", { headers, data: { playerExperience: "intermediate" } })).status()).toBe(403);
  const backup = await json(await request.get("/api/table/export", { headers: hostHeaders }));
  const copy = await json<SessionResponse>(await request.post("/api/campaigns/import", { data: backup }));
  expect(copy.state.play.session.playerExperience).toBe("beginner");

  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Guard", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      monsters: [{ kind: "ogre", count: 2 }], surprise: { heroIds: [], monsterIndices: [0, 1] },
    },
  }));
  await openTable(page, player);
  const actions = page.getByRole("form", { name: "Combat actions" });
  const more = actions.getByRole("button", { name: "More actions", exact: true });
  await expect(more).toBeVisible();
  await expect(page.locator(".turn-your .turn-actor")).toHaveText("Guard");
  await expect(page.locator(".turn-actor")).toBeInViewport();
  const foes = actions.getByRole("button", { name: /Target Ogre.*enemy/i });
  await expect(foes).toHaveCount(2);
  await expect(foes.first().locator(".portrait")).toBeVisible();
  await expect(foes.first()).toHaveAttribute("aria-pressed", "true");
  await foes.last().click();
  await expect(foes.last()).toHaveAttribute("aria-pressed", "true");
  await expect(foes.first()).toHaveAttribute("aria-pressed", "false");
  await expect(actions.getByRole("group", { name: "Turn controls" })).toContainText(/Target: Ogre.*2.*enemy/i);
  await expect(actions.getByText("Ready a weapon attack", { exact: true })).toHaveCount(0);
  await expect(actions.getByRole("combobox", { name: "Action", exact: true })).toHaveCount(0);
  await more.click();
  await expect(actions.getByRole("button", { name: "Class abilities", exact: true })).toBeVisible();
  await expect(actions.getByText("Ready a weapon attack", { exact: true })).toBeVisible();
  await expect(actions.getByRole("option", { name: /Shove/ })).toBeAttached();
  await actions.getByRole("button", { name: "Fewer actions", exact: true }).click();

  await json(await request.patch("/api/table/player-experience", { headers: hostHeaders, data: { playerExperience: "intermediate" } }));
  await expect(more).toHaveCount(0);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByLabel("My combat view").selectOption("focused");
  await page.reload();
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await expect(more).toBeVisible();
  const strike = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/combat/actions") && response.request().postDataJSON()?.kind === "attack");
  await actions.getByRole("button", { name: "Roll attack", exact: true }).click();
  expect((await strike).ok()).toBe(true);
});

test("a sorcerer can use Metamagic from Focused combat", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A training ground", tone: "heroic", playerExperience: "beginner" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "sorcerer", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  const trained = await json<Character>(await request.post(`/api/table/characters/${hero.id}/xp`, {
    headers: hostHeaders, data: { amount: 900 },
  }));
  await json(await request.post(`/api/table/characters/${hero.id}/supplies`, {
    headers, data: { kind: "metamagic", option: "distant", revision: trained.supplies?.revision ?? 0 },
  }));
  await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, {
    headers, data: { spells: ["magic_missile"] },
  }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "close-quarters", monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] },
    },
  }));
  await openTable(page, player);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Cast a spell", exact: true }).click();
  const spell = actions.getByRole("combobox", { name: "Spell", exact: true });
  await expect(spell).toHaveValue("");
  await spell.selectOption("magic_missile");
  await expect(actions.locator('.roll-preview [data-icon="force"]')).toBeVisible();
  await expect(actions.getByText(/Level 1 slot \(/)).toBeVisible();
  const metamagic = actions.getByRole("combobox", { name: "Metamagic", exact: true });
  await expect(metamagic).toBeHidden();
  await actions.locator("summary").filter({ hasText: /^Casting options$/ }).click();
  await metamagic.selectOption("distant");
  const cast = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/combat/actions") && response.request().postDataJSON()?.spell === "magic_missile");
  await actions.getByRole("button", { name: "Cast & roll 3 darts", exact: true }).click();
  expect((await cast).ok()).toBe(true);
  const after = await json<TableState>(await request.get("/api/table", { headers }));
  expect(after.characters.find(({ id }) => id === hero.id)?.supplies?.sorceryPointsSpent).toBe(1);
});

test("the host can set a one-off duration and review its pacing", async ({ page }) => {
  await page.goto("/#/dm/new");
  await page.getByRole("button",{name:/Generate a campaign/}).click();
  const length = page.getByLabel("Campaign length");
  const duration = page.getByLabel("Target session duration");
  await expect(duration).toHaveValue("1");
  await duration.selectOption("4");
  await length.selectOption("short");
  await expect(duration).toHaveCount(0);
  await length.selectOption("one-off");
  await expect(duration).toHaveValue("4");
  await page.getByRole("button", { name: "Generate campaign" }).click();
  await page.getByRole("tab", { name: "Host", exact: true }).click();
  await page.getByText("Campaign setup and bookkeeping", { exact: true }).click();
  await page.getByText("Campaign plan · Host only", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Session pacing · About 4 hours" })).toBeVisible();
  await expect(page.getByText("Combat at Marsh Causeway · ~40 min")).toBeVisible();
});

test("older story entries load on demand from the History tab", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` },
    data: { status: "active" },
  }));
  const backup = await json<Record<string, unknown>>(await request.get("/api/table/export", {
    headers: { authorization: `Bearer ${host.token}` },
  }));
  const messages = Array.from({ length: STORY_PAGE_SIZE + 1 }, (_, index) => ({
    id: `entry-${index}`, campaignId: host.state.campaign.id, role: "assistant",
    authorId: null, authorName: "Dungeon Master", content: `Log entry ${index}`,
    toolEvents: [], createdAt: new Date().toISOString(),
  }));
  const restored = await json<SessionResponse>(await request.post("/api/campaigns/import", {
    data: { ...backup, messages },
  }));
  await openTable(page, restored);
  await expect(page.getByText(`Log entry ${STORY_PAGE_SIZE}`, { exact: true })).toBeAttached();
  await expect(page.getByText("Log entry 0", { exact: true })).toHaveCount(0);

  await page.getByRole("tab", { name: "History" }).click();
  await page.getByRole("button", { name: "Older entries" }).click();
  await expect(page.getByText("Log entry 0", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Older entries" })).toBeDisabled();
  await page.getByRole("button", { name: "Newer entries" }).click();
  await expect(page.getByRole("button", { name: "Newer entries" })).toBeDisabled();
  await expect(page.locator("#view-History").getByText(`Log entry ${STORY_PAGE_SIZE}`, { exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search story history" }).fill("log entry 0");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: /Log entry 0.*Open in story/ }).click();
  const history = page.locator("#view-History");
  await expect(history.locator("[data-history-match]")).toContainText("Log entry 0");
  await expect(history.getByText("Log entry 1", { exact: true })).toBeVisible();
  await history.getByRole("button", { name: "Back to results" }).click();
  await expect(history.getByRole("button", { name: /Log entry 0.*Open in story/ })).toBeVisible();
});

test("Clem and the iron hook are highlighted in the bakery opening before any journal entry", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", { data: {
    preparedAdventure: "ready-missing-christmas-star", oneOffHours: 1,
    levelRange: { min: 3, max: 3 }, storyLanguage: "children",
  } }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Scout", ancestry: "Human", className: "fighter" },
  }));
  await openTable(page, player);
  await expect(page.getByRole("tab", { name: "Settings" })).toBeVisible();
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  const feed = page.locator("#player-transcript");
  const check = async () => {
    await expect(feed.locator(".story-mention-npc").first()).toHaveText("Clem");
    await expect(feed.locator(".story-mention-object").filter({ hasText: /^iron hook$/i }).first()).toBeVisible();
  };
  await check();
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  expect(state.play.progress.storyNames ?? []).toEqual([]);
  const names = state.messages.flatMap(m => m.storyNames ?? []);
  expect(names).toContainEqual({ name: "Clem", kind: "npc" });
  expect(names.map(n => n.name)).not.toContain("Dotti");
  await page.reload();
  await check();
  await feed.locator(".story-mention-npc").first().click();
  await expect(page.getByRole("dialog", { name: "Clem" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.locator(".story-history-context .story-mention-npc").first()).toHaveText("Clem");
});

test("story emphasis survives a restore and appears in Story, History, and Stream mode", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie", length: "short" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Player" },
  }));
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` },
    data: { name: "Ada Vale", className: "fighter", ancestry: "Human" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  const backup = await json<{ play: CampaignPlay }>(await request.get("/api/table/export", { headers }));
  const plan = backup.play.plan!;
  const npc = plan.npcs[0];
  const reward = plan.preparation!.rewards[0];
  npc.areaId = reward.areaId = plan.openingAreaId;
  reward.title = "Silver Key";
  backup.play.progress = {
    ...campaignProgress(backup.play),
    exploration: [
      { kind: "npc", index: 0, areaId: npc.areaId, text: `You meet ${npc.name}.` },
      { kind: "reward", index: 0, areaId: reward.areaId, text: "You recover the Silver Key." },
    ],
  };
  const sentence = `Ada Vale and Ada pass through Adam's gate, where ${npc.name} holds the Silver Key beside a Goblin.`;
  const unjournaled = plan.npcs[1].name;
  const guess = `Is ${unjournaled} near the gate?`;
  const introduction = `${unjournaled} arrives at the gate.`;
  const restored = await json<SessionResponse>(await request.post("/api/campaigns/import", {
    data: { ...backup, messages: [{
      id: "guess", campaignId: host.state.campaign.id, role: "user",
      authorId: player.state.me.id, authorName: "Ada Vale", content: guess,
      toolEvents: [], createdAt: new Date().toISOString(),
    }, {
      id: "arrival", campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: introduction, narration: [introduction],
      toolEvents: [], createdAt: new Date().toISOString(),
    }, {
      id: "private-fight", campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: "A private fight.", privateTo: [player.state.me.id],
      combatTurn: { id: "private-encounter", actor: "Ada Vale", round: 1, enemyNames: ["Secret foe"] },
      toolEvents: [], createdAt: new Date().toISOString(),
    }, {
      id: "highlighted-passage", campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: sentence, narration: [sentence],
      combatTurn: { id: "old-encounter", actor: "Ada Vale", round: 1, enemyNames: ["Goblin"] },
      toolEvents: [], createdAt: new Date().toISOString(),
    }] },
  }));
  expect(restored.state.combat).toBeNull();
  await openTable(page, restored);
  await expect(page.locator(".message-user").filter({ hasText: guess })).toBeVisible();
  await expect(page.locator(".message-user .story-mention-npc")).toHaveCount(0);
  await expect(page.locator(".message-dm").filter({ hasText: introduction }).locator(".story-mention-npc")).toHaveText(unjournaled);
  const labeled=sentence.replace("Ada Vale and Ada","Ada Vale (Player) and Ada (Player)");
  expect(restored.state.messages.at(-1)?.narration).toEqual([sentence]);
  const passage = page.locator(".message-dm .rich-text:visible").filter({ hasText: "Adam's gate" });
  async function expectHighlights() {
    await expect(passage).toHaveText(labeled);
    await expect(passage.locator(".story-mention-hero")).toHaveText(["Ada Vale", "Ada"]);
    await expect(passage.locator(".story-mention-npc")).toHaveText(npc.name);
    await expect(passage.locator(".story-mention-npc")).toHaveCSS("font-style", "italic");
    await expect(passage.locator(".story-mention-npc")).toHaveCSS("text-decoration-style", "dotted");
    await expect(passage.locator(".story-mention-object")).toHaveText("Silver Key");
    await expect(passage.locator(".story-mention-object")).toHaveCSS("font-weight", "600");
    await expect(passage.locator(".story-mention-object")).toHaveCSS("transform", /^matrix\(/, { pseudo: "before" });
    await expect(passage.locator(".story-mention-enemy")).toHaveText("Goblin");
  }
  await expectHighlights();
  const storySize = await passage.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  await passage.locator(".story-mention-object").click();
  await expect(page.getByRole("dialog", { name: "Silver Key" })).toContainText("You recover the Silver Key.");
  await page.keyboard.press("Escape");
  await passage.locator(".story-mention-hero").first().click();
  const profile = page.getByRole("dialog", { name: "Ada Vale" });
  await expect(profile).toContainText("fighter");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Reading view" })).toContainText(labeled);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Journal" }).click();
  const chapters = page.getByRole("navigation", { name: "Journal chapters" });
  await chapters.getByText(/^People ·/).click();
  await expect(chapters).toContainText(`You meet ${npc.name}.`);
  await chapters.getByText(/^Bestiary ·/).click();
  await expect(chapters.getByText("Goblin", { exact: true })).toBeVisible();
  await expect(chapters).not.toContainText("Secret foe");
  expect(await json(await request.get("/api/table/story/bestiary", {
    headers: { authorization: `Bearer ${restored.token}` },
  }))).toEqual(["Goblin"]);
  await page.getByRole("tab", { name: "History" }).click();
  await expectHighlights();
  await page.getByRole("button", { name: "Stream mode", exact: true }).click();
  await expectHighlights();
  await page.getByRole("button", { name: "TV mode" }).click();
  await expect(page.locator(".table-page-stream")).toHaveAttribute("data-tv", "true");
  expect(await passage.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(storySize);
  await passage.locator(".story-mention-hero").first().click();
  await expect(profile).toContainText("Adventurer");
  await expect(profile).not.toContainText("fighter");
});

test("story accordions explain saved checks and notes in table language", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain trail", tone: "eerie" },
  }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` },
    data: { status: "active" },
  }));
  const backup = await json<Record<string, unknown>>(await request.get("/api/table/export", {
    headers: { authorization: `Bearer ${host.token}` },
  }));
  const reason = "Trace the freshest marks through falling snow";
  const fact = "The tracks lead toward the abandoned watchtower.";
  const characterId = "347cd141-d2c5-435d-aa05-57e68e36dfa4";
  const restored = await json<SessionResponse>(await request.post("/api/campaigns/import", {
    data: { ...backup, messages: [{
      id: "trail-check", campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: "Gudrun points toward the watchtower.",
      createdAt: new Date().toISOString(),
      toolEvents: [
        {
          name: "ability_check",
          input: { characterId, skill: "survival", reason, dc: 12 },
          result: {
            ok: true,
            summary: `Gudrun Wyrdhammer — Survival check for "${reason}": d20 9+1 = 10 vs DC 10 — SUCCESS`,
            check: { natural: 9, discarded: null, modifier: 1, total: 10, dc: 10, success: true },
            proficient: false,
          },
        },
        { name: "remember", input: { fact }, result: { ok: true, summary: `Remembered: ${fact}` } },
      ],
    }] },
  }));
  await openTable(page, restored);
  await page.getByRole("tab", { name: "History" }).click();
  const history = page.locator("#view-History");
  const check = history.locator(".tool-chip").filter({ hasText: "Ability check" });
  const checkHeading = check.locator("summary");
  await expect(checkHeading).toContainText("Survival check · d20+1");
  await checkHeading.focus();
  await checkHeading.press("Enter");
  await expect(check.getByText(reason, { exact: true })).toBeVisible();
  await expect(check.getByText("Success against DC 10", { exact: true })).toBeVisible();
  await expect(check.getByText("Not proficient", { exact: true })).toBeVisible();

  const note = history.locator(".tool-chip").filter({ hasText: "Noted" });
  await note.locator("summary").click();
  await expect(note.locator(".tool-detail")).toHaveText(fact);
  await expect(history.locator(".tool-chip pre")).toHaveCount(0);
  await expect(check).not.toContainText(characterId);
});

async function relayTableEvents(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("lorekeeper.readAloud", "off");
    window.EventSource = class extends EventSource {
      private relay = (event: Event) => {
        this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify((event as CustomEvent).detail) }));
      };

      constructor(url: string | URL, options?: EventSourceInit) {
        super(url, options);
        window.addEventListener("test-table-event", this.relay);
      }

      close() {
        window.removeEventListener("test-table-event", this.relay);
        super.close();
      }
    };
  });
  return (detail: object) => page.evaluate((data) => {
    window.dispatchEvent(new CustomEvent("test-table-event", { detail: data }));
  }, detail);
}

test("a reconnect snapshot releases the player transcript from missed narration", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain pass", tone: "eerie" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { name: "Scout", code: host.state.campaign.joinCode },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", { headers,
    data: { name: "Scout", ancestry: "Human", className: "fighter" } }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  const send = await relayTableEvents(page);
  await openTable(page, player);
  const feed = page.locator("#player-transcript .story-feed");
  await expect(feed).toBeVisible();
  state.play.session.dmOnlyNarration = true;
  const passage = (id: string, content: string) => ({
    id, content, role: "assistant" as const, narration: [content], toolEvents: [], createdAt: new Date().toISOString(),
  });
  const first = passage("pass", "The pass is silent.");
  await send({ type: "snapshot", state: { ...state, messages: [first], turn: { ...state.turn, narrationMessageId: first.id } } });
  const pausedAt = (offsetMs: number) => send({ type: "narration-clip",
    clip: { messageId: first.id, part: 0, durationMs: 2120, rate: 0, offsetMs } });
  await pausedAt(0);
  const letters = feed.locator(".narration-letter");
  await expect(letters).toHaveCount(3);
  await expect(letters.nth(1)).toHaveCSS("opacity", "0");
  await pausedAt(110);
  await expect(letters.nth(1)).not.toHaveAttribute("data-unwritten");
  await expect(letters.nth(2)).toHaveAttribute("data-unwritten", "true");
  await send({ type: "narration-clip", clip: { messageId: first.id, part: 0, durationMs: 1000 }, elapsedMs: 1000 });
  await expect(feed.locator(".spoken-now")).toBeVisible();
  await send({ type: "snapshot", state: { ...state, messages: [first, passage("snow", "Snow begins to fall.")] } });
  await expect(feed).toContainText("Snow begins to fall.");
  await send({ type: "narration-draft", messageId: "wind", part: 0, text: "A cold wind rises." });
  await expect(feed.locator('[data-message-id="snow"]')).toHaveCount(0);
  await send({ type: "snapshot", state: { ...state, messages: [passage("wind", "A cold wind rises.")] } });
  await expect(feed.locator('[data-message-id="wind"]')).toContainText("A cold wind rises.");
  state.play.progress.storyNames = [{ kind: "npc", name: "Rin" }, { kind: "object", name: "Moon Stone" }];
  const discovery = passage("stone", "Rin holds the Moon Stone. Rina watches.");
  await send({ type: "snapshot", state: { ...state, messages: [discovery] } });
  await expect(feed.locator(".story-mention-npc")).toHaveText("Rin");
  await expect(feed.locator(".story-mention-object")).toHaveText("Moon Stone");
  await feed.locator(".story-mention-npc").click();
  await expect(page.getByRole("dialog", { name: "Rin" })).toBeVisible();
});

test("the current scene illustration stays centered as the narration grows", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  const send = await relayTableEvents(page);
  await page.route("**/api/table/scene-images/test-scene", (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="768" height="512"><rect width="100%" height="100%" fill="steelblue"/></svg>',
  }));
  await openTable(page, host);
  await expect(page.getByText("Opening scene", { exact: true })).toBeVisible();
  await send({ type: "text", value: "A lantern glows." });
  await send({ type: "scene-image", messageId: "test-scene", draft: true });

  const feed = page.locator(".story-feed");
  const art = page.getByRole("img", { name: "AI-generated illustration of this scene." });
  await expect(art).toBeVisible();
  const initial = (await art.boundingBox())!;
  const reader = (await feed.boundingBox())!;
  expect(initial.x).toBeGreaterThanOrEqual(reader.x + reader.width);
  expect(Math.abs((initial.y + initial.height / 2) - (reader.y + reader.height / 2))).toBeLessThan(2);
  const grow = async (ending: string) => {
    await send({ type: "text", value: `${"\n\nFog gathers around the boats.".repeat(60)}\n\n${ending}` });
    await expect(feed.getByText(ending, { exact: true })).toBeVisible();
  };
  await grow("The bell rings.");
  expect((await art.boundingBox())?.y).toBeCloseTo(initial.y, 0);
  expect(await feed.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 390, height: 780 });
  const narrow = (await art.boundingBox())!;
  const narrowReader = (await feed.boundingBox())!;
  expect(narrow.y + narrow.height).toBeLessThanOrEqual(narrowReader.y);
  await grow("The fog lifts.");
  expect((await art.boundingBox())?.y).toBeCloseTo(narrow.y, 0);
});

test.describe("phone layout", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } });

  test("players can join and navigate between their story, sheet, and encounter", async ({ page, request }) => {
    const host = await json<SessionResponse>(await request.post("/api/campaigns", {
      data: { setting: "A barricaded road", tone: "heroic" },
    }));
    const fitsPhone = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
    await expect(page.getByLabel("Table code")).toHaveValue(host.state.campaign.joinCode);
    await fitsPhone();
    await expect(page.getByLabel("Your name")).toHaveCSS("font-size", "16px");
    await page.getByLabel("Your name").fill("Guard");
    const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
    await page.getByRole("button", { name: "Join the table" }).tap();
    const response = await joined;
    expect(response.ok()).toBe(true);
    const player = await response.json() as SessionResponse;
    await page.getByRole("button", { name: "Set up character" }).tap();
    const character = page.getByRole("tab", { name: "Character" });
    await expect(character).toHaveAttribute("aria-selected", "true");
    const name = "Thornwarden".repeat(3);
    await json(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${player.token}` },
      data: { name, className: "fighter", ancestry: "Human" },
    }));
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await fitsPhone();

    const headers = { authorization: `Bearer ${host.token}` };
    await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
    await json(await request.post("/api/table/combat/start", {
      headers, data: { layout: "barricaded-approach", monsters: [{ kind: "zombie", count: 1 }],
        surprise: { heroIds: [], monsterIndices: [0] } },
    }));
    const reviewTurn = page.getByRole("button", { name: "Review your turn" });
    await expect(reviewTurn).toHaveCSS("min-height", "44px");
    await expect(page.getByRole("tablist")).toHaveCSS("position", "fixed");
    await page.getByRole("heading", { name: "Ability scores" }).scrollIntoViewIfNeeded();
    await expect(reviewTurn).toBeInViewport();
    await fitsPhone();
    await reviewTurn.tap();
    await expect(page.getByRole("heading", { name: "Combat actions" })).toBeFocused();
    const jump = page.getByRole("button", { name: "Jump to encounter" });
    await expect(jump).toHaveCSS("min-height", "44px");
    await jump.tap();
    const encounter = page.getByRole("complementary", { name: "Encounter" });
    await expect(encounter).toBeFocused();
    await expect(encounter.getByRole("heading", { name: "Encounter positions" })).toBeInViewport();
    const map = encounter.getByRole("group", { name: "Encounter map" });
    const cover = map.getByRole("button", { name: /Barricade.*Half cover/ });
    await expect(map.getByRole("img", { name: "Party approach to Barricade: 10 feet" })).toBeVisible();
    await cover.tap();
    await expect(cover).toHaveAttribute("aria-pressed", "true");
    await encounter.getByRole("button", { name: "List view" }).tap();
    await expect(encounter.getByRole("list", { name: "Zones" })).toContainText("Half cover");
    await encounter.getByRole("button", { name: "Map view" }).tap();
    await expect(cover).toHaveAttribute("aria-pressed", "true");
    await fitsPhone();
    await encounter.getByRole("button", { name: "Back to story" }).tap();
    await expect(jump).toBeFocused();
    await expect(jump).toBeInViewport();
    const actions = page.getByRole("form", { name: "Combat actions" });
    await actions.getByRole("combobox", { name: "Action category" }).selectOption("Defense & movement");
    const destination = actions.getByLabel("Move along a path");
    await expect(actions).toContainText("Moving is optional");
    const footerMap = actions.getByRole("button", { name: "View encounter" });
    await expect(footerMap).toBeInViewport();
    await footerMap.tap();
    await expect(encounter.getByRole("list", { name: "Upcoming turns" })).toContainText("Your turn");
    await cover.tap();
    const move = actions.getByRole("button", { name: "Move", exact: true });
    await expect(move).toBeFocused();
    await expect(move).toBeInViewport();
    await expect(destination).not.toHaveValue("");
    await expect(actions).toContainText(/costs \d+ ft\. You’ll have \d+ ft left/);
    await expect(cover).not.toContainText("You are here");
    await page.route("**/api/table/combat/actions", (route) => route.fulfill({
      status: 409, json: { error: "The path is temporarily blocked." },
    }), { times: 1 });
    await move.tap();
    const actionError = actions.getByRole("alert");
    await expect(actionError).toHaveText("The path is temporarily blocked.");
    await expect(actionError).toBeInViewport();
    await expect(destination).not.toHaveValue("");
    await move.tap();
    await expect(cover).toContainText("You are here");
    await expect(actionError).toHaveCount(0);
    await fitsPhone();
  });
});

async function json<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

async function openTable(page: Page, { token, state: { campaign, me } }: SessionResponse) {
  await page.addInitScript(({ token, campaign, me }) => {
    if (localStorage.getItem("lorekeeper.sessions.v1")) return;
    localStorage.setItem("lorekeeper.sessions.v1", JSON.stringify([{
      token, campaignId: campaign.id, campaignName: campaign.name, joinCode: campaign.joinCode,
      role: me.role, playerName: me.name, playerId: me.id, updatedAt: campaign.updatedAt,
    }]));
    sessionStorage.setItem("lorekeeper.current.v1", token);
  }, { token, campaign, me });
  await page.goto("/#/table");
}

test("companions choose follow or stay once the destination is known",async({page,request,browser,baseURL})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{
    preparedAdventure:CHRISTMAS_ADVENTURES[0].id,oneOffHours:1,levelRange:{min:3,max:3},
    storyLanguage:"children",decisionLeaderLimit:"individual"}}));
  const headers={authorization:`Bearer ${host.token}`};
  const players:SessionResponse[]=[];
  for(const name of ["Ada","Ben"]){
    const player=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    players.push(player);
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
      data:{name,ancestry:"Human",className:"fighter"}}));
  }
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  const state=await json<TableState>(await request.get("/api/table",{headers}));
  const to=state.plan!.areas[1];
  await json(await request.post("/api/table/decisions",{headers,data:{playerId:null,question:"Which way?",
    suggestions:[`Travel to ${to.name}`,"Listen"]}}));
  await page.setViewportSize({width:390,height:844});
  await openTable(page,players[1]);
  const follow=page.getByRole("button",{name:"Follow",exact:true});
  await expect(follow).toHaveCount(0);
  const turn=await json<TableState>(await request.get("/api/table",{headers}));
  await json(await request.post(`/api/table/decisions/${turn.play.session.decision!.id}/answer`,{
    headers:{authorization:`Bearer ${players[0].token}`},data:{kind:"suggestion",index:0}}));
  await expect(page.locator("#follow-question")).toContainText(to.name);
  await expect(page.getByRole("button",{name:"Stay here",exact:true})).toBeVisible();
  await follow.click();
  await expect(follow).toHaveCount(0);
  expect((await json<TableState>(await request.get("/api/table",{headers}))).play.progress.currentAreaId).toBe(to.id);
  await json(await request.post("/api/table/decisions",{headers,data:{playerId:null,question:"Fight?",
    suggestions:["Confront the opposition","Step back"]}}));
  const invitation=(await json<TableState>(await request.get("/api/table",{headers}))).play.session.decision!;
  await json(await request.post(`/api/table/decisions/${invitation.id}/answer`,{
    headers:{authorization:`Bearer ${players[1].token}`},data:{kind:"suggestion",index:0}}));
  const companion=await browser.newPage({baseURL,viewport:{width:390,height:844}});
  await openTable(companion,players[0]);
  await expect(companion.locator("#follow-question")).toContainText("Join Ben in the fight?");
  await expect(companion.getByRole("button",{name:"Join the fight",exact:true})).toBeEnabled();
  await companion.getByRole("button",{name:"Run away",exact:true}).click();
  await expect(companion.locator("#follow-question")).toHaveCount(0);
  await companion.close();
});

test("the next player can prepare and cancel an action during shared narration",async({page,request})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{
    setting:"A harbour",tone:"mysterious",decisionLeaderLimit:"individual"}}));
  const headers={authorization:`Bearer ${host.token}`};
  const players:SessionResponse[]=[];
  for(const name of ["Ada","Ben"]){
    const player=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    players.push(player);
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
      data:{name,ancestry:"Human",className:"fighter"}}));
  }
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  await json(await request.patch("/api/table/narration-settings",{headers,data:{dmOnlyNarration:true}}));
  await json(await request.post("/api/table/decisions",{headers,data:{playerId:null,question:"What next?",
    suggestions:["Wave","Listen","Travel to East Dock"],
    suggestionChecks:[null,{skill:"perception",dc:12,reason:"Distinguish the distant bells"},null]}}));
  await page.setViewportSize({width:390,height:844});
  await openTable(page,players[1]);
  await expect(page.getByRole("button",{name:/Follow Ada/})).toHaveCount(0);
  const state=await json<TableState>(await request.get("/api/table",{headers}));
  const controller=new AbortController();
  try {
    await fetch(`http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}/api/table/events?token=${host.token}&narrator=1`,{signal:controller.signal});
    await json(await request.post(`/api/table/decisions/${state.play.session.decision!.id}/answer`,{
      headers:{authorization:`Bearer ${players[0].token}`},data:{kind:"suggestion",index:0}}));
    await expect(page.getByRole("heading",{name:"Prepare your turn"})).toBeVisible();
    const notice=page.getByText("More options may appear when narration ends.");
    await expect(notice).toBeVisible();
    const spinner=()=>notice.evaluate(el=>getComputedStyle(el,"::before").animationName);
    expect(await spinner()).toBe("preparation-spin");
    await page.emulateMedia({reducedMotion:"reduce"});
    expect(await spinner()).toBe("none");
    await page.getByRole("button",{name:/Listen.*Perception check required/}).click();
    await expect(page.getByText("Queued: Listen")).toBeVisible();
    await expect(notice).toBeVisible();
    await page.getByRole("button",{name:"Cancel queued action"}).click();
    await expect(page.getByText("Queued: Listen")).toHaveCount(0);
    // Preparation can start while the narrator is still drafting the result.
    const currentTurn=async()=> (await json<TableState>(await request.get("/api/table",{headers}))).turn;
    await expect.poll(async()=> (await currentTurn()).narrationMessageId).toBeTruthy();
    expect((await request.post("/api/table/narration/finished",{
      headers,data:{messageId:(await currentTurn()).narrationMessageId},
    })).status()).toBe(204);
    await expect(notice).toHaveCount(0);
  } finally {controller.abort();}
});

test("story timing from submitting an answer through the next playable decision", async ({ page, request }, testInfo) => {
  const audio = process.env.STORY_AUDIO_TEST === "1";
  const live = process.env.STORY_LIVE_TEST === "1";
  const sync = audio && process.env.STORY_SYNC_TEST !== "0";
  if (audio && !sync) await page.addInitScript(() => localStorage.setItem("lorekeeper.syncReading", "off"));
  if (!audio) await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  if (audio || live) test.setTimeout(180_000);
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    headers: { origin: `http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}` },
    data: { setting: "A riverside village", tone: "hopeful" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  await openTable(page, player);
  const prompt = page.getByRole("region", { name: "What do you do first?" });
  await prompt.getByRole("button", { name: "Choose my own action" }).click();
  await prompt.getByRole("textbox").fill(live ? "I ask Mara about the crossing" : "I greet the innkeeper");
  const submit = prompt.getByRole("button", { name: "Submit answer" });
  await submit.evaluate(button => button.addEventListener("click", () => {
    const start = performance.now();
    const existing = new Set([...document.querySelectorAll(".message-dm")].map(el => el.getAttribute("data-message-id")));
    const measureFrame = () => {
      const visible = [...document.querySelectorAll<HTMLElement>(".message-dm .rich-text")].some(el => {
        const id = el.closest(".message-dm")!.getAttribute("data-message-id");
        return (!id || !existing.has(id)) && el.getClientRects().length && el.innerText.trim();
      });
      if (visible) performance.measure("story:first-render", { start });
      else requestAnimationFrame(measureFrame);
    };
    requestAnimationFrame(measureFrame);
  }, { once: true, capture: true }));
  const timings = () => page.evaluate(() => Object.fromEntries(performance.getEntriesByType("measure")
    .filter(entry => entry.name.startsWith("story:")).map(entry => [entry.name, Math.round(entry.duration)])));
  const start = Date.now();
  try {
    await submit.click();
    await expect.poll(timings, { timeout: live ? 120_000 : 10_000 }).toHaveProperty("story:decision");
    if (live) {
      const table = await json<TableState>(await request.get("/api/table", { headers }));
      const delivered = table.messages.filter(m => m.role === "assistant").at(-1)?.content ?? "";
      expect(delivered).toMatch(/Mara|crossing|old road/i);
      expect(delivered).not.toMatch(/scene pauses|Mock DM|interrupted/i);
      expect(table.play.session.decision?.question).not.toBe("What do you do first?");
    }
    await expect.poll(timings, { timeout: audio ? 100_000 : 5000 }).toHaveProperty("story:first-render");
    if (audio) {
      await expect.poll(timings, { timeout: 100_000 }).toHaveProperty("story:first-audio");
      expect(await timings()).toHaveProperty("story:audio-ready");
    }
    const measured = await timings();
    if (audio && sync) {
      expect(measured["story:first-render"]).toBeGreaterThanOrEqual(measured["story:first-audio"] - 50);
    }
    if (audio && !sync) expect(measured["story:first-render"]).toBeLessThanOrEqual(measured["story:first-audio"] + 50);
    console.log(`Story browser timings (${live ? "live" : "mock"}, ms)`, measured);
    expect(measured["story:submission"]).toBeGreaterThanOrEqual(0);
    expect(measured["story:turn"]).toBeGreaterThanOrEqual(measured["story:first-text"]);
    expect(measured["story:decision"]).toBeGreaterThanOrEqual(measured["story:turn"]);
  } finally {
    const elapsedMs = Date.now() - start;
    const observed = await timings().catch(() => ({} as Record<string, number>));
    const expected = ["story:first-render", "story:decision", ...(audio ? ["story:first-audio", "story:audio-ready"] : [])];
    await testInfo.attach("story-timing.json", {
      contentType: "application/json",
      body: JSON.stringify({ live, audio, sync, elapsedMs, observed, missing: expected.filter(key => observed[key] === undefined) }),
    });
  }
});

test("DM and stream show outstanding heroes; group choices appear after leaders answer",async({page,request,browser})=>{
  await page.addInitScript(()=>localStorage.setItem("lorekeeper.readAloud","off"));
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"A riverside town",tone:"heroic"}}));
  const players:SessionResponse[]=[];
  for(const name of ["Ada","Ben","Cal","Dee"]) {
    const player=await json<SessionResponse>(await request.post("/api/join",{data:{code:host.state.campaign.joinCode,name}}));
    players.push(player);
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
      data:{name:`${name} Reed`,className:"fighter",ancestry:"Human"}}));
  }
  const headers={authorization:`Bearer ${host.token}`};
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  await openTable(page,host);
  const banner=page.locator(".turn-banner .turn-text");
  await expect(banner).toContainText("Waiting for: Ada Reed, Ben Reed, and Cal Reed");
  const state=await json<TableState>(await request.get("/api/table",{headers}));
  const id=state.play.session.decision!.id;
  await page.getByRole("button",{name:"Stream mode",exact:true}).click();
  const remaining=page.locator(".table-page-stream .turn-kicker");
  await expect(remaining).toHaveText("3 left to decide");
  await page.getByRole("button",{name:"TV mode"}).click();
  await expect(remaining).toBeVisible();
  await expect(banner).toHaveText("Waiting for: Ada Reed, Ben Reed, and Cal Reed");
  const actors = banner.locator(".turn-actor");
  await expect(actors).toHaveText("Ada Reed, Ben Reed, and Cal Reed");
  await expect(actors).toBeInViewport();
  const viewer=await browser.newPage({baseURL:new URL(page.url()).origin});
  await viewer.addInitScript(()=>localStorage.setItem("lorekeeper.readAloud","off"));
  await openTable(viewer,players[3]);
  const groups=viewer.getByRole("heading",{name:"Choose your group"});
  await expect(groups).toHaveCount(0);
  for(const [i,content] of ["Travel to Harbor","I go to the harbor.","Read the sign"].entries()){
    await json(await request.post(`/api/table/decisions/${id}/answer`,{
      headers:{authorization:`Bearer ${players[i].token}`},data:{kind:"custom",content}}));
    if(i===1) {
      await expect(remaining).toHaveText("1 left to decide");
      await expect(banner).toHaveText("Waiting for: Cal Reed");
      await expect(actors).toHaveText("Cal Reed");
      await expect(groups).toHaveCount(0);
    }
  }
  await expect(banner).toHaveText("Choosing a group: Dee Reed");
  await expect(actors).toHaveText("Dee Reed");
  await expect(page.locator(".decision-groups")).toContainText("Ada Reed and Ben Reed");
  await expect(groups).toBeVisible();
  await expect(viewer.getByRole("button",{name:"Go to Harbor"})).toHaveCount(1);
  await expect(viewer.getByRole("button",{name:"Go to Harbor"}).locator(".departure-icon")).toBeVisible();
  await expect(viewer.getByRole("button",{name:"Stay here"}).locator(".departure-icon")).toHaveCount(0);
  await viewer.getByRole("button",{name:"Stay here",exact:true}).click();
  await expect(groups).toHaveCount(0);
  await viewer.close();
});

test("player-name labels persist across DM controls, story, initiative, and stream mode", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A quiet crossroads", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const playerHeaders = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", {
    headers: playerHeaders,
    data: { name: "Thorin", className: "fighter", ancestry: "Human" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await openTable(page, host);
  const names = page.getByLabel("Show player names beside character names");
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(names).toHaveValue("transcript");
  await names.selectOption("on");
  await page.getByRole("tab", { name: "Host" }).click();
  await page.getByText("Ask for a decision", { exact: true }).click();
  await expect(page.getByLabel("Who should answer?").getByRole("option", { name: "Thorin (Ada)", exact: true })).toBeAttached();

  await json(await request.post("/api/table/combat/start", {
    headers,
    data: { layout: "close-quarters", monsters: [{ kind: "goblin", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  await expect.poll(async () => {
    const { turn } = await json<TableState>(await request.get("/api/table", { headers }));
    return turn.mode === "combat" && turn.activePlayerId === player.state.me.id;
  }).toBe(true);
  const content = "I knock on my shield to distract the goblin.";
  await json(await request.post("/api/table/actions", { headers: playerHeaders, data: { content } }));
  await page.reload();
  const upcoming = page.getByRole("list", { name: "Upcoming turns" });
  const playerMessage = page.locator(".message-user").filter({ hasText: content });
  await expect(playerMessage.locator(".message-author")).toHaveText("Thorin (Ada)");
  await expect(upcoming.getByText("Thorin (Ada)", { exact: true })).toBeVisible();
  await expect(upcoming.getByText("Goblin", { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Encounter map" }).getByText("Thorin (Ada)", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Character", exact: true }).click();
  await expect(page.locator(".party-list").getByText("Thorin (Ada)", { exact: true })).toBeVisible();
  await expect(page.locator(".turn-actor")).toHaveText("Thorin (Ada)’s turn");
  await page.getByRole("button", { name: "Stream mode", exact: true }).click();
  const sharedTurnOrder = page.getByRole("list", { name: "Turn order" });
  await expect(page.locator(".table-page-stream .turn-text")).toHaveText("Thorin (Ada)’s turn");
  const actor = page.locator(".turn-actor");
  const size = () => actor.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const streamSize = await size();
  await page.getByRole("button", { name: "TV mode" }).click();
  await expect.poll(size).toBeGreaterThan(streamSize);
  await expect(actor).toBeInViewport();
  await expect(sharedTurnOrder.getByText("Thorin (Ada)", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Exit stream mode" }).click();
  await page.getByRole("tab", { name: "Settings" }).click();
  await names.selectOption("off");
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await expect(upcoming.getByText("Thorin", { exact: true })).toBeVisible();
  await expect(playerMessage.locator(".message-author")).toHaveText("Ada");
});

test("the host can add and remove a hero's damage vulnerability during combat", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A quiet crossroads", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const playerHeaders = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", {
    headers: playerHeaders,
    data: { name: "Thorin", className: "fighter", ancestry: "Human" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers,
    data: { monsters: [{ kind: "goblin", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  await openTable(page, host);
  const panel = page.locator("details").filter({ hasText: "Manage hero damage vulnerabilities" });
  await panel.getByText("Manage hero damage vulnerabilities").click();
  await panel.getByRole("combobox", { name: "Hero", exact: true }).selectOption({ label: "Thorin" });
  await panel.getByRole("combobox", { name: "Damage type" }).selectOption("fire");
  await panel.getByLabel("Source").fill("Cursed armor");
  await panel.getByRole("button", { name: "Add vulnerability" }).click();
  const turnOrder = page.getByRole("list", { name: "Turn order" });
  await expect(turnOrder).toContainText("Vulnerable to fire");

  const { combat } = await json<TableState>(await request.get("/api/table", { headers: playerHeaders }));
  expect(combat?.combatants.find(({ name }) => name === "Thorin")?.vulnerabilities)
    .toEqual([{ type: "fire", source: "Cursed armor" }]);
  const forbidden = await request.post("/api/table/combat/vulnerabilities", {
    headers: playerHeaders,
    data: {
      turnId: combat?.turn?.id, targetId: combat?.combatants.find(({ name }) => name === "Thorin")?.id,
      type: "fire", source: "Cursed armor", operation: "remove",
    },
  });
  expect(forbidden.status()).toBe(401);

  await panel.getByRole("button", { name: "Remove vulnerability from Thorin: fire (Cursed armor)" }).click();
  await expect(turnOrder).not.toContainText("Vulnerable to fire");
});

test("an unanswered party decision keeps a private receipt visible only to its author after reconnecting", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A quiet crossroads", tone: "heroic" },
  }));
  const code = host.state.campaign.joinCode;
  const scout = await json<SessionResponse>(await request.post("/api/join", { data: { code, name: "Scout" } }));
  const guard = await json<SessionResponse>(await request.post("/api/join", { data: { code, name: "Guard" } }));
  for (const player of [scout, guard]) {
    await json(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${player.token}` },
      data: { name: player.state.me.name, className: "fighter", ancestry: "Human" },
    }));
  }
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await openTable(page, scout);
  const opening = page.getByRole("region", { name: "What do you do first?" });
  await expect(opening.getByRole("button", { name: "Send action privately to the DM" })).toHaveCount(0);
  await opening.getByRole("button", { name: "Choose my own action" }).click();
  const answer = "I tuck the sealed note into my boot.";
  await opening.getByRole("textbox").fill(answer);
  await opening.getByRole("button", { name: "Submit answer" }).click();
  const receipt = page.getByRole("status", { name: "Your submitted decision" });
  await expect(receipt).toContainText(answer);
  await page.reload();
  await expect(receipt).toContainText(answer);
  await expect(receipt).not.toContainText("Private to you and the DM.");
  await page.getByRole("tab", { name: "Journal", exact: true }).click();
  await expect(page.getByRole("button", { name: "Answer the decision" })).toHaveCount(0);
  await page.getByRole("button", { name: "View your submitted answer" }).click();
  await expect(receipt).toBeFocused();
  const other = await json<TableState>(await request.get("/api/table", { headers: { authorization: `Bearer ${guard.token}` } }));
  expect(other.play.session.decision?.ownAnswer).toBeUndefined();
  expect(JSON.stringify(other)).not.toContain(answer);
});

test("the host previews the opening and party positions, then players can open supplies from the aftermath", async ({ page, browser, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A blocked road", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` }, data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await openTable(page, host);
  await page.getByRole("tab", { name: "Settings" }).click();
  const playerInitiative = page.getByRole("checkbox", { name: "Players roll initiative" });
  await playerInitiative.click();
  await expect(playerInitiative).toBeChecked();
  await page.getByRole("tab", { name: "Host" }).click();
  await page.getByText("Add creatures", { exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search creatures" });
  await search.fill("zombie");
  await page.getByRole("button", { name: "Add Zombie", exact: true }).click();
  await expect(page.getByRole("button", { name: "Preview the player view", exact: true })).toBeInViewport();
  await search.fill("dragon");
  const roster = page.getByRole("region", { name: "Selected roster" });
  await expect(roster.getByRole("spinbutton", { name: "Zombie count" })).toHaveValue("1");
  await roster.getByPlaceholder("Zombie").fill("Roadside dead");
  await page.getByText("Add creatures", { exact: true }).click();
  await page.getByLabel("Balance enemy counts for this scene").uncheck();
  await page.getByLabel("Encounter layout").selectOption("barricaded-approach");
  await page.getByLabel("Opening narration (optional)").fill("A warning whistle cuts through the trees");
  await page.getByText("Preview the player view", { exact: true }).click();
  const preview = page.locator(".encounter-setup-preview");
  await expect(preview.getByRole("region", { name: "Public opening narration" })).toContainText("A warning whistle cuts through the trees.");
  await expect(preview.getByRole("group", { name: "Encounter map" })).toContainText("Barricade");
  await expect(preview).toContainText("The party starts at Party approach");
  await expect(preview).not.toContainText(/\b(?:HP|AC)\b/);
  await expect((await json<TableState>(await request.get("/api/table", { headers }))).combat).toBeNull();
  const playerPage = await browser.newPage();
  try {
    await playerPage.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
    await openTable(playerPage, player);
    await page.getByText("Ambush and surprise (optional)", { exact: true }).click();
    await page.getByLabel("Roadside dead", { exact: true }).check();
    await page.getByRole("button", { name: "Start combat (1)", exact: true }).click();
    const initiative = playerPage.getByRole("region", { name: "Roll initiative" });
    await expect(initiative.getByRole("status")).toHaveText("Waiting for Scout.");
    await expect(playerPage.getByRole("complementary", { name: "Encounter" })).toHaveCount(0);
    await initiative.getByRole("button", { name: "Roll initiative", exact: true }).click();
    await expect(playerPage.getByRole("complementary", { name: "Encounter" })).toBeVisible();
    await expect.poll(async () => (await json<TableState>(await request.get("/api/table", { headers }))).turn.mode).not.toBe("resolving");
    await json(await request.post("/api/table/end-combat", { headers }));
    const aftermath = playerPage.getByRole("region", { name: "Encounter aftermath" });
    await expect(aftermath.getByRole("heading", { name: "Encounter ended" })).toBeVisible();
    await aftermath.getByRole("button", { name: "Open supplies" }).click();
    await expect(playerPage.getByText("Inventory, supplies and short rest", { exact: true })).toBeFocused();
    await playerPage.getByRole("tab", { name: "Story", exact: true }).click();
    await aftermath.getByRole("button", { name: "Continue the story" }).click();
    await expect(aftermath).toHaveCount(0);
  } finally {
    await playerPage.close();
  }
});

test("a rogue can spend one Expertise choice on thieves’ tools and keep it after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "An old lockshop", tone: "heroic" },
  }));
  const rogue = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${rogue.token}` }, data: { name: "Scout", className: "rogue", ancestry: "Human" },
  }));
  await openTable(page, rogue);
  const tab = page.getByRole("tab", { name: "Character" });
  await tab.click();
  const form = page.getByRole("form", { name: "Choose Expertise" });
  const tools = form.getByRole("checkbox", { name: "Thieves’ tools" });
  await tools.check();
  await form.getByRole("button", { name: "Save Expertise" }).click();
  await expect(form).toContainText("1 choice available");
  await page.reload();
  await tab.click();
  await expect(form).toContainText("1 choice available");
  await expect(tools).toHaveCount(0);
  await expect(page.locator(".sheet")).toContainText("Thieves’ tools (Expertise)");
});

test("party treasure assignments update the player's journal and survive reconnecting", async ({ page, browser, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "An overgrown road", tone: "heroic" },
  }));
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  const backup = await json<Record<string, unknown>>(await request.get("/api/table/export", {
    headers: { authorization: `Bearer ${host.token}` },
  }));
  const restored = await json<SessionResponse>(await request.post("/api/campaigns/import", {
    data: { ...backup, messages: [{
      id: "roadside-treasure", campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: "Treasure found by the road.",
      toolEvents: [{ name: "encounter_loot", input: {}, result: { silverValue: 17 } }],
      createdAt: new Date().toISOString(),
    }] },
  }));
  const scout = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: restored.state.campaign.joinCode, name: "Scout" },
  }));
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${scout.token}` },
    data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  const playerPage = await browser.newPage();
  try {
    await Promise.all([openTable(page, restored), openTable(playerPage, scout)]);
    await Promise.all([page, playerPage].map((view) => view.getByRole("tab", { name: "Journal" }).click()));
    const hostLoot = page.getByRole("region", { name: "Party treasure" });
    const playerLoot = playerPage.getByRole("region", { name: "Party treasure" });
    await expect(playerLoot).toContainText("1 gp and 7 sp · Unclaimed");
    await expect(playerLoot.getByRole("button", { name: "Assign treasure" })).toHaveCount(0);
    await hostLoot.getByLabel("Give to").selectOption({ label: "Scout" });
    await hostLoot.getByRole("button", { name: "Assign treasure" }).click();
    await expect(playerLoot).toContainText("Assigned to Scout");
    await playerPage.reload();
    await playerPage.getByRole("tab", { name: "Journal" }).click();
    await expect(playerLoot).toContainText("Assigned to Scout");
    await hostLoot.getByRole("button", { name: "Mark unclaimed" }).click();
    await expect(playerLoot).toContainText("Unclaimed");
    await hostLoot.getByLabel("Give to").selectOption({ label: "Scout" });
    await hostLoot.getByRole("button", { name: "Assign treasure" }).click();
    await expect(playerLoot).toContainText("Assigned to Scout");
    await page.getByText("Market and purses · Host only", { exact: true }).click();
    await page.getByRole("button", { name: "Open market" }).click();
    await playerPage.getByRole("tab", { name: "Character", exact: true }).click();
    await playerPage.getByText("Inventory, supplies and short rest", { exact: true }).click();
    await playerPage.getByText("Market · Buy and sell", { exact: true }).click();
    await playerPage.getByLabel("Filter market").fill("arrow");
    await playerPage.getByLabel("Market item").selectOption("arrow");
    await playerPage.getByRole("button", { name: "Buy for 1 gp", exact: true }).click();
    await expect(playerPage.getByText(/Purse: 7 sp/)).toBeVisible();
    await expect(playerPage.getByText("20 × Arrow", { exact: true })).toBeVisible();
    await page.getByText("Adjust tracked inventory · Host only", { exact: true }).click();
    await page.getByText("Variant encumbrance", { exact: true }).click();
    const encumbrance = page.getByRole("checkbox", { name: /Scout · .* lb/ });
    await encumbrance.click();
    await expect(encumbrance).toBeChecked();
    await expect(playerPage.getByText(/Penalties start above/)).toBeVisible();
    await hostLoot.getByRole("button", { name: "Mark unclaimed" }).click();
    await expect(hostLoot.getByRole("alert")).toContainText("enough coins");
    await playerPage.getByText("Choose a background", { exact: true }).click();
    await playerPage.getByLabel("Language 1", { exact: true }).selectOption("Celestial");
    await playerPage.getByLabel("Language 2", { exact: true }).selectOption("Sylvan");
    await playerPage.getByRole("button", { name: "Confirm permanent background" }).click();
    await expect(playerPage.getByText("Choose a background", { exact: true })).toHaveCount(0);
    await expect(playerPage.getByText(/Purse: 15 gp/)).toBeVisible();
  } finally {
    await playerPage.close();
  }
});

test("the host reviews a recap before sharing it and players see it when the session resumes", async ({ page, browser, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A flooded abbey", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await openTable(page, host);
  const playerPage = await browser.newPage();
  try {
    await openTable(playerPage, player);
    await page.getByRole("tab", { name: "Host" }).click();
    await page.getByRole("button", { name: "Pause session", exact: true }).click();
    const review = page.getByRole("dialog", { name: "Review the session recap" });
    await expect(review).toContainText(/Open quests|Party location/);
    await expect(playerPage.getByText("Session paused", { exact: true })).toHaveCount(0);
    await review.getByRole("button", { name: "Pause and share recap" }).click();
    await expect(playerPage.getByText("Session paused", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Resume session", exact: true }).first().click();
    await expect(playerPage.getByText("Previously on · Session 1", { exact: true })).toBeVisible();
    await expect(playerPage.locator(".session-opening-recap").getByText(/Open quests|Party location/).first()).toBeVisible();
  } finally {
    await playerPage.close();
  }
});

// Short silent clips exercise real Web Audio playback without downloading Kokoro.
test("audition a narrator on a phone and keep the selection across reloads", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A seaside keep", tone: "eerie" },
  }));
  await page.route("**/api/table/narration", route =>
    route.fulfill({ contentType: "audio/wav", body: silentClip(5000) }));
  await openTable(page, host);
  const settings = page.getByRole("tab", { name: "Settings" });
  await settings.click();
  await page.getByRole("button", { name: "The Bard" }).click();
  await page.getByLabel("Preview scene").selectOption("Combat");
  const preview = page.waitForRequest(r => r.url().endsWith("/api/table/narration") && r.postDataJSON().source.preview);
  await page.getByRole("button", { name: "Preview voice" }).click();
  expect((await preview).postDataJSON()).toMatchObject({ voice: "af_heart", source: { preview: true, scene: "Combat" } });
  await page.getByRole("button", { name: "Stop preview" }).click();
  await page.reload();
  await settings.click();
  await expect(page.getByLabel("Narrator voice")).toHaveValue("af_heart");
});

function silentClip(durationMs = 250) {
  const wav = Buffer.alloc(44 + 32 * durationMs);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

test("app and stream text sizes are independent and the selected font applies across routes", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  await openTable(page, host);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByLabel("App font").selectOption("uncial");
  await page.getByLabel("App text size").selectOption("115");
  await page.getByLabel("Stream text size").selectOption("130");
  await page.getByLabel("Reduce visual effects").check();
  await expect(page.locator("html")).toHaveAttribute("data-quiet", "");
  await expect(page.getByLabel("Ambient music")).not.toBeChecked();
  await page.getByLabel("Dice and button sounds").check();
  await expect(page.locator("html")).toHaveCSS("font-size", "18.4px");
  await expect(page.getByRole("tab", { name: "Settings" })).toHaveCSS("font-family", /^"Uncial Antiqua"/);

  await page.getByRole("button", { name: "Stream mode", exact: true }).click();
  await expect(page.getByLabel("Stream text size")).toHaveValue("130");
  await expect(page.locator("html")).toHaveCSS("font-size", "20.8px");
  await page.getByLabel("Stream text size").selectOption("150");
  await expect(page.locator("html")).toHaveCSS("font-size", "24px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.reload();
  await expect(page.getByLabel("Stream text size")).toHaveValue("150");
  await expect(page.locator("html")).toHaveAttribute("data-quiet", "");
  await page.getByRole("button", { name: "Exit stream mode" }).click();
  await expect(page.locator("html")).toHaveCSS("font-size", "18.4px");

  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /^"Uncial Antiqua"/);
  await expect(page.locator(".hero-copy .lede")).toHaveCSS("font-family", /^"Uncial Antiqua"/);
});

test("follows opening audio and resolves suggested and custom answers together", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const code = host.state.campaign.joinCode;
  const wav = silentClip();
  await page.route("**/api/table/narration", async (route) => {
    if (route.request().postDataJSON().prefetch) await route.fulfill({ status: 202 });
    else await route.fulfill({ contentType: "audio/wav", body: wav });
  });
  const warmup = page.waitForRequest((req) => req.url().endsWith("/api/table/narration") && req.postDataJSON().source.opening);
  await page.goto(`/#/play?code=${code}`);
  await page.getByLabel("Your name").fill("Scout");
  const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
  await page.getByRole("button", { name: "Join the table" }).click();
  const scout = await (await joined).json() as SessionResponse;
  const lookout = await json<SessionResponse>(await request.post("/api/join", { data: { code, name: "Lookout" } }));
  const lookoutHeaders = { authorization: `Bearer ${lookout.token}` };
  for (const player of [scout, lookout]) {
    await json(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${player.token}` },
      data: { name: player.state.me.name, className: "fighter", ancestry: "Human" },
    }));
  }
  const speaker = page.getByRole("button", { name: "Read aloud", exact: true });
  await expect(speaker).toHaveCount(0);
  await warmup;
  const openingAudio = page.waitForRequest((req) =>
    req.url().endsWith("/api/table/narration") && !req.postDataJSON().prefetch);
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await expect(speaker).toHaveAttribute("aria-pressed", "true");
  await openingAudio;

  const feed = page.locator(".story-feed");
  const opening = page.getByRole("region", { name: "What do you do first?" });
  const privacy = opening.getByRole("button", { name: "Send action privately to the DM" });
  await expect(privacy).toHaveCount(0);
  await opening.getByText("Guide me through a turn").click();
  await opening.getByRole("button", { name: "Next tip" }).click();
  await expect(opening.getByText(/Try a trained skill/)).toContainText("Longsword");
  await opening.getByRole("button", { name: "Next tip" }).click();
  await opening.getByRole("button", { name: "Got it" }).click();
  const replay = page.getByRole("button", { name: "Replay", exact: true });
  await replay.click();
  await expect(page.locator(".spoken-now [data-spoken]").first()).toBeVisible();
  await expect(replay).toBeVisible({ timeout: 10000 });
  await opening.getByRole("button", { name: "Choose my own action" }).click();
  await expect(opening.getByRole("button", { name: "Submit answer" })).toBeVisible();
  const suggestion = "Ask Mara about the town";
  const characterTab = page.getByRole("tab", { name: "Character" });
  const storyTab = page.getByRole("tab", { name: "Story", exact: true });
  const waitingBadges = page.locator(".party-member").getByText("Awaiting response", { exact: true });
  await characterTab.click();
  await expect(waitingBadges).toHaveCount(2);
  await storyTab.click();
  await opening.getByRole("button", { name: suggestion }).click();
  await expect(opening).toBeHidden();
  await expect(page.getByRole("button", { name: "Expand transcript" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse transcript history" })).toBeHidden();
  await expect(page.locator(".turn-banner")).toContainText("Answer submitted");
  await expect(page.locator(".turn-banner")).toContainText("Waiting for Lookout to respond. No action needed from you.");
  await page.getByRole("button", { name: "Who’s at the table?" }).click();
  const availability = page.getByRole("list", { name: "Player availability" });
  await expect(availability.getByRole("listitem").filter({ hasText: "Scout" })).toContainText("Answered");
  await expect(availability.getByRole("listitem").filter({ hasText: "Lookout" })).toContainText("Choosing");
  await page.keyboard.press("Escape");
  const waiting = await json<TableState>(await request.get("/api/table", { headers: lookoutHeaders }));
  const decision = waiting.play.session.decision!;
  expect(decision.waitingPlayerIds).toEqual([lookout.state.me.id]);
  await characterTab.click();
  await expect(waitingBadges).toHaveCount(1);
  await expect(page.locator(".party-member").filter({ hasText: "Lookout" })).toContainText("Awaiting response");
  await json(await request.post(`/api/table/decisions/${decision.id}/answer`, {
    headers: lookoutHeaders, data: { kind: "custom", content: "I watch the road from the window." },
  }));
  await expect(waitingBadges).toHaveCount(0);
  await storyTab.click();
  await speaker.click();
  const nextPrompt = page.getByRole("region", { name: "What do you do next?" });
  const transcriptToggle = page.getByRole("button", { name: /^(Expand|Collapse) transcript$/ });
  await expect(nextPrompt).toBeVisible();
  await expect(transcriptToggle).toHaveAttribute("aria-expanded", "false");
  await expect(feed.locator("article")).toHaveCount(1);
  await expect(feed.getByText(/The party has answered/)).toBeVisible();
  expect((await feed.boundingBox())!.y).toBeGreaterThan((await nextPrompt.boundingBox())!.y);
  await transcriptToggle.click();
  await expect(transcriptToggle).toHaveAttribute("aria-expanded", "true");
  await expect(nextPrompt).toBeVisible();
  await expect(feed.getByText(suggestion, { exact: true })).toBeVisible();
  await expect(feed.getByText("I watch the road from the window.", { exact: true })).toBeVisible();
  expect((await feed.boundingBox())!.height).toBeLessThan((await page.locator(".player-story-actions").boundingBox())!.height);
  await page.getByRole("button", { name: "Browse transcript history" }).click();
  await expect(page.locator("#player-transcript").getByRole("heading", { name: "Story history" })).toBeVisible();
  await page.getByRole("button", { name: "Back to live transcript" }).click();
  await transcriptToggle.click();
  await expect(nextPrompt).toBeVisible();
  await expect(nextPrompt.getByRole("textbox")).toBeHidden();
  await expect(nextPrompt.locator(".decision-options button")).toHaveCount(0);
  const nextAction = "I ask Mara about the bell.";
  await nextPrompt.getByRole("button", { name: "Choose my own action" }).click();
  await nextPrompt.locator("textarea").fill(nextAction);
  await nextPrompt.getByRole("button", { name: "Submit answer", exact: true }).click();
  await expect(nextPrompt).toBeHidden();
  const next = (await json<TableState>(await request.get("/api/table", { headers: lookoutHeaders }))).play.session.decision!;
  await json(await request.post(`/api/table/decisions/${next.id}/answer`, {
    headers: lookoutHeaders, data: { kind: "pass" },
  }));
  await expect(transcriptToggle).toHaveAttribute("aria-expanded", "false");
  await transcriptToggle.click();
  await expect(feed.getByText(nextAction, { exact: true })).toBeVisible();
  await page.reload();
  await expect(speaker).toHaveAttribute("aria-pressed", "false");
});

test("players can draft a spell from their sheet as an answer to a story decision", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A riverside inn", tone: "eerie" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Healer" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const character = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Healer", className: "cleric", ancestry: "Human" },
  }));
  await json(await request.post(`/api/table/characters/${character.id}/prepared-spells`, {
     headers, data: { spells: ["cure_wounds", "detect_magic"], cantrips: ["thaumaturgy", "mending"] },
  }));
  await openTable(page, player);
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));

  const prompt = page.getByRole("region", { name: "What do you do first?" });
  await expect(prompt.locator(".decision-options button")).toHaveCount(4);
  await expect(prompt.locator(".decision-options").getByRole("button",{name:"Wait here"})).toHaveCount(1);
  await prompt.getByText("Character actions", { exact: true }).click();
  const actions = prompt.getByLabel("Choose an action for Healer");
  const editor = prompt.locator("textarea");
  await actions.selectOption({ label: "Thaumaturgy (cantrip)" });
  await expect(prompt.getByRole("button", { name: "Draft action" })).toBeDisabled();
  await prompt.getByRole("combobox", { name: "Effect", exact: true }).selectOption("open");
  await expect(prompt.getByText(/30 feet.*does not unlock or break it/)).toBeVisible();
  await prompt.getByRole("textbox", { name: "Target or effect details" }).fill("the inn's unlocked shutters");
  await prompt.getByRole("button", { name: "Draft action" }).click();
  await expect(editor).toHaveValue("I cast Thaumaturgy to open an unlocked door or window: the inn's unlocked shutters.");
  await actions.selectOption({ label: "Mending (cantrip)" });
  await expect(prompt.getByRole("combobox", { name: "Effect", exact: true })).toHaveValue("repair");
  await expect(prompt.getByText(/1 uninterrupted minute touching the object/)).toBeVisible();
  await prompt.getByRole("textbox", { name: "Target or effect details" }).fill("the torn strap on my satchel");
  await prompt.getByRole("button", { name: "Draft action" }).click();
   await expect(editor).toHaveValue("I cast Mending to mend a single break or tear: the torn strap on my satchel.");
   await actions.selectOption({ label: "Detect Magic (level 1 slot)" });
   await prompt.getByRole("checkbox", { name: /Cast as a ritual/ }).check();
   await prompt.getByRole("textbox", { name: "What do you examine for magic?" }).fill("the inn's cellar");
   await prompt.getByRole("button", { name: "Draft action" }).click();
   await expect(editor).toHaveValue("I cast Detect Magic as a ritual: the inn's cellar.");
  await actions.selectOption({ label: "Cure Wounds (level 1 slot)" });
  await prompt.getByRole("button", { name: "Draft action" }).click();
  await expect(editor).toHaveValue("I cast Cure Wounds using a level 1 slot.");
  const content = "I cast Cure Wounds using a level 1 slot on the injured ferryman.";
  await editor.fill(content);
  await expect(prompt.getByRole("button", { name: "Send action privately to the DM" })).toHaveCount(0);
  const answer = page.waitForResponse((response) => /\/decisions\/[^/]+\/answer$/.test(response.url()));
  await prompt.getByRole("button", { name: "Submit answer" }).click();
  const response = await answer;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toEqual({ kind: "custom", content });
});

test("the combat spell picker places a Minor Illusion in an encounter zone", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "An empty hall", tone: "eerie" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const wizard = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "wizard", ancestry: "Human" },
  }));
  await json(await request.post(`/api/table/characters/${wizard.id}/prepared-spells`, {
    headers, data: { spells: wizard.preparedSpells, cantrips: ["minor_illusion"] },
  }));
  await openTable(page, player);
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders,
    data: { layout: "close-quarters", monsters: [{ kind: "goblin", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  await actions.getByRole("combobox", { name: "Spell", exact: true }).selectOption("minor_illusion");
  const aim = page.getByRole("group", { name: "Encounter map" }).getByRole("button", { name: /Midfield.*Aim spell here/ });
  await aim.click();
  await expect(actions.getByRole("combobox", { name: "Illusion zone" })).toHaveValue("middle");
  await expect(actions.getByRole("button", { name: "Cast spell", exact: true })).toBeDisabled();
  await actions.getByLabel("Illusion description").fill("A small crate");
  await actions.getByRole("button", { name: "Cast spell", exact: true }).click();
  await expect(page.getByText("Image: A small crate", { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Encounter map" }).getByRole("button", { name: /^Midfield/ }))
    .toContainText("Illusion");
  await expect(actions.getByRole("button", { name: "Dismiss Minor Illusion (action)" })).toBeDisabled();
});

test("a waiting player can plan on the map and must replace an invalid target on their turn", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A flooded barricade", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const wizards = await Promise.all(["Ada", "Bri"].map(async (name) => {
    const seat = await json<SessionResponse>(await request.post("/api/join", {
      data: { code: host.state.campaign.joinCode, name },
    }));
    const headers = { authorization: `Bearer ${seat.token}` };
    const hero = await json<Character>(await request.post("/api/table/characters", {
      headers, data: { name, className: "wizard", ancestry: "Human" },
    }));
    await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, {
      headers, data: { spells: ["magic_missile"], cantrips: ["fire_bolt"] },
    }));
    return { seat, headers, hero };
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "barricaded-approach", monsters: [{ kind: "quipper", count: 1 }, { kind: "zombie", count: 1 }],
      surprise: { heroIds: [], monsterIndices: [0, 1] },
    },
  }));
  let state = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  await expect.poll(async () => {
    state = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
    return wizards.some(({ hero }) => hero.id === state.turn.activeCombatantId) && state.turn.mode === "combat";
  }).toBe(true);
  const first = wizards.find(({ hero }) => hero.id === state.turn.activeCombatantId)!;
  const planner = wizards.find((wizard) => wizard !== first)!;
  const quipper = state.combat!.combatants.find(({ monsterKind }) => monsterKind === "quipper")!;
  const zombie = state.combat!.combatants.find(({ monsterKind }) => monsterKind === "zombie")!;
  const callAction = (data: object) => request.post("/api/table/combat/actions", {
    headers: first.headers, data: { turnId: state.combat!.turn!.id, ...data },
  });
  const submissions: string[] = [];
  page.on("request", (incoming) => {
    if (incoming.url().endsWith("/api/table/combat/actions")) submissions.push(incoming.postDataJSON().kind);
  });
  await openTable(page, planner.seat);
  await page.getByRole("tab", { name: "Character", exact: true }).click();
  const atTable = page.getByRole("region", { name: "At the table", exact: true });
  await expect(atTable).toContainText("Arcane Recovery");
  await atTable.getByText("Pin actions (1/3)", { exact: true }).click();
  await atTable.getByRole("button", { name: "Fire Bolt", exact: true, pressed: false }).click();
  const pinned = atTable.getByRole("group", { name: "Pinned actions" });
  await expect(pinned.getByRole("button", { name: "Fire Bolt" })).toBeEnabled();
  await page.reload();
  await page.getByRole("tab", { name: "Character", exact: true }).click();
  await expect(pinned.getByRole("button", { name: "Fire Bolt" })).toBeEnabled();
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await page.getByRole("button", { name: "Plan your turn", exact: true }).click();
  const plan = page.getByRole("form", { name: "Turn plan" });
  const category = plan.getByRole("combobox", { name: "Action category" });
  await category.selectOption("Defense & movement");
  await plan.getByRole("button", { name: "View encounter" }).click();
  const map = page.getByRole("group", { name: "Encounter map" });
  const barricade = map.getByRole("button", { name: /^Barricade/ });
  await expect(barricade).toContainText("Reachable · 20 ft movement");
  await barricade.click();
  await expect(plan.getByLabel("Move along a path")).not.toHaveValue("");
  await expect(barricade).not.toContainText("You are here");
  await expect(plan.getByRole("button", { name: "Move", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Character", exact: true }).click();
  await pinned.getByRole("button", { name: "Fire Bolt" }).click();
  await expect(plan.getByRole("combobox", { name: "Spell", exact: true })).toHaveValue("fire_bolt");
  await plan.getByRole("button", { name: "View encounter" }).click();
  await map.getByRole("button", { name: `Target ${quipper.name}`, exact: true }).click();
  const spellTarget = plan.getByRole("combobox", { name: "Target", exact: true });
  await expect(spellTarget).toHaveValue(quipper.id);
  await spellTarget.press("Enter");
  expect(submissions).toEqual([]);
  await page.getByRole("button", { name: "Hide turn plan" }).click();
  await page.getByRole("button", { name: "Review turn plan" }).click();
  await expect(spellTarget).toHaveValue(quipper.id);
  await json(await callAction({
    kind: "multi-spell", spell: "magic_missile", targetIds: [quipper.id, quipper.id, quipper.id], slotLevel: 1,
  }));
  await json(await callAction({ kind: "end-turn" }));

  const actions = page.getByRole("form", { name: "Combat actions" });
  await expect(actions).toBeVisible();
  await expect(actions.getByRole("combobox", { name: "Spell", exact: true })).toHaveValue("fire_bolt");
  const target = actions.getByRole("combobox", { name: "Target", exact: true });
  await expect(target).toHaveValue("");
  await expect(actions.getByRole("status")).toContainText("Your planned target is no longer eligible");
  const roll = actions.getByRole("button", { name: "Roll spell attack" });
  await expect(roll).toBeDisabled();
  expect(submissions).toEqual([]);
  await target.selectOption(zombie.id);
  await expect(roll).toBeEnabled();
  const response = page.waitForResponse((result) => result.url().endsWith("/api/table/combat/actions"));
  await roll.click();
  expect((await response).ok()).toBe(true);
  expect(submissions).toEqual(["spell"]);
});

test("the sustained spell picker moves Flaming Sphere without spending another slot", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", { data: { setting: "A stone hall", tone: "heroic" } }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const druid = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "druid", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post(`/api/table/characters/${druid.id}/xp`, { headers: hostHeaders, data: { amount: 900 } }));
  await json(await request.post(`/api/table/characters/${druid.id}/prepared-spells`, { headers, data: { spells: ["flaming_sphere"] } }));
  await openTable(page, player);
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders,
    data: { layout: "close-quarters", monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  const sustained = actions.getByRole("group", { name: "Sustained spells" });
  await sustained.getByRole("combobox", { name: "Destination or aim zone" }).selectOption("middle");
  await sustained.getByRole("button", { name: "Cast Flaming Sphere" }).click();
  await expect(sustained.getByRole("combobox", { name: "Spell slot" })).toHaveCount(0);
  await sustained.getByRole("combobox", { name: "Destination or aim zone" }).selectOption("exit");
  await sustained.getByRole("button", { name: "Use Flaming Sphere" }).click();
  await expect(sustained.getByRole("button", { name: "Use Flaming Sphere" })).toBeDisabled();
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  expect(state.combat?.spellAreas?.[0]).toMatchObject({ spell: "flaming_sphere", originId: "exit" });
  expect(state.characters[0].slotsUsed[1]).toBe(1);
});

for (const spell of ["slow", "mass_cure_wounds"] as const) {
  test(`Wish picks a zone and creatures for ${spell}`, async ({ page, request }) => {
    const host = await json<SessionResponse>(await request.post("/api/campaigns", {
      data: { setting: "An open causeway", tone: "heroic" },
    }));
    const player = await json<SessionResponse>(await request.post("/api/join", {
      data: { code: host.state.campaign.joinCode, name: "Ada" },
    }));
    const headers = { authorization: `Bearer ${player.token}` };
    const hostHeaders = { authorization: `Bearer ${host.token}` };
    const wizard = await json<Character>(await request.post("/api/table/characters", {
      headers, data: { name: "Ada", className: "wizard", ancestry: "Human" },
    }));
    await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
    for (const amount of [100_000, 100_000, 25_000]) {
      await json(await request.post(`/api/table/characters/${wizard.id}/xp`, { headers: hostHeaders, data: { amount } }));
    }
    await json(await request.post(`/api/table/characters/${wizard.id}/prepared-spells`, { headers, data: { spells: ["wish"] } }));
    await json(await request.post("/api/table/combat/start", {
      headers: hostHeaders,
      data: { layout: "open-approach", monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
    }));
    const initial = await json<TableState>(await request.get("/api/table", { headers }));
    const ogre = initial.combat!.combatants.find(({ kind }) => kind === "monster")!;
    await openTable(page, player);
    await page.getByRole("form", { name: "Combat actions" }).getByRole("button", { name: "Spells", exact: true }).click();
    const wish = page.getByRole("group", { name: "Wish · duplicate a spell" });
    await wish.getByLabel("Duplicate spell").selectOption(spell);
    const zone = wish.getByLabel("Encounter zone");
    const recipients = wish.getByRole("listbox", { name: /Creatures/ });
    const cast = wish.getByRole("button", { name: "Cast Wish" });
    await expect(cast).toBeDisabled();
    await zone.selectOption("middle");
    await recipients.selectOption(ogre.id);
    await expect(cast).toBeEnabled();
    await zone.selectOption("exit");
    await expect(recipients.getByRole("option", { name: ogre.name })).toHaveCount(0);
    await expect(cast).toBeDisabled();
    await zone.selectOption("middle");
    await recipients.selectOption(ogre.id);
    const response = page.waitForResponse((result) => result.url().endsWith("/api/table/combat/actions"));
    await cast.click();
    expect((await response).ok()).toBe(true);
    const after = await json<TableState>(await request.get("/api/table", { headers }));
    expect(after.characters.find(({ id }) => id === wizard.id)?.slotsUsed).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(after.messages.flatMap(({ toolEvents }) => toolEvents).at(-1)?.result).toMatchObject({
      spell, wishDuplicate: spell, slotLevel: 9, targets: [expect.objectContaining({ targetId: ogre.id })],
      ...(spell === "mass_cure_wounds" && { healing: expect.objectContaining({ expression: expect.stringMatching(/^3d8/) }) }),
    });
  });
}

test("Focused combat still offers Shield against a monster's Magic Missile after reloading", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A hag on the far side of a causeway", tone: "heroic", playerExperience: "beginner" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const wizard = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "wizard", ancestry: "Human" },
  }));
  await json(await request.post(`/api/table/characters/${wizard.id}/prepared-spells`, { headers, data: { spells: ["shield"] } }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: { layout: "open-approach", monsters: [{ kind: "night_hag", count: 1 }] },
  }));
  await openTable(page, player);
  const initial = await json<TableState>(await request.get("/api/table", { headers }));
  if (!initial.combat?.pendingReaction && initial.turn.activeCombatantId === wizard.id) {
    await json(await request.post("/api/table/combat/actions", {
      headers, data: { kind: "end-turn", turnId: initial.combat?.turn?.id },
    }));
  }
  const shield = page.getByRole("region", { name: "Shield reaction" });
  await expect(shield).toContainText("with Magic Missile");
  await expect(page.locator(".turn-your .turn-actor")).toHaveText("Ada");
  await page.reload();
  await expect(shield).toContainText("with Magic Missile");
  const response = page.waitForResponse((result) => result.url().endsWith("/api/table/combat/reactions"));
  await shield.getByRole("button", { name: "Cast Shield" }).click();
  expect((await response).ok()).toBe(true);
  await expect(shield).toHaveCount(0);
  const after = await json<TableState>(await request.get("/api/table", { headers }));
  expect(after.characters[0]).toMatchObject({ hp: wizard.hp, slotsUsed: [1] });
});

test("a readied attack can be confirmed by the host and answered after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined arena", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "close-quarters", monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] },
    },
  }));
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  const ogre = state.combat!.combatants.find(({ kind }) => kind === "monster")!;
  await openTable(page, player);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByText("Ready a weapon attack", { exact: true }).click();
  await actions.getByLabel("Perceivable trigger").fill("The ogre approaches");
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/actions"));
  await actions.getByRole("button", { name: "Ready attack", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await json(await request.post("/api/table/combat/ready-trigger", { headers: hostHeaders, data: { targetId: hero.id } }));
  await page.reload();
  const prompt = page.getByRole("region", { name: "Readied attack" });
  await expect(prompt).toContainText("The ogre approaches");
  const attack = prompt.getByRole("button", { name: "Make readied attack" });
  await expect(attack).toBeDisabled(); // The ogre is still 10 feet away.
  await prompt.getByRole("button", { name: "Pass", exact: true }).click();
  await expect(prompt).toHaveCount(0);
  const after = await json<TableState>(await request.get("/api/table", { headers }));
  expect(after.combat?.combatants.find(({ id }) => id === hero.id)?.reactionSpent).toBeFalsy();
  expect(after.combat?.combatants.find(({ id }) => id === ogre.id)).toBeDefined();
});

test("a fighter can reload a failed save and use Indomitable only once", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined tower", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` }, data: { name: "Ada", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount: 48000 } }));
  await json(await request.post("/api/table/combat/start", {
    headers, data: { monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  const state = async () => json<TableState>(await request.get("/api/table", { headers }));
  await expect.poll(async () => (await state()).turn.activeCombatantId).toBe(hero.id);
  await json(await request.post("/api/table/combat/saves", {
    headers, data: { targetId: hero.id, ability: "int", dc: 40, reason: "Ancient rune" },
  }));
  await openTable(page, player);
  await page.getByRole("button", { name: "Roll saving throw" }).click();
  const reroll = page.getByRole("button", { name: "Reroll with Indomitable" });
  await expect(reroll).toBeVisible();
  const failed = (await state()).combat?.pendingReaction;
  await page.reload();
  await expect(reroll).toBeVisible();
  expect((await state()).combat?.pendingReaction).toEqual(failed);
  await reroll.click();
  await expect(reroll).toBeHidden();
  const after = await state();
  expect(after.characters[0].supplies?.indomitableSpent).toBe(1);
  expect(after.combat?.pendingReaction).toBeUndefined();
});

test("Primal Champion allows deferred Strength increases above 20 without reapplying after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain temple", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Bri" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` }, data: { name: "Bri", className: "barbarian", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  for (const amount of [100000, 100000, 100000, 55000]) {
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount } }));
  }
  await openTable(page, player);
  await page.getByRole("tab", { name: "Character" }).click();
  const choice = page.locator(".asi-panel select");
  await choice.selectOption("str");
  await expect(page.locator(".asi-preview")).toContainText(`Strength ${hero.abilities.str + 4} → ${hero.abilities.str + 6}`);
  await page.getByRole("button", { name: "Spend increase" }).click();
  await expect(page.getByText(/4 level-up choices available/).first()).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  await expect(choice.locator("option[value=str]")).toHaveText(`Strength — ${hero.abilities.str + 6} → ${hero.abilities.str + 8}`);
});

for (const [className, title, path] of [["monk", "Monk", "Way of the Open Hand"], ["paladin", "Paladin", "Oath of Devotion"],
  ["ranger", "Ranger", "Hunter"],
  ["barbarian", "Barbarian", "Path of the Berserker"]]) {
test(`a ${className} chooses ${path} and retains the choice after reload`, async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain temple", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` }, data: { name: "Ada", className, ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  for (const amount of className === "ranger" ? [100000, 65000] : [14000]) {
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount } }));
  }
  await openTable(page, player);
  await page.getByRole("tab", { name: "Character" }).click();
  const choose = page.getByRole("button", { name: `Choose ${path}` });
  await choose.click();
  await expect(choose).toBeHidden();
  if (className === "ranger") {
    for (const feature of ["Steel Will", "Uncanny Dodge"]) {
      const button = page.getByRole("button", { name: `Choose ${feature}` });
      await button.click();
      await expect(button).toBeHidden();
    }
  }
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  await expect(page.getByText(`Level ${className === "ranger" ? 15 : 6} ${title} (${path})`).first()).toBeVisible();
  if (className === "ranger") {
    await expect(page.getByRole("button", { name: /Choose (Evasion|Escape the Horde)/ })).toHaveCount(0);
    const state = await json<TableState>(await request.get("/api/table", { headers }));
    expect(state.characters[0].martialTraining).toMatchObject({ defensiveTactics: "steel_will", superiorDefense: "uncanny_dodge" });
  }
  await expect(choose).toHaveCount(0);
});
}

async function openSavedCombat(page: Page, request: APIRequestContext, className: "monk" | "paladin" | "barbarian" | "cleric" | "warlock" | "rogue" | "ranger" | "wizard" | "bard",
  setup: (combat: NonNullable<TableState["combat"]>, hero: Character, allies: Character[]) => void, xp = className === "monk" ? 225000 : 300,
  monster: "ogre" | "bandit" | "giant_constrictor_snake" | "cult_fanatic" | "acolyte" | "mage" | "young_black_dragon" = "ogre", withAlly = false,
  clericSpell = "guiding_bolt") {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain temple", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const playerHeaders = { authorization: `Bearer ${player.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers: playerHeaders, data: { name: "Ada", className, ancestry: "Human" },
  }));
  const surprisedHeroes: string[] = [];
  if (withAlly) {
    const ally = await json<SessionResponse>(await request.post("/api/join", {
      data: { code: host.state.campaign.joinCode, name: "Rio" },
    }));
    const companion = await json<Character>(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${ally.token}` }, data: { name: "Rio", className: "fighter", ancestry: "Human" },
    }));
    surprisedHeroes.push(companion.id);
  }
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  for (let remaining = xp; remaining > 0; remaining -= 100000) {
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount: Math.min(remaining, 100000) } }));
  }
  if (className === "cleric") await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, {
    headers: playerHeaders, data: { spells: [clericSpell] },
  }));
  else if (className === "bard") await json(await request.post(`/api/table/characters/${hero.id}/supplies`, {
    headers: playerHeaders, data: { kind: "lore-college", revision: hero.supplies?.revision ?? 0, skills: ["arcana", "history", "investigation"] },
  }));
  else if (className !== "warlock" && className !== "wizard" && (className !== "paladin" || xp >= 355000)) await json(await request.post(`/api/table/characters/${hero.id}/martial-training`, {
    headers: playerHeaders, data: { kind: "archetype", archetype: { monk: "open_hand", barbarian: "berserker", paladin: "devotion", rogue: "thief", ranger: "hunter" }[className] },
  }));
  await json(await request.post("/api/table/combat/start", {
    headers, data: { monsters: [{ kind: monster, count: 1 }], surprise: { heroIds: surprisedHeroes, monsterIndices: [0] } },
  }));
  await expect.poll(async () => (await json<TableState>(await request.get("/api/table", { headers }))).turn.activeCombatantId).toBe(hero.id);
  const backup = await json<{ combat: NonNullable<TableState["combat"]>; characters: Character[] }>(await request.get("/api/table/export", { headers }));
  setup(backup.combat, backup.characters.find(member => member.id === hero.id)!, backup.characters.filter(member => member.id !== hero.id));
  const restored = await json<SessionResponse>(await request.post("/api/campaigns/import", { data: backup }));
  const restoredHeaders = { authorization: `Bearer ${restored.token}` };
  const { seats } = await json<{ seats: { playerId: string; seatCode: string }[] }>(await request.get("/api/table/seats", { headers: restoredHeaders }));
  const seat = seats.find(({ playerId }) => playerId === restored.state.characters.find(member => member.name === "Ada")!.playerId)!;
  const owner = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: restored.state.campaign.joinCode, name: "Ada", seatCode: seat.seatCode },
  }));
  await openTable(page, owner);
  return () => request.get("/api/table", { headers: restoredHeaders }).then((response) => json<TableState>(response));
}

test("a cleric can revive a dying ally from supplies and the spent slot survives reload",async({page,request})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"A ferry landing",tone:"heroic"}}));
  const headers={authorization:`Bearer ${host.token}`};
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  for(const [name,className] of [["Fin","cleric"],["Ada","fighter"]]){
    const seat=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${seat.token}`},data:{name,className,ancestry:"Human"}}));
  }
  const backup=await json<{characters:Character[]}>(await request.get("/api/table/export",{headers}));
  const ally=backup.characters.find(h=>h.name==="Ada")!;
  ally.hp=0;
  ally.life={status:"dying",failures:1,successes:0};
  const copy=await json<SessionResponse>(await request.post("/api/campaigns/import",{data:backup}));
  const auth={authorization:`Bearer ${copy.token}`};
  const {seats}=await json<{seats:{playerId:string;seatCode:string}[]}>(await request.get("/api/table/seats",{headers:auth}));
  const caster=copy.state.characters.find(h=>h.name==="Fin")!;
  const player=await json<SessionResponse>(await request.post("/api/join",{data:{name:"Fin",code:copy.state.campaign.joinCode,
    seatCode:seats.find(s=>s.playerId===caster.playerId)!.seatCode}}));
  await openTable(page,player);
  await page.getByRole("tab",{name:"Character"}).click();
  await page.locator(".sheet-supplies > summary").click();
  await page.getByRole("button",{name:/Cast Healing Word on Ada/}).click();
  const state=()=>request.get("/api/table",{headers:auth}).then(r=>json<TableState>(r));
  await expect.poll(async()=>(await state()).characters.find(h=>h.name==="Ada")!.hp).toBeGreaterThan(0);
  await page.reload();
  const after=await state();
  expect(after.characters.find(h=>h.name==="Ada")!.life).toBeUndefined();
  expect(after.characters.find(h=>h.name==="Fin")!.slotsUsed[0]).toBe(1);
});

test("a level 3 bard starts one hour of rest and a wounded ally joins after reload", async ({ page, browser, request, baseURL }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", { data: { setting: "A roadside inn", tone: "heroic" } }));
  const headers = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  for (const [name, className] of [["Pip", "bard"], ["Ada", "fighter"]]) {
    const player = await json<SessionResponse>(await request.post("/api/join", { data: { name, code: host.state.campaign.joinCode } }));
    const hero = await json<Character>(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${player.token}` }, data: { name, className, ancestry: "Human" },
    }));
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount: 900 } }));
  }
  const backup = await json<{ characters: Character[] }>(await request.get("/api/table/export", { headers }));
  backup.characters.find(hero => hero.name === "Ada")!.hp = 1;
  const copy = await json<SessionResponse>(await request.post("/api/campaigns/import", { data: backup }));
  const auth = { authorization: `Bearer ${copy.token}` };
  const { seats } = await json<{ seats: { playerId: string; seatCode: string }[] }>(await request.get("/api/table/seats", { headers: auth }));
  const openSheet = async (tab: Page, name: string) => {
    const id = copy.state.characters.find(hero => hero.name === name)!.playerId;
    const player = await json<SessionResponse>(await request.post("/api/join", { data: {
      code: copy.state.campaign.joinCode, name, seatCode: seats.find(seat => seat.playerId === id)!.seatCode,
    } }));
    await openTable(tab, player);
    await tab.getByRole("tab", { name: "Character" }).click();
    await tab.getByText("Inventory, supplies and short rest", { exact: true }).click();
  };
  const ally = await browser.newPage({ baseURL });
  try {
    await openSheet(page, "Pip");
    await openSheet(ally, "Ada");
    await page.getByRole("checkbox", { name: /Perform Song of Rest/ }).check();
    await page.getByRole("button", { name: "Short rest", exact: true }).click();
    const join = ally.getByRole("button", { name: "Join short rest" });
    await expect(join).toBeEnabled();
    await ally.reload();
    await ally.getByRole("tab", { name: "Character" }).click();
    await ally.getByText("Inventory, supplies and short rest", { exact: true }).click();
    await expect(ally.getByRole("checkbox", { name: /I can hear Song of Rest/ })).toBeChecked();
    await join.click();
    await expect(join).toBeHidden();
    const after = await json<TableState>(await request.get("/api/table", { headers: auth }));
    expect(after.play.progress.activityMinutes).toBe(60);
    expect(after.characters.find(hero => hero.name === "Ada")?.supplies?.hitDiceSpent).toBe(1);
    expect(after.messages.at(-1)?.content).toContain("Song of Rest adds");
  } finally {
    await ally.close();
  }
});

test("a recipient sees the carried inspiration die count down on the character sheet", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", { data: { setting: "A theatre", tone: "heroic" } }));
  const headers = { authorization: `Bearer ${host.token}` };
  const join = async (name: string, className: string) => {
    const seat = await json<SessionResponse>(await request.post("/api/join", { data: { code: host.state.campaign.joinCode, name } }));
    const owner = { authorization: `Bearer ${seat.token}` };
    const hero = await json<Character>(await request.post("/api/table/characters", { headers: owner, data: { name, className, ancestry: "Human" } }));
    return { seat, owner, hero };
  };
  const bard = await join("Ada", "bard");
  const ally = await join("Ren", "fighter");
  const table = () => request.get("/api/table", { headers }).then(response => json<TableState>(response));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", { headers, data: {
    monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [ally.hero.id], monsterIndices: [0] },
  } }));
  await expect.poll(async () => (await table()).turn.activeCombatantId).toBe(bard.hero.id);
  await json(await request.post("/api/table/combat/actions", { headers: bard.owner, data: {
    kind: "inspire", turnId: (await table()).combat!.turn!.id, targetId: ally.hero.id,
  } }));
  await json(await request.post("/api/table/end-combat", { headers }));
  await openTable(page, ally.seat);
  await page.getByRole("tab", { name: "Character" }).click();
  const resource = page.locator(".sheet-table-resources div").filter({ hasText: "Bardic Inspiration received" });
  await expect(resource).toContainText("d6 · 100 rounds left");
  const advance = async (minutes: number) => json(await request.patch("/api/table/progress", {
    headers, data: { kind: "advance-time", revision: (await table()).play.progress.revision, minutes },
  }));
  await advance(9);
  await expect(resource).toContainText("d6 · 10 rounds left");
  await advance(1);
  await expect(resource).toHaveCount(0);
});

for (const [monster, spell, dc] of [["cult_fanatic", "Hold Person", 11], ["acolyte", "Sacred Flame", 12]] as const)
test(`a monster's initial ${spell} save stays on its turn through reload`, async ({ page, request }) => {
  const state = await openSavedCombat(page, request, monster === "acolyte" ? "cleric" : "warlock", (combat, hero) => {
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 40 }] };
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    const enemy = combat.combatants.find(candidate => candidate.kind === "monster")!;
    actor.zoneId = "near";
    enemy.zoneId = "far";
    enemy.surprised = undefined;
    actor.inspiration = { sides: 8, expiresRound: combat.round + 90 };
    actor.concentration = { id: "ward", spell: "resistance", targetId: actor.id, expiresRound: combat.round + 9, saveModifier: 1 };
  }, 300, monster);
  await page.getByRole("group", { name: "Turn controls" }).getByRole("button", { name: "End turn" }).click();
  const details = page.getByRole("region", { name: "Saving throw details" });
  await expect(details).toContainText(`${spell} · DC ${dc}`);
  await details.getByRole("button", { name: /Resistance/ }).click();
  const choice = page.getByRole("region", { name: "Inspired saving throw" });
  await expect(choice).toContainText(spell);
  const waiting = (await state()).combat!;
  expect(waiting.combatants[waiting.turnIndex].kind).toBe("monster");
  await page.reload();
  await expect(choice).toContainText(spell);
  expect((await state()).combat!.pendingReaction).toEqual(waiting.pendingReaction);
  await choice.getByRole("button", { name: "Add Bardic Inspiration (1d8)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.id).not.toBe(waiting.turn!.id);
  const after = (await state()).combat!;
  expect(after.combatants[after.turnIndex].kind).toBe("pc");
  expect(after.combatants[after.turnIndex].inspiration).toBeUndefined();
  const slots = after.combatants.find(entry => entry.kind === "monster")!.monsterSlotsUsed;
  expect(slots ?? []).toEqual(monster === "acolyte" ? [] : [0, 1]);
});

test("a Lore bard can answer Cutting Words after reloading", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "bard", (combat, hero) => {
    const fighter = combat.combatants.find(actor => actor.id === hero.id)!;
    const enemy = combat.combatants.find(actor => actor.kind === "monster")!;
    combat.turnIndex = combat.combatants.indexOf(enemy);
    combat.layout = undefined;
    fighter.zoneId = enemy.zoneId = undefined;
    enemy.surprised = undefined;
    const modifier = 6;
    combat.pendingReaction = { kind: "cutting-words", id: "cutting-words-check", attackerId: enemy.id,
      targetId: hero.id, victimId: hero.id, attack: { natural: hero.ac - modifier, modifier, total: hero.ac, mode: "normal", discarded: null } };
  }, 900);
  const reaction = page.getByRole("region", { name: "Cutting Words" });
  await expect(reaction).toBeVisible();
  await page.reload();
  await reaction.getByRole("button", { name: "Use Cutting Words (1d6)" }).click();
  await expect(reaction).toBeHidden();
  const after = await state();
  expect(after.characters[0].supplies?.inspirationSpent).toBe(1);
  expect(after.messages.some(message => message.content.includes("uses Cutting Words"))).toBe(true);
  expect(after.characters[0].hp).toBe(after.characters[0].maxHp);
});

test("a level 3 evoker can spare a nearby ally from Shatter", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "wizard", (combat, hero) => {
    hero.supplies = { ...hero.supplies!, evocationSchool: true };
    hero.preparedSpells = ["shatter"];
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 30 }] };
    for (const actor of combat.combatants) actor.zoneId = actor.id === hero.id ? "near" : "far";
  }, 900, "ogre", true);
  const before = await state();
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  await actions.getByRole("combobox", { name: "Spell", exact: true }).selectOption("shatter");
  await actions.getByRole("combobox", { name: "Center zone" }).selectOption("far");
  await actions.getByRole("checkbox", { name: "Protect Rio" }).check();
  await actions.getByRole("button", { name: "Cast spell", exact: true }).click();
  await expect.poll(async () => (await state()).characters.find(hero => hero.name === "Ada")?.slotsUsed[1]).toBe(1);
  const after = await state();
  expect(after.combat!.combatants.find(actor => actor.name === "Rio")?.hp).toBe(before.combat!.combatants.find(actor => actor.name === "Rio")?.hp);
  expect(after.combat!.combatants.find(actor => actor.kind === "monster")!.hp).toBeLessThan(before.combat!.combatants.find(actor => actor.kind === "monster")!.hp);
});

test("a cleric caught in their own Flame Strike can reload before saving without spending another slot", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero) => {
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 40 }] };
    for (const actor of combat.combatants) actor.zoneId = actor.id === hero.id ? "near" : "far";
    combat.combatants[combat.turnIndex].inspiration = { sides: 8, expiresRound: combat.round + 90 };
  }, 225000, "ogre", false, "flame_strike");
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  await actions.getByRole("combobox", { name: "Spell", exact: true }).selectOption("flame_strike");
  const battlefield = page.getByRole("group", { name: "Encounter map" });
  await battlefield.getByRole("button", { name: /Near.*Aim spell here/ }).click();
  await expect(battlefield.locator("[data-zone=near]")).toContainText("In spell area");
  await expect(battlefield.locator("[data-zone=far]")).not.toContainText("In spell area");
  const before = (await state()).combat!;
  const token = await page.evaluate(() => sessionStorage.getItem("lorekeeper.current.v1"));
  await json(await request.post("/api/table/combat/actions", {
    headers: { authorization: `Bearer ${token}` }, data: { kind: "area-spell", spell: "flame_strike",
      turnId: before.turn!.id, slotLevel: 6, upcastDamageType: "radiant", zoneId: "near" },
  }));
  const prompt = page.getByRole("region", { name: "Inspired saving throw" });
  await expect(prompt).toContainText("Flame Strike");
  const waiting = await state();
  expect(waiting.characters[0].slotsUsed[5]).toBe(1);
  expect(waiting.combat!.combatants[before.turnIndex].hp).toBe(before.combatants[before.turnIndex].hp);
  await page.reload();
  await expect(prompt).toContainText("Flame Strike");
  expect((await state()).combat!.pendingReaction).toEqual(waiting.combat!.pendingReaction);
  await prompt.getByRole("button", { name: "Add Bardic Inspiration (1d8)" }).click();
  await expect(prompt).toHaveCount(0);
  const after = await state();
  expect(after.combat!.combatants[before.turnIndex].hp).toBeLessThan(before.combatants[before.turnIndex].hp);
  expect(after.characters[0].slotsUsed[5]).toBe(1);
  expect(after.combat!.turn!.id).toBe(before.turn!.id);
});

for (const [monster, effect] of [["mage", "Cone of Cold"], ["young_black_dragon", "Acid Breath"]] as const)
test(`a player can save inspiration for concentration after ${effect} and reload without taking damage twice`, async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero) => {
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: monster === "mage" ? 40 : 30 }] };
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    const enemy = combat.combatants.find(candidate => candidate.kind === "monster")!;
    actor.zoneId = "near";
    enemy.zoneId = "far";
    enemy.surprised = undefined;
    actor.inspiration = { sides: 8, expiresRound: combat.round + 90 };
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: combat.round + 9, saveModifier: 2 };
  }, 225000, monster);
  const hp = async () => (await state()).combat!.combatants.find(actor => actor.kind === "pc")!.hp;
  const before = await hp();
  await page.getByRole("group", { name: "Turn controls" }).getByRole("button", { name: "End turn" }).click();
  const prompt = page.getByRole("region", { name: "Inspired saving throw" });
  await expect(prompt).toContainText(effect);
  expect(await hp()).toBe(before);
  await prompt.getByRole("button", { name: "Keep inspiration die" }).click();
  await expect(prompt).toContainText("Concentration: Shield of Faith");
  const wounded = await hp();
  expect(wounded).toBeLessThan(before);
  const waiting = (await state()).combat!;
  await page.reload();
  await expect(prompt).toContainText("Concentration: Shield of Faith");
  expect((await state()).combat!.pendingReaction).toEqual(waiting.pendingReaction);
  await prompt.getByRole("button", { name: "Add Bardic Inspiration (1d8)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.id).not.toBe(waiting.turn!.id);
  expect(await hp()).toBe(wounded);
});

test("a player can keep inspiration on Grease after reload and use it on the following poison save", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero) => {
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 20 }] };
    for (const entry of combat.combatants) entry.zoneId = entry.kind === "pc" ? "near" : "far";
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.repeatingPoison = { dc: 1, saveModifier: 2, expiresRound: 10 };
    combat.spellAreas = [{ spell: "grease", sourceId: hero.id, originId: actor.zoneId!, zoneIds: [actor.zoneId!],
      expiresRound: combat.round + 9, dc: 1, slotLevel: 1 }];
  });
  const turn = (await state()).combat!.turn!.id;
  await page.getByRole("group", { name: "Turn controls" }).getByRole("button", { name: "End turn" }).click();
  const prompt = page.getByRole("region", { name: "Inspired saving throw" });
  await expect(prompt).toContainText("End of turn: Grease");
  const held = (await state()).combat!.pendingReaction;
  await page.reload();
  await expect(prompt).toContainText("End of turn: Grease");
  expect((await state()).combat!.pendingReaction).toEqual(held);
  await prompt.getByRole("button", { name: "Keep inspiration die" }).click();
  await expect(prompt).toContainText("End of turn: poison");
  expect((await state()).combat!.turn!.id).toBe(turn);
  await prompt.getByRole("button", { name: "Add Bardic Inspiration (1d8)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.id).not.toBe(turn);
});

test("a player can spend inspiration on an automatic end-turn poison save after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero) => {
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.repeatingPoison = { dc: 1, saveModifier: 2, expiresRound: 10 };
  });
  const turn = (await state()).combat!.turn!.id;
  await page.getByRole("group", { name: "Turn controls" }).getByRole("button", { name: "End turn" }).click();
  const prompt = page.getByRole("region", { name: "Inspired saving throw" });
  await expect(prompt).toContainText("poison");
  const pending = (await state()).combat!.pendingReaction;
  await page.reload();
  await expect(prompt).toContainText("poison");
  expect((await state()).combat!.pendingReaction).toEqual(pending);
  await prompt.getByRole("button", { name: "Add Bardic Inspiration (1d8)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.id).not.toBe(turn);
  const actor = (await state()).combat!.combatants.find(entry => entry.kind === "pc")!;
  expect(actor.inspiration).toBeUndefined();
  expect(actor.repeatingPoison).toBeUndefined();
});

test("a dance save reserves the action and offers Resistance after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero, [ally]) => {
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    const caster = combat.combatants.find(candidate => candidate.id === ally.id)!;
    actor.concentration = { id: "help", spell: "resistance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    caster.concentration = { id: "dance", spell: "irresistible_dance", targetId: actor.id, expiresRound: 11, saveModifier: 2 };
    actor.spellConditions = [{ spell: "irresistible_dance", condition: "dancing", sourceId: caster.id, concentrationId: "dance", dc: 15 }];
  }, 300, "ogre", true);
  await page.getByRole("button", { name: "Try to stop dancing (action)" }).click();
  const resistance = page.getByRole("button", { name: "Roll with Resistance (1d4)" });
  await expect(resistance).toBeVisible();
  expect((await state()).combat?.turn?.action).toBe("other");
  await page.reload();
  await resistance.click();
  await expect.poll(async () => (await state()).combat?.pendingReaction).toBeUndefined();
  expect((await state()).combat?.combatants.find(actor => actor.name === "Ada")?.concentration).toBeUndefined();
});

test("a trapped hero can apply Guidance and resume the Maze check after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero, [ally]) => {
    const actor = combat.combatants.find(candidate => candidate.id === hero.id)!;
    const caster = combat.combatants.find(candidate => candidate.id === ally.id)!;
    actor.inspiration = { sides: 6, expiresRound: 101 };
    actor.concentration = { id: "help", spell: "guidance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    caster.concentration = { id: "maze", spell: "maze", targetId: actor.id, expiresRound: 101, saveModifier: 2 };
    actor.spellConditions = [{ spell: "maze", condition: "banished", sourceId: caster.id, concentrationId: "maze" }];
  }, 300, "ogre", true);
  await page.getByLabel(/Add Guidance/).check();
  await page.getByRole("button", { name: "Try to escape the maze" }).click();
  await expect(page.getByText(/Intelligence against Maze/)).toBeVisible();
  const held = (await state()).combat!.pendingReaction;
  expect(held).toMatchObject({ kind: "spell-check-inspiration", guidanceBonus: expect.any(Number) });
  await page.reload();
  await expect(page.getByText(/Intelligence against Maze/)).toBeVisible();
  expect((await state()).combat!.pendingReaction).toEqual(held);
  await page.getByRole("button", { name: "Spend inspiration (d6)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.action).toBe("other");
});

test("a grapple escape keeps its Acrobatics roll through reload and costs one action", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", combat => {
    const actor = combat.combatants.find(candidate => candidate.kind === "pc")!;
    const snake = combat.combatants.find(candidate => candidate.kind === "monster")!;
    snake.zoneId = actor.zoneId;
    actor.conditions.push("grappled");
    actor.grapple = { sourceId: snake.id, escapeDc: 16, reach: 5, restrains: true, slowsMovement: false };
    actor.inspiration = { sides: 6, expiresRound: 101 };
  }, 300, "giant_constrictor_snake");
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Defense & movement", exact: true }).click();
  await actions.getByRole("button", { name: "Roll Acrobatics" }).click();
  await expect(page.getByText(/Acrobatics to escape/)).toBeVisible();
  const held = (await state()).combat!.pendingReaction;
  await page.reload();
  await expect(page.getByText(/Acrobatics to escape/)).toBeVisible();
  expect((await state()).combat!.pendingReaction).toEqual(held);
  await page.getByRole("button", { name: "Spend inspiration (d6)" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.action).toBe("other");
  expect((await state()).combat!.combatants.find(actor => actor.kind === "pc")!.inspiration).toBeUndefined();
});

test("teamwork on a phone passes a potion without drinking it and helps a specific task", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const state = await openSavedCombat(page, request, "cleric", (combat, hero) => {
    hero.supplies!.healingPotions = 1;
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 10 }],
      tasks: [{ kind: "sleight-of-hand", name: "Lift the key", id: "key", zoneId: "near", dc: 14 }] };
    for (const c of combat.combatants) c.zoneId = c.kind === "pc" ? "near" : "far";
  }, 300, "ogre", true);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("combobox", { name: "Action category" }).selectOption({ label: "Heal & aid" });
  const rio = (await state()).characters.find(c => c.name === "Rio")!;
  await actions.getByLabel("Supply to hand over").selectOption("potion-of-healing-common");
  await actions.getByRole("button", { name: /Pass one to Rio/ }).click();
  await expect.poll(async () => (await state()).characters.find(c => c.id === rio.id)?.supplies?.healingPotions)
    .toBe((rio.supplies?.healingPotions ?? 0) + 1);
  await actions.getByRole("button", { name: "Help Rio: Lift the key" }).click();
  await expect.poll(async () => (await state()).combat?.combatants.find(c => c.name === "Ada")?.checkHelp)
    .toEqual({ targetId: rio.id, check: { kind: "task", taskId: "key" } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("teamwork carries a dying ally along a clear path and preserves death saves", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, _hero, [patient]) => {
    combat.layout = { partyStart: "near", enemyStart: "far",
      zones: [{ id: "near", name: "Near" }, { id: "far", name: "Far" }, { id: "gate", name: "Gate", exit: true }],
      paths: [{ from: "near", to: "far", feet: 30 }, { from: "near", to: "gate", feet: 10 }] };
    for (const c of combat.combatants) c.zoneId = c.kind === "pc" ? "near" : "far";
    const fallen = combat.combatants.find(c => c.id === patient.id)!;
    fallen.hp = patient.hp = 0;
    fallen.life = patient.life = { status: "dying", successes: 1, failures: 2 };
    fallen.conditions.push("unconscious");
  }, 300, "ogre", true);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Heal & aid", exact: true }).click();
  await expect(actions.getByRole("button", { name: /Carry to Far/ })).toBeDisabled();
  await actions.getByRole("button", { name: /Carry to Gate · 20 ft/ }).click();
  await expect.poll(async () => (await state()).combat?.turn?.movementSpent).toBe(20);
  const party = (await state()).combat!.combatants.filter(c => c.kind === "pc");
  expect(party.map(c => c.zoneId)).toEqual(["gate", "gate"]);
  expect(party.find(c => c.name === "Rio")?.life).toEqual({ status: "dying", successes: 1, failures: 2 });
});

test("focused aid separates first aid, healing magic and potion recipients on a phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const state = await openSavedCombat(page, request, "cleric", (combat, hero, [patient]) => {
    hero.supplies!.healingPotions = 1;
    const fallen = combat.combatants.find(actor => actor.id === patient.id)!;
    fallen.hp = patient.hp = 0;
    fallen.life = patient.life = { status: "dying", successes: 1, failures: 2 };
    fallen.conditions.push("unconscious");
  }, 300, "ogre", true, "healing_word");
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByLabel("My combat view").selectOption("focused");
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  const actions = page.getByRole("form", { name: "Combat actions" });
  const aid = actions.getByRole("button", { name: "Heal & aid", exact: true });
  await expect(aid).toBeVisible();
  await actions.getByRole("button", { name: /Dying: Rio .*one failure from death.*Medicine or healing/ }).click();
  await expect(actions.getByRole("button", { name: "Help", exact: true })).toHaveCount(0);
  await actions.getByRole("button", { name: /Stabilize Rio/ }).click();
  await expect(actions.getByRole("group", { name: "Turn controls" })).toContainText("Rio");
  await expect(actions.getByRole("button", { name: "Roll Medicine check" })).toBeEnabled();
  await actions.getByRole("button", { name: "Back to aid options" }).click();
  await actions.getByRole("button", { name: /Healing Word.*bonus action/ }).click();
  await expect(actions.getByRole("combobox", { name: "Spell", exact: true })).toHaveValue("healing_word");
  await expect(actions.getByRole("button", { name: "Cast spell", exact: true })).toBeDisabled();
  await aid.click();
  const before = await state();
  const rio = before.characters.find(c => c.name === "Rio")!;
  expect(rio.hp).toBe(0);
  await actions.getByLabel(/Potion recipient/).selectOption(rio.id);
  await actions.getByRole("button", { name: /Give potion to Rio/ }).click();
  await expect.poll(async () => (await state()).characters.find(c => c.id === rio.id)?.hp).toBeGreaterThan(0);
  expect((await state()).characters.find(c => c.name === "Ada")?.supplies?.healingPotions).toBe(0);
});

test("ranged aid works when the dying hero is too far for Medicine or a potion", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero, [patient]) => {
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 40 }] };
    for (const c of combat.combatants) c.zoneId = c.id === hero.id ? "near" : "far";
    hero.supplies!.healingPotions = 1;
    const fallen = combat.combatants.find(c => c.id === patient.id)!;
    fallen.hp = patient.hp = 0;
    fallen.life = patient.life = { status: "dying", successes: 0, failures: 1 };
    fallen.conditions.push("unconscious");
  }, 300, "ogre", true, "healing_word");
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Heal & aid", exact: true }).click();
  await expect(actions.getByRole("button", { name: "Open movement" })).toBeVisible();
  await expect(actions.getByRole("button", { name: /Stabilize Rio/ })).toHaveCount(0);
  await expect(actions.getByLabel(/Potion recipient/)).toHaveCount(0);
  await expect(actions.getByRole("button", { name: /Help an attack/ })).toBeDisabled();
  await actions.getByRole("button", { name: /Healing Word.*bonus action/ }).click();
  await actions.getByRole("button", { name: "Target Rio (ally)" }).click();
  await actions.getByRole("button", { name: "Cast spell", exact: true }).click();
  await expect.poll(async () => (await state()).characters.find(c => c.name === "Rio")?.hp).toBeGreaterThan(0);
  expect((await state()).combat?.turn?.bonusSpell).toBe(true);
});

test("aid lets a paladin heal a wounded ally and keeps Help aimed at enemies", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", (combat, _, [patient]) => {
    combat.combatants.find(actor => actor.id === patient.id)!.hp = patient.hp = 1;
  }, 300, "ogre", true);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Heal & aid", exact: true }).click();
  await expect(actions.getByRole("button", { name: /Stabilize Rio/ })).toHaveCount(0);
  await actions.getByRole("button", { name: /Help an attack/ }).click();
  await expect(actions.getByRole("group", { name: "Turn controls" })).toContainText("Ogre");
  await expect(actions.getByLabel("Target", { exact: true }).locator("option")).not.toContainText(["Rio"]);
  await actions.getByRole("button", { name: "Back to aid options" }).click();
  const rio = (await state()).characters.find(c => c.name === "Rio")!;
  await actions.getByLabel("Wounded hero").selectOption(rio.id);
  await actions.getByLabel("HP to restore").fill("2");
  await actions.getByRole("button", { name: "Lay on Hands", exact: true }).click();
  await expect.poll(async () => (await state()).characters.find(c => c.id === rio.id)?.hp).toBe(3);
});

test("the roster shows attack Help from a teammate and clears it when used", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", (combat, _, [ally]) => {
    combat.combatants.find(actor => actor.kind === "monster")!.helpedBy = [ally.id];
  }, 300, "bandit", true);
  const actions = page.getByRole("form", { name: "Combat actions" });
  const help = actions.getByText("Help on next attack", { exact: true });
  await expect(help).toBeVisible();
  const attack = page.waitForResponse(r => r.url().endsWith("/api/table/combat/actions"));
  await actions.getByRole("button", { name: "Roll attack", exact: true }).click();
  expect((await attack).ok()).toBe(true);
  if ((await state()).combat?.turn?.pendingAttack) {
    await page.getByRole("button", { name: "Roll damage", exact: true }).click();
  }
  await expect.poll(async () => (await state()).combat?.combatants.find(c => c.kind === "monster")?.helpedBy).toBeUndefined();
  await expect(help).toHaveCount(0);
});

test("a medic can spend inspiration on a saved stabilization check", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", (combat, hero, [patient]) => {
    const medic = combat.combatants.find(actor => actor.id === hero.id)!;
    const fallen = combat.combatants.find(actor => actor.id === patient.id)!;
    fallen.hp = patient.hp = 0;
    fallen.life = patient.life = { status: "dying", successes: 1, failures: 2 };
    fallen.conditions.push("unconscious");
    medic.inspiration = { sides: 6, expiresRound: 101 };
    combat.turn!.action = "other";
    combat.pendingReaction = { kind: "check-inspiration", id: "medicine-roll", attackerId: hero.id, targetId: hero.id,
      patientId: patient.id, skill: "medicine", budget: "action",
      roll: { natural: 4, modifier: 5, total: 9, mode: "normal", discarded: null } };
  }, 300, "ogre", true);
  await expect(page.getByText(/Medicine roll: 9/)).toBeVisible();
  await page.getByRole("button", { name: "Spend inspiration (d6)" }).click();
  await expect.poll(async () => (await state()).characters.find(hero => hero.name === "Rio")?.life?.status).toBe("stable");
});

test("an inspired death save survives reload and a natural 20 keeps the hero's turn", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", (combat, hero) => {
    const actor = combat.combatants.find(candidate => candidate.kind === "pc")!;
    actor.hp = hero.hp = 0;
    actor.life = hero.life = { status: "dying", successes: 0, failures: 2 };
    actor.conditions.push("unconscious");
    actor.inspiration = { sides: 6, expiresRound: 101 };
    combat.pendingReaction = { kind: "death-save-inspiration", id: "death-roll", attackerId: hero.id, targetId: hero.id,
      auraBonus: 0, spellBonus: 0, roll: { natural: 20, modifier: 0, total: 20, mode: "normal", discarded: null } };
  });
  await expect(page.getByText(/Death save: 20 \(natural 20\)/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Keep the die" }).click();
  await expect.poll(async () => (await state()).characters[0].hp).toBe(1);
  const after = await state();
  expect(after.turn.activeCombatantId).toBe(after.characters[0].id);
  expect(after.combat!.combatants.find(actor => actor.kind === "pc")!.inspiration?.sides).toBe(6);
});

test("a saved Search lets the player keep inspiration without refunding the action", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", combat => {
    const hero = combat.combatants.find(actor => actor.kind === "pc")!;
    hero.inspiration = { sides: 6, expiresRound: 101 };
    combat.turn!.action = "other";
    combat.pendingReaction = { kind: "check-inspiration", id: "search-roll", attackerId: hero.id, targetId: hero.id,
      skill: "perception", budget: "action", roll: { natural: 9, modifier: 1, total: 10, mode: "normal", discarded: null } };
  });
  await expect(page.getByText(/Perception roll: 10/)).toBeVisible();
  await page.getByRole("button", { name: "Keep the die" }).click();
  await expect.poll(async () => (await state()).combat?.pendingReaction).toBeUndefined();
  const after = (await state()).combat!;
  expect(after.turn?.action).toBe("other");
  expect(after.combatants.find(actor => actor.kind === "pc")!.inspiration?.sides).toBe(6);
});

test("a level 3 druid chooses the coast and keeps its bonus spells after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A seaside temple", tone: "heroic", levelRange: { min: 3, max: 3 } },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Vale" },
  }));
  await json(await request.post("/api/table/characters", { headers: { authorization: `Bearer ${player.token}` },
    data: { name: "Vale", className: "druid", ancestry: "Human" } }));
  await json(await request.patch("/api/table/session", { headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" } }));
  await openTable(page, player);
  await page.getByRole("tab", { name: "Character" }).click();
  await page.getByText("Inventory, supplies and short rest", { exact: true }).click();
  await page.getByText("Circle of the Land", { exact: true }).click();
  await page.getByLabel("Terrain").selectOption("coast");
  await page.getByLabel("Bonus cantrip").selectOption("guidance");
  await page.getByRole("button", { name: "Choose Circle of the Land" }).click();
  await expect(page.getByText("Always prepared: Mirror Image, Misty Step.")).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  await expect(page.locator(".sheet").getByRole("button", { name: "About Misty Step", exact: true })).toBeVisible();
  await expect(page.locator(".sheet").getByRole("button", { name: "About Guidance", exact: true })).toBeVisible();
});

test("a level 3 warlock chooses Tome cantrips and sees them on the sheet after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined library", tone: "heroic", levelRange: { min: 3, max: 3 } },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Vale" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", { headers, data: { name: "Vale", className: "warlock", ancestry: "Human" } }));
  await json(await request.patch("/api/table/session", { headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" } }));
  await openTable(page, player);
  await page.getByRole("tab", { name: "Character" }).click();
  await page.getByText("Inventory, supplies and short rest", { exact: true }).click();
  await page.getByText("Warlock · Patron and invocations", { exact: true }).click();
  const save = page.getByRole("button", { name: "Choose Pact of the Tome permanently" });
  await expect(save).toBeDisabled();
  const picks = ["guidance", "fire_bolt", "shillelagh"];
  for (const [index, key] of picks.entries()) await page.getByLabel(`Tome cantrip ${index + 1}`).selectOption(key);
  await expect(page.getByLabel("Tome cantrip 2").locator("option[value=guidance][disabled]")).toHaveCount(1);
  await save.click();
  await expect(save).toBeHidden();
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  for (const name of ["Guidance", "Fire Bolt", "Shillelagh", "Eldritch Blast"]) {
    await expect(page.locator(".sheet").getByRole("button", { name: `About ${name}`, exact: true })).toBeVisible();
  }
});

test("a level 3 warlock learns two invocations and sees the extended spell range after reload", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A mountain temple", tone: "heroic", levelRange: { min: 3, max: 3 } },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", { headers, data: { name: "Ada", className: "warlock", ancestry: "Human" } }));
  await json(await request.patch("/api/table/session", { headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" } }));
  await openTable(page, player);
  await page.getByRole("tab", { name: "Character" }).click();
  await page.getByText("Inventory, supplies and short rest", { exact: true }).click();
  await page.getByText("Warlock · Patron and invocations", { exact: true }).click();
  for (const name of ["Agonizing Blast", "Eldritch Spear"]) {
    const button = page.getByRole("button", { name: `Learn ${name}` });
    await button.click();
    await expect(button).toBeHidden();
  }
  await expect(page.getByText("Eldritch Invocations · 2/2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Learn Beguiling Influence" })).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "Character" }).click();
  const sheet = page.locator(".sheet");
  await sheet.getByRole("button", { name: "About Eldritch Blast", exact: true }).click();
  await expect(sheet.getByText(/Range: 300 feet/)).toBeVisible();
});

test("a warlock can keep inspiration for the last beam and spend it after reloading", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "warlock", combat => {
    const hero = combat.combatants.find(actor => actor.kind === "pc")!;
    const enemy = combat.combatants.find(actor => actor.kind === "monster")!;
    hero.inspiration = { sides: 8, expiresRound: 101 };
    combat.turn!.action = "cantrip";
    combat.pendingReaction = { kind: "ray-inspiration", id: "first-beam", attackerId: hero.id, targetId: hero.id,
      cast: { spell: "eldritch_blast", slotLevel: 0, targetIds: [enemy.id, enemy.id] },
      attack: { natural: 11, modifier: 6, total: 17, mode: "normal", discarded: null } };
  }, 6500);
  await page.getByRole("button", { name: "Keep the die" }).click();
  await expect(page.getByText(/Eldritch Blast against .*Final attack/)).toBeVisible();
  const saved = (await state()).combat!;
  await page.reload();
  const spend = page.getByRole("button", { name: "Spend inspiration (d8)" });
  await expect(spend).toBeVisible();
  expect((await state()).combat!.pendingReaction).toEqual(saved.pendingReaction);
  await spend.click();
  await expect.poll(async () => (await state()).combat?.pendingReaction).toBeUndefined();
  expect((await state()).combat!.combatants.find(actor => actor.kind === "pc")!.inspiration).toBeUndefined();
});

test("a cleric can spend inspiration on a saved spell attack before rolling damage", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "cleric", combat => {
    combat.combatants.find(actor => actor.kind === "pc")!.inspiration = { sides: 6, expiresRound: 100 };
    combat.turn!.pendingAttack = { id: "inspired-bolt", spell: { key: "guiding_bolt", slotLevel: 1 },
      targetId: combat.combatants.find(actor => actor.kind === "monster")!.id,
      attack: { natural: 10, modifier: 5, total: 15, mode: "normal", discarded: null } };
  });
  await expect(page.getByText("Guiding Bolt roll: 15.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Spend inspiration" }).click();
  await expect.poll(async () => (await state()).combat?.turn?.pendingAttack?.damage?.expression).toBe("4d6");
  const attack = (await state()).combat!.turn!.pendingAttack!;
  expect(attack.attack.natural).toBe(10);
  expect(attack.attack.total).toBeGreaterThan(15);
});

test("a monk can reload after catching a missile and decline the ki attack", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "monk", combat => {
    const monk = combat.combatants.find(actor => actor.kind === "pc")!;
    combat.turnIndex = combat.combatants.findIndex(actor => actor.kind === "monster");
    const enemy = combat.combatants[combat.turnIndex];
    enemy.surprised = undefined;
    combat.pendingReaction = { kind: "deflect-missiles", id: "incoming-bolt", ranged: true,
      targetId: monk.id, attackerId: enemy.id, targetAc: monk.ac,
      attack: { natural: 19, modifier: 3, total: 22, discarded: null, mode: "normal" } };
  }, 64000, "bandit");
  await page.getByRole("button", { name: "Deflect Missiles", exact: true }).click();
  const send = page.getByRole("button", { name: /^Return missile .*1 ki/ });
  await expect(send).toBeVisible();
  const saved = (await state()).combat!.pendingReaction;
  await page.reload();
  await expect(send).toBeVisible();
  expect((await state()).combat!.pendingReaction).toEqual(saved);
  await page.getByRole("region", { name: "Deflect Missiles" }).getByRole("button", { name: "Pass" }).click();
  await expect(send).toHaveCount(0);
  expect((await state()).characters[0].supplies?.kiSpent ?? 0).toBe(0);
});

test("a Berserker can answer a saved Retaliation once without spending the turn's action", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "barbarian", combat => {
    combat.pendingReaction = { kind: "retaliation", id: "saved-retaliation",
      targetId: combat.combatants.find(actor => actor.kind === "pc")!.id,
      attackerId: combat.combatants.find(actor => actor.kind === "monster")!.id };
  }, 140000);
  const action = page.getByRole("button", { name: "Retaliate", exact: true });
  await expect(action).toBeVisible();
  await page.reload();
  await action.click();
  await expect(action).toHaveCount(0);
  const after = (await state()).combat!;
  expect(after.combatants.find(actor => actor.kind === "pc")?.reactionSpent).toBe(true);
  expect(after.pendingReaction).toBeUndefined();
  expect(after.turn?.weaponAttacks ?? 0).toBe(0);
  await page.reload();
  await expect(page.getByLabel("Party status")).toBeVisible();
  await expect(action).toHaveCount(0);
});

test("a Berserker can use Intimidating Presence without raging and keeps the result on reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "barbarian", () => {}, 64000);
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  const action = page.getByRole("button", { name: /^Intimidating Presence · Ogre/ });
  await action.click();
  await expect(action).toHaveCount(0);
  const effect = async () => (await state()).combat?.combatants.find(actor => actor.kind === "monster")?.intimidatingPresence;
  const saved = await effect();
  expect(saved).toHaveLength(1);
  await page.reload();
  await expect(page.getByLabel("Party status")).toBeVisible();
  expect(await effect()).toEqual(saved);
  expect((await state()).characters[0].supplies?.rageSpent ?? 0).toBe(0);
});

test("a restored Frenzy offers a melee bonus attack on a later turn", async ({ page, request }) => {
  await openSavedCombat(page, request, "barbarian", combat => {
    combat.round = 2;
    combat.combatants.find(actor => actor.kind === "pc")!.rage = { expiresRound: 11, frenzyFromRound: 2 };
  }, 64000);
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Bonus actions", exact: true }).click();
  await page.getByRole("combobox", { name: "Bonus spell or strike" }).selectOption("frenzy");
  await expect(page.getByRole("button", { name: "Roll attack", exact: true }).last()).toBeEnabled();
});

test("Frenzy is opt-in and retains its start round on reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "barbarian", () => {}, 64000);
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  const choice = page.getByRole("checkbox", { name: /Frenzy.*Exhaustion rises to 1/ });
  await expect(choice).not.toBeChecked();
  await choice.check();
  await page.getByRole("button", { name: /^Rage \(bonus action/ }).click();
  const status = page.getByLabel("Party status").getByText("Frenzied Rage", { exact: true });
  await expect(status).toBeVisible();
  await page.reload();
  await expect(status).toBeVisible();
  const combat = (await state()).combat!;
  expect(combat.combatants.find(actor => actor.kind === "pc")?.rage?.frenzyFromRound).toBe(combat.round + 1);
});

test("a barbarian authorizes Relentless Rage for one rage and retains the choice after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "barbarian", () => {}, 85000);
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Attempt Relentless Rage.*DC 10/ })).toBeChecked();
  await page.getByRole("button", { name: /^Rage \(bonus action/ }).click();
  const status = page.getByLabel("Party status").getByText("Relentless Rage enabled", { exact: true });
  await expect(status).toBeVisible();
  await page.reload();
  await expect(status).toBeVisible();
  expect((await state()).characters[0].supplies?.rageSpent).toBe(1);
});

for (const mode of ["volley", "whirlwind"] as const) {
test(`a Hunter continues ${mode} against a different enemy after reload`, async ({ page, request }) => {
  const melee = mode === "whirlwind";
  const state = await openSavedCombat(page, request, "ranger", (combat, hero) => {
    if (melee) {
      hero.martialTraining!.multiattack = mode;
      hero.supplies!.equipment!.weapon = "shortsword";
    }
    combat.layout = { partyStart: "near", enemyStart: "far", zones: [{ id: "near", name: "Near", exit: true }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: melee ? 5 : 40 }] };
    for (const actor of combat.combatants) actor.zoneId = actor.kind === "monster" ? "far" : "near";
    const enemy = combat.combatants.find(actor => actor.kind === "monster")!;
    combat.combatants.push({ ...enemy, id: "second-ogre", name: "Second ogre" });
  }, 85000);
  const center = page.getByRole("combobox", { name: "Hunter Multiattack" });
  const whirlwind = page.getByRole("checkbox", { name: /Whirlwind Attack/ });
  if (melee) await whirlwind.check();
  else await center.selectOption("far");
  const fire = async (count: number) => {
    const response = page.waitForResponse(r => r.url().endsWith("/api/table/combat/actions") && r.request().postDataJSON()?.kind === "attack");
    await page.getByRole("form", { name: "Combat actions" }).getByRole("button", { name: "Roll attack", exact: true }).click();
    expect((await response).ok()).toBe(true);
    if ((await state()).combat?.turn?.pendingAttack) await page.getByRole("button", { name: "Roll damage", exact: true }).click();
    await expect.poll(async () => (await state()).combat?.turn?.[mode]?.targetIds.length).toBe(count);
  };
  await fire(1);
  await page.reload();
  if (melee) await expect(whirlwind).toBeChecked();
  else await expect(center).toHaveValue("far");
  await fire(2);
  expect((await state()).characters[0].supplies?.fired?.arrow ?? 0).toBe(melee ? 0 : 2);
});
}

test("a missed rescue leaves a battle victory and a way to continue",async({page,request})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"Harbor",tone:"heroic"}}));
  const headers={authorization:`Bearer ${host.token}`};
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  const backup=await json<Record<string,unknown>>(await request.get("/api/table/export",{headers}));
  const messages=[{id:"late",campaignId:host.state.campaign.id,role:"assistant",authorId:null,
    authorName:"Dungeon Master",content:"**Victory.** No enemies remain in the fight.",createdAt:new Date().toISOString(),
    toolEvents:[{name:"encounter_aftermath",input:{},result:{outcome:"victory",downedHeroes:[],
      mission:{subject:"Save the ferry",result:"lost"}}}]}];
  const copy=await json<SessionResponse>(await request.post("/api/campaigns/import",{data:{...backup,messages}}));
  const player=await json<SessionResponse>(await request.post("/api/join",{data:{name:"Ada",code:copy.state.campaign.joinCode}}));
  await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
    data:{name:"Ada",className:"fighter",ancestry:"Human"}}));
  await openTable(page,player);
  const panel=page.getByRole("region",{name:"Encounter aftermath"});
  await expect(panel.getByRole("heading",{name:"Battle won · The story continues"})).toBeVisible();
  await expect(panel).toContainText("Your next decision:");
  await expect(panel).toContainText("Save the ferry: Too late for the rescue.");
  await panel.getByRole("button",{name:"Continue the story"}).click();
  await expect(panel).toHaveCount(0);
});

test("a rescue action survives import and reload and costs the hero an action", async ({page,request})=>{
  const state=await openSavedCombat(page,request,"paladin",combat=>{
    const layout=encounterLayout("close-quarters");
    for(const actor of combat.combatants) actor.zoneId=layout.partyStart;
    layout.tasks=[{id:"pump",kind:"use-object",name:"Prime the pump",zoneId:layout.partyStart}];
    layout.mission={goal:"Save the ferry",byRound:4,taskIds:["pump"]};
    combat.layout=layout;
  });
  await page.getByRole("button",{name:/Save the ferry · Round/}).click();
  await page.getByRole("button",{name:/Use Object: Prime the pump/}).click();
  await expect.poll(async()=> (await state()).combat?.layout?.tasks?.[0].completed).toBe(true);
  await page.reload();
  await expect(page.getByText("Save the ferry · 1/1 tasks")).toBeVisible();
  const saved=await state();
  expect(saved.combat?.turn?.action).toBe("other");
  expect(saved.combat?.layout?.tasks?.[0].rescue?.actorId).toBe(saved.characters[0].id);
});

test("a Thief swaps to a bow with Fast Hands and keeps the Attack action after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "rogue", () => {}, 900);
  await page.getByText(/^Change weapons ·/).click();
  await page.getByRole("button", { name: /Draw Shortbow · Fast Hands/ }).click();
  await expect.poll(async () => (await state()).combat?.turn?.bonusActionUsed).toBe(true);
  await page.reload();
  await expect(page.getByText("Change weapons · free interaction used")).toBeVisible();
  const after = await state();
  expect(after.combat?.turn?.action).toBeNull();
  expect(after.characters[0].supplies?.equipment?.weapon).toBe("shortbow");
  expect(after.characters[0].martialTraining?.archetype).toBe("thief");
});

test("a paladin stows for free and draws a javelin after reload using the action", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", () => {});
  const open = async () => {
    await page.getByRole("button", { name: "All actions", exact: true }).click();
    await page.getByText(/^Change weapons ·/).click();
  };
  await open();
  await page.getByRole("button", { name: /^Stow Longsword.* · free$/ }).click();
  await expect(page.getByText("Change weapons · free interaction used")).toBeVisible();
  expect((await state()).combat?.turn?.action).toBeNull();
  await page.reload();
  await open();
  await page.getByRole("button", { name: "Draw Javelin · action", exact: true }).click();
  await expect.poll(async () => (await state()).characters[0].supplies?.equipment?.weapon).toBe("javelin");
  expect((await state()).combat?.turn).toMatchObject({ action: "other", objectInteractionUsed: true });
});

for (const ability of ["Divine Sense", "Holy Nimbus"]) {
  test(`a paladin retains ${ability} after reloading combat`, async ({ page, request }) => {
    const sense = ability === "Divine Sense";
    const state = await openSavedCombat(page, request, "paladin", () => {}, sense ? 300 : 355000);
    await page.getByRole("button", { name: "All actions", exact: true }).click();
    await page.getByRole("button", { name: "Class abilities", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${ability} `) }).click();
    const active = sense
      ? page.getByRole("region", { name: "Party status" }).getByRole("status").filter({ hasText: /^Divine Sense:/ })
      : page.getByText("Holy Nimbus", { exact: true }).first();
    await expect(active).toBeVisible();
    await page.reload();
    await expect(active).toBeVisible();
    const supplies = (await state()).characters[0].supplies;
    expect(sense ? supplies?.divineSenseSpent : supplies?.holyNimbusSpent).toBe(sense ? 1 : true);
  });
}

test("a paladin can end a selected spell with Cleansing Touch", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", combat => {
    combat.combatants.find(actor => actor.kind === "pc")!.deathWardExpiresRound = 100;
  }, 140000);
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  await page.getByRole("button", { name: "End Death Ward on Ada" }).click();
  await expect.poll(async () => (await state()).characters[0].supplies?.cleansingTouchSpent).toBe(1);
  expect((await state()).combat?.combatants.find(actor => actor.kind === "pc")?.deathWardExpiresRound).toBeUndefined();
});

test("a paladin cures two conditions at full HP with one Lay on Hands action", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "paladin", combat => {
    combat.combatants.find(actor => actor.kind === "pc")!.conditions.push("diseased", "poisoned");
  });
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  await page.getByRole("checkbox", { name: "Poison", exact: true }).check();
  await page.getByRole("checkbox", { name: "Disease", exact: true }).check();
  await page.getByRole("button", { name: "Cure with Lay on Hands (10 points)" }).click();
  await expect.poll(async () => (await state()).characters[0].supplies?.layOnHandsSpent).toBe(10);
  await page.reload();
  expect((await state()).combat?.combatants.find(actor => actor.kind === "pc")?.conditions).toEqual([]);
});

test("a monk pays for Quivering Palm on a saved hit and can dismiss it after reload", async ({ page, request }) => {
  const state = await openSavedCombat(page, request, "monk", combat => {
    combat.turn!.pendingAttack = {
      id: "saved-hit", targetId: combat.combatants.find(({ kind }) => kind === "monster")!.id,
      attack: { natural: 18, discarded: null, modifier: 9, total: 27, mode: "normal" },
      monkStrike: "unarmed", damage: { expression: "1d10+3", critical: false },
    };
  });
  await page.getByRole("checkbox", { name: /Quivering Palm/ }).check();
  await page.getByRole("button", { name: "Roll damage", exact: true }).click();
  await expect.poll(async () => (await state()).characters[0].supplies?.kiSpent).toBe(3);
  await page.reload();
  await page.getByRole("button", { name: "All actions", exact: true }).click();
  await page.getByRole("button", { name: "Class abilities", exact: true }).click();
  await expect(page.getByRole("button", { name: /Trigger Quivering Palm/ })).toBeDisabled();
  await page.getByRole("button", { name: /End Quivering Palm harmlessly/ }).click();
  await expect.poll(async () => (await state()).combat?.combatants.some(({ quiveringPalm }) => !!quiveringPalm)).toBe(false);
  expect((await state()).characters[0].supplies?.kiSpent).toBe(3);
});

test("a host confirms a fall and the monk reacts after reload without replaying the landing", async ({ page, browser, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined tower", tone: "heroic" },
  }));
  const monk = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${monk.token}` }, data: { name: "Ada", className: "monk", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers, data: { status: "active" } }));
  await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers, data: { amount: 2700 } }));
  await json(await request.post("/api/table/combat/start", {
    headers, data: { monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  const state = async () => json<TableState>(await request.get("/api/table", { headers }));
  await expect.poll(async () => (await state()).turn.activeCombatantId).toBe(hero.id);
  const before = await state();
  const player = await browser.newPage();
  try {
    await Promise.all([openTable(page, host), openTable(player, monk)]);
    await page.getByText("Resolve a fall", { exact: true }).click();
    await page.getByLabel("Ada · fall distance (ft)").fill("30");
    const confirmation = page.waitForRequest((req) => req.url().endsWith("/combat/falls"));
    await page.getByRole("button", { name: "Confirm fall" }).click();
    const data = (await confirmation).postDataJSON();
    const slow = player.getByRole("button", { name: "Use Slow Fall" });
    await expect(slow).toBeVisible();
    await player.reload();
    await slow.click();
    await expect(slow).toBeHidden();
    expect((await request.post("/api/table/combat/falls", { headers, data })).status()).toBe(409);
    const after = await state();
    expect(after.characters[0].hp).toBe(before.characters[0].hp);
    expect(after.combat?.combatants.find(({ id }) => id === hero.id)?.reactionSpent).toBe(true);
  } finally {
    await player.close();
  }
});

for (const trigger of ["custom", "turn start", "range crossing", "teleport arrival", "spell completion", "weapon attack"]) test(`a player can answer a ${trigger} Ready trigger after reloading`, async ({ page, request }) => {
  const automatic = trigger !== "custom";
  const onEntry = trigger === "range crossing" || trigger === "teleport arrival";
  const onSpell = trigger === "spell completion";
  const onAttack = trigger === "weapon attack";
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined arena", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: onSpell ? "wizard" : "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  if (onSpell || onAttack) {
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers: hostHeaders, data: { amount: 6500 } }));
  }
  if (onSpell) {
    await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, { headers, data: { spells: ["shield"] } }));
  }
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "open-approach", monsters: [{
        kind: onSpell ? "night_hag" : onAttack ? "scout" : trigger === "teleport arrival" ? "blink_dog" : onEntry ? "wolf" : "ogre", count: 1,
      }],
      surprise: { heroIds: [], monsterIndices: [0] },
    },
  }));
  const table = async () => json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  const endTurn = async (turnId: string) => json(await request.post("/api/table/combat/actions", {
    headers, data: { kind: "end-turn", turnId },
  }));
  if (automatic) {
    await expect.poll(async () => (await table()).turn.activeCombatantId).toBe(hero.id);
    const current = await table();
    if (current.combat?.combatants.some(({ kind, surprised }) => kind === "monster" && surprised)) {
      const turnId = current.combat.turn!.id;
      await endTurn(turnId);
      await expect.poll(async () => {
        const next = await table();
        return next.turn.activeCombatantId === hero.id && next.combat?.turn?.id !== turnId;
      }).toBe(true);
    }
  }
  await openTable(page, player);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Defense & movement", exact: true }).click();
  await actions.locator("summary").filter({ hasText: /^Ready movement$/ }).click();
  if (automatic) await actions.getByLabel("Ready trigger timing").selectOption(onSpell ? "spell:60" : onAttack ? "attack:60" : onEntry ? "enter:30" : "60");
  else await actions.getByLabel("Perceivable trigger").fill("The drawbridge falls");
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/actions"));
  await actions.getByRole("button", { name: "Ready movement", exact: true }).click();
  expect((await saved).ok()).toBe(true);
  if (automatic) await endTurn((await table()).combat!.turn!.id);
  else await json(await request.post("/api/table/combat/ready-trigger", { headers: hostHeaders, data: { targetId: hero.id } }));
  if (onSpell) {
    const shield = page.getByRole("region", { name: "Shield reaction" });
    await expect(shield).toContainText("with Magic Missile");
    await expect(page.getByRole("region", { name: "Readied movement" })).toHaveCount(0);
    const answered = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/reactions"));
    await shield.getByRole("button", { name: "Pass", exact: true }).click();
    expect((await answered).ok()).toBe(true);
  }
  await page.reload();
  const prompt = page.getByRole("region", { name: "Readied movement" });
  const expected = onEntry ? "A visible enemy moves within 30 feet"
    : onSpell ? "A visible enemy finishes casting a spell within 60 feet"
      : onAttack ? "A visible enemy finishes a weapon attack within 60 feet"
      : automatic ? "A visible enemy starts its turn within 60 feet" : "The drawbridge falls";
  await expect(prompt).toContainText(expected);
  if (onSpell) await expect(prompt).toContainText(/night hag finished casting a spell/i);
  if (onAttack) await expect(prompt).toContainText(/scout finished a weapon attack/i);
  if (trigger === "teleport arrival") {
    await expect(prompt).toContainText(/blink dog moved into range/i);
    const passed = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/reactions"));
    await prompt.getByRole("button", { name: "Pass", exact: true }).click();
    expect((await passed).ok()).toBe(true);
    await expect(prompt).toHaveCount(0);
    return;
  }
  const destination = prompt.getByLabel("Destination for readied movement");
  await destination.selectOption("exit");
  await destination.selectOption("party");
  await expect(destination.locator('option[value="middle"]')).toHaveCount(0);
  await destination.selectOption("exit");
  await expect(destination).toBeDisabled();
  const moved = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/reactions"));
  await prompt.getByRole("button", { name: "Move as a reaction" }).click();
  expect((await moved).ok()).toBe(true);
  await expect(prompt).toHaveCount(0);
  const after = await json<TableState>(await request.get("/api/table", { headers }));
  const mover = after.combat?.combatants.find(({ id }) => id === hero.id);
  expect(mover?.zoneId).toBe("exit");
  if (!automatic) {
    expect(mover?.reactionSpent).toBe(true);
    expect(after.combat?.turn?.movementSpent ?? 0).toBe(0);
  }
});

for (const example of [
  { spell: "acid_arrow", label: "Acid Arrow", className: "wizard", target: "ogre" },
  { spell: "cure_wounds", label: "Cure Wounds", className: "cleric", target: "self" },
  { spell: "magic_missile", label: "Magic Missile", className: "wizard", target: "darts" },
]) test(`a player can hold and release readied ${example.label} after reloading`, async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A wizard's training ground", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const hero = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: example.className, ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers: hostHeaders, data: { amount: 900 } }));
  await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, { headers, data: { spells: [example.spell] } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "open-approach", monsters: [{ kind: "ogre", count: example.target === "darts" ? 2 : 1 }],
      surprise: { heroIds: [], monsterIndices: example.target === "darts" ? [0, 1] : [0] },
    },
  }));
  const table = async () => json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  await openTable(page, player);
  const actions = page.getByRole("form", { name: "Combat actions" });
  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  await actions.getByRole("combobox", { name: "Spell", exact: true }).selectOption(example.spell);
  await actions.locator("summary").filter({ hasText: /^Ready selected spell$/ }).click();
  await actions.getByLabel("Perceivable trigger").fill("The ogre approaches");
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/actions"));
  await actions.getByRole("button", { name: `Ready ${example.label}`, exact: true }).click();
  expect((await saved).ok()).toBe(true);
  const before = await table();
  const [ogre, secondOgre] = before.combat!.combatants.filter(({ kind }) => kind === "monster");
  const expectedSlots = example.target === "ogre" ? [0, 1] : [1];
  expect(before.characters.find(({ id }) => id === hero.id)?.slotsUsed).toEqual(expectedSlots);
  await json(await request.post("/api/table/combat/ready-trigger", { headers: hostHeaders, data: { targetId: hero.id } }));
  await page.reload();
  const prompt = page.getByRole("region", { name: "Readied spell" });
  await expect(prompt).toContainText("The ogre approaches");
  const release = prompt.getByRole("button", { name: `Release ${example.label}` });
  if (example.target === "darts") {
    await prompt.getByRole("combobox", { name: "Dart 1" }).selectOption(ogre.id);
    await expect(release).toBeDisabled();
    await prompt.getByRole("combobox", { name: "Dart 2" }).selectOption(secondOgre.id);
    await prompt.getByRole("combobox", { name: "Dart 3" }).selectOption(ogre.id);
  } else {
    await prompt.getByLabel("Target for readied spell").selectOption(example.target === "self" ? hero.id : ogre.id);
  }
  const released = page.waitForResponse((response) => response.url().endsWith("/api/table/combat/reactions"));
  await release.click();
  expect((await released).ok()).toBe(true);
  await expect(prompt).toHaveCount(0);
  const after = await table();
  if (example.target !== "self") expect(after.combat?.combatants.find(({ id }) => id === ogre.id)?.hp).toBeLessThan(ogre.hp);
  if (example.target === "darts") expect(after.combat?.combatants.find(({ id }) => id === secondOgre.id)?.hp).toBeLessThan(secondOgre.hp);
  const caster = after.combat?.combatants.find(({ id }) => id === hero.id);
  expect(caster?.reactionSpent).toBe(true);
  expect(caster?.concentration).toBeUndefined();
  expect(after.characters.find(({ id }) => id === hero.id)?.slotsUsed).toEqual(expectedSlots);
});

test("both players can answer a Counterspell chain after reloading", async ({ page, browser, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A wizard's training ground", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  const wizards = await Promise.all(["Ada", "Bri"].map(async (name) => {
    const player = await json<SessionResponse>(await request.post("/api/join", {
      data: { name, code: host.state.campaign.joinCode },
    }));
    const headers = { authorization: `Bearer ${player.token}` };
    const hero = await json<Character>(await request.post("/api/table/characters", {
      headers, data: { name, className: "wizard", ancestry: "Human" },
    }));
    await json(await request.post(`/api/table/characters/${hero.id}/xp`, { headers: hostHeaders, data: { amount: 6500 } }));
    await json(await request.post(`/api/table/characters/${hero.id}/prepared-spells`, {
      headers, data: { spells: ["counterspell"], cantrips: ["fire_bolt"] },
    }));
    return { player, headers, hero };
  }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders,
    data: { layout: "open-approach", monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [], monsterIndices: [0] } },
  }));
  const table = async () => json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  await expect.poll(async () => {
    const { turn } = await table();
    return turn.mode === "combat" && wizards.some(({ hero }) => hero.id === turn.activeCombatantId);
  }).toBe(true);
  const initial = await table();
  const caster = wizards.find(({ hero }) => hero.id === initial.turn.activeCombatantId)!;
  const counter = wizards.find((entry) => entry !== caster)!;
  const ogre = initial.combat!.combatants.find(({ kind }) => kind === "monster")!;
  await json(await request.post("/api/table/combat/actions", {
    headers: caster.headers,
    data: { kind: "spell", spell: "fire_bolt", turnId: initial.combat!.turn!.id, targetId: ogre.id },
  }));
  await openTable(page, counter.player);
  const panel = page.getByRole("region", { name: "Counterspell reaction" });
  await expect(panel).toContainText(`${caster.hero.name} is casting Fire Bolt`);
  await page.reload();
  const response = page.waitForResponse((result) => result.url().endsWith("/api/table/combat/reactions"));
  await panel.getByRole("button", { name: "Cast Counterspell" }).click();
  expect((await response).ok()).toBe(true);
  const casterPage = await browser.newPage();
  try {
    await openTable(casterPage, caster.player);
    const reply = casterPage.getByRole("region", { name: "Counterspell reaction" });
    await expect(reply).toContainText(`${counter.hero.name} is casting Counterspell`);
    await casterPage.reload();
    const passed = casterPage.waitForResponse((result) => result.url().endsWith("/api/table/combat/reactions"));
    await reply.getByRole("button", { name: "Pass" }).click();
    expect((await passed).ok()).toBe(true);
    await expect(reply).toHaveCount(0);
  } finally {
    await casterPage.close();
  }
  const after = await table();
  expect(after.combat?.turn?.action).toBe("cantrip");
  expect(after.characters.find(({ id }) => id === counter.hero.id)?.slotsUsed).toEqual([0, 0, 1]);
  expect(after.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed).toEqual([]);
  expect(after.combat?.combatants.find(({ id }) => id === ogre.id)?.hp).toBe(ogre.hp);
});

test("offensive spells default to the closest eligible enemy and allow an override", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A flooded crossing", tone: "heroic" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Ada" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const wizard = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Ada", className: "wizard", ancestry: "Human" },
  }));
  await json(await request.post(`/api/table/characters/${wizard.id}/prepared-spells`, {
    headers, data: { spells: ["magic_missile"], cantrips: ["fire_bolt"] },
  }));
  await openTable(page, player);
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: {
      layout: "flooded-crossing",
      monsters: [{ kind: "goblin", count: 1 }, { kind: "quipper", count: 1 }],
      surprise: { heroIds: [], monsterIndices: [0, 1] },
    },
  }));
  const state = await json<TableState>(await request.get("/api/table", { headers }));
  const near = state.combat!.combatants.find(({ zoneId }) => zoneId === "ford")!;
  const far = state.combat!.combatants.find(({ zoneId }) => zoneId === "enemy")!;
  const actions = page.getByRole("form", { name: "Combat actions" });
  const target = actions.getByRole("combobox", { name: "Target", exact: true });
  await expect(target).toHaveValue("");

  await actions.getByRole("button", { name: "Spells", exact: true }).click();
  const spell = actions.getByRole("combobox", { name: "Spell", exact: true });
  await spell.selectOption("fire_bolt");
  await expect(actions.getByText("Cantrip · Range: 120 feet", { exact: true })).toBeVisible();
  await actions.getByRole("button", { name: "About Fire Bolt" }).click();
  await expect(actions.getByText(/Cantrip · \S+ · action · Range: 120 feet · Duration: instantaneous/i)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(actions.getByRole("button", { name: "Roll spell attack" })).toHaveAccessibleDescription(/1d10 fire damage on hit/);
  await expect(target).toHaveValue(near.id);
  await target.selectOption(far.id);
  await expect(target).toHaveValue(far.id);

  await spell.selectOption("magic_missile");
  await expect(target).toHaveValue(near.id);
  await actions.getByRole("button", { name: "Split darts" }).click();
  for (const dart of [1, 2, 3]) {
    await expect(actions.getByRole("combobox", { name: `Dart ${dart} target` })).toHaveValue(near.id);
  }
  await actions.getByRole("combobox", { name: "Dart 2 target" }).selectOption(far.id);
  await actions.getByRole("button", { name: "Cast & roll 3 darts" }).click();
  const dice = page.locator(".dice-overlay-settled .dice-group");
  await expect(dice).toHaveCount(3);
  await expect(dice.nth(1)).toContainText(`Dart 2 → ${far.name}`);
});

test("an exploration check opens a roll dialog and uses the character sheet modifier", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A riverside inn", tone: "eerie" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await openTable(page, player);
  await json(await request.patch("/api/table/session", {
    headers: { authorization: `Bearer ${host.token}` }, data: { status: "active" },
  }));
  await page.getByRole("tab", { name: "Character" }).click();
  const skills = page.getByRole("table", { name: "Skills", exact: true });
  await expect(skills.getByRole("row")).toHaveCount(19);
  await expect(page.getByRole("table", { name: "Saving throws" }).getByRole("row")).toHaveCount(7);
  const modifier = await skills.getByRole("row", { name: /Athletics/ }).getByRole("cell").last().innerText();

  const state = await json<TableState>(await request.get("/api/table", { headers }));
  await json(await request.post(`/api/table/decisions/${state.play.session.decision!.id}/answer`, {
    headers, data: { kind: "custom", content: "I swim across the raging river." },
  }));
  const roll = page.getByRole("dialog", { name: "Athletics check" });
  await expect(roll).toBeHidden();
  await page.getByRole("button", { name: "Review skill check" }).click();
  await expect(roll).toBeVisible();
  await expect(roll.getByText(`d20 ${modifier}`)).toBeVisible();
  await roll.getByText("Why am I rolling?").click();
  await expect(roll.getByText(/Meeting or beating/)).toBeVisible();
  await page.reload();
  await roll.getByRole("button", { name: "Roll Athletics" }).click();
  await expect(roll).toBeHidden();
  const overlay = page.locator(".dice-overlay");
  await expect(overlay.getByText("Rolling d20…")).toBeVisible();
  const resolved = await json<TableState>(await request.get("/api/table", { headers }));
  const check = resolved.messages.flatMap(({ toolEvents }) => toolEvents)
    .findLast(({ name }) => name === "ability_check")?.result as {
      check: { natural: number; modifier: number; total: number };
    };
  await expect(overlay.locator(".dice-piece text")).toHaveText(String(check.check.natural));
  await expect(overlay.locator(".dice-equation strong").first()).toHaveText(String(check.check.total));
  const adjustment = check.check.modifier;
  await expect(overlay.locator(".dice-modifier").first()).toHaveText(`${adjustment < 0 ? "−" : "+"} ${Math.abs(adjustment)}`);
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await page.getByRole("button", { name: "Expand transcript" }).click();
  await expect(page.getByText("Scout rolls Athletics.")).toBeVisible();
  await expect(overlay).toBeHidden();
});

test("public dice survive refresh and rejected private actions stay off the stream", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A riverside inn", tone: "eerie" },
  }));
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  const headers = { authorization: `Bearer ${player.token}` };
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  await json(await request.post("/api/table/characters", {
    headers, data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await openTable(page, host);
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));

  const table = () => request.get("/api/table", { headers }).then(json<TableState>);
  const pendingDecision = async (skill?: string) => {
    await expect.poll(async () => {
      const { turn, play } = await table();
      const decision = play.session.decision;
      return turn.mode !== "resolving" && Boolean(decision) && decision?.skillCheck?.skill === skill;
    }).toBe(true);
    return (await table()).play.session.decision!.id;
  };
  const answer = async (id: string, data: object) =>
    json<{ rollMessage?: { toolEvents: { result: { check: { natural: number; total: number } } }[] } }>(
      await request.post(`/api/table/decisions/${id}/answer`, { headers, data }),
    );
  const overlay = page.locator(".dice-overlay");
  const checkOnDm = async (content: string, skill: "Athletics" | "Investigation") => {
    await answer(await pendingDecision(), { kind: "custom", content });
    const { rollMessage } = await answer(await pendingDecision(skill.toLowerCase()), { kind: "roll" });
    const { natural, total } = rollMessage!.toolEvents[0].result.check;
    await expect(overlay.getByText(`Scout · ${skill} check`, { exact: true })).toBeVisible();
    await expect(overlay.locator(".dice-overlay-result .dice-equation strong")).toHaveText(String(total));
    await expect(overlay.locator(".dice-piece text")).toHaveText(String(natural));
    return total;
  };

  const athleticsTotal = await checkOnDm("I swim across the raging river.", "Athletics");
  await expect(overlay).toBeHidden();
  await page.getByRole("button", { name: "Stream mode", exact: true }).click();
  const investigationTotal = await checkOnDm("I search the room for clues.", "Investigation");
  const sharedStory = page.getByRole("region", { name: "Shared story" });
  const sharedRolls = sharedStory.getByRole("region", { name: "Scout’s roll" });
  await expect(sharedRolls.locator(".roll-result strong")).toHaveText([`= ${athleticsTotal}`, `= ${investigationTotal}`]);
  await expect(overlay).toBeHidden();

  const id = await pendingDecision();
  const rejection = await request.post(`/api/table/decisions/${id}/answer`, {
    headers, data: { kind: "custom", content: "I hide the amber key in my boot.", secret: true },
  });
  expect(rejection.status()).toBe(409);
  expect(await pendingDecision()).toBe(id);
  const hostState = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  expect(hostState.messages.some(({ privateTo, toolEvents }) =>
    privateTo && toolEvents.some(({ name }) => name === "roll_dice"))).toBe(false);
  await expect(page.getByText(/amber key/)).toHaveCount(0);
  await expect(overlay).toBeHidden();
  await expect(sharedStory.locator(".roll-result strong")).toHaveText([`= ${athleticsTotal}`, `= ${investigationTotal}`]);

  await page.reload();
  await expect(sharedRolls.locator(".roll-result strong")).toHaveText([`= ${athleticsTotal}`, `= ${investigationTotal}`]);
  await expect(sharedStory.locator(".roll-result strong")).toHaveCount(2);
  await expect(page.getByText(/amber key/)).toHaveCount(0);
  await expect(overlay).toBeHidden();
});

test("guided actions block drafts and preview only the offered skill after audience filtering",async({page,request,context})=>{
  await context.addInitScript(()=>localStorage.setItem("lorekeeper.readAloud","off"));
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"A harbor",tone:"quiet"}}));
  const headers={authorization:`Bearer ${host.token}`};
  const players:SessionResponse[]=[];
  for(const name of ["Ada","Ben"]) {
    const player=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
      data:{name,className:"fighter",ancestry:"Human"}}));
    players.push(player);
  }
  const auth={authorization:`Bearer ${players[0].token}`};
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  await json(await request.post("/api/table/decisions",{headers,data:{
    playerId:null,question:"What do you check at the docks?",suggestions:["Enter the tower","Wait","Study the pier","Take the pier stairs to Harbor"],
    suggestionAudiences:[[players[1].state.me.id],null,null,null],
    suggestionChecks:[{skill:"athletics",dc:15,reason:"Raise the gate."},null,{skill:"perception",dc:10,reason:"Private check reason."},null]}}));
  await openTable(page,players[0]);
  const prompt=page.getByRole("region",{name:"What do you check at the docks?"});
  const check=prompt.getByRole("button",{name:/Study the pier/});
  const travel=prompt.getByRole("button",{name:/Take the pier stairs to Harbor.*May leave this area/});
  await expect(travel.locator(".departure-icon")).toBeVisible();
  await expect(prompt.locator(".departure-icon")).toHaveCount(1);
  await expect(check).toContainText("Perception check required");
  await expect(prompt.getByRole("button",{name:/^Wait\b/})).toHaveText(["Wait here"]);
  await expect(travel).not.toContainText("check required");
  await prompt.getByRole("button",{name:"Choose my own action"}).click();
  await expect(prompt.locator("textarea")).toBeVisible();
  const control=await context.newPage();
  await control.addInitScript(()=>localStorage.removeItem("lorekeeper.sessions.v1"));
  await openTable(control,host);
  await control.getByRole("tab",{name:"Settings"}).click();
  const mode=control.getByLabel("Player actions outside combat");
  await mode.selectOption("guided");
  await expect(prompt.locator("textarea")).toHaveCount(0);
  await expect(prompt.getByText("Character actions",{exact:true})).toHaveCount(0);
  await expect(prompt.getByText("Choose my own action")).toHaveCount(0);
  const menu=(await json<TableState>(await request.get("/api/table",{headers:auth}))).play.session.decision!;
  expect(menu.suggestionSkills).toEqual([null,"perception",null]);
  expect(menu.suggestionIndices).toEqual([1,2,3]);
  expect(JSON.stringify(menu)).not.toMatch(/athletics|Private check reason|"dc"|suggestionChecks/);
  const url=`/api/table/decisions/${menu.id}/answer`;
  expect((await request.post(url,{headers:auth,data:{kind:"custom",content:"Inspect the rails"}})).status()).toBe(409);
  await mode.selectOption("redirect");
  await expect(prompt.getByText("Choose my own action")).toBeVisible();
  await mode.selectOption("guided");
  await expect(prompt.getByText("Choose my own action")).toHaveCount(0);
  const posted=page.waitForRequest(r=>r.url().endsWith(url));
  await check.click();
  expect((await posted).postDataJSON()).toMatchObject({kind:"suggestion",index:2});
});

test("shared split narration announces an inspection before the roll and reads its result",async({page,request})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"A riverside inn",tone:"quiet"}}));
  const headers={authorization:`Bearer ${host.token}`};
  const seats=[];
  for(const name of ["Scout","Piper"]) {
    const seat=await json<SessionResponse>(await request.post("/api/join",{data:{name:name==="Scout"?"Riley":name,code:host.state.campaign.joinCode}}));
    const auth={authorization:`Bearer ${seat.token}`};
    await json(await request.post("/api/table/characters",{headers:auth,data:{name,ancestry:"Human",className:"fighter"}}));
    seats.push({id:seat.state.me.id,headers:auth});
  }
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  await json(await request.patch("/api/table/party-scenes",{headers,data:seats.map((s,i)=>({
    location:i?"Wharf":"Inn",playerIds:[s.id]}))}));
  const clips=new Set<string>();
  await page.route("**/api/table/narration",async route=>{
    const {source,prefetch}=route.request().postDataJSON();
    if(source.messageId && !prefetch) clips.add(source.messageId);
    await route.fulfill({contentType:"audio/wav",body:silentClip()});
  });
  await openTable(page,host);
  await page.getByRole("tab",{name:"Settings"}).click();
  await page.getByLabel("Narration playback").selectOption("dm");
  await page.getByLabel(/Narrate both groups/).click();
  await expect(page.getByLabel(/Narrate both groups/)).toBeChecked();
  await page.getByRole("button",{name:"Stream mode",exact:true}).click();
  const state=()=>request.get("/api/table",{headers}).then(r=>json<TableState>(r));
  await json(await request.post("/api/table/decisions",{headers,data:{
    scene:"Inn",playerId:seats[0].id,question:"What do you examine?",suggestions:["Study the shutters"],
    suggestionChecks:[{skill:"perception",dc:10,reason:"Look for marks on the shutters."}]}}));
  const answer=async(kind:string)=>{
    const id=(await state()).play.session.decision!.id;
    expect((await request.post(`/api/table/decisions/${id}/answer`,{headers:seats[0].headers,
      data:kind==="roll"?{kind}:{kind,index:0}})).status()).toBe(202);
  };
  await answer("suggestion");
  await expect.poll(()=>clips.size).toBe(1);
  await expect(page.getByRole("region",{name:"Shared story"})).toContainText("Scout (Riley), roll for Perception");
  const announcement=(await state()).messages.find(m=>clips.has(m.id))!;
  const spoken=announcement.narration!.join(" ");
  expect(spoken).toContain("Scout, roll for Perception");
  expect(spoken).not.toContain("Riley");
  await expect.poll(async()=>(await state()).turn.mode).not.toBe("resolving");
  await answer("roll");
  await expect.poll(()=>clips.size).toBeGreaterThan(1);
  const other=await json<TableState>(await request.get("/api/table",{headers:seats[1].headers}));
  // Both groups hear the public story. Only the acting group sees the die.
  expect(other.messages.some(m=>m.id===announcement.id)).toBe(true);
  expect(other.messages.some(m=>m.id!==announcement.id && clips.has(m.id) && m.narration?.length)).toBe(true);
  const roll=(await state()).messages.find(m=>m.playerRollBy==="Scout");
  expect(roll).toBeDefined();
  expect(other.messages.some(m=>m.id===roll!.id)).toBe(false);
});

test("nearby exploration shows skill names and restores the main choices after a discovery",async({page,request,context})=>{
  await context.addInitScript(()=>localStorage.setItem("lorekeeper.readAloud","off"));
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{
    preparedAdventure:"ready-gingerbread-uprising",oneOffHours:2,storyLanguage:"children",levelRange:{min:3,max:3}}}));
  const players:SessionResponse[]=[];
  for(const name of ["Sylvie","Alf"]){
    const seat=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${seat.token}`},
      data:{name,className:"fighter",ancestry:"Human"}}));
    players.push(seat);
  }
  await json(await request.patch("/api/table/session",{headers:{authorization:`Bearer ${host.token}`},data:{status:"active"}}));
  const headers={authorization:`Bearer ${players[1].token}`};
  const d=(await json<TableState>(await request.get("/api/table",{headers}))).play.session.decision!;
  await openTable(page,players[0]);
  const panel=page.locator(".decision-card .decision-options");
  await expect(page.getByText(/Explore nearby ·/)).toHaveCount(0);
  await expect(panel.getByRole("button",{name:d.suggestions[0]})).toBeVisible();
  await expect(panel).not.toContainText("gingerbread stall chest");
  await expect(panel).not.toContainText("icing on the stall");
  expect(d.suggestions).toHaveLength(4);
  await expect(panel.getByRole("button",{name:d.suggestions[2]})).toBeVisible();
  await expect(panel.getByRole("button",{name:d.suggestions[3]})).toHaveCount(0);
  await expect(panel.getByRole("button",{name:"Look around"})).toHaveCount(0);
  await panel.getByText(/^More actions/).click();
  await expect(panel.getByRole("button",{name:d.suggestions[3]})).toBeVisible();
  await panel.getByRole("button",{name:"Look around"}).click();
  await expect.poll(async()=>(await json<TableState>(await request.get("/api/table",{headers}))).play.session.decision?.nearby?.active).toBe(true);
  await json(await request.post(`/api/table/decisions/${d.id}/answer`,{headers,data:{kind:"pass"}}));
  await expect(page.getByRole("button",{name:d.suggestions[0]})).toBeVisible();
  await panel.getByText(/^More actions/).click();
  await expect(panel.getByRole("button",{name:/Open the gingerbread stall chest/})).toBeVisible();
  await expect(panel).toContainText("Open the gingerbread stall chest");
  await expect(panel).toContainText("Investigation check required");
  await expect(panel).not.toContainText("DC ");
  await expect(panel).not.toContainText(d.nearby!.options[0].text);
});

test("shared arrival narration holds the turn after a unanimous stair choice", async ({page, request}) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {data:{
    preparedAdventure:"ready-missing-christmas-star", oneOffHours:1, storyLanguage:"children", levelRange:{min:3,max:3}}}));
  const headers = {authorization:`Bearer ${host.token}`};
  const auth = new Map<string, typeof headers>();
  for (const name of ["Moss","Leaf","Birch","Pine"]) {
    const seat = await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    const player = {authorization:`Bearer ${seat.token}`};
    await json(await request.post("/api/table/characters",{headers:player,data:{name,className:"fighter",ancestry:"Human"}}));
    auth.set(seat.state.me.id, player);
  }
  await json(await request.patch("/api/table/narration-settings",{headers,data:{dmOnlyNarration:true}}));
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  const state = () => request.get("/api/table",{headers}).then(r=>json<TableState>(r));
  const area = (await state()).plan!.areas[1];
  await json(await request.post("/api/table/decisions",{headers,data:{playerId:null,question:"Which way?",
    suggestions:[`Take the bakery stairs to ${area.name}`,"Wait for the guard"]}}));
  const gate = Promise.withResolvers<void>();
  await page.route("**/api/table/narration",async route=>{
    if (route.request().postDataJSON().prefetch) return route.fulfill({status:202});
    await gate.promise;
    await route.fulfill({contentType:"audio/wav",body:silentClip(100)});
  });
  await openTable(page,host);
  await expect(page.getByRole("button",{name:"Read aloud",exact:true})).toBeVisible();
  const menu = (await state()).play.session.decision!;
  expect(menu.playerIds).toHaveLength(3);
  for (const id of menu.playerIds)
    await json(await request.post(`/api/table/decisions/${menu.id}/answer`,{headers:auth.get(id),data:{kind:"suggestion",index:0}}));
  // The fourth hero must choose whether to follow the three leaders.
  const [follower] = (await state()).play.session.decision!.rotation!.waitingFollowerIds;
  await expect(page.locator(".turn-actor")).toHaveText("Pine");
  await json(await request.post(`/api/table/decisions/${menu.id}/follow`, {
    headers: auth.get(follower), data: { leaderId: menu.playerIds[0] },
  }));
  const arrival = await state();
  expect(arrival.play.progress.currentAreaId).toBe(area.id);
  expect(arrival.turn.mode).toBe("resolving");
  expect(arrival.turn.narrationMessageId).toBe(arrival.messages.at(-1)!.id);
  await expect(page.locator(".turn-actor")).toHaveCount(0);
  gate.resolve();
  await expect.poll(async ()=>(await state()).turn.mode).toBe("exploration");
  const reminder=page.locator(".session-opening-recap").filter({hasText:"Remind me what’s happening"});
  await expect(reminder).toHaveCount(1);
  await reminder.locator("summary").click();
  await expect(reminder.locator("p").first()).toHaveText(area.name);
});

test("stalled narration leaves tabs usable, previews text and releases the shared turn", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  const headers = { authorization: `Bearer ${host.token}` };
  const player = await json<SessionResponse>(await request.post("/api/join", {
    data: { code: host.state.campaign.joinCode, name: "Scout" },
  }));
  await json(await request.post("/api/table/characters", {
    headers: { authorization: `Bearer ${player.token}` },
    data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/narration-settings", { headers, data: { dmOnlyNarration: true } }));
  await page.clock.install();
  const downloads: number[] = [];
  const warmed: number[] = [];
  await page.route("**/api/table/narration", async route => {
    const { source, prefetch } = route.request().postDataJSON();
    if (prefetch) {
      if (source.messageId) warmed.push(source.part);
      return route.fulfill({ status: 202 });
    }
    downloads.push(source.part);
    // Leave the WAV pending until the browser aborts it.
  });
  await openTable(page, host);
  await page.getByRole("button", { name: "Start session" }).click();
  await expect.poll(() => warmed).toContain(1);
  await expect(page.getByText("Waiting for narration…").first()).toBeVisible();
  await expect(page.locator(".spoken-now")).toHaveCount(0);
  await page.getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  await page.clock.fastForward(4000);
  await expect(page.locator(".spoken-now")).toHaveCount(0);
  await page.getByRole("button", { name: "Show text", exact: true }).click();
  await expect(page.locator(".spoken-now").first()).toBeVisible();
  expect(downloads).toEqual([0]);
  const finished = page.waitForResponse(r => r.url().endsWith("/api/table/narration/finished"));
  await page.clock.fastForward(26000);
  expect((await finished).status()).toBe(204);
  await expect(page.getByText(/Narration stalled/).first()).toBeVisible();
  await expect.poll(async () => (await json<TableState>(await request.get("/api/table", { headers }))).turn.narrationMessageId).toBeFalsy();
});

test("a suspended host drops expired audio before the next turn and can replay it explicitly",async({page,request})=>{
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{setting:"An island",tone:"quiet"}}));
  const headers={authorization:`Bearer ${host.token}`};
  const player=await json<SessionResponse>(await request.post("/api/join",{data:{code:host.state.campaign.joinCode,name:"Scout"}}));
  const auth={authorization:`Bearer ${player.token}`};
  await json(await request.post("/api/table/characters",{headers:auth,data:{name:"Scout",className:"fighter",ancestry:"Human"}}));
  await json(await request.patch("/api/table/narration-settings",{headers,data:{dmOnlyNarration:true}}));
  await page.addInitScript(()=>{
    // Simulate a fresh tab where resume waits for the first interaction.
    const pending=Promise.withResolvers<void>();
    let clicked=false;
    window.addEventListener("click",()=>{clicked=true;},true);
    window.AudioContext=class {
      state="suspended";
      resume(){
        if (clicked) {this.state="running";pending.resolve();}
        return pending.promise;
      }
    } as unknown as typeof AudioContext;
  });
  const requested:string[]=[],played:string[]=[];
  await page.route("**/api/table/narration",async route=>{
    const {source,prefetch}=route.request().postDataJSON();
    if(prefetch) return route.fulfill({status:202});
    requested.push(source.messageId);
    await route.fulfill({contentType:"audio/wav",body:silentClip(100)});
  });
  page.on("request",r=>{
    if(r.url().endsWith("/api/table/narration/clip")) played.push(r.postDataJSON().messageId);
  });
  await openTable(page,host);
  await expect(page.getByRole("button",{name:"Start session"})).toBeVisible();
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  const start=page.getByRole("button",{name:"Start narration",exact:true});
  await expect(start).toBeVisible();
  await expect.poll(()=>requested.length).toBeGreaterThan(0);
  const opening=requested[0];
  // The same release event is sent after the server's narration timeout.
  expect((await request.post("/api/table/narration/finished",{headers,data:{messageId:opening}})).status()).toBe(204);
  await expect(start).toHaveCount(0);
  const state=()=>request.get("/api/table",{headers}).then(r=>json<TableState>(r));
  const decision=(await state()).play.session.decision!;
  expect((await request.post(`/api/table/decisions/${decision.id}/answer`,{headers:auth,data:{kind:"suggestion",index:0}})).status()).toBe(202);
  await expect(start).toBeVisible();
  await start.click();
  await expect.poll(()=>played.length).toBeGreaterThan(0);
  expect(played).not.toContain(opening);
  await expect.poll(async()=>(await state()).turn.mode).toBe("exploration");
  const replay=page.locator(`[data-message-id="${opening}"]`).getByRole("button",{name:"Replay passage"});
  const before=requested.length;
  await replay.click();
  await expect.poll(()=>requested[before]).toBe(opening);
});

test("a local table reveals prose with DM audio and waits for it before showing prompts", async ({
  page: dm, browser, baseURL, request,
}) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie", storyLanguage: "children" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const wav = silentClip();
  const allowOpeningAudio = Promise.withResolvers<void>();
  const allowTurnAudio = Promise.withResolvers<void>();
  const firstTurnRequest = Promise.withResolvers<boolean>();
  const nextTurnPrefetch = Promise.withResolvers<string>();
  let openingId: string | undefined;
  let turnFirstRequests = 0;
  await dm.route("**/api/table/narration", async (route) => {
    const { source, prefetch } = route.request().postDataJSON();
    if (prefetch) {
      if (openingId && source.messageId && source.messageId !== openingId && source.part === 1) {
        nextTurnPrefetch.resolve(source.messageId);
      }
      await route.fulfill({ status: 202 });
      return;
    }
    openingId ??= source.messageId;
    if (source.messageId === openingId) {
      await allowOpeningAudio.promise;
    } else if (source.part === 0) {
      ++turnFirstRequests;
      const state = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
      firstTurnRequest.resolve(!state.messages.some(({ id }) => id === source.messageId));
    } else {
      await allowTurnAudio.promise;
    }
    const clip = source.messageId !== openingId && source.part === 0 ? silentClip(2000) : wav;
    await route.fulfill({ contentType: "audio/wav", body: clip });
  });

  await openTable(dm, host);
  await dm.getByRole("tab", { name: "Settings" }).click();
  await dm.getByLabel("Narration playback").selectOption("dm");
  await expect(dm.getByText("Player devices stay silent.", { exact: false })).toBeVisible();
  await dm.getByRole("tab", { name: "Waiting room" }).click();
  let playerAudioRequests = 0;
  const players = await Promise.all(["Scout", "Lookout"].map(async (name) => {
    const session = await json<SessionResponse>(await request.post("/api/join", {
      data: { code: host.state.campaign.joinCode, name },
    }));
    const headers = { authorization: `Bearer ${session.token}` };
    await json(await request.post("/api/table/characters", {
      headers, data: { name, className: "fighter", ancestry: "Human" },
    }));
    const viewer = await browser.newPage({ baseURL });
    await viewer.route("**/api/table/narration", async (route) => {
      ++playerAudioRequests;
      await route.abort();
    });
    await openTable(viewer, session);
    await expect(viewer.getByRole("button", { name: "Read aloud", exact: true })).toHaveCount(0);
    return { viewer, headers, id: session.state.me.id };
  }));

  await dm.getByRole("button", { name: "Start session" }).click();
  for (const { viewer } of players) {
    await expect(viewer.getByText("Narration plays from the DM’s screen.").first()).toBeVisible();
    await expect(viewer.getByText("The next prompt will appear after the DM’s narration.")).toBeVisible();
    await expect(viewer.getByText("Waiting for narration…")).toBeVisible();
    await expect(viewer.getByText(/Estrel is a world with wide seas/)).toHaveCount(0);
    await expect(viewer.getByRole("region", { name: "What do you do first?" })).toBeHidden();
  }
  const measured=dm.waitForRequest(r=>r.url().endsWith("/api/table/narration/clip") &&
    r.postDataJSON().part===1 && !!r.postDataJSON().metrics);
  allowOpeningAudio.resolve();
  const metrics=(await measured).postDataJSON().metrics;
  expect(metrics.betweenMessages).toBe(false);
  for (const key of ["gapMs","waitMs","headersMs","bufferMs"]) expect(metrics[key]).toBeGreaterThanOrEqual(0);
  for (const { viewer } of players) {
    const answer = viewer.getByRole("button", { name: "Ask Mara about the town" });
    await expect(answer).toBeVisible();
    await viewer.locator("#player-transcript .story-feed").evaluate((element) => { element.style.maxHeight = "40px"; });
    await answer.click();
  }
  expect(await firstTurnRequest.promise).toBe(true);
  const pauseSent = dm.waitForResponse(r => r.url().endsWith("/api/table/narration/clip") && r.request().postDataJSON().rate === 0);
  await dm.getByRole("button", { name: "Pause narration" }).click();
  expect((await pauseSent).status()).toBe(204);
  await expect(dm.getByRole("button", { name: "Resume narration" })).toBeVisible();
  const follower = players[0].viewer.locator(".spoken-now");
  await expect(follower).toHaveAttribute("data-paused", "true");
  await dm.getByLabel("Narration speed").selectOption("1.25");
  await dm.getByRole("button", { name: "Resume narration" }).click();
  await expect(follower).toHaveAttribute("data-speed", "1.25");
  await Promise.all(players.map(async ({ viewer }) => {
    await expect(viewer.getByText(/^(?:Scout|Lookout)’s plan:(?: \S+){0,6}$/)).toBeVisible();
    const words = viewer.locator(".narration-word");
    await expect(words.first()).toHaveText(/^(Scout|Lookout)/);
    const letter = words.nth(1).locator(".narration-letter").first();
    await expect(letter).toHaveText(/^\S$/);
    await expect(letter).toHaveCSS("animation-name", "narration-ink");
    await viewer.emulateMedia({reducedMotion:"reduce"});
    await expect(letter).toHaveCSS("animation-name", "none");
    await expect(viewer.getByText(/You hear a bell ring under the marsh/)).toHaveCount(0);
    await expect(viewer.getByText("Waiting for the next passage…")).toBeVisible();
    await expect(viewer.getByRole("region", { name: "What do you do next?" })).toBeHidden();
  }));
  const waiting = await json<TableState>(await request.get("/api/table", { headers: players[0].headers }));
  const narratedTurn = waiting.messages.at(-1)!;
  expect(waiting.turn.narrationMessageId).toBe(narratedTurn.id);
  const hostPassage = dm.locator(`[data-message-id="${narratedTurn.id}"]`).first();
  await expect(hostPassage.getByText("Waiting for the next passage…")).toBeVisible();
  await expect(hostPassage.locator(".spoken-now").first()).toHaveText(narratedTurn.narration![0]);
  for (const { viewer } of players) {
    const feed = viewer.locator("#player-transcript .story-feed");
    const passage = feed.locator(`[data-message-id="${narratedTurn.id}"] .rich-text`);
    await expect(passage.locator("p")).toHaveText([narratedTurn.narration![0]]);
    await expect.poll(() => feed.evaluate((element) =>
      element.scrollTop > 0 && element.scrollHeight - element.clientHeight - element.scrollTop <= 1,
    )).toBe(true);
    await feed.evaluate((element) => { element.style.removeProperty("max-height"); });
  }
  expect(await nextTurnPrefetch.promise).toBe(waiting.turn.narrationMessageId);
  expect(waiting.play.session.decision).toBeNull();
  expect((await request.post("/api/table/narration/finished", {
    headers: players[0].headers, data: { messageId: waiting.messages.at(-1)?.id },
  })).status()).toBe(403);

  await expect(hostPassage.getByRole("button", { name: "Show text" })).toBeVisible();
  await expect(hostPassage.locator(".spoken-now")).toHaveCount(1);
  allowTurnAudio.resolve();
  for (const { viewer } of players) {
    await expect(viewer.getByRole("region", { name: "What do you do next?" })).toBeVisible();
    await viewer.getByRole("button", { name: "Expand transcript" }).click();
    await expect(viewer.getByText("Scout’s plan: “Ask Mara about the town”", { exact: true })).toBeVisible();
    await expect(viewer.getByText("Lookout’s plan: “Ask Mara about the town”", { exact: true })).toBeVisible();
    await expect(viewer.getByText(/You hear a bell ring under the marsh/)).toBeVisible();
  }
  expect(playerAudioRequests).toBe(0);
  expect(turnFirstRequests).toBe(1);

  const [scout, lookout] = players;
  const question = "How do you follow the sound?";
  await scout.viewer.getByRole("tab", { name: "Character" }).click();
  await json(await request.post("/api/table/decisions", {
    headers: hostHeaders,
    data: { playerId: scout.id, question, suggestions: ["Check the cellar"], timed: true },
  }));
  await expect(scout.viewer.locator(".turn-banner")).toContainText("Your decision");
  await expect(lookout.viewer.locator(".turn-banner")).toContainText("Waiting for Scout to respond. No action needed from you.");
  await scout.viewer.getByRole("button", { name: "Answer the decision" }).click();
  const directed = scout.viewer.getByRole("region", { name: question });
  await expect(directed.getByRole("timer")).toBeVisible();
  await expect(directed.getByRole("button", { name: "Check the cellar" })).toBeVisible();
  await expect(directed.getByRole("textbox")).toBeHidden();
  await directed.getByRole("button", { name: "Choose my own action" }).click();
  await expect(directed.getByRole("textbox")).toBeVisible();
  await expect(scout.viewer.getByRole("dialog")).toHaveCount(0);
  await expect(lookout.viewer.getByRole("region", { name: question })).toHaveCount(0);
  await dm.getByRole("button", { name: "Read aloud", exact: true }).click();
  await directed.getByRole("button", { name: "Check the cellar" }).click();
  await expect(scout.viewer.getByRole("region", { name: "What do you do next?" })).toBeVisible();
  await expect(lookout.viewer.locator(".turn-banner")).toContainText("Your decision");
  expect(turnFirstRequests).toBe(1);
  for (const { viewer } of players) await viewer.close();
});

test("the host can restart a library adventure with its latest edition and keep the party",async({page,request})=>{
  await page.addInitScript(()=>localStorage.setItem("lorekeeper.readAloud","off"));
  const host=await json<SessionResponse>(await request.post("/api/campaigns",{data:{
    preparedAdventure:"ready-missing-christmas-star",oneOffHours:1,levelRange:{min:3,max:3},storyLanguage:"children"}}));
  const headers={authorization:`Bearer ${host.token}`};
  for(const name of ["Moss","Leaf"]) {
    const player=await json<SessionResponse>(await request.post("/api/join",{data:{name,code:host.state.campaign.joinCode}}));
    await json(await request.post("/api/table/characters",{headers:{authorization:`Bearer ${player.token}`},
      data:{name,className:"fighter",ancestry:"Human"}}));
  }
  await json(await request.patch("/api/table/session",{headers,data:{status:"active"}}));
  await openTable(page,host);
  await page.getByRole("tab",{name:"Host"}).click();
  const name="Restart campaign";
  await expect(page.getByRole("button",{name:/^Restart/})).toHaveCount(1);
  await page.getByRole("button",{name}).click();
  const dialog=page.getByRole("dialog",{name});
  await expect(dialog).toContainText("latest library opening");
  const response=page.waitForResponse(res=>res.url().endsWith("/api/table/story/restart"));
  await dialog.getByRole("button",{name}).click();
  expect((await response).status()).toBe(204);
  const state=await json<TableState>(await request.get("/api/table",{headers}));
  expect(state.play.session.status).toBe("lobby");
  expect(state.characters.map(c=>c.name).sort()).toEqual(["Leaf","Moss"]);
});

test("only the DM can restart the story and return connected players to the lobby", async ({ page, browser, baseURL, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A marsh inn", tone: "eerie" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const dm = await browser.newPage({ baseURL });
  for (const viewer of [page, dm]) {
    await viewer.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  }
  await openTable(dm, host);
  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  await page.getByLabel("Your name").fill("Scout");
  const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
  await page.getByRole("button", { name: "Join the table" }).click();
  const { token } = await (await joined).json() as SessionResponse;
  const headers = { authorization: `Bearer ${token}` };
  const scout = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Scout", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  const before = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  await json(await request.patch("/api/table/progress", {
    headers: hostHeaders,
    data: { kind: "add-quest", revision: before.play.progress.revision, title: "Find the ferryman" },
  }));

  const feed = page.locator(".story-feed");
  await expect(feed.getByText(/Find the ferryman/)).toBeVisible();
  await page.getByRole("button", { name: "Expand transcript" }).click();
  await expect(feed.getByText("Opening scene", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restart campaign" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Campaign progress" })).toHaveCount(0);
  expect((await request.post("/api/table/story/restart", { headers })).status()).toBe(403);
  await dm.getByRole("tab", { name: "Host" }).click();
  await expect(dm.getByRole("button", { name: "Restart campaign" })).toBeVisible();
  await dm.getByText("Campaign setup and bookkeeping", { exact: true }).click();
  const storyProgress = dm.getByRole("progressbar", { name: "Main story estimate" });
  const mapProgress = dm.getByRole("progressbar", { name: "Map exploration" });
  await expect(storyProgress).toHaveAttribute("value", "0");
  await expect(mapProgress).toHaveAttribute("value", "1");
  let revision = before.play.progress.revision + 1;
  for (const command of [
    { kind: "travel", areaId: "marsh" },
    { kind: "travel", areaId: "bell" },
    { kind: "exploration", entry: "clue", index: 0 },
  ]) {
    await json(await request.patch("/api/table/progress", { headers: hostHeaders, data: { ...command, revision } }));
    revision++;
  }
  await expect(storyProgress).toHaveAttribute("value", "50");
  await expect(mapProgress).toHaveAttribute("value", "3");
  await json(await request.patch("/api/table/progress", {
    headers: hostHeaders,
    data: { kind: "exploration", entry: "milestone", index: 0, revision, note: "The freed bell holds the seal." },
  }));
  await expect(storyProgress).toHaveAttribute("value", "100");
  await page.getByRole("tab", { name: "Journal" }).click();
  await expect(page.getByRole("heading", { name: "Where we left off" })).toBeVisible();
  const clueCard = page.locator(".journal-overview-card").filter({ has: page.getByRole("heading", { name: "Recent clues" }) });
  await expect(clueCard.getByRole("listitem")).toHaveCount(1);
  const outcomes = page.locator("details").filter({ has: page.getByText("Exploration outcomes (2)", { exact: true }) });
  await outcomes.getByText("Exploration outcomes (2)", { exact: true }).click();
  const entries = outcomes.getByRole("list", { name: "Recorded journal entries" });
  await expect(entries.getByRole("listitem")).toHaveCount(2);
  await outcomes.getByLabel("Entry type").selectOption("clue");
  await expect(entries.getByRole("listitem")).toHaveCount(1);
  await outcomes.getByLabel("Search journal entries").fill("quicksilver");
  await expect(outcomes.getByRole("status")).toHaveText("No matching journal entries.");
  await outcomes.getByRole("button", { name: "Clear filters" }).click();
  await expect(entries.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Pin Find the ferryman", exact: true }).click();
  await dm.getByRole("tab", { name: "Journal" }).click();
  await expect(dm.locator(".journal-pinned")).toContainText("Find the ferryman");
  await page.reload();
  const currentTable = await json<TableState>(await request.get("/api/table", { headers: hostHeaders }));
  const scene = page.getByRole("group", { name: "Current scene" });
  await expect(scene).toContainText(currentTable.play.progress.areas.find(({ id }) => id === currentTable.play.progress.currentAreaId)!.name);
  await scene.getByRole("button", { name: /Location/ }).click();
  await expect(page.getByRole("dialog", { name: "Where are we?" })).toContainText("Find the ferryman");
  await page.getByRole("button", { name: "Back to the table" }).click();
  await scene.getByRole("button", { name: /Pinned lead.*Find the ferryman/ }).click();
  await expect(page.getByRole("heading", { name: "Pinned lead" })).toBeFocused();
  await expect(page.locator(".journal-pinned")).toContainText("Find the ferryman");
  await page.getByRole("button", { name: "Unpin lead" }).click();
  await expect(dm.getByRole("heading", { name: "Pinned lead" })).toHaveCount(0);
  await dm.getByRole("tab", { name: "Host" }).click();
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  const restart = dm.getByRole("button", { name: "Restart campaign" });
  await restart.click();
  const confirmRestart = dm.getByRole("dialog", { name: "Restart campaign" });
  await expect(confirmRestart).toContainText("full health");
  await expect(confirmRestart).toContainText("inventory reset");
  await confirmRestart.getByRole("button", { name: "Cancel" }).click();
  await expect(restart).toBeVisible();
  await restart.click();
  await confirmRestart.getByRole("button", { name: "Restart campaign" }).click();
  await expect(feed.getByText("Opening scene", { exact: true })).toBeHidden();
  const reset = await json<TableState>(await request.get("/api/table", { headers }));
  expect(reset.play.session.status).toBe("lobby");
  expect(reset.play.session.decision).toBeNull();
  expect(reset.messages).toEqual([]);
  expect(reset.characters).toEqual([{...scout,supplies:{...scout.supplies,revision:scout.supplies!.revision+1}}]);
  await dm.getByRole("button", { name: "Start session", exact: true }).click();
  await expect(feed.getByText("Opening scene", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask Mara about the town" })).toBeVisible();
  const replay = await json<TableState>(await request.get("/api/table", { headers }));
  expect(replay.play.progress.quests).toEqual(before.play.progress.quests);
  await dm.close();
});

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
  const guard = await json<Character>(await request.post("/api/table/characters", {
    headers, data: { name: "Guard", className: "fighter", ancestry: "Human" },
  }));
  await json(await request.patch("/api/table/session", { headers: hostHeaders, data: { status: "active" } }));
  await json(await request.post(`/api/table/characters/${guard.id}/xp`, {
    headers: hostHeaders, data: { amount: 6500 },
  }));
  await json(await request.post("/api/table/combat/start", {
    headers: hostHeaders, data: { layout: "barricaded-approach", monsters: [{ kind: "zombie", count: 1, name: "Soot Monster" }] },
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
  await page.getByText("Browse actions by enemy", { exact: true }).click();
  const zombie = enemies.getByRole("button", { name: /Soot Monster.*Barricade.*10 ft away/ });
  await zombie.click();
  await expect(enemies.getByRole("button",{name:/Choose Move and attack/})).toBeEnabled();
  const actions = page.getByRole("form", { name: "Combat actions" });
  const footer = actions.getByRole("group", { name: "Turn controls" });
  await expect(footer.getByRole("button", { name: "Move and attack" })).toBeEnabled();
  await expect(actions.getByText(/Move 10 ft to Barricade, then attack/)).toContainText("10 ft of movement left");
  await expect(footer.getByRole("button", { name: "End turn" })).toBeEnabled();
  await actions.getByRole("button", { name: "Use both hands · no action" }).click();
  await expect(actions.getByRole("button", { name: "Switch to one hand · no action" })).toBeEnabled();
  const gripped = await json<TableState>(await request.get("/api/table", { headers }));
  expect(gripped.characters.find(({ id }) => id === guard.id)?.supplies?.equipment?.twoHandedGrip).toBe(true);
  expect(gripped.combat?.turn?.action).toBeNull();
  await actions.getByRole("button", { name: "Switch to one hand · no action" }).click();
  await expect(actions.getByRole("button", { name: "Use both hands · no action" })).toBeEnabled();
  const movement = actions.getByRole("button", { name: "Defense & movement", exact: true });
  await actions.getByRole("button", { name: "Open movement" }).click();
  await expect(movement).toBeFocused();
  await expect(movement).toHaveAttribute("aria-pressed", "true");
  await expect(actions.getByLabel("Move along a path")).toBeVisible();
  await expect(footer.getByRole("button", { name: "Move", exact: true })).toBeDisabled();
  const map = page.getByRole("group", { name: "Encounter map" });
  const barricade = map.getByRole("button", { name: /^Barricade/ });
  await expect(barricade).toContainText("Reachable · 20 ft movement");
  await actions.getByLabel("Move along a path").selectOption({label:"Barricade · 10 ft (20 ft movement)"});
  await footer.getByRole("button",{name:"Move",exact:true}).click();
  await actions.getByRole("button", { name: "Attacks", exact: true }).click();
  await expect(barricade).toContainText("You are here");
  await expect(barricade).not.toContainText("Reachable");
  await expect(barricade).toContainText("Target in range");
  await map.getByRole("button", { name: "Target Soot Monster" }).click();
  await expect(actions.locator(".combat-selection")).toContainText("Target: Soot Monster");
  await expect(footer.getByRole("button", { name: "Roll attack" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Roll damage" })).toHaveCount(0);
  await expect(enemies.getByRole("button", { name: /Soot Monster.*Same zone/ })).toHaveAttribute("aria-expanded", "true");
  const budget = actions.locator(".combat-turn-budget");
  const actionBudget = budget.locator("div").filter({ has: page.getByText("Action", { exact: true }) });
  await expect(actionBudget).toContainText("Available");
  await expect(budget).toContainText(/Movement\s*10 ft left/);
  await actions.getByRole("button", { name: "All actions", exact: true }).click();
  await actions.getByRole("button", { name: "Bonus actions", exact: true }).click();
  await actions.getByRole("button", { name: "About Second Wind", exact: true }).click();
  await expect(actions.getByText(/Regain 1d10 \+ 5 HP/)).toBeVisible();
  await expect(actions.getByRole("button", { name: "Second Wind (bonus action)", exact: true }))
    .toHaveAccessibleDescription(/Recharges after a short or long rest/);
  await page.keyboard.press("Escape");
  await expect(actions.getByText(/Regain 1d10 \+ 5 HP/)).toBeHidden();
  await actions.getByRole("button", { name: "Class abilities", exact: true }).click();
  await actions.getByRole("button", { name: "Action Surge (1 left)", exact: true }).click();
  await expect(budget).toContainText(/Action Surge\s*Available/);
  await expect(budget).toContainText(/Bonus action\s*Available/);
  await actions.getByRole("button", { name: "Attacks", exact: true }).click();
  await expect(actions.getByRole("combobox", { name: "Target", exact: true })).toHaveValue(target!.id);
  const rollAttack = actions.getByRole("button", { name: "Roll attack", exact: true });
  await expect(rollAttack).toHaveAccessibleDescription(/Dice: d20[+-]\d+ to hit · 1d\d+[+-]\d+ damage on hit/);
  const attackResponse = page.waitForResponse((response) =>
    response.url().endsWith("/api/table/combat/actions") && response.request().postDataJSON()?.kind === "attack");
  await rollAttack.click();
  expect((await attackResponse).ok()).toBe(true);
  const afterAttack = await json<TableState>(await request.get("/api/table", { headers }));
  const attackMessage = afterAttack.messages.findLast(({ toolEvents }) =>
    toolEvents.some(({ name }) => name === "attack"));
  const roll = (attackMessage?.toolEvents[0].result as { attack: { attack?: { natural: number; total: number }; natural: number; total: number } }).attack;
  const attack = roll.attack ?? roll;
  await expect(page.locator(".dice-overlay-settled .dice-piece text")).toHaveText(String(attack.natural));
  await expect(page.locator(".dice-overlay-settled .dice-equation strong")).toHaveText(String(attack.total));
  if (afterAttack.combat?.turn?.pendingAttack?.damage) {
    const damage = page.getByRole("button", { name: "Roll damage", exact: true });
    await expect(damage.locator("svg")).toBeVisible();
    await damage.click();
    await expect(damage).toBeHidden();
  }
  const result = page.getByRole("region", { name: "Your latest roll" });
  await expect(result).toContainText(/\b(?:Hit|Critical hit|Miss)\b/);
  await expect(result).not.toContainText(/\b(?:AC|HP|DC)\b/);
  await result.getByText("Dice breakdown", { exact: true }).click();
  await expect(result.locator(".roll-results")).toBeVisible();
  await expect(actionBudget).toContainText("1 attack left");

  await page.getByRole("tab", { name: "History" }).click();
  const history = page.getByRole("tabpanel", { name: "History" });
  await expect(history.locator(".message-combat .message-author").filter({ hasText: /Round \d+ · Guard/ }).last()).toBeVisible();
  const loggedAttack = history.locator(`[data-message-id="${attackMessage!.id}"]`);
  await expect(loggedAttack.locator(".tool-chip")).toBeVisible();
  await expect(loggedAttack.locator(".message-meta")).toHaveCount(0);
  const rules = loggedAttack.getByText("Rules log", { exact: true });
  await rules.click();
  await expect(loggedAttack.locator(".combat-rules-log")).toHaveAttribute("open", "");

  await page.getByRole("tab", { name: "Character" }).click();
  await page.getByRole("button", { name: "Review your turn" }).click();
  await expect(actions.getByRole("heading", { name: "Combat actions" })).toBeFocused();
  await page.getByRole("tab", { name: "Character" }).click();
  const prompt = page.getByRole("dialog", { name: "Saving throw" });
  await json(await request.post("/api/table/combat/saves", {
    headers: hostHeaders, data: { targetId: state.turn.activeCombatantId, ability: "dex", dc: 13, reason: "Falling rubble" },
  }));
  const reviewSave = page.getByRole("button", { name: "Review saving throw" });
  await expect(reviewSave).toBeVisible();
  await expect(prompt).toBeHidden();
  await reviewSave.click();
  await expect(prompt.getByText("Falling rubble · DC 13")).toBeVisible();
  await expect(prompt.getByText(/Your character sheet: d20/)).toBeVisible();
  await prompt.getByRole("button", { name: "Close prompt" }).click();
  await expect(reviewSave).toBeFocused();
  await page.reload();
  await expect(prompt.getByText("Falling rubble · DC 13")).toBeVisible();
  await prompt.getByRole("button", { name: "Close prompt" }).click();
  await page.getByRole("tab", { name: "Character" }).click();
  await reviewSave.click();
  await prompt.getByRole("button", { name: "Roll saving throw" }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByRole("tab", { name: "Character" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Story", exact: true }).click();
  const saveResult = page.getByRole("region", { name: "Your latest roll" });
  await expect(saveResult).toContainText(/Saving throw (succeeded|failed)/);
  await saveResult.getByText("Dice breakdown", { exact: true }).click();
  await expect(page.locator(".roll-result").filter({ hasText: /Save · d20/ })).toBeVisible();
  const afterSave = await json<TableState>(await request.get("/api/table", { headers }));
  expect(afterSave.messages.flatMap(({ toolEvents }) => toolEvents).findLast(({ name }) => name === "saving_throw")).toMatchObject({
    input: { targetId: state.turn.activeCombatantId, ability: "dex", reason: "Falling rubble" },
    result: { dc: 13 },
  });
  await json(await request.post("/api/table/end-combat", { headers: hostHeaders }));
  await expect(saveResult).toHaveCount(0);
  await expect(page.getByText("Dice breakdown", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "History" }).click();
  await expect(loggedAttack.locator(".tool-chip")).toBeVisible();
});

test("a player proposes an improvised action and the host resolves it after reloading", async ({ page, browser, baseURL, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A ruined gatehouse", tone: "heroic" },
  }));
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const dmPage = await browser.newPage({ baseURL });
  await openTable(dmPage, host);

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
  await page.getByText("Propose a different action", { exact: true }).click();
  await composer.fill("I drop the loose stone next to the giant rat.");
  await page.getByRole("button", { name: "Act", exact: true }).click();
  await expect(page.getByRole("button", { name: "Withdraw proposal" })).toBeVisible();
  await expect(composer).toBeHidden();

  const panel = dmPage.getByRole("region", { name: "Pending combat proposal" });
  await dmPage.getByRole("tab", { name: "Host" }).click();
  await expect(dmPage.getByRole("tabpanel", { name: "Host" }).getByText("Ada · ruling needed", { exact: true })).toBeVisible();
  await dmPage.getByRole("button", { name: "Review in Story" }).click();
  await expect(panel.getByText("I drop the loose stone next to the giant rat.")).toBeVisible();
  await dmPage.reload();
  await panel.getByLabel("Resolution").selectOption("ruling");
  await panel.getByLabel("Outcome", { exact: true }).fill("The stone clips the giant rat.");
  await panel.getByLabel("Apply damage").check();
  await panel.getByLabel("Damage target").selectOption({ label: "Giant Rat" });
  await panel.getByLabel("Damage amount").fill("2");
  await panel.getByRole("button", { name: "Apply ruling" }).click();
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Expand transcript" }).click();
  await expect(page.getByText("Combat ruling", { exact: true })).toBeVisible();
  const encounter = page.getByRole("complementary", { name: "Encounter" });
  const rat = encounter.getByRole("listitem").filter({ hasText: "Giant Rat" });
  await expect(rat).toContainText("Wounded");
  await expect(rat).not.toContainText("HP");
  await page.getByText("Propose a different action", { exact: true }).click();
  await expect(composer).toBeEnabled();
  await dmPage.close();
});

test("a delayed initial table response cannot replace live character state", async ({ page, request }) => {
  const host = await json<SessionResponse>(await request.post("/api/campaigns", {
    data: { setting: "A roadside chapel", tone: "heroic" },
  }));
  let releaseResponse = () => {};
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve; });
  let captureResponse: (state: TableState) => void = () => {};
  const captured = new Promise<TableState>((resolve) => { captureResponse = resolve; });
  await page.route("**/api/table", async (route) => {
    const response = await route.fetch();
    captureResponse(await response.json() as TableState);
    await responseGate;
    await route.fulfill({ response });
  }, { times: 1 });

  try {
    await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
    await page.getByLabel("Your name").fill("Ada");
    const joined = page.waitForResponse((response) => response.url().endsWith("/api/join"));
    await page.getByRole("button", { name: "Join the table" }).click();
    const { token } = await (await joined).json() as SessionResponse;
    expect((await captured).characters).toEqual([]);
    await expect(page.getByText("Live", { exact: true })).toBeVisible();
    await json(await request.post("/api/table/characters", {
      headers: { authorization: `Bearer ${token}` },
      data: { name: "Ada", className: "fighter", ancestry: "Human" },
    }));
    await page.getByRole("tab", { name: "Character" }).click();
    const sheet = page.locator(".sheet").getByRole("heading", { name: "Ada" });
    await expect(sheet).toBeVisible();

    const initialResponse = page.waitForResponse((response) => response.url().endsWith("/api/table"));
    releaseResponse();
    await (await initialResponse).finished();
    await expect(sheet).toBeVisible();
  } finally {
    releaseResponse();
  }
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
    const checked = priestPage.getByRole("group", { name: "Leveled spells" }).getByRole("checkbox", { checked: true });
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
  const priestAtTable = priest.sheet.getByRole("region", { name: "At the table", exact: true });
  const guardAtTable = guard.sheet.getByRole("region", { name: "At the table", exact: true });
  await expect(priestAtTable.locator(".sheet-table-resources")).toContainText("Channel Divinity1/1");
  await expect(guardAtTable.locator(".sheet-table-resources")).toContainText("Second WindReady");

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
  await priestPage.getByRole("tab", { name: "Story", exact: true }).click();
  const actions = priestPage.getByRole("form", { name: "Combat actions" });
  const partyStatus = actions.getByRole("region", { name: "Party status" });
  const priestStatus = partyStatus.getByRole("listitem").filter({ hasText: `${priest.hero.name} (you)` });
  const guardStatus = partyStatus.getByRole("listitem").filter({ hasText: guard.hero.name });
  for (const [status, hero] of [[priestStatus, priest.hero], [guardStatus, guard.hero]] as const) {
    const fighter = state.combat!.combatants.find(({ id }) => id === hero.id)!;
    await expect(status).toContainText(`${fighter.hp}/${fighter.maxHp} HP`);
  }
  const budget = actions.locator(".combat-turn-budget");
  await expect(budget).toContainText(/Bonus action\s*Available/);
  await actions.getByRole("button", { name: "All actions", exact: true }).click();
  await actions.getByRole("button", { name: "Bonus actions", exact: true }).click();
  const bonusPick = actions.getByRole("combobox", { name: "Bonus spell or strike" });
  await expect(bonusPick.locator("option")).toHaveCount(2);
  await bonusPick.selectOption("shield_of_faith");
  await actions.getByRole("button", { name: `Target ${guard.hero.name} (ally)` }).click();
  await expect(actions.getByRole("combobox", { name: "Target", exact: true })).toHaveValue(guard.hero.id);
  await actions.getByRole("button", { name: "Cast spell", exact: true }).click();
  await expect(guardStatus).toContainText("Shield of Faith");
  await expect(priestStatus).toContainText("Concentrating: Shield of Faith");
  await expect(budget).toContainText(/Bonus action\s*Spent/);
  await expect(budget.locator("div").filter({ has: priestPage.getByText("Action", { exact: true }) })).toContainText("Available");
  await expect(actions.getByRole("button", { name: "Cast spell", exact: true })).toBeDisabled();
  await priestPage.getByRole("tab", { name: "Character" }).click();
  const armor = guard.sheet.locator(".stat").filter({ hasText: "Armor" }).locator("strong");
  await expect(armor).toHaveText(String(guard.hero.ac + 2));
  await expect(priest.sheet.locator(".slot-row").first()).toContainText("3/4");
  await expect(priestAtTable.locator(".sheet-table-resources")).toContainText("ConcentrationShield of Faith");
  await expect(priest.sheet.getByRole("status", { name: "Recent character changes" })).toContainText("Level 1 · 1 slot spent");
  await json(await request.post("/api/table/combat/actions", {
    headers: priest.headers, data: { kind: "dodge", turnId: state.combat?.turn?.id },
  }));
  await expect(priest.sheet.getByText("Conditions: dodging")).toBeVisible();
  await expect(priest.sheet.getByRole("status", { name: "Recent character changes" })).toContainText("Gained dodging");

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
  await expect(priestAtTable.locator(".sheet-table-resources")).toContainText("ConcentrationNone");
  await json(await request.post("/api/table/end-combat", { headers: hostHeaders }));
  await expect(priest.sheet.getByText("Conditions: dodging")).toHaveCount(0);
  await expect(priest.sheet.locator(".slot-row").first()).toContainText("3/4");
});
