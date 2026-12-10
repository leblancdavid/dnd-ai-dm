import { openai } from "@ai-sdk/openai";
import { generateObject } from "ai";
import {
  CAMPAIGN_LENGTH_LABELS,
  CampaignPlanSchema,
  RULESET,
  ScenarioSchema,
  type CampaignPlan,
  type NewCampaignInput,
  type Scenario,
} from "@dnd/shared";
import { MONSTER_KEYS, isMonsterKey } from "@dnd/rules-engine";
import { env } from "./env";

export async function generateScenario(
  input: NewCampaignInput,
): Promise<{ scenario: Scenario; plan: CampaignPlan }> {
  const length = input.length ?? "one-off";
  const scenario = env.mock ? mockScenario(input) : await generateWithOpenAI(input);
  const plan = CampaignPlanSchema.parse({ ...scenario.blueprint, ruleset: RULESET, length });
  if (!usesSupportedMonsters(plan)) {
    throw new Error("Campaign generation returned an encounter with an unsupported monster.");
  }
  return { scenario, plan };
}

export function usesSupportedMonsters(plan: CampaignPlan): boolean {
  return plan.encounters.every(({ kind, monsterKeys }) =>
    kind === "combat"
      ? monsterKeys.length > 0 && monsterKeys.every(isMonsterKey)
      : monsterKeys.length === 0,
  );
}

async function generateWithOpenAI(input: NewCampaignInput): Promise<Scenario> {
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
        "You are a tabletop RPG game master designing a playable adventure for a small party.",
        "Be original: do not reuse named characters, factions or places from published settings.",
        "Keep the plan lean for the requested length. For a long campaign outline later acts, but detail the opening act.",
        "Use unique area IDs and connected two-way routes. Every NPC, encounter, milestone and side story area ID must match a map area.",
        `For combat, use one or more of these exact monster keys: ${MONSTER_KEYS.join(", ")}. Leave monsterKeys empty on other encounters.`,
        "Write multiple ways for the main story to conclude, optional side stories, and plausible detours that respect choices.",
        "The opening scene must end on a decision point without assuming what players do. Use spoiler-free names for places, and keep secrets out of the public opening: the premise, opening scene, quest, initial hooks and opening area's description.",
      ].join(" "),
      prompt: [
        input.name ? `Campaign name: ${input.name}` : "",
        `Setting: ${input.setting}`,
        `Tone: ${input.tone}`,
        `Length: ${CAMPAIGN_LENGTH_LABELS[input.length ?? "one-off"]}`,
        input.premise ? `Player's premise: ${input.premise}` : "",
        "Generate the public opening and private campaign blueprint. Use consistent NPC names across both.",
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
  const length = input.length ?? "one-off";
  const laterBeats = [
    { areaId: "marsh", objective: "Trace the first flood warnings across the causeway." },
    { areaId: "inn", objective: "Win help from the divided town council." },
    { areaId: "marsh", objective: "Organize the evacuation before the final flood." },
  ];
  const extraBeats = { "one-off": 0, short: 1, medium: 2, long: 3 }[length];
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
    blueprint: {
      environment: `The adventure begins in ${setting}. Floodwater limits travel and muffles sounds.`,
      openingAreaId: "inn",
      areas: [
        { id: "inn", name: "Drowned Lantern", description: "A warm inn with rain hammering the shutters." },
        { id: "marsh", name: "Marsh Causeway", description: "A narrow path through standing water." },
        { id: "bell", name: "Bell Chamber", description: "A flooded vault beneath the marsh." },
      ],
      routes: [
        { from: "inn", to: "marsh", description: "Follow the old road out of town." },
        { from: "marsh", to: "bell", description: "A sluice stair is exposed when the water falls." },
      ],
      mainStory: {
        conflict: "The drowned bell is both a warning and a seal on the vault.",
        stakes: "The next flood threatens the town and the bell chamber.",
        milestones: [
          ...laterBeats.slice(0, extraBeats),
          { areaId: "bell", objective: "Decide what to do with the bell and its failing seal." },
        ],
        endings: ["Repair the seal and preserve the warning.", "Evacuate the town and let the vault flood."],
      },
      sideStories: [
        { title: "The missing brother", areaId: "marsh", hook: "Mara asks you to look for her brother.", outcome: "Rescue him or recover his message about the water gate." },
      ],
      npcs: [
        { name: "Mara Vell", role: "Innkeeper", motive: "Find her brother and protect the town.", areaId: "inn" },
        { name: "Brother Ansel", role: "Priest", motive: "Keep the bell's seal intact.", areaId: "inn" },
      ],
      encounters: [
        { areaId: "marsh", kind: "combat", setup: "Goblins are guarding a dry crossing.", objective: "Get the party to the sluice stair.", monsterKeys: ["goblin"], alternatives: "Trade supplies for passage or wait for the other path to emerge." },
      ],
      detourGuidance: "If the party leaves town, let the flood advance. Travelers or river debris can carry clues to the same sluice without forcing the party to return.",
    },
  };
}
