import assert from "node:assert/strict";
import test from "node:test";
import { encounterLayout } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "../src/combat-benchmark-party";
import { simulateMatchup } from "../src/combat-simulation";
import { representativeCombat } from "../src/representative-combat";

test("representative parties share a fixed encounter and retain the original benchmark", () => {
  const scenario = {
    layout: encounterLayout("close-quarters"),
    monsters: [{ kind: "animated_armor" as const, count: 1 }],
  };
  const { parties, average } = representativeCombat(scenario, 4, 3, 5, 42);
  const control = simulateMatchup({ ...scenario, party: benchmarkParty(4, 3, BENCHMARK_PARTY) }, "average", 5, 42);
  assert.equal(parties.length, 3);
  assert.equal(parties[0].metrics.rounds, control.meanRounds);
  assert.equal(parties[0].metrics.damageFraction, control.meanDamageFraction);
  assert.ok(average.enemyHpLostPerRound > 0);
  for(const {metrics:m} of parties) {
    assert.ok(m.allActed<=m.seatParticipation && m.seatParticipation<=1);
    assert.ok(m.allStandingWins+m.winsNeedingRescue<=m.wins+Number.EPSILON);
  }
  for (const key of Object.keys(average) as (keyof typeof average)[]) {
    assert.ok(Number.isFinite(average[key]));
    assert.equal(average[key], parties.reduce((sum, p) => sum + p.metrics[key], 0) / 3);
  }
});

test("short trials retain timeouts for every sample, even at a two-seat table", () => {
  const { parties, average } = representativeCombat({
    monsters: [{ kind: "stone_golem", count: 1 }], maxRounds: 1,
  }, 2, 2, 2, 19);
  assert.deepEqual(parties.map(p => p.classes), [["fighter", "cleric"], ["rogue", "wizard"], ["paladin", "bard"]]);
  assert.equal(average.unresolved, 1);
  assert.equal(average.wins, 0);
  assert.equal(average.allStandingWins,0);
  assert.equal(average.winsNeedingRescue,0);
});

test("winning can leave seats without a turn or a companion in need of rescue",()=>{
  const quick=representativeCombat({monsters:[{kind:"goblin",count:1}],difficulty:"standard"},8,5,5,211,false,4);
  assert.equal(quick.average.bonusWins,1);
  assert.equal(quick.average.wins,1);
  assert.equal(quick.average.allStandingWins,1);
  assert.ok(quick.average.seatParticipation>0 && quick.average.seatParticipation<1);
  assert.equal(quick.average.allActed,0);
  const long=representativeCombat({monsters:[{kind:"animated_armor",count:2}],difficulty:"standard"},4,3,5,211);
  assert.equal(long.average.allActed,1);
  assert.ok(long.average.winsNeedingRescue>0);
  assert.ok(long.average.allStandingWins<long.average.wins);
});
