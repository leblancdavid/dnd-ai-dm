import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, RequestDecisionInput, SkillCheckRound, StoryStage } from "@dnd/shared";
import { currentOption, passageOption, selectedMove } from "./story-options";
import {siteKnowledge} from "./site-graph";
import {localActions} from "./story-graph";
export { selectedTerms } from "./story-options";
import { benefitError, challengeId, heroStatus, stabilizationTarget } from "./story-benefits";
import { accessAppeal, inspectionAppeal, passageCheckId, passageId } from "./story-passage";
import { checkStoryUpdate, puzzlePromptError, uncoveredActions, type StoryUpdate, type viewpoint } from "./story-memory";
import { characterNarrationName, storyNarration } from "./story-narration";
import { aidRequest, command, inspectionKey } from "./story-intent";
import { preparedMove, resumeOperation } from "./story-puzzles";
import { inspectionOffer, inspectionProof } from "./story-round";
import { unavailableCover } from "./story-roster";
import { passageReceipt, preparedPassageGrant, travelObstacle, unavailableStations } from "./story-route";
import { checkDisposition, decisionKey, journeyOptions, objectiveError, openAction, recoveryDecision, resumeInvitation, settledPuzzles, trackActions } from "./story-state";
import { obstacleDecision, recentInvestigations, stalledDecision } from "./turn-brief";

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
  preparedInspection?: ReturnType<typeof inspectionProof>;
};

export function actionCheckId(plan: CampaignPlan, area: string, action: SkillCheckRound["actions"][number],
  check: Parameters<typeof challengeId>[3]) {
  if (action.operation?.kind==="passage") {
    const {operation,plannedCheck,actionId}=action;
    const id=actionId && passageId(operation.encounter,actionId);
    return id && id.length<=80 && operation.from===area && action.suggestionIndex!==undefined &&
      plannedCheck?.skill==="persuasion" && check.skill===plannedCheck.skill && check.dc===plannedCheck.dc &&
      check.reason===plannedCheck.reason ? id : null;
  }
  return challengeId(plan,area,action.text,check) ??
    (check.skill === "persuasion" ? passageCheckId(plan,area,action,check.reason,check.dc) : undefined) ?? null;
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
  const room=plan?.nearby?.find(r=>r.areaId===view.areaId);
  const here=plan?.areas.find(a=>a.id===view.areaId);
  const graph=plan?.prepared && here && localActions(plan,here,memory,view.witnesses);
  const hidden=room && siteKnowledge(room,progress.nearby?.find(s=>s.areaId===room.areaId)).hidden.map(command);
  function siteError(text:string) {
    if(!hidden?.length) return;
    const line=` ${command(text)} `;
    if(hidden.some(f=>f && line.includes(` ${f} `)))
      return "That exploration result has not been revealed. Leave the discovery to the nearby action.";
  }
  const actions = round?.actions ?? [];
  const actors = actingNamesFor(round, party);
  const intents = actions.map(a => a.text);
  const seats = actions.map(a => a.playerId);
  const settled = settledPuzzles(memory, progress);
  const stale=actions.some(a=>a.operation && (!plan || !view.areaId ||
    !currentOption({plan,here:view.areaId,memory,party,settled},a)));
  const resolved = [...settled];
  const proof = turn.preparedInspection ?? (turn.allowInspection ? inspectionProof(plan, view, memory, round, party) : undefined);
  const alreadyDone = (action: SkillCheckRound["actions"][number]) =>
    !!action.actionId && !!memory?.actions?.some(a => a.actionId === action.actionId && !openAction(a));

  function prepare() {
    const [action] = actions;
    if (stale || actions.length !== 1 || action.plannedCheck || alreadyDone(action) ||
        !view.witnesses.includes(action.playerId) || !actors[0]) return;
    if (action.operation) return plan && view.areaId ? selectedMove({plan,here:view.areaId,memory,party,settled},action) : undefined;
    return preparedMove(plan, view.areaId, action.text, unavailableStations(plan, memory, settled), memory?.mechanisms,undefined,settled);
  }

  function disposition(update: StoryUpdate) {
    if (stale && (update.outcomes?.some(o=>o.status!=="blocked" && o.status!=="deferred") ||
        Object.entries(update).some(([key,value])=>key!=="outcomes" && value!==undefined)))
      return "The offered operation has changed. Explain the obstacle and ask again without applying the old effect.";
    if (update.outcomes?.length && !round) return "There are no submitted actions.";
    if (!round) return null;
    if (plan && view.areaId) {
      for (const o of update.outcomes ?? []) {
        const a=actions[o.action];
        if (!a || o.status!=="success" || a.operation?.kind!=="passage" &&
            !((inspectionAppeal(a.text) || accessAppeal(a.text)) && round.results.some(r=>r.playerId===a.playerId && r.challengeId?.startsWith("passage:")))) continue;
        const expected=passageReceipt(plan,view.areaId,memory,settled,round,o.action,actors[o.action],view.witnesses);
        if (!expected) return "No matching passage check for this speaker and exit.";
        if (expected!==o.quote) {
          const batch=preparedPassageGrant(plan,view.areaId,memory,settled,round,actors,view.witnesses);
          const grant=batch?.outcomes.find(row=>row.status==="success");
          if(!grant || batch?.outcomes[o.action]?.quote!==o.quote ||
              !update.outcomes?.some(row=>row.action===grant.action && row.status==="success" && row.quote===grant.quote))
            return `Cite the earned permission exactly: ${expected}`;
        }
      }
    }
    if (update.outcomes && new Set(update.outcomes.map(o => o.action)).size !== update.outcomes.length)
      return "Give each submitted action exactly one outcome.";
    if (update.outcomes?.some(o => actions[o.action] && alreadyDone(actions[o.action])))
      return "Omit already resolved actions.";
    return checkDisposition(round, update.outcomes, actors) ??
      benefitError(plan, view.areaId, round, update.outcomes) ??
      objectiveError({plan, progress, narrative:memory}, view.areaId, stages, victory, round, update.outcomes, actors,view.witnesses);
  }

  // Keep validation independent of preparation. In particular, a replay
  // must expose missing physical receipts rather than silently adding them.
  function assess(text: string, update: StoryUpdate) {
    if(/\b(?:you|the party|the heroes) (?:have |just |already )?(?:missed|unlocked|triggered|earned|skipped) (?:\d+|one|two|three|four|five|an?|the) (?:(?:possible|alternate|alternative|secret|hidden|good|bad|true) )?endings?\b/i.test(text))
      return {mismatch:null,error:"Keep alternate outcomes private. Describe only the consequences the heroes experience."};
    const mismatch = disposition(update);
    const error = mismatch ?? siteError(text) ?? permissionError(text) ?? medicalError(text) ?? checkStoryUpdate(update, text, plan, memory, view, resolved, party, intents, seats, proof) ?? repeatedDescription(text,update);
    return {mismatch, error};
  }
  // A familiar object is fine; copying the previous descriptive clause
  // into another search is not. Exempt required quotes and deliberate recaps.
  function repeatedDescription(text:string,update:StoryUpdate) {
    if(!here || !memory || actions.length!==1 || actions[0].operation || update.puzzle || update.world?.length ||
        round?.results.some(r=>r.challengeId) || !["success","resolved"].includes(update.outcomes?.[0]?.status??"") ||
        !/^(?:look|inspect|examine|investigate|search|study|trace|follow|check)\b/i.test(intents[0]) ||
        /\b(?:again|repeat|remember|recall|recheck|confirm)\b/i.test(intents[0]) ||
        here.observations?.some(o=>text.includes(o.finding) || o.closeStudy && text.includes(o.closeStudy.finding))) return null;
    const lastClause=(line:string)=>command(line.trim().replace(/[.!?]+$/,"").split(/[.!?;,]/).at(-1)??"");
    const ending=lastClause(text);
    if(ending.split(" ").length<4) return null;
    if(recentInvestigations(memory,here.name).some(line=>lastClause(line)===ending))
      return "This ending repeats an earlier search. Rewrite the passage around the current approach. Preserve the roll and give its distinct grounded result. If nothing more is visible, explain the limit briefly and offer a different lead.";
    return null;
  }
  function permissionError(text:string) {
    if (!plan || !view.areaId || !round?.results.some(r=>r.skill==="persuasion" && r.success) ||
        !/[“"](?:All right(?:, [\p{L}’-]+)?[.!] )?You (?:may|can) (?:all )?(?:pass|go through|go into|enter|come through|take the (?:path|road|exit) to)\b/iu.test(text)) return;
    const option=passageOption({plan,here:view.areaId,memory,settled});
    if (!option?.prepared || !actions.some(a=>` ${command(a.text)} `.includes(` ${option.terms.defenders} `) &&
        /\b(?:pass|passage|through|enter|entry|access|exit)\b/i.test(a.text))) return;
    if (!actions.some(({actionId,playerId})=>actionId && round.results.some(r=>r.playerId===playerId && r.success &&
        r.skill==="persuasion" && r.challengeId===passageId(option.terms.encounter,actionId))))
      return `This roll did not grant passage. Describe what the conversation earned without allowing entry. Offer “${option.text}” as a separate choice.`;
  }
  // A diagnosis or an attempted rescue cannot change anyone's vital signs.
  // Both adapters pass the actual party after applying the recorded roll.
  function medicalError(text:string) {
    if(plan?.length!=="one-off" || !victory) return;
    const report=` ${command(text.replace(/“[^”]*”|"[^"]*"/g,""))} `;
    for(const h of party) {
      if(!h.playerId || !view.witnesses.includes(h.playerId) || h.hp!==0) continue;
      const name=command(characterNarrationName(h,party));
      const status=heroStatus(h);
      const claims=(phrases:string[])=>phrases.some(s=>report.includes(` ${name} ${s} `));
      if(status==="dying" && (claims(["is stable","is now stable","is no longer dying","is breathing steadily","has been stabilized"]) ||
          report.includes(` stabilizes ${name} `)))
        return `${h.name} is still dying. Describe the attempt only. A standing hero can request “Stabilize ${h.name}” for a DC 10 Medicine check.`;
      if(status==="stable" && claims(["is dying","is still dying","remains dying","is no longer stable"]))
        return `${h.name} is stable at zero hit points. Keep the hero unconscious and do not repeat the stabilization check.`;
    }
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
    const contradiction=medicalError(input.question) ?? siteError(input.question) ?? input.suggestions.map(siteError).find(Boolean);
    if(contradiction) return {ok:false as const,error:contradiction};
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
    const area=plan?.areas.find(a=>a.id===view.areaId);
    if (plan && area && draft.guide && input.playerId===null && !input.suggestionAudiences &&
        !input.responders && !input.timed && !story?.puzzle && !redirect) {
      // A just-answered inspection need not be the very next choice.
      // Keep deliberate reinspection, checks, private menus and sole leads.
      const checks=input.suggestionChecks;
      if (plan.length==="one-off" && !input.scene && !story?.danger && !story?.world?.length &&
          checks?.length===input.suggestions.length && checks.every(c=>c===null) &&
          !/\b(?:again|repeat|revisit|another|closer)\b/i.test(input.question)) {
        const done=story?.outcomes?.flatMap(o=>{
          const a=actions[o.action];
          const key=a && !a.plannedCheck && o.status==="resolved" && inspectionKey(a.text);
          return key ? [key] : [];
        }) ?? [];
        const fresh=input.suggestions.filter(label=>{
          const key=inspectionKey(label);
          return !key || !done.some(d=>d.kind===key.kind && d.subject===key.subject);
        });
        if (fresh.length && fresh.length<input.suggestions.length)
          input={...input,suggestions:fresh,suggestionChecks:fresh.map(()=>null)};
      }
      const suggestions=input.suggestions.map((label,i)=>input.suggestionChecks?.[i]===null
        ? inspectionOffer(plan,area,label) : label);
      if (new Set(suggestions.map(s=>s.toLowerCase().replace(/[.!]$/,""))).size===suggestions.length)
        input={...input,suggestions};
    }
    const addressed=new Map<string,string>();
    for (const id of view.witnesses) {
      if (input.playerId && input.playerId!==id || input.responders && !input.responders.includes(id)) continue;
      const options=input.suggestions.filter((_,i)=>!input.suggestionAudiences?.[i] || input.suggestionAudiences[i]!.includes(id));
      // A recipient can yield a contested item, but cannot submit
      // another hero's acceptance. Check only options this seat sees.
      if (party.some(hero=>{
        if(!hero.playerId || hero.playerId===id) return false;
        const prefix=command(characterNarrationName(hero,party))+" ";
        return options.some(option=>{
          const label=command(option);
          return label.startsWith(prefix) && /^(?:takes|accepts|collects|receives|picks up) /.test(label.slice(prefix.length));
        });
      })) return {ok:false as const,error:"Offer each hero their own choice to accept or decline. Use suggestionAudiences for a named recipient. Do not decide another hero's action."};
      if (plan && [input.question,...options].some(s=>unavailableCover(plan,view.areaId,memory,view.witnesses,s)))
        return {ok:false as const,error:"Do not offer cover from an unsolved mechanism. Offer a different approach."};
      const error=puzzlePromptError(plan,view.areaId,memory,resolved,input.question,options,story);
      if (error) return {ok:false as const,error};
      addressed.set(id,[input.question,...options].join(" "));
    }
    return {ok:true as const,input,story,addressed,redirect};
  }
  function operationCheck(action:SkillCheckRound["actions"][number] & {characterId?:string},check:{skill?:string;dc:number;reason:string}) {
    if(graph?.state(action.text)==="blocked") return "The required local evidence is missing. Ask for another approach before rolling.";
    if (stale) return "The scene changed. Ask for a fresh choice before rolling.";
    if(plan?.length==="one-off") {
      const medic=party.find(h=>h.id===action.characterId && h.playerId===action.playerId);
      if(medic && stabilizationTarget(party,{...action,characterId:medic.id},view.witnesses)) {
        if(check.skill!=="medicine" || check.dc!==10) return "Stabilization requires DC 10 Medicine.";
      } else if(check.skill==="medicine" && (aidRequest(action.text,medic?.name) ||
          /\b(?:stabili[sz]\w*|first[ -]aid|apply pressure)\b/i.test(check.reason))) {
        return "No unique dying patient for direct first aid. Check the party's condition and ask for “Stabilize <name>” before rolling. Keep other requests pending.";
      }
    }
    if (action.operation?.kind==="passage") {
      const terms=action.plannedCheck;
      if (!terms || check.skill!==terms.skill || check.dc!==terms.dc || check.reason!==terms.reason)
        return "Use the offered passage check, including its exact reason.";
    }
    return null;
  }
  return {actors, resolved, proof, alreadyDone, prepare, assess, missing, decision, operationCheck};
}

// Once the receipts have been committed to the working copy, give the
// original owner a chance to retire a stalled request. Never displace a
// targeted decision, urgent response, or an offered roll.
export function recoverAfterRound(plan:CampaignPlan,memory:NarrativeMemory,party:Character[],
  witnesses:string[],round:SkillCheckRound,story:StoryUpdate|undefined,prompt:RequestDecisionInput,
  progress?:Pick<CampaignProgress,"exploration"|"currentAreaId">) {
  if (plan.length!=="one-off" || story?.danger || prompt.playerId || prompt.responders || prompt.timed ||
      prompt.suggestionAudiences || prompt.suggestionChecks?.some(Boolean)) return;
  const standing=party.flatMap(h=>h.playerId && heroStatus(h)==="standing" ? [h.playerId] : []);
  const action=round.actions.length===1 && round.actions[0];
  if (action && action.actionId && progress?.currentAreaId && standing.includes(action.playerId) && !story?.puzzle &&
      witnesses.length===party.filter(h=>h.playerId).length && witnesses.every(id=>standing.includes(id))) {
    const settled=settledPuzzles(memory,progress);
    const here=progress.currentAreaId;
    const escorted=memory.actions?.find(a=>a.actionId===action.actionId && a.playerId===action.playerId &&
      a.witnesses?.length===witnesses.length && witnesses.every(id=>a.witnesses!.includes(id)))?.nextEscort;
    const destination=escorted && plan.areas.find(a=>a.id===escorted.to);
    if (escorted && destination && escorted.from===here && destination.name.length<=140 &&
        !travelObstacle(plan,here,escorted.to,memory,settled))
      return {playerId:action.playerId,question:`The ${escorted.target} is ready to follow. Travel to ${destination.name} now, or stay here?`,
        suggestions:[`Travel to ${destination.name}`,"Stay here"],suggestionChecks:[null,null]};
    const group=memory.transports?.find(t=>t.preparationId===action.actionId && t.areaId===here && t.status==="ready");
    const option=group && journeyOptions(plan,memory,here,party,settled)
      .find(o=>o.preparationId===group.preparationId);
    if (group && option) return {playerId:action.playerId,
      question:`The ${group.group} are ready. Do you ask ${option.person} to guide everyone to ${option.destination}, or make other plans?`,
      suggestions:[option.request,"Discuss the next step"],suggestionChecks:[null,null]};
  }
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
