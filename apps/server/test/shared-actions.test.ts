import assert from "node:assert/strict";
import test from "node:test";
import type { SkillCheckRound } from "@dnd/shared";
import { BENCHMARK_PARTY, benchmarkParty } from "../src/combat-benchmark-party";
import { combineFindings, firstObservers, sharedCheck, shareDiscoveries } from "../src/story-shared-actions";
import { storyAdjudication } from "../src/story-adjudication";
import { emptyMemory } from "../src/story-state";

const party = benchmarkParty(4,3,BENCHMARK_PARTY);
["Verity Blazemark","Thalanil Lunasil","Tobin Meadowbrook","Alex"].forEach((name,i)=>party[i].name=name);
const seats = party.map(h=>h.playerId!);
const check = {skill:"perception" as const, dc:10, reason:"Look for fine details in the boot prints."};
const round:SkillCheckRound = {
  party:true,
  actions:seats.slice(0,3).map((playerId,i)=>({
    playerId,actionId:`action-${i}`,suggestionIndex:i===1?1:0,plannedCheck:i===1?null:check,
    text:i===1?"Climb the iron ladder.":"Study the fine details of the boot prints.",
  })),
  results:[2,0].map(i=>({playerId:seats[i],skill:"perception",summary:"Perception succeeded",success:true})),
};
const paragraphs = party.slice(0,3).map((hero,i)=>i===1
  ? `${hero.name} climbs the iron ladder to its top rung, rubbing soot onto his hands. The roof is just ahead.`
  : `${hero.name} studies the boot prints in the snow and finds a tiny crescent shape in each left heel mark.`);
const text = paragraphs.join("\n\n");
const update = {outcomes:paragraphs.map((quote,action)=>({quote,action,status:action===1?"partial" as const:"success" as const}))};

test("matching inspectors use one request and one verified finding around another action",()=>{
  const request = sharedCheck({...round,results:[]},party,seats[0],check,"Perception");
  assert.equal(request?.announcement,"Verity and Tobin take a closer look at the boot prints. Both of you, roll for Perception.");
  assert.deepEqual(request.others.map(r=>r.playerId),[seats[2]]);
  const combined = combineFindings(text,update,round,party);
  assert.ok(combined);
  assert.equal(combined.text,`Verity and Tobin study the boot prints in the snow and find a tiny crescent shape in each left heel mark.\n\n${paragraphs[1]}`);
  const audit = storyAdjudication({plan:null, party, view:{areaId:null,location:"Inn",witnesses:seats},
    memory:emptyMemory(),progress:{revision:0,elapsedMinutes:0,currentAreaId:null,visitedAreaIds:[],travelledPaths:[],quests:[],exploration:[]},
    round,stages:[],victory:false,allowInspection:true});
  assert.ok(!audit.assess(combined.text,combined.update).error,audit.assess(combined.text,combined.update).error ?? "");
  assert.deepEqual(audit.missing(combined.text,combined.update),[]);
  assert.deepEqual(combined.update.outcomes[2].together,[0,2]);
  const facts:string[]=[];
  shareDiscoveries(combined.text,combined.update,round,party,seats,false,f=>facts.push(f));
  assert.deepEqual(facts,[combined.update.outcomes[0].quote]);
});

test("a higher final total earns discovery credit regardless of submission order",()=>{
  const scored=structuredClone(round);
  scored.results[0].total=20;
  scored.results[1].total=12;
  for(const results of [scored.results,[...scored.results].reverse()]){
    assert.deepEqual(firstObservers([0,2],round.actions,results),[2]);
    const combined=combineFindings(text,update,{...round,results},party);
    assert.ok(combined?.text.includes("Tobin spots it first."));
  }
  scored.results[1].total=20;
  assert.deepEqual(firstObservers([0,2],round.actions,scored.results),[0,2]);
  assert.deepEqual(firstObservers([0,2],round.actions,round.results),[]);
});

test("keep different rolls, clues, and personal choices separate",()=>{
  const mixed=structuredClone(round);
  mixed.results[0].success=false;
  assert.equal(combineFindings(text,update,mixed,party),undefined);
  const personal=structuredClone(round);
  for(const action of personal.actions) action.text="Inspect my satchel";
  assert.equal(sharedCheck({...personal,results:[]},party,seats[0],check,"Perception"),undefined);
  const distinct=structuredClone(update);
  distinct.outcomes[2].quote="Tobin notices a seam in the ice.";
  assert.equal(combineFindings(text.replace(paragraphs[2],distinct.outcomes[2].quote),distinct,round,party),undefined);
  assert.equal(sharedCheck({...round,results:[]},party,seats[0],{...check,dc:17},"Perception"),undefined);
});
