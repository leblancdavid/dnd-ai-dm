import { setImmediate } from "node:timers/promises";
import {
  DEFAULT_CAMPAIGN_DIFFICULTY, campaignActLevel, type CampaignPlan,
} from "@dnd/shared";
import { BESTIARY, encounterLayout, isMonsterKey, type MonsterGroup } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup, type SimulationScenario } from "./combat-simulation";
import { ENCOUNTER_TARGETS } from "./encounter-selection";

const TRIALS = 50;
const SEED = 1729;
const preparationLayout = encounterLayout("close-quarters");
const maximumSevereRate = { story: 0.25, standard: 0.50, challenging: 0.75 };

type Scenario = Omit<SimulationScenario, "monsters">;
type NamedMonsterGroup = MonsterGroup & { name?: string };

/** Try the original first, then trim reinforcements without changing the opposition's identities. */
export function reviewEncounterRoster(scenario: Scenario, proposed: readonly NamedMonsterGroup[]) {
  const party = scenario.party.filter(({ hp }) => hp > 0);
  if (!party.length || !proposed.length) return { monsters: null, reason: "No combat-ready party or opposition." };
  const difficulty = scenario.difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY;
  const target = ENCOUNTER_TARGETS[difficulty];
  let monsters = [...proposed];
  let reason = "";
  // The planner's rosters contain at most six creatures. Bound work for live proposals as well.
  for (let attempt = 0; attempt < 6; attempt++) {
    const result = simulateMatchup({ ...scenario, party, monsters }, "average", TRIALS, SEED);
    const severeBattles = result.ratings.close + result.ratings.deadly;
    if (result.winRate >= target.win && result.deathRate <= target.death &&
      severeBattles <= maximumSevereRate[difficulty] && result.ratings.unresolved === 0) {
      return { monsters, reason: null };
    }
    const percent = (rate: number) => `${Math.round(rate * 100)}%`;
    reason = `${percent(result.winRate)} wins, ${percent(result.deathRate)} with a hero death, ${percent(severeBattles)} close or deadly` +
      (result.ratings.unresolved ? `, ${percent(result.ratings.unresolved)} unresolved` : "");

    // A named foe can be established in the narrative. Only remove unnamed copies.
    let shrink = -1;
    for (const [index, group] of monsters.entries()) {
      const hasAnother = monsters.some((other, i) => other.kind === group.kind && i !== index);
      if (group.name || (group.count <= 1 && !hasAnother)) continue;
      const previous = monsters[shrink];
      if (!previous || BESTIARY[group.kind].xp > BESTIARY[previous.kind].xp) shrink = index;
    }
    if (shrink < 0) break;
    monsters = monsters.map((group, index) => index === shrink ? { ...group, count: group.count - 1 } : group)
      .filter(({ count }) => count > 0);
  }
  return { monsters: null, reason };
}

function groupKeys(keys: readonly string[]): MonsterGroup[] {
  const groups: MonsterGroup[] = [];
  for (const key of keys) {
    if (!isMonsterKey(key)) throw new Error(`Unknown combat creature: ${key}.`);
    // Preserve each roster's ordering, including non-adjacent repeats of a kind.
    const last = groups.at(-1);
    if (last?.kind === key) last.count++;
    else groups.push({ kind: key, count: 1 });
  }
  return groups;
}

/** A safety check before campaign creation, when no actual character sheets exist yet. */
export async function reviewCampaignEncounters(plan: CampaignPlan): Promise<CampaignPlan> {
  const { partyRange, levelRange } = plan;
  if (!partyRange || !levelRange) return plan;
  const acts = plan.mainStory.milestones.length;
  const cache = new Map<string, ReturnType<typeof reviewEncounterRoster>>();
  const encounters = [...plan.encounters];
  for (const [index, encounter] of encounters.entries()) {
    if (encounter.kind !== "combat" || !encounter.prep) continue;
    const level = campaignActLevel(levelRange, encounter.prep.act - 1, acts);
    async function check(keys: string[], players: number, field: string) {
      const cacheKey = `${level}|${players}|${keys.join(",")}`;
      let reviewed = cache.get(cacheKey);
      if (!reviewed) {
        // Let the server handle other requests between roster checks.
        await setImmediate();
        reviewed = reviewEncounterRoster({
          party: benchmarkParty(players, level, BENCHMARK_PARTY),
          layout: preparationLayout,
        }, groupKeys(keys));
        cache.set(cacheKey, reviewed);
      }
      if (!reviewed.monsters) {
        throw new Error(`encounters[${index}].${field}, ${players} level-${level} heroes: ${reviewed.reason}. ` +
          `Even the smallest reviewed version of ${[...new Set(keys)].join(", ")} missed the combat safety check. ` +
          "Choose weaker opposition consistent with the scene, update its setup and other references to match, and keep the required battle.");
      }
      return reviewed.monsters.flatMap(({ kind, count }) => Array<string>(count).fill(kind));
    }
    const monsterKeys = await check(encounter.monsterKeys, partyRange.min, "monsterKeys");
    const partyVariants = [];
    for (const [variantIndex, { players, monsterKeys }] of encounter.prep.partyVariants.entries()) {
      partyVariants.push({ players, monsterKeys: await check(monsterKeys, players, `prep.partyVariants[${variantIndex}].monsterKeys`) });
    }
    encounters[index] = { ...encounter, monsterKeys, prep: { ...encounter.prep, partyVariants } };
  }
  return { ...plan, encounters };
}
