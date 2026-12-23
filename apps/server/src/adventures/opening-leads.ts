import {CHRISTMAS_ADVENTURES,type CampaignPlan} from "@dnd/shared";
import {stories} from "./christmas-stories";
import {focusScreen} from "./screen-locks";
import {linkScenery} from "./scene-sites";

// Only attach optional prose to unchanged findings in matching editions.
export function includePreparedDetails(id:string,plan:Pick<CampaignPlan,"areas"|"openingAreaId"|"routes"|"nearby"|"preparation">) {
  includeOpeningLeads(id,plan);
  const entry=CHRISTMAS_ADVENTURES.find(e=>e.id===id);
  if(!entry) return;
  const story=stories[entry.storyId];
  focusScreen(story,plan);
  for(const room of plan.nearby??[]) {
    const area=plan.areas.find(a=>a.id===room.areaId);
    if(area) linkScenery(area,room);
  }
  const lines=story.trailReactions;
  if(!lines) return;
  const reactions=new Map([[story.record,lines[0]],[story.sideDetails[0][1],lines[1]],[story.sideDetails[1][1],lines[2]]]);
  for(const area of plan.areas) for(const o of area.observations??[]) {
    const line=reactions.get(o.finding);
    if(line) o.reaction??=line;
    if(story.closeStudy && o.kind==="inspect" && o.finding===story.discovery)
      o.closeStudy??={subject:story.closeStudy.subject,finding:story.closeStudy.finding};
  }
  for(const room of plan.nearby??[]) for(const detail of room.details) {
    const line=reactions.get(detail.finding);
    if(line) detail.reaction??=line;
  }
}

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
    finding:"Soot marks the iron ladder all the way to the roof hatch. Its top rung is an arm’s length from the empty hook. The bakery stairs come out beside it on Chimney Walk.",
    question:"Will you head up to the roof or keep looking in the bakery?",
    suggestions:["Read the notice",`Travel to ${roof.name}`]});
}
