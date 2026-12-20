import assert from "node:assert/strict";
import test from "node:test";
import { benchmarkParty } from "../src/combat-benchmark-party";
import { simulationHealing } from "../src/story-simulation-healing";
import type { ToolContext } from "../src/tools";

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
