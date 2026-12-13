import { DEFAULT_CAMPAIGN_DIFFICULTY, type CampaignDifficulty } from "@dnd/shared";
import {
  isMonsterKey, MAX_ENCOUNTER_GROUPS, MAX_ENCOUNTER_MONSTERS, MAX_MONSTERS_PER_GROUP,
  randomEncounter, type MonsterGroup, type MonsterKey,
} from "@dnd/rules-engine";
import { simulateMatchup, simulationRng, type SimulationScenario } from "./combat-simulation";

type Matchup = ReturnType<typeof simulateMatchup>;
type SelectionScenario = Omit<SimulationScenario, "monsters">;

export const ENCOUNTER_TARGETS = {
  story: { win: 0.99, death: 0.01, rating: "easy", share: 0.60, pressure: 0.65 },
  standard: { win: 0.95, death: 0.02, rating: "pressured", share: 0.50, pressure: 1 },
  challenging: { win: 0.90, death: 0.04, rating: "close", share: 0.35, pressure: 1.30 },
} as const satisfies Record<CampaignDifficulty, {
  win: number; death: number; rating: "easy" | "pressured" | "close"; share: number; pressure: number;
}>;

function nextSeed(rng: ReturnType<typeof simulationRng>) {
  return Math.floor(rng() * 0x100000000);
}

/** Draw across the requested XP band and easier bands, with a smaller variant when possible. */
export function drawEncounterCandidates(
  scenario: SelectionScenario, draws: number, seed: number, pool?: readonly MonsterKey[],
) {
  const difficulty = scenario.difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY;
  const bands: CampaignDifficulty[] = [difficulty];
  if (difficulty !== "story") bands.push("story");
  if (difficulty === "challenging") bands.push("standard");
  const rng = simulationRng(seed);
  const rosters: MonsterGroup[][] = [];
  for (let index = 0; index < draws; index++) {
    const generated = randomEncounter(scenario.party, bands[index % bands.length]!, pool, rng);
    if (!generated) continue;
    rosters.push(generated.monsters);
    if (generated.score.count > 1) {
      const largest = generated.monsters.reduce((a, b) => a.count >= b.count ? a : b);
      rosters.push(generated.monsters.map((group) => group === largest
        ? { ...group, count: group.count - Math.ceil(group.count / 3) }
        : group).filter(({ count }) => count > 0));
    }
  }
  return rosters;
}

function normalizeRoster(monsters: readonly MonsterGroup[]) {
  const counts = new Map<MonsterKey, number>();
  for (const { kind, count } of monsters) {
    if (!isMonsterKey(kind) || kind === "bystander" || !Number.isSafeInteger(count) || count < 1) return null;
    counts.set(kind, (counts.get(kind) ?? 0) + count);
  }
  const roster = [...counts].map(([kind, count]) => ({ kind, count }));
  if (roster.length === 0 || roster.length > MAX_ENCOUNTER_GROUPS ||
    roster.some(({ count }) => count > MAX_MONSTERS_PER_GROUP) ||
    roster.reduce((total, { count }) => total + count, 0) > MAX_ENCOUNTER_MONSTERS) return null;
  return roster;
}

const percent = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;

function evaluate(result: Matchup, target: (typeof ENCOUNTER_TARGETS)[CampaignDifficulty], validation: boolean) {
  const reasons: string[] = [];
  if (result.ratings.unresolved > 0) reasons.push(`Unresolved fights: ${percent(result.ratings.unresolved)}.`);
  const minimumWin = validation ? result.winInterval95[0] : result.winRate;
  const maximumDeath = validation ? result.deathInterval95[1] : result.deathRate;
  if (minimumWin < target.win) {
    reasons.push(`${validation ? "95% lower win bound" : "Win rate"} ${percent(minimumWin)} is below ${percent(target.win)}.`);
  }
  if (maximumDeath > target.death) {
    reasons.push(`${validation ? "95% upper death bound" : "Death rate"} ${percent(maximumDeath)} exceeds ${percent(target.death)}.`);
  }
  const share = result.ratings[target.rating];
  if (share < target.share) {
    reasons.push(`${percent(share)} of fights rated ${target.rating}; target is at least ${percent(target.share)}.`);
  }
  return reasons;
}

interface CandidateResult {
  monsters: readonly MonsterGroup[];
  status: "invalid" | "screen-rejected" | "not-validated" | "validation-rejected" | "recommended";
  reasons: string[];
  screening?: Matchup;
  validation?: Matchup;
}

export function selectEncounter(
  scenario: SelectionScenario,
  candidates: readonly (readonly MonsterGroup[])[],
  { seed, screeningTrials, validationTrials }: { seed: number; screeningTrials: number; validationTrials: number },
) {
  const target = ENCOUNTER_TARGETS[scenario.difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY];
  const rng = simulationRng(seed);
  const screeningSeed = nextSeed(rng);
  const validationSeed = nextSeed(rng);
  const seen = new Set<string>();
  const results: CandidateResult[] = [];
  for (const candidate of candidates) {
    const monsters = normalizeRoster(candidate);
    if (!monsters) {
      results.push({ monsters: candidate, status: "invalid", reasons: ["Roster is outside the combat roster limits."] });
      continue;
    }
    // Deduplicate without reordering groups: group order can break initiative ties.
    const key = monsters.map(({ kind, count }) => `${kind}:${count}`).sort().join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    const screening = simulateMatchup({ ...scenario, monsters }, "average", screeningTrials, screeningSeed);
    const reasons = evaluate(screening, target, false);
    results.push({ monsters, screening, reasons, status: reasons.length ? "screen-rejected" : "not-validated" });
  }

  const distance = ({ screening }: CandidateResult) => Math.abs(screening!.pressureScore! - target.pressure);
  const finalists = results.filter(({ status }) => status === "not-validated").sort((a, b) =>
    distance(a) - distance(b) || a.screening!.deathRate - b.screening!.deathRate);
  const finalist = finalists[0];
  if (finalist) {
    // Validate only the selected finalist so the holdout isn't used to search for a lucky result.
    const validation = simulateMatchup({ ...scenario, monsters: finalist.monsters }, "average", validationTrials, validationSeed);
    finalist.validation = validation;
    finalist.reasons = evaluate(validation, target, true);
    finalist.status = finalist.reasons.length ? "validation-rejected" : "recommended";
    for (const candidate of finalists.slice(1)) {
      candidate.reasons = ["Passed screening; only the top-ranked candidate was validated."];
    }
  }
  return {
    target, screeningSeed, validationSeed, candidates: results,
    recommendation: finalist?.status === "recommended" ? finalist.monsters : null,
  };
}
