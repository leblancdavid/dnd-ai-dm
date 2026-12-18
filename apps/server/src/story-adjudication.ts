import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, RequestDecisionInput, SkillCheckRound, StoryStage } from "@dnd/shared";
import { canChooseSuggestion } from "@dnd/shared";
import { benefitError, challengeId, heroStatus } from "./story-benefits";
import { passageCheckId } from "./story-passage";
import { checkStoryUpdate, puzzlePromptError, uncoveredActions, type StoryUpdate, type viewpoint } from "./story-memory";
import { characterNarrationName, storyNarration } from "./story-narration";
import { preparedMove, resumeOperation } from "./story-puzzles";
import { inspectionProof } from "./story-round";
import { unavailableStations } from "./story-route";
import { checkDisposition, decisionKey, objectiveError, openAction, recoveryDecision, resumeInvitation, settledPuzzles, trackActions } from "./story-state";
import { obstacleDecision, stalledDecision } from "./turn-brief";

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

// Live clients select an index. Simulated players submit text, so only a
// unique, visible exact match can stand in for selecting an option.
export function selectedTerms(decision:Pick<RequestDecisionInput,"suggestions"|"suggestionAudiences"|"suggestionChecks">|undefined,
  seat:string,text:string,index?:number) {
  const visible=decision?.suggestions.flatMap((label,i)=>{
    return label===text && (index===undefined || index===i) && canChooseSuggestion(decision,i,seat) ? [i] : [];
  });
  if (visible?.length!==1) return;
  const suggestionIndex=visible[0];
  return {suggestionIndex,plannedCheck:decision?.suggestionChecks?.[suggestionIndex]};
}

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
  if (plan && view.areaId && round.actions.length===1 && !round.followers?.length)
    resumeInvitation(plan,memory,view.areaId,party,view.witnesses,round.actions[0]);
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
  // Both adapters bind the same receipts before choosing the next question.
  // A decision is a proposal only. Publishing it and committing effects belong
  // to the adapter. Offline replay continues to assess the original proposal.
  function decision(input:RequestDecisionInput, draft:{
    text:string; move?:ReturnType<typeof preparedMove>; prior?:StoryUpdate; story?:StoryUpdate;
    clarify:boolean; guide:boolean; previous:string;
  }) {
    const bound=bindDecision(draft.text,draft.move,draft.prior,draft.story);
    if (!bound.ok) return bound;
    const {story}=bound;
    const {error}=assess(draft.text,story ?? {});
    if (error) return {ok:false as const,error};
    const outcomes=story?.outcomes ?? draft.prior?.outcomes;
    const pending=actions.some((action,index)=>!alreadyDone(action) && action.plannedCheck &&
      !round?.results.some(r=>r.playerId===action.playerId) &&
      !outcomes?.some(o=>o.action===index && o.status==="blocked"));
    if (pending) return {ok:false as const,error:"Request the outstanding planned skill check before asking a new question, or quote what blocked that action."};

    if (draft.clarify && actions.length===1 && input.playerId===null && !input.responders &&
        !input.suggestionAudiences && /\b(?:confirm|did you mean|do you mean|clarify)\b/i.test(input.question))
      input={...input,playerId:actions[0].playerId,responders:undefined};
    let redirect:"obstacle"|"stalled"|undefined;
    if (draft.guide && plan && actions.length===1 && story?.outcomes?.length===1 && !story.puzzle && !story.purpose &&
        input.playerId===null && !input.responders && !input.timed && !input.suggestionAudiences &&
        !input.suggestionChecks?.some(Boolean)) {
      const obstacle=obstacleDecision(plan,memory,view,settled,actions[0].text,story.outcomes[0]);
      const guide=obstacle ?? stalledDecision(plan,memory,view,settled,{...draft.prior,...story},input);
      if (guide && decisionKey(guide.question)!==draft.previous) {
        input={...input,...guide};
        redirect=obstacle ? "obstacle" : "stalled";
      }
    }
    const addressed=new Map<string,string>();
    for (const id of view.witnesses) {
      if (input.playerId && input.playerId!==id || input.responders && !input.responders.includes(id)) continue;
      const options=input.suggestions.filter((_,i)=>!input.suggestionAudiences?.[i] || input.suggestionAudiences[i]!.includes(id));
      const error=puzzlePromptError(plan,view.areaId,memory,resolved,input.question,options,story);
      if (error) return {ok:false as const,error};
      addressed.set(id,[input.question,...options].join(" "));
    }
    return {ok:true as const,input,story,addressed,redirect};
  }
  return {actors, resolved, proof, alreadyDone, prepare, assess, missing, decision};
}

// Once the receipts have been committed to the working copy, give the
// original owner a chance to retire a stalled request. Never displace a
// targeted decision, urgent response, or an offered roll.
export function recoverAfterRound(plan:CampaignPlan,memory:NarrativeMemory,party:Character[],
  witnesses:string[],round:SkillCheckRound,story:StoryUpdate|undefined,prompt:RequestDecisionInput) {
  if (plan.length!=="one-off" || story?.danger || prompt.playerId || prompt.responders || prompt.timed ||
      prompt.suggestionAudiences || prompt.suggestionChecks?.some(Boolean)) return;
  const standing=party.flatMap(h=>h.playerId && heroStatus(h)==="standing" ? [h.playerId] : []);
  return recoveryDecision(memory,witnesses,standing,!!memory.finale,
    round.actions.flatMap(a=>a.actionId ? [a.actionId] : []),plan,story?.puzzle?.index);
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
