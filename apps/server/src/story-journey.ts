import type { CampaignPlay, CampaignProgress, Character, RequestDecisionInput, SkillCheckRound } from "@dnd/shared";
import { applyProgressCommand } from "./campaign-progress";
import { authoredCheck, heroStatus } from "./story-benefits";
import { pairedObservations, preparedObservation } from "./story-director";
import { arrivalDescription } from "./story-roster";
import { arrivalForDetail, characterNarrationName } from "./story-narration";
import { partyTravelCommand } from "./story-player-choice";
import { blockedStations, moveCargo } from "./story-route";
import { emptyMemory, openAction, settledPuzzles, witnessTravel } from "./story-state";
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
  const input:RequestDecisionInput={playerId:null,scene:from.name,question:`What do you do next at ${from.name}?`,
    suggestions:[leader.text],suggestionChecks:[null]};
  return {text,scenes,input,story:{outcomes,fact:pair.prompt.story.fact},together};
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
