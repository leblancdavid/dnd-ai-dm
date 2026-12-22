import assert from "node:assert/strict";
import test from "node:test";
import { CHRISTMAS_ADVENTURES, NewCampaignSchema, type SkillCheckRound } from "@dnd/shared";
import { BENCHMARK_PARTY, benchmarkParty } from "../src/combat-benchmark-party";
import { combineFindings, firstObservers, sharedCheck, shareDiscoveries } from "../src/story-shared-actions";
import { storyAdjudication } from "../src/story-adjudication";
import { emptyMemory } from "../src/story-state";
import { recordedOutcomes, recordedPassage } from "../src/story-benefits";
import { generateScenario } from "../src/scenario";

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
  assert.equal(request?.announcement,"Verity and Tobin, roll for Perception to examine the boot prints.");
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

test("boot prints: two misses share a setback and a lone success earns the clue",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:CHRISTMAS_ADVENTURES[0].id,
    oneOffHours:1,levelRange:{min:3,max:3},partyRange:{min:2,max:8},storyLanguage:"children"}));
  const task=plan.mainStory.milestones[0].skillChallenges![0];
  const text="Study the boot prints";
  const actions=seats.slice(1,3).map((playerId,i)=>({playerId,text,actionId:`prints-${i}`,suggestionIndex:0,plannedCheck:task.check}));
  const results=actions.map(({playerId},i)=>({playerId,skill:task.check.skill,total:i?5:9,success:false,summary:i?"4 + 1 = 5":"5 + 4 = 9"}));
  const compile=()=>recordedOutcomes(plan,plan.openingAreaId,{actions,results},["Thalanil","Tobin"])!;
  assert.equal(recordedPassage(compile(),text),
    "Thalanil and Tobin cannot make out the finer details of the boot prints. Fresh snow softens the edges of the prints.");
  Object.assign(results[1],{total:12,success:true,summary:"11 + 1 = 12"});
  const mixed=compile();
  assert.deepEqual(mixed.outcomes.map(o=>[o.action,o.status]),[[0,"failure"],[1,"success"]]);
  assert.ok(recordedPassage(mixed,text).endsWith(`Tobin studies the boot prints. ${task.success}`));
});

test("an authored Investigation without shared miss text groups unanimous results only",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-midnight-sleigh-express",
    oneOffHours:1,levelRange:{min:3,max:3},partyRange:{min:2,max:8},storyLanguage:"children"}));
  const task=plan.mainStory.milestones[0].skillChallenges![0];
  const plannedCheck={skill:"investigation" as const,dc:12,reason:"Trace the erased seal."};
  const text="Inspect the wax seal";
  Object.assign(task,{commands:[text],check:plannedCheck,success:"Two crests overlap.",setback:"The wax is too soft.",sharedMiss:undefined});
  const actions=seats.slice(0,3).map((playerId,i)=>({playerId,text,actionId:`seal-${i}`,suggestionIndex:0,plannedCheck}));
  const names=["Verity","Thalanil","Tobin"];
  const request=sharedCheck({actions,results:[],party:true},party,seats[0],plannedCheck,"Investigation");
  assert.equal(request?.announcement,"Verity, Thalanil, and Tobin, roll for Investigation to examine the wax seal.");
  const results=actions.map(({playerId},i)=>({playerId,skill:plannedCheck.skill,total:6+i,success:false,summary:"Miss"}));
  const compile=()=>recordedOutcomes(plan,plan.openingAreaId,{actions,results},names);
  const miss=compile()!;
  assert.equal(recordedPassage(miss,text),"Verity, Thalanil and Tobin cannot make out the finer details of the wax seal. The wax is too soft.");
  assert.equal(miss.outcomes.length,3);
  for(const result of results) Object.assign(result,{success:true,total:result.total+10});
  const hit=compile()!;
  assert.equal(recordedPassage(hit,text),"Verity, Thalanil and Tobin study the wax seal. Tobin spots it first. Two crests overlap.");
  actions[1].plannedCheck={...plannedCheck,dc:15};
  assert.equal(sharedCheck({actions,results:[],party:true},party,seats[1],actions[1].plannedCheck,"Investigation"),undefined);
});
