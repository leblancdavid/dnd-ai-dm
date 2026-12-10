import { openai } from "@ai-sdk/openai";
import { streamText } from "ai";
import {
  encounterMonsters,
  plannedPartySize,
  type CampaignPlan,
  type CampaignPlayView,
  type ChatMessage,
  type DmEvent,
  type ToolEvent,
} from "@dnd/shared";
import { env } from "./env";
import { buildSystemPrompt } from "./prompt";
import type { ToolContext } from "./tools";
import { streamWithChatGpt } from "./chatgpt-responses";

export interface DmTurnResult {
  text: string;
  toolEvents: ToolEvent[];
}

/**
 * Runs one DM turn. With OpenAI this streams multi-step tool calling; in mock
 * mode it streams canned prose so the table can be tested without a key.
 */
export async function runDmTurn(args: {
  history: ChatMessage[];
  plan?: CampaignPlan | null;
  progress?: CampaignPlayView["progress"];
  context: ToolContext;
  tools: unknown;
  instruction?: string;
  onEvent: (event: DmEvent) => void;
}): Promise<DmTurnResult> {
  if (env.mock) return mockTurn(args);

  const { history, context, tools, instruction, onEvent } = args;
  const messages = history
    .filter((message) => message.content.trim().length > 0)
    .slice(-40)
    .map((message) => ({
      role: message.role,
      // Give the model speaker attribution in a multi-player table.
      content:
        message.role === "user" && message.authorName
          ? `[${message.authorName}] ${message.content}`
          : message.content,
    }));

  const system = [
    buildSystemPrompt({
      campaign: context.campaign,
      players: context.players,
      party: context.party,
      combat: context.combat,
    }),
    args.plan ? campaignBlueprint(args.plan, context.party.length) : "",
    args.progress
      ? `## Recorded campaign progress\n${JSON.stringify(args.progress)}\nTreat the recorded location, quests and exploration outcomes as established. Narrate revealed clues and resolved traps consistently. The host records these changes and awards supplies through the journal.`
      : "",
    instruction ? `## This turn\n${instruction}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const stream = env.dmMode === "chatgpt"
    ? streamWithChatGpt(system, messages, tools as Parameters<typeof streamWithChatGpt>[2])
    : streamText({
      model: openai(env.model),
      system,
      messages,
      tools: tools as never,
      maxSteps: 6,
      temperature: 0.85,
    }).fullStream;

  let text = "";
  const toolEvents: ToolEvent[] = [];
  const pending = new Map<string, ToolEvent>();

  for await (const raw of stream) {
    const part = raw as unknown as {
      type: string;
      textDelta?: string;
      text?: string;
      toolCallId?: string;
      toolName?: string;
      args?: unknown;
      input?: unknown;
      result?: unknown;
      output?: unknown;
      error?: unknown;
    };

    switch (part.type) {
      case "text-delta": {
        const delta = part.textDelta ?? part.text ?? "";
        if (delta) {
          text += delta;
          onEvent({ type: "text", value: delta });
        }
        break;
      }
      case "tool-call": {
        const event: ToolEvent = {
          name: part.toolName ?? "tool",
          input: part.args ?? part.input ?? {},
          result: null,
        };
        toolEvents.push(event);
        if (part.toolCallId) pending.set(part.toolCallId, event);
        onEvent({ type: "tool-call", name: event.name, input: event.input });
        break;
      }
      case "tool-result": {
        const value = part.result ?? part.output;
        const event = part.toolCallId ? pending.get(part.toolCallId) : undefined;
        if (event) {
          event.result = value;
        } else {
          toolEvents.push({
            name: part.toolName ?? "tool",
            input: part.args ?? part.input,
            result: value,
          });
        }
        onEvent({
          type: "tool-result",
          name: part.toolName ?? "tool",
          result: value,
        });
        // Tools may have changed HP, combat or the party; push fresh state.
        onEvent({
          type: "state",
          characters: context.party,
          combat: context.combat,
        });
        break;
      }
      case "error": {
        const error = part.error;
        throw new Error(
          error instanceof Error ? error.message : String(error),
        );
      }
      default:
        break;
    }
  }

  return { text: text.trim(), toolEvents };
}

function campaignBlueprint(plan: CampaignPlan, partySize: number): string {
  const range = plan.partyRange;
  const size = range && plannedPartySize(range, partySize);
  const blueprint = size
    ? {
        ...plan,
        encounters: plan.encounters.map((encounter) => ({
          ...encounter,
          monsterKeys: encounterMonsters(encounter, size),
          prep: encounter.prep && {
            act: encounter.prep.act,
            trigger: encounter.prep.trigger,
            aftermath: encounter.prep.aftermath,
          },
        })),
      }
    : plan;

  return [
    "## Private campaign blueprint",
    JSON.stringify(blueprint),
    "This campaign was prepared before play. Treat its history, NPC motives, clues, encounters, rewards, and possible endings as established. Improvise reactions to player choices within the plan and use its detour guidance. Do not rewrite the plot or add new major arcs. Reveal secrets only when earned and respect outcomes already established in play.",
    size
      ? `The adventuring roster has ${partySize} heroes. Combat monsterKeys are already selected for ${size}, the closest prepared party size. Use that roster for planned combat unless established events changed it; count duplicate keys as separate creatures. Use actual hero count for per-hero rewards and the noncombat party guidance.`
      : "",
  ].filter(Boolean).join("\n");
}

/* ------------------------------------------------------------------ */
/* Mock mode                                                           */
/* ------------------------------------------------------------------ */

async function mockTurn(args: {
  history: ChatMessage[];
  context: ToolContext;
  instruction?: string;
  onEvent: (event: DmEvent) => void;
}): Promise<DmTurnResult> {
  const { history, context, onEvent, instruction } = args;
  const lastUser =
    [...history].reverse().find((message) => message.role === "user")?.content ??
    "";

  const toolEvents: ToolEvent[] = [];
  if (/\b(roll|attack|check|fight|hit|search|stealth|persuade)\b/i.test(lastUser)) {
    const natural = 1 + Math.floor(Math.random() * 20);
    const event: ToolEvent = {
      name: "roll_dice",
      input: { expression: "1d20", reason: "mock check" },
      result: { ok: true, summary: `Rolled ${natural} on a d20 (mock).` },
    };
    toolEvents.push(event);
    onEvent({ type: "tool-call", name: event.name, input: event.input });
    onEvent({ type: "tool-result", name: event.name, result: event.result });
  }

  const speaker = context.actor.name;
  const partyNames = context.party.map((character) => character.name).join(", ");
  const quoted = lastUser.trim().replace(/[.!?]+$/, "");
  const narration = [
    partyNames
      ? `The lantern light catches the faces of ${partyNames} as the room seems to lean closer.`
      : "The room seems to lean closer, waiting for someone to decide.",
    `[${speaker}] ${quoted}. (Mock DM) The bell under the marsh answers with a slow, patient toll, and somewhere below the floorboards something shifts.`,
    instruction
      ? `(${instruction})`
      : "Set OPENAI_API_KEY in .env for generated narration, real dice and combat. Until then, the scene holds its breath.",
  ].join("\n\n");

  let text = "";
  const chunks = narration.match(/\S+\s*/g) ?? [narration];
  for (const chunk of chunks) {
    text += chunk;
    onEvent({ type: "text", value: chunk });
    await delay(12);
  }

  return { text: text.trim(), toolEvents };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
