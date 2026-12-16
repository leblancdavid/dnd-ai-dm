import { z } from "zod";
import { NpcFacetSchema, RecordQuestUpdateSchema, StoryStageSchema, type CampaignPlan, type Character, type NarrativeMemory,
  type PartyScenes, type SkillCheckRound } from "@dnd/shared";
import { characterNarrationName, storyNarration } from "./story-narration";
import { currentFact, keyOf, meaningfulOutcome, openAction, superseded } from "./story-state";
import { puzzleTransition } from "./story-puzzles";
import { actorMention, subjectMatch } from "./story-intent";
import { direct } from "./story-director";

const quote = z.string().trim().min(1).max(400);
const index = z.number().int().min(0).max(15);
const hints = ["notice", "compare", "fallback"] as const;
const label = z.string().trim().min(1).max(80);
export const outcomesSchema = z.array(z.object({
  action: z.number().int().nonnegative(), quote,
  together: z.array(index).min(2).optional().describe("Only for joint work: all cooperating action indices, including this one."),
  status: z.enum(["success", "failure", "resolved", "blocked", "attempted", "deferred"]),
})).max(32);
export const storyUpdateSchema = z.object({
  deduction: quote.optional().describe("A hypothesis voiced by a player, not established truth."),
  world: z.array(z.object({ subject: label, quote })).max(6).optional(),
  npcs: z.array(z.object({ npc: index, facet: NpcFacetSchema, hero: label.optional(), quote })).max(6).optional(),
  developments: z.array(z.object({ index, quote })).max(4).optional(),
  pronunciations: z.array(z.object({ name: label, sounds: label.regex(/^[\p{L}\p{M} '’-]+$/u) })).max(4).optional(),
  knowledge: z.array(z.object({ fact: quote, characterIds: z.array(label).min(1) })).max(6).optional(),
  journal: RecordQuestUpdateSchema.optional(),
  milestone: z.object({ index, stage: StoryStageSchema, quote }).optional(),
  complete: z.array(z.object({ actionId: label, quote })).max(16).optional(),
  purpose: label.optional().describe("Stable short goal of the next decision, e.g. cross river."),
  focus: label.optional().describe("Stable subject or object ID for that purpose, e.g. ferry rope."),
  goal: quote.nullable().optional(),
  danger: quote.nullable().optional(),
  fact: quote.optional(),
  settled: z.array(z.object({ index, quote })).optional().describe("Deferred action indices just resolved, with evidence."),
  callback: z.object({ quote, npc: index.optional() }).optional(),
  puzzle: z.object({
    index, quote, kind: z.enum(["clue", "test", "progress", "solved", "bypassed"]),
    steps: z.array(index).min(1).max(4).optional().describe("Newly completed mechanics.steps indices in order."),
    moves: z.array(index).min(1).max(4).optional().describe("Indices of the prepared moves performed, in order."),
    alternative: quote.optional().describe("Quote how a different approach satisfied the rule."),
    cost: quote.optional().describe("Quote the accepted cost of a bypass."),
    hint: z.enum(hints).optional(),
  }).optional(),
  outcomes: outcomesSchema.optional(),
}).describe("Private memory for this beat. Use exact quotes from the prose; null clears a goal or danger. Indices are zero-based.");
export type StoryUpdate = z.infer<typeof storyUpdateSchema> & { puzzle?: { reset?: boolean } };

// The wire format can point into the current draft. Only resolved, verbatim evidence is persisted.
export const decisionStorySchema = storyUpdateSchema.extend({
  outcomes: z.array(outcomesSchema.element.extend({
    quote: z.union([quote, index]).describe("Zero-based spoken paragraph number, or exact shorter excerpt for a shared or long paragraph."),
  })).max(32).optional(),
});

export function expandEvidence(note: z.infer<typeof decisionStorySchema>, draft: string,
  actors: { name: string; text: string }[] = []): StoryUpdate | undefined {
  const { outcomes: references, ...rest } = note;
  if (!references) return rest;
  const paragraphs = storyNarration(draft);
  const outcomes: StoryUpdate["outcomes"] = [];
  for (const entry of references) {
    const reference = typeof entry.quote === "number" || /^\d{1,2}$/.test(entry.quote) ? Number(entry.quote) : undefined;
    let quote = reference === undefined ? String(entry.quote) : paragraphs[reference];
    const actor = actors[entry.action];
    if (reference !== undefined && actor && !entry.together) {
      const supports = (line: string) => actorMention(line, actor.name) && subjectMatch(actor.text, line);
      if (!quote || !supports(quote)) {
        const candidates = paragraphs.filter(supports);
        if (candidates.length === 1) quote = candidates[0];
        else return;
      }
    }
    if (!quote || quote.length > 400) return;
    outcomes.push({ ...entry, quote });
  }
  return { ...rest, outcomes };
}

export function viewpoint(plan: CampaignPlan | null, areaId: string | null, party: Character[], scene?: PartyScenes[number]) {
  return {
    areaId: scene ? plan?.areas.find((area) => keyOf(area.name) === keyOf(scene.location))?.id ?? null : areaId,
    location: (scene?.location ?? plan?.areas.find(({ id }) => id === areaId)?.name ?? "Current scene").slice(0, 400),
    witnesses: scene?.playerIds ?? party.flatMap(({ playerId }) => playerId ? [playerId] : []),
  };
}
type View = { location: string; witnesses: string[]; areaId?: string | null };
type Scene = NarrativeMemory["scenes"][number];
type Puzzle = NarrativeMemory["puzzles"][number];

const sameGroup = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
const samePlace = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const recent = (lines: string[], line: string | undefined, limit: number) =>
  line ? [...lines.filter((prior) => prior !== line), line].slice(-limit) : lines;

export function checkStoryUpdate(update: StoryUpdate, text: string, plan: CampaignPlan | null,
  memory: NarrativeMemory | undefined, view: View, resolved: number[], party: Character[] = [], intents: string[] = []) {
  const { callback, puzzle } = update;
  const spoken = storyNarration(text).join(" ");
  const quotes = [update.deduction, update.goal, update.danger, update.fact, callback?.quote, puzzle?.quote, puzzle?.alternative, puzzle?.cost,
    update.journal?.text, update.milestone?.quote, ...update.knowledge?.map(({ fact }) => fact) ?? [],
    ...[...update.world ?? [], ...update.npcs ?? [], ...update.developments ?? [], ...update.complete ?? []].map(({ quote }) => quote),
    ...(update.settled ?? []).map(({ quote }) => quote),
    ...(update.outcomes ?? []).map(({ quote }) => quote)];
  if (quotes.some((line) => line && !spoken.includes(line))) return "Use verbatim spoken excerpts from this turn for story notes.";
  if ([...update.outcomes ?? [], ...update.complete ?? [], ...update.settled ?? []].some(({ quote }) =>
    !meaningfulOutcome(quote, party.map(({ name }) => name)))) return "Quote the action's observable result, not an actor or fragment.";
  const heroIds = party.filter(({ playerId }) => playerId && view.witnesses.includes(playerId)).map(({ id }) => id);
  if (update.knowledge?.some(({ characterIds }) => characterIds.some((id) => !heroIds.includes(id)))) return "Use a character in the outgoing scene.";
  if (update.npcs?.some(({ npc, hero }) => !plan?.npcs[npc] || (hero && !heroIds.includes(hero)))) return "Use a prepared NPC and a present character ID.";
  if (update.pronunciations?.some(({ name }) => !spoken.includes(name) && !party.some((hero) => hero.name === name))) return "Use a spoken name or hero name.";
  if (update.developments?.some(({ index }) => {
    const event = plan?.preparation?.developments?.[index];
    return !event || event.areaId !== view.areaId || superseded(memory, event.change) ||
      !memory?.developments?.some((entry) => entry.index === index && !entry.shown);
  })) return "Choose a local, current, unseen development.";
  if (update.complete?.some(({ actionId, quote }) => !memory?.actions?.some((a) => {
    const hero = party.find(h => h.playerId === a.playerId);
    return a.actionId === actionId && openAction(a) && a.status !== "awaiting-roll" && view.witnesses.includes(a.playerId) &&
      (a.location === view.location || a.status === "interrupted") && !!hero &&
      actorMention(quote, characterNarrationName(hero, party)) && subjectMatch(a.intent, quote);
  }))) return "Choose an outstanding action in this group and quote its actor and result.";
  if (update.settled?.length) {
    const prior = memory && recallScene(memory, view).scene;
    if (update.settled.some(({ index }) => !prior?.deferred?.[index])) return "Choose an outstanding deferred action.";
  }
  if (update.outcomes && new Set(update.outcomes.map(({ action }) => action)).size !== update.outcomes.length) {
    return "Give each action only one outcome.";
  }
  for (const entry of update.outcomes ?? []) {
    const duplicates = update.outcomes!.filter(o => keyOf(o.quote) === keyOf(entry.quote));
    if ((duplicates.length > 1 || entry.together) && (!entry.together || entry.together.length !== duplicates.length ||
        duplicates.some(o => !entry.together!.includes(o.action) || o.status !== entry.status ||
          !intents[o.action] || !subjectMatch(intents[o.action], entry.quote))))
      return "Give separate results unless the named heroes worked together on the same task.";
  }
  if (callback?.npc !== undefined && !plan?.npcs[callback.npc]) return "Use an existing NPC index or omit npc.";
  if (!puzzle) return null;
  if (!plan?.preparation?.puzzles[puzzle.index]) return "Choose an existing puzzle index.";
  const records = memory?.puzzles.filter(({ index }) => index === puzzle.index) ?? [];
  const physical = memory?.mechanisms?.find(({ index }) => index === puzzle.index);
  if (physical?.outcome || resolved.includes(puzzle.index) || records.some(({ outcome }) => outcome)) return "That puzzle is already settled. Continue from its consequences.";
  const prepared = plan.preparation.puzzles[puzzle.index];
  if (view.areaId !== undefined && prepared.areaId !== view.areaId) return "This mechanism is not in the current scene.";
  const steps = prepared.mechanics?.steps;
  if (puzzle.alternative && (keyOf(puzzle.alternative) === keyOf(puzzle.quote) || !meaningfulOutcome(puzzle.alternative) ||
    !/\b(by|using|because|instead|so|with|through|holds?|matches?|prevents?)\b/i.test(puzzle.alternative)))
    return "Separately explain how the attempted method satisfies the rule.";
  if (prepared.mechanics?.moves && view.areaId !== undefined) {
    const error = puzzleTransition(prepared, physical?.completedSteps ?? 0, puzzle, intents);
    if (error) return error;
  }
  if (steps) {
    const done = physical?.completedSteps ?? 0;
    const count = done + (puzzle.steps?.length ?? 0);
    if (puzzle.steps && (!["progress", "solved"].includes(puzzle.kind) || count > steps.length ||
        puzzle.steps.some((step, i) => step !== done + i))) return `Use consecutive steps beginning at ${done}.`;
    if (puzzle.kind === "solved" && count !== steps.length && !puzzle.alternative) return "Finish the remaining steps or quote how another approach satisfies the rule.";
    if (puzzle.kind === "progress" && count === steps.length) return "All steps are complete. Record solved.";
    if (puzzle.kind === "bypassed" && !puzzle.cost) return "Quote the accepted bypass cost.";
  }
  const previous = memory && recallScene(memory, view).puzzles.find((entry) => entry.index === puzzle.index);
  if (puzzle.hint && previous?.hint && hints.indexOf(puzzle.hint) <= hints.indexOf(previous.hint)) {
    return "This group already received that hint. Omit the repeated hint field.";
  }
  return null;
}

/** Persist only the outgoing viewpoint, never a handoff, a proposed choice or secret input. */
export function rememberScene(memory: NarrativeMemory | undefined, view: View, text: string, update: StoryUpdate = {},
  interrupted: string[] = [], plan?: CampaignPlan | null): NarrativeMemory {
  const { scenes = [], callbacks = [], puzzles = [] } = memory ?? {};
  const prior = memory && recallScene(memory, view).scene;
  const passage = storyNarration(text);
  const completed = memory?.actions?.filter(({ actionId }) => update.complete?.some((item) => item.actionId === actionId)) ?? [];
  const deferred = prior?.deferred?.filter((line, i) => !update.settled?.some(({ index }) => i === index) &&
    !completed.some(({ evidence }) => evidence === line)) ?? [];
  for (const intent of interrupted) if (!deferred.includes(intent)) deferred.push(intent);
  for (const entry of update.outcomes ?? []) {
    if (entry.status === "deferred" && !deferred.includes(entry.quote)) deferred.push(entry.quote);
  }
  const scene: Scene = {
    ...view,
    goal: update.goal === undefined ? prior?.goal : update.goal ?? undefined,
    danger: update.danger === undefined ? prior?.danger : update.danger ?? undefined,
    facts: recent(prior?.facts ?? [], update.fact, 6),
    recent: recent(prior?.recent ?? [], passage.at(-1)?.slice(0, 400).trimEnd(), 3),
    deferred: deferred.length ? deferred.slice(-8) : undefined,
  };
  const next: NarrativeMemory = {
    ...memory,
    scenes: [scene, ...scenes.filter((item) => !samePlace(item.location, view.location) ||
      !sameGroup(item.witnesses, view.witnesses))],
    callbacks: update.callback ? [{ ...view, ...update.callback },
      ...callbacks.filter((item) => item.quote !== update.callback?.quote || !sameGroup(item.witnesses, view.witnesses))] : callbacks,
    puzzles,
  };
  for (const { subject, quote } of update.world ?? []) currentFact(next, subject, quote, view.witnesses);
  for (const entry of update.npcs ?? []) {
    next.relationships = [{ ...entry, witnesses: view.witnesses }, ...(next.relationships ?? []).filter((item) =>
      item.npc !== entry.npc || item.facet !== entry.facet || item.hero !== entry.hero ||
      (["knowledge", "favor", "grievance", "promise", "disclosed"].includes(item.facet) && entry.quote !== item.quote))];
  }
  for (const entry of update.pronunciations ?? []) {
    next.pronunciations = [entry, ...(next.pronunciations ?? []).filter((old) => keyOf(old.name) !== keyOf(entry.name))].slice(0, 48);
  }
  if (update.complete || update.settled) next.actions = next.actions?.map((action) => {
    const done = update.complete?.find((item) => item.actionId === action.actionId) ??
      (action.status === "deferred" && action.location === view.location && view.witnesses.includes(action.playerId)
        ? update.settled?.find(({ index }) => prior?.deferred?.[index] === action.evidence) : undefined);
    return done ? { ...action, status: "resolved", evidence: done.quote } : action;
  });
  // A verbatim occurrence is enough to retire a queued event even if the model
  // omitted its bookkeeping. Observing the result doesn't repeat the event.
  const spoken = passage.join(" ");
  next.developments = next.developments?.map((event) => {
    if (event.shown) return event;
    const prepared = plan?.preparation?.developments?.[event.index];
    const reported = update.developments?.some(({ index }) => index === event.index);
    if (!reported && !(prepared && prepared.areaId === view.areaId && spoken.includes(prepared.change))) return event;
    if (prepared && next.world?.some((fact) => keyOf(fact.subject) === keyOf(prepared.subject) && fact.quote === prepared.change)) {
      currentFact(next, prepared.subject, prepared.change, view.witnesses);
    }
    return { ...event, shown: true };
  });
  const event = update.puzzle;
  if (event) {
    const previous = memory && recallScene(memory, view).puzzles.find((item) => item.index === event.index);
    const record: Puzzle = {
      index: event.index, witnesses: view.witnesses,
      clues: recent(previous?.clues ?? [], event.kind === "clue" ? event.quote : undefined, 6),
      attempts: recent(previous?.attempts ?? [], event.kind === "test" ? event.quote : undefined, 6),
      testsSinceProgress: event.kind === "progress" || event.hint ? 0
        : Math.min(2, (previous?.testsSinceProgress ?? 0) + Number(event.kind === "test")),
      hint: event.hint ?? previous?.hint,
    };
    if (event.kind === "progress" || event.kind === "solved" || event.kind === "bypassed") {
      const done = memory?.mechanisms?.find(({ index }) => index === event.index)?.completedSteps ?? 0;
      next.mechanisms = [{ index: event.index, progress: event.quote, completedSteps: event.reset ? 0 : done + (event.steps?.length ?? 0),
        cost: event.cost, outcome: event.kind === "progress" ? undefined : event.kind },
        ...next.mechanisms?.filter(({ index }) => index !== event.index) ?? []];
      record.progress = event.quote;
    } else record.progress = previous?.progress;
    if (event.kind === "solved" || event.kind === "bypassed") record.outcome = event.kind;
    next.puzzles = [record, ...puzzles.filter((item) => item.index !== event.index || !sameGroup(item.witnesses, view.witnesses))]
      .sort((a, b) => Number(!!b.outcome) - Number(!!a.outcome)).slice(0, 32);
  }
  if (text.trim()) {
    direct(next, view, update, !prior);
    next.ledger = next.ledger?.map(item => {
      if (item.kind !== "branch" || item.areaId !== view.areaId || !spoken.includes(item.quote)) return item;
      const fact = next.world?.find(f => f.subject === item.subject);
      if (fact?.quote === item.quote) currentFact(next, item.subject, item.quote, view.witnesses);
      return { ...item, witnesses: [...new Set([...item.witnesses, ...view.witnesses])] };
    });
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
  const known = memory.puzzles.filter(shared);
  const puzzles = [...new Set(known.map(({ index }) => index))].map((index) => {
    const rows = known.filter((row) => row.index === index);
    const { witnesses, ...latest } = rows[0];
    if (latest.progress && superseded(memory, latest.progress)) delete latest.progress;
    const step = Math.max(...rows.map(({ hint }) => hint ? hints.indexOf(hint) : -1));
    const hint = hints[step];
    const outcome = rows.find((row) => row.outcome)?.outcome;
    const settled = outcome || memory.mechanisms?.some((item) => item.index === index && item.outcome);
    return { ...latest, outcome, hint, stalled: !settled && latest.testsSinceProgress === 2,
      clues: [...new Set(rows.flatMap((row) => row.clues))].filter((line) => !superseded(memory, line)).slice(0, 6),
      attempts: [...new Set(rows.flatMap((row) => row.attempts))].slice(0, 6),
      nextHintIfStalled: settled ? undefined : hints[step + 1] };
  });
  return { scene, callbacks, puzzles };
}

export function uncoveredActions(actions: SkillCheckRound["actions"], party: Character[], text: string, update?: StoryUpdate, memory?: NarrativeMemory) {
  const spoken = storyNarration(text).join(" ");
  return actions.flatMap(({ playerId, actionId, text: intent }, index) => {
    if (actionId && memory?.actions?.some((a) => a.actionId === actionId && !openAction(a))) return [];
    const hero = party.find((item) => item.playerId === playerId);
    const name = hero ? characterNarrationName(hero, party) : playerId;
    return update?.outcomes?.some((entry) => entry.action === index && spoken.includes(entry.quote) &&
      (actions.length === 1 && !party.some(h => h !== hero && actorMention(entry.quote, characterNarrationName(h, party))) ||
        (actorMention(entry.quote, name) && (entry.status === "deferred" || subjectMatch(intent, entry.quote)))) &&
      !update.outcomes?.some(other => other !== entry && keyOf(other.quote) === keyOf(entry.quote) &&
        (!entry.together?.includes(other.action) || other.status !== entry.status)) &&
      meaningfulOutcome(entry.quote, party.map(({ name }) => name))) ? [] : [name];
  });
}
