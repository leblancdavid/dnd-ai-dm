import assert from "node:assert/strict";
import test from "node:test";
import {encounterLayout,missionLayout} from "@dnd/rules-engine";
import { CampaignPlaySchema, CHRISTMAS_ADVENTURES, NewCampaignSchema, ONE_OFF_PACING } from "@dnd/shared";
import { campaignLobby } from "../src/campaign-lobby";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { localProposal } from "../src/story-local";
import { emptyMemory, preparedEnding, trackActions, victoryDecision } from "../src/story-state";
import { achieved, preparedObservation, record, witnessedReplies } from "../src/story-director";
import { guardedMenu } from "../src/story-options";
import { reviewCampaignEncounters, type RosterCache } from "../src/campaign-encounter-review";
import { checkProseIssues, generateScenario } from "../src/scenario";
import { battleWarning, missionReceipt } from "../src/story-roster";
import { checkStoryUpdate } from "../src/story-memory";
import { bypassDecision, preparedMove, writtenClue } from "../src/story-puzzles";
import { passageTerms } from "../src/story-passage";
import { travelObstacle } from "../src/story-route";
import { objectivePassage } from "../src/story-intent";
import { stories } from "../src/adventures/christmas-stories";
import { routeProblem } from "../src/one-off-framework";
import { puzzleContext } from "../src/prepared-adventure";
import { arrivalForDetail, investigationForDetail, openingBackdrop, openingWithParty, storyNarration } from "../src/story-narration";
import { recoverOpening } from "../src/opening-recovery";
import { clarificationNarration, deferredOutcomes, stationaryOpening } from "../src/story-round";
import { inspectionChoices, inspectionSplit, reunionTravel, sceneRecovery } from "../src/story-journey";

test("each one-hour Christmas finale has a distinct solution within its arrangement",async()=>{
  for(const alternatePuzzles of [undefined,true] as const){
    const solutions=new Map<string,string>();
    for(const entry of CHRISTMAS_ADVENTURES){
      const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:entry.id,
        storyLanguage:entry.language,oneOffHours:1,levelRange:{min:3,max:3},alternatePuzzles}));
      const steps=plan.preparation!.puzzles[0].mechanics!.steps!;
      assert.ok(steps.length);
      const solution=steps.join(" / ");
      assert.ok(!solutions.has(solution),`${entry.id} repeats ${solutions.get(solution)}: ${solution}`);
      solutions.set(solution,entry.id);
    }
  }
});

const family={storyLanguage:"children",partyRange:{min:2,max:8},levelRange:{min:3,max:3}};

test("only a complete clarification fallback gets a single spoken prompt",()=>{
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  party[0].name="Ada"; party[1].name="Ben";
  const actions=party.map((h,i)=>({playerId:h.playerId!,text:i?"Read the log":"Inspect the pier"}));
  const text=deferredOutcomes(actions,["Ada","Ben"]).map(o=>o.quote).join("\n\n");
  assert.match(clarificationNarration(text,actions,party,actions[1].playerId)!,/Ben, walk me through/);
  assert.match(clarificationNarration(text,actions,party,null)!,/Ada and Ben, we’ll come back/);
  assert.equal(clarificationNarration(`${text}\n\nThe pier collapses.`,actions,party,null),undefined);
  assert.equal(clarificationNarration(`${text}\n\nThe pier collapses.`,actions,party,actions[1].playerId),undefined);
});

test("a reunion requires consent from every moving seat and a traversable route",async()=>{
  const party=benchmarkParty(3,3,BENCHMARK_PARTY),seats=party.map(h=>h.playerId!);
  const brief=NewCampaignSchema.parse({...family,oneOffHours:1,preparedAdventure:"ready-midnight-sleigh-express"});
  const {play}=campaignLobby(brief,await generateScenario(brief));
  const plan=play.plan!,[from,to]=plan.areas;
  play.session.status="active";
  play.session.partyScenes=[{location:from.name,playerIds:seats.slice(0,2)},{location:to.name,playerIds:seats.slice(2)}];
  const actions=seats.slice(0,2).map(playerId=>({playerId,text:`Travel to ${to.name}`}));
  const propose=()=>reunionTravel(play,party,seats,from.name,actions);
  assert.ok(propose());
  assert.equal(reunionTravel(play,party,seats,from.name,actions.slice(0,1)),undefined);
  assert.equal(reunionTravel(play,party,seats,from.name,actions.slice(0,1),[{playerId:seats[1],leaderId:null}]),undefined);
  actions[0].text=`Take the station stairs to ${to.name}`;
  actions[1].text=`Climb the iron ladder to ${to.name}`;
  assert.ok(propose());
  for (const text of ["Climb the ladder",`Climb the ladder to ${to.name} if safe`,`Take the ladder to ${to.name}`]) {
    assert.equal(reunionTravel(play,party,seats,from.name,[actions[0],{...actions[1],text}]),undefined);
  }
  play.session.disruptiveActions="guided";
  const memory=play.narrative=emptyMemory();
  const waiting=[{playerId:seats[2],actionId:"waiting",text:"Examine the timetable"}];
  trackActions(memory,to.name,{actions:waiting,results:[],party:true},
    [{action:0,status:"deferred",quote:"The question is still open."}],undefined,false,false,seats.slice(2));
  const before=structuredClone(memory.actions);
  assert.ok(sceneRecovery(play,party)?.suggestions.includes(`Travel to ${to.name}`));
  assert.ok(propose()?.ok);
  assert.deepEqual(memory.actions,before);
  memory.actions![0].status="awaiting-roll";
  assert.equal(propose(),undefined);
  memory.actions![0].status="deferred";
  memory.actions![0].location=from.name;
  assert.equal(propose(),undefined);
  memory.actions![0].location=to.name;
  plan.preparation!.puzzles[0].areaId=from.id;
  plan.routes[0].description="The door opens only after puzzle 0 is solved or bypassed.";
  assert.equal(travelObstacle(plan,from.id,to.id,play.narrative,new Set())?.kind,"puzzle");
  assert.equal(propose(),undefined);
  assert.equal(play.progress?.currentAreaId,from.id);
  assert.equal(play.session.partyScenes.length,2);
});

test("local follow-ups need witnessed discoveries and never offer the same inspection again",async()=>{
  for (const entry of CHRISTMAS_ADVENTURES) {
    const brief=NewCampaignSchema.parse({...family,oneOffHours:1,preparedAdventure:entry.id});
    const {play}=campaignLobby(brief,await generateScenario(brief));
    const plan=play.plan!,area=plan.areas[0];
    const [,,lead,landmark,detail,reply]=area.observations!;
    const travel=`Travel to ${plan.areas[1].name}`;
    const memory=play.narrative=emptyMemory();
    const seats=["first","second"];
    const view={areaId:area.id,location:area.name,witnesses:seats};
    const study=plan.mainStory.milestones[0].skillChallenges![0].commands![0];
    const choices=()=>inspectionChoices(play,seats,travel);
    const follow=[detail,reply].map(o=>o.commands![0]);
    record(memory,{...view,witnesses:["first"]},"discovery",area.name,landmark.finding);
    for(const label of follow) {
      assert.ok(!choices()?.suggestions.includes(label));
      assert.equal(preparedObservation(plan,area.id,memory,label,"Ada",undefined,seats),undefined);
    }
    record(memory,view,"discovery",area.name,landmark.finding);
    const repeat=preparedObservation(plan,area.id,memory,landmark.commands![0],"Ada",undefined,seats);
    assert.ok(repeat && repeat.text.includes("nothing new"),entry.title);
    assert.ok(!repeat.text.includes(landmark.finding));
    assert.ok(!choices()?.suggestions.includes(study));
    record(memory,view,"discovery",area.name,lead.finding);
    assert.deepEqual(choices()?.suggestions,[...follow,study,travel],entry.title);
    assert.deepEqual(choices()?.suggestionChecks?.map(c=>c?.skill),[undefined,undefined,"perception",undefined]);
    for(const label of follow) assert.ok(preparedObservation(plan,area.id,memory,label,"Ada",undefined,seats),label);
    record(memory,view,"discovery",area.name,detail.finding);
    assert.ok(!choices()?.suggestions.includes(follow[0]));
  }
});

test("a split inspection requires the same landmark and an authorized public exit",async()=>{
  const party=benchmarkParty(3,3,BENCHMARK_PARTY);
  const seats=party.map(h=>h.playerId!);
  const brief=NewCampaignSchema.parse({...family,oneOffHours:1,preparedAdventure:"ready-midnight-sleigh-express"});
  const {play}=campaignLobby(brief,await generateScenario(brief));
  play.session.status="active";
  const plan=play.plan!;
  const inspect=plan.areas[0].observations![3].commands![0];
  const actions=[inspect,inspect,`Travel to ${plan.areas[1].name}`].map((text,i)=>({text,playerId:seats[i],actionId:`act-${i}`}));
  const round={actions,results:[],party:true};
  play.narrative=emptyMemory();
  trackActions(play.narrative,plan.areas[0].name,round,undefined,undefined,false,false,seats);
  const propose=()=>inspectionSplit(play,party,seats,round);
  assert.ok(propose());
  delete plan.routes[0].publicArrival;
  assert.equal(propose(),undefined);
  plan.routes[0].publicArrival=true;
  actions[1].text+=" and take it";
  assert.equal(propose(),undefined);
});

test("alternate arrangements only apply to flexible prepared adventures",()=>{
  for(const preparedAdventure of [undefined,"christmas-star","remembered-glass"])
    assert.equal(NewCampaignSchema.safeParse({...family,oneOffHours:1,preparedAdventure,
      scenarioPrompt:preparedAdventure ? undefined : "Find the fox.",alternatePuzzles:true}).success,false);
  assert.equal(CHRISTMAS_ADVENTURES.length,9);
});

test("three simultaneous opening leads work with a fourth hero staying behind or following",async()=>{
  const party=benchmarkParty(4,3,BENCHMARK_PARTY);
  for(const entry of CHRISTMAS_ADVENTURES) {
    const {scenario,plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1}));
    const area=plan.areas[0];
    assert.equal(new Set(scenario.openingDecision!.suggestions).size,4);
    const actions=scenario.openingDecision!.suggestions.slice(0,3).map((text,i)=>({text,playerId:party[i].playerId!,
      characterId:party[i].id,actionId:`action-${i}`,suggestionIndex:i,plannedCheck:null}));
    const memory=emptyMemory();
    const round={party:true,actions,results:[],followers:[{playerId:party[3].playerId!,leaderId:null}]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,party.map(h=>h.playerId!));
    assert.ok(stationaryOpening(plan,area.id,round));
    const next=localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(next?.kind==="decision",entry.title);
    assert.equal(next.prompt.story.outcomes?.length,3);
    const passages=(["concise","balanced","rich"] as const).map(style=>
      investigationForDetail(next.text,area,style,[],next.prompt.story.outcomes));
    assert.equal(passages[0],next.text);
    assert.ok(passages[0].length<passages[1].length && passages[1].length<passages[2].length);
    for(const passage of passages) {
      assert.ok(passage.startsWith(next.prompt.story.outcomes![0].quote),entry.title);
      assert.ok(!passage.includes(area.atmosphere!.split(". ")[0]));
      for(const {quote} of next.prompt.story.outcomes!) assert.ok(passage.includes(quote));
      assert.ok(!passage.includes(stories[entry.storyId].reactions[2]));
    }
    assert.equal(investigationForDetail(next.text,area,"rich",[],[]),next.text);
    const destination=plan.areas[1];
    const arrivals=(["concise","balanced","rich"] as const).map(style=>arrivalForDetail(destination.description,destination,style));
    assert.ok(arrivals[0].length<arrivals[1].length && arrivals[1].length<arrivals[2].length);
    assert.ok(arrivals.every(s=>s.includes(destination.description) && !s.includes(stories[entry.storyId].discovery)));
    assert.deepEqual(next.prompt.suggestions,[`Inspect the ${stories[entry.storyId].curiosity[0]}`,`Travel to ${plan.areas[1].name}`]);
    actions[1].text=next.prompt.suggestions[1];
    assert.ok(!stationaryOpening(plan,area.id,round));
  }
});

test("interrupted public investigations recover the original failed check only with matching evidence",async()=>{
  const party=benchmarkParty(4,3,BENCHMARK_PARTY);
  const ids=party.map(h=>h.playerId!);
  for(const entry of CHRISTMAS_ADVENTURES.slice(0,2)) {
    const brief=NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1});
    const {scenario,plan}=await generateScenario(brief);
    const {play}=campaignLobby(brief,{scenario,plan});
    const area=plan.areas[0],task=plan.mainStory.milestones[0].skillChallenges![0];
    play.session.status="active";
    play.session.decision={id:"resume",automatic:true,partyPlayerIds:ids.slice(0,3),playerId:null,
      question:"What next?",suggestions:[],answers:[]};
    const [ask,read]=area.observations!;
    const actions=[ask.commands![0],read.commands![0],task.commands![0]].map((text,i)=>({
      text,playerId:ids[i],characterId:party[i].id,actionId:`act-${i}`}));
    const summary="Recorded failed check";
    const memory=emptyMemory();
    trackActions(memory,area.name,{party:true,actions,results:[{playerId:ids[2],summary,skill:task.check.skill,success:false}]},
      undefined,undefined,true,false,ids);
    play.narrative=memory;
    const input={characterId:party[2].id,...task.check};
    const message={id:"roll",campaignId:"test",authorId:null,authorName:"DM",role:"assistant" as const,
      createdAt:new Date().toISOString(),content:summary,toolEvents:[{name:"ability_check",input,result:{ok:true,summary,check:{success:false}}}]};
    const recovered=recoverOpening(play,party,[message]);
    assert.ok(recovered && recovered.text.includes(task.setback),entry.title);
    for(const o of area.observations!.slice(0,2)) assert.ok(recovered.text.includes(o.finding));
    assert.ok(recovered.next.suggestions.length);
    assert.equal(recoverOpening(play,party,[message,message]),undefined);
    assert.equal(recoverOpening(play,party,[{...message,privateTo:[ids[2]]}]),undefined);
    input.characterId=party[0].id;
    assert.equal(recoverOpening(play,party,[message]),undefined);
    assert.ok(memory.actions!.every(a=>a.status==="interrupted"));
  }
});

test("a connected map can still put its opening puzzle behind its own gate",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:"remembered-glass",
    oneOffHours:1,storyLanguage:"adult",partyRange:{min:2,max:4}}));
  const station=plan.preparation!.puzzles[0].areaId;
  const start=plan.openingAreaId;
  assert.notEqual(station,start);
  const blocked=structuredClone(plan);
  blocked.routes=blocked.routes.filter(r=>r.from!==station && r.to!==station);
  blocked.routes.push({from:start,to:station,partyTravelMinutes:1,description:"The bridge opens only after puzzle 0 is solved or bypassed."});
  assert.match(routeProblem(blocked)!,/open path/);
  blocked.routes.push({from:station,to:plan.encounters[0].areaId,partyTravelMinutes:2,description:"A ferry crosses both ways."});
  assert.equal(routeProblem(blocked),undefined);
  assert.equal(routeProblem(plan),undefined);
});

for(const entry of CHRISTMAS_ADVENTURES) for(const hours of entry.supportedHours)
test(`${entry.title}, ${hours}h: both arrangements survive storage and enforce the route`,async()=>{
  const arrangements=[];
  for(const alternatePuzzles of [undefined,true]){
    const brief=NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:hours,alternatePuzzles});
    const {scenario,plan:source}=await generateScenario(brief);
    const lobby=campaignLobby(brief,{scenario,plan:source});
    const play=CampaignPlaySchema.parse(JSON.parse(JSON.stringify(lobby.play)));
    const plan=play.plan!;
    assert.deepEqual(plan,source);
    const story=stories[entry.storyId];
    const opening=storyNarration(openingBackdrop(play.pendingOpening!)).join(" ");
    assert.ok(opening.startsWith(story.introduction.join(" ")),entry.title);
    assert.ok(opening.includes(story.scene.replace(/\s+/g," ")));
    const party=benchmarkParty(2,3,BENCHMARK_PARTY);
    const live=openingWithParty(play.pendingOpening!,party);
    assert.ok(live.indexOf(party[0].name)>live.indexOf(story.introduction[2]));
    assert.ok(live.indexOf(party[1].name)<live.indexOf(story.scene));
    assert.equal(openingWithParty(live,[]),play.pendingOpening);
    const publicScenes=[play.pendingOpening,...plan.areas.map(a=>a.description)].join("\n");
    for(const hidden of [story.discovery,story.record,story.trace,story.keeper[2],story.note,story.truth])
      assert.ok(!publicScenes.includes(hidden),`${entry.title} reveals ${hidden} on arrival`);
    assert.equal(new Set(scenario.openingDecision!.suggestions).size,4);
    assert.deepEqual(scenario.openingDecision!.suggestionChecks,[null,null,null,null]);
    assert.ok(!scenario.openingDecision!.suggestions.some(s=>/^Catch /.test(s)));
    assert.equal(scenario.title,entry.title);
    assert.ok(!JSON.stringify({...scenario,blueprint:undefined}).includes(story.truth));
    assert.deepEqual(checkProseIssues(plan),[]);
    assert.deepEqual(plan.oneOffRoute!.map(b=>b.kind),ONE_OFF_PACING[hours].beats.map(b=>b.kind));
    const settled=new Set<number>();
    const puzzles=plan.preparation!.puzzles;
    const last=puzzles.length-1;
    const context=puzzleContext(plan,last)!;
    assert.ok(context?.includes(story.screen));
    assert.ok(plan.areas.at(-1)!.description.includes(context));
    for(const source of puzzles[last].writtenSources!) {
      assert.ok(context.includes(source));
      assert.ok(!context.includes(writtenClue(puzzles[last],`Read the ${source}`,"Ada")!.finding));
    }
    assert.ok(!context.includes(puzzles[last].mechanics!.proof!.result));
    const old=structuredClone(plan);
    delete old.preparation!.puzzles[last].context;
    assert.equal(puzzleContext(old,last),story.screen);
    if(last>0) assert.equal(puzzleContext(plan,0),undefined);
    arrangements.push(puzzles.map(p=>p.mechanics!.steps));
    for(const [index,puzzle] of puzzles.entries()){
      const {areaId,mechanics}=puzzle;
      const {moves,steps,proof}=mechanics!;
      assert.equal(puzzle.writtenSources!.length,2);
      for(const name of puzzle.writtenSources!) assert.ok(writtenClue(puzzle,`Read the ${name}`,"Ada"));
      const forward=plan.routes.find(r=>r.from===areaId);
      if(forward) {
        assert.equal(travelObstacle(plan,areaId,forward.to,undefined,settled)?.kind,"puzzle");
        assert.equal(travelObstacle(plan,forward.to,areaId,undefined,settled),undefined);
      }
      const backup=moves!.find(m=>m.effect==="bypass")!;
      assert.equal(preparedMove(plan,areaId,backup.action,settled),undefined);
      const consent=bypassDecision(puzzle,backup.action,"Ada")!.suggestions[0];
      const paid=preparedMove(plan,areaId,consent,settled,[{index,locked:true}]);
      assert.equal(paid?.kind,"bypassed");
      assert.equal(paid?.cost,mechanics!.bypassCost);
      for(const [at,action] of steps!.entries()) {
        const event=preparedMove(plan,areaId,action,settled,[{index,completedSteps:at,setting:steps![at-1]}]);
        assert.equal(event?.kind,at===steps!.length-1 ? "solved":"progress");
        if(event?.kind==="solved") assert.equal(event.quote,proof!.result);
      }
      settled.add(index);
      if(forward) assert.equal(travelObstacle(plan,areaId,forward.to,undefined,settled),undefined);
    }
    if(hours>=3){
      const terms=passageTerms(plan,0)!;
      assert.equal(travelObstacle(plan,terms.from,terms.to,undefined,settled)?.kind,"guard");
      assert.equal(travelObstacle(plan,terms.to,terms.from,undefined,settled),undefined);
      const offer=guardedMenu({plan,here:terms.from,settled});
      assert.equal(offer?.suggestionChecks[0]?.skill,"persuasion");
      assert.equal(offer?.suggestionChecks[0]?.dc,plan.encounters[0].prep?.passage?.dc);
    }
    const climax=plan.mainStory.climax!;
    const area=plan.encounters[climax.encounterIndex].areaId;
    for(let size=2;size<=8;size++){
      const menu=battleWarning(plan,area,puzzles.length-1,size,undefined,{difficulty:"standard",cover:true});
      assert.ok(menu);
      const field=encounterLayout("close-quarters");
      field.zones.find(z=>z.id===field.partyStart)!.halfCover=true;
      const mission=plan.encounters[climax.encounterIndex].prep!.mission!;
      const deadline=missionLayout(field,mission,size,"standard",false).mission!.byRound;
      assert.ok(menu.warning.includes(`Win by the end of round ${deadline}`));
      assert.match(menu.warning,/One round late still saves part/);
      // The warning shares the final move's narration. It must not
      // introduce a second action, such as an unattributed transfer.
      const view={areaId:area,location:plan.areas.find(a=>a.id===area)!.name,witnesses:["a"]};
      assert.equal(checkStoryUpdate({},menu.warning,plan,emptyMemory(),view,[],[],["Look around"]),null);
    }
    const routes=climax.routes!;
    assert.equal(routes.length,2);
    const progress={...play.progress!,currentAreaId:area};
    for(const outcome of ["solved","bypassed"] as const){
      const memory=emptyMemory();
      memory.mechanisms=puzzles.map((_,index)=>({index,outcome,progress:outcome}));
      assert.equal(victoryDecision(plan,memory,["climax"],progress,false),undefined);
      const menu=victoryDecision(plan,memory,["climax"],progress,true);
      assert.deepEqual(menu?.suggestions,routes.map(r=>r.objective!.commands[0]));
      assert.ok(menu && !menu.question.includes(story.truth));
      for(const route of routes) assert.ok(menu.question.includes(route.consequence));
    }
    for(const [i,r] of routes.entries()){
      const objective=r.objective!;
      assert.ok(objectivePassage(objective.commands[0],objective,"Ada"));
      assert.ok(!objectivePassage(routes[1-i].objective!.commands[0],objective,"Ada"));
      assert.equal(objective.aftermath,story.choices[i][3]);
      const memory=emptyMemory();
      const view={areaId:area,location:plan.areas.find(a=>a.id===area)!.name,witnesses:["a","b"]};
      memory.mechanisms=puzzles.map((p,index)=>({index,outcome:"bypassed",progress:p.mechanics!.bypassCost,
        cost:p.mechanics!.bypassCost,witnesses:view.witnesses}));
      const text=objective.commands[0],quote=objectivePassage(text,objective,"Ada")!;
      const round={party:true,actions:[{text,actionId:"finish",playerId:"a"}],results:[]};
      const results=[{action:0,quote,status:"resolved" as const}];
      memory.finale=achieved(plan,view,round,results,undefined,true,["Ada"],0);
      trackActions(memory,view.location,round,results,undefined,false,false,view.witnesses,["Ada"]);
      const close=()=>preparedEnding({...play,narrative:memory},progress,["climax"],true,view.witnesses);
      const ending=close();
      assert.equal(ending?.evidence,objective.result);
      for(const p of puzzles) assert.ok(ending!.epilogue.includes(p.mechanics!.brokenSpare!));
      const mission=plan.encounters[climax.encounterIndex].prep!.mission!;
      const party=benchmarkParty(2,3,BENCHMARK_PARTY).map((h,i)=>({...h,name:i?"Bo":"Ada",playerId:view.witnesses[i]}));
      const withParty=()=>preparedEnding({...play,narrative:memory},progress,["climax"],true,view.witnesses,party);
      for(const grade of ["saved","partial","lost"] as const) {
        const quote=missionReceipt(mission.goal,grade);
        memory.ledger=[{kind:"combat",areaId:area,subject:mission.goal,quote,witnesses:view.witnesses}];
        assert.ok(close()?.epilogue.includes(mission[grade]),`${entry.title}: ${grade}`);
        memory.ledger.push({kind:"combat",areaId:area,subject:mission.actions[0],quote:"Bo helped with the rescue.",witnesses:view.witnesses});
        assert.equal(withParty()?.epilogue.includes("Three cheers for Bo"),grade!=="lost");
        memory.ledger[1].witnesses=["b"];
        assert.equal(withParty()?.epilogue.includes("Three cheers for Bo"),false);
        memory.ledger[0].witnesses=["a"];
        assert.ok(!close()?.epilogue.includes(mission[grade]));
      }
      const branch=plan.preparation!.branches![0];
      memory.branchResults=[{subject:branch.subject,outcome:"success"}];
      trackActions(memory,plan.areas[0].name,{party:true,actions:[{text:branch.commands[0],actionId:"study",playerId:"a"}],
        results:[{playerId:"a",skill:"perception",success:true,summary:"A successful inspection."}]},
        [{action:0,status:"success",quote:`Ada studies the ${branch.subject}. ${branch.success}`}],
        undefined,false,false,view.witnesses,["Ada"]);
      assert.ok(withParty()?.epilogue.includes(story.thanks.replace("{hero}","Ada")),entry.title);
      memory.mechanisms[0].witnesses=["a"];
      assert.equal(close(),undefined);
      memory.mechanisms[0].witnesses=view.witnesses;
      memory.mechanisms[0].cost="Something else broke.";
      assert.equal(close(),undefined);
    }
  }
  assert.notDeepEqual(arrangements[0],arrangements[1]);
});

test("revisiting a witnessed crossing leaves unused paths sealed and the exit open",async()=>{
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const tested=new Set<string>();
  for(const entry of CHRISTMAS_ADVENTURES) {
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:3,alternatePuzzles:true}));
    const index=plan.preparation!.puzzles.findIndex(p=>p.mechanics?.crossingExit);
    if(index<0) continue;
    tested.add(entry.id);
    const puzzle=plan.preparation!.puzzles[index],device=puzzle.mechanics!;
    const area=plan.areas.find(a=>a.id===puzzle.areaId)!;
    const destination=plan.areas.find(a=>a.id===device.crossingExit)!;
    const memory=emptyMemory();
    const witnesses=party.map(h=>h.playerId!);
    memory.mechanisms=[{index,outcome:"solved",setting:device.steps![0],progress:device.proof!.result,witnesses,completedSteps:1}];
    const act=(text:string)=>localProposal({plan,area,memory,party,actions:[{playerId:witnesses[0],characterId:party[0].id,
      actionId:"next",text}],results:[],settled:new Set(Array.from({length:index+1},(_,i)=>i)),battleWon:false,puzzleScene:false});
    const wrong=device.moves!.find(m=>m.locksUntilBypass)!.action;
    for(const text of [`${wrong} toward the mill`,`I ${wrong} without knowing where it leads.`]){
      const result=act(text);
      assert.ok(result?.kind==="decision",entry.title);
      assert.equal(result.prompt.story.outcomes?.[0].status,"blocked");
      assert.equal(result.prompt.suggestions[0],`Travel to ${destination.name}`);
    }
    assert.equal(act(`${wrong} and open the shutter`),undefined);
    assert.equal(act(device.steps![0]),undefined);
    memory.mechanisms[0].witnesses=witnesses.slice(1);
    assert.equal(act(wrong),undefined);
  }
  assert.ok(tested.has("ready-gingerbread-uprising") && tested.size>1);
});

test("two readers can identify the same local document by its landmark after a closer look",async()=>{
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  for(const entry of CHRISTMAS_ADVENTURES){
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1}));
    const story=stories[entry.storyId];
    for(const area of plan.areas.slice(0,2)){
      const start=area.id===plan.openingAreaId;
      const memory=emptyMemory();
      if(start) memory.ledger=[{areaId:area.id,kind:"branch",subject:story.lead[2],quote:story.lead[3],witnesses:[]}];
      const requests=start ? ["notice",`notice that points to ${story.places[1]}`] : ["framed record","framed record beside the path"];
      const actions=party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`a-${i}`,text:`Examine the ${requests[i]}.`}));
      const read=()=>localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
      const answer=read();
      assert.ok(answer?.kind==="decision",entry.title);
      assert.ok(answer.text.includes(start ? story.trace : story.record));
      actions[1].text="Examine the framed record beside the waterfall.";
      assert.equal(read(),undefined);
      if(!start) {
        actions[0].text=`Read the framed record beside the path to the ${story.places[2]}.`;
        actions[1].text="Read the framed record aloud.";
        for(const order of [actions,actions.slice().reverse()]){
          const shared=localProposal({plan,area,memory,party,actions:order,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
          assert.ok(shared?.kind==="decision",entry.title);
          assert.ok(shared.text.includes(`aloud. ${story.record}`));
          assert.equal(shared.text.split(story.record).length,2);
          assert.deepEqual(shared.prompt.story.outcomes?.map(o=>o.together),[[0,1],[0,1]]);
        }
        actions[0].text="Read the framed record beside the path to the waterfall.";
        assert.equal(read(),undefined);
        actions[0].text="Read the framed record aloud and follow the path.";
        assert.equal(read(),undefined);
      }
    }
  }
});

test("a closer look leaves both the independent reading and the witness account available",async()=>{
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  for(const entry of CHRISTMAS_ADVENTURES){
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1}));
    const area=plan.areas[0], [account,notice]=area.observations!;
    const branch=plan.preparation!.branches![0];
    for(const quote of [branch.success,branch.failure]){
      const memory=emptyMemory();
      memory.ledger=[{areaId:area.id,kind:"branch",subject:branch.subject,quote,witnesses:[]}];
      memory.world=[{subject:branch.subject,quote,witnesses:[],history:[],version:1}];
      const actions=party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`a-${i}`,text:[notice,account][i].commands![0]}));
      const read=()=>localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
      const answer=read();
      assert.ok(answer?.kind==="decision",entry.title);
      assert.ok(answer.text.includes(notice.finding) && answer.text.includes(account.finding));
      actions[0].text=`Look at the ${notice.subjects[2]}.`;
      actions[1].text="Inspect the wall.";
      const replies=()=>witnessedReplies(plan,area.id,memory,actions,party,actions.map(a=>a.playerId));
      assert.deepEqual(replies(),[{index:0,answer:notice.finding}]);
      actions[1].text=account.commands![0];
      memory.world[0].quote=`${account.subjects[0]} has gone home.`;
      assert.equal(read(),undefined);
      memory.ledger[0].subject="another incident";
      assert.deepEqual(replies(),[]);
    }
  }
});

test("after a closer look offer only available public leads, even on a mixed roll",async()=>{
  const party=benchmarkParty(6,3,BENCHMARK_PARTY);
  for(const entry of CHRISTMAS_ADVENTURES){
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1}));
    const area=plan.areas.find(a=>a.id===plan.openingAreaId)!;
    const task=plan.mainStory.milestones[0].skillChallenges![0];
    const actions=party.slice(0,2).map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`a-${i}`,
      text:task.commands![0],plannedCheck:task.check,suggestionIndex:1}));
    const results=actions.map((a,i)=>({playerId:a.playerId,skill:task.check.skill,success:i===0,
      challengeId:"check:0:0",summary:"Recorded check"}));
    const next=()=>localProposal({plan,area,memory:emptyMemory(),party,actions,results,settled:new Set(),battleWon:false,puzzleScene:false});
    const proposal=next();
    assert.ok(proposal?.kind==="decision");
    assert.deepEqual(proposal.prompt.suggestions,task.parallelObservations);
    area.observations=area.observations!.filter(o=>o.kind!=="ask");
    const withoutGuide=next();
    assert.ok(withoutGuide?.kind==="decision");
    assert.deepEqual(withoutGuide.prompt.suggestions,["Read the notice",area.observations.find(o=>o.readableAfter && o.kind==="inspect")!.commands![0]]);
  }
});

test("the earlier patrol and final battle pass roster review at all advertised levels and sizes",async()=>{
  const cache:RosterCache=new Map();
  for(const level of CHRISTMAS_ADVENTURES[0].levels){
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,levelRange:{min:level,max:level},
      preparedAdventure:CHRISTMAS_ADVENTURES[0].id,oneOffHours:4}));
    const reviewed=await reviewCampaignEncounters(plan,undefined,cache);
    assert.deepEqual(reviewed.encounters,plan.encounters);
  }
});
