import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlaySchema, NewCampaignSchema, PREPARED_ADVENTURES, encounterMonsters, type SkillCheckRound } from "@dnd/shared";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { localProposal } from "../src/story-local";
import { rosterView, unavailableCover } from "../src/story-roster";
import { storyAdjudication } from "../src/story-adjudication";
import { assessTurn, commitTurn } from "../src/story-replay";
import { reviewCampaignEncounters } from "../src/campaign-encounter-review";
import { campaignLobby } from "../src/campaign-lobby";
import { loadAdventure } from "../src/prepared-adventure";
import { generateScenario } from "../src/scenario";
import { achieved, applyFollowUps, branchEffects } from "../src/story-director";
import { objectivePassage } from "../src/story-intent";
import { pendingBattlePuzzle } from "../src/story-progression";
import { bypassDecision, locksBoard, preparedMove } from "../src/story-puzzles";
import { emptyMemory, endingError, preparedEnding, trackActions, victoryDecision } from "../src/story-state";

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

test("one or several players can inspect a covered feature with one witnessed finding", async()=>{
  const generated=await generateScenario(brief);
  const {plan}=generated;
  const area=plan.areas.find(a=>a.id==="guildhall")!;
  const inspection=area.observations!.find(o=>o.subjects.includes("loose cover"))!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!);
  const view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(brief,generated).play.progress!;
  progress.currentAreaId=area.id;
  for(const reverse of [true,false]) {
    const memory=emptyMemory();
    const labels=[inspection.commands![0],"Read the work tags"];
    if (reverse) labels.reverse();
    const actions=party.map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`seat-${i}`,text:labels[i]}));
    const round={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const proposal=localProposal({...round,area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(proposal?.kind==="decision");
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const saved=commitTurn(turn,true);
    for (const o of [inspection,area.observations!.find(o=>o.kind==="read")!])
      assert.deepEqual(saved.ledger?.find(l=>l.quote===o.finding)?.witnesses,witnesses);
  }
  for(const label of [...inspection.commands!,
    "Lift the loose cover beneath the rack and inspect the service channel",
    "Lift the loose cover beneath the cooling rack to inspect the service channel",
    "Lift the loose cover beneath the cooling rack and inspect what lies under it"]) for(const count of [1,2]) {
    const memory=emptyMemory();
    memory.actions=[{actionId:"earlier",playerId:witnesses[0],location:area.name,status:"partial",
      witnesses,intent:"Examine the artisan's injured hand and shattered cup",evidence:"The cup is missing."}];
    const actions=party.slice(0,count).map((h,i)=>({characterId:h.id,playerId:h.playerId!,
      actionId:`turn-${i}`,text:label+".",...(i===0 && {suggestionIndex:0,plannedCheck:null})}));
    const round={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const proposal=localProposal({...round,area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(proposal?.kind==="decision",label);
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
    const verdict=assessTurn(turn);
    assert.ok(verdict.accepted,JSON.stringify(verdict));
    const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(turn,true))))!;
    assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,count);
    assert.equal(saved.actions?.find(a=>a.actionId==="earlier")?.status,"partial");
    assert.deepEqual(saved.ledger?.filter(l=>l.quote===inspection.finding).map(l=>l.witnesses),[witnesses]);
    assert.equal(saved.custody?.length ?? 0,0);
  }
});

test("a bypass starts a confrontation without advertising the solve benefit",async()=>{
  const generated=await generateScenario(brief);
  const {plan}=generated;
  const index=plan.mainStory.climax!.encounterIndex;
  const area=plan.areas.find(a=>a.id===plan.encounters[index].areaId)!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!);
  const view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(brief,generated).play.progress!;
  progress.currentAreaId=area.id;
  const memory=emptyMemory();
  memory.mechanisms=[{index:0,completedSteps:0,outcome:"bypassed",witnesses,progress:"The tools break."}];
  const roster=()=>rosterView(plan,index,2,memory,witnesses);
  assert.doesNotMatch(roster().setup,/provides cover/);
  assert.match(roster().approach!.leverage,/buried in debris/);
  assert.doesNotMatch(roster().approach!.leverage,/Solving/);
  const turn=()=>storyAdjudication({plan,memory,party,progress,view,stages:[],victory:false,allowInspection:true});
  assert.match(turn().assess("A rush risks falling glass, but the broad bench offers cover.",{}).error!,/cover/);
  assert.equal(turn().assess("You cannot take cover behind the bench. The bench offers no usable cover.",{}).error,null);
  const ask=()=>turn().decision({playerId:null,question:"How will you approach?",suggestions:["Take cover behind the broad bench","Step back"]},
    {text:"The guardians move.",previous:"",guide:true,clarify:true});
  assert.equal(ask().ok,false);
  memory.mechanisms[0].outcome="solved";
  assert.match(roster().setup,/provides cover/);
  assert.doesNotMatch(roster().approach!.leverage,/buried in debris/);
  assert.equal(ask().ok,true);
  memory.mechanisms[0].witnesses=witnesses.slice(0,1);
  assert.equal(roster().approach?.progress,undefined);
  assert.equal(ask().ok,false);
  plan.encounters[index].setup="The stone parapet offers cover only if the lock is solved.";
  assert.ok(unavailableCover(plan,area.id,memory,witnesses,"The parapet provides good cover."));
  assert.ok(!unavailableCover(plan,area.id,memory,witnesses,"The oak tree offers cover."));
});

test("a free reset and new preview remain one reversible operation, with no implied commitment",async()=>{
  const {plan}=await generateScenario(brief);
  const p=plan.preparation!.puzzles[0];
  const state={index:0,setting:"Test the left socket",completedSteps:0};
  const move=(text:string)=>preparedMove(plan,p.areaId,text,new Set(),[state]);
  const expected=move("Lift the peg and place it in the middle socket");
  assert.equal(expected?.reposition,"lift");
  assert.equal(expected?.kind,"progress");
  for(const text of ["Lift the peg, place it in the middle socket, and inspect the preview light.",
    "Lift the peg, place it in the middle socket, and observe the glass strip without pulling the handle.",
    "Lift the peg, place it in the middle socket, and inspect the glass-strip preview.",
    "Lift the peg, then place it in the middle socket to preview its light on the glass strip."]) {
    assert.deepEqual(move(text),expected);
    assert.equal(preparedMove(plan,p.areaId,text,new Set()),undefined);
    assert.equal(preparedMove(plan,p.areaId,text,new Set(),[{...state,locked:true}]),undefined);
    assert.equal(move(text.slice(0,-1)+" if safe."),undefined);
  }
  assert.equal(move("Lift the peg, place it in the middle socket, and inspect the furnace."),undefined);
  assert.equal(move("Pull the handle and inspect the glass-strip preview."),undefined);
  assert.equal(move("Place the peg in the left socket and read the preview light on the glass strip.")?.reposition,"keep");
  assert.equal(preparedMove(plan,p.areaId,"Examine the control station and place the peg in the left socket to preview its light.",new Set())?.inspected,true);
});

test("observations cannot overwrite a saved socket or hide a contradictory second light",async()=>{
  const generated=await generateScenario(brief);
  const {plan}=generated;
  const areaId=plan.preparation!.puzzles[0].areaId;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!);
  const view={areaId,location:plan.areas.find(a=>a.id===areaId)!.name,witnesses};
  const progress=campaignLobby(brief,generated).play.progress!;
  progress.currentAreaId=areaId;
  const memory=emptyMemory();
  memory.mechanisms=[{index:0,completedSteps:0,setting:"Test the left socket",progress:"A blue line appears while the peg rests there.",witnesses}];
  const check=(text:string)=>storyAdjudication({plan,memory,party,progress,view,stages:[],victory:false,allowInspection:true}).assess(text,{}).error;
  assert.match(check("The peg rests in the middle socket.")!,/peg position/);
  assert.match(check("The glass strip shows a blue line and an amber line.")!,/readout/);
  assert.match(check("On the glass strip a blue line is absent, and an amber line is visible.")!,/readout/);
  assert.equal(check("The glass strip shows a blue line, not an amber line."),null);
  assert.equal(check("What if the peg rests in the middle socket?"),null);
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
    const closing=preparedEnding(play,progress,["climax"],true,view.witnesses);
    if (outcome==="bypassed") assert.equal(closing,undefined);
    else {
      assert.match(closing!.epilogue,/Alden/);
      assert.match(closing!.epilogue,route===0 ? /unsafe/ : /remain stone/);
      memory.relationships=[{npc:plan.npcs.findIndex(n=>n.name==="Alden Hollis"),facet:"location",witnesses:view.witnesses,quote:"Alden has left the district."}];
      assert.equal(preparedEnding(play,progress,["climax"],true,view.witnesses),undefined);
    }
  }
});
