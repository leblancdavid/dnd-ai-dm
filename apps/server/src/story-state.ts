import { campaignConclusion, campaignProgress, type CampaignPlay, type CampaignPlan, type CampaignProgress,
  type NarrativeMemory, type StoryStage, type SkillCheckRound } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";

export const emptyMemory = (): NarrativeMemory => ({ scenes: [], callbacks: [], puzzles: [] });
export const keyOf = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/** Normalize common restatements, keeping the object and distinguishing actions. */
export function decisionKey(text: string) {
  return keyOf(text).replace(/\b(?:gate|entrance|doorway|door)\b/g, "door")
    .replace(/\b(?:sealed|locked|barred)\b/g, "closed")
    .replace(/\b(?:inspect|investigate|examine|study|search|look at|check)\b/g, "inspect")
    .replace(/\b(?:speak to|talk to|ask|question)\b/g, "ask")
    .replace(/\b(?:a|an|the|you|your|what|do|would|like|to|about|how|will|with|proceed|now|next|then|want|can)\b/g, "")
    .match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
}

export function checkDisposition(round: SkillCheckRound, entries: StoryUpdate["outcomes"]) {
  for (const entry of entries ?? []) {
    const action = round.actions[entry.action];
    if (!action) return "Use submitted action indices.";
    const roll = round.results.find((item) => item.playerId === action.playerId);
    if (!roll && action.plannedCheck && entry.status !== "blocked") return "Request the planned skill check first.";
    if (roll?.success !== undefined && (entry.status === "success" || entry.status === "failure") &&
        roll.success !== (entry.status === "success")) return "The outcome contradicts the recorded check.";
  }
  return null;
}

export function currentFact(memory: NarrativeMemory, subject: string, quote: string, witnesses: string[]) {
  const other = memory.world ?? [];
  const prior = other.find((entry) => keyOf(entry.subject) === keyOf(subject));
  const history = prior && prior.quote !== quote ? [...prior.history, prior.quote].slice(-4) : prior?.history ?? [];
  memory.world = [{ subject, quote, witnesses, history }, ...other.filter((entry) => entry !== prior)].slice(0, 64);
}

export function settledPuzzles(memory: NarrativeMemory | undefined, progress: Pick<CampaignProgress, "exploration">) {
  return new Set([
    ...progress.exploration.filter(({ kind }) => kind === "puzzle").map(({ index }) => index),
    ...[...memory?.mechanisms ?? [], ...memory?.puzzles ?? []].filter(({ outcome }) => outcome).map(({ index }) => index),
  ]);
}

export function availableRoutes(plan: CampaignPlan, memory: NarrativeMemory | undefined, stages: (StoryStage | null)[],
  progress: Pick<CampaignProgress, "exploration">) {
  const puzzles = settledPuzzles(memory, progress);
  return plan.mainStory.climax?.routes?.filter(({ discovery, puzzle, blockedByEvent }) =>
    (discovery === undefined || ["discovery", "climax", "resolved"].includes(stages[discovery] ?? "")) &&
    (puzzle === undefined || puzzles.has(puzzle)) &&
    (blockedByEvent === undefined || !memory?.developments?.some(({ index }) => index === blockedByEvent)));
}

/** Run inside the save transaction. A prompt, roll or chat message never ticks a clock. */
export function advanceDevelopments(play: CampaignPlay, before?: CampaignProgress) {
  const events = play.plan?.preparation?.developments;
  if (!events?.length || !before || !play.progress || play.session.status !== "active" || campaignConclusion(play)) return;
  const progress = play.progress;
  const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const moved = before.currentAreaId !== progress.currentAreaId;
  const puzzles = settledPuzzles(play.narrative, progress);
  events.forEach(({ trigger, areaId, minutes, puzzle, preventedByPuzzle, subject, change }, index) => {
    if (play.narrative?.developments?.some((event) => event.index === index) ||
        (preventedByPuzzle !== undefined && puzzles.has(preventedByPuzzle))) return;
    const due = trigger === "elapsed" ? minutes !== undefined && minute >= minutes && before.elapsedMinutes + (before.activityMinutes ?? 0) < minutes
      : trigger === "departure" ? moved && before.currentAreaId === areaId
      : trigger === "return" ? moved && progress.currentAreaId === areaId && before.visitedAreaIds.includes(areaId)
      : puzzle !== undefined && puzzles.has(puzzle);
    if (!due) return;
    const memory = play.narrative ??= emptyMemory();
    (memory.developments ??= []).push({ index, minute, shown: false });
    currentFact(memory, subject, change, []);
  });
}

type Action = NonNullable<NarrativeMemory["actions"]>[number];
export function trackActions(memory: NarrativeMemory, location: string, round: SkillCheckRound,
  outcomes: StoryUpdate["outcomes"], awaiting?: string, combat = false, simulated = false) {
  const records = memory.actions ?? [];
  const current = round.actions.flatMap<Action>(({ playerId, text, actionId }, i) => {
    if (!actionId) return [];
    const previous = records.find((entry) => entry.actionId === actionId);
    const result = outcomes?.find(({ action }) => action === i);
    const roll = round.results.find((entry) => entry.playerId === playerId);
    const status = result?.status ?? (combat ? "interrupted" : awaiting === playerId && !roll ? "awaiting-roll"
      : simulated && !awaiting ? "resolved" : previous?.status === "deferred" ? "deferred" : "pending");
    return [{ actionId, playerId, location, intent: text, status, evidence: result?.quote, check: roll?.summary.slice(0, 400) }];
  });
  memory.actions = [...current, ...records.filter((entry) => !current.some((item) => entry.actionId === item.actionId))]
    .sort((a, b) => Number(openAction(b)) - Number(openAction(a))).slice(0, 128);
}
export const openAction = (entry: Action) => ["pending", "awaiting-roll", "deferred", "interrupted"].includes(entry.status);

export function withdrawCheck(play: CampaignPlay) {
  const check = play.session.decision?.skillCheck;
  if (!check) return;
  for (const action of play.narrative?.actions ?? []) {
    if (openAction(action) && check.round.actions.some(({ actionId }) => actionId === action.actionId)) {
      action.status = "blocked";
      action.evidence = "The pending check was withdrawn.";
    }
  }
}

/** Never summarize raw prompts, intentions, backstage changes or another group's discoveries. */
export function storyReminder(play: CampaignPlay, seat: string, host: boolean): string[] {
  if (play.session.status === "lobby") return [];
  const progress = campaignProgress(play);
  const group = play.session.partyScenes?.find(({ playerIds }) => playerIds.includes(seat)) ??
    (host ? play.session.partyScenes?.[0] : undefined);
  const location = group?.location ?? play.plan?.areas.find(({ id }) => id === progress.currentAreaId)?.name;
  // A host may play this aloud to the whole table, even during a split.
  const audience = host ? [...new Set([
    ...play.session.partyScenes?.flatMap(({ playerIds }) => playerIds) ?? [],
    ...play.narrative?.scenes.flatMap(({ witnesses }) => witnesses) ?? [],
    ...play.narrative?.actions?.map(({ playerId }) => playerId) ?? [],
  ])] : [seat];
  const shared = ({ witnesses }: { witnesses: string[] }) => audience.length > 0 && audience.every((id) => witnesses.includes(id));
  const scene = play.narrative?.scenes.find((entry) => shared(entry) && entry.location === location);
  const quest = progress.quests.find(({ status, id }) => status === "active" && id === progress.pinnedQuestId) ??
    progress.quests.find(({ status }) => status === "active");
  const settled = settledPuzzles(play.narrative, progress);
  const puzzle = play.narrative?.puzzles.find((entry) => shared(entry) && !settled.has(entry.index) &&
    play.plan?.areas.find(({ id }) => id === play.plan?.preparation?.puzzles[entry.index]?.areaId)?.name === location);
  const superseded = new Set(play.narrative?.world?.flatMap(({ history }) => history));
  const current = play.narrative?.world?.find(shared);
  return [...new Set([location, scene?.goal ?? quest?.title, scene?.danger, current?.quote, scene?.facts.at(-1),
    puzzle?.clues.at(-1), scene?.recent.at(-1) ?? quest?.updates?.at(-1)?.text]
    .filter((line): line is string => !!line && (line === current?.quote || ![...superseded].some((old) => line.includes(old))))
    .map((line) => line.length > 280 ? `${line.slice(0, 276).replace(/\s+\S*$/, "")}…` : line))];
}
