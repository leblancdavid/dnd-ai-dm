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
});
