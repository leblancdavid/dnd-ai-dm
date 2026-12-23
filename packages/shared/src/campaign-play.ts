import { z } from "zod";
import { NarrativeReportSchema } from "./story-bible";
import { AlternateFamiliarShapeSchema, SUMMONING_SPELLS, SummonCastSchema, SummonJournalActionSchema, SummonMemberSchema } from "./summoning";
import { GearKeySchema } from "./equipment";
import { BattleMissionSchema, EncounterPresetSchema } from "./encounter-layout";
import { TrackedItemStackSchema } from "./item-inventory";
import { SkillCheckSchema, SkillSchema, StoredCheckRollSchema, ToolCheckSchema, ToolProficiencySchema,
  type Skill, type ToolCheck } from "./skills";

export const RULESET = "srd-5.1";

export const CAMPAIGN_LENGTHS = ["one-off", "short", "medium", "long"] as const;
export const CAMPAIGN_LENGTH_LABELS = {
  "one-off": "One-off (1 session)",
  short: "Short (2–4 sessions)",
  medium: "Medium (5–10 sessions)",
  long: "Long (11+ sessions)",
} as const;
export const CampaignLengthSchema = z.enum(CAMPAIGN_LENGTHS);

export const ONE_OFF_HOURS = [1, 2, 3, 4] as const;
export const OneOffHoursSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type OneOffHours = z.infer<typeof OneOffHoursSchema>;
export const DEFAULT_ONE_OFF_HOURS: OneOffHours = 1;

export const ONE_OFF_PACING = {
  1: { opening: 10, beats: [
    { kind: "investigation", minutes: 15 }, { kind: "puzzle", minutes: 15 }, { kind: "combat", minutes: 15 },
  ], payoff: 5 },
  2: { opening: 15, beats: [
    { kind: "puzzle", minutes: 25 }, { kind: "puzzle", minutes: 30 }, { kind: "combat", minutes: 40 },
  ], payoff: 10 },
  3: { opening: 15, beats: [
    { kind: "puzzle", minutes: 25 }, { kind: "combat", minutes: 30 }, { kind: "puzzle", minutes: 25 },
    { kind: "puzzle", minutes: 25 }, { kind: "combat", minutes: 50 },
  ], payoff: 10 },
  4: { opening: 20, beats: [
    { kind: "puzzle", minutes: 25 }, { kind: "puzzle", minutes: 30 }, { kind: "combat", minutes: 40 },
    { kind: "puzzle", minutes: 30 }, { kind: "puzzle", minutes: 25 }, { kind: "combat", minutes: 55 },
  ], payoff: 15 },
} as const;

const LEGACY_ONE_HOUR_PACING = {
  opening: 10, beats: [{ kind: "puzzle", minutes: 20 }, { kind: "combat", minutes: 25 }], payoff: 5,
} as const;

const key = z.string().min(1).max(80);
const detail = z.string().trim().min(1).max(1000);

export const MIN_CAMPAIGN_PLAYERS = 1;
export const MAX_CAMPAIGN_PLAYERS = 8;
export const DEFAULT_PARTY_RANGE = { min: 3, max: 5 };
const partySize = z.number().int().min(MIN_CAMPAIGN_PLAYERS).max(MAX_CAMPAIGN_PLAYERS);
export const PartyRangeSchema = z.object({ min: partySize, max: partySize })
  .refine(({ min, max }) => min <= max, { path: ["max"], message: "Maximum players must be at least the minimum." });

export const MAX_CHARACTER_LEVEL = 20;
export const CharacterLevelSchema = z.number().int().min(1).max(MAX_CHARACTER_LEVEL);
export const DEFAULT_CAMPAIGN_LEVEL_RANGE = { min: 1, max: 1 };
export const CampaignLevelRangeSchema = z.object({ min: CharacterLevelSchema, max: CharacterLevelSchema })
  .refine(({ min, max }) => min <= max, { path: ["max"], message: "Final level must be at least the starting level." });
export type CampaignLevelRange = z.infer<typeof CampaignLevelRangeSchema>;

export const CAMPAIGN_SCOPE = {
  "one-off": { acts: 1, areas: 3, npcs: 2, encounters: 2, sideStories: 1, history: 1, puzzles: 1, traps: 1, rewards: 1 },
  short: { acts: 2, areas: 4, npcs: 3, encounters: 4, sideStories: 2, history: 2, puzzles: 1, traps: 1, rewards: 2 },
  medium: { acts: 3, areas: 5, npcs: 4, encounters: 7, sideStories: 3, history: 3, puzzles: 2, traps: 2, rewards: 3 },
  long: { acts: 4, areas: 6, npcs: 5, encounters: 12, sideStories: 4, history: 4, puzzles: 3, traps: 3, rewards: 4 },
} as const;

const monsterRoster = z.array(key).max(6);
const PlannedSkillCheckSchema = SkillCheckSchema.omit({ advantage: true, disadvantage: true });
const skillChallenges = z.array(z.object({
  access:z.object({
    container:key,source:key,puzzle:z.number().int().min(0).max(7),
    failureState:z.enum(["broken","stuck"]),
  }).optional().describe("Careful access to a container with a freely readable written puzzle source. Both results leave the clue readable; the roll determines damage or an extra benefit. Name both objects exactly."),
  commands: z.array(detail).min(1).max(5).optional().describe("Explicit player actions that attempt this particular check, without conditions."),
  parallelObservations:z.array(key).min(1).max(8).optional().describe("Exact public observation commands unaffected by either result of this task."),
  coverAt: key.optional().describe("Area ID where success grants a sheltered approach for one encounter. Omit unless explicitly earned."),
  areaId: key.optional().describe("Where the check occurs, which may differ from the milestone area."),
  requiresFact:key.optional().describe("ID of the local discovery required before offering this check."),
  trigger: detail.describe("The situation and hero's approach that make this check relevant."),
  check: PlannedSkillCheckSchema,
  success: detail.describe("What the heroes gain or can do differently on success."),
  setback: detail.describe("A concrete cost or complication on failure and a way play can continue."),
  sharedMiss: detail.optional().describe("Personal miss when heroes attempt the same 'Catch the …' or 'Study the …' command together and a teammate succeeds. The shared setback applies only if everyone fails."),
})).min(2).max(4).describe("Distinct opportunities for consequential skill checks on the act's main route.");
const milestone = z.object({ areaId: key, objective: detail, skillChallenges: skillChallenges.optional() });
const clue = z.object({ revelation: detail, discovery: detail, fallback: detail });
const climax = z.object({
  // Any one route suffices. Empty requirements allow a direct approach.
  routes: z.array(z.object({
    approach: detail, consequence: detail,
    requiresHandoff:key.optional().describe("Optional extra ending only. Exact keepsake item already handed to its local recipient."),
    readyTarget:key.optional().describe("Only if a route requires a physical selection before battle: plain noun phrase for 'Ready ...'. Omit for unrestricted routes."),
    objective: z.object({ condition: key, commands: z.array(key).min(1).max(6), result: z.string().trim().min(4).max(200),
      resource:key.optional().describe("Exact public noun phrase for a resource spent by this operation."),
      explanation: z.string().max(240).optional(), aftermath: z.string().max(300).optional() }).optional(),
    discovery: z.number().int().min(0).max(11).optional(),
    puzzle: z.number().int().min(0).max(7).optional(),
    blockedByEvent: z.number().int().min(0).max(7).optional(),
  })).min(1).max(4).optional(),
  encounterIndex: z.number().int().min(0).max(15).describe("Zero-based index of the final act's main-story combat encounter."),
  decision: detail.describe("What the revelation lets the heroes decide, with meaningful trade-offs."),
  payoff: detail.describe("What the heroes can see afterward that shows how their choices changed the outcome."),
  requiredBattle: z.object({
    identities:z.array(key).min(1).max(8).optional().describe("Names or short labels of actual opposing participants, not obstacles or bystanders."),
    afterPuzzle: z.number().int().nonnegative().optional().describe("Zero-based puzzle index only if the fight requires its solution or accepted bypass."),
    solveCover:z.literal(true).optional().describe("A verified solution at this site grants half cover in the party's starting zone for the next fight."),
    warning:z.object({
      text:z.string().trim().min(10).max(320),question:z.string().trim().min(5).max(200),
      confront:key,inspect:key,
      containment:z.object({command:key,result:z.string().trim().min(10).max(300)}).optional()
        .describe("A public, physically established way to contain the threat before initiative without spending the final resource. Result begins with a verb after the actor name."),
    }).optional().describe("Public encounter introduction after the local prerequisite. Use {count} for the active enemy count."),
    opposition: detail.describe("The established hostile force that must be defeated in battle to achieve the main objective, and why it will not stand down."),
    leverage: detail.describe("How earlier choices can change the fight's starting conditions, allies, or risks."),
    escalation: detail.describe("What the same foe does if the heroes delay, bypass its position, or abandon the objective."),
  }).optional().describe("Required for new one-offs; omit for longer campaigns."),
});
const encounter = z.object({
  areaId: key,
  kind: z.enum(["combat", "social", "exploration", "hazard"]),
  setup: detail,
  objective: detail,
  monsterKeys: monsterRoster,
  alternatives: detail,
});
const encounterPrep = z.object({
  mission:BattleMissionSchema.optional(),
  opponentLabel:z.string().trim().min(2).max(40).optional().describe("Public singular role shared by this encounter's unnamed opponents."),
  passage:z.object({
    to:key.describe("Adjacent area ID guarded on the onward route."),
    defenders:z.string().trim().regex(/^[a-z]{2,30}s$/).describe("One lowercase plural role used in the scene."),
    motive:z.string().trim().min(1).max(180).describe("Why these defenders might allow passage."),
    boundary:z.string().trim().min(1).max(180).describe("What they still refuse even on success."),
    dc:z.number().int().min(5).max(30),
  }).optional().describe("One-off only: an earlier combat guarding one exit, negotiable with Persuasion alone. Omit for tolls, bargains, conditional access or the climax."),
  layout: EncounterPresetSchema.optional(),
  challenge: z.object({
    kind: z.enum(["hold", "escape", "protect"]),
    rounds: z.number().int().min(1).max(20), goal: detail, success: detail, failure: detail,
    teamBonus:z.object({
      minPlayers:partySize, byRound:z.number().int().min(1).max(20),
      reward:z.string().trim().min(1).max(100), missed:z.string().trim().min(1).max(100),
      publicCoda:z.string().trim().min(1).max(140).optional(),
    }).optional().describe("Optional public flourish for a timely protect victory with every hero standing. Never gates the main quest."),
  }).optional(),
  act: z.number().int().min(1).max(12),
  trigger: detail,
  aftermath: detail,
  partyVariants: z.array(z.object({ players: partySize, monsterKeys: monsterRoster.min(1) })).max(MAX_CAMPAIGN_PLAYERS - 1),
  reserveRosters:z.array(z.object({players:partySize,monsterKeys:monsterRoster.min(1),
    preferredFor:z.enum(["standard","challenging"]).optional()
      .describe("Optional first candidate for a fresh party on this difficulty only. Requires full encounter review."),
  })).max(16).optional()
    .describe("Optional same-count statistics for unnamed finale opponents, in review order. Preserve their public identities."),
});
const puzzle = z.object({
  areaId: key, title: detail, setup: detail, clues: detail, solution: detail, fallback: detail,
  context: detail.optional().describe("Publicly visible obstacle, why it matters and where the controls are. No answers, hidden information or outcomes."),
  writtenSources:z.array(key).min(1).max(8).optional().describe("Names of freely readable objects in setup, each with one 'The <name> says ...' clue. No witnesses or gated sources."),
  mechanics: z.object({
    // Compiled controls. Positions are indexes in left-to-right order.
    // Omitted on older plans and on independently authored mechanisms.
    keyBank: z.object({
      circuits:z.array(key).length(3), target:key,
      wrongPress:z.literal("lock"), directPins:z.literal(true),
    }).optional(),
    socketBoard:z.object({reset:z.literal("free"),commit:z.literal("handle"),
      vocabulary:z.object({labels:z.array(key).length(3),target:key}).optional()
        .describe("Public labels in arbitrary order and the requested function. Never encode the solution order."),
      wrongCommit:z.literal("lock").optional(),
      previews:z.array(z.enum(["blue","amber","green"])).length(3)}).optional(),
    proof: z.object({
      evidence: detail, condition: detail, result: z.string().trim().min(3).max(180),
      requirements: z.array(z.array(key).min(1).max(8)).min(2).max(5),
    }).optional(),
    orientation: z.string().trim().min(12).max(360).optional().describe("Read-aloud controls, goal and relative positions. No solution or hidden evidence."),
    moves: z.array(z.object({
      at: z.number().int().min(0).max(3), action: key, response: z.string().trim().min(3).max(180),
      attempt: z.string().trim().min(4).max(120).optional().describe("Reversible test only: present-tense verb phrase following a hero name, no result."),
      effect: z.enum(["advance", "test", "reset", "bypass"]),
      locksUntilBypass:z.literal(true).optional().describe("Only for an irreversible wrong commitment. Omit on safe tests."),
      pendingCommand: detail.optional().describe("For a bypass that defers its effect, exact later objective command that fulfills this commitment."),
      demonstration: detail.optional().describe("For a reversible socket preview only: spoken result of pulling the handle at this setting, including free reset."),
    })).min(2).max(16).optional(),
    steps: z.array(z.string().trim().min(1).max(140)).min(1).max(4).optional(),
    rule: detail, misconception: detail, distinguishingTest: detail, partialFeedback: detail,
    alternative: detail, bypassCost: detail,
    crossingExit:key.optional().describe("Area reached through the open gate when solving a crossing seals both unused paths."),
    inputFrom:z.object({puzzle:z.number().int().min(0).max(7),item:key}).optional()
      .describe("An earlier local station supplies this item on either solve or bypass."),
    accessibleAfter:z.object({kind:z.enum(["combat","puzzle"]),index:z.number().int().nonnegative()}).optional()
      .describe("Earlier local battle or puzzle that exposes this station."),
    brokenSpare:z.string().regex(/^[a-z]+(?: [a-z]+){0,3}$/).max(60).optional()
      .describe("Public spare broken by an immediate bypass. Only when all route aftermaths remain valid without it."),
  }),
  hints: z.object({
    notice: z.string().trim().min(1).max(200).describe("A gentle nudge toward an observable detail."),
    compare: z.string().trim().min(1).max(200).describe("A stronger hint linking two clues without giving the answer."),
  }),
});
const preparation = z.object({
  invitations: z.array(z.object({
    areaId: key, aptitudes: z.array(key).min(1).max(8), opportunity: detail, dilemma: detail,
    payoff: detail, npc: z.number().int().nonnegative().optional(),
  })).max(16).optional(),
  branches: z.array(z.object({
    areaId: key, subject: key, commands: z.array(key).min(1).max(6),
    immediateHelp:z.literal(true).optional().describe("The local witness immediately attempts the requested catch. Only the negotiation result applies."),
    warning:z.object({command:key,result:z.string().trim().min(8).max(120)}).optional().describe("Optional simultaneous public warning by the same helper."),
    requestAreas: z.array(key).max(8).optional(),
    dispatch: z.object({ commands: z.array(key).min(1).max(6), result: detail }).optional(),
    success: detail, failure: detail, delay: detail, negotiation: detail, detour: detail,
    publicCoda:z.object({success:z.string().trim().min(10).max(160),failure:z.string().trim().min(10).max(160),
      credited:z.string().trim().min(10).max(160).optional().describe("Success line with {hero} for one publicly witnessed helper.")})
      .optional().describe("One sentence per outcome, only for a public skill check witnessed by every ending listener."),
    followUps: z.array(z.object({ outcome: z.enum(["success","failure","delay","negotiation","detour"]),
      areaId: key, subject: key, change: z.string().trim().min(4).max(400), condition: key.optional() })).max(10).optional(),
    affects: key, minutes: z.number().int().positive(), npc: z.number().int().nonnegative().optional(),
  })).max(16).optional(),
  mysteries: z.array(z.object({
    truth: detail, timeline: detail, motive: detail, contradiction: detail,
    leads: z.array(z.object({ areaId: key, source: key, clue: detail })).min(3).max(6),
  })).max(8).optional(),
  history: z.array(z.object({ event: detail, presentDayImpact: detail })).min(1).max(8),
  puzzles: z.array(puzzle.partial({ hints: true, mechanics: true })).max(8),
  developments: z.array(z.object({
    areaId: key, subject: key, change: z.string().trim().min(1).max(400),
    trigger: z.enum(["elapsed", "departure", "puzzle", "return"]),
    puzzleOutcome: z.enum(["solved","bypassed","either"]).optional(),
    minutes: z.number().int().min(1).max(525600).optional(),
    puzzle: z.number().int().min(0).max(7).optional(),
    preventedByPuzzle: z.number().int().min(0).max(7).optional(),
    npc: z.number().int().min(0).max(15).optional(),
  })).max(8).optional(),
  traps: z.array(z.object({
    areaId: key, title: detail, warning: detail, trigger: detail, bypass: detail, consequence: detail,
  })).min(1).max(8),
  rewards: z.array(z.object({
    areaId: key, title: detail, condition: detail, loot: detail,
  })).min(1).max(12),
  partyGuidance: detail,
});

export const CampaignBlueprintSchema = z.object({
  nearby:z.array(z.object({
    areaId:key,
    details:z.array(z.object({subject:key,finding:detail,reaction:z.string().trim().min(1).max(240).optional()})).max(6),
    cache:z.object({
      rank:z.number().int().min(1).max(16).optional(),
      searchLabel:key.optional(),
      gear:z.enum(["equipment:thieves-tools","equipment:healers-kit","equipment:mirror-steel","equipment:tinderbox"]).optional(),
      interaction:z.object({verb:z.enum(["Cross","Lift","Pull","Turn"]),part:key}).optional(),
      subject:key,warning:detail,inside:detail,
      glimpse:z.object({afterFact:key,line:z.string().trim().min(1).max(160)}).optional()
        .describe("Optional single sentence connecting a local inspection fact ID to the visible object. Omit unless the finding gives a direct sightline or sound. Never reveal contents or danger."),
      trap:z.object({
        sign:detail,mechanism:detail,bypass:key,release:detail,miss:detail,
        aftermath:z.object({recent:detail,later:detail}).optional(),
        effect:z.enum(["impact","tangle","alarm","powder"]),
      }).optional(),
    }).optional(),
  })).max(16).optional(),
  environment: detail,
  openingAreaId: key,
  areas: z.array(z.object({
    id: key,
    name: detail,
    description: detail,
    arrivals: z.object({ first: detail, peaceful: detail, urgent: detail, setback: detail, changed: detail }).optional(),
    movingItems:z.object({
      portable:z.literal(true).optional().describe("A successful individual catch leaves a portable story object with the catcher."),
      singular:key,plural:key,direction:key,destination:key,
      source:key.optional(),topics:z.array(key).max(8).optional(),hazard:key.optional(),
      motion:z.string().min(10).max(140).optional(),concealed:z.string().min(10).max(100).optional(),
      outside:z.string().min(10).max(140),inside:z.string().min(10).max(140),arrival:z.string().min(10).max(140),
      check:PlannedSkillCheckSchema,
      question:z.string().min(8).max(160),suggestions:z.array(key).length(2),
    }).optional().describe("First physical round. Enough separate, freely openable moving objects for each hero. One catch never rescues the whole group."),
    jointCleanup:z.object({
      clearFirst:z.object({clear:key,seal:key}).optional().describe("Shared clearing followed by one hero sealing the spill. Use imperative phrases without punctuation."),
      commands:z.array(z.string().trim().min(5).max(160)).min(1).max(8),
      changes:z.array(z.object({subject:key,result:z.string().trim().min(10).max(150)})).length(2),
      question:z.string().trim().min(8).max(160),
      suggestions:z.array(z.string().trim().min(3).max(120)).length(2),
    }).optional().describe("Two compatible requests to contain a spill and clear debris using freely available materials."),
    observations: z.array(z.object({
      factId: key.optional(),
      requiresFact: key.optional(),
      alternativeFact:key.optional().describe("Another local discovery that independently reveals this same lead."),
      kind: z.enum(["inspect","read","ask","collect","test"]).optional(),
      steadyToRead:z.object({hazard:key,above:z.array(key).max(4).optional()}).optional().describe("A flapping public notice that two readers can steady in place without taking it."),
      readableAfter:z.array(key).max(8).optional().describe("Local branch and follow-up subjects that leave this public text and its leads unchanged."),
      publicIntroduction:z.literal(true).optional().describe("Only an opening witness's unconditional public answer."),
      publicReply:z.literal(true).optional().describe("An unconditional local witness account, without terms or state changes."),
      onArrival:z.literal(true).optional().describe("Offer the first public command when the party first enters."),
      commands: z.array(key).min(1).max(5).optional(),
      requires: z.string().max(300).optional(),
      subjects: z.array(key).min(1).max(4),
      finding: z.string().trim().min(10).max(300),
      reaction: z.string().trim().min(1).max(240).optional().describe("Optional public sensory detail or reaction after this finding. No new evidence, actions, instructions or state changes."),
      closeStudy: z.object({subject:key,finding:detail}).optional().describe("Separate evidence for a successful Investigation of this discovered object. Never part of the first observation."),
      keepsake:z.object({item:z.string().trim().regex(/^[\p{L} -]{2,52}$/u),recipient:z.number().int().nonnegative(),
        response:z.string().trim().min(8).max(200),coda:z.string().trim().min(8).max(240).optional()}).optional().describe("Optional unattended story prop visible in this finding. Only the holder can hand it to the named NPC after their local account. No gear or magical effects."),
      question: z.string().trim().min(8).max(160),
      suggestions: z.array(z.string().trim().min(3).max(120)).length(2),
    })).max(8).optional(),
    geography: z.object({ entry: detail, distances: detail, elevation: detail, sight: detail, concealed: detail,
      objects: detail, hazards: detail }).optional(),
    discovery: detail.optional().describe("Private first-visit preparation: what heroes can interact with on arrival and what different approaches reveal"),
    atmosphere: z.string().trim().min(1).max(200).optional().describe("Two sensory anchors from everyday life here, not extra clues."),
    scene: z.object({ goal: detail, obstacle: detail, pressure: detail, evidence: detail, choice: detail,
      departure: detail, complete: detail, consequence: detail }).optional(),
    pronunciation: z.string().trim().min(1).max(80).optional(),
  })).min(1).max(16),
  routes: z.array(z.object({ from: key, to: key, description: detail,
    travelHint:z.string().trim().min(1).max(100).optional().describe("Public wayfinding text shown beside this forward travel choice."),
    afterPuzzle: z.number().int().min(0).max(7).optional().describe("Forward travel requires this puzzle to be solved or bypassed."),
    publicArrival:z.literal(true).optional().describe("Speak this route description once on first arrival in the forward direction. No hidden clues or conditions."),
    partyTravelMinutes:z.number().int().min(1).max(60).optional()
      .describe("Opt in to unanimous public party movement on this edge. Omit for host-controlled travel."),
  })).max(40),
  mainStory: z.object({
    conflict: detail,
    stakes: detail,
    milestones: z.array(milestone.extend({ clue: clue.optional() })).min(1).max(12),
    climax: climax.optional(),
    endings: z.array(detail).min(2).max(5),
  }),
  sideStories: z.array(z.object({
    title: detail,
    areaId: key,
    hook: detail,
    outcome: detail,
  })).max(8),
  npcs: z.array(z.object({
    name: detail,
    offer:z.object({item:key,promise:key,terms:z.string().trim().min(8).max(180)})
      .optional().describe("For a physical item offered for a promise: plain item name, verb phrase the hero must promise, and exact spoken terms containing both. No other conditions."),
    role: detail,
    motive: detail,
    conversation: z.object({ knows: detail, suspects: detail, mistaken: detail, conceals: detail, trade: detail, initiates: detail,
      voice: detail.optional(), reaction: detail.optional(), changesMind: detail.optional(), routine: detail.optional() }).optional(),
    agenda: z.object({ fear: detail, belief: detail, offstage: detail, leverage: detail }).optional(),
    areaId: key,
    portrayal: z.string().trim().min(1).max(300).optional().describe("Voice, habit, limits of firsthand knowledge and what could change their attitude."),
    pronunciation: z.string().trim().min(1).max(80).optional(),
  })).min(1).max(16),
  encounters: z.array(encounter.extend({ prep: encounterPrep.optional() })).min(1).max(16),
  detourGuidance: detail,
  preparation: preparation.optional(),
  oneOffRoute: z.array(z.object({
    kind: z.enum(["investigation", "puzzle", "combat"]),
    index: z.number().int().min(0).max(15)
      .describe("Zero-based index in preparation.puzzles for puzzles or in encounters for combat and investigation (exploration encounter)."),
  })).min(2).max(6).optional().describe("Ordered main-route beats for a timed one-off, ending in the climax battle."),
});

export function oneOffPacing(hours: OneOffHours, route: z.infer<typeof CampaignBlueprintSchema>["oneOffRoute"]) {
  // Older one-hour plans have a two-beat route and still use their original timing.
  if (hours === 1 && route?.length === 2 && route[0].kind === "puzzle" && route[1].kind === "combat") {
    return LEGACY_ONE_HOUR_PACING;
  }
  const budget=ONE_OFF_PACING[hours];
  // Preserve duration while allowing investigation in place of a device.
  if(!route?.some((b,i)=>b.kind==="investigation" && budget.beats[i]?.kind==="puzzle")) return budget;
  return {...budget,beats:budget.beats.map((b,i)=>b.kind==="puzzle" && route[i]?.kind==="investigation"
    ? {...b,kind:"investigation" as const} : b)};
}

// Existing plans and backups may omit the new fields; generation must supply them.
export const GeneratedBlueprintSchema = CampaignBlueprintSchema.extend({
  areas: z.array(CampaignBlueprintSchema.shape.areas.element.required({ atmosphere: true })).min(1).max(16),
  npcs: z.array(CampaignBlueprintSchema.shape.npcs.element.required({ portrayal: true })).min(1).max(16),
  mainStory: CampaignBlueprintSchema.shape.mainStory.extend({
    milestones: z.array(milestone.extend({ clue, skillChallenges })).min(1).max(12),
    climax,
  }),
  encounters: z.array(encounter.extend({ prep: encounterPrep })).min(1).max(16),
  preparation: preparation.extend({ puzzles: z.array(puzzle).max(8) }),
});

const entryIndex = z.number().int().min(0).max(15);
export const CampaignPlanSchema = CampaignBlueprintSchema.extend({
  prepared: z.object({
    id: key,
    alternatePuzzles: z.literal(true).optional(),
    shortWorld: detail.optional(),
    conversationCoda:z.object({npc:entryIndex,factId:key,text:detail}).optional(),
  }).optional(),
  ruleset: z.literal(RULESET),
  length: CampaignLengthSchema,
  partyRange: PartyRangeSchema.optional(),
  levelRange: CampaignLevelRangeSchema.optional(),
  oneOffHours: OneOffHoursSchema.optional(),
}).superRefine((plan, ctx) => {
  const areaIds = new Set(plan.areas.map((area) => area.id));
  const coda=plan.prepared?.conversationCoda;
  if(coda && !plan.areas.find(a=>a.id===plan.npcs[coda.npc]?.areaId)?.observations?.some(o=>o.kind==="ask" && o.factId===coda.factId))
    ctx.addIssue({code:"custom",path:["prepared","conversationCoda"],message:"The speaker needs a local conversation."});
  plan.mainStory.milestones.forEach((m,i) => m.skillChallenges?.forEach((s,j) => {
    if(s.requiresFact && !plan.areas.find(a=>a.id===(s.areaId??m.areaId))?.observations?.some(o=>o.factId===s.requiresFact))
      ctx.addIssue({code:"custom",path:["mainStory","milestones",i,"skillChallenges",j,"requiresFact"],
        message:"Reference a discovery in the check's area."});
    if (s.coverAt && !areaIds.has(s.coverAt)) ctx.addIssue({code:"custom",path:["mainStory","milestones",i,"skillChallenges",j,"coverAt"],
      message:"Use an existing encounter area."});
    if (s.areaId && !areaIds.has(s.areaId)) ctx.addIssue({code:"custom",path:["mainStory","milestones",i,"skillChallenges",j,"areaId"],
      message:"Use the area where this check can be attempted."});
  }));
  const issue = (path: string | (string | number)[], message: string) =>
    ctx.addIssue({ code: "custom", path: typeof path === "string" ? [path] : path, message });
  if (plan.length === "one-off" && plan.levelRange && plan.levelRange.min !== plan.levelRange.max) {
    issue("levelRange", "One-off campaigns require a single character level.");
  }
  if (areaIds.size !== plan.areas.length) issue("areas", "Area IDs must be unique.");
  const portable=new Set<string>();
  plan.areas.forEach((area,i)=>{
    const facts=new Map<string,NonNullable<typeof area.observations>[number]>();
    const path=["areas",i,"observations"];
    for(const observation of area.observations ?? []) {
      if(observation.keepsake) {
        const {item,recipient}=observation.keepsake;
        const npc=plan.npcs[recipient];
        if(observation.kind!=="inspect" || !npc || item!==item.toLowerCase() || portable.has(item) ||
            !plan.areas.some(a=>a.id===npc.areaId && a.observations?.some(o=>o.publicReply && o.subjects[0]===npc.name)))
          issue(path,"A portable discovery needs one unique lowercase item, an inspection and a local recipient with a public reply.");
        portable.add(item);
      }
      if(!observation.factId) continue;
      if(facts.has(observation.factId)) issue(path,"Fact IDs must be unique within an area.");
      facts.set(observation.factId,observation);
    }
    for(const observation of area.observations ?? []) {
      if(observation.alternativeFact && (!observation.requiresFact || !facts.has(observation.alternativeFact)))
        issue(path,"An alternative needs a primary prerequisite and a local source.");
      if(!observation.requiresFact) continue;
      const source=facts.get(observation.requiresFact);
      if(!source || source.finding!==observation.requires) issue(path,"The prerequisite must name its local source and evidence.");
      const cycle=(id:string|undefined,seen=new Set<string>()):boolean=>{
        if(!id) return false;
        if(seen.has(id)) return true;
        const next=new Set(seen).add(id),o=facts.get(id);
        return cycle(o?.requiresFact,next) || cycle(o?.alternativeFact,next);
      };
      if(cycle(observation.factId)) issue(path,"Discoveries cannot require each other in a cycle.");
    }
  });
  plan.routes.forEach((edge,i)=>{
    if(edge.afterPuzzle!==undefined && plan.preparation?.puzzles[edge.afterPuzzle]?.areaId!==edge.from)
      issue(["routes",i,"afterPuzzle"],"An exit must be unlocked from its starting area.");
  });
  if(plan.nearby && (new Set(plan.nearby.map(n=>n.areaId)).size!==plan.nearby.length ||
      plan.nearby.some(n=>!areaIds.has(n.areaId)))) issue("nearby","Use one nearby collection per existing area.");
  const events = plan.preparation?.developments ?? [];
  const prerequisite = plan.mainStory.climax?.requiredBattle?.afterPuzzle;
  if (prerequisite !== undefined && !plan.preparation?.puzzles[prerequisite])
    issue(["mainStory","climax","requiredBattle","afterPuzzle"], "Use an existing puzzle index.");
  for (const [i, event] of events.entries()) {
    if (!areaIds.has(event.areaId) || (event.trigger === "elapsed" && !event.minutes) ||
        (event.trigger === "puzzle" && event.puzzle === undefined) ||
        (event.trigger !== "puzzle" && event.puzzleOutcome !== undefined) ||
        [event.puzzle, event.preventedByPuzzle].some((n) => n !== undefined && !plan.preparation?.puzzles[n]) ||
        (event.npc !== undefined && !plan.npcs[event.npc])) {
      issue(["preparation", "developments", i], "Use a known area, NPC and puzzle, and supply the trigger's minutes or puzzle index.");
    }
  }
  for (const [i, route] of (plan.mainStory.climax?.routes ?? []).entries()) {
    if(route.requiresHandoff) {
      const matches=plan.areas.flatMap(a=>a.observations??[]).filter(o=>o.keepsake?.item===route.requiresHandoff);
      const finale=plan.mainStory.climax!;
      if(matches.length!==1 || plan.npcs[matches[0].keepsake!.recipient]?.areaId!==plan.encounters[finale.encounterIndex]?.areaId ||
          finale.routes!.filter(r=>!r.requiresHandoff).length<2)
        issue(["mainStory","climax","routes",i,"requiresHandoff"],"An extra ending needs a unique keepsake, a recipient at the finale and two ordinary choices.");
    }
    if ((route.discovery !== undefined && !plan.mainStory.milestones[route.discovery]) ||
        (route.puzzle !== undefined && !plan.preparation?.puzzles[route.puzzle]) ||
        (route.blockedByEvent !== undefined && !events[route.blockedByEvent])) {
      issue(["mainStory", "climax", "routes", i], "Use existing zero-based milestone, puzzle and development indices.");
    }
  }
  if (!areaIds.has(plan.openingAreaId)) issue("openingAreaId", "Opening area is missing.");
  for (const [path, locations] of [
    ["milestones", plan.mainStory.milestones],
    ["sideStories", plan.sideStories],
    ["npcs", plan.npcs],
    ["encounters", plan.encounters],
    ["puzzles", plan.preparation?.puzzles ?? []],
    ["traps", plan.preparation?.traps ?? []],
    ["rewards", plan.preparation?.rewards ?? []],
  ] as const) {
    if (locations.some(({ areaId }) => !areaIds.has(areaId))) {
      issue(path, "Every location must reference an area on the map.");
    }
  }
  if (plan.routes.some(({ from, to }) =>
    from === to || !areaIds.has(from) || !areaIds.has(to),
  )) issue("routes", "Routes must connect two different existing areas.");

  const reachable = new Set([plan.openingAreaId]);
  for (const _area of plan.areas) {
    for (const { from, to } of plan.routes) {
      if (reachable.has(from)) reachable.add(to);
      if (reachable.has(to)) reachable.add(from);
    }
  }
  if (plan.areas.some(({ id }) => !reachable.has(id))) {
    issue("routes", "Every area must be reachable from the opening area.");
  }

  if (plan.mainStory.climax) {
    const confrontation = plan.encounters[plan.mainStory.climax.encounterIndex];
    if (confrontation?.kind !== "combat" || confrontation.prep?.act !== plan.mainStory.milestones.length) {
      issue(["mainStory", "climax", "encounterIndex"], "Link the climax to a combat encounter in the final act.");
    }
  }

  const { oneOffHours, oneOffRoute } = plan;
  plan.preparation?.puzzles.forEach((p,i)=>{
    const position=oneOffRoute?.findIndex(b=>b.kind==="puzzle" && b.index===i)??-1;
    const earlier=(kind:"combat"|"puzzle",index:number)=>position>0 &&
      oneOffRoute?.slice(0,position).some(b=>b.kind===kind && b.index===index) &&
      (kind==="combat"?plan.encounters[index]:plan.preparation?.puzzles[index])?.areaId===p.areaId;
    const {inputFrom,accessibleAfter}=p.mechanics??{};
    if(inputFrom && !earlier("puzzle",inputFrom.puzzle) ||
        accessibleAfter && !earlier(accessibleAfter.kind,accessibleAfter.index))
      issue(["preparation","puzzles",i,"mechanics"],"A station prerequisite must precede it in the same area.");
  });
  if (plan.length !== "one-off" && oneOffHours !== undefined) {
    issue("oneOffHours", "Only one-off campaigns have a target duration in hours.");
  }
  if (oneOffHours !== undefined) {
    const { beats } = oneOffPacing(oneOffHours, oneOffRoute);
    if (!plan.preparation || !oneOffRoute || oneOffRoute.length !== beats.length ||
      beats.some(({ kind }, i) => oneOffRoute[i]?.kind !== kind)) {
      issue("oneOffRoute", `Prepare the ${oneOffHours}-hour main route in this order: ${beats.map(({ kind }) => kind).join(", ")}.`);
    } else {
      const seen = new Set<string>();
      for (const [i, { kind, index }] of oneOffRoute.entries()) {
        const ref = `${kind}:${index}`;
        const exists = kind === "puzzle"
          ? !!plan.preparation.puzzles[index]
          : plan.encounters[index]?.kind === (kind === "investigation" ? "exploration" : "combat");
        if (!exists || seen.has(ref)) issue(["oneOffRoute", i], "Reference a distinct prepared puzzle, exploration encounter for investigation, or combat encounter.");
        seen.add(ref);
      }
      if (oneOffRoute.at(-1)?.index !== plan.mainStory.climax?.encounterIndex) {
        issue("oneOffRoute", "End the main route with the linked climax battle.");
      }
    }
  } else if (oneOffRoute) {
    issue("oneOffRoute", "A paced main route requires a one-off target duration.");
  }

  const { partyRange, preparation } = plan;
  if (!partyRange && !preparation) return;
  if (!partyRange || !preparation) {
    issue("preparation", "Prepared campaigns require both campaign material and a player range.");
    return;
  }
  const scope = CAMPAIGN_SCOPE[plan.length];
  const { milestones } = plan.mainStory;
  if (milestones.length !== scope.acts || milestones.some(({ clue }) => !clue)) {
    issue(["mainStory", "milestones"], `Prepare exactly ${scope.acts} acts with a revelation and two ways to discover it in each.`);
  }
  for (const [path, entries] of [
    ["areas", plan.areas], ["npcs", plan.npcs], ["encounters", plan.encounters],
    ["sideStories", plan.sideStories], ["history", preparation.history],
    ["puzzles", preparation.puzzles], ["traps", preparation.traps], ["rewards", preparation.rewards],
  ] as const) {
    if(path==="puzzles" && oneOffHours && oneOffRoute?.length && !oneOffRoute.some(b=>b.kind==="puzzle")) continue;
    if (entries.length < scope[path]) issue(path, `Prepare at least ${scope[path]} ${path}.`);
  }
  const coveredActs = new Set<number>();
  for (const [index, { kind, prep }] of plan.encounters.entries()) {
    const path = ["encounters", index, "prep"];
    if (!prep || prep.act > scope.acts) {
      issue(path, "Assign the encounter to an existing act and prepare its trigger and aftermath.");
      continue;
    }
    coveredActs.add(prep.act);
    const sizes = new Set(prep.partyVariants.map(({ players }) => players));
    const expected = kind === "combat" ? partyRange.max - partyRange.min : 0;
    if (prep.partyVariants.length !== expected || sizes.size !== expected ||
      [...sizes].some((size) => size <= partyRange.min || size > partyRange.max)) {
      issue([...path, "partyVariants"], "Provide one combat roster for each configured size above the minimum, and none for noncombat.");
    }
  }
  if (coveredActs.size !== scope.acts) issue("encounters", "Every act needs a prepared encounter.");
  if (!plan.encounters.some(({ kind }) => kind === "combat")) issue("encounters", "Prepare at least one combat encounter.");
});
export type CampaignPlan = z.infer<typeof CampaignPlanSchema>;

export function plannedPartySize(range: { min: number; max: number }, rosterSize: number): number {
  return Math.min(range.max, Math.max(range.min, rosterSize));
}

export function encounterMonsters(encounter: CampaignPlan["encounters"][number], size: number): string[] {
  return encounter.prep?.partyVariants.find(({ players }) => players === size)?.monsterKeys ?? encounter.monsterKeys;
}

export const MIN_DECISION_SECONDS = 5;
export const MAX_DECISION_SECONDS = 300;
export const DEFAULT_DECISION_SECONDS = 30;
export const DecisionTimeSecondsSchema = z.number().int().min(MIN_DECISION_SECONDS).max(MAX_DECISION_SECONDS);

export const StoryDetailSchema = z.enum(["concise", "balanced", "rich"]);
export type StoryDetail = z.infer<typeof StoryDetailSchema>;
export const DEFAULT_STORY_DETAIL: StoryDetail = "balanced";

export const StoryLanguageSchema = z.enum(["adult", "youth", "children"]);
export type StoryLanguage = z.infer<typeof StoryLanguageSchema>;
export const DEFAULT_STORY_LANGUAGE: StoryLanguage = "adult";
export const STORY_LANGUAGE_LABELS: Record<StoryLanguage, string> = {
  adult: "Adult",
  youth: "Youth",
  children: "Children",
};

export const DisruptiveActionsSchema = z.enum(["consequences", "redirect", "guided"]);
export type DisruptiveActions = z.infer<typeof DisruptiveActionsSchema>;
export const DEFAULT_DISRUPTIVE_ACTIONS: DisruptiveActions = "consequences";

export const DEFAULT_SPLIT_SCENE_TURNS = 2;
export const SplitSceneTurnsSchema = z.number().int().min(1).max(3);
export const DEFAULT_DECISION_LEADER_LIMIT = 3;
export const DecisionLeaderLimitSchema = z.union([z.number().int().positive().safe(), z.literal("all"), z.literal("individual")]);
export type DecisionLeaderLimit = z.infer<typeof DecisionLeaderLimitSchema>;


// Leave room for the narrator's choices plus unfinished local observations,
// written sources, a check and an exit. Indices survive rolls and archives.
export const MAX_DECISION_CHOICES=24;
export const RequestDecisionSchema = z.object({
  playerId: key.nullable().describe("A player seat ID for an individual decision, or null for a shared decision."),
  scene: z.string().trim().min(1).max(120).optional()
    .describe("Exact recorded location to prompt when the party is split. Defaults to the current scene."),
  responders: z.array(key).min(1).optional()
    .describe("With playerId null, limit the question to these seats in the same scene. Omit for everyone in the scene."),
  question: z.string().trim().min(1).max(500),
  suggestions: z.array(z.string().trim().min(1).max(160)).max(MAX_DECISION_CHOICES),
  suggestionAudiences: z.array(z.array(key).min(1).nullable()).max(MAX_DECISION_CHOICES).optional()
    .describe("One entry per suggestion: null if any prompted hero can choose it, otherwise the player seat IDs of eligible heroes. Restrict by capability or ownership, never by knowledge of narrated discoveries."),
  suggestionChecks: z.array(PlannedSkillCheckSchema.nullable()).max(MAX_DECISION_CHOICES)
    .describe("Private skill check plan in suggestions order: one check with base DC or null for no skill roll, per suggestion.")
    .optional(),
  timed: z.boolean().optional()
    .describe("Use the campaign's response timer for this rare, immediately urgent decision."),
  timeLimitSeconds: DecisionTimeSecondsSchema.optional()
    .describe("Override the campaign's response time for this prompt in seconds."),
});
export type RequestDecisionInput = z.infer<typeof RequestDecisionSchema>;
export const OpeningDecisionSchema = RequestDecisionSchema.pick({ question: true, suggestions: true, suggestionChecks: true })
  .refine(({ suggestions, suggestionChecks }) => !suggestionChecks || suggestionChecks.length === suggestions.length,
    "Provide one suggestionChecks entry per suggestion.");

const NearbyActionSchema=z.enum(["detail0","detail1","detail2","detail3","detail4","detail5",
  "look","search","inspect","mirror","open","disarm","bypass","leave","reconsider"]);
export type NearbyAction=z.infer<typeof NearbyActionSchema>;
export const AnswerDecisionSchema = z.discriminatedUnion("kind", [
  z.object({kind:z.literal("explore"),action:NearbyActionSchema}),
  z.object({ kind: z.literal("roll") }),
  z.object({ kind: z.literal("finish-skill-roll"), spend: z.boolean() }),
  z.object({ kind: z.literal("suggestion"), index: z.number().int().min(0).max(MAX_DECISION_CHOICES-1), secret: z.boolean().optional() }),
  z.object({ kind: z.literal("custom"), content: z.string().trim().min(1).max(2000), secret: z.boolean().optional() }),
  z.object({ kind: z.literal("pass") }),
  z.object({ kind: z.literal("nothing") }),
]);
export type AnswerDecisionInput = z.infer<typeof AnswerDecisionSchema>;

const DecisionTimerSchema = z.union([
  z.object({ endsAt: z.number().int().nonnegative().safe() }),
  z.object({ remainingMs: z.number().int().min(0).max(MAX_DECISION_SECONDS * 1000) }),
]);

const DecisionFollowSchema = z.object({
  playerId: key,
  leaderId: key.nullable(),
});

// Server-only bindings. Never part of RequestDecisionSchema, a client
// answer or PlayerDecisionView. Older decisions retain their text and DC.
const storyOperation=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("passage"),from:key,to:key,encounter:z.number().int().nonnegative(),defenders:key}),
  z.object({kind:z.literal("device"),from:key,station:z.number().int().nonnegative(),
    moves:z.array(z.number().int().nonnegative()).min(1).max(16),state:z.string().regex(/^[a-f0-9]{64}$/)}),
  z.object({kind:z.literal("invite"),from:key,to:key,npc:z.number().int().nonnegative(),preparationId:key.optional()}),
]);
export type StoryOperation=z.infer<typeof storyOperation>;

const SkillCheckRoundSchema = z.object({
  actions: z.array(z.object({
    nearby:NearbyActionSchema.optional(),
    actionId: key.optional(),
    playerId: key,
    text: z.string().min(1).max(2000),
    suggestionIndex: z.number().int().min(0).max(MAX_DECISION_CHOICES-1).optional(),
    operation:storyOperation.optional(),
    plannedCheck: PlannedSkillCheckSchema.nullable().optional(),
  })).min(1),
  results: z.array(z.object({ playerId: key, skill: SkillSchema.optional(), tool: ToolProficiencySchema.optional(),
    summary: z.string(), total:z.number().int().optional(), success: z.boolean().optional(), challengeId: key.nullable().optional() })
    .refine(result => Boolean(result.skill) !== Boolean(result.tool), "Record either a skill or a tool.")),
  party: z.boolean(),
  followers: z.array(DecisionFollowSchema).optional(),
});
export type SkillCheckRound = z.infer<typeof SkillCheckRoundSchema>;

const pendingSkillRoll = z.object({
  roll: StoredCheckRollSchema,
  dc: z.number().int().min(1).max(30),
  proficient: z.boolean(),
  glibness: z.boolean(),
  sides: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
});

const DecisionSchema = RequestDecisionSchema.omit({ responders: true, timed: true, timeLimitSeconds: true }).extend({
  travelFollowers:z.array(key).optional(),
  nearbyReturn:RequestDecisionSchema.pick({question:true,suggestions:true,suggestionChecks:true}).extend({
    areaId:key,operations:z.array(storyOperation.nullable()).max(MAX_DECISION_CHOICES).optional(),
    automatic:z.literal(true).optional(),
  }).optional(),
  operations:z.array(storyOperation.nullable()).max(MAX_DECISION_CHOICES).optional(),
  purpose: key.optional(),
  focus: key.optional(),
  situation: z.string().max(512).optional(),
  id: key,
  automatic: z.literal(true).optional(),
  targeted: z.literal(true).optional(),
  timer: DecisionTimerSchema.optional(),
   skillCheck: z.object({
     check: ToolCheckSchema.or(SkillCheckSchema),
     characterId: key,
     round: SkillCheckRoundSchema,
     pendingRoll: pendingSkillRoll.optional(),
     others: z.array(z.object({
       playerId: key, characterId: key, pendingRoll: pendingSkillRoll.optional(),
     })).min(1).max(15).optional(),
  }).optional(),
  partyPlayerIds: z.array(key).default([]),
  rotation: z.object({
    battle:z.literal(true).optional(),
    travelDestination: key.optional(),
    followerIds: z.array(key).min(1),
    choices: z.array(DecisionFollowSchema),
  }).optional(),
  answers: z.array(z.object({
    playerId: key,
    input: AnswerDecisionSchema,
    passedByHost: z.literal(true).optional(),
  })).default([]),
}).refine((decision) => {
  const playerIds = decisionPlayerIds(decision);
  const eligible = new Set(playerIds);
  const rotation = decision.rotation;
  const followers = new Set(rotation?.followerIds);
  const check = decision.skillCheck;
  // In a simultaneous round the first seat initiated the fight. Keep
  // earlier intentions, but those seats must still opt into initiative.
  if(rotation?.battle) {
    const first=decision.answers.find(a=>a.playerId===playerIds[0])?.input;
    if(rotation.travelDestination || !first || (first.kind!=="suggestion" && first.kind!=="custom") ||
        "secret" in first && first.secret || decision.answers.length!==playerIds.length ||
        followers.has(playerIds[0]) || rotation.choices.some(c=>c.leaderId!==null && c.leaderId!==playerIds[0])) return false;
  }
  if (rotation?.travelDestination && (playerIds.length!==1 || decision.answers.length!==1 ||
      !["suggestion","custom"].includes(decision.answers[0].input.kind))) return false;
  if (decision.travelFollowers && (decision.playerId!==null || decision.targeted || rotation ||
      playerIds.length!==1 || new Set(decision.travelFollowers).size!==decision.travelFollowers.length ||
      decision.travelFollowers.some(id=>eligible.has(id)))) return false;
  if(decision.nearbyReturn && (!check || !check.round.party || check.round.actions.some(a=>a.actionId || a.operation) ||
      !check.round.actions.some(a=>a.nearby) ||
      new Set(check.round.actions.map(a=>a.playerId)).size!==check.round.actions.length)) return false;
  if(decision.answers.some(a=>a.input.kind==="explore") && (decision.playerId!==null || decision.timer ||
      decision.answers.some(a=>!["explore","nothing","pass"].includes(a.input.kind)))) return false;
  if (check?.others) {
    const first = check.round.actions.find(a => a.playerId === decision.playerId);
    const sharedDisarm=decision.nearbyReturn && first?.nearby==="disarm" &&
      "tool" in check.check && check.check.tool==="Thieves’ tools" && check.check.ability==="dex";
    if (!check.round.party || !first || !sharedDisarm && (!first.plannedCheck || !("skill" in check.check) ||
        JSON.stringify(check.check) !== JSON.stringify(first.plannedCheck)) ||
        decision.answers.length || playerIds.some(id =>
          check.round.results.some(r => r.playerId === id) ||
          !check.round.actions.some(a => a.playerId === id && a.nearby===first.nearby && (sharedDisarm || a.suggestionIndex !== undefined) &&
            (!a.operation || a.operation.kind==="passage") && JSON.stringify(a.operation)===JSON.stringify(first.operation) && a.text === first.text &&
            JSON.stringify(a.plannedCheck) === JSON.stringify(first.plannedCheck)))) return false;
  }
  return (!decision.suggestionChecks?.length || decision.suggestionChecks.length === decision.suggestions.length)
    && (!decision.operations || decision.operations.length===decision.suggestions.length)
    && validSuggestionAudiences(decision, [...playerIds, ...followers])
    && eligible.size === playerIds.length && eligible.size > 0
    && (eligible.size > decision.answers.length || followers.size > (rotation?.choices.length ?? 0))
    && (!rotation || (decision.playerId === null && !decision.targeted &&
      followers.size === rotation.followerIds.length && (rotation.battle || rotation.followerIds.every((id) => !eligible.has(id))) &&
      new Set(rotation.choices.map(({ playerId }) => playerId)).size === rotation.choices.length &&
      rotation.choices.every(({ playerId, leaderId }) => followers.has(playerId) &&
        (leaderId === null || eligible.has(leaderId)))))
    && (!decision.skillCheck || Boolean(decision.playerId && !decision.timer && !decision.automatic &&
      !decision.suggestions.length && decision.skillCheck.round.actions.some(({ playerId }) => playerId === decision.playerId)))
    && (decision.playerId === null || decision.partyPlayerIds.length === 0)
    && new Set(decision.answers.map(({ playerId }) => playerId)).size === decision.answers.length
    && decision.answers.every(({ playerId, input, passedByHost }) =>
       eligible.has(playerId)
      && (input.kind === "roll") === Boolean(decision.skillCheck)
       && (input.kind !== "suggestion" || canChooseSuggestion(decision, input.index, playerId))
      && (!passedByHost || input.kind === "pass"));
}, "Pending decisions must have distinct eligible responders and valid answers.");
export type PlayerDecision = z.infer<typeof DecisionSchema>;

// Match a route noun at the end of the subject, never portable items
// like "the trail map" or an investigation along the way.
export function routeDestination(action: string) {
  const text = action.trim().replace(/\s+/g, " ");
  const match = text.match(/^(?:I )?take (?:the )?((?:[\p{L}’'-]+ ){0,3}(?:stairs|staircase|steps|path|trail|road|route|bridge|passage|track))(?: up| down)? to ([\p{L}\p{N} ’'-]{1,80})[.!]?$/iu)
    ?? text.match(/^(?:I )?climb (?:up |down )?the ((?:[\p{L}’'-]+ ){0,3}(?:ladder|stairs|staircase|steps)) to ([\p{L}\p{N} ’'-]{1,80})[.!]?$/iu);
  if (!match || /\b(?:if|unless|after|before|then|and|or|when|while|until|without|with|from|to|for|via|inspect|ask|read|check|help|look|see|find|try|search|carry|bring|give|my|our|portable|model|toy)\b/i.test(`${match[1]} ${match[2]}`)) return null;
  return match[2].trim();
}

// The pre-selection warning and follower groups must agree. An intention
// to leave is not permission to travel or evidence that the party split.
export function decisionDestination(action:string, kind:AnswerDecisionInput["kind"]) {
  const text=action.trim().replace(/\s+/g," ");
  const move=text.match(/^(?:I\s+)?(?:(?:travel|go|head|walk|run|ride|return|move|sail|fly)\s+(?:back\s+)?(?:to|into)|enter|leave for|split off (?:to|toward))\s+(?:the\s+)?([\p{L}\p{N} ’'-]{1,80})[.!]?$/iu);
  if (!move) return routeDestination(text);
  if (kind==="suggestion" && /^travel to /i.test(text)) return move[1].trim();
  if (/\b(if|unless|after|before|then|and|or|when|while|until|without|with|to|for|inspect|ask|read|check|help|look|see|find|try|search)\b/i.test(move[1]) ||
      /\b(window|door|counter|bench|table|shelf|notice|lever|switch|button|keypad|oven|wall|sign|code|password)$/i.test(move[1])) return null;
  return move[1].trim();
}

export function decisionPlayerIds(decision: PlayerDecision): string[] {
  return decision.playerId === null ? decision.partyPlayerIds :
    [decision.playerId, ...(decision.skillCheck?.others ?? []).map(o => o.playerId)];
}

export function validSuggestionAudiences(input: RequestDecisionInput, playerIds: string[]): boolean {
  const { suggestionAudiences, suggestions } = input;
  return !suggestionAudiences || (suggestionAudiences.length === suggestions.length &&
    suggestionAudiences.every((audience) => audience === null ||
      (new Set(audience).size === audience.length && audience.every((id) => playerIds.includes(id)))));
}

export function canChooseSuggestion(
  decision: Pick<RequestDecisionInput, "suggestions" | "suggestionAudiences">,
  index: number,
  playerId: string,
): boolean {
  const audience = decision.suggestionAudiences?.[index];
  return decision.suggestions[index] !== undefined && (!audience || audience.includes(playerId));
}

export type PlayerDecisionView = {
  nearby?:{active:boolean;options:{action:NearbyAction;text:string;check?:string}[]};
  firstChoice?: boolean;
  id: string;
  playerId: string | null;
  playerIds: string[];
  waitingPlayerIds: string[];
  rotation?: {
    followerIds: string[];
    waitingFollowerIds: string[];
    battle?:true;
    groups?: { destination: string | null; leaderIds: string[]; memberIds: string[] }[];
    ownChoice?: { leaderId: string | null };
    publicAnswers: { playerId: string; text: string }[];
  };
  question: string | null;
  suggestions: string[];
  suggestionIndices?: number[];
  /** Aligned with visible choices only. Keep check DCs and reasons server-side. */
  suggestionSkills?: (Skill | null)[];
  suggestionTravelHints?: (string | null)[];
  ownAnswer?: { text: string; private: boolean; passedByHost: boolean };
  automatic?: true;
  scene?: string;
  timer?: z.infer<typeof DecisionTimerSchema> & { serverTime: number };
  skillCheck?: ({ skill: Skill; tool?: never; ability?: never } | { tool: ToolCheck["tool"]; ability: ToolCheck["ability"]; skill?: never }) & {
    modifier: number; advantage?: boolean; disadvantage?: boolean;
    pendingRoll?: { natural: number; total: number; sides?: number } };
};

export const EncounterAftermathSchema = z.object({
  outcome: z.enum(["victory", "defeat", "retreat", "ended"]),
  downedHeroes: z.array(z.string()),
  mission:z.object({
    subject:BattleMissionSchema.shape.goal,
    result:z.enum(["saved","partial","lost"]),
  }).optional().catch(undefined),
});

export function encounterOpeningLine(description?: string): string {
  const text = description?.trim();
  return text ? `${text}${/[.!?]$/.test(text) ? "" : "."}`
    : "There’s a moment to take in the threat. Then the confrontation breaks into action.";
}

export const PartyScenesSchema = z.array(z.object({
  location: z.string().trim().min(1).max(120),
  playerIds: z.array(key).min(1),
})).refine((scenes) => {
  const players = scenes.flatMap(({ playerIds }) => playerIds);
  return new Set(players).size === players.length &&
    new Set(scenes.map(({ location }) => location.toLowerCase())).size === scenes.length;
}, "Each player and location can appear only once.");
export type PartyScenes = z.infer<typeof PartyScenesSchema>;

export const SessionStatusSchema = z.enum(["lobby", "active", "paused"]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const PlayerExperienceSchema = z.enum(["beginner", "intermediate"]);
export type PlayerExperience = z.infer<typeof PlayerExperienceSchema>;
export const DEFAULT_PLAYER_EXPERIENCE: PlayerExperience = "intermediate";
export const PLAYER_EXPERIENCE_LABELS = { beginner: "Beginner", intermediate: "Intermediate" } satisfies Record<PlayerExperience, string>;

export const CampaignDifficultySchema = z.enum(["story", "standard", "challenging"]);
export type CampaignDifficulty = z.infer<typeof CampaignDifficultySchema>;
export const DEFAULT_CAMPAIGN_DIFFICULTY: CampaignDifficulty = "standard";
export const CAMPAIGN_DIFFICULTIES = {
  story: {
    label: "Story", heroDcModifier: -2, monsterDamagePercent: 75,
    monsterTactics: "Enemies favor simpler attacks and use control spells and recharge powers more sparingly.",
  },
  standard: {
    label: "Standard", heroDcModifier: 0, monsterDamagePercent: 100,
    monsterTactics: "Enemies weigh attacks and special abilities against hit and save odds, vulnerable targets, and friendly fire.",
  },
  challenging: {
    label: "Challenging", heroDcModifier: 2, monsterDamagePercent: 125,
    monsterTactics: "Enemies make greater use of control and recharge powers and press openings to down heroes or break concentration.",
  },
} satisfies Record<CampaignDifficulty, { label: string; heroDcModifier: number; monsterDamagePercent: number; monsterTactics: string }>;

const SessionRecapSchema = z.object({
  number: z.number().int().positive(),
  pausedAt: z.string().datetime(),
  location: detail.nullable(),
  openQuests: z.array(z.string().max(300)).max(100),
  pendingDecision: z.string().max(500).nullable(),
  partyDecision: z.literal(true).optional(),
  combatRound: z.number().int().positive().nullable(),
  latestOutcome: detail.nullable(),
});

export const CampaignSessionSchema = z.object({
  playClock: z.object({
    accumulatedMs: z.number().int().nonnegative().safe(),
    runningSince: z.number().int().nonnegative().safe().optional(),
  }).optional(),
  number: z.number().int().positive(),
  storyRun: z.number().int().positive().safe().optional(),
  status: SessionStatusSchema,
  decision: DecisionSchema.nullable(),
  recaps: z.array(SessionRecapSchema).max(30).optional(),
  streamMode: z.boolean().optional(),
  dmOnlyNarration: z.boolean().optional(),
  shareSceneNarration: z.boolean().optional(),
  difficulty: CampaignDifficultySchema.optional(),
  playerExperience: PlayerExperienceSchema.optional(),
  decisionTimeSeconds: DecisionTimeSecondsSchema.optional(),
  decisionLeaderLimit: DecisionLeaderLimitSchema.optional(),
  storyDetail: StoryDetailSchema.optional(),
  storyLanguage: StoryLanguageSchema.optional(),
  disruptiveActions: DisruptiveActionsSchema.optional(),
  manualInitiative: z.boolean().optional(),
  /** Player seats in order from next to most recently served. */
  decisionLeaderQueue: z.array(key).optional(),
  /** Independent decision queues while the party occupies separate scenes. */
  sceneDecisionQueues: PartyScenesSchema.optional(),
  /** Legacy batch rotation, retained for existing saves. */
  decisionLeadersServed: z.array(key).optional(),
  /** Split scenes in spotlight order, with the current scene first. */
  partyScenes: PartyScenesSchema.optional(),
  splitSceneTurns: SplitSceneTurnsSchema.optional(),
  spotlightRounds: z.number().int().min(0).max(4).optional(),
});
export type CampaignSession = z.infer<typeof CampaignSessionSchema>;

export const QuestStatusSchema = z.enum(["active", "completed", "failed", "abandoned"]);
export type QuestStatus = z.infer<typeof QuestStatusSchema>;
const questTitle = z.string().trim().min(1).max(300);
export const QuestUpdateSchema = z.object({
  kind: z.enum(["discovery", "milestone"]),
  text: z.string().trim().min(1).max(600),
});
export const RecordQuestUpdateSchema = QuestUpdateSchema.extend({ questId: key });
export type QuestUpdate = z.infer<typeof QuestUpdateSchema>;
export const MAX_QUEST_UPDATES = 50;
const QuestSchema = z.object({
  id: key,
  title: questTitle,
  status: QuestStatusSchema,
  updates: z.array(QuestUpdateSchema).max(MAX_QUEST_UPDATES).optional(),
});
export type CampaignQuest = z.infer<typeof QuestSchema>;

const progressRevision = z.number().int().nonnegative().safe();
const AreaLinkSchema = z.object({ from: key, to: key });
export const ExplorationKindSchema = z.enum(["clue", "puzzle", "trap", "reward", "milestone", "npc"]);
export const EXPLORATION_LABELS: Record<z.infer<typeof ExplorationKindSchema>, string> = {
  clue: "Clue discovered",
  puzzle: "Puzzle resolved",
  trap: "Trap resolved",
  reward: "Reward claimed",
  milestone: "Milestone reached",
  npc: "NPC update",
};
const publicNote = z.string().trim().min(1).max(1000);
const ExplorationEntrySchema = z.object({
  kind: ExplorationKindSchema,
  index: entryIndex,
  areaId: key,
  text: publicNote,
  mechanicalResult: z.string().max(300).optional(),
});
export type ExplorationEntry = z.infer<typeof ExplorationEntrySchema>;
// Stages are ordered so an act can advance without counting the same beat twice.
export const StoryStageSchema = z.enum(["lead", "discovery", "climax", "resolved"]);
export type StoryStage = z.infer<typeof StoryStageSchema>;
export const STORY_STAGE_PERCENT: Record<StoryStage, number> = {
  lead: 25,
  discovery: 50,
  climax: 75,
  resolved: 100,
};
const StoryCheckpointSchema = z.object({ index: entryIndex, stage: StoryStageSchema, route: entryIndex.optional(),
  evidence: QuestUpdateSchema.shape.text.optional(), partial: z.boolean().optional() });
export const RecordStoryCheckpointSchema = StoryCheckpointSchema.extend({
  route: entryIndex.optional().describe("Original climax.routes index of the chosen successful ending."),
  text: QuestUpdateSchema.shape.text,
  epilogue: QuestUpdateSchema.shape.text.optional()
    .describe("For final resolution only: quote a sentence from the separate closing paragraph showing what happens afterward."),
  questStatus: z.enum(["completed", "failed", "abandoned", "partial"]).optional()
    .describe("For final resolution only: whether the starting quest was accomplished or failed in play."),
});
export type FinalQuestStatus = z.infer<typeof RecordStoryCheckpointSchema>["questStatus"];

export const MAX_CAMPAIGN_QUESTS = 100;
export const EXPLORATION_SPELL_KEYS = [
  "alarm", "comprehend_languages", "detect_magic", "detect_poison_and_disease", "floating_disk",
  "identify", "illusory_script", "purify_food_and_drink", "speak_with_animals", "unseen_servant",
  "animal_messenger", "commune_with_nature", "gentle_repose", "locate_animals_or_plants", "meld_into_stone",
  "phantom_steed", "telepathic_bond", "tiny_hut", "water_breathing", "water_walk",
  "augury", "clairvoyance", "find_the_path", "find_traps", "knock", "locate_creature", "locate_object", "nondetection", "tongues",
  "foresight", "mind_blank",
  "arcane_eye", "commune", "create_or_destroy_water", "detect_evil_and_good", "detect_thoughts", "disguise_self",
  "divination", "legend_lore", "sending", "true_seeing",
  "arcane_lock", "continual_flame", "creation", "fabricate", "hallucinatory_terrain", "magic_circle", "magic_mouth",
  "passwall", "private_sanctum", "stone_shape",
  "teleport", "teleportation_circle", "plane_shift", "word_of_recall", "transport_via_plants", "tree_stride",
  "wind_walk", "rope_trick", "pass_without_trace", "jump",
  "silent_image", "major_image", "programmed_illusion", "seeming", "project_image",
  "arcanists_magic_aura", "suggestion", "mass_suggestion", "zone_of_truth", "glibness",
  "animal_friendship", "charm_person", "geas", "modify_memory", "enthrall", "calm_emotions", "dominate_beast",
  "dominate_person", "dominate_monster", "antipathy_sympathy",
  "create_food_and_water", "plant_growth", "speak_with_plants", "control_water", "control_weather",
  "move_earth", "mirage_arcane", "magnificent_mansion", "demiplane", "guards_and_wards",
  "contact_other_plane", "scrying", "dream", "etherealness", "sequester", "astral_projection", "contingency", "magic_jar",
  "planar_binding", "gate", "secret_chest", "instant_summons", "planar_ally",
  "goodberry", "heroes_feast", "regenerate", "enhance_ability", "alter_self", "mage_armor", "false_life",
  "find_familiar", "find_steed", "awaken", "faithful_hound",
  "forbiddance", "hallow", "glyph_of_warding", "symbol", "imprisonment", "mislead", "gaseous_form", "levitate", "clone", "simulacrum",
  ...SUMMONING_SPELLS,
] as const;
export type ExplorationSpellKey = (typeof EXPLORATION_SPELL_KEYS)[number];
export const ClairvoyanceSenseSchema = z.enum(["seeing", "hearing"]);
const spellTarget = z.string().trim().min(1).max(160);
const shortSpellMessage = z.string().trim().max(500).regex(/^\S+(?:\s+\S+){0,24}$/, "Use 1 to 25 words.");
const thoughtFocus = z.enum(["surface", "search"]);
export const CreationMaterialSchema = z.enum(["plant matter", "stone or crystal", "precious metal", "gems", "adamantine or mithral"]);
export const SanctumProtectionSchema = z.enum(["sound", "sight", "sensors", "divination", "teleportation", "planar travel"]);
export const CircleCreatureTypeSchema = z.enum(["celestial", "elemental", "fey", "fiend", "undead"]);
export const PassageMaterialSchema = z.enum(["wood", "plaster", "stone"]);

export const ConstructionSpellSchema = z.discriminatedUnion("spell", [
  z.object({
    spell: z.literal("arcane_lock"),
    authorized: z.array(spellTarget).max(30).optional(),
    password: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({
    spell: z.literal("magic_mouth"),
    trigger: spellTarget.describe("A visual or audible trigger within 30 feet of the object."),
    message: shortSpellMessage,
    repeat: z.boolean(),
  }),
  z.object({
    spell: z.literal("private_sanctum"),
    cubeFeet: z.number().int().min(5).max(600),
    protections: z.array(SanctumProtectionSchema).min(1).max(6),
  }),
  z.object({
    spell: z.literal("magic_circle"),
    creatureTypes: z.array(CircleCreatureTypeSchema).min(1).max(5),
    reversed: z.boolean(),
  }),
  z.object({
    spell: z.literal("creation"),
    materials: z.array(CreationMaterialSchema).min(1).max(5),
    cubeFeet: z.number().positive().max(25),
  }),
  z.object({
    spell: z.literal("fabricate"),
    rawMaterials: spellTarget,
    mineral: z.boolean(),
    cubes: z.number().int().min(1).max(8).describe("Number of connected five-foot cubes occupied by the result."),
  }),
  z.object({
    spell: z.literal("stone_shape"),
    shape: spellTarget,
    widthFeet: z.number().positive().max(5).describe("Largest dimension of the stone portion."),
    hinges: z.number().int().min(0).max(2).optional(),
    latch: z.boolean().optional(),
  }),
  z.object({
    spell: z.literal("passwall"),
    material: PassageMaterialSchema,
    widthFeet: z.number().positive().max(5),
    heightFeet: z.number().positive().max(8),
    depthFeet: z.number().positive().max(20),
  }),
  z.object({ spell: z.literal("hallucinatory_terrain"), appearance: spellTarget }),
]);
export type ConstructionSpell = z.infer<typeof ConstructionSpellSchema>;

export const TeleportFamiliaritySchema = z.enum([
  "permanent circle", "associated object", "very familiar", "seen casually", "viewed once", "description", "false destination",
]);
export type TeleportFamiliarity = z.infer<typeof TeleportFamiliaritySchema>;
const companions = z.array(key).max(20).optional();
const arrival = { destinationAreaId: key.optional(), companionIds: companions };
export const TravelSpellSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("teleport"), ...arrival, familiarity: TeleportFamiliaritySchema,
    object: z.object({ name: spellTarget, cubeFeet: z.number().positive().max(10) }).optional() }),
  z.object({ spell: z.literal("teleportation_circle"), ...arrival, stayBehind: z.boolean().optional() }),
  z.object({ spell: z.literal("plane_shift"), ...arrival, plane: spellTarget }),
  z.object({ spell: z.literal("word_of_recall"), mode: z.enum(["designate", "return"]), companionIds: companions }),
  z.object({ spell: z.literal("transport_via_plants"), ...arrival, sourcePlant: spellTarget, stayBehind: z.boolean().optional() }),
  z.object({ spell: z.literal("wind_walk"), companionIds: companions }),
  z.object({ spell: z.literal("rope_trick"), ropeFeet: z.number().positive().max(60) }),
  z.object({ spell: z.literal("pass_without_trace"), recipientIds: z.array(key).min(1).max(20) }),
]);
export type TravelSpell = z.infer<typeof TravelSpellSchema>;

const sceneDescription = z.string().trim().min(1).max(500);
const sceneModifier = z.number().int().min(-20).max(30);
const influenceTarget = z.object({
  name: spellTarget,
  saveModifier: sceneModifier.describe("The target's Wisdom save modifier, or Charisma for Seeming or Calm Emotions."),
  immuneToCharm: z.boolean().optional().describe("True if the target cannot be charmed."),
});
export const DOMINATION_SPELLS = ["dominate_beast", "dominate_person", "dominate_monster"] as const;
export const SCENE_ENCHANTMENT_SPELLS = ["animal_friendship", "charm_person", "geas", "modify_memory", "enthrall",
  "calm_emotions", ...DOMINATION_SPELLS, "antipathy_sympathy"] as const;
const contestTarget = influenceTarget.extend({ fighting: z.literal(true).optional() });
const domination = { targets: z.array(contestTarget).length(1), order: sceneDescription.optional() };
const memoryAge = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
const suggestion = { course: sceneDescription, condition: spellTarget.optional() };
const magicAura = z.object({ spell: z.literal("arcanists_magic_aura"),
  falseAura: z.object({ appearance: spellTarget, apparentOnHandling: z.boolean().optional() }).optional(),
  mask: spellTarget.optional().describe("The false creature type or alignment.") });
export const InfluenceSpellSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("silent_image"), image: sceneDescription, cubeFeet: z.number().positive().max(15) }),
  z.object({ spell: z.literal("major_image"), image: sceneDescription, cubeFeet: z.number().positive().max(20) }),
  z.object({ spell: z.literal("programmed_illusion"), image: sceneDescription, cubeFeet: z.number().positive().max(30),
    trigger: spellTarget.describe("A visual or audible condition within 30 feet."),
    performanceMinutes: z.number().int().min(1).max(5) }),
  z.object({ spell: z.literal("seeming"), appearance: sceneDescription,
    targets: z.array(influenceTarget.omit({ immuneToCharm: true }).extend({ willing: z.boolean() })).min(1).max(100) }),
  magicAura,
  z.object({ spell: z.literal("suggestion"), ...suggestion, targets: z.array(influenceTarget).length(1) }),
  z.object({ spell: z.literal("mass_suggestion"), ...suggestion, targets: z.array(influenceTarget).min(1).max(12) }),
  z.object({ spell: z.literal("animal_friendship"),
    targets: z.array(influenceTarget.extend({ intelligence: z.number().int().min(0).max(30) })).min(1).max(9) }),
  z.object({ spell: z.literal("charm_person"), targets: z.array(contestTarget).min(1).max(9) }),
  z.object({ spell: z.literal("geas"), targets: z.array(influenceTarget).length(1), order: sceneDescription }),
  z.object({ spell: z.literal("modify_memory"), targets: z.array(contestTarget).length(1), memory: sceneDescription,
    eventAgeMinutes: memoryAge, eventDurationMinutes: z.number().positive().max(10) }),
  z.object({ spell: z.literal("enthrall"), targets: z.array(contestTarget).min(1).max(100) }),
  z.object({ spell: z.literal("calm_emotions"), targets: z.array(influenceTarget.omit({ immuneToCharm: true }).extend({
    willing: z.literal(true).optional(), mode: z.enum(["suppress", "indifference"]),
  })).min(1).max(100), toward: sceneDescription.optional() }),
  z.object({ spell: z.literal("dominate_beast"), ...domination }),
  z.object({ spell: z.literal("dominate_person"), ...domination }),
  z.object({ spell: z.literal("dominate_monster"), ...domination }),
  z.object({ spell: z.literal("antipathy_sympathy"), mode: z.enum(["antipathy", "sympathy"]), creatureKind: spellTarget,
    focus: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("area"), cubeFeet: z.number().positive().max(200) }),
      z.object({ kind: z.literal("creature or object"), hugeOrSmaller: z.literal(true) }),
    ]) }),
]);
export type InfluenceSpell = z.infer<typeof InfluenceSpellSchema>;

export const WeatherStageSchema = z.object({
  precipitation: z.number().int().min(1).max(5),
  temperature: z.number().int().min(1).max(6),
  wind: z.number().int().min(1).max(5),
  windDirection: spellTarget.optional(),
});
export type WeatherStage = z.infer<typeof WeatherStageSchema>;
export const WaterControlSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("flood"), riseFeet: z.number().positive().max(20) }),
  z.object({ mode: z.literal("wave"), direction: spellTarget }),
  z.object({ mode: z.literal("part") }),
  z.object({ mode: z.literal("redirect"), direction: spellTarget }),
  z.object({ mode: z.literal("whirlpool"), squareFeetPerSide: z.number().min(50).max(100), depthFeet: z.number().min(25).max(100) }),
]);
const earthwork = z.object({
  terrain: z.enum(["dirt", "sand", "clay"]), sideFeet: z.number().positive().max(40), shiftFeet: z.number().positive().max(20),
  shape: spellTarget,
});
export const GuardWardPartSchema = z.enum(["corridors", "doors", "stairs", "extra effect"]);
const guardWard = z.object({
  spell: z.literal("guards_and_wards"), floorSquareFeet: z.number().positive().max(2500), heightFeet: z.number().positive().max(20),
  hiddenDoors: z.array(spellTarget).max(10).optional(), exemptions: z.array(spellTarget).max(30).optional(),
  password: spellTarget.optional(), extra: z.object({
    type: z.enum(["dancing lights", "magic mouth", "stinking cloud", "gust of wind", "suggestion"]),
    details: sceneDescription,
  }).optional(),
});
export const EnvironmentSpellSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("plant_growth"), mode: z.enum(["overgrow", "enrich"]),
    exclusions: z.array(spellTarget).max(20).optional() }),
  z.object({ spell: z.literal("speak_with_plants"), terrain: z.enum(["unchanged", "clear", "hinder"]) }),
  z.object({ spell: z.literal("control_water"), cubeFeet: z.number().positive().max(100), water: WaterControlSchema }),
  z.object({ spell: z.literal("control_weather"), current: WeatherStageSchema, desired: WeatherStageSchema,
    clearSky: z.literal(true) }),
  z.object({ spell: z.literal("move_earth"), work: earthwork }),
  z.object({ spell: z.literal("mirage_arcane"), sideMiles: z.number().positive().max(1), terrain: sceneDescription }),
  z.object({ spell: z.literal("magnificent_mansion"), cubes: z.number().int().min(1).max(50), design: sceneDescription,
    guests: z.array(spellTarget).max(100).optional() }),
  z.object({ spell: z.literal("demiplane"), room: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("create"), name: spellTarget, material: z.enum(["wood", "stone"]) }),
    z.object({ mode: z.literal("reopen"), roomId: key, knowsNatureAndContents: z.boolean().optional() }),
  ]) }),
  guardWard,
]);
export type EnvironmentSpell = z.infer<typeof EnvironmentSpellSchema>;

const toggleMansion = z.object({ kind: z.literal("toggle-mansion"), effectId: key, open: z.boolean(), withinThirtyFeet: z.literal(true) });
const recordDemiplaneContents = z.object({
  kind: z.literal("record-demiplane-contents"), effectId: key, contents: z.string().trim().max(1000), sceneConfirmed: z.literal(true),
});
export const EnvironmentActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("change-water"), effectId: key, water: WaterControlSchema, sceneConfirmed: z.literal(true) }),
  z.object({ kind: z.literal("check-water-wave"), effectId: key, vehicles: z.array(spellTarget).min(1).max(20),
    sceneConfirmed: z.literal(true).describe("Each distinct vehicle is Huge or smaller and was struck by the current wave.") }),
  z.object({ kind: z.literal("change-weather"), effectId: key, desired: WeatherStageSchema, clearSky: z.literal(true) }),
  z.object({ kind: z.literal("lose-weather-sky"), effectId: key, skyBlocked: z.literal(true) }),
  z.object({ kind: z.literal("shape-more-earth"), effectId: key, location: spellTarget, work: earthwork, sceneConfirmed: z.literal(true) }),
  toggleMansion,
  recordDemiplaneContents,
  z.object({ kind: z.literal("check-ward-junction"), effectId: key, creature: spellTarget, passwordSpoken: spellTarget.optional(),
    sceneConfirmed: z.literal(true) }),
]);
export type EnvironmentAction = z.infer<typeof EnvironmentActionSchema>;

export const ScryingKnowledgeSchema = z.enum(["secondhand", "firsthand", "familiar"]);
export const ScryingConnectionSchema = z.enum(["none", "likeness", "possession", "body part"]);
const planarAgreement = z.discriminatedUnion("unit", [
  z.object({ unit: z.literal("minutes"), duration: z.number().int().min(1).max(60) }),
  z.object({ unit: z.literal("hours"), duration: z.number().int().min(1).max(24) }),
  z.object({ unit: z.literal("days"), duration: z.number().int().min(1).max(10) }),
]);
const chestContents = z.object({
  description: z.string().trim().max(500),
  cubicFeet: z.number().min(0).max(12),
});
export const PlanarSpellSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("astral_projection"), companionIds: z.array(key).max(8).optional() }),
  z.object({ spell: z.literal("contingency"), companion: z.enum(["cure_wounds", "false_life", "mage_armor", "mirror_image"]),
    slotLevel: z.number().int().min(1).max(5), trigger: sceneDescription, statuette: spellTarget }),
  z.object({ spell: z.literal("magic_jar"), container: spellTarget }),
  z.object({ spell: z.literal("scrying"), subject: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("location") }),
    z.object({ kind: z.literal("creature"), knowledge: ScryingKnowledgeSchema, connection: ScryingConnectionSchema,
      saveModifier: sceneModifier, willinglyFails: z.boolean().optional() }),
  ]) }),
  z.object({ spell: z.literal("dream"), messenger: spellTarget, targetHeroId: key.optional(), approach: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("conversation") }),
    z.object({ kind: z.literal("nightmare"), message: z.string().trim().max(160).regex(/^\S+(?:\s+\S+){0,9}$/),
      bodyPart: z.boolean().optional() }),
  ]) }),
  z.object({ spell: z.literal("etherealness"), companionIds: z.array(key).max(5).optional() }),
  z.object({ spell: z.literal("sequester"), targetKind: z.enum(["creature", "object"]), releaseCondition: spellTarget.optional() }),
  z.object({ spell: z.literal("planar_binding"), creatureType: z.enum(["celestial", "elemental", "fey", "fiend"]),
    saveModifier: sceneModifier, orders: sceneDescription }),
  z.object({ spell: z.literal("gate"), plane: spellTarget, destination: spellTarget, diameterFeet: z.number().min(5).max(20),
    facing: spellTarget, trueName: spellTarget.optional() }),
  z.object({ spell: z.literal("secret_chest"), replica: spellTarget, contents: chestContents }),
  z.object({ spell: z.literal("instant_summons"), sapphire: spellTarget, pounds: z.number().positive().max(10),
    lengthFeet: z.number().positive().max(6) }),
  z.object({ spell: z.literal("planar_ally"), requestedCreature: spellTarget.optional(),
    agreement: z.object({ ally: spellTarget, task: sceneDescription, period: planarAgreement, payment: spellTarget }).optional() }),
]);
export type PlanarSpell = z.infer<typeof PlanarSpellSchema>;

const crossingAction = { effectId: key, sceneConfirmed: z.literal(true) };
const operateSecretChest = z.object({ kind: z.literal("operate-secret-chest"), ...crossingAction,
  operation: z.enum(["recall", "send", "end"]), contents: chestContents.optional() });
export const PlanarActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("end-astral-projection"), ...crossingAction,
    outcome: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("dismiss") }),
      z.object({ kind: z.enum(["return", "astral-body-destroyed", "cord-severed", "body-destroyed", "cross-plane"]), heroId: key }),
    ]) }),
  z.object({ kind: z.literal("release-contingency"), ...crossingAction, reason: z.enum(["trigger", "statuette-lost"]) }),
  z.object({ kind: z.literal("possess-humanoid"), ...crossingAction, host: spellTarget, charismaSaveModifier: sceneModifier }),
  z.object({ kind: z.literal("leave-possessed-body"), ...crossingAction, hostDied: z.boolean(), jarInRange: z.boolean(),
    charismaSaveModifier: sceneModifier.optional() }),
  z.object({ kind: z.literal("end-magic-jar"), ...crossingAction, bodyInRange: z.boolean(), bodyAlive: z.boolean() }),
  z.object({ kind: z.literal("deliver-dream"), ...crossingAction, wisdomSaveModifier: sceneModifier.optional() }),
  z.object({ kind: z.literal("wake-from-dream"), ...crossingAction }),
  z.object({ kind: z.literal("leave-ethereal"), ...crossingAction, heroId: key,
    displacedFeet: z.number().int().min(0).max(10000) }),
  z.object({ kind: z.literal("cross-gate"), ...crossingAction, traveler: spellTarget, from: z.enum(["here", "there"]) }),
  z.object({ kind: z.literal("release-sequester"), ...crossingAction, reason: z.enum(["trigger", "damage"]) }),
  operateSecretChest,
  z.object({ kind: z.literal("crush-sapphire"), ...crossingAction, sapphire: spellTarget,
    holder: z.object({ name: spellTarget, location: spellTarget }).optional() }),
  z.object({ kind: z.literal("finish-planar-service"), ...crossingAction }),
]);
export type PlanarAction = z.infer<typeof PlanarActionSchema>;

export const EnhancementAbilitySchema = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
export const ChainFamiliarFormSchema = z.enum(["imp", "pseudodragon", "quasit", "sprite"]);
export const OrdinaryFamiliarFormSchema = z.enum(["bat", "cat", "crab", "frog", "hawk", "lizard", "octopus", "owl",
  "poisonous snake", "quipper", "rat", "raven", "sea horse", "spider", "weasel"]);
export const FamiliarFormSchema = z.enum([...OrdinaryFamiliarFormSchema.options, ...ChainFamiliarFormSchema.options]);
export const SpiritTypeSchema = z.enum(["celestial", "fey", "fiend"]);
export const AlterSelfFormSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("aquatic") }),
  z.object({ mode: z.literal("appearance"), appearance: sceneDescription }),
  z.object({ mode: z.literal("natural weapon"), weapon: spellTarget, damageType: z.enum(["bludgeoning", "piercing", "slashing"]) }),
]);
export const RecoverySpellSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("goodberry"), berries: z.number().int().min(1).max(10) }),
  z.object({ spell: z.literal("heroes_feast"), heroIds: z.array(key).min(1).max(13) }),
  z.object({ spell: z.literal("regenerate"), limb: spellTarget.optional(), reattach: z.boolean().optional() }),
  z.object({ spell: z.literal("enhance_ability"), ability: EnhancementAbilitySchema, heroIds: z.array(key).min(1).max(8) }),
  z.object({ spell: z.literal("alter_self"), form: AlterSelfFormSchema }),
  z.object({ spell: z.literal("find_familiar"), form: FamiliarFormSchema, spirit: SpiritTypeSchema }),
  z.object({ spell: z.literal("find_steed"), form: spellTarget, spirit: SpiritTypeSchema, language: spellTarget }),
  z.object({ spell: z.literal("awaken"), kind: z.enum(["beast", "plant"]), size: z.enum(["Tiny", "Small", "Medium", "Large", "Huge"]),
    intelligence: z.number().int().min(0).max(3).nullable(), language: spellTarget }),
  z.object({ spell: z.literal("faithful_hound"), password: spellTarget }),
]);
export type RecoverySpell = z.infer<typeof RecoverySpellSchema>;

const eatGoodberry = z.object({ kind: z.literal("eat-goodberry"), effectId: key, heroId: key, possessionConfirmed: z.literal(true) });
const changeCompanion = z.object({ kind: z.literal("change-companion"), companionId: key,
  action: z.enum(["dismiss", "recall", "lost", "release"]), sceneConfirmed: z.literal(true) });
export const RecoveryActionSchema = z.discriminatedUnion("kind", [
  eatGoodberry,
  changeCompanion,
  z.object({ kind: z.literal("familiar-contact"), companionId: key,
    mode: z.enum(["telepathy", "senses", "speak"]), samePlane: z.literal(true),
    feet: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    words: sceneDescription.optional(), sceneConfirmed: z.literal(true),
  }),
  z.object({ kind: z.literal("alter-form"), effectId: key, form: AlterSelfFormSchema, sceneConfirmed: z.literal(true) }),
  z.object({ kind: z.literal("harm-awakened"), companionId: key, sceneConfirmed: z.literal(true) }),
  z.object({ kind: z.literal("hound-detect"), effectId: key, feet: z.number().min(0).max(30), passwordSpoken: spellTarget.optional(),
    sceneConfirmed: z.literal(true).describe("Confirm a real Small or larger creature entered detection range.") }),
  z.object({ kind: z.literal("hound-bite"), effectId: key, targetAc: z.number().int().min(1).max(40), target: spellTarget,
    sceneConfirmed: z.literal(true).describe("Confirm this is the start of the caster's turn and a hostile creature is within 5 feet of the hound.") }),
  z.object({ kind: z.literal("hound-out-of-range"), effectId: key, sceneConfirmed: z.literal(true) }),
]);
export type RecoveryAction = z.infer<typeof RecoveryActionSchema>;

const companionFields = { id: key, casterId: key.nullable(), name: spellTarget };
export const SpellCompanionSchema = z.discriminatedUnion("kind", [
  z.object({ ...companionFields, kind: z.literal("familiar"), form: FamiliarFormSchema,
    spirit: SpiritTypeSchema, status: z.enum(["present", "dismissed", "lost"]),
    hp: z.number().int().min(1).max(1000).optional(), shape: AlternateFamiliarShapeSchema.optional(),
    lastScareDay: z.number().int().nonnegative().safe().optional() }),
  z.object({ ...companionFields, kind: z.literal("steed"), form: spellTarget, language: spellTarget,
    spirit: SpiritTypeSchema, status: z.enum(["present", "dismissed", "lost"]),
    hp: z.number().int().min(1).max(1000).optional() }),
  z.object({ ...companionFields, kind: z.literal("awakened"), originalKind: z.enum(["beast", "plant"]),
    language: spellTarget, charmedUntilMinute: z.number().int().positive().safe().optional() }),
]);
export type SpellCompanion = z.infer<typeof SpellCompanionSchema>;

const wardCreature = z.enum(["celestial", "elemental", "fey", "fiend", "undead"]);
const inscription = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("surface"), diameterFeet: z.number().positive().max(10) }),
  z.object({ kind: z.literal("object"), closable: z.literal(true) }),
]);
const inscriptionFields = { inscription, trigger: sceneDescription, password: spellTarget.optional() };
const runeDamage = z.enum(["acid", "cold", "fire", "lightning", "thunder"]);
const symbolEffect = z.enum(["death", "discord", "fear", "hopelessness", "insanity", "pain", "sleep", "stunning"]);
const hallowEffect = z.enum(["courage", "darkness", "daylight", "energy protection", "energy vulnerability",
  "everlasting rest", "extraplanar interference", "fear", "silence", "tongues", "other"]);

export const SceneMagicSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.literal("forbiddance"), squareFeet: z.number().positive().max(40_000),
    creatures: z.array(wardCreature).min(1).max(5), damageType: z.enum(["radiant", "necrotic"]), password: spellTarget.optional() }),
  z.object({ spell: z.literal("hallow"), radiusFeet: z.number().positive().max(60),
    excluded: z.array(wardCreature).max(5).optional(),
    extra: z.object({ effect: hallowEffect, affects: spellTarget, detail: spellTarget.optional() }).optional() }),
  z.object({ spell: z.literal("glyph_of_warding"), ...inscriptionFields, payload: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("explosive"), damageType: runeDamage }),
    z.object({ kind: z.literal("spell"), spell: key, slotLevel: z.number().int().min(1).max(9),
      eligibleTargeting: z.literal(true).describe("Confirm the stored spell targets one creature or an area and its components are supplied.") }),
  ]) }),
  z.object({ spell: z.literal("symbol"), ...inscriptionFields, effect: symbolEffect }),
  z.object({ spell: z.literal("imprisonment"), form: z.enum(["burial", "chaining", "hedged prison", "minimus containment", "slumber"]),
    component: spellTarget.describe("Distinct scene name of the form-specific priced component."), hitDice: z.number().int().min(1).max(200),
    saveModifier: sceneModifier, release: sceneDescription.optional() }),
  z.object({ spell: z.literal("mislead") }),
  z.object({ spell: z.literal("gaseous_form"), willingCorporeal: z.literal(true) }),
  z.object({ spell: z.literal("levitate"), pounds: z.number().positive().max(500), riseFeet: z.number().int().min(0).max(20),
    subject: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("willing creature") }), z.object({ kind: z.literal("object") }),
      z.object({ kind: z.literal("unwilling creature"), constitutionModifier: sceneModifier }),
    ]) }),
  z.object({ spell: z.literal("clone"), vessel: spellTarget, younger: z.boolean().optional() }),
  z.object({ spell: z.literal("simulacrum"), originalKind: z.enum(["beast", "humanoid"]), maximumHp: z.number().int().min(2).max(10_000) }),
]);
export type SceneMagic = z.infer<typeof SceneMagicSchema>;

export const ExplorationFamiliarDeliverySchema = z.object({
  distanceFeet: z.number().int().min(0).max(100),
  samePlane: z.literal(true),
  touchingTarget: z.literal(true),
  throughoutCasting: z.literal(true).optional(),
}).describe("The caster's present familiar is within 100 feet on the same plane and can touch the spell target. For Identify and Mending, confirm continuous contact throughout casting.");
export type ExplorationFamiliarDelivery = z.infer<typeof ExplorationFamiliarDeliverySchema>;

export const ExplorationSpellCastSchema = z.object({
   distantFeet: z.number().int().min(0).max(10000).optional().describe("For Distant Spell, the farthest target's confirmed distance from the caster in feet."),
  target: spellTarget.describe("Public name of the scene target, object, creature, or intended task."),
  ritual: z.boolean().optional().describe("True only if the player declared ritual casting."),
  componentAvailable: z.boolean().optional().describe("Confirm an explicitly required priced component is available."),
  alarm: z.object({
    mode: z.enum(["mental", "audible"]),
    widthFeet: z.number().positive().max(20).optional().describe("For a warded area, its widest dimension. Omit for a door or window."),
    exceptions: z.string().trim().min(1).max(160).optional(),
  }).optional(),
  loadPounds: z.number().min(0).max(500).optional().describe("Initial load on Floating Disk, if any."),
  recipients: z.array(z.string().trim().min(1).max(80)).min(1).max(10).optional()
    .describe("Public names of willing recipients for Telepathic Bond, Water Breathing, or Water Walk."),
  messenger: z.object({
    destination: z.string().trim().min(1).max(160).describe("A place the caster has visited."),
    recipient: z.string().trim().min(1).max(160).describe("A description the beast can recognize."),
    message: shortSpellMessage.describe("Public message of no more than 25 words."),
  }).optional().describe("Delivery instructions for Animal Messenger only; target names the beast."),
  questions: z.array(z.string().trim().min(1).max(160)).min(1).max(5).optional()
    .describe("Public questions: up to five for Speak with Dead, three yes/no questions for Commune, or one question about the next seven days for Divination."),
  sending: z.object({
    message: shortSpellMessage,
    otherPlane: z.boolean().describe("Whether the familiar recipient is on a different plane."),
  }).optional().describe("For Sending only; target names the familiar recipient."),
  water: z.discriminatedUnion("mode", [
    z.object({ mode: z.enum(["create", "destroy"]), gallons: z.number().positive().max(90) }),
    z.object({ mode: z.enum(["rain", "clear-fog"]) }),
  ]).optional().describe("For Create or Destroy Water only; name the open container or affected area as target."),
   thoughtFocus: thoughtFocus.optional().describe("Detect Thoughts only: read surface thoughts or search for thinking creatures."),
  sceneConfirmed: z.literal(true).optional().describe("The DM confirmed this scene target and requested effect are eligible."),
  effectId: key.optional().describe("A journal spell for Dispel Magic, an Arcane Lock for Knock, or a Geas or completed Modify Memory for Remove Curse or Greater Restoration."),
  sense: ClairvoyanceSenseSchema.optional().describe("Initial sense for Clairvoyance only."),
    wardTargetId: key.optional().describe("The willing hero receiving a targeted ward such as Mage Armor, Jump, or True Seeing."),
   familiarJump: z.object({
     distanceFeet: z.number().int().min(0).max(100), samePlane: z.literal(true), touchingRecipient: z.literal(true),
   }).optional().describe("For Jump only: confirm the caster's present familiar is on the same plane, this many feet from the caster, and can touch the recipient."),
   familiarDelivery: ExplorationFamiliarDeliverySchema.optional(),
  construction: ConstructionSpellSchema.optional().describe("Spell-specific details for construction, illusion, and ward spells."),
  travel: TravelSpellSchema.optional().describe("Travel spell details. Lists contain actual hero IDs; companionIds excludes the caster."),
  influence: InfluenceSpellSchema.optional().describe("Image, disguise, enchantment, aura, or instruction details. Confirm eligible creature types, senses, understanding, range, and geometry; record fighting where it grants save advantage."),
  environment: EnvironmentSpellSchema.optional().describe("Options for terrain, weather, refuges, and stronghold wards."),
  wardPart: GuardWardPartSchema.optional().describe("Dispel Magic targeting one part of Guards and Wards."),
  planar: PlanarSpellSchema.optional().describe("Remote or planar spell options, with scene eligibility confirmed."),
  cureContactMadnessId: key.optional().describe("For Greater Restoration: a hero touched to end Contact Other Plane's madness."),
  reduceExhaustionId: key.optional().describe("For Greater Restoration: a hero touched to remove one level of exhaustion."),
  recovery: RecoverySpellSchema.optional().describe("Options for recovery, enhancements, or companions."),
  sceneMagic: SceneMagicSchema.optional().describe("Scene wards, inscriptions, forms, imprisonment, and duplicates. Confirm geometry, components, and subject eligibility."),
  summoning: SummonCastSchema.optional().describe("Choose eligible creatures, objects, or remains and confirm casting requirements and space."),
});
export type ExplorationSpellCast = z.infer<typeof ExplorationSpellCastSchema>;

const ExplorationSpellEffectSchema = z.object({
  id: key,
  casterId: key,
  spell: z.enum(EXPLORATION_SPELL_KEYS),
  target: ExplorationSpellCastSchema.shape.target,
  areaId: key.nullable(),
  concentration: z.literal(true).optional(),
   expiresMinute: z.number().int().positive().safe().nullable(),
   extended: z.literal(true).optional(),
  alarm: ExplorationSpellCastSchema.shape.alarm,
  loadPounds: ExplorationSpellCastSchema.shape.loadPounds,
  recipients: ExplorationSpellCastSchema.shape.recipients,
  messenger: ExplorationSpellCastSchema.shape.messenger,
  slotLevel: z.number().int().min(2).max(9).optional(),
  sense: ClairvoyanceSenseSchema.optional(),
  wardTargetId: key.optional(),
  falseLifeHp: z.number().int().min(1).max(48).optional(),
  wardElapsedRounds: z.number().int().min(1).max(9).optional(),
  thoughtFocus: thoughtFocus.optional(),
  checkDc: z.number().int().min(1).max(30).optional(),
  construction: ConstructionSpellSchema.optional(),
  suppressedUntilMinute: z.number().int().positive().safe().optional(),
  travel: TravelSpellSchema.optional(),
  treeStrideUses: z.number().int().min(1).max(10).optional(),
  normalFormIds: z.array(key).max(11).optional(),
  influence: InfluenceSpellSchema.optional(),
  memoryCommitted: z.literal(true).optional(),
  geasViolationDay: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  auraSubjects: z.array(z.object({ name: spellTarget, lastSaveMinute: memoryAge, dailyFromMinute: memoryAge,
    status: z.enum(["affected", "immune"]) })).max(100).optional(),
  affectedNames: z.array(spellTarget).min(1).max(100).optional(),
  performanceUntilMinute: z.number().int().positive().safe().optional(),
  truthBoundNames: z.array(spellTarget).min(1).max(100).optional(),
  projectedSenses: z.literal(true).optional(),
  environment: EnvironmentSpellSchema.optional(),
  weatherReadyMinute: z.number().int().positive().safe().optional(),
  earthworks: z.array(z.object({ location: spellTarget, work: earthwork, readyMinute: z.number().int().positive().safe() })).min(1).max(12).optional(),
  mansionClosed: z.literal(true).optional(),
  demiplaneId: key.optional(),
  dispelledWardParts: z.array(GuardWardPartSchema).min(1).max(4).optional(),
  planar: PlanarSpellSchema.optional(),
  etherealHeroIds: z.array(key).min(1).max(6).optional(),
  astralHeroIds: z.array(key).min(1).max(9).optional(),
  jarState: z.object({ host: spellTarget.optional(), resisted: z.array(z.object({
    host: spellTarget, untilMinute: z.number().int().positive().safe(),
  })).max(100).optional() }).optional(),
  dreamStatus: z.enum(["delivered", "nightmare"]).optional(),
  chestState: z.object({ onEthereal: z.boolean(), castMinute: z.number().int().nonnegative().safe(),
    checkedDay: z.number().int().min(60).max(79) }).optional(),
  recovery: RecoverySpellSchema.optional(),
  regenerateStart: z.number().int().nonnegative().safe().optional(),
  endurancePools: z.array(z.object({ heroId: key, hp: z.number().int().min(0).max(12) })).max(8).optional(),
  houndAttackBonus: z.number().int().min(-5).max(30).optional(),
  sceneMagic: SceneMagicSchema.optional(),
  summons: z.array(SummonMemberSchema).min(1).max(32).optional(),
  summonsHostile: z.literal(true).optional(),
  sceneMagicState: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("symbol"), triggered: z.literal(true) }),
    z.object({ kind: z.literal("hallow"), resisted: z.array(spellTarget).max(100) }),
    z.object({ kind: z.literal("mislead"), doubleAt: spellTarget, invisible: z.boolean(), remoteSenses: z.boolean() }),
    z.object({ kind: z.literal("levitate"), altitudeFeet: z.number().int().nonnegative().safe() }),
    z.object({ kind: z.literal("clone"), maturesMinute: z.number().int().positive().safe() }),
    z.object({ kind: z.literal("simulacrum"), hp: z.number().int().positive().max(5000) }),
  ]).optional(),
});
export type ExplorationSpellEffect = z.infer<typeof ExplorationSpellEffectSchema>;

export function isExplorationSpellActive(effect: Pick<ExplorationSpellEffect, "expiresMinute">, minute: number): boolean {
  return effect.expiresMinute === null || effect.expiresMinute > minute;
}

export const RecurringGhostKeySchema = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
export const GHOST_POSSESSION_IMMUNITY_ROUNDS = 14_400;
const GhostPossessionImmunitySchema = z.object({
  ghostKey: RecurringGhostKeySchema,
  heroId: key,
  minute: z.number().int().nonnegative().safe(),
  rounds: z.number().int().min(1).max(GHOST_POSSESSION_IMMUNITY_ROUNDS),
});
export type GhostPossessionImmunity = z.infer<typeof GhostPossessionImmunitySchema>;

export const CampaignProgressSchema = z.object({
  marketOpen: z.literal(true).optional(),
  revision: progressRevision,
  currentAreaId: key.nullable(),
  visitedAreaIds: z.array(key).max(16),
  travelledPaths: z.array(AreaLinkSchema).max(40),
  quests: z.array(QuestSchema).max(MAX_CAMPAIGN_QUESTS),
  pinnedQuestId: key.optional(),
  elapsedMinutes: z.number().int().nonnegative().safe().default(0),
  activityMinutes: z.number().int().nonnegative().safe().optional(),
  explorationSpells: z.array(ExplorationSpellEffectSchema).max(100).optional(),
  sanctumRenewals: z.array(z.object({
    casterId: key, areaId: key.nullable(), target: spellTarget, cubeFeet: z.number().int().min(5).max(600),
    protections: z.array(SanctumProtectionSchema).min(1).max(6),
    lastDay: z.number().int().nonnegative().safe(), days: z.number().int().min(1).max(364),
  })).max(100).optional(),
  recallSanctuaries: z.array(z.object({ casterId: key, target: spellTarget, areaId: key.nullable() })).max(100).optional(),
  auraRenewals: z.array(z.object({ casterId: key, target: spellTarget, aura: magicAura,
    lastDay: z.number().int().nonnegative().safe(), days: z.number().int().min(1).max(29) })).max(100).optional(),
  demiplanes: z.array(z.object({ id: key, creatorId: key.nullable(), name: spellTarget, material: z.enum(["wood", "stone"]),
    contents: z.string().trim().max(1000) })).max(100).optional(),
  strongholdRenewals: z.array(z.object({
    casterId: key, areaId: key.nullable(), target: spellTarget, lastDay: z.number().int().nonnegative().safe(),
    forbiddance: z.object({ squareFeet: z.number().positive().max(40_000) }).optional(),
    days: z.number().int().min(1).max(364),
  })).max(100).optional(),
  imprisonmentResists: z.array(z.object({ casterId: key, target: spellTarget })).max(100).optional(),
  scryingBlocks: z.array(z.object({ casterId: key, target: spellTarget, untilMinute: z.number().int().positive().safe() })).max(100).optional(),
  spellCompanions: z.array(SpellCompanionSchema).max(100).optional(),
  ghostPossessionImmunities: z.array(GhostPossessionImmunitySchema).optional(),
  exploration: z.array(ExplorationEntrySchema).max(68).default([]),
  nearby:z.array(z.object({
    areaId:key,seen:z.array(z.number().int().min(0).max(5)).max(6),
    knowledge:z.array(z.object({
      fact:z.union([NearbyActionSchema,z.literal("noticed"),z.literal("understood")]),
      witnesses:z.array(key),
    })).max(11).optional(),
    armed:z.boolean(),pressure:z.number().int().min(0).max(4),
    triggeredAt:z.number().int().nonnegative().optional(),
    recipient:key.optional(),
    status:z.enum(["untouched","noticed","understood","disarmed","bypassed","triggered","opened","left"]),
    tried:z.array(NearbyActionSchema).max(16),
  })).max(16).optional(),
  storyCheckpoints: z.array(StoryCheckpointSchema).max(12).optional(),
});
export type CampaignProgress = z.infer<typeof CampaignProgressSchema>;

export const ArcaneEyeMoveSchema = z.object({
  effectId: key,
  destination: spellTarget.describe("The eye's new position on the same plane."),
  feet: z.number().positive().max(30),
  pathConfirmed: z.literal(true).describe("The DM confirmed a clear route or openings at least one inch wide."),
});

export const MagicMouthTriggerSchema = z.object({ effectId: key, triggerConfirmed: z.literal(true) });
export const ArcaneLockPasswordSchema = z.object({
  effectId: key,
  spokenPassword: z.string().trim().min(1).max(80),
  withinFiveFeet: z.literal(true),
});
export const TreeStrideStepSchema = z.object({
  effectId: key, fromTree: spellTarget, toTree: spellTarget,
  distanceFeet: z.number().positive().max(500),
  treesConfirmed: z.literal(true).describe("Both trees are living, of the same kind, at least the caster's size, and the caster can enter and exit."),
});
export const WindWalkFormSchema = z.object({
  effectId: key, heroIds: z.array(key).min(1).max(11), form: z.enum(["cloud", "normal"]),
  willingConfirmed: z.literal(true),
});
export const ProgrammedIllusionTriggerSchema = MagicMouthTriggerSchema.extend({ kind: z.literal("trigger-programmed-illusion") });
const sceneAction = { effectId: key, sceneConfirmed: z.literal(true) };
const enchantmentEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("break"), creature: spellTarget.optional(),
    cause: z.enum(["party harm", "lost hearing", "caster silenced or incapacitated", "hostility resumed", "memory interrupted", "suicidal order"]) }),
  z.object({ type: z.literal("dominate-order"), order: sceneDescription }),
  z.object({ type: z.literal("dominate-damage"), wisdomSaveModifier: sceneModifier }),
  z.object({ type: z.literal("geas-violation") }),
  z.object({ type: z.literal("memory-complete") }),
  z.object({ type: z.literal("aura-save"), creature: spellTarget, wisdomSaveModifier: sceneModifier,
    trigger: z.enum(["exposure", "turn ended beyond sight and range", "daily save", "harmed by focus"]) }),
]);
export const EnchantmentActionSchema = z.object({ kind: z.literal("enchantment-event"), ...sceneAction, event: enchantmentEvent });
export const SceneMagicActionSchema = z.object({
  kind: z.literal("scene-magic-event"), ...sceneAction,
  event: z.discriminatedUnion("type", [
    z.object({ type: z.literal("ward-travel") }),
    z.object({ type: z.literal("ward-creature"), creature: spellTarget, creatureKind: wardCreature.optional(),
      password: spellTarget.optional(), extraApplies: z.boolean().optional(), charismaModifier: sceneModifier.optional() }),
    z.object({ type: z.literal("leave-hallow"), creature: spellTarget }),
    z.object({ type: z.literal("inspect-inscription"), investigationModifier: sceneModifier }),
    z.object({ type: z.literal("move-inscription"), distanceFromOriginFeet: z.number().min(0).max(1_000_000) }),
    z.object({ type: z.literal("trigger-inscription"), creature: spellTarget, password: spellTarget.optional(),
      targets: z.array(z.object({ name: spellTarget, saveModifier: sceneModifier,
        sleepImmune: z.boolean().optional() })).max(100) }),
    z.object({ type: z.literal("release-prisoner") }),
    z.object({ type: z.literal("move-double"), destination: spellTarget, feet: z.number().positive().max(1000) }),
    z.object({ type: z.literal("double-senses"), remote: z.boolean() }),
    z.object({ type: z.literal("mislead-attack-or-cast") }),
    z.object({ type: z.literal("change-altitude"), feet: z.number().int().min(-20).max(20) }),
    z.object({ type: z.literal("gaseous-zero-hp") }),
    z.object({ type: z.literal("activate-clone"), originalDeadAndSoulFreeAndWilling: z.literal(true) }),
    z.object({ type: z.literal("change-duplicate-hp"), amount: z.number().int().min(-10_000).max(5000),
      laboratoryAndMaterials: z.literal(true).optional() }),
  ]),
});
export type SceneMagicAction = z.infer<typeof SceneMagicActionSchema>;
export const InfluenceActionSchema = z.discriminatedUnion("kind", [
  ProgrammedIllusionTriggerSchema,
  z.object({ kind: z.literal("inspect-illusion"), ...sceneAction, observer: spellTarget, investigationModifier: sceneModifier }),
  z.object({ kind: z.literal("truth-save"), ...sceneAction, creature: spellTarget, charismaSaveModifier: sceneModifier }),
  z.object({ kind: z.literal("end-suggestion"), ...sceneAction, creature: spellTarget }),
  z.object({ kind: z.literal("move-image"), ...sceneAction, destination: spellTarget }),
  z.object({ kind: z.literal("projected-senses"), ...sceneAction, useProjection: z.boolean() }),
  z.object({ kind: z.literal("damage-projection"), ...sceneAction }),
  EnchantmentActionSchema,
]);

export const CampaignProgressCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("travel"), revision: progressRevision, areaId: key, minutes: z.number().int().min(1).max(43_200).optional(),
    carriedHeroIds:z.array(key).optional() }),
  z.object({ kind: z.literal("advance-time"), revision: progressRevision, minutes: z.number().int().min(1).max(43_200) }),
  z.object({ kind: z.literal("market"), revision: progressRevision, open: z.boolean() }),
  z.object({ kind: z.literal("encumbrance"), revision: progressRevision, recipientId: key, enabled: z.boolean() }),
  z.object({ kind: z.literal("coins"), revision: progressRevision, recipientId: key,
    operation: z.enum(["add", "remove"]), copper: z.number().int().positive().safe() }),
  z.object({ kind: z.literal("end-exploration-spell"), revision: progressRevision, effectId: key }),
  z.object({ kind: z.literal("switch-clairvoyance-sense"), revision: progressRevision, effectId: key, sense: ClairvoyanceSenseSchema }),
  ArcaneEyeMoveSchema.extend({ kind: z.literal("move-arcane-eye"), revision: progressRevision }),
  MagicMouthTriggerSchema.extend({ kind: z.literal("trigger-magic-mouth"), revision: progressRevision }),
  ArcaneLockPasswordSchema.extend({ kind: z.literal("speak-arcane-lock-password"), revision: progressRevision }),
  TreeStrideStepSchema.extend({ kind: z.literal("tree-stride-step"), revision: progressRevision }),
  WindWalkFormSchema.extend({ kind: z.literal("wind-walk-form"), revision: progressRevision }),
  ProgrammedIllusionTriggerSchema.extend({ revision: progressRevision }),
  EnchantmentActionSchema.extend({ revision: progressRevision }),
  SceneMagicActionSchema.extend({ revision: progressRevision }),
  SummonJournalActionSchema.extend({ revision: progressRevision }),
  toggleMansion.extend({ revision: progressRevision }),
  recordDemiplaneContents.extend({ revision: progressRevision }),
  operateSecretChest.extend({ revision: progressRevision }),
  eatGoodberry.extend({ revision: progressRevision }),
  changeCompanion.extend({ revision: progressRevision }),
  z.object({ kind: z.literal("add-quest"), revision: progressRevision, title: questTitle }),
  z.object({ kind: z.literal("quest-status"), revision: progressRevision, questId: key, status: QuestStatusSchema }),
  z.object({ kind: z.literal("pin-quest"), revision: progressRevision, questId: key.nullable() }),
  TrackedItemStackSchema.extend({
    kind: z.literal("inventory"),
    revision: progressRevision,
    recipientId: key,
    operation: z.enum(["add", "remove"]),
  }),
  z.object({
    kind: z.literal("exploration"),
    revision: progressRevision,
    entry: ExplorationKindSchema,
    index: entryIndex,
    note: publicNote.optional(),
    potionRecipientId: key.optional(),
    gearReward: z.object({ item: GearKeySchema, recipientId: key }).optional(),
    inventoryReward: TrackedItemStackSchema.extend({ recipientId: key }).optional(),
    hazard: z.object({
      targetId: key,
      dexteritySaveDc: z.number().int().min(5).max(30),
      damageDice: z.number().int().min(1).max(10),
    }).optional(),
  }),
]);
export type CampaignProgressCommand = z.infer<typeof CampaignProgressCommandSchema>;

export function explorationSource(plan: CampaignPlan | null | undefined, kind: ExplorationEntry["kind"], index: number):
  { areaId: string; label: string; text?: string; guidance?: string } | undefined {
  switch (kind) {
    case "clue": {
      const milestone = plan?.mainStory.milestones[index];
      return milestone?.clue && { areaId: milestone.areaId, label: milestone.objective, text: milestone.clue.revelation, guidance: milestone.clue.discovery };
    }
    case "puzzle": {
      const puzzle = plan?.preparation?.puzzles[index];
      return puzzle && { areaId: puzzle.areaId, label: puzzle.title, guidance: `Solution: ${puzzle.solution} Fallback: ${puzzle.fallback}` };
    }
    case "trap": {
      const trap = plan?.preparation?.traps[index];
      return trap && { areaId: trap.areaId, label: trap.title, guidance: `Trigger: ${trap.trigger} Bypass: ${trap.bypass}` };
    }
    case "reward": {
      const reward = plan?.preparation?.rewards[index];
      return reward && { areaId: reward.areaId, label: reward.title, text: reward.loot, guidance: reward.condition };
    }
    case "milestone": {
      const milestone = plan?.mainStory.milestones[index];
      return milestone && { areaId: milestone.areaId, label: milestone.objective };
    }
    case "npc": {
      const npc = plan?.npcs[index];
      return npc && { areaId: npc.areaId, label: npc.name };
    }
  }
}

// Server-only notes. Quotes are scoped to the seats that witnessed them.
const memoryLine = z.string().trim().min(1).max(400);
export const ActionStatusSchema = z.enum(["pending", "awaiting-roll", "success", "failure", "resolved", "blocked", "attempted", "deferred", "interrupted", "partial", "denied", "pending-effect", "abandoned"]);
export const NpcFacetSchema = z.enum(["attitude", "promise", "knowledge", "grievance", "favor", "location", "objective", "availability", "suspects", "mistaken", "conceals", "disclosed", "trade", "fulfilled", "broken"]);
const narrativeMemory = z.object({
  readiness:z.object({route:entryIndex,areaId:key,actionId:key,playerId:key,witnesses:z.array(key),quote:memoryLine}).optional(),
  benefits: z.array(z.object({
    id:key, areaId:key, witnesses:z.array(key), consequence:detail, cover:z.boolean(), spent:z.boolean(),
  })).optional(),
  custody: z.array(z.object({
    permission:z.object({recipient:key,location:memoryLine,witnesses:z.array(key),quote:memoryLine,
      loanActionId:key.optional(),recipientId:key.optional()}).optional(),
    quantity:z.number().int().positive().optional(),
    holderId:key.optional(), ownerId:key.optional(), objectId:memoryLine.optional(), areaId:key.optional(),
    holderPlayerId:key.optional(),
    item: z.string().min(1).max(2000), holder: memoryLine, previous: memoryLine.optional(),
    owner: memoryLine.optional(), mode: z.enum(["possession","loan","carrying","control","use","handoff"]),
    witnesses: z.array(key), quote: memoryLine,
  })).optional(),
  offers:z.array(z.object({npc:entryIndex,playerId:key,location:memoryLine,item:key,
    promise:key.optional(),quote:memoryLine,witnesses:z.array(key)})).optional(),
  commitments: z.array(z.object({ subject: key, playerId: key, witnesses: z.array(key),
    phase: z.enum(["accepted","dispatched","fulfilled","failed"]), quote: memoryLine })).optional(),
  branchResults: z.array(z.object({ subject: key, outcome: z.enum(["success","failure","delay","negotiation","detour"]) })).optional(),
  containedEncounter:entryIndex.optional(),
  finale: z.object({ route: entryIndex, condition: key, proof: z.object({
    actionId:key, playerId:key, actor:memoryLine, revision:z.number().int().nonnegative(),
    areaId:key.optional(), witnesses:z.array(key).optional(),
    intent:z.string().min(1).max(2000), quote:memoryLine,
  }).optional() }).optional(),
  ledger: z.array(z.object({ subject: key, quote: memoryLine, witnesses: z.array(key), areaId: key.optional(), factId:key.optional(),
    kind: z.enum(["branch", "combat", "choice", "discovery", "deduction", "personal", "obligation", "objective"]) })).optional(),
  pace: z.array(z.object({ witnesses: z.array(key), beat: key, streak: z.number().int().positive(),
    quietTurns: z.number().int().min(0).max(20).optional(),
    trail: z.array(key).max(5).optional(),
  })).optional(),
  actions: z.array(z.object({
    actionId: key, playerId: key, intent: z.string().min(1).max(2000), location: memoryLine, witnesses: z.array(key).optional(),
    status: ActionStatusSchema, evidence: memoryLine.optional(), check: memoryLine.optional(),
    release:z.object({areaId:key,actor:memoryLine,target:memoryLine}).optional(),
    nextJourney:z.object({npc:entryIndex,from:key,to:key,actor:memoryLine,preparationId:key.optional()}).optional(),
    nextEscort:z.object({from:key,to:key,actor:memoryLine,target:key,releaseId:key,version:z.number().int().nonnegative()}).optional(),
    proposedJourney:z.object({npc:entryIndex,from:key,to:key,preparationId:key.optional()}).optional(),
    pendingCommand: detail.optional(), fulfilledBy:key.optional(),
    controlSnapshot:z.string().regex(/^[a-f0-9]{64}$/).optional(),
    repeatedDeferral:z.literal(true).optional(),
    conflict: z.string().max(2000).optional(),
    steps: z.array(z.object({ text: z.string().max(2000), done: z.boolean() })).max(6).optional(),
  })).optional(),
  transports:z.array(z.object({
    preparationId:key,npc:entryIndex,group:key,vehicle:key.optional(),areaId:key,to:key,
    status:z.enum(["ready","arrived"]),quote:memoryLine,witnesses:z.array(key).min(1),
  })).optional(),
  world: z.array(z.object({
    subject: key, quote: memoryLine, witnesses: z.array(key), history: z.array(memoryLine),
    condition:z.enum(["locked","barred","broken","jammed","destroyed","missing","disconnected","damaged","obstructed","consumed","prepared","connected","unlocked","repaired"]).optional(),
    version: z.number().int().positive().optional(),
  })).optional(),
  relationships: z.array(z.object({
    npc: entryIndex, facet: NpcFacetSchema, hero: key.optional(), quote: memoryLine, witnesses: z.array(key),
    areaId:key.optional(),
    availability:z.enum(["dead","absent","present"]).optional(),
  })).optional(),
  openingWitnesses: z.array(z.object({role:key.regex(/^[\p{L}-]+$/u),quote:memoryLine,witnesses:z.array(z.string())})).max(8).optional(),
  openingCommunity: z.object({name:key,witnesses:z.array(key).min(1)}).optional(),
  openingAccount: z.object({text:z.string().trim().min(1).max(2400),witnesses:z.array(z.string())}).optional(),
  developments: z.array(z.object({ index: entryIndex, minute: z.number().int().nonnegative(), shown: z.boolean() })).max(8).optional(),
  pronunciations: z.array(z.object({ name: key, sounds: key })).max(48).optional(),
  defeatedEncounters: z.array(entryIndex).max(16).optional(),
  passages:z.array(z.object({
    encounter:entryIndex,from:key,to:key,station:entryIndex.optional(),
    grant:z.object({actionId:key,playerId:key,quote:memoryLine,witnesses:z.array(key).min(1)}).optional(),
  })).max(16).optional(),
  mechanisms: z.array(z.object({ index: entryIndex, progress: memoryLine, completedSteps: z.number().int().min(0).max(4).optional(),
    setting: memoryLine.optional(), witnesses: z.array(key).optional(), locked:z.boolean().optional(),
    cost: memoryLine.optional(), outcome: z.enum(["solved", "bypassed"]).optional() })).max(8).optional(),
  scenes: z.array(z.object({
    areaId: key.nullish(), location: z.string().min(1).max(400), witnesses: z.array(key),
    goal: memoryLine.optional(), danger: memoryLine.optional(), opposition:entryIndex.optional(),
    facts: z.array(memoryLine).max(6), recent: z.array(memoryLine).max(3),
    deferred: z.array(memoryLine).max(8).optional(),
  })),
  callbacks: z.array(z.object({
    areaId: key.nullish(), witnesses: z.array(key), location: z.string().min(1).max(400),
    quote: memoryLine, npc: entryIndex.optional(),
  })),
  puzzles: z.array(z.object({
    index: entryIndex, witnesses: z.array(key),
    clues: z.array(memoryLine).max(6), attempts: z.array(memoryLine).max(6),
    testsSinceProgress: z.number().int().min(0).max(2).optional(),
    progress: memoryLine.optional(), hint: z.enum(["notice", "compare", "fallback"]).optional(),
    outcome: z.enum(["solved", "bypassed"]).optional(),
  })).max(32),
});
export type NarrativeMemory = z.infer<typeof narrativeMemory>;

export const CampaignPlaySchema = z.object({
  // Private history of changes to the prepared adventure. The canonical
  // gameplay records below remain authoritative, including for older saves.
  storyEvents: z.array(z.object({
    revision:z.number().int().nonnegative(),
    changes:z.array(z.object({
      node:z.string().min(1).max(512), value:z.string().max(2400).nullable(),
      playerId:key.optional(),
    })).min(1),
  })).optional(),
  narrative: narrativeMemory.optional(),
  authoring: NarrativeReportSchema.optional(),
  plan: CampaignPlanSchema.nullable(),
  session: CampaignSessionSchema,
  progress: CampaignProgressSchema.optional(),
  pendingOpening: z.string().trim().min(1).optional(),
  originalOpening: z.string().trim().min(1).optional(),
  pendingOpeningDecision: OpeningDecisionSchema.optional(),
  openingDecision: OpeningDecisionSchema.optional(),
  characterKnowledge: z.array(z.object({
    fact: z.string().trim().min(1).max(400),
    characterIds: z.array(key).min(1),
  })).optional(),
  recentSceneChoices: z.array(z.object({
    areaId: key.nullable(),
    scene: RequestDecisionSchema.shape.scene,
    playerIds: z.array(key).min(1),
    question: RequestDecisionSchema.shape.question,
    suggestions: RequestDecisionSchema.shape.suggestions,
    suggestionChecks: RequestDecisionSchema.shape.suggestionChecks,
  })).max(8).optional(),
}).superRefine(({ plan, session, progress, pendingOpening }, ctx) => {
  if (session.status === "lobby"
    ? !plan || !pendingOpening || session.number !== 1 || session.decision || session.recaps?.length
    : pendingOpening !== undefined) {
    ctx.addIssue({ code: "custom", path: ["pendingOpening"], message: "Only a new campaign in the lobby may have a pending opening." });
  }
  const pending=session.decision;
  if(pending?.nearbyReturn || pending?.answers.some(a=>a.input.kind==="explore")){
    const areaId=pending.scene?plan?.areas.find(a=>a.name===pending.scene)?.id:progress?.currentAreaId;
    if(!areaId || !plan?.nearby?.some(r=>r.areaId===areaId) || pending.scene!==session.partyScenes?.[0]?.location ||
        pending.nearbyReturn && (pending.nearbyReturn.areaId!==areaId || !progress?.nearby?.some(s=>s.areaId===areaId))){
      ctx.addIssue({code:"custom",path:["session","decision"],message:"Nearby actions must belong to the active scene."});
    }
  }
  if (!progress) return;
  const visits=progress.nearby??[];
  if(new Set(visits.map(v=>v.areaId)).size!==visits.length || visits.some(v=>{
    const room=plan?.nearby?.find(r=>r.areaId===v.areaId);
    return !room || v.armed && !room.cache?.trap || v.seen.some(i=>!room.details[i]) ||
      v.triggeredAt!==undefined && (v.status!=="triggered" || v.triggeredAt>progress.elapsedMinutes+(progress.activityMinutes??0)) ||
      !v.armed && ["noticed","triggered","disarmed","bypassed"].includes(v.status);
  })) ctx.addIssue({code:"custom",path:["progress","nearby"],message:"Invalid nearby exploration record."});
  const seen = new Set(progress.visitedAreaIds);
  const known = new Set(plan?.areas.map(({ id }) => id));
  const validCurrent = plan
    ? progress.currentAreaId !== null && seen.has(progress.currentAreaId) && seen.has(plan.openingAreaId)
    : progress.currentAreaId === null;
  if (!validCurrent || seen.size !== progress.visitedAreaIds.length ||
    progress.visitedAreaIds.some((id) => !known.has(id))) {
    ctx.addIssue({ code: "custom", path: ["progress"], message: "Campaign progress references invalid areas." });
  }
  const routes = new Set(plan?.routes.map(({ from, to }) => routeKey(from, to)));
  const traversed = new Set(progress.travelledPaths.map(({ from, to }) => routeKey(from, to)));
  if (traversed.size !== progress.travelledPaths.length ||
    progress.travelledPaths.some(({ from, to }) => !seen.has(from) || !seen.has(to) || !routes.has(routeKey(from, to)))) {
    ctx.addIssue({ code: "custom", path: ["progress", "travelledPaths"], message: "Travel history references invalid or duplicate routes." });
  }
  if (new Set(progress.quests.map(({ id }) => id)).size !== progress.quests.length) {
    ctx.addIssue({ code: "custom", path: ["progress", "quests"], message: "Quest IDs must be unique." });
  }
  const recorded = new Set(progress.exploration.map(({ kind, index }) => `${kind}:${index}`));
  if (recorded.size !== progress.exploration.length || progress.exploration.some(({ kind, index, areaId }) =>
    !seen.has(areaId) || explorationSource(plan, kind, index)?.areaId !== areaId)) {
    ctx.addIssue({ code: "custom", path: ["progress", "exploration"], message: "Exploration records must reference distinct entries in visited areas." });
  }
  const checkpoints = progress.storyCheckpoints ?? [];
  if (new Set(checkpoints.map(({ index }) => index)).size !== checkpoints.length ||
    checkpoints.some(({ index }) => !plan?.mainStory.milestones[index])) {
    ctx.addIssue({ code: "custom", path: ["progress", "storyCheckpoints"], message: "Story checkpoints must reference distinct main-story milestones." });
  }
});
export type CampaignPlay = z.infer<typeof CampaignPlaySchema>;

function routeKey(from: string, to: string): string {
  return JSON.stringify([from, to].sort());
}

export function campaignProgress(play: CampaignPlay): CampaignProgress {
  const openingAreaId = play.plan?.openingAreaId ?? null;
  const elapsedMinutes = play.progress?.elapsedMinutes ?? 0;
  const activityMinutes = play.progress?.activityMinutes;
  const now = elapsedMinutes + (activityMinutes ?? 0);
  return {
    revision: 0,
    currentAreaId: openingAreaId,
    visitedAreaIds: openingAreaId ? [openingAreaId] : [],
    travelledPaths: [],
    quests: [],
    ...play.progress,
    elapsedMinutes,
    activityMinutes,
    explorationSpells: play.progress?.explorationSpells?.filter((effect) => isExplorationSpellActive(effect, now)),
    exploration: play.progress?.exploration ?? [],
  };
}

export function campaignStoryStages(plan: CampaignPlan, progress: CampaignProgress): (StoryStage | null)[] {
  return plan.mainStory.milestones.map((_, index) => {
    const recorded = progress.storyCheckpoints?.find((entry) => entry.index === index)?.stage;
    if (recorded === "resolved" || progress.exploration.some((entry) => entry.index === index && entry.kind === "milestone")) {
      return "resolved";
    }
    if ((!recorded || recorded === "lead") &&
      progress.exploration.some((entry) => entry.index === index && entry.kind === "clue")) {
      return "discovery";
    }
    return recorded ?? null;
  });
}

export function campaignConclusion(play: CampaignPlay, progress = campaignProgress(play)): "completed" | "failed" | "partial" | "abandoned" | undefined {
  if (!play.plan || campaignStoryStages(play.plan, progress).at(-1) !== "resolved") return undefined;
  const status = progress.quests[0]?.status;
  if (status === "failed" && progress.storyCheckpoints?.some((c) => c.partial && c.index === play.plan!.mainStory.milestones.length - 1)) return "partial";
  return status === "completed" || status === "failed" || status === "abandoned" ? status : undefined;
}

export function campaignActLevel({ min, max }: CampaignLevelRange, actIndex: number, actCount: number): number {
  if (actCount <= 1) return min;
  return min + Math.round((max - min) * Math.min(actIndex, actCount - 1) / (actCount - 1));
}

export function campaignEntryLevel(play: CampaignPlay, progress = campaignProgress(play)): number | undefined {
  const { plan } = play;
  if (!plan?.levelRange) return undefined;
  if (play.session.status === "lobby" || plan.levelRange.min === plan.levelRange.max) return plan.levelRange.min;
  const stages = campaignStoryStages(plan, progress);
  const completedActs = stages.filter((stage) => stage === "resolved").length;
  return campaignActLevel(plan.levelRange, completedActs, stages.length);
}

export type CampaignPlayView = {
  libraryAdventure?: boolean;
  reminder?: string[];
  ruleset: typeof RULESET;
  length: CampaignPlan["length"] | null;
  conclusion?: ReturnType<typeof campaignConclusion>;
  levelRange?: CampaignLevelRange;
  entryLevel?: number;
  openingArea: { name: string; description: string } | null;
  session: Omit<CampaignSession, "decision" | "decisionLeaderQueue" | "sceneDecisionQueues" | "decisionLeadersServed"> & {
    decision: PlayerDecisionView | null;
    preparation?: {id:string;location:string;suggestions:string[];suggestionSkills?:(Skill|null)[];queued?:string};
  };
  progress: {
    revision: number;
    currentAreaId: string | null;
    areas: { id: string; name: string }[];
    paths: { from: string; to: string }[];
    quests: CampaignQuest[];
    pinnedQuestId?: string;
    elapsedMinutes: number;
    activityMinutes?: number;
    marketOpen?: true;
    explorationSpells?: ExplorationSpellEffect[];
    recallSanctuaries?: CampaignProgress["recallSanctuaries"];
    demiplanes?: CampaignProgress["demiplanes"];
    spellCompanions?: CampaignProgress["spellCompanions"];
    exploration: ExplorationEntry[];
    /** Names of journaled people and objects already quoted in public notes. */
    storyNames?: { name: string; kind: "npc" | "object" }[];
    carriedClues?: string[];
    storyStages?: (StoryStage | null)[];
  };
};
