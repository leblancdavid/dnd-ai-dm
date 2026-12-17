import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { EventSourceParserStream } from "eventsource-parser/stream";
import type {
  CampaignPlayView,
  Character,
  ChatMessage,
  CombatState,
  Player,
  SeatInfo,
  SessionResponse,
  StoryPage,
  TableEvent,
  TableState,
} from "@dnd/shared";
import {
  CAMPAIGN_LENGTHS,
  CAMPAIGN_SCOPE,
  CampaignPlanSchema,
  characterSupplies,
  shortRestWindow,
  DEFAULT_ONE_OFF_HOURS,
  DEFAULT_DECISION_LEADER_LIMIT,
  DEFAULT_PARTY_RANGE,
  ExplorationSpellCastSchema,
  ONE_OFF_HOURS,
  ONE_OFF_PACING,
  encounterMonsters,
  plannedPartySize,
  RULESET,
  STORY_PAGE_SIZE,
} from "@dnd/shared";
import { advanceTurn, awardXp, canSeeCombatant, characterWeapon, combatArmorClass, combatAttackMode, combatTurn, encounterDestinations, encounterIllumination, encounterLayout, healingBlocked, inspirationUses, pendingAbilityIncreases, reconcileSpellConditions, resolveMonsterTurn, resolveShieldReaction, startCombat } from "@dnd/rules-engine";

// Configure the server before importing it: it opens SQLite and reads mode
// flags at module load. The test run uses a throwaway database and mock
// narration, never the developer's data or an OpenAI key.
process.env.DM_MODE = "mock";
process.env.OPENAI_API_KEY = "";
process.env.SCENE_IMAGE_AUTO_GENERATE = "true";
process.env.SCENE_IMAGE_LOCAL_URL = "";
process.env.LOG_LEVEL = "silent";
process.env.LOREKEEPER_NO_LISTEN = "1";
process.env.DB_PATH = path.join(
  tmpdir(),
  `lorekeeper-test-${process.pid}-${randomUUID()}.db`,
);

const { app } = await import("../src/index");

type Method = "GET" | "POST" | "PATCH" | "DELETE";

interface ApiResult {
  status: number;
  body: unknown;
}

/** Calls a route the same way a real client would, but without a socket. */
async function api(
  method: Method,
  url: string,
  options: { token?: string; body?: unknown } = {},
): Promise<ApiResult> {
  const response = await app.inject({
    method,
    url,
    headers: {
      ...(options.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    payload:
      options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  let body: unknown = null;
  if (response.body) {
    try {
      body = JSON.parse(response.body);
    } catch {
      body = response.body;
    }
  }
  return { status: response.statusCode, body };
}

async function table(token: string): Promise<TableState> {
  const response = await api("GET", "/api/table", { token });
  assert.equal(response.status, 200);
  return response.body as TableState;
}

async function rollPendingDamage(token: string) {
  const turn = (await table(token)).combat?.turn;
  assert.ok(turn?.pendingAttack?.damage, "A hit should wait for the player to roll damage");
  return api("POST", "/api/table/combat/actions", {
    token, body: { kind: "roll-attack-damage", turnId: turn.id, id: turn.pendingAttack.id },
  });
}

async function startSession(token: string) {
  const response = await api("PATCH", "/api/table/session", { token, body: { status: "active" } });
  assert.equal(response.status, 200);
}

/** Waits until the server finishes a DM turn and the table is no longer resolving. */
async function settled(token: string): Promise<TableState> {
  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    const state = await table(token);
    if (state.turn.mode !== "resolving") return state;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("The table stayed in 'resolving' longer than expected.");
}

function findPlayer(players: Player[], id: string): Player {
  const player = players.find((candidate) => candidate.id === id);
  if (!player) throw new Error(`Player ${id} missing from the table.`);
  return player;
}

it("automatically illustrates the shared opening and omits scene images from backups", async (test) => {
  const { env } = await import("../src/env");
  const { expireSceneImages, insertMessage, sceneImageLifetimeMs } = await import("../src/db");
  const base64 = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
  let finishImage!: () => void;
  const imageGate = new Promise<void>((resolve) => { finishImage = resolve; });
  const fetchImage = test.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.openai.com/v1/images/generations");
    const { model, quality } = JSON.parse(String(init.body));
    assert.equal(model, env.sceneImageOpenAIModel);
    assert.equal(quality, env.sceneImageOpenAIQuality);
    assert.match(String(init.body), /watercolor/i);
    assert.match(String(init.body), /Drowned Lantern/);
    assert.doesNotMatch(String(init.body), /secret|hidden passage/i);
    await imageGate;
    return Response.json({ data: [{ b64_json: base64 }] });
  });
  const previousKey = env.openaiKey;
  const previousLocalUrl = env.sceneImageLocalUrl;
  env.openaiKey = "test-image-key";
  env.sceneImageLocalUrl = "";
  try {
    const campaign = { name: "The Lantern Bridge", setting: "a river village", tone: "hopeful" };
    const host = (await api("POST", "/api/campaigns", { body: campaign })).body as SessionResponse;
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Iri" },
    })).body as SessionResponse;
    const otherHost = (await api("POST", "/api/campaigns", { body: campaign })).body as SessionResponse;
    assert.equal(host.state.sceneImagesEnabled, true);
    assert.equal(player.state.sceneImagesEnabled, undefined);
    await startSession(host.token);

    const passage = (await table(player.token)).messages[0];
    const privateId = randomUUID();
    insertMessage({ ...passage, id: privateId, privateTo: [], narration: ["A hidden passage."] });
    const url = `/api/table/scene-images/${passage.id}`;
    assert.equal((await api("GET", url, { token: player.token })).status, 404);
    assert.equal((await api("POST", url, { token: player.token })).status, 403);
    assert.equal((await api("POST", `/api/table/scene-images/${privateId}`, { token: host.token })).status, 404);
    assert.equal(fetchImage.mock.callCount(), 1);
    finishImage();
    for (let attempt = 0; attempt < 20; attempt++) {
      if ((await table(player.token)).messages[0]?.hasSceneImage) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal((await api("POST", url, { token: host.token })).status, 204);
    assert.equal(fetchImage.mock.callCount(), 1);
    assert.equal((await table(player.token)).messages.find(({ id }) => id === passage.id)?.hasSceneImage, true);
    assert.equal((await api("GET", url, { token: otherHost.token })).status, 404);

    async function assertImage(path: string, token: string) {
      const image = await app.inject({ url: path, headers: { authorization: `Bearer ${token}` } });
      assert.equal(image.statusCode, 200);
      assert.equal(image.headers["content-type"], "image/webp");
      assert.equal(image.rawPayload.toString("base64"), base64);
    }
    await assertImage(url, player.token);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = restored.body as SessionResponse;
    const restoredPassage = copy.state.messages.find(({ content }) => content === passage.content);
    assert.ok(restoredPassage);
    assert.equal(restoredPassage.hasSceneImage, undefined);
    assert.equal((await api("GET", `/api/table/scene-images/${restoredPassage.id}`, { token: copy.token })).status, 404);

    assert.ok(expireSceneImages(Date.now() + sceneImageLifetimeMs).some(({ id }) => id === passage.id));
    assert.equal((await api("GET", url, { token: player.token })).status, 404);
    assert.equal((await table(player.token)).messages.find(({ id }) => id === passage.id)?.content, passage.content);
  } finally {
    finishImage();
    env.openaiKey = previousKey;
    env.sceneImageLocalUrl = previousLocalUrl;
  }
});

it("loads a bounded live log and pages older entries with seat privacy intact", async () => {
  const { insertMessage } = await import("../src/db");
  const host = (await api("POST", "/api/campaigns", { body: { setting: "A marsh", tone: "hopeful" } })).body as SessionResponse;
  const player = (await api("POST", "/api/join", {
    body: { code: host.state.campaign.joinCode, name: "Iri" },
  })).body as SessionResponse;
  const createdAt = new Date().toISOString();
  const publicIds = Array.from({ length: STORY_PAGE_SIZE + 5 }, () => randomUUID());
  for (const [index, id] of publicIds.entries()) {
    const message: ChatMessage = {
      id, campaignId: host.state.campaign.id, role: "assistant", authorId: null,
      authorName: "Dungeon Master", content: `Entry ${index}`, toolEvents: [], createdAt,
    };
    insertMessage(message);
    if (index === 3) insertMessage({ ...message, id: randomUUID(), privateTo: [], content: "Host-only note" });
  }

  assert.deepEqual((await table(player.token)).messages.map(({ id }) => id), publicIds.slice(-STORY_PAGE_SIZE));
  const url = "/api/table/story/history";
  const recent = (await api("GET", url, { token: player.token })).body as StoryPage;
  assert.equal(recent.olderCursor, publicIds[5]);
  const older = (await api("GET", `${url}?before=${recent.olderCursor}`, { token: player.token })).body as StoryPage;
  assert.deepEqual(older.messages.map(({ id }) => id), publicIds.slice(0, 5));
  assert.equal(older.olderCursor, null);
  const hostOlder = (await api("GET", `${url}?before=${recent.olderCursor}`, { token: host.token })).body as StoryPage;
  assert.ok(hostOlder.messages.some(({ content }) => content === "Host-only note"));
  const privateId = hostOlder.messages.find(({ content }) => content === "Host-only note")!.id;
  const history = async (query: string, token = player.token) =>
    (await api("GET", `${url}?${query}`, { token })).body as StoryPage;
  assert.deepEqual((await history("search=eNtRy%200")).messages.map(({ id }) => id), [publicIds[0]]);
  const names = await history("search=Dungeon%20Master");
  assert.equal(names.messages.length, 20);
  assert.ok(names.olderCursor);
  const olderNames = await history(`search=Dungeon%20Master&before=${names.olderCursor}`);
  assert.ok(olderNames.messages.every(({ id }) => !names.messages.some((message) => message.id === id)));
  assert.deepEqual((await history("search=Host-only")).messages, []);
  assert.deepEqual((await history("search=Host-only", host.token)).messages.map(({ id }) => id), [privateId]);
  assert.deepEqual((await history(`around=${privateId}`)).messages, []);
  assert.deepEqual((await history(`around=${publicIds[3]}`)).messages.map(({ id }) => id), publicIds.slice(0, 8));

  const backup = (await api("GET", "/api/table/export", { token: host.token })).body as { messages: ChatMessage[] };
  assert.equal(backup.messages.length, publicIds.length + 1);
});

it("keeps local scene generation on demand when automatic rendering is off and retries after an outage", async (test) => {
  const { env } = await import("../src/env");
  const { insertMessage } = await import("../src/db");
  const { default: sharp } = await import("sharp");
  const png = await sharp({
    create: { width: 1152, height: 768, channels: 3, background: "navy" },
  }).png().toBuffer();
  const previousKey = env.openaiKey;
  const previousAutoGenerate = env.sceneImageAutoGenerate;
  const previousLocalUrl = env.sceneImageLocalUrl;
  const previousProfile = env.sceneImageLocalProfile;
  const previousSteps = env.sceneImageLocalSteps;
  env.openaiKey = "";
  env.sceneImageAutoGenerate = false;
  env.sceneImageLocalUrl = "http://127.0.0.1:1234";
  env.sceneImageLocalProfile = "sd15";
  env.sceneImageLocalSteps = 32;

  let online = false;
  const fetchImage = test.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "http://127.0.0.1:1234/sdapi/v1/txt2img");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    const { prompt, negative_prompt, width, height, steps } = JSON.parse(String(init.body));
    assert.match(prompt, /^Moonlight on the harbor.*watercolor/);
    assert.match(negative_prompt, /extra hands.*extra ears/);
    assert.equal(steps, 32);
    if (!online) {
      assert.deepEqual([width, height], [768, 512]);
      throw new TypeError("fetch failed");
    }
    assert.deepEqual([width, height], [1152, 768]);
    return Response.json({ images: [png.toString("base64")] });
  });

  try {
    const campaign = { name: "The Harbor", setting: "a port town", tone: "hopeful" };
    const host = (await api("POST", "/api/campaigns", { body: campaign })).body as SessionResponse;
    assert.equal(host.state.sceneImagesEnabled, true);
    await startSession(host.token);
    const opening = (await table(host.token)).messages[0];
    assert.ok(opening?.narration?.length);
    assert.equal(fetchImage.mock.callCount(), 0);
    const messageId = randomUUID();
    insertMessage({
      id: messageId, campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", content: "Moonlight on the harbor.",
      narration: ["Moonlight on the harbor."], toolEvents: [], createdAt: new Date().toISOString(),
    });
    const url = `/api/table/scene-images/${messageId}`;
    const auth = { token: host.token };
    env.openaiKey = "unused-cloud-key";
    const failed = await api("POST", url, auth);
    assert.equal(failed.status, 502);
    assert.match(JSON.stringify(failed.body), /SCENE_IMAGE_LOCAL_URL/);
    assert.equal(fetchImage.mock.callCount(), 1);
    assert.equal((await api("GET", url, auth)).status, 404);

    online = true;
    env.sceneImageLocalProfile = "sdxl";
    env.openaiKey = "";
    assert.equal((await api("POST", url, auth)).status, 204);
    assert.equal((await api("POST", url, auth)).status, 204);
    assert.equal(fetchImage.mock.callCount(), 2);
    const image = await app.inject({ url, headers: { authorization: `Bearer ${host.token}` } });
    assert.equal(image.statusCode, 200);
    assert.equal(image.headers["content-type"], "image/webp");
    const { format, width, height } = await sharp(image.rawPayload).metadata();
    assert.deepEqual({ format, width, height }, { format: "webp", width: 1152, height: 768 });
  } finally {
    env.openaiKey = previousKey;
    env.sceneImageAutoGenerate = previousAutoGenerate;
    env.sceneImageLocalUrl = previousLocalUrl;
    env.sceneImageLocalProfile = previousProfile;
    env.sceneImageLocalSteps = previousSteps;
  }
});

it("validates class and level before saving a combat-ready kit, style and subclass together", async () => {
  const host = (await api("POST", "/api/campaigns", {
    body: { setting: "Training yard", tone: "heroic", levelRange: { min: 3, max: 3 } },
  })).body as SessionResponse;
  const { token } = (await api("POST", "/api/join", {
    body: { code: host.state.campaign.joinCode, name: "Ash" },
  })).body as SessionResponse;
  const create = (choices: object) => api("POST", "/api/table/characters", { token, body: {
    name: "Ash", ancestry: "Human", className: "fighter", ...choices,
  } });
  assert.equal((await create({ startingLoadout: "knives" })).status, 400);
  assert.equal((await create({ startingPath: "devotion" })).status, 400);
  assert.equal((await create({ className: "paladin", startingPath: "devotion", startingStyle: "archery" })).status, 400);
  assert.equal((await table(token)).characters.length, 0);
  const made = await create({ startingLoadout: "guard", startingStyle: "defense", startingPath: "champion" });
  assert.equal(made.status, 200);
  const backup = await api("GET", "/api/table/export", { token: host.token });
  const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
  assert.equal(restored.status, 201);
  const hero = (restored.body as SessionResponse).state.characters[0];
  assert.deepEqual(hero.martialTraining, { archetype: "champion", styles: ["defense"] });
  assert.equal(hero.supplies?.equipment?.shield, "shield");
  assert.equal(hero.ac, 19);
});

it("applies a deferred Draconic Bloodline once, including after restoring the character", async () => {
  const host = (await api("POST", "/api/campaigns", {
    body: { setting: "A dragon's court", tone: "heroic", levelRange: { min: 3, max: 3 } },
  })).body as SessionResponse;
  const { token } = (await api("POST", "/api/join", {
    body: { code: host.state.campaign.joinCode, name: "Vale" },
  })).body as SessionResponse;
  const create = (choices: object) => api("POST", "/api/table/characters", {
    token, body: { name: "Vale", ancestry: "Human", className: "sorcerer", ...choices },
  });
  assert.equal((await create({ className: "wizard", startingDraconicBloodline: "red" })).status, 400);
  const created = await create({});
  assert.equal(created.status, 200);
  const hero = created.body as Character;
  await startSession(host.token);
  const choose = (owner: string, revision: number) => api("POST", `/api/table/characters/${hero.id}/supplies`, {
    token: owner, body: { kind: "draconic-bloodline", dragon: "gold", revision },
  });
  const selected = await choose(token, characterSupplies(hero).revision);
  assert.equal(selected.status, 200);
  const trained = selected.body as Character;
  assert.equal(trained.maxHp, hero.maxHp + 3);
  assert.equal(trained.ac, hero.ac + 3);
  assert.equal((await choose(token, characterSupplies(trained).revision)).status, 409);
  const { resolveSkillCheck } = await import("../src/tools");
  const social = { skill: "persuasion", dc: 15, reason: "Negotiate with the dragon" } as const;
  assert.equal(resolveSkillCheck(trained, { ...social, withDragon: true }).modifier,
    resolveSkillCheck(trained, social).modifier + trained.proficiencyBonus);
  const backup = await api("GET", "/api/table/export", { token: host.token });
  const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
  assert.equal(imported.status, 201);
  const copy = (imported.body as SessionResponse).state.characters[0];
  assert.equal(copy.supplies?.draconicBloodline, "gold");
  assert.equal(copy.hp, trained.hp);
  assert.equal(copy.maxHp, trained.maxHp);
  assert.equal(copy.ac, trained.ac);
});

it("validates and restores ancestry and class choices for a new SRD character", async () => {
  const created = await api("POST", "/api/campaigns", {
    body: { name: "The Moonlit Archive", setting: "a forest city", tone: "hopeful" },
  });
  assert.equal(created.status, 200);
  const host = created.body as SessionResponse;
  const joined = await api("POST", "/api/join", {
    body: { code: host.state.campaign.joinCode, name: "Iri" },
  });
  assert.equal(joined.status, 200);
  const { token } = joined.body as SessionResponse;
  const lineage = { key: "half_elf", abilityChoices: ["dex", "con"], skillChoices: ["arcana", "stealth"] };
  const input = { name: "Iri", ancestry: "Half-Elf", className: "bard", lineage };
  const url = "/api/table/characters";
  const invalid = await api("POST", url, { token, body: { ...input, classSkills: ["arcana", "performance", "persuasion"] } });
  assert.equal(invalid.status, 400);
  const result = await api("POST", url, { token, body: { ...input, classSkills: ["insight", "performance", "persuasion"] } });
  assert.equal(result.status, 200);
  const hero = result.body as Character;
  assert.deepEqual(hero.abilities, { cha: 17, dex: 15, con: 14, wis: 12, int: 10, str: 8 });
  assert.deepEqual(hero.skills, ["insight", "performance", "persuasion", "arcana", "stealth"]);
  assert.deepEqual((await table(token)).characters[0].lineage, lineage);

  const exported = await api("GET", "/api/table/export", { token: host.token });
  assert.equal(exported.status, 200);
  const restored = await api("POST", "/api/campaigns/import", { body: exported.body });
  assert.equal(restored.status, 201);
  const copied = (restored.body as SessionResponse).state.characters[0];
  assert.deepEqual(copied.lineage, lineage);
  assert.deepEqual(copied.abilities, hero.abilities);
});

describe("multiplayer turn loop", () => {
  let hostToken = "";
  let hostSeatCode = "";
  let joinCode = "";

  let p1Id = "";
  let p1Token = "";
  let p1SeatCode = "";
  let p1CharacterId = "";

  let p2Id = "";
  let p2Token = "";
  let p2SeatCode = "";
  let p2CharacterId = "";

  let p3Id = "";
  let p3Token = "";

  it("creates a campaign in the waiting room with a join code", async () => {
    const created = await api("POST", "/api/campaigns", {
      body: {
        name: "The Drowned Bell",
        setting: "a rain-soaked frontier town",
        tone: "grim",
      },
    });
    assert.equal(created.status, 200);

    const session = created.body as {
      token: string;
      seatCode: string;
      state: TableState;
    };
    hostToken = session.token;
    hostSeatCode = session.seatCode;

    assert.match(hostSeatCode, /^[A-Z2-9]{6}$/);
    assert.equal(session.state.me.role, "dm");
    assert.equal(session.state.campaign.name, "The Drowned Bell");
    assert.match(session.state.campaign.joinCode, /^[A-Z2-9]{5}$/);
    joinCode = session.state.campaign.joinCode;

    assert.equal(session.state.play.session.status, "lobby");
    assert.deepEqual(session.state.messages, []);
  });

  it("joins two heroes and one spectator by code", async () => {
    const first = await api("POST", "/api/join", {
      body: { code: joinCode, name: "Ada" },
    });
    assert.equal(first.status, 200);
    const firstSession = first.body as {
      token: string;
      seatCode: string;
      state: TableState;
    };
    p1Id = firstSession.state.me.id;
    p1Token = firstSession.token;
    p1SeatCode = firstSession.seatCode;

    const second = await api("POST", "/api/join", {
      body: { code: joinCode, name: "Bri" },
    });
    assert.equal(second.status, 200);
    const secondSession = second.body as {
      token: string;
      seatCode: string;
      state: TableState;
    };
    p2Id = secondSession.state.me.id;
    p2Token = secondSession.token;
    p2SeatCode = secondSession.seatCode;

    const spectator = await api("POST", "/api/join", {
      body: { code: joinCode, name: "Cass" },
    });
    assert.equal(spectator.status, 200);
    const spectatorSession = spectator.body as {
      token: string;
      state: TableState;
    };
    p3Id = spectatorSession.state.me.id;
    p3Token = spectatorSession.token;

    assert.equal(new Set([p1Id, p2Id, p3Id]).size, 3);
    assert.notEqual(p1Token, p2Token);
  });

  it("builds characters and derives their combat stats", async () => {
    await startSession(hostToken);
    const fighter = await api("POST", "/api/table/characters", {
      token: p1Token,
      body: { name: "Ada Vell", ancestry: "Human", className: "fighter" },
    });
    assert.equal(fighter.status, 200);
    const fighterBody = fighter.body as Character;
    p1CharacterId = fighterBody.id;
    assert.equal(fighterBody.playerId, p1Id);
    assert.equal(fighterBody.hp, fighterBody.maxHp);
    assert.ok(fighterBody.maxHp >= 12);
    assert.deepEqual(fighterBody.slotsUsed, []);

    const barbarian = await api("POST", "/api/table/characters", {
      token: p2Token,
      body: { name: "Bri Stone", ancestry: "Half-orc", className: "barbarian" },
    });
    assert.equal(barbarian.status, 200);
    const barbarianBody = barbarian.body as Character;
    p2CharacterId = barbarianBody.id;
    assert.equal(barbarianBody.playerId, p2Id);

    const state = await table(hostToken);
    assert.deepEqual(
      state.characters.map((character) => character.name),
      ["Ada Vell", "Bri Stone"],
    );
    assert.equal(state.turn.mode, "exploration");
  });

  it("waits for every hero before narrating free-play actions", async () => {
    const before = await table(hostToken);
    const prompt = before.play.session.decision;
    assert.ok(prompt?.automatic);
    assert.deepEqual(prompt.playerIds, [p1Id, p2Id]);
    assert.equal((await table(p3Token)).play.session.decision?.question, null);
    const answerUrl = `/api/table/decisions/${prompt.id}/answer`;
    const submitted = await api("POST", answerUrl, {
      token: p1Token,
      body: { kind: "custom", content: "I study the drowned bell." },
    });
    assert.equal(submitted.status, 202);
    const waiting = await table(p2Token);
    assert.deepEqual(waiting.play.session.decision?.waitingPlayerIds, [p2Id]);
    assert.deepEqual(waiting.messages, before.messages);
    assert.equal((await api("POST", answerUrl, {
      token: p1Token, body: { kind: "pass" },
    })).status, 409);
    assert.equal((await api("POST", `/api/table/decisions/${prompt.id}/pass`, {
      token: hostToken, body: { playerId: p2Id },
    })).status, 202);

    const after = await settled(hostToken);
    assert.ok(after.messages.length > before.messages.length);

    const lastUser = [...after.messages]
      .reverse()
      .find((message) => message.role === "user");
    assert.equal(lastUser?.content, "I study the drowned bell.");
    assert.equal(lastUser?.authorId, p1Id);

    const narrated = after.messages
      .slice(before.messages.length)
      .find(
        (message: ChatMessage) =>
          message.role === "assistant" &&
          message.content.includes("(Mock DM)"),
      );
    assert.ok(narrated);
    assert.equal(after.turn.mode, "exploration");
    assert.notEqual(after.play.session.decision?.id, prompt.id);
  });

  it("lets only the host start combat, and resolves enemy turns first", async (t) => {
    const forbidden = await api("POST", "/api/table/combat/start", {
      token: p1Token,
      body: { monsters: [{ kind: "goblin", count: 1 }] },
    });
    assert.equal(forbidden.status, 403);

    const rolls = [0.1, 0.2, 0.9, 0.95, 0.8, 0];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const started = await api("POST", "/api/table/combat/start", {
      token: hostToken,
      body: {
        monsters: [{ kind: "goblin", count: 2 }],
        reason: "They crawl out of the marsh.",
      },
    });
    assert.equal(started.status, 200);

    const state = await table(hostToken);
    assert.equal(state.combat?.active, true);
    assert.equal(state.combat?.combatants.length, 4);
    assert.ok((state.combat?.round ?? 0) >= 1);
    assert.equal(state.turn.mode, "combat");

    // The engine resolves any enemy that won initiative, so a live hero owns
    // the turn rather than the language model.
    assert.ok([p1Id, p2Id].includes(state.turn.activePlayerId ?? ""));
    const activePlayer = findPlayer(
      state.players,
      state.turn.activePlayerId ?? "",
    );
    assert.ok(activePlayer.characterId);
    const opening = state.messages.findIndex(({ narration }) => narration?.includes("They crawl out of the marsh."));
    const attack = state.messages.findIndex(({ toolEvents }) => toolEvents.some(({ name }) => name === "attack"));
    assert.ok(opening >= 0 && attack > opening);
    assert.ok(state.messages[attack].narration?.length);
  });

  it("refuses a hero who does not own the active turn", async () => {
    const state = await table(hostToken);
    const activeId = state.turn.activePlayerId;
    assert.ok(activeId);

    const idle =
      activeId === p1Id
        ? { id: p2Id, token: p2Token }
        : { id: p1Id, token: p1Token };
    const rejected = await api("POST", "/api/table/actions", {
      token: idle.token,
      body: { content: "I swing at a goblin." },
    });
    assert.equal(rejected.status, 409);
    assert.match((rejected.body as { error: string }).error, /turn/);
  });

  it("blocks new characters until combat ends", async () => {
    const blocked = await api("POST", "/api/table/characters", {
      token: p3Token,
      body: { name: "Cass", ancestry: "Elf", className: "rogue" },
    });
    assert.equal(blocked.status, 409);
  });

  it("logs free-text intent and advances only when the hero ends their turn", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const state = await table(hostToken);
    const activeId = state.turn.activePlayerId;
    assert.ok(activeId);
    const actor =
      activeId === p1Id
        ? { id: p1Id, token: p1Token }
        : { id: p2Id, token: p2Token };

    assert.ok(state.combat);
    const beforeTurn = combatTurn(state.combat).id;
    const submitted = await api("POST", "/api/table/actions", {
      token: actor.token,
      body: { content: "I strike at the nearest goblin." },
    });
    assert.equal(submitted.status, 202);

    const logged = await table(hostToken);
    assert.equal(logged.messages.at(-1)?.content, "I strike at the nearest goblin.");
    assert.equal(logged.turn.activePlayerId, actor.id);
    assert.equal(logged.combat?.turn?.proposal?.content, "I strike at the nearest goblin.");
    const ended = await api("POST", "/api/table/combat/actions", {
      token: actor.token,
      body: { kind: "end-turn", turnId: beforeTurn },
    });
    assert.equal(ended.status, 200);
    const after = await table(hostToken);
    assert.equal(after.combat?.active, true);
    assert.equal(after.turn.mode, "combat");
    assert.ok(after.turn.activePlayerId);
    assert.notEqual(combatTurn(after.combat).id, beforeTurn);
    assert.equal(after.combat?.turn?.proposal, undefined);

    const current = after.combat?.combatants[after.combat.turnIndex];
    assert.equal(current?.kind, "pc");
    assert.ok((current?.hp ?? 0) > 0);
  });

  it("lets the host end combat and keeps the party's hit points", async () => {
    const ended = await api("POST", "/api/table/end-combat", {
      token: hostToken,
    });
    assert.equal(ended.status, 200);

    const state = await settled(hostToken);
    assert.equal(state.combat, null);
    assert.equal(state.turn.mode, "exploration");
    assert.match(state.messages.at(-1)?.narration?.join(" ") ?? "", /The fighting stops/);
    assert.ok(state.play.session.decision?.suggestions.length);
    for (const character of state.characters) {
      assert.ok(character.hp > 0);
    }
  });

  it("waits for every player initiative roll before committing the turn order", async (t) => {
    const settings = "/api/table/initiative-settings";
    assert.equal((await api("PATCH", settings, { token: p1Token, body: { manualInitiative: true } })).status, 403);
    assert.equal((await api("PATCH", settings, { token: hostToken, body: { manualInitiative: true } })).status, 200);
    const rolls = [0, 0.4, 0.95];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await api("POST", "/api/table/combat/start", {
      token: hostToken, body: { monsters: [{ kind: "goblin", count: 1 }] },
    })).status, 200);

    const pending = await settled(hostToken);
    assert.ok(pending.combat);
    const encounterId = combatTurn(pending.combat).id;
    assert.equal(pending.turn.activeCombatantId, null);
    assert.deepEqual(pending.combat.combatants.filter(({ awaitingInitiative }) => awaitingInitiative).map(({ id }) => id).sort(),
      [p1CharacterId, p2CharacterId].sort());
    assert.equal((await api("POST", "/api/table/advance", { token: hostToken })).status, 409);
    const roll = (token: string, characterId: string) => api("POST", "/api/table/combat/initiative", {
      token, body: { encounterId, characterId },
    });
    assert.equal((await roll(p1Token, p2CharacterId)).status, 403);
    assert.equal((await roll(p1Token, p1CharacterId)).status, 200);
    assert.equal((await roll(p1Token, p1CharacterId)).status, 409);
    const halfway = await table(hostToken);
    assert.equal(halfway.turn.activeCombatantId, null);
    assert.equal(halfway.messages.filter(({ toolEvents }) => toolEvents.some(({ name }) => name === "initiative")).length, 1);
    const backup = await api("GET", "/api/table/export", { token: hostToken });
    assert.equal(backup.status, 200);
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = (restored.body as SessionResponse).state;
    assert.equal(copy.play.session.manualInitiative, true);
    assert.equal(copy.turn.activeCombatantId, null);
    assert.deepEqual(copy.combat?.combatants.map(({ initiative, awaitingInitiative }) => ({ initiative, awaitingInitiative })),
      halfway.combat?.combatants.map(({ initiative, awaitingInitiative }) => ({ initiative, awaitingInitiative })));

    assert.equal((await roll(p2Token, p2CharacterId)).status, 200);
    const active = await settled(hostToken);
    assert.equal(active.turn.activeCombatantId, p2CharacterId);
    assert.ok(active.combat?.combatants.every(({ awaitingInitiative }) => !awaitingInitiative));
    assert.ok(active.messages.some(({ content }) => content.startsWith("**Initiative order:**")));
    assert.equal((await api("PATCH", settings, { token: hostToken, body: { manualInitiative: false } })).status, 200);
    assert.equal((await api("POST", "/api/table/end-combat", { token: hostToken })).status, 200);
    await settled(hostToken);
  });

  it("lets owners edit their hero and the host edit any hero", async () => {
    const own = await api("PATCH", `/api/table/characters/${p1CharacterId}`, {
      token: p1Token,
      body: {
        name: "Ada the Unbroken",
        backstory: "Sworn to the drowned bell.",
        notes: "Owes the ferryman a coin.",
      },
    });
    assert.equal(own.status, 200);
    const ownBody = own.body as Character;
    assert.equal(ownBody.name, "Ada the Unbroken");
    assert.equal(ownBody.backstory, "Sworn to the drowned bell.");
    assert.equal(ownBody.notes, "Owes the ferryman a coin.");

    const foreign = await api(
      "PATCH",
      `/api/table/characters/${p1CharacterId}`,
      { token: p2Token, body: { name: "Not Ada" } },
    );
    assert.equal(foreign.status, 403);

    const hosted = await api("PATCH", `/api/table/characters/${p2CharacterId}`, {
      token: hostToken,
      body: { ancestry: "Goliath" },
    });
    assert.equal(hosted.status, 200);

    const state = await table(hostToken);
    assert.equal(
      state.characters.find((character) => character.id === p1CharacterId)?.name,
      "Ada the Unbroken",
    );
    assert.equal(
      state.characters.find((character) => character.id === p2CharacterId)
        ?.ancestry,
      "Goliath",
    );
  });

  it("awards experience host-only and levels the hero", async () => {
    const forbidden = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/xp`,
      { token: p1Token, body: { amount: 300, reason: "Solo claim" } },
    );
    assert.equal(forbidden.status, 403);

    const before = await table(hostToken);
    const beforeHero = before.characters.find(
      (character) => character.id === p1CharacterId,
    );
    assert.ok(beforeHero);
    assert.equal(beforeHero.level, 1);

    const awarded = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/xp`,
      {
        token: hostToken,
        body: { amount: 6_500, reason: "Cleared the drowned crypt" },
      },
    );
    assert.equal(awarded.status, 200);
    const result = awarded.body as {
      character: Character;
      levelsGained: number;
    };
    assert.equal(result.levelsGained, 4);
    assert.equal(result.character.level, 5);
    assert.equal(result.character.xp, 6_500);
    assert.equal(result.character.proficiencyBonus, 3);
    assert.ok(result.character.maxHp > beforeHero.maxHp);

    const after = await table(hostToken);
    const persisted = after.characters.find(
      (character) => character.id === p1CharacterId,
    );
    assert.equal(persisted?.level, 5);
    assert.equal(persisted?.xp, 6_500);
    assert.equal(persisted?.maxHp, result.character.maxHp);
  });

  it("spends a pending ability score increase and re-derives stats", async () => {
    const before = await table(hostToken);
    const hero = before.characters.find(
      (character) => character.id === p1CharacterId,
    );
    assert.ok(hero);
    assert.equal(hero.level, 5);
    assert.equal(pendingAbilityIncreases(hero), 1);
    const conBefore = hero.abilities.con;
    const maxHpBefore = hero.maxHp;

    const foreign = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/ability-increase`,
      {
        token: p2Token,
        body: { increases: [{ ability: "con", amount: 2 }] },
      },
    );
    assert.equal(foreign.status, 403);

    const raised = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/ability-increase`,
      {
        token: p1Token,
        body: { increases: [{ ability: "con", amount: 2 }] },
      },
    );
    assert.equal(raised.status, 200);
    const updated = raised.body as Character;
    assert.equal(updated.abilities.con, conBefore + 2);
    assert.ok(updated.maxHp > maxHpBefore);
    assert.equal(updated.asiTaken, 1);
    assert.equal(pendingAbilityIncreases(updated), 0);

    const spent = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/ability-increase`,
      {
        token: p1Token,
        body: { increases: [{ ability: "str", amount: 2 }] },
      },
    );
    assert.equal(spent.status, 409);

    const after = await table(hostToken);
    const persisted = after.characters.find(
      (character) => character.id === p1CharacterId,
    );
    assert.equal(persisted?.abilities.con, conBefore + 2);
    assert.equal(persisted?.asiTaken, 1);
  });

  it("takes a feat instead of an ability score increase", async () => {
    const awarded = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/xp`,
      {
        token: hostToken,
        body: { amount: 7_500, reason: "Feat training" },
      },
    );
    assert.equal(awarded.status, 200);
    const leveled = (awarded.body as { character: Character }).character;
    assert.equal(leveled.level, 6);
    assert.equal(pendingAbilityIncreases(leveled), 1);

    const foreign = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/feat`,
      { token: p2Token, body: { feat: "tough" } },
    );
    assert.equal(foreign.status, 403);

    const taken = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/feat`,
      { token: p1Token, body: { feat: "tough" } },
    );
    assert.equal(taken.status, 200);
    const updated = taken.body as Character;
    assert.deepEqual(updated.feats, ["tough"]);
    assert.equal(updated.asiTaken, 2);
    assert.equal(updated.maxHp, leveled.maxHp + 12);
    assert.equal(pendingAbilityIncreases(updated), 0);

    const again = await api(
      "POST",
      `/api/table/characters/${p1CharacterId}/feat`,
      { token: p1Token, body: { feat: "alert" } },
    );
    assert.equal(again.status, 409);

    const after = await table(hostToken);
    const persisted = after.characters.find(
      (character) => character.id === p1CharacterId,
    );
    assert.deepEqual(persisted?.feats, ["tough"]);
    assert.equal(persisted?.maxHp, updated.maxHp);
  });

  it("prepares leveled spells for a caster and blocks other players", async () => {
    const created = await api("POST", "/api/table/characters", {
      token: p3Token,
      body: { name: "Mira Quill", ancestry: "Elf", className: "wizard" },
    });
    assert.equal(created.status, 200);
    const wizard = created.body as Character;
    assert.ok(wizard.preparedSpells.length > 0);

    const foreign = await api(
      "POST",
      `/api/table/characters/${wizard.id}/prepared-spells`,
      { token: p1Token, body: { spells: ["magic_missile"] } },
    );
    assert.equal(foreign.status, 403);

    const prepared = await api(
      "POST",
      `/api/table/characters/${wizard.id}/prepared-spells`,
      {
        token: p3Token,
        body: { spells: ["thunderwave", "magic_missile"] },
      },
    );
    assert.equal(prepared.status, 200);
    const updated = prepared.body as Character;
    assert.deepEqual(updated.preparedSpells, ["magic_missile", "thunderwave"]);

    const invalid = await api(
      "POST",
      `/api/table/characters/${wizard.id}/prepared-spells`,
      { token: p3Token, body: { spells: ["cure_wounds"] } },
    );
    assert.equal(invalid.status, 409);

    const after = await table(hostToken);
    const persisted = after.characters.find(
      (character) => character.id === wizard.id,
    );
    assert.deepEqual(persisted?.preparedSpells, [
      "magic_missile",
      "thunderwave",
    ]);
  });

  it("reclaims a seat with a recovery code and retires the old token", async () => {
    const reclaimed = await api("POST", "/api/join", {
      body: { code: joinCode, name: "Bri Stone", seatCode: p2SeatCode },
    });
    assert.equal(reclaimed.status, 200);

    const session = reclaimed.body as {
      token: string;
      seatCode: string;
      state: TableState;
    };
    assert.equal(session.state.me.id, p2Id);
    assert.equal(session.state.me.characterId, p2CharacterId);
    assert.notEqual(session.token, p2Token);
    assert.notEqual(session.seatCode, p2SeatCode);

    const oldDevice = await api("GET", "/api/table", { token: p2Token });
    assert.equal(oldDevice.status, 401);

    const seat = await api("GET", "/api/table/seat", { token: session.token });
    assert.equal(seat.status, 200);
    assert.equal(
      (seat.body as { seatCode: string }).seatCode,
      session.seatCode,
    );

    p2Token = session.token;
    p2SeatCode = session.seatCode;
  });

  it("lets the host rename, rotate and remove seats", async () => {
    const forbidden = await api("GET", "/api/table/seats", { token: p1Token });
    assert.equal(forbidden.status, 403);

    const list = await api("GET", "/api/table/seats", { token: hostToken });
    assert.equal(list.status, 200);
    const seats = (list.body as { seats: SeatInfo[] }).seats;
    assert.equal(
      seats.find((seat) => seat.playerId === p1Id)?.seatCode,
      p1SeatCode,
    );

    const renamed = await api("PATCH", `/api/table/players/${p1Id}`, {
      token: hostToken,
      body: { name: "Ada the Bold" },
    });
    assert.equal(renamed.status, 200);
    let state = await table(hostToken);
    assert.equal(findPlayer(state.players, p1Id).name, "Ada the Bold");

    const rotated = await api("POST", `/api/table/players/${p1Id}/seat-code`, {
      token: hostToken,
    });
    assert.equal(rotated.status, 200);
    const freshCode = (rotated.body as { seatCode: string }).seatCode;
    assert.notEqual(freshCode, p1SeatCode);
    p1SeatCode = freshCode;

    const nonHostKick = await api("DELETE", `/api/table/players/${p3Id}`, {
      token: p1Token,
    });
    assert.equal(nonHostKick.status, 403);

    const kicked = await api("DELETE", `/api/table/players/${p2Id}`, {
      token: hostToken,
    });
    assert.equal(kicked.status, 200);

    const removedDevice = await api("GET", "/api/table", { token: p2Token });
    assert.equal(removedDevice.status, 401);

    state = await table(hostToken);
    assert.ok(!state.players.some((player) => player.id === p2Id));
    const orphan = state.characters.find(
      (character) => character.id === p2CharacterId,
    );
    assert.equal(orphan?.playerId, null);
    assert.ok(
      state.characters.some(
        (character) => character.id === p1CharacterId,
      ),
    );
  });

  it("exports a host-only backup and restores combat into a separate table", async () => {
    const url = "/api/table/export";
    assert.equal((await api("GET", url)).status, 401);
    assert.equal((await api("GET", url, { token: p1Token })).status, 403);

    const started = await api("POST", "/api/table/combat/start", {
      token: hostToken,
      body: { monsters: [{ kind: "goblin", count: 1 }] },
    });
    assert.equal(started.status, 200);
    const original = await table(hostToken);
    assert.ok(original.combat?.active);

    const exported = await api("GET", url, { token: hostToken });
    assert.equal(exported.status, 200);
    const serialized = JSON.stringify(exported.body);
    for (const credential of [joinCode, hostToken, hostSeatCode, p1Token, p1SeatCode]) {
      assert.ok(!serialized.includes(`"${credential}"`));
    }

    const backup = exported.body as { version: number; players: Player[]; play?: unknown };
    const importUrl = "/api/campaigns/import";
    assert.equal((await api("POST", importUrl, {
      body: { ...backup, version: 999 },
    })).status, 400);
    assert.equal((await api("POST", importUrl, {
      body: { ...backup, players: backup.players.filter((player) => player.role !== "dm") },
    })).status, 400);

    const restored = await api("POST", importUrl, { body: backup });
    assert.equal(restored.status, 201);
    const session = restored.body as SessionResponse;
    const copy = session.state;
    assert.notEqual(session.token, hostToken);
    assert.notEqual(copy.campaign.id, original.campaign.id);
    assert.notEqual(copy.campaign.joinCode, joinCode);
    assert.equal(copy.campaign.summary, original.campaign.summary);
    assert.equal(copy.me.role, "dm");

    const ada = findPlayer(original.players, p1Id);
    const restoredAda = copy.players.find((player) => player.name === ada.name);
    assert.ok(restoredAda);
    assert.notEqual(restoredAda.id, ada.id);
    const originalHero = original.characters.find((hero) => hero.id === p1CharacterId);
    const restoredHero = copy.characters.find((hero) => hero.id === restoredAda.characterId);
    assert.ok(originalHero && restoredHero);
    assert.notEqual(restoredHero.id, originalHero.id);
    assert.deepEqual(restoredHero, {
      ...originalHero,
      id: restoredHero.id,
      campaignId: copy.campaign.id,
      playerId: restoredAda.id,
    });

    assert.ok(copy.combat?.active);
    assert.equal(copy.combat.round, original.combat.round);
    assert.equal(copy.combat.turnIndex, original.combat.turnIndex);
    assert.deepEqual(
      copy.combat.combatants.map(({ name, hp, initiative }) => ({ name, hp, initiative })),
      original.combat.combatants.map(({ name, hp, initiative }) => ({ name, hp, initiative })),
    );
    assert.ok(copy.combat.combatants.some(
      (combatant) => combatant.id === restoredHero.id && combatant.playerId === restoredAda.id,
    ));
    assert.deepEqual(
      copy.messages.map(({ content, toolEvents }) => ({ content, toolEvents })),
      original.messages.map(({ content, toolEvents }) => ({ content, toolEvents })),
    );
    assert.ok(copy.messages.some((message) => message.authorId === restoredAda.id));

    const listed = await api("GET", "/api/table/seats", { token: session.token });
    assert.equal(listed.status, 200);
    const { seats } = listed.body as { seats: SeatInfo[] };
    const restoredSeat = seats.find((seat) => seat.playerId === restoredAda.id);
    assert.ok(restoredSeat);
    const reclaimed = await api("POST", "/api/join", {
      body: {
        code: copy.campaign.joinCode,
        name: restoredAda.name,
        seatCode: restoredSeat.seatCode,
      },
    });
    assert.equal(reclaimed.status, 200);
    assert.equal((reclaimed.body as SessionResponse).state.me.characterId, restoredHero.id);
    assert.equal((await table(p1Token)).campaign.id, original.campaign.id);

    const { play: _play, ...legacyBackup } = backup;
    const legacy = await api("POST", importUrl, { body: { ...legacyBackup, version: 1 } });
    assert.equal(legacy.status, 201);
    assert.equal((legacy.body as SessionResponse).state.plan, undefined);
    assert.equal((legacy.body as SessionResponse).state.play.session.status, "active");
  });
});

describe("campaign plans and session decisions", () => {
  it("keeps independent decision queues for two five-player scenes and applies the host's leader limit", async () => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A town divided by a river", tone: "tense", decisionLeaderLimit: 2 },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const host = created.body as SessionResponse;
    const players: SessionResponse[] = [];
    for (const name of ["Ada", "Bri", "Cal", "Dee", "Eli", "Fay", "Gil", "Hal", "Ira", "Jay"]) {
      const joined = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      players.push(player);
      assert.equal((await api("POST", "/api/table/characters", {
        token: player.token, body: { name: `${name} Reed`, className: "fighter", ancestry: "Human" },
      })).status, 200);
    }
    const ids = players.map(({ state }) => state.me.id);
    const scenes = [
      { location: "the market", playerIds: ids.slice(0, 5) },
      { location: "the wharf", playerIds: ids.slice(5) },
    ];
    await startSession(host.token);
    assert.deepEqual((await settled(host.token)).play.session.decision?.playerIds, ids.slice(0, 2));
    assert.equal((await api("PATCH", "/api/table/party-scenes", { token: host.token, body: scenes })).status, 200);

    const promptScene = async (scene: string, leaders: string[]) => {
      const opened = await api("POST", "/api/table/decisions", {
        token: host.token, body: { playerId: null, scene, question: `What happens at ${scene}?`, suggestions: [] },
      });
      assert.equal(opened.status, 201, JSON.stringify(opened.body));
      const prompt = (opened.body as CampaignPlayView).session.decision!;
      assert.deepEqual(prompt.playerIds, leaders);
      return prompt;
    };
    const finish = async (prompt: NonNullable<CampaignPlayView["session"]["decision"]>) => {
      const outsider = players.find(({ state: { me } }) =>
        !prompt.playerIds.includes(me.id) && !prompt.rotation?.followerIds.includes(me.id));
      assert.ok(outsider);
      assert.equal((await table(outsider.token)).play.session.decision?.question, null);
      for (const { token, state: { me } } of players) {
        if (prompt.playerIds.includes(me.id)) {
          assert.equal((await api("POST", `/api/table/decisions/${prompt.id}/answer`, { token, body: { kind: "nothing" } })).status, 202);
        } else if (prompt.rotation?.followerIds.includes(me.id)) {
          assert.equal((await api("POST", `/api/table/decisions/${prompt.id}/follow`, { token, body: { leaderId: prompt.playerIds[0] } })).status, 202);
        }
      }
      await settled(host.token);
    };
    await finish(await promptScene("the market", ids.slice(0, 2)));
    await finish(await promptScene("the wharf", ids.slice(5, 7)));
    await finish(await promptScene("the market", ids.slice(2, 4)));
    assert.deepEqual((await table(host.token)).play.session.decision?.playerIds, [ids[4], ids[0]]);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const restoredState = (restored.body as SessionResponse).state;
    const restoredIds = restoredState.players.filter(({ role }) => role === "player").map(({ id }) => id);
    assert.deepEqual(restoredState.play.session.decision?.playerIds, [restoredIds[4], restoredIds[0]]);

    const setLimit = (token: string, limit: number | "all") =>
      api("PATCH", "/api/table/decision-leader-limit", { token, body: { limit } });
    assert.equal((await setLimit(players[0].token, "all")).status, 403);
    assert.equal((await setLimit(host.token, 0)).status, 400);
    assert.equal((await setLimit(host.token, "all")).status, 200);
    const everyone = await promptScene("the wharf", [...ids.slice(7), ...ids.slice(5, 7)]);
    assert.equal(everyone.rotation, undefined);
  });

  it("rotates eight seats through shared prompts and saves follow choices independently of leader answers", async () => {
    const { getCampaignPlay } = await import("../src/db");
    const created = await api("POST", "/api/campaigns", { body: { setting: "A fork in the road", tone: "tense" } });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const host = created.body as SessionResponse;
    const players: SessionResponse[] = [];
    for (const name of ["Ada", "Bri", "Cal", "Dee", "Eli", "Fay", "Gil", "Hal"]) {
      const joined = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      players.push(player);
      assert.equal((await api("POST", "/api/table/characters", {
        token: player.token, body: { name: `${name} Reed`, className: "fighter", ancestry: "Human" },
      })).status, 200);
    }
    const ids = players.map(({ state }) => state.me.id);
    const answer = (token: string, id: string, body: unknown = { kind: "nothing" }) =>
      api("POST", `/api/table/decisions/${id}/answer`, { token, body });
    const follow = (token: string, id: string, leaderId: string | null) =>
      api("POST", `/api/table/decisions/${id}/follow`, { token, body: { leaderId } });

    await startSession(host.token);
    const first = (await settled(host.token)).play.session.decision!;
    assert.deepEqual(first.playerIds, ids.slice(0, 3));
    assert.deepEqual(first.rotation?.waitingFollowerIds, ids.slice(3));
    assert.equal((await answer(players[3].token, first.id)).status, 403);
    assert.equal((await follow(players[3].token, first.id, ids[4])).status, 400);
    assert.equal((await follow(players[0].token, first.id, ids[1])).status, 403);
    assert.equal((await answer(players[0].token, first.id, { kind: "custom", content: "I climb the steep wall." })).status, 202);
    assert.equal((await answer(players[1].token, first.id, { kind: "custom", secret: true, content: "I hide the map." })).status, 202);
    assert.equal((await answer(players[2].token, first.id)).status, 202);
    const waiting = (await table(players[3].token)).play.session.decision!;
    assert.deepEqual(waiting.waitingPlayerIds, []);
    assert.deepEqual(waiting.rotation?.publicAnswers.map(({ playerId }) => playerId), [ids[0], ids[2]]);
    assert.equal((await follow(players[3].token, first.id, ids[0])).status, 202);
    assert.equal((await follow(players[3].token, first.id, null)).status, 409);
    assert.equal((await table(players[3].token)).play.session.decision?.rotation?.ownChoice?.leaderId, ids[0]);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state;
    const copiedIds = copy.players.filter(({ role }) => role === "player").map(({ id }) => id);
    assert.deepEqual(copy.play.session.decision?.playerIds, copiedIds.slice(0, 3));
    assert.deepEqual(copy.play.session.decision?.rotation?.waitingFollowerIds, copiedIds.slice(4));

    assert.equal((await api("POST", `/api/table/decisions/${first.id}/pass`, {
      token: host.token, body: { playerId: ids[4] },
    })).status, 202);
    for (const index of [5, 6, 7]) {
      assert.equal((await follow(players[index].token, first.id, null)).status, 202);
    }
    const check = (await settled(players[0].token)).play.session.decision!;
    assert.equal(check.skillCheck?.skill, "athletics");
    const checkBackup = await api("GET", "/api/table/export", { token: host.token });
    const restoredCheck = await api("POST", "/api/campaigns/import", { body: checkBackup.body });
    assert.equal(restoredCheck.status, 201, JSON.stringify(restoredCheck.body));
    const checkCopy = (restoredCheck.body as SessionResponse).state;
    assert.equal(checkCopy.play.session.decision?.skillCheck?.skill, "athletics");
    const checkCopyIds = checkCopy.players.filter(({ role }) => role === "player").map(({ id }) => id);
    assert.deepEqual(getCampaignPlay(checkCopy.campaign.id).session.decisionLeaderQueue,
      [...checkCopyIds.slice(3), ...checkCopyIds.slice(0, 3)]);
    assert.equal((await answer(players[0].token, check.id, { kind: "roll" })).status, 202);

    for (const [round, leaders] of [[3, 4, 5], [6, 7, 0], [1, 2, 3]].entries()) {
      const state = await settled(host.token);
      const prompt = state.play.session.decision!;
      assert.deepEqual(prompt.playerIds, leaders.map((index) => ids[index]));
      if (round === 2) break;
      for (const { token, state: { me } } of players) {
        const response = prompt.playerIds.includes(me.id)
          ? await answer(token, prompt.id)
          : await follow(token, prompt.id, prompt.playerIds[0]);
        assert.equal(response.status, 202);
      }
    }
  });

  it("waits for each acting player to roll a skill check before resolving the round", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "a river outpost", tone: "tense", difficulty: "challenging" },
    })).body as SessionResponse;
    const join = async (name: string) => {
      const response = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
      const player = response.body as SessionResponse;
      assert.equal((await api("POST", "/api/table/characters", {
        token: player.token, body: { name: `${name} Reed`, className: "fighter", ancestry: "Human" },
      })).status, 200);
      return player;
    };
    const ada = await join("Ada");
    const bri = await join("Bri");
    await startSession(host.token);
    const opened = await settled(ada.token);
    assert.match(opened.messages[0].narration!.join(" "), /Ada Reed.*Bri Reed/);
    const initial = opened.play.session.decision!;
    const answer = (token: string, id: string, body: unknown) =>
      api("POST", `/api/table/decisions/${id}/answer`, { token, body });

    assert.equal((await answer(ada.token, initial.id, { kind: "roll" })).status, 400);
    assert.equal((await answer(ada.token, initial.id, { kind: "custom", content: "I swim across the raging river." })).status, 202);
    assert.equal((await answer(bri.token, initial.id, { kind: "custom", content: "I inspect the scarf for clues." })).status, 202);
    const crossing = await settled(ada.token);
    const athletics = crossing.play.session.decision!;
    assert.equal(athletics.skillCheck?.skill, "athletics");
    assert.equal(athletics.playerId, ada.state.me.id);
    const observer = await table(bri.token);
    assert.equal(observer.play.session.decision?.skillCheck, undefined);
    const announcement = observer.messages.at(-1)!;
    assert.equal(announcement.authorName, "Dungeon Master");
    assert.match(announcement.content, /Ada, roll for Athletics/);
    const intentions = [
      "Ada’s plan: “I swim across the raging river.”",
      "Bri’s plan: “I inspect the scarf for clues.”",
    ];
    assert.deepEqual(announcement.narration, [...intentions, announcement.content.split("\n\n").at(-1)]);
    assert.equal(crossing.messages.flatMap(({ toolEvents }) => toolEvents).length, 0);
    assert.equal((await answer(bri.token, athletics.id, { kind: "roll" })).status, 403);
    assert.equal((await answer(ada.token, athletics.id, { kind: "custom", content: "I rolled a 20." })).status, 400);
    assert.equal((await answer(ada.token, athletics.id, { kind: "roll" })).status, 202);
    assert.equal((await answer(ada.token, athletics.id, { kind: "roll" })).status, 409);

    const inspection = await settled(bri.token);
    const investigation = inspection.play.session.decision!;
    assert.equal(investigation.skillCheck?.skill, "investigation");
    assert.equal(investigation.playerId, bri.state.me.id);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    assert.equal((restored.body as SessionResponse).state.play.session.decision?.skillCheck?.skill, "investigation");
    assert.equal((await answer(bri.token, investigation.id, { kind: "roll" })).status, 202);

    const finished = await settled(bri.token);
    assert.equal(finished.play.session.decision?.skillCheck, undefined);
    assert.match(finished.messages.at(-1)!.narration!.join(" "), /faces of Ada, Bri as/);
    for (const intent of intentions) {
      assert.equal(finished.messages.flatMap(({ narration }) => narration ?? []).filter((part) => part === intent).length, 1);
    }
    const rolls = finished.messages.flatMap(({ toolEvents }) => toolEvents).filter(({ name }) => name === "ability_check");
    assert.equal(rolls.length, 2);
    const result = rolls[0].result as { check: { natural: number; total: number }; modifier: number };
    assert.equal(result.modifier, athletics.skillCheck?.modifier);
    assert.equal(result.check.total, result.check.natural + result.modifier);
  });

  it("pauses a timed prompt, restores the remaining time, and resolves without waiting for missed answers", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A collapsing bridge", tone: "tense" },
    })).body as SessionResponse;
    const [ada, bri] = await Promise.all(["Ada", "Bri"].map(async (name) => (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name },
    })).body as SessionResponse));
    await startSession(host.token);
    const settings = (token: string, seconds: number) =>
      api("PATCH", "/api/table/decision-settings", { token, body: { seconds } });
    assert.equal((await settings(bri.token, 10)).status, 403);
    assert.equal((await settings(host.token, 301)).status, 400);
    assert.equal((await settings(host.token, 10)).status, 200);
    const ask = (timeLimitSeconds: number) => api("POST", "/api/table/decisions", {
      token: host.token,
      body: { playerId: null, question: "The last plank is giving way. What do you do?", suggestions: [], timeLimitSeconds },
    });
    assert.equal((await ask(4)).status, 400);
    const opened = await ask(5);
    assert.equal(opened.status, 201);
    const decision = (opened.body as CampaignPlayView).session.decision!;
    assert.ok(decision.timer && "endsAt" in decision.timer);
    assert.ok(decision.timer.endsAt - decision.timer.serverTime <= 5_000);
    assert.equal((await settings(host.token, 60)).status, 200);
    const answerUrl = `/api/table/decisions/${decision.id}/answer`;
    const answer = (token: string, content: string) => api("POST", answerUrl, {
      token, body: { kind: "custom", content },
    });
    assert.equal((await answer(ada.token, "I grab the rail.")).status, 202);
    const waiting = (await table(bri.token)).play.session.decision!;
    assert.deepEqual(waiting.waitingPlayerIds, [bri.state.me.id]);
    assert.ok(waiting.timer && "endsAt" in waiting.timer && waiting.timer.endsAt > waiting.timer.serverTime);
    assert.equal(waiting.timer.endsAt, decision.timer.endsAt);
    const pause = await api("PATCH", "/api/table/session", { token: host.token, body: { status: "paused" } });
    assert.equal(pause.status, 200);
    const pausedTimer = (await table(bri.token)).play.session.decision?.timer;
    assert.ok(pausedTimer && "remainingMs" in pausedTimer && pausedTimer.remainingMs > 0);
    assert.equal((await answer(bri.token, "I run.")).status, 409);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = imported.body as SessionResponse;
    assert.equal(restored.state.play.session.decisionTimeSeconds, 60);
    const restoredTimer = restored.state.play.session.decision?.timer;
    assert.ok(restoredTimer && "remainingMs" in restoredTimer);
    assert.equal(restoredTimer.remainingMs, pausedTimer.remainingMs);
    assert.equal(restored.state.play.session.decision?.waitingPlayerIds.length, 1);

    await startSession(host.token);
    const deadline = Date.now() + 8000;
    let state = await table(host.token);
    while (state.play.session.decision?.id === decision.id && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      state = await table(host.token);
    }
    const outcome = await settled(host.token);
    assert.notEqual(outcome.play.session.decision?.id, decision.id);
    assert.equal(outcome.messages.filter(({ content }) => /Time’s up.*Bri/.test(content)).length, 1);
    assert.equal(outcome.messages.filter(({ content }) => content === "I grab the rail.").length, 1);
    assert.ok(!outcome.messages.some(({ authorId }) => authorId === bri.state.me.id));
    assert.equal((await answer(bri.token, "I run.")).status, 409);
  });

  it("targets split scenes and specific responders, rotates the spotlight, and reunites the party", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A riverside market", tone: "mysterious" },
    })).body as SessionResponse;
    const [ada, bri, cal, dev] = await Promise.all(["Ada", "Bri", "Cal", "Dev"].map(async (name) => {
      const player = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      assert.equal((await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className: "fighter", ancestry: "Human" },
      })).status, 200);
      return player;
    }));
    const seat = (player: SessionResponse) => player.state.me.id;
    await startSession(host.token);
    const setDetail = (token: string, storyDetail: string) =>
      api("PATCH", "/api/table/story-detail", { token, body: { storyDetail } });
    assert.equal((await setDetail(ada.token, "rich")).status, 403);
    assert.equal((await setDetail(host.token, "invalid")).status, 400);
    assert.equal((await setDetail(host.token, "rich")).status, 200);
    const setDisruption = (token: string, disruptiveActions: string) =>
      api("PATCH", "/api/table/disruptive-actions", { token, body: { disruptiveActions } });
    assert.equal((await setDisruption(ada.token, "redirect")).status, 403);
    assert.equal((await setDisruption(host.token, "invalid")).status, 400);
    assert.equal((await setDisruption(host.token, "redirect")).status, 200);
    const setSplitTurns = (token: string, splitSceneTurns: number) =>
      api("PATCH", "/api/table/split-scene-turns", { token, body: { splitSceneTurns } });
    assert.equal((await setSplitTurns(ada.token, 3)).status, 403);
    assert.equal((await setSplitTurns(host.token, 4)).status, 400);
    assert.equal((await setSplitTurns(host.token, 3)).status, 200);
    const scenes = [
      { location: "the market", playerIds: [seat(ada), seat(bri), seat(dev)] },
      { location: "the wharf", playerIds: [seat(cal)] },
    ];
    assert.equal((await api("PATCH", "/api/table/party-scenes", { token: host.token, body: scenes })).status, 200);
    const prompt = async (player: SessionResponse) => (await table(player.token)).play.session.decision!;
    const answer = (player: SessionResponse, id: string) => api("POST", `/api/table/decisions/${id}/answer`, {
      token: player.token, body: { kind: "nothing" },
    });
    assert.equal((await prompt(ada)).scene, "the market");
    assert.equal((await prompt(cal)).question, null);
    const request = (responders: string[]) => api("POST", "/api/table/decisions", {
      token: host.token, body: { playerId: null, scene: "the market", responders, question: "Check the stalls?", suggestions: [] },
    });
    assert.equal((await request([seat(ada), seat(cal)])).status, 400);
    assert.equal((await request([seat(ada), seat(bri)])).status, 201);
    const subset = await prompt(ada);
    assert.equal((await prompt(dev)).question, null);
    assert.equal((await answer(dev, subset.id)).status, 403);
    assert.equal((await answer(ada, subset.id)).status, 202);
    assert.deepEqual((await prompt(bri)).waitingPlayerIds, [seat(bri)]);
    assert.equal((await answer(bri, subset.id)).status, 202);
    assert.equal((await settled(host.token)).play.session.spotlightRounds, 1);
    for (let round = 2; round <= 3; round += 1) {
      const market = await prompt(ada);
      assert.equal(market.scene, "the market");
      assert.equal(market.playerIds.length, 3);
      assert.equal((await prompt(cal)).question, null);
      for (const player of [ada, bri, dev]) assert.equal((await answer(player, market.id)).status, 202);
      const state = await settled(host.token);
      const passage = state.messages.slice(round === 3 ? -2 : -1).flatMap((message) => message.narration ?? []).join("\n");
      assert.match(passage, /the voice at the door falls quiet/);
      if (round < 3) {
        assert.doesNotMatch(passage, /the wharf.*Cal/);
        assert.equal(state.play.session.spotlightRounds, round);
      } else {
        assert.match(passage, /the wharf.*Cal\./);
        assert.deepEqual(state.messages.at(-1)?.privateTo, [seat(cal)]);
        assert.equal(state.play.session.spotlightRounds, undefined);
      }
    }
    assert.equal((await prompt(ada)).question, null);
    assert.deepEqual((await prompt(cal)).playerIds, [seat(cal)]);
    assert.equal((await api("PATCH", "/api/table/story-language", {
      token: host.token, body: { storyLanguage: "children" },
    })).status, 200);
    const {getCampaignPlay,saveCampaignPlay}=await import("../src/db");
    const {emptyMemory,storyReminder,withdrawIntent}=await import("../src/story-state");
    const original=getCampaignPlay(host.state.campaign.id);
    const memory=original.narrative ??= emptyMemory();
    const privateTask="Inspect the hidden manifest";
    (memory.actions ??= []).push({actionId:"wharf-inspection",playerId:seat(cal),location:"the wharf",
      witnesses:[seat(cal)],intent:privateTask,status:"interrupted"});
    memory.mechanisms=[{index:0,locked:true,completedSteps:1,progress:"The damper sticks.",witnesses:[seat(cal)]}];
    saveCampaignPlay(host.state.campaign.id,original);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = (await api("POST", "/api/campaigns/import", { body: backup.body })).body as SessionResponse;
    assert.equal(restored.state.play.session.storyDetail, "rich");
    assert.equal(restored.state.play.session.storyLanguage, "children");
    assert.equal(restored.state.play.session.disruptiveActions, "redirect");
    assert.equal(restored.state.play.session.splitSceneTurns, 3);
    assert.equal(restored.state.play.session.partyScenes?.[0]?.location, "the wharf");
    assert.deepEqual(restored.state.play.session.decision?.playerIds, [
      restored.state.players.find(({ name }) => name === "Cal")?.id,
    ]);
    const imported=getCampaignPlay(restored.state.campaign.id);
    const owner=restored.state.players.find(p=>p.name==="Cal")!.id;
    const other=restored.state.players.find(p=>p.name==="Ada")!.id;
    assert.notEqual(owner,seat(cal));
    assert.deepEqual(imported.narrative?.mechanisms,[{...memory.mechanisms[0],witnesses:[owner]}]);
    const reminder=storyReminder(imported,owner,false,[owner,other]).join(" ");
    assert.ok(reminder.includes(privateTask));
    const cancel=reminder.match(/Withdraw my action: reference [a-f0-9]{10}/)![0];
    assert.ok(!storyReminder(imported,other,false,[owner,other]).join(" ").includes(privateTask));
    assert.ok(!storyReminder(imported,restored.state.me.id,true,[owner,other]).join(" ").includes(privateTask));
    assert.equal(withdrawIntent(imported.narrative!,other,cancel),undefined);
    assert.equal(withdrawIntent(imported.narrative!,owner,cancel),"wharf-inspection");
    assert.ok(imported.narrative!.mechanisms![0].locked);
    assert.equal((await setSplitTurns(host.token, 1)).status, 200);
    assert.equal((await answer(cal, (await prompt(cal)).id)).status, 202);
    assert.equal((await settled(host.token)).play.session.partyScenes?.[0].location, "the market");
    assert.equal((await prompt(cal)).question, null);
    assert.equal((await api("PATCH", "/api/table/party-scenes", { token: host.token, body: [] })).status, 200);
    const reunited = await prompt(ada);
    assert.equal(reunited.playerIds.length, 3);
    assert.equal(reunited.rotation?.followerIds.length, 1);
  });
  it("gives only alerted split-party heroes travel turns and adds them to combat on arrival", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A riverside market", tone: "mysterious" },
    })).body as SessionResponse;
    const [market, wharf, road] = await Promise.all(["Ada", "Bri", "Cal"].map(async (name) => {
      const player = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className: "fighter", ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token: player.token, seat: player.state.me.id, id: (created.body as Character).id };
    }));
    await startSession(host.token);
    assert.equal((await api("PATCH", "/api/table/party-scenes", { token: host.token, body: [
      { location: "the market", playerIds: [market.seat] },
      { location: "the wharf", playerIds: [wharf.seat] },
      { location: "the road", playerIds: [road.seat] },
    ] })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "goblin", count: 1 }],
      layout: "close-quarters",
      approaches: [
        { location: "the wharf", distanceFeet: 65, aware: true },
        { location: "the road", distanceFeet: 600, aware: false },
      ],
    } })).status, 200);
    const choose = (token: string, turnId: string, characterId: string, choice: string) =>
      api("POST", "/api/table/combat/travel", { token, body: { turnId, characterId, choice } });

    const first = await settled(host.token);
    assert.ok(first.combat);
    const firstTurn = combatTurn(first.combat).id;
    assert.deepEqual(first.combat.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id), [market.id]);
    assert.equal(first.turn.activePlayerId, null);
    assert.ok(!(await table(road.token)).combat?.travel?.some(({ characterId }) => characterId === road.id));
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 409);
    assert.equal((await choose(road.token, firstTurn, road.id, "dash")).status, 409);
    assert.equal((await choose(road.token, firstTurn, road.id, "notify")).status, 403);
    assert.equal((await choose(market.token, firstTurn, wharf.id, "walk")).status, 403);
    assert.equal((await choose(wharf.token, firstTurn, wharf.id, "walk")).status, 200);

    const fighting = await settled(host.token);
    assert.ok(fighting.combat);
    assert.equal(fighting.combat.travel?.find(({ characterId }) => characterId === wharf.id)?.remainingFeet, 35);
    assert.equal(fighting.turn.activePlayerId, market.seat);
    assert.equal((await choose(wharf.token, firstTurn, wharf.id, "dash")).status, 409);
    const tacticalTurn = combatTurn(fighting.combat).id;
    assert.equal((await choose(host.token, tacticalTurn, road.id, "notify")).status, 200);
    assert.equal((await choose(road.token, tacticalTurn, road.id, "walk")).status, 409);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);

    const next = await settled(host.token);
    assert.ok(next.combat);
    assert.equal(next.combat.round, 2);
    const nextTurn = combatTurn(next.combat).id;
    assert.equal((await choose(wharf.token, nextTurn, wharf.id, "dash")).status, 200);
    const arrived = await table(host.token);
    assert.equal(arrived.combat?.combatants.find(({ id }) => id === wharf.id)?.zoneId, arrived.combat?.layout?.partyStart);
    assert.deepEqual(arrived.play.session.partyScenes?.[0]?.playerIds, [market.seat, wharf.seat]);
    assert.equal(arrived.turn.activePlayerId, null);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state;
    assert.deepEqual(copy.combat?.travel, [{
      characterId: copy.characters.find(({ name }) => name === "Cal")?.id,
      remainingFeet: 600, aware: true, actedRound: 1,
    }]);

    assert.equal((await choose(road.token, nextTurn, road.id, "hold")).status, 200);
    const stillFar = await settled(host.token);
    assert.equal(stillFar.combat?.travel?.[0]?.remainingFeet, 600);
    assert.ok(!stillFar.combat?.combatants.some(({ id }) => id === road.id));
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const ended = await settled(host.token);
    assert.equal(ended.combat, null);
    assert.deepEqual(ended.play.session.partyScenes?.[1]?.playerIds, [road.seat]);
  });
  it("creates valid, length-specific mock plans", async () => {
    const counts: number[] = [];
    for (const length of CAMPAIGN_LENGTHS) {
      const created = await api("POST", "/api/campaigns", {
        body: { setting: "The drowned coast", tone: "mysterious", length },
      });
      assert.equal(created.status, 200);
      const { state } = created.body as SessionResponse;
      const plan = CampaignPlanSchema.parse(state.plan);
      assert.equal(plan.length, length);
      assert.equal(plan.oneOffHours, length === "one-off" ? DEFAULT_ONE_OFF_HOURS : undefined);
      assert.equal(plan.ruleset, RULESET);
      assert.deepEqual(plan.partyRange, DEFAULT_PARTY_RANGE);
      assert.equal(state.play.length, length);
      assert.ok(state.play.openingArea);
      assert.ok(plan.mainStory.milestones.every(({ clue }) => clue?.discovery && clue.fallback));
      assert.ok(plan.preparation);
      assert.ok(plan.preparation.history.length >= CAMPAIGN_SCOPE[length].history);
      assert.ok(plan.preparation.puzzles.length >= CAMPAIGN_SCOPE[length].puzzles);
      assert.ok(plan.preparation.traps.length >= CAMPAIGN_SCOPE[length].traps);
      assert.ok(plan.preparation.rewards.length >= CAMPAIGN_SCOPE[length].rewards);
      counts.push(plan.mainStory.milestones.length);
    }
    assert.deepEqual(counts, [1, 2, 3, 4]);
  });

  it("scales one-off main routes to the requested duration", async () => {
    const brief = { setting: "The drowned coast", tone: "mysterious" };
    for (const hour of ONE_OFF_HOURS) {
      const created = await api("POST", "/api/campaigns", { body: { ...brief, oneOffHours: hour } });
      assert.equal(created.status, 200);
      const plan = CampaignPlanSchema.parse((created.body as SessionResponse).state.plan);
      assert.equal(plan.oneOffHours, hour);
      assert.equal(plan.mainStory.milestones.length, 1);
      const route = plan.oneOffRoute!;
      assert.equal(route.filter(({ kind }) => kind === "investigation").length, hour === 1 ? 1 : 0);
      assert.equal(route.filter(({ kind }) => kind === "puzzle").length, hour);
      assert.equal(route.filter(({ kind }) => kind === "combat").length, hour < 3 ? 1 : 2);
      assert.deepEqual(route.at(-1), { kind: "combat", index: plan.mainStory.climax?.encounterIndex });
      const { opening, beats, payoff } = ONE_OFF_PACING[hour];
      assert.equal(opening + beats.reduce((total, { minutes }) => total + minutes, 0) + payoff, hour * 60);
      if (hour === 1) {
        assert.equal(plan.encounters[route[0].index].kind, "exploration");
        assert.equal(CampaignPlanSchema.safeParse({ ...plan, oneOffRoute: route.slice(1) }).success, true,
          "Saved one-hour plans with the original route still load.");
        assert.equal(CampaignPlanSchema.safeParse({
          ...plan, oneOffRoute: [{ kind: "investigation", index: plan.mainStory.climax!.encounterIndex }, ...route.slice(1)],
        }).success, false);
      } else {
        assert.equal(CampaignPlanSchema.safeParse({ ...plan, oneOffRoute: route.slice(1) }).success, false);
      }
      assert.equal(CampaignPlanSchema.safeParse({
        ...plan, oneOffRoute: [{ kind: "puzzle", index: 15 }, ...route.slice(1)],
      }).success, false);
    }
    for (const body of [{ ...brief, oneOffHours: 0 }, { ...brief, oneOffHours: 2, length: "short" }]) {
      assert.equal((await api("POST", "/api/campaigns", { body })).status, 400);
    }
  });

  it("validates player ranges and saves one encounter roster per supported size", async () => {
    const brief = { setting: "A flooded village", tone: "hopeful" };
    for (const partyRange of [{ min: 5, max: 2 }, { min: 0, max: 2 }, { min: 5, max: 9 }]) {
      const rejected = await api("POST", "/api/campaigns", { body: { ...brief, partyRange } });
      assert.equal(rejected.status, 400);
    }

    for (const partyRange of [{ min: 1, max: 8 }, { min: 4, max: 4 }]) {
      const created = await api("POST", "/api/campaigns", { body: { ...brief, partyRange } });
      assert.equal(created.status, 200);
      const { state, token } = created.body as SessionResponse;
      const plan = CampaignPlanSchema.parse((await table(token)).plan);
      assert.deepEqual(plan, state.plan);
      assert.deepEqual(plan.partyRange, partyRange);
      const combat = plan.encounters.find(({ kind }) => kind === "combat");
      assert.ok(combat?.prep);
      assert.equal(combat.prep.partyVariants.length, partyRange.max - partyRange.min);
      for (let size = partyRange.min; size <= partyRange.max; size++) {
        assert.equal(encounterMonsters(combat, size).length, Math.ceil(size / 2));
      }
      assert.equal(plannedPartySize(partyRange, 0), partyRange.min);
      assert.equal(plannedPartySize(partyRange, 9), partyRange.max);
      if (partyRange.min < partyRange.max) {
        combat.prep.partyVariants.pop();
        assert.equal(CampaignPlanSchema.safeParse(plan).success, false);
      }
    }
  });

  it("enforces campaign entry levels as acts are completed and resets them on restart", async () => {
    const brief = { setting: "A flooded village", tone: "hopeful" };
    for (const [length, levelRange] of [
      ["one-off", { min: 3, max: 5 }],
      ["medium", { min: 5, max: 3 }],
      ["medium", { min: 1, max: 21 }],
    ]) {
      const rejected = await api("POST", "/api/campaigns", { body: { ...brief, length, levelRange } });
      assert.equal(rejected.status, 400);
    }

    const levelRange = { min: 3, max: 7 };
    const created = await api("POST", "/api/campaigns", { body: { ...brief, length: "medium", levelRange } });
    assert.equal(created.status, 200);
    const host = created.body as SessionResponse;
    const join = async (name: string, level: number) => {
      const joined = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      assert.equal(player.state.play.entryLevel, level);
      assert.deepEqual(player.state.play.levelRange, levelRange);
      return player.token;
    };
    const createHero = (token: string, level?: number) => api("POST", "/api/table/characters", {
      token, body: { name: "Scout", ancestry: "Human", className: "fighter", level },
    });
    const early = await join("Ada", 3);
    assert.equal((await createHero(early, 5)).status, 400);
    const earlyHero = await createHero(early);
    assert.equal(earlyHero.status, 200);
    const earlySupplies = (earlyHero.body as Character).supplies;
    assert.equal(earlySupplies?.equipment?.armor, "chain_mail");
    assert.equal(earlySupplies?.healingPotions, 0);
    await startSession(host.token);
    assert.equal((await table(early)).play.entryLevel, 3);

    let { revision } = (await table(host.token)).play.progress;
    for (const command of [
      { kind: "travel", areaId: "marsh" },
      { kind: "travel", areaId: "watch" },
      { kind: "exploration", entry: "milestone", index: 0, note: "The party found the safe route." },
    ]) {
      const result = await api("PATCH", "/api/table/progress", {
        token: host.token, body: { ...command, revision },
      });
      assert.equal(result.status, 200);
      revision++;
    }

    const late = await join("Bri", 5);
    assert.equal((await createHero(late, 3)).status, 400);
    const hero = await createHero(late, 5);
    assert.equal(hero.status, 200);
    assert.equal((hero.body as Character).level, 5);
    const lateSupplies = (hero.body as Character).supplies;
    assert.equal(lateSupplies?.equipment?.armor, "splint");
    assert.equal(lateSupplies?.healingPotions, 1);
    assert.ok(lateSupplies?.inventory?.some(({ item }) => item === "equipment:healers-kit"));

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    assert.equal(restored.play.entryLevel, 5);
    assert.deepEqual(restored.characters.find(({ level }) => level === 5)?.supplies, lateSupplies);
    const beforeRest = await table(host.token);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const context = createToolContext(beforeRest.campaign, beforeRest.players, beforeRest.characters, beforeRest.me, null);
    const rest = await buildTools(context).long_rest.execute!({}, {} as never);
    assert.ok("ok" in rest && rest.ok);
    assert.ok(context.party.every(({ supplies }) => supplies?.lastLongRestMinute !== undefined));
    assert.equal((await api("POST", "/api/table/story/restart", { token: host.token })).status, 204);
    const restarted = await table(late);
    assert.ok(restarted.characters.every(({ supplies }) => supplies?.lastLongRestMinute === undefined));
    assert.equal(restarted.play.entryLevel, 3);
    assert.deepEqual(restarted.characters.map(({ level }) => level).sort(), [3, 5]);
  });

  it("keeps player decisions through pause, seat recovery and backup restore", async () => {
    const created = await api("POST", "/api/campaigns", {
      body: { name: "The Journey", setting: "A flooded village", tone: "hopeful" },
    });
    assert.equal(created.status, 200);
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const code = host.state.campaign.joinCode;
    const join = async (name: string, seatCode?: string) => {
      const result = await api("POST", "/api/join", { body: { code, name, seatCode } });
      assert.equal(result.status, 200);
      return result.body as SessionResponse;
    };
    const player = await join("Ada");
    const observer = await join("Bri");
    assert.ok(host.state.plan);
    assert.equal(player.state.plan, undefined);
    assert.equal(player.state.campaign.summary, "");
    assert.equal(player.state.play.openingArea?.name, "Drowned Lantern");

    const question = "Which route would you take?";
    const request = { playerId: player.state.me.id, question, suggestions: ["Follow the causeway"] };
    const decisions = "/api/table/decisions";
    assert.equal((await api("POST", decisions, { token: player.token, body: request })).status, 403);
    assert.equal((await api("POST", decisions, { token: host.token, body: request })).status, 201);
    const decision = (await table(player.token)).play.session.decision;
    assert.ok(decision);
    assert.equal(decision.playerId, player.state.me.id);
    assert.equal(decision.question, question);
    const observing = await table(observer.token);
    assert.equal(observing.play.session.decision?.question, null);
    assert.deepEqual(observing.play.session.decision?.suggestions, []);
    assert.deepEqual(observing.play.session.decision?.waitingPlayerIds, [player.state.me.id]);
    assert.ok(observing.messages.every(({ content }) => !content.includes(question)));
    const answerUrl = `${decisions}/${decision.id}/answer`;
    const pass = { kind: "pass" };
    assert.equal((await api("POST", answerUrl, { token: observer.token, body: pass })).status, 403);
    assert.equal((await api("POST", "/api/table/actions", {
      token: player.token, body: { content: "A stale free-play action." },
    })).status, 409);

    const status = async (status: "active" | "paused", token = host.token) =>
      api("PATCH", "/api/table/session", { token, body: { status } });
    assert.equal((await status("paused", player.token)).status, 403);
    assert.equal((await status("paused")).status, 200);
    assert.equal((await table(observer.token)).play.session.recaps?.[0]?.pendingDecision, null);
    const recovered = await join("Ada", player.seatCode);
    assert.equal(recovered.state.play.session.status, "paused");
    assert.deepEqual(recovered.state.play.session.decision, decision);
    assert.equal((await api("POST", answerUrl, { token: recovered.token, body: pass })).status, 409);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    assert.equal(backup.status, 200);
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state;
    assert.deepEqual(copy.plan, host.state.plan);
    assert.equal(copy.play.session.status, "paused");
    assert.equal(copy.play.session.decision?.question, question);
    assert.notEqual(copy.play.session.decision?.id, decision.id);
    assert.equal(copy.play.session.decision?.playerId, copy.players.find(({ name }) => name === "Ada")?.id);

    const previousBackup = backup.body as { play: { plan: typeof host.state.plan; session: object } };
    const {
      preparation: _preparation, partyRange: _partyRange, levelRange: _levelRange,
      oneOffHours: _hours, oneOffRoute: _route, ...previousPlan
    } = host.state.plan;
    const { climax: _climax, ...previousStory } = previousPlan.mainStory;
    const previous = await api("POST", "/api/campaigns/import", {
      body: {
        ...previousBackup,
        play: {
          ...previousBackup.play,
          session: {
            ...previousBackup.play.session,
            decision: { ...request, id: decision.id },
          },
          plan: {
            ...previousPlan,
            mainStory: {
              ...previousStory,
              milestones: previousPlan.mainStory.milestones.map(({ areaId, objective }) => ({ areaId, objective })),
            },
            encounters: previousPlan.encounters.map(({ prep: _prep, ...encounter }) => encounter),
          },
        },
      },
    });
    assert.equal(previous.status, 201);
    assert.equal((previous.body as SessionResponse).state.plan?.preparation, undefined);

    const resumed = await status("active");
    assert.equal(resumed.status, 200);
    const { recaps, ...resumedSession } = (resumed.body as CampaignPlayView).session;
    assert.deepEqual(resumedSession, {
      status: "active",
      number: 2,
      storyLanguage: "adult",
      decisionLeaderLimit: DEFAULT_DECISION_LEADER_LIMIT,
      decision,
    });
    assert.equal(recaps?.length, 1);
    assert.equal(recaps[0].pendingDecision, question);
    assert.deepEqual(recaps, copy.play.session.recaps);
    assert.equal((await status("active")).status, 200);
    const submissions = await Promise.all([
      api("POST", answerUrl, { token: recovered.token, body: pass }),
      api("POST", answerUrl, { token: recovered.token, body: pass }),
    ]);
    assert.deepEqual(submissions.map(({ status }) => status).sort(), [202, 409]);
    const updated = await table(host.token);
    assert.equal(updated.play.session.decision, null);
    assert.equal(updated.play.session.number, 2);
    assert.equal(updated.messages.filter(({ content }) => content === "I pass the spotlight.").length, 1);
  });

  it("waits for the original party and resolves saved answers together once", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A river crossing", tone: "tense" },
    })).body as SessionResponse;
    await startSession(host.token);
    const code = host.state.campaign.joinCode;
    const join = async (name: string, seatCode?: string) => {
      const result = await api("POST", "/api/join", { body: { code, name, seatCode } });
      assert.equal(result.status, 200);
      return result.body as SessionResponse;
    };
    const ada = await join("Ada");
    const bri = await join("Bri");
    const cal = await join("Cal");
    const opening = (await table(host.token)).messages;
    const question = "What do you do about the crossing?";
    const option = "Take the bridge.";
    const custom = "Tie a rope to the tree.";
    const decisions = "/api/table/decisions";
    const opened = await api("POST", decisions, {
      token: host.token, body: { playerId: null, question, suggestions: [option] },
    });
    assert.equal(opened.status, 201);
    const decision = (await table(ada.token)).play.session.decision;
    assert.ok(decision);
    assert.equal(decision.question, question);
    assert.deepEqual(decision.suggestions, [option]);
    assert.deepEqual(new Set(decision.waitingPlayerIds), new Set([ada, bri, cal].map(({ state }) => state.me.id)));

    const answerUrl = `${decisions}/${decision.id}/answer`;
    const late = await join("Dee");
    assert.equal(late.state.play.session.decision?.question, null);
    assert.equal((await api("POST", answerUrl, { token: late.token, body: { kind: "pass" } })).status, 403);
    const answer = (token: string, body: unknown) => api("POST", answerUrl, { token, body });
    assert.equal((await answer(ada.token, { kind: "suggestion", index: 1 })).status, 400);
    assert.equal((await answer(ada.token, { kind: "suggestion", index: 0 })).status, 202);
    assert.equal((await answer(ada.token, { kind: "nothing" })).status, 409);
    assert.equal((await answer(bri.token, { kind: "custom", content: custom })).status, 202);
    const waiting = await table(host.token);
    assert.equal(waiting.turn.mode, "exploration");
    assert.deepEqual(waiting.play.session.decision?.waitingPlayerIds, [cal.state.me.id]);
    assert.deepEqual(waiting.messages, opening);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = imported.body as SessionResponse;
    const restoredCal = restored.state.players.find(({ name }) => name === "Cal")!;
    const restoredPrompt = restored.state.play.session.decision!;
    assert.deepEqual(restoredPrompt.waitingPlayerIds, [restoredCal.id]);
    const passUrl = `${decisions}/${restoredPrompt.id}/pass`;
    const pass = { playerId: restoredCal.id };
    assert.equal((await api("POST", passUrl, { token: late.token, body: pass })).status, 403);
    assert.equal((await api("POST", passUrl, { token: restored.token, body: pass })).status, 202);
    const restoredOutcome = await settled(restored.token);
    assert.ok(restoredOutcome.messages.some(({ content }) => content === "The host passed for Cal."));
    assert.ok(restoredOutcome.messages.some(({ content }) => content === option));
    assert.ok(restoredOutcome.messages.some(({ content }) => content === custom));
    assert.deepEqual(restoredOutcome.messages.at(-1)?.narration?.slice(0, 3), [
      `Ada’s plan: “${option}”`,
      `Bri’s plan: “${custom}”`,
      "Cal passes the spotlight.",
    ]);

    const session = (status: "active" | "paused") => api("PATCH", "/api/table/session", { token: host.token, body: { status } });
    assert.equal((await session("paused")).status, 200);
    const recovered = await join("Cal", cal.seatCode);
    assert.equal(recovered.state.play.session.status, "paused");
    assert.equal(recovered.state.play.session.decision?.question, question);
    assert.deepEqual(recovered.state.play.session.decision?.waitingPlayerIds, [cal.state.me.id]);
    assert.equal((await answer(recovered.token, { kind: "nothing" })).status, 409);
    assert.equal((await session("active")).status, 200);
    const final = await Promise.all([
      answer(recovered.token, { kind: "nothing" }), answer(recovered.token, { kind: "pass" }),
    ]);
    assert.deepEqual(final.map(({ status }) => status).sort(), [202, 409]);
    const outcome = await settled(host.token);
    assert.equal(outcome.play.session.decision, null);
    const playerMessages = outcome.messages.filter(({ role }) => role === "user");
    assert.equal(playerMessages.length, 3);
    assert.ok(playerMessages.some(({ authorId, content }) => authorId === ada.state.me.id && content === option));
    assert.ok(playerMessages.some(({ authorId, content }) => authorId === bri.state.me.id && content === custom));
    assert.equal(outcome.messages.filter(({ content }) => content.includes("The party has answered.")).length, 1);
  });
});

describe("session introductions", () => {
  it("shares one recap on resume and limits it to the session that just ended", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A flooded village", tone: "hopeful" },
    })).body as SessionResponse;
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const status = (status: "paused" | "active", token = host.token) =>
      api("PATCH", "/api/table/session", { token, body: { status } });
    await startSession(host.token);
    const firstSessionEvent = "Warn the ferrymen";
    assert.equal((await api("PATCH", "/api/table/progress", {
      token: host.token, body: { kind: "add-quest", revision: 0, title: firstSessionEvent },
    })).status, 200);
    assert.equal((await api("POST", "/api/table/decisions", {
      token: host.token,
      body: { playerId: player.state.me.id, question: "What is your secret plan?", suggestions: [] },
    })).status, 201);
    assert.equal((await status("paused")).status, 200);
    assert.equal((await status("active", player.token)).status, 403);
    assert.equal((await status("active")).status, 200);
    assert.equal((await status("active")).status, 200);

    const updated = await table(player.token);
    const recaps = updated.messages.filter(({ content }) => content.includes("**Previously · Session"));
    assert.equal(recaps.length, 1);
    const { content } = recaps[0];
    assert.match(content, /\*\*Previously · Session 1\*\*/);
    assert.match(content, /Last in the story.*Warn the ferrymen/);
    assert.match(content, /Where you left off: Drowned Lantern/);
    assert.doesNotMatch(content, /What is your secret plan\?/);
    assert.equal(updated.play.session.number, 2);

    assert.equal((await status("paused")).status, 200);
    assert.equal((await status("active")).status, 200);
    const next = (await table(player.token)).messages.at(-1)!;
    assert.match(next.content, /\*\*Previously · Session 2\*\*/);
    assert.match(next.content, /No new story events were recorded/);
    assert.doesNotMatch(next.content, /Last in the story/);
  });
});

describe("structured combat", () => {
  it("restores a sustained cast with its target and turn lock, then reuses it without spending another slot", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "A vaulted hall", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "druid", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { getCombat, updateCharacter, saveCombat } = await import("../src/db");
    const { character } = awardXp(created.body as Character, 85_000);
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["heat_metal", "sunbeam", "gust_of_wind"] },
    })).status, 200);
    const [druid] = (await table(owner.token)).characters;
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [druid], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => rolls.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    const act = (token: string, combat: CombatState, body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "sustained-spell", turnId: combatTurn(combat).id, ...body },
    });
    const heat = { spell: "heat_metal", step: "use" };
    const cast = await act(owner.token, combat, { spell: "heat_metal", step: "cast", slotLevel: 2,
      targetId: monster.id, metal: { name: "Iron collar", worn: true } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const hot = getCombat(host.state.campaign.id)!;
    assert.equal(hot.combatants.find(({ id }) => id === monster.id)?.hp, monster.hp - 2);
    assert.equal((await act(owner.token, hot, heat)).status, 409);
    const copy = async () => {
      const backup = await api("GET", "/api/table/export", { token: host.token });
      const result = await api("POST", "/api/campaigns/import", { body: backup.body });
      assert.equal(result.status, 201, JSON.stringify(result.body));
      return result.body as SessionResponse;
    };
    const restored = (await copy()).state;
    const restoredHero = restored.combat!.combatants.find(({ kind }) => kind === "pc")!;
    const restoredMonster = restored.combat!.combatants.find(({ kind }) => kind === "monster")!;
    assert.equal(restoredHero.concentration?.targetId, restoredMonster.id);
    assert.equal(restoredHero.concentration?.sustained?.initialTurnId, restored.combat?.turn?.id);
    const nextTurn = (state: CombatState, id: string): CombatState => ({
      ...state, round: state.round + 1, turn: { id, action: null, bonusSpell: false },
    });
    const later = nextTurn(hot, "heat-repeat");
    saveCombat(host.state.campaign.id, later);
    const repeat = await act(owner.token, later, heat);
    assert.equal(repeat.status, 200, JSON.stringify(repeat.body));
    const after = await table(owner.token);
    assert.equal(after.characters[0].slotsUsed[1], 1);
    assert.equal(getCombat(host.state.campaign.id)?.combatants.find(({ id }) => id === monster.id)?.hp, monster.hp - 4);

    const beamTurn = nextTurn(getCombat(host.state.campaign.id)!, "sunbeam-cast");
    saveCombat(host.state.campaign.id, beamTurn);
    const beam = await act(owner.token, beamTurn, { spell: "sunbeam", step: "cast", zoneId: "enemy" });
    assert.equal(beam.status, 200, JSON.stringify(beam.body));
    const sunlight = (await copy()).state.combat!;
    assert.equal(sunlight.combatants.find(({ kind }) => kind === "monster")?.spellConditions?.[0]?.spell, "sunbeam");

    const gustTurn = nextTurn(getCombat(host.state.campaign.id)!, "gust-cast");
    saveCombat(host.state.campaign.id, gustTurn);
    const gust = await act(owner.token, gustTurn, { spell: "gust_of_wind", step: "cast", zoneId: "enemy" });
    assert.equal(gust.status, 200, JSON.stringify(gust.body));
    assert.deepEqual((await copy()).state.combat?.spellAreas?.[0]?.zoneIds, ["party", "middle", "enemy"]);
  });

  it("restores an active Moonbeam and moves it on a later turn without spending a second slot", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An ivy-covered crossing", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "druid", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { updateCharacter, saveCombat } = await import("../src/db");
    const { character } = awardXp(created.body as Character, 6500);
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["moonbeam"] },
    })).status, 200);
    const [druid] = (await table(owner.token)).characters;
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [druid], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => rolls.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    const act = (body: object, turnId: string) => api("POST", "/api/table/combat/actions", {
      token: owner.token, body: { ...body, turnId },
    });
    const cast = await act({ kind: "area-spell", spell: "moonbeam", zoneId: monster.zoneId, slotLevel: 2 }, combatTurn(combat).id);
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const next = (await table(host.token)).combat!;
    assert.equal(next.combatants.find(({ id }) => id === monster.id)?.hp, monster.hp);
    assert.equal((await act({ kind: "move-moonbeam", zoneId: combat.layout?.partyStart }, combatTurn(next).id)).status, 409);
    const later = { ...next, round: next.round + 1, turn: { id: "later", action: null, bonusSpell: false } };
    saveCombat(host.state.campaign.id, later);
    const moved = await act({ kind: "move-moonbeam", zoneId: combat.layout?.partyStart }, "later");
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const restoredState = (restored.body as SessionResponse).state;
    assert.equal(restoredState.combat?.spellAreas?.[0].originId, combat.layout?.partyStart);
    assert.equal(restoredState.combat?.spellAreas?.[0].expiresRound, next.spellAreas?.[0].expiresRound);
    assert.equal(restoredState.combat?.spellAreas?.[0].sourceId, restoredState.characters[0].id);
    assert.equal(restoredState.characters[0].slotsUsed[1], 1);
  });

  it("uses Life Domain heavy armor, Prayer of Healing, Preserve Life, and Mass Heal through the table", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An infirmary under siege", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "cleric" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token, character: created.body as Character };
    };
    const priest = await join("Merit", "cleric");
    const patient = await join("Tem", "fighter");
    const { character } = awardXp(priest.character, 225000);
    const { updateCharacter, saveCombat } = await import("../src/db");
    updateCharacter({ ...character, hp: 10, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      equipment: { items: ["chain_mail"], weapon: null, armor: null } } });
    updateCharacter({ ...patient.character, hp: 1, maxHp: 80 });
    const equip = () => api("POST", `/api/table/characters/${character.id}/supplies`, { token: priest.token,
      body: { kind: "equip", slot: "armor", item: "chain_mail", revision: 0 } });
    assert.equal((await equip()).status, 409);
    const domain = await api("POST", `/api/table/characters/${character.id}/divine-domain`, {
      token: priest.token, body: { domain: "life" },
    });
    assert.equal(domain.status, 200);
    assert.equal(((await equip()).body as Character).ac, 16);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: priest.token, body: { spells: ["prayer_of_healing", "mass_heal", "cure_wounds"] },
    })).status, 200);
    const tableState = await table(priest.token);
    assert.ok(!tableState.characters.find(({ id }) => id === character.id)!.preparedSpells.includes("cure_wounds"));
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const ctx = createToolContext(tableState.campaign, tableState.players, tableState.characters, tableState.me, character.id);
    const prayer = buildTools(ctx).cast_spell.resolve({ spell: "prayer_of_healing", targetIds: [patient.character.id] });
    assert.ok(prayer.ok, JSON.stringify(prayer));
    assert.match(prayer.summary, /Blessed Healer/);
    let after = await table(priest.token);
    assert.equal(after.play.progress.activityMinutes, 10);

    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: after.characters, monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const target = combat.combatants.find(({ id }) => id === patient.character.id)!;
    const withBlindness = { ...combat, combatants: combat.combatants.map((actor) => actor.id === target.id
      ? { ...actor, conditions: ["blinded"] } : actor) };
    saveCombat(host.state.campaign.id, withBlindness);
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: priest.token,
      body: { ...body, turnId: combatTurn(withBlindness).id } });
    const preserve = await act({ kind: "allocate-healing", source: "preserve_life",
      allocations: [{ targetId: target.id, amount: 40 - target.hp }] });
    assert.equal(preserve.status, 200, JSON.stringify(preserve.body));
    after = await table(priest.token);
    assert.equal(after.combat?.combatants.find(({ id }) => id === target.id)?.hp, 40);
    assert.equal(after.characters.find(({ id }) => id === character.id)?.supplies?.channelDivinitySpent, 1);
    const next = { ...after.combat!, turn: { ...combatTurn(after.combat!), action: null } };
    saveCombat(host.state.campaign.id, next);
    const mass = await act({ kind: "allocate-healing", source: "mass_heal", allocations: [{ targetId: target.id, amount: 20 }] });
    assert.equal(mass.status, 200, JSON.stringify(mass.body));
    after = await table(priest.token);
    const restored = after.combat?.combatants.find(({ id }) => id === target.id);
    assert.equal(restored?.hp, 71);
    assert.ok(!restored?.conditions.includes("blinded"));
    assert.equal(after.characters.find(({ id }) => id === character.id)?.slotsUsed[8], 1);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.ok((imported.body as SessionResponse).state.characters.some(({ divineDomain }) => divineDomain === "life"));
  });

  it("learns Champion and two styles, then saves and resolves a critical offhand attack", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A sparring yard", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Bryn" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Bryn", className: "fighter", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { character } = awardXp(created.body as Character, 64000);
    const { updateCharacter, saveCombat } = await import("../src/db");
    updateCharacter({ ...character, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      equipment: { items: ["shortsword", "dagger", "shield"], weapon: null, armor: null } } });
    const train = (body: object) => api("POST", `/api/table/characters/${character.id}/martial-training`, { token, body });
    assert.equal((await train({ kind: "style", style: "two_weapon_fighting" })).status, 200);
    assert.equal((await train({ kind: "style", style: "defense" })).status, 409);
    assert.equal((await train({ kind: "archetype", archetype: "champion" })).status, 200);
    assert.equal((await train({ kind: "style", style: "defense" })).status, 200);
    const equip = (slot: string, item: string, revision: number) => api("POST", `/api/table/characters/${character.id}/supplies`,
      { token, body: { kind: "equip", slot, item, revision } });
    assert.equal((await equip("offhand", "dagger", 0)).status, 409);
    assert.equal((await equip("weapon", "shortsword", 0)).status, 200);
    assert.equal((await equip("offhand", "dagger", 1)).status, 200);
    assert.equal((await equip("shield", "shield", 2)).status, 409);
    const [hero] = (await table(token)).characters;
    assert.equal(hero.ac, 17);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0 });
    const enemy = { ...combat.combatants[1], ac: 30 };
    saveCombat(host.state.campaign.id, { ...combat, combatants: [combat.combatants[0], enemy] });
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: combatTurn(combat).id } });
    const offhandAttack = { kind: "attack", targetId: enemy.id, offhand: true };
    assert.equal((await act(offhandAttack)).status, 409);
    let rng = 0.92;
    t.mock.method(Math, "random", () => rng);
    assert.equal((await act({ kind: "attack", targetId: enemy.id })).status, 200);
    assert.equal((await table(token)).combat?.turn?.pendingAttack?.damage?.critical, true);
    rng = 0;
    assert.equal((await rollPendingDamage(token)).status, 200);
    rng = 0.92;
    const attack = await act(offhandAttack);
    assert.equal(attack.status, 200, JSON.stringify(attack.body));
    const pending = (await table(token)).combat?.turn?.pendingAttack;
    assert.equal(pending?.offhand, true);
    assert.equal(pending?.damage?.critical, true);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = (imported.body as SessionResponse).state;
    assert.deepEqual(restored.characters[0].martialTraining, hero.martialTraining);
    assert.equal(restored.combat?.turn?.pendingAttack?.offhand, true);
    rng = 0;
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await table(token)).combat?.turn?.bonusActionUsed, true);
    assert.equal((await act(offhandAttack)).status, 409);
  });

  it("balances for the current scene, records loot once, and resumes the story on victory", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A forest road", tone: "heroic" },
    })).body as SessionResponse;
    const [scout, lookout] = await Promise.all(["Ada", "Bri"].map(async (name) => {
      const player = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      assert.equal((await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className: "fighter", ancestry: "Human" },
      })).status, 200);
      return player;
    }));
    await startSession(host.token);
    assert.equal((await api("PATCH", "/api/table/party-scenes", {
      token: host.token,
      body: [
        { location: "the road", playerIds: [scout.state.me.id] },
        { location: "the lookout", playerIds: [lookout.state.me.id] },
      ],
    })).status, 200);
    assert.equal((await api("PATCH", "/api/table/difficulty", {
      token: host.token, body: { difficulty: "story" },
    })).status, 200);

    const initiative = [0.99, 0];
    t.mock.method(Math, "random", () => initiative.shift() ?? 0.99);
    assert.equal((await api("POST", "/api/table/combat/start", {
      token: host.token, body: { balance: true, monsters: [{ kind: "bandit", count: 5 }, { kind: "bandit", count: 1, name: "Soot Monster" }] },
    })).status, 200);
    const live = (await table(host.token)).combat!;
    assert.equal(live.combatants.length, 2);
    const enemy = live.combatants.find(({ kind }) => kind === "monster")!;
    const attack = () => api("POST", "/api/table/combat/actions", {
      token: scout.token, body: { kind: "attack", turnId: combatTurn(live).id, targetId: enemy.id },
    });
    assert.equal((await attack()).status, 200);
    assert.equal((await attack()).status, 409);
    const enemyView = (await table(scout.token)).combat?.combatants.find(({ id }) => id === enemy.id);
    assert.equal(enemyView?.name, "Soot Monster");
    assert.equal(enemyView?.monsterKind, undefined);
    assert.notEqual(enemyView?.maxHp, enemy.maxHp);
    assert.notEqual(enemyView?.ac, enemy.ac);
    assert.equal((await rollPendingDamage(scout.token)).status, 200);
    const ended = await settled(host.token);
    assert.equal(ended.combat, null);
    assert.equal(ended.turn.mode, "exploration");
    const loot = ended.messages.flatMap(({ toolEvents }) => toolEvents.filter(({ name }) => name === "encounter_loot"));
    assert.deepEqual(loot.map(({ result }) => result), [{ defeatedXp: 25, roll: 6, silverValue: 10 }]);
    const lootMessage = ended.messages.find(({ toolEvents }) => toolEvents.includes(loot[0]!))!;
    const lootEntry = { messageId: lootMessage.id, createdAt: lootMessage.createdAt, silverValue: 10, recipient: null, revision: 0 };
    const ledger = async (token: string) => (await api("GET", "/api/table/loot", { token })).body;
    assert.deepEqual(await ledger(lookout.token), []);
    assert.deepEqual(await ledger(scout.token), [lootEntry]);
    assert.ok(!(await table(lookout.token)).messages.some(m => m.id === lootMessage.id));
    const assign = (token: string, characterId: string | null, revision: number) => api(
      "PATCH", `/api/table/loot/${lootEntry.messageId}`, { token, body: { characterId, revision } },
    );
    const recipient = ended.characters.find(({ name }) => name === "Ada")!;
    assert.equal((await assign(scout.token, recipient.id, 0)).status, 403);
    assert.equal((await assign(host.token, "missing-character", 0)).status, 400);
    assert.equal((await assign(host.token, recipient.id, 0)).status, 200);
    assert.equal((await assign(host.token, null, 0)).status, 409);
    assert.deepEqual(await ledger(lookout.token), []);
    assert.deepEqual(await ledger(scout.token), [{ ...lootEntry, recipient: "Ada", revision: 1 }]);
    assert.equal((await table(host.token)).characters.find(({ id }) => id === recipient.id)?.supplies?.copper, 100);
    const exported = await api("GET", "/api/table/export", { token: host.token });
    const restored = (await api("POST", "/api/campaigns/import", { body: exported.body })).body as SessionResponse;
    const [copied] = await ledger(restored.token) as { messageId: string }[];
    assert.equal((await api("PATCH", `/api/table/loot/${copied.messageId}`, {
      token: restored.token, body: { characterId: null, revision: 1 },
    })).status, 200);
    assert.equal((await table(restored.token)).characters.find(({ name }) => name === "Ada")?.supplies?.copper, 0);
    assert.equal((await assign(host.token, null, 1)).status, 200);
    assert.equal((await table(host.token)).characters.find(({ id }) => id === recipient.id)?.supplies?.copper, 0);
    assert.deepEqual(await ledger(scout.token), [{ ...lootEntry, revision: 2 }]);
    assert.match(ended.messages.at(-2)?.content ?? "", /^\*\*Victory\.\*\*/);
    assert.match(ended.messages.at(-1)?.narration?.join(" ") ?? "", /last enemy is out of the fight/);
    const decision = ended.play.session.decision;
    assert.ok(decision);
    assert.match(decision.question ?? "", /With the fight won/);
    assert.ok(decision.suggestions.length > 0);
    assert.deepEqual(decision.playerIds, [scout.state.me.id]);
    assert.equal((await table(scout.token)).play.session.decision?.id, decision.id);
  });

  it("lets only the host change difficulty during an encounter and preserves it in backups", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A forest road", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const initiative = [0, 0.99];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, startCombat({
      characters: [hero], monsters: [{ kind: "goblin", count: 1 }], rng: () => initiative.shift() ?? 0,
    }));
    const change = (token: string, difficulty: string) =>
      api("PATCH", "/api/table/difficulty", { token, body: { difficulty } });
    assert.equal((await change(player.token, "story")).status, 403);
    assert.equal((await change(host.token, "unknown")).status, 400);
    assert.equal((await change(host.token, "story")).status, 200);
    assert.equal((await table(player.token)).characters[0].hp, hero.hp);

    const rolls = [0.9, 0.2];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const state = await table(player.token);
    assert.equal(state.play.session.difficulty, "story");
    assert.equal(state.characters[0].hp, hero.hp - 3); // A rolled 4 damage is scaled to 3.
    assert.ok(state.messages.some(({ content }) => /HIT for 3 damage/.test(content)));
    assert.match(state.messages.at(-1)?.content ?? "", /Ada, it’s your turn/);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201);
    assert.equal((copy.body as SessionResponse).state.play.session.difficulty, "story");
  });

  it("saves an incoming attack while Shield waits, then resolves cast or host pass without rerolling", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined study", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string) => (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name },
    })).body as SessionResponse;
    const owner = await join("Ada");
    const observer = await join("Bri");
    const heroResult = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(heroResult.status, 200);
    const wizard = heroResult.body as Character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["shield"] },
    })).status, 200);
    const dice = [0, 0.99];
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const rolledNatural = wizard.ac - 3;
    const rolls = [(rolledNatural - 0.5) / 20];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Do not reroll the attack or roll damage before the player responds");
      return rolls.shift()!;
    });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const live = await table(owner.token);
    const pending = live.combat?.pendingShield;
    assert.ok(pending);
    assert.equal(rolls.length, 0);
    assert.equal(pending.targetId, wizard.id);
    assert.equal(live.combat?.combatants.find(({ id }) => id === pending.attackerId)?.zoneId, "middle");
    assert.equal(pending.attack.total, wizard.ac + 1);
    assert.equal(live.characters[0].hp, wizard.hp);
    assert.deepEqual(live.characters[0].slotsUsed, []);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 409);
    assert.equal((await api("POST", "/api/table/actions", { token: host.token, body: { content: "Skip the attack" } })).status, 409);

    const replyTo = (token: string, body: object) => api("POST", "/api/table/combat/reactions", { token, body });
    const cast = { id: pending.id, response: "cast", slotLevel: 1 };
    assert.equal((await replyTo(observer.token, cast)).status, 403);
    assert.equal((await replyTo(host.token, cast)).status, 403);
    assert.equal((await replyTo(owner.token, { ...cast, slotLevel: 9 })).status, 409);

    const session = (token: string, status: "active" | "paused") => api("PATCH", "/api/table/session", { token, body: { status } });
    assert.equal((await session(host.token, "paused")).status, 200);
    assert.equal((await replyTo(owner.token, cast)).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = restored.body as SessionResponse;
    const copied = copy.state.combat?.pendingShield;
    assert.ok(copied);
    assert.notEqual(copied.id, pending.id);
    assert.notEqual(copied.attackerId, pending.attackerId);
    assert.equal(copied.targetId, copy.state.characters[0].id);
    assert.deepEqual(copied.attack, pending.attack);

    assert.equal((await session(host.token, "active")).status, 200);
    assert.equal((await replyTo(owner.token, cast)).status, 200);
    assert.equal((await replyTo(owner.token, cast)).status, 409);
    const castState = await table(owner.token);
    assert.equal(castState.combat?.pendingShield, undefined);
    assert.equal(castState.turn.activeCombatantId, wizard.id);
    assert.deepEqual(castState.characters[0].slotsUsed, [1]);
    assert.equal(castState.characters[0].hp, wizard.hp);
    assert.ok(castState.messages.some(({ content }) => /casts Shield.*MISS/.test(content)));

    assert.equal((await session(copy.token, "active")).status, 200);
    assert.equal((await replyTo(copy.token, { id: pending.id, response: "pass" })).status, 409);
    rolls.push(0);
    assert.equal((await replyTo(copy.token, { id: copied.id, response: "pass" })).status, 200);
    assert.deepEqual(rolls, []);
    const passed = await table(copy.token);
    assert.equal(passed.combat?.pendingShield, undefined);
    assert.equal(passed.characters[0].hp, wizard.hp - 3);
    assert.deepEqual(passed.characters[0].slotsUsed, []);
    assert.ok(passed.messages.some(({ content }) => /passes on Shield.*HIT/.test(content)));
  });

  it("restores a pending Counterspell and either spends one slot or resumes the monster's cast", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined chapel", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const { updateCharacter, saveCombat } = await import("../src/db");
    const { character } = awardXp(created.body as Character, 6500);
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["counterspell"] },
    })).status, 200);
    const [wizard] = (await table(owner.token)).characters;
    const initiative = [0, 0.99];
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const waiting = await table(host.token);
    const reaction = waiting.combat?.pendingReaction;
    assert.ok(reaction?.kind === "counterspell");
    assert.equal(reaction.spell, "hold_person");
    assert.equal(waiting.combat?.combatants.find(({ kind }) => kind === "monster")?.monsterSlotsUsed, undefined);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = restored.body as SessionResponse;
    const copied = copy.state.combat?.pendingReaction;
    assert.ok(copied?.kind === "counterspell");
    assert.notEqual(copied.attackerId, reaction.attackerId);
    assert.notEqual(copied.targetId, reaction.targetId);
    assert.equal(copied.spellTargetId, copied.targetId);
    await startSession(copy.token);
    t.mock.method(Math, "random", () => 0);
    assert.equal((await api("POST", "/api/table/combat/reactions", {
      token: copy.token, body: { id: copied.id, response: "pass" },
    })).status, 200);
    const passed = await settled(copy.token);
    assert.ok(passed.combat?.combatants.some(({ concentration }) => concentration?.spell === "hold_person"));
    assert.deepEqual(passed.characters[0].slotsUsed, []);

    const reply = { id: reaction.id, response: "counterspell", slotLevel: 3 };
    assert.equal((await api("POST", "/api/table/combat/reactions", { token: host.token, body: reply })).status, 403);
    assert.equal((await api("POST", "/api/table/combat/reactions", { token: owner.token, body: reply })).status, 200);
    const interrupted = await settled(host.token);
    assert.equal(interrupted.characters[0].slotsUsed[2], 1);
    assert.equal(interrupted.combat?.combatants.find(({ kind }) => kind === "monster")?.concentration, undefined);
    assert.ok(interrupted.messages.some(({ content }) => /interrupts Hold Person/.test(content)));
    assert.equal((await api("POST", "/api/table/combat/reactions", { token: owner.token, body: reply })).status, 409);
  });

  it("restores a slowed monster and the wizard's spent action after a structured cast", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A flooded vault", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { updateCharacter, saveCombat } = await import("../src/db");
    const { character } = awardXp(created.body as Character, 6500);
    updateCharacter({ ...character, abilities: { ...character.abilities, int: 18 } });
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["slow"] },
    })).status, 200);
    const [wizard] = (await table(owner.token)).characters;
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => rolls.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    t.mock.method(Math, "random", () => 0);
    const cast = await api("POST", "/api/table/combat/actions", { token: owner.token, body: {
      kind: "multi-spell", turnId: combat.turn!.id, spell: "slow", targetIds: [monster.id], zoneId: monster.zoneId,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const resumed = (restored.body as SessionResponse).state;
    assert.equal(resumed.combat?.turn?.action, "leveled-spell");
    const enemy = resumed.combat?.combatants.find(({ kind }) => kind === "monster");
    assert.equal(enemy?.spellConditions?.[0].condition, "slowed");
    const caster = resumed.combat?.combatants.find(({ kind }) => kind === "pc");
    assert.equal(enemy?.spellConditions?.[0].sourceId, caster?.id);
    assert.equal(enemy?.spellConditions?.[0].concentrationId, caster?.concentration?.id);
    assert.equal(resumed.characters[0].slotsUsed[2], 1);
  });

  it("restores a commanded hero's restricted turn and remaps the caster", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "A bell tower", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: string) => {
      const seat = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token: seat.token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      return { token: seat.token, hero: created.body as Character };
    };
    const caster = await join("Ari", "cleric");
    const target = await join("Bea", "fighter");
    assert.equal((await api("POST", `/api/table/characters/${caster.hero.id}/prepared-spells`, {
      token: caster.token, body: { spells: ["command"] },
    })).status, 200);
    const party = (await table(host.token)).characters;
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [party.find(({ id }) => id === caster.hero.id)!, target.hero],
      monsters: [{ kind: "goblin", count: 1 }], layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", turnId: combat.turn!.id, spell: "command", targetIds: [target.hero.id],
      control: { kind: "command", word: "grovel", understoodAndSafe: true },
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    assert.equal((await api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { kind: "end-turn", turnId: combat.turn!.id },
    })).status, 200);
    const controlled = (await table(target.token)).combat!;
    assert.equal(controlled.combatants[controlled.turnIndex].id, target.hero.id);
    const move = await api("POST", "/api/table/combat/actions", { token: target.token, body: { kind: "stand", turnId: controlled.turn!.id } });
    assert.equal(move.status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state;
    const copiedCaster = copy.characters.find(({ name }) => name === "Ari")!;
    assert.notEqual(copiedCaster.id, caster.hero.id);
    assert.deepEqual(copy.combat!.turn?.control, { kind: "command", word: "grovel", sourceId: copiedCaster.id });
    assert.ok(copy.combat!.combatants[copy.combat!.turnIndex].conditions.includes("prone"));
  });

  it("restores a cult fanatic's spell slots, concentration, and pending Inflict Wounds attack", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined chapel", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const wizard = created.body as Character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["shield"] },
    })).status, 200);
    const initiative = [0, 0.99];
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0,
    });
    // The fanatic has already spent its Hold Person slots; exercise its ward and attack instead.
    combat.combatants[0].monsterSlotsUsed = [0, 3];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const attackNatural = wizard.ac - 2;
    const rolls = [0, 0.99, (attackNatural - 0.5) / 20];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Do not reroll an attack or charge its slot twice");
      return rolls.shift()!;
    });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const opened = await table(host.token);
    const attacker = opened.combat?.combatants.find(({ kind }) => kind === "monster");
    assert.deepEqual(attacker?.monsterSlotsUsed, [1, 3]);
    assert.equal(attacker?.concentration?.spell, "shield_of_faith");
    assert.ok(opened.messages.some(({ toolEvents }) => toolEvents.some(({ name, input }) =>
      name === "cast_spell" && (input as { spell: string }).spell === "shield_of_faith")));

    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token: owner.token, body: { ...body, turnId: combatTurn(opened.combat!).id },
    });
    assert.equal((await action({ kind: "dash" })).status, 200);
    assert.equal((await action({ kind: "move", zoneId: "middle", expectedMovementSpent: 0 })).status, 200);
    assert.equal((await action({ kind: "move", zoneId: "enemy", expectedMovementSpent: 20 })).status, 200);
    assert.equal((await action({ kind: "end-turn" })).status, 200);
    const waiting = await table(owner.token);
    const pending = waiting.combat?.pendingShield;
    assert.deepEqual(pending?.monsterSpell, { key: "inflict_wounds", slotLevel: 1 });
    assert.deepEqual((await table(host.token)).combat?.combatants.find(({ kind }) => kind === "monster")?.monsterSlotsUsed, [2, 3]);
    assert.equal(rolls.length, 0);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = restored.body as SessionResponse;
    const copiedAttack = copy.state.combat?.pendingShield;
    assert.ok(copiedAttack);
    assert.deepEqual(copiedAttack.attack, pending?.attack);
    const copiedCaster = copy.state.combat?.combatants.find(({ id }) => id === copiedAttack.attackerId);
    assert.equal(copiedCaster?.concentration?.targetId, copiedAttack.attackerId);
    await startSession(copy.token);
    rolls.push(0, 0, 0);
    assert.equal((await api("POST", "/api/table/combat/reactions", {
      token: copy.token, body: { id: copiedAttack.id, response: "pass" },
    })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.characters[0].hp, wizard.hp - 3);
    assert.deepEqual(after.combat?.combatants.find(({ kind }) => kind === "monster")?.monsterSlotsUsed, [2, 3]);
    assert.ok(after.messages.some(({ content }) => /Inflict Wounds.*HIT for 3 damage/.test(content)));
    assert.deepEqual(rolls, []);
  });

  it("saves per-creature surprise and skips first turns without offering a surprised wizard Shield", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A road through the woods", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const addHero = async (name: string, className: "wizard" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token, hero: created.body as Character };
    };
    const mage = await addHero("Ada", "wizard");
    const guard = await addHero("Bri", "fighter");
    assert.equal((await api("POST", `/api/table/characters/${mage.hero.id}/prepared-spells`, {
      token: mage.token, body: { spells: ["shield"] },
    })).status, 200);
    const initiative = [0, 0.99, 0.8, 0.6];
    const rolls = [...initiative, 0.8, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Only the unsurprised goblin should roll an attack");
      return rolls.shift()!;
    });
    const start = (surprise: object) => api("POST", "/api/table/combat/start", {
      token: host.token, body: { monsters: [{ kind: "goblin", count: 2 }], surprise },
    });
    assert.equal((await start({ heroIds: [mage.hero.id], monsterIndices: [2] })).status, 400);
    assert.equal((await start({ heroIds: [mage.hero.id], monsterIndices: [0] })).status, 200);
    const opened = await table(guard.token);
    assert.equal(opened.turn.activeCombatantId, guard.hero.id);
    assert.equal(opened.combat?.combatants.filter(({ surprised }) => surprised).length, 2);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    assert.equal((restored.body as SessionResponse).state.combat?.combatants.filter(({ surprised }) => surprised).length, 2);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token: guard.token, body: { kind: "end-turn", turnId: combatTurn(opened.combat!).id },
    })).status, 200);
    assert.deepEqual(rolls, []);
    const after = await table(mage.token);
    assert.equal(after.combat?.round, 2);
    assert.equal(after.combat?.pendingShield, undefined);
    assert.equal(after.turn.activeCombatantId, guard.hero.id);
    assert.ok(after.combat?.combatants.every(({ surprised }) => !surprised));
    assert.equal(after.characters.find(({ id }) => id === mage.hero.id)?.hp, mage.hero.hp - 3);
    assert.equal(after.messages.filter(({ content }) => content.includes("is surprised and cannot act")).length, 2);
  });

  it("restores Silence's area and permits nonverbal Hypnotic Pattern while blocking verbal spells", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An abandoned theater", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Lark" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", { token, body: { name: "Lark", className: "bard", ancestry: "Human" } });
    assert.equal(created.status, 200);
    const { character } = awardXp(created.body as Character, 6500);
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["silence", "hypnotic_pattern", "cure_wounds"] },
    })).status, 200);
    const [bard] = (await table(token)).characters;
    const initiative = [0.99, 0];
    const layout = { partyStart: "entry", enemyStart: "stage", zones: [{ id: "entry", name: "Entry" }, { id: "stage", name: "Stage" }],
      paths: [{ from: "entry", to: "stage", feet: 30, fly: true as const }] };
    const combat = startCombat({ characters: [bard], monsters: [{ kind: "ogre", count: 1 }], layout,
      rng: () => initiative.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const act = async (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { ...body, turnId: combatTurn((await settled(token)).combat!).id },
    });
    const silence = await act({ kind: "area-spell", spell: "silence", zoneId: "entry" });
    assert.equal(silence.status, 200, JSON.stringify(silence.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = (imported.body as SessionResponse).state.combat!;
    assert.equal(restored.spellAreas?.[0].sourceId, restored.combatants[0].id);
    assert.equal(restored.spellAreas?.[0].concentrationId, restored.combatants[0].concentration?.id);
    t.mock.method(Math, "random", () => 0);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const blocked = await act({ kind: "spell", spell: "cure_wounds", targetId: bard.id });
    assert.equal(blocked.status, 409);
    assert.match(JSON.stringify(blocked.body), /verbal component/);
    const pattern = await act({ kind: "area-spell", spell: "hypnotic_pattern", zoneId: "stage" });
    assert.equal(pattern.status, 200, JSON.stringify(pattern.body));
    const updated = (await table(token)).combat!;
    assert.equal(updated.spellAreas?.length ?? 0, 0);
    assert.equal(updated.combatants[1].spellConditions?.[0].spell, "hypnotic_pattern");
  });

  it("casts Magic Weapon and Acid Arrow from the combat picker and restores both effects", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A crumbling armory", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Iria" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", { token, body: { name: "Iria", className: "wizard", ancestry: "Human" } });
    assert.equal(created.status, 200);
    const { character } = awardXp(created.body as Character, 23000);
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["magic_weapon", "acid_arrow"] },
    })).status, 200);
    const [wizard] = (await table(token)).characters;
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const [hero, enemy] = combat.combatants;
    const act = async (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { ...body, turnId: combatTurn((await settled(token)).combat!).id },
    });
    const enchant = await act({ kind: "spell", spell: "magic_weapon", slotLevel: 4, targetId: hero.id });
    assert.equal(enchant.status, 200, JSON.stringify(enchant.body));
    const armed = (await table(token)).combat!.combatants[0];
    assert.equal(characterWeapon(wizard, armed).attackBonus, characterWeapon(wizard).attackBonus + 2);
    assert.equal(characterWeapon(wizard, armed, true).magical, false);

    let rng = 0;
    t.mock.method(Math, "random", () => rng);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    rng = 0.8;
    const attack = await act({ kind: "spell", spell: "acid_arrow", slotLevel: 3, targetId: enemy.id });
    assert.equal(attack.status, 200, JSON.stringify(attack.body));
    const pending = (await table(token)).combat?.turn?.pendingAttack;
    assert.ok(pending?.damage);
    rng = 0;
    const damage = await act({ kind: "roll-attack-damage", id: pending.id });
    assert.equal(damage.status, 200, JSON.stringify(damage.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const [caster, marked] = (imported.body as SessionResponse).state.combat!.combatants;
    assert.equal(caster.spellConditions?.[0].weaponBonus, 2);
    assert.equal(marked.hp, enemy.hp - 5);
    assert.deepEqual(marked.acidArrows, [{ dice: 3, sourceId: caster.id }]);
  });

  it("casts Mage Armor, Sleep, and Ray of Enfeeblement through the table and restores their effects", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined observatory", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Nera" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Nera", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { character } = awardXp(created.body as Character, 900);
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["mage_armor", "sleep", "ray_of_enfeeblement"] },
    })).status, 200);
    const [wizard] = (await table(token)).characters;
    const initiative = [0.99, 0, 0.1];
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "ogre", count: 1 }, { kind: "goblin", count: 1 }],
      layout: { partyStart: "entry", enemyStart: "hall", zones: [{ id: "entry", name: "Entry" }, { id: "hall", name: "Hall" }],
        paths: [{ from: "entry", to: "hall", feet: 30 }] },
      rng: () => initiative.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const [ogre, goblin] = ["ogre", "goblin"].map((key) => combat.combatants.find(({ monsterKind }) => monsterKind === key)!);
    const act = async (body: object) => {
      const current = await settled(token);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: combatTurn(current.combat!).id } });
    };
    let rng = 0;
    t.mock.method(Math, "random", () => rng);
    assert.equal((await act({ kind: "spell", spell: "mage_armor", targetId: wizard.id })).status, 200);
    const warded = (await table(token)).combat!;
    assert.equal(combatArmorClass(warded, warded.combatants.find(({ id }) => id === wizard.id)!),
      13 + Math.floor((wizard.abilities.dex - 10) / 2));
    assert.equal((await act({ kind: "end-turn" })).status, 200);

    rng = 0.4;
    const goblinZone = (await settled(token)).combat?.combatants.find(({ id }) => id === goblin.id)?.zoneId;
    assert.ok(goblinZone);
    const sleep = await act({ kind: "area-spell", spell: "sleep", zoneId: goblinZone });
    assert.equal(sleep.status, 200, JSON.stringify(sleep.body));
    assert.equal((await table(token)).combat?.combatants.find(({ id }) => id === goblin.id)?.spellConditions?.[0].spell, "sleep");
    rng = 0;
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    rng = 0.95;
    const ray = await act({ kind: "spell", spell: "ray_of_enfeeblement", targetId: ogre.id });
    assert.equal(ray.status, 200, JSON.stringify(ray.body));
    assert.equal((await table(token)).combat?.turn?.pendingAttack, undefined);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = (imported.body as SessionResponse).state.combat!;
    assert.ok(restored.combatants.some(({ timedEffects }) => timedEffects?.some(({ spell }) => spell === "mage_armor")));
    assert.ok(restored.combatants.some(({ spellConditions }) => spellConditions?.some(({ spell }) => spell === "sleep")));
    assert.ok(restored.combatants.some(({ spellConditions }) => spellConditions?.some(({ condition }) => condition === "enfeebled")));
  });

  it("uses Breath Weapon, Savage Attacks, Relentless Endurance and a fighter's High Elf cantrip at the table", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined watchtower", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const add = async (name: string, ancestry: string, lineage: Character["lineage"]) => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, ancestry, lineage, className: "fighter" },
      });
      assert.equal(created.status, 200, JSON.stringify(created.body));
      return { token, hero: created.body as Character };
    };
    const dragon = await add("Irix", "Dragonborn", { key: "dragonborn", dragon: "blue" });
    const orc = await add("Rook", "Half-Orc", { key: "half_orc" });
    const elf = await add("Leth", "High Elf", { key: "high_elf", cantrip: "fire_bolt" });
    const initiative = [0.99, 0.75, 0.4, 0];
    const combat = startCombat({
      characters: [dragon.hero, orc.hero, elf.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: {
        partyStart: "entrance", enemyStart: "inside",
        zones: [{ id: "entrance", name: "Entrance" }, { id: "inside", name: "Inside" }],
        paths: [{ from: "entrance", to: "inside", feet: 15 }],
      },
      rng: () => initiative.shift() ?? 0,
    });
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = async (token: string, body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    let rng = 0;
    t.mock.method(Math, "random", () => rng);
    const breath = await act(dragon.token, { kind: "breath-weapon", aim: { zoneId: "inside" } });
    assert.equal(breath.status, 200, JSON.stringify(breath.body));
    assert.equal((await table(dragon.token)).characters.find(({ id }) => id === dragon.hero.id)?.supplies?.breathWeaponSpent, true);
    assert.equal((await act(dragon.token, { kind: "breath-weapon", aim: { zoneId: "inside" } })).status, 409);
    assert.equal((await act(dragon.token, { kind: "end-turn" })).status, 200);

    assert.equal((await act(orc.token, { kind: "move", zoneId: "inside", expectedMovementSpent: 0 })).status, 200);
    rng = 0.99;
    assert.equal((await act(orc.token, { kind: "attack", targetId: ogre.id })).status, 200);
    rng = 0;
    const hit = await rollPendingDamage(orc.token);
    const events = (hit.body as { rollMessage: ChatMessage }).rollMessage.toolEvents;
    assert.deepEqual((events[0].result as { savageAttacks: { rolls: number[] } }).savageAttacks.rolls, [1]);
    const state = await table(host.token);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const context = createToolContext(state.campaign, state.players, state.characters, state.me, null);
    const amount = state.characters.find(({ id }) => id === orc.hero.id)!.hp;
    const execution = { toolCallId: "endurance", messages: [], context: {} };
    const damage = await buildTools(context).apply_damage.execute!({
      targetId: orc.hero.id, amount, reason: "Falling stone", damageType: "bludgeoning",
    }, execution);
    assert.ok("ok" in damage && damage.ok && damage.summary.includes("Relentless Endurance"));
    const living = (await table(orc.token)).characters.find(({ id }) => id === orc.hero.id);
    assert.equal(living?.hp, 1);
    assert.equal(living.supplies?.relentlessEnduranceSpent, true);
    assert.equal((await act(orc.token, { kind: "end-turn" })).status, 200);

    rng = 0.99;
    const bolt = await act(elf.token, { kind: "spell", spell: "fire_bolt", targetId: ogre.id });
    assert.equal(bolt.status, 200, JSON.stringify(bolt.body));
    assert.equal((await table(elf.token)).combat?.turn?.pendingAttack?.attack.modifier,
      Math.floor((elf.hero.abilities.int - 10) / 2) + elf.hero.proficiencyBonus);
    assert.equal((await rollPendingDamage(elf.token)).status, 200);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = (imported.body as SessionResponse).state;
    assert.equal(copy.characters.find(({ name }) => name === "Irix")?.supplies?.breathWeaponSpent, true);
    assert.equal(copy.combat?.combatants.find(({ name }) => name === "Rook")?.relentlessEnduranceSpent, true);
  });

  it("casts Mystic Arcanum with no Pact slots left, then restores only Pact Magic with Eldritch Master", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A patron's hidden shrine", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ash" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ash", className: "warlock", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { character } = awardXp(created.body as Character, 355000);
    const hero = { ...character, slotsUsed: [0, 0, 0, 0, 4] };
    const { updateCharacter, saveCombat } = await import("../src/db");
    updateCharacter(hero);
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => rolls.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const targetId = combat.combatants.find(({ kind }) => kind === "monster")!.id;
    const cast = (slotLevel?: number) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, kind: "spell", spell: "finger_of_death", targetId, slotLevel },
    });
    const recover = (revision: number) => api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "eldritch-master", revision },
    });
    t.mock.method(Math, "random", () => 0);
    assert.equal((await cast(8)).status, 409);
    assert.equal((await cast()).status, 200);
    const afterCast = (await table(token)).characters[0];
    assert.deepEqual(afterCast.slotsUsed, hero.slotsUsed);
    assert.deepEqual(afterCast.supplies?.arcanumSpent, [7]);
    assert.equal((await recover(afterCast.supplies!.revision)).status, 409);

    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    await settled(token);
    const recovered = await recover(afterCast.supplies!.revision);
    assert.equal(recovered.status, 200);
    const rested = recovered.body as Character;
    assert.deepEqual(rested.slotsUsed, []);
    assert.deepEqual(rested.supplies?.arcanumSpent, [7]);
    assert.equal(rested.supplies?.eldritchMasterSpent, true);
    assert.equal((await recover(rested.supplies!.revision)).status, 409);
    const choose = (spell: string, revision: number) => api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "choose-arcanum", revision, spell },
    });
    assert.equal((await choose("forcecage", rested.supplies!.revision)).status, 409);
    assert.equal((await choose("true_seeing", rested.supplies!.revision)).status, 200);
    assert.equal((await choose("feeblemind", rested.supplies!.revision)).status, 409);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const [copy] = (imported.body as SessionResponse).state.characters;
    assert.deepEqual(copy.supplies?.arcanumSpent, [7]);
    assert.deepEqual(copy.supplies?.arcana, ["true_seeing"]);
    assert.equal(copy.supplies?.eldritchMasterSpent, true);
  });

  it("adds Aura of Protection to a nearby save and doubles both smites and Divine Favor on a critical hit", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A cathedral courtyard", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const addHero = async (name: string, className: "paladin" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      return { token, character: created.body as Character };
    };
    const knight = await addHero("Seren", "paladin");
    const ally = await addHero("Vale", "fighter");
    const { character: leveled } = awardXp(knight.character, 85000);
    const paladin = { ...leveled, abilities: { ...leveled.abilities, cha: 18 } };
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(paladin);
    assert.equal((await api("POST", `/api/table/characters/${paladin.id}/prepared-spells`, {
      token: knight.token, body: { spells: ["divine_favor"] },
    })).status, 200);
    const rolls = [0.99, 0.3, 0];
    const combat = startCombat({ characters: [paladin, ally.character], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => rolls.shift() ?? 0 });
    const [source, companion, enemy] = combat.combatants;
    saveCombat(host.state.campaign.id, {
      ...combat, combatants: [{ ...source, protectionAura: undefined }, companion, enemy],
    });

    let rng = 0.25;
    t.mock.method(Math, "random", () => rng);
    const requested = await api("POST", "/api/table/combat/saves", {
      token: host.token, body: { targetId: companion.id, ability: "wis", dc: 10, reason: "a crumbling ward" },
    });
    assert.equal(requested.status, 200);
    const pending = (await table(ally.token)).combat?.pendingReaction;
    assert.ok(pending?.kind === "save");
    const savingThrow = await api("POST", "/api/table/combat/reactions", {
      token: ally.token, body: { id: pending.id, response: "roll-save" },
    });
    assert.equal(savingThrow.status, 200);
    const saveEvent = (savingThrow.body as { rollMessage: ChatMessage }).rollMessage.toolEvents[0];
    assert.equal((saveEvent.result as { auraBonus: number }).auraBonus, 4);

    const act = (body: object) => api("POST", "/api/table/combat/actions", {
      token: knight.token, body: { ...body, turnId: combatTurn(combat).id },
    });
    const favor = await act({ kind: "spell", spell: "divine_favor", targetId: paladin.id });
    assert.equal(favor.status, 200, JSON.stringify(favor.body));
    rng = 0.99;
    assert.equal((await act({ kind: "attack", targetId: enemy.id })).status, 200);
    const attack = (await table(knight.token)).combat?.turn?.pendingAttack;
    assert.ok(attack?.damage?.critical);
    rng = 0;
    const hit = await act({ kind: "roll-attack-damage", id: attack.id, smiteSlot: 1 });
    assert.equal(hit.status, 200);
    const hitEvent = (hit.body as { rollMessage: ChatMessage }).rollMessage.toolEvents[0];
    const radiant = hitEvent.result as Record<"divineSmite" | "improvedDivineSmite" | "divineFavor", { rolls: number[] }>;
    assert.deepEqual(radiant.divineSmite.rolls, [1, 1, 1, 1]);
    assert.deepEqual(radiant.improvedDivineSmite.rolls, [1, 1]);
    assert.deepEqual(radiant.divineFavor.rolls, [1, 1]);
    rng = 0.7;
    assert.equal((await act({ kind: "attack", targetId: enemy.id })).status, 200);
    rng = 0;
    const regularHit = await rollPendingDamage(knight.token);
    assert.equal(regularHit.status, 200);
    const regularEvent = (regularHit.body as { rollMessage: ChatMessage }).rollMessage.toolEvents[0];
    const regularDamage = regularEvent.result as Partial<typeof radiant>;
    assert.deepEqual(regularDamage.improvedDivineSmite?.rolls, [1]);
    assert.deepEqual(regularDamage.divineFavor?.rolls, [1]);
    assert.equal(regularDamage.divineSmite, undefined);
    assert.deepEqual((await table(knight.token)).characters.find(({ id }) => id === paladin.id)?.slotsUsed, [2]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.deepEqual((imported.body as SessionResponse).state.combat?.combatants[0].protectionAura, { bonus: 4, radius: 10 });
  });

  it("recovers level-20 monk and bard resources once at initiative in both combat entry points", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A fortress gate", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { getCharacters, saveCombat, updateCharacter } = await import("../src/db");
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const createExhaustedHero = async (name: string, className: "monk" | "bard") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      const { character } = awardXp(created.body as Character, 355000);
      const supplies = {
        ...characterSupplies(character), revision: 1,
        ...(className === "monk" ? { kiSpent: character.level } : { inspirationSpent: inspirationUses(character) }),
      };
      const exhausted = { ...character, supplies };
      updateCharacter(exhausted);
      return exhausted;
    };
    const monk = await createExhaustedHero("Ren", "monk");
    const bard = await createExhaustedHero("Lark", "bard");
    const monsters = [{ kind: "ogre" as const, count: 1 }];
    const start = () => api("POST", "/api/table/combat/start", { token: host.token, body: { monsters } });
    const assertRecovery = (heroes: Character[]) => {
      const monkSupplies = heroes.find(({ id }) => id === monk.id)?.supplies;
      const bardSupplies = heroes.find(({ id }) => id === bard.id)?.supplies;
      assert.equal(monkSupplies?.kiSpent, 16);
      assert.equal(bardSupplies?.inspirationSpent, inspirationUses(bard) - 1);
      assert.equal(monkSupplies.revision, 2);
      assert.equal(bardSupplies.revision, 2);
    };
    t.mock.method(Math, "random", () => 0.5);
    assert.equal((await start()).status, 200);
    const manual = await settled(host.token);
    assertRecovery(manual.characters);
    assert.ok(manual.messages.some(({ content }) => content.includes("Perfect Self") && content.includes("Superior Inspiration")));
    assert.equal((await start()).status, 409);
    assertRecovery((await table(host.token)).characters);

    saveCombat(host.state.campaign.id, null);
    updateCharacter(monk);
    updateCharacter(bard);
    const state = await table(host.token);
    const context = createToolContext(state.campaign, state.players, state.characters, state.me, null);
    const tool = buildTools(context).start_combat;
    const execution = { toolCallId: "initiative-recovery", messages: [], context: {} };
    const result = await tool.execute!({ reason: "The gate guard attacks.", monsters, fixedRoster: true }, execution);
    assert.ok("ok" in result && result.ok);
    assert.ok(context.combat?.active);
    assertRecovery(context.party);
    assertRecovery(getCharacters(state.campaign.id));
  });

  it("lets a ranger cross difficult terrain at normal cost and Hide with Vanish", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An overgrown road", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Rowan" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Rowan", className: "ranger", ancestry: "Human" },
    });
    const id = (created.body as Character).id;
    for (const amount of [100000, 100000, 65000]) {
      assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
        token: host.token, body: { amount },
      })).status, 200);
    }
    const [hero] = (await table(token)).characters;
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0,
      layout: {
        partyStart: "trail", enemyStart: "clearing",
        zones: [{ id: "trail", name: "Trail", exit: true }, { id: "brush", name: "Brush", obscured: "heavy" },
          { id: "clearing", name: "Clearing" }],
        paths: [{ from: "trail", to: "brush", feet: 15, difficult: true }, { from: "brush", to: "clearing", feet: 15 }],
      },
    });
    const [ranger, ogre] = combat.combatants;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, {
      ...combat, combatants: [{ ...ranger, landsStride: undefined, feralSenses: undefined }, ogre],
    });
    const turnId = combatTurn(combat).id;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    t.mock.method(Math, "random", () => 0.9);
    assert.equal((await act({ kind: "move", zoneId: "brush", expectedMovementSpent: 0 })).status, 200);
    assert.equal((await act({ kind: "hide", bonus: true })).status, 200);
    assert.equal((await act({ kind: "hide", bonus: true })).status, 409);
    const hidden = (await table(token)).combat!;
    assert.equal(hidden.turn?.movementSpent, 15);
    assert.equal(hidden.turn?.bonusActionUsed, true);
    assert.equal(hidden.turn?.action, null);
    assert.deepEqual(hidden.combatants.find((actor) => actor.id === id)?.hiding?.from, [ogre.id]);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copied = (imported.body as SessionResponse).state.combat?.combatants.find(({ kind }) => kind === "pc");
    assert.equal(copied?.landsStride, true);
    assert.equal(copied?.feralSenses, true);
  });

  it("restores rogue defenses in an older encounter and lets Blindsense target a nearby hidden foe", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A dark passage", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Sable" },
    })).body as SessionResponse;
    const { body } = await api("POST", "/api/table/characters", {
      token, body: { name: "Sable", className: "rogue", ancestry: "Human" },
    });
    const id = (body as Character).id;
    for (const amount of [100000, 100000, 65000]) {
      assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
        token: host.token, body: { amount },
      })).status, 200);
    }
    const [hero] = (await table(token)).characters;
    assert.equal(hero.level, 18);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0,
      layout: {
        partyStart: "passage", enemyStart: "passage",
        zones: [{ id: "passage", name: "Passage", obscured: "heavy" }, { id: "exit", name: "Exit", exit: true }],
        paths: [{ from: "passage", to: "exit", feet: 15 }],
      },
    });
    const [rogue, enemy] = combat.combatants;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, {
      ...combat,
      combatants: [
        { ...rogue, blindsense: undefined, elusive: undefined },
        { ...enemy, hiding: { stealth: 25, from: [id] } },
      ],
    });

    const loaded = await table(token);
    assert.ok(loaded.combat?.combatants.find((actor) => actor.id === id)?.blindsense);
    const unseen = loaded.combat?.combatants.find(actor => actor.id === enemy.id);
    assert.equal(unseen?.name, "Hidden foe");
    assert.doesNotMatch(JSON.stringify(unseen), /passage|ogre/i);
    assert.ok(loaded.combat?.combatants.find((actor) => actor.id === id)?.elusive);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = (imported.body as SessionResponse).state;
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "pc")?.elusive, true);
    assert.deepEqual(copy.combat?.combatants.find(({ kind }) => kind === "monster")?.hiding?.from, [copy.characters[0].id]);

    t.mock.method(Math, "random", () => 0.6);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "attack", targetId: enemy.id, turnId: combatTurn(combat).id },
    })).status, 200);
    const pending = (await table(token)).combat?.turn?.pendingAttack;
    assert.equal(pending?.attack.mode, "normal", "Both creatures are unseen in this zone.");
    assert.equal((await rollPendingDamage(token)).status, 200);
  });

  it("lets a surprised barbarian Rage first and adds one weapon die to a Brutal Critical", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An ambush at the pass", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Kora" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Kora", className: "barbarian", ancestry: "Human" },
    });
    const id = (created.body as Character).id;
    assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
      token: host.token, body: { amount: 48000 },
    })).status, 200);

    const rolls = [0, 0.99, 0.2, 0.99];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const started = await api("POST", "/api/table/combat/start", {
      token: host.token,
      body: { monsters: [{ kind: "ogre", count: 1 }], surprise: { heroIds: [id], monsterIndices: [] } },
    });
    assert.equal(started.status, 200);
    const opening = await settled(token);
    assert.equal(opening.turn.activeCombatantId, id);
    assert.equal(opening.turn.activePlayerId, opening.me.id);
    assert.ok(opening.combat);
    assert.equal(opening.combat.combatants.find((actor) => actor.id === id)?.surprised, true);
    const targetId = opening.combat.combatants.find(({ kind }) => kind === "monster")!.id;
    const turnId = combatTurn(opening.combat).id;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    assert.equal((await act({ kind: "attack", targetId })).status, 409);
    assert.equal((await act({ kind: "rage" })).status, 200);
    const raging = await table(token);
    assert.equal(raging.characters[0].supplies?.rageSpent, 1);
    assert.equal(raging.combat?.turn?.bonusActionUsed, true);
    assert.equal(raging.combat?.combatants.find((actor) => actor.id === id)?.surprised, undefined);

    assert.equal((await act({ kind: "attack", targetId })).status, 200);
    const damage = await rollPendingDamage(token);
    assert.equal(damage.status, 200);
    const resolved = await table(token);
    assert.ok(resolved.messages.some(({ content }) => content.includes("including 1 from Brutal Critical")));
  });

  it("casts Expeditious Retreat and Ray of Frost together, restores their state, and unlocks a later bonus Dash", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An exposed bridge", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const wizard = created.body as Character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["expeditious_retreat"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "zombie", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0,
    });
    const enemy = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);

    const action = (body: object, turnId = combatTurn(combat).id) => api("POST", "/api/table/combat/actions", {
      token: owner.token, body: { ...body, turnId },
    });
    const retreat = { kind: "spell", spell: "expeditious_retreat", slotLevel: 1 };
    assert.equal((await action({ ...retreat, targetId: enemy.id })).status, 409);
    assert.equal((await action({ ...retreat, targetId: wizard.id })).status, 200);
    assert.equal((await action({ kind: "dash", bonus: true })).status, 409);
    t.mock.method(Math, "random", () => 0.75);
    assert.equal((await action({ kind: "spell", spell: "ray_of_frost", targetId: enemy.id })).status, 200);
    assert.equal((await rollPendingDamage(owner.token)).status, 200);
    const afterCasts = await table(owner.token);
    assert.equal(afterCasts.combat?.turn?.dashed, true);
    assert.deepEqual(afterCasts.characters[0].slotsUsed, [1]);
    assert.equal(afterCasts.combat?.combatants.find(({ id }) => id === enemy.id)?.timedEffects?.[0]?.sourceId, wizard.id);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = (restored.body as SessionResponse).state;
    const copiedHero = copy.combat?.combatants.find(({ kind }) => kind === "pc");
    assert.equal(copiedHero?.concentration?.spell, "expeditious_retreat");
    assert.equal(copiedHero.concentration.targetId, copy.characters[0].id);
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "monster")?.timedEffects?.[0]?.sourceId, copiedHero.id);

    assert.equal((await action({ kind: "end-turn" })).status, 200);
    const next = await table(owner.token);
    assert.equal(next.combat?.round, 2);
    const zombie = next.combat?.combatants.find(({ id }) => id === enemy.id);
    assert.equal(zombie?.zoneId, "enemy");
    assert.equal(zombie?.timedEffects, undefined);
    const nextId = combatTurn(next.combat!).id;
    assert.equal((await action({ kind: "dash", bonus: true }, nextId)).status, 200);
    assert.equal((await action({ kind: "dash" }, nextId)).status, 200);
    assert.equal((await table(owner.token)).combat?.turn?.extraDashes, 1);
  });

  for (const pin of [false, true]) it(`saves and releases a player's ${pin ? "Grappler pin" : "grapple"} without another attack`, async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A cramped passage", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "fighter", ancestry: "Human", skills: ["athletics"] },
    });
    assert.equal(created.status, 200);
    let fighter = created.body as Character;
    if (pin) {
      assert.equal((await api("POST", `/api/table/characters/${fighter.id}/xp`, {
        token: host.token, body: { amount: 2700 },
      })).status, 200);
      const feat = await api("POST", `/api/table/characters/${fighter.id}/feat`, {
        token: owner.token, body: { feat: "grappler" },
      });
      assert.equal(feat.status, 200);
      fighter = feat.body as Character;
    }
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [fighter], monsters: [{ kind: "goblin", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const enemy = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.99, 0];
    const random = t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "An invalid or repeated action must not roll");
      return dice.shift()!;
    });
    const action = (kind: string) => api("POST", "/api/table/combat/actions", {
      token: owner.token, body: { kind, turnId: combatTurn(combat).id, targetId: enemy.id },
    });
    assert.equal((await action("grapple")).status, 200);
    assert.equal((await action("grapple")).status, 409);
    assert.equal((await action("pin")).status, 409);
    assert.equal(random.mock.callCount(), 2);
    if (pin) {
      assert.equal((await action("action-surge")).status, 200);
      dice.push(0.99, 0);
      assert.equal((await action("pin")).status, 200);
      assert.equal((await action("pin")).status, 409);
      assert.equal(random.mock.callCount(), 4);
    }
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = (restored.body as SessionResponse).state;
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "monster")?.grapple?.sourceId, copy.characters[0].id);
    assert.equal(Boolean(copy.combat?.combatants[0].pinning), pin);
    assert.equal(Boolean(copy.combat?.combatants[1].grapple?.restrains), pin);
    assert.notEqual(copy.characters[0].id, fighter.id);

    assert.equal((await action("release-grapple")).status, 200);
    assert.equal((await action("release-grapple")).status, 409);
    const after = await table(owner.token);
    const freed = after.combat?.combatants.find(({ id }) => id === enemy.id);
    assert.equal(after.combat?.combatants[0].pinning, undefined);
    assert.equal(freed?.grapple, undefined);
    assert.ok(!freed?.conditions.includes("grappled"));
    assert.equal(after.combat?.turn?.weaponAttacks, 1);
  });

  it("restores a sentinel's second slam at a Shield prompt without repeating the first", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A stone vault", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const wizard = created.body as Character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["shield"] },
    })).status, 200);

    const initiative = [0, 0.99];
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "stone_sentinel", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const rolls = [0, 0.75]; // First slam misses; second slam hits and waits for Shield.
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Do not reroll or spend an extra attack");
      return rolls.shift()!;
    });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const waiting = await table(owner.token);
    assert.equal(waiting.combat?.turn?.monsterAttacks, 1);
    assert.equal(waiting.combat?.pendingShield?.attack.natural, 16);
    assert.equal(rolls.length, 0);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copy = restored.body as SessionResponse;
    assert.equal(copy.state.combat?.turn?.monsterAttacks, 1);
    const pending = copy.state.combat?.pendingShield;
    assert.ok(pending);
    await startSession(copy.token);
    rolls.push(0, 0);
    assert.equal((await api("POST", "/api/table/combat/reactions", {
      token: copy.token, body: { id: pending.id, response: "pass" },
    })).status, 200);
    assert.deepEqual(rolls, []);
    const after = await table(copy.token);
    assert.equal(after.turn.activeCombatantId, copy.state.characters[0].id);
    assert.equal(after.characters[0].hp, wizard.hp - 4);
    assert.equal(after.messages.filter(({ toolEvents }) => toolEvents.some(({ name }) => name === "attack")).length, 2);
  });

  it("resolves a zone spell against enemies and allies with one damage roll and individual saves", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A rock quarry", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "wizard" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token, hero: created.body as Character };
    };
    const mage = await join("Ada", "wizard");
    const fighter = await join("Bri", "fighter");
    const awarded = await api("POST", `/api/table/characters/${mage.hero.id}/xp`, {
      token: host.token, body: { amount: 900 },
    });
    assert.equal(awarded.status, 200);
    const wizard = (awarded.body as { character: Character }).character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token: mage.token, body: { spells: ["shatter"] },
    })).status, 200);
    const layout = encounterLayout("barricaded-approach");
    layout.zones.push({ id: "ridge", name: "Far ridge" });
    layout.paths.push({ from: "enemy", to: "ridge", feet: 50 });
    const dice = [0.99, 0.5, 0.2, 0];
    const combat = startCombat({
      characters: [wizard, fighter.hero], monsters: [{ kind: "goblin", count: 2 }],
      layout, rng: () => dice.shift() ?? 0,
    });
    const [near, far] = combat.combatants.filter(({ kind }) => kind === "monster");
    combat.combatants = combat.combatants.map((combatant) => {
      if (combatant.id === wizard.id) return { ...combatant, zoneId: "exit" };
      if (combatant.id === near.id) return { ...combatant, zoneId: "middle" };
      return combatant;
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (body: object, token = mage.token) => api("POST", "/api/table/combat/actions", {
      token, body: { ...body, spell: "shatter", slotLevel: 2, turnId: combatTurn(combat).id },
    });
    const area = { kind: "area-spell", zoneId: "middle" };
    assert.equal((await cast(area, fighter.token)).status, 403);
    assert.equal((await cast({ kind: "spell", targetId: near.id })).status, 409);
    assert.equal((await cast({ ...area, zoneId: "ridge" })).status, 409);
    assert.equal((await cast({ ...area, zoneId: "unknown" })).status, 409);
    assert.ok((await table(mage.token)).characters.find(({ id }) => id === wizard.id)?.slotsUsed.every((used) => used === 0));

    const rolls = [0.38, 0.38, 0.38, 0.99, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "No reroll of the shared damage or individual saves");
      return rolls.shift()!;
    });
    assert.equal((await cast(area)).status, 200);
    assert.equal((await cast(area)).status, 409);
    assert.deepEqual(rolls, []);
    const resolved = await table(host.token);
    assert.equal(resolved.combat?.turn?.action, "leveled-spell");
    assert.equal(resolved.characters.find(({ id }) => id === wizard.id)?.slotsUsed[1], 1);
    assert.equal(resolved.characters.find(({ id }) => id === wizard.id)?.hp, wizard.hp);
    assert.equal(resolved.characters.find(({ id }) => id === fighter.hero.id)?.hp, fighter.hero.hp - 6);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === near.id)?.hp, 0);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === far.id)?.hp, far.hp);
    const result = resolved.messages.at(-1)?.toolEvents[0]?.result as {
      damage: { total: number };
      targets: { targetId: string; save: { success: boolean }; damage: number }[];
    };
    assert.equal(result.damage.total, 12);
    assert.deepEqual(result.targets.map(({ targetId, save, damage }) => [targetId, save.success, damage]), [
      [fighter.hero.id, true, 6],
      [near.id, false, 12],
    ]);
  });

  it("upcasts Scorching Ray at multiple imported monsters for one action and slot", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A crossroads", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const { body: created } = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const awarded = await api("POST", `/api/table/characters/${(created as Character).id}/xp`, {
      token: host.token, body: { amount: 6500 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["scorching_ray"] },
    })).status, 200);
    const initiative = [0.99, 0, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "axe_beak", count: 1 }, { kind: "guard", count: 1 }],
      rng: () => initiative.shift() ?? 0,
    });
    const axeBeak = combat.combatants.find(({ monsterKind }) => monsterKind === "axe_beak")!;
    const guard = combat.combatants.find(({ monsterKind }) => monsterKind === "guard")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (targetIds: string[]) => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "multi-spell", spell: "scorching_ray", slotLevel: 3, turnId: combatTurn(combat).id, targetIds },
    });
    const rolls = [0.8, 0, 0, 0, 0.8, 0, 0, 0.8, 0, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Each ray rolls separately, and misses do not roll damage");
      return rolls.shift()!;
    });
    assert.equal((await cast([axeBeak.id, guard.id, axeBeak.id])).status, 409);
    assert.equal((await cast([axeBeak.id, guard.id, axeBeak.id, "unknown"])).status, 409);
    assert.equal(rolls.length, 10);
    const targets = [axeBeak.id, guard.id, axeBeak.id, guard.id];
    assert.equal((await cast(targets)).status, 200);
    assert.equal((await cast(targets)).status, 409);
    assert.deepEqual(rolls, []);
    const resolved = await table(host.token);
    assert.equal(resolved.characters[0].slotsUsed[2], 1);
    assert.equal(resolved.combat?.turn?.action, "leveled-spell");
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === axeBeak.id)?.hp, axeBeak.hp - 4);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === guard.id)?.hp, guard.hp - 2);
    const result = resolved.messages.at(-1)?.toolEvents[0]?.result as {
      targets: { targetId: string; attack: { hit: boolean } }[];
    };
    assert.deepEqual(result.targets.map(({ targetId, attack }) => [targetId, attack.hit]), [
      [axeBeak.id, true], [guard.id, false], [axeBeak.id, true], [guard.id, true],
    ]);
  });

  it("restores a Heroism pool linked to its caster and removes it when concentration ends", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A lonely watchtower", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "bard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const character = created.body as Character;
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["heroism"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, ...body },
    });
    assert.equal((await action({ kind: "multi-spell", spell: "heroism", slotLevel: 1, targetIds: [character.id] })).status, 200);
    t.mock.method(Math, "random", () => 0);
    assert.equal((await action({ kind: "end-turn" })).status, 200);
    const active = (await table(token)).combat!.combatants[0];
    assert.ok(active.temporaryHp?.amount);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!.combatants[0];
    assert.notEqual(restored.concentration?.id, active.concentration?.id);
    assert.equal(restored.temporaryHp?.amount, active.temporaryHp?.amount);
    assert.equal(restored.temporaryHp?.concentrationId, restored.concentration?.id);
    assert.equal(restored.heroism?.[0].sourceId, restored.id);

    assert.equal((await api("POST", "/api/table/combat/concentration/end", {
      token, body: { characterId: character.id, id: active.concentration?.id },
    })).status, 200);
    assert.equal((await table(token)).combat?.combatants[0].temporaryHp, undefined);
  });

  it("restores a monster grapple and lets a hero escape it with Misty Step", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A jungle trail", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const awarded = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 900 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["misty_step"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "giant_constrictor_snake", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0,
    });
    const [hero, snake] = combat.combatants;
    combat.combatants = [
      { ...hero, conditions: ["grappled"], grapple: { sourceId: snake.id, escapeDc: 16, reach: 5, restrains: true, slowsMovement: false } },
      { ...snake, zoneId: hero.zoneId },
    ];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const [newHero, newSnake] = restored.combatants;
    assert.notEqual(newSnake.id, snake.id);
    assert.deepEqual(newHero.grapple, { sourceId: newSnake.id, escapeDc: 16, reach: 5, restrains: true, slowsMovement: false });

    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, ...body },
    });
    const random = t.mock.method(Math, "random", () => 0);
    assert.equal((await action({ kind: "move", zoneId: "middle", expectedMovementSpent: 0 })).status, 409);
    assert.equal((await action({ kind: "escape-grapple", skill: "acrobatics" })).status, 200);
    assert.equal((await action({ kind: "escape-grapple", skill: "athletics" })).status, 409);
    const teleport = (zoneId: string) => action({ kind: "area-spell", spell: "misty_step", slotLevel: 2, zoneId });
    assert.equal((await teleport("enemy")).status, 409);
    assert.equal((await teleport("middle")).status, 200);
    assert.equal(random.mock.callCount(), 1, "Only the escape check rolls; teleporting does not provoke an attack");
    const resolved = await table(token);
    assert.equal(resolved.combat?.combatants[0].zoneId, "middle");
    assert.equal(resolved.combat?.combatants[0].grapple, undefined);
    assert.equal(resolved.combat?.combatants[1].zoneId, "party");
    assert.equal(resolved.combat?.turn?.movementSpent ?? 0, 0);
    assert.equal(resolved.characters[0].slotsUsed[1], 1);
  });

  it("casts Lightning Bolt down the chosen branch of a positioned encounter", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A cliff road", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const awarded = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6500 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["lightning_bolt"] },
    })).status, 200);
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "ogre", count: 2 }], layout: encounterLayout("rocky-escarpment"),
      rng: () => initiative.shift() ?? 0,
    });
    const [aimed, side] = combat.combatants.filter(({ kind }) => kind === "monster");
    combat.combatants = combat.combatants.map((entry) => entry.id === side.id ? { ...entry, zoneId: "ramp" } : entry);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (zoneId: string) => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "area-spell", spell: "lightning_bolt", slotLevel: 3, zoneId, turnId: combatTurn(combat).id },
    });
    const random = t.mock.method(Math, "random", () => 0);
    assert.equal((await cast("middle")).status, 409);
    assert.equal(random.mock.callCount(), 0);
    assert.equal((await cast("enemy")).status, 200);
    const resolved = await table(host.token);
    assert.equal(random.mock.callCount(), 9);
    assert.equal(resolved.characters[0].slotsUsed[2], 1);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === aimed.id)?.hp, aimed.hp - 8);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === side.id)?.hp, side.hp);
  });

  it("preserves a stirge's attachment in a backup and lets a hero detach it as an action", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A marsh trail", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const initiative = [0, 0.99];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "stirge", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: () => initiative.shift() ?? 0,
    });
    const rolls = [0.9, 0];
    const result = resolveMonsterTurn(combat, () => rolls.shift() ?? 0)!;
    const stirge = result.state.combatants.find(({ monsterKind }) => monsterKind === "stirge")!;
    assert.equal(stirge.bloodDrain?.targetId, hero.id);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, result.state);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const restoredHero = restored.combatants.find(({ kind }) => kind === "pc")!;
    assert.notEqual(restoredHero.id, hero.id);
    assert.deepEqual(restored.combatants.find(({ monsterKind }) => monsterKind === "stirge")?.bloodDrain,
      { targetId: restoredHero.id, drained: 0 });

    const detached = await api("POST", "/api/table/combat/actions", {
      token: player.token,
      body: { kind: "detach-stirge", turnId: combatTurn(result.state).id, targetId: stirge.id },
    });
    assert.equal(detached.status, 200);
    const state = (await table(host.token)).combat!;
    assert.equal(state.combatants.find(({ id }) => id === stirge.id)?.bloodDrain, undefined);
    assert.equal(combatTurn(state).action, "other");
  });

  it("distinguishes inspecting and touching a Minor Illusion and restores who discerned it", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A quiet hall", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "wizard" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const hero = (await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } })).body as Character;
      return { token, hero };
    };
    const caster = await join("Ada", "wizard");
    const viewer = await join("Bryn", "fighter");
    assert.equal((await api("POST", `/api/table/characters/${caster.hero.id}/prepared-spells`, {
      token: caster.token, body: { spells: caster.hero.preparedSpells, cantrips: ["minor_illusion"] },
    })).status, 200);
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({
      characters: [caster.hero, viewer.hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = async (token: string, body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn((await table(token)).combat!).id, ...body },
    });
    assert.equal((await action(caster.token, {
      kind: "area-spell", spell: "minor_illusion", zoneId: "middle", minorIllusion: { kind: "image", description: "A small crate" },
    })).status, 200);
    const active = (await table(caster.token)).combat!;
    const image = active.combatants[0].minorIllusion!;
    assert.equal(image.expiresRound, 11);
    assert.equal(active.combatants[0].concentration, undefined);
    assert.equal((await action(caster.token, { kind: "end-turn" })).status, 200);
    const examine = (method: string) => action(viewer.token, { kind: "inspect-minor-illusion", illusionId: image.id, method });
    const rng = t.mock.method(Math, "random", () => 0);
    assert.equal((await examine("investigate")).status, 200);
    const investigated = (await table(viewer.token)).combat!;
    assert.deepEqual(investigated.combatants[0].minorIllusion?.discernedBy, []);
    assert.equal(rng.mock.callCount(), 1);

    const nextViewerTurn = advanceTurn(advanceTurn(advanceTurn(investigated).state).state).state;
    nextViewerTurn.combatants[1].inspiration = { sides: 12, expiresRound: 101 };
    saveCombat(host.state.campaign.id, nextViewerTurn);
    rng.mock.mockImplementation(() => 0.5);
    assert.equal((await examine("investigate")).status, 200);
    const pending = (await table(viewer.token)).combat!.pendingReaction!;
    assert.equal(pending.kind, "spell-check-inspiration");
    assert.deepEqual(pending.challenge, { spell: "minor_illusion", illusionId: image.id });
    assert.deepEqual((await table(viewer.token)).combat!.combatants[0].minorIllusion?.discernedBy, []);
    const snapshot = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: snapshot.body });
    assert.equal(copy.status, 201);
    const restoredPrompt = (copy.body as SessionResponse).state.combat!.pendingReaction!;
    assert.equal(restoredPrompt.kind, "spell-check-inspiration");
    assert.deepEqual(restoredPrompt.roll, pending.roll);
    assert.equal((await api("POST", "/api/table/combat/reactions", {
      token: viewer.token, body: { id: pending.id, response: "inspire-check" },
    })).status, 200);
    assert.deepEqual((await table(viewer.token)).combat!.combatants[0].minorIllusion?.discernedBy, [viewer.hero.id]);
    assert.equal(rng.mock.callCount(), 3);
    saveCombat(host.state.campaign.id, nextViewerTurn);
    assert.equal((await examine("touch")).status, 200);
    assert.equal(rng.mock.callCount(), 3, "Touching the image does not roll Investigation");
    assert.equal((await table(viewer.token)).combat!.combatants[1].inspiration?.sides, 12);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    assert.notEqual(restored.combatants[1].id, viewer.hero.id);
    assert.deepEqual(restored.combatants[0].minorIllusion?.discernedBy, [restored.combatants[1].id]);
  });

  it("keeps Message and its single reply between the two seats and the host", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A quiet hall", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "wizard" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const hero = (await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } })).body as Character;
      return { token, hero };
    };
    const sender = await join("Ada", "wizard");
    const recipient = await join("Bryn", "fighter");
    const other = await join("Cato", "fighter");
    assert.equal((await api("POST", `/api/table/characters/${sender.hero.id}/prepared-spells`, {
      token: sender.token, body: { spells: sender.hero.preparedSpells, cantrips: ["message"] },
    })).status, 200);

    const send = (content: string, turnId?: string) => api("POST", "/api/table/spells/message", {
      token: sender.token, body: { targetId: recipient.hero.id, content, turnId },
    });
    assert.equal((await send("Meet at the arch.")).status, 200);
    const whisper = (await table(recipient.token)).messages.find(({ content }) => content === "Meet at the arch.")!;
    assert.deepEqual(whisper.privateTo, [sender.hero.playerId, recipient.hero.playerId]);
    assert.ok((await table(host.token)).messages.some(({ id }) => id === whisper.id));
    assert.ok(!(await table(other.token)).messages.some(({ id }) => id === whisper.id));
    const reply = (token: string) => api("POST", `/api/table/spells/message/${whisper.id}/reply`, {
      token, body: { content: "I'll be there." },
    });
    assert.equal((await reply(other.token)).status, 409);
    assert.equal((await reply(sender.token)).status, 409);
    const attempts = await Promise.all([reply(recipient.token), reply(recipient.token)]);
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
    assert.equal((await table(sender.token)).messages.filter(({ content }) => content === "I'll be there.").length, 1);
    assert.ok(!(await table(other.token)).messages.some(({ content }) => content === "I'll be there."));

    const layout = encounterLayout("open-approach");
    const initiative = [0.99, 0, 0];
    const combat = startCombat({
      characters: [sender.hero, recipient.hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...layout, paths: layout.paths.map((path) =>
        path.from === "party" ? { ...path, feet: 110, blocksLineOfEffect: true } : path) },
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    const withTargetAt = (zoneId: string) => saveCombat(host.state.campaign.id, {
      ...combat, combatants: combat.combatants.map((actor) => actor.id === recipient.hero.id ? { ...actor, zoneId } : actor),
    });
    const turnId = combatTurn(combat).id;
    withTargetAt("enemy");
    assert.equal((await send("Too far away.", turnId)).status, 409);
    withTargetAt("middle");
    assert.equal((await send("Go around the corner.", turnId)).status, 200);
    assert.equal((await send("A second action.", turnId)).status, 409);
    assert.equal((await table(sender.token)).combat?.turn?.action, "cantrip");
  });

  it("places, moves, and restores a first-level wizard's Dancing Lights", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A lightless cavern", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const wizard = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    })).body as Character;
    assert.equal((await api("POST", `/api/table/characters/${wizard.id}/prepared-spells`, {
      token, body: { spells: wizard.preparedSpells, cantrips: ["dancing_lights"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const cavern = encounterLayout("unlit-cavern");
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...cavern, paths: cavern.paths.map((path) => ({ ...path, feet: 15 })) },
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, ...body },
    });
    const cast = (additionalLightZones: string[]) => action({
      kind: "area-spell", spell: "dancing_lights", zoneId: "party", additionalLightZones,
    });
    assert.equal((await cast(["enemy"])).status, 409);
    assert.equal((await cast(["middle"])).status, 200);
    const lit = (await table(token)).combat!;
    assert.equal(encounterIllumination(lit, "party"), "dim");
    assert.equal(encounterIllumination(lit, "enemy"), undefined);

    const move = (zoneIds: string[]) => action({ kind: "move-dancing-lights", zoneIds });
    assert.equal((await move(["middle", "middle"])).status, 409);
    assert.equal((await move(["middle", "enemy"])).status, 200);
    assert.equal((await move(["party", "middle"])).status, 409);
    const moved = (await table(token)).combat!;
    assert.equal(encounterIllumination(moved, "party"), undefined);
    assert.equal(encounterIllumination(moved, "enemy"), "dim");

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const caster = restored.combatants[0];
    assert.equal(caster.concentration?.targetId, caster.id);
    assert.deepEqual(caster.concentration?.dancingLights, ["middle", "enemy"]);
    assert.equal(encounterIllumination(restored, "enemy"), "dim");
    const outOfRange = reconcileSpellConditions({
      ...restored,
      combatants: [{ ...caster, zoneId: "exit" }, ...restored.combatants.slice(1)],
      layout: { ...restored.layout!, paths: restored.layout!.paths.map((path) =>
        path.from === "exit" ? { ...path, feet: 100 } : path) },
    });
    assert.deepEqual(outOfRange.combatants[0].concentration?.dancingLights, ["middle"]);
    assert.equal(encounterIllumination(outOfRange, "enemy"), undefined);

    assert.equal((await api("POST", "/api/table/combat/concentration/end", {
      token, body: { characterId: wizard.id, id: moved.combatants[0].concentration?.id },
    })).status, 200);
    assert.equal(encounterIllumination((await table(token)).combat!, "enemy"), undefined);
  });

  it("lets a first-level cleric spend Guidance and Resistance only on chosen rolls", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A collapsing temple", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const cleric = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "cleric", ancestry: "Human" },
    })).body as Character;
    assert.equal((await api("POST", `/api/table/characters/${cleric.id}/prepared-spells`, {
      token, body: { spells: cleric.preparedSpells, cantrips: ["guidance", "resistance"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [cleric], monsters: [{ kind: "goblin", count: 1 }],
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = async (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn((await table(token)).combat!).id, ...body },
    });
    const cast = (spell: string) => action({ kind: "spell", spell, targetId: cleric.id });
    const rolls = t.mock.method(Math, "random", () => 0);
    assert.equal((await cast("guidance")).status, 200);
    assert.equal((await action({ kind: "end-turn" })).status, 200);
    assert.equal((await action({ kind: "search" })).status, 200);
    assert.equal((await table(token)).combat?.combatants[0].concentration?.spell, "guidance");
    assert.equal((await action({ kind: "end-turn" })).status, 200);

    const randomValues = [0.99, 0.45];
    rolls.mock.mockImplementation(() => randomValues.shift() ?? 0);
    const search = await action({ kind: "search", useGuidance: true });
    assert.equal(search.status, 200);
    const searchRoll = (search.body as { rollMessage: { toolEvents: { result: { roll: { total: number }; guidance: { total: number } } }[] } })
      .rollMessage.toolEvents[0].result;
    assert.equal(searchRoll.guidance.total, 4);
    assert.equal((await table(token)).combat?.combatants[0].concentration, undefined);
    assert.equal((await action({ kind: "end-turn" })).status, 200);
    assert.equal((await cast("resistance")).status, 200);

    const save = async (useResistance: boolean) => {
      assert.equal((await api("POST", "/api/table/combat/saves", {
        token: host.token, body: { targetId: cleric.id, ability: "dex", dc: 13, reason: "Falling rubble" },
      })).status, 200);
      const pending = (await table(token)).combat!.pendingReaction!;
      return api("POST", "/api/table/combat/reactions", { token, body: { id: pending.id, response: "roll-save", useResistance } });
    };
    assert.equal((await save(false)).status, 200);
    assert.equal((await table(token)).combat?.combatants[0].concentration?.spell, "resistance");
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!.combatants[0];
    assert.equal(restored.concentration?.targetId, restored.id);

    const saveRolls = [0.99, 0.45];
    rolls.mock.mockImplementation(() => saveRolls.shift() ?? 0);
    const saved = await save(true);
    assert.equal(saved.status, 200);
    const bonus = (saved.body as { rollMessage: { toolEvents: { result: { resistance: { total: number } } }[] } })
      .rollMessage.toolEvents[0].result.resistance;
    assert.equal(bonus.total, 4);
    assert.equal((await table(token)).combat?.combatants[0].concentration, undefined);
  });

  it("uses a first-level druid's Shillelagh against an illuminating giant fire beetle", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A dark forest", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const druid = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "druid", ancestry: "Human" },
    })).body as Character;
    const equipped = await api("POST", `/api/table/characters/${druid.id}/supplies`, {
      token, body: { kind: "equip", slot: "weapon", item: "quarterstaff", revision: 0 },
    });
    assert.equal(equipped.status, 200);
    assert.equal((await api("POST", `/api/table/characters/${druid.id}/prepared-spells`, {
      token, body: { spells: druid.preparedSpells, cantrips: ["shillelagh"] },
    })).status, 200);
    const hero = (await table(token)).characters[0];
    assert.equal(characterWeapon(hero).damage, "1d6");
    const initiative = [0.99, 0];
    const layout = encounterLayout("close-quarters");
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "giant_fire_beetle", count: 1 }, { kind: "guard", count: 1 }],
      layout: { ...layout, enemyStart: "middle", zones: layout.zones.map((zone) => ({ ...zone, darkness: "natural" })) },
      rng: () => initiative.shift() ?? 0,
    });
    const [actor] = combat.combatants;
    const beetle = combat.combatants.find(({ monsterKind }) => monsterKind === "giant_fire_beetle")!;
    assert.equal(encounterIllumination(combat, "party"), "bright");
    assert.equal(encounterIllumination(combat, "exit"), "dim");
    assert.equal(canSeeCombatant(combat, actor, beetle), true);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, ...body },
    });
    assert.equal((await action({ kind: "spell", spell: "shillelagh", targetId: actor.id })).status, 200);
    const active = (await table(token)).combat!;
    assert.equal(active.turn?.action, null);
    assert.equal(active.turn?.bonusSpell, true);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    const weapon = characterWeapon(restored.characters[0], restored.combat!.combatants[0]);
    assert.equal(weapon.ability, "wis");
    assert.equal(weapon.damage, "1d8");
    assert.equal(weapon.magical, true);
    const expired = advanceTurn({ ...active, round: 10, turnIndex: active.combatants.length - 1 }).state;
    assert.equal(expired.combatants[0].shillelagh, undefined);

    t.mock.method(Math, "random", () => 0.9);
    assert.equal((await action({ kind: "attack", targetId: beetle.id })).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    const fought = await table(token);
    const attack = fought.messages.flatMap(({ toolEvents }) => toolEvents).find(({ name }) => name === "attack_damage");
    assert.ok(attack);
    const roll = attack.result as { magical?: boolean; attack: { damage: { expression: string } } };
    assert.equal(roll.magical, true);
    assert.equal(roll.attack.damage.expression, `1d8+${weapon.modifier}`);
    assert.equal(fought.combat?.combatants.find(({ id }) => id === beetle.id)?.hp, 0);
    assert.equal(encounterIllumination(fought.combat!, "party"), "bright");
  });

  it("attaches Light to a hostile creature's gear on a failed save and restores the bearer link", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A lightless cavern", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const character = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    })).body as Character;
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: character.preparedSpells, cantrips: ["light"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const layout = encounterLayout("close-quarters");
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...layout, enemyStart: "middle", zones: layout.zones.map((zone) => ({ ...zone, darkness: "natural" })) },
      rng: () => initiative.shift() ?? 0,
    });
    const [caster, bearer] = combat.combatants;
    const { saveCombat } = await import("../src/db");
    assert.equal(canSeeCombatant(combat, caster, bearer), false);
    const cast = () => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "spell", spell: "light", targetId: bearer.id, turnId: combatTurn(combat).id },
    });
    const rolls = t.mock.method(Math, "random", () => 0.99);
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await cast()).status, 200);
    assert.equal((await table(token)).combat?.combatants[0].lightSpell, undefined);

    rolls.mock.mockImplementation(() => 0);
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await cast()).status, 200);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const [restoredCaster, restoredBearer] = restored.combatants;
    assert.notEqual(restoredBearer.id, bearer.id);
    assert.deepEqual(restoredCaster.lightSpell, { targetId: restoredBearer.id, expiresRound: 601 });
    assert.equal(encounterIllumination(restored, "middle"), "bright");
    assert.equal(canSeeCombatant(restored, restoredCaster, restoredBearer), true);
    assert.equal(encounterIllumination({
      ...restored, layout: { ...restored.layout!, zones: restored.layout!.zones.map((zone) =>
        zone.id === "middle" ? { ...zone, darkness: "magical" } : zone) },
    }, "middle"), undefined);

    const active = (await table(token)).combat!;
    const ready = advanceTurn(advanceTurn(active).state).state;
    saveCombat(host.state.campaign.id, ready);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "dismiss-light", spell: "light", turnId: combatTurn(ready).id },
    })).status, 200);
    assert.equal(encounterIllumination((await table(token)).combat!, "middle"), undefined);
  });

  it("lets a first-level wizard learn Chill Touch and restores both timed effects from backup", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A forgotten tomb", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const character = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    })).body as Character;
    const prepare = (cantrips: string[]) => api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: character.preparedSpells, cantrips },
    });
    assert.equal((await prepare(["chill_touch", "guiding_bolt"])).status, 409);
    const cantrips = ["chill_touch", "true_strike", "fire_bolt"];
    assert.equal((await prepare(cantrips)).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "ogre_zombie", count: 1 }],
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.85);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "spell", spell: "chill_touch", targetId: combat.combatants[1].id, turnId: combatTurn(combat).id },
    })).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const state = (imported.body as SessionResponse).state;
    assert.deepEqual(state.characters[0].cantrips, cantrips);
    assert.equal(state.characters[0].slotsUsed[0] ?? 0, 0);
    const restored = state.combat!;
    const [caster, zombie] = restored.combatants;
    assert.equal(healingBlocked(zombie), true);
    assert.ok(zombie.timedEffects?.every(({ sourceId }) => sourceId === caster.id));
    assert.equal(combatAttackMode(zombie, caster, false, false, null, restored), "disadvantage");
    const nextCasterTurn = advanceTurn(advanceTurn(restored).state).state;
    const affected = nextCasterTurn.combatants[1];
    assert.equal(healingBlocked(affected), false);
    assert.equal(combatAttackMode(affected, caster, false, false, null, nextCasterTurn), "disadvantage");
    assert.equal(advanceTurn(nextCasterTurn).state.combatants[1].timedEffects, undefined);
  });

  it("restores the second shot of a scout's ranged multiattack while Shield is pending", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A watchtower", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const character = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    })).body as Character;
    const initiative = [0, 0.99];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "scout", count: 1 }], layout: encounterLayout("open-approach"),
      rng: () => initiative.shift() ?? 0,
    });
    const first = resolveMonsterTurn(combat, () => 0)!;
    const pending = resolveMonsterTurn(first.state, () => 0.9, () => "shield")!;
    assert.ok(pending.state.pendingShield);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, pending.state);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    assert.equal(restored.turn?.monsterRangedVolley, true);
    assert.equal(restored.pendingShield?.targetId, restored.combatants[1].id);
    const finished = resolveShieldReaction(restored, false, () => 0)!;
    assert.match(finished.log ?? "", /Longbow \(2\/2\)/);
    assert.equal(finished.state.turnIndex, 1);
  });

  it("restores Sunburst blindness and clears it on a successful repeat save", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A lightless cavern", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const xpRoute = `/api/table/characters/${(created.body as Character).id}/xp`;
    assert.equal((await api("POST", xpRoute, {
      token: host.token, body: { amount: 100000 },
    })).status, 200);
    const awarded = await api("POST", xpRoute, { token: host.token, body: { amount: 65000 } });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["sunburst"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "ogre_zombie", count: 1 }], layout: encounterLayout("unlit-cavern"),
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const random = t.mock.method(Math, "random", () => 0);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "area-spell", spell: "sunburst", slotLevel: 8, zoneId: "enemy", turnId: combatTurn(combat).id },
    })).status, 200);
    assert.equal(random.mock.callCount(), 14, "Only the ogre zombie is in range, and it rolls two dice for its save");
    const active = await table(token);
    assert.equal(active.characters[0].slotsUsed[7], 1);
    assert.equal(active.combat?.combatants[0].hp, character.hp);
    assert.equal((await table(host.token)).combat?.combatants[1].hp, combat.combatants[1].hp - 12);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const [caster, zombie] = restored.combatants;
    assert.notEqual(caster.id, character.id);
    assert.equal(zombie.spellConditions?.[0].sourceId, caster.id);
    assert.equal(zombie.spellConditions?.[0].condition, "blinded");
    const zombieTurn = advanceTurn(restored).state;
    const recovered = advanceTurn(zombieTurn, () => 0.99);
    assert.equal(recovered.conditionSaves?.[0].save.success, true);
    assert.equal(recovered.state.combatants[1].spellConditions, undefined);
  });

  it("restores Ice Storm terrain and clears it at the end of the caster's next turn", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A mountain pass", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const awarded = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 23000 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["ice_storm"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("open-approach"),
      rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (extra: object = {}) => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "area-spell", spell: "ice_storm", slotLevel: 4, zoneId: "enemy", turnId: combatTurn(combat).id, ...extra },
    });
    assert.equal((await cast({ upcastDamageType: "cold" })).status, 409);
    assert.equal((await cast()).status, 200);
    assert.equal((await table(token)).characters[0].slotsUsed[3], 1);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const caster = restored.combatants.find(({ kind }) => kind === "pc")!;
    assert.notEqual(caster.id, character.id);
    assert.deepEqual(restored.difficultAreas, [{ sourceId: caster.id, zoneIds: ["middle", "enemy"], expiresRound: 2 }]);
    const movementCost = (state: typeof restored) => encounterDestinations(state, caster).find(({ zoneId }) => zoneId === "middle")?.moveCost;
    assert.equal(movementCost(restored), 40);
    const nextCasterTurn = advanceTurn(advanceTurn(restored).state).state;
    assert.equal(nextCasterTurn.round, 2);
    assert.equal(movementCost(nextCasterTurn), 40);
    assert.equal(movementCost(advanceTurn(nextCasterTurn).state), 20);
  });

  it("heals only the selected creatures in Mass Cure Wounds' area", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A field hospital", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const create = async (name: string, className: "cleric" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const result = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(result.status, 200);
      return { token, character: result.body as Character };
    };
    const priest = await create("Ada", "cleric");
    const patient = await create("Bri", "fighter");
    const awarded = await api("POST", `/api/table/characters/${priest.character.id}/xp`, {
      token: host.token, body: { amount: 48000 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: priest.token, body: { spells: ["mass_cure_wounds"] },
    })).status, 200);
    const initiative = [0.99, 0, 0];
    const combat = startCombat({
      characters: [character, { ...patient.character, hp: 1 }], monsters: [{ kind: "ape", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0,
    });
    combat.combatants = combat.combatants.map((actor) => actor.id === patient.character.id ? { ...actor, zoneId: "middle" }
      : actor.kind === "monster" ? { ...actor, hp: 1 } : actor);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (targetIds: string[]) => api("POST", "/api/table/combat/actions", {
      token: priest.token, body: {
        kind: "multi-spell", spell: "mass_cure_wounds", zoneId: "enemy", slotLevel: 5, turnId: combatTurn(combat).id, targetIds,
      },
    });
    assert.equal((await cast([character.id])).status, 409);
    assert.equal((await cast([patient.character.id, patient.character.id])).status, 409);
    assert.equal((await cast([patient.character.id])).status, 200);
    const resolved = await table(priest.token);
    assert.equal(resolved.characters.find(({ id }) => id === character.id)?.slotsUsed[4], 1);
    assert.ok(resolved.characters.find(({ id }) => id === patient.character.id)!.hp > 1);
    assert.equal(resolved.combat?.combatants.find(({ kind }) => kind === "monster")?.hp, 1);
  });

  it("restores upcast Hold Person and ends each target's paralysis on its own save", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A guarded gate", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const awarded = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6500 },
    });
    assert.equal(awarded.status, 200);
    const { character } = awarded.body as { character: Character };
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token, body: { spells: ["hold_person"] },
    })).status, 200);
    const initiative = [0.99, 0.4, 0];
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "guard", count: 2 }], layout: encounterLayout("open-approach"),
      rng: () => initiative.shift() ?? 0,
    });
    const guards = combat.combatants.filter((actor) => actor.kind === "monster");
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId: combatTurn(combat).id, ...body },
    });
    const rolls = [0, 0, 0, 0.99];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "A paralyzed guard should save once instead of attacking");
      return rolls.shift()!;
    });
    assert.equal((await action({
      kind: "multi-spell", spell: "hold_person", slotLevel: 3, targetIds: guards.map(({ id }) => id),
    })).status, 200);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const caster = restored.combatants.find(({ kind }) => kind === "pc")!;
    const concentration = caster.concentration!;
    for (const guard of restored.combatants.filter(({ kind }) => kind === "monster")) {
      assert.equal(guard.spellConditions?.[0].sourceId, caster.id);
      assert.equal(guard.spellConditions?.[0].concentrationId, concentration.id);
    }
    assert.equal((await action({ kind: "end-turn" })).status, 200);
    const next = await table(token);
    assert.deepEqual(rolls, []);
    assert.equal(next.combat?.combatants.find(({ id }) => id === guards[0].id)?.spellConditions?.[0].condition, "paralyzed");
    assert.equal(next.combat?.combatants.find(({ id }) => id === guards[1].id)?.spellConditions, undefined);
    assert.equal(next.messages.filter(({ toolEvents }) => toolEvents.some(({ name }) => name === "condition_save")).length, 2);
    const liveCaster = next.combat!.combatants.find(({ id }) => id === character.id)!;
    assert.notEqual(concentration.id, liveCaster.concentration?.id);
    assert.equal((await api("POST", "/api/table/combat/concentration/end", {
      token, body: { characterId: character.id, id: liveCaster.concentration?.id },
    })).status, 200);
    assert.ok((await table(token)).combat!.combatants.every(({ spellConditions }) => !spellConditions?.length));
  });

  it("saves Shield of Faith and lets its owner end it outside their turn", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A mountain shrine", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "cleric" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token, hero: created.body as Character };
    };
    const priest = await join("Ada", "cleric");
    const defender = await join("Bri", "fighter");
    assert.equal((await api("POST", `/api/table/characters/${priest.hero.id}/prepared-spells`, {
      token: priest.token, body: { spells: ["shield_of_faith"] },
    })).status, 200);

    const rolls = [0.99, 0.5, 0];
    const combat = startCombat({
      characters: [priest.hero, defender.hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => rolls.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (body: object) => api("POST", "/api/table/combat/actions", {
      token: priest.token, body: { ...body, turnId: combatTurn(combat).id },
    });
    const cast = { kind: "spell", spell: "shield_of_faith", targetId: defender.hero.id, slotLevel: 1 };
    assert.equal((await act(cast)).status, 200);
    assert.equal((await act(cast)).status, 409);
    const live = await table(priest.token);
    assert.deepEqual(live.characters.find(({ id }) => id === priest.hero.id)?.slotsUsed, [1]);
    assert.equal(live.combat?.turn?.bonusSpell, true);
    const warded = live.combat!.combatants.find(({ id }) => id === defender.hero.id)!;
    const concentration = live.combat!.combatants.find(({ id }) => id === priest.hero.id)!.concentration!;
    assert.equal(combatArmorClass(live.combat!, warded), defender.hero.ac + 2);
    assert.equal(live.characters.find(({ id }) => id === defender.hero.id)?.ac, defender.hero.ac);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat!;
    const copiedWard = restored.combatants.find(({ name }) => name === defender.hero.name)!;
    const copiedCaster = restored.combatants.find(({ name }) => name === priest.hero.name)!;
    assert.equal(copiedCaster.concentration?.targetId, copiedWard.id);
    assert.notEqual(copiedCaster.concentration?.id, concentration.id);
    assert.equal(combatArmorClass(restored, copiedWard), defender.hero.ac + 2);

    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await table(priest.token)).turn.activeCombatantId, defender.hero.id);
    const dismiss = (token: string, id = concentration.id) => api("POST", "/api/table/combat/concentration/end", {
      token, body: { characterId: priest.hero.id, id },
    });
    assert.equal((await dismiss(defender.token)).status, 403);
    assert.equal((await dismiss(priest.token, "stale")).status, 409);
    assert.equal((await dismiss(priest.token)).status, 200);
    assert.equal((await dismiss(priest.token)).status, 409);
    const ended = await table(priest.token);
    assert.equal(combatArmorClass(ended.combat!, warded), defender.hero.ac);
  });

  it("lets a fighter use Second Wind and Dodge on the same turn without spending either twice", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A roadside camp", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const wounded = { ...hero, hp: 2 };
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(wounded);
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [wounded], monsters: [{ kind: "goblin", count: 1 }], rng: () => rolls.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const act = (kind: "second-wind" | "dodge") => api("POST", "/api/table/combat/actions", {
      token: player.token, body: { kind, turnId: combatTurn(combat).id },
    });
    assert.equal((await act("second-wind")).status, 200);
    assert.equal((await act("second-wind")).status, 409);
    assert.equal((await act("dodge")).status, 200);
    assert.equal((await act("dodge")).status, 409);
    const live = await table(player.token);
    assert.equal(live.characters[0].hp, 4);
    assert.equal(live.characters[0].supplies?.secondWindSpent, true);
    assert.equal(live.combat?.turn?.bonusActionUsed, true);
    assert.equal(live.combat?.turn?.action, "other");
    assert.deepEqual(live.combat?.combatants.find(({ id }) => id === hero.id)?.conditions, ["dodging"]);
  });

  it("holds an inspired attack before damage, restores the roll from backup, and applies Sneak Attack", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A dungeon gate", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "bard" | "rogue") => {
      const player = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token: player.token, hero: created.body as Character };
    };
    const bard = await join("Bri", "bard");
    const rogue = await join("Rio", "rogue");
    const leveled = await api("POST", `/api/table/characters/${rogue.hero.id}/xp`, {
      token: host.token, body: { amount: 300 },
    });
    assert.equal(leveled.status, 200);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({
      characters: [bard.hero, (leveled.body as { character: Character }).character],
      monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: () => initiative.shift() ?? 0,
    });
    for (const hero of combat.combatants.filter(({ kind }) => kind === "pc")) hero.zoneId = "middle";
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, body: unknown) => api("POST", "/api/table/combat/actions", { token, body });
    const bardTurn = combatTurn(combat).id;
    assert.equal((await act(bard.token, { kind: "inspire", turnId: bardTurn, targetId: bard.hero.id })).status, 409);
    assert.equal((await act(bard.token, { kind: "inspire", turnId: bardTurn, targetId: rogue.hero.id })).status, 200);
    assert.equal((await act(bard.token, { kind: "end-turn", turnId: bardTurn })).status, 200);
    const rogueCombat = (await table(rogue.token)).combat!;
    const turnId = combatTurn(rogueCombat).id;
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    assert.equal((await act(rogue.token, { kind: "dash", turnId, bonus: true })).status, 200);

    const rolls = [0.2, 0.99, 0, 0];
    const random = t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await act(rogue.token, { kind: "attack", turnId, targetId: ogre.id })).status, 200);
    const held = await table(rogue.token);
    const pending = held.combat?.turn?.pendingAttack;
    assert.ok(pending);
    assert.equal(random.mock.callCount(), 1);
    assert.equal((await table(host.token)).combat?.combatants.find(({ id }) => id === ogre.id)?.hp, ogre.hp);
    assert.equal((await act(rogue.token, { kind: "end-turn", turnId })).status, 409);
    const finish = { kind: "finish-inspired-attack", turnId, id: pending.id, spend: true };
    assert.equal((await act(host.token, finish)).status, 403);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201);
    const copied = (restored.body as SessionResponse).state.combat!;
    assert.deepEqual(copied.turn?.pendingAttack?.attack, pending.attack);
    assert.equal(copied.turn?.pendingAttack?.targetId, copied.combatants.find(({ kind }) => kind === "monster")?.id);
    assert.notEqual(copied.turn?.pendingAttack?.id, pending.id);

    assert.equal((await act(rogue.token, finish)).status, 200);
    assert.equal((await act(rogue.token, finish)).status, 409);
    assert.equal(random.mock.callCount(), 2);
    assert.equal((await rollPendingDamage(rogue.token)).status, 200);
    const resolved = await table(host.token);
    assert.equal(random.mock.callCount(), 4);
    assert.equal(resolved.combat?.turn?.pendingAttack, undefined);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === rogue.hero.id)?.inspiration, undefined);
    assert.equal(resolved.combat?.combatants.find(({ id }) => id === ogre.id)?.hp, ogre.hp - 4);
    assert.equal(resolved.characters.find(({ id }) => id === bard.hero.id)?.supplies?.inspirationSpent, 1);
    assert.ok(resolved.messages.some(({ content }) => content.includes("1 Sneak Attack")));
  });

  it("applies Reckless Attack, Rage damage, and Extra Attack through the normal attack actions", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined watchtower", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "barbarian", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    assert.equal(leveled.status, 200);
    const hero = (leveled.body as { character: Character }).character;
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.7);
    const turnId = combatTurn(combat).id;
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: player.token, body: { ...body, turnId } });
    assert.equal((await act({ kind: "rage" })).status, 200);
    assert.equal((await act({ kind: "rage" })).status, 409);
    assert.equal((await act({ kind: "attack", targetId: ogre.id, reckless: true })).status, 200);
    assert.equal((await rollPendingDamage(player.token)).status, 200);
    assert.equal((await act({ kind: "attack", targetId: ogre.id, reckless: true })).status, 409);
    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 200);
    assert.equal((await rollPendingDamage(player.token)).status, 200);
    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 409);
    const after = await table(host.token);
    assert.equal(after.combat?.combatants.find(({ id }) => id === ogre.id)?.hp, ogre.hp - 26);
    assert.equal(after.combat?.turn?.weaponAttacks, 2);
    assert.equal(after.combat?.combatants.find(({ id }) => id === hero.id)?.reckless, true);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const next = await table(player.token);
    const actor = next.combat?.combatants.find(({ id }) => id === hero.id);
    assert.ok(actor?.rage);
    assert.equal(actor?.reckless, undefined);
    assert.equal(actor?.hp, hero.hp - 8);
    assert.equal(next.characters[0].supplies?.rageSpent, 1);
  });

  it("uses separate Attack actions for Action Surge and recovers it at full HP on a short rest", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A training yard", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const initial = (await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const promoted = await api("POST", `/api/table/characters/${initial.id}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    assert.equal(promoted.status, 200);
    const hero = (promoted.body as { character: Character }).character;
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const target = combat.combatants.find(({ kind }) => kind === "monster")!;
    const turnId = combatTurn(combat).id;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    t.mock.method(Math, "random", () => 0.6);
    const attack = { kind: "attack", targetId: target.id };
    assert.equal((await act(attack)).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act(attack)).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act(attack)).status, 409);
    assert.equal((await act({ kind: "action-surge" })).status, 200);
    assert.equal((await act({ kind: "action-surge" })).status, 409);
    assert.equal((await act(attack)).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act(attack)).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act(attack)).status, 409);
    const after = await table(token);
    assert.equal(after.combat?.turn?.weaponAttacks, 2);
    assert.equal(after.combat?.turn?.surgeWeaponAttacks, 2);
    assert.equal(after.combat?.turn?.bonusActionUsed, undefined);
    assert.equal(after.characters[0].supplies?.actionSurgeSpent, 1);
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const rested = await api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "short-rest", hitDice: 0, revision: after.characters[0].supplies?.revision },
    });
    assert.equal(rested.status, 200);
    assert.equal((rested.body as Character).supplies?.actionSurgeSpent, 0);
  });

  it("lets a rogue hide in fog with Cunning Action, survives a Search, and reveals the rogue when they attack", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A foggy ruin", tone: "tense" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Rio" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Rio", className: "rogue", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const promoted = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 300 },
    });
    assert.equal(promoted.status, 200);
    const hero = (promoted.body as { character: Character }).character;
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const turnId = combatTurn(combat).id;
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body });
    const hide = { kind: "hide", bonus: true, turnId };
    assert.equal((await act(hide)).status, 409);
    assert.equal((await act({ kind: "move", zoneId: "middle", expectedMovementSpent: 0, turnId })).status, 200);
    const rolls = [0.85, 0, 0.2, 0.8, 0, 0];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await act(hide)).status, 200);
    assert.equal((await act(hide)).status, 409);
    const hidden = await table(token);
    assert.deepEqual(hidden.combat?.combatants.find(({ id }) => id === hero.id)?.hiding?.from, [ogre.id]);
    assert.equal(hidden.combat?.turn?.action, null);
    assert.equal(hidden.combat?.turn?.bonusActionUsed, true);

    const exported = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state.combat!;
    assert.deepEqual(copy.combatants.find(({ kind }) => kind === "pc")?.hiding?.from,
      [copy.combatants.find(({ kind }) => kind === "monster")?.id]);

    assert.equal((await act({ kind: "end-turn", turnId })).status, 200);
    const afterSearch = await table(token);
    assert.equal(afterSearch.characters[0].hp, hero.hp);
    assert.ok(afterSearch.messages.some(({ content }) => content.includes("Searches") && content.includes("finds no one")));
    assert.deepEqual(afterSearch.combat?.combatants.find(({ id }) => id === hero.id)?.hiding?.from, [ogre.id]);
    const nextTurn = combatTurn(afterSearch.combat!).id;
    assert.equal((await act({ kind: "attack", targetId: ogre.id, turnId: nextTurn })).status, 200);
    assert.equal((await rollPendingDamage(token)).status, 200);
    const attacked = await table(host.token);
    assert.equal(attacked.combat?.combatants.find(({ id }) => id === hero.id)?.hiding, undefined);
    assert.equal(attacked.combat?.combatants.find(({ id }) => id === ogre.id)?.hp, ogre.hp - 4);
    assert.ok(attacked.messages.some(({ content }) => content.includes("Sneak Attack")));
  });

  it("charges Lay on Hands per selected affliction at full HP and preserves cures on restore", async () => {
    const { host, join, restore } = await reactionTable();
    const paladin = await join("Bri", "paladin", [], 900);
    const ally = await join("Ada", "fighter", []);
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [paladin.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    const target = combat.combatants.find(entry => entry.id === ally.hero.id)!;
    target.conditions.push("diseased", "poisoned", "prone");
    target.zoneId = "enemy";
    saveCombat(host.state.campaign.id, combat);
    const cure = (...cures: string[]) => api("POST", "/api/table/combat/actions", { token: paladin.token,
      body: { kind: "lay-on-hands-cure", turnId: combatTurn(combat).id, targetId: target.id, cures } });
    assert.equal((await cure("diseased")).status, 409);
    target.zoneId = "middle";
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await cure("poisoned", "poisoned")).status, 409);
    assert.equal((await cure("poisoned", "diseased")).status, 200);
    assert.equal((await cure("poisoned", "diseased")).status, 409);
    const copy = await restore();
    assert.equal(copy.state.characters.find(hero => hero.name === "Bri")?.supplies?.layOnHandsSpent, 10);
    assert.equal(copy.state.combat?.combatants.find(actor => actor.name === "Bri")?.divineHealth, true);
    assert.deepEqual(copy.state.combat?.combatants.find(actor => actor.name === "Ada")?.conditions, ["prone"]);
  });

  it("spends the same Lay on Hands pool in combat and free play", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A roadside shrine", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "paladin" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      return { token, hero: created.body as Character };
    };
    const paladin = await join("Bri", "paladin");
    const ally = await join("Ada", "fighter");
    const downed: Character = { ...ally.hero, hp: 0, life: { status: "dying", failures: 0, successes: 0 } };
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({
      characters: [paladin.hero, downed], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(downed);
    const recipient = combat.combatants.find(({ id }) => id === ally.hero.id)!;
    recipient.zoneId = "enemy";
    saveCombat(host.state.campaign.id, combat);
    const heal = (points: number) => api("POST", "/api/table/combat/actions", {
      token: paladin.token, body: { kind: "lay-on-hands", turnId: combatTurn(combat).id, targetId: ally.hero.id, points },
    });
    assert.equal((await heal(3)).status, 409);
    recipient.zoneId = "middle";
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await heal(6)).status, 409);
    assert.equal((await heal(3)).status, 200);
    assert.equal((await heal(1)).status, 409);
    const after = await table(paladin.token);
    const rescued = after.combat?.combatants.find(({ id }) => id === ally.hero.id);
    assert.equal(rescued?.hp, 3);
    assert.equal(rescued?.life, undefined);
    assert.ok(!rescued?.conditions.includes("unconscious"));
    const caster = after.characters.find(({ id }) => id === paladin.hero.id)!;
    assert.equal(caster.supplies?.layOnHandsSpent, 3);
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);

    const healOutside = (revision: number, points: number) => api("POST", `/api/table/characters/${paladin.hero.id}/supplies`, {
      token: paladin.token,
      body: { kind: "lay-on-hands", revision, points, targetId: ally.hero.id },
    });
    assert.equal((await healOutside(0, 2)).status, 409);
    assert.equal((await healOutside(1, 3)).status, 409);
    assert.equal((await healOutside(1, 2)).status, 200);
    const final = await table(paladin.token);
    assert.equal(final.characters.find(({ id }) => id === paladin.hero.id)?.supplies?.layOnHandsSpent, 5);
    assert.equal(final.characters.find(({ id }) => id === ally.hero.id)?.hp, 5);
  });

  it("spends a paladin slot after a melee hit and doubles the undead bonus on a critical hit", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A haunted crypt", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Bri" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Bri", className: "paladin", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    assert.equal(leveled.status, 200);
    const hero = (leveled.body as { character: Character }).character;
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "zombie", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const zombie = combat.combatants.find(({ kind }) => kind === "monster")!;
    const act = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { ...body, turnId: combatTurn(combat).id },
    });
    const rolls = [0, 0.99];
    const rng = t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const attack = { kind: "attack", targetId: zombie.id };
    assert.equal((await act(attack)).status, 200);
    assert.equal((await table(token)).combat?.turn?.pendingAttack, undefined);
    assert.equal((await act(attack)).status, 200);
    const waiting = await table(token);
    const pending = waiting.combat?.turn?.pendingAttack;
    assert.equal(pending?.damage?.critical, true);
    assert.deepEqual(waiting.characters[0].slotsUsed, []);
    const damage = { kind: "roll-attack-damage", id: pending.id };
    assert.equal((await act({ ...damage, smiteSlot: 3 })).status, 409);
    assert.equal(rng.mock.callCount(), 2);
    assert.equal((await act({ ...damage, smiteSlot: 2 })).status, 200);
    assert.equal((await act({ ...damage, smiteSlot: 2 })).status, 409);
    const after = await table(host.token);
    assert.equal(after.combat?.turn?.weaponAttacks, 2);
    assert.deepEqual(after.characters[0].slotsUsed, [0, 1]);
    const result = after.messages.at(-1)?.toolEvents?.[0]?.result as { divineSmite: { total: number } };
    assert.equal(result.divineSmite.total, 8);
    assert.equal(rng.mock.callCount(), 12);
    assert.match(after.messages.at(-1)?.content ?? "", /8 radiant from Divine Smite/);
  });

  it("resolves a monk's bonus strikes and ki moves without spending the action or ki twice", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined dojo", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Jin" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Jin", className: "monk", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 900 },
    });
    assert.equal(leveled.status, 200);
    const hero = (leveled.body as { character: Character }).character;
    const initiative = [0.99, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0,
    });
    const enemy = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, {
      ...combat, combatants: combat.combatants.map((actor) => actor.id === hero.id ? { ...actor, zoneId: enemy.zoneId } : actor),
    });

    let roll = 0.75;
    t.mock.method(Math, "random", () => roll);
    const act = async (body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    const attack = (monkStrike?: string) => act({ kind: "attack", targetId: enemy.id, monkStrike });
    const hit = async (monkStrike?: string) => {
      assert.equal((await attack(monkStrike)).status, 200);
      assert.equal((await rollPendingDamage(token)).status, 200);
    };
    const nextTurn = async () => {
      roll = 0;
      assert.equal((await act({ kind: "end-turn" })).status, 200);
      roll = 0.75;
    };
    assert.equal((await attack("martial-arts")).status, 409);
    assert.equal((await attack("flurry-of-blows")).status, 409);
    await hit();
    assert.equal((await attack("martial-arts")).status, 200);
    const martialArts = (await table(token)).combat?.turn?.pendingAttack;
    assert.match(martialArts?.damage?.expression ?? "", /^1d4/);
    assert.equal(martialArts?.attack.modifier, characterWeapon(hero).attackBonus);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act({ kind: "patient-defense" })).status, 409);
    assert.equal((await table(token)).characters[0].supplies?.kiSpent, undefined);

    await nextTurn();
    await hit("unarmed");
    await hit("flurry-of-blows");
    assert.equal((await attack("flurry-of-blows")).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    assert.equal(restored.combat?.turn?.flurryStrikes, 1);
    assert.equal(restored.characters[0].supplies?.kiSpent, 1);
    await hit("flurry-follow-up");
    assert.equal((await attack("flurry-follow-up")).status, 409);
    const afterFlurry = await table(token);
    assert.equal(afterFlurry.combat?.turn?.weaponAttacks, 1);
    assert.equal(afterFlurry.characters[0].supplies?.kiSpent, 1);

    await nextTurn();
    assert.equal((await act({ kind: "patient-defense" })).status, 200);
    const defended = await table(token);
    assert.equal(defended.combat?.turn?.action, null);
    assert.ok(defended.combat?.combatants.find(({ id }) => id === hero.id)?.conditions.includes("dodging"));
    await nextTurn();
    assert.equal((await act({ kind: "step-of-the-wind", movement: "dash" })).status, 200);
    const dashed = await table(token);
    assert.equal(dashed.combat?.turn?.dashed, true);
    assert.equal(dashed.combat?.turn?.action, null);
    assert.equal(dashed.characters[0].supplies?.kiSpent, 3);
    await nextTurn();
    assert.equal((await act({ kind: "step-of-the-wind", movement: "disengage" })).status, 409);
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const rested = await api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "short-rest", hitDice: 0, revision: dashed.characters[0].supplies?.revision },
    });
    assert.equal(rested.status, 200);
    assert.equal((rested.body as Character).supplies?.kiSpent, 0);
  });

  it("destroys weak undead, restores a stronger undead's interrupted flight, and recovers Channel Divinity", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A burial crypt", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Iona" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Iona", className: "cleric", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    assert.equal(leveled.status, 200);
    const hero = (leveled.body as { character: Character }).character;
    const initiative = [0.99, 0, 0];
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "zombie", count: 1 }, { kind: "wight", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0,
    });
    const zombie = combat.combatants.find(({ monsterKind }) => monsterKind === "zombie")!;
    const wight = combat.combatants.find(({ monsterKind }) => monsterKind === "wight")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, {
      ...combat, combatants: combat.combatants.map((actor) => actor.id === wight.id ? { ...actor, zoneId: "middle" } : actor),
    });
    t.mock.method(Math, "random", () => 0);
    const act = async (body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    assert.equal((await act({ kind: "turn-undead" })).status, 200);
    assert.equal((await act({ kind: "turn-undead" })).status, 409);
    const turning = await table(host.token);
    assert.equal(turning.characters[0].supplies?.channelDivinitySpent, 1);
    assert.deepEqual(turning.characters[0].slotsUsed, []);
    assert.equal(turning.combat?.combatants.find(({ id }) => id === zombie.id)?.hp, 0);
    assert.equal(turning.combat?.combatants.find(({ id }) => id === wight.id)?.turnedUndead?.sourceId, hero.id);

    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const escaping = await table(host.token);
    const prompt = escaping.combat?.pendingReaction;
    assert.equal(prompt?.kind, "opportunity");
    assert.equal(prompt.attackerId, wight.id);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copy = imported.body as SessionResponse;
    const copiedPrompt = copy.state.combat?.pendingReaction;
    const copiedWight = copy.state.combat?.combatants.find(({ monsterKind }) => monsterKind === "wight");
    assert.equal(copiedPrompt?.kind, "opportunity");
    assert.equal(copiedPrompt.attackerId, copiedWight?.id);
    assert.equal(copiedWight?.turnedUndead?.sourceId, copy.state.characters[0].id);
    for (const [hostToken, id] of [[host.token, prompt.id], [copy.token, copiedPrompt.id]]) {
      assert.equal((await api("POST", "/api/table/combat/reactions", { token: hostToken, body: { id, response: "pass" } })).status, 200);
      const released = await table(hostToken);
      const fled = released.combat?.combatants.find(({ monsterKind }) => monsterKind === "wight");
      assert.equal(fled?.zoneId, "enemy");
      assert.ok(fled.turnedUndead);
      assert.ok(released.messages.some(({ content }) => content.includes("flees 5 ft")));
    }
    assert.equal((await act({ kind: "spell", spell: "sacred_flame", targetId: wight.id })).status, 200);
    assert.equal((await table(host.token)).combat?.combatants.find(({ id }) => id === wight.id)?.turnedUndead, undefined);
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const rested = await api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "short-rest", hitDice: 0, revision: turning.characters[0].supplies?.revision },
    });
    assert.equal(rested.status, 200);
    assert.equal((rested.body as Character).supplies?.channelDivinitySpent, 0);
  });

  it("plays and saves Wild Shape without writing beast HP or AC onto the druid's sheet", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A forest glade", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Rowan" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Rowan", className: "druid", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 300 },
    });
    assert.equal(leveled.status, 200);
    const hero = { ...(leveled.body as { character: Character }).character, hp: 8 };
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(hero);
    saveCombat(host.state.campaign.id, combat);
    const act = async (body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    assert.equal((await act({ kind: "wild-shape", form: "giant_eagle" })).status, 409);
    assert.equal((await act({ kind: "wild-shape", form: "wolf" })).status, 200);
    assert.equal((await act({ kind: "wild-shape", form: "boar" })).status, 409);
    const shifted = await table(host.token);
    assert.equal(shifted.characters[0].hp, hero.hp);
    assert.equal(shifted.characters[0].ac, hero.ac);
    assert.equal(shifted.characters[0].supplies?.wildShapeSpent, 1);
    const wolf = shifted.combat?.combatants.find(({ id }) => id === hero.id);
    assert.equal(wolf?.wildShape?.form, "wolf");
    assert.equal(wolf.hp, 11);
    assert.equal(wolf.ac, 13);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state;
    assert.equal(copy.combat?.combatants.find(({ id }) => id === copy.characters[0].id)?.wildShape?.form, "wolf");

    let roll = 0;
    t.mock.method(Math, "random", () => roll);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await act({ kind: "spell", spell: "produce_flame", targetId: ogre.id })).status, 409);
    roll = 0.75;
    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 200);
    const pending = (await table(token)).combat?.turn?.pendingAttack;
    assert.equal(pending?.damage?.expression, "2d4+2");
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act({ kind: "revert-wild-shape" })).status, 200);
    const reverted = await table(host.token);
    const normal = reverted.combat?.combatants.find(({ id }) => id === hero.id);
    assert.equal(normal?.hp, hero.hp);
    assert.equal(normal.ac, hero.ac);
    assert.equal(normal.wildShape, undefined);
    assert.equal(reverted.combat?.turn?.bonusActionUsed, true);

    roll = 0;
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await act({ kind: "wild-shape", form: "boar" })).status, 200);
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const ended = await table(token);
    assert.equal(ended.characters[0].hp, hero.hp);
    assert.equal(ended.characters[0].supplies?.carriedWildShape?.form, "boar");
    const rested = await api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "short-rest", hitDice: 0, revision: ended.characters[0].supplies?.revision },
    });
    assert.equal(rested.status, 200);
    assert.equal((rested.body as Character).supplies?.wildShapeSpent, 0);
    assert.equal((rested.body as Character).supplies?.carriedWildShape, undefined);
  });

  it("carries damaged exploration Wild Shape through initiative, healing, a backup, and expiration", async () => {
    const { host, join, restore } = await reactionTable();
    const { token, hero } = await join("Rowan", "druid", ["healing_word"], 2700, ["produce_flame", "guidance", "shillelagh"]);
    const use = async (body: object) => {
      const [current] = (await table(token)).characters;
      return api("POST", `/api/table/characters/${hero.id}/supplies`, {
        token, body: { revision: current.supplies?.revision ?? 0, ...body },
      });
    };
    const expedition = { kind: "wild-shape", form: "wolf", seen: true };
    assert.equal((await use({ ...expedition, form: "giant_eagle" })).status, 409);
    const transformed = await use(expedition);
    assert.equal(transformed.status, 200, JSON.stringify(transformed.body));
    assert.equal((await use({ ...expedition, revision: hero.supplies?.revision ?? 0 })).status, 409);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const state = await table(host.token);
    const context = createToolContext(state.campaign, state.players, state.characters, state.me, hero.id);
    const tools = buildTools(context);
    const execution = { toolCallId: "wild-shape", messages: [], context: {} };
    const damage = (targetId: string, amount: number) =>
      tools.apply_damage.execute!({ targetId, amount, reason: "Falling rocks" }, execution);
    await damage(hero.id, 5);
    await tools.heal.execute!({ targetId: hero.id, amount: 2, reason: "Healing magic" }, execution);
    assert.equal(context.party[0].supplies?.carriedWildShape?.hp, 8);
    assert.equal(context.party[0].hp, hero.hp);
    const cast = tools.cast_spell.resolve({ spell: "produce_flame" });
    assert.equal(cast.ok, false);
    if (!cast.ok) assert.match(cast.error, /revert/i);
    const advance = async (minutes: number) => {
      const revision = (await table(host.token)).play.progress.revision;
      assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
        body: { kind: "advance-time", minutes, revision } })).status, 200);
    };
    await advance(15);
    const copy = await restore();
    assert.equal(copy.state.characters[0].supplies?.carriedWildShape?.hp, 8);
    assert.notEqual(copy.state.characters[0].id, hero.id);
    const monsters = [{ kind: "ogre" as const, count: 1 }];
    const started = await api("POST", "/api/table/combat/start", { token: copy.token, body: {
      monsters, surprise: { heroIds: [], monsterIndices: [0] },
    } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const combat = await settled(copy.token);
    const actor = combat.combat!.combatants.find(({ kind }) => kind === "pc")!;
    assert.equal(actor.hp, 8);
    assert.equal(actor.wildShape?.expiresRound, 1051);
    assert.equal(combat.characters[0].supplies?.carriedWildShape, undefined);
    assert.equal(combat.characters[0].supplies?.wildShapeSpent, 1);
    assert.equal((await api("POST", "/api/table/end-combat", { token: copy.token })).status, 200);
    const after = await settled(copy.token);
    assert.equal(after.characters[0].supplies?.carriedWildShape?.hp, 8);

    // The original campaign remains independent, including its time and uses.
    const origin = await table(host.token);
    const dm = createToolContext(origin.campaign, origin.players, origin.characters, origin.me, hero.id);
    const dmTools = buildTools(dm);
    await dmTools.start_combat.execute!({ reason: "An ogre charges.", monsters, fixedRoster: true }, execution);
    assert.equal(dm.combat?.combatants.find(({ id }) => id === hero.id)?.hp, 8);
    await dmTools.end_combat.execute!({ reason: "The ogre gives up the chase." }, execution);
    assert.equal(dm.party[0].supplies?.carriedWildShape?.rounds, 1050);
    await advance(105);
    assert.equal((await table(token)).characters[0].supplies?.carriedWildShape, undefined);
    assert.equal((await use({ ...expedition, form: "frog" })).status, 200);
    assert.equal((await use({ ...expedition, form: "sea_horse" })).status, 409);
    const frog = await table(host.token);
    const fresh = createToolContext(frog.campaign, frog.players, frog.characters, frog.me, hero.id);
    const frogTools = buildTools(fresh);
    const leap = frogTools.exploration_jump.resolve({ kind: "long", feet: 10, runUpFeet: 0, landing: "a lily pad", pathConfirmed: true });
    assert.equal(leap.ok, true);
    await frogTools.apply_damage.execute!({ targetId: hero.id, amount: 3, reason: "Falling rocks" }, execution);
    assert.equal(fresh.party[0].supplies?.carriedWildShape, undefined);
    assert.equal(fresh.party[0].hp, hero.hp - 2);
  });

  for (const scenario of [
    { form: "wolf", dealt: 6, prone: true },
    { form: "giant_wolf_spider", dealt: 7 },
    { form: "crocodile", dealt: 5, grapple: true },
    { form: "quipper", dealt: 1, advantage: true },
  ] as const) {
    it(`resolves the ${scenario.form} Wild Shape attack after restoring its rolled hit`, async (t) => {
      const { host, join, restore, reclaim } = await reactionTable();
      const { hero, token } = await join("Rowan", "druid", ["healing_word"], 2700);
      const rolls = [0.99, 0];
      const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => rolls.shift() ?? 0 });
      const enemy = combat.combatants.find(({ kind }) => kind === "monster")!;
      if ("advantage" in scenario) enemy.hp--;
      const { saveCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const act = (owner: string, battle: CombatState, body: object) => api("POST", "/api/table/combat/actions", {
        token: owner, body: { ...body, turnId: combatTurn(battle).id },
      });
      assert.equal((await act(token, combat, { kind: "wild-shape", form: scenario.form })).status, 200);
      // Keep the normal next-turn budget, without introducing unrelated ogre rolls.
      const shifted = (await table(host.token)).combat!;
      const next = { ...shifted, round: 2, turn: { id: "beast-attack", action: null, bonusSpell: false } } satisfies CombatState;
      saveCombat(host.state.campaign.id, next);
      t.mock.method(Math, "random", () => 0.75);
      const attack = await act(token, next, { kind: "attack", targetId: enemy.id });
      assert.equal(attack.status, 200, JSON.stringify(attack.body));
      const saved = (await table(token)).combat!.turn?.pendingAttack;
      assert.ok(saved?.damage);
      assert.equal(saved.attack.mode, "advantage" in scenario ? "advantage" : "normal");
      const copy = await restore();
      const owner = await reclaim(copy, "Rowan");
      // 0.25 gives a 2 on d4/d6, a 3 on d8/d10 and an ogre save of 6 + CON/STR.
      t.mock.method(Math, "random", () => 0.25);
      const damage = await rollPendingDamage(owner);
      assert.equal(damage.status, 200, JSON.stringify(damage.body));
      const resolved = (await table(copy.token)).combat!;
      const target = resolved.combatants.find(({ kind }) => kind === "monster")!;
      assert.equal(target.hp, enemy.hp - scenario.dealt);
      assert.equal(target.conditions.includes("prone"), "prone" in scenario);
      if ("grapple" in scenario) {
        const holder = resolved.combatants.find(({ kind }) => kind === "pc")!;
        assert.equal(target.grapple?.sourceId, holder.id);
        assert.equal(target.grapple?.restrains, true);
        const backup = await api("GET", "/api/table/export", { token: copy.token });
        const restoredHold = await api("POST", "/api/campaigns/import", { body: backup.body });
        assert.equal(restoredHold.status, 201, JSON.stringify(restoredHold.body));
        const held = (restoredHold.body as SessionResponse).state.combat!;
        assert.equal(held.combatants.find(({ kind }) => kind === "monster")?.grapple?.sourceId,
          held.combatants.find(({ kind }) => kind === "pc")?.id);
        assert.equal((await act(owner, resolved, { kind: "revert-wild-shape" })).status, 200);
        assert.equal((await table(owner)).combat!.combatants.find(({ kind }) => kind === "monster")?.grapple, undefined);
      }
    });
  }

  it("restores a Wild Shape boar's Charge and keeps Relentless spent until a rest", async (t) => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Rowan", "druid", ["healing_word"], 900);
    const changed = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token, body: {
      kind: "wild-shape", form: "boar", seen: true, revision: characterSupplies(hero).revision,
    } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const initiative = [0.99, 0];
    const initial = startCombat({ characters: [changed.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat, updateCharacter } = await import("../src/db");
    const shifted = changed.body as Character;
    updateCharacter({ ...shifted, supplies: { ...characterSupplies(shifted), carriedWildShape: undefined } });
    saveCombat(host.state.campaign.id, initial);
    const act = async (owner: string, body: object) => api("POST", "/api/table/combat/actions", {
      token: owner, body: { ...body, turnId: combatTurn((await table(owner)).combat!).id },
    });
    assert.equal((await act(token, { kind: "move", zoneId: "middle", expectedMovementSpent: 0 })).status, 200);
    assert.equal((await act(token, { kind: "move", zoneId: "enemy", expectedMovementSpent: 20 })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Rowan");
    assert.equal(copy.state.combat?.turn?.chargeFrom, "party");
    const ogre = copy.state.combat!.combatants.find(({ kind }) => kind === "monster")!;
    let random = 0.75;
    t.mock.method(Math, "random", () => random);
    assert.equal((await act(owner, { kind: "attack", targetId: ogre.id })).status, 200);
    random = 0.1;
    assert.equal((await rollPendingDamage(owner)).status, 200);
    const aftermath = await table(copy.token);
    const target = aftermath.combat!.combatants.find(({ id }) => id === ogre.id)!;
    assert.equal(target.hp, ogre.hp - 3);
    assert.ok(target.conditions.includes("prone"));
    assert.equal(aftermath.combat?.turn?.chargeFrom, undefined);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const [druid] = aftermath.characters;
    const context = createToolContext(aftermath.campaign, aftermath.players, aftermath.characters, aftermath.me, druid.id);
    const tools = buildTools(context);
    const execution = { toolCallId: "relentless", messages: [], context: {} };
    const damage = (amount: number) => tools.apply_damage.execute!({ targetId: druid.id, amount, reason: "Falling rocks" }, execution);
    await damage(6);
    await damage(6);
    assert.equal(context.combat?.combatants.find(({ id }) => id === druid.id)?.hp, 1);
    assert.equal(context.party[0].supplies?.wildShapeRelentlessSpent, true);
    await tools.end_combat.execute!({ reason: "The ogre retreats." }, execution);
    const carried = (await table(copy.token)).characters[0];
    assert.equal(carried.supplies?.carriedWildShape?.hp, 1);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.equal((imported.body as SessionResponse).state.characters[0].supplies?.wildShapeRelentlessSpent, true);
    await damage(2);
    assert.equal(context.party[0].hp, druid.hp - 1);
    const rested = await api("POST", `/api/table/characters/${druid.id}/supplies`, { token: owner, body: {
      kind: "short-rest", hitDice: 0, revision: characterSupplies(context.party[0]).revision,
    } });
    assert.equal(rested.status, 200, JSON.stringify(rested.body));
    assert.equal((rested.body as Character).supplies?.wildShapeRelentlessSpent, undefined);
  });

  it("persists Expertise picks and applies Reliable Talent to a proficient combat check", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A smuggler's hideout", tone: "tense" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string) => (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name },
    })).body as SessionResponse;
    const { token } = await join("Robin");
    const other = await join("Ash");
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Robin", className: "rogue", ancestry: "Human", lineage: { key: "human" },
        classSkills: ["perception", "stealth", "acrobatics", "athletics"] },
    });
    assert.equal(created.status, 200);
    const initial = created.body as Character;
    const url = `/api/table/characters/${initial.id}/expertise`;
    const choose = (token: string, skills: string[]) => api("POST", url, { token, body: { skills } });
    assert.equal((await choose(other.token, ["perception"])).status, 403);
    assert.equal((await choose(token, ["arcana"])).status, 409);
    assert.equal((await choose(token, ["stealth", "stealth"])).status, 409);
    assert.equal((await choose(token, ["perception", "stealth"])).status, 200);
    assert.equal((await choose(token, ["athletics"])).status, 409);

    const leveled = await api("POST", `/api/table/characters/${initial.id}/xp`, {
      token: host.token, body: { amount: 85_000 },
    });
    assert.equal(leveled.status, 200);
    const highLevel = (leveled.body as { character: Character }).character;
    assert.equal(highLevel.level, 11);
    assert.deepEqual(highLevel.expertise, ["perception", "stealth"]);
    assert.equal((await choose(host.token, ["acrobatics"])).status, 200);
    assert.equal((await api("POST", url, { token, body: { skills: [], thievesTools: true } })).status, 200);
    assert.equal((await choose(token, ["athletics"])).status, 409);
    const hero = (await table(token)).characters[0];
    assert.deepEqual(hero.expertise, ["perception", "stealth", "acrobatics"]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    assert.deepEqual((imported.body as SessionResponse).state.characters[0].expertise, hero.expertise);
    assert.equal((imported.body as SessionResponse).state.characters[0].supplies?.thievesExpertise, true);

    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await choose(token, ["athletics"])).status, 409);
    t.mock.method(Math, "random", () => 0);
    const result = await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "search", turnId: combatTurn(combat).id },
    });
    assert.equal(result.status, 200);
    const { rollMessage } = result.body as { rollMessage: Pick<ChatMessage, "toolEvents"> };
    const { roll } = rollMessage.toolEvents[0].result as { roll: { natural: number; effectiveFace: number; modifier: number; total: number } };
    assert.deepEqual({ natural: roll.natural, effectiveFace: roll.effectiveFace }, { natural: 1, effectiveFace: 10 });
    assert.equal(roll.modifier, Math.floor((hero.abilities.wis - 10) / 2) + 2 * hero.proficiencyBonus);
    assert.equal(roll.total, 10 + roll.modifier);
  });

  it("uses Flexible Casting in free play and combat and casts with a created slot", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined observatory", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Tala" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Tala", className: "sorcerer", ancestry: "Human" },
    });
    const id = (created.body as Character).id;
    assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
      token: host.token, body: { amount: 14000 },
    })).status, 200);
    assert.equal((await api("POST", `/api/table/characters/${id}/prepared-spells`, {
      token, body: { spells: ["magic_missile"] },
    })).status, 200);

    const before = (await table(token)).characters[0];
    const use = (body: object) => api("POST", `/api/table/characters/${id}/supplies`, { token, body });
    const create = {
      kind: "flexible-casting", revision: before.supplies?.revision ?? 0,
      conversion: { direction: "create", slotLevel: 4 },
    };
    const createdSlot = await use(create);
    assert.equal(createdSlot.status, 200);
    assert.equal((await use(create)).status, 409);
    const hero = createdSlot.body as Character;
    assert.deepEqual(hero.supplies?.createdSpellSlots, [0, 0, 0, 1]);

    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const turnId = combatTurn(combat).id;
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    const convert = { kind: "flexible-casting", conversion: { direction: "convert", slotLevel: 1 } };
    assert.equal((await use({ ...convert, revision: hero.supplies?.revision })).status, 409);
    assert.equal((await act(convert)).status, 200);
    assert.equal((await act(convert)).status, 409);
    assert.equal((await act({ kind: "spell", spell: "magic_missile", slotLevel: 4, targetId: ogre.id })).status, 200);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const [restored] = (imported.body as SessionResponse).state.characters;
    assert.equal(restored.supplies?.sorceryPointsSpent, 5);
    assert.deepEqual(restored.supplies?.createdSpellSlots, [0, 0, 0, 1]);
    assert.deepEqual(restored.slotsUsed, [1, 0, 0, 1]);
  });

  it("spends an action and four ki on Empty Body, preserving it through attack and backup", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A cliffside monastery", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ren" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ren", className: "monk", ancestry: "Human" },
    });
    const id = (created.body as Character).id;
    for (const amount of [100000, 100000, 65000]) {
      assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
        token: host.token, body: { amount },
      })).status, 200);
    }
    const [hero] = (await table(token)).characters;
    assert.equal(hero.level, 18);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const [monk, ogre] = combat.combatants;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, { ...combat, combatants: [
      { ...monk, purityOfBody: undefined, repeatingPoison: { dc: 12, saveModifier: 1, expiresRound: combat.round + 2, blocksHealing: true } },
      ogre,
    ] });
    const restored = (await table(token)).combat?.combatants.find((actor) => actor.id === id);
    assert.equal(restored?.purityOfBody, true);
    assert.equal(restored?.repeatingPoison, undefined);

    const act = async (body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    assert.equal((await act({ kind: "empty-body" })).status, 200);
    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 409);
    assert.equal((await act({ kind: "empty-body" })).status, 409);
    assert.equal((await table(token)).characters[0].supplies?.kiSpent, 4);
    t.mock.method(Math, "random", () => 0.6);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const next = await settled(token);
    assert.equal(next.combat?.round, combat.round + 1);

    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 200);
    assert.equal((await table(token)).combat?.turn?.pendingAttack?.attack.mode, "advantage");
    assert.equal((await rollPendingDamage(token)).status, 200);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = (imported.body as SessionResponse).state;
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "pc")?.emptyBodyExpiresRound, combat.round + 10);
    assert.equal(copy.characters[0].supplies?.kiSpent, 4);
  });

  it("combines Open Hand Technique and Stunning Strike on a Flurry hit and restores both effects", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A mountain gate", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Jin" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Jin", className: "monk", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6500 },
    });
    assert.equal(leveled.status, 200);
    const trained = await api("POST", `/api/table/characters/${(created.body as Character).id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "open_hand" },
    });
    assert.equal(trained.status, 200);
    const hero = trained.body as Character;
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    let roll = 0.75;
    t.mock.method(Math, "random", () => roll);
    const act = async (body: object) => {
      const turn = (await table(token)).combat?.turn;
      assert.ok(turn);
      return api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: turn.id } });
    };
    assert.equal((await act({ kind: "attack", targetId: ogre.id })).status, 200);
    const first = (await table(token)).combat!.turn!.pendingAttack!;
    assert.equal((await act({ kind: "roll-attack-damage", id: first.id, openHand: "prone" })).status, 409);
    assert.equal((await rollPendingDamage(token)).status, 200);
    assert.equal((await act({ kind: "attack", targetId: ogre.id, monkStrike: "flurry-of-blows" })).status, 200);
    const pending = (await table(token)).combat?.turn?.pendingAttack;
    assert.ok(pending?.damage);
    roll = 0;
    const stun = { kind: "roll-attack-damage", id: pending.id, stunningStrike: true, openHand: "deny-reactions" };
    assert.equal((await act({ ...stun, openHand: { pushTo: "unknown" } })).status, 409);
    assert.equal((await act(stun)).status, 200);
    assert.equal((await act(stun)).status, 409);
    const struck = await table(host.token);
    assert.equal(struck.characters[0].supplies?.kiSpent, 2);
    assert.equal(struck.combat?.turn?.flurryStrikes, 1);
    assert.deepEqual(struck.combat?.combatants.find(({ id }) => id === ogre.id)?.kiStuns,
      [{ sourceId: hero.id, expiresRound: combat.round + 1 }]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state;
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "monster")?.kiStuns?.[0].sourceId, copy.characters[0].id);
    assert.equal(copy.combat?.combatants.find(({ kind }) => kind === "monster")?.openHandBlocks?.[0].sourceId, copy.characters[0].id);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const next = await table(host.token);
    assert.equal(next.combat?.round, combat.round + 1);
    assert.equal(next.combat?.combatants.find(({ id }) => id === ogre.id)?.kiStuns?.length, 1);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const recovered = await table(host.token);
    assert.equal(recovered.combat?.combatants.find(({ id }) => id === ogre.id)?.kiStuns, undefined);
    assert.equal(recovered.combat?.combatants.find(({ id }) => id === ogre.id)?.openHandBlocks, undefined);
  });

  it("offers an opportunity attack before a moving monster leaves reach", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An open road", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string) => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className: "fighter", ancestry: "Human" },
      });
      return { token, hero: created.body as Character };
    };
    const scout = await join("Scout");
    const guard = await join("Guard");
    const combat = startCombat({
      characters: [guard.hero, scout.hero], monsters: [{ kind: "zombie", count: 1 }],
      layout: encounterLayout("open-approach"),
    });
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    const front = combat.combatants.find(({ id }) => id === guard.hero.id)!;
    const near = combat.combatants.find(({ id }) => id === scout.hero.id)!;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, {
      ...combat, turnIndex: 0, combatants: [front, monster, {
        ...near, zoneId: "enemy", conditions: ["invisible"], hiding: { stealth: 20, from: [monster.id] },
      }],
    });
    t.mock.method(Math, "random", () => 0.75);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const waiting = await table(scout.token);
    const prompt = waiting.combat?.pendingReaction;
    assert.equal(prompt?.kind, "opportunity");
    assert.equal(prompt.targetId, scout.hero.id);
    assert.equal(waiting.combat?.combatants.find(({ id }) => id === monster.id)?.zoneId, "enemy");
    const attack = (token: string) => api("POST", "/api/table/combat/reactions", {
      token, body: { id: prompt.id, response: "opportunity-attack" },
    });
    assert.equal((await attack(guard.token)).status, 403);
    assert.equal((await attack(scout.token)).status, 200);
    assert.equal((await attack(scout.token)).status, 409);
    const after = await table(scout.token);
    const moved = after.combat?.combatants.find(({ id }) => id === monster.id);
    assert.equal(moved?.zoneId, "middle");
    assert.ok(moved.hp < monster.hp);
    assert.equal(after.combat?.turn?.action, null);
  });

  it("restores a paladin's opportunity hit and finishes combat with radiant damage", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A haunted road", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Bri" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Bri", className: "paladin", ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 300 },
    });
    assert.equal(leveled.status, 200);
    const hero = (leveled.body as { character: Character }).character;
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "zombie", count: 1 }],
      layout: encounterLayout("open-approach"),
    });
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    const paladin = combat.combatants.find(({ id }) => id === hero.id)!;
    const { saveCombat } = await import("../src/db");
    const promptId = "zombie-opportunity";
    saveCombat(host.state.campaign.id, {
      ...combat, turnIndex: 0, combatants: [{ ...monster, hp: 5 }, { ...paladin, zoneId: "enemy" }],
      turn: { ...combatTurn(combat), opportunityDestination: "middle" },
      pendingReaction: { kind: "opportunity", id: promptId, attackerId: monster.id, targetId: hero.id },
    });
    const rolls = [0.75];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0.99);
    const react = (token: string, body: object) => api("POST", "/api/table/combat/reactions", { token, body });
    assert.equal((await react(token, { id: promptId, response: "opportunity-attack" })).status, 200);
    assert.equal((await react(token, { id: promptId, response: "opportunity-attack" })).status, 409);

    const archive = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: archive.body });
    assert.equal(imported.status, 201);
    const restored = imported.body as SessionResponse;
    const hit = restored.state.combat?.pendingReaction;
    assert.equal(hit?.kind, "opportunity");
    assert.equal(hit.hit?.attack.natural, 16);
    const listed = await api("GET", "/api/table/seats", { token: restored.token });
    assert.equal(listed.status, 200);
    const { seats } = listed.body as { seats: SeatInfo[] };
    const owner = seats.find(({ playerId }) => playerId === restored.state.characters[0].playerId);
    assert.ok(owner);
    const reclaimed = await api("POST", "/api/join", {
      body: { code: restored.state.campaign.joinCode, name: hero.name, seatCode: owner.seatCode },
    });
    assert.equal(reclaimed.status, 200);
    const { token: ownerToken } = reclaimed.body as SessionResponse;
    const damage = { id: hit.id, response: "roll-opportunity-damage", smiteSlot: 1 };
    assert.equal((await react(restored.token, damage)).status, 403);
    rolls.push(0, 0, 0, 0);
    assert.equal((await react(ownerToken, damage)).status, 200);
    assert.equal((await react(ownerToken, damage)).status, 409);
    const after = await table(restored.token);
    assert.deepEqual(after.characters[0].slotsUsed, [1]);
    assert.equal(after.combat, null);
    assert.ok(after.messages.some(({ content }) => content.includes("3 radiant from Divine Smite")));
    assert.ok(after.messages.some(({ content }) => content.includes("**Victory.**")));
  });

  it("restores an improvised action and records one approved roll, action cost, and consequence", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A ruined gatehouse", tone: "heroic" },
    })).body as SessionResponse;
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", ancestry: "Human", className: "fighter", skills: ["athletics"] },
    });
    assert.equal(created.status, 200);
    const hero = created.body as Character;
    await startSession(host.token);
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "skeleton", count: 1 }], rng: () => 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, { ...combat, turnIndex: combat.combatants.findIndex(({ id }) => id === hero.id) });
    const intent = "I pull the stone lintel down onto the skeleton.";
    const submit = (turnId: string) => api("POST", "/api/table/actions", {
      token: player.token, body: { content: intent, turnId },
    });
    assert.equal((await submit("previous-turn")).status, 409);
    assert.equal((await submit(combatTurn(combat).id)).status, 202);
    assert.equal((await submit(combatTurn(combat).id)).status, 409);
    const waiting = await table(host.token);
    const pending = waiting.combat?.turn?.proposal;
    assert.ok(pending);
    assert.equal(pending.content, intent);
    assert.equal(waiting.combat?.turn?.action, null);
    const random = t.mock.method(Math, "random", () => 0.75);
    const rule = (token: string, body: unknown) => api("POST", "/api/table/combat/rulings", { token, body });
    const approved = {
      id: pending.id, kind: "check", ability: "str", skill: "athletics", dc: 12, spendAction: true,
      success: "The lintel falls.", failure: "The lintel holds.",
    };
    assert.equal((await rule(player.token, approved)).status, 403);
    const paused = await api("PATCH", "/api/table/session", { token: host.token, body: { status: "paused" } });
    assert.equal(paused.status, 200);
    assert.equal((await rule(host.token, approved)).status, 409);
    const archive = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: archive.body });
    assert.equal(imported.status, 201);
    const restored = imported.body as SessionResponse;
    const copy = restored.state.combat?.turn?.proposal;
    const target = restored.state.combat?.combatants.find(({ kind }) => kind === "monster");
    assert.ok(copy && target);
    assert.equal(copy.content, intent);
    assert.notEqual(copy.id, pending.id);
    await startSession(restored.token);
    const accepted = {
      ...approved, id: copy.id,
      damage: { targetId: target.id, amount: 3, type: "bludgeoning", on: "success" },
    };
    assert.equal((await rule(restored.token, { ...accepted, damage: { ...accepted.damage, targetId: "missing" } })).status, 409);
    const beforeRoll = random.mock.callCount();
    const responses = await Promise.all([rule(restored.token, accepted), rule(restored.token, accepted)]);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(random.mock.callCount() - beforeRoll, 1);
    const after = await table(restored.token);
    assert.equal(after.combat?.turn?.proposal, undefined);
    assert.equal(after.combat?.turn?.action, "other");
    assert.equal(after.combat?.combatants.find(({ id }) => id === target.id)?.hp, target.hp - 6);
    const ruling = after.messages.filter(({ toolEvents }) => toolEvents.some(({ name }) => name === "combat_ruling"));
    assert.equal(ruling.length, 1);
    assert.match(ruling[0].content, /Athletics check.*SUCCESS.*The lintel falls.*6 bludgeoning damage/);

    await startSession(host.token);
    const save = { ...approved, kind: "save", ability: "dex", dc: 30, spendAction: false };
    assert.equal((await rule(host.token, {
      ...save, damage: { targetId: hero.id, amount: 2, type: "bludgeoning", on: "failure" },
    })).status, 200);
    const original = await table(player.token);
    assert.equal(original.combat?.turn?.action, null);
    assert.equal(original.characters.find(({ id }) => id === hero.id)?.hp, hero.hp - 2);
    assert.match(original.messages.at(-1)?.content ?? "", /Dexterity save.*FAILURE.*2 bludgeoning damage/);
  });

  for (const defenderClass of ["rogue", "ranger"] as const)
  it(`restores a pending ${defenderClass} Uncanny Dodge and halves the hit without rolling the attack again`, async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An ogre den", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "rogue" | "fighter" | "ranger") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      return { token, hero: created.body as Character };
    };
    const owner = await join("Rio", defenderClass);
    const fighter = await join("Ada", "fighter");
    const url = `/api/table/characters/${owner.hero.id}`;
    const promoted = await api("POST", `${url}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    assert.equal(promoted.status, 200);
    let hero = (promoted.body as { character: Character }).character;
    if (defenderClass === "ranger") {
      for (const amount of [100000, 58500]) assert.equal((await api("POST", `${url}/xp`, { token: host.token, body: { amount } })).status, 200);
      const train = (body: object) => api("POST", `${url}/martial-training`, { token: owner.token, body });
      assert.equal((await train({ kind: "archetype", archetype: "hunter" })).status, 200);
      assert.equal((await train({ kind: "defensiveTactics", defensiveTactics: "steel_will" })).status, 200);
      const defense = await train({ kind: "superiorDefense", superiorDefense: "uncanny_dodge" });
      assert.equal(defense.status, 200);
      hero = defense.body as Character;
    }
    const initiative = [0, 0.5, 0.99];
    const combat = startCombat({
      characters: [hero, fighter.hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    const ogre = combat.combatants.find(({ kind }) => kind === "monster")!;
    saveCombat(host.state.campaign.id, {
      ...combat,
      combatants: combat.combatants.map((actor) => actor.id === fighter.hero.id
        ? { ...actor, conditions: ["invisible"], hiding: { from: [ogre.id], stealth: 20 } } : actor),
    });
    const random = t.mock.method(Math, "random", () => 0.75);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const waiting = await table(owner.token);
    const pending = waiting.combat?.pendingReaction;
    assert.equal(pending?.kind, "uncanny-dodge");
    assert.equal(pending.targetId, hero.id);
    assert.equal(waiting.characters.find(({ id }) => id === hero.id)?.hp, hero.hp);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 409);
    const backedUp = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backedUp.body });
    assert.equal(restored.status, 201);
    const copy = (restored.body as SessionResponse).state.combat?.pendingReaction;
    assert.equal(copy?.kind, "uncanny-dodge");
    assert.deepEqual(copy.attack, pending.attack);
    assert.notEqual(copy?.targetId, pending.targetId);
    assert.notEqual(copy?.id, pending.id);
    const react = (token: string, response: string) => api("POST", "/api/table/combat/reactions", {
      token, body: { id: pending.id, response, ...(response === "cast" && { slotLevel: 1 }) },
    });
    assert.equal((await react(host.token, "uncanny-dodge")).status, 403);
    assert.equal((await react(owner.token, "cast")).status, 409);
    const beforeDamage = random.mock.callCount();
    assert.equal((await react(owner.token, "uncanny-dodge")).status, 200);
    assert.equal(random.mock.callCount() - beforeDamage, 2);
    assert.equal((await react(owner.token, "uncanny-dodge")).status, 409);
    const after = await table(owner.token);
    assert.equal(after.combat?.pendingReaction, undefined);
    const defender = after.combat?.combatants.find(({ id }) => id === hero.id);
    assert.equal(defender?.hp, hero.hp - 9);
    assert.equal(defender?.reactionSpent, true);
  });

  it("validates targets, spends separate turn resources once, and restores the budget from a backup", async () => {
    const hostResult = await api("POST", "/api/campaigns", {
      body: { setting: "A ruined watchtower", tone: "heroic" },
    });
    assert.equal(hostResult.status, 200);
    const host = hostResult.body as SessionResponse;
    await startSession(host.token);
    const campaign = host.state.campaign;
    const join = async (name: string, className: "cleric" | "fighter") => {
      const joined = await api("POST", "/api/join", {
        body: { code: campaign.joinCode, name },
      });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      return { token: player.token, hero: created.body as Character };
    };
    const cleric = await join("Ada", "cleric");
    const fighter = await join("Bri", "fighter");
    // Pin initiative so each path is exercised regardless of dice.
    const rolls = [0.9, 0.6, 0.1];
    const combat = startCombat({
      characters: [cleric.hero, fighter.hero],
      monsters: [{ kind: "ogre", count: 1 }],
      rng: () => rolls.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(campaign.id, combat);
    const turnId = combatTurn(combat).id;
    const ogre = combat.combatants.find(({ kind }) => kind === "monster");
    assert.ok(ogre);
    const act = (token: string, body: unknown) =>
      api("POST", "/api/table/combat/actions", { token, body });
    const attack = { kind: "attack", targetId: ogre.id, turnId };
    assert.equal((await act(fighter.token, attack)).status, 403);
    assert.equal((await act(cleric.token, { ...attack, targetId: "missing" })).status, 409);
    const healingWord = { kind: "spell", spell: "healing_word", targetId: cleric.hero.id, slotLevel: 1, turnId };
    assert.equal((await act(cleric.token, healingWord)).status, 200);
    assert.equal((await act(cleric.token, healingWord)).status, 409);
    assert.equal((await act(cleric.token, { ...healingWord, spell: "cure_wounds" })).status, 409);
    assert.equal((await act(cleric.token, {
      kind: "spell", spell: "sacred_flame", targetId: ogre.id, turnId,
    })).status, 200);
    assert.equal((await act(cleric.token, attack)).status, 409);
    const used = await table(host.token);
    assert.ok(used.combat);
    assert.deepEqual(combatTurn(used.combat), { id: turnId, action: "cantrip", bonusSpell: true });
    assert.deepEqual(used.characters.find(({ id }) => id === cleric.hero.id)?.slotsUsed, [1]);
    const casts = used.messages.flatMap(({ toolEvents }) => toolEvents).filter(({ name }) => name === "cast_spell");
    assert.equal(casts.length, 2);

    const exported = await api("GET", "/api/table/export", { token: host.token });
    assert.equal(exported.status, 200);
    const imported = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(imported.status, 201);
    const copy = (imported.body as SessionResponse).state.combat;
    assert.ok(copy);
    assert.notEqual(combatTurn(copy).id, turnId);
    assert.equal(combatTurn(copy).action, "cantrip");
    assert.equal(combatTurn(copy).bonusSpell, true);

    assert.equal((await act(cleric.token, { kind: "end-turn", turnId })).status, 200);
    const second = await table(host.token);
    assert.ok(second.combat);
    assert.equal(second.turn.activeCombatantId, fighter.hero.id);
    const nextTurn = combatTurn(second.combat);
    assert.equal(nextTurn.action, null);
    assert.equal(nextTurn.bonusSpell, false);
    assert.equal((await act(fighter.token, attack)).status, 409);
    const replies = await Promise.all([
      act(fighter.token, { ...attack, turnId: nextTurn.id }),
      act(fighter.token, { ...attack, turnId: nextTurn.id }),
    ]);
    assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 409]);
    if ((await table(fighter.token)).combat?.turn?.pendingAttack?.damage) {
      assert.equal((await rollPendingDamage(fighter.token)).status, 200);
    }
    const afterAttack = await table(host.token);
    assert.ok(afterAttack.combat);
    assert.equal(combatTurn(afterAttack.combat).id, nextTurn.id);
    assert.equal(combatTurn(afterAttack.combat).action, "other");
    assert.equal(afterAttack.messages.flatMap(({ toolEvents }) => toolEvents).filter(({ name }) => name === "attack").length, 1);
  });

  it("enforces positioned ranges, path movement, Dash, and backup round-trips", async () => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A ruined tower", tone: "heroic" },
    });
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const joined = await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    });
    const player = joined.body as SessionResponse;
    const heroResult = await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", ancestry: "Human", className: "cleric" },
    });
    assert.equal(heroResult.status, 200);
    const hero = heroResult.body as Character;
    const prepared = await api("POST", `/api/table/characters/${hero.id}/prepared-spells`, {
      token: player.token, body: { spells: ["inflict_wounds"] },
    });
    assert.equal(prepared.status, 200);
    const rolls = [0.99, 0];
    const layout = encounterLayout("open-approach");
    const combat = startCombat({
      characters: [hero],
      monsters: [{ kind: "goblin", count: 1 }],
      layout,
      rng: () => rolls.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const turnId = combatTurn(combat).id;
    const goblin = combat.combatants.find(({ kind }) => kind === "monster");
    assert.ok(goblin);
    const act = (body: object) => api("POST", "/api/table/combat/actions", {
      token: player.token, body: { turnId, ...body },
    });
    const rejected = await act({ kind: "attack", targetId: goblin.id });
    assert.equal(rejected.status, 409);
    assert.match((rejected.body as { error: string }).error, /out of range/);
    const touch = await act({ kind: "spell", spell: "inflict_wounds", targetId: goblin.id });
    assert.equal(touch.status, 409);
    assert.match((touch.body as { error: string }).error, /out of range/);
    assert.deepEqual((await table(player.token)).characters[0].slotsUsed, []);
    assert.equal((await act({ kind: "move", zoneId: "enemy", expectedMovementSpent: 0 })).status, 409);
    const move = { kind: "move", zoneId: "middle", expectedMovementSpent: 0 };
    assert.deepEqual((await Promise.all([act(move), act(move)])).map(({ status }) => status).sort(), [200, 409]);
    assert.equal((await act({ kind: "move", zoneId: "enemy", expectedMovementSpent: 20 })).status, 409);
    assert.equal((await act({ kind: "dash" })).status, 200);
    assert.equal((await act({ kind: "dash" })).status, 409);
    assert.equal((await act({ kind: "move", zoneId: "enemy", expectedMovementSpent: 20 })).status, 200);
    assert.equal((await act({ kind: "attack", targetId: goblin.id })).status, 409);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat;
    assert.ok(restored);
    assert.deepEqual(restored.layout, layout);
    assert.equal(restored.combatants.find(({ kind }) => kind === "pc")?.zoneId, "enemy");
    assert.equal(combatTurn(restored).movementSpent, 40);
    assert.equal(combatTurn(restored).dashed, true);
  });

  it("logs and saves opportunity attacks, Disengage, and retreat through an exit", async (t) => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A ruined keep", tone: "heroic" },
    });
    assert.equal(created.status, 200);
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string) => {
      const joined = await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      const createdHero = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className: "fighter", ancestry: "Human" },
      });
      assert.equal(createdHero.status, 200);
      return { token: player.token, hero: createdHero.body as Character };
    };
    const first = await join("Ada");
    const second = await join("Bri");
    const rolls = [0.9, 0.7, 0];
    const combat = startCombat({
      characters: [first.hero, second.hero],
      monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" },
      rng: () => rolls.shift() ?? 0,
    });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const act = (token: string, turnId: string, body: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    const turnId = combatTurn(combat).id;
    const retreat = { kind: "retreat", expectedMovementSpent: 0 };
    const move = { kind: "move", zoneId: "exit", expectedMovementSpent: 0 };
    assert.equal((await act(first.token, turnId, retreat)).status, 409);
    assert.equal((await act(first.token, turnId, move)).status, 200);
    assert.equal((await act(first.token, turnId, move)).status, 409);
    assert.equal((await act(first.token, turnId, { ...retreat, expectedMovementSpent: 10 })).status, 200);
    const midway = await table(host.token);
    assert.ok(midway.combat);
    assert.equal(midway.turn.activeCombatantId, second.hero.id);
    assert.equal(midway.combat.combatants.find(({ id }) => id === first.hero.id)?.withdrawn, true);
    assert.equal(midway.combat.combatants.find(({ kind }) => kind === "monster")?.reactionSpent, true);
    assert.equal(midway.messages.flatMap(({ toolEvents }) => toolEvents).filter(({ name }) => name === "opportunity_attack").length, 1);

    const exported = await api("GET", "/api/table/export", { token: host.token });
    assert.equal(exported.status, 200);
    const imported = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state.combat;
    assert.equal(restored?.combatants.find(({ name }) => name === first.hero.name)?.withdrawn, true);
    assert.equal(restored?.combatants.find(({ kind }) => kind === "monster")?.reactionSpent, true);

    const nextTurnId = combatTurn(midway.combat).id;
    assert.equal((await act(second.token, nextTurnId, { kind: "attack", targetId: first.hero.id })).status, 409);
    assert.equal((await act(second.token, nextTurnId, { kind: "disengage" })).status, 200);
    assert.equal((await act(second.token, nextTurnId, { kind: "dash" })).status, 409);
    assert.equal((await act(second.token, nextTurnId, move)).status, 200);
    assert.equal((await act(second.token, nextTurnId, { ...retreat, expectedMovementSpent: 10 })).status, 200);
    const ended = await settled(host.token);
    assert.equal(ended.combat, null);
    assert.equal(ended.turn.mode, "exploration");
    assert.match(ended.messages.at(-2)?.content ?? "", /^\*\*Retreat\.\*\*/);
    assert.match(ended.messages.at(-1)?.narration?.join(" ") ?? "", /The retreat puts distance/);
    assert.match(ended.play.session.decision?.question ?? "", /Now that you’ve pulled back/);
    assert.equal(ended.characters.find(({ id }) => id === first.hero.id)?.hp, first.hero.hp);
  });

  it("holds movement for Shield, restores the opportunity roll, and crosses the path only once", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "A guarded gate", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name: "Ada" } })).body as SessionResponse;
    const { body } = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    const hero = body as Character;
    assert.equal((await api("POST", `/api/table/characters/${hero.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["shield"] },
    })).status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" }, rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [(hero.ac - 3 - 0.5) / 20];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A paused attack cannot roll again");
      return dice.shift()!;
    });
    const move = { kind: "move", turnId: combatTurn(combat).id, zoneId: "exit", expectedMovementSpent: 0 };
    assert.equal((await api("POST", "/api/table/combat/actions", { token: owner.token, body: move })).status, 200);
    const waiting = await table(owner.token);
    const pending = waiting.combat?.pendingShield;
    assert.ok(pending);
    assert.deepEqual(pending.departure, { kind: "departure", destination: "exit" });
    assert.equal(waiting.combat?.combatants[0].zoneId, "party");
    assert.equal(waiting.combat?.turn?.movementSpent ?? 0, 0);
    assert.equal(waiting.characters[0].hp, hero.hp);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = imported.body as SessionResponse;
    const saved = copy.state.combat?.pendingShield;
    assert.ok(saved);
    assert.notEqual(saved.id, pending.id);
    assert.deepEqual(saved.attack, pending.attack);
    const react = (token: string, id: string, response: object) => api("POST", "/api/table/combat/reactions", {
      token, body: { id, ...response },
    });
    const shield = { response: "cast", slotLevel: 1 };
    assert.equal((await react(host.token, pending.id, shield)).status, 403);
    assert.equal((await react(owner.token, pending.id, shield)).status, 200);
    assert.equal((await react(owner.token, pending.id, shield)).status, 409);
    const moved = await table(owner.token);
    assert.equal(moved.combat?.combatants[0].zoneId, "exit");
    assert.equal(moved.combat?.turn?.movementSpent, 10);
    assert.equal(moved.combat?.combatants[1].reactionSpent, true);
    assert.deepEqual(moved.characters[0].slotsUsed, [1]);
    assert.equal(moved.characters[0].hp, hero.hp);
    await startSession(copy.token);
    dice.push(0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const passed = await table(copy.token);
    assert.equal(passed.combat?.combatants[0].zoneId, "exit");
    assert.equal(passed.characters[0].hp, hero.hp - 3);
    assert.equal(dice.length, 0);
  });

  it("saves each Hellish Rebuke recipient of a player area spell without replaying damage or slot costs", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "A stone hall", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "warlock" | "wizard", spell: string) => {
      const player = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      const advanced = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
        token: host.token, body: { amount: 6500 },
      });
      assert.equal(advanced.status, 200);
      const { character: hero } = advanced.body as { character: Character };
      assert.equal((await api("POST", `/api/table/characters/${hero.id}/prepared-spells`, {
        token: player.token, body: { spells: [spell] },
      })).status, 200);
      return { token: player.token, hero };
    };
    const wizard = await join("Ada", "wizard", "shatter");
    const first = await join("Bri", "warlock", "hellish_rebuke");
    const second = await join("Ren", "warlock", "hellish_rebuke");
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [wizard.hero, first.hero, second.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].zoneId = "middle"; // Within 60 feet, but outside Shatter's 10-foot radius.
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const random = t.mock.method(Math, "random", () => 0);
    const cast = await api("POST", "/api/table/combat/actions", { token: wizard.token, body: {
      kind: "area-spell", spell: "shatter", slotLevel: 2, zoneId: "party", turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const waiting = await table(first.token);
    const pending = waiting.combat?.pendingReaction;
    assert.equal(pending?.kind, "hellish-rebuke");
    assert.equal(pending.targetId, first.hero.id);
    assert.deepEqual(pending.remainingTargets, [second.hero.id]);
    assert.equal(waiting.characters.find(({ id }) => id === first.hero.id)?.hp, first.hero.hp - 3);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = imported.body as SessionResponse;
    const copied = copy.state.combat?.pendingReaction;
    assert.equal(copied?.kind, "hellish-rebuke");
    assert.notEqual(copied.id, pending.id);
    assert.equal(copied.remainingTargets?.[0], copy.state.characters.find(({ name }) => name === "Ren")?.id);
    const react = (token: string, id: string, response: object) => api("POST", "/api/table/combat/reactions", {
      token, body: { id, ...response },
    });
    const rebuke = { response: "cast", slotLevel: 3 };
    assert.equal((await react(second.token, pending.id, rebuke)).status, 403);
    const before = random.mock.callCount();
    assert.equal((await react(first.token, pending.id, rebuke)).status, 200);
    assert.equal(random.mock.callCount() - before, 5); // Dexterity save plus four d10s for the Pact Magic slot.
    assert.equal((await react(first.token, pending.id, rebuke)).status, 409);
    const next = (await table(second.token)).combat?.pendingReaction;
    assert.equal(next?.kind, "hellish-rebuke");
    assert.equal(next.targetId, second.hero.id);
    assert.equal((await react(second.token, next.id, { response: "pass" })).status, 200);
    const after = await table(wizard.token);
    assert.equal(after.combat?.pendingReaction, undefined);
    assert.equal(after.combat?.turn?.id, combat.turn?.id);
    assert.equal(after.combat?.combatants[0].hp, wizard.hero.hp - 4);
    assert.equal(after.combat?.combatants[1].reactionSpent, true);
    assert.deepEqual(after.characters.find(({ id }) => id === wizard.hero.id)?.slotsUsed, [0, 1]);
    assert.deepEqual(after.characters.find(({ id }) => id === first.hero.id)?.slotsUsed, [0, 0, 1]);

    await startSession(copy.token);
    const beforePass = random.mock.callCount();
    assert.equal((await react(copy.token, pending.id, { response: "pass" })).status, 409);
    assert.equal((await react(copy.token, copied.id, { response: "pass" })).status, 200);
    const copiedNext = (await table(copy.token)).combat?.pendingReaction;
    assert.equal(copiedNext?.kind, "hellish-rebuke");
    assert.equal(copiedNext.targetId, copied.remainingTargets?.[0]);
    assert.equal((await react(copy.token, copiedNext.id, { response: "pass" })).status, 200);
    const passed = await table(copy.token);
    assert.equal(passed.combat?.pendingReaction, undefined);
    assert.equal(passed.characters.find(({ name }) => name === "Ren")?.hp, second.hero.hp - 3);
    assert.deepEqual(passed.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal(random.mock.callCount(), beforePass);
  });

  for (const variant of ["weapon", "spell", "inspired spell"] as const) {
    const attackKind = variant === "weapon" ? "weapon" : "spell";
    it(`saves a player ${variant} hit and applies Uncanny Dodge on the later damage roll`, async (t) => {
      const host = (await api("POST", "/api/campaigns", { body: { setting: "A training hall", tone: "heroic" } })).body as SessionResponse;
      await startSession(host.token);
      const join = async (name: string, className: "rogue" | "fighter" | "wizard") => {
        const player = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } })).body as SessionResponse;
        const created = await api("POST", "/api/table/characters", {
          token: player.token, body: { name, className, ancestry: "Human" },
        });
        assert.equal(created.status, 200);
        const advanced = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
          token: host.token, body: { amount: 6500 },
        });
        assert.equal(advanced.status, 200);
        return { token: player.token, hero: (advanced.body as { character: Character }).character };
      };
      const attacker = await join("Ada", attackKind === "spell" ? "wizard" : "fighter");
      const defender = await join("Ren", "rogue");
      if (attackKind === "spell") assert.equal((await api("POST", `/api/table/characters/${attacker.hero.id}/prepared-spells`, {
        token: attacker.token, body: { spells: ["shield"], cantrips: ["fire_bolt"] },
      })).status, 200);
      const initiative = [0.99, 0.5, 0];
      const combat = startCombat({ characters: [attacker.hero, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
        rng: () => initiative.shift() ?? 0 });
      if (variant === "inspired spell") combat.combatants[0].inspiration = { sides: 8, expiresRound: 101 };
      const { saveCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const dice = [0.9];
      t.mock.method(Math, "random", () => {
        assert.ok(dice.length, "A saved attack cannot roll to hit again");
        return dice.shift()!;
      });
      const act = (body: object) => api("POST", "/api/table/combat/actions", { token: attacker.token, body: {
        turnId: combatTurn(combat).id, ...body,
      } });
      const rolled = await act({
        ...(attackKind === "spell" ? { kind: "spell", spell: "fire_bolt" } : { kind: "attack" }), targetId: defender.hero.id,
      });
      assert.equal(rolled.status, 200, JSON.stringify(rolled.body));
      if (variant === "inspired spell") {
        const deciding = (await table(attacker.token)).combat!;
        assert.equal(deciding.pendingReaction, undefined);
        const choice = deciding.turn!.pendingAttack!;
        assert.equal(choice.spell?.key, "fire_bolt");
        assert.equal((await act({ kind: "finish-inspired-attack", id: choice.id, spend: false })).status, 200);
      }
      const waiting = await table(defender.token);
      const pending = waiting.combat?.pendingReaction;
      assert.equal(pending?.kind, "uncanny-dodge");
      assert.equal(pending.attack.natural, 19);
      assert.equal(waiting.combat?.combatants[1].hp, defender.hero.hp);
      const backup = await api("GET", "/api/table/export", { token: host.token });
      const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
      assert.equal(imported.status, 201, JSON.stringify(imported.body));
      const saved = (imported.body as SessionResponse).state.combat?.pendingReaction;
      assert.equal(saved?.kind, "uncanny-dodge");
      assert.deepEqual(saved.attack, pending.attack);
      const dodge = () => api("POST", "/api/table/combat/reactions", {
        token: defender.token, body: { id: pending.id, response: "uncanny-dodge" },
      });
      assert.equal((await dodge()).status, 200);
      assert.equal((await dodge()).status, 409);
      const pendingDamage = (await table(attacker.token)).combat?.turn?.pendingAttack;
      assert.ok(pendingDamage?.damage?.uncannyDodge);
      if (variant === "inspired spell") assert.equal((await table(attacker.token)).combat?.combatants[0].inspiration?.sides, 8);
      assert.deepEqual(pendingDamage.attack, pending.attack);
      const damageBackup = await api("GET", "/api/table/export", { token: host.token });
      const restoredDamage = await api("POST", "/api/campaigns/import", { body: damageBackup.body });
      assert.equal(restoredDamage.status, 201, JSON.stringify(restoredDamage.body));
      const savedDamage = (restoredDamage.body as SessionResponse).state.combat?.turn?.pendingAttack;
      assert.notEqual(savedDamage?.id, pendingDamage.id);
      assert.deepEqual(savedDamage?.damage, pendingDamage.damage);
      assert.deepEqual(savedDamage?.attack, pending.attack);
      dice.push(...(attackKind === "spell" ? [0.5, 0.5] : [0.5]));
      const damage = await act({ kind: "roll-attack-damage", id: pendingDamage.id });
      assert.equal(damage.status, 200, JSON.stringify(damage.body));
      assert.equal(dice.length, 0);
      const { combat: finished } = await table(attacker.token);
      const raw = attackKind === "spell" ? 12 : 5 + characterWeapon(attacker.hero).modifier;
      assert.equal(finished?.combatants[1].hp, defender.hero.hp - Math.floor(raw / 2));
      assert.equal(finished?.combatants[1].reactionSpent, true);
    });
  }

  async function reactionTable() {
    const { body } = await api("POST", "/api/campaigns", { body: { setting: "A ruined arena", tone: "heroic" } });
    const host = body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: Character["className"], spells: string[], xp = 0, cantrips?: string[], startingLoadout?: string) => {
      const joined = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
      const { token } = joined.body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human", startingLoadout } });
      assert.equal(created.status, 200);
      const id = (created.body as Character).id;
      for (let remaining = xp; remaining > 0; remaining -= 100_000) {
        assert.equal((await api("POST", `/api/table/characters/${id}/xp`, {
          token: host.token, body: { amount: Math.min(remaining, 100_000) },
        })).status, 200);
      }
      if (className === "bard" || className === "monk" || className === "fighter" || className === "paladin" || className === "barbarian" || className === "rogue" || className === "ranger") return { token, hero: (await table(token)).characters.find((hero) => hero.id === id)! };
      const prepared = await api("POST", `/api/table/characters/${id}/prepared-spells`, { token, body: { spells, cantrips } });
      assert.equal(prepared.status, 200);
      return { token, hero: prepared.body as Character };
    };
    const restore = async () => {
      const backup = await api("GET", "/api/table/export", { token: host.token });
      const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
      assert.equal(imported.status, 201, JSON.stringify(imported.body));
      return imported.body as SessionResponse;
    };
    const react = (token: string, id: string, response: object) =>
      api("POST", "/api/table/combat/reactions", { token, body: { id, ...response } });
    const reclaim = async (copy: SessionResponse, name: string) => {
      const hero = copy.state.characters.find((entry) => entry.name === name);
      const listed = await api("GET", "/api/table/seats", { token: copy.token });
      const seat = (listed.body as { seats: SeatInfo[] }).seats.find(({ playerId }) => playerId === hero?.playerId);
      assert.ok(seat);
      const joined = await api("POST", "/api/join", {
        body: { code: copy.state.campaign.joinCode, name, seatCode: seat.seatCode },
      });
      assert.equal(joined.status, 200);
      return (joined.body as SessionResponse).token;
    };
    return { host, join, restore, react, reclaim };
  }

  it("restores a Hunter’s Horde Breaker attack independently of the action and bonus action", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const ranger = await join("Ren", "ranger", [], 900, undefined, "twin-swords");
    const path = `/api/table/characters/${ranger.hero.id}/martial-training`;
    const choose = (body: object) => api("POST", path, { token: ranger.token, body });
    assert.equal((await choose({ kind: "huntersPrey", huntersPrey: "horde_breaker" })).status, 409);
    assert.equal((await choose({ kind: "archetype", archetype: "hunter" })).status, 200);
    const learned = await choose({ kind: "huntersPrey", huntersPrey: "horde_breaker" });
    assert.equal(learned.status, 200);
    assert.equal((await choose({ kind: "huntersPrey", huntersPrey: "giant_killer" })).status, 409);
    const initiative = [0.99, 0.3, 0.2, 0];
    const combat = startCombat({ characters: [learned.body as Character], monsters: [{ kind: "ogre", count: 3 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const [actor, first, second, far] = combat.combatants;
    actor.zoneId = first.zoneId = second.zoneId = "enemy";
    far.zoneId = "middle";
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const rolls = [0, 0.85, 0];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length); return rolls.shift()!; });
    const act = (token: string, turnId: string, body: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...body } });
    const opener = await act(ranger.token, combatTurn(combat).id, { kind: "attack", targetId: first.id });
    assert.equal(opener.status, 200, JSON.stringify(opener.body));
    const copy = await restore();
    const owner = await reclaim(copy, ranger.hero.name);
    const restored = copy.state.combat!;
    const [_, original, adjacent, distant] = restored.combatants;
    const turnId = combatTurn(restored).id;
    assert.equal(restored.turn?.hordeBreaker?.targetId, original.id);
    for (const targetId of [original.id, distant.id]) {
      assert.equal((await act(owner, turnId, { kind: "attack", targetId, hordeBreaker: true })).status, 409);
    }
    const extra = await act(owner, turnId, { kind: "attack", targetId: adjacent.id, hordeBreaker: true });
    assert.equal(extra.status, 200, JSON.stringify(extra.body));
    const held = getCombat(copy.state.campaign.id)!.turn?.pendingAttack;
    assert.ok(held?.hordeBreaker && held.damage);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const confirmed = imported.body as SessionResponse;
    const finalToken = await reclaim(confirmed, ranger.hero.name);
    const finalTurn = combatTurn(confirmed.state.combat!);
    assert.equal((await act(finalToken, finalTurn.id, { kind: "roll-attack-damage", id: finalTurn.pendingAttack!.id })).status, 200);
    const after = getCombat(confirmed.state.campaign.id)!;
    assert.equal(after.turn?.weaponAttacks, 1);
    assert.equal(after.turn?.bonusActionUsed, undefined);
    assert.equal(after.turn?.hordeBreakerSpent, true);
    assert.equal(after.combatants[2].hp, second.hp - 1 - Math.floor((ranger.hero.abilities.dex - 10) / 2));
    assert.equal((await act(finalToken, finalTurn.id, { kind: "attack", targetId: after.combatants[2].id, hordeBreaker: true })).status, 409);
    assert.equal(rolls.length, 0);
  });

  for (const flow of ["ordinary", "departure", "legendary", "spell"] as const) {
    it(`offers Giant Killer after a missed ${flow} attack and restores the interrupted turn`, async t => {
      const { host, join, restore, reclaim, react } = await reactionTable();
      const ranger = await join("Ren", "ranger", [], 900, undefined, "twin-swords");
      const witness = await join("Sol", "fighter", []);
      const path = `/api/table/characters/${ranger.hero.id}/martial-training`;
      const train = (body: object) => api("POST", path, { token: ranger.token, body });
      assert.equal((await train({ kind: "archetype", archetype: "hunter" })).status, 200);
      const trained = await train({ kind: "huntersPrey", huntersPrey: "giant_killer" });
      assert.equal(trained.status, 200);
      const ownTurn = flow === "departure" || flow === "legendary";
      const initiative = ownTurn ? [0.99, 0.7, 0] : [0.45, 0.3, 0.99];
      const combat = startCombat({ characters: [trained.body as Character, witness.hero],
        monsters: [{ kind: flow === "spell" ? "spirit_naga" : flow === "legendary" ? "adult_black_dragon" : "ogre", count: 1 }],
        layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
      for (const combatant of combat.combatants) combatant.zoneId = "enemy";
      const source = combat.combatants.find(actor => actor.kind === "monster")!;
      combat.combatants.find(actor => actor.id === witness.hero.id)!.zoneId = "party";
      const { saveCombat, getCombat } = await import("../src/db");
      if (flow === "spell") {
        const { resolveAttackReaction } = await import("@dnd/rules-engine");
        const { combatDamageOffer } = await import("../src/combat-reactions");
        const resolved = resolveAttackReaction({
          ...combat, turn: { ...combatTurn(combat), action: "cantrip" },
          pendingReaction: { kind: "shield", id: "naga-ray", attackerId: source.id, targetId: ranger.hero.id,
            targetAc: ranger.hero.ac, attack: { natural: 1, discarded: null, modifier: 6, total: 7, mode: "normal" },
            monsterSpell: { key: "ray_of_frost", slotLevel: 0 } },
        }, "pass", undefined, undefined, undefined, undefined,
        combatDamageOffer(id => id === ranger.hero.id ? trained.body as Character : undefined));
        assert.ok(resolved);
        saveCombat(host.state.campaign.id, resolved.state);
      } else saveCombat(host.state.campaign.id, combat);
      const dice = [0];
      t.mock.method(Math, "random", () => dice.shift() ?? 0);
      const action = flow === "spell" ? undefined : ownTurn ? await api("POST", "/api/table/combat/actions", { token: ranger.token, body: {
        turnId: combatTurn(combat).id, ...(flow === "departure"
          ? { kind: "move", zoneId: "middle", expectedMovementSpent: 0 } : { kind: "end-turn" }),
      } }) : await api("POST", "/api/table/advance", { token: host.token });
      if (action) assert.equal(action.status, 200, JSON.stringify(action.body));
      const copy = await restore();
      const prompt = copy.state.combat?.pendingReaction;
      assert.ok(prompt?.kind === "retaliation" && prompt.giantKiller, JSON.stringify(copy.state.combat?.pendingReaction));
      assert.equal(prompt.giantKiller.tookDamage, false);
      assert.equal(prompt.continuation?.kind, flow === "ordinary" ? "after-monster-attack"
        : flow === "spell" ? "after-monster-spell" : flow === "legendary" ? "after-legendary-attack" : "departure");
      const owner = await reclaim(copy, ranger.hero.name);
      if (flow === "spell") dice.length = 0;
      dice.push(0.85, 0);
      const hit = await react(owner, prompt.id, { response: "retaliate" });
      assert.equal(hit.status, 200, JSON.stringify(hit.body));
      const after = getCombat(copy.state.campaign.id)!;
      const hero = after.combatants.find(actor => actor.id === prompt.targetId)!;
      assert.equal(Boolean(hero.reactionSpent), ownTurn);
      assert.equal(hero.hp, ranger.hero.hp);
      assert.ok(after.combatants.find(actor => actor.id === prompt.attackerId)!.hp < source.hp);
      if (flow === "departure") assert.equal(hero.zoneId, "middle");
      assert.equal((await react(owner, prompt.id, { response: "retaliate" })).status, 409);
    });
  }

  it("restores Protection before rolling an attack after the first shield bearer passes", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const first = await join("Pip", "fighter", [], 0, undefined, "guard");
    const second = await join("Sol", "fighter", [], 0, undefined, "guard");
    const wizard = await join("Vale", "wizard", ["shield"]);
    const guards: Character[] = [];
    for (const owner of [first, second]) {
      const trained = await api("POST", `/api/table/characters/${owner.hero.id}/martial-training`, {
        token: owner.token, body: { kind: "style", style: "protection" },
      });
      assert.equal(trained.status, 200, JSON.stringify(trained.body));
      const hero = trained.body as Character;
      assert.equal(hero.supplies?.equipment?.shield, "shield");
      guards.push(hero);
    }
    const initiative = [0.6, 0.4, 0.2, 0.99];
    const combat = startCombat({ characters: [...guards, wizard.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    const ogre = combat.combatants[0];
    for (const actor of combat.combatants) actor.zoneId = ogre.zoneId;
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Attack dice must wait for the Protection decision."); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const pending = (await table(first.token)).combat!.pendingReaction!;
    assert.equal(pending.kind, "protection");
    assert.equal(pending.victimId, wizard.hero.id);
    assert.equal((await table(wizard.token)).combat!.pendingReaction, undefined);
    assert.equal((await react(host.token, pending.id, { response: "protection" })).status, 403);
    assert.equal((await react(host.token, pending.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Sol");
    const waiting = copy.state.combat!.pendingReaction!;
    const restoredPip = copy.state.characters.find(hero => hero.name === "Pip")!;
    const restoredSol = copy.state.characters.find(hero => hero.name === "Sol")!;
    const restoredVale = copy.state.characters.find(hero => hero.name === "Vale")!;
    assert.equal(waiting.kind, "protection");
    assert.equal(waiting.targetId, restoredSol.id);
    assert.equal(waiting.victimId, restoredVale.id);
    assert.deepEqual(waiting.passed, [restoredPip.id]);
    dice.push(0.99, 0);
    assert.equal((await react(owner, waiting.id, { response: "protection" })).status, 200);
    assert.equal((await react(owner, waiting.id, { response: "protection" })).status, 409);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.pendingShield, undefined);
    assert.equal(finished.combatants.find(actor => actor.id === restoredSol.id)?.reactionSpent, true);
    assert.ok(!finished.combatants.find(actor => actor.id === restoredPip.id)?.reactionSpent);
    assert.equal(finished.combatants.find(actor => actor.id === restoredVale.id)?.hp, wizard.hero.hp);
    assert.equal(dice.length, 0);
  });

  it("restores Protection and Cutting Words on the same monster spell attack without rerolling or spending two slots", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const fighter = await join("Sol", "fighter", [], 0, undefined, "guard");
    const bard = await join("Pip", "bard", [], 900);
    const guard = await api("POST", `/api/table/characters/${fighter.hero.id}/martial-training`, {
      token: fighter.token, body: { kind: "style", style: "protection" },
    });
    assert.equal(guard.status, 200);
    const lore = await api("POST", `/api/table/characters/${bard.hero.id}/supplies`, { token: bard.token, body: {
      kind: "lore-college", revision: characterSupplies(bard.hero).revision, skills: ["arcana", "history", "investigation"],
    } });
    assert.equal(lore.status, 200);
    const initiative = [0.6, 0.4, 0.99];
    const combat = startCombat({ characters: [guard.body as Character, lore.body as Character], monsters: [{ kind: "priest", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "The spell attack must wait for reaction choices."); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const copy = await restore();
    const protectedState = copy.state.combat!;
    const protection = protectedState.pendingReaction;
    assert.ok(protection?.kind === "protection" && protection.monsterSpell?.key === "guiding_bolt");
    const victim = protectedState.combatants.find(actor => actor.id === protection.victimId)!;
    const ac = combatArmorClass(protectedState, victim, protectedState.combatants[0]);
    const protector = await reclaim(copy, fighter.hero.name);
    const exactHit = (ac - 5 - 0.5) / 20;
    dice.push(0.95, exactHit);
    assert.equal((await react(protector, protection.id, { response: "protection" })).status, 200);
    const waiting = getCombat(copy.state.campaign.id)!.pendingReaction;
    assert.ok(waiting?.kind === "cutting-words" && waiting.monsterSpell?.key === "guiding_bolt");
    assert.equal(waiting.attack.mode, "disadvantage");
    assert.equal(waiting.attack.total, ac);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const reimported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(reimported.status, 201, JSON.stringify(reimported.body));
    const last = reimported.body as SessionResponse;
    const owner = await reclaim(last, bard.hero.name);
    const saved = last.state.combat?.pendingReaction;
    assert.ok(saved?.kind === "cutting-words");
    dice.push(0);
    assert.equal((await react(owner, saved.id, { response: "cutting-words" })).status, 200);
    const finished = getCombat(last.state.campaign.id)!;
    assert.equal(finished.combatants[0].monsterSlotsUsed?.reduce((total, used) => total + used, 0), 1);
    assert.equal(finished.combatants.find(actor => actor.id === saved.victimId)?.hp, victim.hp);
    assert.equal((await table(owner)).characters.find(hero => hero.name === bard.hero.name)?.supplies?.inspirationSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("restores a paladin's Protection against an opportunity attack and resumes the ally's move once", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const paladin = await join("Sol", "paladin", [], 300, undefined, "guard");
    const ally = await join("Vale", "wizard", ["shield"]);
    const trained = await api("POST", `/api/table/characters/${paladin.hero.id}/martial-training`, {
      token: paladin.token, body: { kind: "style", style: "protection" },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0.2];
    const combat = startCombat({ characters: [ally.hero, trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    for (const actor of combat.combatants) actor.zoneId = "enemy";
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Opportunity attack rolled before Protection."); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/combat/actions", { token: ally.token, body: {
      kind: "move", zoneId: "middle", expectedMovementSpent: 0, turnId: combatTurn(combat).id,
    } })).status, 200);
    const copy = await restore();
    const waiting = copy.state.combat!.pendingReaction!;
    assert.equal(waiting.kind, "protection");
    assert.equal(waiting.departure?.destination, "middle");
    assert.equal(copy.state.combat?.combatants[0].zoneId, "enemy");
    const owner = await reclaim(copy, "Sol");
    dice.push(0.99, 0);
    assert.equal((await react(owner, waiting.id, { response: "protection" })).status, 200);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.combatants[0].zoneId, "middle");
    assert.equal(finished.combatants[0].hp, ally.hero.hp);
    assert.equal(finished.turn?.movementSpent, 20);
    assert.equal(finished.combatants.find(actor => actor.name === "Ogre")?.reactionSpent, true);
    assert.equal(dice.length, 0);
  });

  it("restores Protection against a legendary attack without replaying the ally's turn ending", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const guard = await join("Sol", "fighter", [], 0, undefined, "guard");
    const ally = await join("Vale", "wizard", ["shield"]);
    const trained = await api("POST", `/api/table/characters/${guard.hero.id}/martial-training`, {
      token: guard.token, body: { kind: "style", style: "protection" },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0.2];
    const combat = startCombat({ characters: [ally.hero, trained.body as Character], monsters: [{ kind: "adult_black_dragon", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    for (const actor of combat.combatants) actor.zoneId = "party";
    combat.combatants[0].acidArrows = [1];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Only the end-of-turn acid rolls before Protection."); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/combat/actions", { token: ally.token, body: {
      kind: "end-turn", turnId: combatTurn(combat).id,
    } })).status, 200);
    const copy = await restore();
    const waiting = copy.state.combat!.pendingReaction!;
    assert.equal(waiting.kind, "protection");
    assert.equal(waiting.legendaryAttack, true);
    assert.equal(copy.state.combat?.combatants[0].hp, ally.hero.hp - 1);
    const owner = await reclaim(copy, "Sol");
    dice.push(0.99, 0);
    assert.equal((await react(owner, waiting.id, { response: "protection" })).status, 200);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.turnIndex, 1);
    assert.equal(finished.combatants[0].hp, ally.hero.hp - 1);
    assert.equal(finished.combatants[2].legendaryActionsSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("restores an ordinary monster attack after one Lore bard passes and lets the next bard cancel the hit", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const first = await join("Pip", "bard", [], 900);
    const second = await join("Sol", "bard", [], 900);
    const wizard = await join("Vale", "wizard", ["shield"], 900);
    const enroll = (player: typeof first, skills: string[]) => api("POST", `/api/table/characters/${player.hero.id}/supplies`, {
      token: player.token, body: { kind: "lore-college", revision: characterSupplies(player.hero).revision, skills },
    });
    assert.equal((await enroll(first, ["persuasion", "arcana", "history"])).status, 409);
    const bards: Character[] = [];
    for (const player of [first, second]) {
      const chosen = await enroll(player, ["arcana", "history", "investigation"]);
      assert.equal(chosen.status, 200);
      const hero = chosen.body as Character;
      for (const skill of ["arcana", "history", "investigation"] as const) assert.ok(hero.skills.includes(skill));
      bards.push(hero);
    }
    const initiative = [0.6, 0.4, 0.2, 0.99];
    const combat = startCombat({ characters: [...bards, wizard.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const ogre = combat.combatants[0];
    const victim = combat.combatants.find(actor => actor.id === wizard.hero.id)!;
    victim.zoneId = ogre.zoneId;
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [(victim.ac - 6 - 0.5) / 20];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected reroll or damage"); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const pending = (await table(first.token)).combat!.pendingReaction!;
    assert.equal(pending.kind, "cutting-words");
    assert.equal(pending.victimId, victim.id);
    assert.equal((await table(wizard.token)).combat!.pendingReaction, undefined);
    assert.equal((await react(host.token, pending.id, { response: "cutting-words" })).status, 403);
    assert.equal((await react(host.token, pending.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Sol");
    const waiting = copy.state.combat!.pendingReaction!;
    assert.equal(waiting.kind, "cutting-words");
    assert.deepEqual(waiting.attack, pending.attack);
    assert.deepEqual(waiting.passed, [copy.state.characters.find(hero => hero.name === "Pip")!.id]);
    dice.push(0.99);
    assert.equal((await react(owner, waiting.id, { response: "cutting-words" })).status, 200);
    assert.equal((await react(owner, waiting.id, { response: "cutting-words" })).status, 409);
    const after = await table(copy.token);
    const sol = after.characters.find(hero => hero.name === "Sol")!;
    assert.equal(sol.supplies?.inspirationSpent, 1);
    assert.equal(after.characters.find(hero => hero.name === "Pip")?.supplies?.inspirationSpent ?? 0, 0);
    assert.equal(after.characters.find(hero => hero.name === "Vale")?.hp, victim.hp);
    const stored = getCombat(copy.state.campaign.id)!;
    assert.equal(stored.combatants.find(actor => actor.id === sol.id)?.reactionSpent, true);
    assert.equal(stored.pendingShield, undefined);
    assert.equal(dice.length, 0);
  });

  it("casts a level 3 druid's terrain spell and preserves spent Natural Recovery across backups", async () => {
    const { host, join, restore, reclaim } = await reactionTable();
    const druid = await join("Vale", "druid", ["healing_word"], 900);
    const use = (token: string, hero: Character, body: object) => api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { revision: characterSupplies(hero).revision, ...body },
    });
    const choice = await use(druid.token, druid.hero, { kind: "land-circle", terrain: "coast", cantrip: "guidance" });
    assert.equal(choice.status, 200);
    const hero = choice.body as Character;
    assert.ok(!hero.preparedSpells.includes("misty_step"));
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()!, layout: encounterLayout("open-approach") });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = await api("POST", "/api/table/combat/actions", { token: druid.token, body: {
      kind: "area-spell", spell: "misty_step", slotLevel: 2, zoneId: "middle", turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const after = await table(druid.token);
    assert.equal(after.combat?.combatants.find(actor => actor.id === hero.id)?.zoneId, "middle");
    assert.equal(after.characters[0].slotsUsed[1], 1);
    saveCombat(host.state.campaign.id, null);
    const rest = { kind: "short-rest", recoverSlots: [0, 1], hitDice: 0 };
    const recovered = await use(druid.token, after.characters[0], rest);
    assert.equal(recovered.status, 200);
    assert.match((await table(druid.token)).messages.at(-1)?.content ?? "", /Natural Recovery restores 2 spell slot levels/);
    const copy = await restore();
    const seat = await reclaim(copy, "Vale");
    const restored = copy.state.characters[0];
    assert.equal(restored.supplies?.naturalRecoverySpent, true);
    assert.deepEqual(restored.supplies?.landCircle, { terrain: "coast", cantrip: "guidance" });
    assert.equal(restored.slotsUsed[1], 0);
    assert.equal((await use(seat, restored, rest)).status, 409);
    assert.equal((await table(seat)).play.progress.activityMinutes, 60);
  });

  it("shares one hour among level 3 heroes, preserving Song of Rest and individual recovery after import", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const bard = await join("Pip", "bard", [], 900);
    const fighter = await join("Ada", "fighter", [], 900);
    const monk = await join("Rio", "monk", [], 900);
    const { updateCharacter } = await import("../src/db");
    updateCharacter({ ...fighter.hero, hp: 1, supplies: { ...characterSupplies(fighter.hero), secondWindSpent: true } });
    updateCharacter({ ...monk.hero, supplies: { ...characterSupplies(monk.hero), kiSpent: 2 } });
    const rest = (token: string, hero: Character, body: object) => api("POST", `/api/table/characters/${hero.id}/supplies`, {
      token, body: { kind: "short-rest", revision: characterSupplies(hero).revision, hitDice: 0, ...body },
    });
    const initial = (await table(host.token)).play.progress;
    assert.equal((await rest(bard.token, bard.hero, { performSong: true, progressRevision: initial.revision })).status, 200);
    const started = await table(fighter.token);
    const window = shortRestWindow(started.messages.at(-1))!;
    assert.equal(window.song, true);
    assert.equal(started.play.progress.activityMinutes, 60);
    assert.equal((await rest(monk.token, monk.hero, { progressRevision: initial.revision })).status, 409);
    assert.equal((await rest(bard.token, fighter.hero, { joinRestId: window.id })).status, 403);
    assert.equal((await rest(monk.token, monk.hero, { joinRestId: window.id })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const ada = copy.state.characters.find(c => c.name === "Ada")!;
    const rio = copy.state.characters.find(c => c.name === "Rio")!;
    assert.equal(rio.supplies?.kiSpent, 0);
    assert.equal((await rest(copy.token, rio, { joinRestId: window.id })).status, 409);
    const rolls = [0.5, 0.99];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length, "extra healing die"); return rolls.shift()!; });
    const input = { joinRestId: window.id, hitDice: 1, progressRevision: window.progressRevision };
    const result = await rest(owner, ada, input);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const healed = result.body as Character;
    assert.equal(healed.hp, 1 + 6 + Math.floor((ada.abilities.con - 10) / 2) + 6);
    assert.equal(healed.supplies?.secondWindSpent, false);
    assert.equal(healed.supplies?.hitDiceSpent, 1);
    assert.equal((await rest(owner, healed, input)).status, 409);
    assert.equal((await table(owner)).play.progress.activityMinutes, 60);
    assert.equal(rolls.length, 0);
  });

  it("carries only remaining inspiration through backups, elapsed minutes and both encounter entry points", async () => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero } = await join("Ada", "fighter", []);
    const monsters = [{ kind: "ogre" as const, count: 1 }];
    const combat = startCombat({ characters: [hero], monsters });
    combat.round = 8;
    combat.combatants.find(actor => actor.id === hero.id)!.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const close = async (token: string) => {
      assert.equal((await api("POST", "/api/table/end-combat", { token })).status, 200);
      return (await settled(token)).characters[0].supplies?.carriedInspiration;
    };
    const advance = async (token: string, minutes: number) => {
      const revision = (await table(token)).play.progress.revision;
      assert.equal((await api("PATCH", "/api/table/progress", { token, body: { kind: "advance-time", revision, minutes } })).status, 200);
    };
    assert.equal((await close(host.token))?.rounds, 93);
    await advance(host.token, 9);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    assert.equal(copy.state.characters[0].supplies?.carriedInspiration?.rounds, 3);
    const start = async (token: string) => {
      assert.equal((await api("POST", "/api/table/combat/start", { token, body: {
        monsters, surprise: { heroIds: [], monsterIndices: [0] },
      } })).status, 200);
      return settled(token);
    };
    const live = await start(copy.token);
    assert.deepEqual(live.combat!.combatants.find(actor => actor.kind === "pc")?.inspiration, { sides: 8, expiresRound: 4 });
    assert.equal(live.characters[0].supplies?.carriedInspiration, undefined);
    const action = await api("POST", "/api/table/combat/actions", { token: owner, body: {
      kind: "search", turnId: combatTurn(live.combat!).id,
    } });
    assert.equal(action.status, 200, JSON.stringify(action.body));
    const id = (await table(owner)).combat!.pendingReaction!.id;
    assert.equal((await react(owner, id, { response: "inspire-check" })).status, 200);
    assert.equal(await close(copy.token), undefined);
    assert.equal((await start(copy.token)).combat!.combatants.find(actor => actor.kind === "pc")?.inspiration, undefined);

    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const state = await table(host.token);
    const context = createToolContext(state.campaign, state.players, state.characters, state.me, null);
    const tools = buildTools(context);
    const execution = { toolCallId: "carry", messages: [], context: {} };
    await tools.start_combat.execute!({ reason: "The gate guard attacks.", monsters, fixedRoster: true }, execution);
    assert.equal(context.combat?.combatants.find(actor => actor.kind === "pc")?.inspiration?.expiresRound, 4);
    const storedDie = () => context.party[0].supplies?.carriedInspiration;
    assert.equal(storedDie(), undefined);
    await tools.end_combat.execute!({ reason: "The guard retreats." }, execution);
    assert.equal(storedDie()?.rounds, 3);
    await advance(host.token, 1);
    assert.equal((await table(host.token)).characters[0].supplies?.carriedInspiration, undefined);
    assert.equal((await start(host.token)).combat!.combatants.find(actor => actor.kind === "pc")?.inspiration, undefined);
  });

  it("restores a chimera's Fire Breath through concentration and leaves only horns and claws", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const hero = await join("Ada", "cleric", ["guiding_bolt"], 48000);
    const dice = [0, 0.99];
    const combat = startCombat({ characters: [hero.hero], monsters: [{ kind: "chimera", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift()! });
    const [source, actor] = combat.combatants;
    actor.zoneId = source.zoneId;
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { getCombat, saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(...Array(7).fill(0.4), 0, 0.1);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected roll"); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const first = getCombat(host.state.campaign.id)!;
    const prompt = first.pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.monsterSave?.kind === "breath");
    assert.equal(prompt.reason, "Fire Breath");
    assert.equal(first.combatants[0].breathSpent, true);
    assert.equal(first.combatants[1].hp, actor.hp);
    const visible = (await table(hero.token)).combat!.pendingReaction;
    assert.ok(visible?.kind === "save" && visible.monsterSave?.kind === "breath");
    assert.deepEqual(visible.monsterSave.dice, []);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.monsterSave?.kind === "breath");
    assert.equal(held.monsterSave.aimId, saved().combatants[1].id);
    assert.deepEqual(held.monsterSave.dice, [Array(7).fill(4)]);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 409);
    const focus = saved().pendingReaction;
    assert.ok(focus?.kind === "save" && focus.monsterSave?.kind === "concentration");
    assert.equal(focus.dc, 14);
    assert.equal(saved().turn?.monsterAttacks, 1);
    assert.equal(saved().combatants[1].hp, actor.hp - 28);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    dice.push(0, 0);
    assert.equal((await react(restored.token, restored.state.combat!.pendingReaction!.id, { response: "pass" })).status, 200);
    const after = (await settled(restored.token)).combat!;
    assert.equal(after.turnIndex, 1);
    assert.equal(after.combatants[0].breathSpent, true);
    assert.equal(after.combatants[1].hp, actor.hp - 28);
    assert.equal(after.combatants[1].concentration, undefined);
    assert.equal(dice.length, 0);
  });

  it("restores a readied Sacred Flame before the save without charging the interrupted turn", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "cleric", ["guiding_bolt"], 0, ["sacred_flame"]);
    const ally = await join("Ren", "fighter", [], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("barricaded-approach"), rng: () => dice.shift()! });
    const target = combat.combatants[1];
    target.zoneId = "middle";
    target.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { ...body, turnId: combatTurn(combat).id } });
    assert.equal((await act({ kind: "ready-spell", spell: "sacred_flame", trigger: "The signal fires" })).status, 200);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const ready = getCombat(host.state.campaign.id)!.pendingReaction!;
    dice.push(0.5, 0);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const released = await react(caster.token, ready.id, { response: "ready-spell", targetId: target.id });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.playerBurst?.kind === "direct" && held.playerBurst.readied);
    assert.equal(held.inspired?.modifier, Math.floor((ally.hero.abilities.dex - 10) / 2));
    const turn = saved().turn?.id;
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[0].reactionSpent, true);
    assert.equal(saved().combatants[0].concentration, undefined);
    assert.equal(saved().combatants[1].hp, target.hp - 5);
    assert.equal(saved().turn?.id, turn);
    assert.equal(saved().turn?.action, null);
    assert.equal(dice.length, 0);
  });

  for (const readied of [false, true]) it(`restores ${readied ? "readied" : "on-turn"} Scorching Ray between concentration and later rays`, async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray"], 900);
    const ally = await join("Ren", readied ? "warlock" : "cleric", [readied ? "hellish_rebuke" : "guiding_bolt"], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift()! });
    const [, target, enemy] = combat.combatants;
    target.inspiration = { sides: 8, expiresRound: 101 };
    target.concentration = { id: "ward", spell: "expeditious_retreat", targetId: target.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { ...body, turnId: combatTurn(combat).id } });
    const targetIds = [target.id, enemy.id, enemy.id];
    if (readied) {
      assert.equal((await act({ kind: "ready-spell", spell: "scorching_ray", trigger: "The signal fires" })).status, 200);
      assert.equal((await act({ kind: "end-turn" })).status, 200);
      assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
        body: { targetId: caster.hero.id } })).status, 200);
    }
    dice.push(0.9, 0, 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Later rays must wait"); return dice.shift()!; });
    const cast = readied ? await react(caster.token, getCombat(host.state.campaign.id)!.pendingReaction!.id,
      { response: "ready-spell", targetIds }) : await act({ kind: "multi-spell", spell: "scorching_ray", slotLevel: 2, targetIds });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const view = (await table(ally.token)).combat!.pendingReaction;
    assert.ok(view?.kind === "save" && view.playerBurst?.kind === "focus" && !view.playerBurst.rays);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.playerBurst?.kind === "focus");
    const ogreId = saved().combatants[2].id;
    assert.deepEqual(held.playerBurst.rays?.targetIds, [saved().combatants[1].id, ogreId, ogreId]);
    const finish = [0.9, 0, 0, 0.9, 0, 0];
    if (!readied) dice.push(...finish);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    if (readied) {
      const rebuke = saved().pendingReaction;
      assert.ok(rebuke?.kind === "hellish-rebuke" && rebuke.continuation?.kind === "spell-rays");
      assert.deepEqual(rebuke.continuation.cast.targetIds, [ogreId, ogreId]);
      dice.push(...finish);
      assert.equal((await react(owner, rebuke.id, { response: "pass" })).status, 200);
    }
    assert.equal(saved().combatants[1].hp, target.hp - 2);
    assert.equal(saved().combatants[2].hp, enemy.hp - 4);
    assert.equal(saved().turnIndex, readied ? 1 : 0);
    assert.equal(saved().pendingReaction, undefined);
    assert.equal((await table(copy.token)).characters.find(c => c.name === "Ada")!.slotsUsed[1], 1);
    assert.equal(dice.length, 0);
  });

  for (const spell of ["harm", "disintegrate"] as const)
  it(`restores ${spell} before damage and concentration without bypassing survival effects`, async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", spell === "harm" ? "cleric" : "wizard", [spell], 85000);
    const ally = await join("Ren", "cleric", ["guiding_bolt"], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const target = combat.combatants[1];
    target.inspiration = { sides: 8, expiresRound: 101 };
    target.concentration = { id: "ward", spell: "shield_of_faith", targetId: target.id, saveModifier: 2, expiresRound: 10 };
    if (spell === "disintegrate") target.deathWardExpiresRound = 10;
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const count = spell === "harm" ? 14 : 10;
    dice.push(...Array(count).fill(0.99), 0);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unscheduled damage or save"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "spell", spell, targetId: target.id, slotLevel: 6, turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const view = (await table(ally.token)).combat!.pendingReaction;
    assert.ok(view?.kind === "save" && view.playerBurst?.kind === "direct");
    assert.deepEqual(view.playerBurst.dice, []);
    assert.equal((await react(caster.token, view.id, { response: "pass" })).status, 403);
    const exported = await api("GET", "/api/table/export", { token: host.token });
    const forged = exported.body as { combat: typeof combat };
    const changed = forged.combat.pendingReaction;
    assert.ok(changed?.kind === "save" && changed.playerBurst?.kind === "direct");
    changed.playerBurst.dice.pop();
    assert.equal((await api("POST", "/api/campaigns/import", { body: forged })).status, 400);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.playerBurst?.kind === "direct");
    assert.equal(held.playerBurst.targetId, saved().combatants[1].id);
    assert.deepEqual(held.playerBurst.dice, Array(count).fill(6));
    assert.equal(saved().combatants[1].hp, target.hp);
    dice.push(0);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 409);
    const focus = saved().pendingReaction;
    assert.ok(focus?.kind === "save" && focus.playerBurst?.kind === "focus");
    assert.equal(focus.dc, spell === "harm" ? Math.max(10, Math.floor((target.hp - 1) / 2)) : 50);
    assert.equal(saved().combatants[1].hp, 1);
    assert.equal(saved().combatants[1].maxHp, spell === "harm" ? 1 : target.maxHp);
    assert.equal(saved().combatants[1].deathWardExpiresRound, undefined);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    assert.equal((await react(restored.token, restored.state.combat!.pendingReaction!.id, { response: "pass" })).status, 200);
    const after = await table(restored.token);
    assert.equal(after.combat!.combatants[1].hp, 1);
    assert.equal(after.combat!.combatants[1].concentration, undefined);
    assert.equal(after.characters.find(c => c.name === "Ada")!.slotsUsed[5], 1);
    assert.equal(dice.length, 0);
  });

  it("restores Guiding Bolt after damage and before concentration, then offers the damage reaction once", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "cleric", ["guiding_bolt"], 900);
    const ally = await join("Ren", "warlock", ["hellish_rebuke"], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const target = combat.combatants[1];
    target.zoneId = "middle";
    target.inspiration = { sides: 8, expiresRound: 101 };
    target.concentration = { id: "swift", spell: "expeditious_retreat", targetId: target.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { ...body, turnId: combatTurn(combat).id } });
    dice.push(0.9);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected attack, damage or focus roll"); return dice.shift()!; });
    assert.equal((await act({ kind: "spell", spell: "guiding_bolt", targetId: target.id, slotLevel: 2 })).status, 200);
    const hit = getCombat(host.state.campaign.id)!.turn!.pendingAttack!;
    dice.push(0, 0, 0, 0, 0, 0.99);
    assert.equal((await act({ kind: "roll-attack-damage", id: hit.id })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const focus = saved().pendingReaction;
    assert.ok(focus?.kind === "save" && focus.playerBurst?.kind === "focus");
    assert.equal(saved().turn?.pendingAttack, undefined);
    assert.equal(saved().combatants[1].guidingLight?.sourceId, saved().combatants[0].id);
    assert.equal((await react(owner, focus.id, { response: "pass" })).status, 200);
    const rebuke = saved().pendingReaction;
    assert.equal(rebuke?.kind, "hellish-rebuke");
    assert.equal((await react(owner, rebuke.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[1].hp, target.hp - 5);
    assert.equal(saved().combatants[1].concentration?.spell, "expeditious_retreat");
    assert.equal(saved().pendingReaction, undefined);
    assert.equal((await table(copy.token)).characters.find(c => c.name === "Ada")!.slotsUsed[1], 1);
    assert.equal(dice.length, 0);
  });

  it("resumes Acid Splash with Resistance, shares one damage roll and awards victory on the last save", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile"], 0, ["acid_splash"]);
    const ally = await join("Ren", "cleric", ["guiding_bolt"]);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift()! });
    const [, target, ogre] = combat.combatants;
    ogre.hp = 1;
    target.zoneId = ogre.zoneId;
    target.concentration = { id: "ward", spell: "resistance", targetId: target.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.5, 0);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected damage or save roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "acid_splash", targetIds: [ogre.id, target.id], turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const prompt = saved().pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.playerBurst?.kind === "group" && !prompt.inspired);
    assert.equal(saved().turn?.action, "cantrip");
    dice.push(0, 0, 0.99); // Resistance, Dexterity, victory loot.
    const rolled = await react(owner, prompt.id, { response: "roll-save", useResistance: true });
    assert.equal(rolled.status, 200, JSON.stringify(rolled.body));
    const ended = await table(copy.token);
    assert.equal(ended.characters.find(c => c.name === "Ren")!.hp, target.hp - 4);
    assert.equal(ended.combat, null);
    assert.equal(ended.messages.flatMap(m => m.toolEvents).filter(e => e.name === "encounter_loot").length, 1);
    assert.equal(dice.length, 0);
  });

  it("restores Chain Lightning after the primary save without rerolling the jump or damage", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["chain_lightning"], 85000);
    const ally = await join("Ren", "fighter", [], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const [, target, primary] = combat.combatants;
    target.zoneId = "middle";
    target.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(...Array(10).fill(0.2), 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected jump roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "chain_lightning", slotLevel: 6, targetIds: [primary.id, target.id], turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const current = getCombat(host.state.campaign.id)!;
    assert.equal(current.combatants[2].hp, primary.hp);
    const view = (await table(ally.token)).combat!.pendingReaction;
    assert.ok(view?.kind === "save" && view.playerBurst?.kind === "group");
    assert.deepEqual(view.playerBurst.selected, []);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const prompt = saved().pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.playerBurst?.kind === "group");
    assert.equal(prompt.playerBurst.completed[0]?.natural, 1);
    assert.equal(prompt.playerBurst.selected[0], saved().combatants[2].id);
    assert.equal((await react(owner, prompt.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[2].hp, primary.hp - 20);
    assert.equal(saved().combatants[1].hp, target.hp - 10);
    assert.equal(dice.length, 0);
  });

  it("keeps Shield ahead of a player Magic Missile concentration choice across restoration", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile"]);
    const ally = await join("Ren", "wizard", ["shield"], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift()! });
    const target = combat.combatants[1];
    target.inspiration = { sides: 8, expiresRound: 101 };
    target.concentration = { id: "swift", spell: "expeditious_retreat", targetId: target.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected dart or focus roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "magic_missile", slotLevel: 1, targetIds: Array(3).fill(target.id), turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const shield = getCombat(host.state.campaign.id)!.pendingReaction;
    assert.equal(shield?.kind, "magic-missile-shield");
    dice.push(0, 0.5, 0.99, 0);
    assert.equal((await react(ally.token, shield.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const prompt = saved().pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.playerBurst?.kind === "focus");
    assert.equal(prompt.playerBurst.hits[0].damage, 11);
    assert.equal((await react(owner, prompt.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[1].hp, target.hp - 11);
    assert.equal(saved().combatants[1].concentration, undefined);
    assert.equal(saved().pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  it("restores Sculpt Spells while a level 3 Shatter waits for an exposed hero's save", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["shatter"], 900);
    const ally = await join("Ren", "fighter", [], 900);
    const other = await join("Kit", "fighter", [], 900);
    const original = await api("POST", `/api/table/characters/${wizard.hero.id}/supplies`, { token: wizard.token,
      body: { kind: "evocation-school", revision: characterSupplies(wizard.hero).revision } });
    assert.equal(original.status, 200);
    const hero = original.body as Character;
    const dice = [0.99, 0.65, 0.35, 0];
    const combat = startCombat({ characters: [hero, ally.hero, other.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const [source, protectedAlly, exposed, enemy] = combat.combatants;
    protectedAlly.zoneId = exposed.zoneId = enemy.zoneId = "middle";
    protectedAlly.inspiration = exposed.inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = (sculptedIds: string[]) => api("POST", "/api/table/combat/actions", { token: wizard.token, body: {
      kind: "area-spell", spell: "shatter", slotLevel: 2, zoneId: "middle", turnId: combatTurn(combat).id, sculptedIds,
    } });
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "unexpected save or damage roll"); return dice.shift()!; });
    assert.equal((await cast([source.id])).status, 409);
    assert.equal((await cast([protectedAlly.id, protectedAlly.id])).status, 409);
    assert.deepEqual((await table(wizard.token)).characters.find(c => c.id === hero.id)?.slotsUsed, hero.slotsUsed);
    dice.push(0.3, 0.3, 0.3, 0);
    assert.equal((await cast([protectedAlly.id])).status, 200);
    const view = await table(other.token);
    const prompt = view.combat!.pendingReaction!;
    assert.ok(prompt.kind === "save" && prompt.playerBurst?.kind === "burst");
    assert.equal(prompt.targetId, exposed.id);
    assert.equal(prompt.playerBurst.sculptedIds, undefined);
    assert.ok(!view.messages.some(message => message.toolEvents.some(event =>
      event.input && typeof event.input === "object" && "sculptedIds" in event.input)));
    const copy = await restore();
    const saved = copy.state.combat!.pendingReaction!;
    assert.ok(saved.kind === "save" && saved.playerBurst?.kind === "burst");
    assert.deepEqual(saved.playerBurst.sculptedIds, [copy.state.combat!.combatants[1].id]);
    const owner = await reclaim(copy, "Kit");
    dice.push(0);
    assert.equal((await react(owner, saved.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, saved.id, { response: "pass" })).status, 409);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.combatants[1].hp, protectedAlly.hp);
    assert.deepEqual(after.combatants[1].inspiration, protectedAlly.inspiration);
    assert.equal(after.combatants[2].hp, exposed.hp - 9);
    assert.equal(after.combatants[3].hp, enemy.hp - 9);
    assert.equal((await table(owner)).characters.find(c => c.name === "Ada")!.slotsUsed[1], 1);
    assert.equal(dice.length, 0);
  });

  it("restores an upcast player Fireball between saves, then between damage and concentration", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["fireball"], 48000);
    const first = await join("Ren", "warlock", ["hellish_rebuke"], 48000);
    const second = await join("Kit", "fighter", [], 6500);
    const dice = [0.99, 0.65, 0.35, 0];
    const combat = startCombat({ characters: [wizard.hero, first.hero, second.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const [source, ren, kit] = combat.combatants;
    ren.zoneId = kit.zoneId = "middle";
    ren.inspiration = kit.inspiration = { sides: 8, expiresRound: 101 };
    ren.concentration = { id: "swift", spell: "expeditious_retreat", targetId: ren.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(...Array(9).fill(0.4), 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected extra roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: wizard.token, body: {
      kind: "area-spell", spell: "fireball", slotLevel: 4, zoneId: "enemy", turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const current = () => getCombat(host.state.campaign.id)!;
    const prompt = current().pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.playerBurst?.kind === "burst");
    assert.equal(prompt.playerBurst.sourceId, source.id);
    assert.equal((await react(wizard.token, prompt.id, { response: "pass" })).status, 403);
    assert.equal((await react(first.token, prompt.id, { response: "pass" })).status, 200);
    const view = (await table(second.token)).combat!.pendingReaction;
    assert.ok(view?.kind === "save" && view.playerBurst?.kind === "burst");
    assert.deepEqual([view.playerBurst.targets, view.playerBurst.dice, view.playerBurst.completed], [[], [], []]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const forged = backup.body as { combat: typeof combat; characters: Character[] };
    const held = forged.combat.pendingReaction;
    assert.ok(held?.kind === "save" && held.playerBurst?.kind === "burst");
    assert.equal(held.playerBurst.completed[0]?.natural, 1);
    assert.deepEqual(held.playerBurst.dice, [Array(9).fill(3)]);
    held.playerBurst.dice[0][0] = 7;
    assert.equal((await api("POST", "/api/campaigns/import", { body: forged })).status, 400);
    held.playerBurst.dice[0][0] = 3;
    forged.characters.find(c => c.id === source.id)!.slotsUsed[3] = 0;
    assert.equal((await api("POST", "/api/campaigns/import", { body: forged })).status, 400);
    const copy = await restore();
    const owner = await reclaim(copy, "Kit");
    const saved = () => getCombat(copy.state.campaign.id)!;
    assert.equal(saved().combatants[1].hp, ren.hp);
    dice.push(0, 0);
    assert.equal((await react(owner, saved().pendingReaction!.id, { response: "pass" })).status, 200);
    const focus = saved().pendingReaction;
    assert.ok(focus?.kind === "save" && focus.playerBurst?.kind === "focus");
    assert.equal(focus.dc, 13);
    assert.equal(saved().combatants[1].hp, ren.hp - 27);
    assert.equal(saved().combatants[2].hp, kit.hp - 13);
    assert.equal(saved().combatants[3].hp, combat.combatants[3].hp - 27);
    const exported = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    const last = () => getCombat(restored.state.campaign.id)!;
    const id = last().pendingReaction!.id;
    assert.equal((await react(restored.token, id, { response: "pass" })).status, 200);
    assert.equal((await react(restored.token, id, { response: "pass" })).status, 409);
    const rebuke = last().pendingReaction;
    assert.ok(rebuke?.kind === "hellish-rebuke" && rebuke.attackerId === last().combatants[0].id);
    assert.equal((await react(restored.token, rebuke.id, { response: "pass" })).status, 200);
    assert.equal(last().combatants[1].concentration, undefined);
    assert.equal(last().combatants[1].hp, ren.hp - 27);
    assert.equal(last().turnIndex, 0);
    assert.equal(last().turn?.action, "leveled-spell");
    assert.equal((await table(restored.token)).characters.find(c => c.name === "Ada")!.slotsUsed[3], 1);
    assert.equal(dice.length, 0);
  });

  it("restores Cone of Cold between saves and concentration checks before both damage reactions", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const first = await join("Ada", "warlock", ["hellish_rebuke"], 48000);
    const second = await join("Ren", "warlock", ["hellish_rebuke"], 48000);
    const dice = [0.6, 0, 0.99];
    const combat = startCombat({ characters: [first.hero, second.hero], monsters: [{ kind: "mage", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    for (const actor of combat.combatants.slice(1)) {
      actor.inspiration = { sides: 8, expiresRound: 101 };
      actor.concentration = { id: `ward-${actor.id}`, spell: "expeditious_retreat", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    }
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const current = () => getCombat(host.state.campaign.id)!;
    dice.push(...Array(8).fill(0.4), 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected extra roll"); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const initial = current().pendingReaction;
    assert.ok(initial?.kind === "save" && initial.monsterSave?.kind === "area");
    assert.equal(initial.monsterSave.spell, "cone_of_cold");
    assert.equal(initial.targetId, first.hero.id);
    assert.equal((await react(second.token, initial.id, { response: "pass" })).status, 403);
    assert.equal((await react(first.token, initial.id, { response: "pass" })).status, 200);
    const pending = current().pendingReaction;
    assert.ok(pending?.kind === "save" && pending.monsterSave?.kind === "area");
    assert.equal(pending.monsterSave.completed[0]?.natural, 1);
    assert.deepEqual(pending.monsterSave.dice, [Array(8).fill(4)]);
    assert.equal(current().combatants[1].hp, first.hero.hp);
    const view = (await table(second.token)).combat!.pendingReaction;
    assert.ok(view?.kind === "save" && view.monsterSave?.kind === "area");
    assert.deepEqual([view.monsterSave.completed, view.monsterSave.dice, view.monsterSave.targets], [[], [], []]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const forged = backup.body as { combat: typeof combat };
    const prompt = forged.combat.pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.monsterSave?.kind === "area");
    prompt.monsterSave.targets.reverse();
    assert.equal((await api("POST", "/api/campaigns/import", { body: forged })).status, 400);
    const copy = await restore();
    const ren = await reclaim(copy, "Ren");
    const ada = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction!;
    assert.ok(held.kind === "save" && held.inspired?.natural === 20);
    dice.push(0, 0.99, 0.99);
    assert.equal((await react(ren, held.id, { response: "pass" })).status, 200);
    const focus = saved().pendingReaction!;
    assert.ok(focus.kind === "save" && focus.monsterSave?.kind === "concentration");
    assert.equal(focus.dc, 16);
    assert.equal((await react(ada, focus.id, { response: "inspire-save" })).status, 200);
    assert.equal((await react(ada, focus.id, { response: "pass" })).status, 409);
    const exported = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    const last = () => getCombat(restored.state.campaign.id)!;
    const other = last().pendingReaction!;
    assert.ok(other.kind === "save" && other.monsterSave?.kind === "concentration");
    assert.equal(other.dc, 10);
    assert.equal((await react(restored.token, other.id, { response: "pass" })).status, 200);
    for (const actor of last().combatants.slice(1)) {
      const reaction = last().pendingReaction!;
      assert.equal(reaction.kind, "hellish-rebuke");
      assert.equal(reaction.targetId, actor.id);
      assert.equal((await react(restored.token, reaction.id, { response: "pass" })).status, 200);
    }
    const after = last();
    assert.equal(after.turnIndex, 1);
    assert.equal(after.combatants[0].monsterSlotsUsed?.[4], 1);
    assert.equal(after.combatants[1].hp, first.hero.hp - 32);
    assert.equal(after.combatants[2].hp, second.hero.hp - 16);
    assert.equal(after.combatants[1].concentration, undefined);
    assert.equal(after.combatants[2].concentration?.spell, "expeditious_retreat");
    assert.equal(dice.length, 0);
  });

  for (const kind of ["acolyte", "ettin"] as const) it(`restores concentration after ${kind} damage without repeating the hit`, async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "cleric", ["guiding_bolt"], 48000);
    const dice = [0, 0.99];
    const combat = startCombat({ characters: [hero], monsters: [{ kind, count: 1 }],
      layout: encounterLayout(kind === "acolyte" ? "open-approach" : "close-quarters"), rng: () => dice.shift()! });
    const actor = combat.combatants[1];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const current = () => getCombat(host.state.campaign.id)!;
    dice.push(...(kind === "acolyte" ? [0.5, 0] : [0.9, 0, 0]), 0.1);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected extra roll"); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    if (kind === "acolyte") {
      const first = current().pendingReaction;
      assert.ok(first?.kind === "save" && first.monsterSave?.kind === "spell");
      assert.deepEqual(first.monsterSave.dice, [5]);
      assert.equal(current().combatants[1].hp, hero.hp);
      const view = (await table(token)).combat!.pendingReaction;
      assert.ok(view?.kind === "save" && view.monsterSave?.kind === "spell" && !view.monsterSave.dice.length);
      const backup = await api("GET", "/api/table/export", { token: host.token });
      const forged = backup.body as { combat: typeof combat };
      const prompt = forged.combat.pendingReaction;
      assert.ok(prompt?.kind === "save" && prompt.monsterSave?.kind === "spell");
      prompt.monsterSave.dice[0] = 9;
      assert.equal((await api("POST", "/api/campaigns/import", { body: forged })).status, 400);
      const restored = await restore();
      const copied = getCombat(restored.state.campaign.id)?.pendingReaction;
      assert.ok(copied?.kind === "save");
      assert.deepEqual(copied.monsterSave, { ...first.monsterSave, sourceId: getCombat(restored.state.campaign.id)!.combatants[0].id });
      assert.equal((await react(token, first.id, { response: "pass" })).status, 200);
      assert.equal((await react(token, first.id, { response: "pass" })).status, 409);
    }
    const hp = hero.hp - (kind === "acolyte" ? 5 : 7);
    assert.equal(current().combatants[1].hp, hp);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const focus = saved().pendingReaction!;
    assert.ok(focus.kind === "save" && focus.monsterSave?.kind === "concentration");
    assert.equal(focus.monsterSave.concentrationId, saved().combatants[1].concentration?.id);
    assert.equal(focus.monsterSave.next, kind === "acolyte" ? "spell" : "continue");
    assert.equal(focus.inspired?.natural, 3);
    assert.equal((await react(copy.token, focus.id, { response: "inspire-save" })).status, 403);
    dice.push(kind === "acolyte" ? 0 : 0.99);
    if (kind === "ettin") dice.push(0);
    assert.equal((await react(owner, focus.id, { response: "inspire-save" })).status, 200);
    await settled(owner);
    assert.equal((await react(owner, focus.id, { response: "pass" })).status, 409);
    assert.equal(saved().turnIndex, 1);
    assert.equal(saved().combatants[1].hp, hp);
    assert.equal(saved().combatants[1].inspiration, undefined);
    assert.equal(saved().combatants[1].concentration?.spell, kind === "acolyte" ? undefined : "shield_of_faith");
    assert.equal(dice.length, 0);
  });

  it("spends the last Indomitable on Sacred Flame before checking concentration", async (t) => {
    const { host, join, react } = await reactionTable();
    const { hero, token } = await join("Ada", "fighter", [], 48000);
    const dice = [0, 0.99, 0.5, 0, 0, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "acolyte", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const actor = combat.combatants[1];
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const first = getCombat(host.state.campaign.id)!.pendingReaction;
    assert.ok(first?.kind === "save" && first.failed && first.monsterSave?.kind === "spell");
    assert.equal((await react(token, first.id, { response: "reroll-save" })).status, 200);
    const after = await settled(token);
    assert.equal(after.combat?.pendingReaction, undefined);
    assert.equal(after.combat?.turnIndex, 1);
    assert.equal(after.combat?.combatants[1].hp, hero.hp - 5);
    assert.equal(after.combat?.combatants[1].concentration, undefined);
    assert.equal(after.characters[0].supplies?.indomitableSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("restores a monster's paid Hold Person after Resistance and inspiration, then hands off once", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "fighter", [], 48000);
    const dice = [0, 0.99];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const actor = combat.combatants[1];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "ward", spell: "resistance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await api("POST", "/api/table/advance", { token: host.token })).status, 200);
    const current = () => getCombat(host.state.campaign.id)!;
    const first = current().pendingReaction;
    assert.ok(first?.kind === "save" && first.initialSpell?.spell === "hold_person");
    assert.equal(first.dc, 11);
    assert.deepEqual(current().combatants[0].monsterSlotsUsed, [0, 1]);
    assert.equal((await react(host.token, first.id, { response: "roll-save", useResistance: true })).status, 403);
    dice.push(0, 0, 0);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected extra roll"); return dice.shift()!; });
    assert.equal((await react(token, first.id, { response: "roll-save", useResistance: true })).status, 200);
    const inspired = current().pendingReaction!;
    assert.ok(inspired.kind === "save" && inspired.inspired?.natural === 1);
    assert.equal((await react(token, inspired.id, { response: "inspire-save" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const failed = saved().pendingReaction!;
    assert.ok(failed.kind === "save" && failed.failed?.natural === 1);
    assert.equal(failed.initialSpell?.casterId, saved().combatants[0].id);
    assert.equal(failed.initialSpell?.targets[0].id, saved().combatants[1].id);
    assert.equal(saved().turnIndex, 0);
    assert.equal(saved().combatants[1].inspiration, undefined);
    assert.equal(saved().combatants[1].concentration, undefined);
    assert.equal((await react(copy.token, failed.id, { response: "reroll-save" })).status, 403);
    dice.push(0.99);
    assert.equal((await react(owner, failed.id, { response: "reroll-save" })).status, 200);
    await settled(owner);
    assert.equal((await react(owner, failed.id, { response: "reroll-save" })).status, 409);
    assert.equal(saved().turnIndex, 1);
    assert.equal(saved().round, 1);
    assert.equal(saved().pendingReaction, undefined);
    assert.deepEqual(saved().combatants[0].monsterSlotsUsed, [0, 1]);
    assert.equal(saved().combatants[0].concentration, undefined);
    assert.ok(!saved().combatants[1].spellConditions?.length);
    assert.equal((await table(owner)).characters[0].supplies?.indomitableSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("restores an upcast Hold Person between heroes and applies the completed saves together", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["hold_person"], 6500);
    const first = await join("Ren", "fighter", []);
    const second = await join("Kit", "fighter", []);
    const dice = [0.99, 0.65, 0.4, 0];
    const combat = startCombat({ characters: [caster.hero, first.hero, second.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    for (const target of combat.combatants.slice(1, 3)) target.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Only two saves"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "hold_person", slotLevel: 3, targetIds: [first.hero.id, second.hero.id], turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const pending = getCombat(host.state.campaign.id)!.pendingReaction!;
    assert.ok(pending.kind === "save" && pending.inspired?.natural === 1);
    assert.equal((await react(second.token, pending.id, { response: "pass" })).status, 403);
    assert.equal((await react(first.token, pending.id, { response: "pass" })).status, 200);
    const view = (await table(second.token)).combat!.pendingReaction!;
    assert.ok(view.kind === "save" && view.initialSpell);
    assert.deepEqual(view.initialSpell.targets.map(t => t.id), [second.hero.id]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const changed = backup.body as { combat: typeof combat };
    const forged = changed.combat.pendingReaction!;
    assert.ok(forged.kind === "save" && forged.initialSpell?.targets[0].roll);
    forged.initialSpell.targets[0].roll.total += 10;
    assert.equal((await api("POST", "/api/campaigns/import", { body: changed })).status, 400);
    const copy = await restore();
    const owner = await reclaim(copy, "Kit");
    const state = () => getCombat(copy.state.campaign.id)!;
    const held = state().pendingReaction!;
    assert.ok(held.kind === "save" && held.inspired?.natural === 20);
    assert.equal(held.initialSpell?.targets[0].roll?.natural, 1);
    assert.ok(!state().combatants[1].spellConditions?.length);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 409);
    const [source, paralyzed, free] = state().combatants;
    assert.equal(source.concentration?.slotLevel, 3);
    assert.equal(source.concentration?.targetId, paralyzed.id);
    assert.equal(paralyzed.spellConditions?.[0].concentrationId, source.concentration?.id);
    assert.equal(paralyzed.spellConditions?.[0].slotLevel, 3);
    assert.equal(paralyzed.spellConditions?.[0].dc, held.dc);
    assert.ok(!free.spellConditions?.length);
    assert.equal(state().turnIndex, 0);
    assert.equal(copy.state.characters.find(c => c.name === "Ada")!.slotsUsed[2], 1);
    assert.equal(dice.length, 0);
  });

  it("restores Grease between targets without recasting or revisiting the first save", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["grease"]);
    const ally = await join("Ren", "fighter", []);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    for (const actor of combat.combatants.slice(0, 2)) actor.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Only two saves"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "area-spell", spell: "grease", zoneId: combat.combatants[0].zoneId, turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const first = getCombat(host.state.campaign.id)!.pendingReaction!;
    assert.ok(first.kind === "save" && first.grease?.trigger === "cast" && first.inspired?.natural === 1);
    assert.equal((await react(caster.token, first.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const state = () => getCombat(copy.state.campaign.id)!;
    const second = state().pendingReaction!;
    assert.ok(second.kind === "save" && second.inspired?.natural === 20);
    assert.equal(second.targetId, state().combatants[1].id);
    assert.equal((await react(copy.token, second.id, { response: "inspire-save" })).status, 403);
    assert.equal((await react(owner, second.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, second.id, { response: "pass" })).status, 409);
    assert.equal(state().pendingReaction, undefined);
    assert.equal(state().turnIndex, 0);
    assert.equal(state().spellAreas?.length, 1);
    assert.ok(state().combatants[0].conditions.includes("prone"));
    assert.ok(!state().combatants[1].conditions.includes("prone"));
    assert.equal(copy.state.characters.find(hero => hero.name === "Ada")!.slotsUsed[0], 1);
    assert.equal(dice.length, 0);
  });

  it("resumes an ending swarm and the next hero's opening beam without repeating acid or advancing twice", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const first = await join("Ada", "fighter", [], 6500);
    const second = await join("Ren", "fighter", [], 6500);
    const swarm = await join("Kit", "cleric", ["insect_plague"], 48000);
    const beam = await join("Sol", "druid", ["moonbeam"], 6500);
    const dice = [0.99, 0.75, 0.5, 0.3, 0];
    const combat = startCombat({ characters: [first.hero, second.hero, swarm.hero, beam.hero],
      monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("open-approach"), rng: () => dice.shift()! });
    const [ending, starting, priest, druid] = combat.combatants;
    ending.inspiration = { sides: 8, expiresRound: 101 };
    starting.inspiration = { sides: 8, expiresRound: 101 };
    ending.acidArrows = [1];
    starting.zoneId = "middle";
    priest.concentration = { id: "swarm", spell: "insect_plague", targetId: priest.id, expiresRound: 10, saveModifier: 2 };
    druid.concentration = { id: "beam", spell: "moonbeam", targetId: druid.id, expiresRound: 10, saveModifier: 2 };
    combat.spellAreas = [
      { spell: "insect_plague", originId: "party", zoneIds: ["exit", "party", "middle"], sourceId: priest.id,
        concentrationId: "swarm", dc: 15, expiresRound: 10, slotLevel: 5 },
      { spell: "moonbeam", originId: "middle", zoneIds: ["middle"], sourceId: druid.id,
        concentrationId: "beam", dc: 13, expiresRound: 10, slotLevel: 2 },
    ];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0, 0, 0, 0, 0, 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const end = await api("POST", "/api/table/combat/actions", { token: first.token, body: {
      kind: "end-turn", turnId: combatTurn(combat).id,
    } });
    assert.equal(end.status, 200);
    const swarmSave = getCombat(host.state.campaign.id)!.pendingReaction;
    assert.ok(swarmSave?.kind === "save" && swarmSave.hazard?.phase.trigger === "end");
    assert.equal((await react(first.token, swarmSave.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.hazard?.phase.trigger === "start" && held.inspired?.natural === 20);
    assert.equal(saved().combatants[0].hp, ending.hp - 5);
    assert.equal(saved().combatants[1].hp, starting.hp);
    const turn = saved().turn?.id;
    dice.push(0.5, 0.5);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 200);
    assert.equal(saved().turnIndex, 1);
    assert.equal(saved().turn?.id, turn);
    assert.equal(saved().combatants[0].hp, ending.hp - 5);
    assert.equal(saved().combatants[1].hp, starting.hp - 6);
    assert.equal(saved().pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  it("resumes a paid Moonbeam crossing through concentration and Web without replaying earlier hazards", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const mover = await join("Ada", "cleric", ["guiding_bolt"], 6500);
    const beam = await join("Ren", "druid", ["moonbeam"], 6500);
    const web = await join("Kit", "wizard", ["web"], 6500);
    const dice = [0.99, 0.6, 0.3, 0];
    const layout = encounterLayout("open-approach");
    layout.paths.find(path => path.to === "middle")!.feet = 15;
    const combat = startCombat({ characters: [mover.hero, beam.hero, web.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: () => dice.shift()! });
    const actor = combat.combatants[0];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    combat.spellAreas = (["moonbeam", "web"] as const).map((spell, i) => {
      const source = combat.combatants[i + 1];
      source.concentration = { id: spell, spell, targetId: source.id, expiresRound: 10, saveModifier: 2 };
      return { spell, originId: "middle", zoneIds: ["middle"], sourceId: source.id, concentrationId: spell,
        dc: 15, expiresRound: 10, slotLevel: 2 };
    });
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0, 0.5, 0.5, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Duplicate save or damage"); return dice.shift()!; });
    const move = await api("POST", "/api/table/combat/actions", { token: mover.token, body: {
      kind: "move", zoneId: "middle", expectedMovementSpent: 0, turnId: combatTurn(combat).id,
    } });
    assert.equal(move.status, 200, JSON.stringify(move.body));
    const current = () => getCombat(host.state.campaign.id)!;
    const entry = current().pendingReaction;
    assert.ok(entry?.kind === "save" && entry.hazard?.phase.trigger === "entry");
    assert.equal(entry.reason, "Moonbeam");
    assert.equal(current().turn?.movementSpent, 30);
    assert.equal(current().combatants[0].hp, actor.hp);
    assert.equal((await react(mover.token, entry.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const focus = saved().pendingReaction!;
    assert.ok(focus.kind === "save" && focus.hazard?.focus);
    assert.equal(focus.hazard.focus.damage, 12);
    assert.equal(focus.hazard.hits[0].sourceId, saved().combatants[1].id);
    assert.equal(focus.hazard.focus.concentrationId, saved().combatants[0].concentration?.id);
    dice.push(0);
    assert.equal((await react(owner, focus.id, { response: "pass" })).status, 200);
    const trap = saved().pendingReaction!;
    assert.ok(trap.kind === "save" && trap.hazard?.index === 1);
    assert.equal(trap.reason, "Web");
    assert.equal((await react(owner, trap.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, trap.id, { response: "pass" })).status, 409);
    const after = saved();
    assert.equal(after.turn?.movementSpent, 30);
    assert.equal(after.turn?.hazardEntries?.length, 2);
    assert.equal(after.combatants[0].hp, actor.hp - 12);
    assert.equal(after.combatants[0].concentration?.spell, "shield_of_faith");
    assert.ok(after.combatants[0].spellConditions?.some(effect => effect.spell === "web"));
    assert.equal(dice.length, 0);
  });

  it("restores a paid Grease crossing and resolves a separate end save before poison and acid", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "fighter", []);
    const ally = await join("Ren", "wizard", ["grease"]);
    const dice = [0.99, 0.5, 0];
    const layout = encounterLayout("open-approach");
    layout.paths.find(path => path.to === "middle")!.feet = 10;
    const combat = startCombat({ characters: [hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: () => dice.shift()! });
    const actor = combat.combatants[0];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.repeatingPoison = { dc: 10, saveModifier: 1, expiresRound: 9 };
    actor.acidArrows = [1];
    combat.spellAreas = [{ spell: "grease", originId: "middle", zoneIds: ["middle"], sourceId: ally.hero.id,
      dc: 15, expiresRound: 10, slotLevel: 1 }];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "No duplicate saves or damage"); return dice.shift()!; });
    const move = await api("POST", "/api/table/combat/actions", { token, body: {
      kind: "move", zoneId: "middle", expectedMovementSpent: 0, turnId: combatTurn(combat).id,
    } });
    assert.equal(move.status, 200, JSON.stringify(move.body));
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const state = () => getCombat(copy.state.campaign.id)!;
    const entry = state().pendingReaction!;
    assert.ok(entry.kind === "save" && entry.grease?.trigger === "entry" && entry.inspired?.natural === 20);
    assert.equal(state().turn?.movementSpent, 20);
    assert.equal((await react(owner, entry.id, { response: "pass" })).status, 200);
    assert.equal(state().turn?.movementSpent, 20);
    assert.equal(state().combatants[0].zoneId, "middle");
    dice.push(0);
    assert.equal((await api("POST", "/api/table/combat/actions", { token: owner, body: {
      kind: "end-turn", turnId: combatTurn(state()).id,
    } })).status, 200);
    const end = state().pendingReaction!;
    assert.ok(end.kind === "save" && end.grease?.trigger === "end");
    dice.push(0.99);
    assert.equal((await react(owner, end.id, { response: "pass" })).status, 200);
    assert.ok(state().combatants[0].conditions.includes("prone"));
    const poison = state().pendingReaction!;
    assert.ok(poison.kind === "save" && poison.endTurn?.key === "poison");
    assert.equal(state().combatants[0].hp, hero.hp);
    dice.push(0, 0);
    assert.equal((await react(owner, poison.id, { response: "inspire-save" })).status, 200);
    assert.equal(state().turnIndex, 1);
    assert.equal(state().combatants[0].hp, hero.hp - 1);
    assert.equal(dice.length, 0);
  });

  it("restores end-turn spell, poison and monster saves before delayed damage and initiative", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "fighter", [], 48000);
    const ally = await join("Ren", "cleric", ["guiding_bolt"]);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift()! });
    const [actor, caster] = combat.combatants;
    actor.spellConditions = [{ spell: "blindness_deafness", sourceId: caster.id, condition: "blinded", expiresRound: 11, dc: 14, saveModifier: 2 }];
    actor.repeatingPoison = { dc: 15, saveModifier: 1, expiresRound: 8 };
    actor.monsterAilments = [{ effect: "cockatrice_bite", condition: "restrained", dc: 11, saveModifier: 2, expiresRound: 10 }];
    actor.acidArrows = [1];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    caster.concentration = { id: "help", spell: "resistance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { getCombat, saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const current = () => getCombat(host.state.campaign.id)!;
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "No other rolls before the next decision"); return dice.shift()!; });
    const end = () => api("POST", "/api/table/combat/actions", { token, body: { kind: "end-turn", turnId: combatTurn(combat).id } });
    assert.equal((await end()).status, 200);
    const first = current().pendingReaction!;
    assert.equal(first.kind, "save");
    assert.equal(first.endTurn?.key, "0:blindness_deafness");
    assert.equal((await end()).status, 409);
    assert.equal((await react(host.token, first.id, { response: "roll-save", useResistance: true })).status, 403);
    dice.push(0.99, 0.4);
    assert.equal((await react(token, first.id, { response: "roll-save", useResistance: true })).status, 200);
    const held = current().pendingReaction!;
    assert.ok(held.kind === "save" && held.inspired?.total === 15);
    dice.push(0.35);
    assert.equal((await react(host.token, held.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const poison = saved().pendingReaction!;
    assert.equal(poison.kind, "save");
    assert.equal(poison.inspired?.natural, 8);
    assert.equal(poison.endTurn?.completed[0].total, 15);
    assert.equal(poison.endTurn?.key, "poison");
    assert.equal(saved().combatants[1].concentration, undefined);
    assert.equal((await react(copy.token, poison.id, { response: "inspire-save" })).status, 403);
    dice.push(0.99, 0);
    assert.equal((await react(owner, poison.id, { response: "inspire-save" })).status, 200);
    const bite = saved().pendingReaction!;
    assert.ok(bite.kind === "save" && bite.failed?.natural === 1);
    assert.equal(bite.endTurn?.key, "cockatrice_bite");
    assert.equal(bite.endTurn?.completed.length, 2);
    assert.equal(saved().combatants[0].hp, hero.hp);
    assert.equal(saved().turnIndex, 0);
    assert.equal((await react(owner, poison.id, { response: "inspire-save" })).status, 409);
    dice.push(0.99, 0);
    assert.equal((await react(owner, bite.id, { response: "reroll-save" })).status, 200);
    assert.equal((await react(owner, bite.id, { response: "pass" })).status, 409);
    const after = saved();
    assert.equal(after.turnIndex, 1);
    assert.equal(after.combatants[0].hp, hero.hp - 1);
    assert.equal(after.combatants[0].acidArrows, undefined);
    assert.ok(!after.combatants[0].spellConditions?.length);
    assert.ok(!after.combatants[0].monsterAilments?.length);
    assert.equal(after.combatants[0].repeatingPoison, undefined);
    assert.equal(after.combatants[0].inspiration, undefined);
    assert.equal((await table(owner)).characters.find(entry => entry.name === "Ada")?.supplies?.indomitableSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("resumes a dance save through Resistance, inspiration and Indomitable without repeating the action", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "fighter", [], 48000);
    const caster = await join("Ren", "wizard", ["magic_missile"]);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hero, caster.hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift()! });
    const [actor, mage] = combat.combatants;
    actor.inspiration = { sides: 6, expiresRound: 101 };
    actor.concentration = { id: "help", spell: "resistance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    mage.concentration = { id: "dance", spell: "irresistible_dance", targetId: actor.id, expiresRound: 11, saveModifier: 2 };
    actor.spellConditions = [{ spell: "irresistible_dance", condition: "dancing", sourceId: mage.id, concentrationId: "dance", dc: 15 }];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected roll"); return dice.shift()!; });
    const attempt = () => api("POST", "/api/table/combat/actions", { token, body: {
      kind: "escape-dance", turnId: combatTurn(combat).id,
    } });
    assert.equal((await attempt()).status, 200);
    const current = () => getCombat(host.state.campaign.id)!;
    const first = current().pendingReaction!;
    assert.equal(current().turn?.action, "other");
    const roll = { response: "roll-save", useResistance: true };
    assert.equal((await react(host.token, first.id, roll)).status, 403);
    dice.push(0.99, 0);
    assert.equal((await react(token, first.id, roll)).status, 200);
    const inspired = current().pendingReaction!;
    assert.ok(inspired.kind === "save" && inspired.inspired?.natural === 1);
    assert.equal(current().combatants[0].concentration, undefined);
    dice.push(0);
    assert.equal((await react(token, inspired.id, { response: "inspire-save" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const held = copy.state.combat!.pendingReaction!;
    assert.ok(held.kind === "save" && held.failed?.dc === 15);
    assert.notEqual(held.danceConcentrationId, "dance");
    assert.equal(held.danceConcentrationId, copy.state.combat!.combatants[1].concentration?.id);
    assert.equal(held.failed.modifier, inspired.inspired.modifier + 1);
    assert.equal(copy.state.combat!.combatants[0].inspiration, undefined);
    assert.equal(copy.state.combat!.combatants[0].spellConditions?.[0].condition, "dancing");
    dice.push(0.99);
    assert.equal((await react(owner, held.id, { response: "reroll-save" })).status, 200);
    assert.equal((await react(owner, held.id, { response: "reroll-save" })).status, 409);
    const after = getCombat(copy.state.campaign.id)!;
    assert.ok(!after.combatants[0].spellConditions?.length);
    assert.equal(after.combatants[1].concentration, undefined);
    assert.equal(after.turn?.action, "other");
    assert.equal((await react(host.token, current().pendingReaction!.id, { response: "pass" })).status, 200);
    assert.equal(current().combatants[0].spellConditions?.[0].condition, "dancing");
    assert.equal((await attempt()).status, 409);
    assert.equal(dice.length, 0);
  });

  it("restores a guided Maze check before spending inspiration or returning from the maze", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "cleric", ["guiding_bolt"]);
    const caster = await join("Ren", "wizard", ["magic_missile"]);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hero, caster.hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift()! });
    const [actor, mage] = combat.combatants;
    actor.inspiration = { sides: 12, expiresRound: 101 };
    actor.concentration = { id: "help", spell: "guidance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    mage.concentration = { id: "maze", spell: "maze", targetId: actor.id, expiresRound: 101, saveModifier: 2 };
    actor.spellConditions = [{ spell: "maze", condition: "banished", sourceId: mage.id, concentrationId: "maze" }];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.99, 0.45);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const action = await api("POST", "/api/table/combat/actions", { token, body: {
      kind: "escape-maze", useGuidance: true, turnId: combatTurn(combat).id,
    } });
    assert.equal(action.status, 200, JSON.stringify(action.body));
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const prompt = copy.state.combat!.pendingReaction!;
    assert.equal(prompt.kind, "spell-check-inspiration");
    assert.equal(prompt.roll.natural, 10);
    assert.equal(prompt.guidanceBonus, 4);
    assert.equal(copy.state.combat!.combatants[0].concentration, undefined);
    const spend = { response: "inspire-check" };
    assert.equal((await react(copy.token, prompt.id, spend)).status, 403);
    dice.push(0.99);
    assert.equal((await react(owner, prompt.id, spend)).status, 200);
    assert.equal((await react(owner, prompt.id, spend)).status, 409);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.turn?.action, "other");
    assert.equal(after.combatants[0].inspiration, undefined);
    assert.ok(!after.combatants[0].spellConditions?.length);
    assert.equal(after.combatants[1].concentration, undefined);
    assert.equal((await react(host.token, getCombat(host.state.campaign.id)!.pendingReaction!.id, { response: "pass" })).status, 200);
    const passed = getCombat(host.state.campaign.id)!;
    assert.equal(passed.combatants[0].inspiration?.sides, 12);
    assert.equal(passed.combatants[0].spellConditions?.[0].spell, "maze");
    assert.equal(dice.length, 0);
  });

  it("restores a shove before opposition and applies the push, attack cost and Spike Growth just once", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const druid = await join("Ada", "druid", ["spike_growth"], 900);
    const fighter = await join("Ren", "fighter", [], 6500);
    const dice = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [druid.hero, fighter.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift() ?? 0 });
    const [, actor, ogre] = combat.combatants;
    ogre.zoneId = "middle";
    actor.inspiration = { sides: 8, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId, ...input },
    });
    const first = combatTurn(combat).id;
    assert.equal((await act(druid.token, first, { kind: "area-spell", spell: "spike_growth", zoneId: "enemy", slotLevel: 2 })).status, 200);
    assert.equal((await act(druid.token, first, { kind: "end-turn" })).status, 200);
    const turn = combatTurn((await table(fighter.token)).combat!).id;
    const shove = { kind: "shove", targetId: ogre.id, zoneId: "enemy" };
    dice.push(0.35);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected opposition, damage or reroll"); return dice.shift()!; });
    assert.equal((await act(fighter.token, turn, shove)).status, 200);
    assert.equal((await act(fighter.token, turn, shove)).status, 409);
    const held = getCombat(host.state.campaign.id)!;
    assert.equal(held.combatants[2].zoneId, "middle");
    assert.equal(held.combatants[2].hp, ogre.hp);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = copy.state.combat!;
    const prompt = saved.pendingReaction!;
    assert.equal(prompt.kind, "maneuver-inspiration");
    assert.equal(prompt.roll.natural, 8);
    assert.deepEqual(prompt.attempt, { kind: "shove", zoneId: "enemy" });
    assert.equal(prompt.attackerId, saved.combatants[2].id);
    const spend = { response: "inspire-check" };
    assert.equal((await react(copy.token, prompt.id, spend)).status, 403);
    assert.equal((await react(owner, prompt.id, { response: "inspire-save" })).status, 409);
    dice.push(0.99, 0.5, 0, 0);
    assert.equal((await react(owner, prompt.id, spend)).status, 200);
    assert.equal((await react(owner, prompt.id, spend)).status, 409);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.combatants[1].inspiration, undefined);
    assert.ok(!after.combatants[1].reactionSpent);
    assert.equal(after.turn?.weaponAttacks, 1);
    assert.equal(after.combatants[2].zoneId, "enemy");
    assert.equal(after.combatants[2].hp, ogre.hp - 2);
    dice.push(0.99);
    assert.equal((await react(host.token, held.pendingReaction!.id, { response: "pass" })).status, 200);
    const passed = getCombat(host.state.campaign.id)!;
    assert.equal(passed.combatants[2].zoneId, "middle");
    assert.equal(passed.combatants[1].inspiration?.sides, 8);
    assert.equal(passed.turn?.weaponAttacks, 1);
    assert.equal(dice.length, 0);
  });

  it("keeps the die on Grapple and restores the holder's defense on the monster's turn", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Ada", "monk", []);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "wolf", count: 1 }], rng: () => dice.shift() ?? 0 });
    combat.combatants[0].inspiration = { sides: 12, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Do not reroll the holder or pre-roll the wolf"); return dice.shift()!; });
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token, body: { ...input, turnId: combatTurn(combat).id } });
    dice.push(0.95);
    assert.equal((await act({ kind: "grapple", targetId: combat.combatants[1].id })).status, 200);
    const first = (await table(token)).combat!.pendingReaction!;
    assert.equal(first.kind, "maneuver-inspiration");
    dice.push(0);
    assert.equal((await react(token, first.id, { response: "pass" })).status, 200);
    dice.push(0.25);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const defense = (await settled(token)).combat!.pendingReaction!;
    assert.equal(defense.kind, "maneuver-inspiration");
    assert.equal(defense.attempt.kind, "hold-grapple");
    assert.equal(defense.roll.natural, 6);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const held = copy.state.combat!.pendingReaction!;
    assert.equal(held.kind, "maneuver-inspiration");
    assert.deepEqual(held.roll, defense.roll);
    assert.equal(held.attackerId, copy.state.combat!.combatants[1].id);
    dice.push(0.99, 0.5);
    assert.equal((await react(owner, held.id, { response: "inspire-check" })).status, 200);
    const after = (await settled(owner)).combat!;
    assert.equal(after.round, 2);
    assert.equal(after.turnIndex, 0);
    assert.equal(after.combatants[1].grapple?.sourceId, after.combatants[0].id);
    assert.equal(after.combatants[0].inspiration, undefined);
    assert.equal((await react(owner, held.id, { response: "pass" })).status, 409);
    dice.push(0.5);
    assert.equal((await react(host.token, defense.id, { response: "pass" })).status, 200);
    const passed = (await settled(token)).combat!;
    assert.equal(passed.combatants[1].grapple, undefined);
    assert.equal(passed.combatants[0].inspiration?.sides, 12);
    assert.equal(dice.length, 0);
  });

  it("remaps a guided escape and spends the inspired action without rerolling Acrobatics", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const { token, hero } = await join("Ada", "cleric", ["guiding_bolt"]);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "giant_constrictor_snake", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const [actor, snake] = combat.combatants;
    actor.conditions.push("grappled");
    actor.grapple = { sourceId: snake.id, escapeDc: 16, reach: 5, restrains: true, slowsMovement: false };
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "escape", spell: "guidance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.99, 0.35);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/combat/actions", { token, body: {
      kind: "escape-grapple", skill: "acrobatics", turnId: combatTurn(combat).id, useGuidance: true,
    } })).status, 200);
    const copy = await restore();
    const saved = copy.state.combat!;
    const prompt = saved.pendingReaction!;
    assert.equal(prompt.kind, "maneuver-inspiration");
    assert.equal(prompt.roll.natural, 8);
    assert.equal(prompt.guidanceBonus, 4);
    assert.equal(saved.combatants[0].concentration, undefined);
    assert.equal(prompt.attackerId, saved.combatants[0].grapple?.sourceId);
    const owner = await reclaim(copy, "Ada");
    dice.push(0.99);
    assert.equal((await react(owner, prompt.id, { response: "inspire-check" })).status, 200);
    const after = (await table(owner)).combat!;
    assert.equal(after.combatants[0].grapple, undefined);
    assert.equal(after.combatants[0].inspiration, undefined);
    assert.equal(after.turn?.action, "other");
    assert.equal(dice.length, 0);
  });

  for (const starter of ["host", "owner"]) it(`restores the ${starter}'s death save before inspiration and advances once`, async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { token, hero } = await join("Rio", "fighter", []);
    const ally = await join("Ada", "monk", []);
    const fallen: Character = { ...hero, hp: 0, life: { status: "dying", successes: 1, failures: 1 } };
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [fallen, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(fallen);
    saveCombat(host.state.campaign.id, combat);
    const rolls = [0.3, 0.5];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length, "unexpected reroll"); return rolls.shift()!; });
    const advance = () => api("POST", "/api/table/advance", { token: host.token });
    const roll = () => api("POST", "/api/table/combat/actions", { token, body: { kind: "death-save", turnId: combatTurn(combat).id } });
    assert.equal((await (starter === "host" ? advance() : roll())).status, 200);
    assert.equal((await advance()).status, 409);
    assert.equal((await roll()).status, 409);
    const original = (await table(token)).combat!.pendingReaction!;
    assert.equal(original.kind, "death-save-inspiration");
    assert.equal(original.roll.natural, 7);
    const copy = await restore();
    const owner = await reclaim(copy, "Rio");
    const prompt = copy.state.combat!.pendingReaction!;
    assert.equal(prompt.kind, "death-save-inspiration");
    assert.deepEqual(prompt.roll, original.roll);
    assert.deepEqual(copy.state.combat!.combatants[0].life, fallen.life);
    const spend = { response: "inspire-save" };
    assert.equal((await react(copy.token, prompt.id, spend)).status, 403);
    assert.equal((await react(owner, prompt.id, spend)).status, 200);
    assert.equal((await react(owner, prompt.id, spend)).status, 409);
    const after = await table(owner);
    assert.equal(after.combat?.turnIndex, 1);
    assert.equal(after.combat?.combatants[0].inspiration, undefined);
    assert.deepEqual(after.characters.find(h => h.name === "Rio")?.life, { status: "dying", successes: 2, failures: 1 });
    assert.equal(after.messages.flatMap(m => m.toolEvents).filter(event => event.name === "death_save").length, 1);
    assert.equal((await react(host.token, original.id, { response: "pass" })).status, 200);
    const passed = (await table(token)).combat!;
    assert.deepEqual(passed.combatants[0].life, { status: "dying", successes: 1, failures: 2 });
    assert.equal(passed.combatants[0].inspiration?.sides, 6);
    assert.equal(rolls.length, 0);
  });

  it("restores the dying patient and guided Medicine roll before spending inspiration", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const medic = await join("Alba", "cleric", ["guiding_bolt"]);
    const patient = await join("Rio", "fighter", []);
    const fallen: Character = { ...patient.hero, hp: 0, life: { status: "dying", successes: 0, failures: 2 } };
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [medic.hero, fallen], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const actor = combat.combatants[0];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "aid-roll", spell: "guidance", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(fallen);
    saveCombat(host.state.campaign.id, combat);
    const rolls = [0.25, 0, 0.99];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length); return rolls.shift()!; });
    const act = (targetId: string) => api("POST", "/api/table/combat/actions", { token: medic.token,
      body: { kind: "stabilize", targetId, turnId: combatTurn(combat).id, useGuidance: true } });
    assert.equal((await act(medic.hero.id)).status, 409);
    assert.equal((await act(fallen.id)).status, 200);
    const original = (await table(medic.token)).combat!.pendingReaction!;
    const copy = await restore();
    const owner = await reclaim(copy, "Alba");
    const saved = copy.state.combat!;
    const pending = saved.pendingReaction!;
    assert.equal(pending.kind, "check-inspiration");
    assert.equal(pending.skill, "medicine");
    assert.equal(pending.patientId, saved.combatants[1].id);
    assert.notEqual(pending.patientId, fallen.id);
    assert.equal(pending.roll.natural, 1);
    assert.ok(pending.roll.total < 10);
    assert.equal(saved.combatants[0].concentration, undefined);
    assert.deepEqual(saved.combatants[1].life, fallen.life);
    assert.equal(saved.turn?.action, "other");
    const spend = { response: "inspire-check" };
    assert.equal((await react(patient.token, original.id, spend)).status, 403);
    assert.equal((await react(owner, pending.id, spend)).status, 200);
    assert.equal((await react(owner, pending.id, spend)).status, 409);
    const after = await table(owner);
    assert.deepEqual(after.characters.find(h => h.name === "Rio")?.life, { status: "stable" });
    assert.equal(after.combat!.combatants[0].inspiration, undefined);
    assert.equal((await react(host.token, original.id, { response: "pass" })).status, 200);
    assert.deepEqual((await table(patient.token)).combat!.combatants[1].life, fallen.life);
    assert.equal(rolls.length, 0);
  });

  it("keeps Whirlwind distinct from the Attack action through inspiration, damage and restoration", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Ash", "ranger", [], 85000);
    const train = (body: object) => api("POST", `/api/table/characters/${hero.id}/martial-training`, { token, body });
    assert.equal((await train({ kind: "archetype", archetype: "hunter" })).status, 200);
    const trained = await train({ kind: "multiattack", multiattack: "whirlwind" });
    assert.equal(trained.status, 200);
    assert.equal((await train({ kind: "multiattack", multiattack: "volley" })).status, 409);
    const hunter = trained.body as Character;
    const supplies = characterSupplies(hunter);
    hunter.supplies = { ...supplies, equipment: { ...supplies.equipment!, weapon: "shortsword", offhand: "shortsword" } };
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hunter], monsters: [{ kind: "ogre", count: 2 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" }, rng: () => initiative.shift()! });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 100 };
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(hunter);
    saveCombat(host.state.campaign.id, combat);
    const act = (owner: string, state: CombatState, body: object) => api("POST", "/api/table/combat/actions",
      { token: owner, body: { turnId: combatTurn(state).id, ...body } });
    const rolls = [0.8, 0.5, 0.5, 0.8, 0.5];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length, "extra roll"); return rolls.shift()!; });
    const strike = { kind: "attack", whirlwind: true, targetId: combat.combatants[1].id };
    assert.equal((await act(token, combat, { ...strike, volleyZoneId: "middle" })).status, 409);
    assert.equal((await act(token, combat, strike)).status, 200);
    const pending = (await table(token)).combat!.turn!.pendingAttack!;
    assert.equal(pending.whirlwind, true);
    assert.equal((await act(token, combat, { kind: "finish-inspired-attack", id: pending.id, spend: true })).status, 200);
    const hit = (await table(token)).combat!.turn!.pendingAttack!;
    assert.equal(hit.whirlwind, true);
    assert.equal((await act(token, combat, { kind: "roll-attack-damage", id: hit.id })).status, 200);
    assert.equal((await act(token, combat, { ...strike, targetId: combat.combatants[2].id })).status, 200);
    const copy = await restore();
    const saved = copy.state.combat!;
    const owner = await reclaim(copy, "Ash");
    assert.deepEqual(saved.turn?.whirlwind?.targetIds, [saved.combatants[1].id]);
    assert.equal(saved.turn?.pendingAttack?.whirlwind, true);
    const damage = { kind: "roll-attack-damage", id: saved.turn!.pendingAttack!.id };
    assert.equal((await act(owner, saved, damage)).status, 200);
    assert.equal((await act(owner, saved, damage)).status, 409);
    const after = (await table(owner)).combat!;
    assert.deepEqual(after.turn?.whirlwind?.targetIds, saved.combatants.slice(1).map(c => c.id));
    assert.ok(!after.turn?.offhandReady);
    const again = { ...strike, targetId: saved.combatants[1].id };
    assert.equal((await act(owner, saved, again)).status, 409);
    assert.equal((await act(owner, saved, { kind: "attack", targetId: again.targetId, offhand: true })).status, 409);
    assert.equal(rolls.length, 0);
  });

  it("restores a Volley hit after a miss without changing centers, repeating a target or spending another arrow", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Ash", "ranger", [], 85000);
    const trained = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "hunter" },
    });
    const initiative = [0.99, 0.5, 0.3, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 3 }],
      layout: encounterLayout("barricaded-approach"), rng: () => initiative.shift()! });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const rolls = [0, 0.8, 0.5, 0];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length, "unexpected roll"); return rolls.shift()!; });
    const shoot = (owner: string, state: CombatState, index: number, volleyZoneId?: string) =>
      api("POST", "/api/table/combat/actions", { token: owner, body: { kind: "attack", turnId: combatTurn(state).id,
        targetId: state.combatants[index].id, volleyZoneId } });
    assert.equal((await shoot(token, combat, 1, "exit")).status, 409);
    assert.equal((await shoot(token, combat, 1, "enemy")).status, 200);
    assert.equal((await shoot(token, combat, 1, "enemy")).status, 409);
    assert.equal((await shoot(token, combat, 2)).status, 409);
    assert.equal((await shoot(token, combat, 2, "enemy")).status, 200);
    const copy = await restore();
    const saved = copy.state.combat!;
    const owner = await reclaim(copy, "Ash");
    assert.deepEqual(saved.turn?.volley?.targetIds, [saved.combatants[1].id]);
    assert.equal(saved.turn?.pendingAttack?.volleyZoneId, "enemy");
    const damage = () => api("POST", "/api/table/combat/actions", { token: owner, body: {
      kind: "roll-attack-damage", turnId: combatTurn(saved).id, id: saved.turn!.pendingAttack!.id } });
    assert.equal((await damage()).status, 200);
    assert.equal((await damage()).status, 409);
    assert.equal((await shoot(owner, saved, 2, "enemy")).status, 409);
    assert.equal((await shoot(owner, saved, 3, "middle")).status, 409);
    assert.equal((await shoot(owner, saved, 3, "enemy")).status, 200);
    const after = await table(owner);
    assert.equal(after.characters[0].supplies?.fired?.arrow, 3);
    assert.equal(after.combat?.turn?.volley?.targetIds.length, 3);
    assert.equal(rolls.length, 0);
  });

  it("doubles Colossus Slayer on a critical against a wounded target and preserves the limit across a restored Extra Attack", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Ash", "ranger", [], 6500);
    const trained = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "hunter" },
    });
    assert.equal(trained.status, 200);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("barricaded-approach"), rng: () => dice.shift()! });
    const { saveCombat, getCombat } = await import("../src/db");
    const attack = async (owner: string) => {
      const { campaign, combat: before } = await table(owner);
      assert.ok(before);
      const turnId = combatTurn(before).id;
      const act = (input: object) => api("POST", "/api/table/combat/actions", { token: owner, body: { turnId, ...input } });
      assert.equal((await act({ kind: "attack", targetId: before.combatants[1].id })).status, 200);
      const pending = (await table(owner)).combat!.turn!.pendingAttack!;
      assert.equal((await act({ kind: "roll-attack-damage", id: pending.id })).status, 200);
      return getCombat(campaign.id)!;
    };
    t.mock.method(Math, "random", () => 0.99);
    saveCombat(host.state.campaign.id, combat);
    const full = await attack(token);
    assert.equal(full.turn?.colossusSlayers, undefined);
    combat.combatants[1].hp--;
    saveCombat(host.state.campaign.id, combat);
    const wounded = await attack(token);
    assert.equal(full.combatants[1].hp - wounded.combatants[1].hp, 1 + 16);
    const copy = await restore();
    assert.deepEqual(copy.state.combat!.turn?.colossusSlayers, [copy.state.characters[0].id]);
    const second = await attack(await reclaim(copy, "Ash"));
    assert.equal(wounded.combatants[1].hp - second.combatants[1].hp, combat.combatants[1].maxHp - full.combatants[1].hp);
  });

  it("keeps Supreme Sneak's movement commitment and both dice across an inspiration restore", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Rio", "rogue", [], 48000);
    const trained = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "thief" },
    });
    assert.equal(trained.status, 200);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: () => dice.shift()! });
    combat.combatants[0].zoneId = "middle";
    combat.combatants[0].inspiration = { sides: 8, expiresRound: 101 };
    combat.turn = { ...combatTurn(combat), movementSpent: 20 };
    const { saveCombat, getCombat } = await import("../src/db");
    const hide = () => api("POST", "/api/table/combat/actions", { token, body: {
      turnId: combat.turn!.id, kind: "hide", bonus: true, supremeSneak: true,
    } });
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await hide()).status, 409);
    combat.turn.movementSpent = 10;
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.1, 0.9);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Stealth was rerolled"); return dice.shift()!; });
    assert.equal((await hide()).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Rio");
    const saved = copy.state.combat!;
    const pending = saved.pendingReaction;
    assert.ok(pending?.kind === "check-inspiration");
    assert.equal(pending.roll.natural, 19);
    assert.equal(pending.roll.discarded, 3);
    assert.equal(saved.turn?.supremeSneak, true);
    assert.equal(saved.turn?.bonusActionUsed, true);
    assert.equal((await react(owner, pending.id, { response: "pass" })).status, 200);
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: owner, body: { turnId: saved.turn!.id, ...input } });
    assert.equal((await act({ kind: "dash" })).status, 200);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(encounterDestinations(after, after.combatants[0])[0].movement, 5);
    assert.equal((await act({ kind: "move", zoneId: "party", expectedMovementSpent: 10 })).status, 409);
    assert.equal(dice.length, 0);
  });

  it("allows Fast Hands only with a kit, charges one use and leaves the Thief's action available", async () => {
    const { host, join, restore } = await reactionTable();
    const rio = await join("Rio", "rogue", [], 900);
    const ally = await join("Bri", "fighter", []);
    const medic: Character = { ...rio.hero, martialTraining: { archetype: "thief", styles: [] },
      supplies: { ...characterSupplies(rio.hero), inventory: [{ item: "equipment:healers-kit", quantity: 1, kitUsesSpent: 8 }] } };
    const fallen: Character = { ...ally.hero, hp: 0, life: { status: "dying", successes: 0, failures: 1 } };
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [medic, fallen], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift()! });
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(medic);
    updateCharacter(fallen);
    saveCombat(host.state.campaign.id, combat);
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: rio.token, body: { turnId: combatTurn(combat).id, ...input } });
    const aid = { kind: "stabilize", targetId: fallen.id, fastHands: true };
    assert.equal((await act(aid)).status, 409);
    assert.equal((await act({ ...aid, useKit: true })).status, 200);
    assert.equal((await act({ kind: "dash", bonus: true })).status, 409);
    const copy = await restore();
    assert.equal(copy.state.combat?.turn?.action, null);
    assert.equal(copy.state.combat?.turn?.bonusActionUsed, true);
    assert.equal(copy.state.characters.find(c => c.name === "Bri")?.life?.status, "stable");
    assert.equal(copy.state.characters.find(c => c.name === "Rio")?.supplies?.inventory?.[0].kitUsesSpent, 9);
    assert.equal((await act({ kind: "dodge" })).status, 200);
  });

  it("reserves Cunning Action and Search separately and restores the inspiration choice before revealing anyone", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Rio", "rogue", [], 300);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: () => dice.shift() ?? 0 });
    const [rogue, ogre] = combat.combatants;
    rogue.zoneId = "middle";
    rogue.inspiration = { sides: 8, expiresRound: 101 };
    ogre.hiding = { from: [hero.id], stealth: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token, body: { turnId: combatTurn(combat).id, ...input } });
    const rolls = [0.9, 0.25, 0.99];
    t.mock.method(Math, "random", () => { assert.ok(rolls.length); return rolls.shift()!; });
    assert.equal((await act({ kind: "hide", bonus: true })).status, 200);
    const held = getCombat(host.state.campaign.id)!;
    assert.equal(held.turn?.bonusActionUsed, true);
    assert.equal(held.turn?.action, null);
    assert.equal(held.combatants[0].hiding, undefined);
    assert.equal((await act({ kind: "search" })).status, 409);
    assert.equal((await react(host.token, held.pendingReaction!.id, { response: "pass" })).status, 200);
    assert.deepEqual(getCombat(host.state.campaign.id)!.combatants[0].hiding?.from, [ogre.id]);
    assert.equal((await act({ kind: "search" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Rio");
    const pending = copy.state.combat!.pendingReaction!;
    assert.equal(pending.kind, "check-inspiration");
    assert.equal(pending.roll.natural, 6);
    assert.ok(getCombat(copy.state.campaign.id)!.combatants[1].hiding);
    const spend = { response: "inspire-check" };
    assert.equal((await react(copy.token, pending.id, spend)).status, 403);
    assert.equal((await react(owner, pending.id, spend)).status, 200);
    assert.equal((await react(owner, pending.id, spend)).status, 409);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.combatants[1].hiding, undefined);
    assert.equal(after.combatants[0].inspiration, undefined);
    assert.ok(!after.combatants[0].reactionSpent);
    assert.equal(after.turn?.action, "other");
    assert.equal(rolls.length, 0);
  });

  it("restores an inspired spell attack before adjudication and charges its upcast slot exactly once", async (t) => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Alba", "cleric", ["guiding_bolt"], 900);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift() ?? 0 });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (owner: string, state: typeof combat, body: object) => api("POST", "/api/table/combat/actions", {
      token: owner, body: { ...body, turnId: combatTurn(state).id },
    });
    const rolls = [0.2, 0.99];
    const random = t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await act(token, combat, { kind: "spell", spell: "guiding_bolt", slotLevel: 2, targetId: combat.combatants[1].id })).status, 200);
    const pending = (await table(token)).combat!.turn!.pendingAttack!;
    assert.deepEqual(pending.spell, { key: "guiding_bolt", slotLevel: 2 });
    assert.equal(pending.damage, undefined);
    assert.equal(random.mock.callCount(), 1);
    const copy = await restore();
    const owner = await reclaim(copy, "Alba");
    const saved = copy.state.combat!;
    assert.deepEqual(saved.turn?.pendingAttack?.attack, pending.attack);
    assert.equal(copy.state.characters[0].slotsUsed[1] ?? 0, 0);
    const choice = { kind: "finish-inspired-attack", id: saved.turn!.pendingAttack!.id, spend: true };
    assert.equal((await act(copy.token, saved, choice)).status, 403);
    assert.equal((await act(owner, saved, choice)).status, 200);
    assert.equal((await act(owner, saved, choice)).status, 409);
    const hit = (await table(owner)).combat!;
    const damage = hit.turn!.pendingAttack!;
    assert.equal(damage.attack.natural, pending.attack.natural);
    assert.equal(damage.attack.total, pending.attack.total + 6);
    assert.equal(damage.damage?.expression, "5d6");
    assert.equal(hit.combatants[0].inspiration, undefined);
    const finish = { kind: "roll-attack-damage", id: damage.id };
    assert.equal((await act(owner, hit, finish)).status, 200);
    assert.equal((await act(owner, hit, finish)).status, 409);
    assert.equal((await table(owner)).characters[0].slotsUsed[1], 1);
    assert.equal(getCombat(copy.state.campaign.id)!.combatants[1].hp, combat.combatants[1].hp - 5);
    assert.equal((await act(host.token, combat, { ...choice, id: pending.id, spend: false })).status, 200);
    const missed = await table(token);
    assert.equal(missed.combat?.turn?.pendingAttack, undefined);
    assert.equal(missed.combat?.combatants[0].inspiration?.sides, 6);
    assert.equal(missed.characters[0].slotsUsed[1], 1);
    assert.equal(getCombat(host.state.campaign.id)!.combatants[1].hp, combat.combatants[1].hp);
  });

  it("restores both Deflect Missiles decisions and spends ki only on the return attack", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Nia", "monk", [], 14000);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "scout", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => dice.shift() ?? 0 });
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.85);
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "end-turn", turnId: combatTurn(combat).id },
    })).status, 200);
    const prompt = (await settled(token)).combat?.pendingReaction;
    assert.equal(prompt?.kind, "deflect-missiles");
    const before = await restore();
    const saved = before.state.combat!.pendingReaction;
    assert.equal(saved?.kind, "deflect-missiles");
    assert.deepEqual(saved.attack, prompt.attack);
    assert.equal((await react(host.token, prompt.id, { response: "deflect-missiles" })).status, 403);
    assert.equal((await react(token, prompt.id, { response: "deflect-missiles" })).status, 200);
    assert.equal((await react(token, prompt.id, { response: "deflect-missiles" })).status, 409);
    const caught = await restore();
    const owner = await reclaim(caught, "Nia");
    const pending = caught.state.combat!.pendingReaction;
    assert.equal(pending?.kind, "return-missile");
    assert.equal(pending.next, "continue");
    assert.equal(caught.state.characters[0].hp, hero.hp);
    assert.equal(caught.state.characters[0].supplies?.kiSpent ?? 0, 0);
    const send = { response: "return-missile", targetId: pending.attackerId };
    assert.equal((await react(caught.token, pending.id, send)).status, 403);
    assert.equal((await react(owner, pending.id, { ...send, targetId: pending.targetId })).status, 409);
    assert.equal((await react(owner, pending.id, send)).status, 200);
    const after = await settled(owner);
    assert.equal(after.characters[0].supplies?.kiSpent, 1);
    assert.equal(after.combat?.round, 2);
    assert.equal(after.combat?.turnIndex, 0);
    assert.ok(getCombat(caught.state.campaign.id)!.combatants[1].hp < combat.combatants[1].hp);
    assert.equal((await react(owner, pending.id, send)).status, 409);
    const original = (await table(token)).combat!.pendingReaction!;
    assert.equal((await react(host.token, original.id, { response: "pass" })).status, 200);
    const passed = await settled(token);
    assert.equal(passed.characters[0].supplies?.kiSpent ?? 0, 0);
    assert.equal(passed.characters[0].hp, after.characters[0].hp);
    assert.ok(passed.characters[0].hp < hero.hp);
  });

  it("restores a Frenzy hit, spends only the bonus action and charges exhaustion once", async (t) => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Bri", "barbarian", [], 64000);
    assert.equal((await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "berserker" },
    })).status, 200);
    const dice = [0.99, 0.99, 0];
    const combat = startCombat({ characters: (await table(token)).characters, monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    combat.combatants[0].tookDamage = true;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.85);
    const act = (owner: string, state: typeof combat, body: object) => api("POST", "/api/table/combat/actions", {
      token: owner, body: { ...body, turnId: combatTurn(state).id },
    });
    const attack = { kind: "attack", frenzy: true, targetId: combat.combatants[1].id };
    assert.equal((await act(token, combat, { kind: "rage", frenzy: true })).status, 200);
    assert.equal((await act(token, combat, attack)).status, 409);
    assert.equal((await act(token, combat, { kind: "end-turn" })).status, 200);
    const next = (await settled(token)).combat!;
    assert.equal(next.round, 2);
    assert.equal((await act(token, next, { ...attack, thrown: true })).status, 409);
    assert.equal((await act(token, next, attack)).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Bri");
    const saved = copy.state.combat!;
    const pending = saved.turn!.pendingAttack!;
    assert.equal(pending.frenzy, true);
    const damage = { kind: "roll-attack-damage", id: pending.id };
    assert.equal((await act(owner, saved, damage)).status, 200);
    assert.equal((await act(owner, saved, damage)).status, 409);
    const after = (await table(owner)).combat!;
    assert.equal(after.turn?.action, null);
    assert.equal(after.turn?.bonusActionUsed, true);
    assert.equal(after.turn?.attackedHostile, true);
    assert.equal((await act(owner, after, { ...attack, targetId: pending.targetId })).status, 409);
    assert.equal((await api("POST", "/api/table/end-combat", { token: copy.token })).status, 200);
    assert.equal((await api("POST", "/api/table/end-combat", { token: copy.token })).status, 409);
    assert.equal((await table(owner)).characters[0].supplies?.exhaustion, 1);
  });

  it("saves Retaliation after damage and resumes without repeating the attack", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero, token } = await join("Bri", "barbarian", [], 140000);
    assert.equal((await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "berserker" },
    })).status, 200);
    const dice = [0.99, 0.99, 0];
    const combat = startCombat({ characters: (await table(token)).characters, monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.85);
    const turnId = combatTurn(combat).id;
    assert.equal((await api("POST", "/api/table/combat/actions", { token, body: { kind: "end-turn", turnId } })).status, 200);
    const waiting = await settled(token);
    const prompt = waiting.combat?.pendingReaction;
    assert.equal(prompt?.kind, "retaliation");
    assert.ok(waiting.characters[0].hp < hero.hp);
    assert.equal((await react(host.token, prompt.id, { response: "retaliate" })).status, 403);
    const copy = await restore();
    const owner = await reclaim(copy, "Bri");
    const saved = copy.state.combat!.pendingReaction;
    assert.equal(saved?.kind, "retaliation");
    assert.notEqual(saved.id, prompt.id);
    assert.equal((await react(owner, saved.id, { response: "retaliate" })).status, 200);
    const after = await settled(owner);
    assert.equal(after.characters[0].hp, waiting.characters[0].hp);
    const { getCombat } = await import("../src/db");
    const remaining = getCombat(copy.state.campaign.id)!.combatants[1].hp;
    assert.ok(remaining < combat.combatants[1].hp);
    assert.equal(after.combat?.round, 2);
    assert.equal(after.combat?.turnIndex, 0);
    assert.equal((await react(owner, saved.id, { response: "retaliate" })).status, 409);
    assert.equal(getCombat(copy.state.campaign.id)!.combatants[1].hp, remaining);
    assert.equal((await react(token, prompt.id, { response: "pass" })).status, 200);
    const passed = await settled(token);
    assert.equal(getCombat(host.state.campaign.id)!.combatants[1].hp, combat.combatants[1].hp);
    assert.equal(passed.characters[0].hp, waiting.characters[0].hp);
  });

  it("remaps Intimidating Presence on restore and preserves its spent action", async (t) => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { hero, token } = await join("Bri", "barbarian", [], 64000);
    assert.equal((await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "berserker" },
    })).status, 200);
    const dice = [0.99, 0.99, 0];
    const combat = startCombat({ characters: (await table(token)).characters, monsters: [{ kind: "ogre", count: 2 }],
      rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const use = (owner: string, state: typeof combat, index: number) => api("POST", "/api/table/combat/actions", {
      token: owner, body: { kind: "intimidating-presence", targetId: state.combatants[index].id, turnId: combatTurn(state).id, extend: false },
    });
    t.mock.method(Math, "random", () => 0.01);
    assert.equal((await use(host.token, combat, 1)).status, 403);
    assert.equal((await use(token, combat, 1)).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Bri");
    const restored = copy.state.combat!;
    assert.notEqual(restored.combatants[0].id, hero.id);
    assert.deepEqual(restored.combatants[1].intimidatingPresence, [
      { sourceId: restored.combatants[0].id, resisted: false, expiresRound: 2 },
    ]);
    assert.equal((await use(owner, restored, 2)).status, 409);
    assert.equal((await table(owner)).combat?.combatants[2].intimidatingPresence, undefined);
  });

  it("restores Relentless Rage at 1 HP without replaying the fall or resetting the next DC", async (t) => {
    const { host, join, restore } = await reactionTable();
    const { hero, token } = await join("Bri", "barbarian", [], 85000);
    const dice = [0.99, 0.99, 0];
    const combat = startCombat({ characters: [{ ...hero, hp: 1 }], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const turnId = combatTurn(combat).id;
    const rage = () => api("POST", "/api/table/combat/actions", { token, body: { kind: "rage", turnId, relentless: true } });
    assert.equal((await rage()).status, 200);
    assert.equal((await rage()).status, 409);
    t.mock.method(Math, "random", () => 0.99);
    const fall = () => api("POST", "/api/table/combat/falls", { token: host.token, body: {
      turnId, revision: 0, falling: [{ targetId: hero.id, feet: 20 }],
    } });
    assert.equal((await fall()).status, 200);
    assert.equal((await fall()).status, 409);
    const copy = await restore();
    const actor = copy.state.combat!.combatants[0];
    assert.equal(actor.hp, 1);
    assert.equal(actor.rage?.relentless, true);
    assert.equal(actor.relentlessRageAttempts, 1);
    assert.equal(copy.state.characters[0].supplies?.rageSpent, 1);
    assert.equal(copy.state.characters[0].supplies?.relentlessRageAttempts, 1);
    const loaded = await table(copy.token);
    assert.equal(loaded.combat?.combatants[0].relentlessRageAttempts, 1);
    assert.equal(loaded.characters[0].supplies?.revision, copy.state.characters[0].supplies?.revision);
  });

  it("retains the host's Danger Sense visibility ruling through restore and rolls once for the hero's owner", async () => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const { hero } = await join("Bri", "barbarian", [], 300);
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => 0.5 }));
    const asked = await api("POST", "/api/table/combat/saves", { token: host.token,
      body: { targetId: hero.id, ability: "dex", dc: 13, reason: "falling stones", visibleEffect: true } });
    assert.equal(asked.status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Bri");
    const pending = copy.state.combat!.pendingReaction!;
    assert.ok(pending.kind === "save" && pending.visibleEffect);
    const rolled = await react(owner, pending.id, { response: "roll-save" });
    assert.equal(rolled.status, 200);
    const event = (rolled.body as { rollMessage: ChatMessage }).rollMessage.toolEvents[0];
    assert.equal((event.result as { save: { mode: string } }).save.mode, "advantage");
    assert.equal((await react(owner, pending.id, { response: "roll-save" })).status, 409);
  });

  it("upgrades legacy Primal Champion sheets and active combat once across successive backups", async () => {
    const { host, join } = await reactionTable();
    const { hero } = await join("Bri", "barbarian", [], 355000);
    assert.equal(hero.supplies?.primalChampion, true);
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => 0.5 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const backup = (await api("GET", "/api/table/export", { token: host.token })).body as { characters: Character[]; combat: CombatState };
    const legacy = backup.characters[0];
    delete legacy.supplies!.primalChampion;
    legacy.abilities.str -= 4;
    legacy.abilities.con -= 4;
    const oldActor = backup.combat.combatants.find(actor => actor.id === hero.id)!;
    for (const record of [legacy, oldActor]) {
      record.hp -= 47;
      record.maxHp -= 40;
      record.ac -= 2;
    }
    let body: unknown = backup;
    for (let i = 0; i < 2; i++) {
      const imported = await api("POST", "/api/campaigns/import", { body });
      assert.equal(imported.status, 201, JSON.stringify(imported.body));
      const { state, token } = imported.body as SessionResponse;
      const restored = state.characters[0];
      assert.deepEqual(restored.abilities, hero.abilities);
      assert.equal(restored.supplies?.primalChampion, true);
      const actor = state.combat!.combatants.find(entry => entry.id === restored.id)!;
      assert.equal(actor.strengthCheckFloor, hero.abilities.str);
      for (const record of [restored, actor]) {
        assert.equal(record.maxHp, hero.maxHp);
        assert.equal(record.hp, hero.hp - 7);
        assert.equal(record.ac, hero.ac);
      }
      body = (await api("GET", "/api/table/export", { token })).body;
    }
  });

  it("keeps Divine Sense private and recomputes it after restoring a hidden foe", async () => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { token, hero } = await join("Bri", "paladin", []);
    const ally = await join("Ada", "fighter", []);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hero, ally.hero], monsters: [{ kind: "imp", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift() ?? 0 });
    const enemy = combat.combatants.find(actor => actor.kind === "monster")!;
    enemy.hiding = { stealth: 25, from: [hero.id, ally.hero.id] };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = () => api("POST", "/api/table/combat/actions", { token,
      body: { kind: "divine-sense", turnId: combatTurn(combat).id } });
    assert.equal((await act()).status, 200);
    assert.equal((await act()).status, 409);
    const view = (await table(token)).combat!;
    assert.deepEqual(view.divineSenseReadings, [{ type: "fiend", zoneId: enemy.zoneId }]);
    assert.equal(view.combatants.find(actor => actor.id === enemy.id)?.name, "Hidden foe");
    assert.equal((await table(ally.token)).combat?.divineSenseReadings, undefined);
    const copy = await restore();
    const owner = await reclaim(copy, "Bri");
    const loaded = await table(owner);
    assert.deepEqual(loaded.combat?.divineSenseReadings, view.divineSenseReadings);
    assert.equal(loaded.characters.find(actor => actor.name === "Bri")?.supplies?.divineSenseSpent, 1);
  });

  it("does not repeat Holy Nimbus damage on restore", async () => {
    const { host, join, restore } = await reactionTable();
    const { token, hero } = await join("Bri", "paladin", [], 355000);
    const trained = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "devotion" },
    });
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      surprise: { heroIds: [], monsterIndices: [0] }, rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (kind: string) => api("POST", "/api/table/combat/actions", { token,
      body: { kind, turnId: combatTurn(combat).id } });
    assert.equal((await act("holy-nimbus")).status, 200);
    assert.equal((await act("holy-nimbus")).status, 409);
    assert.equal((await act("end-turn")).status, 200);
    const copy = await restore();
    const after = (await table(copy.token)).combat!;
    assert.equal(after.combatants[0].holyNimbusExpiresRound, 11);
    assert.equal(after.combatants[1].hp, combat.combatants[1].hp - 10);
    assert.equal(copy.state.characters[0].supplies?.holyNimbusSpent, true);
  });

  for (const kind of ["sacred-weapon", "turn-unholy"]) it(`restores ${kind} with one spent Devotion channel`, async (t) => {
    const { host, join, restore } = await reactionTable();
    const { hero, token } = await join("Bri", "paladin", [], 900);
    const training = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "devotion" },
    });
    assert.equal(training.status, 200);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [training.body as Character], monsters: [{ kind: "imp", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const act = (choice: string) => api("POST", "/api/table/combat/actions", { token, body: {
      kind: choice, turnId: combatTurn(combat).id, offhand: false,
    } });
    assert.equal((await act("turn-undead")).status, 409);
    assert.equal((await act(kind)).status, 200);
    assert.equal((await act(kind)).status, 409);
    const copy = await restore();
    const [source, enemy] = copy.state.combat!.combatants;
    assert.equal(copy.state.characters[0].supplies?.channelDivinitySpent, 1);
    if (kind === "sacred-weapon") assert.deepEqual(source.sacredWeapon, { offhand: false, expiresRound: 11 });
    else assert.equal(enemy.turnedUndead?.sourceId, source.id);
  });

  it("restores Cleansing Touch consent and charges only after the protected ally accepts", async () => {
    const { host, join, react, restore, reclaim } = await reactionTable();
    const paladin = await join("Bri", "paladin", [], 140000);
    const ally = await join("Ada", "fighter", []);
    const training = await api("POST", `/api/table/characters/${paladin.hero.id}/martial-training`, {
      token: paladin.token, body: { kind: "archetype", archetype: "devotion" },
    });
    assert.equal(training.status, 200);
    const dice = [0.99, 0.4, 0];
    const combat = startCombat({ characters: [training.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const target = combat.combatants[1];
    target.deathWardExpiresRound = 100;
    target.reactionSpent = true;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const request = await api("POST", "/api/table/combat/saves", { token: host.token,
      body: { targetId: target.id, ability: "wis", dc: 15, reason: "a terrifying sight", againstFear: true } });
    assert.equal(request.status, 409);
    const charm = await api("POST", "/api/table/combat/saves", { token: host.token,
      body: { targetId: target.id, ability: "wis", dc: 15, reason: "a beguiling song", againstCharm: true } });
    assert.equal(charm.status, 409);
    const offer = () => api("POST", "/api/table/combat/actions", { token: paladin.token, body: {
      kind: "cleansing-touch", turnId: combatTurn(combat).id, targetId: target.id, effect: "death_ward", instance: 0,
    } });
    assert.equal((await offer()).status, 200);
    const pending = (await table(ally.token)).combat!.pendingReaction!;
    assert.equal((await react(ally.token, pending.id, { response: "pass" })).status, 200);
    assert.equal((await offer()).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const caster = await reclaim(copy, "Bri");
    const prompt = copy.state.combat!.pendingReaction!;
    const accept = (token: string) => react(token, prompt.id, { response: "accept-cleansing-touch" });
    assert.equal(copy.state.characters.find(hero => hero.name === "Bri")?.supplies?.cleansingTouchSpent, undefined);
    assert.equal((await accept(caster)).status, 403);
    assert.equal((await accept(copy.token)).status, 403);
    assert.equal((await accept(owner)).status, 200);
    assert.equal((await accept(owner)).status, 409);
    const after = await table(caster);
    assert.equal(after.characters.find(hero => hero.name === "Bri")?.supplies?.cleansingTouchSpent, 1);
    assert.equal(after.combat?.combatants[1].deathWardExpiresRound, undefined);
    assert.equal(after.combat?.combatants[1].reactionSpent, true);
    assert.equal(after.combat?.combatants[1].devotionProtected, true);
    assert.equal(after.combat?.turn?.action, "other");
  });

  it("holds an inspired save across restore before offering Indomitable", async (t) => {
    const { host, join, react, restore, reclaim } = await reactionTable();
    const { token, hero } = await join("Ada", "fighter", [], 48000);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    let face = 0.1;
    t.mock.method(Math, "random", () => face);
    assert.equal((await api("POST", "/api/table/combat/saves", {
      token: host.token, body: { targetId: hero.id, ability: "int", dc: 25, reason: "a rune" },
    })).status, 200);
    const original = (await table(token)).combat!.pendingReaction!;
    assert.equal((await react(token, original.id, { response: "roll-save" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const held = copy.state.combat!.pendingReaction!;
    assert.ok(held.kind === "save" && held.inspired?.natural === 3 && !held.failed);
    face = 0.99;
    assert.equal((await react(copy.token, held.id, { response: "inspire-save" })).status, 403);
    assert.equal((await react(owner, held.id, { response: "roll-save" })).status, 409);
    assert.equal((await react(owner, held.id, { response: "inspire-save" })).status, 200);
    assert.equal((await react(owner, held.id, { response: "inspire-save" })).status, 409);
    const after = (await table(owner)).combat!;
    assert.equal(after.combatants[0].inspiration, undefined);
    const failed = after.pendingReaction;
    assert.ok(failed?.kind === "save" && failed.failed?.natural === 3 && !failed.inspired);
    assert.equal(failed.failed.modifier, held.inspired.modifier + 6);
    const live = (await table(token)).combat!.pendingReaction!;
    assert.equal((await react(token, live.id, { response: "pass" })).status, 200);
    assert.equal((await table(token)).combat!.combatants[0].inspiration?.sides, 6);
  });

  for (const className of ["monk", "fighter"] as const) it(`restores a ${className} save reroll and spends the resource once`, async (t) => {
    const { host, join, react, restore, reclaim } = await reactionTable();
    const { token, hero } = await join("Ada", className, [], className === "monk" ? 165000 : 48000);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    let face = 0;
    t.mock.method(Math, "random", () => face);
    const request = (againstPoison = false) => api("POST", "/api/table/combat/saves", {
      token: host.token, body: { targetId: hero.id, ability: "int", dc: 15, reason: "a rune", againstPoison },
    });
    if (className === "monk") assert.equal((await request(true)).status, 409);
    assert.equal((await request()).status, 200);
    const original = (await table(token)).combat!.pendingReaction!;
    assert.equal((await react(token, original.id, { response: "roll-save" })).status, 200);
    assert.equal((await react(token, original.id, { response: "roll-save" })).status, 409);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const pending = copy.state.combat!.pendingReaction!;
    assert.ok(pending.kind === "save" && pending.failed?.natural === 1);
    assert.equal((await react(copy.token, pending.id, { response: "reroll-save" })).status, 403);
    face = 0.99;
    const rerolled = await react(owner, pending.id, { response: "reroll-save" });
    assert.equal(rerolled.status, 200);
    const event = (rerolled.body as { rollMessage: ChatMessage }).rollMessage.toolEvents[0];
    assert.equal((event.result as { success: boolean }).success, true);
    assert.equal((await react(owner, pending.id, { response: "reroll-save" })).status, 409);
    const state = await table(owner);
    assert.equal(state.combat?.pendingReaction, undefined);
    const counter = className === "monk" ? "kiSpent" : "indomitableSpent";
    assert.equal(state.characters[0].supplies?.[counter], 1);
    const live = (await table(token)).combat!.pendingReaction!;
    assert.equal((await react(token, live.id, { response: "pass" })).status, 200);
    assert.equal((await table(token)).characters[0].supplies?.[counter] ?? 0, 0);
  });

  it("breaks Tranquility on an attack and preserves a single paid Quivering Palm through restore", async (t) => {
    const { host, join, restore, reclaim } = await reactionTable();
    const { token, hero } = await join("Ada", "monk", [], 225000);
    const training = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "open_hand" },
    });
    assert.equal(training.status, 200);
    const before = await table(host.token);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const ctx = createToolContext(before.campaign, before.players, before.characters, before.me, null);
    const rest = await buildTools(ctx).long_rest.execute!({}, {} as never);
    assert.ok("ok" in rest && rest.ok);
    assert.equal(ctx.party[0].supplies?.tranquility, true);
    const dice = [0.99, 0, 0];
    const combat = startCombat({ characters: ctx.party, monsters: [{ kind: "ogre", count: 2 }],
      surprise: { heroIds: [], monsterIndices: [0, 1] }, rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const peaceful = await restore();
    assert.equal(peaceful.state.combat?.combatants[0].timedEffects?.[0].sourceId, peaceful.state.characters[0].id);
    let roll = 0.75;
    t.mock.method(Math, "random", () => roll);
    const act = (owner: string, turnId: string, input: object) => api("POST", "/api/table/combat/actions", {
      token: owner, body: { ...input, turnId },
    });
    const turnId = combatTurn(combat).id;
    const attack = async (unarmed: boolean) => {
      assert.equal((await act(token, turnId, { kind: "attack", targetId: combat.combatants[1].id,
        ...(unarmed && { monkStrike: "unarmed" }) })).status, 200);
      const state = await table(token);
      assert.equal(state.characters[0].supplies?.tranquility, undefined);
      return { kind: "roll-attack-damage", id: state.combat!.turn!.pendingAttack!.id, quiveringPalm: true };
    };
    const weapon = await attack(false);
    assert.equal((await act(token, turnId, weapon)).status, 409);
    assert.equal((await rollPendingDamage(token)).status, 200);
    const hit = await attack(true);
    assert.equal((await act(token, turnId, hit)).status, 200);
    assert.equal((await act(token, turnId, hit)).status, 409);
    const trigger = { kind: "quivering-palm", id: hit.id, dismiss: false };
    assert.equal((await act(token, turnId, trigger)).status, 409);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const restored = copy.state.combat!;
    assert.equal(restored.combatants[0].quiveringPalm?.targetId, restored.combatants[1].id);
    assert.equal(copy.state.characters[0].supplies?.kiSpent, 3);
    assert.equal((await act(owner, combatTurn(restored).id, { kind: "end-turn" })).status, 200);
    const nextId = combatTurn((await table(owner)).combat!).id;
    roll = 0;
    assert.equal((await act(copy.token, nextId, trigger)).status, 403);
    assert.equal((await act(owner, nextId, trigger)).status, 200);
    assert.equal((await act(owner, nextId, trigger)).status, 409);
    const after = await table(owner);
    assert.equal(after.combat?.combatants[0].quiveringPalm, undefined);
    assert.equal(after.combat?.combatants[1].hp, 0);
    assert.equal(after.characters[0].supplies?.kiSpent, 3);
  });

  it("spends an action and one long-rest use for Wholeness of Body across restore", async () => {
    const { host, join, restore } = await reactionTable();
    const { token, hero } = await join("Ada", "monk", [], 14000);
    const training = await api("POST", `/api/table/characters/${hero.id}/martial-training`, {
      token, body: { kind: "archetype", archetype: "open_hand" },
    });
    assert.equal(training.status, 200);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [{ ...training.body as Character, hp: 1 }],
      monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (kind: string) => api("POST", "/api/table/combat/actions", {
      token, body: { kind, turnId: combatTurn(combat).id },
    });
    assert.equal((await act("wholeness-of-body")).status, 200);
    assert.equal((await act("dodge")).status, 409);
    assert.equal((await act("wholeness-of-body")).status, 409);
    const copy = await restore();
    assert.equal(copy.state.characters[0].hp, 19);
    assert.equal(copy.state.combat?.combatants[0].hp, 19);
    assert.equal(copy.state.characters[0].supplies?.wholenessSpent, true);
  });

  it("ends only the selected fear with Stillness of Mind and spends the action", async () => {
    const { host, join } = await reactionTable();
    const { token, hero } = await join("Ada", "monk", [], 23000);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    combat.combatants[0].conditions = ["frightened", "charmed"];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (effect: string) => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "stillness-of-mind", turnId: combatTurn(combat).id, effect },
    });
    assert.equal((await act("stunned")).status, 409);
    assert.equal((await act("frightened")).status, 200);
    assert.equal((await act("charmed")).status, 409);
    assert.deepEqual((await table(token)).combat!.combatants[0].conditions, ["charmed"]);
  });

  it("lands the whole group before concentration and restores the remaining save without repeating a fall", async t => {
    const { host, join, react, restore, reclaim } = await reactionTable();
    const first = await join("Ada", "cleric", ["guiding_bolt"], 6500);
    const second = await join("Ren", "cleric", ["guiding_bolt"], 6500);
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [first.hero, second.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift()! });
    for (const hero of combat.combatants.slice(0, 2)) {
      hero.inspiration = { sides: 8, expiresRound: 101 };
      hero.concentration = { id: `ward-${hero.id}`, spell: "shield_of_faith", targetId: hero.id, expiresRound: 10, saveModifier: 2 };
    }
    const { getCombat, saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const body = { turnId: combatTurn(combat).id, revision: 0,
      falling: [{ targetId: second.hero.id, feet: 10 }, { targetId: first.hero.id, feet: 20 }] };
    dice.push(0, 0.99, 0.99, 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const fall = () => api("POST", "/api/table/combat/falls", { token: host.token, body });
    assert.equal((await fall()).status, 200);
    assert.equal((await fall()).status, 409);
    const landed = getCombat(host.state.campaign.id)!;
    const prompt = landed.pendingReaction;
    assert.ok(prompt?.kind === "save" && prompt.fallFocus);
    assert.equal(prompt.targetId, second.hero.id);
    assert.equal(landed.combatants[0].hp, first.hero.hp - 12);
    assert.equal(landed.combatants[1].hp, second.hero.hp - 1);
    assert.equal((await react(second.token, prompt.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const ada = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const held = saved().pendingReaction;
    assert.ok(held?.kind === "save" && held.fallFocus && held.inspired?.natural === 20);
    assert.equal(held.fallFocus.concentrationId, saved().combatants[0].concentration?.id);
    assert.equal((await react(ada, held.id, { response: "pass" })).status, 200);
    assert.equal((await react(ada, held.id, { response: "pass" })).status, 409);
    const after = saved();
    assert.equal(after.turnIndex, 0);
    assert.equal(after.turn?.fallRevision, 1);
    assert.equal(after.combatants[0].hp, first.hero.hp - 12);
    assert.equal(after.combatants[1].hp, second.hero.hp - 1);
    assert.equal(after.combatants[0].concentration?.spell, "shield_of_faith");
    assert.equal(after.combatants[1].concentration, undefined);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  it("saves Slow Fall choices after Feather Fall passes and lands everyone exactly once", async (t) => {
    const { host, join, react, restore, reclaim } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["feather_fall"]);
    const first = await join("Bri", "monk", [], 2700);
    const second = await join("Cy", "monk", [], 2700);
    const party = [wizard.hero, first.hero, second.hero];
    const dice = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: party, monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    saveCombat(host.state.campaign.id, combat);
    const state = await table(host.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, party, state.me, null));
    const fall = tools.request_feather_fall.resolve({ falling: [first.hero, second.hero].map(({ id }) => ({ targetId: id, feet: 30 })) });
    assert.ok(fall.ok);
    const prompt = (await table(host.token)).combat!.pendingReaction!;
    assert.equal(prompt.kind, "feather-fall");
    assert.equal((await react(wizard.token, prompt.id, { response: "pass" })).status, 200);
    const slow = (await table(host.token)).combat!.pendingReaction!;
    assert.equal(slow.kind, "slow-fall");
    assert.equal((await react(second.token, slow.id, { response: "slow-fall" })).status, 403);
    assert.equal((await react(first.token, slow.id, { response: "slow-fall" })).status, 200);
    const copy = await restore();
    const next = copy.state.combat!.pendingReaction!;
    if (next.kind !== "slow-fall") return assert.fail("Expected a second Slow Fall prompt");
    const monks = copy.state.combat!.combatants.filter(({ name }) => name === "Bri" || name === "Cy");
    assert.deepEqual(next.accepted, [monks[0].id]);
    assert.equal(next.targetId, monks[1].id);
    const owner = await reclaim(copy, "Cy");
    t.mock.method(Math, "random", () => 0);
    assert.equal((await react(owner, next.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, next.id, { response: "pass" })).status, 409);
    const landed = (await table(copy.token)).combat!;
    const [safe, hurt] = monks.map((monk) => landed.combatants.find(({ id }) => id === monk.id)!);
    assert.equal(safe.reactionSpent, true);
    assert.equal(safe.hp, first.hero.hp);
    assert.ok(!safe.conditions.includes("prone"));
    assert.equal(hurt.hp, second.hero.hp - 3);
    assert.ok(hurt.conditions.includes("prone"));
    assert.ok(!hurt.reactionSpent);
  });

  it("charges the giver once when administering a healing potion to a dying ally", async (t) => {
    const { host, join, restore } = await reactionTable();
    const medic = await join("Ada", "wizard", ["shield"]);
    const ally = await join("Bri", "wizard", ["shield"]);
    const giver = { ...medic.hero, supplies: { ...characterSupplies(medic.hero), healingPotions: 1,
      inventory: [{ item: "magicItems:potion-of-healing-greater", quantity: 1 }] } };
    const wounded: Character = { ...ally.hero, hp: 0, life: { status: "dying", successes: 0, failures: 2 } };
    const rolls = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [giver, wounded], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => rolls.shift() ?? 0 });
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(giver);
    updateCharacter(wounded);
    const target = combat.combatants.find(({ id }) => id === wounded.id)!;
    target.zoneId = "exit";
    saveCombat(host.state.campaign.id, combat);
    const give = (token: string) => api("POST", "/api/table/combat/actions", { token, body: {
      kind: "drink-potion", targetId: wounded.id, tier: "greater", turnId: combatTurn(combat).id } });
    const random = t.mock.method(Math, "random", () => 0.99);
    assert.equal((await give(medic.token)).status, 409);
    target.zoneId = "middle";
    saveCombat(host.state.campaign.id, combat);
    assert.equal((await give(ally.token)).status, 403);
    assert.equal((await give(medic.token)).status, 200);
    assert.equal((await give(medic.token)).status, 409);
    assert.equal(random.mock.callCount(), 4);
    const { state } = await restore();
    assert.equal(state.combat?.turn?.action, "other");
    const recovered = state.characters.find(({ name }) => name === "Bri")!;
    assert.equal(recovered.hp, recovered.maxHp);
    assert.equal(recovered.life, undefined);
    assert.equal(state.combat?.combatants.find(({ id }) => id === recovered.id)?.conditions.includes("unconscious"), false);
    const remaining = state.characters.find(({ name }) => name === "Ada")!.supplies!;
    assert.equal(remaining.healingPotions, 1);
    assert.deepEqual(remaining.inventory, []);
  });

  for (const trigger of ["move", "retreat", "readied", "legendary"] as const)
  it(`restores concentration after an off-turn hit during ${trigger} and resumes once`, async t => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const mover = await join("Ada", "cleric", ["guiding_bolt"], 48000);
    const ally = await join("Ren", "fighter", []);
    const legendary = trigger === "legendary";
    const dice = [0.99, 0.6, 0, 0];
    const layout = encounterLayout("close-quarters");
    layout.enemyStart = "middle";
    if (trigger === "retreat") layout.zones.find(z => z.id === "party")!.exit = true;
    const combat = startCombat({ characters: [mover.hero, ally.hero], layout,
      monsters: [{ kind: legendary ? "adult_black_dragon" : "ogre", count: 2 }], rng: () => dice.shift()! });
    const actor = combat.combatants[0];
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "ward", spell: "shield_of_faith", targetId: actor.id, expiresRound: 10, saveModifier: 2 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: mover.token,
      body: { turnId: combatTurn(combat).id, ...input } });
    dice.push(0.9, 0, 0, 0.1);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected roll during interruption"); return dice.shift()!; });
    if (trigger === "readied") {
      assert.equal((await act({ kind: "ready-move", trigger: "On the signal" })).status, 200);
      assert.equal((await act({ kind: "end-turn" })).status, 200);
      assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token, body: { targetId: actor.id } })).status, 200);
      const ready = getCombat(host.state.campaign.id)!.pendingReaction!;
      assert.equal((await react(mover.token, ready.id, { response: "ready-move", zoneIds: ["exit", "party", "middle"] })).status, 200);
    } else {
      const result = await act(legendary ? { kind: "end-turn" } : { kind: trigger, expectedMovementSpent: 0,
        ...(trigger === "move" && { zoneId: "exit" }) });
      assert.equal(result.status, 200, JSON.stringify(result.body));
    }
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const focus = saved().pendingReaction;
    assert.ok(focus?.kind === "save" && focus.monsterSave?.kind === "concentration");
    assert.equal(focus.monsterSave.sourceId, saved().combatants[2].id);
    assert.equal(focus.inspired?.natural, 3);
    assert.equal(saved().combatants[0].zoneId, "party");
    const hp = saved().combatants[0].hp;
    assert.ok(hp < mover.hero.hp);
    dice.push(0.99, 0); // Inspiration succeeds, then the second enemy misses.
    assert.equal((await react(owner, focus.id, { response: "inspire-save" })).status, 200);
    assert.equal((await react(owner, focus.id, { response: "pass" })).status, 409);
    const after = saved();
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.combatants[0].hp, hp);
    assert.equal(after.turnIndex, trigger === "move" ? 0 : 1);
    assert.equal(after.turn?.movementSpent ?? 0, trigger === "move" ? 10 : 0);
    if (trigger === "retreat") assert.equal(after.combatants[0].withdrawn, true);
    else {
      assert.equal(after.combatants[0].concentration?.spell, "shield_of_faith");
      assert.equal(after.combatants[0].zoneId, legendary ? "party" : trigger === "move" ? "exit" : "middle");
    }
    for (const enemy of after.combatants.slice(2)) {
      if (legendary) assert.equal(enemy.legendaryActionsSpent, 1);
      else assert.equal(enemy.reactionSpent, true);
    }
    assert.equal(dice.length, 0);
  });

  it("restores a legendary Tail hit at Shield without replaying end-of-turn damage or earlier attacks", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["shield"]);
    const witness = await join("Bri", "wizard", ["magic_missile"]);
    const initiative = [0.99, 0.85, 0, 0];
    const combat = startCombat({ characters: [wizard.hero, witness.hero], monsters: [{ kind: "adult_black_dragon", count: 2 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].acidArrows = [1];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const hit = (Math.max(2, wizard.hero.ac - 11) - 0.5) / 20;
    const rolls = [0, hit];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Only the end-of-turn damage and the next Tail roll should occur");
      return rolls.shift()!;
    });
    const end = await api("POST", "/api/table/combat/actions", {
      token: wizard.token, body: { kind: "end-turn", turnId: combatTurn(combat).id },
    });
    assert.equal(end.status, 200, JSON.stringify(end.body));
    const waiting = await table(wizard.token);
    const prompt = waiting.combat?.pendingShield;
    assert.ok(prompt?.legendaryAttack);
    assert.equal(waiting.combat?.turn?.id, combat.turn?.id);
    assert.equal(waiting.characters.find(({ id }) => id === wizard.hero.id)?.hp, wizard.hero.hp - 1);
    const copy = await restore();
    assert.deepEqual(copy.state.combat?.pendingShield?.attack, prompt.attack);
    assert.notEqual(copy.state.combat?.pendingShield?.attackerId, prompt.attackerId);
    rolls.push(hit);
    assert.equal((await react(wizard.token, prompt.id, { response: "cast", slotLevel: 1 })).status, 200);
    assert.equal((await react(wizard.token, prompt.id, { response: "cast", slotLevel: 1 })).status, 409);
    const after = await table(wizard.token);
    assert.equal(after.turn.activeCombatantId, witness.hero.id);
    assert.deepEqual(after.combat?.combatants.slice(2).map(({ legendaryActionsSpent }) => legendaryActionsSpent), [1, 1]);
    assert.equal(after.characters.find(({ id }) => id === wizard.hero.id)?.hp, wizard.hero.hp - 1);
    assert.deepEqual(after.characters.find(({ id }) => id === wizard.hero.id)?.slotsUsed, [1]);
    assert.equal(rolls.length, 0);
  });

  for (const defense of ["uncanny-dodge", "hellish-rebuke"] as const) it(`queues Ready in initiative order after ${defense} during movement`, async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const first = await join("Ada", "wizard", ["shield"]);
    const second = await join("Bri", "wizard", ["shield"]);
    const mover = defense === "hellish-rebuke" ? await join("Ren", "warlock", ["hellish_rebuke"]) : await (async () => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name: "Ren" },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token,
        body: { name: "Ren", className: "rogue", ancestry: "Human" } });
      const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
        token: host.token, body: { amount: 6500 },
      });
      return { token, hero: (leveled.body as { character: Character }).character };
    })();
    const rolls = [0.99, 0.75, 0.4, 0];
    const combat = startCombat({ characters: [first.hero, second.hero, mover.hero], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" }, rng: () => rolls.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    for (const watcher of [first, second]) {
      const turnId = combatTurn((await table(host.token)).combat!).id;
      assert.equal((await act(watcher.token, turnId, { kind: "ready-move", enemyAttacksWithinFeet: 5,
        trigger: "A goblin attacks" })).status, 200);
      assert.equal((await act(watcher.token, turnId, { kind: "end-turn" })).status, 200);
    }
    const turnId = combatTurn((await table(host.token)).combat!).id;
    rolls.push(0.88, 0);
    const random = t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await act(mover.token, turnId, { kind: "move", zoneId: "exit", expectedMovementSpent: 0 })).status, 200);
    const pending = (await settled(host.token)).combat!.pendingReaction;
    assert.equal(pending?.kind, defense);
    const response = defense === "uncanny-dodge" ? { response: defense } : { response: "cast", slotLevel: 1 };
    assert.equal((await react(mover.token, pending.id, response)).status, 200);
    const waiting = (await settled(host.token)).combat!;
    assert.equal(waiting.pendingReaction?.targetId, first.hero.id);
    assert.deepEqual(waiting.turn?.readyQueue, [second.hero.id]);
    const before = random.mock.callCount();
    const copy = await restore();
    await startSession(copy.token);
    for (const index of [0, 1]) {
      const paused = (await settled(copy.token)).combat!;
      assert.equal(paused.pendingReaction?.kind, "ready-move");
      assert.equal(paused.pendingReaction.targetId, paused.combatants[index].id);
      assert.equal(paused.combatants[2].zoneId, "party");
      assert.equal((await react(copy.token, paused.pendingReaction.id, { response: "pass" })).status, 200);
    }
    const after = (await settled(copy.token)).combat!;
    assert.equal(after.combatants[2].hp, waiting.combatants[2].hp);
    assert.equal(after.combatants[2].zoneId, "exit");
    assert.equal(after.turn?.movementSpent, 10);
    assert.equal(random.mock.callCount(), before);
  });

  for (const retreat of [false, true]) it(`restores Ready between opportunity attacks during ${retreat ? "retreat" : "movement"}`, async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const watcher = await join("Ada", "wizard", ["magic_missile"]);
    const mover = await join("Bri", "wizard", ["shield"]);
    const next = await join("Ren", "warlock", ["hellish_rebuke"]);
    const rolls = [0.99, 0.8, 0.6, 0, 0];
    const layout = encounterLayout("close-quarters");
    layout.enemyStart = "middle";
    if (retreat) {
      layout.zones.find(({ id }) => id === "party")!.exit = true;
    }
    const combat = startCombat({ characters: [watcher.hero, mover.hero, next.hero],
      monsters: [{ kind: "goblin", count: 2 }], layout, rng: () => rolls.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    assert.equal((await act(watcher.token, first, { kind: "ready-move", enemyAttacksWithinFeet: 5,
      trigger: "A goblin attacks" })).status, 200);
    assert.equal((await act(watcher.token, first, { kind: "end-turn" })).status, 200);
    const turn = combatTurn((await table(host.token)).combat!).id;
    rolls.push((mover.hero.ac - 3 - 0.5) / 20);
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Only one roll per opportunity attack");
      return rolls.shift()!;
    });
    const move = await act(mover.token, turn, retreat ? { kind: "retreat", expectedMovementSpent: 0 } :
      { kind: "move", zoneId: "exit", expectedMovementSpent: 0 });
    assert.equal(move.status, 200, JSON.stringify(move.body));
    const shield = (await settled(host.token)).combat?.pendingShield;
    assert.ok(shield?.departure);
    assert.equal((await react(mover.token, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const waiting = (await settled(host.token)).combat!;
    assert.equal(waiting.pendingReaction?.kind, "ready-move");
    assert.equal(waiting.pendingReaction.triggerSourceId, waiting.combatants[3].id);
    assert.equal(waiting.turn?.readyDeparture?.destination, retreat ? null : "exit");
    assert.equal(waiting.combatants[1].zoneId, "party");
    assert.equal(waiting.turn?.movementSpent ?? 0, 0);
    const copy = await restore();
    const saved = copy.state.combat!.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    assert.equal(saved.triggerSourceId, copy.state.combat!.combatants[3].id);
    assert.equal(copy.state.combat!.turn?.readyDeparture?.attackerId, saved.triggerSourceId);
    await startSession(copy.token);
    rolls.push(0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const second = (await settled(copy.token)).combat!;
    assert.equal(second.pendingReaction?.kind, "ready-move");
    assert.equal(second.pendingReaction.triggerSourceId, second.combatants[4].id);
    assert.equal(second.combatants[1].zoneId, "party");
    const owner = await reclaim(copy, "Ada");
    assert.equal((await react(owner, second.pendingReaction.id, { response: "ready-move", zoneId: "middle" })).status, 200);
    const after = await settled(copy.token);
    assert.equal(after.combat?.pendingReaction, undefined);
    assert.equal(after.combat?.turn?.readyDeparture, undefined);
    assert.equal(after.combat?.turnIndex, retreat ? 2 : 1);
    assert.equal(after.combat?.combatants[0].zoneId, "middle");
    assert.equal(after.combat?.combatants[0].reactionSpent, true);
    assert.equal(Boolean(after.combat?.combatants[1].withdrawn), retreat);
    if (!retreat) {
      assert.equal(after.combat?.combatants[1].zoneId, "exit");
      assert.equal(after.combat?.turn?.movementSpent, 10);
    }
    assert.deepEqual(after.characters.find(({ name }) => name === "Bri")?.slotsUsed, [1]);
    assert.equal(rolls.length, 0);
  });

  it("restores Ready between legendary attacks without replaying the hero's turn ending", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const watcher = await join("Bri", "wizard", ["magic_missile"]);
    const ending = await join("Ada", "wizard", ["shield"]);
    const next = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.85, 0.6, 0, 0];
    const layout = encounterLayout("close-quarters");
    layout.zones.push({ id: "gallery", name: "Gallery" });
    layout.paths.push({ from: "gallery", to: "enemy", feet: 20 });
    const combat = startCombat({ characters: [watcher.hero, ending.hero, next.hero],
      monsters: [{ kind: "adult_black_dragon", count: 2 }], layout, rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].zoneId = "gallery";
    combat.combatants[1].acidArrows = [1];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "The handoff must only roll once for each Tail and the end-of-turn damage");
      return rolls.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    assert.equal((await act(watcher.token, first, { kind: "ready-move", enemyAttacksWithinFeet: 30,
      trigger: "A dragon attacks" })).status, 200);
    assert.equal((await act(watcher.token, first, { kind: "end-turn" })).status, 200);
    const defender = (await table(host.token)).combat!;
    const hit = (Math.max(2, ending.hero.ac - 11) - 0.5) / 20;
    rolls.push(0, hit);
    assert.equal((await act(ending.token, combatTurn(defender).id, { kind: "end-turn" })).status, 200);
    const shield = (await settled(host.token)).combat?.pendingShield;
    assert.ok(shield?.legendaryAttack);
    assert.equal((await react(ending.token, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const firstTail = (await settled(host.token)).combat!;
    assert.equal(firstTail.pendingReaction?.kind, "ready-move");
    assert.equal(firstTail.pendingReaction.automatic, "enemy-finished-attack");
    assert.equal(firstTail.pendingReaction.triggerSourceId, firstTail.combatants[3].id);
    assert.equal(firstTail.turn?.legendaryReadyResumeIndex, 4);
    assert.equal(firstTail.combatants[1].hp, ending.hero.hp - 1);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    assert.equal(saved.triggerSourceId, copy.state.combat?.combatants[3].id);
    assert.notEqual(saved.triggerSourceId, firstTail.pendingReaction.triggerSourceId);
    await startSession(copy.token);
    rolls.push(0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const secondTail = (await settled(copy.token)).combat!;
    assert.equal(secondTail.pendingReaction?.kind, "ready-move");
    assert.equal(secondTail.pendingReaction.triggerSourceId, secondTail.combatants[4].id);
    assert.equal(secondTail.turn?.id, copy.state.combat?.turn?.id);
    const moved = await react(await reclaim(copy, "Bri"), secondTail.pendingReaction.id, { response: "ready-move", zoneId: "enemy" });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const after = (await settled(copy.token)).combat!;
    assert.equal(after.turnIndex, 2);
    assert.equal(after.combatants[0].zoneId, "enemy");
    assert.equal(after.combatants[0].reactionSpent, true);
    assert.equal(after.combatants[1].hp, ending.hero.hp - 1);
    assert.deepEqual(after.combatants.slice(3).map(({ legendaryActionsSpent }) => legendaryActionsSpent), [1, 1]);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.turn?.legendaryReadyResumeIndex, undefined);
    assert.equal(rolls.length, 0);
  });

  it("queues Shield in initiative order for split player Magic Missile and restores the allocations", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile"]);
    const first = await join("Bri", "wizard", ["shield"]);
    const second = await join("Ren", "wizard", ["shield"]);
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, first.hero, second.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Magic Missile cannot roll its darts before the last Shield response");
      return dice.shift()!;
    });
    const targetIds = [second.hero.id, first.hero.id, first.hero.id];
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "magic_missile", slotLevel: 1, turnId: combatTurn(combat).id, targetIds,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const prompt = (await table(first.token)).combat?.pendingReaction;
    assert.equal(prompt?.kind, "magic-missile-shield");
    assert.equal(prompt.targetId, first.hero.id);
    assert.equal((await react(second.token, prompt.id, { response: "pass" })).status, 403);
    assert.equal((await react(first.token, prompt.id, { response: "cast", slotLevel: 1 })).status, 200);
    const waiting = await table(second.token);
    const secondPrompt = waiting.combat?.pendingReaction;
    assert.equal(secondPrompt?.kind, "magic-missile-shield");
    assert.equal(secondPrompt.targetId, second.hero.id);
    assert.deepEqual(waiting.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, []);
    const copy = await restore();
    const remapped = copy.state.combat?.pendingReaction;
    assert.equal(remapped?.kind, "magic-missile-shield");
    const restoredFirst = copy.state.characters.find(({ name }) => name === "Bri")!;
    assert.deepEqual(remapped.heroCast?.targetIds, [remapped.targetId, restoredFirst.id, restoredFirst.id]);
    assert.deepEqual(restoredFirst.slotsUsed, [1]);
    dice.push(0, 0, 0);
    assert.equal((await react(second.token, secondPrompt.id, { response: "pass" })).status, 200);
    const after = await table(caster.token);
    assert.equal(after.combat?.pendingReaction, undefined);
    assert.deepEqual(after.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, [1]);
    assert.equal(after.characters.find(({ id }) => id === first.hero.id)?.hp, first.hero.hp);
    assert.equal(after.characters.find(({ id }) => id === second.hero.id)?.hp, second.hero.hp - 2);
  });

  it("resolves visible writing only for a warlock who knows Eyes of the Rune Keeper", async () => {
    const { host, join, restore } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["charm_person"], 300);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const read = async (state: TableState, hero: Character) => {
      const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
      return tools.eyes_of_the_rune_keeper.execute!({ writing: "the open ledger", visible: true }, {} as never);
    };
    const denied = await read(await table(host.token), warlock.hero);
    assert.ok("ok" in denied && !denied.ok);
    const learned = await api("POST", `/api/table/characters/${warlock.hero.id}/supplies`, { token: warlock.token, body: {
      kind: "invocation", invocation: "eyes_of_the_rune_keeper", revision: characterSupplies(warlock.hero).revision,
    } });
    assert.equal(learned.status, 200);
    const copy = await restore();
    const accepted = await read(await table(copy.token), copy.state.characters[0]);
    assert.ok("ok" in accepted && accepted.ok);
    assert.match(accepted.summary, /regardless of its language/);
  });

  it("casts and restores at-will invocations with no available Pact Magic slots", async () => {
    const { host, join, restore } = await reactionTable();
    const vale = await join("Vale", "warlock", ["charm_person"], 300);
    const ada = await join("Ada", "warlock", ["charm_person"], 300);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const { updateCharacter } = await import("../src/db");
    const learn = async (owner: typeof vale, hero: Character, invocation: string) => {
      const response = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: owner.token, body: {
        kind: "invocation", invocation, revision: characterSupplies(hero).revision,
      } });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response.body as Character;
    };
    const beastSpeech = await learn(vale, vale.hero, "beast_speech");
    const eldritchSight = await learn(vale, beastSpeech, "eldritch_sight");
    const mask = await learn(ada, ada.hero, "mask_of_many_faces");
    const mistyVisions = await learn(ada, mask, "misty_visions");
    for (const hero of [eldritchSight, mistyVisions]) updateCharacter({ ...hero, slotsUsed: [2] });
    const state = await table(host.token);
    const tool = (hero: Character) =>
      buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id)).cast_spell;
    const explorationSpell = { target: "The courtyard", sceneConfirmed: true as const };
    const cast = tool(eldritchSight);
    assert.equal(cast.resolve({ spell: "disguise_self", explorationSpell }).ok, false);
    assert.equal(cast.resolve({ spell: "speak_with_animals", explorationSpell: { ...explorationSpell, ritual: true } }).ok, false);
    assert.equal(cast.resolve({ spell: "detect_magic", slotLevel: 1, explorationSpell }).ok, false);
    for (const spell of ["speak_with_animals", "detect_magic", "disguise_self", "silent_image"] as const) {
      const influence = spell === "silent_image" ? { spell, image: "A false screen", cubeFeet: 10 } : undefined;
      const result = (spell === "disguise_self" || spell === "silent_image" ? tool(mistyVisions) : cast)
        .resolve({ spell, explorationSpell: { ...explorationSpell, influence } });
      assert.ok(result.ok, "error" in result ? result.error : undefined);
      assert.match(result.summary, /at will \(no slot\)/);
    }
    const copy = await restore();
    const restoredVale = copy.state.characters.find(({ name }) => name === vale.hero.name)!;
    const restoredAda = copy.state.characters.find(({ name }) => name === ada.hero.name)!;
    for (const hero of [restoredVale, restoredAda]) {
      assert.deepEqual(hero.slotsUsed, [2]);
      assert.deepEqual(hero.preparedSpells, ["charm_person"]);
    }
    assert.deepEqual(restoredVale.supplies?.invocations?.known, ["beast_speech", "eldritch_sight"]);
    assert.deepEqual(restoredAda.supplies?.invocations?.known, ["mask_of_many_faces", "misty_visions"]);
    const progress = copy.state.play.progress;
    assert.equal(progress.activityMinutes ?? 0, 0);
    const effects = progress.explorationSpells ?? [];
    assert.deepEqual(effects.map(effect => [effect.spell, (effect.expiresMinute ?? 0) - progress.elapsedMinutes, Boolean(effect.concentration)]), [
      ["speak_with_animals", 10, false], ["detect_magic", 10, true], ["disguise_self", 60, false], ["silent_image", 10, true],
    ]);
    assert.equal(effects.find(effect => effect.spell === "detect_magic")?.casterId, restoredVale.id);
    assert.equal(effects.find(effect => effect.spell === "disguise_self")?.casterId, restoredAda.id);
  });

  it("casts Armor of Shadows and Fiendish Vigor in combat and restores both effects", async t => {
    const { host, join, restore } = await reactionTable();
    const ward = await join("Vale", "warlock", ["charm_person"], 900);
    const vigor = await join("Ada", "warlock", ["charm_person"], 900);
    const changeSupplies = (owner: typeof ward, hero: Character, body: object) =>
      api("POST", `/api/table/characters/${hero.id}/supplies`, { token: owner.token, body: {
        ...body, revision: characterSupplies(hero).revision,
      } });
    const armor = await changeSupplies(ward, ward.hero, { kind: "invocation", invocation: "armor_of_shadows" });
    assert.equal(armor.status, 200);
    const unequipped = await changeSupplies(ward, armor.body as Character, { kind: "equip", slot: "armor", item: null });
    assert.equal(unequipped.status, 200, JSON.stringify(unequipped.body));
    const learned = await changeSupplies(vigor, vigor.hero, { kind: "invocation", invocation: "fiendish_vigor" });
    assert.equal(learned.status, 200);
    const warded = { ...unequipped.body as Character, slotsUsed: [0, 2] };
    const vigorous = { ...learned.body as Character, slotsUsed: [0, 2] };
    const { updateCharacter, saveCombat, getCombat } = await import("../src/db");
    updateCharacter(warded);
    updateCharacter(vigorous);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [warded, vigorous], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    saveCombat(host.state.campaign.id, combat);
    const act = (owner: typeof ward, body: object) => api("POST", "/api/table/combat/actions", { token: owner.token, body: {
      ...body, turnId: combatTurn(getCombat(host.state.campaign.id)!).id,
    } });
    const mageArmor = { kind: "spell", spell: "mage_armor", targetId: warded.id };
    assert.equal((await act(ward, { ...mageArmor, targetId: vigorous.id })).status, 409);
    assert.equal((await act(ward, { ...mageArmor, slotLevel: 2 })).status, 409);
    const castArmor = await act(ward, mageArmor);
    assert.equal(castArmor.status, 200, JSON.stringify(castArmor.body));
    assert.equal(getCombat(host.state.campaign.id)?.turn?.action, "leveled-spell");
    assert.equal((await act(ward, mageArmor)).status, 409);
    assert.equal((await act(ward, { kind: "end-turn" })).status, 200);
    const dice = [0.5];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const falseLife = { kind: "spell", spell: "false_life", targetId: vigorous.id };
    assert.equal((await act(vigor, { ...falseLife, slotLevel: 2 })).status, 409);
    const castVigor = await act(vigor, falseLife);
    assert.equal(castVigor.status, 200, JSON.stringify(castVigor.body));
    const copy = (await restore()).state;
    const restored = copy.combat!;
    assert.equal(combatArmorClass(restored, restored.combatants[0]), 13 + Math.floor((warded.abilities.dex - 10) / 2));
    assert.equal(restored.combatants[0].timedEffects?.find(effect => effect.spell === "mage_armor")?.expiresRound, combat.round + 4800);
    assert.deepEqual(restored.combatants[1].temporaryHp, { amount: 7, expiresRound: combat.round + 600 });
    for (const hero of copy.characters) {
      assert.deepEqual(hero.slotsUsed, [0, 2]);
      assert.deepEqual(hero.preparedSpells, ["charm_person"]);
    }
    assert.equal(dice.length, 0);
  });

  it("carries Armor of Shadows and remaining Fiendish Vigor HP from exploration through initiative and backup", async t => {
    const { host, join, restore } = await reactionTable();
    const owner = await join("Vale", "warlock", ["charm_person"], 900);
    let hero = owner.hero;
    const change = async (body: object) => {
      const result = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: owner.token, body: {
        ...body, revision: characterSupplies(hero).revision,
      } });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      hero = result.body as Character;
    };
    await change({ kind: "invocation", invocation: "armor_of_shadows" });
    await change({ kind: "invocation", invocation: "fiendish_vigor" });
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const state = await table(owner.token);
    const context = createToolContext(state.campaign, state.players, state.characters, state.me, hero.id);
    const tools = buildTools(context);
    const scene = { target: hero.name, sceneConfirmed: true as const };
    const armor = { spell: "mage_armor" as const, explorationSpell: { ...scene, wardTargetId: hero.id } };
    assert.equal(tools.cast_spell.resolve(armor).ok, false, "Armor of Shadows requires an unarmored warlock");
    await change({ kind: "equip", slot: "armor", item: null });
    assert.equal(tools.cast_spell.resolve(armor).ok, true);
    const dice = [0.99, 0];
    t.mock.method(Math, "random", () => dice.shift() ?? 0);
    const vigor = { spell: "false_life" as const, explorationSpell: scene };
    assert.equal(tools.cast_spell.resolve({ ...vigor, slotLevel: 2 }).ok, false);
    assert.equal(tools.cast_spell.resolve(vigor).ok, true);
    const smaller = tools.cast_spell.resolve(vigor);
    assert.ok(smaller.ok && smaller.summary.includes("keeps 8 temporary HP"));
    const wound = { targetId: hero.id, amount: 2, reason: "The spring trap snaps closed" };
    await tools.apply_damage.execute!(wound, {} as never);
    let saved = await table(owner.token);
    assert.equal(saved.characters[0].hp, hero.hp);
    assert.equal(saved.play.progress.explorationSpells?.find(effect => effect.spell === "false_life")?.falseLifeHp, 6);
    assert.deepEqual(saved.characters[0].slotsUsed, hero.slotsUsed);
    dice.push(0.99, 0);
    const started = await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "An ogre emerges.",
    } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    saved = await table(owner.token);
    const battle = saved.combat!;
    assert.equal(battle.combatants[0].temporaryHp?.amount, 6);
    assert.equal(combatArmorClass(battle, battle.combatants[0]), 13 + Math.floor((hero.abilities.dex - 10) / 2));
    const encounter = buildTools(createToolContext(saved.campaign, saved.players, saved.characters, saved.me, hero.id));
    await encounter.apply_damage.execute!({ ...wound, amount: 3 }, {} as never);
    const copy = (await restore()).state;
    assert.equal(copy.combat!.combatants[0].temporaryHp?.amount, 3);
    assert.equal(copy.play.progress.explorationSpells?.find(effect => effect.spell === "false_life")?.falseLifeHp, 3);
    assert.equal(copy.combat!.combatants[0].timedEffects?.find(effect => effect.spell === "mage_armor")?.expiresRound, 4801);
    const ended = await encounter.end_combat.execute!({ reason: "The ogre runs away." }, {} as never);
    assert.ok("ok" in ended && ended.ok);
    const after = await table(owner.token);
    assert.equal(after.play.progress.explorationSpells?.find(effect => effect.spell === "false_life")?.falseLifeHp, 3);
    const returned = await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "The ogre returns.",
    } });
    assert.equal(returned.status, 200, JSON.stringify(returned.body));
    assert.equal((await table(owner.token)).combat?.combatants.find(actor => actor.id === hero.id)?.temporaryHp?.amount, 3);
  });

  it("spends slots for exploration wards and restores Extended and Distant Spell", async t => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["mage_armor", "false_life"], 2700);
    const ally = await join("Bri", "monk", []);
    let hero = caster.hero;
    for (const option of ["distant", "extended"]) {
      const trained = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option, revision: characterSupplies(hero).revision,
      } });
      assert.equal(trained.status, 200);
      hero = trained.body as Character;
    }
    const state = await table(caster.token);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const { cast_spell } = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
    const armor = { target: ally.hero.name, wardTargetId: ally.hero.id, sceneConfirmed: true as const };
    assert.equal(cast_spell.resolve({ spell: "mage_armor", metamagic: "distant", explorationSpell: { ...armor, distantFeet: 31 } }).ok, false);
    assert.equal(cast_spell.resolve({ spell: "mage_armor", metamagic: "distant", explorationSpell: { ...armor, distantFeet: 30 } }).ok, true);
    assert.equal(cast_spell.resolve({ spell: "mage_armor", metamagic: "extended", explorationSpell: armor }).ok, true);
    t.mock.method(Math, "random", () => 0);
    assert.equal(cast_spell.resolve({ spell: "false_life", metamagic: "extended", slotLevel: 2,
      explorationSpell: { target: hero.name, sceneConfirmed: true } }).ok, true);
    const copy = (await restore()).state;
    const effects = copy.play.progress.explorationSpells!;
    const restoredArmor = effects.find(effect => effect.spell === "mage_armor");
    assert.equal(restoredArmor?.wardTargetId, copy.characters.find(hero => hero.name === ally.hero.name)!.id);
    assert.equal(restoredArmor?.expiresMinute, 960);
    assert.equal(effects.find(effect => effect.spell === "false_life")?.expiresMinute, 120);
    assert.equal(effects.find(effect => effect.spell === "false_life")?.falseLifeHp, 10);
    const sheet = copy.characters.find(character => character.name === hero.name)!;
    assert.deepEqual(sheet.slotsUsed, [2, 1]);
    assert.equal(sheet.supplies?.sorceryPointsSpent, 3);
  });

  it("checks standing and running exploration jumps, Second-Story Work, and Step of the Wind ki", async () => {
    const { join, restore } = await reactionTable();
    const rogue = await join("Vale", "rogue", [], 900);
    const monk = await join("Bri", "monk", [], 300);
    const wizard = await join("Ada", "wizard", ["jump"]);
    const trained = await api("POST", `/api/table/characters/${rogue.hero.id}/martial-training`, { token: rogue.token, body: {
      kind: "archetype", archetype: "thief",
    } });
    assert.equal(trained.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const tools = async (owner: typeof rogue) => {
      const state = await table(owner.token);
      return buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, owner.hero.id));
    };
    const path = { landing: "the opposite bank", kind: "long" as const, pathConfirmed: true as const };
    const thief = (await tools(rogue)).exploration_jump.resolve;
    const strength = rogue.hero.abilities.str;
    const dexterity = Math.floor((rogue.hero.abilities.dex - 10) / 2);
    assert.equal(thief({ ...path, feet: Math.floor(strength / 2) + 1, runUpFeet: 0 }).ok, false);
    assert.equal(thief({ ...path, feet: strength + 1, runUpFeet: 9 }).ok, false);
    assert.ok(dexterity > 0);
    assert.equal(thief({ ...path, feet: strength + dexterity, runUpFeet: 10 }).ok, true);
    const cast = (await tools(wizard)).cast_spell.resolve({ spell: "jump", explorationSpell: {
      target: monk.hero.name, wardTargetId: monk.hero.id, sceneConfirmed: true,
    } });
    assert.equal(cast.ok, true);
    const empowered = (await tools(monk)).exploration_jump.resolve;
    assert.equal(empowered({ ...path, feet: 31, runUpFeet: 10, step: "disengage" }).ok, false);
    assert.equal(empowered({ ...path, feet: 31, runUpFeet: 10, step: "dash" }).ok, true);
    const copy = (await restore()).state;
    assert.equal(copy.characters.find(hero => hero.name === monk.hero.name)?.supplies?.kiSpent, 1);
  });

  it("carries a pact weapon and its grip between free play, combat, and restored backups", async t => {
    const { host, join, restore } = await reactionTable();
    const owner = await join("Vale", "warlock", ["charm_person"], 900);
    let hero = owner.hero;
    const use = async (body: object, status = 200) => {
      const result = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: owner.token, body: {
        ...body, revision: characterSupplies(hero).revision,
      } });
      assert.equal(result.status, status, JSON.stringify(result.body));
      if (status === 200) hero = result.body as Character;
    };
    const change = (choice: object, status = 200) => use({ kind: "pact-weapon", change: choice }, status);
    await use({ kind: "pact-blade" });
    await change({ kind: "conjure", weapon: "longsword" }, 409);
    await use({ kind: "equip", slot: "weapon", item: null });
    await change({ kind: "conjure", weapon: "longbow" }, 409);
    await change({ kind: "conjure", weapon: "longsword" });
    const equipped = characterSupplies(hero).equipment;
    await change({ kind: "grip", twoHanded: true });
    assert.deepEqual(characterSupplies(hero).equipment, equipped);
    const copy = (await restore()).state;
    assert.deepEqual(copy.characters[0].supplies?.conjuredPactWeapon, { weapon: "longsword", twoHanded: true });
    t.mock.method(Math, "random", () => 0);
    const started = await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "The ogre appears.",
    } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const active = await table(owner.token);
    const battle = active.combat!;
    const actor = battle.combatants.find(actor => actor.id === hero.id)!;
    assert.equal(actor.pactWeaponTwoHanded, true);
    assert.equal(characterWeapon(hero, actor).damage, "1d10");
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const tools = buildTools(createToolContext(active.campaign, active.players, active.characters, active.me, hero.id));
    const ended = await tools.end_combat.execute!({ reason: "The ogre flees." }, {} as never);
    assert.ok("ok" in ended && ended.ok);
    hero = (await table(owner.token)).characters[0];
    assert.deepEqual(hero.supplies?.conjuredPactWeapon, { weapon: "longsword", twoHanded: true });
    await change({ kind: "dismiss" });
    assert.equal((await restore()).state.characters[0].supplies?.conjuredPactWeapon, undefined);
  });

  it("restores a conjured pact weapon and uses its reach, proficiency, and magical damage", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["charm_person"], 900);
    const url = `/api/table/characters/${warlock.hero.id}/supplies`;
    const chosen = await api("POST", url, { token: warlock.token, body: {
      kind: "pact-blade", revision: characterSupplies(warlock.hero).revision,
    } });
    assert.equal(chosen.status, 200);
    const hero = chosen.body as Character;
    assert.equal((await api("POST", url, { token: warlock.token, body: {
      kind: "pact-chain", revision: characterSupplies(hero).revision,
    } })).status, 409);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "specter", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    combat.combatants[1].conditions.push("stunned");
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, state: typeof combat, body: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId: combatTurn(state).id } });
    const conjure = { kind: "conjure-pact-weapon", weapon: "whip" };
    assert.equal((await act(warlock.token, combat, conjure)).status, 409);
    assert.equal((await act(warlock.token, combat, {
      kind: "change-weapon", hand: "weapon", item: null, spendAction: false, revision: characterSupplies(hero).revision,
    })).status, 200);
    assert.equal((await act(warlock.token, combat, { ...conjure, weapon: "longbow" })).status, 409);
    const summoned = await act(warlock.token, combat, conjure);
    assert.equal(summoned.status, 200, JSON.stringify(summoned.body));
    assert.equal(getCombat(host.state.campaign.id)?.turn?.action, "other");
    const copy = await restore();
    const owner = await reclaim(copy, warlock.hero.name);
    await startSession(copy.token);
    const restored = copy.state.combat!;
    const saved = copy.state.characters[0];
    const weapon = characterWeapon(saved, restored.combatants[0]);
    assert.equal(restored.combatants[0].pactWeapon, "whip");
    assert.equal(weapon.reach, 10);
    assert.equal(weapon.magical, true);
    assert.equal(weapon.attackBonus, weapon.modifier + saved.proficiencyBonus);
    assert.deepEqual(saved.supplies?.equipment?.items, hero.supplies?.equipment?.items);
    assert.equal(saved.supplies?.equipment?.weapon, null);
    assert.equal((await act(owner, restored, { kind: "end-turn" })).status, 200);
    const next = (await settled(owner)).combat!;
    assert.equal(next.turnIndex, 0);
    const beforeHit = getCombat(copy.state.campaign.id)!.combatants[1].hp;
    const dice = [0.9, 0.9, 0.75];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const attack = await act(owner, next, { kind: "attack", targetId: next.combatants[1].id });
    assert.equal(attack.status, 200, JSON.stringify(attack.body));
    const hit = (await table(owner)).combat!.turn!.pendingAttack!;
    assert.equal((await act(owner, next, { kind: "roll-attack-damage", id: hit.id })).status, 200);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.combatants[1].hp, beforeHit - (4 + weapon.modifier));
    assert.equal((await act(owner, after, { kind: "dismiss-pact-weapon" })).status, 200);
    const dismissed = getCombat(copy.state.campaign.id)!;
    assert.equal(dismissed.combatants[0].pactWeapon, undefined);
    assert.equal(dismissed.combatants[0].weaponReach, undefined);
    assert.equal(dismissed.turn?.action, after.turn?.action);
    assert.equal(dice.length, 0);
    assert.equal((await act(owner, dismissed, { kind: "end-turn" })).status, 200);
    const nextRound = (await settled(owner)).combat!;
    assert.equal((await act(owner, nextRound, { ...conjure, weapon: "longsword" })).status, 200);
    const sheet = (await table(owner)).characters[0];
    assert.equal((await act(owner, nextRound, {
      kind: "change-grip", twoHanded: true, revision: characterSupplies(sheet).revision,
    })).status, 200);
    const gripBackup = await api("GET", "/api/table/export", { token: copy.token });
    const gripCopy = await api("POST", "/api/campaigns/import", { body: gripBackup.body });
    assert.equal(gripCopy.status, 201, JSON.stringify(gripCopy.body));
    const gripped = (gripCopy.body as SessionResponse).state;
    const versatile = characterWeapon(gripped.characters[0], gripped.combat!.combatants[0]);
    assert.equal(versatile.damage, "1d10");
    assert.equal(versatile.twoHanded, true);
    assert.equal(gripped.characters[0].supplies?.equipment?.twoHandedGrip, undefined);
  });

  it("restores Thief of Five Fates during a Bane save and refreshes it only on a long rest", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["charm_person"], 900);
    const ally = await join("Bri", "fighter", []);
    const train = await api("POST", `/api/table/characters/${warlock.hero.id}/supplies`, { token: warlock.token, body: {
      kind: "invocation", invocation: "thief_of_five_fates", revision: characterSupplies(warlock.hero).revision,
    } });
    assert.equal(train.status, 200);
    const initiative = [0.99, 0.6, 0.3, 0.2, 0.1];
    const combat = startCombat({ characters: [train.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 3 }],
      rng: () => initiative.shift()! });
    combat.combatants[1].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const cast = (token: string, state: typeof combat, slotLevel?: number) => api("POST", "/api/table/combat/actions", { token, body: {
      kind: "multi-spell", spell: "bane", slotLevel, turnId: combatTurn(state).id, targetIds: state.combatants.slice(1).map(actor => actor.id),
    } });
    assert.equal((await cast(warlock.token, combat, 1)).status, 409);
    dice.push(0);
    const started = await cast(warlock.token, combat);
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const copy = await restore();
    const pending = copy.state.combat?.pendingReaction;
    assert.ok(pending?.kind === "save" && pending.initialSpell?.spell === "bane");
    assert.equal(pending.initialSpell.slotLevel, 2);
    assert.equal(pending.initialSpell.targets.length, 4);
    const saved = copy.state.characters.find(hero => hero.name === warlock.hero.name)!;
    assert.equal(saved.supplies?.thiefOfFiveFatesSpent, true);
    assert.equal(saved.slotsUsed[1], 1);
    dice.push(0, 0, 0);
    assert.equal((await react(copy.token, pending.id, { response: "pass" })).status, 200);
    const campaignId = copy.state.campaign.id;
    const applied = getCombat(campaignId)!;
    const focus = applied.combatants[0].concentration;
    assert.equal(focus?.spell, "bane");
    assert.ok(applied.combatants.slice(1).every(actor => actor.spellConditions?.some(effect =>
      effect.condition === "baned" && effect.concentrationId === focus?.id)));
    assert.equal(dice.length, 0);
    const owner = await reclaim(copy, warlock.hero.name);
    const currentWarlock = async () => (await table(owner)).characters.find(hero => hero.id === saved.id)!;
    assert.equal((await currentWarlock()).slotsUsed[1], 1);
    saveCombat(campaignId, null);
    await startSession(copy.token);
    const shortRest = await api("POST", `/api/table/characters/${saved.id}/supplies`, { token: owner, body: {
      kind: "short-rest", revision: characterSupplies(await currentWarlock()).revision, hitDice: 0,
    } });
    assert.equal(shortRest.status, 200, JSON.stringify(shortRest.body));
    const recovered = await currentWarlock();
    assert.equal(recovered.slotsUsed[1] ?? 0, 0);
    assert.equal(recovered.supplies?.thiefOfFiveFatesSpent, true);
    const nextInitiative = [0.99, 0.3, 0.2, 0.1];
    const next = startCombat({ characters: [recovered], monsters: [{ kind: "ogre", count: 3 }],
      rng: () => nextInitiative.shift()! });
    saveCombat(campaignId, next);
    const blocked = await cast(owner, next);
    assert.equal(blocked.status, 409);
    assert.match(JSON.stringify(blocked.body), /Thief of Five Fates is spent/);
    saveCombat(campaignId, null);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(copy.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, saved.id));
    const longRest = await tools.long_rest.execute!({ reason: "Sleep at the inn" }, {} as never);
    assert.ok("ok" in longRest && longRest.ok);
    assert.equal((await currentWarlock()).supplies?.thiefOfFiveFatesSpent, undefined);
  });

  it("records, copies, and restores Book of Ancient Secrets rituals", async () => {
    const { host, join, restore } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["charm_person"], 900);
    const url = `/api/table/characters/${warlock.hero.id}`;
    let hero = warlock.hero;
    const use = async (body: object, token = warlock.token) => {
      const result = await api("POST", `${url}/supplies`, { token, body: { ...body, revision: characterSupplies(hero).revision } });
      if (result.status === 200) hero = result.body as Character;
      return result;
    };
    const ancientSecrets = { kind: "invocation", invocation: "book_of_ancient_secrets" };
    const rituals = ["alarm", "speak_with_animals"];
    assert.equal((await use({ ...ancientSecrets, rituals })).status, 409);
    assert.equal((await use({ kind: "pact-tome", cantrips: ["guidance", "shillelagh", "fire_bolt"] })).status, 200);
    assert.equal((await use({ ...ancientSecrets, rituals: ["alarm", "alarm"] })).status, 409);
    assert.equal((await use({ ...ancientSecrets, rituals: ["alarm", "gentle_repose"] })).status, 409);
    assert.equal((await use({ ...ancientSecrets, rituals })).status, 200);
    const { updateCharacter } = await import("../src/db");
    hero = { ...hero, slotsUsed: [0, 2], supplies: { ...characterSupplies(hero), copper: 20_000 } };
    updateCharacter(hero);
    assert.equal((await use({ kind: "found-spell", spell: "gentle_repose" })).status, 403);
    assert.equal((await use({ kind: "copy-spell", spell: "gentle_repose" })).status, 409);
    assert.equal((await use({ kind: "found-spell", spell: "water_breathing" }, host.token)).status, 200);
    assert.equal((await use({ kind: "copy-spell", spell: "water_breathing" })).status, 409);
    assert.equal((await use({ kind: "found-spell", spell: "gentle_repose" }, host.token)).status, 200);
    assert.equal((await use({ kind: "copy-spell", spell: "gentle_repose" })).status, 200);
    assert.equal(hero.supplies?.copper, 10_000);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const tableState = await table(warlock.token);
    assert.equal(tableState.play.progress.activityMinutes, 240);
    const { campaign, players, characters, me } = tableState;
    const tools = buildTools(createToolContext(campaign, players, characters, me, hero.id));
    const scene = { target: "A fallen explorer", sceneConfirmed: true as const, componentAvailable: true };
    assert.equal(tools.cast_spell.resolve({ spell: "gentle_repose", explorationSpell: scene }).ok, false);
    const repose = tools.cast_spell.resolve({ spell: "gentle_repose", explorationSpell: { ...scene, ritual: true } });
    assert.ok(repose.ok, "error" in repose ? repose.error : undefined);
    const speech = tools.cast_spell.resolve({ spell: "speak_with_animals", explorationSpell: { target: "A raven", ritual: true } });
    assert.ok(speech.ok, "error" in speech ? speech.error : undefined);
    const levelUp = await api("POST", `${url}/xp`, { token: host.token, body: { amount: 1800 } });
    assert.equal(levelUp.status, 200);
    hero = (await table(warlock.token)).characters[0];
    assert.equal((await use({ kind: "invocation", invocation: "misty_visions", replace: "book_of_ancient_secrets" })).status, 200);
    const dormant = buildTools(createToolContext(campaign, players, [hero], me, hero.id));
    assert.equal(dormant.cast_spell.resolve({ spell: "gentle_repose", explorationSpell: { ...scene, ritual: true } }).ok, false);
    const copy = (await restore()).state;
    const restored = copy.characters[0];
    assert.deepEqual(restored.supplies?.invocations?.known, ["misty_visions"]);
    assert.deepEqual(restored.supplies?.ancientRituals, [...rituals, "gentle_repose"]);
    assert.deepEqual(restored.supplies?.foundSpells, ["water_breathing"]);
    assert.deepEqual(restored.preparedSpells, ["charm_person"]);
    assert.deepEqual(restored.slotsUsed, [0, 2]);
    assert.equal(restored.supplies?.copper, 10_000);
    assert.equal(copy.play.progress.activityMinutes, 260);
    assert.deepEqual(copy.play.progress.explorationSpells?.map(effect => [effect.spell, effect.casterId]), [
      ["gentle_repose", restored.id], ["speak_with_animals", restored.id],
    ]);
  });

  it("restores a Chain familiar summoned by a level 3 warlock without spending a slot", async () => {
    const { host, join, restore } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["shatter"], 900, ["eldritch_blast", "mage_hand"]);
    const url = `/api/table/characters/${warlock.hero.id}/supplies`;
    const chosen = await api("POST", url, { token: warlock.token, body: {
      kind: "pact-chain", revision: characterSupplies(warlock.hero).revision,
    } });
    assert.equal(chosen.status, 200);
    const hero = chosen.body as Character;
    assert.equal((await api("POST", url, { token: warlock.token, body: {
      kind: "pact-tome", revision: characterSupplies(hero).revision, cantrips: ["fire_bolt", "guidance", "shillelagh"],
    } })).status, 409);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(warlock.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
    const spell = "find_familiar" as const;
    const result = tools.cast_spell.resolve({ spell, explorationSpell: {
      target: "Pip", ritual: true, sceneConfirmed: true, componentAvailable: true,
      recovery: { spell, form: "pseudodragon", spirit: "fey" },
    } });
    assert.ok(result.ok, "error" in result ? result.error : undefined);
    const after = await table(host.token);
    assert.equal(after.play.progress.activityMinutes, 70);
    assert.deepEqual(after.characters.find(({ id }) => id === hero.id)?.slotsUsed, hero.slotsUsed);
    const copy = await restore();
    const restored = copy.state.characters.find(({ name }) => name === "Vale")!;
    assert.deepEqual(restored.preparedSpells, ["shatter"]);
    assert.equal(restored.supplies?.pactChain, true);
    assert.equal(copy.state.play.progress.spellCompanions?.[0].casterId, restored.id);
    assert.equal(copy.state.play.progress.spellCompanions?.[0].kind, "familiar");
    assert.match(JSON.stringify(copy.state.play.progress.spellCompanions?.[0]), /pseudodragon/);
  });

  it("deploys a Chain familiar with its own initiative, trades one attack, and remembers HP and loss through restore", async t => {
    const { host, join, restore } = await reactionTable();
    const owner = await join("Vale", "warlock", ["shatter"], 900);
    const chosen = await api("POST", `/api/table/characters/${owner.hero.id}/supplies`, { token: owner.token, body: {
      kind: "pact-chain", revision: characterSupplies(owner.hero).revision,
    } });
    assert.equal(chosen.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const toolsFor = (state: Awaited<ReturnType<typeof table>>, heroId: string) =>
      buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, heroId));
    const tools = toolsFor(await table(owner.token), owner.hero.id);
    const spell = "find_familiar" as const;
    const summoned = tools.cast_spell.resolve({ spell, explorationSpell: {
      target: "Pip", ritual: true, sceneConfirmed: true, componentAvailable: true,
      recovery: { spell, form: "sprite", spirit: "celestial" },
    } });
    assert.ok(summoned.ok);
    const rolls = [0.99, 0, 0.6];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const started = await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "The ogre arrives.", layout: "open-approach",
    } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const state = await table(owner.token);
    const battle = state.combat!;
    const [caster, familiar, ogre] = battle.combatants;
    const { getCombat } = await import("../src/db");
    const beforeHit = getCombat(host.state.campaign.id)!.combatants[2].hp;
    assert.equal(familiar.summoned?.spell, "find_familiar");
    assert.equal(familiar.summoned?.familiarSpirit, "celestial");
    assert.ok(caster.initiative > familiar.initiative && familiar.initiative > ogre.initiative);
    const act = (body: object) => api("POST", "/api/table/combat/actions", { token: owner.token, body: {
      turnId: combatTurn(battle).id, ...body,
    } });
    assert.equal((await act({ kind: "order-summons", memberIds: [familiar.id], order: { kind: "attack", targetId: ogre.id } })).status, 409);
    const strike = { kind: "chain-familiar-attack", familiarId: familiar.id, targetId: ogre.id };
    assert.equal((await act(strike)).status, 409, "The familiar cannot reach the enemy with its sword.");
    rolls.push(0.9, 0.99);
    const result = await act({ ...strike, ranged: true });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const after = await table(owner.token);
    assert.equal(after.combat?.turn?.weaponAttacks, 1);
    assert.equal(after.combat?.turn?.bonusActionUsed, undefined);
    assert.equal(after.combat?.combatants[1].reactionSpent, true);
    assert.equal(getCombat(host.state.campaign.id)!.combatants[2].hp, beforeHit - 1);
    assert.equal((await act({ ...strike, ranged: true })).status, 409);
    const live = toolsFor(after, owner.hero.id);
    await live.apply_damage.execute!({ targetId: familiar.id, amount: 1, reason: "An arena trap" }, {} as never);
    const copy = await restore();
    const pet = copy.state.combat?.combatants.find(actor => actor.summoned?.spell === spell);
    assert.ok(pet);
    assert.equal(pet.hp, 1);
    assert.equal(pet.reactionSpent, true);
    const bonded = copy.state.play.progress.spellCompanions?.[0];
    assert.ok(bonded?.kind === "familiar");
    assert.equal(bonded.hp, 1);
    const restoredTools = toolsFor(copy.state, copy.state.characters[0].id);
    await restoredTools.apply_damage.execute!({ targetId: pet.id, amount: 1, reason: "A second trap" }, {} as never);
    const lost = (await table(copy.token)).play.progress.spellCompanions?.[0];
    assert.ok(lost?.kind === "familiar" && lost.status === "lost" && lost.hp === undefined);
    await restoredTools.end_combat.execute!({ reason: "The ogre leaves." }, {} as never);
    rolls.push(0.99, 0);
    assert.equal((await api("POST", "/api/table/combat/start", { token: copy.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "The ogre returns.",
    } })).status, 200);
    assert.equal((await table(copy.token)).combat?.combatants.some(actor => actor.summoned?.spell === spell), false);
  });

  const chainActions = [
    { form: "imp", shape: "rat", movement: [20, undefined, undefined, undefined] },
    { form: "imp", shape: "raven", movement: [20, 60, undefined, undefined] },
    { form: "imp", shape: "spider", movement: [20, undefined, 20, undefined] },
    { form: "quasit", shape: "bat", movement: [10, 40, undefined, undefined] },
    { form: "quasit", shape: "centipede", movement: [40, undefined, 40, undefined] },
    { form: "quasit", shape: "toad", movement: [40, undefined, undefined, 40] },
    { form: "imp" }, { form: "quasit" }, { form: "sprite" }, { form: "quasit", scare: true },
  ] as const;
  for (const ability of chainActions) {
    const { form } = ability;
    const action = "shape" in ability ? ability.shape : "scare" in ability ? "scare" : "invisibility";
    it(`resolves and restores Pact of the Chain ${form} ${action}`, async t => {
      const { host, join, restore, reclaim } = await reactionTable();
      const owner = await join("Vale", "warlock", ["shatter"], 900);
      assert.equal((await api("POST", `/api/table/characters/${owner.hero.id}/supplies`, { token: owner.token, body: {
        kind: "pact-chain", revision: characterSupplies(owner.hero).revision,
      } })).status, 200);
      const { buildTools } = await import("../src/tools");
      const { createToolContext } = await import("../src/tool-context");
      const { getCombat, saveCombat } = await import("../src/db");
      const { combatConditions, deployFamiliars, monsterStats, resolveEndTurnConditionSaves } = await import("@dnd/rules-engine");
      const state = await table(owner.token);
      const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, owner.hero.id));
      const spell = "find_familiar" as const;
      assert.ok(tools.cast_spell.resolve({ spell, explorationSpell: { target: "Pip", ritual: true, sceneConfirmed: true,
        componentAvailable: true, recovery: { spell, form, spirit: "fey" } } }).ok);
      const rolls = [0.99, 0, 0.6];
      t.mock.method(Math, "random", () => rolls.shift() ?? 0);
      assert.equal((await api("POST", "/api/table/combat/start", { token: host.token, body: {
        monsters: [{ kind: "ogre", count: 1 }], reason: "An ogre approaches.", layout: "open-approach",
      } })).status, 200);
      const battle = getCombat(state.campaign.id)!;
      const [, pet, enemy] = battle.combatants;
      enemy.zoneId = pet.zoneId;
      saveCombat(state.campaign.id, battle);
      const act = (token: string, turnId: string, body: object) =>
        api("POST", "/api/table/combat/actions", { token, body: { turnId, ...body } });
      const order = "shape" in ability ? { kind: "shapechange", shape: ability.shape } :
        "scare" in ability ? { kind: "scare", targetId: enemy.id } : { kind: "invisibility" };
      const queued = await act(owner.token, combatTurn(battle).id, { kind: "order-summons", memberIds: [pet.id], order });
      assert.equal(queued.status, 200, JSON.stringify(queued.body));
      const copy = await restore();
      const newOwner = await reclaim(copy, owner.hero.name);
      const [, newPet, newEnemy] = copy.state.combat!.combatants;
      assert.deepEqual(newPet.summoned?.order, "scare" in ability ? { ...order, targetId: newEnemy.id } : order);
      assert.equal((await act(newOwner, combatTurn(copy.state.combat!).id, { kind: "end-turn" })).status, 200);
      await settled(newOwner);
      const copiedId = copy.state.campaign.id;
      const resolved = getCombat(copiedId)!;
      const updated = resolved.combatants.find(({ id }) => id === newPet.id)!;
      assert.equal(updated.summoned?.order, undefined);
      assert.equal(updated.hp, pet.hp);
      assert.equal(updated.ac, pet.ac);
      assert.equal(updated.reactionSpent, undefined);
      const live = await table(copy.token);
      const companion = live.play.progress.spellCompanions?.[0];
      assert.ok(companion?.kind === "familiar");
      if ("shape" in ability) {
        assert.equal(companion.shape, ability.shape);
        const stats = monsterStats(updated)!;
        assert.deepEqual([stats.speed, stats.flySpeed, stats.climbSpeed, stats.swimSpeed], ability.movement);
        assert.equal(stats.meleeName, "Bite");
        const next = startCombat({ characters: live.characters, monsters: [{ kind: "ogre", count: 1 }] });
        const redeployed = deployFamiliars(next, [companion]).combatants.find(actor => actor.summoned?.spell === spell);
        assert.equal(redeployed?.summoned?.familiarShape, ability.shape);
      } else if ("scare" in ability) {
        const scared = resolved.combatants.find(({ id }) => id === newEnemy.id)!;
        assert.equal(scared.monsterAilments?.[0]?.sourceId, newPet.id);
        assert.ok(combatConditions(scared).includes("frightened"));
        assert.equal(updated.summoned?.familiarScareSpent, true);
        assert.equal((await act(newOwner, combatTurn(resolved).id, {
          kind: "order-summons", memberIds: [newPet.id], order: { kind: "scare", targetId: newEnemy.id },
        })).status, 409);
        const next = startCombat({ characters: live.characters, monsters: [{ kind: "ogre", count: 1 }] });
        const redeployed = (minute: number) => deployFamiliars(next, [companion], () => 0, minute)
          .combatants.find(actor => actor.summoned?.spell === spell);
        assert.equal(redeployed(companion.lastScareDay! * 1440)?.summoned?.familiarScareSpent, true);
        assert.equal(redeployed((companion.lastScareDay! + 1) * 1440)?.summoned?.familiarScareSpent, undefined);
        const backup = await api("GET", "/api/table/export", { token: copy.token });
        const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
        assert.equal(restored.status, 201, JSON.stringify(restored.body));
        const restoredBattle = (restored.body as SessionResponse).state.combat!;
        const restoredPet = restoredBattle.combatants.find(actor => actor.summoned?.spell === spell)!;
        const enemyIndex = restoredBattle.combatants.findIndex(actor => actor.monsterKind === "ogre");
        assert.equal(restoredBattle.combatants[enemyIndex].monsterAilments?.[0]?.sourceId, restoredPet.id);
        const repeated = resolveEndTurnConditionSaves({ ...restoredBattle, turnIndex: enemyIndex }, () => 0.99);
        assert.equal(repeated.saves[0]?.save.mode, "disadvantage");
        assert.equal(repeated.state.combatants[enemyIndex].monsterAilments?.length, 0);
      } else {
        assert.ok(combatConditions(updated).includes("invisible"));
        assert.equal(updated.concentration?.targetId, newPet.id);
        const backup = await api("GET", "/api/table/export", { token: copy.token });
        const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
        assert.equal(restored.status, 201, JSON.stringify(restored.body));
        const restoredPet = (restored.body as SessionResponse).state.combat?.combatants.find(actor => actor.summoned?.spell === spell);
        assert.equal(restoredPet?.concentration?.targetId, restoredPet?.id);
        const attack = await act(newOwner, combatTurn(resolved).id, { kind: "chain-familiar-attack",
          familiarId: newPet.id, targetId: newEnemy.id });
        assert.equal(attack.status, 200, JSON.stringify(attack.body));
        const revealed = getCombat(copiedId)!.combatants.find(({ id }) => id === newPet.id)!;
        assert.equal(revealed.concentration, undefined);
        assert.ok(!combatConditions(revealed).includes("invisible"));
      }
    });
  }

  it("moves an ordinary familiar, has it Dodge, and restores its Help order without allowing attacks", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["find_familiar"]);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(wizard.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, wizard.hero.id));
    const spell = "find_familiar" as const;
    assert.ok(tools.cast_spell.resolve({ spell, explorationSpell: {
      target: "Ash", ritual: true, sceneConfirmed: true, componentAvailable: true,
      recovery: { spell, form: "owl", spirit: "fey" },
    } }).ok);
    const rolls = [0.99, 0, 0.6];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    assert.equal((await api("POST", "/api/table/combat/start", { token: host.token, body: {
      monsters: [{ kind: "ogre", count: 1 }], reason: "The ogre appears.", layout: "open-approach",
    } })).status, 200);
    const after = await table(wizard.token);
    const battle = after.combat!;
    const [caster, pet, enemy] = battle.combatants;
    const act = (token: string, turnId: string, body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { turnId, ...body },
    });
    const turn = combatTurn(battle).id;
    assert.equal((await act(wizard.token, turn, { kind: "chain-familiar-attack", familiarId: pet.id, targetId: enemy.id })).status, 409);
    assert.equal((await act(wizard.token, turn, { kind: "order-summons", memberIds: [pet.id], order: { kind: "move", zoneId: "middle" } })).status, 200);
    assert.equal((await act(wizard.token, turn, { kind: "end-turn" })).status, 200);
    const { getCombat, saveCombat } = await import("../src/db");
    await settled(wizard.token);
    const moved = getCombat(host.state.campaign.id)!;
    const owl = moved.combatants.find(actor => actor.id === pet.id)!;
    assert.equal(owl.zoneId, "middle");
    assert.ok(owl.conditions.includes("dodging"));
    const monster = moved.combatants.find(actor => actor.id === enemy.id)!;
    monster.zoneId = owl.zoneId;
    saveCombat(host.state.campaign.id, moved);
    const second = combatTurn(moved).id;
    assert.equal((await act(wizard.token, second, { kind: "order-summons", memberIds: [pet.id], order: { kind: "help", targetId: enemy.id } })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, caster.name);
    const restored = copy.state.combat!;
    const newOwl = restored.combatants.find(actor => actor.id === owl.id || actor.summoned?.spell === spell)!;
    const newEnemy = restored.combatants.find(actor => actor.monsterKind === "ogre")!;
    assert.deepEqual(newOwl.summoned?.order, { kind: "help", targetId: newEnemy.id });
    assert.equal((await act(owner, combatTurn(restored).id, { kind: "end-turn" })).status, 200);
    await settled(owner);
    const helped = getCombat(copy.state.campaign.id)!;
    assert.deepEqual(helped.combatants.find(actor => actor.id === newEnemy.id)?.helpedBy, [newOwl.id]);
  });

  for (const spell of ["light", "mage_armor", "darkvision", "longstrider", "magic_weapon",
    "spider_climb", "protection_from_evil_and_good", "invisibility", "shocking_grasp"] as const) {
    it(`delivers ${spell} through a familiar and restores the result`, async t => {
      const { host, join, restore, reclaim, react } = await reactionTable();
      const cantrip = spell === "light" || spell === "shocking_grasp";
      const caster = await join("Ada", "wizard", cantrip ? ["find_familiar"] : ["find_familiar", spell],
        900, cantrip ? [spell] : undefined);
      const ally = spell === "shocking_grasp" ? await join("Bri", "wizard", ["counterspell", "shield"], 6500)
        : spell === "mage_armor" ? await join("Bri", "wizard", ["magic_missile"]) : await join("Bri", "fighter", []);
      const { buildTools } = await import("../src/tools");
      const { createToolContext } = await import("../src/tool-context");
      const { getCampaignPlay, getCombat, saveCombat } = await import("../src/db");
      const { deployFamiliars } = await import("@dnd/rules-engine");
      const state = await table(host.token);
      const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
      const familiarSpell = "find_familiar" as const;
      assert.ok(tools.cast_spell.resolve({ spell: familiarSpell, explorationSpell: {
        target: "Ash", ritual: true, sceneConfirmed: true, componentAvailable: true,
        recovery: { spell: familiarSpell, form: "owl", spirit: "fey" },
      } }).ok);
      const campaignId = host.state.campaign.id;
      const dice = [0.99, 0.25, 0];
      const battle = deployFamiliars(startCombat({ characters: [caster.hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
        layout: encounterLayout("open-approach"), rng: () => dice.shift() ?? 0 }),
      getCampaignPlay(campaignId).progress!.spellCompanions!, () => 0.4);
      const pet = battle.combatants.find(actor => actor.summoned?.spell === familiarSpell)!;
      const target = battle.combatants.find(actor => actor.id === ally.hero.id)!;
      pet.zoneId = target.zoneId = "middle";
      saveCombat(campaignId, battle);
      const cast = (familiarId?: string) => api("POST", "/api/table/combat/actions", {
        token: caster.token, body: { spell, familiarId, turnId: combatTurn(battle).id, ...(spell === "invisibility" || spell === "longstrider"
          ? { kind: "multi-spell", targetIds: [target.id] } : { kind: "spell", targetId: target.id }) },
      });
      assert.equal((await cast()).status, 409);
      if (spell === "light") {
        pet.reactionSpent = true;
        saveCombat(campaignId, battle);
        assert.equal((await cast(pet.id)).status, 409);
        pet.reactionSpent = undefined;
        saveCombat(campaignId, { ...battle, layout: { ...battle.layout!,
          paths: battle.layout!.paths.map(link => link.from === "party" && link.to === "middle" ? { ...link, feet: 105 } : link) } });
        assert.equal((await cast(pet.id)).status, 409);
        saveCombat(campaignId, battle);
      }
      t.mock.method(Math, "random", () => 0.75);
      const delivered = await cast(pet.id);
      assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
      const backup = await restore();
      const copied = backup.state.combat!;
      const newPet = copied.combatants.find(actor => actor.summoned?.spell === familiarSpell)!;
      if (spell === "shocking_grasp") {
        const waiting = getCombat(campaignId)?.pendingReaction;
        assert.ok(waiting?.kind === "counterspell");
        assert.equal((await react(ally.token, waiting.id, { response: "counterspell", slotLevel: 3 })).status, 200);
        assert.equal(getCombat(campaignId)?.combatants.find(({ id }) => id === pet.id)?.reactionSpent, undefined);
        const counter = copied.pendingReaction;
        assert.ok(counter?.kind === "counterspell");
        assert.equal(counter.heroCast?.familiarId, newPet.id);
        assert.equal(newPet.reactionSpent, undefined);
        const defender = await reclaim(backup, ally.hero.name);
        assert.equal((await react(defender, counter.id, { response: "pass" })).status, 200);
        const shieldBackup = await api("GET", "/api/table/export", { token: backup.token });
        const restoredShield = await api("POST", "/api/campaigns/import", { body: shieldBackup.body });
        assert.equal(restoredShield.status, 201, JSON.stringify(restoredShield.body));
        const defense = restoredShield.body as SessionResponse;
        const shield = defense.state.combat?.pendingShield;
        assert.ok(shield);
        const petId = defense.state.combat?.combatants.find(actor => actor.summoned?.spell === familiarSpell)?.id;
        assert.equal(shield.heroSpell?.familiarId, petId);
        const recipient = await reclaim(defense, ally.hero.name);
        assert.equal((await react(recipient, shield.id, { response: "pass" })).status, 200);
        const pendingHit = getCombat(defense.state.campaign.id)?.turn?.pendingAttack;
        assert.ok(pendingHit?.damage);
        assert.equal(pendingHit.spell?.familiarId, petId);
        const owner = await reclaim(defense, caster.hero.name);
        const hit = await rollPendingDamage(owner);
        assert.equal(hit.status, 200, JSON.stringify(hit.body));
        const resolved = getCombat(defense.state.campaign.id)!;
        assert.equal(resolved.combatants.find(({ id }) => id === petId)?.reactionSpent, true);
        assert.equal(resolved.combatants.find(actor => actor.name === ally.hero.name)?.hp, target.hp - 7);
      } else {
        assert.equal(newPet.reactionSpent, true);
        const recipient = copied.combatants.find(actor => actor.name === ally.hero.name)!;
        const owner = copied.combatants.find(actor => actor.name === caster.hero.name)!;
        if (["invisibility", "spider_climb", "protection_from_evil_and_good", "magic_weapon"].includes(spell)) {
          assert.equal(owner.concentration?.spell, spell);
          assert.equal(owner.concentration?.targetId, recipient.id);
          assert.equal(newPet.concentration, undefined);
        } else if (spell === "light") {
          assert.equal(owner.lightSpell?.targetId, recipient.id);
        } else {
          assert.ok(recipient.timedEffects?.some(effect => effect.spell === spell));
        }
        const sheet = backup.state.characters.find(actor => actor.id === owner.id)!;
        assert.equal(sheet.slotsUsed.reduce((sum, used) => sum + used, 0), cantrip ? 0 : 1);
      }
    });
  }

  it("delivers exploration Jump through a present familiar within 100 feet", async () => {
    const { host, join, restore } = await reactionTable();
    const caster = await join("Ada", "wizard", ["find_familiar", "jump"]);
    const ally = await join("Bri", "fighter", []);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(host.token);
    const { cast_spell } = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
    const explorationSpell = { target: ally.hero.name, sceneConfirmed: true as const, wardTargetId: ally.hero.id,
      familiarJump: { distanceFeet: 100, samePlane: true as const, touchingRecipient: true as const } };
    assert.equal(cast_spell.resolve({ spell: "jump", explorationSpell }).ok, false);
    const familiarSpell = "find_familiar" as const;
    assert.ok(cast_spell.resolve({ spell: familiarSpell, explorationSpell: {
      target: "Ash", ritual: true, sceneConfirmed: true, componentAvailable: true,
      recovery: { spell: familiarSpell, form: "owl", spirit: "fey" },
    } }).ok);
    assert.equal(cast_spell.resolve({ spell: "jump", explorationSpell: {
      ...explorationSpell, familiarJump: { ...explorationSpell.familiarJump, distanceFeet: 101 },
    } }).ok, false);
    assert.equal(cast_spell.resolve({ spell: "jump", explorationSpell }).ok, true);
    const saved = (await restore()).state;
    assert.equal(saved.play.progress.explorationSpells?.find(effect => effect.spell === "jump")?.wardTargetId,
      saved.characters.find(actor => actor.name === ally.hero.name)?.id);
    assert.equal(saved.characters.find(actor => actor.name === caster.hero.name)?.slotsUsed[0], 1);
  });

  it("checks familiar contact at 100 feet and grants same-plane senses and speech with Voice of the Chain Master", async () => {
    const { host, join, restore } = await reactionTable();
    const owner = await join("Vale", "warlock", ["shatter"], 900);
    let hero = owner.hero;
    const supplies = async (body: object, expected: number) => {
      const response = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: owner.token, body: {
        ...body, revision: characterSupplies(hero).revision,
      } });
      assert.equal(response.status, expected, JSON.stringify(response.body));
      if (response.status === 200) hero = response.body as Character;
    };
    const voice = { kind: "invocation", invocation: "voice_of_the_chain_master" };
    await supplies(voice, 409);
    await supplies({ kind: "pact-chain" }, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const actions = async () => {
      const state = await table(owner.token);
      return buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
    };
    const spell = "find_familiar" as const;
    const tools = await actions();
    assert.ok(tools.cast_spell.resolve({ spell, explorationSpell: {
      target: "Pip", ritual: true, sceneConfirmed: true, componentAvailable: true, recovery: { spell, form: "imp", spirit: "fiend" },
    } }).ok);
    const companionId = (await table(host.token)).play.progress.spellCompanions![0].id;
    const contact = { kind: "familiar-contact" as const, companionId, samePlane: true as const, sceneConfirmed: true as const };
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...contact, mode: "senses", feet: 101 } }).ok, false);
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...contact, mode: "senses", feet: 100 } }).ok, true);
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...contact, mode: "telepathy", feet: 100, words: "Stay near the arch." } }).ok, true);
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...contact, mode: "speak", feet: 100, words: "Stand aside." } }).ok, false);
    await supplies(voice, 200);
    const extended = (await actions()).resolve_recovery_spell.resolve;
    assert.equal(extended({ action: { ...contact, mode: "telepathy", feet: 5000, words: "Return to the arch." } }).ok, true);
    assert.equal(extended({ action: { ...contact, mode: "senses" } }).ok, true);
    const speech = extended({ action: { ...contact, mode: "speak", words: "Open the gate." } });
    assert.ok(speech.ok && speech.summary.includes("speaks through Pip in their own voice"));
    const copy = (await restore()).state;
    assert.ok(copy.characters[0].supplies?.invocations?.known.includes("voice_of_the_chain_master"));
    assert.deepEqual(copy.characters[0].slotsUsed, owner.hero.slotsUsed);
  });

  it("restores a level 3 warlock's Tome attack with its saved Charisma roll and no slot cost", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["shatter"], 900, ["eldritch_blast", "mage_hand"]);
    const choose = { kind: "pact-tome", revision: characterSupplies(warlock.hero).revision, cantrips: ["fire_bolt", "guidance", "shillelagh"] };
    const url = `/api/table/characters/${warlock.hero.id}/supplies`;
    const selected = await api("POST", url, { token: warlock.token, body: choose });
    assert.equal(selected.status, 200);
    const hero = selected.body as Character;
    assert.equal((await api("POST", url, { token: warlock.token, body: { ...choose, revision: characterSupplies(hero).revision } })).status, 409);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift()! });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const enemy = combat.combatants[1];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.9];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "unexpected Tome attack roll"); return dice.shift()!; });
    const act = (token: string, turnId: string, body: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...body } });
    assert.equal((await act(warlock.token, combatTurn(combat).id, { kind: "spell", spell: "fire_bolt", targetId: enemy.id })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Vale");
    const saved = copy.state.combat!;
    const attack = saved.turn!.pendingAttack!;
    assert.equal(attack.spell?.key, "fire_bolt");
    assert.equal(attack.attack.modifier, hero.proficiencyBonus + Math.floor((hero.abilities.cha - 10) / 2));
    assert.equal(attack.attack.natural, 19);
    const finish = { kind: "finish-inspired-attack", id: attack.id, spend: false };
    assert.equal((await act(owner, saved.turn!.id, finish)).status, 200);
    assert.equal((await act(owner, saved.turn!.id, finish)).status, 409);
    const hit = (await table(owner)).combat!.turn!.pendingAttack!;
    assert.deepEqual(hit.attack, attack.attack);
    const damage = { kind: "roll-attack-damage", id: hit.id };
    dice.push(0);
    assert.equal((await act(owner, saved.turn!.id, damage)).status, 200);
    assert.equal((await act(owner, saved.turn!.id, damage)).status, 409);
    assert.equal(getCombat(copy.state.campaign.id)!.combatants[1].hp, enemy.hp - 1);
    const state = await table(owner);
    assert.deepEqual(state.characters[0].supplies?.pactTome, choose.cantrips);
    assert.deepEqual(state.characters[0].slotsUsed, hero.slotsUsed);
    assert.equal(dice.length, 0);
  });

  it("restores Agonizing Blast between level 5 beams without repeating damage or spending slots", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "warlock", ["shatter"], 6500, ["eldritch_blast"]);
    const learn = { kind: "invocation", invocation: "agonizing_blast", revision: characterSupplies(caster.hero).revision };
    const url = `/api/table/characters/${caster.hero.id}/supplies`;
    const result = await api("POST", url, { token: caster.token, body: learn });
    assert.equal(result.status, 200);
    assert.equal((await api("POST", url, { token: caster.token, body: learn })).status, 409);
    const hero = result.body as Character;
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const invalid = backup.body as { characters: Character[] };
    invalid.characters[0].cantrips = ["poison_spray"];
    assert.equal((await api("POST", "/api/campaigns/import", { body: invalid })).status, 400);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift()! });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const enemy = combat.combatants[1];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.9];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "unexpected beam roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "eldritch_blast", turnId: combatTurn(combat).id, targetIds: [enemy.id, enemy.id],
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const first = (await table(caster.token)).combat!.pendingReaction!;
    dice.push(0, 0.9);
    assert.equal((await react(caster.token, first.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const second = copy.state.combat!.pendingReaction!;
    assert.equal(second.kind, "ray-inspiration");
    const damage = 1 + Math.floor((hero.abilities.cha - 10) / 2);
    assert.equal(copy.state.combat!.combatants[1].hp, enemy.hp - damage);
    dice.push(0);
    assert.equal((await react(owner, second.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, second.id, { response: "pass" })).status, 409);
    assert.equal(getCombat(copy.state.campaign.id)!.combatants[1].hp, enemy.hp - 2 * damage);
    assert.deepEqual((await table(owner)).characters[0].slotsUsed, hero.slotsUsed);
    assert.equal(dice.length, 0);
  });

  it("restores Repelling Blast choices between beams and pushes only the selected hit", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const warlock = await join("Vale", "warlock", ["shatter"], 6500, ["eldritch_blast"]);
    const learned = await api("POST", `/api/table/characters/${warlock.hero.id}/supplies`, { token: warlock.token, body: {
      kind: "invocation", invocation: "repelling_blast", revision: characterSupplies(warlock.hero).revision,
    } });
    assert.equal(learned.status, 200);
    const layout = encounterLayout("close-quarters");
    for (const path of layout.paths) path.feet = 10;
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [learned.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: () => initiative.shift()! });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const ogre = combat.combatants[1];
    ogre.zoneId = "middle";
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Only the expected beam rolls should occur."); return dice.shift()!; });
    const cast = (repellingBeams: boolean[]) => api("POST", "/api/table/combat/actions", { token: warlock.token, body: {
      kind: "multi-spell", spell: "eldritch_blast", turnId: combatTurn(combat).id, targetIds: [ogre.id, ogre.id], repellingBeams,
    } });
    assert.equal((await cast([true])).status, 409);
    dice.push(0.9);
    const result = await cast([false, true]);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const first = getCombat(host.state.campaign.id)!.pendingReaction;
    assert.ok(first?.kind === "ray-inspiration");
    dice.push(0, 0.9);
    assert.equal((await react(warlock.token, first.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, warlock.hero.name);
    const pending = copy.state.combat?.pendingReaction;
    assert.ok(pending?.kind === "ray-inspiration");
    assert.deepEqual(pending.cast.repellingBeams, [true]);
    const beforePush = copy.state.combat?.combatants[1];
    assert.equal(beforePush?.hp, ogre.hp - 1);
    assert.equal(beforePush?.zoneId, "middle");
    dice.push(0);
    assert.equal((await react(owner, pending.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, pending.id, { response: "pass" })).status, 409);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.combatants[1].zoneId, "enemy");
    assert.equal(finished.combatants[1].hp, ogre.hp - 2);
    assert.equal(finished.pendingReaction, undefined);
    assert.deepEqual((await table(owner)).characters[0].slotsUsed, warlock.hero.slotsUsed);
    assert.equal(dice.length, 0);
  });

  it("keeps inspiration for a later ray, restores it before Shield and never repeats the first hit", async (t) => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray"], 900);
    const defender = await join("Bri", "wizard", ["shield"]);
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
    const enemy = combat.combatants[2];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const bonus = 2 + Math.floor((caster.hero.abilities.int - 10) / 2);
    const dice = [0.9];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A paused ray must not roll damage or the next attack");
      return dice.shift()!;
    });
    assert.equal((await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "scorching_ray", slotLevel: 2, turnId: combatTurn(combat).id,
      targetIds: [enemy.id, defender.hero.id, enemy.id],
    } })).status, 200);
    const first = (await table(caster.token)).combat!.pendingReaction!;
    assert.equal(first.kind, "ray-inspiration");
    assert.equal((await react(host.token, first.id, { response: "inspire-ray" })).status, 403);
    dice.push(0, 0, (defender.hero.ac - bonus - 1.5) / 20);
    assert.equal((await react(host.token, first.id, { response: "pass" })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ada");
    const saved = copy.state.combat!;
    const second = saved.pendingReaction!;
    assert.equal(second.kind, "ray-inspiration");
    assert.deepEqual(second.cast.targetIds, saved.combatants.slice(1).map(actor => actor.id));
    assert.equal(second.attack.total, defender.hero.ac - 1);
    assert.equal(getCombat(copy.state.campaign.id)!.combatants[2].hp, enemy.hp - 2);
    dice.push(0.2);
    const spend = { response: "inspire-ray" };
    assert.equal((await react(owner, second.id, spend)).status, 200);
    assert.equal((await react(owner, second.id, spend)).status, 409);
    const waiting = (await table(owner)).combat!;
    assert.equal(waiting.pendingShield?.attack.total, defender.hero.ac + 1);
    assert.equal(waiting.pendingShield.attack.natural, second.attack.natural);
    assert.equal(waiting.combatants[0].inspiration, undefined);
    assert.ok(!waiting.combatants[0].reactionSpent);
    dice.push(0, 0, 0);
    assert.equal((await react(copy.token, waiting.pendingShield.id, { response: "pass" })).status, 200);
    const after = getCombat(copy.state.campaign.id)!;
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.combatants[2].hp, enemy.hp - 2);
    assert.equal(after.combatants[1].hp, defender.hero.hp - 2);
    assert.equal((await table(owner)).characters.find(hero => hero.name === "Ada")?.slotsUsed[1], 1);
    assert.equal(dice.length, 0);
  });

  it("saves each ray's attack roll and offers Hellish Rebuke before rolling the next ray", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray"], 900);
    const shielded = await join("Bri", "wizard", ["shield"]);
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, shielded.hero, warlock.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const bonus = 2 + Math.floor((caster.hero.abilities.int - 10) / 2);
    const dice = [(shielded.hero.ac + 1 - bonus - 0.5) / 20];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Do not roll later rays during an earlier ray's reaction");
      return dice.shift()!;
    });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "scorching_ray", slotLevel: 2, turnId: combatTurn(combat).id,
      targetIds: [shielded.hero.id, warlock.hero.id, warlock.hero.id],
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const waiting = await table(caster.token);
    const prompt = waiting.combat?.pendingShield;
    assert.ok(prompt?.heroRays);
    assert.deepEqual(waiting.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, [0, 1]);
    const firstBackup = await restore();
    assert.deepEqual(firstBackup.state.combat?.pendingShield?.attack, prompt.attack);
    dice.push(0.9, 0, 0);
    assert.equal((await react(shielded.token, prompt.id, { response: "cast", slotLevel: 1 })).status, 200);
    const firstRebuke = (await table(warlock.token)).combat?.pendingReaction;
    assert.equal(firstRebuke?.kind, "hellish-rebuke");
    assert.equal(firstRebuke.continuation?.kind, "spell-rays");
    const rebukeBackup = await restore();
    const savedRebuke = rebukeBackup.state.combat?.pendingReaction;
    assert.equal(savedRebuke?.kind, "hellish-rebuke");
    assert.equal(savedRebuke.continuation?.kind, "spell-rays");
    assert.deepEqual(savedRebuke.continuation.cast.targetIds, [savedRebuke.targetId]);
    dice.push(0.9, 0, 0);
    assert.equal((await react(warlock.token, firstRebuke.id, { response: "pass" })).status, 200);
    const last = (await table(warlock.token)).combat?.pendingReaction;
    assert.equal(last?.kind, "hellish-rebuke");
    assert.equal((await react(warlock.token, last.id, { response: "pass" })).status, 200);
    const after = await table(caster.token);
    assert.equal(after.characters.find(({ id }) => id === warlock.hero.id)?.hp, warlock.hero.hp - 4);
    assert.equal(after.characters.find(({ id }) => id === shielded.hero.id)?.hp, shielded.hero.hp);
    assert.deepEqual(after.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, [0, 1]);
    assert.equal(dice.length, 0);
  });

  for (const className of ["monk", "paladin"] as const) it(`restores a ${className}'s readied critical before spending resources`, async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Ada", className, ancestry: "Human" },
    });
    const leveled = await api("POST", `/api/table/characters/${(created.body as Character).id}/xp`, {
      token: host.token, body: { amount: 6_500 },
    });
    const hero = (leveled.body as { character: Character }).character;
    const other = await join("Bri", "wizard", ["shield"]);
    const dice = [0.99, 0.45, 0];
    const combat = startCombat({ characters: [hero, other.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (body: object) => api("POST", "/api/table/combat/actions", {
      token, body: { ...body, turnId: combatTurn(combat).id },
    });
    assert.equal((await act({ kind: "ready-attack", trigger: "The ogre roars" })).status, 200);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", {
      token: host.token, body: { targetId: hero.id },
    })).status, 200);
    const prompt = (await table(token)).combat!.pendingReaction!;
    dice.push(0.99);
    const rng = t.mock.method(Math, "random", () => dice.shift() ?? 0);
    const strike = { response: "ready-attack", targetId: combat.combatants[2].id };
    assert.equal((await react(token, prompt.id, strike)).status, 200);
    const copy = await restore();
    const saved = copy.state.combat!;
    const pending = saved.pendingReaction;
    assert.equal(pending?.kind, "ready-attack");
    assert.equal(pending.hit?.critical, true);
    assert.equal(pending.hit?.victimId, saved.combatants[2].id);
    assert.equal(saved.combatants[2].hp, combat.combatants[2].hp);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    const damage = { response: "roll-ready-damage", ...(className === "monk" ? { stunningStrike: true } : { smiteSlot: 1 }) };
    assert.equal((await react(copy.token, pending.id, damage)).status, 403);
    assert.equal((await react(owner, pending.id, { response: "pass" })).status, 409);
    assert.equal((await react(owner, pending.id, strike)).status, 409);
    assert.equal((await react(owner, pending.id, { response: "roll-ready-damage", smiteSlot: 5 })).status, 409);
    assert.equal(rng.mock.callCount(), 1);
    assert.equal((await react(owner, pending.id, damage)).status, 200);
    assert.equal((await react(owner, pending.id, damage)).status, 409);
    const after = await table(copy.token);
    const attacker = after.characters.find(({ name }) => name === "Ada")!;
    assert.equal(after.combat?.turn?.action, null);
    assert.equal(after.combat?.combatants[0].reactionSpent, true);
    assert.ok(after.combat!.combatants[2].hp < saved.combatants[2].hp);
    if (className === "monk") {
      assert.equal(attacker.supplies?.kiSpent, 1);
      assert.equal(rng.mock.callCount(), 4);
    } else {
      assert.deepEqual(attacker.slotsUsed, [1]);
      assert.equal(rng.mock.callCount(), 7);
    }
  });

  it("saves a readied weapon attack, permits a pass, and spends one reaction on another turn", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const owner = await join("Ada", "wizard", ["magic_missile"]);
    const other = await join("Bri", "wizard", ["shield"]);
    const dice = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [owner.hero, other.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift() ?? 0 });
    const enemy = combat.combatants[2];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const turnId = combatTurn(combat).id;
    const declare = { kind: "ready-attack", trigger: "The ogre comes within reach" };
    assert.equal((await act(owner.token, turnId, declare)).status, 200);
    assert.equal((await act(owner.token, turnId, declare)).status, 409);
    assert.equal((await act(owner.token, turnId, { kind: "end-turn" })).status, 200);
    const trigger = (token: string) => api("POST", "/api/table/combat/ready-trigger", {
      token, body: { targetId: owner.hero.id },
    });
    assert.equal((await trigger(other.token)).status, 403);
    assert.equal((await trigger(host.token)).status, 200);
    const prompt = (await table(owner.token)).combat?.pendingReaction;
    assert.equal(prompt?.kind, "ready-attack");
    const copy = await restore();
    assert.equal(copy.state.combat?.pendingReaction?.kind, "ready-attack");
    assert.notEqual(copy.state.combat.pendingReaction.id, prompt.id);
    assert.equal(copy.state.combat.combatants[0].readiedAttack?.trigger, declare.trigger);
    assert.equal((await react(owner.token, prompt.id, { response: "pass" })).status, 200);
    assert.equal((await trigger(host.token)).status, 200);
    const second = (await table(owner.token)).combat?.pendingReaction;
    assert.equal(second?.kind, "ready-attack");
    const strike = { response: "ready-attack", targetId: enemy.id };
    assert.equal((await react(other.token, second.id, strike)).status, 403);
    t.mock.method(Math, "random", () => 0.6);
    assert.equal((await react(owner.token, second.id, strike)).status, 200);
    assert.equal((await react(owner.token, second.id, strike)).status, 409);
    assert.equal((await trigger(host.token)).status, 409);
    const after = await table(host.token);
    assert.equal(after.turn.activeCombatantId, other.hero.id);
    assert.equal(after.combat?.turn?.action, null);
    assert.equal(after.combat?.combatants[0].reactionSpent, true);
    assert.equal(after.combat?.combatants[0].readiedAttack, undefined);
    assert.ok(after.combat!.combatants[2].hp < enemy.hp);
    const unspent = { ...combat, combatants: combat.combatants.map((entry) => entry.id === owner.hero.id
      ? { ...entry, readiedAttack: { trigger: declare.trigger } } : entry) };
    const otherTurn = advanceTurn(unspent).state;
    const enemyTurn = advanceTurn(otherTurn).state;
    const returning = advanceTurn(enemyTurn).state;
    assert.equal(returning.combatants[returning.turnIndex].id, owner.hero.id);
    assert.equal(returning.combatants[returning.turnIndex].readiedAttack, undefined);
  });

  it("spends a readied spell's slot at casting and restores Shield against its saved off-turn release", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["acid_arrow"], 900);
    const defender = await join("Bri", "wizard", ["shield"]);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [caster.hero, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The spell cannot roll until it is released, and Shield cannot reroll its attack");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const trigger = "Bri gives the signal";
    const firstTurn = combatTurn(combat).id;
    const ready = await act(caster.token, firstTurn, { kind: "ready-spell", spell: "acid_arrow", slotLevel: 2, trigger });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    const held = await table(host.token);
    assert.deepEqual(held.characters[0].slotsUsed, [0, 1]);
    assert.equal(held.combat?.combatants[0].concentration?.readiedTrigger, trigger);
    assert.equal(held.combat?.combatants[0].reactionSpent, undefined);
    assert.equal(held.combat?.turn?.action, "leveled-spell");
    assert.equal((await act(caster.token, firstTurn, { kind: "end-turn" })).status, 200);
    const triggerResult = await api("POST", "/api/table/combat/ready-trigger", { token: host.token, body: { targetId: caster.hero.id } });
    assert.equal(triggerResult.status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-spell");
    assert.equal(copy.state.combat?.combatants[0].concentration?.targetId, saved.targetId);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    const restoredDefender = await reclaim(copy, "Bri");
    const target = copy.state.combat!.combatants[1];
    const release = { response: "ready-spell", targetId: target.id };
    assert.equal((await react(restoredDefender, saved.id, release)).status, 403);
    assert.equal((await react(owner, saved.id, { ...release, targetId: saved.targetId })).status, 409);
    const bonus = 2 + Math.floor((caster.hero.abilities.int - 10) / 2);
    dice.push((target.ac + 1 - bonus - 0.5) / 20);
    assert.equal((await react(owner, saved.id, release)).status, 200);
    const waiting = await table(copy.token);
    const shield = waiting.combat?.pendingShield;
    assert.equal(shield?.heroSpell?.readied, true);
    assert.equal(waiting.combat?.combatants[0].reactionSpent, true);
    assert.equal(waiting.combat?.combatants[0].concentration, undefined);
    assert.equal(waiting.combat?.combatants[1].hp, defender.hero.hp);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const shieldCopy = imported.body as SessionResponse;
    assert.deepEqual(shieldCopy.state.combat?.pendingShield?.attack, shield.attack);
    dice.push(0, 0, 0, 0);
    assert.equal((await react(restoredDefender, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    assert.equal((await react(owner, saved.id, release)).status, 409);
    const released = await table(copy.token);
    assert.equal(released.combat?.combatants[1].hp, defender.hero.hp - 2); // Acid Arrow still splashes on a miss.
    assert.equal(released.combat?.turnIndex, 1);
    assert.equal(released.combat?.turn?.action, null);
    assert.deepEqual(released.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.deepEqual(released.characters.find(({ name }) => name === "Bri")?.slotsUsed, [1]);
    assert.equal(dice.length, 0);
  });

  it("opens Counterspell only when a readied spell is cast and loses a held spell on failed concentration", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["acid_arrow"], 900);
    const counter = await join("Bri", "wizard", ["counterspell", "magic_missile"], 6500);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [caster.hero, counter.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Holding or losing the spell cannot roll its attack");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const trigger = "The ogre steps forward";
    const ready = await act(caster.token, combatTurn(combat).id, { kind: "ready-spell", spell: "acid_arrow", trigger });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    const waiting = await table(host.token);
    assert.equal(waiting.combat?.combatants[0].concentration, undefined);
    const pending = waiting.combat?.pendingReaction;
    assert.equal(pending?.kind, "counterspell");
    assert.equal(pending.heroCast?.readyTrigger, trigger);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "counterspell");
    assert.equal((await react(counter.token, pending.id, { response: "counterspell", slotLevel: 3 })).status, 200);
    const stopped = await table(host.token);
    assert.equal(stopped.combat?.combatants[0].concentration, undefined);
    assert.equal(stopped.combat?.turn?.action, "leveled-spell");
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    const other = await reclaim(copy, "Bri");
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const holding = (await table(copy.token)).combat!;
    assert.equal(holding.combatants[0].concentration?.readiedTrigger, trigger);
    const expired = holding.combatants.reduce((state) => advanceTurn(state, () => 0).state, holding);
    assert.equal(expired.turnIndex, 0);
    assert.equal(expired.combatants[0].concentration, undefined);
    assert.equal((await act(owner, combatTurn(holding).id, { kind: "end-turn" })).status, 200);
    const next = (await table(copy.token)).combat!;
    dice.push(0, 0, 0, 0);
    const damage = await act(other, combatTurn(next).id, { kind: "spell", spell: "magic_missile", slotLevel: 1,
      targetId: next.combatants[0].id });
    assert.equal(damage.status, 200, JSON.stringify(damage.body));
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[0].concentration, undefined);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: copy.token,
      body: { targetId: next.combatants[0].id } })).status, 409);
    assert.equal(dice.length, 0);
  });

  it("releases readied Blight from the caster's position and respects a Globe around the active hero", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["blight"], 23000);
    const warded = await join("Bri", "wizard", ["globe_of_invulnerability"], 85000);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [caster.hero, warded.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[2].zoneId = "exit";
    const enemy = combat.combatants[2];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A held spell, or a spell blocked by the globe, cannot roll damage or saves");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    const ready = await act(caster.token, first, { kind: "ready-spell", spell: "blight", trigger: "Bri gives the signal" });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    assert.equal((await act(caster.token, first, { kind: "end-turn" })).status, 200);
    const turnId = combatTurn((await table(host.token)).combat!).id;
    assert.equal((await act(warded.token, turnId, { kind: "move", expectedMovementSpent: 0, zoneId: "middle" })).status, 200);
    const globe = await act(warded.token, turnId, { kind: "area-spell", spell: "globe_of_invulnerability", zoneId: "middle", slotLevel: 6 });
    assert.equal(globe.status, 200, JSON.stringify(globe.body));
    assert.deepEqual((await table(host.token)).combat?.spellAreas?.[0].zoneIds, ["middle"]);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    const copy = await restore();
    const blocked = await react(caster.token, pending.id, { response: "ready-spell", targetId: warded.hero.id });
    assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
    const stopped = await table(host.token);
    assert.equal(stopped.combat?.combatants[1].hp, warded.hero.hp);
    assert.equal(stopped.combat?.combatants[0].reactionSpent, true);
    assert.equal(stopped.combat?.combatants[0].concentration, undefined);
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 0, 0, 1]);
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-spell");
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    dice.push(...Array<number>(9).fill(0));
    const released = await react(owner, saved.id, { response: "ready-spell", targetId: copy.state.combat?.combatants[2].id });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[2].hp, enemy.hp - 8);
    assert.equal(after.combat?.turnIndex, 1);
    assert.equal(after.combat?.turn?.movementSpent, 20);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 0, 0, 1]);
    assert.equal(dice.length, 0);
  });

  it("releases upcast Cure Wounds on the caster without using another slot", async (t) => {
    const { host, join, react } = await reactionTable();
    const caster = await join("Ada", "cleric", ["cure_wounds"], 900);
    const witness = await join("Bri", "wizard", ["magic_missile"]);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [caster.hero, witness.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].hp = 1;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Cure Wounds must roll only on release");
      return dice.shift()!;
    });
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { turnId: combatTurn(combat).id, ...input } });
    const ready = await act({ kind: "ready-spell", spell: "cure_wounds", slotLevel: 2, trigger: "Bri calls clear" });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    assert.equal((await table(host.token)).combat?.combatants[0].hp, 1);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    dice.push(0, 0);
    const released = await react(caster.token, pending.id, { response: "ready-spell", targetId: caster.hero.id });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const after = await table(host.token);
    assert.ok((after.combat?.combatants[0].hp ?? 0) > 1);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal(after.combat?.turnIndex, 1);
    assert.equal(after.combat?.turn?.action, null);
    assert.equal(dice.length, 0);
  });

  it("restores split readied Magic Missile at Shield without using another slot or rolling early", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile"], 900);
    const defender = await join("Bri", "wizard", ["shield"]);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [caster.hero, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[2];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Missiles cannot roll before Shield is answered");
      return dice.shift()!;
    });
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { turnId: combatTurn(combat).id, ...input } });
    const ready = await act({ kind: "ready-spell", spell: "magic_missile", slotLevel: 2, trigger: "The ogre approaches" });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    assert.equal((await react(caster.token, pending.id, { response: "ready-spell", targetIds: [enemy.id] })).status, 409);
    const targetIds = [defender.hero.id, enemy.id, defender.hero.id, enemy.id];
    const released = await react(caster.token, pending.id, { response: "ready-spell", targetIds });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const waiting = await table(host.token);
    assert.equal(waiting.combat?.combatants[0].reactionSpent, true);
    assert.equal(waiting.combat?.combatants[2].hp, enemy.hp);
    assert.equal(waiting.combat?.pendingReaction?.kind, "magic-missile-shield");
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "magic-missile-shield");
    assert.equal(saved.heroCast?.readied, true);
    const [, restoredDefender, restoredEnemy] = copy.state.combat!.combatants;
    assert.deepEqual(saved.heroCast.targetIds, [restoredDefender.id, restoredEnemy.id, restoredDefender.id, restoredEnemy.id]);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Bri");
    dice.push(0, 0, 0, 0);
    assert.equal((await react(owner, saved.id, { response: "cast", slotLevel: 1 })).status, 200);
    assert.equal((await react(owner, saved.id, { response: "cast", slotLevel: 1 })).status, 409);
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[1].hp, defender.hero.hp);
    assert.equal(after.combat?.combatants[2].hp, enemy.hp - 4);
    assert.equal(after.combat?.turnIndex, 1);
    assert.equal(after.combat?.turn?.action, null);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.deepEqual(after.characters.find(({ name }) => name === "Bri")?.slotsUsed, [1]);
    assert.equal(dice.length, 0);
  });

  it("resumes readied Scorching Ray after restoring its Shield and Hellish Rebuke windows", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray"], 900);
    const defender = await join("Bri", "wizard", ["shield"]);
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [caster.hero, defender.hero, warlock.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[3];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A saved ray is not rerolled, and later rays wait for the current reaction");
      return dice.shift()!;
    });
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { turnId: combatTurn(combat).id, ...input } });
    const ready = await act({ kind: "ready-spell", spell: "scorching_ray", trigger: "The signal fires" });
    assert.equal(ready.status, 200, JSON.stringify(ready.body));
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    const bonus = 2 + Math.floor((caster.hero.abilities.int - 10) / 2);
    dice.push((defender.hero.ac + 1 - bonus - 0.5) / 20);
    const released = await react(caster.token, pending.id, { response: "ready-spell", targetIds: [defender.hero.id, warlock.hero.id, enemy.id] });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const shield = (await table(host.token)).combat?.pendingShield;
    assert.equal(shield?.heroRays?.readied, true);
    const firstCopy = await restore();
    assert.deepEqual(firstCopy.state.combat?.pendingShield?.attack, shield.attack);
    assert.equal(firstCopy.state.combat?.pendingShield?.heroRays?.readied, true);
    dice.push(0.9, 0, 0);
    assert.equal((await react(defender.token, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const rebuke = (await table(host.token)).combat?.pendingReaction;
    assert.equal(rebuke?.kind, "hellish-rebuke");
    assert.equal(rebuke.continuation?.kind, "spell-rays");
    assert.equal(rebuke.continuation.cast.readied, true);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "hellish-rebuke");
    assert.equal(saved.continuation?.kind, "spell-rays");
    assert.deepEqual(saved.continuation.cast.targetIds, [copy.state.combat?.combatants[3].id]);
    await startSession(copy.token);
    dice.push(0.9, 0, 0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[1].hp, defender.hero.hp);
    assert.equal(after.combat?.combatants[2].hp, warlock.hero.hp - 2);
    assert.equal(after.combat?.combatants[3].hp, enemy.hp - 2);
    assert.equal(after.combat?.turnIndex, 1);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal(dice.length, 0);
  });

  it("checks Acid Splash adjacency at release and rolls one damage amount for both targets", async (t) => {
    const { host, join, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile"]);
    const witness = await join("Bri", "wizard", ["shield"]);
    assert.equal((await api("POST", `/api/table/characters/${caster.hero.id}/prepared-spells`, { token: caster.token,
      body: { spells: ["magic_missile"], cantrips: ["acid_splash"] } })).status, 200);
    const initiative = [0.99, 0.7, 0, 0];
    const combat = startCombat({ characters: [caster.hero, witness.hero], monsters: [{ kind: "ogre", count: 2 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const [, , first, second] = combat.combatants;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Only the accepted release can roll one damage die and two saves");
      return dice.shift()!;
    });
    const act = (input: object) => api("POST", "/api/table/combat/actions", { token: caster.token,
      body: { turnId: combatTurn(combat).id, ...input } });
    assert.equal((await act({ kind: "ready-spell", spell: "acid_splash", trigger: "The ogres line up" })).status, 200);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token,
      body: { targetId: caster.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-spell");
    assert.equal((await react(caster.token, pending.id, { response: "ready-spell", targetIds: [witness.hero.id, first.id] })).status, 409);
    dice.push(0.9, 0, 0);
    assert.equal((await react(caster.token, pending.id, { response: "ready-spell", targetIds: [first.id, second.id] })).status, 200);
    const after = await table(host.token);
    assert.equal(after.combat?.combatants[2].hp, first.hp - 6);
    assert.equal(after.combat?.combatants[3].hp, second.hp - 6);
    assert.equal(after.combat?.combatants[0].reactionSpent, true);
    assert.deepEqual(after.characters.find(({ name }) => name === "Ada")?.slotsUsed, []);
    assert.equal(dice.length, 0);
  });

  it("queues automatic Ready in initiative order before an enemy acts and restores the remaining prompts", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["acid_arrow"], 900);
    const mover = await join("Bri", "wizard", ["shield"]);
    const guard = await join("Ren", "warlock", ["hellish_rebuke"]);
    const distant = await join("Dee", "wizard", ["magic_missile"]);
    const initiative = [0.99, 0.8, 0.65, 0.45, 0];
    const combat = startCombat({ characters: [caster.hero, mover.hero, guard.hero, distant.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[4];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The enemy's turn must wait until all automatic Ready reactions are answered");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const declarations = [
      { token: caster.token, kind: "ready-spell", spell: "acid_arrow", enemyTurnWithinFeet: 30 },
      { token: mover.token, kind: "ready-move", enemyTurnWithinFeet: 10 },
      { token: guard.token, kind: "ready-attack", enemyTurnWithinFeet: 30 },
      { token: distant.token, kind: "ready-attack", enemyTurnWithinFeet: 5 },
    ];
    for (const { token, ...input } of declarations) {
      const before = await table(host.token);
      assert.equal(before.combat?.pendingReaction, undefined);
      const turnId = combatTurn(before.combat!).id;
      const declared = await act(token, turnId, { ...input, trigger: "Describe the trigger" });
      assert.equal(declared.status, 200, JSON.stringify(declared.body));
      if (token === distant.token) {
        const position = (await table(host.token)).combat!;
        const obscured = {
          ...position, combatants: position.combatants.map((actor) => actor.id === enemy.id
            ? { ...actor, conditions: [...actor.conditions, "invisible"] } : actor),
        };
        assert.equal(advanceTurn(obscured, () => 0).state.pendingReaction, undefined);
      }
      assert.equal((await act(token, turnId, { kind: "end-turn" })).status, 200);
    }
    const opening = await table(host.token);
    assert.equal(opening.combat?.combatants[opening.combat.turnIndex].id, enemy.id);
    assert.equal(opening.combat?.turn?.rechargeChecked, undefined);
    const first = opening.combat?.pendingReaction;
    assert.equal(first?.kind, "ready-spell");
    assert.equal(first.targetId, caster.hero.id);
    assert.equal(first.automatic, true);
    assert.deepEqual(opening.combat?.turn?.readyQueue, [mover.hero.id, guard.hero.id]);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-spell");
    assert.equal(saved.automatic, true);
    assert.deepEqual(copy.state.combat?.turn?.readyQueue, copy.state.combat?.combatants.slice(1, 3).map(({ id }) => id));
    await startSession(copy.token);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 409);
    const copiedNext = await table(copy.token);
    assert.equal(copiedNext.combat?.pendingReaction?.kind, "ready-move");
    assert.equal(copiedNext.combat.pendingReaction.targetId, copy.state.combat?.combatants[1].id);
    assert.equal(copiedNext.combat.combatants[0].reactionSpent, undefined);
    assert.deepEqual(copiedNext.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    const restoredMover = await reclaim(copy, "Bri");
    assert.equal((await react(restoredMover, copiedNext.combat.pendingReaction.id, { response: "ready-move", zoneId: "exit" })).status, 200);
    const copiedAfter = (await table(copy.token)).combat!;
    assert.equal(copiedAfter.combatants[1].zoneId, "exit");
    assert.equal(copiedAfter.pendingReaction?.targetId, copy.state.combat?.combatants[2].id);

    const bonus = 2 + Math.floor((caster.hero.abilities.int - 10) / 2);
    dice.push((mover.hero.ac + 1 - bonus - 0.5) / 20);
    const released = await react(caster.token, first.id, { response: "ready-spell", targetId: mover.hero.id });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const waiting = (await table(host.token)).combat!;
    assert.equal(waiting.pendingShield?.targetId, mover.hero.id);
    assert.deepEqual(waiting.turn?.readyQueue, [mover.hero.id, guard.hero.id]);
    dice.push(0, 0, 0, 0);
    assert.equal((await react(mover.token, waiting.pendingShield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const after = (await table(host.token)).combat!;
    assert.equal(after.pendingReaction?.kind, "ready-attack");
    assert.equal(after.pendingReaction.targetId, guard.hero.id);
    assert.equal(after.combatants[1].reactionSpent, true);
    assert.equal(after.combatants[1].hp, mover.hero.hp - 2);
    assert.equal(after.turn?.id, opening.combat?.turn?.id);
    assert.equal(after.turn?.readyQueue, undefined);
    assert.equal(dice.length, 0);
  });

  it("restores Ready reactions at an enemy's range crossing and resumes from the paid movement step", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["acid_arrow"], 900);
    const mover = await join("Bri", "wizard", ["shield"]);
    const guard = await join("Ren", "warlock", ["hellish_rebuke"]);
    const alreadyInRange = await join("Dee", "wizard", ["magic_missile"]);
    const initiative = [0.99, 0.8, 0.65, 0.45, 0];
    const combat = startCombat({ characters: [caster.hero, mover.hero, guard.hero, alreadyInRange.hero],
      monsters: [{ kind: "wolf", count: 1 }], layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[4];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The enemy cannot roll an attack before the range-crossing reactions finish");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    for (const { token, ...input } of [
      { token: caster.token, kind: "ready-spell", spell: "acid_arrow", enemyEntersWithinFeet: 30 },
      { token: mover.token, kind: "ready-move", enemyEntersWithinFeet: 5 },
      { token: guard.token, kind: "ready-attack", enemyEntersWithinFeet: 30 },
      { token: alreadyInRange.token, kind: "ready-attack", enemyEntersWithinFeet: 60 },
    ]) {
      const before = await settled(host.token);
      assert.equal(before.combat?.pendingReaction, undefined);
      const turnId = combatTurn(before.combat!).id;
      const declared = await act(token, turnId, { ...input, trigger: "Movement trigger" });
      assert.equal(declared.status, 200, JSON.stringify(declared.body));
      assert.equal((await act(token, turnId, { kind: "end-turn" })).status, 200);
    }
    const crossing = (await settled(host.token)).combat!;
    assert.equal(crossing.combatants[crossing.turnIndex].id, enemy.id);
    assert.equal(crossing.combatants[4].zoneId, "middle");
    assert.equal(crossing.turn?.movementSpent, 20);
    assert.equal(crossing.turn?.monsterAttacks, undefined);
    assert.equal(crossing.pendingReaction?.kind, "ready-spell");
    assert.equal(crossing.pendingReaction.targetId, caster.hero.id);
    assert.equal(crossing.pendingReaction.automatic, "enemy-entered-range");
    assert.deepEqual(crossing.turn.readyQueue, [guard.hero.id]);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-spell");
    assert.equal(saved.automatic, "enemy-entered-range");
    assert.equal(copy.state.combat?.turn?.readyQueueFromMovement, true);
    assert.deepEqual(copy.state.combat?.turn?.readyQueue, [copy.state.combat?.combatants[2].id]);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    dice.push(0.8, 0, 0, 0, 0);
    const released = await react(owner, saved.id, { response: "ready-spell", targetId: copy.state.combat?.combatants[4].id });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    const second = (await settled(copy.token)).combat!;
    assert.equal(second.pendingReaction?.kind, "ready-attack");
    assert.equal(second.pendingReaction.targetId, copy.state.combat?.combatants[2].id);
    assert.equal(second.pendingReaction.automatic, "enemy-entered-range");
    assert.equal(second.combatants[4].hp, enemy.hp - 4);
    assert.equal(second.combatants[4].zoneId, "middle");
    assert.equal(second.turn?.movementSpent, 20);
    assert.equal((await react(copy.token, second.pendingReaction.id, { response: "pass" })).status, 200);
    const approach = (await settled(copy.token)).combat!;
    assert.equal(approach.pendingReaction?.kind, "ready-move");
    assert.equal(approach.pendingReaction.targetId, copy.state.combat?.combatants[1].id);
    assert.equal(approach.pendingReaction.automatic, "enemy-entered-range");
    assert.equal(approach.combatants[4].zoneId, "party");
    assert.equal(approach.turn?.id, copy.state.combat?.turn?.id);
    assert.equal(approach.turn?.movementSpent, 40);
    assert.equal(approach.turn?.monsterAttacks, undefined);
    assert.equal(approach.turn?.readyQueue, undefined);
    assert.equal(dice.length, 0);
  });

  it("restores a Ready queue triggered when an ally shoves a visible enemy into range", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const mover = await join("Ada", "wizard", ["magic_missile"]);
    const guard = await join("Bri", "wizard", ["shield"]);
    const shover = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.8, 0.6, 0];
    const layout = encounterLayout("close-quarters");
    layout.zones.push({ id: "alcove", name: "Alcove" });
    layout.paths.push({ from: "enemy", to: "alcove", feet: 5 });
    const combat = startCombat({ characters: [mover.hero, guard.hero, shover.hero], monsters: [{ kind: "wolf", count: 1 }],
      layout, rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].zoneId = "alcove";
    combat.combatants[1].zoneId = "alcove";
    combat.combatants[3].zoneId = "middle";
    const enemy = combat.combatants[3];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    for (const [token, kind] of [[mover.token, "ready-move"], [guard.token, "ready-attack"]]) {
      const before = (await table(host.token)).combat!;
      const turnId = combatTurn(before).id;
      assert.equal((await act(token, turnId, { kind, trigger: "Enemy reaches the alcove", enemyEntersWithinFeet: 5 })).status, 200);
      assert.equal((await act(token, turnId, { kind: "end-turn" })).status, 200);
    }
    const dice = [0.99, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Only the shove contest should roll");
      return dice.shift()!;
    });
    const beforeShove = (await table(host.token)).combat!;
    const turnId = combatTurn(beforeShove).id;
    const shove = await act(shover.token, turnId, { kind: "shove", targetId: enemy.id, zoneId: "enemy" });
    assert.equal(shove.status, 200, JSON.stringify(shove.body));
    const waiting = (await table(host.token)).combat!;
    const pending = waiting.pendingReaction;
    assert.equal(pending?.kind, "ready-move");
    assert.equal(pending.automatic, "enemy-entered-range");
    assert.equal(pending.triggerSourceId, enemy.id);
    assert.equal(waiting.combatants[waiting.turnIndex].id, shover.hero.id);
    assert.equal(waiting.combatants[3].zoneId, "enemy");
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    assert.equal(saved.triggerSourceId, copy.state.combat?.combatants[3].id);
    assert.equal(copy.state.combat?.turn?.readyQueueSourceId, saved.triggerSourceId);
    assert.deepEqual(copy.state.combat?.turn?.readyQueue, [copy.state.combat?.combatants[1].id]);
    await startSession(copy.token);
    const moved = await react(await reclaim(copy, "Ada"), saved.id, { response: "ready-move", zoneId: "enemy" });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const second = (await table(copy.token)).combat!;
    assert.equal(second.pendingReaction?.kind, "ready-attack");
    assert.equal(second.pendingReaction.triggerSourceId, saved.triggerSourceId);
    assert.equal(second.combatants[0].zoneId, "enemy");
    assert.equal((await react(copy.token, second.pendingReaction.id, { response: "pass" })).status, 200);
    const resumed = (await table(copy.token)).combat!;
    assert.equal(resumed.turnIndex, 2);
    assert.equal(resumed.turn?.id, copy.state.combat?.turn?.id);
    assert.equal(resumed.turn?.action, "other");
    assert.equal(resumed.turn?.weaponAttacks, 1);
    assert.equal(resumed.combatants[3].zoneId, "enemy");
    assert.equal(resumed.pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  for (const retreat of [false, true]) it(`pauses a blink dog's ${retreat ? "retreat" : "approach"} teleport for a Ready reaction`, async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const watcher = await join("Ada", "wizard", ["magic_missile"]);
    const ally = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.7, 0];
    const layout = encounterLayout("open-approach");
    if (retreat) {
      layout.zones = layout.zones.filter(({ id }) => id !== "exit");
      layout.paths = layout.paths.filter(({ from, to }) => from !== "exit" && to !== "exit");
    }
    const combat = startCombat({ characters: [watcher.hero, ally.hero], monsters: [{ kind: "blink_dog", count: 1 }],
      layout, rng: () => initiative.shift() ?? 0 });
    const dog = combat.combatants[2];
    if (retreat) {
      combat.combatants[0].zoneId = "enemy";
      dog.zoneId = "party";
      dog.hp = 1;
    }
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = retreat ? [0] : [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Teleport should neither roll an extra bite nor recharge again after restoration");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const turnId = combatTurn(combat).id;
    const declaration = await act(watcher.token, turnId, {
      kind: "ready-attack", trigger: "The blink dog arrives", enemyEntersWithinFeet: 30,
    });
    assert.equal(declaration.status, 200, JSON.stringify(declaration.body));
    assert.equal((await act(watcher.token, turnId, { kind: "end-turn" })).status, 200);
    const second = (await table(host.token)).combat!;
    assert.equal((await act(ally.token, combatTurn(second).id, { kind: "end-turn" })).status, 200);
    const crossing = (await settled(host.token)).combat!;
    assert.equal(crossing.pendingReaction?.kind, "ready-attack");
    assert.equal(crossing.pendingReaction.automatic, "enemy-entered-range");
    assert.equal(crossing.pendingReaction.triggerSourceId, dog.id);
    assert.equal(crossing.combatants[2].zoneId, retreat ? "middle" : "party");
    assert.equal(crossing.combatants[2].teleportSpent, true);
    assert.equal(crossing.turn?.rechargeChecked, true);
    assert.equal(Boolean(crossing.turn?.finishAfterTeleport), retreat);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-attack");
    await startSession(copy.token);
    if (!retreat) dice.push(0); // One bite, after the Ready response.
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const after = (await settled(copy.token)).combat!;
    assert.equal(after.turnIndex, 0);
    assert.equal(after.combatants[2].zoneId, retreat ? "middle" : "party");
    assert.equal(after.combatants[2].teleportSpent, true);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  for (const spell of ["telekinesis", "arcane_hand"] as const) it(`restores a Ready trigger after displacement by ${spell}`, async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const watcher = await join("Ada", "wizard", ["magic_missile"]);
    const caster = await join("Bri", "wizard", [spell], 48000);
    const initiative = [0.99, 0.7, 0];
    const layout = encounterLayout("close-quarters");
    layout.zones.push({ id: "alcove", name: "Alcove" }, { id: "flank", name: "Flank" });
    layout.paths.push({ from: "enemy", to: "alcove", feet: 5 }, { from: "middle", to: "flank", feet: 5 });
    const combat = startCombat({ characters: [watcher.hero, caster.hero], monsters: [{ kind: "wolf", count: 1 }],
      layout, rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].zoneId = "alcove";
    combat.combatants[2].zoneId = "middle";
    const targetId = combat.combatants[2].id;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = spell === "arcane_hand" ? [0, 0.99, 0] : [0, 0.99];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The forced-movement contest must resolve once");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    assert.equal((await act(watcher.token, first, { kind: "ready-move", enemyEntersWithinFeet: 5, trigger: "A foe reaches the alcove" })).status, 200);
    assert.equal((await act(watcher.token, first, { kind: "end-turn" })).status, 200);
    const before = (await table(host.token)).combat!;
    const placement = spell === "arcane_hand" ? { kind: "arcane-hand", command: "push", zoneId: "flank" } : { kind: "telekinesis" };
    const cast = await act(caster.token, combatTurn(before).id, {
      kind: "battlefield-magic", use: { ...placement, cast: true, slotLevel: 5, targetId, destinationId: "enemy" },
    });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const waiting = (await table(host.token)).combat!;
    assert.equal(waiting.combatants[2].zoneId, "enemy");
    assert.equal(waiting.pendingReaction?.kind, "ready-move");
    assert.equal(waiting.pendingReaction.triggerSourceId, targetId);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    assert.equal(saved.triggerSourceId, copy.state.combat?.combatants[2].id);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    assert.equal((await react(owner, saved.id, { response: "ready-move", zoneId: "enemy" })).status, 200);
    assert.equal((await react(owner, saved.id, { response: "ready-move", zoneId: "enemy" })).status, 409);
    const after = await table(copy.token);
    assert.equal(after.combat?.turn?.id, copy.state.combat?.turn?.id);
    assert.equal(after.combat?.turn?.action, "leveled-spell");
    assert.equal(after.combat?.combatants[0].zoneId, "enemy");
    assert.equal(after.combat?.combatants[1].concentration?.spell, spell);
    assert.equal(after.combat?.combatants[2].zoneId, "enemy");
    assert.deepEqual(after.characters.find(({ name }) => name === "Bri")?.slotsUsed, [0, 0, 0, 0, 1]);
    assert.equal(dice.length, 0);
  });

  it("queues both Ready trigger types after Gust of Wind pushes an enemy at turn start", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const wind = await join("Ada", "druid", ["gust_of_wind"], 900);
    const mover = await join("Bri", "wizard", ["shield"]);
    const guard = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.8, 0.6, 0];
    const layout = encounterLayout("close-quarters");
    layout.zones.push({ id: "alcove", name: "Alcove" });
    layout.paths.push({ from: "enemy", to: "alcove", feet: 5 }, { from: "party", to: "alcove", feet: 10 });
    const combat = startCombat({ characters: [wind.hero, mover.hero, guard.hero], monsters: [{ kind: "wolf", count: 1 }],
      layout, rng: () => initiative.shift() ?? 0 });
    combat.combatants[1].zoneId = "alcove";
    combat.combatants[2].zoneId = "alcove";
    combat.combatants[3].zoneId = "middle";
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Only one wind save may roll before the Ready queue finishes");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    const gust = await act(wind.token, first, { kind: "sustained-spell", spell: "gust_of_wind", step: "cast", zoneId: "enemy" });
    assert.equal(gust.status, 200, JSON.stringify(gust.body));
    assert.equal((await act(wind.token, first, { kind: "end-turn" })).status, 200);
    for (const { token, ...input } of [
      { token: mover.token, kind: "ready-move", enemyEntersWithinFeet: 5 },
      { token: guard.token, kind: "ready-attack", enemyTurnWithinFeet: 5 },
    ]) {
      const before = (await table(host.token)).combat!;
      const turnId = combatTurn(before).id;
      assert.equal((await act(token, turnId, { ...input, trigger: "The wolf comes near" })).status, 200);
      if (token === guard.token) dice.push(0);
      assert.equal((await act(token, turnId, { kind: "end-turn" })).status, 200);
    }
    const opening = (await settled(host.token)).combat!;
    assert.equal(opening.combatants[3].zoneId, "enemy");
    assert.equal(opening.pendingReaction?.kind, "ready-move");
    assert.equal(opening.pendingReaction.automatic, "enemy-entered-range");
    assert.deepEqual(opening.turn?.readyQueue, [guard.hero.id]);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    await startSession(copy.token);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const after = (await settled(copy.token)).combat!;
    assert.equal(after.pendingReaction?.kind, "ready-attack");
    assert.equal(after.pendingReaction.automatic, true);
    assert.equal(after.combatants[3].zoneId, "enemy");
    assert.equal(after.turn?.monsterAttacks, undefined);
    assert.equal(after.turn?.readyQueue, undefined);
    assert.equal(dice.length, 0);
  });

  it("offers spell-completion Ready after damage reactions and skips it when Counterspell succeeds", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const watcher = await join("Ada", "wizard", ["counterspell", "acid_arrow"], 6500);
    const target = await join("Ren", "warlock", ["hellish_rebuke"], 6500);
    const initiative = [0.99, 0.8, 0];
    const combat = startCombat({ characters: [watcher.hero, target.hero], monsters: [{ kind: "night_hag", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[1].zoneId = "middle";
    combat.combatants[1].hp = 12;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Only the original spell damage should roll");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    assert.equal((await act(watcher.token, first, { kind: "ready-spell", spell: "acid_arrow", slotLevel: 2,
      enemyCastsWithinFeet: 60, trigger: "The hag finishes a spell" })).status, 200);
    assert.equal((await act(watcher.token, first, { kind: "end-turn" })).status, 200);
    const before = (await table(host.token)).combat!;
    assert.equal((await act(target.token, combatTurn(before).id, { kind: "ready-attack",
      enemyCastsWithinFeet: 30, trigger: "The hag finishes a spell" })).status, 200);
    assert.equal((await act(target.token, combatTurn(before).id, { kind: "end-turn" })).status, 200);
    const casting = (await settled(host.token)).combat!;
    const counter = casting.pendingReaction;
    assert.equal(counter?.kind, "counterspell");
    assert.equal(counter.spell, "magic_missile");
    assert.equal(counter.spellTargetId, target.hero.id);
    const copy = await restore();
    await startSession(copy.token);
    const cancelled = await react(watcher.token, counter.id, { response: "counterspell", slotLevel: 3 });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    const interrupted = (await settled(host.token)).combat!;
    assert.equal(interrupted.turnIndex, 0);
    assert.equal(interrupted.pendingReaction, undefined);
    assert.equal(interrupted.combatants[1].hp, 12);

    dice.push(0, 0, 0);
    const passed = await react(copy.token, copy.state.combat!.pendingReaction!.id, { response: "pass" });
    assert.equal(passed.status, 200, JSON.stringify(passed.body));
    const damaged = (await settled(copy.token)).combat!;
    assert.equal(damaged.pendingReaction?.kind, "hellish-rebuke");
    assert.equal(damaged.pendingReaction.continuation?.kind, "after-monster-spell");
    assert.equal(damaged.combatants[1].hp, 6);
    assert.equal((await react(copy.token, damaged.pendingReaction.id, { response: "pass" })).status, 200);
    const ready = (await settled(copy.token)).combat!;
    assert.equal(ready.pendingReaction?.kind, "ready-spell");
    assert.equal(ready.pendingReaction.automatic, "enemy-finished-spell");
    assert.equal(ready.turn?.finishAfterSpellReady, true);
    assert.equal(ready.turn?.id, damaged.turn?.id);
    assert.deepEqual(ready.turn?.readyQueue, [ready.combatants[1].id]);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    await startSession(restored.token);
    assert.equal((await react(restored.token, restored.state.combat!.pendingReaction!.id, { response: "pass" })).status, 200);
    const second = (await settled(restored.token)).combat!;
    assert.equal(second.pendingReaction?.kind, "ready-attack");
    assert.equal(second.pendingReaction.automatic, "enemy-finished-spell");
    assert.equal(second.pendingReaction.targetId, restored.state.combat?.combatants[1].id);
    assert.equal(second.turn?.id, restored.state.combat?.turn?.id);
    assert.equal((await react(restored.token, second.pendingReaction.id, { response: "pass" })).status, 200);
    const resumed = await settled(restored.token);
    assert.equal(resumed.combat?.turnIndex, 0);
    assert.equal(resumed.combat?.pendingReaction, undefined);
    assert.equal(resumed.combat?.combatants[1].hp, 6);
    assert.deepEqual(resumed.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal(dice.length, 0);
  });

  it("restores Ready after a scout's first and last shots without repeating either attack", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const watcher = await join("Ada", "warlock", ["hellish_rebuke"], 6500);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [watcher.hero], monsters: [{ kind: "scout", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.8, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Resolved shots must not roll again");
      return dice.shift()!;
    });
    const act = (input: object) => api("POST", "/api/table/combat/actions", {
      token: watcher.token, body: { turnId: combatTurn(combat).id, ...input },
    });
    assert.equal((await act({ kind: "ready-attack", enemyAttacksWithinFeet: 60, trigger: "The scout shoots" })).status, 200);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const damage = (await settled(host.token)).combat!;
    assert.equal(damage.pendingReaction?.kind, "hellish-rebuke");
    assert.equal(damage.pendingReaction.continuation?.kind, "after-monster-attack");
    assert.equal(damage.turn?.monsterAttacks, 1);
    const afterFirstHit = damage.combatants[0].hp;
    assert.ok(afterFirstHit < watcher.hero.hp);
    assert.equal((await react(host.token, damage.pendingReaction.id, { response: "pass" })).status, 200);
    const firstShot = (await settled(host.token)).combat!;
    assert.equal(firstShot.pendingReaction?.kind, "ready-attack");
    assert.equal(firstShot.pendingReaction.automatic, "enemy-finished-attack");
    assert.equal(firstShot.turn?.finishAfterAttackReady, undefined);
    const copy = await restore();
    await startSession(copy.token);
    dice.push(0); // The second shot misses and still triggers Ready.
    assert.equal((await react(copy.token, copy.state.combat!.pendingReaction!.id, { response: "pass" })).status, 200);
    const secondShot = (await settled(copy.token)).combat!;
    assert.equal(secondShot.pendingReaction?.kind, "ready-attack");
    assert.equal(secondShot.pendingReaction.automatic, "enemy-finished-attack");
    assert.equal(secondShot.turn?.finishAfterAttackReady, "finish");
    assert.equal(secondShot.turn?.id, copy.state.combat?.turn?.id);
    const backup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = imported.body as SessionResponse;
    await startSession(restored.token);
    assert.equal((await react(restored.token, restored.state.combat!.pendingReaction!.id, { response: "pass" })).status, 200);
    const after = (await settled(restored.token)).combat!;
    assert.equal(after.turnIndex, 0);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.combatants[0].hp, afterFirstHit);
    assert.equal(dice.length, 0);
  });

  it("restores a readied route and provokes a single hit without using the active hero's movement", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const mover = await join("Ren", "warlock", ["hellish_rebuke"]);
    const other = await join("Bri", "wizard", ["shield"]);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [mover.hero, other.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[2].zoneId = "middle";
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const trigger = "Bri gives the signal";
    const firstTurn = combatTurn(combat).id;
    assert.equal((await act(mover.token, firstTurn, { kind: "ready-move", trigger })).status, 200);
    assert.equal((await act(mover.token, firstTurn, { kind: "end-turn" })).status, 200);
    const secondTurn = combatTurn((await table(host.token)).combat!).id;
    assert.equal((await act(other.token, secondTurn, { kind: "disengage" })).status, 200);
    assert.equal((await act(other.token, secondTurn, { kind: "move", zoneId: "exit", expectedMovementSpent: 0 })).status, 200);
    const confirm = () => api("POST", "/api/table/combat/ready-trigger", { token: host.token, body: { targetId: mover.hero.id } });
    assert.equal((await confirm()).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-move");
    const move = { response: "ready-move", zoneIds: ["exit", "party", "middle"] };
    assert.equal((await react(other.token, pending.id, move)).status, 403);
    assert.equal((await react(mover.token, pending.id, { ...move, zoneIds: ["enemy"] })).status, 409);
    assert.equal((await react(mover.token, pending.id, { ...move, zoneIds: ["exit", "party", "exit", "party"] })).status, 409);
    assert.equal((await react(host.token, pending.id, { response: "pass" })).status, 200);
    assert.equal((await confirm()).status, 200);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "ready-move");
    assert.equal(saved.targetId, copy.state.combat?.combatants[0].id);
    assert.equal(copy.state.combat?.combatants[0].readiedMove?.trigger, trigger);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ren");
    const rolls = [0.8, 0, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "The move should resolve exactly one opportunity attack");
      return rolls.shift()!;
    });
    const moved = await react(owner, saved.id, move);
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal((await react(owner, saved.id, move)).status, 409);
    const after = (await table(copy.token)).combat!;
    assert.equal(after.combatants[0].zoneId, "middle");
    assert.equal(after.combatants[0].hp, mover.hero.hp - 6);
    assert.equal(after.combatants[0].reactionSpent, true);
    assert.equal(after.combatants[0].readiedMove, undefined);
    assert.equal(after.combatants[2].reactionSpent, true);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.turnIndex, 1);
    assert.equal(after.turn?.movementSpent, 10);
    assert.equal(after.turn?.disengaged, true);
    assert.equal(rolls.length, 0);
    const expired = advanceTurn(advanceTurn({ ...copy.state.combat!, pendingReaction: undefined }, () => 0).state, () => 0).state;
    assert.equal(expired.combatants[expired.turnIndex].id, saved.targetId);
    assert.equal(expired.combatants[expired.turnIndex].readiedMove, undefined);
  });

  it("applies Spike Growth on each segment of a readied route without offering the mover a second reaction", async (t) => {
    const { host, join, react } = await reactionTable();
    const mover = await join("Ren", "warlock", ["hellish_rebuke"], 900);
    const druid = await join("Ada", "druid", ["spike_growth"], 900);
    const initiative = [0.99, 0.7, 0];
    const combat = startCombat({ characters: [mover.hero, druid.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const firstTurn = combatTurn(combat).id;
    assert.equal((await act(mover.token, firstTurn, { kind: "ready-move", trigger: "Ada gives the signal" })).status, 200);
    assert.equal((await act(mover.token, firstTurn, { kind: "end-turn" })).status, 200);
    const druidTurn = combatTurn((await table(host.token)).combat!).id;
    const cast = await act(druid.token, druidTurn, { kind: "area-spell", spell: "spike_growth", zoneId: "enemy", slotLevel: 2 });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    assert.equal((await api("POST", "/api/table/combat/ready-trigger", { token: host.token, body: { targetId: mover.hero.id } })).status, 200);
    const pending = (await table(host.token)).combat?.pendingReaction;
    assert.equal(pending?.kind, "ready-move");
    const rolls = [0, 0, 0, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "Each five-foot path deals 2d4 once");
      return rolls.shift()!;
    });
    const moved = await react(mover.token, pending.id, { response: "ready-move", zoneIds: ["middle", "enemy"] });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    const after = (await table(host.token)).combat!;
    assert.equal(after.combatants[0].zoneId, "enemy");
    assert.equal(after.combatants[0].hp, mover.hero.hp - 4);
    assert.equal(after.combatants[0].reactionSpent, true);
    assert.equal(after.pendingReaction, undefined);
    assert.equal(after.turn?.id, druidTurn);
    assert.equal(after.turn?.movementSpent ?? 0, 0);
    assert.equal(rolls.length, 0);
  });

  it("keeps a completed Spike Growth crossing while Hellish Rebuke waits", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const druid = await join("Ada", "druid", ["spike_growth"], 900);
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [druid.hero, warlock.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The crossing's damage should be rolled once");
      return dice.shift()!;
    });
    const act = (token: string, turnId: string, input: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { turnId, ...input } });
    const first = combatTurn(combat).id;
    const cast = await act(druid.token, first, { kind: "area-spell", spell: "spike_growth", zoneId: "enemy", slotLevel: 2 });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    assert.equal((await act(druid.token, first, { kind: "end-turn" })).status, 200);
    const before = (await table(warlock.token)).combat!;
    dice.push(0, 0, 0, 0);
    const move = { kind: "move", zoneId: "exit", expectedMovementSpent: 0 };
    assert.equal((await act(warlock.token, combatTurn(before).id, move)).status, 200);
    const waiting = (await table(warlock.token)).combat!;
    const pending = waiting.pendingReaction;
    assert.equal(pending?.kind, "hellish-rebuke");
    assert.equal(pending.attackerId, druid.hero.id);
    assert.equal(waiting.combatants[1].hp, warlock.hero.hp - 4);
    assert.equal(waiting.combatants[1].zoneId, "exit");
    assert.equal(waiting.turn?.movementSpent, 20);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "hellish-rebuke");
    assert.notEqual(saved.attackerId, pending.attackerId);
    await startSession(copy.token);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const finished = (await table(copy.token)).combat!;
    assert.equal(finished.combatants[1].hp, warlock.hero.hp - 4);
    assert.equal(finished.combatants[1].zoneId, "exit");
    assert.equal(finished.turn?.movementSpent, 20);
    assert.equal(finished.pendingReaction, undefined);
    assert.equal(dice.length, 0);
  });

  it("pauses at a start-of-turn Moonbeam hit after refreshing the hero's reaction", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const druid = await join("Ada", "druid", ["moonbeam"], 900);
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"]);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [druid.hero, warlock.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    combat.combatants[1].reactionSpent = true;
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length);
      return dice.shift()!;
    });
    const turnId = combatTurn(combat).id;
    const act = (input: object) => api("POST", "/api/table/combat/actions", {
      token: druid.token, body: { turnId, ...input },
    });
    const cast = await act({ kind: "area-spell", spell: "moonbeam", zoneId: "party", slotLevel: 2 });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    dice.push(0, 0, 0);
    assert.equal((await act({ kind: "end-turn" })).status, 200);
    const waiting = await table(warlock.token);
    const pending = waiting.combat?.pendingReaction;
    assert.equal(pending?.kind, "hellish-rebuke");
    assert.equal(pending.continuation?.kind, "after-opening-hazards");
    assert.equal(waiting.turn.activeCombatantId, warlock.hero.id);
    assert.equal(waiting.combat?.combatants[1].reactionSpent, false);
    assert.equal(waiting.combat?.combatants[1].hp, warlock.hero.hp - 2);
    assert.equal((await restore()).state.combat?.pendingReaction?.kind, "hellish-rebuke");
    assert.equal((await react(warlock.token, pending.id, { response: "pass" })).status, 200);
    assert.equal((await react(warlock.token, pending.id, { response: "pass" })).status, 409);
    const after = await table(warlock.token);
    assert.equal(after.combat?.turn?.id, waiting.combat?.turn?.id);
    assert.equal(after.combat?.combatants[1].hp, warlock.hero.hp - 2);
    assert.equal(dice.length, 0);
  });

  it("restores concentration before the Acid Arrow reaction and consumes each queued hit once", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"], 900);
    const wizard = await join("Ada", "wizard", ["acid_arrow"], 900);
    const dice = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [warlock.hero, wizard.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => dice.shift()! });
    const target = combat.combatants[0];
    target.inspiration = { sides: 8, expiresRound: 101 };
    target.concentration = { id: "ward", spell: "shield_of_faith", targetId: target.id, expiresRound: 10, saveModifier: 2 };
    target.acidArrows = [{ dice: 2, sourceId: wizard.hero.id }, { dice: 3, sourceId: wizard.hero.id }];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0, 0, 0.99);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected acid or focus roll"); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token: warlock.token, body: { turnId: combatTurn(combat).id, kind: "end-turn" },
    })).status, 200);
    const copy = await restore();
    const owner = await reclaim(copy, "Ren");
    const saved = () => getCombat(copy.state.campaign.id)!;
    const first = saved().pendingReaction;
    assert.ok(first?.kind === "save" && first.hazard?.phase.trigger === "acid");
    assert.equal(saved().combatants[0].hp, target.hp - 2);
    assert.equal((await react(owner, first.id, { response: "pass" })).status, 200);
    assert.equal((await react(owner, first.id, { response: "pass" })).status, 409);
    const window = saved().pendingReaction;
    assert.ok(window?.kind === "hellish-rebuke" && window.attackerId === saved().combatants[1].id);
    dice.push(0, 0, 0, 0);
    assert.equal((await react(owner, window.id, { response: "pass" })).status, 200);
    const second = saved().pendingReaction;
    assert.ok(second?.kind === "save" && second.hazard?.focus?.damage === 3);
    assert.equal((await react(owner, second.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[0].concentration, undefined);
    assert.equal((await react(owner, saved().pendingReaction!.id, { response: "pass" })).status, 200);
    assert.equal(saved().combatants[0].hp, target.hp - 5);
    assert.equal(saved().turnIndex, 1);
    assert.equal(dice.length, 0);
  });

  it("restores an Acid Arrow reaction between attributed delayed hits without rerolling the first hit", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"], 900);
    const wizard = await join("Ada", "wizard", ["acid_arrow"], 900);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [warlock.hero, wizard.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    combat.combatants[0].acidArrows = [{ dice: 2, sourceId: wizard.hero.id }, { dice: 3, sourceId: wizard.hero.id }];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A paused Acid Arrow cannot reroll");
      return dice.shift()!;
    });
    const turnId = combatTurn(combat).id;
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token: warlock.token, body: { turnId, kind: "end-turn" },
    })).status, 200);
    const waiting = (await table(warlock.token)).combat!;
    const pending = waiting.pendingReaction;
    assert.equal(pending?.kind, "hellish-rebuke");
    assert.equal(pending.continuation?.kind, "delayed-acid");
    assert.equal(waiting.combatants[0].hp, warlock.hero.hp - 2);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "hellish-rebuke");
    assert.deepEqual(copy.state.combat?.combatants[0].acidArrows, [{ dice: 3, sourceId: saved.attackerId }]);
    await startSession(copy.token);
    dice.push(0, 0, 0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const second = (await table(copy.token)).combat?.pendingReaction;
    assert.equal(second?.kind, "hellish-rebuke");
    assert.equal((await react(copy.token, second.id, { response: "pass" })).status, 200);
    const finished = (await table(copy.token)).combat!;
    assert.equal(finished.combatants[0].hp, warlock.hero.hp - 5);
    assert.equal(finished.combatants[0].acidArrows, undefined);
    assert.equal(finished.turnIndex, 1);
    assert.equal(dice.length, 0);
  });

  it("keeps Quickened Spell through Counterspell and pays only the bonus action, slot, and sorcery points", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["scorching_ray", "magic_missile"], 900, ["fire_bolt", "shocking_grasp"]);
    const counter = await join("Bri", "wizard", ["counterspell"], 6500);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "quickened", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [trained.body as Character, counter.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()! });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "No attack is rolled before Counterspell."); return dice.shift()!; });
    const enemy = combat.combatants[2];
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", turnId: combatTurn(combat).id, spell: "scorching_ray", slotLevel: 2,
      targetIds: [enemy.id, enemy.id, enemy.id], metamagic: "quickened",
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    assert.equal((await table(host.token)).characters.find(hero => hero.id === caster.hero.id)?.supplies?.sorceryPointsSpent ?? 0, 0);
    const copy = await restore();
    const pending = copy.state.combat?.pendingReaction;
    assert.equal(pending?.kind, "counterspell");
    assert.equal(pending.heroCast?.metamagic, "quickened");
    const counterOwner = await reclaim(copy, "Bri");
    const casterOwner = await reclaim(copy, "Ada");
    assert.equal((await react(counterOwner, pending.id, { response: "counterspell", slotLevel: 3 })).status, 200);
    const stopped = await table(copy.token);
    assert.equal(stopped.combat?.turn?.bonusSpell, true);
    assert.equal(stopped.combat?.turn?.action, null);
    const restored = stopped.characters.find(hero => hero.name === "Ada")!;
    assert.equal(restored.supplies?.sorceryPointsSpent, 2);
    assert.deepEqual(restored.slotsUsed, [0, 1]);
    const act = (spell: string) => api("POST", "/api/table/combat/actions", { token: casterOwner, body: {
      kind: "spell", turnId: stopped.combat!.turn!.id, spell, targetId: stopped.combat!.combatants[2].id,
    } });
    assert.equal((await act("magic_missile")).status, 409);
    dice.push(0);
    assert.equal((await act("fire_bolt")).status, 200);
    assert.equal((await table(copy.token)).combat?.turn?.action, "cantrip");
    assert.equal(dice.length, 0);
  });

  it("restores a distant touch attack before spending sorcery points and rolls damage out of normal reach", async t => {
    const { host, join, restore, reclaim } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["fire_bolt", "shocking_grasp"]);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "distant", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const enemy = combat.combatants[1];
    enemy.zoneId = "middle";
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.9];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const action = { kind: "spell", turnId: combatTurn(combat).id, spell: "shocking_grasp", targetId: enemy.id };
    const cast = (metamagic?: "quickened" | "distant") =>
      api("POST", "/api/table/combat/actions", { token: caster.token, body: { ...action, metamagic } });
    assert.equal((await cast()).status, 409);
    assert.equal((await cast("quickened")).status, 409);
    assert.equal((await cast("distant")).status, 200);
    const copy = await restore();
    const pending = copy.state.combat?.turn?.pendingAttack;
    assert.equal(pending?.spell?.metamagic, "distant");
    assert.equal(copy.state.characters[0].supplies?.sorceryPointsSpent ?? 0, 0);
    const owner = await reclaim(copy, "Ada");
    dice.push(0);
    assert.equal((await api("POST", "/api/table/combat/actions", { token: owner, body: {
      kind: "roll-attack-damage", turnId: copy.state.combat!.turn!.id, id: pending.id,
    } })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[1].hp, enemy.hp - 1);
    assert.equal(after.characters[0].supplies?.sorceryPointsSpent, 1);
    assert.deepEqual(after.characters[0].slotsUsed, []);
    assert.equal(dice.length, 0);
  });

  it("casts Subtle Spell inside Silence without offering Counterspell for a componentless cast", async t => {
    const { host, join } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["fire_bolt", "shocking_grasp"]);
    const counter = await join("Bri", "wizard", ["counterspell"], 6500);
    const train = (option: string, hero: Character) => api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option, revision: characterSupplies(hero).revision },
    });
    const first = await train("subtle", caster.hero);
    assert.equal(first.status, 200);
    const second = await train("distant", first.body as Character);
    assert.equal(second.status, 200);
    const trained = second.body as Character;
    assert.equal((await train("quickened", trained)).status, 409);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [trained, counter.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const [source, observer, enemy] = combat.combatants;
    observer.zoneId = "middle";
    combat.spellAreas = [{ sourceId: observer.id, spell: "silence", originId: "party", zoneIds: ["party"],
      expiresRound: combat.round + 10, slotLevel: 2 }];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const cast = (metamagic?: "subtle") => api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "spell", turnId: combatTurn(combat).id, spell: "fire_bolt", targetId: enemy.id, metamagic,
    } });
    const blocked = await cast();
    assert.equal(blocked.status, 409);
    assert.match(JSON.stringify(blocked.body), /Silence/);
    assert.equal((await cast("subtle")).status, 200);
    const finished = await table(host.token);
    assert.equal(finished.combat?.pendingReaction, undefined);
    assert.equal(finished.combat?.turn?.action, "cantrip");
    assert.equal(finished.characters.find(hero => hero.id === source.id)?.supplies?.sorceryPointsSpent, 1);
    assert.equal(finished.combat?.combatants[1].reactionSpent, undefined);
    assert.equal(dice.length, 0);
  });

  for (const option of ["quickened", "distant"] as const) it(`resumes a paid ${option} Shatter after a target's save prompt`, async t => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["shatter"], 900);
    const ally = await join("Bri", "fighter", [], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option, revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0];
    const layout = encounterLayout("close-quarters");
    const combat = startCombat({ characters: [trained.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: { ...layout, paths: layout.paths.map(path => ({ ...path, feet: option === "distant" ? 45 : 30 })) },
      rng: () => initiative.shift()! });
    combat.combatants[1].zoneId = "enemy";
    combat.combatants[1].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0, 0, 0, 0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Shatter damage must be rolled once."); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "area-spell", turnId: combatTurn(combat).id, spell: "shatter", zoneId: "enemy", metamagic: option,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const waiting = copy.state.combat?.pendingReaction;
    assert.equal(waiting?.kind, "save");
    assert.equal(waiting.playerBurst?.kind, "burst");
    const spent = option === "distant" ? 1 : 2;
    assert.equal(copy.state.characters.find(hero => hero.name === "Ada")?.supplies?.sorceryPointsSpent, spent);
    assert.equal(copy.state.combat?.combatants[1].hp, ally.hero.hp);
    dice.push(0);
    assert.equal((await react(copy.token, waiting.id, { response: "pass" })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.combat?.pendingReaction, undefined);
    assert.equal(after.combat?.combatants[1].hp, ally.hero.hp - 3);
    assert.equal(after.characters.find(hero => hero.name === "Ada")?.supplies?.sorceryPointsSpent, spent);
    assert.equal(dice.length, 0);
  });

  it("restores Careful Spell between saves and still deals half damage to a protected ally", async t => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["shatter"], 900);
    const protectedAlly = await join("Bri", "fighter", [], 900);
    const otherAlly = await join("Kit", "fighter", [], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "careful", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [trained.body as Character, protectedAlly.hero, otherAlly.hero],
      monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const [, protectedActor, other] = combat.combatants;
    protectedActor.zoneId = other.zoneId = "enemy";
    protectedActor.inspiration = other.inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Careful Spell never rolls a save for the protected ally."); return dice.shift()!; });
    const action = { kind: "area-spell", spell: "shatter", zoneId: "enemy", turnId: combatTurn(combat).id, metamagic: "careful" };
    const cast = (carefulIds: string[]) => api("POST", "/api/table/combat/actions", { token: caster.token, body: { ...action, carefulIds } });
    assert.equal((await cast([protectedActor.id, protectedActor.id])).status, 409);
    assert.equal((await cast([caster.hero.id])).status, 409);
    dice.push(0.25, 0.25, 0.25, 0);
    assert.equal((await cast([protectedActor.id])).status, 200);
    const playerView = (await table(otherAlly.token)).combat!.pendingReaction;
    assert.ok(playerView?.kind === "save" && playerView.playerBurst?.kind === "burst");
    assert.equal(playerView.targetId, other.id);
    assert.equal(playerView.playerBurst.carefulIds, undefined);
    const copy = await restore();
    const waiting = copy.state.combat?.pendingReaction;
    assert.ok(waiting?.kind === "save" && waiting.playerBurst?.kind === "burst");
    assert.deepEqual(waiting.playerBurst.carefulIds, [copy.state.combat!.combatants[1].id]);
    assert.equal(copy.state.combat?.combatants[1].hp, protectedActor.hp);
    dice.push(0);
    assert.equal((await react(copy.token, waiting.id, { response: "pass" })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.combat?.combatants[1].hp, protectedActor.hp - 4);
    assert.equal(after.combat?.combatants[2].hp, other.hp - 9);
    assert.equal(after.combat?.combatants[1].inspiration?.sides, 6);
    assert.equal(after.characters.find(hero => hero.name === "Ada")?.supplies?.sorceryPointsSpent, 1);
    assert.equal(dice.length, 0);
  });

  for (const [spell, condition] of [["acid_splash", undefined], ["hold_person", "paralyzed"], ["blindness_deafness", "blinded"]] as const) {
    it(`restores Careful ${spell} with no save roll or effect for the protected creature`, async t => {
      const { host, join, restore, react } = await reactionTable();
      const caster = await join("Ada", "sorcerer", [condition ? spell : "magic_missile"], 6500, ["acid_splash"]);
      const first = await join("Bri", "fighter", []);
      const second = await join("Kit", "fighter", []);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option: "careful", revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200);
      const initiative = [0.99, 0.7, 0.5, 0];
      const combat = startCombat({ characters: [trained.body as Character, first.hero, second.hero],
        monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
      combat.combatants[1].inspiration = combat.combatants[2].inspiration = { sides: 6, expiresRound: 101 };
      const { saveCombat, getCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const dice = condition ? [0] : [0, 0, 0];
      t.mock.method(Math, "random", () => { assert.ok(dice.length, "Careful Spell must skip the protected save."); return dice.shift()!; });
      const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        kind: "multi-spell", turnId: combatTurn(combat).id, spell, slotLevel: condition ? 3 : undefined,
        targetIds: [first.hero.id, second.hero.id], metamagic: "careful", carefulIds: [first.hero.id],
      } });
      assert.equal(cast.status, 200, JSON.stringify(cast.body));
      const copy = await restore();
      const saved = copy.state.combat!;
      const pending = saved.pendingReaction;
      assert.ok(pending?.kind === "save");
      assert.equal(pending.targetId, saved.combatants[2].id);
      assert.deepEqual(saved.turn?.metamagic?.carefulIds, [saved.combatants[1].id]);
      assert.equal((await react(copy.token, pending.id, { response: "pass" })).status, 200);
      const finished = getCombat(copy.state.campaign.id)!;
      assert.equal(finished.combatants[1].hp, first.hero.hp);
      assert.equal(finished.combatants[2].hp, second.hero.hp - (condition ? 0 : 2));
      if (condition) {
        assert.ok(!finished.combatants[1].spellConditions?.some(effect => effect.condition === condition));
        assert.ok(finished.combatants[2].spellConditions?.some(effect => effect.condition === condition));
      }
      assert.equal((await table(copy.token)).characters.find(hero => hero.name === caster.hero.name)?.supplies?.sorceryPointsSpent, 1);
      assert.equal(dice.length, 0);
    });
  }

  for (const [spell, condition] of [["poison_spray", undefined], ["hold_person", "paralyzed"], ["blindness_deafness", "deafened"]] as const) {
    it(`twins ${spell} and restores the cast between its two saving throws`, async t => {
      const { host, join, restore, react } = await reactionTable();
      const caster = await join("Ada", "sorcerer", [condition ? spell : "magic_missile"], 6500, ["poison_spray"]);
      const first = await join("Bri", "fighter", []);
      const second = await join("Kit", "fighter", []);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option: "twinned", revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200);
      const initiative = [0.99, 0.7, 0.5, 0];
      const combat = startCombat({ characters: [trained.body as Character, first.hero, second.hero],
        monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
      combat.combatants[2].inspiration = { sides: 6, expiresRound: 101 };
      const { saveCombat, getCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const dice: number[] = [];
      t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
      const cast = (targetIds: string[], slotLevel?: number) => api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        kind: "multi-spell", turnId: combatTurn(combat).id, spell, slotLevel, targetIds, metamagic: "twinned",
        condition: spell === "blindness_deafness" ? "deafened" : undefined,
      } });
      assert.equal((await cast([first.hero.id, first.hero.id])).status, 409);
      assert.equal((await cast([first.hero.id])).status, 409);
      if (condition) assert.equal((await cast([first.hero.id, second.hero.id], 3)).status, 409);
      dice.push(...(condition ? [0, 0] : [0, 0, 0, 0]));
      const result = await cast([first.hero.id, second.hero.id]);
      assert.equal(result.status, 200, JSON.stringify(result.body));
      const copy = await restore();
      const pending = copy.state.combat?.pendingReaction;
      assert.ok(pending?.kind === "save" && (condition ? pending.initialSpell?.spell === spell : pending.playerBurst?.spell === spell));
      assert.equal(pending.targetId, copy.state.combat?.combatants[2].id);
      assert.equal((await react(copy.token, pending.id, { response: "pass" })).status, 200);
      const complete = getCombat(copy.state.campaign.id)!;
      assert.equal(complete.combatants[1].hp, first.hero.hp - (condition ? 0 : 2));
      assert.equal(complete.combatants[2].hp, second.hero.hp - (condition ? 0 : 2));
      if (condition) assert.ok(complete.combatants.slice(1, 3).every(actor =>
        actor.spellConditions?.some(effect => effect.condition === condition)));
      if (spell === "hold_person") {
        const focus = complete.combatants[0].concentration!;
        assert.equal(focus.spell, spell);
        assert.ok(complete.combatants.slice(1, 3).every(actor => actor.spellConditions?.[0].concentrationId === focus.id));
      }
      const hero = (await table(copy.token)).characters.find(candidate => candidate.name === caster.hero.name)!;
      assert.equal(hero.supplies?.sorceryPointsSpent, condition ? 2 : 1);
      assert.equal(hero.slotsUsed[1] ?? 0, condition ? 1 : 0);
      assert.equal(dice.length, 0);
    });
  }

  for (const [spell, condition] of [
    ["mage_armor", undefined], ["darkvision", undefined], ["spider_climb", "spider climbing"],
    ["invisibility", "invisible"], ["enlarge_reduce", "enlarged"],
  ] as const) {
    it(`twins ${spell}, spends the declared slot once, and restores both recipients`, async () => {
      const { host, join, restore } = await reactionTable();
      const caster = await join("Ada", "sorcerer", [spell], 900);
      const first = await join("Bri", "wizard", ["magic_missile"]);
      const second = await join("Kit", "wizard", ["magic_missile"]);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option: "twinned", revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200);
      const initiative = [0.99, 0.7, 0.5, 0];
      const combat = startCombat({ characters: [trained.body as Character, first.hero, second.hero],
        monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
      const { saveCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        kind: "multi-spell", turnId: combatTurn(combat).id, spell, slotLevel: 2, metamagic: "twinned",
        targetIds: [first.hero.id, second.hero.id], sizeChange: spell === "enlarge_reduce" ? "enlarged" : undefined,
      } });
      assert.equal(cast.status, 200, JSON.stringify(cast.body));
      const copy = (await restore()).state;
      const hero = copy.characters.find(candidate => candidate.name === caster.hero.name)!;
      assert.equal(hero.slotsUsed[1], 1);
      assert.equal(hero.supplies?.sorceryPointsSpent, 2);
      const saved = copy.combat!;
      const recipients = saved.combatants.slice(1, 3);
      if (condition) {
        const focus = saved.combatants[0].concentration!;
        assert.equal(focus.spell, spell);
        assert.ok(recipients.every(actor => actor.spellConditions?.some(effect =>
          effect.condition === condition && effect.concentrationId === focus.id)));
      } else {
        assert.ok(recipients.every(actor => actor.timedEffects?.some(effect => effect.spell === spell && effect.expiresRound === combat.round + 4800)));
      }
    });
  }

  for (const spell of ["fire_bolt", "chill_touch", "ray_of_frost", "shocking_grasp"] as const) {
    it(`twins ${spell} across two attack rolls and restores the remaining attack`, async t => {
      const { host, join, restore, react } = await reactionTable();
      const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, [spell]);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option: "twinned", revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200);
      const initiative = [0.99, 0.4, 0];
      const combat = startCombat({ characters: [trained.body as Character],
        monsters: [{ kind: "ogre", count: 1 }, { kind: "skeleton", count: 1 }],
        layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
      combat.combatants[0].inspiration = { sides: 6, expiresRound: 101 };
      const enemies = combat.combatants.slice(1);
      if (spell === "shocking_grasp") enemies.forEach(actor => { actor.zoneId = "middle"; });
      const { saveCombat, getCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const dice = [0.9];
      t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
      const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        kind: "multi-spell", turnId: combatTurn(combat).id, spell, metamagic: "twinned", targetIds: enemies.map(actor => actor.id),
      } });
      assert.equal(cast.status, 200, JSON.stringify(cast.body));
      const first = getCombat(host.state.campaign.id)!.pendingReaction;
      assert.ok(first?.kind === "ray-inspiration" && first.cast.targetIds.length === 2);
      dice.push(0, 0.75);
      assert.equal((await react(caster.token, first.id, { response: "pass" })).status, 200);
      const copy = await restore();
      const waiting = copy.state.combat?.pendingReaction;
      assert.ok(waiting?.kind === "ray-inspiration");
      assert.deepEqual(waiting.cast.targetIds, [copy.state.combat!.combatants[2].id]);
      assert.equal(copy.state.combat!.combatants[1].hp, enemies[0].hp - 1);
      assert.equal(copy.state.combat!.combatants[2].hp, enemies[1].hp);
      dice.push(0);
      assert.equal((await react(copy.token, waiting.id, { response: "pass" })).status, 200);
      const finished = getCombat(copy.state.campaign.id)!;
      for (const [index, actor] of finished.combatants.slice(1).entries()) {
        assert.equal(actor.hp, enemies[index].hp - 1);
        if (spell === "chill_touch" || spell === "ray_of_frost") {
          assert.ok(actor.timedEffects?.some(effect => effect.spell === spell && effect.sourceId === finished.combatants[0].id));
        }
        if (spell === "shocking_grasp") assert.equal(actor.reactionSpent, true);
      }
      if (spell === "chill_touch") assert.ok(finished.combatants.find(actor => actor.monsterKind === "skeleton")?.timedEffects?.some(effect =>
        effect.spell === spell && effect.endsAtTurnEnd));
      const after = (await table(copy.token)).characters[0];
      assert.equal(after.supplies?.sorceryPointsSpent, 1);
      assert.deepEqual(after.slotsUsed, caster.hero.slotsUsed);
      assert.equal(dice.length, 0);
    });
  }

  it("restores Twinned Fire Bolt through Counterspell and Shield without rerolling the first attack", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["fire_bolt"]);
    const defender = await join("Bri", "wizard", ["shield", "counterspell"], 6500);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "twinned", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.4, 0];
    const combat = startCombat({ characters: [trained.body as Character, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", turnId: combatTurn(combat).id, spell: "fire_bolt", metamagic: "twinned",
      targetIds: [defender.hero.id, combat.combatants[2].id],
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const waiting = await restore();
    const pending = waiting.state.combat?.pendingReaction;
    assert.ok(pending?.kind === "counterspell" && pending.heroCast?.metamagic === "twinned");
    assert.equal(waiting.state.characters[0].supplies?.sorceryPointsSpent, undefined);
    const ac = combatArmorClass(combat, combat.combatants[1], combat.combatants[0]);
    const bonus = caster.hero.proficiencyBonus + Math.floor((caster.hero.abilities.cha - 10) / 2);
    dice.push((ac - bonus - 0.5) / 20);
    assert.equal((await react(waiting.token, pending.id, { response: "pass" })).status, 200);
    const shielded = getCombat(waiting.state.campaign.id)!.pendingShield;
    assert.ok(shielded?.heroRays?.spell === "fire_bolt");
    assert.equal(shielded.attack.total, ac);
    const backup = await api("GET", "/api/table/export", { token: waiting.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = imported.body as SessionResponse;
    const owner = await reclaim(copy, defender.hero.name);
    const shield = copy.state.combat!.pendingShield!;
    dice.push(0.9, 0);
    assert.equal((await react(owner, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.combatants[1].hp, defender.hero.hp);
    assert.equal(finished.combatants[2].hp, combat.combatants[2].hp - 1);
    const sheet = (await table(owner)).characters;
    assert.equal(sheet.find(hero => hero.name === caster.hero.name)?.supplies?.sorceryPointsSpent, 1);
    assert.equal(sheet.find(hero => hero.name === defender.hero.name)?.slotsUsed[0], 1);
    assert.equal(dice.length, 0);
  });

  it("checks Distant ranges for Knock, Silent Image, Charm Person, and Suggestion", async t => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["knock", "silent_image", "charm_person", "suggestion"], 2700);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "distant", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
    const guard = { name: "The guard", saveModifier: 0 };
    const casts = [
      { spell: "knock", target: "The vault door", distance: 120, influence: undefined },
      { spell: "silent_image", target: "The arch", distance: 120, influence: { spell: "silent_image", image: "A curtain", cubeFeet: 10 } },
      { spell: "charm_person", target: guard.name, distance: 60, influence: { spell: "charm_person", targets: [guard] } },
      { spell: "suggestion", target: guard.name, distance: 60,
        influence: { spell: "suggestion", course: "Go finish your rounds.", targets: [guard] } },
    ] as const;
    t.mock.method(Math, "random", () => 0);
    for (const { spell, target, distance, influence } of casts) {
      const cast = (distantFeet: number) => tools.cast_spell.resolve({ spell, metamagic: "distant", explorationSpell: {
        target, sceneConfirmed: true, distantFeet, influence: influence && ("targets" in influence ? { ...influence, targets: [...influence.targets] } : influence),
      } });
      assert.equal(cast(distance + 1).ok, false);
      const result = cast(distance);
      assert.ok(result.ok, "error" in result ? result.error : undefined);
      assert.match(result.summary, new RegExp(`range to ${distance} feet`));
    }
    const copy = (await restore()).state;
    assert.deepEqual(copy.characters[0].slotsUsed, [2, 2]);
    assert.equal(copy.characters[0].supplies?.sorceryPointsSpent, 4);
    assert.ok(copy.play.progress.explorationSpells?.some(effect => effect.spell === "suggestion" && effect.concentration));
  });

  it("uses Distant Mending and Prestidigitation without spell slots", async () => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["mending", "prestidigitation"]);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "distant", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
    const mend = { effect: "repair" as const, detail: "The torn cloak", breakInches: 8, distantFeet: 30 };
    const clean = { effect: "clean" as const, detail: "The ledger", distantFeet: 20 };
    assert.equal(tools.cast_spell.resolve({ spell: "mending", explorationCantrip: mend }).ok, false);
    assert.equal(tools.cast_spell.resolve({ spell: "mending", metamagic: "distant", explorationCantrip: { ...mend, distantFeet: 31 } }).ok, false);
    assert.equal(tools.cast_spell.resolve({ spell: "prestidigitation", metamagic: "distant", explorationCantrip: { ...clean, distantFeet: 21 } }).ok, false);
    const repaired = tools.cast_spell.resolve({ spell: "mending", metamagic: "distant", explorationCantrip: mend });
    const cleaned = tools.cast_spell.resolve({ spell: "prestidigitation", metamagic: "distant", explorationCantrip: clean });
    assert.ok(repaired.ok && "castingTime" in repaired && repaired.castingTime === "1 minute");
    assert.ok(cleaned.ok && "range" in cleaned && cleaned.range === "20 feet");
    const copied = (await restore()).state.characters[0];
    assert.equal(copied.supplies?.sorceryPointsSpent, 2);
    assert.deepEqual(copied.slotsUsed, caster.hero.slotsUsed);
  });

  for (const spell of ["fire_bolt", "poison_spray", "burning_hands"] as const) {
    it(`restores Empowered Spell's ${spell} damage choice without repeating rolls or costs`, async t => {
      const { host, join, restore, reclaim, react } = await reactionTable();
      const area = spell === "burning_hands";
      const caster = await join("Ada", "sorcerer", ["burning_hands"], area ? 2700 : 900, ["fire_bolt", "poison_spray"]);
      let hero = caster.hero;
      for (const option of area ? ["empowered", "heightened"] : ["empowered"]) {
        const trained = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: caster.token, body: {
          kind: "metamagic", option, revision: characterSupplies(hero).revision,
        } });
        assert.equal(trained.status, 200);
        hero = trained.body as Character;
      }
      const initiative = [0.99, 0];
      const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
        layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
      const [source, enemy] = combat.combatants;
      if (spell !== "fire_bolt") enemy.zoneId = source.zoneId;
      const { saveCombat, getCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const dice = area ? [0.99, 0.5, 0] : spell === "fire_bolt" ? [0.99, 0.99, 0.5] : [0.99];
      t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
      const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        turnId: combatTurn(combat).id, spell,
        ...(area ? { kind: "area-spell", zoneId: source.zoneId, metamagic: "heightened", heightenedTargetId: enemy.id }
          : { kind: "spell", targetId: enemy.id }),
      } });
      assert.equal(cast.status, 200, JSON.stringify(cast.body));
      if (spell === "fire_bolt") {
        const attack = getCombat(host.state.campaign.id)!.turn?.pendingAttack;
        assert.ok(attack?.damage?.critical);
        const damage = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
          kind: "roll-attack-damage", turnId: combatTurn(combat).id, id: attack.id,
        } });
        assert.equal(damage.status, 200, JSON.stringify(damage.body));
      }
      assert.equal(dice.length, 0);
      const copy = await restore();
      const prompt = copy.state.combat?.pendingReaction;
      assert.ok(prompt?.kind === "empowered-spell");
      assert.deepEqual(prompt.dice, area ? [6, 4, 1] : spell === "fire_bolt" ? [10, 6] : [12]);
      if (area) assert.equal(prompt.heightenedTargetId, copy.state.combat?.combatants[1].id);
      assert.deepEqual(copy.state.characters[0].slotsUsed, hero.slotsUsed);
      assert.equal(copy.state.characters[0].supplies?.sorceryPointsSpent, undefined);
      const owner = await reclaim(copy, hero.name);
      const invalid = await react(owner, prompt.id, { response: "empower-spell", dice: [99] });
      assert.equal(invalid.status, 409);
      if (spell === "poison_spray") dice.push(0);
      else {
        dice.push(0); // The replacement must stand even though it reduces damage.
        if (area) dice.push(0.99, 0);
      }
      const response = spell === "poison_spray" ? { response: "pass" } : { response: "empower-spell", dice: [0] };
      const finished = await react(owner, prompt.id, response);
      assert.equal(finished.status, 200, JSON.stringify(finished.body));
      assert.equal((await react(owner, prompt.id, response)).status, 409);
      const final = getCombat(copy.state.campaign.id)!;
      assert.equal(final.combatants[1].hp, enemy.hp - (area ? 6 : spell === "fire_bolt" ? 7 : 12));
      const sheet = (await table(owner)).characters[0];
      assert.equal(sheet.supplies?.sorceryPointsSpent ?? 0, area ? 4 : spell === "fire_bolt" ? 1 : 0);
      assert.equal(sheet.slotsUsed[0] ?? 0, area ? 1 : 0);
      assert.equal(dice.length, 0);
    });
  }

  for (const spell of ["light", "minor_illusion", "dancing_lights"] as const) {
    for (const metamagic of ["distant", "extended", "subtle"] as const) {
      it(`applies ${metamagic} ${spell} in combat and restores the resulting cantrip`, async () => {
        const { host, join, restore, reclaim } = await reactionTable();
        const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, [spell]);
        const ally = metamagic === "subtle" ? await join("Bri", "cleric", ["silence"], 900) : await join("Bri", "fighter", []);
        const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
          kind: "metamagic", option: metamagic, revision: characterSupplies(caster.hero).revision,
        } });
        assert.equal(trained.status, 200);
        const hero = trained.body as Character;
        const initiative = [0.99, 0.7, 0];
        const layout = encounterLayout("unlit-cavern");
        const far = spell === "light" ? 30 : spell === "minor_illusion" ? 60 : 140;
        const firstLeg = metamagic === "distant" ? far : spell === "light" ? 5 : 20;
        const fight = startCombat({
          characters: metamagic === "subtle" ? [ally.hero, hero] : [hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
          layout: { ...layout, paths: layout.paths.map(link => ({
            ...link, feet: link.from === "party" && link.to === "middle" ? firstLeg : 20,
          })) }, rng: () => initiative.shift() ?? 0,
        });
        fight.combatants.find(actor => actor.id === ally.hero.id)!.zoneId = "middle";
        const { saveCombat } = await import("../src/db");
        saveCombat(host.state.campaign.id, fight);
        const act = async (token: string, body: object) => api("POST", "/api/table/combat/actions", {
          token, body: { turnId: combatTurn((await table(token)).combat!).id, ...body },
        });
        if (metamagic === "subtle") {
          assert.equal((await act(ally.token, { kind: "area-spell", spell: "silence", zoneId: "party" })).status, 200);
          assert.equal((await act(ally.token, { kind: "end-turn" })).status, 200);
        }
        const cast = spell === "light" ? { kind: "spell", targetId: ally.hero.id }
          : { kind: "area-spell", zoneId: "middle", ...(spell === "minor_illusion" &&
            { minorIllusion: { kind: "image", description: "A stone marker" } }) };
        if (metamagic === "distant" || (metamagic === "subtle" && spell !== "minor_illusion")) {
          assert.equal((await act(caster.token, { ...cast, spell })).status, 409);
        }
        const result = await act(caster.token, { ...cast, spell, metamagic });
        assert.equal(result.status, 200, JSON.stringify(result.body));
        const copy = await restore();
        const saved = copy.state.combat!;
        const source = saved.combatants.find(actor => actor.name === hero.name)!;
        const sheet = copy.state.characters.find(actor => actor.id === source.id)!;
        assert.equal(sheet.supplies?.sorceryPointsSpent, 1);
        assert.deepEqual(sheet.slotsUsed, hero.slotsUsed);
        const effect = spell === "light" ? source.lightSpell : spell === "minor_illusion" ? source.minorIllusion : source.concentration;
        assert.equal(effect?.expiresRound, saved.round + (spell === "light" ? 600 : 10) * (metamagic === "extended" ? 2 : 1));
        if (spell === "light") assert.equal(source.lightSpell?.targetId, saved.combatants.find(actor => actor.name === "Bri")?.id);
        if (spell === "minor_illusion") assert.equal(source.minorIllusion?.zoneId, "middle");
        if (spell === "dancing_lights") {
          assert.deepEqual(source.concentration?.dancingLights, ["middle"]);
          if (metamagic === "distant") {
            assert.equal(source.concentration?.distantDancingLights, true);
            const owner = await reclaim(copy, hero.name);
            assert.equal((await act(owner, { kind: "move-dancing-lights", zoneIds: ["party"] })).status, 409);
            assert.equal((await act(owner, { kind: "move-dancing-lights", zoneIds: ["enemy"] })).status, 200);
            assert.equal(encounterIllumination((await table(owner)).combat!, "enemy"), "dim");
          }
        }
      });
    }
  }

  it("restores Empowered Acid Splash's shared dice through a second target's saving throw", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["acid_splash"]);
    const ally = await join("Ren", "cleric", ["guiding_bolt"]);
    let hero = caster.hero;
    for (const option of ["empowered", "quickened"]) {
      const trained = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option, revision: characterSupplies(hero).revision,
      } });
      assert.equal(trained.status, 200);
      hero = trained.body as Character;
    }
    const dice = [0.99, 0.5, 0];
    const combat = startCombat({ characters: [hero, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => dice.shift()! });
    const [, defender, enemy] = combat.combatants;
    defender.zoneId = enemy.zoneId;
    defender.concentration = { id: "ward", spell: "resistance", targetId: defender.id, saveModifier: 2, expiresRound: 10 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    dice.push(0.5);
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Unexpected damage or save roll"); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "acid_splash", targetIds: [enemy.id, defender.id],
      metamagic: "quickened", turnId: combatTurn(combat).id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const prompt = copy.state.combat?.pendingReaction;
    assert.ok(prompt?.kind === "empowered-spell");
    assert.deepEqual(prompt.dice, [4]);
    const ids = copy.state.combat!.combatants;
    assert.deepEqual(prompt.group, { affected: [ids[2].id, ids[1].id], selected: [ids[2].id, ids[1].id] });
    assert.equal(copy.state.characters[0].supplies?.sorceryPointsSpent, undefined);
    const owner = await reclaim(copy, "Ada");
    dice.push(0, 0); // Replace the damage die with 1 and roll the ogre's failed save.
    const empowered = await react(owner, prompt.id, { response: "empower-spell", dice: [0] });
    assert.equal(empowered.status, 200, JSON.stringify(empowered.body));
    const secondBackup = await api("GET", "/api/table/export", { token: copy.token });
    const imported = await api("POST", "/api/campaigns/import", { body: secondBackup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const second = imported.body as SessionResponse;
    const save = second.state.combat?.pendingReaction;
    assert.ok(save?.kind === "save" && save.playerBurst?.kind === "group");
    assert.deepEqual(save.playerBurst.dice, [1]);
    assert.equal(second.state.characters.find(actor => actor.name === "Ada")?.supplies?.sorceryPointsSpent, 3);
    const recipient = await reclaim(second, "Ren");
    dice.push(0, 0);
    assert.equal((await react(recipient, save.id, { response: "roll-save", useResistance: true })).status, 200);
    const final = getCombat(second.state.campaign.id)!;
    assert.equal(final.combatants.find(actor => actor.kind === "monster")?.hp, enemy.hp - 1);
    assert.equal(final.combatants.find(actor => actor.name === "Ren")?.hp, defender.hp - 1);
    const after = (await table(second.token)).characters.find(actor => actor.name === "Ada")!;
    assert.equal(after.supplies?.sorceryPointsSpent, 3);
    assert.deepEqual(after.slotsUsed, hero.slotsUsed);
    assert.equal(dice.length, 0);
  });

  it("extends Jump and Levitate durations and doubles Levitate's confirmed range", async () => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["jump", "levitate"], 2700);
    let hero = caster.hero;
    for (const option of ["distant", "extended"]) {
      const result = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option, revision: characterSupplies(hero).revision,
      } });
      assert.equal(result.status, 200);
      hero = result.body as Character;
    }
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const { cast_spell } = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
    const jump = { target: hero.name, sceneConfirmed: true as const, wardTargetId: hero.id };
    const lift = { target: "Crate", sceneConfirmed: true as const,
      sceneMagic: { spell: "levitate" as const, pounds: 100, riseFeet: 20, subject: { kind: "object" as const } } };
    assert.equal(cast_spell.resolve({ spell: "levitate", metamagic: "distant", explorationSpell: { ...lift, distantFeet: 121 } }).ok, false);
    assert.equal(cast_spell.resolve({ spell: "levitate", metamagic: "distant", explorationSpell: { ...lift, distantFeet: 120 } }).ok, true);
    assert.equal(cast_spell.resolve({ spell: "jump", metamagic: "extended", explorationSpell: jump }).ok, true);
    assert.equal(cast_spell.resolve({ spell: "levitate", metamagic: "extended", explorationSpell: lift }).ok, true);
    const copy = (await restore()).state;
    const effects = copy.play.progress.explorationSpells!;
    for (const [spell, minutes] of [["jump", 2], ["levitate", 20]] as const) {
      const effect = effects.find(effect => effect.spell === spell && effect.extended);
      assert.ok(effect?.expiresMinute !== null && effect?.expiresMinute !== undefined);
      assert.equal(effect.expiresMinute - copy.play.progress.elapsedMinutes, minutes);
    }
    assert.deepEqual(copy.characters[0].slotsUsed, [1, 2]);
    assert.equal(copy.characters[0].supplies?.sorceryPointsSpent, 3);
  });

  for (const option of ["distant", "extended"] as const) {
    it(`applies ${option} Spider Climb in combat and restores concentration`, async () => {
      const { host, join, restore } = await reactionTable();
      const caster = await join("Ada", "sorcerer", ["spider_climb"], 900);
      const ally = await join("Bri", "fighter", []);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option, revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200);
      const initiative = [0.99, 0.4, 0];
      const combat = startCombat({ characters: [trained.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
        layout: { partyStart: "entry", enemyStart: "hall", zones: [{ id: "entry", name: "Entry" }, { id: "hall", name: "Hall" }],
          paths: [{ from: "entry", to: "hall", feet: 30 }] }, rng: () => initiative.shift()! });
      if (option === "distant") combat.combatants[1].zoneId = "hall";
      const { saveCombat } = await import("../src/db");
      saveCombat(host.state.campaign.id, combat);
      const result = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
        kind: "spell", turnId: combatTurn(combat).id, spell: "spider_climb", metamagic: option, targetId: ally.hero.id,
      } });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      const copy = (await restore()).state;
      const [source, target] = copy.combat!.combatants;
      assert.equal(source.concentration?.targetId, target.id);
      assert.equal(source.concentration?.expiresRound, combat.round + (option === "extended" ? 1200 : 600));
      assert.equal(copy.characters[0].supplies?.sorceryPointsSpent, 1);
    });
  }

  it("casts Subtle Charm Person and Suggestion while retaining Suggestion's material component", async t => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["charm_person", "suggestion"], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "subtle", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const { cast_spell } = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
    t.mock.method(Math, "random", () => 0);
    const targets = [{ name: "The guard", saveModifier: 0 }];
    const scene = { target: targets[0].name, sceneConfirmed: true as const };
    const charm = cast_spell.resolve({ spell: "charm_person", metamagic: "subtle", explorationSpell: {
      ...scene, influence: { spell: "charm_person", targets },
    } });
    const suggestion = cast_spell.resolve({ spell: "suggestion", metamagic: "subtle", explorationSpell: {
      ...scene, influence: { spell: "suggestion", targets, course: "Go finish your rounds." },
    } });
    assert.ok(charm.ok && suggestion.ok);
    assert.match(charm.summary, /makes the casting imperceptible/i);
    assert.match(suggestion.summary, /material components still apply/i);
    const copy = (await restore()).state;
    assert.deepEqual(copy.characters[0].slotsUsed, [1, 1]);
    assert.equal(copy.characters[0].supplies?.sorceryPointsSpent, 2);
  });

  it("uses Distant Spell for Jump and Enhance Ability only within 30 feet", async () => {
    const { join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["jump", "enhance_ability"], 900);
    const recipient = await join("Bri", "fighter", []);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "distant", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, caster.hero.id));
    const jump = { target: recipient.hero.name, sceneConfirmed: true as const, wardTargetId: recipient.hero.id };
    assert.equal(tools.cast_spell.resolve({ spell: "jump", metamagic: "distant", explorationSpell: jump }).ok, false);
    assert.equal(tools.cast_spell.resolve({ spell: "jump", metamagic: "distant", explorationSpell: { ...jump, distantFeet: 31 } }).ok, false);
    const leaping = tools.cast_spell.resolve({ spell: "jump", metamagic: "distant", explorationSpell: { ...jump, distantFeet: 30 } });
    assert.ok(leaping.ok, "error" in leaping ? leaping.error : undefined);
    assert.match(leaping.summary, /extends its range to 30 feet/);
    const enhancement = tools.cast_spell.resolve({ spell: "enhance_ability", metamagic: "distant", explorationSpell: {
      target: recipient.hero.name, sceneConfirmed: true, distantFeet: 25,
      recovery: { spell: "enhance_ability", ability: "cha", heroIds: [recipient.hero.id] },
    } });
    assert.ok(enhancement.ok, "error" in enhancement ? enhancement.error : undefined);
    const copy = (await restore()).state;
    const saved = copy.characters.find(hero => hero.name === caster.hero.name)!;
    const ally = copy.characters.find(hero => hero.name === recipient.hero.name)!;
    assert.deepEqual(saved.slotsUsed, [1, 1]);
    assert.equal(saved.supplies?.sorceryPointsSpent, 2);
    const effects = copy.play.progress.explorationSpells!;
    assert.equal(effects.find(effect => effect.spell === "jump")?.wardTargetId, ally.id);
    assert.deepEqual(effects.find(effect => effect.spell === "enhance_ability")?.recovery, {
      spell: "enhance_ability", ability: "cha", heroIds: [ally.id],
    });
  });

  it("uses Extended and Subtle Spell during exploration and preserves the duration and costs", async () => {
    const { host, join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["disguise_self", "detect_magic"], 900);
    let hero = caster.hero;
    for (const option of ["extended", "subtle"]) {
      const trained = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option, revision: characterSupplies(hero).revision,
      } });
      assert.equal(trained.status, 200);
      hero = trained.body as Character;
    }
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const state = await table(caster.token);
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, hero.id));
    const extended = tools.cast_spell.resolve({ spell: "disguise_self", metamagic: "extended",
      explorationSpell: { target: "Dress as the innkeeper", sceneConfirmed: true } });
    assert.ok(extended.ok, "error" in extended ? extended.error : undefined);
    const subtle = tools.cast_spell.resolve({ spell: "detect_magic", metamagic: "subtle", explorationSpell: { target: "The room" } });
    assert.ok(subtle.ok, "error" in subtle ? subtle.error : undefined);
    assert.match(subtle.summary, /imperceptible/);
    const restored = (await restore()).state;
    assert.equal(restored.characters[0].supplies?.sorceryPointsSpent, 2);
    assert.equal(restored.characters[0].slotsUsed[0], 2);
    assert.equal(restored.play.progress.activityMinutes ?? 0, 0);
    const disguise = restored.play.progress.explorationSpells?.find(effect => effect.spell === "disguise_self");
    assert.equal(disguise?.extended, true);
    assert.equal(disguise?.expiresMinute, 120);
    assert.equal(restored.play.progress.explorationSpells?.find(effect => effect.spell === "detect_magic")?.expiresMinute, 10);
    assert.equal((await table(host.token)).characters[0].supplies?.sorceryPointsSpent, 2);
  });

  for (const [spell, metamagic, baseMinutes, slot, material] of [
    ["alter_self", "extended", 60, 2], ["alter_self", "subtle", 60, 2, false],
    ["detect_thoughts", "extended", 1, 2], ["detect_thoughts", "subtle", 1, 2, true],
    ["charm_person", "extended", 60, 1], ["suggestion", "extended", 480, 2],
    ["jump", "subtle", 1, 1, true], ["mage_armor", "subtle", 480, 1, true],
    ["false_life", "subtle", 60, 1, true], ["levitate", "subtle", 10, 2, true],
  ] as const) {
    it(`applies ${metamagic} exploration Metamagic to ${spell}`, async t => {
      const { join, restore } = await reactionTable();
      const caster = await join("Ada", "sorcerer", [spell], 900);
      const ally = spell === "jump" || spell === "mage_armor" ? await join("Bri", "monk", []) : undefined;
      const { buildTools } = await import("../src/tools");
      const { createToolContext } = await import("../src/tool-context");
      const toolsFor = (state: Awaited<ReturnType<typeof table>>, id: string) =>
        buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, id));
      const targets = [{ name: "Guard", saveModifier: 0 }];
      const options = {
        alter_self: { recovery: { spell: "alter_self", form: { mode: "aquatic" } } },
        detect_thoughts: { thoughtFocus: "surface" },
        charm_person: { influence: { spell: "charm_person", targets } },
        suggestion: { influence: { spell: "suggestion", targets, course: "Finish your rounds." } },
        jump: { wardTargetId: ally?.hero.id },
        mage_armor: { wardTargetId: ally?.hero.id },
        false_life: {},
        levitate: { sceneMagic: { spell: "levitate", pounds: 100, riseFeet: 20, subject: { kind: "object" } } },
      };
      const explorationSpell = ExplorationSpellCastSchema.parse({
        target: ally?.hero.name ?? (spell === "levitate" ? "Crate" : spell === "alter_self" || spell === "false_life" ? caster.hero.name : "Guard"),
        sceneConfirmed: true, ...options[spell],
      });
      const input = { spell, metamagic, explorationSpell };
      assert.equal(toolsFor(await table(caster.token), caster.hero.id).cast_spell.resolve(input).ok, false);
      const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
        kind: "metamagic", option: metamagic, revision: characterSupplies(caster.hero).revision,
      } });
      assert.equal(trained.status, 200, JSON.stringify(trained.body));
      t.mock.method(Math, "random", () => 0);
      const cast = toolsFor(await table(caster.token), caster.hero.id).cast_spell.resolve(input);
      assert.ok(cast.ok, "error" in cast ? cast.error : undefined);
      if (metamagic === "subtle") assert.match(cast.summary, material ? /material components still apply/ : /casting imperceptible/);

      const copy = await restore();
      const sheet = copy.state.characters.find(hero => hero.name === caster.hero.name)!;
      const effect = copy.state.play.progress.explorationSpells?.find(entry => entry.spell === spell);
      assert.ok(effect);
      assert.equal(effect.casterId, sheet.id);
      assert.equal(sheet.slotsUsed[slot - 1], 1);
      assert.equal(sheet.slotsUsed.reduce((a, b) => a + b, 0), 1);
      assert.equal(sheet.supplies?.sorceryPointsSpent, 1);
      assert.equal(effect.extended, metamagic === "extended" ? true : undefined);
      assert.equal(effect.expiresMinute, baseMinutes * (metamagic === "extended" ? 2 : 1));
      if (ally) assert.equal(effect.wardTargetId, copy.state.characters.find(hero => hero.name === ally.hero.name)?.id);
      if (spell === "false_life") assert.equal(effect.falseLifeHp, 5);
      if (spell === "levitate") assert.deepEqual(effect.sceneMagicState, { kind: "levitate", altitudeFeet: 20 });
      if (spell === "alter_self") assert.deepEqual(effect.recovery, options.alter_self.recovery);
      if (spell === "charm_person" || spell === "suggestion") assert.deepEqual(effect.affectedNames, ["Guard"]);

      if (metamagic !== "extended") return;
      const advance = async (minutes: number) => {
        const { revision } = (await table(copy.token)).play.progress;
        const result = await api("PATCH", "/api/table/progress", { token: copy.token, body: { kind: "advance-time", revision, minutes } });
        assert.equal(result.status, 200, JSON.stringify(result.body));
      };
      await advance(baseMinutes);
      const stillActive = await table(copy.token);
      assert.ok(stillActive.play.progress.explorationSpells?.some(({ id }) => id === effect.id));
      const tools = toolsFor(stillActive, sheet.id);
      if (spell === "detect_thoughts") {
        const probe = tools.probe_detect_thoughts.resolve({ effectId: effect.id, sceneConfirmed: true, wisdomSaveModifier: 20 });
        assert.ok(probe.ok && "ended" in probe && probe.ended);
      } else if (spell === "suggestion") {
        assert.ok(tools.resolve_influence_spell.resolve({ action: {
          kind: "end-suggestion", effectId: effect.id, sceneConfirmed: true, creature: "Guard",
        } }).ok);
      } else if (spell === "charm_person") {
        assert.ok(tools.resolve_influence_spell.resolve({ action: { kind: "enchantment-event", effectId: effect.id,
          sceneConfirmed: true, event: { type: "break", cause: "party harm", creature: "Guard" } } }).ok);
      } else {
        await advance(baseMinutes);
      }
      assert.ok(!(await table(copy.token)).play.progress.explorationSpells?.some(({ id }) => id === effect.id));
    });
  }

  it("restores an initial save against Quickened Hold Person after the caster already acted", async t => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["hold_person"], 900);
    const ally = await join("Bri", "fighter", []);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, { token: caster.token, body: {
      kind: "metamagic", option: "quickened", revision: characterSupplies(caster.hero).revision,
    } });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [trained.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()! });
    combat.turn = { ...combatTurn(combat), action: "other" };
    combat.combatants[1].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "hold_person", turnId: combatTurn(combat).id, metamagic: "quickened", targetIds: [ally.hero.id],
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const pending = copy.state.combat?.pendingReaction;
    assert.ok(pending?.kind === "save" && pending.initialSpell?.spell === "hold_person");
    assert.equal((await react(copy.token, pending.id, { response: "pass" })).status, 200);
    const finished = getCombat(copy.state.campaign.id)!;
    assert.equal(finished.turn?.bonusSpell, true);
    assert.ok(finished.combatants[1].spellConditions?.some(effect => effect.condition === "paralyzed"));
    assert.equal(dice.length, 0);
  });

  it("restores the target's save against a quickened single-target cantrip", async t => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["poison_spray", "fire_bolt"]);
    const ally = await join("Bri", "fighter", [], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "quickened", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [trained.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()! });
    combat.combatants[1].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.5, 0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    assert.equal((await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "spell", turnId: combatTurn(combat).id, spell: "poison_spray", targetId: ally.hero.id, metamagic: "quickened",
    } })).status, 200);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.ok(saved?.kind === "save" && saved.playerBurst?.kind === "direct");
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const after = await table(copy.token);
    assert.equal(after.combat?.turn?.bonusSpell, true);
    assert.equal(after.combat?.combatants[1].hp, ally.hero.hp - 7);
    assert.equal(after.characters.find(hero => hero.name === "Ada")?.supplies?.sorceryPointsSpent, 2);
    assert.equal(dice.length, 0);
  });

  it("restores Extended Hold Person through its initial save and doubles the concentration duration once", async t => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["hold_person"], 900);
    const ally = await join("Bri", "fighter", [], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "extended", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [trained.body as Character, ally.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()! });
    combat.combatants[1].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", turnId: combatTurn(combat).id, spell: "hold_person", targetIds: [ally.hero.id], metamagic: "extended",
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.ok(saved?.kind === "save" && saved.initialSpell?.spell === "hold_person");
    assert.equal(copy.state.combat?.combatants[0].concentration, undefined);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const after = await table(copy.token);
    const focus = after.combat?.combatants[0].concentration;
    assert.equal(focus?.expiresRound, combat.round + 20);
    assert.equal(after.combat?.combatants[1].spellConditions?.[0].concentrationId, focus.id);
    assert.equal(after.characters.find(hero => hero.name === "Ada")?.supplies?.sorceryPointsSpent, 1);
    assert.equal(dice.length, 0);
  });

  it("restores both the area and concentration expiry of an Extended Fog Cloud", async () => {
    const { host, join, restore } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["fog_cloud"], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "extended", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift()! });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "area-spell", turnId: combatTurn(combat).id, spell: "fog_cloud", zoneId: "enemy", metamagic: "extended",
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const copy = await restore();
    const restored = copy.state.combat!;
    const area = restored.spellAreas?.find(effect => effect.spell === "fog_cloud");
    const focus = restored.combatants[0].concentration;
    assert.equal(area?.expiresRound, combat.round + 1200);
    assert.equal(focus?.expiresRound, area.expiresRound);
    assert.equal(area.concentrationId, focus.id);
  });

  it("rolls a monster's save against Heightened Poison Spray with disadvantage", async t => {
    const { host, join } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["magic_missile"], 900, ["poison_spray", "fire_bolt"]);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "heightened", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [trained.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift()! });
    const ogre = combat.combatants[1];
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0.5, 0.99, 0];
    t.mock.method(Math, "random", () => { assert.ok(dice.length); return dice.shift()!; });
    const result = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "spell", turnId: combatTurn(combat).id, spell: "poison_spray", targetId: ogre.id, metamagic: "heightened",
    } });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(getCombat(host.state.campaign.id)?.combatants[1].hp, ogre.hp - 7);
    assert.equal(dice.length, 0);
  });

  it("restores Heightened Hold Person with disadvantage for only the chosen target's first save", async t => {
    const { host, join, restore, reclaim, react } = await reactionTable();
    const caster = await join("Ada", "sorcerer", ["hold_person"], 6500);
    const first = await join("Bri", "fighter", [], 900);
    const second = await join("Kit", "fighter", [], 900);
    const trained = await api("POST", `/api/table/characters/${caster.hero.id}/supplies`, {
      token: caster.token, body: { kind: "metamagic", option: "heightened", revision: characterSupplies(caster.hero).revision },
    });
    assert.equal(trained.status, 200);
    const initiative = [0.99, 0.7, 0.5, 0];
    const combat = startCombat({ characters: [trained.body as Character, first.hero, second.hero],
      monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("close-quarters"), rng: () => initiative.shift()! });
    combat.combatants[1].inspiration = combat.combatants[2].inspiration = { sides: 6, expiresRound: 101 };
    const { saveCombat, getCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => { assert.ok(dice.length, "Only the selected first save gets two dice."); return dice.shift()!; });
    const input = { kind: "multi-spell", turnId: combatTurn(combat).id, spell: "hold_person", slotLevel: 3,
      targetIds: [first.hero.id, second.hero.id], metamagic: "heightened" };
    const cast = (heightenedTargetId?: string) =>
      api("POST", "/api/table/combat/actions", { token: caster.token, body: { ...input, heightenedTargetId } });
    assert.equal((await cast()).status, 409);
    assert.equal((await cast(combat.combatants[3].id)).status, 409);
    dice.push(0.99, 0);
    const heightened = await cast(first.hero.id);
    assert.equal(heightened.status, 200, JSON.stringify(heightened.body));
    const copy = await restore();
    const current = () => getCombat(copy.state.campaign.id)!;
    const waiting = current().pendingReaction;
    assert.ok(waiting?.kind === "save" && waiting.initialSpell?.spell === "hold_person");
    assert.equal(waiting.inspired?.mode, "disadvantage");
    assert.equal(waiting.inspired?.discarded, 20);
    assert.equal(current().turn?.metamagic?.heightenedTargetId, current().combatants[1].id);
    dice.push(0);
    assert.equal((await react(copy.token, waiting.id, { response: "pass" })).status, 200);
    const next = current().pendingReaction;
    assert.ok(next?.kind === "save" && next.initialSpell?.spell === "hold_person");
    assert.equal(next.targetId, current().combatants[2].id);
    assert.equal(next.inspired?.mode, "normal");
    assert.equal((await react(copy.token, next.id, { response: "pass" })).status, 200);
    assert.ok(current().combatants[1].spellConditions?.some(effect => effect.condition === "paralyzed"));
    const casterOwner = await reclaim(copy, caster.hero.name);
    const firstOwner = await reclaim(copy, first.hero.name);
    await startSession(copy.token);
    const end = (token: string) => api("POST", "/api/table/combat/actions", { token, body: {
      kind: "end-turn", turnId: current().turn!.id,
    } });
    assert.equal((await end(casterOwner)).status, 200);
    assert.equal(current().turnIndex, 1);
    dice.push(0.99);
    assert.equal((await end(firstOwner)).status, 200);
    const repeated = current().pendingReaction;
    assert.ok(repeated?.kind === "save" && repeated.endTurn);
    assert.equal(repeated.inspired?.mode, "normal");
    assert.equal((await react(copy.token, repeated.id, { response: "pass" })).status, 200);
    assert.ok(!current().combatants[1].spellConditions?.some(effect => effect.condition === "paralyzed"));
    const after = await table(copy.token);
    assert.equal(after.characters.find(hero => hero.name === caster.hero.name)?.supplies?.sorceryPointsSpent, 3);
    assert.equal(dice.length, 0);
  });

  it("restores Counterspell against a player cast and spends the interrupted action and both slots once", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray"], 900);
    const counter = await join("Bri", "wizard", ["counterspell"], 6500);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [caster.hero, counter.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[2];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "A Counterspell prompt must not roll the spell's attack or damage");
      return dice.shift()!;
    });
    const turnId = combatTurn(combat).id;
    const input = { kind: "multi-spell", turnId, spell: "scorching_ray", slotLevel: 2, targetIds: [enemy.id, enemy.id, enemy.id] };
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: input });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const waiting = await table(host.token);
    const pending = waiting.combat?.pendingReaction;
    assert.equal(pending?.kind, "counterspell");
    assert.equal(pending.targetId, counter.hero.id);
    assert.equal(waiting.combat?.combatants[2].hp, enemy.hp);
    assert.deepEqual(waiting.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, []);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "counterspell");
    assert.notEqual(saved.id, pending.id);
    assert.deepEqual(saved.heroCast?.targetIds, Array<string>(3).fill(copy.state.combat!.combatants[2].id));
    const stop = { response: "counterspell", slotLevel: 3 };
    assert.equal((await react(caster.token, pending.id, stop)).status, 403);
    assert.equal((await react(counter.token, pending.id, stop)).status, 200);
    assert.equal((await react(counter.token, pending.id, stop)).status, 409);
    assert.equal((await api("POST", "/api/table/combat/actions", { token: caster.token, body: input })).status, 409);
    const stopped = await table(host.token);
    assert.equal(stopped.combat?.turn?.action, "leveled-spell");
    assert.equal(stopped.combat?.combatants[1].reactionSpent, true);
    assert.equal(stopped.combat?.combatants[2].hp, enemy.hp);
    assert.deepEqual(stopped.characters.find(({ id }) => id === caster.hero.id)?.slotsUsed, [0, 1]);
    assert.deepEqual(stopped.characters.find(({ id }) => id === counter.hero.id)?.slotsUsed, [0, 0, 1]);
    await startSession(copy.token);
    dice.push(0.9, 0, 0, 0.9, 0, 0, 0.9, 0, 0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const passed = await table(copy.token);
    assert.equal(passed.combat?.combatants[2].hp, enemy.hp - 6);
    assert.deepEqual(passed.characters.find(({ name }) => name === "Bri")?.slotsUsed, []);
    assert.deepEqual(passed.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1]);
    assert.equal(dice.length, 0);
  });

  it("saves Counterspell against an off-turn Hellish Rebuke and does not replay the triggering damage", async (t) => {
    const { host, join, restore, react } = await reactionTable();
    const wizard = await join("Ada", "wizard", ["magic_missile", "counterspell"], 6500);
    const warlock = await join("Ren", "warlock", ["hellish_rebuke"], 900);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [wizard.hero, warlock.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice = [0, 0, 0];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "The original damage and response damage must only roll at their own steps");
      return dice.shift()!;
    });
    const cast = await api("POST", "/api/table/combat/actions", { token: wizard.token, body: {
      kind: "spell", spell: "magic_missile", slotLevel: 1, turnId: combatTurn(combat).id, targetId: warlock.hero.id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const rebuke = (await table(warlock.token)).combat?.pendingReaction;
    assert.equal(rebuke?.kind, "hellish-rebuke");
    assert.equal((await react(warlock.token, rebuke.id, { response: "cast", slotLevel: 2 })).status, 200);
    const waiting = await table(wizard.token);
    const prompt = waiting.combat?.pendingReaction;
    assert.equal(prompt?.kind, "counterspell");
    assert.equal(prompt.spell, "hellish_rebuke");
    assert.equal(prompt.attackerId, warlock.hero.id);
    assert.equal(waiting.combat?.combatants[1].hp, warlock.hero.hp - 6);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "counterspell");
    assert.equal(saved.magicCast?.prompt.kind, "hellish-rebuke");
    assert.notEqual(saved.magicCast?.prompt.id, rebuke.id);
    const response = { response: "counterspell", slotLevel: 3 };
    assert.equal((await react(wizard.token, prompt.id, response)).status, 200);
    assert.equal((await react(wizard.token, prompt.id, response)).status, 409);
    const stopped = await table(host.token);
    assert.equal(stopped.combat?.combatants[0].hp, wizard.hero.hp);
    assert.equal(stopped.combat?.combatants[1].hp, warlock.hero.hp - 6);
    assert.deepEqual(stopped.characters.find(({ id }) => id === wizard.hero.id)?.slotsUsed, [1, 0, 1]);
    assert.deepEqual(stopped.characters.find(({ id }) => id === warlock.hero.id)?.slotsUsed, [0, 1]);
    assert.ok(stopped.combat?.combatants.slice(0, 2).every(({ reactionSpent }) => reactionSpent));
    await startSession(copy.token);
    dice.push(0, 0, 0, 0);
    assert.equal((await react(copy.token, saved.id, { response: "pass" })).status, 200);
    const passed = await table(copy.token);
    assert.equal(passed.combat?.combatants[0].hp, wizard.hero.hp - 3);
    assert.equal(passed.combat?.combatants[1].hp, warlock.hero.hp - 6);
    assert.equal(dice.length, 0);
  });

  it("restores Counterspell against Shield and resolves the saved ray without rerolling", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["scorching_ray", "counterspell"], 6500);
    const defender = await join("Bri", "wizard", ["shield"]);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [caster.hero, defender.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const bonus = 3 + Math.floor((caster.hero.abilities.int - 10) / 2);
    const dice = [(defender.hero.ac + 1 - bonus - 0.5) / 20];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "Only the saved ray's remaining damage and the later rays may roll");
      return dice.shift()!;
    });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "multi-spell", spell: "scorching_ray", slotLevel: 2, turnId: combatTurn(combat).id,
      targetIds: [defender.hero.id, combat.combatants[2].id, combat.combatants[2].id],
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const shield = (await table(defender.token)).combat?.pendingShield;
    assert.ok(shield?.heroRays);
    assert.equal((await react(defender.token, shield.id, { response: "cast", slotLevel: 1 })).status, 200);
    const waiting = (await table(host.token)).combat?.pendingReaction;
    assert.equal(waiting?.kind, "counterspell");
    assert.equal(waiting.spell, "shield");
    assert.equal(waiting.targetId, caster.hero.id);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "counterspell");
    assert.equal(saved.shieldCast?.kind, "shield");
    assert.deepEqual(saved.shieldCast.attack, shield.attack);
    const [, restoredDefender, restoredEnemy] = copy.state.combat!.combatants;
    assert.deepEqual(saved.shieldCast.heroRays?.targetIds, [restoredDefender.id, restoredEnemy.id, restoredEnemy.id]);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    dice.push(0, 0, 0, 0);
    const response = { response: "counterspell", slotLevel: 3 };
    assert.equal((await react(owner, saved.id, response)).status, 200);
    assert.equal((await react(owner, saved.id, response)).status, 409);
    const stopped = await table(copy.token);
    assert.equal(stopped.combat?.combatants[1].hp, defender.hero.hp - 2);
    assert.equal(stopped.combat?.combatants[1].shielded, undefined);
    assert.equal(stopped.combat?.combatants[1].reactionSpent, true);
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 1, 1]);
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Bri")?.slotsUsed, [1]);
    dice.push(0, 0);
    assert.equal((await react(caster.token, waiting.id, { response: "pass" })).status, 200);
    const passed = await table(host.token);
    assert.equal(passed.combat?.combatants[1].hp, defender.hero.hp);
    assert.equal(passed.combat?.combatants[1].shielded, true);
    assert.equal(dice.length, 0);
  });

  it("restores a Counterspell chain and spends both third-level slots when the original caster saves their spell", async (t) => {
    const { host, join, restore, react, reclaim } = await reactionTable();
    const caster = await join("Ada", "wizard", ["magic_missile", "counterspell"], 6500);
    const counter = await join("Bri", "wizard", ["counterspell"], 23000);
    const initiative = [0.99, 0.6, 0];
    const combat = startCombat({ characters: [caster.hero, counter.hero], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const enemy = combat.combatants[2];
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const dice: number[] = [];
    t.mock.method(Math, "random", () => {
      assert.ok(dice.length, "No ability check or damage may roll before the last response");
      return dice.shift()!;
    });
    const cast = await api("POST", "/api/table/combat/actions", { token: caster.token, body: {
      kind: "spell", spell: "magic_missile", slotLevel: 3, turnId: combatTurn(combat).id, targetId: enemy.id,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const first = (await table(host.token)).combat?.pendingReaction;
    assert.equal(first?.kind, "counterspell");
    assert.equal((await react(counter.token, first.id, { response: "counterspell", slotLevel: 4 })).status, 200);
    const waiting = await table(host.token);
    const second = waiting.combat?.pendingReaction;
    assert.equal(second?.kind, "counterspell");
    assert.equal(second.spell, "counterspell");
    assert.equal(second.targetId, caster.hero.id);
    assert.equal(waiting.combat?.combatants[1].reactionSpent, true);
    assert.deepEqual(waiting.characters.find(({ name }) => name === "Bri")?.slotsUsed, [0, 0, 0, 1]);
    const copy = await restore();
    const saved = copy.state.combat?.pendingReaction;
    assert.equal(saved?.kind, "counterspell");
    assert.notEqual(saved.id, second.id);
    assert.equal(saved.chain?.root.attackerId, copy.state.combat?.combatants[0].id);
    assert.deepEqual(saved.chain?.root.heroCast?.targetIds, Array<string>(5).fill(copy.state.combat!.combatants[2].id));
    assert.equal(saved.chain?.attempts[0].casterId, saved.attackerId);
    const response = { response: "counterspell", slotLevel: 3 };
    assert.equal((await react(counter.token, second.id, response)).status, 403);
    dice.push(0.99, 0, 0, 0, 0, 0);
    assert.equal((await react(caster.token, second.id, response)).status, 200);
    assert.equal((await react(caster.token, second.id, response)).status, 409);
    const rescued = await table(host.token);
    assert.equal(rescued.combat?.combatants[2].hp, enemy.hp - 10);
    assert.deepEqual(rescued.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 0, 2]);
    assert.deepEqual(rescued.characters.find(({ name }) => name === "Bri")?.slotsUsed, [0, 0, 0, 1]);
    await startSession(copy.token);
    const owner = await reclaim(copy, "Ada");
    dice.push(0);
    assert.equal((await react(owner, saved.id, response)).status, 200);
    const stopped = await table(copy.token);
    assert.equal(stopped.combat?.combatants[2].hp, enemy.hp);
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Ada")?.slotsUsed, [0, 0, 2]);
    assert.deepEqual(stopped.characters.find(({ name }) => name === "Bri")?.slotsUsed, [0, 0, 0, 1]);
    assert.equal(dice.length, 0);
  });
});

describe("campaign journal", () => {
  async function preparedExplorer(spells: string[], className: "wizard" | "cleric" | "druid" | "bard" | "paladin" = "wizard") {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An old tower and its workshop", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const joined = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ren" },
    })).body as SessionResponse;
    const observer = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: joined.token, body: { name: "Ren", className, ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { updateCharacter } = await import("../src/db");
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const { character } = awardXp(created.body as Character, 355000);
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: joined.token, body: { spells },
    })).status, 200);
    const state = await table(joined.token);
    const prepared = state.characters.find(({ id }) => id === character.id)!;
    const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, character.id));
    return { host, joined, observer, prepared, tools, cast: tools.cast_spell.resolve };
  }

  it("opens preparation after recovery and charges the new list only once", async () => {
    const { host, joined, prepared, tools } = await preparedExplorer(["shield"]);
    const prepare = (spells: string[]) => api("POST", `/api/table/characters/${prepared.id}/prepared-spells`,
      { token: joined.token, body: { spells } });
    assert.equal((await prepare(["misty_step"])).status, 409);
    const rest = await tools.long_rest.execute!({}, {} as never);
    assert.ok("ok" in rest && rest.ok);
    assert.equal((await prepare(["shield", "misty_step"])).status, 200);
    assert.equal((await prepare(["misty_step", "shield"])).status, 200);
    assert.equal((await prepare(["shield"])).status, 409);
    assert.equal((await table(host.token)).play.progress.activityMinutes, 483);
  });

  for (const [spell, expectedMinutes, expectedCopper] of [["misty_step", 240, 0], ["scorching_ray", 120, 5000]] as const)
  it(`copies host-provided ${spell} once, charging time and gold across restore`, async () => {
    const { host, joined, prepared } = await preparedExplorer(["shield"]);
    const { updateCharacter } = await import("../src/db");
    const supplies = prepared.supplies!;
    updateCharacter({ ...prepared, supplies: { ...supplies, copper: 10000, evocationSchool: true } });
    const use = (token: string, kind: string, revision: number) => api("POST", `/api/table/characters/${prepared.id}/supplies`,
      { token, body: { kind, spell, revision } });
    assert.equal((await use(joined.token, "found-spell", supplies.revision)).status, 403);
    assert.equal((await use(joined.token, "copy-spell", supplies.revision)).status, 409);
    assert.equal((await use(host.token, "found-spell", supplies.revision)).status, 200);
    assert.equal((await use(joined.token, "copy-spell", supplies.revision + 1)).status, 200);
    assert.equal((await use(joined.token, "copy-spell", supplies.revision + 1)).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    assert.equal(restored.play.progress.activityMinutes, expectedMinutes);
    const hero = restored.characters[0];
    assert.equal(hero.supplies?.copper, expectedCopper);
    assert.deepEqual(hero.supplies?.copiedSpells, [spell]);
    assert.deepEqual(hero.supplies?.spellbook, ["shield", spell]);
    assert.deepEqual(hero.preparedSpells, ["shield"]);
    assert.equal(hero.supplies?.foundSpells, undefined);
  });

  it("casts and restores an Antimagic Field linked to its caster", async () => {
    const { host, joined, prepared } = await preparedExplorer(["antimagic_field"]);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const cast = await api("POST", "/api/table/combat/actions", { token: joined.token, body: {
      kind: "area-spell", spell: "antimagic_field", turnId: combat.turn!.id, zoneId: combat.layout!.partyStart,
    } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state.combat!;
    const caster = copy.combatants[0];
    assert.equal(caster.antimagicSuppressed, true);
    assert.equal(copy.spellAreas?.[0].sourceId, caster.id);
    assert.equal(copy.spellAreas?.[0].concentrationId, caster.concentration?.id);
    assert.equal(copy.spellAreas?.[0].originId, caster.zoneId);
  });

  it("stores Contingency with both slots and releases its companion once without spending a turn", async (t) => {
    const { host, joined, prepared, cast } = await preparedExplorer(["contingency", "false_life"]);
    const input = { spell: "contingency" as const, explorationSpell: { target: prepared.name, sceneConfirmed: true as const,
      componentAvailable: true as const, planar: { spell: "contingency" as const, companion: "false_life" as const,
        slotLevel: 3, statuette: "Ivory likeness", trigger: "When I enter battle" } } };
    assert.ok(cast(input).ok);
    const before = await table(host.token);
    const hero = before.characters.find(({ id }) => id === prepared.id)!;
    assert.equal(hero.slotsUsed[5], 1);
    assert.equal(hero.slotsUsed[2], 1);
    const effect = before.play.progress.explorationSpells!.find(({ spell }) => spell === "contingency")!;
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const fight = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, fight);
    const live = await table(joined.token);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const tools = buildTools(createToolContext(live.campaign, live.players, live.characters, live.me, hero.id));
    const action = { kind: "release-contingency" as const, effectId: effect.id, sceneConfirmed: true as const, reason: "trigger" as const };
    t.mock.method(Math, "random", () => 0);
    assert.ok(tools.resolve_planar_spell.resolve({ action }).ok);
    assert.equal(tools.resolve_planar_spell.resolve({ action }).ok, false);
    const after = await table(host.token);
    assert.equal(after.combat!.combatants.find(({ id }) => id === hero.id)?.temporaryHp?.amount, 15);
    assert.equal(after.combat!.turn?.id, fight.turn?.id);
    assert.deepEqual(after.characters.find(({ id }) => id === hero.id)?.slotsUsed, hero.slotsUsed);
  });

  it("restores Astral Projection travelers, then records the return and fatal severance of different travelers", async () => {
    const { host, observer, prepared } = await preparedExplorer(["astral_projection"]);
    const created = await api("POST", "/api/table/characters", {
      token: observer.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const ally = (await table(host.token)).characters.find(({ name }) => name === "Ada")!;
    const state = await table(host.token);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const fresh = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, prepared.id));
    const input = { target: "The watchtower", sceneConfirmed: true as const, componentAvailable: true as const,
      planar: { spell: "astral_projection" as const, companionIds: [ally.id] } };
    assert.ok(fresh.cast_spell.resolve({ spell: "astral_projection", explorationSpell: input }).ok);
    const projected = (await table(host.token)).play.progress.explorationSpells!.find(({ spell }) => spell === "astral_projection")!;
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state;
    const projection = copy.play.progress.explorationSpells!.find(({ spell }) => spell === "astral_projection")!;
    assert.deepEqual(projection.astralHeroIds, ["Ren", "Ada"].map((name) => copy.characters.find((hero) => hero.name === name)!.id));
    const end = (kind: "astral-body-destroyed" | "cord-severed", heroId: string) => fresh.resolve_planar_spell.resolve({
      action: { kind: "end-astral-projection", effectId: projected.id, sceneConfirmed: true, outcome: { kind, heroId } },
    });
    assert.ok(end("astral-body-destroyed", prepared.id).ok);
    assert.ok(end("cord-severed", ally.id).ok);
    const ended = await table(host.token);
    assert.equal(ended.characters.find(({ id }) => id === prepared.id)?.hp, prepared.hp);
    assert.equal(ended.characters.find(({ id }) => id === ally.id)?.life?.status, "dead");
    assert.equal(ended.play.progress.explorationSpells?.some(({ spell }) => spell === "astral_projection"), false);
  });

  it("tracks Magic Jar possession, prevents retrying a resistant host, and returns the caster to their body", async (t) => {
    const { host, prepared, cast, tools } = await preparedExplorer(["magic_jar"]);
    const start = cast({ spell: "magic_jar", explorationSpell: { target: prepared.name, sceneConfirmed: true, componentAvailable: true,
      planar: { spell: "magic_jar", container: "An amber reliquary" } } });
    assert.ok(start.ok, JSON.stringify(start));
    const effect = (await table(host.token)).play.progress.explorationSpells!.find(({ spell }) => spell === "magic_jar")!;
    const act = (action: Parameters<typeof tools.resolve_planar_spell.resolve>[0]["action"]) =>
      tools.resolve_planar_spell.resolve({ casterId: prepared.id, action });
    const event = { effectId: effect.id, sceneConfirmed: true as const };
    const possess = (host: string, charismaSaveModifier: number) => act({ ...event, kind: "possess-humanoid", host, charismaSaveModifier });
    t.mock.method(Math, "random", () => 0);
    assert.ok(possess("Gate warden", 30).ok);
    assert.equal(possess("gate warden", 0).ok, false);
    assert.ok(possess("Oathbreaker", 0).ok);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state.play.progress.explorationSpells!.find(({ spell }) => spell === "magic_jar")!;
    assert.equal(copy.jarState?.host, "Oathbreaker");
    assert.equal(copy.jarState?.resisted?.[0].host, "Gate warden");
    assert.equal(act({ ...event, kind: "leave-possessed-body", hostDied: false, jarInRange: false }).ok, false);
    assert.ok(act({ ...event, kind: "leave-possessed-body", hostDied: false, jarInRange: true }).ok);
    assert.ok(act({ ...event, kind: "end-magic-jar", bodyInRange: true, bodyAlive: true }).ok);
    assert.equal((await table(host.token)).play.progress.explorationSpells?.some(({ spell }) => spell === "magic_jar"), false);
  });

  it("restores a Polymorph and an unresolved Feather Fall with the copied creature IDs", async (t) => {
    const { host, joined, prepared } = await preparedExplorer(["polymorph", "feather_fall"]);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const cast = await api("POST", "/api/table/combat/actions", {
      token: joined.token, body: { kind: "form-spell", turnId: combat.turn!.id, use: { spell: "polymorph",
        targets: [{ targetId: combat.combatants[1].id, form: "rat" }] } },
    });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const tableState = await table(joined.token);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const tools = buildTools(createToolContext(tableState.campaign, tableState.players, tableState.characters, tableState.me, prepared.id));
    const falling = tools.request_feather_fall.resolve({ casterId: prepared.id,
      falling: combat.combatants.map(({ id }) => ({ targetId: id, feet: 20 })),
    });
    assert.ok(falling.ok, JSON.stringify(falling));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state.combat!;
    const [hero, enemy] = copy.combatants;
    assert.equal(enemy.wildShape?.magic?.sourceId, hero.id);
    assert.equal(enemy.wildShape?.magic?.concentrationId, hero.concentration?.id);
    const prompt = copy.pendingReaction;
    assert.equal(prompt?.kind, "feather-fall");
    if (prompt?.kind !== "feather-fall") return;
    assert.equal(prompt.targetId, hero.id);
    assert.deepEqual(prompt.falling.map(({ targetId }) => targetId), [hero.id, enemy.id]);
  });

  it("restores a charged bead and a stopped turn, then detonates the bead using the restored concentration link", async (t) => {
    const { host, joined, prepared } = await preparedExplorer(["delayed_blast_fireball", "time_stop"]);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (turnId: string, body: object) => api("POST", "/api/table/combat/actions", {
      token: joined.token, body: { ...body, turnId },
    });
    const cast = await action(combat.turn!.id, { kind: "area-spell", spell: "delayed_blast_fireball", zoneId: combat.layout!.enemyStart });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const ready = (await table(host.token)).combat!;
    const charged = advanceTurn(ready, () => 0).state;
    const again = advanceTurn(charged, () => 0).state;
    saveCombat(host.state.campaign.id, again);
    t.mock.method(Math, "random", () => 0);
    const stopped = await action(again.turn!.id, { kind: "spell", spell: "time_stop", targetId: prepared.id });
    assert.equal(stopped.status, 200, JSON.stringify(stopped.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state.combat!;
    const [hero, enemy] = copy.combatants;
    assert.equal(copy.timeStop?.casterId, hero.id);
    assert.equal(copy.timeStop?.turns, 2);
    assert.equal(copy.spellAreas?.[0].charge, 1);
    assert.equal(copy.spellAreas?.[0].concentrationId, hero.concentration?.id);
    const detonated = reconcileSpellConditions({ ...copy, combatants: [{ ...hero, concentration: undefined }, enemy] });
    assert.equal(detonated.combatants[1].hp, enemy.hp - 13);
    assert.equal(detonated.spellAreas?.length ?? 0, 0);
  });

  it("restores a positioned Forcecage and the creature link for Resilient Sphere", async (t) => {
    const { host, joined, prepared } = await preparedExplorer(["forcecage", "resilient_sphere"]);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const action = (turnId: string, body: object) => api("POST", "/api/table/combat/actions", {
      token: joined.token, body: { ...body, turnId },
    });
    const cage = await action(combat.turn!.id, { kind: "area-spell", spell: "forcecage", zoneId: combat.layout!.enemyStart,
      componentsConfirmed: true, areaPlacement: { cageForm: "bars" } });
    assert.equal(cage.status, 200, JSON.stringify(cage.body));
    const caged = (await table(host.token)).combat!;
    saveCombat(host.state.campaign.id, { ...caged, turn: { ...caged.turn!, action: null } });
    t.mock.method(Math, "random", () => 0);
    const sphere = await action(caged.turn!.id, { kind: "spell", spell: "resilient_sphere", targetId: caged.combatants[1].id });
    assert.equal(sphere.status, 200, JSON.stringify(sphere.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state.combat!;
    assert.equal(copy.spellAreas?.[0].cageForm, "bars");
    assert.equal(copy.spellAreas?.[0].sourceId, copy.combatants[0].id);
    assert.equal(copy.combatants[0].concentration?.spell, "resilient_sphere");
    assert.equal(copy.combatants[0].concentration?.targetId, copy.combatants[1].id);
  });

  it("enforces summoning tiers, group counts, and hostile concentration loss across backup", async () => {
    const { host, cast } = await preparedExplorer(["conjure_animals", "conjure_woodland_beings", "conjure_minor_elementals",
      "conjure_elemental", "conjure_fey", "giant_insect"], "druid");
    const scene = { target: "The tower yard", sceneConfirmed: true as const };
    const summon = (summoning: NonNullable<Parameters<typeof cast>[0]["explorationSpell"]>["summoning"], slotLevel?: number) =>
      cast({ spell: summoning!.spell, slotLevel, explorationSpell: { ...scene, summoning } });
    const animals = { spell: "conjure_animals", tier: 8, roster: [{ profile: "wolf", count: 32 }] } as const;
    assert.equal(summon({ ...animals, roster: [...animals.roster] }, 7).ok, false);
    assert.equal(summon({ ...animals, roster: [{ profile: "owlbear", count: 32 }] }, 9).ok, false);
    assert.ok(summon({ ...animals, roster: [...animals.roster] }, 9).ok);
    const effects = async () => (await table(host.token)).play.progress.explorationSpells ?? [];
    assert.equal((await effects()).find(({ spell }) => spell === "conjure_animals")?.summons?.length, 32);
    assert.ok(summon({ spell: "conjure_woodland_beings", tier: 2, roster: [{ profile: "satyr", count: 2 }] }).ok);
    assert.ok(summon({ spell: "conjure_minor_elementals", tier: 1, roster: [{ profile: "azer", count: 1 }] }).ok);
    assert.equal(summon({ spell: "conjure_elemental", profile: "fire_elemental", element: "water" }).ok, false);
    assert.ok(summon({ spell: "conjure_elemental", profile: "fire_elemental", element: "fire" }).ok);
    assert.ok(summon({ spell: "conjure_fey", profile: "giant_crocodile" }).ok);
    assert.equal(summon({ spell: "giant_insect", profile: "giant_spider", count: 4 }).ok, false);
    assert.ok(summon({ spell: "giant_insect", profile: "giant_spider", count: 3 }).ok);
    const active = await effects();
    assert.deepEqual(active.filter(({ summonsHostile }) => summonsHostile).map(({ spell }) => spell), ["conjure_elemental", "conjure_fey"]);
    assert.equal(active.filter(({ concentration }) => concentration).length, 1);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const restoredEffects = (restored.body as SessionResponse).state.play.progress.explorationSpells!;
    assert.equal(restoredEffects.find(({ spell }) => spell === "conjure_fey")?.summonsHostile, true);
    assert.equal(restoredEffects.find(({ spell }) => spell === "giant_insect")?.summons?.length, 3);
  });

  it("renews selected undead before control expires, keeping the injured members and costing another slot", async () => {
    const { host, cast } = await preparedExplorer(["animate_dead", "create_undead", "conjure_celestial"], "cleric");
    const scene = { target: "Crypt", sceneConfirmed: true as const, componentAvailable: true };
    const summon = (summoning: NonNullable<NonNullable<Parameters<typeof cast>[0]["explorationSpell"]>["summoning"]>, slotLevel?: number) =>
      cast({ spell: summoning.spell, slotLevel, explorationSpell: { ...scene, summoning } });
    assert.ok(summon({ spell: "conjure_celestial", profile: "couatl" }).ok);
    assert.ok(summon({ spell: "animate_dead", operation: { mode: "create", bodies: [{ remains: "Old bones", profile: "skeleton" }] } }).ok);
    assert.equal(summon({ spell: "animate_dead", operation: { mode: "create", bodies: [{ remains: "old bones", profile: "skeleton" }] } }).ok, false);
    assert.ok(summon({ spell: "create_undead", atNight: true,
      operation: { mode: "create", bodies: [{ remains: "Grave knight", profile: "wight" }, { remains: "Grave captain", profile: "wight" }] } }, 8).ok);
    const progress = async () => (await table(host.token)).play.progress;
    const skeleton = (await progress()).explorationSpells!.find(({ spell }) => spell === "animate_dead")!;
    assert.equal((await progress()).explorationSpells!.some(({ spell }) => spell === "conjure_celestial"), false);
    const id = skeleton.summons![0].id;
    const hurt = await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "summon-journal", effectId: skeleton.id, revision: (await progress()).revision, sceneConfirmed: true,
      event: { type: "damage", memberId: id, damage: 4 },
    } });
    assert.equal(hurt.status, 200, JSON.stringify(hurt.body));
    const renew = () => summon({ spell: "animate_dead", operation: { mode: "renew", memberIds: [id] } });
    assert.ok(renew().ok);
    const refreshed = (await progress()).explorationSpells!.find(({ id }) => id === skeleton.id)!.summons![0];
    assert.equal(refreshed.id, id);
    assert.equal(refreshed.hp, skeleton.summons![0].hp - 4);
    assert.ok(refreshed.controlledUntilMinute! > skeleton.summons![0].controlledUntilMinute!);
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "advance-time", revision: (await progress()).revision, minutes: 1440,
    } })).status, 200);
    assert.equal(renew().ok, false);
    assert.ok((await progress()).explorationSpells!.find(({ id }) => id === skeleton.id));
  });

  it("animates objects through the combat action, restores orders, and keeps survivors after combat", async (t) => {
    const { host, joined, prepared } = await preparedExplorer(["animate_objects"]);
    const initiative = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "ogre", count: 1 }], rng: () => initiative.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token: joined.token, body: { ...body, turnId: combat.turn!.id },
    });
    const animation = { kind: "cast-summon", sceneConfirmed: true, summoning: {
      spell: "animate_objects", objects: [{ size: "Huge", mobility: "walk", count: 2 }],
    } };
    assert.equal((await action(animation)).status, 409);
    const legal = { ...animation, slotLevel: 8 };
    const cast = await action(legal);
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const state = await table(host.token);
    const bodies = state.combat!.combatants.filter(({ summoned }) => summoned);
    assert.equal(bodies.length, 2);
    assert.ok(bodies.every(({ hp, ac }) => hp === 80 && ac === 10));
    const targetId = combat.combatants[1].id;
    const order = { kind: "order-summons", memberIds: bodies.map(({ id }) => id), order: { kind: "attack", targetId } };
    assert.equal((await action(order)).status, 200);
    assert.equal((await action(order)).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state;
    const copies = copy.combat!.combatants.filter(({ summoned }) => summoned);
    assert.ok(copies.every(({ summoned }) => summoned?.casterId === copy.characters[0].id &&
      summoned.order?.kind === "attack" && summoned.order.targetId === copy.combat!.combatants.find(({ summoned, kind }) => kind === "monster" && !summoned)!.id));
    assert.equal((await api("POST", "/api/table/end-combat", { token: host.token })).status, 200);
    const carried = (await table(host.token)).play.progress.explorationSpells?.find(({ spell }) => spell === "animate_objects");
    assert.equal(carried?.summons?.length, 2);
  });

  it("renews a ritual Forbiddance thirty times and tracks Hallow resistance until exit", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["forbiddance", "hallow"], "cleric");
    t.mock.method(Math, "random", () => 0);
    const progress = async () => (await table(host.token)).play.progress;
    const advance = async (minutes: number) => api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision: (await progress()).revision, minutes } });
    const spell = "forbiddance" as const;
    const scene = { target: "Library", sceneConfirmed: true as const, componentAvailable: true as const };
    for (let day = 1; day <= 30; day++) {
      if (day > 1) assert.equal((await advance(1420)).status, 200);
      const result = cast({ spell, explorationSpell: { ...scene, ritual: true,
        sceneMagic: { spell, squareFeet: 20_000, creatures: ["fiend"], damageType: "radiant", password: "Lantern" } } });
      assert.ok(result.ok, JSON.stringify(result));
    }
    const ward = (await progress()).explorationSpells!.find((effect) => effect.spell === spell)!;
    assert.equal(ward.expiresMinute, null);
    const action = { kind: "scene-magic-event" as const, sceneConfirmed: true as const };
    const damage = (password?: string) => tools.resolve_scene_magic.resolve({ action: { ...action, effectId: ward.id,
      event: { type: "ward-creature", creature: "Imp", creatureKind: "fiend", password } } });
    assert.match((damage() as { summary: string }).summary, /takes 5 radiant/);
    assert.match((damage("Lantern") as { summary: string }).summary, /no ward damage/);
    const hallow = "hallow" as const;
    assert.ok(cast({ spell: hallow, explorationSpell: { ...scene, sceneMagic: {
      spell: hallow, radiusFeet: 60, extra: { effect: "fear", affects: "intruders" },
    } } }).ok);
    const holy = (await progress()).explorationSpells!.find((effect) => effect.spell === hallow)!;
    const resolve = (event: Parameters<typeof tools.resolve_scene_magic.resolve>[0]["action"]["event"]) =>
      tools.resolve_scene_magic.resolve({ action: { ...action, effectId: holy.id, event } });
    const entrant = { type: "ward-creature" as const, creature: "Bandit", extraApplies: true, charismaModifier: 30 };
    assert.ok(resolve(entrant).ok);
    assert.match((resolve({ ...entrant, charismaModifier: -20 }) as { summary: string }).summary, /until it leaves/);
    assert.ok(resolve({ type: "leave-hallow", creature: entrant.creature }).ok);
    assert.match((resolve({ ...entrant, charismaModifier: -20 }) as { summary: string }).summary, /Apply fear/);
  });

  it("spends both spell glyph slots, breaks moved glyphs, and restores an activated Symbol", async (t) => {
    const { host, joined, observer, prepared, tools, cast } = await preparedExplorer(["glyph_of_warding", "fireball", "symbol"]);
    t.mock.method(Math, "random", () => 0);
    const progress = async () => (await table(host.token)).play.progress;
    const find = async (spell: string) => (await progress()).explorationSpells!.find((effect) => effect.spell === spell)!;
    const scene = { target: "Iron box", sceneConfirmed: true as const, componentAvailable: true as const };
    const inscription = { kind: "object" as const, closable: true as const };
    const glyph = "glyph_of_warding" as const;
    const extras = { inscription, trigger: "Open on the red moon", password: "Private phrase" };
    assert.ok(cast({ spell: glyph, slotLevel: 3, explorationSpell: { ...scene, sceneMagic: {
      ...extras, spell: glyph, payload: { kind: "spell", spell: "fireball", slotLevel: 3, eligibleTargeting: true },
    } } }).ok);
    const spent = (await table(joined.token)).characters.find(({ id }) => id === prepared.id)!.slotsUsed;
    assert.equal(spent[2], 2);
    const action = { kind: "scene-magic-event" as const, sceneConfirmed: true as const };
    const trigger = (effectId: string, password?: string) => tools.resolve_scene_magic.resolve({ action: {
      ...action, effectId, event: { type: "trigger-inscription", creature: "Intruder", password,
        targets: [{ name: "Intruder", saveModifier: -20 }, { name: "Scout", saveModifier: 30 }] },
    } });
    const loaded = await find(glyph);
    assert.ok(trigger(loaded.id, "Private phrase").ok);
    assert.equal((await find(glyph))?.id, loaded.id);
    assert.match((trigger(loaded.id) as { summary: string }).summary, /releases Fireball/);
    assert.equal(await find(glyph), undefined);
    const runes = () => cast({ spell: glyph, slotLevel: 4, explorationSpell: { ...scene, sceneMagic: {
      ...extras, spell: glyph, payload: { kind: "explosive", damageType: "thunder" },
    } } });
    assert.ok(runes().ok);
    assert.ok(tools.resolve_scene_magic.resolve({ action: { ...action, effectId: (await find(glyph)).id,
      event: { type: "move-inscription", distanceFromOriginFeet: 11 } } }).ok);
    assert.equal(await find(glyph), undefined);
    assert.ok(runes().ok);
    assert.match((trigger((await find(glyph)).id) as { summary: string }).summary, /Intruder takes 6 thunder damage.*Scout takes 3 thunder damage/);
    const symbol = "symbol" as const;
    assert.ok(cast({ spell: symbol, explorationSpell: { ...scene, sceneMagic: { ...extras, spell: symbol, effect: "death" } } }).ok);
    const symbolId = (await find(symbol)).id;
    const started = await progress();
    assert.match((trigger(symbolId) as { summary: string }).summary, /Intruder takes 10 necrotic damage.*Scout takes 5 necrotic damage/);
    assert.equal((await find(symbol)).expiresMinute, started.elapsedMinutes + (started.activityMinutes ?? 0) + 10);
    assert.doesNotMatch(JSON.stringify((await table(observer.token)).play.progress), /Private phrase|Open on the red moon|sceneMagicState/);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    assert.deepEqual((copy.body as SessionResponse).state.play.progress.explorationSpells!.find((effect) => effect.spell === symbol)?.sceneMagicState,
      { kind: "symbol", triggered: true });
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision: (await progress()).revision, minutes: 10 } })).status, 200);
    assert.equal(await find(symbol), undefined);
  });

  it("tracks movement and concentration for Mislead, Levitate, and Gaseous Form", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["mislead", "levitate", "gaseous_form", "dispel_magic"]);
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "Atrium", sceneConfirmed: true as const };
    const progress = async () => (await table(host.token)).play.progress;
    const find = async (spell: string) => (await progress()).explorationSpells!.find((effect) => effect.spell === spell)!;
    type Event = Parameters<typeof tools.resolve_scene_magic.resolve>[0]["action"]["event"];
    const act = (effectId: string, event: Event) => tools.resolve_scene_magic.resolve({
      action: { kind: "scene-magic-event", effectId, sceneConfirmed: true, event },
    });
    assert.ok(cast({ spell: "mislead", explorationSpell: { ...scene, sceneMagic: { spell: "mislead" } } }).ok);
    const double = await find("mislead");
    assert.equal(act(double.id, { type: "move-double", destination: "Bridge", feet: 100 }).ok, false);
    assert.ok(act(double.id, { type: "move-double", destination: "Bridge", feet: 20 }).ok);
    assert.ok(act(double.id, { type: "double-senses", remote: true }).ok);
    assert.ok(act(double.id, { type: "mislead-attack-or-cast" }).ok);
    assert.deepEqual((await find("mislead")).sceneMagicState, { kind: "mislead", doubleAt: "Bridge", invisible: false, remoteSenses: true });
    const levitate = "levitate" as const;
    const lift = (modifier: number) => cast({ spell: levitate, explorationSpell: { ...scene, target: "Guard",
      sceneMagic: { spell: levitate, pounds: 240, riseFeet: 20, subject: { kind: "unwilling creature", constitutionModifier: modifier } },
    } });
    assert.ok(lift(30).ok);
    assert.equal(await find(levitate), undefined);
    assert.equal(await find("mislead"), undefined);
    assert.ok(lift(0).ok);
    assert.ok(act((await find(levitate)).id, { type: "change-altitude", feet: -15 }).ok);
    assert.deepEqual((await find(levitate)).sceneMagicState, { kind: levitate, altitudeFeet: 5 });
    assert.ok(cast({ spell: "gaseous_form", explorationSpell: { ...scene, target: "Guide",
      sceneMagic: { spell: "gaseous_form", willingCorporeal: true } } }).ok);
    assert.equal(await find(levitate), undefined);
    assert.ok(act((await find("gaseous_form")).id, { type: "gaseous-zero-hp" }).ok);
    assert.equal(await find("gaseous_form"), undefined);
  });

  it("tracks clone maturity, duplicate repairs, and resolved prisons", async (t) => {
    const { host, prepared, tools, cast } = await preparedExplorer(["clone", "simulacrum", "imprisonment", "dispel_magic"]);
    const { getCharacterById, updateCharacter } = await import("../src/db");
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "The archivist", sceneConfirmed: true as const, componentAvailable: true as const };
    const progress = async () => (await table(host.token)).play.progress;
    const find = async (spell: string) => (await progress()).explorationSpells!.find((effect) => effect.spell === spell)!;
    type Event = Parameters<typeof tools.resolve_scene_magic.resolve>[0]["action"]["event"];
    const act = (effectId: string, event: Event) => tools.resolve_scene_magic.resolve({
      action: { kind: "scene-magic-event", effectId, sceneConfirmed: true, event },
    });
    assert.ok(cast({ spell: "clone", explorationSpell: { ...scene, sceneMagic: { spell: "clone", vessel: "Marble urn" } } }).ok);
    const clone = await find("clone");
    const activate = { type: "activate-clone", originalDeadAndSoulFreeAndWilling: true } as const;
    assert.equal(act(clone.id, activate).ok, false);
    assert.equal(cast({ spell: "dispel_magic", explorationSpell: { ...scene, effectId: clone.id } }).ok, false);
    for (let month = 0; month < 4; month++) assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision: (await progress()).revision, minutes: 43_200 } })).status, 200);
    assert.ok(act(clone.id, activate).ok);
    assert.equal(await find("clone"), undefined);
    assert.ok(cast({ spell: "simulacrum", explorationSpell: { ...scene, sceneMagic: { spell: "simulacrum",
      originalKind: "humanoid", maximumHp: 39 } } }).ok);
    const duplicate = await find("simulacrum");
    assert.ok(act(duplicate.id, { type: "change-duplicate-hp", amount: -8 }).ok);
    assert.equal(act(duplicate.id, { type: "change-duplicate-hp", amount: 8 }).ok, false);
    assert.ok(act(duplicate.id, { type: "change-duplicate-hp", amount: 8, laboratoryAndMaterials: true }).ok);
    assert.deepEqual((await find("simulacrum")).sceneMagicState, { kind: "simulacrum", hp: 19 });
    assert.ok(act(duplicate.id, { type: "change-duplicate-hp", amount: -19 }).ok);
    assert.equal(await find("simulacrum"), undefined);
    const prison = "imprisonment" as const;
    assert.ok(cast({ spell: prison, explorationSpell: { ...scene, sceneMagic: { spell: prison, form: "minimus containment",
      hitDice: 10, component: "Clear opal", saveModifier: 0, release: "The bell rings at dawn" },
    } }).ok);
    const binding = await find(prison);
    assert.equal(cast({ spell: "dispel_magic", slotLevel: 8, explorationSpell: { ...scene, target: "Clear opal", effectId: binding.id } }).ok, false);
    const restoreNinthSlot = () => {
      const live = getCharacterById(prepared.id)!;
      updateCharacter({ ...live, slotsUsed: live.slotsUsed.map((count, index) => index === 8 ? 0 : count) });
    };
    restoreNinthSlot();
    assert.equal(cast({ spell: "dispel_magic", slotLevel: 9, explorationSpell: { ...scene, effectId: binding.id } }).ok, false);
    assert.ok(cast({ spell: "dispel_magic", slotLevel: 9, explorationSpell: { ...scene, target: "Clear opal", effectId: binding.id } }).ok);
    assert.equal(await find(prison), undefined);
    restoreNinthSlot();
    const resisted = { ...scene, sceneMagic: { spell: prison, form: "chaining", hitDice: 10, component: "Silver chain", saveModifier: 30 } } as const;
    assert.ok(cast({ spell: prison, explorationSpell: resisted }).ok);
    assert.equal(await find(prison), undefined);
    restoreNinthSlot();
    assert.match((cast({ spell: prison, explorationSpell: resisted }) as { error: string }).error, /immune/);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
  });

  it("enforces charm target limits, Intelligence and fighting saves, and resolves damage to a dominated beast", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["animal_friendship", "charm_person", "dominate_beast"], "druid");
    const scene = { target: "Creatures near the tower", sceneConfirmed: true as const };
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const animals = { spell: "animal_friendship" as const, targets: [
      { name: "Wolf", saveModifier: 0, intelligence: 3 },
      { name: "Blink dog", saveModifier: 0, intelligence: 10 },
    ] };
    const castAnimals = (slotLevel: number) => cast({ spell: animals.spell, slotLevel, explorationSpell: { ...scene, influence: animals } });
    assert.equal(castAnimals(1).ok, false);
    assert.equal(castAnimals(2).ok, true);
    const charm = "charm_person" as const;
    rolls.push(0, 0.99, 0);
    assert.equal(cast({ spell: charm, slotLevel: 2, explorationSpell: { ...scene, influence: { spell: charm, targets: [
      { name: "Guard", saveModifier: 0, fighting: true }, { name: "Guide", saveModifier: 0 },
    ] } } }).ok, true);
    const effects = async () => (await table(host.token)).play.progress.explorationSpells ?? [];
    const animalEffect = (await effects()).find(({ spell }) => spell === animals.spell)!;
    assert.deepEqual(animalEffect.affectedNames, ["Wolf"]);
    const charmEffect = (await effects()).find(({ spell }) => spell === charm)!;
    assert.deepEqual(charmEffect.affectedNames, ["Guide"]);
    const trigger = (effectId: string) => ({ kind: "enchantment-event" as const, sceneConfirmed: true as const, effectId });
    assert.equal(tools.resolve_influence_spell.resolve({ action: { ...trigger(charmEffect.id),
      event: { type: "break", cause: "party harm", creature: "Guide" } } }).ok, true);
    assert.equal((await effects()).some(({ id }) => id === charmEffect.id), false);

    const dominate = "dominate_beast" as const;
    assert.equal(cast({ spell: dominate, slotLevel: 5, explorationSpell: { ...scene, target: "Wolf",
      influence: { spell: dominate, targets: [{ name: "Wolf", saveModifier: 0 }] } } }).ok, true);
    const dominated = (await effects()).find(({ spell }) => spell === dominate)!;
    assert.equal(dominated.expiresMinute, 10);
    const order = tools.resolve_influence_spell.resolve({ action: { ...trigger(dominated.id),
      event: { type: "dominate-order", order: "Wait by the tower." } } });
    assert.equal(order.ok, true);
    rolls.push(0.99);
    assert.equal(tools.resolve_influence_spell.resolve({ action: { ...trigger(dominated.id),
      event: { type: "dominate-damage", wisdomSaveModifier: 0 } } }).ok, true);
    assert.equal((await effects()).some(({ id }) => id === dominated.id), false);
    assert.equal(cast({ spell: dominate, slotLevel: 7, explorationSpell: { ...scene, target: "Wolf",
      influence: { spell: dominate, targets: [{ name: "Wolf", saveModifier: 0 }] } } }).ok, true);
    assert.equal((await effects()).find(({ spell }) => spell === dominate)?.expiresMinute, 480);
    const { revision } = (await table(host.token)).play.progress;
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision, minutes: 480 } })).status, 200);
    assert.equal((await effects()).some(({ spell }) => spell === dominate), false);
  });

  it("enforces Geas's daily damage and restores a completed memory after backup", async (t) => {
    const { host, observer, tools, cast } = await preparedExplorer(["geas", "modify_memory", "remove_curse", "dispel_magic"]);
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "The archivist", sceneConfirmed: true as const };
    const target = { name: scene.target, saveModifier: 0 };
    const geas = "geas" as const;
    assert.equal(cast({ spell: geas, slotLevel: 9, explorationSpell: { ...scene,
      influence: { spell: geas, targets: [target], order: "Keep the ledgers in the library." } } }).ok, true);
    const progress = async () => (await table(host.token)).play.progress;
    const spellEffect = async (spell: string) => (await progress()).explorationSpells!.find((effect) => effect.spell === spell)!;
    const command = async (effectId: string, event: object) => api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "enchantment-event", sceneConfirmed: true, revision: (await progress()).revision, effectId, event } });
    const geasId = (await spellEffect(geas)).id;
    assert.equal((await spellEffect(geas)).expiresMinute, null);
    const damage = { type: "geas-violation" };
    assert.equal((await command(geasId, damage)).status, 200);
    assert.equal((await command(geasId, damage)).status, 409);
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision: (await progress()).revision, minutes: 1440 } })).status, 200);
    assert.equal((await command(geasId, damage)).status, 200);
    const memory = "modify_memory" as const;
    const forget = (slotLevel: number) => cast({ spell: memory, slotLevel, explorationSpell: { ...scene,
      influence: { spell: memory, targets: [target], eventAgeMinutes: 2880, eventDurationMinutes: 8, memory: "The ledger was blank." } } });
    assert.equal(forget(5).ok, false);
    assert.equal(forget(6).ok, true);
    const first = await spellEffect(memory);
    assert.equal((await command(first.id, { type: "break", cause: "memory interrupted" })).status, 200);
    assert.equal(await spellEffect(memory), undefined);
    assert.equal(forget(7).ok, true);
    const second = await spellEffect(memory);
    assert.equal(tools.resolve_influence_spell.resolve({ action: { kind: "enchantment-event", effectId: second.id,
      sceneConfirmed: true, event: { type: "memory-complete" } } }).ok, true);
    assert.equal((await spellEffect(memory)).expiresMinute, null);
    assert.equal((await spellEffect(memory)).concentration, undefined);
    const publicTable = await table(observer.token);
    assert.doesNotMatch(JSON.stringify(publicTable.play.progress), /ledger was blank|geasViolationDay|memoryCommitted/);
    assert.ok((await table(host.token)).messages.some(({ content }) => content.includes("takes 5 psychic damage")));
    assert.ok(publicTable.messages.every(({ content }) => !content.includes("takes 5 psychic damage")));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state.play.progress.explorationSpells!;
    assert.equal(restored.find(({ spell }) => spell === memory)?.memoryCommitted, true);
    assert.equal(restored.find(({ spell }) => spell === geas)?.geasViolationDay, 1);
    assert.equal(cast({ spell: "dispel_magic", explorationSpell: { ...scene, effectId: second.id } }).ok, false);
    assert.equal(cast({ spell: "dispel_magic", slotLevel: 9, explorationSpell: { ...scene, effectId: geasId } }).ok, false);
    assert.equal(cast({ spell: "remove_curse", explorationSpell: { ...scene, effectId: second.id } }).ok, true);
    assert.equal(await spellEffect(memory), undefined);
  });

  it("tracks Antipathy/Sympathy exposure, immunity, and daily saves", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["antipathy_sympathy"]);
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const spell = "antipathy_sympathy" as const;
    assert.equal(cast({ spell, explorationSpell: { target: "Silver gong", sceneConfirmed: true,
      influence: { spell, mode: "sympathy", creatureKind: "Goblins", focus: { kind: "creature or object", hugeOrSmaller: true } } } }).ok, true);
    const progress = async () => (await table(host.token)).play.progress;
    const effect = (await progress()).explorationSpells![0];
    assert.equal(effect.expiresMinute, 60 + 14_400);
    const save = (trigger: "exposure" | "daily save" | "harmed by focus") => tools.resolve_influence_spell.resolve({
      action: { kind: "enchantment-event", effectId: effect.id, sceneConfirmed: true,
        event: { type: "aura-save", creature: "Goblin courier", wisdomSaveModifier: 0, trigger } },
    });
    assert.equal(save("exposure").ok, true);
    assert.equal(save("daily save").ok, false);
    assert.equal(save("exposure").ok, false);
    rolls.push(0.99);
    assert.equal(save("harmed by focus").ok, true);
    assert.equal(save("exposure").ok, false);
    const advance = async (minutes: number) => api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", revision: (await progress()).revision, minutes } });
    assert.equal((await advance(1)).status, 200);
    assert.equal(save("exposure").ok, true);
    assert.equal((await advance(1440)).status, 200);
    assert.equal(save("daily save").ok, true);
    assert.equal((await progress()).explorationSpells?.[0].auraSubjects?.[0].dailyFromMinute, 1501);
  });

  it("distinguishes Calm Emotions suppression from indifference and applies Dominate upcast durations", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["calm_emotions", "enthrall", "dominate_person", "dominate_monster"], "bard");
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "The gatehouse", sceneConfirmed: true as const };
    const calm = "calm_emotions" as const;
    assert.equal(cast({ spell: calm, explorationSpell: { ...scene, influence: { spell: calm, toward: "Ren", targets: [
      { name: "Guard", saveModifier: 30, mode: "indifference", willing: true },
      { name: "Scout", saveModifier: 0, mode: "suppress" },
    ] } } }).ok, true);
    const effects = async () => (await table(host.token)).play.progress.explorationSpells ?? [];
    const calmEffect = (await effects()).find(({ spell }) => spell === calm)!;
    assert.deepEqual(calmEffect.affectedNames, ["Guard", "Scout"]);
    const resumed = (creature: string) => tools.resolve_influence_spell.resolve({ action: {
      kind: "enchantment-event", effectId: calmEffect.id, sceneConfirmed: true, event: { type: "break", cause: "hostility resumed", creature },
    } });
    assert.equal(resumed("Scout").ok, false);
    assert.equal(resumed("Guard").ok, true);
    const enthrall = "enthrall" as const;
    assert.equal(cast({ spell: enthrall, explorationSpell: { ...scene, influence: { spell: enthrall, targets: [
      { name: "Scout", saveModifier: 0 }, { name: "Construct", saveModifier: 0, immuneToCharm: true },
    ] } } }).ok, true);
    assert.deepEqual((await effects()).find(({ spell }) => spell === enthrall)?.affectedNames, ["Scout"]);
    for (const [spell, slotLevel, duration] of [["dominate_person", 7, 60], ["dominate_monster", 9, 480]] as const) {
      assert.equal(cast({ spell, slotLevel, explorationSpell: { ...scene, influence: { spell, targets: [{ name: "Scout", saveModifier: 0 }] } } }).ok, true);
      assert.equal((await effects()).find((effect) => effect.spell === spell)?.expiresMinute, duration);
    }
    assert.equal((await effects()).some(({ spell }) => spell === "dominate_person" || spell === calm), false);
  });

  it("consumes Goodberries atomically and applies Regenerate using elapsed journal time", async (t) => {
    const { host, tools, prepared, cast } = await preparedExplorer(["goodberry", "regenerate", "enhance_ability", "awaken"], "druid");
    const { getCharacterById, updateCharacter } = await import("../src/db");
    const scene = { target: "Ren", sceneConfirmed: true as const, componentAvailable: true };
    updateCharacter({ ...prepared, hp: prepared.maxHp - 50 });
    t.mock.method(Math, "random", () => 0);
    assert.equal(cast({ spell: "goodberry", explorationSpell: { ...scene, recovery: { spell: "goodberry", berries: 2 } } }).ok, true);
    let state = await table(host.token);
    let progress = state.play.progress;
    const jar = progress.explorationSpells!.find(({ spell }) => spell === "goodberry")!;
    const eat = { kind: "eat-goodberry", revision: progress.revision, effectId: jar.id, heroId: prepared.id, possessionConfirmed: true };
    const updates = await Promise.all([eat, eat].map((body) => api("PATCH", "/api/table/progress", { token: host.token, body })));
    assert.deepEqual(updates.map(({ status }) => status).sort(), [200, 409]);
    state = await table(host.token);
    assert.equal(state.characters[0].hp, prepared.maxHp - 49);
    assert.deepEqual(state.play.progress.explorationSpells?.find(({ id }) => id === jar.id)?.recovery, { spell: "goodberry", berries: 1 });
    const regen = cast({ spell: "regenerate", explorationSpell: { ...scene, wardTargetId: prepared.id,
      recovery: { spell: "regenerate", limb: "left hand" } } });
    assert.ok(regen.ok && /regains 19 HP/.test(regen.summary));
    assert.equal(getCharacterById(prepared.id)?.hp, prepared.maxHp - 30);
    progress = (await table(host.token)).play.progress;
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "advance-time", revision: progress.revision, minutes: 2,
    } })).status, 200);
    assert.equal(getCharacterById(prepared.id)?.hp, prepared.maxHp - 10);
    const { encounterHeroWards } = await import("../src/exploration-spells");
    const { getCampaignPlay } = await import("../src/db");
    const rolls = [0.99, 0];
    const healed = startCombat({ characters: [{ ...prepared, hp: 0, life: { status: "stable" } }],
      monsters: [{ kind: "goblin", count: 1 }], heroWards: encounterHeroWards(getCampaignPlay(host.state.campaign.id)),
      rng: () => rolls.shift() ?? 0 });
    assert.equal(healed.combatants.find(({ id }) => id === prepared.id)?.hp, 1);

    assert.equal(cast({ spell: "enhance_ability", explorationSpell: { ...scene,
      recovery: { spell: "enhance_ability", ability: "int", heroIds: [prepared.id] } } }).ok, true);
    const check = await tools.ability_check.execute!({ skill: "investigation", dc: 15, reason: "Find a clue" }, {} as never);
    assert.ok("check" in check && check.check.mode === "advantage");
    assert.equal(cast({ spell: "enhance_ability", explorationSpell: { ...scene,
      recovery: { spell: "enhance_ability", ability: "con", heroIds: [prepared.id] } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.deepEqual(progress.explorationSpells?.find(({ spell }) => spell === "enhance_ability")?.endurancePools, [{ heroId: prepared.id, hp: 2 }]);
    const spell = "awaken" as const;
    assert.equal(cast({ spell, explorationSpell: { ...scene, target: "The oak",
      recovery: { spell, size: "Huge", kind: "plant", intelligence: null, language: "Common" } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 483);
    assert.match(JSON.stringify(progress.spellCompanions), /"kind":"awakened"/);
    assert.ok(!progress.explorationSpells?.some(({ spell }) => spell === "regenerate" || spell === "enhance_ability"));
    assert.equal(getCharacterById(prepared.id)?.hp, prepared.maxHp);
  });

  it("preserves a feast through backup, grants its combat protections, and removes the added maximum on expiry", async (t) => {
    const { host, prepared, cast } = await preparedExplorer(["heroes_feast"], "cleric");
    const { getCampaignPlay } = await import("../src/db");
    const { encounterHeroWards } = await import("../src/exploration-spells");
    const { combatConditions, combatSaveMode, resolveCombatDamage } = await import("@dnd/rules-engine");
    t.mock.method(Math, "random", () => 0);
    assert.equal(cast({ spell: "heroes_feast", explorationSpell: { target: "Dinner in the keep", sceneConfirmed: true, componentAvailable: true,
      recovery: { spell: "heroes_feast", heroIds: [prepared.id] } } }).ok, true);
    const state = await table(host.token);
    assert.equal(state.play.progress.activityMinutes, 70);
    assert.equal(state.characters[0].maxHp, prepared.maxHp + 2);
    assert.equal(state.characters[0].hp, prepared.maxHp + 2);
    const combat = startCombat({ characters: state.characters, monsters: [{ kind: "goblin", count: 1 }],
      heroWards: encounterHeroWards(getCampaignPlay(state.campaign.id)), rng: () => 0 });
    const hero = combat.combatants.find(({ id }) => id === prepared.id)!;
    assert.equal(combatSaveMode(hero, "wis"), "advantage");
    assert.equal(resolveCombatDamage(hero, 10, false, undefined, "poison", combat).damage, 0);
    assert.ok(!combatConditions({ ...hero, conditions: ["frightened"] }).includes("frightened"));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state;
    const meal = restored.play.progress.explorationSpells?.find(({ spell }) => spell === "heroes_feast");
    assert.deepEqual(meal?.recovery, { spell: "heroes_feast", heroIds: [restored.characters[0].id] });
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "advance-time", revision: state.play.progress.revision, minutes: 960,
    } })).status, 200);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const ctx = createToolContext(state.campaign, state.players, state.characters, state.me, null);
    const rest = await buildTools(ctx).long_rest.execute!({}, {} as never);
    assert.ok("ok" in rest && rest.ok);
    assert.equal(ctx.party[0].maxHp, prepared.maxHp);
    const finished = await table(host.token);
    assert.equal(finished.characters[0].maxHp, prepared.maxHp);
    assert.equal(finished.characters[0].hp, prepared.maxHp);
    assert.equal(finished.characters[0].supplies?.heroesFeast, undefined);
  });

  it("reincarnates a dead humanoid with a new supported ancestry and retains class progression", async () => {
    const { host, observer, cast } = await preparedExplorer(["reincarnate"], "druid");
    const created = await api("POST", "/api/table/characters", { token: observer.token, body: {
      name: "Ada", className: "fighter", ancestry: "Human", lineage: { key: "human" },
    } });
    assert.equal(created.status, 200);
    const hero = created.body as Character;
    const { updateCharacter } = await import("../src/db");
    updateCharacter({ ...hero, hp: 0, life: { status: "dead" } });
    const revival = { confirmed: true as const, minutesSinceDeath: 600, newLineage: { key: "hill_dwarf" as const } };
    const result = cast({ spell: "reincarnate", targetId: hero.id, revival });
    assert.ok(result.ok && result.summary.includes("returns to life"));
    const restored = (await table(host.token)).characters.find(({ id }) => id === hero.id)!;
    assert.equal(restored.lineage?.key, "hill_dwarf");
    assert.equal(restored.ancestry, "Hill Dwarf");
    assert.equal(restored.className, hero.className);
    assert.equal(restored.abilities.con, hero.abilities.con + 1);
    assert.equal(restored.abilities.str, hero.abilities.str - 1);
    assert.equal(restored.life, undefined);
    assert.equal(restored.hp, restored.maxHp);
  });

  it("keeps one companion per spell, changes Alter Self, and applies the watchdog password", async () => {
    const { host, tools, cast } = await preparedExplorer(["find_familiar", "alter_self", "faithful_hound"]);
    const scene = { target: "Pip", sceneConfirmed: true as const, componentAvailable: true };
    const spell = "find_familiar" as const;
    const find = (form: "owl" | "cat" | "imp") => cast({ spell, explorationSpell: {
      ...scene, ritual: true, recovery: { spell, form, spirit: "fey" },
    } });
    assert.equal(find("imp").ok, false);
    assert.equal(find("owl").ok, true);
    let progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 70);
    const familiar = progress.spellCompanions![0];
    const companionAction = { kind: "change-companion" as const, companionId: familiar.id, sceneConfirmed: true as const };
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...companionAction, action: "dismiss" } }).ok, true);
    assert.equal(tools.resolve_recovery_spell.resolve({ action: { ...companionAction, action: "recall" } }).ok, true);
    assert.equal(find("cat").ok, true);
    progress = (await table(host.token)).play.progress;
    assert.equal(progress.spellCompanions?.length, 1);
    assert.deepEqual(progress.spellCompanions?.[0], { ...familiar, form: "cat" });

    assert.equal(cast({ spell: "alter_self", explorationSpell: { ...scene, recovery: { spell: "alter_self", form: { mode: "aquatic" } } } }).ok, true);
    assert.equal(cast({ spell: "faithful_hound", explorationSpell: { ...scene, target: "The door",
      recovery: { spell: "faithful_hound", password: "Rosebud" } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const alteration = progress.explorationSpells!.find(({ spell }) => spell === "alter_self")!;
    const hound = progress.explorationSpells!.find(({ spell }) => spell === "faithful_hound")!;
    assert.equal(tools.resolve_recovery_spell.resolve({ action: {
      kind: "alter-form", effectId: alteration.id, sceneConfirmed: true, form: { mode: "appearance", appearance: "Green eyes" },
    } }).ok, true);
    const detect = { kind: "hound-detect" as const, effectId: hound.id, feet: 15, sceneConfirmed: true as const };
    const quiet = tools.resolve_recovery_spell.resolve({ action: { ...detect, passwordSpoken: "rosebud" } });
    assert.ok(quiet.ok && /stays quiet/.test(quiet.summary));
    const alarm = tools.resolve_recovery_spell.resolve({ action: detect });
    assert.ok(alarm.ok && /barks/.test(alarm.summary));

    const paladin = await preparedExplorer(["find_steed"], "paladin");
    const summon = (target: string, form: string) => paladin.cast({ spell: "find_steed", explorationSpell: {
      ...scene, target, recovery: { spell: "find_steed", form, spirit: "celestial", language: "Common" },
    } });
    assert.equal(summon("Bran", "Warhorse").ok, true);
    const steed = (await table(paladin.host.token)).play.progress.spellCompanions![0];
    assert.equal(paladin.tools.resolve_recovery_spell.resolve({ action: {
      kind: "change-companion", companionId: steed.id, sceneConfirmed: true, action: "lost",
    } }).ok, true);
    assert.equal(summon("A different mount", "Elk").ok, true);
    assert.deepEqual((await table(paladin.host.token)).play.progress.spellCompanions, [steed]);
  });

  it("rolls Contact Other Plane's ritual save, persists madness, and clears it on a long rest", async (t) => {
    const { host, tools, prepared, cast } = await preparedExplorer(["contact_other_plane", "scrying"]);
    t.mock.method(Math, "random", () => 0);
    const request = { spell: "contact_other_plane" as const, explorationSpell: {
      target: "The oracle", ritual: true, sceneConfirmed: true as const, questions: ["Is the missing book here?"],
    } };
    const failed = cast(request);
    assert.ok(failed.ok && /takes 6 psychic damage/.test(failed.summary));
    let state = await table(host.token);
    assert.equal(state.characters[0].hp, prepared.hp - 6);
    assert.equal(state.characters[0].supplies?.contactMadness, true);
    assert.equal(state.characters[0].slotsUsed[4] ?? 0, 0);
    assert.equal(state.play.progress.activityMinutes, 11);
    assert.equal(cast(request).ok, false);
    const rested = await tools.long_rest.execute!({ reason: "Sleep in the inn" }, {} as never);
    assert.ok("ok" in rested && rested.ok);
    state = await table(host.token);
    assert.equal(state.characters[0].supplies?.contactMadness, undefined);
    assert.equal(state.characters[0].hp, prepared.maxHp);
    assert.equal(state.play.progress.activityMinutes, 491);
    assert.equal(state.characters[0].supplies?.lastLongRestMinute, state.play.progress.elapsedMinutes + 491);
    const again = await tools.long_rest.execute!({}, {} as never);
    assert.ok("ok" in again && !again.ok);
    assert.equal((await table(host.token)).play.progress.activityMinutes, 491);
  });

  it("enforces Scrying's retry lockout and tracks a nightmare until waking after backup restore", async (t) => {
    const { host, observer, tools, cast } = await preparedExplorer(["scrying", "dream", "sequester"]);
    const scene = { target: "The magistrate", sceneConfirmed: true as const, componentAvailable: true };
    const scry = { spell: "scrying" as const, explorationSpell: { ...scene,
      planar: { spell: "scrying" as const, subject: {
        kind: "creature" as const, knowledge: "secondhand" as const, connection: "likeness" as const, saveModifier: 12,
      } },
    } };
    t.mock.method(Math, "random", () => 0);
    const failed = cast(scry);
    assert.ok(failed.ok && "planarOutcome" in failed);
    assert.match(JSON.stringify(failed.planarOutcome), /"modifier":15/);
    assert.equal(cast(scry).ok, false);
    const { getCampaignPlay } = await import("../src/db");
    assert.equal(getCampaignPlay(host.state.campaign.id).progress?.scryingBlocks?.[0]?.untilMinute, 1450);
    assert.equal(cast({ spell: "scrying", explorationSpell: {
      ...scene, target: "A known hall", planar: { spell: "scrying", subject: { kind: "location" } },
    } }).ok, true);

    assert.equal(cast({ spell: "sequester", explorationSpell: { ...scene, target: "Bronze idol",
      planar: { spell: "sequester", targetKind: "object", releaseCondition: "The tide reaches its pedestal" } } }).ok, true);
    let progress = (await table(host.token)).play.progress;
    const hidden = progress.explorationSpells!.find(({ spell }) => spell === "sequester")!;
    assert.equal(tools.resolve_planar_spell.resolve({ action: {
      kind: "release-sequester", effectId: hidden.id, sceneConfirmed: true, reason: "trigger",
    } }).ok, true);

    assert.equal(cast({ spell: "dream", slotLevel: 6, explorationSpell: { ...scene,
      planar: { spell: "dream", messenger: "Ren", approach: { kind: "nightmare", message: "Beware the door", bodyPart: true } },
    } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const dream = progress.explorationSpells!.find(({ spell }) => spell === "dream")!;
    const sleep = { effectId: dream.id, sceneConfirmed: true as const };
    const outcome = tools.resolve_planar_spell.resolve({ action: { ...sleep, kind: "deliver-dream", wisdomSaveModifier: 0 } });
    assert.ok(outcome.ok && "planarOutcome" in outcome);
    assert.match(JSON.stringify(outcome.planarOutcome), /"mode":"disadvantage"/);
    assert.equal((await table(observer.token)).play.progress.explorationSpells?.find(({ id }) => id === dream.id)?.dreamStatus, undefined);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state;
    assert.equal(restored.play.progress.explorationSpells?.find(({ id }) => id === dream.id)?.dreamStatus, "nightmare");
    assert.equal(getCampaignPlay(restored.campaign.id).progress?.scryingBlocks?.[0].casterId, restored.characters[0].id);
    const waking = tools.resolve_planar_spell.resolve({ action: { ...sleep, kind: "wake-from-dream" } });
    assert.ok(waking.ok && /3 psychic damage/.test(waking.summary));
    assert.equal((await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === dream.id), false);
  });

  it("applies a hero's nightmare on waking instead of granting long-rest recovery", async (t) => {
    const { host, observer, tools, cast } = await preparedExplorer(["dream"]);
    const created = await api("POST", "/api/table/characters", {
      token: observer.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const target = created.body as Character;
    const spell = "dream" as const;
    t.mock.method(Math, "random", () => 0);
    assert.equal(cast({ spell, explorationSpell: { target: "Ada", sceneConfirmed: true, planar: {
      spell, messenger: "Ren", targetHeroId: target.id, approach: { kind: "nightmare", message: "Leave the tower" },
    } } }).ok, true);
    const dream = (await table(host.token)).play.progress.explorationSpells!.find((entry) => entry.spell === spell)!;
    assert.equal(tools.resolve_planar_spell.resolve({ action: {
      kind: "deliver-dream", effectId: dream.id, sceneConfirmed: true,
    } }).ok, true);
    // Rebuild the rest tool with the whole current party, including the new fighter.
    const state = await table(host.token);
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const rest = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, null));
    const result = await rest.long_rest.execute!({}, {} as never);
    assert.ok("ok" in result && result.ok && /Ada's nightmare prevents recovery/.test(result.summary));
    const updated = await table(host.token);
    assert.equal(updated.characters.find(({ id }) => id === target.id)?.hp, target.hp - 3);
    assert.ok(!updated.play.progress.explorationSpells?.some(({ id }) => id === dream.id));
  });

  it("recalls a Secret Chest and keeps its cumulative loss check, spends an Instant Summons sapphire, and shunts an ethereal traveler", async (t) => {
    const { host, prepared, tools, cast } = await preparedExplorer(["secret_chest", "instant_summons", "etherealness", "gate"]);
    const scene = { target: "Oak chest", componentAvailable: true, sceneConfirmed: true as const };
    const spell = "secret_chest" as const;
    assert.equal(cast({ spell, explorationSpell: { ...scene, planar: { spell, replica: "Miniature oak chest",
      contents: { description: "Three books", cubicFeet: 2 },
    } } }).ok, true);
    let progress = (await table(host.token)).play.progress;
    const chest = progress.explorationSpells!.find((entry) => entry.spell === spell)!;
    const chestAction = { kind: "operate-secret-chest", effectId: chest.id, sceneConfirmed: true };
    const patchJournal = (body: object) => api("PATCH", "/api/table/progress", { token: host.token, body: { revision: progress.revision, ...body } });
    assert.equal((await patchJournal({ ...chestAction, operation: "recall" })).status, 200);
    progress = (await table(host.token)).play.progress;
    assert.equal(progress.explorationSpells?.find(({ id }) => id === chest.id)?.chestState?.onEthereal, false);
    assert.equal((await patchJournal({ ...chestAction, operation: "send", contents: { description: "New maps", cubicFeet: 1 } })).status, 200);
    const { getCampaignPlay, saveCampaignPlay } = await import("../src/db");
    const campaignId = host.state.campaign.id;
    const play = getCampaignPlay(campaignId);
    saveCampaignPlay(campaignId, { ...play, progress: { ...play.progress!, elapsedMinutes: 60 * 1440 } });
    t.mock.method(Math, "random", () => 0);
    progress = (await table(host.token)).play.progress;
    assert.equal((await patchJournal({ kind: "advance-time", minutes: 1440 })).status, 200);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === chest.id));

    const summons = { spell: "instant_summons" as const, ritual: true, explorationSpell: { ...scene, target: "Brass key", ritual: true,
      planar: { spell: "instant_summons" as const, sapphire: "Marked sapphire", pounds: 0.1, lengthFeet: 0.2 } } };
    assert.equal(cast(summons).ok, true);
    assert.equal(cast({ ...summons, explorationSpell: { ...summons.explorationSpell, target: "A second key" } }).ok, false);
    let effects = (await table(host.token)).play.progress.explorationSpells!;
    const mark = effects.find(({ spell }) => spell === "instant_summons")!;
    const crush = { kind: "crush-sapphire" as const, effectId: mark.id, sceneConfirmed: true as const,
      sapphire: "Marked sapphire", holder: { name: "A guard", location: "Old gate" } };
    const result = tools.resolve_planar_spell.resolve({ action: crush });
    assert.ok(result.ok && "planarOutcome" in result);
    assert.deepEqual(result.planarOutcome, { holder: crush.holder });
    assert.equal(tools.resolve_planar_spell.resolve({ action: crush }).ok, false);
    assert.equal(cast({ spell: "gate", explorationSpell: { ...scene, target: "The arch",
      planar: { spell: "gate", plane: "Astral", destination: "Silver bridge", diameterFeet: 10, facing: "east" } } }).ok, true);
    assert.equal(cast({ spell: "etherealness", explorationSpell: { ...scene, planar: { spell: "etherealness" } } }).ok, true);
    effects = (await table(host.token)).play.progress.explorationSpells!;
    const ether = effects.find(({ spell }) => spell === "etherealness")!;
    assert.equal(tools.resolve_planar_spell.resolve({ action: {
      kind: "leave-ethereal", effectId: ether.id, sceneConfirmed: true, heroId: prepared.id, displacedFeet: 5,
    } }).ok, true);
    assert.equal((await table(host.token)).characters[0].hp, prepared.hp - 10);
  });

  it("tracks binding and voluntary ally service with independent durations", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["planar_binding", "planar_ally"], "cleric");
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "The summoned elemental", componentAvailable: true, sceneConfirmed: true as const };
    assert.equal(cast({ spell: "planar_binding", slotLevel: 8, explorationSpell: { ...scene, planar: {
      spell: "planar_binding", creatureType: "elemental", saveModifier: 0, orders: "Guard the bridge.",
    } } }).ok, true);
    const ally = cast({ spell: "planar_ally", explorationSpell: { ...scene, target: "The patron", planar: {
      spell: "planar_ally", agreement: {
        ally: "The guardian", task: "Scout the nearby road", period: { unit: "hours", duration: 2 }, payment: "A visit to the temple",
      },
    } } });
    assert.ok(ally.ok && "planarOutcome" in ally);
    assert.deepEqual(ally.planarOutcome, { suggestedGold: 2000 });
    const progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 70);
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "planar_binding")?.expiresMinute, 60 + 180 * 1440);
    const service = progress.explorationSpells!.find(({ spell }) => spell === "planar_ally")!;
    assert.equal(service.expiresMinute, 190);
    assert.equal(tools.resolve_planar_spell.resolve({ action: {
      kind: "finish-planar-service", effectId: service.id, sceneConfirmed: true,
    } }).ok, true);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === service.id));
  });

  it("applies staged weather and earthworks on the journal clock and validates water controls", async (t) => {
    const { host, tools, cast } = await preparedExplorer(["control_water", "control_weather", "move_earth", "mirage_arcane"]);
    t.mock.method(Math, "random", () => 0);
    const scene = { target: "River valley", sceneConfirmed: true as const };
    const spell = "control_weather" as const;
    const current = { precipitation: 3, temperature: 4, wind: 2, windDirection: "North" };
    const desired = { ...current, precipitation: 4 };
    const weather = { spell, current, desired, clearSky: true as const };
    assert.equal(cast({ spell, explorationSpell: { ...scene, environment: { ...weather, desired: { ...desired, precipitation: 5 } } } }).ok, false);
    assert.equal(cast({ spell, explorationSpell: { ...scene, environment: weather } }).ok, true);
    let progress = (await table(host.token)).play.progress;
    const effect = progress.explorationSpells!.find((entry) => entry.spell === spell)!;
    assert.equal(progress.activityMinutes, 10);
    assert.equal(effect.weatherReadyMinute, 20);
    const change = { kind: "change-weather" as const, effectId: effect.id, clearSky: true as const,
      desired: { precipitation: 5, temperature: 4, wind: 3 } };
    assert.equal(tools.resolve_environment_spell.resolve({ action: change }).ok, false);
    const advance = async (minutes: number) => {
      const { revision } = (await table(host.token)).play.progress;
      assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { kind: "advance-time", revision, minutes } })).status, 200);
    };
    await advance(10);
    assert.equal(tools.resolve_environment_spell.resolve({ action: change }).ok, true);
    const pending = (await table(host.token)).play.progress.explorationSpells?.find(({ id }) => id === effect.id);
    assert.equal(pending?.weatherReadyMinute, 30);
    assert.equal(pending?.environment?.spell === "control_weather" && pending.environment.desired.windDirection, "North");
    assert.equal(tools.resolve_environment_spell.resolve({ action: { kind: "lose-weather-sky", effectId: effect.id, skyBlocked: true } }).ok, true);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === effect.id));

    const work = { terrain: "clay" as const, sideFeet: 40, shiftFeet: 20, shape: "A drainage trench" };
    assert.equal(cast({ spell: "move_earth", explorationSpell: { ...scene, environment: { spell: "move_earth", work } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const earth = progress.explorationSpells!.find((entry) => entry.spell === "move_earth")!;
    const more = { kind: "shape-more-earth" as const, effectId: earth.id, location: "The embankment", work, sceneConfirmed: true as const };
    assert.equal(tools.resolve_environment_spell.resolve({ action: more }).ok, false);
    await advance(10);
    assert.equal(tools.resolve_environment_spell.resolve({ action: { ...more, work: { ...work, sideFeet: 10 } } }).ok, false);
    assert.equal(tools.resolve_environment_spell.resolve({ action: more }).ok, true);
    assert.deepEqual((await table(host.token)).play.progress.explorationSpells?.find(({ id }) => id === earth.id)
      ?.earthworks?.map(({ readyMinute }) => readyMinute), [30, 40]);

    const water = { spell: "control_water" as const, cubeFeet: 80, water: { mode: "wave" as const, direction: "Downstream" } };
    assert.equal(cast({ spell: water.spell, explorationSpell: { ...scene, environment: water } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const stream = progress.explorationSpells!.find((entry) => entry.spell === water.spell)!;
    assert.ok(!progress.explorationSpells?.some(({ spell: key }) => key === "move_earth"));
    const wave = tools.resolve_environment_spell.resolve({ action: {
      kind: "check-water-wave", effectId: stream.id, vehicles: ["Skiff"], sceneConfirmed: true,
    } });
    assert.ok(wave.ok && "environmentOutcome" in wave);
    assert.deepEqual(wave.environmentOutcome, { vehicles: [{ name: "Skiff", roll: 1, capsized: true }] });
    assert.equal(tools.resolve_environment_spell.resolve({ action: { kind: "change-water", effectId: stream.id,
      water: { mode: "part" }, sceneConfirmed: true } }).ok, true);
    assert.equal(cast({ spell: "mirage_arcane", explorationSpell: { ...scene,
      environment: { spell: "mirage_arcane", sideMiles: 1, terrain: "A swaying corduroy bridge" } } }).ok, true);
    const mirage = (await table(host.token)).play.progress.explorationSpells!.find(({ spell }) => spell === "mirage_arcane")!;
    assert.equal(mirage.expiresMinute, 40 + 10 * 1440);
  });

  it("keeps demiplane contents after the door closes and restores them alongside a partially dispelled ward", async () => {
    const { host, observer, tools, cast, prepared } = await preparedExplorer(["demiplane", "guards_and_wards", "magnificent_mansion", "dispel_magic"]);
    const scene = { target: "The tower side door", sceneConfirmed: true as const, componentAvailable: true };
    assert.equal(cast({ spell: "demiplane", explorationSpell: { ...scene, environment: {
      spell: "demiplane", room: { mode: "create", name: "The Archive", material: "stone" },
    } } }).ok, true);
    let progress = (await table(host.token)).play.progress;
    const room = progress.demiplanes![0];
    const door = progress.explorationSpells!.find(({ spell }) => spell === "demiplane")!;
    const journal = (body: object) => api("PATCH", "/api/table/progress", {
      token: host.token, body: { revision: progress.revision, ...body },
    });
    assert.equal((await journal({ kind: "record-demiplane-contents", effectId: door.id, contents: "Two crates and a bronze key", sceneConfirmed: true })).status, 200);
    progress = (await table(host.token)).play.progress;
    assert.equal((await journal({ kind: "advance-time", minutes: 60 })).status, 200);
    progress = (await table(host.token)).play.progress;
    assert.ok(!progress.explorationSpells?.some(({ id }) => id === door.id));
    assert.equal(progress.demiplanes?.[0].contents, "Two crates and a bronze key");
    assert.equal((await table(observer.token)).play.progress.demiplanes, undefined);
    const reopened = cast({ spell: "demiplane", slotLevel: 9, explorationSpell: { ...scene, environment: {
      spell: "demiplane", room: { mode: "reopen", roomId: room.id },
    } } });
    assert.ok(reopened.ok && reopened.summary.includes("The Archive"));
    assert.equal(cast({ spell: "magnificent_mansion", explorationSpell: { ...scene, environment: {
      spell: "magnificent_mansion", cubes: 20, design: "Library with bedrooms", guests: ["Ada"],
    } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const mansion = progress.explorationSpells!.find(({ spell }) => spell === "magnificent_mansion")!;
    assert.equal((await journal({ kind: "toggle-mansion", effectId: mansion.id, open: false, withinThirtyFeet: true })).status, 200);

    assert.equal(cast({ spell: "guards_and_wards", explorationSpell: { ...scene, environment: {
      spell: "guards_and_wards", floorSquareFeet: 1000, heightFeet: 10, password: "Keyhole",
    } } }).ok, true);
    progress = (await table(host.token)).play.progress;
    const ward = progress.explorationSpells!.find(({ spell }) => spell === "guards_and_wards")!;
    const junction = { kind: "check-ward-junction" as const, effectId: ward.id, creature: "Ada", passwordSpoken: "keyhole", sceneConfirmed: true as const };
    const passage = tools.resolve_environment_spell.resolve({ action: junction });
    assert.ok(passage.ok && "environmentOutcome" in passage);
    assert.deepEqual(passage.environmentOutcome, { exempt: true, roll: undefined, misled: false });
    assert.equal(cast({ spell: "dispel_magic", slotLevel: 6, explorationSpell: { ...scene, effectId: ward.id, wardPart: "doors" } }).ok, true);
    assert.equal((await table(observer.token)).play.progress.explorationSpells?.find(({ id }) => id === ward.id)?.environment, undefined);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state;
    const restoredRoom = restored.play.progress.demiplanes![0];
    assert.equal(restoredRoom.creatorId, restored.characters[0].id);
    assert.notEqual(restoredRoom.creatorId, prepared.id);
    assert.equal(restoredRoom.contents, "Two crates and a bronze key");
    assert.deepEqual(restored.play.progress.explorationSpells?.find(({ id }) => id === ward.id)?.dispelledWardParts, ["doors"]);
    assert.equal(restored.play.progress.explorationSpells?.find(({ id }) => id === mansion.id)?.mansionClosed, true);
  });

  it("tracks physical provisions and both forms of Plant Growth without treating them as dispellable magic", async () => {
    const { host, cast } = await preparedExplorer(["create_food_and_water", "plant_growth", "speak_with_plants", "dispel_magic"], "druid");
    const scene = { target: "Orchard", sceneConfirmed: true as const };
    const provisions = cast({ spell: "create_food_and_water", explorationSpell: scene });
    assert.ok(provisions.ok && /45 lb.*30 gallons/.test(provisions.summary));
    assert.equal(cast({ spell: "plant_growth", explorationSpell: { ...scene, environment: {
      spell: "plant_growth", mode: "overgrow", exclusions: ["The footpath"],
    } } }).ok, true);
    assert.equal(cast({ spell: "plant_growth", explorationSpell: { ...scene, environment: {
      spell: "plant_growth", mode: "enrich",
    } } }).ok, true);
    assert.equal(cast({ spell: "speak_with_plants", slotLevel: 4, explorationSpell: { ...scene, environment: {
      spell: "speak_with_plants", terrain: "clear",
    } } }).ok, true);
    const progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 480);
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "create_food_and_water")?.expiresMinute, 1440);
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "speak_with_plants")?.expiresMinute, 490);
    const growth = progress.explorationSpells!.filter(({ spell }) => spell === "plant_growth");
    assert.deepEqual(growth.map(({ expiresMinute }) => expiresMinute), [null, 480 + 365 * 1440]);
    assert.equal(cast({ spell: "dispel_magic", slotLevel: 4, explorationSpell: { ...scene, effectId: growth[0].id } }).ok, false);
  });

  it("makes a matching stronghold ward permanent on its 365th day", async () => {
    const { host, cast } = await preparedExplorer(["guards_and_wards"]);
    const { getCampaignPlay, saveCampaignPlay } = await import("../src/db");
    const spell = "guards_and_wards" as const;
    const request = { spell, explorationSpell: { target: "The keep", componentAvailable: true as const, sceneConfirmed: true as const,
      environment: { spell, floorSquareFeet: 2400, heightFeet: 20 } } };
    assert.equal(cast(request).ok, true);
    const campaignId = host.state.campaign.id;
    const play = getCampaignPlay(campaignId);
    const progress = play.progress!;
    const [streak] = progress.strongholdRenewals!;
    saveCampaignPlay(campaignId, { ...play, progress: { ...progress, elapsedMinutes: 364 * 1440,
      strongholdRenewals: [{ ...streak, days: 364, lastDay: 363 }] } });
    assert.equal(cast(request).ok, true);
    assert.equal((await table(host.token)).play.progress.explorationSpells?.find((entry) => entry.spell === spell)?.expiresMinute, null);
    assert.deepEqual(getCampaignPlay(campaignId).progress?.strongholdRenewals, []);
  });

  it("casts a shaped combat wall through player actions and restores its path, hot side and Fire Shield", async () => {
    const { host, joined, prepared } = await preparedExplorer(["wall_of_fire", "fire_shield", "meteor_swarm"]);
    const campaignId = host.state.campaign.id;
    const { saveCombat, getCombat } = await import("../src/db");
    const layout = {
      partyStart: "party", enemyStart: "far",
      zones: [{ id: "party", name: "Party" }, { id: "wall", name: "Wall" }, { id: "corner", name: "Corner" }, { id: "far", name: "Far" }],
      paths: [{ from: "party", to: "wall", feet: 20 }, { from: "wall", to: "corner", feet: 10 }, { from: "corner", to: "far", feet: 10 }],
    };
    const rolls = [0.99, 0];
    const combat = startCombat({ characters: [prepared], monsters: [{ kind: "ogre", count: 1 }], layout, rng: () => rolls.shift() ?? 0 });
    saveCombat(campaignId, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", { token: joined.token, body: {
      turnId: combatTurn(getCombat(campaignId)!).id, ...body,
    } });
    assert.equal((await action({ kind: "area-spell", spell: "wall_of_fire", zoneId: "wall",
      areaPlacement: { additionalZones: ["far"] } })).status, 409);
    assert.equal((await table(joined.token)).characters[0].slotsUsed[3] ?? 0, 0);
    const cast = await action({ kind: "area-spell", spell: "wall_of_fire", zoneId: "wall",
      areaPlacement: { additionalZones: ["corner"], hotZones: ["far"] } });
    assert.equal(cast.status, 200, JSON.stringify(cast.body));
    const active = getCombat(campaignId)!;
    saveCombat(campaignId, { ...active, turn: { ...combatTurn(active), id: "shield-turn", action: null } });
    const shield = await action({ kind: "spell", spell: "fire_shield", targetId: prepared.id, energyType: "cold" });
    assert.equal(shield.status, 200, JSON.stringify(shield.body));
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state;
    const restoredHero = restored.combat?.combatants.find(({ kind }) => kind === "pc");
    const restoredWall = restored.combat?.spellAreas?.find(({ spell }) => spell === "wall_of_fire");
    assert.equal(restoredWall?.sourceId, restoredHero?.id);
    assert.deepEqual(restoredWall?.zoneIds, ["wall", "corner"]);
    assert.deepEqual(restoredWall?.hotZoneIds, ["far"]);
    assert.equal(restoredHero?.timedEffects?.find(({ spell }) => spell === "fire_shield")?.shieldResistance, "cold");
  });

  it("persists an upcast image and enforces a programmed illusion's performance and cooldown", async (t) => {
    const { host, observer, tools, cast } = await preparedExplorer(["silent_image", "major_image", "programmed_illusion", "project_image"]);
    const images = [
      { spell: "silent_image", image: "A false screen", cubeFeet: 10 },
      { spell: "major_image", image: "A roaring fire", cubeFeet: 20 },
      { spell: "programmed_illusion", image: "A sentinel calls a warning", cubeFeet: 20, trigger: "A bell rings", performanceMinutes: 2 },
    ] as const;
    const scene = { target: "The arch", sceneConfirmed: true as const };
    for (const [index, influence] of images.entries()) {
      assert.equal(cast({ spell: influence.spell, slotLevel: [1, 6, 7][index],
        explorationSpell: { ...scene, influence, componentAvailable: true } }).ok, true);
    }
    let progress = (await table(host.token)).play.progress;
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "silent_image")?.concentration, true);
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "major_image")?.expiresMinute, null);
    assert.equal(progress.explorationSpells?.find(({ spell }) => spell === "major_image")?.concentration, undefined);
    const program = progress.explorationSpells!.find(({ spell }) => spell === "programmed_illusion")!;
    assert.equal((await table(observer.token)).play.progress.explorationSpells?.find(({ id }) => id === program.id)?.influence, undefined);
    const inspect = { kind: "inspect-illusion" as const, effectId: program.id, sceneConfirmed: true as const,
      observer: "The guard", investigationModifier: 10 };
    assert.equal(tools.resolve_influence_spell.resolve({ action: inspect }).ok, false);
    const trigger = { kind: "trigger-programmed-illusion", effectId: program.id, triggerConfirmed: true };
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { ...trigger, revision: progress.revision } })).status, 200);
    progress = (await table(host.token)).play.progress;
    t.mock.method(Math, "random", () => 0.7);
    const examination = tools.resolve_influence_spell.resolve({ action: inspect });
    assert.ok(examination.ok && "influenceOutcome" in examination);
    assert.match(JSON.stringify(examination.influenceOutcome), /"success":true/);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    assert.equal((copy.body as SessionResponse).state.play.progress.explorationSpells?.find(({ id }) => id === program.id)?.performanceUntilMinute, 2);
    for (const minutes of [11, 1]) {
      assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
        body: { kind: "advance-time", minutes, revision: progress.revision } })).status, 200);
      progress = (await table(host.token)).play.progress;
      assert.equal((await api("PATCH", "/api/table/progress", { token: host.token,
        body: { ...trigger, revision: progress.revision } })).status, minutes === 11 ? 409 : 200);
    }
    assert.equal(cast({ spell: "project_image", explorationSpell: { ...scene, componentAvailable: true } }).ok, true);
    const projection = (await table(host.token)).play.progress.explorationSpells!.find(({ spell }) => spell === "project_image")!;
    const useProjection = { effectId: projection.id, sceneConfirmed: true as const };
    assert.equal(tools.resolve_influence_spell.resolve({ action: { ...useProjection, kind: "projected-senses", useProjection: true } }).ok, true);
    assert.equal((await table(host.token)).play.progress.explorationSpells?.find(({ id }) => id === projection.id)?.projectedSenses, true);
    assert.equal(tools.resolve_influence_spell.resolve({ action: { ...useProjection, kind: "damage-projection" } }).ok, true);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === projection.id));
  });

  it("resolves influence saves per target, guards private results, and applies Glibness only to Charisma", async (t) => {
    const { host, observer, tools, cast } = await preparedExplorer(["seeming", "suggestion", "mass_suggestion", "zone_of_truth", "glibness"], "bard");
    const scene = { target: "The courtyard", sceneConfirmed: true as const };
    const guard = { name: "Guard", saveModifier: 0 };
    t.mock.method(Math, "random", () => 0.05);
    assert.equal(cast({ spell: "suggestion", explorationSpell: { ...scene,
      influence: { spell: "suggestion", course: "Go finish your rounds.", targets: [guard] } } }).ok, true);
    const mass = { spell: "mass_suggestion" as const, course: "Take an afternoon off.", targets: [guard,
      { name: "Mage", saveModifier: 30 }, { name: "Construct", saveModifier: 0, immuneToCharm: true }] };
    assert.equal(cast({ spell: mass.spell, slotLevel: 9, explorationSpell: { ...scene, influence: mass } }).ok, true);
    assert.equal(cast({ spell: "seeming", explorationSpell: { ...scene, influence: { spell: "seeming", appearance: "Court retainers",
      targets: [{ ...guard, willing: true }, { name: "Mage", willing: false, saveModifier: 30 }] } } }).ok, true);
    assert.equal(cast({ spell: "zone_of_truth", explorationSpell: scene }).ok, true);
    assert.equal(cast({ spell: "glibness", explorationSpell: { ...scene, target: "Ren" } }).ok, true);
    let effects = (await table(host.token)).play.progress.explorationSpells!;
    assert.deepEqual(effects.find(({ spell }) => spell === "seeming")?.affectedNames, ["Guard"]);
    const massEffect = effects.find(({ spell }) => spell === "mass_suggestion")!;
    assert.deepEqual(massEffect.affectedNames, ["Guard"]);
    assert.equal(massEffect.expiresMinute, 366 * 1440);
    const zone = effects.find(({ spell }) => spell === "zone_of_truth")!;
    const truth = { kind: "truth-save" as const, effectId: zone.id, sceneConfirmed: true as const, creature: "Guard", charismaSaveModifier: 0 };
    assert.equal(tools.resolve_influence_spell.resolve({ action: truth }).ok, true);
    effects = (await table(host.token)).play.progress.explorationSpells!;
    assert.deepEqual(effects.find(({ id }) => id === zone.id)?.truthBoundNames, ["Guard"]);
    assert.equal((await table(observer.token)).play.progress.explorationSpells?.find(({ id }) => id === zone.id)?.truthBoundNames, undefined);
    assert.equal(tools.resolve_influence_spell.resolve({ action: { kind: "end-suggestion", effectId: massEffect.id,
      creature: "Guard", sceneConfirmed: true } }).ok, true);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === massEffect.id));
    for (const skill of ["deception", "investigation"] as const) {
      const check = await tools.ability_check.execute!({ skill, dc: 15, reason: "Inspect the testimony" }, {} as never);
      assert.ok("check" in check);
      assert.equal(check.check.effectiveFace, skill === "deception" ? 15 : undefined);
    }
  });

  it("preserves an aura renewal streak in backups and makes the thirtieth matching casting permanent", async () => {
    const { host, prepared, cast } = await preparedExplorer(["arcanists_magic_aura"]);
    const { getCampaignPlay, saveCampaignPlay } = await import("../src/db");
    const spell = "arcanists_magic_aura" as const;
    const request = { spell, explorationSpell: { target: "The brass idol", sceneConfirmed: true as const,
      influence: { spell, falseAura: { appearance: "Evocation" }, mask: "Celestial" } } };
    assert.equal(cast(request).ok, true);
    const campaignId = host.state.campaign.id;
    const play = getCampaignPlay(campaignId);
    const progress = play.progress!;
    const [first] = progress.auraRenewals!;
    saveCampaignPlay(campaignId, { ...play, progress: { ...progress, elapsedMinutes: 29 * 1440,
      auraRenewals: [{ ...first, days: 29, lastDay: 28 }] } });
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = copy.body as SessionResponse;
    const restoredPlay = getCampaignPlay(restored.state.campaign.id);
    assert.equal(restoredPlay.progress?.auraRenewals?.[0].casterId, restored.state.characters[0].id);
    assert.notEqual(restored.state.characters[0].id, prepared.id);
    assert.equal(cast(request).ok, true);
    assert.equal((await table(host.token)).play.progress.explorationSpells?.find((entry) => entry.spell === spell)?.expiresMinute, null);
    assert.deepEqual(getCampaignPlay(campaignId).progress?.auraRenewals, []);
  });

  it("moves the whole party on a successful Teleport and charges mishap damage without treating a similar area as the intended destination", async (t) => {
    const { host, observer, prepared, cast } = await preparedExplorer(["teleport", "teleportation_circle", "plane_shift", "rope_trick"]);
    const { getCampaignPlay } = await import("../src/db");
    const { campaignProgress } = await import("@dnd/shared");
    const created = await api("POST", "/api/table/characters", {
      token: observer.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const companion = created.body as Character;
    const play = getCampaignPlay(host.state.campaign.id);
    const origin = campaignProgress(play).currentAreaId;
    const destination = play.plan?.areas.find(({ id }) => id !== origin);
    assert.ok(origin && destination);
    const first = { target: destination.name, sceneConfirmed: true as const, travel: {
      spell: "teleport" as const, familiarity: "associated object" as const, companionIds: [companion.id], destinationAreaId: destination.id,
    } };
    assert.equal(cast({ spell: "teleport", explorationSpell: { ...first, travel: { ...first.travel, companionIds: ["unknown"] } } }).ok, false);
    assert.equal(cast({ spell: "teleport", explorationSpell: first }).ok, true);
    let snapshot = await table(host.token);
    assert.equal(snapshot.play.progress.currentAreaId, destination.id);
    assert.ok(snapshot.play.progress.areas.some(({ id }) => id === destination.id));
    assert.ok(!snapshot.play.progress.paths.length);

    const rolls = [0, 0, 0, 0, 0.5];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0.99);
    const mishap = cast({ spell: "teleport", explorationSpell: { ...first, target: "a vanished tower",
      travel: { ...first.travel, familiarity: "false destination", destinationAreaId: origin } } });
    assert.ok(mishap.ok && /3 force damage/.test(mishap.summary));
    snapshot = await table(host.token);
    assert.equal(snapshot.play.progress.currentAreaId, destination.id);
    assert.equal(snapshot.characters.find(({ id }) => id === prepared.id)?.hp, prepared.hp - 3);
    assert.equal(snapshot.characters.find(({ id }) => id === companion.id)?.hp, companion.hp - 3);
    assert.equal(snapshot.characters.find(({ id }) => id === prepared.id)?.slotsUsed[6], 2);

    assert.equal(cast({ spell: "teleportation_circle", explorationSpell: { target: "the guild circle", sceneConfirmed: true, componentAvailable: true,
      travel: { spell: "teleportation_circle", stayBehind: true } } }).ok, true);
    assert.equal(cast({ spell: "plane_shift", slotLevel: 8, explorationSpell: { target: "the City of Brass", sceneConfirmed: true, componentAvailable: true,
      travel: { spell: "plane_shift", plane: "Elemental Plane of Fire", companionIds: [companion.id] } } }).ok, true);
    assert.equal(cast({ spell: "rope_trick", explorationSpell: { target: "the mooring rope", sceneConfirmed: true,
      travel: { spell: "rope_trick", ropeFeet: 35 } } }).ok, true);
    assert.equal((await table(host.token)).play.progress.explorationSpells?.find(({ spell }) => spell === "rope_trick")?.travel?.spell, "rope_trick");
  });

  it("saves a Word of Recall sanctuary through backup and returns to it without walking the route", async () => {
    const { host, prepared, cast } = await preparedExplorer(["word_of_recall"], "cleric");
    const { getCampaignPlay, saveCampaignPlay } = await import("../src/db");
    const { campaignProgress } = await import("@dnd/shared");
    const recall = { target: "the Dawn Shrine", sceneConfirmed: true as const, travel: { spell: "word_of_recall" as const, mode: "return" as const } };
    const unprepared = cast({ spell: "word_of_recall", slotLevel: 7, explorationSpell: recall });
    assert.ok(unprepared.ok && /has no designated sanctuary/.test(unprepared.summary));
    assert.equal(cast({ spell: "word_of_recall", explorationSpell: { ...recall, travel: { ...recall.travel, mode: "designate" } } }).ok, true);
    const play = getCampaignPlay(host.state.campaign.id);
    const progress = campaignProgress(play);
    const origin = progress.currentAreaId;
    const destination = play.plan?.areas.find(({ id }) => id !== origin);
    assert.ok(origin && destination);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state;
    assert.deepEqual(restored.play.progress.recallSanctuaries, [{ casterId: restored.characters[0].id, target: "the Dawn Shrine", areaId: origin }]);
    assert.notEqual(restored.characters[0].id, prepared.id);

    saveCampaignPlay(host.state.campaign.id, { ...play, progress: { ...progress, currentAreaId: destination.id,
      visitedAreaIds: [...progress.visitedAreaIds, destination.id] } });
    assert.equal(cast({ spell: "word_of_recall", explorationSpell: { ...recall, target: "my sanctuary" } }).ok, true);
    assert.equal((await table(host.token)).play.progress.currentAreaId, origin);
  });

  it("switches Wind Walk forms, applies the Stealth ward to checks, and records Tree Stride crossings", async () => {
    const { host, prepared, tools, cast } = await preparedExplorer(
      ["wind_walk", "transport_via_plants", "pass_without_trace", "tree_stride", "jump"], "druid",
    );
    const { abilityModifier, skillCheckModifier } = await import("@dnd/rules-engine");
    const scene = (target: string) => ({ target, sceneConfirmed: true as const });
    assert.equal(cast({ spell: "wind_walk", explorationSpell: { ...scene("the ridge"), travel: { spell: "wind_walk" } } }).ok, true);
    let progress = (await table(host.token)).play.progress;
    const wind = progress.explorationSpells!.find(({ spell }) => spell === "wind_walk")!;
    const jump = { ...scene("Ren"), wardTargetId: prepared.id };
    assert.equal(cast({ spell: "jump", explorationSpell: jump }).ok, false);
    const changeForm = { kind: "wind-walk-form" as const, effectId: wind.id, heroIds: [prepared.id],
      form: "normal" as const, willingConfirmed: true as const };
    assert.equal(tools.activate_travel_spell.resolve(changeForm).ok, true);
    assert.equal(tools.activate_travel_spell.resolve(changeForm).ok, false);
    progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 2);
    const leap = cast({ spell: "jump", explorationSpell: jump });
    assert.ok(leap.ok && "jump" in leap);
    assert.deepEqual(leap.jump, { runningLongFeet: 3 * prepared.abilities.str,
      runningHighFeet: 3 * Math.max(0, 3 + abilityModifier(prepared.abilities.str)) });
    assert.equal(cast({ spell: "transport_via_plants", explorationSpell: { ...scene("the old oak at the mill"),
      travel: { spell: "transport_via_plants", sourcePlant: "the courtyard willow" } } }).ok, true);
    assert.equal(cast({ spell: "pass_without_trace", explorationSpell: { ...scene("cross the field quietly"),
      travel: { spell: "pass_without_trace", recipientIds: [prepared.id] } } }).ok, true);
    const check = await tools.ability_check.execute!({ skill: "stealth", dc: 12, reason: "Cross the field" }, {} as never);
    assert.ok("ok" in check && check.ok && "modifier" in check && check.modifier === skillCheckModifier(prepared, "stealth") + 10);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const copyState = (copy.body as SessionResponse).state;
    assert.deepEqual(copyState.play.progress.explorationSpells?.find(({ spell }) => spell === "wind_walk")?.normalFormIds,
      [copyState.characters[0].id]);
    assert.deepEqual(copyState.play.progress.explorationSpells?.find(({ spell }) => spell === "pass_without_trace")?.travel,
      { spell: "pass_without_trace", recipientIds: [copyState.characters[0].id] });
    assert.equal(cast({ spell: "tree_stride", explorationSpell: scene("the birch grove") }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.ok(!progress.explorationSpells?.some(({ spell }) => spell === "pass_without_trace"));
    const stride = progress.explorationSpells!.find(({ spell }) => spell === "tree_stride")!;
    const step = { kind: "tree-stride-step", revision: progress.revision, effectId: stride.id,
      fromTree: "the gate birch", toTree: "the riverside birch", distanceFeet: 400, treesConfirmed: true };
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { ...step, distanceFeet: 501 } })).status, 400);
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: step })).status, 200);
    const updated = (await table(host.token)).play.progress;
    assert.equal(updated.explorationSpells?.find(({ id }) => id === stride.id)?.treeStrideUses, 1);
  });

  it("restores permanent objects, keeps ward instructions private, and temporarily suppresses Arcane Lock", async () => {
    const { host, observer, tools, cast } = await preparedExplorer(["arcane_lock", "continual_flame", "magic_mouth", "knock", "dispel_magic"]);
    const { playerToolEvent } = await import("@dnd/shared");
    const lock = { target: "the vault door", sceneConfirmed: true as const, componentAvailable: true,
      construction: { spell: "arcane_lock" as const, authorized: ["Ren"], password: "Copper morn" } };
    assert.equal(cast({ spell: "arcane_lock", explorationSpell: { ...lock, componentAvailable: false } }).ok, false);
    const locked = cast({ spell: "arcane_lock", explorationSpell: lock });
    assert.equal(locked.ok, true);
    const redacted = playerToolEvent({ name: "cast_spell", input: { explorationSpell: lock }, result: locked });
    assert.ok(!JSON.stringify(redacted).includes("Copper morn"));
    assert.equal(cast({ spell: "continual_flame", explorationSpell: {
      target: "the brass lantern", sceneConfirmed: true, componentAvailable: true,
    } }).ok, true);
    const mouth = (target: string, repeat: boolean) => ({ target, sceneConfirmed: true as const, componentAvailable: true, ritual: true,
      construction: { spell: "magic_mouth" as const, trigger: "A silver bell rings", message: "Meet under the stars.", repeat } });
    assert.equal(cast({ spell: "magic_mouth", explorationSpell: mouth("the owl statue", false) }).ok, true);
    assert.equal(cast({ spell: "magic_mouth", explorationSpell: mouth("the fountain", true) }).ok, true);
    let progress = (await table(host.token)).play.progress;
    assert.equal(progress.activityMinutes, 22);
    const byTarget = (target: string) => progress.explorationSpells!.find((effect) => effect.target === target)!;
    const lockId = byTarget("the vault door").id;
    const statueId = byTarget("the owl statue").id;
    const fountainId = byTarget("the fountain").id;
    assert.ok(progress.explorationSpells?.every(({ expiresMinute }) => expiresMinute === null));
    const playerView = (await table(observer.token)).play.progress.explorationSpells;
    assert.ok(!JSON.stringify(playerView).includes("Copper morn"));
    assert.ok(!JSON.stringify(playerView).includes("Meet under the stars."));

    const password = { kind: "speak-arcane-lock-password" as const, effectId: lockId, withinFiveFeet: true as const };
    assert.equal(tools.activate_scene_ward.resolve({ ...password, spokenPassword: "Wrong" }).ok, false);
    assert.equal(tools.activate_scene_ward.resolve({ ...password, spokenPassword: "Copper Morn" }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.equal(byTarget("the vault door").suppressedUntilMinute, 23);
    assert.equal(cast({ spell: "knock", explorationSpell: { target: "the vault door", sceneConfirmed: true, effectId: fountainId } }).ok, false);
    assert.equal(cast({ spell: "knock", explorationSpell: { target: "the vault door", sceneConfirmed: true, effectId: lockId } }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.equal(byTarget("the vault door").suppressedUntilMinute, 32);
    assert.equal(tools.activate_scene_ward.resolve({ ...password, spokenPassword: "Copper morn" }).ok, true);
    progress = (await table(host.token)).play.progress;
    assert.equal(byTarget("the vault door").suppressedUntilMinute, 32);

    const exported = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: exported.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = restored.body as SessionResponse;
    await startSession(copy.token);
    const ribbon = await table(copy.token);
    assert.equal(ribbon.play.progress.explorationSpells?.find(({ id }) => id === lockId)?.suppressedUntilMinute, 32);
    assert.equal((await api("PATCH", "/api/table/progress", { token: copy.token, body: {
      kind: "trigger-magic-mouth", effectId: statueId, triggerConfirmed: true, revision: ribbon.play.progress.revision,
    } })).status, 200);
    assert.equal(tools.activate_scene_ward.resolve({ kind: "trigger-magic-mouth", effectId: fountainId, triggerConfirmed: true }).ok, true);
    assert.equal(tools.activate_scene_ward.resolve({ kind: "trigger-magic-mouth", effectId: fountainId, triggerConfirmed: true }).ok, true);
    const snapshot = await table(copy.token);
    assert.ok(!snapshot.play.progress.explorationSpells?.some(({ id }) => id === statueId));
    assert.ok(snapshot.messages.some(({ content }) => /Meet under the stars/.test(content)));

    assert.equal((await api("PATCH", "/api/table/progress", { token: copy.token, body: {
      kind: "advance-time", minutes: 1440, revision: snapshot.play.progress.revision,
    } })).status, 200);
    const tomorrow = (await table(copy.token)).play.progress;
    assert.ok(tomorrow.explorationSpells?.find(({ spell }) => spell === "continual_flame"));
    assert.equal(cast({ spell: "dispel_magic", explorationSpell: { target: "the vault door", sceneConfirmed: true, effectId: lockId } }).ok, true);
    assert.ok(!(await table(host.token)).play.progress.explorationSpells?.some(({ id }) => id === lockId));
  });

  it("tracks construction dimensions, material lifetimes, and a year of daily Sanctum renewals", async () => {
    const { host, prepared, cast } = await preparedExplorer([
      "creation", "fabricate", "hallucinatory_terrain", "magic_circle", "passwall", "private_sanctum", "stone_shape",
    ]);
    const { getCampaignPlay, saveCampaignPlay } = await import("../src/db");
    const { campaignProgress } = await import("@dnd/shared");
    const { SPELLS } = await import("@dnd/rules-engine");
    const { resolveExplorationCast } = await import("../src/exploration-spells");
    const scene = (target: string) => ({ target, sceneConfirmed: true as const });
    const creation = ExplorationSpellCastSchema.parse({ ...scene("a jewel-studded wooden cage"), construction: {
      spell: "creation", materials: ["plant matter", "gems"], cubeFeet: 10,
    } });
    assert.equal(cast({ spell: "creation", explorationSpell: creation }).ok, false);
    assert.equal(cast({ spell: "creation", slotLevel: 6, explorationSpell: creation }).ok, true);
    const mill = { ...scene("a stone mill"), construction: {
      spell: "fabricate" as const, rawMaterials: "the quarry blocks", mineral: true, cubes: 2,
    } };
    assert.equal(cast({ spell: "fabricate", explorationSpell: mill }).ok, false);
    assert.equal(cast({ spell: "fabricate", explorationSpell: { ...mill, construction: { ...mill.construction, cubes: 1 } } }).ok, true);
    assert.equal(cast({ spell: "stone_shape", explorationSpell: { ...scene("the rubble"), construction: {
      spell: "stone_shape", shape: "a bench", widthFeet: 5, hinges: 0,
    } } }).ok, true);
    assert.equal(cast({ spell: "creation", explorationSpell: { ...scene("a chair"), construction: {
      spell: "creation", materials: ["gems", "adamantine or mithral"], cubeFeet: 4,
    } } }).ok, true);
    const afterCraft = (await table(host.token)).play.progress;
    assert.equal(afterCraft.activityMinutes, 12);
    assert.equal(afterCraft.explorationSpells?.length, 1);
    assert.equal(afterCraft.explorationSpells?.[0].expiresMinute, 13);
    assert.equal(cast({ spell: "hallucinatory_terrain", slotLevel: 7, explorationSpell: { ...scene("the orchard"), construction: {
      spell: "hallucinatory_terrain", appearance: "a shallow pond",
    } } }).ok, true);
    assert.equal(cast({ spell: "magic_circle", slotLevel: 4, explorationSpell: { ...scene("the cellar floor"), componentAvailable: true, construction: {
      spell: "magic_circle", creatureTypes: ["fey", "fiend"], reversed: true,
    } } }).ok, true);
    assert.equal(cast({ spell: "passwall", explorationSpell: { ...scene("the plaster wall"), construction: {
      spell: "passwall", material: "plaster", widthFeet: 5, heightFeet: 8, depthFeet: 20,
    } } }).ok, true);
    const current = (await table(host.token)).play.progress;
    const timed = (spell: string) => current.explorationSpells!.find((effect) => effect.spell === spell)!;
    assert.equal(timed("magic_circle").expiresMinute! - current.activityMinutes!, 120);
    assert.equal(timed("passwall").expiresMinute! - current.activityMinutes!, 60);
    assert.ok(timed("hallucinatory_terrain").checkDc);

    const sanctum = { ...scene("the map room"), construction: {
      spell: "private_sanctum" as const, cubeFeet: 200, protections: ["teleportation" as const, "sensors" as const],
    } };
    assert.equal(cast({ spell: "private_sanctum", slotLevel: 5, explorationSpell: {
      ...sanctum, construction: { ...sanctum.construction, cubeFeet: 201 },
    } }).ok, false);
    assert.equal(cast({ spell: "private_sanctum", explorationSpell: sanctum, slotLevel: 5 }).ok, true);
    let play = getCampaignPlay(host.state.campaign.id);
    function recast(day: number) {
      const progress = { ...campaignProgress(play), elapsedMinutes: day * 1440 + 100, activityMinutes: 0 };
      const result = resolveExplorationCast({ ...play, progress }, prepared, SPELLS.private_sanctum, sanctum, 5);
      assert.ok(result.ok);
      play = { ...play, progress: result.progress };
      return result;
    }
    assert.equal(recast(0).sanctumDays, 1);
    assert.equal(recast(1).sanctumDays, 2);
    assert.equal(recast(3).sanctumDays, 1);
    for (let day = 4; day < 367; day++) recast(day);
    const permanent = recast(367);
    assert.equal(permanent.sanctumDays, 365);
    assert.equal(permanent.effect?.expiresMinute, null);
    assert.deepEqual(permanent.progress.sanctumRenewals, []);
    saveCampaignPlay(host.state.campaign.id, play);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const copy = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    const restored = (copy.body as SessionResponse).state.play.progress.explorationSpells?.find(({ spell }) => spell === "private_sanctum");
    assert.equal(restored?.expiresMinute, null);
  });

  it("enforces exploration spell options and preserves sensor moves, wards, and private divination outcomes", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A sealed observatory", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { updateCharacter } = await import("../src/db");
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const { playerToolEvent } = await import("@dnd/shared");
    const { recoverLongRestSupplies } = await import("@dnd/rules-engine");
    const addCaster = async (name: string, className: "cleric" | "wizard", spells: string[]) => {
      const joined = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const result = await api("POST", "/api/table/characters", {
        token: joined.token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(result.status, 200);
      const { character } = awardXp(result.body as Character, 100000);
      updateCharacter(character);
      assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
        token: joined.token, body: { spells },
      })).status, 200);
      const state = await table(joined.token);
      const tools = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, character.id));
      return { character, tools, cast: tools.cast_spell.resolve };
    };
    const cleric = await addCaster("Ada", "cleric", [
      "commune", "divination", "detect_evil_and_good", "create_or_destroy_water", "legend_lore",
    ]);
    const wizard = await addCaster("Ren", "wizard", ["sending", "arcane_eye", "detect_thoughts", "disguise_self", "true_seeing"]);
    const scene = (target: string) => ({ target, sceneConfirmed: true as const });
    const expectPrivate = (result: object, field: string, value: unknown) => {
      assert.ok(field in result);
      assert.deepEqual((result as Record<string, unknown>)[field], value);
      assert.ok(!Object.hasOwn(playerToolEvent({ name: "cast_spell", input: {}, result }).result as object, field));
    };
    t.mock.method(Math, "random", () => 0);

    const communion = { ...scene("the Watcher"), ritual: true, questions: ["Is the observatory occupied?"] };
    assert.equal(cleric.cast({ spell: "commune", explorationSpell: { ...communion, questions: ["A?", "B?", "C?", "D?"] } }).ok, false);
    assert.ok(!("communeSilent" in cleric.cast({ spell: "commune", explorationSpell: communion })));
    expectPrivate(cleric.cast({ spell: "commune", explorationSpell: communion }), "communeSilent", true);
    const omen = { ...scene("entering the observatory tomorrow"), ritual: true, componentAvailable: true, questions: ["What lies ahead?"] };
    assert.ok(!("divinationReading" in cleric.cast({ spell: "divination", explorationSpell: omen })));
    expectPrivate(cleric.cast({ spell: "divination", explorationSpell: omen }), "divinationReading", "A broken key.");
    const rested = recoverLongRestSupplies((await table(host.token)).characters.find(({ name }) => name === "Ada")!);
    assert.equal(rested.supplies?.communeCasts, undefined);
    assert.equal(rested.supplies?.divinationCasts, undefined);

    assert.equal(cleric.cast({ spell: "legend_lore", explorationSpell: scene("the bronze telescope") }).ok, false);
    assert.equal(cleric.cast({ spell: "legend_lore", explorationSpell: { ...scene("the bronze telescope"), componentAvailable: true } }).ok, true);
    const water = { ...scene("the open cistern"), water: { mode: "create" as const, gallons: 20 } };
    assert.equal(cleric.cast({ spell: "create_or_destroy_water", explorationSpell: water }).ok, false);
    const filled = cleric.cast({ spell: "create_or_destroy_water", slotLevel: 2, explorationSpell: water });
    assert.ok(filled.ok && /20 gallons/.test(filled.summary));
    assert.equal(cleric.cast({ spell: "detect_evil_and_good", explorationSpell: scene("the vault") }).ok, true);

    const sending = { ...scene("the lighthouse keeper"), sending: { message: "Light the beacon at dusk.", otherPlane: true } };
    assert.equal(ExplorationSpellCastSchema.safeParse({ ...sending,
      sending: { ...sending.sending, message: Array(26).fill("word").join(" ") } }).success, false);
    expectPrivate(wizard.cast({ spell: "sending", explorationSpell: sending }), "sendingDelivered", false);
    expectPrivate(wizard.cast({ spell: "sending", explorationSpell: { ...sending, sending: { ...sending.sending, otherPlane: false } } }),
      "sendingDelivered", true);

    assert.equal(wizard.cast({ spell: "disguise_self", explorationSpell: scene("a courier in a green cloak") }).ok, true);
    const reading = wizard.cast({ spell: "detect_thoughts", explorationSpell: { ...scene("the doorkeeper"), thoughtFocus: "surface" } });
    assert.ok(reading.ok);
    const detective = (await table(host.token)).play.progress.explorationSpells?.find(({ spell }) => spell === "detect_thoughts");
    assert.ok(detective?.checkDc);
    const probe = wizard.tools.probe_detect_thoughts.resolve;
    const probing = { effectId: detective.id, sceneConfirmed: true as const };
    const failedSave = probe({ ...probing, wisdomSaveModifier: 0 });
    assert.ok(failedSave.ok && "ended" in failedSave && failedSave.ended === false);
    assert.ok(!cleric.tools.probe_detect_thoughts.resolve({ ...probing, wisdomSaveModifier: 20 }).ok);
    const successfulSave = probe({ ...probing, wisdomSaveModifier: 20 });
    assert.ok(successfulSave.ok && "ended" in successfulSave && successfulSave.ended === true);
    assert.equal(probe({ ...probing, wisdomSaveModifier: 20 }).ok, false);

    const sight = { ...scene("Ren"), wardTargetId: wizard.character.id };
    assert.equal(wizard.cast({ spell: "true_seeing", explorationSpell: sight }).ok, false);
    assert.equal(wizard.cast({ spell: "true_seeing", explorationSpell: { ...sight, componentAvailable: true } }).ok, true);
    assert.equal(wizard.cast({ spell: "arcane_eye", explorationSpell: scene("the lintel") }).ok, true);
    const journal = (await table(host.token)).play.progress;
    const eye = journal.explorationSpells?.find(({ spell }) => spell === "arcane_eye");
    assert.ok(eye);
    const move = { kind: "move-arcane-eye", revision: journal.revision, effectId: eye.id, destination: "the far window", pathConfirmed: true };
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { ...move, feet: 31 } })).status, 400);
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { ...move, feet: 15 } })).status, 200);
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: { ...move, feet: 15 } })).status, 409);
    const follow = { effectId: eye.id, destination: "the window ledge", feet: 5, pathConfirmed: true as const };
    assert.equal(cleric.tools.move_arcane_eye.resolve(follow).ok, false);
    assert.equal(wizard.tools.move_arcane_eye.resolve(follow).ok, true);
    const afterMove = await table(host.token);
    assert.deepEqual(afterMove.characters.find(({ name }) => name === "Ren")?.slotsUsed, [1, 1, 2, 1, 0, 1]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = (restored.body as SessionResponse).state;
    const restoredEye = copy.play.progress.explorationSpells?.find(({ spell }) => spell === "arcane_eye");
    assert.equal(restoredEye?.target, "the window ledge");
    assert.equal(restoredEye?.expiresMinute, eye.expiresMinute);
    assert.equal(copy.play.progress.explorationSpells?.find(({ spell }) => spell === "true_seeing")?.wardTargetId,
      copy.characters.find(({ name }) => name === "Ren")?.id);
  });

  it("restores a hero ward and carries it into a structured encounter", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A watchtower", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const owner = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token: owner.token, body: { name: "Ada", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const { updateCharacter } = await import("../src/db");
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const { character } = awardXp(created.body as Character, 355000);
    updateCharacter(character);
    assert.equal((await api("POST", `/api/table/characters/${character.id}/prepared-spells`, {
      token: owner.token, body: { spells: ["mind_blank", "foresight"] },
    })).status, 200);
    const state = await table(owner.token);
    const cast = buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, character.id)).cast_spell.resolve;
    const explorationSpell = { target: "Ada", sceneConfirmed: true as const, wardTargetId: character.id };
    assert.equal(cast({ spell: "mind_blank", explorationSpell: { ...explorationSpell, wardTargetId: "unknown" } }).ok, false);
    assert.equal(cast({ spell: "mind_blank", explorationSpell }).ok, true);
    assert.equal(cast({ spell: "foresight", explorationSpell }).ok, true);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    const copy = restored.body as SessionResponse;
    const [hero] = copy.state.characters;
    assert.notEqual(hero.id, character.id);
    assert.deepEqual(copy.state.play.progress.explorationSpells?.map(({ wardTargetId }) => wardTargetId), [hero.id, hero.id]);
    await startSession(copy.token);
    const started = await api("POST", "/api/table/combat/start", { token: copy.token, body: {
      monsters: [{ kind: "goblin", count: 1 }], surprise: { heroIds: [hero.id], monsterIndices: [] },
    } });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const fighter = (await table(copy.token)).combat?.combatants.find(({ id }) => id === hero.id);
    assert.ok(fighter);
    assert.equal(fighter.surprised, undefined);
    assert.deepEqual(fighter.timedEffects?.map(({ spell }) => spell), ["mind_blank", "foresight"]);
  });

  it("tracks divinations and senses while keeping Augury's random reading private", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A vault on a river island", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { updateCharacter } = await import("../src/db");
    const { buildTools } = await import("../src/tools");
    const { createToolContext } = await import("../src/tool-context");
    const { playerToolEvent } = await import("@dnd/shared");
    const addCaster = async (name: string, className: "wizard" | "cleric", spells: string[]) => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", {
        token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(created.status, 200);
      const { character } = awardXp(created.body as Character, 100000);
      updateCharacter(character);
      const prepared = await api("POST", `/api/table/characters/${character.id}/prepared-spells`, { token, body: { spells } });
      assert.equal(prepared.status, 200);
      const state = await table(token);
      return buildTools(createToolContext(state.campaign, state.players, state.characters, state.me, character.id)).cast_spell.resolve;
    };
    const cleric = await addCaster("Ada", "cleric", [
      "augury", "find_traps", "locate_object", "clairvoyance", "tongues", "locate_creature", "find_the_path",
    ]);
    const wizard = await addCaster("Ren", "wizard", ["knock", "nondetection"]);
    const augury = { spell: "augury" as const, explorationSpell: { target: "opening the vault now", ritual: true, componentAvailable: true } };
    t.mock.method(Math, "random", () => 0);
    const first = cleric(augury);
    assert.ok(first.ok && !("auguryReading" in first));
    const second = cleric(augury);
    assert.ok(second.ok && "auguryReading" in second && second.auguryReading === "weal");
    assert.ok(!Object.hasOwn(playerToolEvent({ name: "cast_spell", input: augury, result: second }).result as object, "auguryReading"));

    const scene = (target: string) => ({ target, sceneConfirmed: true as const });
    assert.equal(cleric({ spell: "find_traps", explorationSpell: scene("the vault entrance") }).ok, true);
    assert.equal(wizard({ spell: "knock", explorationSpell: scene("the vault door") }).ok, true);
    assert.equal(cleric({ spell: "locate_object", explorationSpell: scene("the vault key") }).ok, true);
    const sensor = { spell: "clairvoyance" as const, explorationSpell: { ...scene("the far side of the door"), componentAvailable: true } };
    assert.equal(cleric(sensor).ok, false);
    assert.equal(cleric({ ...sensor, explorationSpell: { ...sensor.explorationSpell, sense: "seeing", ritual: true } }).ok, false);
    assert.equal(cleric({ ...sensor, explorationSpell: { ...sensor.explorationSpell, sense: "seeing" } }).ok, true);
    let snapshot = await table(host.token);
    const progress = snapshot.play.progress;
    assert.equal(progress.activityMinutes, 32);
    assert.deepEqual(progress.explorationSpells?.map(({ spell, sense }) => [spell, sense]), [["clairvoyance", "seeing"]]);
    const effectId = progress.explorationSpells![0].id;
    assert.equal((await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "switch-clairvoyance-sense", revision: progress.revision, effectId, sense: "hearing",
    } })).status, 200);
    snapshot = await table(host.token);
    assert.equal(snapshot.play.progress.explorationSpells?.[0].sense, "hearing");
    assert.equal(snapshot.play.progress.explorationSpells?.[0].expiresMinute, progress.explorationSpells![0].expiresMinute);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.equal((imported.body as SessionResponse).state.play.progress.explorationSpells?.[0].sense, "hearing");
    assert.equal(cleric({ spell: "locate_creature", explorationSpell: scene("the ferryman") }).ok, true);
    assert.equal(cleric({ spell: "find_the_path", explorationSpell: { ...scene("the island vault"), componentAvailable: true } }).ok, true);
    assert.equal(cleric({ spell: "tongues", explorationSpell: scene("Ada") }).ok, true);
    assert.equal(wizard({ spell: "nondetection", explorationSpell: scene("Ren") }).ok, false);
    assert.equal(wizard({ spell: "nondetection", explorationSpell: { ...scene("Ren"), componentAvailable: true } }).ok, true);
    snapshot = await table(host.token);
    assert.deepEqual(snapshot.play.progress.explorationSpells?.map(({ spell }) => spell), ["find_the_path", "tongues", "nondetection"]);
    assert.equal(snapshot.characters.find(({ name }) => name === "Ada")?.supplies?.auguryCasts, 2);
  });

  it("uses the Life Domain spells and scene magic through combat, exploration, and backups", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A chapel at a ford", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "cleric" | "fighter") => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      return { token, character: created.body as Character };
    };
    const priest = await join("Alba", "cleric");
    const patient = await join("Mira", "fighter");
    const { updateCharacter, saveCombat } = await import("../src/db");
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const { character } = awardXp(priest.character, 225000);
    const corpse: Character = { ...patient.character, hp: 0, life: { status: "dead" } };
    updateCharacter({ ...character, divineDomain: "life" });
    updateCharacter({ ...corpse, supplies: { ...characterSupplies(corpse), exhaustion: 2 } });
    const prepare = await api("POST", `/api/table/characters/${character.id}/prepared-spells`, { token: priest.token,
      body: { spells: ["resurrection", "true_resurrection", "speak_with_dead", "remove_curse", "greater_restoration", "dispel_magic", "water_walk"] } });
    assert.equal(prepare.status, 200);
    const initial = await table(priest.token);
    const initiative = [0.99, 0.5, 0];
    const combat = startCombat({ characters: initial.characters, monsters: [{ kind: "ogre", count: 1 }],
      rng: () => initiative.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    const action = (body: object) => api("POST", "/api/table/combat/actions", {
      token: priest.token, body: { ...body, turnId: combatTurn(combat).id },
    });
    const revivify = { kind: "revivify", targetId: corpse.id, revival: { minutesSinceDeath: 2, confirmed: true } };
    assert.equal((await action(revivify)).status, 409);
    assert.equal((await action({ ...revivify, revival: { minutesSinceDeath: 1, confirmed: true } })).status, 200);
    assert.equal((await table(priest.token)).characters.find(({ id }) => id === corpse.id)?.hp, 1);

    const currentCombat = (await table(priest.token)).combat!;
    assert.equal(currentCombat.combatants.find(actor => actor.id === corpse.id)?.exhaustion, 1);
    saveCombat(host.state.campaign.id, { ...currentCombat, turn: { ...combatTurn(currentCombat), action: null } });
    const reliefSpell = { kind: "spell", spell: "greater_restoration", slotLevel: 6, targetId: corpse.id, greaterRestoration: "exhaustion" };
    assert.equal((await action(reliefSpell)).status, 409);
    const restoredPatient = await action({ ...reliefSpell, componentsConfirmed: true });
    assert.equal(restoredPatient.status, 200, JSON.stringify(restoredPatient.body));
    const recovered = await table(priest.token);
    assert.equal(recovered.characters.find(hero => hero.id === corpse.id)?.supplies?.exhaustion, undefined);
    saveCombat(host.state.campaign.id, { ...recovered.combat!, turn: { ...combatTurn(recovered.combat!), action: null } });
    assert.equal((await action({ kind: "spell", spell: "freedom_of_movement", targetId: corpse.id })).status, 200);
    const afterFreedom = (await table(priest.token)).combat!;
    assert.ok(afterFreedom.combatants.find(({ id }) => id === corpse.id)?.timedEffects?.some(({ spell }) => spell === "freedom_of_movement"));
    saveCombat(host.state.campaign.id, { ...afterFreedom, turn: { ...combatTurn(afterFreedom), action: null } });
    assert.equal((await action({ kind: "spiritual-weapon", moving: false })).status, 200);
    const combatBackup = await api("GET", "/api/table/export", { token: host.token });
    const restored = await api("POST", "/api/campaigns/import", { body: combatBackup.body });
    assert.equal(restored.status, 201, JSON.stringify(restored.body));
    assert.ok((restored.body as SessionResponse).state.combat?.combatants.some(({ spiritualWeapon }) => spiritualWeapon));

    saveCombat(host.state.campaign.id, null);
    updateCharacter(corpse);
    const state = await table(priest.token);
    const ctx = createToolContext(state.campaign, state.players, state.characters, state.me, character.id);
    const cast = buildTools(ctx).cast_spell.resolve;
    const startMinute = state.play.progress.activityMinutes ?? 0;
    assert.equal(cast({ spell: "raise_dead", targetId: corpse.id, revival: { minutesSinceDeath: 14401, confirmed: true } }).ok, false);
    assert.equal(cast({ spell: "raise_dead", targetId: corpse.id, revival: { minutesSinceDeath: 14400, confirmed: true } }).ok, true);
    let after = await table(priest.token);
    assert.equal(after.play.progress.activityMinutes, startMinute + 60);
    assert.equal(after.characters.find(({ id }) => id === corpse.id)?.supplies?.resurrectionPenalty, 4);
    const repeatRevival = async (spell: "resurrection" | "true_resurrection") => {
      updateCharacter(corpse);
      const snapshot = await table(priest.token);
      const context = createToolContext(snapshot.campaign, snapshot.players, snapshot.characters, snapshot.me, character.id);
      assert.equal(buildTools(context).cast_spell.resolve({ spell, targetId: corpse.id,
        revival: { minutesSinceDeath: 60000, confirmed: true } }).ok, true);
      return (await table(priest.token)).characters.find(({ id }) => id === corpse.id);
    };
    assert.equal((await repeatRevival("resurrection"))?.hp, corpse.maxHp);
    assert.equal((await repeatRevival("true_resurrection"))?.supplies?.resurrectionPenalty, undefined);

    assert.equal(cast({ spell: "speak_with_dead", explorationSpell: { target: "a dead guard", sceneConfirmed: true } }).ok, false);
    assert.equal(cast({ spell: "speak_with_dead", explorationSpell: {
      target: "a dead guard", sceneConfirmed: true, questions: ["Who held the key?"],
    } }).ok, true);
    assert.equal(cast({ spell: "remove_curse", explorationSpell: { target: "a cursed book", sceneConfirmed: true } }).ok, true);
    assert.equal(cast({ spell: "greater_restoration", explorationSpell: {
      target: "Mira's curse", sceneConfirmed: true, componentAvailable: true,
    } }).ok, true);
    assert.equal(cast({ spell: "water_walk", explorationSpell: { target: "the ford", ritual: true, recipients: ["Alba"] } }).ok, true);
    after = await table(priest.token);
    const effect = after.play.progress.explorationSpells?.find(({ spell }) => spell === "water_walk")!;
    const dispelled = cast({ spell: "dispel_magic", slotLevel: 4, explorationSpell: {
      target: "the ford", effectId: effect.id, sceneConfirmed: true,
    } });
    assert.ok(dispelled.ok && /Water Walk ends/.test(dispelled.summary));
    assert.equal((await table(priest.token)).play.progress.explorationSpells?.length, 0);
    const healer = (await table(priest.token)).characters.find(hero => hero.id === character.id)!;
    updateCharacter({ ...healer, supplies: { ...characterSupplies(healer), exhaustion: 1 } });
    const relief = { target: healer.name, sceneConfirmed: true, reduceExhaustionId: healer.id } as const;
    assert.equal(cast({ spell: "greater_restoration", slotLevel: 8, explorationSpell: relief }).ok, false);
    const restoredSelf = cast({ spell: "greater_restoration", slotLevel: 8, explorationSpell: { ...relief, componentAvailable: true } });
    assert.equal(restoredSelf.ok, true, JSON.stringify(restoredSelf));
    const refreshed = (await table(priest.token)).characters.find(hero => hero.id === character.id)!;
    assert.equal(refreshed.supplies?.exhaustion, undefined);
    assert.equal(refreshed.slotsUsed[7], (healer.slotsUsed[7] ?? 0) + 1);
  });

  it("records higher-level rituals, validates their targets, and restores their effects from a backup", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A flooded woodland", tone: "heroic" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { updateCharacter } = await import("../src/db");
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const addCaster = async (name: string, className: "wizard" | "druid" | "cleric", spells: string[]) => {
      const { token } = (await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      })).body as SessionResponse;
      const created = await api("POST", "/api/table/characters", { token, body: { name, className, ancestry: "Human" } });
      assert.equal(created.status, 200);
      const { character } = awardXp(created.body as Character, 48000);
      updateCharacter(character);
      const prepared = await api("POST", `/api/table/characters/${character.id}/prepared-spells`, { token, body: { spells } });
      assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
      const state = await table(token);
      const context = createToolContext(state.campaign, state.players, state.characters, state.me, character.id);
      return { id: character.id, cast: buildTools(context).cast_spell };
    };
    const wizard = await addCaster("Mira", "wizard", ["gentle_repose", "phantom_steed", "telepathic_bond", "tiny_hut", "water_breathing"]);
    const druid = await addCaster("Rowan", "druid", ["animal_messenger", "commune_with_nature", "locate_animals_or_plants", "water_walk"]);
    const cleric = await addCaster("Alba", "cleric", ["meld_into_stone"]);
    const send = { spell: "animal_messenger" as const, slotLevel: 3, explorationSpell: {
      target: "a blue jay", messenger: { destination: "the mill", recipient: "the miller in a blue coat", message: "Wait by the gate." },
    } };
    const before = await table(host.token);
    const startMinute = before.play.progress.elapsedMinutes + (before.play.progress.activityMinutes ?? 0);
    assert.equal(druid.cast.resolve({ ...send, explorationSpell: { target: "a blue jay" } }).ok, false);
    assert.equal(ExplorationSpellCastSchema.safeParse({
      ...send.explorationSpell, messenger: { ...send.explorationSpell.messenger, message: Array(26).fill("word").join(" ") },
    }).success, false);
    assert.equal(druid.cast.resolve(send).ok, true);
    assert.equal(druid.cast.resolve({ spell: "commune_with_nature", explorationSpell: { target: "safe waterways", ritual: true } }).ok, true);
    assert.equal(druid.cast.resolve({ spell: "locate_animals_or_plants", explorationSpell: { target: "willow", ritual: true } }).ok, true);
    const bond = { spell: "telepathic_bond" as const, explorationSpell: { target: "scouting", ritual: true, recipients: ["Mira", "Rowan"] } };
    assert.equal(wizard.cast.resolve({ ...bond, explorationSpell: { ...bond.explorationSpell, recipients: ["Mira", "mira"] } }).ok, false);
    assert.equal(wizard.cast.resolve({ ...bond, explorationSpell: {
      ...bond.explorationSpell, recipients: Array.from({ length: 9 }, (_, i) => `Scout ${i}`),
    } }).ok, false);
    assert.equal(wizard.cast.resolve(bond).ok, true);
    const repose = { spell: "gentle_repose" as const, explorationSpell: { target: "the scout's remains", ritual: true } };
    assert.equal(wizard.cast.resolve(repose).ok, false);
    assert.equal(wizard.cast.resolve({ ...repose, explorationSpell: { ...repose.explorationSpell, componentAvailable: true } }).ok, true);
    assert.equal(wizard.cast.resolve({ spell: "tiny_hut", explorationSpell: { target: "the clearing", ritual: true } }).ok, true);
    assert.equal(wizard.cast.resolve({ spell: "phantom_steed", explorationSpell: { target: "a mount for Mira", ritual: true } }).ok, true);
    assert.equal(wizard.cast.resolve({ spell: "water_breathing", explorationSpell: { target: "the ford", recipients: ["Mira"] } }).ok, true);
    assert.equal(druid.cast.resolve({ spell: "water_walk", explorationSpell: { target: "the ford", recipients: ["Rowan"], ritual: true } }).ok, true);
    assert.equal(cleric.cast.resolve({ spell: "meld_into_stone", explorationSpell: { target: "the boulder", ritual: true } }).ok, true);

    const current = await table(host.token);
    const { progress } = current.play;
    assert.equal(progress.elapsedMinutes + (progress.activityMinutes ?? 0) - startMinute, 83);
    assert.equal(current.characters.find(({ id }) => id === druid.id)?.slotsUsed[2], 1);
    assert.equal(current.characters.find(({ id }) => id === wizard.id)?.slotsUsed[2], 1);
    assert.equal(progress.explorationSpells?.length, 8);
    const effects = new Map(progress.explorationSpells?.map((effect) => [effect.spell, effect]));
    assert.equal(effects.get("animal_messenger")?.expiresMinute, startMinute + 4320);
    assert.equal(effects.get("animal_messenger")?.slotLevel, 3);
    assert.deepEqual(effects.get("animal_messenger")?.messenger, send.explorationSpell.messenger);
    assert.deepEqual(effects.get("telepathic_bond")?.recipients, ["Mira", "Rowan"]);
    assert.equal(effects.get("tiny_hut")?.areaId, progress.currentAreaId);
    assert.equal(effects.get("meld_into_stone")?.areaId, progress.currentAreaId);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = (imported.body as SessionResponse).state.play.progress.explorationSpells;
    assert.deepEqual(restored?.find(({ spell }) => spell === "animal_messenger")?.messenger, send.explorationSpell.messenger);
    assert.deepEqual(restored?.find(({ spell }) => spell === "telepathic_bond")?.recipients, ["Mira", "Rowan"]);

    const advanced = await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", minutes: 60, revision: progress.revision } });
    assert.equal(advanced.status, 200);
    const active = (await table(host.token)).play.progress.explorationSpells?.map(({ spell }) => spell);
    assert.deepEqual(active, ["animal_messenger", "gentle_repose", "tiny_hut", "water_breathing", "meld_into_stone"]);
  });

  it("tracks ritual time, spell slots, concentration, and active exploration spells across a backup", async (t) => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "An inn by the road", tone: "eerie", length: "short" },
    })).body as SessionResponse;
    await startSession(host.token);
    const { token } = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Mira" },
    })).body as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Mira", className: "wizard", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    const wizard = (created.body as Character);
    const { id } = wizard;
    const { updateCharacter } = await import("../src/db");
    updateCharacter({ ...wizard, abilities: { ...wizard.abilities, int: 18 } });
    const prepared = await api("POST", `/api/table/characters/${id}/prepared-spells`, {
      token, body: { spells: ["detect_magic", "identify", "floating_disk"], additions: ["alarm"] },
    });
    assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
    const state = await table(token);
    const { createToolContext } = await import("../src/tool-context");
    const { buildTools } = await import("../src/tools");
    const ctx = createToolContext(state.campaign, state.players, state.characters, state.me, id);
    const tools = buildTools(ctx, undefined, false, { freePlayCasterIds: [id] });
    const cast = tools.cast_spell.resolve;
    const detect = { casterId: id, spell: "detect_magic" as const, explorationSpell: { target: "the cellar" } };
    assert.equal(cast({ ...detect, slotLevel: 1, explorationSpell: { ...detect.explorationSpell, ritual: true } }).ok, false);
    assert.equal(cast(detect).ok, true);
    let current = await table(token);
    assert.deepEqual(current.characters[0].slotsUsed, [1]);
    assert.equal(current.play.progress.explorationSpells?.[0].expiresMinute, 10);

    t.mock.method(Math, "random", () => 0);
    const hit = await tools.apply_damage.execute!({ targetId: id, amount: 1, reason: "A falling slate" },
      { toolCallId: "exploration-concentration", messages: [], context: {} });
    assert.ok("ok" in hit && hit.ok);
    assert.equal((await table(token)).play.progress.explorationSpells?.length, 0);

    const identify = { casterId: id, spell: "identify" as const, explorationSpell: { ritual: true, target: "the silver key" } };
    assert.equal(cast({
      casterId: id, spell: "alarm", explorationSpell: { target: "the cellar door", alarm: { mode: "mental" } },
    }).ok, false);
    assert.equal(cast(identify).ok, false);
    assert.equal(cast({ ...identify, explorationSpell: { ...identify.explorationSpell, componentAvailable: true } }).ok, true);
    assert.equal(cast({
      casterId: id, spell: "alarm", explorationSpell: { ritual: true, target: "the cellar door", alarm: { mode: "mental" } },
    }).ok, true);
    assert.equal(cast({ casterId: id, spell: "floating_disk", explorationSpell: { target: "the chest", loadPounds: 500 } }).ok, true);
    current = await table(token);
    assert.deepEqual(current.characters[0].slotsUsed, [2]);
    assert.equal(current.play.progress.activityMinutes, 22);
    assert.equal(current.play.progress.explorationSpells?.find(({ spell }) => spell === "alarm")?.expiresMinute, 502);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const restored = (imported.body as SessionResponse).state;
    assert.ok(restored.play.progress.explorationSpells?.every(({ casterId }) => casterId === restored.characters[0].id && casterId !== id));
    assert.ok(restored.characters[0].supplies?.spellbook?.includes("alarm"));
    assert.ok(!restored.characters[0].preparedSpells.includes("alarm"));

    const advanced = await api("PATCH", "/api/table/progress", { token: host.token,
      body: { kind: "advance-time", minutes: 60, revision: current.play.progress.revision } });
    assert.equal(advanced.status, 200);
    current = await table(token);
    assert.deepEqual(current.play.progress.explorationSpells?.map(({ spell }) => spell), ["alarm"]);
    const end = await api("PATCH", "/api/table/progress", { token: host.token, body: {
      kind: "end-exploration-spell", effectId: current.play.progress.explorationSpells![0].id, revision: current.play.progress.revision,
    } });
    assert.equal(end.status, 200);
    assert.equal((await table(token)).play.progress.explorationSpells?.length, 0);
  });

  it("resolves prepared exploration, uses rewards, and preserves outcomes and gear through a pause and restore", async (t) => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A flooded village", tone: "hopeful", length: "short" },
    });
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const joined = await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    });
    const player = joined.body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const update = (body: unknown, token = host.token) => api("PATCH", "/api/table/progress", { token, body });
    const use = (body: unknown) => api("POST", `/api/table/characters/${hero.id}/supplies`, { token: player.token, body });
    const pause = (status: "active" | "paused") => api("PATCH", "/api/table/session", { token: host.token, body: { status } });
    const potion = { kind: "exploration", entry: "reward", index: 0, revision: 0, potionRecipientId: hero.id };
    const clueText = host.state.plan!.mainStory.milestones[1].clue!.revelation;
    const clue = { kind: "exploration", entry: "clue", index: 1, revision: 0 };
    assert.equal(JSON.stringify(player.state).includes(clueText), false);
    assert.equal((await update(clue)).status, 409);
    assert.equal((await update(potion, player.token)).status, 403);
    assert.equal((await update(potion)).status, 200);
    assert.equal((await update(potion)).status, 409);
    assert.equal((await update({ kind: "travel", areaId: "marsh", minutes: 30, revision: 1 })).status, 200);
    assert.equal((await update({ kind: "travel", areaId: "watch", minutes: 10, revision: 2 })).status, 200);
    assert.equal((await update({
      kind: "exploration", entry: "reward", index: 1, revision: 3,
      gearReward: { item: "rapier", recipientId: hero.id },
    })).status, 200);
    assert.equal((await use({ kind: "equip", slot: "armor", item: "rapier", revision: 2 })).status, 409);
    const equipped = await use({ kind: "equip", slot: "weapon", item: "rapier", revision: 2 });
    assert.equal(equipped.status, 200);
    assert.equal((equipped.body as Character).supplies?.equipment?.weapon, "rapier");
    assert.equal((await update({ kind: "travel", areaId: "marsh", revision: 4 })).status, 200);
    assert.equal((await update({ kind: "travel", areaId: "bell", revision: 5 })).status, 200);
    assert.equal((await update({ ...clue, revision: 6 })).status, 200);
    assert.equal((await api("PATCH", "/api/table/difficulty", { token: host.token, body: { difficulty: "story" } })).status, 200);
    t.mock.method(Math, "random", () => 0.2);
    assert.equal((await update({
      kind: "exploration", entry: "trap", index: 0, revision: 7, note: "The gate drops; the upper landing is still open.",
      hazard: { targetId: hero.id, dexteritySaveDc: 15, damageDice: 3 },
    })).status, 200);
    const wounded = await table(player.token);
    assert.equal(wounded.characters[0].hp, hero.hp - 6);
    assert.equal(wounded.play.progress.elapsedMinutes, 40);
    assert.equal(wounded.play.progress.exploration[2].text, clueText);
    assert.equal(wounded.messages.at(-1)?.toolEvents[0].name, "trap_save");
    assert.match(wounded.messages.at(-1)?.content ?? "", /DC 13 Dexterity save/);

    const drink = { kind: "drink-potion", revision: 3 };
    assert.equal((await pause("paused")).status, 200);
    assert.equal((await use(drink)).status, 409);
    const paused = await table(player.token);
    const hostProgress = (await table(host.token)).play.progress;
    assert.deepEqual(hostProgress.storyStages, [null, "discovery"]);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    assert.deepEqual(restored.play.progress, hostProgress);
    assert.deepEqual(restored.play.session.recaps, paused.play.session.recaps);
    assert.deepEqual(restored.characters[0].supplies, paused.characters[0].supplies);
    assert.equal((await pause("active")).status, 200);
    const drank = await use(drink);
    assert.equal(drank.status, 200);
    assert.equal((drank.body as Character).hp, hero.hp - 2);
    assert.equal((await use(drink)).status, 409);
    const rested = await use({ kind: "short-rest", revision: 4, hitDice: 1 });
    assert.equal(rested.status, 200);
    assert.equal((rested.body as Character).hp, hero.hp);
    assert.equal((rested.body as Character).supplies?.hitDiceSpent, 1);
  });

  it("restrains without damage and remaps net ownership when restoring an encounter", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "The arena", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name: "Pip" } })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", { token: player.token,
      body: { name: "Pip", className: "fighter", ancestry: "Human" } })).body as Character;
    const { saveCombat, updateCharacter } = await import("../src/db");
    hero.supplies!.equipment = { weapon: "net", armor: null, items: ["net"] };
    updateCharacter(hero);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.85);
    const attack = { kind: "attack", turnId: combatTurn(combat).id, targetId: combat.combatants[1].id };
    const act = () => api("POST", "/api/table/combat/actions", { token: player.token, body: attack });
    assert.equal((await act()).status, 200);
    assert.equal((await act()).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const saved = (imported.body as SessionResponse).state.combat!;
    assert.equal(saved.turn?.pendingAttack, undefined);
    assert.equal(saved.combatants[0].thrownMain, 1);
    assert.deepEqual(saved.combatants[1].net, { sourceId: saved.combatants[0].id, hp: 5 });
    assert.equal(saved.combatants[1].hp, combat.combatants[1].hp);
    const enemyTurn = advanceTurn(saved).state;
    const escaped = resolveMonsterTurn(enemyTurn, () => 0.9)!;
    assert.equal(escaped.state.combatants[1].net, undefined);
    assert.equal(escaped.state.combatants[0].hp, hero.hp);
  });

  it("keeps a thrown javelin unavailable across a restored damage prompt and spends no second copy", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "The pass", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name: "Pip" } })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", { token: player.token,
      body: { name: "Pip", className: "fighter", ancestry: "Human" } })).body as Character;
    const equip = await api("POST", `/api/table/characters/${hero.id}/supplies`, { token: player.token,
      body: { kind: "equip", slot: "weapon", revision: 0, item: "javelin" } });
    assert.equal(equip.status, 200);
    const dice = [0.99, 0];
    const combat = startCombat({ characters: [equip.body as Character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("barricaded-approach"), rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const act = (token: string, body: object) => api("POST", "/api/table/combat/actions", { token, body });
    const attack = { kind: "attack", turnId: combatTurn(combat).id, targetId: combat.combatants[1].id };
    const rng = t.mock.method(Math, "random", () => 0.75);
    assert.equal((await act(player.token, attack)).status, 409);
    assert.equal((await act(player.token, { ...attack, thrown: true })).status, 200);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = imported.body as SessionResponse;
    const saved = copy.state.combat!;
    assert.equal(saved.turn?.pendingAttack?.thrown, true);
    assert.equal(saved.combatants[0].thrownMain, 1);
    assert.match(saved.turn!.pendingAttack!.damage!.expression, /^1d6/);
    await startSession(copy.token);
    const { seats } = (await api("GET", "/api/table/seats", { token: copy.token })).body as { seats: SeatInfo[] };
    const joined = (await api("POST", "/api/join", { body: { code: copy.state.campaign.joinCode, name: "Pip",
      seatCode: seats.find(({ playerId }) => playerId === copy.state.characters[0].playerId)!.seatCode } })).body as SessionResponse;
    const damage = { kind: "roll-attack-damage", turnId: combatTurn(saved).id, id: saved.turn!.pendingAttack!.id };
    const draw = { kind: "change-weapon", hand: "weapon", item: "longsword", revision: 1,
      turnId: combatTurn(saved).id, spendAction: false };
    assert.equal((await act(joined.token, draw)).status, 409);
    const before = rng.mock.callCount();
    assert.equal((await act(joined.token, damage)).status, 200);
    assert.equal((await act(joined.token, damage)).status, 409);
    const after = (await table(copy.token)).combat!;
    assert.equal(after.combatants[0].thrownMain, 1);
    assert.equal(characterWeapon(copy.state.characters[0], after.combatants[0]).name, "Unarmed Strike");
    assert.equal(after.combatants[1].hp, saved.combatants[1].hp - 5 - Math.floor((hero.abilities.str - 10) / 2));
    assert.equal(rng.mock.callCount(), before + 1);
    assert.equal((await act(copy.token, draw)).status, 403);
    assert.equal((await act(joined.token, { ...draw, spendAction: true })).status, 409);
    assert.equal((await act(joined.token, draw)).status, 200);
    assert.equal((await act(joined.token, draw)).status, 409);
    const secondBackup = await api("GET", "/api/table/export", { token: copy.token });
    const secondCopy = await api("POST", "/api/campaigns/import", { body: secondBackup.body });
    assert.equal(secondCopy.status, 201);
    const recovered = (secondCopy.body as SessionResponse).state;
    assert.equal(recovered.characters[0].supplies?.equipment?.weapon, "longsword");
    assert.equal(recovered.combat?.turn?.objectInteractionUsed, true);
    assert.equal(recovered.combat?.turn?.weaponAttacks, 1);
    assert.deepEqual(recovered.combat?.combatants[0].thrownStowed, { javelin: 1 });
    assert.equal(recovered.combat?.combatants[0].thrownMain, undefined);
    (secondBackup.body as { combat: CombatState }).combat.combatants[0].thrownStowed = { javelin: 2 };
    assert.equal((await api("POST", "/api/campaigns/import", { body: secondBackup.body })).status, 400);
  });

  it("trades at catalog prices only while open and spends one bolt across a restored hit", async (t) => {
    const host = (await api("POST", "/api/campaigns", { body: { setting: "A market", tone: "heroic" } })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name: "Ada" } })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const progress = (body: object, token = host.token) => api("PATCH", "/api/table/progress", { token, body });
    const shop = (body: object) => api("POST", `/api/table/characters/${hero.id}/supplies`, { token: player.token, body });
    const funds = { kind: "coins", recipientId: hero.id, operation: "add", copper: 3000, revision: 0 };
    assert.equal((await progress(funds, player.token)).status, 403);
    assert.equal((await progress(funds)).status, 200);
    assert.equal((await progress(funds)).status, 409);
    const buy = { kind: "trade", operation: "buy", item: "crossbow-light", quantity: 1, revision: 1, price: 1 };
    assert.equal((await shop(buy)).status, 409);
    assert.equal((await progress({ kind: "market", open: true, revision: 1 })).status, 200);
    assert.equal((await shop({ ...buy, item: "plate-armor" })).status, 409);
    assert.equal((await shop({ ...buy, item: "not-a-product" })).status, 409);
    assert.equal((await shop(buy)).status, 200);
    assert.equal((await shop(buy)).status, 409);
    const bolts = await shop({ ...buy, item: "crossbow-bolt", revision: 2 });
    assert.equal((bolts.body as Character).supplies?.copper, 400);
    const equipped = await shop({ kind: "equip", slot: "weapon", item: "crossbow_light", revision: 3 });
    assert.equal(equipped.status, 200);
    assert.equal((await shop({ ...buy, operation: "sell", revision: 4 })).status, 409);
    const variant = { kind: "encumbrance", enabled: true, recipientId: hero.id, revision: 2 };
    assert.equal((await progress(variant, player.token)).status, 403);
    assert.equal((await progress(variant)).status, 200);
    assert.equal((await progress({ kind: "inventory", recipientId: hero.id, revision: 3, operation: "add",
      item: "equipment:trade-wheat", quantity: 60 })).status, 200);
    const loaded = (await table(host.token)).characters[0];
    const dice = [0.99, 0.99, 0];
    const combat = startCombat({ characters: [loaded], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("barricaded-approach"), rng: () => dice.shift() ?? 0 });
    const { saveCombat } = await import("../src/db");
    saveCombat(host.state.campaign.id, combat);
    const attack = { kind: "attack", targetId: combat.combatants[1].id, turnId: combatTurn(combat).id };
    const rng = t.mock.method(Math, "random", () => 0.75);
    const act = (token: string, body: object) => api("POST", "/api/table/combat/actions", { token, body });
    assert.equal((await act(player.token, attack)).status, 200);
    assert.equal((await act(player.token, attack)).status, 409);
    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    const copy = imported.body as SessionResponse;
    const saved = copy.state.combat!;
    const remaining = (hero: Character) => hero.supplies?.inventory?.find(({ item }) => item === "equipment:crossbow-bolt")?.quantity;
    assert.equal(remaining(copy.state.characters[0]), 19);
    assert.equal(copy.state.characters[0].supplies?.variantEncumbrance, true);
    assert.equal(saved.combatants[0].heavilyEncumbered, true);
    assert.equal(saved.turn?.pendingAttack?.attack.mode, "disadvantage");
    assert.equal(copy.state.characters[0].supplies?.copper, 400);
    await startSession(copy.token);
    const { seats } = (await api("GET", "/api/table/seats", { token: copy.token })).body as { seats: SeatInfo[] };
    const joined = (await api("POST", "/api/join", { body: { code: copy.state.campaign.joinCode, name: "Ada",
      seatCode: seats.find(({ playerId }) => playerId === copy.state.characters[0].playerId)!.seatCode } })).body as SessionResponse;
    const damage = { kind: "roll-attack-damage", turnId: combatTurn(saved).id, id: saved.turn!.pendingAttack!.id };
    assert.equal((await act(joined.token, damage)).status, 200);
    assert.equal((await act(joined.token, damage)).status, 409);
    assert.equal(remaining((await table(copy.token)).characters[0]), 19);
    assert.equal(rng.mock.callCount(), 3);
  });

  it("awards tracked SRD items, adjusts quantities, and preserves inventory in backups", async () => {
    const host = (await api("POST", "/api/campaigns", {
      body: { setting: "A flooded village", tone: "hopeful", length: "short" },
    })).body as SessionResponse;
    await startSession(host.token);
    const player = (await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    })).body as SessionResponse;
    const hero = (await api("POST", "/api/table/characters", {
      token: player.token, body: { name: "Ada", className: "fighter", ancestry: "Human" },
    })).body as Character;
    const update = (body: unknown, token = host.token) => api("PATCH", "/api/table/progress", { body, token });
    const torches = { item: "equipment:torch", recipientId: hero.id, quantity: 3 };
    const reward = { kind: "exploration", entry: "reward", index: 0, revision: 0, inventoryReward: torches };
    assert.equal((await update({ ...reward, potionRecipientId: hero.id })).status, 409);
    assert.equal((await update(reward)).status, 200);
    assert.equal((await update(reward)).status, 409);

    const add = { ...torches, kind: "inventory", operation: "add", quantity: 2, revision: 1 };
    assert.equal((await update(add, player.token)).status, 403);
    assert.equal((await update(add)).status, 200);
    const remove = { ...add, operation: "remove", revision: 2 };
    assert.equal((await update({ ...remove, quantity: 6 })).status, 409);
    assert.equal((await update(remove)).status, 200);
    assert.equal((await update({
      ...add, item: "magicItems:bag-of-holding", quantity: 1, revision: 3,
    })).status, 200);
    const expected = [
      ...(hero.supplies?.inventory ?? []),
      { item: "equipment:torch", quantity: 3 },
      { item: "magicItems:bag-of-holding", quantity: 1 },
    ];
    const current = (await table(player.token)).characters[0].supplies;
    assert.deepEqual(current?.inventory, expected);
    assert.equal(current?.revision, 4);
    assert.equal(current?.healingPotions, 0);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    assert.deepEqual((imported.body as SessionResponse).state.characters[0].supplies?.inventory, expected);
  });

  it("reveals only travelled areas, keeps discovery notes private, and records quest progress across restores", async () => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A flooded village", tone: "hopeful" },
    });
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const joined = await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Ada" },
    });
    const player = joined.body as SessionResponse;
    assert.deepEqual(player.state.play.progress.areas.map(({ id }) => id), ["inn"]);
    assert.deepEqual(player.state.play.openingArea, {
      name: "Drowned Lantern", description: "A warm inn with rain hammering the shutters.",
    });
    assert.equal(player.state.play.progress.quests[0].status, "active");
    const update = (body: unknown, token = host.token) =>
      api("PATCH", "/api/table/progress", { token, body });
    const travel = { kind: "travel", revision: 0, areaId: "marsh" };
    assert.equal((await update(travel, player.token)).status, 403);
    assert.equal((await update({ ...travel, areaId: "bell" })).status, 409);
    assert.equal((await update(travel)).status, 200);
    assert.equal((await update(travel)).status, 409);
    const arrived = await table(player.token);
    const travelled = arrived.play.progress;
    assert.equal(travelled.currentAreaId, "marsh");
    assert.deepEqual(travelled.areas, [
      { id: "inn", name: "Drowned Lantern" },
      { id: "marsh", name: "Marsh Causeway" },
    ]);
    assert.equal(arrived.plan, undefined);
    assert.doesNotMatch(arrived.messages.at(-1)?.content ?? "", /current reverse/);
    assert.deepEqual(travelled.paths, [{ from: "inn", to: "marsh" }]);

    const questId = travelled.quests[0].id;
    assert.equal((await update({ kind: "quest-status", revision: 1, questId, status: "completed" })).status, 200);
    assert.equal((await update({ kind: "add-quest", revision: 2, title: "Check the flood markers" })).status, 200);
    assert.equal((await update({ kind: "travel", revision: 3, areaId: "inn" })).status, 200);
    const live = (await table(player.token)).play.progress;
    assert.deepEqual(live.paths, [{ from: "inn", to: "marsh" }]);
    assert.deepEqual(live.quests.map(({ status }) => status), ["completed", "active"]);

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const restored = (imported.body as SessionResponse).state;
    assert.deepEqual(restored.play.progress, { ...live, storyStages: [null] });
    assert.match(restored.plan?.areas.find(({ id }) => id === "marsh")?.discovery ?? "", /current reverse/);
  });
});

describe("dying heroes", () => {
  for (const useKit of [false, true]) it(`persists death saves, ${useKit ? "kit" : "Medicine"} stabilization and recovery`, async (t) => {
    const created = await api("POST", "/api/campaigns", {
      body: { setting: "A watchtower", tone: "heroic" },
    });
    assert.equal(created.status, 200);
    const host = created.body as SessionResponse;
    await startSession(host.token);
    const join = async (name: string, className: "fighter" | "cleric") => {
      const joined = await api("POST", "/api/join", {
        body: { code: host.state.campaign.joinCode, name },
      });
      assert.equal(joined.status, 200);
      const player = joined.body as SessionResponse;
      const hero = await api("POST", "/api/table/characters", {
        token: player.token, body: { name, className, ancestry: "Human" },
      });
      assert.equal(hero.status, 200);
      return { token: player.token, character: hero.body as Character };
    };
    const fallen = await join("Ada", "fighter");
    const medic = await join("Bri", "cleric");
    const wounded: Character = { ...fallen.character, hp: 0, life: { status: "dying", successes: 0, failures: 0 } };
    const rolls = [0.99, 0.6, 0];
    const combat = startCombat({
      characters: [wounded, medic.character],
      monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"),
      rng: () => rolls.shift() ?? 0,
    });
    const { saveCombat, updateCharacter } = await import("../src/db");
    updateCharacter(wounded);
    if (useKit) updateCharacter({ ...medic.character, supplies: { ...characterSupplies(medic.character),
      inventory: [{ item: "equipment:healers-kit", quantity: 1, kitUsesSpent: 8 }] } });
    combat.combatants.find(({ id }) => id === medic.character.id)!.conditions.push("poisoned");
    saveCombat(host.state.campaign.id, combat);
    t.mock.method(Math, "random", () => 0.6);

    const act = (token: string, turnId: string, body: object) =>
      api("POST", "/api/table/combat/actions", { token, body: { ...body, turnId } });
    const firstId = combatTurn(combat).id;
    assert.equal((await act(fallen.token, firstId, { kind: "end-turn" })).status, 409);
    assert.equal((await act(medic.token, firstId, { kind: "death-save" })).status, 403);
    assert.equal((await act(fallen.token, firstId, { kind: "death-save" })).status, 200);
    const next = await table(host.token);
    assert.ok(next.combat);
    assert.equal(next.turn.activeCombatantId, medic.character.id);
    assert.deepEqual(next.characters.find(({ id }) => id === wounded.id)?.life, {
      status: "dying", successes: 1, failures: 0,
    });
    assert.equal(next.messages.flatMap(({ toolEvents }) => toolEvents).filter(({ name }) => name === "death_save").length, 1);

    const nextId = combatTurn(next.combat).id;
    const stabilize = { kind: "stabilize", targetId: wounded.id, useKit };
    if (!useKit) assert.equal((await act(medic.token, nextId, { ...stabilize, useKit: true })).status, 409);
    assert.equal((await act(medic.token, nextId, stabilize)).status, 200);
    assert.equal((await act(medic.token, nextId, stabilize)).status, 409);
    const stable = await table(host.token);
    assert.equal(stable.combat?.turn?.action, "other");
    const medicine = stable.messages.flatMap(({ toolEvents }) => toolEvents).find(({ name }) => name === "stabilize");
    if (useKit) assert.deepEqual(medicine?.result, { success: true, kitUsesSpent: 1 });
    else assert.equal((medicine?.result as { roll: { mode: string } } | undefined)?.roll.mode, "disadvantage");
    assert.deepEqual(stable.characters.find(({ id }) => id === wounded.id)?.life, { status: "stable" });
    assert.deepEqual(stable.combat?.combatants.find(({ id }) => id === wounded.id)?.life, { status: "stable" });

    const backup = await api("GET", "/api/table/export", { token: host.token });
    const imported = await api("POST", "/api/campaigns/import", { body: backup.body });
    assert.equal(imported.status, 201);
    const copied = (imported.body as SessionResponse).state;
    assert.deepEqual(copied.characters.find(({ name }) => name === wounded.name)?.life, { status: "stable" });
    if (useKit) assert.deepEqual(copied.characters.find(({ name }) => name === "Bri")?.supplies?.inventory,
      [{ item: "equipment:healers-kit", quantity: 1, kitUsesSpent: 9 }]);
    assert.deepEqual(copied.combat?.combatants.find(({ name }) => name === wounded.name)?.life, { status: "stable" });

    const ended = await api("POST", "/api/table/end-combat", { token: host.token });
    assert.equal(ended.status, 200);
    const recovery = await api("POST", `/api/table/characters/${wounded.id}/recovery`, {
      token: host.token, body: { kind: "wait-for-recovery" },
    });
    assert.equal(recovery.status, 200);
    assert.equal((recovery.body as Character).hp, 1);
    assert.equal((recovery.body as Character).life, undefined);
    assert.match((await table(host.token)).messages.at(-1)?.content ?? "", /regains 1 HP after 3 hours/);
  });
});

it("waits for the host and delivers the opening and resume to connected players", async (t) => {
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const disconnect = new AbortController();
  t.after(async () => {
    disconnect.abort();
    await app.close();
  });

  const { body } = await api("POST", "/api/campaigns", { body: { setting: "A marsh", tone: "hopeful" } });
  const host = body as SessionResponse;
  const playerTokens = await Promise.all(["Ada", "Bri"].map(async (name) => {
    const joined = await api("POST", "/api/join", { body: { code: host.state.campaign.joinCode, name } });
    assert.equal(joined.status, 200);
    const { token, state } = joined.body as SessionResponse;
    assert.equal(state.play.session.status, "lobby");
    assert.equal(state.play.openingArea, null);
    assert.deepEqual(state.play.progress.quests, []);
    assert.deepEqual(state.messages, []);
    return token;
  }));
  const [playerToken] = playerTokens;
  const setStatus = (status: "active" | "paused", token = host.token) =>
    api("PATCH", "/api/table/session", { token, body: { status } });
  assert.equal((await setStatus("active", playerToken)).status, 403);
  assert.equal((await setStatus("paused")).status, 200);
  assert.equal((await api("POST", "/api/table/actions", {
    token: playerToken, body: { content: "I look around." },
  })).status, 409);
  const backup = await api("GET", "/api/table/export", { token: host.token });
  const copied = await api("POST", "/api/campaigns/import", { body: backup.body });
  assert.equal(copied.status, 201);
  const restored = copied.body as SessionResponse;
  assert.equal(restored.state.play.session.status, "lobby");
  assert.deepEqual(restored.state.messages, []);
  await startSession(restored.token);
  assert.match((await table(restored.token)).messages[0].content, /\*\*Opening scene\*\*/);

  const readers = await Promise.all(playerTokens.map(async (token) => {
    const response = await fetch(`${origin}/api/table/events?token=${encodeURIComponent(token)}`, {
      signal: AbortSignal.any([disconnect.signal, AbortSignal.timeout(10_000)]),
    });
    assert.equal(response.status, 200);
    return response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  }));
  const nextEvent = async <T extends TableEvent["type"]>(reader: typeof readers[number], type: T) => {
    for (;;) {
      const frame = await reader.read();
      assert.ok(!frame.done, `Stream closed before ${type}`);
      const event: TableEvent = JSON.parse(frame.value.data);
      if (event.type === type) return event as Extract<TableEvent, { type: T }>;
    }
  };
  await Promise.all(readers.map(async (reader) => {
    assert.equal((await nextEvent(reader, "snapshot")).state.play.session.status, "lobby");
  }));
  assert.equal((await table(host.token)).onlinePlayerIds.length, 2);

  for (const [index, token] of playerTokens.entries()) {
    assert.equal((await api("POST", "/api/table/characters", {
      token, body: {
        name: `Marsh Hero ${index}`, className: "ranger", ancestry: "Elf", backstory: "A secret past.",
        ...(index === 0 && { gender: "female", profile: { appearance: "  A green cloak hangs from her shoulders  ", background: "She grew up on a ferry." } }),
      },
    })).status, 200);
  }
  const profile = { appearance: "A green cloak hangs from her shoulders", background: "She grew up on a ferry." };
  const hero = (await table(playerTokens[1])).characters.find(({ name }) => name === "Marsh Hero 0");
  assert.deepEqual(hero?.profile, profile);
  assert.equal(hero?.gender, "female");
  await Promise.all([startSession(host.token), startSession(host.token)]);
  await Promise.all(readers.map(async (reader) => {
    const { play } = await nextEvent(reader, "campaign-play");
    assert.equal(play.session.status, "active");
    assert.equal(play.session.number, 1);
    assert.equal(play.openingArea?.name, "Drowned Lantern");
    const { message } = await nextEvent(reader, "message");
    assert.match(message.content, /^\*\*The world\*\*[\s\S]*\*\*Opening scene\*\*[\s\S]*Marsh Hero 0, an Elf ranger[\s\S]*Marsh Hero 1, an Elf ranger[\s\S]*There's soup if you'd like it/);
    assert.ok(message.narration?.length);
    const spoken = message.narration.join("\n");
    assert.match(spoken, /Drowned Lantern[\s\S]*Marsh Hero 0[\s\S]*Marsh Hero 1[\s\S]*There's soup if you'd like it/);
    assert.doesNotMatch(spoken, /\bbell\b|runs backward|brother/i);
    assert.match(spoken, /Marsh Hero 0, an Elf ranger\. A green cloak hangs from her shoulders\. She grew up on a ferry\.[\s\S]*Marsh Hero 1/);
    assert.doesNotMatch(spoken, /(^|\n)(The world|Opening scene|The party|The story begins)(\n|$)|A secret past\./i);
  }));
  assert.equal((await table(playerToken)).messages.length, 1);
  const profileBackup = await api("GET", "/api/table/export", { token: host.token });
  const restoredProfile = await api("POST", "/api/campaigns/import", { body: profileBackup.body });
  assert.equal(restoredProfile.status, 201);
  const restoredHeroes = (restoredProfile.body as SessionResponse).state.characters;
  assert.deepEqual(restoredHeroes.find(({ name }) => name === "Marsh Hero 0")?.profile, profile);
  assert.equal(restoredHeroes.find(({ name }) => name === "Marsh Hero 0")?.gender, "female");
  assert.equal(restoredHeroes.find(({ name }) => name === "Marsh Hero 1")?.gender, undefined);

  assert.equal((await setStatus("paused")).status, 200);
  assert.equal((await table(playerToken)).play.session.status, "paused");
  assert.equal((await setStatus("active")).status, 200);
  await Promise.all(readers.map(async (reader) => {
    assert.equal((await nextEvent(reader, "campaign-play")).play.session.status, "paused");
    const paused = (await nextEvent(reader, "message")).message;
    assert.deepEqual(paused.narration, []);
    const { play } = await nextEvent(reader, "campaign-play");
    assert.equal(play.session.number, 2);
    assert.equal(play.session.status, "active");
    const resumed = (await nextEvent(reader, "message")).message;
    assert.match(resumed.content, /\*\*Previously · Session 1\*\*/);
    assert.deepEqual(resumed.narration, []);
  }));
  const messages = (await table(playerToken)).messages;
  const source = { messageId: messages.at(-1)?.id, part: 0 };
  const request = { body: { voice: "bm_fable", source } };
  assert.equal((await api("POST", "/api/table/narration", request)).status, 401);
  assert.equal((await api("POST", "/api/table/narration", { ...request, token: playerToken })).status, 404);
  assert.equal((await api("POST", "/api/table/narration", {
    token: restored.token,
    body: { voice: "bm_fable", source: { messageId: messages[0].id, part: 0 } },
  })).status, 404);

  const setStreamMode = (enabled: boolean, token = host.token) =>
    api("PATCH", "/api/table/stream-mode", { token, body: { enabled } });
  assert.equal((await setStreamMode(true, playerToken)).status, 403);
  assert.equal((await setStreamMode(true)).status, 200);
  await Promise.all(readers.map(async (reader) => {
    assert.equal((await nextEvent(reader, "campaign-play")).play.session.streamMode, true);
  }));
  assert.equal((await table(playerToken)).play.session.streamMode, true);
  assert.equal((await table(restored.token)).play.session.streamMode, undefined);
  for (const body of [
    { voice: "bm_fable", source: { messageId: messages[0].id, part: 0 } },
    { ...request.body, prefetch: true },
    { voice: "bm_fable", source: { preview: true } },
  ]) {
    assert.equal((await api("POST", "/api/table/narration", { token: playerToken, body })).status, 403);
  }
  // The host still reaches the usual source lookup, without generating audio in this test.
  assert.equal((await api("POST", "/api/table/narration", { ...request, token: host.token })).status, 404);
  assert.equal((await setStreamMode(false)).status, 200);
  await Promise.all(readers.map(async (reader) => {
    assert.equal((await nextEvent(reader, "campaign-play")).play.session.streamMode, false);
  }));
  assert.equal((await api("POST", "/api/table/narration", { ...request, token: playerToken })).status, 404);

  assert.equal((await api("POST", "/api/table/actions", {
    token: host.token, body: { content: "Describe what happens near the inn." },
  })).status, 202);
  const [reader] = readers;
  const draft = await nextEvent(reader, "narration-draft");
  assert.equal(draft.part, 0);
  const draftRequest = { voice: "bm_fable", source: { messageId: draft.messageId, part: 0 } };
  // A complete first passage can be prepared before the turn can be played.
  assert.ok(!(await table(playerToken)).messages.some(({ id }) => id === draft.messageId));
  assert.equal((await api("POST", "/api/table/narration", { token: playerToken, body: draftRequest })).status, 404);
  assert.equal((await api("POST", "/api/table/narration", {
    token: restored.token, body: { ...draftRequest, prefetch: true },
  })).status, 404);
  assert.ok((await nextEvent(reader, "text")).value.trim());
  const nextDraft = await nextEvent(reader, "narration-draft");
  assert.equal(nextDraft.messageId, draft.messageId);
  assert.equal(nextDraft.part, 1);
  const saved = (await nextEvent(reader, "message")).message;
  assert.equal(saved.id, draft.messageId);
  assert.deepEqual(saved.narration?.slice(0, 2), [draft.text, nextDraft.text]);
  assert.equal((await nextEvent(readers[1], "message")).message.content, "Describe what happens near the inn.");
  assert.equal((await nextEvent(readers[1], "message")).message.id, saved.id);
  for (const connection of readers) {
    while ((await nextEvent(connection, "turn")).turn.mode === "resolving") {
      // Drain the previous turn before checking which live events the next one sends.
    }
  }

  const round = (await table(host.token)).play.session.decision!;
  const secret = "I hide the amber key in my boot.";
  const answerUrl = `/api/table/decisions/${round.id}/answer`;
  assert.equal((await api("POST", answerUrl, {
    token: playerToken, body: { kind: "custom", content: secret, secret: true },
  })).status, 202);
  const publicAction = "I watch the front door.";
  assert.equal((await api("POST", answerUrl, {
    token: playerTokens[1], body: { kind: "custom", content: publicAction },
  })).status, 202);

  const ownerMessage = (await nextEvent(readers[0], "message")).message;
  const otherMessage = (await nextEvent(readers[1], "message")).message;
  assert.equal(ownerMessage.content, secret);
  assert.equal(otherMessage.content, publicAction);
  for (;;) {
    const frame = await readers[1].read();
    assert.ok(!frame.done);
    assert.doesNotMatch(frame.value.data, /amber key|privateTo/);
    const event: TableEvent = JSON.parse(frame.value.data);
    if (event.type === "turn" && event.turn.mode !== "resolving") break;
  }
  const hostState = await settled(host.token);
  const outcome = hostState.messages.find(({ role, privateTo }) => role === "assistant" && privateTo);
  assert.match(outcome?.content ?? "", /amber key/);
  const spokenOutcome = hostState.messages.at(-1)?.narration?.join(" ") ?? "";
  assert.match(spokenOutcome, /watch the front door/);
  assert.doesNotMatch(spokenOutcome, /amber key/);
  assert.ok((await table(playerToken)).messages.some(({ id }) => id === outcome?.id));
  assert.ok(!(await table(playerTokens[1])).messages.some(({ privateTo, content }) => privateTo || content.includes("amber key")));
  assert.equal((await api("POST", "/api/table/narration", {
    token: playerTokens[1], body: { voice: "bm_fable", source: { messageId: outcome?.id, part: 0 } },
  })).status, 404);

  await t.test("keeps previews silent and narrates an enemy multiattack before the next turn", async (test) => {
    const { saveCombat } = await import("../src/db");
    const { body } = await api("POST", "/api/campaigns", { body: { setting: "A road", tone: "heroic" } });
    const host = body as SessionResponse;
    const { body: joined } = await api("POST", "/api/join", {
      body: { code: host.state.campaign.joinCode, name: "Guard" },
    });
    const { token } = joined as SessionResponse;
    const created = await api("POST", "/api/table/characters", {
      token, body: { name: "Guard", className: "fighter", ancestry: "Human" },
    });
    assert.equal(created.status, 200);
    await startSession(host.token);
    assert.equal((await api("PATCH", "/api/table/narration-settings", {
      token: host.token, body: { dmOnlyNarration: true },
    })).status, 200);
    const rolls = [0.99, 0];
    const combat = startCombat({
      characters: [created.body as Character], monsters: [{ kind: "stone_sentinel", count: 1 }],
      rng: () => rolls.shift() ?? 0,
    });
    saveCombat(host.state.campaign.id, combat);
    const monster = combat.combatants.find(({ kind }) => kind === "monster")!;
    const attackRoll = [0.99];
    test.mock.method(Math, "random", () => attackRoll.shift() ?? 0);
    const connection = new AbortController();
    test.after(() => connection.abort());
    const response = await fetch(`${origin}/api/table/events?token=${host.token}&narrator=1`, {
      signal: AbortSignal.any([connection.signal, AbortSignal.timeout(5000)]),
    });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
    assert.equal((await nextEvent(reader, "snapshot")).state.turn.activePlayerId, (joined as SessionResponse).state.me.id);

    const readPassage = async () => {
      for (;;) {
        const { turn } = await nextEvent(reader, "turn");
        if (turn.narrationMessageId) {
          assert.equal(turn.activePlayerId, null);
          const state = await table(token);
          const message = state.messages.find(({ id }) => id === turn.narrationMessageId);
          assert.ok(message?.narration?.length);
          return { state, message };
        }
      }
    };
    const finish = async (messageId: string) => {
      assert.equal((await api("POST", "/api/table/narration/finished", {
        token: host.token, body: { messageId },
      })).status, 204);
    };
    const endTurn = () => api("POST", "/api/table/combat/actions", {
      token, body: { kind: "end-turn", turnId: combat.turn?.id },
    });
    assert.equal((await api("POST", "/api/table/combat/actions", {
      token, body: { kind: "attack", targetId: monster.id, turnId: combat.turn?.id },
    })).status, 200);
    const preview = await table(token);
    assert.deepEqual(preview.messages.at(-1)?.narration, []);
    assert.equal(preview.turn.mode, "combat");
    assert.equal((await rollPendingDamage(token)).status, 200);
    const heroAction = await readPassage();
    assert.equal(heroAction.message.combatTurn?.actor, "Guard");
    assert.equal((await endTurn()).status, 409);
    await finish(heroAction.message.id);
    await settled(token);
    assert.equal((await endTurn()).status, 200);

    const enemyAction = await readPassage();
    const enemyTurn = enemyAction.state.messages.filter(({ combatTurn }) =>
      combatTurn?.id === enemyAction.message.combatTurn?.id);
    assert.deepEqual(enemyTurn[0].narration, []);
    assert.equal(enemyTurn[0].combatTurn?.announcement, true);
    assert.equal(enemyTurn.filter(({ toolEvents }) => toolEvents.some(({ name }) => name === "attack")).length, 2);
    assert.equal(enemyTurn.filter(({ narration }) => narration?.length).length, 1);
    assert.ok(!enemyAction.state.messages.some(({ content }) => /Guard ends/.test(content)));
    assert.ok(!enemyAction.state.messages.some(({ content }) => content === "Guard, it’s your turn."));
    await finish(enemyAction.message.id);

    const heroStart = await readPassage();
    assert.equal(heroStart.message.content, "Guard, it’s your turn.");
    await finish(heroStart.message.id);
    assert.equal((await settled(token)).turn.activeCombatantId, combat.combatants[0].id);
  });
});
