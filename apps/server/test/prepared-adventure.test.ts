import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlaySchema, NewCampaignSchema, PREPARED_ADVENTURES, encounterMonsters, type SkillCheckRound } from "@dnd/shared";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { localProposal } from "../src/story-local";
import { arrivalDescription, battleWarning, rosterView, unavailableCover } from "../src/story-roster";
import { availableCover, recordedStabilization, stabilizationTarget } from "../src/story-benefits";
import { transfer } from "../src/story-operations";
import { actionCheckId, storyAdjudication } from "../src/story-adjudication";
import { sceneBlueprint, turnBrief } from "../src/turn-brief";
import { deferredOutcomes } from "../src/story-round";
import { assessTurn, commitTurn } from "../src/story-replay";
import { reviewCampaignEncounters } from "../src/campaign-encounter-review";
import { campaignLobby } from "../src/campaign-lobby";
import { agreedTravel } from "../src/story-journey";
import { confrontationMenu, preparedObservation } from "../src/story-director";
import { checkStoryUpdate, puzzlePromptError, rememberScene } from "../src/story-memory";
import { loadAdventure } from "../src/prepared-adventure";
import { standaloneConnections } from "../src/adventures/clue-connections";
import { verifyConnections } from "./story-connection-checks";
import { generateScenario } from "../src/scenario";
import { achieved, applyFollowUps, branchEffects, combatChallenge, record } from "../src/story-director";
import { checkSetback, objectivePassage } from "../src/story-intent";
import { pendingBattlePuzzle } from "../src/story-progression";
import { bypassDecision, compareHeardClues, locksBoard, preparedMove, preparedPassage, requestsControl, socketDecision, solvedMoves, writtenClue } from "../src/story-puzzles";
import { blockAfterDeath, emptyMemory, endingError, preparedEnding, recoveryDecision, trackActions, victoryDecision, withdrawIntent } from "../src/story-state";

const [entry]=PREPARED_ADVENTURES;
const christmas=NewCampaignSchema.parse({preparedAdventure:"christmas-star",storyLanguage:"children",
  oneOffHours:1,levelRange:{min:3,max:3},partyRange:{min:2,max:8}});
const brief=NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:entry.hours,
  levelRange:{min:3,max:3},partyRange:{min:2,max:4}});

test("both standalone stories connect witnessed discoveries in either order",async()=>{
  for(const input of [brief,christmas]) {
    const {plan}=await generateScenario(input);
    const id=plan.prepared!.id;
    assert.ok(id==="christmas-star" || id==="remembered-glass");
    verifyConnections(plan,standaloneConnections[id]);
  }
});

test("only the named recipient can choose to take a disputed item",async()=>{
  const {play}=campaignLobby(brief,await generateScenario(brief));
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!);
  const view={areaId:play.plan!.openingAreaId,location:"Wharf",witnesses};
  const ask=(option:string,recipient?:string)=>storyAdjudication({plan:play.plan!,progress:play.progress!,
    view,party,memory:emptyMemory(),stages:[],victory:false,allowInspection:true}).decision({
      playerId:null,question:"Who will carry the compass?",suggestions:[option,"Leave it here"],
      ...(recipient && {suggestionAudiences:[[recipient],null]})
    },{text:"The captain waits.",previous:"",guide:true,clarify:true});
  const [first,second]=party;
  const take=`${first.name} takes the offered compass.`;
  assert.equal(ask(`${first.name} takes the offered compass, with ${second.name}'s agreement.`).ok,false);
  assert.equal(ask(take).ok,false);
  assert.equal(ask(take,witnesses[1]).ok,false);
  assert.equal(ask(take,witnesses[0]).ok,true);
  assert.equal(ask(`Offer the compass to ${first.name}`).ok,true);
  assert.equal(ask(`Ask whether ${first.name} takes the compass`).ok,true);
});

test("a public route needs a unique adjacent destination and consent on this leg",async()=>{
  const {play}=campaignLobby(brief,await generateScenario(brief));
  play.session.status="active";
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),seats=party.map(h=>h.playerId!);
  const plan=play.plan!,from=play.progress!.currentAreaId;
  const edge=plan.routes.find(r=>r.from===from || r.to===from)!;
  const site=plan.areas.find(a=>a.id===(edge.from===from ? edge.to : edge.from))!;
  const actions=seats.map(playerId=>({playerId,text:`Travel to ${site.name}`}));
  assert.equal(agreedTravel(play,party,seats,actions)?.ok,true);
  delete edge.partyTravelMinutes;
  assert.equal(agreedTravel(play,party,seats,actions),undefined);
  edge.partyTravelMinutes=4;
  const solo=actions.slice(0,1);
  assert.equal(agreedTravel(play,party,seats,solo),undefined);
  assert.equal(agreedTravel(play,party,seats,solo,[{playerId:seats[1],leaderId:null}]),undefined);
  assert.equal(agreedTravel(play,party,seats,solo,[{playerId:seats[1],leaderId:seats[0]}])?.ok,true);
  assert.equal(agreedTravel(play,party,seats,[actions[0],{...actions[1],text:"Wait here"}]),undefined);
  assert.equal(agreedTravel(play,party,seats,actions)?.ok,true);
  const stairs = `Take the lighthouse stairs to ${site.name}`;
  const via = (text:string) => agreedTravel(play,party,seats,[{...actions[0],text}],[
    {playerId:seats[1],leaderId:seats[0]}]);
  assert.equal(via(stairs)?.ok,true);
  assert.equal(via(`Take the trail map to ${site.name}`),undefined);
  assert.equal(via(`${stairs} if the coast is clear`),undefined);
  assert.equal(via(`Take the stairs to inspect ${site.name}`),undefined);
  plan.areas.push({...site,id:"duplicate"});
  assert.equal(agreedTravel(play,party,seats,actions),undefined);
  assert.equal(play.progress!.currentAreaId,from);
});

test("custom questions receive the local speaker's public account only for the asking seats",async()=>{
  const {plan}=await generateScenario(christmas);
  const area=plan.areas[1],reply=area.observations!.find(o=>o.publicReply)!;
  const npc=plan.npcs.find(n=>n.name.startsWith(reply.subjects[0]+" "))!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),memory=emptyMemory();
  const progress={currentAreaId:area.id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const brief=(text:string)=>JSON.parse(turnBrief(plan,progress,undefined,memory,party,false,
    [{actionId:"first",playerId:party[0].playerId!,text:"Look around."},
      {actionId:"second",playerId:party[1].playerId!,text}],true).split("\n").at(-1)!).publicAnswers;
  for(const [name,topic] of [["Nell","free the lights"],["Fara","open the canal gate"]]) {
    if(name==="Fara") {
      npc.name="Fara Stone";
      reply.subjects=[name];
      reply.finding="Fara says, “The lock keeper opens the canal gate every morning.”";
    }
    const ask=`Ask ${name} how to ${topic}.`;
    assert.deepEqual(brief(ask).answers,[{actions:[1],speaker:name,account:reply.finding}]);
    assert.equal(brief(`Ask someone about ${name}.`),undefined);
    reply.requires="Recover the letter.";
    assert.equal(brief(ask),undefined);
    delete reply.requires;
    npc.areaId=plan.openingAreaId;
    assert.equal(brief(ask),undefined);
    npc.areaId=area.id;
  }
});

test("the opening brief separates visible movement from unopened contents",async()=>{
  const {plan}=await generateScenario(christmas);
  const area=plan.areas[0],items=area.movingItems!,memory=emptyMemory();
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const progress={currentAreaId:area.id,quests:[],revision:0,areas:[],paths:[],elapsedMinutes:0,exploration:[]};
  const brief=(text:string)=>turnBrief(plan,progress,undefined,memory,party,false,
    [{actionId:"new",playerId:party[0].playerId!,text}],true);
  assert.ok(brief("Inspect the parcels for unusual contents.").includes(items.outside));
  assert.ok(!brief("Inspect the parcels for unusual contents.").includes(items.inside));
  assert.ok(!brief("Follow the parcels without opening one.").includes(items.inside));
  assert.ok(brief("Catch and open a parcel.").includes(items.inside));
  assert.ok(!JSON.stringify(sceneBlueprint(plan,progress)).includes(items.inside));
  const witnesses=party.map(h=>h.playerId!),names=party.map(h=>h.name);
  const actions=party.map((h,i)=>({playerId:h.playerId!,actionId:`old-${i}`,text:"Inspect the moving parcels."}));
  trackActions(memory,area.name,{actions,results:[],party:true},deferredOutcomes(actions,names),
    undefined,false,false,witnesses,names);
  assert.ok(brief("Look for the parcels.").includes(items.motion!));
  assert.ok(!brief("Look for the parcels.").includes(items.inside));
  memory.actions![0].evidence="The parcels have stopped.";
  assert.ok(!brief("Look for the parcels.").includes(items.motion!));
  memory.actions=[];
  const open="Open the parcel labeled with a toy goose.";
  memory.actions.push({actionId:"look",playerId:witnesses[1],intent:"Inspect the sliding parcels.",
    status:"resolved",location:area.name,witnesses,evidence:"Ben inspects the parcels. A toy goose is on the label."});
  assert.ok(brief(open).includes(items.inside));
  assert.ok(!brief(open).includes(items.motion!));
  assert.ok(!brief("Inspect the parcel labeled with a toy goose.").includes(items.inside));
  assert.ok(!brief("Open the parcel labeled with a fox.").includes(items.inside));
  assert.ok(!brief("Open the caught parcel.").includes(items.inside));
  memory.actions[0].witnesses=witnesses.slice(1);
  assert.ok(!brief(open).includes(items.inside));
  memory.actions=[];
  progress.currentAreaId=plan.areas[1].id;
  assert.ok(!brief("Catch and open a parcel.").includes(items.inside));
});

test("first aid after victory reflects the actual patient's condition and moves no equipment",async()=>{
  assert.equal(transfer("Give Ben first aid."),undefined);
  assert.equal(transfer("Give first aid to Ben."),undefined);
  assert.equal(transfer("Give Ben immediate first aid to stabilize his breathing."),undefined);
  assert.equal(transfer("Give Ben the first aid kit.")?.item,"first aid kit");
  for(const input of [christmas,brief]) {
    const generated=await generateScenario(input),{plan}=generated,area=plan.areas.at(-1)!;
    const progress=campaignLobby(input,generated).play.progress!;
    progress.currentAreaId=area.id;
    const memory=emptyMemory();
    memory.finale={route:0,condition:"test"};
    for(const success of [false,true]) {
      const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
      party[0].name="Dax";
      party[1]={...party[1],name:"Ben",hp:0,life:{status:"dying",successes:0,failures:2}};
      const actions=[{actionId:"aid",characterId:party[0].id,playerId:witnesses[0],text:"Stabilize Ben with first aid."}];
      const results=[{playerId:witnesses[0],skill:"medicine" as const,success,challengeId:null,summary:"Medicine check"}];
      const propose=()=>localProposal({party,plan,memory,area,actions,results,settled:new Set([0]),battleWon:true,puzzleScene:false});
      const missing=localProposal({party,plan,memory,area,actions:[{...actions[0],text:"Stabilize Mira."}],
        results:[],settled:new Set([0]),battleWon:true,puzzleScene:false});
      assert.ok(missing?.kind==="decision");
      assert.equal(missing.prompt.story.outcomes?.[0].status,"blocked");
      assert.equal(missing.prompt.suggestions[0],"Stabilize Ben");
      assert.equal(missing.prompt.suggestionChecks?.[0]?.dc,10);
      if(success) assert.equal(propose(),undefined);
      party[1]=recordedStabilization(stabilizationTarget(party,actions[0]),{skill:"medicine",dc:10},success) ?? party[1];
      const p=propose();
      assert.ok(p?.kind==="decision");
      assert.match(p.text,success?/still unconscious/:/still dying/);
      const turn={plan,progress,memory,party,view:{location:area.name,areaId:area.id,witnesses},
        round:{actions,results,party:true},stages:[],victory:true,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      const verdict=assessTurn(turn);
      assert.ok(verdict.accepted,JSON.stringify(verdict));
      const guard=storyAdjudication({...turn,allowInspection:false,round:{...turn.round,results:[]}}).operationCheck;
      const care={skill:"medicine",dc:10,reason:"Stabilize Ben"};
      assert.equal(!!guard(actions[0],care),success);
      assert.ok(guard(actions[0],{...care,dc:8}));
      assert.ok(guard({...actions[0],text:"Ask someone to help Ben."},care));
      assert.equal(guard({...actions[0],text:"Inspect Ben for wounds."},{...care,reason:"Diagnose injuries"}),null);
      assert.equal(commitTurn(turn,true).custody?.length ?? 0,0);
      const falseClaim=success?"Ben is still dying.":"Ben is no longer dying.";
      assert.match(assessTurn({...turn,text:`${p.text} ${falseClaim}`}).error!,/still dying|stable at zero/);
      if(success) {
        const quote="Dax gives Ben first aid. Ben is no longer dying, but remains unconscious.";
        assert.ok(assessTurn({...turn,text:quote,update:{outcomes:[{action:0,status:"success",quote}]}}).accepted);
      }
    }
  }
});

test("a hands-off look and a local reading retain both discoveries in either seat order",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[1],progress=campaignLobby(christmas,generated).play.progress!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  for(const [place,object,book] of [["shop","blue tube","toy manual"],["mill","brass wheel","grain ledger"]]) {
    if(place==="mill") {
      area.id=place;
      area.name="Old Mill";
      area.observations=[
        {kind:"inspect",onArrival:true,subjects:[object],commands:[`Inspect the ${object}`],
          finding:"The brass wheel has a label that reads: Mill race.",question:"Where next?",suggestions:["Read the grain ledger","Look around"]},
        {kind:"read",onArrival:true,subjects:[book],commands:[`Read the ${book}`],
          finding:"The grain ledger shows two sacks are missing.",question:"Where next?",suggestions:["Inspect the brass wheel","Look around"]}];
    }
    progress.currentAreaId=area.id;
    const view={areaId:area.id,location:area.name,witnesses};
    const requests=[`Look closely at the ${object} without touching it`,`Read the ${book} in the ${place}.`];
    for(const order of [requests,[...requests].reverse()]) {
      const memory=emptyMemory();
      const actions=party.map((h,i)=>({playerId:witnesses[i],characterId:h.id,actionId:`act-${i}`,text:order[i]}));
      const round:SkillCheckRound={actions,party:true,results:[]};
      trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
      const p=localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
      assert.ok(p?.kind==="decision",order.join("; "));
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      for(const subject of [object,book])
        assert.ok(saved.scenes[0].facts?.includes(area.observations!.find(o=>o.subjects[0]===subject)!.finding));
    }
    for(const text of [`Read the ${book} in the castle.`,`${requests[0]} and pull it.`])
      assert.equal(preparedObservation(plan,area.id,emptyMemory(),text,"Ada"),undefined);
  }
});

test("two witnesses can watch an authored detail together without moving it",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[1],progress=campaignLobby(christmas,generated).play.progress!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  progress.currentAreaId=area.id;
  const view={areaId:area.id,location:area.name,witnesses};
  for(const [surface,detail] of [["blue tube","feathers"],["mill wheel","leaves"]]) {
    const text=`Examine the ${surface} and watch what happens to the ${detail}`;
    if(surface==="mill wheel") area.observations=[{kind:"inspect",onArrival:true,subjects:[surface],
      commands:["Inspect the mill wheel",text],finding:"The leaves swirl around the wheel and drift downstream.",
      question:"Where next?",suggestions:["Look around","Inspect the wheel"]}];
    const memory=emptyMemory();
    const actions=party.map((h,i)=>({playerId:witnesses[i],characterId:h.id,actionId:`watch-${i}`,text:i?text+".":text}));
    const round:SkillCheckRound={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const p=localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(p?.kind==="decision");
    assert.match(p.text,/ and watch what happens to /);
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:p.text,update:p.prompt.story,question:p.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const saved=commitTurn(turn,true);
    assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,2);
    assert.equal(saved.custody?.length ?? 0,0);
    for(const other of [text+" if safe",text.replace(detail,"ropes"),text+" and grab them"])
      assert.equal(preparedObservation(plan,area.id,emptyMemory(),other,"Ada"),undefined);
  }
});

test("a diagnosis can succeed without treating the patient",()=>{
  for(const name of ["Ben","Mira"]) {
    const exam=`Examine ${name} for wounds.`;
    const finding=`Ada examines ${name} and finds treatable wounds, but examining them has not stopped ${name} from dying.`;
    assert.equal(checkSetback(exam,finding),false);
    assert.ok(checkSetback(`Examine ${name} for wounds and treat them.`,finding));
    assert.ok(checkSetback(exam,finding.replace("finds","cannot find")));
  }
});

test("a plural catch and inspection needs the group check and cannot grant individual custody",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[0],progress=campaignLobby(christmas,generated).play.progress!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  const view={areaId:area.id,location:area.name,witnesses};
  for(const [plural,direction] of [["parcels","uphill"],["bottles","downstream"]]) {
    if(plural==="bottles") {
      Object.assign(area.movingItems!,{plural,singular:"bottle",direction,destination:"the mill",
        arrival:"The bottles drift past a small rock.",outside:"The label shows a tiny blue boat.",
        motion:"Each tug sends ripples toward the mill. The corks are floating beside the wheel.",topics:["the strange pull","where the cork went","the missing corks"]});
      Object.assign(plan.mainStory.milestones[0].skillChallenges![0],{commands:["Catch the bottles"],
        success:"The bottles stay intact.",setback:"The bottles drift away."});
      Object.assign(plan.preparation!.branches![0],{commands:["Catch the bottles"],subject:plural});
    }
    // The branch describes the remaining supply. Custody belongs only
    // to the individual catcher, even when the branch fails.
    for(const group of [0,1]) {
      const memory=emptyMemory();
      const actions=party.map((h,i)=>({playerId:witnesses[i],characterId:h.id,actionId:`catch-${i}`,
        text:i===group ? (group===0 ? `Catch the sliding ${plural} and inspect them for what is pulling them ${direction}.` :
          `Catch and inspect the ${direction}-sliding ${plural}.`) :
          `Catch and examine one of the ${plural} sliding ${direction}.`}));
      const round:SkillCheckRound={actions,party:true,results:[]};
      trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
      const propose=()=>localProposal({plan,area,memory,party,actions,results:round.results,
        settled:new Set(),battleWon:false,puzzleScene:false});
      for(const [i,action] of actions.entries()) {
        const next=propose();
        assert.ok(next?.kind==="check");
        assert.equal(next.check.characterId,action.characterId);
        const challengeId=actionCheckId(plan,area.id,action,next.check);
        assert.equal(challengeId,i===group?"check:0:0":null);
        round.results.push({playerId:action.playerId,skill:next.check.skill,success:false,summary:"Recorded roll",challengeId});
      }
      const [rescue,individual]=[round.results[group],round.results[1-group]];
      round.results.reverse();
      for(const success of [false,true]) for(const caught of [false,true]) {
        rescue.success=success;
        individual.success=caught;
        const p=propose();
        assert.ok(p?.kind==="decision");
        const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
          text:p.text,update:p.prompt.story,question:p.prompt.question};
        assert.ok(assessTurn(turn).accepted);
        const saved=commitTurn(turn,true);
        assert.deepEqual(saved.branchResults,[{subject:plural,outcome:success?"success":"failure"}]);
        assert.deepEqual(saved.custody?.map(c=>c.objectId) ?? [],caught?[`prop:catch-${1-group}`]:[]);
      }
      rescue.challengeId=null;
      assert.equal(propose(),undefined);
      rescue.challengeId="check:0:0";
      individual.challengeId=rescue.challengeId;
      assert.equal(propose(),undefined);
    }
    for(const [catcher,requests] of [
      [1,[`Follow the sliding ${plural} ${direction}.`,`Catch and inspect the ${plural} sliding ${direction}.`]],
      [0,[`Catch and inspect the ${direction}-sliding ${plural}.`,
        `Examine the ${direction}-sliding ${plural} for clues to where the ${plural==="bottles"?"corks":"lights"} went.`]],
      [0,[`Catch the sliding ${plural} and inspect what is pulling them ${direction}.`,
        `Examine the ${plural} sliding ${direction} for a clue to ${area.movingItems!.topics![0]}.`]],
    ] as const) {
    const memory=emptyMemory();
    const actions=party.map((h,i)=>({playerId:witnesses[i],characterId:h.id,actionId:`act-${i}`,text:requests[i]}));
    const round:SkillCheckRound={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const propose=()=>localProposal({plan,area,memory,party,actions,results:round.results,settled:new Set(),battleWon:false,puzzleScene:false});
    const check=propose();
    assert.ok(check?.kind==="check");
    const challengeId=actionCheckId(plan,area.id,actions[catcher],check.check);
    assert.equal(actionCheckId(plan,area.id,{...actions[catcher],text:requests[catcher].replace("."," if safe.")},check.check),null);
    assert.equal(challengeId,"check:0:0");
    for(const success of [true,false]) {
      round.results=[{playerId:witnesses[catcher],skill:check.check.skill,success,summary:"Recorded roll",challengeId:null}];
      assert.equal(propose(),undefined);
      round.results[0].challengeId=challengeId;
      const p=propose();
      assert.ok(p?.kind==="decision",JSON.stringify({requests,success}));
      assert.equal(p.text.includes(area.movingItems!.outside),success || catcher===0);
      if(catcher===0) assert.equal(p.text.split(area.movingItems!.motion!).length,2);
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.deepEqual(saved.branchResults,[{subject:plural,outcome:success?"success":"failure"}]);
      assert.equal(saved.custody?.length ?? 0,0);
    }
    }
  }
});

test("comparison contrasts heard evidence without naming a remaining option",()=>{
  const test="The middle spring gives a little. Its pin stays still.";
  const keys=["The sign says the middle key serves drum.","The tag says the right key cannot serve bells."];
  assert.match(compareHeardClues(keys,test)!,/spring works/);
  assert.equal(compareHeardClues(keys.slice(0,1),test),undefined);
  assert.equal(compareHeardClues(keys,test+" A blue light reveals a circuit."),undefined);
  const foothold="The first foothold on the left path holds firm. Its far end is out of sight.";
  assert.equal(compareHeardClues(keys,foothold),undefined);
  const paths=["The marker says the right path leads to town.","The map says the middle path cannot lead to sea."];
  const guidance=compareHeardClues(paths,foothold)!;
  assert.match(guidance,/footing/);
  assert.doesNotMatch(guidance,/left|middle|right|town|sea/);
  assert.match(compareHeardClues(paths)!,/known destination/);
  assert.equal(compareHeardClues([...paths].reverse()),compareHeardClues(paths));
  assert.doesNotMatch(compareHeardClues(paths)!,/third|left|middle|right|town|sea/);
  assert.equal(compareHeardClues([paths[0],paths[1].replace("sea","town")]),undefined);
  const traces=["The sign says only drum and flute bear traces of blue dye.",
    "The map says the middle and right paths bear traces of blue dye, and the right path is not flute."];
  assert.match(compareHeardClues(traces)!,/two names for two paths/);
  assert.equal(compareHeardClues([traces[1],traces[0]]),compareHeardClues(traces));
  assert.equal(compareHeardClues([traces[0],traces[1].replace("not flute","not harp")]),undefined);
  const notes=["The diary says the low note came after the high note.","The score says the low note came before the middle note."];
  assert.match(compareHeardClues(notes)!,/each side/);
  assert.equal(compareHeardClues([notes[0],notes[1].replace("before","after")]),undefined);
  for(const pair of [notes,traces,paths]) assert.doesNotMatch(compareHeardClues(pair)!,/\b(left|middle|right|high|low|drum|flute|town|sea)\b/);
  for(const [device,yes,no] of [["socket","plays","cannot play"],["key","serves","cannot serve"]]) {
    const first=`The book says the left ${device} ${yes} the drum.`;
    const second=`The tag says the middle ${device} ${no} the bells.`;
    const contrast=compareHeardClues([first,second]);
    assert.ok(contrast && contrast.includes(device));
    assert.doesNotMatch(contrast,/left|middle|right|bells|drum/);
    assert.equal(compareHeardClues([second,first]),contrast);
    assert.equal(compareHeardClues([first]),undefined);
    assert.equal(compareHeardClues([first,second.replace(no,yes)]),undefined);
    assert.equal(compareHeardClues([first,second.replace("middle","left")]),undefined);
  }
});

test("distinct moving objects get separate checks without awarding the whole rescue",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[0];
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  party[0].name="Ada";
  party[1].name="Ben";
  const progress=campaignLobby(christmas,generated).play.progress!;
  const view={areaId:area.id,location:area.name,witnesses};
  for(const [singular,plural,direction] of [["parcel","parcels","uphill"],["bottle","bottles","downstream"]]) {
    if(singular==="bottle") area.movingItems={...area.movingItems!,singular,plural,direction,destination:"the mill",
      source:"a raft by the bridge",topics:["the strange current"],motion:"A whirlpool is turning by the mill.",hazard:"cold water",
      concealed:"The frosted glass hides the contents.",
      outside:"A blue mark shows the miller's seal.",inside:"Inside is a rolled scrap of paper.",
      arrival:"The mill wheel is churning the water."};
    const batch=(texts:string[])=>{
      const memory=emptyMemory();
      const actions=party.map((h,i)=>({actionId:`act-${i}`,playerId:h.playerId!,characterId:h.id,text:texts[i]}));
      const round:SkillCheckRound={actions,party:true,results:[]};
      trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
      const propose=()=>localProposal({plan,area,memory,party,actions,results:round.results,settled:new Set(),battleWon:false,puzzleScene:false});
      return {propose,round,memory};
    };
    const first=`Catch and open a ${singular} from the stack sliding ${direction}.`;
    const second=`Catch and inspect one of the ${plural} sliding ${direction}.`;
    const separate=`Catch a sliding ${singular} and inspect it for a clue.`;
    const other=`Catch and inspect one of the ${direction}-sliding ${plural}.`;
    assert.equal(batch([separate.replace("it","the other one"),other]).propose(),undefined);
    const both=batch([separate,other]);
    for(const playerId of witnesses) both.round.results.push({playerId,skill:"sleightOfHand",success:true,
      challengeId:null,summary:"Recorded roll"});
    const inspected=both.propose();
    assert.ok(inspected?.kind==="decision");
    const turn={plan,progress,memory:both.memory,party,view,round:both.round,stages:[],victory:false,privateTurn:false,
      text:inspected.text,update:inspected.prompt.story,question:inspected.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const captured=commitTurn(turn,true);
    assert.equal(new Set(captured.custody?.map(c=>c.objectId)).size,2);
    assert.equal(captured.branchResults?.length ?? 0,0);
    const hazard=area.movingItems!.hazard!;
    const intent=`Catch the nearest ${plural} and pull them clear of the ${hazard.split(" ").at(-1)}.`;
    const quote=`Ada catches the nearest ${plural} and pulls them clear of the ${hazard}.`;
    const verify=(text:string)=>checkStoryUpdate({outcomes:[{action:0,status:"success",quote:text}]},text,
      plan,emptyMemory(),view,[],party,[intent],[witnesses[0]]);
    assert.equal(verify(quote),null);
    assert.ok(verify(quote.replace("pulls","Ben pulls")));
    assert.ok(verify(quote.replace(hazard,"fire")));
    assert.ok(verify(quote.replace("and pulls","but cannot pull")));
    const specific=`Catch the ${singular} sliding toward ${area.movingItems!.destination}.`;
    const any=`Catch a ${singular} before it lands in the ${area.movingItems!.hazard!.split(" ").at(-1)}.`;
    assert.equal(batch([specific,specific]).propose(),undefined);
    assert.equal(batch([specific,`Catch a ${singular} before it lands in the fire.`]).propose(),undefined);
    for(const success of [true,false]) {
      const {propose,round,memory}=batch([specific,any]);
      const prior={actionId:"prior",location:area.name,playerId:witnesses[0],witnesses,
        status:"resolved" as const,intent:`Ask Jo what happened and where to reach the ${plural}.`,evidence:"Jo points uphill."};
      memory.actions!.push(prior);
      for(const [i,passed] of [success,!success].entries()) {
        const check=propose();
        assert.ok(check?.kind==="check" && check.check.characterId===party[i].id);
        round.results.push({playerId:witnesses[i],skill:"sleightOfHand",success:passed,challengeId:null,summary:`Roll ${i}`});
      }
      const p=propose();
      assert.ok(p?.kind==="decision");
      assert.ok(!p.text.includes(area.movingItems!.inside));
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.equal(saved.actions?.filter(a=>a.check).length,2);
      assert.equal(saved.branchResults?.length ?? 0,0);
      prior.witnesses=witnesses.slice(1);
      assert.equal(propose(),undefined);
      prior.witnesses=witnesses;
      prior.intent=`Ask Jo about the ${plural} and grab one.`;
      assert.equal(propose(),undefined);
      prior.intent=any;
      assert.equal(propose(),undefined);
    }
    for(const left of [true,false]) for(const right of [true,false]) {
      const {propose,round,memory}=batch([first,second]);
      for(const [i,success] of [left,right].entries()) {
        const request=propose();
        assert.ok(request?.kind==="check");
        assert.equal(request.check.characterId,party[i].id);
        round.results.push({playerId:witnesses[i],skill:"sleightOfHand",success,challengeId:null,summary:`Roll ${i}`});
      }
      const proposal=propose();
      assert.ok(proposal?.kind==="decision",`${singular} ${left} ${right}`);
      assert.equal(proposal.text.includes(area.movingItems!.inside),left);
      assert.equal(proposal.text.includes(area.movingItems!.outside),right);
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
      const verdict=assessTurn(turn);
      assert.ok(verdict.accepted,JSON.stringify(verdict));
      const saved=commitTurn(turn,true);
      assert.equal(saved.branchResults?.length ?? 0,0);
      assert.equal(saved.actions?.filter(a=>a.check).length,2);
      assert.deepEqual(saved.custody?.map(c=>[c.item,c.holderId,c.objectId,c.areaId,c.owner]) ?? [],
        [left,right].flatMap((caught,i)=>caught?[[singular,party[i].id,`prop:act-${i}`,undefined,undefined]]:[]));
      assert.equal(commitTurn(turn,false).custody?.length ?? 0,0);
      if(!left && right) {
        const actions=[{...round.actions[1],characterId:party[1].id,actionId:"give",text:`Agree and hand Ada the ${singular} to open.`}];
        const handRound={actions,party:true,results:[]};
        trackActions(saved,area.name,handRound,undefined,undefined,false,false,witnesses,["Ben"]);
        const propose=()=>localProposal({plan,area,memory:saved,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
        assert.equal(propose(),undefined);
        saved.actions!.push({actionId:"waiting",playerId:witnesses[0],status:"deferred",location:area.name,witnesses,
          intent:`Open the caught ${singular} and inspect its contents.`});
        const hand=propose();
        assert.ok(hand?.kind==="decision");
        assert.equal(hand.prompt.playerId,witnesses[0]);
        assert.ok(!hand.text.includes(area.movingItems!.inside));
        const next={...turn,memory:saved,round:handRound,text:hand.text,update:hand.prompt.story,question:hand.prompt.question};
        assert.ok(assessTurn(next).accepted);
        const moved=commitTurn(next,true);
        assert.equal(moved.custody?.[0].holderId,party[0].id);
        assert.equal(moved.actions?.find(a=>a.actionId==="waiting")?.status,"deferred");
        actions[0].text=`Agree and hand Ada the ${singular} to open if she pays.`;
        assert.equal(propose(),undefined);
      }
      if(left && !right) {
        const text=`Hand the ${singular} to Ben.`,quote=`Ada hands the ${singular} to Ben.`;
        const destination=plan.areas[1];
        const handoff={...turn,memory:JSON.parse(JSON.stringify(saved)),text:quote,
          view:{...view,location:destination.name,areaId:destination.id},
          progress:{...progress,currentAreaId:destination.id},
          round:{party:true,results:[],actions:[{...round.actions[0],actionId:"handoff",text}]},
          update:{outcomes:[{action:0,status:"resolved" as const,quote}]},question:"What do you examine next?"};
        const verdict=assessTurn(handoff);
        assert.ok(verdict.accepted,JSON.stringify(verdict));
        const moved=commitTurn(handoff,true);
        assert.equal(moved.custody?.length,1);
        assert.equal(moved.custody?.[0].holderId,party[1].id);
        assert.equal(moved.custody?.[0].objectId,"prop:act-0");
      }
    }
    assert.equal(batch([`Follow the ${direction}-moving ${plural} and inspect their destination.`,
      `Inspect the ${plural} sliding ${direction} for a cause or clue.`]).propose()?.kind,"decision");
    const topic=area.movingItems!.topics![0];
    const chase=`Follow the ${direction}-sliding ${plural} and inspect what is pulling them.`;
    const follow=`Follow the sliding ${plural} ${direction} and inspect them.`;
    const route=`Examine the ${direction}-moving ${plural} for their destination and what is pulling them.`;
    const clue=`Examine the ${plural} sliding ${direction} for a clue.`;
    assert.equal(batch([follow.replace("them.","them if safe."),second]).propose(),undefined);
    assert.equal(batch([route.replace("pulling them","inside them"),clue]).propose(),undefined);
    for(const requests of [[follow,second],[route,clue],[clue,route]]) {
      const {round,memory,propose}=batch(requests);
      if(requests[0]===follow) round.results.push({playerId:witnesses[1],skill:"sleightOfHand",
        success:false,challengeId:null,summary:"Missed."});
      const p=propose();
      assert.ok(p?.kind==="decision");
      const items=area.movingItems!;
      assert.equal(p.text.split(items.outside).length,2);
      assert.ok(p.text.includes(items.destination));
      assert.ok(!p.text.includes(items.inside));
      if(requests.includes(route)) assert.ok(p.prompt.story.outcomes?.find(o=>o.action===requests.indexOf(route))?.quote.includes(items.motion!));
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.equal(saved.custody?.length ?? 0,0);
      assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,2-round.results.length);
    }
    const examine=`Examine the ${direction}-sliding ${plural} for their destination and any clue to ${topic}.`;
    assert.equal(batch([chase,examine]).propose()?.kind,"decision");
    assert.equal(batch([chase,examine.replace(topic,"a secret doorway")]).propose(),undefined);
    const guess=`Follow the ${direction} trail of ${plural} toward ${topic}.`;
    const pursuitCheck=batch([guess,second]);
    pursuitCheck.round.results.push({playerId:witnesses[1],skill:"sleightOfHand",success:true,summary:"Caught one.",challengeId:null});
    const actual=pursuitCheck.propose();
    assert.ok(actual?.kind==="decision" && actual.text.includes(area.movingItems!.destination));
    assert.equal(batch([guess.replace(topic,"a distant city"),second]).propose(),undefined);
    const sight=`Follow the ${direction}-moving ${plural} with my eyes`;
    const connection=`Examine the ${plural} sliding ${direction} for their source and any connection to ${topic}.`;
    for(const suffix of [" and inspect their destination."," to identify where they lead."]) {
      const visual=batch([sight+suffix,connection]).propose();
      assert.ok(visual?.kind==="decision");
      assert.match(visual.text,/by sight/);
      assert.ok(visual.text.includes(area.movingItems!.source!));
      assert.ok(visual.text.includes(area.movingItems!.motion!));
    }
    assert.equal(batch([sight+" and catch one.",connection]).propose(),undefined);
    assert.equal(batch([sight,connection.replace(topic,"a secret vault")]).propose(),undefined);
    const nearest=`Catch and open the nearest sliding ${singular}.`;
    assert.equal(batch([nearest,nearest]).propose(),undefined);
    const single=batch([nearest,`Inspect the ${plural} sliding ${direction} for a trail or clue.`]);
    assert.equal(single.propose()?.kind,"check");
    single.round.results.push({playerId:witnesses[0],skill:"sleightOfHand",success:true,summary:"Caught one.",challengeId:null});
    assert.equal(single.propose()?.kind,"decision");
    const trail=`Follow the ${direction} trail of sliding ${plural} and inspect where it leads.`;
    const pull=`Inspect the ${direction}-moving ${plural} for a source of ${topic}.`;
    const pursuit=batch([trail,pull]).propose();
    assert.ok(pursuit?.kind==="decision");
    assert.ok(pursuit.text.includes(area.movingItems!.motion!));
    assert.ok(pursuit.text.includes(area.movingItems!.destination));
    assert.equal(batch([trail.replace(direction,"unknown"),pull]).propose(),undefined);
    const moving=batch([`Follow the ${direction}-moving ${plural} and inspect what is pulling them.`,
      `Examine the ${plural} sliding ${direction} for their destination and any unusual contents.`]).propose();
    assert.ok(moving?.kind==="decision");
    assert.ok(moving.text.includes(area.movingItems!.motion!));
    assert.ok(moving.text.includes(area.movingItems!.concealed!));
    assert.ok(!moving.text.includes(area.movingItems!.inside));
    const destination=batch([`Follow the sliding ${plural} ${direction} and inspect where they lead.`,
      `Inspect the ${plural} sliding ${direction} for a clue to ${topic.replace("’","'")}.`]).propose();
    assert.ok(destination?.kind==="decision");
    assert.ok(destination.text.includes(area.movingItems!.destination));
    for(const route of [`across ${area.name}`,`and inspect their path through ${area.name}`]) {
      const follow=`Follow the ${direction}-moving ${plural} ${route}.`;
      const inspect=`Inspect the ${direction}-sliding ${plural} for clues to what is pulling them.`;
      const local=batch([follow,inspect]).propose();
      assert.ok(local?.kind==="decision");
      assert.ok(local.text.includes(area.movingItems!.arrival));
      assert.equal(batch([follow.replace(area.name,"a distant city"),inspect]).propose(),undefined);
      const paired=batch([follow,second]);
      paired.round.results.push({playerId:witnesses[1],skill:"sleightOfHand",success:true,summary:"Caught one.",challengeId:null});
      assert.equal(paired.propose()?.kind,"decision");
    }
    const source=batch([`Follow the ${direction}-sliding ${plural} to their source in ${area.name}.`,second]);
    source.round.results.push({playerId:witnesses[1],skill:"sleightOfHand",success:true,summary:"Caught one.",challengeId:null});
    const traced=source.propose();
    assert.ok(traced?.kind==="decision" && traced.text.includes(area.movingItems!.source!));
    const purpose=`Catch and open a sliding ${singular} to investigate ${topic}`;
    const pair=batch([purpose,second]);
    for(const playerId of witnesses) pair.round.results.push({playerId,skill:"sleightOfHand",success:true,summary:"Caught one.",challengeId:null});
    assert.equal(pair.propose()?.kind,"decision");
    for(const suffix of [" and take it"," if it is safe"," with help"," or sell it"])
      assert.equal(batch([purpose+suffix,second]).propose(),undefined);
    assert.equal(batch([`Catch and open the ${plural}.`,second]).propose(),undefined);
    assert.equal(batch([first,`Catch and open the same ${singular}.`]).propose(),undefined);
    const stale=batch([first,second]);
    stale.memory.actions!.push({...stale.memory.actions![0],actionId:"prior",status:"resolved"});
    assert.equal(stale.propose(),undefined);
  }
});

test("a witnessed catch settles only its owner's matching deferred deadline",async()=>{
  const {plan}=await generateScenario(christmas),area=plan.areas[0];
  const witnesses=["a","b"];
  for(const [target,hazard] of [["parcels","pink icing"],["bottles","deep water"]]) {
    area.movingItems={...area.movingItems!,plural:target,hazard};
    const intent=`Grab the nearest ${target} before they slide into the ${hazard}.`;
    const quote=`Ada catches the nearest ${target} before they reach the ${hazard.split(" ")[1]}.`;
    const retry=(earlier:string,evidence:string,owner="a",audience=witnesses)=>{
      const memory=emptyMemory();
      trackActions(memory,area.name,{actions:[{playerId:owner,actionId:"old",text:earlier}],party:true,results:[]},
        [{action:0,status:"deferred",quote:"The request remains open."}],undefined,false,false,audience);
      trackActions(memory,area.name,{actions:[{playerId:"a",actionId:"new",text:`Catch the nearest ${target}.`}],
        party:true,results:[{playerId:"a",success:true,challengeId:null,summary:"Caught.",skill:"sleightOfHand"}]},
        [{action:0,status:"success",quote:evidence}],undefined,false,false,witnesses,["Ada"],area.id,plan);
      return memory.actions!.find(a=>a.actionId==="old")!;
    };
    assert.equal(retry(intent,quote).fulfilledBy,"new");
    assert.equal(retry(intent,quote,"b").status,"deferred");
    assert.equal(retry(intent,quote,"a",["a"]).status,"deferred");
    assert.equal(retry(intent,quote.replace("before","after")).status,"deferred");
    assert.equal(retry(intent.replace("nearest","last"),quote).status,"deferred");
  }
});

test("visible contents and a landmark can identify the same public inspection",async()=>{
  const {plan}=await generateScenario(christmas),area=plan.areas[1];
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  for(const [object,landmark,finding] of [["torn sack","toy goose",area.observations![1].finding],
    ["open basket","fountain","The open basket holds a pair of wet gloves."]]) {
    const texts=[`Inspect the ${object} and its contents`,`Inspect the ${object} beside the ${landmark} for clues`];
    area.observations=[{kind:"inspect",onArrival:true,subjects:[object],commands:texts,finding,
      question:"Do you examine the floor or leave?",suggestions:["Check the floor","Look around"]}];
    const actions=party.map((h,i)=>({actionId:`s-${i}`,playerId:h.playerId!,characterId:h.id,text:texts[i]}));
    const memory=emptyMemory(),round={actions,results:[],party:true};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const propose=()=>localProposal({plan,area,memory,party,results:[],actions,settled:new Set(),battleWon:false,puzzleScene:false});
    const proposal=propose();
    assert.ok(proposal?.kind==="decision");
    assert.equal(proposal.text.split(finding).length,2);
    assert.equal(proposal.prompt.story.outcomes?.length,2);
    area.observations[0].requires="The owner opens it.";
    assert.equal(propose(),undefined);
  }
});

test("a detail at an object's edge needs a matching public inspection of both subjects",async()=>{
  const {plan}=await generateScenario(brief);
  const area=plan.areas[0];
  const request="Inspect the marble basin and the cracks at its rim";
  const observation={kind:"inspect" as const,subjects:["marble basin","cracks at the rim of the marble basin"],
    commands:[request],finding:"Water seeps through cracks at the rim of the marble basin.",
    question:"Do you follow the water or check the floor?",suggestions:["Check the floor","Follow the water"]};
  area.observations=[observation];
  const inspect=(text:string)=>preparedObservation(plan,area.id,emptyMemory(),text,"Ada","a",["a"]);
  assert.ok(inspect(request));
  assert.equal(inspect(`${request} and turn the valve`),undefined);
  observation.subjects.pop();
  assert.equal(inspect(request),undefined);
});

test("a shared inspection can describe a cleanup without performing it or restoring old facts",async()=>{
  const {plan}=await generateScenario(christmas),area=plan.areas[1];
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  for(const [first,second,debris] of [["torn sack","blue tube","feathers"],["broken crate","drain","splinters"]]) {
    const texts=[`Inspect the ${first} and ${second} for ${debris} and a way to clear them`,
      `Inspect the ${first} and ${second} for loose ${debris}`];
    const base=area.observations![1];
    const finding=`The ${first} holds loose ${debris}. A brush rests beside the ${second}.`;
    area.observations=[...[first,second].map(s=>({...base,subjects:[s],commands:[`Inspect the ${s}`]})),
      {...base,onArrival:undefined,subjects:[`${first} and ${second}`],commands:texts,finding}];
    const memory=emptyMemory();
    const actions=party.map((h,i)=>({actionId:`act-${i}`,playerId:h.playerId!,characterId:h.id,text:texts[i]}));
    trackActions(memory,area.name,{actions,party:true,results:[]},undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const propose=()=>localProposal({actions,results:[],area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
    const p=propose();
    assert.ok(p?.kind==="decision");
    assert.equal(p.text.split(finding).length,2);
    assert.equal(p.prompt.story.world,undefined);
    area.observations[1].requires="A key.";
    assert.equal(propose(),undefined);
    delete area.observations[1].requires;
    memory.world=[{subject:second,quote:"It is empty.",witnesses,history:[],version:1}];
    assert.equal(propose(),undefined);
  }
});

test("every Christmas observation alias gives an admissible public receipt at its own site",async()=>{
  const {plan}=await generateScenario(christmas);
  const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
  const memory=emptyMemory();
  for(const area of plan.areas) for(const obs of area.observations ?? []) for(const intent of obs.commands ?? []) {
    const result=preparedObservation(plan,area.id,memory,intent,party[0].name,"a",witnesses);
    assert.ok(result,intent);
    assert.equal(checkStoryUpdate(result.prompt.story,result.text,plan,memory,
      {areaId:area.id,location:area.name,witnesses},[],party,[intent],[witnesses[0]]),null,intent);
    if(obs.publicReply) {
      assert.equal(preparedObservation(plan,area.id,memory,intent,"Ada","a",[]),undefined);
      assert.equal(preparedObservation(plan,plan.openingAreaId,memory,intent,"Ada","a",witnesses),undefined);
    }
  }
});

test("a new hero gets the same follow-up without repeating the party's search",async()=>{
  const {plan}=await generateScenario(christmas);
  const view={areaId:"shop",location:"Toy Shop",witnesses:["a","b"]};
  const sack=preparedObservation(plan,"shop",emptyMemory(),"Inspect the torn sack","Ada","s",view.witnesses)!;
  const saved=rememberScene(emptyMemory(),view,sack.text,sack.prompt.story,[],plan);
  const follow=(ids:string[])=>preparedObservation(plan,"shop",saved,"Ask Nell about the goose","Ben","n",ids)!.prompt;
  assert.deepEqual(follow(view.witnesses).suggestions,["Travel to Star Tower"]);
  assert.deepEqual(follow(["c"]).suggestions,["Travel to Star Tower"]);
});

test("a closed barrier conceals only the prepared opponents at the final device",async()=>{
  const {plan}=await generateScenario(christmas);
  const concealed=structuredClone(plan);
  const tower=concealed.areas.find(a=>a.id==="tower")!;
  concealed.mainStory.climax!.requiredBattle!.identities=["brass sentries"];
  tower.description="A winch creaks. Brass sentries wait behind the mill’s closed door.";
  concealed.preparation!.puzzles[0].areaId="shop";
  assert.equal(arrivalDescription(concealed,tower),tower.description);
  concealed.preparation!.puzzles[0].areaId=tower.id;
  assert.equal(arrivalDescription(concealed,tower),"A winch creaks. The mill’s closed door blocks your view.");
  assert.match(tower.description,/Brass sentries/);
  for(const line of ["Brass sentries wait behind the open door.","Millers hide behind the closed door."]) {
    tower.description=line;
    assert.equal(arrivalDescription(concealed,tower),line);
  }
});

test("the Christmas rail needs a shared solve and never survives the bypass",async()=>{
  const {plan}=await generateScenario(christmas);
  const witnesses=["a","b"],memory=emptyMemory();
  const index=plan.mainStory.climax!.encounterIndex;
  const roster=()=>rosterView(plan,index,2,memory,witnesses);
  memory.mechanisms=[{index:0,witnesses,progress:"The stair opens.",outcome:"bypassed"}];
  assert.doesNotMatch(roster().setup,/provides cover/);
  assert.ok(unavailableCover(plan,"tower",memory,witnesses,"Take cover behind the guard rail"));
  memory.mechanisms[0].outcome="solved";
  assert.match(roster().setup,/provides cover/);
  assert.doesNotMatch(roster().approach!.leverage,/no cover/);
  assert.equal(battleWarning(plan,"shop",0,2),undefined);
  assert.match(battleWarning(plan,"tower",0,2)!.warning,/3 tin guards/);
  assert.doesNotMatch(battleWarning(plan,"tower",0,5)!.warning,/toy band/);
  const revised=structuredClone(plan);
  const warning=revised.mainStory.climax!.requiredBattle!.warning!;
  warning.inspect="Inspect the absent ladder";
  const tower=revised.areas.find(a=>a.id==="tower")!;
  const reading={kind:"read" as const,subjects:["notice"],commands:["Read the notice"],
    finding:"The notice lists the tower's opening hours.",question:"What do you examine in the tower?",
    suggestions:["Look around","Step back"]};
  tower.observations=[reading];
  const menu=()=>confrontationMenu(revised,"tower",0,2,memory,witnesses);
  assert.deepEqual(menu()?.suggestions,[warning.confront,"Read the notice"]);
  assert.equal(menu()?.warning,battleWarning(plan,"tower",0,2)?.warning);
  tower.observations=[{...reading,requires:"The ladder falls."}];
  assert.equal(menu(),undefined);
  tower.observations=[{...reading,kind:"collect"}];
  assert.equal(menu(),undefined);
  for(const n of [6,7,8]) {
    const spoken=battleWarning(plan,"tower",0,n)!.warning;
    assert.match(spoken,/3 tin guards/);
    assert.doesNotMatch(spoken,/round 4|toy band|team bonus/i);
  }
  const view={areaId:"tower",location:"Star Tower",witnesses};
  let saved=emptyMemory();
  for(const intent of plan.preparation!.puzzles[0].mechanics!.steps!) {
    assert.equal(availableCover(saved,"tower",witnesses),undefined);
    const puzzle=preparedMove(plan,"tower",intent,new Set(),saved.mechanisms)!;
    saved=rememberScene(saved,view,puzzle.quote,{puzzle},[],plan);
  }
  const restored=CampaignPlaySchema.shape.narrative.parse(saved)!;
  assert.equal(availableCover(restored,"tower",["a","b","new"]),undefined);
  availableCover(restored,"tower",witnesses)!.spent=true;
  assert.equal(availableCover(restored,"tower",witnesses),undefined);
  const price=bypassDecision(plan.preparation!.puzzles[0],"Break the singing clock","Ada")!;
  const puzzle=preparedMove(plan,"tower",price.suggestions[0],new Set())!;
  const broken=rememberScene(emptyMemory(),view,puzzle.quote,{puzzle},[],plan);
  assert.equal(availableCover(broken,"tower",witnesses),undefined);
});

test("an opening witness can answer custom questions and attempt a requested catch once",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[0],party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const progress=campaignLobby(christmas,generated).play.progress!;
  const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
  const branch=plan.preparation!.branches![0],intro=area.observations!.find(o=>o.publicIntroduction)!;
  const ask=(text:string)=>JSON.parse(turnBrief(plan,{...progress,areas:[],paths:[]},undefined,emptyMemory(),party,false,
    [{actionId:"q",playerId:witnesses[0],text}],true).split("\n").at(-1)!).publicAnswers;
  assert.equal(ask("Ask Pip Snow what he knows about the sneeze.").answers[0].account,intro.finding);
  assert.equal(ask("Ask Pip to catch the parcels."),undefined);
  for(const [helper,plural,destination] of [["Pip","parcels","the cake stall"],["Jo","bottles","the mill"]]) {
    if(helper==="Jo") {
      plan.npcs[0].name="Jo Brook";
      Object.assign(area.movingItems!,{singular:"bottle",plural,destination});
      Object.assign(branch,{subject:plural,commands:["Ask Jo to catch the bottles","Ask Jo to catch the bottles sliding toward the mill"],
        negotiation:"Jo reaches out for the bottles."});
    }
    const prepare=(count:number,target=destination,memory=emptyMemory(),texts?:string[])=>{
      const actions=party.slice(0,count).map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`${memory.actions?.length}-${i}`,
        text:texts?.[i] ?? `Ask ${helper} to catch the ${plural}${i?` sliding toward ${target}`:""}.`}));
      const round={actions,party:true,results:[]};
      trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
      return {memory,round,proposal:localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false})};
    };
    assert.equal(prepare(2,"the bridge").proposal,undefined);
    branch.immediateHelp=undefined;
    assert.equal(prepare(2).proposal,undefined);
    branch.immediateHelp=true;
    const result=branch.negotiation;
    branch.negotiation+=` ${helper} smiles.`;
    assert.equal(prepare(2).proposal,undefined);
    branch.negotiation=result;
    if(helper==="Jo") {
      branch.commands.push("Ask Jo to safely stop the bottles sliding toward the mill");
      branch.commands.push("Ask Jo to stop the bottles before they reach the mill");
      branch.warning={command:"Ask Jo to warn people away from the bottles sliding toward the mill",
        result:"Jo calls, “Step back from the bank!”"};
    }
    const warn=branch.warning!.command,stop=branch.commands.find(c=>c.includes("safely stop"))!;
    const deadline=`Ask ${helper} to stop the ${plural} before they reach ${destination}.`;
    const other=helper==="Jo"?deadline:`Ask ${helper} to stop the ${plural} before they reach the icing.`;
    const sliding=deadline.replace(`the ${plural}`,`the sliding ${plural}`);
    for(const texts of [[deadline,other],[other,other],[other,sliding],[sliding,sliding],[other.replace("the icing","the pink icing"),other]]) {
      const {memory,round,proposal}=prepare(2,destination,emptyMemory(),texts);
      assert.ok(proposal?.kind==="decision");
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.deepEqual(saved.branchResults,[{subject:plural,outcome:"negotiation"}]);
      assert.equal(saved.world?.find(f=>f.subject===plural)?.quote,branch.negotiation);
      assert.equal(saved.custody?.length ?? 0,0);
    }
    assert.equal(prepare(1,destination,emptyMemory(),[deadline.replace(destination,"the gate")]).proposal,undefined);
    for(const texts of [[warn,stop],[stop,warn]]) {
      const {memory,round,proposal}=prepare(2,destination,emptyMemory(),texts);
      assert.ok(proposal?.kind==="decision");
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      assert.deepEqual(commitTurn(turn,true).branchResults,[{subject:plural,outcome:"negotiation"}]);
    }
    assert.equal(prepare(2,destination,emptyMemory(),[warn,warn]).proposal,undefined);
    for(const count of [1,2]) {
      const {memory,round,proposal}=prepare(count);
      assert.ok(proposal?.kind==="decision");
      assert.equal(proposal.text.split(branch.negotiation).length,2);
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.deepEqual(saved.branchResults,[{subject:plural,outcome:"negotiation"}]);
      assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,count);
      assert.equal(prepare(count,destination,saved).proposal,undefined);
    }
  }
});

test("two catches on the same stack preserve both rolls and change the world once",async()=>{
  for(const plural of ["parcels","bottles"]) {
    const generated=await generateScenario(christmas),{plan}=generated;
    const progress=campaignLobby(christmas,generated).play.progress!;
    const area=plan.areas[0],party=benchmarkParty(8,3,BENCHMARK_PARTY);
    const task=plan.mainStory.milestones[0].skillChallenges![0],branch=plan.preparation!.branches![0];
    const text=`Catch the ${plural}`;
    if(plural==="bottles") {
      Object.assign(task,{commands:[text],success:"The bottles land safely in the cart.",
        sharedMiss:"The glass slips through their fingers.",setback:"The bottles shatter on the stones."});
      Object.assign(branch,{commands:[text],subject:plural,success:"The brewer keeps the bottles.",failure:"The brewer sweeps up the glass."});
      Object.assign(area.movingItems!,{singular:"bottle",plural});
    }
    const view={location:area.name,areaId:area.id,witnesses:party.map(h=>h.playerId!)};
    const submissions=party.map((h,i)=>({playerId:h.playerId!,characterId:h.id,actionId:`action-${i}`,
      text,plannedCheck:task.check,suggestionIndex:1}));
    for(const count of [2,6,7,8]) for(const winner of [0,1]) {
      const actions=submissions.slice(0,count);
      const memory=emptyMemory();
      const results=actions.map((a,i)=>({playerId:a.playerId,skill:task.check.skill,success:i%2===winner,
        challengeId:"check:0:0",summary:"Recorded check"})).reverse();
      const round={actions,results,party:true};
      const compile=()=>localProposal({plan,area,memory,party,actions,results,settled:new Set(),battleWon:false,puzzleScene:false});
      const proposal=compile();
      assert.ok(proposal?.kind==="decision");
      const update=proposal.prompt.story;
      assert.ok(proposal.text.includes(task.sharedMiss!) && proposal.text.includes(task.success));
      assert.ok(!proposal.text.includes(task.setback));
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:proposal.text,update,question:proposal.prompt.question};
      const verdict=assessTurn(turn);
      assert.ok(verdict.accepted,JSON.stringify(verdict));
      const saved=commitTurn(turn,true);
      assert.deepEqual(saved.branchResults,[{subject:plural,outcome:"success"}]);
      assert.equal(saved.benefits?.length,1);
      for(const [i,a] of actions.entries())
        assert.equal(saved.actions?.find(r=>r.actionId===a.actionId)?.status,i%2===winner?"success":"failure");
      if(count>2) {
        for(const result of results) result.success=!!winner;
        const unanimous=compile();
        assert.ok(unanimous?.kind==="decision");
        assert.equal(unanimous.text.split(winner?task.success:task.setback).length,2);
        assert.ok(!unanimous.text.includes(task.sharedMiss!));
        continue;
      }
      const old=task.sharedMiss;
      delete task.sharedMiss;
      assert.equal(compile(),undefined);
      task.sharedMiss=old;
      results[0].challengeId="check:0:1";
      assert.equal(compile(),undefined);
    }
  }
});

test("a parcel roll and a public lead keep separate results and the correct branch",async()=>{
  const {plan}=await generateScenario(christmas);
  const area=plan.areas[0],party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const task=plan.mainStory.milestones[0].skillChallenges![0];
  const view={location:area.name,areaId:area.id,witnesses:party.map(h=>h.playerId!)};
  for(const success of [true,false]) for(const o of area.observations!) {
    const memory=emptyMemory();
    const actions=["Catch the parcels",o.commands![0]].map((text,i)=>({playerId:party[i].playerId!,
      characterId:party[i].id,actionId:`action-${i}`,text,plannedCheck:i===0?task.check:null,suggestionIndex:i+1}));
    const results=[{playerId:actions[0].playerId,skill:task.check.skill,success,challengeId:"check:0:0",summary:"Recorded check"}];
    const compile=()=>localProposal({plan,area,memory,party,actions,results,settled:new Set(),battleWon:false,puzzleScene:false});
    const proposal=compile();
    assert.ok(proposal?.kind==="decision",o.commands![0]);
    const outcomes=proposal.prompt.story.outcomes!;
    assert.deepEqual(outcomes.map(o=>o.status),[success?"success":"failure","resolved"]);
    assert.ok(proposal.text.includes(o.finding));
    actions.reverse();
    const reversed=compile();
    assert.ok(reversed?.kind==="decision",o.commands![0]);
    assert.deepEqual(reversed.prompt.story.outcomes!.map(o=>o.status),["resolved",success?"success":"failure"]);
    actions.reverse();
    results[0].playerId=actions[1].playerId;
    assert.equal(compile()?.kind,"check"); // the first seat still owes its own roll
    results[0].playerId=actions[0].playerId;
    branchEffects(plan,memory,view,{actions,results,party:true},outcomes);
    assert.equal(memory.branchResults?.[0].outcome,success?"success":"failure");
    assert.equal(compile(),undefined);
  }
});

test("simultaneous public questions have one answer; already read leads leave the menu",async()=>{
  const {plan}=await generateScenario(christmas);
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  for(const area of plan.areas.slice(0,2)){
    const [ask,inspect]=area.observations!;
    for(const other of [ask,inspect]){
      const actions=[ask,other].map((o,i)=>({playerId:party[i].playerId!,characterId:party[i].id,
        actionId:`action-${i}`,text:o.commands![0]}));
      const proposal=localProposal({plan,area,party,actions,memory:emptyMemory(),results:[],
        puzzleScene:false,battleWon:false,settled:new Set()});
      assert.ok(proposal?.kind==="decision",area.name);
      assert.equal(proposal.text.split(ask.finding).length,2);
      assert.equal(proposal.prompt.story.outcomes?.length,2);
      assert.ok(!proposal.prompt.suggestions.some(s=>actions.some(a=>a.text===s)));
      assert.ok(proposal.prompt.suggestions.some(s=>s.startsWith("Travel to ")));
    }
  }
});

test("compatible cleanup saves both changes and leaves conflicting uses for adjudication",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[1],party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(christmas,generated).play.progress!;
  progress.currentAreaId=area.id;
  for(const [container,channel,debris] of [["torn sack","blue tube","loose feathers"],["leaking barrel","mill race","wood chips"]]) {
    if(channel==="mill race") area.jointCleanup={...area.jointCleanup!,
      commands:["Seal","Plug"].map(v=>`${v} the ${container} and clear ${debris} from the ${channel}`),
      changes:[{subject:container,result:"seal the leaking barrel with a cork plug."},
        {subject:channel,result:"clear wood chips from the mill race."}]};
    const task=area.jointCleanup!;
    const prepare=(other:string,memory=emptyMemory(),first=task.commands[0])=>{
      const actions=party.map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`${memory.actions?.length}-${i}`,
        text:i?other:first}));
      const round={actions,party:true,results:[]};
      trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
      const proposal=localProposal({actions,results:[],area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
      return {proposal,round,memory};
    };
    assert.equal(prepare(`Plug the ${channel} with the ${container}.`).proposal,undefined);
    assert.equal(prepare(task.commands[0]+" if safe").proposal,undefined);
    const other=task.commands.at(-1)!;
    if(channel==="mill race") task.commands.push(...["race","mill race"].map(label=>
      `Brush the wood chips away from the ${label} and plug the barrel’s hole with the cork`));
    const [short,long]=task.commands.filter(c=>c.startsWith("Brush "));
    for(const [a,b] of [[short,long],[long,short],[short,short]]) {
      const {proposal:p,round,memory}=prepare(b.replace("’","'"),emptyMemory(),a);
      assert.ok(p?.kind==="decision");
      const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
        text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(turn).accepted);
      const saved=commitTurn(turn,true);
      assert.equal(saved.actions?.filter(r=>r.status==="resolved").length,2);
      assert.deepEqual(saved.world?.map(f=>f.subject).sort(),[container,channel].sort());
      assert.equal(prepare(b,saved,a).proposal,undefined);
    }
    assert.equal(prepare(long+" if safe",emptyMemory(),short).proposal,undefined);
    assert.equal(prepare(long.replace("and plug","while Ada plugs"),emptyMemory(),short).proposal,undefined);
    const {proposal,round,memory}=prepare(other);
    assert.ok(proposal?.kind==="decision",container);
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const saved=commitTurn(turn,true);
    assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,2);
    for(const subject of [container,channel]) assert.deepEqual(saved.world?.find(w=>w.subject===subject)?.witnesses,witnesses);
    assert.equal(prepare(other,saved).proposal,undefined);
    if(channel==="mill race") task.clearFirst={clear:"Brush the wood chips away from the mill race",seal:"seal the leaking barrel with the cork"};
    const {clear,seal}=task.clearFirst!,both=`${clear} and ${seal}`;
    for(const [first,second] of [[both,clear],[clear,both]]) {
      const paired=prepare(second,emptyMemory(),first);
      const p=paired.proposal;
      assert.ok(p?.kind==="decision");
      const next={...turn,memory:paired.memory,round:paired.round,text:p.text,update:p.prompt.story,question:p.prompt.question};
      assert.ok(assessTurn(next).accepted);
      const after=commitTurn(next,true);
      assert.equal(after.world?.find(w=>w.subject===container)?.quote.startsWith(first===both?"Hero 1 seals":"Hero 2 seals"),true);
      assert.equal(after.world?.length,2);
      assert.equal(prepare(second,after,first).proposal,undefined);
    }
    assert.equal(prepare(clear+" if safe",emptyMemory(),both).proposal,undefined);
  }
});

test("two readers at a moving supply's destination hear the same complete public notice",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[0],party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(christmas,generated).play.progress!;
  const notice=area.observations!.find(o=>o.steadyToRead)!;
  for(const [place,label] of [["cake stall","delivery list"],["ferry dock","timetable"]]) {
    if(place==="ferry dock") {
      Object.assign(area.movingItems!,{destination:`the ${place}`,arrival:"A timetable flaps above the landing."});
      Object.assign(notice,{subjects:[label],commands:["Read the timetable"],finding:"The ferry leaves at noon. The last crossing is at dusk."});
    }
    const memory=emptyMemory();
    const actions=party.map((h,i)=>({characterId:h.id,playerId:witnesses[i],actionId:`read-${i}`,
      text:`Read the ${label} ${i?"beside":"at"} the ${place}.`}));
    const round={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const p=localProposal({plan,area,memory,party,actions,results:[],settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(p?.kind==="decision");
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:p.text,update:p.prompt.story,question:p.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const saved=commitTurn(turn,true);
    assert.equal(saved.actions?.filter(a=>a.evidence?.includes(notice.finding)).length,2);
    const after=emptyMemory();
    if(place==="ferry dock") notice.readableAfter=["loading"];
    record(after,view,"branch",place==="cake stall" ? "parcels" : "loading","The boxes are stacked.");
    const read=()=>preparedObservation(plan,area.id,after,`Read the ${label}`,"Ada");
    const story=read()?.prompt.story;
    assert.ok(story && "fact" in story);
    assert.equal(story.fact,notice.finding);
    record(after,view,"branch","flood","Water covers the notice.");
    assert.equal(read(),undefined);
    assert.equal(preparedObservation(plan,area.id,emptyMemory(),`Read the ${label} beside the castle.`,"Ada"),undefined);
  }
});

test("two readers can steady a public notice without transferring it",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas[0],party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(christmas,generated).play.progress!;
  const source=area.observations!.find(o=>o.steadyToRead)!;
  for(const [subject,hazard] of [["delivery list","icing"],["ferry timetable","river"]]) {
    source.subjects=[subject];
    source.steadyToRead={hazard};
    if(hazard==="river") source.finding="The ferry timetable shows a crossing at noon.";
    const memory=emptyMemory();
    const texts=[`Grab the flapping ${subject} and read it aloud.`,`Grab and read the ${subject} before it falls into the ${hazard}.`];
    const actions=party.map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`seat-${i}`,text:texts[i]}));
    const round={actions,party:true,results:[]};
    const propose=()=>localProposal({actions,results:[],area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
    actions[1].text=texts[1].replace(hazard,"fire");
    assert.equal(propose(),undefined);
    actions[1].text=texts[1];
    source.requires="The keeper unlocks it.";
    assert.equal(propose(),undefined);
    delete source.requires;
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const proposal=propose();
    assert.ok(proposal?.kind==="decision");
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
    assert.ok(assessTurn(turn).accepted);
    const saved=commitTurn(turn,true);
    assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,2);
    assert.equal(saved.custody?.length ?? 0,0);
    assert.equal(assessTurn({...turn,text:turn.text+" Ada pockets it."}).accepted,false);
    const landmark=`${hazard} bowl`;
    source.steadyToRead.above=[landmark];
    actions[0].text=`Grab the flapping ${subject} above the ${landmark} and read it aloud.`;
    actions[1].text=`Read the ${subject} above the ${landmark}.`;
    const fresh=emptyMemory();
    trackActions(fresh,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const pair=localProposal({actions,results:[],area,memory:fresh,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
    assert.ok(pair?.kind==="decision");
    assert.ok(pair.text.startsWith(`${party[0].name} steadies`));
    assert.ok(pair.text.includes(`${party[0].name} and ${party[1].name} read`));
    delete source.steadyToRead.above;
    assert.equal(localProposal({actions,results:[],area,memory:fresh,party,plan,settled:new Set(),battleWon:false,puzzleScene:false}),undefined);
  }
});

test("a shared puzzle reading delivers just the requested sources without moving the controls",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas.find(a=>a.id==="tower")!;
  for(const size of [2,3,8]) {
    const party=benchmarkParty(size,3,BENCHMARK_PARTY);
    const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
    const progress=campaignLobby(christmas,generated).play.progress!;
    progress.currentAreaId=area.id;
    const memory=emptyMemory();
    const actions=party.map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`seat-${i}`,
      text:`Read the ${["songbook","tag","switch labels"][i%3]}`}));
    const round={actions,party:true,results:[]};
    trackActions(memory,area.name,round,undefined,undefined,false,false,witnesses,party.map(h=>h.name));
    const propose=()=>localProposal({...round,area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:true});
    const proposal=propose();
    assert.ok(proposal?.kind==="decision",String(size));
    const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
      text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
    const verdict=assessTurn(turn);
    assert.ok(verdict.accepted,JSON.stringify(verdict));
    const saved=commitTurn(turn,true);
    assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,size);
    assert.equal(saved.mechanisms?.length ?? 0,0);
    assert.equal(proposal.text.includes("sky hatch"),size>=3);
    assert.match(saved.puzzles[0].clues[0],/songbook says.*tag says/);
    assert.equal(proposal.text.split("tag says").length,2);
    memory.actions=[];
    actions[1].text="Read the tag and pull the handle";
    assert.equal(propose(),undefined);
    for(const action of actions) action.text="Read the songbook";
    assert.equal(propose(),undefined);
  }
});

test("eight investigators hear each shared lead once and keep individual receipts",async()=>{
  const generated=await generateScenario(christmas);
  const {plan}=generated,area=plan.areas.find(a=>a.id==="shop")!;
  const party=benchmarkParty(8,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!),view={areaId:area.id,location:area.name,witnesses};
  const progress=campaignLobby(christmas,generated).play.progress!;
  progress.currentAreaId=area.id;
  const memory=emptyMemory();
  const actions=party.map((h,i)=>({characterId:h.id,playerId:h.playerId!,actionId:`seat-${i}`,
    text:area.observations![i%3].commands![0]}));
  const round={actions,party:true,results:[]};
  const propose=()=>localProposal({...round,area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:false});
  const proposal=propose();
  assert.ok(proposal?.kind==="decision");
  const turn={plan,progress,memory,party,view,round,stages:[],victory:false,privateTurn:false,
    text:proposal.text,update:proposal.prompt.story,question:proposal.prompt.question};
  const verdict=assessTurn(turn);
  assert.ok(verdict.accepted,JSON.stringify(verdict));
  const saved=commitTurn(turn,true);
  assert.equal(saved.actions?.filter(a=>a.status==="resolved").length,8);
  for(const o of area.observations!.slice(0,3)) {
    assert.equal(proposal.text.split(o.finding).length,2);
    assert.deepEqual(saved.ledger?.find(l=>l.quote===o.finding)?.witnesses,witnesses);
  }
  actions[3].text="Ask Nell about the goose and take her tools";
  assert.equal(propose(),undefined);
});

test("a control can include its offered purpose, never a different effect or a second action",async()=>{
  const {plan}=await generateScenario(christmas);
  const cord=plan.mainStory.climax!.routes![1].objective!;
  const valve={commands:["Open the sluice"],result:"Water rushes into the fields.",resource:"the stored water",
    explanation:"Open the sluice to fill the irrigation channels. The reservoir runs dry."};
  assert.equal(objectivePassage("Open the sluice and call for Mira to stabilize Jo.",valve,"Ren"),
    "Ren opens the sluice. Water rushes into the fields. Ren calls for Mira to stabilize Jo.");
  assert.equal(objectivePassage("Open the sluice and call for Mira to stabilize Jo if safe.",valve,"Ren"),undefined);
  for(const [objective,request] of [[cord,"Pull the lantern cord to light every home tonight."],
    [cord,"Pull the lantern cord to use the star’s last flash."],
    [valve,"Open the sluice to spend the stored water."],
    [valve,"Open the sluice to fill the irrigation channels."]] as const) {
    const direct=objectivePassage(objective.commands[0],objective,"Cora");
    assert.ok(direct);
    assert.equal(objectivePassage(request,objective,"Cora"),direct);
    for(const unsafe of [request.replace("."," and close the gate."),`If safe, ${request}`,
      request.replace(/ to .+/," to save everyone."),request.replace(".","?")])
      assert.equal(objectivePassage(unsafe,objective,"Cora"),undefined,unsafe);
  }
});

test("each published level and party size passes the engine review, including fixed-size tables",async()=>{
  for (const entry of PREPARED_ADVENTURES) for (const level of entry.levels) {
    const input=NewCampaignSchema.parse({preparedAdventure:entry.id,oneOffHours:entry.hours,
      storyLanguage:entry.language,partyRange:{min:entry.minPlayers,max:entry.maxPlayers},levelRange:{min:level,max:level}});
    const {plan}=await generateScenario(input);
    const reviewed=await reviewCampaignEncounters(plan);
    assert.deepEqual(reviewed.encounters,plan.encounters);
    for(let size=entry.minPlayers;size<=entry.maxPlayers;size++) {
      const fixed=await generateScenario({...input,partyRange:{min:size,max:size}});
      if(entry.id==="christmas-star") {
        const warning=battleWarning(fixed.plan,"tower",0,size)!;
        assert.doesNotMatch(warning.warning,/toy band|round 4|team bonus/i);
        assert.deepEqual(warning,battleWarning(plan,"tower",0,size));
        const {play}=campaignLobby({...input,partyRange:{min:size,max:size}},fixed);
        const restored=CampaignPlaySchema.parse(JSON.parse(JSON.stringify(play)));
        assert.deepEqual(battleWarning(restored.plan!,"tower",0,size),warning);
      }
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

test("all Christmas settings and moods preserve the playable opening and mechanics",async()=>{
  const original=await loadAdventure(christmas);
  for(const setting of [null,0,1]) for(const mood of [null,0,1]) {
    const flavored=await loadAdventure({...christmas,flavor:"Winter"},async()=>({setting,mood}));
    assert.deepEqual(flavored.blueprint,original.blueprint);
    assert.deepEqual(flavored.openingDecision,original.openingDecision);
    assert.equal(flavored.worldIntroduction!==original.worldIntroduction,setting!==null);
    assert.equal(flavored.openingScene!==original.openingScene,mood!==null);
  }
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
  for(const reverse of [true,false]) for(const short of [true,false]) {
    const memory=emptyMemory();
    const lift=short ? area.observations!.find(o=>o.subjects.includes("cooling rack’s loose cover"))! : inspection;
    const labels=[lift.commands![0],"Read the work tags by the cooling rack"];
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
    assert.match(proposal.text,/work tags by the cooling rack/);
    if(short) assert.doesNotMatch(proposal.text,/runs north|white crust/);
    for (const o of [lift,area.observations!.find(o=>o.kind==="read")!])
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
  plan.mainStory.climax!.requiredBattle!.leverage="A solved lookout station gives cover; its bypass exposes the path. Rina’s directions identify cover.";
  plan.preparation!.puzzles.push({...plan.preparation!.puzzles[0],title:"The Lookout Station"});
  assert.equal(roster().approach!.leverage,"");
  memory.mechanisms.push({index:1,completedSteps:0,outcome:"bypassed",witnesses,progress:"The screen falls."});
  assert.equal(roster().approach!.leverage,"The screen falls.");
  memory.mechanisms[1].witnesses=witnesses.slice(0,1);
  assert.equal(roster().approach!.leverage,"");
});

test("a safe light test and a clue reading leave the socket deduction to the players",async()=>{
  const {plan}=await generateScenario(christmas),p=plan.preparation!.puzzles[0];
  const area=plan.areas.find(a=>a.id===p.areaId)!;
  const move=(text:string)=>preparedMove(plan,area.id,text,new Set());
  const preview=move("Place the peg in the left socket to test its light.");
  assert.equal(preview?.kind,"test");
  const right=move("Place the peg in the right socket to test it.");
  assert.equal(right?.kind,"progress");
  assert.equal(right?.moves?.length,1);
  assert.deepEqual(move("Place the peg in the right socket and preview it"),right);
  assert.deepEqual(move("Place the peg in the right socket to check its light."),right);
  for(const side of ["left","middle","right"]) {
    const placement=`Place the peg in the ${side} socket`;
    const request=`${placement} to preview its sound`;
    const result=move(request+".")!;
    assert.deepEqual(result,move(placement));
    assert.equal(result.moves?.length,1);
    assert.match(result.quote,/No sound plays until you pull the handle/);
    assert.equal(move(request+" if safe."),undefined);
  }
  assert.equal(move("Place the peg in the right socket and preview it if safe."),undefined);
  assert.equal(move("Place the peg in the right socket to test it if safe."),undefined);
  assert.deepEqual(preview,move("Place the peg in the left socket"));
  assert.equal(move("Place the peg in the left socket to test its light if safe."),undefined);
  const intent="Inspect the songbook and tag for the bells socket clue.";
  const clue=writtenClue(p,intent,"Ada")!;
  assert.ok(clue?.quote);
  assert.equal(writtenClue(p,intent.replace("bells","imaginary"),"Ada"),undefined);
  const validate=(suffix:string)=>checkStoryUpdate({puzzle:{index:0,kind:"clue",quote:clue.quote}},
    clue.quote+suffix,plan,emptyMemory(),{areaId:area.id,location:area.name,witnesses:["a"]},[],[],[],[]);
  assert.equal(validate(" Which options can you rule out?"),null);
  assert.match(validate(" Together, the two clues rule out those sockets for the bells.")!,/eliminate options/);
  assert.match(validate(" You can cross off left and middle.")!,/eliminate options/);
  assert.match(validate(" We can rule out the left socket and the middle socket.")!,/eliminate options/);
  assert.equal(validate(" The tag rules out bells in the middle, while the songbook assigns the drum to the left."),null);
  assert.equal(validate(" The songbook puts the drum on the left and the tag excludes bells from the middle."),null);
  const prompt=(question:string)=>puzzlePromptError(plan,area.id,emptyMemory(),[],question,[]);
  assert.equal(prompt("Which two options can you rule out?"),undefined);
  assert.match(prompt("Can you rule out left and middle?")!,/eliminating options/);
});

test("a free reset and new preview remain one reversible operation, with no implied commitment",async()=>{
  const {plan}=await generateScenario(brief);
  const p=plan.preparation!.puzzles[0];
  const state={index:0,setting:"Test the left socket",completedSteps:0};
  const move=(text:string)=>preparedMove(plan,p.areaId,text,new Set(),[state]);
  const expected=move("Lift the peg and place it in the middle socket");
  assert.ok(move("Lift the peg free.")?.reset);
  assert.equal(move("Lift the peg free if safe."),undefined);
  assert.equal(preparedMove(plan,p.areaId,"Lift the peg free.",new Set()),undefined);
  assert.equal(preparedMove(plan,p.areaId,"Place the peg in the right socket to preview its sound.",new Set()),undefined);
  assert.equal(expected?.reposition,"lift");
  assert.equal(expected?.kind,"progress");
  for(const text of ["Lift the peg, place it in the middle socket, and inspect the preview light.",
    "Lift the peg and place it in the middle socket to preview the glass strip.",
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

test("a seated peg can be moved and committed once, with the same risk on every side",async()=>{
  const {plan}=await generateScenario(brief);
  const p=plan.preparation!.puzzles[0];
  const state={index:0,setting:"Test the left socket",completedSteps:0};
  const move=(text:string)=>preparedMove(plan,p.areaId,text,new Set(),[state]);
  const preview="Place the peg in the left socket to preview the glass-strip light without pulling the handle.";
  assert.equal(preparedMove(plan,p.areaId,preview,new Set())?.moves?.length,1);
  for (const side of ["left","middle","right"]) {
    const place=`Place the peg in the ${side} socket`;
    const inspect=`${place} and preview the glass strip`;
    assert.deepEqual(preparedMove(plan,p.areaId,inspect+".",new Set()),preparedMove(plan,p.areaId,place,new Set()));
    assert.equal(move(inspect+" if safe."),undefined);
    assert.equal(move(inspect+" and open the door."),undefined);
  }
  const pull="Lift the peg, place it in the middle socket, and pull the handle.";
  const event=move(pull)!;
  assert.equal(event.kind,"solved");
  assert.deepEqual(solvedMoves(p,event.quote,p.mechanics!.moves![event.moves![0]].action,pull),event.moves);
  assert.match(preparedPassage(p,event,"Ada")!,/Ada lifts the peg free.*middle socket, then pulls the handle/);
  assert.equal(locksBoard(p,move(pull.replace("middle","right"))!),true);
  assert.equal(preparedMove(plan,p.areaId,pull,new Set()),undefined);
  assert.equal(preparedMove(plan,p.areaId,pull,new Set(),[{...state,locked:true}]),undefined);
  assert.equal(move(pull.replace("and pull","and if safe pull")),undefined);
  assert.equal(move(pull.replace("pull the handle","open the door")),undefined);
  assert.equal(move(preview.replace("glass-strip","unrelated dial")),undefined);
  // A different installation can use the same controls and a different goal.
  p.mechanics!.orientation="To supply the greenhouse, find the mist socket. Left, middle and right serve heat, mist, shade, one each.";
  const free=socketDecision(p)!;
  assert.match(free.question,/mist/);
  assert.equal(free.suggestions.length,3);
  for(const text of free.suggestions) assert.equal(preparedMove(plan,p.areaId,text,new Set())?.moves?.length,1);
  const seated=socketDecision(p,state.setting)!;
  assert.match(seated.question,/left socket/);
  assert.ok(seated.suggestions.every(text=>move(text)));
  assert.ok(!seated.suggestions.some(text=>/left/.test(text)));
  assert.equal(socketDecision(p,"unknown"),undefined);
  assert.equal(move(preview),undefined);
  p.mechanics!.orientation="The greenhouse seedlings need mist. The controls supply heat, mist or shade.";
  assert.equal(socketDecision(p),undefined);
  const board=p.mechanics!.socketBoard!;
  board.vocabulary={labels:["heat","mist","shade"],target:"mist"};
  assert.deepEqual(socketDecision(p),free);
  board.vocabulary.target="rain";
  assert.equal(socketDecision(p),undefined);
});

test("withdrawing a request resumes the witnessed setting without ending the puzzle",async()=>{
  const {plan}=await generateScenario(brief);
  const p=plan.preparation!.puzzles[0];
  const area=plan.areas.find(a=>a.id===p.areaId)!;
  const party=benchmarkParty(2,3,BENCHMARK_PARTY);
  const witnesses=party.map(h=>h.playerId!);
  const memory=emptyMemory();
  memory.actions=[{actionId:"old",playerId:witnesses[0],location:area.name,status:"deferred",witnesses,intent:"Check the light"}];
  memory.mechanisms=[{index:0,setting:"Test the left socket",completedSteps:0,witnesses,progress:"A blue line appears."}];
  const actions=[{characterId:party[0].id,playerId:witnesses[0],actionId:"cancel",text:"Withdraw my action: Check the light"}];
  const resume=()=>{
    const proposal=localProposal({actions,results:[],area,memory,party,plan,settled:new Set(),battleWon:false,puzzleScene:true});
    assert.ok(proposal?.kind==="decision");
    return proposal.prompt;
  };
  assert.match(resume().question,/left socket/);
  assert.equal(memory.actions[0].status,"deferred");
  memory.mechanisms[0].witnesses=witnesses.slice(0,1);
  assert.doesNotMatch(JSON.stringify(resume()),/socket|consequences|handle/);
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

for(const [input,answer,damage] of [[brief,1,"Break the tempering tools"],[christmas,2,"Break the singing clock"]] as const)
test(`${input.preparedAdventure}: every socket resets; a wrong commitment locks the board but leaves a priced exit`,async()=>{
  const {plan}=await generateScenario(input);
  const p=plan.preparation!.puzzles[0],area=p.areaId;
  assert.ok(pendingBattlePuzzle(plan,new Set())!==undefined);
  assert.equal(pendingBattlePuzzle(plan,new Set([0])),undefined);
  const price=bypassDecision(p,damage,"Ada")!;
  assert.equal(preparedMove(plan,area,damage,new Set()),undefined);
  const options=socketDecision(p)!.suggestions;
  assert.equal(options.length,3);
  for (const [i,label] of options.entries()) {
    const move=preparedMove(plan,area,label,new Set())!;
    const setting=p.mechanics!.moves![move.moves![0]].action;
    const state={index:0,setting,completedSteps:move.steps?.length ?? 0};
    assert.ok(preparedMove(plan,area,"Lift the peg",new Set(),[state])?.reset);
    assert.ok(preparedMove(plan,area,"Lift the peg free.",new Set(),[state])?.reset);
    assert.equal(preparedMove(plan,area,"Lift the peg free.",new Set(),[{...state,locked:true}]),undefined);
    const result=preparedMove(plan,area,"Pull the handle",new Set(),[state])!;
    const device=damage.slice("Break the ".length);
    const named=`Pull the ${device}'s handle`;
    if(input===christmas) {
      assert.deepEqual(preparedMove(plan,area,"Pull the clock handle.",new Set(),[state]),result);
      assert.equal(preparedMove(plan,area,"Pull the clock handle if safe.",new Set(),[state]),undefined);
    }
    assert.ok(requestsControl(p,named));
    if(i===answer) {
      const party=benchmarkParty(2,3,BENCHMARK_PARTY),witnesses=party.map(h=>h.playerId!);
      const memory=emptyMemory();
      memory.mechanisms=[{...state,witnesses,progress:"The peg rests in the socket."}];
      const view={areaId:area,location:plan.areas.find(a=>a.id===area)!.name,witnesses};
      const quote=preparedPassage(p,result,party[0].name)!;
      const outcomes=[{action:0,status:"resolved" as const,quote}];
      const check=(recorded:boolean)=>checkStoryUpdate({outcomes,puzzle:recorded?result:undefined},
        quote,plan,memory,view,[],party,[`${named} firmly.`],[witnesses[0]]);
      assert.match(check(false)!,/requires a recorded move/);
      assert.equal(check(true),null);
    }
    assert.equal(preparedMove(plan,area,named,new Set(),[{...state,locked:true}]),undefined);
    for(const request of [`${named}.`,`${named.replace("'","’")} firmly.`,"Pull the handle firmly."])
      assert.deepEqual(preparedMove(plan,area,request,new Set(),[state]),result);
    for(const request of ["Pull the stranger's handle.",`${named} if the light is green.`,
        `${named} with Ada.`,`${named} firmly with the peg in the ${i===0?"right":"left"} socket.`])
      assert.equal(preparedMove(plan,area,request,new Set(),[state]),undefined);
    assert.equal(result.kind,i===answer?"solved":"test");
    assert.equal(locksBoard(p,result),i!==answer);
    if(i===answer) continue;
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

test("calling for aid beside a final operation neither rolls for the helper nor closes over a dying hero",async()=>{
  const generated=await generateScenario(christmas),{plan}=generated;
  const {play}=campaignLobby(christmas,generated),progress=play.progress!;
  const climax=plan.mainStory.climax!,areaId=plan.encounters[climax.encounterIndex].areaId;
  progress.currentAreaId=areaId;
  const party=benchmarkParty(3,3,BENCHMARK_PARTY);
  party.forEach((h,i)=>h.name=["Cora","Dax","Ben"][i]);
  party[2]={...party[2],hp:0,life:{status:"dying",successes:0,failures:1}};
  const view={areaId,location:plan.areas.find(a=>a.id===areaId)!.name,witnesses:party.map(h=>h.playerId!)};
  const memory=emptyMemory();
  memory.mechanisms=[{index:0,outcome:"solved",progress:"solved"}];
  const objective=climax.routes![1].objective!;
  const text="Pull the lantern cord and call for Dax to stabilize Ben.";
  const quote=objectivePassage(text,objective,"Cora")!;
  assert.match(quote,/Cora calls for Dax to stabilize Ben/);
  assert.equal(objectivePassage(text.replace("and call","if safe and call"),objective,"Cora"),undefined);
  const round:SkillCheckRound={party:true,actions:[{text,actionId:"finish",playerId:view.witnesses[0]}],results:[]};
  const turn={plan,progress,memory,party,view,round,stages:["climax" as const],victory:true,privateTurn:false,
    text:quote,update:{outcomes:[{action:0,quote,status:"resolved" as const}]},question:"Who helps Ben?"};
  assert.ok(assessTurn(turn).accepted);
  assert.ok(!assessTurn({...turn,victory:false}).accepted);
  assert.ok(!assessTurn({...turn,party:[party[0],party[2]]}).accepted);
  const saved=commitTurn(turn,true);
  assert.equal(saved.finale?.route,1);
  assert.equal(party[2].life?.status,"dying");
  assert.equal(preparedEnding({...play,narrative:saved},progress,turn.stages,true,view.witnesses,party),undefined);
  assert.ok(!assessTurn({...turn,memory:saved}).accepted);
});

const christmasTables=PREPARED_ADVENTURES[1].levels.flatMap(level=>
  Array.from({length:7},(_,i)=>({...christmas,levelRange:{min:level,max:level},partyRange:{min:i+2,max:i+2}})));
for(const input of [...christmasTables,brief])
test(`${input.preparedAdventure} L${input.levelRange.min} seats ${input.partyRange.min}: both paid and solved paths require battle and the selected outlet's own proof`,async()=>{
  const generated=await generateScenario(input),{plan}=generated;
  const climax=plan.mainStory.climax!,areaId=plan.encounters[climax.encounterIndex].areaId;
  const view={areaId,location:plan.areas.find(a=>a.id===areaId)!.name,witnesses:[..."abcdefgh"].slice(0,input.partyRange.min)};
  for (const outcome of ["solved","bypassed"] as const) for(const [route,{objective}] of climax.routes!.entries()) {
    const {play}=campaignLobby(input,generated),progress=play.progress!;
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
    if(outcome==="solved") {
      assert.ok(closing && closing.epilogue.split("\n\n").length>=3);
      const edited=structuredClone(play);
      const custom=`${plan.npcs[0].name} thanks the visitors. Later, the neighbours gather for supper.`;
      edited.plan!.mainStory.climax!.routes![route].objective!.aftermath=custom;
      assert.equal(preparedEnding(edited,progress,["climax"],true,view.witnesses)?.epilogue,custom);
    }
    if (outcome==="bypassed") assert.equal(closing,undefined);
    else if(input.preparedAdventure==="christmas-star") {
      assert.match(closing!.epilogue,route===0 ? /candles/ : /sunrise/);
      if(view.witnesses.length>=6) {
        const state={round:4,storyClimax:true,combatants:view.witnesses.map(()=>({kind:"pc",hp:3}))} as import("@dnd/shared").CombatState;
        for(const hero of state.combatants) hero.conditions=[];
        const quote=combatChallenge(plan,progress,state,"victory")!;
        const finish=()=>preparedEnding(play,progress,["climax"],true,view.witnesses)!.epilogue;
        assert.doesNotMatch(finish(),/victory march/);
        record(memory,{...view,witnesses:view.witnesses.slice(1)},"combat",quote.subject,quote.quote);
        assert.doesNotMatch(finish(),/victory march/);
        record(memory,view,"combat",quote.subject,quote.quote);
        assert.match(finish(),/victory march/);
        state.round=5;
        const late=combatChallenge(plan,progress,state,"victory")!;
        record(memory,view,"combat",late.subject,late.quote);
        assert.doesNotMatch(finish(),/victory march/);
      }
      if(input.partyRange.min!==2 || input.levelRange.min!==3) continue;
      const lost={...benchmarkParty(1,3,BENCHMARK_PARTY)[0],name:"Dax",playerId:"b",hp:0,life:{status:"dead" as const}};
      const ending=(hero:typeof lost)=>preparedEnding(play,progress,["climax"],true,view.witnesses,[hero])!.epilogue;
      assert.match(ending(lost),/Dax, who died/);
      const stable={...lost,life:{status:"stable" as const}};
      assert.match(preparedEnding(play,progress,["climax"],true,view.witnesses,[stable])!.epilogue,/Dax is breathing steadily/);
      assert.equal(ending({...lost,hp:4}),closing!.epilogue);
      assert.equal(ending({...lost,playerId:"elsewhere"}),closing!.epilogue);
      const pending=structuredClone(play);
      const survivor={...benchmarkParty(1,3,BENCHMARK_PARTY)[0],playerId:"a",name:"Ada"};
      const party=[survivor,lost];
      const finish=()=>preparedEnding(pending,progress,["climax"],true,view.witnesses,party);
      for(const playerId of view.witnesses) pending.narrative!.actions!.push({
        actionId:`search-${playerId}`,playerId,intent:"Search the shelves",location:"Toy Shop",
        status:"deferred",witnesses:view.witnesses});
      assert.equal(blockAfterDeath(pending,party,"victory"),true);
      assert.equal(finish(),undefined);
      const prompt=recoveryDecision(pending.narrative!,view.witnesses,["a"],true)!;
      assert.equal(prompt.playerId,"a");
      assert.equal(withdrawIntent(pending.narrative!,"a",prompt.suggestions[0],view.witnesses),"search-a");
      assert.match(finish()!.epilogue,/Dax, who died/);
      const task=plan.mainStory.milestones[0].skillChallenges![0];
      for(const status of ["success","failure"] as const){
        memory.branchResults=[{subject:"parcels",outcome:status}];
        const callback=()=>preparedEnding(play,progress,["climax"],true,view.witnesses)!.epilogue;
        assert.equal(callback(),closing!.epilogue);
        const evidence=status==="success"?task.success:task.setback;
        memory.actions!.push({actionId:"rescue",playerId:"b",intent:"Catch the parcels",location:"Cookie Square",
          status,evidence,check:"Roll recorded",witnesses:["b"]});
        assert.equal(callback(),closing!.epilogue);
        memory.actions!.at(-1)!.witnesses=view.witnesses;
        assert.match(callback(),status==="success"?/little flag/:/sticky parcel/);
        memory.actions!.pop();
      }
    } else {
      assert.match(closing!.epilogue,/Alden/);
      assert.match(closing!.epilogue,route===0 ? /unsafe/ : /remain stone/);
      memory.relationships=[{npc:plan.npcs.findIndex(n=>n.name==="Alden Hollis"),facet:"location",witnesses:view.witnesses,quote:"Alden has left the district."}];
      assert.equal(preparedEnding(play,progress,["climax"],true,view.witnesses),undefined);
    }
  }
});
