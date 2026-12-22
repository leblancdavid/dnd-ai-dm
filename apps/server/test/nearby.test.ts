import test from "node:test";
import assert from "node:assert/strict";
import {CampaignPlaySchema,NewCampaignSchema,THIEVES_TOOLS,characterSupplies,type NearbyAction,type PlayerDecision} from "@dnd/shared";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {campaignLobby} from "../src/campaign-lobby";
import {generateScenario} from "../src/scenario";
import {nearbyMenu,nearbyRound,nextNearbyCheck,resolveNearby} from "../src/nearby";
import {routeCombat} from "../src/route-combat";
import {caches,nearbyRooms,winterExploration} from "../src/adventures/nearby";

async function setup(){
  const input=NewCampaignSchema.parse({preparedAdventure:"remembered-glass",oneOffHours:1,levelRange:{min:3,max:3},
    partyRange:{min:2,max:4},storyLanguage:"adult"});
  const {play}=campaignLobby(input,await generateScenario(input));
  delete play.pendingOpening;
  play.session.status="active";
  play.session.difficulty="standard";
  const party=benchmarkParty(2,3,["fighter"]);
  for(const h of party){h.abilities.wis=8;h.skills=[];}
  const room=play.plan!.nearby![0];
  room.cache=structuredClone(caches[0]);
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
  return {party,play,room,d,act};
}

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
  party[0].supplies={...characterSupplies(party[0]),inventory:[{item:THIEVES_TOOLS,quantity:1}]};
  assert.equal(disarm(),true);
  assert.equal(act(["disarm","open"],true).events.length,0);
  assert.equal(play.progress!.nearby![0].status,"disarmed");
  const other=await setup();
  other.act(["leave"]);
  assert.equal(other.play.progress!.nearby![0].status,"left");
  assert.equal(other.act(["open"]).events.length,0);
});

test("a different group must discover the mechanism before it can bypass it",async()=>{
  const {play,room,d,act}=await setup();
  act(["detail0","inspect"],true);
  const away={...d,answers:[],partyPlayerIds:["other"]};
  const fresh=nearbyMenu(play,away)!;
  assert.equal(fresh.warning,room.cache!.warning);
  assert.ok(fresh.options.some(o=>o.action==="detail0"));
  assert.ok(fresh.options.some(o=>o.action==="inspect"));
  assert.ok(!fresh.options.some(o=>o.action==="bypass"));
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

test("safe containers stay safe when reinforcements arrive; sleeping powder advances the clock",async()=>{
  const {play,party,act,room}=await setup();
  room.cache!.rank=2;
  act(["detail0"]);
  party.push(...benchmarkParty(6,5,["wizard"]));
  assert.equal(act(["open"]).events.length,0);
  assert.equal(play.progress!.nearby![0].status,"opened");
  const other=await setup();
  other.room.cache=caches[3];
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
    assert.equal(r.traps?.triggered,4);
    assert.equal(r.traps!.savesPassed+r.traps!.savesFailed,4);
    assert.equal(party[0].maxHp-r.finale!.startingHp[0],r.traps!.damage);
  }
  assert.ok(party.every(h=>h.hp===h.maxHp));
  assert.throws(()=>nearbyRooms(["pier"],4,winterExploration,0),/four unique/);
});
