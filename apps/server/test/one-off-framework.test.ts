import assert from "node:assert/strict";
import test from "node:test";
import {encounterLayout,missionLayout} from "@dnd/rules-engine";
import { CampaignPlaySchema, CHRISTMAS_ADVENTURES, NewCampaignSchema, ONE_OFF_PACING } from "@dnd/shared";
import { campaignLobby } from "../src/campaign-lobby";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { localProposal } from "../src/story-local";
import { applyRoundEffects, confrontationActions } from "../src/story-effects";
import { closingScenes } from "../src/adventures/closing-scenes";
import { storyAdjudication } from "../src/story-adjudication";
import { arrivalBrief, recentInvestigations, revealedExit } from "../src/turn-brief";
import { emptyMemory, preparedEnding, trackActions, victoryDecision } from "../src/story-state";
import { achieved, preparedObservation, record, witnessedReplies } from "../src/story-director";
import { guardedMenu } from "../src/story-options";
import { reviewCampaignEncounters, type RosterCache } from "../src/campaign-encounter-review";
import { checkProseIssues, generateScenario } from "../src/scenario";
import { battleWarning, missionReceipt } from "../src/story-roster";
import { checkStoryUpdate, rememberScene } from "../src/story-memory";
import { bypassDecision, preparedMove, writtenClue } from "../src/story-puzzles";
import { passageTerms } from "../src/story-passage";
import { travelObstacle } from "../src/story-route";
import { objectivePassage } from "../src/story-intent";
import { stories } from "../src/adventures/christmas-stories";
import { routeProblem } from "../src/one-off-framework";
import { puzzleContext } from "../src/prepared-adventure";
import { storyConnections } from "../src/adventures/clue-connections";
import { verifyConnections } from "./story-connection-checks";
import { arrivalForDetail, investigationForDetail, openingBackdrop, openingWithParty, storyNarration } from "../src/story-narration";
import { recoverOpening } from "../src/opening-recovery";
import { clarificationNarration, deferredOutcomes, stationaryOpening } from "../src/story-round";
import { explorationMenu, firstArrival, inspectionChoices, inspectionSplit, reunionTravel, sceneRecovery } from "../src/story-journey";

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
    record(memory,{...view,witnesses:[]},"discovery",area.name,landmark.finding);
    for(const label of follow) {
      assert.ok(!choices()?.suggestions.includes(label));
      assert.equal(preparedObservation(plan,area.id,memory,label,"Ada",undefined,seats),undefined);
    }
    record(memory,{...view,witnesses:["first"]},"discovery",area.name,landmark.finding);
    const repeat=preparedObservation(plan,area.id,memory,landmark.commands![0],"Ada",undefined,seats);
    assert.ok(repeat && repeat.text.includes("nothing new"),entry.title);
    assert.ok(!repeat.text.includes(landmark.finding));
    assert.ok(!choices()?.suggestions.includes(study));
    record(memory,view,"discovery",area.name,lead.finding);
    const menu=choices()!;
    for(const label of [...follow,study,travel]) assert.ok(menu.suggestions.includes(label),entry.title);
    assert.deepEqual(menu.suggestionChecks?.map(c=>c?.skill),menu.suggestions.map(label=>label===study?"perception":undefined));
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

test("starting the requested fight fulfills that choice alone, without requiring withdrawal",async()=>{
  for(const {id} of CHRISTMAS_ADVENTURES) {
    const input=NewCampaignSchema.parse({...family,preparedAdventure:id,oneOffHours:1});
    const {play}=campaignLobby(input,await generateScenario(input));
    const plan=play.plan!,progress=play.progress!,climax=plan.mainStory.climax!;
    const area=plan.areas.find(a=>a.id===plan.encounters[climax.encounterIndex].areaId)!;
    progress.currentAreaId=area.id;
    const view={areaId:area.id,location:area.name,witnesses:["a","b","c"]};
    const party=benchmarkParty(3,3,BENCHMARK_PARTY).map((h,i)=>({...h,playerId:view.witnesses[i]}));
    const label=climax.requiredBattle!.warning!.confront;
    const actions=[label,"Read the note",`${label} and rescue the keeper`].map((text,i)=>({
      text,playerId:view.witnesses[i],actionId:`act-${i}`}));
    const round={actions,party:true,results:[]};
    const combatants=party.map(h=>({id:h.id,kind:"pc"})) as import("@dnd/shared").CombatState["combatants"];
    const battle={storyClimax:true as const,combatants};
    assert.deepEqual(confrontationActions(plan,view,round,{combatants},party),[]);
    assert.deepEqual(confrontationActions(plan,view,round,{...battle,combatants:combatants.slice(1)},party),[]);
    assert.deepEqual(confrontationActions(plan,{...view,areaId:plan.openingAreaId},round,battle,party),[]);
    const matching=confrontationActions(plan,view,round,battle,party);
    assert.deepEqual(matching,[0]);
    const memory=emptyMemory();
    applyRoundEffects(memory,{plan,progress,view,party,round,actors:party.map(h=>h.name),phase:"combat",
      outcomes:matching.map(action=>({action,status:"resolved",quote:"The defenders close in."})),
      sharedArea:true,allowPreparation:false,battleWon:false,settledBefore:new Set()});
    assert.deepEqual(actions.map(a=>memory.actions?.find(r=>r.actionId===a.actionId)?.status),
      ["resolved","interrupted","interrupted"]);
    assert.equal(memory.finale,undefined);
  }
});

test("a locked screen reveals one layer per action and keeps all physical choices after a conversation",async()=>{
  for(const {id} of CHRISTMAS_ADVENTURES) {
    const input=NewCampaignSchema.parse({...family,preparedAdventure:id,oneOffHours:1});
    const {play}=campaignLobby(input,await generateScenario(input));
    const plan=play.plan!,area=plan.areas.find(a=>a.id==="final")!;
    const puzzle=plan.preparation!.puzzles.at(-1)!;
    const seats=["a","b"],memory=play.narrative=emptyMemory();
    play.progress!.currentAreaId=area.id;
    const recap=arrivalBrief(plan,memory,area.id,seats,true,new Set(),[]);
    const menu=firstArrival(play,seats,recap)!;
    if(id==="ready-missing-christmas-star") {
      assert.doesNotMatch(area.description,/sleigh|screen|guard rail|Pip|coal|lever|sunfire/i);
      assert.match(area.description,/lantern.*missing star.*catch froze shut/s);
      assert.match(area.description,/tracks appear in the ash.*towards the light/s);
      assert.doesNotMatch(area.description,/soot sprites/i);
      assert.match(puzzle.context!,/Three brass tabs.*One opens it.*Two hold the glass/s);
      assert.match(puzzle.mechanics!.orientation!,/opens the lid.*glass will slip/s);
      const attempt=(text:string)=>preparedMove(plan,area.id,text,new Set());
      assert.match(attempt("Test the left tab")?.quote??"",/glass trembles/);
      assert.match(attempt("Test the right tab")?.quote??"",/lid lifts/);
      assert.equal(attempt("Test the right tab")?.kind,"test");
      assert.equal(attempt("Push the right brass tab")?.kind,"solved");
      assert.equal(attempt("Press a tab"),undefined);
      assert.equal(attempt("What if I press the right tab?"),undefined);
      assert.doesNotMatch(JSON.stringify(puzzle),/\b(peg|sockets?|rods?|cradle)\b/i);
      assert.match(area.description,/scratches.*fire went out.*through the glass/s);
      assert.doesNotMatch(puzzle.mechanics!.orientation!,/\b(left|middle|right)\b/);
      assert.doesNotMatch([area.description,puzzle.context,puzzle.mechanics!.orientation,puzzle.fallback].join(" "),/\bcradle\b/i);
      const exits=puzzle.mechanics!.moves!.filter(m=>m.effect==="bypass" || m.effect==="advance");
      assert.ok(exits.length>=2);
      for(const exit of exits) assert.match(exit.response,/lantern.*light.*hearth/i);
      assert.match(plan.mainStory.climax!.requiredBattle!.warning!.text,/sprites.*ash.*tracks.*open lantern/);
      assert.match(plan.mainStory.climax!.requiredBattle!.warning!.text,/second bell.*after the star/s);
      assert.match(puzzle.context!,/brass casing/);
      assert.match(puzzle.fallback,/Break the brass casing/);
      assert.match(plan.mainStory.climax!.decision,/daylight to recharge/);
    } else if(id==="ready-midnight-sleigh-express") {
      assert.match(area.description,/locked screen/);
      assert.match(area.description,/guard rail lies folded/);
      assert.match(puzzle.context!,/points lock until the whole train is clear/);
    }
    assert.doesNotMatch(area.description,/folded note|spare |glass strip|ABC order|wrong pull/i);
    assert.ok(!recap?.reminder);
    const [first,second]=puzzle.writtenSources!.map(s=>`Read the ${s}`);
    const pair=`${first} and the ${puzzle.writtenSources![1]}`;
    const keeper=area.observations!.find(o=>o.kind==="ask")!;
    const options=explorationMenu(play,seats,menu).suggestions;
    const overview=area.observations!.find(o=>o.finding===puzzle.context)!;
    assert.deepEqual(options,[keeper.commands![0],overview.commands![0]]);
    assert.ok(!area.description.includes(overview.finding));
    assert.ok(!area.description.includes(writtenClue(puzzle,first,"Ada")!.finding));
    if(puzzle.mechanics!.socketBoard) {
      assert.doesNotMatch(area.description,/socket/);
      assert.match(puzzle.mechanics!.orientation!,/wrong pull jams/i);
    }
    const view={areaId:area.id,location:area.name,witnesses:seats};
    record(memory,view,"discovery",area.name,keeper.finding);
    const afterTalk=()=>explorationMenu(play,seats,{playerId:null,question:keeper.question,suggestions:keeper.suggestions}).suggestions;
    assert.deepEqual(afterTalk(),id==="ready-missing-christmas-star"
      ? ["Ask Dotti about sunfire","Ask Dotti why she didn’t ask for help",overview.commands![0]] : [overview.commands![0]]);
    record(memory,view,"discovery",area.name,overview.finding);
    assert.deepEqual(afterTalk().slice(0,3),[id==="ready-missing-christmas-star"?"Examine the tabs":"Examine the controls",first,second]);
    assert.ok(afterTalk().includes("Read the note"));
    memory.puzzles=[{index:0,witnesses:["a"],attempts:[],clues:[writtenClue(puzzle,first,"Ada")!.finding]}];
    assert.ok(afterTalk().includes(second));
    assert.ok(!afterTalk().includes(pair) && !afterTalk().includes(first));
    memory.puzzles[0].clues.push(writtenClue(puzzle,second,"Ben")!.finding);
    assert.equal(afterTalk()[0],id==="ready-missing-christmas-star"?"Examine the tabs":"Examine the controls");
    memory.puzzles[0].clues.push(`Ada examines the controls. ${puzzle.mechanics!.orientation}`);
    const moves=afterTalk().slice(0,3);
    assert.equal(moves.length,3);
    for(const move of moves) assert.ok(preparedMove(plan,area.id,move,new Set()),`${id}: ${move}`);
    assert.ok(afterTalk().includes("Compare the clues"));
    assert.ok(!afterTalk().includes(second));
    memory.mechanisms=[{index:0,locked:true,progress:"The lock jams.",witnesses:seats}];
    assert.ok(!afterTalk().some(s=>moves.includes(s)));
  }
});

test("reading a record and inspecting trail details add fresh spoken detail without changing the clue",async()=>{
  for(const entry of CHRISTMAS_ADVENTURES) {
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:1}));
    const area=plan.areas.find(a=>a.id==="trail")!;
    for(const finding of [stories[entry.storyId].record,...stories[entry.storyId].sideDetails.map(d=>d[1])]) {
      const o=area.observations!.find(o=>o.finding===finding)!;
      const action=preparedObservation(plan,area.id,emptyMemory(),o.commands![0],"Ada",undefined,["a"])!;
      const render=(detail:"balanced"|"rich"|"concise")=>investigationForDetail(action.text,area,detail,[],action.prompt.story.outcomes);
      assert.ok(o.reaction,entry.id);
      assert.equal(render("concise"),action.text);
      assert.equal(render("balanced"),`${action.text} ${o.reaction}`);
      assert.ok(!render("rich").includes(stories[entry.storyId].discovery));
    }
  }
});

test("a second hero earns distinct evidence from a successful Investigation of a discovered object",async()=>{
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  for(const {id} of CHRISTMAS_ADVENTURES) {
    const input=NewCampaignSchema.parse({...family,preparedAdventure:id,oneOffHours:1});
    const {play}=campaignLobby(input,await generateScenario(input));
    const plan=play.plan!;
    const area=plan.areas.find(a=>a.id==="trail")!;
    play.progress!.currentAreaId=area.id;
    const source=area.observations!.find(o=>o.closeStudy)!;
    const {subject,finding}=source.closeStudy!;
    const view={areaId:area.id,location:area.name,witnesses:[party[0].playerId!]};
    const memory=rememberScene(emptyMemory(),view,source.finding,{fact:source.finding},[],plan);
    const playerId=party[1].playerId!,text=`Look more closely at the ${subject}`;
    const label=`Investigate the ${subject}`;
    const menu=(narrative=memory)=>explorationMenu({...play,narrative},[playerId],{
      playerId:null,question:"Next?",suggestions:["Discuss the next step"]});
    assert.ok(!menu(emptyMemory()).suggestions.includes(label));
    const choices=menu(),suggestionIndex=choices.suggestions.indexOf(label);
    const plannedCheck=choices.suggestionChecks?.[suggestionIndex];
    assert.equal(plannedCheck?.skill,"investigation",id);
    const attempt=(success?:boolean)=>localProposal({plan,area,memory,party,
      actions:[{actionId:"study",playerId,characterId:party[1].id,text:label,suggestionIndex,plannedCheck}],
      results:success===undefined?[]:[{playerId,skill:"investigation",success,summary:"Investigation",challengeId:null}],
      settled:new Set(),battleWon:false,puzzleScene:false});
    assert.equal(attempt()?.kind,"check");
    const failed=attempt(false);
    assert.ok(failed?.kind==="decision",id);
    assert.equal(failed.prompt.story.outcomes?.[0].status,"failure");
    assert.ok(!failed.text.includes(finding));
    assert.equal(attempt(true)?.kind,"decision");
    assert.ok(!menu({...memory,actions:[{actionId:"study",playerId,intent:label,location:area.name,
      witnesses:[playerId],evidence:failed.text,status:"failure"}]}).suggestions.includes(label));
    const resolve=(prior=memory,success=true,request=text)=>localProposal({plan,area,memory:prior,party,
      actions:[{actionId:"study",playerId,characterId:party[1].id,text:request}],
      results:[{playerId,skill:"investigation",success,summary:"Investigation",challengeId:null}],
      settled:new Set(),battleWon:false,puzzleScene:false});
    assert.equal(resolve(emptyMemory()),undefined);
    assert.equal(resolve(memory,false),undefined);
    assert.equal(resolve(memory,true,`${text} and take it`),undefined);
    const result=resolve();
    assert.ok(result?.kind==="decision",id);
    assert.equal(result.prompt.story.outcomes?.[0].status,"success");
    assert.equal(result.prompt.story.fact,finding);
    assert.ok(result.text.includes(finding) && !result.text.includes(source.finding));
    const after=rememberScene(memory,{...view,witnesses:[playerId]},result.text,result.prompt.story,[],plan);
    assert.ok(!menu(after).suggestions.includes(label));
    assert.equal(resolve(after),undefined);
    const prior=emptyMemory();
    prior.actions=[{actionId:"first",location:area.name,playerId:view.witnesses[0],witnesses:view.witnesses,
      intent:`Examine the ${subject}`,evidence:`Ada finds the ${subject} in the dust.`,status:"resolved"}];
    assert.equal(resolve(prior,true,`Investigate the ${subject}`)?.kind,"decision",id);
    prior.actions[0].evidence=`Ada finds no sign of the ${subject}.`;
    assert.equal(resolve(prior),undefined);
    prior.actions[0].evidence=`Ada finds the ${subject} in the dust.`;
    prior.actions[0].witnesses=[];
    assert.equal(resolve(prior),undefined);
  }
});

test("another search must not end on the same image, even for a different hero",async()=>{
  const input=NewCampaignSchema.parse({...family,preparedAdventure:"ready-missing-christmas-star",oneOffHours:1});
  const {play}=campaignLobby(input,await generateScenario(input));
  const plan=play.plan!,area=plan.areas.find(a=>a.id==="trail")!;
  const note=plan.areas.find(a=>a.id==="final")!.observations!.find(o=>o.subjects.includes("note"))!;
  assert.match(note.finding,/crossed out the last line/);
  assert.doesNotMatch(note.finding,/\bendings?\b/);
  play.progress!.currentAreaId=area.id;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const memory=emptyMemory(),view={areaId:area.id,location:area.name,witnesses:party.map(h=>h.playerId!)};
  const image="its tip catching the moonlight.";
  const evidence=`A feather sticks out of the soot, ${image}`;
  memory.actions=[{actionId:"earlier",location:area.name,playerId:view.witnesses[0],witnesses:[view.witnesses[0]],
    intent:"Inspect the soot",evidence,status:"resolved"}];
  const round={party:true,actions:[{actionId:"next",playerId:view.witnesses[1],text:"Examine the chimney cover"}],results:[]};
  const review=storyAdjudication({plan,party,progress:play.progress!,memory,view,round,stages:[],victory:false,allowInspection:true});
  assert.match(review.assess("You missed three endings.",{}).error!,/private/);
  const assess=(quote:string)=>review.assess(quote,{outcomes:[{action:0,status:"resolved",quote}]}).error;
  const repeated=`Hero 2 examines the chimney cover and sees the feather, ${image}`;
  assert.match(assess(repeated)!,/repeats an earlier search/);
  assert.equal(assess("Hero 2 finds a clean patch on the chimney cover where the snow slid off."),null);
  assert.deepEqual(recentInvestigations(memory,area.name),[evidence]);
  assert.deepEqual(recentInvestigations(memory,"Elsewhere"),[]);
  memory.actions[0].witnesses=[];
  assert.equal(assess(repeated),null);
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

test("new main-route puzzles must actually change access or release the confrontation",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:"ready-midnight-sleigh-express",oneOffHours:2}));
  assert.equal(routeProblem(plan,true),undefined);
  const shortcut=structuredClone(plan);
  const [first,last]=plan.preparation!.puzzles;
  shortcut.routes.push({from:plan.openingAreaId,to:last.areaId,partyTravelMinutes:1,description:"A public path runs up the mountain."});
  assert.match(routeProblem(shortcut,true)!,/already reachable/);
  assert.equal(routeProblem(shortcut),undefined);
  assert.equal(travelObstacle(shortcut,first.areaId,last.areaId,undefined,new Set())?.kind,"puzzle");
  delete plan.mainStory.climax!.requiredBattle!.afterPuzzle;
  assert.match(routeProblem(plan,true)!,/final confrontation/);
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
    assert.equal(routeProblem(plan,true),undefined);
    const context=puzzleContext(plan,last)!;
    assert.ok(context?.includes(story.screen));
    assert.ok(plan.areas.at(-1)!.observations?.some(o=>o.finding===context));
    for(const source of puzzles[last].writtenSources!) {
      assert.ok(context.includes(source));
      assert.ok(!context.includes(writtenClue(puzzles[last],`Read the ${source}`,"Ada")!.finding));
    }
    assert.ok(!context.includes(puzzles[last].mechanics!.proof!.result));
    const old=structuredClone(plan);
    delete old.preparation!.puzzles[last].context;
    assert.equal(puzzleContext(old,last),story.screen);
    if(last>0) assert.ok(puzzles[0].writtenSources!.every(source=>puzzleContext(plan,0)?.includes(source)));
    arrangements.push(puzzles.map(p=>p.mechanics!.steps));
    for(const [index,puzzle] of puzzles.entries()){
      const {areaId,mechanics}=puzzle;
      const {moves,steps,proof}=mechanics!;
      const [reason,change,goal]=index===last ? story.locks!.screen : story.locks!.approach[index];
      const room=plan.areas.find(a=>a.id===areaId)!;
      assert.ok(room.description.includes(reason) && room.scene?.goal.includes(reason));
      assert.ok(mechanics!.orientation?.includes(goal),mechanics!.orientation);
      assert.ok(!publicScenes.includes(change) && proof!.result.includes(change));
      assert.ok(moves!.filter(m=>m.effect!=="advance" || m.at!==steps!.length-1).every(m=>!m.response.includes(change)));
      assert.equal(puzzle.writtenSources!.length,2);
      for(const name of puzzle.writtenSources!) assert.ok(writtenClue(puzzle,`Read the ${name}`,"Ada"));
      const forward=plan.routes.find(r=>r.from===areaId);
      if(forward) {
        assert.equal(travelObstacle(plan,areaId,forward.to,undefined,settled)?.kind,"puzzle");
        assert.equal(travelObstacle(plan,forward.to,areaId,undefined,settled),undefined);
        for(const result of [proof!.result,mechanics!.bypassCost])
          assert.equal(revealedExit(plan,areaId,index,result,settled)?.id,forward.to,result);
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
      const menu=battleWarning(plan,area,puzzles.length-1,size);
      assert.ok(menu);
      const field=encounterLayout("close-quarters");
      field.zones.find(z=>z.id===field.partyStart)!.halfCover=true;
      const mission=plan.encounters[climax.encounterIndex].prep!.mission!;
      const deadline=missionLayout(field,mission,size,"standard",false).mission!.byRound;
      assert.equal(deadline,missionLayout(encounterLayout("close-quarters"),mission,size,"standard",false).mission!.byRound+1);
      assert.ok(menu.warning.includes(story.alarm));
      assert.doesNotMatch(menu.warning,/round \d|round late|team bonus|partial rescue|by the end of round/i);
      // The warning shares the final move's narration. It must not
      // introduce a second action, such as an unattributed transfer.
      const view={areaId:area,location:plan.areas.find(a=>a.id===area)!.name,witnesses:["a"]};
      assert.equal(checkStoryUpdate({},menu.warning,plan,emptyMemory(),view,[],[],["Look around"]),null);
    }
    const routes=climax.routes!.filter(r=>!r.requiresHandoff);
    assert.equal(climax.routes!.length,story.handoffChoice?3:2);
    assert.equal(routes.length,2);
    const links=storyConnections(entry.storyId,plan);
    assert.ok(links.some(l=>l.b===puzzles.at(-1)?.context));
    assert.ok(links.some(l=>l.a===story.closeStudy?.finding));
    assert.ok(links.some(l=>l.success===story.lead[3]));
    // The explanation must still be reachable on a route that skipped
    // every optional clue, in every duration and puzzle arrangement.
    const speaker=plan.areas.find(a=>a.id===area)!.observations!.find(o=>o.publicReply)!;
    const answer=preparedObservation(plan,area,emptyMemory(),speaker.commands![0],"Ada",undefined,["a","b"]);
    assert.ok(answer?.text.includes(story.keeper[2]));
    verifyConnections(plan,links);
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
      const [reaction,last]=closingScenes[entry.storyId][i];
      assert.ok(ending!.epilogue.startsWith(reaction),entry.title);
      assert.ok(ending!.epilogue.endsWith(last));
      if(entry.storyId==="missing-christmas-star") {
        assert.match(reaction,/third (sleigh )?bell/);
        const delivery=`${reaction} ${last}`;
        assert.match(delivery,/giant biscuit/);
        assert.match(delivery,/carry (it|the giant biscuit) out to the landing field/);
        assert.doesNotMatch(reaction,/wingbeat|flies into/);
        assert.doesNotMatch(objective.aftermath!,/oven/);
        assert.match(last,/feather from a scrap of brass/);
        assert.match(last,/village star back to the bakery/);
        assert.match(last,/empty iron hook/);
        assert.match(`${reaction} ${last}`,i===0 ? /Grandad’s songs never come back/ : /whole year for another midnight ride/);
      }
      assert.ok(!ending!.epilogue.includes(closingScenes[entry.storyId][1-i][1]));
      assert.ok(!publicScenes.includes(last));
      const short=preparedEnding({...play,narrative:memory,session:{...play.session,storyDetail:"concise"}},
        progress,["climax"],true,view.witnesses);
      assert.ok(short && !short.epilogue.includes(last));
      if(entry.storyId==="missing-christmas-star") assert.match(short.epilogue,/new brass feather.*empty iron hook/);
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
