import { z } from "zod";
import { storyNamePattern, type CampaignPlan, type Character, type NarrativeMemory,
  type PartyScenes, type SkillCheckRound } from "@dnd/shared";
import { characterNarrationName, storyNarration } from "./story-narration";

const quote = z.string().trim().min(1).max(400);
const index = z.number().int().min(0).max(15);
const hints = ["notice", "compare", "fallback"] as const;
export const storyUpdateSchema = z.object({
  goal: quote.nullable().optional(),
  danger: quote.nullable().optional(),
  fact: quote.optional(),
  settled: z.array(z.object({ index, quote })).optional().describe("Deferred action indices just resolved, with evidence."),
  callback: z.object({ quote, npc: index.optional() }).optional(),
  puzzle: z.object({
    index, quote, kind: z.enum(["clue", "test", "progress", "solved", "bypassed"]),
    hint: z.enum(hints).optional(),
  }).optional(),
  outcomes: z.array(z.object({
    action: z.number().int().nonnegative(), quote,
    status: z.enum(["resolved", "blocked", "deferred"]),
  })).optional(),
}).describe("Private memory for this beat. Use exact quotes from the prose; null clears a goal or danger. Indices are zero-based.");
export type StoryUpdate = z.infer<typeof storyUpdateSchema>;

export function viewpoint(plan: CampaignPlan | null, areaId: string | null, party: Character[], scene?: PartyScenes[number]) {
  return {
    location: (scene?.location ?? plan?.areas.find(({ id }) => id === areaId)?.name ?? "Current scene").slice(0, 400),
    witnesses: scene?.playerIds ?? party.flatMap(({ playerId }) => playerId ? [playerId] : []),
  };
}
type View = ReturnType<typeof viewpoint>;
type Scene = NarrativeMemory["scenes"][number];
type Puzzle = NarrativeMemory["puzzles"][number];

const sameGroup = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
const samePlace = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const recent = (lines: string[], line: string | undefined, limit: number) =>
  line ? [...lines.filter((prior) => prior !== line), line].slice(-limit) : lines;

export function checkStoryUpdate(update: StoryUpdate, text: string, plan: CampaignPlan | null,
  memory: NarrativeMemory | undefined, view: View, resolved: number[]) {
  const { callback, puzzle } = update;
  const spoken = storyNarration(text).join(" ");
  const quotes = [update.goal, update.danger, update.fact, callback?.quote, puzzle?.quote,
    ...(update.settled ?? []).map(({ quote }) => quote),
    ...(update.outcomes ?? []).map(({ quote }) => quote)];
  if (quotes.some((line) => line && !spoken.includes(line))) return "Use verbatim spoken excerpts from this turn for story notes.";
  if (update.settled?.length) {
    const prior = memory && recallScene(memory, view).scene;
    if (update.settled.some(({ index }) => !prior?.deferred?.[index])) return "Choose an outstanding deferred action.";
  }
  if (update.outcomes && new Set(update.outcomes.map(({ action }) => action)).size !== update.outcomes.length) {
    return "Give each action only one outcome.";
  }
  if (callback?.npc !== undefined && !plan?.npcs[callback.npc]) return "Use an existing NPC index or omit npc.";
  if (!puzzle) return null;
  if (!plan?.preparation?.puzzles[puzzle.index]) return "Choose an existing puzzle index.";
  const records = memory?.puzzles.filter(({ index }) => index === puzzle.index) ?? [];
  if (resolved.includes(puzzle.index) || records.some(({ outcome }) => outcome)) return "That puzzle is already settled. Continue from its consequences.";
  const previous = records.find(({ witnesses }) => sameGroup(witnesses, view.witnesses));
  if (puzzle.hint && previous?.hint && hints.indexOf(puzzle.hint) <= hints.indexOf(previous.hint)) {
    return "This group already received that hint. Omit the repeated hint field.";
  }
  return null;
}

/** Persist only the outgoing viewpoint, never a handoff, a proposed choice or secret input. */
export function rememberScene(memory: NarrativeMemory | undefined, view: View, text: string, update: StoryUpdate = {},
  interrupted: string[] = []): NarrativeMemory {
  const { scenes = [], callbacks = [], puzzles = [] } = memory ?? {};
  const prior = memory && recallScene(memory, view).scene;
  const passage = storyNarration(text);
  const deferred = prior?.deferred?.filter((_, i) => !update.settled?.some(({ index }) => i === index)) ?? [];
  for (const intent of interrupted) if (!deferred.includes(intent)) deferred.push(intent);
  for (const entry of update.outcomes ?? []) {
    if (entry.status === "deferred" && !deferred.includes(entry.quote)) deferred.push(entry.quote);
  }
  const scene: Scene = {
    ...view,
    goal: update.goal === undefined ? prior?.goal : update.goal ?? undefined,
    danger: update.danger === undefined ? prior?.danger : update.danger ?? undefined,
    facts: recent(prior?.facts ?? [], update.fact, 6),
    recent: recent(prior?.recent ?? [], passage.at(-1), 3),
    deferred: deferred.length ? deferred.slice(-8) : undefined,
  };
  const next: NarrativeMemory = {
    scenes: [scene, ...scenes.filter((item) => !samePlace(item.location, view.location) ||
      !sameGroup(item.witnesses, view.witnesses))].slice(0, 16),
    callbacks: update.callback ? [{ ...view, ...update.callback },
      ...callbacks.filter((item) => item.quote !== update.callback?.quote || !sameGroup(item.witnesses, view.witnesses))].slice(0, 16) : callbacks,
    puzzles,
  };
  const event = update.puzzle;
  if (event) {
    const previous = puzzles.find((item) => item.index === event.index && sameGroup(item.witnesses, view.witnesses));
    const record: Puzzle = {
      ...previous, index: event.index, witnesses: view.witnesses,
      clues: recent(previous?.clues ?? [], event.kind === "clue" ? event.quote : undefined, 6),
      attempts: recent(previous?.attempts ?? [], event.kind === "test" ? event.quote : undefined, 6),
      testsSinceProgress: event.kind === "progress" || event.hint ? 0
        : Math.min(2, (previous?.testsSinceProgress ?? 0) + Number(event.kind === "test")),
      hint: event.hint ?? previous?.hint,
    };
    if (event.kind === "progress" || event.kind === "solved" || event.kind === "bypassed") record.progress = event.quote;
    if (event.kind === "solved" || event.kind === "bypassed") record.outcome = event.kind;
    next.puzzles = [record, ...puzzles.filter((item) => item !== previous)]
      .sort((a, b) => Number(!!b.outcome) - Number(!!a.outcome)).slice(0, 32);
  }
  return next;
}

export function recallScene(memory: NarrativeMemory, view: View) {
  const shared = ({ witnesses }: { witnesses: string[] }) =>
    view.witnesses.length > 0 && view.witnesses.every((id) => witnesses.includes(id));
  const scene = memory.scenes.find((entry) => shared(entry) && samePlace(entry.location, view.location));
  const callbacks = memory.callbacks.filter(shared)
    .sort((a, b) => Number(samePlace(b.location, view.location)) - Number(samePlace(a.location, view.location)))
    .slice(0, 5).map(({ location, quote, npc }) => ({ location, quote, npc }));
  const puzzles = memory.puzzles.filter(shared).map(({ witnesses, hint, ...puzzle }) => ({
    ...puzzle, hint, stalled: !puzzle.outcome && puzzle.testsSinceProgress === 2,
    nextHintIfStalled: puzzle.outcome ? undefined : hints[hint ? hints.indexOf(hint) + 1 : 0],
  }));
  return { scene, callbacks, puzzles };
}

export function uncoveredActions(actions: SkillCheckRound["actions"], party: Character[], text: string, update?: StoryUpdate) {
  if (actions.length < 2) return [];
  const spoken = storyNarration(text).join(" ");
  return actions.flatMap(({ playerId }, index) => {
    const hero = party.find((item) => item.playerId === playerId);
    if (!hero) return [];
    const name = characterNarrationName(hero, party);
    return update?.outcomes?.some((entry) => entry.action === index && spoken.includes(entry.quote)) ||
      storyNamePattern([name]).test(spoken) ? [] : [name];
  });
}
