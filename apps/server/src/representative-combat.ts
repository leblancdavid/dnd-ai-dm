import type { ClassName } from "@dnd/shared";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup, type SimulationScenario } from "./combat-simulation";

// Order matters at small tables. Keep the original benchmark as a control.
const samples = {
  balanced: BENCHMARK_PARTY,
  offense: ["rogue", "wizard", "fighter", "sorcerer"],
  support: ["paladin", "bard", "barbarian", "wizard"],
} satisfies Record<string, readonly ClassName[]>;

export function representativeCombat(
  scenario: Pick<SimulationScenario, "monsters" | "layout" | "difficulty" | "maxRounds">,
  players: number, level: number, trials: number, seed: number, weary = false,
) {
  const parties = Object.entries(samples).map(([name, classes]) => {
    const party = benchmarkParty(players, level, classes, weary);
    let restored = 0, enemyLoss = 0;
    const result = simulateMatchup({
      ...scenario, party,
      observeExchange(_, before, after) {
        for (const fighter of after.combatants) {
          const prior = before.combatants.find(c => c.id === fighter.id);
          if (!prior) continue;
          if (fighter.kind === "pc") restored += Math.max(0, fighter.hp - prior.hp);
          if (fighter.kind === "monster") enemyLoss += Math.max(0, prior.hp - fighter.hp);
        }
      },
    }, "average", trials, seed);
    return { name, classes: party.map(hero => hero.className), metrics: {
      wins: result.winRate, deaths: result.deathRate, unresolved: result.ratings.unresolved,
      rounds: result.meanRounds, firstRoundWins: result.firstRoundWinRate,
      enemyHpLostPerRound: enemyLoss / (trials * result.meanRounds),
      heroHpRestored: restored / trials, damageFraction: result.meanDamageFraction,
      knockdowns: result.knockdownRate, close: result.ratings.close,
    } };
  });
  const average = { ...parties[0].metrics };
  for (const key of Object.keys(average) as (keyof typeof average)[]) {
    average[key] = parties.reduce((sum, p) => sum + p.metrics[key], 0) / parties.length;
  }
  return { parties, average };
}
