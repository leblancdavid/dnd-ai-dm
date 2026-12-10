import { z } from "zod";

export const RULESET = "srd-5.1";

export const CAMPAIGN_LENGTHS = ["one-off", "short", "medium", "long"] as const;
export const CAMPAIGN_LENGTH_LABELS = {
  "one-off": "One-off (1 session)",
  short: "Short (2–4 sessions)",
  medium: "Medium (5–10 sessions)",
  long: "Long (11+ sessions)",
} as const;
export const CampaignLengthSchema = z.enum(CAMPAIGN_LENGTHS);

const key = z.string().min(1).max(80);
const detail = z.string().trim().min(1).max(1000);

export const CampaignBlueprintSchema = z.object({
  environment: detail,
  openingAreaId: key,
  areas: z.array(z.object({
    id: key,
    name: detail,
    description: detail,
  })).min(1).max(16),
  routes: z.array(z.object({ from: key, to: key, description: detail })).max(40),
  mainStory: z.object({
    conflict: detail,
    stakes: detail,
    milestones: z.array(z.object({ areaId: key, objective: detail })).min(1).max(12),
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
    role: detail,
    motive: detail,
    areaId: key,
  })).min(1).max(16),
  encounters: z.array(z.object({
    areaId: key,
    kind: z.enum(["combat", "social", "exploration", "hazard"]),
    setup: detail,
    objective: detail,
    monsterKeys: z.array(key).max(6),
    alternatives: detail,
  })).min(1).max(16),
  detourGuidance: detail,
});

export const CampaignPlanSchema = CampaignBlueprintSchema.extend({
  ruleset: z.literal(RULESET),
  length: CampaignLengthSchema,
}).superRefine((plan, ctx) => {
  const areaIds = new Set(plan.areas.map((area) => area.id));
  const issue = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  if (areaIds.size !== plan.areas.length) issue("areas", "Area IDs must be unique.");
  if (!areaIds.has(plan.openingAreaId)) issue("openingAreaId", "Opening area is missing.");
  for (const [path, locations] of [
    ["milestones", plan.mainStory.milestones],
    ["sideStories", plan.sideStories],
    ["npcs", plan.npcs],
    ["encounters", plan.encounters],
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
});
export type CampaignPlan = z.infer<typeof CampaignPlanSchema>;

export const RequestDecisionSchema = z.object({
  playerId: key,
  question: z.string().trim().min(1).max(500),
  suggestions: z.array(z.string().trim().min(1).max(160)).max(4),
});
export type RequestDecisionInput = z.infer<typeof RequestDecisionSchema>;

const DecisionSchema = RequestDecisionSchema.extend({
  id: key,
});
export type PlayerDecision = z.infer<typeof DecisionSchema>;

export const AnswerDecisionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("suggestion"), index: z.number().int().min(0).max(3) }),
  z.object({ kind: z.literal("custom"), content: z.string().trim().min(1).max(2000) }),
  z.object({ kind: z.literal("pass") }),
  z.object({ kind: z.literal("nothing") }),
]);
export type AnswerDecisionInput = z.infer<typeof AnswerDecisionSchema>;

export const SessionStatusSchema = z.enum(["active", "paused"]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const CampaignSessionSchema = z.object({
  number: z.number().int().positive(),
  status: SessionStatusSchema,
  decision: DecisionSchema.nullable(),
});
export type CampaignSession = z.infer<typeof CampaignSessionSchema>;

export const QuestStatusSchema = z.enum(["active", "completed", "failed", "abandoned"]);
export type QuestStatus = z.infer<typeof QuestStatusSchema>;
const questTitle = z.string().trim().min(1).max(300);
const QuestSchema = z.object({ id: key, title: questTitle, status: QuestStatusSchema });
export type CampaignQuest = z.infer<typeof QuestSchema>;

const progressRevision = z.number().int().nonnegative().safe();
const AreaLinkSchema = z.object({ from: key, to: key });
export const MAX_CAMPAIGN_QUESTS = 100;
export const CampaignProgressSchema = z.object({
  revision: progressRevision,
  currentAreaId: key.nullable(),
  visitedAreaIds: z.array(key).max(16),
  travelledPaths: z.array(AreaLinkSchema).max(40),
  quests: z.array(QuestSchema).max(MAX_CAMPAIGN_QUESTS),
});
export type CampaignProgress = z.infer<typeof CampaignProgressSchema>;

export const CampaignProgressCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("travel"), revision: progressRevision, areaId: key }),
  z.object({ kind: z.literal("add-quest"), revision: progressRevision, title: questTitle }),
  z.object({ kind: z.literal("quest-status"), revision: progressRevision, questId: key, status: QuestStatusSchema }),
]);
export type CampaignProgressCommand = z.infer<typeof CampaignProgressCommandSchema>;

export const CampaignPlaySchema = z.object({
  plan: CampaignPlanSchema.nullable(),
  session: CampaignSessionSchema,
  progress: CampaignProgressSchema.optional(),
}).superRefine(({ plan, progress }, ctx) => {
  if (!progress) return;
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
});
export type CampaignPlay = z.infer<typeof CampaignPlaySchema>;

function routeKey(from: string, to: string): string {
  return JSON.stringify([from, to].sort());
}

export function campaignProgress(play: CampaignPlay): CampaignProgress {
  const openingAreaId = play.plan?.openingAreaId ?? null;
  return play.progress ?? {
    revision: 0,
    currentAreaId: openingAreaId,
    visitedAreaIds: openingAreaId ? [openingAreaId] : [],
    travelledPaths: [],
    quests: [],
  };
}

export type CampaignPlayView = {
  ruleset: typeof RULESET;
  length: CampaignPlan["length"] | null;
  openingArea: { name: string; description: string } | null;
  session: CampaignSession;
  progress: {
    revision: number;
    currentAreaId: string | null;
    areas: { id: string; name: string }[];
    paths: { from: string; to: string }[];
    quests: CampaignQuest[];
  };
};
