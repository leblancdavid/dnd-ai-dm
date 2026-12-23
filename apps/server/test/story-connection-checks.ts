import assert from "node:assert/strict";
import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";
import type { Connection } from "../src/adventures/clue-connections";
import { discoveryConnection } from "../src/story-connections";
import { rememberScene } from "../src/story-memory";
import { currentFact, emptyMemory } from "../src/story-state";

export function verifyConnections(plan:CampaignPlan,links:Connection[]) {
  const seats=["a","b"];
  const serialized=JSON.stringify(plan);
  for(const {a,b,line,onReturn,success} of links) {
    assert.ok(!serialized.includes(line),"Callbacks must stay out of saved plans");
    if(onReturn) assert.ok(!serialized.includes(onReturn));
    function hear(memory:NarrativeMemory,fact:string,witnesses=seats) {
      const area=plan.areas.find(area=>fact===success ? area.id===plan.openingAreaId :
        area.observations?.some(o=>o.finding===fact || o.closeStudy?.finding===fact));
      assert.ok(area,`No source for ${fact}`);
      const view={areaId:area.id,location:area.name,witnesses};
      const quote=`Ada examines the evidence. ${fact}`;
      const update={fact:fact===success ? undefined : fact,
        outcomes:[{action:0,status:fact===success ? "success" as const : "resolved" as const,quote}]};
      return rememberScene(memory,view,quote,update,[],plan);
    }
    for(const [first,last] of [[a,b],[b,a]]) {
      const prior=hear(emptyMemory(),first);
      const saved=JSON.parse(JSON.stringify(prior));
      const next=hear(saved,last),here=next.scenes[0].areaId;
      const connect=(old:NarrativeMemory,current=next)=>discoveryConnection(plan,old,current,here,seats);
      assert.equal(connect(saved),first===a ? line : onReturn ?? line);
      assert.equal(connect(emptyMemory()),undefined);
      assert.equal(connect(next),undefined);
      const stale=structuredClone(next);
      currentFact(stale,"test",first,seats);
      currentFact(stale,"test","The evidence has changed.",seats);
      assert.equal(connect(saved,stale),undefined);
      const privatePrior=hear(emptyMemory(),first,["a"]);
      assert.equal(connect(privatePrior,hear(privatePrior,last)),undefined);
      assert.equal(connect(saved,hear(saved,last,["b"])),undefined);
      if(first===success) {
        saved.ledger[0].subject="failure";
        assert.equal(connect(saved,hear(saved,last)),undefined);
      }
    }
  }
}
