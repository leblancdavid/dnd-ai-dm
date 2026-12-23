import assert from "node:assert/strict";
import test from "node:test";
import {NewCampaignSchema,CampaignPlanSchema,ONE_OFF_HOURS,oneOffPacing} from "@dnd/shared";
import {authorStory,storyIssues,discoveryIssues,type Writer} from "../src/narrative/authoring";
import {openingReader,playerPassages,reviewPlayback} from "../src/narrative/playback";
import {generateScenario,prepareAdventure,oneOffTimingBrief} from "../src/scenario";
import {draftPacing} from "../src/one-off";
import {compileTemplate,loadAdventure} from "../src/prepared-adventure";
import {harbor} from "./fixtures/harbor-template";
import {arrivalBrief} from "../src/turn-brief";
import {firstArrival} from "../src/story-journey";
import {campaignLobby} from "../src/campaign-lobby";
import {reviewGraph} from "../src/story-graph-review";
import {hollybrook} from "../src/adventures/hollybrook";
import {bible,discoveries,alignment,reviewedOutcomes} from "./fixtures/narrative";
import {emptyMemory} from "../src/story-state";
import {keepsakeAction} from "../src/story-keepsakes";

const scripted=(reply:(stage:string,input:string)=>unknown):Writer=>
  async (stage,_system,input,schema)=>schema.parse(reply(stage,input));
const draft=scripted(stage=>stage==="story_bible"?bible:discoveries);
const accept=scripted(()=>({issues:[]}));
const adventure=()=>generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-missing-christmas-star",
  oneOffHours:1,levelRange:{min:3,max:3},storyLanguage:"children"}));

test("offline narrative benchmark: public openings, route recovery and distinct outcomes",async t=>{
  const counts={plans:0,openings:0,states:0,stranded:0,endings:0};
  for(const hours of ONE_OFF_HOURS) for(const alternate of [false,true]) {
    const brief=NewCampaignSchema.parse({preparedAdventure:"ready-missing-christmas-star",
      oneOffHours:hours,alternatePuzzles:alternate||undefined,levelRange:{min:3,max:3},storyLanguage:"children"});
    const coastal=compileTemplate(harbor,hours,3,alternate);
    for(const {scenario,plan} of [prepareAdventure(brief,await loadAdventure(brief)),
        prepareAdventure(coastal.brief,coastal.scenario)]) {
      counts.plans++;
      const graph=reviewGraph(CampaignPlanSchema.parse(JSON.parse(JSON.stringify(plan))));
      assert.deepEqual(graph.issues,[]);
      counts.states+=graph.states;
      counts.stranded+=graph.stranded;
      const direct=playerPassages(scenario,plan,false);
      assert.ok(direct.warning && direct.choices);
      const options=scenario.openingDecision!.suggestions;
      let played=0;
      for(const action of options) {
        const act=openingReader(scenario,plan);
        const turn=act(action);
        if(!turn) continue;
        const observation=plan.areas.find(a=>a.id===plan.openingAreaId)!.observations!.find(o=>o.commands?.includes(action))!;
        assert.ok(turn.answer.includes(observation.finding));
        assert.ok(!direct.opening.includes(observation.finding));
        assert.equal(act(action),undefined);
        played++;
      }
      assert.equal(played,options.length,scenario.title);
      counts.openings+=played;
      const endings=plan.mainStory.climax!.routes!.map(r=>r.objective!.result);
      assert.equal(new Set(endings).size,plan.mainStory.climax!.routes!.some(r=>r.requiresHandoff)?3:2);
      for(const ending of endings) assert.ok(!Object.values(direct).some(line=>line.includes(ending)));
      counts.endings+=endings.length;
    }
  }
  t.diagnostic(JSON.stringify(counts));
});

test("equally good futures are valid; competing losses require a way to protect both",()=>{
  assert.deepEqual(storyIssues(bible),[]);
  const trade=structuredClone(bible);
  trade.resolutions[0].unresolved=["harvest"];
  trade.resolutions[1].unresolved=["scouts"];
  assert.ok(storyIssues(trade).some(i=>i.subject==="resolutions"));
  trade.resolutions.push({id:"ferry",requires:["flood"],outcome:"Ferry grain and scouts together.",cost:"Rig a towline.",unresolved:[]});
  assert.deepEqual(storyIssues(trade),[]);
});

test("chronology rejects forward causes; discovery can work backwards without optional prerequisites",()=>{
  assert.deepEqual(storyIssues(bible),[]);
  assert.deepEqual(discoveryIssues(bible,discoveries),[]);
  const broken=structuredClone(bible);
  broken.timeline[0].causes=["flood"];
  assert.match(storyIssues(broken)[0].question,/premature/);
  const gated=structuredClone(discoveries);
  gated.beats[0].essential=false;
  assert.match(discoveryIssues(bible,gated)[0].question,/prerequisite/);
});

test("a private history cannot teleport an object, invent testimony or omit obvious alternatives",()=>{
  const story=structuredClone(hollybrook);
  assert.deepEqual(storyIssues(story),[]);
  const world=story.world!;
  world.objects[0].changes.reverse();
  world.objects[1].place="clem";
  world.objects[1].changes[0].holder="sprites";
  world.objects[2]=structuredClone(world.objects[1]);
  world.witnesses[0].observed.push("jam");
  world.alternatives=world.alternatives.filter(a=>a.kind!=="magic");
  const issues=storyIssues(story).map(i=>i.question);
  for(const pattern of [/out-of-order/,/premature/,/firsthand/,/magic/,/Unaccounted holder/,/one history/,/Missing object/])
    assert.ok(issues.some(s=>pattern.test(s)),String(pattern));
  const bogus={beat:"absent",purpose:"Open",whyNow:"Stuck",bypass:"Break"};
  assert.equal(discoveryIssues(bible,{...discoveries,deductions:[bogus]}).length,1);
});

test("duration budgets keep investigations when the story supplies fewer deductions",()=>{
  for(const hours of ONE_OFF_HOURS) for(let i=0;i<=hours;i++) {
    const {route,puzzles}=draftPacing(hours,i);
    const {opening,beats,payoff}=oneOffPacing(hours,route);
    assert.deepEqual(route.map(b=>b.kind),beats.map(b=>b.kind));
    assert.equal(puzzles,i);
    assert.equal(beats.reduce((sum,b)=>sum+b.minutes,opening+payoff),60*hours);
    assert.ok(oneOffTimingBrief(hours,i).includes(JSON.stringify(route)));
  }
});

test("a puzzle-free investigation reaches a playable warning without a fictional mechanism",()=>{
  const {brief,scenario}=compileTemplate(harbor,1,3,false);
  const b=scenario.blueprint,climax=b.mainStory.climax;
  b.preparation.puzzles=[];
  const second=structuredClone(b.encounters[0]);
  second.areaId=b.openingAreaId;
  b.encounters.unshift(second);
  climax.encounterIndex=2;
  delete climax.requiredBattle!.afterPuzzle;
  delete climax.requiredBattle!.solveCover;
  b.oneOffRoute=draftPacing(1,0).route;
  const {plan}=prepareAdventure(brief,scenario);
  assert.deepEqual(reviewGraph(plan).issues,[]);
  const {play}=campaignLobby(brief,{scenario,plan});
  const here=play.progress!.currentAreaId=plan.encounters[2].areaId;
  const seats=["a","b"];
  const recap=arrivalBrief(plan,emptyMemory(),here,seats,true,new Set(),[]);
  assert.ok(recap?.reminder && !recap.reminder.includes("{count}"));
  assert.equal(firstArrival(play,seats,recap)?.suggestions[0],climax.requiredBattle!.warning!.confront);
  climax.requiredBattle!.afterPuzzle=0;
  assert.throws(()=>CampaignPlanSchema.parse({...plan,mainStory:b.mainStory}),/existing puzzle/);
});

test("editorial revisions include the prior draft and stop after three repairs",async()=>{
  const issue={subject:"ford",category:"cause",question:"Why today?",repair:"Explain the tide."};
  let edits=0;
  const review=scripted(()=>({issues:edits++?[]:[issue]}));
  const report=await authorStory({},scripted((stage,input)=>{
    if(stage==="discovery_plan") return discoveries;
    if(edits) {
      assert.deepEqual(JSON.parse(input).issues,[issue]);
      assert.deepEqual(JSON.parse(input).prior,bible);
    }
    return bible;
  }),review);
  assert.equal(report.revisions.length,3);
  let calls=0;
  await assert.rejects(authorStory({},draft,scripted(()=>{calls++;return {issues:[issue]};})),/three revisions/);
  assert.equal(calls,4);
});

const lanternReading={clear:true,goalQuote:"get the star out",operationQuote:"press the tab that opens the lid",
  understanding:"One tab releases the lid while the others hold the glass.",nextAction:"Read the letter",issues:[]};

test("an unexplained device or invented evidence stops publication before the solution is shown",async()=>{
  const {scenario,plan,authoring}=await adventure();
  for(const defect of [{clear:false},{operationQuote:"A secret fourth peg opens it."},{goalQuote:""}]) {
    const report=structuredClone(authoring!);
    const review=scripted((stage,input)=>{
      if(stage==="device_reading") return {...lanternReading,...defect};
      assert.equal(JSON.parse(input).route,"opening");
      return {understanding:"A star is missing.",nextAction:"Look outside.",issues:[]};
    });
    await assert.rejects(reviewPlayback(report,scenario,plan,review),/before reading any clues/);
    assert.equal(report.revisions.at(-1)?.issues[0].subject,"puzzles[0]");
  }
});

test("blind excerpts exclude private answers and optional facts cannot support essential beats",async()=>{
  const {scenario,plan,authoring}=await adventure();
  assert.ok(authoring);
  const direct=playerPassages(scenario,plan,false),curious=playerPassages(scenario,plan,true);
  const wing=authoring.bindings.find(b=>b.beat==="wing")!.passage;
  assert.ok(!direct[wing] && curious[wing]);
  const report=await authorStory({},draft,accept);
  const read=scripted((stage,input)=>{
    if(stage==="device_reading") return lanternReading;
    if(stage==="narrative_alignment") return {...alignment,bindings:[alignment.bindings[0],{beat:"crossing",passage:wing}]};
    assert.ok(!input.includes(bible.story));
    assert.ok(!input.includes(plan.preparation!.puzzles[0].solution));
    return {understanding:"A star is missing.",nextAction:"Look outside.",issues:[]};
  });
  await assert.rejects(reviewPlayback(report,scenario,plan,read),/Repair narrative continuity/);
  const reversed=scripted(stage=>stage==="device_reading" ? lanternReading : stage==="narrative_alignment" ? {...alignment,bindings:[
    {beat:"water",passage:"choices"},{beat:"crossing",passage:"opening"}]} :
    {understanding:"A star is missing.",nextAction:"Look outside.",issues:[]});
  await assert.rejects(reviewPlayback(report,scenario,plan,reversed),/before its prerequisite/);
});

test("playback rejects a combined ending that cannot be reached, loses another goal or invents its payoff",async()=>{
  const {scenario,plan,authoring}=await adventure();
  for(const defect of [{reachable:false},{unresolved:["songs"]},{changeQuote:"The missing verse returns by itself."}]) {
    const review=scripted((stage,input)=>{
      if(stage==="device_reading") return lanternReading;
      if(stage==="narrative_alignment") {
        const outcomes=reviewedOutcomes(hollybrook,JSON.parse(input).endings);
        Object.assign(outcomes[2],defect);
        return {...alignment,bindings:authoring!.bindings,outcomes};
      }
      return {understanding:"A missing beacon.",nextAction:"Listen.",issues:[]};
    });
    await assert.rejects(reviewPlayback(structuredClone(authoring!),scenario,plan,review),/routes\[2\]/);
  }
});

test("blind readers cannot see future scenes, other outcomes or unearned knowledge",async()=>{
  const {scenario,plan,authoring}=await adventure();
  const prompts=new Map<string,string>();
  const review=scripted((stage,input)=>{
    if(stage==="narrative_alignment") return {...alignment,bindings:authoring!.bindings,
      outcomes:reviewedOutcomes(hollybrook,JSON.parse(input).endings)};
    const {route}=JSON.parse(input);
    prompts.set(route,input);
    assert.ok(!input.includes(hollybrook.withoutHeroes));
    if(stage==="device_reading") return lanternReading;
    const nextAction=route==="opening"?"Ask Clem what happened":route==="opening:turn1"?"Inspect the iron hook":"Follow the trail.";
    return {understanding:"A missing beacon.",nextAction,issues:[]};
  });
  const result=await reviewPlayback(authoring!,scenario,plan,review);
  assert.equal(result.readings.length,11);
  assert.doesNotMatch(prompts.get("direct")!,/bellows/);
  assert.match(prompts.get("curious")!,/Connect the feather to the bellows/);
  const device=prompts.get("puzzles[0]")!;
  assert.match(device,/Three brass tabs.*press the tab that opens the lid/);
  assert.doesNotMatch(device,/letter says|reply says|right socket|soot sprites|catch lifts|Break the brass casing/i);
  assert.match(prompts.get("opening:turn1")!,/whistles three notes/);
  assert.doesNotMatch(prompts.get("opening:turn1")!,/red wool/);
  assert.match(prompts.get("opening:turn2")!,/red wool/);
  assert.equal(openingReader(scenario,plan)("Inspect the red wool"),undefined);
  assert.doesNotMatch(prompts.get("opening")!,/Dotti|Pip|sunfire/);
  assert.doesNotMatch(prompts.get("direct:journey")!,/Grandad|sunfire/);
  assert.match(prompts.get("curious:journey")!,/caught sunshine/);
  for(const [i,r] of plan.mainStory.climax!.routes!.entries()) {
    assert.ok(prompts.get(`ending:${i}`)!.includes(r.objective!.result));
    for(const j of [0,1,2]) if(j!==i) assert.ok(!prompts.get(`ending:${j}`)!.includes(r.objective!.result));
  }
});

test("a different portable clue needs its own discovery, location, holder and local witness",async()=>{
  const {plan}=await adventure();
  const room=plan.areas.find(a=>a.observations?.some(o=>o.keepsake))!;
  const source=room.observations!.find(o=>o.keepsake)!;
  source.keepsake!.item="river chart";
  source.finding="A river chart lies loose on the pier.";
  const npc=plan.npcs[source.keepsake!.recipient];
  const end=plan.areas.find(a=>a.id===npc.areaId)!;
  const answer=end.observations!.find(o=>o.publicReply)!;
  const memory=emptyMemory(),seats=["a","b"];
  const take=(here=room.id)=>keepsakeAction(plan,memory,here,seats,"hero","Pick up the river chart");
  assert.ok(!take());
  memory.ledger=[{kind:"discovery",areaId:room.id,subject:"chart",quote:source.finding,witnesses:seats}];
  assert.ok(take());
  assert.ok(!take(end.id));
  memory.custody=[{item:"river chart",mode:"possession",holder:"sam",holderId:"hero",witnesses:seats,quote:"Sam takes the river chart."}];
  assert.ok(!take());
  const deliver=(id:string)=>keepsakeAction(plan,memory,end.id,seats,id,`Hand the river chart to ${npc.name}`);
  assert.ok(!deliver("hero"));
  memory.ledger.push({kind:"discovery",areaId:end.id,subject:npc.name,quote:answer.finding,witnesses:seats});
  assert.ok(!deliver("other"));
  assert.ok(deliver("hero"));
});
