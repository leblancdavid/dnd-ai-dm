import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { z } from "zod";
import { characterSupplies, encounterMonsters, NewCampaignSchema } from "@dnd/shared";
import { turnTools } from "../src/turn-brief";
import { buildSystemPrompt } from "../src/prompt";
import type { ExplorationCheckRequests } from "../src/exploration-checks";
import type {
  Campaign,
  Character,
  ClassName,
  Combatant,
  CombatState,
  Player,
} from "@dnd/shared";
import { advanceTurn, BESTIARY, canReact, combatAttackMode, combatConditions, combatOutcome, controlAllows, createCharacterDraft, encounterIllumination,
  encounterLayout, escapeMaze, partySide, remainingMovement, resolveCombatDamage, resolveMonsterTurn, rollEncounterLoot, spellAreaZoneIds, SPELLS } from "@dnd/rules-engine";
import { canTargetCombatant, combatArmorClass, combatSavingThrow, encounterDestinations, globeBlocks, placeCombatant,
  reconcileSpellConditions, resolveSpellTeleport, activeArcaneHand, applyMovementHazards, combatTurn, isDifficultArea, settleStoppedTime } from "@dnd/rules-engine";
import { antimagicAt, characterTraining, offerHellishRebuke, resolveMagicReaction, startCombat, syncHeroVitality, useSupplies, wildShapeStats } from "@dnd/rules-engine";

// Tools open the same SQLite module as the server, so point it at a throwaway
// database before importing them. No listener or real narration is involved.
process.env.DM_MODE = "mock";
process.env.LOG_LEVEL = "silent";
process.env.LOREKEEPER_NO_LISTEN = "1";
process.env.DB_PATH = path.join(
  tmpdir(),
  `lorekeeper-tools-${process.pid}-${randomUUID()}.db`,
);

const { buildTools } = await import("../src/tools");
const { BENCHMARK_PARTY, benchmarkParty } = await import("../src/combat-benchmark-party");
type Tools = ReturnType<typeof buildTools>;
type ToolContext = import("../src/tools").ToolContext;

const campaign: Campaign = {
  id: "campaign-1",
  name: "The Drowned Bell",
  setting: "a rain-soaked frontier town",
  tone: "grim",
  premise: "",
  summary: "",
  joinCode: "ABC12",
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

const dm: Player = {
  id: "player-dm",
  campaignId: campaign.id,
  name: "Dungeon Master",
  role: "dm",
  characterId: null,
  createdAt: new Date(0).toISOString(),
};

const player: Player = {
  id: "player-1",
  campaignId: campaign.id,
  name: "Ada",
  role: "player",
  characterId: null,
  createdAt: new Date(0).toISOString(),
};

interface ToolResult {
  ok: boolean;
  error?: string;
  code?: string;
  summary?: string;
  slotLevel?: number;
  targetHp?: number | null;
  attack?: { attack: { mode: string } };
  dartRolls?: unknown;
}

async function run(
  tools: Tools,
  name: keyof Tools,
  input: unknown,
): Promise<ToolResult> {
  const entry = tools[name] as unknown as {
    execute: (args: unknown) => Promise<ToolResult>;
  };
  return entry.execute(input);
}

function makeCharacter(className: ClassName, id: string, overrides: Partial<Character> = {}): Character {
  const draft = createCharacterDraft({
    name: `Hero ${id}`,
    ancestry: "Human",
    className,
    abilities:
      className === "wizard"
        ? { str: 8, dex: 13, con: 14, int: 16, wis: 12, cha: 10 }
        : className === "cleric"
          ? { str: 12, dex: 10, con: 14, int: 8, wis: 16, cha: 13 }
          : undefined,
  });
  return {
    id,
    campaignId: campaign.id,
    playerId: player.id,
    ...draft,
    ...overrides,
    createdAt: new Date(0).toISOString(),
  };
}

it("keeps usable magic and ongoing effects in free play without sending unrelated spell schemas", () => {
  const hero = makeCharacter("wizard", "caster", { preparedSpells: ["charm_person"] });
  const { tools } = harness([hero]);
  const progress = {
    revision: 1, currentAreaId: null, paths: [], areas: [], quests: [], exploration: [], elapsedMinutes: 0,
    explorationSpells: [{ spell: "arcane_eye" as const, id: "eye", casterId: hero.id, areaId: null, target: "hall", expiresMinute: 20 }],
  };
  const offered = turnTools(tools, false, [hero], progress);
  assert.ok(offered.resolve_influence_spell && offered.move_arcane_eye && offered.start_combat);
  assert.ok(!offered.use_battlefield_magic && !offered.resolve_environment_spell);
  const cast = offered.cast_spell as { inputSchema: z.ZodObject };
  const input = { spell: "charm_person", explorationSpell: { target: "guard",
    influence: { spell: "charm_person", targets: [{ name: "guard", saveModifier: 1 }] } } };
  assert.deepEqual(cast.inputSchema.parse(input), input);
  const schema = JSON.stringify(z.toJSONSchema(cast.inputSchema, { io: "input" }));
  assert.doesNotMatch(schema, /control_weather|dominate_monster/);
  const prompt = buildSystemPrompt({ campaign, players: [player], party: [hero], combat: null, activeSpells: ["arcane_eye"] });
  assert.match(prompt, /move_arcane_eye/);
  assert.match(prompt, /Charm Person/);
  assert.doesNotMatch(prompt, /weatherReadyMinute/);
  assert.equal(turnTools(tools, true, [hero]).cast_spell, tools.cast_spell);
});

function combatWith(hero: Character): CombatState {
  const goblin = BESTIARY.goblin;
  const pc: Combatant = {
    id: hero.id,
    name: hero.name,
    kind: "pc",
    playerId: hero.playerId,
    hp: hero.hp,
    maxHp: hero.maxHp,
    ac: hero.ac,
    initiative: 15,
    conditions: [],
  };
  const monster: Combatant = {
    id: "mon-1",
    name: goblin.name,
    kind: "monster",
    monsterKind: "goblin",
    hp: goblin.hp,
    maxHp: goblin.hp,
    ac: goblin.ac,
    initiative: 10,
    conditions: [],
  };
  return { active: true, round: 1, turnIndex: 0, combatants: [pc, monster] };
}

interface Harness {
  tools: Tools;
  party: () => Character[];
  combat: () => CombatState | null;
}

function harness(
  party: Character[],
  options: ExplorationCheckRequests & {
    actingId?: string | null;
    combat?: CombatState | null;
    difficulty?: ToolContext["difficulty"];
    redirectDisruptiveActions?: boolean;
    preparedRosters?: string[][];
    climaxRosters?: string[][];
    climaxEncounter?: NonNullable<Parameters<typeof buildTools>[3]>["climaxEncounter"];
    afterBattle?: boolean;
    storyPosition?: NonNullable<Parameters<typeof buildTools>[3]>["storyPosition"];
    freePlayCasterIds?: string[];
  } = {},
): Harness {
  let currentParty = party.map((character) => ({ ...character }));
  let currentCombat = options.combat ?? null;
  const actingId = options.actingId ?? null;
  const context: ToolContext = {
    campaign,
    difficulty: options.difficulty,
    players: [dm, player],
    get party() {
      return currentParty;
    },
    actor: player,
    get actingCharacter() {
      return actingId
        ? (currentParty.find((character) => character.id === actingId) ?? null)
        : null;
    },
    get combat() {
      return currentCombat;
    },
    saveCombat(next) {
      currentCombat = next;
    },
    saveCharacter(next) {
      currentParty = currentParty.map((character) =>
        character.id === next.id ? next : character,
      );
    },
    appendSummary() {
      // No campaign summary in these focused tool tests.
    },
  };
  return {
    tools: buildTools(context, undefined, false, {
      redirectDisruptiveActions: options.redirectDisruptiveActions,
      preparedRosters: options.preparedRosters,
      climaxRosters: options.climaxRosters,
      climaxEncounter:options.climaxEncounter,
      afterBattle:options.afterBattle,
      storyPosition: options.storyPosition,
      freePlayCasterIds: options.freePlayCasterIds,
      stageSkillCheck: options.stageSkillCheck,
      stageToolCheck: options.stageToolCheck,
    }),
    party: () => currentParty,
    combat: () => currentCombat,
  };
}

it("applies ranger training to qualifying checks and limits it to distinct picks", async () => {
  const ranger = makeCharacter("ranger", "guide", { level: 3, skills: ["nature", "survival"] });
  const enemy = useSupplies(ranger, { kind: "favored-enemy", revision: 0, choice: { enemy: { type: "dragon" }, language: "Draconic" } });
  assert.ok(enemy.ok);
  assert.ok(characterTraining(enemy.target).languages.includes("Draconic"));
  const terrain = useSupplies(enemy.target, { kind: "favored-terrain", revision: 1, terrain: "forest" });
  assert.ok(terrain.ok);
  assert.equal(useSupplies(terrain.target, { kind: "favored-terrain", revision: 2, terrain: "swamp" }).ok, false);
  const { resolveSkillCheck } = await import("../src/exploration-checks");
  const check = { skill: "survival", dc: 15, reason: "Track the dragon through the forest" } as const;
  const baseline = resolveSkillCheck(terrain.target, check);
  const favored = resolveSkillCheck(terrain.target, {
    ...check, relatedTerrain: "forest", enemySubject: { purpose: "track", creature: { type: "dragon" } },
  });
  assert.equal(favored.modifier, baseline.modifier + ranger.proficiencyBonus);
  assert.equal(favored.check.mode, "advantage");
  const { tools } = harness([terrain.target], { actingId: ranger.id });
  assert.match((await run(tools, "natural_explorer", { terrain: "forest", minutes: 60, alone: true })).summary!, /stealthily/);
  assert.match((await run(tools, "natural_explorer", { terrain: "forest", minutes: 59, alone: true })).summary!, /do not apply/);
});

it("spends a Primeval Awareness slot once, with a larger radius in favored terrain", async () => {
  const ranger = makeCharacter("ranger", "guide", {
    level: 3, supplies: { revision: 1, healingPotions: 0, hitDiceSpent: 0, favoredTerrains: ["forest"] },
  });
  const { tools, party } = harness([ranger], { actingId: ranger.id });
  const input = { slotLevel: 1, terrain: "forest", presentTypes: ["undead", "undead"] };
  assert.equal((await run(tools, "primeval_awareness", { ...input, slotLevel: 2 })).ok, false);
  const sensed = await run(tools, "primeval_awareness", input);
  assert.equal(sensed.ok, true);
  assert.match(sensed.summary!, /1 minute within 6 miles.*undead\.$/);
  assert.equal(party()[0].slotsUsed[0], 1);
  assert.equal((await run(tools, "primeval_awareness", input)).ok, false);
  assert.equal(party()[0].slotsUsed[0], 1);
});

it("keeps an established foe alone instead of scaling the encounter to two", async () => {
  const party = [makeCharacter("fighter", "pc-1"), makeCharacter("rogue", "pc-2")];
  const proposal = { reason: "A lone bandit attacks", monsters: [{ kind: "bandit", count: 1 }] };
  const planned = harness(party);
  const established = harness(party);
  assert.equal((await run(planned.tools, "start_combat", proposal)).ok, true);
  assert.equal((await run(established.tools, "start_combat", { ...proposal, fixedRoster: true })).ok, true);
  assert.equal(planned.combat()?.combatants.filter(({ monsterKind }) => monsterKind === "bandit").length, 2);
  assert.equal(established.combat()?.combatants.filter(({ monsterKind }) => monsterKind === "bandit").length, 1);
});

it("checks the real party before starting a prepared fight, without changing an established roster", async () => {
  const party = benchmarkParty(4, 5, BENCHMARK_PARTY, true);
  const proposal = { reason: "The satyrs charge", monsters: [{ kind: "satyr", count: 5 }], layout: "close-quarters" };
  const prepared = harness(party, { preparedRosters: [Array<string>(5).fill("satyr")] });
  const established = harness(party);
  assert.equal((await run(prepared.tools, "start_combat", proposal)).ok, true);
  const size = prepared.combat()!.combatants.filter(({ kind }) => kind === "monster").length;
  assert.ok(size > 0 && size < 5);
  assert.equal((await run(established.tools, "start_combat", { ...proposal, fixedRoster: true })).ok, true);
  assert.equal(established.combat()!.combatants.filter(({ kind }) => kind === "monster").length, 5);
  const lone = harness(benchmarkParty(1, 1, BENCHMARK_PARTY));
  const rejected = await run(lone.tools, "start_combat", {
    reason: "An ogre blocks the road", monsters: [{ kind: "ogre", count: 1 }], preparedRoster: true,
  });
  assert.equal(rejected.code, "encounter_replan");
  assert.equal(lone.combat(), null);
});

it("keeps named foes, separate groups and per-group limits during prepared roster review",async()=>{
  const {tools,combat}=harness(benchmarkParty(4,3,BENCHMARK_PARTY));
  const goblin={kind:"goblin",count:1};
  const wolf={kind:"wolf",count:1};
  for(const monsters of [
    [goblin,{...goblin,name:"Skipper"},goblin,wolf],
    [goblin,wolf,goblin,wolf],
    [{...goblin,count:12},goblin,wolf,wolf],
  ]) {
    const result=await run(tools,"start_combat",{reason:"Rivals raid the docks",preparedRoster:true,monsters});
    assert.equal(result.ok,false);
    assert.match(result.error ?? "",/at most 3 groups/);
    assert.ok(!combat());
  }
});

it("keeps the announced count after a patrol and never silently replaces a named opponent",async()=>{
  const {generateScenario}=await import("../src/scenario");
  const {simulateBattle}=await import("../src/combat-simulation");
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"ready-snow-globe-heist",
    storyLanguage:"children",oneOffHours:3,levelRange:{min:3,max:3},partyRange:{min:6,max:8}}));
  const finale=plan.encounters[plan.mainStory.climax!.encounterIndex];
  const keys=encounterMonsters(finale,7);
  const party=benchmarkParty(7,3,BENCHMARK_PARTY);
  let injured:Character[]=[];
  simulateBattle({party,layout:encounterLayout("close-quarters"),difficulty:"standard",
    monsters:[{kind:"flying_sword",count:2}],observeEnd(heroes){injured=[...heroes];}},
    "average",(75303+0x9e3779b9)>>>0);
  const table=()=>harness(injured,{difficulty:"standard",afterBattle:true,climaxRosters:[keys],
    climaxEncounter:finale,storyPosition:()=>({layout:"close-quarters",cover:false,opponentLabel:finale.prep?.opponentLabel})});
  const fight=async(named:boolean)=>{
    const game=table();
    const result=await run(game.tools,"start_combat",{reason:finale.objective,preparedRoster:true,oneOffClimax:true,
      monsters:keys.map((kind,i)=>({kind,count:1,...(named && !i && {name:"Captain"})}))});
    return {result,state:game.combat()};
  };
  const {result,state}=await fight(false);
  assert.ok(result.ok,result.error);
  assert.deepEqual(state!.combatants.flatMap(c=>c.monsterKind?[c.monsterKind]:[]),Array(3).fill("flying_sword"));
  assert.deepEqual(state!.combatants.filter(c=>c.monsterKind).map(c=>c.name).sort(),
    ["The first wind-up guard","The second wind-up guard","The third wind-up guard"]);
  assert.equal(state!.layout?.mission?.goal,finale.prep?.mission?.goal);
  assert.equal(state!.layout?.mission?.byRound,3);
  const prompt=buildSystemPrompt({campaign,players:[],party:injured,combat:state});
  assert.ok(prompt.includes(`${finale.prep!.mission!.goal}. Win by the end of round 3.`));
  assert.ok(!prompt.includes(finale.prep!.mission!.lost));
  assert.ok(!JSON.stringify(state!.layout).includes(finale.prep!.mission!.lost));
  assert.equal((await fight(true)).state,null);
  finale.prep!.reserveRosters=[{players:6,monsterKeys:Array(3).fill("flying_sword")},
    {players:7,monsterKeys:["flying_sword"]},{players:7,monsterKeys:Array(3).fill("ogre")}];
  assert.equal((await fight(false)).result.code,"encounter_replan");
});

for(const [level,sizes] of [[3,[4,6,7,8]],[4,[2,8]],[5,[2,6,7,8]]] as const)
it(`starts level ${level} Christmas combat with the advertised guards and earned cover`,async()=>{
  const {generateScenario}=await import("../src/scenario");
  const {plan}=await generateScenario(NewCampaignSchema.parse({preparedAdventure:"christmas-star",
    storyLanguage:"children",oneOffHours:1,levelRange:{min:level,max:level},partyRange:{min:2,max:8}}));
  const encounter=plan.encounters[plan.mainStory.climax!.encounterIndex];
  for(const size of sizes) for(const difficulty of ["story","standard","challenging"] as const) for(const cover of [false,true]) {
    const keys=encounterMonsters(encounter,size);
    if(level===3 && size>=6) assert.deepEqual(keys,["animated_armor","flying_sword","flying_sword"]);
    const {tools,combat}=harness(benchmarkParty(size,level,BENCHMARK_PARTY),{difficulty,climaxRosters:[keys],
      storyPosition:(_,finale)=>({layout:encounter.prep?.layout,cover:finale && cover})});
    const result=await run(tools,"start_combat",{reason:encounter.objective,preparedRoster:true,oneOffClimax:true,
      monsters:keys.map(kind=>({kind,count:1}))});
    assert.equal(result.ok,true,result.error);
    const state=combat()!;
    assert.ok(state.storyClimax);
    assert.deepEqual(state.combatants.flatMap(c=>c.monsterKind?[c.monsterKind]:[]).sort(),[...keys].sort());
    assert.equal(!!state.layout?.zones.find(z=>z.id===state.layout?.partyStart)?.halfCover,cover);
  }
});

it("replans a fragile one-off finale for two level-three heroes and reviews the revised roster", async () => {
  const party = benchmarkParty(2, 3, BENCHMARK_PARTY);
  const { tools, combat } = harness(party, { climaxRosters: [["stirge", "stirge"]] });
  const proposal = { reason: "The guardians attack", layout: "close-quarters", monsters: [{ kind: "stirge", count: 2 }] };

  const rejected = await run(tools, "start_combat", proposal);
  assert.equal(rejected.code, "encounter_replan");
  assert.match(rejected.error ?? "", /finale is too easy.*100 adjusted XP \(trivial\)/);
  assert.equal(combat(), null);

  const revised = await run(tools, "start_combat", {
    ...proposal, oneOffClimax: true, monsters: [{ kind: "gray_ooze", count: 2 }],
  });
  assert.equal(revised.ok, true);
  assert.equal(combat()?.storyClimax, true);
  assert.deepEqual(combat()?.combatants.flatMap(({ monsterKind }) => monsterKind ? [monsterKind] : []), ["gray_ooze", "gray_ooze"]);

  const earlyFight = harness(party, { climaxRosters: [["stirge", "stirge"]] });
  assert.equal((await run(earlyFight.tools, "start_combat", { ...proposal, preparedRoster: true, oneOffClimax: false })).ok, true);
  assert.equal(earlyFight.combat()?.storyClimax, undefined);
});

it("starts a deadly established fight with the exact roster even when a foe exceeds the single-monster budget", async () => {
  const party = [makeCharacter("fighter", "pc-1")];
  const { tools, combat } = harness(party);
  const proposal = {
    reason: "The ogre attacks",
    monsters: [{ kind: "ogre", count: 1 }],
  };
  const balanced = await run(tools, "start_combat", proposal);
  assert.equal(balanced.code, "encounter_replan");
  assert.equal(combat(), null);

  const established = await run(tools, "start_combat", { ...proposal, fixedRoster: true });
  assert.equal(established.ok, true);
  assert.deepEqual(combat()?.combatants.flatMap(({ monsterKind }) => monsterKind ? [monsterKind] : []), ["ogre"]);
});

it("returns a recoverable result for an oversized roster and can start with the foes able to engage", async () => {
  const { tools, combat } = harness([makeCharacter("fighter", "pc-1")]);
  const proposal = { reason: "A bandit company charges", fixedRoster: true };
  const oversized = await run(tools, "start_combat", { ...proposal, monsters: [{ kind: "bandit", count: 19 }] });
  assert.equal(oversized.code, "encounter_replan");
  assert.match(oversized.error ?? "", /at most 18 monsters; 19 were supplied/);
  assert.equal(combat(), null);

  const frontRanks = await run(tools, "start_combat", { ...proposal, monsters: [{ kind: "bandit", count: 18 }] });
  assert.equal(frontRanks.ok, true);
  assert.equal(combat()?.combatants.filter(({ monsterKind }) => monsterKind === "bandit").length, 18);
});

it("blocks bystander initiative when the host redirects disruptive player actions", async () => {
  const { tools, combat } = harness([makeCharacter("fighter", "pc-1")], { redirectDisruptiveActions: true });
  const result = await run(tools, "start_combat", { reason: "An unprovoked swing", bystander: "The older woman" });
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /redirect attacks on bystanders/);
  assert.equal(combat(), null);
});

it("applies ancestry lore only to matching History checks, including Reliable Talent", async (t) => {
  t.mock.method(Math, "random", () => 0.05);
  for (const key of ["hill_dwarf", "rock_gnome"] as const) {
    const hero = makeCharacter("rogue", key, { level: 11, proficiencyBonus: 4, skills: [], lineage: { key } });
    const { tools } = harness([hero], { actingId: hero.id });
    const check = { skill: "history", dc: 12, reason: "recall the origin" };
    const stone = await run(tools, "ability_check", { ...check, historySubject: "stonework" });
    const device = await run(tools, "ability_check", { ...check, historySubject: "technology" });
    assert.match(stone.summary ?? "", key === "hill_dwarf" ? /Reliable Talent/ : /FAILURE/);
    assert.match(device.summary ?? "", key === "rock_gnome" ? /Reliable Talent/ : /FAILURE/);
  }
});

it("uses Indomitable Might on Strength skill and tool checks only", async (t) => {
  t.mock.method(Math, "random", () => 0);
  const hero = makeCharacter("barbarian", "builder", { level: 18 });
  const { tools } = harness([hero], { actingId: hero.id });
  const check = { dc: hero.abilities.str, reason: "raise the gate" };
  const result = await run(tools, "ability_check", { ...check, skill: "athletics" });
  assert.match(result.summary ?? "", /Indomitable Might.*SUCCESS/);
  const tool = { ...check, available: true, tool: "Smith’s tools" };
  assert.match((await run(tools, "tool_check", { ...tool, ability: "str" })).summary ?? "", /SUCCESS/);
  assert.match((await run(tools, "tool_check", { ...tool, ability: "dex" })).summary ?? "", /FAILURE/);
});

it("exposes requested checks only when the table can stage them and blocks immediate rolls", async (t) => {
  const hero = makeCharacter("rogue", "scout");
  const settings = { actingId: hero.id };
  const immediate = harness([hero], settings).tools;
  assert.equal(immediate.request_skill_check, undefined);
  assert.equal(immediate.request_tool_check, undefined);

  const stageSkillCheck = t.mock.fn(() => null);
  const stageToolCheck = t.mock.fn(() => null);
  const { tools } = harness([hero], { ...settings, stageSkillCheck, stageToolCheck });
  const skill = { skill: "investigation", dc: 12, reason: "examine the lock" };
  const tool = { tool: "Thieves’ tools", ability: "dex", available: true, dc: 14, reason: "pick the lock" };
  const changedCircumstances = "The lock has a second tumbler.";

  assert.equal((await run(tools, "ability_check", skill)).ok, false);
  assert.equal((await run(tools, "tool_check", tool)).ok, false);
  assert.equal((await run(tools, "request_skill_check", { ...skill, characterId: hero.id })).ok, true);
  assert.equal((await run(tools, "request_tool_check", { ...tool, characterId: hero.id, changedCircumstances })).ok, true);
  assert.deepEqual(stageSkillCheck.mock.calls.map(({ arguments: args }) => args), [[hero.id, skill, undefined]]);
  assert.deepEqual(stageToolCheck.mock.calls.map(({ arguments: args }) => args), [[hero.id, tool, changedCircumstances]]);
});

it("uses tool proficiency and Reliable Talent without stacking a skill", async (t) => {
  const hero = makeCharacter("rogue", "locksmith", { level: 11, proficiencyBonus: 4 });
  t.mock.method(Math, "random", () => 0.05);
  const { tools } = harness([hero], { actingId: hero.id });
  const input = { ability: "dex", available: true, dc: 10, reason: "open a case" };
  const trained = await run(tools, "tool_check", { ...input, tool: "Thieves’ tools" });
  assert.match(trained.summary ?? "", /SUCCESS/);
  const untrained = await run(tools, "tool_check", { ...input, tool: "Smith’s tools" });
  assert.match(untrained.summary ?? "", /FAILURE/);
  const expert = { ...hero, supplies: { ...characterSupplies(hero), thievesExpertise: true as const } };
  const specialist = harness([expert], { actingId: hero.id });
  const dc = 10 + Math.floor((hero.abilities.dex - 10) / 2) + 8;
  const attempt = { ...input, tool: "Thieves’ tools", dc };
  assert.match((await run(tools, "tool_check", attempt)).summary ?? "", /FAILURE/);
  assert.match((await run(specialist.tools, "tool_check", attempt)).summary ?? "", /SUCCESS/);
});

it("uses the adjusted DC to resolve hero checks and saves", async (t) => {
  const hero = makeCharacter("wizard", "pc-wizard");
  t.mock.method(Math, "random", () => 0.65); // Natural 14, with no Charisma modifier.
  const { tools: story } = harness([hero], { actingId: hero.id, difficulty: "story" });
  const { tools: challenging } = harness([hero], { actingId: hero.id, difficulty: "challenging" });
  const check = { skill: "persuasion", dc: 15, reason: "Request help" };
  const save = { ability: "cha", dc: 15, reason: "Resist a curse" };
  assert.match((await run(story, "ability_check", check)).summary ?? "", /DC 13 — SUCCESS/);
  assert.match((await run(challenging, "ability_check", check)).summary ?? "", /DC 17 — FAILURE/);
  assert.match((await run(story, "saving_throw", save)).summary ?? "", /DC 13 — SUCCESS/);
  assert.match((await run(challenging, "saving_throw", save)).summary ?? "", /DC 17 — FAILURE/);
});

describe("cast_spell tool", () => {
  const battlefield = (hero: Character) => {
    const layout = { zones: [{ id: "near", name: "Near" }, { id: "middle", name: "Middle" }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "middle", feet: 5 }, { from: "middle", to: "far", feet: 20 }],
      partyStart: "near", enemyStart: "far" };
    const state = { ...combatWith(hero), layout };
    state.combatants[0].zoneId = "near";
    state.combatants[1] = { ...state.combatants[1], zoneId: "far", hp: 100, maxHp: 100 };
    return state;
  };

  it("replaces Polymorph statistics, preserves allegiance, and carries excess damage into the original form", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["polymorph"] });
    const arena = battlefield(wizard);
    const battle = harness([wizard], { actingId: wizard.id, combat: arena });
    const use = (form: string) => run(battle.tools, "use_form_spell", { use: { spell: "polymorph", targets: [{ targetId: "mon-1", form }] } });
    assert.equal((await use("brown_bear")).ok, false);
    assert.ok((await use("rat")).ok);
    const state = battle.combat()!;
    const transformed = state.combatants[1];
    assert.equal(wildShapeStats(transformed)?.key, "rat");
    assert.equal(partySide(transformed), false);
    const excess = resolveCombatDamage(transformed, transformed.hp + 3, false, () => 0, "fire", state);
    assert.equal(excess.target.wildShape, undefined);
    assert.equal(excess.target.hp, 97);
    const restored = reconcileSpellConditions({ ...state, combatants: [state.combatants[0], excess.target] });
    assert.equal(restored.combatants[0].concentration, undefined);
  });

  it("changes multiple Animal Shapes and preserves current HP when switching Shapechange forms", async () => {
    const druid = makeCharacter("druid", "druid", { level: 17, preparedSpells: ["animal_shapes", "shapechange"] });
    const bear = makeCharacter("fighter", "bear");
    const wolf = makeCharacter("fighter", "wolf");
    const fight = battlefield(druid);
    fight.combatants.push({ ...combatWith(bear).combatants[0], zoneId: "near" }, { ...combatWith(wolf).combatants[0], zoneId: "near" });
    const party = [druid, bear, wolf];
    const animals = harness(party, { actingId: druid.id, combat: fight });
    const cast = await run(animals.tools, "use_form_spell", { use: {
      spell: "animal_shapes", targets: [{ targetId: bear.id, form: "brown_bear", willing: true }, { targetId: wolf.id, form: "wolf", willing: true }],
    } });
    assert.ok(cast.ok, cast.error);
    assert.deepEqual(animals.combat()!.combatants.slice(2).map((actor) => wildShapeStats(actor)?.key), ["brown_bear", "wolf"]);
    const reshaped = harness(animals.party(), { actingId: druid.id, combat: { ...animals.combat()!, turn: undefined } });
    assert.ok((await run(reshaped.tools, "use_form_spell", { use: {
      spell: "animal_shapes", reuse: true, targets: [{ targetId: wolf.id, form: "giant_eagle" }],
    } })).ok);
    assert.deepEqual(reshaped.party()[0].slotsUsed, animals.party()[0].slotsUsed);
    const change = harness(party, { actingId: druid.id, combat: fight });
    assert.ok((await run(change.tools, "use_form_spell", { use: {
      spell: "shapechange", sceneConfirmed: true, targets: [{ targetId: druid.id, form: "wolf" }],
    } })).ok);
    const wolfHp = change.combat()!.combatants[0].hp;
    const reuse = harness(change.party(), { actingId: druid.id, combat: { ...change.combat()!, turn: undefined } });
    assert.ok((await run(reuse.tools, "use_form_spell", { use: {
      spell: "shapechange", reuse: true, sceneConfirmed: true, targets: [{ targetId: druid.id, form: "brown_bear" }],
    } })).ok);
    assert.equal(reuse.combat()!.combatants[0].hp, wolfHp);
    assert.equal(reuse.combat()!.combatants[0].maxHp, BESTIARY.brown_bear.hp);
  });

  it("keeps a mature True Polymorph on the character and reapplies it in the next encounter", async () => {
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["true_polymorph"] });
    const battle = harness([wizard], { actingId: wizard.id, combat: battlefield(wizard) });
    assert.ok((await run(battle.tools, "use_form_spell", { use: { spell: "true_polymorph", targets: [{ targetId: wizard.id, form: "brown_bear" }] } })).ok);
    const shifted = battle.combat()!;
    const mature = reconcileSpellConditions({ ...shifted, round: shifted.combatants[0].concentration!.expiresRound });
    assert.equal(mature.combatants[0].concentration, undefined);
    assert.equal(mature.combatants[0].wildShape?.magic?.concentrationId, undefined);
    const hero = syncHeroVitality(wizard, mature.combatants[0]);
    assert.equal(hero.supplies?.permanentForm?.form, "brown_bear");
    const next = startCombat({ characters: [hero], monsters: [{ kind: "goblin", count: 1 }] });
    assert.equal(next.combatants.find(({ id }) => id === hero.id)?.maxHp, BESTIARY.brown_bear.hp);
  });

  it("duplicates an unprepared spell at base strength through Wish and spends only a ninth-level slot", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["wish"] });
    const battle = harness([wizard], { actingId: wizard.id, combat: battlefield(wizard) });
    assert.equal((await run(battle.tools, "cast_spell", { spell: "wish", wishDuplicate: "time_stop" })).ok, false);
    assert.ok((await run(battle.tools, "cast_spell", { spell: "wish", wishDuplicate: "magic_missile", targetId: "mon-1" })).ok);
    assert.equal(battle.party()[0].slotsUsed[8], 1);
    assert.equal(battle.party()[0].slotsUsed[0] ?? 0, 0);
    assert.equal(battle.combat()!.combatants[1].hp, 94);
  });

  it("spares designated creatures and removes Prismatic Wall layers in order", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["prismatic_wall"] });
    const fight = battlefield(wizard);
    const wall = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(wall.tools, "cast_spell", { spell: "prismatic_wall", zoneId: "middle", exemptIds: [wizard.id] })).ok);
    const divider = wall.combat()!;
    const near = (target: Combatant) => placeCombatant(divider, target, "middle");
    assert.equal(applyMovementHazards(divider, near(divider.combatants[0]), 5, false, () => 0).events.length, 0);
    const crossed = applyMovementHazards(divider, near(divider.combatants[1]), 20, false, () => 0);
    assert.equal(crossed.state.combatants[1].hp, 50);
    assert.ok(combatConditions(crossed.state.combatants[1]).includes("restrained"));
    const strip = (evidence: object) => run(wall.tools, "record_prismatic_layer", { sourceId: wizard.id, originId: "middle", evidence });
    assert.equal((await strip({ kind: "strong-wind" })).ok, false);
    assert.ok((await strip({ kind: "damage", damageType: "cold", amount: 25 })).ok);
    assert.ok((await strip({ kind: "strong-wind" })).ok);
    assert.equal(wall.combat()!.spellAreas?.[0].layersRemoved, 2);
  });

  it("only offers Hellish Rebuke to a caster who knows it, then spends a Pact Magic slot", () => {
    const caster = makeCharacter("warlock", "witch", { level: 5, preparedSpells: ["hellish_rebuke"] });
    const fight = battlefield(caster);
    const after = { ...fight, combatants: [{ ...fight.combatants[0], hp: 2 }, fight.combatants[1]] };
    assert.equal(offerHellishRebuke(fight, after, "mon-1", caster.id, { ...caster, preparedSpells: [] }).pendingReaction, undefined);
    const offered = offerHellishRebuke(fight, after, "mon-1", caster.id, caster);
    const prompt = offered.pendingReaction;
    assert.equal(prompt?.kind, "hellish-rebuke");
    if (prompt?.kind !== "hellish-rebuke") return;
    const result = resolveMagicReaction(offered, caster, prompt, { id: prompt.id, response: "cast", slotLevel: 3 }, () => 0, () => 0);
    assert.ok(result.ok);
    assert.equal(result.state.combatants[1].hp, 96);
    assert.equal(result.state.combatants[0].reactionSpent, true);
    assert.equal(result.caster?.slotsUsed[2], 1);
  });

  it("caps an unprotected fall at twenty dice and applies no damage below ten feet", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const fighter = makeCharacter("fighter", "fighter");
    const fight = battlefield(fighter);
    const table = harness([fighter], { actingId: fighter.id, combat: fight });
    const fall = await run(table.tools, "request_feather_fall", { falling: [
      { targetId: fighter.id, feet: 9 }, { targetId: "mon-1", feet: 500 },
    ] });
    assert.ok(fall.ok);
    const [hero, monster] = table.combat()!.combatants;
    assert.equal(hero.hp, fighter.hp);
    assert.ok(!hero.conditions.includes("prone"));
    assert.equal(monster.hp, 80);
    assert.ok(monster.conditions.includes("prone"));
  });

  it("lets Feather Fall protect selected creatures without preventing the rest from taking falling damage", async () => {
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["feather_fall"] });
    const fight = battlefield(wizard);
    const table = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(table.tools, "request_feather_fall", { casterId: wizard.id,
      falling: [{ targetId: wizard.id, feet: 40 }, { targetId: "mon-1", feet: 40 }],
    })).ok);
    const pending = table.combat()!.pendingReaction;
    assert.equal(pending?.kind, "feather-fall");
    if (pending?.kind !== "feather-fall") return;
    const saved = resolveMagicReaction(table.combat()!, wizard, pending, { id: pending.id, response: "cast", slotLevel: 1,
      protectedIds: [wizard.id] }, () => 0, () => 0);
    assert.ok(saved.ok);
    assert.equal(saved.state.combatants[0].hp, wizard.hp);
    assert.equal(saved.state.combatants[1].hp, 96);
    assert.ok(combatConditions(saved.state.combatants[1]).includes("prone"));
    const high = resolveMagicReaction(table.combat()!, wizard, { ...pending, falling: [{ targetId: wizard.id, feet: 625 }] },
      { id: pending.id, response: "cast", slotLevel: 1 }, () => 0, () => 0);
    assert.ok(high.ok);
    assert.equal(high.state.combatants[0].hp, wizard.hp - 2);
  });

  it("moves Antimagic Field with the caster, suppresses ongoing spell effects, and restores them when it ends", async () => {
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["antimagic_field", "magic_missile"] });
    const fight = battlefield(wizard);
    fight.combatants[0].timedEffects = [{ spell: "mage_armor", sourceId: wizard.id, expiresRound: 50, armorClass: 16 }];
    const battle = harness([wizard], { actingId: wizard.id, combat: fight });
    const cast = await run(battle.tools, "cast_spell", { spell: "antimagic_field", zoneId: "near" });
    assert.ok(cast.ok, cast.error);
    const field = battle.combat()!;
    assert.equal(antimagicAt(field, "near"), true);
    assert.equal(combatArmorClass(field, field.combatants[0]), fight.combatants[0].ac);
    const moved = reconcileSpellConditions(placeCombatant(field, field.combatants[0], "far"));
    assert.equal(antimagicAt(moved, "near"), false);
    assert.equal(antimagicAt(moved, "far"), true);
    assert.equal(moved.spellAreas?.[0].originId, "far");
    const again = harness(battle.party(), { actingId: wizard.id, combat: { ...moved, turn: undefined } });
    assert.match((await run(again.tools, "cast_spell", { spell: "magic_missile", targetId: "mon-1" })).error ?? "", /Antimagic Field/);
    const ended = reconcileSpellConditions({ ...moved, combatants: moved.combatants.map((actor) => ({ ...actor, concentration: undefined })) });
    assert.equal(antimagicAt(ended, "far"), false);
    assert.equal(combatArmorClass(ended, ended.combatants[0]), 16);
    assert.equal(ended.combatants[0].timedEffects?.[0].expiresRound, 50);
  });

  it("charges Delayed Blast Fireball, detonates once, and lands suspended creatures when focus ends", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["delayed_blast_fireball", "reverse_gravity"] });
    const fight = battlefield(wizard);
    fight.layout.paths[1].feet = 60;
    const bead = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(bead.tools, "cast_spell", { spell: "delayed_blast_fireball", zoneId: "far" })).ok);
    const charged = advanceTurn(bead.combat()!, () => 0).state;
    assert.equal(charged.spellAreas?.[0].charge, 1);
    assert.equal(charged.combatants[1].hp, 100);
    const endFocus = (state: CombatState) => reconcileSpellConditions({
      ...state, combatants: state.combatants.map((actor) => actor.id === wizard.id ? { ...actor, concentration: undefined } : actor),
    });
    const blast = endFocus(charged);
    assert.equal(blast.combatants[1].hp, 87);
    assert.equal(reconcileSpellConditions(blast).combatants[1].hp, 87);
    const reverse = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(reverse.tools, "cast_spell", { spell: "reverse_gravity", zoneId: "far", areaPlacement: { ceilingFeet: 20 } })).ok);
    const inverted = reverse.combat()!;
    assert.equal(inverted.combatants[1].hp, 98);
    assert.ok(combatConditions(inverted.combatants[1]).includes("suspended"));
    const landed = endFocus(inverted);
    assert.equal(landed.combatants[1].hp, 96);
    assert.ok(combatConditions(landed.combatants[1]).includes("prone"));
    assert.ok(!combatConditions(landed.combatants[1]).includes("suspended"));
  });

  it("shakes the ground and escalates Storm of Vengeance through the chosen lightning and freezing rain", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const druid = makeCharacter("druid", "druid", { level: 17, hp: 100, maxHp: 100, preparedSpells: ["earthquake", "storm_of_vengeance"] });
    const fight = battlefield(druid);
    const quake = harness([druid], { actingId: druid.id, combat: fight });
    assert.ok((await run(quake.tools, "cast_spell", { spell: "earthquake", zoneId: "far" })).ok);
    assert.ok(combatConditions(quake.combat()!.combatants[1]).includes("prone"));
    assert.ok(isDifficultArea(quake.combat()!, "far"));
    const rolls = [0, 0, 0, .99];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const storm = harness([druid], { actingId: druid.id, combat: fight });
    assert.ok((await run(storm.tools, "cast_spell", { spell: "storm_of_vengeance", zoneId: "far", areaPlacement: { lightningIds: ["mon-1"] } })).ok);
    let state = storm.combat()!;
    assert.ok(combatConditions(state.combatants[1]).includes("deafened"));
    const nextRound = (current: CombatState) => advanceTurn({ ...current, turnIndex: 1 }, () => 0.99).state;
    state = nextRound(state);
    assert.equal(state.combatants[1].hp, 92);
    state = nextRound(state);
    assert.equal(state.combatants[1].hp, 62);
    state = nextRound(nextRound(state));
    assert.ok(isDifficultArea(state, "far"));
    assert.equal(state.combatants[1].hp, 44);
  });

  it("directs a compelled creature and counts Prismatic Spray's indigo saves", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const bard = makeCharacter("bard", "bard", { level: 17, preparedSpells: ["compulsion"] });
    const compelled = harness([bard], { actingId: bard.id, combat: battlefield(bard) });
    assert.ok((await run(compelled.tools, "cast_spell", { spell: "compulsion", targetIds: ["mon-1"] })).ok);
    assert.ok((await run(compelled.tools, "use_battlefield_magic", { use: { kind: "direct-compulsion", zoneId: "near" } })).ok);
    const enemyTurn = advanceTurn(compelled.combat()!, () => 0).state;
    const move = resolveMonsterTurn(enemyTurn, () => 0)!;
    assert.equal(move.state.combatants[1].zoneId, "near");

    const rolls = [0, 0.7];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["prismatic_spray"] });
    const spray = harness([wizard], { actingId: wizard.id, combat: battlefield(wizard) });
    assert.ok((await run(spray.tools, "cast_spell", { spell: "prismatic_spray", zoneId: "middle" })).ok);
    let state = spray.combat()!;
    assert.ok(combatConditions(state.combatants[1]).includes("restrained"));
    for (let i = 0; i < 3; i++) state = advanceTurn({ ...state, turnIndex: 1 }, () => 0).state;
    assert.ok(combatConditions(state.combatants[1]).includes("petrified"));
  });

  it("reuses a telekinetic grip and commands an upcast Arcane Hand without a second slot", async (t) => {
    const rolls = [0, 0.99, 0.99, 0, 0, 0, 0, 0, 0, 0];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["arcane_hand", "telekinesis"] });
    const fight = battlefield(wizard);
    const telekinesis = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(telekinesis.tools, "use_battlefield_magic", { use: {
      kind: "telekinesis", targetId: "mon-1", destinationId: "middle", cast: true,
    } })).ok);
    assert.equal(telekinesis.combat()!.combatants[1].zoneId, "middle");
    assert.ok(combatConditions(telekinesis.combat()!.combatants[1]).includes("restrained"));
    const hand = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(hand.tools, "use_battlefield_magic", { use: { kind: "arcane-hand", zoneId: "middle", cast: true, slotLevel: 6 } })).ok);
    assert.equal(activeArcaneHand(hand.combat()!.combatants[0])?.hp, wizard.hp);
    const ready = harness(hand.party(), { actingId: wizard.id, combat: { ...hand.combat()!, turn: undefined } });
    assert.ok((await run(ready.tools, "use_battlefield_magic", { use: {
      kind: "arcane-hand", zoneId: "far", command: "fist", targetId: "mon-1",
    } })).ok);
    assert.equal(ready.combat()!.combatants[1].hp, 88);
    assert.deepEqual(ready.party()[0].slotsUsed, hand.party()[0].slotsUsed);
  });

  it("starts extra Time Stop turns without advancing the round and ends on outside effects", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["time_stop", "magic_missile"] });
    const fight = battlefield(wizard);
    const time = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(time.tools, "cast_spell", { spell: "time_stop" })).ok);
    const paused = time.combat()!;
    assert.equal(paused.timeStop?.turns, 2);
    assert.notEqual(combatTurn(paused).id, combatTurn(fight).id);
    const next = advanceTurn(paused, () => 0).state;
    assert.equal(next.timeStop?.turns, 1);
    assert.equal(next.turnIndex, paused.turnIndex);
    assert.equal(next.round, paused.round);
    assert.equal(advanceTurn(next, () => 0).state.timeStop, undefined);
    const changed = { ...next, combatants: [next.combatants[0], { ...next.combatants[1], hp: 99 }] };
    assert.equal(settleStoppedTime(next, changed).timeStop, undefined);
    assert.ok((await run(time.tools, "cast_spell", { spell: "magic_missile", targetId: "mon-1" })).ok);
    assert.equal(time.combat()!.timeStop, undefined);
  });

  it("breaches an ice panel and deals cold damage when a creature crosses its space", async (t) => {
    t.mock.method(Math, "random", () => 0.99);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["wall_of_ice"] });
    const fight = battlefield(wizard);
    const ice = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(ice.tools, "cast_spell", { spell: "wall_of_ice", zoneId: "middle" })).ok);
    const solid = ice.combat()!;
    assert.equal(encounterDestinations(solid, solid.combatants[0]).length, 0);
    const brittle = { ...solid, turn: undefined, spellAreas: [{ ...solid.spellAreas![0], panelDamage: { middle: 29 } }] };
    const breaker = harness(ice.party(), { actingId: wizard.id, combat: brittle });
    assert.ok((await run(breaker.tools, "use_defensive_magic", { use: {
      kind: "attack-wall", sourceId: wizard.id, originId: "middle", zoneId: "middle",
    } })).ok);
    const open = breaker.combat()!;
    assert.equal(open.spellAreas?.[0].panelDamage?.middle, 30);
    assert.equal(encounterDestinations(open, open.combatants[0])[0]?.zoneId, "middle");
    const crossed = applyMovementHazards(open, placeCombatant(open, open.combatants[0], "middle"), 5, false, () => 0);
    assert.equal(crossed.events[0]?.spell, "wall_of_ice");
    assert.equal(crossed.events[0]?.damage, 5);
  });
  it("wards direct attacks with Sanctuary and mirrors each resisted hit through Warding Bond", async (t) => {
    t.mock.method(Math, "random", () => 0.99);
    const cleric = makeCharacter("cleric", "cleric", { level: 17, maxHp: 35, hp: 35, preparedSpells: ["sanctuary", "warding_bond"] });
    const ally = makeCharacter("fighter", "ally", { maxHp: 40, hp: 40 });
    const fight = combatWith(cleric);
    fight.combatants.push({ ...combatWith(ally).combatants[0], initiative: 5 });
    const battle = harness([cleric, ally], { actingId: cleric.id, combat: fight });
    assert.ok((await run(battle.tools, "cast_spell", { spell: "sanctuary" })).ok);
    const protectedTurn = advanceTurn(battle.combat()!, () => 0).state;
    const stopped = resolveMonsterTurn({ ...protectedTurn, combatants: protectedTurn.combatants.filter(({ id }) => id !== ally.id) }, () => 0)!;
    assert.match(stopped.log ?? "", /Sanctuary protects/);
    const armed = harness(battle.party(), { actingId: cleric.id, combat: { ...battle.combat()!, turn: undefined } });
    assert.ok((await run(armed.tools, "attack", { attackerId: cleric.id, targetId: "mon-1" })).ok);
    assert.ok(!armed.combat()!.combatants[0].timedEffects?.some(({ spell }) => spell === "sanctuary"));

    const bonded = harness([cleric, ally], { actingId: cleric.id, combat: fight });
    const cast = { spell: "warding_bond", targetId: ally.id };
    assert.equal((await run(bonded.tools, "cast_spell", cast)).ok, false);
    assert.ok((await run(bonded.tools, "cast_spell", { ...cast, componentsConfirmed: true })).ok);
    const state = bonded.combat()!;
    const recipient = state.combatants[2];
    assert.equal(combatArmorClass(state, recipient), ally.ac + 1);
    assert.equal(combatSavingThrow(state, recipient, { modifier: 0, dc: 12, rng: () => 0.5 }).total, 12);
    const damage = resolveCombatDamage(recipient, 15, false, () => 0, "fire", state);
    assert.equal(damage.damage, 7);
    const settled = reconcileSpellConditions({ ...state, combatants: [state.combatants[0], state.combatants[1], damage.target] });
    assert.equal(settled.combatants[0].hp, 28);
    assert.equal(settled.combatants[2].hp, 33);
    assert.equal(reconcileSpellConditions(settled).combatants[0].hp, 28);
  });

  it("uses Holy Aura and Dispel Evil and Good against an undead attacker", async (t) => {
    t.mock.method(Math, "random", () => 0.99);
    const cleric = makeCharacter("cleric", "cleric", { level: 17, maxHp: 60, hp: 60, preparedSpells: ["holy_aura", "dispel_evil_and_good"] });
    const fight = combatWith(cleric);
    fight.combatants[1] = { ...fight.combatants[1], monsterKind: "zombie", hp: 60, maxHp: 60 };
    const aura = harness([cleric], { actingId: cleric.id, combat: fight });
    assert.ok((await run(aura.tools, "cast_spell", { spell: "holy_aura", componentsConfirmed: true, targetIds: [cleric.id] })).ok);
    const state = advanceTurn(aura.combat()!, () => 0).state;
    const rolls = [0.9, 0.95, 0.25, 0.99, 0.99, 0];
    const hit = resolveMonsterTurn(state, () => rolls.shift() ?? 0)!;
    assert.equal(hit.action?.attack.attack.mode, "disadvantage");
    assert.ok(combatConditions(hit.state.combatants[1]).includes("blinded"));
    const lost = reconcileSpellConditions({ ...hit.state, combatants: hit.state.combatants.map((actor) =>
      actor.id === cleric.id ? { ...actor, concentration: undefined } : actor) });
    assert.ok(!combatConditions(lost.combatants[1]).includes("blinded"));

    const ward = harness([cleric], { actingId: cleric.id, combat: fight });
    assert.ok((await run(ward.tools, "cast_spell", { spell: "dispel_evil_and_good" })).ok);
    const armed = harness(ward.party(), { actingId: cleric.id, combat: { ...ward.combat()!, turn: undefined } });
    const [hero, enemy] = ward.combat()!.combatants;
    assert.equal(combatAttackMode(enemy, hero, false, false, 5, ward.combat()!), "disadvantage");
    assert.ok((await run(armed.tools, "use_defensive_magic", { use: { kind: "dismiss-outsider", targetId: enemy.id, awayFromHome: true } })).ok);
    assert.equal(armed.combat()!.combatants[0].concentration, undefined);
  });

  it("blocks movement and effects with placed walls and preserves a fully concentrated stone wall", async (t) => {
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["wall_of_force", "wall_of_stone", "disintegrate"] });
    const layout = {
      zones: [{ id: "near", name: "Near" }, { id: "middle", name: "Middle" }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "middle", feet: 5 }, { from: "middle", to: "far", feet: 10 }],
      partyStart: "near", enemyStart: "far", preset: "close-quarters" as const,
    };
    const fight = { ...combatWith(wizard), layout };
    fight.combatants[0].zoneId = "near";
    fight.combatants[1].zoneId = "far";
    const force = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(force.tools, "cast_spell", { spell: "wall_of_force", zoneId: "middle" })).ok);
    const state = force.combat()!;
    assert.equal(canTargetCombatant(state, state.combatants[0], state.combatants[1]), false);
    assert.equal(encounterDestinations(state, state.combatants[0]).length, 0);
    const ready = harness(force.party(), { actingId: wizard.id, combat: { ...state, turn: undefined } });
    assert.ok((await run(ready.tools, "cast_spell", { spell: "disintegrate", dispelArea: {
      spell: "wall_of_force", sourceId: wizard.id, originId: "middle",
    } })).ok);
    assert.equal(ready.combat()!.spellAreas?.length, 0);
    const stone = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(stone.tools, "cast_spell", { spell: "wall_of_stone", zoneId: "middle", componentsConfirmed: true })).ok);
    const completed = advanceTurn({ ...stone.combat()!, round: 100, turnIndex: 1 }, () => 0).state;
    assert.equal(completed.spellAreas?.[0].permanent, true);
    assert.equal(completed.combatants[0].concentration, undefined);
    assert.equal(encounterDestinations(completed, completed.combatants[0]).length, 0);
    t.mock.method(Math, "random", () => 0.99);
    const cracked = { ...completed, spellAreas: [{ ...completed.spellAreas![0], panelDamage: { middle: 179 } }] };
    const breaker = harness(stone.party(), { actingId: wizard.id, combat: cracked });
    assert.ok((await run(breaker.tools, "use_defensive_magic", {
      use: { kind: "attack-wall", sourceId: wizard.id, originId: "middle", zoneId: "middle" },
    })).ok);
    assert.equal(encounterDestinations(breaker.combat()!, breaker.combat()!.combatants[0])[0]?.zoneId, "middle");
  });

  it("uses a stationary globe, both cage forms, and an enclosed creature's sphere", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["globe_of_invulnerability", "forcecage", "resilient_sphere", "disintegrate"] });
    const layout = encounterLayout("open-approach")!;
    const fight = { ...combatWith(wizard), layout };
    fight.combatants[0].zoneId = layout.partyStart;
    fight.combatants[1].zoneId = layout.enemyStart;
    const globe = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(globe.tools, "cast_spell", { spell: "globe_of_invulnerability", zoneId: layout.partyStart, slotLevel: 7 })).ok);
    assert.equal(globeBlocks(globe.combat()!, layout.enemyStart, layout.partyStart, 6), true);
    assert.equal(globeBlocks(globe.combat()!, layout.enemyStart, layout.partyStart, 7), false);

    for (const cageForm of ["bars", "box"] as const) {
      const cage = harness([wizard], { actingId: wizard.id, combat: fight });
      assert.ok((await run(cage.tools, "cast_spell", { spell: "forcecage", zoneId: layout.partyStart,
        componentsConfirmed: true, areaPlacement: { cageForm } })).ok);
      const state = cage.combat()!;
      assert.equal(encounterDestinations(state, state.combatants[0]).length, 0);
      assert.equal(canTargetCombatant(state, state.combatants[0], state.combatants[1]), cageForm === "bars");
      const teleport = resolveSpellTeleport(state, state.combatants[0], SPELLS.dimension_door, layout.enemyStart, undefined, () => 0);
      assert.equal(teleport?.blocked, true);
    }

    const sphere = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.ok((await run(sphere.tools, "cast_spell", { spell: "resilient_sphere", targetId: wizard.id })).ok);
    const state = sphere.combat()!;
    assert.equal(encounterDestinations(state, state.combatants[0]).length, 0);
    assert.equal(resolveCombatDamage(state.combatants[0], 20, false, () => 0, "fire", state).damage, 0);
    const ready = harness(sphere.party(), { actingId: wizard.id, combat: { ...state, turn: undefined } });
    assert.ok((await run(ready.tools, "cast_spell", { spell: "disintegrate", targetId: wizard.id })).ok);
    assert.equal(ready.combat()!.combatants[0].hp, wizard.hp);
    assert.equal(ready.combat()!.combatants[0].concentration, undefined);
  });

  it("hedges out living creatures with Antilife Shell and ends when forced over them", async () => {
    const druid = makeCharacter("druid", "druid", { level: 17, preparedSpells: ["antilife_shell"] });
    const layout = {
      zones: [{ id: "near", name: "Near" }, { id: "far", name: "Far" }],
      paths: [{ from: "near", to: "far", feet: 15 }],
      partyStart: "near", enemyStart: "far", preset: "close-quarters" as const,
    };
    const fight = { ...combatWith(druid), layout };
    fight.combatants[0].zoneId = "near";
    fight.combatants[1].zoneId = "far";
    const battle = harness([druid], { actingId: druid.id, combat: fight });
    assert.ok((await run(battle.tools, "cast_spell", { spell: "antilife_shell" })).ok);
    const state = battle.combat()!;
    assert.equal(encounterDestinations(state, state.combatants[1]).length, 0);
    assert.equal(encounterDestinations(state, { ...state.combatants[1], monsterKind: "skeleton" }).length, 1);
    assert.equal(placeCombatant(state, state.combatants[0], "far").combatants[0].concentration, undefined);
  });
  it("resolves an allied summon attack and removes it on concentration loss without awarding a foe", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const druid = makeCharacter("druid", "druid", { level: 9, preparedSpells: ["conjure_animals"] });
    const battle = harness([druid], { actingId: druid.id, combat: combatWith(druid) });
    assert.ok((await run(battle.tools, "cast_summon", { sceneConfirmed: true,
      summoning: { spell: "conjure_animals", tier: 1, roster: [{ profile: "brown_bear", count: 1 }] },
    })).ok);
    const state = battle.combat()!;
    const ally = state.combatants.find(({ summoned }) => summoned)!;
    assert.ok(partySide(ally));
    assert.ok((await run(battle.tools, "order_summons", { memberIds: [ally.id], order: { kind: "attack", targetId: "mon-1" } })).ok);
    const monsterTurn = advanceTurn(battle.combat()!, () => 0).state;
    const allyTurn = advanceTurn(monsterTurn, () => 0).state;
    assert.equal(allyTurn.combatants[allyTurn.turnIndex].id, ally.id);
    const hit = resolveMonsterTurn(allyTurn, () => 0.99)!;
    assert.equal(hit.action?.targetId, "mon-1");
    assert.equal(hit.outcome, "victory");
    const lost = {
      ...state, combatants: state.combatants.map((actor) => actor.id === druid.id ? { ...actor, concentration: undefined } : actor),
    };
    const afterLoss = advanceTurn(lost, () => 0).state;
    assert.ok(afterLoss.combatants.find(({ id }) => id === ally.id)?.withdrawn);
    assert.equal(combatOutcome(afterLoss), "ongoing");
    assert.equal(rollEncounterLoot({ ...afterLoss, combatants: afterLoss.combatants.map((actor) =>
      actor.id === ally.id ? { ...actor, hp: 0 } : actor) }), null);
  });

  it("consumes Command on the target's next turn and applies Divine Word's current-HP tiers", async (t) => {
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const cleric = makeCharacter("cleric", "cleric", { level: 17, preparedSpells: ["command", "divine_word"] });
    const layout = encounterLayout("close-quarters")!;
    const combat = { ...combatWith(cleric), layout };
    combat.combatants[0] = { ...combat.combatants[0], zoneId: layout.partyStart };
    combat.combatants[1] = { ...combat.combatants[1], zoneId: layout.enemyStart };
    const other = { ...combat.combatants[1], id: "mon-2", hp: 28, maxHp: 80 };
    combat.combatants.push(other);
    const command = harness([cleric], { actingId: cleric.id, combat });
    const targets = ["mon-1", "mon-2"];
    const control = { kind: "command", word: "grovel", understoodAndSafe: true };
    assert.equal((await run(command.tools, "cast_spell", { spell: "command", targetIds: targets, control })).ok, false);
    assert.equal((await run(command.tools, "cast_spell", { spell: "command", targetIds: targets, slotLevel: 2, control })).ok, true);
    const next = advanceTurn(command.combat()!, () => 0).state;
    assert.equal(next.turn?.control?.kind, "command");
    assert.ok(combatConditions(next.combatants[1]).includes("prone"));
    assert.equal(controlAllows(next, "attack", cleric.id), false);
    assert.equal(resolveMonsterTurn(next, () => 0)?.state.combatants[1].spellConditions, undefined);

    const word = harness([cleric], { actingId: cleric.id, combat });
    assert.equal((await run(word.tools, "cast_spell", { spell: "divine_word", targetIds: targets })).ok, true);
    assert.equal(word.combat()!.combatants[1].hp, 0);
    assert.deepEqual(combatConditions(word.combat()!.combatants[2]), ["deafened", "blinded", "stunned"]);
    assert.equal(word.combat()!.combatants[2].spellConditions?.[0].expiresRound, 601);
  });

  it("counts Flesh to Stone saves, retains only fully concentrated petrification, and escapes Maze with a check", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["flesh_to_stone", "maze"] });
    const fight = combatWith(wizard);
    const stone = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(stone.tools, "cast_spell", { spell: "flesh_to_stone", targetId: "mon-1",
      control: { kind: "flesh_to_stone", flesh: true } })).ok, true);
    const maintain = (state: CombatState, roll: number) => advanceTurn({ ...state, turnIndex: 1 }, () => roll).state;
    let state = stone.combat()!;
    state = maintain(state, 0);
    state = maintain(state, 0.99);
    state = maintain(state, 0);
    state = maintain(state, 0);
    assert.deepEqual(state.combatants[1].spellConditions?.[0].progress, { successes: 1, failures: 3 });
    assert.ok(combatConditions(state.combatants[1]).includes("petrified"));
    const expired = maintain({ ...state, round: 10 }, 0);
    assert.equal(expired.combatants[0].concentration, undefined);
    assert.ok(combatConditions(expired.combatants[1]).includes("petrified"));
    const broken = { ...state, combatants: state.combatants.map((actor, index) => index ? actor : { ...actor, concentration: undefined }) };
    assert.ok(!combatConditions(maintain(broken, 0).combatants[1]).includes("petrified"));

    const maze = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(maze.tools, "cast_spell", { spell: "maze", targetId: "mon-1" })).ok, true);
    const trapped = advanceTurn(maze.combat()!, () => 0).state;
    assert.ok(combatConditions(trapped.combatants[1]).includes("banished"));
    const escape = escapeMaze(trapped, trapped.combatants[1], 0, () => 0.99);
    assert.ok(escape.ok && escape.success);
    assert.equal(escape.state.combatants[0].concentration, undefined);
  });

  it("resolves Confusion's saved turn roll and Weird's opening damage in positioned combat", async (t) => {
    t.mock.method(Math, "random", () => 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["confusion", "weird"] });
    const layout = encounterLayout("open-approach")!;
    const fight = { ...combatWith(wizard), layout };
    fight.combatants[0] = { ...fight.combatants[0], zoneId: layout.partyStart };
    fight.combatants[1] = { ...fight.combatants[1], zoneId: layout.enemyStart, hp: 30, maxHp: 30 };
    assert.ok(spellAreaZoneIds(fight, layout.enemyStart, SPELLS.confusion, 7).length >
      spellAreaZoneIds(fight, layout.enemyStart, SPELLS.confusion).length);
    const confusion = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(confusion.tools, "cast_spell", { spell: "confusion", zoneId: layout.enemyStart })).ok, true);
    assert.equal(canReact(confusion.combat()!.combatants[1]), false);
    const confused = advanceTurn(confusion.combat()!, () => 0.3).state;
    assert.deepEqual(confused.turn?.control, { kind: "confusion", roll: 4 });
    assert.equal(controlAllows(confused, "move"), false);
    const recovered = resolveMonsterTurn(confused, () => 0.99)!.state;
    assert.equal(recovered.combatants[0].concentration, undefined);

    const weird = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(weird.tools, "cast_spell", { spell: "weird", zoneId: layout.enemyStart })).ok, true);
    const start = advanceTurn(weird.combat()!, () => 0);
    assert.equal(start.areaEvents?.find(({ spell }) => spell === "weird")?.damage, 4);
    assert.equal(start.state.combatants[1].hp, 26);
  });

  it("handles Feeblemind, a non-concentration curse, and Contagion's three saves", async (t) => {
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["feeblemind", "bestow_curse", "magic_missile"] });
    const fight = combatWith(wizard);
    fight.combatants[1] = { ...fight.combatants[1], hp: 100, maxHp: 100 };
    const feeble = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(feeble.tools, "cast_spell", { spell: "feeblemind", targetId: "mon-1" })).ok, true);
    assert.equal(feeble.combat()!.combatants[1].hp, 96);
    assert.ok(combatConditions(feeble.combat()!.combatants[1]).includes("feebleminded"));
    const curse = harness([wizard], { actingId: wizard.id, combat: fight });
    assert.equal((await run(curse.tools, "cast_spell", { spell: "bestow_curse", slotLevel: 5, targetId: "mon-1",
      control: { kind: "bestow_curse", curse: { kind: "damage" } } })).ok, true);
    assert.equal(curse.combat()!.combatants[0].concentration, undefined);
    const next = advanceTurn(advanceTurn(curse.combat()!, () => 0).state, () => 0).state;
    const follow = harness(curse.party(), { actingId: wizard.id, combat: next });
    assert.equal((await run(follow.tools, "cast_spell", { spell: "magic_missile", targetId: "mon-1" })).ok, true);
    assert.equal(follow.combat()!.combatants[1].hp, 93);

    const cleric = makeCharacter("cleric", "cleric", { level: 17, preparedSpells: ["contagion"] });
    const sick = harness([cleric], { actingId: cleric.id, combat: combatWith(cleric) });
    rolls.push(0.99);
    assert.equal((await run(sick.tools, "cast_spell", { spell: "contagion", targetId: "mon-1",
      control: { kind: "contagion", disease: "slimy doom" } })).ok, true);
    let state = sick.combat()!;
    const hurt = resolveCombatDamage(state.combatants[1], 1, false, () => 0, "cold", state);
    assert.ok(combatConditions(hurt.target).includes("stunned"));
    for (let index = 0; index < 3; index++) state = advanceTurn({ ...state, turnIndex: 1 }, () => 0.99).state;
    assert.equal(state.combatants[1].spellConditions, undefined);
  });

  it("consumes Branding Smite on the first weapon hit and suppresses invisibility", async (t) => {
    const rolls: number[] = [];
    t.mock.method(Math, "random", () => rolls.shift() ?? 0);
    const paladin = makeCharacter("paladin", "paladin", { level: 9, preparedSpells: ["branding_smite"] });
    const fight = combatWith(paladin);
    fight.combatants[1] = { ...fight.combatants[1], hp: 80, maxHp: 80, conditions: ["invisible"] };
    const battle = harness([paladin], { actingId: paladin.id, combat: fight });
    assert.equal((await run(battle.tools, "cast_spell", { spell: "branding_smite", slotLevel: 3 })).ok, true);
    rolls.push(0.99, 0.99);
    const attack = await run(battle.tools, "attack", { attackerId: paladin.id, targetId: "mon-1" });
    assert.ok(attack.ok, JSON.stringify(attack));
    assert.match(attack.summary!, /radiant from Branding Smite/);
    assert.ok(combatConditions(battle.combat()!.combatants[1]).includes("branded"));
    assert.ok(!combatConditions(battle.combat()!.combatants[1]).includes("invisible"));
    assert.equal(battle.combat()!.combatants[0].concentration?.targetId, "mon-1");
  });

  it("spends a noble's reaction to parry a melee spell that would otherwise hit", async (t) => {
    const cleric = makeCharacter("cleric", "parry-test", { preparedSpells: ["inflict_wounds"] });
    const noble = BESTIARY.noble;
    const combat = combatWith(cleric);
    combat.combatants[1] = {
      ...combat.combatants[1], name: noble.name, monsterKind: noble.key, hp: noble.hp, maxHp: noble.hp, ac: noble.ac,
    };
    t.mock.method(Math, "random", () => 0.52); // 11 + 5 hits AC 15 but misses AC 17.
    const { tools, combat: saved } = harness([cleric], { actingId: cleric.id, combat });
    const cast = await run(tools, "cast_spell", { spell: "inflict_wounds", targetId: "mon-1" });
    assert.equal(cast.ok, true);
    assert.match(cast.summary ?? "", /parries the attack/);
    assert.equal(saved()?.combatants[1].reactionSpent, true);
    assert.equal(saved()?.combatants[1].hp, noble.hp);
  });

  it("checks Mage Hand's carried weight and Mending's break size", async () => {
    const wizard = makeCharacter("wizard", "wizard", { cantrips: ["mage_hand", "mending"] });
    const { tools, party } = harness([wizard], { actingId: wizard.id });
    const mageHand = { spell: "mage_hand", explorationCantrip: { effect: "retrieve", detail: "a flask from the open crate" } };
    const mending = { spell: "mending", explorationCantrip: { effect: "repair", detail: "the tear in the sail" } };
    assert.match((await run(tools, "cast_spell", mageHand)).error ?? "", /Specify the weight/);
    assert.match((await run(tools, "cast_spell", mending)).error ?? "", /Specify the longest dimension/);

    const carry = (carriedPounds: number) => run(tools, "cast_spell", {
      ...mageHand, explorationCantrip: { ...mageHand.explorationCantrip, carriedPounds },
    });
    assert.partialDeepStrictEqual(await carry(10), { ok: true, range: "30 feet", carriedPounds: 10 });
    assert.match((await carry(10.1)).error ?? "", /cannot carry more than 10 pounds/);
    assert.equal((await run(tools, "cast_spell", {
      ...mageHand, explorationCantrip: { effect: "open_with_hand", detail: "the unlocked cabinet", carriedPounds: 0 },
    })).ok, true);

    const repair = (breakInches: number) => run(tools, "cast_spell", {
      ...mending, explorationCantrip: { ...mending.explorationCantrip, breakInches },
    });
    assert.partialDeepStrictEqual(await repair(12), { ok: true, range: "touch", castingTime: "1 minute", breakInches: 12 });
    assert.match((await repair(12.1)).error ?? "", /longer than 1 foot/);
    assert.deepEqual(party()[0], wizard);

    const combat = combatWith(wizard);
    const encounter = harness([wizard], { actingId: wizard.id, combat });
    assert.match((await run(encounter.tools, "cast_spell", mending)).error ?? "", /during exploration/);
    assert.deepEqual(encounter.combat(), combat);
  });

  it("resolves each exploration cantrip only for a known, supported effect without spending slots", async () => {
    const casts = [
      { className: "druid", spell: "druidcraft", effect: "bloom", detail: "the closed rosebud", range: "30 feet" },
      { className: "druid", spell: "druidcraft", effect: "weather", detail: "clear skies, then rain at dusk", range: "30 feet" },
      { className: "wizard", spell: "prestidigitation", effect: "clean", detail: "the muddy key", range: "10 feet" },
      { className: "cleric", spell: "thaumaturgy", effect: "open", detail: "the unlocked window", range: "30 feet" },
    ] as const;
    for (const { className, spell, effect, detail, range } of casts) {
      const hero = makeCharacter(className, className, { cantrips: [spell] });
      const { tools, party } = harness([hero], { actingId: hero.id });
      const input = { spell, explorationCantrip: { effect, detail } };
      const result = await run(tools, "cast_spell", input);
      assert.equal(result.ok, true);
       assert.partialDeepStrictEqual(result, { spell, effect, detail, range });
       if (effect === "weather") assert.partialDeepStrictEqual(result, { forecastHours: 24, signRounds: 1 });
      assert.deepEqual(party()[0], hero);
      assert.match((await run(tools, "cast_spell", { spell })).error ?? "", /Choose one supported effect/);
      assert.match((await run(tools, "cast_spell", { ...input, slotLevel: 1 })).error ?? "", /do not use a spell slot/);

      const combat = combatWith(hero);
      const encounter = harness([hero], { actingId: hero.id, combat });
      assert.match((await run(encounter.tools, "cast_spell", input)).error ?? "", /during exploration/);
      assert.deepEqual(encounter.combat(), combat);
    }

    const cleric = makeCharacter("cleric", "cleric", { cantrips: ["thaumaturgy"] });
    const { tools } = harness([cleric], { actingId: cleric.id });
    const explorationCantrip = { effect: "clean", detail: "the muddy key" };
    assert.match((await run(tools, "cast_spell", { spell: "thaumaturgy", explorationCantrip })).error ?? "", /Choose one supported effect/);
    assert.match((await run(tools, "cast_spell", { spell: "prestidigitation", explorationCantrip })).error ?? "", /does not have Prestidigitation prepared/);
  });

  it("spends the declaring hero's slot during a shared free-play round", async () => {
    const cleric = makeCharacter("cleric", "cleric", { preparedSpells: ["cure_wounds"], hp: 1 });
    const other = makeCharacter("cleric", "other", { preparedSpells: ["cure_wounds"] });
    const { tools, party } = harness([cleric, other], { actingId: other.id, freePlayCasterIds: [cleric.id] });
    const cast = { spell: "cure_wounds", targetId: cleric.id };
    assert.equal((await run(tools, "cast_spell", cast)).ok, false);
    assert.equal((await run(tools, "cast_spell", { ...cast, casterId: other.id })).ok, false);
    assert.equal((await run(tools, "cast_spell", { ...cast, casterId: cleric.id })).ok, true);
    const [healed, untouched] = party();
    assert.ok(healed.hp > cleric.hp);
    assert.equal(healed.slotsUsed[0], 1);
    assert.deepEqual(untouched.slotsUsed, other.slotsUsed);
  });

  it("holds Produce Flame as a portable light, then extinguishes it even when the hurl misses", async (t) => {
    const druid = makeCharacter("druid", "pc-druid", { cantrips: ["produce_flame"] });
    const state = combatWith(druid);
    const layout = encounterLayout("shadowed-ruins");
    state.layout = { ...layout, zones: layout.zones.map((zone) => ({ ...zone, darkness: "natural" })) };
    state.combatants[0].zoneId = "party";
    state.combatants[1].zoneId = "enemy";
    const h = harness([druid], { actingId: druid.id, combat: state });
    const hold = await run(h.tools, "cast_spell", { spell: "produce_flame", targetId: druid.id });
    assert.equal(hold.ok, true);
    const lit = h.combat()!;
    assert.equal(lit.combatants[0].produceFlameExpiresRound, 101);
    assert.equal(encounterIllumination(lit, "middle"), "bright");
    assert.equal(encounterIllumination(lit, "enemy"), "dim");
    assert.equal(encounterIllumination(lit, "exit"), undefined, "Light does not bend around a blocked path");
    const expired = advanceTurn({ ...lit, round: 100, turnIndex: 1 }).state;
    assert.equal(expired.combatants[0].produceFlameExpiresRound, undefined);

    const ready = advanceTurn(advanceTurn(lit).state).state;
    const next = harness([druid], { actingId: druid.id, combat: ready });
    t.mock.method(Math, "random", () => 0);
    const attempt = await run(next.tools, "cast_spell", { spell: "produce_flame", targetId: "mon-1" });
    assert.equal(attempt.ok, true);
    assert.match(attempt.summary ?? "", /MISS/);
    assert.equal(next.combat()?.combatants[0].produceFlameExpiresRound, undefined);
    assert.equal(encounterIllumination(next.combat()!, "enemy"), undefined);
  });

  it("grants True Strike advantage only on the next turn and spends it on the first attack against that target", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { cantrips: ["true_strike", "fire_bolt"] });
    const combat = combatWith(wizard);
    combat.combatants[1] = { ...combat.combatants[1], hp: 60, maxHp: 60 };
    const h = harness([wizard], { actingId: wizard.id, combat });
    assert.equal((await run(h.tools, "cast_spell", { spell: "true_strike", targetId: "mon-1" })).ok, true);
    const cast = h.combat()!;
    const [source, target] = cast.combatants;
    assert.equal(combatAttackMode(source, target, false, false, null, cast), "normal");
    const ready = advanceTurn(advanceTurn(cast).state).state;
    const [caster, enemy] = ready.combatants;
    assert.equal(combatAttackMode(caster, enemy, false, false, null, ready), "advantage");
    assert.equal(combatAttackMode(caster, { ...enemy, id: "other" }, false, false, null, ready), "normal");
    const next = harness([wizard], { actingId: wizard.id, combat: ready });
    t.mock.method(Math, "random", () => 0);
    const attack = await run(next.tools, "cast_spell", { spell: "fire_bolt", targetId: "mon-1" });
    assert.equal(attack.ok, true);
    assert.equal(attack.attack?.attack.mode, "advantage");
    assert.equal(next.combat()?.combatants[0].concentration, undefined);
  });

  it("casts Death Ward once, and only consumes it when damage would reduce the target to zero", async () => {
    const cleric = makeCharacter("cleric", "cleric", { level: 7, preparedSpells: ["death_ward"] });
    const h = harness([cleric], { actingId: cleric.id, combat: combatWith(cleric) });
    const cast = await run(h.tools, "cast_spell", { spell: "death_ward" });
    assert.equal(cast.ok, true);
    assert.equal(h.party()[0].slotsUsed[3], 1);
    const warded = h.combat()!.combatants[0];
    assert.equal(warded.deathWardExpiresRound, 4801);
    const padded = { ...warded, temporaryHp: { amount: 3 } };
    const firstHit = resolveCombatDamage(padded, warded.hp);
    assert.equal(firstHit.target.hp, 3);
    assert.equal(firstHit.target.deathWardExpiresRound, 4801);
    const lethal = resolveCombatDamage(firstHit.target, warded.maxHp + 5, true);
    assert.equal(lethal.deathWard, true);
    assert.equal(lethal.target.hp, 1);
    assert.equal(lethal.target.deathWardExpiresRound, undefined);
    assert.equal(resolveCombatDamage(lethal.target, 1).target.life?.status, "dying");
    const expired = advanceTurn({ ...h.combat()!, round: 4800, turnIndex: 1 }).state;
    assert.equal(expired.combatants[0].deathWardExpiresRound, undefined);
  });

  it("applies Power Word Kill at 100 current HP without rolling, unless Death Ward protects the target", async (t) => {
    const wizard = makeCharacter("wizard", "wizard", { level: 17, preparedSpells: ["power_word_kill"] });
    const random = t.mock.method(Math, "random", () => { throw new Error("Power Word Kill does not roll"); });
    const castAt = async (hp: number, deathWardExpiresRound?: number) => {
      const combat = combatWith(wizard);
      combat.combatants[1] = { ...combat.combatants[1], hp, maxHp: 150, deathWardExpiresRound, temporaryHp: { amount: 20 } };
      const h = harness([wizard], { actingId: wizard.id, combat });
      const cast = await run(h.tools, "cast_spell", { spell: "power_word_kill", targetId: "mon-1" });
      assert.equal(cast.ok, true);
      assert.equal(h.party()[0].slotsUsed[8], 1);
      return h.combat()!.combatants[1];
    };
    assert.equal((await castAt(101, 5)).deathWardExpiresRound, 5);
    assert.equal((await castAt(101)).hp, 101);
    const warded = await castAt(100, 5);
    assert.equal(warded.deathWardExpiresRound, undefined);
    assert.equal(warded.hp, 100);
    assert.equal((await castAt(100)).hp, 0);
    assert.equal(random.mock.callCount(), 0);
  });

  it("disintegrates a hero only if the damage drops them to zero despite Death Ward", async (t) => {
    const wizard = makeCharacter("wizard", "wizard", { level: 13, preparedSpells: ["disintegrate"] });
    const fighter = makeCharacter("fighter", "fighter", { hp: 45, maxHp: 70 });
    const random = t.mock.method(Math, "random", () => 0);
    const castAtAlly = async (deathWardExpiresRound?: number) => {
      const combat = combatWith(wizard);
      combat.combatants.push({ ...combatWith(fighter).combatants[0], deathWardExpiresRound });
      const h = harness([wizard, fighter], { actingId: wizard.id, combat });
      const cast = await run(h.tools, "cast_spell", { spell: "disintegrate", targetId: fighter.id, slotLevel: 7 });
      assert.equal(cast.ok, true);
      assert.equal(h.party()[0].slotsUsed[6], 1);
      return { cast, ally: h.combat()!.combatants[2] };
    };
    const protectedAlly = await castAtAlly(5);
    assert.equal(random.mock.callCount(), 14, "13 damage dice and one save");
    assert.equal(protectedAlly.ally.hp, 1);
    assert.match(protectedAlly.cast.summary ?? "", /Death Ward leaves/);
    const destroyed = await castAtAlly();
    assert.equal(destroyed.ally.life?.status, "dead");
    assert.match(destroyed.cast.summary ?? "", /disintegrates/);
  });

  it("lets Vicious Mockery hinder a monster's next attack exactly once", async (t) => {
    const bard = makeCharacter("bard", "pc-bard");
    const h = harness([bard], { actingId: bard.id, combat: combatWith(bard) });
    t.mock.method(Math, "random", () => 0);
    const cast = await run(h.tools, "cast_spell", { spell: "vicious_mockery", targetId: "mon-1" });
    assert.equal(cast.ok, true);
    const marked = h.combat()!;
    assert.equal(marked.combatants[1].hp, BESTIARY.goblin.hp - 1);
    const monsterTurn = advanceTurn(marked).state;
    const rolls = [0, 0.9, 0];
    const attacked = resolveMonsterTurn(monsterTurn, () => rolls.shift() ?? 0);
    assert.ok(attacked);
    assert.equal(attacked.action?.attack.attack.mode, "disadvantage");
    assert.equal(attacked.state.combatants[1].mockeryExpiresRound, undefined);
    assert.equal(advanceTurn(monsterTurn).state.combatants[1].mockeryExpiresRound, undefined);
  });

  it("maximizes Blight damage against plants and spends a slot without harming undead", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 7, preparedSpells: ["blight"] });
    const castAt = (monsterKind: "awakened_shrub" | "skeleton") => {
      const combat = combatWith(wizard);
      Object.assign(combat.combatants[1], { monsterKind, hp: 100, maxHp: 100 });
      return harness([wizard], { actingId: wizard.id, combat });
    };
    t.mock.method(Math, "random", () => 0);
    const shrub = castAt("awakened_shrub");
    const blighted = await run(shrub.tools, "cast_spell", { spell: "blight", targetId: "mon-1" });
    assert.equal(blighted.ok, true);
    assert.equal(shrub.combat()!.combatants[1].hp, 36);

    const skeleton = castAt("skeleton");
    const unaffected = await run(skeleton.tools, "cast_spell", { spell: "blight", targetId: "mon-1" });
    assert.equal(unaffected.ok, true);
    assert.match(unaffected.summary ?? "", /unaffected/);
    assert.equal(skeleton.combat()!.combatants[1].hp, 100);
    assert.equal(skeleton.party()[0].slotsUsed[3], 1);
  });

  it("advances initiative if a wizard is downed by their own Fireball", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 5, hp: 1, preparedSpells: ["fireball"] });
    const combat = combatWith(wizard);
    const noPositions = harness([wizard], { actingId: wizard.id, combat });
    const rejected = await run(noPositions.tools, "cast_spell", { spell: "fireball", zoneId: "party" });
    assert.equal(rejected.ok, false);
    assert.deepEqual(noPositions.party()[0].slotsUsed, []);

    combat.layout = encounterLayout("open-approach");
    combat.combatants[0].zoneId = "party";
    combat.combatants[1].zoneId = "enemy";
    const fallen = makeCharacter("cleric", "pc-cleric", { hp: 0, life: { status: "stable" } });
    combat.combatants.push({ ...combatWith(fallen).combatants[0], life: fallen.life, zoneId: "middle" });
    const positioned = harness([wizard, fallen], { actingId: wizard.id, combat });
    const rolls = Array<number>(9).fill(0);
    t.mock.method(Math, "random", () => {
      assert.ok(rolls.length, "The unconscious cleric must not roll a Dexterity save");
      return rolls.shift()!;
    });
    const cast = await run(positioned.tools, "cast_spell", { spell: "fireball", zoneId: "party" });
    assert.equal(cast.ok, true);
    const next = positioned.combat()!;
    assert.deepEqual(rolls, []);
    assert.equal(next.turnIndex, 1);
    assert.equal(next.combatants[1].hp, BESTIARY.goblin.hp);
    assert.deepEqual(next.combatants[0].life, { status: "dying", successes: 0, failures: 0 });
    assert.deepEqual(next.combatants[2].life, { status: "dying", successes: 0, failures: 1 });
    assert.equal(positioned.party()[0].slotsUsed[2], 1);
  });

  it("checks Shield of Faith concentration when the caster takes direct damage", async (t) => {
    const cleric = makeCharacter("cleric", "pc-cleric", { preparedSpells: ["shield_of_faith"] });
    const freePlay = harness([cleric], { actingId: cleric.id });
    const outside = await run(freePlay.tools, "cast_spell", { spell: "shield_of_faith" });
    assert.equal(outside.ok, false);
    assert.deepEqual(freePlay.party()[0].slotsUsed, []);
    const h = harness([cleric], { actingId: cleric.id, combat: combatWith(cleric) });
    const cast = await run(h.tools, "cast_spell", { spell: "shield_of_faith" });
    assert.equal(cast.ok, true);
    t.mock.method(Math, "random", () => 0);
    const damage = await run(h.tools, "apply_damage", { targetId: cleric.id, amount: 1, reason: "Falling stone" });
    assert.equal(damage.ok, true);
    assert.match(damage.summary ?? "", /loses concentration on Shield of Faith .*DC 10/);
    assert.equal(h.combat()?.combatants[0].concentration, undefined);
  });

  it("slows a Ray of Frost target until the caster's next turn begins", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard");
    const combat = combatWith(wizard);
    combat.combatants[1] = { ...combat.combatants[1], hp: 30, maxHp: 30 };
    const casting = harness([wizard], { actingId: wizard.id, combat });
    t.mock.method(Math, "random", () => 0.75);
    const result = await run(casting.tools, "cast_spell", { spell: "ray_of_frost", targetId: "mon-1" });
    assert.equal(result.ok, true);
    const slowed = advanceTurn(casting.combat()!).state;
    assert.equal(remainingMovement(slowed, slowed.combatants[1]), 20);
    const nextTurn = advanceTurn(slowed).state;
    assert.equal(nextTurn.combatants[1].timedEffects, undefined);
    assert.equal(remainingMovement(advanceTurn(nextTurn).state, nextTurn.combatants[1]), 30);
  });

  it("uses Spare the Dying to stabilize at 0 HP without spending a slot", async () => {
    const cleric = makeCharacter("cleric", "pc-cleric");
    const fallen = makeCharacter("fighter", "pc-fighter", { hp: 0, life: { status: "dying", successes: 1, failures: 2 } });
    const combat = combatWith(cleric);
    combat.combatants.push({ ...combatWith(fallen).combatants[0], life: fallen.life, conditions: ["unconscious"] });
    const h = harness([cleric, fallen], { actingId: cleric.id, combat });
    assert.equal((await run(h.tools, "cast_spell", { spell: "spare_the_dying", targetId: cleric.id })).ok, false);
    assert.equal((await run(h.tools, "cast_spell", { spell: "spare_the_dying", targetId: fallen.id })).ok, true);
    const stabilized = h.combat()!.combatants.find(({ id }) => id === fallen.id);
    assert.equal(stabilized?.hp, 0);
    assert.deepEqual(stabilized?.life, { status: "stable" });
    assert.deepEqual(h.party()[0].slotsUsed, []);
    assert.equal(h.combat()?.turn?.action, "cantrip");
  });

  it("enforces Blur's self target and ends its disadvantage if the caster loses concentration", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 3, preparedSpells: ["blur"] });
    const casting = harness([wizard], { actingId: wizard.id, combat: combatWith(wizard) });
    assert.equal((await run(casting.tools, "cast_spell", { spell: "blur", targetId: "mon-1" })).ok, false);
    assert.deepEqual(casting.party()[0].slotsUsed, []);
    assert.equal((await run(casting.tools, "cast_spell", { spell: "blur" })).ok, true);
    const blurred = casting.combat()!;
    assert.equal(blurred.combatants[0].concentration?.expiresRound, 11);
    assert.equal(combatAttackMode(blurred.combatants[1], blurred.combatants[0], false, false, 5, blurred), "disadvantage");
    t.mock.method(Math, "random", () => 0);
    const damaged = await run(casting.tools, "apply_damage", { targetId: wizard.id, amount: 1, reason: "Falling stone" });
    assert.match(damaged.summary ?? "", /loses concentration on Blur/);
    const broken = casting.combat()!;
    assert.equal(combatAttackMode(broken.combatants[1], broken.combatants[0], false, false, 5, broken), "normal");
  });

  it("marks a Guiding Bolt target until an attack consumes the effect or the caster's next turn ends", async (t) => {
    t.mock.method(Math, "random", () => 0.6);
    const cleric = makeCharacter("cleric", "pc-cleric", { preparedSpells: ["guiding_bolt"] });
    const combat = combatWith(cleric);
    combat.combatants[1] = { ...combat.combatants[1], hp: 40, maxHp: 40, ac: 10 };
    const casting = harness([cleric], { actingId: cleric.id, combat });
    const spell = await run(casting.tools, "cast_spell", { spell: "guiding_bolt", targetId: "mon-1" });
    assert.equal(spell.ok, true);
    const marked = casting.combat()!;
    assert.deepEqual(marked.combatants[1].guidingLight, { sourceId: cleric.id, expiresRound: 2 });
    const nextTurn = advanceTurn(advanceTurn(marked).state).state;
    assert.equal(nextTurn.round, 2);
    assert.ok(nextTurn.combatants[1].guidingLight);
    const attacking = harness([cleric], { actingId: cleric.id, combat: nextTurn });
    const attack = await run(attacking.tools, "attack", { attackerId: cleric.id, targetId: "mon-1" });
    assert.equal(attack.ok, true);
    assert.equal(attack.attack?.attack.mode, "advantage");
    assert.equal(attacking.combat()!.combatants[1].guidingLight, undefined);
    assert.equal(advanceTurn(nextTurn).state.combatants[1].guidingLight, undefined);
  });

  it("rejects spells from a class without spellcasting", async () => {
    const fighter = makeCharacter("fighter", "pc-fighter");
    const h = harness([fighter], { actingId: fighter.id });
    const result = await run(h.tools, "cast_spell", {
      spell: "fire_bolt",
      targetId: fighter.id,
    });
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /cannot cast spells/);
  });

  it("spends a slot and applies automatic damage", async () => {
    const wizard = makeCharacter("wizard", "pc-wizard");
    const h = harness([wizard], {
      actingId: wizard.id,
      combat: combatWith(wizard),
    });

    const first = await run(h.tools, "cast_spell", {
      spell: "magic_missile",
      targetId: "mon-1",
    });
    assert.equal(first.ok, true);
    assert.equal(first.slotLevel, 1);
    assert.ok(
      (h.combat()?.combatants.find((combatant) => combatant.id === "mon-1")
        ?.hp ?? 99) < BESTIARY.goblin.hp,
    );
    assert.deepEqual(
      h.party().find((character) => character.id === wizard.id)?.slotsUsed,
      [1],
    );

    const repeated = await run(h.tools, "cast_spell", {
      spell: "magic_missile",
      targetId: "mon-1",
    });
    assert.equal(repeated.ok, false);
    assert.match(repeated.error ?? "", /action has already been used/);
    assert.deepEqual(
      h.party().find((character) => character.id === wizard.id)?.slotsUsed,
      [1],
    );

    const spentWizard = { ...wizard, slotsUsed: [2] };
    const newTurn = harness([spentWizard], {
      actingId: wizard.id,
      combat: combatWith(spentWizard),
    });
    const exhausted = await run(newTurn.tools, "cast_spell", {
      spell: "magic_missile",
      targetId: "mon-1",
    });
    assert.equal(exhausted.ok, false);
    assert.match(exhausted.error ?? "", /spell slots/);
  });

  it("splits upcast Magic Missile darts and respects an active Shield", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 3, preparedSpells: ["magic_missile"] });
    const combat = combatWith(wizard);
    const goblin = { ...combat.combatants[1], hp: 20, maxHp: 20 };
    combat.combatants = [
      combat.combatants[0], goblin, { ...goblin, id: "mon-2", shielded: true }, { ...goblin, id: "mon-3" },
    ];
    const h = harness([wizard], { combat, actingId: wizard.id });
    const faces = [0, 0.25, 0.5, 0.75];
    let next = 0;
    const random = t.mock.method(Math, "random", () => faces[next++]);
    const cast = (targetIds: string[]) => run(h.tools, "cast_spell", {
      spell: "magic_missile", slotLevel: 2, targetIds,
    });
    assert.equal((await cast(["mon-1", "mon-2", "mon-1"])).ok, false);
    assert.equal(random.mock.callCount(), 0);
    const result = await cast(["mon-1", "mon-2", "mon-1", "mon-3"]);
    assert.equal(result.ok, true);
    assert.equal(random.mock.callCount(), 4);
    assert.deepEqual(result.dartRolls, ["mon-1", "mon-2", "mon-1", "mon-3"].map((targetId, index) => ({
      targetId, name: goblin.name, blocked: index === 1,
      roll: { count: 1, sides: 4, modifier: 1, expression: "1d4+1", rolls: [index + 1], total: index + 2 },
    })));
    assert.deepEqual(h.combat()?.combatants.slice(1).map(({ hp }) => hp), [14, 20, 15]);
    assert.equal(h.party()[0].slotsUsed[1], 1);
  });

  it("does not spend slots on cantrips", async () => {
    const wizard = makeCharacter("wizard", "pc-cantrip");
    const h = harness([wizard], {
      actingId: wizard.id,
      combat: combatWith(wizard),
    });

    const result = await run(h.tools, "cast_spell", {
      spell: "fire_bolt",
      targetId: "mon-1",
    });
    assert.equal(result.ok, true);
    assert.equal(result.slotLevel, 0);
    assert.deepEqual(
      h.party().find((character) => character.id === wizard.id)?.slotsUsed,
      [],
    );
  });

  it("ends only the chosen condition with Lesser Restoration and releases linked concentration", async () => {
    const cleric = makeCharacter("cleric", "pc-cleric", { level: 3, preparedSpells: ["lesser_restoration"] });
    const ally = makeCharacter("fighter", "pc-ally");
    const combat = combatWith(cleric);
    const monster = combat.combatants[1];
    combat.combatants = [
      combat.combatants[0],
      {
        ...combatWith(ally).combatants[0], conditions: ["poisoned"],
        spellConditions: [{
          condition: "paralyzed", spell: "hold_person", sourceId: monster.id, concentrationId: "hold",
          expiresRound: 11, dc: 11, saveModifier: 0,
        }],
      },
      {
        ...monster, concentration: {
          id: "hold", spell: "hold_person", targetId: ally.id, expiresRound: 11, saveModifier: 0,
        },
      },
    ];
    const h = harness([cleric, ally], { actingId: cleric.id, combat });
    const cast = (restoreCondition?: string) => run(h.tools, "cast_spell", {
      spell: "lesser_restoration", targetId: ally.id, slotLevel: 2, restoreCondition,
    });
    assert.equal((await cast()).ok, false);
    assert.equal((await cast("blinded")).ok, false);
    assert.equal((await cast("paralyzed")).ok, true);
    assert.equal(h.party()[0].slotsUsed[1], 1);
    assert.equal(h.combat()?.combatants[1].spellConditions, undefined);
    assert.deepEqual(h.combat()?.combatants[1].conditions, ["poisoned"]);
    assert.equal(h.combat()?.combatants[2].concentration, undefined);
  });

  it("uses fixed upcast Heal and clears both blindness and deafness", async (t) => {
    const cleric = makeCharacter("cleric", "pc-cleric", { level: 13, preparedSpells: ["heal"] });
    const ally = makeCharacter("fighter", "pc-ally", { maxHp: 120, hp: 1 });
    const combat = combatWith(cleric);
    combat.combatants.push({ ...combatWith(ally).combatants[0], conditions: ["blinded", "deafened", "poisoned"] });
    const h = harness([cleric, ally], { actingId: cleric.id, combat });
    const rng = t.mock.method(Math, "random", () => 0);
    assert.equal((await run(h.tools, "cast_spell", { spell: "heal", targetId: ally.id, slotLevel: 7 })).ok, true);
    assert.equal(rng.mock.callCount(), 0);
    assert.equal(h.party()[0].slotsUsed[6], 1);
    const healed = h.combat()?.combatants.find(({ id }) => id === ally.id);
    assert.equal(healed?.hp, 81);
    assert.deepEqual(healed?.conditions, ["poisoned"]);
  });

  it("applies Purity of Body to exploration saves and damage starting at monk level ten", async (t) => {
    const random = t.mock.method(Math, "random", () => 0.5);
    for (const level of [9, 10]) {
      const monk = makeCharacter("monk", "pc-monk", { level, hp: 40, maxHp: 40 });
      const h = harness([monk], { actingId: monk.id });
      const before = random.mock.callCount();
      const save = await run(h.tools, "saving_throw", { ability: "con", dc: 10, reason: "Venom", againstPoison: true });
      assert.equal(save.ok, true);
      assert.equal(random.mock.callCount() - before, level === 10 ? 0 : 1);
      const damage = (damageType: string) => run(h.tools, "apply_damage", {
        targetId: monk.id, amount: 4, reason: "Trap", damageType,
      });
      assert.ok((await damage("poison")).ok);
      assert.ok((await damage("piercing")).ok);
      assert.equal(h.party()[0].hp, level === 10 ? 36 : 32);
    }
  });

  it("neutralizes the poisoned condition and limits poison-save advantage to eligible saves", async (t) => {
    const cleric = makeCharacter("cleric", "pc-cleric", { level: 3, preparedSpells: ["protection_from_poison"] });
    const combat = combatWith(cleric);
    combat.combatants[0].conditions.push("poisoned");
    const h = harness([cleric], { actingId: cleric.id, combat });
    assert.equal((await run(h.tools, "cast_spell", { spell: "protection_from_poison" })).ok, true);
    const protectedCleric = h.combat()!.combatants[0];
    assert.equal(protectedCleric.conditions.includes("poisoned"), false);
    assert.equal(protectedCleric.poisonProtectionExpiresRound, 601);
    assert.equal(protectedCleric.concentration, undefined);
    const random = t.mock.method(Math, "random", () => 0.5);
    const save = (againstPoison: boolean) => run(h.tools, "saving_throw", { ability: "con", dc: 10, reason: "Venom", againstPoison });
    assert.equal((await save(false)).ok, true);
    assert.equal(random.mock.callCount(), 1);
    assert.equal((await save(true)).ok, true);
    assert.equal(random.mock.callCount(), 3);
  });

  it("applies the selected damage resistance to an ally only while the caster concentrates", async () => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 5, preparedSpells: ["protection_from_energy"] });
    const ally = makeCharacter("fighter", "pc-ally", { maxHp: 60, hp: 60 });
    const combat = combatWith(wizard);
    combat.combatants.push(combatWith(ally).combatants[0]);
    const h = harness([wizard, ally], { actingId: wizard.id, combat });
    const cast = (energyType?: string) => run(h.tools, "cast_spell", {
      spell: "protection_from_energy", targetId: ally.id, energyType, slotLevel: 3,
    });
    assert.equal((await cast()).ok, false);
    assert.equal((await cast("fire")).ok, true);
    assert.equal(h.party()[0].slotsUsed[2], 1);
    const warded = h.combat()!;
    const target = warded.combatants.find(({ id }) => id === ally.id)!;
    assert.equal(warded.combatants[0].concentration?.energyType, "fire");
    assert.equal(resolveCombatDamage(target, 11, false, undefined, "fire", warded).damage, 5);
    assert.equal(resolveCombatDamage(target, 11, false, undefined, "cold", warded).damage, 11);
    const ended = { ...warded, combatants: warded.combatants.map((actor) => ({ ...actor, concentration: undefined })) };
    assert.equal(resolveCombatDamage(target, 11, false, undefined, "fire", ended).damage, 11);
  });

  it("upcasts False Life without increasing actual or maximum HP", async (t) => {
    const wizard = makeCharacter("wizard", "pc-wizard", { level: 3, hp: 3, preparedSpells: ["false_life"] });
    const h = harness([wizard], { actingId: wizard.id, combat: combatWith(wizard) });
    t.mock.method(Math, "random", () => 0.99);
    assert.equal((await run(h.tools, "cast_spell", { spell: "false_life", slotLevel: 2 })).ok, true);
    const actor = h.combat()?.combatants[0];
    assert.deepEqual(actor?.temporaryHp, { amount: 13, expiresRound: 601 });
    assert.equal(actor?.hp, 3);
    assert.equal(actor?.maxHp, wizard.maxHp);
    assert.equal(h.party()[0].slotsUsed[1], 1);
  });

  it("heals the caster when no target is given", async () => {
    const cleric = makeCharacter("cleric", "pc-cleric", { hp: 2 });
    const h = harness([cleric], { actingId: cleric.id });

    const result = await run(h.tools, "cast_spell", {
      spell: "cure_wounds",
    });
    assert.equal(result.ok, true);
    const healed = h.party().find((character) => character.id === cleric.id);
    assert.ok((healed?.hp ?? 0) > 2);
    assert.deepEqual(healed?.slotsUsed, [1]);
  });

  it("refuses a cast out of turn during combat", async () => {
    const wizard = makeCharacter("wizard", "pc-waiting");
    const combat = combatWith(wizard);
    const h = harness([wizard], {
      actingId: wizard.id,
      // The goblin owns the turn.
      combat: { ...combat, turnIndex: 1 },
    });

    const result = await run(h.tools, "cast_spell", {
      spell: "fire_bolt",
      targetId: "mon-1",
    });
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /turn/);
  });
});

describe("long_rest tool", () => {
  it("restores hit points and spell slots", async () => {
    const wizard = makeCharacter("wizard", "pc-rest", {
      hp: 1,
      slotsUsed: [2],
    });
    const h = harness([wizard], { actingId: wizard.id });

    const result = await run(h.tools, "long_rest", {});
    assert.equal(result.ok, true);
    const rested = h.party().find((character) => character.id === wizard.id);
    assert.equal(rested?.hp, rested?.maxHp);
    assert.deepEqual(rested?.slotsUsed, []);
  });

  it("refuses to rest during combat", async () => {
    const wizard = makeCharacter("wizard", "pc-nap");
    const h = harness([wizard], {
      actingId: wizard.id,
      combat: combatWith(wizard),
    });

    const result = await run(h.tools, "long_rest", {});
    assert.equal(result.ok, false);
    assert.match(result.error ?? "", /combat/);
  });
});
