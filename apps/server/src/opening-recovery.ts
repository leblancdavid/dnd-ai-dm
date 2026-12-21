import { campaignStoryStages, type CampaignPlay, type Character, type ChatMessage, type SkillCheckRound } from "@dnd/shared";
import { z } from "zod";
import { actionCheckId, storyAdjudication } from "./story-adjudication";
import { authoredCheck } from "./story-benefits";
import { linkEffects } from "./story-director";
import { applyRoundEffects } from "./story-effects";
import { localProposal } from "./story-local";
import { rememberScene, viewpoint } from "./story-memory";
import { stationaryOpening } from "./story-round";

const recordedCheck=z.object({
  name:z.literal("ability_check"),
  input:z.object({characterId:z.string(),skill:z.string(),dc:z.number(),reason:z.string()}),
  result:z.object({ok:z.literal(true),summary:z.string(),check:z.object({success:z.boolean()})}),
});

// Older interrupted turns no longer have a pending round. Only reconstruct
// an untouched public opening with one unambiguous, already recorded roll.
export function recoverOpening(play:CampaignPlay,party:Character[],messages:ChatMessage[]) {
  const {plan,progress,session,narrative}=play;
  const prompt=session.decision;
  if (!plan || !progress || progress.revision!==0 || session.status!=="active" ||
      session.partyScenes?.length || !prompt?.automatic || prompt.answers.length || prompt.rotation?.choices.length ||
      prompt.suggestions.length || prompt.skillCheck || prompt.timer || !narrative?.actions?.length ||
      narrative.actions.some(a=>a.status!=="interrupted" || a.evidence || a.conflict || a.steps?.length) ||
      narrative.actions.filter(a=>a.check).length!==1 || messages.some(m=>m.privateTo)) return;
  const view=viewpoint(plan,progress.currentAreaId,party);
  const area=plan.areas.find(a=>a.id===view.areaId);
  if (!area || narrative.actions.some(a=>a.location!==area.name || a.witnesses?.length!==view.witnesses.length ||
      !view.witnesses.every(id=>a.witnesses?.includes(id)))) return;
  const events=messages.flatMap(m=>m.toolEvents);
  const event=recordedCheck.safeParse(events[0]);
  if (events.length!==1 || !event.success) return;
  const {input,result}=event.data;
  const memory=structuredClone(narrative);
  const actions=memory.actions!.map(a=>{
    a.status="pending";
    return {playerId:a.playerId,actionId:a.actionId,text:a.intent,
      characterId:party.find(h=>h.playerId===a.playerId)?.id ?? "",
      plannedCheck:a.check ? authoredCheck(plan,area.id,a.intent)?.check : undefined};
  });
  const action=actions.find(a=>a.plannedCheck);
  const check=action?.plannedCheck;
  if (!action || !check || input.characterId!==action.characterId || input.skill!==check.skill ||
      input.dc!==check.dc || input.reason!==check.reason || result.summary!==memory.actions!.find(a=>a.check)?.check) return;
  const challengeId=actionCheckId(plan,area.id,action,check);
  if (!challengeId) return;
  const results=[{playerId:action.playerId,skill:check.skill,success:result.check.success,summary:result.summary,challengeId}];
  const round:SkillCheckRound={party:true,actions,results};
  if (!stationaryOpening(plan,area.id,round)) return;
  const adjudication=storyAdjudication({plan,progress,memory,view,party,round,stages:campaignStoryStages(plan,progress),
    victory:false,allowInspection:true});
  const proposal=localProposal({plan,area,memory,party,actions,results,settled:new Set(adjudication.resolved),
    battleWon:false,puzzleScene:false});
  if (proposal?.kind!=="decision") return;
  const {text,prompt:{story,...next}}=proposal;
  const decision=adjudication.decision(next,{story,text,guide:true,clarify:false,previous:""});
  if (!decision.ok || !decision.story || adjudication.missing(text,decision.story).length) return;
  const updated=rememberScene(memory,view,text,decision.story,[],plan,actions);
  applyRoundEffects(updated,{plan,progress,view,party,actors:adjudication.actors,round,outcomes:decision.story.outcomes,
    settledBefore:new Set(adjudication.resolved),sharedArea:true,allowPreparation:true,battleWon:false,phase:"complete"});
  linkEffects(plan,updated,round,decision.story);
  return {text,next:decision.input,memory:updated};
}
