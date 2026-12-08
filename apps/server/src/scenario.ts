import { openai } from "@ai-sdk/openai";
import { generateObject } from "ai";
import {
  ScenarioSchema,
  type NewCampaignInput,
  type Scenario,
} from "@dnd/shared";
import { env } from "./env";

export async function generateScenario(
  input: NewCampaignInput,
): Promise<Scenario> {
  if (env.mock) return mockScenario(input);
  if (!env.openaiKey) {
    throw new Error(
      "OPENAI_API_KEY is missing. Add it to .env or set DM_MODE=mock.",
    );
  }

  try {
    const { object } = await generateObject({
      model: openai(env.model),
      schema: ScenarioSchema,
      temperature: 0.9,
      system: [
        "You are a veteran tabletop RPG game master designing a short, playable opening adventure for a small party of adventurers.",
        "Be original: do not reuse named characters, factions or places from published settings.",
        "Keep the scope tight enough for a single session, with one clear immediate objective and room to improvise.",
        "The opening scene must put the whole party in motion, end on a decision point, and avoid assuming what any player does.",
      ].join(" "),
      prompt: [
        input.name ? `Campaign name: ${input.name}` : "",
        `Setting: ${input.setting}`,
        `Tone: ${input.tone}`,
        input.premise ? `Player's premise: ${input.premise}` : "",
        "Design the campaign premise, opening scene, immediate quest, three hooks and two or three starting NPCs.",
      ]
        .filter(Boolean)
        .join("\n"),
    });
    return object;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Scenario generation failed: ${message}`);
  }
}

function mockScenario(input: NewCampaignInput): Scenario {
  const setting = input.setting || "a rain-soaked frontier town";
  const tone = input.tone || "grim";
  return {
    title: input.name || "The Bell Beneath the Marsh",
    premise:
      "A drowned bell has begun ringing under the marsh, and everyone who hears it dreams of the same locked door. The town elders will pay well for someone to silence it before the next flood.",
    setting,
    tone,
    openingScene:
      "Rain needles the shutters of the Drowned Lantern. Inside, the fire is losing its argument with the damp, and the few patrons keep glancing at the door as if expecting someone they would rather not see.\n\nWhen the bell rings, it is not a sound from the tower. It comes up through the floorboards, low and patient, and every cup on the bar shivers in time. The innkeeper sets down a chipped tankard and looks at you. \"You hear it too, then. Good. Maybe you're the one who can follow it down.\"\n\nShe slides a tarnished brass key across the bar. It is wet, and it smells of the marsh.\n\n(You are running in mock mode. Add OPENAI_API_KEY to .env for a fully generated adventure and real DM narration.)",
    quest:
      "Follow the ringing beneath the marsh, find the drowned bell, and learn why it will not stay silent.",
    hooks: [
      "The innkeeper's brother went to silence the bell a week ago and has not come back.",
      "A priest insists the bell is a warning, not a curse, and begs you not to touch it.",
      "A scavenger offers a map of the marsh tunnels for a share of whatever you find.",
    ],
    npcs: [
      {
        name: "Mara Vell",
        role: "Innkeeper of the Drowned Lantern",
        description:
          "Practical, tired, and hiding how much she needs this resolved before the town turns on her.",
      },
      {
        name: "Brother Ansel",
        role: "Marsh priest",
        description:
          "Soft-spoken and frightened, convinced the bell is holding something worse at bay.",
      },
    ],
  };
}
