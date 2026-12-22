import type {CampaignPlan} from "@dnd/shared";

// Additive library content for fresh plans and matching saved editions.
// Never regenerate a route, reorder the original observations or rewrite receipts.
export function includeOpeningLeads(id:string,plan:Pick<CampaignPlan,"areas"|"openingAreaId"|"routes">) {
  if(id!=="ready-missing-christmas-star") return;
  const area=plan.areas.find(a=>a.id===plan.openingAreaId);
  const route=plan.routes.find(r=>r.from===area?.id && r.publicArrival && r.partyTravelMinutes);
  const roof=route && plan.areas.find(a=>a.id===route.to);
  if(!route || roof?.name!=="Chimney Walk" || area?.name!=="Hollybrook Bakery") return;
  route.travelHint??="Up the bakery stairs to the roof";
  const entries=area.observations;
  if(!entries || entries.length>=8 || entries.some(o=>o.factId==="ladder" || o.subjects.includes("iron ladder"))) return;
  const prints=entries.find(o=>o.factId==="first-inspection");
  const wool=entries.find(o=>o.factId==="closer-look");
  if(!prints || !wool) return;
  entries.push({kind:"inspect",factId:"ladder",requiresFact:prints.factId,alternativeFact:wool.factId,
    requires:prints.finding,readableAfter:prints.readableAfter??["boot prints"],
    subjects:["iron ladder","ladder"],commands:["Inspect the iron ladder","Inspect the ladder"],
    finding:"The iron ladder has a trail of soot on its rungs all the way to the roof hatch. The bakery stairs come out beside it on Chimney Walk.",
    question:"Will you head up to the roof or keep looking in the bakery?",
    suggestions:["Read the notice",`Travel to ${roof.name}`]});
}
