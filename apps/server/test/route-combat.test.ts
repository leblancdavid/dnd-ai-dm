import { test } from "node:test";
import assert from "node:assert/strict";
import { NewCampaignSchema } from "@dnd/shared";
import { generateScenario } from "../src/scenario";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { routeCombat } from "../src/route-combat";

test("reviewed routes preserve enemy counts, cover branches and depleted-party safety",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-midnight-sleigh-express",
    oneOffHours:3,storyLanguage:"children",partyRange:{min:6,max:8},levelRange:{min:3,max:3}}));
  const heroes=benchmarkParty(7,3,BENCHMARK_PARTY);
  const reviewed=(seed:number)=>routeCombat(plan,heroes,"standard",seed,true,false,true);
  const primary=reviewed(75301);
  assert.deepEqual(primary.finale?.roster,["animated_armor","flying_sword","flying_sword"]);
  const alternate=reviewed(75303);
  assert.deepEqual(alternate.finale?.roster,Array(3).fill("flying_sword"));
  assert.deepEqual(alternate.patrol?.endingHp,alternate.finale?.startingHp);
  const large=benchmarkParty(8,3,BENCHMARK_PARTY);
  for(const cover of [true,false]) for(const difficulty of ["story","standard","challenging"] as const) {
    const direct=routeCombat(plan,large,difficulty,211,false,cover,true);
    assert.deepEqual(direct.finale?.roster,["animated_armor","animated_armor","flying_sword"]);
  }
  const finale=plan.encounters[plan.mainStory.climax!.encounterIndex];
  finale.prep!.reserveRosters=[{players:7,monsterKeys:Array(3).fill("ogre")}];
  assert.equal(reviewed(75303).outcome,"blocked-roster");
});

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
