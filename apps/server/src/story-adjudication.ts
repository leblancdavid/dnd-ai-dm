import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, SkillCheckRound, StoryStage } from "@dnd/shared";
import { benefitError, challengeId } from "./story-benefits";
import { passageCheckId } from "./story-passage";
import { checkStoryUpdate, uncoveredActions, type StoryUpdate, type viewpoint } from "./story-memory";
import { characterNarrationName, storyNarration } from "./story-narration";
import { preparedMove, resumeOperation } from "./story-puzzles";
import { inspectionProof } from "./story-round";
import { unavailableStations } from "./story-route";
import { checkDisposition, objectiveError, openAction, settledPuzzles, trackActions } from "./story-state";

type Turn = {
  plan: CampaignPlan | null;
  progress: CampaignProgress;
  memory?: NarrativeMemory;
  view: ReturnType<typeof viewpoint>;
  party: Character[];
  round?: SkillCheckRound;
  stages: (StoryStage | null)[];
  victory: boolean;
  allowInspection: boolean;
};

export function actionCheckId(plan: CampaignPlan, area: string, action: SkillCheckRound["actions"][number],
  check: Parameters<typeof challengeId>[3]) {
  return challengeId(plan,area,action.text,check) ??
    (check.skill === "persuasion" ? passageCheckId(plan,area,action,check.reason) : undefined) ?? null;
}

export function actingNamesFor(round: SkillCheckRound | undefined, party: Character[]) {
  return (round?.actions ?? []).map(action => {
    const hero = party.find(h => h.playerId === action.playerId);
    return hero ? characterNarrationName(hero, party) : "";
  });
}

// Match every retry against the same ledger before registering any new
// submissions. Replay and check continuations already have their action IDs.
export function submitStoryRound(plan: Turn["plan"], memory: NarrativeMemory, view: Turn["view"],
  party: Character[], round: SkillCheckRound) {
  if (round.results.length) throw new Error("Cannot resubmit a recorded roll.");
  for (const action of round.actions) resumeOperation(plan,memory,view,action);
  trackActions(memory,view.location,round,undefined,undefined,false,false,view.witnesses,actingNamesFor(round,party));
}

// One pass over the pre-turn state. Rebuild after a roll, never from the
// narrator's proposed changes. None of these operations commit to the save.
export function storyAdjudication(turn: Turn) {
  const {plan, progress, memory, view, party, round, stages, victory} = turn;
  const actions = round?.actions ?? [];
  const actors = actingNamesFor(round, party);
  const intents = actions.map(a => a.text);
  const seats = actions.map(a => a.playerId);
  const settled = settledPuzzles(memory, progress);
  const resolved = [...settled];
  const proof = turn.allowInspection ? inspectionProof(plan, view, memory, round, party) : undefined;
  const alreadyDone = (action: SkillCheckRound["actions"][number]) =>
    !!action.actionId && !!memory?.actions?.some(a => a.actionId === action.actionId && !openAction(a));

  function prepare() {
    const [action] = actions;
    if (actions.length !== 1 || action.plannedCheck || alreadyDone(action) ||
        !view.witnesses.includes(action.playerId) || !actors[0]) return;
    return preparedMove(plan, view.areaId, action.text, unavailableStations(plan, memory, settled), memory?.mechanisms);
  }

  function disposition(update: StoryUpdate) {
    if (update.outcomes?.length && !round) return "There are no submitted actions.";
    if (!round) return null;
    if (update.outcomes && new Set(update.outcomes.map(o => o.action)).size !== update.outcomes.length)
      return "Give each submitted action exactly one outcome.";
    if (update.outcomes?.some(o => actions[o.action] && alreadyDone(actions[o.action])))
      return "Omit already resolved actions.";
    return checkDisposition(round, update.outcomes, actors) ??
      benefitError(plan, view.areaId, round, update.outcomes) ??
      objectiveError({plan, progress, narrative:memory}, view.areaId, stages, victory, round, update.outcomes, actors);
  }

  // Keep validation independent of preparation. In particular, a replay
  // must expose missing physical receipts rather than silently adding them.
  function assess(text: string, update: StoryUpdate) {
    const mismatch = disposition(update);
    const error = mismatch ?? checkStoryUpdate(update, text, plan, memory, view, resolved, party, intents, seats, proof);
    return {mismatch, error};
  }
  function missing(text: string, update?: StoryUpdate) {
    return uncoveredActions(actions, party, text, update, memory, proof);
  }
  return {actors, resolved, proof, alreadyDone, prepare, assess, missing};
}

// Corrections replace only the corresponding seat's provisional receipt.
// Preserve duplicates in the incoming batch so validation can reject them.
export function mergeOutcomes(prior: StoryUpdate["outcomes"], incoming: NonNullable<StoryUpdate["outcomes"]>) {
  return [...prior?.filter(p => !incoming.some(o => o.action === p.action)) ?? [], ...incoming];
}

export function bindDecision(text: string, move: ReturnType<typeof preparedMove>, prior: StoryUpdate | undefined,
  proposed: StoryUpdate | undefined): {ok:true; story:StoryUpdate | undefined} | {ok:false; error:string} {
  if (!move && !proposed) return {ok:true, story:undefined};
  const story = {...proposed};
  if (story.outcomes) story.outcomes = mergeOutcomes(prior?.outcomes, story.outcomes);
  if (move) {
    if (!storyNarration(text).join(" ").includes(move.quote))
      return {ok:false, error:`First narrate the recorded response: ${move.quote}`};
    if (story.puzzle && (story.puzzle.index !== move.index || story.puzzle.kind !== move.kind))
      return {ok:false, error:"Use the recorded local mechanism result."};
    story.outcomes ??= prior?.outcomes;
    story.puzzle = {...move, hint:story.puzzle?.hint};
  }
  return {ok:true, story};
}
