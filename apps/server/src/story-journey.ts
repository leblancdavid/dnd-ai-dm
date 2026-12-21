import type { CampaignPlay, CampaignProgress, Character, RequestDecisionInput, SkillCheckRound } from "@dnd/shared";
import { applyProgressCommand } from "./campaign-progress";
import { authoredCheck, heroStatus } from "./story-benefits";
import { pairedObservations, preparedObservation, record } from "./story-director";
import { arrivalDescription } from "./story-roster";
import { arrivalForDetail, characterNarrationName } from "./story-narration";
import { partyTravelCommand } from "./story-player-choice";
import { blockedStations, moveCargo } from "./story-route";
import { emptyMemory, openAction, settledPuzzles, superseded, witnessTravel } from "./story-state";
import { arrivalBrief } from "./turn-brief";
import { writtenClue } from "./story-puzzles";

type Intent={playerId:string;text:string;plannedCheck?:unknown;operation?:unknown};
type Follow={playerId:string;leaderId:string|null};

// One group examines a public landmark while another takes an open exit.
// Validate travel without advancing the whole party's position or clock.
export function inspectionSplit(play:CampaignPlay,party:Character[],seats:string[],round:SkillCheckRound) {
  const {plan,progress,narrative}=play;
  const {actions,followers=[],results}=round;
  if (!plan || !progress || !narrative || !round.party || results.length || actions.length!==3 ||
      progress.currentAreaId!==plan.openingAreaId || progress.explorationSpells?.length ||
      actions.some(a=>a.plannedCheck || a.operation || !a.actionId) ||
      new Set([...actions,...followers].map(a=>a.playerId)).size!==seats.length ||
      seats.length!==actions.length+followers.length ||
      seats.some(id=>![...actions,...followers].some(a=>a.playerId===id)) ||
      followers.some(f=>f.leaderId!==null && !actions.some(a=>a.playerId===f.leaderId)) ||
      narrative.actions?.some(r=>openAction(r) && (r.status!=="pending" || r.conflict || r.check ||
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
  if (!from.observations?.some(o=>o.kind==="inspect" && !o.requires &&
      inspectors.every(a=>o.commands?.includes(a.text)))) return;
  const name=(id:string)=>characterNarrationName(party.find(h=>h.playerId===id)!,party);
  const snapshot={...narrative,actions:narrative.actions?.filter(r=>r.actionId!==leader.actionId)};
  const pair=pairedObservations(plan,from.id,snapshot,inspectors,inspectors.map(a=>name(a.playerId)),seats);
  if (!pair || !("together" in pair.prompt.story.outcomes[0])) return;
  const leaving=[leader.playerId,...followers.filter(f=>f.leaderId===leader.playerId).map(f=>f.playerId)];
  const staying=seats.filter(id=>!leaving.includes(id));
  const together=inspectors.map(a=>actions.indexOf(a));
  const move=`${new Intl.ListFormat("en").format(leaving.map(name))} ${leaving.length===1?"travels":"travel"} to ${to.name}.`;
  const outcomes=actions.map((_,action)=>({action,status:"resolved" as const,
    ...(action===index ? {quote:move} : {quote:pair.text,together})}));
  const text=[pair.text,move,edge.description,arrivalForDetail(arrivalDescription(plan,to),to,play.session.storyDetail)].join("\n\n");
  const scenes=[{location:from.name,playerIds:staying},{location:to.name,playerIds:leaving}];
  // Preview only the finding this round will publish. The real ledger is
  // committed later, after adjudication. No other pending intent earns a clue.
  const fact=pair.prompt.story.fact;
  if (!fact) return;
  const preview={...snapshot,actions:snapshot.actions?.filter(r=>!inspectors.some(a=>a.actionId===r.actionId))};
  record(preview,{areaId:from.id,location:from.name,witnesses:seats},"discovery",from.name,fact);
  const options=inspectionChoices({...play,narrative:preview},staying,leader.text);
  if (!options) return;
  const input:RequestDecisionInput={playerId:null,scene:from.name,question:`What do you do next at ${from.name}?`,...options};
  return {text,scenes,input,story:{outcomes,fact:pair.prompt.story.fact},together};
}

function investigationLeads(play:CampaignPlay,seats:string[]) {
  const {plan,narrative:memory}=play;
  const area=plan?.areas.find(a=>a.id===play.progress?.currentAreaId);
  if (!plan || !area || !memory || !seats.length) return;
  const known=(finding:string)=>memory.ledger?.some(e=>e.areaId===area.id && e.kind==="discovery" &&
    e.quote===finding && seats.every(id=>e.witnesses.includes(id))) && !superseded(memory,finding);
  const options=new Map<string,NonNullable<RequestDecisionInput["suggestionChecks"]>[number]>();
  const observations=area.observations ?? [];
  for(const o of observations) {
    const label=o.commands?.[0];
    if (!label || !o.requires || !known(o.requires) || known(o.finding) ||
        !["inspect","ask","read"].includes(o.kind ?? "inspect") || authoredCheck(plan,area.id,label)) continue;
    if (preparedObservation(plan,area.id,memory,label,"Scout",undefined,seats)) options.set(label,null);
  }
  for(const milestone of plan.mainStory.milestones) for(const task of milestone.skillChallenges ?? []) {
    const label=task.commands?.[0];
    if (!label || task.check.skill!=="perception" || authoredCheck(plan,area.id,label)!==task ||
        !observations.some(o=>task.trigger.startsWith(o.finding) && known(o.finding)) ||
        memory.actions?.some(a=>a.location===area.name && a.intent===label)) continue;
    options.set(label,task.check);
  }
  for(const o of observations) {
    const label=o.commands?.[0];
    if (!label || o.requires || known(o.finding) || !(o.onArrival ||
        area.id===plan.openingAreaId && play.openingDecision?.suggestions.includes(label)) ||
        authoredCheck(plan,area.id,label)) continue;
    if (preparedObservation(plan,area.id,memory,label,"Scout",undefined,seats)) options.set(label,null);
  }
  return options;
}

export function explorationMenu(play:CampaignPlay,seats:string[],input:RequestDecisionInput):RequestDecisionInput {
  const {plan,narrative,progress}=play;
  if (!plan?.prepared || !progress || play.session.partyScenes?.length || input.playerId!==null ||
      input.responders || input.suggestionAudiences || input.timed || input.timeLimitSeconds ||
      !input.suggestions.length || input.suggestions.length>=4 || narrative?.actions?.some(openAction) ||
      plan.preparation?.puzzles.some(p=>p.areaId===progress.currentAreaId)) return input;
  const area=plan.areas.find(a=>a.id===progress.currentAreaId);
  if (!area || !input.suggestions.some(label=>area.observations?.some(o=>o.commands?.includes(label))) ||
      narrative?.scenes.some(s=>s.location===area.name && s.danger)) return input;
  const options=investigationLeads(play,seats);
  if (!options?.size) return input;
  const suggestions=[...input.suggestions],checks=[...input.suggestionChecks ?? suggestions.map(()=>null)];
  for(const [label,check] of options) {
    if (suggestions.length===4) break;
    if (suggestions.includes(label) || area.observations?.some(o=>o.commands?.includes(label) &&
        o.commands.some(c=>suggestions.includes(c)))) continue;
    suggestions.push(label);
    checks.push(check);
  }
  return {...input,suggestions,suggestionChecks:checks};
}

export function inspectionChoices(play:CampaignPlay,seats:string[],travel:string) {
  const options=investigationLeads(play,seats);
  if (!options?.size) return;
  const suggestions=[...options.keys()].slice(0,3);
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
  if (!plan || !progress || scenes?.length!==2 || scenes[0].location!==scene ||
      play.narrative?.actions?.some(openAction)) return;
  const [moving,waiting]=scenes;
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

// Reveal only explicitly public, immediately usable commands. Never copy
// private findings, authored solutions or abilities into a travel menu.
export function firstArrival(play:CampaignPlay,seats:string[],recap:ReturnType<typeof arrivalBrief>):RequestDecisionInput|undefined {
  const {plan,progress}=play;
  const area=plan?.areas.find(a=>a.id===progress?.currentAreaId);
  if (!area || !plan || !progress || plan.length!=="one-off" || !seats.length ||
      play.session.partyScenes?.length) return;
  const memory=play.narrative ?? emptyMemory();
  if (memory.scenes.some(s=>s.location===area.name && s.danger)) return;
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
  const leads=(area.observations ?? []).flatMap(o=>{
    const label=o.commands?.[0];
    if (!label || !o.onArrival || o.requires || !(o.publicReply || ["inspect","read"].includes(o.kind ?? "inspect"))) return [];
    return preparedObservation(plan,area.id,memory,label,"Reader",undefined,seats) ? [label] : [];
  });
  // Keep single readings for groups who split the investigation. Never
  // crowd an authored arrival action off the menu to add a shortcut.
  const pair=`Read the ${published.join(" and the ")}`;
  const together=sources.length===2 && published.length===2 && leads.length<2 &&
    !authoredCheck(plan,area.id,pair) && writtenClue(stations[0],pair,"Reader")?.second;
  const suggestions=[...new Set([...(together ? [pair] : []),...sources,...leads])].slice(0,4);
  if (!suggestions.length) return;
  return {playerId:null,question:recap?.question ?? `What do you investigate first at ${area.name}?`,
    suggestions,suggestionChecks:suggestions.map(()=>null)};
}
