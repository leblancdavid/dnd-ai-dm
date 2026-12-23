import test from "node:test";
import assert from "node:assert/strict";
import {CampaignPlanSchema,MAX_DECISION_CHOICES,NewCampaignSchema,PREPARED_ADVENTURES,type NarrativeMemory} from "@dnd/shared";
import {generateScenario} from "../src/scenario";
import {reviewGraph} from "../src/story-graph-review";
import {blockedRequest,observationGraph,graphChoices,graphSnapshot,journalGraph,replayGraph} from "../src/story-graph";
import {applyProgressCommand} from "../src/campaign-progress";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {arrive,explorationMenu,inspectionChoices,restoreExplorationMenu} from "../src/story-journey";
import {emptyMemory} from "../src/story-state";
import {narrativeScore} from "./narrative-score";
import {campaignLobby} from "../src/campaign-lobby";
import {consistencyError,rememberScene} from "../src/story-memory";
import {travelObstacle} from "../src/story-route";
import {siteRequest} from "../src/site-graph";
import {preparedObservation} from "../src/story-director";
import {inspectionProof} from "../src/story-round";
import {characterNarrationName} from "../src/story-narration";
import {writtenClue} from "../src/story-puzzles";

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

test("a solo follow-up only proves the exact unlocked finding for its acting hero",async()=>{
  const party=benchmarkParty(2,3,["fighter","rogue"]);
  const witnesses=party.map(h=>h.playerId!);
  for(const id of ["ready-missing-christmas-star","ready-gingerbread-uprising"]) {
    const {plan}=await generateScenario(inputFor(PREPARED_ADVENTURES.find(e=>e.id===id)!,1));
    const area=plan.areas[0],view={areaId:area.id,location:area.name,witnesses};
    const source=area.observations!.find(o=>o.factId==="curiosity")!;
    const look=area.observations!.find(o=>o.factId==="closer-look")!;
    const text=look.commands![0],playerId=witnesses[1];
    const round={party:true,actions:[{playerId,text,actionId:"inspect"}],results:[]};
    assert.equal(inspectionProof(plan,view,emptyMemory(),round,party),undefined);
    const memory=rememberScene(emptyMemory(),view,source.finding,{fact:source.finding},[],plan);
    const proof=inspectionProof(plan,view,memory,round,party)!;
    const quote=preparedObservation(plan,area.id,memory,text,characterNarrationName(party[1],party),"inspect",witnesses)!.text;
    const entry={action:0,status:"resolved" as const,quote};
    assert.ok(proof(entry,text,playerId));
    assert.ok(!proof({...entry,quote:quote.replace(look.finding,source.finding)},text,playerId));
    assert.ok(!proof(entry,text,witnesses[0]));
    assert.ok(!proof(entry,`${text} and take it`,playerId));
  }
});

test("a narrated inspection retires the party button without granting the unwritten part of the clue",async()=>{
  for(const id of ["ready-missing-christmas-star","ready-gingerbread-uprising"]) {
    const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id===id)!,1);
    const {play}=campaignLobby(input,await generateScenario(input));
    const plan=play.plan!,area=plan.areas[0],obs=area.observations!;
    const source=obs.find(o=>o.factId==="curiosity")!,look=obs.find(o=>o.factId==="closer-look")!;
    const ask=obs.find(o=>o.factId==="follow-up")!;
    const label=look.commands![0],view={areaId:area.id,location:area.name,witnesses:["a"]};
    const memory=play.narrative=rememberScene(emptyMemory(),view,source.finding,{fact:source.finding},[],plan);
    const menu=(suggestions=source.suggestions)=>{
      const saved=structuredClone(play);
      return explorationMenu(saved,["b"],graphChoices(saved,["b"],{playerId:null,question:"What next?",suggestions})).suggestions;
    };
    const action={actionId:"attempt",playerId:"a",location:area.name,witnesses:["a"],status:"resolved" as const,
      intent:label,evidence:`Ada finds a silver mark on the ${look.subjects[0]}.`};
    for(const change of [{intent:ask.commands![0]},{status:"interrupted" as const},{witnesses:[]},
        {location:"Elsewhere"},{intent:`${label} and take it`}]) {
      memory.actions=[{...action,...change}];
      assert.ok(menu().includes(label),JSON.stringify(change));
    }
    for(const intent of [label,`Inspect the ${look.subjects[0].split(" ").at(-1)}`]) {
      memory.actions=[{...action,intent}];
      assert.ok(!menu().includes(label),intent);
      assert.ok(!menu([label]).includes(label));
      assert.ok(!menu([intent]).includes(intent));
      assert.ok(menu().includes(ask.commands![0]));
      assert.equal(observationGraph(area,memory,["b"]).hasFact("closer-look"),false);
    }
  }
});

test("another hero cannot rediscover the same group by dropping 'other' from the inspection",async()=>{
  const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id==="ready-missing-christmas-star")!,1);
  const {play}=campaignLobby(input,await generateScenario(input));
  const plan=play.plan!,area=plan.areas.find(a=>a.id==="trail")!;
  play.progress!.currentAreaId=area.id;
  const memory=emptyMemory();
  play.narrative=memory;
  const pots=area.observations!.find(o=>o.subjects.includes("chimney pots"))!;
  for(const subject of ["chimney pots","signal flags"]) {
    const label=`Inspect the ${subject}`,other=`Inspect the other ${subject}`;
    pots.commands=[label];
    pots.subjects=[subject];
    const done={actionId:"first",intent:other,location:area.name,playerId:"a",witnesses:["a"],
      status:"resolved" as const,evidence:`Ada inspects the other ${subject} and notices chalk markings.`};
    const menu=()=>graphChoices(play,["b"],{playerId:null,question:"Next?",suggestions:[label,other,"Look around"]});
    memory.actions=[done];
    assert.deepEqual(menu().suggestions,["Look around"]);
    assert.equal(observationGraph(area,memory,["b"]).heard(pots),false);
    assert.match(preparedObservation(plan,area.id,memory,label,"Ben",undefined,["b"])!.text,/nothing new/);
    memory.actions=[{...done,intent:label}];
    assert.deepEqual(menu().suggestions,["Look around"]);
    for(const intent of [`${other} and move them`,`Inspect the painted ${subject}`]) {
      memory.actions=[{...done,intent}];
      assert.ok(menu().suggestions.includes(label));
    }
    memory.actions=[done];
    area.observations!.push({...pots,subjects:[`other ${subject}`],commands:[other]});
    assert.ok(menu().suggestions.includes(label));
    area.observations!.pop();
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

test("unfinished opening choices survive a full menu, a different hero and a reload",async()=>{
  for(const id of ["ready-missing-christmas-star","ready-gingerbread-uprising"]) {
    const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id===id)!,1);
    const {play}=campaignLobby(input,await generateScenario(input));
    const plan=play.plan!,area=plan.areas[0],obs=area.observations!;
    const source=obs.find(o=>o.factId==="first-inspection")!;
    const view={areaId:area.id,location:area.name,witnesses:["a"]};
    play.narrative=rememberScene(emptyMemory(),view,source.finding,{fact:source.finding},[],plan);
    const exit=source.suggestions.find(s=>s.startsWith("Travel to "))!;
    const prompt={playerId:null,question:"What now?",suggestions:[exit]};
    const menu=explorationMenu(play,["b"],prompt);
    assert.ok(menu.suggestions.length>4,JSON.stringify(menu.suggestions));
    assert.equal(menu.suggestions.length,menu.suggestionChecks?.length);
    for(const o of obs.slice(0,4)) assert.equal(menu.suggestions.includes(o.commands![0]),o!==source);
    const hook=obs.find(o=>o.factId==="curiosity")!;
    play.narrative=rememberScene(play.narrative,view,hook.finding,{fact:hook.finding},[],plan);
    const next=explorationMenu(JSON.parse(JSON.stringify(play)),["b"],{...prompt,suggestions:hook.suggestions});
    for(const label of menu.suggestions) assert.equal(next.suggestions.includes(label),label!==hook.commands![0],label);
    assert.deepEqual(explorationMenu(play,["b"],next).suggestions,next.suggestions);
    assert.deepEqual(explorationMenu(play,["b"],{...prompt,timed:true}).suggestions,[exit]);
  }
});

test("a conversation retains the opening skill check and its roll; a completed check stays spent",async()=>{
  for(const id of ["christmas-star","remembered-glass"]) {
    const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id===id)!,1);
    const {play}=campaignLobby(input,await generateScenario(input));
    const area=play.plan!.areas[0],intro=area.observations!.find(o=>o.publicIntroduction)!;
    const label=play.openingDecision!.suggestions[1];
    const view={areaId:area.id,location:area.name,witnesses:["a"]};
    play.narrative=rememberScene(emptyMemory(),view,intro.finding,{fact:intro.finding},[],play.plan);
    const menu=()=>explorationMenu(play,["b"],{playerId:null,question:"What next?",suggestions:intro.suggestions});
    const options=menu();
    const i=options.suggestions.indexOf(label);
    assert.ok(i>=0,JSON.stringify(options.suggestions));
    assert.equal(options.suggestionChecks?.[i]?.skill,play.openingDecision!.suggestionChecks![1]?.skill);
    const full=[...intro.suggestions.filter(s=>s!==label),label];
    while(full.length<MAX_DECISION_CHOICES) full.push(`Listen at window ${full.length}`);
    const checked=explorationMenu(play,["b"],{playerId:null,question:"What next?",suggestions:full});
    assert.deepEqual(checked.suggestions,full);
    assert.deepEqual(checked.suggestionChecks?.[full.indexOf(label)],options.suggestionChecks![i]);
    const saved=structuredClone(play);
    saved.session.status="active";
    saved.session.decision={id:"restored",partyPlayerIds:["b"],answers:[],playerId:null,question:"What next?",suggestions:full};
    restoreExplorationMenu(saved,["b"]);
    assert.deepEqual(saved.session.decision.suggestions,full);
    assert.deepEqual(saved.session.decision.suggestionChecks,checked.suggestionChecks);
    play.narrative.actions=[{actionId:"attempt",playerId:"a",intent:label,location:area.name,status:"failure"}];
    assert.ok(!menu().suggestions.includes(label));
  }
});

test("unread sources stay available to the next hero until read or the device is settled",async()=>{
  const input=inputFor(PREPARED_ADVENTURES.find(e=>e.id==="ready-missing-christmas-star")!,1);
  const {play}=campaignLobby(input,await generateScenario(input));
  const plan=play.plan!,puzzle=plan.preparation!.puzzles[0];
  const area=plan.areas.find(a=>a.id===puzzle.areaId)!;
  play.progress!.currentAreaId=area.id;
  const [first,second]=puzzle.writtenSources!.map(s=>`Read the ${s}`);
  const menu=()=>explorationMenu(play,["b"],{playerId:null,question:"What next?",suggestions:["Inspect the controls"]}).suggestions;
  assert.ok(!menu().includes(first) && !menu().includes(second));
  play.narrative=rememberScene(emptyMemory(),{location:area.name,areaId:area.id,witnesses:["a"]},
    puzzle.context!,{fact:puzzle.context!},[],plan);
  assert.ok(menu().includes(first) && menu().includes(second));
  const quote=writtenClue(puzzle,first,"Ada")!.finding;
  play.narrative=rememberScene(emptyMemory(),{location:area.name,areaId:area.id,witnesses:["a"]},quote,
    {puzzle:{kind:"clue",index:0,quote}},[],plan);
  assert.ok(!menu().includes(first) && menu().includes(second));
  play.narrative.mechanisms=[{index:0,outcome:"solved",progress:"The way opens."}];
  assert.ok(!menu().includes(second));
});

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
