import { test } from "node:test";
import assert from "node:assert/strict";
import { NewCampaignSchema } from "@dnd/shared";
import { generateScenario } from "../src/scenario";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";
import { routeCombat } from "../src/route-combat";
import { combatProfiles } from "../src/representative-combat";
import { startCombat } from "@dnd/rules-engine";
import { recoveryReminder } from "../src/story-roster";

test("fresh parties can earn a tougher reviewed matchup without changing the announced count",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-gingerbread-uprising",
    oneOffHours:1,storyLanguage:"children",partyRange:{min:6,max:8},levelRange:{min:3,max:3}}));
  for(const size of [6,7]){
    const party=benchmarkParty(size,3,BENCHMARK_PARTY);
    const run=(difficulty:"story"|"standard"|"challenging")=>
      routeCombat(plan,party,difficulty,211,false,true,true).finale?.roster;
    const base=["animated_armor","flying_sword","flying_sword"];
    assert.deepEqual(run("story"),base);
    assert.deepEqual(run("standard"),size===6?base:["animated_armor","animated_armor","homunculus"]);
    assert.deepEqual(run("challenging"),["animated_armor","animated_armor",size===6?"homunculus":"flying_sword"]);
    const prep=plan.encounters[plan.mainStory.climax!.encounterIndex].prep!;
    const option=prep.reserveRosters!.find(r=>r.players===size && r.preferredFor==="challenging")!;
    option.monsterKeys=["ogre","ogre","ogre"];
    assert.deepEqual(run("challenging"),base);
    option.monsterKeys=["animated_armor"];
    assert.deepEqual(run("challenging"),base);
  }
});

test("a patrol recovery reminder neither heals nor treats a downed hero as walking",()=>{
  const state=startCombat({characters:benchmarkParty(2,3,BENCHMARK_PARTY),monsters:[{kind:"guard",count:1}]});
  assert.equal(recoveryReminder(state),undefined);
  const hero=state.combatants.find(c=>c.kind==="pc")!;
  hero.hp=1;
  assert.ok(recoveryReminder(state)?.includes(hero.name));
  assert.equal(hero.hp,1);
  hero.withdrawn=true;
  assert.equal(recoveryReminder(state),undefined);
  hero.withdrawn=false;
  hero.hp=0;
  assert.equal(recoveryReminder(state),undefined);
});

test("depleted parties without healing can face a reviewed reserve without assuming Medicine",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-nutcracker-night-watch",
    oneOffHours:4,storyLanguage:"children",partyRange:{min:6,max:8},levelRange:{min:3,max:3}}));
  for(const [size,seed] of [[6,41742],[8,41741]] as const){
    const heroes=benchmarkParty(size,3,combatProfiles.offense);
    const run=routeCombat(plan,heroes,"challenging",seed,true,false,true);
    assert.equal(run.outcome,"victory");
    assert.equal(run.finale?.roster.length,3);
    assert.ok(run.finale?.roster.includes("homunculus"));
    assert.equal(run.finale?.deaths,0);
    assert.equal(typeof run.finale?.bonusEarned,"boolean");
  }
});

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
  const rescue=routeCombat(plan,large,"story",211,false,true,true,false,true).finale?.objective;
  assert.equal(rescue?.result,"saved");
  assert.equal(rescue?.done,2);
  assert.equal(rescue?.byRound,8);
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
