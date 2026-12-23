import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";
import { standaloneConnections, storyConnections } from "./adventures/clue-connections";
import { stories } from "./adventures/christmas-stories";
import { preparedSource } from "./prepared-adventure";
import { superseded } from "./story-state";

type Receipt=NonNullable<NarrativeMemory["ledger"]>[number];

// Compare the accepted ledger with the previous turn. A suggestion, raw
// transcript, or two simultaneous searches can't establish a connection.
export function discoveryConnection(plan:CampaignPlan,prior:NarrativeMemory|undefined,next:NarrativeMemory,
  areaId:string|null|undefined,witnesses:string[]) {
  if(!prior?.ledger?.length || !next.ledger || !areaId || !witnesses.length || next.finale) return;
  const entry=preparedSource(plan)?.entry;
  if(!entry) return;
  if("storyId" in entry) {
    const story=stories[entry.storyId];
    if(plan.mainStory.conflict!==story.truth || plan.npcs[0]?.name!==story.witness[0] ||
        plan.npcs[1]?.name!==story.keeper[0]) return;
  }
  const links="storyId" in entry ? storyConnections(entry.storyId,plan) : standaloneConnections[entry.id];
  const visible=(e:Receipt)=>witnesses.every(id=>e.witnesses.includes(id));
  const here=next.ledger.filter(e=>e.areaId===areaId && visible(e));
  const lines:string[]=[];
  const recognized=new Set<string>();
  const details=plan.areas.flatMap(area=>area.observations??[]).filter(o=>o.closeStudy);
  for(const {a,b,line:forward,onReturn,success} of links) {
    // Prefer the more specific, earlier match for the same object.
    const detail=details.find(o=>o.finding===a || o.closeStudy?.finding===a);
    if(detail && recognized.has(detail.finding)) continue;
    const matches=(fact:string)=>(e:Receipt)=> {
      if(fact===success) return e.kind==="personal" && e.subject==="success" && e.quote.endsWith(`. ${fact}`) &&
        plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>c.areaId===e.areaId && c.success===fact));
      return e.kind==="discovery" && e.quote===fact &&
        plan.areas.find(area=>area.id===e.areaId)?.observations?.some(o=>o.finding===fact || o.closeStudy?.finding===fact);
    };
    const first=matches(a),second=matches(b);
    const sawFirst=prior.ledger.some(first),sawSecond=prior.ledger.some(second);
    const line=sawFirst ? forward : onReturn ?? forward;
    const previous=sawFirst ? first : second;
    if(sawFirst===sawSecond || !here.some(sawFirst ? second : first) ||
        !prior.ledger.some(e=>visible(e) && previous(e)) ||
        [a,b,line].some(text=>superseded(next,text))) continue;
    // One short beat per turn. A brief second detail can fit in the same
    // paragraph, but don't recap an entire investigation on arrival.
    if(!lines.length || lines[0].length+line.length<=340) {
      lines.push(line);
      if(detail) recognized.add(detail.finding);
    }
    if(lines.length===2) break;
  }
  return lines.length ? lines.join(" ") : undefined;
}
