import { DEFAULT_CAMPAIGN_DIFFICULTY, type CampaignDifficulty, type Character, type CombatState, type PartyScenes } from "@dnd/shared";
import { BESTIARY, MONSTER_KEYS, isMonsterKey, type Monster, type MonsterKey } from "./bestiary";
import { defaultRng, rollDie, type Rng } from "./dice";

// 2014 5e encounter thresholds, in XP per hero: easy, medium, hard, deadly.
const LEVEL_THRESHOLDS = [
  [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500],
  [250, 500, 750, 1100], [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100],
  [550, 1100, 1600, 2400], [600, 1200, 1900, 2800], [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400], [1600, 3200, 4800, 7200],
  [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700],
];
const BANDS = ["trivial", "easy", "medium", "hard", "deadly"] as const;
const TARGET_BAND = { story: 1, standard: 2, challenging: 3 } as const;
const MULTIPLIERS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
export const MAX_ENCOUNTER_GROUPS = 3;
export const MAX_MONSTERS_PER_GROUP = 12;
export const MAX_ENCOUNTER_MONSTERS = 18;

export type MonsterGroup = { kind: MonsterKey; count: number; name?: string; ghostKey?: string };

export function validRecurringGhosts(groups: readonly MonsterGroup[]) {
  const keys = new Set<string>();
  for (const { kind, count, ghostKey } of groups) {
    if (!ghostKey) continue;
    if (kind !== "ghost" || count !== 1 || keys.has(ghostKey)) return false;
    keys.add(ghostKey);
  }
  return true;
}
type Hero = Pick<Character, "level" | "hp">;

export function encounterSceneParty(scenes: PartyScenes | undefined, party: readonly Character[]): Character[] {
  const scene = scenes?.[0];
  return party.filter(({ playerId }) => playerId && (!scene || scene.playerIds.includes(playerId)));
}

export function encounterBudget(party: readonly Hero[], difficulty = DEFAULT_CAMPAIGN_DIFFICULTY) {
  const levels = party.filter(({ hp }) => hp > 0).map(({ level }) =>
    LEVEL_THRESHOLDS[Math.max(1, Math.min(LEVEL_THRESHOLDS.length, Math.floor(level))) - 1]!,
  );
  const thresholds = [0, 1, 2, 3].map((index) =>
    levels.reduce((total, row) => total + row[index]!, 0),
  );
  const band = TARGET_BAND[difficulty];
  return {
    heroes: levels.length,
    thresholds,
    target: BANDS[band],
    minimum: thresholds[band - 1]!,
    ceiling: thresholds[band]!,
    deadly: thresholds[3]!,
    // A single creature can overwhelm a low-level party even when the large-party multiplier discounts it.
    singleMonsterLimit: Math.max(0, ...levels.map((row) => row[3]!)) * 3,
  };
}

export function scoreEncounter(budget: ReturnType<typeof encounterBudget>, monsters: readonly MonsterGroup[]) {
  const count = monsters.reduce((total, group) => total + group.count, 0);
  const rawXp = monsters.reduce((total, group) => total + BESTIARY[group.kind].xp * group.count, 0);
  const threats = monsters.reduce((total, group) => total + ((BESTIARY[group.kind] as Monster).harmless ? 0 : group.count), 0);
  const step = threats <= 1 ? 1 : threats === 2 ? 2 : threats <= 6 ? 3 : threats <= 10 ? 4 : threats <= 14 ? 5 : 6;
  const partyAdjustment = budget.heroes < 3 ? 1 : budget.heroes >= 6 ? -1 : 0;
  const adjustedXp = count === 0 ? 0 : rawXp * MULTIPLIERS[step + partyAdjustment]!;
  const difficulty = budget.heroes ? BANDS[budget.thresholds.filter((threshold) => adjustedXp >= threshold).length] : null;
  return { count, rawXp, adjustedXp, difficulty };
}

// Visit every legal count combination for the supplied kinds (at most three).
function* rosters(kinds: readonly MonsterKey[], index = 0, remaining = MAX_ENCOUNTER_MONSTERS): Generator<MonsterGroup[]> {
  const kind = kinds[index];
  if (!kind || remaining === 0) {
    yield [];
    return;
  }
  for (let count = 0; count <= Math.min(remaining, MAX_MONSTERS_PER_GROUP); count++) {
    for (const rest of rosters(kinds, index + 1, remaining - count)) {
      yield count === 0 ? rest : [{ kind, count }, ...rest];
    }
  }
}

function bandDistance(budget: ReturnType<typeof encounterBudget>, xp: number): number {
  if (xp >= budget.ceiling) return 2 * (xp - budget.ceiling + 0.5);
  return Math.max(0, budget.minimum - xp);
}

export function balanceEncounter(
  party: readonly Hero[],
  proposed: readonly MonsterGroup[],
  difficulty?: CampaignDifficulty,
) {
  const budget = encounterBudget(party, difficulty);
  const counts = new Map<MonsterKey, number>();
  for (const { kind, count } of proposed) counts.set(kind, (counts.get(kind) ?? 0) + count);
  const kinds = [...counts.keys()];
  const eligible = kinds.filter((kind) => BESTIARY[kind].xp <= budget.singleMonsterLimit);
  const named = proposed.filter(({ name, ghostKey }) => Boolean(name || ghostKey));
  let best: { monsters: MonsterGroup[]; score: ReturnType<typeof scoreEncounter>; distance: number; changes: number } | null = null;
  for (const monsters of rosters(eligible)) {
    if (kinds.some((kind) => named.reduce((total, group) => total + (group.kind === kind ? group.count : 0), 0) >
      (monsters.find((group) => group.kind === kind)?.count ?? 0))) continue;
    const score = scoreEncounter(budget, monsters);
    if (score.count === 0 || score.adjustedXp >= budget.deadly) continue;
    const distance = bandDistance(budget, score.adjustedXp);
    const changes = kinds.reduce((sum, kind) =>
      sum + Math.abs(counts.get(kind)! - (monsters.find((group) => group.kind === kind)?.count ?? 0)), 0);
    if (!best || distance < best.distance || (distance === best.distance && changes < best.changes)) {
      best = { monsters, score, distance, changes };
    }
  }
  if (!best) return null;
  const monsters = best.monsters.flatMap(({ kind, count }) => {
    const groups = named.filter((group) => group.kind === kind);
    const unnamed = count - groups.reduce((total, group) => total + group.count, 0);
    return unnamed ? [...groups, { kind, count: unnamed }] : groups;
  });
  return { monsters, score: best.score };
}

export function randomEncounter(
  party: readonly Hero[],
  difficulty?: CampaignDifficulty,
  pool: readonly MonsterKey[] = MONSTER_KEYS,
  rng: Rng = defaultRng,
) {
  const budget = encounterBudget(party, difficulty);
  const kinds = [...new Set(pool)].filter((kind) => {
    const monster: Monster = BESTIARY[kind];
    return !monster.harmless && !monster.swimOnly && monster.xp <= budget.singleMonsterLimit;
  });
  const candidates = kinds.flatMap((kind) => {
    const encounter = balanceEncounter(party, [{ kind, count: 1 }], difficulty);
    return encounter ? [encounter] : [];
  });
  const fitting = candidates.filter(({ score }) => score.difficulty === budget.target);
  // Try mixed groups when a single kind cannot reach the target (for example, one level-1 hero).
  if (fitting.length === 0) {
    for (const [index, first] of kinds.entries()) {
      for (const second of kinds.slice(index + 1)) {
        const encounter = balanceEncounter(party, [{ kind: first, count: 1 }, { kind: second, count: 1 }], difficulty);
        if (encounter?.score.difficulty === budget.target) fitting.push(encounter);
      }
    }
  }
  if (fitting.length) return fitting[rollDie(fitting.length, rng) - 1]!;
  return candidates.reduce<(typeof candidates)[number] | null>((best, candidate) =>
    !best || bandDistance(budget, candidate.score.adjustedXp) < bandDistance(budget, best.score.adjustedXp)
      ? candidate : best, null);
}

/** Incidental treasure uses defeated XP, without the action-economy multiplier. */
export function rollEncounterLoot(combat: CombatState, rng: Rng = defaultRng) {
   const defeatedXp = combat.combatants.reduce((total, { kind, monsterKind, hp, summoned }) =>
     kind === "monster" && !summoned && hp <= 0 && monsterKind && isMonsterKey(monsterKind)
      ? total + BESTIARY[monsterKind].xp : total, 0);
  if (defeatedXp === 0) return null;
  const roll = rollDie(6, rng);
  // Value is in silver so that even the smallest encounter has room for variation.
  return { defeatedXp, roll, silverValue: Math.max(1, Math.round(defeatedXp * (roll + 2) / 20)) };
}
