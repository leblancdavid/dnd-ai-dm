import type {CampaignPlan,NarrativeMemory,SkillCheckRound} from "@dnd/shared";
import {command,interpret} from "./story-intent";

/** A selection prepares a route, never its final operation or cost. */
export function preparations(plan:CampaignPlan) {
  const climax=plan.mainStory.climax;
  if (!climax?.requiredBattle || plan.length!=="one-off") return [];
  return climax.routes?.flatMap((r,route)=>{
    const target=r.readyTarget ?? r.approach.match(/^Ready ([\p{L} -]+) before (?:the )?(?:fight|battle|combat)\b/iu)?.[1];
    if (!target || interpret(target).clarify || !/^[\p{L} -]{2,80}$/u.test(target)) return [];
    return [{route,target,label:`Ready ${target}`}];
  }) ?? [];
}

export function preparation(plan:CampaignPlan,text:string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return;
  const choice=command(text).replace(/^prepare /,"ready ");
  const decision=plan.mainStory.climax?.decision ?? "";
  const object=decision.match(/\b(?:ready|prepare) (?:either|one) (?:labeled |labelled )?([\p{L} -]{2,40})[.!?]/iu)?.[1];
  const matches=preparations(plan).filter(p=>command(p.label)===choice ||
    object && !interpret(object).clarify && command(`${p.label} ${object}`)===choice);
  return matches.length===1 ? matches[0] : undefined;
}

export function readyRoute(plan:CampaignPlan,memory?:NarrativeMemory) {
  const saved=memory?.readiness;
  if (!saved || !saved.witnesses.includes(saved.playerId)) return;
  const area=plan.encounters[plan.mainStory.climax?.encounterIndex ?? -1]?.areaId;
  if (!area || saved.areaId!==area) return;
  const sources=memory.actions?.filter(a=>a.actionId===saved.actionId);
  const action=sources?.length===1 ? sources[0] : undefined;
  if (!action || action.playerId!==saved.playerId || action.status!=="resolved" || action.evidence!==saved.quote ||
      action.location!==plan.areas.find(p=>p.id===area)?.name || action.witnesses?.length!==saved.witnesses.length ||
      !saved.witnesses.every(id=>action.witnesses!.includes(id))) return;
  const selected=preparation(plan,action.intent);
  if (selected?.route===saved.route && saved.quote.endsWith(` readies ${selected.target}.`)) return saved.route;
}

export function beforeBattle(plan:CampaignPlan,memory?:NarrativeMemory) {
  const choices=preparations(plan);
  if (!choices.length || choices.length!==plan.mainStory.climax?.routes?.length || readyRoute(plan,memory)!==undefined) return;
  const question=`Which preparation do you choose: ${choices.map(c=>`“${c.label}”`).join(" or ")}?`;
  const full=`${plan.mainStory.climax.decision} ${question}`;
  return {question:full.length<=500 ? full : question,
    suggestions:choices.map(c=>c.label)};
}

/** Extra location, method or timing details can change the risk. Ask for
 * the base selection rather than granting a position or silently dropping it. */
export function preparationClarification(plan:CampaignPlan,text:string) {
  if (!/^(ready|prepare)$/.test(interpret(text).verb) || preparation(plan,text)) return;
  const request=command(text).replace(/^prepare /,"ready ");
  const candidates=preparations(plan).filter(c=>request.startsWith(`${command(c.label)} `));
  if (candidates.length===1) return candidates[0];
}

export function savePreparation(plan:CampaignPlan,memory:NarrativeMemory,areaId:string|null|undefined,witnesses:string[],
  round:SkillCheckRound,actors:string[],outcomes:{action:number;status:string;quote:string}[]|undefined) {
  if (!areaId || areaId!==plan.encounters[plan.mainStory.climax?.encounterIndex ?? -1]?.areaId || round.actions.length!==1) return;
  const action=round.actions[0];
  const selected=preparation(plan,action.text);
  const event=outcomes?.find(o=>o.action===0 && o.status==="resolved");
  if (selected && action.actionId && witnesses.includes(action.playerId) && actors[0] &&
      event?.quote===`${actors[0]} readies ${selected.target}.`) {
    memory.readiness={route:selected.route,areaId,actionId:action.actionId,playerId:action.playerId,witnesses:[...witnesses],quote:event.quote};
  }
}
