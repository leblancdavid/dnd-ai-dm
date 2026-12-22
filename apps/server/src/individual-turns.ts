import {canChooseSuggestion, decisionDestination, type AnswerDecisionInput, type CampaignPlay,
  type Character, type PartyScenes, type PlayerDecision, type RequestDecisionInput} from "@dnd/shared";
import {applyProgressCommand} from "./campaign-progress";
import {heroStatus} from "./story-benefits";
import {characterNarrationName} from "./story-narration";
import {partyTravelCommand} from "./story-player-choice";
import {openAction, waitingRequest} from "./story-state";

export function individual(play:CampaignPlay) {
  return play.session.decisionLeaderLimit==="individual";
}

export function locationOf(play:CampaignPlay,id:string) {
  return play.session.partyScenes?.find(s=>s.playerIds.includes(id))?.location ??
    play.plan?.areas.find(a=>a.id===play.progress?.currentAreaId)?.name ?? "Current scene";
}

export function ordinaryTurn(d:PlayerDecision|null):d is PlayerDecision {
  return !!d && d.playerId===null && !d.targeted && !d.rotation && !d.skillCheck &&
    !d.nearbyReturn && d.partyPlayerIds.length===1;
}

export function canFollowTravel(play:CampaignPlay,id:string) {
  const d=play.session.decision;
  return individual(play) && ordinaryTurn(d) && !d.partyPlayerIds.includes(id) &&
    (!d.scene || play.session.partyScenes?.some(s=>s.location===d.scene && s.playerIds.includes(id))) &&
    d.suggestions.some((s,i)=>!d.suggestionChecks?.[i] && !d.operations?.[i] &&
      !d.suggestionAudiences?.[i] && !!decisionDestination(s,"suggestion"));
}

// Keep one shared progress clock. While separated, the roster is authoritative
// for location. Commit the crossing only when the last travellers arrive.
export function individualMove(play:CampaignPlay,party:Character[],seats:string[],actor:string,
    text:string,consent:string[]) {
  const {plan,progress,session,narrative}=play;
  if (!individual(play) || !plan || !progress || !seats.includes(actor)) return;
  const destination=decisionDestination(text,"custom");
  const targets=plan.areas.filter(a=>partyTravelCommand(text,a.name) ||
    destination?.toLowerCase()===a.name.toLowerCase() && /^(?:I )?(?:go|walk|head|return|move|travel) (?:back )?to /i.test(text));
  if (targets.length!==1) return;
  const [to]=targets;
  const origin=locationOf(play,actor);
  const from=plan.areas.filter(a=>a.name===origin);
  const scenes=session.partyScenes ?? [{location:origin,playerIds:seats}];
  const here=scenes.find(s=>s.location===origin && s.playerIds.includes(actor));
  const blocked={next:undefined,error:"That journey needs the host to check the route or finish the current action."} as const;
  if (!here || from.length!==1 || from[0].id===to.id || scenes.length>2 ||
      scenes.flatMap(s=>s.playerIds).length!==seats.length ||
      seats.some(id=>!scenes.some(s=>s.playerIds.includes(id)))) return blocked;
  if (scenes.length===2 && !scenes.some(s=>s.location===to.name))
    return {error:"Regroup before moving on to a third area."} as const;
  const moving=here.playerIds.filter(id=>id===actor || consent.includes(id));
  const travellers=party.filter(h=>h.playerId && moving.includes(h.playerId));
  const edge=plan.routes.filter(r=>r.from===from[0].id && r.to===to.id || r.to===from[0].id && r.from===to.id);
  const waiting=scenes.find(s=>s.location===to.name);
  if (edge.length!==1 || !edge[0].partyTravelMinutes || travellers.length!==moving.length ||
      travellers.some(h=>heroStatus(h)!=="standing") ||
      narrative?.scenes.some(s=>s.location===origin && s.danger) ||
      narrative?.actions?.some(a=>openAction(a) && moving.includes(a.playerId)) ||
      narrative?.actions?.some(a=>openAction(a) && here.playerIds.length===moving.length &&
        (!waiting || !waitingRequest(narrative,a,to.name,waiting.playerIds)))) return blocked;
  const checked=applyProgressCommand({...play,progress:{...progress,currentAreaId:from[0].id}},
    {kind:"travel",revision:progress.revision,areaId:to.id,minutes:edge[0].partyTravelMinutes},travellers);
  if (!checked.ok) return {error:checked.error};
  const next:PartyScenes=scenes.map(s=>({...s,playerIds:s.playerIds.filter(id=>!moving.includes(id))}))
    .filter(s=>s.playerIds.length);
  const arrival=next.find(s=>s.location===to.name);
  if (arrival) arrival.playerIds.push(...moving);
  else next.push({location:to.name,playerIds:moving});
  const names=new Intl.ListFormat("en").format(travellers.map(h=>characterNarrationName(h,party)));
  const log=`${names} ${arrival?"join":"arrive"}${moving.length===1?"s":""}${arrival?" the others":""} at ${to.name}.`;
  return {next,log,moving,to,progress:next.length===1 && to.id!==progress.currentAreaId ? checked.progress : undefined};
}

type Preparation={
  id:string;playerId:string;location:string;characterId:string;
  options:{text:string;check:string}[];
  input?:AnswerDecisionInput;
};
// Speculative input belongs to this resolution only. It must never enter
// story history, backups, tool context or another seat's snapshot.
export const preparations=new Map<string,Preparation>();

export function previewTurn(id:string,play:CampaignPlay,hero:Character,prompt:RequestDecisionInput,
    spent:string[]=[],operations?:PlayerDecision["operations"]):Preparation {
  const options=prompt.suggestions.flatMap((text,i)=>spent.includes(text) || operations?.[i] ||
    prompt.suggestionAudiences?.[i] ? [] : [{text,check:JSON.stringify(prompt.suggestionChecks?.[i]??null)}]);
  return {id,playerId:hero.playerId!,characterId:hero.id,location:locationOf(play,hero.playerId!),options};
}

export function preparedAnswer(prep:Preparation,play:CampaignPlay,hero:Character|undefined):AnswerDecisionInput|undefined {
  const d=play.session.decision;
  const {input,playerId}=prep;
  if (!input || !individual(play) || play.session.status!=="active" || !ordinaryTurn(d) ||
      d.partyPlayerIds[0]!==playerId || d.answers.length || d.timer || d.travelFollowers?.length ||
      hero?.id!==prep.characterId || hero.playerId!==playerId || heroStatus(hero)!=="standing" ||
      locationOf(play,playerId)!==prep.location) return;
  if (input.kind==="custom" && play.session.disruptiveActions!=="guided" && !input.secret) return input;
  if (input.kind!=="suggestion") return;
  const choice=prep.options[input.index];
  const index=d.suggestions.findIndex((s,i)=>s===choice?.text && canChooseSuggestion(d,i,playerId) &&
    !d.operations?.[i] && !d.suggestionAudiences?.[i] && JSON.stringify(d.suggestionChecks?.[i]??null)===choice.check);
  if (index>=0) return {kind:"suggestion",index};
}
