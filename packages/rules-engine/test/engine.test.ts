import { describe, expect, it } from "vitest";
import { CLASS_NAMES, CharacterSuppliesSchema, STARTING_LOADOUTS, gearQuantity, type Character, type Combatant, type CombatState, type SustainedSpellInput } from "@dnd/shared";
import {
  ABILITY_SCORE_MAX,
  resolveTeamwork, consumeCheckHelp, rescuePaths,
  abilityCheck,
  abilityModifier,
  advanceTurn, pendingEndSave, resolveEndTurnConditionSaves, resumeEndTurnSave, pendingInitialSave, resumeInitialSave,
  activatePaladinAura, divineSenseReadings, divineSenseRemaining, damageSaveMode, suffersSunlightSensitivity,
  applyAbilityIncrease,
  applyDamage,
  applyFeat,
  applyLevel,
  auraOfProtectionBonus,
  hasAuraOfCourage, cleansingTouchOptions, cleansingTouchRemaining, prepareCleansingTouch,
  applySpellCondition,
  applyTimedEffect,
  chooseMartialTraining,
  canEquipArmor,
  domainSpellsFor,
  dispelCreature,
  dispelArea,
  escapeWithFreedom,
  healingRollAmount,
  lifeDivineStrikeDice,
  resolveAllocatedHealing,
  resolveSpiritualWeapon,
  resolveSustainedSpell,
  walkingSpeedFor,
  weaponCriticalThreshold,
  resolveRolledAttack,
  sneakAttackDice,
  breakInvisibility,
  armorClassFor,
  armorImposesStealthDisadvantage,
  asiSlotsFor,
  assumeWildShape,
  explorationJumpLimits,
  useExplorationWildShape,
  canSwallow,
  swallowedBy,
  exitSwallowed,
  updateGrapples,
  awardXp,
  grantPrimalChampion, indomitableMight,
  BESTIARY,
  CLASS_PRESETS,
  combatAttackMode,
  combatSpellSlotLevels,
  combatConditions,
  combatOutcome,
  conditionCriticalOnHit,
  brutalCriticalDice,
  canRageThroughSurprise,
  canTargetCombatant,
  canSeeCombatant,
  canTakeCombatAction,
  canUseBlindsense,
  canLocateCombatant,
  underwaterDisadvantage,
  weaponDistanceLimit,
  darkOnesBlessing,
  canSenseInvisibleCreature,
  clearCombatConditions,
  attachedStirgesInReach,
  grantTemporaryHp,
  combatArmorClass,
  respondCuttingWords,
  validCuttingWords,
  combatCheckMode,
  combatSaveMode,
  hidingPerception,
  rollHeroStealth,
  combatSavingThrow,
  combatTurn,
  spendFrenzyAttack, endRage, relieveExhaustion, effectiveSpeed, withCombatantVitality,
  currentCombatant,
  damageForSavingThrow,
  consumeAttackAdvantages,
  FEATS,
  createCharacterDraft,
  restartCampaignCharacter,
  canDualWield,
  changeCombatWeapon,
  canSupremeSneak,
  spendVolleyShot,
  spendWhirlwindStrike,
  hasUncannyDodge,
  startingTraining,
  damageHero,
  encounterLayout,
  encounterIllumination,
  encounterDestinations,
  encounterDistance,
  encounterEffectDistance,
  encounterCoverBonus,
  featHpBonus,
  formatMonsterSaves,
  heal,
  healHero,
  initiativeBonusFor,
  isMonsterKey,
  levelForXp,
  maxHpFor,
  moveCombatant,
  remainingMovement,
  reconcileSpellConditions,
  opportunityAttackers,
  parseDice,
  passiveSkillScore,
  pendingAbilityIncreases,
  pointBuyCost,
  proficiencyBonus,
  removeCombatant,
  resolveAmbush,
  resolveMonsterTurn, pendingMonsterSave, resumeMonsterSave,
  resolveCounterspellReaction,
  resolveTeleport,
  applyAreaHazards,
  applyMovementHazards,
  escapeIrresistibleDance,
  moveMoonbeam,
  canReact,
  isCombatTarget,
  huntersMarkTargets,
  mirrorImageTarget,
  resolveHarm,
  resolveControlCast, cureWithLayOnHands,
  spendBonusAction,
  spendHasteAction,
  venomSleepTargets,
  wakeCreature,
  resolveManeuver, offerManeuverInspiration, validManeuverInspiration,
  resolveShieldReaction,
  resolveAttackReaction, missileTargets, offerAttackReaction, canCatchMissile,
  offerDamageReactions,
  resolveSpellBurst, resolvePlayerBurst, pendingPlayerBurst, resumePlayerBurst,
  windWallDeflects,
  resolveBattlefieldSpell,
  resolveConditionSpell,
  resolveEntangleEscape, escapeMaze, beginSpellCheck, validSpellCheckInspiration,
  isSilenced,
  isDifficultArea,
  zoneDarkness,
  zoneObscured,
  resolveSpellTeleport,
  resolveSpellGroup,
  resolveSurprisedTurn,
  resolveStunningStrike,
  resolveOpenHand, openHandPushes,
  resolveQuiveringPalm, sanctuaryDefense, breakSanctuary,
  resolveIntimidatingPresence, intimidationTargets, spendCombatAction,
  resolveTurnUndead,
  resolveTurnUnholy, resolveSacredWeapon,
  resolveCombatDamage,
  offerDeathSaveInspiration, resolveCombatDeathSave,
  resolveHpPoolSpell,
  resolveBreathWeapon,
  resolveHeroGrappleEscape,
  resolvePlayerMove, resolveReadiedMove, resumeGreaseSave, pendingGreaseSave,
  resolveRetreat,
  rollEncounterLoot,
  rollAbilitiesFor,
  rollAttack,
  rollCombatHide,
  rollMonsterStealth,
  rollDice,
  rollD20,
  rollDeathSave,
  rollExpression,
  searchForHidden,
  standUp,
  startCombat,
  syncHeroVitality,
  recoverStableHero,
  recoverLongRestSupplies,
  alwaysPreparedSpells,
  landCircleSpells,
  recoverOnInitiative, carryInspiration, inspirationAtMinute, joinCombat,
  tryStabilize,
  xpForLevel,
  xpToNextLevel,
  wildShapeForms,
  zoneDistance,
  SPELLS,
  cantripDiceMultiplier,
  cantripsFor,
  characterSpells,
  characterWeapon,
  netCanRestrain,
  resolveNetEscape,
  throwableWeapon,
  chooseExpertise,
  expertiseLimit,
  reliableTalentMinimum,
  encounterSpeed,
  knownSpellsFor,
  maxPreparedSpells,
  maxSpellLevelFor,
  mysticArcanumSpells,
  mysticArcanumStatus,
  normalizePreparedSpells,
  prepareCapFor,
  prepareSpells,
  learnSpells,
  bookRituals,
  canCastInForm,
  hasVerbalComponent,
  protectionAuraFor,
  preparableSpellsFor,
  restoreSpellSlots,
  savingThrow,
  savingThrowModifier,
  hasSavingThrowProficiency, saveReroll, spendSaveReroll,
  spellRollModifier,
  skillCheckModifier,
  characterTraining,
  characterArmorClass,
  spellAttackBonus,
  spellAreaOrigins,
  spellAreaTargets,
  spellDamageExpression,
  spellDamageRoll,
  spellHealingRoll,
  spellSaveDC,
  spellSlotsFor,
  spellTargetCount,
  spendSpellSlot,
  spendMysticArcanum,
  sorceryPointsRemaining,
  useFlexibleCasting,
  spendWeaponAttack,
  carriedLoad,
  spendAmmunition,
  trade,
  useSupplies,
  spendHealersKit,
  type Rng,
  type MonsterKey,
} from "../src";

/** Deterministic RNG from a list of [0,1) values. */
function seq(...values: number[]): Rng {
  let index = 0;
  return () => {
    const value = values[index] ?? 0.5;
    index += 1;
    return value;
  };
}

const character: Character = {
  id: "pc-1",
  campaignId: "c-1",
  playerId: "player-1",
  name: "Kael",
  ancestry: "Human",
  className: "fighter",
  level: 1,
  xp: 0,
  slotsUsed: [],
  preparedSpells: [],
  asiTaken: 0,
  feats: [],
  abilities: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  maxHp: 12,
  hp: 12,
  ac: 16,
  proficiencyBonus: 2,
  skills: ["athletics", "intimidation"],
  notes: "",
  backstory: "",
  createdAt: new Date(0).toISOString(),
};

describe("combat teamwork", () => {
  function team() {
    const hero = { ...character, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      inventory: [{ item: "equipment:healers-kit", quantity: 1, kitUsesSpent: 6 }] } };
    const ally = { ...character, id: "scout", name: "Scout" };
    const patient = { ...character, id: "patient", name: "Patient" };
    const state = startCombat({ characters: [hero, ally, patient], monsters: [{ kind: "ogre", count: 1 }],
      layout: { partyStart: "bank", enemyStart: "bridge", zones: [{ id: "bank", name: "Bank" }, { id: "bridge", name: "Bridge" }],
        paths: [{ from: "bank", to: "bridge", feet: 10 }] }, rng: seq(.99, .6, .3, 0) });
    const fallen = state.combatants.find(c => c.id === patient.id)!;
    fallen.hp = 0;
    fallen.life = { status: "dying", successes: 0, failures: 0 };
    return { state, hero, ally, fallen, turnId: state.turn!.id, targetId: ally.id };
  }

  it("preserves partially used kits and rejects merging two opened kits", () => {
    const { state, hero, ally, targetId, turnId } = team();
    const pass = { kind: "pass-supply" as const, item: "equipment:healers-kit", turnId, targetId, revision: 0 };
    expect(resolveTeamwork(state, hero, { ...ally, supplies: hero.supplies }, pass).ok).toBe(false);
    const result = resolveTeamwork(state, hero, ally, pass);
    if (!result.ok) throw Error(result.error);
    expect(result.updated?.[0].supplies?.inventory).toEqual([]);
    expect(result.updated?.[1].supplies?.inventory).toEqual(hero.supplies.inventory);
  });

  it("limits Medicine Help to the same patient and expires unused Help", () => {
    const { state, hero, ally, fallen, targetId, turnId } = team();
    const check = { kind: "medicine" as const, patientId: fallen.id };
    const helped = resolveTeamwork(state, hero, ally, { kind: "help-check", targetId, turnId, check });
    if (!helped.ok) throw Error(helped.error);
    const medic = state.combatants.find(c => c.id === ally.id)!;
    expect(consumeCheckHelp(helped.state, medic, { kind: "search" })).toBe(helped.state);
    expect(consumeCheckHelp(helped.state, medic, check).combatants.some(c => c.checkHelp)).toBe(false);
    const next = advanceTurn({ ...helped.state, turnIndex: state.combatants.length - 1 }).state;
    expect(next.combatants.some(c => c.checkHelp)).toBe(false);
  });

  it("requires Disengage before a threatened rescue and blocks stale movement", () => {
    const { state, hero, fallen, turnId } = team();
    state.combatants.find(c => c.kind === "monster")!.zoneId = "bank";
    const actor = state.combatants[state.turnIndex];
    expect(rescuePaths(state, actor, fallen)[0]?.reason).toBe("Disengage first");
    state.turn!.disengaged = true;
    expect(rescuePaths(state, actor, fallen)[0]?.reason).toBeUndefined();
    const action = { kind: "carry-ally" as const, turnId, targetId: fallen.id, zoneId: "bridge", expectedMovementSpent: 5 };
    expect(resolveTeamwork(state, hero, { ...character, id: fallen.id }, action).ok).toBe(false);
  });
});

describe("sustained combat spells", () => {
  function encounter(className: Character["className"], spell: SustainedSpellInput["spell"], zoneId = "middle") {
    const caster: Character = { ...character, className, level: 15, preparedSpells: [spell], hp: 30, maxHp: 80 };
    const combat = startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0) });
    const target = { ...combat.combatants.find(({ kind }) => kind === "monster")!, zoneId };
    const state = { ...combat, combatants: combat.combatants.map((actor) => actor.id === target.id ? target : actor) };
    const resolve = (input: Omit<SustainedSpellInput, "spell">, ready = state, rng: Rng = () => 0) =>
      resolveSustainedSpell(ready, caster, { spell, ...input }, () => 0, rng);
    const later = (ready: CombatState): CombatState => ({
      ...ready, round: ready.round + 1, turn: { id: "later", action: null, bonusSpell: false },
    });
    return { caster, state, target, resolve, later };
  }

  it("evokes Flame Blade as a bonus action and re-evokes a released blade without a slot", () => {
    const { target, resolve, later } = encounter("druid", "flame_blade");
    const cast = resolve({ step: "cast", slotLevel: 4 });
    if (!cast.ok) throw new Error(cast.error);
    expect(cast.caster?.slotsUsed[3]).toBe(1);
    expect(cast.state.turn?.bonusSpell).toBe(true);
    const hit = resolve({ step: "use", targetId: target.id }, cast.state, seq(0.8, 0, 0, 0, 0));
    if (!hit.ok) throw new Error(hit.error);
    expect(hit.state.combatants.find(({ id }) => id === target.id)?.hp).toBe(target.hp - 4);
    const released = resolve({ step: "release-blade" }, hit.state);
    if (!released.ok) throw new Error(released.error);
    expect(resolve({ step: "use", targetId: target.id }, later(released.state)).ok).toBe(false);
    const evoked = resolve({ step: "evoke-blade" }, later(released.state));
    expect(evoked.ok && evoked.caster).toBeUndefined();
  });

  it("heals through Vampiric Touch and repeats Arcane Sword from its own zone", () => {
    const touch = encounter("wizard", "vampiric_touch");
    const first = touch.resolve({ step: "cast", targetId: touch.target.id }, touch.state, seq(0.8, 0.5, 0.5, 0.5));
    if (!first.ok) throw new Error(first.error);
    expect(first.state.combatants.find(({ id }) => id === touch.caster.id)?.hp).toBe(36);
    const repeat = touch.resolve({ step: "use", targetId: touch.target.id }, touch.later(first.state), seq(0.8, 0, 0, 0));
    expect(repeat.ok && repeat.caster).toBeUndefined();
    const sword = encounter("wizard", "arcane_sword", "enemy");
    expect(sword.resolve({ step: "cast", zoneId: "middle" }).ok).toBe(false);
    const cast = sword.resolve({ step: "cast", zoneId: "middle", componentConfirmed: true });
    if (!cast.ok) throw new Error(cast.error);
    const slash = sword.resolve({ step: "use", zoneId: "enemy", targetId: sword.target.id }, sword.later(cast.state), seq(0.8, 0, 0, 0));
    if (!slash.ok) throw new Error(slash.error);
    expect(slash.state.combatants.find(({ id }) => id === sword.target.id)?.hp).toBe(sword.target.hp - 3);
    expect(slash.state.turn?.bonusActionUsed).toBe(true);
  });

  it("tracks a dropped Heat Metal object and prevents repeating damage on the casting turn", () => {
    const { target, resolve, later } = encounter("druid", "heat_metal");
    const cast = resolve({ step: "cast", targetId: target.id, metal: { name: "Sword", worn: false } });
    if (!cast.ok) throw new Error(cast.error);
    expect(cast.summary).toMatch(/dropped/);
    expect(resolve({ step: "use" }, cast.state).ok).toBe(false);
    const repeat = resolve({ step: "use" }, later(cast.state));
    if (!repeat.ok) throw new Error(repeat.error);
    expect(repeat.state.combatants.find(({ id }) => id === target.id)?.hp).toBe(target.hp - 2);
    expect(repeat.caster).toBeUndefined();
  });

  it("repeats Call Lightning with its storm bonus and Sunbeam with a fresh line", () => {
    const lightning = encounter("druid", "call_lightning");
    expect(lightning.resolve({ step: "cast", zoneId: "enemy" }).ok).toBe(false);
    const cast = lightning.resolve({ step: "cast", zoneId: "enemy", slotLevel: 4, skyConfirmed: true, stormy: true });
    if (!cast.ok) throw new Error(cast.error);
    expect(cast.state.combatants.find(({ id }) => id === lightning.target.id)?.hp).toBe(lightning.target.hp - 5);
    const bolt = lightning.resolve({ step: "use", zoneId: "middle" }, lightning.later(cast.state));
    if (!bolt.ok) throw new Error(bolt.error);
    expect(bolt.state.combatants.find(({ id }) => id === lightning.target.id)?.hp).toBe(lightning.target.hp - 10);
    expect(bolt.caster).toBeUndefined();

    const beam = encounter("wizard", "sunbeam");
    const flash = beam.resolve({ step: "cast", zoneId: "enemy" });
    if (!flash.ok) throw new Error(flash.error);
    const victim = flash.state.combatants.find(({ id }) => id === beam.target.id)!;
    expect(victim.hp).toBe(beam.target.hp - 6);
    expect(combatConditions(victim)).toContain("blinded");
    const pass = advanceTurn(advanceTurn(flash.state, () => 0).state, () => 0).state;
    expect(combatConditions(pass.combatants.find(({ id }) => id === beam.target.id)!)).not.toContain("blinded");
    expect(beam.resolve({ step: "use", zoneId: "exit" }, pass).ok).toBe(true);
  });

  it("handles Flaming Sphere rams, Gust of Wind start-of-turn pushes, and Blink's return", () => {
    const sphere = encounter("druid", "flaming_sphere", "enemy");
    const cast = sphere.resolve({ step: "cast", zoneId: "middle" });
    if (!cast.ok) throw new Error(cast.error);
    const ram = sphere.resolve({ step: "use", zoneId: "enemy", targetId: sphere.target.id }, sphere.later(cast.state));
    if (!ram.ok) throw new Error(ram.error);
    const finish = advanceTurn(advanceTurn(ram.state, () => 0).state, () => 0).state;
    expect(finish.combatants.find(({ id }) => id === sphere.target.id)?.hp).toBe(sphere.target.hp - 4);

    const wind = encounter("druid", "gust_of_wind");
    const line = wind.resolve({ step: "cast", zoneId: "enemy" });
    if (!line.ok) throw new Error(line.error);
    const gust = advanceTurn(line.state, () => 0);
    expect(gust.state.combatants.find(({ id }) => id === wind.target.id)?.zoneId).toBe("enemy");
    expect(gust.areaEvents?.[0]?.summary).toMatch(/pushed 5 ft/);

    const blink = encounter("wizard", "blink");
    const blinking = blink.resolve({ step: "cast" });
    if (!blinking.ok) throw new Error(blinking.error);
    const vanished = advanceTurn(blinking.state, () => 0.75);
    expect(vanished.outcome).toBe("ongoing");
    expect(isCombatTarget(vanished.state.combatants.find(({ id }) => id === blink.caster.id)!)).toBe(false);
    const returned = advanceTurn(vanished.state, () => 0);
    expect(isCombatTarget(returned.state.combatants.find(({ id }) => id === blink.caster.id)!)).toBe(true);
  });

  it("remembers Eyebite saves after the sickened effect ends", () => {
    const { target, resolve } = encounter("wizard", "eyebite");
    const cast = resolve({ step: "cast", targetId: target.id, eyebite: "sickened" });
    if (!cast.ok) throw new Error(cast.error);
    const victim = cast.state.combatants.find(({ id }) => id === target.id)!;
    expect(combatAttackMode(victim, null)).toBe("disadvantage");
    const later = advanceTurn(advanceTurn(cast.state, () => 0).state, () => 0.99).state;
    expect(combatConditions(later.combatants.find(({ id }) => id === target.id)!)).not.toContain("sickened");
    expect(resolve({ step: "use", targetId: target.id, eyebite: "asleep" }, later).ok).toBe(false);
  });
});

describe("SRD character builds", () => {
  it("restarts a caster from base scores without stacking ancestry, spell use or temporary effects",()=>{
    const start={className:"cleric" as const,level:3,lineage:{key:"hill_dwarf" as const},startingPath:"life" as const,
      abilities:{str:13,dex:10,con:14,int:12,wis:15,cha:8}};
    const draft=createCharacterDraft({...start,name:"Dawn",ancestry:"Hill Dwarf"});
    const trained=startingTraining(draft,start);
    if(!trained.ok) throw Error(trained.error);
    const hero:Character={...character,...trained.character,hp:0,life:{status:"dead"},preparedSpells:[],slotsUsed:[3,2],
      abilities:{...draft.abilities,wis:20},supplies:{...draft.supplies!,exhaustion:6,revision:9}};
    const reset=restartCampaignCharacter(hero,3,start);
    expect(reset).toMatchObject({...trained.character,supplies:{...trained.character.supplies,revision:10}});
    expect(reset.life).toBeUndefined();
    expect(reset.supplies?.exhaustion).toBeUndefined();
    expect(restartCampaignCharacter(reset,3,start)).toEqual({...reset,supplies:{...reset.supplies,revision:11}});
  });

  it("keeps eligible choices when a late joiner restarts below their subclass level",()=>{
    const start={className:"fighter" as const,startingStyle:"defense" as const,startingPath:"champion" as const,level:5};
    const hero={...character,...createCharacterDraft({...start,name:"Fern",ancestry:"Human"})};
    const reset=restartCampaignCharacter(hero,1,start);
    expect(reset.martialTraining).toEqual({styles:["defense"]});
    expect(reset.level).toBe(1);
    expect(reset.xp).toBe(0);
  });

  it("costs a point-buy spread before ancestry bonuses", () => {
    const abilities = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
    expect(pointBuyCost(abilities)).toBe(27);
    expect(pointBuyCost({ ...abilities, cha: 9 })).toBe(28);
    expect(pointBuyCost({ ...abilities, str: 16 })).toBe(Infinity);
    expect(createCharacterDraft({
      name: "Kael", className: "fighter", ancestry: "Human", lineage: { key: "human" }, abilities,
    }).abilities.str).toBe(16);
  });

  it("keeps lineage HP through leveling and walking speed in initiative", () => {
    const dwarf: Character = {
      ...character,
      ...createCharacterDraft({ name: "Kael", ancestry: "Hill Dwarf", lineage: { key: "hill_dwarf" }, className: "monk" }),
    };
    expect(dwarf.abilities.con).toBe(15);
    expect(dwarf.ac).toBe(14);
    expect(dwarf.maxHp).toBe(11);

    const levelTwo = awardXp(dwarf, 300).character;
    expect(levelTwo.maxHp).toBe(19);
    const [actor] = startCombat({
      characters: [levelTwo], monsters: [], layout: encounterLayout("close-quarters"), rng: seq(0.5),
    }).combatants;
    expect(encounterSpeed(actor)).toBe(35);
  });

  it("preserves a spent Pact Magic slot when its level increases and restores it on a short rest", () => {
    const warlock: Character = { ...character, ...createCharacterDraft({ name: "Kael", ancestry: "Human", className: "warlock" }) };
    expect(spellSlotsFor("warlock", 1)).toEqual([1]);
    expect(spellSlotsFor("warlock", 11)).toEqual([0, 0, 0, 0, 3]);
    expect(spellSlotsFor("warlock", 17)).toEqual([0, 0, 0, 0, 4]);
    expect(spellSlotsFor("paladin", 1)).toEqual([]);
    expect(spellSlotsFor("paladin", 2)).toEqual([2]);

    const used = spendSpellSlot(warlock, 1);
    expect(used.ok).toBe(true);
    if (!used.ok) throw new Error(used.error);
    const leveled = awardXp(used.character, 900).character;
    expect(leveled.slotsUsed).toEqual([0, 1]);
    const rested = useSupplies(leveled, { kind: "short-rest", revision: 0, hitDice: 0 });
    expect(rested.ok && rested.target.slotsUsed).toEqual([]);
  });

  it("uses finesse and ancestral weapon training for equipped gear", () => {
    const elf: Character = {
      ...character,
      ...createCharacterDraft({ name: "Kael", ancestry: "High Elf", lineage: { key: "high_elf" }, className: "wizard" }),
      supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, equipment: { items: ["shortsword"], weapon: "shortsword", armor: null } },
    };
    expect(characterWeapon(elf)).toMatchObject({ damage: "1d6", ability: "dex", attackBonus: 5 });
  });

  it("scales Martial Arts without shrinking weapon dice and makes unarmed strikes magical at level 6", () => {
    const monk: Character = { ...character, ...createCharacterDraft({ name: "Jin", ancestry: "Human", className: "monk" }) };
    expect(characterWeapon(monk)).toMatchObject({ damage: "1d6", ability: "dex", magical: false });
    expect(characterWeapon(monk, undefined, true)).toMatchObject({ damage: "1d4", ability: "dex", magical: false });
    expect(characterWeapon({ ...monk, level: 5 }, undefined, true)).toMatchObject({ damage: "1d6", magical: false });
    expect(characterWeapon({ ...monk, level: 6 }, undefined, true)).toMatchObject({ damage: "1d6", magical: true });
    expect(characterWeapon({ ...monk, level: 11 }).damage).toBe("1d8");
    expect(characterWeapon({ ...monk, level: 17 }).damage).toBe("1d10");
    const spent = { ...monk, level: 6, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, kiSpent: 2 } };
    expect(recoverLongRestSupplies(spent).supplies?.kiSpent).toBe(0);
  });
});

describe("Spell pools, wards, and roll effects", () => {
  const wizard: Character = { ...character, className: "wizard", abilities: { ...character.abilities, int: 16 } };
  const layout = {
    partyStart: "arch", enemyStart: "hall",
    zones: [{ id: "arch", name: "Arch" }, { id: "hall", name: "Hall" }],
    paths: [{ from: "arch", to: "hall", feet: 15 }],
  };

  it("spends Sleep and Color Spray pools in HP order and respects Fey Ancestry", () => {
    const elf = { ...character, id: "elf", hp: 1, lineage: { key: "high_elf" as const } };
    const combat = startCombat({ characters: [wizard, elf], monsters: [{ kind: "ogre", count: 2 }],
      layout, rng: seq(0.99, 0.6, 0, 0) });
    const [caster, fey, lesser, greater] = combat.combatants;
    const state = { ...combat, combatants: [caster, fey, { ...lesser, hp: 3 }, { ...greater, hp: 5 }] };
    const sleep = resolveHpPoolSpell(state, caster, SPELLS.sleep, "hall", 1, seq(0, 0, 0, 0, 0))!;
    expect(sleep.roll.total).toBe(5);
    expect(sleep.targets.map(({ targetId }) => targetId)).toEqual([lesser.id]);
    const sleeper = sleep.state.combatants[2];
    expect(combatConditions(sleeper)).toContain("unconscious");
    expect(combatConditions(resolveCombatDamage(sleeper, 1).target)).not.toContain("unconscious");

    const colors = resolveHpPoolSpell(state, caster, SPELLS.color_spray, "hall", 1, seq(0, 0, 0, 0, 0, 0))!;
    expect(colors.targets.map(({ targetId }) => targetId)).toEqual([fey.id, lesser.id]);
    expect(combatConditions(colors.state.combatants[1])).toContain("blinded");
    expect(colors.state.combatants[1].spellConditions?.[0].expiresRound).toBe(combat.round + 1);
  });

  it("adds Bless to saves, replaces it with Bane, and stops Bane when concentration ends", () => {
    const cleric: Character = { ...character, className: "cleric" };
    const combat = startCombat({ characters: [cleric], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const [caster, enemy] = combat.combatants;
    const blessed = resolveSpellGroup(combat, cleric, SPELLS.bless, 1, [caster.id], () => 0, false, seq(0));
    if (!blessed.ok) throw new Error(blessed.error);
    const supported = blessed.state.combatants[0];
    expect(combatSavingThrow(blessed.state, supported, { dc: 10, modifier: 0, rng: seq(0.5, 0.4) }))
      .toMatchObject({ modifier: 3, natural: 9, success: true });
    const baned = resolveSpellGroup(blessed.state, cleric, SPELLS.bane, 1, [enemy.id], () => 0, false, seq(0));
    if (!baned.ok) throw new Error(baned.error);
    const [source, cursed] = baned.state.combatants;
    expect(combatConditions(source)).not.toContain("blessed");
    expect(spellRollModifier(baned.state, cursed, seq(0.99))).toBe(-4);
    const broken = { ...baned.state, combatants: [{ ...source, concentration: undefined }, cursed] };
    expect(spellRollModifier(broken, cursed, seq(0.99))).toBe(0);
  });

  it("uses Mage Armor, Barkskin, protection, and Longstrider as distinct ward effects", () => {
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "ghoul", count: 1 }], rng: seq(0.99, 0) });
    const [hero, ghoul] = combat.combatants;
    const armored = applyTimedEffect({ ...hero, ac: 10 }, "mage_armor", hero.id, 100, undefined, 13);
    const ward = { id: "skin", spell: "barkskin" as const, targetId: hero.id, expiresRound: 100, saveModifier: 0 };
    expect(combatArmorClass(combat, armored)).toBe(13);
    const bark = { ...combat, combatants: [{ ...armored, concentration: ward }, ghoul] };
    expect(combatArmorClass(bark, armored)).toBe(16);
    const protectedState: CombatState = {
      ...bark, combatants: [{ ...armored, concentration: { ...ward, spell: "protection_from_evil_and_good" } }, ghoul],
    };
    expect(combatAttackMode(ghoul, armored, false, false, 5, protectedState)).toBe("disadvantage");
    const long = resolveSpellGroup(protectedState, wizard, SPELLS.longstrider, 1, [hero.id], () => 0);
    if (!long.ok) throw new Error(long.error);
    expect(remainingMovement(long.state, long.state.combatants[0])).toBe(40);
  });

  it("halves a Strength-based monster's damage until its end-of-turn save succeeds", () => {
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0, 0.99) });
    const [enemy, caster] = combat.combatants;
    const concentration = { id: "ray", spell: "ray_of_enfeeblement" as const, targetId: enemy.id, expiresRound: 11, saveModifier: 2 };
    const affected = applySpellCondition(enemy, {
      sourceId: caster.id, concentrationId: concentration.id, spell: concentration.spell, condition: "enfeebled", dc: 11, saveModifier: 3,
    });
    const hit = resolveMonsterTurn({ ...combat, combatants: [affected, { ...caster, concentration }] }, seq(0.8, 0, 0, 0.99))!;
    expect(hit.action?.damage).toBe(3);
    expect(hit.state.combatants[1].concentration).toBeUndefined();
    expect(combatConditions(hit.state.combatants[0])).not.toContain("enfeebled");
  });
});

describe("combat spell effects", () => {
  function combat() {
    return startCombat({ characters: [character], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0) });
  }

  it("spends Haste independently and enforces lethargy through the target's next turn", () => {
    const state = combat();
    const [hero, goblin] = state.combatants;
    const effect = resolveConditionSpell(state, hero, SPELLS.haste, [hero], 15, () => 0, 0, seq(0))!;
    const target = effect.state.combatants[0];
    expect(combatArmorClass(effect.state, target)).toBe(hero.ac + 2);
    expect(combatSaveMode(target, "dex")).toBe("advantage");
    const action = spendHasteAction(combatTurn(effect.state));
    expect(action.ok && action.turn.action).toBeNull();
    expect(action.ok && spendHasteAction(action.turn).ok).toBe(false);
    const stopped = reconcileSpellConditions({ ...effect.state, combatants: [{ ...target, concentration: undefined }, goblin] });
    expect(remainingMovement(stopped, stopped.combatants[0])).toBe(0);
    const next = advanceTurn(advanceTurn(stopped, seq(0)).state, seq(0)).state;
    expect(canTakeCombatAction(next.combatants[0])).toBe(false);
    const after = advanceTurn(next, seq(0)).state;
    expect(canTakeCombatAction(after.combatants[0])).toBe(true);
  });

  it("applies Slow's defenses and reaction limits, then removes the effect on a successful repeat save", () => {
    const state = combat();
    const [hero, goblin] = state.combatants;
    const effect = resolveConditionSpell(state, hero, SPELLS.slow, [goblin], 15, () => 0, 0, seq(0))!;
    const slowed = effect.state.combatants[1];
    expect(combatArmorClass(effect.state, slowed)).toBe(goblin.ac - 2);
    expect(canReact(slowed)).toBe(false);
    const acting = advanceTurn(effect.state, seq(0)).state;
    expect(combatTurn(acting).slowed).toBe(true);
    expect(spendBonusAction({ ...combatTurn(acting), action: "other" }).ok).toBe(false);
    const recovered = advanceTurn(acting, seq(0.99));
    expect(recovered.conditionSaves?.[0]?.save.success).toBe(true);
    expect(canReact(recovered.state.combatants[1])).toBe(true);
  });

  it("redirects the attack before prompting for Shield and leaves spell damage unrelated to attacks unchanged", () => {
    const state = combat();
    const [hero, goblin] = state.combatants;
    const target = { ...hero, mirrorImage: { duplicates: 3, armorClass: 10, expiresRound: 11 } };
    const next = { ...state, turnIndex: 1, combatants: [target, goblin] };
    expect(mirrorImageTarget(next, goblin, target, seq(0))).toBeUndefined();
    const redirected = resolveMonsterTurn(next, seq(0.99), () => "shield")!;
    expect(redirected.state.pendingShield).toBeUndefined();
    expect(redirected.state.combatants[0].mirrorImage?.duplicates).toBe(2);
    expect(redirected.state.combatants[0].hp).toBe(hero.hp);
    expect(resolveCombatDamage(target, 1, false, seq(0), "fire", next).target.mirrorImage?.duplicates).toBe(3);
  });

  it("grants disease immunity at paladin level 3 without preventing poison or Harm's initial damage", () => {
    const cleric: Character = { ...character, className: "cleric", level: 9 };
    for (const level of [2, 3]) {
      const paladin: Character = { ...character, id: "paladin", className: "paladin", level };
      const state = startCombat({ characters: [cleric, paladin], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0.5, 0) });
      const target = state.combatants[1];
      target.persistentPoison = true;
      const cast = resolveControlCast(state, cleric, SPELLS.contagion, 5, [target], () => 0,
        { kind: "contagion", disease: "blinding sickness" }, seq(0.99));
      if (!cast.ok) throw Error(cast.error);
      const affected = cast.state.combatants[1];
      expect(combatConditions(affected)).toContain("poisoned");
      expect(combatConditions(affected).includes("blinded")).toBe(level === 2);
      const hit = resolveHarm(state, target, 3, true, seq(0));
      expect(hit.target.hp).toBe(9);
      expect(hit.target.maxHp).toBe(level === 2 ? 9 : 12);
      if (level === 2) {
        const cure = cureWithLayOnHands(cast.state, paladin, affected, affected, ["spell:0:contagion"]);
        if (!cure.ok) throw Error(cure.error);
        expect(combatConditions(cure.target)).toEqual(["poisoned"]);
        expect(cure.caster.supplies?.layOnHandsSpent).toBe(5);
      }
    }
  });

  it("preserves banished creatures and caps Harm without removing temporary hit points twice", () => {
    const state = combat();
    const [hero, goblin] = state.combatants;
    const effect = resolveConditionSpell(state, hero, SPELLS.banishment, [goblin], 15, () => 0, 0, seq(0))!;
    expect(isCombatTarget(effect.state.combatants[1])).toBe(false);
    expect(combatOutcome(effect.state)).toBe("ongoing");
    const returned = reconcileSpellConditions({ ...effect.state, combatants: [hero, effect.state.combatants[1]] });
    expect(isCombatTarget(returned.combatants[1])).toBe(true);
    const hit = resolveHarm(state, { ...goblin, temporaryHp: { amount: 3 } }, 40, true, seq(0));
    expect(hit.target).toMatchObject({ hp: 1, maxHp: 1 });
    expect(hit.target.temporaryHp).toBeUndefined();
    expect(reconcileSpellConditions({ ...state, round: 601, combatants: [hero, hit.target] }).combatants[1].maxHp).toBe(goblin.maxHp);
  });

  it("carries the journal wards into initiative and restricts moving a mark to a later turn", () => {
    const state = startCombat({ characters: [character], monsters: [{ kind: "goblin", count: 2 }],
      surprise: { heroIds: [character.id], monsterIndices: [] }, rng: seq(0, 0.99, 0, 0),
      heroWards: [{ heroId: character.id, spell: "foresight", rounds: 40 }, { heroId: character.id, spell: "mind_blank", rounds: 40 }] });
    const [hero, marked, enemy] = state.combatants;
    expect(hero.surprised).toBeUndefined();
    expect(combatSaveMode(hero, "wis")).toBe("advantage");
    expect(resolveCombatDamage(hero, 20, false, seq(0), "psychic", state).target.hp).toBe(hero.hp);
    const ranger = { ...hero, concentration: { id: "mark", spell: "hunters_mark" as const, targetId: marked.id,
      expiresRound: 601, saveModifier: 0 }, huntersMarkTurnId: combatTurn(state).id };
    expect(huntersMarkTargets({ ...state, combatants: [ranger, { ...marked, hp: 0 }, enemy] }, ranger)).toEqual([]);
    expect(huntersMarkTargets({ ...state, turn: { ...combatTurn(state), id: "next" },
      combatants: [ranger, { ...marked, hp: 0 }, enemy] }, ranger).map(({ id }) => id)).toEqual([enemy.id]);
  });
});

describe("Teleport", () => {
  it("automatically reaches a known permanent circle or the location of a recent associated object", () => {
    for (const familiarity of ["permanent circle", "associated object"] as const) {
      expect(resolveTeleport(familiarity, seq(0))).toMatchObject({ outcome: "on target", damageRolls: [] });
    }
  });

  it("rerolls a mishap and calculates the off-target distance and bearing independently", () => {
    const result = resolveTeleport("very familiar", seq(0, 0, 0.5, 0.99, 0.13, 0.4, 0.2, 0.25));
    expect(result).toMatchObject({ outcome: "off target", rolls: [1, 14], percent: 15, direction: "east",
      damageRolls: [{ expression: "3d10", total: 17 }] });
    expect(resolveTeleport("false destination", seq(0.5))).toMatchObject({ outcome: "similar area", rolls: [51] });
  });
});

describe("persistent battlefield spells", () => {
  const caster: Character = { ...character, className: "wizard", level: 15, hp: 100, maxHp: 100,
    abilities: { ...character.abilities, int: 20, wis: 20 } };
  const layout = {
    partyStart: "party", enemyStart: "crossing",
    zones: [{ id: "party", name: "Party" }, { id: "crossing", name: "Crossing" },
      { id: "bank", name: "Bank" }, { id: "far", name: "Far bank" }],
    paths: [{ from: "party", to: "crossing", feet: 20 }, { from: "crossing", to: "bank", feet: 10 }, { from: "bank", to: "far", feet: 20 }],
  };
  function setup() {
    const state = startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 1 }], layout, rng: seq(0.99, 0) });
    const [hero, foe] = state.combatants;
    return { ...state, combatants: [hero, { ...foe, hp: 220, maxHp: 220 }] };
  }

  it("restrains and damages with Black Tentacles, and checks Sleet Storm footing and concentration independently", () => {
    const state = setup();
    const foe = state.combatants[1];
    const tentacles = resolveBattlefieldSpell(state, caster, SPELLS.black_tentacles, 4, "crossing", () => 0, seq(0))!;
    const started = advanceTurn(tentacles.state, () => 0);
    expect(started.areaEvents?.[0]).toMatchObject({ damage: 3, spell: "black_tentacles" });
    const bound = started.state.combatants[1];
    expect(combatConditions(bound)).toContain("restrained");
    expect(applyAreaHazards(started.state, foe.id, "start", () => 0.99).events[0]).toMatchObject({ damage: 18, save: undefined });
    expect(resolveEntangleEscape(started.state, bound, 2, seq(0.99), "black_tentacles", "dex")).toMatchObject({ ok: true, success: true });

    const sleet = resolveBattlefieldSpell(state, caster, SPELLS.sleet_storm, 3, "bank", () => 20, seq(0.99))!;
    expect(zoneObscured(sleet.state, "crossing")).toBe(true);
    expect(sleet.targets.every(({ targetId }) => targetId !== foe.id)).toBe(true);
    const concentrating = { ...sleet.state, combatants: [sleet.state.combatants[0], { ...foe, concentration: {
      id: "foe-focus", targetId: foe.id, spell: "blur" as const, expiresRound: 10, saveModifier: 0,
    } }] };
    const hit = applyAreaHazards(concentrating, foe.id, "start", seq(0.99, 0));
    expect(hit.events[0]?.summary).toContain("keeps their footing and loses concentration");
    expect(hit.state.combatants[1].concentration).toBeUndefined();
  });

  it("validates a wall path and distinguishes its initial, hot-side, cover, and movement effects", () => {
    const state = setup();
    const [hero, foe] = state.combatants;
    const place = (spell: typeof SPELLS[keyof typeof SPELLS], additionalZones: string[], hotZones?: string[]) =>
      resolveBattlefieldSpell(state, caster, spell, spell.level, "crossing", () => 0, () => 0,
        undefined, { additionalZones, hotZones });
    expect(place(SPELLS.wall_of_fire, ["far"])).toBeNull();
    expect(place(SPELLS.wall_of_fire, [], ["far"])).toBeNull();
    const wall = place(SPELLS.wall_of_fire, [], ["bank"])!;
    expect(wall.targets[0]).toMatchObject({ damage: 5 });
    expect(canSeeCombatant(wall.state, hero, { ...foe, zoneId: "bank" })).toBe(false);
    const onHotSide = { ...wall.state, combatants: [wall.state.combatants[0], { ...wall.state.combatants[1], zoneId: "bank" }] };
    expect(applyAreaHazards(onHotSide, foe.id, "end", () => 0).events[0]).toMatchObject({ damage: 5, save: undefined });
    expect(applyAreaHazards(onHotSide, foe.id, "start", seq(0)).events).toEqual([]);
    const blades = place(SPELLS.blade_barrier, ["bank"])!;
    expect(blades.targets).toEqual([]);
    expect(encounterCoverBonus(blades.state, hero, { ...foe, zoneId: "far" })).toBe(5);
    const thorns = place(SPELLS.wall_of_thorns, [])!;
    expect(thorns.targets[0]?.summary).toContain("piercing");
    expect(applyAreaHazards(thorns.state, foe.id, "end", seq(0)).events[0]?.summary).toContain("slashing");
    expect(encounterDestinations(thorns.state, hero).find(({ zoneId }) => zoneId === "crossing")?.moveCost).toBe(80);
    const wind = place(SPELLS.wind_wall, [])!;
    expect(wind.targets[0]?.summary).toContain("bludgeoning");
    expect(windWallDeflects(wind.state, hero, { ...foe, zoneId: "bank" }, "Shortbow")).toBe(true);
    expect(windWallDeflects(wind.state, hero, { ...foe, zoneId: "bank" }, "Rock")).toBe(false);
  });

  it("spends a guardian's damage budget and resolves overlapping meteors only once", () => {
    const state = setup();
    const [hero, foe] = state.combatants;
    expect(resolveBattlefieldSpell(state, caster, SPELLS.guardian_of_faith, 4, "crossing", () => 0, seq(0))).toBeNull();
    const guardian = resolveBattlefieldSpell(state, caster, SPELLS.guardian_of_faith, 4, "bank", () => 0, seq(0))!;
    expect(guardian.targets).toEqual([]);
    const position = (combat: CombatState, zoneId: string) => ({
      ...combat, combatants: combat.combatants.map((actor) => actor.id === foe.id ? { ...actor, zoneId } : actor),
    });
    let guarded = guardian.state;
    for (let hit = 1; hit <= 3; hit++) {
      const fresh = { ...guarded, turn: { ...combatTurn(guarded), hazardEntries: undefined } };
      const entry = applyMovementHazards(fresh, position(fresh, hit % 2 ? "bank" : "crossing"), 10, false, seq(0));
      expect(entry.events[0]?.damage).toBe(20);
      if (hit < 3) expect(entry.state.spellAreas?.[0]?.guardianDamageDealt).toBe(hit * 20);
      guarded = entry.state;
    }
    expect(guarded.spellAreas).toEqual([]);

    expect(resolveSpellBurst(state, caster, SPELLS.fire_storm, "party", 7, () => 0, seq(0), undefined,
      { additionalZones: ["far"] })).toBeNull();
    const storm = resolveSpellBurst(state, caster, SPELLS.fire_storm, "crossing", 7, () => 0, () => 0, undefined,
      { additionalZones: ["bank"] })!;
    expect(storm.results.map(({ targetId, damage }) => [targetId, damage])).toEqual([[foe.id, 7]]);
    const swarm = resolveSpellBurst(state, caster, SPELLS.meteor_swarm, "party", 9, () => 0, () => 0, undefined,
      { additionalZones: ["crossing", "bank", "far"] })!;
    expect(swarm.results.map(({ targetId, damage }) => [targetId, damage])).toEqual([[hero.id, 40], [foe.id, 40]]);
    expect(swarm.damageParts.map(({ type }) => type)).toEqual(["fire", "bludgeoning"]);
  });

  it("halves the selected Fire Shield damage type and retaliates against a monster melee hit", () => {
    const state = setup();
    const [hero, foe] = state.combatants;
    const shielded = { ...hero, timedEffects: [{ spell: "fire_shield" as const, shieldResistance: "cold" as const,
      sourceId: hero.id, expiresRound: 101 }] };
    const melee = { ...state, turnIndex: 1, turn: undefined, combatants: [shielded, { ...foe, zoneId: hero.zoneId }] };
    expect(resolveCombatDamage(shielded, 12, false, seq(0), "cold", melee).damage).toBe(6);
    expect(resolveCombatDamage(shielded, 12, false, seq(0), "fire", melee).damage).toBe(12);
    const attack = resolveMonsterTurn(melee, () => 0.99)!;
    expect(attack.log).toContain("Fire Shield deals 16 fire damage");
    expect(attack.state.combatants.find(({ id }) => id === foe.id)?.hp).toBe(204);
  });

  it("does not deal Moonbeam damage on placement and applies first entry only once per turn", () => {
    const state = setup();
    const cast = resolveBattlefieldSpell(state, caster, SPELLS.moonbeam, 4, "crossing", () => 0, seq(0))!;
    assertDamageFree(cast.state, state);
    expect(encounterIllumination(cast.state, "crossing")).toBe("dim");
    const [hero, foe] = cast.state.combatants;
    expect(moveMoonbeam(cast.state, hero, "bank").ok).toBe(false);
    const onStart = advanceTurn(cast.state, () => 0);
    expect(onStart.areaEvents?.[0]).toMatchObject({ spell: "moonbeam", targetId: foe.id, damage: 4 });
    const later = advanceTurn(onStart.state, seq(0)).state;
    const moved = moveMoonbeam(later, later.combatants[0], "bank");
    if (!moved.ok) throw new Error(moved.error);
    assertDamageFree(moved.state, later);
    const position = (combat: CombatState, zoneId: string) => ({
      ...combat, combatants: combat.combatants.map((actor) => actor.id === foe.id ? { ...actor, zoneId } : actor),
    });
    const entered = applyMovementHazards(moved.state, position(moved.state, "bank"), 10, false, () => 0);
    expect(entered.events[0]?.damage).toBe(4);
    const left = applyMovementHazards(entered.state, position(entered.state, "crossing"), 10, false, seq(0));
    const reentered = applyMovementHazards(left.state, position(left.state, "bank"), 10, false, seq(0));
    expect(reentered.events).toEqual([]);
  });

  it("uses the area for Web restraint and releases it when the target escapes or leaves", () => {
    const state = setup();
    const cast = resolveBattlefieldSpell(state, caster, SPELLS.web, 2, "crossing", () => 0, seq(0))!;
    expect(combatConditions(cast.state.combatants[1])).not.toContain("restrained");
    const started = advanceTurn(cast.state, seq(0)).state;
    const trapped = started.combatants[1];
    expect(combatConditions(trapped)).toContain("restrained");
    expect(remainingMovement(started, trapped)).toBe(0);
    const escaped = resolveEntangleEscape(started, trapped, 5, seq(0.99), "web");
    expect(escaped.ok && escaped.success).toBe(true);
    expect(escaped.ok && escaped.state.spellAreas?.[0].spell).toBe("web");
    const shoved = reconcileSpellConditions({ ...started, combatants: [started.combatants[0], { ...trapped, zoneId: "far" }] });
    expect(combatConditions(shoved.combatants[1])).not.toContain("restrained");
  });

  it("distinguishes cloud timing, movement, and the damage caused by walking through spikes", () => {
    const state = setup();
    for (const spell of [SPELLS.insect_plague, SPELLS.incendiary_cloud]) {
      const cast = resolveBattlefieldSpell(state, caster, spell, spell.level, "bank", () => 20, seq(0))!;
      expect(cast.targets.some(({ targetId }) => targetId === state.combatants[1].id)).toBe(true);
      const start = applyAreaHazards(cast.state, state.combatants[1].id, "start", seq(0));
      expect(start.events).toEqual([]);
      expect(applyAreaHazards(cast.state, state.combatants[1].id, "end", seq(0)).events[0]?.spell).toBe(spell.key);
    }
    const cloud = resolveBattlefieldSpell(state, caster, SPELLS.cloudkill, 5, "crossing", () => 0, seq(0))!;
    assertDamageFree(cloud.state, state);
    const onStart = advanceTurn(cloud.state, () => 0);
    expect(onStart.areaEvents?.[0]).toMatchObject({ spell: "cloudkill", damage: 5 });
    expect(advanceTurn(onStart.state, seq(0)).state.spellAreas?.[0].originId).toBe("bank");
    const spikes = resolveBattlefieldSpell(state, caster, SPELLS.spike_growth, 2, "bank", () => 0, seq(0))!.state;
    const [hero, foe] = spikes.combatants;
    const moved = { ...spikes, combatants: [hero, { ...foe, zoneId: "bank" }] };
    expect(applyMovementHazards(spikes, moved, 10, false, () => 0).events[0]).toMatchObject({ damage: 4 });
    expect(applyMovementHazards(spikes, moved, 10, true, seq(0)).events).toEqual([]);
  });

  it("follows the Spirit Guardians caster and spends a Stinking Cloud victim's action", () => {
    const state = setup();
    const [hero, foe] = state.combatants;
    const guardians = resolveBattlefieldSpell(state, caster, SPELLS.spirit_guardians, 3, "party", () => 0, seq(0),
      { guardianDamageType: "necrotic" })!.state;
    const moved = reconcileSpellConditions({ ...guardians, combatants: [{ ...guardians.combatants[0], zoneId: "bank" }, foe] });
    expect(moved.spellAreas?.[0].originId).toBe("bank");
    expect(remainingMovement(moved, moved.combatants[1])).toBe(Math.floor((foe.speed ?? 40) / 2));
    const tick = applyAreaHazards(moved, foe.id, "start", seq(0));
    expect(tick.events[0]).toMatchObject({ spell: "spirit_guardians", summary: expect.stringContaining("necrotic") });
    const exempt = resolveBattlefieldSpell(state, caster, SPELLS.spirit_guardians, 3, "party", () => 0, seq(0),
      { exemptIds: [foe.id] })!.state;
    const near = reconcileSpellConditions({ ...exempt, combatants: [{ ...exempt.combatants[0], zoneId: "bank" }, foe] });
    expect(applyAreaHazards(near, foe.id, "start", seq(0)).events).toEqual([]);
    const cloud = resolveBattlefieldSpell(state, caster, SPELLS.stinking_cloud, 3, "crossing", () => 0, seq(0))!;
    const start = advanceTurn(cloud.state, seq(0)).state;
    expect(combatTurn(start)).toMatchObject({ action: "other", retching: true });
    expect(resolveMonsterTurn(start, seq(0))?.action).toBeNull();
    expect(hero.hp).toBe(caster.hp);
  });

  it("rolls the nightmare on the target's turn and only ends the dance when its action save succeeds", () => {
    const state = setup();
    const [hero, foe] = state.combatants;
    const killer = resolveConditionSpell(state, hero, SPELLS.phantasmal_killer, [foe], 17, () => 0, 0, seq(0))!;
    assertDamageFree(killer.state, state);
    const start = advanceTurn(killer.state, () => 0);
    expect(start.areaEvents?.[0]).toMatchObject({ spell: "phantasmal_killer", damage: 4 });
    const dance = resolveConditionSpell(state, hero, SPELLS.irresistible_dance, [foe], 17, () => 0, 0, seq(0))!;
    const dancing = advanceTurn(dance.state, seq(0)).state;
    const affected = dancing.combatants[1];
    expect(remainingMovement(dancing, affected)).toBe(0);
    expect(combatSaveMode(affected, "dex")).toBe("disadvantage");
    const escaped = escapeIrresistibleDance(dancing, affected, 0, seq(0.99));
    expect(escaped.ok && escaped.success).toBe(true);
    expect(escaped.ok && escaped.state.combatants[0].concentration).toBeUndefined();
  });

  function assertDamageFree(result: CombatState, initial: CombatState) {
    expect(result.combatants.map(({ hp }) => hp)).toEqual(initial.combatants.map(({ hp }) => hp));
  }
});

describe("Counterspell", () => {
  const wizard: Character = { ...character, className: "wizard", level: 9, hp: 60, maxHp: 60, preparedSpells: ["counterspell"],
    abilities: { ...character.abilities, int: 16 }, slotsUsed: [] };
  const second = { ...wizard, id: "second-wizard", name: "Second wizard" };
  const layout = encounterLayout("close-quarters");

  it("lets the next eligible hero respond after a pass and spends both slots exactly once on success", () => {
    const combat = startCombat({ characters: [wizard, second], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout, rng: seq(0, 0, 0.99) });
    const asked = resolveMonsterTurn(combat, seq(0), undefined, undefined, undefined, undefined, () => true)!;
    const pending = asked.state.pendingReaction;
    expect(pending).toMatchObject({ kind: "counterspell", targetId: wizard.id, spell: "hold_person", slotLevel: 2 });
    expect(asked.state.combatants[0].monsterSlotsUsed).toBeUndefined();
    const passed = resolveCounterspellReaction(asked.state, wizard, undefined, seq(0), () => true)!;
    expect(passed.state.pendingReaction).toMatchObject({ kind: "counterspell", targetId: second.id, declined: [wizard.id] });
    expect(passed.state.pendingReaction?.id).not.toBe(pending?.id);
    expect(passed.state.combatants.find(({ id }) => id === wizard.id)?.reactionSpent).toBeUndefined();
    const interrupted = resolveCounterspellReaction(passed.state, second, 3, seq(0))!;
    expect(interrupted.counterspell).toMatchObject({ interrupted: true });
    expect(interrupted.updatedCountercaster?.slotsUsed[2]).toBe(1);
    expect(interrupted.state.combatants[0].monsterSlotsUsed).toEqual([0, 1]);
    expect(interrupted.state.combatants[0].concentration).toBeUndefined();
    expect(interrupted.state.combatants.find(({ id }) => id === second.id)?.reactionSpent).toBe(true);
    expect(interrupted.state.combatants[interrupted.state.turnIndex].id).toBe(wizard.id);
  });

  it("uses DC 10 plus the incoming slot and resumes the same area spell on a failure", () => {
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "mage", count: 1 }], layout, rng: seq(0, 0.99) });
    const [mage, hero] = combat.combatants;
    const state = { ...combat, combatants: [{ ...mage, monsterSlotsUsed: [3, 3, 3, 3] }, hero] };
    const asked = resolveMonsterTurn(state, seq(0), undefined, undefined, undefined, undefined, () => true)!;
    expect(asked.state.pendingReaction).toMatchObject({ kind: "counterspell", spell: "cone_of_cold", slotLevel: 5 });
    const failed = resolveCounterspellReaction(asked.state, wizard, 3, seq(0))!;
    expect(failed.counterspell).toMatchObject({ interrupted: false, check: { dc: 15, total: 4 } });
    expect(failed.spell?.spell).toBe("cone_of_cold");
    expect(failed.state.combatants[0].monsterSlotsUsed).toEqual([3, 3, 3, 3, 1]);
    const matching = resolveCounterspellReaction(asked.state, wizard, 5, seq(0))!;
    expect(matching.counterspell).toMatchObject({ interrupted: true });
    expect(matching.counterspell?.check).toBeUndefined();
  });
});

describe("Life Domain and restorative spells", () => {
  const cleric: Character = { ...character, className: "cleric", divineDomain: "life", level: 17,
    abilities: { ...character.abilities, wis: 16, dex: 8, str: 10 }, maxHp: 100, hp: 10 };
  const ally: Character = { ...character, id: "patient", maxHp: 100, hp: 10 };
  const setup = (patient = ally) => startCombat({
    characters: [cleric, patient], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0.6, 0),
  });

  it("grants heavy armor and supported domain spells without charging the preparation limit", () => {
    expect(canEquipArmor(cleric, "chain_mail")).toBe(true);
    expect(canEquipArmor({ ...cleric, divineDomain: undefined }, "chain_mail")).toBe(false);
    expect(armorClassFor(CLASS_PRESETS.cleric, cleric.abilities, "chain_mail")).toBe(16);
    const armored: Character = { ...cleric, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
      equipment: { items: ["chain_mail"], armor: "chain_mail", weapon: null } } };
    expect(walkingSpeedFor(armored)).toBe(20);
    expect(walkingSpeedFor({ ...armored, lineage: { key: "hill_dwarf" } })).toBe(25);
    expect(domainSpellsFor(cleric).map(({ key }) => key)).toEqual([
      "bless", "cure_wounds", "lesser_restoration", "spiritual_weapon", "beacon_of_hope", "revivify",
      "death_ward", "freedom_of_movement", "mass_cure_wounds", "raise_dead",
    ]);
    const prepared = prepareSpells(cleric, ["bless", "guiding_bolt"]);
    if (!prepared.ok) throw new Error(prepared.error);
    expect(prepared.character.preparedSpells).toEqual(["guiding_bolt"]);
    expect(characterSpells(prepared.character).some(({ key }) => key === "bless")).toBe(true);
  });

  it("maximizes a Life cleric's healing dice, adds Disciple of Life, and heals the caster once with Blessed Healer", () => {
    const layout = encounterLayout("close-quarters");
    const state = startCombat({ characters: [cleric, ally], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: seq(0.99, 0.6, 0) });
    const result = resolveSpellGroup(state, cleric, SPELLS.mass_cure_wounds, 5, [ally.id], () => 0, false, seq(0), layout.partyStart);
    if (!result.ok) throw new Error(result.error);
    expect(result.healing?.rolls).toEqual([8, 8, 8]);
    expect(result.state.combatants[1].hp).toBe(44);
    expect(result.state.combatants[0].hp).toBe(17);
    expect(lifeDivineStrikeDice({ ...cleric, level: 8 }, true)).toBe(2);
    expect(lifeDivineStrikeDice(cleric, true)).toBe(4);
  });

  it("gives Beacon of Hope targets Wisdom and death-save advantage and maximizes their healing", () => {
    const state = setup({ ...ally, hp: 0 });
    const cast = resolveSpellGroup(state, cleric, SPELLS.beacon_of_hope, 3, [ally.id], () => 0);
    if (!cast.ok) throw new Error(cast.error);
    const target = cast.state.combatants[1];
    expect(combatSaveMode(target, "wis")).toBe("advantage");
    expect(healingRollAmount(rollDice(2, 4, 2, seq(0, 0)), target)).toBe(10);
    const save = resolveCombatDeathSave({ ...cast.state, turnIndex: 1 }, seq(0, 0.99));
    expect(save?.natural).toBe(20);
    expect(save?.roll?.mode).toBe("advantage");
    expect(save?.target.hp).toBe(1);
  });

  it("enforces the Preserve Life half-HP cap and cures blindness and deafness with Mass Heal", () => {
    const initial = setup();
    const state = { ...initial, combatants: initial.combatants.map((target) => target.id === ally.id
      ? { ...target, conditions: ["blinded", "deafened"] } : target) };
    expect(resolveAllocatedHealing(state, cleric, "preserve_life", [{ targetId: ally.id, amount: 41 }]).ok).toBe(false);
    const preserved = resolveAllocatedHealing(state, cleric, "preserve_life", [{ targetId: ally.id, amount: 40 }]);
    if (!preserved.ok) throw new Error(preserved.error);
    expect(preserved.state.combatants[1].hp).toBe(50);
    expect(preserved.character.supplies?.channelDivinitySpent).toBe(1);
    const mass = resolveAllocatedHealing(state, cleric, "mass_heal", [{ targetId: ally.id, amount: 15 }]);
    if (!mass.ok) throw new Error(mass.error);
    expect(mass.targets[0]).toMatchObject({ recovered: 26, cleared: ["blinded", "deafened"] });
    expect(mass.blessedHealer).toBe(11);
  });

  it("casts Spiritual Weapon once and spends only a bonus action on later strikes", () => {
    const layout = encounterLayout("close-quarters");
    const combat = { ...setup(), layout };
    const [caster, , enemy] = combat.combatants;
    combat.combatants = combat.combatants.map((actor) => ({ ...actor, zoneId: actor.kind === "pc" ? layout.partyStart : layout.enemyStart }));
    const cast = resolveSpiritualWeapon(combat, cleric, {
      moving: false, slotLevel: 4, zoneId: layout.enemyStart, targetId: enemy.id,
    }, seq(0.99, 0, 0, 0, 0));
    if (!cast.ok || !cast.caster) throw new Error("Spiritual Weapon cast failed");
    expect(cast.caster.slotsUsed[3]).toBe(1);
    expect(cast.damage?.count).toBe(4);
    expect(cast.state.turn?.bonusSpell).toBe(true);
    expect(resolveSpiritualWeapon(cast.state, cast.caster, { moving: true }).ok).toBe(false);
    const second = { ...cast.state, round: 2, turn: { ...combatTurn(cast.state), action: "leveled-spell" as const, bonusSpell: false } };
    const swung = resolveSpiritualWeapon(second, cast.caster, { moving: true, targetId: enemy.id }, seq(0.9, 0, 0));
    if (!swung.ok) throw new Error(swung.error);
    expect(swung.caster).toBeUndefined();
    expect(swung.state.turn?.bonusActionUsed).toBe(true);
    expect(swung.state.combatants.find(({ id }) => id === caster.id)?.spiritualWeapon?.expiresRound).toBe(11);
  });

  it("protects movement from spell conditions and lets a grappled hero spend five feet to escape", () => {
    const combat = setup();
    const [caster, , enemy] = combat.combatants;
    const restrained = applySpellCondition(caster, { spell: "hold_person", sourceId: enemy.id, condition: "paralyzed" });
    const protectedActor = applyTimedEffect(restrained, "freedom_of_movement", caster.id, 601);
    expect(combatConditions(protectedActor)).not.toContain("paralyzed");
    const grappled: Combatant = { ...protectedActor, conditions: ["grappled"],
      grapple: { sourceId: enemy.id, escapeDc: 12, reach: 5, restrains: false, slowsMovement: true } };
    const state = { ...combat, combatants: [grappled, ...combat.combatants.slice(1)] };
    const escaped = escapeWithFreedom(state, grappled);
    expect(escaped?.combatants[0].grapple).toBeUndefined();
    expect(escaped?.turn?.movementSpent).toBe(5);
    expect(escaped?.turn?.action).toBeNull();
  });

  it("checks against actual upcast levels and leaves the other recipients of a dispelled ward intact", () => {
    const combat = setup();
    const [caster, patient, enemy] = combat.combatants;
    const concentration = { id: "bless", spell: "bless" as const, targetId: patient.id, expiresRound: 11, saveModifier: 2, slotLevel: 5 };
    const blessed = (actor: Combatant) => applySpellCondition(actor, {
      spell: "bless", sourceId: caster.id, concentrationId: concentration.id, slotLevel: 5, condition: "blessed",
    });
    const state = { ...combat, combatants: [{ ...blessed(caster), concentration }, blessed(patient), enemy] };
    const failed = dispelCreature(state, cleric, patient.id, 3, seq(0));
    expect(failed.outcomes[0]).toMatchObject({ ended: false, check: { dc: 15 } });
    const success = dispelCreature(state, cleric, patient.id, 5, seq(0));
    expect(success.outcomes[0]).toMatchObject({ ended: true });
    expect(success.state.combatants[1].spellConditions).toBeUndefined();
    expect(success.state.combatants[0].concentration?.targetId).toBe(caster.id);
  });

  it("ends concentration when a positioned area is dispelled", () => {
    const layout = encounterLayout("close-quarters");
    const combat = startCombat({ characters: [cleric], monsters: [{ kind: "ogre", count: 1 }], layout, rng: seq(0.99, 0) });
    const resolved = resolveBattlefieldSpell(combat, cleric, SPELLS.fog_cloud, 4, layout.partyStart, () => 0)!;
    const area = resolved.state.spellAreas![0];
    const result = dispelArea(resolved.state, cleric, area, 4, seq(0));
    if (!result.ok) throw new Error(result.error);
    expect(result.outcome).toMatchObject({ ended: true, spell: "fog_cloud" });
    expect(result.state.spellAreas?.length ?? 0).toBe(0);
    expect(result.state.combatants[0].concentration).toBeUndefined();
  });

  it("applies resurrection recovery to checks, saves, and attack rolls and reduces it on a long rest", () => {
    const recovering = { ...cleric, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0, resurrectionPenalty: 4 } };
    expect(skillCheckModifier(recovering, "perception")).toBe(skillCheckModifier(cleric, "perception") - 4);
    expect(savingThrowModifier(recovering, "wis")).toBe(savingThrowModifier(cleric, "wis") - 4);
    expect(characterWeapon(recovering).attackBonus).toBe(characterWeapon(cleric).attackBonus - 4);
    expect(spellAttackBonus(recovering)).toBe(spellAttackBonus(cleric)! - 4);
    expect(recoverLongRestSupplies(recovering).supplies?.resurrectionPenalty).toBe(3);
    expect(rollDeathSave({ ...recovering, hp: 0 }, seq(0.55))).toMatchObject({
      natural: 12, roll: { modifier: -4 }, target: { life: { status: "dying", failures: 1 } },
    });
  });
});

describe("Martial training", () => {
  const fighter: Character = { ...character, className: "fighter", level: 10, proficiencyBonus: 4, feats: [],
    abilities: { ...character.abilities, dex: 16, str: 16, con: 16 } };

  it("unlocks Champion's second style and expands the weapon critical range at the right levels", () => {
    expect(chooseMartialTraining({ ...fighter, level: 2 }, { kind: "archetype", archetype: "champion" }).ok).toBe(false);
    const trained = chooseMartialTraining(fighter, { kind: "style", style: "defense" });
    if (!trained.ok) throw new Error(trained.error);
    expect(trained.character.ac).toBe(17);
    expect(chooseMartialTraining(trained.character, { kind: "style", style: "dueling" }).ok).toBe(false);
    const champion = chooseMartialTraining(trained.character, { kind: "archetype", archetype: "champion" });
    if (!champion.ok) throw new Error(champion.error);
    expect(chooseMartialTraining(champion.character, { kind: "style", style: "defense" }).ok).toBe(false);
    expect(chooseMartialTraining(champion.character, { kind: "style", style: "dueling" }).ok).toBe(true);
    const early = { ...champion.character, level: 3 };
    const late = { ...champion.character, level: 15 };
    const nineteen = rollD20(0, "normal", seq(0.92));
    const eighteen = rollD20(0, "normal", seq(0.87));
    expect(resolveRolledAttack(nineteen, 30, "1d8", seq(0, 0), false,
      { criticalThreshold: weaponCriticalThreshold(early) })).toMatchObject({ hit: true, critical: true });
    expect(resolveRolledAttack(eighteen, 30, "1d8", seq(0), false,
      { criticalThreshold: weaponCriticalThreshold(early) }).hit).toBe(false);
    expect(resolveRolledAttack(eighteen, 30, "1d8", seq(0, 0), false,
      { criticalThreshold: weaponCriticalThreshold(late) }).critical).toBe(true);
  });

  it("applies Archery, Dueling, Great Weapon Fighting, and Two-Weapon Fighting to the proper rolls", () => {
    const equipped = (weapon: "shortbow" | "longsword" | "greatsword" | "shortsword", offhand?: "dagger"): Character => ({
      ...fighter, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
        equipment: { items: offhand ? [weapon, offhand] : [weapon], weapon, offhand, armor: null } },
    });
    expect(characterWeapon({ ...equipped("shortbow"), martialTraining: { styles: ["archery"] } })).toMatchObject({ attackBonus: 9, modifier: 3 });
    expect(characterWeapon({ ...equipped("longsword"), martialTraining: { styles: ["dueling"] } })).toMatchObject({ attackBonus: 7, modifier: 5 });
    const great = characterWeapon({ ...equipped("greatsword"), martialTraining: { styles: ["great_weapon_fighting"] } });
    expect(great.rerollWeaponDice).toBe(true);
    expect(resolveRolledAttack(rollD20(7, "normal", seq(0.7)), 12, "2d6+3", seq(0, 0.2, 0.99, 0), false,
      { rerollWeaponDice: great.rerollWeaponDice }).damage).toMatchObject({ rolls: [6, 1], total: 10 });
    const pair = equipped("shortsword", "dagger");
    expect(characterWeapon(pair, undefined, false, true)).toMatchObject({ attackBonus: 7, modifier: 0 });
    expect(characterWeapon({ ...pair, martialTraining: { styles: ["two_weapon_fighting"] } }, undefined, false, true))
      .toMatchObject({ attackBonus: 7, modifier: 3 });
    expect(characterWeapon({ ...pair, abilities: { ...pair.abilities, str: 8, dex: 8 } }, undefined, false, true).modifier).toBe(-1);
    expect(characterWeapon({ ...pair, martialTraining: { styles: ["dueling"] } }).modifier).toBe(3);
    const turn = { id: "turn", action: null, bonusSpell: false } as const;
    expect(spendWeaponAttack(turn, pair, undefined, true).ok).toBe(false);
    expect(spendWeaponAttack({ ...turn, offhandReady: true }, pair, undefined, true)).toMatchObject({ ok: true, turn: { bonusActionUsed: true } });
  });

  it("uses strict load thresholds, replaces armor Strength limits, and cancels physical disadvantage only with advantage", () => {
    const loaded = (pounds: number): Character => ({ ...fighter, lineage: undefined,
      abilities: { ...fighter.abilities, str: 10 }, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
        variantEncumbrance: true, inventory: [{ item: "equipment:trade-wheat", quantity: pounds }] } });
    expect([50, 51, 100, 101].map((n) => walkingSpeedFor(loaded(n)))).toEqual([30, 20, 20, 10]);
    const hero = loaded(101);
    const armored = { ...hero, supplies: { ...hero.supplies!, inventory: [],
      equipment: { items: ["chain_mail" as const], weapon: null, armor: "chain_mail" as const } } };
    expect(walkingSpeedFor(armored)).toBe(20);
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => 0.45 });
    const actor = state.combatants.find(({ kind }) => kind === "pc")!;
    expect(encounterSpeed(actor)).toBe(10);
    expect(combatCheckMode(actor, "dex")).toBe("disadvantage");
    expect(combatCheckMode(actor, "str", true)).toBe("normal");
    expect(combatSaveMode(actor, "con")).toBe("disadvantage");
    expect(combatSaveMode(actor, "wis")).toBe("normal");
  });

  it("reserves the second matching dagger and uses one-handed damage when throwing a spear", () => {
    const hero: Character = { ...fighter, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
      equipment: { items: ["dagger"], quantities: { dagger: 2 }, weapon: "dagger", offhand: "dagger", armor: null } } };
    expect(throwableWeapon(hero, { thrownMain: 1 })?.remaining).toBe(0);
    expect(throwableWeapon(hero, { thrownMain: 1 }, true)?.remaining).toBe(1);
    expect(characterWeapon(hero, { thrownMain: 1 }).name).toBe("Unarmed Strike");
    expect(characterWeapon(hero, { thrownMain: 1 }, false, true).name).toBe("Dagger");
    hero.supplies!.equipment = { items: ["spear"], weapon: "spear", armor: null, twoHandedGrip: true };
    expect(characterWeapon(hero).damage).toBe("1d8");
    expect(characterWeapon(hero, undefined, false, false, true)).toMatchObject({ damage: "1d6", range: 20, longRange: 60 });
  });

  it("nets restrain eligible targets; failed escapes cost an action and slashing frees only the net", () => {
    const hero: Character = { ...fighter, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
      equipment: { items: ["longsword"], weapon: "longsword", armor: null } } };
    const dice = [0.99, 0];
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: () => dice.shift() ?? 0 });
    const [actor, ogre] = state.combatants;
    expect(netCanRestrain(ogre)).toBe(true);
    expect(netCanRestrain({ ...ogre, size: "Huge" })).toBe(false);
    expect(netCanRestrain({ ...ogre, monsterKind: "air_elemental" })).toBe(false);
    actor.net = { sourceId: ogre.id, hp: 5 };
    expect(combatConditions(actor)).toContain("restrained");
    const failed = resolveNetEscape(state, actor, hero, actor.id, "strength", () => 0);
    if (!failed.ok) throw new Error(failed.error);
    expect(resolveNetEscape(failed.state, actor, hero, actor.id, "strength").ok).toBe(false);
    const cut = resolveNetEscape(state, actor, hero, actor.id, "cut", () => 0.8);
    if (!cut.ok) throw new Error(cut.error);
    expect(cut.destroyedBy).toBe(ogre.id);
    expect(cut.state.combatants[0].net).toBeUndefined();
    expect(cut.state.combatants[0].hp).toBe(actor.hp);
    expect(cut.state.turn?.weaponAttacks).toBe(1);
  });

  it("prices lots, reserves equipped copies, and permits two matching light weapons", () => {
    const hero: Character = { ...fighter, supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0, copper: 1000,
      equipment: { items: ["dagger"], weapon: "dagger", armor: null } } };
    const purchase = { kind: "trade", operation: "buy", revision: 0, item: "dagger", quantity: 1 } as const;
    const bought = trade(hero, purchase);
    if (!bought.ok) throw new Error(bought.error);
    expect(bought.target.supplies.copper).toBe(800);
    const paired = useSupplies(bought.target, { kind: "equip", revision: 1, slot: "offhand", item: "dagger" });
    if (!paired.ok) throw new Error(paired.error);
    expect(CharacterSuppliesSchema.safeParse(paired.target.supplies).success).toBe(true);
    expect(trade(paired.target, { ...purchase, operation: "sell", revision: 2 }).ok).toBe(false);
    const sold = trade(bought.target, { ...purchase, operation: "sell", revision: 1 });
    if (!sold.ok) throw new Error(sold.error);
    expect(sold.target.supplies.copper).toBe(900);
    expect(sold.target.supplies.equipment?.quantities).toBeUndefined();
    const wheat = trade(hero, { ...purchase, item: "trade-wheat", quantity: 3 });
    if (!wheat.ok) throw new Error(wheat.error);
    expect(trade(wheat.target, { ...purchase, item: "trade-wheat", quantity: 3, operation: "sell", revision: 1 }))
      .toMatchObject({ target: { supplies: { copper: 1000 } } });
    expect(trade(hero, { ...purchase, item: "trade-wheat", quantity: 500 }).ok).toBe(false);
    expect(carriedLoad(hero)).toEqual({ weight: 1.02, capacity: hero.abilities.str * 15 });
  });

  it("charges one free interaction per turn, preserves reach and never moves Sacred Weapon onto the new weapon", () => {
    const hero: Character = { ...fighter, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      equipment: { startingKit: true, items: ["longsword", "glaive"], weapon: "longsword", armor: null } } };
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    state.combatants[0].sacredWeapon = { offhand: false, expiresRound: 11 };
    const swap = changeCombatWeapon(state, hero, "weapon", "glaive");
    if (!swap.ok) throw Error(swap.error);
    expect(swap.spendAction).toBe(true);
    expect(swap.state.turn).toMatchObject({ action: "other", objectInteractionUsed: true });
    expect(swap.state.combatants[0].weaponReach).toBe(10);
    expect(swap.state.combatants[0].sacredWeapon).toBeUndefined();
    expect(changeCombatWeapon(swap.state, swap.character, "weapon", null).ok).toBe(false);
    const stow = changeCombatWeapon(state, hero, "weapon", null);
    if (!stow.ok) throw Error(stow.error);
    expect(stow.state.turn?.action).toBeNull();
    expect(characterWeapon(stow.character).name).toBe("Unarmed Strike");
    const draw = changeCombatWeapon(stow.state, stow.character, "weapon", "glaive");
    expect(draw.ok && draw.spendAction).toBe(true);
    state.combatants[1].grapple = { sourceId: hero.id, athletics: 4, slowsMovement: true };
    expect(changeCombatWeapon(state, hero, "weapon", "glaive").ok).toBe(false);
    expect(changeCombatWeapon(state, hero, "weapon", "rapier").ok).toBe(false);
  });

  it("accounts for both thrown daggers when drawing a bow and rejects an unavailable copy next turn", () => {
    const hero: Character = { ...fighter, ...createCharacterDraft({ name: "Ash", className: "rogue", ancestry: "Human", startingLoadout: "knives" }) };
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    state.combatants[0].thrownMain = 1;
    expect(changeCombatWeapon(state, hero, "weapon", "shortbow").ok).toBe(false);
    state.combatants[0].thrownOffhand = true;
    const bow = changeCombatWeapon(state, hero, "weapon", "shortbow");
    if (!bow.ok) throw Error(bow.error);
    expect(bow.spendAction).toBe(false);
    expect(bow.character.supplies?.equipment?.offhand).toBeNull();
    expect(bow.state.combatants[0].thrownStowed).toEqual({ dagger: 2 });
    expect(changeCombatWeapon({ ...bow.state, turn: undefined }, bow.character, "weapon", "dagger").ok).toBe(false);
  });

  it("lets an empty hand draw after throwing a net without reopening Extra Attack", () => {
    const hero: Character = { ...fighter, level: 5, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      equipment: { startingKit: true, items: ["net", "longsword"], weapon: "net", armor: null } } };
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const thrown = spendWeaponAttack(combatTurn(state), hero);
    if (!thrown.ok) throw Error(thrown.error);
    state.combatants[0].thrownMain = 1;
    const draw = changeCombatWeapon({ ...state, turn: thrown.turn }, hero, "weapon", "longsword");
    if (!draw.ok) throw Error(draw.error);
    expect(draw.spendAction).toBe(false);
    expect(draw.state.combatants[0].thrownStowed).toEqual({ net: 1 });
    expect(spendWeaponAttack(combatTurn(draw.state), draw.character).ok).toBe(false);
    const surged = spendWeaponAttack({ ...combatTurn(draw.state), actionSurged: true }, draw.character);
    expect(surged.ok && surged.turn.surgeWeaponAttacks).toBe(1);
    expect(changeCombatWeapon({ ...draw.state, turn: undefined }, draw.character, "weapon", "net").ok).toBe(false);
  });

  it("limits loading to one shot per action and recovers half the ammunition once", () => {
    let hero: Character = { ...fighter, level: 5, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      inventory: [{ item: "equipment:crossbow-bolt", quantity: 3 }],
      equipment: { items: ["crossbow_hand"], weapon: "crossbow_hand", armor: null } } };
    const weapon = characterWeapon(hero);
    const turn = { id: "attack", action: null, bonusSpell: false };
    const first = spendWeaponAttack(turn, hero);
    if (!first.ok) throw new Error(first.error);
    expect(spendWeaponAttack(first.turn, hero).ok).toBe(false);
    expect(spendWeaponAttack({ ...first.turn, actionSurged: true }, hero).ok).toBe(true);
    expect(spendAmmunition(hero, weapon, true).ok).toBe(false);
    for (let i = 0; i < 3; i++) {
      const used = spendAmmunition(hero, weapon, false);
      if (!used.ok || !used.character) throw new Error("Expected to fire");
      hero = used.character;
    }
    expect(spendAmmunition(hero, weapon, false).ok).toBe(false);
    const searched = useSupplies(hero, { kind: "recover-ammunition", revision: 3 });
    if (!searched.ok) throw new Error(searched.error);
    expect(searched.target.supplies?.inventory).toEqual([{ item: "equipment:crossbow-bolt", quantity: 1 }]);
    expect(useSupplies(searched.target, { kind: "recover-ammunition", revision: 4 }).ok).toBe(false);
  });

  it("uses ten charges per kit and removes the last empty stack", () => {
    let hero: Character = { ...fighter, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0,
      inventory: [{ item: "equipment:healers-kit", quantity: 2 }] } };
    for (let i = 1; i <= 20; i++) {
      hero = spendHealersKit(hero)!;
      expect(hero.supplies?.revision).toBe(i);
      if (i === 10) expect(hero.supplies?.inventory).toEqual([{ item: "equipment:healers-kit", quantity: 1 }]);
    }
    expect(hero.supplies?.inventory).toEqual([]);
    expect(spendHealersKit(hero)).toBeUndefined();
  });

  it("spends only the requested healing potion and rejects stale or empty stacks", () => {
    for (const [tier, maximum] of [["greater", 20], ["superior", 40], ["supreme", 60]] as const) {
      const hero = { ...fighter, hp: 1, maxHp: 90, supplies: { revision: 0, healingPotions: 1, hitDiceSpent: 0,
        inventory: [{ item: `magicItems:potion-of-healing-${tier}`, quantity: 1 }] } };
      const drink = { kind: "drink-potion", tier, revision: 0 } as const;
      const result = useSupplies(hero, drink, () => 0.99);
      if (!result.ok) throw new Error(result.error);
      expect(result.target).toMatchObject({ hp: maximum + 1, supplies: { healingPotions: 1, inventory: [], revision: 1 } });
      expect(useSupplies(result.target, drink).ok).toBe(false);
      expect(useSupplies(result.target, { ...drink, revision: 1 }).ok).toBe(false);
    }
  });

  it("changes versatile dice and fighting styles only while both hands are available", () => {
    for (const weapon of ["spear", "quarterstaff", "trident", "longsword", "battleaxe", "warhammer"] as const) {
      const hero: Character = { ...fighter, martialTraining: { styles: ["dueling", "great_weapon_fighting"] },
        supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0,
          equipment: { items: [weapon, "shield", "dagger"], weapon, armor: null } } };
      const smallDie = ["spear", "quarterstaff", "trident"].includes(weapon);
      expect(characterWeapon(hero)).toMatchObject({ damage: smallDie ? "1d6" : "1d8", modifier: 5, rerollWeaponDice: false });
      const both = useSupplies(hero, { kind: "change-grip", twoHanded: true, revision: 0 });
      if (!both.ok) throw new Error(both.error);
      expect(characterWeapon(both.target)).toMatchObject({ damage: smallDie ? "1d8" : "1d10", modifier: 3,
        twoHanded: true, rerollWeaponDice: true, attackBonus: 7 });
      expect(useSupplies(both.target, { kind: "equip", slot: "shield", item: "shield", revision: 1 }).ok).toBe(false);
      const one = useSupplies(both.target, { kind: "change-grip", twoHanded: false, revision: 1 });
      if (!one.ok) throw new Error(one.error);
      expect(characterWeapon(one.target)).toEqual(characterWeapon(hero));
      const shield = useSupplies(one.target, { kind: "equip", slot: "shield", item: "shield", revision: 2 });
      if (!shield.ok) throw new Error(shield.error);
      expect(useSupplies(shield.target, { kind: "change-grip", twoHanded: true, revision: 3 }).ok).toBe(false);
      const swap = useSupplies(both.target, { kind: "equip", slot: "weapon", item: "dagger", revision: 1 });
      if (!swap.ok) throw new Error(swap.error);
      expect(swap.target.supplies?.equipment?.twoHandedGrip).toBeUndefined();
      expect(useSupplies(swap.target, { kind: "change-grip", twoHanded: true, revision: 2 }).ok).toBe(false);
    }
  });

  it("equips half plate and applies longbow range, proficiency and hand requirements", () => {
    const stocked: Character = { ...fighter, supplies: {
      revision: 0, healingPotions: 0, hitDiceSpent: 0,
      equipment: { items: ["half_plate_armor", "longbow", "shield"], armor: null, weapon: null },
    } };
    const armored = useSupplies(stocked, { kind: "equip", slot: "armor", item: "half_plate_armor", revision: 0 });
    if (!armored.ok) throw new Error(armored.error);
    expect(armored.target.ac).toBe(17);
    expect(armorImposesStealthDisadvantage(armored.target)).toBe(true);
    expect(canEquipArmor("druid", "half_plate_armor")).toBe(false);

    const armed = useSupplies(armored.target, { kind: "equip", slot: "weapon", item: "longbow", revision: 1 });
    if (!armed.ok) throw new Error(armed.error);
    expect(characterWeapon(armed.target)).toMatchObject({ damage: "1d8", range: 150, longRange: 600, attackBonus: 7 });
    expect(characterWeapon({ ...armed.target, className: "rogue" }).attackBonus).toBe(3);
    expect(useSupplies(armed.target, { kind: "equip", slot: "shield", item: "shield", revision: 2 }).ok).toBe(false);
  });

  it("starts each alternate kit proficient, with usable hands and ammunition even for Small heroes", () => {
    for (const className of CLASS_NAMES) for (const choice of STARTING_LOADOUTS[className]) {
      for (const key of ["human", "lightfoot_halfling"] as const) {
        const hero = createCharacterDraft({ name: "Vale", ancestry: key, lineage: { key }, className, startingLoadout: choice.id });
        const { equipment, inventory } = CharacterSuppliesSchema.parse(hero.supplies);
        const attack = characterWeapon(hero);
        expect(attack.heavyDisadvantage).toBe(false);
        expect(attack.attackBonus).toBe(abilityModifier(hero.abilities[attack.ability]) + hero.proficiencyBonus);
        if (attack.ammunition) expect(inventory).toContainEqual({ item: `equipment:${attack.ammunition}`, quantity: 20 });
        if (attack.twoHanded) expect(equipment?.shield || equipment?.offhand).toBeFalsy();
        if (choice.offhand) expect(canDualWield(hero)).toBe(true);
      }
    }
  });

  it("applies starting training at the class level gates and leaves deferred picks available", () => {
    const hero = (className: Character["className"], level: number) =>
      createCharacterDraft({ name: "Vale", ancestry: "Human", className, level });
    expect(startingTraining(hero("ranger", 1), { startingStyle: "archery" }).ok).toBe(false);
    const ranger = hero("ranger", 2);
    expect(startingTraining(ranger, { startingPath: "hunter" }).ok).toBe(false);
    expect(startingTraining(hero("fighter", 3), { startingPath: "hunter" }).ok).toBe(false);
    const trained = startingTraining(ranger, { startingStyle: "archery" });
    if (!trained.ok) throw new Error(trained.error);
    expect(characterWeapon(trained.character).attackBonus).toBe(characterWeapon(ranger).attackBonus + 2);
    expect(startingTraining(hero("paladin", 2), { startingPath: "devotion" }).ok).toBe(false);
    const paladin = startingTraining(hero("paladin", 3), { startingPath: "devotion", startingStyle: "dueling" });
    if (!paladin.ok) throw new Error(paladin.error);
    expect(characterSpells(paladin.character).map(s => s.key)).toEqual(expect.arrayContaining(["sanctuary", "protection_from_evil_and_good"]));
    const fighter = hero("fighter", 3);
    expect(startingTraining(fighter, {})).toEqual({ ok: true, character: fighter });
    expect(startingTraining(fighter, { startingPath: "champion" }).ok).toBe(true);
  });

  it("reserves an offhand copy and exhausts only the thrown copies of starter gear", () => {
    const draft = (className: Character["className"], startingLoadout?: string) =>
      createCharacterDraft({ name: "Vale", ancestry: "Human", className, startingLoadout });
    const monk = draft("monk", "darts");
    expect(throwableWeapon(monk, { thrownMain: 9 })?.remaining).toBe(1);
    expect(characterWeapon(monk, { thrownMain: 10 }).name).toBe("Unarmed Strike");
    const rogue = draft("rogue", "knives");
    expect(throwableWeapon(rogue)?.remaining).toBe(1);
    expect(throwableWeapon(rogue, { thrownMain: 1 }, true)?.remaining).toBe(1);
    expect(gearQuantity(draft("paladin").supplies?.equipment, "javelin")).toBe(5);
    expect(gearQuantity(draft("barbarian").supplies?.equipment, "javelin")).toBe(4);
    const cleric = startingTraining(draft("cleric", "guard"), { startingPath: "life" });
    expect(cleric.ok && characterSpells(cleric.character).map(s => s.key)).toEqual(expect.arrayContaining(["bless", "cure_wounds"]));
  });

  it("creates valid class kits at each starting tier and applies the equipped gear", () => {
    for (const [level, potions] of [[1, 0], [5, 1], [11, 2], [17, 3]]) {
      for (const className of CLASS_NAMES) {
        const draft = createCharacterDraft({ name: "Hero", ancestry: "Halfling", lineage: { key: "lightfoot_halfling" }, className, level });
        expect(CharacterSuppliesSchema.parse(draft.supplies).healingPotions).toBe(potions);
        expect(characterWeapon(draft).heavyDisadvantage).toBe(false);
      }
    }
    const draft = createCharacterDraft({ name: "Hero", ancestry: "Human", className: "fighter", level: 11 });
    const stocked: Character = { ...fighter, ...draft };
    expect(stocked.supplies?.equipment).toMatchObject({ weapon: "longsword", armor: "plate" });
    expect(stocked.ac).toBe(18);
    const unarmored = useSupplies(stocked, { kind: "equip", slot: "armor", item: null, revision: 0 });
    if (!unarmored.ok) throw new Error(unarmored.error);
    expect(unarmored.target.ac).toBe(11);
    expect(armorImposesStealthDisadvantage(unarmored.target)).toBe(false);
    expect(useSupplies(stocked, { kind: "equip", slot: "weapon", item: null, revision: 0 }).ok).toBe(false);
  });

  it("adds Remarkable Athlete to untrained checks and initiative, then heals with Survivor only at low nonzero HP", () => {
    const champion: Character = { ...fighter, level: 18, proficiencyBonus: 6, martialTraining: { archetype: "champion", styles: [] },
      skills: ["athletics"], maxHp: 40, hp: 20 };
    expect(skillCheckModifier(champion, "athletics")).toBe(9);
    expect(skillCheckModifier(champion, "acrobatics")).toBe(6);
    expect(skillCheckModifier(champion, "perception")).toBe(abilityModifier(champion.abilities.wis));
    const encounter = (hp: number) => startCombat({ characters: [{ ...champion, hp }], monsters: [{ kind: "ogre", count: 1 }],
      rng: seq(0.7, 0) });
    expect(encounter(20).combatants[0]).toMatchObject({ initiative: 21, hp: 28 });
    expect(encounter(20).turn?.survivorRestored).toBe(8);
    expect(encounter(21).combatants[0].hp).toBe(21);
    expect(encounter(0).combatants.find(({ id }) => id === champion.id)?.hp).toBe(0);
  });

  it("allows a rogue to land Sneak Attack with an offhand hit only if it was not already used this turn", () => {
    const rogue: Character = { ...fighter, className: "rogue" };
    const combat = startCombat({ characters: [rogue], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const [actor, target] = combat.combatants;
    expect(sneakAttackDice(rogue, combat, actor, target, true, "advantage")).toBe(5);
    const spent = { ...combat, turn: { ...combatTurn(combat), heroSneakAttackSpent: true as const } };
    expect(sneakAttackDice(rogue, spent, actor, target, true, "advantage")).toBe(0);
  });
});

describe("Battlefield control spells", () => {
  const caster: Character = { ...character, className: "wizard", level: 11, abilities: { ...character.abilities, int: 18 } };
  const layout = {
    partyStart: "near", enemyStart: "middle", zones: ["near", "middle", "far"].map((id) => ({ id, name: id })),
    paths: [{ from: "near", to: "middle", feet: 20 }, { from: "middle", to: "far", feet: 35 }],
  };
  const setup = () => startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 1 }],
    layout, rng: seq(0.99, 0) });

  it("creates obscured fog at its upcast radius, replaces concentration, and dispels Darkness with Daylight", () => {
    const combat = setup();
    const fog = resolveBattlefieldSpell(combat, caster, SPELLS.fog_cloud, 2, "middle", () => 0)!;
    expect(zoneObscured(fog.state, "far")).toBe(true);
    const darkness = resolveBattlefieldSpell(fog.state, caster, SPELLS.darkness, 2, "middle", () => 0)!;
    expect(zoneObscured(darkness.state, "far")).toBe(false);
    expect(zoneDarkness(darkness.state, "middle")).toBe("magical");
    expect(canSeeCombatant(darkness.state, ...darkness.state.combatants as [Combatant, Combatant])).toBe(false);
    const daylight = resolveBattlefieldSpell(darkness.state, caster, SPELLS.daylight, 3, "near", () => 0)!;
    expect(daylight.state.combatants[0].concentration).toBeUndefined();
    expect(zoneDarkness(daylight.state, "middle")).toBeUndefined();
    expect(encounterIllumination(daylight.state, "far")).toBe("bright");
    const highDarkness = resolveBattlefieldSpell(daylight.state, caster, SPELLS.darkness, 4, "middle", () => 0)!;
    expect(zoneDarkness(highDarkness.state, "middle")).toBe("magical");
  });

  it("makes creatures inside Silence immune to thunder and lets Entangle persist when a target escapes", () => {
    const combat = setup();
    const silence = resolveBattlefieldSpell(combat, caster, SPELLS.silence, 2, "middle", () => 0)!;
    const enemy = silence.state.combatants[1];
    expect(isSilenced(silence.state, enemy)).toBe(true);
    expect(resolveCombatDamage(enemy, 10, false, seq(0), "thunder", silence.state).damage).toBe(0);
    const vines = resolveBattlefieldSpell(silence.state, caster, SPELLS.entangle, 1, "middle", () => 0, seq(0))!;
    expect(isSilenced(vines.state, enemy)).toBe(false);
    expect(combatConditions(vines.state.combatants[1])).toContain("restrained");
    const enemyTurn = advanceTurn(vines.state).state;
    const escaped = resolveEntangleEscape(enemyTurn, enemyTurn.combatants[1], 4, seq(0.99));
    if (!escaped.ok) throw new Error(escaped.error);
    expect(escaped.success).toBe(true);
    expect(combatConditions(escaped.state.combatants[1])).not.toContain("restrained");
    expect(isDifficultArea(escaped.state, "middle")).toBe(true);
  });

  it("outlines invisible foes and wakes a Hypnotic Pattern target on damage", () => {
    const combat = setup();
    const [hero, enemy] = combat.combatants;
    const unseen = { ...combat, combatants: [hero, { ...enemy, conditions: ["invisible"] }] };
    const fire = resolveBattlefieldSpell(unseen, caster, SPELLS.faerie_fire, 1, "middle", () => 0, seq(0))!;
    const outlined = fire.state.combatants[1];
    expect(canSeeCombatant(fire.state, hero, outlined)).toBe(true);
    expect(combatAttackMode(hero, outlined, false, false, 20, fire.state)).toBe("advantage");
    const pattern = resolveBattlefieldSpell(combat, caster, SPELLS.hypnotic_pattern, 3, "middle", () => 0, seq(0))!;
    const hypnotized = pattern.state.combatants[1];
    expect(canTakeCombatAction(hypnotized)).toBe(false);
    expect(remainingMovement(pattern.state, hypnotized)).toBe(0);
    expect(venomSleepTargets({ ...pattern.state, layout: undefined }, hero)).toContain(hypnotized);
    expect(canTakeCombatAction(resolveCombatDamage(hypnotized, 1, false, seq(0), "force", pattern.state).target)).toBe(true);
    const laughter = resolveConditionSpell(combat, hero, SPELLS.hideous_laughter, [enemy], 15, () => 0, 0, seq(0))!;
    const laughing = laughter.state.combatants[1];
    expect(combatConditions(laughing)).toEqual(expect.arrayContaining(["prone", "laughing"]));
    expect(standUp(laughter.state, laughing)).toBeNull();
    expect(combatConditions(resolveCombatDamage(laughing, 1, false, seq(0, 0.99), "force", laughter.state).target))
      .not.toContain("laughing");
  });

  it("retains the first area save and creates Entangle terrain once after the last choice", () => {
    const druid = { ...caster, className: "druid" as const };
    const ally = { ...character, id: "ally", playerId: "other" };
    const combat = startCombat({ characters: [druid, ally], monsters: [{ kind: "ogre", count: 1 }], layout, rng: seq(0.99, 0.5, 0) });
    const [source, target] = combat.combatants;
    source.concentration = { id: "old", spell: "resistance", targetId: target.id, expiresRound: 9, saveModifier: 2 };
    target.inspiration = { sides: 8, expiresRound: 71 };
    const cast = resolveBattlefieldSpell(combat, druid, SPELLS.entangle, 2, "near", () => 1, seq(0.99, 0),
      undefined, undefined, id => id === druid.id ? druid : ally)!;
    const prompt = cast.state.pendingReaction;
    if (prompt?.kind !== "save" || !prompt.inspired || !prompt.initialSpell) throw Error("Missing initial save");
    expect(prompt.initialSpell.targets[0].roll?.natural).toBe(20);
    expect(cast.state.combatants[0].concentration).toBeUndefined();
    expect(cast.state.spellAreas).toBeUndefined();
    expect(pendingInitialSave(cast.state, prompt)?.ability).toBe("str");
    expect(pendingInitialSave(cast.state, { ...prompt, initialSpell: { ...prompt.initialSpell, targets:
      prompt.initialSpell.targets.map(t => ({ ...t, roll: undefined })) } })).toBeNull();
    const final = resumeInitialSave(cast.state, ally, prompt, prompt.inspired, () => { throw Error("No replay"); });
    const concentration = final.state.combatants[0].concentration!;
    expect(final.state.spellAreas).toMatchObject([{ originId: "near", slotLevel: 2, concentrationId: concentration.id }]);
    expect(final.state.combatants[1].spellConditions).toMatchObject([{ condition: "restrained", dc: prompt.dc, concentrationId: concentration.id }]);
    expect(final.state.combatants[0].spellConditions).toBeUndefined();
  });

  it("never offers inspiration to a creature unable to see Hypnotic Pattern", () => {
    const combat = setup();
    combat.combatants[0].conditions.push("blinded");
    combat.combatants[0].inspiration = { sides: 6, expiresRound: 51 };
    const cast = resolveBattlefieldSpell(combat, caster, SPELLS.hypnotic_pattern, 3, "near", () => 0,
      () => { throw Error("No save"); }, undefined, undefined, () => caster)!;
    expect(cast.state.pendingReaction).toBeUndefined();
    expect(cast.state.combatants[0].inspiration?.sides).toBe(6);
    expect(cast.state.combatants[0].concentration).toBeUndefined();
  });

  it("resumes only the untraveled part of a readied route after a Grease save", () => {
    const combat = setup();
    combat.layout!.paths[0].feet = 10;
    combat.layout!.paths[1].feet = 10;
    combat.combatants[1].zoneId = "far";
    const state = resolveBattlefieldSpell(combat, caster, SPELLS.grease, 1, "middle", () => 0)!.state;
    const mover = state.combatants[0];
    mover.speed = 40;
    mover.inspiration = { sides: 6, expiresRound: 51 };
    mover.readiedMove = { trigger: "When the ogre moves" };
    const offer = Object.assign((s: typeof state) => s, { findHero: () => caster });
    const moved = resolveReadiedMove(state, mover, ["middle", "far"], seq(0.99), undefined, () => 0, undefined, offer);
    if (!moved.ok) throw Error(moved.error);
    const prompt = moved.state.pendingReaction;
    if (prompt?.kind !== "save" || !prompt.inspired) throw Error("Missing save");
    expect(prompt.grease).toMatchObject({ trigger: "entry", from: "near", readied: { movementSpent: 20, zoneIds: ["far"] } });
    expect(pendingGreaseSave(moved.state, prompt, caster)?.dc).toBe(prompt.dc);
    expect(moved.state.combatants[0]).toMatchObject({ reactionSpent: true, zoneId: "middle" });
    const resumed = resumeGreaseSave(moved.state, caster, prompt, prompt.inspired, () => { throw Error("Unexpected roll"); });
    expect(resumed.state.combatants[0]).toMatchObject({ reactionSpent: true, zoneId: "far" });
    expect(resumed.state.turn).toEqual(state.turn);
    expect(resumed.conditionSaves).toHaveLength(1);
    const slipped = resolveReadiedMove(state, mover, ["middle", "far"], seq(0), undefined, () => 0, undefined, offer);
    if (!slipped.ok) throw Error(slipped.error);
    const failed = slipped.state.pendingReaction;
    if (failed?.kind !== "save" || !failed.inspired) throw Error("Missing save");
    const stopped = resumeGreaseSave(slipped.state, caster, failed, failed.inspired);
    expect(stopped.state.combatants[0].conditions).toContain("prone");
    expect(stopped.state.combatants[0].zoneId).toBe("middle");
    expect(stopped.reactionLog).toContain("not enough movement");
  });

  it("makes Grease slippery on entry and end of turn, and rolls the upcast Freezing Sphere burst", () => {
    const initial = setup();
    const combat = { ...initial, combatants: [{ ...initial.combatants[0], speed: 40 }, initial.combatants[1]] };
    const grease = resolveBattlefieldSpell(combat, caster, SPELLS.grease, 1, "middle", () => 0, seq(0))!;
    expect(combatConditions(grease.state.combatants[1])).toContain("prone");
    const moved = resolvePlayerMove(grease.state, grease.state.combatants[0], "middle", seq(0), undefined, () => 0);
    if (!moved.ok) throw new Error(moved.error);
    expect(combatConditions(moved.state.combatants[0])).toContain("prone");
    const standing = { ...moved.state, combatants: [{ ...moved.state.combatants[0], conditions: [] }, moved.state.combatants[1]] };
    const ended = advanceTurn(standing, seq(0), undefined, () => 0);
    expect(ended.conditionSaves?.[0]).toMatchObject({ spell: "grease", save: { success: false } });
    const freeze = resolveSpellBurst(combat, caster, SPELLS.freezing_sphere, "middle", 7, () => 0, () => 0)!;
    expect(freeze.damage).toMatchObject({ expression: "11d6", total: 11 });
  });
});

describe("Combat utility spells", () => {
  const wizard: Character = { ...character, className: "wizard", level: 7 };
  const layout = {
    partyStart: "floor", enemyStart: "ledge",
    zones: [{ id: "floor", name: "Floor" }, { id: "ledge", name: "Ledge" }],
    paths: [{ from: "floor", to: "ledge", feet: 20, fly: true as const }],
  };
  const makeCombat = () => startCombat({
    characters: [wizard], monsters: [{ kind: "ogre", count: 1 }], layout, rng: seq(0.99, 0),
  });

  it("lets See Invisibility counter an invisible target while Darkvision supplies light-independent sight", () => {
    const combat = makeCombat();
    const [hero, enemy] = combat.combatants;
    const cast = resolveSpellGroup(combat, wizard, SPELLS.invisibility, 2, [hero.id], () => 0);
    if (!cast.ok) throw new Error(cast.error);
    const hidden = cast.state.combatants[0];
    expect(canSeeCombatant(cast.state, enemy, hidden)).toBe(false);
    expect(canSeeCombatant(cast.state, applyTimedEffect(enemy, "see_invisibility", enemy.id, 601), hidden)).toBe(true);
    expect(combatConditions(breakInvisibility(hidden))).not.toContain("invisible");
    expect(combatConditions(applySpellCondition(breakInvisibility(hidden), {
      sourceId: hero.id, spell: "greater_invisibility", condition: "invisible", concentrationId: "greater",
    }))).toContain("invisible");
    const darkLayout = { ...layout, zones: [layout.zones[0], { ...layout.zones[1], darkness: "natural" as const }] };
    const dark = { ...combat, layout: darkLayout };
    expect(canSeeCombatant(dark, hero, enemy)).toBe(false);
    expect(canSeeCombatant(dark, applyTimedEffect(hero, "darkvision", hero.id, 4801), enemy)).toBe(true);
  });

  it("gives Thieves normal climbing costs but keeps terrain and the Supreme Sneak movement limit", () => {
    const rogue = { ...character, ...createCharacterDraft({ name: "Rio", className: "rogue", ancestry: "Human", level: 9 }) };
    const path = { kind: "archetype", archetype: "thief" } as const;
    expect(chooseMartialTraining({ ...rogue, level: 2 }, path).ok).toBe(false);
    expect(chooseMartialTraining(wizard, path).ok).toBe(false);
    const trained = chooseMartialTraining(rogue, path);
    if (!trained.ok) throw Error(trained.error);
    expect(chooseMartialTraining(trained.character, path).ok).toBe(false);
    const state = startCombat({ characters: [trained.character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("rocky-escarpment"), rng: seq(0.99, 0) });
    const actor = state.combatants[0];
    actor.zoneId = "middle";
    const climb = (thiefLevel: number) => encounterDestinations(state, { ...actor, thiefLevel }).find(p => p.climb)!.moveCost;
    expect(climb(0)).toBe(40);
    expect(climb(actor.thiefLevel!)).toBe(20);
    state.layout!.paths.find(p => p.climb)!.difficult = true;
    expect(climb(3)).toBe(40);
    expect(climb(0)).toBe(60);
    state.turn = { ...combatTurn(state), movementSpent: 10, dashed: true, supremeSneak: true };
    expect(canSupremeSneak(state, actor)).toBe(true);
    expect(remainingMovement(state, actor)).toBe(5);
    expect(remainingMovement(state, actor, undefined, true)).toBe(30);
    expect(canSupremeSneak({ ...state, turn: { ...state.turn, movementSpent: 16 } }, actor)).toBe(false);
    expect(canSupremeSneak(state, { ...actor, thiefLevel: 8 })).toBe(false);
  });

  it("uses Fly for flight-only routes and Spider Climb for normal-cost climbing", () => {
    const combat = makeCombat();
    const [hero] = combat.combatants;
    expect(encounterDestinations(combat, hero)).toEqual([]);
    const cast = resolveSpellGroup(combat, wizard, SPELLS.fly, 3, [hero.id], () => 0);
    if (!cast.ok) throw new Error(cast.error);
    expect(encounterDestinations(cast.state, cast.state.combatants[0])).toMatchObject([{ flying: true, movement: 60 }]);
    const wall = { ...combat, layout: { ...layout, paths: [{ from: "floor", to: "ledge", feet: 20, climb: true as const }] } };
    const climber = applySpellCondition(hero, { sourceId: hero.id, spell: "spider_climb",
      condition: "spider climbing", concentrationId: "climb" });
    expect(encounterDestinations(wall, hero)[0].moveCost).toBe(40);
    expect(encounterDestinations(wall, climber)[0].moveCost).toBe(20);
  });

  it("raises current and maximum HP with Aid, replaces a weaker cast, and removes the bonus on expiry", () => {
    const combat = makeCombat();
    const [hero] = combat.combatants;
    const first = resolveSpellGroup(combat, wizard, SPELLS.aid, 2, [hero.id], () => 0);
    if (!first.ok) throw new Error(first.error);
    const stronger = resolveSpellGroup(first.state, wizard, SPELLS.aid, 3, [hero.id], () => 0);
    if (!stronger.ok) throw new Error(stronger.error);
    expect(stronger.state.combatants[0]).toMatchObject({ hp: hero.hp + 10, maxHp: hero.maxHp + 10 });
    const expired = reconcileSpellConditions({ ...stronger.state, round: 4801 });
    expect(expired.combatants[0]).toMatchObject({ hp: hero.hp, maxHp: hero.maxHp });
  });

  it("resists ordinary physical weapons with Stoneskin and resolves lingering acid once", () => {
    const combat = makeCombat();
    const [hero, enemy] = combat.combatants;
    const guarded = { ...hero, concentration: { id: "stone", spell: "stoneskin" as const, targetId: hero.id, expiresRound: 601, saveModifier: 0 } };
    const state = { ...combat, combatants: [guarded, { ...enemy, acidArrows: [3] }] };
    expect(resolveCombatDamage(guarded, 7, false, seq(0.99), "slashing", state, true).damage).toBe(3);
    expect(resolveCombatDamage(guarded, 7, false, seq(0.99), "slashing", state, false).damage).toBe(7);
    const before = advanceTurn(state).state;
    expect(before.combatants[1].hp).toBe(enemy.hp);
    const after = advanceTurn(before, seq(0, 0, 0));
    expect(after.acidArrow?.damage).toBe(3);
    expect(after.state.combatants[1]).toMatchObject({ hp: enemy.hp - 3, acidArrows: undefined });
  });
});

describe("Ancestry traits", () => {
  it("applies ancestry resistances and advantage only to qualifying damage and saves", () => {
    const combatant = (lineage: Character["lineage"]) =>
      startCombat({ characters: [{ ...character, lineage }], monsters: [], rng: seq(0.5) }).combatants[0];
    const dwarf = combatant({ key: "hill_dwarf" });
    const tiefling = combatant({ key: "tiefling" });
    const dragonborn = combatant({ key: "dragonborn", dragon: "blue" });
    expect(resolveCombatDamage(dwarf, 9, false, seq(), "poison").damage).toBe(4);
    expect(resolveCombatDamage(tiefling, 9, false, seq(), "fire").damage).toBe(4);
    expect(resolveCombatDamage(dragonborn, 9, false, seq(), "lightning").damage).toBe(4);
    expect(resolveCombatDamage(dragonborn, 9, false, seq(), "fire").damage).toBe(9);
    expect(combatSaveMode(dwarf, "con", "poison")).toBe("advantage");
    expect(combatSaveMode(dwarf, "con")).toBe("normal");
    expect(combatSaveMode(combatant({ key: "high_elf" }), "wis", "spell", false, "charmed")).toBe("advantage");
    const gnome = combatant({ key: "rock_gnome" });
    expect(combatSaveMode(gnome, "wis", "spell")).toBe("advantage");
    expect(combatSaveMode(gnome, "dex", "spell")).toBe("normal");
    expect(combatSaveMode(gnome, "wis")).toBe("normal");
  });

  it("grants an Intelligence cantrip to a noncaster and rerolls at most one natural one", () => {
    const elf: Character = { ...character, lineage: { key: "high_elf", cantrip: "fire_bolt" } };
    expect(characterSpells(elf)).toEqual([SPELLS.fire_bolt]);
    expect(spellAttackBonus(elf, SPELLS.fire_bolt)).toBe(1);
    expect(spellAttackBonus(elf)).toBeNull();
    expect(rollD20(0, "disadvantage", seq(0, 0, 0.8), undefined, true)).toMatchObject({ natural: 1, discarded: 17 });
    const halfling: Character = { ...character, lineage: { key: "lightfoot_halfling" }, hp: 0 };
    expect(rollDeathSave(halfling, seq(0, 0.5))).toMatchObject({ natural: 11, target: { life: { successes: 1, failures: 0 } } });
  });

  it("uses Relentless Endurance once, persists it to the sheet, and respects instant death", () => {
    const hero: Character = { ...character, lineage: { key: "half_orc" } };
    const [actor] = startCombat({ characters: [hero], monsters: [], rng: seq(0.5) }).combatants;
    const first = resolveCombatDamage(actor, hero.hp);
    expect(first).toMatchObject({ target: { hp: 1 }, relentlessEndurance: true });
    const sheet = syncHeroVitality(hero, first.target);
    expect(sheet.supplies?.relentlessEnduranceSpent).toBe(true);
    expect(resolveCombatDamage(first.target, 1).target.hp).toBe(0);
    expect(resolveCombatDamage(actor, hero.hp + hero.maxHp).target.life?.status).toBe("dead");
    expect(recoverLongRestSupplies(sheet).supplies?.relentlessEnduranceSpent).toBeUndefined();
  });

  it("requires a level 2 bard and grants one Song of Rest die per listener who heals with Hit Dice", () => {
    const bard = { ...character, className: "bard" as const, level: 3, hp: 1, maxHp: 32, abilities: { ...character.abilities, con: 10 } };
    const rest = { kind: "short-rest", revision: 0, hitDice: 2, performSong: true } as const;
    expect(useSupplies({ ...bard, level: 1 }, { ...rest, hitDice: 1 }).ok).toBe(false);
    expect(useSupplies({ ...bard, className: "fighter" }, rest).ok).toBe(false);
    expect(useSupplies(bard, rest, seq(0, 0, 0.99))).toMatchObject({ ok: true, target: { hp: 9 }, songRoll: { total: 6 } });
    expect(useSupplies(bard, { ...rest, performSong: undefined, skipSong: true }, seq(0, 0), bard))
      .toMatchObject({ ok: true, target: { hp: 3 }, songRoll: undefined });
    expect(useSupplies({ ...bard, hp: 32 }, { ...rest, hitDice: 0 }, () => { throw Error("no healing"); }))
      .toMatchObject({ ok: true, target: { hp: 32 }, songRoll: undefined });
  });

  it("uses a Dragonborn's area, element, scaling and short-rest recharge", () => {
    const hero: Character = { ...character, level: 11, lineage: { key: "dragonborn", dragon: "green" } };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0),
      layout: { partyStart: "entrance", enemyStart: "inside",
        zones: [{ id: "entrance", name: "Entrance" }, { id: "inside", name: "Inside" }],
        paths: [{ from: "entrance", to: "inside", feet: 15 }] },
    });
    const [actor] = combat.combatants;
    const breath = resolveBreathWeapon(combat, actor, hero, { zoneId: "inside" }, () => 0, seq(0, 0, 0, 0, 0.99));
    if (!breath.ok) throw new Error(breath.error);
    expect(breath).toMatchObject({ damageType: "poison", damageRoll: { rolls: [1, 1, 1, 1] },
      affected: [{ damage: 2 }], character: { supplies: { breathWeaponSpent: true } } });
    expect(resolveBreathWeapon(combat, actor, breath.character, { zoneId: "inside" }, () => 0).ok).toBe(false);
    const rested = useSupplies(breath.character, { kind: "short-rest", revision: 1, hitDice: 0 });
    expect(rested).toMatchObject({ ok: true, regainedBreathWeapon: true });
    if (rested.ok) expect(rested.target.supplies?.breathWeaponSpent).toBeUndefined();
  });
});

describe("spell learning", () => {
  it("permits one replacement per level in addition to new spells", () => {
    const initial = learnSpells({ ...character, className: "sorcerer", level: 1 }, ["shield", "magic_missile"]);
    if (!initial.ok) throw Error(initial.error);
    expect(learnSpells(initial.character, ["shield", "sleep"]).ok).toBe(false);
    const next = learnSpells({ ...initial.character, level: 2 }, ["shield", "sleep", "burning_hands"]);
    if (!next.ok) throw Error(next.error);
    expect(learnSpells(next.character, ["magic_missile", "sleep", "burning_hands"]).ok).toBe(false);
  });

  it("adds cantrips at level four without replacing earlier choices", () => {
    const first = learnSpells({ ...character, className: "wizard", level: 3 }, ["shield"], ["fire_bolt", "light", "mage_hand"]);
    if (!first.ok) throw Error(first.error);
    const more = ["fire_bolt", "light", "mage_hand", "mending"] as const;
    expect(learnSpells(first.character, ["shield"], [...more]).ok).toBe(false);
    const advanced = { ...first.character, level: 4 };
    expect(learnSpells(advanced, ["shield"], more.slice(1)).ok).toBe(false);
    expect(learnSpells(advanced, ["shield"], [...more]).ok).toBe(true);
  });

  it("retains ritual-only book spells and limits newly unlocked ranks to level-up picks", () => {
    const wizard = { ...character, className: "wizard" as const, level: 3 };
    const entry = learnSpells(wizard, ["shield"], undefined, ["alarm", "misty_step", "invisibility"]);
    if (!entry.ok) throw Error(entry.error);
    expect(characterSpells(entry.character)).not.toContain(SPELLS.alarm);
    expect(bookRituals(entry.character)).toEqual([SPELLS.alarm]);
    expect(learnSpells(entry.character, ["scorching_ray"]).ok).toBe(false);
    const source = { ...entry.character, supplies: { ...entry.character.supplies!, copper: 10000, foundSpells: ["scorching_ray" as const] } };
    const copy = useSupplies(source, { kind: "copy-spell", spell: "scorching_ray", revision: source.supplies.revision });
    if (!copy.ok) throw Error(copy.error);
    expect(learnSpells(copy.target, ["scorching_ray"]).ok).toBe(true);
    const prepared = learnSpells(entry.character, ["alarm"]);
    if (!prepared.ok) throw Error(prepared.error);
    expect(bookRituals(prepared.character)).toEqual([]);
    expect(prepared.character.supplies?.spellbook).toContain("shield");
  });
});

describe("Mystic Arcanum and Eldritch Master", () => {
  const warlock: Character = {
    ...character, className: "warlock", level: 20, slotsUsed: [0, 0, 0, 0, 4],
  };

  it("locks each arcanum independently across rests and rejects wrong classes and locked ranks", () => {
    const input = { kind: "choose-arcanum", spell: "true_seeing", revision: 0 } as const;
    expect(useSupplies({ ...warlock, level: 10 }, input).ok).toBe(false);
    expect(useSupplies(warlock, { ...input, spell: "heal" }).ok).toBe(false);
    const choice = useSupplies(warlock, input);
    if (!choice.ok) throw Error(choice.error);
    expect(characterSpells(choice.target)).not.toContain(SPELLS.circle_of_death);
    const cast = spendMysticArcanum(choice.target, SPELLS.true_seeing, 6);
    if (!cast.ok) throw Error(cast.error);
    const rested = recoverLongRestSupplies(cast.character);
    expect(mysticArcanumStatus(rested, SPELLS.true_seeing)).toBe("available");
    expect(useSupplies(rested, { ...input, revision: rested.supplies!.revision, spell: "eyebite" }).ok).toBe(false);
  });

  it("checks whether Cutting Words can be heard and preserves a later Shield choice", () => {
    const bard = { ...character, ...createCharacterDraft({ name: "Pip", ancestry: "Human", className: "bard", level: 3 }),
      id: "bard", playerId: "owner" };
    const lore = useSupplies(bard, { kind: "lore-college", revision: 0, skills: ["arcana", "history", "investigation"] });
    if (!lore.ok) throw Error(lore.error);
    const wizard = { ...character, ...createCharacterDraft({ name: "Vale", ancestry: "Human", className: "wizard", level: 3 }),
      playerId: "wizard-owner" };
    const layout = encounterLayout("open-approach");
    const combat = startCombat({ characters: [lore.target, wizard], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: seq(0.5, 0, 0.99) });
    const [attacker, bardActor, victim] = combat.combatants;
    victim.zoneId = attacker.zoneId;
    const total = victim.ac + 3;
    const pending = { kind: "cutting-words", id: "cut", attackerId: attacker.id, targetId: bardActor.id, victimId: victim.id,
      attack: { total, modifier: 6, natural: total - 6, mode: "normal", discarded: null } } as const;
    const waiting = { ...combat, pendingReaction: pending };
    const findHero = (id: string) => id === bard.id ? lore.target : wizard;
    expect(validCuttingWords(waiting, pending, findHero)).toBe(true);
    const farther = { ...waiting, layout: { ...layout, paths: layout.paths.map(path => path.to === "enemy" ? { ...path, feet: 45 } : path) } };
    expect(validCuttingWords(farther, pending, findHero)).toBe(false);
    for (const [source, condition] of [[attacker, "deafened"], [bardActor, "blinded"]] as const) {
      const next = { ...waiting, combatants: waiting.combatants.map(actor => actor.id === source.id
        ? { ...actor, conditions: [condition] } : actor) };
      expect(validCuttingWords(next, pending, findHero)).toBe(false);
    }
    const defensiveOffer = Object.assign((state: CombatState) => state, { findHero });
    const result = respondCuttingWords(waiting, lore.target, true, seq(0), undefined, undefined, () => "shield", defensiveOffer);
    expect(result?.updatedBard?.supplies?.inspirationSpent).toBe(1);
    expect(result?.result.state.pendingShield).toMatchObject({ targetId: wizard.id,
      attack: { natural: pending.attack.natural, total: total - 1 } });
    expect(result?.result.state.combatants.find(actor => actor.id === bard.id)?.reactionSpent).toBe(true);
  });

  it("keeps Pact of the Tome choices separate from class and ancestry cantrips", () => {
    const draft = createCharacterDraft({ name: "Vale", ancestry: "High Elf", className: "warlock", level: 3,
      lineage: { key: "high_elf", cantrip: "ray_of_frost" } });
    const hero: Character = { ...character, ...draft, cantrips: ["poison_spray", "mage_hand"],
      abilities: { ...draft.abilities, cha: 16, int: 12 } };
    const choose = { kind: "pact-tome", revision: 0 } as const;
    expect(useSupplies({ ...hero, level: 2 }, { ...choose, cantrips: ["guidance", "fire_bolt", "druidcraft"] }).ok).toBe(false);
    for (const key of ["mage_hand", "ray_of_frost", "fire_bolt", "shatter", "toll_the_dead"] as const) {
      expect(useSupplies(hero, { ...choose, cantrips: [key, "guidance", "fire_bolt"] }).ok).toBe(false);
    }
    const result = useSupplies(hero, { ...choose, cantrips: ["eldritch_blast", "guidance", "fire_bolt"] });
    if (!result.ok) throw Error(result.error);
    const trained = result.target;
    expect(trained.cantrips).toEqual(hero.cantrips);
    expect(characterSpells(trained).filter(spell => spell.level === 0).map(spell => spell.key))
      .toEqual(expect.arrayContaining(["ray_of_frost", "poison_spray", "mage_hand", "eldritch_blast", "guidance", "fire_bolt"]));
    expect(spellAttackBonus(trained, SPELLS.fire_bolt)).toBe(5);
    expect(spellAttackBonus(trained, SPELLS.ray_of_frost)).toBe(3);
    const invocation = useSupplies(trained, { kind: "invocation", revision: 1, invocation: "agonizing_blast" });
    if (!invocation.ok) throw Error(invocation.error);
    expect(learnSpells(invocation.target, ["shatter"], hero.cantrips).ok).toBe(true);
    expect(learnSpells(invocation.target, ["shatter"], ["mage_hand", "eldritch_blast"]).ok).toBe(false);
  });

  it("grants only missing social skills and allows one invocation replacement after leveling", () => {
    const hero = { ...character, ...createCharacterDraft({ name: "Vale", className: "warlock", ancestry: "Human", level: 2 }) };
    const learn = { kind: "invocation", revision: 0, invocation: "beguiling_influence" } as const;
    expect(useSupplies({ ...hero, level: 1 }, learn).ok).toBe(false);
    expect(useSupplies({ ...hero, className: "bard" }, learn).ok).toBe(false);
    const social = useSupplies(hero, learn);
    if (!social.ok) throw Error(social.error);
    expect(skillCheckModifier(social.target, "persuasion")).toBe(skillCheckModifier(hero, "persuasion") + 2);
    expect(skillCheckModifier(social.target, "deception")).toBe(skillCheckModifier(hero, "deception"));
    const swap = { ...learn, revision: 1, invocation: "agonizing_blast", replace: "beguiling_influence" } as const;
    expect(useSupplies(social.target, swap).ok).toBe(false);
    const changed = useSupplies({ ...social.target, level: 3 }, swap);
    if (!changed.ok) throw Error(changed.error);
    expect(changed.target.skills).toEqual(hero.skills);
    expect(useSupplies(changed.target, { ...learn, revision: 2, replace: "agonizing_blast" }).ok).toBe(false);
    expect(learnSpells(changed.target, ["hellish_rebuke"], ["poison_spray"]).ok).toBe(false);
    expect(useSupplies({ ...hero, cantrips: ["poison_spray"] }, { ...learn, invocation: "eldritch_spear" }).ok).toBe(false);
  });

  it("extends only the trained caster's blast and adds Charisma once even on critical hits", () => {
    const hero = { ...character, ...createCharacterDraft({ name: "Vale", className: "warlock", ancestry: "Human", level: 3 }) };
    hero.abilities.cha = 16;
    const first = useSupplies(hero, { kind: "invocation", revision: 0, invocation: "agonizing_blast" });
    if (!first.ok) throw Error(first.error);
    const second = useSupplies(first.target, { kind: "invocation", revision: 1, invocation: "eldritch_spear" });
    if (!second.ok) throw Error(second.error);
    const social = { kind: "invocation", revision: 2, invocation: "beguiling_influence" } as const;
    expect(useSupplies(second.target, social).ok).toBe(false);
    expect(useSupplies({ ...second.target, level: 5 }, social).ok).toBe(true);
    const layout = encounterLayout("open-approach");
    const cast = (caster: Character, feet: number) => {
      const combat = startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0),
        layout: { ...layout, paths: layout.paths.map(path => path.to === "enemy" ? { ...path, feet: feet - 20 } : path) } });
      return resolveSpellGroup(combat, caster, SPELLS.eldritch_blast, 0, [combat.combatants[1].id], () => 0, false, seq(0.99, 0, 0));
    };
    expect(cast(first.target, 125).ok).toBe(false);
    expect(cast(second.target, 300)).toMatchObject({ ok: true, targets: [{ damage: 5, attack: { critical: true } }] });
    expect(cast(second.target, 305).ok).toBe(false);
    expect(SPELLS.eldritch_blast).toMatchObject({ range: "120 feet", damage: "1d10" });
  });

  it("applies Fiend spells, resistance and nonstacking temporary HP across encounters", () => {
    const patron = useSupplies(warlock, { kind: "fiend-patron", revision: 0 });
    if (!patron.ok) throw Error(patron.error);
    expect(prepareSpells(patron.target, ["fireball"]).ok).toBe(true);
    const resist = useSupplies(patron.target, { kind: "fiend-resistance", revision: 1, damageType: "fire" });
    if (!resist.ok) throw Error(resist.error);
    const hero = resist.target;
    const before = startCombat({ characters: [hero], monsters: [{ kind: "goblin", count: 1 }], rng: seq(.99, 0) });
    const [actor, foe] = before.combatants;
    expect(resolveCombatDamage(actor, 5, false, seq(0), "fire").target.hp).toBe(actor.hp - 2);
    expect(resolveCombatDamage(actor, 5, false, seq(0), "fire", before, false).target.hp).toBe(actor.hp - 5);
    const after = { ...before, combatants: [actor, { ...foe, hp: 0 }] };
    expect(darkOnesBlessing(after, after, hero)).toBe(after);
    const blessed = darkOnesBlessing(before, after, hero).combatants[0];
    const sheet = syncHeroVitality(hero, blessed);
    const wounded = damageHero(sheet, 3);
    expect(wounded.hp).toBe(hero.hp);
    expect(wounded.supplies?.fiendHp).toBe(blessed.temporaryHp!.amount - 3);
    expect(recoverLongRestSupplies(wounded).supplies?.fiendHp).toBeUndefined();
  });

  it("grants one arcanum at each threshold and never treats it as a Pact Magic slot", () => {
    expect([10, 11, 13, 15, 17].map((level) => mysticArcanumSpells({ className: "warlock", level }).length)).toEqual([0, 1, 2, 3, 4]);
    const finger = SPELLS.finger_of_death;
    expect(characterSpells(warlock)).toContain(finger);
    expect(preparableSpellsFor("warlock", 20)).not.toContain(finger);
    expect(combatSpellSlotLevels(warlock, finger)).toEqual([7]);
    expect(spendSpellSlot(warlock, 7).ok).toBe(false);
    expect(spendMysticArcanum(warlock, finger, 8).ok).toBe(false);
    const spent = spendMysticArcanum(warlock, finger, 7);
    if (!spent.ok) throw new Error(spent.error);
    expect(spent.character.slotsUsed).toEqual(warlock.slotsUsed);
    expect(combatSpellSlotLevels(spent.character, finger)).toEqual([]);
    expect(mysticArcanumStatus(spent.character, SPELLS.circle_of_death)).toBe("available");
  });

  it("keeps arcanum spent after either form of Pact Magic recovery and resets both features on a long rest", () => {
    const spell = SPELLS.power_word_stun;
    const spent = spendMysticArcanum(warlock, spell, 8);
    if (!spent.ok) throw new Error(spent.error);
    const revision = spent.character.supplies!.revision;
    const short = useSupplies(spent.character, { kind: "short-rest", hitDice: 0, revision });
    expect(short).toMatchObject({ ok: true, target: { slotsUsed: [], supplies: { arcanumSpent: [8] } } });
    const recovered = useSupplies(spent.character, { kind: "eldritch-master", revision });
    if (!recovered.ok) throw new Error(recovered.error);
    expect(recovered.target).toMatchObject({ slotsUsed: [], supplies: { eldritchMasterSpent: true, arcanumSpent: [8] } });
    expect(useSupplies({ ...recovered.target, slotsUsed: [0, 0, 0, 0, 1] }, { kind: "eldritch-master", revision: revision + 1 }).ok).toBe(false);
    const rested = recoverLongRestSupplies(restoreSpellSlots(recovered.target));
    expect(mysticArcanumStatus(rested, spell)).toBe("available");
    expect(rested.supplies?.eldritchMasterSpent).toBe(false);
  });
});

describe("Aura of Protection", () => {
  const paladin: Character = { ...character, id: "paladin", className: "paladin", level: 18, abilities: { ...character.abilities, cha: 18 } };
  const layout = {
    partyStart: "near", enemyStart: "far",
    zones: [{ id: "near", name: "Near" }, { id: "far", name: "Far" }],
    paths: [{ from: "near", to: "far", feet: 25 }],
  };

  it("changes radius at level 18, only uses the strongest aura, and requires a conscious paladin", () => {
    const weaker = { ...paladin, id: "other-paladin", level: 6, abilities: { ...paladin.abilities, cha: 8 } };
    expect(protectionAuraFor({ ...paladin, level: 17 })?.radius).toBe(10);
    const state = startCombat({ characters: [paladin, character, weaker], monsters: [], layout, rng: seq(0.99, 0.7, 0) });
    const [source, target, second] = state.combatants;
    expect(auraOfProtectionBonus(state, target)).toBe(4);
    expect(auraOfProtectionBonus(state, source)).toBe(4);
    expect(auraOfProtectionBonus(state, { ...target, zoneId: "far" })).toBe(4);
    const unconscious = { ...state, combatants: [{ ...source, conditions: ["unconscious"] }, target, second] };
    expect(auraOfProtectionBonus(unconscious, target)).toBe(1);
    expect(auraOfProtectionBonus(unconscious, { ...target, zoneId: "far" })).toBe(0);
  });

  it("tracks hidden presences without sight, respects total cover and ends Divine Sense after the next turn", () => {
    const state = startCombat({ characters: [paladin], layout, monsters: [{ kind: "imp", count: 1 }, { kind: "ogre", count: 1 }],
      rng: seq(0.99, 0.5, 0) });
    const activated = activatePaladinAura(state, paladin, "divine-sense");
    if (!activated.ok) throw Error(activated.error);
    const [source, imp] = activated.state.combatants;
    imp.conditions = ["invisible"];
    imp.hiding = { stealth: 23, from: [source.id] };
    expect(canSeeCombatant(activated.state, source, imp)).toBe(false);
    expect(divineSenseReadings(activated.state, source.id)).toEqual([{ type: "fiend", zoneId: "far" }]);
    expect(divineSenseRemaining(activated.character)).toBe(4);
    expect(divineSenseRemaining(recoverLongRestSupplies(activated.character))).toBe(5);
    const blocked = { ...activated.state, layout: { ...layout, paths: [{ ...layout.paths[0], blocksLineOfEffect: true }] } };
    expect(divineSenseReadings(blocked, source.id)).toEqual([]);
    const distant = { ...activated.state, layout: { ...layout, paths: [{ ...layout.paths[0], feet: 65 }] } };
    expect(divineSenseReadings(distant, source.id)).toEqual([]);
    let next: CombatState = activated.state;
    for (let i = 0; i < 3; i++) next = advanceTurn(next).state;
    expect(next.round).toBe(2);
    expect(divineSenseReadings(next, source.id)).toHaveLength(1);
    expect(divineSenseReadings(advanceTurn(next).state, source.id)).toBeUndefined();
  });

  it("applies Holy Nimbus sunlight and start-of-turn radiant damage and distinguishes spells from other effects", () => {
    const hero: Character = { ...paladin, level: 20, martialTraining: { styles: [], archetype: "devotion" } };
    const state = startCombat({ characters: [hero], layout, monsters: [{ kind: "skeleton", count: 1 }, { kind: "ogre", count: 1 }],
      rng: seq(0.99, 0.5, 0) });
    expect(activatePaladinAura(state, { ...hero, level: 19 }, "holy-nimbus").ok).toBe(false);
    expect(activatePaladinAura(state, { ...hero, martialTraining: undefined }, "holy-nimbus").ok).toBe(false);
    const activated = activatePaladinAura(state, hero, "holy-nimbus");
    if (!activated.ok) throw Error(activated.error);
    const [source, skeleton, ogre] = activated.state.combatants;
    expect(encounterIllumination(activated.state, "far")).toBe("bright");
    expect(suffersSunlightSensitivity(activated.state, { ...skeleton, monsterKind: "vampire_spawn" })).toBe(true);
    expect(damageSaveMode(source, "dex", "fire", true, false, skeleton)).toBe("advantage");
    expect(damageSaveMode(source, "dex", "fire", true, true, skeleton)).toBe("normal");
    expect(damageSaveMode(source, "dex", "fire", true, false, ogre)).toBe("normal");
    expect(damageSaveMode(source, "dex", "fire", true)).toBe("normal");
    const cast = resolveConditionSpell(activated.state, skeleton, SPELLS.hold_person, [source], 16, () => 0, 0, seq(0, 0.99))!;
    expect(cast.targets[0].save?.mode).toBe("advantage");
    const first = advanceTurn(activated.state);
    expect(first.state.combatants[1].hp).toBe(skeleton.hp - 10);
    expect(first.areaEvents?.[0]).toMatchObject({ spell: "holy_nimbus", damage: 10 });
    const far = { ...first.state, layout: { ...layout, paths: [{ ...layout.paths[0], feet: 35 }] } };
    expect(encounterIllumination(far, "far")).toBe("dim");
    const second = advanceTurn(far);
    expect(second.state.combatants[2].hp).toBe(ogre.hp);
    const expired = advanceTurn({ ...second.state, round: 10 }).state;
    expect(expired.combatants[0].holyNimbusExpiresRound).toBeUndefined();
    expect(activatePaladinAura(expired, activated.character, "holy-nimbus").ok).toBe(false);
    expect(activatePaladinAura(expired, recoverLongRestSupplies(activated.character), "holy-nimbus").ok).toBe(true);
  });

  it("grants the Devotion oath once and keeps each unlocked pair outside the daily preparation limit", () => {
    const oath = { kind: "archetype", archetype: "devotion" } as const;
    expect(chooseMartialTraining({ ...paladin, level: 2 }, oath).ok).toBe(false);
    expect(chooseMartialTraining({ ...character, level: 3 }, oath).ok).toBe(false);
    const trained = chooseMartialTraining({ ...paladin, level: 3, preparedSpells: ["protection_from_evil_and_good", "bless"] }, oath);
    if (!trained.ok) throw Error(trained.error);
    expect(chooseMartialTraining(trained.character, oath).ok).toBe(false);
    expect(trained.character.preparedSpells).toEqual(["bless"]);
    for (const [level, count] of [[3, 2], [4, 2], [5, 4], [9, 6], [13, 8], [17, 10]]) {
      const hero = { ...trained.character, level };
      const spells = domainSpellsFor(hero);
      expect(spells).toHaveLength(count);
      const prepared = prepareSpells(hero, ["bless", ...spells.map(spell => spell.key)]);
      if (!prepared.ok) throw Error(prepared.error);
      expect(prepared.character.preparedSpells).toEqual(["bless"]);
      expect(characterSpells(prepared.character).map(spell => spell.key)).toEqual(["bless", ...spells.map(spell => spell.key)]);
    }
  });

  it("shares the Devotion channel between Sacred Weapon and Turn the Unholy without granting Destroy Undead", () => {
    const hero: Character = { ...paladin, martialTraining: { styles: [], archetype: "devotion" } };
    const state = startCombat({ characters: [hero], layout, monsters: [
      { kind: "skeleton", count: 1 }, { kind: "imp", count: 1 }, { kind: "ogre", count: 1 },
    ], rng: seq(0.99, 0, 0, 0) });
    expect(resolveTurnUndead(state, hero).ok).toBe(false);
    expect(resolveSacredWeapon(state, hero, true).ok).toBe(false);
    const sacred = resolveSacredWeapon(state, hero, false);
    if (!sacred.ok) throw Error(sacred.error);
    const actor = sacred.state.combatants[0];
    const base = characterWeapon(hero);
    expect(characterWeapon(hero, actor)).toMatchObject({ magical: true, attackBonus: base.attackBonus + 4, modifier: base.modifier });
    expect(characterWeapon(hero, actor, true).magical).toBe(false);
    expect(characterWeapon(hero, { ...actor, antimagicSuppressed: true }).attackBonus).toBe(base.attackBonus);
    expect(encounterIllumination(sacred.state, "near")).toBe("bright");
    expect(encounterIllumination(sacred.state, "far")).toBe("dim");
    expect(resolveTurnUnholy(state, sacred.character).ok).toBe(false);
    if (!sacred.character.supplies) throw Error("Expected Channel Divinity expenditure");
    const rested = useSupplies(sacred.character, { kind: "short-rest", hitDice: 0, revision: sacred.character.supplies.revision });
    if (!rested.ok) throw Error(rested.error);
    const turned = resolveTurnUnholy(state, rested.target, seq(0, 0, 0));
    if (!turned.ok) throw Error(turned.error);
    expect(turned.targets).toHaveLength(2);
    expect(turned.targets.every(target => !target.success && !target.destroyed)).toBe(true);
    expect(turned.state.combatants.filter(actor => actor.turnedUndead).map(actor => actor.monsterKind).sort()).toEqual(["imp", "skeleton"]);
    expect(turned.character.supplies.channelDivinitySpent).toBe(1);
  });

  it("suppresses charm only inside Aura of Devotion and applies Purity of Spirit against undead", () => {
    for (const level of [6, 7, 15, 18]) {
      const hero: Character = { ...paladin, level, martialTraining: { styles: [], archetype: "devotion" } };
      const state = startCombat({ characters: [hero, character], monsters: [{ kind: "skeleton", count: 1 }],
        layout, rng: seq(0.99, 0.5, 0) });
      const [source, ally, undead] = state.combatants;
      expect(combatAttackMode(undead, source, false, false, 25, state)).toBe(level >= 15 ? "disadvantage" : "normal");
      const cast = resolveConditionSpell(state, undead, SPELLS.hypnotic_pattern, [ally], 20, () => 0, 0, seq(0))!;
      expect(combatConditions(cast.state.combatants[1]).includes("hypnotized")).toBe(level < 7);
      ally.conditions.push("charmed");
      const near = reconcileSpellConditions(state);
      expect(combatConditions(near.combatants[1]).includes("charmed")).toBe(level < 7);
      const far = reconcileSpellConditions({ ...near, combatants: [source, { ...near.combatants[1], zoneId: "far" }, undead] });
      expect(combatConditions(far.combatants[1]).includes("charmed")).toBe(level < 18);
    }
  });

  it("checks Aura of Courage at the time of the effect and suppresses rather than deletes existing fear", () => {
    for (const level of [9, 10, 18]) {
      const state = startCombat({ characters: [{ ...paladin, level }, character], monsters: [{ kind: "ogre", count: 1 }],
        layout, rng: seq(0.99, 0.5, 0) });
      const [source, target, enemy] = state.combatants;
      expect(hasAuraOfCourage(state, source)).toBe(level >= 10);
      expect(hasAuraOfCourage(state, target)).toBe(level >= 10);
      expect(hasAuraOfCourage(state, { ...target, zoneId: "far" })).toBe(level >= 18);
      const cast = resolveConditionSpell(state, enemy, SPELLS.fear, [target], 18, () => 0, 0, seq(0))!;
      expect(cast.state.combatants[1].spellConditions?.some(entry => entry.spell === "fear") ?? false).toBe(level < 10);
      target.conditions.push("frightened");
      expect(combatConditions(target, state).includes("frightened")).toBe(level < 10);
      source.conditions.push("blink ethereal");
      expect(combatConditions(target, state)).toContain("frightened");
      expect(auraOfProtectionBonus(state, target)).toBe(0);
      source.conditions = ["unconscious"];
      expect(combatConditions(target, state)).toContain("frightened");
    }
  });

  it("ends only the chosen spell with Cleansing Touch, respects range and recovers on a long rest", () => {
    const hero = { ...paladin, level: 14, abilities: { ...paladin.abilities, cha: 8 } };
    const state = startCombat({ characters: [hero, character], monsters: [{ kind: "ogre", count: 1 }],
      layout, rng: seq(0.99, 0.5, 0) });
    const [source, target] = state.combatants;
    source.deathWardExpiresRound = 100;
    source.timedEffects = [{ spell: "longstrider", sourceId: target.id, expiresRound: 80 }];
    const choice = cleansingTouchOptions(state, source, source).find(option => option.effect === "longstrider")!;
    expect(prepareCleansingTouch(state, { ...hero, level: 13 }, choice).ok).toBe(false);
    expect(prepareCleansingTouch(state, hero, { ...choice, effect: "death_ward" }).ok).toBe(false);
    const result = prepareCleansingTouch(state, hero, choice);
    if (!result.ok) throw Error(result.error);
    const applied = result.apply();
    expect(applied.state.combatants[0].timedEffects).toBeUndefined();
    expect(applied.state.combatants[0].deathWardExpiresRound).toBe(100);
    expect(applied.state.turn?.action).toBe("other");
    expect(cleansingTouchRemaining(applied.caster)).toBe(0);
    expect(cleansingTouchRemaining(recoverLongRestSupplies(applied.caster))).toBe(1);
    target.deathWardExpiresRound = 80;
    target.zoneId = "far";
    expect(cleansingTouchOptions(state, source, target)).toEqual([]);
  });

  it("keeps death save faces, aura and exhaustion through the inspiration decision", () => {
    const state = startCombat({ characters: [character, paladin], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0.3, 0) });
    const actor = state.combatants[0];
    actor.hp = 0;
    actor.exhaustion = 3;
    actor.inspiration = { sides: 12, expiresRound: 2 };
    const held = offerDeathSaveInspiration(state, seq(0.15, 0.9))!.state;
    expect(held.pendingReaction).toMatchObject({ roll: { natural: 4, discarded: 19, mode: "disadvantage", total: 8 }, auraBonus: 4 });
    expect(offerDeathSaveInspiration(held)).toBeNull();
    expect(resolveCombatDeathSave(held)).toBeNull();
    const saved = resolveCombatDeathSave(held, seq(0.99), undefined, true)!;
    expect(saved.roll).toMatchObject({ natural: 4, total: 20 });
    expect(saved.target.life).toMatchObject({ successes: 1 });
    expect(saved.target.inspiration).toBeUndefined();
    expect(saved.state.turnIndex).toBe(1);
    const one = offerDeathSaveInspiration(state, seq(0, 0.9))!.state;
    expect(resolveCombatDeathSave(one, seq(0.99), undefined, true)?.target.life).toMatchObject({ failures: 2 });
    const twenty = offerDeathSaveInspiration(state, seq(0.99, 0.99))!.state;
    const awake = resolveCombatDeathSave(twenty, () => { throw Error("Unexpected reroll"); }, undefined, false)!;
    expect(awake.target).toMatchObject({ hp: 1, inspiration: actor.inspiration });
    expect(awake.state.turnIndex).toBe(0);
    actor.inspiration.expiresRound = state.round;
    expect(offerDeathSaveInspiration(state)).toBeNull();
  });

  it("applies to death and concentration saves at the time of the roll", () => {
    const state = startCombat({ characters: [character, paladin], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0.3, 0) });
    const [target, source, enemy] = state.combatants;
    const downed = { ...target, hp: 0 };
    const downedState = { ...state, combatants: [downed, source, enemy] };
    expect(resolveCombatDeathSave(downedState, seq(0.25))).toMatchObject({
      natural: 6, auraBonus: 4, target: { life: { status: "dying", successes: 1 } },
    });
    expect(resolveCombatDeathSave(downedState, seq(0))?.target.life).toMatchObject({ failures: 2 });
    const concentrating: Combatant = { ...target,
      concentration: { id: "cast", spell: "shield_of_faith", targetId: target.id, expiresRound: 3, saveModifier: 1 } };
    expect(resolveCombatDamage(concentrating, 2, false, seq(0.25), "fire", state).concentration?.ended).toBe(false);
    expect(resolveCombatDamage(concentrating, 2, false, seq(0.25), "fire", {
      ...state, combatants: [target, { ...source, hp: 0 }, enemy],
    }).concentration?.ended).toBe(true);
  });
});

describe("Initiative resource recovery", () => {
  it("counts split-party rounds before a late arrival and never renews an expired or spent die", () => {
    const hero: Character = { ...character, supplies: { revision: 1, healingPotions: 0, hitDiceSpent: 0,
      carriedInspiration: { sides: 10, rounds: 27, minute: 90 } } };
    const state = { ...startCombat({ characters: [], monsters: [{ kind: "wolf", count: 1 }], rng: seq(0) }), round: 7 };
    expect(inspirationAtMinute(hero, 93)).toBeUndefined();
    expect(carryInspiration(hero, state, 92).supplies?.carriedInspiration).toEqual({ sides: 10, minute: 92, rounds: 1 });
    const joined = joinCombat(state, hero, seq(0), 92);
    const actor = joined.combatants.find(entry => entry.id === hero.id)!;
    expect(actor.inspiration).toEqual({ sides: 10, expiresRound: 8 });
    expect(recoverOnInitiative(hero)?.character.supplies?.carriedInspiration).toBeUndefined();
    expect(carryInspiration(hero, { ...joined, round: 8 }, 92).supplies?.carriedInspiration).toBeUndefined();
    actor.inspiration = undefined;
    expect(carryInspiration(hero, joined, 92).supplies?.carriedInspiration).toBeUndefined();
  });

  it("restores four ki only for a level-20 monk who rolls initiative without any ki", () => {
    const supplies = { revision: 2, healingPotions: 0, hitDiceSpent: 0, secondWindSpent: false, kiSpent: 20 };
    const monk: Character = { ...character, className: "monk", level: 20, supplies };
    const recovery = recoverOnInitiative(monk);
    expect(recovery?.character.supplies).toEqual({ ...supplies, revision: 3, kiSpent: 16 });
    expect(recoverOnInitiative(recovery!.character)).toBeNull();
    expect(recoverOnInitiative({ ...monk, level: 19 })).toBeNull();
    expect(recoverOnInitiative({ ...monk, hp: 0, life: { status: "dead" } })).toBeNull();
  });

  it("restores one use only when a level-20 bard has spent all inspiration", () => {
    const supplies = { revision: 5, healingPotions: 1, hitDiceSpent: 2, secondWindSpent: false, inspirationSpent: 4 };
    const bard: Character = { ...character, className: "bard", level: 20, abilities: { ...character.abilities, cha: 18 }, supplies };
    expect(recoverOnInitiative(bard)?.character.supplies).toEqual({ ...supplies, revision: 6, inspirationSpent: 3 });
    expect(recoverOnInitiative({ ...bard, supplies: { ...supplies, inspirationSpent: 3 } })).toBeNull();
  });
});

describe("Land's Stride and Feral Senses", () => {
  const ranger: Character = { ...character, className: "ranger", level: 18 };
  const layout = {
    partyStart: "trail", enemyStart: "brush",
    zones: [{ id: "trail", name: "Trail" }, { id: "brush", name: "Brush" }, { id: "far", name: "Far" }],
    paths: [{ from: "trail", to: "brush", feet: 15, difficult: true }, { from: "brush", to: "far", feet: 20 }],
  };

  it("ignores nonmagical difficult terrain from level 8 and retains other movement costs", () => {
    const combat = startCombat({ characters: [ranger], monsters: [], layout, rng: seq(0) });
    const [actor] = combat.combatants;
    const beforeStride = startCombat({ characters: [{ ...ranger, level: 7 }], monsters: [], layout, rng: seq(0) });
    expect(encounterDestinations(beforeStride, beforeStride.combatants[0])[0].moveCost).toBe(30);
    expect(encounterDestinations(combat, actor)[0].moveCost).toBe(15);
    expect(encounterDestinations(combat, { ...actor, conditions: ["prone"] })[0].moveCost).toBe(30);
    const frozen = { ...combat, difficultAreas: [{ sourceId: actor.id, zoneIds: ["brush"], expiresRound: combat.round + 1 }] };
    expect(encounterDestinations(frozen, actor)[0].moveCost).toBe(30);
  });

  it("locates nearby invisible creatures and removes only the unseen-target attack penalty", () => {
    const combat = startCombat({ characters: [ranger], monsters: [{ kind: "ogre", count: 1 }], layout, rng: seq(0.99, 0) });
    const [actor, ogre] = combat.combatants;
    const enemy = { ...ogre, conditions: ["invisible"] };
    expect(canSenseInvisibleCreature(combat, actor, enemy)).toBe(true);
    expect(canSenseInvisibleCreature(combat, actor, { ...enemy, zoneId: "far" })).toBe(false);
    expect(canSenseInvisibleCreature(combat, { ...actor, conditions: ["deafened"] }, enemy)).toBe(false);
    const hidden = { ...enemy, hiding: { stealth: 20, from: [actor.id] } };
    expect(canSenseInvisibleCreature(combat, actor, hidden)).toBe(false);
    expect(canTargetCombatant(combat, actor, hidden)).toBe(false);
    expect(canSeeCombatant(combat, actor, enemy)).toBe(false);
    expect(canTargetCombatant(combat, actor, enemy, SPELLS.magic_missile)).toBe(false);
    expect(combatAttackMode({ ...actor, feralSenses: false }, enemy, false, false, 15, combat)).toBe("disadvantage");
    expect(combatAttackMode(actor, enemy, false, false, 15, combat)).toBe("normal");
    expect(combatAttackMode(actor, enemy, false, true, 15, combat)).toBe("disadvantage");
  });
});

describe("Purity of Body and Empty Body", () => {
  it("prevents poison damage and venom from a quasit without preventing the claw damage", () => {
    const run = (level: number) => {
      const monk: Character = { ...character, className: "monk", level };
      const combat = startCombat({ characters: [monk], monsters: [{ kind: "quasit", count: 1 }], rng: seq(0, 0.99) });
      return resolveMonsterTurn(combat, seq(0.8, 0, 0, 0, 0))!;
    };
    const vulnerable = run(9);
    expect(vulnerable.action?.poison?.damage).toBe(2);
    expect(combatConditions(vulnerable.state.combatants[1])).toContain("poisoned");
    const immune = run(10);
    expect(immune.action?.damage).toBe(4);
    expect(immune.action?.poison).toBeUndefined();
    expect(immune.state.combatants[1].repeatingPoison).toBeUndefined();
    expect(resolveCombatDamage(immune.state.combatants[1], 30, false, seq(), "poison").damage).toBe(0);
  });

  it("lets Empty Body resist non-force damage, and expires it at the start of the monk's turn", () => {
    const monk: Character = { ...character, className: "monk", level: 18 };
    const combat = startCombat({ characters: [monk], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const [hero, enemy] = combat.combatants;
    const hidden = { ...hero, emptyBodyExpiresRound: combat.round + 1 };
    const active = { ...combat, combatants: [hidden, enemy] };
    expect(canSeeCombatant(active, enemy, hidden)).toBe(false);
    expect(combatAttackMode(hidden, enemy, false, false, 5, active)).toBe("advantage");
    expect(resolveCombatDamage(hidden, 9, false, seq(), "fire").damage).toBe(4);
    expect(resolveCombatDamage(hidden, 9, false, seq(), "force").damage).toBe(9);

    const enemyTurn = advanceTurn(active).state;
    expect(combatConditions(enemyTurn.combatants[0])).toContain("invisible");
    const monkTurn = advanceTurn(enemyTurn).state;
    expect(monkTurn.combatants[0].emptyBodyExpiresRound).toBeUndefined();
    expect(combatConditions(monkTurn.combatants[0])).not.toContain("invisible");
  });
});

describe("High-level rogue defenses", () => {
  it("pinpoints hidden ground targets through a bank without granting sight or bypassing cover", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "ankheg", count: 1 }], rng: seq(.99, 0),
      layout: { partyStart: "a", enemyStart: "b", zones: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
        paths: [{ from: "a", to: "b", feet: 60, burrow: true }] } });
    const [hero, observer] = combat.combatants;
    const hidden = { ...hero, hiding: { from: [observer.id], stealth: 20 } };
    expect(canLocateCombatant(combat, observer, hidden)).toBe(true);
    expect(canSeeCombatant(combat, observer, hidden)).toBe(false);
    expect(canTargetCombatant(combat, observer, hidden)).toBe(false);
    expect(canLocateCombatant(combat, observer, { ...hidden, conditions: ["flying"] })).toBe(false);
  });
  const rogue: Character = { ...character, className: "rogue", level: 18, proficiencyBonus: 6 };

  it("locates hidden or invisible foes within 10 feet without granting sight", () => {
    const combat = startCombat({
      characters: [rogue], monsters: [{ kind: "goblin", count: 1 }], rng: seq(0.99, 0),
      layout: {
        partyStart: "near", enemyStart: "foe",
        zones: [{ id: "near", name: "Near" }, { id: "foe", name: "Foe" }, { id: "far", name: "Far" }],
        paths: [{ from: "near", to: "foe", feet: 10 }, { from: "near", to: "far", feet: 15 }],
      },
    });
    const [observer, goblin] = combat.combatants;
    const hidden = { ...goblin, hiding: { from: [observer.id], stealth: 20 } };
    expect(canUseBlindsense(combat, observer, hidden)).toBe(true);
    expect(canTargetCombatant(combat, observer, hidden)).toBe(true);
    expect(canSeeCombatant(combat, observer, hidden)).toBe(false);
    expect(canTargetCombatant(combat, observer, hidden, SPELLS.magic_missile)).toBe(false);
    expect(combatAttackMode(observer, hidden, false, false, 10, combat)).toBe("disadvantage");
    expect(canUseBlindsense(combat, observer, { ...goblin, conditions: ["invisible"] })).toBe(true);
    expect(canUseBlindsense(combat, observer, { ...hidden, zoneId: "far" })).toBe(false);
    expect(canUseBlindsense(combat, { ...observer, conditions: ["deafened"] }, hidden)).toBe(false);
  });

  it("adds Wisdom save proficiency at 15 and prevents attack advantage at 18 unless incapacitated", () => {
    expect(savingThrowModifier({ ...rogue, level: 14 }, "wis")).toBe(1);
    expect(savingThrowModifier({ ...rogue, level: 15 }, "wis")).toBe(7);
    expect(savingThrowModifier(rogue, "cha")).toBe(0);

    const combat = startCombat({ characters: [rogue], monsters: [{ kind: "goblin", count: 1 }], rng: seq(0.99, 0) });
    const [target, attacker] = combat.combatants;
    expect(combatAttackMode(attacker, { ...target, elusive: false }, true)).toBe("advantage");
    expect(combatAttackMode(attacker, target, true)).toBe("normal");
    expect(combatAttackMode(attacker, target, true, true)).toBe("disadvantage");
    expect(combatAttackMode(attacker, { ...target, conditions: ["stunned"] })).toBe("advantage");
  });
});

describe("high-level barbarian progression", () => {
  const input = { name: "Bri", ancestry: "Human", className: "barbarian" as const };
  const berserker: Character = { ...character, ...createCharacterDraft({ ...input, level: 10 }),
    martialTraining: { archetype: "berserker", styles: [] } };
  const intimidate = (kind: "ogre" | "adult_white_dragon" = "ogre") => startCombat({
    characters: [berserker], monsters: [{ kind, count: 1 }], rng: seq(0.99, 0.99, 0),
    layout: { partyStart: "gate", enemyStart: "hall",
      zones: ["gate", "hall", "stairs", "vault"].map(id => ({ id, name: id })),
      paths: [{ from: "gate", to: "hall", feet: 30 }, { from: "hall", to: "stairs", feet: 30 },
        { from: "stairs", to: "vault", feet: 5 }] },
  });

  it("starts Frenzy after the entry turn and spends only one bonus action", () => {
    const state = intimidate();
    const turn = combatTurn(state);
    const actor = { ...state.combatants[0], rage: { expiresRound: 11, frenzyFromRound: 2 } };
    expect(spendFrenzyAttack(turn, berserker, actor, 1).ok).toBe(false);
    expect(spendFrenzyAttack(turn, berserker, actor, 11).ok).toBe(false);
    expect(spendFrenzyAttack(turn, { ...berserker, martialTraining: undefined }, actor, 2).ok).toBe(false);
    const first = spendFrenzyAttack(turn, berserker, actor, 2);
    if (!first.ok) throw new Error(first.error);
    expect(first.turn.action).toBeNull();
    expect(first.turn.bonusActionUsed).toBe(true);
    expect(spendFrenzyAttack(first.turn, berserker, actor, 2).ok).toBe(false);
  });

  it("ends an idle Frenzy immediately but lets Persistent Rage run to its expiry", () => {
    const state = intimidate();
    const actor = state.combatants[0];
    actor.rage = { expiresRound: 11, frenzyFromRound: 2 };
    const idle = advanceTurn(state).state;
    expect(idle.combatants[0].rage).toBeUndefined();
    expect(idle.combatants[0].exhaustion).toBe(1);
    actor.rage.persistent = true;
    const ongoing = advanceTurn({ ...state, round: 10 }).state;
    expect(ongoing.combatants[0].exhaustion).toBeUndefined();
    const expired = advanceTurn(ongoing).state;
    expect(expired.round).toBe(11);
    expect(expired.combatants[0].rage).toBeUndefined();
    expect(expired.combatants[0].exhaustion).toBe(1);
  });

  it("charges Frenzy once on unconsciousness or combat end, with cumulative exhaustion", () => {
    const state = intimidate();
    const [actor, enemy] = state.combatants;
    const rage = { expiresRound: 11, frenzyFromRound: 2 };
    actor.rage = rage;
    const down = withCombatantVitality(actor, { hp: 0, maxHp: actor.maxHp });
    expect(down.exhaustion).toBe(1);
    expect(endRage(down)).toBe(down);
    const one = reconcileSpellConditions({ ...state, active: false }).combatants[0];
    expect(combatCheckMode(one, "wis")).toBe("disadvantage");
    const two = endRage({ ...one, rage });
    expect(effectiveSpeed(state, two)).toBe(effectiveSpeed(state, actor) / 2);
    expect(combatSaveMode(two, "con")).toBe("normal");
    const three = endRage({ ...two, rage });
    expect(combatSaveMode(three, "con")).toBe("disadvantage");
    expect(combatAttackMode(three, enemy)).toBe("disadvantage");
    const four = endRage({ ...three, rage, hp: 101, maxHp: 101 });
    expect(four).toMatchObject({ hp: 50, maxHp: 50 });
    expect(relieveExhaustion(four)).toMatchObject({ hp: 50, maxHp: 101, exhaustion: 3 });
    const saved = syncHeroVitality({ ...berserker, maxHp: 101 }, four);
    expect(syncHeroVitality(saved, four)).toBe(saved);
    expect(recoverLongRestSupplies(saved, false).maxHp).toBe(50);
    expect(recoverLongRestSupplies(saved).maxHp).toBe(101);
    const leveled = awardXp(saved, 25000).character;
    const healthy = awardXp(berserker, 25000).character;
    expect(leveled.level).toBeGreaterThan(saved.level);
    expect(leveled.maxHp).toBe(Math.floor(healthy.maxHp / 2));
    expect(recoverLongRestSupplies(leveled).maxHp).toBe(healthy.maxHp);
    const five = endRage({ ...four, rage });
    expect(effectiveSpeed(state, five)).toBe(0);
    expect(endRage({ ...five, rage })).toMatchObject({ hp: 0, life: { status: "dead" }, exhaustion: 6 });
  });

  it("offers Retaliation only within five feet to an eligible Berserker with a reaction", () => {
    const hero = { ...berserker, level: 14 };
    const state = intimidate();
    const [actor, source] = state.combatants;
    const offer = (pc = hero) => offerDamageReactions(state, source.id, [actor.id], () => pc).pendingReaction;
    expect(offer()).toBeUndefined();
    source.zoneId = actor.zoneId;
    expect(offer({ ...hero, level: 13 })).toBeUndefined();
    expect(offer({ ...hero, martialTraining: undefined })).toBeUndefined();
    expect(offer()).toMatchObject({ kind: "retaliation", attackerId: source.id, targetId: actor.id });
    actor.rage = { expiresRound: 11 };
    actor.conditions.push("blinded");
    expect(offer()?.kind).toBe("retaliation");
    actor.reactionSpent = true;
    expect(offer()).toBeUndefined();
    actor.reactionSpent = undefined;
    actor.conditions.push("stunned");
    expect(offer()).toBeUndefined();
  });

  it("spends an action to frighten, restricts voluntary approach and extends without another save", () => {
    const state = intimidate();
    const id = state.combatants[1].id;
    const first = resolveIntimidatingPresence(state, berserker, id, false, seq(0));
    if (!first.ok) throw Error(first.error);
    expect(first.save).toMatchObject({ success: false, dc: 8 + berserker.proficiencyBonus + abilityModifier(berserker.abilities.cha) });
    expect(spendCombatAction(combatTurn(first.state)).ok).toBe(false);
    expect(resolveIntimidatingPresence(first.state, berserker, id, false).ok).toBe(false);
    const enemyTurn = advanceTurn(first.state).state;
    const [source, target] = enemyTurn.combatants;
    expect(combatAttackMode(target, source, false, false, 30, enemyTurn)).toBe("disadvantage");
    expect(combatCheckMode(target, "str", false, false, enemyTurn)).toBe("disadvantage");
    expect(encounterDestinations(enemyTurn, target).map(path => path.zoneId)).toEqual(["stairs"]);
    target.zoneId = "stairs";
    const next = advanceTurn(enemyTurn).state;
    expect(combatConditions(next.combatants[1])).toContain("frightened");
    expect(advanceTurn(next).state.combatants[1].intimidatingPresence).toBeUndefined();
    const more = resolveIntimidatingPresence(next, berserker, id, true, () => { throw Error("unexpected reroll"); });
    if (!more.ok) throw Error(more.error);
    expect(more.save).toBeNull();
    expect(spendCombatAction(combatTurn(more.state)).ok).toBe(false);
    const extended = advanceTurn(more.state).state;
    expect(extended.combatants[1].intimidatingPresence?.[0].expiresRound).toBe(3);
    extended.combatants[1].zoneId = "vault";
    expect(advanceTurn(extended).state.combatants[1].intimidatingPresence).toBeUndefined();
  });

  it("checks Intimidating Presence senses, range, path and successful save immunity", () => {
    const state = intimidate();
    const [source, target] = state.combatants;
    const options = () => intimidationTargets(state, source);
    expect(resolveIntimidatingPresence(state, { ...berserker, level: 9 }, target.id, false).ok).toBe(false);
    expect(resolveIntimidatingPresence(state, { ...berserker, martialTraining: undefined }, target.id, false).ok).toBe(false);
    target.zoneId = "stairs";
    expect(options()).toHaveLength(0);
    target.zoneId = "hall";
    source.conditions.push("blinded");
    expect(options()).toHaveLength(0);
    source.conditions.pop();
    target.conditions.push("blinded", "deafened");
    expect(options()).toHaveLength(0);
    target.conditions.pop();
    const heard = resolveIntimidatingPresence(state, berserker, target.id, false, seq(0));
    if (!heard.ok) throw Error(heard.error);
    const blind = advanceTurn(heard.state).state;
    expect(combatCheckMode(blind.combatants[1], "str", false, false, blind)).toBe("normal");
    expect(advanceTurn(blind).state.combatants[1].intimidatingPresence).toBeUndefined();
    for (const encounter of [state, intimidate("adult_white_dragon")]) {
      const dragon = encounter !== state;
      const result = resolveIntimidatingPresence(encounter, berserker, encounter.combatants[1].id, false, seq(dragon ? 0 : 0.99));
      if (!result.ok) throw Error(result.error);
      expect(result.legendaryResistance).toBe(dragon);
      expect(result.save?.success).toBe(true);
      expect(combatConditions(result.state.combatants[1])).not.toContain("frightened");
      expect(intimidationTargets({ ...result.state, round: 14400 }, source)).toHaveLength(0);
      expect(intimidationTargets({ ...result.state, round: 14401 }, source)).toHaveLength(1);
    }
  });

  it("applies fear to checks and attacks only while the source is seen and the effect is active", () => {
    const hero = { ...character, ...createCharacterDraft({ ...input, level: 6 }) };
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const [actor, caster] = state.combatants;
    const cast = resolveConditionSpell(state, caster, SPELLS.fear, [actor], 25, () => 0, 0, seq(0))!;
    const victim = cast.state.combatants[0];
    const check = () => combatCheckMode(victim, "wis", false, false, cast.state);
    expect(check()).toBe("disadvantage");
    expect(combatAttackMode(victim, caster, false, false, 5, cast.state)).toBe("disadvantage");
    victim.conditions.push("blinded");
    expect(check()).toBe("normal");
    victim.conditions.pop();
    victim.rage = { expiresRound: 11 };
    expect(combatCheckMode(victim, "str", false, false, cast.state)).toBe("normal");
    victim.mindlessRage = true;
    expect(check()).toBe("normal");
    expect(combatAttackMode(victim, caster, false, false, 5, cast.state)).toBe("normal");
    victim.rage = undefined;
    expect(check()).toBe("disadvantage");
  });

  it("locks Berserker training and suppresses existing fear and charm only during Mindless Rage", () => {
    const path = { kind: "archetype", archetype: "berserker" } as const;
    const hero = { ...character, ...createCharacterDraft({ ...input, level: 3 }) };
    expect(chooseMartialTraining({ ...hero, level: 2 }, path).ok).toBe(false);
    expect(chooseMartialTraining({ ...hero, className: "fighter" }, path).ok).toBe(false);
    const trained = chooseMartialTraining(hero, path);
    if (!trained.ok) throw Error(trained.error);
    expect(chooseMartialTraining(trained.character, path).ok).toBe(false);
    for (const level of [5, 6]) {
      const state = startCombat({ characters: [{ ...trained.character, level }], monsters: [{ kind: "ogre", count: 1 }],
        rng: seq(0.99, 0) });
      const [actor, caster] = state.combatants;
      actor.conditions.push("charmed", "frightened", "prone");
      actor.rage = { expiresRound: 11 };
      expect(combatConditions(actor)).toEqual(level === 6 ? ["prone"] : actor.conditions);
      const cast = resolveConditionSpell(state, caster, SPELLS.hypnotic_pattern, [actor], 20, () => 0, 0, seq(0))!;
      expect(combatConditions(cast.state.combatants[0]).includes("hypnotized")).toBe(level === 5);
      expect(combatConditions({ ...actor, rage: undefined })).toEqual(["charmed", "frightened", "prone"]);
      actor.conditions.push("unconscious");
      expect(reconcileSpellConditions(state).combatants[0].rage).toBeUndefined();
    }
  });

  it("raises the Relentless Rage DC on success and failure, even across encounters, until either rest", () => {
    const hero: Character = { ...character, ...createCharacterDraft({ ...input, level: 11 }), hp: 1 };
    const encounter = (pc: Character) => startCombat({ characters: [pc], monsters: [{ kind: "ogre", count: 1 }],
      rng: seq(0.99, 0.99, 0) });
    const rage = { expiresRound: 11, relentless: true as const };
    const actor = { ...encounter(hero).combatants[0], rage, reactionSpent: true };
    const first = resolveCombatDamage(actor, 2, false, seq(0.5), "slashing");
    expect(first).toMatchObject({ damage: 1, relentlessRage: { dc: 10, modifier: savingThrowModifier(hero, "con"), success: true },
      target: { hp: 1, rage, tookDamage: true, reactionSpent: true, relentlessRageAttempts: 1 } });
    expect(first.target.life).toBeUndefined();
    const saved = syncHeroVitality(hero, first.target);
    expect(saved.supplies?.relentlessRageAttempts).toBe(1);
    expect(syncHeroVitality(saved, first.target)).toBe(saved);
    const second = resolveCombatDamage({ ...encounter(saved).combatants[0], rage }, 1, false, seq(0), "fire");
    expect(second).toMatchObject({ relentlessRage: { dc: 15, success: false },
      target: { hp: 0, life: { status: "dying" }, relentlessRageAttempts: 2 } });
    expect(second.target.rage).toBeUndefined();
    const recovered = { ...syncHeroVitality(saved, second.target), hp: hero.maxHp, life: undefined };
    const third = resolveCombatDamage({ ...encounter(recovered).combatants[0], rage }, hero.maxHp, false, seq(0.99), "fire");
    expect(third.relentlessRage?.dc).toBe(20);
    for (const rested of [recoverLongRestSupplies(recovered), (() => {
      const short = useSupplies(recovered, { kind: "short-rest", hitDice: 0, revision: recovered.supplies!.revision });
      if (!short.ok) throw Error(short.error);
      return short.target;
    })()]) {
      expect(rested.supplies?.relentlessRageAttempts).toBeUndefined();
      expect(encounter(rested).combatants[0].relentlessRageAttempts).toBe(0);
    }
  });

  it("skips declined or ineligible saves and applies protection before Relentless Rage", () => {
    const actorAt = (level: number) => {
      const hero: Character = { ...character, ...createCharacterDraft({ ...input, level }), hp: 3 };
      const state = startCombat({ characters: [hero], monsters: [], rng: seq(0.9, 0.9) });
      return { ...state.combatants[0], rage: { expiresRound: 11, relentless: true as const } };
    };
    const actor = actorAt(11);
    const noRoll = () => { throw Error("An ineligible save consumed a roll"); };
    const hit = (target: Combatant, amount = 3) => resolveCombatDamage(target, amount, false, noRoll, "fire");
    expect(hit(actorAt(10)).target.hp).toBe(0);
    expect(hit({ ...actor, rage: { expiresRound: 11 } }).target.hp).toBe(0);
    expect(hit({ ...actor, rage: undefined }).target.hp).toBe(0);
    expect(hit({ ...actor, temporaryHp: { amount: 2 } }).target.hp).toBe(2);
    expect(hit({ ...actor, deathWardExpiresRound: 10 })).toMatchObject({ deathWard: true, target: { hp: 1, relentlessRageAttempts: 0 } });
    expect(hit({ ...actor, lineage: { key: "half_orc" } })).toMatchObject({ relentlessEndurance: true,
      target: { hp: 1, relentlessRageAttempts: 0 } });
    expect(hit(actor, actor.maxHp + actor.hp).target.life).toEqual({ status: "dead" });
  });

  it("requires a visible hazard and working senses for Danger Sense, cancelling restraint rather than overriding it", () => {
    const encounter = (level: number) => startCombat({
      characters: [{ ...character, ...createCharacterDraft({ ...input, level }) }],
      layout: encounterLayout("close-quarters"), monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0),
    });
    const state = encounter(2);
    const [actor] = state.combatants;
    const mode = (target: Combatant, combat = state) => damageSaveMode(target, "dex", "fire", true, false, undefined, combat);
    expect(mode(encounter(1).combatants[0])).toBe("normal");
    expect(mode(actor)).toBe("advantage");
    for (const condition of ["blinded", "deafened", "incapacitated", "stunned", "restrained"]) {
      expect(mode({ ...actor, conditions: [condition] })).toBe("normal");
    }
    expect(mode(actor, { ...state, layout: { ...state.layout!, zones: state.layout!.zones.map(zone =>
      ({ ...zone, darkness: "magical" as const })) } })).toBe("normal");
    expect(damageSaveMode(actor, "con", "fire", true, false, undefined, state)).toBe("normal");
    expect(damageSaveMode(actor, "dex", "fire", true)).toBe("normal");
  });

  it("applies Primal Champion once to starters and leveled heroes, preserving wounds and deferred improvements", () => {
    const starter = createCharacterDraft({ ...input, level: 20 });
    const veteran = createCharacterDraft({ ...input, level: 19 });
    const levelled = awardXp({ ...veteran, hp: veteran.maxHp - 9 }, 60000).character;
    expect(levelled.abilities).toEqual(starter.abilities);
    expect(levelled.abilities.str).toBe(24);
    expect(levelled.abilities.con).toBe(veteran.abilities.con + 4);
    expect(levelled.maxHp).toBe(starter.maxHp);
    expect(levelled.hp).toBe(starter.maxHp - 9);
    expect(levelled.ac).toBe(veteran.ac + 2);
    expect(grantPrimalChampion(levelled)).toBe(levelled);
    expect(awardXp({ ...veteran, hp: 0 }, 60000).character.hp).toBe(0);
    const fresh = createCharacterDraft(input);
    const jumped = awardXp(fresh, xpForLevel(20)).character;
    expect(jumped.abilities.str).toBe(19);
    expect(jumped.abilities.con).toBe(18);
    expect(pendingAbilityIncreases(jumped)).toBe(5);
    const raised = applyAbilityIncrease(jumped, [{ ability: "str", amount: 2 }]);
    if (!raised.ok) throw Error(raised.error);
    expect(raised.character.abilities.str).toBe(21);
    const capped = { ...jumped, abilities: { ...jumped.abilities, str: 23, dex: 19 } };
    expect(applyAbilityIncrease(capped, [{ ability: "str", amount: 2 }]).ok).toBe(false);
    expect(applyAbilityIncrease(capped, [{ ability: "dex", amount: 2 }]).ok).toBe(false);
    expect(applyAbilityIncrease(capped, [{ ability: "str", amount: 1 }, { ability: "dex", amount: 1 }]))
      .toMatchObject({ ok: true, character: { abilities: { str: 24, dex: 20 } } });
  });

  it("replaces low Strength totals without changing the d20, higher checks, other abilities or saves", () => {
    const hero: Character = { ...character, ...createCharacterDraft({ ...input, level: 20 }) };
    expect(indomitableMight({ ...hero, level: 17 }, "str")).toBeUndefined();
    expect(indomitableMight({ ...hero, level: 18 }, "str")).toBe(24);
    expect(indomitableMight(hero, "dex")).toBeUndefined();
    const args = { modifier: 7, dc: 24, minimumTotal: indomitableMight(hero, "str") };
    expect(abilityCheck({ ...args, rng: seq(0) })).toMatchObject({
      natural: 1, rolledTotal: 8, total: 24, criticalFailure: false, success: true,
    });
    expect(abilityCheck({ ...args, rng: seq(0.9) }).total).toBe(26);
    expect(savingThrow({ modifier: savingThrowModifier(hero, "str"), dc: 24, rng: seq(0) }).success).toBe(false);
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.99, 0) });
    const [actor, ogre] = combat.combatants;
    ogre.zoneId = actor.zoneId;
    expect(resolveManeuver(combat, actor, hero, "shove", ogre.id, undefined, seq(0, 0.8)))
      .toMatchObject({ ok: true, success: true, check: { natural: 1, total: 24 } });
  });
});

describe("Feral Instinct and Brutal Critical", () => {
  it("grants initiative advantage at level 7 and requires an available Rage to act while surprised", () => {
    const barbarian: Character = { ...character, className: "barbarian", level: 7 };
    const surprise = { heroIds: [barbarian.id], monsterIndices: [] };
    const combat = startCombat({ characters: [barbarian], monsters: [], surprise, rng: seq(0, 0.99) });
    const [actor] = combat.combatants;
    const novice = { ...barbarian, level: 6 };
    const earlier = startCombat({ characters: [novice], monsters: [], surprise, rng: seq(0, 0.99) });
    expect(actor.initiative - earlier.combatants[0].initiative).toBe(19);
    expect(canRageThroughSurprise(combat, actor, barbarian)).toBe(true);
    expect(canRageThroughSurprise(combat, actor, novice)).toBe(false);
    expect(canRageThroughSurprise(combat, { ...actor, conditions: ["stunned"] }, barbarian)).toBe(false);
    expect(canRageThroughSurprise(combat, actor, {
      ...barbarian, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, secondWindSpent: false, rageSpent: 4 },
    })).toBe(false);
  });

  it("adds one, two, or three Brutal Critical dice at the barbarian's class thresholds", () => {
    expect([8, 9, 12, 13, 16, 17, 20].map((level) =>
      brutalCriticalDice({ className: "barbarian", level }))).toEqual([0, 1, 1, 2, 2, 3, 3]);
    expect(brutalCriticalDice({ className: "fighter", level: 20 })).toBe(0);
  });
});

describe("Flexible Casting", () => {
  it("creates a slot above the normal progression and removes it on a long rest", () => {
    const hero: Character = { ...character, className: "sorcerer", level: 6 };
    expect(useFlexibleCasting({ ...hero, level: 1 }, { direction: "create", slotLevel: 1 }).ok).toBe(false);
    expect(useFlexibleCasting(hero, { direction: "create", slotLevel: 5 }).ok).toBe(false);
    expect(useFlexibleCasting(hero, { direction: "convert", slotLevel: 1 }).ok).toBe(false);
    const created = useFlexibleCasting(hero, { direction: "create", slotLevel: 4 });
    expect(created).toMatchObject({ ok: true, pointsChanged: -6 });
    if (!created.ok) throw new Error(created.error);
    const spent = spendSpellSlot(created.character, 4);
    expect(spent).toMatchObject({ ok: true, remaining: 0 });
    if (!spent.ok) throw new Error(spent.error);
    expect(useFlexibleCasting(spent.character, { direction: "convert", slotLevel: 4 }).ok).toBe(false);
    const rested = recoverLongRestSupplies(restoreSpellSlots(spent.character));
    expect(sorceryPointsRemaining(rested)).toBe(6);
    expect(spendSpellSlot(rested, 4).ok).toBe(false);
  });

  it("caps point recovery from slots and restores up to four points on a level-20 short rest", () => {
    const hero: Character = { ...character, className: "sorcerer", level: 20 };
    const created = useFlexibleCasting(hero, { direction: "create", slotLevel: 1 });
    if (!created.ok) throw new Error(created.error);
    const converted = useFlexibleCasting(created.character, { direction: "convert", slotLevel: 9 });
    expect(converted).toMatchObject({ ok: true, pointsChanged: 2, character: { supplies: { sorceryPointsSpent: 0 } } });
    const second = useFlexibleCasting(created.character, { direction: "create", slotLevel: 3 });
    if (!second.ok) throw new Error(second.error);
    const rest = { kind: "short-rest", revision: second.character.supplies!.revision, hitDice: 0 } as const;
    expect(useSupplies({ ...second.character, level: 19 }, rest).ok).toBe(false);
    expect(useSupplies(second.character, rest)).toMatchObject({
      ok: true, regainedSorceryPoints: 4, target: { supplies: { sorceryPointsSpent: 3, createdSpellSlots: [1, 0, 1] } },
    });
  });
});

describe("Evasion and Stunning Strike", () => {
  it("gives level-7 monks and rogues Evasion only against save-for-half Dexterity damage", () => {
    for (const className of ["rogue", "monk", "fighter"] as const) {
      for (const level of [6, 7]) {
        const hero: Character = { ...character, className, level };
        const [actor] = startCombat({ characters: [hero], monsters: [], rng: seq(0) }).combatants;
        const evasive = className !== "fighter" && level === 7;
        expect(damageForSavingThrow(actor, "dex", 21, true, true)).toBe(evasive ? 0 : 10);
        expect(damageForSavingThrow(actor, "dex", 21, false, true)).toBe(evasive ? 10 : 21);
        expect(damageForSavingThrow(actor, "dex", 21, false, false)).toBe(21);
        expect(damageForSavingThrow(actor, "con", 21, false, true)).toBe(21);
      }
    }
  });

  it("preserves Tranquility across encounters, uses the strongest Sanctuary and ends both on attack", () => {
    const monk: Character = { ...character, className: "monk", level: 11, proficiencyBonus: 4,
      martialTraining: { archetype: "open_hand", styles: [] },
      supplies: { revision: 1, healingPotions: 0, hitDiceSpent: 0, secondWindSpent: false, lastLongRestMinute: 480, tranquility: true } };
    const start = (hero: Character) => startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const state = start(monk);
    const [actor, enemy] = state.combatants;
    expect(sanctuaryDefense(state, enemy, actor, seq(0))?.dc).toBe(12 + Math.floor((monk.abilities.wis - 10) / 2));
    const peaceful = syncHeroVitality(monk, actor);
    expect(start(peaceful).combatants[0].timedEffects?.[0].tranquility).toBe(true);
    actor.timedEffects!.push({ spell: "sanctuary", sourceId: actor.id, expiresRound: 11, dc: 22 });
    expect(sanctuaryDefense(state, enemy, actor, seq(0))?.dc).toBe(22);
    const broken = syncHeroVitality(monk, breakSanctuary(actor));
    expect(broken.supplies?.tranquility).toBeUndefined();
    expect(start(broken).combatants[0].timedEffects).toBeUndefined();
  });

  it("resolves Quivering Palm without a sight check, distinguishes direct HP loss from damage and allows free dismissal", () => {
    const monk: Character = { ...character, className: "monk", level: 17, proficiencyBonus: 6,
      martialTraining: { archetype: "open_hand", styles: [] } };
    const state = startCombat({ characters: [monk], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const [source, target] = state.combatants;
    source.quiveringPalm = { id: "mark", targetId: target.id, expiresRound: 100 };
    source.conditions = ["blinded"];
    const resolve = (face: number, dismiss = false) => resolveQuiveringPalm(state, monk, "mark", dismiss, () => 0, seq(face, ...Array(10).fill(0)));
    const passed = resolve(0.99);
    if (!passed.ok || passed.dismissed) throw Error("Expected a save");
    expect(passed.damageRoll?.total).toBe(10);
    expect(passed.state.combatants[1].hp).toBe(target.hp - 10);
    expect(passed.state.combatants[0].quiveringPalm).toBeUndefined();
    expect(passed.state.turn?.action).toBe("other");
    target.temporaryHp = { amount: 50, fiend: true };
    const failed = resolve(0);
    if (!failed.ok || failed.dismissed) throw Error("Expected a save");
    expect(failed.impact).toBeUndefined();
    expect(failed.state.combatants[1].hp).toBe(0);
    expect(failed.state.combatants[1].temporaryHp?.amount).toBe(50);
    target.conditions = ["blink ethereal"];
    expect(resolve(0).ok).toBe(false);
    const dismissed = resolve(0, true);
    if (!dismissed.ok) throw Error(dismissed.error);
    expect(dismissed.state.turn).toEqual(state.turn);
    expect(dismissed.state.combatants[1].hp).toEqual(target.hp);
    expect(dismissed.state.combatants[0].quiveringPalm).toBeUndefined();
  });

  it("uses separate Open Hand saves and blocks reactions through the end of the monk's next turn", () => {
    const monk: Character = { ...character, className: "monk", level: 3 };
    const state = startCombat({ characters: [monk], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("rocky-escarpment"), rng: seq(0.99, 0) });
    const [source, ogre] = state.combatants;
    ogre.zoneId = source.zoneId;
    expect(openHandPushes(state, source, ogre).map(({ zoneId }) => zoneId).sort()).toEqual(["exit", "middle"]);
    const save = (_: Combatant, ability: string) => ability === "str" ? 5 : 0;
    const push = resolveOpenHand(state, source, ogre, { pushTo: "middle" }, 13, save, seq(0));
    expect(push.state.combatants[1].zoneId).toBe("middle");
    expect(push.save?.modifier).toBe(5);
    expect(openHandPushes(push.state, source, push.state.combatants[1]).map(({ zoneId }) => zoneId)).toEqual(["ramp"]);
    expect(resolveOpenHand(state, source, ogre, "prone", 13, save, seq(0.99)).state.combatants[1].conditions).not.toContain("prone");
    const knocked = resolveOpenHand(state, source, ogre, "prone", 13, save, seq(0));
    expect(knocked.state.combatants[1].conditions).toContain("prone");
    expect(knocked.save?.modifier).toBe(0);
    const blocked = resolveOpenHand(state, source, ogre, "deny-reactions", 13, save, seq()).state;
    expect(canReact(blocked.combatants[1])).toBe(false);
    const next = advanceTurn(advanceTurn(blocked).state).state;
    expect(canReact(next.combatants[1])).toBe(false);
    expect(canReact(advanceTurn(next).state.combatants[1])).toBe(true);
  });

  it("expires an off-turn Stunning Strike at the end of the monk's upcoming turn", () => {
    const monk: Character = { ...character, className: "monk", level: 5 };
    const combat = startCombat({ characters: [monk], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0, 0.99) });
    const [ogre, source] = combat.combatants;
    const stopped = resolveStunningStrike(combat, source, ogre, 13, 3, seq(0));
    expect(stopped.stunned).toBe(true);
    expect(stopped.target.kiStuns).toEqual([{ sourceId: source.id, expiresRound: combat.round }]);
    const next = resolveMonsterTurn({ ...combat, combatants: [stopped.target, source] }, seq(0))!;
    expect(next.action).toBeNull();
    expect(combatConditions(next.state.combatants[0])).toContain("stunned");
    expect(combatConditions(advanceTurn(next.state).state.combatants[0])).not.toContain("stunned");
  });
});

describe("Expertise and Reliable Talent", () => {
  it("grants Diamond Soul proficiency on all saves, including death, and Brave only against fear", () => {
    const monk: Character = { ...character, className: "monk", level: 14, proficiencyBonus: 5, hp: 0 };
    expect(hasSavingThrowProficiency({ ...monk, level: 13 }, "int")).toBe(false);
    expect(hasSavingThrowProficiency(monk, "int")).toBe(true);
    expect(rollDeathSave(monk, seq(0.2))?.target.life).toMatchObject({ successes: 1 });
    expect(rollDeathSave(monk, seq(0))?.target.life).toMatchObject({ failures: 2 });
    const fight = startCombat({ characters: [{ ...monk, hp: 1, lineage: { key: "lightfoot_halfling" } }],
      monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const actor = fight.combatants[0];
    expect(rollDeathSave({ ...actor, hp: 0 }, seq(0.2))?.target.life).toMatchObject({ successes: 1 });
    expect(combatSaveMode(actor, "wis", "spell", false, "frightened")).toBe("advantage");
    expect(combatSaveMode(actor, "wis", "spell", false, "charmed")).toBe("normal");
    expect(combatSaveMode(actor, "wis", "spell", true, "frightened")).toBe("normal");
  });

  it("tracks Indomitable at fighter levels 9, 13 and 17 and recovers on long rest", () => {
    for (const [level, uses] of [[8, 0], [9, 1], [13, 2], [17, 3]]) {
      let fighter: Character = { ...character, className: "fighter", level };
      for (let i = 0; i < uses; i++) fighter = spendSaveReroll(fighter)!;
      expect(spendSaveReroll(fighter)).toBeNull();
      expect(saveReroll(recoverLongRestSupplies(fighter))).toBe(uses ? "Indomitable" : undefined);
    }
  });
  it("unlocks class-specific Expertise choices and doubles only the selected skill bonuses", () => {
    const rogue: Character = { ...character, ...createCharacterDraft({ name: "Robin", ancestry: "Human", className: "rogue" }),
      skills: ["perception", "stealth", "acrobatics", "athletics"] };
    const trained = chooseExpertise(rogue, ["perception", "stealth"]);
    if (!trained.ok) throw new Error(trained.error);
    expect(expertiseLimit(rogue)).toBe(2);
    expect(expertiseLimit({ ...rogue, level: 6 })).toBe(4);
    expect(expertiseLimit({ className: "bard", level: 2 })).toBe(0);
    expect(expertiseLimit({ className: "bard", level: 3 })).toBe(2);
    expect(expertiseLimit({ className: "bard", level: 10 })).toBe(4);
    expect(expertiseLimit({ className: "fighter", level: 20 })).toBe(0);
    expect(skillCheckModifier(trained.character, "perception")).toBe(abilityModifier(rogue.abilities.wis) + 4);
    expect(passiveSkillScore(trained.character, "perception")).toBe(14 + abilityModifier(rogue.abilities.wis));
    expect(skillCheckModifier(trained.character, "acrobatics")).toBe(abilityModifier(rogue.abilities.dex) + 2);
  });

  it("preserves the rolled dice while taking a 10 on low proficient checks from rogue level 11", () => {
    const rogue = { className: "rogue" as const, level: 11, skills: ["stealth" as const] };
    expect(reliableTalentMinimum({ ...rogue, level: 10 }, "stealth")).toBeUndefined();
    expect(reliableTalentMinimum(rogue, "perception")).toBeUndefined();
    const minimumFace = reliableTalentMinimum(rogue, "stealth");
    const check = abilityCheck({ modifier: 5, dc: 15, mode: "disadvantage", rng: seq(0.8, 0), minimumFace });
    expect(check).toMatchObject({ natural: 1, discarded: 17, effectiveFace: 10, total: 15, success: true, criticalFailure: false });
    const failure = abilityCheck({ modifier: 5, dc: 16, rng: seq(0.2), minimumFace });
    expect(failure).toMatchObject({ total: 15, success: false });
    expect(abilityCheck({ modifier: 5, dc: 15, rng: seq(0.6), minimumFace }).effectiveFace).toBeUndefined();
  });
});

describe("Jack of All Trades", () => {
  it("adds half proficiency to untrained skill checks and initiative, but not trained checks or saves", () => {
    const bard: Character = { ...character, ...createCharacterDraft({ name: "Lyra", ancestry: "Human", className: "bard", level: 9 }),
      skills: ["acrobatics"] };
    expect(skillCheckModifier(bard, "perception")).toBe(abilityModifier(bard.abilities.wis) + 2);
    expect(passiveSkillScore(bard, "perception")).toBe(12 + abilityModifier(bard.abilities.wis));
    expect(skillCheckModifier(bard, "acrobatics")).toBe(abilityModifier(bard.abilities.dex) + 4);
    expect(savingThrowModifier(bard, "wis")).toBe(abilityModifier(bard.abilities.wis));
    expect(skillCheckModifier({ ...bard, level: 1, proficiencyBonus: 2 }, "perception")).toBe(abilityModifier(bard.abilities.wis));
    const [actor] = startCombat({ characters: [bard], monsters: [], rng: seq(0) }).combatants;
    expect(actor.initiative).toBe(3 + abilityModifier(bard.abilities.dex));
  });
});

describe("Draconic Bloodline", () => {
  it("tracks resilience through level-ups, ability increases and Tough without stacking armor formulas", () => {
    const base = createCharacterDraft({ name: "Vale", ancestry: "Human", className: "sorcerer", level: 3 });
    const selection = startingTraining({ ...base, hp: base.hp - 4 }, { startingDraconicBloodline: "silver" });
    if (!selection.ok) throw Error(selection.error);
    const hero = { ...character, ...selection.character };
    expect(hero).toMatchObject({ ac: base.ac + 3, hp: base.hp - 1, maxHp: base.maxHp + 3 });
    expect(characterTraining(hero).languages).toContain("Draconic");
    expect(useSupplies(hero, { kind: "draconic-bloodline", revision: 1, dragon: "red" }).ok).toBe(false);
    const leveled = awardXp(hero, 1800).character;
    const regular = awardXp(base, 1800).character;
    expect(leveled.maxHp - regular.maxHp).toBe(4);
    const con = applyAbilityIncrease(leveled, [{ ability: "con", amount: 2 }]);
    const tough = applyFeat(leveled, "tough");
    expect(con).toMatchObject({ ok: true, character: { maxHp: leveled.maxHp + 4 } });
    expect(tough).toMatchObject({ ok: true, character: { maxHp: leveled.maxHp + 8 } });
    expect(characterArmorClass({ ...hero, supplies: { ...hero.supplies!, equipment: { ...hero.supplies!.equipment!, armor: "leather_armor" } } }))
      .toBe(base.ac + 1);
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const actor = combat.combatants[0];
    expect(actor.ac).toBe(hero.ac);
    const warded = { ...actor, timedEffects: [{ spell: "mage_armor" as const, sourceId: actor.id, expiresRound: 2, armorClass: hero.ac }] };
    expect(combatArmorClass(combat, warded)).toBe(hero.ac);
  });

  it("doubles existing Charisma proficiency when speaking with a dragon and never stacks Expertise", () => {
    const draft = createCharacterDraft({ name: "Vale", ancestry: "Human", className: "sorcerer", level: 3 });
    const choice = startingTraining(draft, { startingDraconicBloodline: "black" });
    if (!choice.ok) throw Error(choice.error);
    const hero = { ...character, ...choice.character };
    const dragonCheck = (skill: "persuasion" | "deception" | "arcana") => skillCheckModifier(hero, skill, undefined, undefined, true);
    expect(dragonCheck("persuasion")).toBe(skillCheckModifier(hero, "persuasion") + hero.proficiencyBonus);
    expect(dragonCheck("deception")).toBe(skillCheckModifier(hero, "deception"));
    expect(dragonCheck("arcana")).toBe(skillCheckModifier(hero, "arcana"));
    expect(skillCheckModifier({ ...hero, expertise: ["persuasion"] }, "persuasion", undefined, undefined, true)).toBe(dragonCheck("persuasion"));
  });
});

describe("Circle of the Land", () => {
  it("keeps terrain spells and the bonus cantrip outside ordinary preparation", () => {
    const druid = { ...character, ...createCharacterDraft({ name: "Vale", className: "druid", ancestry: "Human", level: 2 }) };
    const circle = { kind: "land-circle", revision: 0, terrain: "coast", cantrip: "guidance" } as const;
    expect(useSupplies({ ...druid, level: 1 }, circle).ok).toBe(false);
    expect(useSupplies(druid, { ...circle, cantrip: "produce_flame" }).ok).toBe(false);
    const choice = useSupplies(druid, circle);
    if (!choice.ok) throw Error(choice.error);
    const trained = choice.target;
    expect(alwaysPreparedSpells(trained)).toEqual([]);
    expect(characterSpells(trained).filter(spell => !spell.level).map(spell => spell.key))
      .toEqual(["poison_spray", "produce_flame", "guidance"]);
    expect(useSupplies(trained, { ...circle, revision: 1, terrain: "arctic" }).ok).toBe(false);
    const promoted = { ...trained, level: 3 };
    const prepared = prepareSpells(promoted, ["healing_word", "misty_step"], ["produce_flame"]);
    if (!prepared.ok) throw Error(prepared.error);
    expect(prepared.character.preparedSpells).toEqual(["healing_word"]);
    expect(characterSpells(prepared.character).map(spell => spell.key))
      .toEqual(["produce_flame", "guidance", "healing_word", "mirror_image", "misty_step"]);
    expect(prepareSpells(promoted, ["healing_word"], ["guidance"]).ok).toBe(false);
    expect(landCircleSpells("mountain", 5).map(spell => spell.key))
      .toEqual(["spider_climb", "spike_growth", "lightning_bolt", "meld_into_stone"]);
  });

  it("recovers two slot levels at level 3 and recharges only on a long rest", () => {
    const druid = { ...character, ...createCharacterDraft({ name: "Vale", className: "druid", ancestry: "Human", level: 3 }), slotsUsed: [2, 1] };
    const choice = useSupplies(druid, { kind: "land-circle", revision: 0, terrain: "coast", cantrip: "guidance" });
    if (!choice.ok) throw Error(choice.error);
    const rest = { kind: "short-rest", revision: 1, hitDice: 0 } as const;
    expect(useSupplies(choice.target, { ...rest, recoverSlots: [1, 1] }).ok).toBe(false);
    const recovery = useSupplies(choice.target, { ...rest, recoverSlots: [0, 1] });
    if (!recovery.ok) throw Error(recovery.error);
    expect(recovery.target).toMatchObject({ slotsUsed: [2, 0], supplies: { naturalRecoverySpent: true } });
    const again = { ...rest, revision: 2, recoverSlots: [1] };
    expect(useSupplies(recovery.target, again).ok).toBe(false);
    const refreshed = recoverLongRestSupplies(recovery.target);
    expect(refreshed.supplies?.naturalRecoverySpent).toBeUndefined();
    expect(useSupplies(refreshed, { ...again, revision: 3 }).ok).toBe(true);
  });
});

describe("Wild Shape", () => {
  it("uses beast senses, camouflage, sure footing and the better Stealth proficiency", () => {
    const druid: Character = { ...character, className: "druid", level: 4, skills: [], expertise: [] };
    const layout = encounterLayout("open-approach");
    const state = startCombat({ characters: [druid], monsters: [], layout, rng: seq(0) });
    const shape = (form: "goat" | "wolf" | "octopus" | "giant_wolf_spider") =>
      assumeWildShape(druid, state.combatants[0], form, 1)!.actor;
    const wolf = shape("wolf");
    expect(hidingPerception(wolf, 13)).toBe(18);
    expect(hidingPerception({ ...wolf, conditions: ["deafened"] }, 13)).toBe(18);
    const goat = shape("goat");
    expect(combatSaveMode(goat, "str", "prone")).toBe("advantage");
    expect(combatSaveMode(goat, "str")).toBe("normal");
    const octopus = shape("octopus");
    const underwater = { ...state, layout: { ...layout, zones: layout.zones.map(zone =>
      zone.id === octopus.zoneId ? { ...zone, underwater: true as const } : zone) } };
    expect(rollHeroStealth(octopus, druid, seq(0, 0.5), 0, underwater).mode).toBe("advantage");
    expect(rollHeroStealth(octopus, druid, seq(0), 0, state).mode).toBe("normal");
    const spider = shape("giant_wolf_spider");
    expect(skillCheckModifier(druid, "stealth", spider)).toBe(7);
    expect(skillCheckModifier({ ...druid, skills: ["stealth"], expertise: ["stealth"], proficiencyBonus: 3 }, "stealth", spider)).toBe(9);
  });

  it("uses a cat's natural damage and respects Beast Spells and Archdruid component limits", () => {
    const druid: Character = { ...character, className: "druid", level: 18 };
    const state = startCombat({ characters: [druid], monsters: [], rng: seq(0) });
    const cat = assumeWildShape(druid, state.combatants[0], "cat", 1)!.actor;
    expect(characterWeapon(druid, cat)).toMatchObject({ damage: "1d1", modifier: 0 });
    expect(canCastInForm({ ...druid, level: 17 }, cat.wildShape, SPELLS.cure_wounds)).toBe(false);
    expect(canCastInForm(druid, cat.wildShape, SPELLS.cure_wounds)).toBe(true);
    expect(canCastInForm(druid, cat.wildShape, SPELLS.moonbeam)).toBe(false);
    const archdruid = { ...druid, level: 20 };
    expect(canCastInForm(archdruid, cat.wildShape, SPELLS.moonbeam)).toBe(true);
    expect(canCastInForm(archdruid, cat.wildShape, SPELLS.stoneskin)).toBe(false);
    expect(hasVerbalComponent(SPELLS.cure_wounds, archdruid)).toBe(false);
  });
  it("gates swimming and flying forms and carries only excess damage back to the druid", () => {
    const druid: Character = { ...character, ...createCharacterDraft({ name: "Rowan", ancestry: "Human", className: "druid", level: 2 }) };
    const state = startCombat({ characters: [druid], monsters: [], rng: seq(0) });
    const form = assumeWildShape(druid, {
      ...state.combatants[0], hp: 8, concentration: {
        id: "guidance", spell: "guidance", targetId: druid.id, saveModifier: 3, expiresRound: 11,
      },
    }, "wolf", 1);
    expect(wildShapeForms(2)).toEqual(expect.arrayContaining(["boar", "wolf", "cat", "giant_wolf_spider"]));
    expect(wildShapeForms(2)).not.toContain("crab");
    expect(wildShapeForms(4)).toContain("crab");
    expect(wildShapeForms(4)).not.toContain("bat");
    expect(wildShapeForms(2)).not.toContain("frog");
    expect(wildShapeForms(4)).toEqual(expect.arrayContaining(["frog", "sea_horse"]));
    expect(wildShapeForms(8)).toHaveLength(70);
    expect(wildShapeForms(4)).toContain("crocodile");
    expect(wildShapeForms(4)).not.toContain("giant_eagle");
    expect(wildShapeForms(8)).toContain("giant_eagle");
    expect(form?.actor).toMatchObject({ hp: 11, maxHp: 11, ac: 13, concentration: { saveModifier: 1 } });
    expect(encounterSpeed(form!.actor)).toBe(40);
    expect(applyDamage(form!.actor, 10)).toMatchObject({ hp: 1, wildShape: { normalHp: 8 } });
    expect(applyDamage(form!.actor, 11)).toMatchObject({ hp: 8, wildShape: undefined, concentration: { saveModifier: 3 } });
    expect(applyDamage(form!.actor, 14)).toMatchObject({ hp: 5, maxHp: druid.maxHp, ac: druid.ac, wildShape: undefined });
    expect(recoverLongRestSupplies(form!.character).supplies?.wildShapeSpent).toBe(0);
  });

  it("uses each frog form's Standing Leap limits in exploration and on jump paths", () => {
    const druid: Character = { ...character, ...createCharacterDraft({ name: "Rowan", ancestry: "Human", className: "druid", level: 4 }) };
    const state = startCombat({ characters: [druid], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0),
      layout: {
        partyStart: "start", enemyStart: "gap",
        zones: [{ id: "start", name: "Bank" }, { id: "gap", name: "Far bank" }, { id: "ledge", name: "Ledge" }],
        paths: [{ from: "start", to: "gap", feet: 20, fly: true, jumpable: true },
          { from: "start", to: "ledge", feet: 10, fly: true, jumpable: true, jumpHeight: 10 }],
      } });
    for (const [form, longFeet, highFeet] of [["frog", 10, 5], ["giant_frog", 20, 10]] as const) {
      const exploration = useExplorationWildShape(druid, 0, form);
      expect(exploration.ok).toBe(true);
      if (!exploration.ok) throw new Error(exploration.error);
      expect(explorationJumpLimits(exploration.target, 0)).toMatchObject({ longFeet, highFeet });
      const shaped = assumeWildShape(druid, state.combatants[0], form, state.round)!;
      const positioned = { ...state, combatants: [shaped.actor, state.combatants[1]] };
      const jumps = encounterDestinations(positioned, shaped.actor);
      expect(jumps.map(path => [path.zoneId, path.jumping, path.moveCost])).toEqual(form === "frog" ? []
        : [["gap", true, 20], ["ledge", true, 10]]);
    }
  });

  it("lets a swallowed hero spend movement to leave a dead toad without spending an action", () => {
    const state = startCombat({ characters: [character], monsters: [{ kind: "giant_toad", count: 1 }, { kind: "goblin", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.2, 0) });
    const [hero, toad, goblin] = state.combatants;
    const held: Combatant = { ...hero, conditions: ["grappled"], grapple: {
      sourceId: toad.id, escapeDc: 13, reach: 5, restrains: true, slowsMovement: true,
    } };
    const gripping = { ...state, combatants: [held, { ...toad, zoneId: hero.zoneId }, goblin] };
    expect(canSwallow(gripping, gripping.combatants[1], held)).toBe(true);
    const turn = resolveMonsterTurn({ ...gripping, turnIndex: 1 }, seq(0.9, 0.9, 0, 0, 0));
    expect(turn).not.toBeNull();
    const taken = turn!.state;
    const trapped = taken.combatants[0];
    expect(swallowedBy(trapped)).toBe(toad.id);
    const live = { ...gripping, combatants: [trapped, taken.combatants[1], goblin] };
    expect(exitSwallowed(live, trapped)).toBeNull();
    const corpse = updateGrapples({ ...live, combatants: [trapped, { ...live.combatants[1], hp: 0 }, goblin] });
    expect(combatConditions(corpse.combatants[0])).toEqual(["blinded"]);
    expect(encounterDestinations(corpse, corpse.combatants[0])).toEqual([]);
    const escaped = exitSwallowed(corpse, corpse.combatants[0]);
    expect(escaped?.turn).toMatchObject({ action: null, movementSpent: 5 });
    expect(swallowedBy(escaped?.combatants[0])).toBeUndefined();
    expect(combatConditions(escaped!.combatants[0])).toEqual(["prone"]);
  });
});

describe("Turn Undead", () => {
  it("checks range and senses and honors turn-specific advantages and Legendary Resistance", () => {
    const cleric: Character = { ...character, ...createCharacterDraft({ name: "Iona", ancestry: "Human", className: "cleric", level: 5 }) };
    const state = startCombat({
      characters: [cleric], monsters: [
        { kind: "ghoul", count: 1 }, { kind: "ghast", count: 1 }, { kind: "lich", count: 1 },
        { kind: "zombie", count: 1 }, { kind: "shadow", count: 1 },
      ],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0, 0, 0, 0, 0),
    });
    const combatants = state.combatants.map((actor) => actor.id === cleric.id ? { ...actor, conditions: ["invisible"] }
      : actor.monsterKind === "zombie" ? actor
      : { ...actor, zoneId: "middle", ...(actor.monsterKind === "shadow" && { conditions: ["deafened"] }) });
    const turned = resolveTurnUndead({ ...state, combatants }, cleric, seq(0, 0, 0, 0, 0, 0));
    if (!turned.ok) throw new Error(turned.error);
    expect(turned.targets).toHaveLength(3);
    expect(turned.targets.every(({ save }) => save?.mode === "advantage")).toBe(true);
    expect(turned.targets.find(({ name }) => name === "Lich")).toMatchObject({ success: true, legendaryResistance: true });
    const ghoul = turned.state.combatants.find(({ monsterKind }) => monsterKind === "ghoul")!;
    expect(ghoul.turnedUndead).toMatchObject({ sourceId: cleric.id, expiresRound: 11 });
    expect(canTakeCombatAction(ghoul)).toBe(false);
    expect(applyDamage(ghoul, 0).turnedUndead).toBeDefined();
    expect(applyDamage(ghoul, 1).turnedUndead).toBeUndefined();
    expect(recoverLongRestSupplies(turned.character).supplies?.channelDivinitySpent).toBe(0);
  });
});

describe("supplies and tactical effects", () => {
  it("keeps ancestry and class tool picks separate without double training", () => {
    const monk: Character = { ...character, className: "monk", lineage: { key: "hill_dwarf" }, supplies: undefined };
    const choice = useSupplies(monk, { kind: "ancestry-training", revision: 0, choice: "Mason’s tools" });
    if (!choice.ok) throw Error(choice.error);
    expect(useSupplies(choice.target, { kind: "class-tool", revision: 1, choice: "Mason’s tools" }).ok).toBe(false);
    const trained = useSupplies(choice.target, { kind: "class-tool", revision: 1, choice: "Lute" });
    if (!trained.ok) throw Error(trained.error);
    expect(characterTraining(trained.target).tools).toEqual(expect.arrayContaining(["Mason’s tools", "Lute"]));
    expect(useSupplies(trained.target, { kind: "class-tool", revision: 2, choice: "Horn" }).ok).toBe(false);
  });
  it("replaces duplicate acolyte skills and grants the purse and temple gear only once", () => {
    const hero: Character = { ...character, skills: ["insight"], supplies: { revision: 0, hitDiceSpent: 0, healingPotions: 0, copper: 21 } };
    const choice = useSupplies(hero, { kind: "background", revision: 0,
      background: { name: "Acolyte", skills: ["religion", "history"], training: ["Celestial", "Giant"] } });
    if (!choice.ok) throw Error(choice.error);
    expect(characterTraining(choice.target).languages).toContain("Celestial");
    expect(choice.target.supplies?.copper).toBe(1521);
    expect(choice.target.supplies?.inventory).toContainEqual({ item: "equipment:block-of-incense", quantity: 5 });
    expect(skillCheckModifier(choice.target, "history") - skillCheckModifier(hero, "history")).toBe(hero.proficiencyBonus);
    expect(useSupplies(choice.target, { kind: "background", revision: 1, background: choice.target.supplies!.background! }).ok).toBe(false);
  });
  it("restores a chosen mix of expended wizard slots once between long rests", () => {
    const wizard: Character = { ...character, className: "wizard", level: 7, slotsUsed: [2, 1, 1, 1] };
    const rest = { kind: "short-rest" as const, revision: 0, hitDice: 0 };
    expect(useSupplies(wizard, { ...rest, recoverSlots: [1, 0, 0, 1] }).ok).toBe(false);
    expect(useSupplies(wizard, { ...rest, recoverSlots: [3] }).ok).toBe(false);
    const recovered = useSupplies(wizard, { ...rest, recoverSlots: [2, 1] });
    if (!recovered.ok) throw new Error(recovered.error);
    expect(recovered.target.slotsUsed).toEqual([0, 0, 1, 1]);
    expect(useSupplies(recovered.target, { ...rest, revision: 1, recoverSlots: [0, 0, 1] }).ok).toBe(false);
    expect(recoverLongRestSupplies(recovered.target).supplies?.arcaneRecoverySpent).toBe(false);
    expect(useSupplies({ ...wizard, className: "cleric" }, { ...rest, recoverSlots: [1] }).ok).toBe(false);
  });

  it("keeps shield AC through leveling and requires a free weapon hand", () => {
    const ranger: Character = {
      ...character, className: "ranger",
      supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, equipment: { items: ["shield", "shortsword"], armor: null, weapon: null } },
    };
    const shield = { kind: "equip" as const, revision: 0, slot: "shield" as const, item: "shield" as const };
    expect(useSupplies(ranger, shield).ok).toBe(false);
    const sword = useSupplies(ranger, { ...shield, slot: "weapon", item: "shortsword" });
    if (!sword.ok) throw new Error(sword.error);
    const equipped = useSupplies(sword.target, { ...shield, revision: 1 });
    if (!equipped.ok) throw new Error(equipped.error);
    expect(equipped.target.ac).toBe(sword.target.ac + 2);
    const leveled = applyLevel({ ...equipped.target, xp: xpForLevel(2) });
    expect(leveled.levelsGained).toBe(1);
    expect(leveled.character.ac).toBe(equipped.target.ac);
    expect(useSupplies(equipped.target, { ...shield, revision: 2, slot: "weapon", item: null }).ok).toBe(false);
    expect(useSupplies(equipped.target, { ...shield, revision: 2, item: null })).toMatchObject({ target: { ac: sword.target.ac } });
  });

  it("applies monster immunity, vulnerability, and resistance through damage resolution", () => {
    const state = startCombat({
      characters: [character], monsters: [{ kind: "skeleton", count: 1 }, { kind: "awakened_shrub", count: 1 }],
      rng: seq(),
    });
    const skeleton = state.combatants.find(({ monsterKind }) => monsterKind === "skeleton")!;
    const shrub = state.combatants.find(({ monsterKind }) => monsterKind === "awakened_shrub")!;
    expect(resolveCombatDamage(skeleton, 5, false, seq(), "poison").target.hp).toBe(skeleton.hp);
    expect(resolveCombatDamage(skeleton, 5, false, seq(), "bludgeoning").damage).toBe(10);
    expect(resolveCombatDamage(shrub, 5, false, seq(), "piercing").damage).toBe(2);
    expect(resolveCombatDamage(shrub, 5, false, seq(), "fire").damage).toBe(10);
  });

  it("applies granted hero vulnerability once per damage type, after resistance", () => {
    const tiefling: Character = { ...character, lineage: { key: "tiefling" }, hp: 20, maxHp: 20 };
    const state = startCombat({ characters: [tiefling], monsters: [{ kind: "goblin", count: 1 }], rng: seq() });
    const hero = state.combatants.find(({ kind }) => kind === "pc")!;
    const vulnerable: typeof hero = { ...hero, vulnerabilities: [{ type: "fire", source: "Curse" }] };
    const overlapping: typeof hero = { ...hero, vulnerabilities: [
      { type: "fire", source: "Curse" }, { type: "all", source: "Flesh Rot" },
    ] };

    expect(resolveCombatDamage(hero, 5, false, seq(), "fire").damage).toBe(2);
    expect(resolveCombatDamage(vulnerable, 5, false, seq(), "fire")).toMatchObject({ damage: 4, target: { hp: 16 } });
    expect(resolveCombatDamage(vulnerable, 5, false, seq(), "cold").damage).toBe(5);
    expect(resolveCombatDamage(overlapping, 5, false, seq(), "fire").damage).toBe(4);
    expect(resolveCombatDamage(overlapping, 5, false, seq(), "cold").damage).toBe(10);
    expect(resolveCombatDamage({ ...overlapping, purityOfBody: true }, 5, false, seq(), "poison").damage).toBe(0);
  });

  it("gives a bystander a real target in initiative and lets them flee without attacking", () => {
    const state = startCombat({
      characters: [character],
      monsters: [{ kind: "bystander", count: 1, name: "The older woman" }],
      rng: seq(0.99, 0),
    });
    const [hero, bystander] = state.combatants;
    expect(bystander).toMatchObject({ name: "The older woman", hp: 4, ac: 10 });
    expect(canTargetCombatant(state, hero, bystander)).toBe(true);
    const target = resolveCombatDamage(bystander, 4, false, seq()).target;
    expect(target.hp).toBe(0);
    expect(rollEncounterLoot({ ...state, combatants: [hero, target] })).toBeNull();
    const turn = resolveMonsterTurn(advanceTurn(state).state, () => {
      throw new Error("The bystander should not roll an attack.");
    });
    expect(turn).toMatchObject({ action: null, log: "The older woman flees the confrontation.", state: { active: false } });
    expect(turn?.state.combatants.find(({ id }) => id === bystander.id)?.withdrawn).toBe(true);
  });

  it("distinguishes fog, partial cover, and total cover from movement distance", () => {
    const state = startCombat({
      characters: [character], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: seq(0.99, 0),
    });
    const [hero, ogre] = state.combatants;
    const inFog = { ...hero, zoneId: "middle" };
    const aroundCorner = { ...hero, zoneId: "exit" };
    expect(encounterCoverBonus(state, ogre, inFog)).toBe(5);
    expect(canSeeCombatant(state, ogre, inFog)).toBe(false);
    expect(canSeeCombatant(state, inFog, ogre)).toBe(true);
    expect(canTargetCombatant(state, ogre, inFog)).toBe(true);
    expect(canTargetCombatant(state, ogre, inFog, SPELLS.sacred_flame)).toBe(false);
    expect(canTargetCombatant(state, ogre, inFog, SPELLS.fire_bolt)).toBe(true);
    expect(combatAttackMode(inFog, ogre, false, false, 5, state)).toBe("advantage");
    expect(encounterDistance(state, aroundCorner, ogre)).toBe(25);
    expect(encounterEffectDistance(state, aroundCorner, ogre)).toBe(Infinity);
    expect(canTargetCombatant(state, aroundCorner, ogre)).toBe(false);
  });

  it("compares one Stealth roll against each observer's passive Perception", () => {
    const rogue = { ...character, className: "rogue" as const, skills: ["stealth" as const] };
    const state = startCombat({
      characters: [rogue], monsters: [{ kind: "ogre", count: 1 }, { kind: "wolf", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: seq(0.99, 0, 0),
    });
    const hidden = rollCombatHide(state, { ...state.combatants[0], zoneId: "middle" }, rogue, seq(0.3));
    expect(hidden?.roll.total).toBe(10);
    const ogre = state.combatants.find(({ monsterKind }) => monsterKind === "ogre")!;
    expect(hidden?.actor.hiding?.from).toEqual([ogre.id]);
    expect(rollCombatHide(state, state.combatants[0], rogue, seq(0.99))).toBeNull();
    if (!hidden) throw new Error("Expected the rogue to hide in the fog.");
    const moved = resolvePlayerMove({ ...state, combatants: [hidden.actor, ...state.combatants.slice(1)] }, hidden.actor, "party", seq(0.99));
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.reactions).toEqual([]);
    expect(moved.state.combatants[0].hiding).toBeUndefined();
  });

  it("applies Rage to Strength rolls and physical damage, and ends it on an inactive turn", () => {
    const barbarian: Character = { ...character, className: "barbarian", hp: 14, maxHp: 14 };
    const state = startCombat({
      characters: [barbarian], monsters: [{ kind: "goblin", count: 1 }], rng: seq(0.99, 0),
    });
    const [hero, monster] = state.combatants;
    const rager = { ...hero, rage: { expiresRound: 11 } };
    expect(combatCheckMode(rager, "str")).toBe("advantage");
    expect(combatSaveMode(rager, "str")).toBe("advantage");
    expect(resolveCombatDamage(rager, 7, false, seq(), "fire").damage).toBe(7);
    const hit = resolveCombatDamage(rager, 7, false, seq(), "slashing");
    expect(hit.damage).toBe(3);
    expect(hit.target.hp).toBe(11);
    expect(resolveCombatDamage(rager, 28, false, seq(), "piercing").target.rage).toBeUndefined();

    const quiet = { ...state, combatants: [rager, monster] };
    expect(advanceTurn(quiet).state.combatants[0].rage).toBeUndefined();
    const attacked = { ...quiet, turn: { ...combatTurn(quiet), attackedHostile: true } };
    expect(advanceTurn(attacked).state.combatants[0].rage).toEqual(rager.rage);
    const afterDamage = advanceTurn({ ...state, combatants: [hit.target, monster] }).state;
    expect(afterDamage.combatants[0].rage).toEqual(rager.rage);
    expect(afterDamage.combatants[0].tookDamage).toBeUndefined();
  });

  it("limits Extra Attack to the Attack action and resets the count on the next turn", () => {
    const fighter = { ...character, level: 5 };
    const state = startCombat({
      characters: [fighter], monsters: [{ kind: "goblin", count: 1 }], rng: seq(0.99, 0),
    });
    const first = spendWeaponAttack(combatTurn(state), fighter);
    if (!first.ok) throw new Error(first.error);
    const second = spendWeaponAttack(first.turn, fighter);
    if (!second.ok) throw new Error(second.error);
    expect(second.turn.weaponAttacks).toBe(2);
    expect(spendWeaponAttack(second.turn, fighter).ok).toBe(false);
    expect(spendWeaponAttack({ ...combatTurn(state), action: "other" }, fighter).ok).toBe(false);
    const nextHero = advanceTurn(advanceTurn({ ...state, turn: second.turn }).state).state;
    expect(combatTurn(nextHero).weaponAttacks).toBeUndefined();
  });

  it("restores spent Inspiration on a short rest only from level 5", () => {
    const bard: Character = {
      ...character, className: "bard", level: 4,
      supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, inspirationSpent: 1 },
    };
    expect(useSupplies(bard, { kind: "short-rest", revision: 0, hitDice: 0 }).ok).toBe(false);
    const rested = useSupplies({ ...bard, level: 5 }, { kind: "short-rest", revision: 0, hitDice: 0 });
    expect(rested.ok && rested.target.supplies?.inspirationSpent).toBe(0);
    expect(recoverLongRestSupplies(bard).supplies?.inspirationSpent).toBe(0);
  });

  it("keeps Shield active against the next monster and expires it when the hero's turn begins", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 2 }], rng: seq(0, 0.99, 0.9),
    });
    const prepared = () => true;
    const warned = resolveMonsterTurn(combat, seq(0.65), prepared);
    expect(warned?.state.pendingShield?.attack.total).toBe(18);
    expect(warned?.action).toBeNull();
    expect(advanceTurn(warned!.state).state).toBe(warned!.state);
    const noDamage = () => { throw new Error("Shield blocked the original hit"); };
    const shielded = resolveShieldReaction(warned!.state, true, noDamage);
    expect(shielded?.action?.attack).toMatchObject({ hit: false, targetAc: character.ac + 5 });
    const protectedHero = shielded!.state.combatants.find(({ id }) => id === character.id)!;
    expect(protectedHero.reactionSpent).toBe(true);
    expect(protectedHero.shielded).toBe(true);
    const second = resolveMonsterTurn(shielded!.state, seq(0.65), prepared);
    expect(second?.state.pendingShield).toBeUndefined();
    expect(second?.action?.attack).toMatchObject({ hit: false, targetAc: character.ac + 5 });
    const actingHero = second!.state.combatants[second!.state.turnIndex];
    expect(actingHero.id).toBe(character.id);
    expect(actingHero.shielded).toBeUndefined();
    expect(actingHero.reactionSpent).toBe(false);
  });

  it("offers Shield before a monster's Magic Missile damage, but not Uncanny Dodge", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "night_hag", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99) });
    const waiting = resolveMonsterTurn(combat, () => { throw new Error("Magic Missile is waiting for Shield"); }, () => "shield")!;
    expect(waiting.state.pendingReaction).toMatchObject({ kind: "magic-missile-shield", targetId: character.id, slotLevel: 1 });
    expect(waiting.state.turnIndex).toBe(combat.turnIndex);
    const shielded = resolveShieldReaction(waiting.state, true, seq(0, 0, 0))!;
    expect(shielded.spell).toMatchObject({ spell: "magic_missile", damage: 0, targetHp: character.hp });
    const unshielded = resolveMonsterTurn(combat, seq(0, 0, 0), () => "uncanny-dodge")!;
    expect(unshielded.state.pendingReaction).toBeUndefined();
    expect(unshielded.spell).toMatchObject({ spell: "magic_missile", targetHp: character.hp - 6 });
  });

  it("only queues Hellish Rebuke for a visible source in reach and a hero with a reaction left", () => {
    const warlock: Character = { ...character, className: "warlock", preparedSpells: ["hellish_rebuke"] };
    const layout = encounterLayout("open-approach");
    const state = startCombat({ characters: [warlock], monsters: [{ kind: "goblin", count: 1 }],
      layout, rng: seq(0.99, 0) });
    const [hero, source] = state.combatants;
    const offer = (position: CombatState) => offerDamageReactions(position, source.id, [hero.id], () => warlock);
    expect(offer(state).pendingReaction).toMatchObject({ kind: "hellish-rebuke", targetId: hero.id });
    expect(offer({ ...state, combatants: [{ ...hero, reactionSpent: true }, source] }).pendingReaction).toBeUndefined();
    expect(offer({ ...state, combatants: [hero, { ...source, conditions: ["invisible"] }] }).pendingReaction).toBeUndefined();
    const farther = { ...layout, paths: layout.paths.map((path) => ({ ...path, feet: 35 })) };
    expect(offer({ ...state, layout: farther }).pendingReaction).toBeUndefined();
  });

  it("checks concentration against the damage taken and drops it without a roll when the caster is downed", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }], rng: seq(0.99, 0),
    });
    const caster: Combatant = {
      ...combat.combatants[0], hp: 30, maxHp: 30,
      concentration: { id: "spell-1", spell: "shield_of_faith", targetId: character.id, expiresRound: 101, saveModifier: 2 },
    };
    const warded = { ...combat, combatants: [caster, combat.combatants[1]] };
    expect(combatArmorClass(warded, caster)).toBe(caster.ac + 2);
    const maintained = resolveCombatDamage(caster, 25, false, seq(0.46));
    expect(maintained.concentration?.save).toMatchObject({ dc: 12, total: 12, success: true });
    expect(maintained.target.concentration).toEqual(caster.concentration);
    const broken = resolveCombatDamage(caster, 25, false, seq(0));
    expect(broken.concentration?.ended).toBe(true);
    expect(broken.target.concentration).toBeUndefined();
    const noRoll = () => { throw new Error("Constitution save was not needed"); };
    expect(resolveCombatDamage(caster, 0, false, noRoll).target).toEqual(caster);
    expect(resolveCombatDamage(caster, 30, false, noRoll).concentration).toMatchObject({ save: null, ended: true });
    const expired = advanceTurn({ ...warded, turnIndex: 1, round: 100 }).state;
    expect(expired.round).toBe(101);
    expect(expired.combatants[0].concentration).toBeUndefined();
    expect(combatArmorClass(expired, expired.combatants[0])).toBe(caster.ac);
  });

  it("locks the monk tradition and recovers Wholeness of Body only after a long rest", () => {
    const monk: Character = { ...character, className: "monk", level: 3, hp: 1, maxHp: 60 };
    const path = { kind: "archetype", archetype: "open_hand" } as const;
    expect(chooseMartialTraining({ ...monk, level: 2 }, path).ok).toBe(false);
    expect(chooseMartialTraining({ ...monk, className: "fighter" }, path).ok).toBe(false);
    const trained = chooseMartialTraining(monk, path);
    if (!trained.ok) throw Error(trained.error);
    expect(chooseMartialTraining(trained.character, path).ok).toBe(false);
    const heal = { kind: "wholeness-of-body", revision: 0 } as const;
    expect(useSupplies(trained.character, heal).ok).toBe(false);
    const result = useSupplies({ ...trained.character, level: 6 }, heal);
    if (!result.ok) throw Error(result.error);
    expect(result.target.hp).toBe(19);
    expect(useSupplies(result.target, heal).ok).toBe(false);
    const rest = useSupplies(result.target, { kind: "short-rest", hitDice: 1, revision: 1 }, seq(0));
    if (!rest.ok) throw Error(rest.error);
    expect(useSupplies(rest.target, { ...heal, revision: 2 }).ok).toBe(false);
    expect(recoverLongRestSupplies(rest.target).supplies?.wholenessSpent).toBeUndefined();
  });

  it("uses Second Wind once per rest and restores only the eligible Hit Dice on a long rest", () => {
    const fighter = { ...character, hp: 3, level: 5, supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 5 } };
    const wind = useSupplies(fighter, { kind: "second-wind", revision: 0 }, seq(0));
    expect(wind.ok).toBe(true);
    if (!wind.ok) return;
    expect(wind.target.hp).toBe(9);
    expect(useSupplies(wind.target, { kind: "second-wind", revision: 1 }).ok).toBe(false);
    const rested = useSupplies(wind.target, { kind: "short-rest", revision: 1, hitDice: 0 });
    expect(rested.ok).toBe(true);
    if (!rested.ok) return;
    expect(rested.target.supplies?.secondWindSpent).toBe(false);
    expect(rested.target.supplies?.hitDiceSpent).toBe(5);
    expect(recoverLongRestSupplies(rested.target).supplies?.hitDiceSpent).toBe(3);
  });

  it("charges climbing movement and gives imported climbers a viable shortcut", () => {
    const layout = encounterLayout("rocky-escarpment");
    const start = (kind: "giant_lizard" | "wolf") => startCombat({
      characters: [character], monsters: [{ kind, count: 1 }], layout, rng: seq(0, 0.99),
    });
    const combat = start("giant_lizard");
    const [lizard, hero] = combat.combatants;
    const climb = (actor: Combatant) => encounterDestinations(combat, { ...actor, zoneId: "middle" })
      .find(({ zoneId }) => zoneId === "enemy");
    expect(climb(hero)).toMatchObject({ feet: 20, moveCost: 40, movement: 30 });
    expect(climb(lizard)).toMatchObject({ feet: 20, moveCost: 20, movement: 30 });
    const base = { ...hero, zoneId: "middle" };
    expect(moveCombatant(combat, base, "enemy").ok).toBe(false);
    expect(resolveMonsterTurn(combat, seq(0, 0))?.state.combatants.find(({ id }) => id === lizard.id)?.zoneId).toBe("party");
    const moved = resolveMonsterTurn(start("wolf"), seq(0, 0));
    expect(moved?.state.combatants.find(({ kind }) => kind === "monster")?.zoneId).toBe("party");
    expect(moved?.log).toContain("moves 40 ft");
  });

  it("lets both scorpion claws hold separate creatures before the sting", () => {
    const hero = { ...character, hp: 60, maxHp: 60 };
    const combat = startCombat({
      characters: [hero, { ...hero, id: "ally" }], monsters: [{ kind: "giant_scorpion", count: 1 }], rng: seq(0.2, 0, 0.99),
    });
    const scorpion = combat.combatants[0];
    const first = resolveMonsterTurn(combat, seq(0.9, 0));
    const second = resolveMonsterTurn(first!.state, seq(0.9, 0));
    expect(first?.log).toContain("Claw (1/3)");
    expect(second?.log).toContain("Claw (2/3)");
    expect(second?.state.combatants.filter(({ grapple }) => grapple?.sourceId === scorpion.id)).toHaveLength(2);
    const third = resolveMonsterTurn(second!.state, seq(0.9, 0, 0, 0, 0, 0, 0));
    expect(third?.log).toContain("Sting (3/3)");
    expect(third?.action?.poison?.save.success).toBe(false);
  });

  it("ends a constrictor's grapple when Thunderwave pushes it out of reach", () => {
    const wizard = { ...character, className: "wizard" as const };
    const combat = startCombat({
      characters: [wizard, { ...character, id: "ally" }], monsters: [{ kind: "constrictor_snake", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.5, 0),
    });
    const [caster, ally, snake] = combat.combatants;
    combat.combatants = [
      caster,
      { ...ally, conditions: ["grappled"], grapple: { sourceId: snake.id, escapeDc: 14, reach: 5, restrains: true, slowsMovement: true } },
      { ...snake, zoneId: "middle" },
    ];
    const spell = resolveSpellBurst(combat, wizard, SPELLS.thunderwave, "middle", 1, () => 0, seq(0, 0, 0.99, 0));
    expect(spell?.results).toMatchObject([
      { targetId: ally.id, save: { success: true } },
      { targetId: snake.id, save: { success: false }, pushedTo: "enemy", pushedFeet: 5 },
    ]);
    const freed = spell!.state.combatants[1];
    expect(freed.grapple).toBeUndefined();
    expect(combatConditions(freed)).not.toContain("restrained");
  });

  it("renews upcast Heroism separately on each turn and clears its pools when concentration breaks", () => {
    const bard = { ...character, className: "bard" as const, abilities: { ...character.abilities, cha: 16 } };
    const ally = { ...character, id: "ally" };
    const combat = startCombat({
      characters: [bard, ally], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0.5, 0),
    });
    combat.combatants[1].conditions = ["frightened"];
    const cast = resolveSpellGroup(combat, bard, SPELLS.heroism, 2, [bard.id, ally.id], () => 0);
    expect(cast.ok).toBe(true);
    if (!cast.ok) return;
    expect(cast.state.combatants[1].temporaryHp).toBeUndefined();
    expect(combatConditions(cast.state.combatants[1])).not.toContain("frightened");
    const allyTurn = advanceTurn(cast.state).state;
    const recipient = allyTurn.combatants[1];
    expect(recipient.temporaryHp?.amount).toBe(3);
    const hit = resolveCombatDamage(recipient, 2, false, seq());
    expect(hit).toMatchObject({ absorbed: 2, target: { hp: ally.hp, temporaryHp: { amount: 1 } } });
    const next = advanceTurn(advanceTurn({
      ...allyTurn, combatants: [allyTurn.combatants[0], hit.target, allyTurn.combatants[2]],
    }).state).state;
    expect(next.combatants[0].temporaryHp?.amount).toBe(3);
    const failed = resolveCombatDamage(next.combatants[0], 2, false, seq(0));
    expect(failed).toMatchObject({ absorbed: 2, concentration: { ended: true }, target: { hp: bard.hp } });
    const ended = reconcileSpellConditions({ ...next, combatants: [failed.target, ...next.combatants.slice(1)] });
    expect(ended.combatants.every(({ temporaryHp, heroism }) => !temporaryHp && !heroism?.length)).toBe(true);
    expect(combatConditions(ended.combatants[1])).toContain("frightened");
  });

  it("uses a blink dog's teleport before a bite and saves the recharge after a reaction", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "blink_dog", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const [dog, hero] = combat.combatants;
    const pending = resolveMonsterTurn(combat, seq(0.8), () => "shield");
    expect(pending?.teleport).toMatchObject({ monsterId: dog.id, zoneId: "party", distance: 40 });
    expect(pending?.state.combatants[0].teleportSpent).toBe(true);
    expect(pending?.state.pendingShield?.targetId).toBe(hero.id);
    const bite = resolveShieldReaction(pending!.state, false, seq(0));
    expect(bite?.action).toMatchObject({ attack: { damage: { expression: "1d6+1" } }, targetId: hero.id });
    expect(bite?.teleport).toBeUndefined();
    expect(bite?.state.turnIndex).toBe(1);
    const recharged = resolveMonsterTurn(advanceTurn(bite!.state).state, seq(0.5));
    expect(recharged?.recharge).toMatchObject({ ability: "Teleport", recharged: true });
    expect(recharged?.state.combatants[0].teleportSpent).toBeUndefined();

    const wounded = { ...combat, combatants: [{ ...dog, hp: 1, zoneId: "party" }, hero] };
    const withdrew = resolveMonsterTurn(wounded, seq(0));
    expect(withdrew?.action?.attack.hit).toBe(false);
    expect(withdrew?.teleport).toMatchObject({ monsterId: dog.id });
    expect(withdrew?.state.combatants[0].zoneId).not.toBe("party");
  });

  it("upcasts Circle of Death across clear zones and applies Shatter's material-specific save", () => {
    const wizard = { ...character, className: "wizard" as const, level: 15 };
    const state = startCombat({
      characters: [wizard], monsters: [{ kind: "stone_sentinel", count: 1 }, { kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: seq(0.99, 0.4, 0),
    });
    const [caster, sentinel, ogre] = state.combatants;
    state.combatants = [caster, sentinel, { ...ogre, zoneId: "exit" }];
    const circle = resolveSpellBurst(state, wizard, SPELLS.circle_of_death, "enemy", 7, () => 0, seq(...Array(10).fill(0), 0.99, 0));
    expect(circle?.damageParts).toMatchObject([{ type: "necrotic", roll: { expression: "10d6" } }]);
    expect(circle?.results).toMatchObject([
      { targetId: caster.id, save: { success: true }, damage: 5 },
      { targetId: sentinel.id, save: { success: false } },
    ]);
    const shatter = resolveSpellBurst(state, wizard, SPELLS.shatter, "enemy", 2, () => 0, seq(0, 0, 0, 0.99, 0));
    expect(shatter?.results).toMatchObject([
      { targetId: sentinel.id, save: { mode: "disadvantage", success: false }, damage: 3 },
    ]);
  });

  it("uses Dimension Door to bypass a sight-blocked corner with one nearby companion", () => {
    const caster = { ...character, lineage: { key: "rock_gnome" } as const };
    const larger = { ...character, id: "larger" };
    const smaller = { ...caster, id: "smaller" };
    const combat = startCombat({
      characters: [caster, larger, smaller], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: seq(0.99, 0.6, 0.3, 0),
    });
    combat.turn = { ...combatTurn(combat), movementSpent: 10 };
    const [actor] = combat.combatants;
    expect(resolveSpellTeleport(combat, actor, SPELLS.misty_step, "exit")).toBeNull();
    expect(resolveSpellTeleport(combat, actor, SPELLS.dimension_door, "exit", larger.id)).toBeNull();
    const teleport = resolveSpellTeleport(combat, actor, SPELLS.dimension_door, "exit", smaller.id);
    expect(teleport?.state.combatants.map(({ zoneId }) => zoneId)).toEqual(["exit", "party", "exit", "enemy"]);
    expect(teleport?.state.turn?.movementSpent).toBe(10);
  });

  it("distinguishes an aimed line from a cone in a branching layout", () => {
    const wizard = { ...character, className: "wizard" as const, level: 9 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "ogre", count: 3 }],
      layout: encounterLayout("rocky-escarpment"), rng: seq(0.99, 0.2, 0.1, 0),
    });
    const [actor, front, switchback, rear] = combat.combatants;
    combat.combatants = [actor, front, { ...switchback, zoneId: "ramp" }, { ...rear, zoneId: "exit" }];
    const bolt = SPELLS.lightning_bolt;
    expect(spellAreaOrigins(combat, actor, bolt).map(({ id }) => id)).toContain("enemy");
    expect(spellAreaOrigins(combat, actor, bolt).map(({ id }) => id)).not.toContain("middle");
    expect(spellAreaTargets(combat, "enemy", bolt).map(({ id }) => id)).toEqual([front.id]);
    expect(spellAreaTargets(combat, "middle", SPELLS.cone_of_cold).map(({ id }) => id)).toEqual([front.id, switchback.id]);
    expect(spellAreaTargets(combat, "middle", SPELLS.burning_hands)).toEqual([]);
  });

  it("uses a winter wolf's cone across zones, recharges it, and checks Snow Camouflage", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const heroes = [hero, { ...hero, id: "ally" }];
    const combat = startCombat({
      characters: heroes, monsters: [{ kind: "winter_wolf", count: 1 }],
      layout: encounterLayout("snowbound-pass"), rng: seq(0, 0.1, 0.99),
    });
    const wolf = combat.combatants[0];
    expect(rollMonsterStealth(wolf, seq(0, 0.99), combat).mode).toBe("advantage");
    expect(rollMonsterStealth({ ...wolf, zoneId: "exit" }, seq(0, 0.99), combat).mode).toBe("normal");
    combat.combatants = combat.combatants.map((actor) => actor.id === "ally" ? { ...actor, zoneId: "middle" } : actor);
    const breathed = resolveMonsterTurn(combat, seq(0.5, 0.5, 0.5, 0.5, 0, 0));
    expect(breathed?.breath).toMatchObject({ ability: "Cold Breath", damageRoll: { expression: "4d8" } });
    expect(breathed?.breath?.targets.map(({ targetId }) => targetId)).toEqual(["ally", character.id]);
    expect(breathed?.state.combatants[0].breathSpent).toBe(true);
    const recovered = advanceTurn(advanceTurn(breathed!.state).state).state;
    expect(resolveMonsterTurn(recovered, seq(0.8))?.recharge).toMatchObject({ ability: "Cold Breath", recharged: true });
  });

  it("doubles a hell hound's bite and fire dice on a critical hit", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "hell_hound", count: 1 }], rng: seq(0, 0.99),
    });
    const [hound, target] = combat.combatants;
    const spent: CombatState = {
      ...combat, turn: { ...combatTurn(combat), rechargeChecked: true }, combatants: [{ ...hound, breathSpent: true }, target],
    };
    const result = resolveMonsterTurn(spent, seq(0.99, 0, 0, 0, 0, 0, 0));
    expect(result?.action).toMatchObject({
      attack: { critical: true, damage: { expression: "2d8+3" } },
      extraDamage: { type: "fire", roll: { expression: "4d6" }, damage: 4 },
      damage: 9,
    });
  });

  it("uses swim speed for a flooded shortcut while land creatures take the footbridge", () => {
    const start = (kind: "poisonous_snake" | "wolf") => startCombat({
      characters: [character], monsters: [{ kind, count: 1 }], layout: encounterLayout("flooded-crossing"), rng: seq(0, 0.99),
    });
    const combat = start("poisonous_snake");
    const snake = combat.combatants[0];
    const hero = { ...combat.combatants[1], zoneId: snake.zoneId };
    expect(encounterDestinations(combat, hero).find(({ swim }) => swim)?.moveCost).toBe(20);
    expect(encounterDestinations(combat, snake).find(({ swim }) => swim)?.moveCost).toBe(10);
    expect(resolveMonsterTurn(combat, seq(0))?.log).toContain("moves 20 ft");
    expect(resolveMonsterTurn(start("wolf"), seq(0))?.log).toContain("moves 30 ft");
  });

  it("uses a flight-only shortcut at flying speed and leaves the ground route available", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "eagle", count: 1 }],
      layout: encounterLayout("broken-bridge"), rng: seq(0, 0.99),
    });
    const [eagle, hero] = combat.combatants;
    expect(encounterDestinations(combat, eagle).find(({ fly }) => fly)).toMatchObject({
      zoneId: "party", flying: true, moveCost: 20, movement: 60,
    });
    expect(encounterDestinations(combat, { ...eagle, conditions: ["prone"] }).some(({ fly }) => fly)).toBe(false);
    expect(moveCombatant(combat, hero, "enemy").ok).toBe(false);
    expect(encounterDestinations(combat, hero).some(({ zoneId }) => zoneId === "bend")).toBe(true);
    expect(encounterEffectDistance(combat, eagle, hero)).toBe(20);
    const result = resolveMonsterTurn(combat, seq(0.9));
    expect(result?.state.combatants[0].zoneId).toBe("party");
    expect(result?.log).toContain("moves 20 ft");
  });

  it("lets an owl fly out of reach without offering the opportunity attack a hawk would provoke", () => {
    const takeTurn = (kind: "owl" | "hawk") => {
      const combat = startCombat({
        characters: [character, { ...character, id: "scout" }], monsters: [{ kind, count: 1 }],
        layout: encounterLayout("broken-bridge"), rng: seq(0, 0, 0.99),
      });
      const [bird] = combat.combatants;
      combat.combatants = combat.combatants.map((actor) => actor.id === "scout"
        ? { ...actor, zoneId: "enemy", hiding: { from: [bird.id], stealth: 25 } } : actor);
      return resolveMonsterTurn(combat, seq(0.9), undefined, undefined, () => true);
    };
    expect(takeTurn("hawk")?.state.pendingReaction).toMatchObject({ kind: "opportunity", targetId: "scout" });
    const owl = takeTurn("owl");
    expect(owl?.state.pendingReaction).toBeUndefined();
    expect(owl?.state.combatants[0].zoneId).toBe("party");
  });

  it("lets a bat sense a creature in darkness through Echolocation until deafened", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "bat", count: 1 }],
      layout: encounterLayout("unlit-cavern"), rng: seq(0, 0.99),
    });
    const [bat, hero] = combat.combatants;
    const nearby = { ...hero, zoneId: "middle" };
    expect(canSeeCombatant(combat, bat, hero)).toBe(false);
    expect(canSeeCombatant(combat, bat, nearby)).toBe(true);
    expect(canSeeCombatant(combat, { ...bat, conditions: ["deafened"] }, nearby)).toBe(false);
  });

  it("limits the earthen shortcut to burrowers and blocks line of effect through it", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "badger", count: 1 }],
      layout: encounterLayout("earthen-bank"), rng: seq(0, 0.99),
    });
    const [badger, hero] = combat.combatants;
    const shortcut = encounterDestinations(combat, badger).find(({ burrow }) => burrow);
    expect(shortcut).toMatchObject({ zoneId: "party", moveCost: 5, movement: 5 });
    expect(encounterDestinations(combat, hero).map(({ zoneId }) => zoneId)).toEqual(["exit", "bend"]);
    expect(moveCombatant(combat, hero, "enemy").ok).toBe(false);
    expect(encounterEffectDistance(combat, hero, badger)).toBe(Infinity);
    expect(canSeeCombatant(combat, hero, badger)).toBe(false);

    const spent = { ...combat, turn: { ...combatTurn(combat), movementSpent: 5 } };
    expect(moveCombatant(spent, badger, "party").ok).toBe(false);
    const result = resolveMonsterTurn(combat, seq(0.9));
    expect(result?.state.combatants[0].zoneId).toBe("party");
    expect(result?.log).toContain("moves 5 ft");
    expect(result?.action).toMatchObject({ targetId: hero.id, damage: 1 });
  });

  it("spends a goat's charge only after a direct 20-foot approach", () => {
    const start = (layout: "open-approach" | "close-quarters") => startCombat({
      characters: [character], monsters: [{ kind: "goat", count: 1 }], layout: encounterLayout(layout), rng: seq(0, 0.99),
    });
    const charged = resolveMonsterTurn(start("open-approach"), seq(0.9, 0, 0, 0));
    expect(charged?.action).toMatchObject({
      damage: 3, extraDamage: { damage: 1 }, knockdown: { dc: 10, save: { success: false } },
    });
    expect(charged?.state.combatants.find(({ id }) => id === character.id)?.conditions).toContain("prone");
    expect(charged?.state.turn?.chargeFrom).toBeUndefined();
    const stationary = resolveMonsterTurn(start("close-quarters"), seq(0.9, 0));
    expect(stationary?.action?.damage).toBe(2);
    expect(stationary?.action?.knockdown).toBeUndefined();
    const goat = start("open-approach").combatants[0];
    expect(combatSaveMode(goat, "str", "prone")).toBe("advantage");
    expect(combatSaveMode(goat, "dex")).toBe("normal");
  });

  it("restricts underwater attacks and halves fire damage only while submerged", () => {
    const state = startCombat({ characters: [character], monsters: [{ kind: "quipper", count: 1 }],
      layout: encounterLayout("submerged-grotto"), rng: seq(0.99, 0) });
    const [hero, fish] = state.combatants;
    const dry = { ...hero, zoneId: "exit" };
    const bow = { name: "Shortbow", range: 80, longRange: 320 };
    expect(weaponDistanceLimit(state, hero, bow)).toBe(80);
    expect(weaponDistanceLimit(state, dry, bow)).toBe(320);
    expect(underwaterDisadvantage(state, hero, bow)).toBe(true);
    expect(underwaterDisadvantage(state, hero, { name: "Light Crossbow", range: 80 })).toBe(false);
    expect(underwaterDisadvantage(state, hero, { name: "Spear (one-handed)" })).toBe(false);
    expect(underwaterDisadvantage(state, hero, { name: "Longsword" })).toBe(true);
    expect(underwaterDisadvantage(state, fish, { name: "Bite" })).toBe(false);
    expect(resolveCombatDamage(hero, 7, false, seq(0), "fire", state).damage).toBe(3);
    expect(resolveCombatDamage(dry, 7, false, seq(0), "fire", state).damage).toBe(7);
  });

  it("keeps swim-only creatures in water, gives quippers Blood Frenzy, and leaves sea horses harmless", () => {
    const start = (kind: "quipper" | "sea_horse", hp = character.maxHp) => startCombat({
      characters: [{ ...character, hp }], monsters: [{ kind, count: 1 }],
      layout: encounterLayout("submerged-grotto"), rng: seq(0, 0.99),
    });
    const wounded = start("quipper", character.maxHp - 1);
    const fish = wounded.combatants[0];
    expect(encounterDestinations(wounded, { ...fish, zoneId: "party" }).map(({ zoneId }) => zoneId)).toEqual(["middle"]);
    expect(resolveMonsterTurn(wounded, seq(0.1, 0.9))?.action?.attack.attack.mode).toBe("advantage");
    expect(resolveMonsterTurn(start("quipper"), seq(0.9))?.action?.attack.attack.mode).toBe("normal");
    const fleeing = resolveMonsterTurn(start("sea_horse"));
    expect(fleeing?.action).toBeNull();
    expect(fleeing?.state.combatants[0].withdrawn).toBe(true);
    expect(fleeing?.outcome).toBe("victory");
  });

  it("gives octopuses underwater camouflage and grapples without restraining", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "octopus", count: 1 }],
      layout: encounterLayout("submerged-grotto"), rng: seq(0, 0.99),
    });
    const [octopus, hero] = combat.combatants;
    expect(rollMonsterStealth(octopus, seq(0, 0.99), combat).mode).toBe("advantage");
    expect(rollMonsterStealth({ ...octopus, zoneId: "exit" }, seq(0), combat).mode).toBe("normal");
    const result = resolveMonsterTurn(combat, seq(0.9));
    expect(result?.action?.grapple).toEqual({ escapeDc: 10, restrained: false });
    expect(result?.state.combatants.find(({ id }) => id === hero.id)?.grapple?.sourceId).toBe(octopus.id);
  });

  it("applies and clears homunculus venom and negates spider poison on a successful save", () => {
    const start = (kind: "homunculus" | "spider") => startCombat({
      characters: [character], monsters: [{ kind, count: 1 }], layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const venom = resolveMonsterTurn(start("homunculus"), seq(0.9, 0, 0.4));
    const poisoned = venom?.state.combatants.find(({ id }) => id === character.id)!;
    expect(venom?.action?.venom).toMatchObject({ unconscious: true, rounds: 50, save: { dc: 10 } });
    expect(combatConditions(poisoned)).toEqual(expect.arrayContaining(["poisoned", "unconscious", "prone"]));
    expect(combatConditions(clearCombatConditions(poisoned, ["poisoned"]).actor)).toEqual(["prone"]);

    expect(resolveMonsterTurn(start("spider"), seq(0.9, 0.9, 0.9))?.action?.poison)
      .toMatchObject({ damage: 0, save: { success: true } });
    expect(resolveMonsterTurn(start("spider"), seq(0.9, 0, 0.9))?.action?.poison)
      .toMatchObject({ damage: 4, save: { success: false } });
  });

  it("lets a lemure see through magical darkness within its darkvision range", () => {
    const layout = encounterLayout("open-approach");
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "lemure", count: 1 }],
      layout: { ...layout, zones: layout.zones.map((zone) => ({ ...zone, darkness: "magical" })) },
      rng: seq(0, 0.99),
    });
    const [lemure, hero] = combat.combatants;
    expect(canSeeCombatant(combat, lemure, hero)).toBe(true);
    expect(canSeeCombatant(combat, hero, lemure)).toBe(false);
  });

  it("applies Devil’s Sight independently of darkvision, with a 120-foot limit", () => {
    const warlock: Character = { ...character, className: "warlock", level: 2 };
    const trained = useSupplies(warlock, { kind: "invocation", invocation: "devils_sight", revision: warlock.supplies?.revision ?? 0 });
    expect(trained.ok).toBe(true);
    if (!trained.ok) throw new Error(trained.error);
    const layout = encounterLayout("close-quarters");
    const encounter = (feet: number, darkness: "natural" | "magical") => startCombat({
      characters: [trained.target], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...layout, paths: [{ from: layout.partyStart, to: layout.enemyStart, feet }],
        zones: layout.zones.map(zone => ({ ...zone, darkness })) },
      rng: seq(0, 0.99),
    });
    for (const darkness of ["natural", "magical"] as const) {
      const combat = encounter(120, darkness);
      const [foe, hero] = combat.combatants;
      expect(hero.devilsSight).toBe(true);
      expect(canSeeCombatant(combat, hero, foe)).toBe(true);
      expect(canSeeCombatant(combat, hero, { ...foe, conditions: ["invisible"] })).toBe(false);
      const beyond = encounter(125, darkness);
      expect(canSeeCombatant(beyond, beyond.combatants[1], beyond.combatants[0])).toBe(false);
    }
  });

  it("keeps a shrieker stationary and sounding for its rolled tail after the disturbance leaves", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "shrieker", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const [fungus, hero] = combat.combatants;
    const nearby = { ...combat, combatants: [fungus, { ...hero, zoneId: "middle" }] };
    const started = resolveMonsterTurn(nearby, seq(0))!;
    expect(started.action).toBeNull();
    expect(started.log).toContain("begins shrieking");
    expect(started.state.combatants[0]).toMatchObject({ zoneId: "enemy", shriek: {} });
    const moved = { ...started.state, combatants: [started.state.combatants[0], hero] };
    const lastShriek = resolveMonsterTurn(advanceTurn(moved).state, seq(0))!;
    expect(lastShriek.state.combatants[0].shriek).toEqual({ tail: 0 });
    const quiet = resolveMonsterTurn(advanceTurn(lastShriek.state).state, seq(0))!;
    expect(quiet.log).toContain("stops shrieking");
    expect(quiet.state.combatants[0].shriek).toBeUndefined();
  });

  it("moves an attached stirge with its target and detaches after draining at least 10 HP", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "stirge", count: 1 }], layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const attached = resolveMonsterTurn(combat, seq(0.9, 0))!;
    const [stirge, target] = attached.state.combatants;
    expect(stirge).toMatchObject({ zoneId: target.zoneId, bloodDrain: { targetId: target.id, drained: 0 } });
    expect(attachedStirgesInReach(attached.state, target)).toEqual([stirge]);
    const moved = resolvePlayerMove(attached.state, target, "exit", seq(0.9));
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.reactions).toEqual([]);
    expect(moved.state.combatants[0].zoneId).toBe("exit");
    const drained = resolveMonsterTurn(advanceTurn(moved.state).state, seq(0.9))!;
    expect(drained.state.combatants[0].bloodDrain?.drained).toBe(7);
    const detached = resolveMonsterTurn(advanceTurn(drained.state).state, seq(0.9))!;
    expect(detached.state.combatants[0].bloodDrain).toBeUndefined();
    expect(detached.log).toContain("and detaches");
  });

  it("lets a boar survive one finishing blow of at most 7 damage", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "boar", count: 1 }], rng: seq(0, 0.99) });
    const boar = { ...combat.combatants[0], hp: 5 };
    const first = resolveCombatDamage(boar, 7);
    expect(first).toMatchObject({ relentless: true, target: { hp: 1, relentlessSpent: true } });
    expect(resolveCombatDamage(first.target, 1).target.hp).toBe(0);
    expect(resolveCombatDamage(boar, 8).target.hp).toBe(0);
  });

  it("follows a panther's charging claw with a bonus-action bite only if the target falls prone", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "panther", count: 1 }], layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const pinned = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(pinned.log).toContain("with Claw");
    expect(pinned.action?.knockdown).toMatchObject({ dc: 12, save: { success: false } });
    expect(pinned.state.turn?.pounceTargetId).toBe(hero.id);
    const bite = resolveMonsterTurn(pinned.state, seq(0.9, 0))!;
    expect(bite.log).toContain("with Bite");
    expect(bite.state.combatants[bite.state.turnIndex].id).toBe(hero.id);
    const stood = resolveMonsterTurn(combat, seq(0.9, 0, 0.9))!;
    expect(stood.action?.knockdown?.save?.success).toBe(true);
    expect(stood.state.turn?.pounceTargetId).toBeUndefined();
  });

  it("wakes a hero hit by sprite venom when they take damage, keeping the poison", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "sprite", count: 1 }], layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const result = resolveMonsterTurn(combat, seq(0.9, 0))!;
    expect(result.action?.venom).toMatchObject({ unconscious: true, rounds: 10 });
    const poisoned = result.state.combatants[1];
    expect(venomSleepTargets(result.state, { ...poisoned, id: "helper" })).toEqual([poisoned]);
    const immune = resolveCombatDamage(poisoned, 0);
    expect(immune.target.venom?.sleepUntilRound).toBe(11);
    const awake = resolveCombatDamage(poisoned, 1).target;
    expect(combatConditions(awake)).toContain("poisoned");
    expect(combatConditions(awake)).not.toContain("unconscious");
  });

  it("weakens a swarm at half HP, requires it to enter the target's zone, and prevents recovery", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "swarm_of_ravens", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const swarm = { ...combat.combatants[0], hp: 12 };
    const state = { ...combat, combatants: [swarm, combat.combatants[1]] };
    const result = resolveMonsterTurn(state, seq(0.9, 0.4))!;
    expect(result.state.combatants[0].zoneId).toBe("party");
    expect(result.action?.attack.damage?.expression).toBe("1d6");
    expect(healHero(swarm, 4)).toBe(swarm);
    expect(grantTemporaryHp(swarm, { amount: 4, expiresRound: 11 })).toBe(swarm);
  });

  it("rolls a violet fungus's attack count once for its turn", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "violet_fungus", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const first = resolveMonsterTurn(combat, seq(0.9, 0, 0.6))!;
    expect(first.state.turn).toMatchObject({ monsterAttacks: 1, monsterAttackLimit: 3 });
    const second = resolveMonsterTurn(first.state, seq(0.9, 0, 0))!;
    expect(second.state.turn).toMatchObject({ monsterAttacks: 2, monsterAttackLimit: 3 });
    const third = resolveMonsterTurn(second.state, seq(0.9, 0, 0))!;
    expect(third.state.turn?.monsterAttackLimit).toBeUndefined();
    expect(third.state.combatants[third.state.turnIndex].id).toBe(hero.id);
  });

  it("adds hobgoblin Martial Advantage only when an active ally threatens the target", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "hobgoblin", count: 1 }, { kind: "guard", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99, 0),
    });
    const allyPlaced = combat.combatants.map((actor) => actor.monsterKind === "guard" ? { ...actor, zoneId: "party" } : actor);
    const supported = resolveMonsterTurn({ ...combat, combatants: allyPlaced }, seq(0.9, 0, 0, 0))!;
    expect(supported.log).toContain("Martial Advantage adds 2");
    expect(supported.action?.extraDamage?.damage).toBe(2);
    const stunned = allyPlaced.map((actor) => actor.monsterKind === "guard" ? { ...actor, conditions: ["stunned"] } : actor);
    expect(resolveMonsterTurn({ ...combat, combatants: stunned }, seq(0.9, 0))?.action?.extraDamage).toBeUndefined();
  });

  it("lets an orc use Aggressive to close beyond its walking budget before attacking", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "orc", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const result = resolveMonsterTurn(combat, seq(0.9, 0))!;
    expect(result.log).toContain("uses Aggressive");
    expect(result.log).toContain("moves 40 ft");
    expect(result.log).toContain("with Greataxe");
  });

  it("uses swim movement for a giant sea horse's charge and lets a warhorse follow up with Hooves", () => {
    const hero = { ...character, hp: 80, maxHp: 80 };
    const seaCombat = startCombat({
      characters: [hero], monsters: [{ kind: "giant_sea_horse", count: 1 }],
      layout: encounterLayout("submerged-grotto"), rng: seq(0, 0.99),
    });
    const seaCharge = resolveMonsterTurn(seaCombat, seq(0.9, 0, 0, 0, 0))!;
    expect(seaCharge.action).toMatchObject({ extraDamage: { damage: 2 }, knockdown: { dc: 11 } });
    const landCombat = startCombat({
      characters: [hero], monsters: [{ kind: "warhorse", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const landed = resolveMonsterTurn(landCombat, seq(0.9, 0, 0, 0))!;
    expect(landed.state.turn?.pounceTargetId).toBe(hero.id);
    const followUp = resolveMonsterTurn(landed.state, seq(0.9, 0.9, 0, 0))!;
    expect(followUp.log).toContain("with Hooves");
    expect(followUp.state.turn?.pounceTargetId).toBeUndefined();
  });

  it("keeps earlier automatic saves and both dice when the next save offers Indomitable", () => {
    const hero = { ...character, level: 9 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "wolf", count: 1 }], rng: seq(0.99, 0) });
    const actor = combat.combatants[0];
    actor.repeatingPoison = { dc: 10, saveModifier: 2, expiresRound: 8 };
    actor.monsterAilments = [{ effect: "blinding_breath", condition: "blinded", dc: 15, saveModifier: 1, expiresRound: 8 }];
    actor.conditions.push("restrained");
    const held = resolveEndTurnConditionSaves(combat, seq(0.95, 0.9, 0.1), hero);
    const prompt = held.state.pendingReaction;
    if (prompt?.kind !== "save" || !prompt.failed || !prompt.endTurn) throw Error("Missing reroll");
    expect(prompt.failed).toMatchObject({ mode: "disadvantage", natural: 3, discarded: 19 });
    expect(prompt.endTurn.completed).toMatchObject([{ key: "poison", natural: 20 }]);
    expect(pendingEndSave(held.state, prompt)?.key).toBe("blinding_breath");
    expect(pendingEndSave(held.state, { ...prompt, endTurn: { ...prompt.endTurn, completed: [] } })).toBeNull();
    expect(pendingEndSave(held.state, { ...prompt, failed: { ...prompt.failed, discarded: 1 } })).toBeNull();
    const passed = resumeEndTurnSave(held.state, hero, prompt, { ...prompt.failed, discarded: 19, total: 4 },
      () => { throw Error("No extra roll"); });
    expect(passed.state.turnIndex).toBe(1);
    expect(passed.conditionSaves).toMatchObject([{ save: { natural: 20, success: true } },
      { save: { natural: 3, discarded: 19, success: false } }]);
    expect(passed.state.combatants[0].repeatingPoison).toBeUndefined();
    expect(passed.state.combatants[0].monsterAilments).toHaveLength(1);
  });

  it("allows a repeat save against a deep gnome's dart without curing an independent venom", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "deep_gnome_svirfneblin", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const poisoned = resolveMonsterTurn(combat, seq(0.9, 0.9, 0, 0))!;
    const victim = poisoned.state.combatants[1];
    expect(combatSaveMode(combat.combatants[0], "wis", "spell")).toBe("advantage");
    expect(combatSaveMode(combat.combatants[0], "con", "spell")).toBe("normal");
    expect(victim.repeatingPoison).toMatchObject({ dc: 12, expiresRound: 11 });
    const advance = advanceTurn({ ...poisoned.state, combatants: [poisoned.state.combatants[0],
      { ...victim, venom: { expiresRound: 11 } }] }, seq(0.9));
    expect(advance.conditionSaves?.[0]).toMatchObject({ effect: "poison", save: { success: true } });
    expect(advance.state.combatants[1].repeatingPoison).toBeUndefined();
    expect(combatConditions(advance.state.combatants[1])).toContain("poisoned");
  });

  it("stabilizes a hero only if the giant wasp's poison dealt the finishing damage", () => {
    const attack = (hp: number) => {
      const combat = startCombat({
        characters: [{ ...character, hp, maxHp: 8 }], monsters: [{ kind: "giant_wasp", count: 1 }],
        layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
      });
      return resolveMonsterTurn(combat, seq(0.9, 0, 0, 0.9, 0.9, 0.9))!;
    };
    const result = attack(4);
    const victim = result.state.combatants[1];
    expect(victim).toMatchObject({ hp: 0, life: { status: "stable" }, venom: { paralyzedUntilRound: 601 } });
    expect(combatConditions(heal(victim, 1))).toEqual(expect.arrayContaining(["poisoned", "paralyzed"]));
    expect(combatConditions(clearCombatConditions(victim, ["poisoned"]).actor)).not.toContain("paralyzed");
    expect(attack(2).state.combatants[1].venom).toBeUndefined();
  });

  it("restrains on a cockatrice bite and resolves petrification only on the follow-up save", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "cockatrice", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: seq(0, 0.99),
    });
    const bitten = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(bitten.action?.ailment?.condition).toBe("restrained");
    const escaped = advanceTurn(bitten.state, seq(0.99));
    expect(combatConditions(escaped.state.combatants[1])).not.toContain("restrained");
    const petrified = advanceTurn(bitten.state, seq(0));
    expect(petrified.conditionSaves?.[0]).toMatchObject({ effect: "cockatrice_bite", petrified: true });
    const victim = petrified.state.combatants[1];
    expect(combatConditions(victim)).toContain("petrified");
    expect(combatConditions(victim)).not.toContain("restrained");
    expect(resolveCombatDamage(victim, 6, false, seq(0), "slashing").damage).toBe(3);
    expect(resolveCombatDamage(victim, 6, false, seq(0), "poison").damage).toBe(0);
  });

  it("uses ghoul paralysis against a human but not an elf", () => {
    const create = (hero: Character) => startCombat({
      characters: [hero], monsters: [{ kind: "ghoul", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: seq(0, 0.99),
    });
    const human = resolveMonsterTurn(create(character), seq(0.9, 0, 0, 0))!;
    expect(human.action?.ailment?.condition).toBe("paralyzed");
    expect(combatConditions(advanceTurn(human.state, seq(0.99)).state.combatants[1])).not.toContain("paralyzed");
    const elf = resolveMonsterTurn(create({ ...character, lineage: { key: "high_elf" } }), seq(0.9, 0, 0, 0))!;
    expect(elf.action?.ailment).toBeUndefined();
  });

  it("rolls a repeat Dexterity save to clear a dust mephit's non-damaging breath", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "dust_mephit", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: seq(0, 0.99),
    });
    const blinded = resolveMonsterTurn(combat, seq(0))!;
    expect(blinded.breath).toMatchObject({ ability: "Blinding Breath", targets: [{ condition: "blinded", damage: 0 }] });
    expect(blinded.breath?.damageRoll).toBeUndefined();
    const cleared = advanceTurn(blinded.state, seq(0.99));
    expect(cleared.conditionSaves?.[0]).toMatchObject({ effect: "blinding_breath", save: { success: true } });
    expect(combatConditions(cleared.state.combatants[1])).not.toContain("blinded");
  });

  it("lights an active magmin and applies its physical resistance only to nonmagical weapons", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "magmin", count: 1 }], layout: encounterLayout("close-quarters"),
      rng: seq(0, 0.99),
    });
    const result = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    const magmin = result.state.combatants[0];
    expect(result.log).toContain("ignites");
    expect(encounterIllumination(result.state, magmin.zoneId!)).toBe("bright");
    expect(resolveCombatDamage(magmin, 4, false, seq(0), "slashing", result.state, true).damage).toBe(2);
    expect(resolveCombatDamage(magmin, 4, false, seq(0), "slashing", result.state).damage).toBe(4);
  });

  it("lets a bugbear use Surprise Attack after the surprised hero's first turn has passed", () => {
    const hero = { ...character, hp: 60, maxHp: 60 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "bugbear", count: 1 }], layout: encounterLayout("close-quarters"),
      surprise: { heroIds: [hero.id], monsterIndices: [] }, rng: seq(0.99, 0),
    });
    const ready = advanceTurn(combat).state;
    expect(ready.combatants[0].surprised).toBeUndefined();
    const result = resolveMonsterTurn(ready, seq(0.9, 0, 0, 0))!;
    expect(result.action).toMatchObject({ surpriseAttack: true, extraDamage: { damage: 2 } });
    expect(result.state.combatants[1].surpriseAttackSpent).toBe(true);
  });

  it("shares the brass wyrmling's recharge between fire and sleep, and wakes a victim when damaged", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "brass_dragon_wyrmling", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const [dragon, hero] = combat.combatants;
    const defended: Combatant = { ...hero, concentration: {
      id: "fire-resistance", spell: "protection_from_energy", targetId: hero.id, saveModifier: 0, expiresRound: 11, energyType: "fire",
    } };
    const result = resolveMonsterTurn({ ...combat, combatants: [dragon, defended] }, seq(0))!;
    expect(result.breath).toMatchObject({ ability: "Sleep Breath", targets: [{ condition: "unconscious" }] });
    expect(result.state.combatants[0].breathSpent).toBe(true);
    const sleeper = result.state.combatants[1];
    expect(venomSleepTargets(result.state, { ...hero, id: "helper" })).toEqual([sleeper]);
    expect(canTakeCombatAction(sleeper)).toBe(false);
    expect(canTakeCombatAction(resolveCombatDamage(sleeper, 1).target)).toBe(true);

    const dragonTurn = advanceTurn(result.state).state;
    const failedRecharge = resolveMonsterTurn(dragonTurn, seq(0.6))!;
    expect(failedRecharge.recharge).toMatchObject({ ability: "Breath Weapons", recharged: false });
    expect(resolveMonsterTurn(dragonTurn, seq(0.7))?.recharge?.recharged).toBe(true);
  });

  it("pushes with a bronze wyrmling's repulsion and allows repeat saves against silver breath", () => {
    const start = (kind: "bronze_dragon_wyrmling" | "silver_dragon_wyrmling", energy: "cold" | "lightning") => {
      const combat = startCombat({
        characters: [character], monsters: [{ kind, count: 1 }],
        layout: encounterLayout(kind === "bronze_dragon_wyrmling" ? "open-approach" : "close-quarters"), rng: seq(0, 0.99),
      });
      const [dragon, hero] = combat.combatants;
      return { ...combat, combatants: [dragon, { ...hero,
        zoneId: kind === "bronze_dragon_wyrmling" ? "middle" : hero.zoneId,
        concentration: {
          id: "energy-resistance", spell: "protection_from_energy" as const, targetId: hero.id, saveModifier: 0, expiresRound: 11,
          energyType: energy,
        },
      }] };
    };
    const repelled = resolveMonsterTurn(start("bronze_dragon_wyrmling", "lightning"), seq(0))!;
    expect(repelled.breath).toMatchObject({ ability: "Repulsion Breath", targets: [{ pushedFeet: 30, damage: 0 }] });
    expect(repelled.state.combatants[1].zoneId).toBe("exit");
    const paralyzed = resolveMonsterTurn(start("silver_dragon_wyrmling", "cold"), seq(0))!;
    expect(paralyzed.breath).toMatchObject({ ability: "Paralyzing Breath", targets: [{ condition: "paralyzed" }] });
    const cleared = advanceTurn(paralyzed.state, seq(0.99));
    expect(cleared.conditionSaves?.[0]).toMatchObject({ effect: "paralyzing_breath", save: { success: true } });
    expect(combatConditions(cleared.state.combatants[1])).not.toContain("paralyzed");
  });

  it("resolves a bandit captain's thrown-dagger volley and scimitar-to-dagger sequence", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "bandit_captain", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const firstThrow = resolveMonsterTurn(combat, seq(0.9, 0.9, 0))!;
    expect(firstThrow.log).toContain("with Dagger (1/2)");
    expect(firstThrow.state.turn?.monsterRangedVolley).toBe(true);
    const secondThrow = resolveMonsterTurn(firstThrow.state, seq(0.9, 0.9, 0))!;
    expect(secondThrow.log).toContain("with Dagger (2/2)");
    expect(currentCombatant(secondThrow.state)?.id).toBe(hero.id);

    const [captain, target] = combat.combatants;
    const close = { ...combat, combatants: [captain, { ...target, zoneId: captain.zoneId }] };
    const firstSlash = resolveMonsterTurn(close, seq(0.9, 0))!;
    const secondSlash = resolveMonsterTurn(firstSlash.state, seq(0.9, 0))!;
    const stab = resolveMonsterTurn(secondSlash.state, seq(0.9, 0))!;
    expect(firstSlash.log).toContain("with Scimitar (1/3)");
    expect(secondSlash.log).toContain("with Scimitar (2/3)");
    expect(stab.log).toContain("with Dagger (3/3)");
  });

  it("gives an ankheg one acid spray per encounter and advantage on a held target", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "ankheg", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const [ankheg, target] = combat.combatants;
    const spray = resolveMonsterTurn({ ...combat, combatants: [ankheg, { ...target, zoneId: "middle" }] }, seq(0))!;
    expect(spray.breath?.ability).toBe("Acid Spray");
    const next = resolveMonsterTurn(advanceTurn(spray.state).state, seq(0.99))!;
    expect(next.recharge).toBeUndefined();
    expect(next.breath).toBeUndefined();

    const held: Combatant = { ...target, zoneId: ankheg.zoneId, conditions: ["grappled"],
      grapple: { sourceId: ankheg.id, reach: 5, escapeDc: 13, restrains: false, slowsMovement: true } };
    const biting = resolveMonsterTurn({ ...combat, combatants: [ankheg, held] }, seq(0, 0.99))!;
    expect(biting.breath).toBeUndefined();
    expect(biting.action?.attack.attack.mode).toBe("advantage");
    expect(combatArmorClass(combat, { ...ankheg, conditions: ["prone"] })).toBe(11);
  });

  it("lets a spy apply Sneak Attack on the second attack when the first misses", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "spy", count: 1 }, { kind: "guard", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99, 0),
    });
    const ready = { ...combat, combatants: combat.combatants.map((actor) => ({ ...actor, zoneId: "party" })) };
    const missed = resolveMonsterTurn(ready, seq(0))!;
    expect(missed.action?.attack.hit).toBe(false);
    expect(missed.state.turn?.monsterSneakAttackSpent).toBeUndefined();
    const hit = resolveMonsterTurn(missed.state, seq(0.9, 0, 0, 0))!;
    expect(hit.action).toMatchObject({ sneakAttack: true, extraDamage: { damage: 2 } });
  });

  it("uses one quasit poison save for both poison damage and the lingering condition", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "quasit", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const rolls = [0.9, 0, 0, 0.9, 0.9];
    let used = 0;
    const result = resolveMonsterTurn(combat, () => rolls[used++] ?? 0.99)!;
    expect(used).toBe(rolls.length);
    expect(result.action?.venom?.save).toEqual(result.action?.poison?.save);
    expect(result.action?.poison?.damage).toBe(8);
    expect(result.state.combatants[1].repeatingPoison?.dc).toBe(10);
  });

  it("only follows up a grick tentacle hit against the same target", () => {
    const first = { ...character, hp: 50, maxHp: 50 };
    const second = { ...first, id: "second-hero", name: "Second Hero" };
    const combat = startCombat({
      characters: [first, second], monsters: [{ kind: "grick", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0, 0.99),
    });
    const miss = resolveMonsterTurn(combat, seq(0))!;
    expect(miss.action?.attack.hit).toBe(false);
    expect(currentCombatant(miss.state)?.kind).toBe("pc");

    const hit = resolveMonsterTurn(combat, seq(0.9, 0))!;
    expect(hit.state.turn?.monsterFollowUpTargetId).toBe(hit.action?.targetId);
    const beak = resolveMonsterTurn(hit.state, seq(0.9, 0))!;
    expect(beak.log).toContain("with Beak");
    expect(beak.action?.targetId).toBe(hit.action?.targetId);
  });

  it("smothers at the start of the held target’s turn and frees the target when the rug is removed", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "rug_of_smothering", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const hit = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(hit.action?.damage).toBe(0);
    const smothered = currentCombatant(hit.state)!;
    expect(smothered.hp).toBe(45);
    expect(combatConditions(smothered)).toEqual(expect.arrayContaining(["grappled", "restrained", "blinded"]));
    const freed = removeCombatant(hit.state, hit.action!.monsterId).state.combatants[0];
    expect(combatConditions(freed)).not.toContain("blinded");
    expect(freed.grapple).toBeUndefined();
  });

  it("protects wererats from nonmagical weapon hits but not spell damage", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "wererat_hybrid", count: 1 }], rng: seq(0, 0.99) });
    const target = currentCombatant(combat)!;
    expect(resolveCombatDamage(target, 8, false, seq(0), "piercing", combat, true).damage).toBe(0);
    expect(resolveCombatDamage(target, 8, false, seq(0), "piercing", combat).damage).toBe(8);
  });

  it("lets a will-o'-wisp consume a nearby dying hero and still take an action", () => {
    const second = { ...character, id: "second-hero", name: "Second Hero" };
    const combat = startCombat({
      characters: [character, second], monsters: [{ kind: "will_o_wisp", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0, 0.99),
    });
    const [wisp, victim, other] = combat.combatants;
    const ready: CombatState = { ...combat, combatants: [
      { ...wisp, hp: 5, zoneId: victim.zoneId }, { ...victim, hp: 0, life: { status: "dying", successes: 0, failures: 0 } }, other,
    ] };
    const result = resolveMonsterTurn(ready, seq(0, 0, 0, 0))!;
    expect(result.log).toContain("uses Consume Life");
    expect(result.state.turn?.bonusActionUsed).toBe(true);
    expect(result.state.combatants[0].hp).toBe(8);
    expect(result.state.combatants[1].life?.status).toBe("dead");
    expect(resolveMonsterTurn(result.state, seq(0.99))?.action?.targetId).toBe(other.id);
  });

  it("lets a centaur charge with its pike and follow with hooves without forcing a save", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "centaur", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const pike = resolveMonsterTurn(combat, seq(0.9, 0, 0, 0, 0))!;
    expect(pike.log).toContain("with Pike");
    expect(pike.action?.extraDamage).toMatchObject({ damage: 3, type: "piercing" });
    expect(pike.action?.knockdown).toBeUndefined();
    expect(resolveMonsterTurn(pike.state, seq(0.9, 0))?.log).toContain("with Hooves");
  });

  it("engulfs in the cube’s zone, repeats acid damage on the cube’s next turn, and can be escaped with Strength", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "gelatinous_cube", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const swallowed = resolveMonsterTurn(combat, seq(0, 0, 0, 0))!;
    expect(swallowed.breath).toMatchObject({ ability: "Engulf", targets: [{ hp: 47 }] });
    const target = currentCombatant(swallowed.state)!;
    expect(target.grapple).toMatchObject({ engulfed: true, restrains: true });
    expect(target.zoneId).toBe(swallowed.state.combatants[0].zoneId);

    const turn = advanceTurn(swallowed.state, seq(0, 0, 0, 0, 0, 0)).state;
    expect(turn.combatants[1].hp).toBe(41);
    expect(resolveHeroGrappleEscape(swallowed.state, target, hero, "acrobatics", seq(0.99)).ok).toBe(false);
    const escaped = resolveHeroGrappleEscape(swallowed.state, target, hero, "athletics", seq(0.99));
    expect(escaped).toMatchObject({ ok: true, success: true, check: { modifier: abilityModifier(hero.abilities.str) } });
    if (escaped.ok) expect(advanceTurn(escaped.state).state.combatants[1].hp).toBe(47);
  });

  it("lets a mouther spit after biting and clears the blindness at the end of its next turn", () => {
    const first = { ...character, hp: 50, maxHp: 50 };
    const second = { ...first, id: "spittle-target", name: "Second Hero" };
    const combat = startCombat({
      characters: [first, second], monsters: [{ kind: "gibbering_mouther", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0, 0.99),
    });
    const [mouther, melee, distant] = combat.combatants;
    const ready = { ...combat, combatants: [mouther, { ...melee, zoneId: mouther.zoneId }, distant] };
    const bite = resolveMonsterTurn(ready, seq(0.9, 0, 0, 0, 0, 0, 0))!;
    expect(bite.action).toMatchObject({ targetId: first.id, knockdown: { save: { success: false } } });
    const spit = resolveMonsterTurn(bite.state, seq(0))!;
    expect(spit.breath).toMatchObject({ ability: "Blinding Spittle", targets: [{ targetId: second.id, condition: "blinded" }] });
    const next = advanceTurn(advanceTurn(spit.state, seq(0.99)).state, seq(0.99)).state;
    expect(combatConditions(next.combatants[2])).toContain("blinded");
    expect(combatConditions(advanceTurn(next).state.combatants[2])).not.toContain("blinded");
  });

  it("allows both first-round doppelganger hits to gain surprise damage", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "doppelganger", count: 1 }], rng: seq(0, 0.99) });
    const [enemy, target] = combat.combatants;
    const ready: CombatState = { ...combat, combatants: [enemy, { ...target, surprisedAtStart: true }] };
    const first = resolveMonsterTurn(ready, seq(0, 0.9, 0, 0, 0, 0))!;
    const second = resolveMonsterTurn(first.state, seq(0, 0.9, 0, 0, 0, 0))!;
    for (const hit of [first, second]) {
      expect(hit.action).toMatchObject({ surpriseAttack: true, attack: { attack: { mode: "advantage" } }, extraDamage: { damage: 3 } });
    }
  });

  it("ends the bearded devil’s healing block when the victim saves against the poison", () => {
    const hero = { ...character, hp: 30, maxHp: 50 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "bearded_devil", count: 1 }], rng: seq(0, 0.99) });
    const beard = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    const poisoned = beard.state.combatants[1];
    expect(poisoned.repeatingPoison?.blocksHealing).toBe(true);
    expect(heal(poisoned, 10).hp).toBe(poisoned.hp);
    const glaive = resolveMonsterTurn(beard.state, seq(0))!;
    const saved = advanceTurn(glaive.state, seq(0.99)).state.combatants[1];
    expect(saved.repeatingPoison).toBeUndefined();
    expect(heal(saved, 10).hp).toBe(saved.hp + 10);
  });

  it("uses the sea hag’s Death Glare only on a frightened target and leaves a failed save dying", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "sea_hag", count: 1 }], rng: seq(0, 0.99) });
    const [hag, target] = combat.combatants;
    const ordinary = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(ordinary.log).toContain("with Claws");
    const scared = { ...combat, combatants: [hag, { ...target, conditions: ["frightened"] }] };
    const result = resolveMonsterTurn(scared, seq(0))!;
    expect(result.breath?.ability).toBe("Death Glare");
    expect(result.state.combatants[1]).toMatchObject({ hp: 0, life: { status: "dying" } });
  });

  it("keeps a troll at zero HP in the encounter until it regenerates or dies on its turn", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "troll", count: 1 }], rng: seq(0.99, 0) });
    const [hero, troll] = combat.combatants;
    const fallen = resolveCombatDamage(troll, troll.hp, false, seq(0), "slashing", combat, true).target;
    const down = { ...combat, combatants: [hero, fallen] };
    expect(combatOutcome(down)).toBe("ongoing");
    expect(canTargetCombatant(down, hero, fallen)).toBe(true);
    const revived = advanceTurn(down);
    expect(currentCombatant(revived.state)?.hp).toBe(10);
    expect(currentCombatant(revived.state)?.conditions).not.toContain("unconscious");

    const burned = resolveCombatDamage(fallen, 1, false, seq(0), "fire", down).target;
    const finished = advanceTurn({ ...down, combatants: [hero, burned] });
    expect(finished.outcome).toBe("victory");
    expect(finished.state.combatants[1].conditions).toContain("dead");
  });

  it("lets a chuul use tentacles after two pincers and clears paralysis with the poison save", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "chuul", count: 1 }], rng: seq(0, 0.99) });
    const first = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(first.action?.grapple?.escapeDc).toBe(14);
    const second = resolveMonsterTurn(first.state, seq(0.9, 0, 0))!;
    expect(second.action?.attack.hit).toBe(true);
    const tentacles = resolveMonsterTurn(second.state, seq(0))!;
    expect(tentacles.breath).toMatchObject({ ability: "Tentacles", targets: [{ condition: "paralyzed" }] });
    expect(combatConditions(tentacles.state.combatants[1])).toEqual(expect.arrayContaining(["grappled", "poisoned", "paralyzed"]));
    const cleared = advanceTurn(tentacles.state, seq(0.99));
    expect(combatConditions(cleared.state.combatants[1])).toEqual(["grappled"]);
  });

  it("wakes a victim of couatl venom by shaking them while preserving the poison", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "couatl", count: 1 }], rng: seq(0, 0.99) });
    const bite = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    const sleeper = bite.state.combatants[1];
    expect(bite.log).toContain("with Bite");
    expect(combatConditions(sleeper)).toContain("unconscious");
    expect(combatConditions(resolveCombatDamage(sleeper, 1).target)).toContain("unconscious");
    expect(combatConditions(wakeCreature(sleeper))).toContain("poisoned");
    expect(combatConditions(wakeCreature(sleeper))).not.toContain("unconscious");
  });

  it("won’t let a giant crocodile tail-slap the hero it just bit and restrained", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const ally = { ...hero, id: "crocodile-ally", name: "Second Hero" };
    const combat = startCombat({ characters: [hero, ally], monsters: [{ kind: "giant_crocodile", count: 1 }], rng: seq(0, 0, 0.99) });
    const bite = resolveMonsterTurn(combat, seq(0.9, 0, 0, 0))!;
    expect(bite.action?.grapple).toMatchObject({ escapeDc: 16, restrained: true });
    const tail = resolveMonsterTurn(bite.state, seq(0.9, 0, 0, 0))!;
    expect(tail.log).toContain("with Tail");
    expect(tail.action?.targetId).not.toBe(bite.action!.targetId);
  });

  it("uses Whirlwind in the air elemental’s zone and flings a failed save along a clear path", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const party = [hero, { ...hero, id: "whirlwind-ally" }, { ...hero, id: "whirlwind-third" }];
    const combat = startCombat({
      characters: party, monsters: [{ kind: "air_elemental", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0, 0, 0.99),
    });
    const ready = { ...combat, combatants: combat.combatants.map((actor) => ({ ...actor, zoneId: "enemy" })) };
    const whirlwind = resolveMonsterTurn(ready, seq(0, 0, 0, 0, 0, 0, 0, 0, 0))!;
    expect(whirlwind.breath).toMatchObject({ ability: "Whirlwind", targets: [
      { pushedFeet: 20, damage: 5 }, { pushedFeet: 20, damage: 5 }, { pushedFeet: 20, damage: 5 },
    ] });
    expect(whirlwind.state.combatants.slice(1).every((actor) => actor.conditions.includes("prone") && actor.zoneId !== "enemy")).toBe(true);
  });

  it("resolves both weretiger hybrid claws before its bonus-action pounce bite", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const layout = encounterLayout("close-quarters");
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "weretiger_hybrid", count: 1 }], rng: seq(0, 0.99),
      layout: { ...layout, paths: layout.paths.map((path) => ({ ...path, feet: path.from === "exit" ? path.feet : 15 })) },
    });
    const first = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(first.log).toContain("with Claw (1/2)");
    expect(first.state.turn?.pounceTargetId).toBe(hero.id);
    const second = resolveMonsterTurn(first.state, seq(0.9, 0.9, 0))!;
    expect(second.log).toContain("with Claw (2/2)");
    const bonus = resolveMonsterTurn(second.state, seq(0.9, 0.9, 0))!;
    expect(bonus.log).toContain("with Bite (bonus action)");
    expect(currentCombatant(bonus.state)?.id).toBe(hero.id);
  });

  it("heals a lightning-absorbing golem without damaging it", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "flesh_golem", count: 1 }], rng: seq(0, 0.99) });
    const golem = { ...combat.combatants[0], hp: 88 };
    const lightning = resolveCombatDamage(golem, 10, false, seq(0), "lightning", combat);
    expect(lightning).toMatchObject({ damage: 0, restored: 5, target: { hp: 93 } });
    expect(resolveCombatDamage(golem, 10, false, seq(0), "fire", combat).target.hp).toBe(78);
  });

  it("lets gorgon breath petrify only after a second failed save and keeps the effect past a day", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "gorgon", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const breathed = resolveMonsterTurn(combat, seq(0))!;
    expect(breathed.breath).toMatchObject({ ability: "Petrifying Breath", targets: [{ condition: "restrained" }] });
    const saved = advanceTurn(breathed.state, seq(0.99));
    expect(combatConditions(saved.state.combatants[1])).not.toContain("restrained");
    const failed = advanceTurn(breathed.state, seq(0));
    expect(failed.conditionSaves?.[0]).toMatchObject({ effect: "petrifying_breath", petrified: true });
    const later = advanceTurn({ ...failed.state, round: failed.state.round + 14401 });
    expect(combatConditions(currentCombatant(later.state)!)).toContain("petrified");
  });

  it("lets a roper reel a grappled target before following up with a bite", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "roper", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const grabbed = resolveMonsterTurn(combat, seq(0.9))!;
    expect(grabbed.action?.grapple).toMatchObject({ escapeDc: 15, restrained: true });
    const reeled = resolveMonsterTurn(grabbed.state)!;
    expect(reeled.log).toContain("reels in");
    expect(reeled.state.combatants[1].zoneId).toBe(reeled.state.combatants[0].zoneId);
    const bite = resolveMonsterTurn(reeled.state, seq(0.9, 0.9, 0, 0, 0, 0))!;
    expect(bite.log).toContain("with Bite");
    expect(currentCombatant(bite.state)?.id).toBe(hero.id);
  });

  it("distinguishes vampire spawn regeneration from troll regeneration", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "vampire_spawn", count: 1 }], rng: seq(0.99, 0) });
    const [hero, full] = combat.combatants;
    const vampire = { ...full, hp: 50 };
    const fire = resolveCombatDamage(vampire, 5, false, seq(0), "fire", combat).target;
    const radiant = resolveCombatDamage(vampire, 5, false, seq(0), "radiant", combat).target;
    expect(currentCombatant(advanceTurn({ ...combat, combatants: [hero, fire] }).state)?.hp).toBe(55);
    expect(currentCombatant(advanceTurn({ ...combat, combatants: [hero, radiant] }).state)?.hp).toBe(45);
    const fallen = resolveCombatDamage(vampire, 60, false, seq(0), "slashing", combat).target;
    expect(combatOutcome({ ...combat, combatants: [hero, fallen] })).toBe("victory");
  });

  it("validates both Ice Storm damage pools and applies the saved hit and terrain once", () => {
    const hero = { ...character, playerId: "player", hp: 100, maxHp: 100 };
    const state = startCombat({ characters: [hero], monsters: [{ kind: "mage", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99) });
    const [mage, actor] = state.combatants;
    mage.monsterSlotsUsed = [0, 0, 0, 1];
    state.turn = { ...combatTurn(state), action: "leveled-spell" };
    actor.inspiration = { sides: 8, expiresRound: 100 };
    const inspired = { natural: 1, modifier: 0, total: 1, discarded: null, mode: "normal" as const, dc: 14 };
    const cast = { kind: "area" as const, sourceId: mage.id, spell: "ice_storm" as const, originId: "party",
      targets: [actor.id], completed: [], slotLevel: 4, dice: [[8, 2], [6, 5, 4, 3]] };
    const prompt = { kind: "save" as const, id: "ice", targetId: actor.id, ability: "dex" as const,
      dc: 14, reason: "Ice Storm", inspired, monsterSave: cast };
    expect(pendingMonsterSave(state, prompt, hero)?.dc).toBe(14);
    expect(pendingMonsterSave(state, { ...prompt, monsterSave: { ...cast, dice: [[8, 2], [7, 5, 4, 3]] } }, hero)).toBeNull();
    const result = resumeMonsterSave(state, hero, prompt, inspired, () => { throw Error("No rerolls"); });
    expect(result.spell?.targets?.[0].damageByType).toEqual([{ type: "bludgeoning", damage: 10 }, { type: "cold", damage: 18 }]);
    expect(result.state.combatants[1].hp).toBe(72);
    expect(result.state.difficultAreas).toHaveLength(1);
    expect(result.state.turnIndex).toBe(1);
  });

  it("lets the night hag cast three darts at will and the mage spend a slot on a positioned area spell", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const hagCombat = startCombat({ characters: [hero], monsters: [{ kind: "night_hag", count: 1 }], rng: seq(0, 0.99) });
    const darts = resolveMonsterTurn(hagCombat, seq(0, 0.25, 0.5))!;
    expect(darts.spell).toMatchObject({ spell: "magic_missile", darts: 3, damage: 9 });
    expect(darts.spell?.dartRolls?.map(({ roll }) => roll.total)).toEqual([2, 3, 4]);
    expect(darts.state.combatants[0].monsterSlotsUsed).toBeUndefined();

    const ally = { ...hero, id: "mage-ally", name: "Second Hero" };
    const mageCombat = startCombat({
      characters: [hero, ally], monsters: [{ kind: "mage", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0, 0.99),
    });
    const blast = resolveMonsterTurn(mageCombat, seq(0))!;
    expect(blast.spell?.spell).toBe("cone_of_cold");
    expect(blast.spell?.targets?.map(({ targetId }) => targetId)).toEqual([hero.id, ally.id]);
    expect(blast.state.combatants[0].monsterSlotsUsed?.[4]).toBe(1);
  });

  it("uses chimera fire breath in place of the bite, then attacks with horns and claws without recharging early", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "chimera", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99),
    });
    const ready = { ...combat, combatants: combat.combatants.map((actor) => ({ ...actor, zoneId: "enemy" })) };
    const breath = resolveMonsterTurn(ready, seq(0))!;
    expect(breath.breath?.ability).toBe("Fire Breath");
    const horns = resolveMonsterTurn(breath.state, seq(0.9, 0))!;
    expect(horns.log).toContain("with Horns (2/3)");
    expect(horns.recharge).toBeUndefined();
    const claws = resolveMonsterTurn(horns.state, seq(0.9, 0, 0))!;
    expect(claws.log).toContain("with Claws (3/3)");
    expect(currentCombatant(claws.state)?.id).toBe(hero.id);
  });

  it("tracks the hydra’s head loss once per damaging turn and regrows twice as many unless burned", () => {
    const hero = { ...character, hp: 80, maxHp: 80 };
    const ally = { ...hero, id: "hydra-ally", name: "Second Hero" };
    const combat = startCombat({ characters: [hero, ally], monsters: [{ kind: "hydra", count: 1 }], rng: seq(0.99, 0.9, 0) });
    const damageHydra = (state: CombatState, amount: number, type: "slashing" | "fire" = "slashing"): CombatState => ({
      ...state, combatants: state.combatants.map((target) => target.monsterKind === "hydra"
        ? resolveCombatDamage(target, amount, false, seq(0), type, state).target : target),
    });
    const first = damageHydra(damageHydra(combat, 15), 10);
    expect(first.combatants[2].hydra?.heads).toBe(4);
    const extra = damageHydra(first, 25);
    expect(extra.combatants[2].hydra?.heads).toBe(4);
    const second = damageHydra(advanceTurn(extra).state, 25);
    const hydraTurn = advanceTurn(second).state;
    expect(currentCombatant(hydraTurn)?.hydra?.heads).toBe(3);
    const biteOne = resolveMonsterTurn(hydraTurn, seq(0))!;
    const biteTwo = resolveMonsterTurn(biteOne.state, seq(0))!;
    const biteThree = resolveMonsterTurn(biteTwo.state, seq(0))!;
    expect(biteThree.log).toContain("(3/3)");
    expect(biteThree.state.combatants[2]).toMatchObject({ hp: 137, hydra: { heads: 7, lostHeads: 0 } });

    const burned = damageHydra(advanceTurn(first).state, 1, "fire");
    const ended = advanceTurn(advanceTurn(burned).state);
    expect(ended.state.combatants[2]).toMatchObject({ hp: 146, hydra: { heads: 4, lostHeads: 0 } });
  });

  it("applies the assassin’s first-turn advantage, surprise critical, and Evasion", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "assassin", count: 1 }], rng: seq(0, 0.99) });
    const [assassin, target] = combat.combatants;
    const prepared = { ...combat, combatants: [assassin, { ...target, surprised: true }] };
    const result = resolveMonsterTurn(prepared, seq(0, 0.9, 0, 0))!;
    expect(result.action?.attack).toMatchObject({ critical: true, attack: { mode: "advantage" } });
    expect(damageForSavingThrow(assassin, "dex", 21, true, true)).toBe(0);
    expect(damageForSavingThrow(assassin, "dex", 21, false, true)).toBe(10);
  });

  it("keeps a tyrannosaurus from using both attacks against the same hero even if its bite misses", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const ally = { ...hero, id: "tyrannosaurus-ally", name: "Second Hero" };
    const combat = startCombat({ characters: [hero, ally], monsters: [{ kind: "tyrannosaurus_rex", count: 1 }], rng: seq(0, 0, 0.99) });
    const bite = resolveMonsterTurn(combat, seq(0))!;
    expect(bite.action?.attack.hit).toBe(false);
    const tail = resolveMonsterTurn(bite.state, seq(0.9, 0, 0, 0))!;
    expect(tail.log).toContain("with Tail");
    expect(tail.action?.targetId).not.toBe(bite.action!.targetId);
  });

  it("keeps the invisible stalker unseen after an attack", () => {
    const combat = startCombat({ characters: [{ ...character, hp: 50, maxHp: 50 }],
      monsters: [{ kind: "invisible_stalker", count: 1 }], rng: seq(0, 0.99) });
    const [stalker, hero] = combat.combatants;
    expect(canSeeCombatant(combat, hero, stalker)).toBe(false);
    const hit = resolveMonsterTurn(combat, seq(0, 0.9, 0, 0))!;
    expect(hit.action?.attack.attack.mode).toBe("advantage");
    expect(canSeeCombatant(hit.state, hit.state.combatants[1], hit.state.combatants[0])).toBe(false);
  });

  it("applies chain-devil damage at the start of the restrained target’s turn", () => {
    const combat = startCombat({ characters: [{ ...character, hp: 50, maxHp: 50 }],
      monsters: [{ kind: "chain_devil", count: 1 }], rng: seq(0, 0.99) });
    const first = resolveMonsterTurn(combat, seq(0.9, 0, 0))!;
    expect(first.action?.grapple).toMatchObject({ escapeDc: 14, restrained: true });
    const second = resolveMonsterTurn(first.state, seq(0, 0, 0, 0))!;
    expect(second.action?.attack.hit).toBe(false);
    expect(currentCombatant(second.state)?.hp).toBe(42);
  });

  it("absorbs acid with a clay golem and regenerates a living shield guardian", () => {
    const clay = startCombat({ characters: [character], monsters: [{ kind: "clay_golem", count: 1 }], rng: seq(0, 0.99) });
    expect(resolveCombatDamage({ ...clay.combatants[0], hp: 50 }, 12, false, seq(0), "acid", clay))
      .toMatchObject({ damage: 0, restored: 12, target: { hp: 62 } });
    const guardian = startCombat({ characters: [character], monsters: [{ kind: "shield_guardian", count: 1 }], rng: seq(0.99, 0) });
    const [hero, construct] = guardian.combatants;
    const burned = resolveCombatDamage({ ...construct, hp: 50 }, 5, false, seq(0), "fire", guardian).target;
    expect(currentCombatant(advanceTurn({ ...guardian, combatants: [hero, burned] }).state)?.hp).toBe(55);
  });

  it("spends an adult dragon’s three Legendary Resistance uses on failed area saves", () => {
    const wizard: Character = { ...character, className: "wizard", level: 5 };
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "adult_white_dragon", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0) });
    let state = combat;
    for (let used = 1; used <= 3; used += 1) {
      const blast = resolveSpellBurst(state, wizard, SPELLS.fireball, "enemy", 3, () => 0, () => 0)!;
      expect(blast.results[0]).toMatchObject({ damage: 4, legendaryResistance: true, save: { success: true } });
      expect(blast.state.combatants[1].legendaryResistanceSpent).toBe(used);
      state = blast.state;
    }
    const fourth = resolveSpellBurst(state, wizard, SPELLS.fireball, "enemy", 3, () => 0, () => 0)!;
    expect(fourth.results[0]).toMatchObject({ damage: 8, save: { success: false } });
    expect(fourth.results[0].legendaryResistance).toBeUndefined();
  });

  it("does not spend Legendary Resistance against damage an adult dragon is immune to", () => {
    const wizard: Character = { ...character, className: "wizard", level: 5 };
    const combat = startCombat({ characters: [wizard], monsters: [{ kind: "adult_brass_dragon", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0) });
    const blast = resolveSpellBurst(combat, wizard, SPELLS.fireball, "enemy", 3, () => 0, () => 0)!;
    expect(blast.results[0].damage).toBe(0);
    expect(blast.state.combatants[1].legendaryResistanceSpent).toBeUndefined();
  });

  it("has a deva heal and clear an adjacent ally’s poison, spending one Healing Touch", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "deva", count: 1 }, { kind: "guard", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99, 0) });
    const ready = { ...combat, combatants: combat.combatants.map((actor) =>
      actor.monsterKind === "guard" ? { ...actor, hp: 3, persistentPoison: true as const } : actor) };
    const result = resolveMonsterTurn(ready, () => 0)!;
    expect(result.log).toContain("uses Healing Touch");
    const patient = result.state.combatants.find(({ monsterKind }) => monsterKind === "guard")!;
    expect(patient.hp).toBe(9);
    expect(combatConditions(patient)).not.toContain("poisoned");
    expect(result.state.combatants[0].healingTouchSpent).toBe(1);
  });

  it("keeps Erinyes arrow poison until it is cured instead of giving a repeat save", () => {
    const hero = { ...character, hp: 75, maxHp: 75 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "erinyes", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99) });
    const shot = resolveMonsterTurn(combat, seq(0.9, 0, 0, 0, 0, 0))!;
    const target = shot.state.combatants[1];
    expect(shot.log).toContain("with Longbow");
    expect(target.persistentPoison).toBe(true);
    expect(target.repeatingPoison).toBeUndefined();
    expect(combatConditions(clearCombatConditions(target, ["poisoned"]).actor)).not.toContain("poisoned");
  });

  it("lets combat truesight see an invisible stalker", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "gynosphinx", count: 1 }, { kind: "invisible_stalker", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.99, 0.9) });
    const sphinx = combat.combatants.find(({ monsterKind }) => monsterKind === "gynosphinx")!;
    const stalker = combat.combatants.find(({ monsterKind }) => monsterKind === "invisible_stalker")!;
    const hero = combat.combatants.find(({ kind }) => kind === "pc")!;
    expect(canSeeCombatant(combat, hero, stalker)).toBe(false);
    expect(canSeeCombatant(combat, sphinx, stalker)).toBe(true);
  });

  it("lets a journaled True Seeing ward bypass invisibility and Mirror Image", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "invisible_stalker", count: 1 }],
      heroWards: [{ heroId: character.id, spell: "true_seeing", rounds: 600 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0) });
    const [hero, stalker] = combat.combatants;
    expect(hero.timedEffects).toMatchObject([{ spell: "true_seeing", expiresRound: 601 }]);
    expect(canSeeCombatant(combat, hero, stalker)).toBe(true);
    const image = { ...stalker, conditions: [], mirrorImage: { duplicates: 3, armorClass: 12, expiresRound: 11 } };
    expect(mirrorImageTarget(combat, hero, image, seq(0.99))).toBeUndefined();
    const unwarded = { ...hero, timedEffects: undefined };
    expect(mirrorImageTarget(combat, unwarded, image, seq(0.99))).toBeDefined();
  });

  it("aims a storm giant’s Lightning Strike at a distant group and rolls separate saves", () => {
    const hero = { ...character, hp: 75, maxHp: 75 };
    const ally = { ...hero, id: "lightning-ally", name: "Second Hero" };
    const combat = startCombat({ characters: [hero, ally], monsters: [{ kind: "storm_giant", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0, 0.99) });
    const result = resolveMonsterTurn(combat, seq(...Array<number>(13).fill(0), 0.99))!;
    expect(result.breath).toMatchObject({ ability: "Lightning Strike", targets: [{ damage: 12 }, { damage: 6 }] });
    expect(result.state.combatants[0].breathSpent).toBe(true);
  });

  it("keeps each Lightning Storm bolt private until the last save and rejects reordered targets", () => {
    const heroes = ["Ari", "Bran", "Cora", "Dara"].map(name => ({ ...character, playerId: name, id: name, name, hp: 100, maxHp: 100 }));
    const state = startCombat({ characters: heroes, monsters: [{ kind: "kraken", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0, 0, 0, 0.99) });
    state.combatants[3].inspiration = { sides: 8, expiresRound: 101 };
    const offer = Object.assign((s: CombatState) => s, { findHero: (id: string) => heroes.find(h => h.id === id) });
    const dice = seq(0, 0, 0, 0, 0.9, 0.9, 0.9, 0.9, 0, 0, 0, 0, 0, 0, 0);
    const waiting = resolveMonsterTurn(state, dice, undefined, undefined, undefined, undefined, undefined, offer)!.state;
    const prompt = waiting.pendingReaction;
    if (prompt?.kind !== "save" || prompt.monsterSave?.kind !== "breath" || !prompt.inspired) throw Error("Missing storm save");
    const step = prompt.monsterSave;
    expect(step.completed).toHaveLength(2);
    expect(waiting.combatants.slice(1).map(h => h.hp)).toEqual([100, 100, 100, 100]);
    expect(pendingMonsterSave(waiting, prompt, heroes[2])?.dc).toBe(23);
    expect(pendingMonsterSave(waiting, { ...prompt, monsterSave: { ...step, targets: [...step.targets].reverse() } }, heroes[2])).toBeNull();
    const result = resumeMonsterSave(waiting, heroes[2], prompt, prompt.inspired, () => { throw Error("No replay"); });
    expect(result.state.combatants.slice(1).map(h => h.hp)).toEqual([96, 60, 96, 100]);
    expect(result.state.combatants[0].breathSpent).toBeUndefined();
  });

  it("lets a kraken strike three separate heroes with Lightning Storm on successive turns", () => {
    const heroes = ["Ari", "Bran", "Cora", "Dara"].map((name) => ({ ...character, id: name, name, hp: 100, maxHp: 100 }));
    const combat = startCombat({ characters: heroes, monsters: [{ kind: "kraken", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0, 0, 0, 0.99) });
    const storm = resolveMonsterTurn(combat, seq(...Array<number>(5).fill(0), ...Array<number>(4).fill(0.9), ...Array<number>(6).fill(0)))!;
    expect(storm.breath).toMatchObject({ ability: "Lightning Storm", targets: [{ damage: 4 }, { damage: 40 }, { damage: 4 }] });
    expect(storm.state.combatants[0].breathSpent).toBeUndefined();
    const nextTurn = heroes.reduce((state) => advanceTurn(state).state, storm.state);
    expect(resolveMonsterTurn(nextTurn, seq(0))?.breath?.ability).toBe("Lightning Storm");
  });

  it("lets a lich use Power Word Kill against an eligible hero and spend its ninth-level slot", () => {
    const hero = { ...character, hp: 95, maxHp: 95 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "lich", count: 1 }], rng: seq(0, 0.99) });
    const result = resolveMonsterTurn(combat, seq(0))!;
    expect(result.spell).toMatchObject({ spell: "power_word_kill", slotLevel: 9, targetHp: 0, killed: true });
    expect(result.state.combatants[0].monsterSlotsUsed?.[8]).toBe(1);
    expect(result.state.combatants[1].life?.status).toBe("dead");
  });

  it("lets a hero save at the end of their turn against a lich’s Paralyzing Touch", () => {
    const hero = { ...character, hp: 10, maxHp: 10 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "lich", count: 1 }], rng: seq(0, 0.99) });
    combat.combatants[0].monsterSlotsUsed = [4, 3, 3, 3, 3, 1, 1, 1, 1];
    const hit = resolveMonsterTurn(combat, seq(0.8, 0, 0, 0, 0))!;
    expect(hit.action?.ailment, hit.log ?? undefined).toMatchObject({ condition: "paralyzed", save: { dc: 18, success: false } });
    const cleared = advanceTurn(hit.state, seq(0.99));
    expect(cleared.conditionSaves).toMatchObject([{ effect: "paralyzing_touch", save: { success: true } }]);
    expect(combatConditions(cleared.state.combatants[1])).not.toContain("paralyzed");
  });

  it("applies the solar’s Slaying Longbow after damage and lets Death Ward prevent the death", () => {
    const hero = { ...character, hp: 195, maxHp: 195 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "solar", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99) });
    const bowHit = () => seq(0.8, ...Array<number>(9).fill(0));
    const slain = resolveMonsterTurn(combat, bowHit())!;
    expect(slain.action?.slaying).toMatchObject({ killed: true, warded: false, save: { dc: 15, success: false } });
    expect(slain.state.combatants[1].life?.status).toBe("dead");
    combat.combatants[1].deathWardExpiresRound = 10;
    const saved = resolveMonsterTurn(combat, bowHit())!;
    expect(saved.action?.slaying).toMatchObject({ killed: false, warded: true });
    expect(saved.state.combatants[1]).toMatchObject({ hp: 181, deathWardExpiresRound: undefined });
  });

  it("uses the tarrasque’s full multiattack and its legendary tail’s Strength save", () => {
    const hero = { ...character, hp: 400, maxHp: 400 };
    let state = startCombat({ characters: [hero], monsters: [{ kind: "tarrasque", count: 1 }], rng: seq(0, 0.99) });
    for (const [index, weapon] of ["Bite", "Claw", "Claw", "Horns", "Tail"].entries()) {
      const step = resolveMonsterTurn(state, seq(0))!;
      expect(step.log).toContain(`with ${weapon} (${index + 1}/5)`);
      state = step.state;
    }
    const ended = advanceTurn(state, seq(0.8, 0, 0, 0, 0, 0.6), undefined, () => 8);
    expect(ended.legendaryAttacks).toMatchObject([{ action: { knockdown: { save: { dc: 20, modifier: 8, success: true } } } }]);
  });

  it("spends at most three dragon Tail actions between turns and refreshes them at turn start", () => {
    const heroes = ["Ari", "Bran", "Cora", "Dara"].map((name) => ({ ...character, id: name, name, hp: 100, maxHp: 100 }));
    let state = startCombat({
      characters: heroes, monsters: [{ kind: "adult_black_dragon", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.99, 0.99, 0.99, 0),
    });
    const dragonId = state.combatants[4].id;
    for (const [index, target] of heroes.entries()) {
      const ended = advanceTurn(state, seq(0.9, 0, 0));
      if (index < 3) {
        expect(ended.legendaryAttacks).toMatchObject([{ action: { monsterId: dragonId, targetId: target.id, damage: 8 } }]);
        expect(ended.state.combatants[4].legendaryActionsSpent).toBe(index + 1);
      } else {
        expect(ended.legendaryAttacks).toBeUndefined();
        expect(currentCombatant(ended.state)?.id).toBe(dragonId);
        expect(currentCombatant(ended.state)?.legendaryActionsSpent).toBeUndefined();
      }
      state = ended.state;
    }
  });

  it("does not spend a legendary Tail action on a hero out of reach", () => {
    const state = startCombat({ characters: [character], monsters: [{ kind: "ancient_white_dragon", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0) });
    const ended = advanceTurn(state);
    expect(ended.legendaryAttacks).toBeUndefined();
    expect(ended.state.combatants[0].hp).toBe(character.hp);
  });

  it("heals the iron golem with fire damage instead of reducing its HP", () => {
    const combat = startCombat({ characters: [character], monsters: [{ kind: "iron_golem", count: 1 }], rng: seq(0, 0.99) });
    const golem = { ...combat.combatants[0], hp: 190 };
    const result = resolveCombatDamage(golem, 12, false, seq(0), "fire", combat);
    expect(result).toMatchObject({ damage: 0, restored: 12, target: { hp: 202 } });
  });

  it("deals fire damage only to creatures within the balor’s turn-start aura", () => {
    const hero = { ...character, hp: 50, maxHp: 50 };
    const ally = { ...hero, id: "aura-ally", name: "Further Hero" };
    const combat = startCombat({ characters: [hero, ally], monsters: [{ kind: "balor", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.9, 0) });
    const ready = { ...combat, combatants: combat.combatants.map((actor) => actor.id === hero.id ? { ...actor, zoneId: "middle" } : actor) };
    const ended = advanceTurn(advanceTurn(ready).state, seq(0, 0, 0));
    expect(currentCombatant(ended.state)?.monsterKind).toBe("balor");
    expect(ended.state.combatants.slice(0, 2).map(({ hp }) => hp)).toEqual([47, 50]);
  });

  it("ticks pit fiend venom at turn start and ends its healing block on a successful repeat save", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({ characters: [hero], monsters: [{ kind: "pit_fiend", count: 1 }], rng: seq(0, 0.99) });
    const bite = resolveMonsterTurn(combat, seq(0.9, 0, 0, 0, 0, 0), undefined, undefined, undefined, () => 2)!;
    expect(bite.log).toContain("with Bite");
    expect(bite.state.combatants[1].repeatingPoison).toMatchObject({ dc: 21, ongoingDamage: "6d6", blocksHealing: true });
    const afflicted = advanceTurn(bite.state, seq(0, 0, 0, 0, 0, 0)).state;
    expect(currentCombatant(afflicted)?.hp).toBe(82);
    expect(heal(afflicted.combatants[1], 10).hp).toBe(82);
    const saved = advanceTurn(afflicted, seq(0.99)).state;
    expect(saved.combatants[1].repeatingPoison).toBeUndefined();
    expect(heal(saved.combatants[1], 10).hp).toBe(92);
  });

  it("runs all six marilith sword attacks and the tail attack in one initiative turn", () => {
    const combat = startCombat({ characters: [{ ...character, hp: 100, maxHp: 100 }],
      monsters: [{ kind: "marilith", count: 1 }], rng: seq(0, 0.99) });
    let state = combat;
    for (let attack = 1; attack <= 7; attack += 1) {
      const step = resolveMonsterTurn(state, seq(0))!;
      expect(step.log).toContain(`with ${attack === 7 ? "Tail" : "Longsword"} (${attack}/7)`);
      state = step.state;
    }
    expect(currentCombatant(state)?.kind).toBe("pc");
  });

  it("applies save-based venom separately from critical weapon dice and the poisoned condition", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "scorpion", count: 1 }], rng: seq(0, 0.99),
    });
    const poisoned = {
      ...combat, combatants: combat.combatants.map((actor) => actor.id === hero.id
        ? { ...actor, poisonProtectionExpiresRound: 10 } : actor),
    };
    const hit = resolveMonsterTurn(poisoned, seq(0.99, 0.99, 0.99));
    expect(hit?.action).toMatchObject({
      damage: 3, targetHp: 97, attack: { critical: true, damage: { total: 1 } },
      poison: { damage: 2, save: { mode: "normal", success: true }, roll: { expression: "1d8", total: 8 } },
    });
    expect(combatConditions(hit!.state.combatants.find(({ id }) => id === hero.id)!)).not.toContain("poisoned");
    expect(resolveMonsterTurn(poisoned, seq(0.99, 0, 0.99))?.action?.damage).toBe(5);
  });

  it("limits darkvision by range and distinguishes natural darkness from fog and magical darkness", () => {
    const elf = { ...character, lineage: { key: "high_elf" } as const };
    const human = { ...character, id: "human" };
    const combat = startCombat({
      characters: [elf, human], monsters: [{ kind: "giant_weasel", count: 1 }],
      layout: encounterLayout("unlit-cavern"), rng: seq(0.99, 0.5, 0),
    });
    const [elfActor, humanActor, weasel] = combat.combatants;
    const nearby = { ...weasel, zoneId: "middle" };
    expect(elfActor.darkvision).toBe(60);
    expect(canSeeCombatant(combat, elfActor, weasel)).toBe(false);
    expect(canSeeCombatant(combat, elfActor, nearby)).toBe(true);
    expect(canSeeCombatant(combat, nearby, humanActor)).toBe(true);
    expect(canSeeCombatant(combat, humanActor, nearby)).toBe(false);
    expect(combatAttackMode(nearby, humanActor, false, false, 30, combat)).toBe("advantage");
    for (const obscurity of [{ darkness: "magical" } as const, { obscured: "heavy" } as const]) {
      const layout = combat.layout!;
      const obscured = { ...layout, zones: layout.zones.map((zone) => zone.id === "middle" ? { ...zone, ...obscurity } : zone) };
      expect(canSeeCombatant({ ...combat, layout: obscured }, elfActor, nearby)).toBe(false);
    }
  });

  it("uses keen scent for Search and does not double an imported rat's flat damage on a critical hit", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "rat", count: 1 }], rng: seq(0, 0.99),
    });
    const [rat, hero] = combat.combatants;
    const hidden = { ...hero, hiding: { from: [rat.id], stealth: 15 } };
    const searched = searchForHidden({ ...combat, combatants: [rat, hidden] }, rat, seq(0, 0.99));
    expect(searched.roll.mode).toBe("advantage");
    expect(searched.found.map(({ id }) => id)).toEqual([hero.id]);
    const attack = resolveMonsterTurn(combat, () => 0.99);
    expect(attack?.action?.attack.critical).toBe(true);
    expect(attack?.action?.damage).toBe(1);
  });

  it("enforces Sculpt Spells' level, sight, and slot-level limit before rolling the area", () => {
    const draft = createCharacterDraft({ name: "Ada", ancestry: "Human", className: "wizard", level: 3 });
    expect(startingTraining({ ...draft, level: 1 }, { startingPath: "evocation" }).ok).toBe(false);
    const trained = startingTraining(draft, { startingPath: "evocation" });
    if (!trained.ok) throw Error(trained.error);
    const caster = { ...character, ...trained.character };
    const combat = startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 4 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0, 0, 0, 0) });
    const monsters = combat.combatants.filter(actor => actor.kind === "monster");
    const ids = monsters.map(actor => actor.id);
    const noRoll: Rng = () => { throw Error("Invalid Sculpt Spells choices must fail before rolling"); };
    const cast = (state: CombatState, wizard: Character, chosen: string[], rng = noRoll) =>
      resolvePlayerBurst(state, wizard, SPELLS.shatter, "enemy", 2, () => 0, rng, undefined, undefined, undefined, undefined, chosen);
    expect(cast(combat, caster, ids)).toBeNull();
    expect(cast(combat, { ...caster, supplies: draft.supplies }, [ids[0]])).toBeNull();
    const invisible = { ...combat, combatants: combat.combatants.map(actor => actor.id === ids[0]
      ? { ...actor, conditions: [...actor.conditions, "invisible"] } : actor) };
    expect(cast(invisible, caster, [ids[0]])).toBeNull();
    const result = cast(combat, caster, ids.slice(0, 3), seq(0, 0, 0, 0));
    expect(result?.area?.results).toMatchObject([{ targetId: ids[3], damage: 3 }]);
    expect(result?.area?.state.combatants.filter(actor => ids.slice(0, 3).includes(actor.id)).map(actor => actor.hp))
      .toEqual(monsters.slice(0, 3).map(actor => actor.hp));
  });

  it("keeps overlapping Meteor Swarm centers to one save and one combined concentration check", () => {
    const caster = { ...character, className: "wizard" as const, level: 17, playerId: "owner", hp: 200, maxHp: 200 };
    const combat = startCombat({ characters: [caster], monsters: [{ kind: "ogre", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0) });
    const [actor, ogre] = combat.combatants;
    actor.inspiration = { sides: 8, expiresRound: 101 };
    actor.concentration = { id: "blur", spell: "blur", targetId: actor.id, expiresRound: 11, saveModifier: 3 };
    combat.turn = { ...combatTurn(combat), action: "leveled-spell" };
    const findHero = (id: string) => id === actor.id ? caster : undefined;
    const offer = Object.assign((state: CombatState) => state, { findHero });
    const rolls = [...Array(20).fill(0), ...Array(20).fill(0.5), 0, 0.99, 0.99];
    const rng = () => { if (!rolls.length) throw Error("Duplicate damage or save"); return rolls.shift()!; };
    const waiting = resolvePlayerBurst(combat, caster, SPELLS.meteor_swarm, "party", 9, () => 0, rng,
      undefined, { additionalZones: ["exit", "middle", "enemy"] }, findHero)?.waiting;
    const prompt = waiting?.pendingReaction;
    if (!waiting || prompt?.kind !== "save" || !prompt.inspired || prompt.playerBurst?.kind !== "burst") throw Error("Missing meteor save");
    expect(prompt.playerBurst.targets).toEqual([actor.id, ogre.id]);
    expect(pendingPlayerBurst(waiting, { ...prompt, playerBurst: { ...prompt.playerBurst,
      additionalZones: ["exit", "exit", "enemy"] } }, caster, caster)).toBeNull();
    const landed = resumePlayerBurst(waiting, caster, prompt, prompt.inspired, rng, undefined, undefined, undefined, offer);
    const focus = landed.state.pendingReaction;
    if (focus?.kind !== "save" || !focus.inspired || focus.playerBurst?.kind !== "focus") throw Error("Missing meteor focus");
    expect(focus.dc).toBe(50);
    expect(pendingPlayerBurst(landed.state, focus, caster, caster)?.dc).toBe(50);
    const after = resumePlayerBurst(landed.state, caster, focus, focus.inspired, rng, undefined, undefined, undefined, offer);
    expect(after.state.combatants[0].hp).toBe(100);
    expect(after.state.combatants[0].concentration).toBeUndefined();
    expect(after.state.combatants[1].hp).toBe(ogre.hp - 50);
    expect(rolls).toEqual([]);
  });

  it("applies Flame Strike's typed damage together with a single concentration check", () => {
    const cleric = { ...character, className: "cleric" as const, level: 11 };
    const wizard = { ...character, id: "wizard", className: "wizard" as const, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [cleric, wizard], monsters: [{ kind: "fire_giant", count: 1 }, { kind: "zombie", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0.8, 0, 0),
    });
    combat.combatants = combat.combatants.map((actor) => actor.id === wizard.id ? {
      ...actor, zoneId: "enemy", concentration: { id: "blur", spell: "blur", targetId: wizard.id, expiresRound: 11, saveModifier: 3 },
    } : actor);
    const rolls = [...Array<number>(9).fill(0.5), 0, 0, 0, 0.99];
    const result = resolveSpellBurst(combat, cleric, SPELLS.flame_strike, "enemy", 6, () => 0, () => {
      if (!rolls.length) throw new Error("Extra save or damage roll");
      return rolls.shift()!;
    }, "radiant");
    expect(rolls).toEqual([]);
    expect(result?.damageParts).toMatchObject([
      { type: "fire", roll: { expression: "4d6", total: 16 } },
      { type: "radiant", roll: { expression: "5d6", total: 20 } },
    ]);
    expect(result?.results).toMatchObject([
      { targetId: wizard.id, hp: 64, concentration: { save: { dc: 18, success: true } } },
      { name: "Fire Giant", damage: 20 },
      { name: "Zombie", hp: 0 },
    ]);
    expect(result?.results[2].fortitude).toBeUndefined();
  });

  it("keeps the selected weapon and attack count when mixed multiattack pauses for Shield", () => {
    const hero = { ...character, hp: 100, maxHp: 100 };
    const combat = startCombat({
      characters: [hero], monsters: [{ kind: "brown_bear", count: 1 }], rng: seq(0, 0.99),
    });
    const bite = resolveMonsterTurn(combat, seq(0.75, 0));
    expect(bite?.log).toContain("Bite (1/2)");
    expect(bite?.action?.attack.damage?.expression).toBe("1d8+4");
    const claws = resolveMonsterTurn(bite!.state, seq(0.75), () => "shield");
    expect(claws?.state.pendingShield?.meleeOption).toBe(0);
    const continued = resolveShieldReaction(claws!.state, false, seq(0, 0));
    expect(continued?.log).toContain("Claws (2/2)");
    expect(continued?.action?.attack.damage?.expression).toBe("2d6+4");
    expect(continued?.state.combatants[continued.state.turnIndex]?.id).toBe(hero.id);
  });

  it("uses the imported Berserker's Reckless trait until the start of its next turn", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "berserker", count: 1 }], rng: seq(0, 0.99),
    });
    const result = resolveMonsterTurn(combat, seq(0, 0));
    expect(result?.action?.attack.attack.mode).toBe("advantage");
    const berserker = result!.state.combatants.find(({ kind }) => kind === "monster")!;
    const hero = result!.state.combatants.find(({ kind }) => kind === "pc")!;
    expect(berserker.reckless).toBe(true);
    expect(combatAttackMode(hero, berserker)).toBe("advantage");
    expect(advanceTurn(result!.state).state.combatants.find(({ id }) => id === berserker.id)?.reckless).toBeUndefined();
  });

  it("shares Acid Splash damage across nearby creatures and scales Eldritch Blast by beams", () => {
    const wizard = { ...character, className: "wizard" as const, level: 5 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "axe_beak", count: 2 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0, 0),
    });
    const [first, second] = combat.combatants.filter(({ kind }) => kind === "monster");
    const distant = {
      ...combat, combatants: combat.combatants.map((actor) => actor.id === second.id ? { ...actor, zoneId: "middle" } : actor),
    };
    const splash = (state: CombatState, ids: string[], rng: Rng) =>
      resolveSpellGroup(state, wizard, SPELLS.acid_splash, 0, ids, () => 0, false, rng);
    const noRoll = () => { throw new Error("Invalid spell targets must not roll"); };
    expect(splash(distant, [first.id, second.id], noRoll).ok).toBe(false);
    expect(splash(combat, [first.id, first.id], noRoll).ok).toBe(false);
    const result = splash(combat, [first.id, second.id], seq(0.5, 0.5, 0, 0.99));
    expect(result).toMatchObject({
      ok: true, damageRoll: { total: 8 },
      targets: [{ targetId: first.id, damage: 8 }, { targetId: second.id, damage: 0 }],
    });
    expect([1, 5, 11, 17].map((level) => spellTargetCount(SPELLS.eldritch_blast, level, 0))).toEqual([1, 2, 3, 4]);
    expect(spellDamageExpression(SPELLS.eldritch_blast, 17, 0)).toBe("1d10");
  });

  it("measures every Chain Lightning jump from its first target", () => {
    const wizard = { ...character, className: "wizard" as const, level: 13 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "ogre", count: 3 }],
      layout: encounterLayout("open-approach"), rng: seq(0.99, 0.2, 0.1, 0),
    });
    const [first, second, third] = combat.combatants.filter(({ kind }) => kind === "monster");
    combat.combatants = combat.combatants.map((actor) =>
      actor.id === second.id ? { ...actor, zoneId: "middle" } :
        actor.id === third.id ? { ...actor, zoneId: "party" } : actor);
    const cast = (ids: string[], rng: Rng) =>
      resolveSpellGroup(combat, wizard, SPELLS.chain_lightning, 7, ids, () => 0, false, rng);
    const noRoll = () => { throw new Error("Invalid jump should not roll"); };
    expect(cast([first.id, second.id, third.id], noRoll).ok).toBe(false);
    expect(cast([first.id, first.id], noRoll).ok).toBe(false);
    const rolls = [...Array<number>(10).fill(0), 0, 0.99];
    const resolved = cast([first.id, second.id], () => rolls.shift()!);
    expect(rolls).toEqual([]);
    expect(resolved).toMatchObject({
      ok: true, damageRoll: { expression: "10d8", total: 10 },
      targets: [{ targetId: first.id, damage: 10 }, { targetId: second.id, damage: 5 }],
    });
    expect(spellTargetCount(SPELLS.chain_lightning, wizard.level, 7)).toBe(5);
  });

  it("applies the chosen Blindness/Deafness condition and honors a satyr's Magic Resistance", () => {
    const wizard = { ...character, className: "wizard" as const, level: 3 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "satyr", count: 1 }], rng: seq(0.99, 0),
    });
    const [caster, satyr] = combat.combatants;
    const cast = (condition: "blinded" | "deafened", rng: Rng) =>
      resolveSpellGroup(combat, wizard, SPELLS.blindness_deafness, 2, [satyr.id], () => 0, false, rng, undefined, condition);
    const resisted = cast("blinded", seq(0, 0.99));
    expect(resisted).toMatchObject({ ok: true, targets: [{ save: { mode: "advantage", success: true } }] });
    const blinded = cast("blinded", seq(0, 0));
    expect(blinded.ok).toBe(true);
    if (!blinded.ok) return;
    expect(canSeeCombatant(blinded.state, blinded.state.combatants[1], caster)).toBe(false);
    const deafened = cast("deafened", seq(0, 0));
    expect(deafened.ok).toBe(true);
    if (!deafened.ok) return;
    expect(combatConditions(deafened.state.combatants[1])).toContain("deafened");
    expect(canSeeCombatant(deafened.state, deafened.state.combatants[1], caster)).toBe(true);
  });

  it("uses Hold Monster for living beasts and lets a cult fanatic cast Hold Person", () => {
    const wizard = { ...character, className: "wizard" as const, level: 9 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "wolf", count: 1 }, { kind: "zombie", count: 1 }], rng: seq(0.99, 0, 0),
    });
    const wolf = combat.combatants.find(({ monsterKind }) => monsterKind === "wolf")!;
    const zombie = combat.combatants.find(({ monsterKind }) => monsterKind === "zombie")!;
    const cast = (spell: typeof SPELLS.hold_monster, target: Combatant) =>
      resolveSpellGroup(combat, wizard, spell, 5, [target.id], () => 0, false, seq(0));
    expect(cast(SPELLS.hold_person, wolf).ok).toBe(false);
    expect(cast(SPELLS.hold_monster, zombie).ok).toBe(false);
    const result = cast(SPELLS.hold_monster, wolf);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const held = result.state.combatants.find(({ id }) => id === wolf.id)!;
    expect(conditionCriticalOnHit(held, 5)).toBe(true);
    expect(conditionCriticalOnHit(held, 10)).toBe(false);

    const ambush = startCombat({
      characters: [wizard, { ...character, id: "fighter" }], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout: encounterLayout("close-quarters"), rng: seq(0, 0.2, 0.99),
    });
    const fanatic = resolveMonsterTurn(ambush, seq(0));
    expect(fanatic?.spell).toMatchObject({ spell: "hold_person", slotLevel: 2, condition: "paralyzed" });
    expect(fanatic?.state.combatants[0].monsterSlotsUsed).toEqual([0, 1]);
  });

  it("weighs control spells against attacks according to difficulty and expected saves", () => {
    const hero = { ...character, hp: 30, maxHp: 30 };
    const ally = { ...hero, id: "second-hero" };
    const combat = startCombat({
      characters: [hero, ally], monsters: [{ kind: "cult_fanatic", name: "Prior Voss", count: 1 }],
      rng: seq(0.8, 0.7, 0.99),
    });
    const saveModifier = (target: Combatant, ability: string) =>
      ability === "wis" && target.id === hero.id ? 15 : 0;
    const act = (difficulty: "story" | "standard" | "challenging", state = combat) =>
      resolveMonsterTurn(state, seq(0), undefined, difficulty, undefined, saveModifier);

    expect(act("story")?.spell?.spell).toBe("shield_of_faith");
    for (const difficulty of ["standard", "challenging"] as const) {
      const result = act(difficulty);
      expect(result?.spell).toMatchObject({ spell: "hold_person", targetId: ally.id, condition: "paralyzed" });
      expect(result?.log).toContain("Prior Voss");
      expect(result?.state.combatants[0].monsterSlotsUsed).toEqual([0, 1]);
    }
    const solo = { ...combat, combatants: combat.combatants.filter(({ id }) => id !== hero.id) };
    expect(act("standard", solo)?.spell).toMatchObject({ spell: "hold_person", targetId: ally.id });
    const spent = { ...solo, combatants: [{ ...solo.combatants[0], monsterSlotsUsed: [0, 3] }, solo.combatants[1]] };
    expect(act("challenging", spent)?.spell?.spell).toBe("shield_of_faith");
  });

  it("values a marginal control opportunity more on Challenging than on Standard", () => {
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "cult_fanatic", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const saveModifier = (_target: Combatant, ability: string) => ability === "wis" ? 8 : 0;
    expect(resolveMonsterTurn(combat, seq(0), undefined, "standard", undefined, saveModifier)?.spell?.spell)
      .toBe("shield_of_faith");
    expect(resolveMonsterTurn(combat, seq(0), undefined, "challenging", undefined, saveModifier)?.spell?.spell)
      .toBe("hold_person");
  });

  it("applies Power Word Stun at the current HP threshold without an initial save", () => {
    const wizard = { ...character, className: "wizard" as const, level: 15 };
    const combat = startCombat({
      characters: [wizard], monsters: [{ kind: "fire_giant", count: 1 }], rng: seq(0.99, 0),
    });
    const [caster, giant] = combat.combatants;
    const cast = (hp: number) => resolveSpellGroup({
      ...combat, combatants: [caster, { ...giant, hp }],
    }, wizard, SPELLS.power_word_stun, 8, [giant.id], () => 0, false, () => {
      throw new Error("Power Word Stun does not roll on casting");
    });
    expect(cast(151)).toMatchObject({ ok: true, targets: [{ save: null, condition: undefined }] });
    const castAtThreshold = cast(150);
    expect(castAtThreshold).toMatchObject({ ok: true, targets: [{ save: null, condition: "stunned" }] });
    if (!castAtThreshold.ok) return;
    const stunned = advanceTurn(castAtThreshold.state).state;
    const recovered = resolveMonsterTurn(stunned, seq(0.99));
    expect(recovered?.action).toBeNull();
    expect(recovered?.conditionSaves?.[0].save.success).toBe(true);
    expect(combatConditions(recovered!.state.combatants[1])).not.toContain("stunned");
  });

  it("applies Pack Tactics and lets Dodge cancel its advantage until the hero's next turn", () => {
    const combat = startCombat({
      characters: [character],
      monsters: [{ kind: "wolf", count: 2 }],
      layout: encounterLayout("close-quarters"),
      rng: seq(0, 0.9, 0.8),
    });
    const hero = combat.combatants.find(({ kind }) => kind === "pc")!;
    const positioned = {
      ...combat,
      combatants: combat.combatants.map((actor) => actor.kind === "monster" ? { ...actor, zoneId: "middle" } : actor),
    };
    expect(resolveMonsterTurn(positioned, seq(0, 0, 0.1))?.action?.attack.attack.mode).toBe("advantage");

    const dodging = { ...hero, conditions: ["dodging"] };
    const first = resolveMonsterTurn({
      ...positioned,
      combatants: positioned.combatants.map((actor) => actor.id === hero.id ? dodging : actor),
    }, seq(0, 0));
    expect(first?.action?.attack.attack.mode).toBe("normal");
    expect(combatSaveMode(dodging, "dex")).toBe("advantage");
    expect(combatAttackMode(positioned.combatants[0], dodging)).toBe("disadvantage");
    expect(resolveMonsterTurn(first!.state, seq(0, 0))?.state.combatants.find(({ id }) => id === hero.id)?.conditions).toEqual([]);
  });
});

describe("positioned encounters", () => {
  it("charges extra movement through difficult terrain without changing distance or ignoring cover", () => {
    const layout = encounterLayout("barricaded-approach");
    const combat = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }], layout, rng: seq(0.99, 0),
    });
    const hero = combat.combatants.find(({ kind }) => kind === "pc")!;
    const enemy = combat.combatants.find(({ kind }) => kind === "monster")!;
    const moved = moveCombatant(combat, hero, "middle");
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const behindCover = moved.state.combatants.find(({ id }) => id === hero.id)!;
    expect(moved.feet).toBe(10);
    expect(moved.state.turn?.movementSpent).toBe(20);
    expect(zoneDistance(layout, "party", "enemy")).toBe(30);
    expect(encounterCoverBonus(moved.state, enemy, behindCover)).toBe(2);
    expect(encounterCoverBonus(moved.state, { ...enemy, zoneId: "middle" }, behindCover)).toBe(0);
  });

  it("uses the shortest measured path even when there is a longer direct connection", () => {
    const layout = encounterLayout("open-approach");
    layout.paths.push({ from: "party", to: "enemy", feet: 80 });
    expect(zoneDistance(layout, "party", "enemy")).toBe(40);
    expect(zoneDistance(layout, "enemy", "exit")).toBe(50);
    expect(zoneDistance(layout, "party", "party")).toBe(0);
  });

  it("moves a monster within its speed and only attacks once it is in reach", () => {
    const combat = startCombat({
      characters: [character],
      monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("open-approach"),
      rng: seq(0.1, 0.99),
    });
    const first = resolveMonsterTurn(combat, seq(0.5));
    expect(first?.action).toBeNull();
    expect(first?.state.combatants.find(({ kind }) => kind === "monster")?.zoneId).toBe("middle");
    expect(first?.state.combatants.find(({ kind }) => kind === "pc")?.hp).toBe(character.hp);
    if (!first) throw new Error("Expected a monster turn");
    const second = resolveMonsterTurn(advanceTurn(first.state).state, seq(0, 0.5));
    expect(second?.action?.targetId).toBe(character.id);
    expect(second?.state.combatants.find(({ kind }) => kind === "monster")?.zoneId).toBe("party");
  });

  function fightAt(enemyStart: string, hp = character.hp) {
    return startCombat({
      characters: [{ ...character, hp }],
      monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart },
      rng: seq(0.9, 0),
    });
  }

  it("spends a monster reaction only when a hero leaves reach and renews it at the monster's next turn", () => {
    const combat = fightAt("middle");
    const stillInReach = resolvePlayerMove(combat, combat.combatants[0], "middle", seq(0));
    if (!stillInReach.ok) throw new Error(stillInReach.error);
    expect(stillInReach.reactions).toHaveLength(0);
    const move = resolvePlayerMove(combat, combat.combatants[0], "exit", seq(0));
    if (!move.ok) throw new Error(move.error);
    expect(move.reactions).toHaveLength(1);
    expect(move.reactions[0]?.action.attack.hit).toBe(false);
    expect(move.state.combatants[1]?.reactionSpent).toBe(true);

    const back = resolvePlayerMove(move.state, move.state.combatants[0], "party", seq(0));
    if (!back.ok) throw new Error(back.error);
    const again = resolvePlayerMove(back.state, back.state.combatants[0], "exit", seq(0.99));
    if (!again.ok) throw new Error(again.error);
    expect(again.reactions).toHaveLength(0);
    expect(advanceTurn(again.state).state.combatants[1]?.reactionSpent).toBe(false);
  });

  it("stops movement before leaving the threatened zone if the reaction downs the hero", () => {
    const combat = fightAt("middle", 1);
    const move = resolvePlayerMove(combat, combat.combatants[0], "exit", seq(0.99, 0, 0));
    if (!move.ok) throw new Error(move.error);
    expect(move.outcome).toBe("ongoing");
    expect(move.state.combatants[0]).toMatchObject({ hp: 0, zoneId: "party" });
    expect(move.reactions[0]?.action.downed).toBe(true);
  });

  it("prevents a departure reaction after Disengage and requires movement to exit", () => {
    const combat = fightAt("exit");
    const atExit = { ...combat.combatants[0], zoneId: "exit", inspiration: { sides: 6 as const, expiresRound: 51 } };
    const state = { ...combat, combatants: [atExit, combat.combatants[1]] };
    const shortOnMovement = { ...state, turn: { ...combatTurn(state), movementSpent: 26 } };
    expect(resolveRetreat(shortOnMovement, atExit)).toMatchObject({ ok: false });

    const safe = { ...state, turn: { ...combatTurn(state), action: "other" as const, disengaged: true } };
    const retreated = resolveRetreat(safe, atExit, seq(0.99));
    if (!retreated.ok) throw new Error(retreated.error);
    expect(retreated.reactions).toHaveLength(0);
    expect(retreated.outcome).toBe("retreat");
    expect(retreated.state.combatants[0]).toMatchObject({ hp: character.hp, withdrawn: true });
    expect(retreated.state.combatants[0].inspiration).toEqual(atExit.inspiration);
  });
});

describe("dice", () => {
  it("parses dice expressions", () => {
    expect(parseDice("2d6+3")).toEqual({ count: 2, sides: 6, modifier: 3 });
    expect(parseDice("1d20 - 2")).toEqual({ count: 1, sides: 20, modifier: -2 });
    expect(parseDice("nonsense")).toBeNull();
  });

  it("rolls dice deterministically for a fixed rng", () => {
    const roll = rollDice(2, 6, 3, seq(0.5, 0.5));
    expect(roll.rolls).toEqual([4, 4]);
    expect(roll.total).toBe(11);
    expect(roll.expression).toBe("2d6+3");
  });

  it("rejects invalid expressions", () => {
    expect(() => rollExpression("1d")).toThrow();
  });
});

describe("modifiers", () => {
  it("computes ability modifiers", () => {
    expect(abilityModifier(1)).toBe(-5);
    expect(abilityModifier(8)).toBe(-1);
    expect(abilityModifier(10)).toBe(0);
    expect(abilityModifier(15)).toBe(2);
    expect(abilityModifier(20)).toBe(5);
  });

  it("computes proficiency bonus by level", () => {
    expect(proficiencyBonus(1)).toBe(2);
    expect(proficiencyBonus(4)).toBe(2);
    expect(proficiencyBonus(5)).toBe(3);
    expect(proficiencyBonus(17)).toBe(6);
  });
});

describe("checks and attacks", () => {
  it("compares the ability check total to the DC even on natural 1s and 20s", () => {
    expect(abilityCheck({ modifier: 0, dc: 25, rng: seq(0.99) })).toMatchObject({
      natural: 20, total: 20, success: false, criticalSuccess: false,
    });
    expect(abilityCheck({ modifier: 8, dc: 5, rng: seq(0) })).toMatchObject({
      natural: 1, total: 9, success: true, criticalFailure: false,
    });
  });

  it("uses advantage and disadvantage", () => {
    const advantage = abilityCheck({
      modifier: 0,
      dc: 10,
      mode: "advantage",
      rng: seq(0.05, 0.7),
    });
    expect(advantage.natural).toBe(15);
    expect(advantage.discarded).toBe(2);

    const disadvantage = abilityCheck({
      modifier: 0,
      dc: 10,
      mode: "disadvantage",
      rng: seq(0.05, 0.7),
    });
    expect(disadvantage.natural).toBe(2);
    expect(disadvantage.discarded).toBe(15);
  });

  it("doubles damage dice on a critical hit", () => {
    const result = rollAttack({
      attackBonus: 5,
      targetAc: 15,
      damage: "1d8+3",
      rng: seq(0.99, 0, 0),
    });
    expect(result.critical).toBe(true);
    expect(result.hit).toBe(true);
    expect(result.damage?.count).toBe(2);
    expect(result.damage?.total).toBe(5);
  });

  it("misses and rolls no damage on a low attack", () => {
    const result = rollAttack({
      attackBonus: 0,
      targetAc: 15,
      damage: "1d8+3",
      rng: seq(0.05),
    });
    expect(result.hit).toBe(false);
    expect(result.damage).toBeNull();
  });
});

describe("characters", () => {
  it("builds a level 1 fighter from the standard array", () => {
    const draft = createCharacterDraft({
      name: "Kael",
      ancestry: "Human",
      className: "fighter",
    });
    expect(draft.abilities).toEqual({ str: 15, con: 14, dex: 13, wis: 12, cha: 10, int: 8 });
    expect(draft.maxHp).toBe(12);
    expect(draft.ac).toBe(16);
    expect(draft.skills).toEqual(["athletics", "intimidation"]);
  });

  it("rolls 4d6-drop-lowest and assigns by class priority", () => {
    const preset = CLASS_PRESETS.rogue;
    const abilities = rollAbilitiesFor(
      preset,
      seq(0.5, 0.5, 0.5, 0.5, 0.5, 0.5),
    );
    const draft = createCharacterDraft({
      name: "Vex",
      ancestry: "Elf",
      className: "rogue",
      abilities,
    });
    expect(Object.values(draft.abilities)).toEqual([12, 12, 12, 12, 12, 12]);
    expect(draft.maxHp).toBe(9);
  });
});

describe("leveling", () => {
  it("maps experience totals to levels and thresholds", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(299)).toBe(1);
    expect(levelForXp(300)).toBe(2);
    expect(levelForXp(2_699)).toBe(3);
    expect(levelForXp(2_700)).toBe(4);
    expect(levelForXp(355_000)).toBe(20);
    expect(levelForXp(1_000_000)).toBe(20);

    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(5)).toBe(6_500);
    expect(xpToNextLevel(0)).toBe(300);
    expect(xpToNextLevel(355_000)).toBeNull();
  });

  it("computes HP from the class hit die, constitution and level", () => {
    const preset = CLASS_PRESETS.fighter;
    const abilities = { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 };
    // d10 + CON 2 at level 1, then average 8 per level.
    expect(maxHpFor(preset, abilities, 1)).toBe(12);
    expect(maxHpFor(preset, abilities, 2)).toBe(20);
    expect(maxHpFor(preset, abilities, 5)).toBe(44);
  });

  it("levels a character and adds the new hit points", () => {
    const { character: leveled, levelsGained } = awardXp(
      { ...character, hp: 5 },
      300,
    );
    expect(levelsGained).toBe(1);
    expect(leveled.level).toBe(2);
    expect(leveled.xp).toBe(300);
    expect(leveled.maxHp).toBe(20);
    // 5 current + 8 from the new hit die, capped at the new maximum.
    expect(leveled.hp).toBe(13);
    expect(leveled.proficiencyBonus).toBe(2);
  });

  it("raises proficiency at tier boundaries", () => {
    const { character: leveled, levelsGained } = awardXp(character, 6_500);
    expect(levelsGained).toBe(4);
    expect(leveled.level).toBe(5);
    expect(leveled.proficiencyBonus).toBe(3);
    expect(leveled.maxHp).toBe(44);
  });

  it("never downgrades a character below their current level", () => {
    const veteran = { ...character, level: 5, xp: 0 };
    const result = applyLevel(veteran);
    expect(result.levelsGained).toBe(0);
    expect(result.character.level).toBe(5);
  });

  it("caps at level 20", () => {
    const { character: leveled } = awardXp(character, 1_000_000);
    expect(leveled.level).toBe(20);
    expect(leveled.maxHp).toBe(164);
    expect(xpToNextLevel(leveled.xp)).toBeNull();
  });
});

describe("ability score improvements", () => {
  const wizard: Character = {
    ...character,
    className: "wizard",
    level: 4,
    xp: 2_700,
    abilities: { str: 8, dex: 13, con: 15, int: 16, wis: 12, cha: 10 },
    maxHp: 26,
    hp: 10,
    ac: 11,
    skills: ["arcana"],
  };

  it("grants class-appropriate ASI levels", () => {
    expect(ABILITY_SCORE_MAX).toBe(20);
    expect(asiSlotsFor("wizard", 3)).toBe(0);
    expect(asiSlotsFor("wizard", 4)).toBe(1);
    expect(asiSlotsFor("wizard", 8)).toBe(2);
    expect(asiSlotsFor("fighter", 4)).toBe(1);
    expect(asiSlotsFor("fighter", 5)).toBe(1);
    expect(asiSlotsFor("fighter", 6)).toBe(2);
    expect(asiSlotsFor("rogue", 10)).toBe(3);
    expect(asiSlotsFor("barbarian", 20)).toBe(5);
  });

  it("counts unspent increases", () => {
    expect(
      pendingAbilityIncreases({ className: "wizard", level: 4, asiTaken: 0 }),
    ).toBe(1);
    expect(
      pendingAbilityIncreases({ className: "wizard", level: 5, asiTaken: 1 }),
    ).toBe(0);
    expect(
      pendingAbilityIncreases({ className: "fighter", level: 6, asiTaken: 1 }),
    ).toBe(1);
  });

  it("raises one ability by 2 and spends the increase", () => {
    const result = applyAbilityIncrease(wizard, [{ ability: "int", amount: 2 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.character.abilities.int).toBe(18);
    expect(result.character.asiTaken).toBe(1);
    expect(result.character.maxHp).toBe(26);
    expect(result.character.ac).toBe(11);
  });

  it("raises two abilities by 1 and re-derives HP and AC", () => {
    const result = applyAbilityIncrease(wizard, [
      { ability: "con", amount: 1 },
      { ability: "dex", amount: 1 },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.character.abilities.con).toBe(16);
    expect(result.character.abilities.dex).toBe(14);
    // CON 15→16 adds 4 max HP across four levels; current HP rises by the same.
    expect(result.character.maxHp).toBe(30);
    expect(result.character.hp).toBe(14);
    // Wizard AC is 10 + DEX, which rises from +1 to +2.
    expect(result.character.ac).toBe(12);
    expect(
      armorClassFor(CLASS_PRESETS.wizard, result.character.abilities),
    ).toBe(12);
  });

  it("refuses illegal choices, capped abilities and spent increases", () => {
    expect(applyAbilityIncrease(wizard, [{ ability: "int", amount: 1 }]).ok).toBe(
      false,
    );
    expect(
      applyAbilityIncrease(wizard, [
        { ability: "con", amount: 1 },
        { ability: "con", amount: 1 },
      ]).ok,
    ).toBe(false);
    expect(
      applyAbilityIncrease(
        { ...wizard, abilities: { ...wizard.abilities, int: 19 } },
        [{ ability: "int", amount: 2 }],
      ).ok,
    ).toBe(false);
    expect(
      applyAbilityIncrease(
        { ...wizard, abilities: { ...wizard.abilities, int: 20 } },
        [{ ability: "int", amount: 1 }, { ability: "con", amount: 1 }],
      ).ok,
    ).toBe(false);
    expect(applyAbilityIncrease({ ...wizard, level: 3 }, [{ ability: "int", amount: 2 }]).ok).toBe(
      false,
    );
    expect(
      applyAbilityIncrease({ ...wizard, asiTaken: 1 }, [
        { ability: "int", amount: 2 },
      ]).ok,
    ).toBe(false);
  });
});

describe("feats", () => {
  const mage: Character = {
    ...character,
    id: "pc-feat",
    className: "wizard",
    level: 4,
    xp: 2_700,
    abilities: { str: 8, dex: 13, con: 15, int: 16, wis: 12, cha: 10 },
    maxHp: 26,
    hp: 20,
    ac: 11,
    skills: ["arcana"],
    feats: [],
  };

  it("defines feat effects the engine can apply", () => {
    expect(FEATS.tough.hpPerLevel).toBe(2);
    expect(FEATS.alert.initiativeBonus).toBe(5);
    expect(FEATS.skilled.skillChoices).toBe(3);
    expect(featHpBonus([], 5)).toBe(0);
    expect(featHpBonus(["tough"], 5)).toBe(10);
    expect(initiativeBonusFor([])).toBe(0);
    expect(initiativeBonusFor(["alert"])).toBe(5);
  });

  it("reports passive scores with and without Observant", () => {
    expect(passiveSkillScore(mage, "perception")).toBe(11);
    const observant = {
      ...mage,
      feats: ["observant"] as Character["feats"],
    };
    expect(passiveSkillScore(observant, "perception")).toBe(16);
    expect(passiveSkillScore(observant, "investigation")).toBe(18);
    // Observant only boosts Perception and Investigation.
    expect(passiveSkillScore(observant, "stealth")).toBe(11);
  });

  it("requires Strength 13 to take Grappler", () => {
    expect(applyFeat({ ...mage, abilities: { ...mage.abilities, str: 12 } }, "grappler").ok).toBe(false);
    expect(applyFeat({ ...mage, abilities: { ...mage.abilities, str: 13 } }, "grappler")).toMatchObject({
      ok: true, character: { feats: ["grappler"], asiTaken: 1 },
    });
  });

  it("takes Tough and re-derives max and current HP", () => {
    const result = applyFeat(mage, "tough");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.character.feats).toEqual(["tough"]);
    expect(result.character.asiTaken).toBe(1);
    expect(result.character.maxHp).toBe(mage.maxHp + 8);
    expect(result.character.hp).toBe(28);
    expect(pendingAbilityIncreases(result.character)).toBe(0);
  });

  it("takes Alert and adds its bonus to initiative", () => {
    const alerted = {
      ...mage,
      feats: ["alert"] as Character["feats"],
    };
    const state = startCombat({
      characters: [alerted],
      monsters: [],
      rng: seq(0.5),
    });
    // d20 11 + DEX 1 + Alert 5.
    expect(state.combatants[0]?.initiative).toBe(17);
  });

  it("takes Skilled with three new proficiencies", () => {
    const result = applyFeat(mage, "skilled", {
      skills: ["stealth", "perception", "nature"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.character.skills).toEqual([
      "arcana",
      "stealth",
      "perception",
      "nature",
    ]);
    expect(result.character.asiTaken).toBe(1);
  });

  it("rejects illegal feat choices", () => {
    expect(applyFeat({ ...mage, level: 3 }, "tough").ok).toBe(false);
    expect(
      applyFeat(
        { ...mage, feats: ["tough"] as Character["feats"] },
        "tough",
      ).ok,
    ).toBe(false);
    expect(applyFeat(mage, "skilled", { skills: ["stealth"] }).ok).toBe(false);
    expect(
      applyFeat(mage, "skilled", {
        skills: ["stealth", "stealth", "perception"],
      }).ok,
    ).toBe(false);
    expect(
      applyFeat(mage, "skilled", {
        skills: ["arcana", "stealth", "perception"],
      }).ok,
    ).toBe(false);
  });
});

describe("bestiary", () => {
  it("exposes stat blocks and formats saves for display", () => {
    expect(isMonsterKey("goblin")).toBe(true);
    expect(isMonsterKey("not_a_monster")).toBe(false);
    expect(formatMonsterSaves(BESTIARY.goblin)).toBe("DEX +2");
    expect(formatMonsterSaves({ ...BESTIARY.goblin, saves: undefined })).toBe(
      "none",
    );
    expect(BESTIARY.ogre.attackBonus).toBeGreaterThan(0);
    expect(BESTIARY.dragon_wyrmling.saves?.con).toBe(3);
  });

  it("stamps monster combatants with their bestiary kind", () => {
    const state = startCombat({
      characters: [character],
      monsters: [{ kind: "goblin", count: 1 }],
      rng: seq(0.5, 0.5),
    });
    const monster = state.combatants.find(
      (combatant) => combatant.kind === "monster",
    );
    expect(monster?.monsterKind).toBe("goblin");
    expect(monster?.name).toBe("Goblin");
    expect(monster?.ac).toBe(BESTIARY.goblin.ac);
  });
});

describe("combat", () => {
  it("sorts initiative and starts combat", () => {
    const state = startCombat({
      characters: [character],
      monsters: [{ kind: "goblin", count: 2 }],
      rng: seq(0.5, 0.5, 0.5),
    });
    expect(state.combatants).toHaveLength(3);
    expect(state.round).toBe(1);
    expect(state.turnIndex).toBe(0);
    // Goblins: d20 11 + dex 2 = 13, PC: d20 11 + dex 1 = 12.
    expect(state.combatants.map((combatant) => combatant.initiative)).toEqual([
      13, 13, 12,
    ]);
    expect(state.combatants[0]?.kind).toBe("monster");
    expect(state.combatants[2]?.kind).toBe("pc");
  });

  it("advances turns, wraps rounds and skips the fallen", () => {
    const base: CombatState = {
      active: true,
      round: 1,
      turnIndex: 2,
      combatants: [
        { ...pcCombatant, initiative: 15 },
        { ...monsterCombatant, initiative: 10, hp: 0 },
        {
          ...monsterCombatant,
          id: "mon-2",
          name: "Goblin Two",
          initiative: 8,
        },
      ],
    };
    const result = advanceTurn(base);
    expect(result.outcome).toBe("ongoing");
    expect(result.state.turnIndex).toBe(0);
    expect(result.state.round).toBe(2);
  });

  it("ends combat when one side is wiped out", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [pcCombatant, { ...monsterCombatant, hp: 0 }],
    };
    expect(advanceTurn(state).outcome).toBe("victory");

    const defeat = advanceTurn({
      ...state,
      combatants: [{ ...pcCombatant, hp: 0, life: { status: "dead" } }, monsterCombatant],
    });
    expect(defeat.outcome).toBe("defeat");
  });

  it("clamps damage at zero and heals back up", () => {
    const downed = applyDamage(monsterCombatant, 99);
    expect(downed.hp).toBe(0);
    expect(downed.conditions).toContain("dead");

    const revived = heal(
      { ...pcCombatant, hp: 0, conditions: ["unconscious"] },
      5,
    );
    expect(revived.hp).toBe(5);
    expect(revived.conditions).not.toContain("unconscious");
  });
});

describe("surprise", () => {
  it("compares every defender's passive Perception to the lowest ambusher and respects Alert", () => {
    const scout = { ...character, id: "scout", name: "Scout", abilities: { ...character.abilities, wis: 16 }, skills: ["perception" as const] };
    const fighter = { ...character, id: "fighter", name: "Fighter", abilities: { ...character.abilities, wis: 8 }, skills: [] };
    const lookout: Character = { ...fighter, id: "lookout", name: "Lookout", feats: ["alert"] };
    const heroes = [scout, fighter, lookout];
    const encounter = startCombat({ characters: heroes, monsters: [{ kind: "goblin", count: 2 }], rng: seq(0, 0, 0, 0.9, 0.8) });
    const ambush = resolveAmbush(encounter, heroes, "monsters", seq(0.99, 0.2))!;
    expect(ambush.checks.map(({ roll }) => roll?.total)).toEqual([26, 11]);
    expect(ambush.defenders.filter(({ surprised }) => surprised).map(({ id }) => id)).toEqual([fighter.id]);
    const surprised = ambush.state.combatants.findIndex(({ id }) => id === fighter.id);
    const next = resolveSurprisedTurn({ ...ambush.state, turnIndex: surprised })!;
    expect(next.log).toContain("Fighter is surprised");
    expect(next.state.combatants[surprised].surprised).toBeUndefined();
  });

  it("treats motionless awakened plants as undetected without rolling Stealth", () => {
    const heroes = [character, { ...character, id: "lookout", feats: ["alert" as const] }];
    const encounter = startCombat({
      characters: heroes, monsters: [{ kind: "awakened_tree", count: 1 }, { kind: "awakened_shrub", count: 1 }],
      rng: seq(0.9, 0.8, 0.1, 0),
    });
    const ambush = resolveAmbush(encounter, heroes, "monsters", () => { throw new Error("unexpected Stealth roll"); })!;
    expect(ambush.checks.map(({ roll }) => roll)).toEqual([null, null]);
    expect(ambush.defenders.filter(({ surprised }) => surprised).map(({ id }) => id)).toEqual([character.id]);

    const mixed = startCombat({
      characters: [character], monsters: [{ kind: "awakened_tree", count: 1 }, { kind: "goblin", count: 1 }],
      rng: seq(0.9, 0.1, 0),
    });
    expect(resolveAmbush(mixed, [character], "monsters", seq(0))?.defenders[0].surprised).toBe(false);
  });

  it("trades the default Hunter defenses for Steel Will and Uncanny Dodge at their respective levels", () => {
    const ranger = createCharacterDraft({ name: "Ash", className: "ranger", ancestry: "Human", level: 15 });
    const tactics = { startingPath: "hunter", startingDefensiveTactics: "steel_will" } as const;
    const both = { ...tactics, startingSuperiorDefense: "uncanny_dodge" } as const;
    expect(startingTraining({ ...ranger, level: 6 }, tactics).ok).toBe(false);
    expect(startingTraining({ ...ranger, level: 7 }, tactics).ok).toBe(true);
    expect(startingTraining({ ...ranger, level: 14 }, both).ok).toBe(false);
    expect(startingTraining(ranger, { startingSuperiorDefense: "uncanny_dodge" }).ok).toBe(false);
    const trained = startingTraining(ranger, both);
    if (!trained.ok) throw Error(trained.error);
    const hero = { ...character, ...trained.character };
    expect(hasUncannyDodge(hero)).toBe(true);
    expect(chooseMartialTraining(hero, { kind: "defensiveTactics", defensiveTactics: "escape_the_horde" }).ok).toBe(false);
    expect(chooseMartialTraining(hero, { kind: "superiorDefense", superiorDefense: "evasion" }).ok).toBe(false);
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 1 }], rng: seq(0.99, 0) });
    const actor = state.combatants[0];
    expect(actor).toMatchObject({ escapeTheHorde: false, steelWill: true, evasion: false });
    expect(combatSaveMode(actor, "wis", undefined, false, "frightened")).toBe("advantage");
    expect(combatSaveMode(actor, "wis", "spell", true, "frightened")).toBe("normal");
    expect(combatSaveMode(actor, "wis", "spell", false, "charmed")).toBe("normal");
  });

  it("locks Hunter Multiattack at level 11 and limits Whirlwind to 5 feet even with reach", () => {
    const ranger = createCharacterDraft({ name: "Ash", className: "ranger", ancestry: "Human", level: 11, startingLoadout: "twin-swords" });
    const options = { startingPath: "hunter", startingStyle: "two_weapon_fighting", startingMultiattack: "whirlwind" } as const;
    expect(startingTraining({ ...ranger, level: 10 }, options).ok).toBe(false);
    expect(startingTraining(ranger, { startingMultiattack: "whirlwind" }).ok).toBe(false);
    const trained = startingTraining(ranger, options);
    if (!trained.ok) throw Error(trained.error);
    const hero = { ...character, ...trained.character };
    expect(hero.martialTraining?.styles).toEqual(["two_weapon_fighting"]);
    expect(chooseMartialTraining(hero, { kind: "multiattack", multiattack: "volley" }).ok).toBe(false);
    const state = startCombat({ characters: [hero], monsters: [{ kind: "ogre", count: 2 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.5, 0) });
    const [actor, first, second] = state.combatants;
    const reach = { ...hero, supplies: { ...hero.supplies!, equipment: { ...hero.supplies!.equipment!, weapon: "whip" as const, offhand: null } } };
    expect(characterWeapon(reach).reach).toBe(10);
    expect(spendWhirlwindStrike(state, reach, first).ok).toBe(false);
    first.zoneId = second.zoneId = "middle";
    const attack = spendWhirlwindStrike(state, hero, first);
    if (!attack.ok) throw Error(attack.error);
    const next = { ...state, turn: attack.turn };
    expect(spendWeaponAttack(attack.turn, hero).ok).toBe(false);
    expect(spendWhirlwindStrike(next, hero, first).ok).toBe(false);
    expect(spendWhirlwindStrike(next, hero, second).ok).toBe(true);
    actor.zoneId = "middle";
    expect(spendWhirlwindStrike(next, hero, second).ok).toBe(false);
  });

  it("limits Volley by level, weapon, terrain, control and the regular action even under Haste", () => {
    const hunter = { ...character, ...createCharacterDraft({ name: "Ash", className: "ranger", ancestry: "Human", level: 11 }),
      martialTraining: { styles: [], archetype: "hunter" as const } };
    const state = startCombat({ characters: [hunter], monsters: [{ kind: "ogre", count: 2 }],
      layout: encounterLayout("close-quarters"), rng: seq(0.99, 0.4, 0) });
    const [actor, first, second] = state.combatants;
    actor.conditions.push("hasted");
    const turn = combatTurn(state);
    expect(spendVolleyShot(state, { ...hunter, level: 10 }, first, "party").ok).toBe(false);
    expect(spendVolleyShot(state, { ...hunter, martialTraining: undefined }, first, "party").ok).toBe(false);
    actor.conditions.push("slowed");
    expect(spendVolleyShot(state, hunter, first, "party").ok).toBe(false);
    actor.conditions.pop();
    expect(spendVolleyShot({ ...state, turn: { ...turn, action: "other" } }, hunter, first, "party").ok).toBe(false);
    const loaded = { ...hunter, supplies: { ...hunter.supplies!, equipment: { ...hunter.supplies!.equipment!, weapon: "crossbow_light" as const } } };
    expect(spendVolleyShot(state, loaded, first, "party").ok).toBe(false);
    const start = spendVolleyShot({ ...state, turn }, hunter, first, "party");
    if (!start.ok) throw Error(start.error);
    expect(start.turn.action).toBe("other");
    expect(start.turn.hasteActionUsed).toBeFalsy();
    const next = { ...state, turn: start.turn };
    expect(spendVolleyShot(next, hunter, second, "middle").ok).toBe(false);
    expect(spendVolleyShot(next, hunter, second, "party").ok).toBe(true);
    actor.zoneId = "middle";
    expect(spendVolleyShot(next, hunter, second, "party").ok).toBe(false);
    actor.zoneId = "party";
    state.layout!.paths.find(p => p.to === "enemy")!.blocksLineOfEffect = true;
    expect(spendVolleyShot(next, hunter, second, "party").ok).toBe(false);
  });

  it("gives Hunters Escape the Horde only on opportunity attacks and Evasion at 15", () => {
    const encounter = (level: number) => {
      const trained = startingTraining(createCharacterDraft({ name: "Ash", className: "ranger", ancestry: "Human", level }),
        { startingPath: "hunter", startingStyle: "archery" });
      if (!trained.ok) throw Error(trained.error);
      return startCombat({ characters: [{ ...character, ...trained.character }], monsters: [{ kind: "goblin", count: 1 }],
        layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" }, rng: seq(0.99, 0) });
    };
    for (const level of [6, 7, 14, 15]) {
      const state = encounter(level);
      const actor = state.combatants[0];
      expect(actor.evasion).toBe(level >= 15);
      const move = resolvePlayerMove(state, actor, "exit", seq(0.9, 0, 0));
      if (!move.ok) throw Error(move.error);
      expect(move.reactions[0].action.attack.attack.mode).toBe(level >= 7 ? "disadvantage" : "normal");
      expect(resolveMonsterTurn(advanceTurn(state).state, seq(0.1))?.action?.attack.attack.mode).toBe("normal");
    }
  });

  it("blocks a surprised monster's opportunity attack only until its first turn ends", () => {
    const encounter = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }],
      layout: { ...encounterLayout("close-quarters"), enemyStart: "middle" },
      surprise: { heroIds: [], monsterIndices: [0] },
      rng: seq(0.99, 0),
    });
    expect(opportunityAttackers(encounter, encounter.combatants[0], "exit")).toHaveLength(0);
    const skipped = resolveMonsterTurn(advanceTurn(encounter).state)!;
    expect(skipped.action).toBeNull();
    expect(opportunityAttackers(skipped.state, skipped.state.combatants[0], "exit")).toHaveLength(1);
  });
});

describe("deterministic monster turns", () => {
  it("lets an illusory sound distract a monster that lost track of the party until the monster discerns it", () => {
    const state = startCombat({
      characters: [character], monsters: [{ kind: "goblin", count: 1 }],
      layout: encounterLayout("shadowed-ruins"), rng: seq(0, 0.99),
    });
    const [goblin, hero] = state.combatants;
    state.combatants[1] = {
      ...hero, zoneId: "middle", hiding: { from: [goblin.id], stealth: 15 },
      minorIllusion: { id: "sound", kind: "sound", zoneId: "enemy", description: "A dropped coin", dc: 13, expiresRound: 11, discernedBy: [] },
    };
    const first = resolveMonsterTurn(state, seq(0.9))!;
    expect(first.action).toBeNull();
    expect(first.illusionInspection).toMatchObject({ illusionId: "sound", success: true });
    expect(first.state.combatants[1].minorIllusion?.discernedBy).toEqual([goblin.id]);
    const next = resolveMonsterTurn(advanceTurn(first.state).state, seq(0))!;
    expect(next.search).toMatchObject({ observerId: goblin.id });
    expect(next.illusionInspection).toBeUndefined();
  });

  it("deflects a weapon hit before resistance, preserving the roll and volley", () => {
    const monk = { ...character, className: "monk" as const, level: 3, hp: 30, maxHp: 30 };
    const state = startCombat({ characters: [monk], monsters: [{ kind: "scout", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99) });
    const [enemy, hero] = state.combatants;
    const offer = () => "deflect-missiles" as const;
    const hit = resolveMonsterTurn(state, seq(0.9), offer)!.state;
    const pending = hit.pendingReaction!;
    if (pending.kind !== "deflect-missiles") throw Error("Expected deflection");
    expect(offerAttackReaction(state, enemy, hero, pending.attack, offer)).toBeNull();
    expect(offerAttackReaction(state, enemy, { ...hero, reactionSpent: true }, pending.attack, offer, { ranged: true })).toBeNull();
    expect(offerAttackReaction(state, { ...enemy, monsterKind: "efreeti" }, hero, pending.attack, offer, { ranged: true })).toBeNull();
    const defend = (pc = monk, rng = seq(0, 0.99)) => resolveAttackReaction(hit, "deflect-missiles", rng,
      undefined, undefined, offer, undefined, false, pc);
    expect(defend({ ...monk, level: 2 })).toBeNull();
    const caught = defend()!;
    expect(caught.action?.attack.attack).toEqual(pending.attack);
    expect(caught.action).toMatchObject({ damage: 0, deflection: { caught: true, roll: { total: 14 } } });
    expect(caught.state.pendingReaction).toMatchObject({ kind: "return-missile", next: "continue" });
    expect(caught.state.combatants[1].reactionSpent).toBe(true);
    expect(caught.state.turn?.monsterAttacks).toBe(1);
    expect(missileTargets(state, hero)).toEqual([enemy]);
    expect(canCatchMissile(state, monk, { ...enemy, monsterKind: "hill_giant" }, hero)).toBe(false);
    expect(canCatchMissile({ ...state, combatants: [hero, { ...enemy, grapple: { sourceId: hero.id, slowsMovement: true, athletics: 1 } }] },
      monk, enemy, hero)).toBe(false);
    const partial = defend(monk, seq(0.99, 0))!;
    expect(partial.action).toMatchObject({ damage: 5, deflection: { caught: false, roll: { total: 5 } } });
    expect(partial.state.pendingReaction).toBeUndefined();
    const pass = resolveAttackReaction(hit, "pass", seq(0.99))!;
    expect(pass.action?.damage).toBe(10);
    expect(pass.state.combatants[1].reactionSpent).toBeFalsy();
    hit.combatants[1].fiendResistance = "piercing";
    expect(defend(monk, seq(0.99, 0))!.action?.damage).toBe(2);
    hit.layout!.paths = hit.layout!.paths.map(path => ({ ...path, feet: 40 }));
    expect(defend()!.state.pendingReaction).toBeUndefined();
  });

  it("keeps a scout committed to two longbow attacks across a reaction", () => {
    const state = startCombat({
      characters: [{ ...character, hp: 60, maxHp: 60 }], monsters: [{ kind: "scout", count: 1 }],
      layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    const [scout, hero] = state.combatants;
    const first = resolveMonsterTurn(state, seq(0))!;
    expect(first.log).toContain("Longbow (1/2)");
    expect(first.state.turn).toMatchObject({ monsterAttacks: 1, monsterRangedVolley: true });

    const second = resolveMonsterTurn(first.state, seq(0.9), () => "shield")!;
    expect(second.state.pendingShield).toMatchObject({ attackerId: scout.id, targetId: hero.id, ranged: true });
    const finished = resolveShieldReaction(second.state, false, seq(0))!;
    expect(finished.log).toContain("Longbow (2/2)");
    expect(finished.action?.attack.damage?.expression).toBe("1d8+2");
    expect(finished.state.turnIndex).toBe(1);
    expect(finished.state.turn?.monsterRangedVolley).toBeUndefined();

    const deafened = { ...scout, conditions: ["deafened"] };
    const hidden = { ...hero, hiding: { from: [scout.id], stealth: 10 } };
    expect(searchForHidden({ ...state, combatants: [deafened, hidden] }, deafened, seq(0, 0.9)).roll.mode).toBe("advantage");
  });

  it("uses one-handed longswords in the veteran's sequence and reserves the ogre's javelin for range", () => {
    const hero = { ...character, hp: 60, maxHp: 60 };
    const state = startCombat({
      characters: [hero], monsters: [{ kind: "veteran", count: 1 }], rng: seq(0, 0.99),
    });
    const first = resolveMonsterTurn(state, seq(0.9, 0))!;
    const second = resolveMonsterTurn(first.state, seq(0.9, 0))!;
    const third = resolveMonsterTurn(second.state, seq(0.9, 0))!;
    expect([first, second, third].map(({ action }) => action?.attack.damage?.expression)).toEqual(["1d8+3", "1d8+3", "1d6+3"]);
    expect(third.state.turnIndex).toBe(1);
    expect(BESTIARY.half_red_dragon_veteran.breath).toMatchObject({ name: "Fire Breath", range: 15, recharge: 5 });

    const approach = startCombat({
      characters: [hero], monsters: [{ kind: "ogre", count: 1 }], layout: encounterLayout("open-approach"), rng: seq(0, 0.99),
    });
    expect(resolveMonsterTurn(approach, seq(0.9, 0.9, 0, 0))?.log).toContain("with Javelin");
  });

  it("applies Sunlight Sensitivity to a kobold in direct sunlight and cancels Pack Tactics", () => {
    const state = startCombat({
      characters: [character], monsters: [{ kind: "kobold", count: 2 }],
      layout: encounterLayout("sunlit-clearing"), rng: seq(0, 0.99, 0.5),
    });
    const [kobold, ally, hero] = state.combatants;
    const positioned = { ...state, combatants: [{ ...kobold, zoneId: "party" }, { ...ally, zoneId: "party" }, hero] };
    const [attacker] = positioned.combatants;
    expect(combatAttackMode(attacker, hero, false, false, 0, positioned)).toBe("disadvantage");
    expect(combatAttackMode(kobold, hero, false, false, 40, state)).toBe("normal");
    const attack = resolveMonsterTurn(positioned, seq(0.9, 0));
    expect(attack?.action?.attack.attack.mode).toBe("normal");

    const hiding = { ...hero, hiding: { from: [attacker.id], stealth: 10 } };
    expect(searchForHidden({ ...positioned, combatants: [attacker, hiding] }, attacker, seq(0.9, 0)).roll.mode).toBe("disadvantage");
    const cannotSee = { ...attacker, conditions: ["blinded"] };
    expect(searchForHidden({ ...positioned, combatants: [cannotSee, hiding] }, cannotSee, seq(0.9)).roll.mode).toBe("normal");
  });

  it("lets an ogre zombie survive lethal damage except for critical hits or radiant damage", () => {
    const state = startCombat({ characters: [character], monsters: [{ kind: "ogre_zombie", count: 1 }], rng: seq(0.9, 0) });
    const ogre = { ...state.combatants[1], hp: 3, conditions: ["poisoned"] };
    expect(combatConditions(ogre)).not.toContain("poisoned");
    expect(resolveCombatDamage(ogre, 8, false, seq(0.9))).toMatchObject({ target: { hp: 1 }, fortitude: { dc: 13, success: true } });
    expect(resolveCombatDamage(ogre, 8, false, seq(0)).target.hp).toBe(0);
    const noRoll = () => { throw new Error("unexpected Undead Fortitude roll"); };
    expect(resolveCombatDamage(ogre, 8, true, noRoll).target.hp).toBe(0);
    expect(resolveCombatDamage(ogre, 8, false, noRoll, "radiant").target.hp).toBe(0);
  });

  const encounter: CombatState = {
    active: true,
    round: 1,
    turnIndex: 0,
    combatants: [
      { ...monsterCombatant, initiative: 15 },
      { ...pcCombatant, initiative: 12 },
    ],
  };

  it("lets an acolyte spend a slot healing an ally and fall back to Sacred Flame when empty", () => {
    const acolyte = { ...monsterCombatant, monsterKind: "acolyte", zoneId: "middle" };
    const ally = { ...monsterCombatant, id: "ally", hp: 2, zoneId: "middle" };
    const hero = { ...pcCombatant, zoneId: "party" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("close-quarters"), combatants: [acolyte, ally, hero],
    };
    const healed = resolveMonsterTurn(combat, seq(0))!;
    expect(healed.spell).toMatchObject({ spell: "cure_wounds", targetId: ally.id, targetHp: 5, slotLevel: 1 });
    expect(healed.state.combatants[0].monsterSlotsUsed).toEqual([1]);

    const depleted = { ...combat, combatants: [{ ...acolyte, monsterSlotsUsed: [3] }, ally, hero] };
    const flame = resolveMonsterTurn(depleted, seq(0.5, 0), undefined, undefined, undefined, (_, ability) => ability === "dex" ? 2 : 0)!;
    expect(flame.spell).toMatchObject({ spell: "sacred_flame", targetId: hero.id, slotLevel: 0, save: { dc: 12, total: 3 }, damage: 5 });
    expect(flame.state.combatants[0].monsterSlotsUsed).toEqual([3]);
  });

  it("rolls the attack, applies damage, and hands the turn back", () => {
    // Attack d20 16 + 4 = 20 vs AC 16 (hit), damage 1d6+2 = 6.
    const result = resolveMonsterTurn(encounter, seq(0.75, 0.5));
    expect(result).not.toBeNull();
    const turn = result as NonNullable<typeof result>;
    expect(turn.action?.damage).toBe(6);
    expect(turn.action?.targetHp).toBe(6);
    expect(turn.state.combatants.find((c) => c.kind === "pc")?.hp).toBe(6);
    expect(turn.state.turnIndex).toBe(1);
    expect(turn.state.round).toBe(1);
    expect(turn.outcome).toBe("ongoing");
    expect(turn.log).toContain("HIT");
  });

  it("logs a miss without changing hit points", () => {
    // Attack d20 11 + 4 = 15 vs AC 16 (miss).
    const result = resolveMonsterTurn(encounter, seq(0.5));
    const turn = result as NonNullable<typeof result>;
    expect(turn.action?.damage).toBe(0);
    expect(turn.action?.targetHp).toBe(12);
    expect(turn.log).toContain("MISS");
    expect(turn.state.turnIndex).toBe(1);
    expect(turn.outcome).toBe("ongoing");
  });

  it("weighs finishing a wounded hero more heavily on Challenging than on Story or Standard", () => {
    const wounded = { ...pcCombatant, hp: 3, ac: 19 };
    const standing = { ...pcCombatant, id: "standing", ac: 14 };
    const combat = { ...encounter, combatants: [monsterCombatant, wounded, standing] };

    expect(resolveMonsterTurn(combat, seq(0), undefined, "story")?.action?.targetId).toBe(standing.id);
    expect(resolveMonsterTurn(combat, seq(0), undefined, "standard")?.action?.targetId).toBe(standing.id);
    expect(resolveMonsterTurn(combat, seq(0), undefined, "challenging")?.action?.targetId).toBe(wounded.id);
  });

  it("prefers a reachable shot to swinging at a heavily armored front line", () => {
    const bandit = { ...monsterCombatant, monsterKind: "bandit", zoneId: "enemy" };
    const guard = { ...pcCombatant, ac: 22, zoneId: "enemy" };
    const exposed = { ...pcCombatant, id: "exposed", ac: 10, zoneId: "party" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("open-approach"), combatants: [bandit, guard, exposed],
    };

    const result = resolveMonsterTurn(combat, seq(0.75, 0.75, 0))!;
    expect(result.action).toMatchObject({ targetId: exposed.id, attack: { attack: { mode: "disadvantage" } } });
    expect(result.log).toContain("Light Crossbow");
  });

  it("reselects a legal target for the second blow after the first hero falls", () => {
    const giant = { ...monsterCombatant, monsterKind: "hill_giant" };
    const wounded = { ...pcCombatant, hp: 5, ac: 10 };
    const standing = { ...pcCombatant, id: "standing", ac: 25 };
    const combat: CombatState = { ...encounter, combatants: [giant, standing, wounded] };

    const first = resolveMonsterTurn(combat, seq(0.75, 0, 0, 0))!;
    expect(first.action).toMatchObject({ targetId: wounded.id, downed: true });
    const second = resolveMonsterTurn(first.state, seq(0))!;
    expect(second.action?.targetId).toBe(standing.id);
    expect(second.log).toContain("(2/2)");
  });

  it("aims a save spell at the more vulnerable hero", () => {
    const acolyte = { ...monsterCombatant, monsterKind: "acolyte", zoneId: "enemy" };
    const agile = { ...pcCombatant, zoneId: "party" };
    const exposed = { ...agile, id: "exposed" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("open-approach"), combatants: [acolyte, agile, exposed],
    };
    const result = resolveMonsterTurn(combat, seq(0, 0), undefined, "challenging", undefined,
      (target) => target.id === agile.id ? 6 : 0)!;
    expect(result.spell).toMatchObject({ spell: "sacred_flame", targetId: exposed.id });
  });

  it("lets a goblin Hide as a bonus action when fog prevents observers from seeing it", () => {
    const goblin = { ...monsterCombatant, zoneId: "middle" };
    const hero = { ...pcCombatant, zoneId: "enemy", passivePerception: 13 };
    const lookout = { ...pcCombatant, id: "lookout", zoneId: "party", passivePerception: 20 };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("shadowed-ruins"), combatants: [goblin, hero, lookout],
    };
    const result = resolveMonsterTurn(combat, seq(0, 0, 0.55))!;
    expect(result.action?.attack.hit).toBe(false);
    expect(result.hide).toMatchObject({ roll: { total: 18 }, hiddenFrom: [hero.id] });
    expect(canTargetCombatant(result.state, hero, result.state.combatants[0])).toBe(false);
    const found = searchForHidden(result.state, hero, seq(0.95));
    expect(found.state.combatants[0].hiding).toBeUndefined();
  });

  it("uses Nimble Escape to Disengage before leaving a hero's reach", () => {
    const goblin = { ...monsterCombatant, zoneId: "enemy" };
    const hidden: Combatant = {
      ...pcCombatant, zoneId: "enemy", conditions: ["invisible"], hiding: { stealth: 20, from: [goblin.id] },
    };
    const visible = { ...pcCombatant, id: "guard", zoneId: "party" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("open-approach"), combatants: [goblin, hidden, visible],
    };
    const result = resolveMonsterTurn(combat, seq(), undefined, undefined, () => true)!;
    expect(result.state.pendingReaction).toBeUndefined();
    expect(result.state.combatants[0].zoneId).toBe("middle");
    expect(result.log).toContain("Nimble Escape to Disengage");
  });

  it("lets Undead Fortitude prevent lethal damage unless it was radiant or critical", () => {
    const zombie = { ...monsterCombatant, monsterKind: "zombie", hp: 8 };
    const saved = resolveCombatDamage(zombie, 8, false, seq(0.75), "fire");
    expect(saved).toMatchObject({ target: { hp: 1, conditions: [] }, fortitude: { dc: 13, modifier: 3, success: true } });
    expect(resolveCombatDamage(zombie, 8, false, seq(0), "fire")).toMatchObject({
      target: { hp: 0, conditions: ["dead"] }, fortitude: { success: false },
    });
    const noRoll = () => { throw new Error("This damage should not roll Undead Fortitude."); };
    expect(resolveCombatDamage(zombie, 8, false, noRoll, "radiant").target.hp).toBe(0);
    expect(resolveCombatDamage(zombie, 8, true, noRoll, "slashing").target.hp).toBe(0);
    expect(resolveCombatDamage(zombie, 99, false, noRoll, "poison").target.hp).toBe(8);
  });

  it("uses the hero's Strength save against a wolf bite and recalculates crawling after an opportunity attack", () => {
    const wolf = { ...monsterCombatant, monsterKind: "wolf", zoneId: "middle" };
    const hero = { ...pcCombatant, zoneId: "party" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("close-quarters"), combatants: [wolf, hero],
    };
    const saved = resolveMonsterTurn(combat, seq(0.75, 0, 0, 0.4), undefined, undefined, undefined,
      (_, ability) => ability === "str" ? 2 : 0)!;
    expect(saved.action?.knockdown).toMatchObject({ dc: 11, save: { total: 11, success: true } });
    expect(saved.state.combatants[1].conditions).not.toContain("prone");

    const heroTurn = { ...combat, turnIndex: 1, turn: { ...combatTurn(combat), movementSpent: 15 } };
    const move = resolvePlayerMove(heroTurn, hero, "exit", seq(0.75, 0, 0, 0));
    if (!move.ok) throw new Error(move.error);
    expect(move.state.combatants[0].reactionSpent).toBe(true);
    expect(move.state.combatants[1]).toMatchObject({ zoneId: "party", conditions: ["prone"] });
    expect(move.state.turn?.movementSpent).toBe(15);
  });

  it("uses wyrmling blindsight through fog and against Blur, but not through total cover", () => {
    const dragon = { ...monsterCombatant, monsterKind: "dragon_wyrmling", zoneId: "enemy" };
    const hero: Combatant = {
      ...pcCombatant, zoneId: "middle",
      concentration: { id: "blur-1", spell: "blur", targetId: pcCombatant.id, expiresRound: 11, saveModifier: 2 },
    };
    const combat: CombatState = { ...encounter, layout: encounterLayout("shadowed-ruins"), combatants: [dragon, hero] };
    expect(canSeeCombatant(combat, dragon, hero)).toBe(true);
    expect(combatAttackMode(dragon, hero, false, false, 5, combat)).toBe("normal");
    expect(canSeeCombatant(combat, dragon, { ...hero, zoneId: "exit" })).toBe(false);
    const distant = { ...hero, zoneId: "party" };
    expect(combatAttackMode(dragon, distant, false, false, 15, combat)).toBe("disadvantage");
  });

  it("lets a hill giant multiattack from 10 feet and react when a hero leaves that reach", () => {
    const giant = { ...monsterCombatant, name: "Hill Giant", monsterKind: "hill_giant", zoneId: "enemy" };
    const hero = { ...pcCombatant, zoneId: "party" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("close-quarters"), combatants: [giant, hero],
    };
    const first = resolveMonsterTurn(combat, seq(0, 0))!;
    expect(first.log).toContain("Greatclub (1/2)");
    expect(first.state.combatants[0].zoneId).toBe("enemy");
    expect(resolveMonsterTurn(first.state, seq(0, 0))?.state.turnIndex).toBe(1);

    const heroTurn = { ...combat, turnIndex: 1 };
    expect(opportunityAttackers(heroTurn, hero, "middle")).toEqual([]);
    expect(opportunityAttackers(heroTurn, hero, "exit")).toMatchObject([{ kind: "hill_giant" }]);
  });

  it("uses a bandit's crossbow at long range, retaining cover and the weapon through Shield", () => {
    const layout = encounterLayout("barricaded-approach");
    const combat: CombatState = {
      ...encounter,
      layout: { ...layout, paths: layout.paths.map((path) => ({ ...path, feet: 100 })) },
      combatants: [
        { ...monsterCombatant, monsterKind: "bandit", zoneId: "enemy" },
        { ...pcCombatant, zoneId: "middle" },
      ],
    };
    const waiting = resolveMonsterTurn(combat, seq(0.75, 0.85), () => "shield")!;
    expect(waiting.state.pendingShield).toMatchObject({
      ranged: true, targetAc: 18, attack: { natural: 16, mode: "disadvantage" },
    });
    expect(waiting.state.combatants[0].zoneId).toBe("enemy");
    const resolved = resolveShieldReaction(waiting.state, false, seq(0.5))!;
    expect(resolved.action?.attack.damage?.expression).toBe("1d8+1");
    expect(resolved.log).toContain("Light Crossbow");
  });

  it("rolls breath damage once per zone and only attempts recharge once per turn", () => {
    const combat: CombatState = {
      ...encounter,
      layout: encounterLayout("close-quarters"),
      combatants: [
        { ...monsterCombatant, monsterKind: "dragon_wyrmling", zoneId: "enemy" },
        { ...pcCombatant, zoneId: "party" },
        { ...pcCombatant, id: "pc-2", zoneId: "party" },
      ],
    };
    const first = resolveMonsterTurn(combat, seq(0, 0, 0, 0, 0, 0.45), undefined, undefined, undefined,
      (target) => target.id === "pc-2" ? 2 : 0)!;
    expect(first.breath?.damageRoll?.rolls).toEqual([1, 1, 1, 1]);
    expect(first.breath?.targets.map(({ damage }) => damage)).toEqual([4, 2]);
    expect(first.state.combatants[0].breathSpent).toBe(true);

    const next = advanceTurn(advanceTurn(first.state).state).state;
    const failed = resolveMonsterTurn(next, seq(0.5))!;
    expect(failed.recharge).toMatchObject({ roll: { total: 4 }, recharged: false });
    const bite = resolveMonsterTurn(failed.state, seq(0, 0))!;
    expect(bite.recharge).toBeUndefined();
    expect(bite.breath).toBeUndefined();
    expect(bite.action?.attack.hit).toBe(false);

    const following = advanceTurn(advanceTurn(bite.state).state).state;
    const ready = resolveMonsterTurn(following, seq(0.75))!;
    expect(ready.recharge).toMatchObject({ roll: { total: 5 }, recharged: true });
    expect(resolveMonsterTurn(ready.state, seq(0, 0, 0, 0, 0))?.breath).toBeDefined();
  });

  it("aims breath away from allies and can save it in favor of a bite", () => {
    const dragon = { ...monsterCombatant, monsterKind: "dragon_wyrmling", zoneId: "middle" };
    const mixedZone = { ...pcCombatant, zoneId: "enemy" };
    const clearZone = { ...pcCombatant, id: "clear-zone", zoneId: "party" };
    const ally = { ...monsterCombatant, id: "ally", hp: 15, maxHp: 15, zoneId: "enemy" };
    const combat: CombatState = {
      ...encounter, layout: encounterLayout("close-quarters"),
      combatants: [dragon, mixedZone, clearZone, ally],
    };
    const aimed = resolveMonsterTurn(combat, seq())!;
    expect(aimed.breath?.targets.map(({ targetId }) => targetId)).toEqual([clearZone.id]);
    const mixedOnly = { ...combat, combatants: [dragon, mixedZone, ally] };
    const conserved = resolveMonsterTurn(mixedOnly, seq())!;
    expect(conserved.action?.targetId).toBe(mixedZone.id);
    expect(conserved.breath).toBeUndefined();
    expect(conserved.state.combatants[0].breathSpent).toBeUndefined();
  });

  it("conserves a recharge ability against a lone target on Story", () => {
    const dragon = { ...monsterCombatant, monsterKind: "dragon_wyrmling" };
    const hero = { ...pcCombatant, ac: 10 };
    const combat: CombatState = { ...encounter, combatants: [dragon, hero] };

    expect(resolveMonsterTurn(combat, seq(0), undefined, "story")?.action?.targetId).toBe(hero.id);
    expect(resolveMonsterTurn(combat, seq(), undefined, "standard")?.breath).toBeDefined();
  });

  it("gives the last dying hero a death save before combat can end in defeat", () => {
    const desperate: CombatState = {
      ...encounter,
      combatants: [
        { ...monsterCombatant, initiative: 15 },
        { ...pcCombatant, hp: 5, initiative: 12 },
      ],
    };
    const result = resolveMonsterTurn(desperate, seq(0.75, 0.5));
    const turn = result as NonNullable<typeof result>;
    expect(turn.action?.downed).toBe(true);
    expect(turn.outcome).toBe("ongoing");
    expect(turn.state.turnIndex).toBe(1);
    expect(turn.log).toContain("falls");
    const rolled = resolveCombatDeathSave(turn.state, seq(0.99));
    expect(rolled?.natural).toBe(20);
    expect(rolled?.target.hp).toBe(1);
    expect(rolled?.state.turnIndex).toBe(1);
    expect(rolled?.state.round).toBe(turn.state.round);
  });

  it("only acts for monsters", () => {
    expect(resolveMonsterTurn({ ...encounter, turnIndex: 1 })).toBeNull();
    expect(resolveMonsterTurn({ ...encounter, active: false })).toBeNull();
  });
});

describe("player combat maneuvers", () => {
  const fighter: Character = { ...character, id: pcCombatant.id, className: "fighter", level: 5 };
  const target = { ...monsterCombatant, zoneId: "middle" };
  const actor = { ...pcCombatant, zoneId: "party" };
  const encounter: CombatState = {
    active: true, round: 1, turnIndex: 0, layout: encounterLayout("close-quarters"), combatants: [actor, target],
  };

  it("pauses only contested maneuvers, applies the Strength floor after inspiration and preserves the pin budget", () => {
    const hero: Character = { ...fighter, abilities: { ...fighter.abilities, str: 16 }, feats: ["grappler"] };
    const inspired: Combatant = { ...actor, strengthCheckFloor: 16, inspiration: { sides: 8, expiresRound: 101 } };
    const state = { ...encounter, combatants: [inspired, target] };
    const held = offerManeuverInspiration(state, hero, target.id, { kind: "grapple" }, false, seq(0))!;
    expect(held.roll.total).toBeLessThan(16);
    expect(validManeuverInspiration(held.state, hero, held.state.pendingReaction)).toBe(true);
    expect(validManeuverInspiration(held.state, hero, { ...held.state.pendingReaction, attempt: { kind: "pin" } })).toBe(false);
    const roll = { ...held.roll, total: held.roll.total + 2, modifier: held.roll.modifier + 2 };
    const grapple = resolveManeuver(state, inspired, hero, "grapple", target.id, undefined, seq(0), false, roll);
    if (!grapple.ok) throw Error(grapple.error);
    expect(grapple.check).toMatchObject({ natural: 1, total: 16, rolledTotal: roll.total });
    expect(grapple.success).toBe(true);
    expect(offerManeuverInspiration(grapple.state, hero, target.id, { kind: "pin" })).toBeNull();
    const fresh = { ...state, combatants: grapple.state.combatants };
    const pin = offerManeuverInspiration(fresh, hero, target.id, { kind: "pin" }, false, seq(0.95))!;
    expect(validManeuverInspiration(pin.state, hero, pin.state.pendingReaction)).toBe(true);
    expect(resolveManeuver(fresh, inspired, hero, "pin", target.id, undefined, seq(0), false, pin.roll))
      .toMatchObject({ success: true, state: { turn: { action: "other" } } });
    const helpless = { ...state, combatants: [inspired, { ...target, conditions: ["stunned"] }] };
    expect(offerManeuverInspiration(helpless, hero, target.id, { kind: "shove" })).toBeNull();
    expect(resolveManeuver(helpless, inspired, hero, "shove", target.id, undefined, () => { throw Error("No contest"); }))
      .toMatchObject({ success: true, check: null });
  });

  it("spends one attack each on a push and a knockdown, including Extra Attack", () => {
    const pushed = resolveManeuver(encounter, actor, fighter, "shove", target.id, "enemy", seq(0.99, 0));
    expect(pushed).toMatchObject({ ok: true, success: true, state: { turn: { weaponAttacks: 1 } } });
    if (!pushed.ok) throw new Error(pushed.error);
    expect(pushed.state.combatants[1]).toMatchObject({ zoneId: "enemy", conditions: [] });
    const move = resolvePlayerMove(pushed.state, actor, "middle");
    if (!move.ok) throw new Error(move.error);
    const knocked = resolveManeuver(move.state, move.state.combatants[0], fighter, "shove", target.id, undefined, seq(0.99, 0));
    expect(knocked).toMatchObject({ ok: true, success: true, state: { turn: { weaponAttacks: 2 } } });
    if (!knocked.ok) throw new Error(knocked.error);
    expect(knocked.state.combatants[1].conditions).toContain("prone");
    expect(resolveManeuver(knocked.state, knocked.state.combatants[0], fighter, "shove", target.id)).toMatchObject({ ok: false });

    const monstersTurn = advanceTurn(knocked.state).state;
    const stood = standUp(monstersTurn, monstersTurn.combatants[1]);
    expect(stood?.turn?.movementSpent).toBe(15);
    expect(stood?.combatants[1].conditions).not.toContain("prone");
  });

  it("limits Grappler advantage to the holder and restrains both sides only after a successful pin", () => {
    const hero: Character = { ...fighter, abilities: { ...fighter.abilities, str: 16 }, feats: ["grappler"] };
    const held = resolveManeuver(encounter, actor, hero, "grapple", target.id, undefined, seq(0.99, 0));
    if (!held.ok) throw new Error(held.error);
    const enemy = held.state.combatants[1];
    expect(combatAttackMode(actor, enemy)).toBe("advantage");
    expect(combatAttackMode({ ...actor, id: "another" }, enemy)).toBe("normal");
    expect(resolveManeuver(held.state, actor, hero, "pin", enemy.id).ok).toBe(false);
    const fresh = { ...encounter, combatants: held.state.combatants };
    expect(resolveManeuver(fresh, actor, fighter, "pin", enemy.id).ok).toBe(false);
    const failed = resolveManeuver(fresh, actor, hero, "pin", enemy.id, undefined, seq(0, 0.99));
    expect(failed).toMatchObject({ success: false, state: { turn: { action: "other" } } });
    const pin = resolveManeuver(fresh, actor, hero, "pin", enemy.id, undefined, seq(0.99, 0));
    if (!pin.ok) throw new Error(pin.error);
    for (const participant of pin.state.combatants) {
      expect(combatConditions(participant)).toContain("restrained");
      expect(remainingMovement(pin.state, participant)).toBe(0);
    }
    const escaped = resolveMonsterTurn(advanceTurn(pin.state).state, seq(0.99, 0));
    expect(escaped?.escape?.success).toBe(true);
    for (const participant of escaped!.state.combatants) expect(combatConditions(participant)).not.toContain("restrained");
  });

  it("drags a grappled enemy at half speed and lets it escape on its turn", () => {
    const result = resolveManeuver(encounter, actor, fighter, "grapple", target.id, undefined, seq(0.99, 0));
    if (!result.ok) throw new Error(result.error);
    expect(result.state.combatants[1].conditions).toContain("grappled");
    expect(remainingMovement(result.state, actor)).toBe(15);
    const moved = resolvePlayerMove(result.state, actor, "exit");
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.reactions).toEqual([]);
    expect(moved.state.combatants.map(({ zoneId }) => zoneId)).toEqual(["exit", "exit"]);

    const escaped = resolveMonsterTurn(advanceTurn(moved.state).state, seq(0.99, 0));
    expect(escaped?.escape?.success).toBe(true);
    expect(escaped?.state.combatants[1].grapple).toBeUndefined();
    expect(escaped?.state.combatants[1].conditions).not.toContain("grappled");
  });

  it("consumes Help on the next ally attack and expires unused Help at the helper's next turn", () => {
    const ally = { ...actor, id: "pc-2" };
    const distracted = { ...target, helpedBy: [actor.id] };
    const state = { ...encounter, combatants: [actor, ally, distracted] };
    expect(combatAttackMode(actor, distracted, false, false, 5, state)).toBe("normal");
    expect(combatAttackMode(ally, distracted, false, false, 5, state)).toBe("advantage");
    expect(consumeAttackAdvantages(state, ally, distracted).helpedBy).toBeUndefined();
    expect(advanceTurn({ ...state, turnIndex: 2 }).state.combatants[2].helpedBy).toBeUndefined();
  });

  it("reveals a hidden creature only to the hero who successfully Searches", () => {
    const ally = { ...actor, id: "pc-2" };
    const hidden = { ...target, hiding: { stealth: 11, from: [actor.id, ally.id] } };
    const result = searchForHidden({ ...encounter, combatants: [actor, ally, hidden] }, actor, seq(0.45), 2);
    expect(result.roll.total).toBe(12);
    expect(result.found).toEqual([hidden]);
    expect(result.state.combatants[2].hiding?.from).toEqual([ally.id]);
  });
});

describe("removeCombatant", () => {
  it("drops a combatant without moving an earlier active turn", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [
        { ...pcCombatant, initiative: 15 },
        { ...monsterCombatant, initiative: 10 },
        { ...monsterCombatant, id: "mon-2", name: "Goblin Two", initiative: 8 },
      ],
    };
    const result = removeCombatant(state, "mon-2");
    expect(result.removed?.id).toBe("mon-2");
    expect(result.state.combatants.map((c) => c.id)).toEqual(["pc-1", "mon-1"]);
    expect(result.state.turnIndex).toBe(0);
    expect(result.outcome).toBe("ongoing");
  });

  it("skips a stable hero when the current combatant leaves", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [
        { ...monsterCombatant, initiative: 15 },
        { ...pcCombatant, id: "pc-down", name: "Stable", hp: 0, life: { status: "stable" }, initiative: 14 },
        { ...pcCombatant, id: "pc-2", name: "Bri", initiative: 13 },
        { ...monsterCombatant, id: "mon-2", name: "Goblin Two", initiative: 8 },
      ],
    };
    const result = removeCombatant(state, "mon-1");
    expect(result.removed?.id).toBe("mon-1");
    expect(result.state.turnIndex).toBe(1);
    expect(result.state.combatants[result.state.turnIndex]?.id).toBe("pc-2");
    expect(result.outcome).toBe("ongoing");
  });

  it("ends combat with victory when the last enemy is removed", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [pcCombatant, monsterCombatant],
    };
    const result = removeCombatant(state, "mon-1");
    expect(result.outcome).toBe("victory");
    expect(result.state.active).toBe(false);
    expect(result.state.combatants).toHaveLength(1);
  });

  it("ignores unknown combatants", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [pcCombatant, monsterCombatant],
    };
    const result = removeCombatant(state, "nope");
    expect(result.removed).toBeNull();
    expect(result.state).toBe(state);
  });
});

describe("zero HP and recovery", () => {
  it("heals ordinary combatants but blocks healing during Chill Touch", () => {
    for (const combatant of [pcCombatant, monsterCombatant]) {
      const wounded = { ...combatant, hp: 1 };
      const chilled = {
        ...wounded,
        timedEffects: [{ spell: "chill_touch" as const, sourceId: "caster", expiresRound: 2 }],
      };

      expect(heal(wounded, 2).hp).toBe(3);
      expect(heal(chilled, 2)).toBe(chilled);
    }
  });

  it("handles natural 1, three failures, and prevents ordinary healing of the dead", () => {
    const fallen = damageHero(character, character.hp);
    const first = rollDeathSave(fallen, seq(0))?.target;
    expect(first?.life).toEqual({ status: "dying", successes: 0, failures: 2 });
    if (!first) throw new Error("Missing death save");
    const dead = rollDeathSave(first, seq(0.2))?.target;
    expect(dead?.life).toEqual({ status: "dead" });
    if (!dead) throw new Error("Missing fatal death save");
    expect(healHero(dead, 10)).toBe(dead);
    expect(damageHero(character, character.hp + character.maxHp).life).toEqual({ status: "dead" });
  });

  it("stabilizes after three successes and returns to dying if damaged at 0 HP", () => {
    const fallen: Character = { ...character, hp: 0, life: { status: "dying", successes: 2, failures: 1 } };
    const stable = rollDeathSave(fallen, seq(0.45))?.target;
    if (!stable) throw new Error("Missing death save");
    expect(stable).toMatchObject({ hp: 0, life: { status: "stable" } });
    expect(damageHero(stable, 1).life).toEqual({ status: "dying", successes: 0, failures: 1 });
    expect(damageHero(stable, 1, true).life).toEqual({ status: "dying", successes: 0, failures: 2 });
    expect(damageHero(stable, stable.maxHp).life).toEqual({ status: "dead" });
    expect(recoverStableHero(stable, seq(0.99))).toMatchObject({ hours: 4, target: { hp: 1 } });
  });

  it("uses Wisdom and Medicine proficiency without treating a natural 20 as automatic", () => {
    const fallen = { ...character, hp: 0 };
    const proficient = { ...character, skills: ["medicine" as const] };
    expect(tryStabilize(proficient, fallen, seq(0.3))).toMatchObject({
      success: true,
      roll: { total: 10 },
      target: { life: { status: "stable" } },
    });
    expect(tryStabilize(character, fallen, seq(0.3))?.success).toBe(false);
  });
});

const pcCombatant: Combatant = {
  id: "pc-1",
  name: "Kael",
  kind: "pc",
  hp: 12,
  maxHp: 12,
  ac: 16,
  initiative: 12,
  conditions: [],
};

const monsterCombatant: Combatant = {
  id: "mon-1",
  name: "Goblin",
  kind: "monster",
  monsterKind: "goblin" as MonsterKey,
  hp: 7,
  maxHp: 7,
  ac: 15,
  initiative: 13,
  conditions: [],
};

describe("spells", () => {
  it("compares Maze to DC 20 even on natural extremes and skips automatic escape rolls", () => {
    const actor: Combatant = { ...pcCombatant, spellConditions: [
      { spell: "maze", condition: "banished", sourceId: monsterCombatant.id, concentrationId: "maze" },
    ] };
    const state = { active: true, turnIndex: 0, round: 1, combatants: [actor, monsterCombatant] };
    expect(escapeMaze(state, actor, -1, seq(0.99))).toMatchObject({ success: false, check: { natural: 20, total: 19 } });
    expect(escapeMaze(state, actor, 19, seq(0))).toMatchObject({ success: true, check: { natural: 1, total: 20 } });
    const minotaur: Combatant = { ...actor, kind: "monster", monsterKind: "minotaur" };
    expect(escapeMaze({ ...state, combatants: [minotaur, monsterCombatant] }, minotaur, -1, () => { throw Error("Automatic"); }))
      .toMatchObject({ success: true, state: { turn: { action: "other" } } });
  });

  for (const spell of ["web", "entangle", "black_tentacles"] as const) it(`locks the ${spell} escape roll before adjudication`, () => {
    const hero = { ...character, id: pcCombatant.id, abilities: { ...character.abilities, str: 8, dex: 16 } };
    const actor: Combatant = { ...pcCombatant, inspiration: { sides: 6, expiresRound: 101 }, spellConditions: [
      { spell, condition: "restrained", sourceId: monsterCombatant.id, concentrationId: "trap", dc: 13 },
    ] };
    const state = { active: true, turnIndex: 0, round: 1, combatants: [actor, monsterCombatant] };
    const held = beginSpellCheck(state, hero, spell === "black_tentacles" ? { spell, ability: "dex" } : { spell }, false, seq(0.45));
    if (!held.ok || !held.state.pendingReaction) throw Error("Missing choice");
    const prompt = held.state.pendingReaction;
    expect(prompt.roll.total).toBe(spell === "black_tentacles" ? 13 : 9);
    expect(validSpellCheckInspiration(held.state, hero, prompt)).toBe(true);
    expect(validSpellCheckInspiration(held.state, hero, { ...prompt, roll: { ...prompt.roll, total: 50 } })).toBe(false);
    expect(validSpellCheckInspiration({ ...held.state, turn: { id: "spent", action: "other", bonusSpell: false } }, hero, prompt)).toBe(false);
    expect(resolveEntangleEscape(state, actor, prompt.roll.modifier, () => { throw Error("Reroll"); }, spell,
      spell === "black_tentacles" ? "dex" : "str", prompt.roll)).toMatchObject({ success: spell === "black_tentacles" });
  });

  const wizard: Character = {
    ...character,
    id: "pc-wiz",
    className: "wizard",
    level: 1,
    abilities: { str: 8, dex: 13, con: 14, int: 16, wis: 12, cha: 10 },
    maxHp: 8,
    hp: 8,
    ac: 11,
    skills: ["arcana"],
  };

  it("knows only the spells a class can cast at its level", () => {
    const levelOne = knownSpellsFor("wizard", 1).map((spell) => spell.key);
    expect(levelOne).toContain("fire_bolt");
    expect(levelOne).toContain("magic_missile");
    expect(levelOne).not.toContain("cure_wounds");

    expect(knownSpellsFor("cleric", 1).map((spell) => spell.key)).toContain(
      "sacred_flame",
    );
    expect(knownSpellsFor("fighter", 5)).toEqual([]);
    expect(maxSpellLevelFor("wizard", 1)).toBe(1);
    expect(maxSpellLevelFor("wizard", 3)).toBe(2);
    expect(maxSpellLevelFor("wizard", 5)).toBe(3);
    expect(maxSpellLevelFor("fighter", 10)).toBe(0);
  });

  it("offers legal, full starter lists with a top-rank spell for each level 3–5 caster", () => {
    for (const className of ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"] as const) {
      for (const level of [3, 4, 5]) {
        const draft = createCharacterDraft({ name: "Ash", className, level, ancestry: "Human" });
        const hero = { ...character, ...draft };
        expect(hero.preparedSpells).toHaveLength(prepareCapFor(hero));
        expect(learnSpells(hero, hero.preparedSpells).ok).toBe(true);
        expect(characterSpells(hero).some(spell => spell.level === spellSlotsFor(className, level).length)).toBe(true);
        if (className === "ranger") expect(hero.preparedSpells).toContain("hunters_mark");
        if (className === "cleric" || className === "paladin") {
          const trained = startingTraining(draft, { startingPath: className === "cleric" ? "life" : "devotion" });
          if (!trained.ok) throw Error(trained.error);
          const caster = trained.character;
          expect(caster.preparedSpells).toHaveLength(prepareCapFor(caster));
          for (const spell of domainSpellsFor(caster)) expect(caster.preparedSpells).not.toContain(spell.key);
          if (className === "cleric") expect(characterSpells(caster).map(s => s.key)).toContain("spiritual_weapon");
        }
      }
    }
  });

  it("prepares leveled spells separately from always-on cantrips", () => {
    expect(cantripsFor("wizard", 1).map((spell) => spell.key)).toEqual([
      "fire_bolt",
      "ray_of_frost",
      "shocking_grasp",
    ]);
    const options = preparableSpellsFor("wizard", 1).map((spell) => spell.key);
    expect(options).toContain("magic_missile");
    expect(options).not.toContain("fire_bolt");
    expect(maxPreparedSpells(wizard)).toBe(4);
    expect(prepareCapFor(wizard)).toBe(4);

    const spells = characterSpells({
      ...wizard,
      preparedSpells: ["magic_missile"],
    });
    expect(spells.map((spell) => spell.key)).toEqual([
      "fire_bolt",
      "ray_of_frost",
      "shocking_grasp",
      "magic_missile",
    ]);
  });

  it("normalizes a prepared list, dropping illegals and filling defaults", () => {
    expect(normalizePreparedSpells(wizard).preparedSpells).toEqual([
      "magic_missile",
      "burning_hands",
      "thunderwave",
      "shield",
    ]);

    const pruned = normalizePreparedSpells({
      ...wizard,
      preparedSpells: ["cure_wounds", "magic_missile"],
    });
    expect(pruned.preparedSpells).toEqual(["magic_missile"]);

    const weak = {
      ...wizard,
      abilities: { ...wizard.abilities, int: 8 },
    };
    expect(prepareCapFor(weak)).toBe(1);
    expect(
      normalizePreparedSpells({
        ...weak,
        preparedSpells: ["magic_missile", "burning_hands"],
      }).preparedSpells,
    ).toEqual(["magic_missile"]);
    expect(
      normalizePreparedSpells({ ...weak, preparedSpells: [] }).preparedSpells,
    ).toEqual(["magic_missile"]);
  });

  it("validates and saves a prepared spell list", () => {
    const result = prepareSpells(wizard, ["thunderwave", "magic_missile"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Saves in canonical spell order.
    expect(result.character.preparedSpells).toEqual([
      "magic_missile",
      "thunderwave",
    ]);

    expect(prepareSpells(wizard, ["cure_wounds"]).ok).toBe(false);
    expect(prepareSpells(wizard, ["magic_missile", "magic_missile"]).ok).toBe(
      false,
    );
    expect(prepareSpells(wizard, []).ok).toBe(false);
    expect(prepareSpells({ ...wizard, className: "fighter" }, []).ok).toBe(false);

    const weak = {
      ...wizard,
      abilities: { ...wizard.abilities, int: 8 },
    };
    const tooMany = prepareSpells(weak, ["magic_missile", "burning_hands"]);
    expect(tooMany.ok).toBe(false);
  });

  it("uses the SRD slot progression for full and half casters", () => {
    expect(spellSlotsFor("wizard", 1)).toEqual([2]);
    expect(spellSlotsFor("cleric", 3)).toEqual([4, 2]);
    expect(spellSlotsFor("wizard", 5)).toEqual([4, 3, 2]);
    expect(spellSlotsFor("ranger", 1)).toEqual([]);
    expect(spellSlotsFor("ranger", 2)).toEqual([2]);
    expect(spellSlotsFor("fighter", 5)).toEqual([]);
  });

  it("derives spell save DC and spell attack bonus from the casting ability", () => {
    // INT 16 (+3) and proficiency +2.
    expect(spellSaveDC(wizard)).toBe(13);
    expect(spellAttackBonus(wizard)).toBe(5);
    expect(spellSaveDC({ ...wizard, className: "fighter" })).toBeNull();
  });

  it("scales cantrips by tier and upcasts leveled damage", () => {
    expect(cantripDiceMultiplier(1)).toBe(1);
    expect(cantripDiceMultiplier(5)).toBe(2);
    expect(cantripDiceMultiplier(11)).toBe(3);
    expect(cantripDiceMultiplier(17)).toBe(4);

    expect(spellDamageExpression(SPELLS.fire_bolt, 1, 0)).toBe("1d10");
    expect(spellDamageExpression(SPELLS.fire_bolt, 5, 0)).toBe("2d10");
    expect(spellDamageExpression(SPELLS.fire_bolt, 17, 0)).toBe("4d10");
    expect(spellDamageExpression(SPELLS.burning_hands, 5, 2)).toBe("4d6");
    expect(spellDamageExpression(SPELLS.inflict_wounds, 3, 1)).toBe("3d10");
    expect(spellDamageExpression(SPELLS.inflict_wounds, 3, 2)).toBe("4d10");
    expect(spellDamageExpression(SPELLS.magic_missile, 5, 1)).toBe("3d4+3");
    expect(spellDamageExpression(SPELLS.magic_missile, 5, 2)).toBe("4d4+4");
    expect(spellDamageExpression(SPELLS.cure_wounds, 1, 1)).toBeNull();
  });

  it("rolls spell damage and healing with the caster's modifier", () => {
    const damage = spellDamageRoll(SPELLS.fire_bolt, 1, 0, seq(0.5));
    expect(damage?.total).toBe(6);

    const heal = spellHealingRoll(SPELLS.cure_wounds, 1, 3, seq(0.5));
    expect(heal?.expression).toBe("1d8+3");
    expect(heal?.total).toBe(8);
  });

  it("spends slots until exhausted and restores them on a long rest", () => {
    const first = spendSpellSlot(wizard, 1);
    if (!first.ok) throw new Error(first.error);
    expect(first.remaining).toBe(1);
    expect(first.character.slotsUsed).toEqual([1]);

    const second = spendSpellSlot(first.character, 1);
    if (!second.ok) throw new Error(second.error);
    expect(second.remaining).toBe(0);

    expect(spendSpellSlot(second.character, 1).ok).toBe(false);
    expect(spendSpellSlot(wizard, 2).ok).toBe(false);
    expect(restoreSpellSlots(second.character).slotsUsed).toEqual([]);
  });

  it("resolves saving throws by total only, with class proficiency", () => {
    const success = savingThrow({ modifier: 2, dc: 15, rng: seq(0.7) });
    expect(success.natural).toBe(15);
    expect(success.total).toBe(17);
    expect(success.success).toBe(true);

    // Unlike ability checks, a natural 20 is not an automatic save success.
    const natural = savingThrow({ modifier: 0, dc: 30, rng: seq(0.99) });
    expect(natural.natural).toBe(20);
    expect(natural.success).toBe(false);

    // Wizard save proficiencies: INT and WIS.
    expect(savingThrowModifier(wizard, "int")).toBe(5);
    expect(savingThrowModifier(wizard, "wis")).toBe(3);
    expect(savingThrowModifier(wizard, "str")).toBe(-1);
  });
});

