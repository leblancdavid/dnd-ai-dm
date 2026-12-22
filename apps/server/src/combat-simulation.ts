import { DEFAULT_CAMPAIGN_DIFFICULTY, type Ability, type Campaign, type CampaignDifficulty, type Character, type Combatant, type CombatState, type EncounterLayout, type Player } from "@dnd/shared";
import {
  advanceTurn, characterWeapon, combatConditions, combatOutcome, currentCombatant, encounterBudget, hasUncannyDodge, lifeAtZero, pendingCombatReaction,
  reconcileSpellConditions, recoverOnInitiative, remainingSlots, resolveAttackReaction, resolveCombatDeathSave, resolveMonsterTurn,
  resolveSurprisedTurn, savingThrowModifier, scoreEncounter, shieldSpellSlots, spellSlotCapacity, spendSpellSlot,
  SHIELD_AC_BONUS, startCombat, syncHeroVitality, updateGrapples, type CombatOutcome, type MonsterGroup, type Rng,
} from "@dnd/rules-engine";
import { playHeroTurn } from "./combat-simulation-policy";
import { buildTools, type ToolContext } from "./tools";
import {castPartyHealing} from "./party-healing";

export const PLAYER_POLICIES = ["dumb", "average", "smart"] as const;
export type PlayerPolicy = typeof PLAYER_POLICIES[number];

export interface SimulationScenario {
  party: readonly Character[];
  monsters: readonly MonsterGroup[];
  difficulty?: CampaignDifficulty;
  layout?: EncounterLayout;
  maxRounds?: number;
  /** Let the smart policy spend limited offensive resources without saving them for later fights. */
  spendResourcesEarly?: boolean;
  /** Optional comparison only. Safety reviews must not assume players attempt Medicine. */
  attemptMedicine?: boolean;
  /** One volunteer per three seats, at most one mission action per hero. */
  protectMission?: boolean;
  /** Optional story recorder; bulk balance trials do not retain combat logs. */
  observeTurn?: (actor: Combatant, before: CombatState, after: CombatState) => void;
  observeExchange?: (actor: Combatant, before: CombatState, after: CombatState, reaction:boolean) => void;
  observeEnd?: (party: readonly Character[], state: CombatState) => void;
}

export const DEFAULT_SIMULATION_ROUNDS = 60;

type Rating = "easy" | "pressured" | "close" | "deadly" | "unresolved";

export interface BattleResult {
  outcome: Exclude<CombatOutcome, "ongoing"> | "timeout";
  rounds: number;
  damageTaken: number;
  damageFraction: number;
  lowestHpFraction: number;
  endingHpFraction: number;
  knockdowns: number;
  deaths: number;
  dyingAtEnd: number;
  fewestStanding: number;
  slotsSpent: number;
  slotLevelsSpent: number;
  actionSurgesSpent: number;
  secondWindsSpent: number;
  ragesSpent: number;
  inspirationsSpent: number;
  layOnHandsPointsSpent: number;
  rating: Rating;
  timeoutState?: {
    cap: "rounds" | "steps";
    survivors: { name: string; hp: number; zoneId?: string; conditions: string[] }[];
  };
}

// Mulberry32: stable 32-bit seeds, with a separate stream per trial.
export function simulationRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

const epoch = new Date(0).toISOString();
const campaign: Campaign = {
  id: "simulation", name: "Simulation", setting: "", tone: "", premise: "", summary: "",
  joinCode: "", createdAt: epoch, updatedAt: epoch,
};
const player: Player = {
  id: "simulation-player", campaignId: campaign.id, name: "Simulation",
  role: "player", characterId: null, createdAt: epoch,
};

// Explicit rehearsal policy only. Live players choose every cast themselves.
export function simulatePatrolHealing(heroes:readonly Character[],seed:number){
  let party=[...heroes];
  const context={campaign,actor:player,players:[player],rng:simulationRng(seed^0x515eed)};
  const casts:{casterId:string;targetId:string;spell:string;restored:number}[]=[];
  for(const injured of [...heroes].sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)){
    let target=party.find(h=>h.id===injured.id)!;
    while(target.hp*2<=target.maxHp){
      const healers=party.filter(h=>h.hp>0 && remainingSlots(h,1)>0);
      let healed=false;
      for(const caster of healers){
        for(const spell of ["cure_wounds","healing_word"] as const){
          const hit=castPartyHealing(context,party,caster,target,spell);
          if(!hit.ok) continue;
          party=hit.party;
          const next=party.find(h=>h.id===target.id)!;
          casts.push({...hit.cast,restored:next.hp-target.hp});
          healed=next.hp>target.hp;
          target=next;
          break;
        }
        if(healed) break;
      }
      if(!healed) break;
    }
  }
  return {party,casts};
}

function validateScenario({ party, monsters, maxRounds = DEFAULT_SIMULATION_ROUNDS }: SimulationScenario) {
  if (party.length === 0 || party.some(({ hp }) => hp <= 0) || new Set(party.map(({ id }) => id)).size !== party.length) {
    throw new Error("Simulation requires a party of conscious heroes with unique IDs.");
  }
  if (monsters.length === 0 || monsters.some(({ count }) => !Number.isSafeInteger(count) || count < 1)) {
    throw new Error("Simulation requires a non-empty monster roster with positive integer counts.");
  }
  if (!Number.isSafeInteger(maxRounds) || maxRounds < 1) throw new Error("maxRounds must be a positive integer.");
}

export function simulateBattle(scenario: SimulationScenario, policy: PlayerPolicy, seed: number): BattleResult {
  validateScenario(scenario);
  const { monsters, layout, difficulty = DEFAULT_CAMPAIGN_DIFFICULTY, maxRounds = DEFAULT_SIMULATION_ROUNDS } = scenario;
  const rng = simulationRng(seed);
  const startingParty = scenario.party.map((hero) => recoverOnInitiative(hero)?.character ?? hero);
  let party = startingParty;
  let combat = startCombat({ characters: party, monsters: [...monsters], layout, rng });
  const maxHp = party.reduce((total, hero) => total + hero.maxHp, 0);
  let lowestHpFraction = party.reduce((total, hero) => total + hero.hp, 0) / maxHp;
  let fewestStanding = party.length;
  let damageTaken = 0;
  let knockdowns = 0;
  const helpers=new Set(scenario.protectMission ? party.filter((_,i)=>i%3===0).map(h=>h.id) : []);
  let rounds = 0;

  const context: ToolContext = {
    campaign, actor: player, players: [player], difficulty, rng,
    get party() { return party; },
    get combat() { return combat; },
    get actingCharacter() {
      return party.find(({ id }) => id === currentCombatant(combat)?.id) ?? null;
    },
    appendSummary() {},
    saveCharacter(next) {
      party = party.map((hero) => hero.id === next.id ? next : hero);
    },
    saveCombat(next) {
      if (!next) throw new Error("Simulation lost its combat state.");
      combat = updateGrapples(reconcileSpellConditions(next));
      let standing = 0;
      let hp = 0;
      const fighters = new Map(combat.combatants.filter(({ kind }) => kind === "pc").map((fighter) => [fighter.id, fighter]));
      party = party.map((hero) => {
        const fighter = fighters.get(hero.id);
        if (!fighter) throw new Error(`Simulation lost hero ${hero.id}.`);
        damageTaken += Math.max(0, hero.hp - fighter.hp);
        if (hero.hp > 0 && fighter.hp === 0) knockdowns++;
        if (fighter.hp > 0 && !fighter.withdrawn) standing++;
        hp += fighter.hp;
        return syncHeroVitality(hero, fighter);
      });
      lowestHpFraction = Math.min(lowestHpFraction, hp / maxHp);
      fewestStanding = Math.min(fewestStanding, standing);
    },
  };
  const tools = buildTools(context);
  const opportunities = buildTools(context, undefined, false, { weaponAttack: { opportunity: true } });
  const heroSave = (target: Combatant, ability: Ability) => {
    const hero = party.find(({ id }) => id === target.id);
    return hero ? savingThrowModifier(hero, ability) : 0;
  };

  // Multiattack, recharge, and reaction steps can leave the active combatant unchanged.
  const maxSteps = maxRounds * combat.combatants.length * 20;
  for (let step = 0; step < maxSteps && combat.round <= maxRounds && combatOutcome(combat) === "ongoing"; step++) {
    rounds = combat.round;
    const active = currentCombatant(combat);
    if (!active || !combat.active) throw new Error("Ongoing simulation has no active combatant.");
    const pending = pendingCombatReaction(combat);
    const prior = combat;
    if (pending?.kind === "opportunity") {
      const result = opportunities.attack.resolve({ attackerId: pending.targetId, targetId: pending.attackerId });
      if (!result.ok) throw new Error(`Simulation opportunity attack failed: ${result.error}`);
    } else if (pending) {
      if (pending.kind !== "uncanny-dodge" && pending.kind !== "shield") {
        throw new Error(`Unexpected simulation reaction: ${pending.kind}.`);
      }
      const blockedByShield = pending.attack.natural !== 20 && pending.attack.total < pending.targetAc + SHIELD_AC_BONUS;
      const response = policy === "smart" && pending.kind === "shield" && !blockedByShield ? "pass" : pending.kind;
      const result = resolveAttackReaction(combat, response, rng, difficulty, heroSave);
      if (!result) throw new Error(`Could not resolve reaction ${pending.kind}.`);
      context.saveCombat(result.state);
      if (response === "shield") {
        const hero = party.find(({ id }) => id === pending.targetId)!;
        const rank = shieldSpellSlots(hero)[0]!;
        const spent = spendSpellSlot(hero, rank);
        if (!spent.ok) throw new Error(spent.error);
        context.saveCharacter(spent.character);
      }
    } else if (active.kind === "monster") {
      const result = resolveMonsterTurn(combat, rng, (target) => {
        if (policy === "dumb") return undefined;
        const hero = party.find(({ id }) => id === target.id);
        if (!hero) return undefined;
        if (hasUncannyDodge(hero)) return "uncanny-dodge";
        return shieldSpellSlots(hero).length ? "shield" : undefined;
      }, difficulty, (target) => {
        if (policy === "dumb") return false;
        const hero = party.find(({ id }) => id === target.id);
        return !!hero && !characterWeapon(hero).range;
      }, heroSave);
      if (!result) throw new Error("Monster turn did not resolve.");
      context.saveCombat(result.state);
    } else if (active.hp === 0) {
      const result = resolveCombatDeathSave(combat, rng);
      if (!result) throw new Error("Selected a downed hero who cannot roll a death save.");
      context.saveCombat(result.state);
    } else {
      const skipped = resolveSurprisedTurn(combat, rng);
      if (skipped) context.saveCombat(skipped.state);
      else {
        const before = combat;
        playHeroTurn(context, tools, policy, heroSave, rng, policy === "smart" && scenario.spendResourcesEarly,
          scenario.attemptMedicine,helpers.has(active.id));
        if(combat.layout?.tasks?.some(t=>t.completed && before.layout?.tasks?.some(b=>b.id===t.id && !b.completed)))
          helpers.delete(active.id);
        scenario.observeTurn?.(active,before,combat);
      }
    }
    scenario.observeExchange?.(active,prior,combat,!!pending);
  }

  const outcome = combatOutcome(combat);
  scenario.observeEnd?.(party,combat);
  let slotsSpent = 0;
  let slotLevelsSpent = 0;
  let startingSlotLevels = 0;
  let actionSurgesSpent = 0;
  let secondWindsSpent = 0;
  let ragesSpent = 0;
  let inspirationsSpent = 0;
  let layOnHandsPointsSpent = 0;
  for (const [index, hero] of party.entries()) {
    const initial = startingParty[index]!;
    for (const rank of spellSlotCapacity(initial).keys()) {
      const available = remainingSlots(initial, rank + 1);
      const spent = available - remainingSlots(hero, rank + 1);
      startingSlotLevels += available * (rank + 1);
      slotsSpent += spent;
      slotLevelsSpent += spent * (rank + 1);
    }
    actionSurgesSpent += (hero.supplies?.actionSurgeSpent ?? 0) - (initial.supplies?.actionSurgeSpent ?? 0);
    if (hero.supplies?.secondWindSpent && !initial.supplies?.secondWindSpent) secondWindsSpent++;
    ragesSpent += (hero.supplies?.rageSpent ?? 0) - (initial.supplies?.rageSpent ?? 0);
    inspirationsSpent += (hero.supplies?.inspirationSpent ?? 0) - (initial.supplies?.inspirationSpent ?? 0);
    layOnHandsPointsSpent += (hero.supplies?.layOnHandsSpent ?? 0) - (initial.supplies?.layOnHandsSpent ?? 0);
  }
  const deaths = party.filter((hero) => lifeAtZero(hero)?.status === "dead").length;
  const dyingAtEnd = party.filter((hero) => lifeAtZero(hero)?.status === "dying").length;
  const damageFraction = damageTaken / maxHp;
  let rating: Rating;
  if (outcome === "ongoing") rating = "unresolved";
  else if (outcome !== "victory" || deaths > 0) rating = "deadly";
  else if (knockdowns > 0 || lowestHpFraction <= 0.25) rating = "close";
  else if (damageFraction >= 0.25 || actionSurgesSpent > 0 || secondWindsSpent > 0 ||
    ragesSpent > 0 || inspirationsSpent > 0 || layOnHandsPointsSpent > 0 ||
    (startingSlotLevels > 0 && slotLevelsSpent / startingSlotLevels >= 0.25)) rating = "pressured";
  else rating = "easy";

  return {
    outcome: outcome === "ongoing" ? "timeout" : outcome,
    rounds, damageTaken, damageFraction, lowestHpFraction, knockdowns, deaths, dyingAtEnd, fewestStanding,
    endingHpFraction: party.reduce((total, hero) => total + hero.hp, 0) / maxHp,
    slotsSpent, slotLevelsSpent, actionSurgesSpent, secondWindsSpent, ragesSpent, inspirationsSpent, layOnHandsPointsSpent, rating,
    ...(outcome === "ongoing" && {
      timeoutState: {
        cap: combat.round > maxRounds ? "rounds" : "steps",
        survivors: combat.combatants.filter(({ hp, withdrawn }) => hp > 0 && !withdrawn)
          .map(c => ({ name:c.name, hp:c.hp, conditions:[...combatConditions(c)], zoneId:c.zoneId })),
      },
    }),
  };
}

function rateInterval(events: number, trials: number): [number, number] {
  const proportion = events / trials;
  const zSquared = 1.96 ** 2;
  const center = proportion + zSquared / (2 * trials);
  const margin = Math.sqrt(zSquared * (proportion * (1 - proportion) + zSquared / (4 * trials)) / trials);
  const scale = 1 + zSquared / trials;
  return [Math.max(0, (center - margin) / scale), Math.min(1, (center + margin) / scale)];
}

export function simulateMatchup(scenario: SimulationScenario, policy: PlayerPolicy, trials: number, seed: number) {
  if (!Number.isSafeInteger(trials) || trials < 1) throw new Error("trials must be a positive integer.");
  const trialSeeds = simulationRng(seed);
  const examples: Partial<Record<Rating, { battleSeed: number; result: BattleResult }>> = {};
  const results = Array.from({ length: trials }, () => {
    const battleSeed = Math.floor(trialSeeds() * 0x100000000);
    const result = simulateBattle(scenario, policy, battleSeed);
    examples[result.rating] ??= { battleSeed, result };
    return result;
  });
  const count = (test: (result: BattleResult) => boolean) => results.filter(test).length;
  const rate = (test: (result: BattleResult) => boolean) => count(test) / trials;
  const mean = (value: (result: BattleResult) => number) => results.reduce((total, result) => total + value(result), 0) / trials;
  const ratings = {
    easy: rate(({ rating }) => rating === "easy"),
    pressured: rate(({ rating }) => rating === "pressured"),
    close: rate(({ rating }) => rating === "close"),
    deadly: rate(({ rating }) => rating === "deadly"),
    unresolved: rate(({ rating }) => rating === "unresolved"),
  };
  const budget = encounterBudget(scenario.party, scenario.difficulty);
  const score = scoreEncounter(budget, scenario.monsters);

  return {
    policy, trials, seed, ratings, examples,
    winRate: rate(({ outcome }) => outcome === "victory"),
    firstRoundWinRate: rate(({ outcome, rounds }) => outcome === "victory" && rounds === 1),
    winInterval95: rateInterval(count(({ outcome }) => outcome === "victory"), trials),
    defeatRate: rate(({ outcome }) => outcome === "defeat"),
    deathRate: rate(({ deaths }) => deaths > 0),
    deathInterval95: rateInterval(count(({ deaths }) => deaths > 0), trials),
    knockdownRate: rate(({ knockdowns }) => knockdowns > 0),
    allDownRate: rate(({ fewestStanding }) => fewestStanding === 0),
    dyingAtEndRate: rate(({ dyingAtEnd }) => dyingAtEnd > 0),
    meanDamageFraction: mean(({ damageFraction }) => damageFraction),
    meanSlotsSpent: mean(({ slotsSpent }) => slotsSpent),
    meanSlotLevelsSpent: mean(({ slotLevelsSpent }) => slotLevelsSpent),
    meanActionSurgesSpent: mean(({ actionSurgesSpent }) => actionSurgesSpent),
    meanSecondWindsSpent: mean(({ secondWindsSpent }) => secondWindsSpent),
    meanRagesSpent: mean(({ ragesSpent }) => ragesSpent),
    meanInspirationsSpent: mean(({ inspirationsSpent }) => inspirationsSpent),
    meanLayOnHandsPointsSpent: mean(({ layOnHandsPointsSpent }) => layOnHandsPointsSpent),
    meanEndingHpFraction: mean(({ endingHpFraction }) => endingHpFraction),
    meanLowestHpFraction: mean(({ lowestHpFraction }) => lowestHpFraction),
    meanRounds: mean(({ rounds }) => rounds),
    partyXpTarget: budget.minimum, encounterAdjustedXp: score.adjustedXp, xpBand: score.difficulty,
    // An observed score for this matchup; 1 is a pressured fight. The XP scores above are predictions.
    pressureScore: ratings.unresolved > 0 ? null :
      0.5 * ratings.easy + ratings.pressured + 1.5 * ratings.close + 2 * ratings.deadly,
  };
}
