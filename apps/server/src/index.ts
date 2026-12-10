import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify, {
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { z, ZodError } from "zod";
import {
  AbilityIncreaseSchema,
  AwardXpSchema,
  JoinGameSchema,
  NewCampaignSchema,
  NewCharacterSchema,
  PrepareSpellsSchema,
  SendMessageSchema,
  TakeFeatSchema,
  UpdateCharacterSchema,
  UpdatePlayerSchema,
  type Campaign,
  type Character,
  type ChatMessage,
  type CombatState,
  type DmEvent,
  type Player,
  type Scenario,
  type TableEvent,
  type TableState,
  type TurnInfo,
} from "@dnd/shared";
import {
  MONSTER_KEYS,
  advanceTurn,
  applyAbilityIncrease,
  applyFeat,
  awardXp,
  createCharacterDraft,
  currentCombatant,
  prepareSpells,
  removeCombatant,
  resolveMonsterTurn,
  startCombat,
  type MonsterKey,
} from "@dnd/rules-engine";
import {
  deleteCampaign,
  deleteCharacter,
  deletePlayer,
  getCampaign,
  getCampaignByJoinCode,
  getCharacterById,
  getCharacters,
  getCombat,
  getMessages,
  getPlayerById,
  getPlayerBySeatCode,
  getPlayerByToken,
  getPlayerSeatCode,
  getPlayers,
  getSeats,
  insertCampaign,
  insertCharacter,
  insertMessage,
  insertPlayer,
  newId,
  saveCombat,
  setPlayerCharacter,
  setPlayerName,
  setPlayerSeatCode,
  setPlayerToken,
  touchCampaign,
  uniqueJoinCode,
  uniqueSeatCode,
  updateCharacter,
} from "./db";
import {
  CAMPAIGN_ARCHIVE_LIMIT,
  exportCampaign,
  importCampaign,
} from "./campaign-archive";
import { runDmTurn } from "./dm";
import { env } from "./env";
import { generateScenario } from "./scenario";
import { buildTools, createToolContext } from "./tools";

const here = path.dirname(fileURLToPath(import.meta.url));

// The SSE endpoint carries its bearer token in the query string because
// EventSource cannot set headers. Strip query strings from request logs so
// session tokens never land in them.
export const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    serializers: {
      req(request: FastifyRequest) {
        return {
          method: request.method,
          url: request.url.split("?")[0],
          host: request.headers.host,
          remoteAddress: request.ip,
        };
      },
    },
  },
});

await app.register(cors, { origin: true });

app.setErrorHandler((error, request, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      error: error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; "),
    });
  }
  if (
    error instanceof Error && "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 && error.statusCode < 500
  ) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  app.log.error(error);
  return reply.code(500).send({ error: errorMessage(error) });
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MonsterGroupSchema = z.object({
  kind: z.enum(MONSTER_KEYS as [MonsterKey, ...MonsterKey[]]),
  count: z.number().int().min(1).max(6),
});

const StartCombatSchema = z.object({
  monsters: z.array(MonsterGroupSchema).min(1).max(3),
  reason: z.string().trim().max(200).optional(),
});

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

interface Auth {
  player: Player;
  campaign: Campaign;
}

function tokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim() || null;
  }
  const query = request.query as { token?: string } | undefined;
  return query?.token?.trim() || null;
}

function authenticate(request: FastifyRequest): Auth | null {
  const token = tokenFrom(request);
  if (!token) return null;
  const player = getPlayerByToken(token);
  if (!player) return null;
  const campaign = getCampaign(player.campaignId);
  if (!campaign) return null;
  return { player, campaign };
}

function unauthorized(reply: FastifyReply) {
  return reply.code(401).send({ error: "Invalid or missing session token." });
}

/* ------------------------------------------------------------------ */
/* Connections & turn state                                            */
/* ------------------------------------------------------------------ */

interface ClientConnection {
  playerId: string;
  response: ServerResponse;
}

const connections = new Map<string, Set<ClientConnection>>();
const resolving = new Set<string>();

function onlinePlayerIds(campaignId: string): string[] {
  const set = connections.get(campaignId);
  if (!set) return [];
  return [...new Set([...set].map((client) => client.playerId))];
}

function broadcast(campaignId: string, event: TableEvent): void {
  const set = connections.get(campaignId);
  if (!set) return;
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of set) {
    try {
      client.response.write(payload);
    } catch {
      // The close handler will remove dead connections.
    }
  }
}

function broadcastTurn(campaignId: string): void {
  broadcast(campaignId, { type: "turn", turn: computeTurn(campaignId) });
}

function broadcastState(campaignId: string): void {
  broadcast(campaignId, {
    type: "state",
    characters: getCharacters(campaignId),
    combat: getCombat(campaignId),
  });
}

function computeTurn(campaignId: string): TurnInfo {
  if (resolving.has(campaignId)) {
    return { mode: "resolving", activePlayerId: null, activeCombatantId: null };
  }
  const combat = getCombat(campaignId);
  if (!combat?.active) {
    return { mode: "exploration", activePlayerId: null, activeCombatantId: null };
  }
  const current = combat.combatants[combat.turnIndex] ?? null;
  let activePlayerId: string | null = null;
  if (current?.kind === "pc") {
    const character = getCharacterById(current.id);
    activePlayerId = character?.playerId ?? current.playerId ?? null;
  }
  return {
    mode: "combat",
    activePlayerId,
    activeCombatantId: current?.id ?? null,
  };
}

function buildState(player: Player): TableState {
  const campaign = getCampaign(player.campaignId);
  if (!campaign) throw new Error("Campaign not found.");
  const me = getPlayerById(player.id) ?? player;
  return {
    me,
    campaign,
    players: getPlayers(campaign.id),
    characters: getCharacters(campaign.id),
    combat: getCombat(campaign.id),
    messages: getMessages(campaign.id),
    turn: computeTurn(campaign.id),
    onlinePlayerIds: onlinePlayerIds(campaign.id),
  };
}

function initialSummary(scenario: Scenario): string {
  return [
    `Quest: ${scenario.quest}`,
    scenario.hooks.length ? `Leads: ${scenario.hooks.join(" | ")}` : "",
    scenario.npcs.length
      ? `NPCs: ${scenario.npcs.map((npc) => `${npc.name} (${npc.role})`).join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function syncPartyHp(campaignId: string, combat: CombatState): void {
  for (const combatant of combat.combatants) {
    if (combatant.kind !== "pc") continue;
    const character = getCharacterById(combatant.id);
    if (character && character.hp !== combatant.hp) {
      updateCharacter({ ...character, hp: combatant.hp });
    }
  }
}

function insertDmMessage(campaignId: string, content: string): ChatMessage {
  const message: ChatMessage = {
    id: newId(),
    campaignId,
    role: "assistant",
    authorId: null,
    authorName: "Dungeon Master",
    content,
    toolEvents: [],
    createdAt: new Date().toISOString(),
  };
  insertMessage(message);
  touchCampaign(campaignId);
  broadcast(campaignId, { type: "message", message });
  return message;
}

function persistCombat(campaignId: string, combat: CombatState): void {
  syncPartyHp(campaignId, combat);
  saveCombat(campaignId, combat.active ? combat : null);
}

/**
 * Resolves every enemy turn until it reaches a living player character or the
 * fight ends. Monster attacks never go through the language model.
 */
function runMonsterTurns(campaignId: string): void {
  for (let step = 0; step < 32; step += 1) {
    const combat = getCombat(campaignId);
    if (!combat?.active) return;
    const current = combat.combatants[combat.turnIndex] ?? null;
    if (!current || current.kind !== "monster") return;

    const result = resolveMonsterTurn(combat);
    if (!result) return;

    persistCombat(campaignId, result.state);
    if (result.log) insertDmMessage(campaignId, result.log);
    broadcastState(campaignId);
    broadcastTurn(campaignId);

    if (result.outcome !== "ongoing") {
      insertDmMessage(
        campaignId,
        result.outcome === "victory"
          ? "**Victory.** The last enemy falls, and combat ends."
          : "**Defeat.** The party is down, and combat ends.",
      );
      return;
    }
  }
}

function removeCombatantById(
  campaignId: string,
  combatantId: string,
): void {
  const combat = getCombat(campaignId);
  if (!combat?.active) return;
  const result = removeCombatant(combat, combatantId);
  if (!result.removed) return;
  persistCombat(campaignId, result.state);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
}

function disconnectPlayer(campaignId: string, playerId: string): void {
  const set = connections.get(campaignId);
  if (set) {
    for (const client of [...set]) {
      if (client.playerId !== playerId) continue;
      set.delete(client);
      try {
        client.response.end();
      } catch {
        // The connection is already gone.
      }
    }
    if (set.size === 0) connections.delete(campaignId);
  }
  broadcast(campaignId, {
    type: "presence",
    onlinePlayerIds: onlinePlayerIds(campaignId),
  });
}

/* ------------------------------------------------------------------ */
/* The DM turn chain                                                   */
/* ------------------------------------------------------------------ */

/**
 * Resolves one submitted action with the DM, then hands every following enemy
 * turn to the deterministic engine. The chain stops when it reaches a living
 * player character or combat ends.
 */
async function runTurnChain(
  campaignId: string,
  initialInstruction: string,
  initiatorId: string | null = null,
  advanceAfterAction = false,
): Promise<void> {
  if (resolving.has(campaignId)) return;
  resolving.add(campaignId);
  broadcastTurn(campaignId);
  broadcastState(campaignId);

  try {
    const campaign = getCampaign(campaignId);
    if (!campaign) return;

    const players = getPlayers(campaignId);
    const party = getCharacters(campaignId);
    const dm = players.find((player) => player.role === "dm");
    const initiator = initiatorId
      ? (players.find((player) => player.id === initiatorId) ?? null)
      : null;
    const actor = initiator ?? dm ?? players[0];
    if (!actor) {
      broadcast(campaignId, { type: "error", message: "No host is available." });
      return;
    }

    const before = getCombat(campaignId);
    const beforeCurrent = before?.active
      ? (before.combatants[before.turnIndex] ?? null)
      : null;
    const beforeCurrentId = beforeCurrent?.id ?? null;
    const actingCharacterId =
      beforeCurrent?.kind === "pc" ? beforeCurrent.id : actor.characterId;

    const context = createToolContext(
      campaign,
      players,
      party,
      actor,
      actingCharacterId,
    );

    const result = await runDmTurn({
      history: getMessages(campaignId),
      context,
      tools: buildTools(context),
      instruction: initialInstruction,
      onEvent: (event: DmEvent) => broadcast(campaignId, event),
    });

    if (result.text || result.toolEvents.length > 0) {
      const message: ChatMessage = {
        id: newId(),
        campaignId,
        role: "assistant",
        authorId: null,
        authorName: "Dungeon Master",
        content: result.text,
        toolEvents: result.toolEvents,
        createdAt: new Date().toISOString(),
      };
      insertMessage(message);
      broadcast(campaignId, { type: "message", message });
    }
    touchCampaign(campaignId);
    broadcastState(campaignId);

    // A submitted player action consumes the hero's turn even if the model
    // forgot to call next_turn. The engine, not the model, owns this clock.
    const afterDm = getCombat(campaignId);
    if (advanceAfterAction && beforeCurrentId && afterDm?.active) {
      const current = afterDm.combatants[afterDm.turnIndex] ?? null;
      if (
        current?.id === beforeCurrentId &&
        current.kind === "pc" &&
        current.playerId === actor.id
      ) {
        const advanced = advanceTurn(afterDm);
        persistCombat(campaignId, advanced.state);
        broadcastState(campaignId);
        broadcastTurn(campaignId);
        if (advanced.outcome !== "ongoing") {
          insertDmMessage(
            campaignId,
            advanced.outcome === "victory"
              ? "**Victory.** The last enemy falls, and combat ends."
              : "**Defeat.** The party is down, and combat ends.",
          );
        }
      }
    }

    runMonsterTurns(campaignId);
  } catch (error) {
    app.log.error(error);
    broadcast(campaignId, { type: "error", message: errorMessage(error) });
  } finally {
    resolving.delete(campaignId);
    broadcastTurn(campaignId);
    broadcastState(campaignId);
  }
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

app.get("/api/health", async () => ({
  ok: true,
  mode: env.mock ? "mock" : "openai",
  model: env.mock ? null : env.model,
}));

app.post("/api/campaigns", async (request, reply) => {
  const input = NewCampaignSchema.parse(request.body);

  let scenario: Scenario;
  try {
    scenario = await generateScenario(input);
  } catch (error) {
    return reply.code(502).send({ error: errorMessage(error) });
  }

  const now = new Date().toISOString();
  const campaign: Campaign = {
    id: newId(),
    name: input.name?.trim() || scenario.title,
    setting: scenario.setting || input.setting,
    tone: scenario.tone || input.tone,
    premise: input.premise?.trim() || scenario.premise,
    summary: initialSummary(scenario),
    joinCode: uniqueJoinCode(),
    createdAt: now,
    updatedAt: now,
  };
  insertCampaign(campaign, null);

  const dm: Player = {
    id: newId(),
    campaignId: campaign.id,
    name: input.dmName?.trim() || "Dungeon Master",
    role: "dm",
    characterId: null,
    createdAt: now,
  };
  const token = randomUUID();
  const seatCode = uniqueSeatCode(campaign.id);
  insertPlayer(dm, token, seatCode);

  insertMessage({
    id: newId(),
    campaignId: campaign.id,
    role: "assistant",
    authorId: null,
    authorName: "Dungeon Master",
    content: scenario.openingScene,
    toolEvents: [],
    createdAt: now,
  });

  return { token, seatCode, state: buildState(dm) };
});

app.post(
  "/api/campaigns/import",
  { bodyLimit: CAMPAIGN_ARCHIVE_LIMIT },
  async (request, reply) => {
    const result = importCampaign(request.body);
    if (!result.ok) return reply.code(400).send({ error: result.error });
    const { token, seatCode, player } = result;
    return reply.code(201).send({ token, seatCode, state: buildState(player) });
  },
);

app.post("/api/join", async (request, reply) => {
  const input = JoinGameSchema.parse(request.body);
  const campaign = getCampaignByJoinCode(input.code);
  if (!campaign) {
    return reply.code(404).send({ error: "No game found with that code." });
  }

  if (input.seatCode) {
    const existing = getPlayerBySeatCode(campaign.id, input.seatCode);
    if (!existing) {
      return reply
        .code(404)
        .send({ error: "No seat matches that recovery code in this game." });
    }

    // Reclaiming rotates both credentials so the old device cannot keep
    // acting with a stale token, and the shared recovery code cannot be reused.
    const token = randomUUID();
    const seatCode = uniqueSeatCode(campaign.id);
    disconnectPlayer(campaign.id, existing.id);
    setPlayerToken(existing.id, token);
    setPlayerSeatCode(existing.id, seatCode);
    if (input.name && input.name !== existing.name) {
      setPlayerName(existing.id, input.name);
    }
    touchCampaign(campaign.id);
    const player = getPlayerById(existing.id) ?? existing;

    broadcast(campaign.id, {
      type: "players",
      players: getPlayers(campaign.id),
    });
    broadcastState(campaign.id);

    return { token, seatCode, state: buildState(player) };
  }

  const now = new Date().toISOString();
  const player: Player = {
    id: newId(),
    campaignId: campaign.id,
    name: input.name,
    role: "player",
    characterId: null,
    createdAt: now,
  };
  const token = randomUUID();
  const seatCode = uniqueSeatCode(campaign.id);
  insertPlayer(player, token, seatCode);

  broadcast(campaign.id, {
    type: "players",
    players: getPlayers(campaign.id),
  });

  return { token, seatCode, state: buildState(player) };
});

app.get("/api/table", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return buildState(auth.player);
});

app.get("/api/table/export", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can export a campaign." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const backup = JSON.stringify(exportCampaign(auth.campaign));
  if (Buffer.byteLength(backup) > CAMPAIGN_ARCHIVE_LIMIT) {
    return reply.code(413).send({ error: "The campaign exceeds the 20 MiB backup limit." });
  }
  return reply
    .header("Cache-Control", "no-store")
    .header("Content-Disposition", `attachment; filename="lorekeeper-${auth.campaign.joinCode}.json"`)
    .type("application/json")
    .send(backup);
});

app.get("/api/table/seat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return { seatCode: getPlayerSeatCode(auth.player.id) ?? "" };
});

app.get("/api/table/seats", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can inspect seats." });
  }
  return { seats: getSeats(auth.campaign.id) };
});

app.get("/api/table/events", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);

  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  raw.flushHeaders();
  raw.write("retry: 3000\n\n");

  const client: ClientConnection = { playerId: auth.player.id, response: raw };
  const campaignId = auth.campaign.id;
  let set = connections.get(campaignId);
  if (!set) {
    set = new Set();
    connections.set(campaignId, set);
  }
  set.add(client);

  const snapshot: TableEvent = {
    type: "snapshot",
    state: buildState(auth.player),
  };
  raw.write(`data: ${JSON.stringify(snapshot)}\n\n`);
  broadcast(campaignId, {
    type: "presence",
    onlinePlayerIds: onlinePlayerIds(campaignId),
  });

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    set?.delete(client);
    if (set && set.size === 0) connections.delete(campaignId);
    broadcast(campaignId, {
      type: "presence",
      onlinePlayerIds: onlinePlayerIds(campaignId),
    });
  };
  raw.on("close", cleanup);
  raw.on("error", cleanup);
});

app.post("/api/table/characters", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);

  if (auth.player.role === "dm") {
    return reply
      .code(403)
      .send({ error: "The host does not play a character in this build." });
  }
  if (auth.player.characterId) {
    return reply.code(409).send({ error: "You already have a character." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Wait for the current combat to end before joining the party." });
  }

  const input = NewCharacterSchema.parse(request.body);
  const draft = createCharacterDraft(input);
  const character: Character = {
    id: newId(),
    campaignId: auth.campaign.id,
    playerId: auth.player.id,
    ...draft,
    createdAt: new Date().toISOString(),
  };
  insertCharacter(character);
  setPlayerCharacter(auth.player.id, character.id);
  touchCampaign(auth.campaign.id);

  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);

  return character;
});

app.post("/api/table/characters/:id/claim", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role === "dm") {
    return reply.code(403).send({ error: "The host does not play a character." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (auth.player.characterId) {
    return reply.code(409).send({ error: "You already have a character." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Wait for combat to end before claiming a character." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  if (character.playerId) {
    return reply.code(409).send({ error: "That character already has a player." });
  }

  const claimed: Character = { ...character, playerId: auth.player.id };
  updateCharacter(claimed);
  setPlayerCharacter(auth.player.id, claimed.id);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  return claimed;
});

app.delete("/api/table/characters/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply.code(403).send({ error: "You can only remove your own character." });
  }
  if (!isHost && getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "You cannot retire a character during combat." });
  }

  removeCombatantById(auth.campaign.id, character.id);
  if (character.playerId) {
    setPlayerCharacter(character.playerId, null);
  }
  deleteCharacter(character.id);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.patch("/api/table/characters/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply.code(403).send({ error: "You can only edit your own character." });
  }

  const input = UpdateCharacterSchema.parse(request.body);
  const updated: Character = {
    ...character,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.ancestry !== undefined ? { ancestry: input.ancestry } : {}),
    ...(input.backstory !== undefined ? { backstory: input.backstory } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  };
  updateCharacter(updated);

  // Keep the initiative roster in sync if the name changed mid-fight.
  const combat = getCombat(auth.campaign.id);
  if (combat?.active && updated.name !== character.name) {
    persistCombat(auth.campaign.id, {
      ...combat,
      combatants: combat.combatants.map((combatant) =>
        combatant.id === updated.id
          ? { ...combatant, name: updated.name }
          : combatant,
      ),
    });
  }

  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return updated;
});

app.post("/api/table/characters/:id/xp", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can award experience." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Award experience after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }

  const input = AwardXpSchema.parse(request.body);
  const { character: updated, levelsGained } = awardXp(character, input.amount);
  updateCharacter(updated);
  touchCampaign(auth.campaign.id);

  if (levelsGained > 0) {
    insertDmMessage(
      auth.campaign.id,
      `**Level up.** ${updated.name} reaches level ${updated.level}${
        input.reason ? ` — ${input.reason}` : ""
      }.`,
    );
  }
  broadcastState(auth.campaign.id);

  return { character: updated, levelsGained };
});

app.post("/api/table/characters/:id/ability-increase", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Spend ability score increases after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply
      .code(403)
      .send({ error: "You can only raise your own character's abilities." });
  }

  const input = AbilityIncreaseSchema.parse(request.body);
  const result = applyAbilityIncrease(character, input.increases);
  if (!result.ok) {
    return reply.code(409).send({ error: result.error });
  }

  updateCharacter(result.character);
  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return result.character;
});

app.post("/api/table/characters/:id/feat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Take feats after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply
      .code(403)
      .send({ error: "You can only choose feats for your own character." });
  }

  const input = TakeFeatSchema.parse(request.body);
  const result = applyFeat(character, input.feat, { skills: input.skills });
  if (!result.ok) {
    return reply.code(409).send({ error: result.error });
  }

  updateCharacter(result.character);
  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return result.character;
});

app.post(
  "/api/table/characters/:id/prepared-spells",
  async (request, reply) => {
    const auth = authenticate(request);
    if (!auth) return unauthorized(reply);
    if (resolving.has(auth.campaign.id)) {
      return reply.code(409).send({ error: "The turn is still resolving." });
    }
    if (getCombat(auth.campaign.id)?.active) {
      return reply
        .code(409)
        .send({ error: "Prepare spells after the current combat ends." });
    }

    const { id } = request.params as { id: string };
    const character = getCharacterById(id);
    if (!character || character.campaignId !== auth.campaign.id) {
      return reply.code(404).send({ error: "Character not found." });
    }
    const isHost = auth.player.role === "dm";
    const isOwner = character.playerId === auth.player.id;
    if (!isHost && !isOwner) {
      return reply
        .code(403)
        .send({ error: "You can only prepare spells for your own character." });
    }

    const input = PrepareSpellsSchema.parse(request.body);
    const result = prepareSpells(character, input.spells);
    if (!result.ok) {
      return reply.code(409).send({ error: result.error });
    }

    updateCharacter(result.character);
    touchCampaign(auth.campaign.id);
    broadcastState(auth.campaign.id);
    return result.character;
  },
);

app.patch("/api/table/players/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can rename seats." });
  }

  const { id } = request.params as { id: string };
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  const input = UpdatePlayerSchema.parse(request.body);
  setPlayerName(target.id, input.name);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  return { ok: true, player: { ...target, name: input.name } };
});

app.post("/api/table/players/:id/seat-code", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply
      .code(403)
      .send({ error: "Only the host can issue recovery codes." });
  }

  const { id } = request.params as { id: string };
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  const seatCode = uniqueSeatCode(auth.campaign.id);
  setPlayerSeatCode(target.id, seatCode);
  touchCampaign(auth.campaign.id);
  return { ok: true, seatCode };
});

app.delete("/api/table/players/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can remove seats." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  if (target.role === "dm") {
    return reply.code(403).send({ error: "The host cannot remove their own seat." });
  }

  for (const character of getCharacters(auth.campaign.id)) {
    if (character.playerId !== target.id) continue;
    removeCombatantById(auth.campaign.id, character.id);
    updateCharacter({ ...character, playerId: null });
  }
  disconnectPlayer(auth.campaign.id, target.id);
  deletePlayer(target.id);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.post("/api/table/combat/start", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can start combat." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply.code(409).send({ error: "Combat is already active." });
  }

  const input = StartCombatSchema.parse(request.body);
  const party = getCharacters(auth.campaign.id);
  if (party.length === 0) {
    return reply.code(400).send({ error: "No player characters exist yet." });
  }
  if (!party.some((character) => character.hp > 0)) {
    return reply
      .code(400)
      .send({ error: "Every player character is down; combat cannot start." });
  }

  const combat = startCombat({
    characters: party,
    monsters: input.monsters.map((group) => ({
      kind: group.kind,
      count: group.count,
    })),
  });
  persistCombat(auth.campaign.id, combat);
  const order = combat.combatants
    .map((combatant) => `${combatant.name} (${combatant.initiative})`)
    .join(", ");
  insertDmMessage(
    auth.campaign.id,
    `**Combat begins${input.reason ? ` — ${input.reason}` : ""}.** Initiative: ${order}.`,
  );
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);

  // If the enemies won initiative, resolve their opening turns immediately.
  runMonsterTurns(auth.campaign.id);
  return { ok: true, turn: computeTurn(auth.campaign.id) };
});

app.post("/api/table/actions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { content } = SendMessageSchema.parse(request.body);
  const campaignId = auth.campaign.id;

  if (resolving.has(campaignId)) {
    return reply
      .code(409)
      .send({ error: "The table is resolving the current turn. Wait a moment." });
  }

  const turn = computeTurn(campaignId);
  if (auth.player.role !== "dm" && turn.mode === "combat") {
    if (!turn.activePlayerId) {
      return reply
        .code(409)
        .send({ error: "The Dungeon Master is resolving the enemy turns." });
    }
    if (turn.activePlayerId !== auth.player.id) {
      const active = getPlayerById(turn.activePlayerId);
      return reply
        .code(409)
        .send({ error: `It is ${active?.name ?? "another player"}'s turn.` });
    }
  }

  const message: ChatMessage = {
    id: newId(),
    campaignId,
    role: "user",
    authorId: auth.player.id,
    authorName: auth.player.name,
    content,
    toolEvents: [],
    createdAt: new Date().toISOString(),
  };
  insertMessage(message);
  touchCampaign(campaignId);
  broadcast(campaignId, { type: "message", message });

  const character = auth.player.characterId
    ? getCharacterById(auth.player.characterId)
    : null;

  const instruction =
    auth.player.role === "dm"
      ? `The host (${auth.player.name}) has sent a direction to the table: "${content}". Follow it while staying consistent with the fiction; resolve any required rolls with tools.`
      : `The action below was submitted by ${auth.player.name}${character ? ` playing ${character.name}` : ""}: "${content}". Resolve it faithfully using the rules, narrate the outcome, and advance the turn if combat is active.`;

  void runTurnChain(
    campaignId,
    instruction,
    auth.player.id,
    auth.player.role === "player",
  );
  return reply.code(202).send({ ok: true, turn: computeTurn(campaignId) });
});

app.post("/api/table/advance", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can advance the turn." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const combat = getCombat(auth.campaign.id);
  if (!combat?.active) {
    return reply.code(409).send({ error: "There is no active combat." });
  }

  const current = currentCombatant(combat);
  if (current?.kind === "monster") {
    const result = resolveMonsterTurn(combat);
    if (result) {
      persistCombat(auth.campaign.id, result.state);
      if (result.log) insertDmMessage(auth.campaign.id, result.log);
    }
  } else {
    const { state, outcome } = advanceTurn(combat);
    persistCombat(auth.campaign.id, state);
    if (outcome !== "ongoing") {
      insertDmMessage(
        auth.campaign.id,
        outcome === "victory"
          ? "**Victory.** The last enemy falls, and combat ends."
          : "**Defeat.** The party is down, and combat ends.",
      );
    }
  }

  // Keep handing enemy turns to the engine until a hero is up again.
  runMonsterTurns(auth.campaign.id);
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return {
    ok: true,
    outcome: getCombat(auth.campaign.id)?.active ? "ongoing" : "ended",
    turn: computeTurn(auth.campaign.id),
  };
});

app.post("/api/table/end-combat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can end combat." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const combat = getCombat(auth.campaign.id);
  if (!combat?.active) {
    return reply.code(409).send({ error: "There is no active combat." });
  }
  syncPartyHp(auth.campaign.id, combat);
  saveCombat(auth.campaign.id, null);
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.delete("/api/campaigns/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { id } = request.params as { id: string };
  if (auth.player.role !== "dm" || auth.campaign.id !== id) {
    return reply.code(403).send({ error: "Only the host can delete this campaign." });
  }
  deleteCampaign(id);
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* Static web build (production)                                       */
/* ------------------------------------------------------------------ */

const webDist = path.resolve(here, "../../web/dist");
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Not found." });
    }
    if (request.url === "/favicon.ico") {
      // The icon is declared inline in index.html.
      return reply.code(204).send();
    }
    return reply.sendFile("index.html");
  });
} else {
  app.log.info(
    "No web build found (apps/web/dist). In development use the Vite server.",
  );
}

// Tests import the app and drive it with app.inject, so they skip the listener,
// the SSE heartbeat and the startup banner.
if (process.env.LOREKEEPER_NO_LISTEN !== "1") {
  const heartbeat = setInterval(() => {
    for (const set of connections.values()) {
      for (const client of set) {
        try {
          client.response.write(": ping\n\n");
        } catch {
          // Ignore; the connection will be cleaned up.
        }
      }
    }
  }, 20_000);
  heartbeat.unref();

  await app.listen({ port: env.port, host: "0.0.0.0" });

  if (env.mock) {
    app.log.warn(
      "Running in MOCK mode: narration is canned. Set OPENAI_API_KEY in .env for the real DM.",
    );
  } else {
    app.log.info(`Dungeon Master ready on model ${env.model}.`);
  }
}
