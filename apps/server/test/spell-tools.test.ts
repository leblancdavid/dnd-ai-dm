import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type {
  Campaign,
  Character,
  ClassName,
  Combatant,
  CombatState,
  Player,
} from "@dnd/shared";
import { advanceTurn, BESTIARY, combatAttackMode, createCharacterDraft, encounterIllumination, encounterLayout, remainingMovement, resolveCombatDamage, resolveMonsterTurn } from "@dnd/rules-engine";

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
  options: {
    actingId?: string | null;
    combat?: CombatState | null;
    difficulty?: ToolContext["difficulty"];
    redirectDisruptiveActions?: boolean;
    preparedRosters?: string[][];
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
      freePlayCasterIds: options.freePlayCasterIds,
    }),
    party: () => currentParty,
    combat: () => currentCombat,
  };
}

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
