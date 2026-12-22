import { tool } from "ai";
import { storyOpponents } from "./story-roster";
import { DEFAULT_CAMPAIGN_DIFFICULTY } from "@dnd/shared";
import { z } from "zod";
import { decisionStorySchema, expandEvidence, storyUpdateSchema, type StoryUpdate } from "./story-memory";
import { decisionKey } from "./story-state";
import type { EmpoweredSpellPrompt } from "./empowered-spell";
import { combatantReadiness, MinorIllusionInputSchema } from "@dnd/shared";
import {
  characterSupplies,
  ABILITIES,
  ArcaneEyeMoveSchema,
  ArcaneLockPasswordSchema,
  MagicMouthTriggerSchema,
  AreaPlacementSchema,
   ReadiedSpellKeySchema,
   ReadiedMetamagicSchema,
  RepellingBeamsSchema,
  SustainedSpellInputSchema,
  SustainedSpellKeySchema,
  EnvironmentActionSchema,
  type EnvironmentAction,
  SceneMagicActionSchema,
  type SceneMagicAction,
  PlanarActionSchema,
  type PlanarAction,
  RecoveryActionSchema,
  type RecoveryAction,
  InfluenceActionSchema,
  TreeStrideStepSchema,
  WindWalkFormSchema,
  ABILITY_LABELS,
  CHARACTER_GENDERS,
  BlindnessDeafnessChoiceSchema,
  ControlCastSchema,
  SummonCastSchema,
  SummonJournalActionSchema,
  SummonOrderSchema,
  type SummonJournalAction,
  RestorableConditionSchema,
  DamageTypeSchema,
  EnergyDamageTypeSchema,
  ExplorationSpellCastSchema,
  type ExplorationSpellCast,
  EncounterPresetSchema,
  EncounterSurpriseSchema,
  RecurringGhostKeySchema,
  CombatApproachesSchema,
  MAX_HEALING_TARGETS,
  HealingAllocationsSchema,
  GreaterRestorationChoiceSchema,
  RevivalDetailsSchema,
  SpellAreaSchema,
  SizeChangeSchema,
  AmbushSideSchema,
  PartyScenesSchema,
  RequestDecisionSchema,
  MetamagicSchema,
  SpellAttackSequenceKeySchema,
  type Metamagic,
  RangerTerrainSchema,
  type Ability,
  type Campaign,
  type CampaignDifficulty,
  type CampaignPlan,
  type Character,
  type Combatant,
  type CombatState,
  type GhostPossessionImmunity,
  type CombatTurn,
  type MonkStrike,
  type OpenHandTechnique,
  type DamageType,
  type RestorableCondition,
  type PartyScenes,
  type Player,
  type ReadyPreparation,
  type RequestDecisionInput,
} from "@dnd/shared";
import {
  BESTIARY,
  hasSavingThrowProficiency,
  MAX_ENCOUNTER_GROUPS,
  MAX_ENCOUNTER_MONSTERS,
  MAX_MONSTERS_PER_GROUP,
  MONSTER_KEYS,
  SPELLS,
  SPELL_KEYS,
  advanceTurn,
  applyTimedEffect,
  automaticallyFailsCombatSave,
  awardXp,
  balanceEncounter,
  createMonsterCombatant,
  monsterStartingZone,
  monsterParryBonus,
  awaitingInitiative,
  currentCombatant,
  damageHero,
  damageForSavingThrow,
  useLegendaryResistance,
  dancingLightsBlocker,
  EXPLORATION_CANTRIP_EFFECTS,
  type ExplorationCantripEffect,
  type Spell,
  type Roll,
  blessedHealerBonus,
  discipleOfLifeBonus,
  hasLifeDomain,
  healingRollAmount,
  lifeDivineStrikeDice,
  isHunter,
  hunterTactics,
  huntersPrey,
  hordeBreakerTargets,
  resolveAllocatedHealing,
  dispelCreature,
  dispelArea,
  resolveSpiritualWeapon,
  reviveCreature,
  SCENE_MAGIC_SPELLS,
  spellAreaOrigins,
  killCombatant,
  describeDeathSave,
  describeDamageEffects,
  describeAmbush,
  syncHeroVitality,
  removeAid,
   endRage, relieveExhaustion, spendFrenzyAttack, spendWildShapePounce, wildShapePounceVictim,
  describeAcidArrow,
  formatModifier,
  heal,
  healHero,
  heroDifficultyClass,
  isDying,
  lifeAtZero,
  isMonsterKey,
  characterSpells,
  characterWeapon,
  wildShapeAttack,
  beastMultiattackStrike,
  dropPactWeapon,
  throwableWeapon,
  netCanRestrain,
  spendAmmunition,
  encumbrancePenalty,
  loadDisadvantage,
  canDualWield,
  weaponCriticalThreshold,
  rollAttackDamage,
  canUseMartialArts,
  shillelaghWeapon,
  consumeAttackAdvantages,
  consumeTrueStrike,
  healingBlocked,
  clearMockery,
  clearCombatConditions,
  combatConditions,
  grantTemporaryHp,
  darkOnesBlessing,
  bookRituals,
  atWillInvocationSpells,
   hasEyesOfTheRuneKeeper,
   hasGazeOfTwoMinds,
  hasThiefOfFiveFates,
  canCastInForm,
  isUndeadOrConstruct,
  monsterStats,
   mountedSteed,
   shareableSteedWard,
  canTakeCombatAction,
  canSeeCombatant,
  canTargetCombatant,
  combatArmorClass,
  combatAttackMode,
  conditionCriticalOnHit,
  dashTurn,
  combatOutcome,
  combatSaveMode,
  combatTurn,
  encounterCoverBonus,
  encounterEffectDistance,
  underwaterDisadvantage, weaponDistanceLimit,
  encounterLayout,
  missionBrief,
  encounterBudget,
  parseDice,
  pendingCombatReaction,
  attackHits,
  rollD20,
  rollDice,
  rollExpression,
  randomId,
  randomEncounter,
  rangedAttackThreatened,
  resolveCombatDamage,
  resolveHarm,
  huntersMarkRounds,
  sizeChangedWeaponDamage,
  revealCombatant,
  resolveRolledAttack,
  resolvePlayerBurst, directDamageSpell, resolveDirectPlayerSave, checkGroupFocus, heroDamageHits,
  resolveBattlefieldSpell,
  resolveSustainedSpell,
  clearContactMadness,
  retaliateFireShield,
  windWallDeflects,
  resolveConditionSpell,
  hasVerbalComponent,
  hasLowIntelligence,
  isSilenced,
  resolveSpellTeleport,
  resolveSpellGroup,
  reconcileSpellConditions,
  updateHiding,
  describeConditionSave,
  areaUpcastDamageTypes,
  resolveAmbush,
  offerDeathSaveInspiration, resolveCombatDeathSave,
  savingThrowModifier,
  skillCheckModifier,
  canUseMetamagic,
  readyMetamagicSpell,
  canEmpowerSpell,
  canUseExplorationMetamagic,
  distantExplorationRange,
  distantExplorationTargetError,
  attackCantripHit,
  spellUsesAttackSequence,
  mageArmorClass,
  metamagicCost,
  carefulSpellLimit,
  canLocateCombatant,
  spellAreaTargets,
  extendedRounds,
  isSubtleCastingUnnoticeable,
  METAMAGIC,
  favorsTerrain,
  naturalExplorerTravel,
  dangerSenseAdvantage,
  rageDamage,
  brutalCriticalDice,
  auraOfProtectionBonus,
  hasAuraOfCourage, hasAuraOfDevotion, hasMindlessRage, isDevotion,
  hasImprovedDivineSmite,
  protectionAuraFor,
  mysticArcanumStatus,
  spendMysticArcanum,
  hasHalflingLuck,
  lineageSaveAdvantage,
  lineageResists,
  damageSaveMode,
  heightenedSave,
  resolveHpPoolSpell,
  combatSavingThrow,
  applySpellCondition,
  breakInvisibility,
  spellRollModifier,
  CLASS_PRESETS,
  abilityModifier,
  characterTraining,
  isConcentratingOn,
  sneakAttackDice,
  divineSmiteDice,
  divineSmiteSlots,
  sortByInitiative,
  scoreEncounter,
  spellAttackBonus,
  spellDamageExpression,
  maxSpellLevelFor,
  spellDamageRoll,
  spellHealingRoll,
  spellSaveDC,
  spellTargetCount,
  spellTemporaryHpExpression,
  spellRangeFeet,
  spellForCaster,
  sculptSpellLimit,
  spellUsesZones,
  spellcastingModifier,
  spendSpellSlot,
  stabilizeHero,
  withCombatantVitality,
  validateEncounterSurprise,
  validRecurringGhosts,
  spendCombatAction,
  spendWeaponAttack,
  spendVolleyShot,
  spendWhirlwindStrike,
  spendKi,
  explorationJumpLimits,
  supportsCombatSpell,
   kiRemaining, hasMissileCatchingHand, heroThrownProjectile, missileTargets,
  stunningStrikeDC,
  resolveStunningStrike,
  isOpenHand, openHandPushes, resolveOpenHand,
  recoverOnInitiative,
  restoreSpellSlots,
  recoverLongRestSupplies,
  startCombat,
  tryStabilize,
  type MonsterKey,
  type DamageEffects,
  type Rng,
  type SpellKey,
} from "@dnd/rules-engine";

/* ------------------------------------------------------------------ */
/* Shared context                                                      */
/* ------------------------------------------------------------------ */

import { prepareCombatTravel } from "./combat-travel";
import type { resolveExplorationCast, resolveExplorationConcentration, resolveExplorationPrayer, resolveExplorationRevival, resolveThoughtProbe } from "./exploration-spells";
import type { activateSceneWard, SceneWardCommand } from "./construction-spells";
import type { activateTravelEffect, TravelEffectCommand } from "./travel-spells";
import type { InfluenceAction, resolveInfluenceAction } from "./influence-spells";
import type { resolveEnvironmentAction } from "./environment-spells";
import type { resolveSceneMagicAction } from "./scene-magic";
import { brandingHit, controlAllows, curseDamageDice, curseSpellDamage, diseaseAttackDisadvantage, needsControlChoice,
  resolveControlCast, resolvesControlCast, validateSpellGroupTargets } from "@dnd/rules-engine";
import { combatSummon, orderCombatSummons, partySide } from "@dnd/rules-engine";
import { breakSanctuary, defensiveCastConfirmation, globeBlocks, lifeShellBlocks, resolveDefensiveMagicUse, sanctuaryDefense, sphereAround, wildShapeStats } from "@dnd/rules-engine";
import { applyNaturalHold, attackKnockdown, attackPoison, canSwallow, chargeOnHit, explorationVitality, familiarTouchBlocker,
  resolveMountDisplacement, swallowTarget, touchSpellFamiliars } from "@dnd/rules-engine";
import { DefensiveMagicUseSchema } from "@dnd/shared";
import { BattlefieldMagicSchema } from "@dnd/shared";
import { FallingCreaturesSchema, FormSpellInputSchema, PrismaticLayerEvidenceSchema } from "@dnd/shared";
import { antimagicAt, formSpells, offerFeatherFall, prismaticBarrier, removePrismaticLayer, resolveFall, resolveFormSpell, wishCanDuplicate } from "@dnd/rules-engine";
import { defaultRng, prismaticSpray, resolveBattlefieldMagic, rollDie, settleStoppedTime, startTimeStop } from "@dnd/rules-engine";
import type { resolveSummonJournal } from "./summon-journal";
import type { resolvePlanarAction } from "./planar-spells";
import type { resolveRecoveryAction } from "./recovery-spells";
import type { HeroMissilesCast } from "@dnd/shared";
import { buildExplorationCheckTools, type ExplorationCheckRequests } from "./exploration-checks";
import { fail, ok } from "./tool-result";
import { canReact, counterspellSlots, magicMissileProtection, offerAttackReaction, offerCounterspellPrompt,
   offerMissileShield, resolveSpellRays, validRepellingBeams, type D20Result } from "@dnd/rules-engine";
import { combatDamageOffer, heroAttackReaction } from "./combat-reactions";

type ExplorationConcentration = NonNullable<ReturnType<typeof resolveExplorationConcentration>>["result"];

export interface ToolContext {
  readonly campaign: Campaign;
  readonly players: Player[];
  readonly party: Character[];
  readonly actor: Player;
  /** The character taking this turn, if any. */
  readonly actingCharacter: Character | null;
  readonly combat: CombatState | null;
  readonly difficulty?: CampaignDifficulty;
  readonly rng?: Rng;
   castExplorationSpell?(caster: Character, spell: Spell, cast: ExplorationSpellCast, slotLevel?: number, rng?: Rng,
     metamagic?: Metamagic): ReturnType<typeof resolveExplorationCast>;
  validateExplorationFamiliar?(caster: Character, spell: Spell, delivery: NonNullable<ExplorationSpellCast["familiarDelivery"]>): string | undefined;
  grantExplorationInspiration?(bardId: string, targetId: string): { ok: true; sides: number } | { ok: false; error: string };
  heroWards?(): NonNullable<Parameters<typeof startCombat>[0]["heroWards"]>;
  stealthWardBonus?(hero: Character): number;
  glibness?(hero: Character): boolean;
  influenceAction?(action: InfluenceAction, caster?: Character, rng?: Rng): ReturnType<typeof resolveInfluenceAction>;
  environmentAction?(action: EnvironmentAction, caster?: Character, rng?: Rng): ReturnType<typeof resolveEnvironmentAction>;
  sceneMagicAction?(action: SceneMagicAction, caster?: Character, rng?: Rng): ReturnType<typeof resolveSceneMagicAction>;
  summonJournalAction?(action: SummonJournalAction, caster?: Character): ReturnType<typeof resolveSummonJournal>;
  deploySummons?(combat: CombatState): CombatState;
  unavailableForInitiative?(heroId: string): boolean;
  planarAction?(action: PlanarAction, caster?: Character, rng?: Rng): ReturnType<typeof resolvePlanarAction>;
  activeNightmares?(): { id: string; heroId: string }[];
  campaignMinute?(): number;
  ghostPossessionImmunities?(): readonly GhostPossessionImmunity[] | undefined;
  hasExplorationJump?(heroId: string): boolean;
  finishLongRest?(heroes: Character[]): string | undefined;
  recoveryAction?(action: RecoveryAction, caster?: Character, rng?: Rng): ReturnType<typeof resolveRecoveryAction>;
  enhancement?(hero: Character, ability: Ability): boolean | undefined;
  absorbEndurance?(hero: Character, damage: number): number;
  activateTravelEffect?(caster: Character,
    action: Omit<Extract<TravelEffectCommand, { kind: "tree-stride-step" }>, "revision"> |
      Omit<Extract<TravelEffectCommand, { kind: "wind-walk-form" }>, "revision">): ReturnType<typeof activateTravelEffect>;
  moveArcaneEye?(caster: Character, movement: z.infer<typeof ArcaneEyeMoveSchema>): { ok: true; log: string } | { ok: false; error: string };
  probeThoughts?(caster: Character, effectId: string, wisdomSaveModifier: number, rng?: Rng): ReturnType<typeof resolveThoughtProbe>;
  activateSceneWard?(action: Omit<Extract<SceneWardCommand, { kind: "trigger-magic-mouth" }>, "revision"> |
    Omit<Extract<SceneWardCommand, { kind: "speak-arcane-lock-password" }>, "revision">): ReturnType<typeof activateSceneWard>;
  castExplorationPrayer?(caster: Character, targetIds: string[], slotLevel: number, rng?: Rng): ReturnType<typeof resolveExplorationPrayer>;
  castExplorationRevival?(caster: Character, targetId: string, spell: Spell, slotLevel: number,
    details: z.infer<typeof RevivalDetailsSchema>): ReturnType<typeof resolveExplorationRevival>;
   saveExplorationDamage?(wounded: Character, damage: number, before: Character): ExplorationConcentration | undefined;
  saveCombat(combat: CombatState | null, initiativeRecoveries?: Character[]): void;
  saveCharacter(character: Character): void;
  appendSummary(fact: string): void;
}

/* ------------------------------------------------------------------ */
/* Tool result helpers                                                 */
/* ------------------------------------------------------------------ */

function describeBlessedHealer(name: string, hp: number): string {
  return hp > 0 ? ` ${name} regains ${hp} HP from Blessed Healer.` : "";
}

/** A synchronous resolver shared by the API and the model's async tool adapter. */
function combatTool<Schema extends z.ZodTypeAny>(config: {
  description: string;
  inputSchema: Schema;
  resolve: (input: z.infer<Schema>) => ReturnType<typeof ok> | ReturnType<typeof fail>;
}) {
  const { resolve, ...definition } = config;
  return {
    ...tool({
      ...definition,
      execute: async (input: z.infer<Schema>) => resolve(input),
    }),
    resolve,
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MonsterKeySchema = z.enum(
  MONSTER_KEYS as [MonsterKey, ...MonsterKey[]],
);
const CombatMonsterSchema = z.object({
  kind: MonsterKeySchema,
  count: z.number().int().min(1),
  ghostKey: RecurringGhostKeySchema.optional()
    .describe("Private stable identity for one established recurring ghost. Reuse its key only for that same individual."),
  name: z.string().trim().min(1).max(80).optional()
    .describe("Public name used in the story if it differs from the stat block, e.g. Soot Monster for a zombie stat block."),
});
const EncounterMonstersSchema = z.array(CombatMonsterSchema.extend({
  count: CombatMonsterSchema.shape.count.max(MAX_MONSTERS_PER_GROUP),
})).min(1).max(MAX_ENCOUNTER_GROUPS);
const AbilityEnum = z.enum([...ABILITIES] as [Ability, ...Ability[]]);
const SpellKeySchema = z.enum([...SPELL_KEYS] as [SpellKey, ...SpellKey[]]);
const ExplorationCantripSchema = z.object({
  effect: z.enum(Object.keys(EXPLORATION_CANTRIP_EFFECTS) as [ExplorationCantripEffect, ...ExplorationCantripEffect[]]),
  detail: z.string().trim().min(1).max(160).describe("The specific object or effect in the established scene."),
   distantFeet: ExplorationSpellCastSchema.shape.distantFeet,
   carriedPounds: z.number().nonnegative().optional()
    .describe("Required for Mage Hand: total weight in pounds the hand would carry, or 0 if it carries nothing."),
   breakInches: z.number().positive().optional()
     .describe("Required for Mending: the longest dimension of the single break or tear, in inches."),
  familiarDelivery: ExplorationSpellCastSchema.shape.familiarDelivery,
});

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

export function buildTools(
  ctx: ToolContext,
  stageDecision?: (input: RequestDecisionInput, sceneHandoff?: string, story?: StoryUpdate) => string | null,
  resolvingPartyDecision = false,
  options?: ExplorationCheckRequests & {
    combatParty?: () => Character[];
    partyScenes?: () => PartyScenes | undefined;
    manualInitiative?: boolean;
    preparedRosters?: readonly (readonly string[])[];
    storyEncounter?: (rosterKey: string) => number | undefined;
    storyPosition?: (key:string, finale:boolean) => {layout?:z.infer<typeof EncounterPresetSchema>; cover:boolean; opponentLabel?:string};
    climaxRosters?: readonly (readonly string[])[];
    climaxEncounter?: CampaignPlan["encounters"][number];
    afterBattle?:boolean;
    climaxBlocked?: string;
    storyMemory?: boolean;
    outgoingProse?: () => string;
    evidenceActors?: { name: string; text: string }[];
    stagePuzzle?: (puzzle: NonNullable<StoryUpdate["puzzle"]>, leadIn: string) => string | null;
    redirectDisruptiveActions?: boolean;
    freePlayCasterIds?: readonly string[];
    stageScenes?: (scenes: PartyScenes) => string | null;
      weaponAttack?: { reckless?: boolean; opportunity?: boolean; interactive?: boolean; damageId?: string; smiteSlot?: number; offhand?: true; thrown?: true; frenzy?: true; pounce?: true; volleyZoneId?: string; whirlwind?: true; hordeBreaker?: true;
        naturalAttack?: import("@dnd/shared").NaturalAttack;
       stunningStrike?: true; monkStrike?: MonkStrike; readied?: true; retaliation?: true; giantKiller?: true; missile?: ReturnType<typeof characterWeapon>;
      openHand?: OpenHandTechnique; quiveringPalm?: true;
      inspiration?: { id: string; spend: boolean } };
    spellAttack?: { interactive: boolean; damageId?: string; inspiredRoll?: D20Result };
     defendedAttack?: { attack: D20Result; uncannyDodge: boolean; deflect?: Character };
     readiedWeaponRoll?: { attack: D20Result; spend: boolean };
     empoweredDamage?: { roll: Roll; spent: boolean; group?: EmpoweredSpellPrompt["group"] };
    missileCast?: HeroMissilesCast;
    counteredCast?: "continue" | "interrupted";
    readySpell?: ReadyPreparation;
    releasedSpell?: true;
  },
) {
  const preparedRosters = new Set(options?.preparedRosters?.map((keys) => [...keys].sort().join(",")));
  const climaxRosters = new Set(options?.climaxRosters?.map((keys) => [...keys].sort().join(",")));
  let revisingFinale = false;
  const primevalUsers = new Set<string>();
  const jumpingHeroes = new Set<string>();
  const findCombatant = (id: string) =>
    ctx.combat?.combatants.find((combatant) => combatant.id === id && !combatant.withdrawn) ?? null;

  const findCharacter = (id: string) =>
    ctx.party.find((character) => character.id === id) ?? null;
  const offerDefense = (defender: Combatant) => heroAttackReaction(defender, findCharacter(defender.id));
  const offerDamage = combatDamageOffer(findCharacter);
  const sceneHeroes = () => (options?.combatParty?.() ?? ctx.party)
    .map((character) => findCharacter(character.id) ?? character);

  const checkCharacter = (characterId?: string) => {
    if (!characterId) return ctx.actingCharacter;
    return resolvingPartyDecision && !ctx.combat?.active ? findCharacter(characterId) : null;
  };
  const { request_skill_check, ...explorationChecks } = buildExplorationCheckTools(
    ctx, { checkCharacter, findCombatant, resolvingPartyDecision }, options,
  );

  /** Saving throw modifier for any combatant, hero or monster. */
  const saveModifierFor = (combatant: Combatant, ability: Ability): number => {
    if (combatant.kind === "pc") {
      const character = findCharacter(combatant.id);
      return character ? savingThrowModifier(character, ability, combatant) : 0;
    }
    if ((ability === "int" || ability === "cha") && combatConditions(combatant).includes("feebleminded")) return -5;
    if (combatant.monsterKind && isMonsterKey(combatant.monsterKind)) {
      const saves: Partial<Record<Ability, number>> =
        BESTIARY[combatant.monsterKind].saves ?? {};
      return saves[ability] ?? 0;
    }
    return 0;
  };

  interface TargetState extends DamageEffects {
    explorationConcentration?: ExplorationConcentration;
    name: string;
    hp: number;
    maxHp: number;
    downed: boolean;
    damage?: number;
    life?: Character["life"];
    disintegrated?: boolean;
  }

  /** Applies damage to a combatant in combat, or a hero outside it. */
  const applyTargetDamage = (
    targetId: string, amount: number, critical = false, damageType?: DamageType,
     impact?: { afterDamage?: (target: Combatant) => Combatant; disintegrates?: boolean; harm?: boolean; spellSourceId?: string; uncannyDodge?: boolean; deferFocus?: boolean },
  ): TargetState | null => {
    const combat = ctx.combat;
    if (combat?.active) {
      const target = findCombatant(targetId);
      if (!target || combatConditions(target).includes("banished")) return null;
      if (pendingCombatReaction(combat) ||
        (combat.turn?.pendingAttack && combat.turn.pendingAttack.id !== options?.spellAttack?.damageId)) return null;
      const { target: damaged, ...effects } = impact?.harm === undefined
         ? resolveCombatDamage(target, amount, critical, ctx.rng, damageType, combat, undefined,
            amount > 0 && impact?.spellSourceId ? curseSpellDamage(target, impact.spellSourceId, critical, ctx.rng ?? Math.random) : undefined,
            false, impact?.uncannyDodge, impact?.deferFocus ? "defer" : undefined)
        : resolveHarm(combat, target, amount, impact.harm, ctx.rng);
      const disintegrated = Boolean(impact?.disintegrates && target.hp > 0 && damaged.hp === 0);
      const wounded = disintegrated ? killCombatant(damaged) : impact?.afterDamage?.(damaged) ?? damaged;
      ctx.saveCombat({
        ...combat,
        combatants: combat.combatants.map((combatant) =>
          combatant.id === wounded.id ? wounded : combatant,
        ),
      });
      return {
        name: wounded.name,
        hp: wounded.hp,
        maxHp: wounded.maxHp,
        downed: wounded.hp === 0,
        ...effects,
        ...(disintegrated && { disintegrated }),
        life: wounded.life,
      };
    }
    const character = findCharacter(targetId);
    if (!character) return null;
      const immune = (damageType === "poison" && character.className === "monk" && character.level >= 10) ||
        (damageType === "psychic" || damageType === "poison") && ctx.heroWards?.().some(({ heroId, spell }) =>
        heroId === targetId && (damageType === "psychic" ? spell === "mind_blank" : spell === "heroes_feast"));
      const resisted = damageType && (lineageResists(character.lineage, damageType) || character.supplies?.fiendResistance === damageType);
      const damage = immune ? 0 : resisted ? Math.floor(amount / 2) : amount;
      const absorbed = character.hp > 0 ? ctx.absorbEndurance?.(character, damage) ?? 0 : 0;
      let wounded = damageHero(character, damage - absorbed, critical);
    const disintegrated = Boolean(impact?.disintegrates && character.hp > 0 && wounded.hp === 0);
    if (disintegrated) wounded = { ...wounded, life: { status: "dead" } };
   const explorationConcentration = ctx.saveExplorationDamage?.(wounded, damage, character);
    if (!ctx.saveExplorationDamage) ctx.saveCharacter(wounded);
     return { name: wounded.name, ...explorationVitality(wounded), downed: wounded.hp === 0,
         life: wounded.life, damage: damage - absorbed, ...(absorbed && { absorbed }), explorationConcentration, ...(disintegrated && { disintegrated }),
        ...(!character.supplies?.wildShapeRelentlessSpent && wounded.supplies?.wildShapeRelentlessSpent && { relentless: true }),
        ...(!character.supplies?.relentlessEnduranceSpent && wounded.supplies?.relentlessEnduranceSpent && { relentlessEndurance: true }) };
  };

  /** Restores hit points to a combatant in combat, or a hero outside it. */
  const healTarget = (targetId: string, amount: number | Roll, conditions: readonly RestorableCondition[] = [], bonus = 0):
    (TargetState & { cleared?: RestorableCondition[]; blocked?: string }) | null => {
    const combat = ctx.combat;
    if (combat?.active) {
      const target = findCombatant(targetId);
      if (!target || (target.kind === "pc" ? lifeAtZero(target)?.status === "dead" : target.hp <= 0)) return null;
      const points = typeof amount === "number" ? amount : healingRollAmount(amount, target);
      const { actor: restored, cleared } = clearCombatConditions(heal(target, points + bonus), conditions);
      ctx.saveCombat({
        ...combat,
        combatants: combat.combatants.map((combatant) =>
          combatant.id === restored.id ? restored : combatant,
        ),
      });
      return {
        name: restored.name,
        hp: restored.hp,
        maxHp: restored.maxHp,
        downed: restored.hp === 0,
        life: restored.life,
        cleared,
        blocked: monsterStats(target)?.swarm ? "but a swarm cannot regain HP"
          : healingBlocked(target) ? "but Chill Touch prevents HP recovery" : undefined,
      };
    }
    const character = findCharacter(targetId);
    if (!character || lifeAtZero(character)?.status === "dead") return null;
    const restored = healHero(character, (typeof amount === "number" ? amount : amount.total) + bonus);
    ctx.saveCharacter(restored);
     return { name: restored.name, ...explorationVitality(restored), downed: restored.hp === 0, life: restored.life };
  };

  /** Armour class for whichever record the target id belongs to. */
  const targetAc = (targetId: string): number | null => {
    if (ctx.combat?.active) {
      return findCombatant(targetId)?.ac ?? null;
    }
     const hero = findCharacter(targetId);
     return hero ? explorationVitality(hero).ac : null;
  };

  /** Saving throw modifier for a target that may be a hero or a monster. */
  const targetSaveModifier = (targetId: string, ability: Ability): number => {
    const combatant = findCombatant(targetId);
    if (combatant) return saveModifierFor(combatant, ability);
    const character = findCharacter(targetId);
     return character ? savingThrowModifier(character, ability, { wildShape: character.supplies?.carriedWildShape }) : 0;
  };

  /** Human-readable list of a combatant's or hero's ids for error messages. */
  const validTargetIds = (): string => {
    if (ctx.combat?.active) {
      return ctx.combat.combatants
          .filter((combatant) => !combatant.withdrawn &&
            (combatant.hp > 0 || (combatant.kind === "pc" && lifeAtZero(combatant)?.status !== "dead")))
        .map((combatant) => `${combatant.id} (${combatant.name})`)
        .join(", ");
    }
    return ctx.party
      .map((character) => `${character.id} (${character.name})`)
      .join(", ");
  };

  return {
    inspire_in_exploration: tool({
      description: "Give a Bardic Inspiration die for a declared exploration action. Confirm the recipient can hear the bard and is within 60 feet before calling.",
      inputSchema: z.object({
        casterId: z.string().optional().describe("The bard who declared the action, if resolving a party turn."),
        targetId: z.string().min(1),
        distanceFeet: z.number().min(0).max(60),
        canHear: z.literal(true),
      }),
      execute: async ({ casterId, targetId, distanceFeet, canHear }) => {
        const bard = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        if (!bard || ctx.combat?.active || !ctx.grantExplorationInspiration ||
          (options?.freePlayCasterIds && !options.freePlayCasterIds.includes(bard.id)) ||
          !canHear || distanceFeet < 0 || distanceFeet > 60) return fail("Choose the bard and confirm an ally who can hear them within 60 feet.");
        const result = ctx.grantExplorationInspiration(bard.id, targetId);
        return result.ok ? ok(`${bard.name} gives ${findCharacter(targetId)?.name ?? "their ally"} a d${result.sides} Bardic Inspiration die for up to 10 minutes.`,
          { targetId, sides: result.sides }) : fail(result.error);
      },
    }),
    ...(request_skill_check && { request_skill_check }),
    ...(options && { set_party_scenes: tool({
      description: "Record the complete roster of separate locations after heroes actually split or regroup. Use player seat IDs. Pass an empty list when the party comes back together.",
      inputSchema: z.object({ scenes: PartyScenesSchema }),
      execute: async ({ scenes }) => {
        if (ctx.combat?.active) return fail("Finish combat before changing exploration scenes.");
        const error = options.stageScenes?.(scenes);
        return error ? fail(error) : ok("Party scenes recorded.");
      },
    }) }),
    ask_player: tool({
      description: "After resolving a free-play action, ask a scene-specific question. Aim for four concrete actions in open exploration, including optional local curiosities. Ground the question in what all recipients know. Use suggestionAudiences for options only some recipients can take, including accepting a personal reward, recounting an experience or acting on a clue they haven't shared. Separate shared offers from personal gifts. Each hero decides only their own actions. Plan each suggestion's skill check or no-roll outcome. Target one seat or group in the same scene, then wait.",
      inputSchema: RequestDecisionSchema.omit({ timeLimitSeconds: true }).extend({
        story: (options?.outgoingProse ? decisionStorySchema : storyUpdateSchema).optional(),
        suggestionChecks: RequestDecisionSchema.shape.suggestionChecks.unwrap(),
        sceneHandoff: z.string().trim().min(1).max(600).optional()
          .describe("Only for a scheduled cut: repeat the exact incoming scene location here. The server narrates the transition."),
      }),
      execute: async ({ sceneHandoff, story, ...input }) => {
        if (ctx.combat?.active) return fail("Directed decisions are only available in free play.");
        if (!stageDecision) return fail("No decision can be opened right now.");
        if (!decisionKey(input.question)) {
          return fail("Name the person, obstacle, or choice these heroes are responding to in the question.");
        }
        if (!input.suggestions.length) return fail("Offer at least one concrete action grounded in what these heroes know and can do now.");
        if (input.suggestionChecks.length !== input.suggestions.length) return fail("Provide one suggestionChecks entry per suggestion.");
        let citationError: string | undefined;
        const note = options?.storyMemory && story ? expandEvidence(story, options.outgoingProse?.() ?? "", options.evidenceActors,
          reason => { citationError = reason; }) : undefined;
        if (options?.storyMemory && story && !note) return fail(citationError ?? "Use verbatim evidence.");
        const error = stageDecision(input, sceneHandoff, note);
        return error ? fail(error) : ok("The table will wait for the requested answers.");
      },
    }),
    roll_dice: tool({
      description:
        "Roll dice for an outcome not covered by another tool, such as whether a random event occurs, weather, or environmental damage. Returns the individual dice and total.",
      inputSchema: z.object({
        expression: z.string().describe('Dice expression such as "2d6+3" or "1d20".'),
        reason: z.string().describe("What the roll is for, in one short phrase."),
      }),
      execute: async ({ expression, reason }) => {
        try {
          const roll = rollExpression(expression);
          return ok(
            `${reason}: ${roll.expression} = ${roll.total} [rolled ${roll.rolls.join(", ")}${roll.modifier ? `${formatModifier(roll.modifier)}` : ""}]`,
            { roll },
          );
        } catch (error) {
          return fail(message(error));
        }
      },
    }),

    ...explorationChecks,

     eyes_of_the_rune_keeper: tool({
       description: "Resolve a warlock's declared reading of visible writing in any language. Pass only the public description of the text's location. " +
         "Confirm the writing is present and legible, then narrate its established literal meaning. The invocation does not decipher ciphers or reveal hidden text.",
       inputSchema: z.object({
         characterId: z.string().optional(),
         writing: z.string().trim().min(1).max(160),
         visible: z.literal(true),
       }),
       execute: async ({ characterId, writing }) => {
         const hero = checkCharacter(characterId);
         if (!hero?.hp || hero.supplies?.contactMadness || ctx.combat?.active || !hasEyesOfTheRuneKeeper(hero) ||
           !sceneHeroes().some(({ id }) => id === hero.id)) return fail("Choose a conscious warlock in this scene who knows Eyes of the Rune Keeper.");
         return ok(`${hero.name} can read the literal writing on ${writing}, regardless of its language.`,
           { invocation: "eyes_of_the_rune_keeper", writing });
       },
     }),

      exploration_gaze: combatTool({
       description: "Resolve one narrated observation through a willing humanoid using Gaze of Two Minds. Confirm the subject and their consent in the scene, and confirm touch when starting the link. Narrate only what their senses actually perceive; the warlock cannot see or hear from their own position during this observation.",
       inputSchema: z.object({
         characterId: z.string().optional(), subject: z.string().trim().min(1).max(160),
         humanoid: z.literal(true), willing: z.literal(true), touching: z.literal(true), samePlane: z.literal(true),
       }),
       resolve: ({ characterId, subject }) => {
         const hero = checkCharacter(characterId);
         if (!hero?.hp || hero.supplies?.contactMadness || ctx.combat?.active || !hasGazeOfTwoMinds(hero) ||
             !sceneHeroes().some(entry => entry.id === hero.id) ||
             (options?.freePlayCasterIds && !options.freePlayCasterIds.includes(hero.id))) {
           return fail("Choose a conscious warlock in this scene who declared Gaze of Two Minds.");
         }
         return ok(`${hero.name} borrows ${subject}’s senses after touching them. Describe only the subject’s perceptions during this action.`,
           { invocation: "gaze_of_two_minds", subject });
       },
     }),

     secret_language: combatTool({
       description: "Resolve an established Druidic inscription or Thieves’ Cant sign or conversation. Never invent a sign or expose its contents to someone who does not know the language. Specify the clear speech duration when conveying Thieves’ Cant aloud.",
       inputSchema: z.object({
         characterId: z.string().optional(), language: z.enum(["Druidic", "Thieves’ Cant"]),
         mode: z.enum(["notice", "leave-sign", "speak"]), subject: z.string().trim().min(1).max(160),
         sceneConfirmed: z.literal(true), clearSpeechSeconds: z.number().int().min(1).max(3600).optional(),
       }),
       resolve: ({ characterId, language, mode, subject, clearSpeechSeconds }) => {
         const hero = checkCharacter(characterId);
         if (!hero?.hp || ctx.combat?.active || !sceneHeroes().some(entry => entry.id === hero.id)) {
           return fail("Choose a conscious hero in this scene outside initiative.");
         }
         const known = characterTraining(hero).languages.includes(language);
         if (mode === "speak") {
           if (!known || language !== "Thieves’ Cant" || !clearSpeechSeconds) return fail("Confirm a speaker trained in Cant and the ordinary speech duration.");
           const seconds = clearSpeechSeconds * 4;
           return ok(`${hero.name} conveys the coded message in ${seconds} seconds. Only listeners who know Thieves’ Cant understand it.`, { seconds });
         }
         if (mode === "leave-sign") return known ? ok(`${hero.name} leaves a hidden ${language} sign at ${subject}.`, { language, subject })
           : fail(`Leaving a sign requires ${language}.`);
         if (known) return ok(`${hero.name} notices and understands the established ${language} sign at ${subject}.`, { noticed: true, understood: true });
         if (language === "Thieves’ Cant") return ok(`${hero.name} cannot interpret the sign without Thieves’ Cant.`, { understood: false });
         const roll = rollD20(skillCheckModifier(hero, "perception"), "normal", ctx.rng);
         const noticed = roll.total >= 15;
         return ok(noticed ? `${hero.name} notices an inscription at ${subject}, but cannot decipher it.`
           : `${hero.name} does not notice the hidden inscription.`, { noticed, understood: false, roll, dc: 15 });
       },
     }),

      natural_explorer: tool({
      description: "Check Natural Explorer before adjudicating at least an hour of travel in one terrain. Applies to the acting ranger and their traveling group. Use the actual scene terrain.",
      inputSchema: z.object({
        characterId: z.string().optional(), terrain: RangerTerrainSchema,
        minutes: z.number().int().min(1).max(43200),
        alone: z.boolean().describe("True if the ranger is traveling alone, including no NPC companions."),
      }),
      execute: async ({ characterId, terrain, minutes, alone }) => {
        const hero = checkCharacter(characterId);
        if (!hero || ctx.combat?.active || !sceneHeroes().some(({ id }) => id === hero.id)) return fail("Choose a ranger traveling in this scene.");
        const benefits = naturalExplorerTravel(hero, terrain, minutes, alone);
        if (!benefits) return ok("Natural Explorer travel benefits do not apply to this leg.");
        return ok("Difficult terrain doesn’t slow the group, and they can’t get lost except by magic. The ranger stays alert while occupied, finds twice as much food when foraging, and learns the count, sizes and age of tracks while tracking." +
          (benefits.mayMoveStealthilyAtNormalPace ? " The ranger can travel stealthily at a normal pace while alone." : ""), { benefits });
      },
    }),

     exploration_jump: combatTool({
       description: "Resolve a hero's declared long or high jump during exploration. Check the actual distance, available consecutive feet on foot before takeoff, and clear, safe landing. Confirm the path only when the scene supports it. Pass step only if the monk explicitly declares Step of the Wind. If an obstacle or difficult terrain needs a separate check, adjudicate that before confirming.",
       inputSchema: z.object({
         characterId: z.string().optional(),
         kind: z.enum(["long", "high"]),
         feet: z.number().int().min(1).max(1000),
         runUpFeet: z.number().int().min(0).max(1000),
         landing: z.string().trim().min(1).max(160),
         pathConfirmed: z.literal(true),
         step: z.enum(["dash", "disengage"]).optional(),
       }),
       resolve: ({ characterId, kind, feet, runUpFeet, landing, step }) => {
         const hero = checkCharacter(characterId);
         if (!hero?.hp || hero.supplies?.contactMadness || hero.supplies?.permanentForm || ctx.combat?.active ||
           !sceneHeroes().some(({ id }) => id === hero.id) || jumpingHeroes.has(hero.id) ||
           (options?.freePlayCasterIds && !options.freePlayCasterIds.includes(hero.id))) {
           return fail("Resolve one exploration jump for the conscious hero who declared it in this scene.");
         }
         const monk = step ? spendKi(hero) : undefined;
         if (step && !monk) return fail("Step of the Wind requires a monk with 1 available ki point.");
         const jumpSpell = ctx.hasExplorationJump?.(hero.id) ?? false;
         const limits = explorationJumpLimits(hero, runUpFeet, jumpSpell, step);
         const maxFeet = Math.min(kind === "long" ? limits.longFeet : limits.highFeet, limits.movementFeet);
         if (feet > maxFeet) return fail(`That ${kind} jump can cover at most ${maxFeet} feet with this run-up and movement.`);
         if (monk) ctx.saveCharacter(monk);
         jumpingHeroes.add(hero.id);
         const features = [step && `Step of the Wind (${step}, 1 ki)`, limits.secondStory > 0 && "Second-Story Work",
           jumpSpell && "Jump"].filter(Boolean);
         return ok(`${hero.name} makes a ${feet}-foot ${kind} jump to ${landing}${features.length ? ` using ${features.join(" and ")}` : ""}.`,
           { kind, feet, runUpFeet, landing, maxFeet, limits, kiSpent: step ? 1 : 0, jumpSpell });
       },
     }),

     primeval_awareness: tool({
      description: "Resolve a ranger’s specifically requested Primeval Awareness. Determine which listed creature types are present within 1 mile (6 miles in the ranger's favored terrain), using established scene facts. Report only creature types, without numbers, identities, directions, or locations.",
      inputSchema: z.object({
        characterId: z.string().optional(),
        slotLevel: z.number().int().min(1).max(5),
        terrain: RangerTerrainSchema.optional(),
        presentTypes: z.array(z.enum(["aberration", "celestial", "dragon", "elemental", "fey", "fiend", "undead"])).max(7),
      }),
      execute: async ({ characterId, slotLevel, terrain, presentTypes }) => {
        const combat = ctx.combat?.active ? ctx.combat : null;
        const ranger = characterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(characterId);
        if (!ranger?.hp || ranger.className !== "ranger" || ranger.level < 3 || ranger.supplies?.contactMadness) {
          return fail("A conscious ranger of level 3 or higher must invoke Primeval Awareness.");
        }
        if (!combat && (primevalUsers.has(ranger.id) || (options?.freePlayCasterIds && !options.freePlayCasterIds.includes(ranger.id)))) {
          return fail("Resolve Primeval Awareness once for the ranger who declared it in this round.");
        }
        let nextCombat;
        if (combat) {
          const actor = currentCombatant(combat);
          if (actor?.id !== ranger.id || !canTakeCombatAction(actor) || !controlAllows(combat, "action") || pendingCombatReaction(combat)) {
            return fail("The ranger cannot take an action right now.");
          }
          const spent = spendCombatAction(combatTurn(combat));
          if (!spent.ok) return fail(spent.error);
          nextCombat = { ...combat, turn: { ...spent.turn, flurryReady: undefined } };
        }
        const spent = spendSpellSlot(ranger, slotLevel);
        if (!spent.ok) return fail(spent.error);
        ctx.saveCharacter(spent.character);
        if (nextCombat) ctx.saveCombat(nextCombat);
        primevalUsers.add(ranger.id);
        const rangeMiles = favorsTerrain(ranger, terrain) ? 6 : 1;
        const sensed = [...new Set(presentTypes)];
        const duration = `${slotLevel} ${slotLevel === 1 ? "minute" : "minutes"}`;
        return ok(`${ranger.name} uses Primeval Awareness for ${duration} within ${rangeMiles} ${rangeMiles === 1 ? "mile" : "miles"}. ` +
          (sensed.length ? `Sensed creature types: ${sensed.join(", ")}.` : "No detectable creature types are present."),
          { durationMinutes: slotLevel, rangeMiles, sensed });
      },
    }),

    saving_throw: tool({
      description:
        "Roll a d20 saving throw for the character taking this turn against a DC. Use when a trap, hazard, spell or monster effect calls for a save. Class save proficiency is applied automatically.",
      inputSchema: z.object({
        characterId: z.string().optional().describe("Only for a party decision: the character making the save."),
        ability: AbilityEnum.describe("The ability the save uses."),
        dc: z
          .number()
          .int()
          .min(1)
          .max(30)
          .describe("Difficulty class: 10 easy, 15 medium, 20 hard, 25 very hard."),
        reason: z.string().describe("What is forcing the save, in one short phrase."),
        advantage: z.boolean().optional().describe("True to roll with advantage."),
          againstPoison: z.boolean().optional().describe("True when a failure can inflict the poisoned condition."),
          magical: z.boolean().optional().describe("True against a spell or another magical effect."),
           againstCharm: z.boolean().optional().describe("True when resisting the charmed condition."),
           againstFear: z.boolean().optional().describe("True when resisting the frightened condition."),
           visibleEffect: z.boolean().optional().describe("True when the hero can see the effect forcing a Dexterity save (Danger Sense)."),
      }),
        execute: async ({ characterId, ability, dc: baseDc, reason, advantage, againstPoison, magical, againstCharm, againstFear, visibleEffect }) => {
        const character = checkCharacter(characterId);
        if (!character) {
          return fail(resolvingPartyDecision ? "Use a valid party character ID for the save." : "No eligible character for this save; use the acting character.");
        }

        const target = findCombatant(character.id);
         const wards = !ctx.combat?.active ? ctx.heroWards?.().filter(({ heroId }) => heroId === character.id) : undefined;
         const feast = Boolean(wards?.some(({ spell }) => spell === "heroes_feast") ||
           (!target?.antimagicSuppressed && target?.timedEffects?.some(({ spell }) => spell === "heroes_feast")));
         if ((againstFear || againstCharm) && target && hasMindlessRage(target)) {
           return ok(`${character.name} is protected by Mindless Rage.`, { save: null, success: true });
         }
         if (againstFear && (ctx.combat?.active ? target && hasAuraOfCourage(ctx.combat, target)
           : character.hp > 0 && character.className === "paladin" && character.level >= 10)) {
           return ok(`${character.name} is protected by Aura of Courage.`, { save: null, success: true });
         }
         if (againstFear && ctx.combat?.active && target?.heroism?.length && !target.antimagicSuppressed) {
           return ok(`${character.name} is protected by Heroism.`, { save: null, success: true });
         }
         if (feast && (againstPoison || againstFear)) return ok(`${character.name} is protected by Heroes' Feast.`, { save: null, success: true });
         if (againstPoison && (target ? target.purityOfBody : character.className === "monk" && character.level >= 10)) {
           return ok(`${character.name} is immune to poison through Purity of Body.`, { save: null, success: true });
         }
        if (againstCharm && (ctx.combat?.active ? target && hasAuraOfDevotion(ctx.combat, target)
          : character.hp > 0 && isDevotion(character, 7))) {
          return ok(`${character.name} is protected by Aura of Devotion.`, { save: null, success: true });
        }
        if (againstCharm && ((!target?.antimagicSuppressed && target?.timedEffects?.some(({ spell }) => spell === "mind_blank")) ||
          wards?.some(({ spell }) => spell === "mind_blank"))) {
          return ok(`${character.name} is immune to charm while protected by Mind Blank.`, { save: null, success: true });
        }
        const aura = ctx.combat?.active ? auraOfProtectionBonus(ctx.combat, target)
          : character.hp > 0 ? protectionAuraFor(character)?.bonus ?? 0 : 0;
         const modifier = savingThrowModifier(character, ability, target ?? { wildShape: character.supplies?.carriedWildShape }) + aura;
         const proficient = hasSavingThrowProficiency(character, ability);
        const dc = heroDifficultyClass(baseDc, ctx.difficulty);
        if (automaticallyFailsCombatSave(target, ability)) {
          return ok(`${character.name} automatically fails the ${ABILITY_LABELS[ability]} save for "${reason}" (DC ${dc}).`,
            { save: null, dc, success: false, modifier, proficient });
        }
         const dangerSense = visibleEffect && ability === "dex" && (target ? dangerSenseAdvantage(ctx.combat, target, ability)
           : character.className === "barbarian" && character.level >= 2 && character.hp > 0 && !character.supplies?.contactMadness);
         const bonus = Boolean(advantage || dangerSense || wards?.some(({ spell }) => spell === "foresight"));
         const favored = bonus || (ability === "wis" && feast) || (againstFear && hunterTactics(character) === "steel_will") ||
           lineageSaveAdvantage(character.lineage, ability, { magical, poison: againstPoison, charm: againstCharm, fear: againstFear });
          const burdened = (character.supplies?.exhaustion ?? 0) >= 3 ||
            (!character.supplies?.carriedWildShape && loadDisadvantage(encumbrancePenalty(character) === 20, ability));
         const mode = target
           ? combatSaveMode(target, ability, againstPoison ? "poison" : magical ? "spell" : undefined, false,
             againstCharm ? "charmed" : againstFear ? "frightened" : undefined, magical, bonus)
           : favored === burdened ? "normal" : favored ? "advantage" : "disadvantage";
        const save = combatSavingThrow(ctx.combat, target, {
          ability, modifier,
          dc,
           mode,
           lucky: hasHalflingLuck(character.lineage),
        });
        return ok(
           `${character.name} — ${ABILITY_LABELS[ability]} save for "${reason}": d20 ${save.natural}${formatModifier(save.modifier)} = ${save.total} vs DC ${dc} — ${save.success ? "SUCCESS" : "FAILURE"}${proficient ? " (proficient)" : ""}`,
           { save, modifier: save.modifier, proficient },
        );
      },
    }),

    assess_encounter: tool({
      description: "Optionally preview the XP and balanced roster for an unestablished fight. This does not resolve an attack or start combat.",
      inputSchema: z.object({ monsters: EncounterMonstersSchema }),
      execute: async ({ monsters }) => {
        const party = sceneHeroes();
        const budget = encounterBudget(party, ctx.difficulty);
        if (!budget.heroes) return fail("There are no conscious heroes in the current scene.");
        const proposed = scoreEncounter(budget, monsters);
        const balanced = balanceEncounter(party, monsters, ctx.difficulty);
        return ok(`Proposed encounter: ${proposed.difficulty} (${proposed.adjustedXp} adjusted XP). Target: ${budget.target} (${budget.minimum}–${budget.ceiling - 0.5} adjusted XP).`,
          { budget, proposed, balanced });
      },
    }),

    roll_random_encounter: tool({
      description: "Roll a level-appropriate random combat encounter for the current scene. Returns a roster without starting combat; players may still have a chance to avoid it.",
      inputSchema: z.object({
        monsterPool: z.array(MonsterKeySchema).min(1).max(MONSTER_KEYS.length).optional()
          .describe("Only monsters plausible in this location. Omit only if any bestiary creature could fit."),
      }),
      execute: async ({ monsterPool }) => {
        if (ctx.combat?.active) return fail("Combat is already active.");
        const encounter = randomEncounter(sceneHeroes(), ctx.difficulty, monsterPool);
        if (!encounter) return fail("No suitable roster for the conscious heroes in this scene. Try other plausible monsters or a noncombat event.");
        const roster = encounter.monsters.map(({ kind, count }) => `${count} × ${BESTIARY[kind].name}`).join(", ");
        return ok(`Random encounter: ${roster} (${encounter.score.difficulty}, ${encounter.score.adjustedXp} adjusted XP).`, encounter);
      },
    }),

    start_combat: tool({
      description:
        "Start combat and set up initiative. Write the opening scene in leadIn; it is shown before initiative. The table handles player rolls if enabled. Supply either monsters or a single reachable bystander. Set preparedRoster for a campaign blueprint fight whose numbers are still unrevealed, or fixedRoster for established opposition. Only call when no combat is active.",
      inputSchema: z.object({
        reason: z.string().describe("Why the fight starts, in one short phrase."),
        puzzle: storyUpdateSchema.shape.puzzle,
        leadIn: z.string().trim().min(1).max(800).optional()
          .describe("Write one or two vivid read-aloud paragraphs before initiative. Anchor the scene with a sensory detail, show a visible foe's behavior and what brings the threat to a head, and make the immediate stakes clear. Stop on the verge of action. Do not narrate hits, undeclared hero actions, or hidden threats."),
        monsters: z.array(CombatMonsterSchema).min(1).optional().describe(
          `Monster groups entering initiative. Fixed rosters allow up to ${MAX_ENCOUNTER_MONSTERS} monsters total. For balanced rosters, propose up to ${MAX_ENCOUNTER_GROUPS} groups of ${MAX_MONSTERS_PER_GROUP} each. Omit for a bystander.`,
        ),
        bystander: z.string().trim().min(1).max(80).optional()
          .describe("Public name or familiar description of one reachable noncombatant; capitalize the first letter. Omit monsters and layout."),
        fixedRoster: z.boolean().optional().describe("Keep the supplied combatants exactly, even if the encounter is Deadly. Use for established opposition."),
        preparedRoster: z.boolean().optional().describe("Review the campaign blueprint roster against the actual party, trimming unnamed copies if needed. Never use with fixedRoster or a bystander."),
        oneOffClimax: z.boolean().optional().describe("True only for the required one-off final battle, including fixed or revised rosters. False for earlier fights even with the same roster."),
         layout: EncounterPresetSchema.optional().describe("Optional positioned encounter layout."),
        approaches: CombatApproachesSchema.optional().describe(
          "For a split party, use exact scene names and estimate distance in feet along each usable route to the fight, including detours. Set aware true only if the heroes there could reasonably hear or see the fight or have already received a warning. Consider doors, walls, terrain, and the actual sound. Only alerted heroes get a travel choice each round.",
        ),
        surprise: EncounterSurpriseSchema.optional().describe(
          "Only for an established ambush: list surprised conscious hero IDs and zero-based surprised monster indices in the expanded fixed roster.",
        ),
        ambushBy: AmbushSideSchema.optional()
          .describe("Roll Stealth against passive Perception when this whole side is attempting an ambush. Omit manual surprise."),
      }),
      execute: async ({ reason, leadIn, puzzle, monsters, bystander, layout, fixedRoster, preparedRoster, oneOffClimax, surprise, ambushBy, approaches }) => {
        if (bystander ? monsters || layout : !monsters) {
          return fail("Choose either a single bystander without a layout or a monster roster.");
        }
        if ((preparedRoster && fixedRoster) || ((preparedRoster || oneOffClimax) && bystander)) return fail("A reviewed roster cannot also be fixed or contain a bystander.");
        if (bystander && options?.redirectDisruptiveActions) {
          return fail("The host has chosen to redirect attacks on bystanders. Leave the attempt unperformed and offer alternatives.");
        }
         const combatParty = sceneHeroes().filter(({ id }) => !ctx.unavailableForInitiative?.(id));
        if (combatParty.length === 0) {
          return fail(
            "No player characters exist yet. Ask the players to create their characters first.",
          );
        }
        if (!combatParty.some((character) => character.hp > 0)) {
          return fail("Every player character is down; combat cannot start.");
        }
        if (ctx.combat?.active) {
          return fail(
            "Combat is already active. Use spawn_monster to add enemies, or end_combat first.",
          );
        }

        // The blueprint lists individual creatures; the tool limits groups.
        // Preserve order and identities, and still validate the merged counts below.
        if (preparedRoster && monsters && monsters.length > MAX_ENCOUNTER_GROUPS) {
          const groups: typeof monsters = [];
          for (const monster of monsters) {
            const last = groups.at(-1);
            if (last?.kind === monster.kind && !last.name && !last.ghostKey && !monster.name && !monster.ghostKey)
              last.count += monster.count;
            else groups.push({ ...monster });
          }
          monsters = groups;
        }
        const roster = monsters ?? [{ kind: "bystander" as const, count: 1, name: bystander }];
        if (!validRecurringGhosts(roster)) return fail("Use each recurring ghost key once, on a group containing exactly one ghost.");
        const count = roster.reduce((total, group) => total + group.count, 0);
        if (fixedRoster && count > MAX_ENCOUNTER_MONSTERS) {
          return {
            ...fail(`Initiative supports at most ${MAX_ENCOUNTER_MONSTERS} monsters; ${count} were supplied. Keep the full opposition in the scene. Retry this turn with a fixed roster of only the foes who can engage now if there is an established reason the others cannot. Otherwise show the immediate threat and ask how the heroes respond before resolving any attacks.`),
            code: "encounter_replan",
          };
        }
        if (monsters && !fixedRoster && !EncounterMonstersSchema.safeParse(monsters).success) {
          return {
            ...fail(`For unestablished opposition, retry with at most ${MAX_ENCOUNTER_GROUPS} groups and ${MAX_MONSTERS_PER_GROUP} monsters per group. If the opponents are already established, use fixedRoster with the foes entering initiative.`),
            code: "encounter_replan",
          };
        }
        const budget = encounterBudget(combatParty, ctx.difficulty);
        const rosterKey = roster.flatMap(({ kind, count }) => Array<string>(count).fill(kind)).sort().join(",");
        const checkClimax = oneOffClimax ?? climaxRosters.has(rosterKey);
        if (checkClimax && !bystander && options?.climaxBlocked) return fail(options.climaxBlocked);
        const prepared = options?.storyPosition?.(rosterKey,checkClimax);
        const preset = prepared?.layout ?? layout ?? (prepared?.cover ? "close-quarters" : undefined);
        const position = preset ? encounterLayout(preset) : undefined;
        if (position && prepared?.cover) position.zones.find(z => z.id === position.partyStart)!.halfCover = true;
        if (oneOffClimax && !climaxRosters.has(rosterKey) && !(revisingFinale && !fixedRoster)) {
          return { ...fail("Use the prepared final encounter roster first. Only a requested rebalance can replace it."), code: "encounter_replan" };
        }
        const checkPrepared = !fixedRoster && !bystander && (checkClimax || preparedRoster || preparedRosters.has(rosterKey));
        const reviewed = checkPrepared
          ? (await import("./campaign-encounter-review")).reviewPreparedRoster(
              { party: combatParty, difficulty: ctx.difficulty, layout: position }, roster, checkClimax,
              oneOffClimax && climaxRosters.has(rosterKey) ? options?.climaxEncounter : undefined,options?.afterBattle,
            )
          : null;
        if (reviewed && ctx.combat?.active) return fail("Combat is already active.");
        if (reviewed && !reviewed.monsters) {
          if (checkClimax && climaxRosters.has(rosterKey)) revisingFinale = true;
          return {
            ...fail(reviewed.issue === "too-easy"
              ? `This finale is too easy for the current party (${reviewed.reason}). Choose a sturdier foe or modest supporting enemy that fits the scene, preserve any leverage the heroes earned, and retry with oneOffClimax: true.`
              : `This prepared roster is too risky or could not be verified for the current party (${reviewed.reason}). ` +
                "Keep the established threat in the story. For still-unseen opposition, choose weaker foes consistent with the scene or let the heroes earn an advantage before combat. Do not use fixedRoster to bypass this check."),
            code: "encounter_replan",
          };
        }
        const encounter = bystander || fixedRoster
          ? { monsters: roster, score: scoreEncounter(budget, roster) }
          : reviewed?.monsters ? { monsters: reviewed.monsters, score: scoreEncounter(budget, reviewed.monsters) }
            : balanceEncounter(combatParty, roster, ctx.difficulty);
        if (!encounter) {
          return {
            ...fail("There is no balanced roster with these foes. If they are established and engaging now, retry with fixedRoster. Otherwise choose weaker foes that fit this scene or present a noncombat threat and ask how the heroes respond."),
            code: "encounter_replan",
          };
        }
        if (surprise?.monsterIndices.length && !bystander && !fixedRoster) {
          return fail("Use a fixed roster when selecting individual surprised enemies.");
        }
        if (surprise && ambushBy) return fail("Choose either an ambush roll or manual surprise.");
        const surpriseError = validateEncounterSurprise(surprise, combatParty, encounter.score.count);
        if (surpriseError) return fail(surpriseError);
        const travel = prepareCombatTravel(options?.partyScenes?.(), ctx.party, approaches);
        if (travel.error) return fail(travel.error);
        if (!bystander && oneOffClimax === undefined && climaxRosters.has(rosterKey)) {
          return { ...fail("This roster matches the finale. Retry with oneOffClimax true for the required battle or false for a different encounter."), code: "encounter_replan" };
        }
        if (puzzle) {
          const error = options?.stagePuzzle?.(puzzle, leadIn ?? "");
          if (error) return fail(error);
        }
        const mission=oneOffClimax && !bystander && options?.climaxEncounter?.prep?.mission;
        const battlefield=mission ? (await import("./campaign-encounter-review")).missionField({
          layout:position ?? encounterLayout("close-quarters"),monsters:encounter.monsters,party:combatParty,
          difficulty:ctx.difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY},mission) : position;
        const initiative = startCombat({
          characters: combatParty,
          campaignMinute: ctx.campaignMinute?.(),
          ghostPossessionImmunities: ctx.ghostPossessionImmunities?.(),
          monsters: storyOpponents(encounter.monsters,checkPrepared ? prepared?.opponentLabel : undefined),
          layout: battlefield,
          surprise,
          manualInitiative: options?.manualInitiative,
          heroWards: ctx.heroWards?.(),
        });
        const ambush = ambushBy ? resolveAmbush(initiative, combatParty, ambushBy) : null;
        const opening = { ...(ambush?.state ?? initiative), ...travel,
          ...(!bystander && !oneOffClimax && preparedRoster && { storyEncounter: options?.storyEncounter?.(rosterKey) }),
          ...(oneOffClimax && !bystander && options?.climaxRosters?.length && { storyClimax: true as const }) };
        const combat = ctx.deploySummons?.(opening) ?? opening;
        const recovery = combatParty.map(recoverOnInitiative).filter((entry) => entry !== null);
        ctx.saveCombat(combat, recovery.map(({ character }) => character));

        const first = currentCombatant(combat);
        const order = combat.combatants
          .map(
            (combatant, index) =>
              `${index + 1}. ${combatant.name}${combatant.surprised ? " (surprised)" : ""}`,
          )
          .join("; ");
        return ok(
           [`Combat begins (${reason}). ${ambush ? `${describeAmbush(ambush.checks)} ` : ""}${awaitingInitiative(combat)
             ? "Waiting for players to roll initiative." : `Initiative order: ${order}. First in initiative: ${first?.name}.`}`,
            ...[missionBrief(combat),...recovery.map(({ summary }) => summary)].filter(Boolean)].join(" "),
          { combat, encounter, ...(leadIn && { leadIn }), ...(ambush && { ambush: { checks: ambush.checks, defenders: ambush.defenders } }) },
        );
      },
    }),

    spawn_monster: tool({
      description:
        "Add reinforcements and re-sort initiative only if the encounter remains below deadly. The budget includes enemies already defeated.",
      inputSchema: z.object({
        kind: MonsterKeySchema.describe("Monster key from the available list."),
        count: z.number().int().min(1).max(6).describe("How many to add."),
        name: CombatMonsterSchema.shape.name,
      }),
      execute: async ({ kind, count, name }) => {
        const combat = ctx.combat;
        if (!combat?.active) {
          return fail("There is no active combat. Call start_combat first.");
        }
        if (pendingCombatReaction(combat) || combat.turn?.pendingAttack) return fail("Finish the pending attack first.");
        const heroes = combat.combatants.flatMap((combatant) => {
          const hero = combatant.kind === "pc" && !combatant.withdrawn ? findCharacter(combatant.id) : null;
          return hero ? [{ level: hero.level, hp: combatant.hp }] : [];
        });
        const budget = encounterBudget(heroes, ctx.difficulty);
         const monsters = combat.combatants.flatMap((actor) =>
           !partySide(actor) && actor.monsterKind && isMonsterKey(actor.monsterKind) ? [{ kind: actor.monsterKind, count: 1 }] : []);
        const score = scoreEncounter(budget, [...monsters, { kind, count }]);
        if (score.count > MAX_ENCOUNTER_MONSTERS || BESTIARY[kind].xp > budget.singleMonsterLimit || score.adjustedXp >= budget.deadly) {
          return fail("Those reinforcements would exceed this scene's encounter budget.");
        }
        const additions = Array.from({ length: count }, () => {
          const monster = createMonsterCombatant(kind);
          if (name) monster.name = name;
          return combat.layout ? { ...monster, zoneId: monsterStartingZone(combat.layout, monster) } : monster;
        });
        const currentId = currentCombatant(combat)?.id ?? null;
        const combatants = sortByInitiative([...combat.combatants, ...additions]);
        const currentIndex = currentId
          ? combatants.findIndex((combatant) => combatant.id === currentId)
          : -1;
        const next: CombatState = {
          ...combat,
          combatants,
          // Re-sorting initiative must not hand the turn to a different creature.
          turnIndex: currentIndex >= 0 ? currentIndex : 0,
        };
        ctx.saveCombat(next);
        return ok(
          `Added ${count} × ${name ?? BESTIARY[kind].name}. Initiative order updated.`,
          { combat: next, added: additions },
        );
      },
    }),

    attack: combatTool({
      description:
        "Resolve one attack against a combatant: rolls to hit versus AC, rolls damage on a hit, applies the damage and reports the result. Respect the current turn shown in the combat state.",
      inputSchema: z.object({
        attackerId: z.string().describe("Combatant id of the attacker."),
        targetId: z.string().describe("Combatant id of the target."),
        reason: z.string().optional().describe("Short description of the attack."),
        advantage: z
          .boolean()
          .optional()
          .describe("True to roll the attack with advantage."),
      }),
      resolve: ({ attackerId, targetId, reason, advantage }) => {
        const combat = ctx.combat;
        if (!combat?.active) {
          return fail("There is no active combat. Call start_combat first.");
        }
        const attacker = findCombatant(attackerId);
        const target = findCombatant(targetId);
        if (attackerId === targetId) return fail("Choose another creature to attack.");
        if (!attacker) {
          return fail(
            `Unknown attacker "${attackerId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
          );
        }
        if (!target) {
          return fail(
            `Unknown target "${targetId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
          );
        }
        if (!canTakeCombatAction(attacker)) return fail(`${attacker.name} cannot act.`);
        if (!canTargetCombatant(combat, attacker, target)) return fail("The target is hidden from the attacker or behind total cover.");
        const downedHero = target.kind === "pc" && target.hp === 0 && lifeAtZero(target)?.status !== "dead";
        if (target.hp <= 0 && !downedHero) return fail(`${target.name} is dead.`);

        const current = currentCombatant(combat);
         const opportunity = options?.weaponAttack?.opportunity;
         const readied = options?.weaponAttack?.readied;
         const retaliating = options?.weaponAttack?.retaliation;
         const missile = options?.weaponAttack?.missile;
         const reactionAttack = opportunity || readied || retaliating || Boolean(missile);
        const prompt = combat.pendingReaction;
        if (!opportunity && pendingCombatReaction(combat)) return fail("Resolve the pending combat prompt first.");
        if (opportunity && (prompt?.kind !== "opportunity" || prompt.targetId !== attacker.id ||
          prompt.attackerId !== target.id || current?.id !== target.id)) {
          return fail("That opportunity attack is no longer pending.");
        }
         if ((readied || retaliating) && (!canReact(attacker) || combat.timeStop)) return fail("That hero can no longer use their reaction.");
         if (!reactionAttack && current && current.id !== attacker.id) {
          return fail(
            `It is ${current.name}'s turn (${current.id}), not ${attacker.name}'s. Continue the current turn or call next_turn.`,
          );
        }
        if (attacker.kind === "monster") {
          return fail(
            "Enemy attacks are resolved automatically by the rules engine. Do not roll for monsters; narrate the engine's result instead.",
          );
        }
         const turn = combatTurn(combat);
           const bonusAttack = turn.pendingAttack ? turn.pendingAttack.frenzy || turn.pendingAttack.offhand || turn.pendingAttack.pounce
             : options?.weaponAttack?.frenzy || options?.weaponAttack?.offhand || options?.weaponAttack?.pounce;
          if (!reactionAttack && !controlAllows(combat, bonusAttack ? "bonus-action" : turn.pendingAttack?.damage ? "roll-attack-damage" :
           turn.pendingAttack ? "finish-inspired-attack" : "attack", targetId)) return fail("The spell controlling this turn prevents this attack.");
        const pending = turn.pendingAttack;
        const inspirationChoice = options?.weaponAttack?.inspiration;
        const opportunityHit = opportunity && prompt?.kind === "opportunity" ? prompt.hit : undefined;
        const finishingDamage = Boolean(opportunityHit) || options?.weaponAttack?.damageId !== undefined;
        if (inspirationChoice && (!pending || pending.damage || inspirationChoice.id !== pending.id || pending.targetId !== targetId || !attacker.inspiration)) {
          return fail("That attack is no longer waiting for Bardic Inspiration.");
        }
        if (!reactionAttack && finishingDamage &&
          (!pending?.damage || pending.spell || pending.id !== options?.weaponAttack?.damageId || pending.targetId !== target.id)) {
          return fail("That attack is no longer waiting for damage.");
        }
         const character = findCharacter(attacker.id);
         if (!character) return fail("No character sheet found for that combatant.");
         if (wildShapeStats(attacker)?.harmless) return fail("This form has no effective attacks.");
        const hordeBreaker = inspirationChoice || finishingDamage ? pending?.hordeBreaker : options?.weaponAttack?.hordeBreaker;
        const horde = hordeBreaker ? turn.hordeBreaker : undefined;
        if (hordeBreaker && (reactionAttack || options?.weaponAttack?.monkStrike || options?.weaponAttack?.frenzy ||
          options?.weaponAttack?.volleyZoneId || options?.weaponAttack?.whirlwind || options?.weaponAttack?.reckless ||
          !hordeBreakerTargets(combat, character, attacker).some(actor => actor.id === targetId))) {
          return fail("Horde Breaker needs a different creature within 5 feet of the original target and in range of the same weapon.");
        }
         const monkStrike = inspirationChoice || finishingDamage ? pending?.monkStrike : options?.weaponAttack?.monkStrike;
          const offhand = hordeBreaker ? horde?.offhand : inspirationChoice || finishingDamage ? pending?.offhand : options?.weaponAttack?.offhand;
          const frenzy = inspirationChoice || finishingDamage ? pending?.frenzy : options?.weaponAttack?.frenzy;
          if (frenzy && (reactionAttack || offhand || monkStrike || options?.weaponAttack?.thrown || pending?.thrown)) {
            return fail("Frenzy requires a bonus melee attack with your main weapon or an unarmed strike.");
          }
         if (offhand && (opportunity || attacker.wildShape)) return fail("This attack cannot use an offhand weapon.");
          const budget = inspirationChoice || finishingDamage ? { ...turn, pendingAttack: undefined } : turn;
          const volleyZoneId = inspirationChoice || finishingDamage ? pending?.volleyZoneId : options?.weaponAttack?.volleyZoneId;
           const whirlwind = inspirationChoice || finishingDamage ? pending?.whirlwind : options?.weaponAttack?.whirlwind;
            const pounce = inspirationChoice || finishingDamage ? pending?.pounce : options?.weaponAttack?.pounce;
            const multiattack = !reactionAttack && turn.beastMultiattack
              ? beastMultiattackStrike({ ...turn, pendingAttack: undefined }, attacker) : undefined;
            if (multiattack === null) return fail("This beast has no Multiattack strikes remaining.");
            const requestedNatural = !reactionAttack && finishingDamage && pending ? pending.naturalAttack
              : inspirationChoice ? pending?.naturalAttack : options?.weaponAttack?.naturalAttack;
            if (multiattack && requestedNatural !== undefined && requestedNatural !== multiattack.naturalAttack) {
              return fail("Use the next attack in the beast's Multiattack sequence.");
            }
             const naturalAttack = multiattack ? multiattack.naturalAttack : requestedNatural;
             const swallowing = naturalAttack === "swallow";
             if (swallowing && (reactionAttack || !canSwallow(combat, attacker, target))) {
               return fail("Swallow requires an eligible creature held by this form's Bite on your turn.");
             }
            const natural = wildShapeAttack(attacker, naturalAttack);
            if (naturalAttack !== undefined && (!natural || pounce || offhand || monkStrike || options?.weaponAttack?.thrown ||
              (opportunity && naturalAttack === "ranged") || (reactionAttack && !readied && !opportunity) ||
              ("proneTargetOnly" in natural && natural.proneTargetOnly && !combatConditions(target).includes("prone")))) {
              return fail("Choose a Wild Shape attack that can target this creature.");
            }
           if (pounce && (reactionAttack || monkStrike || offhand || frenzy || hordeBreaker || volleyZoneId || whirlwind ||
               pending?.thrown || options?.weaponAttack?.thrown || options?.weaponAttack?.reckless)) {
             return fail("Pounce is a separate bonus-action bite.");
           }
          if ((volleyZoneId || whirlwind) && (reactionAttack || monkStrike || offhand || frenzy || pending?.thrown || options?.weaponAttack?.thrown || (volleyZoneId && whirlwind))) {
            return fail("Choose a single Hunter Multiattack with your main hand.");
          }
            const spent = multiattack ? { ok: true as const, turn: multiattack.turn } : pounce ? spendWildShapePounce({ ...combat, turn: budget }, target)
             : hordeBreaker ? { ok: true as const, turn: { ...budget, hordeBreaker: undefined, hordeBreakerSpent: true as const } }
            : volleyZoneId ? spendVolleyShot({ ...combat, turn: budget }, character, target, volleyZoneId)
            : whirlwind ? spendWhirlwindStrike({ ...combat, turn: budget }, character, target)
            : reactionAttack ? { ok: true as const, turn } : frenzy
            ? spendFrenzyAttack(budget, character, attacker, combat.round) : spendWeaponAttack(budget, character, monkStrike, offhand);
         if (!spent.ok) return fail(spent.error);
           const focusedMelee = !reactionAttack && turn.control?.kind === "confusion" && turn.control.roll < 9;
          if (focusedMelee && !finishingDamage && !inspirationChoice && (offhand || monkStrike || turn.weaponAttacks)) {
            return fail("Confusion allows only one melee attack.");
          }
          const projectile = throwableWeapon(character, attacker, offhand);
           const readiedRoll = options?.readiedWeaponRoll;
           const resumed = Boolean(inspirationChoice || finishingDamage || options?.defendedAttack || readiedRoll);
          const requested = hordeBreaker ? horde?.thrown : inspirationChoice || finishingDamage ? pending?.thrown : options?.weaponAttack?.thrown;
          const thrown = requested || (!missile && !frenzy && !retaliating && !focusedMelee && !monkStrike && projectile?.automatic &&
            projectile.remaining > 0 ? true : undefined);
           if (thrown && (!projectile || monkStrike || opportunity || focusedMelee || (!resumed && projectile.remaining < 1))) {
             return fail("Choose a throwable weapon still in hand.");
           }
           const pactThrow = thrown && projectile?.pact;
           if (pactThrow && (!combat.layout || !attacker.zoneId || !target.zoneId)) {
             return fail("Throwing a pact weapon requires a positioned encounter.");
           }
          if (offhand && attacker.thrownOffhand && !resumed) return fail("The offhand weapon has already been thrown.");
           const heldWeapon = characterWeapon(character, attacker, Boolean(monkStrike), offhand, thrown, pounce, naturalAttack,
             Boolean(mountedSteed(combat, attacker)));
          const shield = character.supplies?.equipment?.shield;
          const needsFreeHand = heldWeapon.twoHanded && (shield || combat.combatants.some(({ grapple }) => grapple?.sourceId === attacker.id));
           const weapon = missile ?? ((focusedMelee && heldWeapon.range) ||
             ((frenzy || (retaliating && !options?.weaponAttack?.giantKiller)) && (heldWeapon.range || needsFreeHand))
             ? characterWeapon(character, attacker, true) : heldWeapon);
            const form = wildShapeStats(attacker);
            const beast = !missile && !weapon.range && !pounce ? natural : undefined;
           const charge = beast && !reactionAttack ? chargeOnHit(combat, attacker, beast, target) : undefined;
           if (beast?.grapple && !beast.grapple.allowAttackWhileFull && target.grapple?.sourceId !== attacker.id &&
              combat.combatants.filter(actor => actor.grapple?.sourceId === attacker.id &&
                !("swallowed" in actor.grapple && actor.grapple.swallowed)).length >= beast.grapple.capacity) {
             return fail("Release a creature before using this natural attack on another target.");
           }
          const hordeTrigger = !reactionAttack && !hordeBreaker && !turn.hordeBreakerSpent && combat.layout &&
            huntersPrey(character) === "horde_breaker"
            ? { hordeBreaker: { targetId, weaponName: weapon.name, offhand, thrown } } : undefined;
          if (weapon.net && target.net) return fail("That creature is already caught in a net.");
         const criticalThreshold = attacker.wildShape || monkStrike ? 20 : weaponCriticalThreshold(character);
        const flurryCost = monkStrike === "flurry-of-blows" ? 1 : 0;
        const palm = options?.weaponAttack?.quiveringPalm;
        if (palm && (!pending?.damage || !finishingDamage || !monkStrike || reactionAttack || !isOpenHand(character, 17) ||
          target.id === attacker.id || target.hp <= 0)) {
          return fail("Quivering Palm requires an unarmed hit by a level 17 Way of the Open Hand monk.");
        }
        const flurry = monkStrike === "flurry-of-blows" || monkStrike === "flurry-follow-up";
        const openHand = options?.weaponAttack?.openHand;
        if (openHand && (!finishingDamage || !flurry || !isOpenHand(character))) {
          return fail("Open Hand Technique requires a Way of the Open Hand monk's Flurry of Blows hit.");
        }
        if (typeof openHand === "object" && !openHandPushes(combat, attacker, target).some(({ zoneId }) => zoneId === openHand.pushTo)) {
          return fail("Choose a clear destination up to 15 feet directly away from the monk.");
        }
        const stunningDc = weapon.range ? null : stunningStrikeDC(character);
        const canStun = stunningDc !== null && kiRemaining(character) > flurryCost;
        const stunningStrike = options?.weaponAttack?.stunningStrike;
        if (stunningStrike && (!canStun || !finishingDamage)) {
          return fail("Stunning Strike requires a melee hit and 1 available ki point after any Flurry of Blows cost.");
        }
        const smiteSlots = weapon.range ? [] : divineSmiteSlots(character);
        const smiteSlot = options?.weaponAttack?.smiteSlot;
        if (smiteSlot !== undefined && (!finishingDamage || !smiteSlots.includes(smiteSlot))) {
          return fail("Divine Smite requires a melee weapon hit and an available paladin spell slot.");
        }
        if (weapon.twoHanded && shield) return fail("Your shield occupies the other hand. A lance can be wielded one-handed while mounted.");
        if (weapon.twoHanded && combat.combatants.some(({ grapple }) => grapple?.sourceId === attacker.id)) {
          return fail("Release your grapple before attacking with a two-handed weapon.");
        }
        const distance = encounterEffectDistance(combat, attacker, target);
        if (opportunity && (attacker.reactionSpent || weapon.range || (distance ?? Infinity) > (weapon.reach ?? 5) ||
          !canSeeCombatant(combat, attacker, target))) {
          return fail("That opponent is not eligible for a melee opportunity attack.");
        }
        const range = weapon.range ?? weapon.reach ?? 5;
        if (distance !== null && distance > weaponDistanceLimit(combat, attacker, weapon)) {
          return fail(`${target.name} is out of range for ${weapon.name}.`);
        }
        const longRange = distance !== null && distance > range;
        const strengthMelee = weapon.ability === "str" && !weapon.range;
        const reckless = options?.weaponAttack?.reckless;
         if (reckless && (offhand || turn.weaponAttacks || turn.frenzyAttacked || character.className !== "barbarian" || character.level < 2 || !strengthMelee)) {
          return fail("Declare Reckless Attack on your first attack as a level 2 barbarian using a Strength-based melee weapon.");
        }
        let attacking = reckless ? { ...attacker, reckless: true } : attacker;
         const hasAdvantage = advantage || downedHero || Boolean(form?.bloodFrenzy && !weapon.range && target.hp < target.maxHp) ||
           (strengthMelee && attacking.reckless && current?.id === attacker.id);
        const threatened = Boolean(weapon.range && rangedAttackThreatened(combat, attacker));
         const mode = combatAttackMode(attacker, target, hasAdvantage,
           longRange || weapon.heavyDisadvantage || threatened || underwaterDisadvantage(combat, attacker, weapon) ||
           Boolean(weapon.closeDisadvantage && (distance ?? 5) <= 5) ||
           loadDisadvantage(!attacker.wildShape && attacker.heavilyEncumbered, weapon.ability) ||
           Boolean(diseaseAttackDisadvantage(attacker, weapon.ability)), distance ?? (weapon.range ?? 5), combat);
        const modifier = weapon.modifier + (strengthMelee && attacking.rage ? rageDamage(character.level) : 0);
        const parsed = parseDice(weapon.damage);
        if (!parsed) return fail("The weapon has an invalid damage expression.");
        const damage = weapon.fixedDamage !== undefined ? String(Math.max(0, weapon.fixedDamage + modifier))
          : `${parsed.count}d${parsed.sides}${formatModifier(modifier)}`;
         const sacred = attacker.sacredWeapon?.offhand === Boolean(offhand);
         const enchantment = sacred ? "Sacred Weapon" : attacker.shillelagh ? "Shillelagh" : "Magic Weapon";
         const weaponName = weapon.magical && !monkStrike ? `${weapon.name} (${enchantment})` : weapon.name;
         if (!weapon.range && attacker.zoneId && target.zoneId && lifeShellBlocks(combat, attacker, attacker.zoneId, target.zoneId)) {
           return fail("Antilife Shell blocks that melee attack.");
         }
          const defended = options?.defendedAttack;
           const deflectable = !reactionAttack || readied;
           const heroAmmunition = deflectable && !offhand && !thrown && weapon.ammunition ? true : undefined;
           const deflectableThrow = deflectable && thrown && heroThrownProjectile(character, attacker, offhand) ? true : undefined;
          const deflect = defended?.deflect;
          if (deflect && ((!heroAmmunition && !deflectableThrow) || deflect.id !== target.id || deflect.className !== "monk" ||
              deflect.level < 3 || target.wildShape || !target.reactionSpent)) {
            return fail("Deflect Missiles requires a ranged weapon hit against an eligible monk.");
          }
           const ammo = !pending && !defended && !readiedRoll && !opportunityHit && weapon.ammunition
            ? spendAmmunition(character, weapon, combat.combatants.some(({ grapple }) => grapple?.sourceId === attacker.id)) : undefined;
          if (ammo && !ammo.ok) return fail(ammo.error);
           const ward = !pending && !opportunityHit && !defended && !readiedRoll
             ? sanctuaryDefense(combat, attacker, target, ctx.rng, saveModifierFor(attacker, "wis")) : undefined;
         if (ward && !ward.success) {
            ctx.saveCombat({ ...combat, turn: beast && !reactionAttack ? { ...spent.turn, chargeFrom: undefined } : spent.turn,
              ...(opportunity && { pendingReaction: undefined }),
             combatants: combat.combatants.map((actor) => actor.id === attacker.id
                ? breakSanctuary({ ...attacking, ...(reactionAttack && { reactionSpent: true }) }) : actor) });
           return ok(`Sanctuary protects ${target.name} from ${attacker.name}'s attack.`, { save: ward });
         }

           if (ammo?.character) ctx.saveCharacter(ammo.character);
           // Keep the pact form available to defense and damage continuations until the throw resolves.
           if (thrown && !pactThrow && !resumed) attacking = offhand ? { ...attacking, thrownOffhand: true }
            : { ...attacking, thrownMain: (attacking.thrownMain ?? 0) + 1 };
           const rolled = defended?.attack ?? readiedRoll?.attack ?? opportunityHit?.attack ?? pending?.attack ??
            rollD20(weapon.attackBonus + spellRollModifier(combat, attacker, ctx.rng), mode, ctx.rng, undefined, hasHalflingLuck(character.lineage));
           if (weapon.range && (windWallDeflects(combat, attacker, target, weapon.name) ||
             prismaticBarrier(combat, attacker.zoneId, target.zoneId, weapon.magical ? 2 : 1))) {
            if (pactThrow) attacking = dropPactWeapon(combat, attacking, attacker.zoneId!);
           ctx.saveCombat({ ...combat, turn: reactionAttack ? turn : { ...spent.turn, ...hordeTrigger, attackedHostile: turn.attackedHostile || attacker.kind !== target.kind },
             combatants: combat.combatants.map((candidate) => candidate.id === attacker.id
                 ? breakSanctuary(breakInvisibility(clearMockery(revealCombatant({
                   ...attacking, ...(reactionAttack && { reactionSpent: true }), ...(thrown && sacred && { sacredWeapon: undefined }),
                 })))) : candidate) });
           return ok(`The barrier deflects ${attacker.name}'s ${weapon.name} attack.`);
         }
          if (readied && !readiedRoll && !defended && attacking.inspiration && attacking.inspiration.expiresRound > combat.round) {
            ctx.saveCombat({
              ...combat,
              pendingReaction: { kind: "ready-attack", id: randomId(), targetId: attacking.id,
                bardicRoll: { victimId: target.id, attack: rolled, thrown: thrown ? true : undefined, naturalAttack } },
              combatants: combat.combatants.map(candidate => candidate.id === attacking.id ? breakSanctuary(clearMockery(attacking)) : candidate),
            });
            return ok(`${attacker.name} rolls ${rolled.total}. Choose whether to spend Bardic Inspiration.`, { attack: rolled, pendingInspiration: true });
          }
          if (!reactionAttack && !pending && !defended && attacking.inspiration) {
          ctx.saveCombat({
            ...combat,
              turn: { ...turn, pendingAttack: { id: randomId(), targetId, attack: rolled, monkStrike, offhand, thrown, frenzy, pounce, naturalAttack, volleyZoneId, whirlwind, hordeBreaker } },
             combatants: combat.combatants.map((candidate) => candidate.id === attacking.id ? breakSanctuary(clearMockery(attacking)) : candidate),
          });
          return ok(`${attacker.name} rolls ${rolled.total}. Choose whether to spend Bardic Inspiration before resolving the attack.`, { pendingInspiration: true, attack: rolled });
        }
         const inspiration = (inspirationChoice?.spend || readiedRoll?.spend) && attacking.inspiration
           ? rollDice(1, attacking.inspiration.sides, 0, ctx.rng) : null;
        const attackRoll = inspiration ? { ...rolled, total: rolled.total + inspiration.total, modifier: rolled.modifier + inspiration.total } : rolled;
        const baseAc = combatArmorClass(combat, target, attacking);
         const naturalCritical = attackRoll.natural >= criticalThreshold;
         const parry = weapon.range || finishingDamage || naturalCritical ? 0 : monsterParryBonus(combat, target, attacking, attackRoll, baseAc);
         const ac = baseAc + parry;
         const hit = attackHits(attackRoll, ac, criticalThreshold);
        const criticalOnHit = conditionCriticalOnHit(target, distance ?? (weapon.range ?? 5));
         const interactive = options?.weaponAttack?.interactive;
         if (hit && !opportunity && !finishingDamage && !defended) {
           const ready = {
             ...combat, turn: { ...turn, pendingAttack: undefined },
             combatants: combat.combatants.map((candidate) => candidate.id === attacking.id
               ? { ...breakSanctuary(clearMockery(attacking)), ...(inspiration && { inspiration: undefined }) } : candidate),
           };
           const defense = offerAttackReaction(ready, attacking, target, attackRoll, offerDefense,
              { heroWeapon: { interactive: Boolean(interactive), monkStrike, offhand, thrown, frenzy, pounce, naturalAttack, volleyZoneId,
                criticalThreshold, readied, hordeBreaker, ammunition: heroAmmunition, deflectableThrow } }, criticalThreshold);
           if (defense) {
             ctx.saveCombat(defense.state);
             return ok(defense.log!, { attack: attackRoll, pendingDefense: true, ...(inspiration && { inspiration }) });
           }
         }
        if (weapon.net) {
          const caught = hit && netCanRestrain(target);
          const victim = consumeAttackAdvantages(combat, attacker, target);
          const source = breakSanctuary(breakInvisibility(clearMockery(revealCombatant({
            ...consumeTrueStrike(combat, attacking, target), ...(inspiration && { inspiration: undefined }),
            ...(reactionAttack && { reactionSpent: true }),
          }))));
           ctx.saveCombat({ ...combat, turn: reactionAttack ? turn : { ...spent.turn, ...hordeTrigger,
            attackedHostile: turn.attackedHostile || attacker.kind !== target.kind },
            combatants: combat.combatants.map((entry) => entry.id === source.id ? source : entry.id !== target.id ? entry :
              caught ? { ...victim, net: { sourceId: attacker.id, hp: 5 } } : victim) });
          return ok(`${attacker.name} throws a net at ${target.name} (${attackRoll.total}). ${caught ? "The net restrains the target." :
            hit ? "The target cannot be restrained by the net." : "Miss."}`, {
            attack: { attack: attackRoll, targetAc: ac, hit, critical: naturalCritical, criticalMiss: attackRoll.natural === 1, damage: null },
            ...(inspirationChoice || defended ? { attackAlreadyRolled: true } : {}), ...(inspiration && { inspiration }), caught, damage: 0,
          });
        }
        if (readied && !finishingDamage && hit && (smiteSlots.length || canStun)) {
           ctx.saveCombat({ ...combat, combatants: combat.combatants.map(candidate => candidate.id === attacking.id && inspiration
             ? { ...attacking, inspiration: undefined } : candidate), pendingReaction: { kind: "ready-attack", id: randomId(), targetId: attacker.id,
            hit: { victimId: target.id, attack: attackRoll, critical: naturalCritical || criticalOnHit, naturalAttack,
              ...(defended?.uncannyDodge && { uncannyDodge: true }) } } });
          return ok(`${attacker.name} hits ${target.name} with ${weaponName}. Roll for damage.`,
            { attack: attackRoll, pendingDamage: true, ...(defended && { attackAlreadyRolled: true }) });
        }
        if (interactive && opportunity && prompt?.kind === "opportunity" && !opportunityHit &&
           (smiteSlots.length || canStun) && hit) {
          ctx.saveCombat({ ...combat, pendingReaction: { ...prompt, id: randomId(),
             hit: { attack: attackRoll, critical: naturalCritical || criticalOnHit, naturalAttack } } });
           return ok(`${attacker.name} hits ${target.name} with ${weaponName}. Roll for damage.`, { attack: attackRoll, pendingDamage: true });
        }
          if (!opportunity && interactive && !finishingDamage && hit && !deflect) {
          const dice = sneakAttackDice(character, combat, attacking, target, Boolean(weapon.finesse || (!thrown && weapon.longRange)), attackRoll.mode);
          ctx.saveCombat({
            ...combat,
            turn: { ...turn, pendingAttack: {
                  id: randomId(), targetId, attack: attackRoll, monkStrike, offhand, thrown, frenzy, pounce, naturalAttack, volleyZoneId, whirlwind, hordeBreaker,
                damage: { expression: damage, critical: naturalCritical || criticalOnHit, sneakDice: dice,
                  ...(defended?.uncannyDodge && { uncannyDodge: true }) },
            } },
            combatants: combat.combatants.map((candidate) => candidate.id === attacking.id
               ? { ...breakSanctuary(clearMockery(attacking)), ...(inspiration && { inspiration: undefined }) } : candidate),
          });
          return ok(`${attacker.name} hits ${target.name} with ${weaponName}. Roll for damage.`, {
             attack: attackRoll, pendingDamage: true, ...((inspirationChoice || defended) && { attackAlreadyRolled: true }), ...(inspiration && { inspiration }),
          });
        }
         if (smiteSlot !== undefined && !hit) return fail("Divine Smite requires a successful hit.");
         if (stunningStrike && !hit) return fail("Stunning Strike requires a successful hit.");
         if (palm && !hit) return fail("Quivering Palm requires a successful hit.");
        const smiting = smiteSlot === undefined ? undefined : spendSpellSlot(character, smiteSlot);
        if (smiting && !smiting.ok) return fail(smiting.error);
        const kiCost = flurryCost + Number(Boolean(stunningStrike)) + (palm ? 3 : 0);
        const monk = kiCost ? spendKi(character, kiCost) : null;
        if (kiCost && !monk) return fail("Not enough ki points are available.");
         const outcome = resolveRolledAttack(attackRoll, ac, damage, ctx.rng, criticalOnHit,
           { criticalThreshold, rerollWeaponDice: weapon.rerollWeaponDice });
          const label = pounce ? " (Pounce)" : hordeBreaker ? " (Horde Breaker)" : whirlwind ? " (Whirlwind Attack)" : volleyZoneId ? " (Volley)" : frenzy ? " (Frenzy)" : offhand ? " (offhand)" : flurry ? " (Flurry of Blows)"
           : monkStrike === "martial-arts" ? " (Martial Arts)" : reason ? ` (${reason})` : "";
        const cleared = consumeAttackAdvantages(combat, attacker, target);
        const afterAttack = parry ? { ...cleared, reactionSpent: true } : cleared;
        const dice = outcome.hit ? pending?.damage?.sneakDice ??
          sneakAttackDice(character, combat, attacking, target, Boolean(weapon.finesse || (!thrown && weapon.longRange)), outcome.attack.mode) : 0;
         const sneakAttack = dice > 0 ? rollDice(outcome.critical ? dice * 2 : dice, 6, 0, ctx.rng) : null;
         const brutalDice = outcome.critical && !weapon.range ? brutalCriticalDice(character) : 0;
          const brutalCritical = brutalDice ? rollAttackDamage(`${brutalDice}d${parsed.sides}`, false, ctx.rng, weapon.rerollWeaponDice) : null;
         const savageAttacks = outcome.critical && !weapon.range && !monkStrike && character.lineage?.key === "half_orc"
            ? rollAttackDamage(`1d${parsed.sides}`, false, ctx.rng, weapon.rerollWeaponDice) : null;
         const divineSmite = smiteSlot === undefined ? undefined :
           rollDice(divineSmiteDice(smiteSlot, outcome.critical, monsterStats(target)?.creatureType), 8, 0, ctx.rng);
         const improvedDivineSmite = outcome.hit && !weapon.range && hasImprovedDivineSmite(character)
           ? rollDice(outcome.critical ? 2 : 1, 8, 0, ctx.rng) : undefined;
          const divineFavor = outcome.hit && isConcentratingOn(attacking, "divine_favor")
            ? rollDice(outcome.critical ? 2 : 1, 4, 0, ctx.rng) : undefined;
          const huntersMark = outcome.hit && isConcentratingOn(attacking, "hunters_mark") &&
            attacking.concentration?.targetId === target.id ? rollDice(outcome.critical ? 2 : 1, 6, 0, ctx.rng) : undefined;
           const colossusSlayer = outcome.hit && huntersPrey(character) === "colossus_slayer" && target.hp < target.maxHp &&
            !turn.colossusSlayers?.includes(attacker.id) ? rollDice(outcome.critical ? 2 : 1, 8, 0, ctx.rng) : undefined;
          const sizeDamage = outcome.hit ? sizeChangedWeaponDamage(attacking, outcome.critical, ctx.rng) : 0;
           const lifeDice = outcome.hit && !monkStrike && !reactionAttack && !turn.lifeDivineStrikeSpent
            ? lifeDivineStrikeDice(character, outcome.critical) : 0;
           const lifeDivineStrike = lifeDice ? rollDice(lifeDice, 8, 0, ctx.rng) : undefined;
           const brand = outcome.hit && isConcentratingOn(attacking, "branding_smite") && attacking.concentration?.targetId === attacking.id
             ? rollDice((attacking.concentration.slotLevel ?? 2) * (outcome.critical ? 2 : 1), 6, 0, ctx.rng) : undefined;
           const curseDice = outcome.hit ? curseDamageDice(target, attacking.id) : 0;
           const curse = curseDice ? rollDice(curseDice * (outcome.critical ? 2 : 1), 8, 0, ctx.rng) : undefined;
          const multiplier = weapon.ability === "str" && combatConditions(attacking).includes("enfeebled") ? 0.5 : 1;
          const chargeDamage = outcome.hit && charge?.damage ? rollAttackDamage(charge.damage, outcome.critical, ctx.rng) : undefined;
          const poison = outcome.hit && beast ? attackPoison(combat, attacking, target, beast, ctx.rng ?? defaultRng, saveModifierFor) : undefined;
          const radiantDamage = Math.floor(((divineSmite?.total ?? 0) + (improvedDivineSmite?.total ?? 0) +
             (divineFavor?.total ?? 0) + (lifeDivineStrike?.total ?? 0) + (brand?.total ?? 0)) * multiplier);
         const dealt = Math.floor((Math.max(sizeDamage < 0 ? 1 : 0, (outcome.damage?.total ?? 0) + sizeDamage) +
            (chargeDamage?.total ?? 0) + (sneakAttack?.total ?? 0) + (brutalCritical?.total ?? 0) + (savageAttacks?.total ?? 0) +
            (huntersMark?.total ?? 0) + (colossusSlayer?.total ?? 0)) * multiplier);
          const reduction = deflect && outcome.hit
            ? rollDice(1, 10, abilityModifier(deflect.abilities.dex) + deflect.level, ctx.rng) : undefined;
          let remainingReduction = Math.max(0, reduction?.total ?? 0);
          const reduce = (amount: number) => {
            const applied = Math.min(remainingReduction, amount);
            remainingReduction -= applied;
            return amount - applied;
          };
          const primary = reduce(dealt);
          const radiant = reduce(radiantDamage);
          const necrotic = reduce(curse?.total ?? 0);
          const caught = Boolean(reduction && deflect && primary + radiant + necrotic === 0 &&
            hasMissileCatchingHand(combat, deflect, target));
          const aftermath = resolveCombatDamage(afterAttack, primary, outcome.critical, ctx.rng, weapon.damageType, combat, !weapon.magical,
             [...(radiant ? [{ amount: radiant, type: "radiant" as const }] : []),
                 ...(necrotic ? [{ amount: necrotic, type: "necrotic" as const }] : []),
                 ...(poison?.amount ? [{ amount: poison.amount, type: "poison" as const,
                   ...(beast?.paralyticOnZero === "poison" && { paralyticPoison: true as const }) }] : [])],
             false, defended?.uncannyDodge || pending?.damage?.uncannyDodge);
        const { target: damaged, concentration, fortitude, damage: appliedDamage } = aftermath;
        const stunning = stunningStrike && stunningDc !== null
          ? resolveStunningStrike(combat, attacking, damaged, stunningDc, saveModifierFor(damaged, "con"), ctx.rng)
          : undefined;
          const affected = brand ? brandingHit(attacking, stunning?.target ?? damaged) : stunning?.target ?? damaged;
          const knockdown = outcome.hit && beast ? attackKnockdown(combat, target, affected, beast,
            ctx.rng ?? defaultRng, saveModifierFor, charge) : undefined;
          const fallen = knockdown?.fell ? { ...affected, conditions: [...affected.conditions, "prone"] } : affected;
            const wounded = outcome.hit && beast
              ? swallowing ? swallowTarget(attacking, fallen) : applyNaturalHold(combat, attacking, fallen, beast) : fallen;
           const pounceReady = naturalAttack === undefined && form?.pounce && form.alternateMelee?.[0] && charge && outcome.hit &&
             !attacker.wildShape?.magic && !spent.turn.slowed && !spent.turn.bonusActionUsed && !spent.turn.bonusSpell &&
             wildShapePounceVictim(wounded);
           const paralyzed = Boolean(poison?.amount && wounded.venom?.paralyzedUntilRound === combat.round + 600 &&
             wounded.venom !== target.venom && wounded.life?.status === "stable");
          const gripped = wounded !== fallen;
          const retaliation = outcome.hit && !weapon.range ? retaliateFireShield(combat, target, attacking, ctx.rng) : undefined;
           const afterThrow = pactThrow ? dropPactWeapon(combat, attacking, target.zoneId!) : attacking;
            const attackerAfter = breakSanctuary(breakInvisibility(clearMockery(revealCombatant({
              ...consumeTrueStrike(combat, retaliation?.attacker ?? afterThrow, target),
             ...(thrown && sacred && { sacredWeapon: undefined }),
            ...(palm && pending && { quiveringPalm: { id: pending.id, targetId, expiresRound: combat.round + character.level * 14400 } }),
          ...(inspiration && { inspiration: undefined }),
           ...(reactionAttack && { reactionSpent: true }),
           }))));
          if (brand && attackerAfter.concentration?.spell === "branding_smite") {
            attackerAfter.concentration = wounded.hp > 0 ? { ...attackerAfter.concentration, targetId: wounded.id } : undefined;
          }
         const readiesMartialArts = !offhand && (!monkStrike || monkStrike === "unarmed") && canUseMartialArts(character);
         const readiesOffhand = !hordeBreaker && !whirlwind && !volleyZoneId && !frenzy && !offhand && !monkStrike && !attacker.wildShape && !attacker.thrownOffhand &&
           (thrown || !projectile || projectile.remaining > 0) && canDualWield(character);
         const nextCombat = resolveMountDisplacement(combat, {
          ...combat,
          ...(opportunity && { pendingReaction: undefined }),
           turn: reactionAttack ? (sneakAttack && current?.id === attacker.id ? { ...turn, heroSneakAttackSpent: true } : turn)
              : { ...spent.turn, ...hordeTrigger, ...(beast && { chargeFrom: undefined }), attackedHostile: turn.attackedHostile || attacker.kind !== target.kind,
               ...(pounceReady && { pounceTargetId: target.id }),
             ...(readiesMartialArts && { martialArtsReady: true }),
             ...(readiesOffhand && { offhandReady: true }),
             ...(sneakAttack && { heroSneakAttackSpent: true }),
             ...(lifeDivineStrike && { lifeDivineStrikeSpent: true }) },
           combatants: combat.combatants.map((combatant) =>
             combatant.id === wounded.id ? wounded : combatant.id === attacking.id ? attackerAfter : combatant,
           ),
         }, ctx.rng ?? defaultRng, saveModifierFor);
        if (colossusSlayer) nextCombat.turn = { ...nextCombat.turn!, colossusSlayers: [...(turn.colossusSlayers ?? []), attacker.id] };
        const technique = openHand ? resolveOpenHand(nextCombat, attackerAfter, wounded, openHand,
          8 + character.proficiencyBonus + abilityModifier(character.abilities.wis), saveModifierFor, ctx.rng) : undefined;
         if (monk) ctx.saveCharacter(monk);
         if (smiting?.ok) ctx.saveCharacter(smiting.character);
         if (caught && deflect && kiRemaining(deflect) && canTakeCombatAction(wounded) && missileTargets(nextCombat, wounded).length) {
            nextCombat.pendingReaction = { kind: "return-missile", id: randomId(), attackerId, targetId, next: readied ? "readied-attack" : "hero-turn",
             ...(deflectableThrow && { thrownHand: offhand ? "offhand" : "weapon" }) };
         }
          ctx.saveCombat(offerDamage(darkOnesBlessing(combat, technique?.state ?? nextCombat, character), attacker.id, [{ targetId, damage: appliedDamage }]));

        const inspirationNote = inspiration ? ` (includes ${inspiration.total} from Bardic Inspiration)` : "";
         const bonuses = [
            brand && `${brand.total} radiant from Branding Smite`,
             curse && `${curse.total} necrotic from Bestow Curse`,
             chargeDamage && `${chargeDamage.total} from Charge`,
             poison && `${poison.amount} poison after the Constitution save`,
           divineSmite && `${divineSmite.total} radiant from Divine Smite`,
           improvedDivineSmite && `${improvedDivineSmite.total} radiant from Improved Divine Smite`,
            divineFavor && `${divineFavor.total} radiant from Divine Favor`,
            huntersMark && `${huntersMark.total} from Hunter's Mark`,
           lifeDivineStrike && `${lifeDivineStrike.total} radiant from Divine Strike`,
           colossusSlayer && `${colossusSlayer.total} from Colossus Slayer`,
           sneakAttack && `${sneakAttack.total} Sneak Attack`,
           brutalCritical && `${brutalCritical.total} from Brutal Critical`,
           savageAttacks && `${savageAttacks.total} from Savage Attacks`,
         ].filter(Boolean);
         const bonusNote = bonuses.length ? `, including ${bonuses.join(" and ")} before reductions` : "";
        const stunNote = !stunning ? "" : stunning.stunned ? ` ${target.name} is stunned.`
          : stunning.immune ? ` ${target.name} is immune to Stunning Strike.`
            : stunning.save ? ` ${target.name} resists Stunning Strike.` : "";
        const result = outcome.hit
           ? `HIT${outcome.critical ? " (CRITICAL)" : ""} for ${appliedDamage} damage${bonusNote}. ${target.name}: ${target.kind === "monster" ? combatantReadiness(wounded) : `${wounded.hp}/${wounded.maxHp} HP${wounded.life ? ` (${wounded.life.status})` : ""}`}.${describeDamageEffects(target.name, aftermath, target.kind === "monster")}${stunNote}`
           : parry ? `MISS. ${target.name} parries the blow.` : "MISS.";
          const beastEffects = [
            knockdown?.fell ? `${target.name} falls prone.` : knockdown ? `${target.name} stays standing.` : "",
              gripped ? swallowing ? `${attacker.name} swallows ${target.name}.`
                : `${target.name} is grappled${beast?.grapple?.restrains ? " and restrained" : ""}.` : "",
             pounceReady ? `${attacker.name} can use a bonus action to bite ${target.name}.` : "",
             paralyzed ? `${target.name} is stable, poisoned, and paralyzed.` : "",
             reduction ? `Deflect Missiles reduces damage by up to ${reduction.total}${caught ? "; projectile caught" : ""}.` : "",
          ].filter(Boolean).join(" ");
           const landingZone = pactThrow && combat.layout?.zones.find(zone => zone.id === target.zoneId);
           return ok(`${attacker.name} attacks ${target.name} with ${weaponName}${label}: ${outcome.attack.total}${inspirationNote}${target.kind === "pc" ? ` vs AC ${outcome.targetAc}` : ""} — ${result}${beastEffects ? ` ${beastEffects}` : ""}${technique?.summary ? ` ${technique.summary}` : ""}${retaliation?.summary ?? ""}${landingZone ? ` The pact weapon lands in ${landingZone.name}.` : ""}`,
          {
            attack: outcome,
            ...(technique && { openHand: { choice: openHand, save: technique.save, legendaryResistance: technique.legendaryResistance,
              events: technique.events } }),
             ...(palm && { quiveringPalm: true }),
             ...(chargeDamage && { chargeDamage }),
              ...(poison && { poison }),
              ...(paralyzed && { paralyzed }),
              ...(reduction && { deflection: { roll: reduction, caught } }),
             ...(knockdown && { knockdown }),
             ...(gripped && { grapple: wounded.grapple }),
            ...(finishingDamage || inspirationChoice ? { attackAlreadyRolled: true } : {}),
            ...(inspiration && { inspiration }),
             ...(sneakAttack && { sneakAttack }),
             ...(brutalCritical && { brutalCritical }),
             ...(savageAttacks && { savageAttacks }),
             ...(divineSmite && { divineSmite }),
             ...(improvedDivineSmite && { improvedDivineSmite }),
             ...(divineFavor && { divineFavor }),
             ...(huntersMark && { huntersMark }),
             ...(lifeDivineStrike && { lifeDivineStrike }),
             ...(colossusSlayer && { colossusSlayer }),
            ...(stunning && { stunningStrike: { dc: stunningDc, save: stunning.save, immune: stunning.immune,
              stunned: stunning.stunned, legendaryResistance: stunning.legendaryResistance } }),
             damage: appliedDamage,
             targetReadiness: target.kind === "monster" ? combatantReadiness(wounded) : undefined,
            ...(weapon.magical && { magical: true }),
            targetHp: wounded.hp,
            targetMaxHp: wounded.maxHp,
            downed: wounded.hp === 0,
            life: wounded.life,
            concentration,
            fortitude,
            relentlessRage: aftermath.relentlessRage,
          },
        );
      },
    }),

    apply_damage: tool({
      description:
        "Apply direct damage to a character or combatant (traps, falling, spells that are already resolved). For weapon attacks use attack instead.",
      inputSchema: z.object({
        targetId: z
          .string()
          .describe("Combatant id, or the character id when outside combat."),
        amount: z.number().int().min(0).max(200).describe("Damage dealt."),
        damageType: DamageTypeSchema.optional().describe("Damage type, if known. Used for effects such as Rage resistance."),
        reason: z.string().describe("Source of the damage."),
      }),
      execute: async ({ targetId, amount, damageType, reason }) => {
        if (pendingCombatReaction(ctx.combat) || ctx.combat?.turn?.pendingAttack) return fail("Finish the pending attack first.");
        const enemy = findCombatant(targetId)?.kind === "monster";
         const wounded = applyTargetDamage(targetId, amount, false, damageType);
        if (!wounded) return fail(`Unknown target "${targetId}". Valid ids: ${validTargetIds()}.`);
        const status = wounded.life ? ` (${wounded.life.status})` : wounded.downed ? " (down)" : "";
        return ok(
          `${reason}: ${wounded.name} takes ${wounded.damage} damage. ${wounded.name}: ${enemy ? combatantReadiness(wounded) : `${wounded.hp}/${wounded.maxHp} HP${status}`}.${describeDamageEffects(wounded.name, wounded, enemy)}${wounded.explorationConcentration ? ` ${wounded.explorationConcentration.summary}` : ""}`,
          { targetHp: wounded.hp, targetMaxHp: wounded.maxHp, life: wounded.life, concentration: wounded.concentration,
            explorationConcentration: wounded.explorationConcentration, fortitude: wounded.fortitude, relentlessRage: wounded.relentlessRage },
        );
      },
    }),

    heal: tool({
      description:
        "Restore hit points to a character or combatant. Never exceeds maximum HP.",
      inputSchema: z.object({
        targetId: z
          .string()
          .describe("Combatant id, or the character id when outside combat."),
        amount: z.number().int().min(0).max(200).describe("Hit points restored."),
        reason: z.string().describe("Source of the healing."),
      }),
      execute: async ({ targetId, amount, reason }) => {
        if (pendingCombatReaction(ctx.combat) || ctx.combat?.turn?.pendingAttack) return fail("Finish the pending attack first.");
        const before = ctx.combat?.active ? findCombatant(targetId) : findCharacter(targetId);
        const restored = healTarget(targetId, amount);
        if (!restored || !before) return fail("Choose a living target; healing cannot revive the dead.");
        return ok(
          `${reason}: ${restored.name} ${"kind" in before && before.kind === "monster"
             ? `recovers. ${restored.name}: ${combatantReadiness(restored)}` : `regains ${restored.hp - ("kind" in before ? before.hp : explorationVitality(before).hp)} HP and is at ${restored.hp}/${restored.maxHp}`}.`,
          { targetHp: restored.hp, targetMaxHp: restored.maxHp },
        );
      },
    }),

    move_arcane_eye: combatTool({
      description: "Move the acting hero's existing Arcane Eye up to 30 feet during exploration. Confirm the route; this action spends no slot.",
      inputSchema: ArcaneEyeMoveSchema.extend({ casterId: z.string().optional().describe("The caster's character ID in a party decision.") }),
      resolve: ({ casterId, ...movement }) => {
        const caster = checkCharacter(casterId);
        if (!caster || !ctx.moveArcaneEye || ctx.combat?.active) return fail("Move the acting hero's Arcane Eye during exploration.");
        const result = ctx.moveArcaneEye(caster, movement);
        return result.ok ? ok(result.log, { spell: "arcane_eye", target: movement.destination, feet: movement.feet }) : fail(result.error);
      },
    }),
    probe_detect_thoughts: combatTool({
      description: "Attempt a deeper probe of the NPC whose surface thoughts the acting hero is reading. Either outcome alerts the NPC. A successful Wisdom save ends the spell; a failure reveals deeper thoughts.",
      inputSchema: z.object({
        casterId: z.string().optional().describe("The caster's character ID in a party decision."),
        effectId: ArcaneEyeMoveSchema.shape.effectId.describe("The journal's active Detect Thoughts effect ID."),
        wisdomSaveModifier: z.number().int().min(-5).max(20).describe("The NPC's Wisdom saving throw modifier."),
        sceneConfirmed: z.literal(true).describe("The NPC is eligible, within 30 feet, already being read, and unprotected by effects such as Mind Blank."),
      }),
      resolve: ({ casterId, effectId, wisdomSaveModifier }) => {
        const caster = checkCharacter(casterId);
        if (!caster || !ctx.probeThoughts || ctx.combat?.active) return fail("Probe an NPC with the acting hero's Detect Thoughts during exploration.");
        const result = ctx.probeThoughts(caster, effectId, wisdomSaveModifier, ctx.rng);
        if (!result.ok) return fail(result.error);
        return ok(`${result.target} notices the probe. ${result.save.success ? "Detect Thoughts ends." : "The probe reaches deeper thoughts."}`,
          { spell: "detect_thoughts", target: result.target, save: result.save, ended: result.save.success });
      },
    }),
    activate_scene_ward: combatTool({
      description: "Trigger a recorded Magic Mouth after its visual or audible condition happens, or suppress a registered Arcane Lock by a password actually spoken within five feet.",
      inputSchema: z.discriminatedUnion("kind", [
        MagicMouthTriggerSchema.extend({ kind: z.literal("trigger-magic-mouth") }),
        ArcaneLockPasswordSchema.extend({ kind: z.literal("speak-arcane-lock-password") }),
      ]),
      resolve: (action) => {
        if (!ctx.activateSceneWard || ctx.combat?.active) return fail("Resolve a journal ward during exploration.");
        const result = ctx.activateSceneWard(action);
        return result.ok ? ok(result.log) : fail(result.error);
      },
    }),
    activate_travel_spell: combatTool({
      description: "Use the acting hero's Tree Stride once this round, or switch eligible Wind Walk recipients between cloud and normal forms, taking one minute.",
      inputSchema: z.discriminatedUnion("kind", [
        TreeStrideStepSchema.extend({ kind: z.literal("tree-stride-step"), casterId: z.string().optional() }),
        WindWalkFormSchema.extend({ kind: z.literal("wind-walk-form"), casterId: z.string().optional() }),
      ]),
      resolve: ({ casterId, ...action }) => {
        const caster = checkCharacter(casterId);
        if (!caster || !ctx.activateTravelEffect || ctx.combat?.active) return fail("Use an active travel spell during exploration.");
        const result = ctx.activateTravelEffect(caster, action);
        return result.ok ? ok(result.log) : fail(result.error);
      },
    }),
    resolve_influence_spell: combatTool({
      description: "Resolve a journal illusion or influence spell, including a scene enchantment's follow-up. Confirm the event and applicable range before calling.",
      inputSchema: z.object({ action: InfluenceActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.influenceAction || ctx.combat?.active) return fail("Resolve this journal spell during exploration.");
        const caster = checkCharacter(casterId);
        if ((action.kind === "move-image" || action.kind === "projected-senses") && (!caster || caster.hp <= 0)) {
          return fail("Only the acting caster can control this image.");
        }
        const result = ctx.influenceAction(action, caster ?? undefined, ctx.rng);
        return result.ok ? ok(result.log, { influenceOutcome: result.detail }) : fail(result.error);
      },
    }),
    resolve_environment_spell: combatTool({
      description: "Continue a journal environment spell, operate a refuge, record a demiplane's contents, or resolve a warded junction or wave. Confirm the actual scene and range.",
      inputSchema: z.object({ action: EnvironmentActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.environmentAction || ctx.combat?.active) return fail("Resolve this journal spell during exploration.");
        const caster = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        const result = ctx.environmentAction(action, caster?.hp ? caster : undefined, ctx.rng);
        return result.ok ? ok(result.log, { environmentOutcome: "detail" in result ? result.detail : undefined }) : fail(result.error);
      },
    }),
    resolve_scene_magic: combatTool({
      description: "Resolve a recorded inscription, ward, prison, duplicate, or exploration form. Confirm the scene event, range, and spell-specific timing.",
      inputSchema: z.object({ action: SceneMagicActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.sceneMagicAction || ctx.combat?.active) return fail("Resolve this scene spell during exploration.");
        const caster = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        const result = ctx.sceneMagicAction(action, caster ?? undefined, ctx.rng);
        return result.ok ? ok(result.log, { sceneMagicOutcome: result.detail }) : fail(result.error);
      },
    }),
    resolve_summon_journal: combatTool({
      description: "Give a recorded summon an order, record actual damage, or dismiss a Giant Insect in exploration.",
      inputSchema: z.object({ action: SummonJournalActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.summonJournalAction || ctx.combat?.active) return fail("Use a recorded summon during exploration.");
        const caster = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        const result = ctx.summonJournalAction(action, caster ?? undefined);
        return result.ok ? ok(result.log) : fail(result.error);
      },
    }),
    request_feather_fall: combatTool({
      description: "Resolve a confirmed fall once, including Feather Fall, Slow Fall, damage and landing. Omit casterId for automatic selection. Never apply the damage separately.",
      inputSchema: z.object({ casterId: z.string().min(1).optional(), falling: FallingCreaturesSchema }),
      resolve: ({ casterId, falling }) => {
        if (!ctx.combat?.active) return fail("Choose an active encounter.");
        if (!casterId) {
          const result = resolveFall(ctx.combat, falling, findCharacter, ctx.rng);
          if (!result.ok) return fail(result.error);
          ctx.saveCombat(result.state);
          return ok(result.summary);
        }
        const caster = findCharacter(casterId);
        if (!caster) return fail("Choose a caster in an active encounter.");
        const result = offerFeatherFall(ctx.combat, caster, falling);
        if (!result.ok) return fail(result.error);
        ctx.saveCombat(result.state);
        return ok(`${caster.name} can cast Feather Fall or pass.`);
      },
    }),
    record_prismatic_layer: combatTool({
      description: "Record an adjudicated effect that has reached a Prismatic Wall. Only the outermost intact layer is checked in the order red through violet.",
      inputSchema: z.object({ sourceId: z.string().min(1), originId: z.string().min(1), evidence: PrismaticLayerEvidenceSchema }),
      resolve: ({ sourceId, originId, evidence }) => {
        if (!ctx.combat?.active || pendingCombatReaction(ctx.combat) || ctx.combat.turn?.pendingAttack) {
          return fail("Wait for an active encounter without a pending prompt.");
        }
        const result = removePrismaticLayer(ctx.combat, sourceId, originId, evidence);
        if (!result.ok) return fail(result.error);
        ctx.saveCombat(result.state);
        return ok(result.summary);
      },
    }),
    use_form_spell: combatTool({
      description: "Cast Animal Shapes, Polymorph, Shapechange, or creature-to-creature True Polymorph. Confirm willing targets as appropriate, and the jade circlet and seen form for Shapechange.",
      inputSchema: z.object({ use: FormSpellInputSchema }),
      resolve: ({ use }) => {
        const { combat, actingCharacter } = ctx;
        if (!combat || !actingCharacter) return fail("Choose an eligible combat turn.");
        const result = resolveFormSpell(combat, actingCharacter, use, findCharacter, saveModifierFor, ctx.rng);
        if (!result.ok) return fail(result.error);
        if (result.caster) ctx.saveCharacter(result.caster);
        ctx.saveCombat(result.state);
        return ok(result.summary);
      },
    }),
    use_battlefield_magic: combatTool({
      description: "Cast or reuse Arcane Hand or Telekinesis, attack or escape a hand, direct Compulsion, or touch and throw a Delayed Blast Fireball bead.",
      inputSchema: z.object({ use: BattlefieldMagicSchema }),
      resolve: ({ use }) => {
        const { combat, actingCharacter } = ctx;
        if (!combat || !actingCharacter) return fail("Wait for the eligible combat turn.");
        const ammo = use.kind === "attack-hand" ? spendAmmunition(actingCharacter,
          characterWeapon(actingCharacter, currentCombatant(combat) ?? undefined),
          combat.combatants.some(({ grapple }) => grapple?.sourceId === actingCharacter.id)) : undefined;
        if (ammo && !ammo.ok) return fail(ammo.error);
        const result = resolveBattlefieldMagic(combat, actingCharacter, use, saveModifierFor, (target, skill) => {
          const hero = findCharacter(target.id);
          const strength = wildShapeStats(target)?.strength ?? monsterStats(target)?.strength ?? hero?.abilities.str ?? 10;
          return hero && skill ? skillCheckModifier(hero, skill, target) : abilityModifier(skill === "acrobatics" ? monsterStats(target)?.dex ?? 10 : strength);
          }, ctx.rng, offerDamage);
        if (!result.ok) return fail(result.error);
        if (ammo?.character) ctx.saveCharacter(ammo.character);
        if (result.caster) ctx.saveCharacter(result.caster);
        ctx.saveCombat(settleStoppedTime(combat, result.state));
        return ok(result.summary);
      },
    }),
    use_defensive_magic: combatTool({
      description: "Dismiss Warding Bond, roll an enclosing Resilient Sphere, attack a Wall of Stone panel, or use Dispel Evil and Good to break an enchantment or dismiss a confirmed outsider.",
      inputSchema: z.object({ use: DefensiveMagicUseSchema }),
      resolve: ({ use }) => {
        if (!ctx.combat?.active || !ctx.actingCharacter || pendingCombatReaction(ctx.combat)) return fail("Wait for the eligible combat turn.");
        const ammo = use.kind === "attack-wall" ? spendAmmunition(ctx.actingCharacter,
          characterWeapon(ctx.actingCharacter, currentCombatant(ctx.combat) ?? undefined),
          ctx.combat.combatants.some(({ grapple }) => grapple?.sourceId === ctx.actingCharacter?.id)) : undefined;
        if (ammo && !ammo.ok) return fail(ammo.error);
        const result = resolveDefensiveMagicUse(ctx.combat, ctx.actingCharacter, use, saveModifierFor, ctx.rng);
        if (!result.ok) return fail(result.error);
        if (ammo?.character) ctx.saveCharacter(ammo.character);
        ctx.saveCombat(result.state);
        return ok(result.summary);
      },
    }),
    cast_summon: combatTool({
      description: "Cast an eligible one-action summoning spell during the current hero's combat turn. Confirm eligible creatures or objects, components, and room to appear.",
      inputSchema: z.object({ summoning: SummonCastSchema, zoneId: z.string().optional(), sceneConfirmed: z.literal(true),
        slotLevel: z.number().int().min(1).max(9).optional() }),
      resolve: ({ summoning, zoneId, slotLevel }) => {
        const { actingCharacter, combat } = ctx;
        if (!combat?.active || !actingCharacter || pendingCombatReaction(combat) || !controlAllows(combat, "spell")) {
          return fail("Wait for the caster's eligible combat turn.");
        }
        const result = combatSummon(combat, actingCharacter, summoning, slotLevel, zoneId, ctx.rng);
        if (!result.ok) return fail(result.error);
        ctx.saveCharacter(result.character);
        ctx.saveCombat(result.state);
        return ok(`${actingCharacter.name} casts ${SPELLS[summoning.spell].name}; ${result.cohort.length} creatures enter the encounter.`);
      },
    }),
    order_summons: combatTool({
      description: "Give selected allied summons a shared order during their caster's turn.",
      inputSchema: z.object({ memberIds: z.array(z.string().min(1)).min(1).max(100), order: SummonOrderSchema }),
      resolve: ({ memberIds, order }) => {
        const combat = ctx.combat;
        const caster = combat && currentCombatant(combat);
        if (!combat?.active || !caster || caster.id !== ctx.actingCharacter?.id || !canTakeCombatAction(caster) ||
          pendingCombatReaction(combat) || combat.turn?.pendingAttack || !controlAllows(combat, "bonus-action")) return fail("Wait for the caster's eligible combat turn.");
        const result = orderCombatSummons(combat, caster, memberIds, order, findCharacter(caster.id) ?? undefined);
        if (!result.ok) return fail(result.error);
        ctx.saveCombat(result.state);
        return ok(`${caster.name} orders ${result.members.length} creatures to ${order.kind}.`);
      },
    }),
    resolve_planar_spell: combatTool({
      description: "Resolve a journal spell event, including Astral Projection return or severance, Magic Jar possession or return, or a Contingency trigger or statuette loss. Confirm the scene event and supply the effect ID.",
      inputSchema: z.object({ action: PlanarActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.planarAction || (ctx.combat?.active && action.kind !== "release-contingency")) return fail("Use planar journal effects in exploration.");
        const caster = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        const result = ctx.planarAction(action, caster ?? undefined, ctx.rng);
        return result.ok ? ok(result.log, { planarOutcome: "detail" in result ? result.detail : undefined }) : fail(result.error);
      },
    }),
    resolve_recovery_spell: combatTool({
      description: "Use a journal spell: eat a berry, change Alter Self form, operate or contact a spirit companion, end an awakened charm, or resolve Faithful Hound.",
      inputSchema: z.object({ action: RecoveryActionSchema, casterId: z.string().optional() }),
      resolve: ({ action, casterId }) => {
        if (!ctx.recoveryAction || ctx.combat?.active) return fail("Choose a recovery spell during exploration.");
        const caster = casterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(casterId);
        if (action.kind === "familiar-contact" && options?.freePlayCasterIds &&
          (!caster || !options.freePlayCasterIds.includes(caster.id))) return fail("Choose the hero who declared familiar contact.");
        const result = ctx.recoveryAction(action, caster ?? undefined, ctx.rng);
        return result.ok ? ok(result.log, { recoveryOutcome: "detail" in result ? result.detail : undefined }) : fail(result.error);
      },
    }),
    sustain_spell: combatTool({
      description: "Cast or reuse a sustained combat spell. Give spell and step, and supply an eligible zone, target, mode, or component confirmation where required. Reuse does not spend a slot.",
      inputSchema: SustainedSpellInputSchema,
      resolve: (input) => {
        const caster = ctx.actingCharacter;
        if (!caster || !ctx.combat?.active) return fail("Use a sustained spell on the acting hero's combat turn.");
        const result = resolveSustainedSpell(ctx.combat, caster, input, saveModifierFor, ctx.rng);
        if (!result.ok) return fail(result.error);
        if (result.caster) ctx.saveCharacter(result.caster);
        ctx.saveCombat(result.state);
         return ok(result.summary, { spell: input.spell, targetId: input.targetId, ...result.detail,
           ...(input.metamagic && { metamagic: input.metamagic, sorceryPointsSpent: METAMAGIC[input.metamagic].cost }) });
      },
    }),
    cast_spell: combatTool({
      description:
        "Resolve a known spell, spending its slot and applying its effects. Area spells use zoneId. Group spells use targetIds; Mass Cure Wounds uses both zoneId and targetIds. Magic Missile can also use targetId to focus all darts on one creature.",
      inputSchema: z.object({
         spell: SpellKeySchema.describe("Spell key from the caster's known spell list."),
         metamagic: MetamagicSchema.optional().describe("One learned option for a declared level 0–2 spell. Distant exploration casts use distantFeet in explorationSpell or explorationCantrip."),
         heightenedTargetId: z.string().min(1).max(200).optional().describe("The chosen creature in a Heightened area or multi-target spell."),
         repellingBeams: RepellingBeamsSchema.describe("For Repelling Blast on Eldritch Blast, one push choice per beam in targetIds order."),
         wishDuplicate: SpellKeySchema.optional().describe("For Wish only: a supported combat spell of level 1–8 to duplicate."),
         casterId: z.string().optional().describe("Character id of the hero who declared the spell. Required for shared free-play decisions; omit otherwise."),
         familiarId: z.string().min(1).max(200).optional().describe("In combat, the caster's familiar delivering a supported touch spell to one target."),
        targetId: z
          .string()
          .optional()
          .describe(
            "Combatant id in combat, or character id outside it. Defaults to the caster for healing spells.",
          ),
         zoneId: z.string().min(1).max(80).optional().describe("Center for a radius spell, aim zone for a directional spell, or destination zone for a teleport."),
         additionalLightZones: z.array(z.string().min(1).max(80)).max(3).optional()
           .describe("For Dancing Lights, up to three extra light zones beyond the first zoneId."),
         minorIllusion: MinorIllusionInputSchema.optional().describe("For Minor Illusion, the sound or small object image to place."),
          exemptIds: SpellAreaSchema.shape.exemptIds.describe("Spirit Guardians only: visible creatures to spare."),
           sculptedIds: z.array(z.string().min(1).max(200)).min(1).max(10).optional()
             .describe("For Sculpt Spells, the visible creatures other than the caster that the wizard chose to protect in an instantaneous area evocation."),
           carefulIds: z.array(z.string().min(1).max(200)).min(1).max(20).optional()
             .describe("For Careful Spell, the creatures the sorcerer chose to automatically succeed on their saves."),
          guardianDamageType: SpellAreaSchema.shape.guardianDamageType.describe("Spirit Guardians only: radiant for good or neutral casters, necrotic for evil."),
          areaPlacement: AreaPlacementSchema.optional().describe("Additional consecutive wall zones, Fire Storm cubes, or Meteor Swarm impact zones. For Wall of Fire, hotZones lists nearby zones on the chosen side."),
         explorationCantrip: ExplorationCantripSchema.optional().describe(
           "One declared scene effect for Druidcraft, Prestidigitation, Thaumaturgy, Mage Hand, or Mending. Check range, target, and timing before calling.",
         ),
         explorationSpell: ExplorationSpellCastSchema.optional().describe(
           "For supported leveled exploration spells. Describe an established public scene target and honor whether the player declared a ritual.",
         ),
         revival: RevivalDetailsSchema.optional(),
         greaterRestoration: GreaterRestorationChoiceSchema.optional(),
         componentsConfirmed: z.literal(true).optional().describe("Confirm the component for Greater Restoration or combat True Seeing."),
         sizeChange: SizeChangeSchema.optional().describe("Choose enlarged or reduced for Enlarge/Reduce."),
         moveSpiritualWeapon: z.literal(true).optional().describe("Use a bonus action to move or attack with the existing Spiritual Weapon without casting again."),
         dispelArea: SpellAreaSchema.pick({ spell: true, sourceId: true, originId: true }).optional()
           .describe("Target an existing encounter area with Dispel Magic; omit individual target and zoneId."),
        companionId: z.string().min(1).max(200).optional().describe("One adjacent willing ally to bring along with Dimension Door."),
        upcastDamageType: DamageTypeSchema.optional().describe("For an upcast Flame Strike, choose fire or radiant for its extra dice. Defaults to fire."),
         condition: BlindnessDeafnessChoiceSchema.optional().describe("For Blindness/Deafness, choose blinded or deafened. Defaults to blinded."),
         control: ControlCastSchema.optional(),
        restoreCondition: RestorableConditionSchema.optional().describe("For Lesser Restoration, choose one condition to end."),
         energyType: EnergyDamageTypeSchema.optional().describe("Resistance for Protection from Energy, or fire/cold resistance for Fire Shield."),
         targetIds: z.array(z.string().min(1)).min(1).max(MAX_HEALING_TARGETS).optional()
           .describe("Selected creatures for a group spell, or one entry per ray or dart. Rays and darts may repeat targets."),
         healingAllocations: HealingAllocationsSchema.optional().describe("For Mass Heal only: split up to 700 HP among visible targets."),
        slotLevel: z
          .number()
          .int()
          .min(1)
          .max(9)
          .optional()
          .describe(
            "Spend a higher-level slot to upcast. Defaults to the spell's own level.",
          ),
        advantage: z
          .boolean()
          .optional()
          .describe("True to roll a spell attack with advantage."),
      }),
            resolve: ({ spell: castKey, metamagic, heightenedTargetId, repellingBeams, wishDuplicate, casterId, familiarId, targetId, targetIds, healingAllocations, zoneId, additionalLightZones, minorIllusion, exemptIds,
            guardianDamageType, areaPlacement, sculptedIds, carefulIds, explorationCantrip, explorationSpell,
           companionId, slotLevel, upcastDamageType, condition, control, restoreCondition, energyType, revival, greaterRestoration,
          componentsConfirmed, sizeChange, moveSpiritualWeapon, dispelArea: dispelAreaInput, advantage }) => {
        const casterIds = ctx.combat?.active ? undefined : options?.freePlayCasterIds;
        if (casterIds && (!casterId || !casterIds.includes(casterId))) {
          return fail("Choose the character id of a hero who declared this spell in the current round.");
        }
        if (!casterIds && casterId && casterId !== ctx.actingCharacter?.id) {
          return fail("Only the acting character can cast this spell.");
        }
         const character = casterIds && casterId ? findCharacter(casterId) : ctx.actingCharacter;
        if (!character || character.hp <= 0) {
          return fail(
            "No conscious player character is taking this turn, so no spell can be cast.",
          );
        }
         if (character.supplies?.contactMadness) return fail("The caster cannot act until Contact Other Plane's madness ends.");
           if (castKey === "wish" ? (!wishDuplicate || !ctx.combat?.active || !wishCanDuplicate(SPELLS[wishDuplicate]) ||
             slotLevel !== undefined || explorationSpell || explorationCantrip) : wishDuplicate !== undefined) {
             return fail("Wish duplicates a supported combat spell of 8th level or lower using a ninth-level slot.");
           }
             const spellKey = wishDuplicate ?? castKey;
             const thiefOfFiveFates = castKey === "bane" && hasThiefOfFiveFates(character);
             if (thiefOfFiveFates && character.supplies?.thiefOfFiveFatesSpent) {
               return fail("Thief of Five Fates is spent until your next long rest.");
             }
             const atWillSpell = !wishDuplicate && atWillInvocationSpells(character, "combat").find(({ key }) => key === spellKey);
              if (atWillSpell && ((!ctx.combat?.active && !explorationSpell) || options?.readySpell || options?.releasedSpell ||
                slotLevel !== undefined || (targetId && targetId !== character.id))) {
                return fail(`${atWillSpell.name} through an Eldritch Invocation targets yourself and uses no spell slot.`);
             }
             const baseSpell = atWillSpell || spellForCaster(character, SPELLS[spellKey]);
             const explorationMetamagic = metamagic && !ctx.combat?.active && (explorationSpell || explorationCantrip);
              let spell: Spell | undefined = baseSpell;
              if (metamagic && !explorationMetamagic) {
                spell = options?.readySpell || options?.releasedSpell
                  ? readyMetamagicSpell(character, baseSpell, metamagic, options?.releasedSpell)
                  : canUseMetamagic(character, baseSpell, metamagic, false, slotLevel);
              }
             if (!spell || (metamagic && !explorationMetamagic && (!ctx.combat?.active || wishDuplicate ||
                explorationSpell || explorationCantrip || dispelAreaInput || moveSpiritualWeapon))) {
               return fail("Choose a learned Metamagic option you can afford and use with this spell.");
            }
              const castSpell = metamagic ? spell : SPELLS[castKey];
              if (familiarId && (!ctx.combat?.active || metamagic || wishDuplicate || explorationSpell || explorationCantrip)) {
                return fail("Choose an on-turn touch spell for familiar delivery in combat.");
              }
              if (!ctx.combat?.active && (character.supplies?.permanentForm ||
                !canCastInForm(character, character.supplies?.carriedWildShape, castSpell))) {
                return fail("Revert from the current form before casting this spell.");
              }
             const hasVoice = metamagic !== "subtle" && hasVerbalComponent(castSpell, character);
            const readyTrigger = options?.readySpell?.trigger;
            const readyDistance = options?.readySpell?.enemyTurnWithinFeet;
            const readyEntryDistance = options?.readySpell?.enemyEntersWithinFeet;
            const readyCastDistance = options?.readySpell?.enemyCastsWithinFeet;
            const readyAttackDistance = options?.readySpell?.enemyAttacksWithinFeet;
            const released = options?.releasedSpell;
            const readiedMetamagic = ReadiedMetamagicSchema.safeParse(metamagic).data;
            const releasedMetamagic = released ? readiedMetamagic : undefined;
            const castVerb = released ? "releases" : "casts";
            if ((readyTrigger || released) && (wishDuplicate || !ReadiedSpellKeySchema.safeParse(spellKey).success)) {
              return fail("Choose a supported single-target spell to Ready.");
            }
           if (formSpells.some((key) => key === spellKey)) return fail(`Use the form spell action for ${spell.name}.`);
          if ((!control && needsControlChoice(spell.key)) || (control && control.kind !== spell.key)) {
            return fail("Supply matching control options for Command, Bestow Curse, Contagion, or Flesh to Stone.");
          }
         if (SustainedSpellKeySchema.safeParse(spell.key).success) return fail(`Use the dedicated sustained-spell action for ${spell.name}.`);
           if ((exemptIds !== undefined && spell.key !== "prismatic_wall" || guardianDamageType !== undefined) && spell.key !== "spirit_guardians") {
             return fail("Only Spirit Guardians and Prismatic Wall take exemptions. Only Spirit Guardians takes a damage type.");
          }
           if (areaPlacement && !spell.areaShape && !["forcecage", "reverse_gravity", "storm_of_vengeance"].includes(spell.key)) {
             return fail(`${spell.name} does not take area options.`);
           }
         if (Boolean(sizeChange) !== (spellKey === "enlarge_reduce")) return fail("Choose enlarge or reduce only for Enlarge/Reduce.");
         if (spell.key === "message") return fail("Use the Message panel to send a private whisper to another seat.");
         if (explorationCantrip && !spell.explorationEffects) return fail(`${spell.name} does not have an exploration cantrip effect.`);
          if (explorationSpell && !spell.ritual && !spell.exploration && !SCENE_MAGIC_SPELLS.has(spell.key)) return fail(`${spell.name} does not accept a leveled exploration effect.`);
           if (Boolean(revival) !== Boolean(spell.revival)) return fail("Specify confirmed revival details only for a revival spell.");
           if (revival && Boolean(revival.newLineage) !== (spell.key === "reincarnate")) {
             return fail("Choose a supported new lineage only for Reincarnate.");
           }
          if (moveSpiritualWeapon && spell.key !== "spiritual_weapon") return fail("Only Spiritual Weapon accepts a move command.");
          if (greaterRestoration && spell.key !== "greater_restoration") return fail("Only Greater Restoration takes a restoration choice.");
           const needsConfirmation = defensiveCastConfirmation[spell.key];
           if (componentsConfirmed && !needsConfirmation && spell.key !== "greater_restoration" && spell.key !== "true_seeing") {
             return fail("This spell does not take a component confirmation here.");
           }
            if (needsConfirmation && !componentsConfirmed && !wishDuplicate) return fail(`Confirm with the DM: ${needsConfirmation}`);
           if (!ctx.combat?.active && (needsConfirmation || ["sanctuary", "resilient_sphere", "antilife_shell", "dispel_evil_and_good",
             "wall_of_force", "globe_of_invulnerability", "compulsion", "delayed_blast_fireball", "earthquake",
              "prismatic_spray", "reverse_gravity", "storm_of_vengeance", "time_stop", "wall_of_ice", "prismatic_wall"].includes(spell.key))) {
             return fail(`${spell.name} uses structured combat.`);
           }
           if (spell.key === "arcane_hand" || spell.key === "telekinesis") return fail(`Use the battlefield magic action for ${spell.name}.`);
         if (additionalLightZones && spell.key !== "dancing_lights") return fail(`${spell.name} does not place lights.`);
         if (Boolean(minorIllusion) !== (spell.key === "minor_illusion")) {
           return fail(minorIllusion ? `${spell.name} does not create an illusion.` : "Choose a sound or image for Minor Illusion.");
         }
        if (companionId && !spell.teleport?.companion) return fail(`${spell.name} cannot bring a companion.`);
        if (condition && spellKey !== "blindness_deafness") return fail(`${spell.name} does not choose a condition.`);
        if (restoreCondition && spell.resolution !== "restore") return fail(`${spell.name} does not choose a condition to remove.`);
         if (spell.key === "fire_shield" ? energyType !== "cold" && energyType !== "fire"
           : Boolean(energyType) !== (spell.key === "protection_from_energy")) {
          return fail(energyType ? `${spell.name} does not choose an energy type.` : "Choose an energy type for Protection from Energy.");
        }
        if (spell.castingTime === "reaction") return fail(`${spell.name} must be cast through its reaction prompt.`);
         const known = [...characterSpells(character), ...(atWillSpell ? [atWillSpell] : []),
           ...(thiefOfFiveFates ? [SPELLS.bane] : []), ...(!ctx.combat?.active && explorationSpell
           ? explorationSpell.ritual ? bookRituals(character) : atWillInvocationSpells(character)
           : [])];
          if (!released && !known.some((candidate) => candidate.key === castKey)) {
          return fail(
            known.length
              ? `${character.name} does not have ${spell.name} prepared. Available spells: ${known.map((knownSpell) => knownSpell.name).join(", ")}.`
              : `${character.name} (${character.className}) cannot cast spells.`,
          );
        }

            let combat = ctx.combat?.active ? ctx.combat : null;
            if (repellingBeams && (!combat || readyTrigger || !validRepellingBeams(combat, character, spell.key, targetIds, repellingBeams))) {
             return fail("Repelling Blast requires a learned invocation and one push choice per Eldritch Blast beam on a positioned encounter.");
           }
            const spellcaster = combat && (released ? findCombatant(character.id) : currentCombatant(combat));
            const familiar = familiarId && combat && spellcaster && !readyTrigger && !released ?
              touchSpellFamiliars(combat, spellcaster, spell).find(({ id }) => id === familiarId) : undefined;
            if (familiarId && !familiar) return fail("Choose your available familiar within 100 feet to deliver this touch spell.");
           if ((readyTrigger || released) && (!combat || !spellcaster || !character.playerId || combat.timeStop)) {
             return fail("Readied spells require an eligible player hero in combat outside stopped time.");
           }
           if ((readyDistance || readyEntryDistance || readyCastDistance || readyAttackDistance) && (!combat?.layout || !spellcaster?.zoneId)) {
             return fail("Automatic Ready triggers require a position on the encounter map.");
           }
           if (dispelAreaInput && ((spell.key !== "dispel_magic" && spell.key !== "disintegrate") || !combat || targetId || targetIds || zoneId)) {
            return fail("Use Dispel Magic without creature or zone arguments to target an active area spell.");
          }
          if (spell.key === "spiritual_weapon") {
            if (!combat || targetIds || explorationSpell || healingAllocations) return fail("Spiritual Weapon uses an encounter zone and an optional creature.");
            const result = resolveSpiritualWeapon(combat, character, { moving: Boolean(moveSpiritualWeapon), zoneId, targetId, slotLevel }, ctx.rng);
            if (!result.ok) return fail(result.error);
            ctx.saveCombat(result.state);
            if (result.caster) ctx.saveCharacter({ ...(findCharacter(character.id) ?? character), slotsUsed: result.caster.slotsUsed });
            return ok(result.summary, { spell: spell.key, targetId, attack: result.attack, damage: result.damage });
          }
          if (spell.revival && revival && !combat) {
            if (!targetId || targetIds || zoneId || healingAllocations || !ctx.castExplorationRevival) return fail("Choose one dead hero in the current scene.");
            const level = slotLevel ?? spell.level;
            const revived = ctx.castExplorationRevival(character, targetId, spell, level, revival);
            if (!revived.ok) return fail(revived.error);
            return ok(`${character.name} casts ${spell.name}. ${revived.patient.name} returns to life with ${revived.patient.hp} HP.`,
              { spell: spell.key, slotLevel: level, targetId, targetHp: revived.patient.hp, castingMinutes: revived.castingMinutes });
          }
          if (spell.revival?.castingMinutes) return fail(`${spell.name} requires an hour outside combat.`);
         if (spell.key === "prayer_of_healing") {
           if (combat || !ctx.castExplorationPrayer) return fail("Prayer of Healing requires ten uninterrupted minutes during exploration.");
           if (!targetIds || targetId || zoneId || healingAllocations) return fail("Choose up to six visible heroes in this scene.");
           const cast = ctx.castExplorationPrayer(character, targetIds, slotLevel ?? 2, ctx.rng);
           if (!cast.ok) return fail(cast.error);
           const summary = cast.restored.map(({ name, recovered }) => `${name} regains ${recovered} HP.`).join(" ");
           return ok(`${character.name} spends 10 minutes casting Prayer of Healing. ${summary}${describeBlessedHealer(character.name, cast.blessedHealer)}`,
             { spell: spell.key, slotLevel: slotLevel ?? 2, healing: cast.roll, targets: cast.restored, blessedHealer: cast.blessedHealer });
         }
         if (spell.key === "mass_heal") {
           if (!combat || !healingAllocations || targetId || targetIds || zoneId) return fail("Allocate up to 700 HP among visible combatants for Mass Heal.");
         } else if (healingAllocations) return fail("Only Mass Heal uses a healing allocation.");
          if (spell.ritual || (spell.exploration && (!combat || !supportsCombatSpell(spell))) ||
           spell.key === "speak_with_dead" || (!combat && SCENE_MAGIC_SPELLS.has(spell.key))) {
          if (combat) return fail(`${spell.name} is resolved during exploration.`);
          if (!explorationSpell || targetId !== undefined || targetIds !== undefined || zoneId !== undefined) {
            return fail(`Describe a scene target for ${spell.name} using explorationSpell.`);
          }
          if (!ctx.castExplorationSpell) return fail("Exploration spellcasting needs an active campaign.");
            const cast = ctx.castExplorationSpell(character, spell, explorationSpell, slotLevel, ctx.rng, metamagic);
          if (!cast.ok) return fail(cast.error);
           const timing = cast.atWill ? " at will (no slot)" : explorationSpell.ritual ? ` as a ritual (${cast.castingMinutes} min, no slot)`
            : ` using a level ${cast.slotLevel} slot${cast.castingMinutes ? ` (${cast.castingMinutes} min)` : ""}`;
            const dispel = cast.dispel && (cast.dispel.wardPart
              ? `The ward's ${cast.dispel.wardPart} component ${cast.dispel.ended ? "ends" : "remains active"}.`
              : ` ${SPELLS[cast.dispel.spell].name} ${cast.dispel.ended ? "ends" : "remains active"}.`);
           const details = [dispel?.trim(), cast.waterEffect, cast.constructionEffect,
               cast.journey.summary, cast.environmentSummary,
               cast.falseLife && `${character.name} ${cast.falseLife.kept ? "keeps" : "gains"} ${cast.falseLife.amount} temporary HP (${cast.falseLife.roll.total} rolled).`,
               cast.planarSummary, cast.recoverySummary, cast.summonSummary, ...cast.chestLosses,
               explorationSpell.cureContactMadnessId && "The target recovers from Contact Other Plane.",
               explorationSpell.reduceExhaustionId && "The target loses one level of exhaustion.",
               cast.restoredEnchantment && `${SPELLS[cast.restoredEnchantment].name} is reversed on the target.`,
              cast.journey.travelResult?.teleport?.damageRolls.length &&
               `Mishaps deal ${cast.journey.travelResult.teleport.damageRolls.map(({ total }) => total).join(" + ")} force damage to each traveler or the object.`,
             cast.suppressedLock && `Arcane Lock on ${cast.suppressedLock.target} is suppressed for 10 minutes.`,
             cast.sanctumDays === 365 && "A year of daily castings makes the sanctum permanent."].filter(Boolean).join(" ");
             const magicNote = metamagic === "distant" ? ` Distant Spell extends its range to ${distantExplorationRange(spell)} feet.`
               : metamagic === "extended" ? " Extended Spell doubles its duration."
              : metamagic === "subtle" ? isSubtleCastingUnnoticeable(spell, metamagic)
                ? " Subtle Spell makes the casting imperceptible." : " Subtle Spell removes verbal and somatic components; material components still apply." : "";
              const delivery = explorationSpell.familiarJump || explorationSpell.familiarDelivery ? " through their familiar" : "";
             return ok(`${character.name} casts ${spell.name}${delivery}${timing}.${magicNote}${details ? ` ${details}` : ""}`, {
            spell: spell.key, target: cast.suppressedLock?.target ?? explorationSpell.target, slotLevel: cast.slotLevel, ritual: Boolean(explorationSpell.ritual),
              castingMinutes: cast.castingMinutes, completedMinute: cast.completedMinute, effect: cast.effect, rule: spell.description,
               ...(cast.atWill && { atWill: true }),
               ...(cast.falseLife && { falseLife: cast.falseLife }),
              ...(metamagic && { metamagic, sorceryPointsSpent: METAMAGIC[metamagic].cost }),
             ...(cast.dispel && { dispel: cast.dispel }), ...(explorationSpell.questions && { questions: explorationSpell.questions }),
             ...(cast.auguryReading && { auguryReading: cast.auguryReading }),
             ...(cast.divinationReading && { divinationReading: cast.divinationReading }),
             ...(cast.communeSilent && { communeSilent: true }),
             ...(cast.sendingDelivered !== undefined && { sendingDelivered: cast.sendingDelivered }),
             ...(cast.waterEffect && { waterEffect: cast.waterEffect }),
             ...(cast.checkDc !== undefined && { checkDc: cast.checkDc }),
             ...(cast.suppressedLock && { suppressedLock: cast.suppressedLock }),
             ...(cast.sanctumDays && { sanctumDays: cast.sanctumDays }),
             ...(cast.journey.travelResult && { journey: cast.journey.travelResult }),
              ...(cast.jump && { jump: cast.jump }),
               ...(cast.influenceResults && { influenceOutcome: cast.influenceResults }),
               ...(cast.sceneMagicOutcome !== undefined && { sceneMagicOutcome: cast.sceneMagicOutcome }),
              ...(cast.planarDetail !== undefined && { planarOutcome: cast.planarDetail }),
              ...(cast.auraDays && { auraDays: cast.auraDays }),
          });
        }
        if (spell.explorationEffects) {
          if (combat) return fail(`${spell.name}'s scene effects are resolved during exploration.`);
          if (slotLevel !== undefined) return fail("Cantrips do not use a spell slot.");
          if (targetId !== undefined || targetIds !== undefined || zoneId !== undefined) {
            return fail(`Describe the scene target in the ${spell.name} effect instead of passing a creature or zone id.`);
          }
          if (!explorationCantrip || !spell.explorationEffects.includes(explorationCantrip.effect)) {
            return fail(`Choose one supported effect for ${spell.name}: ${spell.explorationEffects.join(", ")}.`);
          }
            const { effect, detail, carriedPounds, breakInches, distantFeet, familiarDelivery } = explorationCantrip;
           if (metamagic && !canUseExplorationMetamagic(character, spell, metamagic)) {
             return fail("Choose a learned Metamagic option you can afford for this exploration cantrip.");
           }
            const rangeError = distantExplorationTargetError(spell, metamagic, distantFeet);
            if (rangeError) return fail(rangeError);
            if (familiarDelivery) {
              if (!ctx.validateExplorationFamiliar || metamagic === "distant") return fail("Familiar delivery needs a campaign touch cast without Distant Spell.");
              const error = ctx.validateExplorationFamiliar(character, spell, familiarDelivery);
              if (error) return fail(error);
            }
          if (spellKey === "mage_hand") {
            if (carriedPounds === undefined) return fail("Specify the weight Mage Hand would carry, or 0 if it carries nothing.");
            if (carriedPounds > 10) return fail("Mage Hand cannot carry more than 10 pounds.");
          } else if (carriedPounds !== undefined) return fail("Carried weight is only used for Mage Hand.");
          if (spellKey === "mending") {
            if (breakInches === undefined) return fail("Specify the longest dimension of the break or tear in inches.");
            if (breakInches > 12) return fail("Mending cannot repair a break or tear longer than 1 foot.");
           } else if (breakInches !== undefined) return fail("Break dimensions are only used for Mending.");
           if (effect === "weather") {
             return ok(`${character.name} casts Druidcraft. A fleeting sign shows the next 24 hours of local weather: ${detail}`, {
               spell: spellKey, effect, detail, range: spell.range, castingTime: spell.castingTime, forecastHours: 24, signRounds: 1,
             });
           }
            const { label, rule: baseRule } = EXPLORATION_CANTRIP_EFFECTS[effect];
            const rule = familiarDelivery && spellKey === "mending"
              ? "The familiar touches the object throughout the uninterrupted 1-minute cast. Repair one break or tear no more than 1 foot long without restoring lost magic or creature HP."
              : baseRule;
            if (metamagic) {
              const supplies = characterSupplies(character);
              const cost = METAMAGIC[metamagic].cost;
              const range = metamagic === "distant" ? `${distantExplorationRange(spell)} feet` : spell.range;
              const note = metamagic === "distant" ? ` (${range})`
                : isSubtleCastingUnnoticeable(spell, metamagic) ? " (imperceptible casting)" : " (material components still apply)";
              ctx.saveCharacter({ ...character, supplies: { ...supplies, revision: supplies.revision + 1,
                sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + cost } });
              return ok(`${character.name} casts ${spell.name}${familiarDelivery ? " through their familiar" : ""} with ${METAMAGIC[metamagic].name}${note}: ${label.toLowerCase()} (${detail}).`, {
                spell: spellKey, ...explorationCantrip, rule: spellKey === "mending" && metamagic === "distant"
                  ? "Spend 1 uninterrupted minute mending one break or tear no more than 1 foot long." : rule,
               range, castingTime: spell.castingTime, metamagic, sorceryPointsSpent: cost,
             });
           }
           return ok(`${character.name} casts ${spell.name}${familiarDelivery ? " through their familiar" : ""}: ${label.toLowerCase()} (${detail}).`,
            { spell: spellKey, ...explorationCantrip, rule, range: spell.range, castingTime: spell.castingTime });
        }
        if (spell.temporaryHp && !combat) return fail(`${spell.name}'s temporary hit points are tracked during combat only.`);
         if (!combat && (spell.key === "mirror_image" || spell.key === "harm" || spell.key === "fire_shield")) return fail(`${spell.name} is tracked in combat.`);
           if (["protection_from_poison", "death_ward", "mage_armor", "darkvision", "see_invisibility", "acid_arrow", "freedom_of_movement"].includes(spell.key) && !combat) {
          return fail(`${spell.name} is tracked during combat only.`);
        }
        if (spell.resolution === "restore" && !combat) return fail(`${spell.name} needs a tracked combat condition to remove.`);
        if (pendingCombatReaction(combat)) return fail("Resolve the pending attack reaction first.");
        const focusedDarts = spell.group?.kind === "darts" && targetId !== undefined && !targetIds;
         if (spell.group && !readyTrigger) {
          if (!combat && !focusedDarts) return fail(`${spell.name} uses structured targets during combat.`);
          if (!focusedDarts && (!targetIds || targetId !== undefined)) return fail(`Choose a target list for ${spell.name}.`);
        } else if (targetIds !== undefined) {
          return fail(`${spell.name} does not take a target list.`);
        }
        if ((spell.concentration || spell.key === "vicious_mockery") && !combat) return fail(`${spell.name} is tracked during combat only.`);
        const legacySingleTarget = (spell.key === "burning_hands" || spell.key === "thunderwave") && !combat?.layout && !!targetId && !zoneId;
        const zoneSpell = spellUsesZones(spell) && !legacySingleTarget;
        const zoneLabel = spell.teleport ? "destination zone" : spell.directionalArea ? "aim zone" : "center zone";
        if (zoneSpell) {
          if (!combat?.layout) return fail(`${spell.name} needs a positioned encounter.`);
           if (readyTrigger ? zoneId !== undefined || targetId !== undefined : !zoneId || targetId !== undefined) {
            return fail(`Choose a valid ${zoneLabel} for ${spell.name}, without an individual target.`);
          }
        } else if (zoneId !== undefined) {
          return fail(`${spell.name} does not target a zone.`);
        }
        let spentTurn: CombatTurn | undefined;
        if (combat) {
           const current = spellcaster;
           if (current && current.id !== character.id) {
            return fail(
              `It is ${current.name}'s turn (${current.id}), not ${character.name}'s.`,
            );
          }
            if (!current || !canTakeCombatAction(current)) return fail("The caster cannot act on this turn.");
              if (!released && !controlAllows(combat, castSpell.castingTime === "bonus action" ? "bonus-action" : "spell")) {
              return fail("The spell controlling this turn prevents spellcasting.");
            }
             if (!released && combatConditions(current).includes("feebleminded")) return fail("Feeblemind prevents spellcasting.");
             if (!released && antimagicAt(combat, current.zoneId)) return fail("Antimagic Field prevents spellcasting here.");
              if (!released && isSilenced(combat, current) && hasVoice) {
             return fail(`${spell.name} has a verbal component and cannot be cast inside Silence.`);
           }
          if (current.rage) return fail("A raging character cannot cast spells.");
           if (!released && !canCastInForm(character, current.wildShape, castSpell)) return fail("Revert from Wild Shape before casting this spell.");
          const turn = combatTurn(combat);
          const pending = turn.pendingAttack;
          const damageId = options?.spellAttack?.damageId;
          if (damageId && (!pending?.damage || pending.id !== damageId || pending.targetId !== targetId ||
              pending.spell?.key !== spellKey || pending.spell.slotLevel !== slotLevel ||
              pending.spell.metamagic !== metamagic || pending.spell.familiarId !== familiarId)) {
            return fail("That spell is no longer waiting for damage.");
          }
           if (!released) {
             const spent = spendCombatAction(damageId ? { ...turn, pendingAttack: undefined } : turn, castSpell);
             if (!spent.ok) return fail(spent.error);
              spentTurn = spent.turn;
           }
        }

          const needsTarget = spell.resolution !== "utility" && !zoneSpell && !spell.group && !healingAllocations && !dispelAreaInput;
         const defaultSelf = !zoneSpell && !spell.group && !healingAllocations && (spell.resolution === "heal" || spell.key === "produce_flame" ||
          (spell.resolution === "ward" && spell.key !== "true_strike"));
         const target = targetId ?? (!readyTrigger && defaultSelf ? character.id : null);
         const holdingFlame = spell.key === "produce_flame" && target === character.id;
          if (released && target === character.id && !["heal", "ward", "restore"].includes(spell.resolution)) {
           return fail("Choose another creature for the held spell.");
         }
         if (!readyTrigger && needsTarget && !target) {
          return fail(
            `Choose a target for ${spell.name}. Available ids: ${validTargetIds()}.`,
          );
        }
        if (target) {
          const exists = ctx.combat?.active
            ? findCombatant(target)
            : findCharacter(target);
          if (!exists) {
            return fail(
              `Unknown target "${target}". Available ids: ${validTargetIds()}.`,
            );
          }
           if (exists.hp <= 0 && spell.resolution !== "revive" &&
            (("kind" in exists && exists.kind === "monster") || lifeAtZero(exists)?.status === "dead")) {
             return fail("Choose a living target for this spell.");
          }
        }

        if (combat && target) {
            const caster = familiar ?? spellcaster;
            const defender = findCombatant(target);
          if (defender && (spell.key === "hunters_mark" || spell.key === "harm" || spell.key === "haste" || spell.key === "enlarge_reduce") &&
            (defender.hp <= 0 || (spell.key === "harm" && defender.wildShape))) return fail("Choose a conscious target; Harm needs its normal form.");
           if (!caster || !defender || (spell.resolution === "revive" ? defender.kind !== "pc" || defender.withdrawn
             : familiar ? familiarTouchBlocker(combat, familiar, defender, spell) : !canTargetCombatant(combat, caster, defender, spell))) {
            return fail(`${spell.name} cannot reach or see its target.`);
          }
          if (spell.resolution === "heal" && isUndeadOrConstruct(defender)) {
            return fail(`${spell.name} cannot heal undead or constructs.`);
          }
          const distance = encounterEffectDistance(combat, caster, defender);
          const range = spellRangeFeet(spell);
          if (distance !== null && range === null) {
            return fail(`${spell.name} needs area adjudication on a positioned encounter.`);
          }
          if (distance !== null && range !== null && distance > range) {
            return fail(`${spell.name}'s target is out of range.`);
          }
        }

         let slotUsed = 0;
         let slotsRemaining: number | null = null;
         let spentCaster: Character | undefined;
          const arcanum = mysticArcanumStatus(character, castSpell);
        if (spell.level === 0 && slotLevel !== undefined) {
          return fail("Cantrips do not use a spell slot.");
        }
         if (released) {
           slotUsed = slotLevel ?? 0;
          } else if (spell.level > 0 && !atWillSpell) {
            const level = wishDuplicate ? 9 : slotLevel ?? (character.className === "warlock" && !arcanum
             ? maxSpellLevelFor("warlock", character.level) : spell.level);
          if (level < spell.level) {
            return fail(
              `${spell.name} is a level ${spell.level} spell; it cannot be cast with a level ${level} slot.`,
            );
          }
            const spent = arcanum ? spendMysticArcanum(character, castSpell, level) : spendSpellSlot(character, level);
           if (!spent.ok) return fail(spent.error);
           spentCaster = spent.character;
          slotUsed = level;
          slotsRemaining = spent.remaining;
        }

         if (readyTrigger && combat && spellcaster && spentTurn) {
           const unnoticeable = isSubtleCastingUnnoticeable(spell, metamagic);
           const offered = !options?.counteredCast && !unnoticeable && offerCounterspellPrompt(combat, spellcaster, {
             spell: spellKey, slotLevel: slotUsed, spellTargetId: character.id,
             heroCast: { targetIds: [character.id], readyTrigger, readyEnemyTurnWithinFeet: readyDistance,
               readyEnemyEntersWithinFeet: readyEntryDistance, readyEnemyCastsWithinFeet: readyCastDistance,
               readyEnemyAttacksWithinFeet: readyAttackDistance, metamagic },
           }, (candidate) => {
             const observer = findCharacter(candidate.id);
             return Boolean(observer?.playerId && counterspellSlots(observer).length);
           });
           if (offered) {
             ctx.saveCombat(offered.state);
             return ok(offered.log!, { spell: spellKey, pendingCounterspell: true });
           }
           const interrupted = options?.counteredCast === "interrupted";
           const concentration = interrupted ? spellcaster.concentration : {
             id: randomId(), spell: ReadiedSpellKeySchema.parse(spellKey), targetId: character.id,
             expiresRound: combat.round + 1, saveModifier: savingThrowModifier(character, "con", spellcaster),
             slotLevel: slotUsed || undefined, readiedTrigger: readyTrigger, readiedEnemyTurnWithinFeet: readyDistance,
             readiedEnemyEntersWithinFeet: readyEntryDistance,
             readiedEnemyCastsWithinFeet: readyCastDistance,
             readiedEnemyAttacksWithinFeet: readyAttackDistance, readiedMetamagic,
           };
           const exposed = breakInvisibility({ ...spellcaster, concentration });
           const actor = unnoticeable ? exposed : revealCombatant(exposed);
           ctx.saveCombat(reconcileSpellConditions({ ...combat, turn: spentTurn, combatants: combat.combatants.map((entry) =>
             entry.id === actor.id ? interrupted ? actor : { ...actor, readiedAttack: undefined, readiedMove: undefined } : entry) }));
           if (spentCaster || readiedMetamagic) {
             const current = findCharacter(character.id) ?? character;
             const supplies = characterSupplies(current);
             ctx.saveCharacter({ ...current, slotsUsed: spentCaster?.slotsUsed ?? current.slotsUsed,
               ...(readiedMetamagic && { supplies: { ...supplies, revision: supplies.revision + 1,
                 sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + METAMAGIC[readiedMetamagic].cost } }),
             });
           }
           return ok(interrupted ? `${character.name}'s ${spell.name} is interrupted.`
             : `${character.name} casts ${spell.name}${readiedMetamagic ? ` with ${METAMAGIC[readiedMetamagic].name}` : ""} and holds it: “${readyTrigger}”`,
           { spell: spellKey, slotLevel: slotUsed, ...(readiedMetamagic && { metamagic: readiedMetamagic, sorceryPointsSpent: 1 }),
             ...(interrupted ? { interrupted } : { readied: true }) });
         }

          const damageHits: { targetId: string; damage?: number }[] = [];
          const attackFocus = spell.resolution === "attack" && directDamageSpell(spell);
          const damageTarget = (...args: Parameters<typeof applyTargetDamage>) => {
            if (attackFocus) args[4] = { ...args[4], deferFocus: true };
           const hit = applyTargetDamage(...args);
           if (hit && combat) damageHits.push({ targetId: args[0], damage: hit.damage });
            return hit;
          };
         const finish = (summary: string, extra: Record<string, unknown>, updatedCombat = ctx.combat) => {
           if ((spentTurn || released) && updatedCombat?.active) {
            const next = {
                ...updatedCombat, turn: !spentTurn || spell.key === "time_stop" ? updatedCombat.turn :
                 { ...spentTurn, ...(updatedCombat.turn?.hazardEntries && { hazardEntries: updatedCombat.turn.hazardEntries }) },
               combatants: updatedCombat.combatants.map((actor) => {
                  if (!wishDuplicate && slotUsed > spell.level) {
                   const before = combat?.combatants.find(({ id }) => id === actor.id);
                   const stamp = <T extends { spell: string; slotLevel?: number }>(after: T, previous?: readonly T[]) =>
                     after.spell === spell.key && !previous?.includes(after) ? { ...after, slotLevel: slotUsed } : after;
                   actor = { ...actor, timedEffects: actor.timedEffects?.map((effect) => stamp(effect, before?.timedEffects)),
                     spellConditions: actor.spellConditions?.map((effect) => stamp(effect, before?.spellConditions)),
                     concentration: actor.concentration && stamp(actor.concentration, before?.concentration ? [before.concentration] : []) };
                 }
                 if (familiar && actor.id === familiar.id && options?.counteredCast !== "interrupted") {
                   const newInvisibility = spell.key === "invisibility" ?
                     updatedCombat.combatants.find(({ id }) => id === character.id)?.concentration?.id : undefined;
                   const delivered = breakInvisibility({ ...actor, reactionSpent: true }, newInvisibility);
                   return spell.resolution === "attack" ? revealCombatant(breakSanctuary(delivered)) : delivered;
                 }
                 if (actor.id !== character.id) return actor;
                  const newInvisibility = spell.key === "invisibility" ? actor.concentration?.id : undefined;
                   const hostile = updatedCombat.combatants.some((recipient) => partySide(recipient) !== partySide(actor) &&
                     (recipient.id === target || targetIds?.includes(recipient.id)));
                    const harmful = options?.counteredCast !== "interrupted" && !holdingFlame && (spell.resolution === "attack" ||
                      (hostile && !["heal", "restore", "revive", "stabilize"].includes(spell.resolution)) ||
                     (zoneSpell && Boolean(spell.damage || spell.condition || spell.areaEffect?.spell === "wall_of_fire")));
                   const visibleActor = breakInvisibility(harmful ? breakSanctuary(actor) : actor, newInvisibility);
                   const revealed = (!released && metamagic !== "subtle" && hasVerbalComponent(spell, character)) ||
                     spell.resolution === "attack" ? revealCombatant(visibleActor) : visibleActor;
                 const defender = target && combat ? combat.combatants.find(({ id }) => id === target) : undefined;
                 if (spell.resolution !== "attack" || holdingFlame || options?.counteredCast === "interrupted") return revealed;
                const attacked = combat && defender ? consumeTrueStrike(combat, revealed, defender) : revealed;
                return clearMockery(spell.key === "produce_flame" ? { ...attacked, produceFlameExpiresRound: undefined } : attacked);
              }),
            };
             const visible = spell.key === "light" || spell.key === "produce_flame" || spell.key === "dancing_lights" ? updateHiding(next) : next;
              for (const hit of !spellUsesAttackSequence(spell) && Array.isArray(extra.targets) ? extra.targets : []) {
               if (typeof hit.targetId === "string" && typeof hit.damage === "number") damageHits.push(hit);
             }
              const shouldAdvance = currentCombatant(visible)?.hp === 0 &&
                (!released || (combat && (currentCombatant(combat)?.hp ?? 0) > 0));
             let reconciled = reconcileSpellConditions(combat ? darkOnesBlessing(combat, visible, character) : visible);
             if (attackFocus && damageHits.length) {
               const focus = checkGroupFocus(reconciled, heroDamageHits(reconciled, damageHits), 0, ctx.rng ?? defaultRng,
                  findCharacter, character.id, { sourceId: character.id, spell: spell.key, slotLevel: castLevel, readied: released,
                    readiedMetamagic: releasedMetamagic });
               reconciled = focus.state;
               if (focus.log) summary += ` ${focus.log}`;
             }
             const offered = reconciled.pendingReaction?.kind === "save" && reconciled.pendingReaction.playerBurst
                ? reconciled : offerDamage(reconciled, familiar?.id ?? character.id, damageHits,
               shouldAdvance ? { kind: "advance" } : undefined);
             const resolved = shouldAdvance && !pendingCombatReaction(offered) ? advanceTurn(offered, ctx.rng).state : offered;
             ctx.saveCombat(settleStoppedTime(combat, resolved));
          }
              if (familiar && options?.counteredCast !== "interrupted") {
                summary += ` ${familiar.name} delivers the spell, using its reaction.`;
                extra = { ...extra, familiarId: familiar.id };
              }
              const empowered = options?.empoweredDamage?.spent ? options.empoweredDamage.roll : undefined;
             const empoweredCost = empowered ? METAMAGIC.empowered.cost : 0;
            const sorceryCost = (metamagic && !released ? metamagicCost(metamagic, slotUsed) : 0) + empoweredCost;
             if (spentCaster || sorceryCost) {
              const current = findCharacter(character.id) ?? character;
              const supplies = characterSupplies(current);
              ctx.saveCharacter({ ...current, slotsUsed: spentCaster?.slotsUsed ?? current.slotsUsed,
                  ...((arcanum || sorceryCost || thiefOfFiveFates) && { supplies: { ...supplies, revision: supplies.revision + 1,
                   ...(arcanum && { arcanumSpent: spentCaster?.supplies?.arcanumSpent }),
                   ...(thiefOfFiveFates && { thiefOfFiveFatesSpent: true }),
                    ...(sorceryCost && { sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + sorceryCost }) } }) });
             }
             if (empowered) {
               summary += ` Empowered Spell uses the new damage roll: ${empowered.rolls.join(", ")} (1 sorcery point).`;
               extra = { ...extra, empoweredSpell: true, sorceryPointsSpent: sorceryCost };
             }
              if (metamagic) {
                if (released) return ok(summary, { ...extra, metamagic });
                const { name } = METAMAGIC[metamagic];
               const cost = metamagicCost(metamagic, slotUsed);
               return ok(`${summary} ${name} costs ${cost} sorcery ${cost === 1 ? "point" : "points"}.`, { ...extra, metamagic, sorceryPointsSpent: sorceryCost });
            }
           return wishDuplicate ? ok(`${character.name} uses Wish to duplicate ${spell.name}. ${summary}`, { ...extra, wishDuplicate }) : ok(summary, extra);
        };
          const caster = character;
           const castLevel = wishDuplicate || atWillSpell ? spell.level : slotUsed;
            const carefulGroupIds = spell.group ? carefulIds : undefined;
            const beforeDamage = combat;
             const offerEmpowered = beforeDamage && !wishDuplicate && (!spell.group || spell.key === "acid_splash" || spell.key === "magic_missile") &&
             !options?.empoweredDamage && character.playerId && canEmpowerSpell(caster, spell.key, metamagic, castLevel, released);
            const queueEmpowered = (roll: Roll, detail?: Pick<EmpoweredSpellPrompt, "attack" | "uncannyDodge" | "group" | "missiles">) => {
             const pendingReaction: EmpoweredSpellPrompt = {
               kind: "empowered-spell", id: randomId(), attackerId: caster.id, targetId: caster.id,
                spell: spell.key, slotLevel: castLevel, metamagic, readied: released, recipientId: detail?.missiles ? undefined : target ?? undefined,
                zoneId, heightenedTargetId, carefulIds, ...detail, dice: roll.rolls,
             };
              ctx.saveCombat({ ...beforeDamage!, pendingReaction,
                ...(!released && { turn: { ...combatTurn(beforeDamage!), pendingAttack: undefined } }) });
             return ok(`${caster.name} rolls ${roll.rolls.join(", ")} for ${spell.name} damage. Choose whether to use Empowered Spell.`,
               { spell: spell.key, pendingEmpoweredSpell: true });
           };
           let heightened: string | undefined;
          if (metamagic === "heightened" && combat && spellcaster) {
            heightened = heightenedTargetId ?? (targetIds?.length === 1 ? targetIds[0] : target ?? undefined);
            const recipient = heightened && findCombatant(heightened);
            const selected = zoneId ? spellAreaTargets(combat, zoneId, spell, castLevel).some(({ id }) => id === heightened)
              : targetIds ? targetIds.includes(heightened ?? "") : target === heightened;
            if (!recipient || !selected || !canLocateCombatant(combat, spellcaster, recipient)) {
              return fail("Choose one creature you can locate among the spell's targets for Heightened Spell.");
            }
             if (spell.key === "enlarge_reduce" && recipient.kind === spellcaster.kind) {
               return fail("Heightened Spell requires a target that saves against Enlarge/Reduce.");
             }
             if (spell.key === "light" && (partySide(recipient) === partySide(spellcaster) || automaticallyFailsCombatSave(recipient, "dex"))) {
               return fail("Heightened Light requires an enemy that can attempt its Dexterity save.");
             }
          } else if (heightenedTargetId) return fail("Choose a target for Heightened Spell only when using that option.");
          if (combat && spentTurn) {
            const applied = metamagic ? { spell: spellKey, option: metamagic, ...(heightened && { heightenedTargetId: heightened }),
              ...(carefulGroupIds && { carefulIds: carefulGroupIds }) } : undefined;
            spentTurn = { ...spentTurn, metamagic: applied };
            if (applied?.option === "heightened" || combat.turn?.metamagic?.option === "heightened" ||
              carefulGroupIds || combat.turn?.metamagic?.carefulIds) {
              combat = { ...combat, turn: { ...combatTurn(combat), metamagic: applied } };
            }
          }
          if (sculptedIds && (!zoneSpell || wishDuplicate || !sculptSpellLimit(caster, spell, castLevel))) {
            return fail("Sculpt Spells requires a supported instantaneous area evocation.");
          }
          if (Boolean(carefulIds) !== (metamagic === "careful") || (carefulIds && (!zoneSpell && !carefulGroupIds || sculptedIds))) {
            return fail("Choose creatures affected by the spell when using Careful Spell.");
          }
          if (carefulGroupIds && (!combat || !spellcaster || carefulGroupIds.length > carefulSpellLimit(caster) ||
            new Set(carefulGroupIds).size !== carefulGroupIds.length || carefulGroupIds.some(id => {
              const recipient = findCombatant(id);
              return !targetIds?.includes(id) || !recipient || !canLocateCombatant(combat!, spellcaster, recipient);
            }))) {
            return fail("Choose distinct targets you can locate within your Careful Spell limit.");
          }
        if (upcastDamageType && !areaUpcastDamageTypes(spell, castLevel).includes(upcastDamageType)) {
          return fail(`${spell.name} cannot add upcast dice to ${upcastDamageType} damage at that slot level.`);
        }
           const slotNote = released ? "" : atWillSpell ? " Cast at will without a spell slot."
             : arcanum ? " Spent this Mystic Arcanum until the next long rest."
           : slotUsed > 0
               ? ` Spent a level ${slotUsed} slot (${slotsRemaining} remaining).${thiefOfFiveFates ? " Thief of Five Fates is spent until the next long rest." : ""}`
              : "";

         const inspiredRoll = options?.spellAttack?.inspiredRoll;
         if (combat && !released && !inspiredRoll && !options?.spellAttack?.damageId && !options?.defendedAttack && !options?.missileCast) {
           const source = currentCombatant(combat)!;
             const grouped = spellUsesAttackSequence(spell) || spell.key === "magic_missile" || (spell.key === "jump" && spell.twinned);
            const hurlingStoredFlame = spell.key === "produce_flame" && source.produceFlameExpiresRound !== undefined;
            const direct = !spell.group && !holdingFlame && !hurlingStoredFlame && !control && target &&
              (spell.key === "jump" || (spell.resolution === "attack" &&
                (spellDamageExpression(spell, caster.level, castLevel) || spell.key === "ray_of_enfeeblement")));
           const targets = grouped ? focusedDarts
             ? Array<string>(spellTargetCount(spell, caster.level, castLevel)).fill(targetId!) : targetIds!
             : direct ? [target!] : [];
           if (targets.length) {
             const invalid = grouped && validateSpellGroupTargets(combat, caster, spell, castLevel, targets);
             if (invalid) return fail(invalid);
             if (options?.counteredCast === "interrupted") {
               return finish(`${caster.name}'s ${castSpell.name} is interrupted.${slotNote}`,
                 { spell: castSpell.key, slotLevel: slotUsed, interrupted: true });
             }
              if (!options?.counteredCast && !isSubtleCastingUnnoticeable(spell, metamagic)) {
               const offered = offerCounterspellPrompt(combat, source, {
                 spell: castSpell.key, slotLevel: slotUsed, spellTargetId: targets[0],
                  heroCast: { targetIds: targets, ...(grouped && { grouped: true }),
                    ...(wishDuplicate && { duplicate: wishDuplicate }), ...(advantage && { advantage: true }),
                      metamagic, repellingBeams, familiarId,
                   ...(options?.spellAttack?.interactive && { interactive: true }) },
               }, (observer) => {
                 const character = findCharacter(observer.id);
                 return Boolean(character?.playerId && counterspellSlots(character).length);
               });
               if (offered) {
                 ctx.saveCombat(offered.state);
                 return ok(offered.log!, { spell: castSpell.key, pendingCounterspell: true });
               }
             }
           }
         }

         if (combat && spell.key === "time_stop") {
           if (combat.timeStop) return fail("Time is already stopped.");
           const turns = rollDie(4, ctx.rng) + 1;
           return finish(`${caster.name} stops time and takes ${turns} extra turns.${slotNote}`,
             { spell: spell.key, numTurns: turns, slotLevel: slotUsed }, startTimeStop(combat, currentCombatant(combat)!, turns));
         }
         if (combat && spell.key === "prismatic_spray" && zoneId) {
           const source = currentCombatant(combat)!;
           const dc = spellSaveDC(caster, spell);
           if (dc === null || !spellAreaOrigins(combat, source, spell).some(({ id }) => id === zoneId)) return fail("Choose a direction for the cone.");
           const result = prismaticSpray(combat, source, zoneId, dc, ctx.rng ?? defaultRng, saveModifierFor);
           return finish(`${caster.name} casts Prismatic Spray. ${result.targets.map(({ summary }) => summary).join(" ")}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, zoneId, targets: result.targets }, result.state);
         }
            if (combat && spellcaster && target && !inspiredRoll && !options?.spellAttack?.damageId && !options?.defendedAttack &&
              !options?.empoweredDamage) {
            const source = spellcaster;
           const recipient = findCombatant(target)!;
            if (globeBlocks(combat, (familiar ?? source).zoneId, recipient.zoneId, spell.level)) {
              return finish(`${caster.name} ${castVerb} ${spell.name}, but Globe of Invulnerability protects ${recipient.name}.${slotNote}`,
               { spell: spell.key, slotLevel: slotUsed, targetId: target });
           }
            if (partySide(source) !== partySide(recipient) && !["heal", "restore", "revive", "stabilize"].includes(spell.resolution)) {
             const ward = sanctuaryDefense(combat, source, recipient, ctx.rng, saveModifierFor(source, "wis"));
             if (ward && !ward.success) return finish(`Sanctuary protects ${recipient.name} from ${spell.name}.${slotNote}`,
               { spell: spell.key, slotLevel: slotUsed, targetId: target, save: ward });
           }
         }
         if (combat && target && (spell.key === "sanctuary" || spell.key === "warding_bond")) {
           const source = currentCombatant(combat)!;
           const dc = spellSaveDC(caster, spell);
           if (spell.key === "sanctuary" && dc === null) return fail("Sanctuary needs a spell save DC.");
           if (spell.key === "warding_bond" && source.id === target) return fail("Choose another willing creature wearing the other platinum ring.");
           const involved = new Set([source.id, target]);
           const effect = { spell: spell.key, sourceId: source.id, expiresRound: combat.round + (spell.key === "sanctuary" ? 10 : 600),
             ...(spell.key === "sanctuary" && dc !== null && { dc }), slotLevel: slotUsed };
           const combatants = combat.combatants.map((actor) => {
             const effects = actor.timedEffects?.filter((entry) => spell.key === "sanctuary"
               ? actor.id !== target || entry.spell !== "sanctuary" || entry.tranquility
               : entry.spell !== "warding_bond" || (!involved.has(actor.id) && !involved.has(entry.sourceId)));
             return { ...actor, timedEffects: actor.id === target ? [...(effects ?? []), effect] : effects };
           });
           return finish(`${caster.name} casts ${spell.name} on ${findCombatant(target)!.name}.${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targetId: target }, { ...combat, combatants });
         }
         if (combat && target && spell.key === "resilient_sphere") {
           const source = currentCombatant(combat)!;
           const recipient = findCombatant(target)!;
           const size = wildShapeStats(recipient)?.size ?? recipient.size ?? monsterStats(recipient)?.size ?? "Medium";
           const dc = spellSaveDC(caster, spell);
           if (size === "Huge" || size === "Gargantuan" || dc === null) return fail("Choose a Large or smaller creature.");
           const hostile = partySide(source) !== partySide(recipient);
           const save = hostile && !automaticallyFailsCombatSave(recipient, "dex") ? combatSavingThrow(combat, recipient, {
             ability: "dex", dc, modifier: saveModifierFor(recipient, "dex") + auraOfProtectionBonus(combat, recipient),
             mode: damageSaveMode(recipient, "dex", undefined, true, false, source, combat), rng: ctx.rng,
           }) : null;
           const result = hostile ? useLegendaryResistance(recipient, save) : { target: recipient, success: false };
           const concentration = { id: randomId(), spell: "resilient_sphere" as const, targetId: target, expiresRound: combat.round + 10,
             saveModifier: saveModifierFor(source, "con"), slotLevel: slotUsed };
           return finish(`${caster.name} casts Resilient Sphere. ${recipient.name} ${result.success ? "evades the sphere" : "is enclosed"}.${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targetId: target, save }, { ...combat, combatants: combat.combatants.map((actor) => {
               const updated = actor.id === target ? result.target : actor;
               return actor.id === source.id ? { ...updated, concentration: result.success ? undefined : concentration } : updated;
             }) });
         }
         if (combat && target && spell.key === "disintegrate" && sphereAround(combat, findCombatant(target)!)) {
           return finish(`${caster.name} disintegrates Resilient Sphere without harming its occupant.${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targetId: target }, { ...combat, combatants: combat.combatants.map((actor) =>
               actor.concentration?.spell === "resilient_sphere" && actor.concentration.targetId === target
                 ? { ...actor, concentration: undefined } : actor) });
         }

         if (combat && target && revival && spell.key === "revivify") {
           const defender = findCombatant(target)!;
           const result = reviveCreature(defender, spell, revival);
           if (!result.ok) return fail(result.error);
           const revived = { ...result.target, conditions: result.target.conditions.filter((status) => status !== "dead") };
           return finish(`${caster.name} casts Revivify. ${revived.name} returns to life with 1 HP.${slotNote}`,
             { spell: spell.key, targetId: target, targetHp: 1 },
             { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? revived : actor) });
         }
         if (combat && target && spell.key === "dispel_magic") {
           const result = dispelCreature(combat, caster, target, castLevel, ctx.rng);
           const summary = result.outcomes.map(({ spell, ended }) => `${SPELLS[spell].name} ${ended ? "ends" : "remains active"}.`).join(" ");
           return finish(`${caster.name} casts Dispel Magic on ${findCombatant(target)!.name}. ${summary || "No tracked spell ends."}${slotNote}`,
             { spell: spell.key, targetId: target, dispelled: result.outcomes }, result.state);
         }
         if (combat && dispelAreaInput) {
            const result = dispelArea(combat, caster, dispelAreaInput, castLevel, ctx.rng, spell.key === "disintegrate");
           if (!result.ok) return fail(result.error);
           const { spell: area, ended } = result.outcome;
            return finish(`${caster.name} casts ${spell.name}. ${SPELLS[area].name} ${ended ? "ends" : "remains active"}.${slotNote}`,
             { spell: spell.key, zoneId: dispelAreaInput.originId, dispelled: [result.outcome] }, result.state);
         }

         if (spell.key === "mass_heal" && combat && healingAllocations) {
           const healed = resolveAllocatedHealing(combat, caster, "mass_heal", healingAllocations);
           if (!healed.ok) return fail(healed.error);
           const summary = healed.targets.map(({ name, recovered, cleared }) =>
             `${name} regains ${recovered} HP${cleared.length ? ` and is cured of ${cleared.join(" and ")}` : ""}.`).join(" ");
           return finish(`${caster.name} casts Mass Heal. ${summary}${describeBlessedHealer(caster.name, healed.blessedHealer)}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targets: healed.targets, blessedHealer: healed.blessedHealer }, healed.state);
         }

        if (spell.key === "minor_illusion" && combat && zoneId && minorIllusion) {
          const actor = currentCombatant(combat)!;
          const origin = spellAreaOrigins(combat, actor, spell).find(({ id }) => id === zoneId);
           if (!origin) return fail(`Choose a clear zone within ${spell.range} for Minor Illusion.`);
           const dc = spellSaveDC(caster, spell);
          if (dc === null) return fail("The caster does not have a spell save DC.");
           const effect = { ...minorIllusion, id: randomId(), zoneId, dc,
             expiresRound: combat.round + extendedRounds(10, metamagic), discernedBy: [] };
          const next = { ...combat, combatants: combat.combatants.map((target) => target.id === actor.id
            ? { ...target, minorIllusion: effect } : target) };
          return finish(`${caster.name} casts Minor Illusion, placing a ${minorIllusion.kind} at ${origin.name}.`,
            { spell: spell.key, illusionId: effect.id, zoneId }, next);
        }

        if (spell.key === "dancing_lights" && combat && zoneId && spell.concentration) {
          const actor = currentCombatant(combat)!;
          const dancingLights = [zoneId, ...(additionalLightZones ?? [])];
           const blocker = dancingLightsBlocker(combat, actor, dancingLights, undefined, metamagic === "distant");
          if (blocker) return fail(blocker);
          const concentration = {
             id: randomId(), spell: spell.concentration.spell, targetId: actor.id, dancingLights,
             ...(metamagic === "distant" && { distantDancingLights: true as const }),
            expiresRound: combat.round + spell.concentration.rounds, saveModifier: savingThrowModifier(caster, "con"),
          };
          const next = { ...combat, combatants: combat.combatants.map((target) => target.id === actor.id
            ? { ...target, concentration } : target) };
          return finish(`${caster.name} casts Dancing Lights, creating ${dancingLights.length} ${dancingLights.length === 1 ? "light" : "lights"}.`,
            { spell: spell.key, concentration }, next);
        }

        if (spell.key === "shillelagh") {
          const weapon = shillelaghWeapon(caster);
          if (!combat || !weapon) return fail("Equip a club or quarterstaff to cast Shillelagh in combat.");
          const shillelagh = { weapon, expiresRound: combat.round + 10 };
          const next = { ...combat, combatants: combat.combatants.map((actor) => actor.id === caster.id ? { ...actor, shillelagh } : actor) };
          const possessive = caster.gender ? CHARACTER_GENDERS[caster.gender].possessive : "their";
          return finish(`${caster.name} casts ${spell.name} on ${possessive} ${weapon}.`, { spell: spell.key, shillelagh }, next);
        }

        if (spell.key === "light" || holdingFlame) {
          if (!combat?.layout || !target) return fail(`${spell.name} needs a positioned encounter to illuminate it.`);
          const source = currentCombatant(combat)!;
          const bearer = findCombatant(target)!;
           const expiresRound = combat.round + (holdingFlame ? 100 : extendedRounds(600, metamagic));
           const dc = spellSaveDC(caster, spell)!;
             const save = partySide(bearer) !== partySide(source) && !automaticallyFailsCombatSave(bearer, "dex") ? combatSavingThrow(combat, bearer, {
              ability: "dex",
             modifier: targetSaveModifier(target, "dex") + encounterCoverBonus(combat, familiar ?? source, bearer) + auraOfProtectionBonus(combat, bearer),
               dc, mode: damageSaveMode(bearer, "dex", undefined, true, heightenedSave(combat, source.id, bearer.id, spell.key),
                 familiar ?? source, combat), rng: ctx.rng, lucky: hasHalflingLuck(bearer.lineage),
          }) : null;
          const effect = holdingFlame ? { produceFlameExpiresRound: expiresRound }
            : { lightSpell: save?.success ? undefined : { targetId: target, expiresRound } };
          const next = { ...combat, combatants: combat.combatants.map((actor) => actor.id === source.id ? { ...actor, ...effect } : actor) };
          const outcome = holdingFlame ? "holds a flickering flame."
             : save?.success ? `casts Light, but ${bearer.name} avoids it${bearer.kind === "pc" ? ` (Dexterity ${save.total} vs DC ${dc})` : ""}.`
              : `lights an object carried by ${bearer.name}.`;
          return finish(`${caster.name} ${outcome}`, {
            spell: spell.key, targetId: target, save, ...(save?.success ? {} : { expiresRound }),
          }, next);
        }

         if (resolvesControlCast(spell.key)) {
           if (!combat) return fail(`${spell.name} uses structured combat.`);
           const ids = spell.group ? targetIds ?? [] : target ? [target] : [];
           if (spell.group) {
             const blocker = validateSpellGroupTargets(combat, caster, spell, castLevel, ids, zoneId);
             if (blocker) return fail(blocker);
           }
            const source = currentCombatant(combat)!;
            const targets = ids.map((id) => findCombatant(id)!);
            const protectedTargets = spell.group ? targets.filter((recipient) =>
              globeBlocks(combat, source.zoneId, recipient.zoneId, spell.level)) : [];
            const victims = targets.filter((recipient) => !protectedTargets.includes(recipient));
            const protectedSummary = protectedTargets.map(({ name }) => `Globe of Invulnerability protects ${name}.`).join(" ");
            if (targets.length && !victims.length) return finish(`${caster.name} casts ${spell.name}. ${protectedSummary}${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed });
            const castControl = control?.kind === "divine_word" ? { ...control, awayFromHome: control.awayFromHome.filter((id) =>
              !protectedTargets.some((recipient) => recipient.id === id)) } : control;
            const result = resolveControlCast(combat, caster, spell, castLevel, victims, saveModifierFor, castControl, ctx.rng);
           if (!result.ok) return fail(result.error);
            return finish(`${caster.name} casts ${spell.name}. ${[...result.targets.map(({ summary }) => summary), protectedSummary].filter(Boolean).join(" ")}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targets: result.targets }, result.state);
         }
          if (spell.group && combat) {
           const group = focusedDarts ? Array<string>(spellTargetCount(spell, caster.level, castLevel)).fill(targetId!) : targetIds!;
            if (spellUsesAttackSequence(spell)) {
              const invalid = validateSpellGroupTargets(combat, caster, spell, castLevel, group, undefined, released);
             if (invalid) return fail(invalid);
              const castingState = spentTurn ? { ...combat, turn: spentTurn } : combat;
              const empoweredDiceUsed = !wishDuplicate && caster.playerId &&
                canEmpowerSpell(caster, spell.key, metamagic, castLevel, released) ? 0 : undefined;
              const result = resolveSpellRays(castingState, caster, {
                spell: SpellAttackSequenceKeySchema.parse(spell.key), slotLevel: castLevel, targetIds: group,
                ...(advantage && { advantage: true }), ...(wishDuplicate && { wish: true }), readied: released,
                readiedMetamagic: releasedMetamagic, repellingBeams, empoweredDiceUsed,
              }, saveModifierFor, ctx.rng, offerDefense, offerDamage);
             const steps = [...result.targets.map(({ summary }) => summary), result.reactionLog].filter(Boolean).join(" ");
              return finish(`${caster.name} ${castVerb} ${spell.name}.${slotNote}${steps ? ` ${steps}` : ""}`,
               { spell: spell.key, slotLevel: slotUsed, targets: result.targets }, result.state);
           }
           let missileProtection = options?.missileCast?.protection;
           if (spell.key === "magic_missile") {
              const invalid = validateSpellGroupTargets(combat, caster, spell, castLevel, group, undefined, released);
             if (invalid) return fail(invalid);
              const source = spellcaster!;
             missileProtection ??= magicMissileProtection(combat, source, group, saveModifierFor, ctx.rng ?? defaultRng);
             const declined = options?.missileCast?.declined ?? [];
               const heroCast = { targetIds: group, protection: missileProtection, declined, metamagic, ...(wishDuplicate && { wish: true as const }),
                readied: released };
             for (const recipient of combat.combatants) {
               if (!group.includes(recipient.id) || declined.includes(recipient.id) ||
                 missileProtection.some(({ targetId }) => targetId === recipient.id)) continue;
               const pending = offerMissileShield(combat, source, recipient, slotUsed, offerDefense, heroCast);
               if (pending) {
                 ctx.saveCombat(pending.state);
                 return ok(pending.log!, { spell: spell.key, pendingDefense: true });
               }
             }
           }
              const empowered = options?.empoweredDamage;
              const savedGroup = empowered?.group;
              let pendingDamage: ReturnType<typeof queueEmpowered> | undefined;
              const result = resolveSpellGroup(combat, caster, spell, castLevel, group, saveModifierFor, advantage, ctx.rng, zoneId, condition ?? sizeChange,
                missileProtection, released, findCharacter, savedGroup && empowered ? {
                  kind: "group", spell: "acid_splash", sourceId: caster.id, slotLevel: castLevel, selected: savedGroup.selected,
                  targets: savedGroup.affected, dice: empowered.roll.rolls, completed: [],
                  } : undefined, { familiar, readiedMetamagic: releasedMetamagic, dartDamage: spell.key === "magic_missile" ? empowered?.roll : undefined,
                 offerDamageRoll: offerEmpowered ? (roll, affected) => {
                   pendingDamage = spell.key === "magic_missile"
                     ? queueEmpowered(roll, { missiles: { targetIds: group, protection: missileProtection ?? [] } })
                     : queueEmpowered(roll, { group: { selected: group, affected } });
                } : undefined });
            if (pendingDamage) return pendingDamage;
           if (!result.ok) return fail(result.error);
           const center = zoneId ? combat.layout?.zones.find(({ id }) => id === zoneId)?.name : undefined;
           const blessed = "blessedHealer" in result ? result.blessedHealer ?? 0 : 0;
           return finish(
              `${caster.name} ${castVerb} ${spell.name}${center ? ` centered on ${center}` : ""}. ${result.targets.map(({ summary }) => summary).join(" ")}${describeBlessedHealer(caster.name, blessed)}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, zoneId, targets: result.targets, damage: result.damageRoll, healing: result.healing, blessedHealer: blessed,
              ...("dartRolls" in result && { dartRolls: result.dartRolls }) },
            result.state,
          );
        }

        if (spell.temporaryHp && combat) {
           const actor = spellcaster!;
           const expression = spellTemporaryHpExpression(spell, castLevel)!;
          const roll = rollExpression(expression, ctx.rng);
          const expiresRound = combat.round + spell.temporaryHp.rounds;
          const protectedActor = grantTemporaryHp(actor, { amount: roll.total, expiresRound });
          const next = { ...combat, combatants: combat.combatants.map((candidate) => candidate.id === actor.id ? protectedActor : candidate) };
          const benefit = protectedActor === actor ? `keeps ${actor.temporaryHp?.amount} temporary HP` : `gains ${roll.total} temporary HP`;
          return finish(`${caster.name} casts ${spell.name} (${roll.total} rolled) and ${benefit}.${slotNote}`,
            { spell: spell.key, slotLevel: slotUsed, roll, temporaryHp: protectedActor.temporaryHp }, next);
        }

        if (spell.teleport && combat && zoneId) {
          const actor = currentCombatant(combat)!;
           const teleport = resolveSpellTeleport(combat, actor, spell, zoneId, companionId, ctx.rng, saveModifierFor);
          if (!teleport) {
            const sight = spell.teleport.requiresSight ? "visible " : "";
            const companion = companionId ? " The companion must be a willing ally of your size or smaller within 5 feet." : "";
            return fail(`Choose a ${sight}destination within ${spell.teleport.feet} feet for ${spell.name}.${companion}`);
          }
           const passenger = teleport.companion ? ` with ${teleport.companion.name}` : "";
            if (teleport.blocked) return finish(`${caster.name} casts ${spell.name}, but fails the Charisma save to escape Forcecage.${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed, zoneId, blocked: true }, teleport.state);
           const hazards = teleport.areaEvents.map(({ summary }) => summary).join(" ");
           return finish(`${caster.name} casts ${spell.name} and teleports to ${teleport.destination.name}${passenger}.${slotNote}${hazards ? ` ${hazards}` : ""}`,
             { spell: spell.key, zoneId, slotLevel: slotUsed, feet: teleport.destination.distance, companionId, areaEvents: teleport.areaEvents }, teleport.state);
        }

         if (spell.hpPool && combat && zoneId) {
           const pool = resolveHpPoolSpell(combat, spellcaster!, spell, zoneId, castLevel, ctx.rng);
           if (!pool) return fail(`Choose a reachable ${zoneLabel} for ${spell.name}.`);
           const summary = pool.targets.map(({ name, condition }) => `${name} becomes ${condition}.`).join(" ");
           return finish(`${caster.name} casts ${spell.name}. ${summary || "No creatures are affected."}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, hpPool: pool.roll, targets: pool.targets }, pool.state);
         }
         if (combat && zoneId && (spell.areaEffect || spell.resolution === "condition")) {
             const guardians = spell.key === "spirit_guardians" || spell.key === "prismatic_wall" ? { exemptIds, guardianDamageType } : undefined;
              const effect = resolveBattlefieldSpell(combat, caster, spell, castLevel, zoneId, saveModifierFor, ctx.rng,
                guardians, areaPlacement, findCharacter, released ? { readied: released, readiedMetamagic: releasedMetamagic } : undefined);
           if (!effect) return fail(`Choose a reachable ${zoneLabel} for ${spell.name}.`);
           const zone = combat.layout?.zones.find(({ id }) => id === zoneId);
           const summaries = effect.targets.map(({ summary }) => summary).join(" ");
           return finish(`${caster.name} casts ${spell.name} at ${zone?.name ?? "the chosen zone"}.${summaries ? ` ${summaries}` : ""}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, zoneId, targets: effect.targets }, effect.state);
         }
           if (spell.key === "hideous_laughter" && combat && target) {
             const source = spellcaster!;
           const defender = findCombatant(target)!;
           const dc = spellSaveDC(caster, spell)!;
           const effect = resolveConditionSpell(combat, source, spell, [defender], dc, saveModifierFor, saveModifierFor(source, "con"),
             ctx.rng, undefined, undefined, (actor) => {
               const intelligence = findCharacter(actor.id)?.abilities.int;
               const stats = monsterStats(actor);
               return intelligence !== undefined ? intelligence > 4 : !stats || !hasLowIntelligence(stats);
               }, findCharacter, castLevel, released ? { readied: released, readiedMetamagic: releasedMetamagic } : undefined);
           if (!effect) return fail(`${spell.name} needs a creature in this encounter.`);
           return finish(`${caster.name} casts ${spell.name}. ${effect.targets[0]?.summary ?? "Saving throw pending."}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targets: effect.targets }, effect.state);
         }
          if ((spell.key === "haste" || spell.key === "enlarge_reduce" || spell.key === "irresistible_dance" ||
            spell.key === "phantasmal_killer") && combat && target) {
            const source = currentCombatant(combat)!;
            const effect = resolveConditionSpell(combat, source, spell, [findCombatant(target)!], spellSaveDC(caster, spell)!,
              saveModifierFor, saveModifierFor(source, "con"), ctx.rng, sizeChange, undefined, undefined, findCharacter, castLevel);
            if (!effect) return fail(`${spell.name} needs a creature in this encounter.`);
            return finish(`${caster.name} casts ${spell.name}. ${effect.targets[0]?.summary ?? "Saving throw pending."}${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed, targets: effect.targets }, effect.state);
          }
          if (spell.key === "mirror_image" && combat) {
             const mirrorImage = { duplicates: 3, armorClass: 10 + abilityModifier(caster.abilities.dex),
               expiresRound: combat.round + extendedRounds(10, metamagic) };
            return finish(`${caster.name} creates three Mirror Image duplicates.${slotNote}`, { spell: spell.key, slotLevel: slotUsed },
              { ...combat, combatants: combat.combatants.map((actor) => actor.id === caster.id ? { ...actor, mirrorImage } : actor) });
          }
           if (spell.key === "fire_shield" && combat && (energyType === "fire" || energyType === "cold")) {
             const actor = currentCombatant(combat)!;
             const otherEffects = (actor.timedEffects ?? []).filter(({ spell: key }) => key !== "fire_shield");
             const shield = { spell: "fire_shield" as const, sourceId: caster.id, expiresRound: combat.round + 100,
               shieldResistance: energyType, slotLevel: castLevel };
             return finish(`${caster.name} casts ${spell.name}, gaining ${energyType} resistance.${slotNote}`,
               { spell: spell.key, slotLevel: slotUsed, energyType }, { ...combat, combatants: combat.combatants.map((candidate) =>
                 candidate.id === caster.id ? { ...candidate, timedEffects: [...otherEffects, shield] } : candidate) });
           }
           if (zoneSpell && combat && zoneId) {
            let promptResult: ReturnType<typeof queueEmpowered> | undefined;
            const result = resolvePlayerBurst(combat, caster, spell, zoneId, castLevel, saveModifierFor, ctx.rng,
                 upcastDamageType, areaPlacement, findCharacter, undefined, sculptedIds, carefulIds,
                offerEmpowered || options?.empoweredDamage ? expression => {
                  if (options?.empoweredDamage) return options.empoweredDamage.roll;
                  promptResult = queueEmpowered(rollExpression(expression, ctx.rng));
                  return null;
                 } : undefined, released ? { readied: released, readiedMetamagic: releasedMetamagic } : undefined);
             if (promptResult) return promptResult;
             if (!result) return fail(sculptedIds ? "Choose distinct visible creatures in the spell's area, within the Sculpt Spells limit. You can't protect yourself."
               : carefulIds ? "Choose a reachable area and distinct creatures you can locate there, within your Careful Spell limit."
                 : `Choose a reachable ${zoneLabel} for ${spell.name}.`);
            const sculptNote = sculptedIds ? ` Sculpt Spells protects ${sculptedIds.length} ${sculptedIds.length === 1 ? "creature" : "creatures"}.` : "";
            if (result.waiting) return finish(`${caster.name} casts ${spell.name}. Waiting for saving throws.${sculptNote}${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, zoneId }, result.waiting);
           const burst = result.area;
            const affected = burst.results.map(({ targetId, name, save, damage, hp, maxHp, life, pushedFeet, pushedTo, condition, legendaryResistance, careful, ...effects }) => {
             const defender = combat.combatants.find(({ id }) => id === targetId);
             const enemy = defender?.kind === "monster";
               const saveLine = careful ? "save succeeds with Careful Spell" : legendaryResistance ? "save succeeds with Legendary Resistance" : enemy ? (save?.success ? "save succeeds" : "save fails") : save
              ? `${save.total} vs DC ${save.dc} (${save.success ? "success" : "failure"})`
              : `automatic failure vs DC ${burst.dc}`;
            const status = life ? `, ${life.status}` : hp === 0 ? ", down" : "";
            const destination = pushedTo && combat.layout?.zones.find(({ id }) => id === pushedTo);
            const push = pushedFeet && destination ? ` Pushed ${pushedFeet} ft to ${destination.name}.` : "";
            const applied = condition ? ` Becomes ${condition}.` : "";
             const footing = enemy ? combatantReadiness({ hp, maxHp }) : `${hp}/${maxHp} HP${status}`;
             return `${name}: ${ABILITY_LABELS[burst.ability]} ${saveLine}, ${damage} damage, ${footing}.${push}${applied}${describeDamageEffects(name, effects, enemy)}`;
          });
          const outcomes = affected.length ? affected.join(" ") : "No creatures are in the area.";
          const damage = burst.damageParts.map(({ type, roll }) => `${roll.total} ${type} (${roll.expression})`).join(" + ");
          const terrain = spell.areaDifficultTerrain ? " The area is difficult terrain until the end of the caster's next turn." : "";
          const aim = spell.directionalArea
             ? `${zoneId === spellcaster?.zoneId ? "within" : "toward"} ${burst.origin.name}`
            : `centered on ${burst.origin.name}`;
          return finish(
               `${caster.name} casts ${spell.name} ${aim}: ${damage} damage. ${outcomes}${sculptNote}${terrain}${slotNote}${result.log ?? ""}${burst.areaEvents.map(({ summary }) => ` ${summary}`).join("")}`,
            { spell: spell.key, slotLevel: slotUsed, zoneId, dc: burst.dc, damage: burst.damage,
               damageParts: burst.damageParts, targets: burst.results, areaEvents: burst.areaEvents },
            burst.state,
          );
        }

         const sharedSteed = !released && combat?.turn?.shareSteedSpell && target === caster.id && spellcaster
           ? mountedSteed(combat, spellcaster) : undefined;
         if (spell.key === "protection_from_poison" && combat && target) {
          const defender = findCombatant(target);
          if (!defender) return fail("Choose a creature in this encounter.");
          const { actor: neutralized, cleared } = clearCombatConditions(defender, ["poisoned"]);
          const expiresRound = combat.round + 600;
           const protectedSteed = sharedSteed && clearCombatConditions(sharedSteed, ["poisoned"]).actor;
           const next = { ...combat, combatants: combat.combatants.map(actor => {
             const recipient = actor.id === target ? neutralized : actor.id === protectedSteed?.id ? protectedSteed : undefined;
             return recipient ? { ...recipient, poisonProtectionExpiresRound: expiresRound } : actor;
           }) };
           const ended = cleared.length ? ` ${defender.name} is no longer poisoned.` : "";
           const recipients = sharedSteed ? `${defender.name} and ${sharedSteed.name} gain` : `${defender.name} gains`;
           return finish(`${caster.name} casts ${spell.name}. ${recipients} poison resistance and advantage on saves against becoming poisoned.${ended}${slotNote}`,
            { spell: spell.key, slotLevel: slotUsed, targetId: target, expiresRound, cleared }, next);
        }

        if (spell.key === "death_ward" && combat && target) {
          const defender = findCombatant(target)!;
          const expiresRound = combat.round + 4800;
          const next = { ...combat, combatants: combat.combatants.map((actor) => actor.id === target
            ? { ...actor, deathWardExpiresRound: expiresRound } : actor) };
          return finish(`${caster.name} casts ${spell.name} on ${defender.name}.${slotNote}`,
            { spell: spell.key, slotLevel: slotUsed, targetId: target, expiresRound }, next);
        }

        if (spell.resolution === "kill" && target) {
          const defender = combat ? findCombatant(target)! : findCharacter(target)!;
          const susceptible = defender.hp <= 100;
          const warded = susceptible && "deathWardExpiresRound" in defender && defender.deathWardExpiresRound !== undefined;
          const killed = susceptible && !warded;
          let next = combat;
          if (combat && susceptible && "kind" in defender) {
            const affected = warded ? { ...defender, deathWardExpiresRound: undefined } : killCombatant(defender);
            next = { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? affected : actor) };
          } else if (!combat && killed && !("kind" in defender)) {
            ctx.saveCharacter({ ...defender, hp: 0, life: { status: "dead" } });
          }
          const outcome = warded ? `Death Ward protects ${defender.name} and ends.`
            : killed ? `${defender.name} dies instantly.` : `${defender.name} is unaffected.`;
          return finish(`${caster.name} casts ${spell.name}. ${outcome}${slotNote}`,
            { spell: spell.key, slotLevel: slotUsed, targetId: target, killed, ...(warded && { deathWard: true }) }, next);
        }

           if ((spell.key === "darkvision" || spell.key === "see_invisibility" || spell.key === "freedom_of_movement" ||
             spell.key === "true_seeing" || spell.key === "jump") && combat && target) {
             if (spell.key === "true_seeing" && ((!componentsConfirmed && !wishDuplicate) || explorationSpell || findCombatant(target)!.hp <= 0)) {
              return fail("Confirm the 25 gp eye ointment and choose a willing, conscious recipient.");
            }
           const warded = findCombatant(target)!;
            const rounds = spell.key === "darkvision" ? 4800 : spell.key === "jump" ? 10 : 600;
            const affected = applyTimedEffect(warded, spell.key, warded.id, combat.round + extendedRounds(rounds, metamagic));
            return finish(`${caster.name} ${castVerb} ${spell.name} on ${warded.name}.${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targetId: target },
             { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? affected : actor) });
         }
          if (spell.key === "mage_armor" && combat && target) {
            const warded = findCombatant(target);
            const ac = warded && mageArmorClass(findCharacter(target) ?? undefined, warded);
            if (!warded || ac == null) {
              return fail("Choose an unarmored hero for Mage Armor.");
            }
            const protectedHero = applyTimedEffect(warded, "mage_armor", warded.id, combat.round + extendedRounds(4800, metamagic), undefined, ac);
            return finish(`${caster.name} ${castVerb} Mage Armor on ${warded.name}.${slotNote}`,
             { spell: spell.key, slotLevel: slotUsed, targetId: target },
             { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? protectedHero : actor) });
         }
         if (spell.concentration && spell.resolution === "ward" && combat && target) {
           const warded = findCombatant(target);
           if (!warded) return fail("Choose a target in this encounter.");
           const recipient = findCharacter(target);
           if (spell.key === "magic_weapon" && (!recipient || warded.wildShape || characterWeapon(recipient, warded).magical)) {
             return fail("Choose a hero wielding a nonmagical weapon.");
           }
            const steed = shareableSteedWard(spell.key) ? sharedSteed : undefined;
           const concentration = {
             id: randomId(),
             spell: spell.concentration.spell,
             targetId: warded.id,
             ...(steed && { sharedWithSteed: true as const }),
             expiresRound: combat.round + (spell.key === "hunters_mark" ? huntersMarkRounds(castLevel) : spell.concentration.rounds),
            saveModifier: savingThrowModifier(caster, "con"),
            ...(energyType && { energyType }),
          };
          const previous = currentCombatant(combat)?.concentration;
          const nextCombat = {
            ...combat,
             combatants: combat.combatants.map((candidate) => {
                const actor = candidate.id === caster.id ? { ...candidate, concentration,
                  huntersMarkTurnId: spell.key === "hunters_mark" ? combatTurn(combat).id : undefined } : candidate;
               if (!spell.condition || actor.id !== warded.id) return actor;
               const weaponBonus = castLevel >= 6 ? 3 : castLevel >= 4 ? 2 : 1;
               return applySpellCondition(actor, { sourceId: caster.id, concentrationId: concentration.id,
                 spell: spell.condition.spell, condition: spell.condition.default,
                 ...(spell.key === "magic_weapon" && { weaponBonus }) });
             }),
          };
          const dash = spell.key === "expeditious_retreat";
          if (dash && spentTurn) spentTurn = dashTurn(spentTurn);
          const replaced = previous ? ` ${caster.name}'s previous concentration ends.` : "";
          const effect = spell.key === "shield_of_faith" ? "grants +2 AC while the caster concentrates"
            : dash ? "Dashes now and can Dash as a bonus action while concentrating"
              : energyType ? `grants resistance to ${energyType} damage while the caster concentrates`
                : spell.key === "guidance" || spell.key === "resistance"
                  ? `offers 1d4 on one ${spell.key === "guidance" ? "ability check" : "saving throw"}`
                   : spell.key === "true_strike" ? `grants the caster advantage on the first attack against ${warded.name} next turn`
                   : spell.key === "barkskin" ? "keeps AC at 16 or higher while the caster concentrates"
                   : spell.key === "divine_favor" ? "adds 1d4 radiant damage to weapon hits"
                   : spell.key === "protection_from_evil_and_good" ? "wards against aberrations, celestials, elementals, fey, fiends, and undead"
                   : spell.key === "blur" ? "imposes disadvantage on sight-based attacks against the caster while concentrating"
                     : spell.description.replace(/\.$/, "");
          return finish(
             `${caster.name} casts ${spell.name} on ${warded.name}${steed ? ` and ${steed.name}` : ""}: ${effect}.${replaced}${slotNote}`,
            { spell: spell.key, slotLevel: slotUsed, concentration, targetAc: combatArmorClass(nextCombat, warded) },
            nextCombat,
          );
        }

        if (spell.resolution === "stabilize" && target) {
          const defender = combat ? findCombatant(target) : null;
          if (defender && (defender.kind !== "pc" || isUndeadOrConstruct(defender))) {
            return fail("Choose a dying creature that can be stabilized.");
          }
          const creature = defender ?? (combat ? null : findCharacter(target));
          const stabilized = creature ? stabilizeHero(creature) : null;
          if (!stabilized) return fail("Choose a dying creature that can be stabilized.");
          const next = combat && {
            ...combat, combatants: combat.combatants.map((actor) => actor.id === target
              ? withCombatantVitality(actor, stabilized) : actor),
          };
          if (!combat && !("kind" in stabilized)) ctx.saveCharacter(stabilized);
           return finish(`${caster.name} ${castVerb} ${spell.name}. ${stabilized.name} is stable at 0 HP.`,
            { spell: spell.key, targetHp: 0, life: stabilized.life }, next);
        }

         if (spell.resolution === "restore" && combat && target) {
           const defender = findCombatant(target);
           if (!defender) return fail("Choose a creature in this encounter.");
           if (spell.key === "greater_restoration" || spell.key === "remove_curse") {
             if (spell.key === "greater_restoration" && (!componentsConfirmed || !greaterRestoration)) {
               return fail("Confirm the diamond dust and choose one effect for Greater Restoration.");
             }
              const choice = spell.key === "remove_curse" || greaterRestoration === "curse" ? "cursed" : greaterRestoration;
              if (choice === "exhaustion") {
                const restored = relieveExhaustion(defender);
                if (restored === defender || defender.life?.status === "dead") return fail("Choose a living hero with exhaustion.");
                return finish(`${caster.name} casts ${spell.name}. ${defender.name}'s exhaustion falls to ${restored.exhaustion ?? 0}.${slotNote}`,
                  { spell: spell.key, targetId: target, exhaustion: restored.exhaustion ?? 0 },
                  { ...combat, combatants: combat.combatants.map(actor => actor.id === target ? restored : actor) });
              }
              if (choice === "contact madness") {
                const patient = findCharacter(target);
                if (!patient?.supplies?.contactMadness || !defender.conditions.includes(choice)) return fail("Choose a hero with Contact Other Plane's madness.");
                ctx.saveCharacter(clearContactMadness(patient));
                const restored = { ...defender, conditions: defender.conditions.filter((condition) => condition !== choice) };
                return finish(`${caster.name} casts ${spell.name}. ${patient.name} recovers from Contact Other Plane.${slotNote}`,
                  { spell: spell.key, targetId: target, cleared: [choice] },
                  { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? restored : actor) });
              }
              if (choice !== "charmed" && choice !== "petrified" && choice !== "cursed" && choice !== "feebleminded") {
               return fail("This effect needs scene adjudication outside structured combat.");
             }
             const { actor: restored, cleared } = clearCombatConditions(defender, [choice]);
             if (!cleared.length) return fail(`${defender.name} has no tracked ${choice} condition.`);
             return finish(`${caster.name} casts ${spell.name}. ${defender.name} is no longer ${choice}.${slotNote}`,
               { spell: spell.key, targetId: target, cleared },
               { ...combat, combatants: combat.combatants.map((actor) => actor.id === target ? restored : actor) });
           }
          const active = combatConditions(defender);
          const eligible = spell.restores?.filter((status) => active.includes(status)) ?? [];
           const choice = restoreCondition ?? (eligible.length === 1 ? eligible[0] : undefined);
           if (!choice || !eligible.includes(choice)) return fail(`Choose a condition to remove from ${defender.name}.`);
           const { actor: restored } = clearCombatConditions(defender, [choice]);
           const steed = spell.key === "lesser_restoration" ? sharedSteed : undefined;
           const steedRestoration = steed && clearCombatConditions(steed, [choice]);
           const next = { ...combat, combatants: combat.combatants.map(actor => actor.id === target ? restored
             : actor.id === steedRestoration?.actor.id ? steedRestoration.actor : actor) };
           const shared = steedRestoration?.cleared.length ? ` ${steedRestoration.actor.name} is no longer ${choice}.` : "";
           return finish(`${caster.name} casts ${spell.name}. ${defender.name} is no longer ${choice}.${shared}${slotNote}`,
            { spell: spell.key, targetId: target, cleared: [choice] }, next);
        }

         if (spell.resolution === "heal") {
            const modifier = spellcastingModifier(caster, spell) ?? 0;
           const before = target ? (combat ? findCombatant(target) : findCharacter(target)) : null;
           const healing = spellHealingRoll(spell, castLevel, modifier, ctx.rng, hasLifeDomain(caster, 17));
           const healed = target && before && healing ? healTarget(target, healing, spell.restores, discipleOfLifeBonus(caster, castLevel)) : null;
           if (!before || !healing || !healed) {
             return fail(`Could not resolve the healing from ${spell.name}.`);
            }
             const recovered = healed.hp - ("kind" in before ? before.hp : explorationVitality(before).hp);
           const steed = spell.key === "cure_wounds" ? sharedSteed : undefined;
           const healedSteed = steed && healTarget(steed.id, healing);
           const shared = steed && healedSteed ? ` ${steed.name} ${healedSteed.blocked ? `shares the spell, ${healedSteed.blocked}`
             : `regains ${healedSteed.hp - steed.hp} HP`}.` : "";
           const blessing = target !== caster.id && recovered > 0 ? blessedHealerBonus(caster, castLevel) : 0;
           const casterBefore = combat ? findCombatant(caster.id) : findCharacter(caster.id);
           const selfHealing = blessing ? healTarget(caster.id, blessing) : null;
            const blessed = selfHealing && casterBefore ?
              selfHealing.hp - ("kind" in casterBefore ? casterBefore.hp : explorationVitality(casterBefore).hp) : 0;
           const ended = healed.cleared?.length ? ` ${healed.name} is no longer ${healed.cleared.join(" or ")}.` : "";
           return finish(
               `${caster.name} ${castVerb} ${spell.name} on ${healed.name}, ${healed.blocked ?? `restoring ${recovered} HP`}. ${healed.name} is at ${healed.hp}/${healed.maxHp}.${ended}${shared}${describeBlessedHealer(caster.name, blessed)}${slotNote}`,
            {
              spell: spell.key,
              slotLevel: slotUsed,
               healing,
               recovered, casterId:caster.id, targetId:target,
               blessedHealer: blessed,
              targetHp: healed.hp,
              targetMaxHp: healed.maxHp,
              cleared: healed.cleared,
            },
          );
        }

        if (spell.resolution === "attack" && target) {
           const bonus = spellAttackBonus(caster, spell);
          const damageExpression = spellDamageExpression(spell, caster.level, castLevel);
          const baseAc = targetAc(target);
          if (bonus === null || baseAc === null) {
            return fail(`Could not resolve the spell attack from ${spell.name}.`);
          }
           const defender = combat ? findCombatant(target) : null;
            const active = spellcaster;
            const current = familiar ?? (spell.key === "ray_of_enfeeblement" && active ? { ...active, concentration: undefined } : active);
            const attackState = combat && !familiar && current !== active
             ? { ...combat, combatants: combat.combatants.map((actor) => actor.id === current!.id ? current! : actor) } : combat;
            const targetArmor = attackState && defender ? combatArmorClass(attackState, defender, current ?? undefined) : baseAc;
          const downedHero = defender?.kind === "pc" && defender.hp === 0;
          const distance = current && defender && combat ? encounterEffectDistance(combat, current, defender) : null;
           const finishing = options?.spellAttack?.damageId;
            const defended = options?.defendedAttack;
             const rolled = defended?.attack ?? inspiredRoll ?? ((finishing && combat?.turn?.pendingAttack?.attack) || rollD20(bonus + spellRollModifier(attackState, familiar ? active : current, ctx.rng),
             combatAttackMode(current, defender, advantage || downedHero,
               Boolean(current && combat && spell.attackType === "ranged" && rangedAttackThreatened(combat, current)),
                distance ?? spellRangeFeet(spell), attackState ?? undefined),
                ctx.rng, undefined, hasHalflingLuck(caster.lineage)));
            const heldKey = released && ReadiedSpellKeySchema.safeParse(spell.key).data;
            if (combat && active?.inspiration && active.inspiration.expiresRound > combat.round &&
                heldKey && !inspiredRoll && !defended && !options?.empoweredDamage && !spell.group) {
              ctx.saveCombat({ ...combat, pendingReaction: { kind: "ready-spell", id: randomId(), targetId: active.id,
                spellRoll: { spell: heldKey, slotLevel: slotUsed || undefined, metamagic: releasedMetamagic, victimId: target, attack: rolled } } });
              return ok(`${caster.name} rolls ${rolled.total} for ${spell.name}. Choose whether to spend Bardic Inspiration.`,
                { spell: spell.key, pendingInspiration: true, attack: rolled });
            }
            if (combat && active?.inspiration && active.inspiration.expiresRound > combat.round && options?.spellAttack?.interactive &&
             !inspiredRoll && !defended && !finishing && !released && !wishDuplicate && !spell.group) {
             ctx.saveCombat({ ...combat, turn: { ...combatTurn(combat), pendingAttack: {
                 id: randomId(), targetId: target, attack: rolled, spell: { key: spell.key, slotLevel: slotUsed || undefined, metamagic, familiarId },
             } } });
             return ok(`${caster.name} rolls ${rolled.total} for ${spell.name}. Choose whether to spend Bardic Inspiration.`,
               { spell: spell.key, pendingInspiration: true, attack: rolled });
           }
           const parry = combat && current && defender && spell.attackType === "melee" && !finishing
             ? monsterParryBonus(combat, defender, current, rolled, targetArmor) : 0;
            const ac = targetArmor + parry;
            if (combat && active && defender && !finishing && !defended && attackHits(rolled, ac)) {
              const defense = offerAttackReaction(combat, active, defender, rolled, offerDefense, {
                   heroSpell: { key: spell.key, slotLevel: slotUsed, metamagic, familiarId, ...(wishDuplicate && { wish: true }),
                   ...(released && { readied: true as const }),
                  interactive: Boolean(options?.spellAttack?.interactive) },
              });
              if (defense) {
                ctx.saveCombat(defense.state);
                return ok(defense.log!, { attack: rolled, pendingDefense: true });
              }
            }
          if (spell.key === "ray_of_enfeeblement" && combat && current && defender) {
            const hit = attackHits(rolled, ac);
            const cleared = consumeAttackAdvantages(combat, current, defender);
            const dc = spellSaveDC(caster, spell)!;
            const concentration = hit ? { id: randomId(), targetId: defender.id, spell: "ray_of_enfeeblement" as const,
              expiresRound: combat.round + 10, saveModifier: savingThrowModifier(caster, "con", current) } : undefined;
            const affected = concentration ? applySpellCondition(cleared, {
              spell: concentration.spell, sourceId: current.id, condition: "enfeebled", dc,
              saveModifier: saveModifierFor(defender, "con"), concentrationId: concentration.id,
            }) : cleared;
            const next = { ...combat, combatants: combat.combatants.map((actor) =>
              actor.id === current.id ? { ...actor, concentration } : actor.id === defender.id ? affected : actor) };
            return finish(`${caster.name} casts ${spell.name}. ${hit ? `${defender.name} is enfeebled.` : "The ray misses."}${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed, attack: { attack: rolled, hit }, ...(concentration && { concentration }) }, next);
          }
          if (!damageExpression) return fail(`Could not resolve the spell damage from ${spell.name}.`);
           const criticalOnHit = conditionCriticalOnHit(defender, distance ?? spellRangeFeet(spell) ?? Infinity);
             if (combat && defender && options?.spellAttack?.interactive && !wishDuplicate && !finishing && attackHits(rolled, ac)) {
             ctx.saveCombat({ ...combat, turn: { ...combatTurn(combat), pendingAttack: {
                 id: randomId(), targetId: target, attack: rolled, spell: { key: spell.key, slotLevel: slotUsed || undefined, metamagic, familiarId },
                damage: { expression: damageExpression, critical: rolled.natural === 20 || criticalOnHit,
                  ...(defended?.uncannyDodge && { uncannyDodge: true }) },
             } } });
               return ok(`${caster.name} hits ${defender.name} with ${spell.name}. Roll for damage.`,
                 { attack: rolled, pendingDamage: true, ...(defended && { attackAlreadyRolled: true }) });
           }
            const outcome = resolveRolledAttack(rolled, ac, damageExpression, ctx.rng, criticalOnHit,
              { damageRoll: options?.empoweredDamage?.roll });
             if (offerEmpowered && outcome.damage) return queueEmpowered(outcome.damage, { attack: rolled,
               uncannyDodge: defended?.uncannyDodge || combat?.turn?.pendingAttack?.damage?.uncannyDodge ? true : undefined });
           const defense = defender?.kind === "monster" ? "" : ` vs AC ${ac}`;
           if (!outcome.hit) {
            if (combat && current && defender) {
               const clearedAttack = consumeAttackAdvantages(combat, current, defender);
               const cleared = parry ? { ...clearedAttack, reactionSpent: true } : clearedAttack;
              if (cleared !== defender) ctx.saveCombat({ ...combat, combatants: combat.combatants.map((candidate) =>
                candidate.id === defender.id ? cleared : candidate,
              ) });
            }
             const name = findCombatant(target)?.name ?? findCharacter(target)?.name ?? "the target";
             if (spell.key === "acid_arrow") {
               const splash = rollExpression(damageExpression, ctx.rng);
               const hit = damageTarget(target, Math.floor(splash.total / 2), false, "acid");
               return finish(`${caster.name}'s Acid Arrow misses but splashes ${name} for ${hit?.damage ?? 0} acid damage.${slotNote}`,
                 { spell: spell.key, slotLevel: slotUsed, attack: outcome, splash, damage: hit?.damage });
             }
            return finish(
                `${caster.name} ${castVerb} ${spell.name} at ${name}: ${outcome.attack.total}${defense} — MISS.${parry ? ` ${name} parries the attack.` : ""}${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed, attack: outcome },
            );
          }
          const dealt = outcome.damage?.total ?? 0;
          let effect = "";
            const hit = damageTarget(target, dealt, outcome.critical, spell.damageType, {
              spellSourceId: caster.id,
              uncannyDodge: defended?.uncannyDodge || combat?.turn?.pendingAttack?.damage?.uncannyDodge,
            afterDamage: (damaged) => {
              const cleared = combat && current ? consumeAttackAdvantages(combat, current, damaged) : damaged;
               if (!combat || (cleared.hp === 0 && cleared.kind === "monster") || lifeAtZero(cleared)?.status === "dead") return cleared;
               if (spell.key === "acid_arrow") {
                 effect = " The acid will deal more damage at the end of the target's next turn.";
                  return { ...cleared, acidArrows: [...(cleared.acidArrows ?? []), { dice: castLevel, sourceId: caster.id }] };
               }
              if (spell.key === "guiding_bolt") {
                effect = " The next attack against the target has advantage until the end of the caster's next turn.";
                return {
                  ...cleared,
                  guidingLight: { sourceId: caster.id, expiresRound: combat.round + 1 },
                  conditions: [...cleared.conditions, "guiding light"],
                };
              }
               const cantrip = attackCantripHit(cleared, spell.key, caster.id, combat.round);
               effect = cantrip.summary;
               return cantrip.target;
            },
          });
           if (!hit) return fail(`Could not apply ${spell.name} to the target.`);
           const retaliation = combat && current && defender && spell.attackType === "melee"
             ? retaliateFireShield(combat, defender, current, ctx.rng) : undefined;
           if (retaliation && ctx.combat) ctx.saveCombat({ ...ctx.combat, combatants: ctx.combat.combatants.map((actor) =>
             actor.id === retaliation.attacker.id ? retaliation.attacker : actor) });
           return finish(
              `${caster.name} ${castVerb} ${spell.name} at ${hit.name}: ${outcome.attack.total}${defense} — HIT${outcome.critical ? " (CRITICAL)" : ""} for ${hit.damage} ${spell.damageType ?? ""} damage. ${hit.name}: ${defender?.kind === "monster" ? combatantReadiness(hit) : `${hit.hp}/${hit.maxHp} HP${hit.life ? ` (${hit.life.status})` : ""}`}.${effect}${describeDamageEffects(hit.name, hit, defender?.kind === "monster")}${retaliation?.summary ?? ""}${slotNote}`,
            {
              spell: spell.key,
              slotLevel: slotUsed,
               attack: outcome,
                ...((finishing || options?.empoweredDamage) && { attackAlreadyRolled: true }),
               damage: hit.damage,
               damageType: spell.damageType,
               targetReadiness: defender?.kind === "monster" ? combatantReadiness(hit) : undefined,
               targetHp: hit.hp,
              targetMaxHp: hit.maxHp,
              downed: hit.downed,
              life: hit.life,
              concentration: hit.concentration,
              fortitude: hit.fortitude,
              relentlessRage: hit.relentlessRage,
            },
          );
        }

        if (spell.resolution === "save" && target) {
          const defender = combat ? findCombatant(target) : null;
          const blight = spell.key === "blight";
          const mockery = spell.key === "vicious_mockery";
          if (defender && ((blight && isUndeadOrConstruct(defender)) || (mockery && defender.conditions.includes("deafened")))) {
             return finish(`${caster.name} ${castVerb} ${spell.name}, but ${defender.name} is unaffected.${slotNote}`,
              { spell: spell.key, slotLevel: slotUsed, damage: 0 });
          }
          const blightsPlant = blight && defender && monsterStats(defender)?.creatureType === "plant";
           const dc = spellSaveDC(caster, spell);
          const ability = spell.saveAbility;
           const damage = options?.empoweredDamage?.roll ??
             spellDamageRoll(spell, caster.level, castLevel, blightsPlant ? () => 1 - Number.EPSILON : ctx.rng);
          if (dc === null || !ability || !damage) {
            return fail(`Could not resolve the saving throw for ${spell.name}.`);
          }
           if (offerEmpowered) return queueEmpowered(damage);
           if (combat && defender?.kind === "pc" && directDamageSpell(spell)) {
             const result = resolveDirectPlayerSave(combat, caster, defender, spell, castLevel, damage, saveModifierFor, findCharacter,
               ctx.rng, released, undefined, releasedMetamagic);
            const details = { spell: spell.key, slotLevel: slotUsed, targetId: defender.id };
            if (result.waiting) return finish(`${caster.name} casts ${spell.name}. ${defender.name} must save.${slotNote}`,
              details, result.waiting);
            damageHits.push(...result.hits);
            return finish(`${caster.name} casts ${spell.name}. ${result.summary}${slotNote}`,
              { ...details, ...result.details }, result.state);
          }
           const attacker = spellcaster;
          const cover = combat && attacker && defender && ability === "dex" && spell.key !== "sacred_flame"
            ? encounterCoverBonus(combat, attacker, defender)
            : 0;
           const rolled = automaticallyFailsCombatSave(defender, ability) ? null : combatSavingThrow(combat, defender, {
            ability,
            modifier: targetSaveModifier(target, ability) + cover + auraOfProtectionBonus(combat, defender),
            dc,
             mode: blightsPlant ? "disadvantage" : damageSaveMode(defender, ability, spell.damageType, true,
               Boolean(combat && attacker && defender && heightenedSave(combat, attacker.id, defender.id, spell.key)),
               attacker ?? undefined, combat),
            rng: ctx.rng,
            lucky: hasHalflingLuck(defender?.lineage),
          });
           const resisted = defender ? useLegendaryResistance(defender, rolled,
             mockery || !spell.damageType || !monsterStats(defender)?.damageImmunities?.includes(spell.damageType)) : undefined;
           const save = resisted?.save ?? rolled;
           const success = resisted?.success ?? save?.success;
           const saveNote = resisted?.legendaryResistance ? `${ABILITY_LABELS[ability]} save succeeds with Legendary Resistance`
             : defender?.kind === "monster" ? `${ABILITY_LABELS[ability]} save ${success ? "succeeds" : "fails"}` : save
            ? `${ABILITY_LABELS[ability]} save d20 ${save.natural}${formatModifier(save.modifier)} = ${save.total} vs DC ${dc} — ${save.success ? "SUCCESS" : "FAILURE"}`
            : `${ABILITY_LABELS[ability]} save automatically fails (DC ${dc})`;
           const dealt = defender ? damageForSavingThrow(defender, ability, damage.total, success, spell.halfOnSave)
             : success ? (spell.halfOnSave ? Math.floor(damage.total / 2) : 0) : damage.total;
          let effect = "";
           const hit = dealt > 0 ? damageTarget(target, dealt, false, spell.damageType, {
             spellSourceId: caster.id,
            ...(spell.key === "harm" && { harm: !success }),
            disintegrates: spell.key === "disintegrate",
            afterDamage: (damaged) => {
              if (!mockery || !combat || (damaged.kind === "monster" && damaged.hp === 0) || lifeAtZero(damaged)?.status === "dead") return damaged;
              effect = " The target's next attack roll before the end of its next turn has disadvantage.";
              return { ...damaged, mockeryExpiresRound: combat.round + Number(damaged.id === caster.id) };
            },
          }) : null;
          if (hit?.disintegrated) effect = ` ${hit.name} disintegrates.`;
          const targetName =
            hit?.name ??
            (ctx.combat?.active
              ? findCombatant(target)?.name
              : findCharacter(target)?.name) ??
            "the target";
           const stateLine = hit
             ? ` ${targetName} takes ${hit.damage} ${spell.damageType ?? ""} damage. ${targetName}: ${defender?.kind === "monster"
               ? combatantReadiness(hit) : `${hit.hp}/${hit.maxHp} HP${hit.life ? ` (${hit.life.status})` : ""}`}.`
             : ` ${targetName} takes no damage.`;
           const updated = resisted?.legendaryResistance && ctx.combat ? {
             ...ctx.combat, combatants: ctx.combat.combatants.map((actor) => actor.id === resisted.target.id
               ? { ...actor, legendaryResistanceSpent: resisted.target.legendaryResistanceSpent } : actor),
           } : ctx.combat;
          return finish(
             `${caster.name} ${castVerb} ${spell.name}. ${targetName}: ${saveNote}.${stateLine}${effect}${describeDamageEffects(targetName, hit ?? {}, defender?.kind === "monster")}${slotNote}`,
            {
              spell: spell.key,
              slotLevel: slotUsed,
              save,
               ...(resisted?.legendaryResistance && { legendaryResistance: true }),
              damageRoll: damage,
               damage: hit?.damage ?? 0,
               damageType: spell.damageType,
               downed: hit?.downed,
              targetHp: hit?.hp ?? null,
              targetMaxHp: hit?.maxHp ?? null,
              life: hit?.life,
              concentration: hit?.concentration,
               fortitude: hit?.fortitude,
               relentlessRage: hit?.relentlessRage,
              deathWard: hit?.deathWard,
              disintegrated: hit?.disintegrated,
             }, updated,
          );
        }

         if (spell.resolution === "auto" && target) {
          const damage = spellDamageRoll(spell, caster.level, castLevel, ctx.rng);
          if (!damage) {
            return fail(`Could not roll the damage for ${spell.name}.`);
          }
          const defender = findCombatant(target);
           const hit = damageTarget(target, damage.total, false, spell.damageType, { spellSourceId: caster.id });
          if (!hit) return fail(`Could not apply ${spell.name} to the target.`);
          return finish(
            `${caster.name} casts ${spell.name} at ${hit.name} for ${hit.damage} ${spell.damageType ?? ""} damage (${damage.expression}). ${hit.name}: ${defender?.kind === "monster" ? combatantReadiness(hit) : `${hit.hp}/${hit.maxHp} HP${hit.life ? ` (${hit.life.status})` : ""}`}.${describeDamageEffects(hit.name, hit, defender?.kind === "monster")}${slotNote}`,
            {
              spell: spell.key,
              slotLevel: slotUsed,
               damage,
               appliedDamage: hit.damage,
               damageType: spell.damageType,
              targetHp: hit.hp,
              targetMaxHp: hit.maxHp,
              downed: hit.downed,
              life: hit.life,
              concentration: hit.concentration,
              fortitude: hit.fortitude,
              relentlessRage: hit.relentlessRage,
            },
          );
        }

        return finish(
          `${caster.name} casts ${spell.name} (${spell.duration}).${slotNote}`,
          { spell: spell.key, slotLevel: slotUsed },
        );
      },
    }),

    stabilize: tool({
      description: "Outside combat, attempt a DC 10 Wisdom (Medicine) check to stabilize a dying hero. In combat use the structured Stabilize action.",
      inputSchema: z.object({ targetId: z.string() }),
      execute: async ({ targetId }) => {
        if (ctx.combat?.active) return fail("Use the Stabilize action during combat.");
        const medic = ctx.actingCharacter;
        const target = findCharacter(targetId);
        if (!medic || medic.hp <= 0 || !target) return fail("Choose a dying hero and a conscious medic.");
        const aid = tryStabilize(medic, target);
        if (!aid) return fail("That hero does not need stabilization.");
        if (aid.success) ctx.saveCharacter(aid.target);
        return ok(`${medic.name} tries to stabilize ${target.name}: Medicine ${aid.roll.total} vs DC ${aid.dc} — ${aid.success ? "stable at 0 HP" : "still dying"}.`, {
          roll: aid.roll, dc: aid.dc, success: aid.success,
        });
      },
    }),

    long_rest: tool({
      description:
        "Advance 8 hours for a long rest between combats. Once per 24 hours, heroes starting with at least 1 HP recover HP, slots, and up to half their total Hit Dice (minimum one).",
      inputSchema: z.object({
         reason: z.string().optional().describe("Where or how the party rests."),
         withoutFoodOrWater: z.array(z.string()).optional().describe("Hero IDs without enough food or water to reduce exhaustion."),
      }),
      execute: async ({ reason, withoutFoodOrWater }) => {
        if (ctx.combat?.active) {
          return fail("Finish the current combat before taking a long rest.");
        }
        if (ctx.party.some(isDying)) return fail("Resolve any dying heroes before the party rests.");
        const endMinute = (ctx.campaignMinute?.() ?? 0) + 480;
        if (!Number.isSafeInteger(endMinute)) return fail("Campaign time limit reached.");
        const healthy = ctx.party.filter(({ hp }) => hp > 0);
        if (!healthy.length) return fail("No hero has enough HP to benefit from a long rest.");
        const resting = healthy.filter(({ supplies }) => supplies?.lastLongRestMinute === undefined ||
          endMinute - supplies.lastLongRestMinute >= 1440);
        if (!resting.length) return fail("Heroes can benefit from only one long rest in 24 hours.");
        const finished: Character[] = [];
         const lines: string[] = [];
         const nightmares = ctx.activeNightmares?.() ?? [];
         const recovered: string[] = [];
         for (const character of resting) {
           const interrupted = nightmares.filter(({ heroId }) => heroId === character.id);
           if (interrupted.length && ctx.planarAction) {
             const outcomes = interrupted.map(({ id }) => ctx.planarAction!({ kind: "wake-from-dream", effectId: id, sceneConfirmed: true }, undefined, ctx.rng));
             const notes = outcomes.flatMap((result) => result.ok ? [result.log] : []);
             lines.push(`${character.name}'s nightmare prevents recovery. ${notes.join(" ")}`);
             continue;
           }
           const recoveredHero = recoverLongRestSupplies(restoreSpellSlots(character), !withoutFoodOrWater?.includes(character.id));
           const rested = { ...recoveredHero, hp: recoveredHero.maxHp };
           const supplies = characterSupplies(rested);
           finished.push({ ...rested, supplies: { ...supplies, lastLongRestMinute: endMinute,
             tranquility: isOpenHand(rested, 11) ? true : undefined,
             ...(supplies.preparation && { preparation: "ready" as const }), revision: characterSupplies(character).revision + 1 } });
           recovered.push(character.id);
           lines.push(`${rested.name} (${rested.hp}/${rested.maxHp} HP${character.supplies?.exhaustion ? `, exhaustion ${supplies.exhaustion ?? 0}` : ""})`);
         }
         // A previous Tranquility ward ends even when a nightmare prevents recovery.
         for (const hero of ctx.party) {
           if (!hero.supplies?.tranquility || recovered.includes(hero.id)) continue;
           finished.push({ ...hero, supplies: { ...hero.supplies, tranquility: undefined, revision: hero.supplies.revision + 1 } });
         }
         if (ctx.finishLongRest) {
           const error = ctx.finishLongRest(finished);
           if (error) return fail(error);
         } else for (const hero of finished) ctx.saveCharacter(hero);
         return ok(
           `Long rest (8 hours)${reason ? ` — ${reason}` : ""}: ${lines.join("; ")}. ${nightmares.length
             ? "Heroes who completed the rest recover spell slots, eligible Hit Dice, and class resources."
             : "Spell slots, eligible Hit Dice, and class resources restored."}`,
           { characterIds: recovered },
        );
      },
    }),

    next_turn: tool({
      description:
        "When directed by the host, end the current hero's turn and advance initiative.",
      inputSchema: z.object({}),
      execute: async () => {
        if (ctx.actor.role !== "dm") return fail("Players end their own turn using End turn.");
        const combat = ctx.combat;
        if (!combat?.active) return fail("There is no active combat.");
        if (pendingCombatReaction(combat) || combat.turn?.pendingAttack) return fail("Finish the pending attack first.");

        const currentCombatantResult = currentCombatant(combat);
        if (currentCombatantResult?.kind === "monster" || (currentCombatantResult?.surprised && !isDying(currentCombatantResult))) {
          return ok(
            `${currentCombatantResult.name}'s turn is resolved automatically by the rules engine. Continue narrating the party's action.`,
          );
        }

         const offer = currentCombatantResult && findCharacter(currentCombatantResult.id)?.playerId &&
           offerDeathSaveInspiration(combat, ctx.rng);
         if (offer) {
           ctx.saveCombat(offer.state);
           return ok(offer.summary, { pendingInspiration: true });
         }
         const deathSave = resolveCombatDeathSave(combat, ctx.rng, (next) =>
           advanceTurn(next, ctx.rng, ctx.difficulty, saveModifierFor, offerDefense, offerDamage));
        if (deathSave) {
          ctx.saveCombat(deathSave.state);
          if (deathSave.outcome !== "ongoing") ctx.saveCombat(null);
            return ok(describeDeathSave(deathSave.target.name, deathSave.natural, deathSave.target, deathSave.auraBonus, deathSave.spellBonus), {
            natural: deathSave.natural, hp: deathSave.target.hp, life: deathSave.target.life,
             ...(deathSave.auraBonus && { auraBonus: deathSave.auraBonus }),
             ...(deathSave.spellBonus && { spellBonus: deathSave.spellBonus }),
             ...(deathSave.roll && { roll: deathSave.roll }),
             outcome: deathSave.outcome,
             areaEvents: deathSave.areaEvents,
          });
        }
           const { state: next, outcome, conditionSaves, legendaryAttacks, acidArrow, areaEvents, reactionLog } = advanceTurn(combat, ctx.rng, ctx.difficulty,
          (target, ability) => {
            const character = findCharacter(target.id);
            return character ? savingThrowModifier(character, ability, target) : 0;
           }, offerDefense, offerDamage);
          const events = [...(conditionSaves ?? []).map(describeConditionSave), ...(areaEvents ?? []).map(({ summary }) => summary),
            ...(acidArrow ? [describeAcidArrow(acidArrow)] : []), ...(legendaryAttacks ?? []).map(({ log }) => log),
            ...(reactionLog ? [reactionLog] : [])];
         ctx.saveCombat(next);

        if (outcome !== "ongoing") {
           if (ctx.combat) ctx.saveCombat(null);
          const summary = outcome === "victory"
              ? "Victory — every enemy is down. Combat ends."
              : outcome === "retreat"
                ? "Retreat — no heroes remain in the fight. Combat ends."
                : "Defeat — the party is down. Combat ends.";
          return ok(
             [...events, summary].join(" "),
              { outcome, combat: null, legendaryAttacks, acidArrow },
          );
        }

        const currentCombatantNext = currentCombatant(next);
        const ownerId = currentCombatantNext?.kind === "pc"
          ? currentCombatantNext.playerId ?? null
          : null;
        const owner = ownerId
          ? ctx.players.find((player) => player.id === ownerId)?.name
          : null;
         return ok(
             [...events,
             `Round ${next.round}. It is now ${currentCombatantNext?.name}'s turn (${currentCombatantNext?.id})${owner ? `, played by ${owner}` : ""}.`].join(" "),
              { combat: next, outcome, targets: conditionSaves, legendaryAttacks, acidArrow, areaEvents },
        );
      },
    }),

    end_combat: tool({
      description:
        "End the current combat early (enemies flee, surrender, or the scene changes). Keeps everyone's current hit points.",
      inputSchema: z.object({
        reason: z.string().describe("How the fight ends."),
      }),
      execute: async ({ reason }) => {
        const combat = ctx.combat;
        if (!combat?.active) return fail("There is no active combat.");
        for (const combatant of combat.combatants) {
           if (combatant.kind !== "pc") continue;
          const character = findCharacter(combatant.id);
           if (character) {
             const updated = syncHeroVitality(character, endRage(removeAid(combatant)));
             if (updated !== character) ctx.saveCharacter(updated);
          }
        }
        ctx.saveCombat(null);
        return ok(`Combat ends: ${reason}.`, { combat: null });
      },
    }),

    award_xp: tool({
      description:
        "Award experience points to heroes after a fight, a discovery or a milestone. Levels, proficiency and maximum hit points are recomputed by the rules engine. Do not award experience during combat.",
      inputSchema: z.object({
        amount: z
          .number()
          .int()
          .min(1)
          .max(100_000)
          .describe("Experience points to award to each chosen character."),
        characterIds: z
          .array(z.string())
          .min(1)
          .optional()
          .describe(
            "Character ids to reward. Omit to award the whole party equally.",
          ),
        reason: z.string().describe("Why the experience was earned."),
      }),
      execute: async ({ amount, characterIds, reason }) => {
        if (ctx.combat?.active) {
          return fail("Award experience after the current combat ends.");
        }
        if (ctx.party.length === 0) {
          return fail("No player characters exist yet.");
        }

        const targets = characterIds
          ? ctx.party.filter((character) => characterIds.includes(character.id))
          : ctx.party;
        if (targets.length === 0) {
          return fail(
            `None of those character ids are in the party. Valid ids: ${ctx.party
              .map((character) => character.id)
              .join(", ")}.`,
          );
        }

        const lines: string[] = [];
        for (const target of targets) {
          const { character, levelsGained } = awardXp(target, amount);
          ctx.saveCharacter(character);
          lines.push(
            `${character.name}: +${amount} XP (${character.xp} total${
              levelsGained > 0 ? `, now level ${character.level}` : ""
            })`,
          );
        }
        return ok(`${reason} ${lines.join("; ")}.`, {
          amount,
          characterIds: targets.map((character) => character.id),
        });
      },
    }),

    remember: tool({
      description:
        "After narrating a durable discovery, record what the characters learned and how. Use the description they know for an unidentified person or place. Never record unrevealed names or private blueprint details here; the result is visible at the table.",
      inputSchema: z.object({
        fact: z
          .string()
          .describe("One short sentence describing the public fact and its in-story source."),
      }),
      execute: async ({ fact }) => {
        ctx.appendSummary(fact);
        return ok(`Remembered: ${fact}`);
      },
    }),
  };
}
