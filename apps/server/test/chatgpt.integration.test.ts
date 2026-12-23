import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { EventSourceParserStream } from "eventsource-parser/stream";
import { z } from "zod";
import { CAMPAIGN_CREATION_STREAM, CampaignPlanSchema, RULESET, ScenarioSchema, type CampaignCreationEvent, type Character, type SessionResponse, type TableEvent, type TableState } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { sceneBlueprint, turnBrief } from "../src/turn-brief";
import { checkStoryUpdate, recallScene, rememberScene, uncoveredActions } from "../src/story-memory";
import { checkDisposition, decisionKey, emptyMemory, endingError, pendingJourney, trackActions, withdrawIntent } from "../src/story-state";
import { inspectionProof } from "../src/story-round";
import { compileKeyBank } from "../src/story-key-bank";
import { benefitError, challengeId, recordedOutcomes, saveBenefits } from "../src/story-benefits";
import { achieved } from "../src/story-director";
import { preparedMove } from "../src/story-puzzles";
import { draftNarration, spokenNames, storyNarration } from "../src/story-narration";

const directory = mkdtempSync(path.join(tmpdir(), "lorekeeper-chatgpt-"));
process.env.DM_MODE = "chatgpt";
process.env.OPENAI_API_KEY = "";
process.env.SCENE_IMAGE_AUTO_GENERATE = "true";
process.env.SCENE_IMAGE_LOCAL_URL = "";
process.env.CHATGPT_MODEL = "";
process.env.LOREKEEPER_NO_LISTEN = "1";
process.env.LOG_LEVEL = "silent";
process.env.DB_PATH = path.join(tmpdir(), `lorekeeper-chatgpt-${randomUUID()}.db`);
process.env.LOCALAPPDATA = directory;
process.env.PORT = "8787";
const { app } = await import("../src/index");
const { getCampaignPlay, saveCampaignPlay, insertMessage, wonStoryClimax } = await import("../src/db");
const { env } = await import("../src/env");
after(async () => {
  await app.close();
  rmSync(directory, { recursive: true, force: true });
});

const local = { host: "127.0.0.1:8787", origin: "http://127.0.0.1:8787" };
const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const clientId = "oaiapp_lorekeeper_test";
const ferryOutcome = "You lean into the mist. You find the missing rope on the ferry.";
const ropeDiscovery = "The frayed end of the rope shows that someone cut it.";
const bellEnding = "You free the bell. The bell rings. The surge recedes below the town's doorsteps.";
const combatAftermath = "The older woman lowers her basket. She looks from your sword to the rope pulling tight.";
const combatOpening = [
  "The mooring rope groans, and a ripple runs through the planks under your boots. At the sight of your sword, the older woman draws her basket against her chest.",
  "She takes a step back. Her heel catches on the raised edge of the wharf, and her eyes flick to the water below.",
];
const bellEpilogue = "The next morning, Mara opens the inn and sets her lamp on the sill. For the first time in days, the ferrymen come in with dry boots.";
const brief = {
  name: "First test", setting: "A flooded village", tone: "Hopeful",
  premise: "Secret: the ferryman cut the rope to keep the bell submerged.",
  length: "one-off", oneOffHours: 3, partyRange: { min: 2, max: 2 },
  storyLanguage: "youth",
} as const;

function events(...items: object[]) {
  return new Response(items.map((item) => `data: ${JSON.stringify(item)}\r\n\r\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

test("direct first aid stages one Medicine roll and only its success stabilizes the named patient",async()=>{
  const {runDmTurn}=await import("../src/dm");
  const {buildTools}=await import("../src/tools");
  const {benchmarkParty}=await import("../src/combat-benchmark-party");
  const {stabilizationTarget,recordedStabilization,heroStatus,rescueDecision}=await import("../src/story-benefits");
  const scenario=mockScenario(brief);
  const plan=CampaignPlanSchema.parse({...scenario.blueprint,...brief,ruleset:RULESET});
  const [medic,ally]=benchmarkParty(2,3,["fighter","rogue"]);
  medic.name="Dax";
  const patient={...ally,name:"Ada",hp:0,life:{status:"dying" as const,successes:1,failures:2}};
  const party=[medic,patient];
  const players=party.map(({playerId,campaignId,name,id,createdAt})=>
    ({id:playerId!,campaignId,name,characterId:id,createdAt,role:"player" as const}));
  const context={party,players,actor:players[0],actingCharacter:medic,combat:null,
    campaign:{...brief,id:medic.campaignId,joinCode:"LOCAL",summary:scenario.quest,createdAt:medic.createdAt,updatedAt:medic.createdAt},
    saveCharacter:()=>assert.fail(),saveCombat:()=>assert.fail(),appendSummary:()=>assert.fail()};
  const action={playerId:medic.playerId!,characterId:medic.id,text:"Try to stabilize Ada again."};
  const audience=players.map(p=>p.id);
  const rescue=rescueDecision(party,audience)!;
  assert.deepEqual(rescue.responders,[medic.playerId]);
  assert.equal(rescue.suggestions[0],"Stabilize Ada");
  assert.equal(rescueDecision(party,[action.playerId]),undefined);
  const checks:{skill:string;dc:number}[]=[];
  const tools=buildTools(context,()=>assert.fail(),true,{stageSkillCheck(id,check){
    assert.equal(id,medic.id);
    checks.push(check);
    return null;
  }});
  await runDmTurn({context,history:[],plan,tools,localCheck:true,skillActions:[action],memory:emptyMemory(),
    onEvent:()=>assert.fail("Wait for the roll"),onRequest:()=>assert.fail("Stage first aid locally")});
  assert.equal(checks.length,1);
  const target=stabilizationTarget(party,action);
  assert.equal(target,patient);
  assert.equal(stabilizationTarget(party,action,[action.playerId]),undefined);
  assert.equal(stabilizationTarget(party,{...action,text:"Ask someone to stabilize Ada."}),undefined);
  const requests=["Stabilize Ada with first aid.","Give Ada first aid.","Give first aid to Ada.",
    "Administer first aid to stabilize Ada.", "Stabilize Ada immediately.", "Tend to Ada and stabilize her.",
    "Stabilize Ada with immediate first aid.", "Stabilize Ada and administer first aid.",
    "Dax administers first aid to Ada.", "Dax completes first aid for Ada.", "Complete first aid on Ada.",
    "Make the first-aid check for Ada.", "Roll the first-aid check for Ada.",
    "Try first aid to stabilize Ada.", "Use first aid on Ada.",
    "Stabilize Ada using first aid.", "Stabilize Ada using immediate first-aid.",
    "Apply pressure to Ada’s wounds.", "Give Ada immediate first aid to stabilize her breathing.",
    "Stabilize Ada and choose the river path."];
  for(const text of requests) {
    assert.equal(stabilizationTarget(party,{...action,text}),patient);
    await runDmTurn({context,history:[],plan,tools,localCheck:true,skillActions:[{...action,text}],memory:emptyMemory(),
      onEvent:()=>assert.fail("Wait for the roll"),onRequest:()=>assert.fail("Stage first aid locally")});
  }
  assert.deepEqual(checks.map(c=>[c.skill,c.dc]),Array(requests.length+1).fill(["medicine",10]));
  for(const text of ["Give Ada the first aid kit.","Stabilize Ada using first aid supplies.","Stabilize Ada if safe.","Stabilize Ada and take her sword.",
      "Stabilize Ada and choose the river path if safe.","Ask the guard to stabilize Ada.",
      "Cora administers first aid to Ada.","Dax administers first aid to Ada if safe.",
      "Dax administers first aid to Ada and Ben.", "Examine Ada for wounds.","Apply pressure to the gate."])
    assert.equal(stabilizationTarget(party,{...action,text}),undefined);
  assert.equal(recordedStabilization(target,checks[0],false),undefined);
  assert.equal(recordedStabilization(target,{skill:"perception",dc:10},true),undefined);
  const saved=JSON.parse(JSON.stringify(recordedStabilization(target,checks[0],true)));
  assert.equal(heroStatus(saved),"stable");
  assert.equal(rescueDecision([medic,saved],audience),undefined);
  assert.equal(saved.hp,0);
  assert.equal(stabilizationTarget([medic,saved],action),undefined);
});

test("a prepared inspection and eligible post-battle command open validated decisions without a provider", async () => {
  const { runDmTurn } = await import("../src/dm");
  const { buildTools } = await import("../src/tools");
  const { benchmarkParty } = await import("../src/combat-benchmark-party");
  const scenario = mockScenario(brief);
  const plan = CampaignPlanSchema.parse({ ...scenario.blueprint, ...brief, ruleset: RULESET });
  const party = benchmarkParty(2, 3, ["fighter", "rogue"]);
  const [hero] = party;
  const players = party.map(({ playerId, campaignId, name, id, createdAt }) =>
    ({ id: playerId!, campaignId, name, characterId: id, createdAt, role: "player" as const }));
  const context = { party, players, actor: players[0], actingCharacter: null, combat: null,
    campaign: { ...brief, id: hero.campaignId, joinCode: "LOCAL", summary: scenario.quest,
      createdAt: hero.createdAt, updatedAt: hero.createdAt },
    saveCharacter: () => assert.fail(), saveCombat: () => assert.fail(), appendSummary: () => assert.fail() };
  const actions = [{ playerId: players[0].id, characterId: hero.id, text: "Inspect the painted lamp" }];
  const view = { areaId: "inn", location: "Drowned Lantern", witnesses: players.map(p => p.id) };
  let draft = "", prompts = 0;
  let memory = emptyMemory();
  const stagedActors:string[]=[];
  {
    const {NewCampaignSchema}=await import("@dnd/shared");
    const {generateScenario}=await import("../src/scenario");
    const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-missing-christmas-star",
      oneOffHours:1,storyLanguage:"children",levelRange:{min:3,max:3}}));
    const area=plan.areas.find(a=>a.id==="trail")!;
    const memory=emptyMemory();
    memory.actions=[{actionId:"earlier",playerId:players[1].id,location:area.name,witnesses:[players[1].id],
      intent:"Examine the brass feather",status:"resolved",evidence:"The brass feather feels cold as ice."}];
    const actions=[{playerId:players[0].id,characterId:hero.id,actionId:"follow-up",text:"Look more closely at the brass feather",
      plannedCheck:{skill:"investigation" as const,dc:12,reason:"Find out how the feather was made."}}];
    let spoken="",decisions=0;
    const tools=buildTools(context,(_,__,update)=>{
      decisions++;
      assert.equal(update?.outcomes?.[0].status,"success");
      assert.match(update?.fact??"",/hinge/);
      assert.ok(spoken.includes(update!.fact!));
      return null;
    },true,{storyMemory:true,outgoingProse:()=>spoken});
    await runDmTurn({context,history:[],plan,tools,memory,localCheck:true,skillActions:actions,
      recordedChecks:[{playerId:players[0].id,skill:"investigation",summary:"Investigation 17",success:true,challengeId:null}],
      progress:{currentAreaId:area.id,quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
      onRequest:()=>assert.fail("The successful follow-up has a prepared finding"),onEvent:e=>{if(e.type==="text") spoken+=e.value;}});
    assert.equal(decisions,1);
    assert.doesNotMatch(spoken,/moonlight|cold as ice/);
  }
  {
    const single={...brief,oneOffHours:1 as const};
    const shared=CampaignPlanSchema.parse({...mockScenario(single).blueprint,...single,ruleset:RULESET});
    const task=shared.mainStory.milestones[0].skillChallenges![0];
    Object.assign(task,{areaId:"inn",commands:["Examine the frame"],
      success:"The frame bears fresh scratches around the latch.",setback:"The fog obscures the scratches."});
    const actions=party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`a-${i}`,
      text:i ? "Read the landing sign" : "Examine the frame",plannedCheck:i ? null : task.check}));
    const results=[{playerId:actions[0].playerId,skill:task.check.skill,summary:"Passed",success:true,challengeId:"check:0:0"}];
    const round={actions,results,party:true};
    const memory=emptyMemory();
    trackActions(memory,view.location,round,undefined,undefined,false,false,view.witnesses);
    let spoken="",decisions=0;
    const tools=buildTools(context,(_,__,update)=>{
      decisions++;
      const evidence=inspectionProof(shared,view,memory,round,party);
      assert.equal(checkDisposition(round,update?.outcomes),null);
      assert.equal(checkStoryUpdate(update!,spoken,shared,memory,view,[],party,actions.map(a=>a.text),view.witnesses,evidence),null);
      assert.deepEqual(uncoveredActions(actions,party,spoken,update,memory,evidence),[]);
      return null;
    },true,{storyMemory:true,outgoingProse:()=>spoken});
    await runDmTurn({context,history:[],plan:shared,tools,memory,localCheck:true,skillActions:actions,recordedChecks:results,
      progress:{currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
      onRequest:()=>assert.fail("Both results were already determined"),onEvent:e=>{if(e.type==="text") spoken+=e.value;}});
    assert.equal(decisions,1);
    assert.match(spoken,/fresh scratches/);
    assert.match(spoken,/Upper steps/);
  }
  const checks=buildTools(context,()=>assert.fail("Premature decision"),true,{
    stageSkillCheck(id,check) {
      assert.equal(check.dc,13);
      stagedActors.push(id);
      return null;
    }
  });
  {
    const shared=structuredClone(plan);
    const task=shared.mainStory.milestones[0].skillChallenges![0];
    const plannedCheck={skill:"investigation" as const,dc:13,reason:"Compare the carved seals."};
    const text="Compare the carved seals on the box and lid.";
    Object.assign(task,{areaId:"inn",trigger:"The box and lid bear the same carved seals.",
      commands:["Compare the carved seals"],check:plannedCheck});
    const pair=party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`seal-${i}`,text,plannedCheck}));
    const challenge=challengeId(shared,"inn",text,plannedCheck);
    assert.ok(challenge);
    const first={playerId:pair[0].playerId,skill:plannedCheck.skill,summary:"Passed",success:true,challengeId:challenge};
    for (const recordedChecks of [[],[first]]) {
      const memory=emptyMemory();
      memory.mechanisms=[{index:0,outcome:"solved",progress:"The lamp is lit."}];
      trackActions(memory,view.location,{actions:pair,party:true,results:recordedChecks},undefined,undefined,false,false,view.witnesses);
      await runDmTurn({context,history:[],plan:shared,tools:checks,localCheck:true,skillActions:pair,recordedChecks,memory,
        progress:{currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
        onRequest:()=>assert.fail("Prepared comparison should stage locally"),onEvent:()=>assert.fail("Missing roll")});
    }
    assert.deepEqual(stagedActors,party.map(h=>h.id));
  }
  {
    const shared=structuredClone(plan);
    const task=shared.mainStory.milestones[0].skillChallenges![0];
    const plannedCheck={skill:"investigation" as const,dc:13,reason:"Trace the altered channel."};
    Object.assign(task,{areaId:"inn",trigger:"A new seal covers the channel.",commands:["Examine the seal","Trace the channel"],
      check:plannedCheck,success:"You follow the seal's marks to a side gate.",setback:"The dust obscures the marks."});
    const text="Examine the new seal and trace the channel.";
    const id=challengeId(shared,"inn",text,plannedCheck);
    assert.ok(id);
    for (const other of ["old seal","new seal if safe","new seal and open the gate"])
      assert.equal(challengeId(shared,"inn",text.replace("new seal",other),plannedCheck),null);
    assert.equal(challengeId(shared,"inn",text.replace("channel","pipe"),plannedCheck),null);
    const actions=party.map(h=>({playerId:h.playerId!,characterId:h.id,text,plannedCheck}));
    const progress={currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
    for (const success of [true,false]) {
      const results=actions.map(({playerId})=>({playerId,skill:plannedCheck.skill,challengeId:id,success,summary:"Check"}));
      const args={context,history:[],plan:shared,localCheck:true,skillActions:actions,progress,
        memory:{...emptyMemory(),mechanisms:[{index:0,outcome:"solved" as const,progress:"The lamp is lit."}]},
        onRequest:()=>assert.fail("The prepared inspection needs no provider")};
      stagedActors.length=0;
      for (const recordedChecks of [[],results.slice(0,1)])
        await runDmTurn({...args,tools:checks,recordedChecks,onEvent:()=>assert.fail("Missing roll")});
      assert.deepEqual(stagedActors,party.map(h=>h.id));
      let spoken="";
      const tools=buildTools(context,(_,__,update)=>{
        assert.equal(checkDisposition({actions,results,party:true},update?.outcomes),null);
        assert.equal(checkStoryUpdate(update!,spoken,shared,args.memory,view,[],party,[text,text],view.witnesses),null);
        assert.deepEqual(uncoveredActions(actions,party,spoken,update),[]);
        return null;
      },true,{storyMemory:true,outgoingProse:()=>spoken});
      const response=await runDmTurn({...args,tools,recordedChecks:results,onEvent:e=>{if(e.type==="text") spoken+=e.value;}});
      assert.equal(response.promptRejected,false);
      assert.equal(spoken.split(success ? task.success : task.setback).length,2);
    }
  }
  for (const text of ["Look for a way up to the roof.","Examine the scratches at the doorway and latch.",
    "Steady the water barrel before it tips.","Reassure the courier and ask her to reconsider whether the cart departed."]) {
    stagedActors.length=0;
    const searches=party.map(h=>({playerId:h.playerId!,characterId:h.id,text,
      plannedCheck:{skill:text.startsWith("Reassure") ? "persuasion" as const : "perception" as const,dc:13,reason:text}}));
    for (const recordedChecks of [[],[{playerId:players[0].id,skill:searches[0].plannedCheck.skill,success:false,summary:"Check failed."}]]) {
      await runDmTurn({context,history:[],plan,tools:checks,localCheck:true,skillActions:searches,recordedChecks,
        memory:{...memory,mechanisms:[{index:0,outcome:"solved",progress:"The lamp is lit."}]},
        progress:{currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
        onRequest:()=>assert.fail("Offered checks should stage locally"),onEvent:()=>assert.fail("Do not narrate before both rolls")});
    }
    assert.deepEqual(stagedActors,party.map(h=>h.id));
  }
  {
    stagedActors.length=0;
    const text="Offer both groups a hand with their lines without taking sides.";
    const plannedCheck={skill:"persuasion" as const,dc:13,reason:"Offer neutral assistance."};
    const pair=party.map(h=>({playerId:h.playerId!,characterId:h.id,text,plannedCheck}));
    await runDmTurn({context,history:[],plan,tools:checks,localCheck:true,skillActions:pair,
      recordedChecks:[{playerId:pair[0].playerId,skill:plannedCheck.skill,success:true,summary:"Passed"}],
      memory:{...memory,mechanisms:[{index:0,outcome:"solved",progress:"The lamp is lit."}]},
      progress:{currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
      onRequest:()=>assert.fail("Do not re-adjudicate an identical pending check"),onEvent:()=>assert.fail("Still missing a roll")});
    assert.deepEqual(stagedActors,[party[1].id]);
  }
  {
    const shared=structuredClone(plan);
    const area=shared.areas.find(a=>a.id==="inn")!;
    area.geography={objects:"Sacks, blue loom, stools.",entry:"Door",distances:"Near",elevation:"Flat",sight:"Clear",concealed:"None",hazards:"None"};
    Object.assign(shared.npcs[0],{areaId:"inn",name:"Nia Vale",role:"Weaver"});
    const task=shared.mainStory.milestones[0].skillChallenges![0];
    Object.assign(task,{areaId:"inn",trigger:"Nia struggles with the loom.",commands:["Steady the loom"],
      success:"The loom settles upright. Nia offers a spool of thread.",setback:"The frame slips and the thread snaps."});
    const text="Help Nia steady the blue loom.";
    const id=challengeId(shared,"inn",text,task.check);
    assert.ok(id);
    for (const other of ["Help Ivo steady the blue loom.","Help Nia steady the red loom.","Help Nia steady the blue loom if safe."])
      assert.equal(challengeId(shared,"inn",other,task.check),null);
    area.geography.objects+=" Red loom.";
    assert.equal(challengeId(shared,"inn",text,task.check),null);
    area.geography.objects="Sacks, blue loom, stools.";
    const actions=party.map(h=>({playerId:h.playerId!,characterId:h.id,text,plannedCheck:task.check}));
    for (const success of [true,false]) {
      const results:import("@dnd/shared").SkillCheckRound["results"]=actions.map(({playerId})=>({
        playerId,skill:task.check.skill,challengeId:id,success,summary:"Check"})).reverse();
      const round={actions,results,party:true};
      const memory=emptyMemory();
      let spoken="";
      const tools=buildTools(context,(_,__,update)=>{
        assert.equal(checkDisposition(round,update?.outcomes),null);
        assert.equal(benefitError(shared,"inn",round,update?.outcomes),undefined);
        assert.deepEqual(uncoveredActions(actions,party,spoken,update),[]);
        assert.equal(checkStoryUpdate(update!,spoken,shared,memory,view,[],party,[text,text],view.witnesses),null);
        saveBenefits(shared,memory,"inn",round,view.witnesses,update?.outcomes);
        return null;
      },true,{storyMemory:true,outgoingProse:()=>spoken});
      const response=await runDmTurn({context,history:[],plan:shared,tools,memory,localCheck:true,skillActions:actions,recordedChecks:results,
        progress:{currentAreaId:"inn",quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
        onRequest:()=>assert.fail("Joint checks should resolve locally"),onEvent:e=>{if(e.type==="text") spoken+=e.value;}});
      assert.equal(response.promptRejected,false);
      assert.equal(spoken.split(success ? task.success : task.setback).length,2);
      assert.equal(memory.benefits?.length ?? 0,success?1:0);
      results[0].success=!success;
      assert.equal(recordedOutcomes(shared,"inn",round,party.map(h=>h.name)),undefined);
      if (!success) {
        for (const setback of ["The frame rattles.","Dust scatters across the floor; Nia offers a cloth."]) {
          task.setback=setback;
          const mixed=recordedOutcomes(shared,"inn",round,party.map(h=>h.name))!;
          assert.deepEqual(mixed.outcomes.map(o=>o.status),["failure","success"]);
          assert.ok(mixed.outcomes.every(o=>!o.together));
          assert.equal(checkDisposition(round,mixed.outcomes),null);
          assert.equal(benefitError(shared,"inn",round,mixed.outcomes),undefined);
          const draft=mixed.outcomes.map(o=>o.quote).join("\n\n");
          assert.deepEqual(uncoveredActions(actions,party,draft,mixed),[]);
          assert.equal(checkStoryUpdate(mixed,draft,shared,memory,view,[],party,[text,text],view.witnesses),null);
          assert.equal(recordedOutcomes(shared,"inn",{...round,actions:[...actions].reverse()},party.map(h=>h.name).reverse()),undefined);
        }
      }
    }
  }
  const tools = buildTools(context, (input, _, update) => {
    prompts++;
    assert.deepEqual(input.suggestionChecks, [null, null]);
    assert.deepEqual(uncoveredActions(actions, party, draft, update), []);
    const error = checkStoryUpdate(update!, draft, plan, memory, view, [], party, actions.map(a => a.text),actions.map(a => a.playerId));
    if (!error && update?.puzzle) memory = rememberScene(memory,view,draft,update,[],plan);
    return error;
  }, true, { storyMemory: true, outgoingProse: () => draft });
  const result = await runDmTurn({ context, history: [], plan, tools, localCheck: true, skillActions: actions,
    progress: { currentAreaId: "inn", quests: [], revision: 1, areas: [], paths: [], elapsedMinutes: 0, exploration: [] },
    onRequest: () => assert.fail("Unexpected provider request"),
    onEvent: e => { if (e.type === "text") draft += e.value; } });
  assert.equal(prompts, 1);
  assert.equal(result.promptRejected, false);
  assert.match(result.text, /painted panes/);
  draft = "";
  actions[0].text = "Pull the emergency lever";
  view.areaId = "bell";
  view.location = plan.areas.find(a => a.id === view.areaId)!.name;
  const aftermath = await runDmTurn({context,history:[],plan,tools,localCheck:true,skillActions:actions,battleWon:true,
    progress:{currentAreaId:"bell",quests:[],revision:2,areas:[],paths:[],elapsedMinutes:10,exploration:[],storyStages:["climax"]},
    onRequest:() => assert.fail("Unexpected provider request"),
    onEvent:e => { if (e.type === "text") draft += e.value; }});
  assert.equal(prompts,2);
  assert.equal(aftermath.promptRejected,false);
  assert.match(aftermath.text,/pulls the emergency lever\. The surge floods the mill yard instead\./);
  const shared = plan.mainStory.climax!.routes![0].objective!;
  shared.commands = ["Share the light","Set the shutter for both"];
  shared.result = "Light runs down both channels.";
  shared.explanation = "Set the shutter to both channels; this restores village and garden light.";
  for (const text of ["Set the shutter to share the light between both channels.","Set the shutter to Share the light.",
    "Set the shutter to share the light between the village and garden.","Set the shutter to both channels, sharing the light."]) {
    draft = "";
    actions[0].text = text;
    const result = await runDmTurn({context,history:[],plan,tools,localCheck:true,skillActions:actions,battleWon:true,
      progress:{currentAreaId:"bell",quests:[],revision:2,areas:[],paths:[],elapsedMinutes:10,exploration:[],storyStages:["climax"]},
      onRequest:()=>assert.fail("Unexpected provider request"),
      onEvent:e=>{if(e.type==="text") draft+=e.value;}});
    assert.equal(result.promptRejected,false);
    assert.match(draft,/sets the shutter for both\. Light runs down both channels\./);
    const round = {actions,party:true,results:[]};
    const outcomes = [{action:0,status:"resolved" as const,quote:draft}];
    assert.equal(achieved(plan,view,round,outcomes,undefined,true,[hero.name])?.route,0);
    assert.equal(achieved(plan,view,round,outcomes,undefined,false,[hero.name]),undefined);
    assert.equal(achieved(plan,view,{...round,actions:[{...actions[0],text:`Do not ${text}`}]},outcomes,undefined,true,[hero.name]),undefined);
    assert.equal(achieved(plan,view,{...round,actions:[{...actions[0],text:"Set the shutter to both channels, sharing the light if Ben agrees."}]},outcomes,undefined,true,[hero.name]),undefined);
    assert.equal(achieved(plan,view,{...round,actions:[{...actions[0],text:"Set the shutter to share the light between the village and waste."}]},outcomes,undefined,true,[hero.name]),undefined);
  }
  const puzzle = plan.preparation!.puzzles[0];
  const tune=compileKeyBank({areaId:view.areaId,title:"The exchange",device:"echoes",
    target:"water",other:"wind",third:"fire",purpose:"open the sluice",result:"The sluice opens.",
    bypass:"Cut the chain",cost:"The chain falls into the stream."});
  plan.preparation!.puzzles=[tune];
  const [first,last]=tune.mechanics.steps!;
  const pitch=first.split(" ")[2];
  const board=compileKeyBank({areaId:view.areaId,title:"The Water Peg",device:"sockets",sources:"correspondence",
    target:"water",other:"wind",third:"fire",purpose:"open the sluice",result:"The sluice opens.",
    bypass:"Cut the chain",cost:"The chain falls into the stream."});
  const keys=compileKeyBank({areaId:view.areaId,title:"The spring station",
    target:"reed",other:"stone",third:"flame",purpose:"unlock the door",result:"The door opens.",
    bypass:"Cut the cord",cost:"The cord snaps."});
  plan.preparation!.puzzles=[keys,board];
  for (const [text,expected] of [["Examine the controls",undefined],["Inspect the spring keys",0],["Inspect the sockets and handle",1]] as const) {
    actions[0].text=text;
    draft="";
    memory=emptyMemory();
    const response=await runDmTurn({context,history:[],plan,tools,memory,localCheck:true,skillActions:actions,
      progress:{currentAreaId:view.areaId,quests:[],revision:3,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
      onRequest:()=>assert.fail(`Unexpected provider request: ${text}`),
      onEvent:e=>{if(e.type==="text") draft+=e.value;}});
    assert.equal(response.promptRejected,false,text);
    assert.equal(memory.puzzles[0]?.index,expected);
    if (expected===undefined) {
      assert.match(draft,/spring keys.*sockets and a handle/);
      assert.doesNotMatch(draft,/left|middle|right|reed|water/);
    }
  }
  for (const text of ["Examine the controls","Read the letter","Place the peg in the middle socket and inspect the glass strip's light.",
    "Place the Water Peg in the middle socket and inspect the glass-strip preview.",
    "Place the peg in the right socket to preview its light on the glass strip.",
    "Place the peg in the left socket and inspect the glass-strip preview."]) {
    plan.preparation!.puzzles=text==="Examine the controls" ? [board] : [tune,board];
    actions[0].text=text;
    draft="";
    memory=emptyMemory();
    const response=await runDmTurn({context,history:[],plan,tools,memory,localCheck:true,skillActions:actions,
      preparedTest:preparedMove(plan,view.areaId,text,new Set(),memory.mechanisms),
      progress:{currentAreaId:view.areaId,quests:[],revision:3,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
      onRequest:()=>assert.fail(`Unexpected provider request: ${text}`),
      onEvent:e=>{if(e.type==="text") draft+=e.value;}});
    assert.equal(response.promptRejected,false,text);
    if(text==="Read the letter") {
      assert.match(response.text,/The letter says/);
      assert.doesNotMatch(response.text,/open the sluice|Place the peg|The reply says/);
    } else assert.ok(response.text.includes(board.mechanics.orientation!));
    assert.ok(!response.text.includes(tune.mechanics.orientation!));
    assert.equal(memory.puzzles[0].index,plan.preparation!.puzzles.indexOf(board));
    assert.equal(memory.mechanisms?.some(m=>m.outcome || m.locked) ?? false,false);
  }
  memory=emptyMemory();
  plan.preparation!.puzzles=[tune];
  memory.puzzles=[{index:0,witnesses:view.witnesses,attempts:[],clues:[tune.clues.split(". ")[0]+"."]}];
  let previous="";
  const musicTools=buildTools(context,(input,_,update)=>{
    if(!previous) assert.equal(input.suggestions[0],"Read the diary");
    assert.notEqual(decisionKey(input.question),previous);
    previous=decisionKey(input.question);
    assert.deepEqual(uncoveredActions(actions,party,draft,update),[]);
    assert.equal(checkStoryUpdate(update!,draft,plan,memory,view,[],party,[actions[0].text],[actions[0].playerId]),null);
    memory=JSON.parse(JSON.stringify(rememberScene(memory,view,draft,update!,[],plan)));
    return null;
  },true,{storyMemory:true,outgoingProse:()=>draft});
  for (const [text,steps] of [[`Test the ${pitch} note on the bell.`,0],[`Ring the ${pitch} note on the bell.`,1],
    ["Test the middle gong softly.",1],[`${last} firmly for the final call.`,2]] as const) {
    actions[0].text=text;
    draft="";
    const result=await runDmTurn({context,history:[],plan,tools:musicTools,memory,localCheck:true,skillActions:actions,
      preparedTest:preparedMove(plan,view.areaId,text,new Set(),memory.mechanisms),
      progress:{currentAreaId:view.areaId,quests:[],revision:3,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
      onRequest:()=>assert.fail(`Unexpected provider request: ${text}`),
      onEvent:e=>{if(e.type==="text") draft+=e.value;}});
    assert.equal(result.promptRejected,false,text);
    assert.equal(memory.mechanisms?.[0]?.completedSteps ?? 0,steps);
  }
  assert.equal(memory.mechanisms?.[0].outcome,"solved");
  memory=emptyMemory();
  plan.preparation!.puzzles = [puzzle];
  puzzle.title = "The Practice Shutter";
  puzzle.areaId = "bell";
  puzzle.mechanics!.orientation = "A loose peg fits any of the three sockets. Pull the handle to show the channel on the glass strip.";
  puzzle.mechanics!.partialFeedback = "The middle socket gives a green preview; lifting the peg preserves all clues.";
  puzzle.mechanics!.rule = "The peg previews its channel's color. A wrong commitment opens the demonstration for that channel. Reset freely.";
  puzzle.clues = "The ledger says the three sockets serve the village, garden, and waste channels, one each, but does not assign individual sockets. All facts are available without a roll.";
  puzzle.mechanics!.proof!.evidence = puzzle.clues;
  puzzle.mechanics!.steps = ["Place peg in middle socket","Pull handle"];
  puzzle.mechanics!.moves = [
    {at:0,action:"Place peg in middle socket",effect:"advance",response:"The peg sits in the middle socket."},
    {at:1,action:"Pull handle",effect:"advance",response:"The strip glows green and the shutter clicks open."},
    {at:0,action:"Test left socket",effect:"test",attempt:"places the peg in the left socket.",response:"A pale village-colored line appears."},
    {at:1,action:"Lift peg",effect:"test",response:"The peg comes free."},
  ];
  for (const text of ["Place the peg in the left socket and pull the handle to reveal its channel.","Lift the peg.",
    "Place the peg in the middle socket.","Inspect the glass strip for the middle socket's preview.","Pull the practice shutter handle.",
    "Place the peg in the middle socket and pull the handle."]) {
    if (text.includes("middle socket and")) {
      assert.equal(memory.mechanisms?.[0].outcome,"solved");
      memory = emptyMemory();
    }
    draft = "";
    actions[0].text = text;
    const result = await runDmTurn({context,history:[],plan,tools,memory,localCheck:true,skillActions:actions,
      preparedTest:preparedMove(plan,view.areaId,text,new Set(),memory.mechanisms),
      progress:{currentAreaId:"bell",quests:[],revision:3,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
      onRequest:() => assert.fail("Unexpected provider request"),
      onEvent:e => { if (e.type === "text") draft += e.value; }});
    assert.equal(result.promptRejected,false,text);
    if (text.includes("left socket")) {
      assert.match(result.text,/left channel opens for a demonstration/);
      assert.match(result.text,/left socket serves the village channel/);
      assert.equal(memory.mechanisms?.[0].outcome,undefined);
    }
    if (text.startsWith("Lift")) assert.equal(memory.mechanisms?.[0].setting,undefined);
    if (text.startsWith("Inspect")) {
      assert.match(result.text,/green preview/);
      assert.equal(memory.mechanisms?.[0].setting,"Place peg in middle socket");
    }
  }
  assert.equal(memory.mechanisms?.[0].outcome,"solved");
  memory = emptyMemory();
  draft = "";
  view.areaId = "inn";
  view.location = plan.areas.find(a => a.id === view.areaId)!.name;
  puzzle.clues = "The ledger says the garden comes before waste. Mara recalls that the village socket is not last. Both sources are freely accessible.";
  puzzle.mechanics!.proof!.evidence = puzzle.clues;
  actions[0].text = "Ask Mara about the village socket.";
  const reply = await runDmTurn({context,history:[],plan,tools,memory,localCheck:true,skillActions:actions,
    progress:{currentAreaId:"inn",quests:[],revision:4,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
    onRequest:() => assert.fail("Unexpected provider request"),
    onEvent:e => { if (e.type === "text") draft += e.value; }});
  assert.equal(reply.promptRejected,false);
  assert.match(reply.text,/village socket is not last/);
  assert.doesNotMatch(reply.text,/garden|waste/);
  assert.equal(memory.mechanisms?.length ?? 0,0);
  const challenge = {trigger:"The desk drawer sticks. A hero tries to open it gently.",areaId:"inn",
    check:{skill:"investigation" as const,dc:10,reason:"Find a way to free the drawer"},
    success:"The record comes free intact, and a sketch reveals a sheltered approach.",
    setback:"The drawer breaks noisily; the record remains readable, but Rowan hears the party and denies them a sheltered approach."};
  plan.mainStory.milestones[0].skillChallenges = [challenge];
  puzzle.areaId = "inn";
  puzzle.title = "The dispatch hut";
  puzzle.clues = "The dispatch record in the desk says medicine comes immediately before coal. Thora recalls coal was not last. Both facts are available without a roll.";
  puzzle.mechanics!.proof!.evidence = puzzle.clues;
  actions[0].text = "Carefully free the swollen drawer and inspect the hut record.";
  const id = challengeId(plan,"inn",actions[0].text,challenge.check);
  assert.ok(id);
  assert.equal(challengeId(plan,"inn","Inspect the drawer.",challenge.check),null);
  assert.equal(challengeId(plan,"inn","Try to free the desk drawer gently.",challenge.check),id);
  assert.equal(challengeId(plan,"inn","Try to free the desk drawer gently if the room is empty.",challenge.check),null);
  let staged = 0;
  const checkTools = buildTools(context,()=>assert.fail("Answer before roll"),true,{
    stageSkillCheck(characterId,check) {
      assert.equal(characterId,hero.id);
      assert.deepEqual(check,challenge.check);
      staged++;
      return null;
    },
  });
  const waiting = await runDmTurn({context,history:[],plan,tools:checkTools,memory:emptyMemory(),localCheck:true,skillActions:actions,
    progress:{currentAreaId:"inn",quests:[],revision:5,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
    onRequest:()=>assert.fail("Unexpected provider request"),onEvent:()=>assert.fail("Premature result")});
  assert.equal(staged,1);
  assert.equal(waiting.text,"");
  for (const success of [false,true]) {
    draft = "";
    memory = emptyMemory();
    const recordedChecks = [{playerId:actions[0].playerId,skill:challenge.check.skill,success,challengeId:id,summary:"Recorded check"}];
    const drawerTools = buildTools(context,(_,__,update)=>{
      const round = {actions,party:true,results:recordedChecks};
      assert.equal(checkDisposition(round,update?.outcomes),null);
      assert.equal(update?.fact,success ? challenge.success : challenge.setback);
      assert.equal(update?.puzzle?.kind,"clue");
      assert.deepEqual(uncoveredActions(actions,party,draft,update),[]);
      return checkStoryUpdate(update!,draft,plan,memory,view,[],party,[actions[0].text],[actions[0].playerId]);
    },true,{storyMemory:true,outgoingProse:()=>draft});
    const result = await runDmTurn({context,history:[],plan,tools:drawerTools,memory,recordedChecks,localCheck:true,skillActions:actions,
      progress:{currentAreaId:"inn",quests:[],revision:5,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
      onRequest:()=>assert.fail("Unexpected provider request"),
      onEvent:e=>{if(e.type==="text") draft+=e.value;}});
    assert.equal(result.promptRejected,false);
    assert.match(draft,/immediately before coal/);
    assert.doesNotMatch(draft,/Thora|DC 10/);
    if (!success) {
      memory.actions = [{actionId:"broken",location:plan.areas.find(a=>a.id==="inn")!.name,
        witnesses:party.flatMap(h=>h.playerId ? [h.playerId] : []),playerId:actions[0].playerId,
        check:"Recorded check",intent:actions[0].text,evidence:draft,status:"failure"}];
      draft = "";
      const retry = [{...actions[0],text:"Try to free the desk drawer gently."}];
      const retryTools = buildTools(context,(_,__,update)=>{
        assert.equal(update?.outcomes?.[0].status,"blocked");
        assert.deepEqual(uncoveredActions(retry,party,draft,update),[]);
        return checkStoryUpdate(update!,draft,plan,memory,view,[],party,[retry[0].text],[retry[0].playerId]);
      },true,{storyMemory:true,outgoingProse:()=>draft,stageSkillCheck:()=>assert.fail("Repeated roll")});
      const repeat = await runDmTurn({context,history:[],plan,tools:retryTools,memory,localCheck:true,skillActions:retry,
        progress:{currentAreaId:"inn",quests:[],revision:6,areas:[],paths:[],elapsedMinutes:10,exploration:[]},
        onRequest:()=>assert.fail("Unexpected provider request"),onEvent:e=>{if(e.type==="text") draft+=e.value;}});
      assert.equal(repeat.promptRejected,false);
      assert.match(draft,/already broken.*immediately before coal/);
      assert.doesNotMatch(draft,/sketch|sheltered approach/);
    }
  }
});

test("the turn brief respects puzzle progress and the current group's location", () => {
  const plan = CampaignPlanSchema.parse({
    ...mockScenario(brief).blueprint, ruleset: RULESET, length: brief.length,
    partyRange: brief.partyRange, oneOffHours: brief.oneOffHours,
  });
  const puzzle = plan.preparation!.puzzles[0];
  const progress = {
    currentAreaId: puzzle.areaId, quests: [], revision: 1, areas: [], paths: [], elapsedMinutes: 0,
    exploration: [], storyStages: [null],
  };
  const read = (text: string) => JSON.parse(text.split("\n").at(-1)!);
  const act=plan.mainStory.milestones[0];
  act.areaId=puzzle.areaId;
  act.clue!.fallback="The depth marks are visible from the landing without a roll.";
  const initial = read(turnBrief(plan, progress));
  assert.equal(initial.milestone.fallback.source,act.clue!.fallback);
  assert.equal(initial.milestone.evidenceSource, plan.mainStory.milestones[0].clue?.discovery);
  assert.equal(initial.localPuzzleReferences[0].title, puzzle.title);
  assert.ok(!JSON.stringify(initial).includes(puzzle.solution));
  const split = read(turnBrief(plan, progress, { location: "an uncharted beach", playerIds: ["p1"] }));
  assert.equal(split.localPuzzleReferences, undefined);
  assert.equal(split.milestone.fallback,undefined);
  const later = read(turnBrief(plan, { ...progress, storyStages: ["discovery"],
    exploration: [{ kind: "puzzle", index: 0, areaId: puzzle.areaId, text: "Solved" }] }));
  assert.equal(later.milestone.evidenceSource, undefined);
  assert.equal(later.milestone.fallback.source,act.clue!.fallback);
  assert.deepEqual(later.resolvedPuzzleIndices, [0]);
  assert.ok(!JSON.stringify(later).includes(puzzle.title));
});

test("a split shares puzzle investigations and progress while preserving personal promises", () => {
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ruleset: RULESET, length: brief.length,
    partyRange: brief.partyRange, oneOffHours: brief.oneOffHours });
  const view = { location: "Sluice", witnesses: ["a"] };
  const clue = "The notch points upstream.";
  const failed = "Pushing the gate alone leaves it locked.";
  const progress = "The first pin lifts.";
  const promise = "Mara promises to keep a boat ready.";
  const update = { puzzle: { index: 0, kind: "clue" as const, quote: clue }, callback: { npc: 0, quote: promise } };
  assert.match(checkStoryUpdate(update, clue, plan, undefined, view, [])!, /verbatim/);
  assert.equal(checkStoryUpdate(update, `${clue} ${promise}`, plan, undefined, view, []), null);
  let memory = rememberScene(undefined, view, `${clue} ${promise}`, update);
  assert.deepEqual(memory.puzzles[0].attempts, []);
  assert.equal(recallScene(memory, view).puzzles[0].stalled, false);
  for (let i = 0; i < 2; i++) {
    memory = rememberScene(memory, view, failed, { puzzle: { index: 0, kind: "test", quote: failed } });
  }
  assert.equal(recallScene(memory, view).puzzles[0].stalled, true);
  memory = rememberScene(memory, view, failed, { puzzle: { index: 0, kind: "test", quote: failed, hint: "notice" } });
  memory = rememberScene(memory, view, progress, { puzzle: { index: 0, kind: "progress", quote: progress } });
  const notes = recallScene(memory, view);
  assert.equal(notes.puzzles[0].stalled, false);
  assert.equal(notes.puzzles[0].nextHintIfStalled, "compare");
  assert.deepEqual(notes.puzzles[0].attempts, [failed]);
  assert.equal(notes.puzzles[0].progress, progress);
  assert.equal(recallScene(memory, { ...view, location: "Inn" }).callbacks[0].quote, promise);
  assert.deepEqual(recallScene(memory, { ...view, witnesses: ["a", "b"] }), { scene: undefined, callbacks: [], puzzles: notes.puzzles });
  const bypass = "The boat carries you around the gate.";
  memory = rememberScene(memory, view, bypass, { puzzle: { index: 0, kind: "bypassed", quote: bypass } });
  assert.match(checkStoryUpdate(update, `${clue} ${promise}`, plan, memory, view, [])!, /already settled/);
  assert.equal(recallScene(memory, view).puzzles[0].nextHintIfStalled, undefined);
});

test("scene prep keeps distant locations addressable and restores a named detour", () => {
  const plan = CampaignPlanSchema.parse({ ...mockScenario({ ...brief, length: "long" }).blueprint,
    ruleset: RULESET, length: "long", partyRange: brief.partyRange });
  const progress = { currentAreaId: "inn", quests: [], revision: 1, areas: [], paths: [], elapsedMinutes: 0,
    exploration: [], storyStages: [null] };
  const compact = sceneBlueprint(plan, progress);
  const remote = compact.areas.findIndex((area) => !("description" in area));
  assert.ok(remote >= 0);
  assert.ok(JSON.stringify(compact).length < JSON.stringify(plan).length);
  assert.ok("description" in sceneBlueprint(plan, progress, undefined, plan.areas[remote].name).areas[remote]);
});

test("quoted joint outcomes cover both actors; unresolved work survives the next decision", () => {
  const party = [{ id: "1", playerId: "a", name: "Scout" }, { id: "2", playerId: "b", name: "Lookout" }] as Character[];
  const actions = [{ playerId: "a", text: "Tie the rope" }, { playerId: "b", text: "Cross" }];
  const text = "Scout secures the rope. Lookout must wait until the tide turns to cross.";
  assert.deepEqual(uncoveredActions(actions, party, "Scout secures the rope beside Lookout."), ["Scout", "Lookout"]);
  const update = { outcomes: [{ action: 0, quote: "Scout secures the rope.", status: "success" as const },
    { action: 1, quote: "Lookout must wait until the tide turns to cross.", status: "deferred" as const }] };
  assert.deepEqual(uncoveredActions(actions, party, text, update), []);
  const view = { location: "Dock", witnesses: ["a", "b"] };
  const memory = rememberScene(undefined, view, text, update);
  assert.deepEqual(memory.scenes[0].deferred, [update.outcomes[1].quote]);
  assert.equal(rememberScene(memory, view, "Lookout crosses.", { settled: [{ index: 0, quote: "Lookout crosses." }] }).scenes[0].deferred, undefined);
});

test("the first spoken sentence is stable before a newline; pronunciations only change audio", () => {
  const first = "As the old ferry swings into the current, a lamp on the far bank goes out and the reeds fall silent.";
  const draft = draftNarration(`${first} Mara`);
  assert.deepEqual(draft, [first]);
  const opening = "A narrow channel opens between two rows of flooded houses.";
  assert.deepEqual(draftNarration(`${opening} Mara`), [opening]);
  assert.equal(storyNarration(`${first} Mara Vell calls out.`)[0], draft[0]);
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ruleset: RULESET, length: brief.length,
    partyRange: brief.partyRange, oneOffHours: brief.oneOffHours });
  plan.npcs[0].pronunciation = "Mah-rah Vell";
  assert.equal(spokenNames("Mara Vell calls out.", plan), "Mah-rah Vell calls out.");
});

test("requires hints and skill challenges in new campaigns while accepting existing prepared campaigns", () => {
  const scenario = mockScenario(brief);
  assert.ok(ScenarioSchema.safeParse(scenario).success);
  const oldPlan = structuredClone(scenario);
  Reflect.deleteProperty(oldPlan.blueprint.areas[0], "atmosphere");
  Reflect.deleteProperty(oldPlan.blueprint.npcs[0], "portrayal");
  Reflect.deleteProperty(oldPlan.blueprint.preparation.puzzles[0], "hints");
  assert.ok(!ScenarioSchema.safeParse(oldPlan).success);
  assert.ok(CampaignPlanSchema.safeParse({
    ...oldPlan.blueprint, ruleset: RULESET, length: brief.length, partyRange: brief.partyRange, oneOffHours: brief.oneOffHours,
  }).success);
  const { skillChallenges, ...milestone } = scenario.blueprint.mainStory.milestones[0];
  const { oneOffRoute: _oneOffRoute, ...legacyBlueprint } = scenario.blueprint;
  const blueprint = {
    ...legacyBlueprint,
    mainStory: { ...scenario.blueprint.mainStory, milestones: [milestone] },
  };
  assert.ok(!ScenarioSchema.safeParse({ ...scenario, blueprint }).success);
  assert.ok(CampaignPlanSchema.safeParse({
    ...blueprint, ruleset: RULESET, length: brief.length, partyRange: brief.partyRange,
  }).success);
  scenario.blueprint.mainStory.milestones[0].skillChallenges = skillChallenges.slice(0, 1);
  assert.ok(!ScenarioSchema.safeParse(scenario).success);
});

test("connects a local host, refreshes the plan token, and generates and narrates a campaign", async (t) => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const key = { ...await exportJWK(publicKey), kid: "test-key" };
  let nonce = "";
  let challenge = "";
  let refreshes = 0;
  let draftRequests = 0;
  let roleRepairs = 0;
  let flavorRequests=0;
  let repairs = 0, attemptsAfterRepair = 0, malformedRevision = true, imageAttempts = 0;
  let interruptedAudit=false;
  let dependencyReviewed=false;
  const loss="The ferry stays shut. The stranded crews move inland and mend nets in the market.";
  const firstLoss="The stranded crews move inland and mend nets in the market.";
  let lossReviewed=false;
  const revisedSetback="The loose board cracks loudly, but the markings remain legible.";
  let expectedBrief: { name: string; setting: string; tone: string; premise: string } | { scenarioPrompt: string };
  let narrationRequests = 0;
  let alternateEnding: { status: "failed" | "partial" | "abandoned"; text: string; epilogue: string } | undefined;
  let retryLoss=false;
  let localIllustrations = 0;
  let narrationLanguage = /Write for younger readers/;
  const ferryRounds = 2;
  let splitScenes: { location: string; playerIds: string[] }[] = [];
  const scarfDiscovery = "Lookout finds a ferry token sewn into the scarf.";
  let revoked = false;
  let expectedModel = "gpt-6.1-terra";
  const gatewayPackets:string[]=[];
  let heroId: string;
  let lookoutId: string;
  let questId: string;
  let finishNarration = () => {};
  const narrationGate = new Promise<void>((resolve) => { finishNarration = resolve; });
  let finishResponse = () => {};
  const responseGate = new Promise<void>((resolve) => { finishResponse = resolve; });
  const disconnect = new AbortController();
  const connect = globalThis.fetch;
  const ferryReveal = "A copper lantern swings above the ferry's flooded deck.";
  const imageBrief = "A copper lantern swings over a flooded ferry deck beside a stone pier";
  t.after(() => {
    finishNarration();
    finishResponse();
    disconnect.abort();
  });
  t.mock.method(globalThis, "fetch", async (url: URL | string, init?: RequestInit) => {
    switch (String(url)) {
      case "http://127.0.0.1:1234/sdapi/v1/txt2img":
        assert.equal(JSON.parse(String(init?.body)).prompt.split(",")[0], imageBrief);
        localIllustrations++;
        return Response.json({ images: ["UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"] });
      case `${resource}/images/generations`:
        assert.match(String(init?.body), /A foggy ferry deck/);
        return Response.json({ data: [{ b64_json: "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA" }] });
      case `${issuer}/.well-known/jwks.json`:
        return Response.json({ keys: [key] });
      case `${issuer}/.well-known/openid-configuration`:
        return Response.json({ revocation_endpoint: `${issuer}/revoke` });
      case `${issuer}/revoke`:
        assert.equal((init?.body as URLSearchParams).get("token"), "test-refresh-rotated");
        revoked = true;
        return new Response();
      case `${issuer}/api/accounts/oauth/token`: {
        const form = init?.body as URLSearchParams;
        assert.equal(form.get("resource"), resource);
        assert.equal(form.get("client_id"), clientId);
        const scope = "openid email profile offline_access chatgpt.tokens.use.direct resource.invoke";
        if (form.get("grant_type") === "refresh_token") {
          refreshes++;
          assert.equal(form.get("refresh_token"), "test-refresh");
          return Response.json({ access_token: "test-access", refresh_token: "test-refresh-rotated", expires_in: 3600 });
        }
        assert.equal(form.get("redirect_uri"), `${local.origin}/auth/callback`);
        assert.equal(createHash("sha256").update(form.get("code_verifier")!).digest("base64url"), challenge);
        const idToken = await new SignJWT({ nonce, email: "host@example.test" })
          .setProtectedHeader({ alg: "RS256", kid: key.kid }).setSubject("test-subject")
          .setIssuer(issuer).setAudience(clientId).setIssuedAt().setExpirationTime("1h").sign(privateKey);
        return Response.json({
          access_token: "test-expiring", refresh_token: "test-refresh", id_token: idToken, expires_in: 30, scope,
        });
      }
      case `${resource}/models`:
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-access");
        return Response.json({ models: [
          { slug: "gpt-6.2-sol", display_name: "GPT-6.2 Sol", visibility: "list" },
          { slug: "hidden-model", visibility: "hide" },
          { slug: "gpt-6.1-terra", display_name: "GPT-6.1 Terra", visibility: "list" },
        ] });
      case `${resource}/responses`: {
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-access");
        const body = JSON.parse(init?.body as string);
        assert.equal(body.model, expectedModel);
        const quickNarration = !body.text || body.text.format.name === "combat_narration";
        assert.deepEqual(body.reasoning, quickNarration && expectedModel === "gpt-6.1-terra" ? { effort: "low" } : undefined);
        assert.equal(body.store, false);
        assert.equal(body.stream, true);
        assert.equal(body.temperature, undefined);
        if(body.text?.format.name==="quota_fixture") {
          const error={code:"subscription_sharing_usage_limit_exceeded",message:"private provider detail"};
          return events({type:"error",error},{type:"response.failed",response:{error}});
        }
        if (body.text?.format.name==="adventure_flavor") {
          flavorRequests++;
          const input=JSON.parse(body.input[0].content);
          assert.deepEqual(Object.keys(input).sort(),["moods","preference","settings"]);
          return events({type:"response.output_text.delta",delta:JSON.stringify({setting:1,mood:2})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.input[0]?.tools?.some((tool:{name:string})=>tool.name==="propose_journey")) {
          assert.match(body.instructions,/propose_journey alone/);
          return events({type:"response.completed",response:{output:[
            {type:"function_call",name:"propose_journey",call_id:"proposal",arguments:'{"option":0}'}]}});
        }
        if (body.input[0]?.tools?.some((tool:{name:string})=>tool.name==="agree_to_accompany")) {
          assert.match(body.instructions,/agree_to_accompany alone/);
          return events({type:"response.completed",response:{output:[
            {type:"function_call",name:"agree_to_accompany",call_id:"escort",arguments:"{}"}]}});
        }
        if (body.instructions==="gateway regression") {
          gatewayPackets.push(String(init?.body));
          if (gatewayPackets.length===1) return events({type:"response.completed",response:{output:[
            {type:"function_call",name:"check",call_id:"once",arguments:"{}"}]}});
          if (gatewayPackets.length===3) return events({type:"response.completed",response:{output:[]}});
          return new Response(null,{status:502});
        }
        if (body.text?.format.name === "scene_visual_brief") {
          const { passage, earlierNarration } = JSON.parse(body.input[0].content);
          assert.ok(passage.length > 340 && passage.endsWith(ferryReveal));
          assert.ok(earlierNarration.includes("The ferry lies beside a stone pier."));
          assert.doesNotMatch(body.input[0].content, /secret compartment/);
          return events({ type: "response.output_text.delta", delta: JSON.stringify({ scene: imageBrief }) },
            { type: "response.completed", response: { output: [] } });
        }
        if (body.text?.format.name === "session_recap") {
          assert.match(body.instructions, /Write for younger readers/);
          const { transcript, heroes } = JSON.parse(body.input[0].content);
          assert.ok(transcript.some(({ text }: { text: string }) => text === ferryOutcome));
          assert.deepEqual(heroes, [{ name: "Scout", pronouns: "he/him/his/himself" }]);
          return events({ type: "response.output_text.delta", delta: JSON.stringify({ recap: "You searched the ferry and found the missing rope." }) },
            { type: "response.completed", response: { output: [] } });
        }
        if (body.text?.format.name === "combat_narration") {
          const { actions } = JSON.parse(body.input[0].content) as {
            actions: { results: string[]; scene: { combatants: { name: string; footing: string; pronouns?: string }[] } }[];
          };
          const dodge = actions.findIndex(({ results }) => results.some((result) => result.includes("Dodges")));
          if (dodge >= 0) {
            assert.match(actions[dodge].results.join(" "), /her next turn/);
            assert.ok(actions[dodge].scene.combatants.some(({ name, footing }) =>
              name === "The older woman" && footing === "Unhurt"));
            assert.ok(actions[dodge].scene.combatants.some(({ name, pronouns }) =>
              name === "Lookout" && pronouns === "she/her/her/herself"));
          }
          return events({
            type: "response.output_text.delta",
            delta: JSON.stringify({ beats: dodge < 0 ? [] : [{ action: dodge, prose: "Lookout shifts her weight, ready to duck aside." }] }),
          }, { type: "response.completed", response: { output: [] } });
        }
        const deductions=discoveries.beats.slice(0,"scenarioPrompt" in expectedBrief?1:3).map(b=>({
          beat:b.id,purpose:b.opportunity,whyNow:b.reveal,bypass:b.alternative}));
        if(body.text?.format.name==="device_reading") {
          const {passages}=JSON.parse(body.input[0].content);
          assert.deepEqual(Object.keys(passages).sort(),Object.keys(passages).filter(k=>["arrival","context","controls"].includes(k)).sort());
          return events({type:"response.output_text.delta",delta:JSON.stringify({clear:true,issues:[],
            understanding:"The party can operate the local device.",nextAction:"Read the instructions.",
            goalQuote:passages.arrival.slice(0,40),operationQuote:passages.controls.slice(0,40)})},
            {type:"response.completed",response:{output:[]}});
        }
        const stages:Record<string,unknown>={story_bible:bible,discovery_plan:{...discoveries,deductions},review_story:{issues:[]},
          review_discoveries:{issues:[]},first_reading:{understanding:"The road is flooded.",nextAction:"Look for the crossing.",issues:[]},
          narrative_alignment:body.text?.format.name==="narrative_alignment" ?
            {...alignment,outcomes:reviewedOutcomes(bible,JSON.parse(body.input[0].content).endings)} : undefined};
        if(body.text && Object.hasOwn(stages,body.text.format.name)) {
          if(body.text.format.name==="first_reading") assert.doesNotMatch(body.input[0].content,/"(?:bible|solution|withoutHeroes|timeline)":/);
          return events({type:"response.output_text.delta",delta:JSON.stringify(stages[body.text.format.name])},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "party_guidance") {
          assert.ok(body.input[0].content.length>1000);
          return events({type:"response.output_text.delta",delta:JSON.stringify({partyGuidance:"Rotate the first reader each scene."})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "area_discoveries") {
          const notes=JSON.parse(body.input[0].content);
          assert.equal(notes.length,1);
          assert.ok(notes[0].discovery.length>1000);
          return events({type:"response.output_text.delta",delta:JSON.stringify({notes:["Inspect the shelf to find the original tide records."]})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "detour_guidance") {
          assert.ok(body.input[0].content.length > 1000);
          return events({type:"response.output_text.delta",delta:JSON.stringify({detourGuidance:mockScenario(brief).blueprint.detourGuidance})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "puzzle_redesign") {
          const {feedback,puzzles} = JSON.parse(body.input[0].content);
          assert.match(feedback,/obvious, fair: The label gives away the answer/);
          if (malformedRevision) {
            malformedRevision = false;
            puzzles[0].mechanics.moves[0].response = "x".repeat(181);
            return events({type:"response.output_text.delta",delta:JSON.stringify({revisions:puzzles})},
              {type:"response.completed",response:{output:[]}});
          }
          assert.match(feedback,/Correct the revision format:.*response/);
          assert.equal(++repairs,2);
          puzzles[0].mechanics.orientation += " The stones are weathered.".repeat(14);
          delete puzzles[0].mechanics.proof.evidence;
          return events({type:"response.output_text.delta",delta:JSON.stringify({revisions:puzzles})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "puzzle_repair") {
          const { feedback, puzzles } = JSON.parse(body.input[0].content);
          assert.match(feedback,/spoken control/);
          assert.equal(++repairs,1);
          const revisions = puzzles.map((p: ReturnType<typeof mockScenario>["blueprint"]["preparation"]["puzzles"][number]) => ({
            setup:p.setup, clues:p.clues, orientation:p.mechanics.orientation,
            evidence:p.mechanics.proof!.evidence, ...p.hints,
          }));
          return events({type:"response.output_text.delta",delta:JSON.stringify({revisions})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "missing_alternatives") {
          const {missing}=JSON.parse(body.input[0].content);
          assert.deepEqual(missing.map((m:{index:number})=>m.index),[0]);
          return events({type:"response.output_text.delta",delta:JSON.stringify({
            alternatives:[mockScenario(brief).blueprint.encounters[0].alternatives],
          })},{type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "missing_preparation") {
          assert.equal(draftRequests,1);
          assert.deepEqual(Object.keys(body.text.format.schema.properties).sort(),["detourGuidance","preparation"]);
          const {detourGuidance,preparation}=mockScenario(brief).blueprint;
          return events({type:"response.output_text.delta",delta:JSON.stringify({detourGuidance,preparation})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "missing_endings") {
          const {story}=JSON.parse(body.input[0].content);
          assert.equal(draftRequests,2);
          assert.equal(story.endings,undefined);
          assert.equal(story.climax.routes.length,2);
          return events({type:"response.output_text.delta",delta:JSON.stringify({
            endings:mockScenario(brief).blueprint.mainStory.endings.slice(0,3),
          })},{type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "shorten_endings") {
          const {long}=JSON.parse(body.input[0].content);
          assert.deepEqual(long.map((e:{index:number})=>e.index),[0]);
          assert.ok(long[0].text.length>1000);
          return events({type:"response.output_text.delta",delta:JSON.stringify({
            endings:[mockScenario(brief).blueprint.mainStory.endings[0]]})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "guard_role") {
          roleRepairs++;
          assert.equal(JSON.parse(body.input[0].content).passage.defenders,"river scouts");
          return events({type:"response.output_text.delta",delta:JSON.stringify({eligible:true,defenders:"scouts"})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "guarded_exit") {
          assert.equal(JSON.parse(body.input[0].content).to,"marsh");
          return events({type:"response.output_text.delta",delta:JSON.stringify({eligible:true,
            terms:{defenders:"scouts",dc:10,motive:"Protect travelers",boundary:"Stay at the inn"}})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "ending_images") {
          if (imageAttempts) assert.match(body.instructions,/reserved phrase "heroes"/);
          const {cast,routes,battleSite,locations} = JSON.parse(body.input[0].content);
          const blueprint=mockScenario(brief).blueprint;
          assert.equal(battleSite,blueprint.encounters[blueprint.mainStory.climax.encounterIndex].areaId);
          assert.deepEqual(locations,blueprint.npcs.map(n=>n.areaId));
          assert.match(body.instructions,/witness the outcome directly/);
          assert.equal(JSON.parse(body.input[0].content).hostPremise,"premise" in expectedBrief ? expectedBrief.premise : expectedBrief.scenarioPrompt);
          assert.equal(cast[0],"Mara Vell");
          assert.equal(routes.length,1);
          assert.equal(routes[0].objective.condition,"bell-released");
          return events({type:"response.output_text.delta",delta:JSON.stringify({images:[{
            npc:0,immediate:"watches the flood recede from the ferry steps",
            later:++imageAttempts===1 ? "the heroes promise to return" : "she serves breakfast to the ferrymen again",
          }]})},{type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "ending_commands") {
          const {index,feedback,routes} = JSON.parse(body.input[0].content);
          assert.equal(index,0);
          assert.match(feedback,/replace the first command/);
          const {commands,explanation} = routes[index].objective;
          assert.equal(commands.shift(),"Free the bell if the tide turns");
          return events({type:"response.output_text.delta",delta:JSON.stringify({commands,explanation})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "story_passages") {
          const {passages,priorEdits}=JSON.parse(body.input[0].content);
          assert.equal(passages.length,1);
          if (passages[0].path==="story.endings[2]") {
            assert.equal(passages[0].maxCharacters,1000);
            if(passages[0].text!==firstLoss) {
              assert.equal(priorEdits,undefined);
              return events({type:"response.output_text.delta",delta:JSON.stringify({[passages[0].key]:firstLoss})},
                {type:"response.completed",response:{output:[]}});
            }
            assert.deepEqual(priorEdits.prior,[{key:passages[0].key,issues:["story.endings[2]: Account for the stranded crews after defeat."]}]);
            return events({type:"response.output_text.delta",delta:JSON.stringify({[passages[0].key]:loss})},
              {type:"response.completed",response:{output:[]}});
          }
          assert.equal(passages[0].path,"story.milestones[0].skillChallenges[0].setback");
          return events({type:"response.output_text.delta",delta:JSON.stringify({[passages[0].key]:revisedSetback})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "adventure_rehearsal") {
          const draft = JSON.parse(body.input[0].content);
          assert.equal(draft.priorEdits,undefined);
          assert.equal(draft.hostPremise,"premise" in expectedBrief ? expectedBrief.premise : expectedBrief.scenarioPrompt);
          assert.match(body.instructions,/promise or announcement alone/);
          assert.match(body.instructions,/noBypassImage, up to 300 characters/);
          assert.doesNotMatch(body.instructions,/story\.(fact|groupTravel)\b/);
          assert.match(body.instructions,/later setbacks cannot erase another hero/);
          assert.match(body.instructions,/onSuccessfulPassage only after a successful bound Persuasion check/);
          assert.match(body.instructions,/retreat or defeat at either stage/);
          assert.match(body.instructions,/cast\.knows and cast\.suspects/);
          assert.match(body.instructions,/description is public on first arrival/);
          assert.match(body.instructions,/already witnessed disruption/);
          assert.equal(draft.areas.find((a:{id:string})=>a.id===draft.openingArea).discovery,
            draftRequests===2 ? "Inspect the shelf to find the original tide records." :
              mockScenario(brief).blueprint.areas.find(a=>a.id===draft.openingArea)!.discovery);
          assert.match(body.instructions,/Encounter setup and trigger are private/);
          assert.equal(draft.areas[0].description,mockScenario(brief).blueprint.areas[0].description);
          const finalArea=draft.encounters[draft.story.climax.encounterIndex].areaId;
          assert.deepEqual(draft.areas.filter((a:{optionalDiscovery?:string})=>a.optionalDiscovery).map((a:{id:string})=>a.id),[finalArea]);
          const witness=mockScenario(brief).blueprint.npcs[0];
          assert.equal(draft.cast[0].role,witness.role);
          assert.equal(draft.cast[0].knows,witness.conversation!.knows);
          assert.equal(draft.cast[0].suspects,witness.conversation!.suspects);
          if (draftRequests===2) assert.equal(draft.story.climax.routes[0].objective.aftermath,
            "Mara Vell watches the flood recede from the ferry steps. Later, she serves breakfast to the ferrymen again.");
          assert.ok(!draft.story.climax.routes[0].objective.commands.includes("Free the bell if Mara agrees"));
          assert.ok(draft.puzzles.length && draft.story.climax.requiredBattle && draft.story.climax.routes.length >= 2);
          assert.deepEqual(draft.spokenFinale,draft.story.climax.routes.map(({objective:o}:{
            objective:{explanation:string;commands:string[];result:string;aftermath:string}
          })=>({explanation:o.explanation,command:o.commands[0],result:o.result,noBypassImage:o.aftermath})));
          assert.ok(draft.route.length && draft.paths.length);
          const blockers=[];
          if (draftRequests===2 && repairs===2) {
            if (draft.story.milestones[0].skillChallenges[0].setback===revisedSetback) {
              dependencyReviewed=true;
              if (draft.story.endings[2]===loss) lossReviewed=true;
              else if(draft.story.endings[2]===firstLoss) blockers.push("story.endings[2]: State whether the ferry opens.");
              else blockers.push("story.endings[2]: Account for the stranded crews after defeat.");
            }
            else blockers.push("story.milestones[0].skillChallenges[0].setback: Keep the evidence accessible.");
          }
          return events({type:"response.output_text.delta",delta:JSON.stringify({blockers})},
            {type:"response.completed",response:{output:[]}});
        }
        if (body.text?.format.name === "hint_audit") {
          if (!interruptedAudit) {
            interruptedAudit=true;
            return new Response("",{status:520});
          }
          assert.ok(JSON.parse(body.input[0].content).every((p: { hints: unknown; solution: string[] }) => p.hints && p.solution.length));
          const correct = JSON.parse(body.input[0].content).map((p: { answers: unknown[] }) => p.answers.map(Boolean));
          const defects = repairs ? [] : ["Clarify the spoken control."];
          return events({ type: "response.output_text.delta", delta: JSON.stringify({ defects, correct }) },
            { type: "response.completed", response: { output: [] } });
        }
        if (body.text?.format.name === "puzzle_audit") {
          if (repairs && draftRequests === 2) attemptsAfterRepair++;
          assert.doesNotMatch(body.input[0].content, /"(?:solution|choices|moves|hints|effect|steps)":/);
          const puzzles = JSON.parse(body.input[0].content) as { orientation: string }[];
          return events({ type: "response.output_text.delta", delta: JSON.stringify({ answers: puzzles.map(({ orientation }) => ({
            steps: orientation.includes("peg") ? ["Slide the peg to the reed"] : orientation.includes("spillway")
              ? ["Open the lower spillway", "Release the upper gate"] : ["Match white above green", "Identify the split willow crossing"],
            reasoning: "The observable markers match.", fair: true, difficulty: repairs === 1 ? "obvious" : "moderate",
            defects: repairs === 1 ? ["The label gives away the answer."] : ["No equally plausible alternative."] })) }) }, { type: "response.completed", response: { output: [] } });
        }
        if (body.text) {
          assert.equal(body.text.format.name, "campaign_plan");
          assert.equal(body.text.format.schema.properties.blueprint.properties.mainStory.type, "object");
          assert.match(body.instructions, "scenarioPrompt" in expectedBrief ? /Write for adults/ : /Write for younger readers/);
           assert.match(body.instructions, /swarms and rechargeable area or breath attacks/);
           assert.match(body.instructions, /## Story framework\n/);
           assert.match(body.instructions, /A player hearing a puzzle once should be able to repeat its immediate goal/);
          const briefLine = body.input[0].content.split("\n")[0];
          assert.deepEqual(JSON.parse(briefLine.slice("Creative brief: ".length)), expectedBrief);
           const duration = "scenarioPrompt" in expectedBrief ? 1 : brief.oneOffHours;
            assert.match(body.input[0].content, new RegExp(`Target table time: ${duration * 60} minutes`));
            const draft = mockScenario({ ...brief, oneOffHours: duration });
            if(duration===1) draft.blueprint.mainStory.endings[0]+=" The tide turns.".repeat(68);
            // The provider fixture must supply the same progression as a
            // fresh draft: the lanterns reveal the road to the scouts, then
            // the spillway clears the stair to the final mechanism.
            draft.blueprint.mainStory.climax.requiredBattle!.afterPuzzle=duration===3 ? 2 : 0;
            if(duration===3) {
              draft.blueprint.areas.push({...structuredClone(draft.blueprint.areas[1]),id:"post",name:"Willow Post",
                description:"Scouts stand at the split willow beside the raised road."});
              draft.blueprint.routes=[
                {from:"inn",to:"post",afterPuzzle:0,description:"The lanterns mark the road to the split willow."},
                {from:"post",to:"marsh",description:"The scouts guard the raised crossing."},
                {from:"marsh",to:"bell",afterPuzzle:1,description:"The spillway drains the stair."},
              ];
              Object.assign(draft.blueprint.encounters[3],{areaId:"post",
                setup:"Scouts guard the exit to the marsh.",alternatives:"The scouts can grant passage on Persuasion alone."});
            }
            draft.blueprint.encounters[0]!.monsterKeys = ["zombie"];
           if (++draftRequests === 1) {
             draft.blueprint.mainStory.climax.encounterIndex = 1;
             Reflect.deleteProperty(draft.blueprint,"preparation");
             Reflect.deleteProperty(draft.blueprint,"detourGuidance");
           }
            if (draftRequests === 2) {
              draft.blueprint.encounters[3].prep.passage={to:"marsh",defenders:"river scouts",
                dc:10,motive:"Protect travelers",boundary:"Stay at the inn"};
              Reflect.deleteProperty(draft.blueprint.mainStory,"endings");
              Reflect.deleteProperty(draft.blueprint.encounters[0],"alternatives");
              draft.blueprint.mainStory.climax.routes![0].objective!.aftermath = "Show the change at the ferry steps.";
              draft.blueprint.mainStory.climax.routes![0].objective!.commands.push("Free the bell if Mara agrees");
              draft.blueprint.mainStory.climax.routes![0].objective!.commands.unshift("Free the bell if the tide turns");
              assert.match(body.input[0].content, /Link the climax to a combat encounter in the final act/);
              draft.blueprint.encounters[0]!.monsterKeys = ["zombie", "zombie"];
              Object.assign(draft.blueprint.encounters[0].prep.challenge!, { kind:"protect", rounds:0 });
              Reflect.deleteProperty(draft.blueprint.preparation.puzzles[0].mechanics.proof!, "evidence");
              Reflect.deleteProperty(draft.blueprint.preparation,"partyGuidance");
              Reflect.deleteProperty(draft.blueprint.encounters[1].prep,"partyVariants");
                draft.blueprint.detourGuidance += " Follow the path.".repeat(65);
                Object.assign(draft,{detourGuidance:draft.blueprint.detourGuidance,preparation:draft.blueprint.preparation});
                Reflect.deleteProperty(draft.blueprint,"detourGuidance");
                Reflect.deleteProperty(draft.blueprint,"preparation");
               draft.blueprint.areas[0].discovery="Inspect the shelf to find the original tide records. ".repeat(22);
           }
          if (draftRequests === 3) delete draft.blueprint.mainStory.climax.requiredBattle;
          if (draftRequests === 4) {
            draft.blueprint.preparation.partyGuidance="Rotate the first reader each scene. ".repeat(32);
            assert.match(body.input[0].content, /Fill mainStory\.climax\.requiredBattle for a one-off/);
            const finale = draft.blueprint.encounters[draft.blueprint.mainStory.climax.encounterIndex]!;
            finale.monsterKeys = ["animated_armor"];
            finale.setup = "The armor shudders as the heroes reach for the bell seal.";
          }
          if (draftRequests === 5) {
            assert.match(body.input[0].content, /2 level-3 heroes: 78% wins/);
            assert.match(body.input[0].content, /pass for this field: \["homunculus","homunculus","homunculus"\]/);
            assert.match(body.input[0].content, /Keep the existing route, objectives, and required battle/);
            const repairDraft = JSON.parse(body.input[0].content.split("\nDraft to correct:\n")[1]);
            const finale = repairDraft.blueprint.encounters[repairDraft.blueprint.mainStory.climax.encounterIndex];
            assert.deepEqual(finale.monsterKeys, ["homunculus", "homunculus", "homunculus"]);
            assert.equal(finale.setup, "The armor shudders as the heroes reach for the bell seal.");
            // The first repair ignores the tested roster. It must get another chance to fix the plan.
            draft.blueprint.encounters[draft.blueprint.mainStory.climax.encounterIndex]!.monsterKeys = ["animated_armor"];
          }
          if (draftRequests === 6) {
            assert.match(body.input[0].content, /Keep the tested replacement roster already applied to the draft/);
            const { climax } = draft.blueprint.mainStory;
            const prefix = "The heroes restore the protective flood seal and safeguard the village by using ";
            climax.routes![0].objective!.condition = prefix + "the bell.";
            climax.routes![1].objective!.condition = prefix + "the channel.";
            for (const link of draft.blueprint.preparation.branches![0].followUps!)
              if (link.condition === "channel-open") link.condition = climax.routes![1].objective!.condition;
            const finale = draft.blueprint.encounters[climax.encounterIndex]!;
            finale.monsterKeys = ["homunculus", "homunculus", "homunculus"];
            finale.setup = "The homunculi stir beside the bell seal.";
            climax.requiredBattle!.opposition = "The homunculi attack anyone reaching for the seal.";
          }
          return events({ type: "response.output_text.delta", delta: JSON.stringify(draft) },
            { type: "response.completed", response: { output: [] } });
        }
          assert.match(body.instructions, narrationLanguage);
          assert.match(body.instructions, /## Story framework\n/);
          if (alternateEnding) {
            const { status, text, epilogue } = alternateEnding;
            if (retryLoss) {
              const correction=body.input.find((item:{call_id?:string;output?:string})=>
                item.call_id==="bad-loss-citation" && "output" in item);
              if (!correction) return events({type:"response.output_text.delta",delta:`${text}\n\n${epilogue}`},
                {type:"response.completed",response:{output:[{
                  type:"function_call",name:"record_story_checkpoint",call_id:"bad-loss-citation",
                  arguments:JSON.stringify({index:0,stage:"resolved",text:"The tower collapses.",epilogue,questStatus:status}),
                }]}});
              assert.match(correction.output,/Do not repeat narration/);
              // An imperfect provider repeats the whole story anyway.
              retryLoss=false;
            }
            const rejection = body.input.find((item:{call_id?:string;output?:string}) =>
              item.call_id === `close-${status}` && "output" in item);
            if (rejection) {
              assert.match(rejection.output,/confirmed host decision/);
              return events({type:"response.completed",response:{output:[]}});
            }
            return events({ type: "response.output_text.delta", delta: `${text}\n\n${epilogue}` },
              { type: "response.completed", response: { output: [{
                type: "function_call", name: "record_story_checkpoint", call_id: `close-${status}`,
                arguments: JSON.stringify({ index: 0, stage: "resolved", text, epilogue, questStatus: status }),
              }] } });
          }
         assert.match(body.instructions, /### Scout \(character id: [^)]+\).*[\r\n]+[^\n]*[\r\n]+Pronouns: he\/him\/his\/himself/);
         if (body.instructions.includes("Check the unanswered threat at the bell.")) {
           const rejected = body.input.find((item: { call_id?: string; output?: string }) =>
             item.call_id === "premature-finish" && "output" in item);
           if (rejected) {
             assert.match(rejected.output, /required final battle has not been won/);
             return events({ type: "response.completed", response: { output: [] } });
           }
           assert.match(body.instructions, /Not won\. No successful ending yet/);
           const text = "The last fitting rattles.";
           const epilogue = "The water keeps rising.";
           return events({ type: "response.output_text.delta", delta: `${text}\n\n${epilogue}` },
             { type: "response.completed", response: { output: [{
               type: "function_call", name: "record_story_checkpoint", call_id: "premature-finish",
               arguments: JSON.stringify({ index: 0, stage: "resolved", text, epilogue, questStatus: "completed" }),
             }] } });
         }
         if (body.instructions.includes("Bring the two groups back together.")) {
           assert.match(body.instructions, /All heroes hear public narration/);
           const knowledge = body.instructions.split("## Party discoveries\n")[1].split("\n")[1];
           assert.deepEqual(JSON.parse(knowledge).slice(0,2),[scarfDiscovery,ropeDiscovery]);
           return events({ type: "response.output_text.delta", delta: "Scout and Lookout meet by the mooring post." }, {
             type: "response.completed", response: { output: [{
               type: "function_call", name: "set_party_scenes", call_id: "regroup",
               arguments: JSON.stringify({ scenes: [] }),
             }, {
               type: "function_call", name: "ask_player", call_id: "reunion-prompt",
               arguments: JSON.stringify({
                 playerId: null, question: "What do you do now that you're back together?",
                 suggestions: ["Tell Scout about the token", "Ask what happened while you were apart", "Secure the ferry"],
                 suggestionAudiences: [splitScenes[1].playerIds, splitScenes[0].playerIds, null],
                 suggestionChecks: [null, null, null],
               }),
             }] },
           });
         }
        if (body.instructions.includes("Combat just ended.")) {
          assert.deepEqual(body.input[0].tools.map(({ name }: { name: string }) => name),
             ["ask_player", "record_character_knowledge", "record_quest_update", "record_story_checkpoint"]);
          const { parameters } = body.input[0].tools[0];
          assert.equal(parameters.properties.question.type, "string");
          assert.ok(parameters.required.includes("question"));
          assert.ok(body.input.some(({ content }: { content?: string }) => content?.includes("**Combat ends.**")));
          assert.equal(body.input.filter(({ content }: { content?: string }) => content?.includes(combatOpening[0])).length, 1);
          assert.ok(!body.input.some(({ content }: { content?: string }) => content?.includes("Private wharf note")));
          assert.match(body.instructions, /A cut to \{"location":"the ferry"/);
          return events({ type: "response.output_text.delta", delta: combatAftermath }, {
            type: "response.completed", response: { output: [{
              type: "function_call", name: "ask_player", call_id: "aftermath-handoff",
              arguments: JSON.stringify({
                playerId: null, scene: "the ferry", question: "How do you steady the ferry?",
                sceneHandoff: "the ferry",
                suggestions: ["Brace against the rail", "Call to the ferryman"], suggestionChecks: [null, null],
              }),
            }] },
          });
        }
        if (body.instructions.includes("The last story beat is complete.")) {
          assert.deepEqual(body.input[0].tools.map(({ name }: { name: string }) => name), ["ask_player"]);
          const atWharf = body.instructions.includes('Current scene: {"location":"the wharf"');
          const choices = body.instructions.split("\n").find((line: string) => line.startsWith("Earlier unchosen choices"));
          if (atWharf) {
             assert.ok(body.input.some(({ content }: { content?: string }) => content?.endsWith(scarfDiscovery)));
             assert.match(choices, /"suggestions":\["Call to the ferryman","Read the current from the wharf"\]/);
             assert.match(choices, /"suggestionChecks":\[null,\{"skill":"survival","dc":10,"reason":"Read the current"\}\]/);
            assert.doesNotMatch(choices, /Inspect the scarf|Call to the wharf/);
          } else {
            assert.match(choices, /"suggestions":\["Call to the wharf"\]/);
          }
          const ferryQuestion = narrationRequests === 6 || !choices.includes("What do you do with the rope?")
            ? "What do you do with the rope?" : "Who do you alert from the ferry?";
          return events({ type: "response.completed", response: { output: [{
            type: "function_call", name: "ask_player", call_id: "test-recovered-prompt",
            arguments: JSON.stringify({
              playerId: null, question: atWharf ? "How do you respond to the rope pulling tight?" : ferryQuestion,
               suggestions: atWharf ? ["Call to the ferryman", "Read the current from the wharf"] : ["Call to the wharf"],
               suggestionChecks: atWharf ? [null, { skill: "survival", dc: 10, reason: "Read the current" }] : [null],
            }),
          }] } });
        }
         const disposition = body.input.find((item: { call_id?: string; output?: string }) =>
           item.call_id === "outcomes" && "output" in item);
         if (disposition) {
           assert.equal(JSON.parse(disposition.output).ok, true);
           return events({ type: "response.completed", response: { output: [] } });
         }
         const outcomes = (...quotes: string[]) => ({
           type: "function_call", name: "record_outcomes", call_id: "outcomes",
           arguments: JSON.stringify({ outcomes: quotes.map((quote, action) => ({ action, quote, status: quote === scarfDiscovery ? "success" : "resolved" })) }),
         });
         const unnecessaryCheck = body.input.find((item: { call_id?: string; output?: string }) =>
           item.call_id === "unnecessary-check" && "output" in item);
        if (unnecessaryCheck) {
          assert.equal(JSON.parse(unnecessaryCheck.output).ok, false);
           assert.match(unnecessaryCheck.output, /planned without a skill roll/);
           const handoff = "Scout hands the loose end to the ferryman.";
           return events({ type: "response.output_text.delta", delta: handoff },
             { type: "response.completed", response: { output: [outcomes(handoff)] } });
         }
         const scarfNote = body.input.find((item: { call_id?: string; output?: string }) =>
           item.call_id === "scarf-discovery" && "output" in item);
         if (scarfNote) {
           assert.equal(JSON.parse(scarfNote.output).ok, true);
           return events({ type: "response.completed", response: { output: [] } });
         }
         ++narrationRequests;
         if (narrationRequests === 5) {
           assert.deepEqual(body.input[0].tools.map(({ name }: { name: string }) => name),
             ["record_outcomes", "record_character_knowledge", "record_quest_update", "record_story_checkpoint"]);
           assert.match(body.instructions, /Write the missing public narrative outcome/);
           assert.match(body.instructions, /Supply only the missing consequences/);
           assert.match(body.instructions, /You reach for the loose rope/);
           assert.match(body.instructions, /Strength of the current/);
          assert.match(body.instructions, /Secure the rope/);
          assert.match(body.instructions, /Warn the ferryman/);
          assert.match(body.instructions, /Account for Scout, Lookout by name/);
          return events({ type: "response.output_text.delta", delta: "Lookout warns the ferryman. Together he and Scout secure the rope." },
            { type: "response.completed", response: { output: [outcomes("Together he and Scout secure the rope.", "Lookout warns the ferryman.")] } });
         }
        if (narrationRequests === 5 + ferryRounds) {
          assert.match(body.instructions, /A cut to \{"location":"the wharf"/);
          assert.match(body.instructions, /exact location in both scene and sceneHandoff/);
          return events({ type: "response.output_text.delta", delta: "The ferryman braces the rope against the rail." }, {
            type: "response.completed",
            response: { output: [{
              type: "function_call", name: "ask_player", call_id: "test-wharf-prompt",
              arguments: JSON.stringify({
                playerId: null, scene: "the wharf", question: "What do you do by the mooring post?",
                story: { outcomes: [{ action: 0, status: "resolved", quote: "The ferryman braces the rope against the rail." }] },
                sceneHandoff: "You're still watching the mooring post. The rope draws tight against it.",
                  suggestions: ["Inspect the scarf for clues", "Call to the ferryman", "Read the current from the wharf"], timed: true,
                  suggestionChecks: [
                    { skill: "investigation", dc: 15, reason: "Examine the scarf for clues" },
                    null,
                    { skill: "survival", dc: 10, reason: "Read the current" },
                  ],
              }),
            }] },
          });
        }
         assert.ok(body.input[0].tools.some(({ name }: { name: string }) => name === "roll_dice"));
         if (narrationRequests === 1) {
           assert.match(body.instructions, /## Private turn brief/);
           assert.ok(!body.input[0].tools.some(({ name }: { name: string }) => name === "attack"));
           const blueprint = JSON.parse(body.instructions.split("## Private campaign blueprint\n")[1].split("\n")[0]);
           const expectedChecks=mockScenario(brief).blueprint.mainStory.milestones[0].skillChallenges!;
           expectedChecks[0].setback=revisedSetback;
           assert.deepEqual(blueprint.mainStory.milestones[0].skillChallenges,expectedChecks);
           assert.deepEqual(blueprint.oneOffRoute, mockScenario(brief).blueprint.oneOffRoute);
           assert.equal(blueprint.mainStory.climax,undefined);
           assert.equal(blueprint.encounters[0].waitingFor,mockScenario(brief).blueprint.preparation.puzzles[0].title);
           assert.equal(blueprint.encounters[0].monsterKeys,undefined);
           assert.match(body.instructions,/Do not stage the final confrontation yet/);
           assert.match(body.instructions, /Aim for about 3 hour/);
           assert.match(body.instructions, /This one-off has a required final battle/);
           const referenceLine = body.instructions.split("## Prior public references\n")[1].split("\n")[0];
          const { npcs, places } = JSON.parse(referenceLine);
          assert.deepEqual(npcs.map(({ name }: { name: string }) => name), ["Mara Vell"]);
          assert.match(npcs[0].excerpts[0], /I'm Mara Vell/);
          assert.deepEqual(places.map(({ name }: { name: string }) => name), ["Drowned Lantern", "Marsh Causeway"]);
          assert.match(places[1].excerpts[0], /The ferryman calls that raised path the Marsh Causeway/);
          assert.ok(!body.input.some(({ content }: { content?: string }) => content?.includes("I'm Mara Vell")));
          return events({ type: "response.output_text.delta", delta: "You lean into the mist." }, {
            type: "response.completed",
            response: {
              output: [{
                type: "function_call", name: "assess_encounter", call_id: "test-preview",
                arguments: JSON.stringify({ monsters: [{ kind: "bandit", count: 1 }] }),
              }, {
                type: "function_call", name: "start_combat", call_id: "test-oversized-roster",
                arguments: JSON.stringify({ reason: "Bandits line the shore", fixedRoster: true, monsters: [{ kind: "bandit", count: 19 }] }),
              }, {
                type: "function_call", name: "roll_dice", call_id: "test-roll",
                arguments: JSON.stringify({ expression: "1d20", reason: "Search the ferry" }),
              }, {
                type: "function_call", name: "apply_damage", call_id: "test-damage",
                arguments: JSON.stringify({ targetId: heroId, amount: 3, reason: "A loose plank" }),
              }],
            },
          });
        }
        if (narrationRequests === 3) {
          assert.match(body.instructions, /After narrating a meaningful discovery/);
          const updateCall = (call_id: string, text: string) => ({
            type: "function_call", name: "record_quest_update", call_id,
            arguments: JSON.stringify({ questId, kind: "discovery", text }),
          });
          const checkpoint = (call_id: string, index: number, stage: string, text: string) => ({
            type: "function_call", name: "record_story_checkpoint", call_id,
            arguments: JSON.stringify({ index, stage, text }),
          });
          return events({ type: "response.output_text.delta", delta: `${ropeDiscovery} The ferry begins to drift.` }, {
            type: "response.completed",
             response: { output: [
               {
                 type: "function_call", name: "record_character_knowledge", call_id: "rope-discovery",
                 arguments: JSON.stringify({ fact: ropeDiscovery, characterIds: [heroId] }),
               },
               updateCall("test-hidden-note", "Brother Ansel plans to betray the party."),
              updateCall("test-public-note", ropeDiscovery),
              updateCall("test-duplicate-note", ropeDiscovery),
              checkpoint("test-unrevealed-checkpoint", 0, "resolved", "The bell is sealed."),
              checkpoint("test-missing-act", 1, "discovery", ropeDiscovery),
              checkpoint("test-checkpoint", 0, "discovery", ropeDiscovery),
              checkpoint("test-earlier-stage", 0, "lead", ropeDiscovery),
              {
                type: "function_call", name: "ask_player", call_id: "test-decision",
                  arguments: JSON.stringify({
                    playerId: null, question: "How do you handle the drifting ferry?",
                    story: { danger: "The ferry begins to drift.", fact: ropeDiscovery, callback: { quote: ropeDiscovery } },
                    suggestions: ["Secure the rope", "Warn the ferryman", "Move away from the rail"],
                    suggestionChecks: [null, null, null],
                  }),
              },
            ] },
          });
        }
        if (narrationRequests === 4) {
          assert.ok(!body.input.some(({ type }: { type: string }) => type === "function_call_output"));
          assert.match(body.instructions, /Secure the rope/);
           assert.match(body.instructions, /Warn the ferryman/);
           assert.match(body.instructions, /"suggestions":\["Move away from the rail"\]/);
          return events({ type: "response.output_text.delta", delta: "You reach for the loose rope." },
            { type: "response.completed", response: { output: [
              {
                type: "function_call", name: "roll_dice", call_id: "test-current",
                arguments: JSON.stringify({ expression: "1d6", reason: "Strength of the current" }),
              },
              {
                type: "function_call", name: "set_party_scenes", call_id: "test-scenes",
                arguments: JSON.stringify({ scenes: splitScenes }),
              },
              {
                type: "function_call", name: "ask_player", call_id: "test-scene-prompt",
                arguments: JSON.stringify({
                   playerId: null, scene: "the ferry", question: "What do you do with the rope?",
                    suggestions: ["Hand the ferryman the loose end", "Call to the wharf"], suggestionChecks: [null, null],
                }),
              },
            ] } });
        }
        if (narrationRequests === 6) {
          assert.match(body.instructions, /"text":"Hand the ferryman the loose end","plannedCheck":null/);
          return events({ type: "response.completed", response: { output: [{
            type: "function_call", name: "request_skill_check", call_id: "unnecessary-check",
            arguments: JSON.stringify({ characterId: heroId, skill: "athletics", dc: 10, reason: "Hand over the rope" }),
          }] } });
        }
         if (narrationRequests > 6 && narrationRequests < 5 + ferryRounds) {
           assert.match(body.instructions, /4–6 short paragraphs/);
           assert.match(body.instructions, /Resolve only the submitted actions at the ferry/);
           return events({ type: "response.output_text.delta", delta: "The ferryman braces the rope against the rail." },
             { type: "response.completed", response: { output: [] } });
         }
        if (narrationRequests === 6 + ferryRounds) {
           assert.ok(body.input[0].tools.some(({ name }: { name: string }) => name === "request_skill_check"));
           assert.match(body.instructions, /"plannedCheck":\{"skill":"investigation","dc":15,"reason":"Examine the scarf for clues"\}/);
          return events({ type: "response.completed", response: { output: [{
            type: "function_call", name: "request_skill_check", call_id: "scarf-check",
            arguments: JSON.stringify({ characterId: lookoutId, skill: "investigation", dc: 15, reason: "Examine the scarf for clues" }),
          }] } });
        }
         if (narrationRequests === 7 + ferryRounds) {
           assert.match(body.instructions, /Investigation check for .*Examine the scarf for clues/);
           assert.match(body.instructions, /"plannedCheck":\{"skill":"investigation","dc":15,"reason":"Examine the scarf for clues"\}/);
           return events({ type: "response.output_text.delta", delta: scarfDiscovery },
             { type: "response.completed", response: { output: [{
               type: "function_call", name: "record_character_knowledge", call_id: "scarf-discovery",
               arguments: JSON.stringify({ fact: scarfDiscovery, characterIds: [lookoutId] }),
             }, outcomes(scarfDiscovery)] } });
         }
         if (narrationRequests === 8 + ferryRounds) {
           assert.match(body.instructions, /use the bystander argument/);
           assert.match(body.instructions, /I swing my sword at the older woman/);
           assert.match(body.instructions, /Put the buildup in leadIn as one or two short read-aloud paragraphs/);
           return events({ type: "response.completed", response: { output: [{
            type: "function_call", name: "start_combat", call_id: "bystander-initiative",
             arguments: JSON.stringify({
               reason: "A confrontation on the wharf", bystander: "The older woman",
                leadIn: combatOpening.join("\n\n"),
               surprise: { heroIds: [], monsterIndices: [0] },
             }),
          }] } });
        }
          if (narrationRequests === 9 + ferryRounds) {
            assert.match(body.instructions, /Won\. Carry the victory forward/);
            assert.match(body.instructions, /narrate a short epilogue in a separate closing paragraph/);
            return events({ type: "response.output_text.delta", delta: `${bellEnding}\n\n${bellEpilogue}` }, {
              type: "response.completed", response: { output: [
                {
                  type: "function_call", name: "record_story_checkpoint", call_id: "missing-quest-status",
                  arguments: JSON.stringify({ index: 0, stage: "resolved", text: bellEnding, epilogue: bellEpilogue }),
                },
                {
                  type: "function_call", name: "record_story_checkpoint", call_id: "wrong-epilogue",
                  arguments: JSON.stringify({ index: 0, stage: "resolved", text: bellEnding, epilogue: bellEnding, questStatus: "completed" }),
                },
             ] },
           });
        }
          if (narrationRequests === 10 + ferryRounds) {
            const results = new Map(body.input.filter(({ type }: { type: string }) => type === "function_call_output")
              .map(({ call_id, output }: { call_id: string; output: string }) => [call_id, JSON.parse(output).error]));
            assert.match(String(results.get("missing-quest-status")), /whether the starting quest was completed or failed/);
            assert.match(String(results.get("wrong-epilogue")), /separate closing paragraph/);
            return events({ type: "response.completed", response: { output: [{
              type: "function_call", name: "record_story_checkpoint", call_id: "final-quest-status",
              arguments: JSON.stringify({ index: 0, stage: "resolved", route: 0, text: bellEnding.replace("town's","town’s"), epilogue: bellEpilogue, questStatus: "completed" }),
            }] } });
        }
        const preview = body.input.find((item: { call_id?: string; output?: string }) =>
          item.call_id === "test-preview" && "output" in item);
        assert.equal(JSON.parse(preview.output).ok, true);
        const recovery = body.input.find((item: { call_id?: string; output?: string }) =>
          item.call_id === "test-oversized-roster" && "output" in item);
        assert.equal(JSON.parse(recovery.output).code, "encounter_replan");
        const roll = body.input.find((item: { call_id?: string; output?: string }) =>
          item.call_id === "test-roll" && "output" in item);
        assert.equal(roll.call_id, "test-roll");
        assert.equal(JSON.parse(roll.output).ok, true);
        await narrationGate;
        return new Response(new ReadableStream({
          async start(controller) {
            const encoder = new TextEncoder();
            const send = (item: object) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(item)}\r\n\r\n`));
            send({ type: "response.output_text.delta", delta: "[[sc" });
            send({ type: "response.output_text.delta", delta: "ene: A foggy ferry deck.]]\nYou f" });
            send({ type: "response.output_text.delta", delta: "ind the missing rope on the ferry." });
            await responseGate;
            send({ type: "response.completed", response: { output: [outcomes("You find the missing rope on the ferry.")] } });
            controller.close();
          },
        }));
      }
      default:
        throw new Error(`Unexpected fetch: ${String(url)}`);
    }
  });

  const denied = await app.inject({
    method: "POST", url: "/api/chatgpt/connect", headers: local, payload: {}, remoteAddress: "192.168.1.2",
  });
  assert.equal(denied.statusCode, 403);
  const otherOrigin = await app.inject({
    method: "POST", url: "/api/chatgpt/connect", headers: { ...local, origin: "https://example.net" }, payload: {},
  });
  assert.equal(otherOrigin.statusCode, 403);
  const signIn = await app.inject({ method: "POST", url: "/api/chatgpt/connect", headers: local, payload: {} });
  assert.equal(signIn.statusCode, 200, signIn.body);
  const authorize = new URL(signIn.json().url);
  assert.equal(authorize.origin, issuer);
  assert.equal(authorize.searchParams.get("client_id"), "dynamic_agent_client");
  nonce = authorize.searchParams.get("nonce")!;
  challenge = authorize.searchParams.get("code_challenge")!;
  const callback = `/auth/callback?code=test-code&client_id=${clientId}&state=${authorize.searchParams.get("state")}`;
  assert.equal((await app.inject({ url: callback, headers: local })).statusCode, 400);
  const cookie = String(signIn.headers["set-cookie"]).split(";")[0];
  const signedIn = await app.inject({ url: callback, headers: { ...local, cookie } });
  assert.equal(signedIn.headers.location, `${local.origin}/#/dm?chatgpt=connected`);
  assert.equal((await app.inject({ url: callback, headers: { ...local, cookie } })).statusCode, 400);
  const status = (await app.inject({ url: "/api/chatgpt", headers: local })).json();
  assert.deepEqual(status, { activeClientId: clientId, connected: true, needsConsent: false,
    accounts: [{ clientId, email: "host@example.test" }] });

  const modelUrl = "/api/chatgpt/models";
  const chooseModel = (model: string | null, accountId = clientId) => app.inject({
    method: "PATCH", url: modelUrl, headers: local, payload: { clientId: accountId, model },
  });
  const worker=await import(new URL("../src/chatgpt-auth.ts?worker",import.meta.url).href);
  const hostAuth=await import("../src/chatgpt-auth");
  assert.notEqual(worker.chatGptAccess,hostAuth.chatGptAccess);
  const access=await Promise.all([worker.chatGptAccess(),hostAuth.chatGptAccess()]);
  assert.equal(refreshes,1);
  assert.ok(access.every(a=>a.token==="test-access"));
  const options = await app.inject({ url: modelUrl, headers: local });
  assert.equal(options.statusCode, 200, options.body);
  assert.deepEqual(options.json().models, [
    { slug: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
    { slug: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
  ]);
  assert.equal(options.json().recommendedModel, expectedModel);
  await t.test("a prepared story skips drafting and confines optional flavor to one request",async()=>{
    const {NewCampaignSchema}=await import("@dnd/shared");
    const {generateScenario}=await import("../src/scenario");
    const input=NewCampaignSchema.parse({preparedAdventure:"remembered-glass",oneOffHours:1,
      levelRange:{min:3,max:3},partyRange:{min:2,max:4}});
    const original=await generateScenario(input);
    assert.equal(flavorRequests,0);
    const flavored=await generateScenario({...input,flavor:"A playful winter morning"});
    assert.equal(flavorRequests,1);
    assert.equal(draftRequests,0);
    assert.match(flavored.scenario.openingScene,/sparrow/);
    assert.match(flavored.scenario.worldIntroduction,/snow/);
    // Both opening lengths carry the selected public setting. All other
    // plan data, including every observation and encounter, stays identical.
    const detail=flavored.scenario.worldIntroduction.slice(original.scenario.worldIntroduction.length).trim();
    assert.match(detail,/snow/);
    assert.deepEqual(flavored.plan,{...original.plan,prepared:{
      ...original.plan.prepared,shortWorld:`${original.plan.prepared!.shortWorld} ${detail}`,
    }});
    const {refreshAdventure}=await import("../src/prepared-adventure");
    const {campaignLobby}=await import("../src/campaign-lobby");
    const {campaign}=campaignLobby(input,flavored);
    const refreshed=refreshAdventure(flavored.plan,{...campaign,joinCode:"LOCAL"});
    assert.equal(refreshed?.scenario.worldIntroduction,flavored.scenario.worldIntroduction);
    assert.equal(refreshed?.scenario.openingScene,flavored.scenario.openingScene);
    assert.equal(flavorRequests,1);
  });
  await t.test("consent tool stages a witnessed invitation without moving anyone or publishing tool events",async()=>{
    const {runDmTurn}=await import("../src/dm");
    const {buildTools}=await import("../src/tools");
    const {benchmarkParty}=await import("../src/combat-benchmark-party");
    const scenario=mockScenario(brief);
    const plan=CampaignPlanSchema.parse({...scenario.blueprint,...brief,ruleset:RULESET});
    const [from,to]=plan.areas;
    plan.routes=[{from:from.id,to:to.id,description:"A ferry crosses."}];
    plan.npcs[0]={...plan.npcs[0],name:"Mara Bell",areaId:from.id,role:"Baker"};
    plan.preparation!.developments=[];
    const party=benchmarkParty(2,3,["fighter","rogue"]);
    const [hero]=party;
    hero.name="Ada";
    const players=party.map(({playerId,campaignId,name,id,createdAt})=>
      ({id:playerId!,campaignId,name,characterId:id,createdAt,role:"player" as const}));
    const context={party,players,actor:players[0],actingCharacter:null,combat:null,
      campaign:{...brief,id:hero.campaignId,joinCode:"LOCAL",summary:scenario.quest,
        createdAt:hero.createdAt,updatedAt:hero.createdAt},
      saveCharacter:()=>assert.fail(),saveCombat:()=>assert.fail(),appendSummary:()=>assert.fail()};
    const actions=[{actionId:"invite",playerId:hero.playerId!,characterId:hero.id,text:"See whether Mara would join our outbound party."}];
    const witnesses=players.map(p=>p.id);
    const memory=rememberScene(emptyMemory(),{areaId:to.id,location:to.name,witnesses},"The party examines the landing.");
    memory.relationships=[{npc:0,facet:"knowledge",witnesses,quote:"Mara explains the crossing."}];
    const {submitStoryRound}=await import("../src/story-adjudication");
    const view={areaId:from.id,location:from.name,witnesses};
    const submit=()=>submitStoryRound(plan,memory,view,party,{actions,party:true,results:[]});
    submit();
    let draft="",calls=0;
    let invitation="";
    const tools=buildTools(context,(input,_,story)=>{
      if (!invitation) {
        assert.equal(input.playerId,hero.playerId);
        invitation=input.suggestions[0];
        assert.equal(invitation,`Ask Mara to accompany the party to ${to.name}`);
        assert.equal(story?.outcomes?.[0].status,"deferred");
      } else assert.equal(input.suggestions[0],`Travel to ${to.name}`);
      trackActions(memory,from.name,{party:true,actions,results:[]},story?.outcomes,undefined,false,false,witnesses,["Ada"],from.id,plan);
      return null;
    },true,{storyMemory:true,outgoingProse:()=>draft});
    const run=()=>runDmTurn({context,plan,memory,tools,history:[],skillActions:actions,localCheck:true,
      progress:{currentAreaId:from.id,quests:[],revision:1,areas:[],paths:[],elapsedMinutes:0,exploration:[]},
      onRequest:()=>calls++,onEvent:e=>{if(e.type==="text") draft+=e.value; else assert.fail(e.type);}});
    assert.deepEqual((await run()).toolEvents,[]);
    assert.equal(calls,1);
    assert.equal(pendingJourney(plan,memory,from.id,witnesses),undefined);
    assert.equal(memory.actions?.[0].proposedJourney?.to,to.id);
    const {CampaignPlaySchema}=await import("@dnd/shared");
    const {journeyOptions,resumeInvitation}=await import("../src/story-state");
    const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
    const retry=(text:string,playerId=hero.playerId!,audience=witnesses)=>{
      const a={...actions[0],actionId:"fresh",playerId,text};
      resumeInvitation(plan,saved,from.id,party,audience,a);
      return a.actionId;
    };
    assert.equal(retry("Yes"),"fresh");
    assert.equal(retry(invitation,players[1].id),"fresh");
    assert.equal(retry(invitation,hero.playerId!,[hero.playerId!]),"fresh");
    assert.equal(retry(invitation),"invite");
    saved.relationships![0].witnesses=[hero.playerId!];
    assert.deepEqual(journeyOptions(plan,saved,from.id,party,new Set()),[]);
    saved.relationships![0].witnesses=witnesses;
    saved.scenes[0].witnesses=[hero.playerId!];
    assert.deepEqual(journeyOptions(plan,saved,from.id,party,new Set()),[]);
    draft="";
    actions[0]={...actions[0],actionId:"confirm",text:invitation};
    submit();
    assert.equal(actions[0].actionId,"invite");
    const result=await run();
    assert.equal(calls,2);
    assert.deepEqual(result.toolEvents,[]);
    assert.equal(result.text,draft);
    assert.equal(pendingJourney(plan,memory,from.id,witnesses)?.to,to.id);
    assert.equal(memory.actions?.length,1);
    assert.equal(memory.actions?.[0].proposedJourney,undefined);
    assert.ok(!memory.relationships.some(r=>r.facet==="location"));
  });
  await t.test("the first nested stream error stops evaluation on quota without leaking provider text",async()=>{
    const {generateWithChatGpt}=await import("../src/chatgpt-responses");
    const {auditRequest,ProviderQuotaError}=await import("../src/provider-interruption");
    let calls=0;
    await assert.rejects(auditRequest("fixture",10000,async signal=>{
      calls++;
      return generateWithChatGpt("fixture","test",z.object({}),{schemaName:"quota_fixture",signal});
    }),error=>error instanceof ProviderQuotaError && error.message.includes("plan limit") &&
      !error.message.includes("private provider detail"));
    assert.equal(calls,1);
  });
  await t.test("a gateway failure retries only the current packet once and preserves the roll",async()=>{
    const {streamWithChatGpt}=await import("../src/chatgpt-responses");
    let rolls=0,requests=0;
    const turn=async()=>{
      const stream=streamWithChatGpt("gateway regression",[],{
        check:{inputSchema:z.object({}),execute:async()=>({roll:++rolls})}
      },()=>requests++);
      for await (const _ of stream) { /* consume through completion */ }
    };
    await turn();
    assert.equal(requests,3);
    assert.equal(rolls,1);
    assert.equal(gatewayPackets[1],gatewayPackets[2]);
    assert.equal(JSON.parse(gatewayPackets[2]).input.at(-1).output,'{"roll":1}');
    await assert.rejects(turn,/HTTP 502/);
    assert.equal(requests,5);
    assert.equal(gatewayPackets.length,5);
  });
  assert.equal((await chooseModel("hidden-model")).statusCode, 400);
  assert.equal((await chooseModel(null, "different-account")).statusCode, 409);
  assert.equal((await app.inject({
    method: "PATCH", url: modelUrl, headers: { ...local, origin: "https://example.net" },
    payload: { clientId, model: "gpt-6.2-sol" },
  })).statusCode, 403);

   expectedBrief = { name: brief.name, setting: brief.setting, tone: brief.tone, premise: brief.premise };
  const created = await app.inject({
    method: "POST", url: "/api/campaigns",
    headers: { ...local, accept: CAMPAIGN_CREATION_STREAM },
    payload: brief,
  });
  assert.equal(created.statusCode, 200, created.body);
  assert.match(String(created.headers["content-type"]), /^application\/x-ndjson/);
  const creationEvents = created.body.trim().split("\n").filter(line => line.trim()).map((line) => JSON.parse(line) as CampaignCreationEvent);
  const progressEvents=creationEvents.slice(0,-1);
  const reviewSteps=progressEvents.filter(e=>e.type==="progress" && (e.stage==="endings" || e.stage==="rehearsing"));
  assert.deepEqual(reviewSteps,Array.from({length:6},()=>[
    {type:"progress",stage:"endings"},{type:"progress",stage:"rehearsing"},
  ]).flat());
  assert.deepEqual(progressEvents.filter(e=>!reviewSteps.includes(e)), [
    ...["story","editing","discoveries","editing"].map(stage=>({type:"progress",stage})),
    { type: "progress", stage: "drafting" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "retrying" },
    { type: "progress", stage: "checking" },
    { type: "progress", stage: "reading" },
    { type: "progress", stage: "saving" },
  ]);
  const complete = creationEvents.at(-1);
  assert.ok(complete?.type === "complete");
  const host = complete.session;
  assert.equal(host.state.play.session.status, "lobby");
  assert.equal(host.state.play.session.storyLanguage, "youth");
  questId = host.state.play.progress.quests[0].id;
  assert.deepEqual(host.state.messages, []);
  assert.doesNotMatch(host.state.campaign.summary, /Brother Ansel/);

  const scenarioPrompt = "Start in a flooded village during harvest. ".repeat(14).trim();
  expectedBrief = { scenarioPrompt };
  const custom = await app.inject({
    method: "POST", url: "/api/campaigns", headers: local,
    payload: { scenarioPrompt, partyRange: brief.partyRange, levelRange: { min: 3, max: 3 } },
  });
  assert.equal(custom.statusCode, 200, custom.body);
  const customCampaign = custom.json<SessionResponse>().state.campaign;
  assert.equal(customCampaign.setting, brief.setting);
  assert.equal(customCampaign.tone, brief.tone);
  assert.equal(customCampaign.premise, mockScenario(brief).premise);
  const customPlan = getCampaignPlay(customCampaign.id).plan!;
  const customClimax = customPlan.mainStory.climax!;
  assert.notEqual(customClimax.routes![0].objective!.condition,customClimax.routes![1].objective!.condition);
  assert.equal(customPlan.preparation!.branches![0].followUps![0].condition,customClimax.routes![1].objective!.condition);
  const originalBlueprint = mockScenario({ ...brief, oneOffHours: 1 }).blueprint;
  assert.deepEqual(customPlan.oneOffRoute, originalBlueprint.oneOffRoute);
  assert.equal(customClimax.encounterIndex, originalBlueprint.mainStory.climax.encounterIndex);
  assert.equal(customClimax.requiredBattle?.leverage, originalBlueprint.mainStory.climax.requiredBattle?.leverage);
  assert.deepEqual(customPlan.encounters[customClimax.encounterIndex]!.monsterKeys, ["homunculus", "homunculus", "homunculus"]);
  assert.equal(customPlan.encounters[customClimax.encounterIndex]!.setup, "The homunculi stir beside the bell seal.");
  assert.equal(customClimax.requiredBattle?.opposition, "The homunculi attack anyone reaching for the seal.");
  assert.equal(draftRequests, 6);
  assert.equal(roleRepairs,1);
  assert.equal(repairs,2);
  assert.equal(imageAttempts,2);
  assert.equal(interruptedAudit,true);
  assert.equal(dependencyReviewed,true);
  assert.equal(lossReviewed,true);
  assert.equal(attemptsAfterRepair,8);

  const joined = await app.inject({
    method: "POST", url: "/api/join", remoteAddress: "192.168.1.2",
    payload: { code: host.state.campaign.joinCode, name: "Scout" },
  });
  assert.equal(joined.statusCode, 200, joined.body);
  const player = joined.json<SessionResponse>();
  assert.equal(player.state.campaign.premise, mockScenario(brief).premise);
  const hostHeaders = { authorization: `Bearer ${host.token}` };
  const started = await app.inject({
    method: "PATCH", url: "/api/table/session", headers: hostHeaders, payload: { status: "active" },
  });
  assert.equal(started.statusCode, 200, started.body);
  const opening = (await app.inject({ url: "/api/table", headers: hostHeaders })).json<TableState>().messages[0];
  assert.match(opening.content, /^\*\*The world\*\*/);
  assert.match(opening.content, /woman in a blue apron[\s\S]*“I'm Mara Vell/);
  for (const content of [
    "The ferryman calls that raised path the Marsh Causeway.",
    ...Array<string>(40).fill("Rain patters against the window."),
  ]) {
    insertMessage({
      id: randomUUID(), campaignId: host.state.campaign.id,
      role: "assistant", authorId: null, authorName: "Dungeon Master",
      content, createdAt: new Date().toISOString(), toolEvents: [],
    });
  }
  const chosen = await chooseModel("gpt-6.2-sol");
  assert.equal(chosen.statusCode, 200, chosen.body);
  assert.equal(chosen.json().effectiveModel, "gpt-6.2-sol");
  const stored = JSON.parse(readFileSync(path.join(directory, "Lorekeeper", "chatgpt-8787.json"), "utf8"));
  assert.equal(stored.accounts[0].dmModel, "gpt-6.2-sol");
  expectedModel = "gpt-6.2-sol";
  const playerHeaders = { authorization: `Bearer ${player.token}` };
  const hero = await app.inject({
    method: "POST", url: "/api/table/characters", headers: playerHeaders,
    payload: { name: "Scout", gender: "male", className: "rogue", ancestry: "Human" },
  });
  assert.equal(hero.statusCode, 200, hero.body);
  const scout = hero.json<Character>();
  heroId = scout.id;
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const feed = await connect(`${origin}/api/table/events?token=${encodeURIComponent(player.token)}`, {
    signal: AbortSignal.any([disconnect.signal, AbortSignal.timeout(10_000)]),
  });
  assert.equal(feed.status, 200);
  const reader = feed.body!.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
  const snapshot = JSON.parse((await reader.read()).value!.data) as TableEvent;
  assert.equal(snapshot.type, "snapshot");
  const round = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>().play.session.decision;
  assert.ok(round?.automatic);
  assert.equal(round.question, mockScenario(brief).openingDecision?.question);
  assert.deepEqual(round.suggestions, mockScenario(brief).openingDecision?.suggestions);
  env.openaiKey = "test-image-key";
  let illustratedMessageId: string | undefined;
  const action = await app.inject({
    method: "POST", url: `/api/table/decisions/${round.id}/answer`, remoteAddress: "192.168.1.2",
    headers: playerHeaders,
    payload: { kind: "custom", content: "I search the ferry. Could that stranger be Brother Ansel?" },
  });
  assert.equal(action.statusCode, 202, action.body);
  try {
    for (;;) {
      const frame = await reader.read();
      assert.ok(!frame.done, "Expected damaged HP on the live feed");
      const event: TableEvent = JSON.parse(frame.value.data);
      assert.ok(!["text", "narration-draft", "scene-image"].includes(event.type), "Wait for validated outcomes");
      if (event.type === "tool-call" || event.type === "tool-result") {
        assert.notEqual(event.name, "assess_encounter");
        assert.notEqual(event.name, "start_combat");
      }
      if (event.type !== "state" || !event.characters.some(({ id, hp }) => id === heroId && hp === scout.hp - 3)) continue;
      const during = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>();
      assert.equal(during.turn.mode, "resolving");
      assert.ok(!during.messages.some(({ content }) => content === ferryOutcome));
      break;
    }
    finishNarration();
    finishResponse();
    for (;;) {
      const frame = await reader.read();
      assert.ok(!frame.done, "Expected narration to continue after the tool call");
      const event: TableEvent = JSON.parse(frame.value.data);
      if (event.type === "text") assert.equal(event.value, ferryOutcome);
      if (event.type === "scene-image") {
        illustratedMessageId = event.messageId;
        const image = await app.inject({ url: `/api/table/scene-images/${event.messageId}`, headers: playerHeaders });
        assert.equal(image.statusCode, 200);
        break;
      }
    }
  } finally {
    finishNarration();
    finishResponse();
    env.openaiKey = "";
    disconnect.abort();
  }
  const settled = async (headers = hostHeaders) => {
    for (let attempt = 0; attempt < 50; attempt++) {
      const table = (await app.inject({ url: "/api/table", headers })).json<TableState>();
      if (table.turn.mode !== "resolving") return table;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("The table did not finish resolving.");
  };
  const table = await settled();
  assert.equal(table.messages.at(-1)?.content, ferryOutcome);
  assert.equal(table.messages.at(-1)?.id, illustratedMessageId);
  assert.equal(table.messages.at(-1)?.hasSceneImage, true);
  assert.deepEqual(table.messages.at(-1)?.narration, [ferryOutcome]);
  assert.equal(table.messages.at(-1)?.toolEvents[0]?.name, "roll_dice");
  assert.ok(!table.messages.at(-1)?.toolEvents.some(({ name }) => name === "assess_encounter" || name === "start_combat"));
  assert.ok(!table.combat?.active);
  assert.equal(table.characters.find(({ id }) => id === heroId)?.hp, scout.hp - 3);
  assert.equal(refreshes, 1);
  assert.equal(narrationRequests, 2);

  for (const status of ["paused", "active"]) {
    const result = await app.inject({
      method: "PATCH", url: "/api/table/session", headers: hostHeaders, payload: { status },
    });
    assert.equal(result.statusCode, 200, result.body);
  }
  const resumed = (await app.inject({ url: "/api/table", headers: hostHeaders })).json<TableState>();
  assert.match(resumed.messages.at(-1)!.content, /You searched the ferry and found the missing rope\./);

  const automatic = await chooseModel(null);
  assert.equal(automatic.statusCode, 200, automatic.body);
  assert.equal(automatic.json().savedModel, null);
  assert.equal(automatic.json().effectiveModel, "gpt-6.1-terra");
  expectedModel = "gpt-6.1-terra";
  const secondPlayer = (await app.inject({
    method: "POST", url: "/api/join", payload: { code: host.state.campaign.joinCode, name: "Lookout" },
  })).json<SessionResponse>();
  assert.equal((await app.inject({
    method: "POST", url: "/api/table/characters", headers: { authorization: `Bearer ${secondPlayer.token}` },
    payload: { name: "Lookout", gender: "female", className: "fighter", ancestry: "Human" },
  })).statusCode, 200);
  splitScenes = [
    { location: "the ferry", playerIds: [player.state.me.id] },
    { location: "the wharf", playerIds: [secondPlayer.state.me.id] },
  ];
  assert.equal((await app.inject({
    method: "PATCH", url: "/api/table/decision-settings", headers: hostHeaders, payload: { seconds: 60 },
  })).statusCode, 200);
  const direction = await app.inject({
    method: "POST", url: "/api/table/actions", headers: hostHeaders, payload: { content: "Let the party choose what to do." },
  });
  assert.equal(direction.statusCode, 202, direction.body);
  const waiting = await settled();
  assert.equal(narrationRequests, 3);
  const prompt = waiting.play.session.decision;
  assert.ok(prompt);
  assert.equal(prompt.playerId, null);
  assert.equal(prompt.waitingPlayerIds.length, 2);
  assert.equal(prompt.timer, undefined);
   assert.equal(waiting.messages.at(-1)?.content, `${ropeDiscovery} The ferry begins to drift.`);
   assert.deepEqual(waiting.messages.at(-1)?.toolEvents, []);
   assert.equal(getCampaignPlay(host.state.campaign.id).narrative?.scenes[0].danger, "The ferry begins to drift.");
   assert.ok(!("narrative" in waiting.play));
   const expectedUpdates = [{ kind: "discovery", text: ropeDiscovery }];
    assert.deepEqual(waiting.play.progress.quests[0].updates, expectedUpdates);
    assert.deepEqual(waiting.play.progress.storyStages, ["discovery"]);
   const playerJournal = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>();
   assert.deepEqual(playerJournal.play.progress.quests[0].updates, expectedUpdates);
    assert.equal(playerJournal.play.progress.storyStages, undefined);
    assert.equal(playerJournal.play.progress.revision, table.play.progress.revision + 2);
  const answer = (token: string, content: string) => app.inject({
    method: "POST", url: `/api/table/decisions/${prompt.id}/answer`,
    headers: { authorization: `Bearer ${token}` }, payload: { kind: "custom", content },
  });
  assert.equal((await answer(player.token, "Secure the rope")).statusCode, 202);
  assert.equal(narrationRequests, 3);
  assert.equal((await answer(secondPlayer.token, "Warn the ferryman")).statusCode, 202);
   let outcome = await settled();
   assert.equal(narrationRequests, 5);
   assert.deepEqual(outcome.play.progress.quests[0].updates, expectedUpdates);
  assert.equal(outcome.play.session.partyScenes?.[0].location, "the ferry");
   const beats = ["You reach for the loose rope.", "Lookout warns the ferryman. Together he and Scout secure the rope."];
   assert.equal(outcome.messages.at(-1)?.content, beats.join("\n\n"));
   assert.deepEqual(outcome.messages.at(-1)?.narration, storyNarration(beats.join("\n\n")));
   assert.equal(outcome.messages.at(-1)?.toolEvents.filter(({ name }) => name === "roll_dice").length, 1);
  assert.equal((await app.inject({
     method: "PATCH", url: "/api/table/story-detail", headers: hostHeaders, payload: { storyDetail: "rich" },
  })).statusCode, 200);
  const setStoryLanguage = (headers: { authorization: string }, storyLanguage: string) => app.inject({
    method: "PATCH", url: "/api/table/story-language", headers, payload: { storyLanguage },
  });
  assert.equal((await setStoryLanguage(playerHeaders, "children")).statusCode, 403);
  assert.equal((await setStoryLanguage(hostHeaders, "invalid")).statusCode, 400);
  assert.equal((await setStoryLanguage(hostHeaders, "children")).statusCode, 200);
  narrationLanguage = /Write for children who are early readers/;
  for (let round = 0; round < ferryRounds; round++) {
    const next = outcome.play.session.decision;
    assert.equal(next?.scene, "the ferry");
    assert.equal((await app.inject({
      method: "POST", url: `/api/table/decisions/${next.id}/answer`, headers: playerHeaders,
       payload: round === 0 ? { kind: "suggestion", index: 0 } : { kind: "custom", content: "I ask the ferryman if he needs anything else." },
    })).statusCode, 202);
     outcome = await settled();
     assert.equal(outcome.play.session.decision?.skillCheck, undefined);
  }
  assert.equal(narrationRequests, 5 + ferryRounds);
  assert.equal(getCampaignPlay(host.state.campaign.id).narrative?.custody?.find(c => c.item === "loose end")?.holder,"ferryman");
  assert.equal(outcome.play.session.partyScenes?.[0].location, "the wharf");
  assert.equal(outcome.play.session.decision?.question, "What do you do by the mooring post?");
  assert.deepEqual(outcome.play.session.decision?.suggestions, [
     "Inspect the scarf for clues", "Call to the ferryman", "Read the current from the wharf",
  ]);
  assert.ok(!("suggestionChecks" in outcome.play.session.decision!));
  assert.deepEqual(outcome.play.session.decision?.playerIds, [secondPlayer.state.me.id]);
  assert.ok(outcome.play.session.decision?.timer && "endsAt" in outcome.play.session.decision.timer);
  const { endsAt, serverTime } = outcome.play.session.decision.timer;
  assert.ok(endsAt - serverTime > 59_000 && endsAt - serverTime <= 60_000);
  const ferry = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>();
  assert.equal(ferry.play.session.decision?.question, null);
  assert.equal(ferry.play.session.decision?.timer, undefined);
  const passage = outcome.messages.slice(-2).flatMap((message) => message.narration ?? []);
  assert.deepEqual(outcome.messages.at(-1)?.privateTo, [secondPlayer.state.me.id]);
  assert.ok(!ferry.messages.some(({ content }) => content.includes("You're still watching the mooring post.")));
  assert.equal(passage.length, 2);
  assert.equal(passage[0], "The ferryman braces the rope against the rail.");
  assert.match(passage[1], /the wharf.*Lookout/);
  assert.ok(!passage.join(" ").includes("You're still watching the mooring post."));

  lookoutId = outcome.players.find(({ id }) => id === secondPlayer.state.me.id)!.characterId!;
  const lookoutHeaders = { authorization: `Bearer ${secondPlayer.token}` };
  assert.equal((await app.inject({
    method: "POST", url: `/api/table/decisions/${outcome.play.session.decision.id}/answer`, headers: lookoutHeaders,
     payload: { kind: "suggestion", index: 0 },
  })).statusCode, 202);
  const pending = await settled();
  assert.equal(narrationRequests, 6 + ferryRounds);
  assert.equal(pending.play.session.decision?.skillCheck?.skill, "investigation");
  assert.equal(pending.play.session.decision?.timer, undefined);
  assert.equal(pending.play.session.spotlightRounds, undefined);
  const investigationRoll = t.mock.method(Math, "random", () => 0.99);
  assert.equal((await app.inject({
    method: "POST", url: `/api/table/decisions/${pending.play.session.decision.id}/answer`, headers: lookoutHeaders,
    payload: { kind: "roll" },
  })).statusCode, 202);
  const inspected = await settled();
  investigationRoll.mock.restore();
  assert.ok((await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>().messages
    .some(({ content }) => content.includes(scarfDiscovery)));
  assert.equal(narrationRequests, 7 + ferryRounds);
  assert.equal(inspected.play.session.spotlightRounds, 1);
    assert.equal(inspected.messages.at(-1)?.content, scarfDiscovery);
   assert.equal(inspected.messages.at(-2)?.toolEvents[0]?.name, "ability_check");
    assert.deepEqual(inspected.play.session.decision?.suggestions, ["Call to the ferryman", "Read the current from the wharf"]);

   assert.equal((await app.inject({
     method: "PATCH", url: "/api/table/initiative-settings", headers: hostHeaders, payload: { manualInitiative: true },
   })).statusCode, 200);
   const initiativeRolls = [0, 0.95];
   const initiativeRandom = t.mock.method(Math, "random", () => initiativeRolls.shift() ?? 0);
   assert.equal((await app.inject({
     method: "POST", url: `/api/table/decisions/${inspected.play.session.decision!.id}/answer`, headers: lookoutHeaders,
    payload: { kind: "custom", content: "I swing my sword at the older woman." },
  })).statusCode, 202);
  const confrontation = await settled();
  assert.equal(narrationRequests, 8 + ferryRounds);
  assert.deepEqual(confrontation.combat?.combatants.filter(({ kind }) => kind === "monster")
    .map(({ name }) => name), ["The older woman"]);
   const openingMessage = confrontation.messages.find(({ toolEvents }) =>
     toolEvents.some(({ name }) => name === "start_combat"));
   assert.equal(openingMessage?.narration?.join(" "), combatOpening.join(" "));

   assert.ok(confrontation.combat?.turn);
   assert.equal(confrontation.turn.activeCombatantId, null);
   const [waitingHero, ...otherHeroes] = confrontation.combat.combatants.filter(({ awaitingInitiative }) => awaitingInitiative);
   assert.equal(waitingHero?.playerId, secondPlayer.state.me.id);
   assert.equal(otherHeroes.length, 0);
   assert.equal((await app.inject({
     method: "POST", url: "/api/table/combat/initiative", headers: lookoutHeaders,
     payload: { encounterId: confrontation.combat.turn.id, characterId: waitingHero.id },
   })).statusCode, 200);
   initiativeRandom.mock.restore();
   const activeCombat = (await settled()).combat;
   assert.ok(activeCombat?.turn);
   const dodge = await app.inject({
     method: "POST", url: "/api/table/combat/actions", headers: lookoutHeaders,
     payload: { kind: "dodge", turnId: activeCombat.turn.id },
  });
  assert.equal(dodge.statusCode, 200, dodge.body);
  const dodgeId = dodge.json().rollMessage.id;
  let dodgeNarration: string[] | undefined;
  for (let attempt = 0; attempt < 50 && !dodgeNarration?.length; attempt++) {
    const current = await settled();
    dodgeNarration = current.messages.find(({ id }) => id === dodgeId)?.narration;
    if (!dodgeNarration?.length) await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.deepEqual(dodgeNarration, ["Lookout shifts her weight, ready to duck aside."]);
  // A long fight can fill both the model window and the entire public history page.
  for (let round = 2; round <= 85; round++) {
    insertMessage({
      id: randomUUID(), campaignId: host.state.campaign.id,
      role: "assistant", authorId: null, authorName: "Dungeon Master",
      content: "Lookout dodges.", narration: ["Lookout steps aside."],
      combatTurn: { id: randomUUID(), round, actor: "Lookout" },
      createdAt: new Date().toISOString(), toolEvents: [],
    });
  }
  insertMessage({
    id: randomUUID(), campaignId: host.state.campaign.id, privateTo: [secondPlayer.state.me.id],
    role: "assistant", authorId: null, authorName: "Dungeon Master",
    content: "Private wharf note", narration: ["Private wharf note"], createdAt: new Date().toISOString(), toolEvents: [],
  });
  const ended = await app.inject({ method: "POST", url: "/api/table/end-combat", headers: hostHeaders });
  assert.equal(ended.statusCode, 200, ended.body);
  const aftermath = await settled();
  assert.equal(aftermath.combat, null);
   const aftermathPassage = aftermath.messages.slice(-2).flatMap((message) => message.narration ?? []);
   assert.equal(aftermathPassage.length, 2);
   assert.equal(aftermathPassage[0], combatAftermath);
   assert.match(aftermathPassage[1], /the ferry.*Scout/);
    assert.equal(aftermath.play.session.decision?.question, "How do you steady the ferry?");
    assert.deepEqual(aftermath.play.session.decision?.playerIds, [player.state.me.id]);
   assert.equal((await app.inject({
     method: "POST", url: "/api/table/actions", headers: hostHeaders,
     payload: { content: "Bring the two groups back together." },
   })).statusCode, 202);
   const reunited = await settled();
   assert.equal(reunited.play.session.partyScenes, undefined);
   const reunion = reunited.play.session.decision!;
   assert.equal(reunion.suggestions.length, 3);
   const scoutPrompt = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>().play.session.decision!;
   const lookoutPrompt = (await app.inject({ url: "/api/table", headers: lookoutHeaders })).json<TableState>().play.session.decision!;
   assert.deepEqual(scoutPrompt.suggestions, ["Ask what happened while you were apart", "Secure the ferry"]);
   assert.deepEqual(scoutPrompt.suggestionIndices, [1, 2]);
   assert.deepEqual(lookoutPrompt.suggestions, ["Tell Scout about the token", "Secure the ferry"]);
   assert.deepEqual(lookoutPrompt.suggestionIndices, [0, 2]);
   const chooseRecap = (headers: { authorization: string }) => app.inject({
     method: "POST", url: `/api/table/decisions/${reunion.id}/answer`, headers,
     payload: { kind: "suggestion", index: 0 },
   });
   assert.equal((await chooseRecap(playerHeaders)).statusCode, 400);
   const recap = await chooseRecap(lookoutHeaders);
   assert.equal(recap.statusCode, 202, recap.body);
   assert.equal(recap.json().session.decision.ownAnswer.text, "Tell Scout about the token");
   const backup = await app.inject({ url: "/api/table/export", headers: hostHeaders });
   assert.equal(backup.statusCode, 200, backup.body);
   const imported = await app.inject({ method: "POST", url: "/api/campaigns/import", headers: local, payload: backup.json() });
   assert.equal(imported.statusCode, 201, imported.body);
   const copied = imported.json<SessionResponse>().state;
   const copiedLookout = copied.players.find(({ name }) => name === "Lookout")!;
   const copiedScout = copied.players.find(({ characterId }) => characterId &&
     copied.characters.some(({ id, name }) => id === characterId && name === "Scout"))!;
    const copiedPlay = getCampaignPlay(copied.campaign.id);
    assert.ok(copiedPlay.narrative?.actions?.some((entry) => entry.playerId === copiedLookout.id &&
      entry.check?.includes("Investigation") && entry.evidence === scarfDiscovery));
    assert.deepEqual(new Set(copiedPlay.narrative?.callbacks[0].witnesses), new Set([copiedScout.id, copiedLookout.id]));
     assert.equal(copiedPlay.characterKnowledge?.[0]?.fact,scarfDiscovery);
     assert.deepEqual(new Set(copiedPlay.characterKnowledge?.[0]?.characterIds),new Set([copiedScout.characterId,copiedLookout.characterId]));
    assert.equal(copiedPlay.characterKnowledge?.[1]?.fact, ropeDiscovery);
    assert.deepEqual(new Set(copiedPlay.characterKnowledge?.[1]?.characterIds),
      new Set([copiedScout.characterId, copiedLookout.characterId]));
   assert.deepEqual(copiedPlay.session.decision?.suggestionAudiences, [[copiedLookout.id], [copiedScout.id], null]);
   assert.equal((await app.inject({
     method: "DELETE", url: `/api/table/decisions/${reunion.id}`, headers: hostHeaders,
   })).statusCode, 200);
   assert.equal((await app.inject({
    method: "POST", url: "/api/table/actions", headers: hostHeaders,
    payload: { content: "Check the unanswered threat at the bell." },
  })).statusCode, 202);
  const unfinished = await settled();
  assert.ok(!unfinished.messages.some(({ content }) => content.includes("The last fitting rattles.")));
  assert.equal(unfinished.play.conclusion, undefined);
  assert.equal(unfinished.play.progress.quests[0].status, "active");
  assert.equal(wonStoryClimax(host.state.campaign.id), false);
  const finalScene = getCampaignPlay(host.state.campaign.id);
  // Same pre-ending save, separate tables. Only the production endpoint may
  // advance the quest, validate the epilogue and publish the final message.
  const fork = await app.inject({ url: "/api/table/export", headers: hostHeaders });
  for (const [status, command, text, epilogue] of [
    ["failed", "End the quest in failure", "The seal breaks and water fills the streets.", "By morning the inn stands empty."],
    ["partial", "End the quest with partial success", "The streets flood but the ferrymen save the residents.", "At dawn Mara serves breakfast on the hill."],
    ["abandoned", "Abandon the quest", "The party turns back and leaves the bell behind.", "Days later the ferries stop running."],
  ] as const) {
    const imported = await app.inject({ method: "POST", url: "/api/campaigns/import", headers: local, payload: fork.json() });
    assert.equal(imported.statusCode, 201, imported.body);
    const copy = imported.json<SessionResponse>();
    const headers = { authorization: `Bearer ${copy.token}` };
    alternateEnding = { status, text, epilogue };
    const premature=await app.inject({method:"POST",url:"/api/table/actions",headers,payload:{content:command}});
    assert.equal(premature.statusCode,202,premature.body);
    const waiting=await settled(headers);
    assert.equal(waiting.play.conclusion,undefined);
    assert.ok(!waiting.messages.some(m=>m.content.includes(epilogue)));
    const pending=getCampaignPlay(copy.state.campaign.id);
    const task=pending.narrative!.actions!.find(a=>a.status==="interrupted")!;
    assert.equal(task.playerId,copy.state.players.find(p=>p.name==="Lookout")!.id);
    assert.equal(withdrawIntent(pending.narrative!,task.playerId,`Withdraw my action: ${task.intent}`),task.actionId);
    saveCampaignPlay(copy.state.campaign.id,pending);
    const conditional = await app.inject({method:"POST",url:"/api/table/actions",headers,
      payload:{content:`${command} if everyone agrees.`}});
    assert.equal(conditional.statusCode,202,conditional.body);
    const rejected = await settled(headers);
    assert.equal(rejected.play.conclusion,undefined);
    assert.equal(rejected.play.progress.quests[0].status,"active");
    assert.ok(!rejected.messages.some(m => m.content.includes(epilogue)));
    retryLoss=status==="failed";
    const submit = await app.inject({ method: "POST", url: "/api/table/actions", headers, payload: { content: command } });
    assert.equal(submit.statusCode, 202, submit.body);
    const closed = await settled(headers);
    alternateEnding = undefined;
    assert.equal(retryLoss,false);
    assert.equal(closed.play.conclusion, status);
    assert.equal(closed.play.session.decision, null);
    assert.deepEqual(closed.messages.at(-1)?.narration, [text, epilogue]);
    const saved = getCampaignPlay(copy.state.campaign.id);
    assert.equal(saved.progress?.storyCheckpoints?.at(-1)?.evidence, text);
  }
  finalScene.progress!.currentAreaId = "bell";
  // Jumping to the final scene doesn't settle Lookout's interrupted private action.
  const interrupted=finalScene.narrative!.actions!.find(a=>a.status==="interrupted")!;
  assert.equal(interrupted.playerId,secondPlayer.state.me.id);
  assert.match(endingError(finalScene,finalScene.progress!,["climax"],"completed",0,bellEnding,true,
    {host:"Free the bell"})!,/outstanding actions/);
  assert.equal(withdrawIntent(finalScene.narrative!,secondPlayer.state.me.id,
    `Withdraw my action: ${interrupted.intent}`),interrupted.actionId);
  saveCampaignPlay(host.state.campaign.id, finalScene);
  insertMessage({
    id: randomUUID(), campaignId: host.state.campaign.id, role: "assistant", authorName: "Dungeon Master", authorId: null,
    content: "The last guardian falls.", narration: ["The last guardian falls."], createdAt: new Date().toISOString(),
    toolEvents: [{ name: "encounter_aftermath", input: {}, result: { outcome: "victory", storyClimax: true } }],
  });
  assert.equal((await app.inject({
    method: "POST", url: "/api/table/actions", headers: hostHeaders,
    payload: { content: "Free the bell" },
  })).statusCode, 202);
  const ending = await settled();
  assert.deepEqual(ending.play.progress.storyStages, ["resolved"]);
  assert.equal(ending.play.progress.quests[0].status, "completed");
  assert.equal(ending.play.conclusion, "completed");
  assert.equal(ending.play.session.decision, null);
  const playerEnding = (await app.inject({ url: "/api/table", headers: playerHeaders })).json<TableState>();
  assert.equal(playerEnding.play.conclusion, "completed");
  const [outcomeClip, ...epilogueClips] = playerEnding.messages.at(-1)!.narration!;
  assert.equal(outcomeClip, bellEnding);
  assert.equal(epilogueClips.join(" "), bellEpilogue);

  const imagePassageId = randomUUID();
  const imagePassage = "The group carries on talking. ".repeat(20) + ferryReveal;
  for (const { id, text, privateTo } of [
    { id: randomUUID(), text: "The ferry lies beside a stone pier." },
    { id: randomUUID(), text: "The ferryman hid a note in a secret compartment.", privateTo: [player.state.me.id] },
    { id: imagePassageId, text: imagePassage },
  ]) {
    insertMessage({
      id, campaignId: host.state.campaign.id, role: "assistant",
      authorId: null, authorName: "Dungeon Master", narration: [text], content: text,
      createdAt: new Date().toISOString(), toolEvents: [], privateTo,
    });
  }
  env.sceneImageLocalUrl = "http://127.0.0.1:1234";
  try {
    const illustrated = await app.inject({
      method: "POST", url: `/api/table/scene-images/${imagePassageId}`, headers: hostHeaders,
    });
    assert.equal(illustrated.statusCode, 204, illustrated.body);
    assert.equal(localIllustrations, 1);
  } finally {
    env.sceneImageLocalUrl = "";
  }

  const restart = await app.inject({ method: "POST", url: "/api/table/story/restart", headers: hostHeaders });
  assert.equal(restart.statusCode, 204, restart.body);
  const restarted = (await app.inject({ url: "/api/table", headers: hostHeaders })).json<TableState>();
  assert.equal(restarted.play.session.storyLanguage, "children");
  assert.equal(restarted.play.progress.quests[0].id, questId);
  assert.equal(restarted.play.progress.quests[0].status, "active");
  assert.equal(restarted.play.conclusion, undefined);
  assert.equal(wonStoryClimax(host.state.campaign.id), false);
  assert.equal(getCampaignPlay(host.state.campaign.id).narrative, undefined);
  assert.equal(restarted.play.progress.quests[0].updates, undefined);
  assert.deepEqual(restarted.play.progress.storyStages, [null]);

  const signedOut = await app.inject({ method: "POST", url: "/api/chatgpt/disconnect", headers: local });
  assert.deepEqual(signedOut.json(), { revoked: true });
  assert.equal(revoked, true);
  assert.equal((await app.inject({ url: "/api/chatgpt", headers: local })).json().connected, false);
});
import {bible,discoveries,alignment,reviewedOutcomes} from "./fixtures/narrative";
