import type {CampaignPlan,NarrativeMemory} from "@dnd/shared";
import {travelObstacle,unavailableStations,stationDependency} from "./story-route";
import {observationGraph} from "./story-graph";

// Offline review of physical reachability. Collapse equivalent histories:
// only position, cleared guards and device settings affect these edges.
// Successful combat is a possible transition, never a guaranteed outcome.
export function reviewGraph(plan:CampaignPlan) {
  const puzzles=plan.preparation?.puzzles??[];
  const climax=plan.mainStory.climax;
  const finish=climax && plan.encounters[climax.encounterIndex]?.areaId;
  if(!finish) throw Error("A prepared route needs a final encounter.");
  const issues:string[]=[];
  let discoveries=0;
  for(const area of plan.areas) {
    const memory:NarrativeMemory={scenes:[],puzzles:[],callbacks:[],ledger:[]};
    const remaining=new Set(area.observations);
    while(remaining.size) {
      const graph=observationGraph(area,memory,["reader"]);
      const available=[...remaining].filter(o=>graph.unlocked(o));
      if(!available.length) break;
      for(const o of available) {
        remaining.delete(o);
        memory.ledger!.push({kind:"discovery",areaId:area.id,subject:area.name,quote:o.finding,
          factId:o.factId,witnesses:["reader"]});
        discoveries++;
      }
    }
    for(const o of remaining) if(o.requiresFact) issues.push(`${area.id}/${o.factId}: unreachable prerequisite`);
  }
  type State={at:string;steps:(number|"solved"|"bypassed"|{lockedAt:number})[];guards:number[]};
  const queue:State[]=[];
  const incoming=new Map<string,Set<string>>();
  const goals=new Set<string>();
  let edges=0;
  function add(s:State,previous?:string) {
    const id=JSON.stringify(s);
    if(!incoming.has(id)) {
      if(incoming.size>=50000) throw Error("Route exceeds the offline review limit.");
      incoming.set(id,new Set());
      queue.push(s);
    }
    if(previous) {
      incoming.get(id)!.add(previous);
      edges++;
    }
  }
  add({at:plan.openingAreaId,steps:puzzles.map(()=>0),guards:[]});
  const reached=new Set<string>();
  for(const s of queue) {
    const key=JSON.stringify(s);
    reached.add(s.at);
    const memory:NarrativeMemory={scenes:[],callbacks:[],puzzles:[],defeatedEncounters:s.guards};
    const settled=new Set(s.steps.flatMap((step,i)=>step==="solved" || step==="bypassed"?[i]:[]));
    if(s.at===finish && settled.size===puzzles.length) goals.add(key);
    for(const route of plan.routes) {
      const to=route.from===s.at?route.to:route.to===s.at?route.from:undefined;
      if(!to || !route.partyTravelMinutes) continue;
      const obstacle=travelObstacle(plan,s.at,to,memory,settled);
      if(!obstacle) add({...s,at:to},key);
      else if(obstacle.kind==="guard" && obstacle.encounter!==climax!.encounterIndex)
        add({...s,guards:[...s.guards,obstacle.encounter].sort((a,b)=>a-b)},key);
    }
    const blocked=unavailableStations(plan,memory,settled);
    for(const [i,p] of puzzles.entries()) {
      if(p.areaId!==s.at) continue;
      const gate=p.mechanics?.accessibleAfter;
      if(gate?.kind==="combat" && !s.guards.includes(gate.index) && gate.index!==climax!.encounterIndex)
        add({...s,guards:[...s.guards,gate.index].sort((a,b)=>a-b)},key);
      if(blocked.has(i) || stationDependency(plan,i,settled)) continue;
      const step=s.steps[i];
      for(const move of p.mechanics?.moves??[]) {
        if(typeof step==="object" ? move.effect!=="bypass" || move.at!==step.lockedAt : move.at!==step) continue;
        const steps=s.steps.slice();
        if(move.effect==="bypass") steps[i]="bypassed";
        else if(move.effect==="advance") steps[i]=move.at+1===p.mechanics!.steps!.length?"solved":move.at+1;
        else if(move.effect==="reset") steps[i]=0;
        else if(move.locksUntilBypass) steps[i]={lockedAt:move.at};
        else continue; // reversible tests leave the same state
        add({...s,steps},key);
      }
    }
  }
  const endpoints=goals.size;
  for(const key of goals) for(const prior of incoming.get(key)!) goals.add(prior);
  const stranded=incoming.size-goals.size;
  if(stranded) issues.push(`${stranded} states cannot reach the confrontation, e.g. ${[...incoming.keys()].find(k=>!goals.has(k))}`);
  for(const area of plan.areas) if(!reached.has(area.id)) issues.push(`Unreachable area ${area.id}`);
  return {states:incoming.size,edges,discoveries,endpoints,stranded,issues};
}
