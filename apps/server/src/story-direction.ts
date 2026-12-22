import type {CampaignPlan,Character,NarrativeMemory} from "@dnd/shared";
import {npcPresence} from "./story-presence";
import {heroStatus} from "./story-benefits";
import {superseded} from "./story-state";

// Provider guidance only. A cue cannot complete an action, override the
// current responder, reveal a private exchange or establish a new fact.
export function sceneDirection(plan:CampaignPlan,memory:NarrativeMemory|undefined,areaId:string,
  party:Character[],present:string[]) {
  const area=plan.areas.find(a=>a.id===areaId);
  const audience=party.flatMap(h=>h.playerId?[h.playerId]:[]);
  if(!plan.prepared || !area || !memory || !audience.length || !present.length) return;
  const publicToAll=(ids?:string[])=>audience.every(id=>ids?.includes(id));
  const here=party.filter(h=>h.playerId && present.includes(h.playerId) && heroStatus(h)==="standing");
  const actions=memory.actions?.filter(a=>a.location===area.name && publicToAll(a.witnesses))??[];
  const completed=actions.filter(a=>["success","resolved","failure","blocked","denied"].includes(a.status));
  const stuck=completed.length>=2 && completed.slice(0,2).every(a=>["failure","blocked","denied"].includes(a.status));
  const conflict=actions.some(a=>a.conflict);
  const pace=conflict ? "Ask how the heroes resolve their competing intentions before any shared commitment." :
    stuck ? "Two attempts have stalled. Briefly explain the obstacle and offer a different feasible approach using public evidence. Keep the solution hidden." :
    completed.length>=6 ? "Keep the next beat short. Connect a witnessed clue to the current goal and leave room to move on." : undefined;
  const count=(h:Character)=>completed.filter(a=>a.playerId===h.playerId).length;
  const quiet=here.filter(h=>!count(h));
  const spotlight=quiet.length && quiet.length<here.length ? quiet.map(h=>({
    name:h.name,role:h.className,skills:h.skills,cantrips:h.cantrips
  })) : undefined;
  const reactions=memory.relationships?.flatMap(r=>{
    if(!["attitude","favor","grievance","promise","fulfilled","broken"].includes(r.facet) ||
        !publicToAll(r.witnesses) || superseded(memory,r.quote)) return [];
    const npc=plan.npcs[r.npc],hero=here.find(h=>h.id===r.hero);
    const presence=npcPresence(plan,memory,r.npc);
    if(!npc || !presence.available || presence.dead || presence.areaId!==areaId ||
        !presence.witnessedBy(audience) || r.hero && !hero) return [];
    return [{speaker:npc.name,voice:npc.conversation?.voice,hero:hero?.name,facet:r.facet,evidence:r.quote}];
  }).slice(0,2);
  if(!pace && !spotlight && !reactions?.length) return;
  return {pace,spotlight,reactions:reactions?.length?reactions:undefined};
}
