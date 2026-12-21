import assert from "node:assert/strict";
import { it } from "node:test";
import type { Character, ClassName } from "@dnd/shared";
import { createCharacterDraft, encounterLayout, normalizePreparedSpells, type SpellKey } from "@dnd/rules-engine";
import { PLAYER_POLICIES, simulateBattle, simulateMatchup, type SimulationScenario } from "../src/combat-simulation";
import { benchmarkParty } from "../src/combat-benchmark-party";
import { combatProfiles } from "../src/representative-combat";

it("compares legal emergency Medicine against the unchanged no-aid baseline",()=>{
  const run=(attemptMedicine?:boolean)=>{
    let stabilized=0;
    const battle=simulateBattle({party:benchmarkParty(8,3,combatProfiles.offense),difficulty:"standard",
      monsters:[{kind:"animated_armor",count:2},{kind:"flying_sword",count:1}],
      layout:encounterLayout("close-quarters"),attemptMedicine,
      observeTurn(actor,before,after){
        for(const c of after.combatants){
          const prior=before.combatants.find(p=>p.id===c.id);
          if(c.life?.status!=="stable" || prior?.life?.status!=="dying") continue;
          assert.ok(prior.life.failures>0);
          assert.notEqual(c.id,actor.id);
          assert.equal(c.hp,0);
          stabilized++;
        }
      }},"average",41744);
    return {deaths:battle.deaths,stabilized};
  };
  assert.deepEqual(run(),{deaths:1,stabilized:0});
  const aid=run(true);
  assert.equal(aid.deaths,0);
  assert.ok(aid.stabilized>0);
});

function hero(className: ClassName, level: number, preparedSpells: SpellKey[] = []): Character {
  return normalizePreparedSpells({
    ...createCharacterDraft({ name: className, ancestry: "Human", className, level }),
    id: className, playerId: className, campaignId: "test",
    createdAt: new Date(0).toISOString(), preparedSpells,
  });
}

const party = [
  hero("fighter", 5), hero("cleric", 5, ["healing_word", "guiding_bolt"]),
  hero("rogue", 5), hero("wizard", 5, ["magic_missile", "shield", "fireball"]),
];
const scenario: SimulationScenario = {
  party, monsters: [{ kind: "satyr", count: 7 }], layout: encounterLayout("close-quarters"),
};

it("replays mixed-party battles without global randomness, and preserves input sheets", (t) => {
  const initial = structuredClone(scenario);
  t.mock.method(Math, "random", () => { throw new Error("Unseeded combat roll"); });
  for (const policy of PLAYER_POLICIES) {
    assert.deepEqual(simulateMatchup(scenario, policy, 12, 413), simulateMatchup(scenario, policy, 12, 413));
  }
  assert.deepEqual(scenario, initial);
});

it("separates party wins, casualties, and sustained damage despite healing", () => {
  const results = Array.from({ length: 64 }, (_, seed) => simulateBattle(scenario, "average", seed));
  assert.ok(results.some(({ outcome, knockdowns, rating }) =>
    outcome === "victory" && knockdowns > 0 && rating === "close"));
  const deadlyFight = { ...scenario, monsters: [{ kind: "satyr", count: 12 }] } satisfies SimulationScenario;
  const deadlyResults = Array.from({ length: 12 }, (_, seed) => simulateBattle(deadlyFight, "average", seed));
  assert.ok(deadlyResults.some(({ deaths, rating }) => deaths > 0 && rating === "deadly"));
  assert.ok(results.some(({ secondWindsSpent, damageFraction, endingHpFraction }) =>
    secondWindsSpent > 0 && damageFraction > 1 - endingHpFraction));
  assert.ok(results.some(({ slotsSpent }) => slotsSpent > 0));
  const dumb = simulateMatchup(scenario, "dumb", 64, 42);
  const average = simulateMatchup(scenario, "average", 64, 42);
  assert.ok(average.winRate > dumb.winRate);
  assert.ok(average.meanSlotsSpent > dumb.meanSlotsSpent);
});

it("finds lower pressure for the smaller roster, holding other inputs fixed", () => {
  const smaller = simulateMatchup({ ...scenario, monsters: [{ kind: "satyr", count: 5 }] }, "average", 96, 42);
  const larger = simulateMatchup(scenario, "average", 96, 42);
  assert.ok(smaller.pressureScore !== null && larger.pressureScore !== null);
  assert.ok(smaller.pressureScore < larger.pressureScore);
  assert.ok(smaller.knockdownRate < larger.knockdownRate);
  assert.ok(larger.winInterval95[0]! <= larger.winRate && larger.winInterval95[1]! >= larger.winRate);
});

it("uses the highest available damage slot in the one-off opening round", () => {
  const opening: SimulationScenario = {
    party: [hero("cleric", 3, ["guiding_bolt"])],
    monsters: [{ kind: "gray_ooze", count: 1 }],
    maxRounds: 1,
  };
  const ordinary = simulateBattle(opening, "smart", 1);
  const oneOff = simulateBattle({ ...opening, spendResourcesEarly: true }, "smart", 1);
  assert.equal(ordinary.slotsSpent, 1);
  assert.equal(ordinary.slotLevelsSpent, 1);
  assert.equal(oneOff.slotsSpent, 1);
  assert.equal(oneOff.slotLevelsSpent, 2);
});

it("committing spells overrides conservation against small targets",()=>{
  const scenario:SimulationScenario={
    party:[hero("wizard",4,["magic_missile"])],
    monsters:[{kind:"homunculus",count:3}],maxRounds:1,
  };
  assert.equal(simulateBattle(scenario,"smart",1).slotsSpent,0);
  assert.equal(simulateBattle({...scenario,spendResourcesEarly:true},"smart",1).slotsSpent,1);
});

it("timeout evidence includes incapacitating effects on a hero with positive HP",()=>{
  const layout=encounterLayout("close-quarters");
  layout.zones.find(z=>z.id===layout.partyStart)!.halfCover=true;
  const result=simulateBattle({party:benchmarkParty(2,3,["paladin","bard"]),layout,difficulty:"standard",
    monsters:[{kind:"homunculus",count:3}]},"average",1754290738);
  assert.equal(result.outcome,"timeout");
  assert.ok(result.timeoutState?.survivors.some(s=>s.hp>0 && s.conditions.includes("poisoned") &&
    s.conditions.includes("unconscious")));
});

it("reports a capped battle as unresolved instead of assigning it a pressure score", () => {
  const longFight: SimulationScenario = {
    party: [hero("fighter", 5)], monsters: [{ kind: "ogre", count: 2 }], maxRounds: 1,
  };
  const result = simulateMatchup(longFight, "average", 8, 42);
  assert.ok(result.ratings.unresolved > 0);
  assert.equal(result.pressureScore, null);
  const example = result.examples.unresolved!;
  assert.equal(example.result.timeoutState?.cap, "rounds");
  assert.deepEqual(simulateBattle(longFight, "average", example.battleSeed), example.result);
  assert.throws(() => simulateBattle({ ...longFight, monsters: [] }, "average", 42), /non-empty monster/);
});
