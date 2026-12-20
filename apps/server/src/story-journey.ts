import type { CampaignPlay, CampaignProgress, Character, RequestDecisionInput } from "@dnd/shared";
import { applyProgressCommand } from "./campaign-progress";
import { authoredCheck, heroStatus } from "./story-benefits";
import { preparedObservation } from "./story-director";
import { partyTravelCommand } from "./story-player-choice";
import { blockedStations, moveCargo } from "./story-route";
import { emptyMemory, openAction, settledPuzzles, witnessTravel } from "./story-state";
import { arrivalBrief } from "./turn-brief";
import { writtenClue } from "./story-puzzles";

type Intent={playerId:string;text:string;plannedCheck?:unknown;operation?:unknown};
type Follow={playerId:string;leaderId:string|null};

// Only a deliberately enabled route can be taken by the whole table in
// response to a shared question. A pass, silence or a majority isn't consent.
export function agreedTravel(play:CampaignPlay,party:Character[],seats:string[],actions:Intent[],followers:Follow[]=[]) {
  const {plan,progress,session,narrative}=play;
  const from=progress?.currentAreaId;
  if (!from || plan?.length!=="one-off" || session.status!=="active" || session.partyScenes?.length ||
      !actions.length || actions.length+followers.length!==seats.length ||
      actions.some(a=>a.operation || a.plannedCheck) ||
      followers.some(f=>!actions.some(a=>a.playerId===f.leaderId)) ||
      narrative?.actions?.some(a=>openAction(a) && (a.conflict || a.status==="awaiting-roll" || a.status==="pending-effect")) ||
      narrative?.scenes.some(s=>s.danger && s.location===plan.areas.find(a=>a.id===from)?.name)) return;
  const participants=new Set([...actions,...followers].map(a=>a.playerId));
  if (participants.size!==seats.length || seats.some(id=>!participants.has(id) ||
      !party.some(h=>h.playerId===id && heroStatus(h)==="standing"))) return;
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
