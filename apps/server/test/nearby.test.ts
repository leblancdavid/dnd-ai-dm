import test from "node:test";
import assert from "node:assert/strict";
import {CampaignPlaySchema,NewCampaignSchema,THIEVES_TOOLS,characterSupplies,type NearbyAction,type PlayerDecision} from "@dnd/shared";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {campaignLobby} from "../src/campaign-lobby";
import {generateScenario} from "../src/scenario";
import {introduceSite,nearbyMenu,nearbyRound,nextNearbyCheck,resolveNearby} from "../src/nearby";
import {routeCombat} from "../src/route-combat";
import {siteRecall} from "../src/story-graph";
import {siteRequest,siteReturn,explorationCoda} from "../src/site-graph";
import {storyAdjudication} from "../src/story-adjudication";
import {caches,nearbyRooms,winterExploration} from "../src/adventures/nearby";
import {sceneSite} from "../src/adventures/scene-sites";

async function setup(cache=caches[0],wisdom=8){
  const input=NewCampaignSchema.parse({preparedAdventure:"remembered-glass",oneOffHours:1,levelRange:{min:3,max:3},
    partyRange:{min:2,max:4},storyLanguage:"adult"});
  const {play}=campaignLobby(input,await generateScenario(input));
  delete play.pendingOpening;
  play.session.status="active";
  play.session.difficulty="standard";
  const party=benchmarkParty(2,3,["fighter"]);
  for(const h of party){h.abilities.wis=wisdom;h.skills=[];}
  const room=play.plan!.nearby![0];
  room.cache=structuredClone(cache);
  // This fixture supplies its own site, independent of library upgrades.
  delete play.plan!.prepared;
  const d:PlayerDecision={playerId:null,id:"main",partyPlayerIds:party.map(h=>h.playerId!),question:"What now?",
    answers:[],suggestions:["Read the chalkboard"]};
  function act(options:NearbyAction[],success=false){
    d.answers=options.map((action,i)=>({playerId:party[i].playerId!,input:{kind:"explore",action}}));
    const {resume,round}=nearbyRound(play,d,party);
    let next;
    while((next=nextNearbyCheck(play,resume,round,party))){
      const {check}=next.skillCheck!;
      round.results.push({playerId:next.playerId!,summary:"check",success,total:success?20:1,
        ...("skill" in check?{skill:check.skill}:{tool:check.tool})});
    }
    return resolveNearby(play,resume,round,party,undefined,()=>0);
  }
  const intro=act(["look"]);
  assert.ok(intro.text.includes(room.cache.warning));
  assert.ok(intro.text.includes(room.details[0].finding));
  d.answers=[];
  return {party,play,room,d,act,intro};
}

test("an actual mirror gives one new angle after failure, even after leaving and reconsidering",async()=>{
  for(const cache of [caches[0],caches[2]]) {
    const {play,d,party,act,room}=await setup(cache);
    party[1].supplies={...characterSupplies(party[1]),inventory:[{item:"equipment:mirror-steel",quantity:1}]};
    const options=(i:number)=>nearbyMenu(play,d,party[i])?.options;
    const request=`I use my mirror to examine the ${cache.subject}.`;
    assert.equal(siteRequest(options(1),request),undefined);
    assert.match(act(["inspect","search"]).text,/another angle/);
    act(["leave"]);
    assert.equal(siteRequest(options(1),request),undefined);
    assert.match(act(["reconsider"]).text,/return/);
    assert.equal(siteRequest(options(0),request),undefined);
    assert.equal(siteRequest(options(1),request)?.action,"mirror");
    assert.equal(siteRequest(options(1),`${request} Then open it.`),undefined);
    assert.ok(!options(1)?.some(o=>o.action==="inspect" || o.action==="search"));
    act(["mirror"],true);
    assert.equal(play.progress!.nearby![0].status,"untouched");
    const result=act(["leave","mirror"],true);
    assert.ok(result.text.includes(cache.trap!.mechanism));
    assert.ok(!result.text.includes(cache.inside));
    assert.equal(play.progress!.nearby![0].status,"understood");
    act(["leave"]);
    act(["reconsider"]);
    assert.ok(options(0)?.some(o=>o.action==="bypass"));
    assert.equal(siteRequest(options(1),request),undefined);
    assert.ok(act(["bypass"]).text.includes(room.cache!.inside));
    assert.equal(play.progress!.nearby![0].status,"bypassed");
    assert.equal(act(["reconsider"]).events.length,0);
    assert.equal(play.progress!.nearby![0].status,"bypassed");
  }
});

test("triggered scenery ages with the game clock; the ending remembers a find without giving it again",async()=>{
  const {play,party,act,room}=await setup({...caches[0],gear:THIEVES_TOOLS});
  const seats=party.map(h=>h.playerId!);
  assert.equal(siteReturn(play.plan,play.progress,room.areaId),undefined);
  const result=act(["open"]);
  assert.equal(result.events.length,1);
  const saved=CampaignPlaySchema.parse(JSON.parse(JSON.stringify(play)));
  const site=saved.progress!.nearby![0],after=room.cache!.trap!.aftermath!;
  assert.equal(siteReturn(saved.plan,saved.progress,room.areaId),after.recent);
  saved.progress!.activityMinutes=10;
  assert.equal(siteReturn(saved.plan,saved.progress,room.areaId),after.later);
  assert.equal(explorationCoda(saved.plan!,saved.progress!,[seats[1]],party),undefined);
  const coda=explorationCoda(saved.plan!,saved.progress!,seats,party)!;
  assert.ok(coda.includes(party[0].name) && coda.includes("trap went off"));
  assert.equal(act(["open"]).updated,undefined);
  delete site.triggeredAt;
  assert.match(siteReturn(saved.plan,saved.progress,room.areaId)!,/set off/);
});

test("a survey can spot a trap before anyone touches it; missed signs still allow a risky find",async()=>{
  const cache={...caches[0],gear:THIEVES_TOOLS as typeof THIEVES_TOOLS};
  const alert=await setup(cache,20);
  assert.equal(alert.play.progress!.nearby![0].status,"noticed");
  assert.ok(alert.intro.text.includes(cache.trap!.sign));
  assert.equal(alert.intro.events.length,0);
  assert.equal(alert.intro.updated,undefined);
  const risky=await setup(cache);
  assert.ok(!risky.intro.text.includes(cache.trap!.sign));
  const opened=risky.act(["open","open"]);
  assert.equal(opened.events.length,1);
  assert.equal(opened.updated!.hp,risky.party[0].hp-1);
  assert.equal(characterSupplies(opened.updated!).inventory?.find(i=>i.item===THIEVES_TOOLS)?.quantity,1);
  assert.equal(risky.play.progress!.nearby![0].recipient,risky.party[0].playerId);
  assert.equal(risky.act(["open"]).updated,undefined);
  const safe=await setup({...cache,rank:10});
  const reward=safe.act(["open"]);
  assert.equal(reward.events.length,0);
  assert.ok(characterSupplies(reward.updated!).inventory?.some(i=>i.item===THIEVES_TOOLS));
});

test("roof choices follow the current area, including unvisited rooms from older saves",async()=>{
  const input=NewCampaignSchema.parse({preparedAdventure:"ready-missing-christmas-star",oneOffHours:1,
    levelRange:{min:3,max:3},storyLanguage:"children"});
  const {play}=campaignLobby(input,await generateScenario(input));
  play.session.status="active";
  delete play.pendingOpening;
  const d:PlayerDecision={playerId:null,id:"main",partyPlayerIds:["a"],question:"What now?",answers:[],suggestions:[]};
  const party=benchmarkParty(2,3,["fighter"]);
  d.partyPlayerIds=party.map(h=>h.playerId!);
  assert.deepEqual(nearbyMenu(play,d)!.options.map(o=>o.action),["look"]);
  const hook=play.plan!.areas[0].observations!.find(o=>o.factId==="curiosity")!;
  assert.equal(introduceSite(play,"start",d.partyPlayerIds,party,"Examine the iron hook",hook.finding),undefined);
  assert.ok(!play.progress!.nearby?.length);
  play.progress!.currentAreaId="trail";
  play.progress!.visitedAreaIds.push("trail");
  assert.deepEqual(nearbyMenu(play,d)!.options.map(o=>o.action),["look"]);
  const room=play.plan!.nearby!.find(r=>r.areaId==="trail")!;
  room.cache={...caches[1],rank:1};
  room.details=[{subject:"paper village",finding:"A paper house."}];
  const {round,resume}=nearbyRound(play,{...d,answers:[{playerId:d.partyPlayerIds[0],input:{kind:"explore",action:"look"}}]},party);
  const description=resolveNearby(play,resume,round,party).text;
  assert.match(description,/soot on the roof tiles/);
  assert.doesNotMatch(description,/mirror|chimney cover|hamper|paper village/);
  const roof=nearbyMenu(play,d);
  assert.ok(!roof?.options.some(o=>o.action==="search"));
  assert.deepEqual(nearbyMenu(CampaignPlaySchema.parse(play),d),roof);
});

test("only a linked local finding introduces a single object, without spending Look around",async()=>{
  for(const preparedAdventure of ["ready-reindeer-on-strike","ready-snow-globe-heist"]){
    const input=NewCampaignSchema.parse({preparedAdventure,oneOffHours:1,levelRange:{min:3,max:3},storyLanguage:"children"});
    const {play}=campaignLobby(input,await generateScenario(input));
    play.session.status="active";
    delete play.pendingOpening;
    const party=benchmarkParty(2,3,["fighter"]),seats=party.map(h=>h.playerId!);
    const area=play.plan!.areas[0],cache=play.plan!.nearby![0].cache!;
    const link=cache.glimpse!;
    const source=area.observations!.find(o=>o.factId===link.afterFact)!;
    const inspect=(intent=source.commands![0],fact=source.finding)=>introduceSite(play,area.id,seats,party,intent,fact);
    assert.equal(inspect("Inspect the door"),undefined);
    assert.equal(inspect(undefined,"The light is poor."),undefined);
    assert.ok(!play.progress!.nearby?.length);
    assert.equal(inspect(),link.line);
    assert.equal(inspect(),undefined);
    const saved=CampaignPlaySchema.parse(play);
    const recall=siteRecall(saved,area.id);
    assert.ok(recall && "object" in recall && recall.object===cache.subject);
    assert.deepEqual(saved.progress!.nearby![0].seen,[]);
    const d:PlayerDecision={playerId:null,id:"main",partyPlayerIds:seats,question:"What now?",answers:[],suggestions:[]};
    const options=nearbyMenu(saved,d)!.options.map(o=>o.action);
    assert.ok(options.includes("open") && options.includes("look"));
    const {round,resume}=nearbyRound(saved,{...d,answers:[{playerId:seats[0],input:{kind:"explore",action:"look"}}]},party);
    const {text}=resolveNearby(saved,resume,round,party);
    assert.ok(!text.includes(link.line) && !text.includes(cache.warning));
  }
});

test("a final lock keeps unrelated searches out of the scene but preserves an unfinished discovery",async()=>{
  for(const preparedAdventure of ["ready-missing-christmas-star","ready-midnight-sleigh-express"]){
    const input=NewCampaignSchema.parse({preparedAdventure,oneOffHours:1,levelRange:{min:3,max:3},storyLanguage:"children"});
    const {play}=campaignLobby(input,await generateScenario(input));
    play.session.status="active";
    delete play.pendingOpening;
    const party=benchmarkParty(2,3,["fighter"]);
    const seats=party.map(h=>h.playerId!);
    const d:PlayerDecision={playerId:null,id:"main",partyPlayerIds:seats,question:"What now?",answers:[],suggestions:[]};
    const areaId=play.progress!.currentAreaId=play.plan!.preparation!.puzzles.at(-1)!.areaId;
    play.progress!.visitedAreaIds.push(areaId);
    assert.equal(nearbyMenu(play,d),undefined);
    assert.equal(introduceSite(play,areaId,seats,party,"Inspect the controls","A screen."),undefined);
    assert.ok(!play.progress!.nearby?.length);
    // A player already submitted a survey before the save was upgraded.
    const room=play.plan!.nearby!.find(r=>r.areaId===areaId)!;
    if(!room.cache) room.cache={subject:"old case",warning:"A case stands open a crack.",inside:"Spare springs."};
    const {resume,round}=nearbyRound(play,{...d,answers:[{playerId:seats[0],input:{kind:"explore",action:"look"}}]},party);
    resolveNearby(play,resume,round,party);
    const restored=CampaignPlaySchema.parse(play);
    const actions=nearbyMenu(restored,d)!.options.map(o=>o.action);
    assert.ok(actions.includes("open") && actions.includes("inspect") && !actions.includes("look"));
    restored.progress!.nearby![0].status="opened";
    assert.equal(nearbyMenu(restored,d),undefined);
  }
});

test("a survey points to local puzzle evidence and reveals one observation per visit",async()=>{
  const input=NewCampaignSchema.parse({preparedAdventure:"ready-midnight-sleigh-express",oneOffHours:2,
    levelRange:{min:3,max:3},storyLanguage:"children"});
  const {play}=campaignLobby(input,await generateScenario(input));
  play.session.status="active";
  delete play.pendingOpening;
  const puzzle=play.plan!.preparation!.puzzles[0];
  play.progress!.currentAreaId=puzzle.areaId;
  const room=play.plan!.nearby!.find(r=>r.areaId===puzzle.areaId)!;
  const party=benchmarkParty(2,3,["fighter"]);
  const seats=party.map(h=>h.playerId!);
  const survey=()=>{
    const {round,resume}=nearbyRound(play,{playerId:null,id:"main",partyPlayerIds:seats,question:"What now?",
      answers:[{playerId:seats[0],input:{kind:"explore",action:"look"}}],suggestions:[]},party);
    return resolveNearby(play,resume,round,party).text;
  };
  const first=survey();
  assert.ok(first.includes(room.details[0].finding));
  assert.ok(!first.includes(room.details[1].finding));
  assert.ok(first.includes(puzzle.writtenSources![0]),first);
  assert.ok(!first.includes(puzzle.solution));
  const second=survey();
  assert.ok(second.includes(room.details[1].finding));
  assert.ok(room.details[1].reaction && second.includes(room.details[1].reaction));
  assert.ok(!second.includes(room.cache!.warning));
  play.session.storyDetail="concise";
  const third=survey();
  assert.ok(third.includes(room.details[2].finding));
  assert.ok(!third.includes(room.details[2].reaction!));
});

test("a failed inspection describes the visible obstacle and only offers a remaining lead",async()=>{
  for(const place of ["Hollybrook Bakery","Radio Hut"]) {
    const cache=sceneSite("start",place,1)!.cache!;
    const misses=[];
    for(const rank of [1,16]) {
      const {play,party,act,room}=await setup({...cache,rank});
      play.plan!.areas.find(a=>a.id===room.areaId)!.name=place;
      party[0].name="Verity Blazemark";
      const result=act(["inspect"]);
      const state=play.progress!.nearby![0];
      assert.equal(state.armed,rank===1);
      assert.equal(state.status,"untouched");
      assert.deepEqual(state.tried,["inspect"]);
      assert.ok(result.text.includes(`Verity studies the ${cache.subject}`));
      assert.match(result.text,/can’t tell whether it’s safe to open/);
      assert.ok(result.text.toLowerCase().includes(cache.searchLabel!.toLowerCase()));
      assert.match(result.text,place==="Hollybrook Bakery"?/Flour fills the narrow seam/:/burst of static/);
      for(const hidden of [cache.inside,cache.trap!.sign,cache.trap!.mechanism,cache.trap!.release])
        assert.ok(!result.text.includes(hidden));
      misses.push(result.text);
    }
    assert.equal(misses[0],misses[1]);
  }
  const concurrent=await setup();
  const opened=concurrent.act(["inspect","open"]);
  assert.doesNotMatch(opened.text,/You could|leave this for later/);
  assert.equal(opened.events.length,1);
  const known=await setup(caches[0],20);
  assert.match(known.act(["inspect"]).text,/how to avoid the danger/);
});

test("failure stays uncertain, an impatient pair only triggers once, and the journal survives parsing",async()=>{
  const {play,party,act,room}=await setup();
  const result=act(["inspect"]);
  assert.match(result.text,/can’t tell/);
  assert.doesNotMatch(result.text,/can see it’s safe|moves freely/);
  assert.equal(play.progress!.nearby![0].status,"untouched");
  const opened=act(["open","open"]);
  assert.equal(opened.events.length,1);
  assert.equal(opened.updated!.hp,party[0].hp-1);
  assert.ok(opened.text.includes(room.cache!.inside));
  assert.equal(act(["open"]).events.length,0);
  assert.equal(CampaignPlaySchema.parse(play).progress!.nearby![0].status,"triggered");
});

test("passive warning, real equipment, disarm and a safe retreat",async()=>{
  const {play,party,act,d}=await setup();
  party[1].abilities.wis=20;
  assert.equal(act(["open"]).events.length,0);
  assert.equal(play.progress!.nearby![0].status,"noticed");
  const disarm=()=>nearbyMenu(play,d,party[0])?.options.some(o=>o.action==="disarm");
  assert.equal(disarm(),false);
  const attempt="I disconnect the trigger with my thieves’ tools.";
  assert.equal(siteRequest(nearbyMenu(play,d,party[0])?.options,attempt),undefined);
  party[0].supplies={...characterSupplies(party[0]),inventory:[{item:THIEVES_TOOLS,quantity:1}]};
  assert.equal(disarm(),true);
  assert.equal(siteRequest(nearbyMenu(play,d,party[0])?.options,attempt)?.action,"disarm");
  assert.equal(siteRequest(nearbyMenu(play,d,party[0])?.options,attempt+" Then open it."),undefined);
  assert.equal(act(["disarm","open"],true).events.length,0);
  assert.equal(play.progress!.nearby![0].status,"disarmed");
  const other=await setup();
  other.act(["leave"]);
  assert.equal(other.play.progress!.nearby![0].status,"left");
  assert.equal(other.act(["open"]).events.length,0);
});

test("a different group can use a shared discovery without repeating the search",async()=>{
  const {play,d,act}=await setup();
  act(["inspect"],true);
  const away={...d,answers:[],partyPlayerIds:["other"]};
  const fresh=nearbyMenu(play,away)!;
  assert.ok(fresh.options.some(o=>o.action==="bypass"));
  assert.ok(!fresh.options.some(o=>o.action==="look" || o.action==="inspect"));
  assert.ok(nearbyMenu(play,d)?.options.some(o=>o.action==="bypass"));
  act(["bypass"]);
  assert.ok(!nearbyMenu(play,away)?.options.some(o=>o.action==="open"));
});

test("two equipped disarmers roll together; two failures cause just one save",async()=>{
  const {play,party,d,act}=await setup();
  act(["search"],true);
  for(const h of party) h.supplies={...characterSupplies(h),inventory:[{item:THIEVES_TOOLS,quantity:1}]};
  d.answers=d.partyPlayerIds.map(playerId=>({playerId,input:{kind:"explore",action:"disarm"}}));
  const {round,resume}=nearbyRound(play,d,party);
  const check=nextNearbyCheck(play,resume,round,party)!;
  assert.equal(check.skillCheck?.others?.length,1);
  CampaignPlaySchema.parse({...play,session:{...play.session,decision:check}});
  assert.equal(act(["disarm","disarm"]).events.length,1);
  assert.equal(play.progress!.nearby![0].status,"triggered");
});

test("inspection cannot erase a failed disarm and a mismatched roll grants nothing",async()=>{
  const {play,party,d,room,act}=await setup();
  assert.ok(!JSON.stringify(siteRecall(play,room.areaId)).includes(room.cache!.inside));
  const view={areaId:room.areaId,location:play.plan!.areas[0].name,witnesses:d.partyPlayerIds};
  const assess=()=>storyAdjudication({plan:play.plan,progress:play.progress!,party,view,
    stages:[],victory:false,allowInspection:false}).assess(room.cache!.inside,{});
  assert.match(assess().error??"",/not been revealed/);
  act(["search"],true);
  party[0].supplies={...characterSupplies(party[0]),inventory:[{item:THIEVES_TOOLS,quantity:1}]};
  d.answers=d.partyPlayerIds.map((playerId,i)=>({playerId,input:{kind:"explore",action:i?"inspect":"disarm"}}));
  const {round,resume}=nearbyRound(play,d,party);
  round.results=[
    {playerId:party[0].playerId!,tool:"Thieves’ tools",summary:"slipped",total:1,success:false},
    {playerId:party[1].playerId!,skill:"perception",summary:"studied",total:20,success:true},
  ];
  const before=structuredClone(play.progress);
  assert.throws(()=>resolveNearby(play,resume,round,party),/matching exploration roll/);
  assert.deepEqual(play.progress,before);
  round.results[1].skill="investigation";
  const result=resolveNearby(play,resume,round,party,undefined,()=>0);
  assert.equal(result.events.length,1);
  assert.equal(result.updated?.id,party[0].id);
  assert.equal(play.progress!.nearby![0].status,"triggered");
  assert.ok(result.text.includes(room.cache!.trap!.mechanism));
  assert.ok(JSON.stringify(siteRecall(play,room.areaId)).includes(room.cache!.inside));
  assert.doesNotMatch(assess().error??"",/not been revealed/);
});

test("safe containers stay safe when reinforcements arrive; sleeping powder advances the clock",async()=>{
  const {play,party,act}=await setup({...caches[0],rank:2});
  party.push(...benchmarkParty(6,5,["wizard"]));
  assert.equal(act(["open"]).events.length,0);
  assert.equal(play.progress!.nearby![0].status,"opened");
  const other=await setup(caches[3]);
  other.act(["open"]);
  assert.ok(other.play.progress!.activityMinutes!>0);
});

test("optional hazard policies carry damage into the real finale and preserve the benchmark party",async()=>{
  const input=NewCampaignSchema.parse({preparedAdventure:"ready-gingerbread-uprising",oneOffHours:4,
    partyRange:{min:2,max:8},levelRange:{min:3,max:3},storyLanguage:"children"});
  const {plan}=await generateScenario(input);
  const party=benchmarkParty(6,3,["fighter"]);
  const run=(policy:"cautious"|"mixed"|"reckless",seed:number)=>
    routeCombat(plan,party,"standard",seed,false,true,false,false,false,policy);
  assert.equal(run("cautious",6).traps?.triggered,0);
  const risky=Array.from({length:10},(_,i)=>run("reckless",i));
  assert.ok(risky.some(r=>r.traps!.damage>0));
  for(const r of risky){
    assert.equal(r.traps?.triggered,3);
    assert.equal(r.traps!.savesPassed+r.traps!.savesFailed,3);
    assert.equal(party[0].maxHp-r.finale!.startingHp[0],r.traps!.damage);
  }
  assert.ok(party.every(h=>h.hp===h.maxHp));
  assert.throws(()=>nearbyRooms(["pier"],4,winterExploration,0),/four unique/);
});
