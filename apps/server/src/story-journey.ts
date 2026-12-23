import type { CampaignPlay, CampaignProgress, Character, RequestDecisionInput, SkillCheckRound } from "@dnd/shared";
import {MAX_DECISION_CHOICES} from "@dnd/shared";
import { applyProgressCommand } from "./campaign-progress";
import { authoredCheck, heroStatus, recordedOutcomes, recordedPassage } from "./story-benefits";
import { matchingObservations } from "./story-shared-actions";
import { isDeepStrictEqual } from "node:util";
import { pairedObservations, preparedObservation, record } from "./story-director";
import { arrivalDescription } from "./story-roster";
import { arrivalForDetail, characterNarrationName } from "./story-narration";
import { partyTravelCommand } from "./story-player-choice";
import { fallbackChoices, informationRound, inspectionProof, proofFor } from "./story-round";
import { blockedStations, moveCargo, travelObstacle } from "./story-route";
import { emptyMemory, guidedRecovery, openAction, publicReadingMemory, settledPuzzles, superseded, waitingRequest, witnessTravel } from "./story-state";
import { arrivalBrief } from "./turn-brief";
import { clueDecision, readingInspection, socketDecision, writtenClue } from "./story-puzzles";
import { compileOptions, guardedMenu } from "./story-options";
import {observationGraph} from "./story-graph";

type Intent={playerId:string;text:string;plannedCheck?:unknown;operation?:unknown};
type Follow={playerId:string;leaderId:string|null};

// One group examines a public landmark while another takes an open exit.
// Validate travel without advancing the whole party's position or clock.
export function inspectionSplit(play:CampaignPlay,party:Character[],seats:string[],round:SkillCheckRound) {
  const {plan,progress,narrative}=play;
  const {actions,followers=[],results}=round;
  const checks=actions.filter(a=>a.plannedCheck);
  if (!plan || !progress || !narrative || !round.party || results.length>checks.length || actions.length!==3 ||
      progress.currentAreaId!==plan.openingAreaId || progress.explorationSpells?.length ||
      actions.some(a=>a.operation || !a.actionId) ||
      new Set([...actions,...followers].map(a=>a.playerId)).size!==seats.length ||
      seats.length!==actions.length+followers.length ||
      seats.some(id=>![...actions,...followers].some(a=>a.playerId===id)) ||
      followers.some(f=>f.leaderId!==null && !actions.some(a=>a.playerId===f.leaderId)) ||
      narrative.actions?.some(r=>openAction(r) && (r.status!=="pending" || r.conflict ||
        r.check && !results.some(result=>result.playerId===r.playerId && r.check===result.summary.slice(0,400)) ||
        !actions.some(a=>a.actionId===r.actionId && a.playerId===r.playerId && a.text===r.intent)))) return;
  const from=plan.areas.find(a=>a.id===progress.currentAreaId);
  const moves=actions.flatMap((a,index)=>plan.areas.filter(area=>partyTravelCommand(a.text,area.name))
    .map(to=>({to,index,leader:a})));
  if (!from || moves.length!==1) return;
  const {to,index,leader}=moves[0];
  const edge=plan.routes.find(r=>r.from===from.id && r.to===to.id && r.publicArrival);
  if (!edge || progress.visitedAreaIds.includes(to.id) || narrative.scenes.some(s=>s.location===to.name) ||
      !checkedRoute(play,party,seats,[leader])?.ok) return;
  const inspectors=actions.filter(a=>a!==leader);
  const ordinary=inspectors.filter(a=>!a.plannedCheck);
  if (leader.plannedCheck) return;
  if (ordinary.length && !from.observations?.some(o=>o.kind==="inspect" && !o.requires &&
      ordinary.every(a=>o.commands?.includes(a.text)))) return;
  const name=(id:string)=>characterNarrationName(party.find(h=>h.playerId===id)!,party);
  const snapshot={...narrative,actions:narrative.actions?.filter(r=>r.actionId!==leader.actionId)};
  const names=inspectors.map(a=>name(a.playerId));
  const checked=checks.at(0);
  const study=checks.length===2 ? sharedStudy({...play,narrative:snapshot},party,{actions:inspectors,results,party:true},seats) : undefined;
  if(checks.length===2 && !study) return;
  if(study?.roll) return {roll:study.roll};
  if (checked && !study) {
    const task=authoredCheck(plan,from.id,checked.text);
    if (!task || task.check.skill!=="perception" || task.check.skill!==checked.plannedCheck?.skill ||
        task.check.dc!==checked.plannedCheck.dc || task.check.reason!==checked.plannedCheck.reason ||
        !task.commands?.includes(checked.text) || !task.parallelObservations?.includes(ordinary[0].text) ||
        !investigationLeads({...play,narrative:{...snapshot,actions:snapshot.actions?.filter(r=>r.actionId!==checked.actionId)}},seats)?.get(checked.text)) return;
    if (!results.length) return {roll:checked};
    if (results[0].playerId!==checked.playerId || results[0].skill!==task.check.skill) return;
  }
  const pair=study ? {text:study.text,prompt:{story:{outcomes:study.story.outcomes,fact:undefined}}}
    : checked ? informationRound(plan,from.id,snapshot,{actions:inspectors,results,party:true},names,seats)
    : pairedObservations(plan,from.id,snapshot,inspectors,names,seats);
  const receipts=pair?.prompt.story.outcomes;
  if (!pair || receipts?.length!==2 || !checked && !("together" in receipts[0])) return;
  const leaving=[leader.playerId,...followers.filter(f=>f.leaderId===leader.playerId).map(f=>f.playerId)];
  const staying=seats.filter(id=>!leaving.includes(id));
  const indices=inspectors.map(a=>actions.indexOf(a));
  const move=`${new Intl.ListFormat("en").format(leaving.map(name))} ${leaving.length===1?"travels":"travel"} to ${to.name}.`;
  const outcomes=actions.map((a,action)=>{
    if(action===index) return {action,status:"resolved" as const,quote:move};
    const receipt=receipts.find(r=>r.action===inspectors.indexOf(a))!;
    return {...receipt,action,together:"together" in receipt ? receipt.together?.map(i=>indices[i]) : undefined};
  });
  const text=[pair.text,move,edge.description,arrivalForDetail(arrivalDescription(plan,to),to,play.session.storyDetail)].join("\n\n");
  const scenes=[{location:from.name,playerIds:staying},{location:to.name,playerIds:leaving}];
  // Preview only the finding this round will publish. The real ledger is
  // committed later, after adjudication. No other pending intent earns a clue.
  const fact=pair.prompt.story.fact;
  if (!fact && !study) return;
  const preview={...snapshot,actions:snapshot.actions?.filter(r=>!inspectors.some(a=>a.actionId===r.actionId))};
  if(fact) record(preview,{areaId:from.id,location:from.name,witnesses:seats},"discovery",from.name,fact);
  const options=inspectionChoices({...play,narrative:preview},staying,leader.text,checked?.text);
  if (!options) return;
  const input:RequestDecisionInput={playerId:null,scene:from.name,question:`What do you do next at ${from.name}?`,...options};
  return {text,scenes,input,story:{outcomes,fact},inspections:indices};
}

// A split group can take the same offered check as a united party. Rebuild
// the offer from only this scene's witnessed leads, excluding this submission.
function sharedStudy(play:CampaignPlay,party:Character[],round:SkillCheckRound,seats:string[]) {
  const {plan,narrative,session,progress}=play;
  const {actions,results}=round;
  if(!plan?.prepared || !progress || !narrative || !round.party ||
      progress.explorationSpells?.length || session.disruptiveActions!=="guided" ||
      !matchingObservations(actions).some(group=>group.length===actions.length)) return;
  const area=plan.areas.find(a=>a.id===progress.currentAreaId);
  const first=actions[0];
  if(!area || narrative.scenes.some(s=>s.location===area.name && s.danger) ||
      narrative.actions?.some(r=>openAction(r) && r.conflict && seats.includes(r.playerId)) ||
      actions.some(a=>!a.actionId || a.suggestionIndex===undefined || !seats.includes(a.playerId) ||
        !party.some(h=>h.playerId===a.playerId && heroStatus(h)==="standing"))) return;
  const preview={...play,narrative:{...narrative,actions:narrative.actions?.filter(r=>
    !actions.some(a=>a.actionId===r.actionId && a.playerId===r.playerId && r.status==="pending" && r.intent===a.text))}};
  const check=investigationLeads(preview,seats)?.get(first.text);
  if(!check || !isDeepStrictEqual(first.plannedCheck,check)) return;
  if(!results.length) return {roll:first};
  if(results.length!==actions.length) return;
  const proof=inspectionProof(plan,{areaId:area.id,witnesses:seats},narrative,round,party);
  const names=actions.map(a=>characterNarrationName(party.find(h=>h.playerId===a.playerId)!,party));
  const compiled=recordedOutcomes(plan,area.id,round,names);
  if(!proof || !compiled) return;
  return {text:recordedPassage(compiled,first.text),story:{outcomes:compiled.outcomes},proof,preview};
}

export function sceneStudy(play:CampaignPlay,party:Character[],round:SkillCheckRound) {
  const {plan,progress,session}=play;
  if(!plan || !progress || session.partyScenes?.length!==2) return;
  const [here,away]=session.partyScenes;
  const area=plan.areas.find(a=>a.id===progress.currentAreaId);
  if(!area || area.name!==here.location || !plan.routes.some(r=>r.from===area.id && r.publicArrival &&
      r.partyTravelMinutes && plan.areas.some(a=>a.id===r.to && a.name===away.location))) return;
  const result=sharedStudy(play,party,round,here.playerIds);
  if(!result) return;
  if(result.roll) return {roll:result.roll};
  const travel=`Travel to ${away.location}`;
  const input:RequestDecisionInput={playerId:null,scene:here.location,question:`Are you ready to join the others at ${away.location}?`,
    ...(inspectionChoices(result.preview,here.playerIds,travel,round.actions[0].text) ?? {suggestions:[travel],suggestionChecks:[null]})};
  return {text:result.text,input,story:result.story,proof:result.proof};
}

export function sceneInvestigation(play:CampaignPlay,party:Character[],round:SkillCheckRound) {
  const {plan,narrative,session,progress}=play;
  const groups=session.partyScenes;
  if (!plan?.prepared || !narrative || !progress || groups?.length!==2 || !round.party ||
      round.results.length || progress.explorationSpells?.length || session.disruptiveActions!=="guided") return;
  const [here,away]=groups;
  const area=plan.areas.find(a=>a.name===here.location);
  if (!area || plan.areas.filter(a=>a.name===here.location).length!==1 ||
      !round.actions.every(a=>!a.operation && !a.plannedCheck && a.suggestionIndex!==undefined &&
        area.observations?.some(o=>o.commands?.includes(a.text) && ["inspect","read","ask"].includes(o.kind ?? "inspect")))) return;
  const names=round.actions.map(a=>{
    const hero=party.find(h=>h.playerId===a.playerId);
    return hero && heroStatus(hero)==="standing" ? characterNarrationName(hero,party) : "";
  });
  const [action]=round.actions;
  const single=session.decisionLeaderLimit==="individual" && round.actions.length===1;
  if (single) {
    if (!names[0] || !action.actionId || !here.playerIds.includes(action.playerId) ||
        authoredCheck(plan,area.id,action.text) || !narrative.actions?.some(a=>a.actionId===action.actionId &&
          a.status==="pending" && a.playerId===action.playerId && a.intent===action.text && a.location===here.location &&
          !a.conflict && !a.check && !a.evidence && a.witnesses?.length===here.playerIds.length &&
          here.playerIds.every(id=>a.witnesses!.includes(id)))) return;
  }
  const result=single ? preparedObservation(plan,area.id,narrative,action.text,names[0],action.actionId,here.playerIds) :
    informationRound(plan,area.id,narrative,round,names,here.playerIds);
  if (!result) return;
  const {story,...prompt}=result.prompt;
  const input:RequestDecisionInput={...prompt,playerId:null,scene:here.location};
  if (area.id===progress.currentAreaId && plan.routes.some(r=>r.from===area.id && r.publicArrival &&
      r.partyTravelMinutes && plan.areas.some(a=>a.id===r.to && a.name===away.location))) {
    const travel=`Travel to ${away.location}`;
    const preview={...narrative,actions:narrative.actions?.filter(r=>!round.actions.some(a=>a.actionId===r.actionId))};
    const leads=investigationLeads({...play,narrative:preview},here.playerIds);
    for (const a of round.actions) leads?.delete(a.text);
    input.suggestions=Array.from(leads?.keys() ?? []).filter(s=>s!==travel).slice(0,MAX_DECISION_CHOICES-1);
    input.suggestions.push(travel);
    input.suggestionChecks=input.suggestions.map(s=>leads?.get(s) ?? null);
    input.question=`Are you ready to join the others at ${away.location}?`;
  }
  return {text:result.text,input,story,proof:proofFor(result,round)};
}

export function resumeSceneRecovery(play:CampaignPlay,party:Character[]) {
  const d=play.session.decision;
  if (play.session.status!=="active" || !d?.scene || d.scene!==play.session.partyScenes?.[0]?.location ||
      d.playerId!==null || d.targeted || d.answers.length || d.rotation?.choices.length || d.timer ||
      d.skillCheck || d.suggestionAudiences || d.suggestionChecks?.some(Boolean) || d.operations?.some(Boolean) ||
      d.suggestions.length!==fallbackChoices.length || !d.suggestions.every((s,i)=>s===fallbackChoices[i])) return;
  const next=sceneRecovery(play,party);
  return next?.playerId ? next : undefined;
}

export function sceneRecovery(play:CampaignPlay,party:Character[]):RequestDecisionInput|undefined {
  const {plan,narrative,progress,session}=play;
  const groups=session.partyScenes;
  if (!plan?.prepared || !progress || !narrative || session.disruptiveActions!=="guided" || groups?.length!==2) return;
  const [here,away]=groups;
  const area=plan.areas.find(a=>a.name===here.location);
  if (!area || area.id!==progress.currentAreaId || area.id!==plan.openingAreaId ||
      plan.preparation?.puzzles.some(p=>p.areaId===area.id) ||
      narrative.scenes.some(s=>s.location===here.location && s.danger)) return;
  const eligible=party.flatMap(h=>h.playerId && heroStatus(h)==="standing" ? [h.playerId] : []);
  const recovery=guidedRecovery(narrative,here.location,here.playerIds,eligible);
  if (recovery) return recovery;
  const travel=`Travel to ${away.location}`;
  if (!reunionTravel(play,party,groups.flatMap(g=>g.playerIds),here.location,
      here.playerIds.map(playerId=>({playerId,text:travel})))?.ok) return;
  const options=inspectionChoices(play,here.playerIds,travel) ?? {suggestions:[travel],suggestionChecks:[null]};
  return {playerId:null,scene:here.location,question:`What do you do next at ${here.location}?`,...options};
}

function investigationLeads(play:CampaignPlay,seats:string[],areaId=play.progress?.currentAreaId) {
  const {plan,narrative:memory}=play;
  const area=plan?.areas.find(a=>a.id===areaId);
  if (!plan || !area || !memory || !seats.length) return;
  const graph=observationGraph(area,memory,seats);
  const options=new Map<string,NonNullable<RequestDecisionInput["suggestionChecks"]>[number]>();
  const observations=area.observations ?? [];
  const opening=area.id===plan.openingAreaId ? play.openingDecision : undefined;
  const published=new Set([...opening?.suggestions??[],...observations.flatMap(o=>graph.heard(o)?o.suggestions:[])]);
  for(const {closeStudy} of observations) {
    if(!closeStudy) continue;
    const label=`Investigate the ${closeStudy.subject}`;
    if(typeof graph.target(label)==="string" && graph.state(label)==="available" && !authoredCheck(plan,area.id,label))
      options.set(label,{skill:"investigation",dc:12,reason:`Look for finer details on the ${closeStudy.subject}.`});
  }
  for(const o of observations) {
    const label=o.commands?.[0];
    if (!label || !o.requires || !graph.unlocked(o) || graph.spent(o) ||
        !["inspect","ask","read"].includes(o.kind ?? "inspect") || authoredCheck(plan,area.id,label)) continue;
    if (preparedObservation(plan,area.id,memory,label,"Scout",undefined,seats)) options.set(label,null);
  }
  for(const milestone of plan.mainStory.milestones) for(const task of milestone.skillChallenges ?? []) {
    const label=task.commands?.[0];
    if (!label || authoredCheck(plan,area.id,label)!==task) continue;
    const offered=published.has(label) || task.check.skill==="perception" &&
      (task.requiresFact ? graph.hasFact(task.requiresFact) :
        observations.some(o=>task.trigger.startsWith(o.finding) && graph.heard(o)));
    if(!offered || task.requiresFact && !graph.hasFact(task.requiresFact) ||
        memory.actions?.some(a=>a.location===area.name && ["success","failure","resolved"].includes(a.status) &&
          (a.intent===label || authoredCheck(plan,area.id,a.intent)===task)) ||
        memory.ledger?.some(e=>e.areaId===area.id && e.kind==="branch" &&
          plan.preparation?.branches?.some(b=>b.areaId===area.id && b.subject===e.subject && b.commands.includes(label)))) continue;
    options.set(label,task.check);
  }
  for(const o of observations) {
    const label=o.commands?.[0];
    if (!label || o.requires || graph.spent(o) || !(o.onArrival || published.has(label) ||
        area.id===plan.openingAreaId && o.publicIntroduction) ||
        authoredCheck(plan,area.id,label)) continue;
    if (preparedObservation(plan,area.id,memory,label,"Scout",undefined,seats)) options.set(label,null);
  }
  return options;
}

export function guidedRetryMenu(play:CampaignPlay,seats:string[],input:RequestDecisionInput):RequestDecisionInput {
  const {plan,progress,narrative,session}=play;
  if (session.disruptiveActions!=="guided" || session.partyScenes?.length || !narrative ||
      plan?.length!=="one-off" || !progress || !input.playerId || input.scene || input.timed ||
      input.timeLimitSeconds || input.suggestions.length!==1 || input.suggestionChecks?.some(Boolean) ||
      input.suggestionAudiences || !input.suggestions[0].startsWith("Withdraw my action: ")) return input;
  const area=plan.areas.find(a=>a.id===progress.currentAreaId);
  if (!area || plan.areas.filter(a=>a.name===area.name).length!==1) return input;
  const retry=guidedRecovery(narrative,area.name,seats,[input.playerId]);
  if (!retry || retry.suggestions[1]!==input.suggestions[0]) return input;
  return {...input,question:retry.question,suggestions:retry.suggestions,suggestionChecks:retry.suggestionChecks};
}

export function explorationMenu(play:CampaignPlay,seats:string[],input:RequestDecisionInput,
  onExploration?:()=>void):RequestDecisionInput {
  if (input.playerId) return guidedRetryMenu(play,seats,input);
  const {plan,narrative,progress}=play;
  if (!plan || !progress || input.playerId!==null ||
      input.responders || input.suggestionAudiences || input.timed || input.timeLimitSeconds ||
      !input.suggestions.length || narrative?.actions?.some(openAction)) return input;
  const groups=play.session.partyScenes;
  const scene=input.scene ? groups?.find(g=>g.location===input.scene) : groups?.[0];
  if(input.scene && !scene) return input;
  const area=plan.areas.find(a=>scene ? a.name===scene.location : a.id===progress.currentAreaId);
  if (!area || narrative?.finale || narrative?.scenes.some(s=>s.location===area.name && s.danger)) return input;
  const local=scene?.playerIds??seats;
  const memory=narrative??emptyMemory();
  const graph=observationGraph(area,memory,local);
  const settled=settledPuzzles(memory,progress);
  const blocked=blockedStations(plan,memory,settled);
  const stations=plan.preparation?.puzzles.flatMap((p,index)=>p.areaId===area.id && !settled.has(index) &&
    !blocked.has(index) ? [{p,index}] : [])??[];
  const station=stations.length===1 ? stations[0] : undefined;
  const overview=station?.p.context && area.observations?.find(o=>o.onArrival && o.kind==="inspect" && o.finding===station.p.context);
  if(!plan.prepared && !overview) return input;
  const sources=station?.p.writtenSources??[];
  const exit=(label:string)=>plan.routes.some(r=>r.from===area.id && r.partyTravelMinutes && r.publicArrival &&
    plan.areas.some(to=>to.id===r.to && partyTravelCommand(label,to.name)) && !travelObstacle(plan,area.id,r.to,memory,settled));
  // Only expand free exploration. A commitment, an exclusive device move
  // or a timed response must not be transformed into an ordinary group turn.
  const freeChoice=input.suggestions.every(label=>exit(label) ||
    ["Look around","Listen carefully","Review our goal","Discuss the next step","Examine the result",
      "Compare the clues","Inspect the controls","Examine the controls","Examine the tabs","Ask for a hint"].includes(label));
  if(!freeChoice &&
      !input.suggestions.some(label=>graph.target(label) ||
        sources.some(s=>label===`Read the ${s}`) || authoredCheck(plan,area.id,label)?.requiresFact)) return input;
  const options=investigationLeads({...play,narrative:memory},local,area.id);
  if(!options) return input;
  onExploration?.();
  const clues=memory.puzzles.flatMap(p=>p.index===station?.index && p.witnesses.length ?
    p.clues.filter(line=>!superseded(memory,line)) : []);
  const device=memory.mechanisms?.find(m=>m.index===station?.index);
  const introduced=!overview || graph.heard(overview) || clues.length>0 || !!device;
  const read=new Set<string>();
  if(station && introduced && !device?.locked) for(const source of sources) {
    const label=`Read the ${source}`;
    const reading=writtenClue(station.p,label,"Reader");
    if(!reading || authoredCheck(plan,area.id,label) || superseded(memory,reading.finding)) continue;
    if(clues.some(line=>line.includes(reading.finding))) read.add(label);
    else options.set(label,null);
  }
  // A route remains available once a published discovery has offered it.
  // A split group may only rejoin via the route validated by its own turn.
  if(!scene) {
    const routes=[...area.id===plan.openingAreaId ? play.openingDecision?.suggestions??[] : [],
      ...area.observations?.flatMap(o=>graph.heard(o)?o.suggestions:[])??[]];
    for(const label of routes) if(exit(label) && !plan.areas.some(to=>partyTravelCommand(label,to.name) &&
        input.suggestions.some(s=>partyTravelCommand(s,to.name)))) options.set(label,null);
  }
  // Derive the next physical actions from witnessed controls and the
  // current setting, even after a detour to a conversation or a note.
  if(station && sources.length===2 && !device?.locked && !device?.outcome &&
      !input.suggestionChecks?.some(Boolean) && !input.suggestions.some(exit)) {
    const {p}=station;
    const inspect=readingInspection(p);
    const orientation=p.mechanics?.orientation;
    const oriented=orientation && clues.some(line=>line.includes(orientation));
    const readings=sources.map(s=>`Read the ${s}`);
    const unread=readings.filter(label=>options.has(label));
    const choice=device?.setting && p.mechanics?.socketBoard ? socketDecision(p,device.setting) :
      clueDecision(p,device?.completedSteps);
    const familiar=input.suggestions.every(label=>readings.includes(label) || graph.target(label) ||
      ["Discuss the next step","Compare the clues","Ask for a hint","Inspect the controls","Examine the controls","Examine the tabs",
        `Read the ${sources.join(" and the ")}`].includes(label));
    if(choice && (freeChoice || familiar) && ![...options.values()].some(Boolean) &&
        (!device || device.witnesses?.length && !superseded(memory,device.progress))) {
      const ready=oriented || device || !inspect && read.size===2;
      const moves=ready ? choice.suggestions.filter(s=>s!=="Compare the clues") : [];
      const controls=introduced && !ready && inspect && orientation && !superseded(memory,orientation) ? [inspect.suggestion] : [];
      const extra=[...options.keys()].filter(s=>!readings.includes(s) && !(overview && graph.spent(overview) && overview.commands?.includes(s)));
      const labels=[...new Set([...moves,...controls,...unread,...(read.size===2?["Compare the clues"]:[]),...extra])];
      if("id" in input) {
        for(const label of labels) options.set(label,null);
      } else if(labels.length) {
        const suggestions=labels.slice(0,MAX_DECISION_CHOICES);
        const question=ready ? choice.question : !introduced ? input.question :
          unread.length ? "What do you examine next?" : "How does the lock work?";
        return {...input,question,suggestions,suggestionChecks:suggestions.map(()=>null)};
      }
    }
  }
  if (!options.size) return input;
  const suggestions=[...input.suggestions],checks=[...input.suggestionChecks ?? suggestions.map(()=>null)];
  const targets=suggestions.map(graph.target);
  for(const [label,check] of options) {
    const target=graph.target(label);
    const existing=target ? targets.indexOf(target) : suggestions.indexOf(label);
    if(existing>=0) {
      if(check && !checks[existing]) checks[existing]=check;
      continue;
    }
    if (suggestions.length>=MAX_DECISION_CHOICES) continue;
    suggestions.push(label);
    targets.push(target);
    checks.push(check);
  }
  return {...input,suggestions,suggestionChecks:checks};
}

// An already published exit may be the sole survivor of filtering spent
// suggestions. Append only: older clients still submit the same index.
export function restoreExplorationMenu(play:CampaignPlay,seats:string[]) {
  const d=play.session.decision;
  if(!play.plan?.prepared || !play.progress || !d || d.playerId!==null || d.answers.length || d.skillCheck ||
      d.timer || d.targeted || d.operations || d.nearbyReturn || d.suggestionAudiences ||
      d.rotation?.choices.length || play.session.status!=="active") return;
  const menu=explorationMenu(play,seats,d);
  if(menu.suggestions.length>d.suggestions.length ||
      menu.suggestionChecks?.some((check,i)=>check && !d.suggestionChecks?.[i])) {
    const previousLength=d.suggestions.length;
    d.suggestions=menu.suggestions;
    d.suggestionChecks=menu.suggestionChecks;
    const here=play.progress.currentAreaId;
    if(here && previousLength<d.suggestions.length && !play.session.partyScenes?.length &&
        (!d.rotation || play.session.disruptiveActions==="guided")) {
      const operations=compileOptions({plan:play.plan,here,memory:play.narrative,party:[],
        settled:settledPuzzles(play.narrative??emptyMemory(),play.progress)},d)
        ?.map((o,i)=>i>=previousLength && o?.kind==="device" ? o : null);
      if(operations?.some(Boolean)) d.operations=operations;
    }
  }
}

export function inspectionChoices(play:CampaignPlay,seats:string[],travel:string,spent?:string) {
  const options=investigationLeads(play,seats);
  if (spent) options?.delete(spent);
  if (!options?.size) return;
  const suggestions=[...options.keys()].filter(s=>s!==travel).slice(0,MAX_DECISION_CHOICES-1);
  suggestions.push(travel);
  return {suggestions,suggestionChecks:suggestions.map(s=>options.get(s) ?? null)};
}

// Only a deliberately enabled route can be taken by the whole table in
// response to a shared question. A pass, silence or a majority isn't consent.
export function agreedTravel(play:CampaignPlay,party:Character[],seats:string[],actions:Intent[],followers:Follow[]=[]) {
  if (!actions.length || actions.length+followers.length!==seats.length ||
      actions.some(a=>a.operation || a.plannedCheck) ||
      followers.some(f=>!actions.some(a=>a.playerId===f.leaderId))) return;
  const participants=new Set([...actions,...followers].map(a=>a.playerId));
  if (participants.size!==seats.length || seats.some(id=>!participants.has(id))) return;
  return checkedRoute(play,party,seats,actions);
}

// The destination group is already there. Only the moving scene must consent,
// but the crossing commits the single shared clock and path for the full roster.
export function reunionTravel(play:CampaignPlay,party:Character[],seats:string[],scene:string,actions:Intent[],followers:Follow[]=[]) {
  const {plan,progress,session}=play;
  const scenes=session.partyScenes;
  if (!plan || !progress || scenes?.length!==2 || scenes[0].location!==scene) return;
  const [moving,waiting]=scenes;
  // An unanswered request at the destination does not move with the travellers.
  // Keep its original witnesses and identity; arrival neither grants nor cancels it.
  const memory=play.narrative;
  if (memory?.actions?.some(a=>openAction(a) && !waitingRequest(memory,a,waiting.location,waiting.playerIds))) return;
  const roster=scenes.flatMap(s=>s.playerIds);
  if (!waiting.playerIds.length || roster.length!==seats.length || seats.some(id=>!roster.includes(id)) ||
      plan.areas.filter(a=>a.name===scene).length!==1 ||
      !plan.areas.some(a=>a.id===progress.currentAreaId && a.name===scene) ||
      !actions.every(a=>partyTravelCommand(a.text,waiting.location))) return;
  const unified={...play,session:{...session,partyScenes:undefined}};
  const result=agreedTravel(unified,party,moving.playerIds,actions,followers);
  if (!result?.ok || !plan.areas.some(a=>a.id===result.progress.currentAreaId && a.name===waiting.location)) return;
  const names=(ids:string[])=>new Intl.ListFormat("en").format(ids.map(id=>
    characterNarrationName(party.find(h=>h.playerId===id)!,party)));
  return {...result,log:`${names(moving.playerIds)} ${moving.playerIds.length===1?"joins":"join"} ${names(waiting.playerIds)} at ${waiting.location}.`};
}

function checkedRoute(play:CampaignPlay,party:Character[],seats:string[],actions:Intent[]) {
  const {plan,progress,session,narrative}=play;
  const from=progress?.currentAreaId;
  if (!from || plan?.length!=="one-off" || session.status!=="active" || session.partyScenes?.length ||
      narrative?.actions?.some(a=>openAction(a) && (a.conflict || a.status==="awaiting-roll" || a.status==="pending-effect")) ||
      narrative?.scenes.some(s=>s.danger && s.location===plan.areas.find(a=>a.id===from)?.name)) return;
  if (seats.some(id=>!party.some(h=>h.playerId===id && heroStatus(h)==="standing"))) return;
  const destinations=plan.areas.filter(a=>actions.every(i=>partyTravelCommand(i.text,a.name)));
  if (destinations.length!==1 || destinations[0].id===from) return;
  const to=destinations[0].id;
  const edges=plan.routes.filter(r=>r.from===from && r.to===to || r.to===from && r.from===to);
  if (edges.length!==1 || !edges[0].partyTravelMinutes) return;
  return applyProgressCommand(play,{kind:"travel",revision:progress.revision,areaId:to,minutes:edges[0].partyTravelMinutes},party);
}

/** Host commands, unanimous choices and rehearsals commit the same cargo
 * and witness effects. The caller persists the resulting play and public log. */
export function arrive(play:CampaignPlay,progress:CampaignProgress,party:Character[],seats:string[]) {
  const before=play.progress;
  if (before?.currentAreaId && progress.currentAreaId && !play.session.partyScenes?.length)
    moveCargo(play.narrative,party,before.currentAreaId,progress.currentAreaId);
  play.progress=progress;
  return before ? witnessTravel(play,before,seats) : [];
}

export function arrivalLeads(play:CampaignPlay,areaId:string,seats:string[]) {
  const {plan}=play;
  const area=plan?.areas.find(a=>a.id===areaId);
  if (!plan || !area || !seats.length) return [];
  const memory=publicReadingMemory(play.narrative??emptyMemory(),area.name,seats);
  const graph=observationGraph(area,memory,seats);
  return (area.observations??[]).flatMap(o=>{
    const label=o.commands?.[0];
    if (!label || !o.onArrival || o.requires || graph.spent(o) || !(o.publicReply || ["inspect","read"].includes(o.kind??"inspect"))) return [];
    return preparedObservation(plan,areaId,memory,label,"Reader",undefined,seats) ? [label] : [];
  });
}

// Reveal only explicitly public, immediately usable commands. Never copy
// private findings, authored solutions or abilities into a travel menu.
export function firstArrival(play:CampaignPlay,seats:string[],recap:ReturnType<typeof arrivalBrief>):RequestDecisionInput|undefined {
  const {plan,progress}=play;
  const area=plan?.areas.find(a=>a.id===progress?.currentAreaId);
  if (!area || !plan || !progress || plan.length!=="one-off" || !seats.length ||
      play.session.partyScenes?.length) return;
  const memory=play.narrative ?? emptyMemory();
  if (memory.scenes.some(s=>s.location===area.name && s.danger)) return;
  if(recap && "confrontation" in recap && recap.confrontation)
    return {playerId:null,question:recap.question,suggestions:recap.confrontation,suggestionChecks:recap.confrontation.map(()=>null)};
  const settled=settledPuzzles(memory,progress),blocked=blockedStations(plan,memory,settled);
  const stations=plan.preparation?.puzzles.filter((p,i)=>p.areaId===area.id && !settled.has(i) && !blocked.has(i)) ?? [];
  // A generated device can have public sources even when the author hasn't
  // supplied additional arrival actions. A generic recap authorizes no labels.
  const published=recap && "publicSources" in recap && recap.publicSources?.areaId===area.id ? recap.publicSources.labels : [];
  const sources=stations.length===1 ? published.flatMap(s=>{
    const label=`Read the ${s}`;
    return stations[0].writtenSources?.includes(s) && !authoredCheck(plan,area.id,label) &&
      writtenClue(stations[0],label,"Reader") ? [label] : [];
  }) : [];
  const leads=arrivalLeads(play,area.id,seats);
  // Keep single readings for groups who split the investigation. Never
  // crowd an authored arrival action off the menu to add a shortcut.
  const pair=`Read the ${published.join(" and the ")}`;
  const screen=recap && "publicSources" in recap && recap.publicSources && "screen" in recap.publicSources && recap.publicSources.screen;
  const together=!plan.prepared && sources.length===2 && published.length===2 && (leads.length<2 || screen) &&
    !authoredCheck(plan,area.id,pair) && writtenClue(stations[0],pair,"Reader")?.second;
  const inspect=screen && together && readingInspection(stations[0]);
  const speakers=screen ? leads.filter(label=>area.observations?.some(o=>o.kind==="ask" && o.commands?.includes(label))) : [];
  const suggestions=[...new Set([...speakers,...(together ? [pair] : []),...(inspect ? [inspect.suggestion] : []),...sources,...leads])].slice(0,MAX_DECISION_CHOICES);
  if (!suggestions.length) return guardedMenu({plan,here:area.id,memory,settled});
  return {playerId:null,question:recap?.question ?? `What do you investigate first at ${area.name}?`,
    suggestions,suggestionChecks:suggestions.map(()=>null)};
}
