import { setImmediate } from "node:timers/promises";
import {
  DEFAULT_CAMPAIGN_DIFFICULTY, campaignActLevel, encounterMonsters, type CampaignPlan, type BattleMission, type EncounterLayout,
} from "@dnd/shared";
import { BESTIARY, MAX_ENCOUNTER_GROUPS, MAX_MONSTERS_PER_GROUP, MONSTER_KEYS, encounterLayout, isMonsterKey, missionLayout, type Monster, type MonsterGroup, type MonsterKey } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup, type SimulationScenario } from "./combat-simulation";
import { ENCOUNTER_TARGETS } from "./encounter-selection";

const TRIALS = 50;
const SEED = 1729;
const preparationLayout = encounterLayout("close-quarters");
const maximumSevereRate = { story: 0.25, standard: 0.50, challenging: 0.75 };
// A one-off finale should usually survive the opening burst and demand a meaningful cost.
const maximumFirstRoundWinRate = 0.30;

/** The normal review protects a party that focuses on the enemies. Only
 * offer a second way to save the objective if diverting actions is safe. */
export function missionField(scenario:SimulationScenario & {layout:EncounterLayout},mission:BattleMission,review=true) {
  const {party,layout,difficulty=DEFAULT_CAMPAIGN_DIFFICULTY}=scenario;
  const race=()=>missionLayout(layout,mission,party.length,difficulty,false);
  if(party.length<6 || party.some(h=>h.level<3 || h.hp<=0)) return race();
  const field=missionLayout(layout,mission,party.length,difficulty,true);
  if(!review) return field;
  const target=ENCOUNTER_TARGETS[difficulty];
  const sample=simulateMatchup({...scenario,layout:field,protectMission:true,attemptMedicine:false},"average",TRIALS,SEED);
  return sample.winRate>=target.win && sample.deathRate<=target.death && !sample.ratings.unresolved &&
    sample.ratings.close+sample.ratings.deadly<=maximumSevereRate[difficulty] ? field : race();
}
const maximumEasyRate = 0.50;
const percent = (rate: number) => `${Math.round(rate * 100)}%`;

type Scenario = Omit<SimulationScenario, "monsters">;
type NamedMonsterGroup = MonsterGroup & { name?: string };
type RosterReview =
  | { monsters: NamedMonsterGroup[]; reason: null }
  | { monsters: null; reason: string; issue: "unsafe" | "too-easy" };

export type CampaignRosterReplacement = {
  encounterIndex: number;
  variantIndex?: number;
  monsterKeys: string[];
};

export class CampaignEncounterReviewError extends Error {
  constructor(readonly issues: string[], readonly replacements: CampaignRosterReplacement[],
    readonly underpowered:CampaignRosterReplacement[]=[]) {
    super(issues.join("\n"));
  }
}

/** Try the original first, then trim reinforcements without changing the opposition's identities. */
export function reviewEncounterRoster(
  scenario: Scenario, proposed: readonly NamedMonsterGroup[], { oneOffClimax = false, allowTrim = true, afterBattle=false } = {},
): RosterReview {
  const party = scenario.party.filter(({ hp }) => hp > 0);
  if (!party.length || !proposed.length) {
    return { monsters: null, reason: "No combat-ready party or opposition.", issue: "unsafe" };
  }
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
      if (oneOffClimax) {
        // Keep unusual low-XP rosters that still play well, but require more consistent pressure from them.
        const easyLimit = result.xpBand === "trivial" ? 1 / 3 : maximumEasyRate;
        // Spending a surge in the patrol makes it impossible to spend it
        // again. For depleted parties also recognize sustained resistance.
        // Keep all safety checks and both first-round burst limits.
        const depleted=afterBattle && party.some(h=>
          h.hp<h.maxHp || h.supplies?.actionSurgeSpent || h.supplies?.secondWindSpent);
        // A short Challenging fight can already meet its target share of
        // close calls. Never count deaths as a reason to accept a roster.
        const challenging=target.rating==="close" && result.ratings.close>=target.share;
        const tooEasy=result.ratings.easy>easyLimit && !(depleted && (result.meanRounds>=2.5 || challenging));
        const firstRoundWinRate = result.firstRoundWinRate > maximumFirstRoundWinRate || tooEasy
          ? result.firstRoundWinRate
          : Math.max(result.firstRoundWinRate, simulateMatchup({
            ...scenario, party, monsters, spendResourcesEarly: true,
          }, "smart", TRIALS, SEED).firstRoundWinRate);
        if (firstRoundWinRate > maximumFirstRoundWinRate || tooEasy) {
          return {
            monsters: null,
            issue: "too-easy",
            reason: `${result.encounterAdjustedXp} adjusted XP (${result.xpBand}); ` +
              `${percent(firstRoundWinRate)} first-round wins (max ${percent(maximumFirstRoundWinRate)}), ` +
              `${percent(result.ratings.easy)} easy fights (max ${percent(easyLimit)})`,
          };
        }
      }
      return { monsters, reason: null };
    }
    reason = `${percent(result.winRate)} wins, ${percent(result.deathRate)} with a hero death, ${percent(severeBattles)} close or deadly` +
      (result.ratings.unresolved ? `, ${percent(result.ratings.unresolved)} unresolved` : "");

    if (!allowTrim) break;
    // A named foe can be established in the narrative. Only remove unnamed copies.
    let shrink = -1;
    for (const [index, group] of monsters.entries()) {
      const hasAnother = monsters.some((other, i) => other.kind === group.kind && i !== index);
      if (group.name || group.ghostKey || (group.count <= 1 && !hasAnother)) continue;
      const previous = monsters[shrink];
      if (!previous || BESTIARY[group.kind].xp > BESTIARY[previous.kind].xp) shrink = index;
    }
    if (shrink < 0) break;
    monsters = monsters.map((group, index) => index === shrink ? { ...group, count: group.count - 1 } : group)
      .filter(({ count }) => count > 0);
  }
  return { monsters: null, reason, issue: "unsafe" };
}

// The public warning has already established the size of this force.
// A different table's variant, a named foe or an arbitrary proposal cannot
// authorize a swap. Every candidate must pass both normal review gates.
export function reviewPreparedRoster(scenario:Scenario,proposed:readonly NamedMonsterGroup[],oneOffClimax:boolean,
    encounter?:CampaignPlan["encounters"][number],afterBattle=false):RosterReview {
  const size=scenario.party.length;
  const options=oneOffClimax && encounter?.prep?.reserveRosters?.filter(r=>r.players===size);
  if(!options || !options.length || !encounter) return reviewEncounterRoster(scenario,proposed,{oneOffClimax});
  const keys=proposed.flatMap(g=>Array<string>(g.count).fill(g.kind));
  if(proposed.some(g=>g.name || g.ghostKey) ||
      keys.sort().join(",")!==[...encounterMonsters(encounter,size)].sort().join(","))
    return reviewEncounterRoster(scenario,proposed,{oneOffClimax,allowTrim:false});
  const review=(groups:readonly NamedMonsterGroup[])=>reviewEncounterRoster(scenario,groups,{oneOffClimax,allowTrim:false,afterBattle});
  function candidate(monsterKeys:string[]) {
    if(monsterKeys.length!==keys.length || !monsterKeys.every(isMonsterKey)) return;
    const groups=groupKeys(monsterKeys);
    if(groups.length>MAX_ENCOUNTER_GROUPS || groups.some(g=>g.count>MAX_MONSTERS_PER_GROUP)) return;
    return review(groups);
  }
  // Preference never relaxes the safety or burst checks. Do not promote a
  // stronger variant when the party has already fought or taken damage.
  if(!afterBattle && scenario.party.every(h=>h.hp===h.maxHp)) {
    const preferred=options.find(r=>r.preferredFor && r.preferredFor===scenario.difficulty);
    const checked=preferred && candidate(preferred.monsterKeys);
    if(checked?.monsters) return checked;
  }
  const original=review(proposed);
  if(original.monsters || original.issue!=="unsafe") return original;
  for(const {monsterKeys,preferredFor} of options) {
    if(preferredFor) continue;
    const result=candidate(monsterKeys);
    if(result?.monsters) return result;
  }
  return original;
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

async function weakerRosterOptions(scenario: Scenario, original: MonsterGroup[], oneOffClimax: boolean, deadline?:AbortSignal) {
  const bestiary: Readonly<Record<MonsterKey, Monster>> = BESTIARY;
  const highestXp = Math.max(...original.map(({ kind }) => BESTIARY[kind].xp));
  const totalXp = original.reduce((total, { kind, count }) => total + BESTIARY[kind].xp * count, 0);
  const creatureTypes = new Set(original.map(({ kind }) => bestiary[kind].creatureType));
  const candidates = MONSTER_KEYS.filter((kind) => {
    const monster = bestiary[kind];
    return monster.xp < highestXp && monster.creatureType && creatureTypes.has(monster.creatureType);
  }).sort((a, b) => BESTIARY[b].xp - BESTIARY[a].xp);
  const options: string[][] = [];
  for (const kind of candidates.slice(0, 6)) {
    for (let count = 1; count <= 6 && BESTIARY[kind].xp * count < totalXp; count++) {
      await setImmediate();
      deadline?.throwIfAborted();
      let result: RosterReview;
      try {
        result = reviewEncounterRoster(scenario, [{ kind, count }], { oneOffClimax });
      } catch {
        // An optional candidate that cannot be simulated must not hide the original review failure.
        break;
      }
      if (result.monsters) {
        options.push(Array<string>(result.monsters[0]!.count).fill(kind));
        break;
      }
      // With a single kind, review has already tried all smaller counts allowed by safety.
      if (result.issue === "unsafe") break;
    }
    if (options.length === 2) break;
  }
  return options;
}

export function compatibleSupport(key:string) {
  if(!isMonsterKey(key)) return [];
  const lead:Monster=BESTIARY[key];
  const affinity=lead.damageImmunities?.filter(type=>["acid","cold","fire","lightning","thunder"].includes(type));
  if(!lead.creatureType || !affinity?.length) return [];
  return MONSTER_KEYS.filter(other=>{
    const ally:Monster=BESTIARY[other];
    return other!==key && ally.creatureType===lead.creatureType && ally.xp<=5*lead.xp &&
      affinity.some(type=>ally.damageImmunities?.includes(type));
  }).sort((a,b)=>BESTIARY[a].xp-BESTIARY[b].xp).slice(0,3);
}

// Prefer more of the established opposition. If another copy is too
// dangerous, test modest support of the same type and elemental affinity.
// The XP estimate is not proof: an extra attacker can also make a safe
// encounter lethal. Only return an exact roster that survived both reviews.
async function reinforce(scenario:Scenario, keys:string[], deadline?:AbortSignal) {
  const candidates=[...new Set(keys)].filter(isMonsterKey).sort((a,b)=>BESTIARY[a].xp-BESTIARY[b].xp);
  const unsafe=new Set<MonsterKey>();
  for (let extra=1;keys.length+extra<=6;extra++) {
    for (const kind of candidates) {
      if (unsafe.has(kind)) continue;
      await setImmediate();
      deadline?.throwIfAborted();
      const roster=[...keys,...Array<string>(extra).fill(kind)];
      const trial=reviewEncounterRoster(scenario,groupKeys(roster),{oneOffClimax:true,allowTrim:false});
      if (trial.monsters) return roster;
      if (trial.issue==="unsafe") unsafe.add(kind);
    }
  }
  if(keys.length>=6 || candidates.length!==1 || !unsafe.size) return;
  for(const kind of compatibleSupport(candidates[0])) {
    // A sturdier ally replaces a duplicate; keep the original lead.
    const stronger=BESTIARY[kind].xp>BESTIARY[candidates[0]].xp;
    const base=stronger && keys.length>1 ? keys.slice(1) : keys;
    for(let count=1;count<=(stronger ? 1 : 2) && base.length+count<=6;count++) {
      await setImmediate();
      deadline?.throwIfAborted();
      const roster=[...base,...Array<string>(count).fill(kind)];
      const trial=reviewEncounterRoster(scenario,groupKeys(roster),{oneOffClimax:true,allowTrim:stronger});
      if(trial.monsters) return trial.monsters.flatMap(({kind,count})=>Array<string>(count).fill(kind));
      if(trial.issue==="unsafe") break;
    }
  }
}

/** Review prepared opposition before campaign creation, when no actual character sheets exist yet. */
export type RosterCache=Map<string,{reviewed:RosterReview;alternatives:string[][]}>;
export async function reviewCampaignEncounters(plan: CampaignPlan, deadline?:AbortSignal, cache:RosterCache=new Map()): Promise<CampaignPlan> {
  const { partyRange, levelRange } = plan;
  if (!partyRange || !levelRange) return plan;
  const acts = plan.mainStory.milestones.length;
  const encounters = [...plan.encounters];
  const issues: string[] = [];
  const replacements: CampaignRosterReplacement[] = [];
  const underpowered:CampaignRosterReplacement[]=[];
  for (const [index, encounter] of encounters.entries()) {
    if (encounter.kind !== "combat" || !encounter.prep) continue;
    const level = campaignActLevel(levelRange, encounter.prep.act - 1, acts);
    const oneOffClimax = plan.length === "one-off" && plan.mainStory.climax?.encounterIndex === index;
    async function check(keys: string[], players: number, variantIndex?: number) {
      const keyFor=(roster:string[])=>`${oneOffClimax}|${level}|${players}|${roster.join(",")}`;
      const cacheKey = keyFor(keys);
      let cached = cache.get(cacheKey);
      if (!cached) {
        // Let the server handle other requests between roster checks.
        await setImmediate();
        deadline?.throwIfAborted();
        const scenario = {
          party: benchmarkParty(players, level, BENCHMARK_PARTY),
          layout: preparationLayout,
        };
        const groups = groupKeys(keys);
        const reviewed = reviewEncounterRoster(scenario, groups, { oneOffClimax });
        const stronger = reviewed.monsters === null && reviewed.issue === "too-easy" && oneOffClimax
          ? await reinforce(scenario,keys,deadline) : undefined;
        const alternatives = stronger ? [stronger] : reviewed.monsters === null && reviewed.issue === "unsafe"
          ? await weakerRosterOptions(scenario, groups, oneOffClimax,deadline)
          : [];
        cached = { reviewed, alternatives };
        cache.set(cacheKey, cached);
        for (const roster of alternatives)
          cache.set(keyFor(roster),{reviewed:{monsters:groupKeys(roster),reason:null},alternatives:[]});
      }
      const { reviewed, alternatives } = cached;
      if (!reviewed.monsters) {
        const field = variantIndex === undefined ? "monsterKeys" : `prep.partyVariants[${variantIndex}].monsterKeys`;
        const location = `encounters[${index}].${field}, ${players} level-${level} heroes`;
        if (reviewed.issue === "too-easy") {
          if (alternatives[0]) replacements.push({encounterIndex:index,variantIndex,monsterKeys:alternatives[0]});
          else underpowered.push({encounterIndex:index,variantIndex,monsterKeys:[...keys]});
          issues.push(`${location}: ` +
            `The one-off finale is too easy (${reviewed.reason}). ` +
            (alternatives[0] ? `Tested reinforcements: ${JSON.stringify(alternatives[0])}. ` :
              "Choose a sturdier foe or add a modest supporting threat that fits the scene. ") +
            "Update the setup and other references to match, keep the required battle, and preserve the party's ways to earn leverage.");
        } else {
          issues.push(`${location}: ${reviewed.reason}. ` +
            `Even the smallest reviewed version of ${[...new Set(keys)].join(", ")} missed the combat safety check. ` +
            "Choose weaker opposition consistent with the scene, update its setup and other references to match, and keep the required battle." +
            (alternatives.length ? ` Tested replacement rosters that pass for this field: ${alternatives.map((roster) => JSON.stringify(roster)).join(" or ")}.` : ""));
          // Prefer a tested smaller force drawn from the established cast.
          const familiar=plan.length==="one-off" && alternatives.find(roster=>roster.every(key=>keys.includes(key)));
          if (alternatives[0]) replacements.push({ encounterIndex: index, variantIndex, monsterKeys: familiar || alternatives[0] });
        }
        return keys;
      }
      return reviewed.monsters.flatMap(({ kind, count }) => Array<string>(count).fill(kind));
    }
    const monsterKeys = await check(encounter.monsterKeys, partyRange.min);
    const partyVariants = [];
    for (const [variantIndex, { players, monsterKeys }] of encounter.prep.partyVariants.entries()) {
      partyVariants.push({ players, monsterKeys: await check(monsterKeys, players, variantIndex) });
    }
    encounters[index] = { ...encounter, monsterKeys, prep: { ...encounter.prep, partyVariants } };
  }
  if (issues.length) throw new CampaignEncounterReviewError(issues, replacements,underpowered);
  return { ...plan, encounters };
}
