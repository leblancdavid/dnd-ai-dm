import assert from "node:assert/strict";
import test from "node:test";
import { benchmarkParty } from "../src/combat-benchmark-party";
import { simulationHealing } from "../src/story-simulation-healing";
import type { ToolContext } from "../src/tools";
import { CampaignPlanSchema, CampaignPlaySchema, RULESET } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { emptyMemory, trackActions } from "../src/story-state";
import { applyRoundEffects } from "../src/story-effects";

function setup() {
  const party=benchmarkParty(3,3,["fighter","cleric","rogue"]);
  const players=party.map(h=>({id:h.playerId!,characterId:h.id,role:"player" as const,
    name:h.name,campaignId:h.campaignId,createdAt:h.createdAt}));
  const [other,caster,target]=party;
  target.hp=0;
  target.name="Lin";
  const context:ToolContext={party,players,actor:players[0],actingCharacter:null,combat:null,
    campaign:{id:"simulation",name:"Trial",setting:"Marsh",tone:"Bright",premise:"Rescue",
      joinCode:"LOCAL",summary:"",createdAt:caster.createdAt,updatedAt:caster.createdAt},
    saveCharacter:()=>assert.fail(),saveCombat:()=>assert.fail(),appendSummary:()=>assert.fail()};
  const action={characterId:caster.id,playerId:caster.playerId!,text:"Cast Cure Wounds on Lin."};
  const cast={casterId:caster.id,targetId:target.id,spell:"cure_wounds" as const};
  const witnesses=players.map(p=>p.id);
  return {context,action,cast,witnesses,other,caster,target};
}

test("public healing uses the declared caster and spends once across retries",async()=>{
  const {context,action,cast,witnesses,other}=setup();
  const healing=simulationHealing(context,[action],witnesses)!;
  for(const wrong of [{casterId:other.id},{targetId:other.id},{spell:"healing_word" as const},{slotLevel:2}])
    assert.equal((await healing.tool.execute({...cast,...wrong})).ok,false);
  assert.equal(healing.receipt(),undefined);
  assert.equal(context.party[2].hp,0);
  const first=await healing.tool.execute(cast);
  assert.ok(first.ok);
  assert.equal(healing.receipt()?.result,first);
  assert.equal(await healing.tool.execute(cast),first);
  assert.equal(context.party[1].slotsUsed[0],1);
  assert.ok(context.party[2].hp>0);
});

test("Spare the Dying stabilizes once without a slot, waking the patient or healing",()=>{
  const {context,action,cast,witnesses,caster}=setup();
  caster.slotsUsed=[4,2];
  action.text="Cast Spare the Dying on Lin";
  const input={...cast,spell:"spare_the_dying" as const};
  const care=simulationHealing(context,[action],witnesses)!;
  assert.equal(care.tool.resolve({...input,slotLevel:1}).ok,false);
  const first=care.tool.resolve(input);
  assert.ok(first.ok,JSON.stringify(first));
  assert.equal(care.tool.resolve(input),first);
  assert.equal(context.party[2].life?.status,"stable");
  assert.equal(context.party[2].hp,0);
  assert.deepEqual(context.party[1].slotsUsed,[4,2]);
  assert.equal(simulationHealing(context,[action],witnesses)!.tool.resolve(input).ok,false);
});

test("an unknown cantrip cannot stabilize a dying patient",()=>{
  const {context,action,cast,witnesses,caster}=setup();
  caster.cantrips=["sacred_flame"];
  action.text="Use Spare the Dying on Lin.";
  const care=simulationHealing(context,[action],witnesses)!;
  assert.equal(care.tool.resolve({...cast,spell:"spare_the_dying"}).ok,false);
  assert.equal(care.receipt(),undefined);
  assert.equal(context.party[2].life,undefined);
});

test("no healing on speculation, ambiguous patients, missing seats or exhausted slots",()=>{
  const {context,action,cast,witnesses,other,caster}=setup();
  const attempt=()=>simulationHealing(context,[action],witnesses);
  assert.equal(simulationHealing(context,[action],witnesses.slice(0,2)),undefined);
  assert.equal(simulationHealing(context,[action,action],witnesses),undefined);
  assert.equal(simulationHealing(context,[{...action,playerId:witnesses[0]}],witnesses),undefined);
  action.text="Can I cast Cure Wounds on Lin?";
  assert.equal(attempt(),undefined);
  action.text="Use Healing Word on Lin";
  caster.slotsUsed=[4,2];
  const healing=attempt()!;
  assert.equal(healing.tool.resolve({...cast,spell:"healing_word"}).ok,false);
  assert.equal(healing.receipt(),undefined);
  assert.equal(context.party[2].hp,0);
  other.name="Lin";
  assert.equal(attempt(),undefined);
});

test("a witnessed cast completes the same healer's deferred request only with a matching recovery",()=>{
  const {context,action,cast,witnesses,caster}=setup();
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:3,max:3}} as const;
  const plan=CampaignPlanSchema.parse({...mockScenario(brief).blueprint,...brief,ruleset:RULESET});
  const {id:areaId,name:location}=plan.areas[0];
  const memory=emptyMemory();
  trackActions(memory,location,{party:true,actions:[{...action,actionId:"first",text:"Heal Lin"}],results:[]},
    [{action:0,status:"deferred",quote:"The healer pauses to choose a spell."}],undefined,false,false,witnesses);
  const result=simulationHealing(context,[action],witnesses)!.tool.resolve(cast);
  assert.ok(result.ok);
  const quote=`${caster.name} casts Cure Wounds on Lin. Lin wakes.`;
  const resolve=(receipt:unknown,audience=witnesses)=>{
    const next=structuredClone(memory);
    applyRoundEffects(next,{plan,party:context.party,actors:[caster.name],sharedArea:true,phase:"complete",
      progress:{currentAreaId:areaId,visitedAreaIds:[areaId],revision:0,travelledPaths:[],elapsedMinutes:0,exploration:[],quests:[]},
      view:{areaId,location,witnesses:audience},settledBefore:new Set(),battleWon:false,allowPreparation:false,
      round:{party:true,actions:[{...action,actionId:"second"}],results:[]},castResults:[receipt],
      outcomes:[{action:0,status:"resolved",quote}]});
    return CampaignPlaySchema.shape.narrative.parse(next)!.actions!.find(a=>a.actionId==="first")!;
  };
  for(const change of [{recovered:0},{targetId:caster.id},{casterId:cast.targetId},{spell:"healing_word"},{ok:false}])
    assert.equal(resolve({...result,...change}).status,"deferred");
  assert.equal(resolve(result,witnesses.slice(1)).status,"deferred");
  const closed=resolve(result);
  assert.equal(closed.status,"resolved");
  assert.equal(closed.fulfilledBy,"second");
  assert.equal(closed.evidence,quote);
});
