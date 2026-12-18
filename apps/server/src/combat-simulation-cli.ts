import { parseArgs } from "node:util";
import { ClassNameSchema, EncounterPresetSchema, type CampaignDifficulty } from "@dnd/shared";
import {
  balanceEncounter, encounterLayout, isMonsterKey, randomEncounter, type MonsterGroup,
} from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { representativeCombat } from "./representative-combat";
import { classReplacements, creatureFamilies, studyCombatPatterns, summarizeCombatPatterns, type CreatureFamily, type ReplacementClass } from "./combat-patterns";
import { DEFAULT_SIMULATION_ROUNDS, PLAYER_POLICIES, simulateMatchup, simulationRng } from "./combat-simulation";
import { drawEncounterCandidates, selectEncounter } from "./encounter-selection";

const { values } = parseArgs({
  options: {
    players: { type: "string" },
    levels: { type: "string" },
    difficulties: { type: "string" },
    policies: { type: "string" },
    classes: { type: "string" },
    trials: { type: "string", default: "100" },
    "max-rounds": { type: "string", default: String(DEFAULT_SIMULATION_ROUNDS) },
    seed: { type: "string", default: "42" },
    rosters: { type: "string" },
    monsters: { type: "string", multiple: true },
    select: { type: "boolean" },
    patterns: { type: "boolean" },
    representative: { type: "boolean" },
    families: { type: "string" },
    pool: { type: "string" },
    "validation-trials": { type: "string" },
    layout: { type: "string", default: "close-quarters" },
    weary: { type: "boolean" },
    balance: { type: "boolean" },
    "same-roster": { type: "boolean" },
    json: { type: "boolean" },
  },
});

function integer(text: string, name: string, min: number, max: number) {
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}: ${text}`);
  }
  return value;
}

if (values.patterns && (values.select || values.monsters || values.balance || values["same-roster"] || values.pool)) {
  throw new Error("--patterns draws the same roster for each class comparison; omit roster and selection options.");
}
if (!values.patterns && values.families) throw new Error("--families requires --patterns.");
const classes = values.patterns ? BENCHMARK_PARTY : values.classes?.split(",").map((key) => ClassNameSchema.parse(key)) ?? BENCHMARK_PARTY;
const replacementClasses = (Object.keys(classReplacements) as ReplacementClass[]).filter((key) => !values.classes || values.classes.split(",").includes(key));
if (values.patterns && values.classes && replacementClasses.length !== new Set(values.classes.split(",")).size) {
  throw new Error(`--patterns --classes accepts replacement classes only: ${Object.keys(classReplacements).join(", ")}.`);
}
const families = (Object.keys(creatureFamilies) as CreatureFamily[]).filter((family) => !values.families || values.families.split(",").includes(family));
if (values.families && families.length !== new Set(values.families.split(",")).size) {
  throw new Error(`Available encounter families: ${Object.keys(creatureFamilies).join(", ")}.`);
}
if (values.representative && (!values.monsters || values.patterns || values.select || values.classes ||
    values.policies || values.balance || values["same-roster"])) {
  throw new Error("--representative needs fixed --monsters and uses its own parties and average tactics.");
}
const focused = values.select || values.patterns || values.representative;
const difficulties = (values.difficulties ?? (focused ? "standard" : "story,standard,challenging")).split(",").map((difficulty): CampaignDifficulty => {
  if (difficulty === "story" || difficulty === "standard" || difficulty === "challenging") return difficulty;
  throw new Error(`Unknown difficulty: ${difficulty}`);
});
const policies = (values.policies ?? (values.patterns ? "average" : PLAYER_POLICIES.join(","))).split(",").map((key) => {
  const policy = PLAYER_POLICIES.find((candidate) => candidate === key);
  if (!policy) throw new Error(`Unknown player policy: ${key}`);
  return policy;
});
const fixedRosters = values.monsters?.map((value) => {
  const roster = value.split(",").map((entry): MonsterGroup => {
    const [kind, count, extra] = entry.split(":");
    if (!kind || !isMonsterKey(kind) || extra !== undefined) throw new Error(`Expected monster_key:count, got ${entry}`);
    return { kind, count: integer(count ?? "1", "monster count", 1, 18) };
  });
  if (roster.length > 3 || roster.reduce((total, { count }) => total + count, 0) > 18) {
    throw new Error("Use no more than three monster groups and eighteen monsters per roster.");
  }
  return roster;
});
if (values.balance && !fixedRosters) throw new Error("--balance requires --monsters.");
if (values.select && (values.balance || values["same-roster"] || values.policies)) {
  throw new Error("--select uses the average policy and evaluates supplied rosters as given; omit --policies, --balance, and --same-roster.");
}
if (!values.select && (values.pool || values["validation-trials"])) {
  throw new Error("--pool and --validation-trials require --select.");
}
if (values.pool && fixedRosters) throw new Error("Choose --pool to generate candidates or --monsters for fixed candidates.");
const pool = values.pool?.split(",").map((kind) => {
  if (!isMonsterKey(kind) || kind === "bystander") throw new Error(`Unknown or noncombat monster: ${kind}`);
  return kind;
});

const layout = values.layout === "none" ? undefined : encounterLayout(EncounterPresetSchema.parse(values.layout));
const trials = integer(values.trials, "trials", 1, 100_000);
const maxRounds = integer(values["max-rounds"], "max-rounds", 1, 500);
const seed = integer(values.seed, "seed", 0, 0xffffffff);
const playerCounts = (values.players ?? (focused ? "4" : "1,2,4,6")).split(",").map((count) => integer(count, "players", values.patterns ? 4 : 1, 8));
const levels = (values.levels ?? (values.representative ? "3" : values.patterns ? "3,5,10" : values.select ? "5" : "1,3,5,10")).split(",").map((level) => integer(level, "levels", 1, 20));
const rosterCount = integer(values.rosters ?? (values.select && !fixedRosters ? "16" : "1"), "rosters", 1, 100);
const validationTrials = integer(values["validation-trials"] ?? "500", "validation-trials", 1, 100_000);
if (fixedRosters && rosterCount !== 1) throw new Error("--rosters only applies to generated encounters.");

const rows = [];
const selections = [];
const studies = [];
const comparisons = [];
for (const players of playerCounts) {
  for (const level of levels) {
    const party = benchmarkParty(players, level, classes, values.weary);
    for (const difficulty of difficulties) {
      if (values.representative) {
        for (const monsters of fixedRosters!) {
          comparisons.push({ players, level, difficulty, monsters,
            ...representativeCombat({ monsters, difficulty, layout, maxRounds }, players, level, trials, seed, values.weary) });
        }
        continue;
      }
      if (values.patterns) {
        for (const policy of policies) {
          studies.push(studyCombatPatterns({
            players, level, difficulty, layout, maxRounds, weary: values.weary, policy, families,
            classes: replacementClasses, rostersPerFamily: rosterCount, trials, seed,
          }));
        }
        continue;
      }
      if (values.select) {
        const scenario = { party, difficulty, layout, maxRounds };
        const candidates = fixedRosters ?? drawEncounterCandidates(scenario, rosterCount, seed, pool);
        selections.push({
          players, level, difficulty,
          ...selectEncounter(scenario, candidates, { seed, screeningTrials: trials, validationTrials }),
        });
        continue;
      }
      for (let roster = 0; roster < (fixedRosters?.length ?? rosterCount); roster++) {
        const rosterDifficulty = values["same-roster"] ? "standard" : difficulty;
        const fixed = fixedRosters?.[roster];
        const foes = fixed
          ? values.balance ? balanceEncounter(party, fixed, rosterDifficulty)?.monsters : fixed
          : randomEncounter(party, rosterDifficulty, undefined, simulationRng(seed + roster))?.monsters;
        const scenario = { players, level, difficulty, roster: roster + 1 };
        if (!foes) {
          rows.push({ ...scenario, status: "no-encounter" as const });
          continue;
        }
        for (const policy of policies) {
          const result = simulateMatchup({ party, monsters: foes, difficulty, layout, maxRounds }, policy, trials, seed);
          rows.push({ ...scenario, status: "simulated" as const, monsters: foes, ...result });
        }
      }
    }
  }
}

const percent = (value: number) => `${Number((value * 100).toFixed(1))}%`;
const formatRoster = (roster: readonly MonsterGroup[]) => roster.map(({ kind, count }) => `${count} ${kind}`).join(", ");
const metadata = { classes, layout: values.layout, weary: values.weary ?? false, maxRounds, trials, seed };
if (values.representative) {
  if (values.json) {
    console.log(JSON.stringify({ ...metadata, classes: undefined, policy: "average", comparisons }, null, 2));
  } else for (const { players, level, difficulty, monsters, parties, average } of comparisons) {
    console.log(`${players} level-${level} heroes, ${difficulty}, ${formatRoster(monsters)}, ${trials} trials per party, seed ${seed}`);
    console.table([...parties, { name: "average", classes: [], metrics: average }].map(({ name, classes, metrics: m }) => ({
      party: name, classes: classes.join(", "), wins: percent(m.wins), deaths: percent(m.deaths),
      timeout: percent(m.unresolved), rounds: m.rounds.toFixed(1), firstRound: percent(m.firstRoundWins),
      "foe HP lost/round": m.enemyHpLostPerRound.toFixed(1), "HP restored": m.heroHpRestored.toFixed(1),
      damageTaken: percent(m.damageFraction), knockdowns: percent(m.knockdowns), close: percent(m.close),
    })));
  }
} else if (values.json) {
  const results = values.patterns ? { studies, summary: summarizeCombatPatterns(studies) }
    : values.select ? { validationTrials, selections } : { rows };
  console.log(JSON.stringify({ ...metadata, ...results }, null, 2));
} else if (values.patterns) {
  const { familySummary, classSummary, simulatedBattles, unresolvedComparisons } = summarizeCombatPatterns(studies);
  const delta = (value: number) => {
    const rounded = Number((value * 100).toFixed(1));
    return `${rounded > 0 ? "+" : ""}${rounded} pp`;
  };
  console.log(`${simulatedBattles} battles, seed ${seed}, ${trials} trials per matchup; ${values.layout}, ${values.weary ? "weary" : "rested"}`);
  console.log("Baseline by encounter family (matchups weighted equally):");
  console.table(familySummary.map((row) => ({
    family: row.family, matchups: row.matchups, inXpBand: row.inXpBand,
    win: percent(row.winRate), deaths: percent(row.deathRate), knockdowns: percent(row.knockdownRate), timeout: percent(row.timeoutRate),
  })));
  console.log("Class swaps versus baseline on identical rosters (percentage-point differences):");
  console.table(classSummary.map((row) => ({
    added: row.added, replaces: row.removed, matchups: row.matchups, win: delta(row.winDelta),
    deaths: delta(row.deathDelta), knockdowns: delta(row.knockdownDelta), damage: delta(row.damageDelta),
  })));
  if (unresolvedComparisons) console.log(`Excluded ${unresolvedComparisons} class comparisons with unresolved trials.`);
  for (const study of studies.filter(({ missing }) => missing.length)) {
    console.log(`No roster for ${study.players} level-${study.level} heroes, ${study.difficulty}/${study.policy}: ${study.missing.join(", ")}.`);
  }
} else if (values.select) {
  for (const selection of selections) {
    const { players, level, difficulty, recommendation, candidates } = selection;
    console.log(`${players} level-${level} heroes, ${difficulty}, ${values.layout}, ${values.weary ? "weary" : "rested"}: ${
      recommendation ? `recommend ${formatRoster(recommendation)}` : "no recommendation"}`);
    if (!candidates.length) {
      console.log("No candidate rosters were generated.");
      continue;
    }
    console.table(candidates.map(({ monsters, status, reasons, screening, validation }) => {
      const result = validation ?? screening;
      return {
        foes: formatRoster(monsters), status, trials: result?.trials ?? "—",
        win: result ? percent(result.winRate) : "—", deaths: result ? percent(result.deathRate) : "—",
        pressure: result?.pressureScore?.toFixed(2) ?? "—", reasons: reasons.join(" "),
      };
    }));
  }
} else {
  console.log(`Seed ${seed}, ${trials} trials per row, ${values.layout}, ${values.weary ? "weary" : "rested"} party`);
  console.table(rows.map((row) => {
    const base = { players: row.players, level: row.level, difficulty: row.difficulty };
    if (row.status === "no-encounter") return { ...base, foes: "No encounter available" };
    return {
      ...base, policy: row.policy, foes: formatRoster(row.monsters),
      XP: `${row.encounterAdjustedXp}/${row.partyXpTarget}`, win: percent(row.winRate), dead: percent(row.deathRate),
      down: percent(row.knockdownRate), damage: percent(row.meanDamageFraction),
      easy: percent(row.ratings.easy), pressured: percent(row.ratings.pressured), close: percent(row.ratings.close),
      deadly: percent(row.ratings.deadly), timeout: percent(row.ratings.unresolved),
      pressure: row.pressureScore?.toFixed(2) ?? "—",
    };
  }));
}
