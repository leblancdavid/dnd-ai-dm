import { DEFAULT_CAMPAIGN_DIFFICULTY, type Ability, type AreaPlacement, type CampaignDifficulty, type Character, type Combatant, type CombatConcentration, type CombatState, type CombatTurn, type DamageType, type EncounterLayout, type EncounterSurprise, type MonkStrike, type MonsterAilment, type PendingAttackReaction, type PendingCombatReaction, type PendingCounterspell, type SpellArea, type SpellCondition } from "@dnd/shared";
import type { CombatActionInput, CounterspellLayer, CounterspellPrompt, DamageReactionContinuation, HeroMissilesCast, TurnDamageContinuation } from "@dnd/shared";
import { automaticReadyDistance, automaticReadyTrigger, characterSupplies, GHOST_POSSESSION_IMMUNITY_ROUNDS, InitialSaveSpellSchema,
  MonsterAreaSpellSchema, ReadiedSpellKeySchema, type AutomaticReadyTrigger, type GhostPossessionImmunity, type SpellRays } from "@dnd/shared";
import { offerDamageEvents, type DamageReactionOffer } from "./spell-reactions";
import { groupDamageCheck, resolveSpellGroup, resolveSpellRays, validateSpellGroupTargets } from "./spell-groups";
import {
  abilityModifier,
  attackHits,
  parseDice,
  resolveRolledAttack,
  rollAttack,
  rollAttackDamage,
  rollD20,
  rollDie,
  rollDice,
  rollExpression,
  savingThrow,
  type Roll,
  type RollMode,
  type D20Result,
  type Rng,
  defaultRng,
} from "./dice";
import {
  BESTIARY, isMonsterKey, isUndeadOrConstruct, monsterStats,
  wildShapeAbilityModifier, wildShapeStats,
  type Monster, type MonsterAttack, type MonsterBreath, type MonsterKey, type MonsterRangedAttack,
  type MonsterMeleeAttack,
} from "./bestiary";
import { monsterAttackDamage } from "./difficulty";
import { initiativeBonusFor, meetsFeatPrerequisite, passiveSkillScore } from "./feats";
import { combatClassFeatures, hasFeralInstinct, incapacitatingConditions, inspirationAtMinute, inspirationDie, inspirationUses, kiRemaining, rageUses, relentlessRageDC, weaponAttacksPerAction } from "./class-features";
import { controlAllows, controlCheckDisadvantage, controlSaveDisadvantage, curseSpellDamage, diseaseAttackDisadvantage, escapeMaze, resolveControlTurn } from "./combat-control";
import { partySide, reconcileCombatSummons } from "./summoning";
import { nimbusSpellAdvantage } from "./paladin";
import { battlefieldSaves, canDualWield, canUseMartialArts, characterWeapon, heroAmmunitionProjectile, heroThrownProjectile,
  savingThrowModifier, weaponForEquipment } from "./character";
import { encumbrancePenalty, loadDisadvantage } from "./load";
import { hasBeaconOfHope, healingRollAmount } from "./life-domain";
import { grantTemporaryHp } from "./spell-conditions";
import type { OpenHandTechnique } from "@dnd/shared";
import { hasFightingStyle, isBerserker, hunterMultiattack, isOpenHand } from "./martial";
import { carefulGroupSave, carefulSpellLimit, castMetamagic, canUseMetamagic, heightenedSave, metamagicSpell, readyMetamagicSpell } from "./sorcery";
import { endRage } from "./exhaustion";
import { hasCharmImmunity, hasFearImmunity, hasFreedomOfMovement, hasPoisonImmunity, hasTimedCombatEffect, inPaladinAura } from "./spell-conditions";
import { applyHideRoll, applySearchRoll, inShadowForStealth, monsterSearchProfile, monsterStealthProfile,
  revealCombatant, rollMonsterHide, rollSearchCheck, updateHiding } from "./stealth";
import { hasFeyAncestry, hasHalflingLuck, lineageResists, lineageSaveAdvantage, LINEAGES, walkingSpeedFor } from "./lineages";
import { mageArmorClass } from "./character";
import { familiarInContact, validFamiliarOrder } from "./summoning";
import { hasPactChain } from "./spells";
import { physicalCheckResult, reliableTalentMinimum, skillCheckModifier, untrainedCheckBonus } from "./skills";
import { enterCarriedWildShape, revertWildShape } from "./wild-shape";
import {
  encounterDestinations,
  canLocateCombatant,
  directionalAreaChoices,
  directionalAreaZoneIds,
  clearPathsFrom,
  encounterCoverBonus,
  encounterDistance,
  encounterEffectDistance,
  submerged, underwaterDisadvantage, weaponDistanceLimit,
  encounterMovementDistance,
  encounterSightDistance,
  encounterIllumination,
  nimbusSource,
  encounterSpeed,
  effectiveSpeed,
   canSeeCombatant,
   canHearInCombat,
  seesFearSource,
  canUseBlindsight,
  canUseTruesight,
  suffersSunlightSensitivity,
  hasClearPath,
  isEncounterExit,
  placeCombatant,
  isSilenced,
  solidBarrierBlocks,
  spellAreaAt,
  remainingMovement,
  mountedSteed,
  swallowedBy,
  retreatMovementCost,
  zoneDistance,
  windWallDeflects,
  prismaticBarrier,
  antimagicAt,
} from "./encounter-layout";
import { SPELLS, areaUpcastDamageTypes, counterspellSlots, sculptSpellLimit, spellAreaDamageExpressions, spellDamageExpression, spellDamageRoll, spellDartRolls, spellHealingRoll, spellInterruptionCheck, spellRangeFeet, spellSaveDC, spellTargetCount, spellUsesAttackSequence, spellUsesZones, spendSpellSlot, type Spell } from "./spells";
import { monsterSpellOptions, monsterSlotsAfterCast, type MonsterSpellChoice } from "./monster-spells";
import { beginEffectSave, breakInvisibility, clearCombatConditions, combatConditions, hasWakeableSleep, inflictMonsterAilment, reconcileSpellConditions, renewHeroism, resolveEndTurnConditionSaves, validSaveFace, wakeCreature, type ConditionSave } from "./spell-conditions";
import { applyDeathSaveRoll, damageHero, deathSaveRoll, healingBlocked, healHero, isDying, lifeAtZero } from "./vitality";
import { applyAreaHazards, applyMovementHazards, areaContains, battlefieldTurnPulse, driftSpellClouds, initialBattlefieldPulse, hazardCheck,
  hazardReaches, resolvePhantasmalKiller, spellAreaNeedsDc, type AreaEvent } from "./battlefield-hazards";
import { validAreaPlacement } from "./area-placement";
import { activeWard, breakSanctuary, creatureType, forcecageEscape, globeBlocks, holyAuraFlare, lifeShellBlocks, reconcileDefensiveMagic, sanctuaryDefense, sphereAround } from "./defensive-magic";
import { compulsionDirection, handCover, settleStoppedTime } from "./battlefield-magic";
import { enterPermanentForm } from "./form-spells";

export function randomId(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function rollInitiative(dexModifier: number, rng: Rng = defaultRng): number {
  return rollD20(dexModifier, "normal", rng).total;
}

export function createMonsterCombatant(
  kind: MonsterKey,
  rng: Rng = defaultRng,
): Combatant {
  const monster: Monster = BESTIARY[kind];
  return {
    id: `monster_${randomId()}`,
    name: monster.name,
    kind: "monster",
    monsterKind: kind,
    hp: monster.hp,
    maxHp: monster.hp,
    ac: monster.ac,
    initiative: rollInitiative(abilityModifier(monster.dex), rng),
    conditions: monster.invisible ? ["invisible"] : [],
  };
}

export function monsterStartingZone(layout: EncounterLayout, actor: Combatant): string {
  if (!monsterStats(actor)?.swimOnly || layout.zones.some(({ id, underwater }) => id === layout.enemyStart && underwater)) {
    return layout.enemyStart;
  }
  return layout.zones.find(({ underwater }) => underwater)?.id ?? layout.enemyStart;
}

export function sortByInitiative(combatants: Combatant[]): Combatant[] {
  return [...combatants].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    if (a.kind !== b.kind) return a.kind === "pc" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function rollHeroInitiative(character: Character, rng: Rng, foresight = false, actor?: Combatant) {
  const advantage = foresight || hasFeralInstinct(character);
  const disadvantage = (!actor?.wildShape && encumbrancePenalty(character) === 20) || Boolean(character.supplies?.exhaustion);
  return rollD20(
    (wildShapeAbilityModifier(actor, "dex") ?? abilityModifier(character.abilities.dex)) +
      untrainedCheckBonus(character, "dex") + initiativeBonusFor(character.feats) -
      (character.supplies?.resurrectionPenalty ?? 0),
    advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage", rng, undefined, hasHalflingLuck(character.lineage),
  );
}

export function awaitingInitiative(state: CombatState): boolean {
  return state.active && state.combatants.some((fighter) => fighter.awaitingInitiative);
}

function heroCombatant(character: Character, initiative: number, layout?: EncounterLayout): Combatant {
  return enterPermanentForm(character, withCombatantVitality({
    id: character.id,
    name: character.name,
    kind: "pc",
    playerId: character.playerId,
    speed: walkingSpeedFor(character),
    ...(character.supplies?.conjuredPactWeapon && {
      pactWeapon: character.supplies.conjuredPactWeapon.weapon, pactWeaponTwoHanded: character.supplies.conjuredPactWeapon.twoHanded,
    }),
    ...(character.supplies?.fiendHp && { temporaryHp: { amount: character.supplies.fiendHp, fiend: true as const } }),
    ...(character.supplies?.fiendResistance && { fiendResistance: character.supplies.fiendResistance }),
    ...(encumbrancePenalty(character) === 20 && { heavilyEncumbered: true as const }),
    passivePerception: passiveSkillScore(character, "perception"),
    battlefieldSaves: battlefieldSaves(character),
    strengthScore: character.abilities.str,
    dexterityScore: character.abilities.dex,
    ...combatClassFeatures(character),
    ...(character.supplies?.tranquility && isOpenHand(character, 11) && {
      timedEffects: [{ spell: "sanctuary" as const, sourceId: character.id, tranquility: true as const,
        expiresRound: Number.MAX_SAFE_INTEGER, dc: 8 + character.proficiencyBonus + abilityModifier(character.abilities.wis) }],
    }),
    lineage: character.lineage ?? null,
     relentlessEnduranceSpent: character.supplies?.relentlessEnduranceSpent,
     wildShapeRelentlessSpent: character.supplies?.wildShapeRelentlessSpent,
    resurrectionPenalty: character.supplies?.resurrectionPenalty,
    size: character.lineage ? LINEAGES[character.lineage.key].size : "Medium",
    darkvision: character.lineage ? LINEAGES[character.lineage.key].darkvision : undefined,
    ...(character.lineage?.key === "high_elf" || (!character.lineage && /^(?:(?:high|wood) )?elf$/i.test(character.ancestry.trim()))
      ? { elf: true as const } : {}),
    hp: character.hp,
    maxHp: character.maxHp,
    ac: character.ac,
    initiative,
    conditions: character.supplies?.contactMadness ? ["contact madness"] : [],
    ...(character.feats?.includes("alert") && { alert: true }),
    ...(weaponForEquipment(character, character.supplies?.conjuredPactWeapon?.weapon ?? character.supplies?.equipment?.weapon).reach === 10 &&
      { weaponReach: 10 as const }),
    ...(layout && { zoneId: layout.partyStart }),
  }, character));
}

export function startCombat(args: {
  characters: Character[];
  campaignMinute?: number;
  monsters: { kind: MonsterKey; count: number; name?: string; ghostKey?: string }[];
  ghostPossessionImmunities?: readonly GhostPossessionImmunity[];
  rng?: Rng;
  layout?: EncounterLayout;
  surprise?: EncounterSurprise;
  manualInitiative?: boolean;
  heroWards?: ({ heroId: string; rounds: number } & (
    { spell: "foresight" | "mind_blank" | "true_seeing" | "heroes_feast" | "regenerate" | "mage_armor" } |
    { spell: "false_life"; amount: number; journalWardId: string }
  ))[];
}): CombatState {
  const { characters, monsters, rng = defaultRng, layout, surprise, manualInitiative } = args;
  const combatants = characters.map((character): Combatant => {
    const wards = args.heroWards?.filter(({ heroId, rounds }) => heroId === character.id && rounds > 0) ?? [];
    const foresight = wards.some(({ spell }) => spell === "foresight");
    const die = inspirationAtMinute(character, args.campaignMinute ?? 0);
    const playerRoll = manualInitiative && character.playerId && (character.hp > 0 || isDying(character));
      const fighter = wards.reduce((target, ward) => {
       const { spell, rounds } = ward;
       if (spell === "false_life") {
         return grantTemporaryHp(target, { amount: ward.amount, expiresRound: 1 + rounds, journalWardId: ward.journalWardId });
       }
       const ac = spell === "mage_armor" ? mageArmorClass(character, target) : undefined;
       if (spell === "mage_armor" && ac === undefined) return target;
       return applyTimedEffect(target, spell, target.id,
         Math.max(1 + rounds, target.timedEffects?.find(entry => entry.spell === spell)?.expiresRound ?? 0), undefined, ac);
      }, heroCombatant(character, 0, layout));
     const actor = enterCarriedWildShape(character, fighter, args.campaignMinute ?? 0, 1);
     actor.initiative = playerRoll ? 0 : rollHeroInitiative(character, rng, foresight, actor).total;
    return {
      ...actor,
      ...(die && { inspiration: { sides: die.sides, expiresRound: 1 + die.rounds } }),
      ...(playerRoll && { awaitingInitiative: true }),
      ...(!foresight && !actor.alert && character.hp > 0 && surprise?.heroIds.includes(character.id) &&
        { surprised: true, surprisedAtStart: true }),
    };
  });

  for (const group of monsters) {
    for (let index = 0; index < group.count; index += 1) {
       const monster = createMonsterCombatant(group.kind, rng);
       if (group.name) monster.name = group.name;
       if (group.kind === "ghost" && group.count === 1 && group.ghostKey) {
         monster.ghostKey = group.ghostKey;
         const immunity = args.ghostPossessionImmunities?.flatMap(entry => {
           const rounds = possessionImmunityRemaining(entry, args.campaignMinute ?? 0);
           return entry.ghostKey === group.ghostKey && rounds > 0 && characters.some(hero => hero.id === entry.heroId)
             ? [{ heroId: entry.heroId, expiresRound: 1 + rounds }] : [];
         });
         if (immunity?.length) {
           monster.possessionImmunity = immunity.map(entry => entry.heroId);
           monster.possessionImmunityExpiry = immunity;
         }
       }
      if (surprise?.monsterIndices.includes(combatants.length - characters.length)) {
        monster.surprised = true;
        monster.surprisedAtStart = true;
      }
      combatants.push(layout ? { ...monster, zoneId: monsterStartingZone(layout, monster) } : monster);
    }
  }

  const state: CombatState = {
    active: true,
    round: 1,
    turnIndex: 0,
    combatants,
    turn: newCombatTurn(),
    ...(layout && { layout }),
  };
  return awaitingInitiative(state) ? state : beginInitiative(state, rng);
}

function beginInitiative(state: CombatState, rng: Rng): CombatState {
  const combatants = sortByInitiative(state.combatants);
  const next = { ...state, combatants, turnIndex: firstEligibleIndex(combatants, 0) };
  const current = currentCombatant(next);
  return current && (current.survivorHealing || monsterStats(current)?.fireAura || hasTimedCombatEffect(current, "regenerate"))
    ? beginTurn(next, next.turnIndex, next.round, rng) : next;
}

export function submitInitiative(state: CombatState, character: Character, rng: Rng = defaultRng,
  inspirationChoice?: "offer" | "spend" | "pass",
) {
  const fighter = state.combatants.find(({ id }) => id === character.id);
  if (!state.active || !fighter?.awaitingInitiative) return null;
  const held = fighter.pendingInitiative;
  const die = fighter.inspiration && fighter.inspiration.expiresRound > state.round ? fighter.inspiration : undefined;
  if ((held && inspirationChoice === "offer") || (inspirationChoice === "spend" && (!held || !die))) return null;
  const rolled = held ?? rollHeroInitiative(character, rng, hasTimedCombatEffect(fighter, "foresight"), fighter);
  if (inspirationChoice === "offer" && die) {
    return { roll: rolled, pending: true as const, state: { ...state, combatants: state.combatants.map(entry =>
      entry.id === fighter.id ? { ...entry, pendingInitiative: rolled } : entry) } };
  }
  const inspiration = inspirationChoice === "spend" && die ? rollDice(1, die.sides, 0, rng) : undefined;
  const roll = inspiration ? { ...rolled, modifier: rolled.modifier + inspiration.total, total: rolled.total + inspiration.total } : rolled;
  const next = { ...state, combatants: state.combatants.map((entry) => entry.id === fighter.id
    ? { ...entry, initiative: roll.total, awaitingInitiative: undefined, pendingInitiative: undefined,
      ...(inspiration && { inspiration: undefined }) } : entry) };
  return { roll, inspiration, pending: false as const, state: awaitingInitiative(next) ? next : beginInitiative(next, rng) };
}

export function validateEncounterSurprise(
  surprise: EncounterSurprise | undefined, characters: Character[], monsterCount: number,
): string | undefined {
  if (surprise?.heroIds.some((id) => !characters.some((character) => character.id === id && character.hp > 0))) {
    return "Choose surprised heroes from the conscious heroes in this scene.";
  }
  if (surprise?.monsterIndices.some((index) => index >= monsterCount)) return "Choose surprised enemies from the final encounter roster.";
}

export function currentCombatant(state: CombatState): Combatant | null {
  if (!state.active || awaitingInitiative(state)) return null;
  return state.combatants[state.turnIndex] ?? null;
}

export function pendingCombatTravel(state: CombatState | null | undefined) {
  if (!state?.active || !state.travel || awaitingInitiative(state) || pendingCombatReaction(state) ||
    state.turn?.pendingAttack || state.turn?.readyDeparture || state.turn?.legendaryReadyResumeIndex !== undefined) return [];
  return state.travel.filter(({ aware, actedRound }) => aware && actedRound < state.round);
}

export function joinCombat(state: CombatState, character: Character, rng: Rng = defaultRng, campaignMinute = 0): CombatState {
  const actor = enterCarriedWildShape(character, heroCombatant(character, 0, state.layout), campaignMinute, state.round);
  actor.initiative = rollHeroInitiative(character, rng, false, actor).total;
  const die = inspirationAtMinute(character, campaignMinute);
  if (die && 1 + die.rounds > state.round) actor.inspiration = { sides: die.sides, expiresRound: 1 + die.rounds };
  const combatants = sortByInitiative([...state.combatants, actor]);
  const current = currentCombatant(state);
  const turn = state.turn;
  const resumeIndex = turn?.legendaryReadyResumeIndex;
  const insertion = combatants.indexOf(actor);
  // Preserve the current turn. If the arrival's initiative has passed, they act next round.
  return { ...state, combatants, turnIndex: combatants.findIndex(({ id }) => id === current?.id),
    ...(turn && resumeIndex !== undefined && insertion < resumeIndex && {
      turn: { ...turn, legendaryReadyResumeIndex: resumeIndex + 1 },
    }) };
}

export type CombatOutcome = "victory" | "defeat" | "retreat" | "ongoing";

function newCombatTurn(): CombatTurn {
  return { id: randomId(), action: null, bonusSpell: false };
}

export function combatTurn(state: CombatState): CombatTurn {
  const turn = state.turn ?? {
    id: `legacy:${state.round}:${currentCombatant(state)?.id}:${state.combatants.find(({ kind }) => kind === "monster")?.id}`,
    action: null,
    bonusSpell: false,
  };
  const actor = currentCombatant(state);
  const conditions = actor ? combatConditions(actor) : [];
  const hasted = conditions.includes("hasted");
  const slowed = conditions.includes("slowed");
  if (hasted === Boolean(turn.hasted) && slowed === Boolean(turn.slowed)) return turn;
  const { hasted: _hasted, slowed: _slowed, ...budget } = turn;
  return { ...budget, ...(hasted && { hasted: true }), ...(slowed && { slowed: true }) };
}

export function moveCombatant(state: CombatState, actor: Combatant, zoneId: string, readiedSpent?: number, readiedRunUp = 0):
  { ok: true; state: CombatState; feet: number; cost: number; destination: string; jumping?: boolean; runUpFeet: 0 | 5 | 10 } |
  { ok: false; error: string } {
  const path = encounterDestinations(state, actor, readiedSpent !== undefined, false, readiedRunUp).find((option) => option.zoneId === zoneId);
  if (!path) return { ok: false, error: "Choose a destination on a path from your current position." };
  if (path.moveCost + (readiedSpent ?? 0) > path.movement) {
    return { ok: false, error: "There is not enough movement left to take that path." };
  }
  const turn = combatTurn(state);
  const mount = mountedSteed(state, actor);
  const previous = readiedSpent !== undefined ? readiedRunUp : turn.jumpRunUp?.zoneId === actor.zoneId ? turn.jumpRunUp?.feet ?? 0 : 0;
  const running = !mount && actor.kind === "pc" && state.layout?.paths.some(edge => edge.jumpable) &&
    !path.climb && !path.swim && !path.flying && !path.burrow && !path.jumping &&
    !combatConditions(actor).includes("prone") && !submerged(state, actor);
  const runUpFeet = running ? previous + path.feet >= 10 ? 10 : 5 : 0;
  if (readiedSpent !== undefined) return {
    ok: true, state: moveWithGrapple(state, actor, zoneId), feet: path.feet, cost: path.moveCost, destination: path.name,
    jumping: path.jumping, runUpFeet,
  };
  const charge = (wildShapeStats(actor) ?? monsterStats(actor))?.charge;
  let chargeFrom: string | undefined;
  if (charge && !path.jumping && !path.climb && Boolean(path.swim) === Boolean(charge.swim) && !path.flying &&
    !path.burrow && !path.blocksLineOfEffect && !actor.conditions.includes("prone")) {
    chargeFrom = actor.zoneId;
    if (turn.chargeFrom) {
      const origin = { ...actor, zoneId: turn.chargeFrom };
      const traveled = encounterEffectDistance(state, origin, actor);
      const nextDistance = encounterEffectDistance(state, origin, { ...actor, zoneId });
      if (traveled !== null && Number.isFinite(traveled) && nextDistance === traveled + path.feet) chargeFrom = turn.chargeFrom;
    }
  }
  const jumpRunUp: CombatTurn["jumpRunUp"] = runUpFeet ? { zoneId, feet: runUpFeet } : undefined;
  return {
    ok: true,
    state: {
      ...moveWithGrapple(mount ? placeCombatant(state, mount, zoneId) : state, actor, zoneId),
      turn: {
        ...turn, ...(mount ? { steedMovementSpent: (turn.steedMovementSpent ?? 0) + path.moveCost }
          : { movementSpent: (turn.movementSpent ?? 0) + path.moveCost }),
        ...(turn.control?.kind === "confusion" && { control: { ...turn.control, previousZone: actor.zoneId } }),
        flurryReady: undefined,
        ...(charge && { chargeFrom }),
        ...((jumpRunUp || turn.jumpRunUp) && { jumpRunUp }),
        opportunityDestination: undefined, opportunityPassed: undefined,
      },
    },
    feet: path.feet,
    cost: path.moveCost,
    destination: path.name,
    jumping: path.jumping,
    runUpFeet,
  };
}

function standUpMovementMode(actor: Combatant) {
  if (encounterSpeed(actor) > 0) return undefined;
  const stats = wildShapeStats(actor) ?? monsterStats(actor);
  if (stats?.flySpeed) return "fly";
  if (stats?.swimSpeed) return "swim";
}

export function standUpCost(state: CombatState, actor: Combatant): number {
  return Math.floor(effectiveSpeed(state, actor, standUpMovementMode(actor)) / 2);
}

export function standUp(state: CombatState, actor: Combatant): CombatState | null {
  const mode = standUpMovementMode(actor);
  const cost = standUpCost(state, actor);
  if (!actor.conditions.includes("prone") || combatConditions(actor).includes("laughing") ||
    effectiveSpeed(state, actor, mode) === 0 || remainingMovement(state, actor, mode) < cost) return null;
  const turn = combatTurn(state);
  return {
    ...state,
    turn: { ...turn, movementSpent: (turn.movementSpent ?? 0) + cost, flurryReady: undefined },
    combatants: state.combatants.map((candidate) => candidate.id === actor.id
      ? { ...candidate, conditions: candidate.conditions.filter((condition) => condition !== "prone") }
      : candidate),
  };
}

/** Checks and calculates the new turn budget without spending it on a rejected action. */
export function spendCombatAction(
  turn: CombatTurn,
  spell?: Pick<Spell, "castingTime" | "level">,
): { ok: true; turn: CombatTurn } | { ok: false; error: string } {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  if (spell?.castingTime === "reaction") {
    return { ok: false, error: "Reactions require a trigger and are not available as turn actions." };
  }
  if (spell && spell.castingTime !== "action" && spell.castingTime !== "bonus action") {
    return { ok: false, error: `This spell takes ${spell.castingTime} to cast.` };
  }
  if (spell?.castingTime === "bonus action") {
    if (turn.slowed && turn.action) return { ok: false, error: "Slow allows an action or a bonus action this turn." };
    if (turn.bonusSpell || turn.bonusActionUsed) return { ok: false, error: "Your bonus action has already been used." };
    if (turn.action === "leveled-spell" || turn.surgeAction === "leveled-spell") {
      return { ok: false, error: "You cannot cast a bonus-action spell after a leveled action spell this turn." };
    }
    return { ok: true, turn: { ...turn, bonusSpell: true } };
  }
  if (turn.slowed && (turn.bonusSpell || turn.bonusActionUsed)) return { ok: false, error: "Slow allows an action or a bonus action this turn." };
  if (turn.action && (!turn.actionSurged || turn.surgeAction)) return { ok: false, error: "Your action has already been used." };
  if (spell && spell.level > 0 && turn.bonusSpell) {
    return { ok: false, error: "After a bonus-action spell, only an action cantrip can be cast this turn." };
  }
  const action = !spell ? "other" : spell.level === 0 ? "cantrip" : "leveled-spell";
  return { ok: true, turn: turn.action ? { ...turn, surgeAction: action } : { ...turn, action } };
}

export function spendBonusAction(turn: CombatTurn): ReturnType<typeof spendCombatAction> {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  if (turn.slowed && turn.action) return { ok: false, error: "Slow allows an action or a bonus action this turn." };
  if (turn.bonusSpell || turn.bonusActionUsed) return { ok: false, error: "Your bonus action has already been used." };
  return { ok: true, turn: { ...turn, bonusActionUsed: true } };
}

export function spendHasteAction(turn: CombatTurn): ReturnType<typeof spendCombatAction> {
  if (!turn.hasted || turn.hasteActionUsed || turn.pendingAttack) {
    return { ok: false, error: "There is no Haste action available." };
  }
  return { ok: true, turn: { ...turn, hasteActionUsed: true } };
}

export function startTimeStop(state: CombatState, actor: Combatant, turns: number): CombatState {
  return { ...state, turn: newCombatTurn(), timeStop: { casterId: actor.id, turns, originId: actor.zoneId } };
}

export function dashTurn(turn: CombatTurn): CombatTurn {
  return { ...turn, dashed: true, ...(turn.dashed && { extraDashes: (turn.extraDashes ?? 0) + 1 }) };
}

export function spendFrenzyAttack(turn: CombatTurn, character: Character, actor: Combatant, round: number): ReturnType<typeof spendCombatAction> {
  if (!isBerserker(character) || actor.id !== character.id || actor.wildShape || !actor.rage?.frenzyFromRound ||
      round < actor.rage.frenzyFromRound || round >= actor.rage.expiresRound || turn.frenzyAttacked) {
    return { ok: false, error: "Frenzy grants a bonus melee attack on turns after entering a frenzied Rage." };
  }
  const spent = spendBonusAction(turn);
  return spent.ok ? { ok: true, turn: { ...spent.turn, frenzyAttacked: true } } : spent;
}

export function rideSteed(state: CombatState, rider: Combatant,
  action: Extract<CombatActionInput, { kind: "ride-steed" }>["action"]) {
  const fail = (error: string) => ({ ok: false as const, error });
  if (!state.layout || !rider.zoneId || rider.wildShape || !canTakeCombatAction(rider) ||
    currentCombatant(state)?.id !== rider.id || pendingCombatReaction(state) ||
    combatConditions(rider).includes("prone")) return fail("You cannot handle your steed now.");
  const mount = mountedSteed(state, rider);
  const turn = combatTurn(state);
  if (action === "land-on-feet") {
    if (!mount) return fail("Mount your steed before choosing how to dismount if it falls.");
    return { ok: true as const, mount, state: { ...state, turn, combatants: state.combatants.map(actor =>
      actor.id === rider.id ? { ...actor, landOnFeetFromMount: rider.landOnFeetFromMount ? undefined : true as const } : actor) } };
  }
  if (action === "share-spell") {
    if (!mount) return fail("Mount your steed to share a self-targeted spell.");
    return { ok: true as const, mount, state: { ...state,
      turn: { ...turn, shareSteedSpell: turn.shareSteedSpell ? undefined : true as const } } };
  }
  if (action !== "mount" && action !== "dismount") {
    if (!mount || !canTakeCombatAction(mount) || turn.steedAction) return fail("Your controlled steed can take one action per turn.");
    if (action === "dash" && !remainingMovement(state, mount, undefined, true)) return fail("Your steed cannot move.");
    const next = action === "dodge" ? { ...state, combatants: state.combatants.map(entry =>
      entry.id === mount.id ? { ...entry, conditions: [...new Set([...entry.conditions, "dodging"])] } : entry) } : state;
    return { ok: true as const, mount, state: { ...next, turn: { ...turn, steedAction: action } } };
  }
  const candidate = action === "dismount" ? mount : !mount && state.combatants.find(entry => entry.zoneId === rider.zoneId &&
    entry.summoned?.spell === "find_steed" && entry.summoned.casterId === rider.id && canTakeCombatAction(entry) &&
    !combatConditions(entry).includes("prone") &&
    ["Medium", "Large", "Huge", "Gargantuan"].indexOf(monsterStats(entry)?.size ?? "") >
      (rider.size === "Small" ? -1 : 0));
  const cost = Math.floor(effectiveSpeed(state, rider) / 2);
  if (!candidate || !cost || remainingMovement(state, rider) < cost) {
    return fail("Mount a larger steed in your zone, or dismount, using half your speed.");
  }
  const combatants = state.combatants.map(entry => entry.id === candidate.id && entry.summoned
    ? { ...entry, summoned: { ...entry.summoned, order: undefined, mounted: action === "mount" ? true as const : undefined } } : entry);
  return { ok: true as const, mount: candidate, state: { ...state, combatants,
    turn: { ...turn, movementSpent: (turn.movementSpent ?? 0) + cost, jumpRunUp: undefined } } };
}

/** Reconcile the rider before processing entry hazards at the resulting positions. */
export function resolveMountDisplacement(previous: CombatState, state: CombatState, rng: Rng, heroSave?: HeroSaveModifier) {
  let next = state;
  for (const oldMount of previous.combatants) {
    if (!oldMount.summoned?.mounted) continue;
    const rider = next.combatants.find(actor => actor.id === oldMount.summoned?.casterId);
    const mount = next.combatants.find(actor => actor.id === oldMount.id);
    if (!rider || !mount?.summoned?.mounted || rider.hp <= 0 || mount.hp <= 0 || rider.withdrawn || mount.withdrawn) continue;
    const formerRider = previous.combatants.find(actor => actor.id === rider.id);
    if (!formerRider || formerRider.zoneId !== oldMount.zoneId) continue;
    const displaced = mount.zoneId !== oldMount.zoneId && rider.zoneId === oldMount.zoneId;
    const riderFell = !combatConditions(formerRider).includes("prone") && combatConditions(rider).includes("prone") && rider.zoneId === mount.zoneId;
    const mountFell = combatConditions(mount).includes("prone");
    if (!displaced && !riderFell && !mountFell) continue;
    if (mountFell) {
      const landOnFeet = Boolean(rider.landOnFeetFromMount && canReact(rider) && !combatConditions(rider).includes("prone"));
      next = dropMountedRider(next, rider, mount, landOnFeet);
      continue;
    }
    const save = !automaticallyFailsCombatSave(rider, "dex") && combatSavingThrow(next, rider, {
      ability: "dex", dc: 10, modifier: (heroSave?.(rider, "dex") ?? rider.battlefieldSaves?.dex ?? 0) + auraOfProtectionBonus(next, rider),
      mode: combatSaveMode(rider, "dex"), rng, lucky: hasHalflingLuck(rider.lineage),
    });
    if (!save || !save.success) {
      next = dropMountedRider(next, rider, mount);
      continue;
    }
    next = { ...next, combatants: next.combatants.map(actor => actor.id === rider.id ? { ...rider, zoneId: mount.zoneId } : actor) };
  }
  return next;
}

function dropMountedRider(state: CombatState, rider: Combatant, mount: Combatant, landOnFeet = false) {
  const zoneId = (encounterEffectDistance(state, rider, mount) ?? 0) > MELEE_REACH ? mount.zoneId : rider.zoneId;
  return { ...state, combatants: state.combatants.map(actor => actor.id === rider.id
    ? { ...rider, zoneId, ...(landOnFeet ? { reactionSpent: true } : { conditions: [...new Set([...rider.conditions, "prone"])] }) }
    : actor.id === mount.id && mount.summoned ? { ...mount, summoned: { ...mount.summoned, mounted: undefined } } : actor) };
}

export function beastMultiattackForm(actor: Combatant) {
  const form = actor.wildShape?.form;
  return form === "ape" || form === "black_bear" || form === "giant_badger" ? form : undefined;
}

export function startBeastMultiattack(state: CombatState, actor: Combatant) {
  const beastMultiattack = beastMultiattackForm(actor);
  if (!beastMultiattack || !canTakeCombatAction(actor) || currentCombatant(state)?.id !== actor.id ||
    pendingCombatReaction(state) || !controlAllows(state, "attack") || state.turn?.slowed) {
    return { ok: false as const, error: "Multiattack requires an eligible beast form and an available action." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  return { ok: true as const, state: { ...state, turn: { ...spent.turn, beastMultiattack } } satisfies CombatState };
}

export function beastMultiattackStrike(turn: CombatTurn, actor: Combatant) {
  if (!turn.beastMultiattack || turn.beastMultiattack !== beastMultiattackForm(actor) || !canTakeCombatAction(actor) || turn.slowed ||
    turn.action !== "other" || (turn.weaponAttacks ?? 0) >= 2) return null;
  const naturalAttack = turn.beastMultiattack !== "ape" && turn.weaponAttacks === 1 ? 0 : undefined;
  return { naturalAttack, turn: { ...turn, weaponAttacks: (turn.weaponAttacks ?? 0) + 1 } };
}

export function releaseInkCloud(state: CombatState, actor: Combatant, dash: boolean) {
  const fail = (error: string) => ({ ok: false as const, error });
  const shape = actor.wildShape;
  const layout = state.layout;
  if (!layout || !actor.zoneId || !shape || shape.inkSpent ||
    (shape.form !== "octopus" && shape.form !== "giant_octopus") || !submerged(state, actor) ||
    currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor)) {
    return fail("Ink Cloud requires an underwater octopus form that has not already used it.");
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const bonus = dash ? spendBonusAction(spent.turn) : spent;
  if (!bonus.ok) return bonus;
  const origin = actor.zoneId;
  const zoneIds = layout.zones.filter(zone => zone.underwater &&
    zoneDistance(layout, origin, zone.id, true) <= (shape.form === "octopus" ? 5 : 20)).map(zone => zone.id);
  const existing = state.inkClouds?.filter(cloud => cloud.expiresRound > state.round) ?? [];
  return { ok: true as const, state: { ...state,
    turn: dash ? dashTurn(bonus.turn) : bonus.turn,
    inkClouds: [...existing, { zoneIds, expiresRound: state.round + 10 }],
    combatants: state.combatants.map(entry => entry.id === actor.id ? { ...entry, wildShape: { ...shape, inkSpent: true as const } } : entry),
  } };
}

export function spendWildShapePounce(state: CombatState, target: Combatant) {
  const actor = currentCombatant(state);
  const form = wildShapeStats(actor ?? undefined);
  const bite = form?.pounce && form.alternateMelee?.[0];
  const turn = combatTurn(state);
  if (!state.active || !actor || actor.kind !== "pc" || actor.wildShape?.magic || !canTakeCombatAction(actor) || !bite ||
      turn.pounceTargetId !== target.id || !wildShapePounceVictim(target) ||
      !controlAllows(state, "bonus-action", target.id) ||
      (encounterEffectDistance(state, actor, target) ?? Infinity) > (bite.meleeReach ?? 5)) {
    return { ok: false as const, error: "Pounce needs the same prone creature within reach of your bite." };
  }
  const spent = spendBonusAction(turn);
  if (!spent.ok) return spent;
  return { ok: true as const, turn: { ...spent.turn, pounceTargetId: undefined } };
}

export function wildShapePounceVictim(target: Combatant) {
  return target.hp > 0 && isCombatTarget(target) && combatConditions(target).includes("prone");
}

/** Volley replaces the Attack action. Resolve one shot at a time through normal weapon prompts. */
export function spendVolleyShot(state: CombatState, hero: Character, target: Combatant, zoneId: string): ReturnType<typeof spendCombatAction> {
  const actor = currentCombatant(state);
  const turn = combatTurn(state);
  const { layout } = state;
  if (!actor?.zoneId || !layout || actor.id !== hero.id || actor.wildShape || hunterMultiattack(hero) !== "volley" ||
      turn.pendingAttack || turn.slowed || !controlAllows(state, "volley")) {
    return { ok: false, error: "Volley requires a level 11 Hunter on a map with an unrestricted action." };
  }
  const weapon = characterWeapon(hero, actor);
  if (!weapon.ammunition || weapon.loading) return { ok: false, error: "Volley needs a ranged ammunition weapon without Loading." };
  const previous = turn.volley;
  if (previous && (previous.zoneId !== zoneId || previous.originId !== actor.zoneId)) {
    return { ok: false, error: "Continue Volley from the original position and center." };
  }
  if (previous?.targetIds.includes(target.id)) return { ok: false, error: "Volley can target each creature only once." };
  const range = weaponDistanceLimit(state, actor, weapon);
  if (!target.zoneId || target.kind === actor.kind || !isCombatTarget(target) || !canTargetCombatant(state, actor, target) ||
      zoneDistance(layout, actor.zoneId, zoneId, true) > range || zoneDistance(layout, zoneId, target.zoneId, true) > 10 ||
      (encounterEffectDistance(state, actor, target) ?? Infinity) > range) {
    return { ok: false, error: "Choose an enemy in range within 10 feet of the Volley center." };
  }
  const spent = previous ? { ok: true as const, turn } : spendCombatAction(turn);
  if (!spent.ok) return spent;
  return { ok: true, turn: { ...spent.turn, volley: { zoneId, originId: actor.zoneId, targetIds: [...(previous?.targetIds ?? []), target.id] } } };
}

export function spendWhirlwindStrike(state: CombatState, hero: Character, target: Combatant): ReturnType<typeof spendCombatAction> {
  const actor = currentCombatant(state);
  const turn = combatTurn(state);
  const previous = turn.whirlwind;
  if (!actor?.zoneId || !state.layout || actor.id !== hero.id || actor.wildShape || hunterMultiattack(hero) !== "whirlwind" ||
      turn.pendingAttack || turn.slowed || !controlAllows(state, "whirlwind") || characterWeapon(hero, actor).range) {
    return { ok: false, error: "Whirlwind Attack requires a trained Hunter with a melee attack on a map." };
  }
  if (previous && (previous.originId !== actor.zoneId || previous.targetIds.includes(target.id))) {
    return { ok: false, error: "Strike a different enemy from the original Whirlwind position." };
  }
  if (target.kind !== "monster" || !isCombatTarget(target) || !canTargetCombatant(state, actor, target) ||
      (encounterEffectDistance(state, actor, target) ?? Infinity) > 5) {
    return { ok: false, error: "Choose an eligible enemy within 5 feet for Whirlwind Attack." };
  }
  const spent = previous ? { ok: true as const, turn } : spendCombatAction(turn);
  if (!spent.ok) return spent;
  return { ok: true, turn: { ...spent.turn, whirlwind: { originId: actor.zoneId, targetIds: [...(previous?.targetIds ?? []), target.id] } } };
}

export function spendWeaponAttack(
  turn: CombatTurn,
  character: Pick<Character, "className" | "level" | "supplies" | "lineage">,
  monkStrike?: MonkStrike,
  offhand = false,
): ReturnType<typeof spendCombatAction> {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  if (offhand) {
    if (monkStrike || !turn.offhandReady || !canDualWield(character)) {
      return { ok: false, error: "First use the Attack action with a light melee weapon while wielding another." };
    }
    return spendBonusAction(turn);
  }
  if (monkStrike && !canUseMartialArts(character)) {
    return { ok: false, error: "Monk strikes require a monk without armor, a shield, or a non-monk weapon equipped." };
  }
  if (monkStrike === "martial-arts") {
    if (!turn.martialArtsReady) return { ok: false, error: "First attack with a monk weapon or an unarmed strike." };
    return spendBonusAction(turn);
  }
  if (monkStrike === "flurry-of-blows") {
    if (!turn.flurryReady || !kiRemaining(character)) {
      return { ok: false, error: "Use Flurry of Blows immediately after attacking, with 1 available ki point." };
    }
    const spent = spendBonusAction(turn);
    return spent.ok ? { ok: true, turn: { ...spent.turn, flurryReady: undefined, flurryStrikes: 1 } } : spent;
  }
  if (monkStrike === "flurry-follow-up") {
    if (turn.flurryStrikes !== 1) return { ok: false, error: "There is no Flurry of Blows strike remaining." };
    return { ok: true, turn: { ...turn, flurryStrikes: 2 } };
  }
  if (turn.flurryStrikes) return { ok: false, error: "The Attack action ended when Flurry of Blows began." };
  if (turn.slowed && (turn.weaponAttacks || turn.surgeWeaponAttacks || turn.hasteActionUsed)) {
    return { ok: false, error: "Slow allows only one attack per turn." };
  }
  const loading = !monkStrike && (character.supplies?.equipment?.weapon === "net" ||
    weaponForEquipment(character, character.supplies?.equipment?.weapon).loading);
  const attacks = turn.slowed || loading ? 1 : weaponAttacksPerAction(character);
  const flurryReady = canUseMartialArts(character) && kiRemaining(character) > 0 && !turn.bonusSpell && !turn.bonusActionUsed
    ? true : undefined;
  if (!turn.netAttack && turn.action === "other" && turn.weaponAttacks && turn.weaponAttacks < attacks) {
    return { ok: true, turn: { ...turn, weaponAttacks: turn.weaponAttacks + 1, flurryReady } };
  }
  if (!turn.surgeNetAttack && turn.actionSurged && turn.surgeAction === "other" && turn.surgeWeaponAttacks && turn.surgeWeaponAttacks < attacks) {
    return { ok: true, turn: { ...turn, surgeWeaponAttacks: turn.surgeWeaponAttacks + 1 } };
  }
  const spent = spendCombatAction(turn);
  if (!spent.ok) return !monkStrike && !turn.slowed && turn.hasted && !turn.hasteActionUsed ? spendHasteAction(turn) : spent;
  const net = !monkStrike && character.supplies?.equipment?.weapon === "net";
  return { ok: true, turn: { ...spent.turn, flurryReady, ...(turn.action
    ? { surgeWeaponAttacks: 1, ...(net && { surgeNetAttack: true }) }
    : { weaponAttacks: 1, ...(net && { netAttack: true }) }) } };
}

/** Includes Shield prompts saved before attack reactions had a kind. */
export function pendingCombatReaction(state: CombatState | null | undefined): PendingCombatReaction | undefined {
  return state?.pendingReaction ?? (state?.pendingShield ? { ...state.pendingShield, kind: "shield" } : undefined);
}

export function combatOutcome(state: CombatState): CombatOutcome {
  state = reconcileCombatSummons(state);
  if (!state.combatants.some((c) => c.kind === "pc" && hasInitiative(c))) {
    return state.combatants.some((c) => c.kind === "pc" && c.withdrawn) ? "retreat" : "defeat";
  }
  if (!state.combatants.some((c) => !partySide(c) && hasInitiative(c))) return "victory";
  return "ongoing";
}

function canTakeTurn(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.withdrawn;
}

function awaitingRegeneration(combatant: Combatant): boolean {
  return combatant.hp === 0 && !combatant.conditions.includes("dead") && Boolean(monsterStats(combatant)?.regeneration);
}

export function hasInitiative(combatant: Combatant): boolean {
  if (combatant.possessedBy) return false;
  return canTakeTurn(combatant) || (!combatant.withdrawn &&
    (awaitingRegeneration(combatant) || (combatant.kind === "pc" && (isDying(combatant) ||
      (lifeAtZero(combatant)?.status !== "dead" && hasTimedCombatEffect(combatant, "regenerate"))))));
}

export function isCombatTarget(target: Combatant): boolean {
  return !target.possession && !target.withdrawn && !combatConditions(target).includes("banished") && !target.conditions.includes("blink ethereal") &&
    (target.hp > 0 || awaitingRegeneration(target) || (target.kind === "pc" && lifeAtZero(target)?.status !== "dead"));
}

export function combatActionTargets(state: CombatState, spell?: Spell, actor = currentCombatant(state)): Combatant[] {
  if (!actor || spellUsesZones(spell)) return [];
  return state.combatants.filter((target) => !combatTargetBlocker(state, actor, target, spell));
}

export function combatTargetBlocker(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): string | null {
  if (!isCombatTarget(target)) return "This combatant is no longer a target.";
  if (spell?.resolution === "stabilize" && (target.kind !== "pc" || !isDying(target) || isUndeadOrConstruct(target))) {
    return `${spell.name} targets dying creatures it can stabilize.`;
  }
  if (spell?.resolution === "heal" && isUndeadOrConstruct(target)) return `${spell.name} cannot heal undead or constructs.`;
  if (spell?.resolution === "restore" && !(spell.key === "greater_restoration" && target.exhaustion) &&
    !spell.restores?.some((condition) => combatConditions(target).includes(condition))) {
    return `${target.name} has no condition ${spell.name} can remove.`;
  }
  if (spell?.condition?.humanoidOnly && (target.wildShape ||
    (target.kind !== "pc" && target.monsterKind && monsterStats(target)?.creatureType !== "humanoid"))) {
    return `${spell.name} targets humanoids.`;
  }
  if (spell?.key === "hold_monster" && monsterStats(target)?.creatureType === "undead") return `${spell.name} cannot affect undead.`;
  if (target.id === source.id && spell?.resolution !== "heal" && spell?.resolution !== "ward" && spell?.resolution !== "restore" &&
    spell?.key !== "produce_flame" && spell?.key !== "bless" && spell?.key !== "invisibility" && spell?.key !== "fly" &&
    spell?.key !== "beacon_of_hope" && spell?.key !== "haste" && spell?.key !== "enlarge_reduce") {
    return "Choose another creature.";
  }
  return targetingBlocker(state, source, target, spell);
}

export function canTargetCombatant(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): boolean {
  return !targetingBlocker(state, source, target, spell);
}

function targetingBlocker(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): string | null {
  if (target.possession) return "The possessing spirit cannot be targeted directly.";
  if (source.conditions.includes("blink ethereal") || target.conditions.includes("blink ethereal")) return "The creature is on the Ethereal Plane.";
  if (combatConditions(target).includes("banished")) return "The target is banished.";
  if (source.id !== target.id && (sphereAround(state, source) ||
    (sphereAround(state, target) && spell?.key !== "disintegrate" && spell?.key !== "dispel_magic"))) return "Blocked by Resilient Sphere.";
   if (spell && antimagicAt(state, target.zoneId)) return "Antimagic Field suppresses spells on this target.";
   if (spell?.range === "self") return source.id === target.id ? null : "This spell targets only the caster.";
   if (spell && prismaticBarrier(state, source.zoneId, target.zoneId, 6)) return "The indigo layer blocks this spell.";
  if ((spell?.key === "protection_from_energy" || spell?.key === "heroism" || spell?.key === "guidance" || spell?.key === "resistance" ||
    spell?.key === "mage_armor" || spell?.key === "barkskin" || spell?.key === "protection_from_evil_and_good" ||
    spell?.key === "aid" || spell?.key === "darkvision" || spell?.key === "fly" || spell?.key === "spider_climb" ||
    spell?.key === "invisibility" || spell?.key === "greater_invisibility" ||
     spell?.key === "stoneskin" || spell?.key === "magic_weapon" || spell?.key === "haste" || spell?.key === "true_seeing" ||
     spell?.key === "warding_bond" || spell?.key === "sanctuary") &&
     partySide(source) !== partySide(target)) return "Choose a willing ally.";
   if (spell?.key === "vicious_mockery" && !canHearInCombat(state, target)) {
    return `${target.name} cannot hear the spell.`;
  }
  if (!canLocateCombatant(state, source, target)) return "Hidden from you.";
  if (!hasClearPath(state, source, target)) return "Blocked by total cover.";
  if (spell?.requiresSight && !canSeeCombatant(state, source, target)) return "You need to see the target.";
  return null;
}

export function nearbyEnemies(state: CombatState, actor: Combatant): Combatant[] {
   return state.combatants.filter((target) => partySide(target) !== partySide(actor) && canTakeTurn(target) &&
    canTargetCombatant(state, actor, target) && (encounterEffectDistance(state, actor, target) ?? 0) <= MELEE_REACH);
}

const creatureSizes = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];

function heroSize(character: Character, actor: Combatant): number {
  return combatantSize({ ...actor, size: character.lineage ? LINEAGES[character.lineage.key].size : "Medium" });
}

function monsterSize(target: Combatant): number {
  return creatureSizes.indexOf(target.size ?? monsterStats(target)?.size ?? "Medium");
}

function combatantSize(target: Combatant): number {
  const size = target.wildShape ? creatureSizes.indexOf(wildShapeStats(target)?.size ?? "Medium")
    : target.kind === "pc" ? creatureSizes.indexOf(target.size ?? "Medium") : monsterSize(target);
  const change = sizeChangeCondition(target);
  return Math.max(0, Math.min(creatureSizes.length - 1, size + (change === "enlarged" ? 1 : change === "reduced" ? -1 : 0)));
}

export function netCanRestrain(target: Combatant) {
  const stats = wildShapeStats(target) ?? monsterStats(target);
  return combatantSize(target) <= creatureSizes.indexOf("Large") && !stats?.conditionImmunities?.includes("restrained") &&
    !stats?.swarm && stats?.creatureType !== "ooze" &&
    !["air_elemental", "water_elemental", "fire_elemental", "invisible_stalker"].includes(stats?.key ?? "");
}

function possessionImmunityRemaining(entry: GhostPossessionImmunity, minute: number) {
  return entry.rounds - Math.max(0, minute - entry.minute) * 10;
}

function rememberPossessionImmunity(ghost: Combatant, heroId: string, round: number) {
  return {
    possessionImmunity: [...new Set([...(ghost.possessionImmunity ?? []), heroId])],
    possessionImmunityExpiry: [...(ghost.possessionImmunityExpiry ?? []).filter(entry => entry.heroId !== heroId),
      { heroId, expiresRound: Math.min(Number.MAX_SAFE_INTEGER, round + GHOST_POSSESSION_IMMUNITY_ROUNDS) }],
  };
}

export function immuneToGhostPossession(ghost: Combatant, heroId: string, round: number) {
  return Boolean(ghost.possessionImmunity?.includes(heroId) &&
    (ghost.possessionImmunityExpiry?.find(entry => entry.heroId === heroId)?.expiresRound ?? Infinity) > round);
}

/** Transfer remaining immunity to the campaign clock when initiative ends. */
export function recordGhostPossessionImmunities(existing: readonly GhostPossessionImmunity[], state: CombatState, minute: number,
): GhostPossessionImmunity[] {
  const key = ({ ghostKey, heroId }: Pick<GhostPossessionImmunity, "ghostKey" | "heroId">) => `${ghostKey}:${heroId}`;
  const elapsed = state.round - 1;
  const records = new Map<string, GhostPossessionImmunity>(existing.flatMap(entry => {
    const rounds = possessionImmunityRemaining(entry, minute) - elapsed;
    return rounds > 0 ? [[key(entry), { ...entry, minute, rounds }] as const] : [];
  }));
  for (const { ghostKey, possessionImmunityExpiry } of state.combatants) {
    if (!ghostKey || !possessionImmunityExpiry) continue;
    for (const { heroId, expiresRound } of possessionImmunityExpiry) {
      const entry = { ghostKey, heroId, minute, rounds: expiresRound - state.round };
      if (entry.rounds > 0) records.set(key(entry), entry);
      else records.delete(key(entry));
    }
  }
  return [...records.values()];
}

export function reconcilePossession(state: CombatState): CombatState {
  if (!state.combatants.some(actor => actor.possession || actor.possessedBy)) return state;
  const links = new Map<string, Combatant>();
  for (const ghost of state.combatants) {
    if (!ghost.possession) continue;
    const body = state.combatants.find(actor => actor.id === ghost.possession!.targetId);
    if (state.active && ghost.hp > 0 && !ghost.withdrawn && !ghost.turnedUndead &&
      body && body.possessedBy === ghost.id && body.hp > 0 && !body.withdrawn &&
      !combatConditions(body).includes("banished")) links.set(ghost.id, body);
  }
  return { ...state, combatants: state.combatants.map(actor => {
    if (actor.possession) {
      const body = links.get(actor.id);
      const lastPosition = body ?? state.combatants.find(entry => entry.id === actor.possession!.targetId);
      return { ...actor, zoneId: lastPosition?.zoneId ?? actor.zoneId,
         possession: body ? actor.possession : undefined,
         ...(!body && rememberPossessionImmunity(actor, actor.possession.targetId, state.round)) };
    }
    return actor.possessedBy && links.get(actor.possessedBy)?.id !== actor.id ? { ...actor, possessedBy: undefined } : actor;
  }) };
}

function ghostPossession(state: CombatState, ghost: Combatant, rng: Rng, advance: AdvanceEncounterTurn,
  heroSaveModifier?: HeroSaveModifier, findHero?: DamageReactionOffer["findHero"]): MonsterTurnResult | null {
  if (ghost.monsterKind !== "ghost" || ghost.turnedUndead) return null;
  if (ghost.possession) {
    const body = state.combatants.find(actor => actor.id === ghost.possession!.targetId);
    const hero = body && findHero?.(body.id);
    if (!body || !hero || !canTakeCombatAction({ ...body, possessedBy: undefined })) {
      return { ...advance(state), action: null, log: null };
    }
    const held = characterWeapon(hero, body);
    const weapon = held.range ? characterWeapon(hero, body, true) : held;
    const victim = state.combatants.find(actor => actor.kind === "pc" && actor.id !== body.id && actor.hp > 0 &&
      isCombatTarget(actor) && canTargetCombatant(state, body, actor) &&
      (encounterEffectDistance(state, body, actor) ?? 0) <= (weapon.reach ?? MELEE_REACH));
    if (!victim) return { ...advance(state), action: null, log: `${ghost.name} controls ${body.name} but has no target in reach.` };
    const attackProfile: MonsterMeleeAttack = {
      attackBonus: weapon.attackBonus, damage: weapon.fixedDamage !== undefined ? String(Math.max(0, weapon.fixedDamage + weapon.modifier))
        : `${weapon.damage}${weapon.modifier < 0 ? weapon.modifier : `+${weapon.modifier}`}`,
      damageType: weapon.damageType, meleeName: weapon.name, meleeReach: weapon.reach ?? MELEE_REACH,
      magicalWeapon: weapon.magical ? true : undefined,
    };
    const rolled = rollD20(weapon.attackBonus + spellRollModifier(state, body, rng),
      combatAttackMode(body, victim, false, false, encounterEffectDistance(state, body, victim) ?? MELEE_REACH, state), rng);
    const hit = applyMonsterAttack(state, body, attackProfile, victim, rolled, rng, undefined, false, heroSaveModifier);
    const next = { ...state, combatants: state.combatants.map(actor =>
      actor.id === victim.id ? hit.wounded : actor.id === body.id ? hit.attacker : actor) };
    return { ...advance(next), action: hit.action, log: `${ghost.name} makes ${body.name} attack: ${hit.summary}` };
  }
  const victim = state.combatants.find(actor => actor.kind === "pc" && actor.hp > 0 && !actor.possessedBy &&
    !actor.wildShape && isCombatTarget(actor) && !immuneToGhostPossession(ghost, actor.id, state.round) &&
    (encounterEffectDistance(state, ghost, actor) ?? 0) <= MELEE_REACH && canSeeCombatant(state, ghost, actor) &&
    !protectedFromCreature(state, actor, ghost));
  const budget = spendCombatAction(combatTurn(state));
  if (!victim || !budget.ok || (ghost.possessionSpent && state.turn?.rechargeChecked)) return null;
  let position = state;
  if (ghost.possessionSpent) {
    position = { ...state, turn: { ...combatTurn(state), rechargeChecked: true } };
    if (rollDie(6, rng) < 6) return { state: position, action: null, outcome: "ongoing", log: null };
  }
  const save = combatSavingThrow(position, victim, { ability: "cha", dc: 15,
    modifier: (heroSaveModifier?.(victim, "cha") ?? 0) + auraOfProtectionBonus(position, victim),
    mode: combatSaveMode(victim, "cha", "spell"), rng, lucky: hasHalflingLuck(victim.lineage) });
  const next = { ...position, turn: { ...budget.turn, rechargeChecked: position.turn?.rechargeChecked },
    combatants: position.combatants.map(actor => actor.id === ghost.id ? {
    ...actor, possessionSpent: true as const,
    ...(save.success ? rememberPossessionImmunity(actor, victim.id, state.round)
      : { possession: { targetId: victim.id }, zoneId: victim.zoneId }),
  } : actor.id === victim.id && !save.success ? {
    ...actor, possessedBy: ghost.id, concentration: undefined,
  } : actor) };
  return { ...advance(reconcileSpellConditions(next)), action: null, log: save.success
    ? `${victim.name} resists ${ghost.name}’s Possession (Charisma ${save.total} vs DC 15).`
    : `${ghost.name} possesses ${victim.name} (Charisma ${save.total} vs DC 15).` };
}

export function netTargets(state: CombatState, actor: Combatant) {
  return state.combatants.filter((target) => target.net && !target.withdrawn && (target.id === actor.id ||
    (canTargetCombatant(state, actor, target) && (encounterEffectDistance(state, actor, target) ?? 5) <= 5)));
}

function freeFromNet(state: CombatState, target: Combatant, damage: number) {
  const hp = target.net!.hp - damage;
  return { ...state, combatants: state.combatants.map((entry) => entry.id !== target.id ? entry :
    { ...entry, net: hp > 0 ? { ...target.net!, hp } : undefined }) };
}

export function resolveNetEscape(state: CombatState, actor: Combatant, hero: Character, targetId: string,
  method: "strength" | "cut", rng: Rng = defaultRng) {
  const target = netTargets(state, actor).find(({ id }) => id === targetId);
  if (!target?.net) return { ok: false as const, error: "Choose a net within 5 feet." };
  const turn = combatTurn(state);
  const spent = method === "cut" ? spendWeaponAttack(turn, hero) : spendCombatAction(turn);
  if (!spent.ok) return spent;
  const next = { ...state, turn: spent.turn };
  if (method === "strength") {
    const modifier = (wildShapeAbilityModifier(actor, "str") ?? abilityModifier(hero.abilities.str)) +
      untrainedCheckBonus(hero, "str") - (hero.supplies?.resurrectionPenalty ?? 0);
    const check = physicalCheckResult(actor, "str",
      rollD20(modifier, combatCheckMode(actor, "str", false, false, state), rng, undefined, hasHalflingLuck(hero.lineage)));
    return { ok: true as const, state: check.total >= 10 ? freeFromNet(next, target, 5) : next, check,
      summary: `${actor.name} rolls Strength ${check.total} vs DC 10. ${target.name} ${check.total >= 10 ? "is freed" : "remains caught"}.` };
  }
  const weapon = characterWeapon(hero, actor);
  if (weapon.damageType !== "slashing" || (weapon.twoHanded && state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id))) {
    return { ok: false as const, error: "Cutting a net requires an available slashing weapon." };
  }
  const attack = rollD20(weapon.attackBonus + spellRollModifier(state, actor, rng),
    combatAttackMode(actor, null, false, weapon.heavyDisadvantage || underwaterDisadvantage(state, actor, weapon) ||
      loadDisadvantage(!actor.wildShape && actor.heavilyEncumbered, weapon.ability), 5, state), rng, undefined, hasHalflingLuck(hero.lineage));
  const damage = attackHits(attack, 10) ? Math.max(0, rollAttackDamage(weapon.damage, attack.natural === 20, rng,
    weapon.rerollWeaponDice).total + weapon.modifier) : 0;
  const destroyedBy = damage >= target.net.hp ? target.net.sourceId : undefined;
  return { ok: true as const, state: freeFromNet(next, target, damage), attack, damage, destroyedBy,
    summary: `${actor.name} rolls ${attack.total} vs AC 10 and deals ${damage} slashing damage to the net. ${destroyedBy ? `${target.name} is freed.` : "The net holds."}` };
}

export function sizeChangeCondition(target: Combatant) {
  return target.spellConditions?.filter(({ spell }) => spell === "enlarge_reduce").at(-1)?.condition;
}

export function sizeChangedWeaponDamage(actor: Combatant, critical: boolean, rng: Rng = defaultRng): number {
  const change = sizeChangeCondition(actor);
  if (change === "enlarged") return rollDice(critical ? 2 : 1, 4, 0, rng).total;
  return change === "reduced" ? -rollDie(4, rng) : 0;
}

export function maneuverTargets(state: CombatState, actor: Combatant, character: Character, kind: "shove" | "grapple"): Combatant[] {
   if (kind === "grapple" && (actor.wildShape || character.supplies?.equipment?.twoHandedGrip ||
     (actor.pactWeaponTwoHanded && !actor.antimagicSuppressed) ||
    character.supplies?.equipment?.shield || character.supplies?.equipment?.offhand ||
    state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id))) return [];
  return nearbyEnemies(state, actor).filter((target) =>
    monsterSize(target) <= heroSize(character, actor) + 1 &&
    (kind === "shove" || (!target.grapple && !monsterStats(target)?.conditionImmunities?.includes("grappled"))));
}

export function shoveDestinations(state: CombatState, actor: Combatant, target: Combatant) {
  const distance = encounterEffectDistance(state, actor, target) ?? Infinity;
  return encounterDestinations(state, target, false, true).filter(({ zoneId, feet }) => {
    const destination = { ...target, zoneId };
    return feet === 5 && hasClearPath(state, target, destination) &&
      encounterEffectDistance(state, actor, destination) === distance + feet;
  });
}

function monsterManeuverProfile(state: CombatState, target: Combatant) {
  const stats = monsterStats(target);
  const strength = abilityModifier(stats?.strength ?? 10);
  const dexterity = abilityModifier(stats?.dex ?? 10);
  const ability = strength >= dexterity ? "str" : "dex";
  return { ability, modifier: Math.max(strength, dexterity), mode: combatCheckMode(target, ability, false, false, state) };
}

function monsterManeuverCheck(state: CombatState, target: Combatant, rng: Rng) {
  const { ability, modifier, mode } = monsterManeuverProfile(state, target);
  return { ability, roll: rollD20(modifier, mode, rng, undefined, hasHalflingLuck(target.lineage)) };
}

function prepareManeuver(
  state: CombatState, actor: Combatant, character: Character, kind: "grapple" | "shove" | "pin", targetId: string, zoneId?: string,
) {
  const grappler = character.feats?.includes("grappler") && meetsFeatPrerequisite(character, "grappler");
  const target = kind === "pin" ? nearbyEnemies(state, actor).find((enemy) =>
    enemy.id === targetId && enemy.grapple?.sourceId === actor.id && "athletics" in enemy.grapple && !enemy.grapple.restrains)
    : maneuverTargets(state, actor, character, kind).find(({ id }) => id === targetId);
  if (kind === "pin" && (!target || !grappler || actor.wildShape || zoneId)) {
    return { ok: false as const, error: "Grappler requires a creature you are already grappling to attempt a pin." };
  }
  if (kind === "grapple" && !target) return { ok: false as const, error: "Grapple needs a free hand and an ungrappled enemy within 5 feet, no more than one size larger." };
  if (!target) return { ok: false as const, error: "Choose an enemy within 5 feet and no more than one size larger." };
  const destination = zoneId ? shoveDestinations(state, actor, target).find((option) => option.zoneId === zoneId) : undefined;
  if (zoneId && !destination) return { ok: false as const, error: "Choose a zone 5 feet farther away." };
  if (kind === "shove" && !zoneId && monsterStats(target)?.conditionImmunities?.includes("prone")) {
    return { ok: false as const, error: "That creature is immune to being knocked prone." };
  }
  const turn = combatTurn(state);
  const spent = kind === "pin" ? spendCombatAction(turn)
    : spendWeaponAttack({ ...turn, hasted: undefined }, character);
  if (!spent.ok) return spent;
  const incapacitated = combatConditions(target).some((condition) => incapacitatingConditions.has(condition));
  return { ok: true as const, target, destination, grappler, incapacitated, turn: { ...spent.turn, hasted: turn.hasted },
    modifier: skillCheckModifier(character, "athletics", actor), mode: combatCheckMode(actor, "str", false, false, state),
    minimumFace: reliableTalentMinimum(character, "athletics") };
}

type ManeuverPrompt = Extract<PendingCombatReaction, { kind: "maneuver-inspiration" }>;
type PreparedCheck = { modifier: number; mode: RollMode; minimumFace?: number };

function rollPreparedCheck(actor: Combatant, prepared: PreparedCheck, bonus: number, rng: Rng) {
  return rollD20(prepared.modifier + bonus, prepared.mode, rng, prepared.minimumFace, hasHalflingLuck(actor.lineage));
}

export function resolveManeuver(
  state: CombatState, actor: Combatant, character: Character, kind: "grapple" | "shove" | "pin", targetId: string, zoneId?: string,
  rng: Rng = defaultRng, useGuidance = false, savedRoll?: D20Result,
) {
  const prepared = prepareManeuver(state, actor, character, kind, targetId, zoneId);
  if (!prepared.ok) return prepared;
  const { target, destination, grappler, incapacitated, modifier: athletics, minimumFace } = prepared;
  const guidance = spendRollCantrip(state, actor.id, "guidance", useGuidance && !incapacitated && !savedRoll, rng);
  const check = incapacitated ? null : physicalCheckResult(actor, "str",
    savedRoll ?? rollPreparedCheck(actor, prepared, guidance.roll?.total ?? 0, rng));
  const defense = incapacitated ? null : monsterManeuverCheck(state, target, rng);
  const success = incapacitated || Boolean(check && defense && check.total > defense.roll.total);
  let affected = target;
  if (success) {
    if (kind === "grapple") affected = {
      ...target,
      conditions: [...new Set([...target.conditions, "grappled"])],
      grapple: { sourceId: actor.id, athletics, ...(minimumFace && { reliableTalent: true }),
        ...(grappler && { grappler: true }), slowsMovement: heroSize(character, actor) - monsterSize(target) < 2 },
    };
    else if (kind === "pin" && target.grapple && "athletics" in target.grapple) {
      affected = { ...target, grapple: { ...target.grapple, grappler: true, restrains: true } };
    }
    else if (destination) affected = { ...target, zoneId: destination.zoneId, ...(target.bloodDrain && { bloodDrain: undefined }) };
    else affected = { ...target, conditions: [...new Set([...target.conditions, "prone"])] };
  }
  const next = updateHiding(updateGrapples({
    ...guidance.state,
    turn: { ...prepared.turn, attackedHostile: true },
    combatants: guidance.state.combatants.map((candidate) => candidate.id === target.id ? affected
      : candidate.id === actor.id ? breakSanctuary(breakInvisibility(revealCombatant(candidate))) : candidate),
  }));
   const hazards = success && destination ? applyMovementHazards(state, next, destination.feet, false, rng)
     : { state: success && kind === "shove" ? resolveMountDisplacement(state, next, rng) : next, events: [] };
  const resolved = success && destination ? offerReadyAfterMovement(state, hazards.state, target) : hazards.state;
  return { ok: true as const, state: resolved, areaEvents: hazards.events, target, destination, check, opposition: defense?.roll, defenseAbility: defense?.ability,
    success, guidance: guidance.roll };
}

function clearGrapple(target: Combatant): Combatant {
  return { ...target, grapple: undefined, conditions: target.conditions.filter((condition) => condition !== "grappled") };
}

function expelSwallowed(target: Combatant): Combatant {
  const free = clearGrapple(target);
  return { ...free, conditions: [...new Set([...free.conditions, "prone"])] };
}

export function updateGrapples(state: CombatState): CombatState {
  if (!state.combatants.some(({ grapple, bloodDrain, pinning }) => grapple || bloodDrain || pinning)) return state;
  const combatants = state.combatants.map((actor) => {
      const host = actor.bloodDrain && state.combatants.find(({ id }) => id === actor.bloodDrain?.targetId);
      const target = !actor.bloodDrain ? actor : !host || host.withdrawn || lifeAtZero(host)?.status === "dead" ||
        host.conditions.includes("blink ethereal") || actor.conditions.includes("blink ethereal") || !canTakeTurn(actor)
        ? { ...actor, bloodDrain: undefined } : host.zoneId === actor.zoneId ? actor : { ...actor, zoneId: host.zoneId };
      if (!target.grapple) return target;
       const source = state.combatants.find(({ id }) => id === target.grapple?.sourceId);
       if ("swallowed" in target.grapple && target.grapple.swallowed) {
         const form = source && (wildShapeStats(source) ?? monsterStats(source));
         if (!source || source.withdrawn || !form?.swallow || source.conditions.includes("blink ethereal")) return expelSwallowed(target);
         if (!isCombatTarget(target)) return clearGrapple(target);
         const restrains = source.hp > 0;
         return target.zoneId === source.zoneId && target.grapple.restrains === restrains ? target
           : { ...target, zoneId: source.zoneId, grapple: { ...target.grapple, restrains } };
       }
      const reach = "reach" in target.grapple ? target.grapple.reach : MELEE_REACH;
      const engulfed = "engulfed" in target.grapple && target.grapple.engulfed;
       return !source || source.conditions.includes("blink ethereal") || target.conditions.includes("blink ethereal") ||
         (source.kind === "pc" && "escapeDc" in target.grapple && !matchesBeastHold(source, target.grapple)) ||
        !canConcentrate(source) || (engulfed ? !isCombatTarget(target) || source.zoneId !== target.zoneId
        : !canTakeTurn(target) || (encounterEffectDistance(state, source, target) ?? 0) > reach) ? clearGrapple(target) : target;
  });
  const pins = new Set(combatants.flatMap(({ grapple }) =>
    grapple && "athletics" in grapple && grapple.restrains ? [grapple.sourceId] : []));
  return { ...state, combatants: combatants.map((actor) => pins.has(actor.id)
    ? { ...actor, pinning: true as const } : actor.pinning ? { ...actor, pinning: undefined } : actor) };
}

function moveWithGrapple(state: CombatState, actor: Combatant, zoneId: string): CombatState {
  const moved = placeCombatant(state, actor, zoneId);
  return reconcileSpellConditions({
    ...moved,
    combatants: moved.combatants.map((target) => target.grapple?.sourceId === actor.id || target.bloodDrain?.targetId === actor.id
      ? { ...target, zoneId } : target),
  });
}

export function attachedStirgesInReach(state: CombatState, actor: Combatant) {
  return state.combatants.filter((candidate) => candidate.bloodDrain && canTakeTurn(candidate) &&
    (encounterEffectDistance(state, actor, candidate) ?? MELEE_REACH) <= MELEE_REACH);
}

export function venomSleepTargets(state: CombatState, actor: Combatant) {
  return state.combatants.filter((candidate) => candidate.id !== actor.id && hasWakeableSleep(candidate) && canTakeTurn(candidate) &&
    (encounterEffectDistance(state, actor, candidate) ?? MELEE_REACH) <= MELEE_REACH);
}

export function releaseGrapple(state: CombatState, actor: Combatant, targetId: string): CombatState | null {
  const target = state.combatants.find(({ id, grapple }) => id === targetId && grapple?.sourceId === actor.id);
  return target && !swallowedBy(target) ? updateGrapples({ ...state, combatants: state.combatants.map((candidate) =>
    candidate.id === targetId ? clearGrapple(target) : candidate) }) : null;
}

export function escapeWithFreedom(state: CombatState, actor: Combatant): CombatState | null {
  if (currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor) || !hasFreedomOfMovement(actor) ||
    !actor.grapple || swallowedBy(actor) || ("engulfed" in actor.grapple && actor.grapple.engulfed)) return null;
  const freed = clearGrapple(actor);
  const turn = combatTurn(state);
  if (remainingMovement(state, freed) < 5) return null;
  return { ...state, turn: { ...turn, movementSpent: (turn.movementSpent ?? 0) + 5 },
    combatants: state.combatants.map((candidate) => candidate.id === actor.id ? freed : candidate) };
}

function prepareEscape(state: CombatState, actor: Combatant, character: Character, skill: "acrobatics" | "athletics") {
  const grapple = actor.grapple;
  const source = grapple && state.combatants.find(({ id }) => id === grapple.sourceId);
  if (!source || !grapple || !("escapeDc" in grapple)) return { ok: false as const, error: "This character is not held by a monster." };
  if (grapple.swallowed) return { ok: false as const, error: "A swallowed creature cannot escape with a grapple check." };
  if (grapple.engulfed && skill !== "athletics") return { ok: false as const, error: "Escaping Engulf requires a Strength check." };
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const ability: Ability = skill === "athletics" ? "str" : "dex";
  const mode = combatCheckMode(actor, ability, false, grapple.escapeDisadvantage, state);
  const modifier = grapple.engulfed ? (wildShapeAbilityModifier(actor, "str") ?? abilityModifier(character.abilities.str)) +
     untrainedCheckBonus(character, "str") - (character.supplies?.resurrectionPenalty ?? 0)
    : skillCheckModifier(character, skill, actor);
  return { ok: true as const, ability, grapple, source, modifier, mode, turn: spent.turn,
    minimumFace: grapple.engulfed ? undefined : reliableTalentMinimum(character, skill) };
}

export function exitSwallowed(state: CombatState, actor: Combatant): CombatState | null {
  const source = state.combatants.find(candidate => candidate.id === swallowedBy(actor));
  if (!source || source.hp > 0 || currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor) ||
    remainingMovement(state, actor) < 5) return null;
  const turn = combatTurn(state);
  return { ...state, turn: { ...turn, movementSpent: (turn.movementSpent ?? 0) + 5 },
    combatants: state.combatants.map(candidate => candidate.id === actor.id ? expelSwallowed(candidate) : candidate) };
}

export function resolveHeroGrappleEscape(
  state: CombatState, actor: Combatant, character: Character, skill: "acrobatics" | "athletics", rng: Rng = defaultRng,
  useGuidance = false, savedRoll?: D20Result,
) {
  const prepared = prepareEscape(state, actor, character, skill);
  if (!prepared.ok) return prepared;
  const { ability, grapple, source } = prepared;
  const guidance = spendRollCantrip(state, actor.id, "guidance", useGuidance && !savedRoll, rng);
  const check = physicalCheckResult(actor, ability, savedRoll ?? rollPreparedCheck(actor, prepared, guidance.roll?.total ?? 0, rng));
  const success = check.total >= grapple.escapeDc;
  const next = success ? releaseGrapple(guidance.state, source, actor.id) ?? guidance.state : guidance.state;
  const escapeZone = success && grapple.engulfed ? engulfEscapeZone(next, actor) : undefined;
  const escaped = escapeZone ? updateHiding(updateGrapples(placeCombatant(next, actor, escapeZone))) : next;
  return { ok: true as const, state: { ...escaped, turn: prepared.turn }, source, check, dc: grapple.escapeDc, success, guidance: guidance.roll };
}

type HeroManeuver = Exclude<ManeuverPrompt["attempt"], { kind: "hold-grapple" }>;

function physicalContest(state: CombatState, hero: Character, opponentId: string, attempt: HeroManeuver) {
  const actor = currentCombatant(state);
  if (!state.active || actor?.id !== hero.id || !canTakeCombatAction(actor) || !controlAllows(state, attempt.kind, opponentId) ||
    !actor.inspiration || actor.inspiration.expiresRound <= state.round) return null;
  if (attempt.kind === "escape-grapple") {
    const escape = prepareEscape(state, actor, hero, attempt.skill);
    return escape.ok && escape.source.id === opponentId ? { actor, prepared: escape } : null;
  }
  const maneuver = prepareManeuver(state, actor, hero, attempt.kind, opponentId, attempt.kind === "shove" ? attempt.zoneId : undefined);
  return maneuver.ok && !maneuver.incapacitated ? { actor, prepared: maneuver } : null;
}

// Like a pending weapon hit, the locked turn pays its attack/action on completion.
// Guidance is consumed with the d20; the opposition and movement wait for the choice.
export function offerManeuverInspiration(state: CombatState, hero: Character, opponentId: string,
  attempt: HeroManeuver, useGuidance = false, rng: Rng = defaultRng) {
  if (pendingCombatReaction(state)) return null;
  const contest = physicalContest(state, hero, opponentId, attempt);
  if (!contest) return null;
  const guidance = spendRollCantrip(state, hero.id, "guidance", useGuidance, rng);
  const roll = rollPreparedCheck(contest.actor, contest.prepared, guidance.roll?.total ?? 0, rng);
  const pendingReaction: ManeuverPrompt = { kind: "maneuver-inspiration", id: randomId(), targetId: hero.id,
    attackerId: opponentId, attempt, roll, guidanceBonus: guidance.roll?.total };
  return { state: { ...guidance.state, pendingReaction }, roll, guidance: guidance.roll };
}

export function validManeuverInspiration(state: CombatState, hero: Character, prompt: ManeuverPrompt) {
   const { roll, attempt, attackerId, guidanceBonus, escapeCheck } = prompt;
  const contest = attempt.kind === "hold-grapple"
    ? !guidanceBonus && holderContest(state, hero.id, attackerId)
    : physicalContest(state, hero, attackerId, attempt);
   if (!contest || prompt.targetId !== hero.id || (guidanceBonus && rollCantripSource(state, hero.id, "guidance"))) return false;
   if (escapeCheck && (attempt.kind !== "hold-grapple" ||
       !validCheckRoll(escapeCheck.roll, monsterManeuverProfile(state, currentCombatant(state)!)))) return false;
  const { prepared } = contest;
  return validCheckRoll(roll, prepared, guidanceBonus);
}

function validCheckRoll(roll: D20Result, prepared: PreparedCheck, guidanceBonus?: number) {
  const face = Math.max(roll.natural, prepared.minimumFace ?? 1);
  return roll.modifier === prepared.modifier + (guidanceBonus ?? 0) && roll.total === face + roll.modifier &&
    (roll.effectiveFace ?? roll.natural) === face && roll.mode === prepared.mode &&
    (roll.mode === "normal" ? roll.discarded === null : roll.discarded !== null &&
      (roll.mode === "advantage" ? roll.natural >= roll.discarded : roll.natural <= roll.discarded));
}

type SpellCheckPrompt = Extract<PendingCombatReaction, { kind: "spell-check-inspiration" }>;
export type SpellChallenge = SpellCheckPrompt["challenge"];

function prepareSpellCheck(state: CombatState, hero: Character, challenge: SpellChallenge) {
  const actor = currentCombatant(state);
  const { spell } = challenge;
  const kind = spell === "minor_illusion" ? "inspect-minor-illusion" : `escape-${spell.replaceAll("_", "-")}`;
  if (!state.active || actor?.id !== hero.id || actor.kind !== "pc" || !controlAllows(state, kind) ||
    (spell === "maze" ? actor.surprised || !canConcentrate(actor) : !canTakeCombatAction(actor))) return null;
  if (spell === "minor_illusion") {
    if (!minorIllusionOptions(state, actor).some(option => option.illusion.id === challenge.illusionId && option.investigate)) return null;
    return { actor, modifier: skillCheckModifier(hero, "investigation", actor), minimumFace: reliableTalentMinimum(hero, "investigation"),
      mode: combatCheckMode(actor, "int", false, false, state) };
  }
  if (!actor.spellConditions?.some(effect => effect.spell === spell && (spell === "maze" || effect.dc !== undefined)) ||
    (spell !== "maze" && hasFreedomOfMovement(actor))) return null;
  const ability = spell === "maze" ? "int" : spell === "black_tentacles" ? challenge.ability : "str";
  const base = ability === "int" && combatConditions(actor).includes("feebleminded") ? -5 :
    wildShapeAbilityModifier(actor, ability) ?? abilityModifier(hero.abilities[ability]);
  return { actor, modifier: base + untrainedCheckBonus(hero, ability) - (hero.supplies?.resurrectionPenalty ?? 0),
    mode: combatCheckMode(actor, ability, false, false, state) };
}

export function validSpellCheckInspiration(state: CombatState, hero: Character, prompt: SpellCheckPrompt) {
  const prepared = prepareSpellCheck(state, hero, prompt.challenge);
  return Boolean(prepared?.actor.inspiration && prepared.actor.inspiration.expiresRound > state.round &&
    prompt.targetId === hero.id && prompt.attackerId === hero.id && spendCombatAction(combatTurn(state)).ok &&
    (!prompt.guidanceBonus || !rollCantripSource(state, hero.id, "guidance")) &&
    validCheckRoll(prompt.roll, prepared, prompt.guidanceBonus));
}

// The pending choice locks the action. Only the final resolution spends it and changes the effect.
export function beginSpellCheck(state: CombatState, hero: Character, challenge: SpellChallenge, useGuidance = false, rng: Rng = defaultRng) {
  const prepared = prepareSpellCheck(state, hero, challenge);
  if (!prepared || pendingCombatReaction(state)) return { ok: false as const, error: `Cannot attempt this ${SPELLS[challenge.spell].name} check.` };
  const budget = spendCombatAction(combatTurn(state));
  if (!budget.ok) return budget;
  if (useGuidance && !rollCantripSource(state, hero.id, "guidance")) return { ok: false as const, error: "Guidance is unavailable." };
  const guidance = spendRollCantrip(state, hero.id, "guidance", useGuidance, rng);
  const roll = rollPreparedCheck(prepared.actor, prepared, guidance.roll?.total ?? 0, rng);
  const die = prepared.actor.inspiration;
  const pendingReaction: SpellCheckPrompt | undefined = die && die.expiresRound > state.round
    ? { kind: "spell-check-inspiration", id: randomId(), targetId: hero.id, attackerId: hero.id, challenge, roll,
      guidanceBonus: guidance.roll?.total } : undefined;
  return { ok: true as const, state: { ...guidance.state, pendingReaction }, roll, guidance: guidance.roll };
}

export function resolveEntangleEscape(state: CombatState, actor: Combatant, modifier: number, rng: Rng = defaultRng,
  sourceSpell: "entangle" | "web" | "black_tentacles" = "entangle", ability: "str" | "dex" = "str",
  savedRoll?: D20Result,
) {
  const effect = actor.spellConditions?.filter(({ spell }) => spell === sourceSpell)
    .sort((left, right) => (right.dc ?? 0) - (left.dc ?? 0))[0];
  if (effect?.dc === undefined || currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor) ||
    (ability === "dex" && sourceSpell !== "black_tentacles") || hasFreedomOfMovement(actor)) {
    return { ok: false as const, error: `The active creature is not able to escape ${SPELLS[sourceSpell].name}.` };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const check = physicalCheckResult(actor, ability,
    savedRoll ?? rollD20(modifier, combatCheckMode(actor, ability, false, false, state), rng, undefined, hasHalflingLuck(actor.lineage)));
  const success = check.total >= effect.dc;
  const combatants = success ? state.combatants.map((candidate) => candidate.id === actor.id
    ? { ...candidate, spellConditions: candidate.spellConditions?.filter((entry) => entry !== effect) } : candidate) : state.combatants;
  return { ok: true as const, state: { ...state, turn: spent.turn, combatants }, check, success, dc: effect.dc };
}

type DanceSave = Extract<PendingCombatReaction, { kind: "save" }>;

export function validDanceSave(state: CombatState, save: DanceSave) {
  const actor = currentCombatant(state);
  return state.active && actor?.id === save.targetId && canTakeCombatAction(actor) && combatConditions(actor).includes("dancing") &&
    controlAllows(state, "escape-dance") &&
    (state.turn?.surgeAction ?? state.turn?.action) === "other" && save.ability === "wis" && save.magical && save.againstCharm &&
    !save.againstPoison && !save.againstFear && (save.inspired?.dc ?? save.failed?.dc ?? save.dc) === save.dc &&
    actor.spellConditions?.some(effect => effect.spell === "irresistible_dance" &&
      effect.concentrationId === save.danceConcentrationId && effect.dc === save.dc);
}

export function finishDanceSave(state: CombatState, save: DanceSave) {
  return reconcileSpellConditions({ ...state, combatants: state.combatants.map(actor => actor.id !== save.targetId ? actor : {
    ...actor, spellConditions: actor.spellConditions?.filter(effect =>
      effect.spell !== "irresistible_dance" || effect.concentrationId !== save.danceConcentrationId),
  }) });
}

export function escapeIrresistibleDance(state: CombatState, actor: Combatant, modifier: number, rng: Rng = defaultRng) {
  const effect = actor.spellConditions?.find(({ spell }) => spell === "irresistible_dance");
  if (!effect?.dc || currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor)) {
    return { ok: false as const, error: "The active creature is not able to attempt to stop dancing." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const rolled = combatSavingThrow(state, actor, { dc: effect.dc, ability: "wis", modifier: modifier + auraOfProtectionBonus(state, actor),
    rng, mode: combatSaveMode(actor, "wis", "spell", false, "charmed"), lucky: hasHalflingLuck(actor.lineage) });
  const checked = useLegendaryResistance(actor, rolled);
  const target = checked.success ? { ...checked.target, spellConditions: actor.spellConditions?.filter((entry) => entry !== effect) } : checked.target;
  return { ok: true as const, save: checked.save, success: checked.success, state: reconcileSpellConditions({
    ...state, turn: spent.turn, combatants: state.combatants.map((entry) => entry.id === actor.id ? target : entry),
  }) };
}

export function rollCantripSource(state: CombatState, targetId: string, spell: "guidance" | "resistance") {
  return state.combatants.find(actor => actor.concentration?.spell === spell && !actor.concentration.readiedTrigger &&
    actor.concentration.targetId === targetId && actor.concentration.expiresRound > state.round && canConcentrate(actor));
}

export function spendRollCantrip(
  state: CombatState, targetId: string, spell: "guidance" | "resistance", use: boolean | undefined, rng: Rng = defaultRng,
) {
  const source = use ? rollCantripSource(state, targetId, spell) : undefined;
  if (!source) return { state, roll: undefined };
  return {
    state: { ...state, combatants: state.combatants.map((actor) =>
      actor.id === source.id ? { ...actor, concentration: undefined } : actor) },
    roll: rollDice(1, 4, 0, rng),
  };
}

export function hasAttackHelp(state: CombatState, attacker: Combatant, target: Combatant): boolean {
  return Boolean(target.helpedBy?.some((id) => id !== attacker.id && state.combatants.some((helper) =>
     helper.id === id && partySide(helper) === partySide(attacker) && canTakeTurn(helper))));
}

export function consumeAttackAdvantages(state: CombatState, attacker: Combatant, target: Combatant): Combatant {
  const cleared = clearGuidingLight(target);
  if (!hasAttackHelp(state, attacker, target)) return cleared;
  const helpedBy = cleared.helpedBy?.filter((id) => id === attacker.id);
  return { ...cleared, helpedBy: helpedBy?.length ? helpedBy : undefined };
}

export function rangedAttackThreatened(state: CombatState, attacker: Combatant): boolean {
  return Boolean(state.layout && state.combatants.some((enemy) =>
     partySide(enemy) !== partySide(attacker) && canTakeTurn(enemy) &&
    !combatConditions(enemy).some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, enemy, attacker) ?? Infinity) <= MELEE_REACH &&
    canSeeCombatant(state, enemy, attacker)));
}

export function spellAreaOrigins(state: CombatState, caster: Combatant, spell: Spell) {
  const { layout } = state;
  if (!layout || !caster.zoneId || antimagicAt(state, caster.zoneId) || (swallowedBy(caster) && !spell.teleport)) return [];
  if (spell.teleport) {
    const { feet, requiresSight } = spell.teleport;
    return teleportDestinations(state, caster, feet, requiresSight);
  }
  if (sphereAround(state, caster)) return [];
  if (spell.directionalArea) return directionalAreaChoices(layout, caster.zoneId, spell.directionalArea)
    .filter(({ id }) => Number.isFinite(encounterEffectDistance(state, caster, { zoneId: id }) ?? 0));
  const range = spellRangeFeet(spell);
  if ((!spell.areaRadiusFeet && !spell.areaShape && spell.key !== "dancing_lights" && spell.key !== "minor_illusion") || range === null) return [];
  const start = caster.zoneId;
  return layout.zones.map((zone) => ({ ...zone, distance: encounterEffectDistance(state, caster, { ...caster, zoneId: zone.id }) ?? Infinity }))
     .filter(({ id, distance }) => Number.isFinite(distance) && distance <= range && !prismaticBarrier(state, start, id, 6) &&
      (!spell.requiresSight || canSeeCombatant(state, caster, { ...caster, id: "", zoneId: id, conditions: [], spellConditions: undefined, hiding: undefined })) &&
      (spell.key !== "guardian_of_faith" || (!state.combatants.some((actor) => actor.zoneId === id && isCombatTarget(actor)) &&
        !state.spellAreas?.some((area) => area.spell === spell.key && area.originId === id && area.expiresRound > state.round))));
}

export function minorIllusionOptions(state: CombatState, observer: Combatant) {
  return state.combatants.flatMap((caster) => {
    const illusion = caster.minorIllusion;
    if (!illusion || illusion.expiresRound <= state.round || caster.id === observer.id ||
      illusion.discernedBy.includes(observer.id)) return [];
    const position = { ...caster, id: illusion.id, zoneId: illusion.zoneId, conditions: [], hiding: undefined };
    if (illusion.kind === "image" && canSeeCombatant(state, observer, position, false) &&
      canUseTruesight(state, observer, position)) return [];
    const distance = encounterEffectDistance(state, observer, position) ?? Infinity;
    const investigate = distance <= 30 && (illusion.kind === "sound"
      ? !combatConditions(observer).includes("deafened") : canSeeCombatant(state, observer, position, false));
    const touch = illusion.kind === "image" && distance <= MELEE_REACH;
    return investigate || touch ? [{ illusion, investigate, touch }] : [];
  });
}

export function inspectMinorIllusion(
  state: CombatState, actor: Combatant, illusionId: string, method: "investigate" | "touch", modifier: number,
  rng: Rng = defaultRng, useGuidance = false, minimumFace?: number, savedRoll?: D20Result,
) {
  if (currentCombatant(state)?.id !== actor.id || !canTakeCombatAction(actor) || pendingCombatReaction(state)) {
    return { ok: false as const, error: "Investigate or touch an illusion on your turn." };
  }
  const option = minorIllusionOptions(state, actor).find(({ illusion }) => illusion.id === illusionId);
  if (!option?.[method]) return { ok: false as const, error: "Choose an illusion you can examine or touch." };
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const guidance = spendRollCantrip(state, actor.id, "guidance", useGuidance && method === "investigate" && !savedRoll, rng);
  const check = method === "investigate"
    ? savedRoll ?? rollD20(modifier + (guidance.roll?.total ?? 0), combatCheckMode(actor, "int", false, false, state), rng, minimumFace, hasHalflingLuck(actor.lineage)) : null;
  const success = !check || check.total >= option.illusion.dc;
  const combatants = guidance.state.combatants.map((caster) => {
    const effect = caster.minorIllusion;
    return success && effect?.id === illusionId
      ? { ...caster, minorIllusion: { ...effect, discernedBy: [...effect.discernedBy, actor.id] } } : caster;
  });
  const summary = `${actor.name} ${method === "touch" ? "touches" : "investigates"} the ${option.illusion.kind}` +
    `${check ? ` (Investigation ${check.total} vs DC ${option.illusion.dc})` : ""}` +
    ` and ${success ? "discerns the illusion" : "does not discern an illusion"}.`;
  return { ok: true as const, state: { ...guidance.state, turn: spent.turn, combatants }, check, success,
    guidance: guidance.roll, dc: option.illusion.dc, summary };
}

export function dancingLightsRange(distant?: boolean) {
  return distant ? 240 : 120;
}

export function dancingLightsBlocker(state: CombatState, caster: Combatant, zoneIds: string[], from?: string[],
  distant = Boolean(from && caster.concentration?.distantDancingLights)): string | undefined {
  const { layout } = state;
  if (!layout) return "Dancing Lights needs a positioned encounter.";
  if (zoneIds.length < 1 || zoneIds.length > 4 || new Set(zoneIds).size !== zoneIds.length) {
    return "Choose one to four different light zones.";
  }
  const casterZone = caster.zoneId;
  const range = dancingLightsRange(distant);
  if (!casterZone || zoneIds.some((id) => zoneDistance(layout, casterZone, id, !from) > range)) {
    return `Choose light zones within ${range} feet of the caster, with a clear path when casting.`;
  }
  if (zoneIds.length > 1 && zoneIds.some((id) =>
    !zoneIds.some((nearby) => nearby !== id && zoneDistance(layout, id, nearby) <= 20))) {
    return "Every light must be within 20 feet of another light.";
  }
  if (from && (from.length !== zoneIds.length || from.some((id, index) => zoneDistance(layout, id, zoneIds[index], true) > 60))) {
    return "Each light can move up to 60 feet along a clear path.";
  }
}

export function moveDancingLights(state: CombatState, actor: Combatant, zoneIds: string[]) {
  const concentration = actor.concentration;
  if (currentCombatant(state)?.id !== actor.id || !canConcentrate(actor) ||
    concentration?.spell !== "dancing_lights" || concentration.expiresRound <= state.round || !concentration.dancingLights) {
    return { ok: false as const, error: "You are not concentrating on Dancing Lights." };
  }
  const blocker = dancingLightsBlocker(state, actor, zoneIds, concentration.dancingLights);
  if (blocker) return { ok: false as const, error: blocker };
  const spent = spendBonusAction(combatTurn(state));
  if (!spent.ok) return spent;
  return {
    ok: true as const,
    state: updateHiding({
      ...state, turn: spent.turn, combatants: state.combatants.map((target) => target.id === actor.id
        ? { ...target, concentration: { ...concentration, dancingLights: zoneIds } } : target),
    }),
  };
}

function teleportDestinations(state: CombatState, caster: Combatant, range: number, requiresSight = false) {
  const { layout } = state;
  if (!layout || !caster.zoneId || antimagicAt(state, caster.zoneId)) return [];
  return layout.zones.filter(({ id }) => id !== caster.zoneId && !antimagicAt(state, id)).flatMap((zone) => {
    const landing = { ...caster, id: "", zoneId: zone.id, conditions: [], spellConditions: undefined, hiding: undefined };
     const distance = (requiresSight ? encounterSightDistance(state, caster, landing) : encounterDistance(state, caster, landing)) ?? Infinity;
    return distance <= range && (!requiresSight || canSeeCombatant(state, caster, landing)) ? [{ ...zone, distance }] : [];
  });
}

function teleportCombatants(state: CombatState, travelerIds: ReadonlySet<string>, zoneId: string): CombatState {
  const moved = {
    ...state,
    combatants: state.combatants.map((target) => {
      const travels = travelerIds.has(target.id);
      const swallower = swallowedBy(target);
      const released = travels && swallower && !travelerIds.has(swallower) ? clearGrapple(target) : target;
      const leavesHost = target.bloodDrain && travels !== travelerIds.has(target.bloodDrain.targetId);
      return travels || leavesHost ? { ...released, zoneId: travels ? zoneId : target.zoneId,
        ...(leavesHost && { bloodDrain: undefined }) } : target;
    }),
  };
  return updateHiding(updateGrapples(reconcileSpellConditions(moved)));
}

export function spellTeleportCompanions(state: CombatState, caster: Combatant, spell: Spell): Combatant[] {
  if (!spell.teleport?.companion || !state.layout) return [];
  return state.combatants.filter((candidate) => candidate.id !== caster.id && candidate.kind === caster.kind &&
    canTakeTurn(candidate) && combatantSize(candidate) <= combatantSize(caster) &&
    (encounterEffectDistance(state, caster, candidate) ?? Infinity) <= MELEE_REACH);
}

export function resolveSpellTeleport(state: CombatState, actor: Combatant, spell: Spell, zoneId: string, companionId?: string,
  rng: Rng = defaultRng, heroSave?: (target: Combatant, ability: Ability) => number,
) {
  if (!spell.teleport || currentCombatant(state)?.id !== actor.id) return null;
  const destination = spellAreaOrigins(state, actor, spell).find(({ id }) => id === zoneId);
  if (!destination) return null;
  const companion = companionId ? spellTeleportCompanions(state, actor, spell).find(({ id }) => id === companionId) : undefined;
  if (companionId && !companion) return null;
  const travelers = new Set(companion ? [actor.id, companion.id] : [actor.id]);
  if (antimagicAt(state, zoneId) || [actor, ...(companion ? [companion] : [])].some((entry) =>
    antimagicAt(state, entry.zoneId) || !forcecageEscape(state, entry, zoneId, heroSave?.(entry, "cha") ?? 0, rng))) {
    return { state, areaEvents: [], destination, companion, blocked: true };
  }
  // Teleportation uses no movement, and never drags someone or provokes an opportunity attack.
  const moved = teleportCombatants(state, travelers, zoneId);
  const hazards = applyMovementHazards(state, moved, 0, false, rng, heroSave);
  return { state: hazards.state, areaEvents: hazards.events, destination, companion };
}

/** Positions are indivisible in this model: everyone in a zone in radius is affected. */
export function spellAreaTargets(state: CombatState, originId: string, spell: Spell, slotLevel = spell.level): Combatant[] {
  const zonesInArea = new Set(spellAreaZoneIds(state, originId, spell, slotLevel));
  const casterId = spell.directionalArea ? currentCombatant(state)?.id : undefined;
  const source = currentCombatant(state);
  return state.combatants.filter((target) => target.id !== casterId && !swallowedBy(target) && isCombatTarget(target) && target.zoneId &&
     zonesInArea.has(target.zoneId) && !antimagicAt(state, target.zoneId) &&
     !sphereAround(state, target) && !globeBlocks(state, source?.zoneId, target.zoneId, spell.level));
}

export function spellAreaZoneIds(state: CombatState, originId: string, spell: Spell, slotLevel = spell.level): string[] {
  const { layout } = state;
  if (!layout) return [];
  if (spell.directionalArea) {
    const from = currentCombatant(state)?.zoneId;
    return from ? directionalAreaZoneIds(layout, from, originId, spell.directionalArea)
      .filter((zoneId) => Number.isFinite(encounterEffectDistance(state, { zoneId: from }, { zoneId }) ?? 0)) : [];
  }
  if (spell.areaShape?.kind === "wall" || spell.areaShape?.kind === "storm") return [originId];
  const radius = spell.areaRadiusFeet;
  if (!radius) return [];
  const effectRadius = radius + Math.max(0, slotLevel - spell.level) * (spell.areaEffect?.upcastRadiusFeet ?? spell.areaRadiusPerSlot ?? 0);
  const spreadsAroundCorners = ["fog_cloud", "darkness", "insect_plague", "cloudkill", "incendiary_cloud", "stinking_cloud", "meteor_swarm",
    "delayed_blast_fireball", "earthquake", "storm_of_vengeance"].includes(spell.key);
  return layout.zones.filter(({ id }) => zoneDistance(layout, originId, id, !spreadsAroundCorners) <= effectRadius &&
    (spell.areaEffect || Number.isFinite(encounterEffectDistance(state, { zoneId: originId }, { zoneId: id }) ?? 0))).map(({ id }) => id);
}

export function potionRecipients(state: CombatState, actor: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.kind === "pc" && !target.withdrawn && target.hp < target.maxHp &&
    target.life?.status !== "dead" && !healingBlocked(target) && !target.antimagicSuppressed &&
    (target.id === actor.id || (encounterEffectDistance(state, actor, target) ?? 0) <= MELEE_REACH));
}

export function stabilizationTargets(state: CombatState, actor: Combatant): Combatant[] {
  return state.combatants.filter((target) =>
    target.kind === "pc" && !target.withdrawn && isDying(target) &&
    (encounterEffectDistance(state, actor, target) ?? 0) <= MELEE_REACH,
  );
}

function combatDeathRoll(state: CombatState, actor: Combatant, rng: Rng) {
  const auraBonus = auraOfProtectionBonus(state, actor);
  const spellBonus = spellRollModifier(state, actor, rng) + Number(Boolean(activeWard(state, actor, "warding_bond")));
  const roll = deathSaveRoll(actor, rng, auraBonus + spellBonus,
    hasBeaconOfHope(actor) || Boolean(activeWard(state, actor, "holy_aura")));
  return { roll, auraBonus, spellBonus };
}

export function offerDeathSaveInspiration(state: CombatState, rng: Rng = defaultRng) {
  const actor = currentCombatant(state);
  if (!state.active || pendingCombatReaction(state) || actor?.kind !== "pc" || actor.withdrawn || !isDying(actor) ||
    !actor.inspiration || actor.inspiration.expiresRound <= state.round) return null;
  const saved = combatDeathRoll(state, actor, rng);
  return { state: { ...state, pendingReaction: { kind: "death-save-inspiration" as const, id: randomId(),
    attackerId: actor.id, targetId: actor.id, ...saved } },
    summary: `${actor.name} rolls ${saved.roll.total} on a death save. Choose whether to spend Bardic Inspiration.` };
}

export function resolveCombatDeathSave(state: CombatState, rng: Rng = defaultRng,
  advance = (next: CombatState) => advanceTurn(next, rng), spend?: boolean) {
  const actor = currentCombatant(state);
  if (actor?.kind !== "pc" || actor.withdrawn || !isDying(actor)) return null;
  const pending = pendingCombatReaction(state);
  if (pending && (pending.kind !== "death-save-inspiration" || pending.targetId !== actor.id || spend === undefined ||
    !actor.inspiration || actor.inspiration.expiresRound <= state.round)) return null;
  if (!pending && spend !== undefined) return null;
  const { roll, auraBonus, spellBonus } = pending ?? combatDeathRoll(state, actor, rng);
  const inspiration = spend && actor.inspiration ? rollDice(1, actor.inspiration.sides, 0, rng) : undefined;
  const save = applyDeathSaveRoll(actor, inspiration ? { ...roll, modifier: roll.modifier + inspiration.total,
    total: roll.total + inspiration.total } : roll);
  if (!save) return null;
  const target = withCombatantVitality(inspiration ? { ...actor, inspiration: undefined } : actor, save.target);
  const next = {
    ...state, pendingReaction: undefined,
    combatants: state.combatants.map((candidate) => candidate.id === actor.id ? target : candidate),
  };
  const advanced: TurnAdvanceResult = target.hp > 0 ? { state: next, outcome: "ongoing" } : advance(next);
  return { ...advanced, natural: save.natural, roll: save.roll, target, auraBonus, spellBonus, inspiration };
}

export function applyTimedEffect(
  target: Combatant, spell: NonNullable<Combatant["timedEffects"]>[number]["spell"], sourceId: string, expiresRound: number,
  endsAtTurnEnd?: true, armorClass?: number,
): Combatant {
  const remaining = (target.timedEffects ?? []).filter((effect) =>
    effect.spell !== spell || effect.sourceId !== sourceId || effect.endsAtTurnEnd !== endsAtTurnEnd);
  return { ...target, timedEffects: [...remaining, { spell, sourceId, expiresRound, ...(endsAtTurnEnd && { endsAtTurnEnd }),
    ...(armorClass !== undefined && { armorClass }) }] };
}

function expireTimedEffects(target: Combatant, sourceId: string, round: number, turnEnded = false): Combatant {
  const remaining = target.timedEffects?.filter((effect) =>
    effect.sourceId !== sourceId || effect.expiresRound > round || (effect.endsAtTurnEnd && !turnEnded));
  const ailments = turnEnded ? target.monsterAilments?.filter((effect) =>
    effect.sourceId !== sourceId || (effect.expiresRound ?? Infinity) - (effect.effect === "quasit_scare" ? 0 : 1) > round) : target.monsterAilments;
  const stuns = turnEnded ? target.kiStuns?.filter((effect) =>
    effect.sourceId !== sourceId || effect.expiresRound > round) : target.kiStuns;
  const blocks = turnEnded ? target.openHandBlocks?.filter((effect) =>
    effect.sourceId !== sourceId || effect.expiresRound > round) : target.openHandBlocks;
  const emptyBodyExpiresRound = !turnEnded && target.id === sourceId && (target.emptyBodyExpiresRound ?? Infinity) <= round
    ? undefined : target.emptyBodyExpiresRound;
  const endSense = turnEnded && target.id === sourceId && !!target.divineSenseEndsRound && target.divineSenseEndsRound <= round;
  const endNimbus = !turnEnded && target.id === sourceId && !!target.holyNimbusExpiresRound && target.holyNimbusExpiresRound <= round;
  if (remaining?.length === target.timedEffects?.length && ailments?.length === target.monsterAilments?.length &&
    blocks?.length === target.openHandBlocks?.length && stuns?.length === target.kiStuns?.length &&
    !endSense && !endNimbus && emptyBodyExpiresRound === target.emptyBodyExpiresRound) return target;
  const conditions = target.conditions.includes("blink ethereal") && !remaining?.some(({ spell }) => spell === "blink")
    ? target.conditions.filter((value) => value !== "blink ethereal") : target.conditions;
  return { ...target, conditions, timedEffects: remaining?.length ? remaining : undefined, monsterAilments: ailments?.length ? ailments : undefined,
    ...(endSense && { divineSenseEndsRound: undefined }), ...(endNimbus && { holyNimbusExpiresRound: undefined }),
    kiStuns: stuns?.length ? stuns : undefined, openHandBlocks: blocks?.length ? blocks : undefined, emptyBodyExpiresRound };
}

function beginTurn(state: CombatState, turnIndex: number, round = state.round, rng: Rng = defaultRng, events?: AreaEvent[]): CombatState {
  const actor = state.combatants[turnIndex];
  const expires = actor?.concentration && actor.concentration.spell !== "true_polymorph" && (actor.concentration.spell === "true_strike"
    ? actor.concentration.expiresRound < round : actor.concentration.expiresRound <= round);
  if (expires && actor.concentration?.spell === "wall_of_stone" && canConcentrate(actor)) {
    state = { ...state, spellAreas: state.spellAreas?.map((area) => area.concentrationId === actor.concentration?.id
      ? { ...area, permanent: true, concentrationId: undefined } : area) };
  }
  const expiresRage = actor?.rage && actor.rage.expiresRound <= round;
  const refreshedActor = expiresRage ? endRage(actor) : actor;
  const expiresShillelagh = actor?.shillelagh && actor.shillelagh.expiresRound <= round;
   const expiresSacred = actor?.sacredWeapon && actor.sacredWeapon.expiresRound <= round;
   const expiresFamiliarSenses = actor?.gaze?.familiar && actor.gaze.expiresRound <= round;
  const compulsion = actor?.concentration?.spell === "compulsion" && actor.concentration.directionZoneId ? actor.concentration : undefined;
  const refreshed = actor && (actor.reactionSpent || actor.readiedAttack || actor.readiedMove || actor.shielded || actor.reckless || actor.legendaryActionsSpent || actor.conditions.includes("dodging") ||
     expires || expiresRage || expiresShillelagh || expiresSacred || expiresFamiliarSenses || compulsion)
    ? state.combatants.map((candidate) =>
      candidate.id === actor.id
        ? {
          ...refreshedActor,
           reactionSpent: false,
            readiedAttack: undefined,
            readiedMove: undefined,
          ...(candidate.legendaryActionsSpent && { legendaryActionsSpent: undefined }),
          ...(candidate.shielded && { shielded: undefined }),
          ...(candidate.reckless && { reckless: undefined }),
           ...(expiresShillelagh && { shillelagh: undefined }),
            ...(expiresSacred && { sacredWeapon: undefined }),
            ...(expiresFamiliarSenses && { gaze: undefined }),
           ...(compulsion && { concentration: { ...compulsion, directionZoneId: undefined } }),
           conditions: refreshedActor.summoned?.mounted ? refreshedActor.conditions
             : refreshedActor.conditions.filter(condition => condition !== "dodging"),
          ...(expires && { concentration: undefined }),
        }
        : candidate)
    : state.combatants;
   const combatants = refreshed.map((entry) => {
       const refreshedMount = entry.summoned?.mounted && entry.summoned.casterId === actor?.id && entry.conditions.includes("dodging")
         ? { ...entry, conditions: entry.conditions.filter(condition => condition !== "dodging") } : entry;
       const candidate = refreshedMount.wildShape && !refreshedMount.wildShape.magic && refreshedMount.wildShape.expiresRound <= round
         ? revertWildShape(refreshedMount) : refreshedMount;
    const inspiration = candidate.inspiration && candidate.inspiration.expiresRound > round ? candidate.inspiration : undefined;
    const palmExpired = candidate.quiveringPalm && candidate.quiveringPalm.expiresRound <= round;
    const helpedBy = candidate.helpedBy?.filter((id) => id !== actor?.id);
    const expiresHelp = candidate.checkHelp && candidate.id === actor?.id;
    const poisonProtectionExpired = candidate.poisonProtectionExpiresRound !== undefined && candidate.poisonProtectionExpiresRound <= round;
    const deathWardExpired = candidate.deathWardExpiresRound !== undefined && candidate.deathWardExpiresRound <= round;
    const lightExpired = candidate.lightSpell && candidate.lightSpell.expiresRound <= round;
    const flameExpired = candidate.produceFlameExpiresRound !== undefined && candidate.produceFlameExpiresRound <= round;
    const illusionExpired = candidate.minorIllusion && candidate.minorIllusion.expiresRound <= round;
    const venomExpired = candidate.venom && candidate.venom.expiresRound <= round;
    const venomUnconscious = candidate.venom?.unconsciousUntilRound;
    const venomSleep = candidate.venom?.sleepUntilRound;
    const venomParalysis = candidate.venom?.paralyzedUntilRound;
    const venomWakes = (venomUnconscious !== undefined && venomUnconscious <= round) ||
      (venomSleep !== undefined && venomSleep <= round) || (venomParalysis !== undefined && venomParalysis <= round);
    const poisonEnds = candidate.repeatingPoison?.expiresRound !== undefined && candidate.repeatingPoison.expiresRound <= round;
    const turning = candidate.turnedUndead;
    const turningExpired = turning && (turning.expiresRound < round ||
      (turning.expiresRound === round && state.combatants.findIndex(({ id }) => id === turning.sourceId) <= turnIndex));
    const ailments = candidate.monsterAilments?.filter(({ expiresRound }) => expiresRound === undefined || expiresRound > round);
    const ailmentsExpired = ailments?.length !== candidate.monsterAilments?.length;
    if (!palmExpired && !poisonProtectionExpired && !deathWardExpired && !lightExpired && !flameExpired && !illusionExpired &&
       !venomExpired && !venomWakes && !poisonEnds && !turningExpired && !ailmentsExpired && inspiration === candidate.inspiration &&
      !expiresHelp && helpedBy?.length === candidate.helpedBy?.length) return candidate;
    return { ...candidate, inspiration, helpedBy: helpedBy?.length ? helpedBy : undefined,
      ...(expiresHelp && { checkHelp: undefined }),
      ...(palmExpired && { quiveringPalm: undefined }),
      ...(poisonProtectionExpired && { poisonProtectionExpiresRound: undefined }),
      ...(deathWardExpired && { deathWardExpiresRound: undefined }),
      ...(lightExpired && { lightSpell: undefined }),
      ...(illusionExpired && { minorIllusion: undefined }),
       ...(poisonEnds && { repeatingPoison: undefined }),
       ...(turningExpired && { turnedUndead: undefined }),
      ...(ailmentsExpired && { monsterAilments: ailments?.length ? ailments : undefined }),
      ...((venomExpired || venomWakes) && {
        venom: venomExpired ? undefined : { ...candidate.venom!,
          unconsciousUntilRound: venomUnconscious && venomUnconscious > round ? venomUnconscious : undefined,
          sleepUntilRound: venomSleep && venomSleep > round ? venomSleep : undefined,
          paralyzedUntilRound: venomParalysis && venomParalysis > round ? venomParalysis : undefined },
      }),
      ...(flameExpired && { produceFlameExpiresRound: undefined }) };
  });
   const withExpiry = actor ? combatants.map((target) => {
     const ready = expireTimedEffects(target, actor.id, round);
     if (expires && actor.concentration?.spell === "flesh_to_stone" && ready.spellConditions?.some((effect) =>
       effect.concentrationId === actor.concentration?.id && effect.condition === "petrified")) {
       return { ...ready, spellConditions: ready.spellConditions.map((effect) => effect.concentrationId === actor.concentration?.id
         ? { ...effect, concentrationId: undefined, progress: undefined, dc: undefined, saveModifier: undefined } : effect) };
     }
    return ready.id === actor.id && ready.conditions.includes("blink ethereal") ? {
      ...ready, conditions: ready.conditions.filter((condition) => condition !== "blink ethereal"),
    } : ready;
  }) : combatants;
  const ready = reconcileSpellConditions({ ...state, round, turnIndex, turn: newCombatTurn(), combatants: withExpiry }, true);
  let current = ready.combatants[turnIndex];
  if (current && combatConditions(current).includes("banished")) return ready;
  if (current && hasTimedCombatEffect(current, "regenerate")) {
    current = heal(current, 1);
    ready.combatants[turnIndex] = current;
  }
  if (current?.survivorHealing && current.hp > 0 && current.hp * 2 <= current.maxHp) {
    const recovered = heal(current, current.survivorHealing);
    const restored = recovered.hp - current.hp;
    if (restored > 0 && ready.turn) {
      ready.turn.survivorRestored = restored;
      current = recovered;
      ready.combatants[turnIndex] = recovered;
    }
  }
  const stats = current && monsterStats(current);
  const regeneration = stats?.regeneration ?? stats?.vampireRegeneration ?? stats?.livingRegeneration;
  if (regeneration && !current.conditions.includes("dead")) {
    const sunlight = stats?.vampireRegeneration && suffersSunlightSensitivity(ready, current);
    const suppressed = current.regenerationSuppressed;
    current = { ...current, regenerationSuppressed: undefined };
    if (sunlight) current = resolveCombatDamage(current, 20, false, rng, "radiant", ready).target;
    else if (!suppressed && (current.hp > 0 || stats?.regeneration)) current = heal(current, regeneration);
    if (current.hp === 0 && stats?.regeneration) current = killCombatant(current);
    ready.combatants = ready.combatants.map((actor, index) => index === turnIndex ? current : actor);
  }
  const nimbus = current && current.hp > 0 && !partySide(current) && !sphereAround(ready, current) &&
    nimbusSource(ready, current.zoneId);
  if (nimbus) {
    const hit = resolveCombatDamage(current, 10, false, rng, "radiant", ready);
    const name = current.hiding ? "A hidden foe" : current.name;
    events?.push({ spell: "holy_nimbus", sourceId: nimbus.id, targetId: current.id, name, damage: hit.damage,
      summary: `${name} takes ${hit.damage} radiant damage from Holy Nimbus.` });
    current = hit.target;
    ready.combatants = ready.combatants.map((entry, index) => index === turnIndex ? current :
      entry.id === nimbus.id && hit.damage > 0 ? breakSanctuary(entry) : entry);
    if (current.hp <= 0) return updateHiding(updateGrapples(reconcileSpellConditions(ready)));
  }
  const renewed = current?.heroism?.length ? {
    ...ready, combatants: ready.combatants.map((target) => target.id === current.id ? renewHeroism(target) : target),
  } : ready;
  const readyToAct = updateGrapples(renewed);
  const holder = current?.grapple && readyToAct.combatants.find(({ id }) => id === current.grapple?.sourceId);
  const grappleDamage = holder && readyToAct.combatants[turnIndex]?.grapple && monsterStats(holder)?.grappleDamage;
  const engulf = current && monsterStats(current)?.engulf;
  const swallow = current?.hp > 0 ? (wildShapeStats(current) ?? monsterStats(current))?.swallow : undefined;
  const poison = current?.repeatingPoison?.ongoingDamage;
  const aura = current && canTakeTurn(current) ? stats?.fireAura : undefined;
  if (!grappleDamage && !engulf && !swallow && !poison && !aura) return updateHiding(readyToAct);
  const auraDamage = aura ? rollExpression(aura.damage, rng).total : 0;
  const combatantsAfterDamage = readyToAct.combatants.map((target) => {
    let damaged = target;
    if (target.id === current.id) {
      if (grappleDamage) damaged = resolveCombatDamage(damaged, rollExpression(grappleDamage.damage, rng).total,
        false, rng, grappleDamage.type, readyToAct).target;
      if (poison) damaged = resolveCombatDamage(damaged, rollExpression(poison, rng).total, false, rng, "poison", readyToAct).target;
    }
    if (engulf && isEngulfedBy(target, current)) {
      damaged = resolveCombatDamage(damaged, rollExpression(engulf.ongoingDamage, rng).total, false, rng, "acid", readyToAct).target;
    }
    if (swallow && swallowedBy(target) === current.id) {
      const roll = rollExpression(swallow.ongoingDamage, rng);
      const hit = resolveCombatDamage(damaged, roll.total, false, rng, "acid", readyToAct);
      damaged = hit.target;
      const name = target.hiding ? "A hidden creature" : target.name;
      events?.push({ spell: "swallow", sourceId: current.id, targetId: target.id, name, damage: hit.damage,
        damageRoll: roll, summary: `${name} takes ${hit.damage} acid damage while swallowed.` });
    }
    if (aura && target.id !== current.id && isCombatTarget(target) &&
      (encounterEffectDistance(readyToAct, current, target) ?? MELEE_REACH) <= aura.radius) {
      damaged = resolveCombatDamage(damaged, auraDamage, false, rng, "fire", readyToAct).target;
    }
    return damaged;
  });
  return updateHiding(updateGrapples({ ...readyToAct,
    combatants: combatantsAfterDamage,
  }));
}

type TurnAdvanceResult = {
  state: CombatState;
  outcome: CombatOutcome;
  conditionSaves?: ConditionSave[];
  legendaryAttacks?: LegendaryAttackResult[];
  acidArrow?: AcidArrowAftermath;
  areaEvents?: AreaEvent[];
  reactionLog?: string;
};
type AdvanceEncounterTurn = (state: CombatState) => TurnAdvanceResult;

export function advanceTurn(
  state: CombatState, rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  if (!state.active || pendingCombatReaction(state) || state.turn?.pendingAttack || state.combatants.length === 0) {
    return { state, outcome: "ongoing" };
  }

  if (state.turn?.legendaryReadyResumeIndex !== undefined) {
    const queued = offerQueuedReady(state);
    if (pendingCombatReaction(queued)) return { state: queued, outcome: "ongoing" };
    const resumed = { ...queued, turn: { ...queued.turn!, legendaryReadyResumeIndex: undefined } };
    return finishTurnHandoff(resumed, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, state.turn.legendaryReadyResumeIndex);
  }

  state = reconcileDefensiveMagic(state, rng);
  const outcome = combatOutcome(state);
  if (outcome !== "ongoing") return { state: { ...state, active: false }, outcome };

  if (state.timeStop) {
    const caster = currentCombatant(state);
    if (state.timeStop.turns > 1 && caster?.id === state.timeStop.casterId && canTakeCombatAction(caster)) {
      return { state: { ...state, timeStop: { ...state.timeStop, turns: state.timeStop.turns - 1 },
        turn: newCombatTurn(), combatants: state.combatants.map((actor) => actor.id === caster.id
          ? { ...actor, reactionSpent: false, reckless: undefined, shielded: undefined,
            conditions: actor.conditions.filter((condition) => condition !== "dodging") } : actor) }, outcome };
    }
    state = { ...state, timeStop: undefined };
  }
  state = reconcileSpellConditions(state);
  const endingActor = currentCombatant(state);
  const pulse = battlefieldTurnPulse(state, endingActor, "end", rng, heroSaveModifier);
  return runClosingHazards(pulse.state, pulse.events, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

function runClosingHazards(state: CombatState, prior: AreaEvent[], rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: HeroSaveModifier, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
  resume?: HazardResume): TurnAdvanceResult {
  const closing = runHazards(state, currentCombatant(state)!, { trigger: "end" }, prior, rng, heroSaveModifier, offerDamage, resume);
  const events = [...prior, ...closing.events];
  state = closing.state.pendingReaction ? closing.state :
    offerDamageEvents(closing.state, [...previousHits(resume), ...events], offerDamage, { kind: "after-end-hazards" });
  if (pendingCombatReaction(state)) return { state, outcome: "ongoing", areaEvents: events };
  const end = finishEndHazards(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  const areaEvents = [...events, ...(end.areaEvents ?? [])];
  return { ...end, ...(areaEvents.length && { areaEvents }) };
}

function finishEndHazards(
  state: CombatState, rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  const afterHazards = combatOutcome(state);
  if (afterHazards !== "ongoing") return { state: { ...state, active: false }, outcome: afterHazards };
  const endingActor = currentCombatant(state);
  const hero = endingActor?.kind === "pc" ? offerDamage?.findHero?.(endingActor.id) : undefined;
  const grease = endingActor && resolveGreaseSave(state, endingActor, heroSaveModifier, rng, { trigger: "end" }, hero);
  if (grease?.pending) return { state: { ...state, pendingReaction: grease.pending }, outcome: "ongoing" };
   if (grease) state = resolveMountDisplacement(state,
     { ...state, combatants: state.combatants.map(actor => actor.id === grease.target.id ? grease.target : actor) }, rng, heroSaveModifier);
  const saves: ConditionSave[] = grease?.save ? [{ spell: "grease", targetId: grease.target.id, name: grease.target.name,
    save: grease.save, legendaryResistance: grease.legendaryResistance }] : [];
  return finishConditionSaves(resolveEndTurnConditionSaves(state, rng, hero), saves, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

function finishConditionSaves(end: ReturnType<typeof resolveEndTurnConditionSaves>, earlier: ConditionSave[],
  rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): TurnAdvanceResult {
  const conditionSaves = [...earlier, ...end.saves];
  const result = end.state.pendingReaction ? { state: end.state, outcome: "ongoing" as const }
    : resolveDelayedAcid(end.state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  return { ...result, ...(conditionSaves.length && { conditionSaves }) };
}

export function resumeEndTurnSave(
  state: CombatState, hero: Character, pending: Extract<PendingCombatReaction, { kind: "save" }>,
  roll: D20Result, rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  const { key, completed } = pending.endTurn!;
  const { natural, discarded, mode, total, modifier } = roll;
  const end = resolveEndTurnConditionSaves({ ...state, pendingReaction: undefined }, rng, hero,
    [...completed, { key, natural, discarded, mode, total, modifier, dc: pending.dc }]);
  return finishConditionSaves(end, [], rng, difficulty, heroSaveModifier, offerReaction, withUpdatedHero(offerDamage, hero));
}

function resolveDelayedAcid(
  state: CombatState, rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  const areaEvents: AreaEvent[] = [];
  let acidArrow: AcidArrowAftermath | undefined;
  let target = currentCombatant(state);
  while (target?.acidArrows?.length) {
    const [arrow, ...rest] = target.acidArrows;
    // Legacy backups did not record the source; retain their combined damage roll.
    const sourceId = typeof arrow === "number" ? undefined : arrow.sourceId;
    const dice = typeof arrow === "number" ? target.acidArrows.filter((entry) => typeof entry === "number") : [arrow.dice];
    const remaining = typeof arrow === "number" ? rest.filter((entry) => typeof entry !== "number") : rest;
    const rolls = dice.map((count) => rollDice(count, 4, 0, rng));
    const hit = resolveCombatDamage({ ...target, acidArrows: remaining.length ? remaining : undefined },
      rolls.reduce((sum, roll) => sum + roll.total, 0), false, rng, "acid", state, undefined, undefined, false, false, offerDamage?.findHero);
    const { target: wounded, pendingFocus, ...effects } = hit;
    const impact = { targetId: target.id, name: target.name, rolls, ...effects };
    state = reconcileSpellConditions({ ...state, combatants: state.combatants.map((actor) => actor.id === wounded.id ? wounded : actor) });
    if (sourceId) {
      areaEvents.push({ spell: "acid_arrow", sourceId, targetId: target.id, name: target.name, damageRoll: rolls[0], damage: hit.damage,
        summary: describeAcidArrow(impact) });
    } else acidArrow = impact;
    if (pendingFocus) {
      const hazard: HazardStep = { phase: { trigger: "acid" }, index: 0,
        focus: { concentrationId: wounded.concentration!.id, damage: hit.damage },
        hits: sourceId && sourceId !== target.id ? [{ sourceId, targetId: target.id }] : [] };
      state = { ...state, pendingReaction: { ...pendingFocus, monsterSave: undefined, hazard } };
    } else if (sourceId) state = offerDamage?.(state, sourceId, [impact], { kind: "delayed-acid" }) ?? state;
    if (pendingCombatReaction(state)) return { state, outcome: "ongoing", acidArrow, areaEvents };
    target = currentCombatant(state);
  }
  const end = finishEndTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  areaEvents.push(...(end.areaEvents ?? []));
  return { ...end, ...(acidArrow && { acidArrow }), ...(areaEvents.length && { areaEvents }) };
}

function finishEndTurn(
  state: CombatState, rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  const index = state.turnIndex;
  const round = state.round;
  let combatants = state.combatants;
  const actor = combatants[index];
  const events: AreaEvent[] = [];
  if (actor?.hydra && actor.hp > 0 && (actor.hydra.lostHeads || actor.hydra.fireSinceTurn)) {
    const heads = actor.hydra.fireSinceTurn ? 0 : actor.hydra.lostHeads * 2;
    const regrown = {
      ...heal(actor, heads * 10),
      hydra: { ...actor.hydra, heads: actor.hydra.heads + heads, lostHeads: 0, fireSinceTurn: false },
    };
    combatants = combatants.map((candidate) => candidate.id === actor.id ? regrown : candidate);
  }
  if (actor?.tookDamage || actor?.rage || actor?.surprised) {
    const keepRage = actor.rage?.persistent || actor.tookDamage || state.turn?.attackedHostile;
    combatants = combatants.map((candidate) => candidate.id === actor.id
      ? { ...(keepRage ? candidate : endRage(candidate)), tookDamage: undefined, surprised: undefined }
      : candidate);
  }
  const blink = combatants[index];
  if (blink && blink.hp > 0 && isCombatTarget(blink) && blink.timedEffects?.some(({ spell, expiresRound }) =>
     spell === "blink" && expiresRound > round) && rollDie(20, rng) >= 11 &&
     !sphereAround(state, blink) && forcecageEscape(state, blink, undefined, heroSaveModifier?.(blink, "cha") ?? 0, rng)) {
    combatants = combatants.map((candidate) => candidate.id === blink.id ? {
      ...candidate, conditions: [...candidate.conditions, "blink ethereal"], hiding: undefined,
    } : candidate);
    combatants = updateGrapples({ ...state, combatants }).combatants;
    events.push({ spell: "blink", targetId: blink.id, name: blink.name, summary: `${blink.name} blinks into the Ethereal Plane.` });
  }
  const expired = expireEndingTurn({ ...state, combatants }, index, round);
  const advanced = finishTurnHandoff(expired, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  return { ...advanced, ...(events.length && { areaEvents: [...events, ...(advanced.areaEvents ?? [])] }) };
}

function expireEndingTurn(state: CombatState, index: number, round: number): CombatState {
  const source = state.combatants[index];
  if (!source) return state;
  const combatants = state.combatants.map((target) => {
    let next = expireTimedEffects(target, source.id, round, true);
    if (target.intimidatingPresence) {
      const remaining = target.intimidatingPresence.filter(effect => {
        if (effect.resisted) return effect.expiresRound > round;
        const berserker = state.combatants.find(actor => actor.id === effect.sourceId);
        if (!berserker || berserker.withdrawn || (berserker.id === source.id && effect.expiresRound <= round)) return false;
        return target.id !== source.id || ((encounterSightDistance(state, target, berserker) ?? 0) <= 60 &&
          canSeeCombatant(state, target, berserker));
      });
      if (remaining.length !== target.intimidatingPresence.length) next = { ...next, intimidatingPresence: remaining.length ? remaining : undefined };
    }
    if (target.id === source.id) {
      if (source.gaze && source.gaze.expiresRound <= round) next = { ...next, gaze: undefined };
      if (source.concentration?.spell === "true_strike" && source.concentration.expiresRound <= round) {
        next = { ...next, concentration: undefined };
      }
      if (source.mockeryExpiresRound !== undefined && source.mockeryExpiresRound <= round) next = clearMockery(next);
    }
    const light = next.guidingLight;
    return light?.sourceId === source.id && light.expiresRound <= round ? clearGuidingLight(next) : next;
  });
  const difficultAreas = state.difficultAreas?.filter((area) => area.sourceId !== source.id || area.expiresRound > round);
  return { ...state, combatants, difficultAreas: difficultAreas?.length ? difficultAreas : undefined };
}

function finishTurnHandoff(
  state: CombatState, rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, resumeIndex = 0,
): TurnAdvanceResult {
  const outcome = combatOutcome(state);
  if (outcome !== "ongoing") return { state: { ...state, active: false }, outcome };
  const legendary = resolveLegendaryAttacks(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, resumeIndex);
  const events = legendary.attacks.length ? { legendaryAttacks: legendary.attacks } : {};
  if (pendingCombatReaction(legendary.state)) {
    return { state: legendary.state, outcome: "ongoing", ...events, reactionLog: legendary.reactionLog };
  }
  return { ...startNextTurn(legendary.state, rng, heroSaveModifier, offerDamage), ...events };
}

function startNextTurn(
  state: CombatState, rng: Rng, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerDamage?: DamageReactionOffer,
): TurnAdvanceResult {
  const outcome = combatOutcome(state);
  if (outcome !== "ongoing") return { state: { ...state, active: false }, outcome };
  let { turnIndex: index, round, combatants, difficultAreas } = state;
  for (let step = 0; step < state.combatants.length; step += 1) {
    if (step > 0) ({ combatants, difficultAreas } = expireEndingTurn({ ...state, combatants, difficultAreas }, index, round));
    index += 1;
    if (index >= state.combatants.length) {
      index = 0;
      round += 1;
    }
    const combatant = combatants[index];
    if (combatant && hasInitiative(combatant)) break;
    if (combatant) combatants = combatants.map((target) => expireTimedEffects(target, combatant.id, round));
    if (combatant?.shielded || combatant?.surprised) {
      combatants = combatants.map((candidate) =>
        candidate.id === combatant.id ? { ...candidate, shielded: undefined, reactionSpent: false, surprised: undefined } : candidate,
      );
    }
  }

  const returning = combatants[index]?.conditions.includes("blink ethereal") ? combatants[index] : undefined;
  const returns: AreaEvent[] = returning ? [{ spell: "blink", targetId: returning.id, name: returning.name,
    summary: `${returning.name} returns from the Ethereal Plane.` }] : [];
  let next = beginTurn({ ...state, combatants, difficultAreas: difficultAreas?.length ? difficultAreas : undefined }, index, round, rng, returns);
  const starter = currentCombatant(next);
  if (starter) next = driftSpellClouds(next, starter);
  const dawn = battlefieldTurnPulse(next, starter, "start", rng, heroSaveModifier);
  return runOpeningHazards(dawn.state, [...returns, ...dawn.events], rng, heroSaveModifier, offerDamage);
}

function runOpeningHazards(state: CombatState, prior: AreaEvent[], rng: Rng, heroSaveModifier?: HeroSaveModifier,
  offerDamage?: DamageReactionOffer, resume?: HazardResume): TurnAdvanceResult {
  const opening = runHazards(state, currentCombatant(state)!, { trigger: "start" }, prior, rng, heroSaveModifier, offerDamage, resume);
  let next = opening.state;
  if (next.pendingReaction) return { state: next, outcome: "ongoing", areaEvents: [...prior, ...opening.events] };
  const target = currentCombatant(next);
  const nightmare = target ? resolvePhantasmalKiller(next, target, rng) : { state: next, events: [] };
   const weirdTarget = currentCombatant(nightmare.state);
   const weird = weirdTarget ? resolvePhantasmalKiller(nightmare.state, weirdTarget, rng, "weird") : { state: nightmare.state, events: [] };
   const areaEvents = [...prior, ...opening.events, ...nightmare.events, ...weird.events];
   const beforeGust = currentCombatant(state);
   const readyQueue = beforeGust && opening.events.some(({ spell }) => spell === "gust_of_wind")
     ? readyMovementCandidates(state, weird.state, beforeGust) : [];
   const ready = readyQueue.length && weird.state.turn
     ? { ...weird.state, turn: { ...weird.state.turn, readyQueue } } : weird.state;
   next = offerDamageEvents(ready, [...previousHits(resume), ...areaEvents], offerDamage, { kind: "after-opening-hazards" });
   const opened = pendingCombatReaction(next) ? { state: next, outcome: "ongoing" as const } : finishOpeningTurn(next, rng);
   return { ...opened, ...(areaEvents.length && { areaEvents }) };
}

function finishOpeningTurn(state: CombatState, rng: Rng): TurnAdvanceResult {
  const controlled = currentCombatant(state);
  const next = updateHiding(controlled ? resolveControlTurn(state, controlled, rng) : state);
  const nextOutcome = combatOutcome(next);
  const displaced = new Set(next.turn?.readyQueue);
  const readyQueue = nextOutcome === "ongoing" && next.turn
    ? next.combatants.filter((actor) => displaced.has(actor.id) || canTriggerAutomaticReady(next, actor)).map(({ id }) => id) : [];
  return {
    state: nextOutcome !== "ongoing" ? { ...next, active: false }
      : next.turn && readyQueue.length ? offerQueuedReady({ ...next, turn: { ...next.turn, readyQueue } }) : next,
    outcome: nextOutcome,
  };
}

export function readiedAction(actor: Combatant) {
  if (actor.readiedAttack) return { kind: "ready-attack" as const, ...actor.readiedAttack };
  if (actor.readiedMove) return { kind: "ready-move" as const, ...actor.readiedMove };
  if (actor.concentration?.readiedTrigger) return {
    kind: "ready-spell" as const, trigger: actor.concentration.readiedTrigger,
    enemyTurnWithinFeet: actor.concentration.readiedEnemyTurnWithinFeet,
    enemyEntersWithinFeet: actor.concentration.readiedEnemyEntersWithinFeet,
    enemyCastsWithinFeet: actor.concentration.readiedEnemyCastsWithinFeet,
    enemyAttacksWithinFeet: actor.concentration.readiedEnemyAttacksWithinFeet,
  };
}

export function canTriggerAutomaticReady(state: CombatState, actor: Combatant, event: AutomaticReadyTrigger = true, sourceId?: string): boolean {
  const ready = readiedAction(actor);
  const distance = ready && automaticReadyTrigger(ready) === event && automaticReadyDistance(ready);
  const enemy = sourceId ? state.combatants.find(({ id }) => id === sourceId) : currentCombatant(state);
  if (!distance || !state.active || state.timeStop || !state.layout ||
    actor.kind !== "pc" || !actor.playerId || !canReact(actor) ||
    (ready?.kind === "ready-spell" && !canReleaseReadiedSpell(state, actor)) ||
    !enemy || enemy.monsterKind === "bystander" || partySide(enemy) === partySide(actor) ||
    !(event === true ? canTakeCombatAction(enemy) : canTakeTurn(enemy))) return false;
  const separation = event === true ? encounterEffectDistance(state, actor, enemy) : encounterDistance(state, actor, enemy);
  return (separation ?? Infinity) <= distance && canSeeCombatant(state, actor, enemy);
}

/** The queue belongs to a single combat event. */
export function offerQueuedReady(state: CombatState): CombatState {
  const turn = state.turn;
  if (!turn?.readyQueue || !state.active || pendingCombatReaction(state) || turn.pendingAttack) return state;
  const triggerSourceId = turn.readyQueueSourceId;
  for (const [index, id] of turn.readyQueue.entries()) {
    const actor = state.combatants.find((entry) => entry.id === id);
    const ready = actor && readiedAction(actor);
    if (!actor || !ready) continue;
    const automatic = automaticReadyTrigger(ready);
    if (!automatic || Boolean(turn.readyQueueFromSpell) !== (automatic === "enemy-finished-spell") ||
      Boolean(turn.readyQueueFromAttack) !== (automatic === "enemy-finished-attack") ||
      (turn.readyQueueFromMovement && automatic !== "enemy-entered-range") ||
      !canTriggerAutomaticReady(state, actor, automatic, triggerSourceId)) continue;
    const remaining = turn.readyQueue.slice(index + 1);
    return {
      ...state, turn: { ...turn, readyQueue: remaining.length ? remaining : undefined,
        readyQueueFromMovement: remaining.length ? turn.readyQueueFromMovement : undefined,
        readyQueueFromSpell: remaining.length ? turn.readyQueueFromSpell : undefined,
        readyQueueFromAttack: remaining.length ? turn.readyQueueFromAttack : undefined,
        readyQueueSourceId: remaining.length ? triggerSourceId : undefined },
      pendingReaction: { id: randomId(), kind: ready.kind, targetId: id, automatic, triggerSourceId },
    };
  }
  return { ...state, turn: { ...turn, readyQueue: undefined, readyQueueFromMovement: undefined,
    readyQueueFromSpell: undefined, readyQueueFromAttack: undefined, readyQueueSourceId: undefined } };
}

function readyMovementCandidates(before: CombatState, state: CombatState, previousEnemy: Combatant): string[] {
  const movedEnemy = state.combatants.find(({ id }) => id === previousEnemy.id);
  if (!movedEnemy?.zoneId || previousEnemy.zoneId === movedEnemy.zoneId || partySide(movedEnemy)) return [];
  return state.combatants.filter((actor) => {
    const distance = readiedAction(actor)?.enemyEntersWithinFeet;
    const previousObserver = distance && before.combatants.find(({ id }) => id === actor.id);
    return previousObserver && distance && (encounterDistance(before, previousObserver, previousEnemy) ?? 0) > distance &&
      canTriggerAutomaticReady(state, actor, "enemy-entered-range", movedEnemy.id);
  }).map(({ id }) => id);
}

export function offerReadyAfterMovement(before: CombatState, state: CombatState, previousEnemy: Combatant): CombatState {
  const readyQueue = state.turn ? readyMovementCandidates(before, state, previousEnemy) : [];
  return state.turn && readyQueue.length ? offerQueuedReady({
    ...state, turn: { ...state.turn, readyQueue, readyQueueFromMovement: true, readyQueueSourceId: previousEnemy.id },
  }) : state;
}

function firstEligibleIndex(combatants: Combatant[], start: number): number {
  if (combatants.length === 0) return 0;
  for (let step = 0; step < combatants.length; step += 1) {
    const index = (start + step) % combatants.length;
    const combatant = combatants[index];
    if (combatant && hasInitiative(combatant)) return index;
  }
  return Math.min(start, combatants.length - 1);
}

export interface CombatRemovalResult {
  state: CombatState;
  outcome: CombatOutcome;
  removed: Combatant | null;
}

/**
 * Removes a combatant from an encounter without disturbing the rest of the
 * initiative order. If the current turn disappears, the next living combatant
 * inherits it; the round only advances when initiative wraps normally.
 */
export function removeCombatant(
  state: CombatState,
  combatantId: string,
): CombatRemovalResult {
  const index = state.combatants.findIndex(
    (combatant) => combatant.id === combatantId,
  );
  if (index < 0) return { state, outcome: "ongoing", removed: null };

  const removed = state.combatants[index] ?? null;
  const difficultAreas = state.difficultAreas?.filter((area) => area.sourceId !== combatantId);
  const spellAreas = state.spellAreas?.filter(({ sourceId, spell, permanent }) => sourceId !== combatantId ||
    permanent || spell === "delayed_blast_fireball" || spell === "reverse_gravity").map((area) => ({
      ...area, exemptIds: area.exemptIds?.filter((id) => id !== combatantId),
      anchorIds: area.anchorIds?.filter((id) => id !== combatantId),
      lightningIds: area.lightningIds?.filter((id) => id !== combatantId),
    }));
  const wasCurrent = state.active && index === state.turnIndex;
  const combatants = state.combatants.filter(
    (combatant) => combatant.id !== combatantId,
  ).map((combatant) => {
    const expired = expireTimedEffects(combatant, combatantId, Infinity, true);
    const remaining = expired.guidingLight?.sourceId === combatantId ? clearGuidingLight(expired) : expired;
    const grapple = swallowedBy(remaining) === combatantId ? expelSwallowed(remaining)
      : remaining.grapple?.sourceId === combatantId ? clearGrapple(remaining) : remaining;
    const helpers = grapple.helpedBy?.filter((id) => id !== combatantId);
    const supported = helpers?.length === grapple.helpedBy?.length ? grapple
      : { ...grapple, helpedBy: helpers?.length ? helpers : undefined };
    const illusion = supported.minorIllusion;
    const revealed = revealCombatant({
      ...supported,
      ...((supported.checkHelp?.targetId === combatantId ||
        (supported.checkHelp?.check.kind === "medicine" && supported.checkHelp.check.patientId === combatantId)) &&
        { checkHelp: undefined }),
       ...(supported.bloodDrain?.targetId === combatantId && { bloodDrain: undefined }),
       ...(supported.turnedUndead?.sourceId === combatantId && { turnedUndead: undefined }),
       ...(supported.possession?.targetId === combatantId && { possession: undefined }),
       ...(supported.possessedBy === combatantId && { possessedBy: undefined }),
        ...(supported.possessionImmunity?.includes(combatantId) && {
          possessionImmunity: supported.possessionImmunity.filter(id => id !== combatantId),
          possessionImmunityExpiry: supported.possessionImmunityExpiry?.filter(entry => entry.heroId !== combatantId),
       }),
      ...(supported.lightSpell?.targetId === combatantId && { lightSpell: undefined }),
      ...(illusion?.discernedBy.includes(combatantId) && {
        minorIllusion: { ...illusion, discernedBy: illusion.discernedBy.filter((id) => id !== combatantId) },
      }),
    }, combatantId);
    const concentration = revealed.concentration;
    if (concentration?.hand?.targetId === combatantId) return { ...revealed,
      concentration: { ...concentration, hand: { ...concentration.hand, mode: undefined, targetId: undefined } } };
    if (concentration?.sustained?.resistedIds?.includes(combatantId)) {
      return { ...revealed, concentration: { ...concentration, sustained: { ...concentration.sustained,
        resistedIds: concentration.sustained.resistedIds.filter((id) => id !== combatantId) } } };
    }
    return concentration?.targetId === combatantId && !["heroism", "bless", "bane", "hold_person", "hold_monster", "invisibility", "fly",
      "faerie_fire", "hypnotic_pattern", "beacon_of_hope", "compulsion"].includes(concentration.spell)
      ? { ...revealed, concentration: undefined } : revealed;
  });

  if (!state.active) {
    return { state: { ...state, combatants, difficultAreas, spellAreas }, outcome: "ongoing", removed };
  }

  const next = reconcileSpellConditions({ ...state, combatants, difficultAreas, spellAreas,
    timeStop: state.timeStop?.casterId === combatantId ? undefined : state.timeStop });
  const pending = pendingCombatReaction(state);
  if (pending && (pending.targetId === combatantId || ("attackerId" in pending && pending.attackerId === combatantId) ||
    ("triggerSourceId" in pending && pending.triggerSourceId === combatantId) ||
    (wasCurrent && "automatic" in pending && pending.automatic))) {
    next.pendingShield = undefined;
    next.pendingReaction = undefined;
  }
  if (next.turn?.opportunityPassed?.includes(combatantId)) {
    next.turn = { ...next.turn, opportunityPassed: next.turn.opportunityPassed.filter((id) => id !== combatantId) };
  }
  if (next.turn?.readyQueue && (next.turn.readyQueueSourceId === combatantId || next.turn.readyQueue.includes(combatantId))) {
    const readyQueue = next.turn.readyQueueSourceId === combatantId ? [] : next.turn.readyQueue.filter((id) => id !== combatantId);
    next.turn = { ...next.turn, readyQueue: readyQueue.length ? readyQueue : undefined,
      readyQueueFromMovement: readyQueue.length ? next.turn.readyQueueFromMovement : undefined,
      readyQueueFromSpell: readyQueue.length ? next.turn.readyQueueFromSpell : undefined,
      readyQueueFromAttack: readyQueue.length ? next.turn.readyQueueFromAttack : undefined,
      readyQueueSourceId: readyQueue.length ? next.turn.readyQueueSourceId : undefined };
  }
  if (next.turn?.legendaryReadyResumeIndex !== undefined && index < next.turn.legendaryReadyResumeIndex) {
    next.turn = { ...next.turn, legendaryReadyResumeIndex: next.turn.legendaryReadyResumeIndex - 1 };
  }
  if (next.turn?.readyDeparture?.attackerId === combatantId) {
    next.turn = { ...next.turn, readyDeparture: undefined };
  }
  if (next.turn?.pounceTargetId === combatantId) {
    next.turn = { ...next.turn, pounceTargetId: undefined };
  }
  if (next.turn?.monsterFollowUpTargetId === combatantId) {
    next.turn = { ...next.turn, monsterFollowUpTargetId: undefined };
  }
  if (next.turn?.monsterPreviousTargetId === combatantId) {
    next.turn = { ...next.turn, monsterPreviousTargetId: undefined };
  }
  const outcome = combatOutcome(next);
  if (outcome !== "ongoing") {
    return {
      state: { ...next, active: false },
      outcome,
      removed,
    };
  }

  let start = state.turnIndex;
  if (wasCurrent) start = index;
  else if (index < state.turnIndex) start = state.turnIndex - 1;
  if (start >= combatants.length) start = 0;

  const turnIndex = firstEligibleIndex(next.combatants, start);
  return {
    state: combatants[turnIndex]?.id === currentCombatant(state)?.id
       ? offerQueuedReady({ ...next, turnIndex, turn: next.turn ?? combatTurn(state) })
      : beginTurn(next, turnIndex),
    outcome: "ongoing",
    removed,
  };
}

export interface MonsterTurnAction {
  deflection?: { roll: ReturnType<typeof rollDice>; caught: boolean };
  monsterId: string;
  monsterName: string;
  targetId: string;
  targetName: string;
  attack: ReturnType<typeof rollAttack>;
  damage: number;
  absorbed?: number;
  relentlessRage?: ReturnType<typeof savingThrow>;
  poison?: { save: ReturnType<typeof savingThrow>; roll: ReturnType<typeof rollExpression>; damage: number };
  venom?: { save: ReturnType<typeof savingThrow>; rounds: number; unconscious: boolean; sharedSave?: true };
  ailment?: { save: ReturnType<typeof savingThrow>; condition?: MonsterAilment["condition"] };
  slaying?: { save: ReturnType<typeof savingThrow> | null; killed: boolean; warded: boolean };
  surpriseAttack?: true;
  sneakAttack?: true;
  extraDamage?: { type: DamageType; roll: ReturnType<typeof rollAttackDamage>; damage: number };
  grapple?: { escapeDc: number; restrained: boolean };
  targetHp: number;
  targetMaxHp: number;
  downed: boolean;
  concentration?: ConcentrationCheck;
  knockdown?: { dc: number; save: ReturnType<typeof savingThrow> | null };
}

export type AcidArrowAftermath = DamageEffects & { targetId: string; name: string; rolls: Roll[]; damage: number };

export function describeAcidArrow({ name, damage }: AcidArrowAftermath): string {
  return `${name} takes ${damage} lingering acid damage from Acid Arrow.`;
}

export interface MonsterTurnResult {
  opportunityAttacks?: OpportunityAttack[];
  counterspell?: { check?: ReturnType<typeof spellInterruptionCheck>; interrupted: boolean };
  updatedCountercaster?: Character;
  acidArrow?: AcidArrowAftermath;
  areaEvents?: AreaEvent[];
  illusionInspection?: { illusionId: string; check: D20Result | null; dc: number; success: boolean };
  conditionSaves?: ConditionSave[];
  legendaryAttacks?: LegendaryAttackResult[];
  teleport?: { monsterId: string; zoneId: string; destination: string; distance: number };
  state: CombatState;
  outcome: CombatOutcome;
  action: MonsterTurnAction | null;
  search?: { observerId: string; roll: D20Result; foundIds: string[] };
  hide?: { monsterId: string; roll: D20Result; hiddenFrom: string[] };
  spell?: DamageEffects & {
    monsterId: string;
    targetId: string;
    spell: Spell["key"];
    slotLevel: number;
    targetHp: number;
    condition?: SpellCondition["condition"];
    save?: ReturnType<typeof savingThrow> | null;
    damageRoll?: ReturnType<typeof spellDamageRoll>;
    healing?: ReturnType<typeof spellHealingRoll>;
    damage?: number;
    attack?: ReturnType<typeof rollAttack>;
    originId?: string;
    targets?: NonNullable<ReturnType<typeof resolveSpellArea>>["results"];
    damageParts?: NonNullable<ReturnType<typeof resolveSpellArea>>["damageParts"];
    darts?: number;
    dartRolls?: { targetId: string; name: string; roll: Roll; blocked: boolean }[];
    killed?: boolean;
    disintegrated?: boolean;
  };
  escape?: { monsterId: string; check: D20Result; opposition: D20Result; success: boolean; inspiration?: Roll };
  recharge?: { monsterId: string; ability: string; roll: ReturnType<typeof rollExpression>; recharged: boolean };
  breath?: {
    monsterId: string;
    ability: string;
    dc: number;
    damageRoll?: ReturnType<typeof rollExpression>;
    targets: {
      targetId: string;
      name: string;
      save: ReturnType<typeof savingThrow> | null;
      damage: number;
      damageRoll?: ReturnType<typeof rollExpression>;
      condition?: MonsterAilment["condition"];
      pushedFeet?: number;
      hp: number;
      concentration?: ConcentrationCheck;
      fortitude?: ReturnType<typeof savingThrow>;
      relentlessRage?: ReturnType<typeof savingThrow>;
    }[];
  };
  log: string | null;
}

interface LegendaryAttackResult {
  action: MonsterTurnAction;
  log: string;
}

function eligibleLegendaryAttack(state: CombatState, monster: Combatant, target: Combatant) {
  const stats = monsterStats(monster);
  const legendary = stats?.legendaryAttack;
  if (!stats || !legendary || monster.wildShape?.magic || !canTakeCombatAction(monster) || monster.surprised ||
      (monster.legendaryActionsSpent ?? 0) >= legendary.uses ||
      (encounterEffectDistance(state, monster, target) ?? MELEE_REACH) > legendary.weapon.meleeReach ||
      !monsterKnowsTarget(state, monster, target) || !canUseMonsterAttack(state, monster, target, legendary.weapon)) return;
  return { stats, weapon: legendary.weapon };
}

function resolveLegendaryAttacks(
  state: CombatState, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, resumeIndex = 0,
) {
  const attacks: LegendaryAttackResult[] = [];
  const ending = currentCombatant(state);
  if (ending?.kind !== "pc" || !canTakeTurn(ending)) return { state, attacks };
  let next = state;
  for (let index = resumeIndex; index < next.combatants.length; index++) {
    const monster = next.combatants[index];
    const target = currentCombatant(next);
    if (!target || !canTakeTurn(target)) break;
    const selected = eligibleLegendaryAttack(next, monster, target);
    if (!selected) continue;
    const { stats, weapon } = selected;
    const ward = sanctuaryDefense(next, monster, target, rng);
     if (ward && !ward.success) {
      next = { ...next, combatants: next.combatants.map((actor) => actor.id === monster.id
        ? { ...breakSanctuary(actor), legendaryActionsSpent: (actor.legendaryActionsSpent ?? 0) + 1 } : actor) };
      continue;
    }
    const protection = offerProtection(next, { attackerId: monster.id, victimId: target.id, legendaryAttack: true }, offerDamage?.findHero);
    if (protection) return { state: protection.state, attacks, reactionLog: protection.log ?? undefined };
    const rolled = rollD20(weapon.attackBonus + spellRollModifier(next, monster, rng), monsterAttackMode(next, monster, stats, target), rng);
    const image = mirrorImageTarget(next, monster, target, rng) ?? null;
    const pending = !image && offerOffTurnAttackChoices(next, monster, target, weapon, rolled, { legendaryAttack: true },
      rng, offerReaction, offerDamage);
    if (pending) return { state: pending.state, attacks, reactionLog: pending.log ?? undefined };
    const hit = finishLegendaryAttack(next, monster, target, weapon, rolled, rng, difficulty, heroSaveModifier, offerDamage, false, image);
    next = offerReadyAfterOffTurnAttack(hit.state, monster.id, { legendaryReadyResumeIndex: index + 1 });
    attacks.push(hit.result);
    if (pendingCombatReaction(next)) break;
  }
  return { state: next, attacks };
}

function offerReadyAfterOffTurnAttack(state: CombatState, attackerId: string,
  resume: { legendaryReadyResumeIndex: number } | { readyDeparture: NonNullable<CombatTurn["readyDeparture"]> },
): CombatState {
  if (!state.turn || pendingCombatReaction(state) || combatOutcome(state) !== "ongoing") return state;
  const readyQueue = state.combatants.filter((actor) =>
    canTriggerAutomaticReady(state, actor, "enemy-finished-attack", attackerId)).map(({ id }) => id);
  if (!readyQueue.length) return state;
  return offerQueuedReady({ ...state, turn: { ...state.turn, readyQueue, readyQueueFromAttack: true,
    readyQueueSourceId: attackerId, ...resume } });
}

function finishLegendaryAttack(
  state: CombatState, monster: Combatant, target: Combatant, weapon: MonsterMeleeAttack, rolled: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
   offerDamage?: DamageReactionOffer, uncannyDodge = false, image: Combatant["mirrorImage"] | null = null,
   cuttingDamage?: CuttingDamage,
 ) {
  const { action, summary, wounded, attacker, pendingFocus } = applyMonsterAttack(state, monster, weapon, target, rolled, rng,
     difficulty, uncannyDodge, heroSaveModifier, image, undefined, undefined, offerDamage?.findHero, cuttingDamage);
   const hitState = { ...state, combatants: state.combatants.map((candidate) => candidate.id === target.id ? wounded
     : candidate.id === monster.id ? clearMockery(revealCombatant({
        ...attacker, legendaryActionsSpent: (candidate.legendaryActionsSpent ?? 0) + 1,
     })) : candidate) };
   const next = updateHiding(updateGrapples(resolveMountDisplacement(state, hitState, rng, heroSaveModifier)));
  return {
     state: holdFocus(next, pendingFocus, "legendary", !image) ??
       offerDamage?.(next, monster.id, [{ ...action, attackTarget: image ? undefined : true }], { kind: "after-legendary-attack" }) ?? next,
    result: { action, log: `${monster.name} uses its legendary ${weapon.meleeName} attack against ${target.name}: ${summary}` },
  };
}

const MELEE_REACH = 5;
export const SHIELD_AC_BONUS = 5;
export type AttackReactionOffer = (target: Combatant) => PendingAttackReaction["kind"] | "subtle-shield" | boolean | undefined;
type CounterspellOffer = (hero: Combatant) => boolean;

const stopsDodging = new Set([...incapacitatingConditions, "grappled", "restrained"]);
const failsPhysicalSaves = new Set(["paralyzed", "petrified", "stunned", "unconscious"]);

export function canConcentrate(actor: Combatant): boolean {
  const onlyMazed = actor.spellConditions?.some(({ spell }) => spell === "maze") &&
    !actor.spellConditions.some(({ spell, condition }) => spell !== "maze" && condition === "banished");
  return !actor.possessedBy && canTakeTurn(actor) && !combatConditions(actor).some((condition) =>
    incapacitatingConditions.has(condition) && !(condition === "banished" && onlyMazed));
}

export function auraOfProtectionBonus(state: CombatState | null | undefined, target: Combatant | null): number {
  if (!state?.active || target?.kind !== "pc" || target.withdrawn) return 0;
  let bonus = 0;
  for (const source of state.combatants) {
    const aura = source.protectionAura;
    if (aura && aura.bonus > bonus && inPaladinAura(state, source, target)) bonus = aura.bonus;
  }
  return bonus;
}

export function canTakeCombatAction(actor: Combatant): boolean {
  return !actor.surprised && !actor.turnedUndead && !actor.conditions.includes("blink ethereal") &&
     !hasTimedCombatEffect(actor, "haste") && !combatConditions(actor).includes("banished") && canConcentrate(actor);
}

export function canReact(actor: Combatant): boolean {
  return !actor.possession && canTakeCombatAction(actor) && !actor.reactionSpent && !actor.openHandBlocks?.length && !combatConditions(actor).some((condition) =>
    condition === "slowed" || condition === "confused");
}

export function canRageThroughSurprise(state: CombatState, actor: Combatant, character: Character): boolean {
  return state.round === 1 && actor.surprised === true && !actor.rage &&
    canTakeCombatAction({ ...actor, surprised: false }) && hasFeralInstinct(character) &&
    (character.supplies?.rageSpent ?? 0) < rageUses(character.level);
}

export function resolveSurprisedTurn(
  state: CombatState, rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): MonsterTurnResult | null {
  const current = currentCombatant(state);
  if (!current?.surprised || pendingCombatReaction(state) || state.turn?.pendingAttack || isDying(current)) return null;
  const advanced = advanceTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  return { ...advanced, action: null, log: [`${current.name} is surprised and cannot act this turn.`, advanced.reactionLog].filter(Boolean).join(" ") };
}

export function isConcentratingOn(actor: Combatant, spell: CombatConcentration["spell"]): boolean {
  return actor.concentration?.spell === spell && !actor.concentration.readiedTrigger && canConcentrate(actor);
}

export function spellRollModifier(state: CombatState | null | undefined, actor: Combatant | null, rng: Rng = defaultRng): number {
  const effects = actor?.spellConditions;
  if (!state?.active || !effects?.length || antimagicAt(state, actor?.zoneId)) return 0;
  const affected = (spell: "bless" | "bane") => effects.some((effect) => effect.spell === spell &&
    state.combatants.some((source) => source.id === effect.sourceId && source.concentration?.id === effect.concentrationId &&
      isConcentratingOn(source, spell)));
  return (affected("bless") ? rollDie(4, rng) : 0) - (affected("bane") ? rollDie(4, rng) : 0);
}

export function combatSavingThrow(
  state: CombatState | null | undefined, target: Combatant | null, options: Parameters<typeof savingThrow>[0] & { ability?: Ability },
) {
  const slow = options.ability === "dex" && target && combatConditions(target).includes("slowed") ? 2 : 0;
  const bond = state && target && activeWard(state, target, "warding_bond") ? 1 : 0;
  const aura = state && target && activeWard(state, target, "holy_aura");
  const mode = aura ? options.mode === "disadvantage" ? "normal" : "advantage" : options.mode;
  return savingThrow({ ...options, mode, modifier: options.modifier + spellRollModifier(state, target, options.rng) - slow + bond });
}

export function hasConcentrationWard(state: CombatState, target: Combatant, spell: CombatConcentration["spell"]): boolean {
  return state.active && !antimagicAt(state, target.zoneId) &&
    state.combatants.some(source => isConcentratingOn(source, spell) && (source.concentration?.targetId === target.id ||
      (shareableSteedWard(spell) && source.concentration?.sharedWithSteed && source.concentration.targetId === source.id &&
        target.summoned?.spell === "find_steed" && target.summoned.casterId === source.id)));
}

export function shareableSteedWard(spell: string) {
  return spell === "divine_favor" || spell === "shield_of_faith" || spell === "protection_from_evil_and_good";
}

export function combatArmorClass(state: CombatState, target: Combatant, attacker?: Combatant): number {
  const warded = hasConcentrationWard(state, target, "shield_of_faith");
  const barkskin = hasConcentrationWard(state, target, "barkskin");
  const suppressed = antimagicAt(state, target.zoneId);
   const mageArmor = suppressed ? undefined : target.timedEffects?.find(({ spell }) => spell === "mage_armor");
   const armor = mageArmor && target.wildShape ? 13 + (wildShapeAbilityModifier(target, "dex") ?? 0) : mageArmor?.armorClass ?? 0;
  const base = target.conditions.includes("prone") ? monsterStats(target)?.proneAc ?? target.ac : target.ac;
  const cover = attacker ? Math.max(encounterCoverBonus(state, attacker, target), handCover(state, target, attacker) ? 2 : 0) : 0;
  const conditions = combatConditions(target);
  const ac = Math.max(base, armor) + (warded ? 2 : 0) + (target.shielded && !suppressed ? SHIELD_AC_BONUS : 0) + cover +
     (conditions.includes("hasted") ? 2 : 0) - (conditions.includes("slowed") ? 2 : 0) + Number(Boolean(activeWard(state, target, "warding_bond")));
  return Math.max(ac, barkskin ? 16 : 0);
}

export type ConcentrationCheck = {
  spell: CombatConcentration["spell"];
  save: ReturnType<typeof savingThrow> | null;
  ended: boolean;
};

const rageResistance: ReadonlySet<DamageType> = new Set(["bludgeoning", "piercing", "slashing"]);

/** Award once per resolved attack or spell, never for a creature already at zero. */
export function darkOnesBlessing(before: CombatState, after: CombatState, hero: Character) {
  if (hero.className !== "warlock" || !hero.supplies?.fiendPatron) return after;
  const source = after.combatants.find(({ id }) => id === hero.id);
  if (!source || source.wildShape || source.hp <= 0 || !after.combatants.some((victim) =>
    victim.hp === 0 && !partySide(victim) && before.combatants.some(({ id, hp }) => id === victim.id && hp > 0))) return after;
  const amount = Math.max(1, hero.level + abilityModifier(hero.abilities.cha));
  return { ...after, combatants: after.combatants.map((actor) => actor === source ? grantTemporaryHp(actor, { amount, fiend: true }) : actor) };
}

function damageAfterResistance(target: Combatant, amount: number, damageType?: DamageType, state?: CombatState, nonmagicalWeapon?: boolean) {
  if (state && sphereAround(state, target)) return 0;
  const bound = state && activeWard(state, target, "warding_bond");
  const suppressed = antimagicAt(state, target.zoneId);
  const monster = monsterStats(target);
  const petrified = combatConditions(target).includes("petrified");
  const emptyBodyResistance = target.emptyBodyExpiresRound !== undefined && damageType !== "force";
  let damage = amount;
  if (damageType) {
    if (damageType === "psychic" && hasTimedCombatEffect(target, "mind_blank")) return 0;
    if (damageType === "thunder" && isSilenced(state, target)) return 0;
    if (monster?.damageImmunities?.includes(damageType) || (damageType === "poison" && (petrified || hasPoisonImmunity(target))) ||
      (nonmagicalWeapon && monster?.nonmagicalWeaponImmunity && rageResistance.has(damageType))) return 0;
    const protectedFromPoison = !suppressed && damageType === "poison" && target.poisonProtectionExpiresRound !== undefined &&
      target.poisonProtectionExpiresRound > (state?.round ?? 0);
    const protectedFromEnergy = !suppressed && state?.combatants.some((caster) =>
      caster.concentration?.targetId === target.id && caster.concentration.energyType === damageType &&
      isConcentratingOn(caster, "protection_from_energy"));
    const fireShield = !suppressed && target.timedEffects?.some((effect) => effect.spell === "fire_shield" &&
      effect.shieldResistance === damageType && effect.expiresRound >= (state?.round ?? 0));
    const fiend = !target.wildShape && target.fiendResistance === damageType && nonmagicalWeapon !== false;
    if (fiend || (damageType === "fire" && submerged(state, target)) || bound || petrified || emptyBodyResistance || protectedFromPoison || protectedFromEnergy || fireShield || (target.rage && rageResistance.has(damageType)) ||
        monster?.damageResistances?.includes(damageType) || (!target.wildShape && lineageResists(target.lineage, damageType)) ||
      (nonmagicalWeapon && state && rageResistance.has(damageType) && hasConcentrationWard(state, target, "stoneskin")) ||
      (nonmagicalWeapon && monster?.nonmagicalWeaponResistance &&
        (monster.nonmagicalResistanceTypes?.includes(damageType) ?? rageResistance.has(damageType)))) {
      damage = Math.floor(damage / 2);
    }
  } else if (bound || petrified || emptyBodyResistance) damage = Math.floor(damage / 2);
  if ((damageType && (monster?.damageVulnerabilities?.includes(damageType) ||
    target.vulnerabilities?.some(({ type }) => type === damageType || type === "all"))) ||
    target.spellConditions?.some(({ disease }) => disease === "flesh rot")) damage *= 2;
  return damage;
}

/** Resolve the damage and its concentration check together at the point of impact. */
export function resolveCombatDamage(
  target: Combatant, amount: number, critical = false, rng: Rng = defaultRng, damageType?: DamageType, state?: CombatState, nonmagicalWeapon?: boolean,
  extraDamage?: DamagePart | DamagePart[],
  mirrored = false, uncannyDodge = false, focusHero?: DamageReactionOffer["findHero"] | "defer",
) {
  if (mirrored) return applyCombatImpact(target, amount, false, rng, false, false, { state, mirrored });
  const focus = focusHero === "defer" ? { deferFocus: true } : { focusHero };
  const healing = damageAbsorption(target, damageType, amount);
  const extraParts = Array.isArray(extraDamage) ? extraDamage : extraDamage ? [extraDamage] : [];
  if (extraParts.length) {
    const baseDamage = healing ? 0 : damageAfterResistance(target, amount, damageType, state, nonmagicalWeapon);
    let total = baseDamage;
    let paralyticDamage = 0;
    let restored = healing;
    let radiant = damageType === "radiant" && baseDamage > 0;
    let fireDamage = damageType === "fire" && baseDamage > 0;
    let suppress = stopsRegeneration(target, damageType, baseDamage);
    for (const part of extraParts) {
      const absorbed = damageAbsorption(target, part.type, part.amount);
      const dealt = absorbed ? 0 : damageAfterResistance(target, part.amount, part.type, state);
      total += dealt;
      if (part.paralyticPoison) paralyticDamage += dealt;
      restored += absorbed;
      radiant ||= part.type === "radiant" && dealt > 0;
      fireDamage ||= part.type === "fire" && dealt > 0;
      suppress ||= stopsRegeneration(target, part.type, dealt);
    }
    const impact = applyCombatImpact(target, uncannyDodge ? Math.floor(total / 2) : total, critical, rng, radiant, suppress,
      { state, healing: restored, fireDamage, ...focus });
    if (!state || !paralyticDamage) return impact;
    const nonPoison = total - paralyticDamage;
    const poisonDroppedTarget = (uncannyDodge ? Math.floor(nonPoison / 2) : nonPoison) < hitPointsBeforeDrop(target);
    return { ...impact, target: applyParalyticBite(state, target, impact.target, poisonDroppedTarget) };
  }
  if (healing) return applyCombatImpact(target, 0, critical, rng, false, false, { healing });
  const resisted = damageAfterResistance(target, amount, damageType, state, nonmagicalWeapon);
  const damage = uncannyDodge ? Math.floor(resisted / 2) : resisted;
  return applyCombatImpact(target, damage, critical, rng, damageType === "radiant", stopsRegeneration(target, damageType, damage),
    { state, fireDamage: damageType === "fire" && damage > 0, ...focus });
}

export function resolveHarm(state: CombatState, target: Combatant, amount: number, failed: boolean, rng: Rng = defaultRng, deferFocus = false) {
  const damage = Math.min(damageAfterResistance(target, amount, "necrotic", state),
    Math.max(0, target.hp - 1) + (target.hp > 0 ? target.temporaryHp?.amount ?? 0 : 0));
  const hit = applyCombatImpact(target, damage, false, rng, false, false, { state, deferFocus });
  const previous = target.harmReduction?.amount ?? 0;
  const reduction = failed && !target.purityOfBody && !target.divineHealth ? Math.min(target.maxHp + previous - 1, damage) : 0;
  if (reduction <= 0 || reduction < previous) return hit;
  const maxHp = target.maxHp + previous - reduction;
  return { ...hit, target: { ...hit.target, maxHp, hp: Math.min(maxHp, hit.target.hp),
    harmReduction: { amount: reduction, expiresRound: state.round + 600 } } };
}

export function retaliateFireShield(state: CombatState, defender: Combatant, attacker: Combatant, rng: Rng = defaultRng) {
  const shield = defender.timedEffects?.find(({ spell, expiresRound }) => spell === "fire_shield" && expiresRound >= state.round);
  if (!shield?.shieldResistance || (encounterEffectDistance(state, attacker, defender) ?? MELEE_REACH) > MELEE_REACH) return;
  const type = shield.shieldResistance === "fire" ? "cold" : "fire";
  const roll = rollDice(2, 8, 0, rng);
  const hit = resolveCombatDamage(attacker, roll.total, false, rng, type, state);
  return { attacker: hit.target, summary: ` Fire Shield deals ${hit.damage} ${type} damage to ${attacker.name}.` };
}

export function huntersMarkRounds(slotLevel: number): number {
  return slotLevel >= 5 ? 14400 : slotLevel >= 3 ? 4800 : 600;
}

export function huntersMarkTargets(state: CombatState, actor: Combatant): Combatant[] {
  if (!isConcentratingOn(actor, "hunters_mark") || actor.huntersMarkTurnId === combatTurn(state).id ||
    !state.combatants.some(({ id, hp }) => id === actor.concentration?.targetId && hp === 0)) return [];
  return state.combatants.filter((target) => target.id !== actor.id && target.hp > 0 &&
    !combatTargetBlocker(state, actor, target, SPELLS.hunters_mark) && (encounterEffectDistance(state, actor, target) ?? 0) <= 90);
}

function stopsRegeneration(target: Combatant, type: DamageType | undefined, damage: number): boolean {
  return damage > 0 && (monsterStats(target)?.vampireRegeneration ? type === "radiant" : type === "acid" || type === "fire");
}

function damageAbsorption(target: Combatant, type: DamageType | undefined, amount: number): number {
  if (target.hp <= 0) return 0;
  const stats = monsterStats(target);
  return (type === "lightning" && stats?.lightningAbsorption) || (type === "acid" && stats?.acidAbsorption) ||
    (type === "fire" && stats?.fireAbsorption) ? amount : 0;
}

function focusCheck(state: CombatState | undefined, actor: Combatant, damage: number) {
  const focus = actor.concentration!;
  return { ability: "con" as const, reason: `Concentration: ${SPELLS[focus.spell].name}`,
    modifier: focus.saveModifier + auraOfProtectionBonus(state, actor),
    dc: Math.max(10, Math.floor(damage / 2)), mode: combatSaveMode(actor, "con") };
}

type DamagePart = { amount: number; type: DamageType; paralyticPoison?: true };

function hitPointsBeforeDrop(actor: Combatant) {
  return actor.hp + (actor.temporaryHp?.amount ?? 0) + (actor.wildShape?.normalHp ?? 0);
}

function applyParalyticBite(state: CombatState, before: Combatant, after: Combatant, qualifyingDamage: boolean) {
  if (!qualifyingDamage || after.kind !== "pc" || after.hp !== 0 || before.hp <= 0 || hasPoisonImmunity(after)) return after;
  const until = state.round + 600;
  const stable = withCombatantVitality(after, { ...after, life: { status: "stable" } });
  return { ...stable, venom: {
    ...after.venom, expiresRound: Math.max(after.venom?.expiresRound ?? 0, until), paralyzedUntilRound: until,
  } };
}

export function attackCantripHit(target: Combatant, spell: Spell["key"], casterId: string, round: number) {
  if ((!target.hp && target.kind === "monster") || lifeAtZero(target)?.status === "dead") return { target, summary: "" };
  if (spell === "shocking_grasp") {
    return { target: { ...target, reactionSpent: true }, summary: " Reactions are blocked until the start of the target's turn." };
  }
  if (spell === "ray_of_frost") {
    return { target: applyTimedEffect(target, spell, casterId, round + 1),
      summary: " Speed is reduced by 10 ft until the start of the caster's next turn." };
  }
  if (spell === "chill_touch") {
    const undead = monsterStats(target)?.creatureType === "undead";
    const noHealing = applyTimedEffect(target, spell, casterId, round + 1);
    return { target: undead ? applyTimedEffect(noHealing, spell, casterId, round + 1, true) : noHealing,
      summary: " The target cannot regain HP until the start of the caster's next turn." +
        (undead ? " It also has disadvantage on attacks against the caster through the end of that turn." : "") };
  }
  return { target, summary: "" };
}

function applyCombatImpact(target: Combatant, damage: number, critical: boolean, rng: Rng, radiant: boolean,
  suppressRegeneration: boolean, options: { healing?: number; state?: CombatState; fireDamage?: boolean; mirrored?: boolean;
    focusHero?: DamageReactionOffer["findHero"]; focusSourceId?: string; deferFocus?: boolean } = {}):
  DamageEffects & { target: Combatant; damage: number; pendingFocus?: SavePrompt } {
  const monster = monsterStats(target);
  const survival = damageWithSurvival(target, damage, critical, rng, options.state);
  let impactTarget = survival.target;
  const bond = !options.mirrored && damage > 0 && options.state && activeWard(options.state, target, "warding_bond");
  if (bond) impactTarget = { ...impactTarget, bondDamage: [...(target.bondDamage ?? []), { sourceId: bond.sourceId, amount: damage }] };
  if (monster?.hydraHeads && damage > 0 && impactTarget.hp > 0) {
    const turnId = options.state ? combatTurn(options.state).id : undefined;
    const previous = target.hydra;
    const previousDamage = turnId && previous?.damageTurnId === turnId ? previous.damageThisTurn : 0;
    const nextDamage = previousDamage + damage;
    const lost = previousDamage < 25 && nextDamage >= 25 ? 1 : 0;
    const heads = (previous?.heads ?? monster.hydraHeads) - lost;
    impactTarget = {
      ...impactTarget, hydra: { heads, lostHeads: (previous?.lostHeads ?? 0) + lost, damageThisTurn: nextDamage,
        damageTurnId: turnId, fireSinceTurn: Boolean(previous?.fireSinceTurn || options.fireDamage) },
    };
    if (heads === 0) impactTarget = killCombatant(impactTarget);
  }
  let awakened = damage > 0 ? wakeCreature(impactTarget, true) : impactTarget;
  const arena = options.state;
  if (damage > 0 && awakened.hp > 0 && arena && !monster?.conditionImmunities?.includes("stunned") &&
    awakened.spellConditions?.some(({ disease }) => disease === "slimy doom")) {
    const index = arena.combatants.findIndex(({ id }) => id === awakened.id);
    const stunUntilRound = arena.round + Number(index <= arena.turnIndex);
    awakened = { ...awakened, concentration: undefined, spellConditions: awakened.spellConditions.map((effect) =>
      effect.disease === "slimy doom" ? { ...effect, stunUntilRound } : effect) };
  }
  if (damage > 0 && awakened.hp > 0 && options.state && awakened.spellConditions?.some(({ spell }) => spell === "hideous_laughter")) {
    const state = options.state;
    const spellConditions = awakened.spellConditions.filter((effect) => {
      if (effect.spell !== "hideous_laughter" || effect.dc === undefined || effect.saveModifier === undefined) return true;
      const save = combatSavingThrow(state, awakened, { dc: effect.dc, modifier: effect.saveModifier + auraOfProtectionBonus(state, awakened),
        mode: "advantage", rng, lucky: hasHalflingLuck(awakened.lineage) });
      const resisted = useLegendaryResistance(awakened, save);
      awakened = resisted.target;
      return !resisted.success;
    });
    awakened = { ...awakened, spellConditions: spellConditions.length ? spellConditions : undefined };
  }
  const damaged = suppressRegeneration && (monster?.regeneration || monster?.vampireRegeneration)
    ? { ...awakened, regenerationSuppressed: true as const } : awakened;
  const healed = options.healing ? heal(damaged, options.healing) : damaged;
  const restored = healed.hp - damaged.hp;
  const absorbed = Math.max(0, (target.temporaryHp?.amount ?? 0) - (damaged.temporaryHp?.amount ?? 0));
  const impact = {
    damage, ...(absorbed > 0 && { absorbed }), ...(restored > 0 && { restored }),
    ...(target.deathWardExpiresRound !== undefined && damaged.deathWardExpiresRound === undefined && { deathWard: true }),
    ...(target.wildShape && !damaged.wildShape && { wildShapeEnded: true }),
    ...(!target.relentlessEnduranceSpent && damaged.relentlessEnduranceSpent && { relentlessEndurance: true as const }),
     ...(survival.relentlessRage && { relentlessRage: survival.relentlessRage }),
     ...(survival.relentless && { relentless: true as const }),
  };
  if (monster?.undeadFortitude && target.hp > 0 && damaged.hp === 0 && !critical && !radiant) {
    const fortitude = combatSavingThrow(options.state, target, { modifier: monster.saves?.con ?? 0, dc: 5 + damage, rng });
    return { target: fortitude.success
      ? { ...target, hp: 1, turnedUndead: undefined, ...(target.temporaryHp && { temporaryHp: damaged.temporaryHp }) }
      : damaged,
      ...impact, fortitude };
  }
  if (monster?.relentless && !target.relentlessSpent && target.hp > 0 && damaged.hp === 0 && damage <= monster.relentless) {
    return { target: { ...damaged, hp: 1, relentlessSpent: true, conditions: damaged.conditions.filter((condition) => condition !== "dead") },
      ...impact, relentless: true };
  }
  const wounded = damage > 0 && target.kind === "pc" && target.hp > 0 && damaged !== target
    ? { ...healed, tookDamage: true } : healed;
  if (!target.concentration || damage <= 0 || wounded === target) return { target: wounded, ...impact };

  let save: ReturnType<typeof savingThrow> | null = null;
  if (wounded.concentration && canConcentrate(wounded)) {
    if (options.deferFocus && wounded.kind === "pc") return { target: wounded, ...impact };
    const check = focusCheck(options.state, wounded, damage);
    const hero = wounded.kind === "pc" && options.focusHero?.(wounded.id);
    const sourceId = options.focusSourceId ?? (options.state && currentCombatant(options.state)?.id);
    if (hero && options.state && sourceId) {
      const result = beginEffectSave(options.state, wounded, hero, check, { monsterSave: {
        kind: "concentration", sourceId, concentrationId: wounded.concentration.id, damage, next: "spell",
      } }, rng);
      if (result.pending) return { target: wounded, ...impact, pendingFocus: result.pending };
      save = result.roll;
    } else save = combatSavingThrow(options.state, wounded, { ...check, rng, lucky: hasHalflingLuck(wounded.lineage) });
  }
  const ended = !save?.success;
  const concentration: ConcentrationCheck = { spell: target.concentration.spell, save, ended };
  return { target: ended ? { ...wounded, concentration: undefined } : wounded, ...impact, concentration };
}

export function describeConcentration(name: string, check?: ConcentrationCheck): string {
  if (!check) return "";
  const spell = SPELLS[check.spell].name;
  const roll = check.save ? ` (Constitution ${check.save.total} vs DC ${check.save.dc})` : "";
  return ` ${name} ${check.ended ? "loses" : "maintains"} concentration on ${spell}${roll}.`;
}

export interface DamageEffects {
  absorbed?: number;
  restored?: number;
  deathWard?: boolean;
  wildShapeEnded?: boolean;
  concentration?: ConcentrationCheck;
  fortitude?: ReturnType<typeof savingThrow>;
  relentless?: true;
  relentlessEndurance?: true;
  relentlessRage?: ReturnType<typeof savingThrow>;
}

export function useLegendaryResistance(target: Combatant, save: ReturnType<typeof savingThrow> | null, worthwhile = true) {
  const remaining = (monsterStats(target)?.legendaryResistance ?? 0) - (target.legendaryResistanceSpent ?? 0);
  if (!worthwhile || save?.success || remaining <= 0) return { target, save, success: Boolean(save?.success), legendaryResistance: false };
  return {
    target: { ...target, legendaryResistanceSpent: (target.legendaryResistanceSpent ?? 0) + 1 },
    save: save && { ...save, success: true }, success: true, legendaryResistance: true,
  };
}

export function openHandPushes(state: CombatState, source: Combatant, target: Combatant) {
  const distance = encounterEffectDistance(state, source, target);
  const options: { zoneId: string; feet: number; steps: { zoneId: string; feet: number }[] }[] = [];
  if (!target.zoneId || distance == null || !Number.isFinite(distance)) return options;
  const queue = [{ zoneId: target.zoneId, feet: 0, steps: [] as { zoneId: string; feet: number }[] }];
  for (const current of queue) {
    for (const path of clearPathsFrom(state, current.zoneId)) {
      const feet = current.feet + path.feet;
      if (path.fly || feet > 15 || queue.some(({ zoneId }) => zoneId === path.zoneId) ||
        encounterEffectDistance(state, source, { ...target, zoneId: path.zoneId }) !== distance + feet) continue;
      const option = { zoneId: path.zoneId, feet, steps: [...current.steps, path] };
      options.push(option);
      queue.push(option);
    }
  }
  return options;
}

export function resolveOpenHand(state: CombatState, source: Combatant, target: Combatant, choice: OpenHandTechnique,
  dc: number, modifier: (actor: Combatant, ability: Ability) => number, rng: Rng = defaultRng) {
  const replace = (updated: Combatant) => ({ ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? updated : actor) });
  if (target.hp <= 0) return { state, summary: "" };
  if (choice === "deny-reactions") {
    const blocks = target.openHandBlocks?.filter(({ sourceId }) => sourceId !== source.id) ?? [];
    return { state: replace({ ...target, openHandBlocks: [...blocks, { sourceId: source.id, expiresRound: state.round + 1 }] }),
      summary: `${target.name} cannot react until the end of ${source.name}'s next turn.` };
  }
  const push = typeof choice === "object" ? openHandPushes(state, source, target).find(({ zoneId }) => zoneId === choice.pushTo) : undefined;
  if (choice !== "prone" && !push) return { state, summary: "No clear path for the push." };
  if (!push && (monsterStats(target)?.conditionImmunities?.includes("prone") || combatConditions(target).includes("prone"))) {
    return { state, summary: `${target.name} cannot be knocked prone again.` };
  }
  const ability = push ? "str" : "dex";
  const roll = automaticallyFailsCombatSave(target, ability) ? null : combatSavingThrow(state, target, {
    ability, modifier: modifier(target, ability) + auraOfProtectionBonus(state, target), dc, rng,
    mode: combatSaveMode(target, ability, push ? undefined : "prone"), lucky: hasHalflingLuck(target.lineage),
  });
  const { target: victim, save, success, legendaryResistance } = useLegendaryResistance(target, roll);
  if (success) return { state: replace(victim), save, legendaryResistance, summary: `${target.name} resists Open Hand Technique.` };
  if (!push) return { state: resolveMountDisplacement(state, replace({ ...victim, conditions: [...victim.conditions, "prone"] }), rng, modifier), save,
    summary: `${target.name} falls prone.` };
  let next = state;
  let feet = 0;
  const events: AreaEvent[] = [];
  for (const step of push.steps) {
    const current = next.combatants.find(({ id }) => id === target.id);
    if (!current || !isCombatTarget(current)) break;
    const moved = { ...current, zoneId: step.zoneId, bloodDrain: undefined };
    const hazards = applyMovementHazards(next, { ...next, combatants: next.combatants.map(a => a.id === target.id ? moved : a) },
      step.feet, false, rng, modifier);
    next = updateHiding(updateGrapples(reconcileSpellConditions(hazards.state)));
    events.push(...hazards.events);
    feet += step.feet;
    if (next.combatants.find(({ id }) => id === target.id)?.zoneId !== step.zoneId) break;
  }
  return { state: offerReadyAfterMovement(state, next, target), save, events,
    summary: `${target.name} is pushed ${feet} feet. ${events.map((event) => event.summary).join(" ")}`.trim() };
}

export function intimidationTargets(state: CombatState, source: Combatant) {
  if (state.timeStop || source.wildShape) return [];
  return state.combatants.flatMap<{ target: Combatant; extend: boolean }>(target => {
    if (partySide(target) === partySide(source) || !canTakeTurn(target) || !canTargetCombatant(state, source, target)) return [];
    const prior = target.intimidatingPresence?.find(effect => effect.sourceId === source.id);
    if (prior && !prior.resisted) return prior.expiresRound === state.round ? [{ target, extend: true }] : [];
    if ((prior && prior.expiresRound > state.round) || !canSeeCombatant(state, source, target) ||
      (encounterSightDistance(state, source, target) ?? 0) > 30 || combatConditions(target).includes("unconscious")) return [];
     const hears = !isSilenced(state, source) && canHearInCombat(state, target);
    return hears || canSeeCombatant(state, target, source) ? [{ target, extend: false }] : [];
  });
}

export function resolveIntimidatingPresence(state: CombatState, hero: Character, targetId: string, extend: boolean, rng: Rng = defaultRng) {
  const source = currentCombatant(state);
  if (!source || source.id !== hero.id || !isBerserker(hero, 10) || !canTakeCombatAction(source) || pendingCombatReaction(state)) {
    return { ok: false as const, error: "Intimidating Presence requires a level 10 Berserker on their turn." };
  }
  const option = intimidationTargets(state, source).find(entry => entry.target.id === targetId && entry.extend === extend);
  if (!option) return { ok: false as const, error: "Choose a visible enemy within 30 feet who can see or hear you, or extend an active effect." };
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const { target } = option;
  const stats = monsterStats(target);
  const immune = !extend && (stats?.conditionImmunities?.includes("frightened") || hasFearImmunity(target, state));
  const dc = 8 + hero.proficiencyBonus + abilityModifier(hero.abilities.cha);
  const rolled = extend || immune ? null : combatSavingThrow(state, target, { ability: "wis", dc, rng,
    modifier: (stats?.saves?.wis ?? 0) + auraOfProtectionBonus(state, target),
    mode: combatSaveMode(target, "wis", undefined, false, "frightened") });
  const { target: updated, save, legendaryResistance } = useLegendaryResistance(target, rolled, Boolean(rolled));
  const effects = target.intimidatingPresence?.filter(effect => effect.sourceId !== source.id) ?? [];
  if (!immune) effects.push({ sourceId: source.id, resisted: Boolean(save?.success), expiresRound: state.round + (save?.success ? 14400 : 1) });
  const combatants = state.combatants.map(actor => actor.id === target.id ?
    { ...updated, intimidatingPresence: effects.length ? effects : undefined } : actor);
  return { ok: true as const, state: { ...state, turn: spent.turn, combatants }, target, save, legendaryResistance, immune };
}

export function resolveQuiveringPalm(state: CombatState, hero: Character, id: string, dismiss: boolean,
  heroSave: (actor: Combatant, ability: Ability) => number, rng: Rng = defaultRng) {
  const source = currentCombatant(state);
  const mark = source?.quiveringPalm;
  if (!source || source.id !== hero.id || !isOpenHand(hero, 17) || !mark || mark.id !== id || mark.expiresRound <= state.round) {
    return { ok: false as const, error: "That Quivering Palm is no longer active." };
  }
  const cleared = { ...source, quiveringPalm: undefined };
  if (dismiss) return { ok: true as const, dismissed: true as const,
    state: { ...state, combatants: state.combatants.map((actor) => actor.id === source.id ? cleared : actor) } };
  const target = state.combatants.find((actor) => actor.id === mark.targetId);
  if (!target || target.hp <= 0 || target.id === source.id || !isCombatTarget(target) || state.timeStop) {
    return { ok: false as const, error: "Quivering Palm needs a living target on the same plane in this encounter." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const dc = 8 + hero.proficiencyBonus + abilityModifier(hero.abilities.wis);
  const modifier = target.kind === "pc" ? heroSave(target, "con") : monsterStats(target)?.saves?.con ?? 0;
  const rolled = combatSavingThrow(state, target, { ability: "con", dc, rng, modifier: modifier + auraOfProtectionBonus(state, target),
    mode: combatSaveMode(target, "con"), lucky: hasHalflingLuck(target.lineage) });
  const resisted = useLegendaryResistance(target, rolled);
  const damageRoll = resisted.success ? rollDice(10, 10, 0, rng) : undefined;
  const impact = damageRoll && resolveCombatDamage(resisted.target, damageRoll.total, false, rng, "necrotic", state);
  // Failure reduces HP directly. It isn't damage and doesn't consume temporary HP or trigger damage reactions.
  const affected = impact?.target ?? dropToZero(target);
  const next = { ...state, turn: spent.turn, combatants: state.combatants.map((actor) =>
    actor.id === source.id ? breakSanctuary(cleared) : actor.id === target.id ? affected : actor) };
  return { ok: true as const, dismissed: false as const, state: updateGrapples(reconcileSpellConditions(next)),
    target, dc, save: resisted.save, legendaryResistance: resisted.legendaryResistance, damageRoll, impact };
}

function dropToZero(target: Combatant): Combatant {
  if (target.wildShape) return revertWildShape(target);
  if (target.kind === "pc") {
    const reduced = damageHero(target, target.hp);
    return withCombatantVitality({ ...reduced, concentration: reduced.hp ? reduced.concentration : undefined }, reduced);
  }
  const down = monsterStats(target)?.regeneration ? "unconscious" : "dead";
  return { ...target, hp: 0, concentration: undefined, conditions: [...new Set([...target.conditions, down])] };
}

export function resolveStunningStrike(
  state: CombatState, source: Combatant, target: Combatant, dc: number, modifier: number, rng: Rng = defaultRng,
) {
  const immune = Boolean(monsterStats(target)?.conditionImmunities?.includes("stunned"));
  if (immune || target.hp <= 0) return { target, immune, save: null, stunned: false, legendaryResistance: false };
  const rolled = combatSavingThrow(state, target, { modifier: modifier + auraOfProtectionBonus(state, target), dc, mode: combatSaveMode(target, "con"), rng,
    lucky: hasHalflingLuck(target.lineage) });
  const resisted = useLegendaryResistance(target, rolled);
  if (resisted.success) return { ...resisted, immune, stunned: false };

  const sourceIndex = state.combatants.findIndex(({ id }) => id === source.id);
  const expiresRound = state.round + Number(sourceIndex <= state.turnIndex);
  const stuns = target.kiStuns?.filter(({ sourceId }) => sourceId !== source.id) ?? [];
  return { ...resisted, immune, stunned: true,
    target: { ...target, concentration: undefined, kiStuns: [...stuns, { sourceId: source.id, expiresRound }] } };
}

export function describeDamageEffects(name: string, effects: DamageEffects, enemy = false): string {
  const { fortitude } = effects;
  const absorption = effects.restored ? ` ${name} regains ${effects.restored} HP by absorbing the damage.` : "";
  if (enemy) {
    const concentration = effects.concentration ? ` ${name} ${effects.concentration.ended ? "loses" : "maintains"} concentration.` : "";
    const resilience = fortitude?.success || effects.deathWard || effects.relentless ? ` ${name} stays on its feet.` : "";
    return `${concentration}${resilience}${absorption}`;
  }
  const shielded = effects.absorbed ? ` ${effects.absorbed} damage was absorbed by temporary hit points.` : "";
  const reverted = effects.wildShapeEnded ? ` ${name} reverts from Wild Shape.` : "";
  const warded = effects.deathWard ? ` Death Ward leaves ${name} at 1 HP and ends.` : "";
  const endurance = effects.relentlessEndurance ? ` Relentless Endurance leaves ${name} at 1 HP.` : "";
  const rage = effects.relentlessRage;
  const survival = rage ? ` ${name} ${rage.success ? "stays at 1 HP" : "falls to 0 HP"} after Relentless Rage (Constitution ${rage.total} vs DC ${rage.dc}).` : "";
  const concentration = `${shielded}${warded}${endurance}${survival}${reverted}${describeConcentration(name, effects.concentration)}${absorption}`;
  if (!fortitude) return concentration + (effects.relentless ? ` ${name} stays at 1 HP after Relentless.` : "");
  const outcome = fortitude.success ? "stays at 1 HP" : "falls";
  return `${concentration} ${name} ${outcome} after Undead Fortitude (Constitution ${fortitude.total} vs DC ${fortitude.dc}).`;
}

export function resolveSpellBurst(
  state: CombatState,
  caster: Character,
  spell: Spell,
  originId: string,
  castLevel: number,
  saveModifier: (target: Combatant, ability: Ability) => number,
  rng: Rng = defaultRng,
  upcastDamageType?: DamageType,
  placement?: AreaPlacement,
) {
  const actor = currentCombatant(state);
  const dc = spellSaveDC(caster);
  if (!state.active || actor?.id !== caster.id || dc === null) return null;
  return resolveSpellArea(state, actor, spell, originId, caster.level, castLevel, dc, saveModifier, rng, upcastDamageType, undefined, placement);
}

export function resolveHpPoolSpell(
  state: CombatState, caster: Combatant, spell: Spell, originId: string, castLevel: number, rng: Rng = defaultRng,
) {
  const pool = spell.hpPool;
  if (!pool || !spellAreaOrigins(state, caster, spell).some(({ id }) => id === originId)) return null;
  const roll = rollDice(pool.count + pool.upcast * Math.max(0, castLevel - spell.level), pool.sides, 0, rng);
  const eligible = spellAreaTargets(state, originId, spell).filter((target) => {
    const stats = monsterStats(target);
    const conditions = combatConditions(target);
    if (target.hp <= 0 || conditions.includes("unconscious")) return false;
    if (pool.condition === "blinded") {
      return !conditions.includes("blinded") && !stats?.blindBeyondBlindsight && !stats?.shrieker &&
        !stats?.conditionImmunities?.includes("blinded");
    }
    return !hasCharmImmunity(target, state) && !hasFeyAncestry(target.lineage) && !target.elf && stats?.creatureType !== "undead" &&
      !stats?.conditionImmunities?.some((condition) => condition === "charmed" || condition === "unconscious");
  }).sort((left, right) => left.hp - right.hp);
  let remaining = roll.total;
  const updates = new Map<string, Combatant>();
  for (const target of eligible) {
    if (remaining < target.hp) break;
    remaining -= target.hp;
    updates.set(target.id, applySpellCondition(target, {
      sourceId: caster.id, spell: pool.condition === "unconscious" ? "sleep" : "color_spray",
      condition: pool.condition, expiresRound: state.round + pool.rounds,
    }));
  }
  const next = { ...state, combatants: state.combatants.map((target) => updates.get(target.id) ?? target) };
  return { state: updateGrapples(reconcileSpellConditions(next)), roll,
    targets: [...updates.values()].map(({ id, name, hp }) => ({ targetId: id, name, hp, condition: pool.condition })) };
}

function addSpellArea(
  state: CombatState, caster: Combatant, spell: Spell, slotLevel: number, originId: string, concentrationId?: string, dc?: number,
  guardians?: Pick<SpellArea, "exemptIds" | "guardianDamageType">, placement?: AreaPlacement,
): CombatState {
  const effect = spell.areaEffect!;
  const zoneIds = spell.areaShape?.kind === "wall" ? [originId, ...(placement?.additionalZones ?? [])] : spellAreaZoneIds(state, originId, spell, slotLevel);
  const area = { spell: effect.spell, sourceId: caster.id, originId, zoneIds, slotLevel, concentrationId,
    ...(spellAreaNeedsDc(effect.spell) && { dc }), ...guardians, hotZoneIds: placement?.hotZones, expiresRound: state.round + effect.rounds,
    castZoneId: caster.zoneId,
    ...(spell.key === "delayed_blast_fireball" && { charge: 0 }),
    ...(spell.key === "reverse_gravity" && { anchorIds: placement?.anchorIds, ceilingFeet: placement?.ceilingFeet }),
    ...(spell.key === "storm_of_vengeance" && { lightningIds: placement?.lightningIds }),
    ...(spell.key === "forcecage" && { cageForm: placement?.cageForm ?? "box" }) };
  const areas = [...(state.spellAreas ?? []), area];
  const daylight = areas.filter((entry) => entry.spell === "daylight");
  const dispelled = areas.filter((entry) => entry.spell === "darkness" && entry.slotLevel <= 3 &&
    daylight.some((light) => entry.zoneIds.some((id) => zoneDistance(state.layout!, light.originId, id, true) <= 120)));
  return {
    ...state, spellAreas: areas.filter((entry) => !dispelled.includes(entry)),
    combatants: dispelled.length ? state.combatants.map((actor) =>
      actor.concentration && dispelled.some((entry) => entry.concentrationId === actor.concentration?.id)
        ? { ...actor, concentration: undefined } : actor) : state.combatants,
  };
}

export function resolveBattlefieldSpell(
  state: CombatState, caster: Character, spell: Spell, slotLevel: number, originId: string,
  saveModifier: (target: Combatant, ability: Ability) => number, rng: Rng = defaultRng,
  guardians?: Pick<SpellArea, "exemptIds" | "guardianDamageType">, placement?: AreaPlacement,
   findHero?: DamageReactionOffer["findHero"],
   release?: ReadiedCastContext,
 ) {
   const source = release?.readied ? state.combatants.find(actor => actor.id === caster.id) : currentCombatant(state);
  const dc = spellSaveDC(caster, spell);
  if (!source || source.id !== caster.id || dc === null || (!spell.areaEffect && !spell.condition)) return null;
  const origins = spellAreaOrigins(state, source, spell).map(({ id }) => id);
  if (!origins.includes(originId) || !validAreaPlacement(state, spell, originId, placement, origins)) return null;
  if ((spell.key === "globe_of_invulnerability" || spell.key === "antimagic_field") && originId !== source.zoneId) return null;
   if (guardians && ((spell.key !== "spirit_guardians" && spell.key !== "prismatic_wall") ||
     new Set(guardians.exemptIds).size !== (guardians.exemptIds?.length ?? 0) ||
    guardians.exemptIds?.some((id) => !state.combatants.some((target) =>
      target.id === id && isCombatTarget(target) && canSeeCombatant(state, source, target))))) return null;
  if (spell.condition) {
    const targets = spellAreaTargets(state, originId, spell, slotLevel);
    const pattern: Combatant = { id: `pattern:${source.id}`, name: spell.name, kind: source.kind, zoneId: originId,
      hp: 1, maxHp: 1, ac: 0, initiative: 0, conditions: [] };
    const eligible = spell.key === "hypnotic_pattern"
      ? (actor: Combatant, ready: CombatState) => canSeeCombatant(ready, actor, pattern, false) : undefined;
     return resolveConditionSpell(state, source, spell, targets, dc, saveModifier, saveModifier(source, "con"),
       rng, undefined, originId, eligible, findHero, slotLevel, release);
  }
  const concentration: CombatConcentration | undefined = spell.concentration ? {
    id: randomId(), spell: spell.concentration.spell, targetId: source.id,
    expiresRound: state.round + spell.concentration.rounds, saveModifier: saveModifier(source, "con"),
  } : undefined;
  let ready = concentration ? reconcileSpellConditions({ ...state, combatants: state.combatants.map((actor) =>
    actor.id === source.id ? { ...actor, concentration } : actor) }) : state;
   if (spell.key === "forcecage") {
    const zones = spellAreaZoneIds(ready, originId, spell);
    const maxSize = placement?.cageForm === "bars" ? "Huge" : "Large";
    for (const actor of ready.combatants) {
      if (!actor.zoneId || !zones.includes(actor.zoneId) || !isCombatTarget(actor) ||
        combatantSize(actor) <= creatureSizes.indexOf(maxSize)) continue;
      const outside = clearPathsFrom(ready, actor.zoneId).filter(({ zoneId }) => !zones.includes(zoneId)).sort((a, b) => a.feet - b.feet)[0];
      if (!outside) return null;
       ready = placeCombatant(ready, actor, outside.zoneId);
    }
   }
    if (spell.key === "prismatic_wall") {
     const panels = [originId, ...(placement?.additionalZones ?? [])];
     const occupied = state.combatants.find((target) => target.zoneId && panels.includes(target.zoneId) && isCombatTarget(target));
     if (occupied) return { state, targets: [{ name: occupied.name, targetId: occupied.id,
       summary: "The wall intersects a creature’s space, so the spell fails." }] };
   }
   let next = addSpellArea(ready, source, spell, slotLevel, originId, concentration?.id, dc, guardians, placement);
  const area = next.spellAreas?.at(-1);
  const areaEvents: AreaEvent[] = [];
  if (area) {
    const initial = initialBattlefieldPulse(next, area, rng, saveModifier);
    if (initial) {
      next = initial.state;
      areaEvents.push(...initial.events);
    }
    for (const target of ready.combatants.filter((target) => areaContains(area, target))) {
      if (!initial) {
        const result = applyAreaHazards(next, target.id, "cast", rng, { heroSave: saveModifier, only: area });
        next = result.state;
        areaEvents.push(...result.events);
      }
      if (spell.key === "wall_of_ice" && isCombatTarget(target) && target.zoneId) {
        const escape = clearPathsFrom(state, target.zoneId).filter(({ zoneId }) => !area.zoneIds.includes(zoneId)).sort((a, b) => a.feet - b.feet)[0];
        if (!escape) return null;
        const moved = next.combatants.find(({ id }) => id === target.id)!;
        next = placeCombatant(next, moved, escape.zoneId);
      }
    }
  }
  if (spell.key !== "grease") return { state: reconcileSpellConditions(updateHiding(next)), targets: areaEvents };
  return castGreaseSaves(next, 0, rng, saveModifier, findHero);
}

type SavePrompt = Extract<PendingCombatReaction, { kind: "save" }>;
type GreaseTrigger = NonNullable<SavePrompt["grease"]>;
type HazardStep = NonNullable<SavePrompt["hazard"]>;
type HazardResume = { step: HazardStep; save: ReturnType<typeof savingThrow> };

function previousHits(resume?: HazardResume) {
  return resume?.step.hits.map(hit => ({ ...hit, damage: 1 })) ?? [];
}

// Earlier events have already been announced. Carry only the reaction windows
// and the next area to run; never replay a pulse, path cost or damage roll.
function runHazards(state: CombatState, actor: Combatant, phase: Exclude<HazardStep["phase"], { trigger: "acid" }>, prior: AreaEvent[], rng: Rng,
  heroSave?: HeroSaveModifier, offerDamage?: DamageReactionOffer, resume?: HazardResume) {
  const { trigger } = phase;
  const movement = phase.trigger === "entry" ? { previousZone: phase.from, feet: phase.feet, flying: phase.flying } : {};
  const hero = actor.kind === "pc" && offerDamage?.findHero?.(actor.id);
  if (!hero || !hero.playerId) return applyAreaHazards(state, actor.id, trigger, rng, { heroSave, ...movement });
  const events: AreaEvent[] = [];
  const hits = () => [...(resume?.step.hits ?? []), ...prior.concat(events).flatMap(event =>
    event.sourceId && event.damage && event.sourceId !== event.targetId
      ? [{ sourceId: event.sourceId, targetId: event.targetId }] : [])];
  const areas = state.spellAreas?.slice(resume?.step.index ?? 0) ?? [];
  if (resume?.step.focus && !resume.save.success) {
    state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t =>
      t.id === actor.id ? { ...t, concentration: undefined } : t) });
  }
  for (const [i, area] of areas.entries()) {
    const index = state.spellAreas?.indexOf(area) ?? -1;
    if (index < 0) continue;
    const target = state.combatants.find(t => t.id === actor.id)!;
    let pending: SavePrompt | undefined;
    const applied = applyAreaHazards(state, actor.id, trigger, rng, { heroSave, only: area, ...movement, choose: check => {
      if (i === 0 && resume && !resume.step.focus) return resume.save;
      const result = beginEffectSave(state, target, hero, check, { hazard: { phase, index, hits: hits() } }, rng);
      pending = result.pending;
      return result.roll;
    } });
    // Entry bookkeeping belongs to the finalized effect, not the pending roll.
    if (pending) return { state: { ...state, pendingReaction: pending }, events };
    state = applied.state;
    events.push(...applied.events);
    const hit = applied.events[0];
    const wounded = state.combatants.find(t => t.id === actor.id)!;
    if (!hit?.damage || !wounded.concentration || !canConcentrate(wounded) ||
      (area.spell !== "spike_growth" && !hit.deferredFocus)) continue;
    const later = areas.slice(i + 1);
    const cursor = state.spellAreas?.findIndex(a => later.includes(a)) ?? -1;
    const focus = { concentrationId: wounded.concentration.id, damage: hit.damage };
    const result = beginEffectSave(state, wounded, hero, focusCheck(state, wounded, hit.damage), {
      hazard: { phase, index: cursor < 0 ? state.spellAreas?.length ?? 0 : cursor, hits: hits(), focus },
    }, rng);
    if (result.pending) return { state: { ...state, pendingReaction: result.pending }, events };
    if (!result.roll.success) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t =>
      t.id === actor.id ? { ...t, concentration: undefined } : t) });
    hit.summary += describeConcentration(actor.name, { spell: wounded.concentration.spell, save: result.roll, ended: !result.roll.success });
  }
  return { state, events };
}

export function pendingHazardSave(state: CombatState, prompt: SavePrompt, hero: Character) {
  const step = prompt.hazard;
  const actor = state.combatants.find(t => t.id === prompt.targetId);
  if (!step || !state.active || !state.turn || prompt.initialSpell || prompt.grease || prompt.endTurn || prompt.monsterSave ||
    prompt.fallFocus || prompt.danceConcentrationId || actor?.kind !== "pc" || actor.id !== hero.id || !isCombatTarget(actor) ||
    step.index > (state.spellAreas?.length ?? 0) || step.hits.some(hit => hit.sourceId === hit.targetId ||
      !state.combatants.some(t => t.id === hit.sourceId) || !state.combatants.some(t => t.id === hit.targetId))) return null;
  const phase = step.phase;
  if (phase.trigger === "entry") {
    if (!state.layout?.paths.some(p => p.feet === phase.feet && ((p.from === phase.from && p.to === actor.zoneId) ||
      (p.to === phase.from && p.from === actor.zoneId)))) return null;
    if (phase.readied ? !actor.reactionSpent || actor.readiedMove || phase.readied.movementSpent < phase.feet ||
      phase.readied.zoneIds.some(id => !state.layout?.zones.some(zone => zone.id === id))
      : currentCombatant(state)?.id !== actor.id || (state.turn.movementSpent ?? 0) < phase.feet) return null;
  } else if (currentCombatant(state)?.id !== actor.id) return null;
  if (phase.trigger === "acid" && (step.index !== 0 || step.hits.length > 1 || step.hits.some(hit => hit.targetId !== actor.id))) return null;
  const held = prompt.inspired ?? prompt.failed;
  const resistance = rollCantripSource(state, actor.id, "resistance");
  if (held ? held.dc !== prompt.dc || !validSaveFace(held) : !resistance || (step.focus && resistance.id === actor.id)) return null;
  let check;
  if (step.focus) {
    if (actor.concentration?.id !== step.focus.concentrationId || !canConcentrate(actor)) return null;
    check = focusCheck(state, actor, step.focus.damage);
  } else {
    if (phase.trigger === "acid") return null;
    const area = state.spellAreas?.[step.index];
    if (!area || !areaContains(area, actor) || !hazardReaches(state, actor, area) || (phase.trigger === "entry" &&
        ((phase.flying && area.spell === "black_tentacles") || (area.spell === "web" && currentCombatant(state)?.id !== actor.id) ||
        (area.zoneIds.includes(phase.from) && area.spell !== "guardian_of_faith") ||
        state.turn.hazardEntries?.some(e => e.targetId === actor.id && e.concentrationId === (area.concentrationId ?? `guardian:${area.originId}`))))) return null;
    check = hazardCheck(state, actor, area, phase.trigger, (target, ability) => savingThrowModifier(hero, ability, target));
  }
  return check && check.dc === prompt.dc && check.reason === prompt.reason && check.ability === prompt.ability ? check : null;
}

export function resumeHazardSave(state: CombatState, hero: Character, prompt: SavePrompt, roll: D20Result,
  rng: Rng = defaultRng, difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): TurnAdvanceResult {
  const step = prompt.hazard!;
  const { phase } = step;
  const resume = { step, save: { ...roll, dc: prompt.dc, success: roll.total >= prompt.dc } };
  state = { ...state, pendingReaction: undefined };
  const offer = withUpdatedHero(offerDamage, hero);
  if (phase.trigger === "acid") {
    if (!resume.save.success) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t =>
      t.id === hero.id ? { ...t, concentration: undefined } : t) });
    state = offerDamageEvents(state, previousHits(resume), offer, { kind: "delayed-acid" });
    return pendingCombatReaction(state) ? { state, outcome: "ongoing" }
      : resolveDelayedAcid(state, rng, difficulty, heroSaveModifier, offerReaction, offer);
  }
  if (phase.trigger === "end") return runClosingHazards(state, [], rng, difficulty, heroSaveModifier, offerReaction, offer, resume);
  if (phase.trigger === "start") return runOpeningHazards(state, [], rng, heroSaveModifier, offer, resume);
  const index = state.combatants.findIndex(t => t.id === hero.id);
  const previous = { ...state, combatants: state.combatants.map((t, i) =>
    i === index || (i > index && (t.grapple?.sourceId === hero.id || t.bloodDrain?.targetId === hero.id))
      ? { ...t, zoneId: phase.from } : t) };
  const route: ReadiedRoute | undefined = phase.readied && { ...phase.readied, kind: "readied-route", moverId: hero.id };
  const result = finishMovementHazards(previous, state, phase.feet, phase.flying, route, rng, difficulty, heroSaveModifier, offerReaction, offer, resume);
  if (!route?.zoneIds.length || pendingCombatReaction(result.state) || result.outcome !== "ongoing" ||
    combatTurn(state).id !== combatTurn(result.state).id) return result;
  const moved = followReadiedRoute(result.state, route, rng, difficulty, heroSaveModifier, offerReaction, offer);
  return { ...moved, reactionLog: moved.log, areaEvents: [...(result.areaEvents ?? []), ...(moved.areaEvents ?? [])] };
}

function castGreaseSaves(state: CombatState, start: number, rng: Rng,
  saveModifier?: (target: Combatant, ability: Ability) => number, findHero?: DamageReactionOffer["findHero"]) {
  const area = state.spellAreas!.at(-1)!;
  const targets: { targetId: string; name: string; save: ReturnType<typeof savingThrow> | null; summary: string }[] = [];
  for (let i = start; i < state.combatants.length; i++) {
    const actor = state.combatants[i];
    if (!actor.zoneId || !area.zoneIds.includes(actor.zoneId) || !isCombatTarget(actor)) continue;
    const fall = resolveGreaseSave(state, actor, saveModifier, rng, { trigger: "cast" }, actor.kind === "pc" ? findHero?.(actor.id) : undefined);
    if (!fall) continue;
    if (fall.pending) {
      state = { ...state, pendingReaction: fall.pending };
      break;
    }
    targets.push({ targetId: actor.id, name: actor.name, save: fall.save, summary: fall.summary });
    state = resolveMountDisplacement(state, {
      ...state, combatants: state.combatants.map(entry => entry.id === actor.id ? fall.target : entry),
    }, rng, saveModifier);
  }
  return { state: reconcileSpellConditions(updateHiding(state)), targets };
}

function greaseCheck(state: CombatState, target: Combatant, trigger: GreaseTrigger,
  saveModifier?: (target: Combatant, ability: Ability) => number) {
  if (!target.zoneId || encounterSpeed(target) === 0 && (monsterStats(target)?.flySpeed ?? 0) > 0 ||
    combatConditions(target).includes("prone") || monsterStats(target)?.conditionImmunities?.includes("prone")) return null;
  const active = spellAreaAt(state, target.zoneId, "grease");
  const area = trigger.trigger === "cast" ? state.spellAreas?.at(-1) : active;
  if (!active || area?.spell !== "grease" || area.dc === undefined || !area.zoneIds.includes(target.zoneId) ||
    (trigger.trigger === "entry" && area.zoneIds.includes(trigger.from))) return null;
  const modifier = target.kind === "monster" ? monsterStats(target)?.saves?.dex ?? abilityModifier(monsterStats(target)?.dex ?? 10)
    : saveModifier?.(target, "dex") ?? target.battlefieldSaves?.dex ?? 0;
  return {
    reason: "Grease", ability: "dex" as const, dc: area.dc, modifier: modifier + auraOfProtectionBonus(state, target), mode: combatSaveMode(target, "dex", "prone",
      false, undefined, true, dangerSenseAdvantage(state, target, "dex") ||
        nimbusSpellAdvantage(target, state.combatants.find(actor => actor.id === area.sourceId))),
  };
}

function resolveGreaseSave(state: CombatState, target: Combatant, saveModifier: ((target: Combatant, ability: Ability) => number) | undefined,
  rng: Rng, grease: GreaseTrigger, hero?: Character | null) {
  const check = greaseCheck(state, target, grease, saveModifier);
  if (!check) return null;
  if (automaticallyFailsCombatSave(target, "dex")) return applyGrease(target, null);
  const { pending, roll } = beginEffectSave(state, target, hero, check, { grease }, rng);
  return pending ? { pending } : applyGrease(target, roll);
}

function applyGrease(target: Combatant, roll: ReturnType<typeof savingThrow> | null) {
  const { target: checked, save, success, legendaryResistance } = useLegendaryResistance(target, roll);
  const summary = success ? `${target.name} keeps their footing in Grease.` : `${target.name} slips on Grease and falls prone.`;
  return { pending: undefined, target: success ? checked : { ...checked, conditions: [...checked.conditions, "prone"] }, save, summary, legendaryResistance };
}

function greaseOnEntry(
  state: CombatState, mover: Combatant, flying: boolean, feet: number, rng: Rng, saveModifier?: (target: Combatant, ability: Ability) => number,
   hero?: Character | null, readied?: Extract<GreaseTrigger, { trigger: "entry" }>["readied"], mountId?: string,
) {
  const target = state.combatants.find(({ id }) => id === mover.id);
  const result = !flying && target && mover.zoneId && resolveGreaseSave(state, target, saveModifier, rng,
    { trigger: "entry", from: mover.zoneId, feet, readied, mountId }, hero);
  if (result && result.pending) return { state: { ...state, pendingReaction: result.pending }, summary: "" };
  return result ? { state: resolveMountDisplacement(state,
    { ...state, combatants: state.combatants.map(actor => actor.id === target.id ? result.target : actor) }, rng, saveModifier),
    summary: ` ${result.summary}` } : { state, summary: "" };
}

export function pendingGreaseSave(state: CombatState, prompt: SavePrompt, hero: Character) {
  const trigger = prompt.grease;
  const actor = state.combatants.find(entry => entry.id === prompt.targetId);
  if (!trigger || !state.active || prompt.endTurn || prompt.danceConcentrationId || prompt.ability !== "dex" ||
    prompt.reason !== "Grease" || !actor || actor.kind !== "pc" || actor.withdrawn || hero.id !== actor.id ||
    automaticallyFailsCombatSave(actor, "dex")) return null;
  if (trigger.trigger === "end" && currentCombatant(state)?.id !== actor.id) return null;
  if (trigger.trigger === "cast" && (!isCombatTarget(actor) ||
    state.spellAreas?.at(-1)?.expiresRound !== state.round + SPELLS.grease.areaEffect!.rounds)) return null;
  if (trigger.trigger === "entry") {
    const { from, feet, readied } = trigger;
    if (trigger.mountId && (readied || !state.combatants.some(mount => mount.id === trigger.mountId && mount.zoneId === actor.zoneId &&
      mount.summoned?.spell === "find_steed" && mount.summoned.casterId === actor.id))) return null;
    if (readied) {
      if (!actor.reactionSpent || readied.movementSpent < feet || readied.zoneIds.some(id =>
        !state.layout?.zones.some(zone => zone.id === id))) return null;
    } else if (currentCombatant(state)?.id !== actor.id ||
      Math.max(state.turn?.movementSpent ?? 0, state.turn?.steedMovementSpent ?? 0) < feet) return null;
    if (!state.layout?.paths.some(p => p.feet === feet && ((p.from === from && p.to === actor.zoneId) ||
      (p.to === from && p.from === actor.zoneId)))) return null;
  }
  const check = greaseCheck(state, actor, trigger, target => savingThrowModifier(hero, "dex", target));
  const held = prompt.inspired ?? prompt.failed;
  if (!check || check.dc !== prompt.dc || (held ? held.dc !== prompt.dc || !validSaveFace(held)
    : !rollCantripSource(state, actor.id, "resistance"))) return null;
  return check;
}

export function resumeGreaseSave(state: CombatState, hero: Character, prompt: SavePrompt, roll: D20Result,
  rng: Rng = defaultRng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): TurnAdvanceResult {
  const trigger = prompt.grease!;
  const index = state.combatants.findIndex(actor => actor.id === prompt.targetId);
  const actor = state.combatants[index];
  const save = { ...roll, dc: prompt.dc, success: roll.total >= prompt.dc };
  const fall = applyGrease(actor, save);
  state = resolveMountDisplacement(state, {
    ...state, pendingReaction: undefined, combatants: state.combatants.map(target => target === actor ? fall.target : target),
  }, rng, heroSaveModifier);
  const conditionSaves: ConditionSave[] = [{ spell: "grease", targetId: actor.id, name: actor.name, save }];
  if (trigger.trigger === "cast") {
    const next = castGreaseSaves(state, index + 1, rng, heroSaveModifier, offerDamage?.findHero);
    return { state: next.state, outcome: "ongoing", conditionSaves, reactionLog: next.targets.map(t => t.summary).join(" ") };
  }
  if (trigger.trigger === "end") {
    return finishConditionSaves(resolveEndTurnConditionSaves(state, rng, hero), conditionSaves, rng, difficulty,
      heroSaveModifier, offerReaction, withUpdatedHero(offerDamage, hero));
  }
  // The path and any departure attacks were already paid for. Reconstruct only
  // the previous positions needed by entry hazards, including dragged creatures.
   const previous = { ...state, combatants: state.combatants.map(target =>
     target.id === actor.id ? { ...actor, zoneId: trigger.from } :
       target.id === trigger.mountId || target.grapple?.sourceId === actor.id || target.bloodDrain?.targetId === actor.id
         ? { ...target, zoneId: trigger.from } : target) };
  const route: ReadiedRoute | undefined = trigger.readied
    ? { kind: "readied-route", moverId: actor.id, ...trigger.readied } : undefined;
  offerDamage = withUpdatedHero(offerDamage, hero);
  const result = finishMovementHazards(previous, state, trigger.feet, false, route, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  if (route?.zoneIds.length && !pendingCombatReaction(result.state) && result.outcome === "ongoing" && combatTurn(state).id === combatTurn(result.state).id) {
    const moved = followReadiedRoute(result.state, route, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...moved, conditionSaves, reactionLog: moved.log, areaEvents: [...(result.areaEvents ?? []), ...(moved.areaEvents ?? [])] };
  }
  return { ...result, conditionSaves: [...conditionSaves, ...(result.conditionSaves ?? [])] };
}

type MonsterAreaCast = Extract<NonNullable<SavePrompt["monsterSave"]>, { kind: "area" }>;
type PlayerBurst = NonNullable<SavePrompt["playerBurst"]>;
type BurstCast = Extract<PlayerBurst, { kind: "burst" }>;
export type GroupCast = Extract<PlayerBurst, { kind: "group" }>;
type BreathStep = Extract<NonNullable<SavePrompt["monsterSave"]>, { kind: "breath" }>;
type FocusStep = Extract<NonNullable<SavePrompt["monsterSave"]>, { kind: "concentration" }>;
type AreaHits = NonNullable<FocusStep["areaHits"]>;
type HeroSaveModifier = (target: Combatant, ability: Ability) => number;

function areaCheck(state: CombatState, actor: Combatant, target: Combatant, spell: Spell, center: string,
  dc: number, modifier: number, damageType = spell.damageType) {
  const ability = spell.saveAbility!;
  const fromCenter = spell.directionalArea ? actor : { ...actor, zoneId: center };
  const cover = ability === "dex" ? encounterCoverBonus(state, fromCenter, target) : 0;
  const monster = monsterStats(target);
   const disadvantage = heightenedSave(state, actor.id, target.id, spell.key) || (spell.key === "shatter" && monster?.inorganic) ||
    ((spell.key === "sunburst" || spell.key === "sunbeam") && (monster?.creatureType === "undead" || monster?.creatureType === "ooze"));
  return { ability, reason: spell.name, dc, modifier: modifier + cover + auraOfProtectionBonus(state, target),
    mode: damageSaveMode(target, ability, damageType, true, disadvantage, actor, state) };
}

function burstGeometry(state: CombatState, actor: Combatant, spell: Spell, originId: string, castLevel: number,
  upcastDamageType?: DamageType, placement?: AreaPlacement) {
  const origins = spellAreaOrigins(state, actor, spell);
  const origin = origins.find(({ id }) => id === originId);
  if (!origin || !validAreaPlacement(state, spell, originId, placement, origins.map(({ id }) => id))) return null;
  if (upcastDamageType && !areaUpcastDamageTypes(spell, castLevel).includes(upcastDamageType)) return null;
  const centers = [originId, ...(placement?.additionalZones ?? [])];
  const targets = new Map(centers.flatMap(id => spellAreaTargets(state, id, spell, castLevel).map(target => [target.id, target] as const)));
  const centerFor = (target: Combatant) => centers.find(id =>
    target.zoneId && spellAreaZoneIds(state, id, spell, castLevel).includes(target.zoneId)) ?? originId;
  return { origin, targets, centerFor };
}

export function sculptSpellTargets(state: CombatState, source: Combatant, spell: Spell, originId: string, slotLevel: number, placement?: AreaPlacement) {
  const geometry = burstGeometry(state, source, spell, originId, slotLevel, undefined, placement);
  return geometry ? [...geometry.targets.values()].filter(target => target.id !== source.id && canSeeCombatant(state, source, target)) : [];
}

function validSculptedIds(state: CombatState, caster: Character, source: Combatant, spell: Spell, slotLevel: number,
  targets: Map<string, Combatant>, sculptedIds?: string[]) {
  return !sculptedIds || (sculptedIds.length <= sculptSpellLimit(caster, spell, slotLevel) &&
    new Set(sculptedIds).size === sculptedIds.length && sculptedIds.every(id => {
      const target = targets.get(id);
      return target && id !== source.id && canSeeCombatant(state, source, target);
    }));
}

function validCarefulIds(state: CombatState, caster: Character, source: Combatant, spell: Spell,
  targets: Map<string, Combatant>, ids: string[] | undefined, paid: boolean) {
  return !ids || (ids.length > 0 && ids.length <= carefulSpellLimit(caster) && new Set(ids).size === ids.length &&
    canUseMetamagic(caster, spell, "careful", paid) && ids.every(id => {
      const target = targets.get(id);
      return target && (target.id === source.id || canLocateCombatant(state, source, target));
    }));
}

function resolveSpellArea(
  state: CombatState, actor: Combatant, spell: Spell, originId: string, casterLevel: number, castLevel: number, dc: number,
  saveModifier: (target: Combatant, ability: Ability) => number, rng: Rng, upcastDamageType?: DamageType, difficulty?: CampaignDifficulty,
  placement?: AreaPlacement, saved?: { damageParts: { type: DamageType; roll: Roll }[]; completed: MonsterAreaCast["completed"] },
  sculptedIds?: string[], carefulIds?: string[],
) {
  const ability = spell.saveAbility;
  if (!ability) return null;
  const geometry = burstGeometry(state, actor, spell, originId, castLevel, upcastDamageType, placement);
  if (!geometry) return null;
  const { origin, targets, centerFor } = geometry;
  const damageParts = saved?.damageParts ?? spellAreaDamageExpressions(spell, casterLevel, castLevel, upcastDamageType)
    .map(({ type, expression }) => ({ type, roll: rollExpression(expression, rng) }));
  if (!damageParts.length) return null;
  const damageTotal = damageParts.reduce((total, { roll }) => total + roll.total, 0);
  const damageType = damageParts.some(({ type }) => type === "poison") ? "poison" : spell.damageType;
  const affected = [...targets.values()].filter(target => !sculptedIds?.includes(target.id));
  const savedRolls = saved && new Map(affected.filter(({ id }) => !carefulIds?.includes(id))
    .map(({ id }, index) => [id, saved.completed[index]] as const));
  const saves = affected.map(target => {
    const center = centerFor(target);
    const modifier = saveModifier(target, ability);
    const careful = carefulIds?.includes(target.id) ?? false;
    const face = savedRolls?.get(target.id);
    const save = careful ? null : saved ? face && { ...face, dc, success: face.total >= dc }
      : automaticallyFailsCombatSave(target, ability) ? null
      : combatSavingThrow(state, target, { ...areaCheck(state, actor, target, spell, center, dc, modifier, damageType),
        rng, lucky: hasHalflingLuck(target.lineage) });
    return { target, modifier, save: save ?? null, careful };
  });
  const updated = new Map<string, Combatant>();
  const pushedTargets = new Map<string, number>();
  const results = saves.map(({ target: original, modifier, save: rolled, careful }) => {
    const worthwhile = Boolean(spell.areaPushFeet ||
      (spell.condition && !monsterStats(original)?.conditionImmunities?.includes(spell.condition.default)) ||
      damageParts.some(({ type, roll }) => damageAfterResistance(original, roll.total, type, state) > 0));
    const { target, save, success, legendaryResistance } = careful
      ? { target: original, save: null, success: true, legendaryResistance: false }
      : useLegendaryResistance(original, rolled, worthwhile);
     const damageByType = damageParts.map(({ type, roll }) => {
      const scaled = difficulty ? monsterAttackDamage(roll.total, difficulty) : roll.total;
      const amount = damageForSavingThrow(target, ability, scaled, success, spell.halfOnSave);
      return { type, damage: damageAfterResistance(target, amount, type, state), healing: damageAbsorption(target, type, amount) };
     });
     if (damageByType.some(({ damage }) => damage > 0)) {
       const curse = curseSpellDamage(target, actor.id, false, rng);
       if (curse) damageByType.push({
         type: curse.type, damage: damageAfterResistance(target, curse.amount, curse.type, state), healing: 0,
       });
     }
    const impact = damageByType.reduce((total, { damage }) => total + damage, 0);
    const radiant = damageByType.some(({ type, damage }) => type === "radiant" && damage > 0);
    const aftermath = applyCombatImpact(target, impact, false, rng, radiant,
      damageByType.some(({ type, damage }) => stopsRegeneration(target, type, damage)), {
        state, deferFocus: Boolean(saved), healing: damageByType.reduce((total, { healing }) => total + healing, 0),
        fireDamage: damageByType.some(({ type, damage }) => type === "fire" && damage > 0),
      });
    const pushed = spell.areaPushFeet && !success && isCombatTarget(aftermath.target)
      ? pushFromArea(state, actor, aftermath.target, originId, spell.areaPushFeet) : null;
    if (pushed) pushedTargets.set(target.id, pushed.feet);
    const recipient = pushed?.target ?? aftermath.target;
    const effect = spell.condition;
    const condition = effect && !success && isCombatTarget(recipient) &&
      !monsterStats(target)?.conditionImmunities?.includes(effect.default) ? effect.default : undefined;
    updated.set(target.id, condition && effect ? applySpellCondition(recipient, {
      sourceId: actor.id, spell: effect.spell, condition, dc, saveModifier: modifier,
      expiresRound: effect.rounds === undefined ? undefined : state.round + effect.rounds,
    }) : recipient);
    return {
      targetId: target.id,
      name: target.name,
      save,
      ...(careful && { careful: true }),
      ...(legendaryResistance && { legendaryResistance: true }),
      damage: aftermath.damage,
      damageByType: damageByType.map(({ type, damage }) => ({ type, damage })),
      hp: aftermath.target.hp,
      maxHp: aftermath.target.maxHp,
      life: aftermath.target.life,
      concentration: aftermath.concentration,
      fortitude: aftermath.fortitude,
      relentlessRage: aftermath.relentlessRage,
      absorbed: aftermath.absorbed,
      restored: aftermath.restored,
      deathWard: aftermath.deathWard,
      ...(condition && { condition }),
      ...(pushed && { pushedFeet: pushed.feet, pushedTo: pushed.target.zoneId }),
    };
  });
  const difficultAreas = spell.areaDifficultTerrain ? [...(state.difficultAreas ?? []), {
    sourceId: actor.id, zoneIds: spellAreaZoneIds(state, originId, spell), expiresRound: state.round + 1,
  }] : state.difficultAreas;
  let next: CombatState = { ...state, difficultAreas, combatants: state.combatants.map((target) => updated.get(target.id) ?? target) };
  const hazards = pushedTargets.size ? applyMovementHazards(state, next, pushedTargets, false, rng, saveModifier)
    : { state: resolveMountDisplacement(state, next, rng, saveModifier), events: [] };
  next = hazards.state;
  return {
    origin,
    damage: damageParts.length === 1 ? damageParts[0].roll : { total: damageTotal },
    damageParts,
    ability,
    dc,
    results,
    areaEvents: hazards.events,
    state: spell.areaPushFeet || spell.condition ? updateHiding(updateGrapples(reconcileSpellConditions(next))) : next,
  };
}

export function pushFromArea(state: CombatState, source: Combatant, target: Combatant, toward: string | undefined, limit: number) {
  let moved = target;
  let feet = 0;
  while (moved.zoneId && feet < limit) {
    const from = moved.zoneId;
    const distance = encounterEffectDistance(state, source, moved) ?? Infinity;
    const paths = clearPathsFrom(state, from).filter((path) =>
      !path.fly && path.feet <= limit - feet && (distance !== 0 || path.zoneId === toward) &&
      !solidBarrierBlocks(state, from, path.zoneId) &&
      encounterEffectDistance(state, source, { ...moved, zoneId: path.zoneId }) === distance + path.feet);
    const next = paths.sort((a, b) => b.feet - a.feet)[0];
    if (!next) break;
    moved = { ...moved, zoneId: next.zoneId };
    feet += next.feet;
  }
  return feet > 0 ? { target: moved.bloodDrain ? { ...moved, bloodDrain: undefined } : moved, feet } : null;
}

function isDodging(target: Combatant): boolean {
  return canTakeTurn(target) && target.conditions.includes("dodging") &&
    !combatConditions(target).some((condition) => stopsDodging.has(condition));
}

/** Check sight of the effect at the hero's location, not the identity or visibility of its caster. */
export function dangerSenseAdvantage(state: CombatState | null | undefined, target: Combatant | null,
  ability: Ability, source?: Combatant) {
  if (ability !== "dex" || !target?.dangerSense || !target.hp || target.withdrawn || target.wildShape ||
    combatConditions(target).some(condition => condition === "blinded" || condition === "deafened" ||
      incapacitatingConditions.has(condition))) return false;
  if (!state) return true;
  return canSeeCombatant(state, target, source ?? {
    ...target, id: "visible-effect", conditions: [], spellConditions: undefined, hiding: undefined,
  });
}

export function combatSaveMode(
  target: Combatant | null, ability: Ability, against?: "spell" | "poison" | "prone", disadvantage = false, condition?: string,
  magical = against === "spell", extraAdvantage = false,
): RollMode {
  if (!target) return "normal";
  const stats = monsterStats(target);
  const mental = ability === "int" || ability === "wis" || ability === "cha";
  const advantage = extraAdvantage || hasTimedCombatEffect(target, "foresight") ||
    (ability === "dex" && (isDodging(target) || combatConditions(target).includes("hasted"))) ||
    (ability === "str" && (Boolean(target.rage) || sizeChangeCondition(target) === "enlarged")) ||
    (ability === "wis" && (hasBeaconOfHope(target) || hasTimedCombatEffect(target, "heroes_feast"))) ||
    (magical && (stats?.magicResistance || (stats?.gnomeCunning && mental))) ||
    (condition === "frightened" && Boolean(stats?.brave || target.steelWill)) ||
    (against === "prone" && (ability === "str" || ability === "dex") && (wildShapeStats(target) ?? stats)?.sureFooted) ||
    (against === "poison" && (target.poisonProtectionExpiresRound !== undefined || Boolean(stats?.poisonResilience))) ||
    lineageSaveAdvantage(target.lineage, ability, { magical, poison: against === "poison", charm: condition === "charmed", fear: condition === "frightened" });
  disadvantage ||= (target.exhaustion ?? 0) >= 3 || loadDisadvantage(!target.wildShape && target.heavilyEncumbered, ability) ||
    (ability === "dex" && combatConditions(target).some((condition) => condition === "restrained" || condition === "dancing")) ||
     (ability === "str" && sizeChangeCondition(target) === "reduced") || Boolean(controlSaveDisadvantage(target, ability));
  return advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
}

export function damageSaveMode(target: Combatant | null, ability: Ability, type: DamageType | undefined, magical = false, disadvantage = false,
  spellCaster?: Combatant, visibleHazard?: CombatState | null): RollMode {
  const poison = type === "poison" && target?.lineage?.key === "hill_dwarf";
  return combatSaveMode(target, ability, poison ? "poison" : magical ? "spell" : undefined, disadvantage, undefined, magical,
    (magical && nimbusSpellAdvantage(target, spellCaster)) ||
      Boolean(visibleHazard && dangerSenseAdvantage(visibleHazard, target, ability)));
}

export function applySpellCondition(target: Combatant, effect: SpellCondition): Combatant {
  if (effect.condition === "invisible" && combatConditions(target).includes("branded")) return target;
  const existing = target.spellConditions?.filter((entry) => entry.sourceId !== effect.sourceId || entry.spell !== effect.spell ||
     ((effect.spell === "divine_word" || effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall") &&
       entry.condition !== effect.condition)) ?? [];
  return {
    ...target, spellConditions: [...existing, effect],
    ...(incapacitatingConditions.has(effect.condition) && effect.spell !== "maze" && { concentration: undefined }),
    ...((effect.condition === "unconscious" || effect.condition === "laughing") &&
      !target.conditions.includes("prone") && !monsterStats(target)?.conditionImmunities?.includes("prone") &&
      { conditions: [...target.conditions, "prone"] }),
  };
}

type InitialCast = NonNullable<SavePrompt["initialSpell"]>;
type ReadiedCastContext = Pick<InitialCast, "readied" | "readiedMetamagic">;

function initialCheck(state: CombatState, caster: Combatant, target: Combatant, spell: Spell,
  condition: ReturnType<typeof saveConditionFor>, dc: number, modifier: number) {
  const ability = spell.saveAbility!;
  return { ability, dc, reason: spell.name, modifier: modifier + auraOfProtectionBonus(state, target),
     mode: combatSaveMode(target, ability, "spell", heightenedSave(state, caster.id, target.id, spell.key), condition, true,
      nimbusSpellAdvantage(target, caster) || dangerSenseAdvantage(state, target, ability)) };
}

export function pendingInitialSave(state: CombatState, prompt: SavePrompt) {
  const cast = prompt.initialSpell;
  if (!cast || !state.active || prompt.danceConcentrationId || prompt.grease || prompt.endTurn || state.turn?.pendingAttack) return null;
  const caster = cast.readied ? state.combatants.find(actor => actor.id === cast.casterId) : currentCombatant(state);
  const base = SPELLS[cast.spell];
  const option = cast.readiedMetamagic ?? (caster?.kind === "pc" ? castMetamagic(state.turn, cast.spell, cast.readied) : undefined);
  const spell = option ? metamagicSpell(base, option, cast.slotLevel) : base;
  if (!spell || (cast.readiedMetamagic && !cast.readied) || (cast.readied &&
    (state.timeStop || caster?.kind !== "pc" || !caster.reactionSpent || caster.concentration?.readiedTrigger ||
      !ReadiedSpellKeySchema.safeParse(spell.key).success))) return null;
  const ability = spell.saveAbility;
  if (!caster || caster.id !== cast.casterId || caster.withdrawn || !ability || prompt.ability !== ability || prompt.reason !== spell.name ||
    cast.slotLevel < spell.level || (cast.choice && spell.key !== "blindness_deafness") ||
    (spell.concentration && caster.concentration) || new Set(cast.targets.map(t => t.id)).size !== cast.targets.length) return null;
  if (caster.kind === "monster") {
    const casting = monsterStats(caster)?.spellcasting;
    if (!casting || !casting.prepared.includes(cast.spell) ||
      casting.dc !== prompt.dc || cast.targets.length !== 1 || !caster.monsterSlotsUsed?.[cast.slotLevel - 1]) return null;
  }
  if (!spell.group && spellUsesZones(spell)) {
    if (!cast.originId || !state.layout?.zones.some(z => z.id === cast.originId)) return null;
    const zones = spellAreaZoneIds(state, cast.originId, spell, cast.slotLevel);
    if (cast.targets.some(entry => !zones.includes(state.combatants.find(t => t.id === entry.id)?.zoneId ?? ""))) return null;
  } else if (cast.originId !== undefined || cast.targets.length > spellTargetCount(spell, 1, cast.slotLevel) ||
    cast.targets.some(entry => entry.id === caster.id)) return null;
  const held = prompt.inspired ?? prompt.failed;
  if (held ? held.dc !== prompt.dc || !validSaveFace(held) : !rollCantripSource(state, prompt.targetId, "resistance")) return null;
  let check: ReturnType<typeof initialCheck> | undefined;
  for (const entry of cast.targets) {
    const target = state.combatants.find(actor => actor.id === entry.id);
    if (!target || target.withdrawn) return null;
    if (entry.immune || carefulGroupSave(state, caster.id, target.id, spell.key) || automaticallyFailsCombatSave(target, ability)) {
      if (entry.roll) return null;
    } else if (entry.roll) {
      if (check || !validSaveFace(entry.roll) || entry.roll.total !== entry.roll.natural + entry.roll.modifier) return null;
    } else if (!check) {
      if (target.id !== prompt.targetId || target.kind !== "pc") return null;
      check = initialCheck(state, caster, target, spell, saveConditionFor(cast.choice ?? spell.condition!.default), prompt.dc, entry.modifier);
    }
  }
  return check ?? null;
}

function saveConditionFor(condition: SpellCondition["condition"]) {
  return condition === "hypnotized" || condition === "dancing" || condition === "compelled" ? "charmed" : condition;
}

export function resolveConditionSpell(
  state: CombatState, caster: Combatant, spell: Spell, targets: Combatant[], dc: number,
  targetSaveModifier: (target: Combatant, ability: Ability) => number, casterConSave: number,
  rng: Rng = defaultRng, choice?: "blinded" | "deafened" | "enlarged" | "reduced",
  originId?: string, eligible?: (target: Combatant, state: CombatState) => boolean,
  findHero?: DamageReactionOffer["findHero"], slotLevel = spell.level, release?: ReadiedCastContext,
) {
  const effect = spell.condition;
  const ability = spell.saveAbility;
  if (!effect || (targets.length === 0 && originId === undefined)) return null;
  const condition = choice ?? effect.default;
  const saveCondition = saveConditionFor(condition);
  const ready = spell.concentration ? reconcileSpellConditions({
    ...state, combatants: state.combatants.map((actor) => actor.id === caster.id ? { ...actor, concentration: undefined } : actor),
  }) : state;
  const entries: InitialCast["targets"] = targets.map(({ id }) => {
    const target = ready.combatants.find((actor) => actor.id === id)!;
    const immune = monsterStats(target)?.conditionImmunities?.includes(saveCondition) ||
      (hasFreedomOfMovement(target) && (condition === "paralyzed" || condition === "restrained")) ||
      (saveCondition === "charmed" && hasCharmImmunity(target, ready)) ||
      ((saveCondition === "charmed" || condition === "frightened") && protectedFromCreature(ready, target, caster)) ||
      (condition === "frightened" && hasFearImmunity(target, ready)) || eligible?.(target, ready) === false;
    return { id, modifier: ability ? targetSaveModifier(target, ability) : 0, ...(immune && { immune: true as const }) };
  });
  const key = findHero && InitialSaveSpellSchema.safeParse(spell.key);
  const cast: InitialCast | undefined = key?.success ? { spell: key.data, casterId: caster.id, casterSave: casterConSave,
    slotLevel, originId, choice: choice === "blinded" || choice === "deafened" ? choice : undefined, targets: entries, ...release } : undefined;
  return finishConditionSpell(ready, caster, spell, condition, entries, dc, casterConSave, rng, slotLevel, originId, cast, findHero);
}

// All targets save against the same pre-effect state. Commit their conditions
// together so an earlier failure cannot change another target's aura or sight.
function finishConditionSpell(ready: CombatState, caster: Combatant, spell: Spell, condition: SpellCondition["condition"],
  entries: InitialCast["targets"], dc: number, casterConSave: number, rng: Rng, slotLevel: number, originId?: string,
  cast?: InitialCast, findHero?: DamageReactionOffer["findHero"]) {
  const effect = spell.condition!;
  const ability = spell.saveAbility;
  const saveCondition = saveConditionFor(condition);
  for (const entry of entries) {
    const target = ready.combatants.find(actor => actor.id === entry.id)!;
    if (!ability || entry.immune || entry.roll || carefulGroupSave(ready, caster.id, target.id, spell.key) || effect.startingHpLimit !== undefined ||
      (spell.key === "enlarge_reduce" && target.kind === caster.kind) || automaticallyFailsCombatSave(target, ability)) continue;
    const hero = cast && target.kind === "pc" ? findHero?.(target.id) : undefined;
    const { roll, pending } = beginEffectSave(ready, target, hero,
      initialCheck(ready, caster, target, spell, saveCondition, dc, entry.modifier), { initialSpell: cast }, rng);
    if (pending) return { state: { ...ready, pendingReaction: pending }, targets: [] };
    const { natural, discarded, modifier, total, mode } = roll;
    entry.roll = { natural, discarded, modifier, total, mode };
  }
  const expiresRound = effect.rounds === undefined ? undefined : ready.round + effect.rounds;
  const upcast = slotLevel > spell.level ? { slotLevel } : {};
  const concentration: CombatConcentration | undefined = spell.concentration ? {
    id: randomId(), spell: spell.concentration.spell, targetId: spell.key === "entangle" ? caster.id : (entries[0]?.id ?? caster.id),
    expiresRound: ready.round + spell.concentration.rounds, saveModifier: casterConSave, ...upcast,
  } : undefined;
  const updates = new Map<string, Combatant>();
  const results = entries.map(({ id, immune, modifier: saveModifier, roll }) => {
    const target = ready.combatants.find(actor => actor.id === id)!;
    const hpLimit = effect.startingHpLimit;
    const overLimit = hpLimit !== undefined && target.hp > hpLimit;
    const saves = ability && !(spell.key === "enlarge_reduce" && target.kind === caster.kind);
    const rolled = roll ? { ...roll, dc, success: roll.total >= dc } : null;
    const careful = carefulGroupSave(ready, caster.id, id, spell.key);
    const resisted = careful ? { target, save: null, success: true, legendaryResistance: false }
      : saves && !immune && hpLimit === undefined ? useLegendaryResistance(target, rolled) : undefined;
    const save = resisted?.save ?? rolled;
    const applied = !immune && !overLimit && !resisted?.success;
    if (resisted?.legendaryResistance) updates.set(id, resisted.target);
    if (applied) {
      const affected = applySpellCondition(target, {
        sourceId: caster.id, spell: effect.spell, condition, concentrationId: concentration?.id, expiresRound, ...upcast,
         ...((!effect.noRepeatSave || effect.spell === "entangle" || effect.spell === "irresistible_dance") && { dc }),
         ...(!effect.noRepeatSave && ability && { saveModifier }),
      });
      updates.set(id, condition === "outlined" ? revealCombatant(affected) : affected);
    }
    const check = resisted?.legendaryResistance ? "uses Legendary Resistance"
      : save && ability ? `${ability.toUpperCase()} ${save.total} vs DC ${dc}` : `automatic failure vs DC ${dc}`;
    const summary = immune ? `${target.name} is immune to being ${condition}.` :
      overLimit ? `${target.name} has too many hit points to be affected.` :
         hpLimit !== undefined || !saves ? `${target.name} becomes ${condition}.` :
           careful ? `${target.name} succeeds with Careful Spell.` :
          resisted?.legendaryResistance ? `${target.name} uses Legendary Resistance to resist ${spell.name}.` :
          `${target.name}: ${check} — ${applied ? `becomes ${condition}` : "resists the spell"}.`;
    return { name: target.name, targetId: id, hp: target.hp, condition: applied ? condition : undefined, save, summary };
  });
  const combatants = ready.combatants.map((actor) => {
    const updated = updates.get(actor.id) ?? actor;
    return actor.id === caster.id && concentration && canConcentrate(updated) ? { ...updated, concentration } : updated;
  });
  const resolved = { ...ready, combatants };
  const next = originId && spell.areaEffect && concentration
    ? addSpellArea(resolved, caster, spell, slotLevel, originId, concentration.id, dc) : resolved;
  return { state: reconcileSpellConditions(next), targets: results };
}

export function resumeInitialSave(state: CombatState, hero: Character, prompt: SavePrompt, roll: D20Result,
  rng: Rng = defaultRng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): TurnAdvanceResult {
  const initial = prompt.initialSpell!;
  const { natural, discarded, modifier, total, mode } = roll;
  const cast = { ...initial, targets: initial.targets.map(entry => entry.id === hero.id
    ? { ...entry, roll: { natural, discarded, modifier, total, mode } } : { ...entry }) };
  const caster = state.combatants.find(actor => actor.id === cast.casterId)!;
  const base = SPELLS[cast.spell];
  const option = cast.readiedMetamagic ?? (caster.kind === "pc" ? castMetamagic(state.turn, cast.spell, cast.readied) : undefined);
  const spell = (option && metamagicSpell(base, option, cast.slotLevel)) || base;
  const result = finishConditionSpell({ ...state, pendingReaction: undefined }, caster, spell, cast.choice ?? spell.condition!.default,
    cast.targets, prompt.dc, cast.casterSave, rng, cast.slotLevel, cast.originId, cast, offerDamage?.findHero);
  if (result.state.pendingReaction) return { state: result.state, outcome: "ongoing" };
  const summary = result.targets.filter(t => !state.combatants.find(actor => actor.id === t.targetId)?.hiding)
    .map(t => t.summary).join(" ");
  if (caster.kind !== "monster") return { state: result.state, outcome: "ongoing", reactionLog: summary };
  const next = resumeDamageStep(result.state, { kind: "after-monster-spell", endTurn: true },
    rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  return { ...next, reactionLog: [summary, next.log].filter(Boolean).join(" ") };
}

const protectedCreatureTypes = new Set(["aberration", "celestial", "elemental", "fey", "fiend", "undead"]);

export function protectedFromCreature(state: CombatState, target: Combatant, source: Combatant): boolean {
  return protectedCreatureTypes.has(monsterStats(source)?.creatureType ?? "") &&
    (((target.devotionLevel ?? 0) >= 15 && !antimagicAt(state, target.zoneId)) ||
      hasConcentrationWard(state, target, "protection_from_evil_and_good"));
}

export function automaticallyFailsCombatSave(target: Combatant | null, ability: Ability): boolean {
  return Boolean(target && (ability === "dex" || ability === "str") &&
    (target.hp === 0 || combatConditions(target).some((condition) => failsPhysicalSaves.has(condition))));
}

export function damageForSavingThrow(target: Combatant, ability: Ability, amount: number, success?: boolean, halfOnSave?: boolean): number {
  const evasion = ability === "dex" && halfOnSave && (target.evasion || monsterStats(target)?.evasion);
  if (success) return halfOnSave && !evasion ? Math.floor(amount / 2) : 0;
  return evasion ? Math.floor(amount / 2) : amount;
}

export function conditionCriticalOnHit(target: Combatant | null, distance: number): boolean {
  return Boolean(target && distance <= MELEE_REACH && (target.hp === 0 ||
    combatConditions(target).some((condition) => condition === "paralyzed" || condition === "unconscious")));
}

export function combatCheckMode(actor: Combatant | null, ability: Ability, advantage = false, disadvantage = false,
  state?: CombatState | null): RollMode {
  if (actor) {
    disadvantage ||= seesFearSource(actor, state);
    disadvantage ||= loadDisadvantage(!actor.wildShape && actor.heavilyEncumbered, ability);
    advantage ||= hasTimedCombatEffect(actor, "foresight") || (ability === "str" && sizeChangeCondition(actor) === "enlarged");
    disadvantage ||= (ability === "str" && sizeChangeCondition(actor) === "reduced") || Boolean(controlCheckDisadvantage(actor, ability));
  }
  advantage ||= ability === "str" && Boolean(actor?.rage);
  disadvantage ||= Boolean(actor && combatConditions(actor).some((condition) => ["poisoned", "exhausted", "sickened", "heated"].includes(condition)));
  return advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
}

export function combatAttackMode(
  attacker: Combatant | null,
  target: Combatant | null,
  advantage = false,
  disadvantage = false,
  distance: number | null = null,
  state?: CombatState,
): RollMode {
  const seesAttacker = attacker && target && (state ? canSeeCombatant(state, target, attacker)
    : !combatConditions(attacker).includes("invisible") && !combatConditions(target).includes("blinded"));
  const seesTarget = attacker && target && (state ? canSeeCombatant(state, attacker, target)
    : !combatConditions(target).includes("invisible") && !combatConditions(attacker).includes("blinded"));
  advantage ||= Boolean(attacker && hasTimedCombatEffect(attacker, "foresight")) || Boolean(target?.guidingLight || target?.reckless) ||
    Boolean(attacker && target?.grapple?.sourceId === attacker.id && "grappler" in target.grapple && target.grapple.grappler) ||
    Boolean(seesTarget && target && combatConditions(target).includes("outlined")) ||
    Boolean(state && attacker && target && wildShapeStats(attacker)?.packTactics && allyThreatensTarget(state, attacker, target)) ||
    Boolean(state && attacker && target && trueStrikeApplies(state, attacker, target)) ||
    Boolean(state && attacker && target && hasAttackHelp(state, attacker, target)) ||
    Boolean(target && combatConditions(target).some((condition) => ["restrained", "paralyzed", "petrified", "stunned", "unconscious", "dancing"].includes(condition))) ||
    (seesAttacker === false && !(target?.alert && canConcentrate(target)));
  if (target?.conditions.includes("prone") && distance !== null) {
    advantage ||= distance <= MELEE_REACH;
    disadvantage ||= distance > MELEE_REACH;
  }
  disadvantage ||= Boolean(target && seesAttacker && isDodging(target));
  disadvantage ||= Boolean(target && hasTimedCombatEffect(target, "foresight"));
  disadvantage ||= (attacker?.exhaustion ?? 0) >= 3 || Boolean(attacker && seesFearSource(attacker, state));
  disadvantage ||= Boolean(state && attacker && target && protectedFromCreature(state, target, attacker));
  disadvantage ||= Boolean(state && target && (activeWard(state, target, "holy_aura") ||
    (attacker && isConcentratingOn(target, "dispel_evil_and_good") &&
      creatureType(attacker) !== "aberration" && protectedCreatureTypes.has(creatureType(attacker) ?? ""))));
  disadvantage ||= Boolean(seesTarget && target && isConcentratingOn(target, "blur") &&
    !(state && attacker && (canUseBlindsight(state, attacker, target) || canUseTruesight(state, attacker, target))));
  disadvantage ||= Boolean(attacker && combatConditions(attacker).some((condition) =>
    ["poisoned", "restrained", "prone", "dancing", "sickened", "heated"].includes(condition)));
  disadvantage ||= Boolean(attacker?.spellConditions?.some(({ curse, sourceId }) => curse?.kind === "attacks" && sourceId === target?.id));
  disadvantage ||= Boolean(attacker?.timedEffects?.some(({ spell, sourceId, endsAtTurnEnd }) =>
    spell === "chill_touch" && endsAtTurnEnd && sourceId === target?.id));
  disadvantage ||= Boolean(state && attacker && suffersSunlightSensitivity(state, attacker));
  disadvantage ||= attacker?.mockeryExpiresRound !== undefined;
  disadvantage ||= seesTarget === false && !attacker?.feralSenses;
  if (target?.elusive && canConcentrate(target)) advantage = false;
  if (advantage === disadvantage) return "normal";
  return advantage ? "advantage" : "disadvantage";
}

function trueStrikeApplies(state: CombatState, attacker: Combatant, target: Combatant): boolean {
  const effect = attacker.concentration;
  return effect?.spell === "true_strike" && effect.targetId === target.id &&
    effect.expiresRound === state.round && currentCombatant(state)?.id === attacker.id;
}

export function consumeTrueStrike(state: CombatState, attacker: Combatant, target: Combatant): Combatant {
  return trueStrikeApplies(state, attacker, target) ? { ...attacker, concentration: undefined } : attacker;
}

export function clearGuidingLight(target: Combatant): Combatant {
  if (!target.guidingLight) return target;
  return {
    ...target,
    guidingLight: undefined,
    conditions: target.conditions.filter((condition) => condition !== "guiding light"),
  };
}

export function clearMockery(actor: Combatant): Combatant {
  return actor.mockeryExpiresRound === undefined ? actor : { ...actor, mockeryExpiresRound: undefined };
}

function allyThreatensTarget(state: CombatState, monster: Combatant, target: Combatant): boolean {
  return state.combatants.some((ally) =>
     partySide(ally) === partySide(monster) && ally.id !== monster.id && canTakeTurn(ally) &&
    !combatConditions(ally).some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, ally, target) ?? Infinity) <= MELEE_REACH,
  );
}

function monsterAttackMode(
  state: CombatState, monster: Combatant, stats: Monster, target: Combatant, ranged?: MonsterRangedAttack,
   melee?: MonsterMeleeAttack | Monster, opportunity = false, protection = false,
): RollMode {
  const packTactics = stats.packTactics && allyThreatensTarget(state, monster, target);
  const distance = encounterEffectDistance(state, monster, target) ?? MELEE_REACH;
   const disadvantaged = Boolean(protection || underwaterDisadvantage(state, monster, ranged ?? { name: melee?.meleeName ?? stats.meleeName ?? "" }) ||
     (opportunity && target.escapeTheHorde) || (ranged && (distance > ranged.range || rangedAttackThreatened(state, monster))) ||
     diseaseAttackDisadvantage(monster, ranged ? "dex" : "str"));
  const reckless = stats.recklessAttack && !ranged && currentCombatant(state)?.id === monster.id;
  const frenzy = stats.bloodFrenzy && !ranged && target.hp < target.maxHp;
  const held = stats.advantageOnHeldTarget && !ranged && target.grapple?.sourceId === monster.id;
  const ambush = stats.ambusher && state.round === 1 && (target.surprisedAtStart || target.surprised);
  const assassinate = stats.assassinate && state.round === 1 && currentCombatant(state)?.id === monster.id &&
    state.combatants.indexOf(target) > state.turnIndex;
  return combatAttackMode(monster, target, packTactics || reckless || frenzy || held || ambush || assassinate, disadvantaged, distance, state);
}

function rollMonsterAttack(
   state: CombatState, monster: Combatant, stats: Monster, target: Combatant, rng: Rng, ranged?: MonsterRangedAttack,
   melee?: MonsterMeleeAttack, protection = false,
): D20Result {
  return rollD20((ranged ?? melee ?? stats).attackBonus + spellRollModifier(state, monster, rng),
     monsterAttackMode(state, monster, stats, target, ranged, melee, false, protection), rng);
}

function canUseMonsterAttack(state: CombatState, monster: Combatant, target: Combatant, weapon: MonsterAttack): boolean {
  if (sphereAround(state, monster) || sphereAround(state, target)) return false;
  const reach = "meleeReach" in weapon && typeof weapon.meleeReach === "number" ? weapon.meleeReach : MELEE_REACH;
  if (!("range" in weapon) && reach <= MELEE_REACH && monster.zoneId && target.zoneId &&
    lifeShellBlocks(state, monster, monster.zoneId, target.zoneId)) return false;
  if (weapon.proneTargetOnly && !combatConditions(target).includes("prone")) return false;
  if (weapon.requiresHeldOrIncapacitated && target.grapple?.sourceId !== monster.id &&
    canTakeCombatAction(target) && !combatConditions(target).includes("restrained")) return false;
  if (weapon.targetMaxSize && combatantSize(target) > creatureSizes.indexOf(weapon.targetMaxSize)) return false;
  if (weapon.sameZoneOnly && monster.zoneId !== target.zoneId) return false;
  if (weapon.cannotTargetHeld && target.grapple?.sourceId === monster.id) return false;
  if (!weapon.grapple) return true;
  if (weapon.damage === "0" && (target.grapple || monsterStats(target)?.conditionImmunities?.includes("grappled") ||
    (weapon.grapple.maxSize && combatantSize(target) > creatureSizes.indexOf(weapon.grapple.maxSize)))) return false;
  return target.grapple?.sourceId === monster.id || Boolean(weapon.grapple.allowAttackWhileFull) || canAddMonsterHold(state, monster, weapon.grapple);
}

function canAddMonsterHold(state: CombatState, monster: Combatant, grapple: NonNullable<MonsterAttack["grapple"]>): boolean {
  return state.combatants.filter(target => target.grapple?.sourceId === monster.id && !swallowedBy(target)).length < grapple.capacity;
}

export function canSwallow(state: CombatState, source: Combatant, target: Combatant) {
  const form = wildShapeStats(source) ?? monsterStats(source);
  return Boolean(form?.swallow && source.hp > 0 && !swallowedBy(source) && isCombatTarget(target) &&
    target.grapple?.sourceId === source.id && "escapeDc" in target.grapple && !swallowedBy(target) &&
    combatantSize(target) <= creatureSizes.indexOf(form.swallow.maxSize) &&
    (encounterEffectDistance(state, source, target) ?? 0) <= MELEE_REACH &&
    !state.combatants.some(actor => swallowedBy(actor) === source.id || swallowedBy(actor) === target.id));
}

export function swallowTarget(source: Combatant, target: Combatant): Combatant {
  if (!isCombatTarget(target) || !target.grapple || !("escapeDc" in target.grapple)) return target;
  return { ...clearGrapple(target), zoneId: source.zoneId, grapple: { sourceId: source.id, swallowed: true,
    escapeDc: target.grapple.escapeDc, reach: MELEE_REACH, restrains: true, blinds: true, slowsMovement: false } };
}

export function applyNaturalHold(state: CombatState, source: Combatant, target: Combatant, weapon: MonsterAttack) {
  const hold = weapon.grapple;
  if (!hold || !canTakeTurn(target) || target.grapple ||
    (wildShapeStats(target) ?? monsterStats(target))?.conditionImmunities?.includes("grappled") ||
    (hold.maxSize && combatantSize(target) > creatureSizes.indexOf(hold.maxSize)) ||
    !canAddMonsterHold(state, source, hold)) return target;
  return {
    ...target, conditions: [...new Set([...target.conditions, "grappled"])],
    grapple: { sourceId: source.id, escapeDc: hold.dc, reach: hold.reach, restrains: hold.restrains,
      blinds: hold.blinds, escapeDisadvantage: hold.escapeDisadvantage,
      slowsMovement: combatantSize(source) - combatantSize(target) < 2 },
  };
}

export function matchesBeastHold(source: Combatant, grapple: NonNullable<Combatant["grapple"]>) {
  if (!("escapeDc" in grapple) || grapple.engulfed || grapple.swallowed) return false;
  const form = wildShapeStats(source);
  return [form, ...(form?.alternateMelee ?? [])].some(attack => {
    const hold = attack?.grapple;
    return hold && hold.dc === grapple.escapeDc && hold.reach === grapple.reach && hold.restrains === grapple.restrains &&
      Boolean(hold.blinds) === Boolean(grapple.blinds) && Boolean(hold.escapeDisadvantage) === Boolean(grapple.escapeDisadvantage);
  });
}

export function attackPoison(state: CombatState, source: Combatant, target: Combatant, weapon: MonsterAttack, rng: Rng,
   heroSaveModifier?: HeroSaveModifier, difficulty?: CampaignDifficulty, cuttingDamage?: CuttingDamage) {
  if (!weapon.poison || hasPoisonImmunity(target)) return;
  const { dc, damage, negatedOnSave } = weapon.poison;
  const save = combatSavingThrow(state, target, {
    modifier: (heroSaveModifier?.(target, "con") ?? 0) + auraOfProtectionBonus(state, target), dc,
    mode: combatSaveMode(target, "con",
      source.kind === "pc" || weapon.venom?.dc === dc || target.lineage?.key === "hill_dwarf" ? "poison" : undefined),
    rng, lucky: hasHalflingLuck(target.lineage),
  });
   const roll = cuttingDamage?.poisonRoll ?? rollExpression(damage, rng);
   const raw = monsterAttackDamage(Math.max(0, roll.total - (cuttingDamage?.poisonPenalty ?? 0)), difficulty);
  return { save, roll, amount: save.success ? negatedOnSave ? 0 : Math.floor(raw / 2) : raw };
}

export function attackKnockdown(state: CombatState, target: Combatant, wounded: Combatant, weapon: MonsterAttack,
  rng: Rng, heroSaveModifier?: HeroSaveModifier, charge?: Monster["charge"]) {
  const dc = charge?.dc ?? weapon.knockdownDc;
  if (!dc || wounded.hp <= 0 ||
    (weapon.knockdownMaxSize && combatantSize(target) > creatureSizes.indexOf(weapon.knockdownMaxSize))) return;
  const canFall = !wounded.conditions.includes("prone") &&
    !(wildShapeStats(target) ?? monsterStats(target))?.conditionImmunities?.includes("prone");
  if (!canFall && !charge?.pushFeet) return;
  const save = automaticallyFailsCombatSave(target, "str") ? null : combatSavingThrow(state, target, {
    modifier: target.kind === "monster" ? monsterStats(target)?.saves?.str ?? 0
      : (heroSaveModifier?.(target, "str") ?? 0) + auraOfProtectionBonus(state, target),
    dc, mode: combatSaveMode(target, "str", "prone"), rng, lucky: hasHalflingLuck(target.lineage),
  });
  return { dc, save, fell: canFall && !save?.success };
}

function attackAilment(target: Combatant, weapon: MonsterAttack) {
  const spec = weapon.conditionOnHit;
  if (!spec) return undefined;
  const stats = monsterStats(target);
  if (spec.effect === "ghoul_claws" && (target.elf || stats?.creatureType === "undead")) return undefined;
  if (spec.effect === "ghast_claws" && stats?.creatureType === "undead") return undefined;
  if (spec.effect === "cockatrice_bite" && (stats?.conditionImmunities?.includes("petrified") ||
    target.monsterAilments?.some(({ effect }) => effect === spec.effect))) return undefined;
  const condition = spec.effect === "cockatrice_bite" ? "restrained" as const : "paralyzed" as const;
  return stats?.conditionImmunities?.includes(condition) ? undefined : { ...spec, condition };
}

function monsterDamageExpression(monster: Combatant, weapon: MonsterAttack): string {
  const swarm = monsterStats(monster)?.swarm;
  return swarm && monster.hp * 2 <= monster.maxHp ? swarm.weakenedDamage : weapon.damage;
}

export function monsterParryBonus(state: CombatState, defender: Combatant, attacker: Combatant, attack: D20Result, ac: number): number {
  const bonus = monsterStats(defender)?.parryBonus ?? 0;
  return bonus && attackHits(attack, ac) && !attackHits(attack, ac + bonus) &&
    canReact(defender) && canSeeCombatant(state, defender, attacker) ? bonus : 0;
}

export function chargeOnHit(state: CombatState, monster: Combatant, weapon: MonsterAttack, target: Combatant) {
  const stats = wildShapeStats(monster) ?? monsterStats(monster);
  const from = state.turn?.chargeFrom;
  if (!stats?.charge || stats !== weapon || !from || currentCombatant(state)?.id !== monster.id) return;
  const traveled = encounterEffectDistance(state, { ...monster, zoneId: from }, monster);
  const before = encounterEffectDistance(state, { ...monster, zoneId: from }, target);
  const after = encounterEffectDistance(state, monster, target);
  if (traveled !== null && Number.isFinite(traveled) && traveled >= stats.charge.feet && after !== null &&
    Number.isFinite(after) && before === traveled + after) return stats.charge;
}

export function mirrorImageTarget(state: CombatState, attacker: Combatant, target: Combatant, rng: Rng = defaultRng) {
  if (antimagicAt(state, target.zoneId)) return undefined;
  const image = target.mirrorImage;
  if (!image || image.expiresRound <= state.round || !canSeeCombatant(state, attacker, target, false) ||
    canUseBlindsight(state, attacker, target) || canUseTruesight(state, attacker, target)) return undefined;
  const roll = rollDie(20, rng);
  return roll >= (image.duplicates === 3 ? 6 : image.duplicates === 2 ? 8 : 11) ? image : undefined;
}

export function hitMirrorImage(target: Combatant, rolled: D20Result, image: NonNullable<Combatant["mirrorImage"]>) {
  const hit = attackHits(rolled, image.armorClass);
  const wounded = !hit ? target : {
    ...target, mirrorImage: image.duplicates > 1 ? { ...image, duplicates: image.duplicates - 1 } : undefined,
  };
  return { wounded, summary: hit ? "destroys a Mirror Image duplicate" : "misses a Mirror Image duplicate" };
}

function monsterCriticalOnHit(monster: Combatant, target: Combatant, distance: number) {
  return conditionCriticalOnHit(target, distance) || Boolean(monsterStats(monster)?.assassinate && target.surprised);
}

function applyMonsterAttack(
  state: CombatState, monster: Combatant, weapon: MonsterAttack, target: Combatant, rolled: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty,
  uncannyDodge = false,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  image: Combatant["mirrorImage"] | null = mirrorImageTarget(state, monster, target, rng),
  meleeHit?: boolean,
  deflect?: Character,
   focusHero?: DamageReactionOffer["findHero"],
   cuttingDamage?: CuttingDamage,
) {
  const stats = monsterStats(monster);
  const ranged = stats?.rangedAttack === weapon ? stats.rangedAttack : undefined;
  if (ranged && (windWallDeflects(state, monster, target, ranged.name) ||
    prismaticBarrier(state, monster.zoneId, target.zoneId, ranged.magicalWeapon ? 2 : 1))) {
    const action: MonsterTurnAction = {
      monsterId: monster.id, monsterName: monster.name, targetId: target.id, targetName: target.name,
      attack: { attack: rolled, targetAc: combatArmorClass(state, target, monster), hit: false, critical: false, criticalMiss: false, damage: null },
      damage: 0, targetHp: target.hp, targetMaxHp: target.maxHp, downed: target.hp === 0,
    };
     return { action, summary: "The barrier deflects the projectile.", wounded: target, attacker: monster };
  }
  if (image) {
    const { wounded, summary } = hitMirrorImage(target, rolled, image);
    const action: MonsterTurnAction = {
      monsterId: monster.id, monsterName: monster.name, targetId: target.id, targetName: target.name,
      attack: { attack: rolled, targetAc: image.armorClass, hit: false, critical: false, criticalMiss: rolled.natural === 1, damage: null },
      damage: 0, targetHp: target.hp, targetMaxHp: target.maxHp, downed: target.hp === 0,
    };
    return { action, summary, wounded, attacker: monster };
  }
  const distance = encounterEffectDistance(state, monster, target) ?? (weapon === stats?.rangedAttack ? Infinity : MELEE_REACH);
   const attack = resolveRolledAttack(rolled, combatArmorClass(state, target, monster),
     monsterDamageExpression(monster, weapon), rng, monsterCriticalOnHit(monster, target, distance),
     { damageRoll: cuttingDamage?.roll });
  const strength = abilityModifier(stats?.strength ?? 10);
  const dexterity = abilityModifier(stats?.dex ?? 10);
  const enfeebled = stats && combatConditions(monster).includes("enfeebled") &&
    parseDice(weapon.damage)?.modifier === strength && (!("range" in weapon) || strength !== dexterity);
   const weaponDamageMultiplier = enfeebled ? 0.5 : 1;
  const sizeDamage = attack.hit && stats ? sizeChangedWeaponDamage(monster, attack.critical, rng) : 0;
   const rawDamage = Math.max(cuttingDamage?.penalty ? 0 : sizeDamage < 0 ? 1 : 0,
     (attack.damage?.total ?? 0) + sizeDamage - (cuttingDamage?.penalty ?? 0));
  const reduction = deflect && ranged && attack.hit
    ? rollDice(1, 10, abilityModifier(deflect.abilities.dex) + deflect.level, rng) : undefined;
  const reduce = (amount: number) => Math.max(0, amount - (reduction?.total ?? 0));
  const baseDamage = Math.floor(monsterAttackDamage(rawDamage, difficulty) * weaponDamageMultiplier);
  const reduced = reduce(baseDamage);
  let remaining = reduced;
  const afterAttack = consumeAttackAdvantages(state, monster, target);
  const nonmagical = !weapon.magicalWeapon;
  const weaponDamage = damageAfterResistance(afterAttack, reduced, weapon.damageType, state, nonmagical);
   const { charge, martialAdvantage, surpriseAttack, sneakAttack } = attack.hit
     ? monsterBonusDamage(state, monster, target, weapon, rolled) : {};
  const bonusDamage = charge?.damage ?? martialAdvantage ?? surpriseAttack ?? sneakAttack;
  let extraDamage: MonsterTurnAction["extraDamage"];
  let extraHealing = 0;
  if (bonusDamage) {
    const roll = rollAttackDamage(bonusDamage, attack.critical, rng);
    const combined = monsterAttackDamage(rawDamage + roll.total, difficulty);
    remaining = reduce(Math.floor(combined * weaponDamageMultiplier));
    const combinedDamage = damageAfterResistance(afterAttack, remaining, weapon.damageType, state, nonmagical);
    extraDamage = { type: weapon.damageType, roll, damage: combinedDamage - weaponDamage };
   } else if (attack.hit && weapon.extraDamage) {
    const type = weapon.extraDamage.damageType;
     const roll = cuttingDamage?.extraRoll ?? rollAttackDamage(weapon.extraDamage.damage, attack.critical, rng);
     const raw = monsterAttackDamage(Math.max(0, roll.total - (cuttingDamage?.extraPenalty ?? 0)), difficulty);
    const amount = Math.max(0, Math.floor(raw * weaponDamageMultiplier) - Math.max(0, (reduction?.total ?? 0) - baseDamage));
    remaining += amount;
    extraHealing = damageAbsorption(target, type, amount);
     extraDamage = { type, roll, damage: damageAfterResistance(target, amount, type, state, nonmagical) };
  }
   if (attack.hit && !extraDamage && monster.summoned?.spell === "find_steed" && hasConcentrationWard(state, monster, "divine_favor")) {
    const roll = rollAttackDamage("1d4", attack.critical, rng);
    extraDamage = { type: "radiant", roll, damage: damageAfterResistance(target, roll.total, "radiant", state, false) };
  }
  const sharesPoisonSave = weapon.venom && weapon.venom.dc === weapon.poison?.dc;
   const venomRoll = attack.hit ? attackPoison(state, monster, target, weapon, rng, heroSaveModifier, difficulty, cuttingDamage) : undefined;
  const poison = venomRoll && { save: venomRoll.save, roll: venomRoll.roll,
    damage: damageAfterResistance(target, venomRoll.amount, "poison", state) };
  const radiant = weapon.damageType === "radiant" || (extraDamage?.type === "radiant" && extraDamage.damage > 0);
   const attackDamage = weaponDamage + (extraDamage?.damage ?? 0);
   const combinedDamage = (uncannyDodge ? Math.floor(attackDamage / 2) : attackDamage) + (poison?.damage ?? 0);
   const aftermath = applyCombatImpact(afterAttack, combinedDamage, attack.critical, rng,
    radiant, stopsRegeneration(target, weapon.damageType, weaponDamage) || stopsRegeneration(target, extraDamage?.type, extraDamage?.damage ?? 0), {
      state, focusHero, focusSourceId: monster.id, healing: damageAbsorption(target, weapon.damageType, reduced) + extraHealing,
      fireDamage: (weapon.damageType === "fire" && weaponDamage > 0) || (extraDamage?.type === "fire" && extraDamage.damage > 0),
    });
  const { concentration, damage } = aftermath;
  const knockdown = attack.hit ? attackKnockdown(state, target, aftermath.target, weapon, rng, heroSaveModifier, charge) : undefined;
  const failedKnockdown = knockdown && !knockdown.save?.success;
  const fell = knockdown?.fell;
  const push = failedKnockdown && charge?.pushFeet && state.turn?.chargeFrom
    ? pushFromArea(state, { ...monster, zoneId: state.turn.chargeFrom }, aftermath.target, "", charge.pushFeet) : null;
  let wounded = push ? push.target : aftermath.target;
  if (fell) wounded = { ...wounded, conditions: [...wounded.conditions, "prone"] };
   const poisonCanDrop = (poison?.damage ?? 0) > 0 && combinedDamage - (poison?.damage ?? 0) <
     hitPointsBeforeDrop(target);
   const stabilized = applyParalyticBite(state, target, wounded,
     weapon.paralyticOnZero === "hit" || (weapon.paralyticOnZero === "poison" && poisonCanDrop));
   const paralyzed = stabilized !== wounded;
   wounded = stabilized;
  let ailment: MonsterTurnAction["ailment"];
  const affliction = attack.hit && wounded.hp > 0 ? attackAilment(wounded, weapon) : undefined;
  if (affliction) {
    const { effect, condition, dc } = affliction;
    const modifier = target.kind === "monster" ? monsterStats(target)?.saves?.con ?? 0 : heroSaveModifier?.(target, "con") ?? 0;
    const save = combatSavingThrow(state, target, { modifier: modifier + auraOfProtectionBonus(state, target), dc, mode: combatSaveMode(target, "con",
      effect === "cockatrice_bite" || effect === "paralyzing_touch" ? "spell" : undefined), rng, lucky: hasHalflingLuck(target.lineage) });
    const resisted = useLegendaryResistance(wounded, save);
    wounded = resisted.target;
    ailment = { save: resisted.save ?? save, ...(resisted.success ? {} : { condition }) };
    if (!resisted.success) wounded = inflictMonsterAilment(wounded, { effect, condition, dc, saveModifier: modifier,
      expiresRound: state.round + (effect === "cockatrice_bite" ? 2 : 10) });
  }
  let venom: MonsterTurnAction["venom"];
  const susceptibleToVenom = wounded.hp > 0 || ((weapon.venom?.repeatSave || weapon.venom?.persistent) &&
    wounded.kind === "pc" && lifeAtZero(wounded)?.status !== "dead");
  if (attack.hit && weapon.venom && susceptibleToVenom && !hasPoisonImmunity(wounded) && !combatConditions(wounded).includes("petrified") &&
    !monsterStats(wounded)?.conditionImmunities?.includes("poisoned")) {
    const { dc, rounds: normalRounds, unconsciousMargin, unconsciousMinutes, wakesOnDamage, repeatSave, blocksHealing, persistent, ongoingDamage } = weapon.venom;
    const modifier = target.kind === "monster" ? monsterStats(target)?.saves?.con ?? 0 : heroSaveModifier?.(target, "con") ?? 0;
    const sharedSave = sharesPoisonSave && poison?.save;
    const save = sharedSave || combatSavingThrow(state, target, { modifier: modifier + auraOfProtectionBonus(state, target),
      dc, mode: combatSaveMode(target, "con", "poison"), rng, lucky: hasHalflingLuck(target.lineage) });
    const unconscious = !save.success && unconsciousMargin !== undefined && save.total <= dc - unconsciousMargin;
    const rounds = save.success ? 0 : unconscious && unconsciousMinutes ? rollExpression(unconsciousMinutes, rng).total * 10 : normalRounds ?? 0;
    venom = { save, rounds, unconscious, ...(sharedSave && { sharedSave: true }) };
    if (!save.success && repeatSave) {
      const existing = wounded.repeatingPoison;
      if (ongoingDamage || ((blocksHealing || !existing?.blocksHealing) && !existing?.ongoingDamage)) {
        wounded = { ...wounded, repeatingPoison: { expiresRound: persistent ? undefined : state.round + rounds,
          dc, saveModifier: modifier, blocksHealing, ongoingDamage } };
      }
    } else if (!save.success && persistent) {
      wounded = { ...wounded, persistentPoison: true };
    } else if (!save.success) {
      const expiresRound = state.round + rounds;
      wounded = {
        ...wounded,
        venom: {
          ...wounded.venom,
          expiresRound: Math.max(wounded.venom?.expiresRound ?? 0, expiresRound),
          unconsciousUntilRound: unconscious && !wakesOnDamage
            ? Math.max(wounded.venom?.unconsciousUntilRound ?? 0, expiresRound) : wounded.venom?.unconsciousUntilRound,
          sleepUntilRound: unconscious && wakesOnDamage
            ? Math.max(wounded.venom?.sleepUntilRound ?? 0, expiresRound) : wounded.venom?.sleepUntilRound,
        },
        ...(unconscious && { concentration: undefined, conditions: [...new Set([...wounded.conditions, "prone"])] }),
      };
    }
  }
  const held = attack.hit ? applyNaturalHold(state, monster, wounded, weapon) : wounded;
  const hold = held !== wounded ? weapon.grapple : undefined;
  wounded = held;
  let slaying: MonsterTurnAction["slaying"];
  if (attack.hit && weapon.slaying && isCombatTarget(wounded) && wounded.hp <= weapon.slaying.hpLimit) {
    const rolledSave = combatSavingThrow(state, target, {
      modifier: target.kind === "monster" ? monsterStats(target)?.saves?.con ?? 0
        : (heroSaveModifier?.(target, "con") ?? 0) + auraOfProtectionBonus(state, target),
      dc: weapon.slaying.dc, mode: combatSaveMode(wounded, "con", "spell"), rng, lucky: hasHalflingLuck(target.lineage),
    });
    const resisted = useLegendaryResistance(wounded, rolledSave);
    wounded = resisted.target;
    const warded = !resisted.success && wounded.deathWardExpiresRound !== undefined;
    const killed = !resisted.success && !warded;
    if (warded) wounded = { ...wounded, deathWardExpiresRound: undefined };
    if (killed) wounded = killCombatant(wounded);
    slaying = { save: resisted.save, killed, warded };
  }
  const summary = attack.hit
    ? `HIT${attack.critical ? " (CRITICAL)" : ""} for ${damage} damage; ${target.name} is at ${wounded.hp}/${wounded.maxHp}${wounded.hp === 0 ? " and falls" : ""}`
    : "MISS";
  const action: MonsterTurnAction = {
    monsterId: monster.id,
    monsterName: monster.name,
    targetId: target.id,
    targetName: target.name,
    attack,
    damage,
    ...(reduction && deflect && { deflection: { roll: reduction,
      caught: remaining === 0 && canCatchMissile(state, deflect, monster, target) } }),
    ...(aftermath.absorbed && { absorbed: aftermath.absorbed }),
    ...(aftermath.relentlessRage && { relentlessRage: aftermath.relentlessRage }),
    ...(poison && { poison }),
    ...(venom && { venom }),
    ...(ailment && { ailment }),
    ...(slaying && { slaying }),
    ...(surpriseAttack && { surpriseAttack: true }),
    ...(sneakAttack && { sneakAttack: true }),
    ...(extraDamage && { extraDamage }),
    ...(hold && { grapple: { escapeDc: hold.dc, restrained: hold.restrains } }),
    targetHp: wounded.hp,
    targetMaxHp: wounded.maxHp,
    downed: wounded.hp === 0,
    ...(concentration && { concentration }),
    ...(knockdown && { knockdown }),
  };
  const effect = knockdown ? ` ${target.name} ${fell ? "falls prone" : "stays standing"} (${knockdown.save
    ? `Strength ${knockdown.save.total}` : "automatic failure"} vs DC ${knockdown.dc}).` : "";
  const poisonLog = poison ? ` ${target.name} takes ${poison.damage} of that damage as poison (Constitution ${poison.save.total} vs DC ${poison.save.dc}).` : "";
  const venomLog = venom?.sharedSave ? (venom.save.success ? "" : ` ${target.name} is poisoned.`)
    : venom ? ` ${target.name} ${venom.save.success ? "resists the venom" : venom.unconscious
      ? "falls unconscious and is poisoned" : "is poisoned"} (Constitution ${venom.save.total} vs DC ${venom.save.dc}).` : "";
  const secondary = extraDamage
    ? ` ${charge?.damage ? "Charge adds" : martialAdvantage ? "Martial Advantage adds" : surpriseAttack ? "Surprise Attack adds"
      : sneakAttack ? "Sneak Attack adds"
      : `${target.name} takes`} ${extraDamage.damage} of that damage as ${extraDamage.type}.` : "";
  const seized = hold ? ` ${target.name} is ${["grappled", ...(hold.restrains ? ["restrained"] : []), ...(hold.blinds ? ["blinded"] : [])].join(" and ")}.` : "";
  const paralysis = paralyzed ? ` ${target.name} is left stable, poisoned, and paralyzed.` : "";
  const ailmentLog = ailment ? ` ${target.name} ${ailment.condition ? `becomes ${ailment.condition}` : "resists the effect"} (Constitution ${ailment.save.total} vs DC ${ailment.save.dc}).` : "";
  const pushed = push ? ` ${target.name} is pushed ${push.feet} feet.` : "";
  const slayingLog = slaying?.save ? ` ${target.name} ${slaying.killed ? "dies" : slaying.warded
    ? "is saved by Death Ward" : "resists the slaying effect"} (Constitution ${slaying.save.total} vs DC ${slaying.save.dc}).` : "";
  const retaliation = attack.hit && (meleeHit ?? !ranged) ? retaliateFireShield(state, target, monster, rng) : undefined;
  const visible = breakSanctuary(retaliation?.attacker ?? monster);
  const dazzled = attack.hit && (meleeHit ?? !ranged) ? holyAuraFlare(state, visible, target, rng) : visible;
  return { wounded, action, attacker: dazzled, pendingFocus: aftermath.pendingFocus,
    summary: `${attack.attack.total} vs AC ${attack.targetAc} — ${summary}.${secondary}${poisonLog}${venomLog}${describeDamageEffects(target.name, aftermath)}${effect}${pushed}${seized}${paralysis}${ailmentLog}${slayingLog}${retaliation?.summary ?? ""}` };
}

/** This first reaction system covers automatic hostile monster attacks against voluntary PC movement. */
export function opportunityAttackers(state: CombatState, actor: Combatant, destination: string | null, mayTargetMount = false) {
  const mount = mountedSteed(state, actor);
  if (state.timeStop || !state.layout || actor.kind !== "pc" || !canTakeTurn(actor) ||
    (currentCombatant(state)?.id === actor.id && (mount ? state.turn?.steedAction === "disengage" : combatTurn(state).disengaged))) {
    return [];
  }
  const next = destination ? { ...actor, zoneId: destination } : null;
  type Threat = { enemy: Combatant; kind?: MonsterKey; weapon?: Monster | MonsterMeleeAttack; mountTarget?: Combatant };
  return state.combatants.flatMap<Threat>((enemy) => {
    const kind = enemy.monsterKind;
      if (partySide(enemy) ||
      !canReact(enemy) || enemy.bloodDrain ||
      (destination !== null && enemy.grapple?.sourceId === actor.id) ||
      (!canSeeCombatant(state, enemy, actor) && !(mayTargetMount && mount && canSeeCombatant(state, enemy, mount)))) {
      return [];
    }
    const before = encounterEffectDistance(state, enemy, actor) ?? Infinity;
    const after = next ? encounterEffectDistance(state, enemy, next) ?? Infinity : Infinity;
    if (!kind || !isMonsterKey(kind)) {
      return enemy.meleeReaches?.some((reach) => before <= reach && after > reach) ? [{ enemy }] : [];
    }
    const stats: Monster = BESTIARY[kind];
    if (stats.harmless) return [];
    const weapons = [stats, ...(stats.alternateMelee ?? [])];
    const weapon = weapons.find((option) => {
      const reach = option.meleeReach ?? MELEE_REACH;
      return before <= reach && after > reach && canSeeCombatant(state, enemy, actor) && canUseMonsterAttack(state, enemy, actor, option);
    });
    const mountWeapon = mayTargetMount && mount && destination !== null && canSeeCombatant(state, enemy, mount) && weapons.find(option => {
      const reach = option.meleeReach ?? MELEE_REACH;
      return before <= reach && after > reach && canUseMonsterAttack(state, enemy, mount, option);
    });
    if (mountWeapon && (!weapon || combatArmorClass(state, mount, enemy) < combatArmorClass(state, actor, enemy))) {
      return [{ enemy, kind, weapon: mountWeapon, mountTarget: mount }];
    }
    return weapon ? [{ enemy, kind, weapon }] : [];
  });
}

interface OpportunityAttack {
  action: MonsterTurnAction;
  log: string;
}

function reactToDeparture(
  state: CombatState, actor: Combatant, destination: string | null, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, readied?: ReadiedRoute,
) {
  const reactions: OpportunityAttack[] = [];
  let next = state;
  let mover = actor;
  let log: string | undefined;
  const departure = { kind: "departure", destination,
    readied: readied && { zoneIds: readied.zoneIds, movementSpent: readied.movementSpent, runUpFeet: readied.runUpFeet },
  } as const;
  for (const { enemy, kind, weapon, mountTarget } of opportunityAttackers(state, actor, destination, true)) {
    if (!kind || !weapon) continue;
    const target = mountTarget ? mountedSteed(next, mover) ?? mover : mover;
    const ward = sanctuaryDefense(next, enemy, target, rng);
    if (ward && !ward.success) {
      next = { ...next, combatants: next.combatants.map((entry) =>
        entry.id === enemy.id ? { ...breakSanctuary(enemy), reactionSpent: true } : entry) };
       continue;
     }
     const protection = !mountTarget && offerProtection(next, { attackerId: enemy.id, victimId: mover.id, departure }, offerDamage?.findHero);
     if (protection) return { mover, reactions, state: protection.state, log: protection.log ?? undefined };
    const rolled = rollD20(weapon.attackBonus + spellRollModifier(next, enemy, rng),
      monsterAttackMode(next, enemy, BESTIARY[kind], target, undefined, weapon, true), rng);
    const image = mirrorImageTarget(next, enemy, target, rng) ?? null;
     const pending = !mountTarget && !image && offerOffTurnAttackChoices(next, enemy, mover, weapon, rolled, { departure },
      rng, offerReaction, offerDamage);
    if (pending) {
      next = pending.state;
      log = pending.log ?? undefined;
      break;
    }
    const result = finishDepartureAttack(next, enemy, target, weapon, rolled, departure, rng, difficulty, heroSaveModifier, offerDamage, false, image);
    const interruptedMount = mountTarget && (!mountedSteed(result.state, mover) || result.mover.grapple);
    next = readied || interruptedMount ? result.state : offerReadyAfterOffTurnAttack(result.state, enemy.id,
      { readyDeparture: { ...departure, attackerId: enemy.id } });
    reactions.push({ action: result.action, log: result.log });
    if (target.id === mover.id) mover = result.mover;
    if (pendingCombatReaction(next)) break;
    if (interruptedMount || mover.hp <= 0 || mover.grapple) break;
  }
  return { mover, reactions, state: next, log };
}

export function canReleaseReadiedSpell(state: CombatState, actor: Combatant): boolean {
  return Boolean(actor.concentration?.readiedTrigger && canReact(actor) && !actor.rage &&
    !state.timeStop && !antimagicAt(state, actor.zoneId));
}

function finishDepartureAttack(
  state: CombatState, enemy: Combatant, mover: Combatant, weapon: Monster | MonsterMeleeAttack, rolled: D20Result,
  departure: Extract<DamageReactionContinuation, { kind: "departure" }>, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
    uncannyDodge = false, image: Combatant["mirrorImage"] | null = null,
   cuttingDamage?: CuttingDamage,
) {
  const { action, summary, wounded, attacker, pendingFocus } =
    applyMonsterAttack(state, enemy, weapon, mover, rolled, rng, difficulty, uncannyDodge, heroSaveModifier, image,
       undefined, undefined, offerDamage?.findHero, cuttingDamage);
  const attaches = canTakeTurn(attacker) && monsterStats(enemy)?.bloodDrain && action.attack.hit && lifeAtZero(wounded)?.status !== "dead";
  const spent = { ...clearMockery(revealCombatant(attacker)), reactionSpent: true,
    ...(action.surpriseAttack && { surpriseAttackSpent: true as const }),
    ...(attaches && { zoneId: mover.zoneId, bloodDrain: { targetId: mover.id, drained: 0 } }) };
  const hitState = { ...state, combatants: state.combatants.map(entry =>
    entry.id === wounded.id ? wounded : entry.id === spent.id ? spent : entry) };
  const next = updateGrapples(resolveMountDisplacement(state, hitState, rng, heroSaveModifier));
   const waiting = holdFocus(next, pendingFocus, departure, !image);
  return {
      state: waiting ?? offerDamage?.(next, enemy.id,
        [{ ...action, attackTarget: image ? undefined : true }], departure) ?? next,
    mover: wounded, action,
    log: `${enemy.name} makes an opportunity attack against ${mover.name}: ${summary}${attaches ? ` ${enemy.name} attaches.` : ""}`,
  };
}

export type DepartureResult =
  | { ok: true; state: CombatState; outcome: CombatOutcome; reactions: OpportunityAttack[]; log: string; areaEvents?: AreaEvent[] }
  | { ok: false; error: string };

type ReadiedRoute = Extract<DamageReactionContinuation, { kind: "readied-route" }>;
type MovementResult =
   | (Extract<DepartureResult, { ok: true }> & { pathCost?: number; runUpFeet?: ReadiedRoute["runUpFeet"] })
  | Extract<DepartureResult, { ok: false }>;

/** Preview a route without triggering hazards or spending the reaction. */
export function readiedMovementPaths(state: CombatState, actor: Combatant, zoneIds: string[]) {
  let preview = state;
  let mover = actor;
   let spent = 0;
   let runUpFeet = 0;
   for (const zoneId of zoneIds) {
     const step = moveCombatant(preview, mover, zoneId, spent, runUpFeet);
    if (!step.ok) return null;
    preview = step.state;
    mover = preview.combatants.find(({ id }) => id === mover.id)!;
     spent += step.cost;
     runUpFeet = step.runUpFeet;
  }
   return encounterDestinations(preview, mover, true, false, runUpFeet)
    .filter(({ moveCost, movement }) => moveCost + spent <= movement);
}

/** Preview ordinary movement only. Don't silently provoke an attack, cross
 * a spell area, drag a creature or choose a jump for the player. */
export function meleeApproach(state:CombatState,hero:Character,targetId:string) {
  const actor=currentCombatant(state);
  const target=state.combatants.find(c=>c.id===targetId);
  if(!state.active || !state.layout || !actor?.zoneId || actor.id!==hero.id || actor.kind!=="pc" ||
      !target?.zoneId || !canTakeCombatAction(actor) || pendingCombatReaction(state) || state.turn?.pendingAttack ||
      !controlAllows(state,"move") || !controlAllows(state,"attack",targetId) ||
      state.spellAreas?.length || mountedSteed(state,actor) || actor.wildShape ||
      combatTargetBlocker(state,actor,target)) return;
  const weapon=characterWeapon(hero,actor);
  const reach=weapon.reach??5;
  if(weapon.range || (encounterEffectDistance(state,actor,target)??0)<=reach) return;
  const expectedMovementSpent=state.turn?.movementSpent??0;
  const queue=[{state,cost:0,path:[] as string[],feet:0}];
  const visited=new Set<string>();
  while(queue.length) {
    queue.sort((a,b)=>a.cost-b.cost);
    const step=queue.shift()!;
    const mover=currentCombatant(step.state)!;
    if(!mover.zoneId || visited.has(mover.zoneId)) continue;
    visited.add(mover.zoneId);
    if((encounterEffectDistance(step.state,mover,target)??Infinity)<=reach &&
        !combatTargetBlocker(step.state,mover,target)) {
      return {path:step.path,cost:step.cost,feet:step.feet,expectedMovementSpent,
        destination:state.layout.zones.find(z=>z.id===mover.zoneId)!.name};
    }
    if(step.path.length>=32) continue;
    for(const edge of encounterDestinations(step.state,mover)) {
      if(visited.has(edge.zoneId) || edge.jumping || edge.moveCost>edge.movement ||
          opportunityAttackers(step.state,mover,edge.zoneId).length) continue;
      const moved=moveCombatant(step.state,mover,edge.zoneId);
      if(!moved.ok || moved.state.combatants.some((c,i)=>c.id!==actor.id && c.zoneId!==step.state.combatants[i].zoneId)) continue;
      queue.push({state:moved.state,path:[...step.path,edge.zoneId],cost:step.cost+moved.cost,feet:step.feet+moved.feet});
    }
  }
}

export function resolvePlayerMove(
  state: CombatState, actor: Combatant, destination: string, rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): DepartureResult {
  if (actor.kind !== "pc" || !canTakeCombatAction(actor) || currentCombatant(state)?.id !== actor.id) {
    return { ok: false, error: "Only the active hero can move." };
  }
  return resolveHeroMovement(state, actor, destination, undefined, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

export function resolveReadiedMove(
  state: CombatState, actor: Combatant, zoneIds: string[], rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): DepartureResult {
  if (!actor.readiedMove || actor.kind !== "pc" || !canReact(actor) || state.timeStop) {
    return { ok: false, error: "That movement reaction is no longer available." };
  }
  if (!zoneIds.length || !readiedMovementPaths(state, actor, zoneIds)) {
    return { ok: false, error: "Choose a connected route within the hero's movement speed." };
  }
  const mover = { ...actor, reactionSpent: true, readiedMove: undefined };
  const ready = { ...state, combatants: state.combatants.map((entry) => entry.id === actor.id ? mover : entry) };
  return followReadiedRoute(ready, { kind: "readied-route", moverId: mover.id, zoneIds, movementSpent: 0 },
    rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

function followReadiedRoute(
  state: CombatState, route: ReadiedRoute, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): Extract<DepartureResult, { ok: true }> {
  let next = state;
  let outcome = combatOutcome(state);
   let movementSpent = route.movementSpent;
   let runUpFeet = route.runUpFeet;
  const reactions: OpportunityAttack[] = [];
  const areaEvents: AreaEvent[] = [];
  const logs: string[] = [];
  let lastStep: Extract<MovementResult, { ok: true }> | undefined;
  for (const [index, zoneId] of route.zoneIds.entries()) {
    const actor = next.combatants.find(({ id }) => id === route.moverId);
    if (!actor || !canTakeCombatAction(actor) || outcome !== "ongoing") break;
    const step = resolveHeroMovement(next, actor, zoneId, {
       ...route, movementSpent, runUpFeet, zoneIds: route.zoneIds.slice(index + 1),
    }, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    if (!step.ok) {
      logs.push(`${actor.name}'s readied movement stops. ${step.error}`);
      break;
    }
    next = step.state;
    lastStep = step;
    reactions.push(...step.reactions);
    areaEvents.push(...(step.areaEvents ?? []));
    logs.push(...step.reactions.map(({ log }) => log), step.log);
    const waiting = pendingCombatReaction(next);
    outcome = waiting ? "ongoing" : combatOutcome(next);
    if (waiting || !step.pathCost || combatTurn(state).id !== combatTurn(next).id) break;
     movementSpent += step.pathCost;
     runUpFeet = step.runUpFeet;
  }
  return { ...lastStep, ok: true, state: { ...next, active: outcome === "ongoing" }, outcome, reactions, areaEvents,
    log: logs.filter(Boolean).join(" ") };
}

function resolveHeroMovement(
  state: CombatState, actor: Combatant, destination: string, route: ReadiedRoute | undefined, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): MovementResult {
   const move = moveCombatant(state, actor, destination, route?.movementSpent, route?.runUpFeet);
  if (!move.ok) return move;
  // A readied mover has spent their reaction, but can still make concentration choices.
  const reacted = reactToDeparture(state, actor, destination, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, route);
  if (pendingCombatReaction(reacted.state)) return { ok: true, ...reacted, log: reacted.log ?? "", outcome: "ongoing" };
  const active = currentCombatant(state);
  if (reacted.mover.hp <= 0) {
    return {
      ok: true,
      ...(active?.id === actor.id ? advanceTurn(reacted.state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage)
        : { state: reacted.state, outcome: combatOutcome(reacted.state) }),
      reactions: reacted.reactions,
      log: `${actor.name} falls before reaching ${move.destination}.`,
    };
  }
   const mount = mountedSteed(state, actor);
   const stoppedMount = mount && !mountedSteed(reacted.state, reacted.mover);
   const completed = stoppedMount ? { ok: false as const } : reacted.state !== state
     ? moveCombatant(reacted.state, reacted.mover, destination, route?.movementSpent, route?.runUpFeet) : move;
  const flying = encounterDestinations(reacted.state, reacted.mover, Boolean(route)).find(({ zoneId }) => zoneId === destination)?.flying ?? false;
   const remaining = completed.ok && route ? { ...route, movementSpent: route.movementSpent + completed.cost, runUpFeet: completed.runUpFeet } : undefined;
   const mountCrossing = completed.ok && mount ? greaseOnEntry(completed.state, mount, flying, move.feet, rng, heroSaveModifier) : undefined;
   const crossing = completed.ok ? greaseOnEntry(mountCrossing?.state ?? completed.state, actor, flying, move.feet, rng, heroSaveModifier,
    !flying && spellAreaAt(completed.state, destination, "grease") ? offerDamage?.findHero?.(actor.id) : undefined,
      remaining && { movementSpent: remaining.movementSpent, zoneIds: remaining.zoneIds, runUpFeet: remaining.runUpFeet }, mount?.id) : null;
  const advanced = crossing && !pendingCombatReaction(crossing.state)
    ? finishMovementHazards(reacted.state, crossing.state, move.feet, flying, remaining, rng, difficulty, heroSaveModifier, offerReaction, offerDamage)
    : { state: crossing?.state ?? reacted.state, outcome: "ongoing" as const };
  return {
    ok: true,
    ...advanced,
    reactions: reacted.reactions,
     ...(completed.ok && { pathCost: completed.cost, runUpFeet: completed.runUpFeet }),
     log: crossing ? `${actor.name} ${completed.ok && completed.jumping ? "jumps" : "moves"} ${move.feet} ft to ${move.destination}.${mountCrossing?.summary ?? ""}${crossing.summary}`
      : `${actor.name} no longer has enough movement to reach ${move.destination}.`,
  };
}

function finishMovementHazards(previous: CombatState, state: CombatState, feet: number, flying: boolean, route: ReadiedRoute | undefined,
  rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, resume?: HazardResume): TurnAdvanceResult {
  const moverId = route?.moverId ?? currentCombatant(state)!.id;
  const hazards = applyMovementHazards(previous, state, feet, flying, rng, heroSaveModifier, {
    moverId, cross: (current, from, prior) => runHazards(current, current.combatants.find(t => t.id === moverId)!,
       { trigger: "entry", from, feet, flying, readied: route && { movementSpent: route.movementSpent, zoneIds: route.zoneIds, runUpFeet: route.runUpFeet } },
      prior, rng, heroSaveModifier, offerDamage, resume),
  });
  if (hazards.state.pendingReaction) return { state: hazards.state, outcome: "ongoing", areaEvents: hazards.events };
  const movedState = updateHiding(hazards.state);
  const downed = (currentCombatant(previous)?.hp ?? 0) > 0 && currentCombatant(movedState)?.hp === 0;
  const continuation = downed ? { kind: "advance" as const } : route?.zoneIds.length ? route : undefined;
  const offered = offerDamageEvents(movedState, [...previousHits(resume), ...hazards.events], offerDamage, continuation);
  const advanced = downed && !pendingCombatReaction(offered) ? advanceTurn(offered, rng, difficulty, heroSaveModifier, offerReaction, offerDamage)
    : { state: offered, outcome: "ongoing" as const, areaEvents: undefined };
  const areaEvents = [...hazards.events, ...(advanced.areaEvents ?? [])];
  return { ...advanced, ...(areaEvents.length && { areaEvents }) };
}

export function resolveRetreat(
  state: CombatState, actor: Combatant, rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): DepartureResult {
  if (actor.kind !== "pc" || !canTakeCombatAction(actor) || currentCombatant(state)?.id !== actor.id) {
    return { ok: false, error: "Only the active hero can retreat." };
  }
  if (!isEncounterExit(state, actor)) {
    return { ok: false, error: "Move to a marked exit before retreating." };
  }
  const cost = retreatMovementCost(actor, state);
  if (remainingMovement(state, actor) < cost) {
    return { ok: false, error: `Retreat requires ${cost} ft of movement.` };
  }
  const reacted = reactToDeparture(state, actor, null, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  if (pendingCombatReaction(reacted.state)) return { ok: true, ...reacted, log: reacted.log ?? "", outcome: "ongoing" };
  const escaped = reacted.mover.hp > 0;
  if (escaped && remainingMovement(reacted.state, reacted.mover) < retreatMovementCost(reacted.mover, reacted.state)) {
    return { ok: true, state: reacted.state, outcome: "ongoing", reactions: reacted.reactions,
      log: `${actor.name} no longer has enough movement to retreat.` };
  }
  const after = escaped ? {
    ...reacted.state,
    combatants: reacted.state.combatants.map((combatant) =>
       combatant.id === actor.id ? { ...endRage(revealCombatant(combatant.wildShape?.magic ? revertWildShape(combatant) : combatant)), withdrawn: true,
        concentration: undefined, reckless: undefined } : combatant),
  } : reacted.state;
  return {
    ok: true,
     ...advanceTurn(updateGrapples(after), rng, difficulty, heroSaveModifier, offerReaction, offerDamage),
    reactions: reacted.reactions,
    log: escaped ? `${actor.name} retreats through the exit.` : `${actor.name} falls before escaping.`,
  };
}

function heroOpportunityAttackers(state: CombatState, monster: Combatant, zoneId: string): Combatant[] {
  if (!state.layout || combatTurn(state).disengaged) return [];
  const next = { ...monster, zoneId };
  const passed = combatTurn(state).opportunityPassed;
  return state.combatants.filter(hero => {
    const reach = hero.wildShape ? wildShapeStats(hero)?.meleeReach ?? MELEE_REACH
      : hero.pactWeapon && hero.antimagicSuppressed ? MELEE_REACH : hero.weaponReach ?? MELEE_REACH;
     return canUseAttackReaction(hero) && !wildShapeStats(hero)?.harmless && !passed?.includes(hero.id) && canSeeCombatant(state, hero, monster) &&
      (encounterEffectDistance(state, hero, monster) ?? Infinity) <= reach &&
      (encounterEffectDistance(state, hero, next) ?? Infinity) > reach;
  });
}

function approachHero(
  state: CombatState, monster: Combatant, heroes: Combatant[],
  canAttack: (state: CombatState, monster: Combatant) => boolean, offerOpportunity: ((hero: Combatant) => boolean) | undefined, rng: Rng,
) {
  const { layout } = state;
  if (!layout || !monster.zoneId || !heroes.length) return { state, monster, moved: 0, hazardLog: [] };
  const nearest = heroes.reduce((best, candidate) =>
    (encounterDistance(state, monster, candidate) ?? Infinity) <
      (encounterDistance(state, monster, best) ?? Infinity) ? candidate : best,
  );
  if (!nearest.zoneId) return { state, monster, moved: 0, hazardLog: [] };
  const targetZone = nearest.zoneId;
  return moveMonsterAlongPaths(state, monster, (position, actor, paths) => {
    if (!actor.zoneId) return;
    const distance = encounterMovementDistance(position, actor, actor.zoneId, targetZone);
    return paths.map((path) => ({ path, remaining: encounterMovementDistance(position, actor, path.zoneId, targetZone) }))
      .filter(({ remaining }) => remaining < distance)
      .sort((a, b) => a.path.moveCost + a.remaining - (b.path.moveCost + b.remaining))[0]?.path;
  }, canAttack, offerOpportunity, rng);
}

function moveMonsterAlongPaths(
  state: CombatState, monster: Combatant,
  choosePath: (state: CombatState, actor: Combatant, paths: ReturnType<typeof encounterDestinations>) =>
    ReturnType<typeof encounterDestinations>[number] | undefined,
  done: (state: CombatState, actor: Combatant) => boolean,
  offerOpportunity: ((hero: Combatant) => boolean) | undefined, rng: Rng,
) {
  let nextState = state;
  let actor = monster;
  let moved = 0;
  const hazardLog: string[] = [];
  while (actor.zoneId) {
    const turn = combatTurn(nextState);
    const paths = encounterDestinations(nextState, actor).filter(({ moveCost, movement }) => moveCost <= movement);
    const path = turn.opportunityDestination ? paths.find(({ zoneId }) => zoneId === turn.opportunityDestination)
      : choosePath(nextState, actor, paths);
    if (!path) break;
    const evadesOpportunity = path.flying && monsterStats(actor)?.flyby;
    const reactor = !evadesOpportunity && offerOpportunity && heroOpportunityAttackers(nextState, actor, path.zoneId).find(offerOpportunity);
    const movementTrait = monsterStats(actor);
    const disengage = reactor && !actor.turnedUndead && (movementTrait?.nimbleEscape || movementTrait?.cunningAction) && spendBonusAction(turn);
    if (disengage && disengage.ok) {
      nextState = { ...nextState, turn: { ...disengage.turn, disengaged: true } };
    } else if (reactor) {
      return {
        state: {
          ...nextState,
          turn: { ...turn, opportunityDestination: path.zoneId },
          pendingReaction: { kind: "opportunity" as const, id: randomId(), attackerId: actor.id, targetId: reactor.id },
        },
        monster: actor,
        moved,
        hazardLog,
      };
    }
    const move = moveCombatant(nextState, actor, path.zoneId);
    if (!move.ok) break;
    const crossed = applyMovementHazards(nextState, greaseOnEntry(move.state, actor, path.flying, move.feet, rng).state, move.feet, path.flying, rng);
     nextState = offerReadyAfterMovement(nextState, updateHiding(crossed.state), actor);
    hazardLog.push(...crossed.events.map(({ summary }) => summary));
    actor = nextState.combatants[nextState.turnIndex];
    moved += move.feet;
     if (pendingCombatReaction(nextState) || actor.hp <= 0 || done(nextState, actor)) break;
  }
  return { state: nextState, monster: actor, moved, hazardLog };
}

function resolveTurnedUndeadTurn(
  state: CombatState, monster: Combatant, rng: Rng, advance: AdvanceEncounterTurn, offerOpportunity?: (hero: Combatant) => boolean,
  sourceId = monster.turnedUndead?.sourceId,
): MonsterTurnResult {
  const source = state.combatants.find((actor) => actor.id === sourceId && isCombatTarget(actor));
  if (state.turn?.turnedUndeadFlight && !source) {
    return { ...advance(state), action: null, log: `${monster.name} stops fleeing; its Dash is already spent.` };
  }
  if (!state.layout || !source) {
    return { ...advance(state), action: null, log: `${monster.name} spends its turn trying to flee.` };
  }

  const continuing = Boolean(state.turn?.turnedUndeadFlight);
  const dashing = continuing ? state : {
    ...state, turn: dashTurn({ ...combatTurn(state), action: "other", turnedUndeadFlight: true }),
  };
  const flight = moveMonsterAlongPaths(dashing, monster, (position, actor, paths) => {
    const distance = encounterDistance(position, source, actor) ?? 0;
    return paths.map((path) => ({ path, distance: encounterDistance(position, source, { ...actor, zoneId: path.zoneId }) ?? 0 }))
      .filter((option) => option.distance > distance)
      .sort((a, b) => b.distance - a.distance || a.path.moveCost - b.path.moveCost)[0]?.path;
  }, () => false, offerOpportunity, rng);
  if (flight.state.pendingReaction) {
    return { state: flight.state, outcome: "ongoing", action: null,
      log: [...flight.hazardLog, `${monster.name} tries to flee from ${source.name}.`].join(" ") };
  }
  if (flight.moved || continuing) {
    return { ...advance(flight.state), action: null,
      log: [flight.moved ? `${monster.name} flees ${flight.moved} ft from ${source.name}.` : `${monster.name} finishes fleeing.`,
        ...flight.hazardLog].join(" ") };
  }
  const dodging = { ...state, combatants: state.combatants.map((actor) =>
    actor.id === monster.id ? { ...actor, conditions: [...new Set([...actor.conditions, "dodging"])] } : actor) };
  return { ...advance(dodging), action: null, log: `${monster.name} cannot move farther away and Dodges.` };
}

function monsterKnowsTarget(state: CombatState, monster: Combatant, target: Combatant): boolean {
  return canLocateCombatant(state, monster, target);
}

function breathTargets(state: CombatState, monster: Combatant, aim: Combatant, breath: MonsterBreath, toward?: string): Combatant[] {
  if (breath.visibleTargets) {
    return [aim, ...state.combatants.filter(({ id }) => id !== aim.id)].filter((target) =>
       partySide(target) !== partySide(monster) && canTakeTurn(target) && canSeeCombatant(state, monster, target) &&
      (encounterEffectDistance(state, monster, target) ?? 0) <= breath.range).slice(0, breath.visibleTargets);
  }
  if (!state.layout) return [aim];
  if (breath.radius !== undefined) {
    const radius = breath.radius;
    return state.combatants.filter((target) => isCombatTarget(target) &&
      (encounterEffectDistance(state, aim, target) ?? Infinity) <= radius);
  }
  const zones = breath.shape && monster.zoneId && toward
    ? directionalAreaZoneIds(state.layout, monster.zoneId, toward, { shape: breath.shape, length: breath.range })
    : [aim.zoneId];
  return state.combatants.filter((target) =>
    target.id !== monster.id && !swallowedBy(target) && zones.includes(target.zoneId) && isCombatTarget(target));
}

function breathSaveModifier(
  state: CombatState, monster: Combatant, target: Combatant, ability: Ability,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): number {
  const modifier = target.kind === "pc" ? heroSaveModifier?.(target, ability) ?? 0 : monsterStats(target)?.saves?.[ability] ?? 0;
  return modifier + auraOfProtectionBonus(state, target) + (ability === "dex" ? encounterCoverBonus(state, monster, target) : 0);
}

function d20SuccessChance(needed: number, mode: RollMode, attack = false): number {
  const minimum = attack ? 2 : 1;
  const maximum = attack ? 20 : 21;
  const chance = (21 - Math.min(maximum, Math.max(minimum, needed))) / 20;
  if (mode === "advantage") return 1 - (1 - chance) ** 2;
  if (mode === "disadvantage") return chance ** 2;
  return chance;
}

function averageMonsterDamage(expression: string, difficulty?: CampaignDifficulty): number {
  if (/^\d{1,3}$/.test(expression)) return monsterAttackDamage(Number(expression), difficulty);
  const dice = parseDice(expression);
  if (!dice) throw new Error(`Invalid monster damage expression "${expression}".`);
  return monsterAttackDamage(dice.count * (dice.sides + 1) / 2 + dice.modifier, difficulty);
}

const monsterTactics = {
  story: { finishing: 0, concentration: 0, recharge: 0.4, control: 0.4 },
  standard: { finishing: 6, concentration: 2, recharge: 0.85, control: 1 },
  challenging: { finishing: 10, concentration: 4, recharge: 1, control: 1.3 },
} satisfies Record<CampaignDifficulty, { finishing: number; concentration: number; recharge: number; control: number }>;

// Compare the value of denying a turn with the expected damage of an attack.
const monsterSpellControlValue: Readonly<Record<string, number>> = { paralyzed: 24, stunned: 20 };

function damageValue(target: Combatant, damage: number, tactics: (typeof monsterTactics)[CampaignDifficulty]): number {
  if (damage <= 0) return 0;
  // Finishing a wounded foe or forcing a concentration check can swing the fight.
  return Math.min(target.hp, damage) + (damage >= target.hp ? tactics.finishing : 0) +
    (target.concentration ? tactics.concentration : 0);
}

type MonsterActionChoice = {
  target: Combatant;
  score: number;
  ranged?: MonsterRangedAttack;
  meleeOption?: number;
  breath?: MonsterBreath;
  breathAimZone?: string;
  engulf?: Monster["engulf"];
  deathGlareDc?: number;
  cast?: MonsterSpellChoice;
};

function monsterSpellAttackMode(state: CombatState, caster: Combatant, target: Combatant, protection = false): RollMode {
  return combatAttackMode(caster, target, false, protection, encounterEffectDistance(state, caster, target) ?? MELEE_REACH, state);
}

function directSpellSaveModifier(
  state: CombatState, caster: Combatant, target: Combatant, spell: Spell, ability: Ability,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): number {
  const cover = ability === "dex" && spell.key !== "sacred_flame" ? encounterCoverBonus(state, caster, target) : 0;
  return (heroSaveModifier?.(target, ability) ?? 0) + cover + auraOfProtectionBonus(state, target);
}

function chooseMonsterAction(
  state: CombatState, monster: Combatant, stats: Monster, difficulty = DEFAULT_CAMPAIGN_DIFFICULTY,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): MonsterActionChoice | undefined {
  const targets = state.combatants.filter((target) =>
     partySide(target) && canTakeTurn(target) && monsterKnowsTarget(state, monster, target));
  const engulf = stats.engulf;
  const victim = engulf && targets.find((target) => target.zoneId === monster.zoneId && canEngulf(state, monster, target));
  if (victim && engulf) return { target: victim, score: 0, engulf };
  const deathGlareDc = stats.deathGlareDc;
  const frightened = deathGlareDc && targets.find((target) => combatConditions(target, state).includes("frightened") &&
    canSeeCombatant(state, monster, target) && canSeeCombatant(state, target, monster) &&
    (encounterEffectDistance(state, monster, target) ?? 0) <= 30);
  if (frightened && deathGlareDc) return { target: frightened, score: 0, deathGlareDc };
  const tactics = monsterTactics[difficulty];
  const attacksUsed = state.turn?.monsterAttacks ?? 0;
  if (stats.hydraHeads && attacksUsed >= meleeAttackCount(stats, monster)) return undefined;
  if (attacksUsed && stats.breathAfterMelee) {
    return !monster.breathSpent && stats.breath
      ? chooseMonsterBreath(state, monster, stats.breath, targets, difficulty, heroSaveModifier) : undefined;
  }
  const followUpTargetId = state.turn?.monsterFollowUpTargetId;
  const rangedVolley = state.turn?.monsterRangedVolley;
  const sequence = stats.meleeSequence?.slice(attacksUsed);
  const first = sequence?.[0];
  const weaponOptions: Pick<MonsterActionChoice, "ranged" | "meleeOption">[] = rangedVolley ? [] : [
    { meleeOption: first !== undefined && first >= 0 ? first : undefined },
  ];
  if (!rangedVolley && stats.meleeFallback !== undefined) weaponOptions.push({ meleeOption: stats.meleeFallback });
  if (!attacksUsed && !sequence) stats.alternateMelee?.forEach((_, meleeOption) => weaponOptions.push({ meleeOption }));
  if ((!attacksUsed || rangedVolley) && state.layout && stats.rangedAttack) weaponOptions.push({ ranged: stats.rangedAttack });
  let best: MonsterActionChoice | undefined;

  for (const { ranged, meleeOption } of weaponOptions) {
    const alternate = meleeOption === undefined ? undefined : stats.alternateMelee?.[meleeOption];
    const weapon = ranged ?? alternate ?? stats;
    const range = ranged ? weaponDistanceLimit(state, monster, ranged) : alternate?.meleeReach ?? stats.meleeReach ?? MELEE_REACH;
    const swings = ranged ? (stats.rangedAttacks ?? 1) - attacksUsed : sequence ? 1
      : (state.turn?.monsterAttackLimit ?? meleeAttackCount(stats, monster)) - attacksUsed;
    const following = !ranged && sequence ? sequence.slice(1).map((index) => stats.alternateMelee?.[index] ?? stats) : [];
    for (const target of targets) {
      if (stats.followUpOnHit && attacksUsed && target.id !== followUpTargetId) continue;
      if (stats.distinctMeleeTargets && !ranged && target.id === state.turn?.monsterPreviousTargetId) continue;
      const distance = encounterEffectDistance(state, monster, target) ?? 0;
      if (distance > range) continue;
      if (!canUseMonsterAttack(state, monster, target, weapon)) continue;
      if (meleeOption !== undefined && meleeOption === stats.meleeFallback && meleeOption !== first) {
        const preferred = first === undefined ? undefined : stats.alternateMelee?.[first];
        if (distance <= (preferred?.meleeReach ?? stats.meleeReach ?? MELEE_REACH) &&
          canUseMonsterAttack(state, monster, target, preferred ?? stats)) continue;
      }
      const mode = monsterAttackMode(state, monster, stats, target, ranged, alternate);
      const ac = combatArmorClass(state, target, monster);
      const scoreWeapon = (option: MonsterAttack) => {
        const chance = d20SuccessChance(ac - option.attackBonus, mode, true);
        const weaponDamage = damageAfterResistance(target, averageMonsterDamage(monsterDamageExpression(monster, option), difficulty),
          option.damageType, state, !option.magicalWeapon);
        let dealt = weaponDamage;
        if (option.extraDamage) {
          dealt += damageAfterResistance(target, averageMonsterDamage(option.extraDamage.damage, difficulty), option.extraDamage.damageType, state);
        }
        if (option.poison) {
          const modifier = (heroSaveModifier?.(target, "con") ?? 0) + auraOfProtectionBonus(state, target);
          const saveChance = d20SuccessChance(option.poison.dc - modifier, combatSaveMode(target, "con"));
          const poison = averageMonsterDamage(option.poison.damage, difficulty);
          const full = damageAfterResistance(target, poison, "poison", state);
          const half = option.poison.negatedOnSave ? 0 : damageAfterResistance(target, Math.floor(poison / 2), "poison", state);
          dealt += (1 - saveChance) * full + saveChance * half;
        }
        const charge = chargeOnHit(state, monster, option, target);
        if (charge?.damage) dealt += damageAfterResistance(target, averageMonsterDamage(charge.damage, difficulty), option.damageType, state);
        const knockdown = (option.knockdownDc || charge?.dc) && dealt > 0 && dealt < target.hp && !target.conditions.includes("prone") ? 1 : 0;
        const grab = option.grapple && !target.grapple && dealt < target.hp ? option.grapple.escapeDisadvantage ? 6 : 3 : 0;
        const venom = option.venom;
        const sleepMargin = venom?.unconsciousMargin;
        const sleepingVenom = venom && sleepMargin !== undefined &&
           !hasPoisonImmunity(target) && !monsterStats(target)?.conditionImmunities?.includes("poisoned") && !combatConditions(target).includes("unconscious");
        const sleepValue = sleepingVenom ? 8 * (1 - d20SuccessChance(
           venom.dc - sleepMargin + 1 - (heroSaveModifier?.(target, "con") ?? 0) - auraOfProtectionBonus(state, target),
          combatSaveMode(target, "con", "poison"),
        )) : 0;
        const condition = attackAilment(target, option) ? 4 : sleepValue;
        const control = knockdown + grab + condition + (charge && stats.pounce ? 3 : 0);
        return chance * (damageValue(target, dealt, tactics) + tactics.control * control);
      };
      const followUpChance = stats.followUpOnHit ? d20SuccessChance(ac - weapon.attackBonus, mode, true) : 1;
      const score = scoreWeapon(weapon) * swings + followUpChance * following.reduce((sum, option) => sum + scoreWeapon(option), 0);
      if (!best || score > best.score) best = { target, score, ranged, meleeOption };
    }
  }

  if (attacksUsed) return best;

  const casting = stats.spellcasting;
   if (casting && !antimagicAt(state, monster.zoneId) && !combatConditions(monster).includes("feebleminded")) {
    const options = monsterSpellOptions(state, monster, stats, targets);
    const support = options.find(({ spell }) => spell.castingTime === "bonus action" || spell.resolution === "heal");
    for (const cast of options) {
      const { spell, target, slotLevel } = cast;
      if (spell.condition) {
        const condition = spell.condition.default;
        const value = monsterSpellControlValue[condition];
        if (!value || !canConcentrate(target) || combatTargetBlocker(state, monster, target, spell) ||
          monsterStats(target)?.conditionImmunities?.includes(condition)) continue;
        const ability = spell.saveAbility;
        const saveChance = !ability || spell.condition.startingHpLimit !== undefined || automaticallyFailsCombatSave(target, ability)
          ? 0 : d20SuccessChance(casting.dc - (heroSaveModifier?.(target, ability) ?? 0) - auraOfProtectionBonus(state, target),
            combatSaveMode(target, ability, "spell", false, condition, true,
              nimbusSpellAdvantage(target, monster) || dangerSenseAdvantage(state, target, ability)));
        const score = (1 - saveChance) * (tactics.control * value + (target.concentration ? tactics.concentration : 0));
        if (score > (best?.score ?? 0)) best = { target, cast, score };
        continue;
      }
      if (spell.castingTime === "bonus action" || spell.resolution === "heal") continue;
      if (cast.originId && spell.saveAbility) {
        const area = spellAreaTargets(state, cast.originId, spell);
        const ability = spell.saveAbility;
        const center = spell.directionalArea ? monster : { ...monster, zoneId: cast.originId };
        const parts = spellAreaDamageExpressions(spell, casting.level, slotLevel);
        let score = 0;
        for (const affected of area) {
          const modifier = breathSaveModifier(state, center, affected, ability, heroSaveModifier);
          const saved = automaticallyFailsCombatSave(affected, ability) ? 0 :
            d20SuccessChance(casting.dc - modifier, damageSaveMode(affected, ability, spell.damageType, true, false, monster, state));
          const full = parts.reduce((total, { expression, type }) =>
            total + damageAfterResistance(affected, averageMonsterDamage(expression, difficulty), type, state), 0);
          const expected = full * (1 - saved * (spell.halfOnSave ? 0.5 : 1));
           score += partySide(affected) ? damageValue(affected, expected, tactics) : -1.5 * expected;
        }
        const aimed = area.find((affected) => targets.some(({ id }) => id === affected.id));
        if (aimed && score > (best?.score ?? 0)) best = { target: aimed, cast: { ...cast, target: aimed }, score };
        continue;
      }
      if (spell.group?.kind === "darts" && spell.damage && !target.shielded) {
        const count = spellTargetCount(spell, casting.level, slotLevel);
        const damage = averageMonsterDamage(spell.damage, difficulty) * count;
        const score = damageValue(target, damageAfterResistance(target, damage, spell.damageType, state), tactics);
        if (score > (best?.score ?? 0)) best = { target, cast, score };
        continue;
      }
      if (spell.resolution === "kill") {
        const score = damageValue(target, target.hp, tactics);
        if (score > (best?.score ?? 0)) best = { target, cast, score };
        continue;
      }
      const expression = spellDamageExpression(spell, casting.level, slotLevel);
      if (!expression) continue;
      const damage = averageMonsterDamage(expression, difficulty);
      const full = damageValue(target, damageAfterResistance(target, damage, spell.damageType, state), tactics);
      let score = 0;
      if (spell.resolution === "attack") {
        const ac = combatArmorClass(state, target, monster);
        score = d20SuccessChance(ac - casting.attackBonus, monsterSpellAttackMode(state, monster, target), true) * full;
      } else if (spell.saveAbility) {
        const ability = spell.saveAbility;
        const modifier = directSpellSaveModifier(state, monster, target, spell, ability, heroSaveModifier);
        const saveChance = automaticallyFailsCombatSave(target, ability) ? 0 :
          d20SuccessChance(casting.dc - modifier, damageSaveMode(target, ability, spell.damageType, true, false, monster, state));
        const half = spell.halfOnSave
          ? damageValue(target, damageAfterResistance(target, Math.floor(damage / 2), spell.damageType, state), tactics) : 0;
        score = (1 - saveChance) * full + saveChance * half;
      }
      // On a tie, save the slot and use the free attack.
      if (score > (best?.score ?? 0)) best = { target, cast, score };
    }
    // A worthwhile control spell can take priority over a ward that would block its casting this turn.
    if (support && !best?.cast?.spell.condition) return { target: support.target, cast: support, score: 0 };
  }

  if ((stats.breathAfterMelee && best) || monster.breathSpent || !targets.length || (stats.breathNeedsFreeGrapple &&
    state.combatants.some((target) => target.grapple?.sourceId === monster.id))) return best;
  for (const breath of [stats.breath, stats.alternateBreath]) {
    if (!breath) continue;
    const choice = chooseMonsterBreath(state, monster, breath, targets, difficulty, heroSaveModifier);
    const cost = stats.breathReplacesFirstAttack ? (best?.score ?? 0) / meleeAttackCount(stats) : best?.score ?? 0;
    if (choice && choice.score > cost) best = choice;
  }
  return best;
}

function isEngulfedBy(target: Combatant, source: Combatant): boolean {
  const grapple = target.grapple;
  return Boolean(grapple && "engulfed" in grapple && grapple.engulfed && grapple.sourceId === source.id);
}

function canEngulf(state: CombatState, monster: Combatant, target: Combatant): boolean {
  const large = creatureSizes.indexOf("Large");
  const size = combatantSize(target);
  if (size > large || target.grapple || monsterStats(target)?.conditionImmunities?.includes("grappled")) return false;
  const held = state.combatants.filter((candidate) => isEngulfedBy(candidate, monster));
  return size === large ? held.length === 0 : held.length < 4 && !held.some((candidate) => combatantSize(candidate) >= large);
}

function engulfEscapeZone(state: CombatState, target: Combatant): string | undefined {
  return target.zoneId ? clearPathsFrom(state, target.zoneId)
    .find((path) => path.feet <= MELEE_REACH && !path.climb && !path.swim && !path.fly)?.zoneId : undefined;
}

function resolveEngulf(
  state: CombatState, monster: Combatant, target: Combatant, engulf: NonNullable<Monster["engulf"]>, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
): MonsterTurnResult {
  const save = automaticallyFailsCombatSave(target, "dex") ? null : combatSavingThrow(state, target, {
    modifier: (heroSaveModifier?.(target, "dex") ?? 0) + auraOfProtectionBonus(state, target),
    ability: "dex", dc: engulf.dc, mode: combatSaveMode(target, "dex", undefined, false, undefined, false,
      dangerSenseAdvantage(state, target, "dex", monster)), rng, lucky: hasHalflingLuck(target.lineage),
  });
  const damageRoll = save?.success ? undefined : rollExpression(engulf.initialDamage, rng);
  const impact = damageRoll && resolveCombatDamage(target, monsterAttackDamage(damageRoll.total, difficulty), false, rng, "acid", state);
  const trapped = impact && isCombatTarget(impact.target);
  const escapeZone = save?.success ? engulfEscapeZone(state, target) : undefined;
  const wounded = impact ? impact.target : target;
  const affected: Combatant = trapped ? {
    ...wounded, conditions: [...new Set([...wounded.conditions, "grappled"])],
    grapple: { sourceId: monster.id, escapeDc: engulf.dc, reach: MELEE_REACH, restrains: true, slowsMovement: false, engulfed: true },
  } : escapeZone ? { ...wounded, zoneId: escapeZone } : wounded;
  const next = updateHiding(updateGrapples({
    ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? affected
      : actor.id === monster.id ? revealCombatant(actor) : actor),
  }));
  const check = save ? `Dexterity ${save.total} vs DC ${engulf.dc}` : "automatic failure";
  const damage = impact ? impact.damage : 0;
  const summary = save?.success ? `${target.name} avoids being engulfed.` :
    `${target.name} takes ${damage} acid damage${trapped ? " and is engulfed" : ""}.${impact ? describeDamageEffects(target.name, impact) : ""}`;
  return {
    ...finishDamageStep(next, monster.id, [{ targetId: target.id, damage }], { kind: "advance" }, rng, difficulty, heroSaveModifier, offerDamage),
    action: null, log: `${monster.name} uses Engulf (${check}). ${summary}`,
    breath: { monsterId: monster.id, ability: "Engulf", dc: engulf.dc, damageRoll,
      targets: [{ targetId: target.id, name: target.name, save, damage, hp: affected.hp,
        concentration: impact ? impact.concentration : undefined }] },
  };
}

function resolveDeathGlare(
  state: CombatState, monster: Combatant, target: Combatant, dc: number, rng: Rng,
  advance: AdvanceEncounterTurn,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): MonsterTurnResult {
  const save = combatSavingThrow(state, target, { modifier: (heroSaveModifier?.(target, "wis") ?? 0) + auraOfProtectionBonus(state, target),
    dc, mode: combatSaveMode(target, "wis", "spell"), rng, lucky: hasHalflingLuck(target.lineage) });
  const affected = save.success ? target : withCombatantVitality(target, {
    ...target, hp: 0, life: { status: "dying", successes: 0, failures: 0 },
  });
  const next = updateGrapples({
    ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? affected
      : actor.id === monster.id ? revealCombatant(actor) : actor),
  });
  return {
    ...advance(next), action: null,
    breath: { monsterId: monster.id, ability: "Death Glare", dc,
      targets: [{ targetId: target.id, name: target.name, save, damage: 0, hp: affected.hp }] },
    log: `${monster.name} uses Death Glare. ${target.name} ${save.success ? "resists" : "drops to 0 HP"} (Wisdom ${save.total} vs DC ${dc}).`,
  };
}

function tentacleTarget(state: CombatState, chuul: Combatant): Combatant | undefined {
  return state.combatants.find((target) => target.grapple?.sourceId === chuul.id &&
     canTakeTurn(target) && !hasPoisonImmunity(target) && !target.monsterAilments?.some(({ effect }) => effect === "chuul_tentacles") &&
    !monsterStats(target)?.conditionImmunities?.includes("poisoned"));
}

function resolveTentacles(
  state: CombatState, chuul: Combatant, target: Combatant, dc: number, rng: Rng,
  advance: AdvanceEncounterTurn,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): MonsterTurnResult {
  const modifier = heroSaveModifier?.(target, "con") ?? 0;
  const save = combatSavingThrow(state, target, { modifier: modifier + auraOfProtectionBonus(state, target), dc,
    mode: combatSaveMode(target, "con", "poison"), rng, lucky: hasHalflingLuck(target.lineage) });
  const paralyzes = !monsterStats(target)?.conditionImmunities?.includes("paralyzed");
  const affected = save.success ? target : inflictMonsterAilment(target, {
    effect: "chuul_tentacles", condition: paralyzes ? "paralyzed" : "poisoned", dc, saveModifier: modifier, expiresRound: state.round + 10,
  });
  const next = updateGrapples({
    ...state, combatants: state.combatants.map((actor) => actor.id === affected.id ? affected : actor),
  });
  const summary = save.success ? "resists the poison" : paralyzes ? "is poisoned and paralyzed" : "is poisoned";
  return {
    ...advance(next), action: null,
    breath: { monsterId: chuul.id, ability: "Tentacles", dc, targets: [{
      targetId: target.id, name: target.name, save, damage: 0, hp: target.hp,
      condition: !save.success && paralyzes ? "paralyzed" : undefined,
    }] },
    log: `${chuul.name} uses Tentacles. ${target.name} ${summary} (Constitution ${save.total} vs DC ${dc}).`,
  };
}

const breathConditions = {
  blinding_breath: "blinded", blinding_spittle: "blinded", sleep_breath: "unconscious", paralyzing_breath: "paralyzed",
  petrifying_breath: "restrained",
} as const;

const conditionBreathValue = { blinding_breath: 8, blinding_spittle: 8, sleep_breath: 18, paralyzing_breath: 20, petrifying_breath: 24 };

function immuneToBreathEffect(target: Combatant, effect: keyof typeof breathConditions, magical?: boolean): boolean {
  return (effect === "sleep_breath" && Boolean(magical) && hasFeyAncestry(target.lineage)) ||
    Boolean(monsterStats(target)?.conditionImmunities?.includes(effect === "petrifying_breath" ? "petrified" : breathConditions[effect]));
}

function chooseMonsterBreath(
  state: CombatState, monster: Combatant, breath: MonsterBreath, targets: Combatant[], difficulty: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
): MonsterActionChoice | undefined {
  const tactics = monsterTactics[difficulty];
  const damage = breath.damage ? averageMonsterDamage(breath.damage, difficulty) : 0;
  const ability = breath.saveAbility ?? "dex";
  const aims = breath.shape && state.layout && monster.zoneId
    ? directionalAreaChoices(state.layout, monster.zoneId, { shape: breath.shape, length: breath.range })
      .map(({ id }) => ({ aim: targets[0], toward: id }))
    : targets.map((aim) => ({ aim, toward: undefined }));
  const scoredZones = new Set<string>();
  let best: MonsterActionChoice | undefined;
  for (const { aim, toward } of aims) {
    if (!toward && (encounterEffectDistance(state, monster, aim) ?? 0) > breath.range) continue;
    if ((breath.radius !== undefined || breath.visibleTargets) && !canSeeCombatant(state, monster, aim)) continue;
    if (!toward && aim.zoneId && state.layout && !breath.visibleTargets) {
      if (scoredZones.has(aim.zoneId)) continue;
      scoredZones.add(aim.zoneId);
    }
    let score = 0;
    for (const target of breathTargets(state, monster, aim, breath, toward)) {
      if (!canTakeTurn(target) || !monsterKnowsTarget(state, monster, target)) continue;
      const saveChance = automaticallyFailsCombatSave(target, ability) ? 0 :
        d20SuccessChance(breath.dc - breathSaveModifier(state, monster, target, ability, heroSaveModifier),
          damageSaveMode(target, ability, breath.damageType, breath.magical, false, undefined, state));
      let value: number;
      if (breath.effect) {
         const applies = !immuneToBreathEffect(target, breath.effect, breath.magical) && !combatConditions(target).includes(breathConditions[breath.effect]);
        value = applies ? (1 - saveChance) * conditionBreathValue[breath.effect] * tactics.control : 0;
      } else if (breath.pushFeet) {
        const push = pushFromArea(state, monster, target, toward ?? aim.zoneId ?? "", breath.pushFeet);
        value = push ? (1 - saveChance) * push.feet / 2 : 0;
      } else {
        const full = damageValue(target, damageAfterResistance(target, damage, breath.damageType, state), tactics);
        const half = damageValue(target, damageAfterResistance(target, Math.floor(damage / 2), breath.damageType, state), tactics);
        value = (1 - saveChance) * full + saveChance * half;
      }
       score += partySide(target) ? value : -1.5 * value;
    }
    // A recharge power should earn its use over an ordinary attack.
    if (!breath.visibleTargets) score *= tactics.recharge;
    if (score > (best?.score ?? 0)) best = { target: aim, score, breath, breathAimZone: toward };
  }
  return best;
}

function breathCheck(state: CombatState, source: Combatant, target: Combatant, breath: MonsterBreath, heroSaveModifier?: HeroSaveModifier) {
  const ability = breath.saveAbility ?? "dex";
  if (automaticallyFailsCombatSave(target, ability) ||
    (breath.effect && immuneToBreathEffect(target, breath.effect, breath.magical))) return null;
  return { ability, dc: breath.dc, reason: breath.name,
    modifier: breathSaveModifier(state, source, target, ability, heroSaveModifier),
    mode: damageSaveMode(target, ability, breath.damageType, breath.magical, false, undefined, state) };
}

export function collectAreaSaves(state: CombatState, step: MonsterAreaCast | BreathStep | BurstCast | GroupCast, rng: Rng,
  findHero: DamageReactionOffer["findHero"], checkFor: (actor: Combatant) => ReturnType<typeof areaCheck> | null) {
  const completed = [...step.completed];
  for (const id of step.targets.slice(completed.length)) {
    const actor = state.combatants.find(t => t.id === id)!;
    const check = checkFor(actor);
    if (!check) {
      completed.push(null);
      continue;
    }
    const result = beginEffectSave(state, actor, findHero?.(id), check, step.kind === "burst" || step.kind === "group"
      ? { playerBurst: { ...step, completed } } : { monsterSave: { ...step, completed } }, rng);
    if (result.pending) {
      const waiting: MonsterTurnResult = { state: { ...state, pendingReaction: result.pending }, action: null, outcome: "ongoing",
        log: `${actor.name} must save against ${check.reason}.` };
      return { waiting };
    }
    const { natural, discarded, modifier, total, mode } = result.roll;
    completed.push({ natural, discarded, modifier, total, mode });
  }
  return { completed };
}

function resolveMonsterBreath(
  state: CombatState, monster: Combatant, aim: Combatant, breath: MonsterBreath, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  toward?: string, offerDamage?: DamageReactionOffer, saved?: BreathStep,
): MonsterTurnResult {
  const ability = breath.saveAbility ?? "dex";
  if (!saved) {
    monster = { ...revealCombatant(monster), ...(!breath.visibleTargets && { breathSpent: true }) };
    state = { ...state, turn: { ...combatTurn(state), action: "other", rechargeChecked: true },
      combatants: state.combatants.map(t => t.id === monster.id ? monster : t) };
  }
  const targets = breathTargets(state, monster, aim, breath, toward);
  const step: BreathStep | undefined = saved ?? (offerDamage?.findHero ? {
    kind: "breath", sourceId: monster.id, aimId: aim.id, toward, alternate: monsterStats(monster)?.alternateBreath === breath,
    targets: targets.map(t => t.id), completed: [], dice: breath.damage
      ? Array.from({ length: breath.visibleTargets ? targets.length : 1 }, () => rollExpression(breath.damage!, rng).rolls) : [],
  } : undefined);
  const saves = step && collectAreaSaves(state, step, rng, offerDamage?.findHero,
    actor => breathCheck(state, monster, actor, breath, heroSaveModifier));
  if (saves?.waiting) return saves.waiting;
  const damageAt = (index: number) => step ? storedDamage(breath.damage!, step.dice[index])! : rollExpression(breath.damage!, rng);
  const damageRoll = breath.damage && !breath.visibleTargets ? damageAt(0) : undefined;
  const updated = new Map<string, Combatant>();
  const summaries: string[] = [];
  const results = targets.map((target, index) => {
    const boltRoll = breath.visibleTargets && breath.damage ? damageAt(index) : undefined;
    const rolledDamage = monsterAttackDamage((boltRoll ?? damageRoll)?.total ?? 0, difficulty);
    const immune = breath.effect && immuneToBreathEffect(target, breath.effect, breath.magical);
    const face = saves?.completed[index];
    const checkArgs = !saves && breathCheck(state, monster, target, breath, heroSaveModifier);
    const rolled = face ? { ...face, dc: breath.dc, success: face.total >= breath.dc } : checkArgs
      ? combatSavingThrow(state, target, { ...checkArgs, rng, lucky: hasHalflingLuck(target.lineage) }) : null;
    const worthwhile = Boolean(!immune && (breath.effect || breath.pushFeet || breath.flingOnFailure ||
      (breath.damageType && damageAfterResistance(target, rolledDamage, breath.damageType, state) > 0)));
    const resisted = useLegendaryResistance(target, rolled, worthwhile);
    const { save, success } = resisted;
    if (resisted.legendaryResistance) updated.set(target.id, resisted.target);
    const check = resisted.legendaryResistance ? "Legendary Resistance"
      : save ? `${ability.toUpperCase()} ${save.total} vs DC ${breath.dc}` : `automatically fails the ${ability.toUpperCase()} save`;
    if (breath.effect) {
      const effect = breath.effect;
      const condition = !immune && !success ? breathConditions[effect] : undefined;
      if (condition) updated.set(target.id, inflictMonsterAilment(target, {
        effect, condition, dc: breath.dc, expiresRound: state.round + (breath.durationRounds ??
          (effect === "blinding_spittle" || effect === "petrifying_breath" ? 2 : 10)),
        ...(effect === "blinding_spittle" && { sourceId: monster.id }),
        saveModifier: target.kind === "monster" ? monsterStats(target)?.saves?.[ability] ?? 0 : heroSaveModifier?.(target, ability) ?? 0,
      }));
      summaries.push(immune ? `${target.name} is immune to ${breath.name}.`
        : `${target.name} ${condition ? `becomes ${condition}` : `resists ${breath.name}`} (${check}).`);
      return { targetId: target.id, name: target.name, save, damage: 0, hp: target.hp, condition };
    }
    if (breath.pushFeet) {
      const push = !success ? pushFromArea(state, monster, target, toward ?? aim.zoneId ?? "", breath.pushFeet) : null;
      if (push) updated.set(target.id, push.target);
      summaries.push(`${target.name} ${push ? `is pushed ${push.feet} feet` : "is not moved"} (${check}).`);
      return { targetId: target.id, name: target.name, save, damage: 0, hp: target.hp, pushedFeet: push?.feet };
    }
    const dealt = damageForSavingThrow(target, ability, rolledDamage, success, true);
    const aftermath = resolveCombatDamage(resisted.target, dealt, false, rng, breath.damageType, state,
      undefined, undefined, false, false, step ? "defer" : undefined);
    const { damage, concentration, fortitude } = aftermath;
    let wounded = aftermath.target;
    const fling = !success && isCombatTarget(wounded) ? breath.flingOnFailure : undefined;
    const destinations = fling && wounded.zoneId && state.layout
      ? clearPathsFrom(state, wounded.zoneId).filter((path) =>
        !path.fly && !path.climb && path.feet <= fling) : [];
    const direction = destinations.length ? destinations[Math.floor(rng() * destinations.length)]?.zoneId : undefined;
    const push = direction && fling ? pushFromArea(state, monster, wounded, direction, fling) : null;
    if (push) wounded = push.target;
    const prone = fling && !combatConditions(wounded).includes("prone") && !monsterStats(wounded)?.conditionImmunities?.includes("prone");
    if (prone) wounded = { ...wounded, conditions: [...wounded.conditions, "prone"] };
    updated.set(target.id, wounded);
    const movement = push ? ` ${target.name} is flung ${push.feet} feet.` : "";
    const knockdown = prone ? ` ${target.name} falls prone.` : "";
    summaries.push(`${target.name} takes ${damage} damage (${check}) and is at ${wounded.hp}/${wounded.maxHp} HP.${describeDamageEffects(target.name, aftermath)}${movement}${knockdown}`);
    return { targetId: target.id, name: target.name, save, damage, hp: wounded.hp, concentration, fortitude,
      relentlessRage: aftermath.relentlessRage,
      pushedFeet: push?.feet, ...(boltRoll && { damageRoll: boltRoll }) };
  });
  const affected = { ...state, combatants: state.combatants.map(target => updated.get(target.id) ?? target) };
  let next = breath.pushFeet || breath.flingOnFailure
    ? updateHiding(updateGrapples(resolveMountDisplacement(state, affected, rng, heroSaveModifier))) : affected;
  const followUp = monsterStats(monster)?.breathReplacesFirstAttack && combatOutcome(next) === "ongoing";
   if (followUp) next = { ...next, turn: { ...combatTurn(next), monsterAttacks: 1, rechargeChecked: true } };
  const advanced = step
    ? finishAreaFocus(next, monster.id, heroDamageHits(state, results), 0, rng, difficulty, heroSaveModifier, offerDamage, "breath")
    : finishDamageStep(next, monster.id, results, followUp ? undefined : { kind: "advance" }, rng, difficulty, heroSaveModifier, offerDamage);
  return {
    ...advanced,
    action: null,
    breath: { monsterId: monster.id, ability: breath.name, dc: breath.dc, ...(damageRoll && { damageRoll }), targets: results },
    log: [`${monster.name} uses ${breath.name}.`, ...summaries, advanced.log].filter(Boolean).join(" "),
  };
}

function monsterAfterSpellSlot(caster: Combatant, stats: Monster, cast: MonsterSpellChoice): Combatant {
  const used = stats.spellcasting?.atWill?.includes(cast.spell.key) ? caster.monsterSlotsUsed : monsterSlotsAfterCast(caster, cast.slotLevel);
  return { ...revealCombatant(caster), monsterSlotsUsed: used };
}

export function canCounterMonsterCast(state: CombatState, hero: Combatant, caster: Combatant): boolean {
  return hero.id !== caster.id && hero.kind === "pc" && canReact(hero) && !hero.rage &&
    !hero.wildShape && !state.timeStop && !antimagicAt(state, hero.zoneId) && !combatConditions(hero).includes("feebleminded") &&
    (encounterEffectDistance(state, hero, caster) ?? 0) <= 60 && canSeeCombatant(state, hero, caster);
}

function offerCounterspell(
  state: CombatState, caster: Combatant, cast: MonsterSpellChoice, offer?: CounterspellOffer, declined: string[] = [],
): MonsterTurnResult | null {
  return offerCounterspellPrompt(state, caster, {
    spell: cast.spell.key, slotLevel: cast.slotLevel, spellTargetId: cast.target.id, originId: cast.originId, declined,
  }, offer);
}

export function offerCounterspellPrompt(
  state: CombatState, caster: Combatant,
  cast: Pick<PendingCounterspell, "spell" | "slotLevel" | "spellTargetId" | "originId" | "declined" | "heroCast" | "magicCast" | "shieldCast" | "chain">,
  offer?: CounterspellOffer,
): MonsterTurnResult | null {
  if (!offer) return null;
  const hero = state.combatants.find((candidate) => !cast.declined?.includes(candidate.id) &&
    canCounterMonsterCast(state, candidate, caster) && offer(candidate));
  if (!hero) return null;
  const pendingReaction: PendingCounterspell = {
    ...cast, kind: "counterspell", id: randomId(), attackerId: caster.id, targetId: hero.id,
  };
  return { state: { ...state, pendingReaction }, outcome: "ongoing", action: null,
    log: `${caster.name} begins casting ${SPELLS[cast.spell].name}. ${hero.name} can respond with Counterspell.` };
}

export function pendingMonsterSpellChoice(state: CombatState, pending: PendingCounterspell): MonsterSpellChoice | undefined {
  const caster = currentCombatant(state);
  const stats = caster && monsterStats(caster);
  const target = state.combatants.find(({ id }) => id === pending.spellTargetId);
  if (pending.heroCast || pending.magicCast || pending.shieldCast || caster?.kind !== "monster" || caster.id !== pending.attackerId ||
    !canConcentrate(caster) || !target || !stats) return;
  return monsterSpellOptions(state, caster, stats, [target]).find((choice) => choice.spell.key === pending.spell &&
    choice.slotLevel === pending.slotLevel && choice.target.id === target.id && choice.originId === pending.originId);
}

export function resolveCounterspellAttempt(state: CombatState, reactor: Character, slotLevel: number | undefined, rng: Rng = defaultRng) {
  const pending = state.pendingReaction;
  const caster = pending?.kind === "counterspell" && state.combatants.find(({ id }) => id === pending.attackerId);
  const hero = state.combatants.find(({ id }) => id === reactor.id);
  if (!state.active || pending?.kind !== "counterspell" || !caster || hero?.id !== pending.targetId ||
    !canCounterMonsterCast(state, hero, caster)) return null;
  const pass = slotLevel === undefined;
  if (!pass && !counterspellSlots(reactor).includes(slotLevel)) return null;
  const spent = pass ? undefined : spendSpellSlot(reactor, slotLevel);
  if (spent && !spent.ok) return null;
  const check = pass ? undefined : spellInterruptionCheck(reactor, slotLevel, pending.slotLevel, rng);
  const interrupted = !pass && (check?.success ?? true);
  const updatedCountercaster = spent?.character;
  const ready = { ...state, pendingReaction: undefined,
    combatants: pass ? state.combatants : state.combatants.map((actor) => actor.id === hero.id
      ? { ...breakInvisibility(actor), reactionSpent: true } : actor) };
  const summary = pass ? `${hero.name} passes on Counterspell.` :
    `${hero.name} casts Counterspell${check ? ` (${check.total} vs DC ${check.dc})` : ""} and ${interrupted ? `interrupts ${SPELLS[pending.spell].name}` : "fails to interrupt the spell"}.`;
  return { pending, caster, hero, ready, updatedCountercaster, summary, check, interrupted };
}

/** A suspended player cast still needs its slot when the reaction window closes. */
export function counterspellResponseSlots(character: Character, root: Pick<CounterspellPrompt, "attackerId" | "slotLevel" | "heroCast" | "shieldCast">) {
  const shield = root.shieldCast;
  const pendingLevel = root.heroCast && root.attackerId === character.id ? root.slotLevel
    : shield?.attackerId !== character.id ? 0
    : shield.kind === "magic-missile-shield" ? (shield.heroCast && !shield.heroCast.readied ? shield.slotLevel : 0)
    : shield.heroSpell?.readied ? 0 : shield.heroSpell?.slotLevel ?? 0;
  if (pendingLevel < 3) return counterspellSlots(character);
  const reserved = spendSpellSlot(character, pendingLevel);
  return reserved.ok ? counterspellSlots(reserved.character) : [];
}

/** Declare reactions before rolling their checks, then unwind the newest spells first. */
export function advanceCounterspellChain(
  state: CombatState, responder: Character, slotLevel: number | undefined, findCharacter: (id: string) => Character | null | undefined,
  offer: CounterspellOffer, rng: Rng = defaultRng,
) {
  const pending = state.pendingReaction;
  if (!state.active || pending?.kind !== "counterspell" || pending.targetId !== responder.id) return null;
  const hero = state.combatants.find(({ id }) => id === responder.id);
  const challenged = state.combatants.find(({ id }) => id === pending.attackerId);
  if (!hero || !challenged || !canCounterMonsterCast(state, hero, challenged)) return null;
  const { chain, ...prompt } = pending;
  const root = { ...(chain?.root ?? prompt) };
  const attempts: CounterspellLayer[] = [...(chain?.attempts ?? [])];
  const rootCaster = state.combatants.find(({ id }) => id === root.attackerId);
  if (!rootCaster) return null;
  const reserved = root.magicCast || root.shieldCast ? root.attackerId : undefined;
  if (hero.id === reserved) return null;
  const spent = slotLevel === undefined ? undefined
    : counterspellResponseSlots(responder, root).includes(slotLevel) ? spendSpellSlot(responder, slotLevel) : null;
  if (slotLevel !== undefined && !spent?.ok) return null;
  const updatedCaster = spent?.ok ? spent.character : undefined;
  const ready = { ...state, pendingReaction: undefined, combatants: updatedCaster ? state.combatants.map((actor) =>
    actor.id === hero.id ? { ...breakInvisibility(actor), reactionSpent: true } : actor) : state.combatants };
  const log: string[] = [];
  const canRespond = (candidate: Combatant) => {
    const character = findCharacter(candidate.id);
    return candidate.id !== reserved && offer(candidate) && character && counterspellResponseSlots(character, root).length > 0;
  };
  if (slotLevel === undefined) {
    const current = attempts.at(-1);
    if (current) attempts[attempts.length - 1] = { ...current, declined: [...(current.declined ?? []), hero.id] };
    else root.declined = [...(root.declined ?? []), hero.id];
    log.push(`${hero.name} passes on Counterspell.`);
  } else {
    attempts.push({ casterId: hero.id, slotLevel });
    log.push(`${hero.name} casts Counterspell.`);
  }

  let check: ReturnType<typeof spellInterruptionCheck> | undefined;
  let interrupted = false;
  while (attempts.length) {
    const active = attempts[attempts.length - 1];
    const caster = ready.combatants.find(({ id }) => id === active.casterId);
    const character = active.casterId === responder.id ? responder : findCharacter(active.casterId);
    if (!caster || !character) return null;
    const next = offerCounterspellPrompt(ready, caster, {
      spell: "counterspell", slotLevel: active.slotLevel, spellTargetId: attempts.at(-2)?.casterId ?? root.attackerId,
      declined: active.declined, chain: { root, attempts },
    }, (candidate) => Boolean(canRespond(candidate)) &&
      (active.casterId !== hero.id || slotLevel === undefined || canSeeCombatant(state, candidate, hero)));
    if (next) return { state: next.state, root, waiting: true as const, updatedCaster, log: [...log, next.log].filter(Boolean).join(" ") };
    attempts.pop();
    const underlying = attempts.at(-1);
    const roll = spellInterruptionCheck(character, active.slotLevel, underlying?.slotLevel ?? root.slotLevel, rng);
    if (!underlying) check = roll;
    const success = roll?.success ?? true;
    const spell = underlying ? "Counterspell" : SPELLS[root.spell].name;
    log.push(`${caster.name}'s Counterspell${roll ? ` (${roll.total} vs DC ${roll.dc})` : ""} ${success
      ? `interrupts ${underlying ? "the other " : ""}${spell}` : "fails to interrupt the spell"}.`);
    if (success && underlying) attempts.pop();
    else if (success) {
      interrupted = true;
      break;
    }
  }
  const next = !interrupted && offerCounterspellPrompt(ready, rootCaster, root, (candidate) => Boolean(canRespond(candidate)));
  if (next) return { state: next.state, root, waiting: true as const, updatedCaster, log: [...log, next.log].filter(Boolean).join(" ") };
  return { state: ready, root, waiting: false as const, updatedCaster, log: log.join(" "), result: { check, interrupted } };
}

export function resolveCounterspellReaction(
  state: CombatState, reactor: Character, slotLevel: number | undefined, rng: Rng = defaultRng, offer?: CounterspellOffer,
  offerAttackReaction?: AttackReactionOffer, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
): MonsterTurnResult | null {
  const prompt = state.pendingReaction;
  if (prompt?.kind !== "counterspell") return null;
  const cast = pendingMonsterSpellChoice(state, prompt);
  if (!cast) return null;
  const attempt = resolveCounterspellAttempt(state, reactor, slotLevel, rng);
  if (!attempt) return null;
  const { pending, caster, hero, ready, updatedCountercaster, summary, check, interrupted } = attempt;
  const result = (!interrupted && offerCounterspell(ready, caster, cast, offer, [...(pending.declined ?? []), hero.id])) ||
    finishMonsterCounterspell(ready, prompt, interrupted, rng, offerAttackReaction, difficulty, heroSaveModifier, offerDamage);
  return result && { ...result, log: `${summary} ${result.log ?? ""}`.trim(), updatedCountercaster, counterspell: { check, interrupted } };
}

export function finishMonsterCounterspell(
  state: CombatState, prompt: CounterspellPrompt, interrupted: boolean, rng: Rng = defaultRng,
  offerReaction?: AttackReactionOffer, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerDamage?: DamageReactionOffer,
): MonsterTurnResult | null {
  const cast = pendingMonsterSpellChoice(state, prompt);
  const caster = currentCombatant(state);
  const stats = caster && monsterStats(caster);
  if (!cast || !caster || !stats) return null;
  if (interrupted) {
    const budget = spendCombatAction(combatTurn(state), cast.spell);
    if (!budget.ok) return null;
    const source = monsterAfterSpellSlot(caster, stats, cast);
    const used = { ...state, turn: budget.turn,
      combatants: state.combatants.map((actor) => actor.id === caster.id ? source : actor) };
    const next = cast.spell.castingTime === "bonus action" ? { state: used, outcome: "ongoing" as const }
      : advanceTurn(used, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...next, action: null, log: null };
  }
  return resolveMonsterSpell(state, caster, stats, cast, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

function resolveMonsterSpell(
  state: CombatState, caster: Combatant, stats: Monster, choice: MonsterSpellChoice, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
   offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, protection?: boolean,
): MonsterTurnResult | null {
  const casting = stats.spellcasting;
  if (!casting || antimagicAt(state, caster.zoneId)) return null;
  const { spell, target, slotLevel } = choice;
  const spent = spendCombatAction(combatTurn(state), spell);
  if (!spent.ok) return null;
  const completion = { kind: "after-monster-spell", endTurn: true } as const;
  const harmful = partySide(caster) !== partySide(target) && spell.resolution !== "heal";
  let source = monsterAfterSpellSlot(harmful ? breakSanctuary(caster) : caster, stats, choice);
   if (!choice.originId && protection === undefined) {
    const globe = globeBlocks(state, caster.zoneId, target.zoneId, spell.level);
    const ward = !globe && harmful ? sanctuaryDefense(state, caster, target, rng) : undefined;
    if (globe || (ward && !ward.success)) return {
      ...resumeDamageStep({ ...state, turn: spent.turn,
        combatants: state.combatants.map((actor) => actor.id === source.id ? source : actor) },
        completion, rng, difficulty, heroSaveModifier, offerReaction, offerDamage),
      log: `${globe ? "Globe of Invulnerability" : "Sanctuary"} protects ${target.name} from ${caster.name}'s ${spell.name}.`,
    };
  }
  if (choice.originId) {
    const ready = { ...state, turn: spent.turn, combatants: state.combatants.map((actor) => actor.id === caster.id ? source : actor) };
    const key = MonsterAreaSpellSchema.safeParse(spell.key);
     const cast: MonsterAreaCast | undefined = key.success && offerDamage?.findHero ? {
      kind: "area", sourceId: source.id, spell: key.data, slotLevel, originId: choice.originId,
      targets: spellAreaTargets(ready, choice.originId, spell).map(t => t.id), completed: [],
      dice: spellAreaDamageExpressions(spell, casting.level, slotLevel).map(part => rollExpression(part.expression, rng).rolls),
     } : undefined;
     if (cast) {
       const pending = offerAreaCuttingWords(ready, source, cast, offerDamage?.findHero);
       if (pending) return pending;
     }
     return finishMonsterArea(ready, source, spell, choice.originId, slotLevel, target, cast, rng, difficulty, heroSaveModifier, offerDamage);
  }
  if (spell.condition) {
    const castState = {
      ...state, turn: spent.turn,
      combatants: state.combatants.map((actor) => actor.id === source.id ? source : actor),
    };
    const result = resolveConditionSpell(castState, source, spell, [target], casting.dc,
      (defender, ability) => heroSaveModifier?.(defender, ability) ?? 0, stats.saves?.con ?? 0, rng,
      undefined, undefined, undefined, offerDamage?.findHero, slotLevel);
    if (!result) return null;
    if (result.state.pendingReaction) return { state: result.state, outcome: "ongoing", action: null,
      log: `${caster.name} casts ${spell.name} (level ${slotLevel}). ${target.name} must save.` };
    const [affected] = result.targets;
    return {
      ...resumeDamageStep(result.state, completion, rng, difficulty, heroSaveModifier, offerReaction, offerDamage),
      spell: { monsterId: caster.id, targetId: target.id, spell: spell.key, slotLevel,
        targetHp: target.hp, condition: affected.condition, save: affected.save },
      log: `${caster.name} casts ${spell.name} (level ${slotLevel}). ${affected.summary}`,
    };
  }
   if (spell.resolution === "attack") {
     const castingSpell = { key: spell.key, slotLevel };
     const pendingProtection = protection === undefined && offerProtection(state, {
       attackerId: caster.id, victimId: target.id, monsterSpell: castingSpell,
     }, offerDamage?.findHero);
     if (pendingProtection) return pendingProtection;
     const rolled = rollD20(casting.attackBonus + spellRollModifier(state, caster, rng),
       monsterSpellAttackMode(state, caster, target, protection), rng);
    const castState = {
      ...state, turn: spent.turn,
      combatants: state.combatants.map((actor) => actor.id === caster.id ? clearMockery(source) : actor),
    };
     const image = mirrorImageTarget(castState, source, target, rng) ?? null;
      const pending = !image && (offerCuttingWords(castState, { attackerId: caster.id, victimId: target.id,
        attack: rolled, monsterSpell: castingSpell }, offerDamage?.findHero) ??
        offerAttackReaction(castState, source, target, rolled, offerReaction, { monsterSpell: castingSpell }));
     return pending || finishMonsterSpellAttack(castState, source, target, rolled, castingSpell, rng, difficulty, false, image, heroSaveModifier, offerDamage);
   }
   if (spell.key === "magic_missile") {
     const ready = { ...state, turn: spent.turn, combatants: state.combatants.map((actor) => actor.id === source.id ? source : actor) };
     return offerMissileShield(ready, source, target, slotLevel, offerReaction) ??
       finishMonsterMissiles(ready, source, target, slotLevel, rng, difficulty, heroSaveModifier, offerDamage);
  }
  let recipient = target;
  const resolution: NonNullable<MonsterTurnResult["spell"]> = {
    monsterId: caster.id, targetId: target.id, spell: spell.key, slotLevel, targetHp: target.hp,
  };
  let summary: string;
  if (spell.key === "shield_of_faith" && spell.concentration) {
    source = { ...source, concentration: {
      id: randomId(), spell: spell.concentration.spell, targetId: target.id,
      expiresRound: state.round + spell.concentration.rounds, saveModifier: stats.saves?.con ?? 0,
    } };
    summary = `${target.name} gains +2 AC while the caster concentrates.`;
  } else if (spell.resolution === "heal") {
    const healing = spellHealingRoll(spell, slotLevel, casting.modifier, rng);
    if (!healing) return null;
    recipient = heal(target, healingRollAmount(healing, target));
    resolution.healing = healing;
    summary = `${target.name} regains ${recipient.hp - target.hp} HP (${recipient.hp}/${recipient.maxHp} HP).`;
  } else if (spell.resolution === "kill") {
    const warded = target.deathWardExpiresRound !== undefined;
    recipient = warded ? { ...target, deathWardExpiresRound: undefined } : killCombatant(target);
    resolution.killed = !warded;
    summary = warded ? `Death Ward saves ${target.name}.` : `${target.name} dies.`;
  } else if (spell.resolution === "save" && spell.saveAbility) {
    const damageRoll = spellDamageRoll(spell, casting.level, slotLevel, rng);
    if (!damageRoll) return null;
    const ready = { ...state, turn: spent.turn, combatants: state.combatants.map(actor => actor.id === caster.id ? source : actor) };
    let rolledSave: ReturnType<typeof savingThrow> | null = null;
    if (!automaticallyFailsCombatSave(target, spell.saveAbility)) {
      const check = directDamageCheck(ready, source, target, spell, casting.dc, heroSaveModifier);
      const key = spell.key;
      if (key === "sacred_flame" || key === "vicious_mockery" || key === "blight" || key === "disintegrate") {
        const result = beginEffectSave(ready, target, offerDamage?.findHero?.(target.id), check,
          { monsterSave: { kind: "spell", sourceId: source.id, spell: key, slotLevel, dice: damageRoll.rolls } }, rng);
        if (result.pending) return { state: { ...ready, pendingReaction: result.pending }, action: null, outcome: "ongoing",
          log: `${caster.name} casts ${spell.name}. ${target.name} must save.` };
        rolledSave = result.roll;
      } else rolledSave = combatSavingThrow(ready, target, { ...check, rng, lucky: hasHalflingLuck(target.lineage) });
    }
    return finishMonsterDamageSpell(ready, source, target, spell, slotLevel, damageRoll, rolledSave, rng, difficulty, heroSaveModifier, offerDamage);
  } else {
    return null;
  }
  resolution.targetHp = recipient.hp;
  if (recipient.id === source.id) source = { ...source, hp: recipient.hp, life: recipient.life };
  const next: CombatState = {
    ...state, turn: spent.turn,
    combatants: state.combatants.map((actor) => actor.id === source.id ? source : actor.id === recipient.id ? recipient : actor),
  };
   const continuation = { ...completion, endTurn: spell.castingTime !== "bonus action" };
   const advanced = finishDamageStep(next, caster.id, [resolution], continuation, rng, difficulty, heroSaveModifier, offerDamage);
  return { ...advanced, action: null, spell: resolution,
    log: `${caster.name} casts ${spell.name}${slotLevel ? ` (level ${slotLevel})` : ""}. ${summary}` };
}

export function storedDamage(expression: string, rolls: number[]): Roll | null {
  const dice = parseDice(expression);
  if (!dice || rolls.length !== dice.count || rolls.some(face => face < 1 || face > dice.sides)) return null;
  return { ...dice, expression, rolls, total: rolls.reduce((sum, face) => sum + face, dice.modifier) };
}

function storedAreaDamage(cast: MonsterAreaCast | BurstCast, level: number) {
  const parts = spellAreaDamageExpressions(SPELLS[cast.spell], level, cast.slotLevel, cast.kind === "burst" ? cast.upcastDamageType : undefined);
  const cut = cast.kind === "area" ? cast.cuttingWords : undefined;
  if (!parts.length || parts.length !== cast.dice.length || (cut && !parts[cut.part])) return null;
  const damage = [];
  for (const [i, part] of parts.entries()) {
    const roll = storedDamage(part.expression, cast.dice[i]);
    if (!roll) return null;
    const reduction = cut?.part === i ? Math.min(cut.penalty, roll.total) : 0;
    damage.push({ type: part.type, roll: { ...roll, total: roll.total - reduction, modifier: roll.modifier - reduction } });
  }
  return damage;
}

function burstPlacement(cast: BurstCast) {
  return cast.additionalZones && { additionalZones: cast.additionalZones };
}

function burstCheck(state: CombatState, source: Combatant, actor: Combatant, spell: Spell, center: string,
  dc: number, modifier: HeroSaveModifier, damageParts: { type: DamageType }[]) {
  const ability = spell.saveAbility!;
  return automaticallyFailsCombatSave(actor, ability) ? null : areaCheck(state, source, actor, spell, center, dc,
    modifier(actor, ability), damageParts.some(part => part.type === "poison") ? "poison" : spell.damageType);
}

export function resolvePlayerBurst(state: CombatState, caster: Character, spell: Spell, originId: string, slotLevel: number,
  modifier: HeroSaveModifier, rng: Rng = defaultRng, upcastDamageType?: DamageType, placement?: AreaPlacement,
   findHero?: DamageReactionOffer["findHero"], saved?: BurstCast, sculptedIds = saved?.sculptedIds, carefulIds = saved?.carefulIds,
    rollDamage?: (expression: string) => Roll | null, release?: ReadiedCastContext) {
  const readied = saved?.readied ?? release?.readied;
  const source = readied ? state.combatants.find(actor => actor.id === caster.id) : currentCombatant(state);
  const dc = spellSaveDC(caster);
  if (!state.active || source?.id !== caster.id || dc === null || !spell.saveAbility) return null;
  const geometry = burstGeometry(state, source, spell, originId, slotLevel, upcastDamageType, placement);
  if (!geometry || !validSculptedIds(state, caster, source, spell, slotLevel, geometry.targets, sculptedIds) ||
    !validCarefulIds(state, caster, source, spell, geometry.targets, carefulIds, Boolean(saved)) || (sculptedIds && carefulIds)) return null;
  const targets = [...geometry.targets.values()].filter(({ id }) => !sculptedIds?.includes(id) && !carefulIds?.includes(id));
  if (!saved && !rollDamage && (!findHero || spell.concentration ||
    ![...geometry.targets.values()].some(t => t.kind === "pc" && !sculptedIds?.includes(t.id)))) {
    const area = resolveSpellArea(state, source, spell, originId, caster.level, slotLevel, dc, modifier, rng,
       upcastDamageType, undefined, placement, undefined, sculptedIds, carefulIds);
    return area && { area, log: null };
  }
  const rolls = saved ? [] : spellAreaDamageExpressions(spell, caster.level, slotLevel, upcastDamageType)
    .map(({ expression }) => rollDamage ? rollDamage(expression) : rollExpression(expression, rng));
  if (rolls.some(roll => !roll)) return null;
  const cast: BurstCast = saved ?? { kind: "burst", sourceId: caster.id, spell: spell.key, originId, slotLevel,
      upcastDamageType, additionalZones: placement?.additionalZones, targets: targets.map(target => target.id), completed: [], sculptedIds, carefulIds,
    dice: rolls.map(roll => roll!.rolls), ...release };
  const damageParts = storedAreaDamage(cast, caster.level);
  if (!damageParts) return null;
  const saves = collectAreaSaves(state, cast, rng, findHero, actor =>
    burstCheck(state, source, actor, spell, geometry.centerFor(actor), dc, modifier, damageParts));
  if (saves.waiting) return { waiting: saves.waiting.state };
  const area = resolveSpellArea(state, source, spell, originId, caster.level, slotLevel, dc, modifier, rng,
     upcastDamageType, undefined, placement, { damageParts, completed: saves.completed }, sculptedIds, carefulIds);
  if (!area) return null;
  const focus = checkGroupFocus(area.state, heroDamageHits(state, area.results), 0, rng, findHero, caster.id, cast);
  return { area: { ...area, state: focus.state }, log: focus.log };
}

export function directDamageSpell(spell: Spell) {
   return (spell.castingTime === "action" || spell.castingTime === "bonus action") &&
     spell.damage && !spell.group && !spell.concentration && !spellUsesZones(spell) &&
    (spell.resolution === "attack" || (spell.resolution === "save" && !!spell.saveAbility));
}

// Damage dice belong to the cast. A pending save owns them until the recipient
// finishes all choices; a later concentration prompt owns only the applied hit.
export function resolveDirectPlayerSave(state: CombatState, caster: Character, target: Combatant, spell: Spell,
  slotLevel: number, damage: Roll, modifier: HeroSaveModifier, findHero: DamageReactionOffer["findHero"],
  rng: Rng = defaultRng, readied?: true, finalRoll?: D20Result, readiedMetamagic?: PlayerBurst["readiedMetamagic"]) {
  const source = state.combatants.find(t => t.id === caster.id)!;
  const dc = spellSaveDC(caster, spell)!;
  const ability = spell.saveAbility!;
  let save: ReturnType<typeof savingThrow> | null = null;
  if (finalRoll) save = { ...finalRoll, dc, success: finalRoll.total >= dc };
  else if (!automaticallyFailsCombatSave(target, ability)) {
    const check = directDamageCheck(state, source, target, spell, dc, modifier);
    const result = beginEffectSave(state, target, findHero?.(target.id), check, { playerBurst: {
      kind: "direct", sourceId: source.id, targetId: target.id, spell: spell.key, slotLevel, dice: damage.rolls, readied, readiedMetamagic,
    } }, rng);
    if (result.pending) return { waiting: { ...state, pendingReaction: result.pending } };
    save = result.roll;
  }
  const dealt = damageForSavingThrow(target, ability, damage.total, save?.success, spell.halfOnSave);
  const hit = spell.key === "harm" ? resolveHarm(state, target, dealt, !save?.success, rng, true)
    : resolveCombatDamage(target, dealt, false, rng, spell.damageType, state, undefined,
      dealt > 0 ? curseSpellDamage(target, source.id, false, rng) : undefined, false, false, "defer");
  const disintegrated = spell.key === "disintegrate" && target.hp > 0 && hit.target.hp === 0;
  let wounded = disintegrated ? killCombatant(hit.target) : hit.target;
  const mockery = spell.key === "vicious_mockery" && !save?.success && lifeAtZero(wounded)?.status !== "dead";
  if (mockery) wounded = { ...wounded, mockeryExpiresRound: state.round + Number(state.combatants.indexOf(target) <= state.turnIndex) };
  const next = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t => t.id === target.id ? wounded : t) });
  const hits = hit.damage > 0 ? [{ targetId: target.id, damage: hit.damage }] : [];
  const focus = checkGroupFocus(next, hits, 0, rng, findHero, source.id, { sourceId: source.id, spell: spell.key, slotLevel, readied, readiedMetamagic });
  const verdict = save ? `${save.total} vs DC ${dc} — ${save.success ? "success" : "failure"}` : `automatic failure vs DC ${dc}`;
  const summary = `${target.name}: ${ability.toUpperCase()} ${verdict}. ${hit.damage} ${spell.damageType} damage, ${wounded.hp}/${wounded.maxHp} HP.` +
    describeDamageEffects(target.name, hit) + (disintegrated ? ` ${target.name} disintegrates.` : "") +
    (mockery ? " The target's next attack roll has disadvantage." : "") + (focus.log ?? "");
  return { state: focus.state, summary, hits, details: { save, damageRoll: damage, damage: hit.damage, damageType: spell.damageType,
    targetHp: wounded.hp, targetMaxHp: wounded.maxHp, downed: wounded.hp === 0, life: wounded.life, disintegrated,
    absorbed: hit.absorbed, deathWard: hit.deathWard, relentlessRage: hit.relentlessRage, concentration: hit.concentration } };
}

export function pendingPlayerBurst(state: CombatState, prompt: SavePrompt, hero: Character, caster?: Character | null) {
  const cast = prompt.playerBurst;
  const active = currentCombatant(state);
  const source = cast?.readied ? state.combatants.find(t => t.id === cast.sourceId) : active;
  const actor = state.combatants.find(t => t.id === prompt.targetId);
  if (!cast || !caster || !state.active || !active || source?.kind !== "pc" || source.withdrawn || source.id !== cast.sourceId || caster.id !== source.id ||
    actor?.kind !== "pc" || actor.id !== hero.id || actor.withdrawn || !state.turn || state.turn.pendingAttack ||
    prompt.hazard || prompt.fallFocus ||
    prompt.monsterSave || prompt.initialSpell || prompt.danceConcentrationId || prompt.endTurn || prompt.grease) return null;
   const option = castMetamagic(state.turn, cast.spell, cast.readied);
   const spell = cast.readiedMetamagic ? cast.readied && readyMetamagicSpell(caster, SPELLS[cast.spell], cast.readiedMetamagic, true)
     : option ? canUseMetamagic(caster, SPELLS[cast.spell], option, true, cast.slotLevel) : SPELLS[cast.spell];
   if (!spell) return null;
  const action = state.turn.surgeAction ?? state.turn.action;
  if (spell.level ? cast.slotLevel < spell.level : cast.slotLevel !== 0) return null;
  if (cast.readied) {
    if (!source.reactionSpent || source.concentration?.readiedTrigger || !ReadiedSpellKeySchema.safeParse(spell.key).success) return null;
   } else if (option === "quickened" ? !state.turn.bonusSpell :
     spell.level ? action !== "leveled-spell" : action !== "cantrip" && action !== "leveled-spell") return null;
   const grouped = spell.key === "acid_splash" || spell.key === "chain_lightning" || (spell.key === "poison_spray" && spell.twinned);
   const direct = directDamageSpell(spell);
   const rays = spellUsesAttackSequence(spell);
  const burst = spellUsesZones(spell) && !spell.concentration && spell.resolution === "save" && spell.damage && spell.saveAbility;
  if ((cast.kind === "group" && !grouped) || (cast.kind === "burst" && !burst) ||
    (cast.kind === "direct" && (!direct || spell.resolution !== "save")) ||
     (cast.kind === "focus" && !direct && !burst && !grouped && spell.key !== "magic_missile" && !rays)) return null;
  const held = prompt.inspired ?? prompt.failed;
  const resistance = rollCantripSource(state, actor.id, "resistance");
  if (held ? held.dc !== prompt.dc || !validSaveFace(held) : !resistance ||
    (cast.kind === "focus" && resistance.id === actor.id)) return null;
  if (cast.kind === "focus") {
    if ((direct || cast.rays) && (cast.hits.length !== 1 || source.id === actor.id)) return null;
     if (Boolean(cast.rays) !== rays) return null;
    if (cast.rays && (cast.rays.targetIds[0] !== actor.id || cast.rays.spell !== cast.spell ||
      cast.rays.slotLevel !== cast.slotLevel || cast.rays.readied !== cast.readied || cast.rays.readiedMetamagic !== cast.readiedMetamagic ||
      cast.rays.targetIds.length > spellTargetCount(spell, caster.level, cast.slotLevel) ||
      cast.rays.targetIds.some(id => id === caster.id || !state.combatants.some(t => t.id === id)))) return null;
    const hit = cast.hits.find(h => h.targetId === actor.id);
    const recipients = state.combatants.filter(t => t.kind === "pc" && cast.hits.some(h => h.targetId === t.id));
    if (!hit || actor.concentration?.id !== cast.concentrationId || !canConcentrate(actor) ||
      recipients.length !== cast.hits.length || recipients.some((t, i) => t.id !== cast.hits[i].targetId)) return null;
    const check = focusCheck(state, actor, hit.damage);
    return check.reason === prompt.reason && check.dc === prompt.dc && prompt.ability === "con" ? check : null;
  }
  if (spellSaveDC(caster, cast.kind === "burst" ? undefined : spell) !== prompt.dc ||
    spell.name !== prompt.reason || spell.saveAbility !== prompt.ability) return null;
  if (cast.kind === "direct") {
    const distance = encounterEffectDistance(state, source, actor);
    if (cast.targetId !== actor.id || combatTargetBlocker(state, source, actor, spell) ||
      (distance !== null && distance > (spellRangeFeet(spell) ?? -1)) ||
      globeBlocks(state, source.zoneId, actor.zoneId, spell.level) || automaticallyFailsCombatSave(actor, prompt.ability) ||
      (spell.key === "harm" && (!actor.hp || actor.wildShape)) || (spell.key === "disintegrate" && sphereAround(state, actor)) ||
      (spell.key === "blight" && isUndeadOrConstruct(actor)) ||
      (spell.key === "vicious_mockery" && actor.conditions.includes("deafened")) ||
      !storedDamage(spellDamageExpression(spell, caster.level, cast.slotLevel) ?? "", cast.dice)) return null;
    return directDamageCheck(state, source, actor, spell, prompt.dc, (t, ability) => savingThrowModifier(hero, ability, t));
  }
  if (cast.targets[cast.completed.length] !== actor.id) return null;
  if (cast.kind === "group") {
    const selected = cast.selected.filter(id => cast.targets.includes(id));
    if (validateSpellGroupTargets(state, caster, spell, cast.slotLevel, cast.selected, undefined, cast.readied) ||
      selected.length !== cast.targets.length || selected.some((id, i) => id !== cast.targets[i]) ||
      !storedDamage(spellDamageExpression(spell, caster.level, cast.slotLevel) ?? "", cast.dice) ||
      cast.targets.some(id => globeBlocks(state, source.zoneId, state.combatants.find(t => t.id === id)?.zoneId, spell.level)) ||
       cast.completed.some((face, i) => carefulGroupSave(state, source.id, selected[i], spell.key) ||
         automaticallyFailsCombatSave(state.combatants.find(t => t.id === selected[i])!, prompt.ability)
        ? face !== null : !face || !validSaveFace(face) || face.total !== face.natural + face.modifier)) return null;
    return groupDamageCheck(state, source, actor, spell, cast.selected[0], prompt.dc, savingThrowModifier(hero, prompt.ability, actor));
  }
  const geometry = burstGeometry(state, source, spell, cast.originId, cast.slotLevel, cast.upcastDamageType, burstPlacement(cast));
  const parts = storedAreaDamage(cast, caster.level);
   if (!geometry || !parts || !validSculptedIds(state, caster, source, spell, cast.slotLevel, geometry.targets, cast.sculptedIds) ||
     (Boolean(cast.carefulIds) !== (option === "careful")) || (cast.carefulIds && cast.sculptedIds) ||
     !validCarefulIds(state, caster, source, spell, geometry.targets, cast.carefulIds, true)) return null;
   const targets = [...geometry.targets.keys()].filter(id => !cast.sculptedIds?.includes(id) && !cast.carefulIds?.includes(id));
  if (targets.length !== cast.targets.length || targets.some((id, i) => id !== cast.targets[i]) ||
    cast.completed.some((face, i) => automaticallyFailsCombatSave(geometry.targets.get(cast.targets[i])!, prompt.ability)
      ? face !== null : !face || !validSaveFace(face) || face.total !== face.natural + face.modifier)) return null;
  return burstCheck(state, source, actor, spell, geometry.centerFor(actor), prompt.dc,
    (target, ability) => savingThrowModifier(hero, ability, target), parts);
}

export function resumePlayerBurst(state: CombatState, hero: Character, prompt: SavePrompt, roll: D20Result,
  rng: Rng = defaultRng, difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): TurnAdvanceResult {
  const cast = prompt.playerBurst!;
  const offer = withUpdatedHero(offerDamage, hero);
  const caster = offer?.findHero?.(cast.sourceId)!;
  state = { ...state, pendingReaction: undefined };
  const logs: string[] = [];
  let hits: AreaHits;
  let events: AreaEvent[] = [];
  if (cast.kind === "focus") {
    hits = cast.hits;
    if (roll.total < prompt.dc) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t =>
      t.id === hero.id ? { ...t, concentration: undefined } : t) });
    const focus = checkGroupFocus(state, hits, hits.findIndex(h => h.targetId === hero.id) + 1, rng, offer?.findHero, caster.id, cast);
    state = focus.state;
    if (focus.log) logs.push(focus.log);
  } else {
     const option = cast.readiedMetamagic ?? castMetamagic(state.turn, cast.spell, cast.readied);
      const spell = option ? metamagicSpell(SPELLS[cast.spell], option, cast.slotLevel)! : SPELLS[cast.spell];
    const modifier: HeroSaveModifier = (t, ability) => t.kind === "pc" ? heroSaveModifier?.(t, ability) ?? 0
      : (ability === "int" || ability === "cha") && combatConditions(t).includes("feebleminded") ? -5 : monsterStats(t)?.saves?.[ability] ?? 0;
    const { natural, discarded, mode, total, modifier: bonus } = roll;
    if (cast.kind === "direct") {
      const damage = storedDamage(spellDamageExpression(spell, caster.level, cast.slotLevel)!, cast.dice)!;
      const target = state.combatants.find(t => t.id === cast.targetId)!;
      const result = resolveDirectPlayerSave(state, caster, target, spell, cast.slotLevel, damage, modifier, offer?.findHero, rng,
        cast.readied, roll, cast.readiedMetamagic);
      if (result.waiting) throw new Error("A finalized save cannot request another roll.");
      hits = result.hits;
      logs.push(`${spell.name}. ${result.summary}`);
      state = settleStoppedTime(state, result.state);
    } else if (cast.kind === "group") {
      const group = resolveSpellGroup(state, caster, spell, cast.slotLevel, cast.selected, modifier, false, rng,
        undefined, undefined, undefined, cast.readied, offer?.findHero,
        { ...cast, completed: [...cast.completed, { natural, discarded, mode, total, modifier: bonus }] });
      if (!group.ok) throw new Error(group.error);
      if (group.state.pendingReaction?.kind === "save" && group.state.pendingReaction.playerBurst?.kind === "group")
        return { state: group.state, outcome: "ongoing" };
      hits = heroDamageHits(state, group.targets);
      logs.push(...group.targets.map(t => t.summary));
      state = settleStoppedTime(state, reconcileSpellConditions(darkOnesBlessing(state, group.state, caster)));
    } else {
      const result = resolvePlayerBurst(state, caster, spell, cast.originId, cast.slotLevel, modifier, rng,
        cast.upcastDamageType, burstPlacement(cast), offer?.findHero,
        { ...cast, completed: [...cast.completed, { natural, discarded, mode, total, modifier: bonus }] })!;
      if (result.waiting) return { state: result.waiting, outcome: "ongoing" };
      const area = result.area;
      hits = heroDamageHits(state, area.results);
      events = area.areaEvents;
      const visible = area.results.filter(hit => !state.combatants.find(t => t.id === hit.targetId)?.hiding);
      logs.push(`${spell.name}: ${area.damageParts.map(p => `${p.roll.total} ${p.type}`).join(" + ")} damage.`,
         ...visible.map(hit => `${hit.careful ? `${hit.name} succeeds with Careful Spell and takes` : `${hit.name} takes`} ${hit.damage} damage.${hit.pushedFeet ? ` Pushed ${hit.pushedFeet} ft.` : ""}${hit.condition ? ` Becomes ${hit.condition}.` : ""}`));
      if (result.log) logs.push(result.log);
      state = settleStoppedTime(state, reconcileSpellConditions(darkOnesBlessing(state, area.state, caster)));
    }
  }
  const active = currentCombatant(state);
  let down = active?.hp === 0 && (!cast.readied || hits.some(hit => hit.targetId === active.id));
  // The first ray in the saved suffix already hit. Resume at the next ray
  // whether or not the recipient also has a damage reaction.
   const rays = cast.kind === "focus" && cast.rays && cast.rays.targetIds.length > 1
     ? { ...cast.rays, targetIds: cast.rays.targetIds.slice(1), repellingBeams: cast.rays.repellingBeams?.slice(1) } : undefined;
  if (!pendingCombatReaction(state)) state = offer?.(state, caster.id, hits,
    rays ? { kind: "spell-rays", cast: rays } : down ? { kind: "advance" } : undefined) ?? state;
  if (rays && !pendingCombatReaction(state)) {
    const rest = resolveSpellRays(state, caster, rays, (t, ability) => t.kind === "monster"
      ? monsterStats(t)?.saves?.[ability] ?? 0 : heroSaveModifier?.(t, ability) ?? 0, rng, offerReaction, offer);
    logs.push(...rest.targets.map(t => t.summary), rest.reactionLog ?? "");
    state = settleStoppedTime(state, darkOnesBlessing(state, rest.state, caster));
    down ||= currentCombatant(state)?.hp === 0 && (active?.hp ?? 0) > 0;
  }
  if (cast.readied && !down) state = offerQueuedReady(state);
  const outcome = pendingCombatReaction(state) ? "ongoing" : combatOutcome(state);
  const next: TurnAdvanceResult = outcome !== "ongoing" ? { state: { ...state, active: false }, outcome }
    : down && !pendingCombatReaction(state) ? advanceTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offer)
    : { state, outcome };
  return { ...next, areaEvents: [...events, ...(next.areaEvents ?? [])], reactionLog: [...logs, next.reactionLog].filter(Boolean).join(" ") };
}

function finishMonsterArea(state: CombatState, source: Combatant, spell: Spell, originId: string, slotLevel: number,
  target: Combatant, cast: MonsterAreaCast | undefined, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: HeroSaveModifier, offerDamage?: DamageReactionOffer): MonsterTurnResult | null {
  const casting = monsterStats(source)!.spellcasting!;
  const modifier: HeroSaveModifier = (affected, ability) => affected.kind === "monster"
    ? monsterStats(affected)?.saves?.[ability] ?? 0 : heroSaveModifier?.(affected, ability) ?? 0;
  let saved: { completed: MonsterAreaCast["completed"]; damageParts: { type: DamageType; roll: Roll }[] } | undefined;
  if (cast) {
    const damageParts = storedAreaDamage(cast, casting.level);
    if (!damageParts) return null;
    const ability = spell.saveAbility!;
    const saves = collectAreaSaves(state, cast, rng, offerDamage?.findHero, actor => automaticallyFailsCombatSave(actor, ability)
      ? null : areaCheck(state, source, actor, spell, originId, casting.dc, modifier(actor, ability)));
    if (saves.waiting) return saves.waiting;
    saved = { completed: saves.completed, damageParts };
  }
  const area = resolveSpellArea(state, source, spell, originId, casting.level, slotLevel, casting.dc, modifier,
    rng, undefined, difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY, undefined, saved);
  if (!area) return null;
  const summary = area.results.map(hit => `${hit.name} takes ${hit.damage} damage.`).join(" ");
  const hits = heroDamageHits(state, area.results);
  const advanced = finishAreaFocus(area.state, source.id, hits, saved ? 0 : hits.length, rng, difficulty, heroSaveModifier, offerDamage);
  return { ...advanced, action: null, areaEvents: [...area.areaEvents, ...(advanced.areaEvents ?? [])],
    spell: { monsterId: source.id, targetId: target.id, spell: spell.key, slotLevel, originId,
      targetHp: area.results.find(hit => hit.targetId === target.id)?.hp ?? target.hp,
      targets: area.results, damageParts: area.damageParts },
    log: `${source.name} casts ${spell.name} at ${area.origin.name}. ${summary}${advanced.log ? ` ${advanced.log}` : ""}` };
}

export function heroDamageHits(state: CombatState, results: { targetId: string; damage?: number }[]) {
  const hits = new Map(results.map(hit => [hit.targetId, hit.damage]));
  return state.combatants.flatMap(t => {
    const damage = hits.get(t.id) ?? 0;
    return t.kind === "pc" && damage > 0 ? [{ targetId: t.id, damage }] : [];
  });
}

// The shared hit is already applied. Keep the full list for post-damage reactions,
// but only check concentration for the remaining recipients.
function finishAreaFocus(state: CombatState, sourceId: string, hits: AreaHits, start: number, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier, offerDamage?: DamageReactionOffer,
  kind: "spell" | "breath" = "spell"): MonsterTurnResult {
  const checked = checkGroupFocus(state, hits, start, rng, offerDamage?.findHero, sourceId, kind);
  if (checked.state.pendingReaction) return { ...checked, action: null, outcome: "ongoing" };
  const followUp = kind === "breath" && monsterStats(currentCombatant(state)!)?.breathReplacesFirstAttack &&
    state.turn?.monsterAttacks === 1 && combatOutcome(checked.state) === "ongoing";
  const result = finishDamageStep(checked.state, sourceId, hits, kind === "spell"
    ? { kind: "after-monster-spell", endTurn: true } : followUp ? undefined : { kind: "advance" },
    rng, difficulty, heroSaveModifier, offerDamage);
  return { ...result, log: [checked.log, result.log].filter(Boolean).join(" ") || null };
}

export function checkGroupFocus(state: CombatState, hits: AreaHits, start: number, rng: Rng,
  findHero?: DamageReactionOffer["findHero"], sourceId?: string,
  next: "spell" | "breath" | (Pick<PlayerBurst, "sourceId" | "spell" | "slotLevel" | "readied" | "readiedMetamagic"> & { rays?: SpellRays }) = "spell") {
  const logs: string[] = [];
  for (const { targetId, damage } of hits.slice(start)) {
    const actor = state.combatants.find(t => t.id === targetId)!;
    if (!actor.concentration || !canConcentrate(actor)) continue;
    const concentrationId = actor.concentration.id;
    const result = beginEffectSave(state, actor, findHero?.(targetId), focusCheck(state, actor, damage),
      typeof next === "object" ? { playerBurst: { kind: "focus", sourceId: next.sourceId, spell: next.spell, slotLevel: next.slotLevel,
        readied: next.readied, readiedMetamagic: next.readiedMetamagic, rays: next.rays, concentrationId, hits } }
        : sourceId ? { monsterSave: { kind: "concentration", sourceId, concentrationId, damage, next, areaHits: hits } }
        : { fallFocus: { concentrationId, hits } }, rng);
    if (result.pending) return { state: { ...state, pendingReaction: result.pending }, log: logs.join(" ") || null };
    const ended = !result.roll.success;
    logs.push(describeConcentration(actor.name, { spell: actor.concentration.spell, save: result.roll, ended }));
    if (ended) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(t =>
      t.id === targetId ? { ...t, concentration: undefined } : t) });
  }
  return { state, log: logs.join(" ") || null };
}

export function pendingFallFocus(state: CombatState, prompt: SavePrompt) {
  const step = prompt.fallFocus;
  const target = state.combatants.find(t => t.id === prompt.targetId);
  const hit = step?.hits.find(h => h.targetId === prompt.targetId);
  if (!step || !hit || !state.active || state.timeStop || state.turn?.pendingAttack || prompt.monsterSave || prompt.endTurn ||
    prompt.grease || prompt.danceConcentrationId || prompt.initialSpell || target?.kind !== "pc" ||
    target.concentration?.id !== step.concentrationId || !canConcentrate(target) || prompt.ability !== "con" ||
    new Set(step.hits.map(h => h.targetId)).size !== step.hits.length ||
    step.hits.some(h => !state.combatants.some(t => t.kind === "pc" && t.id === h.targetId))) return null;
  const check = focusCheck(state, target, hit.damage);
  const held = prompt.inspired ?? prompt.failed;
  const resistance = rollCantripSource(state, target.id, "resistance");
  if (prompt.dc !== check.dc || prompt.reason !== check.reason ||
    (held ? held.dc !== prompt.dc || !validSaveFace(held) : !resistance || resistance.id === target.id)) return null;
  return check;
}

export function resumeFallFocus(state: CombatState, prompt: SavePrompt, roll: D20Result, findHero: DamageReactionOffer["findHero"],
  rng: Rng = defaultRng): MonsterTurnResult {
  const hits = prompt.fallFocus!.hits;
  const start = hits.findIndex(h => h.targetId === prompt.targetId) + 1;
  const actor = state.combatants.find(t => t.id === prompt.targetId)!;
  const ended = roll.total < prompt.dc;
  const log = describeConcentration(actor.name, { spell: actor.concentration!.spell, ended,
    save: { ...roll, dc: prompt.dc, success: !ended } });
  state = reconcileSpellConditions({ ...state, pendingReaction: undefined, combatants: state.combatants.map(t =>
    ended && t.id === actor.id ? { ...t, concentration: undefined } : t) });
  const checked = checkGroupFocus(state, hits, start, rng, findHero);
  const result = checked.state.pendingReaction ? { state: checked.state, outcome: "ongoing" as const, action: null }
    : resumeDamageStep(checked.state, undefined);
  return { ...result, log: [log, checked.log].filter(Boolean).join(" ") };
}

function directDamageCheck(state: CombatState, caster: Combatant, target: Combatant, spell: Spell, dc: number,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number) {
  const ability = spell.saveAbility!;
  return { ability, dc, reason: spell.name, modifier: directSpellSaveModifier(state, caster, target, spell, ability, heroSaveModifier),
     mode: damageSaveMode(target, ability, spell.damageType, true, heightenedSave(state, caster.id, target.id, spell.key), caster, state) };
}

function finishMonsterDamageSpell(state: CombatState, source: Combatant, target: Combatant, spell: Spell, slotLevel: number,
  damageRoll: Roll, rolledSave: ReturnType<typeof savingThrow> | null, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer): MonsterTurnResult {
  const ability = spell.saveAbility!;
  const resisted = useLegendaryResistance(target, rolledSave,
    spell.key === "vicious_mockery" || damageAfterResistance(target, damageRoll.total, spell.damageType, state) > 0);
  const { save, success } = resisted;
  const dealt = damageForSavingThrow(target, ability, monsterAttackDamage(damageRoll.total, difficulty), success, spell.halfOnSave);
  const aftermath = resolveCombatDamage(resisted.target, dealt, false, rng, spell.damageType, state, undefined, undefined, false, false, offerDamage?.findHero);
  const disintegrated = spell.key === "disintegrate" && target.hp > 0 && aftermath.target.hp === 0;
  let recipient = disintegrated ? killCombatant(aftermath.target) : aftermath.target;
  if (spell.key === "vicious_mockery" && !success && canTakeTurn(recipient)) {
    recipient = { ...recipient, mockeryExpiresRound: state.round + Number(state.combatants.indexOf(target) < state.turnIndex) };
  }
  const resolution = { monsterId: source.id, targetId: target.id, spell: spell.key, slotLevel, targetHp: recipient.hp,
    save, damageRoll, damage: aftermath.damage, concentration: aftermath.concentration, fortitude: aftermath.fortitude,
    relentlessRage: aftermath.relentlessRage, ...(disintegrated && { disintegrated }) };
  const check = resisted.legendaryResistance ? "Legendary Resistance"
    : save ? `${ability.toUpperCase()} ${save.total} vs DC ${save.dc}` : `automatic failure vs DC ${monsterStats(source)!.spellcasting!.dc}`;
  const summary = `${target.name} takes ${aftermath.damage} damage (${check}) and is at ${recipient.hp}/${recipient.maxHp} HP.${describeDamageEffects(target.name, aftermath)}`;
  const next = { ...state, combatants: state.combatants.map(actor => actor.id === recipient.id ? recipient : actor) };
  const advanced = finishDamageStep(next, source.id, [resolution], { kind: "after-monster-spell", endTurn: true },
    rng, difficulty, heroSaveModifier, offerDamage, aftermath.pendingFocus);
  return { ...advanced, action: null, spell: resolution,
    log: `${source.name} casts ${spell.name}${slotLevel ? ` (level ${slotLevel})` : ""}. ${summary}${disintegrated ? ` ${target.name} disintegrates.` : ""}` };
}

function pendingBreathCheck(state: CombatState, source: Combatant, target: Combatant, hero: Character,
  step: BreathStep, prompt: SavePrompt) {
  const stats = monsterStats(source);
  const breath = step.alternate ? stats?.alternateBreath : stats?.breath;
  const aim = state.combatants.find(t => t.id === step.aimId);
  if (!breath || !aim || !canTakeTurn(aim) || partySide(aim) === partySide(source) ||
    !state.turn?.rechargeChecked || state.turn.action !== "other" || Boolean(source.breathSpent) === Boolean(breath.visibleTargets) ||
    prompt.reason !== breath.name || prompt.dc !== breath.dc || prompt.ability !== (breath.saveAbility ?? "dex") ||
    step.targets[step.completed.length] !== target.id) return null;
  if (breath.shape && state.layout && source.zoneId) {
    if (!directionalAreaChoices(state.layout, source.zoneId, { shape: breath.shape, length: breath.range })
      .some(zone => zone.id === step.toward)) return null;
  } else if (step.toward !== undefined || (encounterEffectDistance(state, source, aim) ?? 0) > breath.range ||
    ((breath.radius !== undefined || breath.visibleTargets) && !canSeeCombatant(state, source, aim))) return null;
  const targets = breathTargets(state, source, aim, breath, step.toward);
  if (targets.length !== step.targets.length || targets.some((t, i) => t.id !== step.targets[i]) ||
    step.dice.length !== (breath.damage ? breath.visibleTargets ? targets.length : 1 : 0) ||
    step.dice.some(faces => !storedDamage(breath.damage!, faces)) ||
    step.completed.some((face, i) => breathCheck(state, source, targets[i], breath)
      ? !face || !validSaveFace(face) || face.total !== face.natural + face.modifier : face !== null)) return null;
  return breathCheck(state, source, target, breath, (actor, ability) => savingThrowModifier(hero, ability, actor));
}

export function pendingMonsterSave(state: CombatState, prompt: SavePrompt, hero: Character) {
  const step = prompt.monsterSave;
  const active = currentCombatant(state);
  const source = state.combatants.find(actor => actor.id === step?.sourceId);
  const target = state.combatants.find(actor => actor.id === prompt.targetId);
  if (!step || !state.active || !state.turn || state.turn.pendingAttack || prompt.initialSpell || prompt.endTurn || prompt.fallFocus ||
    prompt.grease || prompt.danceConcentrationId || source?.kind !== "monster" || !target || target.kind !== "pc" ||
    !active || source.withdrawn || target.withdrawn || hero.id !== target.id) return null;
  const held = prompt.inspired ?? prompt.failed;
  const resistance = rollCantripSource(state, target.id, "resistance");
  if (held ? held.dc !== prompt.dc || !validSaveFace(held) : !resistance ||
    (step.kind === "concentration" && resistance.id === target.id)) return null;
  const action = state.turn.action;
  if (step.kind === "breath") return source.id === active.id ? pendingBreathCheck(state, source, target, hero, step, prompt) : null;
  if (step.kind === "concentration") {
    if (step.next === "breath") {
      const stats = monsterStats(source);
      if (!step.areaHits || !stats?.breath || !state.turn.rechargeChecked || action !== "other" ||
        (!source.breathSpent && !stats.breath.visibleTargets) ||
        (stats.breathReplacesFirstAttack && state.turn.monsterAttacks !== 1)) return null;
    }
    if (step.areaHits) {
      const recipients = state.combatants.filter(t => t.kind === "pc" && step.areaHits!.some(hit => hit.targetId === t.id));
      if ((step.next !== "breath" && (step.next !== "spell" || action !== "leveled-spell")) || recipients.length !== step.areaHits.length ||
        step.areaHits.some((hit, i) => hit.targetId !== recipients[i].id) ||
        !step.areaHits.some(hit => hit.targetId === target.id && hit.damage === step.damage)) return null;
    }
    if (target.concentration?.id !== step.concentrationId || !canConcentrate(target)) return null;
    const next = step.next;
    if (typeof next === "object") {
      if (!source.reactionSpent || !state.layout) return null;
       if (next.kind === "departure") {
         if (!validDepartureMover(state, target, next)) return null;
      } else if (!target.reactionSpent || target.readiedMove || active.id === target.id ||
        next.zoneIds.some(id => !state.layout?.zones.some(z => z.id === id))) return null;
    } else if (next === "legendary") {
      if (active.id !== target.id || !monsterStats(source)?.legendaryAttack || !source.legendaryActionsSpent) return null;
    } else if (source.id !== active.id || (next === "continue" && !state.turn.monsterAttacks) ||
      (next === "spell" ? !monsterStats(source)?.spellcasting || (action !== "cantrip" && action !== "leveled-spell")
        : action === "cantrip" || action === "leveled-spell")) return null;
    const check = focusCheck(state, target, step.damage);
    return prompt.dc === check.dc && prompt.reason === check.reason && prompt.ability === "con" ? check : null;
  }
  const spell = SPELLS[step.spell];
  const casting = monsterStats(source)?.spellcasting;
  if (source.id !== active.id || !casting?.prepared.includes(step.spell) || casting.dc !== prompt.dc || spell.name !== prompt.reason ||
    spell.saveAbility !== prompt.ability || automaticallyFailsCombatSave(target, prompt.ability) ||
    (spell.level ? action !== "leveled-spell" || step.slotLevel < spell.level ||
      (casting.atWill?.includes(step.spell) ? step.slotLevel !== spell.level : !source.monsterSlotsUsed?.[step.slotLevel - 1])
      : action !== "cantrip" || step.slotLevel !== 0)) return null;
  if (step.kind === "area") {
    if (!spellAreaOrigins(state, source, spell).some(z => z.id === step.originId) ||
      !storedAreaDamage(step, casting.level) || step.targets[step.completed.length] !== target.id) return null;
    const targets = spellAreaTargets(state, step.originId, spell);
    if (targets.length !== step.targets.length || targets.some((t, i) => t.id !== step.targets[i]) ||
      step.completed.some((face, i) => automaticallyFailsCombatSave(targets[i], prompt.ability)
        ? face !== null : !face || !validSaveFace(face) || face.total !== face.natural + face.modifier)) return null;
    return areaCheck(state, source, target, spell, step.originId, casting.dc, savingThrowModifier(hero, prompt.ability, target));
  }
  if (!storedDamage(spellDamageExpression(spell, casting.level, step.slotLevel) ?? "", step.dice)) return null;
  return directDamageCheck(state, source, target, spell, casting.dc, (actor, ability) => savingThrowModifier(hero, ability, actor));
}

function withUpdatedHero(offer: DamageReactionOffer | undefined, hero: Character) {
  return offer && Object.assign((...args: Parameters<DamageReactionOffer>) => offer(...args),
    { findHero: (id: string) => id === hero.id ? hero : offer.findHero?.(id) });
}

export function resumeMonsterSave(state: CombatState, hero: Character, prompt: SavePrompt, roll: D20Result,
  rng: Rng = defaultRng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): MonsterTurnResult {
  const step = prompt.monsterSave!;
  const source = state.combatants.find(actor => actor.id === step.sourceId)!;
  const target = state.combatants.find(actor => actor.id === hero.id)!;
  state = { ...state, pendingReaction: undefined };
  const save = { ...roll, dc: prompt.dc, success: roll.total >= prompt.dc };
  // The pending reroll may have just spent the hero's last use.
  const offer = withUpdatedHero(offerDamage, hero);
  if (step.kind === "breath") {
    const stats = monsterStats(source)!;
    const breath = step.alternate ? stats.alternateBreath! : stats.breath!;
    const aim = state.combatants.find(actor => actor.id === step.aimId)!;
    const { natural, discarded, modifier, total, mode } = roll;
    return resolveMonsterBreath(state, source, aim, breath, rng, difficulty, heroSaveModifier, step.toward, offer,
      { ...step, completed: [...step.completed, { natural, discarded, modifier, total, mode }] });
  }
  if (step.kind === "area") {
    const { natural, discarded, modifier, total, mode } = roll;
    const cast = { ...step, completed: [...step.completed, { natural, discarded, modifier, total, mode }] };
    const aimed = state.combatants.find(actor => partySide(actor) && cast.targets.includes(actor.id)) ?? target;
    return finishMonsterArea(state, source, SPELLS[step.spell], step.originId, step.slotLevel, aimed, cast,
      rng, difficulty, heroSaveModifier, offer)!;
  }
  if (step.kind === "spell") {
    const spell = SPELLS[step.spell];
    const expression = spellDamageExpression(spell, monsterStats(source)!.spellcasting!.level, step.slotLevel)!;
    const damage = storedDamage(expression, step.dice)!;
    return finishMonsterDamageSpell(state, source, target, spell, step.slotLevel, damage, save, rng, difficulty, heroSaveModifier, offer);
  }
  const spell = target.concentration!.spell;
  if (!save.success) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map(actor =>
    actor.id === target.id ? { ...actor, concentration: undefined } : actor) });
  const next = resumeAfterFocus(state, target.id, step, rng, difficulty, heroSaveModifier, offerReaction, offer);
  return { ...next, log: `${target.name} ${save.success ? "maintains" : "loses"} concentration on ${SPELLS[spell].name}. ${next.log ?? ""}`.trim() };
}

function resumeAfterFocus(state: CombatState, targetId: string, step: FocusStep, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: HeroSaveModifier, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer): MonsterTurnResult {
  const { sourceId, next, areaHits, damage } = step;
  if (next === "breath" || areaHits) {
    if (!areaHits) throw new Error("Missing damage recipients for breath concentration");
    const start = areaHits.findIndex(hit => hit.targetId === targetId) + 1;
    return finishAreaFocus(state, sourceId, areaHits, start, rng, difficulty, heroSaveModifier, offerDamage,
      next === "breath" ? "breath" : "spell");
  }
  if (typeof next === "object" && next.kind === "readied-departure") {
    const route: ReadiedRoute = { ...next, kind: "readied-route", moverId: targetId };
    const moved = followReadiedRoute(state, route, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...moved, action: null, opportunityAttacks: moved.reactions };
  }
  const continuation: DamageReactionContinuation = typeof next === "object" ? next
    : next === "legendary" ? { kind: "after-legendary-attack" }
    : next === "spell" ? { kind: "after-monster-spell", endTurn: true }
    : { kind: "after-monster-attack", next };
   const offered = offerDamage?.(state, sourceId, [{ targetId, damage, attackTarget: step.attackTarget }], continuation) ?? state;
  if (pendingCombatReaction(offered)) return { state: offered, outcome: "ongoing", action: null, log: null };
  if (continuation.kind === "departure") return resumePlayerDeparture(offered, continuation.destination, rng, difficulty,
    heroSaveModifier, offerReaction, offerDamage, sourceId, continuation.readied && { ...continuation.readied, moverId: targetId });
  if (continuation.kind === "after-legendary-attack") return resumeLegendaryTurn(offered, sourceId, rng, difficulty,
    heroSaveModifier, offerReaction, offerDamage);
  return resumeDamageStep(offered, continuation, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
}

function finishMonsterMissiles(
  state: CombatState, caster: Combatant, target: Combatant, slotLevel: number, rng: Rng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
): MonsterTurnResult {
  const spell = SPELLS.magic_missile;
  const { damageRoll, rolls } = spellDartRolls(spell, monsterStats(caster)!.spellcasting!.level, slotLevel, rng);
  const blocked = Boolean(target.shielded);
  const amount = blocked ? 0 : rolls.reduce((total, roll) => total + monsterAttackDamage(roll.total, difficulty), 0);
  const aftermath = resolveCombatDamage(target, amount, false, rng, spell.damageType, state, undefined, undefined, false, false, offerDamage?.findHero);
  const next = { ...state, combatants: state.combatants.map((entry) => entry.id === target.id ? aftermath.target : entry) };
  const resolution = { monsterId: caster.id, targetId: target.id, spell: spell.key, slotLevel, targetHp: aftermath.target.hp,
    darts: rolls.length, dartRolls: rolls.map((roll) => ({ targetId: target.id, name: target.name, roll, blocked })),
    damageRoll, damage: aftermath.damage, concentration: aftermath.concentration, relentlessRage: aftermath.relentlessRage };
  return {
    ...finishDamageStep(next, caster.id, [resolution], { kind: "after-monster-spell", endTurn: true },
      rng, difficulty, heroSaveModifier, offerDamage, aftermath.pendingFocus),
    action: null, spell: resolution,
    log: `${caster.name} casts Magic Missile (level ${slotLevel}). ${target.name} takes ${aftermath.damage} force damage from ${rolls.length} darts.${describeDamageEffects(target.name, aftermath)}`,
  };
}

function finishMonsterSpellAttack(
  state: CombatState, caster: Combatant, target: Combatant, rolled: D20Result,
  cast: NonNullable<PendingAttackReaction["monsterSpell"]>, rng: Rng, difficulty?: CampaignDifficulty, uncannyDodge = false,
   image: Combatant["mirrorImage"] | null = null, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
    offerDamage?: DamageReactionOffer,
    cuttingDamage?: CuttingDamage,
): MonsterTurnResult | null {
  const stats = monsterStats(caster)?.spellcasting;
  const spell = SPELLS[cast.key];
  if (!stats?.prepared.includes(cast.key) || spell.resolution !== "attack" || !spell.damageType) return null;
  const damage = spellDamageExpression(spell, stats.level, cast.slotLevel);
  if (!damage) return null;
   const weapon: MonsterAttack = { damage, damageType: spell.damageType, attackBonus: stats.attackBonus, magicalWeapon: true };
   if (!image && !cuttingDamage) {
     const pending = offerCuttingDamage(state, caster, target, weapon, rolled, rng, offerDamage?.findHero, { monsterSpell: cast },
       uncannyDodge);
     if (pending) return pending;
   }
   const { action, summary, wounded, attacker, pendingFocus } = applyMonsterAttack(state, caster, weapon, target, rolled, rng, difficulty,
      uncannyDodge, heroSaveModifier, image, spell.attackType === "melee", undefined, offerDamage?.findHero, cuttingDamage);
  const resolved = {
    ...state, pendingShield: undefined, pendingReaction: undefined,
    combatants: state.combatants.map((actor) => actor.id === target.id ? wounded : actor.id === caster.id ? attacker : actor),
  };
  return {
       ...finishDamageStep(resolved, caster.id, [{ ...action, attackTarget: image ? undefined : true }], { kind: "after-monster-spell", endTurn: true },
       rng, difficulty, heroSaveModifier, offerDamage, pendingFocus),
    spell: {
      monsterId: caster.id, targetId: target.id, spell: cast.key, slotLevel: cast.slotLevel,
      targetHp: wounded.hp, attack: action.attack, damage: action.damage, concentration: action.concentration,
    },
    log: `${caster.name} casts ${spell.name} (level ${cast.slotLevel}) at ${target.name}: ${summary}`,
  };
}

function shieldCanReact(state: CombatState, target: Combatant, offer?: AttackReactionOffer) {
  const kind = offer?.(target);
   return (kind === true || kind === "shield" || kind === "subtle-shield") && canUseAttackReaction(target) && !target.rage && !target.shielded &&
     !target.wildShape && !state.timeStop && (kind === "subtle-shield" || !isSilenced(state, target)) && !antimagicAt(state, target.zoneId) &&
    !combatConditions(target).includes("feebleminded");
}

export function offerMissileShield(
  state: CombatState, caster: Combatant, target: Combatant, slotLevel: number, offer?: AttackReactionOffer, heroCast?: HeroMissilesCast,
): MonsterTurnResult | null {
  if (pendingCombatReaction(state) || !shieldCanReact(state, target, offer)) return null;
  return { state: { ...state, pendingReaction: { kind: "magic-missile-shield", id: randomId(),
    attackerId: caster.id, targetId: target.id, slotLevel, heroCast } },
    outcome: "ongoing", action: null, log: `${caster.name} targets ${target.name} with Magic Missile. Waiting for Shield.` };
}

export function missileWeapon(attacker: Combatant) {
  const weapon = monsterStats(attacker)?.rangedAttack;
  return weapon && ["piercing", "bludgeoning", "slashing"].includes(weapon.damageType) ? weapon : undefined;
}

export function canCatchMissile(state: CombatState, hero: Character, attacker: Combatant, actor: Combatant) {
  const weapon = missileWeapon(attacker);
  if (!weapon || hero.id !== actor.id || hero.className !== "monk" || hero.level < 3 || actor.wildShape) return false;
  // A giant's boulder or oversized thrown weapon can be deflected but not held.
  if (weapon.name === "Harpoon" || (weapon.name === "Rock" && attacker.monsterKind !== "ape") ||
    (["Spear", "Javelin"].includes(weapon.name) && (parseDice(weapon.damage)?.count ?? 1) > 1)) return false;
  return hasMissileCatchingHand(state, hero, actor);
}

export function hasMissileCatchingHand(state: CombatState, hero: Character, actor: Combatant) {
  if (hero.id !== actor.id || hero.className !== "monk" || hero.level < 3 || actor.wildShape) return false;
  const gear = hero.supplies?.equipment;
  const occupied = Number(Boolean(gear?.shield || (gear?.offhand && !actor.thrownOffhand))) +
    Number(characterWeapon(hero, actor).name !== "Unarmed Strike") +
    state.combatants.filter(other => other.grapple?.sourceId === actor.id).length;
  return occupied < 2;
}

export function caughtHeroProjectile(state: CombatState, shooter: Character, actor: Combatant,
  thrownHand?: "weapon" | "offhand", readied?: boolean,
) {
  const source = readied ? state.combatants.find(entry => entry.id === shooter.id) : currentCombatant(state);
  if (source?.id !== shooter.id || source.kind !== "pc" || source.wildShape || source.id === actor.id ||
      (readied ? !source.reactionSpent || source.readiedAttack || thrownHand === "offhand"
        : !state.turn?.weaponAttacks && !state.turn?.surgeWeaponAttacks)) return;
  if (thrownHand) {
    const offhand = thrownHand === "offhand";
    const spent = offhand ? source.thrownOffhand && state.turn?.bonusActionUsed : source.thrownMain;
    return spent ? heroThrownProjectile(shooter, source, offhand) : undefined;
  }
  const projectile = heroAmmunitionProjectile(shooter, source);
  if (projectile && shooter.supplies?.fired?.[projectile.ammunition]) return projectile;
}

export function missileTargets(state: CombatState, actor: Combatant) {
  const range = submerged(state, actor) ? 20 : 60;
  return state.combatants.filter(target => target.kind === "monster" && partySide(target) !== partySide(actor) &&
    target.hp > 0 && isCombatTarget(target) && canTargetCombatant(state, actor, target) &&
    (encounterEffectDistance(state, actor, target) ?? 5) <= range);
}

export function offerAttackReaction(
   state: CombatState, attacker: Combatant, target: Combatant, rolled: D20Result, offer?: AttackReactionOffer,
   details: Omit<Partial<PendingAttackReaction>, "id" | "kind" | "attackerId" | "targetId" | "attack" | "targetAc"> = {},
   criticalThreshold = 20,
): MonsterTurnResult | null {
  if (!offer || state.timeStop || pendingCombatReaction(state)) return null;
  const projectile = details.ranged && monsterStats(attacker)?.rangedAttack;
  if (projectile && (windWallDeflects(state, attacker, target, projectile.name) ||
    prismaticBarrier(state, attacker.zoneId, target.zoneId, projectile.magicalWeapon ? 2 : 1))) return null;
  const origin = state.combatants.find(({ id }) => id === details.heroSpell?.familiarId) ?? attacker;
  const targetAc = combatArmorClass(state, target, origin);
   if (!attackHits(rolled, targetAc, criticalThreshold) || !canUseAttackReaction(target)) return null;
   const shield = shieldCanReact(state, target, offer);
   const defense = !shield && offer(target);
   const dodge = defense === "uncanny-dodge" && canSeeCombatant(state, target, origin);
    const deflect = defense === "deflect-missiles" && !target.wildShape &&
      (details.heroWeapon?.ammunition || details.heroWeapon?.deflectableThrow || (projectile && missileWeapon(attacker)));
  if (!shield && !dodge && !deflect) return null;
  const pending = { ...details, id: randomId(), attackerId: attacker.id, targetId: target.id, attack: rolled, targetAc };
   const spell = details.monsterSpell?.key ?? details.heroSpell?.key ?? details.heroRays?.spell;
   const attackName = spell ? SPELLS[spell].name : details.departure ? "opportunity attack" :
     details.legendaryAttack ? "legendary attack" : "attack";
  return {
    state: { ...state, ...(shield ? { pendingShield: pending } : { pendingReaction: { ...pending, kind: deflect ? "deflect-missiles" : "uncanny-dodge" } }) },
    outcome: "ongoing", action: null,
    log: `${attacker.name}'s ${attackName} would hit ${target.name} (${rolled.total} vs AC ${targetAc}). Waiting for ${shield ? "Shield" : deflect ? "Deflect Missiles" : "Uncanny Dodge"}.`,
  };
}

type CuttingWordsPrompt = Extract<PendingCombatReaction, { kind: "cutting-words" }>;
type ProtectionPrompt = Extract<PendingCombatReaction, { kind: "protection" }>;
type OrdinaryMonsterAttack = Pick<ProtectionPrompt, "attackerId" | "victimId" | "ranged" | "meleeOption">;
type ProtectableAttack = OrdinaryMonsterAttack & Pick<ProtectionPrompt, "departure" | "legendaryAttack" | "monsterSpell">;
type CuttingWordsAttack = Omit<CuttingWordsPrompt, "kind" | "id" | "targetId" | "passed">;
type OffTurnAttack = Pick<ProtectionPrompt, "attackerId" | "victimId" | "departure" | "legendaryAttack">;

function ordinaryMonsterAttack(state: CombatState, { attackerId, victimId, ranged: isRanged, meleeOption }: OrdinaryMonsterAttack) {
  const attacker = currentCombatant(state);
  const target = state.combatants.find(actor => actor.id === victimId);
  const stats = attacker && monsterStats(attacker);
  if (!state.active || state.timeStop || attacker?.kind !== "monster" || attacker.id !== attackerId ||
      !canTakeCombatAction(attacker) || !stats || !target || !isCombatTarget(target) ||
      partySide(target) === partySide(attacker)) return;
  const ranged = isRanged ? stats.rangedAttack : undefined;
  const melee = meleeOption === undefined ? undefined : stats.alternateMelee?.[meleeOption];
  if ((isRanged && (!ranged || meleeOption !== undefined)) ||
      (meleeOption !== undefined && !melee) ||
      (state.turn?.monsterAttacks && Boolean(isRanged) !== Boolean(state.turn.monsterRangedVolley)) ||
      (encounterEffectDistance(state, attacker, target) ?? 0) >
        (ranged ? weaponDistanceLimit(state, attacker, ranged) : melee?.meleeReach ?? stats.meleeReach ?? MELEE_REACH) ||
      !canUseMonsterAttack(state, attacker, target, ranged ?? melee ?? stats) ||
      (ranged && (windWallDeflects(state, attacker, target, ranged.name) ||
        prismaticBarrier(state, attacker.zoneId, target.zoneId, ranged.magicalWeapon ? 2 : 1)))) return;
  return { attacker, target, stats, ranged, melee };
}

function monsterSpellReactionAttack(state: CombatState, attack: OrdinaryMonsterAttack & Pick<ProtectionPrompt, "monsterSpell">) {
  const attacker = currentCombatant(state);
  const target = state.combatants.find(actor => actor.id === attack.victimId);
  const stats = attacker && monsterStats(attacker);
  if (!state.active || attacker?.kind !== "monster" || attacker.id !== attack.attackerId || !canTakeCombatAction(attacker) ||
    !target || !isCombatTarget(target) || !stats?.spellcasting || !attack.monsterSpell || attack.ranged || attack.meleeOption !== undefined) return;
  const { key, slotLevel } = attack.monsterSpell;
  const spell = SPELLS[key];
  if (spell.resolution !== "attack" || !stats.spellcasting.prepared.includes(key)) return;
  return { attacker, target, stats, spell, slotLevel };
}

function cuttingWordsCandidates(state: CombatState, source: Combatant, findHero: NonNullable<DamageReactionOffer["findHero"]>) {
  if (isSilenced(state, source) || combatConditions(source).includes("deafened") ||
      monsterStats(source)?.conditionImmunities?.includes("charmed") || hasCharmImmunity(source, state)) return [];
  return state.combatants.filter(actor => {
    if (actor.kind !== "pc" || !canReact(actor) || isSilenced(state, actor) || !canSeeCombatant(state, actor, source) ||
        (encounterEffectDistance(state, actor, source) ?? 0) > 60) return false;
    const bard = findHero(actor.id);
    return bard?.playerId && bard.className === "bard" && bard.level >= 3 && bard.supplies?.loreCollege &&
      (bard.supplies.inspirationSpent ?? 0) < inspirationUses(bard);
  });
}

type AreaCuttingWordsPrompt = Extract<PendingCombatReaction, { kind: "cutting-words-area" }>;

function offerAreaCuttingWords(state: CombatState, source: Combatant, cast: MonsterAreaCast,
  findHero?: DamageReactionOffer["findHero"], passed?: string[]): MonsterTurnResult | null {
  if (!findHero || state.timeStop || !cast.targets.length) return null;
  const bard = cuttingWordsCandidates(state, source, findHero)[passed?.length ?? 0];
  if (!bard) return null;
  return {
    state: { ...state, pendingReaction: {
      kind: "cutting-words-area", id: randomId(), attackerId: source.id, targetId: bard.id, areaCast: cast, passed,
    } },
    action: null, outcome: "ongoing", log: `Waiting for ${bard.name} to decide whether to use Cutting Words.`,
  };
}

export function validAreaCuttingWords(state: CombatState, prompt: AreaCuttingWordsPrompt,
  findHero: NonNullable<DamageReactionOffer["findHero"]>) {
  const source = currentCombatant(state);
  const casting = source && monsterStats(source)?.spellcasting;
  const { areaCast: cast, passed = [] } = prompt;
  const spell = SPELLS[cast.spell];
  if (!state.active || state.timeStop || state.turn?.action !== "leveled-spell" || state.turn.pendingAttack ||
    source?.kind !== "monster" || !canTakeCombatAction(source) || source.id !== prompt.attackerId || cast.sourceId !== source.id ||
    !casting?.prepared.includes(cast.spell) || cast.slotLevel < spell.level ||
    (casting.atWill?.includes(cast.spell) ? cast.slotLevel !== spell.level : !source.monsterSlotsUsed?.[cast.slotLevel - 1]) ||
    cast.cuttingWords || cast.completed.length || !storedAreaDamage(cast, casting.level) ||
    !spellAreaOrigins(state, source, spell).some(zone => zone.id === cast.originId)) return false;
  const targets = spellAreaTargets(state, cast.originId, spell);
  if (!targets.length || targets.length !== cast.targets.length || targets.some((target, i) => target.id !== cast.targets[i])) return false;
  const bards = cuttingWordsCandidates(state, source, findHero);
  return bards[passed.length]?.id === prompt.targetId && passed.every((id, i) => id === bards[i]?.id);
}

function spendCuttingWords(state: CombatState, bard: Character) {
  const supplies = characterSupplies(bard);
  return {
    updatedBard: { ...bard, supplies: { ...supplies, revision: supplies.revision + 1,
      inspirationSpent: (supplies.inspirationSpent ?? 0) + 1 } },
    state: { ...state, combatants: state.combatants.map(actor => actor.id === bard.id
      ? { ...revealCombatant(actor), reactionSpent: true } : actor) },
  };
}

type CuttingDamage = {
  roll: Roll; penalty: number;
  extraRoll?: Roll; extraPenalty?: number;
  poisonRoll?: Roll; poisonPenalty?: number;
};

function monsterBonusDamage(state: CombatState, monster: Combatant, target: Combatant, weapon: MonsterAttack, rolled: D20Result) {
  const stats = monsterStats(monster);
  const charge = chargeOnHit(state, monster, weapon, target);
  const martialAdvantage = stats?.martialAdvantage &&
    (currentCombatant(state)?.id !== monster.id || !state.turn?.monsterAttacks) && allyThreatensTarget(state, monster, target)
    ? stats.martialAdvantage : undefined;
  const surpriseAttack = state.round === 1 && (target.surprisedAtStart || target.surprised) &&
    (stats?.ambusher || !monster.surpriseAttackSpent) ? stats?.surpriseAttack : undefined;
  const sneakAttack = stats?.sneakAttack && (currentCombatant(state)?.id !== monster.id || !state.turn?.monsterSneakAttackSpent) &&
    (rolled.mode === "advantage" || (rolled.mode !== "disadvantage" && allyThreatensTarget(state, monster, target)))
    ? stats.sneakAttack : undefined;
  return { charge, martialAdvantage, surpriseAttack, sneakAttack };
}

function cuttingWordsExtraDamage(state: CombatState, attacker: Combatant, target: Combatant, weapon: MonsterAttack, attack: D20Result, rng: Rng) {
  if (!weapon.extraDamage) return;
  const { charge, martialAdvantage, surpriseAttack, sneakAttack } = monsterBonusDamage(state, attacker, target, weapon, attack);
  if (charge?.damage || martialAdvantage || surpriseAttack || sneakAttack) return;
  const distance = encounterEffectDistance(state, attacker, target) ?? MELEE_REACH;
  const critical = attack.natural === 20 || monsterCriticalOnHit(attacker, target, distance);
  return { ...rollAttackDamage(weapon.extraDamage.damage, critical, rng), type: weapon.extraDamage.damageType };
}

function matchesDamageRoll(roll: Roll, expected: Roll) {
  return roll.expression === expected.expression && roll.count === expected.count && roll.sides === expected.sides &&
    roll.modifier === expected.modifier && roll.rolls.length === expected.count &&
    roll.rolls.every(face => face >= 1 && face <= expected.sides) &&
    roll.total === roll.rolls.reduce((total, face) => total + face, expected.modifier);
}

function cuttingWordsDamageRoll(state: CombatState, attacker: Combatant, target: Combatant, weapon: MonsterAttack, attack: D20Result, rng: Rng) {
  const distance = encounterEffectDistance(state, attacker, target) ?? MELEE_REACH;
  const critical = attack.natural === 20 || monsterCriticalOnHit(attacker, target, distance);
  return rollAttackDamage(monsterDamageExpression(attacker, weapon), critical, rng);
}

function cuttingWordsBards(state: CombatState, weaponRoll: CuttingWordsAttack, findHero: NonNullable<DamageReactionOffer["findHero"]>) {
   const { attack, damageRoll, extraDamageRoll, poisonDamageRoll, uncannyDodge } = weaponRoll;
   if (!validSaveFace(attack) || attack.total !== attack.natural + attack.modifier ||
     ((extraDamageRoll || poisonDamageRoll) && !damageRoll)) return [];
   if (weaponRoll.netEscape || weaponRoll.grappleEscape || weaponRoll.stealthCheck) {
     const monster = currentCombatant(state);
     const stats = monster && monsterStats(monster);
     if (!state.active || state.timeStop || monster?.kind !== "monster" || !stats || !canTakeCombatAction(monster) ||
         monster.id !== weaponRoll.attackerId || damageRoll || uncannyDodge ||
          weaponRoll.ranged || weaponRoll.meleeOption !== undefined || weaponRoll.monsterSpell ||
           weaponRoll.departure || weaponRoll.legendaryAttack ||
           [weaponRoll.netEscape, weaponRoll.grappleEscape, weaponRoll.stealthCheck].filter(Boolean).length !== 1) return [];
      if (weaponRoll.stealthCheck) {
        if (monster.id !== weaponRoll.victimId) return [];
        if (weaponRoll.stealthCheck === "search") {
          if (state.combatants.some(actor => partySide(actor) && canTakeTurn(actor) && monsterKnowsTarget(state, monster, actor)) ||
              !validCheckRoll(attack, monsterSearchProfile(state, monster)) ||
              !applySearchRoll(state, monster, attack).found.length) return [];
        } else if (!canHideAfterMonsterAttack(state, monster) || !validCheckRoll(attack, monsterStealthProfile(monster, state)) ||
            !applyHideRoll(state, monster, attack)?.actor.hiding) return [];
      } else if (weaponRoll.netEscape) {
        if (!monster.net || monster.id !== weaponRoll.victimId || attack.total < 10 ||
           !validCheckRoll(attack, { modifier: abilityModifier(stats.strength), mode: combatCheckMode(monster, "str", false, false, state) })) return [];
     } else {
       const holder = state.combatants.find(actor => actor.id === weaponRoll.victimId);
       if (!holder || !canConcentrate(holder) || monster.net || monster.grapple?.sourceId !== holder.id ||
           !("athletics" in monster.grapple) || !validCheckRoll(attack, monsterManeuverProfile(state, monster))) return [];
     }
    return cuttingWordsCandidates(state, monster, findHero);
  }
   const offTurn = Boolean(weaponRoll.departure || weaponRoll.legendaryAttack);
   if (offTurn && (weaponRoll.ranged || weaponRoll.meleeOption !== undefined || weaponRoll.monsterSpell)) return [];
   const special = offTurn && offTurnMonsterAttack(state, weaponRoll);
   const spellAttack = !offTurn && weaponRoll.monsterSpell && monsterSpellReactionAttack(state, weaponRoll);
   const ordinary = !offTurn && !weaponRoll.monsterSpell && ordinaryMonsterAttack(state, weaponRoll);
   const selected = special || spellAttack || ordinary;
  if (!selected) return [];
  if (spellAttack && (state.turn?.action !== (spellAttack.spell.level === 0 ? "cantrip" : "leveled-spell") ||
    (spellAttack.spell.level === 0 ? spellAttack.slotLevel !== 0 :
      spellAttack.slotLevel < spellAttack.spell.level ||
      (!spellAttack.stats.spellcasting?.atWill?.includes(spellAttack.spell.key) && !spellAttack.attacker.monsterSlotsUsed?.[spellAttack.slotLevel - 1])))) return [];
  const { attacker, target, stats } = selected;
  if (target.kind !== "pc" || !attackHits(attack, combatArmorClass(state, target, attacker))) return [];
  if (!damageRoll && (attack.natural === 20 || uncannyDodge)) return [];
  if (damageRoll) {
    const spellDamage = spellAttack && spellDamageExpression(spellAttack.spell, spellAttack.stats.spellcasting!.level, spellAttack.slotLevel);
     const weapon: MonsterAttack | undefined = special ? special.weapon : ordinary ? ordinary.ranged ?? ordinary.melee ?? stats :
      spellDamage ? { damage: spellDamage, damageType: spellAttack.spell.damageType!, attackBonus: 0, magicalWeapon: true } : undefined;
    const defender = uncannyDodge && findHero(target.id);
    if (!weapon || (uncannyDodge && (!target.reactionSpent || !defender || defender.className !== "rogue" || defender.level < 5))) return [];
    const expected = cuttingWordsDamageRoll(state, attacker, target, weapon, attack, () => 0);
     if (!matchesDamageRoll(damageRoll, expected)) return [];
     if (extraDamageRoll) {
       const extra = cuttingWordsExtraDamage(state, attacker, target, weapon, attack, () => 0);
       if (!extra || extra.type !== extraDamageRoll.type || !matchesDamageRoll(extraDamageRoll, extra)) return [];
     }
     if (poisonDamageRoll && (!weapon.poison || hasPoisonImmunity(target) ||
       !matchesDamageRoll(poisonDamageRoll, rollExpression(weapon.poison.damage, () => 0)))) return [];
  }
  return cuttingWordsCandidates(state, attacker, findHero);
}

function protectionCandidates(state: CombatState, { attacker, target }: { attacker: Combatant; target: Combatant },
  findHero: NonNullable<DamageReactionOffer["findHero"]>) {
  return state.combatants.filter(actor => {
    if (actor.kind !== "pc" || actor.id === target.id || partySide(actor) !== partySide(target) ||
        actor.wildShape || !canReact(actor) ||
        (encounterEffectDistance(state, actor, target) ?? Infinity) > MELEE_REACH ||
        !canSeeCombatant(state, actor, attacker)) return false;
    const hero = findHero(actor.id);
    return hero?.playerId && hero.supplies?.equipment?.shield && hasFightingStyle(hero, "protection");
  });
}

function protectionAttack(state: CombatState, attack: ProtectableAttack) {
  if (!state.active || state.timeStop || !state.layout) return;
  if (attack.monsterSpell) {
    const selected = monsterSpellReactionAttack(state, attack);
    if (!selected || attack.departure || attack.legendaryAttack || antimagicAt(state, selected.attacker.zoneId)) return;
    const { attacker, target, stats, spell, slotLevel } = selected;
    const choice = monsterSpellOptions(state, attacker, stats, [target]).find(option =>
      option.spell.key === spell.key && option.slotLevel === slotLevel);
    return choice && { kind: "spell" as const, attacker, target, stats, choice };
  }
  if (!attack.departure && !attack.legendaryAttack) {
    const ordinary = ordinaryMonsterAttack(state, attack);
    return ordinary && { kind: "ordinary" as const, ...ordinary };
  }
  if (attack.ranged || attack.meleeOption !== undefined) return;
  return offTurnMonsterAttack(state, attack);
}

function offTurnMonsterAttack(state: CombatState, attack: OffTurnAttack) {
  if (!state.active || state.timeStop) return;
  const readied = attack.departure?.readied;
  const target = readied ? state.combatants.find(actor => actor.id === attack.victimId) : currentCombatant(state);
  if (target?.kind !== "pc" || target.id !== attack.victimId) return;
  if (attack.legendaryAttack) {
    if (attack.departure || !canTakeTurn(target)) return;
    const attacker = state.combatants.find(actor => actor.id === attack.attackerId);
    const selected = attacker && eligibleLegendaryAttack(state, attacker, target);
    return attacker && selected && { kind: "legendary" as const, attacker, target, ...selected };
  }
  if (!attack.departure || !validDepartureMover(state, target, attack.departure)) return;
  const { destination } = attack.departure;
  if (destination === null ? !canTakeCombatAction(target) || !isEncounterExit(state, target) ||
    remainingMovement(state, target) < retreatMovementCost(target, state) :
    !moveCombatant(state, target, destination, readied?.movementSpent, readied?.runUpFeet).ok) return;
  const threat = opportunityAttackers(state, target, destination).find(({ enemy }) => enemy.id === attack.attackerId);
  if (!threat?.kind || !threat.weapon) return;
  const stats: Monster = BESTIARY[threat.kind];
  return { kind: "departure" as const, attacker: threat.enemy, target, stats,
    weapon: threat.weapon, departure: attack.departure };
}

export function validDepartureMover(state: CombatState, mover: Combatant, departure: NonNullable<OffTurnAttack["departure"]>) {
  const { destination, readied } = departure;
  const layout = state.layout;
  if (!layout || mover.kind !== "pc" || (destination !== null && !layout.zones.some(zone => zone.id === destination))) return false;
  if (!readied) return currentCombatant(state)?.id === mover.id;
  return destination !== null && Boolean(mover.reactionSpent) && !mover.readiedMove &&
    (readied.runUpFeet ?? 0) <= readied.movementSpent &&
    readied.zoneIds.every(id => layout.zones.some(zone => zone.id === id));
}

function offerProtection(state: CombatState, attack: ProtectableAttack, findHero?: DamageReactionOffer["findHero"],
  passed?: string[]): MonsterTurnResult | null {
  const selected = findHero && protectionAttack(state, attack);
  if (!selected || !findHero) return null;
  const protector = protectionCandidates(state, selected, findHero)[passed?.length ?? 0];
  return protector ? {
    state: { ...state, pendingReaction: { ...attack, kind: "protection", id: randomId(), targetId: protector.id, passed } },
    outcome: "ongoing", action: null, log: `Waiting for ${protector.name} to decide whether to use Protection.`,
  } : null;
}

export function validProtection(state: CombatState, pending: ProtectionPrompt, findHero: NonNullable<DamageReactionOffer["findHero"]>) {
  const selected = protectionAttack(state, pending);
  if (!selected) return false;
  const candidates = protectionCandidates(state, selected, findHero);
  const passed = pending.passed ?? [];
  return pending.targetId === candidates[passed.length]?.id && passed.every((id, index) => id === candidates[index]?.id);
}

export function respondProtection(state: CombatState, protector: Character, spend: boolean, rng: Rng = defaultRng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier, offerReaction?: AttackReactionOffer,
  offerDamage?: DamageReactionOffer): MonsterTurnResult | null {
  const pending = state.pendingReaction;
  const findHero = offerDamage?.findHero;
  if (pending?.kind !== "protection" || protector.id !== pending.targetId || !findHero || !validProtection(state, pending, findHero)) return null;
  const { attackerId, victimId, ranged, meleeOption, departure, legendaryAttack, monsterSpell } = pending;
  const attack = { attackerId, victimId, ranged, meleeOption, departure, legendaryAttack, monsterSpell };
  const ready = { ...state, pendingReaction: undefined };
  const next = spend ? { ...ready, combatants: ready.combatants.map(actor =>
    actor.id === protector.id ? { ...actor, reactionSpent: true } : actor) } : ready;
  const selected = protectionAttack(next, attack)!;
   const result = (!spend && offerProtection(next, attack, findHero, [...(pending.passed ?? []), protector.id])) ||
     finishProtectionAttack(next, selected, attack, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, spend);
   if (!result) return null;
  const log = spend ? `${protector.name} uses Protection against the attack on ${selected.target.name}.` : `${protector.name} passes on Protection.`;
  return { ...result, log: [log, result.log].filter(Boolean).join(" ") };
}

function finishProtectionAttack(
  state: CombatState, selected: NonNullable<ReturnType<typeof protectionAttack>>, attack: ProtectableAttack, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier, offerReaction?: AttackReactionOffer,
  offerDamage?: DamageReactionOffer, protection = false,
 ): MonsterTurnResult | null {
  if (selected.kind === "ordinary") {
    return rollOrdinaryMonsterAttack(state, selected, attack, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, protection);
  }
  if (selected.kind === "spell") {
    return resolveMonsterSpell(state, selected.attacker, selected.stats, selected.choice, rng,
      difficulty, heroSaveModifier, offerReaction, offerDamage, protection);
  }
  const { attacker, target, stats, weapon } = selected;
  const opportunity = selected.kind === "departure";
  const rolled = rollD20(weapon.attackBonus + spellRollModifier(state, attacker, rng),
    monsterAttackMode(state, attacker, stats, target, undefined, opportunity ? weapon : undefined, opportunity, protection), rng);
  const image = mirrorImageTarget(state, attacker, target, rng) ?? null;
  const pending = !image && offerOffTurnAttackChoices(state, attacker, target, weapon, rolled, attack, rng, offerReaction, offerDamage);
  return pending || finishInterruptedOffTurnAttack(state, selected, rolled, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, { image });
}

function offerOffTurnAttackChoices(
  state: CombatState, attacker: Combatant, target: Combatant, weapon: MonsterAttack, rolled: D20Result,
  { departure, legendaryAttack }: Pick<OffTurnAttack, "departure" | "legendaryAttack">,
  rng: Rng, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, attackAlreadyOffered = false,
) {
  const details = { departure, legendaryAttack };
  const meleeOption = departure ? monsterStats(attacker)?.alternateMelee?.findIndex(option => option === weapon) ?? -1 : -1;
  return (!attackAlreadyOffered && offerCuttingWords(state, {
    ...details, attackerId: attacker.id, victimId: target.id, attack: rolled,
  }, offerDamage?.findHero)) ||
    offerAttackReaction(state, attacker, target, rolled, offerReaction, { ...details, ...(meleeOption >= 0 && { meleeOption }) }) ||
    offerCuttingDamage(state, attacker, target, weapon, rolled, rng, offerDamage?.findHero, details, false);
}

function finishInterruptedOffTurnAttack(
  state: CombatState, selected: NonNullable<ReturnType<typeof offTurnMonsterAttack>>, rolled: D20Result,
  rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
  { image = null, uncannyDodge = false, cuttingDamage }: {
    image?: Combatant["mirrorImage"] | null; uncannyDodge?: boolean; cuttingDamage?: CuttingDamage;
  } = {},
): MonsterTurnResult {
  const { attacker, target } = selected;
  if (selected.kind === "legendary") {
    const hit = finishLegendaryAttack(state, attacker, target, selected.weapon, rolled, rng,
      difficulty, heroSaveModifier, offerDamage, uncannyDodge, image, cuttingDamage);
    const resumed = pendingCombatReaction(hit.state) ? { state: hit.state, outcome: "ongoing" as const, action: null, log: null }
      : resumeLegendaryTurn(hit.state, attacker.id, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...resumed, legendaryAttacks: [hit.result, ...(resumed.legendaryAttacks ?? [])] };
  }
  const { departure, weapon } = selected;
   const hit = finishDepartureAttack(state, attacker, target, weapon, rolled, departure,
     rng, difficulty, heroSaveModifier, offerDamage, uncannyDodge, image, cuttingDamage);
  const resumed = pendingCombatReaction(hit.state) ? { state: hit.state, outcome: "ongoing" as const, action: null, log: null }
     : resumePlayerDeparture(hit.state, departure.destination, rng, difficulty, heroSaveModifier, offerReaction, offerDamage,
       attacker.id, departure.readied && { ...departure.readied, moverId: target.id });
  return { ...resumed, opportunityAttacks: [hit, ...(resumed.opportunityAttacks ?? [])],
    log: [hit.log, resumed.log].filter(Boolean).join(" ") };
}

function rollOrdinaryMonsterAttack(
  state: CombatState, { attacker, target, stats, ranged, melee }: NonNullable<ReturnType<typeof ordinaryMonsterAttack>>,
  attack: OrdinaryMonsterAttack, rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, protection = false,
): MonsterTurnResult {
  const rolled = rollMonsterAttack(state, attacker, stats, target, rng, ranged, melee, protection);
  const image = mirrorImageTarget(state, attacker, target, rng) ?? null;
  const pending = !image && (offerCuttingWords(state, { ...attack, attack: rolled }, offerDamage?.findHero) ??
    offerAttackReaction(state, attacker, target, rolled, offerReaction, { ranged: attack.ranged, meleeOption: attack.meleeOption }));
  return pending || finishMonsterAttack(state, attacker, stats, target, rolled, rng, difficulty, ranged, false, heroSaveModifier, melee, image, offerDamage);
}

function offerCuttingWords(state: CombatState, attack: CuttingWordsAttack, findHero?: DamageReactionOffer["findHero"], passed?: string[]): MonsterTurnResult | null {
  if (!findHero) return null;
  const bard = cuttingWordsBards(state, attack, findHero)[passed?.length ?? 0];
  return bard ? {
    state: { ...state, pendingReaction: { ...attack, kind: "cutting-words", id: randomId(), targetId: bard.id, passed } },
    outcome: "ongoing", action: null, log: `Waiting for ${bard.name} to decide whether to use Cutting Words.`,
  } : null;
}

function offerCuttingDamage(state: CombatState, attacker: Combatant, target: Combatant, weapon: MonsterAttack, attack: D20Result,
   rng: Rng, findHero: DamageReactionOffer["findHero"], options: Pick<CuttingWordsAttack,
     "ranged" | "meleeOption" | "monsterSpell" | "departure" | "legendaryAttack">,
  uncannyDodge: boolean) {
   if (!findHero || state.timeStop || target.kind !== "pc" ||
       (!options.departure && !options.legendaryAttack && attacker.id !== currentCombatant(state)?.id) ||
      !attackHits(attack, combatArmorClass(state, target, attacker)) || !parseDice(monsterDamageExpression(attacker, weapon)) ||
      !cuttingWordsCandidates(state, attacker, findHero).length) return null;
  const sample = cuttingWordsDamageRoll(state, attacker, target, weapon, attack, () => 0);
  const pending = offerCuttingWords(state, { ...options, attackerId: attacker.id, victimId: target.id, attack, damageRoll: sample,
    uncannyDodge: uncannyDodge ? true : undefined }, findHero);
  if (pending?.state.pendingReaction?.kind !== "cutting-words") return null;
   pending.state.pendingReaction.damageRoll = cuttingWordsDamageRoll(state, attacker, target, weapon, attack, rng);
   pending.state.pendingReaction.extraDamageRoll = cuttingWordsExtraDamage(state, attacker, target, weapon, attack, rng);
   if (weapon.poison && !hasPoisonImmunity(target)) {
     pending.state.pendingReaction.poisonDamageRoll = rollExpression(weapon.poison.damage, rng);
   }
  return pending;
}

export function validCuttingWords(state: CombatState, pending: CuttingWordsPrompt, findHero: NonNullable<DamageReactionOffer["findHero"]>) {
  const bards = cuttingWordsBards(state, pending, findHero);
  const passed = pending.passed ?? [];
  return pending.targetId === bards[passed.length]?.id && passed.every((id, index) => id === bards[index]?.id);
}

export function respondCuttingWords(state: CombatState, bard: Character, spend: boolean, rng: Rng = defaultRng,
   difficulty?: CampaignDifficulty, heroSaveModifier?: HeroSaveModifier, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
   damagePart?: number) {
   const pending = state.pendingReaction;
   const findHero = offerDamage?.findHero;
   if (pending?.kind === "cutting-words-area") {
     if (pending.targetId !== bard.id || !findHero || !validAreaCuttingWords(state, pending, findHero)) return null;
     const part = damagePart ?? 0;
     if (spend && !pending.areaCast.dice[part]) return null;
     const ready = { ...state, pendingReaction: undefined };
     const source = currentCombatant(state)!;
     const { areaCast: cast, passed = [] } = pending;
     const spent = spend ? spendCuttingWords(ready, bard) : undefined;
     const die = spend ? rollDie(inspirationDie(bard.level), rng) : 0;
     const aimed = state.combatants.find(target => partySide(target) && cast.targets.includes(target.id)) ?? source;
     const result = (!spend && offerAreaCuttingWords(ready, source, cast, findHero, [...passed, bard.id])) ||
       finishMonsterArea(spent?.state ?? ready, source, SPELLS[cast.spell], cast.originId, cast.slotLevel, aimed,
         spend ? { ...cast, cuttingWords: { part, penalty: die } } : cast, rng, difficulty, heroSaveModifier,
         spent ? withUpdatedHero(offerDamage, spent.updatedBard) : offerDamage);
     if (!result) return null;
     const log = spend ? `${bard.name} uses Cutting Words, subtracting ${die} from the shared damage roll.`
       : `${bard.name} passes on Cutting Words.`;
     return { updatedBard: spent?.updatedBard, result: { ...result, log: [log, result.log].filter(Boolean).join(" ") } };
   }
   if (damagePart !== undefined && (!spend || pending?.kind !== "cutting-words" ||
     ![pending.damageRoll, pending.extraDamageRoll, pending.poisonDamageRoll][damagePart])) return null;
  if (pending?.kind !== "cutting-words" || pending.targetId !== bard.id || !findHero || !validCuttingWords(state, pending, findHero)) return null;
  const { kind: _kind, id: _id, targetId: _targetId, passed, ...original } = pending;
    const { victimId, ranged, meleeOption, monsterSpell, damageRoll, extraDamageRoll, poisonDamageRoll, netEscape, grappleEscape, stealthCheck,
     uncannyDodge, departure, legendaryAttack } = original;
   const attacker = state.combatants.find(actor => actor.id === original.attackerId)!;
  const stats = monsterStats(attacker)!;
  const ready = { ...state, pendingReaction: undefined };
  const die = spend ? rollDie(inspirationDie(bard.level), rng) : 0;
   const attack = { ...pending.attack, modifier: pending.attack.modifier - die, total: pending.attack.total - die };
   const cuttingDamage = damageRoll && { roll: damageRoll, extraRoll: extraDamageRoll,
     penalty: damagePart ? 0 : die, extraPenalty: damagePart === 1 ? die : 0,
     poisonRoll: poisonDamageRoll, poisonPenalty: damagePart === 2 ? die : 0 };
   const spent = spend ? spendCuttingWords(ready, bard) : undefined;
   const next = spent?.state ?? ready;
  const defender = next.combatants.find(actor => actor.id === victimId)!;
  const advance = (position: CombatState) => advanceTurn(position, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  let result = spend ? null : offerCuttingWords(next, original, findHero, [...(passed ?? []), bard.id]);
   if (!result && stealthCheck === "search") {
     result = finishMonsterSearch(next, attacker, attack, advance);
   } else if (!result && stealthCheck === "hide") {
     result = finishMonsterHide(next, attacker, applyHideRoll(next, attacker, attack), advance);
   } else if (!result && netEscape) {
    result = finishMonsterNetEscape(next, attacker, attack, advance);
  } else if (!result && grappleEscape) {
    result = resolveMonsterGrappleEscape(next, attacker, defender, rng, advance, Boolean(findHero(defender.id)?.playerId),
      { roll: pending.attack, penalty: die });
   } else if (!result && (departure || legendaryAttack)) {
     const selected = offTurnMonsterAttack(next, original);
     if (!selected) return null;
     const rolled = damageRoll ? pending.attack : attack;
     result = (!damageRoll && offerOffTurnAttackChoices(next, attacker, defender, selected.weapon, rolled, original,
       rng, offerReaction, offerDamage, true)) ||
       finishInterruptedOffTurnAttack(next, selected, rolled, rng, difficulty, heroSaveModifier, offerReaction, offerDamage,
          { uncannyDodge, cuttingDamage });
   } else if (!result) {
    const attackRoll = damageRoll ? pending.attack : attack;
    if (!damageRoll) result = offerAttackReaction(next, attacker, defender, attack, offerReaction, { ranged, meleeOption, monsterSpell });
    result ??= monsterSpell ? finishMonsterSpellAttack(next, attacker, defender, attackRoll, monsterSpell, rng, difficulty,
      Boolean(uncannyDodge), null, heroSaveModifier, offerDamage, cuttingDamage)
      : finishMonsterAttack(next, attacker, stats, defender, attackRoll, rng, difficulty,
        ranged ? stats.rangedAttack : undefined, Boolean(uncannyDodge), heroSaveModifier,
        meleeOption === undefined ? undefined : stats.alternateMelee?.[meleeOption], null, offerDamage, undefined, cuttingDamage);
  }
  if (!result) return null;
    const label = damagePart === 2 ? "poison damage roll" : damagePart === 1 ? `${extraDamageRoll?.type} damage roll` :
      damageRoll ? "damage roll" : netEscape || grappleEscape ? "escape check" :
     stealthCheck === "search" ? "Perception check" : stealthCheck === "hide" ? "Stealth check" : "attack";
  const log = spend ? `${bard.name} uses Cutting Words, subtracting ${die} from the ${label}.` : `${bard.name} passes on Cutting Words.`;
   return { updatedBard: spent?.updatedBard, result: { ...result, log: [log, result.log].filter(Boolean).join(" ") } };
}

function useMonsterTeleport(state: CombatState, monster: Combatant, destination: { id: string; name: string; distance: number },
  rng: Rng, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
) {
  const turn = { ...combatTurn(state), rechargeChecked: true as const };
  if (!forcecageEscape(state, monster, destination.id, monsterStats(monster)?.saves?.cha ?? 0, rng)) {
    const spent = { ...monster, teleportSpent: true };
    return { state: { ...state, turn, combatants: state.combatants.map((actor) => actor.id === spent.id ? spent : actor) },
      monster: spent, log: `${monster.name} fails the Charisma save to escape Forcecage.`, hazardLog: [] };
  }
  const moved = teleportCombatants(state, new Set([monster.id]), destination.id);
  const hazards = applyMovementHazards(state, moved, 0, false, rng, heroSaveModifier);
  const combatants = hazards.state.combatants.map((actor) => actor.id === monster.id
    ? { ...revealCombatant(actor), teleportSpent: true } : actor);
  return {
    state: offerReadyAfterMovement(state, updateHiding({
      ...hazards.state, turn: { ...combatTurn(hazards.state), rechargeChecked: true }, combatants,
    }), monster),
    monster: combatants.find(({ id }) => id === monster.id)!,
    teleport: { monsterId: monster.id, zoneId: destination.id, destination: destination.name, distance: destination.distance },
    log: `${monster.name} teleports to ${destination.name}.`,
    hazardLog: hazards.events.map(({ summary }) => summary),
  };
}

/** Resolve one step, saving progress if the monster has another attack or a hero can react. */
function holderContest(state: CombatState, holderId: string, monsterId: string) {
  const current = currentCombatant(state);
  const actor = state.combatants.find(candidate => candidate.id === holderId);
  const grapple = current?.grapple;
  if (!state.active || current?.id !== monsterId || current.kind !== "monster" || !canTakeCombatAction(current) ||
    !grapple || !("athletics" in grapple) || !actor || grapple.sourceId !== actor.id || !canConcentrate(actor) ||
    !actor.inspiration || actor.inspiration.expiresRound <= state.round) return null;
  return { actor, current, prepared: { modifier: grapple.athletics, mode: combatCheckMode(actor, "str", false, false, state),
    minimumFace: grapple.reliableTalent ? 10 : undefined } };
}

function finishMonsterSearch(state: CombatState, monster: Combatant, roll: D20Result,
  advance: (next: CombatState) => TurnAdvanceResult,
): MonsterTurnResult {
  const { state: searched, found } = applySearchRoll(state, monster, roll);
  const result = found.length ? `finds ${found.map(({ name }) => name).join(", ")}` : "finds no one";
  return {
    ...advance(searched), action: null, search: { observerId: monster.id, roll, foundIds: found.map(({ id }) => id) },
    log: `${monster.name} Searches (${roll.total}) and ${result}.`,
  };
}

function finishMonsterNetEscape(state: CombatState, monster: Combatant, check: D20Result, advance: (next: CombatState) => TurnAdvanceResult): MonsterTurnResult {
  const success = check.total >= 10;
  return { ...advance(success ? freeFromNet(state, monster, 5) : state), action: null,
    log: `${monster.name} ${success ? "escapes the net" : "remains caught in the net"} (Strength ${check.total} vs DC 10).` };
}

function finishMonsterEscape(state: CombatState, current: Combatant, holder: Combatant, check: D20Result, roll: D20Result,
  advance: (next: CombatState) => TurnAdvanceResult, inspiration?: Roll): MonsterTurnResult {
  const opposition = physicalCheckResult(holder, "str", roll);
  const success = check.total > opposition.total;
  const escaped = success ? releaseGrapple(state, holder, current.id) ?? state : state;
  return {
    ...advance(escaped), action: null,
    escape: { monsterId: current.id, check, opposition, success, inspiration },
    log: `${inspiration ? `Bardic Inspiration adds ${inspiration.total}. ` : ""}${current.name} ${success ? "escapes" : "fails to escape"} ${holder.name}’s grapple (${check.total} vs Athletics ${opposition.total}).`,
  };
}

function resolveMonsterGrappleEscape(state: CombatState, current: Combatant, holder: Combatant, rng: Rng,
  advance: (next: CombatState) => TurnAdvanceResult, offerInspiration: boolean, escapeCheck?: ManeuverPrompt["escapeCheck"]): MonsterTurnResult {
  const contest = offerInspiration && holderContest(state, holder.id, current.id);
  if (contest) {
    const roll = rollPreparedCheck(holder, contest.prepared, 0, rng);
    return { action: null, outcome: "ongoing", state: { ...state, pendingReaction: {
      kind: "maneuver-inspiration", attempt: { kind: "hold-grapple" }, id: randomId(),
      attackerId: current.id, targetId: holder.id, roll, escapeCheck,
    } }, log: `${holder.name} rolls Athletics ${roll.total} to hold ${current.name}. Choose whether to spend Bardic Inspiration.` };
  }
  const check = monsterEscapeCheck(state, current, rng, escapeCheck);
  const grapple = current.grapple!;
  if (!("athletics" in grapple)) return { ...advance(state), action: null, log: null };
  const roll = rollD20(grapple.athletics, combatCheckMode(holder, "str", false, false, state), rng,
    grapple.reliableTalent ? 10 : undefined, hasHalflingLuck(holder.lineage));
  return finishMonsterEscape(state, current, holder, check, roll, advance);
}

function monsterEscapeCheck(state: CombatState, monster: Combatant, rng: Rng, escapeCheck?: ManeuverPrompt["escapeCheck"]) {
  if (!escapeCheck) return monsterManeuverCheck(state, monster, rng).roll;
  const { roll, penalty } = escapeCheck;
  return { ...roll, modifier: roll.modifier - penalty, total: roll.total - penalty };
}

export function resumeGrappleDefense(state: CombatState, hero: Character, spend: boolean, rng: Rng = defaultRng,
  advance = (next: CombatState) => advanceTurn(next, rng)) {
  const prompt = state.pendingReaction;
  if (prompt?.kind !== "maneuver-inspiration" || prompt.attempt.kind !== "hold-grapple" ||
    !validManeuverInspiration(state, hero, prompt)) return null;
  const contest = holderContest(state, hero.id, prompt.attackerId)!;
  const { actor, current } = contest;
  const inspiration = spend ? rollDice(1, actor.inspiration!.sides, 0, rng) : undefined;
  const bonus = inspiration?.total ?? 0;
  const next = { ...state, pendingReaction: undefined, combatants: state.combatants.map(candidate =>
    spend && candidate.id === hero.id ? { ...candidate, inspiration: undefined } : candidate) };
   return finishMonsterEscape(next, current, actor, monsterEscapeCheck(next, current, rng, prompt.escapeCheck),
    { ...prompt.roll, modifier: prompt.roll.modifier + bonus, total: prompt.roll.total + bonus }, advance, inspiration);
}

export function resolveMonsterTurn(
  state: CombatState,
  rng: Rng = defaultRng,
   offerReaction?: AttackReactionOffer,
  difficulty?: CampaignDifficulty,
  offerOpportunity?: (hero: Combatant) => boolean,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
   offerSpellReaction?: CounterspellOffer,
   offerDamage?: DamageReactionOffer,
   offerGrappleDefense?: (holder: Combatant) => boolean,
): MonsterTurnResult | null {
  if (!state.active || pendingCombatReaction(state)) return null;
  const current = currentCombatant(state);
  if (!current || current.kind !== "monster") return null;
  const advance = (next: CombatState) => advanceTurn(next, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  if (state.turn?.finishAfterAttackReady) {
    const bonus = state.turn.finishAfterAttackReady === "finish";
    const finished = { ...state, turn: { ...state.turn, finishAfterAttackReady: undefined } };
    return resumeDamageStep(finished, { kind: "finish-monster-attack", bonus }, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  }
  if (state.turn?.finishAfterTeleport || state.turn?.finishAfterSpellReady) {
    const finished = { ...state, turn: { ...state.turn, finishAfterTeleport: undefined, finishAfterSpellReady: undefined } };
    const advanced = advance(finished);
    return { ...advanced, action: null, log: advanced.reactionLog ?? null };
  }
  const compelled = compulsionDirection(state, current);
  if (compelled && canTakeCombatAction(current) && encounterDestinations(state, current).some(({ movement, moveCost }) => moveCost <= movement)) {
    const moved = approachHero(state, current, [{ ...current, zoneId: compelled }], (_, actor) => actor.zoneId === compelled,
      offerOpportunity, rng);
    if (moved.moved || pendingCombatReaction(moved.state)) return { state: moved.state, outcome: "ongoing", action: null,
      log: `${current.name} moves ${moved.moved} feet under Compulsion.${moved.hazardLog.length ? ` ${moved.hazardLog.join(" ")}` : ""}` };
  }
  if (current.surprised) return resolveSurprisedTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  if (current.spellConditions?.some(({ spell }) => spell === "maze")) {
    const escape = escapeMaze(state, current, monsterStats(current)?.saves?.int ?? 0, rng);
    if (escape.ok) return { ...advance(escape.state), action: null,
      log: `${current.name} ${escape.success ? "escapes the maze" : "fails to escape the maze"}.` };
  }

  if (!canConcentrate(current) || hasTimedCombatEffect(current, "haste") || state.turn?.retching) {
    const advanced = advance(state);
    return { ...advanced, action: null, log: null };
  }
  const fear = combatConditions(current, state).includes("frightened") && current.spellConditions?.find(({ spell, condition }) =>
    spell === "fear" || (spell === "eyebite" && condition === "frightened"));
  if (state.turn?.turnedUndeadFlight && !current.turnedUndead && !fear) return resolveTurnedUndeadTurn(state, current, rng, advance);

   const restriction = state.turn?.control;
   const upright = restriction?.kind === "command" && restriction.word !== "approach" && restriction.word !== "flee" ||
     (restriction?.kind === "confusion" && restriction.roll < 9) ? undefined : standUp(state, current);
  if (upright) {
      const result = resolveMonsterTurn(upright, rng, offerReaction, difficulty, offerOpportunity, heroSaveModifier, offerSpellReaction, offerDamage, offerGrappleDefense);
    if (result) return { ...result, log: `${current.name} stands up.${result.log ? ` ${result.log}` : ""}` };
  }

  if (!current.monsterKind || !isMonsterKey(current.monsterKind)) {
    const advanced = advance(state);
    return {
      ...advanced,
      action: null,
      log: `${current.name} has no stat block and cannot act.`,
    };
  }

  const stats: Monster = BESTIARY[current.monsterKind];
  const control = state.turn?.control;
  if (control?.kind === "command" || (control?.kind === "confusion" && control.roll < 9)) {
    const label = control.kind === "command" ? `obeys ${control.word}` : `is confused (d10: ${control.roll})`;
    const randomTarget = control.kind === "confusion" && control.targetId &&
      state.combatants.find((target) => target.id === control.targetId && isCombatTarget(target));
    if (randomTarget && canUseMonsterAttack(state, current, randomTarget, stats)) {
      const restricted = { ...state, turn: { ...combatTurn(state), monsterAttackLimit: 1 } };
       const roll = rollMonsterAttack(restricted, current, stats, randomTarget, rng);
      const image = mirrorImageTarget(restricted, current, randomTarget, rng) ?? null;
       const pending = !image && offerAttackReaction(restricted, current, randomTarget, roll, offerReaction);
       return pending || finishMonsterAttack(restricted, current, stats, randomTarget, roll, rng, difficulty, undefined, false, heroSaveModifier, undefined, image, offerDamage);
    }
    const movement = moveMonsterAlongPaths(state, current, (_position, _actor, paths) => paths[0], () => false, offerOpportunity, rng);
    const log = `${current.name} ${label}${movement.moved ? ` and moves ${movement.moved} ft` : ""}.`;
    if (movement.state.pendingReaction) return { state: movement.state, outcome: "ongoing", action: null, log };
    return { ...advance(movement.state), action: null,
      log: [log, ...movement.hazardLog].join(" ") };
  }
    if (current.wildShape?.magic) return resolveSummonedTurn(state, current, rng, advance, heroSaveModifier, offerReaction, difficulty, offerDamage);
    const possession = ghostPossession(state, current, rng, advance, heroSaveModifier, offerDamage?.findHero);
    if (possession) return possession;
  if (current.summoned && !current.summoned.hostile && (!state.turn?.control ||
    (state.turn.control.kind === "confusion" && state.turn.control.roll >= 9))) {
     return resolveSummonedTurn(state, current, rng, advance, heroSaveModifier, offerReaction, difficulty, offerDamage);
  }
  if (control?.kind === "curse") {
    const targets = state.combatants.filter((target) => target.kind !== current.kind && isCombatTarget(target));
    const movement = approachHero(state, current, targets, (position, actor) =>
      targets.some((target) => (encounterEffectDistance(position, actor, target) ?? 0) <= (stats.meleeReach ?? 5)), offerOpportunity, rng);
    const log = `${current.name} loses its action to Bestow Curse.`;
    if (movement.state.pendingReaction) return { state: movement.state, outcome: "ongoing", action: null, log };
    return { ...advance(movement.state), action: null, log };
  }
  if (fear) return resolveTurnedUndeadTurn(state, current, rng, advance, offerOpportunity, fear.sourceId);
   if (current.net && canTakeCombatAction(current)) {
     const check = rollD20(abilityModifier(stats.strength), combatCheckMode(current, "str", false, false, state), rng);
     return offerCuttingWords(state, { attackerId: current.id, victimId: current.id, attack: check, netEscape: true },
       offerDamage?.findHero) ?? finishMonsterNetEscape(state, current, check, advance);
  }
  if (combatConditions(current).includes("dancing")) {
    const escape = escapeIrresistibleDance(state, current, stats.saves?.wis ?? 0, rng);
    if (escape.ok) return { ...advance(escape.state), action: null,
      log: `${current.name} ${escape.success ? "stops dancing" : "fails to stop dancing"}.` };
  }
  const binding = current.spellConditions?.find(({ spell }) => spell === "entangle" || spell === "web" || spell === "black_tentacles")?.spell;
  const escapeAbility = binding === "black_tentacles" && (stats.dex ?? 10) > stats.strength ? "dex" : "str";
  const escape = (binding === "entangle" || binding === "web" || binding === "black_tentacles") && !hasFreedomOfMovement(current) &&
    resolveEntangleEscape(state, current, abilityModifier(escapeAbility === "str" ? stats.strength : stats.dex ?? 10), rng, binding, escapeAbility);
  if (escape && escape.ok) {
    return { ...advance(escape.state), action: null,
       log: `${current.name} rolls ${escapeAbility === "str" ? "Strength" : "Dexterity"} ${escape.check.total} vs DC ${escape.dc} — ${escape.success ? "breaks free" : "remains restrained"}.` };
  }
  if (!current.turnedUndead && stats.healingTouch && (current.healingTouchSpent ?? 0) < stats.healingTouch.uses) {
    const patient = state.combatants.find((target) => target.id !== current.id && target.kind === current.kind &&
      canTakeTurn(target) && target.hp <= target.maxHp / 2 &&
      (encounterEffectDistance(state, current, target) ?? MELEE_REACH) <= MELEE_REACH);
    if (patient) {
      const roll = rollExpression(stats.healingTouch.dice, rng);
      const { actor: cured, cleared } = clearCombatConditions(patient, ["poisoned", "blinded", "deafened"]);
      const restored = heal(cured, healingRollAmount(roll, patient));
      const next = { ...state, combatants: state.combatants.map((target) => target.id === patient.id ? restored
        : target.id === current.id ? { ...target, healingTouchSpent: (target.healingTouchSpent ?? 0) + 1 } : target) };
      const removed = cleared.length ? ` and removes ${cleared.join(", ")}` : "";
      return { ...advance(next), action: null,
        log: `${current.name} uses Healing Touch on ${patient.name}, restoring ${restored.hp - patient.hp} HP${removed}.` };
    }
  }
  if (!current.turnedUndead && stats.tentacleVenomDc && (state.turn?.monsterAttacks ?? 0) >= (stats.meleeAttacks ?? 1)) {
    const target = tentacleTarget(state, current);
    return target ? resolveTentacles(state, current, target, stats.tentacleVenomDc, rng, advance, heroSaveModifier)
      : { ...advance(state), action: null, log: null };
  }
  const ability = stats.breath?.recharge && current.breathSpent
    ? { name: stats.alternateBreath ? "Breath Weapons" : stats.breath.name, minimum: stats.breath.recharge, spent: "breathSpent" as const }
    : stats.teleport && current.teleportSpent
      ? { name: "Teleport", minimum: stats.teleport.recharge, spent: "teleportSpent" as const } : undefined;
  if (ability && !state.turn?.rechargeChecked) {
    const roll = rollExpression("1d6", rng);
    const recharged = roll.total >= ability.minimum;
    return {
      state: {
        ...state,
        turn: { ...combatTurn(state), rechargeChecked: true },
        combatants: recharged ? state.combatants.map((actor) =>
          actor.id === current.id ? { ...actor, [ability.spent]: undefined } : actor) : state.combatants,
      },
      outcome: "ongoing",
      action: null,
      recharge: { monsterId: current.id, ability: ability.name, roll, recharged },
      log: `${current.name} rolls ${roll.total} to recharge ${ability.name}: ${recharged ? "ready" : "still spent"}.`,
    };
  }

  const exit = swallowedBy(current) && exitSwallowed(state, current);
  if (exit) return { state: exit, outcome: "ongoing", action: null, log: `${current.name} climbs out and lands prone.` };
  const holder = current.grapple && state.combatants.find(({ id }) => id === current.grapple?.sourceId);
   if (current.grapple && "athletics" in current.grapple && holder && canConcentrate(holder)) {
     const findHero = offerDamage?.findHero;
     if (findHero && !state.timeStop && canTakeCombatAction(current) && cuttingWordsCandidates(state, current, findHero).length) {
       const check = monsterManeuverCheck(state, current, rng).roll;
       const pending = offerCuttingWords(state, { attackerId: current.id, victimId: holder.id,
         attack: check, grappleEscape: true }, findHero);
       if (pending) return pending;
       return resolveMonsterGrappleEscape(state, current, holder, rng, advance, Boolean(offerGrappleDefense?.(holder)), { roll: check, penalty: 0 });
     }
     return resolveMonsterGrappleEscape(state, current, holder, rng, advance, Boolean(offerGrappleDefense?.(holder)));
  }
  if (current.turnedUndead) return resolveTurnedUndeadTurn(state, current, rng, advance, offerOpportunity);

  if (state.turn?.pounceTargetId && (state.turn.monsterAttacks ?? 0) >= meleeAttackCount(stats)) {
    const target = state.combatants.find(({ id }) => id === state.turn?.pounceTargetId);
    const followUp = stats.alternateMelee?.[0];
    const reach = followUp?.meleeReach ?? stats.meleeReach ?? MELEE_REACH;
    if (!stats.pounce || !target || !canTakeTurn(target) || !combatConditions(target).includes("prone")) {
      return { ...advance(state), action: null, log: null };
    }
    const inReach = (position: CombatState, monster: Combatant) => (encounterEffectDistance(position, monster, target) ?? 0) <= reach;
    const approach = inReach(state, current) ? { state, monster: current, moved: 0, hazardLog: [] } :
       approachHero(state, current, [target], inReach, offerOpportunity, rng);
     if (pendingCombatReaction(approach.state)) {
      return { state: approach.state, outcome: "ongoing", action: null, log: [...approach.hazardLog, `${current.name} moves to follow up its charge.`].join(" ") };
    }
    if (approach.monster.hp <= 0 || !inReach(approach.state, approach.monster)) {
      return { ...advance(approach.state), action: null, log: approach.hazardLog.join(" ") || null };
    }
    const ready = { ...approach.state, turn: { ...combatTurn(approach.state), pounceTargetId: undefined, bonusActionUsed: true } };
     const rolled = rollMonsterAttack(ready, approach.monster, stats, target, rng, undefined, followUp);
    const image = mirrorImageTarget(ready, approach.monster, target, rng) ?? null;
     const pending = !image && offerAttackReaction(ready, approach.monster, target, rolled, offerReaction, followUp ? { meleeOption: 0 } : {});
    const result = pending || finishMonsterAttack(ready, approach.monster, stats, target, rolled, rng, difficulty,
       undefined, false, heroSaveModifier, followUp, image, offerDamage);
    return approach.moved ? { ...result, log: [`${current.name} moves ${approach.moved} ft.`, ...approach.hazardLog, result.log].filter(Boolean).join(" ") } : result;
  }

  if (stats.shrieker) return resolveShriek(state, current, rng, advance);
  if (stats.ignitedIllumination && !current.ignited && !state.turn?.bonusActionUsed && !state.turn?.bonusSpell) {
    const ignited: CombatState = {
      ...state, turn: { ...combatTurn(state), bonusActionUsed: true },
      combatants: state.combatants.map((actor) => actor.id === current.id ? { ...actor, ignited: true } : actor),
    };
      const result = resolveMonsterTurn(ignited, rng, offerReaction, difficulty, offerOpportunity, heroSaveModifier, offerSpellReaction, offerDamage, offerGrappleDefense);
    return result && { ...result, log: `${current.name} ignites, shedding bright light for 10 feet. ${result.log ?? ""}`.trim() };
  }
  if (stats.bloodDrain && current.bloodDrain) {
    const target = state.combatants.find(({ id }) => id === current.bloodDrain?.targetId);
    if (target && !target.withdrawn && lifeAtZero(target)?.status !== "dead") {
      const roll = rollExpression(stats.bloodDrain, rng);
      const aftermath = resolveCombatDamage(target, roll.total, false, rng, undefined, state);
      const drained = current.bloodDrain.drained + aftermath.damage;
      const detached = drained >= 10 || lifeAtZero(aftermath.target)?.status === "dead";
      const combatants = state.combatants.map((actor) => actor.id === target.id ? aftermath.target
        : actor.id === current.id ? { ...actor, bloodDrain: detached ? undefined : { targetId: target.id, drained } } : actor);
      return {
        ...finishDamageStep(updateGrapples({ ...state, combatants }), current.id, [{ targetId: target.id, damage: aftermath.damage }],
          { kind: "advance" }, rng, difficulty, heroSaveModifier, offerDamage), action: null,
        log: `${current.name} drains ${aftermath.damage} HP from ${target.name}${detached ? " and detaches" : ""}.` +
          describeDamageEffects(target.name, aftermath),
      };
    }
  }
  if (current.monsterKind === "bystander" || stats.harmless) {
    const combatants = state.combatants.map((combatant) =>
      combatant.id === current.id ? { ...combatant, withdrawn: true } : combatant);
    return { ...advance({ ...state, combatants }), action: null, log: `${current.name} flees the confrontation.` };
  }

  const consumeLifeDc = stats.consumeLifeDc;
  const victim = consumeLifeDc && !state.turn?.bonusActionUsed && state.combatants.find((target) =>
    target.id !== current.id && target.hp === 0 && isCombatTarget(target) && canSeeCombatant(state, current, target) &&
    (encounterEffectDistance(state, current, target) ?? MELEE_REACH) <= MELEE_REACH);
  if (victim && consumeLifeDc) {
    const save = combatSavingThrow(state, victim, {
      modifier: (heroSaveModifier?.(victim, "con") ?? 0) + auraOfProtectionBonus(state, victim),
      dc: consumeLifeDc, mode: combatSaveMode(victim, "con", "spell"), rng, lucky: hasHalflingLuck(victim.lineage),
    });
    const warded = !save.success && victim.deathWardExpiresRound !== undefined;
    const killed = !save.success && !warded;
    const drained = killed ? heal(current, rollExpression("3d6", rng).total) : current;
    const next = updateGrapples({
      ...state, turn: { ...combatTurn(state), bonusActionUsed: true },
      combatants: state.combatants.map((actor) => actor.id === current.id ? drained : actor.id !== victim.id ? actor
        : killed ? killCombatant(victim) : warded ? { ...victim, deathWardExpiresRound: undefined } : victim),
    });
    const outcome = combatOutcome(next);
    const effect = killed ? `${victim.name} dies; ${current.name} regains ${drained.hp - current.hp} HP.`
      : warded ? `Death Ward saves ${victim.name}.` : `${victim.name} resists.`;
    return {
      state: outcome === "ongoing" ? next : { ...next, active: false }, outcome, action: null,
      log: `${current.name} uses Consume Life on ${victim.name} (Constitution ${save.total} vs DC ${consumeLifeDc}). ${effect}`,
    };
  }

  const targets = state.combatants.filter(
    (combatant) => partySide(combatant) && canTakeTurn(combatant),
  );
  if (targets.length === 0) {
    const advanced = advance(state);
    return { ...advanced, action: null, log: null };
  }

  const known = targets.filter((target) => monsterKnowsTarget(state, current, target));
  if (stats.reelFeet && !state.turn?.monsterReeled) {
    const remainingTendrils = known.some((target) => canUseMonsterAttack(state, current, target, stats) &&
      (encounterEffectDistance(state, current, target) ?? 0) <= (stats.meleeReach ?? MELEE_REACH));
    const held = targets.filter((target) => target.grapple?.sourceId === current.id);
    const tendrils = meleeAttackCount(stats) - 1;
    if (held.length && (!remainingTendrils || (state.turn?.monsterAttacks ?? 0) >= tendrils)) {
      return reelTargets(state, current, held, stats.reelFeet, tendrils);
    }
  }
  const selectAction = (position: CombatState, monster: Combatant) =>
    chooseMonsterAction(position, monster, stats, difficulty, heroSaveModifier);
  const initial = selectAction(state, current);
  if (!known.length && !initial) {
    const sound = !state.turn?.monsterAttacks && minorIllusionOptions(state, current)
      .find(({ illusion, investigate }) => investigate && illusion.kind === "sound");
    if (sound) {
      const result = inspectMinorIllusion(state, current, sound.illusion.id, "investigate", stats.saves?.int ?? 0, rng);
      if (result.ok) return {
        ...advance(result.state), action: null, log: result.summary,
        illusionInspection: { illusionId: sound.illusion.id, check: result.check, dc: result.dc, success: result.success },
      };
    }
     const roll = rollSearchCheck(state, current, rng);
     return offerCuttingWords(state, { attackerId: current.id, victimId: current.id, attack: roll, stealthCheck: "search" },
       offerDamage?.findHero) ?? finishMonsterSearch(state, current, roll, advance);
  }
  const destination = stats.teleport && !current.teleportSpent && !initial && !state.turn?.opportunityDestination
    ? teleportDestinations(state, current, stats.teleport.range, true).find((zone) =>
      known.some((target) => (encounterEffectDistance(state, { ...current, zoneId: zone.id }, target) ?? Infinity) <= MELEE_REACH))
    : undefined;
  const blink = destination ? useMonsterTeleport(state, current, destination, rng, heroSaveModifier) : undefined;
  const pursuit = stats.aggressive && (!initial || initial.ranged) && current.zoneId && !current.grapple &&
    !combatConditions(current).includes("restrained")
    ? aggressivePursuit(state, current, known, current.zoneId) : undefined;
  const charge = stats.charge;
  const from = current.zoneId;
  const engulfTarget = stats.engulf && from && !current.grapple && !initial?.engulf &&
    known.find((target) => target.zoneId && canEngulf(state, current, target) &&
      encounterMovementDistance(state, current, from, target.zoneId) <= remainingMovement(state, current));
  const chargeTarget = charge && initial?.ranged && !state.turn?.monsterAttacks && from &&
    known.find((target) => {
      const distance = target.zoneId && encounterMovementDistance(state, current, from, target.zoneId);
      return typeof distance === "number" && distance >= charge.feet && distance <= remainingMovement(state, current);
    });
  const approach = blink ? { ...blink, moved: 0 } : pursuit
    ? approachHero(pursuit.state, current, [pursuit.target], (position, monster) => {
      const selected = selectAction(position, monster);
      return Boolean(selected && !selected.ranged);
     }, offerOpportunity, rng)
    : engulfTarget
     ? approachHero(state, current, [engulfTarget], (_, monster) => monster.zoneId === engulfTarget.zoneId, offerOpportunity, rng)
    : chargeTarget
    ? approachHero(state, current, [chargeTarget], (position, monster) => Boolean(chargeOnHit(position, monster, stats, chargeTarget) &&
       (encounterEffectDistance(position, monster, chargeTarget) ?? Infinity) <= (stats.meleeReach ?? MELEE_REACH)), offerOpportunity, rng)
    : initial && !state.turn?.opportunityDestination
    ? { state, monster: current, moved: 0, hazardLog: [] }
     : approachHero(state, current, known, (position, monster) => Boolean(selectAction(position, monster)), offerOpportunity, rng);
  if (approach.state.pendingReaction?.kind === "opportunity") {
    const { targetId } = approach.state.pendingReaction;
    const hero = approach.state.combatants.find(({ id }) => id === targetId);
    return { state: approach.state, outcome: "ongoing", action: null,
      log: [...approach.hazardLog, `${current.name} is about to leave ${hero?.name ?? "a hero"}'s reach.`].join(" ") };
  }
  if (approach.monster.hp <= 0) return { ...advance(approach.state),
    action: null, log: [blink?.log, ...approach.hazardLog].filter(Boolean).join(" ") };
  const choice = approach.state === state ? initial : selectAction(approach.state, approach.monster);
  const disengaged = approach.state.turn?.disengaged && !state.turn?.disengaged;
  const aggressed = pursuit?.spent ? `${current.name} uses Aggressive. ` : "";
   const moved = `${blink ? `${blink.log} ` : ""}${aggressed}${disengaged ? `${current.name} uses ${stats.cunningAction ? "Cunning Action" : "Nimble Escape"} to Disengage. ` : ""}${approach.moved ? `${current.name} moves ${approach.moved} ft. ` : ""}${approach.hazardLog.length ? `${approach.hazardLog.join(" ")} ` : ""}`;
   if (pendingCombatReaction(approach.state)) {
     return { state: approach.state, outcome: "ongoing", action: null, teleport: blink?.teleport, log: moved.trim() || null };
   }
  if (!choice) {
    return {
      ...advance(approach.state),
      action: null,
      teleport: blink?.teleport,
      log: `${moved}${current.name} has no target in reach.`,
    };
  }
  const { target, ranged, meleeOption, breath, breathAimZone, cast, engulf, deathGlareDc } = choice;
  if (engulf) {
    const result = resolveEngulf(approach.state, approach.monster, target, engulf, rng, difficulty, heroSaveModifier, offerDamage);
    return { ...result, log: `${moved}${result.log}` };
  }
  if (deathGlareDc) {
    const result = resolveDeathGlare(approach.state, approach.monster, target, deathGlareDc, rng, advance, heroSaveModifier);
    return { ...result, log: `${moved}${result.log}` };
  }
  if (cast) {
     const result = offerCounterspell(approach.state, approach.monster, cast, offerSpellReaction) ??
        resolveMonsterSpell(approach.state, approach.monster, stats, cast, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    if (result) return { ...result, log: `${moved}${result.log}` };
    return { ...advance(approach.state), action: null, log: `${moved}${current.name} cannot cast ${cast.spell.name}.` };
  }
  if (breath) {
     const result = resolveMonsterBreath(approach.state, approach.monster, target, breath, rng, difficulty, heroSaveModifier, breathAimZone, offerDamage);
    return { ...result, log: `${moved}${result.log}` };
  }
  const reckless = stats.recklessAttack && !ranged && !approach.monster.reckless;
  const attacker = reckless ? { ...approach.monster, reckless: true } : approach.monster;
  const attackState = reckless ? {
    ...approach.state, combatants: approach.state.combatants.map((actor) => actor.id === attacker.id ? attacker : actor),
  } : approach.state;
  const melee = meleeOption === undefined ? undefined : stats.alternateMelee?.[meleeOption];
  const ward = sanctuaryDefense(attackState, attacker, target, rng);
  if (ward && !ward.success) {
    return { ...advance({ ...attackState, combatants: attackState.combatants.map((actor) =>
      actor.id === attacker.id ? breakSanctuary(actor) : actor) }), action: null,
      log: `${moved}Sanctuary protects ${target.name} from ${attacker.name}'s attack.` };
  }
   const selectedAttack = { attackerId: attacker.id, victimId: target.id, ranged: ranged ? true as const : undefined, meleeOption };
   const result = offerProtection(attackState, selectedAttack, offerDamage?.findHero) ??
     rollOrdinaryMonsterAttack(attackState, { attacker, target, stats, ranged, melee }, selectedAttack,
       rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  return { ...result, teleport: blink?.teleport ?? result.teleport, log: `${moved}${reckless ? `${current.name} attacks recklessly. ` : ""}${result.log}` };
}

function resolveSummonedTurn(state: CombatState, actor: Combatant, rng: Rng, advance: AdvanceEncounterTurn,
   heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerReaction?: AttackReactionOffer,
   difficulty?: CampaignDifficulty, offerDamage?: DamageReactionOffer): MonsterTurnResult {
   if (actor.summoned?.mounted) return { ...advance(state), action: null, log: null };
   const stats = monsterStats(actor);
   const order = actor.summoned?.order;
   const familiar = actor.summoned?.spell === "find_familiar";
   if (familiar && order && canTakeCombatAction(actor) && validFamiliarOrder(actor, order)) {
     const special = resolveFamiliarAction(state, actor, order, rng, heroSaveModifier);
     if (special) return { ...advance(special.state), action: null, log: special.log };
   }
   const helping = familiar && order?.kind === "help";
    const target = (order?.kind === "attack" && !familiar) || helping ? state.combatants.find((entry) =>
      entry.id === order.targetId && partySide(entry) !== partySide(actor) && entry.hp > 0 && isCombatTarget(entry)) :
     actor.wildShape?.magic && !order ? state.combatants.find((entry) =>
       partySide(entry) !== partySide(actor) && entry.hp > 0 && isCombatTarget(entry)) : undefined;
  const canStrike = (position: CombatState, source: Combatant) => Boolean(stats && target && canUseMonsterAttack(position, source, target, stats) &&
    (encounterEffectDistance(position, source, target) ?? 0) <= (stats.meleeReach ?? MELEE_REACH) && monsterKnowsTarget(position, source, target));
   const canHelp = (position: CombatState, source: Combatant) => Boolean(target && position.layout &&
     (encounterEffectDistance(position, source, target) ?? Infinity) <= MELEE_REACH && canSeeCombatant(position, source, target));
   const inReach = helping ? canHelp : canStrike;
   const reach = target && !inReach(state, actor) ? approachHero(state, actor, [target], inReach, undefined, rng)
    : order?.kind === "move" ? approachHero(state, actor,
      [{ ...actor, zoneId: order.zoneId }], (_, mover) => mover.zoneId === order.zoneId, undefined, rng)
    : { state, monster: actor, moved: 0, hazardLog: [] };
   const moved = reach.moved ? `${actor.name} moves ${reach.moved} ft. ` : "";
   if (pendingCombatReaction(reach.state)) {
     return { state: reach.state, outcome: "ongoing", action: null, log: [moved.trim(), ...reach.hazardLog].filter(Boolean).join(" ") || null };
   }
   if (target && helping && canTakeCombatAction(reach.monster) && canHelp(reach.state, reach.monster)) {
     const next = { ...reach.state, combatants: reach.state.combatants.map(entry => entry.id === target.id ?
       { ...entry, helpedBy: [...new Set([...(entry.helpedBy ?? []), actor.id])] } : entry) };
     return { ...advance(next), action: null, log: `${moved}${actor.name} distracts ${target.name} to help an ally’s attack.` };
   }
   if (!familiar && target && stats && reach.monster.hp > 0 && canStrike(reach.state, reach.monster)) {
    const strike = rollD20(stats.attackBonus + spellRollModifier(reach.state, reach.monster, rng),
      monsterAttackMode(reach.state, reach.monster, stats, target), rng);
     const image = mirrorImageTarget(reach.state, reach.monster, target, rng) ?? null;
     const pending = !image && offerAttackReaction(reach.state, reach.monster, target, strike, offerReaction, { summonedAttack: true });
     const result = pending || finishSummonedAttack(reach.state, reach.monster, stats, target, strike, rng, difficulty, heroSaveModifier, offerDamage, false, image);
     return { ...result, log: `${moved}${result.log}` };
  }
  const next = { ...reach.state, combatants: reach.state.combatants.map((entry) => entry.id === actor.id && entry.hp > 0
    ? { ...entry, conditions: [...new Set([...entry.conditions, "dodging"])] } : entry) };
  return { ...advance(next), action: null,
    log: `${moved}${actor.name} defends itself.${reach.hazardLog.length ? ` ${reach.hazardLog.join(" ")}` : ""}` };
}

function finishSummonedAttack(
  state: CombatState, attacker: Combatant, stats: Monster, target: Combatant, strike: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
  uncannyDodge = false, image: Combatant["mirrorImage"] | null = null,
): MonsterTurnResult {
  const result = applyMonsterAttack(state, attacker, stats, target, strike, rng, undefined, uncannyDodge, heroSaveModifier, image);
  const next = updateGrapples({ ...state, combatants: state.combatants.map((entry) => entry.id === result.wounded.id
    ? result.wounded : entry.id === attacker.id ? clearMockery(revealCombatant(result.attacker)) : entry) });
  return {
    ...finishDamageStep(next, attacker.id, [result.action], { kind: "advance" }, rng, difficulty, heroSaveModifier, offerDamage),
    action: result.action, log: `${attacker.name} attacks ${target.name}. ${result.summary}`,
  };
}

function aggressivePursuit(state: CombatState, actor: Combatant, known: Combatant[], from: string) {
  const turn = combatTurn(state);
  const remaining = remainingMovement(state, actor);
  const extra = turn.bonusActionUsed ? 0 : effectiveSpeed(state, actor);
  const nearest = known.flatMap((target) => target.zoneId && canSeeCombatant(state, actor, target)
    ? [{ target, distance: encounterMovementDistance(state, actor, from, target.zoneId) }] : [])
    .sort((a, b) => a.distance - b.distance)[0];
  if (!nearest || nearest.distance > remaining + extra + MELEE_REACH) return undefined;
  const spent = nearest.distance > remaining + MELEE_REACH;
  return {
    target: nearest.target, spent,
    state: spent ? { ...state, turn: { ...dashTurn(turn), bonusActionUsed: true } } : state,
  };
}

function reelTargets(state: CombatState, actor: Combatant, held: Combatant[], limit: number, tendrils: number): MonsterTurnResult {
  const updates = new Map<string, Combatant>();
  const moved: string[] = [];
  for (const target of held) {
    let destination = target;
    let pulled = 0;
    while (destination.zoneId && pulled < limit) {
      const distance = encounterEffectDistance(state, actor, destination) ?? Infinity;
      const path = clearPathsFrom(state, destination.zoneId).find(({ zoneId, feet, fly }) =>
        !fly && feet <= limit - pulled && encounterEffectDistance(state, actor, { ...destination, zoneId }) === distance - feet);
      if (!path) break;
      destination = { ...destination, zoneId: path.zoneId };
      pulled += path.feet;
    }
    if (pulled) {
      updates.set(target.id, { ...destination, bloodDrain: undefined });
      moved.push(`${target.name} ${pulled} ft`);
    }
  }
  const next = updateHiding(updateGrapples({
    ...state, turn: { ...combatTurn(state), monsterAttacks: tendrils, monsterReeled: true },
    combatants: state.combatants.map((target) => updates.get(target.id) ?? target),
  }));
  return { state: next, outcome: "ongoing", action: null,
    log: moved.length ? `${actor.name} reels in ${moved.join(", ")}.` : `${actor.name} tightens its hold.` };
}

function resolveShriek(state: CombatState, actor: Combatant, rng: Rng, advance: AdvanceEncounterTurn): MonsterTurnResult {
  const creatureNearby = state.combatants.some((target) => target.id !== actor.id && isCombatTarget(target) &&
    (encounterEffectDistance(state, actor, target) ?? MELEE_REACH) <= 30);
  const layout = state.layout;
  const zoneId = actor.zoneId;
  const brightLightNearby = zoneId && layout?.zones.some((zone) => zoneDistance(layout, zoneId, zone.id, true) <= 30 &&
    (zone.sunlight || encounterIllumination(state, zone.id) === "bright"));
  const tail = creatureNearby || brightLightNearby ? undefined : actor.shriek && (actor.shriek.tail ?? rollDice(1, 4, 0, rng).total);
  const shriek = creatureNearby || brightLightNearby ? {} : tail ? { tail: tail - 1 } : undefined;
  const log = shriek && !actor.shriek ? `${actor.name} begins shrieking, audible up to 300 feet away.`
    : !shriek && actor.shriek ? `${actor.name} stops shrieking.` : null;
  const combatants = state.combatants.map((candidate) => candidate.id === actor.id ? { ...candidate, shriek } : candidate);
  return { ...advance({ ...state, combatants }), action: null, log };
}

function finishMonsterAttack(
  state: CombatState, monster: Combatant, stats: Monster, target: Combatant, rolled: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty,
  ranged?: MonsterRangedAttack,
  uncannyDodge = false,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  melee?: MonsterMeleeAttack,
  image: Combatant["mirrorImage"] | null = null,
  offerDamage?: DamageReactionOffer,
  deflect?: Character,
  cuttingDamage?: CuttingDamage,
): MonsterTurnResult {
  const weapon = ranged ?? melee ?? stats;
  if (!image && !deflect && !cuttingDamage) {
    const index = melee && stats.alternateMelee?.indexOf(melee);
    const pending = offerCuttingDamage(state, monster, target, weapon, rolled, rng, offerDamage?.findHero,
      { ranged: ranged ? true : undefined, meleeOption: index }, uncannyDodge);
    if (pending) return pending;
  }
   const { action, summary: attackSummary, wounded: bitten, attacker, pendingFocus } = applyMonsterAttack(state, monster, weapon, target, rolled, rng, difficulty,
      uncannyDodge, heroSaveModifier, image, undefined, deflect, offerDamage?.findHero, cuttingDamage);
   const wounded = action.attack.hit && !image && !ranged && canSwallow(state, monster, target) ? swallowTarget(monster, bitten) : bitten;
   const summary = wounded === bitten ? attackSummary : `${attackSummary} ${monster.name} swallows ${target.name}.`;
  const survives = canTakeTurn(attacker);
  const attaches = survives && stats.bloodDrain && action.attack.hit && lifeAtZero(wounded)?.status !== "dead";
  const combatants = state.combatants.map((combatant) => combatant.id === target.id ? wounded
    : combatant.id === monster.id ? clearMockery(revealCombatant({
       ...attacker,
      ...(attaches && { zoneId: target.zoneId, bloodDrain: { targetId: target.id, drained: 0 } }),
      ...(action.surpriseAttack && { surpriseAttackSpent: true }),
    })) : combatant);
  const turn = stats.charge || action.sneakAttack ? { ...combatTurn(state),
    ...(stats.charge && { chargeFrom: undefined }), ...(action.sneakAttack && { monsterSneakAttackSpent: true as const }),
  } : state.turn;
  const hitState = { ...state, turn, pendingShield: undefined, pendingReaction: undefined, combatants };
  const next = updateGrapples(resolveMountDisplacement(state, hitState, rng, heroSaveModifier));
  const attacks = (state.turn?.monsterAttacks ?? 0) + 1;
  const limit = stats.meleeAttackDice ? state.turn?.monsterAttackLimit ?? rollExpression(stats.meleeAttackDice, rng).total : undefined;
   const forced = state.turn?.control?.kind === "confusion" && state.turn.control.roll < 9;
   const total = forced || combatConditions(monster).includes("slowed") ? 1 : ranged ? stats.rangedAttacks ?? 1 : limit ?? meleeAttackCount(stats, monster);
  const ongoing = combatOutcome(next) === "ongoing";
  const followUp = stats.followUpOnHit && attacks < total && action.attack.hit && canTakeTurn(wounded);
  const spittleRange = stats.breath?.range;
   const spittle = !forced && stats.breathAfterMelee && !monster.breathSpent && spittleRange !== undefined &&
    next.combatants.some((hero) => hero.kind === "pc" && canTakeTurn(hero) && canSeeCombatant(next, monster, hero) &&
      (encounterEffectDistance(next, monster, hero) ?? 0) <= spittleRange);
  const tentacles = stats.tentacleVenomDc && !ranged && tentacleTarget(next, monster);
  const pounced = ongoing && stats.pounce && !state.turn?.bonusActionUsed && action.attack.hit &&
    canTakeTurn(wounded) && combatConditions(wounded).includes("prone") && chargeOnHit(state, monster, weapon, target);
  const bonusPounce = stats.pounce && state.turn?.bonusActionUsed && melee && melee === stats.alternateMelee?.[0];
   const continues = survives && ((stats.followUpOnHit ? followUp : attacks < total) || pounced || state.turn?.pounceTargetId || spittle || tentacles) && ongoing;
   const completed = continues
     ? { ...next, turn: { ...combatTurn(next), monsterAttacks: attacks, ...(limit && { monsterAttackLimit: limit }),
       ...(pounced && { pounceTargetId: target.id }), ...(followUp && { monsterFollowUpTargetId: target.id }),
       ...(stats.distinctMeleeTargets && { monsterPreviousTargetId: target.id }),
       ...(ranged && { monsterRangedVolley: true as const }) } } : next;
   const continuation = { kind: "after-monster-attack", next: continues ? "continue" : attacks >= total ? "finish" : "advance" } as const;
   const caught = action.deflection?.caught;
   const canReturn = caught && deflect && ongoing && kiRemaining(deflect) && canTakeCombatAction(wounded) && missileTargets(completed, wounded).length;
   const advanced: MonsterTurnResult = canReturn ? { outcome: "ongoing", log: null, action: null,
     state: { ...completed, pendingReaction: { kind: "return-missile", id: randomId(), attackerId: monster.id,
       targetId: target.id, next: continuation.next } } }
       : finishDamageStep(completed, monster.id, [{ ...action, attackTarget: image ? undefined : true }], continuation, rng, difficulty, heroSaveModifier, offerDamage, pendingFocus);
   const reduction = action.deflection ? ` Deflect Missiles: ${action.deflection.roll.total} reduction${caught ? "; projectile caught" : ""}.` : "";
  const weaponName = ranged?.name ?? melee?.meleeName ?? stats.meleeName;
  const label = `${weaponName ? ` with ${weaponName}` : ""}${bonusPounce ? " (bonus action)" : total > 1 ? ` (${attacks}/${total})` : ""}`;
   return {
     ...advanced,
     action,
      log: `${monster.name} attacks ${target.name}${label}: ${summary}${reduction}${attaches ? ` ${monster.name} attaches.` : ""}${advanced.log ? ` ${advanced.log}` : ""}`,
   };
}

function holdFocus(state: CombatState, prompt: SavePrompt | undefined, next: FocusStep["next"], attackTarget = false): CombatState | undefined {
  if (prompt?.monsterSave?.kind !== "concentration") return;
  const target = state.combatants.find(actor => actor.id === prompt.targetId);
  if (target?.concentration?.id !== prompt.monsterSave.concentrationId || !canConcentrate(target)) return;
   return { ...state, pendingReaction: { ...prompt, monsterSave: { ...prompt.monsterSave, next, ...(attackTarget && { attackTarget: true }) } } };
}

function resolveFamiliarAction(state: CombatState, actor: Combatant, order: NonNullable<NonNullable<Combatant["summoned"]>["order"]>,
  rng: Rng, heroSaveModifier?: HeroSaveModifier) {
  const familiar = actor.summoned!;
  const update = (updated: Combatant, log: string, target?: Combatant) => ({
    state: reconcileSpellConditions({ ...state, combatants: state.combatants.map(entry =>
      entry.id === actor.id ? updated : entry.id === target?.id ? target : entry) }),
    log,
  });
  if (order.kind === "shapechange") {
    const shape = order.shape === "true-form" ? undefined : order.shape;
    return update({ ...actor, summoned: { ...familiar, order: undefined, familiarShape: shape } },
      `${actor.name} ${shape ? `takes ${shape} form` : "returns to its true form"}.`);
  }
  if (order.kind === "invisibility" && !antimagicAt(state, actor.zoneId)) {
    const concentration = { id: randomId(), spell: "invisibility" as const, targetId: actor.id,
      expiresRound: Number.MAX_SAFE_INTEGER, saveModifier: monsterStats(actor)?.saves?.con ?? 0 };
    const invisible = applySpellCondition({ ...actor, concentration, summoned: { ...familiar, order: undefined } },
      { spell: "invisibility", condition: "invisible", sourceId: actor.id, concentrationId: concentration.id });
    if (invisible.spellConditions?.some(effect => effect.concentrationId === concentration.id)) {
      return update(invisible, `${actor.name} becomes invisible.`);
    }
  }
  if (order.kind === "scare") {
    const target = state.combatants.find(entry => entry.id === order.targetId);
    if (!target || target.hp <= 0 || !isCombatTarget(target) || partySide(target) || !state.layout || !canTargetCombatant(state, actor, target) ||
      (encounterEffectDistance(state, actor, target) ?? Infinity) > 20) return;
    const dc = 10;
     if (protectedFromCreature(state, target, actor)) {
       return update({ ...breakInvisibility(actor), summoned: { ...familiar, order: undefined, familiarScareSpent: true } },
         `${actor.name} uses Scare on ${target.name}, but Protection from Evil and Good prevents the fright.`);
     }
     const saveModifier = target.kind === "monster" ? monsterStats(target)?.saves?.wis ?? 0 : heroSaveModifier?.(target, "wis") ?? 0;
    const save = combatSavingThrow(state, target, { ability: "wis", dc, rng, modifier: saveModifier + auraOfProtectionBonus(state, target),
      mode: combatSaveMode(target, "wis", undefined, false, "frightened") });
    const scared = !save.success && !monsterStats(target)?.conditionImmunities?.includes("frightened") && !hasFearImmunity(target, state);
    const affected = scared ? inflictMonsterAilment(target, {
      effect: "quasit_scare", condition: "frightened", sourceId: actor.id, expiresRound: state.round + 10, dc, saveModifier,
    }) : target;
    return update({ ...breakInvisibility(actor), summoned: { ...familiar, order: undefined, familiarScareSpent: true } },
      `${actor.name} uses Scare on ${target.name}. ${target.name} ${scared ? "is frightened" : "resists"} (Wisdom ${save.total}, DC ${dc}).`, affected);
  }
}

export function chainFamiliarAttack(state: CombatState, hero: Character, familiarId: string, targetId: string, ranged = false,
  rng: Rng = defaultRng, heroSaveModifier?: HeroSaveModifier) {
  const caster = currentCombatant(state);
  const familiar = state.combatants.find(actor => actor.id === familiarId);
  const target = state.combatants.find(actor => actor.id === targetId);
  if (!state.active || state.timeStop || caster?.id !== hero.id || !canTakeCombatAction(caster) || !hasPactChain(hero) ||
    !controlAllows(state, "attack", targetId) || !familiar || familiar.summoned?.spell !== "find_familiar" ||
    familiar.summoned.casterId !== hero.id || !canReact(familiar) || !familiarInContact(state, caster, familiar, hero) ||
    !target || partySide(target) || !isCombatTarget(target) || !canTargetCombatant(state, familiar, target)) {
    return { ok: false as const, error: "Choose your available familiar and an eligible enemy while taking the Attack action." };
  }
  const stats = monsterStats(familiar);
  const weapon = ranged ? stats?.rangedAttack : stats;
  const reach = ranged && weapon ? weaponDistanceLimit(state, familiar, weapon) : stats?.meleeReach ?? MELEE_REACH;
  if (!stats || !weapon || !canUseMonsterAttack(state, familiar, target, weapon) ||
    (encounterEffectDistance(state, familiar, target) ?? 0) > reach) {
    return { ok: false as const, error: "The familiar needs an eligible attack within reach of that target." };
  }
  const spent = spendWeaponAttack(combatTurn(state), hero);
  if (!spent.ok) return spent;
  const turn = { ...spent.turn, attackedHostile: true };
  const ward = sanctuaryDefense(state, familiar, target, rng);
  if (ward && !ward.success) return { ok: true as const, state: { ...state, turn,
    combatants: state.combatants.map(actor => actor.id === familiar.id ? { ...breakSanctuary(actor), reactionSpent: true } : actor) },
    log: `Sanctuary protects ${target.name} from ${familiar.name}.`, action: null };
  const strike = rollD20(weapon.attackBonus + spellRollModifier(state, familiar, rng), monsterAttackMode(state, familiar, stats, target,
    ranged ? stats.rangedAttack : undefined), rng);
  const image = mirrorImageTarget(state, familiar, target, rng) ?? null;
  const result = applyMonsterAttack(state, familiar, weapon, target, strike, rng, undefined, false, heroSaveModifier, image);
  return { ok: true as const, state: updateGrapples(reconcileSpellConditions({ ...state, turn,
    combatants: state.combatants.map(actor => actor.id === target.id ? result.wounded : actor.id === familiar.id ?
       { ...clearMockery(revealCombatant(breakInvisibility(result.attacker))), reactionSpent: true } : actor) })),
    log: `${hero.name} gives up an attack and ${familiar.name} strikes ${target.name}: ${result.summary}`, action: result.action };
}

function finishDamageStep(
  state: CombatState, sourceId: string, hits: Parameters<DamageReactionOffer>[2],
   continuation: TurnDamageContinuation | undefined,
  rng: Rng, difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerDamage?: DamageReactionOffer,
  pendingFocus?: SavePrompt,
): MonsterTurnResult {
   const waiting = holdFocus(state, pendingFocus, continuation?.kind === "after-monster-attack" ? continuation.next : "spell",
     hits.some(hit => hit.targetId === pendingFocus?.targetId && hit.attackTarget));
  if (waiting) return { state: waiting, outcome: "ongoing", action: null, log: null };
  const offered = offerDamage?.(state, sourceId, hits, continuation) ?? state;
  if (pendingCombatReaction(offered) || !continuation) return { state: offered, outcome: "ongoing", action: null, log: null };
  return resumeDamageStep(offered, continuation, rng, difficulty, heroSaveModifier, undefined, offerDamage);
}

export function resumeDamageStep(
  state: CombatState, continuation: TurnDamageContinuation | undefined, rng: Rng = defaultRng,
  difficulty?: CampaignDifficulty, heroSaveModifier?: (target: Combatant, ability: Ability) => number,
  offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): MonsterTurnResult {
  if (continuation?.kind === "after-end-hazards") {
    const next = finishEndHazards(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...next, action: null, log: next.reactionLog ?? null };
  }
  if (continuation?.kind === "delayed-acid") {
    const next = resolveDelayedAcid(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...next, action: null, log: next.reactionLog ?? null };
  }
  if (continuation?.kind === "after-opening-hazards") return { ...finishOpeningTurn(state, rng), action: null, log: null };
  if (continuation?.kind === "after-monster-spell" || continuation?.kind === "after-monster-attack") {
    const spell = continuation.kind === "after-monster-spell";
    const endAfterSpell = continuation.kind === "after-monster-spell" && continuation.endTurn;
    const attackEnd = continuation.kind === "after-monster-attack" && continuation.next !== "continue" ? continuation.next : undefined;
    const event = spell ? "enemy-finished-spell" : "enemy-finished-attack";
    const outcome = combatOutcome(state);
    if (outcome === "ongoing" && state.turn) {
      const readyQueue = state.combatants.filter((actor) => canTriggerAutomaticReady(state, actor, event)).map(({ id }) => id);
      if (readyQueue.length) {
        const offered = offerQueuedReady({ ...state, turn: { ...state.turn, readyQueue,
          readyQueueFromSpell: spell ? true : undefined,
          readyQueueFromAttack: spell ? undefined : true,
          finishAfterSpellReady: endAfterSpell ? true : undefined,
          finishAfterAttackReady: attackEnd } });
        return { state: offered, outcome, action: null, log: null };
      }
    }
    if (attackEnd) {
      continuation = { kind: "finish-monster-attack", bonus: attackEnd === "finish" };
    } else if (endAfterSpell) {
      const advanced = advanceTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
      return { ...advanced, action: null, log: advanced.reactionLog ?? null };
    } else {
      return { state: outcome === "ongoing" ? state : { ...state, active: false }, outcome, action: null, log: null };
    }
  }
  if (continuation?.kind === "readied-route") {
    const moved = followReadiedRoute(state, continuation, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    return { ...moved, action: null, opportunityAttacks: moved.reactions, log: moved.log || null };
  }
  if (!continuation) {
    const outcome = combatOutcome(state);
    return { state: { ...state, active: outcome === "ongoing" }, outcome, action: null, log: null };
  }
  const monster = currentCombatant(state);
  const stats = monster && monsterStats(monster);
  if (continuation.kind === "advance" || !continuation.bonus || !monster || !stats ||
    !canTakeTurn(monster) || combatOutcome(state) !== "ongoing") {
     const advanced = advanceTurn(state, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
     return { ...advanced, action: null, log: advanced.reactionLog ?? null };
  }
  const retreat = stats.teleport && !monster.teleportSpent && monster.hp <= monster.maxHp / 2
    ? teleportDestinations(state, monster, stats.teleport.range, true).find((zone) =>
      state.combatants.every((hero) => hero.kind !== "pc" || !canTakeTurn(hero) ||
        (encounterEffectDistance(state, { ...monster, zoneId: zone.id }, hero) ?? Infinity) > MELEE_REACH))
    : undefined;
  const blink = retreat ? useMonsterTeleport(state, monster, retreat, rng, heroSaveModifier) : undefined;
  if (blink && pendingCombatReaction(blink.state)) return {
    state: { ...blink.state, turn: { ...combatTurn(blink.state), finishAfterTeleport: true } },
    outcome: "ongoing", action: null, teleport: blink.teleport, log: [blink.log, ...blink.hazardLog].join(" "),
  };
   const advance = (next: CombatState) => advanceTurn(next, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
   const concealed = canHideAfterMonsterAttack(state, monster) ? rollMonsterHide(state, monster, rng) : null;
   if (blink) {
     const finished = finishMonsterHide(state, monster, concealed, () => advance(blink.state));
     return { ...finished, teleport: blink.teleport, log: [finished.log, blink.log, ...blink.hazardLog].filter(Boolean).join(" ") };
   }
   if (concealed) {
     const pending = offerCuttingWords(state, { attackerId: monster.id, victimId: monster.id,
       attack: concealed.roll, stealthCheck: "hide" }, offerDamage?.findHero);
     if (pending) return pending;
   }
   return finishMonsterHide(state, monster, concealed, advance);
 }

function canHideAfterMonsterAttack(state: CombatState, monster: Combatant) {
  const stats = monsterStats(monster);
  return state.layout && !state.turn?.bonusActionUsed && !state.turn?.bonusSpell &&
    (stats?.nimbleEscape || stats?.cunningAction || inShadowForStealth(state, monster));
}

function finishMonsterHide(state: CombatState, monster: Combatant, concealed: ReturnType<typeof rollMonsterHide>,
  advance: (next: CombatState) => TurnAdvanceResult,
): MonsterTurnResult {
   const endState = concealed ? {
     ...state, combatants: state.combatants.map((actor) => actor.id === monster.id ? concealed.actor : actor),
   } : state;
   const hide = concealed ? { monsterId: monster.id, roll: concealed.roll, hiddenFrom: concealed.actor.hiding?.from ?? [] } : undefined;
   const stats = monsterStats(monster);
   const ability = stats?.cunningAction ? "Cunning Action" : stats?.nimbleEscape ? "Nimble Escape" : "Shadow Stealth";
   const hideLog = hide ? `${monster.name} uses ${ability} to Hide (${hide.roll.total})${hide.hiddenFrom.length ? "." : " but is spotted."}` : "";
   const advanced = advance(endState);
   return { ...advanced, action: null, hide, log: [hideLog, advanced.reactionLog].filter(Boolean).join(" ") || null };
}

export function resumeLegendaryTurn(
  state: CombatState, attackerId: string, rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
): MonsterTurnResult {
  const resumeIndex = state.combatants.findIndex(({ id }) => id === attackerId) + 1;
  const ready = resumeIndex ? offerReadyAfterOffTurnAttack(state, attackerId, { legendaryReadyResumeIndex: resumeIndex }) : state;
  if (pendingCombatReaction(ready)) return { state: ready, outcome: "ongoing", action: null, log: null };
  const advanced = finishTurnHandoff(ready, rng, difficulty, heroSaveModifier, offerReaction, offerDamage, resumeIndex);
  return { ...advanced, action: null, log: advanced.reactionLog ?? null };
}

function meleeAttackCount(stats: Monster, actor?: Combatant): number {
  return actor?.hydra?.heads ?? stats.hydraHeads ?? stats.meleeSequence?.length ?? stats.meleeAttacks ?? 1;
}

function canUseAttackReaction(actor: Combatant): boolean {
   return actor.kind === "pc" && canReact(actor);
}

export function applyAttackReaction(state: CombatState, response: PendingAttackReaction["kind"] | "pass", interrupted = false, subtle = false) {
  const pending = pendingCombatReaction(state);
  if (!state.active || !pending || (pending.kind !== "shield" && pending.kind !== "uncanny-dodge" && pending.kind !== "deflect-missiles" && pending.kind !== "magic-missile-shield")) return null;
  const attacker = state.combatants.find(({ id }) => id === pending.attackerId);
  const target = state.combatants.find(({ id }) => id === pending.targetId);
  const kind = pending.kind === "magic-missile-shield" ? "shield" : pending.kind;
  if (!target || !attacker || (response !== "pass" && (response !== kind || !canUseAttackReaction(target) || state.timeStop))) return null;
   if (response === "shield" && !shieldCanReact(state, target, () => subtle ? "subtle-shield" : "shield")) return null;
  const origin = pending.kind !== "magic-missile-shield" ?
    state.combatants.find(({ id }) => id === pending.heroSpell?.familiarId) ?? attacker : attacker;
  if (response === "uncanny-dodge" && !canSeeCombatant(state, target, origin)) return null;
  const protectedTarget = response === "pass" ? target : {
     ...(response === "shield" ? breakInvisibility(subtle ? target : revealCombatant(target)) : target), reactionSpent: true,
    ...(response === "shield" && !interrupted && { shielded: true }),
  };
  const label = kind === "shield" ? "Shield" : kind === "deflect-missiles" ? "Deflect Missiles" : "Uncanny Dodge";
  const action = response === "pass" ? `passes on ${label}` : response === "shield"
     ? `casts ${subtle ? "Subtle " : ""}Shield${interrupted ? ", but Counterspell stops it" : ""}` : `uses ${label}`;
  return { pending, attacker, target: protectedTarget, log: `${target.name} ${action}.`,
    state: { ...state, pendingShield: undefined, pendingReaction: undefined,
      combatants: state.combatants.map((entry) => entry.id === target.id ? protectedTarget : entry) } };
}

export function resumePlayerDeparture(
  state: CombatState, destination: string | null, rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number,
   offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer, attackerId?: string,
   readied?: Omit<ReadiedRoute, "kind">,
): MonsterTurnResult {
  if (combatOutcome(state) !== "ongoing") return resumeDamageStep(state, undefined);
  if (readied && destination !== null) {
    const moved = followReadiedRoute(state, { ...readied, kind: "readied-route", zoneIds: [destination, ...readied.zoneIds] },
      rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
    const resumed = offerQueuedReady(moved.state);
    return { ...moved, state: resumed, action: null, opportunityAttacks: moved.reactions };
  }
  if (attackerId) {
    const ready = offerReadyAfterOffTurnAttack(state, attackerId, { readyDeparture: { kind: "departure", destination, attackerId } });
    if (pendingCombatReaction(ready)) return { state: ready, outcome: "ongoing", action: null, log: null };
  }
  const actor = state.combatants[state.turnIndex];
  const departure = destination === null ? resolveRetreat(state, actor, rng, difficulty, heroSaveModifier, offerReaction, offerDamage)
    : resolvePlayerMove(state, actor, destination, rng, difficulty, heroSaveModifier, offerReaction, offerDamage);
  if (departure.ok) return { ...departure, action: null, opportunityAttacks: departure.reactions,
    log: [...departure.reactions.map(({ log }) => log), departure.log].filter(Boolean).join(" ") };
  const next = actor.hp <= 0 ? advanceTurn(state, rng, difficulty, heroSaveModifier) : resumeDamageStep(state, undefined);
  return { ...next, action: null, log: actor.hp <= 0 ? `${actor.name} falls before ${destination === null ? "escaping" : "reaching the destination"}.` : departure.error };
}

export function resolveAttackReaction(
  state: CombatState, response: PendingAttackReaction["kind"] | "pass", rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
  heroSaveModifier?: (target: Combatant, ability: Ability) => number, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
   interrupted = false, defender?: Character, subtle = false,
): MonsterTurnResult | null {
   const applied = applyAttackReaction(state, response, interrupted, subtle);
  if (!applied) return null;
  const { pending, attacker, target, state: ready, log } = applied;
  const deflect = response === "deflect-missiles" ? defender : undefined;
  if (response === "deflect-missiles" && (!deflect || deflect.id !== target.id || deflect.className !== "monk" ||
    deflect.level < 3 || target.wildShape || pending.kind !== "deflect-missiles" || !pending.ranged || !missileWeapon(attacker))) return null;
  const stats = monsterStats(attacker);
  if (!stats) return null;
  if (pending.kind === "magic-missile-shield") {
    if (pending.heroCast || currentCombatant(state)?.id !== attacker.id || !stats.spellcasting?.prepared.includes("magic_missile")) return null;
    const result = finishMonsterMissiles(ready, attacker, target, pending.slotLevel, rng, difficulty, heroSaveModifier, offerDamage);
    return { ...result, log: `${log} ${result.log}` };
  }
   if (pending.departure || pending.legendaryAttack) {
     if (pending.ranged || pending.monsterSpell) return null;
     const details = { attackerId: attacker.id, victimId: target.id, departure: pending.departure, legendaryAttack: pending.legendaryAttack };
     const selected = offTurnMonsterAttack(ready, details);
     if (!selected) return null;
     const uncannyDodge = response === "uncanny-dodge";
     const result = offerCuttingDamage(ready, attacker, target, selected.weapon, pending.attack, rng,
       offerDamage?.findHero, details, uncannyDodge) ||
       finishInterruptedOffTurnAttack(ready, selected, pending.attack, rng, difficulty, heroSaveModifier,
         offerReaction, offerDamage, { uncannyDodge });
     return { ...result, log: [log, result.log].filter(Boolean).join(" ") };
  }
  if (currentCombatant(state)?.id !== attacker.id || pending.heroSpell || pending.heroWeapon) return null;
  const ranged = pending.ranged ? stats.rangedAttack : undefined;
  const melee = pending.meleeOption === undefined ? undefined : stats.alternateMelee?.[pending.meleeOption];
  if (pending.ranged && !ranged) return null;
  if (pending.meleeOption !== undefined && (!melee || pending.ranged || pending.monsterSpell)) return null;
  const dodge = response === "uncanny-dodge";
  const result = pending.monsterSpell
    ? finishMonsterSpellAttack(ready, attacker, target, pending.attack, pending.monsterSpell, rng, difficulty, dodge, null, heroSaveModifier, offerDamage)
    : pending.summonedAttack ? finishSummonedAttack(ready, attacker, stats, target, pending.attack, rng, difficulty, heroSaveModifier, offerDamage, dodge)
    : finishMonsterAttack(ready, attacker, stats, target, pending.attack, rng, difficulty, ranged, dodge, heroSaveModifier, melee, null, offerDamage, deflect);
  if (!result) return null;
  return { ...result, log: `${log} ${result.log}` };
}

export function resolveShieldReaction(state: CombatState, cast: boolean, rng: Rng = defaultRng, difficulty?: CampaignDifficulty) {
  const kind = pendingCombatReaction(state)?.kind;
  return kind === "shield" || kind === "magic-missile-shield"
    ? resolveAttackReaction(state, cast ? "shield" : "pass", rng, difficulty) : null;
}

export function downCondition(kind: Combatant["kind"]): string {
  return kind === "pc" ? "unconscious" : "dead";
}

export function withCombatantVitality(
  combatant: Combatant,
  health: Pick<Combatant, "hp" | "maxHp" | "life">,
): Combatant {
  const life = lifeAtZero(health);
  if (!life && combatant.hp > 0) return { ...combatant, hp: health.hp, life };
  const conditions = combatant.conditions.filter((condition) =>
    condition !== "unconscious" && condition !== "dead" && (!life || condition !== "dodging"));
  if (life) conditions.push(life.status === "dead" ? "dead" : "unconscious");
  const updated = {
    ...combatant, hp: health.hp, life, conditions,
     ...(life && { reckless: undefined, hiding: undefined, shillelagh: undefined, readiedAttack: undefined, readiedMove: undefined }),
     ...(combatant.pactWeapon && life?.status === "dead" && { pactWeapon: undefined, pactWeaponTwoHanded: undefined, weaponReach: undefined }),
  };
  return life ? endRage(updated) : updated;
}

export function removeAid(actor: Combatant): Combatant {
  if (!actor.aid) return actor;
  const { amount } = actor.aid;
  if (actor.wildShape) {
    const shape = actor.wildShape;
    return { ...actor, aid: undefined, wildShape: { ...shape,
      normalHp: Math.max(0, shape.normalHp - amount), normalMaxHp: shape.normalMaxHp - amount } };
  }
  const maxHp = actor.maxHp - amount;
  const hp = Math.max(0, actor.hp - amount);
  return withCombatantVitality({ ...actor, maxHp, aid: undefined, concentration: hp > 0 ? actor.concentration : undefined },
    { hp, maxHp, life: actor.life });
}

export function applyDamage(combatant: Combatant, amount: number, critical = false): Combatant {
  return damageWithSurvival(combatant, amount, critical, defaultRng).target;
}

function damageWithSurvival(combatant: Combatant, amount: number, critical: boolean, rng: Rng, state?: CombatState):
  { target: Combatant; relentless?: true; relentlessRage?: ReturnType<typeof savingThrow> } {
  if (combatant.turnedUndead && Math.floor(amount) > 0) combatant = { ...combatant, turnedUndead: undefined };
  const pool = combatant.temporaryHp;
  const absorbed = pool ? Math.min(pool.amount, Math.max(0, Math.floor(amount))) : 0;
  if (pool && absorbed > 0) {
    const left = pool.amount - absorbed;
    combatant = { ...combatant, temporaryHp: left > 0 ? { ...pool, amount: left } : undefined };
    // A creature already at zero HP still takes damage for death saving throws.
    if (combatant.hp > 0) amount -= absorbed;
  }
  if (!combatant.antimagicSuppressed && combatant.deathWardExpiresRound !== undefined && combatant.hp > 0 && Math.floor(amount) >= combatant.hp) {
    return { target: { ...combatant, hp: 1, deathWardExpiresRound: undefined } };
  }
  if (combatant.wildShape && Math.floor(amount) >= combatant.hp) {
    const threshold = wildShapeStats(combatant)?.relentless ?? 0;
    if (!combatant.wildShape.magic && !combatant.wildShapeRelentlessSpent && Math.floor(amount) <= threshold) {
      return { target: { ...combatant, hp: 1, wildShapeRelentlessSpent: true }, relentless: true };
    }
    amount = Math.floor(amount) - combatant.hp;
    combatant = revertWildShape(combatant);
  }
  if (combatant.kind === "pc") {
    const wounded = damageHero(combatant, amount, critical);
    // Death Ward and half-orc Endurance prevent the drop before an attempt is needed.
    // Resolve the save before applying unconsciousness, which would erase Rage.
    const attempts = combatant.relentlessRageAttempts;
    if (combatant.hp > 0 && wounded.hp === 0 && wounded.life?.status === "dying" &&
      combatant.rage?.relentless && attempts !== undefined && !combatant.wildShape && combatant.battlefieldSaves) {
      const relentlessRage = combatSavingThrow(state, combatant, {
        ability: "con", dc: relentlessRageDC(attempts), modifier: combatant.battlefieldSaves.con + auraOfProtectionBonus(state, combatant),
        mode: combatSaveMode(combatant, "con"), lucky: hasHalflingLuck(combatant.lineage), rng,
      });
      const survivor = relentlessRage.success ? { ...combatant, hp: 1 } : withCombatantVitality(wounded, wounded);
      return { target: { ...survivor, relentlessRageAttempts: attempts + 1 }, relentlessRage };
    }
    return { target: wounded === combatant ? combatant : withCombatantVitality(wounded, wounded) };
  }
  const hp = Math.max(0, combatant.hp - Math.max(0, Math.floor(amount)));
  const down = monsterStats(combatant)?.regeneration && !combatant.conditions.includes("dead") ? "unconscious" : downCondition(combatant.kind);
  const conditions =
    hp === 0 && !combatant.conditions.includes(down)
      ? [...combatant.conditions, down]
      : combatant.conditions;
  return { target: { ...combatant, hp, conditions, ...(hp === 0 && combatant.kiStuns && { kiStuns: undefined }) } };
}

export function killCombatant(target: Combatant): Combatant {
  target = revertWildShape(target);
  const dead = withCombatantVitality(target, { ...target, hp: 0, life: { status: "dead" } });
  return {
    ...dead,
    life: target.kind === "pc" ? dead.life : undefined,
    concentration: undefined,
    temporaryHp: undefined,
    turnedUndead: undefined,
    kiStuns: undefined,
  };
}

export function heal(combatant: Combatant, amount: number): Combatant {
  if (healingBlocked(combatant)) return combatant;
  if (combatant.kind === "pc") {
    const healed = healHero(combatant, amount);
    return healed === combatant ? combatant : withCombatantVitality(combatant, healed);
  }
  const hp = Math.min(
    combatant.maxHp,
    combatant.hp + Math.max(0, Math.floor(amount)),
  );
  const conditions =
    hp > 0
      ? combatant.conditions.filter(
          (condition) => condition !== "unconscious" && condition !== "dead",
        )
      : combatant.conditions;
  return { ...combatant, hp, conditions };
}
