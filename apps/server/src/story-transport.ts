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

// Recover an omitted preparation only when the guide's named vehicle
// identifies a single adjacent route. Boarding is never permission to leave.
function boarding(plan:CampaignPlan,area:string,intent:string,quote:string) {
  const request=intent.trim().match(/^help the ([\p{L}-]+(?: [\p{L}-]+){0,2}) board (\p{L}+)['’]s ([\p{L}-]+)(?: carefully)?[.!]?$/iu);
  if (!request || /\b(?:and|or|if|unless|not|only|some|another|other)\b/i.test(intent)) return;
  const [,group,person,vehicle]=request;
  const result=narration(quote);
  if (!new RegExp(`^[\\p{L} ’'-]+ helps the ${group} (?:aboard|board) ${person}['’]s ${vehicle}(?:[,.!]|$)`,"iu").test(result) ||
      /\b(?:but|instead|unless|if|disembarks?|leaves?|depart[s]?|ashore|off|back|refuses?|cannot|not|some|only)\b/i.test(result)) return;
  const npc=plan.npcs.findIndex(n=>command(n.name.split(" ")[0])===command(person));
  const vehicleName=new RegExp(`\\b${person}['’]s ${vehicle}\\b`,"iu");
  const routes=plan.routes.filter(r=>(r.from===area || r.to===area) && vehicleName.test(r.description));
  if (npc<0 || routes.length!==1) return;
  const edge=routes[0];
  if (!/\b(?:either direction|both directions|two.way|back and forth)\b/i.test(edge.description) ||
      nonEvent(edge.description) || thwarted(edge.description)) return;
  return groupTravelSchema.safeParse({npc,group,vehicle,to:edge.from===area ? edge.to : edge.from}).data;
}

// A guide's promise alone cannot assemble passengers. Recover a missing
// manifest only from explicit, unquoted readiness at the current location.
function waitingGroup(plan:CampaignPlan,area:string,intent:string,quote:string) {
  const request=intent.trim().match(/^ask ([\p{L}’-]+) to (?:lead|guide|escort) the ([\p{L}-]+(?: [\p{L}-]+){0,2}?)(?: through the open (?:gate|door))? to (?:the )?([\p{L} -]+?)(?: now)?[.!]?$/iu);
  if(!request || /\b(?:and|or|if|unless|not|only|some|another|other|without|instead|before|after)\b/i.test(intent)) return;
  const [,person,group,destination]=request;
  const local=plan.areas.find(a=>a.id===area);
  const targets=plan.areas.filter(a=>command(a.name)===command(destination));
  const npc=plan.npcs.findIndex(n=>command(n.name.split(" ")[0])===command(person));
  if(!local || targets.length!==1 || npc<0) return;
  const line=quote.replace(/“[^”]*”|"[^"]*"/g,".");
  const ready=line.match(/(?:^|[.!]\s+)The ([\p{L}-]+(?: [\p{L}-]+){0,2}) (?:remains?|waits?) at ([\p{L} -]+), ready to travel[.!]\s*$/iu);
  if(!ready || command(ready[1])!==command(group) || command(ready[2])!==command(local.name) ||
      !mentions(line,targets[0].name) || /\b(?:some|only|unless|if|instead|refuses?|cannot|not|departed|left)\b/i.test(line)) return;
  return groupTravelSchema.safeParse({npc,group,to:targets[0].id}).data;
}

export function saveGroup(next:NarrativeMemory,plan:CampaignPlan,area:string,witnesses:string[],
  actions:SkillCheckRound["actions"],update:StoryUpdate) {
  const a=actions[0];
  if (actions.length!==1 || !a?.actionId || !witnesses.includes(a.playerId)) return;
  const result=update.outcomes?.[0]?.quote ?? "";
  const group=update.groupTravel ?? (plan.length==="one-off" &&
    (boarding(plan,area,a.text,result) ?? waitingGroup(plan,area,a.text,result)));
  if (!group) return;
  const quote=groupEvidence(plan,area,next,witnesses,a.text,{...update,groupTravel:group});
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

// Clarifying a journey must not replace a group invitation with a trip
// for the guide alone. Unassembled groups need ordinary adjudication.
export function preservesPassengers(intent:string,leg:{person:string;passengers?:string;destination:string}) {
  const text=command(intent);
  const joint=text.match(/^(?:ask|invite) (\p{L}+) and (.+?) to (?:go|come|travel|accompany|join|depart)\b/u) ??
    text.match(/^(?:lead|bring|guide|escort|take) (\p{L}+) and (.+?)(?: through open (?:gate|door))? to /u);
  const guided=text.match(/^(?:ask|invite) (\p{L}+) to (?:bring|lead|guide|escort|accompany|take) (.+?) (?:from|to|with|across(?= \p{L}+ to ))\b/u);
  if(!joint && !guided) return !leg.passengers || mentions(intent,leg.passengers);
  const [,guide,group]=(joint ?? guided)!;
  if(guide!==command(leg.person)) return false;
  if(!joint && /^(?:us|you|party)$/.test(group)) return !leg.passengers;
  if(!leg.passengers || group.replace(/^party and /,"")!==command(leg.passengers)) return false;
  const destination=text.match(/ to (?!go |come |travel |accompany |join |depart |bring |lead |guide |escort |take )(.+?)(?: for | with | by |$)/u);
  return !destination || destination[1]===command(leg.destination);
}
