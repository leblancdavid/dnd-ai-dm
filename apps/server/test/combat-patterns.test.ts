import assert from "node:assert/strict";
import { it } from "node:test";
import { CLASS_NAMES } from "@dnd/shared";
import { encounterLayout } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "../src/combat-benchmark-party";
import { classReplacements, studyCombatPatterns, summarizeCombatPatterns, type ReplacementClass } from "../src/combat-patterns";
import { simulateMatchup } from "../src/combat-simulation";

it("builds all supported classes and exercises the additional scripted resources", () => {
  const party = benchmarkParty(CLASS_NAMES.length, 5, CLASS_NAMES);
  assert.deepEqual(party.map(({ className }) => className), [...CLASS_NAMES]);
  const result = simulateMatchup({
    party: benchmarkParty(8, 5, ["ranger", "barbarian", "bard", "druid", "monk", "paladin", "sorcerer", "warlock"]),
    monsters: [{ kind: "satyr", count: 8 }], layout: encounterLayout("close-quarters"),
  }, "average", 20, 42);
  assert.ok(result.meanRagesSpent > 0);
  assert.ok(result.meanInspirationsSpent > 0);
  assert.ok(result.meanLayOnHandsPointsSpent > 0);
  assert.ok(result.meanSlotsSpent > 0);
});

it("samples distinct rosters within each family and compares every class on those exact fights", () => {
  const classes = Object.keys(classReplacements) as ReplacementClass[];
  assert.deepEqual(new Set([...BENCHMARK_PARTY, ...classes]), new Set(CLASS_NAMES));
  const study = studyCombatPatterns({
    players: 4, level: 5, layout: encounterLayout("close-quarters"), policy: "average",
    families: ["ranged", "durable"], classes, seed: 1729, trials: 8, rostersPerFamily: 2,
  });
  assert.equal(study.rows.length, 4);
  for (const row of study.rows) {
    assert.equal(row.swaps.length, classes.length);
    assert.ok(row.creatureTypes.length);
    for (const swap of row.swaps) {
      assert.equal(swap.result.encounterAdjustedXp, row.baseline.encounterAdjustedXp);
      assert.equal(swap.winDelta, swap.result.winRate - row.baseline.winRate);
    }
  }
  for (const family of ["ranged", "durable"]) {
    assert.equal(new Set(study.rows.filter((row) => row.family === family).map(({ key }) => key)).size, 2);
  }
  const uniqueRosters = new Set(study.rows.map(({ key }) => key)).size;
  const summary = summarizeCombatPatterns([study]);
  assert.equal(summary.simulatedBattles, uniqueRosters * (1 + classes.length) * study.trials);
  assert.ok(summary.classSummary.every(({ matchups }) => matchups === uniqueRosters));
});
