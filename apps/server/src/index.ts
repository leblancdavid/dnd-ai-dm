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
import { ZodError } from "zod";
import {
  JoinGameSchema,
  NewCampaignSchema,
  NewCharacterSchema,
  SendMessageSchema,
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
  advanceTurn,
  createCharacterDraft,
} from "@dnd/rules-engine";
import {
  deleteCampaign,
  getCampaign,
  getCampaignByJoinCode,
  getCharacterById,
  getCharacters,
  getCombat,
  getMessages,
  getPlayerById,
  getPlayerByToken,
  getPlayers,
  insertCampaign,
  insertCharacter,
  insertMessage,
  insertPlayer,
  newId,
  saveCombat,
  setPlayerCharacter,
  touchCampaign,
  uniqueJoinCode,
  updateCharacter,
} from "./db";
import { runDmTurn } from "./dm";
import { env } from "./env";
import { generateScenario } from "./scenario";
import { buildTools, createToolContext } from "./tools";

const here = path.dirname(fileURLToPath(import.meta.url));

// The SSE endpoint carries its bearer token in the query string because
// EventSource cannot set headers. Strip query strings from request logs so
// session tokens never land in them.
const app = Fastify({
  logger: {
    level: "info",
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
  app.log.error(error);
  return reply.code(500).send({ error: errorMessage(error) });
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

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

/* ------------------------------------------------------------------ */
/* The DM turn chain                                                   */
/* ------------------------------------------------------------------ */

/**
 * Resolves one submitted action, then keeps going while it is a monster's
 * turn. The chain stops when it reaches a player character or combat ends,
 * so players only ever act on their own initiative slot.
 */
async function runTurnChain(
  campaignId: string,
  initialInstruction: string,
  initiatorId: string | null = null,
): Promise<void> {
  if (resolving.has(campaignId)) return;
  resolving.add(campaignId);
  broadcastTurn(campaignId);
  broadcastState(campaignId);

  try {
    let previousMonsterId: string | null = null;

    for (let step = 0; step < 8; step += 1) {
      const campaign = getCampaign(campaignId);
      if (!campaign) break;

      const players = getPlayers(campaignId);
      const party = getCharacters(campaignId);
      const dm = players.find((player) => player.role === "dm");
      // On the first step the acting player owns the action; later steps are
      // enemy turns resolved on behalf of the host.
      const initiator =
        step === 0 && initiatorId
          ? (players.find((player) => player.id === initiatorId) ?? null)
          : null;
      const actor = initiator ?? dm ?? players[0];
      if (!actor) {
        broadcast(campaignId, { type: "error", message: "No host is available." });
        break;
      }

      const combat = getCombat(campaignId);
      const current = combat?.active
        ? (combat.combatants[combat.turnIndex] ?? null)
        : null;
      const actingCharacterId = combat?.active
        ? current?.kind === "pc"
          ? current.id
          : null
        : actor.characterId;

      const context = createToolContext(
        campaign,
        players,
        party,
        actor,
        actingCharacterId,
      );

      const instruction =
        step === 0
          ? initialInstruction
          : current
            ? `It is now ${current.name}'s turn (${current.id}). Resolve its action immediately, then call next_turn in the same response.`
            : initialInstruction;

      const result = await runDmTurn({
        history: getMessages(campaignId),
        context,
        tools: buildTools(context),
        instruction,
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

      const after = getCombat(campaignId);
      if (!after?.active) break;
      const next = after.combatants[after.turnIndex] ?? null;
      if (!next || next.kind !== "monster") break;

      if (previousMonsterId === next.id) {
        broadcast(campaignId, {
          type: "error",
          message:
            "The Dungeon Master did not advance the enemy turn. The host can use Advance turn, or prompt the DM.",
        });
        break;
      }
      previousMonsterId = next.id;
    }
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
  insertPlayer(dm, token);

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

  return { token, state: buildState(dm) };
});

app.post("/api/join", async (request, reply) => {
  const input = JoinGameSchema.parse(request.body);
  const campaign = getCampaignByJoinCode(input.code);
  if (!campaign) {
    return reply.code(404).send({ error: "No game found with that code." });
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
  insertPlayer(player, token);

  broadcast(campaign.id, {
    type: "players",
    players: getPlayers(campaign.id),
  });

  return { token, state: buildState(player) };
});

app.get("/api/table", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return buildState(auth.player);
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

  void runTurnChain(campaignId, instruction, auth.player.id);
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
  const { state, outcome } = advanceTurn(combat);
  syncPartyHp(auth.campaign.id, state);
  if (outcome === "ongoing") saveCombat(auth.campaign.id, state);
  else saveCombat(auth.campaign.id, null);
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true, outcome, turn: computeTurn(auth.campaign.id) };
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
