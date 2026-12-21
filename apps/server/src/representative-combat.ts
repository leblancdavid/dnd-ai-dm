import type { ClassName } from "@dnd/shared";
import { canTakeCombatAction, combatOutcome, lifeAtZero } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup, type SimulationScenario } from "./combat-simulation";
import { earnedTeamBonus } from "./story-roster";

// Order matters at small tables. Keep the original benchmark as a control.
export const combatProfiles = {
  balanced: BENCHMARK_PARTY,
  offense: ["rogue", "wizard", "fighter", "sorcerer"],
  support: ["paladin", "bard", "barbarian", "wizard"],
} satisfies Record<string, readonly ClassName[]>;

export function representativeCombat(
  scenario: Pick<SimulationScenario, "monsters" | "layout" | "difficulty" | "maxRounds">,
  players: number, level: number, trials: number, seed: number, weary = false, bonusRound?:number,
) {
  const parties = Object.entries(combatProfiles).map(([name, classes]) => {
    const party = benchmarkParty(players, level, classes, weary);
    let restored = 0, enemyLoss = 0;
    const acted=new Set<string>();
    let allActed=0, seatsActed=0, allStanding=0, rescueNeeded=0, bonusWins=0;
    const result = simulateMatchup({
      ...scenario, party,
      // Only normal hero turns count. A reaction or death save alone
      // doesn't give a seat the chance to choose an action.
      observeTurn(actor) { if(canTakeCombatAction(actor)) acted.add(actor.id); },
      observeEnd(heroes,state) {
        seatsActed+=acted.size;
        if(acted.size===heroes.length) allActed++;
        acted.clear();
        if(combatOutcome(state)!=="victory") return;
        if(bonusRound && earnedTeamBonus(state,bonusRound)) bonusWins++;
        if(heroes.every(h=>h.hp>0)) allStanding++;
        if(heroes.some(h=>lifeAtZero(h)?.status==="dying")) rescueNeeded++;
      },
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
      allActed:allActed/trials, seatParticipation:seatsActed/(players*trials),
      allStandingWins:allStanding/trials, winsNeedingRescue:rescueNeeded/trials,
      bonusWins:bonusWins/trials,
    } };
  });
  const average = { ...parties[0].metrics };
  for (const key of Object.keys(average) as (keyof typeof average)[]) {
    average[key] = parties.reduce((sum, p) => sum + p.metrics[key], 0) / parties.length;
  }
  return { parties, average };
}
