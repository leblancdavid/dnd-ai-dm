import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type {
  Character,
  ChatMessage,
  Player,
  SeatInfo,
  TableState,
} from "@dnd/shared";
import { pendingAbilityIncreases } from "@dnd/rules-engine";

// Configure the server before importing it: it opens SQLite and reads mode
// flags at module load. The test run uses a throwaway database and mock
// narration, never the developer's data or an OpenAI key.
process.env.DM_MODE = "mock";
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

  it("creates a campaign with a join code and opening scene", async () => {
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

    const opening = session.state.messages[0];
    assert.equal(opening?.role, "assistant");
    assert.ok((opening?.content.length ?? 0) > 80);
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

  it("resolves a free-play action into a narrated DM message", async () => {
    const before = await table(hostToken);
    const submitted = await api("POST", "/api/table/actions", {
      token: p1Token,
      body: { content: "I study the drowned bell." },
    });
    assert.equal(submitted.status, 202);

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
  });

  it("lets only the host start combat, and resolves enemy turns first", async () => {
    const forbidden = await api("POST", "/api/table/combat/start", {
      token: p1Token,
      body: { monsters: [{ kind: "goblin", count: 1 }] },
    });
    assert.equal(forbidden.status, 403);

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

  it("accepts the active hero's action and advances the engine's clock", async () => {
    const state = await table(hostToken);
    const activeId = state.turn.activePlayerId;
    assert.ok(activeId);
    const actor =
      activeId === p1Id
        ? { id: p1Id, token: p1Token }
        : { id: p2Id, token: p2Token };

    const before = await table(hostToken);
    const submitted = await api("POST", "/api/table/actions", {
      token: actor.token,
      body: { content: "I strike at the nearest goblin." },
    });
    assert.equal(submitted.status, 202);

    const after = await settled(hostToken);
    assert.ok(after.messages.length > before.messages.length);

    // Mock narration never attacks, so the fight continues. The server must
    // still have consumed the hero's turn and resolved any enemy turns.
    assert.equal(after.combat?.active, true);
    assert.equal(after.turn.mode, "combat");
    assert.ok(after.turn.activePlayerId);
    assert.notEqual(after.turn.activePlayerId, actor.id);

    const current = after.combat?.combatants[after.combat.turnIndex];
    assert.equal(current?.kind, "pc");
    assert.ok((current?.hp ?? 0) > 0);
  });

  it("lets the host end combat and keeps the party's hit points", async () => {
    const ended = await api("POST", "/api/table/end-combat", {
      token: hostToken,
    });
    assert.equal(ended.status, 200);

    const state = await table(hostToken);
    assert.equal(state.combat, null);
    assert.equal(state.turn.mode, "exploration");
    for (const character of state.characters) {
      assert.ok(character.hp > 0);
    }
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
});
