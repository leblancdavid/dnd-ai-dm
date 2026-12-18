import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { accessChallenge, authoredCheck, challengeId, heroStatus, investigationChallenge, recordedOutcomes } from "./story-benefits";
import { observationSubject, pairedObservations, preparedObservation } from "./story-director";
import { actorMention, command, inspectionKey, interpret, matchesAction, nonEvent, objectiveCommand, subjectMatch, surveyRequest } from "./story-intent";
import type { StoryUpdate } from "./story-memory";
import { checkDisposition, clarificationDecision, controlSnapshot, openAction, superseded } from "./story-state";
import { characterNarrationName } from "./story-narration";

type Outcome=NonNullable<StoryUpdate["outcomes"]>[number];
type Prompt={question:string;suggestions:string[]};
type Decision={outcome:Outcome;fact?:string;callback?:StoryUpdate["callback"];prompt?:Prompt};

export function deferredOutcomes(actions:SkillCheckRound["actions"],names:string[]) {
  return actions.map((a,action)=>({action,status:"deferred" as const,
    quote:`${names[action]} pauses. The request “${a.text.trim().replace(/[.!?]+$/,"")}” is still unresolved.`}));
}

// Reconstruct from the original public submissions only. No text or effects
// from the rejected proposal survive. The caller must still reset the draft
// and submit this through the normal decision validator.
export function unansweredRound(memory:NarrativeMemory|undefined, location:string, party:Character[],
  actions:(SkillCheckRound["actions"][number] & {characterId:string})[]) {
  if (!actions.length || actions.some(a=>a.text.length>240 || /[“”"\r\n]/.test(a.text))) return;
  const witnesses=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  const names=actions.map(a=>{
    const h=party.find(h=>h.id===a.characterId && h.playerId===a.playerId && heroStatus(h)==="standing");
    return h ? characterNarrationName(h,party) : "";
  });
  const owner=clarificationDecision(memory,location,witnesses,actions,names);
  if (!owner) return;
  const outcomes=deferredOutcomes(actions,names);
  return {text:outcomes.map(o=>o.quote).join("\n\n"),prompt:{...owner,story:{outcomes}}};
}

// A correction may end with a narrated setback and an explicitly unanswered
// question. Keep both paragraphs verbatim. Only the question can be retried.
export function interruptedExchange(memory:NarrativeMemory,location:string,party:Character[],
  actions:Parameters<typeof unansweredRound>[3],results:SkillCheckRound["results"],text:string) {
  const [roll]=results;
  const quotes=text.trim().split(/\n\s*\n/);
  if (actions.length!==2 || quotes.length!==2 || results.length!==1 || roll.success!==false ||
      roll.challengeId || nonEvent(text) || /[“”"]/.test(text)) return;
  const names=actions.map(a=>{
    const hero=party.find(h=>h.id===a.characterId && h.playerId===a.playerId && heroStatus(h)==="standing");
    return hero ? characterNarrationName(hero,party) : "";
  });
  const outcomes:Outcome[]=[];
  let decision;
  for (const [action,a] of actions.entries()) {
    const quote=quotes[action].trim();
    const record=memory.actions?.find(r=>r.actionId===a.actionId);
    if (!names[action] || !quote.startsWith(`${names[action]} `) || quote.length>400 ||
        actorMention(quote,names[1-action]) || !subjectMatch(a.text,quote) ||
        !record || record.playerId!==a.playerId || record.location!==location || record.intent!==a.text ||
        record.status!=="pending" || record.conflict || record.steps?.length || record.pendingCommand || record.evidence ||
        record.check && (a.playerId!==roll.playerId || record.check!==roll.summary.slice(0,400)) ||
        party.some(h=>h.playerId && !record.witnesses?.includes(h.playerId))) return;
    if (a.playerId===roll.playerId) {
      if (a.plannedCheck?.skill!==roll.skill || !/\b(?:fails?|cannot|blocked|refuses?|spots?|stops?|slips?)\b/i.test(quote)) return;
      outcomes.push({action,status:"failure",quote});
    } else {
      const [request,remaining,...extra]=quote.split(/(?<=[.!?])\s+/);
      if (a.plannedCheck!==null || !/^ask /i.test(a.text) || extra.length || !remaining ||
          command(request)!==`${command(names[action])} ${command(a.text).replace(/^ask /,"asks ")}` ||
          !/^(?:the (?:request|question) remains? (?:unanswered|unresolved)|whether [\p{L} ’',-]+ remains? uncertain)[.!]$/iu.test(remaining)) return;
      decision=clarificationDecision(memory,location,party.flatMap(h=>h.playerId?[h.playerId]:[]),[a],[names[action]]);
      outcomes.push({action,status:"deferred",quote});
    }
  }
  if (!decision || checkDisposition({party:true,actions,results},outcomes,names)) return;
  return {...decision,story:{outcomes}};
}

// Only the engine can supply this proof. A narrator's status, action number
// or copy of a prepared fact alone is insufficient. Match the complete
// rendered receipt, including actor, attempt and outcome, on each use.
export type InspectionProof=(entry:Outcome,text:string,playerId?:string)=>boolean;

export function inspectionProof(plan:CampaignPlan|null,view:{areaId?:string|null;witnesses:string[]},
  memory:NarrativeMemory|undefined,round:SkillCheckRound|undefined,party:Character[]):InspectionProof|undefined {
  if (!plan || !view.areaId || !memory || !round || round.actions.length<2) return;
  const names=round.actions.map(a=>{
    const hero=party.find(h=>h.playerId===a.playerId && heroStatus(h)==="standing");
    return hero ? characterNarrationName(hero,party) : "";
  });
  return proofFor(informationRound(plan,view.areaId,memory,round,names,view.witnesses),round);
}

export function proofFor(batch:ReturnType<typeof informationRound>,round:SkillCheckRound):InspectionProof|undefined {
  if (!batch) return;
  const receipts=round.actions.map(({playerId,text},index)=>{
    const expected=batch.prompt.story.outcomes?.find(o=>o.action===index);
    return {playerId,text,status:expected?.status,quote:expected?.quote};
  });
  return (entry,text,playerId)=>{
    const r=receipts[entry.action];
    return !!r && r.playerId===playerId && r.text===text && r.status===entry.status && r.quote===entry.quote;
  };
}

/** Compile independent information requests from one pre-turn snapshot.
 * A prepared reply cannot consume a discovery made by another seat this turn.
 * If any action still needs adjudication, return no draft or state changes. */
export function informationRound(plan:CampaignPlan,areaId:string,memory:NarrativeMemory,
  round:SkillCheckRound,names:string[],audience:string[]) {
  const {actions,results}=round;
  const area=plan.areas.find(a=>a.id===areaId);
  if (!area || actions.length<2 || plan.length!=="one-off" || memory.finale ||
      plan.preparation?.puzzles.some(p=>p.areaId===areaId) || checkDisposition(round,[],names) ||
      new Set(names.map(command)).size!==actions.length ||
      actions.some((a,i)=>!a.actionId || !names[i] || !audience.includes(a.playerId)) ||
      memory.actions?.some(r=>r.conflict && openAction(r))) return;

  const pending=new Set<string>();
  const controls=controlSnapshot(memory);
  for (const a of actions) {
    const prior=memory.actions?.find(r=>r.actionId===a.actionId);
    if (!prior) continue;
    const roll=results.find(r=>r.playerId===a.playerId);
    if (prior.status!=="pending" || prior.evidence || prior.intent!==a.text ||
        prior.check && prior.check!==roll?.summary.slice(0,400) ||
        prior.controlSnapshot && prior.controlSnapshot!==controls ||
        prior.playerId!==a.playerId || prior.location!==area.name ||
        prior.witnesses && (prior.witnesses.length!==audience.length || !audience.every(id=>prior.witnesses!.includes(id)))) return;
    pending.add(prior.actionId);
  }
  const snapshot={...memory,actions:memory.actions?.filter(r=>!pending.has(r.actionId))};
  if (snapshot.actions?.some(r=>r.location===area.name && openAction(r))) return;
  const decisions:Decision[]=[];
  for (const [action,a] of actions.entries()) {
    const roll=results.find(r=>r.playerId===a.playerId);
    const task=authoredCheck(plan,areaId,a.text);
    if (accessChallenge(plan,areaId,a.text) ||
        plan.preparation?.branches?.some(b=>matchesAction(a.text,b.commands) || matchesAction(a.text,b.dispatch?.commands ?? [])) ||
        plan.mainStory.climax?.routes?.some(r=>r.objective && objectiveCommand(a.text,r.objective))) return;
    if (roll) {
      // Do not split a shared task into independent successes. All-rolled
      // rounds use recordedOutcomes' compatibility and ordering checks.
      if (results.length!==1 || !task || task!==investigationChallenge(plan,areaId,a.text) ||
          !roll.challengeId || roll.challengeId!==challengeId(plan,areaId,a.text,task.check) ||
          a.plannedCheck && (a.plannedCheck.dc!==task.check.dc || a.plannedCheck.skill!==task.check.skill)) return;
      const compiled=recordedOutcomes(plan,areaId,{actions:[a],results:[roll]},[names[action]]);
      if (!compiled || superseded(memory,compiled.effects[0].consequence)) return;
      decisions.push({outcome:{...compiled.outcomes[0],action}});
      continue;
    }
    if (a.plannedCheck || task || investigationChallenge(plan,areaId,a.text) ||
        plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matchesAction(a.text,[c.trigger,...c.commands ?? []])))) return;
    const survey=surveyRequest(a.text);
    const key=inspectionKey(a.text);
    if (!key && !survey && interpret(a.text).verb!=="ask") return;
    const observation=preparedObservation(plan,areaId,snapshot,a.text,names[action],undefined,audience);
    if (!observation) return;
    const {prompt,text}=observation;
    const story:StoryUpdate=prompt.story;
    if (story.world || !story.fact && !survey || !key && !survey && !story.callback) return;
    decisions.push({outcome:{action,status:"resolved",quote:text},fact:story.fact,callback:story.callback,prompt});
  }

  // The story update can carry one callback. Secondary discoveries are
  // recovered from exact authored citations by rememberScene.
  const replies=decisions.filter(d=>d.callback);
  if (replies.length>1) return;
  const facts=decisions.flatMap(d=>d.fact ? [d.fact] : []);
  if (new Set(facts).size!==facts.length) {
    if (!results.length && !replies.length) return pairedObservations(plan,areaId,memory,actions,names,audience);
    return;
  }
  const primary=replies[0] ?? decisions.find(d=>d.fact) ?? decisions.find(d=>d.prompt);
  if (!primary?.prompt || decisions.filter(d=>!d.fact && d.prompt).length>1) return;
  for (const d of decisions) {
    if (!d.fact || d===primary) continue;
    const subject=observationSubject(plan,snapshot,{areaId,location:area.name,witnesses:audience},actions[d.outcome.action].text);
    if (!subject || !area.observations?.some(o=>!o.requires && o.finding===d.fact &&
        (o.kind==="read" || (o.kind ?? "inspect")==="inspect") && o.subjects.some(s=>command(s)===subject))) return;
  }
  const outcomes=decisions.map(d=>d.outcome);
  if (checkDisposition(round,outcomes,names)) return;
  const story:StoryUpdate={outcomes,...(primary.fact && {fact:primary.fact}),...(primary.callback && {callback:primary.callback})};
  const {question,suggestions}=primary.prompt;
  return {text:outcomes.map(o=>o.quote).join("\n\n"),
    prompt:{playerId:null,question,suggestions,suggestionChecks:suggestions.map(()=>null),story}};
}
