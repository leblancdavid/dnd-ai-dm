import assert from "node:assert/strict";
import test from "node:test";
import { NewCampaignSchema, PREPARED_ADVENTURES, encounterMonsters, type SkillCheckRound } from "@dnd/shared";
import { reviewCampaignEncounters } from "../src/campaign-encounter-review";
import { campaignLobby } from "../src/campaign-lobby";
import { loadAdventure } from "../src/prepared-adventure";
import { generateScenario } from "../src/scenario";
import { achieved, applyFollowUps, branchEffects } from "../src/story-director";
import { objectivePassage } from "../src/story-intent";
import { pendingBattlePuzzle } from "../src/story-progression";
import { bypassDecision, locksBoard, preparedMove } from "../src/story-puzzles";
import { emptyMemory, endingError, trackActions, victoryDecision } from "../src/story-state";

const [entry]=PREPARED_ADVENTURES;
const brief=NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:entry.hours,
  levelRange:{min:3,max:3},partyRange:{min:2,max:4}});

test("each published level and party size passes the engine review, including fixed-size tables",async()=>{
  for (const level of entry.levels) {
    const input={...brief,levelRange:{min:level,max:level}};
    const {plan}=await generateScenario(input);
    const reviewed=await reviewCampaignEncounters(plan);
    assert.deepEqual(reviewed.encounters,plan.encounters);
    for(let size=entry.minPlayers;size<=entry.maxPlayers;size++) {
      const fixed=await generateScenario({...input,partyRange:{min:size,max:size}});
      for(const [i,e] of plan.encounters.entries()) {
        assert.deepEqual(fixed.plan.encounters[i].monsterKeys,encounterMonsters(e,size));
        assert.deepEqual(fixed.plan.encounters[i].prep?.partyVariants,[]);
      }
    }
  }
  for (const change of [{preparedAdventure:"other"},{oneOffHours:3},{partyRange:{min:1,max:4}},
    {levelRange:{min:5,max:5}},{scenarioPrompt:"Replace the entire mystery"}])
    assert.equal(NewCampaignSchema.safeParse({...brief,...change}).success,false);
});

test("optional model choices can only select authored details and never mutate the definition",async()=>{
  const original=await loadAdventure(brief,async()=>assert.fail("unexpected model request"));
  const input={...brief,flavor:"A spooky winter market"};
  const changed=await loadAdventure(input,async prompt=>{
    assert.doesNotMatch(prompt,/crucible|petrification|monsterKeys|solution/);
    return {setting:1,mood:1};
  });
  assert.match(changed.worldIntroduction,/snow/);
  assert.match(changed.openingScene,/breath/);
  assert.deepEqual(changed.blueprint,original.blueprint);
  assert.deepEqual(changed.openingDecision,original.openingDecision);
  assert.deepEqual(await loadAdventure(input,async()=>{throw new Error("offline")}),original);
  assert.deepEqual(await loadAdventure(input,async()=>({setting:0,mood:0,solution:"replace"})),original);
  assert.deepEqual(await loadAdventure(brief),original);
});

test("each discovery branch has five reachable outcomes and only its own consequences fire",async()=>{
  const {plan}=await generateScenario(brief);
  for (const branch of plan.preparation!.branches!) {
    for (const path of ["success","failure","negotiation","delay","detour"] as const) {
      const memory=emptyMemory();
      const areaId=path==="negotiation" ? branch.requestAreas?.[0] ?? branch.areaId : branch.areaId;
      const view={areaId,location:plan.areas.find(a=>a.id===areaId)!.name,witnesses:["a","b"]};
      const text=branch.commands[path==="negotiation" ? 1 : 0];
      const round={actions:[{text,playerId:"a"}],results:[],party:true};
      const quote=path==="success" ? `Ada ${text.replace(/^\w+/,v=>v.toLowerCase()+"s")}.` : branch[path];
      if(path==="delay" || path==="detour")
        branchEffects(plan,memory,view,undefined,undefined,{minute:path==="delay"?branch.minutes:0,departed:true});
      else branchEffects(plan,memory,view,round,[{action:0,status:path==="failure"?"failure":"resolved",quote}]);
      assert.deepEqual(memory.branchResults,[{subject:branch.subject,outcome:path}]);
      for (const [route,{objective}] of plan.mainStory.climax!.routes!.entries()) {
        const next=structuredClone(memory);
        next.finale={route,condition:objective!.condition};
        for (const area of plan.areas) {
          applyFollowUps(plan,next,area.id);
          applyFollowUps(plan,next,area.id);
        }
        const expected=branch.followUps!.filter(f=>f.outcome===path && (!f.condition || f.condition===objective!.condition));
        assert.equal(expected.length,1);
        assert.deepEqual(next.ledger?.filter(l=>l.subject!==branch.subject).map(l=>l.quote),[expected[0].change]);
      }
    }
  }
});

test("every socket can be reset; a wrong commitment locks the board but leaves a priced exit",async()=>{
  const {plan}=await generateScenario(brief);
  const p=plan.preparation!.puzzles[0],area=p.areaId;
  assert.ok(pendingBattlePuzzle(plan,new Set())!==undefined);
  assert.equal(pendingBattlePuzzle(plan,new Set([0])),undefined);
  const price=bypassDecision(p,"Break the tempering tools","Ada")!;
  assert.equal(preparedMove(plan,area,"Break the tempering tools",new Set()),undefined);
  for (const [i,setting] of ["Test the left socket","Place the peg in the middle socket","Test the right socket"].entries()) {
    const move=preparedMove(plan,area,setting,new Set())!;
    const state={index:0,setting,completedSteps:move.steps?.length ?? 0};
    assert.ok(preparedMove(plan,area,"Lift the peg",new Set(),[state])?.reset);
    const result=preparedMove(plan,area,"Pull the handle",new Set(),[state])!;
    assert.equal(result.kind,i===1?"solved":"test");
    assert.equal(locksBoard(p,result),i!==1);
    if(i===1) continue;
    const locked=[{...state,locked:true}];
    assert.equal(preparedMove(plan,area,"Lift the peg",new Set(),locked),undefined);
    assert.equal(preparedMove(plan,area,price.suggestions[0],new Set(),locked)?.cost,p.mechanics!.bypassCost);
  }
});

test("leaving and losing require authority and cannot complete the quest",async()=>{
  const {play}=campaignLobby(brief,await generateScenario(brief));
  const evidence="The furnace continues to run as the market closes.";
  for(const status of ["abandoned","failed"] as const) {
    const authority=status==="failed" ? {defeat:true} : {host:"Leave the adventure"};
    assert.ok(endingError(play,play.progress!,["climax"],status,undefined,evidence,false));
    assert.equal(endingError(play,play.progress!,["climax"],status,undefined,evidence,false,authority),null);
    assert.ok(endingError(play,play.progress!,["climax"],"completed",0,evidence,false,authority));
  }
});

test("both paid and solved paths require battle and the selected outlet's own proof",async()=>{
  const generated=await generateScenario(brief),{plan}=generated;
  const climax=plan.mainStory.climax!,areaId=plan.encounters[climax.encounterIndex].areaId;
  const view={areaId,location:plan.areas.find(a=>a.id===areaId)!.name,witnesses:["a","b"]};
  for (const outcome of ["solved","bypassed"] as const) for(const [route,{objective}] of climax.routes!.entries()) {
    const {play}=campaignLobby(brief,generated),progress=play.progress!;
    progress.currentAreaId=areaId;
    const memory=emptyMemory();
    play.narrative=memory;
    memory.mechanisms=[{index:0,outcome,progress:outcome}];
    assert.equal(victoryDecision(plan,memory,["climax"],progress,false),undefined);
    const text=victoryDecision(plan,memory,["climax"],progress,true)!.suggestions[route];
    const quote=objectivePassage(text,objective!,"Ada")!;
    const round:SkillCheckRound={party:true,actions:[{text,actionId:"finish",playerId:"a"}],results:[]};
    const results=[{action:0,quote,status:"resolved" as const}];
    assert.equal(achieved(plan,view,round,results,undefined,false,["Ada"],0),undefined);
    memory.finale=achieved(plan,view,round,results,undefined,true,["Ada"],0);
    trackActions(memory,view.location,round,results,undefined,false,false,view.witnesses,["Ada"]);
    assert.equal(endingError(play,progress,["climax"],"completed",route,objective!.result,true),null);
    assert.ok(endingError(play,progress,["climax"],"completed",1-route,objective!.result,true));
  }
});
