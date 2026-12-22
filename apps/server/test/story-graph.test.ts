import test from "node:test";
import assert from "node:assert/strict";
import {CampaignPlanSchema,NewCampaignSchema,PREPARED_ADVENTURES,type NarrativeMemory} from "@dnd/shared";
import {generateScenario} from "../src/scenario";
import {reviewGraph} from "../src/story-graph-review";
import {blockedRequest,observationGraph,graphChoices,graphSnapshot,journalGraph,replayGraph} from "../src/story-graph";
import {applyProgressCommand} from "../src/campaign-progress";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {arrive,explorationMenu,inspectionChoices} from "../src/story-journey";
import {emptyMemory} from "../src/story-state";
import {narrativeScore} from "./narrative-score";
import {campaignLobby} from "../src/campaign-lobby";
import {consistencyError,rememberScene} from "../src/story-memory";
import {travelObstacle} from "../src/story-route";
import {siteRequest} from "../src/site-graph";
import {preparedObservation} from "../src/story-director";

test("either narrated lead permits another hero to inspect the ladder, never an offstage or distant lead",async()=>{
  const entry=PREPARED_ADVENTURES.find(e=>e.id==="ready-missing-christmas-star")!;
  const {plan}=await generateScenario(inputFor(entry,1));
  const area=plan.areas[0],seats=["a","b"];
  const memory=emptyMemory();
  const inspect=()=>preparedObservation(plan,area.id,memory,"Inspect the iron ladder","Scout",undefined,seats);
  assert.equal(inspect(),undefined);
  for(const factId of ["first-inspection","closer-look"]) {
    const source=area.observations!.find(o=>o.factId===factId)!;
    memory.ledger=[{kind:"discovery",areaId:area.id,subject:source.subjects[0],quote:source.finding,factId,witnesses:["a"]}];
    assert.ok(inspect(),factId);
    memory.ledger[0].witnesses=[];
    assert.equal(inspect(),undefined);
    memory.ledger[0].witnesses=seats;
    memory.ledger[0].areaId=plan.areas[1].id;
    assert.equal(inspect(),undefined);
  }
});

test("custom exploration binds one visible request and preserves conditions and risky choices",()=>{
  const options=[{action:"inspect" as const,text:"Inspect the brass hatch"},
    {action:"open" as const,text:"Open the brass hatch despite the trap"}];
  assert.equal(siteRequest(options,"I look closely at the brass hatch.")?.action,"inspect");
  for(const text of ["Examine the hatch","Open the brass hatch","Inspect the brass hatch if it's safe",
    "I investigate the brass hatch and lift it","Examine the brass hatch with my wand"])
    assert.equal(siteRequest(options,text),undefined);
  assert.equal(siteRequest([],options[0].text),undefined);
});

function inputFor(entry:typeof PREPARED_ADVENTURES[number],hours:number,alternate=false) {
  return NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:hours,alternatePuzzles:alternate||undefined,
    levelRange:{min:3,max:3},partyRange:{min:entry.minPlayers,max:entry.maxPlayers},storyLanguage:entry.language});
}

test("backtracking preserves knowledge, rejects stale travel and never advances a skipped objective",async t=>{
  const party=benchmarkParty(2,3,["fighter","rogue"]);
  const seats=party.map(h=>h.playerId!);
  let routes=0,checks=0;
  for(const entry of PREPARED_ADVENTURES) for(const hours of "storyId" in entry?entry.supportedHours:[1]) {
    const input=inputFor(entry,hours);
    const {play}=campaignLobby(input,await generateScenario(input));
    play.session.status="active";
    delete play.pendingOpening;
    const plan=play.plan!,start=plan.areas.find(a=>a.id===plan.openingAreaId)!;
    const edge=plan.routes.find(r=>r.from===start.id || r.to===start.id)!;
    const dest=edge.from===start.id?edge.to:edge.from;
    const view={areaId:start.id,location:start.name,witnesses:seats};
    const lead=start.observations?.find(o=>o.factId==="first-inspection")??start.observations?.find(o=>!o.requires);
    assert.ok(lead,entry.title);
    const task=plan.mainStory.milestones[0].skillChallenges?.find(c=>c.requiresFact===lead.factId);
    if(task?.requiresFact) {
      const text=task.commands![0];
      assert.ok(blockedRequest(play,seats[1],`I ${text.toLowerCase()}!`));
      const bad=structuredClone(plan);
      bad.mainStory.milestones[0].skillChallenges![0].requiresFact="unknown";
      assert.ok(!CampaignPlanSchema.safeParse(bad).success);
      delete task.areaId;
      plan.mainStory.milestones[0].areaId=start.id;
      task.trigger=`Follow the fine trail toward ${plan.areas.find(a=>a.id===dest)!.name}.`;
      assert.ok(blockedRequest(play,seats[1],task.trigger));
      const discovery=rememberScene(emptyMemory(),{...view,witnesses:[seats[0]]},lead.finding,{fact:lead.finding},[],plan);
      assert.equal(blockedRequest({...play,narrative:discovery},seats[1],text),false);
      discovery.ledger![0].areaId=dest;
      assert.ok(blockedRequest({...play,narrative:discovery},seats[0],text));
      checks++;
    }
    play.narrative=rememberScene(emptyMemory(),view,lead.finding,{fact:lead.finding},[],plan);
    const travel=(areaId:string,revision=play.progress!.revision)=>applyProgressCommand(play,
      {kind:"travel",areaId,minutes:1,revision},party);
    const initial=play.progress!.revision;
    const outward=travel(dest);
    assert.ok(outward.ok,entry.title);
    arrive(play,outward.progress,party,seats);
    const snapshot=structuredClone(play);
    assert.ok(!travel(start.id,initial).ok);
    const locked=plan.routes.find(r=>r.from===dest && r.afterPuzzle!==undefined);
    if(locked) assert.ok(!travel(locked.to).ok);
    assert.deepEqual(play,snapshot);
    const back=travel(start.id);
    assert.ok(back.ok);
    assert.ok(back.log.includes(`return to ${start.name}`));
    arrive(play,back.progress,party,seats);
    assert.equal(play.progress!.travelledPaths.length,1);
    assert.equal(play.narrative.finale,undefined);
    assert.ok(observationGraph(start,play.narrative,seats).heard(lead));
    if(task?.requiresFact) {
      const text=task.commands![0];
      assert.equal(blockedRequest(play,seats[1],text),false);
      assert.ok(inspectionChoices(play,seats,"Leave")?.suggestions.includes(text));
    }
    routes++;
  }
  t.diagnostic(JSON.stringify({routes,checks}));
});

test("narrative scoring catches repetition within one campaign and resets on a new table",async()=>{
  const {plan}=await generateScenario(inputFor(PREPARED_ADVENTURES.find(e=>e.id==="remembered-glass")!,1));
  const score=narrativeScore(),table=score.campaign();
  const area=plan.areas[0],line=`At ${area.name} the boatman puts down his lantern and waits.`;
  table.passage(line,plan,area);
  table.passage(line.toUpperCase(),plan,area);
  score.campaign().passage(line,plan,area);
  table.passage("Wait. ".repeat(121),plan,area);
  const {metrics}=score.report();
  assert.deepEqual(metrics.freshSentence,{hits:2,total:3});
  assert.deepEqual(metrics.localReference,{hits:3,total:4});
  assert.deepEqual(metrics.concisePassage,{hits:3,total:4});
});

test("every prepared route can recover from wrong commitments and backtracking",async t=>{
  const scores={plans:0,states:0,edges:0,discoveries:0,endpoints:0,stranded:0};
  const issues:string[]=[];
  for(const entry of PREPARED_ADVENTURES)
    for(const hours of ("storyId" in entry ? entry.supportedHours : [1]))
      for(const alternate of ("storyId" in entry?[false,true]:[false])) {
        const {plan}=await generateScenario(inputFor(entry,hours,alternate));
        const report=reviewGraph(plan);
        scores.plans++;
        for(const k of ["states","edges","discoveries","endpoints","stranded"] as const) scores[k]+=report[k];
        issues.push(...report.issues.map(line=>`${entry.id}/${hours}/${alternate}: ${line}`));
      }
  t.diagnostic(JSON.stringify(scores));
  assert.ok(scores.states>=scores.plans && scores.plans>=74);
  assert.deepEqual(issues,[]);
});

test("authored prerequisites survive a wording change or new seat, never a guess or obsolete evidence",async()=>{
  const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id==="ready-missing-christmas-star")!,3);
  const {play}=campaignLobby(input,await generateScenario(input));
  const plan=play.plan!,area=plan.areas[0];
  const source=area.observations!.find(o=>o.factId==="curiosity")!;
  const next=area.observations!.find(o=>o.requiresFact===source.factId)!;
  const label=next.commands![0];
  const view={areaId:area.id,location:area.name,witnesses:["a","b"]};
  const empty:NarrativeMemory={callbacks:[],scenes:[],puzzles:[]};
  assert.equal(observationGraph(area,empty,["a"]).state(label),"blocked");
  assert.ok(consistencyError({fact:next.finding},next.finding,plan,empty,[],[],[],view));
  const guess=rememberScene(empty,view,source.finding,{deduction:source.finding},[],plan);
  assert.equal(observationGraph(area,guess,["a"]).state(label),"blocked");
  const memory=rememberScene(empty,view,source.finding,{fact:source.finding},[],plan);
  assert.equal(memory.ledger?.[0].factId,source.factId);
  assert.equal(observationGraph(area,memory,["b"]).state(label),"available");
  assert.equal(observationGraph(area,memory,["c"]).state(label),"available");
  const legacy=structuredClone(memory);
  delete legacy.ledger![0].factId;
  assert.equal(observationGraph(area,legacy,["b"]).state(label),"available");
  legacy.ledger![0].factId="another-fact";
  assert.equal(observationGraph(area,legacy,["b"]).state(label),"blocked");
  const menu={playerId:null,question:"Which lead?",suggestions:[source.commands![0],label],suggestionChecks:[null,null]};
  assert.deepEqual(graphChoices({...play,narrative:memory},["a"],menu).suggestions,[label]);
  const old=source.finding;
  source.finding="The same discovery, described a different way.";
  assert.equal(observationGraph(area,memory,["b"]).state(label),"available");
  memory.world=[{subject:"scene",quote:"It changed.",history:[old],witnesses:view.witnesses}];
  assert.equal(observationGraph(area,memory,["b"]).state(label),"blocked");
  source.finding=old;
  source.requiresFact=next.factId;
  source.requires=next.finding;
  assert.equal(CampaignPlanSchema.safeParse(plan).success,false);
});

test("a legacy table starts a journal once; regrouping clears split locations and restarting clears history",async()=>{
  const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id==="remembered-glass")!,1);
  const {play}=campaignLobby(input,await generateScenario(input));
  const lobby=structuredClone(play);
  play.session.status="active";
  play.session.partyScenes=play.plan!.areas.slice(0,2).map((a,i)=>({location:a.name,playerIds:[`seat${i}`]}));
  journalGraph(lobby,play);
  const split=structuredClone(play);
  journalGraph(split,play);
  assert.equal(play.storyEvents?.length,1);
  delete play.session.partyScenes;
  journalGraph(split,play);
  assert.equal(play.storyEvents?.at(-1)?.changes.filter(c=>c.value===null).length,2);
  assert.deepEqual(replayGraph(play.storyEvents!),graphSnapshot(play));
  play.session.storyRun=2;
  journalGraph(split,play);
  assert.equal(play.storyEvents?.length,1);
  assert.deepEqual(replayGraph(play.storyEvents!),graphSnapshot(play));
});

test("a forward gate uses the puzzle identity even when the prose gives no directions",async()=>{
  const {plan}=await generateScenario(inputFor(PREPARED_ADVENTURES.find(e=>e.id==="ready-gingerbread-uprising")!,4));
  const gate=plan.routes.find(r=>r.afterPuzzle!==undefined)!;
  plan.preparation!.puzzles[gate.afterPuzzle!].mechanics!.proof!.result="The hinges creak.";
  assert.equal(travelObstacle(plan,gate.from,gate.to,undefined,new Set())?.kind,"puzzle");
  assert.equal(travelObstacle(plan,gate.from,gate.to,undefined,new Set([gate.afterPuzzle!])),undefined);
  const broken=structuredClone(plan);
  const puzzle=broken.preparation!.puzzles[gate.afterPuzzle!];
  puzzle.mechanics!.moves=[];
  assert.ok(reviewGraph(broken).stranded>0,"a required gate without any moves should strand the party");
  gate.afterPuzzle=99;
  assert.equal(CampaignPlanSchema.safeParse(plan).success,false);
});
