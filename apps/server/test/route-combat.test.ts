import { test } from "node:test";
import assert from "node:assert/strict";
import { NewCampaignSchema } from "@dnd/shared";
import { generateScenario } from "../src/scenario";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { routeCombat } from "../src/route-combat";

test("patrol injuries carry forward and a downed party member requires recovery",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-gift-of-thaw",
    oneOffHours:4,storyLanguage:"children",partyRange:{min:6,max:6},levelRange:{min:3,max:3}}));
  const heroes=benchmarkParty(6,3,BENCHMARK_PARTY);
  const before=structuredClone(heroes);
  const run=(seed:number,patrol:boolean,cover:boolean)=>routeCombat(plan,heroes,"challenging",seed,patrol,cover);
  const stopped=run(75312,true,false);
  assert.equal(stopped.outcome,"recovery-needed");
  assert.equal(stopped.finale,undefined);
  assert.ok(stopped.patrol?.endingHp.includes(0));
  const direct=run(75312,false,false);
  assert.equal(direct.patrol,undefined);
  assert.deepEqual(direct.finale?.startingHp,heroes.map(h=>h.hp));
  const continued=run(75301,true,true);
  assert.ok(continued.finale && continued.patrol);
  assert.deepEqual(continued.finale.startingHp,continued.patrol.endingHp);
  assert.deepEqual(continued.patrol,run(75301,true,false).patrol);
  assert.deepEqual(heroes,before);
  assert.throws(()=>routeCombat({...plan,oneOffRoute:[]},heroes,"standard",1,true,false),/patrol/);
});
