import type { CampaignPlan, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { z } from "zod";
import { command, nonEvent, thwarted } from "./story-intent";
import { npcPresence } from "./story-presence";
import type { StoryUpdate } from "./story-memory";

type Group=NonNullable<NarrativeMemory["transports"]>[number];
const label=z.string().trim().min(2).max(50).regex(/^[\p{L}][\p{L} ’'-]*$/u);
export const groupTravelSchema=z.object({
  npc:z.number().int().min(0).max(15),
  group:label,
  to:z.string().min(1).max(80),
  vehicle:label.optional(),
}).describe("A witnessed party action assembled a known group for a journey with a present NPC. Name the group, guide, known adjacent destination ID, and vehicle only if used. Mention them in the result. No departure or consent yet.");

const mentions=(line:string,label:string)=>!!command(label) && ` ${command(line)} `.includes(` ${command(label)} `);
const shared=(ids:string[]|undefined,seats:string[])=>seats.every(id=>ids?.includes(id));
const narration=(line:string)=>line.replace(/“[^”]*”|"[^"]*"/g," ");

// A preparation receipt only makes an invitation available. The player
// must select the named group and destination, then the guide must agree.
export function groupEvidence(plan:CampaignPlan,area:string,memory:NarrativeMemory|undefined,
  witnesses:string[],intent:string,update:StoryUpdate) {
  const b=update.groupTravel,o=update.outcomes?.[0];
  if (!b || !o || update.outcomes?.length!==1 || o.action!==0 || !["resolved","success"].includes(o.status) ||
      !witnesses.length || !plan.npcs[b.npc] || update.npcs?.some(n=>n.npc===b.npc && ["location","availability"].includes(n.facet))) return;
  const person=plan.npcs[b.npc].name.split(" ")[0],p=npcPresence(plan,memory,b.npc);
  const destination=plan.areas.find(a=>a.id===b.to);
  if (!destination || b.to===area || !memory?.scenes.some(s=>s.location===destination.name && shared(s.witnesses,witnesses)) ||
      !plan.routes.some(r=>r.from===area && r.to===b.to || r.from===b.to && r.to===area) ||
      p.areaId!==area || !p.available || p.dead || !p.witnessedBy(witnesses) ||
      !memory.relationships?.some(r=>r.npc===b.npc && shared(r.witnesses,witnesses)) ||
      plan.npcs.filter(n=>command(n.name.split(" ")[0])===command(person)).length!==1 ||
      plan.npcs.some(n=>mentions(b.group,n.name.split(" ")[0])) ||
      memory.transports?.some(t=>command(t.group)===command(b.group) && (t.status==="ready" || t.areaId!==area))) return;
  const result=narration(o.quote);
  if (nonEvent(intent) || nonEvent(result) || thwarted(result) || !mentions(intent,b.group) ||
      !mentions(result,b.group) || !mentions(result,person) || b.vehicle && !mentions(result,b.vehicle)) return;
  const local=plan.areas.find(x=>x.id===area)?.name;
  const evidence=memory.actions?.filter(a=>a.location===local && ["success","resolved"].includes(a.status) &&
    shared(a.witnesses,witnesses)).map(a=>narration(a.evidence ?? "")).filter(s=>!nonEvent(s) && !thwarted(s)) ?? [];
  if (!evidence.some(s=>mentions(s,b.group)) || b.vehicle && !evidence.some(s=>mentions(s,b.vehicle!))) return;
  return o.quote;
}

export function saveGroup(next:NarrativeMemory,plan:CampaignPlan,area:string,witnesses:string[],
  actions:SkillCheckRound["actions"],update:StoryUpdate) {
  const a=actions[0],group=update.groupTravel;
  if (!group || actions.length!==1 || !a?.actionId || !witnesses.includes(a.playerId)) return;
  const quote=groupEvidence(plan,area,next,witnesses,a.text,update);
  if (quote) next.transports=[...(next.transports ?? []).filter(t=>command(t.group)!==command(group.group)),
    {...group,preparationId:a.actionId,areaId:area,quote,witnesses:[...witnesses],status:"ready"}];
}

export function readyGroups(memory:NarrativeMemory,area:string,npc:number,witnesses:string[]) {
  return memory.transports?.filter(t=>t.areaId===area && t.npc===npc && t.status==="ready" &&
    witnesses.length===t.witnesses.length && shared(t.witnesses,witnesses) &&
    memory.actions?.some(a=>a.actionId===t.preparationId && ["resolved","success"].includes(a.status) &&
      a.evidence===t.quote && shared(a.witnesses,witnesses))) ?? [];
}

export function groupInvitation(person:string,destination:string,m:Group) {
  return `Ask ${person} to guide the party and the ${m.group} to ${destination}${m.vehicle ? ` by ${m.vehicle}` : ""}`;
}
