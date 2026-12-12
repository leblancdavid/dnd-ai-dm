import { DEFAULT_CAMPAIGN_DIFFICULTY, type CampaignDifficulty, type ClassName, type EncounterLayout } from "@dnd/shared";
import { BESTIARY, MONSTER_KEYS, encounterBudget, randomEncounter, type Monster, type MonsterGroup } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup, simulationRng, type PlayerPolicy } from "./combat-simulation";

export const creatureFamilies = {
  swarm: (monster: Monster) => monster.packTactics || (monster.hp <= 12 && monster.xp <= 50),
  bruiser: (monster: Monster) => monster.meleeSequence || (monster.meleeAttacks ?? 0) >= 2,
  ranged: (monster: Monster) => monster.rangedAttack,
  spellcaster: (monster: Monster) => monster.spellcasting,
  breath: (monster: Monster) => monster.breath,
  durable: (monster: Monster) => monster.undeadFortitude || monster.magicResistance ||
    monster.damageResistances?.length || monster.damageImmunities?.length,
  controller: (monster: Monster) => monster.grapple || monster.knockdownDc ||
    monster.alternateMelee?.some(({ grapple, knockdownDc }) => grapple || knockdownDc),
};
export type CreatureFamily = keyof typeof creatureFamilies;

export const classReplacements = {
  barbarian: "fighter",
  bard: "cleric",
  druid: "cleric",
  monk: "rogue",
  paladin: "fighter",
  ranger: "rogue",
  sorcerer: "wizard",
  warlock: "wizard",
} as const satisfies Partial<Record<ClassName, ClassName>>;
export type ReplacementClass = keyof typeof classReplacements;

type Matchup = ReturnType<typeof simulateMatchup>;
type MatchupMetrics = Pick<Matchup, "winRate" | "deathRate" | "knockdownRate" | "meanDamageFraction" | "pressureScore" | "xpBand" | "encounterAdjustedXp"> & {
  timeoutRate: number;
};

function metrics(result: Matchup): MatchupMetrics {
  const { winRate, deathRate, knockdownRate, meanDamageFraction, pressureScore, xpBand, encounterAdjustedXp } = result;
  return { winRate, deathRate, knockdownRate, meanDamageFraction, pressureScore, xpBand, encounterAdjustedXp, timeoutRate: result.ratings.unresolved };
}

const rosterKey = (roster: readonly MonsterGroup[]) => roster.map(({ kind, count }) => `${kind}:${count}`).join(",");
const average = <T>(rows: readonly T[], value: (row: T) => number) =>
  rows.reduce((sum, row) => sum + value(row), 0) / rows.length;

export function studyCombatPatterns(options: {
  players: number;
  level: number;
  difficulty?: CampaignDifficulty;
  layout?: EncounterLayout;
  maxRounds?: number;
  weary?: boolean;
  policy: PlayerPolicy;
  families: readonly CreatureFamily[];
  classes: readonly ReplacementClass[];
  rostersPerFamily: number;
  trials: number;
  seed: number;
}) {
  const { players, level, difficulty = DEFAULT_CAMPAIGN_DIFFICULTY, layout, maxRounds, weary,
    policy, families, classes, rostersPerFamily, trials, seed } = options;
  if (!Number.isSafeInteger(players) || players < BENCHMARK_PARTY.length) {
    throw new Error("Class comparisons need at least four players, one for each baseline role.");
  }
  if (!Number.isSafeInteger(rostersPerFamily) || rostersPerFamily < 1) {
    throw new Error("rostersPerFamily must be a positive integer.");
  }
  const party = benchmarkParty(players, level, BENCHMARK_PARTY, weary);
  const replacements = classes.map((added) => {
    const removed = classReplacements[added];
    const lineup = party.map(({ className }) => className);
    lineup[lineup.indexOf(removed)] = added;
    return { added, removed, party: benchmarkParty(players, level, lineup, weary) };
  });
  const drawn = simulationRng(seed);
  const budget = encounterBudget(party, difficulty);
  const baselines = new Map<string, MatchupMetrics>();
  const variants = new Map<string, MatchupMetrics>();
  const missing: CreatureFamily[] = [];
  const rows = [];
  for (const family of families) {
    // Each roster is tagged by its sampled family; monsters can belong to more than one family.
    const pool = MONSTER_KEYS.filter((key) => creatureFamilies[family](BESTIARY[key]));
    const seen = new Set<string>();
    for (let draw = 0; seen.size < rostersPerFamily && draw < rostersPerFamily * 3; draw++) {
      const encounter = randomEncounter(party, difficulty, pool, drawn);
      if (!encounter) break;
      const monsters = encounter.monsters;
      const key = rosterKey(monsters);
      if (seen.has(key)) continue;
      seen.add(key);
      const scenario = { party, monsters, difficulty, layout, maxRounds };
      const baseline = baselines.get(key) ?? metrics(simulateMatchup(scenario, policy, trials, seed));
      baselines.set(key, baseline);
      const swaps = replacements.map(({ added, removed, party: replacement }) => {
        const variantKey = `${key}|${added}`;
        const result = variants.get(variantKey) ??
          metrics(simulateMatchup({ ...scenario, party: replacement }, policy, trials, seed));
        variants.set(variantKey, result);
        return {
          added, removed, result,
          winDelta: result.winRate - baseline.winRate,
          deathDelta: result.deathRate - baseline.deathRate,
          knockdownDelta: result.knockdownRate - baseline.knockdownRate,
          damageDelta: result.meanDamageFraction - baseline.meanDamageFraction,
        };
      });
      const creatureTypes = [...new Set(monsters.map(({ kind }) => (BESTIARY[kind] as Monster).creatureType ?? "unknown"))];
      rows.push({ family, key, monsters, creatureTypes, baseline, swaps, matchesXpBand: baseline.xpBand === budget.target });
    }
    if (!seen.size) missing.push(family);
  }
  return {
    players, level, difficulty, policy, trials, seed, rows, missing,
    simulatedBattles: (baselines.size + variants.size) * trials,
  };
}

export function summarizeCombatPatterns(studies: readonly ReturnType<typeof studyCombatPatterns>[]) {
  const rows = studies.flatMap((study, index) => study.rows.map((row) => ({ ...row, study: index })));
  const familySummary = [...new Set(rows.map(({ family }) => family))].map((family) => {
    const sample = rows.filter((row) => row.family === family);
    return {
      family, matchups: sample.length, inXpBand: sample.filter(({ matchesXpBand }) => matchesXpBand).length,
      winRate: average(sample, ({ baseline }) => baseline.winRate),
      deathRate: average(sample, ({ baseline }) => baseline.deathRate),
      knockdownRate: average(sample, ({ baseline }) => baseline.knockdownRate),
      timeoutRate: average(sample, ({ baseline }) => baseline.timeoutRate),
    };
  });
  // A roster in multiple families is still only one class comparison per scenario.
  const distinct = [...new Map(rows.map((row) => [`${row.study}|${row.key}`, row])).values()];
  const swaps = distinct.flatMap(({ baseline, swaps }) =>
    swaps.filter(({ result }) => baseline.timeoutRate === 0 && result.timeoutRate === 0));
  const classSummary = [...new Set(swaps.map(({ added }) => added))].map((added) => {
    const sample = swaps.filter((swap) => swap.added === added);
    return {
      added, removed: classReplacements[added], matchups: sample.length,
      winDelta: average(sample, (row) => row.winDelta),
      deathDelta: average(sample, (row) => row.deathDelta),
      knockdownDelta: average(sample, (row) => row.knockdownDelta),
      damageDelta: average(sample, (row) => row.damageDelta),
    };
  });
  return {
    familySummary, classSummary,
    unresolvedComparisons: distinct.reduce((total, row) => total + row.swaps.length, 0) - swaps.length,
    simulatedBattles: studies.reduce((total, row) => total + row.simulatedBattles, 0),
  };
}
