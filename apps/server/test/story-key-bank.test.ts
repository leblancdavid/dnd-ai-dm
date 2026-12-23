import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlanSchema, CampaignPlaySchema, RULESET, type Character, type CampaignPlay } from "@dnd/shared";
import { applyProgressCommand } from "../src/campaign-progress";
import { battleHandoff, blockedStations, clearedGuard, earlierVictoryNotice, guardedExit, missingStationInput, nextBattle, passageGate, preparedPassageGrant, recordPassage, recordDetour, travelObstacle } from "../src/story-route";
import { mockScenario } from "../src/mock-scenario";
import { dependencyPassages, missingCastLocations, rehearsalPuzzles } from "../src/scenario";
import { alternateEvidence, compileKeyBank, keyBankDraft, proposedBank, validatedBank, liveBank } from "../src/story-key-bank";
import { checkStoryUpdate, puzzlePromptError, rememberScene, uncoveredActions } from "../src/story-memory";
import { bypassDecision, footingTests, isControlRequest, preparedMove, preparedPassage, puzzleActionEvidence, puzzlePlanError, puzzleTransition, resumeOperation, socketPreview, stationRequest, unnamedControl, writtenClue } from "../src/story-puzzles";
import { blockAfterDeath, checkDisposition, controlSnapshot, emptyMemory, recoveryDecision, trackActions, withdrawIntent } from "../src/story-state";
import { applyRoundEffects } from "../src/story-effects";
import { climaxBlock, containmentOption, earlierEncounterHere, finaleHere, progressionQuestion, progressionTrace, remainingControls, storyProgression } from "../src/story-progression";
import { actionCheckId, storyAdjudication } from "../src/story-adjudication";
import { compileOptions, currentOption, guardedMenu, prepareMenu, selectedMove, selectedTerms } from "../src/story-options";
import { boundedAttempt } from "../src/story-ruling";
import { localProposal } from "../src/story-local";
import { inspectionPassage } from "../src/story-puzzle-narration";
import { clauses, transfer } from "../src/story-operations";
import { dmGuide } from "../src/dm-guide";
import { firstArrival } from "../src/story-journey";
import { battleApproach, battleWarning } from "../src/story-roster";
import { passageDecision, passageTerms } from "../src/story-passage";
import { heardPuzzleFacts, preparedObservation, puzzleLead } from "../src/story-director";
import { arrivalBrief, obstacleDecision, revealedExit, roundBrief, routeFocus, stalledDecision, turnBrief } from "../src/turn-brief";
import { clueDecision, commitsChoice, crossingDecision, inputDecision, inspectControls, keyClarification, lockedDecision, noteClarification, puzzleQuestion, socketClarification, socketDecision } from "../src/story-puzzles";

const seed = {areaId:"inn",title:"Pump house",target:"intake",other:"vent",third:"drain",
  purpose:"fill the reservoir",result:"The water climbs to the brass rim.",
  bypass:"Use the spare tank",cost:"The last tank of clean water empties."};
const positions = ["left","middle","right"];

test("simultaneous attempts on one object account for mixed rolls together",()=>{
  const actions=["a","b"].map(playerId=>({playerId,characterId:playerId,text:"Steady the cart."}));
  const rolls=actions.map(({playerId},i)=>({playerId,skill:"athletics" as const,summary:"Recorded",success:i===0}));
  const brief=()=>JSON.parse(roundBrief(actions,rolls,[]));
  assert.match(brief().sharedResult,/one consistent final state/);
  actions[1].text="Steady the boat.";
  assert.equal(brief().sharedResult,undefined);
  actions[1].text=actions[0].text;
  rolls[1].success=true;
  assert.equal(brief().sharedResult,undefined);
});

test("a saved socket selector accepts physical placements and charges only an explicit failed pull",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const p=compileKeyBank({...seed,device:"sockets"});
  plan.preparation!.puzzles=[p];
  p.setup="A loose peg, three sockets and a handle stand by the pump.";
  delete p.mechanics.socketBoard;
  p.mechanics.orientation="Place the peg. Pull to pump water.";
  p.mechanics.rule="Each socket holds the peg.";
  p.mechanics.steps=["Select the middle socket","Pull the handle"];
  p.mechanics.moves=[
    ...positions.map(side=>({at:0,action:`Select the ${side} socket`,response:`The ${side} marker lights.`,
      effect:side==="middle" ? "advance" as const : "test" as const})),
    ...[0,1].map(at=>({at,action:"Lift the peg",effect:"reset" as const,response:"The marker goes dark."})),
    {at:0,action:"Pull the handle",effect:"test",response:"The pump stalls for ten minutes. The peg pops loose."},
    {at:1,action:"Pull the handle",effect:"advance",response:seed.result}];
  const run=(text:string)=>preparedMove(plan,"inn",text,new Set());
  for(const side of positions) {
    const place=`Put the peg in the ${side} socket`;
    const preview=run(place)!;
    assert.equal(preview.kind,side==="middle" ? "progress" : "test");
    assert.doesNotMatch(preparedPassage(p,preview,"Ada")!,/minutes|pull/);
    const pull=run(`${place} and pull.`)!;
    assert.equal(pull.kind,side==="middle" ? "solved" : "test");
    assert.equal(pull.reset,side!=="middle");
    const saved=rememberScene(emptyMemory(),{areaId:"inn",location:"Pump house",witnesses:["a"]},pull.quote,{puzzle:pull},[],plan);
    assert.equal(saved.mechanisms?.[0].setting,side==="middle" ? "Select the middle socket" : undefined);
    assert.match(preparedPassage(p,pull,"Ada")!,side==="middle" ? /brass rim/ : /ten minutes/);
    assert.equal(run(`${place} and pull if the light is green`),undefined);
  }
  plan.preparation!.puzzles=[{...p,setup:"Three pegs and a handle."}];
  assert.equal(run("Put the peg in the middle socket."),undefined);
});

test("spoken circuit lists identify their ordering independently of physical positions",()=>{
  for(const device of ["keys","sockets","crossing"] as const) {
    const orientation=compileKeyBank({...seed,device}).mechanics!.orientation!;
    assert.match(orientation,/Names in ABC order: drain, intake, vent\. Use clues for/);
    if(device==="crossing") assert.match(orientation,/No retries\. Only the backup works/);
    const longest=compileKeyBank({...seed,device,sources:"testimony",purpose:"x".repeat(70),
      target:"a".repeat(16),other:"b".repeat(16),third:"c".repeat(16)}).mechanics!.orientation!;
    assert.ok(longest.length<=360,`${device}: ${longest.length}`);
    assert.doesNotMatch(orientation,/right (?:serve|paths lead to) drain/);
  }
});

test("fill missing cast locations in order without relocating a known witness",()=>{
  const {npcs,areas}=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}}).blueprint;
  const cast=[{...npcs[0],name:"Tess",areaId:undefined},npcs[0],{...npcs[0],name:"Kit",areaId:undefined}];
  const edit=missingCastLocations(cast,areas)!;
  assert.deepEqual(edit.missing.map(m=>m.index),[0,2]);
  assert.throws(()=>edit.apply({locations:[areas[0].id]}));
  assert.throws(()=>edit.apply({locations:[areas[0].id,"absent-area"]}));
  const fixed=edit.apply({locations:[areas[1].id,areas[0].id]});
  assert.deepEqual(fixed.map(n=>n.areaId),[areas[1].id,npcs[0].areaId,areas[0].id]);
  assert.equal(cast[0].areaId,undefined);
  assert.equal(missingCastLocations(fixed,areas),undefined);
});

test("label repairs retain valid circuits and the fixed draft before compilation",()=>{
  for(const third of ["left","vent","drain pipe","DRAIN"]) {
    const proposal=proposedBank.parse({...seed,third});
    assert.throws(()=>validatedBank(proposal));
    assert.deepEqual(validatedBank(proposal,{target:"pipe",other:"valve",third:"drain"}),seed);
    assert.throws(()=>validatedBank(proposal,{target:"pipe",other:"valve",third:"intake"}));
  }
  assert.equal(proposedBank.safeParse({...seed,cost:""}).success,false);
});

test("loss revisions use the complete ending budget without enlarging spoken receipts",()=>{
  const scenario=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
  const edit=dependencyPassages(scenario,["story.endings[2]: Account for the retreat."])!;
  const line0="The fleet stays at anchor until the storm ends. ".repeat(16).trim();
  assert.ok(line0.length>600);
  assert.equal(edit.apply([edit.schema.parse({line0}).line0]).blueprint.mainStory.endings[2],line0);
  assert.equal(edit.schema.safeParse({line0:line0.repeat(2)}).success,false);
  const receipt=dependencyPassages(scenario,["story.climax.routes[0].objective.result: Record the helm."])!;
  assert.equal(receipt.passages[0].maxCharacters,180);
});

test("dependency repairs can clarify a fallback and offstage plan without changing travel or triggers",()=>{
  const scenario=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
  const edit=dependencyPassages(scenario,["story.milestones[0].objective: Provide a fallback.",
    "cast[0].agenda.offstage: Do not assume a journey.","events[0].change: Keep the warning local."])!;
  const change="The keeper lights a signal at the dock.";
  const objective="Find the crossing from the logbook or ask the keeper.";
  const offstage="Stay at the dock.";
  assert.equal(edit.schema.safeParse({line0:objective,line1:offstage,line2:change.repeat(11)}).success,false);
  const result=edit.apply([objective,offstage,change]).blueprint;
  assert.equal(result.mainStory.milestones[0].objective,objective);
  assert.equal(result.npcs[0].agenda?.offstage,offstage);
  assert.equal(result.npcs[0].areaId,scenario.blueprint.npcs[0].areaId);
  assert.deepEqual(result.preparation.developments![0],{...scenario.blueprint.preparation.developments![0],change});
  assert.equal(dependencyPassages(scenario,["cast[0].areaId: Move the keeper."]),undefined);
});

test("a paid path can add missing progress without replacing a compiled device",()=>{
  for(const device of ["sockets","keys","crossing","echoes"] as const) {
    const scenario=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
    const original={...seed,device};
    const station=compileKeyBank(original);
    scenario.blueprint.preparation.puzzles=[station];
    const seeds=new Map([[station.clues,original]]);
    const problems=["puzzles[0].mechanics.bypasses: Payment never fills the reservoir.",
      "story.endings[2]: Preserve the price."];
    const edit=dependencyPassages(scenario,problems,seeds)!;
    const line0="The reservoir fills.",line1="The spent tank remains empty.";
    assert.equal(edit.schema.safeParse({line0:line0.repeat(8),line1}).success,false);
    const fixed=edit.apply([line0,line1]).blueprint;
    const next={...original,cost:`${seed.cost} ${line0}`};
    assert.deepEqual(fixed.preparation.puzzles[0],compileKeyBank(next));
    assert.equal(fixed.mainStory.endings[2],line1);
    assert.deepEqual(seeds.get(station.clues),next);
    assert.equal(dependencyPassages(scenario,problems,seeds),undefined);
    seeds.set(station.clues,original);
    station.setup+=" A custom tool appears.";
    assert.equal(dependencyPassages(scenario,problems,seeds),undefined);
  }
});

test("a remote backup supply can be placed locally without rewriting payment or mechanism",()=>{
  const scenario=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
  const p=compileKeyBank({...seed,device:"sockets"});
  scenario.blueprint.preparation.puzzles=[p];
  const at=scenario.blueprint.areas.findIndex(a=>a.id===seed.areaId);
  const edit=dependencyPassages(scenario,["puzzles[0].mechanics.bypasses: The spare tank is elsewhere. No delivery.",
    "story.climax.routes[0].objective.result: Establish the landing."])!;
  assert.deepEqual(edit.passages.map(l=>l.path),[`areas[${at}].objects`,"story.climax.routes[0].objective.result"]);
  const objects="One full spare tank sits beside the pump.";
  const fixed=edit.apply([objects,"The boat lands safely."]);
  assert.equal(fixed.blueprint.areas[at].geography?.objects,objects);
  assert.deepEqual(fixed.blueprint.preparation.puzzles,[p]);
  assert.equal(dependencyPassages(scenario,["puzzles[0].mechanics.bypasses: Free access."]),undefined);
  assert.equal(dependencyPassages(scenario,["puzzles[8].fallback: Delivery missing."]),undefined);
});

test("a recent reading stays shared without repeating it immediately or revealing the other source",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,device:"sockets",sources:"correspondence"});
  puzzle.context="Three sockets control the pump that fills the reservoir.";
  plan.preparation!.puzzles=[puzzle];
  const memory=emptyMemory(),view={areaId:"inn",location:plan.areas.find(a=>a.id==="inn")!.name,witnesses:["a"]};
  const arrival=arrivalBrief(plan,memory,"inn",["a"],true,new Set(),[]);
  assert.equal(arrival?.reminder,puzzle.context);
  const reply=writtenClue(puzzle,"Read the reply","Ada")!;
  const history=[{role:"assistant" as const,content:reply.quote,narration:[reply.quote]}];
  memory.puzzles=[{index:0,witnesses:["a"],attempts:[],clues:[reply.finding]}];
  const inspect=inspectControls(puzzle,"Examine the controls","Ada")!;
  const passage=inspectionPassage(plan,0,inspect,memory,view,history);
  assert.ok(passage.startsWith(puzzle.context));
  assert.ok(passage.includes(inspect) && !passage.includes(reply.finding));
  assert.doesNotMatch(passage,/The letter says/);
  const later=[...history,{role:"assistant" as const,content:"Rain begins.",narration:["Rain begins."]}];
  assert.ok(inspectionPassage(plan,0,inspect,memory,{...view,witnesses:["a","b"]},later).includes(reply.finding));
  assert.ok(!inspectionPassage(plan,0,inspect,memory,view,[]).includes(reply.finding));
});

test("a generated pump explains all three jobs before asking for a position",()=>{
  const controlUses={target:"admits river water",other:"lets trapped air escape",third:"empties the tank",
    problem:"The flood stripped the paint from the controls."};
  for(const device of ["keys","sockets"] as const) {
    const proposal={...seed,device,controlUses};
    assert.throws(()=>liveBank({...seed,device}),/controlUses/);
    assert.throws(()=>liveBank({...proposal,controlUses:{...controlUses,other:controlUses.third}}));
    assert.throws(()=>liveBank({...proposal,controlUses:{...controlUses,target:"opens the left valve"}}));
    const p=compileKeyBank(liveBank(proposal));
    assert.match(p.context!,/flood.*Drain empties the tank.*Intake admits river water.*Vent lets trapped air escape/);
    assert.doesNotMatch(p.context!,/\b(left|middle|right)\b/);
    const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
    const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
    plan.preparation!.puzzles=[p];
    const recap=arrivalBrief(plan,emptyMemory(),seed.areaId,["a","b"],true,new Set(),[]);
    assert.equal(recap?.reminder,p.context);
    const physical=compileKeyBank({...seed,device});
    assert.deepEqual(p.mechanics.moves,physical.mechanics.moves);
    assert.equal(p.clues,physical.clues);
    if(device==="sockets") assert.match(p.mechanics.orientation!,/One peg fits all three/);
    const revised=alternateEvidence(proposal,p);
    if(revised) assert.equal(compileKeyBank(revised).context,p.context);
  }
});

test("arrival offers only the source names announced at this specific device",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const area=plan.areas.find(a=>a.id==="inn")!;
  delete area.observations;
  const memory=emptyMemory(),seats=["a","b"];
  const play:CampaignPlay={plan,narrative:memory,session:{status:"active",number:1,decision:null},
    progress:{currentAreaId:area.id,visitedAreaIds:[area.id],revision:0,travelledPaths:[],elapsedMinutes:0,exploration:[],quests:[]}};
  const recap=()=>arrivalBrief(plan,memory,area.id,seats,true,new Set(),[]);
  for(const device of ["keys","crossing","sockets","echoes"] as const) {
    const puzzle=compileKeyBank({...seed,device});
    plan.preparation!.puzzles=[puzzle];
    const announced=recap();
    const pair=`Read the ${puzzle.writtenSources!.join(" and the ")}`;
    const menu=firstArrival(play,seats,announced)!;
    assert.deepEqual(menu.suggestions,[pair,...puzzle.writtenSources!.map(s=>`Read the ${s}`)]);
    assert.deepEqual(menu.suggestionChecks,[null,null,null]);
    const actions=seats.map(playerId=>({playerId,actionId:playerId,characterId:playerId,text:pair}));
    const party=seats.map((playerId,i)=>({id:playerId,name:i?"Ben":"Ada",playerId,hp:10})) as Character[];
    const proposal=localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),puzzleScene:true,battleWon:false});
    assert.ok(proposal?.kind==="decision",device);
    assert.equal(proposal.prompt.story.puzzle?.quote,writtenClue(puzzle,pair,"Ada")!.quote.replace("Ada reads","Ada and Ben read"));
    assert.deepEqual(proposal.prompt.story.outcomes?.map(o=>o.together),[[0,1],[0,1]]);
    const {question,suggestions,suggestionChecks}=proposal.prompt;
    assert.equal(suggestions.length,4,device);
    assert.deepEqual(suggestionChecks,[null,null,null,null]);
    assert.equal(suggestions[3],"Compare the clues");
    assert.equal(puzzlePromptError(plan,"inn",memory,[],question,suggestions),undefined);
    assert.deepEqual(suggestions.slice(0,3).map(s=>s.split(" ").at(-2)),device==="echoes" ?
      ["low","middle","high"] : ["left","middle","right"]);
    for(const s of suggestions.slice(0,3)) assert.ok(preparedMove(plan,"inn",s,new Set()),s);
    if(device!=="sockets") assert.match(question,/wrong/i);
    assert.equal(firstArrival(play,seats,undefined),undefined);
    puzzle.clues="The papers are torn.";
    assert.equal(firstArrival(play,seats,recap()),undefined);
    assert.equal(firstArrival(play,seats,announced),undefined);
  }
});

test("a local control panel qualifies one key bank without bypassing lockout or ambiguous stations",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  plan.preparation!.puzzles=[compileKeyBank(seed)];
  plan.areas.find(a=>a.id==="inn")!.description="A control panel stands beside the pump.";
  const text="Press the left key at the panel.";
  const move=(request:string)=>preparedMove(plan,"inn",request,new Set());
  assert.ok(move(text));
  assert.deepEqual(move(text),move("Press the left key."));
  assert.deepEqual(move(text.replace("Press","Test")),move("Test the left key."));
  assert.equal(preparedMove(plan,"inn",text,new Set(),[{index:0,locked:true}]),undefined);
  for (const bad of [text.replace("panel","console"),text.replace("left ",""),text.replace("."," if safe.")])
    assert.equal(move(bad),undefined);
  plan.preparation!.puzzles.push(compileKeyBank({...seed,title:"Another pump"}));
  assert.equal(preparedMove(plan,"inn",text,new Set([1])),undefined);
});

test("numbered instruments use the full local route for selection and evidence",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const first=compileKeyBank(seed);
  plan.preparation!.puzzles=[compileKeyBank({...seed,title:"Outlet",result:"The channel empties into the lake."}),first];
  plan.oneOffRoute=[{kind:"puzzle",index:1},{kind:"puzzle",index:0}];
  const text="Press the left key on the first instrument.";
  const move=preparedMove(plan,"inn",text,new Set())!;
  const scene={plan,here:"inn",memory:emptyMemory(),party:[],settled:new Set<number>()};
  const menu={suggestions:[text],suggestionChecks:[null]};
  const operations=compileOptions(scene,menu);
  assert.equal(operations?.[0]?.kind,"device");
  const selected={...selectedTerms({...menu,operations},"a",text,0),playerId:"a",text};
  assert.deepEqual(selectedMove(scene,selected),move);
  assert.equal(currentOption({...scene,settled:new Set([1])},selected),false);
  assert.equal(currentOption(scene,{...selected,text:text.replace("first","second")}),false);
  assert.equal(currentOption({...scene,memory:{...scene.memory,mechanisms:[{index:1,locked:true,completedSteps:0,progress:"Locked."}]}},selected),false);
  assert.equal(move.index,1);
  assert.equal(preparedMove(plan,"inn",text,new Set([1])),undefined);
  assert.equal(preparedMove(plan,"inn",text.replace("first","second"),new Set([1]))?.index,0);
  assert.equal(preparedMove(plan,"inn",text.replace("left ",""),new Set()),undefined);
  const quote=preparedPassage(first,move,"Iris")!;
  const validate=(request:string)=>checkStoryUpdate({puzzle:move,outcomes:[{action:0,status:"resolved",quote}]},quote,
    plan,emptyMemory(),{areaId:"inn",location:"Inn",witnesses:["a"]},[],
    [{name:"Iris",playerId:"a",hp:10}] as Character[],[request],["a"]);
  assert.equal(validate(text),null);
  assert.ok(validate(text.replace("first","second")));
  plan.areas.find(a=>a.id==="inn")!.description="Two preservation stations stand against the wall.";
  const request="Place the loose peg in the right socket at the second preservation station.";
  assert.equal(stationRequest(plan,0,request),"Place the loose peg in the right socket");
  assert.equal(stationRequest(plan,1,request),undefined);
  assert.equal(stationRequest(plan,0,request.replace("preservation","unrelated")),undefined);
  const price="Use the spare tank at the first station.";
  assert.ok(bypassDecision(first,stationRequest(plan,1,price)!,"Iris"));
  assert.equal(preparedMove(plan,"inn",price,new Set()),undefined);
  assert.equal(stationRequest(plan,0,price),undefined);
  first.title="The Supply Keys";
  const named="Lightly test the left supply key.";
  const tap=preparedMove(plan,"inn",named,new Set())!;
  assert.equal(tap.index,1);
  assert.equal(tap.kind,"test");
  assert.equal(commitsChoice(first,tap),false);
  assert.equal(preparedMove(plan,"inn",named.replace("supply","unknown"),new Set()),undefined);
  assert.equal(preparedMove(plan,"inn",named.replace("."," if safe."),new Set()),undefined);
  plan.oneOffRoute.pop();
  assert.equal(preparedMove(plan,"inn",text,new Set()),undefined);
});

test("only the same witness group and owner can resume a deferred two-step inspection",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const memory=emptyMemory(), witnesses=["a","b"],location="Inn";
  const text="Lift the cart's loose cover and inspect the cargo.";
  const actions=[{text,playerId:"a",actionId:"old"}];
  trackActions(memory,location,{actions,results:[],party:true},[{action:0,status:"deferred",quote:"Iris pauses."}],
    undefined,false,false,witnesses);
  const retry=(playerId="a",audience=witnesses)=>{
    const action={text,playerId,actionId:"new"};
    resumeOperation(plan,memory,{location,areaId:"inn",witnesses:audience},action);
    return action.actionId;
  };
  assert.equal(retry("b"),"new");
  assert.equal(retry("a",["a"]),"new");
  assert.equal(retry(),"old");
  memory.actions![0].steps![0].done=true;
  assert.equal(retry(),"new");
});

test("a witnessed bypass prompts only the owner of a uniquely identified unfinished control",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const area=plan.areas[0];
  const board=compileKeyBank({...seed,areaId:area.id,device:"sockets"});
  plan.preparation!.puzzles=[board];
  const memory=emptyMemory(), witnesses=["a","b"];
  memory.actions=[{actionId:"old",playerId:"a",location:area.name,witnesses,status:"deferred",
    intent:"Place the peg in the left socket and inspect the glass-strip preview."}];
  memory.mechanisms=[{index:0,outcome:"bypassed",progress:seed.result,cost:seed.cost,witnesses:["b"]}];
  const follow=(index=0)=>recoveryDecision(memory,witnesses,witnesses,false,["new"],plan,index);
  assert.equal(follow(),undefined);
  memory.mechanisms[0].witnesses=witnesses;
  assert.equal(follow(1),undefined);
  plan.preparation!.puzzles.push(board);
  assert.equal(follow(),undefined);
  plan.preparation!.puzzles.pop();
  const decision=follow()!;
  assert.equal(decision.playerId,"a");
  assert.match(decision.question,/already bypassed/);
  assert.equal(withdrawIntent(memory,"b",decision.suggestions[0]),undefined);
  assert.equal(memory.actions[0].status,"deferred");
  assert.equal(withdrawIntent(memory,"a",decision.suggestions[0]),"old");
  assert.equal(memory.mechanisms[0].cost,seed.cost);
});

test("explicit puzzle dependencies close just that exit in both directions",()=>{
  const brief={length:"one-off",oneOffHours:4,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const path=plan.routes[0];
  const {from,to}=path;
  const puzzle=plan.preparation!.puzzles[2]=compileKeyBank({...seed,areaId:from});
  path.description="The iron door connects both ways once puzzle 2 is solved or bypassed.";
  for (const [a,b] of [[from,to],[to,from]]) {
    assert.equal(passageGate(plan,a,b,new Set([0,1])),puzzle);
    assert.equal(passageGate(plan,a,b,new Set([0,1,2])),undefined);
  }
  const other=plan.routes[1];
  assert.equal(passageGate(plan,other.from,other.to,new Set([0,1])),undefined);
  path.description="The iron door might open after puzzle 2 is resolved.";
  assert.equal(passageGate(plan,from,to,new Set([0,1])),undefined);
});

test("a partial tune cannot open a passage; a recorded battle exposes only the next station",()=>{
  const brief={length:"one-off",oneOffHours:4,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const [from,to]=[plan.routes[0].from,plan.routes[0].to];
  const destination=plan.areas.find(a=>a.id===to)!.name;
  const route=plan.oneOffRoute!;
  const battle=route.find(b=>b.kind==="combat")!.index;
  const [first,second,third,fourth]=route.filter(b=>b.kind==="puzzle").map(b=>b.index);
  const puzzles=plan.preparation!.puzzles;
  puzzles[second]=compileKeyBank({...seed,areaId:from,result:`The door opens into ${destination}.`});
  puzzles[third]=compileKeyBank({...seed,areaId:to,result:"The screen rises, revealing the final station."});
  puzzles[fourth]=compileKeyBank({...seed,areaId:to});
  const fight=plan.encounters[battle];
  fight.areaId=to;
  fight.prep!.aftermath="The guards fall, exposing the concealed mechanism.";
  const memory=emptyMemory();
  memory.mechanisms=[{index:first,outcome:"solved",progress:"The first lock opens."},
    {index:second,completedSteps:1,progress:"The first note sounds."}];
  const play:CampaignPlay={plan,narrative:memory,session:{status:"active",number:1,decision:null},
    progress:{currentAreaId:from,visitedAreaIds:[from],revision:0,travelledPaths:[],elapsedMinutes:0,exploration:[],quests:[]}};
  const travel=()=>applyProgressCommand(play,{kind:"travel",revision:0,areaId:to,minutes:10},[]);
  const proof=puzzles[second].mechanics!.proof!;
  for(const noun of ["track","exit","barrier","trail","doorway","route","panel","arch","shutter","crossing"]) {
    proof.result=`The ${noun} opens to ${destination}.`;
    assert.equal(travel().ok,false,noun);
  }
  for(const line of [`The screen opens a path to ${destination}.`,`The hall doors open to ${destination}.`,
    `The shutter opens the door to ${destination}.`,`The gate opens to ${destination}, and the spare cord remains intact.`]) {
    proof.result=line;
    assert.equal(travel().ok,false,line);
  }
  proof.result=`The screen might open a path to ${destination}.`;
  assert.equal(travel().ok,true);
  proof.result=`If the track opens to ${destination}.`;
  assert.equal(travel().ok,true);
  proof.result=`The track opens to another village.`;
  assert.equal(travel().ok,true);
  proof.result=`The door opens into ${destination}.`;
  assert.equal(travel().ok,false);
  assert.equal(play.progress!.elapsedMinutes,0);
  assert.equal(nextBattle(plan,memory,new Set([first])),undefined);
  assert.equal(nextBattle(plan,memory,new Set([second])),battle);
  memory.mechanisms[1].outcome="bypassed";
  assert.equal(travel().ok,true);
  const settled=new Set([first,second]);
  assert.equal(nextBattle(plan,memory,settled),battle);
  assert.deepEqual([...blockedStations(plan,memory,settled)],[third,fourth]);
  memory.defeatedEncounters=[battle];
  const restored=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
  assert.equal(nextBattle(plan,restored,settled),undefined);
  assert.deepEqual([...blockedStations(plan,restored,settled)],[fourth]);
  settled.add(third);
  assert.equal(blockedStations(plan,restored,settled).size,0);
  fight.areaId=from;
  fight.prep!.aftermath="The passage is clear.";
  assert.equal(guardedExit(plan,from,to,emptyMemory()),true);
  assert.equal(guardedExit(plan,to,from,emptyMemory()),false);
  assert.equal(guardedExit(plan,from,to,restored),false);
  const view={areaId:from,location:"Gate",witnesses:["a","b"]};
  const guide=(state:typeof memory,done:Set<number>,quote:string)=>obstacleDecision(plan,state,view,done,
    "Ask the guard for passage.",{action:0,status:"denied",quote});
  const refusal='The guard answers, "I cannot let you through."';
  assert.match(guide(emptyMemory(),settled,refusal)!.question,/confront.*prepare.*step back/);
  assert.equal(guide(restored,settled,refusal),undefined);
  assert.equal(guide(emptyMemory(),new Set([first]),refusal),undefined);
  assert.equal(guide(emptyMemory(),settled,"The guard declines a drink."),undefined);
  {
    const local=structuredClone(plan);
    const sentries=local.encounters[battle];
    sentries.setup="Armed sentries watch the bridge.";
    sentries.prep!.trigger="The heroes attempt to cross the bridge.";
    const location=local.areas.find(a=>a.id===from)!.name;
    const state=emptyMemory();
    const ask=(quote:string)=>obstacleDecision(local,state,{...view,location},settled,
      "Ask the sentries for access.",{action:0,status:"resolved",quote});
    const warning="The sentries say, “Stay clear of the bridge.”";
    state.actions=[{actionId:"prior",playerId:"a",location,status:"resolved",intent:"Ask for permission.",
      witnesses:["a"],evidence:warning}];
    assert.equal(ask(warning),undefined);
    state.actions[0].witnesses=view.witnesses;
    assert.match(ask(warning)!.question,/bridge.*confront.*prepare.*step back/);
    assert.equal(ask("The sentries step aside. You may pass the guarded bridge."),undefined);
    assert.equal(ask("Stay clear of the gate."),undefined);
    sentries.prep!.aftermath="The stations are accessible.";
    state.actions[0].evidence="The sentries say, “We won't give up the controls.”";
    const boundary="You can talk from the bridge, but you don’t come up to the controls.";
    assert.match(ask(boundary)!.question,/controls.*confront/);
    assert.equal(ask("You can inspect the controls. We won't give up the controls."),undefined);
    state.actions[0].witnesses=["a"];
    assert.equal(ask(boundary),undefined);
    state.actions[0].witnesses=view.witnesses;
    state.actions[0].evidence=warning;
    state.defeatedEncounters=[battle];
    assert.equal(ask(warning),undefined);
  }
  fight.prep!.aftermath=`The gate opens into ${destination}.`;
  assert.equal(guardedExit(plan,from,to,emptyMemory()),true);
  for (const text of ["The passage opens if the guard agrees.","The gate opens to a side courtyard."]) {
    fight.prep!.aftermath=text;
    assert.equal(guardedExit(plan,from,to,emptyMemory()),false);
  }
  fight.areaId=to;
  for (const text of ["The guard reveals the reason for the attack.","If spared, the guard reveals the station."]) {
    fight.prep!.aftermath=text;
    assert.equal(blockedStations(plan,emptyMemory(),new Set([first,second])).has(third),false);
  }
  fight.prep!.trigger="The party approaches the guards.";
  puzzles[second].mechanics!.proof!.result="A bell sounds in the distance.";
  assert.equal(nextBattle(plan,emptyMemory(),new Set()),battle);
  fight.prep!.trigger=`After puzzle ${first} is solved or bypassed, the party approaches the guards.`;
  assert.equal(nextBattle(plan,emptyMemory(),new Set([second])),undefined);
  assert.equal(nextBattle(plan,emptyMemory(),new Set([first])),battle);
  fight.areaId=from;
  fight.prep!.trigger="Solving or bypassing the second station draws the patrol; it attacks when the party leaves.";
  plan.encounters[plan.mainStory.climax!.encounterIndex].areaId=to;
  const dormant=emptyMemory();
  assert.equal(battleHandoff(plan,dormant,new Set([first]),from)?.waiting,puzzles[second]);
  assert.equal(nextBattle(plan,dormant,new Set([first])),undefined);
  assert.equal(battleHandoff(plan,dormant,new Set([first]),to),undefined);
  assert.equal(battleHandoff(plan,dormant,new Set([second]),to)?.index,battle);
  assert.equal(nextBattle(plan,dormant,new Set([second])),battle);
  assert.equal(travelObstacle(plan,from,to,dormant,new Set([first,second]))?.encounter,battle);
  assert.notEqual(travelObstacle(plan,from,to,dormant,new Set([first]))?.kind,"guard");
  const place=plan.areas.find(a=>a.id===from)!.name;
  fight.prep!.trigger=`Solving or bypassing the second station draws the patrol; it attacks when the heroes leave ${place} or threaten its position.`;
  assert.equal(travelObstacle(plan,from,to,dormant,new Set([first,second]))?.encounter,battle);
  assert.notEqual(travelObstacle(plan,to,from,dormant,new Set([first,second]))?.kind,"guard");
  assert.notEqual(travelObstacle(plan,from,to,{...dormant,defeatedEncounters:[battle]},new Set([first,second]))?.kind,"guard");
  assert.deepEqual(dormant,emptyMemory());
  fight.areaId=to;
  puzzles[third].mechanics!.proof!.result="The feed runs and the final station can operate.";
  assert.ok(blockedStations(plan,emptyMemory(),new Set([first,second])).has(fourth));
  assert.ok(!blockedStations(plan,emptyMemory(),new Set([first,second,third])).has(fourth));
  const source=puzzles[third].mechanics!,target=puzzles[fourth].mechanics!;
  source.proof!.result="A fresh casting forms on the table.";
  for (const move of source.moves ?? []) if (move.effect==="bypass") move.response="The casting forms, but the mold breaks.";
  target.orientation="To finish the casting, choose a socket.";
  target.proof!.result="The casting becomes a polished seal.";
  assert.ok(!blockedStations(plan,emptyMemory(),new Set([first,second])).has(fourth));
  assert.equal(missingStationInput(plan,fourth,new Set([first,second])),"casting");
  assert.equal(missingStationInput(plan,fourth,new Set([first,second,third])),undefined);
  target.orientation="To finish the carving, choose a socket.";
  assert.equal(missingStationInput(plan,fourth,new Set([first,second])),undefined);
  target.inputFrom={puzzle:third,item:"ceramic blank"};
  source.accessibleAfter={kind:"combat",index:battle};
  fight.prep!.aftermath="The courtyard falls quiet.";
  const pending=new Set([first,second]);
  const hidden=blockedStations(plan,emptyMemory(),pending);
  assert.ok(hidden.has(third));
  assert.ok(!hidden.has(fourth));
  assert.equal(missingStationInput(plan,fourth,pending),"ceramic blank");
  const bypass=`${target.moves!.find(m=>m.at===0 && m.effect==="bypass")!.action} and accept ${target.bypassCost}`;
  const unavailable=new Set([...pending,...hidden]);
  assert.equal(preparedMove(plan,to,bypass,unavailable,[],fourth,pending),undefined);
  assert.ok(preparedMove(plan,to,bypass,unavailable,[],fourth,new Set([...pending,third])));
  assert.ok(!blockedStations(plan,{...emptyMemory(),defeatedEncounters:[battle]},pending).has(third));
});

function guardedRoute() {
  const brief={length:"one-off",oneOffHours:4,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const [index,final]=plan.oneOffRoute!.filter(b=>b.kind==="combat").map(b=>b.index);
  const [origin,from,to]=["square","towpath","lock"];
  plan.areas=[{...plan.areas[0],id:from,name:"Warehouse Towpath"},{...plan.areas[1],id:to,name:"High Lock Chamber"}];
  plan.routes=[{from,to,description:"A narrow track."},{from:origin,to,description:"A direct path."}];
  plan.encounters[index].areaId=from;
  plan.encounters[final].areaId=to;
  plan.encounters[index].alternatives="Persuade the workers to open the barricade, or force a passage. The workers are guarding access.";
  plan.encounters[index].prep!.trigger="Combat begins if the heroes force the barricade after the workers refuse passage.";
  plan.encounters[index].prep!.aftermath="The path to the lock remains reachable.";
  for (const p of plan.preparation!.puzzles) p.areaId=to;
  const witnesses=["a","b"];
  const settled=new Set([0,1,2,3]);
  return {plan,index,final,origin,from,to,witnesses,settled};
}

test("repeated public questions offer a separate prepared appeal while the exit is guarded",()=>{
  const {plan,index,from,to,settled,witnesses}=guardedRoute();
  plan.encounters[index].prep!.trigger="After puzzle 1 is solved, the workers guard the barricade.";
  plan.encounters[index].prep!.passage={to,defenders:"workers",motive:"Keep the canal safe.",boundary:"They stay here.",dc:15};
  const location=plan.areas[0].name;
  const memory=emptyMemory();
  const scene={plan,here:from,memory,settled};
  assert.equal(guardedMenu({...scene,settled:new Set()}),undefined);
  assert.equal(guardedMenu({...scene,here:to}),undefined);
  const first=guardedMenu(scene)!;
  assert.equal(prepareMenu({...scene,party:[]},first).operations?.[0]?.kind,"passage");
  const ask=()=>obstacleDecision(plan,memory,{areaId:from,location,witnesses},settled,
    "Ask the workers about the canal.",{action:0,status:"resolved",quote:"Ada asks the workers about the canal. They describe the current."});
  assert.equal(ask(),undefined);
  memory.actions=[{actionId:"prior",playerId:"a",location,status:"resolved",intent:"Ask the workers about the boats.",
    witnesses:["a"],evidence:"Ada asks the workers about the boats. They point upstream."}];
  assert.equal(ask(),undefined);
  memory.actions[0].witnesses=witnesses;
  const offer=ask()!;
  assert.deepEqual(offer,first);
  assert.equal(offer.suggestions[0],"Ask the workers for passage");
  assert.equal(offer.suggestionChecks[0]?.dc,15);
  assert.equal(nextBattle(plan,memory,settled),index);
  memory.defeatedEncounters=[index];
  assert.equal(ask(),undefined);
  assert.equal(guardedMenu(scene),undefined);
});

test("a future inspection in a passage request earns access without performing the inspection",()=>{
  const {plan,index,from,to,settled,witnesses}=guardedRoute();
  const prep=plan.encounters[index].prep!;
  prep.passage={to,defenders:"workers",motive:"Keep the canal safe.",boundary:"They stay here.",dc:15};
  const check={skill:"persuasion" as const,dc:15,reason:"Convince the workers to allow passage."};
  const actions=[
    {playerId:"a",actionId:"one",text:"Tell the workers we will check the sluice and read the gauge before opening it; ask them to let us through."},
    {playerId:"b",actionId:"two",text:"Tell the workers we will inspect the pump and its instructions before turning any dial; ask for passage."},
  ];
  const results=actions.map((a,i)=>({playerId:a.playerId,skill:check.skill,success:i===1,summary:`Check ${i}`,
    challengeId:actionCheckId(plan,from,a,check)}));
  assert.deepEqual(results.map(r=>r.challengeId),[`passage:${index}:one`,`passage:${index}:two`]);
  const [first]=actions;
  assert.equal(actionCheckId(plan,from,first,{...check,dc:10}),null);
  for(const text of [first.text.replace("workers","pilots"),first.text.replace("read the gauge","pay the toll"),
      first.text.replace("opening it","attacking them"),
      first.text.replace("us through","us through if we pay"),first.text+" Open the sluice."])
    assert.equal(actionCheckId(plan,from,{...first,text},check),null);
  for(const a of actions) assert.deepEqual(clauses(a.text),[a.text]);
  const names=["Ada","Ben"],round={actions,results,party:true};
  const memory=emptyMemory();
  const batch=preparedPassageGrant(plan,from,memory,settled,round,names,witnesses)!;
  assert.doesNotMatch(batch.text,/opens|inspects|turns/);
  assert.equal(checkDisposition(round,batch.outcomes,names),null);
  trackActions(memory,plan.areas[0].name,round,batch.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,memory,from,{...round,results:results.map(r=>({...r,challengeId:null}))},witnesses,settled,names);
  assert.equal(travelObstacle(plan,from,to,memory,settled)?.kind,"guard");
  recordPassage(plan,memory,from,round,witnesses,settled,names);
  assert.equal(travelObstacle(plan,from,to,memory,settled),undefined);
  assert.equal(memory.passages?.[0].grant?.actionId,"two");
  assert.equal(memory.defeatedEncounters,undefined);
});

test("joint greetings use only the unique visible speaker's unconditional introduction",()=>{
  const {plan,witnesses,settled}=guardedRoute();
  const area=plan.areas[0];
  plan.openingAreaId=area.id;
  plan.npcs=[{...plan.npcs[0],areaId:area.id,name:"Rae",role:"River pilot"}];
  const finding='Rae adjusts a green cap. "The ferry needs a new rope."';
  area.observations=[{kind:"ask",publicIntroduction:true,subjects:["Rae"],finding,
    question:"What do you ask the pilot?",suggestions:["Ask Rae about the rope","Inspect the ferry"]}];
  const party=witnesses.map(playerId=>({playerId,id:playerId,name:playerId==="a"?"Ada":"Ben",hp:10})) as Character[];
  const memory=emptyMemory();
  memory.openingAccount={text:"The pilot waves. The person in the green cap smiles. The woman with a green cap nods.",witnesses};
  const greet=(text:string)=>{
    const actions=witnesses.map(playerId=>({playerId,characterId:playerId,actionId:playerId,text}));
    memory.actions=actions.map(({playerId,actionId})=>({playerId,actionId,intent:text,location:area.name,
      status:"pending",witnesses,controlSnapshot:controlSnapshot(memory)}));
    return localProposal({plan,area,party,settled,memory,actions,results:[],puzzleScene:false,battleWon:false});
  };
  const request="Talk to the pilot.";
  for(const text of [request,"Talk to the person in the green cap.","Speak to the woman with the green cap."]) {
    const answer=greet(text);
    assert.equal(answer?.kind,"decision");
    if(answer?.kind==="decision") {
      assert.ok(answer.text.endsWith(finding));
      assert.deepEqual(answer.prompt.story.outcomes?.map(o=>o.together),[[0,1],[0,1]]);
    }
  }
  assert.equal(greet("Talk to the person in the red cap."),undefined);
  plan.npcs[0].role="Pilot and harbor keeper";
  assert.equal(greet(request),undefined);
  area.observations[0].subjects.push("pilot");
  assert.equal(greet(request)?.kind,"decision");
  area.observations[0].subjects.pop();
  plan.npcs[0].role="River pilot";
  const visible="Talk to the person in the green cap.";
  memory.openingAccount.text+=" The green-capped figure waves. The blue-coated figure waits.";
  assert.equal(greet("Talk to the green-capped figure.")?.kind,"decision");
  assert.equal(greet("Talk to the blue-coated figure."),undefined);
  assert.equal(greet("Talk to the green-capped man."),undefined);
  area.observations[0].finding=finding.replace("green cap","blue coat");
  assert.equal(greet("Talk to the blue-coated figure.")?.kind,"decision");
  area.observations[0].finding=finding.replace("a green cap","her cap");
  assert.equal(greet(visible),undefined);
  area.observations[0].subjects.push("green cap");
  const named=greet(visible);
  assert.ok(named?.kind==="decision" && named.text.endsWith(area.observations[0].finding));
  area.observations[0].subjects.push("red cap");
  assert.equal(greet("Talk to the person in the red cap."),undefined);
  area.observations[0].subjects=["Rae"];
  area.observations[0].finding=finding;
  area.observations[0].question="What would you like to do?";
  const generic=greet(request);
  assert.ok(generic?.kind==="decision");
  assert.equal(generic.prompt.question,"What do you do after talking to the pilot?");
  assert.deepEqual(generic.prompt.suggestions,area.observations[0].suggestions);
  assert.equal(greet("Talk to the pilot and take the rope."),undefined);
  memory.openingAccount.witnesses=["a"];
  assert.equal(greet(request),undefined);
  memory.openingAccount.witnesses=witnesses;
  area.observations[0].requires="The pilot has been rescued.";
  assert.equal(greet(request),undefined);
  delete area.observations[0].requires;
  plan.npcs.push({...plan.npcs[0],name:"Tess"});
  assert.equal(greet(request),undefined);
});

test("giving two nearby people room to talk completes only the heroes' own actions",()=>{
  const {plan,witnesses,settled}=guardedRoute();
  const area=plan.areas[0];
  plan.npcs=["Lea","Milo"].map(name=>({...plan.npcs[0],name,areaId:area.id,role:"Miner"}));
  plan.preparation!.developments=[];
  const party=witnesses.map(playerId=>({playerId,id:playerId,name:playerId==="a"?"Ada":"Ben",hp:10})) as Character[];
  const attempt=(text:string)=>localProposal({plan,area,party,settled,memory:emptyMemory(),
    actions:witnesses.map(playerId=>({playerId,characterId:playerId,actionId:playerId,text})),
    results:[],puzzleScene:false,battleWon:false});
  const request="Give Lea and Milo a quiet moment to talk.";
  const result=attempt(request);
  assert.equal(result?.kind,"decision");
  if(result?.kind==="decision") {
    assert.deepEqual(result.prompt.story.outcomes?.map(o=>o.status),["resolved","resolved"]);
    assert.doesNotMatch(result.text,/says|agree|promise/);
  }
  assert.equal(attempt("Give Lea and Milo a quiet moment to talk and take the lamp."),undefined);
  plan.npcs[1].areaId=plan.areas[1].id;
  assert.equal(attempt(request),undefined);
});

test("two appeals acknowledging a risk bind to the named defenders and exit",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  plan.encounters[index].setup="Canal workers guard the gate.";
  plan.encounters[index].prep!.passage={to,defenders:"workers",motive:"Protect the boats.",boundary:"They stay here.",dc:14};
  const actions=witnesses.map((playerId,i)=>({playerId,characterId:playerId,actionId:`ask${i}`,
    text:`Ask the canal workers for passage${i?" to High Lock Chamber":""}, acknowledging their concern about flooding the docks.`}));
  const party=witnesses.map(playerId=>({playerId,id:playerId,name:playerId==="a"?"Ada":"Ben",hp:10})) as Character[];
  const turn={plan,area:plan.areas[0],party,actions,memory:emptyMemory(),settled,puzzleScene:false,battleWon:false};
  const check={skill:"persuasion" as const,dc:14,reason:"Convince the workers to allow passage."};
  const results=actions.map(a=>({playerId:a.playerId,skill:check.skill,success:true,summary:"Passed",
    challengeId:actionCheckId(plan,from,a,check)}));
  for(const [i,a] of actions.entries()) assert.deepEqual(localProposal({...turn,results:results.slice(0,i)}),
    {kind:"check",check:{...check,characterId:a.characterId}});
  const paired=localProposal({...turn,results});
  assert.ok(paired?.kind==="decision");
  assert.equal(paired.text.match(/agree to let the party through/g)?.length,1);
  assert.match(paired.text,/Ben asks the workers for passage. The workers nod in agreement./);
  assert.deepEqual(paired.prompt.story.outcomes?.map(o=>o.status),["success","success"]);
  const directed=actions[1];
  const through="Ask the workers to let the party pass through the gate.";
  const opened={...directed,text:through.replace("gate","opened gate")};
  const denied=localProposal({...turn,actions:[opened],results:[{...results[1],success:false,
    challengeId:actionCheckId(plan,from,opened,check)}]});
  assert.equal(denied?.kind,"decision");
  if(denied?.kind==="decision") {
    assert.match(denied.text,/refuse passage/);
    assert.equal(denied.prompt.story.puzzle,undefined);
    assert.equal(denied.prompt.story.outcomes?.[0].status,"failure");
  }
  assert.equal(actionCheckId(plan,from,{...opened,text:opened.text.replace("opened gate","opened door")},check),null);
  assert.equal(actionCheckId(plan,from,{...directed,text:through},check),`passage:${index}:ask1`);
  const purpose=through.replace("gate.","gate to find the missing valve for the pump.");
  assert.equal(actionCheckId(plan,from,{...directed,text:purpose},check),`passage:${index}:ask1`);
  const aid={...directed,text:"Ask the workers to let the party pass and help repair the canal lock."};
  const binding=actionCheckId(plan,from,aid,check);
  assert.equal(binding,`passage:${index}:ask1`);
  const allowed=localProposal({...turn,actions:[aid],results:[{...results[1],challengeId:binding}]});
  assert.equal(allowed?.kind,"decision");
  if(allowed?.kind==="decision")
    assert.equal(allowed.text,"Ben asks the workers for passage. The workers agree to let the party through.");
  const memory=emptyMemory();
  memory.mechanisms=[...settled].map(index=>({index,outcome:"solved",progress:"Open.",witnesses}));
  const pairReview=storyAdjudication({plan,memory,party,view:{areaId:from,location:turn.area.name,witnesses},
    progress:{currentAreaId:from,visitedAreaIds:[from],revision:0,travelledPaths:[],elapsedMinutes:0,exploration:[],quests:[]},
    stages:[],victory:false,allowInspection:false,round:{party:true,actions,results}});
  assert.ok(!pairReview.assess(paired.text,paired.prompt.story).error);
  const nod=paired.prompt.story.outcomes![1];
  assert.ok(pairReview.assess(nod.quote,{outcomes:[nod]}).error);
  const unbound=storyAdjudication({plan,memory,party,view:{areaId:from,location:turn.area.name,witnesses},
    progress:{currentAreaId:from,visitedAreaIds:[from],revision:0,travelledPaths:[],elapsedMinutes:0,exploration:[],quests:[]},
    stages:[],victory:false,allowInspection:false,
    round:{party:true,actions:[aid],results:[{...results[1],challengeId:null}]}});
  const quote='Ben asks the workers for passage. A worker says, “You may go into High Lock Chamber.”';
  assert.match(unbound.assess(quote,{outcomes:[{action:0,status:"success",quote}]}).error ?? "",/did not grant passage/);
  for(const permission of ["You may all pass.","You may all go through once.","You may take the path to the lock."]) {
    const line=quote.replace("You may go into High Lock Chamber.",permission);
    assert.match(unbound.assess(line,{outcomes:[{action:0,status:"success",quote:line}]}).error ?? "",/did not grant passage/);
  }
  const investigate="Ask the canal workers to let the party pass into the High Lock Chamber to investigate the damage beneath the pier.";
  const bind=(text:string)=>actionCheckId(plan,from,{...directed,text},check);
  for(const text of [investigate,investigate.replace(" into the High Lock Chamber",""),
      investigate.replace("pass into","pass quietly into"),
      "Ask the workers to let us pass carefully.",
      "Ask the workers to let the party pass safely.",
      "Ask the workers to let us pass to High Lock Chamber so we can help repair the sluice.",
      "Ask the workers to let the party pass calmly to the High Lock Chamber.",
      "Ask the workers to let the party pass to High Lock Chamber for free."])
    assert.equal(bind(text),`passage:${index}:ask1`);
  for(const text of [investigate.replace("pier","pier and pay"),investigate.replace("High Lock Chamber","South Dock"),
      "Ask the workers to let the party pass calmly to the South Dock.",
      "Ask the workers to let us pass safely if they promise protection.",
      "Ask the workers to let us pass to South Dock so we can help repair the sluice.",
      "Ask the workers to let us pass so we can help repair the sluice and pay.",
      "Ask the workers to let the party pass quietly to High Lock Chamber and take their tools.",
      investigate.replace("canal","dock"),"Ask the workers to let the party pass to High Lock Chamber for gold.",
      "Tell the workers about the boat and ask permission to pass to the river."])
    assert.equal(bind(text),null);
  const clear="Ask the workers to clear the roped-off exit for the party.";
  assert.equal(bind(clear),null);
  plan.encounters[index].setup+=" They block the exit.";
  assert.equal(bind(clear),null);
  turn.area.description="A roped-off exit leads to the lock.";
  assert.equal(bind(clear),`passage:${index}:ask1`);
  assert.equal(bind(clear.replace("for the party","so the party can pass safely before the tide")),`passage:${index}:ask1`);
  for(const extra of ["lock and pay","lock then attack","lock if allowed","lock at sea"])
    assert.equal(actionCheckId(plan,from,{...aid,text:aid.text.replace("canal lock",extra)},check),null);
  const peaceful=actions.map((a,i)=>({...a,text:`Ask the workers to let the party pass calmly ${i ?
    "without disturbing the nesting birds" : "to prepare for the boat race"}.`}));
  const rolls=peaceful.map((a,i)=>({...results[i],challengeId:actionCheckId(plan,from,a,check)}));
  const response=localProposal({...turn,actions:peaceful,results:rolls});
  assert.equal(response?.kind,"decision");
  if(response?.kind==="decision") {
    assert.deepEqual(response.prompt.story.outcomes?.map(o=>o.status),["success","success"]);
    assert.doesNotMatch(response.text,/birds|race/);
  }
  for(const extra of ["birds and pay","birds if allowed","birds then attack","birds at sea"])
    assert.equal(actionCheckId(plan,from,{...aid,text:peaceful[1].text.replace("nesting birds",extra)},check),null);
  const grant=(challengeId:string,success=true)=>JSON.parse(roundBrief([directed],
    [{...results[1],challengeId,success}],party)).actions[0].passageCheck;
  assert.equal(grant(`passage:${index}:ask1`),true);
  assert.equal(grant(`passage:${index}:ask1`,false),undefined);
  assert.equal(grant(`passage:${index}:prior:ask1`),undefined);
  assert.equal(grant("check:0:1"),undefined);
  for(const end of ["valve and pay gold","valve in South Dock","valve if allowed","valve then attack"])
    assert.equal(actionCheckId(plan,from,{...directed,text:through.replace("gate.",`gate to find the ${end}.`)},check),null);
  assert.equal(actionCheckId(plan,from,{...directed,text:through.replace("gate","barricade")},check),null);
  assert.equal(actionCheckId(plan,from,{...directed,text:through.replace("gate.","gate if we pay.")},check),null);
  const requests=["Ask the workers to let the party pass carefully through the gate.",
    "Ask the workers to let the party pass safely toward the High Lock Chamber."];
  const careful=actions.map((a,i)=>({...a,text:requests[i]}));
  const permission="Ask the canal workers for permission to pass to the High Lock Chamber";
  for(const text of [permission,permission+", explaining that we are investigating the broken valve."])
    assert.equal(actionCheckId(plan,from,{...directed,text},check),`passage:${index}:ask1`);
  for(const text of [permission.replace("canal","dock"),permission+", explaining that we are investigating and pay gold."])
    assert.equal(actionCheckId(plan,from,{...directed,text},check),null);
  const mixed=careful.map((a,i)=>({...results[i],success:i===1,challengeId:actionCheckId(plan,from,a,check)}));
  assert.deepEqual(localProposal({...turn,actions:careful,results:mixed.slice(0,1)}),
    {kind:"check",check:{...check,characterId:careful[1].characterId}});
  const result=localProposal({...turn,actions:careful,results:mixed});
  assert.equal(result?.kind,"decision");
  if(result?.kind==="decision") assert.match(result.text,/agree to let the party through/);
  for(const text of [requests[1].replace("High Lock Chamber","Warehouse Towpath"),
      requests[0].replace("gate.","gate toward the dock."),requests[1].replace("pass safely","pass if we pay")])
    assert.equal(actionCheckId(plan,from,{...directed,text},check),null);
  for(const text of [directed.text.replace("High Lock Chamber","Warehouse"),directed.text.replace("canal","dock"),
      directed.text.replace("flooding the docks","flooding and promise payment")])
    assert.equal(actionCheckId(plan,from,{...directed,text},check),null);
});

test("a solved device does not imply a separate sheltered approach was earned",()=>{
  const {plan,final,from,to,witnesses}=guardedRoute();
  const battle=plan.mainStory.climax!.requiredBattle!;
  battle.afterPuzzle=3;
  battle.leverage="A raised shutter gives a sheltered approach. The walkway is narrow.";
  const consequence="The shutter stays raised.";
  plan.mainStory.milestones[0].skillChallenges=[{areaId:from,trigger:"Lift the shutter",coverAt:to,
    check:{skill:"athletics",dc:15,reason:"Lift the shutter."},success:consequence,setback:"The shutter falls."}];
  const memory=emptyMemory();
  memory.mechanisms=[{index:3,outcome:"solved",progress:"The door opens.",witnesses}];
  const approach=()=>battleApproach(plan,final,memory,witnesses)!.leverage;
  const protection=()=>battleApproach(plan,final,memory,witnesses)!.startingCover;
  assert.deepEqual(protection(),{party:false});
  assert.equal(approach(),"The walkway is narrow.");
  memory.benefits=[{id:"check:0:0",areaId:to,cover:true,spent:false,consequence,witnesses:["a"]}];
  assert.deepEqual(protection(),{party:false});
  assert.equal(approach(),"The walkway is narrow.");
  memory.benefits[0].witnesses=witnesses;
  assert.deepEqual(protection(),{party:true,evidence:consequence});
  assert.ok(approach().includes(consequence));
  memory.benefits[0].spent=true;
  assert.deepEqual(protection(),{party:false});
  assert.equal(approach(),"The walkway is narrow.");
});

test("prepared negotiations bind the same route and DC without interpreting encounter prose",()=>{
  const {plan,index,final,from,to,settled,witnesses}=guardedRoute();
  const guard=plan.encounters[index];
  guard.alternatives="The archivists value the preservation of lost knowledge.";
  guard.prep!.trigger="The archivists fight to protect the collection.";
  guard.prep!.aftermath="The silent stacks stretch into the dark.";
  const passage={to,defenders:"archivists",dc:14,motive:"They want the records saved.",boundary:"The seals remain in their custody."};
  guard.prep!.passage=passage;
  const party=witnesses.map((playerId,i)=>({playerId,id:playerId,name:i?"Ben":"Ada",hp:10})) as Character[];
  const memory=emptyMemory(),scene={plan,here:from,party,memory,settled};
  const text="Ask the archivists for passage";
  const menu={suggestions:[text],suggestionChecks:[{skill:"persuasion" as const,dc:7,reason:"Make a case."}]};
  const compiled=prepareMenu(scene,menu);
  assert.deepEqual(prepareMenu(scene,{...menu,suggestionChecks:[null]}).suggestionChecks,[null]);
  assert.equal(prepareMenu(scene,{suggestions:[text]}).suggestionChecks,undefined);
  const action={text,actionId:"ask",playerId:"a",characterId:"a"};
  const choice={...action,...selectedTerms({...menu,...compiled},"a",text,0)};
  assert.equal(choice.operation?.kind,"passage");
  assert.equal(choice.plannedCheck?.dc,14);
  const turn={...scene,area:plan.areas[0],results:[],puzzleScene:false,battleWon:false};
  const proposal=localProposal({...turn,actions:[action]});
  assert.equal(proposal?.kind,"check");
  assert.deepEqual(localProposal({...turn,actions:[choice]}),proposal);
  assert.equal(travelObstacle(plan,from,to,memory,settled)?.kind,"guard");
  assert.equal(travelObstacle(plan,to,from,memory,settled),undefined);
  guard.prep!.passage={...passage,dc:19};
  assert.equal(currentOption(scene,choice),false);
  guard.prep!.passage={...passage,to:from};
  assert.equal(prepareMenu(scene,menu).operations,undefined);
  guard.prep!.passage=passage;
  plan.mainStory.climax!.encounterIndex=index;
  assert.notEqual(index,final);
  assert.equal(prepareMenu(scene,menu).operations,undefined);
});

test("an impossible demand can become a separate guarded passage offer without granting anything",()=>{
  const {plan,index,from,to,settled,witnesses}=guardedRoute();
  const party=witnesses.map((playerId,i)=>({playerId,id:playerId,hp:10,name:i?"Ben":"Ada"})) as Character[];
  const memory=emptyMemory();
  const scene={plan,here:from,memory,party,settled};
  const demand={playerId:"a",actionId:"demand",text:"Command the workers to surrender the whole fort."};
  const input={obstacle:"The workers have no authority over the fort.",passageDC:15};
  const answer=boundedAttempt(scene,party[0],party,demand,input)!;
  assert.equal(answer.prompt.story.outcomes?.[0].status,"blocked");
  assert.equal(answer.prompt.playerId,"a");
  assert.equal(boundedAttempt(scene,party[1],party,demand,input),undefined);
  assert.equal(boundedAttempt(scene,party[0],party,{...demand,suggestionIndex:0},input),undefined);
  assert.equal(boundedAttempt({...scene,here:to},party[0],party,demand,input),undefined);
  assert.equal(travelObstacle(plan,from,to,memory,settled)?.kind,"guard");
  const menu={...answer.prompt,operations:compileOptions(scene,answer.prompt)};
  assert.equal(menu.operations?.[0]?.kind,"passage");
  const text=menu.suggestions[0];
  const action={...selectedTerms(menu,"a",text,0)!,text,actionId:"appeal",characterId:"a",playerId:"a"};
  const turn={...scene,area:plan.areas[0],actions:[action],results:[],battleWon:false,puzzleScene:false};
  assert.equal(localProposal(turn)?.kind,"check");
  const check=action.plannedCheck!;
  const id=actionCheckId(plan,from,action,check);
  assert.equal(id,`passage:${index}:appeal`);
  assert.equal(actionCheckId(plan,from,action,{...check,dc:10}),null);
  for (const success of [false,true]) {
    const round={party:false,actions:[action],results:[{playerId:"a",skill:check.skill,success,challengeId:id,summary:"Recorded"}]};
    const proposal=localProposal({...turn,results:round.results});
    assert.ok(proposal?.kind==="decision");
    const saved=emptyMemory();
    trackActions(saved,turn.area.name,round,proposal.prompt.story.outcomes,undefined,false,false,witnesses,["Ada"]);
    recordPassage(plan,saved,from,round,witnesses,settled,["Ada"]);
    assert.equal(saved.passages?.[0].grant?.actionId,success ? "appeal" : undefined);
    assert.equal(currentOption({...scene,memory:saved},action),!success);
    assert.equal(saved.defeatedEncounters,undefined);
  }
});

test("an inspection can name the unique owner of an authored part",()=>{
  const {plan,from}=guardedRoute();
  const site=plan.areas.find(a=>a.id===from)!;
  const check={skill:"investigation" as const,dc:10,reason:"Make out the faded entry."};
  const task={check,areaId:from,commands:["Examine the torn page","Study the torn page"],
    trigger:"A torn page remains.",success:"A date survives.",setback:"The ink runs."};
  plan.mainStory.milestones[0].skillChallenges=[task];
  site.discovery="Inspect the ledger: a torn page bears a date.";
  const bind=(text:string)=>actionCheckId(plan,from,{playerId:"a",text},check);
  const request="Examine the torn page in the ledger.";
  assert.equal(bind(request),"check:0:0");
  for(const text of ["Examine the torn page in the diary.","Examine the last page in the ledger.",
    "Examine the torn page in the ledger and take it.","Examine the torn page in the ledger if allowed."])
    assert.ok(!bind(text));
  site.discovery+=" Inspect the diary: a torn page bears a name.";
  assert.ok(!bind(request));
  task.trigger="A hero studies the faint marks on the torn ledger page.";
  const complete="Study the faint marks on the torn ledger page.";
  assert.equal(bind(complete),"check:0:0");
  assert.ok(!bind(complete.replace("ledger","diary")));
  assert.ok(!bind(complete.replace("page.","page and tear it out.")));
  plan.mainStory.milestones[0].skillChallenges.push(structuredClone(task));
  assert.ok(!bind(complete));
});

test("following tracks by inspection requires the authored material and surface",()=>{
  const {plan,from}=guardedRoute();
  const check={skill:"investigation" as const,dc:10,reason:"Separate the prints on the deck."};
  const task={check,areaId:from,commands:["Follow the clay prints","Trace the clay marks"],
    trigger:"Overlapping clay prints and a dragging rope cross the deck.",
    success:"You find a sheltered route by the mast.",setback:"The wind scatters the dust."};
  plan.mainStory.milestones[0].skillChallenges=[task];
  const bind=(text:string)=>actionCheckId(plan,from,{playerId:"a",text},check);
  const request="Examine the clay prints on the deck.";
  assert.equal(bind(request),"check:0:0");
  for(const text of [request.replace("clay","salt"),request.replace("deck","pier"),
    request.replace("Examine","Clean"),request.replace("deck.","deck if safe.")]) assert.ok(!bind(text));
  task.trigger="Clay prints cross the pier.";
  assert.ok(!bind(request));
});

test("a qualified search needs both the prepared surface and the named landmark",()=>{
  const {plan,from,to}=guardedRoute();
  const check={skill:"investigation" as const,dc:10,reason:"Look carefully beneath the cargo bench"};
  const task={check,areaId:from,commands:["Search under the bench","Examine the sand under the bench"],
    trigger:"The crew searches the sand.",success:"A seal lies in the sand.",setback:"A footprint remains."};
  plan.mainStory.milestones[0].skillChallenges=[task];
  const bind=(text:string,place=from)=>actionCheckId(plan,place,{playerId:"a",text},check);
  const search="Search the sand under the cargo bench.";
  assert.equal(bind(search),"check:0:0");
  assert.equal(bind(search,to),null);
  assert.equal(bind(search.replace("cargo","other")),null);
  assert.equal(bind(search.replace("sand","box")),null);
  assert.equal(bind(search+" Take the seal."),null);
  plan.mainStory.milestones[0].skillChallenges.push({...task});
  assert.equal(bind(search),null);
});

test("an unresolved encounter survives detours and discoveries without replacing the party's options",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  const encounter=plan.encounters[index];
  encounter.objective="Get through the yard to the signal tower.";
  encounter.setup="The watch protects the signal tower. A hidden archer waits above.";
  encounter.prep!.trigger="The party tries to enter the signal tower.";
  const memory=emptyMemory();
  const view={areaId:from,location:"Warehouse Towpath",witnesses};
  memory.pace=[{witnesses,quietTurns:0,streak:1,beat:"discovery",trail:[from,to,from]}];
  memory.actions=["Rain falls on the signal tower.","A rope hangs from the signal tower.",
    "The road is clear.","The watch answers.","A bell rings.","The cart stops."].map((evidence,i)=>({
      actionId:String(i),playerId:"a",location:view.location,intent:"Look around",evidence,status:"resolved",witnesses}));
  const step=storyProgression(plan,memory,settled,from);
  const focus=()=>routeFocus(plan,memory,view,step);
  const story={outcomes:[{action:0,status:"resolved" as const,quote:"Ada reads the letter."}]};
  const prompt={question:"What do you ask?",playerId:null,suggestions:["Ask about the letter"]};
  const follow=()=>stalledDecision(plan,memory,view,settled,story,prompt);
  const before=structuredClone(memory);
  assert.deepEqual(follow()?.suggestions,["Ask about the letter","Approach the signal tower"]);
  assert.doesNotMatch(JSON.stringify(follow()),/archer|enter|hidden/);
  assert.deepEqual(memory,before);
  assert.equal(prompt.suggestions.length,1);
  const progress={currentAreaId:from,areas:plan.areas,paths:plan.routes,revision:0,travelledPaths:[],elapsedMinutes:0,
    exploration:[],quests:[]};
  const party=witnesses.map(playerId=>({playerId})) as Character[];
  const brief=()=>turnBrief(plan,progress,undefined,memory,party,false);
  assert.match(brief(),/unresolvedApproach/);
  assert.doesNotMatch(brief(),/clearedApproach/);
  assert.equal(stalledDecision(plan,memory,view,settled,{...story,fact:"A new clue."},prompt),undefined);
  assert.equal(stalledDecision(plan,memory,view,settled,story,{...prompt,suggestions:["One","Two","Three","Four"]}),undefined);
  memory.actions![0].witnesses=["a"];
  assert.equal(follow(),undefined);
  assert.doesNotMatch(brief(),/unresolvedApproach/);
  memory.actions![0].witnesses=witnesses;
  memory.actions!.push({...memory.actions![1],actionId:"retry"});
  assert.equal(focus()?.observations,6);
  memory.actions!.push({...memory.actions![1],actionId:"seven",evidence:story.outcomes[0].quote});
  assert.equal(follow(),undefined);
  plan.encounters[index].prep!.aftermath="After a concession, the workers lower a chain. After victory, the way is clear.";
  assert.equal(earlierVictoryNotice(plan,index,memory,settled),undefined);
  memory.defeatedEncounters=[index];
  assert.equal(earlierVictoryNotice(plan,index,memory,settled),"The workers have fallen. The way to High Lock Chamber is clear.");
  assert.doesNotMatch(brief(),/unresolvedApproach/);
  assert.match(brief(),/clearedApproach/);
  assert.equal(clearedGuard(plan,from,memory,settled)?.notice,"The workers have fallen. The way to High Lock Chamber is clear.");
  assert.equal(clearedGuard(plan,to,memory,settled),undefined);
  plan.routes=[];
  assert.equal(clearedGuard(plan,from,memory,settled),undefined);
  assert.equal(earlierVictoryNotice(plan,index,memory,settled),"The immediate threat is gone.");
  assert.equal(follow(),undefined);
});

test("a stalled party gets one witnessed approach without moving, exposing a guard or skipping a check",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  plan.encounters[index].setup="Armed guards watch the bridge. A concealed archer watches the gate.";
  const memory=emptyMemory();
  const view={areaId:from,location:"Warehouse Towpath",witnesses};
  const pace={witnesses,quietTurns:3,streak:3,beat:"curiosity" as const,trail:[from]};
  memory.pace=[pace];
  const prior={actionId:"one",playerId:"a",location:view.location,status:"resolved" as const,
    intent:"Look at the bridge",evidence:"The armed guards watch the bridge.",witnesses};
  memory.actions=[prior,{...prior,actionId:"two",playerId:"b",evidence:"The bridge is narrow.",witnesses:["b"]}];
  const story={outcomes:[{action:0,status:"resolved" as const,quote:"Ada reads the old letter."}]};
  const redirect=()=>stalledDecision(plan,memory,view,settled,story);
  assert.equal(redirect(),undefined);
  memory.actions[1].witnesses=witnesses;
  const original=structuredClone(memory);
  const guide=redirect()!;
  assert.match(guide.question,/bridge/);
  assert.doesNotMatch(JSON.stringify(guide),/archer|gate/);
  assert.deepEqual(memory,original);
  assert.equal(stalledDecision(plan,memory,view,settled,{...story,danger:null}),undefined);
  assert.equal(stalledDecision(plan,memory,view,settled,{...story,fact:"New evidence."}),undefined);
  assert.equal(stalledDecision(plan,memory,{...view,witnesses:["a"]},settled,story),undefined);
  for (const n of [0,2,4,20]) {
    pace.quietTurns=n;
    assert.equal(redirect(),undefined);
  }
  pace.quietTurns=3;
  memory.defeatedEncounters=[index];
  assert.equal(redirect(),undefined);
  delete memory.defeatedEncounters;
  pace.trail=[to,from];
  memory.actions[0].status="blocked";
  const away={...view,areaId:to,location:"High Lock Chamber"};
  assert.deepEqual(stalledDecision(plan,memory,away,settled,story)?.suggestions,["Travel to Warehouse Towpath"]);
  plan.routes=[];
  assert.equal(stalledDecision(plan,memory,away,settled,story),undefined);
});

test("progression distinguishes the party, prerequisite and encounter locations through victory",()=>{
  const {plan,index,final,from,to,origin}=guardedRoute();
  const memory=emptyMemory();
  plan.areas.push({...plan.areas[0],id:origin,name:"Market Square"});
  plan.preparation!.puzzles[0].areaId=origin;
  plan.encounters[index].prep!.trigger="After puzzle 0 is solved or bypassed, the workers challenge the party.";
  const climax=plan.mainStory.climax!;
  climax.requiredBattle!.afterPuzzle=1;
  const done=new Set<number>();
  const current=()=>storyProgression(plan,memory,done,to);
  const blocked=current();
  assert.deepEqual(progressionTrace(blocked,to),{here:to,phase:"route-puzzle",encounter:index,target:origin,puzzle:0});
  assert.ok(climaxBlock(blocked));
  assert.equal(finaleHere(blocked,to),false);
  assert.doesNotMatch(progressionQuestion(plan,blocked,to,[])!,/Market Square/);
  assert.match(progressionQuestion(plan,blocked,to,[origin])!,/Market Square/);
  done.add(0);
  assert.equal(earlierEncounterHere(current(),to),undefined);
  assert.equal(earlierEncounterHere(current(),from),index);
  assert.ok(climaxBlock(current()));
  memory.defeatedEncounters=[index];
  assert.deepEqual(current(),{phase:"final-puzzle",encounter:final,areaId:to,puzzle:1});
  assert.ok(climaxBlock(current()));
  done.add(1);
  for (const [i,route] of climax.routes!.entries()) route.readyTarget=i ? "the gate" : "the lever";
  const prep=current();
  assert.equal(prep.phase,"preparation");
  assert.ok(climaxBlock(prep));
  assert.doesNotMatch(JSON.stringify(progressionTrace(prep,to)),/gate|lever/);
  climax.routes=[];
  assert.equal(current().phase,"final-battle");
  assert.equal(finaleHere(current(),from),false);
  assert.equal(finaleHere(current(),to),true);
  assert.equal(climaxBlock(current()),undefined);
  assert.deepEqual(storyProgression(plan,memory,done,to,true),{phase:"aftermath"});
  assert.equal(blocked.phase,"route-puzzle");
});

test("a witnessed release permits one local diversion without recording combat victory",()=>{
  const {plan,index,final,from,to}=guardedRoute();
  const memory=emptyMemory();
  memory.defeatedEncounters=[index];
  const climax=plan.mainStory.climax!;
  climax.routes=[];
  const command="Drop the net over the swarm";
  const warning={confront:"Fight the swarm",inspect:"Inspect the winch",question:"How do you stop them?",
    text:"{count} wasps fly under the net.",containment:{command,result:"drops the net and traps the wasps."}};
  Object.assign(climax.requiredBattle!,{afterPuzzle:1,warning});
  const menu=[warning.confront,command,warning.inspect];
  const tryNet=(here=to,ids=["a"],options=menu)=>containmentOption(plan,memory,{currentAreaId:here,exploration:[]},ids,options,command);
  assert.equal(tryNet(),undefined);
  memory.mechanisms=[{index:1,progress:"The gate opens.",outcome:"bypassed",witnesses:["a"]}];
  assert.equal(tryNet(from),undefined);
  assert.equal(tryNet(to,["a","b"]),undefined);
  assert.equal(tryNet(to,["a"],[command]),undefined);
  assert.equal(tryNet()?.encounter,final);
  memory.containedEncounter=final;
  assert.equal(tryNet(),undefined);
  assert.deepEqual(memory.defeatedEncounters,[index]);
  assert.equal(storyProgression(plan,memory,new Set([1]),to).phase,"aftermath");
});

test("a solved local device can lead to a single remaining prerequisite without revealing its setting",()=>{
  const {plan,index,from,to}=guardedRoute();
  const memory=emptyMemory();
  memory.defeatedEncounters=[index];
  const puzzles=plan.preparation!.puzzles;
  plan.mainStory.climax!.requiredBattle!.afterPuzzle=1;
  puzzles[1].mechanics=puzzles.find(p=>p.mechanics?.orientation)!.mechanics;
  const settled=new Set(puzzles.flatMap((_,i)=>i>1 ? [i] : []));
  assert.deepEqual(remainingControls(plan,memory,settled,to,0)?.suggestions,["Inspect the controls","Look around"]);
  assert.equal(settled.has(0),false);
  assert.equal(remainingControls(plan,memory,settled,from,0),undefined);
  assert.equal(remainingControls(plan,memory,settled,to,1),undefined);
  puzzles.push({...puzzles[1]});
  assert.equal(remainingControls(plan,memory,settled,to,0),undefined);
});

test("a persuasion retry separates the concession from an unrelated refusal",()=>{
  const round={party:true,actions:[{playerId:"a",text:"Appeal to the captain for more time."}],
    results:[{playerId:"a",skill:"persuasion" as const,success:true,summary:"Recorded"}]};
  const check=(quote:string)=>checkDisposition(round,[{action:0,status:"success",quote}]);
  const concession="Ada’s appeal wins the crew more time.";
  assert.match(check(`${concession} The captain says, “I won’t let you open the gate.”`)!,/specific concession/);
  assert.equal(check(concession),null);
});

test("a conversation about a problem can earn access only on the checked edge",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  plan.areas[1].name="Mountain Shrine";
  plan.encounters[index].alternatives="Persuade the scouts to open the gate, or force a passage. The scouts are guarding access.";
  plan.encounters[index].prep!.trigger="The scouts refuse passage if the heroes attack.";
  assert.equal(travelObstacle(plan,from,to,emptyMemory(),settled)?.kind,"guard");
  const text="Speak to the scout about the lost child and request passage to the shrine.";
  const action={actionId:"ask",playerId:"a",text};
  const check={skill:"persuasion" as const,dc:15,reason:"Convince the scouts to allow passage."};
  const challengeId=actionCheckId(plan,from,action,check);
  assert.equal(challengeId,`passage:${index}:ask`);
  assert.deepEqual(clauses(text),[text]);
  for (const other of [text.replace("shrine","summit"),text.replace("scout","priest"),text.replace("lost child","child and pay")])
    assert.equal(actionCheckId(plan,from,{...action,text:other},check),null);
  const grant="Ada speaks to the scout about the lost child and asks for passage to the shrine. The scout moves a cart aside. “You can go through to the shrine.”";
  const crossing=(quote:string,id:string|null=challengeId)=>{
    const memory=emptyMemory();
    const round={party:true,actions:[action],results:[{playerId:"a",skill:check.skill,challengeId:id,success:true,summary:"Recorded"}]};
    trackActions(memory,plan.areas[0].name,round,[{action:0,status:"success",quote}],undefined,false,false,witnesses,["Ada"]);
    recordPassage(plan,memory,from,round,witnesses,settled);
    assert.equal(memory.defeatedEncounters,undefined);
    return travelObstacle(plan,from,to,memory,settled);
  };
  assert.equal(crossing(grant),undefined);
  assert.equal(crossing(grant,null)?.kind,"guard");
  for (const line of [grant.replace("scout moves","priest moves"),grant.replace("shrine.”","summit.”"),
      grant.replace("shrine.”","shrine if you pay.”"),grant.replace("The scout moves a cart aside. ","")])
    assert.equal(crossing(line)?.kind,"guard");
});

test("a request for access binds one destination without completing the party's future rescue",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  plan.encounters[index].alternatives="Persuade the workers to open the barricade, use the sheltered doorway, or force a passage. The workers are guarding access.";
  const text="Ask the worker to let the party pass to the lock so they can investigate the flow and help the stranded crew.";
  const actions=[{actionId:"request",playerId:"a",text},{actionId:"support",playerId:"b",
    text:"Ask the worker to let the party pass to investigate the lock and rescue the stranded crews."}];
  const check={skill:"persuasion" as const,dc:15,reason:"Convince the warehouse worker to let the party pass to the lock."};
  const generic={...check,reason:"Convince the workers to allow passage."};
  const invite={...actions[0],text:"Ask the workers to let us through to the lock."};
  assert.equal(actionCheckId(plan,from,invite,generic),`passage:${index}:request`);
  for (const target of ["market","lock after payment","lock and seize the controls"])
    assert.equal(actionCheckId(plan,from,{...invite,text:invite.text.replace("lock",target)},generic),null);
  const challengeId=actionCheckId(plan,from,actions[0],check);
  assert.equal(challengeId,`passage:${index}:request`);
  assert.deepEqual(clauses(text),[text]);
  for (const other of [text.replace("lock","market"),text.replace("worker ","soldier "),text.replace("so they can","then"),
      text.replace("so they can investigate the flow ",""),text.replace("help","pay")])
    assert.equal(actionCheckId(plan,from,{...actions[0],text:other},check),null);
  assert.equal(actionCheckId(plan,from,actions[0],{...check,reason:check.reason.replace("lock","market")}),null);
  const round={party:true,actions,results:[{playerId:"a",skill:check.skill,challengeId,success:true,summary:"Recorded"}]};
  const names=["Ada","Ben"];
  const memory=emptyMemory();
  const batch=preparedPassageGrant(plan,from,memory,settled,round,names,witnesses)!;
  assert.doesNotMatch(batch.text,/rescue|crew/);
  const party=witnesses.map(playerId=>({playerId,name:playerId,hp:10})) as Character[];
  const guide=()=>dmGuide({plan,here:from,party,memory,settled,round})!.snapshot;
  assert.equal(guide().exits[0].gate,"guard");
  assert.equal(guide().exits[0].appealTo,"workers");
  assert.equal(guide().checks?.[0].binding,"passage");
  trackActions(memory,"Warehouse Towpath",round,batch.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,memory,from,round,witnesses,settled);
  assert.equal(memory.passages?.[0].grant?.actionId,"request");
  assert.equal(guide().exits[0].gate,"clear");
  assert.equal(guide().checks,undefined);
  assert.equal(travelObstacle(plan,from,to,memory,settled),undefined);
  assert.equal(memory.defeatedEncounters,undefined);
});

test("a shared warning binds the actual speaker's persuasion check to the guarded road",()=>{
  const {plan,index,from,to,witnesses,settled}=guardedRoute();
  const actions=["demand they open the road immediately","ask them to clear the cart so we can secure the gate"]
    .map((request,i)=>({actionId:`ask-${i}`,playerId:witnesses[i],text:`Tell the workers the closing warning has sounded and ${request}.`}));
  const check={skill:"persuasion" as const,dc:15,reason:"Convince the workers to clear the road after the closing warning."};
  const challengeId=actionCheckId(plan,from,actions[1],check);
  assert.equal(challengeId,`passage:${index}:ask-1`);
  const round={party:true,actions,results:[{playerId:"b",challengeId,skill:check.skill,success:true,summary:"Recorded"}]};
  const names=["Ada","Ben"];
  const batch=preparedPassageGrant(plan,from,emptyMemory(),settled,round,names,witnesses)!;
  const crossing=(quote:string)=>{
    const memory=emptyMemory();
    trackActions(memory,"Warehouse Towpath",round,[batch.outcomes[0],{...batch.outcomes[1],quote}],undefined,false,false,witnesses,names);
    recordPassage(plan,memory,from,round,witnesses,settled);
    return travelObstacle(plan,from,to,memory,settled);
  };
  const grant="Ben asks the workers to clear the cart. The workers move the cart aside, its wheels rattling over stone, and let you pass.";
  assert.equal(crossing(batch.outcomes[1].quote),undefined);
  assert.equal(crossing(grant),undefined);
  for (const line of [grant.replace("workers move","guards move"),grant.replace("cart aside","gate aside"),
    grant.replace("let you pass","let you pass if you pay"),grant+" They immediately block the way."])
    assert.equal(crossing(line)?.kind,"guard");
  assert.equal(actionCheckId(plan,from,{...actions[1],text:actions[1].text+" Pay the toll."},check),null);
  const appeal={...actions[1],text:"Tell the workers the alarm has sounded and demand passage to help the miners."};
  const reason="Convince the workers to open the road so you can check on the miners.";
  assert.equal(actionCheckId(plan,from,appeal,{...check,reason}),challengeId);
  for (const qualifier of [" if they are paid"," and pay them"," unless they object"])
    assert.equal(actionCheckId(plan,from,appeal,{...check,reason:reason.slice(0,-1)+qualifier}),null);
  const help={...round,actions:[actions[0],appeal]};
  const answer=preparedPassageGrant(plan,from,emptyMemory(),settled,help,names,witnesses)!;
  const memory=emptyMemory();
  trackActions(memory,"Warehouse Towpath",help,answer.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,memory,from,help,witnesses,settled);
  assert.equal(memory.passages?.[0].grant?.actionId,appeal.actionId);
  assert.equal(travelObstacle(plan,from,to,memory,settled),undefined);
  assert.doesNotMatch(answer.text,/miners/);
});

test("simultaneous appeals bind permission to the successful speaker through reload",()=>{
  const {plan,index,final,from,to,witnesses,settled}=guardedRoute();
  const terms=passageTerms(plan,index)!;
  assert.equal(passageTerms(plan,final),undefined);
  const actions=[
    {playerId:"a",actionId:"first",text:"Tell the workers the alarm has sounded and urge them to let us through immediately."},
    {playerId:"b",actionId:"second",text:"Ask the workers for passage."},
  ];
  const check={skill:"persuasion" as const,dc:15,reason:"Convince the workers to let you through after the alarm."};
  const challengeId=actionCheckId(plan,from,actions[0],check);
  assert.equal(challengeId,`passage:${index}:first`);
  assert.equal(actionCheckId(plan,from,actions[0],{...check,reason:"Convince the workers to share news."}),null);
  const roll={playerId:"a",challengeId,skill:check.skill,success:true,summary:"Recorded"};
  const round={party:true,actions,results:[roll]};
  const names=["Ada","Ben"];
  const batch=preparedPassageGrant(plan,from,emptyMemory(),settled,round,names,witnesses)!;
  assert.deepEqual(batch.outcomes.map(o=>o.status),["success","resolved"]);
  const mixedActions=actions.map(a=>({...a,text:"Tell the workers the warning has reached the lock and ask them to let us through."}));
  const mixedRolls=mixedActions.map((a,i)=>({...roll,playerId:a.playerId,success:i===0,
    challengeId:actionCheckId(plan,from,a,{...check,reason:"Convince the workers to let you through after reporting the warning."})}));
  const mixed={...round,actions:mixedActions,results:mixedRolls.reverse()};
  const argued="Persuade the workers to open the road, since they have not seen the crew leave.";
  assert.equal(actionCheckId(plan,from,{...actions[0],text:argued},check),challengeId);
  assert.equal(actionCheckId(plan,from,{...actions[0],text:argued.replace(", since",", only if")},check),null);
  assert.equal(actionCheckId(plan,from,{...actions[0],text:argued.replace("the crew leave","it and pay")},check),null);
  const result=passageDecision(terms,mixed,names,witnesses)!;
  assert.deepEqual(result.outcomes.map(o=>o.status),["success","failure"]);
  assert.equal(checkDisposition(mixed,result.outcomes,names),null);
  assert.ok(result.text.endsWith(result.outcomes[0].quote));
  const granted=emptyMemory();
  trackActions(granted,"Warehouse Towpath",mixed,result.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,granted,from,mixed,witnesses,settled);
  assert.equal(granted.passages?.[0].grant?.actionId,"first");
  const urgent=actions.map((a,i)=>({...a,text:i===0 ?
    "Tell the workers the dock signal has been sent and demand immediate passage to the lock." :
    "Tell the workers the signal has reached the lock and ask them to let us through to confirm the sailors are safe."}));
  const reports={...round,actions:urgent,results:urgent.map((a,i)=>({...roll,playerId:a.playerId,success:i===1,
    challengeId:actionCheckId(plan,from,a,check)}))};
  const receipt=preparedPassageGrant(plan,from,emptyMemory(),settled,reports,names,witnesses)!;
  assert.deepEqual(receipt.outcomes.map(o=>o.status),["failure","success"]);
  assert.doesNotMatch(receipt.text,/sailors are safe/);
  const opened=emptyMemory();
  trackActions(opened,"Warehouse Towpath",reports,receipt.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,opened,from,reports,witnesses,settled);
  assert.equal(opened.passages?.[0].grant?.actionId,"second");
  assert.equal(actionCheckId(plan,from,{...urgent[0],text:urgent[0].text.replace("lock","market")},check),null);
  assert.equal(actionCheckId(plan,from,{...urgent[1],text:urgent[1].text.replace("to confirm","then confirm")},check),null);
  assert.equal(passageDecision(terms,{...mixed,results:mixedRolls.map(r=>({...r,challengeId:roll.challengeId}))},names,witnesses),undefined);
  const demands=[{...actions[0],text:"Tell the workers the yard’s alarm has sounded and demand passage to the entrance."},actions[1]];
  const failures=demands.map(a=>({...roll,playerId:a.playerId,success:false,challengeId:actionCheckId(plan,from,a,check)}));
  const denied={...round,actions:demands,results:failures};
  const refusal=preparedPassageGrant(plan,from,emptyMemory(),settled,denied,names,witnesses)!;
  assert.equal(refusal.refused,true);
  assert.deepEqual(refusal.outcomes.map(o=>o.status),["failure","failure"]);
  assert.equal(passageDecision(terms,{...denied,results:[failures[1],failures[1]]},names,witnesses),undefined);
  assert.equal(passageDecision(terms,{...denied,results:[roll,failures[1]]},names,witnesses),undefined);
  const refused=emptyMemory();
  trackActions(refused,"Warehouse Towpath",denied,refusal.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,refused,from,denied,witnesses,settled);
  assert.equal(travelObstacle(plan,from,to,refused,settled)?.kind,"guard");
  for (const change of [{success:false},{playerId:"b"},{challengeId:null}])
    assert.equal(passageDecision(terms,{...round,results:[{...roll,...change}]},names,witnesses),undefined);
  assert.equal(passageDecision(terms,round,names,["a"]),undefined);
  assert.equal(passageDecision(terms,{...round,actions:[actions[0],{...actions[1],text:"Ask the workers for passage and pay them."}]},names,witnesses),undefined);
  const memory=emptyMemory();
  assert.equal(travelObstacle(plan,from,to,memory,settled)?.kind,"guard");
  trackActions(memory,"Warehouse Towpath",round,batch.outcomes,undefined,false,false,witnesses,names);
  recordPassage(plan,memory,from,round,witnesses,settled);
  const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
  assert.equal(saved.passages?.[0].grant?.actionId,"first");
  assert.equal(saved.defeatedEncounters,undefined);
  assert.equal(nextBattle(plan,saved,settled),undefined);
  assert.equal(travelObstacle(plan,from,to,saved,settled),undefined);
  assert.equal(preparedPassageGrant(plan,from,saved,settled,round,names,witnesses),undefined);
  plan.routes[0].description="The road opens only after puzzle 0 is solved or bypassed.";
  assert.equal(travelObstacle(plan,from,to,saved,new Set())?.kind,"puzzle");
  saved.passages![0].to="elsewhere";
  assert.equal(travelObstacle(plan,from,to,saved,settled)?.kind,"guard");
  assert.equal(nextBattle(plan,saved,settled),index);
  plan.encounters[index].alternatives+=" The workers require payment first.";
  assert.equal(passageTerms(plan,index),undefined);
});

test("a public grant or a travelled detour clears only the earlier handoff, never the final battle",()=>{
  const {plan,index,final,origin,from,to,witnesses,settled}=guardedRoute();
  const text="Ask the workers to let the party through to help the barge crew.";
  const quote='Ben asks the workers to let the party through to help the barge crew. One worker lifts the spear from the gap. “All right. Edric told us to keep strangers away from the warehouse controls, but you can pass to the lock.”';
  const attempt=(line:string,success=true,heard=witnesses,intent=text)=>{
    const memory=emptyMemory();
    const round={actions:[{playerId:"b",actionId:"7-0",text:intent}],party:true,
      results:[{playerId:"b",success,summary:"Recorded",skill:"persuasion" as const}]};
    trackActions(memory,"Warehouse Towpath",round,[{action:0,status:success?"success":"failure",quote:line}],undefined,false,false,heard);
    recordPassage(plan,memory,from,round,witnesses,settled);
    return CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
  };
  for (const rejected of [attempt(quote,false),attempt(quote,true,["b"]),attempt(quote,true,witnesses,"Ask about the cargo"),
    attempt(quote.replace("you can","if you pay, you can")),attempt(quote.replace("the lock.","the garden.")),
    attempt(quote.replace("One worker","A merchant")),attempt(quote.replace("can pass","cannot pass"))]) {
    assert.equal(nextBattle(plan,rejected,settled),index);
    assert.ok(guardedExit(plan,from,to,rejected));
  }
  const granted=attempt(quote);
  // During an interruption the receipt can survive even though the route
  // cannot change until the complete public decision has been validated.
  for (const phase of ["complete","interrupted","combat","check"] as const) {
    const next=emptyMemory();
    applyRoundEffects(next,{
      plan,phase,view:{areaId:from,location:"Warehouse Towpath",witnesses},
      progress:{revision:0,currentAreaId:from,visitedAreaIds:[from],elapsedMinutes:0,exploration:[],travelledPaths:[],quests:[]},
      party:[],actors:["Ben"],sharedArea:true,allowPreparation:true,battleWon:false,settledBefore:settled,
      round:{party:true,actions:[{playerId:"b",actionId:"7-0",text}],
        results:[{playerId:"b",success:true,summary:"Recorded",skill:"persuasion"}]},
      outcomes:[{action:0,status:"success",quote}],
    });
    assert.equal(next.actions?.[0].evidence,quote);
    assert.deepEqual(next.passages,phase==="complete" ? granted.passages : undefined);
  }
  const negotiate="Ask the worker to open the way so the party can reach the lock without harming the crew.";
  const gap="Ben’s request to open the way to the lock succeeds: the worker shifts a crate aside, opening a gap in the barricade.";
  const response=`${gap} The worker says, “I don’t want anyone stranded.”`;
  assert.equal(guardedExit(plan,from,to,attempt(response,true,witnesses,negotiate)),false);
  for (const invalid of [gap.replace("lock","yard"),gap.replace("worker","merchant"),gap.replace("succeeds","fails"),
    `${gap} The worker says, “Wait until morning.”`,`${gap} The worker shuts the gate again.`,
    `${gap} The worker says, “You cannot pass.”`])
    assert.equal(attempt(invalid,true,witnesses,negotiate).passages,undefined,invalid);
  assert.equal(attempt(gap,false,witnesses,negotiate).passages,undefined);
  assert.equal(granted.passages?.[0].grant?.actionId,"7-0");
  const appeal="Tell the worker about the stranded crew and ask for passage to the lock.";
  const opened='Ben asks for passage. The worker shifts the crate aside with a scrape. “You came to help? Go on, then.” The uphill path is open.';
  assert.equal(attempt(opened,true,witnesses,appeal).passages?.[0].grant?.playerId,"b");
  for (const line of [opened.replace("the crate aside","the crate back"),opened.replace("Go on","If you pay, go on"),
    opened.replace("The worker","The ferryman"),opened.replace("Go on, then.","Go on, then. Wait!"),
    opened.replace("is open","is blocked"),opened.replace("The worker shifts the crate aside with a scrape. ","")])
    assert.equal(attempt(line,true,witnesses,appeal).passages,undefined,line);
  assert.equal(attempt(opened,true,witnesses,appeal.replace("lock","garden")).passages,undefined);
  assert.equal(attempt(opened,false,witnesses,appeal).passages,undefined);
  const request="Tell the workers help has arrived and urge them to let the party through immediately while they hold their post.";
  const cleared='Ben asks for passage. The workers push the wagon aside, its wheels grinding over stone. One worker says, “Go on, then. We’ll stay here.”';
  assert.equal(attempt(cleared,true,witnesses,request).passages?.[0].grant?.actionId,"7-0");
  assert.equal(attempt(cleared.replace("One worker","One traveler"),true,witnesses,request).passages,undefined);
  const urgent="Tell the workers the signal sounded and urgently ask them to let us through to confirm the crew are safe.";
  const agreement="Ben asks to pass. The workers agree to let the party through.";
  assert.equal(attempt(agreement,true,witnesses,urgent).passages?.[0].grant?.actionId,"7-0");
  for (const line of [agreement.replace("through.","through after payment."),agreement.replace("party","courier"),
    agreement.replace("workers","guards"),agreement.replace("agree","pretend to agree"),
    agreement.replace("Ben asks to pass.","The gate is still locked."),`Ben imagines this. ${agreement}`])
    assert.equal(attempt(line,true,witnesses,urgent).passages,undefined,line);
  assert.equal(attempt(agreement,false,witnesses,urgent).passages,undefined);
  const help="Ask the worker to let the party through to help the injured travelers.";
  const directed="Ben asks the worker for passage. The worker nods and motions toward a gap beside the crates. “All right. Go on through and help them down.”";
  assert.equal(attempt(directed,true,witnesses,help).passages?.[0].grant?.actionId,"7-0");
  for (const invalid of [directed.replace("The worker","The merchant"),directed.replace("Go on through","Go on"),
      directed.replace("Go on","After payment, go on"),directed.replace("a gap","a locked gap"),`${directed} The gate closes.`])
    assert.equal(attempt(invalid,true,witnesses,help).passages,undefined,invalid);
  assert.equal(attempt(directed,false,witnesses,help).passages,undefined);
  const access="Ask the workers to open the road so we can check on the lock after the flood warning.";
  const clearance="Ben asks the workers to open the road. The workers move the wagon aside, its wheels rattling over stone, and let you pass.";
  assert.equal(attempt(clearance,true,witnesses,access).passages?.[0].grant?.playerId,"b");
  for (const denied of [clearance.replace("The workers","The travelers"),`${clearance} They block the road again.`,
    clearance.replace("and let","and might let"),clearance.replace("and let","and only let")])
    assert.equal(attempt(denied,true,witnesses,access).passages,undefined);
  assert.equal(attempt(clearance,true,witnesses,access.replace("lock","bridge")).passages,undefined);
  assert.equal(granted.defeatedEncounters,undefined);
  assert.equal(nextBattle(plan,granted,settled),undefined);
  assert.equal(guardedExit(plan,from,to,granted),false);
  const around=emptyMemory();
  recordDetour(plan,around,from,to,settled);
  recordDetour(plan,around,"nowhere",to,settled);
  assert.equal(around.passages?.length ?? 0,0);
  recordDetour(plan,around,origin,to,settled);
  assert.equal(nextBattle(plan,around,settled),undefined);
  assert.equal(around.passages?.[0]?.encounter,index);
  assert.ok(guardedExit(plan,from,to,around));
  assert.equal(around.defeatedEncounters,undefined);
  plan.oneOffRoute=[{kind:"puzzle",index:0},{kind:"combat",index},{kind:"puzzle",index:1},{kind:"combat",index:final}];
  const station=plan.preparation!.puzzles[1];
  station.areaId=from;
  station.title="The Loft Station";
  const guard=plan.encounters[index];
  guard.prep!.trigger="After puzzle 0 is solved or bypassed, the party approaches the guarded loft.";
  guard.prep!.aftermath="The merchant resumes work.";
  guard.alternatives="Speak with the watchman.";
  const leave=(done:number[])=>{
    const state=emptyMemory();
    recordDetour(plan,state,from,to,new Set(done));
    return CampaignPlaySchema.shape.narrative.parse(state)!;
  };
  assert.equal(leave([0]).passages,undefined);
  assert.equal(leave([1]).passages,undefined);
  const bypassed=leave([0,1]);
  assert.equal(bypassed.passages?.[0].station,1);
  assert.equal(nextBattle(plan,bypassed,settled),undefined);
  assert.equal(bypassed.defeatedEncounters,undefined);
  const path="The shutter lifts, revealing a path to the High Lock Chamber.";
  assert.equal(revealedExit(plan,from,1,path,settled)?.id,to);
  const gate=`The east gate opens to ${plan.areas.find(a=>a.id===to)!.name}`;
  const screen=station.mechanics!.proof!.result=gate.replace("east gate opens","screen opens a path")+".";
  assert.equal(revealedExit(plan,from,1,screen,settled)?.id,to);
  const wedge=station.mechanics!.bypassCost=gate.replace("east gate","path")+", and the wedge breaks.";
  assert.equal(revealedExit(plan,from,1,wedge,settled)?.id,to);
  station.mechanics!.brokenSpare="brass seal";
  const priceFirst=station.mechanics!.bypassCost=`The brass seal breaks and the gate opens to ${plan.areas.find(a=>a.id===to)!.name}.`;
  assert.equal(revealedExit(plan,from,1,priceFirst,settled)?.id,to);
  assert.equal(revealedExit(plan,from,1,priceFirst.replace("brass seal","bridge"),settled),undefined);
  delete station.mechanics!.brokenSpare;
  station.mechanics!.proof!.result=`${gate}.`;
  const paid=station.mechanics!.bypassCost=`${gate.replace("east gate","gate")} and the spare line snaps.`;
  assert.equal(revealedExit(plan,from,1,`${gate}.`,settled)?.id,to);
  assert.equal(revealedExit(plan,from,1,paid,settled)?.id,to);
  assert.equal(revealedExit(plan,from,1,"The spare line snaps.",settled),undefined);
  assert.equal(revealedExit(plan,from,1,`${gate} and the bridge collapses.`,settled),undefined);
  assert.equal(revealedExit(plan,from,1,path.replace("a path","a blocked path"),settled),undefined);
  guard.prep!.aftermath="The road opens.";
  assert.equal(leave([0,1]).passages,undefined);
  assert.equal(revealedExit(plan,from,1,path,settled),undefined);
  assert.equal(revealedExit(plan,from,1,paid,settled),undefined);
});

test("the private rehearsal binds each exposed pin to the real key press, including wrong presses",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const bank=compileKeyBank({...seed,device:"keys"});
  plan.preparation!.puzzles=[bank];
  const m=rehearsalPuzzles(plan)[0].mechanics!;
  assert.ok("pinCommands" in m);
  assert.equal(m.pinCommands.length,3);
  assert.equal(m.pinCommands.filter(row=>row.response===seed.result).length,1);
  for(const row of m.pinCommands) {
    assert.equal(bank.mechanics.moves![row.executesMove].action,row.equivalent);
    assert.equal(preparedMove(plan,bank.areaId,row.command,new Set(),[{index:0,locked:true}]),undefined);
  }
  bank.mechanics.moves=bank.mechanics.moves!.filter(move=>move.action!=="Press the left key");
  assert.throws(()=>rehearsalPuzzles(plan),/verify the left pin/);
});

test("the private rehearsal shows the actual reset and pull results for every socket",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  for(const practice of [true,false]) {
    const board=compileKeyBank({...seed,device:"sockets"},practice);
    plan.preparation!.puzzles=[board];
    const [review]=rehearsalPuzzles(plan);
    const m=review.mechanics!;
    assert.ok("positions" in m);
    assert.equal(m.positions.length,3);
    assert.equal(m.positions.filter(row=>row.pull.solved).length,1);
    for(const row of m.positions) {
      assert.equal(row.lift.selection,null);
      assert.equal(row.lift.completedSteps,0);
      assert.equal(row.pull.solved,row.place===board.mechanics.steps![0]);
      assert.equal(row.pull.locked,!practice && !row.pull.solved);
      assert.equal(row.pull.response===seed.result,row.pull.solved);
    }
    assert.equal(board.mechanics.moves?.length,7);
  }
});

test("a fresh deduction preserves the preview, commitment, price and answer",()=>{
  const input={...seed,device:"sockets",reasoning:"elimination"} as const;
  const original=compileKeyBank(input);
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  plan.preparation!.puzzles=[original];
  const read=writtenClue(original,"Read the plaque and logbook for the intake socket assignment.","Ada");
  assert.ok(read?.second);
  const named={...original,title:"The Harbor Signal"};
  assert.deepEqual(writtenClue(named,"Read the logbook beside the signal station.","Ada"),
    writtenClue(named,"Read the logbook.","Ada"));
  assert.equal(writtenClue(named,"Read the logbook beside the toll station.","Ada"),undefined);
  assert.deepEqual(writtenClue(original,"Read the plaque and logbook for the intake socket clues.","Ada"),read);
  assert.equal(writtenClue(original,"Read the plaque and logbook for the unknown socket assignment.","Ada"),undefined);
  for (const side of positions) {
    assert.ok(puzzlePromptError(plan,"inn",emptyMemory(),[],"What now?",[`Put the peg in the ${side} socket`]));
  }
  assert.equal(puzzlePromptError(plan,"inn",emptyMemory(),[],"Left, middle or right socket?",[]),undefined);
  const replacement=compileKeyBank(alternateEvidence(input,original)!);
  assert.notEqual(replacement.clues,original.clues);
  assert.deepEqual(replacement.mechanics.moves,original.mechanics.moves);
  assert.equal(puzzlePlanError(replacement),null);
  original.mechanics.moves![0].response="Someone changed the wiring.";
  assert.equal(alternateEvidence(input,original),undefined);
});

test("a change of source keeps both audible clues independently accessible without moving the answer",()=>{
  for (const device of ["keys","sockets","crossing"] as const) {
    const baseline=compileKeyBank({...seed,device});
    for (const sources of ["survey","correspondence","workshop","testimony"] as const) {
      const puzzle=compileKeyBank({...seed,device,sources});
      assert.equal(puzzlePlanError(puzzle),null);
      assert.deepEqual(puzzle.mechanics.steps,baseline.mechanics.steps);
      const clues=puzzle.writtenSources!.map(s=>writtenClue(puzzle,`Read the ${s}`,"Iris")!.finding);
      assert.equal(new Set(clues).size,2);
      for (const clue of clues) assert.ok(puzzle.clues.includes(clue));
    }
  }
});

test("indoor crossings preserve the deduction, safe tests and the price after either shutter lock",()=>{
  const outdoor=compileKeyBank({...seed,device:"crossing"});
  const indoor=compileKeyBank({...seed,device:"crossing",crossingSurface:"tiles",sources:"workshop"});
  assert.deepEqual(compileKeyBank({...seed,device:"crossing",crossingSurface:"shale"}),outdoor);
  assert.equal(puzzlePlanError(indoor),null);
  assert.deepEqual(indoor.mechanics.steps,outdoor.mechanics.steps);
  assert.deepEqual(footingTests(indoor),footingTests(outdoor));
  assert.equal(indoor.mechanics.bypassCost,outdoor.mechanics.bypassCost);
  assert.match(indoor.mechanics.orientation!,/shutters/);
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  plan.preparation!.puzzles=[indoor];
  const move=(s:string)=>preparedMove(plan,"inn",s,new Set());
  const menu=crossingDecision(indoor)!;
  const view={areaId:"inn",location:"Inn",witnesses:["a"]};
  const closed="A shutter rattles down across each of the three paths.";
  assert.match(checkStoryUpdate({},closed,plan,emptyMemory(),view,[],[],[],[])!,/recorded wrong path/);
  assert.equal(checkStoryUpdate({},"The shutters block all three paths if you choose wrong.",plan,emptyMemory(),view,[],[],[],[]),null);
  assert.equal(puzzlePromptError(plan,"inn",emptyMemory(),[],menu.question,menu.suggestions),undefined);
  assert.match(menu.question,/one chance/);
  assert.ok(puzzlePromptError(plan,"inn",emptyMemory(),[],"What next?",["Take the left screened path"]));
  assert.deepEqual(menu.suggestions,["Follow the left path","Follow the middle path","Follow the right path"]);
  for(const s of menu.suggestions) {
    assert.ok(move(s));
    assert.deepEqual(move(s.replace("Follow","Take").replace("path","screened path.")),move(s));
    assert.deepEqual(move(s.replace("path","tiled path")),move(s));
  }
  assert.equal(move("Take the left screened path if clear."),undefined);
  for(const request of ["Take the right-hand tile path to reach the intake.","Follow the right-hand path across.",
    "Take the right-hand path through the screened fork.","Take the right screened path."]) {
    assert.deepEqual(move(request),move("Follow the right path"),request);
    assert.equal(transfer(request),undefined);
  }
  assert.ok(transfer("Take the right-hand path map."));
  assert.ok(transfer("Take the tile from Ben."));
  assert.equal(move("Take the right-hand tile path to reach the vent."),undefined);
  assert.equal(move("Take the right-hand tile path if clear."),undefined);
  assert.deepEqual(move("Safely tap the first tile of the right-hand path."),move("Test the right path"));
  assert.equal(move("Tap the first tile of the right path and cross."),undefined);
  const pair="Test the footing of the left and right paths from here";
  for(const request of [pair,"Test the footing on all three paths.","Test the footing of the paths safely from here."]) {
    assert.equal(unnamedControl(indoor,request),undefined);
    const test=move(request)!;
    assert.equal(test.kind,"test");
    assert.equal(test.moves?.length,request===pair ? 2 : 3);
    assert.equal(puzzleTransition(indoor,0,test,[request]),null);
    assert.ok(preparedPassage(indoor,test,"Ada"));
    assert.ok(puzzleTransition(indoor,0,{...test,moves:test.moves!.slice().reverse()},[request]));
    assert.ok(puzzleTransition(indoor,0,test,["Test the right path"]));
  }
  assert.equal(move(`${pair} and follow the left path.`),undefined);
  assert.equal(move(pair.replace("right","left")),undefined);
  plan.preparation!.puzzles=[outdoor];
  assert.equal(move(pair)?.moves?.length,2);
  for(const [verb,object] of [["open","gate"],["lower","bridge"]]) {
    plan.preparation!.puzzles=[compileKeyBank({...seed,device:"crossing",purpose:`${verb} the ${object} to the docks`})];
    for(const side of ["left","middle","right"]) {
      const request=`Take the ${side} path toward the ${object}`;
      assert.deepEqual(move(request+"."),move(`Follow the ${side} path`));
      assert.equal(move(request+" if safe."),undefined);
      assert.equal(move(request+" and cross."),undefined);
      assert.equal(move(`Take the ${side} path toward the hatch.`),undefined);
    }
  }
  plan.preparation!.puzzles=[outdoor];
  assert.equal(move("Take the left screened path."),undefined);
  assert.equal(move("Safely tap the first tile of the right-hand path."),undefined);
  assert.doesNotMatch(JSON.stringify(indoor),/shale|slide/i);
  const wrong=indoor.mechanics.moves!.filter(m=>m.locksUntilBypass);
  assert.equal(wrong.length,2);
  for(const m of wrong) assert.match(m.response,/shutters block all three paths/);
});

test("victory blocks only a downed hero's obsolete commitment after a witnessed paid bypass",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,device:"crossing"});
  plan.preparation!.puzzles=[puzzle];
  const memory=emptyMemory(),witnesses=["a","b"];
  const play:CampaignPlay={plan,narrative:memory,session:{status:"active",number:1,decision:null}};
  const party=[{playerId:"a",hp:0,life:{status:"stable"}},{playerId:"b",hp:4}] as Character[];
  const entry={playerId:"a",actionId:"path",intent:"Take the middle path",status:"deferred" as const,
    location:plan.areas.find(a=>a.id===puzzle.areaId)!.name,witnesses,evidence:"Ada pauses."};
  memory.actions=[entry,{...entry,actionId:"test",intent:"Test the middle path"},
    {...entry,actionId:"standing",playerId:"b"},{...entry,actionId:"private",witnesses:["a"]}];
  memory.mechanisms=[{index:0,outcome:"bypassed",cost:seed.cost,witnesses:["b"],progress:seed.cost}];
  assert.equal(blockAfterDeath(play,party,"victory"),false);
  memory.mechanisms[0].witnesses=witnesses;
  assert.equal(blockAfterDeath(play,party,"victory"),true);
  assert.deepEqual(memory.actions.map(a=>a.status),["blocked","deferred","deferred","deferred"]);
  assert.equal(entry.evidence,"Ada pauses.");
  assert.equal(memory.mechanisms[0].cost,seed.cost);
});

test("an environmental crossing hides the route until chosen and binds evidence to the chosen path",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const puzzle=compileKeyBank({...seed,purpose:"release the pump controls",device:"crossing",reasoning:"sequence"});
  draft.preparation.puzzles=[puzzle];
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  assert.equal(puzzlePlanError(puzzle),null);
  const arrival=()=>arrivalBrief(plan,emptyMemory(),"inn",["a","b"],true,new Set(),[])!;
  assert.match(arrival().question,/trail marker and the field journal/);
  assert.doesNotMatch(arrival().question,/says|left|middle|right/);
  const local=plan.preparation!.puzzles[0];
  const clues=local.clues;
  local.clues="Only one source is available.";
  assert.doesNotMatch(arrival().question,/trail marker|field journal/);
  local.clues=clues;
  const step=puzzle.mechanics.steps![0];
  assert.ok(puzzlePromptError(plan,"inn",emptyMemory(),[],"Where next?",[step]));
  assert.equal(puzzlePromptError(plan,"inn",emptyMemory(),[],"Where next?",positions.map(p=>`Follow the ${p} path`)),undefined);
  const move=preparedMove(plan,"inn",step,new Set())!;
  assert.deepEqual(preparedMove(plan,"inn",step.replace("Follow","Commit to"),new Set()),move);
  assert.equal(unnamedControl(puzzle,"Test the footing safely from here.")?.positions.length,3);
  const safe=footingTests(puzzle)!;
  assert.deepEqual(safe.map(t=>t.action),["Test the left path","Test the middle path","Test the right path"]);
  assert.ok(!safe.some(t=>move.moves?.includes(t.index)));
  for(const t of safe) {
    const preview=preparedMove(plan,"inn",t.action,new Set())!;
    assert.equal(preview.kind,"test");
    assert.deepEqual(preview.moves,[t.index]);
    for(const goal of [seed.target,seed.other,seed.third])
      assert.deepEqual(preparedMove(plan,"inn",`Safely ${t.action.toLowerCase()} toward the ${goal}.`,new Set()),preview);
    for(const suffix of ["toward the sea","toward the vent if clear","toward the vent then cross"])
      assert.equal(preparedMove(plan,"inn",`Safely ${t.action.toLowerCase()} ${suffix}.`,new Set()),undefined);
    const changed=structuredClone(local);
    changed.mechanics!.moves![t.index].locksUntilBypass=true;
    assert.equal(footingTests(changed),undefined);
  }
  assert.equal(unnamedControl(puzzle,"Test the footing of the paths safely from the fork.")?.positions.length,3);
  assert.equal(unnamedControl(puzzle,"Test the footing cautiously from the fork.")?.positions.length,3);
  for (const position of positions) {
    const tap=preparedMove(plan,"inn",`Test the footing of the ${position} path from here.`,new Set())!;
    assert.deepEqual(preparedMove(plan,"inn",`Test the ${position} path’s footing safely.`,new Set()),tap);
    assert.deepEqual(preparedMove(plan,"inn",`Test the footing of the ${position} path safely from here.`,new Set()),tap);
    assert.deepEqual(preparedMove(plan,"inn",`Test the footing on the ${position} path safely from the fork.`,new Set()),tap);
    assert.equal(preparedMove(plan,"inn",`Test the footing on the ${position} path safely from the fork and follow it.`,new Set()),undefined);
    const release=`Take the ${position} path toward the release.`;
    assert.ok(puzzlePromptError(plan,"inn",emptyMemory(),[],"Where next?",[release]));
    assert.equal(preparedMove(plan,"inn",`Take the ${position} path toward the release if safe.`,new Set()),undefined);
    assert.deepEqual(preparedMove(plan,"inn",`Test the footing of the ${position} path from the station.`,new Set()),tap);
    assert.deepEqual(preparedMove(plan,"inn",`Test the ${position} path's footing from the fork.`,new Set()),tap);
    assert.equal(preparedMove(plan,"inn",`Test the ${position} path's footing from the bridge.`,new Set()),undefined);
    assert.equal(commitsChoice(puzzle,tap),false);
    assert.match(preparedPassage(puzzle,tap,"Iris")!,new RegExp(`Iris tests the ${position} path`));
    const request=`Take the ${position} path to the ${seed.target}.`;
    const chosen=preparedMove(plan,"inn",request,new Set())!;
    assert.deepEqual(preparedMove(plan,"inn",release,new Set()),chosen);
    assert.equal(commitsChoice(puzzle,chosen),true);
    assert.equal(chosen.kind==="solved",step.includes(position));
    const quote=preparedPassage(puzzle,chosen,"Iris")!;
    assert.ok(quote);
    assert.equal(checkStoryUpdate({puzzle:chosen,outcomes:[{action:0,status:"resolved",quote}]},quote,
      plan,emptyMemory(),{areaId:"inn",location:"Inn",witnesses:["a"]},[],
      [{name:"Iris",playerId:"a",hp:10}] as Character[],[request],["a"]),null,request);
  }
  assert.equal(preparedMove(plan,"inn",`Take the path to the ${seed.target}.`,new Set()),undefined);
  assert.deepEqual(preparedMove(plan,"inn",step.replace("Follow","Take").replace("path","trail"),new Set()),move);
  assert.equal(preparedMove(plan,"inn","Probe the left trail",new Set())?.kind,"test");
  const text=preparedPassage(puzzle,move,"Iris")!;
  assert.ok(puzzleActionEvidence(puzzle,move,"Iris",text));
  assert.ok(!puzzleActionEvidence(puzzle,move,"Iris",`Iris follows another path. ${move.quote}`));
  assert.match(checkStoryUpdate({},`You should ${step.toLowerCase()}.`,plan,emptyMemory(),
    {areaId:"inn",location:"Fork",witnesses:["a"]},[],[],["Read the plaque"])!,/deduce/);
});

test("a replacement musical deduction preserves the tune, wrong notes and cost",()=>{
  const pitches=["low","middle","high"];
  const orders=pitches.flatMap(a=>pitches.filter(b=>b!==a).map(b=>[a,b,pitches.find(c=>c!==a && c!==b)!]));
  const seen=new Set<string>();
  for(let i=0;i<60;i++) {
    const input={...seed,title:`River signal ${i}`,device:"echoes" as const,reasoning:"testimony" as const};
    const original=compileKeyBank(input);
    const next=compileKeyBank(alternateEvidence(input,original)!);
    assert.equal(puzzlePlanError(next),null);
    assert.deepEqual(next.mechanics.moves,original.mechanics.moves);
    assert.deepEqual(next.mechanics.proof,{...original.mechanics.proof,evidence:next.clues});
    const [before,after]=[...next.clues.matchAll(/the (\w+) note came (before|after) the (\w+) note/g)];
    const score=orders.filter(o=>o.indexOf(before[1])<o.indexOf(before[3]));
    const diary=orders.filter(o=>o.indexOf(after[1])>o.indexOf(after[3]));
    assert.equal(score.length,3);
    assert.equal(diary.length,3);
    const matches=score.filter(o=>diary.includes(o));
    assert.equal(matches.length,1);
    const [[first,,last]]=matches;
    seen.add(matches[0].join());
    assert.deepEqual(next.mechanics.steps,[`Ring the ${first} bell`,`Strike the ${last} gong`]);
    delete original.mechanics.moves!.find(m=>m.locksUntilBypass)!.locksUntilBypass;
    assert.equal(alternateEvidence(input,original),undefined);
  }
  assert.equal(seen.size,6);
});

test("a musical exchange commits the first note, persists the second-stage lock and requires payment",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const puzzle=compileKeyBank({...seed,device:"echoes"});
  assert.deepEqual(writtenClue(puzzle,"Read the diary at the controls.","Ada"),writtenClue(puzzle,"Read the diary","Ada"));
  assert.equal(writtenClue(puzzle,"Read the diary at the other controls.","Ada"),undefined);
  assert.equal(writtenClue(puzzle,"Read the score and diary for the lost tune's pitch order.","Ada")?.second,"diary");
  draft.preparation.puzzles=[puzzle];
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  assert.equal(puzzlePlanError(puzzle),null);
  const view={areaId:"inn",location:"Hall",witnesses:["a","b"]};
  const hero={name:"Iris",hp:10,playerId:"a"} as Character;
  let memory=emptyMemory();
  const move=(s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
  function play(text:string,commits:boolean) {
    const event=move(text)!;
    assert.equal(commitsChoice(puzzle,event),commits,text);
    const op=puzzle.mechanics.moves![event.moves![0]];
    const quote=preparedPassage(puzzle,event,"Iris") ?? `Iris ${op.attempt} ${event.quote}`;
    const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
    assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],[hero],[text],["a"]),null,text);
    memory=JSON.parse(JSON.stringify(rememberScene(memory,view,quote,update,[],plan)));
  }
  const [first,last]=puzzle.mechanics.steps!;
  const prompt=(question:string,suggestions:string[])=>puzzlePromptError(plan,"inn",memory,[],question,suggestions);
  assert.ok(prompt("Do you want to try “Test the high pitch on the gong” or take a different approach?",[]));
  assert.ok(prompt("What next?",["Test the low bell","Test the middle gong","Test the high gong"]));
  assert.equal(prompt("Which pitch do you want to hear?",["low","middle","high"].map(p=>`Test the ${p} gong`)),undefined);
  assert.equal(prompt("That was a test of the high gong. Which bell will you ring: low, middle or high?",[]),undefined);
  const unrecorded="Iris strikes the bell. The first note hangs in the air, then the bells fall silent. The gongs are ready for the last call.";
  assert.match(checkStoryUpdate({},unrecorded,plan,memory,view,[],[hero],[first],["a"])!,/recorded move/);
  for (const pitch of ["low","middle","high"]) {
    const ring=move(`Ring the ${pitch} bell`)!;
    assert.ok(preparedPassage(puzzle,ring,"Iris"));
    for (const request of [`Strike the ${pitch}-pitch bell to commit the opening call.`,
      `Commit the ${pitch}-pitch bell as the opening call.`,`Try to strike the ${pitch} bell with its clapper.`,
      `Strike the ${pitch} bell firmly with its mallet.`,`Ring the ${pitch} note on the bell.`,`Ring the ${pitch}-note bell.`])
      assert.deepEqual(move(request),ring,request);
    assert.equal(move(`Ring the ${pitch} note on the bell only if safe.`),undefined);
    assert.equal(move(`Ring the ${pitch}-note bell if safe.`),undefined);
    assert.equal(move(`Strike the ${pitch} bell with its mallet and test the gong.`),undefined);
    assert.deepEqual(move(`Say "test" with the ${pitch} pitch and bell.`),move(`Test the ${pitch} bell`));
    assert.deepEqual(move(`Safely test the ${pitch} bell.`),move(`Test the ${pitch} bell`));
    assert.deepEqual(move(`Continue the safe test of the ${pitch} bell.`),move(`Test the ${pitch} bell`));
    assert.deepEqual(move(`Strike the ${pitch} bell while keeping clear of the raised dampers.`),ring);
    assert.equal(move(`Gently strike the ${pitch} bell while keeping clear of the raised dampers.`),undefined);
    assert.deepEqual(move(`Test the ${pitch}-pitch gong without committing a note.`),move(`Test the ${pitch} gong`));
    assert.equal(move(`Strike the ${pitch} bell if safe.`),undefined);
    assert.equal(move(`Strike the ${pitch} bell to commit the last call.`),undefined);
  }
  assert.deepEqual(move("Test the low bell safely."),move("Test the low bell"));
  assert.equal(move("Ring the middle gong."),undefined);
  assert.deepEqual(move('Say "test low bell."'),move("Test the low bell"));
  assert.deepEqual(move('Say “test low bell” to hear the low bell.'),move("Test the low bell"));
  assert.equal(move('Say “test low bell” to hear the high gong.'),undefined);
  for (const request of ['Say "test low bell" to listen safely.',"Carry out the low-bell test.",
    "Test the low bell to listen safely.",'Say “test low bell.” to listen safely.'])
    assert.deepEqual(move(request),move("Test the low bell"),request);
  assert.equal(move('Say "test low bell" to listen safely, then ring it.'),undefined);
  assert.equal(move('Say "test low bell" if the dial is ready.'),undefined);
  assert.equal(move('Say "ring low bell."'),undefined);
  assert.equal(writtenClue(puzzle,"Read the diary beside the instruments.","Iris")?.target,"diary");
  for (const pitch of ["high","low","middle"]) {
    assert.ok(move(`Ring the ${pitch} bell`));
    assert.deepEqual(move(`Ring the bell for the ${pitch} note`),move(`Ring the ${pitch} bell`));
    assert.equal(move(`Ring the bell for the ${pitch} note if safe`),undefined);
    const intent=`Test the ${pitch} gong`;
    const tap=move(intent)!;
    assert.match(preparedPassage(puzzle,tap,"Iris")!,/Iris tests the .* gong/);
    assert.ok(puzzleTransition(puzzle,0,{...tap,steps:[0]},[intent]));
    assert.ok(puzzleTransition(puzzle,0,tap,["Test the low bell"]));
    play(intent,false);
    assert.equal(memory.mechanisms?.length ?? 0,0);
    assert.equal(move(last),undefined);
  }
  const unsafe=structuredClone(plan);
  unsafe.preparation!.puzzles[0].mechanics!.moves!.find(m=>m.action==="Test the high gong")!.locksUntilBypass=true;
  assert.equal(preparedMove(unsafe,"inn","Test the high gong",new Set()),undefined);
  const tune="Play the high, low, then middle notes on the signal instruments.";
  const gentle="Gently strike the middle bell while keeping clear of the raised dampers.";
  const clarify=noteClarification(puzzle,gentle,"Iris")!;
  assert.equal(puzzlePromptError(plan,"inn",memory,[],clarify.question,clarify.suggestions),undefined);
  assert.equal(checkStoryUpdate({outcomes:[{action:0,status:"blocked",quote:clarify.quote}]},
    clarify.quote,plan,memory,view,[],[hero],[gentle],["a"]),null);
  const correction=noteClarification(puzzle,tune,"Iris")!;
  const three="Play the middle note, then the high note, then the low note on the bells and gongs.";
  assert.deepEqual(noteClarification(puzzle,three,"Iris"),correction);
  assert.equal(move(three),undefined);
  assert.equal(noteClarification(puzzle,three.replace("gongs.","gongs and turn the key."),"Iris"),undefined);
  assert.equal(noteClarification(puzzle,"Play the low note, then the high note.","Iris"),undefined);
  assert.deepEqual(noteClarification(puzzle,"Play the signal notes in the order middle, high, low.","Iris"),correction);
  assert.equal(noteClarification(puzzle,"Play the signal notes in the order middle, high, low if safe.","Iris"),undefined);
  assert.equal(move(tune),undefined);
  assert.equal(checkStoryUpdate({outcomes:[{action:0,status:"blocked",quote:correction.quote}]},
    correction.quote,plan,memory,view,[],[hero],[tune],["a"]),null);
  const instrument=first.replace("Ring the ","");
  assert.deepEqual(move(`Play a committed ${instrument} note.`),move(first));
  assert.deepEqual(move(`${first} as the opening note.`),move(first));
  assert.equal(move(`${first} as the final note.`),undefined);
  assert.equal(move(`${first} as the opening note if safe.`),undefined);
  assert.deepEqual(move(`Complete the committed ${instrument} note.`),move(first));
  play(`Play a committed ${instrument} note.`,true);
  const gong=clueDecision(puzzle,1)!;
  assert.deepEqual(gong.suggestions,["Strike the low gong","Strike the middle gong","Strike the high gong","Compare the clues"]);
  assert.equal(prompt(gong.question,gong.suggestions),undefined);
  for(const s of gong.suggestions.slice(0,3)) assert.ok(move(s),s);
  const incomplete=structuredClone(puzzle);
  incomplete.mechanics.moves=incomplete.mechanics.moves!.filter(m=>m.action!==gong.suggestions[1]);
  assert.equal(clueDecision(incomplete,1),undefined);
  assert.deepEqual(move("Ring the middle gong."),move("Strike the middle gong."));
  assert.equal(move("Ring the middle gong if safe."),undefined);
  assert.equal(memory.mechanisms?.[0].completedSteps,1);
  play("Test the high gong",false);
  assert.equal(memory.mechanisms?.[0].setting,first);
  assert.deepEqual(move(`${last.replace("Strike","Continue striking")} firmly for the final call.`),move(last));
  for(const pitch of ["low","middle","high"]){
    const strike=`Strike the ${pitch} gong`;
    const expected=move(strike);
    assert.ok(expected);
    assert.deepEqual(move(`Play the final call on the ${pitch} gong.`),expected);
    assert.deepEqual(move(`${strike} for the second call.`),expected);
    assert.equal(move(`Select the ${pitch} gong for the second call.`),undefined);
    assert.equal(move(`Play the final call on the ${pitch} gong if safe.`),undefined);
    assert.equal(move(`${strike} for the second note.`),undefined);
  }
  assert.equal(move(`Complete the committed ${instrument} note.`),undefined);
  memory=emptyMemory();
  assert.equal(move(`Play a soft test on the ${instrument}.`)?.kind,"test");
  assert.equal(move(`Play a committed ${instrument} note if safe.`),undefined);
  assert.equal(move("Play a committed bell note."),undefined);
  assert.equal(move("Play the high or low bell note."),undefined);
  assert.equal(move("Test the low bell and listen to its response.")?.kind,"test");
  assert.deepEqual(move("Test the middle bell aloud."),move("Test the middle bell."));
  assert.equal(move("Test the low-pitched bell and listen to its response.")?.kind,"test");
  const pitched=(s:string)=>s.replace(/ (bell|gong)$/,"-pitched $1");
  const pitch=(s:string)=>pitched(s).replace("-pitched","-pitch");
  assert.deepEqual(move(`${pitch(first)} firmly.`),move(first));
  assert.deepEqual(move(`${pitch(first)}, then ${pitch(last)}.`),move(`${first}, then ${last}`));
  assert.equal(move("Test the high-pitch bell.")?.kind,"test");
  assert.equal(move(`${pitched(last)} for the final call.`),undefined);
  assert.equal(move(`${pitched(first)} for the final call.`),undefined);
  assert.equal(move(`If safe, ${pitched(first)}.`),undefined);
  assert.equal(move("Test the low bell and then ring it."),undefined);
  assert.equal(move(last),undefined);
  assert.equal(move(`Play the final call on ${last.replace("Strike ","")}.`),undefined);
  const wrongFirst=puzzle.mechanics.moves!.find(m=>m.at===0 && m.locksUntilBypass &&
    puzzle.mechanics.moves!.some(n=>n.at===1 && n.response===m.response))!;
  assert.equal(move(`${first} as the final call`),undefined);
  assert.equal(move(`${wrongFirst.action}, then leave the room`),undefined);
  const calls=(bell:string)=>`${bell.replace("Ring","Play")} first and ${last.replace("Strike ","")} last.`;
  assert.deepEqual(move(calls(first)),move(`${first}, then ${last}`));
  const stopped=move(calls(wrongFirst.action))!;
  assert.deepEqual(stopped.moves,[puzzle.mechanics.moves!.indexOf(wrongFirst)]);
  assert.doesNotMatch(preparedPassage(puzzle,stopped,"Iris")!,/strikes the .*gong/);
  for (const request of [calls(first).replace("Play","Test"),calls(first).replace("last.","last if safe."),
    calls(first).replace("last.","last?"),calls(first).replace("first and","first and test"),
    calls(first).replace(/and .+ last/,"and a gong last")]) assert.equal(move(request),undefined,request);
  assert.equal(checkStoryUpdate({},wrongFirst.response,plan,memory,view,[],[hero],["Listen"],["a"])?.includes("recorded move"),true);
  play(calls(wrongFirst.action),true);
  assert.equal(memory.mechanisms?.[0].locked,true);
  assert.equal(memory.mechanisms?.[0].completedSteps,0);
  memory=emptyMemory();
  const wrong=puzzle.mechanics.moves!.find(m=>m.at===1 && m.locksUntilBypass)!;
  play(`${first}, then ${wrong.action}`,true);
  assert.equal(memory.mechanisms?.[0].locked,true);
  assert.equal(memory.mechanisms?.[0].completedSteps,1);
  memory=emptyMemory();
  play("Test the low bell as an isolated pitch",false);
  play(`${pitched(first)} as the opening call`,true);
  assert.equal(memory.mechanisms?.[0].completedSteps,1);
  const saved=structuredClone(memory);
  play("Test the middle-pitched gong softly.",false);
  assert.equal(memory.mechanisms?.[0].completedSteps,1);
  play(`${pitched(last)} for the final call.`,true);
  assert.equal(memory.mechanisms?.[0].outcome,"solved");
  memory=saved;
  play(`${pitched(wrong.action)} for the final call.`,true);
  assert.equal(memory.mechanisms?.[0].locked,true);
  assert.equal(move(last),undefined);
  assert.equal(move(seed.bypass),undefined);
  const offer=lockedDecision(puzzle,last,"Iris",wrong.action)!;
  play(offer.suggestions[0],true);
  assert.equal(memory.mechanisms?.[0].cost,seed.cost);
  const alarm=compileKeyBank({...seed,device:"echoes",bypass:"Shout the warning",cost:"The sentries hear the warning."});
  plan.preparation!.puzzles=[alarm];
  memory=emptyMemory();
  assert.equal(move("Shout the warning"),undefined);
  const paid=move(`Shout the warning and accept ${alarm.mechanics.bypassCost}`)!;
  assert.equal(preparedPassage(alarm,paid,"Iris"),`Iris shouts the warning. ${alarm.mechanics.bypassCost}`);
});

test("an abbreviated purpose keeps the chosen position and a guarded alternative still needs payment",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const puzzle=compileKeyBank({...seed,device:"keys",reasoning:"testimony",title:"Winter theatre",
    target:"dusk",other:"dawn",third:"noon",purpose:"raise the velvet curtain",result:"The curtain rises.",
    bypass:"Release the counterweight",cost:"The stage goes dark and the ropes snap."});
  draft.preparation.puzzles[0]=puzzle;
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const move=(s:string)=>preparedMove(plan,"inn",s,new Set());
  const intent="Press a key to raise the curtain.";
  const functional="Press the dusk key identified by the two instructions.";
  assert.equal(move(functional),undefined);
  assert.deepEqual(unnamedControl(puzzle,functional)?.positions.map(p=>p.position),positions);
  const reading=writtenClue(puzzle,"Read the plaque and logbook to identify the dusk key.","Iris");
  assert.equal(reading?.finding,puzzle.clues.replace(" Both clues are available without a roll.",""));
  assert.equal(writtenClue(puzzle,"Read the plaque and logbook and press the dusk key.","Iris"),undefined);
  assert.equal(move(intent),undefined);
  assert.deepEqual(unnamedControl(puzzle,intent)?.positions.map(p=>p.position),positions);
  const memory=emptyMemory();
  const view={areaId:"inn",location:"Theatre",witnesses:["a","b"]};
  memory.actions=[{actionId:"press",playerId:"a",intent,status:"attempted",location:view.location,witnesses:view.witnesses}];
  const retry=(text:string,playerId="a",witnesses=view.witnesses)=>{
    const action={text,playerId,actionId:"new"};
    resumeOperation(plan,memory,{...view,witnesses},action);
    return action.actionId;
  };
  assert.equal(retry("Test the left key."),"new");
  assert.equal(retry("Press the left key.","b"),"new");
  assert.equal(retry("Press the left key.","a",["a"]),"new");
  assert.equal(retry("Press the left key."),"press");
  memory.actions[0].intent=functional;
  assert.equal(retry("Continue the attempt to press the dusk key."),"press");
  assert.equal(retry("Press the middle key."),"press");
  assert.equal(retry("Continue the attempt to press the dawn key."),"new");
  memory.actions[0].intent="Press the key Iris identifies as the dusk";
  assert.equal(move(memory.actions[0].intent),undefined);
  assert.equal(retry("Press the right key."),"press");
  memory.actions.push({...memory.actions[0],actionId:"another"});
  assert.equal(retry("Press the left key."),"new");
  for (const side of positions) {
    const press=move(`Press the ${side} key`)!;
    assert.deepEqual(move(`Press the ${side} dusk key to raise the curtain.`),press);
    assert.deepEqual(move(`Make a light test of the ${side} spring key.`),move(`Test the ${side} key`));
    assert.notDeepEqual(press.moves,move(`Test the ${side} key`)?.moves);
    for (const qualifier of ["to raise the gate","if safe","and raise the curtain","to lower the curtain"])
      assert.equal(move(`Press the ${side} key ${qualifier}.`),undefined);
  }
  const attempt="Continue releasing the marked counterweight from a sheltered position, clear of the ropes and stage.";
  assert.ok(isControlRequest(plan,"inn",attempt));
  assert.equal(move(attempt),undefined);
  const offer=bypassDecision(puzzle,attempt,"Iris")!;
  assert.ok(offer.question.includes(puzzle.mechanics.bypassCost));
  assert.equal(move(offer.suggestions[0])?.kind,"bypassed");
  assert.equal(move("Release the counterweight and accept the ropes snap."),undefined);
});

test("naming a consumable and its exact gate offers a price without pouring it",()=>{
  const puzzle=compileKeyBank({...seed,bypass:"Pour the oil into the funnel",
    cost:"The oil is spent and the canal gate opens to the quay."});
  const {blueprint}=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
  blueprint.preparation.puzzles=[puzzle];
  const plan=CampaignPlanSchema.parse({...blueprint,length:"one-off",oneOffHours:1,partyRange:{min:2,max:2},ruleset:RULESET});
  const request="Use the bottle of oil to open the canal gate.";
  assert.ok(isControlRequest(plan,"inn",request));
  assert.equal(preparedMove(plan,"inn",request,new Set()),undefined);
  const offer=bypassDecision(puzzle,request,"Iris")!;
  assert.ok(offer.question.includes(puzzle.mechanics.bypassCost));
  assert.equal(offer.suggestions[0],"Pour the oil into the funnel and accept that the oil is spent and the canal gate opens to the quay.");
  assert.equal(preparedMove(plan,"inn",offer.suggestions[0],new Set())?.kind,"bypassed");
  for(const other of [request.replace("oil","water"),request.replace("canal","garden"),
    "Pour the oil onto the stones.","Use the oil to open the canal gate if safe."])
    assert.equal(bypassDecision(puzzle,other,"Iris"),undefined);
});

test("a spare named in the bypass cost prompts confirmation without authorizing the damage",()=>{
  const puzzle=compileKeyBank({...seed,bypass:"Break the glass rod",cost:"The spare rod is destroyed."});
  const {blueprint}=mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}});
  blueprint.preparation.puzzles=[puzzle];
  const plan=CampaignPlanSchema.parse({...blueprint,length:"one-off",oneOffHours:1,partyRange:{min:2,max:2},ruleset:RULESET});
  const request="Break the spare glass rod to fill the reservoir.";
  assert.equal(preparedMove(plan,"inn",request,new Set()),undefined);
  const offer=bypassDecision(puzzle,request,"Iris")!;
  assert.ok(offer.question.includes(puzzle.mechanics.bypassCost));
  assert.equal(preparedMove(plan,"inn",offer.suggestions[0],new Set())?.kind,"bypassed");
  assert.equal(bypassDecision(puzzle,request.replace("glass","iron"),"Iris"),undefined);
  assert.equal(bypassDecision(puzzle,request.replace("spare","other"),"Iris"),undefined);
});

test("reading another station's logbook cannot produce the local letter's clue",()=>{
  const {plan,from,to,witnesses}=guardedRoute();
  plan.preparation!.puzzles=[compileKeyBank({...seed,areaId:from,sources:"correspondence"}),
    compileKeyBank({...seed,areaId:to,sources:"workshop"})];
  const view={areaId:from,location:"Warehouse Towpath",witnesses};
  const check=(source:string)=>{
    const quote=`Ada opens the ${source} beside the controls and reads about the channels.`;
    return checkStoryUpdate({puzzle:{kind:"clue",index:0,quote}},quote,plan,emptyMemory(),view,[],[],[`Read the ${source} beside the controls.`]);
  };
  assert.match(check("logbook")!,/different station/);
  assert.equal(check("letter"),null);
});

test("no deduction family gives away a fixed answer position",()=>{
  for (const reasoning of ["adjacency","elimination","testimony","sequence","matching","experiment","allocation","traces"] as const) {
    for (const device of ["keys","sockets"] as const) {
      const counts=[0,0,0];
      for (let i=0;i<120;i++) {
        const puzzle=compileKeyBank({...seed,title:`Station ${i}`,reasoning,device});
        assert.equal(puzzlePlanError(puzzle),null);
        const position=positions.findIndex(p=>puzzle.mechanics.steps![0].includes(p));
        assert.ok(position>=0);
        counts[position]++;
      }
      assert.ok(counts.every(n=>n>=20 && n<=60),`${reasoning}: ${counts}`);
    }
  }
});

test("cautious source readings and a later named socket keep their actor and physical state",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,title:"The Ferry Selector",device:"sockets"});
  plan.preparation!.puzzles=[puzzle];
  const view={location:plan.areas.find(a=>a.id==="inn")!.name,areaId:"inn",witnesses:["a","b"]};
  const memory=emptyMemory();
  const party=[{name:"Ada",playerId:"a",hp:10}] as Character[];
  for (const intent of ["Read the brass plaque while keeping clear of the crack.","Read the logbook beside the selector."]) {
    const reading=writtenClue(puzzle,intent,"Ada")!;
    const update={puzzle:{index:0,kind:"clue" as const,quote:reading.finding},
      outcomes:[{action:0,status:"resolved" as const,quote:reading.quote}]};
    assert.equal(checkStoryUpdate(update,reading.quote,plan,memory,view,[],party,[intent],["a"]),null);
    assert.deepEqual(uncoveredActions([{playerId:"a",text:intent}],party,reading.quote,update),[]);
  }
  for (const intent of ["Read the logbook beside the tower.","Read the plaque while keeping clear of the crack and pull the handle."])
    assert.equal(writtenClue(puzzle,intent,"Ada"),undefined);
  const vague="Choose a socket for the peg";
  const examine="Examine the controls";
  const explanation=inspectControls(puzzle,examine,"Ada")!;
  assert.match(explanation,/preview a light on the glass strip/);
  const reminder=inspectControls(puzzle,examine,"Ada",undefined,true)!;
  assert.match(reminder,/position, not the socket’s function/);
  assert.match(reminder,/wrong pull locks/);
  assert.equal(inspectControls(puzzle,examine,"Ada","Place the peg in the right socket",true),explanation);
  const other=structuredClone(puzzle);
  other.mechanics.rule="The light shows the channel's color.";
  assert.equal(inspectControls(other,examine,"Ada",undefined,true),explanation);
  assert.ok(reminder.length<explanation.length);
  assert.equal(checkStoryUpdate({puzzle:{index:0,kind:"clue",quote:reminder},
    outcomes:[{action:0,status:"resolved",quote:reminder}]},reminder,plan,memory,view,[],party,[examine],["a"]),null);
  const observation={puzzle:{index:0,kind:"clue" as const,quote:explanation},
    outcomes:[{action:0,status:"resolved" as const,quote:explanation}]};
  assert.equal(checkStoryUpdate(observation,explanation,plan,memory,view,[],party,[examine],["a"]),null);
  assert.deepEqual(uncoveredActions([{playerId:"a",text:examine}],party,explanation,observation),[]);
  assert.deepEqual(unnamedControl(puzzle,"Place the peg in a socket to preview the glass strip without pulling the handle."),unnamedControl(puzzle,vague));
  for (const side of positions) {
    const request=`Place the peg in the ${side} socket`;
    const preview=preparedMove(plan,"inn",request,new Set())!;
    for (const readout of ["and read the glass strip","and inspect the glass strip's light","and inspect the glass-strip preview","and inspect the glass strip’s preview light",
      "then check its preview","and preview the light","to preview its light on the glass strip","and look at the preview on the glass strip"]) {
      const move=preparedMove(plan,"inn",`${request} ${readout}.`,new Set());
      assert.deepEqual(move,preview);
      assert.equal(commitsChoice(puzzle,move!),false);
    }
    assert.equal(preparedMove(plan,"inn",`${request} and inspect the tower's light.`,new Set()),undefined);
    assert.equal(preparedMove(plan,"inn",`${request} and inspect the glass strip's light if safe.`,new Set()),undefined);
    assert.equal(preparedMove(plan,"inn",`${request} and inspect the glass strip's light and pull the handle.`,new Set()),undefined);
  }
  const inspectFirst="Inspect the mechanism and place the peg in the left socket to preview the glass strip.";
  const inspected=preparedMove(plan,"inn",inspectFirst,new Set())!;
  const combined="Examine the control station and preview the left socket with the peg.";
  assert.deepEqual(preparedMove(plan,"inn",combined,new Set()),inspected);
  assert.equal(preparedMove(plan,"inn",combined.replace("preview","do not preview"),new Set()),undefined);
  assert.equal(inspected.moves?.length,1);
  assert.equal(commitsChoice(puzzle,inspected),false);
  const passage=preparedPassage(puzzle,inspected,"Ada")!;
  assert.match(passage,/Ada examines the mechanism.*Ada places the peg in the left socket/);
  const confirm=(quote:string)=>checkStoryUpdate({puzzle:inspected,outcomes:[{action:0,status:"resolved",quote}]},
    quote,plan,memory,view,[],party,[inspectFirst],["a"]);
  assert.equal(confirm(passage),null);
  assert.ok(confirm(passage.slice(passage.indexOf("Ada places"))));
  assert.equal(preparedMove(plan,"inn",inspectFirst.replace("left ",""),new Set()),undefined);
  assert.equal(preparedMove(plan,"inn",inspectFirst.replace("place","do not place"),new Set()),undefined);
  assert.deepEqual(unnamedControl(puzzle,"Choose a socket and place the peg to preview its setting."),unnamedControl(puzzle,vague));
  assert.deepEqual(preparedMove(plan,"inn","Choose the left socket to preview.",new Set()),
    preparedMove(plan,"inn","Place the peg in the left socket",new Set()));
  for (const side of positions) {
    const expected=preparedMove(plan,"inn",`Place the peg in the ${side} socket`,new Set())!;
    assert.equal(commitsChoice(puzzle,expected),false);
    for (const intent of [`Preview the ${side} socket with the peg.`,`Preview ${side} socket`,
        `Preview the ${seed.target} socket on the ${side}`]) {
      assert.deepEqual(preparedMove(plan,"inn",intent,new Set()),expected);
      const quote=preparedPassage(puzzle,expected,"Ada")!;
      assert.equal(checkStoryUpdate({puzzle:expected,outcomes:[{action:0,status:"resolved",quote}]},
        quote,plan,memory,view,[],party,[intent],["a"]),null);
    }
  }
  for (const intent of ["Preview a socket.","Preview the left socket if safe.","Preview the left socket and pull the handle.",
    "Preview the unknown socket on the left.",`Preview the ${seed.target} socket on the right and pull the handle.`,
    "Preview the left socket with the peg?","Preview the left or right socket."])
    assert.equal(preparedMove(plan,"inn",intent,new Set()),undefined,intent);
  const duplicate=structuredClone(plan);
  duplicate.preparation!.puzzles.push({...puzzle,title:"Other socket board"});
  assert.equal(preparedMove(duplicate,"inn","Preview the left socket with the peg.",new Set([1])),undefined);
  assert.equal(preparedMove(duplicate,"inn",combined,new Set([1])),undefined);
  assert.deepEqual(unnamedControl(puzzle,"Place the peg in a socket to preview the glass strip."),unnamedControl(puzzle,vague));
  assert.equal(preparedMove(plan,"inn",vague,new Set()),undefined);
  memory.actions=[{playerId:"a",actionId:"pending",intent:vague,location:view.location,status:"deferred",witnesses:view.witnesses}];
  const resume=(playerId:string)=>{
    const action={playerId,actionId:"new",text:"Place the peg in the left socket"};
    resumeOperation(plan,memory,view,action);
    return action.actionId;
  };
  assert.equal(resume("b"),"new");
  assert.equal(resume("a"),"pending");
  const left=preparedMove(plan,"inn","Place the peg in the left socket",new Set())!;
  const namedPreview=`Place the peg in the left socket to preview ${puzzle.title} selection.`;
  assert.deepEqual(preparedMove(plan,"inn",namedPreview,new Set()),left);
  assert.equal(preparedMove(plan,"inn",namedPreview.replace(puzzle.title,"an unknown device"),new Set()),undefined);
  plan.preparation!.puzzles.push(structuredClone(puzzle));
  assert.equal(preparedMove(plan,"inn",namedPreview,new Set([plan.preparation!.puzzles.length-1])),undefined);
  plan.preparation!.puzzles.pop();
  const saved=rememberScene(memory,view,left.quote,{puzzle:left},[],plan);
  for (const side of positions) {
    const place=`Move the peg to the ${side} socket`;
    const staged=`${place}, inspect the glass strip, and pull the handle`;
    const run=(s:string)=>preparedMove(plan,"inn",s,new Set());
    const preview=run(`${place} to preview it.`)!;
    assert.deepEqual(preview,run(place));
    assert.equal(commitsChoice(puzzle,preview),false);
    assert.equal(run(`${place} to preview it if safe.`),undefined);
    const chain=run(staged)!;
    assert.deepEqual(chain,run(`${place} then pull the handle`));
    assert.equal(chain.moves?.length,2);
    assert.ok(chain.quote.includes(run(place)!.quote));
    assert.ok(preparedPassage(puzzle,chain,"Ada"));
    assert.equal(run(`${staged} if correct.`),undefined);
    assert.equal(run(staged.replace("glass strip","gauge")),undefined);
    assert.equal(run(staged.replace("and pull","and consider pulling")),undefined);
  }
  for (const label of [seed.target,seed.other,seed.third]) {
    const trial=`Place the peg in the left socket to test the ${label} setting.`;
    const repeat=preparedMove(plan,"inn",trial,new Set(),saved.mechanisms)!;
    assert.equal(repeat.reposition,"keep");
    assert.deepEqual(repeat.moves,left.moves);
    assert.equal(commitsChoice(puzzle,repeat),false);
    assert.equal(preparedMove(plan,"inn",trial.replace("left ",""),new Set()),undefined);
    assert.equal(preparedMove(plan,"inn",trial.replace("setting.","setting and pull the handle if correct."),new Set()),undefined);
  }
  assert.equal(preparedMove(plan,"inn","Place the peg in the left socket to test the unknown setting.",new Set()),undefined);
  const intent="Move the peg to the middle socket and observe the preview.";
  const event=preparedMove(plan,"inn",intent,new Set(),saved.mechanisms)!;
  const reset="Lift the peg to reset it, then place it in the middle socket to preview its light.";
  assert.deepEqual(preparedMove(plan,"inn",reset,new Set(),saved.mechanisms),event);
  assert.equal(preparedMove(plan,"inn",reset,new Set()),undefined);
  assert.equal(preparedMove(plan,"inn",reset.replace("light.","light and pull the handle."),new Set(),saved.mechanisms),undefined);
  assert.deepEqual(preparedMove(plan,"inn","Place the peg in the middle socket to preview the glass strip.",new Set(),saved.mechanisms),event);
  const unknown="Place the peg in the middle socket to preview the tower display.";
  assert.equal(preparedMove(plan,"inn",unknown,new Set(),saved.mechanisms),undefined);
  const invented="Ada places the peg in the middle socket. A light appears.";
  assert.match(checkStoryUpdate({outcomes:[{action:0,status:"resolved",quote:invented}]},invented,
    plan,saved,view,[],party,[unknown],["a"])!,/recorded move/);
  const quote=preparedPassage(puzzle,event,"Ada")!;
  assert.match(quote,/lifts the peg.*places the peg in the middle socket/);
  const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
  assert.equal(checkStoryUpdate(update,quote,plan,saved,view,[],party,[intent],["a"]),null);
  assert.equal(commitsChoice(puzzle,event),false);
  assert.equal(preparedMove(plan,"inn",intent.replace("preview","door"),new Set(),saved.mechanisms),undefined);
});

test("socket selections survive reload and a wrong demonstration cannot borrow the winning response",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const puzzle=compileKeyBank({...seed,device:"sockets",reasoning:"allocation"},true);
  puzzle.mechanics.rule="Lift the peg to start over. The handle runs the selected circuit.";
  assert.equal(puzzlePlanError(puzzle),null);
  draft.preparation.puzzles[0]=puzzle;
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const view={location:"Inn",areaId:"inn",witnesses:["a"]};
  let memory=emptyMemory();
  const move=(s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
  const play=(s:string)=>{
    const event=move(s)!;
    assert.ok(event,s);
    const text=preparedPassage(puzzle,event,"Ada")!;
    assert.ok(text,s);
    const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote:text}]};
    assert.equal(checkStoryUpdate(update,text,plan,memory,view,[],[{name:"Ada",hp:10,playerId:"a"}] as Character[],[s],["a"]),null,s);
    memory=JSON.parse(JSON.stringify(rememberScene(memory,view,text,update,[],plan)));
    return event;
  };
  const right=puzzle.mechanics.steps![0];
  const wrong=positions.find(s=>!right.includes(s))!;
  assert.equal(move("Pull the handle"),undefined);
  const commit="Pull the handle to commit the current setting.";
  const inPlace="Pull the handle with the peg where it is.";
  assert.equal(move(inPlace),undefined);
  assert.equal(move(commit),undefined);
  play(`${right} to preview the light.`);
  const linked=structuredClone(plan);
  const producer=compileKeyBank({...seed,device:"keys"},true);
  producer.mechanics.proof!.result="A fresh casting forms on the table.";
  for (const m of producer.mechanics.moves!) if (m.effect==="bypass") m.response="The casting forms, but the mold breaks.";
  const target=linked.preparation!.puzzles[0].mechanics!;
  target.proof!.result="The casting becomes a polished seal.";
  target.orientation="To finish the casting, choose a socket.";
  linked.preparation!.puzzles=[linked.preparation!.puzzles[0],producer];
  linked.oneOffRoute=[{kind:"puzzle",index:1},{kind:"puzzle",index:0}];
  const pull="Pull the handle";
  const blockedInput=()=>inputDecision(linked,"inn",pull,"Ada",new Set(),new Set(),memory.mechanisms);
  const stop=blockedInput()!;
  assert.match(stop.quote,/no casting/);
  assert.deepEqual(stop.suggestions,["Press the left key","Press the middle key","Press the right key"]);
  linked.preparation!.puzzles[0].title="The Foundry Finisher";
  linked.preparation!.puzzles[0].setup+=" The finisher has one handle.";
  for(const request of ["Pull the handle to commit the peg’s selection.","Pull the finisher handle once.",
      "Pull the finisher handle to commit the peg’s current selection."]) {
    assert.match(inputDecision(linked,"inn",request,"Ada",new Set(),new Set(),memory.mechanisms)!.quote,/no casting/);
    assert.equal(preparedMove(linked,"inn",request,new Set([1]),memory.mechanisms)?.kind,"solved");
  }
  for(const request of ["Pull the unknown handle once","Pull the handle twice","Pull the handle once if safe"])
    assert.equal(preparedMove(linked,"inn",request,new Set([1]),memory.mechanisms),undefined);
  assert.equal(preparedMove(linked,"inn",pull,new Set(),memory.mechanisms),undefined);
  assert.equal(preparedMove(linked,"inn",pull,new Set([1]),memory.mechanisms)?.kind,"solved");
  assert.ok(preparedMove(linked,"inn","Lift the peg",new Set(),memory.mechanisms));
  assert.deepEqual(move("Pull the handle to commit."),move(commit));
  assert.deepEqual(move(inPlace),move(commit));
  assert.equal(move("Pull the handle with the peg where it is if safe."),undefined);
  assert.deepEqual(move("Lift the peg to reset it."),move("Lift the peg"));
  assert.equal(move(`Pull the handle to commit the ${wrong} socket.`),undefined);
  assert.ok(puzzlePromptError(plan,"inn",memory,[],"What next?",[`Pull the handle with the peg in the ${right.split(" ")[5]} socket`]));
  assert.equal(puzzlePromptError(plan,"inn",memory,[],"What next?",["Pull the handle","Lift the peg"]),undefined);
  const repeated=play(`${right} to preview the intake light.`);
  assert.match(preparedPassage(puzzle,repeated,"Ada")!,/peg already seated.*stays lit/);
  const again=socketDecision(puzzle,right,true)!;
  assert.notEqual(again.question,socketDecision(puzzle,right)!.question);
  assert.equal(puzzlePromptError(plan,"inn",memory,[],again.question,again.suggestions),undefined);
  assert.ok(puzzleTransition(puzzle,0,{...repeated},[right]));
  assert.equal(move("Place the peg to preview the intake light."),undefined);
  assert.equal(move(`${right} to preview the unknown light.`),undefined);
  assert.equal(move(`Pull the handle to commit the ${wrong} setting.`),undefined);
  assert.equal(move(`Pull the handle to commit the peg in the ${wrong} socket.`),undefined);
  play(`Move the peg to the ${wrong} socket to preview the intake light.`);
  assert.deepEqual(blockedInput(),stop);
  assert.equal(socketPreview(puzzle,memory.mechanisms![0].setting)?.position,wrong);
  assert.deepEqual(move(inPlace),move(commit));
  assert.deepEqual(move(`Pull the handle to commit the peg in the ${wrong} socket.`),move(commit));
  assert.deepEqual(move(`Pull the handle to commit the ${wrong} socket.`),move(commit));
  const chain=move(`${right}, then pull the handle.`)!;
  assert.match(preparedPassage(puzzle,chain,"Ada")!,/^Ada lifts the peg free\. Ada places .*then pulls the handle/);
  assert.equal(play(commit).kind,"test");
  play("Lift the peg");
  assert.equal(move("Pull the handle"),undefined);
  play(right);
  assert.equal(play(commit).quote,seed.result);
  assert.equal(memory.mechanisms![0].setting,right);
  assert.ok(checkStoryUpdate({},"Ada sees the green line fade as the peg is removed.",plan,memory,view,[0]));
});

test("a shortened device name commits the saved position and prose alone cannot invent a lock",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,title:"The Water Selector",device:"sockets"});
  plan.preparation!.puzzles=[puzzle];
  const view={areaId:"inn",location:"Inn",witnesses:["a","b"]};
  const placement=preparedMove(plan,"inn",puzzle.mechanics.steps![0],new Set())!;
  const memory=rememberScene(emptyMemory(),view,placement.quote,{puzzle:placement},[],plan);
  const pull="Pull the selector handle.";
  const move=(s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
  assert.equal(move(pull)?.kind,"solved");
  assert.equal(move("Pull the other selector handle."),undefined);
  assert.equal(move("Pull the selector handle if safe."),undefined);
  const falseLock="Ben pulls the selector handle, and the board locks with a hard click.";
  assert.match(checkStoryUpdate({},falseLock,plan,memory,view,[])!,/recorded wrong pull/);
  assert.equal(checkStoryUpdate({},"The board locks if you pull at the wrong position.",plan,memory,view,[]),null);
  const hero={name:"Ben",hp:10,playerId:"b"} as Character;
  const event=move(pull)!;
  const quote=preparedPassage(puzzle,event,"Ben")!;
  assert.equal(checkStoryUpdate({puzzle:event,outcomes:[{action:0,status:"resolved",quote}]},
    quote,plan,memory,view,[],[hero],[pull],["b"]),null);
});

test("a paid fallback after a wrong closing note preserves the full price and the actor",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const view={areaId:"inn",location:"Inn",witnesses:["a","b"]};
  const cost="The frame splinters, and the players lose a treasured instrument.";
  for (const [action,active] of [["Force the case","forces the case"],["Pry open the cover","pries open the cover"]]) {
    const puzzle=compileKeyBank({...seed,device:"echoes",bypass:action,cost});
    plan.preparation!.puzzles=[puzzle];
    const memory=emptyMemory();
    const wrong=puzzle.mechanics.moves!.find(m=>m.at===1 && m.locksUntilBypass)!;
    memory.mechanisms=[{index:0,completedSteps:1,locked:true,setting:wrong.action,progress:wrong.response}];
    const intent=`${action} and accept ${cost}`;
    const event=preparedMove(plan,"inn",intent,new Set(),memory.mechanisms)!;
    const quote=preparedPassage(puzzle,event,"Ben")!;
    assert.equal(quote,`Ben ${active}. ${cost}`);
    const hero={name:"Ben",hp:10,playerId:"b"} as Character;
    const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
    assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],[hero],[intent],["b"]),null);
    assert.equal(rememberScene(memory,view,quote,update,[],plan).mechanisms![0].cost,cost);
    assert.equal(preparedMove(plan,"inn",`${action} and accept The frame splinters.`,new Set(),memory.mechanisms),undefined);
  }
});

test("a proposed mapping is not an instruction to choose or move the peg",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,device:"sockets"});
  plan.preparation!.puzzles=[puzzle,compileKeyBank({...seed,device:"echoes"})];
  const intent="Place the vent in the right socket and the intake in the middle socket.";
  const answer=socketClarification(puzzle,intent,"Ada")!;
  const pegs="Place the vent peg in the right socket and the intake peg in the middle socket.";
  assert.deepEqual(socketClarification(puzzle,pegs,"Ada"),answer);
  const party=[{name:"Ada",hp:10,playerId:"a"}] as Character[];
  const view={areaId:"inn",location:"Inn",witnesses:["a"]};
  const update={outcomes:[{action:0,status:"blocked" as const,quote:answer.quote}]};
  assert.equal(preparedMove(plan,"inn",intent,new Set()),undefined);
  assert.equal(checkStoryUpdate(update,answer.quote,plan,emptyMemory(),view,[],party,[intent],["a"]),null);
  assert.equal(checkStoryUpdate(update,answer.quote,plan,emptyMemory(),view,[],party,[pegs],["a"]),null);
  assert.deepEqual(uncoveredActions([{playerId:"a",text:intent}],party,answer.quote,update),[]);
  assert.equal(puzzlePromptError(plan,"inn",emptyMemory(),[],answer.question,answer.suggestions),undefined);
  assert.doesNotMatch(answer.quote,/middle|right|left|correct/);
  for (const request of [intent.replace("vent","other"),intent.replace("vent","peg"),intent.replace("."," and pull the handle.")])
    assert.equal(socketClarification(puzzle,request,"Ada"),undefined);
});

test("the paid backup may include the whole ordinary result exactly once",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const result="The hatch opens to the dock.";
  const cost="The hatch opens to the dock and the spare line snaps.";
  const puzzle=compileKeyBank({...seed,device:"keys",result,cost,bypass:"Pull the spare line"});
  plan.preparation!.puzzles=[puzzle];
  const view={location:"Inn",areaId:"inn",witnesses:["a"]};
  const hero={name:"Ada",hp:10,playerId:"a"} as Character;
  const memory=emptyMemory();
  memory.mechanisms=[{index:0,locked:true,completedSteps:0,witnesses:["a"],
    progress:puzzle.mechanics.moves!.find(m=>m.locksUntilBypass)!.response}];
  const intent=`Pull the spare line and accept ${cost}`;
  const event=preparedMove(plan,"inn",intent,new Set(),memory.mechanisms)!;
  const quote=preparedPassage(puzzle,event,"Ada")!;
  const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
  const check=(text:string,request=intent)=>checkStoryUpdate(update,text,plan,memory,view,[],[hero],[request],["a"]);
  assert.equal(check(quote),null);
  assert.match(check(`${quote} ${result}`)!,/recorded move/);
  assert.ok(check(quote,"Examine the spare line"));
  assert.match(checkStoryUpdate({},quote,plan,memory,view,[])!,/recorded move/);
});

test("a shared opening does not imply a paid bypass or a pending effect",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank({...seed,device:"sockets",result:"The shutter opens quietly.",
    cost:"The shutter opens with a crash, alerting the guards."});
  plan.preparation!.puzzles=[puzzle];
  const view={location:"Inn",areaId:"inn",witnesses:["a"]};
  const hero={name:"Ada",hp:10,playerId:"a"} as Character;
  const intent=puzzle.mechanics.steps!.join(", then ");
  const event=preparedMove(plan,"inn",intent,new Set())!;
  const quote=preparedPassage(puzzle,event,"Ada")!;
  const memory=emptyMemory();
  const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
  assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],[hero],[intent],["a"]),null);
  assert.match(checkStoryUpdate({}, "The shutter opens.",plan,memory,view,[])!,/recorded move/);
  const climax=plan.mainStory.climax!;
  plan.encounters[climax.encounterIndex].areaId="inn";
  const warning={text:"The shutter opens with a snap. {count} sentries raise their shields.",
    question:"How do you respond?",confront:"Face the sentries",inspect:"Read the sign"};
  climax.requiredBattle={identities:["sentries"],afterPuzzle:0,warning,
    opposition:"The sentries hold the door.",leverage:"The steps are narrow.",escalation:"They advance."};
  plan.areas.find(a=>a.id==="inn")!.observations=[{kind:"read",commands:[warning.inspect],subjects:["sign"],
    finding:"The sign lists the hours.",question:"What do you inspect next?",suggestions:["Look around"]}];
  const intro=()=>battleWarning(plan,"inn",0,2)!.warning;
  assert.match(intro(),/^\d+ sentries/);
  const check=(line:string)=>checkStoryUpdate(update,`${quote}\n\n${line}`,plan,memory,view,[],[hero],[intent],["a"]);
  assert.equal(check(intro()),null);
  assert.match(check(`The shutter opens with a snap. ${intro()}`)!,/recorded move/);
  warning.text="The gate opens. {count} sentries raise their shields.";
  assert.match(intro(),/^The gate opens/);
  warning.text="The shutter opens and {count} sentries raise their shields.";
  const advance=puzzle.mechanics.moves!.find(m=>m.effect==="advance" && m.at===1)!;
  advance.response="The console opens its shutter and a lamp glows.";
  assert.match(intro(),/^\d+ sentries/);
  advance.response="The console opens its hatch.";
  assert.match(intro(),/^The shutter opens and/);
  advance.response="The shutter opens quietly.";
  const wait="Ada waits. The trigger never occurs.";
  assert.match(checkStoryUpdate({outcomes:[{action:0,status:"pending-effect",quote:wait}]},wait,
    plan,memory,view,[],[hero],["Wait for an attack."],["a"])!,/paid bypass/);
});

test("only committing a wrong preview locks a new board, including across seats and reloads",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const puzzle=compileKeyBank({...seed,title:"The Water Peg",device:"sockets",reasoning:"allocation"});
  draft.preparation.puzzles[0]=puzzle;
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const right=puzzle.mechanics.steps![0];
  const wrong=`Place the peg in the ${positions.find(s=>!right.includes(s))} socket`;
  for (const combined of [true,false]) {
    const view={location:"Inn",areaId:"inn",witnesses:["a"]};
    let memory=emptyMemory();
    const move=(s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
    const play=(s:string)=>{
      const event=move(s)!;
      const text=preparedPassage(puzzle,event,"Ada")!;
      const update={puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote:text}]};
      assert.equal(checkStoryUpdate(update,text,plan,memory,view,[],[{name:"Ada",hp:10,playerId:"a"}] as Character[],[s],["a"]),null);
      memory=JSON.parse(JSON.stringify(rememberScene(memory,view,text,update,[],plan)));
      return commitsChoice(puzzle,event);
    };
    const replace=(side:string)=>`Lift the peg and place it in the ${side} socket to preview its light without pulling the handle.`;
    assert.equal(move(replace("right")),undefined);
    const pull="Pull the handle with the peg in its current position.";
    assert.equal(move(pull),undefined);
    assert.equal(play(wrong),false);
    assert.deepEqual(move(pull),move("Pull the handle"));
    assert.equal(move(pull)?.kind,"test");
    assert.match(move(pull)!.quote,/inside the (?:left|middle|right) socket/);
    assert.doesNotMatch(move(pull)!.quote,/channel/);
    for (const side of positions) {
      assert.equal(play(replace(side)),false);
      assert.equal(socketPreview(puzzle,memory.mechanisms![0].setting)?.position,side);
    }
    assert.equal(move(replace("right").replace("without pulling","and pull")),undefined);
    assert.equal(play(wrong),false);
    const original={text:"Pull the handle",playerId:"a",actionId:"pending"};
    trackActions(memory,view.location,{actions:[original],party:true,results:[]},
      [{action:0,status:"deferred",quote:"Ada waits."}],undefined,false,false,view.witnesses);
    const retry=()=>{
      const action={...original,actionId:"fresh",text:"Continue pulling the handle"};
      resumeOperation(plan,memory,view,action);
      return action.actionId;
    };
    assert.equal(retry(),"pending");
    assert.equal(move("Give the handle a pull if safe."),undefined);
    assert.equal(move("I might give the handle a pull."),undefined);
    assert.equal(move("Give the handle a gentle pull."),undefined);
    assert.equal(move("Give the handle a pull and lift the peg."),undefined);
    assert.deepEqual(move("I'll give the handle a pull."),move("Pull the handle"));
    assert.equal(play("Lift the peg"),false);
    assert.equal(retry(),"fresh");
    assert.equal(play(right),false);
    assert.deepEqual(move(`Try to ${pull.toLowerCase()}`),move("Pull the handle"));
    assert.deepEqual(move(`Pull the water board handle with the peg in the ${right.split(" ")[5]} socket.`),move("Pull the handle"));
    assert.equal(move(`Pull the water board handle with the peg in the ${wrong.split(" ")[5]} socket.`),undefined);
    assert.equal(move("Pull the other board handle with the peg in its current position."),undefined);
    assert.equal(retry(),"fresh");
    assert.equal(play("Lift the peg"),false);
    if (!combined) assert.equal(play(wrong),false);
    assert.equal(play(combined ? `${wrong} and pull the handle` : "Pull the handle"),true);
    assert.equal(memory.mechanisms![0].locked,true);
    assert.equal(move(replace("left")),undefined);
    assert.equal(move("Lift the peg"),undefined);
    assert.equal(move(right),undefined);
    const backup=lockedDecision(puzzle,"Pull the handle","Ben",undefined,true)!;
    assert.equal(move(backup.suggestions[0])?.kind,"bypassed");
  }
});

test("inspection immediately after a solve recalls the witnessed result without operating the device again",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const puzzle=compileKeyBank(seed);
  plan.preparation!.puzzles=[puzzle];
  const view={areaId:"inn",location:plan.areas.find(a=>a.id==="inn")!.name,witnesses:["a","b"]};
  const event=preparedMove(plan,"inn",puzzle.mechanics.steps![0],new Set())!;
  const memory=rememberScene(emptyMemory(),view,preparedPassage(puzzle,event,"Ben")!,{puzzle:event},[],plan);
  const inspect=(seats:string[])=>preparedObservation(plan,"inn",memory,"Inspect the result","Ada","new",seats);
  const observed=inspect(view.witnesses)!;
  assert.ok(observed.text.includes(seed.result));
  assert.equal(checkStoryUpdate(observed.prompt.story,observed.text,plan,memory,view,[0],
    [{name:"Ada",hp:10,playerId:"a"}] as Character[],["Inspect the result"],["a"]),null);
  assert.equal(inspect(["a","c"]),undefined);
  memory.mechanisms![0].progress=`A preview shines. ${seed.result}`;
  memory.scenes[0].recent=[seed.result];
  assert.equal(inspect(view.witnesses)?.text,observed.text);
  memory.scenes[0].recent.push("A different incident has just occurred.");
  assert.equal(inspect(view.witnesses),undefined);
  const paid=preparedMove(plan,"inn",`${seed.bypass} and accept ${seed.cost}`,new Set())!;
  const receipt=rememberScene(emptyMemory(),view,preparedPassage(puzzle,paid,"Ben")!,{puzzle:paid},[],plan);
  receipt.actions=[{actionId:"prior",playerId:"b",intent:"Read the note",status:"deferred",location:view.location,witnesses:view.witnesses}];
  const recall=preparedObservation(plan,"inn",receipt,"Inspect the result","Ada","new",view.witnesses)!;
  assert.ok(recall.text.includes(seed.cost));
  assert.ok(!recall.text.includes(seed.result));
  assert.equal(checkStoryUpdate(recall.prompt.story,recall.text,plan,receipt,view,[0],
    [{name:"Ada",hp:10,playerId:"a"}] as Character[],["Inspect the result"],["a"]),null);
});

test("shuffling positions keeps testimony about truth distinct from the right-hand position",()=>{
  const answers=new Set<string>();
  for(let i=0;i<40;i++) {
    const puzzle=compileKeyBank({...seed,title:`Crossing ${i}`,device:"crossing",reasoning:"testimony"});
    assert.match(puzzle.clues,/exactly one keeper told the truth/);
    assert.equal(puzzle.mechanics.proof!.evidence,puzzle.clues);
    answers.add(puzzle.mechanics.steps![0]);
  }
  assert.equal(answers.size,3);
});

test("compiled banks survive rewritten instructions and a different audience after a wrong pin",()=>{
  const draft = mockScenario({length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}}).blueprint;
  for (const reasoning of ["adjacency","elimination","testimony","sequence","matching","experiment","allocation","traces"] as const) {
    const puzzle = compileKeyBank({...seed,reasoning});
    puzzle.mechanics.rule = "Pressing a wrong key fully locks every key and pin until bypass.";
    assert.equal(puzzlePlanError(puzzle),null,reasoning);
    draft.preparation.puzzles[0] = puzzle;
    const plan = CampaignPlanSchema.parse({...draft,length:"one-off",oneOffHours:1,partyRange:{min:2,max:2},ruleset:RULESET});
    const side = positions[puzzle.mechanics.keyBank!.circuits.indexOf(seed.target)];
    const intent = `Press the ${side} pin with a stick`;
    const solve = preparedMove(plan,"inn",intent,new Set())!;
    assert.equal(solve.kind,"solved");
    assert.equal(preparedMove(plan,"inn",`Fully depress the ${side} pin`,new Set())?.kind,"solved");
    assert.equal(preparedMove(plan,"inn",`Fully depress the ${side} pin if safe`,new Set()),undefined);
    assert.equal(preparedMove(plan,"inn",`Lightly depress the ${side} pin`,new Set()),undefined);
    assert.equal(preparedPassage(puzzle,solve,"Ada"),`Ada presses the ${side} pin with a stick. ${seed.result}`);
    const wrong = preparedMove(plan,"inn",`Press the ${positions.find(s=>s!==side)} pin`,new Set())!;
    assert.equal(wrong.kind,"test");
    const saved = JSON.parse(JSON.stringify(rememberScene(emptyMemory(),{location:"Inn",areaId:"inn",witnesses:["a"]},
      wrong.quote,{puzzle:wrong},[],plan)));
    assert.equal(saved.mechanisms[0].locked,true);
    delete saved.mechanisms[0].setting;
    assert.equal(preparedMove(plan,"inn",intent,new Set(),saved.mechanisms),undefined);
    assert.equal(preparedMove(plan,"inn",seed.bypass,new Set(),saved.mechanisms),undefined);
    assert.equal(preparedMove(plan,"inn",`${seed.bypass} and accept ${seed.cost}`,new Set(),saved.mechanisms)?.kind,"bypassed");
  }
});

test("a spoken compound bypass needs both losses and a present commitment",()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft=mockScenario(brief).blueprint;
  const cost="Some stored salt water spills into the sea and floods the alcove.";
  const puzzle=compileKeyBank({...seed,bypass:"Open the manual bypass",cost});
  draft.preparation.puzzles[0]=puzzle;
  const plan=CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const move=(text:string)=>preparedMove(plan,"inn",text,new Set());
  for (const phrase of ["the flooded alcove","the saltwater spill","the saltwater spill but not the flooded alcove",
    "the saltwater spill and flooded alcove if Ben approves"])
    assert.equal(move(`Open the manual bypass and accept ${phrase}`),undefined);
  const event=move("Open the manual bypass fully, accepting the saltwater spill and flooded alcove.")!;
  assert.equal(event.kind,"bypassed");
  assert.equal(preparedPassage(puzzle,event,"Ada"),`Ada opens the manual bypass. ${cost}`);
});

test("a listener can identify the key from the two actual readings and neither reading alone",()=>{
  const layouts = new Set<string>();
  for (let i=0;i<120;i++) {
    const puzzle = compileKeyBank({...seed,title:`Pump ${i}`});
    const plaque = writtenClue(puzzle,"Read the plaque.","Ada")!.finding;
    const book = writtenClue(puzzle,"Read the logbook.","Ada")!.finding;
    const [,first,second] = plaque.match(/the (\w+) key is immediately to the left of the (\w+) key/)!;
    const [,remaining,end] = book.match(/the (\w+) key is not on the (\w+) end/)!;
    const circuits = [seed.target,seed.other,seed.third];
    const possible = circuits.flatMap(x=>circuits.flatMap(y=>circuits.map(z=>[x,y,z]))).filter(row=>new Set(row).size===3);
    const left = possible.filter(row=>row.join(" ").includes(`${first} ${second}`));
    const right = possible.filter(row=>row[positions.indexOf(end)]!==remaining);
    for (const choices of [left,right]) assert.ok(new Set(choices.map(row=>row.indexOf(seed.target))).size>1);
    const solutions = left.filter(row=>right.includes(row));
    assert.equal(solutions.length,1);
    layouts.add(solutions[0].join(" "));
    assert.deepEqual(puzzle.mechanics.steps,[`Press the ${positions[solutions[0].indexOf(seed.target)]} key`]);
    assert.equal(puzzlePlanError(puzzle),null);
  }
  assert.equal(layouts.size,6);
  assert.ok(!keyBankDraft.safeParse({...seed,other:seed.target}).success);
});

test("reversible tests, near miss, paid bypass and final press use the normal saved move protocol",()=>{
  const brief = {length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft = mockScenario(brief).blueprint;
  const puzzle = compileKeyBank(seed);
  draft.preparation.puzzles[0] = puzzle;
  const plan = CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const view = {location:"Inn",areaId:"inn",witnesses:["a"]};
  const party = [{name:"Ada",hp:10,playerId:"a"}] as Character[];
  let memory = emptyMemory();
  const read = "Read the brass plaque and the logbook aloud.";
  const pair = writtenClue(puzzle,read,"Ada")!;
  const notes = {puzzle:{index:0,kind:"clue" as const,quote:pair.finding},outcomes:[{action:0,status:"resolved" as const,quote:pair.quote}]};
  assert.equal(checkStoryUpdate(notes,pair.quote,plan,memory,view,[],party,[read],["a"]),null);
  memory = rememberScene(memory,view,pair.quote,notes,[],plan);
  const history = [{role:"assistant" as const,narration:[pair.quote]}];
  assert.equal(heardPuzzleFacts(plan,0,memory,view,history).length,2);
  const joined=structuredClone(memory);
  const line=`Ada reads the instructions. ${pair.finding.replace(". The ","; the ")}`;
  joined.puzzles[0].clues=[line];
  const heard=(text:string)=>heardPuzzleFacts(plan,0,joined,view,[{role:"assistant",narration:[text]}]);
  assert.deepEqual(heard(line),heardPuzzleFacts(plan,0,memory,view,history));
  assert.deepEqual(heard(line.replace("; the ","; perhaps the ")),[]);
  const extended=`${line} A breeze stirs the paper.`;
  joined.puzzles[0].clues=[extended];
  assert.equal(heard(extended).length,2);
  assert.deepEqual(heard(line),[]);
  const disputed=`${line} But both statements are false.`;
  joined.puzzles[0].clues=[disputed];
  assert.deepEqual(heard(disputed),[]);
  joined.puzzles[0].clues=[line];
  assert.deepEqual(heardPuzzleFacts(plan,0,joined,view,[{role:"assistant",privateTo:["a"],narration:[line]}]),[]);
  joined.puzzles[0].clues=[line.replace("; the ","; perhaps the ")];
  assert.deepEqual(heard(line),[]);
  const written=structuredClone(memory);
  const facts=heardPuzzleFacts(plan,0,memory,view,history);
  assert.deepEqual(heardPuzzleFacts(plan,0,memory,{...view,witnesses:["a","b"]},history),facts);
  const offstage=structuredClone(memory);
  offstage.puzzles[0].witnesses=[];
  assert.deepEqual(heardPuzzleFacts(plan,0,offstage,view,history),[]);
  const survey=`At the first, ${facts.map(f=>f.replace(/^The /,"a ").slice(0,-1)).join(", ")}, and instructions say the release breaks the seal.`;
  joined.puzzles[0].clues=[survey];
  assert.deepEqual(heard(survey),facts);
  for (const changed of [survey.replace("first","second"),survey.replace(" says "," says perhaps ")]) {
    joined.puzzles[0].clues=[changed];
    assert.deepEqual(heard(changed),[]);
  }
  const readings=facts.map(f=>f.replace(/^The (.+?) says (.+)$/,"Ada reads the $1 beside the controls: “$2”"));
  written.puzzles[0].clues=readings;
  const transcript=[{role:"assistant" as const,narration:readings}];
  assert.deepEqual(heardPuzzleFacts(plan,0,written,view,transcript),facts);
  assert.equal(puzzleLead(plan,0,written,view),undefined);
  assert.deepEqual(heardPuzzleFacts(plan,0,written,view,[{...transcript[0],privateTo:["a"]}]),[]);
  written.puzzles[0].clues=[readings[0].replace(": “",": “Perhaps "),readings[1]];
  assert.deepEqual(heardPuzzleFacts(plan,0,written,view,transcript),[facts[1]]);
  assert.equal(puzzleLead(plan,0,written,view)?.suggestion,"Read the plaque");
  const vagueLight="Test the left key's light";
  const clarify=keyClarification(puzzle,vagueLight,"Ada")!;
  assert.equal(puzzlePromptError(plan,"inn",memory,[],clarify.question,clarify.suggestions),undefined);
  assert.match(puzzleQuestion(puzzle)!,/left, middle or right/);
  assert.equal(checkStoryUpdate({outcomes:[{action:0,status:"blocked",quote:clarify.quote}]},clarify.quote,
    plan,memory,view,[],party,[vagueLight],["a"]),null);
  assert.equal(keyClarification(puzzle,`${vagueLight} and press it`,"Ada"),undefined);
  assert.equal(writtenClue(puzzle,"Read the plaque and logbook then press the left key.","Ada"),undefined);
  const move = (s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
  const answer = puzzle.mechanics.steps![0];
  const position = answer.split(" ")[2];
  assert.equal(move(`Fully press the ${position} spring key.`)?.kind,"solved");
  const bank=plan.preparation!.puzzles[0].mechanics!;
  const orientation=bank.orientation;
  bank.orientation="To prepare a wax impression of the seal, press the reed key.";
  for (const side of ["left","middle","right"]) {
    assert.deepEqual(move(`Fully press the ${side} key to prepare a wax impression.`),move(`Press the ${side} key.`));
    assert.equal(move(`Fully press the ${side} key to prepare a wax impression of another seal.`),undefined);
    assert.equal(move(`Fully press the ${side} key to prepare a wax impression and pull the lever.`),undefined);
  }
  bank.orientation=orientation;
  for (const side of ["left","middle","right"]) {
    assert.deepEqual(move(`Fully depress the ${side} key.`),move(`Press the ${side} key`));
    for (const verb of ["press","test"]) {
      const request=`${verb} ${side}`;
      const event=move(request)!;
      assert.deepEqual(event,move(`${request} key`));
      const attempt=puzzle.mechanics.moves![event.moves![0]].attempt;
      const quote=preparedPassage(puzzle,event,"Ada") ?? `Ada ${attempt} ${event.quote}`;
      assert.equal(checkStoryUpdate({puzzle:event,outcomes:[{action:0,status:"resolved",quote}]},
        quote,plan,memory,view,[],party,[request],["a"]),null);
    }
  }
  plan.preparation!.puzzles.push(structuredClone(puzzle));
  assert.equal(preparedMove(plan,"inn","press middle",new Set([1])),undefined);
  plan.preparation!.puzzles.pop();
  const sweep="Lightly test each key and observe which pin moves.";
  const tests=move(sweep)!;
  const trace="Lightly test each key and trace its spring to identify the intake pin.";
  assert.deepEqual(move(trace),tests);
  assert.equal(move(trace.replace("intake","unlisted")),undefined);
  const quote=preparedPassage(puzzle,tests,"Ada")!;
  assert.ok(quote);
  const update={puzzle:tests,outcomes:[{action:0,status:"resolved" as const,quote}]};
  assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],party,[sweep],["a"]),null);
  assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],party,[trace],["a"]),null);
  const after=rememberScene(memory,view,quote,update,[],plan);
  assert.equal(after.mechanisms?.[0]?.setting,undefined);
  assert.ok(after.puzzles[0].attempts.includes(tests.quote));
  assert.ok(checkStoryUpdate(update,quote,plan,memory,view,[],party,["Test the left key"],["a"]));
  assert.equal(move("Test each key then fully depress the left key."),undefined);
  assert.equal(preparedMove(plan,"inn",sweep,new Set(),[{index:0,locked:true}]),undefined);
  for (const request of ["Lightly select the left spring key to inspect its response.","Press the left spring key lightly.","Lightly test the left key."]) {
    assert.deepEqual(move(request),move("Test the left key"),request);
  }
  assert.equal(move("Lightly select the left spring key then press it."),undefined);
  for (const side of ["left","middle","right"]) {
    const test=`Lightly test the ${side} key for the intake`;
    const tap=move(test)!;
    assert.deepEqual(move(`Test the ${side} key with a light press.`),tap);
    assert.deepEqual(move(`Test the ${side} key with a light touch.`),tap);
    assert.deepEqual(move(`Test the ${side} key's light without pressing it.`),tap);
    assert.equal(move(`Test the ${side} key’s light without pressing it and press the right key.`),undefined);
    assert.equal(move(`Test the ${side} key with a light touch and press it.`),undefined);
    assert.deepEqual(move(`Use a safe light test on the ${side} key to identify its service.`),tap);
    assert.deepEqual(move(`Safely light-test the ${side} key.`),tap);
    assert.deepEqual(move(`Test the ${side} key’s spring.`),tap);
    assert.deepEqual(move(`Test the ${side} key spring.`),tap);
    assert.deepEqual(move(`Test the ${side} spring for intake.`),tap);
    assert.equal(move(`Test the ${side} spring for unlisted.`),undefined);
    assert.equal(move(`Test the ${side} spring and press it.`),undefined);
    for(const circuit of [seed.target,seed.other,seed.third])
      assert.deepEqual(move(`Test the ${side} key's spring for ${circuit}.`),tap);
    assert.equal(move(`Test the ${side} key's spring for unlisted.`),undefined);
    assert.equal(move(`Test the ${side} key's spring and press it.`),undefined);
    assert.deepEqual(move(`Lightly test the ${side} key without engaging its pin.`),tap);
    assert.equal(move(`Lightly test the ${side} key without engaging its pin, then press it.`),undefined);
    assert.equal(move(`Safely light-test the ${side} key and press it.`),undefined);
    assert.equal(move(`Use a safe light test on the ${side} key and press it.`),undefined);
    assert.deepEqual(move(`Lightly test the ${side} spring key without pressing it down.`),tap);
    assert.equal(move(`Test the ${side} key with a light press if safe.`),undefined);
    assert.equal(move(`Test the ${side} key with a light press and press it fully.`),undefined);
    assert.deepEqual(tap,move(`Test the ${side} key`));
    const quote=preparedPassage(puzzle,tap,"Ada")!;
    assert.match(quote,new RegExp(`^Ada tests the ${side} key\\.`));
    assert.equal(checkStoryUpdate({puzzle:tap,outcomes:[{action:0,status:"resolved",quote}]},quote,
      plan,memory,view,[],party,[test],["a"]),null);
    assert.equal(move(`${test} if safe`),undefined);
    assert.equal(move(`${test} and press it`),undefined);
    assert.equal(move(test.replace("intake","unknown")),undefined);
  }
  const missing = structuredClone(puzzle);
  missing.mechanics.moves = missing.mechanics.moves!.filter(m=>!m.action.startsWith("Press") || m.effect==="advance");
  assert.match(puzzlePlanError(missing)!,/executable full press/);
  const alternative = {index:0,kind:"solved" as const,quote:seed.result,
    alternative:`Ada engages the circuit by pressing the ${position} pin directly.`};
  assert.equal(puzzleTransition(puzzle,0,alternative,[puzzle.mechanics.alternative]),null);
  assert.ok(puzzleTransition(puzzle,0,alternative,[`Press the drain key while examining the ${position} pin`]));
  assert.equal(move(seed.bypass),undefined);
  assert.equal(move(`${seed.bypass} and accept ${seed.cost}`)?.kind,"bypassed");
  for (const request of [`${answer} if safe`,`${answer} and press another key`,`Do not ${answer}`]) assert.equal(move(request),undefined);
  for (const m of [...puzzle.mechanics.moves!.filter(m=>m.effect==="test"),puzzle.mechanics.moves!.find(m=>m.effect==="advance")!]) {
    const event = move(m.action)!;
    const quote = preparedPassage(puzzle,event,"Ada") ?? `Ada ${m.attempt} ${event.quote}`;
    const update = {puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
    assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],party,[m.action],["a"]),null,m.action);
    assert.deepEqual(uncoveredActions([{text:m.action,playerId:"a"}],party,quote,update),[]);
    assert.ok(!puzzleActionEvidence(puzzle,event,"Ada","Ada presses the other key."));
    const previous = memory;
    memory = JSON.parse(JSON.stringify(rememberScene(memory,view,quote,update,[],plan)));
    assert.equal(memory.mechanisms![0].outcome,m.action===answer ? "solved" : undefined);
    if (m.effect==="test" && m.action.startsWith("Press")) {
      assert.equal(move(answer),undefined);
      assert.equal(move("Test the left key"),undefined);
      assert.ok(puzzleTransition(puzzle,0,alternative,[puzzle.mechanics.alternative],memory.mechanisms![0].setting));
      assert.equal(move(seed.bypass),undefined);
      assert.equal(move(`${seed.bypass} and accept ${seed.cost}`)?.kind,"bypassed");
      memory = previous;
    }
  }
});
