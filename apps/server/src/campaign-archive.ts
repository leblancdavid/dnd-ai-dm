import { restoredClock } from "./one-off";
import { PendingCheckHelpSchema } from "@dnd/shared";
import { pendingEmpoweredDamage } from "./empowered-spell";
import { validEncounterTaskInspiration } from "./encounter-tasks";
import {
  automaticReadyDistance,
  automaticReadyTrigger,
  hasMultipleAutomaticReadyTriggers,
  AbilityScoresSchema,
  CampaignPlaySchema,
  GHOST_POSSESSION_IMMUNITY_ROUNDS,
  RecurringGhostKeySchema,
  ChainFamiliarFormSchema,
  CharacterGenderSchema,
  CharacterStartSchema,
  CharacterProfileSchema,
  CharacterSuppliesSchema,
  DamageTypeSchema,
  upgradeEquipment,
  WeaponKeySchema,
  PactWeaponDropSchema,
  versatileDamage,
  gearQuantity,
  ClassNameSchema,
  CombatConcentrationSchema,
  BattlefieldSavesSchema,
  CombatLogTurnSchema,
  CombatTurnSchema,
  CombatTravelSchema,
  CombatVulnerabilitySchema,
  DifficultAreaSchema,
  InkCloudSchema,
  GrappleSchema,
  HeroismEffectSchema,
  TemporaryHitPointsSchema,
  TimedCombatEffectSchema,
  ReadiedAttackSchema,
  ReadiedMoveSchema,
  ReadiedSpellKeySchema,
  AcidArrowSchema,
  TurnedUndeadSchema,
  KiStunSchema,
  QuiveringPalmSchema,
  IntimidatingPresenceSchema,
  WildShapeSchema,
  VenomEffectSchema,
  RepeatingPoisonSchema,
  MonsterAilmentSchema,
  HydraStateSchema,
  EncounterLayoutSchema,
  GuidingLightSchema,
  GazeLinkSchema,
  HidingSchema,
  InspirationSchema,
  PendingShieldReactionSchema,
  PendingCombatReactionSchema,
  LifeStateSchema,
  LightSpellSchema,
  MAX_DECISION_SECONDS,
  LineageSchema,
  RageSchema,
  ShillelaghEffectSchema,
  MinorIllusionEffectSchema,
  FeatKeySchema,
  SkillSchema,
  SpellConditionSchema,
  SpiritualWeaponSchema,
  MirrorImageSchema,
  HarmReductionSchema,
  SpellAreaSchema,
  MartialTrainingSchema,
  HEAVY_ARMOR_STRENGTH,
  SpellKeySchema,
  decisionPlayerIds,
  messageSpellWindow,
  shortRestWindow,
  type Campaign,
  type Character,
  type CounterspellPrompt,
  type MagicReactionPrompt,
  type RetaliationPrompt,
  type ShieldCastPrompt,
  type Player,
  type SpellRays,
  type ToolEvent,
} from "@dnd/shared";
import { EMPTY_BODY_KI_COST, FLEXIBLE_CASTING_COSTS, SPELLS, allowedFightingStyles, attackHits, canDualWield, canEquipShield, canSeeCombatant, canUseMartialArts, channelDivinityUses, characterWeapon, combatArmorClass, combatClassFeatures, divineSmiteSlots, expertiseLimit, fightingStyleLimit, isChampion, kiRemaining, monsterStats, mysticArcanumSpells, pendingCombatReaction, reliableTalentMinimum, shillelaghWeapon, sorceryPointLimit, spellAreaZoneIds, spellSlotCapacity, spendWeaponAttack, stunningStrikeDC, throwableWeapon, validCantripSelection, wildShapeForms, wildShapeStats, zoneDistance } from "@dnd/rules-engine";
import { familiarTouchBlocker, matchesBeastHold, touchSpellFamiliars } from "@dnd/rules-engine";
import { z } from "zod";
import { ancestryTrainingOptions, arcanumOptions, characterStartError, classToolOptions, isFiendSpell, learnsSpells, validSpellbook } from "@dnd/rules-engine";
import { directionalAreaZoneIds, encounterDistance, isSustainedConcentration, spellAreaNeedsDc, validStoredWall } from "@dnd/rules-engine";
import {
  getCharacters,
  getCharacterStart,
  getCombat,
  getCampaignPlay,
  getMessages,
  getPlayers,
  inTransaction,
  insertCampaign,
  insertCharacter,
  upgradePrimalChampions,
  insertMessage,
  insertPlayer,
  newId,
  saveCampaignPlay,
  uniqueJoinCode,
  uniqueSeatCode,
} from "./db";
import { usesSupportedMonsters } from "./scenario";
import { explorationDurationMinutes, explorationTargetError, permanentMajorImage, recordsExplorationDc } from "./exploration-spells";
import { influenceError, validInfluenceState } from "./influence-spells";
import { enduringEnchantment } from "./scene-enchantments";
import { validSceneMagic } from "./scene-magic";
import { validControlCondition, validDanceSave, pendingEndSave, pendingGreaseSave, pendingInitialSave, pendingMonsterSave, pendingFallFocus, pendingHazardSave, pendingPlayerBurst, mysticArcanumStatus, spellSaveDC } from "@dnd/rules-engine";
import { StoredCheckRollSchema, SummonedCombatantSchema } from "@dnd/shared";
import { summonProfileOptions, turnsHostile, undeadSummon } from "@dnd/rules-engine";
import { TimeStopSchema } from "@dnd/shared";
import { wallPanelMax } from "@dnd/rules-engine";
import { BESTIARY, formOptions, isMonsterKey, spellReactionSlots } from "@dnd/rules-engine";
import { antimagicAt } from "@dnd/rules-engine";
import { validJournalSummons } from "./summon-journal";
import { familiarCanTurnInvisible, familiarProfile, familiarShapes, steedProfile, validFamiliarOrder } from "@dnd/rules-engine";
import { keepsPhysicalResult, validEnvironmentEffect } from "./environment-spells";
import { planarStateError } from "./planar-spells";
import { validRecoveryEffect } from "./recovery-spells";
import { constructionError } from "./construction-spells";
import { travelError, travelHeroIds } from "./travel-spells";
import { applyAttackReaction, canCounterMonsterCast, canReleaseReadiedSpell, canTriggerAutomaticReady,
   counterspellResponseSlots, partySide, pendingMonsterSpellChoice, prepareMagicReaction, readiedAction, validEmpoweredRebuke, validFeatherFall,
    hasGazeOfTwoMinds, linkedGazeTarget, validGazeConsent, validSaveFace } from "@dnd/rules-engine";
import { canEquipArmor, hasLifeDomain, maxSpellLevelFor } from "@dnd/rules-engine";
import { canReact, canReachReactionTarget, canTakeCombatAction, characterSpells, combatConditions, combatSpellSlotLevels, combatTargetBlocker, combatTurn,
  validSlowFall,
  saveReroll, indomitableUses, isOpenHand,
  cleansingTouchUses, prepareCleansingTouch,
  divineSenseUses,
    isBerserker, isDevotion, isThief, isHunter, spendVolleyShot, alwaysPreparedSpells, cantripOptions, landCircleFor, canRetaliate, canGiantKiller, spendFrenzyAttack,
    beastMultiattackForm, beastMultiattackStrike, spendWildShapePounce, wildShapeAttack, wildShapePounceVictim,
    hordeBreakerTargets, huntersPrey,
     carefulSpellLimit, hasPactBlade, hasThiefOfFiveFates, invocationLimit, isAtWillExplorationSpell, pactWeaponOptions,
     isThrowablePactWeapon, reconcileDroppedPactWeapons,
      extendedMinutes, spellUsesAttackSequence, supportsExplorationMetamagic, validPendingRays, validRepellingBeams,
     hasUncannyDodge, hunterMultiattack, hunterTactics, hasPactChain, pactTomeCantrips, shareableSteedWard, spendWhirlwindStrike,
     validAreaCuttingWords, validCuttingWords, validDepartureMover, validProtection, validInvocations, validPactTome, validRangerTraining,
   canCatchMissile, caughtHeroProjectile, hasMissileCatchingHand, heroAmmunitionProjectile, heroThrownProjectile, missileWeapon, missileTargets,
   bonusHideFeature, hidingObservers, isDying, stabilizationTargets, validManeuverInspiration, validSpellCheckInspiration,
   canSwallow, swallowedBy, canTargetCombatant, conditionCriticalOnHit, encounterEffectDistance, isCombatTarget, meetsFeatPrerequisite,
   opportunityAttackers, shieldSpellSlots, spellRangeFeet, spellTargetCount, weaponDistanceLimit,
    canUseMetamagic, castMetamagic, isSubtleCastingUnnoticeable, readyMetamagicSpell, spendCombatAction, validMetamagic, validateSpellGroupTargets, wishCanDuplicate } from "@dnd/rules-engine";
import { SceneImageSchema } from "./scene-image";

export const CAMPAIGN_ARCHIVE_LIMIT = 20 * 1024 * 1024;

function validSavedNaturalAttack(actor: Parameters<typeof wildShapeAttack>[0], target: Parameters<typeof combatConditions>[0],
  choice: Parameters<typeof wildShapeAttack>[1]) {
  if (choice === undefined) return true;
  const attack = wildShapeAttack(actor, choice);
  return Boolean(attack && (!("proneTargetOnly" in attack && attack.proneTargetOnly) || combatConditions(target).includes("prone")));
}

const id = z.string().min(1);
const timestamp = z.string().datetime();
const nonnegative = z.number().int().nonnegative();
const health = {
  hp: nonnegative,
  maxHp: z.number().int().positive(),
  ac: z.number().int(),
};

const ArchiveSchema = z.object({
  version: z.number().int().min(1).max(10),
  exportedAt: z.number().int().nonnegative().safe().optional(),
  play: CampaignPlaySchema.optional(),
  campaign: z.object({
    id,
    name: z.string(),
    setting: z.string(),
    tone: z.string(),
    premise: z.string(),
    summary: z.string(),
    createdAt: timestamp,
    updatedAt: timestamp,
  }),
  players: z.array(z.object({
    id,
    campaignId: id,
    name: z.string(),
    role: z.enum(["dm", "player"]),
    characterId: id.nullable(),
    createdAt: timestamp,
  })),
  characters: z.array(z.object({
    id,
    start: CharacterStartSchema.optional(),
    campaignId: id,
    playerId: id.nullable(),
    name: z.string(),
    gender: CharacterGenderSchema.optional(),
    ancestry: z.string(),
    lineage: LineageSchema.optional(),
    className: ClassNameSchema,
    level: z.number().int().min(1).max(20),
    xp: nonnegative,
    slotsUsed: z.array(nonnegative),
    preparedSpells: z.array(SpellKeySchema),
    cantrips: z.array(SpellKeySchema).min(1).max(6).optional(),
    asiTaken: nonnegative,
    feats: z.array(FeatKeySchema),
    abilities: AbilityScoresSchema,
    ...health,
    life: LifeStateSchema.optional(),
    supplies: z.preprocess(upgradeEquipment, CharacterSuppliesSchema).optional(),
    proficiencyBonus: nonnegative,
    skills: z.array(SkillSchema),
    expertise: z.array(SkillSchema).max(4).optional(),
    martialTraining: MartialTrainingSchema.optional(),
    divineDomain: z.literal("life").optional(),
    notes: z.string(),
    backstory: z.string(),
    profile: CharacterProfileSchema.optional(),
    createdAt: timestamp,
  })),
  combat: z.object({
    active: z.boolean(),
    storyClimax: z.literal(true).optional(),
    storyEncounter: z.number().int().min(0).max(15).optional(),
    round: nonnegative,
    turnIndex: nonnegative,
    turn: CombatTurnSchema.optional(),
    travel: CombatTravelSchema.optional(),
    layout: EncounterLayoutSchema.optional(),
    difficultAreas: z.array(DifficultAreaSchema).max(100).optional(),
    inkClouds: z.array(InkCloudSchema).max(300).optional(),
    spellAreas: z.array(SpellAreaSchema).max(100).optional(),
    pendingShield: PendingShieldReactionSchema.optional(),
    pendingReaction: PendingCombatReactionSchema.optional(),
    timeStop: TimeStopSchema.optional(),
    combatants: z.array(z.object({
      id,
      name: z.string(),
      kind: z.enum(["pc", "monster"]),
       strengthScore: z.number().int().min(1).max(30).optional(),
       dexterityScore: z.number().int().min(1).max(30).optional(),
      playerId: id.nullable().optional(),
       readiedAttack: ReadiedAttackSchema.optional(),
       readiedMove: ReadiedMoveSchema.optional(),
      monsterKind: z.string().optional(),
      vulnerabilities: z.array(CombatVulnerabilitySchema).optional(),
       breathSpent: z.boolean().optional(),
       possession: z.object({ targetId: z.string().min(1).max(200) }).optional(),
       possessedBy: z.string().min(1).max(200).optional(),
       possessionSpent: z.literal(true).optional(),
        possessionImmunity: z.array(z.string().min(1).max(200)).max(200).optional(),
        ghostKey: RecurringGhostKeySchema.optional(),
        possessionImmunityExpiry: z.array(z.object({ heroId: id, expiresRound: z.number().int().positive().safe() })).max(200).optional(),
      teleportSpent: z.boolean().optional(),
      monsterSlotsUsed: z.array(z.number().int().nonnegative().safe()).max(9).optional(),
      helpedBy: z.array(id).optional(),
      checkHelp: PendingCheckHelpSchema.optional(),
      grapple: GrappleSchema.optional(),
      pinning: z.literal(true).optional(),
      weaponReach: z.literal(10).optional(),
       thrownStowed: z.partialRecord(WeaponKeySchema, z.number().int().min(1).max(9999)).optional(),
       pactWeapon: WeaponKeySchema.optional(),
       pactWeaponTwoHanded: z.literal(true).optional(),
       pactWeaponDrop: PactWeaponDropSchema.optional(),
      thrownMain: z.number().int().min(1).max(9999).optional(),
      thrownOffhand: z.literal(true).optional(),
      net: z.object({ sourceId: z.string().min(1), hp: z.number().int().min(1).max(5) }).optional(),
      heavilyEncumbered: z.literal(true).optional(),
      fiendResistance: DamageTypeSchema.optional(),
  size: z.enum(["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"]).optional(),
      timedEffects: z.array(TimedCombatEffectSchema).optional(),
      battlefieldSaves: BattlefieldSavesSchema.optional(),
      moonbeamSuppressed: z.literal(true).optional(),
      antimagicSuppressed: z.literal(true).optional(),
      spiritualWeapon: SpiritualWeaponSchema.optional(),
      mirrorImage: MirrorImageSchema.optional(),
      harmReduction: HarmReductionSchema.optional(),
      huntersMarkTurnId: z.string().min(1).optional(),
      resurrectionPenalty: CharacterSuppliesSchema.shape.resurrectionPenalty,
      aid: z.object({
        amount: z.number().int().min(5).max(40).multipleOf(5),
        expiresRound: z.number().int().positive().safe(),
      }).optional(),
       acidArrows: z.array(AcidArrowSchema).min(1).max(100).optional(),
      venom: VenomEffectSchema.optional(),
      repeatingPoison: RepeatingPoisonSchema.optional(),
      persistentPoison: z.literal(true).optional(),
       monsterAilments: z.array(MonsterAilmentSchema).max(9).optional(),
       turnedUndead: TurnedUndeadSchema.optional(),
       kiStuns: z.array(KiStunSchema).max(100).optional(),
       openHandBlocks: z.array(KiStunSchema).max(100).optional(),
       quiveringPalm: QuiveringPalmSchema.optional(),
       intimidatingPresence: z.array(IntimidatingPresenceSchema).min(1).max(100).optional(),
       wildShape: WildShapeSchema.optional(),
       elf: z.literal(true).optional(),
       lineage: LineageSchema.nullable().optional(),
       relentlessEnduranceSpent: z.literal(true).optional(),
      ignited: z.literal(true).optional(),
      surprisedAtStart: z.literal(true).optional(),
      surpriseAttackSpent: z.literal(true).optional(),
       relentlessSpent: z.literal(true).optional(),
       wildShapeRelentlessSpent: z.literal(true).optional(),
      regenerationSuppressed: z.literal(true).optional(),
      hydra: HydraStateSchema.optional(),
      legendaryResistanceSpent: z.number().int().positive().max(3).optional(),
      legendaryActionsSpent: z.number().int().positive().max(3).optional(),
      healingTouchSpent: z.number().int().positive().max(4).optional(),
      shriek: z.object({ tail: z.number().int().min(0).max(3).optional() }).optional(),
      bloodDrain: z.object({ targetId: z.string().min(1), drained: z.number().int().min(0).max(9) }).optional(),
       spellConditions: z.array(SpellConditionSchema).max(100).optional(),
       summoned: SummonedCombatantSchema.optional(),
      heroism: z.array(HeroismEffectSchema).max(100).optional(),
      temporaryHp: TemporaryHitPointsSchema.optional(),
      surprised: z.boolean().optional(),
       alert: z.boolean().optional(),
       evasion: z.boolean().optional(),
       blindsense: z.boolean().optional(),
       elusive: z.boolean().optional(),
       purityOfBody: z.boolean().optional(),
       divineHealth: z.boolean().optional(),
       auraOfCourage: z.boolean().optional(),
       devotionLevel: z.number().int().min(0).max(20).optional(),
       diamondSoulBonus: z.number().int().min(0).max(6).optional(),
       landsStride: z.boolean().optional(),
       thiefLevel: z.number().int().min(0).max(20).optional(),
       escapeTheHorde: z.boolean().optional(),
       steelWill: z.boolean().optional(),
        feralSenses: z.boolean().optional(),
        devilsSight: z.literal(true).optional(),
       protectionAura: z.object({ bonus: z.number().int().min(1).max(10), radius: z.union([z.literal(10), z.literal(30)]) }).nullable().optional(),
       survivorHealing: z.number().int().min(0).max(10).optional(),
       emptyBodyExpiresRound: nonnegative.optional(),
      passivePerception: z.number().int().safe().optional(),
      darkvision: z.number().int().positive().safe().optional(),
      poisonProtectionExpiresRound: z.number().int().positive().safe().optional(),
      deathWardExpiresRound: z.number().int().positive().safe().optional(),
      lightSpell: LightSpellSchema.optional(),
      produceFlameExpiresRound: z.number().int().positive().safe().optional(),
      shillelagh: ShillelaghEffectSchema.optional(),
      sacredWeapon: z.object({ offhand: z.boolean(), expiresRound: z.number().int().positive().safe() }).optional(),
      divineSenseEndsRound: z.number().int().positive().safe().optional(),
      holyNimbusExpiresRound: z.number().int().positive().safe().optional(),
      minorIllusion: MinorIllusionEffectSchema.optional(),
      speed: z.number().int().positive().optional(),
      ...health,
      life: LifeStateSchema.optional(),
      initiative: z.number().int(),
      awaitingInitiative: z.literal(true).optional(),
      pendingInitiative: StoredCheckRollSchema.optional(),
      conditions: z.array(z.string()),
      zoneId: id.optional(),
      withdrawn: z.boolean().optional(),
       reactionSpent: z.boolean().optional(),
       landOnFeetFromMount: z.literal(true).optional(),
      shielded: z.boolean().optional(),
      rage: RageSchema.optional(),
      tookDamage: z.boolean().optional(),
      reckless: z.boolean().optional(),
      inspiration: InspirationSchema.optional(),
       guidingLight: GuidingLightSchema.optional(),
       gaze: GazeLinkSchema.optional(),
      hiding: HidingSchema.optional(),
      mockeryExpiresRound: z.number().int().positive().safe().optional(),
      concentration: CombatConcentrationSchema.optional(),
    })),
  }).nullable(),
  messages: z.array(z.object({
    id,
    campaignId: id,
    role: z.enum(["user", "assistant"]),
    authorId: id.nullable(),
    authorName: z.string().nullable(),
    content: z.string(),
    privateTo: z.array(id).optional(),
    narration: z.array(z.string().min(1).max(280)).optional(),
    combatTurn: CombatLogTurnSchema.optional(),
    playerRollBy: z.string().min(1).optional(),
    sharedScene: z.boolean().optional(),
    sceneImage: SceneImageSchema.optional(),
    toolEvents: z.array(z.object({
      name: z.string(),
      input: z.unknown(),
      result: z.unknown(),
    }).transform(({ name, input, result }): ToolEvent => ({
      name,
      input: input ?? null,
      result: result ?? null,
    }))),
    createdAt: timestamp,
  }).refine((message) => !message.sceneImage ||
    (message.role === "assistant" && !message.privateTo && Boolean(message.narration?.length)),
  "Scene illustrations must belong to shared DM narration.")),
});

type Archive = z.output<typeof ArchiveSchema>;

function validDeparture(combat: NonNullable<Archive["combat"]>, destination: string | null) {
  return Boolean(combat.layout && (destination === null || combat.layout.zones.some(({ id }) => id === destination)));
}

function uniqueIds(records: { id: string }[]): boolean {
  return new Set(records.map((record) => record.id)).size === records.length;
}

function hasValidLinks(archive: Archive): boolean {
  const { campaign, players, characters, messages, combat } = archive;
  const playersById = new Map(players.map((player) => [player.id, player]));
  const charactersById = new Map(
    characters.map((character) => [character.id, character]),
  );
  const hosts = players.filter((player) => player.role === "dm");

  if ((archive.version > 1) !== Boolean(archive.play)) return false;
  if (combat?.combatants.some(actor => actor.landOnFeetFromMount && actor.kind !== "pc")) return false;
  if (combat?.layout?.tasks?.some(t=>t.rescue && (t.rescue.round>combat.round ||
      !combat.combatants.some(c=>c.kind==="pc" && c.id===t.rescue!.actorId)))) return false;
  if (combat?.combatants.some(({ id, kind, checkHelp }) => {
    if (!checkHelp) return false;
    const { targetId, check } = checkHelp;
    const isHero = (key: string) => combat.combatants.some(c => c.id === key && c.kind === "pc");
    return kind !== "pc" || targetId === id || !isHero(targetId) ||
      (check.kind === "medicine" && ([id, targetId].includes(check.patientId) || !isHero(check.patientId))) ||
      (check.kind === "task" && !combat.layout?.tasks?.some(t => t.id === check.taskId && t.dc !== undefined));
  })) return false;
  if (archive.play?.plan && !usesSupportedMonsters(archive.play.plan)) return false;
  if (archive.play?.session.status === "lobby" && (combat || messages.length > 0)) return false;
  if (combat?.active) {
    const volley = combat.turn?.volley;
    const multiattack = volley ?? combat.turn?.whirlwind;
    if (multiattack) {
      const actor = combat.combatants[combat.turnIndex];
      const hero = actor && charactersById.get(actor.id);
      if (!hero || hunterMultiattack(hero) !== (volley ? "volley" : "whirlwind") || combat.turn?.action !== "other" ||
          combat.turn.weaponAttacks || (volley && combat.turn.whirlwind) || (combat.turn.whirlwind && combat.turn.offhandReady) ||
          !combat.layout?.zones.some(zone => zone.id === multiattack.originId) ||
          (volley && !combat.layout.zones.some(zone => zone.id === volley.zoneId)) ||
          new Set(multiattack.targetIds).size !== multiattack.targetIds.length ||
          multiattack.targetIds.some(id => !combat.combatants.some(entry => entry.kind === "monster" && entry.id === id))) return false;
    }
    const slayers = combat.turn?.colossusSlayers ?? [];
    if (new Set(slayers).size !== slayers.length || slayers.some(id => {
      const hero = charactersById.get(id);
       return !hero || huntersPrey(hero) !== "colossus_slayer" || !combat.combatants.some(actor => actor.id === id);
    })) return false;
     const reconciledPacts = reconcileDroppedPactWeapons(combat);
     for (const [index, actor] of combat.combatants.entries()) {
      const hero = charactersById.get(actor.id);
      if (actor.escapeTheHorde !== undefined && (!hero || actor.escapeTheHorde !== (hunterTactics(hero) === "escape_the_horde"))) return false;
      if (actor.steelWill !== undefined && (!hero || actor.steelWill !== (hunterTactics(hero) === "steel_will"))) return false;
      if (actor.thiefLevel !== undefined && (!hero || actor.thiefLevel !== (isThief(hero) ? hero.level : 0))) return false;
      if (combat.turn?.supremeSneak && actor.id === combat.combatants[combat.turnIndex]?.id && (!hero || !isThief(hero, 9))) return false;
      if (actor.fiendResistance !== hero?.supplies?.fiendResistance ||
        (actor.temporaryHp?.fiend ? actor.temporaryHp.amount : undefined) !== hero?.supplies?.fiendHp) return false;
      if (actor.thrownMain && (!hero || (throwableWeapon(hero)?.remaining ?? 0) < actor.thrownMain)) return false;
       if (actor.thrownOffhand && (!hero || !throwableWeapon(hero, undefined, true))) return false;
       if (actor.pactWeapon && (actor.kind !== "pc" || !hero || !hasPactBlade(hero) ||
         (combat.active && !pactWeaponOptions(hero).includes(actor.pactWeapon)))) return false;
        if (actor.pactWeaponTwoHanded && (!versatileDamage(actor.pactWeapon) || (combat.active && hero?.supplies?.equipment?.shield))) return false;
       const drop = actor.pactWeaponDrop;
       if (drop && (!hero || actor.kind !== "pc" || !hasPactBlade(hero) || actor.pactWeapon ||
           !isThrowablePactWeapon(drop.weapon) || !combat.layout?.zones.some(zone => zone.id === drop.zoneId) ||
           (drop.separatedAt && (drop.separatedAt.round > combat.round ||
             (drop.separatedAt.round === combat.round && drop.separatedAt.turnIndex > combat.turnIndex))) ||
           reconciledPacts.combatants[index].pactWeaponDrop !== drop)) return false;
      if (actor.thrownStowed) {
        const gear = hero?.supplies?.equipment;
        if (!gear || !hero) return false;
        for (const key of WeaponKeySchema.options) {
          const count = actor.thrownStowed[key];
          if (!count) continue;
          if (key === gear.weapon || count + Number(key === gear.offhand) > gearQuantity(gear, key) ||
            !throwableWeapon({ supplies: { ...hero.supplies!, equipment: { ...gear, weapon: key } } })) return false;
        }
      }
      if (actor.net) {
        const owner = combat.combatants.find(({ id }) => id === actor.net?.sourceId);
        const nets = owner && (charactersById.get(owner.id)?.supplies?.equipment?.weapon === "net"
          ? owner.thrownMain : owner.thrownStowed?.net);
        if (!owner || combat.combatants.filter(({ net }) => net?.sourceId === owner.id).length > (nets ?? 0)) return false;
      }
    }
  }
  if (combat?.combatants.some((fighter) => fighter.awaitingInitiative &&
    (!combat.active || combat.round !== 1 || !combat.turn || combat.turn.pendingAttack ||
      combat.pendingReaction || combat.pendingShield || fighter.kind !== "pc" || fighter.withdrawn ||
       !fighter.playerId || fighter.playerId !== charactersById.get(fighter.id)?.playerId))) return false;
  if (combat?.combatants.some(fighter => fighter.pendingInitiative && (!fighter.awaitingInitiative ||
    !fighter.inspiration || fighter.inspiration.expiresRound <= combat.round || fighter.initiative !== 0 ||
    fighter.pendingInitiative.effectiveFace !== undefined || fighter.pendingInitiative.rolledTotal !== undefined))) return false;
  if (combat?.travel) {
    const scenes = archive.play?.session.partyScenes?.slice(1);
    if (!combat.active || !combat.turn || new Set(combat.travel.map(({ characterId }) => characterId)).size !== combat.travel.length ||
      combat.travel.some(({ characterId, actedRound }) => {
        const traveler = charactersById.get(characterId);
        return !traveler?.playerId || actedRound > combat.round ||
          combat.combatants.some(({ id }) => id === characterId) ||
          !scenes?.some(({ playerIds }) => playerIds.includes(traveler.playerId!));
      })) return false;
  }
  const decision = archive.play?.session.decision;
  const isPlayer = (id: string) => playersById.get(id)?.role === "player";
  if(archive.play?.progress?.nearby?.some(site=>site.recipient && !isPlayer(site.recipient)) ||
      archive.play?.storyEvents?.some(event=>event.changes.some(c=>c.playerId && !isPlayer(c.playerId)))) return false;
  if(archive.play?.narrative?.ledger?.some(entry=>entry.factId && (entry.kind!=="discovery" ||
      !archive.play?.plan?.areas.find(area=>area.id===entry.areaId)?.observations?.some(o=>o.factId===entry.factId))))
    return false;
  if (decision && (combat?.active
    || [...decisionPlayerIds(decision), ...(decision.rotation?.followerIds ?? []), ...(decision.travelFollowers ?? [])].some((id) => !isPlayer(id)))) {
    return false;
  }
  const companions=decision?.rotation?.travelDestination ? decision.rotation.followerIds : decision?.travelFollowers;
  if(decision?.rotation?.battle && decision.rotation.followerIds.some(id=>!playersById.get(id)?.characterId ||
      decision.scene && !archive.play?.session.partyScenes?.some(s=>s.location===decision.scene && s.playerIds.includes(id)))) return false;
  if (decision && companions?.length && (archive.play?.session.decisionLeaderLimit!=="individual" ||
      companions.some(id=>!playersById.get(id)?.characterId || decision.scene &&
        !archive.play?.session.partyScenes?.some(s=>s.location===decision.scene && s.playerIds.includes(id))))) return false;
  if (archive.play?.session.decisionLeaderQueue?.some((id) => !isPlayer(id)) ||
    archive.play?.session.decisionLeadersServed?.some((id) => !isPlayer(id))) return false;
  if (archive.play?.session.sceneDecisionQueues?.some(({ location, playerIds }) => {
    const scene = archive.play?.session.partyScenes?.find((entry) => entry.location === location);
    return !scene || playerIds.some((id) => !isPlayer(id) || !scene.playerIds.includes(id));
  })) return false;
  const check = decision?.skillCheck;
  if(decision?.nearbyReturn && check){
    const ids=[...check.round.actions,...check.round.followers??[]].map(a=>a.playerId);
    const scene=archive.play?.session.partyScenes?.[0];
    if(new Set(ids).size!==ids.length || ids.some(id=>!playersById.get(id)?.characterId ||
        scene && !scene.playerIds.includes(id))) return false;
  }
  if (check && (charactersById.get(check.characterId)?.playerId !== decision.playerId ||
    check.others?.some(o => charactersById.get(o.characterId)?.playerId !== o.playerId) ||
    check.others && archive.play?.session.partyScenes?.length &&
      !archive.play.session.partyScenes.some(s => s.location === decision.scene &&
        decisionPlayerIds(decision).every(id=>s.playerIds.includes(id))) ||
    check.round.actions.some(({ playerId }) => playersById.get(playerId)?.role !== "player") ||
    check.round.followers?.some(({ playerId, leaderId }) => !isPlayer(playerId) || (leaderId !== null && !isPlayer(leaderId))) ||
    check.round.results.some(({ playerId }) => !check.round.actions.some((action) => action.playerId === playerId)))) return false;
  if (archive.play?.session.partyScenes?.some(({ playerIds }) =>
    playerIds.some((id) => playersById.get(id)?.role !== "player"))) return false;
  if (hosts.length !== 1 || hosts[0]?.characterId !== null) return false;
  if (![players, characters, messages].every((records) =>
    uniqueIds(records) && records.every((record) => record.campaignId === campaign.id),
  )) return false;
  if (!players.every((player) =>
    !player.characterId || charactersById.get(player.characterId)?.playerId === player.id,
  )) return false;
  if (!characters.every(({ id, playerId, hp, maxHp }) =>
    hp <= maxHp && (!playerId || playersById.get(playerId)?.characterId === id),
  )) return false;
  if (characters.some(({ hp, life }) => hp > 0 && life)) return false;
  if (characters.some(({start,className})=>start && (start.className!==className || characterStartError(start)))) return false;
  const progress = archive.play?.progress;
  const minute = (progress?.elapsedMinutes ?? 0) + (progress?.activityMinutes ?? 0);
  if (characters.some(({ id, supplies }) => supplies?.carriedInspiration &&
    (supplies.carriedInspiration.minute > minute ||
      (combat?.active && combat.combatants.some(actor => actor.id === id))))) return false;
  if (characters.some(({ id, className, level, hp, supplies }) => {
    const shape = supplies?.carriedWildShape;
    return shape && (className !== "druid" || !hp || supplies.permanentForm || !wildShapeForms(level).includes(shape.form) ||
      shape.hp > BESTIARY[shape.form].hp || shape.rounds > Math.floor(level / 2) * 600 ||
      shape.minute > minute || shape.rounds <= (minute - shape.minute) * 10 ||
      (combat?.active && combat.combatants.some(actor => actor.id === id)));
  })) return false;
  if (combat?.combatants.some(actor => actor.inspiration && actor.inspiration.expiresRound > combat.round + 100)) return false;
  if (progress) {
    const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
    const immunities = progress.ghostPossessionImmunities ?? [];
    if (new Set(immunities.map(({ ghostKey, heroId }) => `${ghostKey}:${heroId}`)).size !== immunities.length ||
      immunities.some(({ heroId, minute }) => !charactersById.has(heroId) || minute > now)) return false;
    if (characters.some(({ supplies }) => (supplies?.lastLongRestMinute ?? 0) > now)) return false;
    const effects = progress.explorationSpells ?? [];
    if (!Number.isSafeInteger(now) || !uniqueIds(effects) || effects.some((effect) => {
      const caster = charactersById.get(effect.casterId);
      const spell = SPELLS[effect.spell];
      const exploration = spell.ritual ?? spell.exploration;
      const permanent = effect.expiresMinute === null;
      const permanentImage = permanentMajorImage(spell, effect.slotLevel);
         const triggeredSymbol = effect.sceneMagicState?.kind === "symbol";
         const indefinite = Boolean((exploration?.untilDispelled && !triggeredSymbol) || permanentImage || spell.key === "clone" ||
          undeadSummon(spell.key) || effect.dreamStatus === "nightmare" ||
          enduringEnchantment(spell.key, effect.slotLevel, effect.memoryCommitted) ||
         (effect.environment?.spell === "plant_growth" && effect.environment.mode === "overgrow"));
         const baseDuration = triggeredSymbol ? 10 : explorationDurationMinutes(spell, effect.slotLevel, effect.construction, effect.environment, effect.planar);
          const duration = extendedMinutes(baseDuration, effect.extended ? "extended" : undefined);
         if (effect.extended && (!supportsExplorationMetamagic(spell, "extended") || caster?.className !== "sorcerer" ||
           caster.level < 3 || !caster.supplies?.metamagic?.includes("extended"))) return true;
        // Replacing an invocation after leveling does not end a spell already cast with it.
        const invocationCast = caster?.className === "warlock" && invocationLimit(caster.level) > 0 &&
          effect.slotLevel === undefined && isAtWillExplorationSpell(spell.key);
         const tomeCast = spell.ritual && effect.slotLevel === undefined && caster?.supplies?.ancientRituals?.includes(spell.key);
         const falseLife = spell.key === "false_life";
         if (falseLife !== (effect.falseLifeHp !== undefined) ||
           (falseLife && (!caster || caster.supplies?.fiendHp ||
             effect.falseLifeHp! > 8 + 5 * ((effect.slotLevel ?? 1) - 1))) ||
           (effect.wardElapsedRounds !== undefined && !falseLife && spell.key !== "mage_armor")) return true;
        return !exploration || (!caster && !permanent && !keepsPhysicalResult(effect.spell) &&
         effect.spell !== "goodberry" && effect.spell !== "heroes_feast" && effect.spell !== "regenerate") ||
          (caster && !spell.classes.includes(caster.className) && !isFiendSpell(caster, spell.key) && !invocationCast && !tomeCast &&
            !alwaysPreparedSpells(caster).some(({ key }) => key === spell.key) && !pactTomeCantrips(caster).includes(spell.key)) ||
        (effect.expiresMinute === null
             ? !indefinite && spell.key !== "private_sanctum" && spell.key !== "arcanists_magic_aura" && spell.key !== "guards_and_wards" && spell.key !== "forbiddance"
           : indefinite || !duration || effect.expiresMinute - now > duration) ||
        (effect.slotLevel !== undefined && (effect.slotLevel <= spell.level ||
           (caster && effect.slotLevel > maxSpellLevelFor(caster.className, caster.level)))) ||
           Boolean(effect.concentration) !== Boolean(exploration.concentration && !permanentImage && !effect.memoryCommitted && !effect.summonsHostile) ||
        Boolean(effect.alarm) !== (spell.key === "alarm") || (effect.loadPounds !== undefined && spell.key !== "floating_disk") ||
        Boolean(explorationTargetError(spell, effect) || constructionError(spell, effect.construction, effect.slotLevel)) ||
         Boolean(travelError(spell, effect.travel)) || travelHeroIds(effect.travel).some((id) => !charactersById.has(id)) ||
           !validInfluenceState(effect, now) ||
           !validSceneMagic(effect, now) ||
           !validJournalSummons(effect, now) ||
          !validEnvironmentEffect(effect, progress, now) ||
          planarStateError(effect, charactersById, now) ||
          !validRecoveryEffect(effect, charactersById, now) ||
        (effect.treeStrideUses !== undefined && effect.spell !== "tree_stride") ||
        (effect.normalFormIds && (effect.travel?.spell !== "wind_walk" ||
          new Set(effect.normalFormIds).size !== effect.normalFormIds.length ||
          effect.normalFormIds.some((id) => id !== effect.casterId && !travelHeroIds(effect.travel).includes(id)))) ||
        (effect.checkDc !== undefined) !== recordsExplorationDc(spell) ||
        (effect.suppressedUntilMinute !== undefined && (effect.spell !== "arcane_lock" || effect.suppressedUntilMinute - now > 10)) ||
        (effect.wardTargetId !== undefined && !charactersById.has(effect.wardTargetId)) ||
        (effect.areaId !== null && (!exploration.anchored || !archive.play?.plan?.areas.some(({ id }) => id === effect.areaId)));
      }) || !uniqueIds(effects.flatMap(({ summons }) => summons ?? [])) ||
        new Set(effects.filter(effect => effect.spell === "false_life").map(effect => effect.casterId)).size !==
          effects.filter(effect => effect.spell === "false_life").length ||
        combat?.combatants.some(actor => {
          const pool = actor.temporaryHp;
          if (!pool?.journalWardId) return false;
          const effect = effects.find(entry => entry.id === pool.journalWardId);
          return actor.kind !== "pc" || pool.fiend || pool.concentrationId || pool.expiresRound === undefined ||
            pool.expiresRound <= combat.round || effect?.spell !== "false_life" ||
            effect.casterId !== actor.id || effect.falseLifeHp !== pool.amount;
        }) ||
       new Set(effects.filter(({ concentration }) => concentration).map(({ casterId }) => casterId)).size !==
      effects.filter(({ concentration }) => concentration).length) return false;
    const renewals = progress.sanctumRenewals ?? [];
    if (renewals.some((entry) => {
      const caster = charactersById.get(entry.casterId);
      return caster?.className !== "wizard" || entry.lastDay > Math.floor(now / 1440) || entry.days > entry.lastDay + 1 ||
        (entry.areaId !== null && !archive.play?.plan?.areas.some(({ id }) => id === entry.areaId)) ||
        Boolean(constructionError(SPELLS.private_sanctum, { ...entry, spell: "private_sanctum" },
          maxSpellLevelFor(caster.className, caster.level)));
    })) return false;
    const auras = progress.auraRenewals ?? [];
    if (new Set(auras.map(({ casterId, target }) => JSON.stringify([casterId, target.toLowerCase()]))).size !== auras.length ||
      auras.some(({ casterId, lastDay, days, aura }) => charactersById.get(casterId)?.className !== "wizard" ||
        lastDay > Math.floor(now / 1440) || days > lastDay + 1 || influenceError(aura.spell, aura))) return false;
     const sanctuaries = progress.recallSanctuaries ?? [];
    if (new Set(sanctuaries.map(({ casterId }) => casterId)).size !== sanctuaries.length || sanctuaries.some((entry) =>
      charactersById.get(entry.casterId)?.className !== "cleric" ||
       (entry.areaId !== null && !archive.play?.plan?.areas.some(({ id }) => id === entry.areaId)))) return false;
     const rooms = progress.demiplanes ?? [];
     if (!uniqueIds(rooms) || new Set(rooms.map(({ name }) => name.toLowerCase())).size !== rooms.length ||
       rooms.some(({ creatorId }) => creatorId !== null && !charactersById.has(creatorId))) return false;
     const blocks = progress.scryingBlocks ?? [];
     if (new Set(blocks.map(({ casterId, target }) => JSON.stringify([casterId, target.toLowerCase()]))).size !== blocks.length ||
       blocks.some(({ casterId, untilMinute }) => !charactersById.has(casterId) || untilMinute - now > 1440)) return false;
     const companions = progress.spellCompanions ?? [];
     if (!uniqueIds(companions) || new Set(companions.map((entry) => entry.kind === "awakened"
       ? JSON.stringify([entry.kind, entry.name.toLowerCase()]) : JSON.stringify([entry.kind, entry.casterId]))).size !== companions.length ||
       companions.some((entry) => (entry.casterId !== null && !charactersById.has(entry.casterId)) ||
          (entry.kind === "awakened" ? (entry.charmedUntilMinute ?? 0) - now > 30 * 1440 : entry.casterId === null) ||
              (entry.kind === "familiar" && entry.hp !== undefined &&
                (entry.status === "lost" || entry.hp > (familiarProfile(entry.form)?.hp ?? 0))) ||
              (entry.kind === "steed" && entry.hp !== undefined &&
                (entry.status === "lost" || entry.hp > (steedProfile(entry.form)?.hp ?? 0))) ||
             (entry.kind === "familiar" && entry.shape !== undefined &&
               (entry.status === "lost" || !familiarShapes(entry.form).includes(entry.shape))) ||
             (entry.kind === "familiar" && entry.lastScareDay !== undefined &&
               entry.lastScareDay > Math.floor(now / 1440)) ||
            (entry.kind === "familiar" && ChainFamiliarFormSchema.safeParse(entry.form).success &&
            !(entry.casterId && charactersById.get(entry.casterId)?.supplies?.pactChain)))) return false;
     if (characters.some((hero) => {
       const feast = hero.supplies?.heroesFeast;
       return feast && (hero.maxHp <= feast.extraHp || feast.untilMinute <= now || feast.untilMinute - now > 1440);
     })) return false;
     const strongholds = progress.strongholdRenewals ?? [];
      if (new Set(strongholds.map(({ casterId, areaId, target, forbiddance }) =>
        JSON.stringify([casterId, areaId, target.toLowerCase(), Boolean(forbiddance)]))).size !== strongholds.length ||
        strongholds.some(({ casterId, areaId, lastDay, days, forbiddance }) => {
          const caster = charactersById.get(casterId);
          return !caster || !SPELLS[forbiddance ? "forbiddance" : "guards_and_wards"].classes.includes(caster.className) ||
            (forbiddance && days >= 30) || lastDay > Math.floor(now / 1440) ||
            days > lastDay + 1 || (areaId !== null && !archive.play?.plan?.areas.some(({ id }) => id === areaId));
        })) return false;
      const resists = progress.imprisonmentResists ?? [];
      if (new Set(resists.map(({ casterId, target }) => JSON.stringify([casterId, target.toLowerCase()]))).size !== resists.length ||
        resists.some(({ casterId }) => {
          const caster = charactersById.get(casterId);
          return !caster || !SPELLS.imprisonment.classes.includes(caster.className);
        })) return false;
  }
  if (characters.some((character) => character.cantrips && !validCantripSelection(character, character.cantrips))) return false;
  if (characters.some((character) => {
    const { expertise, skills } = character;
    const tools = character.supplies?.thievesExpertise;
    return (tools && character.className !== "rogue") ||
      (expertise?.length ?? 0) + Number(Boolean(tools)) > expertiseLimit(character) ||
      (expertise && (new Set(expertise).size !== expertise.length || expertise.some((skill) => !skills.includes(skill))));
  })) return false;
  if (characters.some((character) => {
    const { sorceryPointsSpent, createdSpellSlots } = character.supplies ?? {};
    if (sorceryPointsSpent === undefined && createdSpellSlots === undefined) return false;
    const limit = sorceryPointLimit(character);
    const slots = spellSlotCapacity(character);
    return !limit || (sorceryPointsSpent ?? 0) > limit ||
      Boolean(createdSpellSlots?.some((count, index) => count > 0 && FLEXIBLE_CASTING_COSTS[index] > limit)) ||
      character.slotsUsed.some((used, index) => used > (slots[index] ?? 0));
  })) return false;
  if (characters.some((character) => {
    const equipment = character.supplies?.equipment;
    return character.feats.some((feat) => !meetsFeatPrerequisite(character, feat)) ||
       (equipment?.shield && (!canEquipShield(character.className) ||
         (equipment.weapon !== "lance" && character.supplies?.conjuredPactWeapon?.weapon !== "lance" && characterWeapon(character).twoHanded))) ||
      (equipment?.offhand && !canDualWield(character)) ||
      (equipment?.armor && equipment.armor in HEAVY_ARMOR_STRENGTH && !canEquipArmor(character, equipment.armor)) ||
      (character.divineDomain && !hasLifeDomain(character));
  })) return false;
  if (characters.some((character) => {
    const training = character.martialTraining;
    const fatigue = character.supplies?.exhaustion ?? 0;
    const loss = character.supplies?.exhaustionHpLoss ?? 0;
    const base = character.maxHp - (character.supplies?.heroesFeast?.extraHp ?? 0);
    if (fatigue >= 4 ? loss !== base && loss !== base + 1 : loss !== 0) return true;
    if (fatigue === 6 && character.life?.status !== "dead") return true;
    if (character.supplies?.wholenessSpent && !isOpenHand(character, 6)) return true;
    if (character.supplies?.tranquility && (!isOpenHand(character, 11) || character.supplies.lastLongRestMinute === undefined)) return true;
    return training && ((training.archetype && !isChampion(character) && !isOpenHand(character) && !isDevotion(character) && !isBerserker(character) && !isThief(character) && !isHunter(character)) ||
       (training.huntersPrey && !isHunter(character)) || (training.defensiveTactics && !isHunter(character, 7)) || (training.multiattack && !isHunter(character, 11)) ||
      (training.superiorDefense && !isHunter(character, 15)) || training.styles.length > fightingStyleLimit(character) ||
      training.styles.some((style) => !allowedFightingStyles(character.className).includes(style)));
  })) return false;
  if (characters.some((character) => {
    const spent = character.supplies?.arcanumSpent ?? [];
    if (character.supplies?.background?.skills.some((skill) => !character.skills.includes(skill))) return true;
    const training = character.supplies;
    if (training?.ancestryTraining && !ancestryTrainingOptions({ ...character, supplies: { ...training, ancestryTraining: undefined } })
      .some((choice) => choice === training.ancestryTraining)) return true;
    if (training?.classTools?.some((choice, index, all) => !classToolOptions({
      ...character, lineage: undefined, supplies: { ...training, classTools: all.slice(0, index), ancestryTraining: undefined },
    }).includes(choice))) return true;
    const { spellbook, learnedAtLevel } = character.supplies ?? {};
    if (training?.preparation && (!["cleric", "druid", "paladin", "wizard"].includes(character.className) ||
      (training.preparation === "ready" && training.lastLongRestMinute === undefined))) return true;
     const { copiedSpells, foundSpells, foundSpellScrolls, spellbookLost, shadowsLost, lostWizardPicks } = character.supplies ?? {};
     if ((copiedSpells || spellbookLost || lostWizardPicks) && !spellbook) return true;
     if (shadowsLost && !training?.pactTome) return true;
     if (foundSpellScrolls && (new Set(foundSpellScrolls).size !== foundSpellScrolls.length ||
       foundSpellScrolls.some(key => !foundSpells?.includes(key)))) return true;
    const tome = character.supplies?.ancientRituals;
    if (foundSpells && (new Set(foundSpells).size !== foundSpells.length || foundSpells.some(key =>
      !SPELLS[key].level || (tome ? !SPELLS[key].ritual || tome.includes(key) :
        character.className !== "wizard" || !SPELLS[key].classes.includes("wizard") || spellbook?.includes(key))))) return true;
    if (learnedAtLevel && (!learnsSpells(character.className) || learnedAtLevel > character.level)) return true;
    if (spellbook && (!validSpellbook(character, spellbook) || character.preparedSpells.some((key) => !spellbook.includes(key)))) return true;
    if (!validInvocations(character) || !validPactTome(character) || !validRangerTraining(character)) return true;
     if (!validMetamagic(character)) return true;
      const pact = training?.conjuredPactWeapon;
      if (training?.pactRelics && (!hasPactBlade(character) ||
        new Set(training.pactRelics.map(relic => relic.id)).size !== training.pactRelics.length)) return true;
      if (training?.pactBondId && (!hasPactBlade(character) ||
        !training.pactRelics?.some(relic => relic.id === training.pactBondId))) return true;
     if (pact && (!pactWeaponOptions(character).includes(pact.weapon) ||
       (pact.twoHanded && (!versatileDamage(pact.weapon) || training?.equipment?.shield)))) return true;
     if (character.supplies?.pactChain && (!hasPactChain(character) || character.supplies.pactTome)) return true;
     if (character.supplies?.pactBlade && (!hasPactBlade(character) || character.supplies.pactTome || character.supplies.pactChain)) return true;
    if (character.supplies?.draconicBloodline && character.className !== "sorcerer") return true;
    if (character.supplies?.evocationSchool && (character.className !== "wizard" || character.level < 2)) return true;
    const lore = character.supplies?.loreCollege;
    if (lore && (character.className !== "bard" || character.level < 3 || new Set(lore).size !== 3 ||
        lore.some(skill => !character.skills.includes(skill)))) return true;
    const land = landCircleFor(character);
    if ((character.supplies?.naturalRecoverySpent && !land) || (character.supplies?.landCircle &&
        (!land || !cantripOptions("druid", character.lineage).some(spell => spell.key === land.cantrip) ||
          character.cantrips?.includes(land.cantrip)))) return true;
    const { arcana = [], fiendPatron, fiendHp, fiendResistance, resistanceChosen } = character.supplies ?? {};
    if ((fiendPatron && character.className !== "warlock") || (fiendHp && (!fiendPatron ||
      fiendHp > Math.max(1, character.level + Math.floor((character.abilities.cha - 10) / 2)))) ||
      (fiendResistance && (!fiendPatron || character.level < 10)) || (resistanceChosen && !fiendResistance)) return true;
    if (!spent.length && !arcana.length) return false;
    const ranks = new Set(mysticArcanumSpells(character).map(({ level }) => level));
    if (new Set(arcana.map((key) => SPELLS[key].level)).size !== arcana.length ||
      arcana.some((key) => !ranks.has(SPELLS[key].level) || !arcanumOptions(SPELLS[key].level).includes(SPELLS[key]))) return true;
    return new Set(spent).size !== spent.length || spent.some((level) => !ranks.has(level));
  })) return false;
  if (characters.some(({ lineage, supplies }) =>
    (supplies?.breathWeaponSpent && lineage?.key !== "dragonborn") ||
     (supplies?.relentlessEnduranceSpent && lineage?.key !== "half_orc") ||
     (supplies?.infernalRebukeSpent && lineage?.key !== "tiefling"))) return false;
  if (characters.some(({ className, level, supplies, abilities, martialTraining }) => supplies &&
    (supplies.hitDiceSpent > level || (supplies.secondWindSpent && className !== "fighter") ||
      (supplies.rageSpent && className !== "barbarian") ||
      (supplies.relentlessRageAttempts && (className !== "barbarian" || level < 11)) ||
      (supplies.primalChampion && (className !== "barbarian" || level !== 20)) ||
      (supplies.inspirationSpent && className !== "bard") ||
      (supplies.arcaneRecoverySpent && className !== "wizard") ||
      (supplies.eldritchMasterSpent && (className !== "warlock" || level < 20)) ||
       (supplies.kiSpent && (className !== "monk" || level < 2 || supplies.kiSpent > level)) ||
       (supplies.indomitableSpent && supplies.indomitableSpent > indomitableUses({ className, level })) ||
       (supplies.cleansingTouchSpent && supplies.cleansingTouchSpent > cleansingTouchUses({ className, level, abilities })) ||
       (supplies.divineSenseSpent && supplies.divineSenseSpent > divineSenseUses({ className, abilities })) ||
       (supplies.holyNimbusSpent && !isDevotion({ className, level, martialTraining }, 20)) ||
       (supplies.channelDivinitySpent && supplies.channelDivinitySpent > (className === "cleric" ? channelDivinityUses(level)
         : isDevotion({ className, level, martialTraining }) ? 1 : 0)) ||
        ((supplies.wildShapeSpent || supplies.wildShapeRelentlessSpent) && (className !== "druid" || level < 2)) ||
       (supplies.permanentForm && (!isMonsterKey(supplies.permanentForm.form) || supplies.permanentForm.form === "bystander" ||
         supplies.permanentForm.hp > BESTIARY[supplies.permanentForm.form].hp)) ||
      (supplies.actionSurgeSpent && (className !== "fighter" || level < 2 || supplies.actionSurgeSpent > (level >= 17 ? 2 : 1))) ||
      (supplies.layOnHandsSpent && (className !== "paladin" || supplies.layOnHandsSpent > level * 5))))) return false;

  if (combat?.layout) {
    const zones = new Set(combat.layout.zones.map(({ id }) => id));
    const exits = new Set(combat.layout.zones.filter(({ exit }) => exit).map(({ id }) => id));
    if (combat.combatants.some(({ zoneId }) => !zoneId || !zones.has(zoneId))) return false;
    if (combat.difficultAreas?.some(({ sourceId, zoneIds, expiresRound }) =>
      !combat.combatants.some((source) => source.id === sourceId &&
        (source.kind === "pc" || monsterStats(source)?.spellcasting?.prepared.some((key) => SPELLS[key].areaDifficultTerrain))) ||
      new Set(zoneIds).size !== zoneIds.length || zoneIds.some((id) => !zones.has(id)) ||
      expiresRound < combat.round || expiresRound > combat.round + 1)) return false;
    if (combat.combatants.some(({ withdrawn, kind, hp, zoneId, summoned }) =>
       withdrawn && !((summoned?.spell === "find_familiar" || summoned?.spell === "find_steed") && hp === 0) &&
        (kind !== "pc" || hp <= 0 || !zoneId || !exits.has(zoneId)),
    )) return false;
  } else if (combat?.difficultAreas?.length || combat?.combatants.some(({ withdrawn, summoned, hp }) =>
     withdrawn && !((summoned?.spell === "find_familiar" || summoned?.spell === "find_steed") && hp === 0))) {
    return false;
  }
   if (combat?.inkClouds?.some(({ zoneIds, expiresRound }) => expiresRound > combat.round + 10 ||
     new Set(zoneIds).size !== zoneIds.length || zoneIds.some(id =>
       !combat.layout?.zones.some(zone => zone.id === id && zone.underwater)))) return false;
   if (combat?.combatants.some(actor => {
      const { possession, possessionSpent, possessionImmunity, possessedBy, ghostKey, possessionImmunityExpiry } = actor;
      if (ghostKey || possessionSpent || possession || possessionImmunity || possessionImmunityExpiry) {
        if (actor.kind !== "monster" || actor.monsterKind !== "ghost" || actor.summoned || possessedBy ||
          (possession && !possessionSpent) || (!ghostKey && possessionImmunity?.length && !possessionSpent) ||
          (ghostKey && combat.combatants.some(other => other.id !== actor.id && other.ghostKey === ghostKey))) return true;
        if (possessionImmunity && (new Set(possessionImmunity).size !== possessionImmunity.length ||
          possessionImmunity.some(id => !combat.combatants.some(target => target.id === id && target.kind === "pc")))) return true;
        if (possessionImmunityExpiry && (new Set(possessionImmunityExpiry.map(({ heroId }) => heroId)).size !== possessionImmunityExpiry.length ||
          possessionImmunityExpiry.some(({ heroId, expiresRound }) =>
            !possessionImmunity?.includes(heroId) || expiresRound - combat.round > GHOST_POSSESSION_IMMUNITY_ROUNDS))) return true;
        if (ghostKey && possessionImmunity?.some(heroId => !possessionImmunityExpiry?.some(entry => entry.heroId === heroId))) return true;
       if (possession && (!combat.active || !actor.hp || actor.withdrawn || actor.turnedUndead ||
         !combat.combatants.some(body => body.id === possession.targetId && body.possessedBy === actor.id && body.zoneId === actor.zoneId))) return true;
     }
     return Boolean(possessedBy && (actor.kind !== "pc" || !actor.hp || actor.withdrawn || actor.concentration ||
       !combat.combatants.some(ghost => ghost.id === possessedBy && ghost.possession?.targetId === actor.id)));
   })) return false;
    if (combat?.combatants.some(actor => {
     const { id, kind, zoneId, grapple, conditions, pinning } = actor;
    if (Boolean(pinning) !== combat.combatants.some((target) => target.grapple?.sourceId === id &&
      "athletics" in target.grapple && target.grapple.restrains)) return true;
    if (!grapple) return false;
      const source = combat.combatants.find(({ id }) => id === grapple.sourceId);
      if ("swallowed" in grapple && grapple.swallowed) {
        const form = source && (wildShapeStats(source) ?? monsterStats(source));
        return !source || source.withdrawn || source.id === actor.id || !form?.swallow || source.zoneId !== zoneId ||
          !isCombatTarget(actor) || grapple.engulfed || grapple.slowsMovement || !grapple.blinds ||
          grapple.reach !== 5 || grapple.escapeDc !== form.grapple?.dc || grapple.restrains !== (source.hp > 0) ||
          conditions.includes("grappled") || combat.combatants.filter(target => swallowedBy(target) === source.id).length !== 1;
      }
     const holder = charactersById.get(grapple.sourceId);
     const beastHold = source?.kind === "pc" && matchesBeastHold(source, grapple);
     return !source || (source.kind === kind && !beastHold) || !conditions.includes("grappled") ||
      ("athletics" in grapple && (Boolean(grapple.grappler) !== Boolean(holder?.feats.includes("grappler")) ||
        (grapple.restrains && !grapple.grappler) || holder?.supplies?.equipment?.twoHandedGrip)) ||
      ("engulfed" in grapple && grapple.engulfed && (!monsterStats(source)?.engulf || source.zoneId !== zoneId)) ||
      ("reliableTalent" in grapple && grapple.reliableTalent && (!holder || !reliableTalentMinimum(holder, "athletics"))) ||
       ("escapeDc" in grapple ? source.kind === "pc" && !beastHold : source.kind !== "pc");
  })) return false;
  if (combat?.combatants.some(({ monsterAilments }) => monsterAilments?.some(({ effect, sourceId, condition, dc, expiresRound }) => {
    if (effect === "quasit_scare") return condition !== "frightened" || dc !== 10 || expiresRound === undefined ||
      expiresRound > combat.round + 10 || !combat.combatants.some((source) => source.id === sourceId &&
        source.monsterKind === "quasit" && source.summoned?.spell === "find_familiar" && source.summoned.familiarScareSpent);
    return condition === "frightened" || (effect === "blinding_spittle" ? !combat.combatants.some((source) =>
      source.id === sourceId && monsterStats(source)?.breath?.effect === effect) : sourceId !== undefined);
  }))) return false;
  if (combat?.combatants.some(({ id, timedEffects }) => timedEffects?.some(({ sourceId, spell, endsAtTurnEnd, slotLevel, expiresRound }) =>
     (endsAtTurnEnd && spell !== "chill_touch" && spell !== "haste") ||
     (spell === "blink" && (sourceId !== id || !slotLevel || slotLevel < 3 || expiresRound < combat.round || expiresRound > combat.round + 10)) ||
      (spell === "haste" && !endsAtTurnEnd) || !combat.combatants.some(({ id }) => id === sourceId)))) return false;
  if (combat) {
    const linked = new Set<string>();
    for (const actor of combat.combatants) {
      const effects = actor.timedEffects ?? [];
      if (effects.filter(({ spell, tranquility }) => spell === "sanctuary" && !tranquility).length > 1) return false;
      const peaceful = effects.filter(({ tranquility }) => tranquility);
      const monk = charactersById.get(actor.id);
      if (peaceful.length !== Number(Boolean(monk?.supplies?.tranquility)) || (peaceful.length &&
        (!monk || peaceful[0].sourceId !== actor.id || peaceful[0].dc !== 8 + monk.proficiencyBonus + Math.floor((monk.abilities.wis - 10) / 2)))) return false;
      for (const effect of effects) {
        const source = combat.combatants.find(({ id }) => id === effect.sourceId);
        if (effect.spell === "warding_bond") {
          if (linked.has(actor.id) || linked.has(effect.sourceId) || actor.id === effect.sourceId || !source?.hp ||
            source.withdrawn || actor.withdrawn || (encounterDistance(combat, source, actor) ?? 0) > 60) return false;
          linked.add(actor.id);
          linked.add(effect.sourceId);
        }
        if ((effect.spell === "holy_aura" || effect.spell === "holy_aura_blindness") &&
          (source?.concentration?.spell !== "holy_aura" || source.concentration.id !== effect.concentrationId ||
            source.concentration.expiresRound !== effect.expiresRound)) return false;
      }
    }
  }
  if (combat?.combatants.some(({ id, kind, resurrectionPenalty, spiritualWeapon }) => {
    const character = charactersById.get(id);
    if (resurrectionPenalty !== undefined && (kind !== "pc" || character?.supplies?.resurrectionPenalty !== resurrectionPenalty)) return true;
    if (!spiritualWeapon) return false;
    return kind !== "pc" || character?.className !== "cleric" || spiritualWeapon.expiresRound <= combat.round ||
      (combat.layout ? !combat.layout.zones.some(({ id }) => id === spiritualWeapon.zoneId) : spiritualWeapon.zoneId !== undefined);
  })) return false;
   if (combat?.combatants.some(({ lightSpell }) => lightSpell &&
     (lightSpell.expiresRound > combat.round + 1200 || !combat.combatants.some(({ id }) => id === lightSpell.targetId)))) return false;
  if (combat?.combatants.some((actor) => actor.bloodDrain && (!monsterStats(actor)?.bloodDrain ||
    !combat.combatants.some(({ kind, id, zoneId }) => kind === "pc" && id === actor.bloodDrain?.targetId && zoneId === actor.zoneId)))) return false;
  if (combat?.combatants.some((actor) => actor.shriek && !monsterStats(actor)?.shrieker)) return false;
  if (combat?.combatants.some((actor) => actor.regenerationSuppressed &&
    !monsterStats(actor)?.regeneration && !monsterStats(actor)?.vampireRegeneration)) return false;
  if (combat?.combatants.some((actor) => actor.hydra && (!monsterStats(actor)?.hydraHeads ||
    (actor.hydra.heads === 0 && actor.hp > 0)))) return false;
  if (combat?.combatants.some((actor) =>
    (actor.legendaryResistanceSpent ?? 0) > (monsterStats(actor)?.legendaryResistance ?? 0) ||
    (actor.legendaryActionsSpent ?? 0) > (monsterStats(actor)?.legendaryAttack?.uses ?? 0) ||
    (actor.healingTouchSpent ?? 0) > (monsterStats(actor)?.healingTouch?.uses ?? 0))) return false;
  if (combat?.combatants.some(({ id, minorIllusion }) => minorIllusion &&
     (minorIllusion.expiresRound > combat.round + 20 || !combat.layout?.zones.some((zone) => zone.id === minorIllusion.zoneId) ||
      new Set(minorIllusion.discernedBy).size !== minorIllusion.discernedBy.length ||
      minorIllusion.discernedBy.some((observer) => observer === id || !combat.combatants.some((actor) => actor.id === observer))))) return false;
  if (combat?.active && combat.combatants.some(({ id, kind, divineSenseEndsRound: sense, holyNimbusExpiresRound: nimbus }, index) => {
    if (!sense && !nimbus) return false;
    const hero = charactersById.get(id);
    if (kind !== "pc" || !hero) return true;
    if (sense && (!hero.supplies?.divineSenseSpent || sense < combat.round || sense > combat.round + 1 ||
      (sense === combat.round && index < combat.turnIndex))) return true;
    return !!nimbus && (!hero.supplies?.holyNimbusSpent || nimbus < combat.round || nimbus > combat.round + 10 ||
      (nimbus === combat.round && index <= combat.turnIndex));
  })) return false;
  if (combat?.active && combat.combatants.some(({ id, kind, hp, wildShape, sacredWeapon }) => {
    if (!sacredWeapon) return false;
    const hero = charactersById.get(id);
    const gear = hero?.supplies?.equipment;
    return kind !== "pc" || !hp || !!wildShape || !hero || !isDevotion(hero) || hero.supplies?.channelDivinitySpent !== 1 ||
      (sacredWeapon.offhand ? !gear?.offhand : gear?.startingKit && !gear.weapon) ||
      sacredWeapon.expiresRound < combat.round || sacredWeapon.expiresRound > combat.round + 10;
  })) return false;
  if (combat?.active && combat.combatants.some(({ kind, id, hp, shillelagh }) => {
    if (!shillelagh) return false;
    const character = charactersById.get(id);
    return kind !== "pc" || hp <= 0 || !character || shillelaghWeapon(character) !== shillelagh.weapon;
  })) return false;
  if (combat?.spellAreas?.some((area) => {
    const spell = SPELLS[area.spell];
    const source = combat.combatants.find(({ id }) => id === area.sourceId);
    const aim = source?.concentration?.sustained?.zoneId;
    const gustZones = area.spell === "gust_of_wind" && aim && combat.layout
      ? directionalAreaZoneIds(combat.layout, area.originId, aim, SPELLS.gust_of_wind.directionalArea!) : undefined;
    const zones = gustZones ? gustZones.length ? gustZones : [area.originId] : spellAreaZoneIds(combat, area.originId, spell, area.slotLevel);
     return !combat.layout?.zones.some(({ id }) => id === area.originId) ||
       (!area.permanent && (area.spell === "wall_of_stone" ? area.expiresRound < combat.round : area.expiresRound <= combat.round)) ||
       (area.permanent && area.spell !== "wall_of_stone") || Boolean(area.cageForm) !== (area.spell === "forcecage") ||
       (area.panelDamage !== undefined && (!["wall_of_stone", "wall_of_ice"].includes(area.spell) || Object.keys(area.panelDamage).length === 0 ||
         Object.entries(area.panelDamage).some(([id, damage]) => !area.zoneIds.includes(id) || damage > wallPanelMax(area.spell)))) ||
       (area.charge !== undefined && area.spell !== "delayed_blast_fireball") ||
       (area.layersRemoved !== undefined && area.spell !== "prismatic_wall") ||
       ((area.anchorIds !== undefined || area.ceilingFeet !== undefined) && area.spell !== "reverse_gravity") ||
       (area.lightningIds !== undefined && area.spell !== "storm_of_vengeance") ||
       (area.castZoneId !== undefined && !combat.layout?.zones.some(({ id }) => id === area.castZoneId)) ||
       [area.anchorIds, area.lightningIds].some((ids) => ids && (new Set(ids).size !== ids.length ||
         ids.some((id) => !combat.combatants.some((actor) => actor.id === id)))) ||
       area.slotLevel < spell.level || (spell.areaShape?.kind === "wall" ? !validStoredWall(combat, spell, area)
         : zones.length !== area.zoneIds.length || new Set(area.zoneIds).size !== zones.length || area.zoneIds.some((zone) => !zones.includes(zone))) ||
        (area.spell === "gust_of_wind" && area.zoneIds.some((id, index) => id !== zones[index])) ||
        Boolean(area.dc) !== spellAreaNeedsDc(area.spell) ||
       (area.hotZoneIds !== undefined && area.spell !== "wall_of_fire") ||
       (area.guardianDamageDealt !== undefined && area.spell !== "guardian_of_faith") ||
       ((area.exemptIds !== undefined && area.spell !== "prismatic_wall" || area.guardianDamageType !== undefined) && area.spell !== "spirit_guardians") ||
      (area.driftFeet !== undefined && area.spell !== "cloudkill" && area.spell !== "incendiary_cloud") ||
        ((area.spell === "spirit_guardians" || area.spell === "gust_of_wind" || area.spell === "antimagic_field") &&
          area.originId !== source?.zoneId) ||
       (area.spell === "flaming_sphere" && area.originId !== aim) ||
      (area.exemptIds && (new Set(area.exemptIds).size !== area.exemptIds.length ||
        area.exemptIds.some((id) => !combat.combatants.some((actor) => actor.id === id)))) ||
       Boolean(area.concentrationId) !== Boolean(spell.concentration && !area.permanent) ||
      (area.concentrationId !== undefined && (source?.concentration?.id !== area.concentrationId ||
        source.concentration.spell !== area.spell || source.concentration.expiresRound !== area.expiresRound));
   })) return false;
   if (combat?.active && combat.combatants.some((actor) => Boolean(actor.antimagicSuppressed) !== antimagicAt(combat, actor.zoneId))) return false;
   if (combat?.timeStop && (!combat.active || combat.combatants[combat.turnIndex]?.id !== combat.timeStop.casterId ||
     (combat.timeStop.originId && !combat.layout?.zones.some(({ id }) => id === combat.timeStop?.originId)))) return false;
   if (combat?.combatants.some((actor) => actor.spellConditions?.some((effect) => {
     const control = validControlCondition(combat, actor, effect);
     if (control !== undefined) return !control;
    if (effect.spell === "sleep" || effect.spell === "color_spray") {
      return effect.condition !== (effect.spell === "sleep" ? "unconscious" : "blinded") ||
        effect.concentrationId !== undefined || effect.expiresRound === undefined ||
        effect.dc !== undefined || effect.saveModifier !== undefined;
    }
     const source = combat.combatants.find(({ id }) => id === effect.sourceId);
      const definition = SPELLS[effect.spell].condition;
      if (effect.spell === "prismatic_wall" && effect.condition === "blinded" && effect.dc === undefined) {
        return !source || effect.expiresRound === undefined || Boolean(effect.concentrationId || effect.progress || effect.saveModifier !== undefined);
      }
      if (effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall") return !source || Boolean(effect.concentrationId) || !effect.dc ||
        (effect.condition === "blinded" ? effect.expiresRound === undefined || Boolean(effect.progress) :
          !effect.progress || effect.expiresRound !== undefined || effect.saveModifier === undefined ||
          effect.condition !== (effect.progress.failures === 3 ? "petrified" : "restrained"));
      if (effect.spell === "storm_of_vengeance") return !source || effect.condition !== "deafened" ||
        effect.expiresRound === undefined || Boolean(effect.concentrationId);
      if (["compulsion", "reverse_gravity", "telekinesis", "arcane_hand"].includes(effect.spell)) {
        if (!effect.concentrationId || source?.concentration?.id !== effect.concentrationId || source.concentration.spell !== effect.spell) return true;
        if (effect.spell === "compulsion") return effect.condition !== "compelled" || !effect.dc || effect.saveModifier === undefined;
        if (effect.spell === "reverse_gravity") return effect.condition !== "suspended" || !combat.spellAreas?.some(({ concentrationId, zoneIds }) =>
          concentrationId === effect.concentrationId && actor.zoneId && zoneIds.includes(actor.zoneId));
        return effect.spell === "arcane_hand" ? effect.condition !== "grappled" || source.concentration.hand?.targetId !== actor.id :
          effect.condition !== "restrained" || effect.expiresRound === undefined || effect.expiresRound > combat.round + 1;
      }
     if (effect.spell === "sunbeam") {
       return effect.condition !== "blinded" || effect.concentrationId !== undefined ||
         effect.expiresRound === undefined || effect.expiresRound > combat.round + 1;
     }
     if (effect.spell === "heat_metal" || effect.spell === "eyebite") {
       if (!effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
         source.concentration.spell !== effect.spell) return true;
       if (effect.spell === "heat_metal") return effect.condition !== "heated" || effect.expiresRound === undefined ||
         effect.expiresRound > combat.round + 1 || source.concentration.targetId !== actor.id;
       return !["unconscious", "frightened", "sickened"].includes(effect.condition) || effect.expiresRound !== undefined ||
         (effect.condition === "sickened") !== (effect.dc !== undefined && effect.saveModifier !== undefined);
     }
     if (effect.spell === "web" || effect.spell === "black_tentacles") {
      return effect.condition !== "restrained" || effect.dc === undefined || effect.saveModifier !== undefined || effect.expiresRound !== undefined ||
         !combat.spellAreas?.some((area) => area.spell === effect.spell && area.sourceId === effect.sourceId && area.dc === effect.dc &&
          area.concentrationId === effect.concentrationId && actor.zoneId && area.zoneIds.includes(actor.zoneId));
    }
    if (definition?.noRepeatSave) {
      return (effect.spell === "enlarge_reduce" ? effect.condition !== "enlarged" && effect.condition !== "reduced" : effect.condition !== definition.default) ||
        !effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
        source.concentration.spell !== effect.spell || effect.expiresRound !== undefined ||
        (effect.dc !== undefined) !== (effect.spell === "entangle" || effect.spell === "irresistible_dance") || effect.saveModifier !== undefined;
    }
    if (effect.dc === undefined || effect.saveModifier === undefined) return true;
    if (effect.spell === "hideous_laughter" || effect.spell === "slow" || effect.spell === "fear" || effect.spell === "phantasmal_killer") {
      return effect.condition !== definition?.default || !effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
        source.concentration.spell !== effect.spell || effect.expiresRound !== undefined;
    }
    if (effect.spell === "ray_of_enfeeblement") {
      return effect.condition !== "enfeebled" || !effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
        source.concentration.spell !== effect.spell || effect.expiresRound !== undefined;
    }
    if (effect.spell === "blindness_deafness") {
      return effect.concentrationId !== undefined || effect.expiresRound === undefined ||
        (effect.condition !== "blinded" && effect.condition !== "deafened");
    }
    if (effect.spell === "sunburst") {
      return effect.condition !== "blinded" || effect.concentrationId !== undefined || effect.expiresRound === undefined;
    }
    if (effect.spell === "power_word_stun") {
      return effect.condition !== "stunned" || effect.concentrationId !== undefined || effect.expiresRound !== undefined;
    }
    return effect.condition !== "paralyzed" || !effect.concentrationId ||
      source?.concentration?.id !== effect.concentrationId || source.concentration.spell !== effect.spell ||
      source.concentration.expiresRound !== effect.expiresRound;
  }))) return false;
  if (combat?.combatants.some(({ heroism, temporaryHp }) =>
    heroism?.some(({ sourceId, concentrationId }) => !combat.combatants.some(({ id, concentration }) =>
      id === sourceId && concentration?.id === concentrationId && concentration.spell === "heroism")) ||
    (temporaryHp?.concentrationId && !heroism?.some(({ concentrationId }) => concentrationId === temporaryHp.concentrationId)))) return false;
  if (combat?.combatants.some((actor) => actor.monsterSlotsUsed?.some((used, index) =>
    used > (monsterStats(actor)?.spellcasting?.slots[index] ?? 0)))) return false;

  if (combat?.combatants.some((actor) => {
    const turning = actor.turnedUndead;
    if (!turning) return false;
    const source = charactersById.get(turning.sourceId);
    const type = monsterStats(actor)?.creatureType;
    const unholy = source && isDevotion(source) && source.supplies?.channelDivinitySpent === 1;
    return (type !== "undead" && !(unholy && type === "fiend")) || actor.hp <= 0 || actor.withdrawn ||
      (!unholy && (source?.className !== "cleric" || source.level < 2)) ||
      !combat.combatants.some(({ id }) => id === turning.sourceId) ||
      turning.expiresRound < combat.round || turning.expiresRound > combat.round + 10;
  })) return false;
  const control = combat?.turn?.control;
  if (combat && control) {
    const actor = combat.combatants[combat.turnIndex];
    if (!actor) return false;
    if (control.kind === "command" && !actor.spellConditions?.some((effect) => effect.spell === "command" &&
      effect.startsRound === combat.round && effect.sourceId === control.sourceId && effect.command === control.word)) return false;
    if (control.kind === "confusion") {
      if ((control.direction !== undefined) !== (control.roll === 1) ||
        (control.previousZone && !combat.layout?.zones.some(({ id }) => id === control.previousZone))) return false;
      if (control.targetId && (![7, 8].includes(control.roll) || control.targetId === actor.id ||
        !combat.combatants.some(({ id }) => id === control.targetId))) return false;
    }
  }
   if (combat?.turn?.turnedUndeadFlight) {
     const mover = combat.combatants[combat.turnIndex];
     if (mover?.kind !== "monster" || !combat.turn.dashed || combat.turn.action !== "other") return false;
  }
  if (combat?.combatants.some((actor) => {
     const shape = actor.wildShape;
     const druid = charactersById.get(actor.id);
     if (actor.wildShapeRelentlessSpent !== (actor.kind === "pc" ? druid?.supplies?.wildShapeRelentlessSpent : undefined)) return true;
     if (!shape) return false;
     const stats = wildShapeStats(actor);
      if (!stats || actor.hp <= 0 || actor.hp > stats.hp || (actor.withdrawn && shape.magic) ||
        actor.maxHp !== stats.hp || actor.ac !== stats.ac || shape.normalHp > shape.normalMaxHp) return true;
     if (shape.magic) {
       const { spell, sourceId, concentrationId } = shape.magic;
       const source = combat.combatants.find(({ id }) => id === sourceId);
       return !formOptions(spell, druid?.level, actor).some(({ key }) => key === shape.form) ||
         (spell === "shapechange" && sourceId !== actor.id) ||
         (concentrationId ? source?.concentration?.id !== concentrationId || source.concentration.spell !== spell ||
           source.concentration.expiresRound !== shape.expiresRound || shape.expiresRound < combat.round : spell !== "true_polymorph") ||
         (actor.kind === "pc" && (!druid || druid.hp !== Math.min(druid.maxHp, shape.normalHp) || druid.ac !== shape.normalAc));
     }
     return actor.kind !== "pc" || druid?.className !== "druid" || !wildShapeForms(druid.level).some((form) => form === shape.form) ||
       druid.hp !== Math.min(druid.maxHp, shape.normalHp) ||
       druid.maxHp + (actor.aid?.amount ?? 0) - (actor.harmReduction?.amount ?? 0) !== shape.normalMaxHp ||
      druid.ac !== shape.normalAc ||
       (!actor.withdrawn && shape.expiresRound < combat.round) ||
       shape.expiresRound > combat.round + Math.floor(druid.level / 2) * 600;
  })) return false;

   const activeCombatant = combat?.combatants[combat.turnIndex];
   const spellBudget = combat?.turn;
   const spentMonsterSpell = activeCombatant?.kind === "monster" && Boolean(monsterStats(activeCombatant)?.spellcasting) &&
     (spellBudget?.action === "cantrip" || spellBudget?.action === "leveled-spell" || spellBudget?.bonusSpell === true);
   const legendaryResumeIndex = combat?.turn?.legendaryReadyResumeIndex;
   const lastLegendaryAttacker = legendaryResumeIndex !== undefined ? combat?.combatants[legendaryResumeIndex - 1] : undefined;
   const legendaryReadySourceId = lastLegendaryAttacker?.legendaryActionsSpent && monsterStats(lastLegendaryAttacker)?.legendaryAttack
     ? lastLegendaryAttacker.id : undefined;
   const departure = combat?.turn?.readyDeparture;
   if (departure && (!combat?.active || activeCombatant?.kind !== "pc" || legendaryResumeIndex !== undefined ||
     !validDeparture(combat, departure.destination) || combat.turn?.readyQueueFromMovement || combat.turn?.readyQueueFromSpell ||
     !combat.combatants.some((actor) => actor.id === departure.attackerId && actor.kind === "monster" &&
       !partySide(actor) && actor.reactionSpent))) return false;
   const offTurnSourceId = departure?.attackerId ?? legendaryReadySourceId;
   const normalAttackReady = activeCombatant?.kind === "monster" && (combat?.turn?.monsterAttacks || combat?.turn?.finishAfterAttackReady);
   const outerReaction = pendingCombatReaction(combat);
   if (combat?.pendingShield && combat.pendingReaction) return false;
   const counterspell = outerReaction?.kind === "counterspell" ? outerReaction : undefined;
   const root = counterspell?.chain?.root ?? counterspell;
   const magicCast = root?.magicCast;
   const shieldCast = root?.shieldCast;
   if (combat && counterspell && root) {
     const challenged = combat.combatants.find(({ id }) => id === counterspell.attackerId);
     const reactor = combat.combatants.find(({ id }) => id === counterspell.targetId);
     const observer = charactersById.get(counterspell.targetId);
     const declined = new Set(counterspell.declined);
     const reserved = magicCast || shieldCast ? root.attackerId : undefined;
     const heroIds = new Set(combat.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id));
     if (!combat.active || !challenged || !reactor || !observer?.playerId || reactor.id === reserved ||
       !counterspellResponseSlots(observer, root).length || !canCounterMonsterCast(combat, reactor, challenged) ||
       declined.size !== (counterspell.declined?.length ?? 0) || declined.has(reactor.id) ||
       [...declined].some((id) => !heroIds.has(id))) return false;
     if (counterspell.chain) {
       const attempts = counterspell.chain.attempts;
       const top = attempts[attempts.length - 1];
       const previous = attempts.at(-2)?.casterId ?? root.attackerId;
       const owners = new Set(attempts.map(({ casterId }) => casterId));
       const rootDeclined = new Set(root.declined);
       if (counterspell.spell !== "counterspell" || counterspell.heroCast || counterspell.magicCast || counterspell.shieldCast || counterspell.originId ||
         root.spell === "counterspell" || root.attackerId === root.targetId || !heroIds.has(root.targetId) ||
         rootDeclined.size !== (root.declined?.length ?? 0) || [...rootDeclined].some((id) => !heroIds.has(id)) ||
         top.casterId !== counterspell.attackerId || top.slotLevel !== counterspell.slotLevel || previous !== counterspell.spellTargetId ||
         (top.declined ?? []).length !== declined.size || top.declined?.some((id) => !declined.has(id)) ||
         owners.size !== attempts.length || (reserved && owners.has(reserved)) ||
         attempts.some(({ casterId, slotLevel, declined: passed }) => {
           const character = charactersById.get(casterId);
           return !character?.playerId || !character.slotsUsed[slotLevel - 1] ||
             !characterSpells(character).some(({ key }) => key === "counterspell") ||
             !combat.combatants.some((actor) => actor.id === casterId && actor.reactionSpent) ||
             new Set(passed).size !== (passed?.length ?? 0) || passed?.some((id) => !heroIds.has(id));
         })) return false;
     }
   }
   if (combat && root && (magicCast || shieldCast)) {
     const caster = combat.combatants.find(({ id }) => id === root.attackerId);
     const character = charactersById.get(root.attackerId);
     const prompt = magicCast?.prompt ?? shieldCast!;
     if (root.heroCast || (magicCast && shieldCast) || root.originId || !caster || !character?.playerId ||
       caster.id !== prompt.targetId || root.spellTargetId !== prompt.targetId) return false;
      if (magicCast) {
        if (root.spell !== (magicCast.prompt.kind === "hellish-rebuke" ? "hellish_rebuke" : "feather_fall") ||
          (magicCast.innate && (root.spell !== "hellish_rebuke" || root.slotLevel !== 2)) ||
          (magicCast.prompt.kind === "hellish-rebuke" && magicCast.prompt.empowered) ||
          !prepareMagicReaction(combat, character, magicCast.prompt, { id: prompt.id, response: "cast",
              slotLevel: magicCast.innate ? 0 : root.slotLevel, protectedIds: magicCast.protectedIds, metamagic: magicCast.metamagic }).ok) return false;
     } else if (root.spell !== "shield" || !shieldSpellSlots(character).includes(root.slotLevel) ||
       !applyAttackReaction({ ...combat, pendingReaction: shieldCast }, "shield")) return false;
   }
     const reaction = magicCast?.prompt ?? shieldCast ?? root ?? outerReaction;
     if (combat && reaction?.kind === "gaze-consent") {
       const caster = charactersById.get(reaction.attackerId);
       if (!caster?.playerId || !validGazeConsent(combat, caster, reaction)) return false;
     }
    if (combat && reaction?.kind === "empowered-spell") {
      const caster = charactersById.get(reaction.targetId);
      if (!caster || !pendingEmpoweredDamage(combat, caster, reaction)) return false;
    }
   if (combat && (reaction?.kind === "feather-fall" || reaction?.kind === "hellish-rebuke" || reaction?.kind === "retaliation")) {
     const actor = combat.combatants.find(({ id }) => id === reaction.targetId);
     const character = charactersById.get(reaction.targetId);
      if (!combat.active || !actor || !character?.playerId) return false;
      if (reaction.kind === "hellish-rebuke" && reaction.empowered && !validEmpoweredRebuke(combat, character, reaction)) return false;
     if (reaction.kind === "retaliation" ? !(reaction.giantKiller ? canGiantKiller : canRetaliate)(combat, character, reaction.attackerId) :
         reaction.kind === "feather-fall" ? !validFeatherFall(combat, character, reaction.falling) :
         !spellReactionSlots(combat, actor, character, "hellish_rebuke").length) return false;
      if (reaction.kind !== "feather-fall") {
        const source = combat.combatants.find(({ id }) => id === reaction.attackerId);
        const active = combat.combatants[combat.turnIndex];
         const remaining = reaction.remainingTargets ?? [];
         const damage = reaction.remainingDamage ?? [];
          const continuation = reaction.continuation;
          if (reaction.kind === "retaliation" && reaction.giantKiller &&
            (!continuation || !["departure", "after-monster-attack", "after-monster-spell", "after-legendary-attack"].includes(continuation.kind) ||
              remaining.length || damage.length)) return false;
        if (!source || source.id === actor.id || !isCombatTarget(source) ||
          (reaction.kind === "hellish-rebuke" && (!canSeeCombatant(combat, actor, source) || !canReachReactionTarget(combat, actor, source))) ||
           new Set(remaining).size !== remaining.length || remaining.some((id) => id === actor.id || id === source.id ||
             !combat.combatants.some((entry) => entry.id === id && entry.kind === "pc")) ||
           (remaining.length > 0 && damage.length > 0) ||
           new Set(damage.map(({ sourceId, targetId }) => JSON.stringify([sourceId, targetId]))).size !== damage.length ||
           damage.some(({ sourceId, targetId }) => sourceId === targetId || (sourceId === source.id && targetId === actor.id) ||
             !combat.combatants.some(({ id }) => id === sourceId) || !charactersById.has(targetId)) ||
           (continuation?.kind === "delayed-acid" && active?.id !== actor.id) ||
           ((continuation?.kind === "finish-monster-attack" || continuation?.kind === "after-monster-spell" ||
             continuation?.kind === "after-monster-attack") &&
             (active?.id !== source.id || source.kind !== "monster")) ||
           (continuation?.kind === "after-monster-attack" && continuation.next === "continue" && !combat.turn?.monsterAttacks) ||
           (continuation?.kind === "after-monster-spell" && (!spentMonsterSpell ||
             (!continuation.endTurn && !spellBudget?.bonusSpell))) ||
           (continuation?.kind === "after-legendary-attack" && (active?.id !== actor.id || !monsterStats(source)?.legendaryAttack ||
             !source.legendaryActionsSpent)) ||
            (continuation?.kind === "spell-rays" && !validPendingRays(combat, continuation.cast, source.id, charactersById.get(source.id))) ||
            (continuation?.kind === "readied-route" && (!combat.combatants.some((mover) =>
              mover.id === continuation.moverId && mover.kind === "pc" && mover.reactionSpent && !mover.readiedMove) ||
              !continuation.zoneIds.every((zoneId) => combat.layout?.zones.some(({ id }) => id === zoneId)))) ||
           (continuation?.kind === "departure" && (source.kind !== "monster" ||
             !validDepartureMover(combat, actor, continuation)))) return false;
     } else if (new Set(reaction.falling.map(({ targetId }) => targetId)).size !== reaction.falling.length ||
       reaction.falling.some(({ targetId }) => !combat.combatants.some(({ id, withdrawn }) => id === targetId && !withdrawn))) return false;
      } else if (combat && reaction?.kind === "ready-attack" && reaction.bardicRoll) {
        const actor = combat.combatants.find(entry => entry.id === reaction.targetId);
         const { attack, victimId, naturalAttack, thrown } = reaction.bardicRoll;
         const victim = combat.combatants.find(entry => entry.id === victimId);
         const character = charactersById.get(reaction.targetId);
         if (!combat.active || combat.timeStop || reaction.hit || reaction.automatic || reaction.triggerSourceId ||
           actor?.kind !== "pc" || !actor.playerId || !canReact(actor) || readiedAction(actor) ||
           !actor.inspiration || actor.inspiration.expiresRound <= combat.round ||
           !character || !victim || actor === victim || !canTargetCombatant(combat, actor, victim) ||
            naturalAttack === "swallow" || !validSavedNaturalAttack(actor, victim, naturalAttack) || (naturalAttack !== undefined && thrown) ||
           (encounterEffectDistance(combat, actor, victim) ?? 0) >
             weaponDistanceLimit(combat, actor, characterWeapon(character, actor, false, false, thrown, false, naturalAttack)) ||
          attack.total !== attack.natural + attack.modifier || !validSaveFace(attack)) return false;
      } else if (combat && reaction?.kind === "ready-attack" && reaction.hit) {
       const actor = combat.combatants.find(({ id }) => id === reaction.targetId);
       const character = charactersById.get(reaction.targetId);
        const { attack, victimId, critical, uncannyDodge, naturalAttack } = reaction.hit;
       const victim = combat.combatants.find(({ id }) => id === victimId);
       if (!combat.active || combat.timeStop || actor?.kind !== "pc" || !actor.playerId || !canReact(actor) ||
         readiedAction(actor) || reaction.automatic || reaction.triggerSourceId || !character || !victim || victim === actor ||
            !canTargetCombatant(combat, actor, victim) || naturalAttack === "swallow" || !validSavedNaturalAttack(actor, victim, naturalAttack) ||
          characterWeapon(character, actor, false, false, false, false, naturalAttack).range ||
         (!divineSmiteSlots(character).length && (stunningStrikeDC(character) === null || !kiRemaining(character))) ||
         (uncannyDodge && (victim.kind !== "pc" || !victim.reactionSpent))) return false;
       const distance = encounterEffectDistance(combat, actor, victim) ?? 5;
         if (distance > (characterWeapon(character, actor, false, false, false, false, naturalAttack).reach ?? 5) ||
          !validSaveFace(attack) || attack.total !== attack.natural + attack.modifier ||
         !attackHits(attack, combatArmorClass(combat, victim, actor)) ||
         critical !== (attack.natural === 20 || conditionCriticalOnHit(victim, distance))) return false;
      } else if (combat && reaction?.kind === "ready-spell" && reaction.spellRoll) {
        const { spell: key, slotLevel, metamagic, victimId, attack } = reaction.spellRoll;
        const caster = charactersById.get(reaction.targetId);
        const actor = combat.combatants.find(entry => entry.id === reaction.targetId);
        const victim = combat.combatants.find(entry => entry.id === victimId);
        const spell = metamagic ? caster && readyMetamagicSpell(caster, SPELLS[key], metamagic, true) : SPELLS[key];
        if (!combat.active || combat.timeStop || reaction.automatic || reaction.triggerSourceId || !caster?.playerId ||
          actor?.kind !== "pc" || !actor.reactionSpent || !canTakeCombatAction(actor) || readiedAction(actor) ||
          !actor.inspiration || actor.inspiration.expiresRound <= combat.round || !victim ||
          !spell || spell.resolution !== "attack" || spell.group ||
          !characterSpells(caster).some(candidate => candidate.key === key) ||
          (spell.level ? !slotLevel || slotLevel < spell.level || !caster.slotsUsed[slotLevel - 1] : slotLevel !== undefined) ||
          !canTargetCombatant(combat, actor, victim, spell) ||
          (encounterEffectDistance(combat, actor, victim) ?? 0) > (spellRangeFeet(spell) ?? Infinity) ||
          !validSaveFace(attack) || attack.total !== attack.natural + attack.modifier) return false;
      } else if (combat && (reaction?.kind === "ready-attack" || reaction?.kind === "ready-move" || reaction?.kind === "ready-spell")) {
      const actor = combat.combatants.find(({ id }) => id === reaction.targetId);
       const ready = actor && readiedAction(actor);
       const fromMovement = reaction.automatic === "enemy-entered-range";
       const fromOffTurnAttack = reaction.automatic === "enemy-finished-attack" && reaction.triggerSourceId &&
         reaction.triggerSourceId === offTurnSourceId;
      if (!combat.active || combat.timeStop || actor?.kind !== "pc" || !actor.playerId || !canReact(actor) ||
        ready?.kind !== reaction.kind || (reaction.kind === "ready-spell" && !canReleaseReadiedSpell(combat, actor)) ||
        reaction.automatic !== automaticReadyTrigger(ready) ||
        (reaction.triggerSourceId && !fromMovement && !fromOffTurnAttack) ||
        (reaction.automatic === "enemy-finished-spell" && !spentMonsterSpell) ||
        (reaction.automatic === "enemy-finished-attack" && !fromOffTurnAttack && !normalAttackReady) ||
        (reaction.automatic && !canTriggerAutomaticReady(combat, actor, reaction.automatic, reaction.triggerSourceId))) return false;
    } else if (combat && reaction?.kind === "slow-fall") {
      if (!validSlowFall(combat, reaction, (id) => charactersById.get(id))) return false;
    } else if (combat && reaction?.kind === "cleansing-touch") {
      const hero = charactersById.get(reaction.attackerId);
      if (!hero || reaction.attackerId === reaction.targetId || !prepareCleansingTouch(combat, hero, reaction).ok) return false;
    } else if (combat && reaction?.kind === "save") {
    const hero = charactersById.get(reaction.targetId);
    if (reaction.monsterSave && (!hero?.playerId || !pendingMonsterSave(combat, reaction, hero))) return false;
    if (reaction.fallFocus && (!hero?.playerId || !pendingFallFocus(combat, reaction))) return false;
    if (reaction.hazard && (!hero?.playerId || !pendingHazardSave(combat, reaction, hero))) return false;
    if (reaction.playerBurst) {
      const { sourceId, spell, slotLevel } = reaction.playerBurst;
      const caster = charactersById.get(sourceId);
      if (!hero?.playerId || !caster || !pendingPlayerBurst(combat, reaction, hero, caster)) return false;
      const known = characterSpells(caster);
      if (reaction.playerBurst.kind === "focus" && reaction.playerBurst.rays &&
        !validPendingRays(combat, reaction.playerBurst.rays, sourceId, caster)) return false;
       const paid = (slotLevel === 0 ? reaction.playerBurst.readied || (combat.turn?.surgeAction ?? combat.turn?.action) === "cantrip" ||
         castMetamagic(combat.turn, spell, reaction.playerBurst.readied) === "quickened"
        : caster.slotsUsed[slotLevel - 1]) && known.some(s => s.key === spell);
      const wished = !reaction.playerBurst.readied && slotLevel === SPELLS[spell].level && caster.slotsUsed[8] &&
        known.some(s => s.key === "wish") && wishCanDuplicate(SPELLS[spell]);
      const arcanum = slotLevel === SPELLS[spell].level && mysticArcanumStatus(caster, SPELLS[spell]) === "spent";
      if (!paid && !wished && !arcanum) return false;
    }
    if (reaction.playerBurst?.kind !== "focus" && !reaction.hazard?.focus && !reaction.fallFocus && reaction.monsterSave?.kind !== "concentration" && Math.max(reaction.dc, reaction.failed?.dc ?? 0, reaction.inspired?.dc ?? 0) > 40) return false;
    if (reaction.danceConcentrationId && (!hero?.playerId || !validDanceSave(combat, reaction))) return false;
    if (reaction.endTurn && (!hero?.playerId || !pendingEndSave(combat, reaction))) return false;
    if (reaction.grease && (!hero?.playerId || !pendingGreaseSave(combat, reaction, hero))) return false;
    if (reaction.initialSpell) {
      if (!hero?.playerId || !pendingInitialSave(combat, reaction)) return false;
        const { casterId, spell, slotLevel, readied, readiedMetamagic } = reaction.initialSpell;
        const source = readied ? combat.combatants.find(actor => actor.id === casterId) : combat.combatants[combat.turnIndex];
       const budget = castMetamagic(combat.turn, spell) === "quickened" ? combat.turn?.bonusSpell :
         (combat.turn?.surgeAction ?? combat.turn?.action) === "leveled-spell";
        if (source?.id !== casterId || (!readied && !budget)) return false;
      if (source.kind === "pc") {
         const caster = charactersById.get(casterId);
         if (!caster || spellSaveDC(caster, SPELLS[spell]) !== reaction.dc) return false;
          const option = castMetamagic(combat.turn, spell, readied);
          if (readiedMetamagic && !readyMetamagicSpell(caster, SPELLS[spell], readiedMetamagic, true)) return false;
         if (option && !canUseMetamagic(caster, SPELLS[spell], option, true, slotLevel)) return false;
        const known = characterSpells(caster);
         const invocation = spell === "bane" && hasThiefOfFiveFates(caster) && caster.supplies?.thiefOfFiveFatesSpent &&
           slotLevel === maxSpellLevelFor("warlock", caster.level);
         const paid = caster.slotsUsed[slotLevel - 1] && (invocation || known.some(s => s.key === spell));
        const wished = slotLevel === SPELLS[spell].level && caster.slotsUsed[8] &&
          known.some(s => s.key === "wish") && wishCanDuplicate(SPELLS[spell]);
        if (!paid && !wished) return false;
      }
    }
    if (reaction.inspired) {
      const die = combat.combatants.find(({ id }) => id === reaction.targetId)?.inspiration;
      const { natural, modifier, total } = reaction.inspired;
      if (reaction.failed || !die || die.expiresRound <= combat.round || natural + modifier !== total ||
        modifier < -50 || modifier > 60) return false;
    }
    if (reaction.failed && (!hero || !saveReroll(hero) ||
      reaction.failed.natural + reaction.failed.modifier >= reaction.failed.dc)) return false;
    if (!combat.active || !combat.combatants.some(({ id, kind, withdrawn }) =>
      id === reaction.targetId && kind === "pc" && !withdrawn)) return false;
   } else if (combat && reaction?.kind === "counterspell") {
     const caster = combat.combatants[combat.turnIndex];
     if (!caster || caster.id !== reaction.attackerId) return false;
     if (reaction.heroCast) {
       const owner = charactersById.get(caster.id);
           const { targetIds, grouped, duplicate, readyTrigger, readyEnemyTurnWithinFeet, readyEnemyEntersWithinFeet,
              advantage, interactive, metamagic, repellingBeams, familiarId } = reaction.heroCast;
        const prepared = { trigger: readyTrigger ?? "", enemyTurnWithinFeet: readyEnemyTurnWithinFeet,
          enemyEntersWithinFeet: readyEnemyEntersWithinFeet, enemyCastsWithinFeet: reaction.heroCast.readyEnemyCastsWithinFeet,
          enemyAttacksWithinFeet: reaction.heroCast.readyEnemyAttacksWithinFeet };
        const baseSpell = SPELLS[reaction.spell];
         const casting = metamagic && owner ? readyTrigger ? readyMetamagicSpell(owner, baseSpell, metamagic)
           : canUseMetamagic(owner, baseSpell, metamagic, false, reaction.slotLevel) : baseSpell;
         if (!casting || (metamagic && (duplicate || isSubtleCastingUnnoticeable(casting, metamagic)))) return false;
        const spell = duplicate ? SPELLS[duplicate] : casting;
        const target = combat.combatants.find(({ id }) => id === targetIds[0]);
        const familiar = familiarId && touchSpellFamiliars(combat, caster, spell).find(({ id }) => id === familiarId);
        if (familiarId && (!familiar || !target || readyTrigger || grouped || duplicate || metamagic ||
          familiarTouchBlocker(combat, familiar, target, spell))) return false;
         if (caster.kind !== "pc" || !canTakeCombatAction(caster) || !owner || !target || target.id !== reaction.spellTargetId || reaction.originId ||
           (repellingBeams && (!grouped || readyTrigger || !validRepellingBeams(combat, owner, spell.key, targetIds, repellingBeams))) ||
          !characterSpells(owner).some(({ key }) => key === casting.key) || !spendCombatAction(combatTurn(combat), casting).ok ||
           hasMultipleAutomaticReadyTriggers(prepared) ||
           (automaticReadyDistance(prepared) && (!readyTrigger || !combat.layout || !caster.zoneId)) ||
         (duplicate && (casting.key !== "wish" || reaction.slotLevel !== 9 || !wishCanDuplicate(spell))) ||
         (casting.level ? !combatSpellSlotLevels(owner, casting).includes(reaction.slotLevel) : reaction.slotLevel !== 0)) return false;
        if (readyTrigger) {
          if (targetIds.length !== 1 || target.id !== caster.id || grouped || duplicate || advantage || interactive ||
            !ReadiedSpellKeySchema.safeParse(casting.key).success) return false;
        } else if (grouped) {
           if ((!spellUsesAttackSequence(spell) && spell.key !== "magic_missile" && !(spell.key === "jump" && spell.twinned)) ||
            validateSpellGroupTargets(combat, owner, spell, duplicate ? spell.level : reaction.slotLevel, targetIds)) return false;
        } else if (targetIds.length !== 1 || spell.group || (spell.resolution !== "attack" && spell.key !== "jump") ||
         (spell.key === "produce_flame" && caster.produceFlameExpiresRound !== undefined) ||
          combatTargetBlocker(combat, familiar || caster, target, spell) ||
          (encounterEffectDistance(combat, familiar || caster, target) ?? 0) > (spellRangeFeet(spell) ?? 0)) return false;
     } else if (!pendingMonsterSpellChoice(combat, reaction)) return false;
  } else if (combat && reaction?.kind === "opportunity") {
    const mover = combat.combatants[combat.turnIndex];
    const hero = combat.combatants.find(({ id }) => id === reaction.targetId);
    if (!combat.active || !combat.turn?.opportunityDestination ||
      !combat.layout?.zones.some(({ id }) => id === combat.turn?.opportunityDestination) ||
      mover?.id !== reaction.attackerId || mover.kind !== "monster" ||
      mover.hp <= 0 || hero?.kind !== "pc" || hero.hp <= 0 || hero.withdrawn || hero.reactionSpent ||
      !canSeeCombatant(combat, hero, mover)) return false;
    if (reaction.hit) {
      const character = charactersById.get(hero.id);
      const { attack, naturalAttack } = reaction.hit;
      const hasChoice = character && (divineSmiteSlots(character).length ||
        (stunningStrikeDC(character) !== null && kiRemaining(character) > 0));
       const weapon = character && characterWeapon(character, hero, false, false, false, false, naturalAttack);
        if (!weapon || !hasChoice || naturalAttack === "swallow" || !validSavedNaturalAttack(hero, mover, naturalAttack) || weapon.range ||
         (encounterEffectDistance(combat, hero, mover) ?? Infinity) > (weapon.reach ?? 5) || !validSaveFace(attack) ||
        attack.total !== attack.natural + attack.modifier || !attackHits(attack, combatArmorClass(combat, mover, hero))) return false;
    }
    } else if (combat && reaction?.kind === "magic-missile-shield") {
      const attacker = reaction.heroCast?.readied ? combat.combatants.find(({ id }) => id === reaction.attackerId)
        : combat.combatants[combat.turnIndex];
     const target = combat.combatants.find(({ id }) => id === reaction.targetId);
     const caster = attacker && monsterStats(attacker)?.spellcasting;
     const hero = charactersById.get(reaction.targetId);
      if (!combat.active || attacker?.id !== reaction.attackerId || target?.kind !== "pc" ||
        !canReact(target) || target.shielded || !hero?.playerId || !shieldSpellSlots(hero).length) return false;
      if (reaction.heroCast) {
          const { targetIds, protection, declined, wish, readied, metamagic } = reaction.heroCast;
         const character = charactersById.get(attacker.id);
         const spell = metamagic && character ? readied ? readyMetamagicSpell(character, SPELLS.magic_missile, metamagic, true)
           : canUseMetamagic(character, SPELLS.magic_missile, metamagic) : SPELLS.magic_missile;
         if (!spell || (metamagic && wish)) return false;
         const casting = wish ? SPELLS.wish : spell;
        const skipped = [...declined, ...protection.map(({ targetId }) => targetId)];
         if (attacker.kind !== "pc" || !character ||
           (readied ? (wish || !attacker.reactionSpent || !character.slotsUsed[reaction.slotLevel - 1])
             : ((wish && reaction.slotLevel !== 9) || !characterSpells(character).some(({ key }) => key === casting.key) ||
               !combatSpellSlotLevels(character, casting).includes(reaction.slotLevel) || !spendCombatAction(combatTurn(combat), casting).ok)) ||
            validateSpellGroupTargets(combat, character, spell, wish ? 1 : reaction.slotLevel, targetIds, undefined, readied) ||
          !targetIds.includes(target.id) || skipped.includes(target.id) || new Set(skipped).size !== skipped.length ||
          skipped.some((id) => !targetIds.includes(id))) return false;
      } else if (!caster?.prepared.includes("magic_missile") ||
        (!caster.atWill?.includes("magic_missile") && !(attacker.monsterSlotsUsed?.[reaction.slotLevel - 1] ?? 0))) return false;
   } else if (combat && reaction?.kind === "death-save-inspiration") {
     const { targetId, attackerId, roll, auraBonus, spellBonus } = reaction;
     const actor = combat.combatants[combat.turnIndex];
     if (!combat.active || actor?.id !== targetId || targetId !== attackerId || !charactersById.get(targetId)?.playerId ||
       actor.withdrawn || !isDying(actor) || !actor.inspiration || actor.inspiration.expiresRound <= combat.round ||
       roll.total !== roll.natural + roll.modifier || (roll.mode === "normal") !== (roll.discarded === null) ||
       roll.modifier !== auraBonus + spellBonus + (actor.diamondSoulBonus ?? 0) - (actor.resurrectionPenalty ?? 0)) return false;
   } else if (combat && reaction?.kind === "spell-check-inspiration") {
     const hero = charactersById.get(reaction.targetId);
     if (!hero?.playerId || !validSpellCheckInspiration(combat, hero, reaction)) return false;
   } else if (combat && reaction?.kind === "maneuver-inspiration") {
     const hero = charactersById.get(reaction.targetId);
     if (!hero?.playerId || !validManeuverInspiration(combat, hero, reaction)) return false;
   } else if (combat && reaction?.kind === "check-inspiration") {
     const { targetId, attackerId, skill, roll, budget } = reaction;
     const hero = charactersById.get(targetId);
     const actor = combat.combatants[combat.turnIndex];
     const turn = combat.turn;
     if (!combat.active || !turn || actor?.id !== targetId || attackerId !== targetId || !hero?.playerId ||
       !actor.inspiration || actor.inspiration.expiresRound <= combat.round || !canTakeCombatAction(actor)) return false;
     if (skill === "encounter-task") {
       if (!validEncounterTaskInspiration(combat, hero, reaction)) return false;
     } else if (reaction.taskId || (skill !== "stealth" && budget !== "action") ||
       (skill === "medicine" ? !stabilizationTargets(combat, actor).some(patient => patient.id === reaction.patientId)
         : reaction.patientId !== undefined) ||
       (skill === "stealth" && !hidingObservers(combat, actor).length) ||
       (budget === "bonus" ? !turn.bonusActionUsed || !bonusHideFeature(hero) : budget === "haste" ? !turn.hasteActionUsed :
         (turn.surgeAction ?? turn.action) !== "other") ||
       (roll.effectiveFace ?? roll.natural) !== Math.max(roll.natural, reliableTalentMinimum(hero, skill) ?? 1) ||
       roll.total !== (roll.effectiveFace ?? roll.natural) + roll.modifier) return false;
      } else if (combat && reaction?.kind === "cutting-words") {
        if (!validCuttingWords(combat, reaction, id => charactersById.get(id))) return false;
      } else if (combat && reaction?.kind === "cutting-words-area") {
        if (!validAreaCuttingWords(combat, reaction, id => charactersById.get(id))) return false;
     } else if (combat && reaction?.kind === "protection") {
       if (!validProtection(combat, reaction, id => charactersById.get(id))) return false;
    } else if (combat && reaction?.kind === "ray-inspiration") {
     const { attack, cast, targetId, attackerId } = reaction;
     const caster = charactersById.get(targetId);
     const actor = combat.combatants.find(candidate => candidate.id === targetId);
     if (!combat.active || attackerId !== targetId || !caster?.playerId || !actor?.inspiration ||
       actor.inspiration.expiresRound <= combat.round || actor.hp <= 0 || actor.withdrawn ||
       attack.total !== attack.natural + attack.modifier || !validPendingRays(combat, cast, targetId, caster)) return false;
    } else if (combat && reaction?.kind === "return-missile") {
      const readied = reaction.next === "readied-attack";
      const source = readied ? combat.combatants.find(actor => actor.id === reaction.attackerId) : combat.combatants[combat.turnIndex];
     const monk = combat.combatants.find(actor => actor.id === reaction.targetId);
     const hero = charactersById.get(reaction.targetId);
       if (!combat.active || combat.timeStop || !source || source.id !== reaction.attackerId ||
         !hero?.playerId || !kiRemaining(hero) || monk?.kind !== "pc" || !monk.reactionSpent || !canTakeCombatAction(monk) ||
         !missileTargets(combat, monk).length) return false;
        if (reaction.next === "hero-turn" || readied) {
          const shooter = charactersById.get(source.id);
          if (!shooter || !caughtHeroProjectile(combat, shooter, monk, reaction.thrownHand, readied) ||
             !hasMissileCatchingHand(combat, hero, monk) || combat.turn?.pendingAttack) return false;
       } else {
         if (source.kind !== "monster" || reaction.thrownHand || !canCatchMissile(combat, hero, source, monk)) return false;
         const attacks = combat.turn?.monsterAttacks ?? 0;
         const total = monsterStats(source)?.rangedAttacks ?? 1;
         if (reaction.next === "continue" ? !combat.turn?.monsterRangedVolley || !attacks || attacks >= total :
           reaction.next !== "finish" || attacks + 1 !== total && !source.conditions.includes("slowed") && combat.turn?.control?.kind !== "confusion") return false;
       }
   } else if (combat && (reaction?.kind === "shield" || reaction?.kind === "uncanny-dodge" || reaction?.kind === "deflect-missiles")) {
     const { attackerId, targetId, attack, targetAc, kind } = reaction;
     const active = combat.combatants[combat.turnIndex];
     const attacker = combat.combatants.find(({ id }) => id === attackerId);
     const target = combat.combatants.find(({ id }) => id === targetId);
      const { departure, heroWeapon, heroSpell, summonedAttack, legendaryAttack, heroRays } = reaction;
     const hero = charactersById.get(targetId);
     if (!combat.active || !attacker || attacker.hp <= 0 || attacker.withdrawn || attackerId === targetId ||
       target?.kind !== "pc" || !canReact(target) ||
       (kind === "shield" && (target.shielded || target.rage)) ||
        [departure, heroWeapon, heroSpell, summonedAttack, legendaryAttack, heroRays].filter(Boolean).length > 1 ||
       attack.total !== attack.natural + attack.modifier || !attackHits(attack, targetAc, heroWeapon?.criticalThreshold)) return false;
     if (departure) {
        if (attacker.kind !== "monster" || reaction.ranged || reaction.monsterSpell ||
          !validDepartureMover(combat, target, departure) ||
         !opportunityAttackers(combat, target, departure.destination).some(({ enemy, weapon }) => enemy.id === attackerId && weapon)) return false;
      } else if (legendaryAttack) {
        const legendary = monsterStats(attacker)?.legendaryAttack;
        if (active?.id !== targetId || attacker.kind !== "monster" || !legendary || (attacker.legendaryActionsSpent ?? 0) >= legendary.uses ||
          reaction.ranged || reaction.monsterSpell || reaction.meleeOption !== undefined) return false;
      } else if (heroRays) {
        if (reaction.ranged || reaction.monsterSpell || reaction.meleeOption !== undefined ||
          heroRays.targetIds[0] !== targetId || !validPendingRays(combat, heroRays, attackerId, charactersById.get(attackerId))) return false;
      } else if (heroWeapon || heroSpell) {
        const character = charactersById.get(attackerId);
         if ((!heroWeapon?.readied && !heroSpell?.readied && active?.id !== attackerId) || attacker.kind !== "pc" || !character || !hero?.playerId || reaction.monsterSpell ||
           reaction.ranged || reaction.meleeOption !== undefined) return false;
         if (heroWeapon?.ammunition) {
           const projectile = heroAmmunitionProjectile(character, attacker);
           if (!projectile || !character.supplies?.fired?.[projectile.ammunition] || heroWeapon.thrown || heroWeapon.offhand ||
                heroWeapon.monkStrike || heroWeapon.frenzy || heroWeapon.pounce || heroSpell) return false;
         }
          if (heroWeapon?.deflectableThrow && (!heroWeapon.thrown || heroWeapon.ammunition ||
             heroWeapon.monkStrike || heroWeapon.frenzy || heroWeapon.pounce || heroSpell ||
             !heroThrownProjectile(character, attacker, heroWeapon.offhand))) return false;
         if (heroWeapon?.thrown && (heroWeapon.monkStrike || attacker.wildShape ||
            !(heroWeapon.offhand ? attacker.thrownOffhand : attacker.thrownMain ||
              (combat.layout && target.zoneId && throwableWeapon(character, attacker)?.pact)))) return false;
          if (heroWeapon?.volleyZoneId) return false; // Player defenses cannot be triggered by an enemy-only Volley.
           if (heroWeapon?.naturalAttack !== undefined && (heroWeapon.pounce || heroWeapon.offhand || heroWeapon.monkStrike ||
             (heroWeapon.naturalAttack === "swallow" && (heroWeapon.readied || !canSwallow(combat, attacker, target))) ||
             !validSaveFace(attack) || !validSavedNaturalAttack(attacker, target, heroWeapon.naturalAttack) ||
             (encounterEffectDistance(combat, attacker, target) ?? 0) > weaponDistanceLimit(combat, attacker,
               characterWeapon(character, attacker, false, false, false, false, heroWeapon.naturalAttack)))) return false;
          if (heroWeapon?.pounce ? heroWeapon.readied || heroWeapon.frenzy || heroWeapon.monkStrike || heroWeapon.offhand ||
            heroWeapon.thrown || heroWeapon.hordeBreaker || !spendWildShapePounce(combat, target).ok
            : heroWeapon?.hordeBreaker ? heroWeapon.readied || heroWeapon.frenzy || heroWeapon.monkStrike ||
           !hordeBreakerTargets(combat, character, attacker).some(actor => actor.id === targetId)
           : heroWeapon?.frenzy ? heroWeapon.readied || heroWeapon.thrown || heroWeapon.offhand || heroWeapon.monkStrike ||
           !spendFrenzyAttack(combatTurn(combat), character, attacker, combat.round).ok
           : heroWeapon?.readied ? !canReact(attacker) || attacker.readiedAttack || heroWeapon.monkStrike || heroWeapon.offhand || heroWeapon.interactive
           : heroWeapon && (combat.turn?.beastMultiattack
             ? !beastMultiattackStrike(combat.turn, attacker) ||
               beastMultiattackStrike(combat.turn, attacker)?.naturalAttack !== heroWeapon.naturalAttack
             : !spendWeaponAttack(combatTurn(combat), character, heroWeapon.monkStrike, heroWeapon.offhand).ok)) return false;
        if (heroSpell) {
          const spell = SPELLS[heroSpell.key];
          const familiar = heroSpell.familiarId && touchSpellFamiliars(combat, attacker, spell).find(({ id }) => id === heroSpell.familiarId);
          if (heroSpell.familiarId && (!familiar || heroSpell.wish || heroSpell.readied || heroSpell.metamagic ||
            familiarTouchBlocker(combat, familiar, target, spell))) return false;
           const casting = heroSpell.wish ? SPELLS.wish : heroSpell.metamagic ?
             heroSpell.readied ? readyMetamagicSpell(character, spell, heroSpell.metamagic, true)
               : canUseMetamagic(character, spell, heroSpell.metamagic) : spell;
           if (!casting || (heroSpell.metamagic && heroSpell.wish)) return false;
          if (heroSpell.readied) {
            if (!attacker.reactionSpent || !ReadiedSpellKeySchema.safeParse(spell.key).success || heroSpell.wish ||
              heroSpell.interactive || (spell.level ? heroSpell.slotLevel < spell.level ||
                !character.slotsUsed[heroSpell.slotLevel - 1] : heroSpell.slotLevel !== 0)) return false;
          } else if (spell.resolution !== "attack" || spell.group || !characterSpells(character).some(({ key }) => key === casting.key) ||
           !spendCombatAction(combatTurn(combat), casting).ok ||
           (heroSpell.wish ? heroSpell.slotLevel !== 9 || !wishCanDuplicate(spell) : heroSpell.slotLevel < spell.level)) return false;
       }
     } else if (active?.id !== attackerId || attacker.kind !== "monster" ||
       (summonedAttack && (!attacker.summoned && !attacker.wildShape?.magic || reaction.ranged || reaction.monsterSpell || reaction.meleeOption !== undefined))) return false;
    if (reaction.meleeOption !== undefined &&
      (reaction.ranged || reaction.monsterSpell || !monsterStats(attacker)?.alternateMelee?.[reaction.meleeOption])) return false;
      if (!departure && !heroWeapon?.readied && combat.turn?.monsterAttacks && (reaction.monsterSpell ||
      Boolean(reaction.ranged) !== Boolean(combat.turn.monsterRangedVolley))) return false;
    const sequence = monsterStats(attacker)?.meleeSequence;
      if (sequence && !departure && !legendaryAttack && !summonedAttack && !reaction.ranged && !reaction.monsterSpell) {
      const step = sequence[combat.turn?.monsterAttacks ?? 0];
      if (step === undefined || reaction.meleeOption !== (step < 0 ? undefined : step)) return false;
    }
    if (reaction.monsterSpell) {
      const { key, slotLevel } = reaction.monsterSpell;
       const casting = monsterStats(attacker)?.spellcasting;
       if (reaction.ranged || SPELLS[key].resolution !== "attack" || slotLevel < SPELLS[key].level ||
         !casting?.prepared.includes(key) || (slotLevel > 0 && !casting.atWill?.includes(key) &&
           !(attacker.monsterSlotsUsed?.[slotLevel - 1] ?? 0))) return false;
    }
     if (kind === "deflect-missiles" && (!hero?.playerId || hero.className !== "monk" || hero.level < 3 ||
       target.wildShape || combat.timeStop || reaction.heroSpell || reaction.heroRays || reaction.monsterSpell ||
       (attacker.kind === "pc" ? !heroWeapon?.ammunition && !heroWeapon?.deflectableThrow
         : !reaction.ranged || !missileWeapon(attacker)))) return false;
    if (kind === "uncanny-dodge") {
       if (!hero?.playerId || !hasUncannyDodge(hero) ||
         !canSeeCombatant(combat, target, attacker)) return false;
    }
  }
  const turn = combat?.turn;
  if (combat && turn?.jumpRunUp) {
    const actor = combat.combatants[combat.turnIndex];
    if (actor?.kind !== "pc" || actor.hp <= 0 || actor.withdrawn || actor.zoneId !== turn.jumpRunUp.zoneId ||
        !combat.layout?.paths.some(path => path.jumpable) || (turn.movementSpent ?? 0) < turn.jumpRunUp.feet ||
        combatConditions(actor).includes("prone")) return false;
  }
  if (combat && turn?.stepOfTheWind) {
    const actor = combat.combatants[combat.turnIndex];
    const monk = actor && charactersById.get(actor.id);
    if (monk?.className !== "monk" || monk.level < 2 || !monk.supplies?.kiSpent ||
        !turn.bonusActionUsed || !(turn.dashed || turn.disengaged)) return false;
  }
  if (combat && turn?.monsterReeled && (!monsterStats(combat.combatants[combat.turnIndex])?.reelFeet || turn.monsterAttacks !== 4)) return false;
  if (combat && turn?.chargeFrom) {
    const attacker = combat.combatants[combat.turnIndex];
     const charge = attacker && (wildShapeStats(attacker) ?? monsterStats(attacker))?.charge;
    const layout = combat.layout;
    if (!charge || !layout || !attacker.zoneId || !layout.zones.some(({ id }) => id === turn.chargeFrom) ||
      attacker.zoneId === turn.chargeFrom) return false;
    const paths = layout.paths.filter(({ blocksLineOfEffect, climb, swim, fly, burrow }) =>
      !blocksLineOfEffect && !climb && Boolean(swim) === Boolean(charge.swim) && !fly && !burrow);
    if (zoneDistance({ ...layout, paths }, turn.chargeFrom, attacker.zoneId) > (turn.movementSpent ?? 0)) return false;
  }
  if (combat && turn?.monsterRangedVolley) {
    const attacker = combat.combatants[combat.turnIndex];
    const rangedAttacks = attacker && monsterStats(attacker)?.rangedAttacks;
    if (!combat.layout || !turn.monsterAttacks || !rangedAttacks || turn.monsterAttacks >= rangedAttacks) return false;
  }
  if (combat && turn?.monsterAttackLimit !== undefined) {
    const attacker = combat.combatants[combat.turnIndex];
    if (!attacker || !monsterStats(attacker)?.meleeAttackDice || !turn.monsterAttacks ||
      turn.monsterAttacks >= turn.monsterAttackLimit) return false;
  }
  if (combat && turn?.pounceTargetId) {
    const attacker = combat.combatants[combat.turnIndex];
    const victim = combat.combatants.find(({ id }) => id === turn.pounceTargetId);
    if (!attacker || !victim || turn.bonusActionUsed || (attacker.kind === "pc" && !attacker.wildShape?.magic
      ? !combat.layout || !wildShapeStats(attacker)?.pounce || attacker.hp <= 0 ||
        turn.action !== "other" || !turn.weaponAttacks || turn.bonusSpell || victim.id === attacker.id || !wildShapePounceVictim(victim)
      : !monsterStats(attacker)?.pounce || victim.kind !== "pc")) return false;
  }
  if (combat && turn?.monsterFollowUpTargetId) {
    const attacker = combat.combatants[combat.turnIndex];
    if (!attacker || !monsterStats(attacker)?.followUpOnHit || turn.monsterAttacks !== 1 ||
      !combat.combatants.some(({ id, kind }) => id === turn.monsterFollowUpTargetId && kind === "pc")) return false;
  }
  if (combat && turn?.monsterPreviousTargetId &&
    (!monsterStats(combat.combatants[combat.turnIndex])?.distinctMeleeTargets || turn.monsterAttacks !== 1 ||
      !combat.combatants.some(({ id, kind }) => id === turn.monsterPreviousTargetId && kind === "pc"))) return false;
  if (turn?.opportunityPassed?.some((id) => !combat?.combatants.some((entry) => entry.kind === "pc" && entry.id === id))) return false;
   const current = combat?.combatants[combat.turnIndex];
   const readySource = turn?.readyQueueSourceId ? combat?.combatants.find(({ id }) => id === turn.readyQueueSourceId) : current;
   if (turn?.readyQueue && (!combat?.active || !combat.layout || !readySource || partySide(readySource) ||
    new Set(turn.readyQueue).size !== turn.readyQueue.length ||
    turn.readyQueue.some((id) => id === readySource.id ||
      !combat.combatants.some((entry) => entry.id === id && entry.kind === "pc" && entry.playerId)) ||
    (outerReaction && "automatic" in outerReaction && outerReaction.automatic &&
       (turn.readyQueue.includes(outerReaction.targetId) || turn.readyQueueSourceId !== outerReaction.triggerSourceId ||
          (turn.readyQueueFromMovement && outerReaction.automatic !== "enemy-entered-range"))))) return false;
   if (turn?.readyQueue && outerReaction && "automatic" in outerReaction && outerReaction.automatic &&
     (Boolean(turn.readyQueueFromSpell) !== (outerReaction.automatic === "enemy-finished-spell") ||
       Boolean(turn.readyQueueFromAttack) !== (outerReaction.automatic === "enemy-finished-attack"))) return false;
   if (turn?.readyQueueFromMovement && (!turn.readyQueue || readySource?.kind !== "monster")) return false;
   const offTurnReadyQueue = turn?.readyQueueFromAttack && turn.readyQueueSourceId && turn.readyQueueSourceId === offTurnSourceId;
   if (turn?.readyQueueSourceId && !turn.readyQueueFromMovement && !offTurnReadyQueue) return false;
   if (turn?.readyQueueFromSpell && (!turn.readyQueue || turn.readyQueueFromMovement || !spentMonsterSpell)) return false;
   if (turn?.finishAfterSpellReady && (!combat?.active || turn.finishAfterTeleport || !spentMonsterSpell)) return false;
   if (turn?.readyQueueFromAttack && (!turn.readyQueue || turn.readyQueueFromMovement || turn.readyQueueFromSpell ||
     (!normalAttackReady && !offTurnReadyQueue))) return false;
   if (legendaryResumeIndex !== undefined && (!combat?.active || !combat.layout || current?.kind !== "pc" ||
     legendaryResumeIndex > combat.combatants.length || turn?.readyQueueFromMovement || turn?.readyQueueFromSpell)) return false;
   if (turn?.finishAfterAttackReady && (!combat?.active || current?.kind !== "monster" ||
     turn.finishAfterTeleport || turn.finishAfterSpellReady)) return false;
   if (turn?.finishAfterTeleport && (!combat?.active || current?.kind !== "monster" || !current.teleportSpent ||
     !turn.rechargeChecked || !monsterStats(current)?.teleport)) return false;
  if (turn && ((turn.surgeAction && !turn.actionSurged) ||
    (turn.surgeWeaponAttacks && turn.surgeAction !== "other") || (turn.weaponAttacks && turn.action !== "other"))) return false;
  if (turn?.actionSurged && combat?.active) {
    const fighter = charactersById.get(combat.combatants[combat.turnIndex]?.id);
    if (fighter?.className !== "fighter" || fighter.level < 2) return false;
  }
  if (combat?.active && (turn?.martialArtsReady || turn?.flurryReady || turn?.flurryStrikes)) {
    const monk = charactersById.get(combat.combatants[combat.turnIndex]?.id);
    if (!monk || !canUseMartialArts(monk) || !turn.weaponAttacks ||
      (turn.flurryStrikes && (!turn.bonusActionUsed || !monk.supplies?.kiSpent))) return false;
  }
   if (combat?.active && (turn?.offhandReady || turn?.heroSneakAttackSpent || turn?.survivorRestored || turn?.lifeDivineStrikeSpent)) {
    const actor = combat.combatants[combat.turnIndex];
    const character = actor && charactersById.get(actor.id);
    if (!character || (turn.offhandReady && (!canDualWield(character) || (!turn.weaponAttacks && !turn.surgeWeaponAttacks))) ||
      (turn.heroSneakAttackSpent && character.className !== "rogue") ||
      (turn.lifeDivineStrikeSpent && !hasLifeDomain(character, 8)) ||
      (turn.survivorRestored && turn.survivorRestored > (combatClassFeatures(character).survivorHealing ?? 0))) return false;
  }
  if (combat?.active && turn?.frenzyAttacked) {
    const actor = combat.combatants[combat.turnIndex];
    const hero = actor && charactersById.get(actor.id);
    if (!hero || !isBerserker(hero) || !turn.bonusActionUsed) return false;
  }
   if (combat?.turn?.metamagic) {
     const { spell, option, heightenedTargetId, carefulIds } = combat.turn.metamagic;
     const caster = charactersById.get(combat.combatants[combat.turnIndex]?.id ?? "");
     if (!caster || !canUseMetamagic(caster, SPELLS[spell], option, true) ||
       !characterSpells(caster).some(candidate => candidate.key === spell) ||
       (option === "quickened" && !combat.turn.bonusSpell) ||
        ((option === "heightened") !== Boolean(heightenedTargetId)) ||
        (Boolean(carefulIds) !== (option === "careful" && Boolean(SPELLS[spell].group))) ||
        (carefulIds && (carefulIds.length > carefulSpellLimit(caster) || new Set(carefulIds).size !== carefulIds.length ||
          carefulIds.some(id => !combat.combatants.some(actor => actor.id === id))))) return false;
   }
   if (combat?.turn?.hordeBreaker || combat?.turn?.hordeBreakerSpent) {
     const owner = charactersById.get(combat.combatants[combat.turnIndex]?.id ?? "");
     const trigger = combat.turn.hordeBreaker;
     if (!owner || huntersPrey(owner) !== "horde_breaker" || !combat.layout ||
       (trigger && (combat.turn.hordeBreakerSpent || !combat.combatants.some(actor => actor.id === trigger.targetId)))) return false;
   }
   if (combat?.turn?.beastMultiattack) {
     const actor = combat.combatants[combat.turnIndex];
     if (!combat.active || actor?.kind !== "pc" || beastMultiattackForm(actor) !== combat.turn.beastMultiattack ||
       combat.turn.action !== "other" || (combat.turn.weaponAttacks ?? 0) > 2) return false;
   }
   if (combat?.turn?.pendingAttack) {
       const { targetId, attack, spell, damage, monkStrike, offhand, frenzy, pounce, naturalAttack, volleyZoneId, whirlwind, hordeBreaker } = combat.turn.pendingAttack;
    const attacker = combat.combatants[combat.turnIndex];
    const target = combat.combatants.find(({ id }) => id === targetId);
     const character = attacker && charactersById.get(attacker.id);
      const casting = spell && (spell.metamagic && character ? canUseMetamagic(character, SPELLS[spell.key], spell.metamagic) : SPELLS[spell.key]);
     if (spell?.familiarId) {
       const familiar = casting && touchSpellFamiliars(combat, attacker, casting).find(({ id }) => id === spell.familiarId);
       if (!familiar || !target || spell.metamagic || familiarTouchBlocker(combat, familiar, target, casting!)) return false;
     }
     if (!combat.active || reaction || attacker?.kind !== "pc" || !character ||
        (naturalAttack !== undefined && (spell || pounce || offhand || monkStrike || !wildShapeAttack(attacker, naturalAttack))) ||
         (naturalAttack === "swallow" && (!target || !canSwallow(combat, attacker, target))) ||
      (combat.turn.pendingAttack.thrown && (spell || monkStrike || attacker.wildShape ||
         !(offhand ? attacker.thrownOffhand : attacker.thrownMain ||
           (combat.layout && target?.zoneId && throwableWeapon(character, attacker)?.pact)))) ||
        (pounce ? spell || monkStrike || offhand || frenzy || volleyZoneId || whirlwind || hordeBreaker ||
          combat.turn.pendingAttack.thrown || !target ||
          !spendWildShapePounce({ ...combat, turn: { ...combat.turn, pendingAttack: undefined } }, target).ok
          : hordeBreaker ? spell || monkStrike || frenzy || volleyZoneId || whirlwind ||
         !hordeBreakerTargets(combat, character, attacker).some(actor => actor.id === targetId)
         : whirlwind ? volleyZoneId || spell || monkStrike || offhand || frenzy || combat.turn.pendingAttack.thrown || !target ||
        !spendWhirlwindStrike({ ...combat, turn: { ...combat.turn, pendingAttack: undefined } }, character, target).ok
        : volleyZoneId ? spell || monkStrike || offhand || frenzy || combat.turn.pendingAttack.thrown || !target ||
        !spendVolleyShot({ ...combat, turn: { ...combat.turn, pendingAttack: undefined } }, character, target, volleyZoneId).ok
        : frenzy ? spell || monkStrike || offhand || combat.turn.pendingAttack.thrown ||
        !spendFrenzyAttack({ ...combat.turn, pendingAttack: undefined }, character, attacker, combat.round).ok
        : !spell && (combat.turn.beastMultiattack
          ? !beastMultiattackStrike(combat.turn, attacker) || beastMultiattackStrike(combat.turn, attacker)?.naturalAttack !== naturalAttack
          : !spendWeaponAttack({ ...combat.turn, pendingAttack: undefined }, character, monkStrike, offhand).ok)) ||
      (spell && (monkStrike || offhand || SPELLS[spell.key].resolution !== "attack" || Boolean(SPELLS[spell.key].group) ||
        !characterSpells(character).some(entry => entry.key === spell.key) ||
         !casting || !spendCombatAction({ ...combat.turn, pendingAttack: undefined }, casting).ok ||
        (SPELLS[spell.key].level === 0 ? spell.slotLevel !== undefined :
          !combatSpellSlotLevels(character, SPELLS[spell.key]).includes(spell.slotLevel ?? (character.className === "warlock"
            ? maxSpellLevelFor("warlock", character.level) : SPELLS[spell.key].level))))) ||
      (!damage && (!attacker.inspiration || attacker.inspiration.expiresRound <= combat.round)) || attacker.hp <= 0 ||
      !target || target.withdrawn || target.id === attacker.id || target.life?.status === "dead" ||
      (target.kind === "monster" && target.hp <= 0) || attack.total !== attack.natural + attack.modifier) return false;
  }

  return !combat || (
     uniqueIds(combat.combatants) &&
      combat.combatants.every((actor) => {
        if (!actor.readiedAttack && !actor.readiedMove) return true;
        const ready = actor.readiedAttack ?? actor.readiedMove!;
        return actor.kind === "pc" && Boolean(actor.playerId) &&
          (!actor.readiedMove || !actor.readiedAttack) && !hasMultipleAutomaticReadyTriggers(ready) &&
          (!(actor.readiedMove || automaticReadyDistance(ready)) ||
            combat.layout?.zones.some(({ id }) => id === actor.zoneId));
      }) &&
    new Set(combat.combatants.flatMap(({ summoned }) => summoned ? [summoned.memberId] : [])).size ===
      combat.combatants.filter(({ summoned }) => summoned).length &&
    combat.combatants.every((actor) => {
      const summon = actor.summoned;
      if (!summon) return true;
      const source = combat.combatants.find(({ id }) => id === summon.casterId);
      const focus = source?.concentration;
      const undead = undeadSummon(summon.spell);
       const profile = monsterStats(actor);
       const order = summon.order;
       if (summon.mounted && (summon.spell !== "find_steed" || !combat.layout || !source ||
         source.zoneId !== actor.zoneId || !source.hp || source.withdrawn || !actor.hp || actor.withdrawn || order)) return false;
       if (summon.spell === "find_familiar") {
         const companion = progress?.spellCompanions?.find(entry => entry.id === summon.memberId);
         const linked = companion?.kind === "familiar" && companion.casterId === summon.casterId &&
           familiarProfile(companion.form)?.key === actor.monsterKind && companion.spirit === summon.familiarSpirit;
         return linked && actor.kind === "monster" && !actor.playerId && source?.kind === "pc" &&
            !summon.hostile && !summon.expiresRound && !summon.concentrationId && !summon.object &&
            (!order || validFamiliarOrder(actor, order)) &&
            (!summon.familiarShape || familiarShapes(actor.monsterKind).includes(summon.familiarShape)) &&
            (!summon.familiarScareSpent || (actor.monsterKind === "quasit" && companion.lastScareDay !== undefined)) &&
            (actor.hp === 0 ? companion.status === "lost" && actor.withdrawn :
              companion.status === "present" && summon.familiarShape === companion.shape &&
                (companion.hp ?? profile?.hp) === Math.min(profile?.hp ?? 0, Math.max(1, actor.hp - (actor.aid?.amount ?? 0)))) &&
            (order?.kind !== "move" || Boolean(combat.layout?.zones.some(({ id }) => id === order.zoneId))) &&
            ((order?.kind !== "help" && order?.kind !== "scare") || Boolean(combat.layout &&
              combat.combatants.some(target => target.id === order.targetId && !partySide(target))));
       }
        if (summon.spell === "find_steed") {
          const companion = progress?.spellCompanions?.find(entry => entry.id === summon.memberId);
          return companion?.kind === "steed" && companion.casterId === summon.casterId &&
            steedProfile(companion.form)?.key === actor.monsterKind && companion.spirit === summon.familiarSpirit &&
            actor.kind === "monster" && !actor.playerId && source?.kind === "pc" && Boolean(profile) &&
            !summon.hostile && !summon.expiresRound && !summon.concentrationId && !summon.object &&
            !summon.familiarShape && !summon.familiarScareSpent &&
            (!order || order.kind === "attack" || order.kind === "move" || order.kind === "defend") &&
            (order?.kind !== "move" || Boolean(combat.layout?.zones.some(({ id }) => id === order.zoneId))) &&
            (actor.hp === 0 ? companion.status === "lost" && actor.withdrawn :
              companion.status === "present" && (companion.hp ?? profile?.hp) ===
                Math.min(profile?.hp ?? 0, Math.max(1, actor.hp - (actor.aid?.amount ?? 0))));
        }
        return actor.kind === "monster" && !actor.playerId && Boolean(profile) &&
          !summon.familiarSpirit && !summon.familiarShape && !summon.familiarScareSpent &&
          (!order || order.kind === "attack" || order.kind === "move" || order.kind === "defend") &&
        (actor.withdrawn || summon.hostile || source?.kind === "pc") &&
        (summon.object ? summon.spell === "animate_objects" && !actor.monsterKind :
          summon.spell !== "animate_objects" && summonProfileOptions(summon.spell, focus?.slotLevel ?? 9).some(({ key }) => key === actor.monsterKind)) &&
        (!summon.hostile || (turnsHostile(summon.spell) && !summon.concentrationId)) &&
        (undead === (summon.expiresRound === undefined)) &&
        (undead || Boolean(actor.withdrawn || summon.hostile || (focus && focus.id === summon.concentrationId && focus.spell === summon.spell))) &&
        (order?.kind !== "move" || Boolean(combat.layout?.zones.some(({ id }) => id === order.zoneId)));
    }) &&
    (!combat.active || combat.combatants.every((actor) => {
      if (actor.lineage === undefined && actor.relentlessEnduranceSpent === undefined) return true;
      const character = charactersById.get(actor.id);
      return actor.kind === "pc" && character !== undefined &&
        (actor.lineage === undefined || JSON.stringify(actor.lineage) === JSON.stringify(character.lineage ?? null)) &&
        (!actor.relentlessEnduranceSpent || Boolean(character.supplies?.relentlessEnduranceSpent));
    })) &&
      combat.combatants.every(({ hp, maxHp, kind, life, rage, inspiration, id, aid, wildShape, summoned }) =>
       hp <= maxHp && (!life || (hp === 0 && kind === "pc")) &&
       (!aid || ((kind === "pc" || summoned) && aid.expiresRound > combat.round && (wildShape?.normalMaxHp ?? maxHp) > aid.amount &&
         (!combat.active || summoned || (wildShape?.normalMaxHp ?? maxHp) === (charactersById.get(id)?.maxHp ?? 0) + aid.amount))) &&
      (!rage || (kind === "pc" && hp > 0 && (!combat.active || (charactersById.get(id)?.className === "barbarian" &&
        (!rage.frenzyFromRound || (isBerserker(charactersById.get(id)!) && rage.frenzyFromRound <= combat.round + 1 &&
          rage.frenzyFromRound + 9 === rage.expiresRound)) &&
        (!rage.relentless || (charactersById.get(id)?.level ?? 0) >= 11))))) &&
      (!inspiration || kind === "pc"),
    ) &&
     combat.combatants.every(({ guidingLight }) => !guidingLight ||
       combat.combatants.some(({ id }) => id === guidingLight.sourceId)) &&
     combat.combatants.every(actor => {
       if (!actor.gaze) return true;
       const hero = charactersById.get(actor.id);
        return actor.kind === "pc" && Boolean(hero && (actor.gaze.familiar || hasGazeOfTwoMinds(hero)) && combat.layout &&
         actor.gaze.expiresRound <= combat.round + 1 && linkedGazeTarget(combat, actor));
     }) &&
    combat.combatants.every(({ kind, intimidatingPresence: effects }) => !effects ||
      (kind === "monster" && new Set(effects.map(effect => effect.sourceId)).size === effects.length &&
        effects.every(({ sourceId, expiresRound, resisted }) => {
          const hero = charactersById.get(sourceId);
          return hero && isBerserker(hero, 10) && combat.combatants.some(actor => actor.kind === "pc" && actor.id === sourceId) &&
            expiresRound >= combat.round && expiresRound - combat.round <= (resisted ? 14400 : 1);
        }))) &&
    combat.combatants.every(({ id, kind, quiveringPalm: palm }) => {
      if (!palm) return true;
      const monk = charactersById.get(id);
      return kind === "pc" && monk && isOpenHand(monk, 17) && (monk.supplies?.kiSpent ?? 0) >= 3 &&
        palm.expiresRound > combat.round && palm.expiresRound - combat.round <= monk.level * 14400 &&
        palm.targetId !== id && combat.combatants.some((target) => target.id === palm.targetId);
    }) &&
    combat.combatants.every(({ openHandBlocks: blocks }) => !blocks ||
      (new Set(blocks.map(({ sourceId }) => sourceId)).size === blocks.length &&
        blocks.every(({ sourceId, expiresRound }) => {
          const monk = charactersById.get(sourceId);
          return monk && isOpenHand(monk) && expiresRound >= combat.round && expiresRound <= combat.round + 1 &&
            combat.combatants.some((actor) => actor.id === sourceId && actor.kind === "pc");
        }))) &&
    combat.combatants.every(({ kiStuns }) => !kiStuns ||
      (new Set(kiStuns.map(({ sourceId }) => sourceId)).size === kiStuns.length &&
        kiStuns.every(({ sourceId, expiresRound }) => {
          const monk = charactersById.get(sourceId);
          return monk?.className === "monk" && monk.level >= 5 && expiresRound >= combat.round && expiresRound <= combat.round + 1 &&
            combat.combatants.some((actor) => actor.id === sourceId && actor.kind === "pc");
        }))) &&
      (!combat.active || combat.combatants.every(({ id, kind, evasion, blindsense, elusive, purityOfBody, divineHealth, auraOfCourage, devotionLevel, diamondSoulBonus, emptyBodyExpiresRound, landsStride, feralSenses, devilsSight, protectionAura, survivorHealing }) => {
       if (evasion === undefined && blindsense === undefined && elusive === undefined && devotionLevel === undefined &&
         purityOfBody === undefined && divineHealth === undefined && auraOfCourage === undefined && diamondSoulBonus === undefined && emptyBodyExpiresRound === undefined &&
           landsStride === undefined && feralSenses === undefined && devilsSight === undefined && protectionAura === undefined && survivorHealing === undefined) return true;
       const character = charactersById.get(id);
       if (kind !== "pc" || !character) return false;
       const features = combatClassFeatures(character);
        return (evasion === undefined || evasion === features.evasion) &&
          (survivorHealing === undefined || survivorHealing === features.survivorHealing) &&
         (blindsense === undefined || blindsense === features.blindsense) &&
         (elusive === undefined || elusive === features.elusive) &&
         (purityOfBody === undefined || purityOfBody === features.purityOfBody) &&
         (divineHealth === undefined || divineHealth === features.divineHealth) &&
         (auraOfCourage === undefined || auraOfCourage === features.auraOfCourage) &&
         (devotionLevel === undefined || devotionLevel === features.devotionLevel) &&
         (diamondSoulBonus === undefined || diamondSoulBonus === features.diamondSoulBonus) &&
         (landsStride === undefined || landsStride === features.landsStride) &&
          (feralSenses === undefined || feralSenses === features.feralSenses) &&
          devilsSight === features.devilsSight &&
         (protectionAura === undefined || (protectionAura?.bonus === features.protectionAura?.bonus &&
           protectionAura?.radius === features.protectionAura?.radius)) &&
         (emptyBodyExpiresRound === undefined || (character.className === "monk" && character.level >= 18 &&
           (character.supplies?.kiSpent ?? 0) >= EMPTY_BODY_KI_COST &&
           emptyBodyExpiresRound >= combat.round && emptyBodyExpiresRound <= combat.round + 10));
     })) &&
     combat.combatants.every((actor) => !actor.purityOfBody ||
       (!actor.venom && !actor.repeatingPoison && !actor.persistentPoison && !actor.conditions.includes("poisoned") &&
         !actor.monsterAilments?.some(({ effect }) => effect === "chuul_tentacles"))) &&
    combat.combatants.every(({ id, hiding }) => !hiding ||
      (new Set(hiding.from).size === hiding.from.length && hiding.from.every((observerId) =>
        observerId !== id && combat.combatants.some((candidate) => candidate.id === observerId)))) &&
      combat.combatants.every((actor) => {
        const { concentration } = actor;
        const owner = charactersById.get(actor.id);
        if (concentration?.readiedTrigger) {
           const { spell, slotLevel, targetId, expiresRound, id, readiedMetamagic } = concentration;
            const ready = readiedAction(actor)!;
          return actor.kind === "pc" && Boolean(owner?.playerId) && actor.hp > 0 && !actor.withdrawn && !actor.rage &&
             !actor.readiedAttack && !actor.readiedMove && ReadiedSpellKeySchema.safeParse(spell).success &&
             (!readiedMetamagic || Boolean(owner && readyMetamagicSpell(owner, SPELLS[spell], readiedMetamagic, true))) &&
             !hasMultipleAutomaticReadyTriggers(ready) &&
             (!automaticReadyDistance(ready) || (combat.layout && actor.zoneId)) &&
            targetId === actor.id && expiresRound >= combat.round && expiresRound <= combat.round + 1 &&
            (SPELLS[spell].level ? Boolean(slotLevel && slotLevel >= SPELLS[spell].level && owner?.slotsUsed[slotLevel - 1]) : slotLevel === undefined) &&
             !concentration.energyType && !concentration.dancingLights && !concentration.distantDancingLights &&
             !concentration.hand && !concentration.sustained && !concentration.directionZoneId &&
            !combat.spellAreas?.some(({ concentrationId }) => concentrationId === id) &&
            !combat.combatants.some(({ spellConditions }) => spellConditions?.some(({ concentrationId }) => concentrationId === id));
        }
          if (concentration && (concentration.readiedMetamagic || concentration.readiedEnemyTurnWithinFeet || concentration.readiedEnemyEntersWithinFeet ||
           concentration.readiedEnemyCastsWithinFeet || concentration.readiedEnemyAttacksWithinFeet ||
           (ReadiedSpellKeySchema.safeParse(concentration.spell).success && !SPELLS[concentration.spell].concentration))) return false;
       if (actor.conditions.includes("blink ethereal") && !actor.timedEffects?.some(({ spell }) => spell === "blink")) return false;
        if (concentration?.sharedWithSteed && (actor.kind !== "pc" || !shareableSteedWard(concentration.spell) ||
          concentration.targetId !== actor.id || !combat.combatants.some(candidate =>
            candidate.summoned?.spell === "find_steed" && candidate.summoned.casterId === actor.id))) return false;
        if (concentration && Boolean(concentration.sustained) !== isSustainedConcentration(concentration.spell)) return false;
        const focus = concentration?.sustained;
        if (concentration && (Boolean(concentration.hand) !== (concentration.spell === "arcane_hand") ||
          (concentration.directionZoneId && (concentration.spell !== "compulsion" ||
            !combat.layout?.zones.some(({ id }) => id === concentration.directionZoneId))))) return false;
        const hand = concentration?.hand;
        if (hand && (hand.hp > actor.maxHp || !combat.layout?.zones.some(({ id }) => id === hand.zoneId) ||
          Boolean(hand.mode) !== Boolean(hand.targetId) || (hand.targetId && !combat.combatants.some(({ id }) => id === hand.targetId)))) return false;
       if (focus && concentration) {
         const { spell, slotLevel } = concentration;
         const zoned = ["arcane_sword", "call_lightning", "sunbeam", "flaming_sphere", "gust_of_wind"].includes(spell);
         if (!slotLevel || slotLevel < SPELLS[spell].level || Boolean(focus.zoneId) !== zoned ||
           (focus.zoneId && !combat.layout?.zones.some(({ id }) => id === focus.zoneId)) ||
           Boolean(focus.metal) !== (spell === "heat_metal") ||
           ((focus.initialTurnId || focus.metalDropped) && spell !== "heat_metal") ||
           (focus.bladeReleased && spell !== "flame_blade") || (focus.stormy && spell !== "call_lightning") ||
           (focus.resistedIds && (spell !== "eyebite" || new Set(focus.resistedIds).size !== focus.resistedIds.length ||
             focus.resistedIds.some((id) => !combat.combatants.some((target) => target.id === id))))) return false;
       }
      return !concentration || (actor.hp > 0 && !actor.withdrawn &&
        Boolean(concentration.energyType) === (concentration.spell === "protection_from_energy") &&
         Boolean(concentration.dancingLights) === (concentration.spell === "dancing_lights") &&
         (!concentration.distantDancingLights || (concentration.spell === "dancing_lights" &&
           owner?.className === "sorcerer" && owner.level >= 3)) &&
         (!concentration.dancingLights || (concentration.expiresRound <= combat.round + 20 &&
           new Set(concentration.dancingLights).size === concentration.dancingLights.length &&
          concentration.dancingLights.every((id) => combat.layout?.zones.some((zone) => zone.id === id)))) &&
         (actor.kind === "pc" || monsterStats(actor)?.spellcasting?.prepared.includes(concentration.spell) ||
           (actor.summoned?.spell === "find_familiar" && familiarCanTurnInvisible(actor.monsterKind) &&
             concentration.spell === "invisibility" && concentration.slotLevel === undefined &&
             concentration.targetId === actor.id && concentration.expiresRound === Number.MAX_SAFE_INTEGER &&
             actor.spellConditions?.some(effect => effect.sourceId === actor.id && effect.spell === "invisibility" &&
               effect.concentrationId === concentration.id))) &&
        (concentration.spell === "heroism" ? combat.combatants.some((target) => target.id === concentration.targetId &&
          target.heroism?.some(({ concentrationId }) => concentrationId === concentration.id))
           : concentration.spell === "shield_of_faith" || concentration.spell === "protection_from_energy" || concentration.spell === "true_strike" ||
              concentration.spell === "guidance" || concentration.spell === "resistance" || concentration.spell === "hunters_mark" ||
                concentration.spell === "barkskin" || concentration.spell === "protection_from_evil_and_good" || concentration.spell === "stoneskin" ||
                concentration.spell === "resilient_sphere"
          ? combat.combatants.some(({ id }) => id === concentration.targetId)
           : concentration.spell === "heat_metal" ? combat.combatants.some(({ id }) => id === concentration.targetId)
                : SPELLS[concentration.spell].areaEffect ? concentration.targetId === actor.id &&
                combat.spellAreas?.some((area) => area.concentrationId === concentration.id)
              : isSustainedConcentration(concentration.spell) ? concentration.targetId === actor.id
             : concentration.spell === "hold_person" || concentration.spell === "hold_monster" || concentration.spell === "bless" ||
               concentration.spell === "bane" || concentration.spell === "ray_of_enfeeblement" || concentration.spell === "compulsion" ||
              concentration.spell === "hideous_laughter" || concentration.spell === "slow" || concentration.spell === "fear" ||
               concentration.spell === "phantasmal_killer" || concentration.spell === "confusion" ||
               concentration.spell === "weird" || concentration.spell === "flesh_to_stone" ||
               (concentration.spell === "branding_smite" && concentration.targetId !== actor.id) ||
              SPELLS[concentration.spell].condition?.noRepeatSave
            ? combat.combatants.some((target) => target.id === concentration.targetId &&
              target.spellConditions?.some((effect) => effect.sourceId === actor.id && effect.concentrationId === concentration.id))
            : concentration.targetId === actor.id));
    }) &&
    (!combat.active || (
      // Finished encounters may still mention heroes who have since retired.
      combat.turnIndex < combat.combatants.length &&
      !combat.combatants[combat.turnIndex]?.withdrawn &&
      combat.combatants.every((combatant) =>
        combatant.kind === "monster" || charactersById.has(combatant.id),
      )
    ))
  );
}

const archiveVersion=10;
export function preparedArchive({campaign,dm,play}:ReturnType<typeof import("./campaign-lobby").campaignLobby>) {
  if (play.plan?.length!=="one-off" || play.session.status!=="lobby") throw new Error("Expected a fresh one-off lobby.");
  const archive=ArchiveSchema.parse({version:archiveVersion,exportedAt:Date.now(),campaign,play,
    players:[dm],characters:[],combat:null,messages:[]});
  if (!hasValidLinks(archive) || Buffer.byteLength(JSON.stringify(archive))>CAMPAIGN_ARCHIVE_LIMIT)
    throw new Error("The prepared adventure cannot be imported as a campaign backup.");
  return archive;
}

export function exportCampaign(campaign: Campaign): z.input<typeof ArchiveSchema> {
  const { joinCode: _joinCode, ...metadata } = campaign;
  return {
    version: archiveVersion,
    exportedAt: Date.now(),
    play: getCampaignPlay(campaign.id),
    campaign: metadata,
    players: getPlayers(campaign.id),
    characters: getCharacters(campaign.id).map(hero=>({...hero,start:getCharacterStart(hero.id)})),
    combat: getCombat(campaign.id),
    messages: getMessages(campaign.id).map(({ hasSceneImage, ...message }) => message),
  };
}

export function importCampaign(input: unknown) {
  const parsed = ArchiveSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `Invalid campaign backup: ${issue.path.join(".") || "file"} — ${issue.message}`,
    } as const;
  }
  const archive = parsed.data;
  if (!hasValidLinks(archive)) {
    return {
      ok: false,
      error: "Invalid campaign backup: inconsistent campaign records.",
    } as const;
  }

  return inTransaction(() => {
    const campaignId = newId();
    const playerIds = new Map(archive.players.map((player) => [player.id, newId()]));
    const remapWitnesses = <T extends { witnesses: string[] }>(note: T) => ({
      ...note, witnesses: note.witnesses.flatMap((id) => playerIds.has(id) ? [playerIds.get(id)!] : []),
    });
    const characterIds = new Map(
      archive.characters.map((character) => [character.id, newId()]),
    );
     const combatantIds = new Map(archive.combat?.combatants.map(({ id, kind }) =>
       [id, (kind === "pc" ? characterIds.get(id) : undefined) ?? newId()],
     ));
     const remapRays = (rays: SpellRays | undefined) => rays && {
       ...rays, targetIds: rays.targetIds.map((id) => combatantIds.get(id)!),
     };
     function remapMagicPrompt(prompt: MagicReactionPrompt): MagicReactionPrompt;
     function remapMagicPrompt(prompt: MagicReactionPrompt | RetaliationPrompt): MagicReactionPrompt | RetaliationPrompt;
     function remapMagicPrompt(prompt: MagicReactionPrompt | RetaliationPrompt): MagicReactionPrompt | RetaliationPrompt {
       return prompt.kind === "feather-fall" ? {
       ...prompt, id: newId(), targetId: combatantIds.get(prompt.targetId)!,
       falling: prompt.falling.map(({ targetId, feet }) => ({ targetId: combatantIds.get(targetId)!, feet })),
     } : {
       ...prompt, id: newId(), attackerId: combatantIds.get(prompt.attackerId)!, targetId: combatantIds.get(prompt.targetId)!,
       remainingTargets: prompt.remainingTargets?.map((id) => combatantIds.get(id)!),
       remainingDamage: prompt.remainingDamage?.map(({ sourceId, targetId }) => ({
         sourceId: combatantIds.get(sourceId)!, targetId: combatantIds.get(targetId)!,
       })),
        continuation: prompt.continuation?.kind === "spell-rays"
          ? { kind: "spell-rays", cast: remapRays(prompt.continuation.cast)! }
          : prompt.continuation?.kind === "readied-route"
            ? { ...prompt.continuation, moverId: combatantIds.get(prompt.continuation.moverId)! }
            : prompt.continuation,
       };
     }
      const remapFamiliar = <T extends { familiarId?: string }>(cast: T | undefined) =>
        cast?.familiarId ? { ...cast, familiarId: combatantIds.get(cast.familiarId)! } : cast;
      const remapShieldCast = (prompt: ShieldCastPrompt): ShieldCastPrompt => {
       const ids = { id: newId(), attackerId: combatantIds.get(prompt.attackerId)!, targetId: combatantIds.get(prompt.targetId)! };
        if (prompt.kind === "shield") return { ...prompt, ...ids, heroRays: remapRays(prompt.heroRays), heroSpell: remapFamiliar(prompt.heroSpell) };
       const cast = prompt.heroCast;
       return { ...prompt, ...ids, heroCast: cast && {
         ...cast,
         targetIds: cast.targetIds.map((id) => combatantIds.get(id)!),
         declined: cast.declined.map((id) => combatantIds.get(id)!),
         protection: cast.protection.map((entry) => ({ ...entry, targetId: combatantIds.get(entry.targetId)! })),
       } };
     };
     const remapCombatantIds = (ids?: string[]) => ids?.map((id) => combatantIds.get(id)!);
     const remapCounterspell = (prompt: CounterspellPrompt): CounterspellPrompt => ({
       ...prompt, id: newId(), attackerId: combatantIds.get(prompt.attackerId)!,
       targetId: combatantIds.get(prompt.targetId)!, spellTargetId: combatantIds.get(prompt.spellTargetId)!,
       declined: remapCombatantIds(prompt.declined),
        heroCast: prompt.heroCast && { ...remapFamiliar(prompt.heroCast)!, targetIds: remapCombatantIds(prompt.heroCast.targetIds)! },
        magicCast: prompt.magicCast && {
          ...prompt.magicCast, prompt: remapMagicPrompt(prompt.magicCast.prompt), protectedIds: remapCombatantIds(prompt.magicCast.protectedIds),
       },
       shieldCast: prompt.shieldCast && remapShieldCast(prompt.shieldCast),
     });
    const concentrationIds = new Map(archive.combat?.combatants.flatMap(({ concentration }) =>
      concentration ? [[concentration.id, newId()] as const] : []));
    const turnId = newId();
    const control = archive.combat?.turn?.control;
    const combat = archive.combat && {
      ...archive.combat,
      travel: archive.combat.travel?.map((entry) => ({ ...entry, characterId: characterIds.get(entry.characterId)! })),
      ...(archive.combat.layout?.tasks && {layout:{...archive.combat.layout,
        tasks:archive.combat.layout.tasks.map(t=>t.rescue ? {...t,rescue:{...t.rescue,
          actorId:combatantIds.get(t.rescue.actorId)!}} : t)}}),
      ...(archive.combat.turn && {
        turn: {
          ...archive.combat.turn,
           id: turnId,
           hazardEntries: archive.combat.turn.hazardEntries?.flatMap((entry) => {
             const targetId = combatantIds.get(entry.targetId);
              const concentrationId = concentrationIds.get(entry.concentrationId) ??
                (archive.combat?.spellAreas?.some(({ spell, originId }) =>
                  spell === "guardian_of_faith" && entry.concentrationId === `guardian:${originId}`) ? entry.concentrationId : undefined);
             return targetId && concentrationId ? [{ targetId, concentrationId }] : [];
           }),
           ...(archive.combat.turn.proposal && { proposal: { ...archive.combat.turn.proposal, id: newId() } }),
           control: control?.kind === "command" ? { ...control, sourceId: combatantIds.get(control.sourceId)! } :
             control?.kind === "confusion" && control.targetId ? { ...control, targetId: combatantIds.get(control.targetId)! } : control,
           colossusSlayers: archive.combat.turn.colossusSlayers?.map(id => combatantIds.get(id)!),
           hordeBreaker: archive.combat.turn.hordeBreaker && {
             ...archive.combat.turn.hordeBreaker, targetId: combatantIds.get(archive.combat.turn.hordeBreaker.targetId)!,
           },
           ...(archive.combat.turn.whirlwind && { whirlwind: { ...archive.combat.turn.whirlwind,
             targetIds: archive.combat.turn.whirlwind.targetIds.map(id => combatantIds.get(id)!) } }),
           ...(archive.combat.turn.volley && { volley: { ...archive.combat.turn.volley,
             targetIds: archive.combat.turn.volley.targetIds.map(id => combatantIds.get(id)!) } }),
           ...(archive.combat.turn.opportunityPassed && {
             opportunityPassed: archive.combat.turn.opportunityPassed.map((id) => combatantIds.get(id)!),
           }),
           ...(archive.combat.turn.readyDeparture && {
             readyDeparture: { ...archive.combat.turn.readyDeparture,
               attackerId: combatantIds.get(archive.combat.turn.readyDeparture.attackerId)! },
           }),
           ...(archive.combat.turn.readyQueue && {
             readyQueue: archive.combat.turn.readyQueue.map((id) => combatantIds.get(id)!),
             readyQueueSourceId: archive.combat.turn.readyQueueSourceId && combatantIds.get(archive.combat.turn.readyQueueSourceId)!,
           }),
           ...(archive.combat.turn.pounceTargetId && { pounceTargetId: combatantIds.get(archive.combat.turn.pounceTargetId)! }),
           ...(archive.combat.turn.monsterFollowUpTargetId && {
             monsterFollowUpTargetId: combatantIds.get(archive.combat.turn.monsterFollowUpTargetId)!,
           }),
            ...(archive.combat.turn.monsterPreviousTargetId && {
              monsterPreviousTargetId: combatantIds.get(archive.combat.turn.monsterPreviousTargetId)!,
            }),
            ...(archive.combat.turn.metamagic?.heightenedTargetId && {
              metamagic: combatantIds.has(archive.combat.turn.metamagic.heightenedTargetId) ? {
                ...archive.combat.turn.metamagic,
                heightenedTargetId: combatantIds.get(archive.combat.turn.metamagic.heightenedTargetId)!,
              } : undefined,
            }),
            ...(archive.combat.turn.metamagic?.carefulIds && {
              metamagic: { ...archive.combat.turn.metamagic, carefulIds: remapCombatantIds(archive.combat.turn.metamagic.carefulIds) },
            }),
           ...(archive.combat.turn.pendingAttack && { pendingAttack: {
            ...archive.combat.turn.pendingAttack,
            id: newId(),
             targetId: combatantIds.get(archive.combat.turn.pendingAttack.targetId)!,
             spell: remapFamiliar(archive.combat.turn.pendingAttack.spell),
          } }),
        },
      }),
      ...(archive.combat.pendingShield && {
        pendingShield: {
          ...archive.combat.pendingShield,
          id: newId(),
          attackerId: combatantIds.get(archive.combat.pendingShield.attackerId)!,
           targetId: combatantIds.get(archive.combat.pendingShield.targetId)!,
            heroRays: remapRays(archive.combat.pendingShield.heroRays),
            heroSpell: remapFamiliar(archive.combat.pendingShield.heroSpell),
        },
      }),
      ...(archive.combat.pendingReaction && {
          pendingReaction: archive.combat.pendingReaction.kind === "save" || archive.combat.pendingReaction.kind === "ready-attack" ||
            archive.combat.pendingReaction.kind === "ready-move" || archive.combat.pendingReaction.kind === "ready-spell" ? {
           ...archive.combat.pendingReaction,
           id: newId(),
            targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
            ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.grease?.trigger === "entry" &&
              archive.combat.pendingReaction.grease.mountId && {
                grease: { ...archive.combat.pendingReaction.grease,
                  mountId: combatantIds.get(archive.combat.pendingReaction.grease.mountId)! },
              }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.danceConcentrationId && {
             danceConcentrationId: concentrationIds.get(archive.combat.pendingReaction.danceConcentrationId)!,
           }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.playerBurst && {
              playerBurst: archive.combat.pendingReaction.playerBurst.kind === "direct"
                ? { ...archive.combat.pendingReaction.playerBurst,
                  sourceId: combatantIds.get(archive.combat.pendingReaction.playerBurst.sourceId)!,
                  targetId: combatantIds.get(archive.combat.pendingReaction.playerBurst.targetId)! }
                : archive.combat.pendingReaction.playerBurst.kind !== "focus"
                ? { ...archive.combat.pendingReaction.playerBurst,
                   ...(archive.combat.pendingReaction.playerBurst.kind === "group" && {
                     selected: remapCombatantIds(archive.combat.pendingReaction.playerBurst.selected)! }),
                   ...(archive.combat.pendingReaction.playerBurst.kind === "burst" && {
                      sculptedIds: remapCombatantIds(archive.combat.pendingReaction.playerBurst.sculptedIds),
                      carefulIds: remapCombatantIds(archive.combat.pendingReaction.playerBurst.carefulIds) }),
                 sourceId: combatantIds.get(archive.combat.pendingReaction.playerBurst.sourceId)!,
                 targets: remapCombatantIds(archive.combat.pendingReaction.playerBurst.targets)! }
               : { ...archive.combat.pendingReaction.playerBurst,
                 sourceId: combatantIds.get(archive.combat.pendingReaction.playerBurst.sourceId)!,
                  concentrationId: concentrationIds.get(archive.combat.pendingReaction.playerBurst.concentrationId)!,
                  rays: remapRays(archive.combat.pendingReaction.playerBurst.rays),
                 hits: archive.combat.pendingReaction.playerBurst.hits.map(hit => ({ ...hit, targetId: combatantIds.get(hit.targetId)! })) },
           }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.hazard && {
             hazard: { ...archive.combat.pendingReaction.hazard,
               focus: archive.combat.pendingReaction.hazard.focus && { ...archive.combat.pendingReaction.hazard.focus,
                 concentrationId: concentrationIds.get(archive.combat.pendingReaction.hazard.focus.concentrationId)! },
               hits: archive.combat.pendingReaction.hazard.hits.map(hit => ({
                 sourceId: combatantIds.get(hit.sourceId)!, targetId: combatantIds.get(hit.targetId)!,
               })),
             },
           }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.fallFocus && {
             fallFocus: {
               concentrationId: concentrationIds.get(archive.combat.pendingReaction.fallFocus.concentrationId)!,
               hits: archive.combat.pendingReaction.fallFocus.hits.map(hit => ({ ...hit, targetId: combatantIds.get(hit.targetId)! })),
             },
           }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.monsterSave && {
             monsterSave: { ...archive.combat.pendingReaction.monsterSave,
               sourceId: combatantIds.get(archive.combat.pendingReaction.monsterSave.sourceId)!,
               ...(archive.combat.pendingReaction.monsterSave.kind === "breath" && {
                 aimId: combatantIds.get(archive.combat.pendingReaction.monsterSave.aimId)!,
                 targets: remapCombatantIds(archive.combat.pendingReaction.monsterSave.targets)!,
               }),
               ...(archive.combat.pendingReaction.monsterSave.kind === "area" && {
                 targets: remapCombatantIds(archive.combat.pendingReaction.monsterSave.targets)!,
               }),
               ...(archive.combat.pendingReaction.monsterSave.kind === "concentration" && {
                 concentrationId: concentrationIds.get(archive.combat.pendingReaction.monsterSave.concentrationId)!,
                 areaHits: archive.combat.pendingReaction.monsterSave.areaHits?.map(hit => ({
                   ...hit, targetId: combatantIds.get(hit.targetId)!,
                 })),
               }) },
           }),
           ...(archive.combat.pendingReaction.kind === "save" && archive.combat.pendingReaction.initialSpell && {
             initialSpell: { ...archive.combat.pendingReaction.initialSpell,
               casterId: combatantIds.get(archive.combat.pendingReaction.initialSpell.casterId)!,
               targets: archive.combat.pendingReaction.initialSpell.targets.map(entry => ({ ...entry, id: combatantIds.get(entry.id)! })),
             },
           }),
            ...(archive.combat.pendingReaction.kind === "ready-attack" && archive.combat.pendingReaction.hit && {
              hit: { ...archive.combat.pendingReaction.hit, victimId: combatantIds.get(archive.combat.pendingReaction.hit.victimId)! },
            }),
            ...(archive.combat.pendingReaction.kind === "ready-attack" && archive.combat.pendingReaction.bardicRoll && {
              bardicRoll: { ...archive.combat.pendingReaction.bardicRoll,
                victimId: combatantIds.get(archive.combat.pendingReaction.bardicRoll.victimId)! },
            }),
            ...(archive.combat.pendingReaction.kind === "ready-spell" && archive.combat.pendingReaction.spellRoll && {
              spellRoll: { ...archive.combat.pendingReaction.spellRoll,
                victimId: combatantIds.get(archive.combat.pendingReaction.spellRoll.victimId)! },
            }),
           ...("triggerSourceId" in archive.combat.pendingReaction && archive.combat.pendingReaction.triggerSourceId && {
             triggerSourceId: combatantIds.get(archive.combat.pendingReaction.triggerSourceId)!,
           }),
           } : archive.combat.pendingReaction.kind === "slow-fall" ? {
             ...archive.combat.pendingReaction, id: newId(), targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
             accepted: archive.combat.pendingReaction.accepted.map((id) => combatantIds.get(id)!),
             falling: archive.combat.pendingReaction.falling.map(({ targetId, feet }) => ({ targetId: combatantIds.get(targetId)!, feet })),
           } : archive.combat.pendingReaction.kind === "feather-fall" || archive.combat.pendingReaction.kind === "hellish-rebuke" ||
             archive.combat.pendingReaction.kind === "retaliation"
             ? remapMagicPrompt(archive.combat.pendingReaction)
            : archive.combat.pendingReaction.kind === "counterspell" ? {
             ...remapCounterspell(archive.combat.pendingReaction),
             chain: archive.combat.pendingReaction.chain && {
               root: remapCounterspell(archive.combat.pendingReaction.chain.root),
               attempts: archive.combat.pendingReaction.chain.attempts.map((attempt) => ({
                 ...attempt, casterId: combatantIds.get(attempt.casterId)!, declined: remapCombatantIds(attempt.declined),
               })),
             },
          } : archive.combat.pendingReaction.kind === "magic-missile-shield" && archive.combat.pendingReaction.heroCast ? {
            ...archive.combat.pendingReaction,
            id: newId(),
           attackerId: combatantIds.get(archive.combat.pendingReaction.attackerId)!,
           targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
             heroCast: {
              ...archive.combat.pendingReaction.heroCast,
              targetIds: archive.combat.pendingReaction.heroCast.targetIds.map((id) => combatantIds.get(id)!),
              declined: archive.combat.pendingReaction.heroCast.declined.map((id) => combatantIds.get(id)!),
              protection: archive.combat.pendingReaction.heroCast.protection.map((entry) => ({
                ...entry, targetId: combatantIds.get(entry.targetId)!,
              })),
            },
          } : {
          ...archive.combat.pendingReaction,
          id: newId(),
          attackerId: combatantIds.get(archive.combat.pendingReaction.attackerId)!,
           targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
            ...("heroRays" in archive.combat.pendingReaction && { heroRays: remapRays(archive.combat.pendingReaction.heroRays) }),
            ...("heroSpell" in archive.combat.pendingReaction && { heroSpell: remapFamiliar(archive.combat.pendingReaction.heroSpell) }),
             ...(archive.combat.pendingReaction.kind === "ray-inspiration" && { cast: remapRays(archive.combat.pendingReaction.cast)! }),
               ...(archive.combat.pendingReaction.kind === "empowered-spell" && {
                 rays: remapRays(archive.combat.pendingReaction.rays),
                recipientId: archive.combat.pendingReaction.recipientId && combatantIds.get(archive.combat.pendingReaction.recipientId),
                heightenedTargetId: archive.combat.pendingReaction.heightenedTargetId && combatantIds.get(archive.combat.pendingReaction.heightenedTargetId),
                carefulIds: remapCombatantIds(archive.combat.pendingReaction.carefulIds),
                 group: archive.combat.pendingReaction.group && {
                   selected: remapCombatantIds(archive.combat.pendingReaction.group.selected)!,
                   affected: remapCombatantIds(archive.combat.pendingReaction.group.affected)!,
                 },
                 missiles: archive.combat.pendingReaction.missiles && {
                   targetIds: remapCombatantIds(archive.combat.pendingReaction.missiles.targetIds)!,
                   protection: archive.combat.pendingReaction.missiles.protection.map(ward =>
                     ({ ...ward, targetId: combatantIds.get(ward.targetId)! })),
                 },
             }),
             ...((archive.combat.pendingReaction.kind === "cutting-words" || archive.combat.pendingReaction.kind === "protection") && {
              victimId: combatantIds.get(archive.combat.pendingReaction.victimId)!,
               passed: remapCombatantIds(archive.combat.pendingReaction.passed),
             }),
            ...(archive.combat.pendingReaction.kind === "cutting-words-area" && {
              areaCast: { ...archive.combat.pendingReaction.areaCast,
                sourceId: combatantIds.get(archive.combat.pendingReaction.areaCast.sourceId)!,
                targets: remapCombatantIds(archive.combat.pendingReaction.areaCast.targets)! },
              passed: remapCombatantIds(archive.combat.pendingReaction.passed),
            }),
           ...(archive.combat.pendingReaction.kind === "check-inspiration" && archive.combat.pendingReaction.patientId &&
             { patientId: combatantIds.get(archive.combat.pendingReaction.patientId)! }),
         },
      }),
      difficultAreas: archive.combat.difficultAreas?.map((area) => ({ ...area, sourceId: combatantIds.get(area.sourceId)! })),
      spellAreas: archive.combat.spellAreas?.map((area) => ({ ...area,
        sourceId: combatantIds.get(area.sourceId) ?? area.sourceId,
        concentrationId: area.concentrationId ? concentrationIds.get(area.concentrationId)! : undefined,
         exemptIds: area.exemptIds?.map((id) => combatantIds.get(id)!),
         anchorIds: area.anchorIds?.map((id) => combatantIds.get(id)!),
         lightningIds: area.lightningIds?.map((id) => combatantIds.get(id)!),
       })),
       timeStop: archive.combat.timeStop ? { ...archive.combat.timeStop, casterId: combatantIds.get(archive.combat.timeStop.casterId)! } : undefined,
       combatants: archive.combat.combatants.map((combatant) => ({
         ...combatant,
           id: combatantIds.get(combatant.id)!,
           gaze: combatant.gaze && { ...combatant.gaze, targetId: combatantIds.get(combatant.gaze.targetId)! },
           possession: combatant.possession && { targetId: combatantIds.get(combatant.possession.targetId)! },
           possessedBy: combatant.possessedBy && combatantIds.get(combatant.possessedBy),
            possessionImmunity: remapCombatantIds(combatant.possessionImmunity),
            possessionImmunityExpiry: combatant.possessionImmunityExpiry?.map(entry => ({
              ...entry, heroId: combatantIds.get(entry.heroId)!,
            })),
           acidArrows: combatant.acidArrows?.map((arrow) => {
             if (typeof arrow === "number") return arrow;
             const sourceId = combatantIds.get(arrow.sourceId);
             return sourceId ? { ...arrow, sourceId } : arrow.dice;
           }),
           wildShape: combatant.wildShape ? { ...combatant.wildShape, magic: combatant.wildShape.magic && {
             ...combatant.wildShape.magic, sourceId: combatantIds.get(combatant.wildShape.magic.sourceId) ?? combatant.wildShape.magic.sourceId,
             concentrationId: combatant.wildShape.magic.concentrationId && concentrationIds.get(combatant.wildShape.magic.concentrationId),
           } } : undefined,
          summoned: combatant.summoned ? {
            ...combatant.summoned, casterId: combatantIds.get(combatant.summoned.casterId) ?? combatant.summoned.casterId,
            concentrationId: combatant.summoned.concentrationId ? concentrationIds.get(combatant.summoned.concentrationId) : undefined,
              order: combatant.summoned.order && "targetId" in combatant.summoned.order
               ? combatantIds.has(combatant.summoned.order.targetId)
                  ? { kind: combatant.summoned.order.kind, targetId: combatantIds.get(combatant.summoned.order.targetId)! } : undefined
              : combatant.summoned.order,
          } : undefined,
         huntersMarkTurnId: combatant.huntersMarkTurnId && combatant.huntersMarkTurnId === archive.combat?.turn?.id ? turnId : undefined,
         hydra: combatant.hydra ? { ...combatant.hydra,
           damageTurnId: combatant.hydra.damageTurnId && combatant.hydra.damageTurnId === archive.combat?.turn?.id ? turnId : undefined,
         } : undefined,
        helpedBy: combatant.helpedBy?.map((id) => combatantIds.get(id)).filter((id): id is string => id !== undefined),
        checkHelp: combatant.checkHelp ? {
            targetId: combatantIds.get(combatant.checkHelp.targetId)!,
            check: combatant.checkHelp.check.kind === "medicine"
              ? { kind: "medicine" as const, patientId: combatantIds.get(combatant.checkHelp.check.patientId)! }
              : combatant.checkHelp.check,
          } : undefined,
        net: combatant.net ? { ...combatant.net, sourceId: combatantIds.get(combatant.net.sourceId) ?? "departed" } : undefined,
        grapple: combatant.grapple
          ? { ...combatant.grapple, sourceId: combatantIds.get(combatant.grapple.sourceId)! }
          : undefined,
         bloodDrain: combatant.bloodDrain
          ? { ...combatant.bloodDrain, targetId: combatantIds.get(combatant.bloodDrain.targetId)! }
           : undefined,
         turnedUndead: combatant.turnedUndead
           ? { ...combatant.turnedUndead, sourceId: combatantIds.get(combatant.turnedUndead.sourceId)! }
           : undefined,
         kiStuns: combatant.kiStuns?.map((effect) => ({ ...effect, sourceId: combatantIds.get(effect.sourceId)! })),
         openHandBlocks: combatant.openHandBlocks?.map((effect) => ({ ...effect, sourceId: combatantIds.get(effect.sourceId)! })),
         intimidatingPresence: combatant.intimidatingPresence?.map(effect => ({ ...effect, sourceId: combatantIds.get(effect.sourceId)! })),
         quiveringPalm: combatant.quiveringPalm && { ...combatant.quiveringPalm,
           targetId: combatantIds.get(combatant.quiveringPalm.targetId)! },
          timedEffects: combatant.timedEffects?.map((effect) => ({ ...effect, sourceId: combatantIds.get(effect.sourceId)!,
            concentrationId: effect.concentrationId ? concentrationIds.get(effect.concentrationId) : undefined })),
         monsterAilments: combatant.monsterAilments?.map((effect) => ({
           ...effect, ...(effect.sourceId && { sourceId: combatantIds.get(effect.sourceId)! }),
         })),
        lightSpell: combatant.lightSpell ? { ...combatant.lightSpell, targetId: combatantIds.get(combatant.lightSpell.targetId)! } : undefined,
        minorIllusion: combatant.minorIllusion ? {
          ...combatant.minorIllusion, discernedBy: combatant.minorIllusion.discernedBy.map((id) => combatantIds.get(id)!),
        } : undefined,
        spellConditions: combatant.spellConditions?.map((effect) => ({
          ...effect, sourceId: combatantIds.get(effect.sourceId) ?? effect.sourceId,
          concentrationId: effect.concentrationId ? concentrationIds.get(effect.concentrationId)! : undefined,
        })),
        heroism: combatant.heroism?.map((effect) => ({
          ...effect, sourceId: combatantIds.get(effect.sourceId)!, concentrationId: concentrationIds.get(effect.concentrationId)!,
        })),
        temporaryHp: combatant.temporaryHp ? {
          ...combatant.temporaryHp,
          concentrationId: combatant.temporaryHp.concentrationId ? concentrationIds.get(combatant.temporaryHp.concentrationId)! : undefined,
        } : undefined,
        guidingLight: combatant.guidingLight && combatantIds.has(combatant.guidingLight.sourceId)
          ? { ...combatant.guidingLight, sourceId: combatantIds.get(combatant.guidingLight.sourceId)! }
          : undefined,
        hiding: combatant.hiding
          ? { ...combatant.hiding, from: combatant.hiding.from.map((id) => combatantIds.get(id)!) }
          : undefined,
         concentration: combatant.concentration
            ? { ...combatant.concentration, id: concentrationIds.get(combatant.concentration.id)!, targetId: combatantIds.get(combatant.concentration.targetId)!,
              hand: combatant.concentration.hand ? { ...combatant.concentration.hand,
                targetId: combatant.concentration.hand.targetId ? combatantIds.get(combatant.concentration.hand.targetId) : undefined } : undefined,
             sustained: combatant.concentration.sustained && { ...combatant.concentration.sustained,
               initialTurnId: combatant.concentration.sustained.initialTurnId === archive.combat?.turn?.id ? turnId : undefined,
               resistedIds: combatant.concentration.sustained.resistedIds?.map((id) => combatantIds.get(id)!),
             } }
          : undefined,
        ...(combatant.playerId !== undefined && {
          playerId: playerIds.get(combatant.playerId ?? "") ?? null,
        }),
      })),
    };

    insertCampaign({
      ...archive.campaign,
      id: campaignId,
      joinCode: uniqueJoinCode(),
      updatedAt: new Date().toISOString(),
    }, combat);
    if (archive.play) {
      const decision = archive.play.session.decision;
      const timer = decision?.timer;
      const remapFollower = ({ playerId, leaderId }: { playerId: string; leaderId: string | null }) => ({
        playerId: playerIds.get(playerId)!,
        leaderId: leaderId === null ? null : playerIds.get(leaderId)!,
      });
      const remainingMs = timer && ("remainingMs" in timer ? timer.remainingMs :
        Math.min(MAX_DECISION_SECONDS * 1000, Math.max(0, timer.endsAt - (archive.exportedAt ?? Date.now()))));
      saveCampaignPlay(campaignId, {
        ...archive.play,
        storyEvents:archive.play.storyEvents?.map(event=>({...event,changes:event.changes.map(change=>({
          ...change,playerId:change.playerId ? playerIds.get(change.playerId) : undefined,
        }))})),
        progress: archive.play.progress && {
           ...archive.play.progress,
           nearby:archive.play.progress.nearby?.map(site=>({...site,knowledge:site.knowledge?.map(remapWitnesses),
             recipient:site.recipient && playerIds.get(site.recipient)})),
           ghostPossessionImmunities: archive.play.progress.ghostPossessionImmunities?.map(entry => ({
             ...entry, heroId: characterIds.get(entry.heroId)!,
           })),
           explorationSpells: archive.play.progress.explorationSpells?.map((effect) => ({
             ...effect, casterId: characterIds.get(effect.casterId) ?? effect.casterId,
             wardTargetId: effect.wardTargetId ? characterIds.get(effect.wardTargetId) : undefined,
             travel: effect.travel?.spell === "pass_without_trace"
               ? { ...effect.travel, recipientIds: effect.travel.recipientIds.map((id) => characterIds.get(id)!) }
               : effect.travel?.spell === "wind_walk"
                 ? { ...effect.travel, companionIds: effect.travel.companionIds?.map((id) => characterIds.get(id)!) } : effect.travel,
             normalFormIds: effect.normalFormIds?.map((id) => characterIds.get(id)!),
             planar: effect.planar?.spell === "etherealness" || effect.planar?.spell === "astral_projection" ? { ...effect.planar,
               companionIds: effect.planar.companionIds?.map((id) => characterIds.get(id)!) }
               : effect.planar?.spell === "dream" && effect.planar.targetHeroId ? { ...effect.planar,
                 targetHeroId: characterIds.get(effect.planar.targetHeroId)! } : effect.planar,
             etherealHeroIds: effect.etherealHeroIds?.map((id) => characterIds.get(id)!),
             astralHeroIds: effect.astralHeroIds?.map((id) => characterIds.get(id)!),
             recovery: effect.recovery && "heroIds" in effect.recovery ? { ...effect.recovery,
               heroIds: effect.recovery.heroIds.map((id) => characterIds.get(id)!) } : effect.recovery,
             endurancePools: effect.endurancePools?.map((pool) => ({ ...pool, heroId: characterIds.get(pool.heroId)! })),
           })),
           sanctumRenewals: archive.play.progress.sanctumRenewals?.map((entry) => ({
             ...entry, casterId: characterIds.get(entry.casterId)!,
           })),
           auraRenewals: archive.play.progress.auraRenewals?.map((entry) => ({
             ...entry, casterId: characterIds.get(entry.casterId)!,
           })),
           demiplanes: archive.play.progress.demiplanes?.map((entry) => ({
             ...entry, creatorId: entry.creatorId ? characterIds.get(entry.creatorId)! : null,
           })),
            strongholdRenewals: archive.play.progress.strongholdRenewals?.map((entry) => ({
              ...entry, casterId: characterIds.get(entry.casterId)!,
            })),
            imprisonmentResists: archive.play.progress.imprisonmentResists?.map((entry) => ({
              ...entry, casterId: characterIds.get(entry.casterId)!,
            })),
           scryingBlocks: archive.play.progress.scryingBlocks?.map((entry) => ({
             ...entry, casterId: characterIds.get(entry.casterId)!,
           })),
           spellCompanions: archive.play.progress.spellCompanions?.map((entry) => ({
             ...entry, casterId: entry.casterId ? characterIds.get(entry.casterId)! : null,
           })),
           recallSanctuaries: archive.play.progress.recallSanctuaries?.map((entry) => ({
             ...entry, casterId: characterIds.get(entry.casterId)!,
           })),
        },
        narrative: archive.play.narrative && {
          ...archive.play.narrative,
          openingAccount: archive.play.narrative.openingAccount && remapWitnesses(archive.play.narrative.openingAccount),
          openingWitnesses: archive.play.narrative.openingWitnesses?.map(remapWitnesses),
          openingCommunity: archive.play.narrative.openingCommunity?.witnesses.some(id=>playerIds.has(id))
            ? remapWitnesses(archive.play.narrative.openingCommunity) : undefined,
          readiness: archive.play.narrative.readiness && playerIds.has(archive.play.narrative.readiness.playerId) ? {
            ...remapWitnesses(archive.play.narrative.readiness),
            playerId:playerIds.get(archive.play.narrative.readiness.playerId)!,
          } : undefined,
          offers: archive.play.narrative.offers?.flatMap(o => playerIds.has(o.playerId)
            ? [{...remapWitnesses(o),playerId:playerIds.get(o.playerId)!}] : []),
          finale: archive.play.narrative.finale?.proof ? {
            ...archive.play.narrative.finale,
            proof: {...archive.play.narrative.finale.proof,
              witnesses:archive.play.narrative.finale.proof.witnesses?.flatMap(id=>playerIds.has(id) ? [playerIds.get(id)!] : []),
              playerId:playerIds.get(archive.play.narrative.finale.proof.playerId) ?? archive.play.narrative.finale.proof.playerId},
          } : archive.play.narrative.finale,
          custody: archive.play.narrative.custody?.map(c => ({...remapWitnesses(c),
            permission:c.permission && {...remapWitnesses(c.permission),
              recipientId:c.permission.recipientId && characterIds.get(c.permission.recipientId)},
            holderId:c.holderId && characterIds.get(c.holderId), ownerId:c.ownerId && characterIds.get(c.ownerId)})),
          benefits: archive.play.narrative.benefits?.map(remapWitnesses),
          mechanisms: archive.play.narrative.mechanisms?.map(m => ({ ...m,
            witnesses: m.witnesses?.flatMap(id => playerIds.has(id) ? [playerIds.get(id)!] : []) })),
          commitments: archive.play.narrative.commitments?.flatMap(c => playerIds.has(c.playerId)
            ? [{ ...remapWitnesses(c), playerId: playerIds.get(c.playerId)! }] : []),
          actions: archive.play.narrative.actions?.flatMap((action) => playerIds.has(action.playerId)
            ? [{ ...action, playerId: playerIds.get(action.playerId)!,
              witnesses: action.witnesses?.flatMap(id => playerIds.has(id) ? [playerIds.get(id)!] : []) }] : []),
          world: archive.play.narrative.world?.map(remapWitnesses),
          transports: archive.play.narrative.transports?.filter(t=>t.witnesses.every(id=>playerIds.has(id))).map(remapWitnesses),
          passages: archive.play.narrative.passages?.filter(p=>!p.grant || playerIds.has(p.grant.playerId) &&
            p.grant.witnesses.every(id=>playerIds.has(id))).map(p=>p.grant ?
            {...p,grant:{...remapWitnesses(p.grant),playerId:playerIds.get(p.grant.playerId)!}} : p),
          ledger: archive.play.narrative.ledger?.map(remapWitnesses),
          pace: archive.play.narrative.pace?.map(remapWitnesses),
          relationships: archive.play.narrative.relationships?.flatMap((item) =>
            item.hero && !characterIds.has(item.hero) ? [] :
              [{ ...remapWitnesses(item), hero: item.hero && characterIds.get(item.hero) }]),
          scenes: archive.play.narrative.scenes.map(remapWitnesses),
          puzzles: archive.play.narrative.puzzles.map(remapWitnesses),
          callbacks: archive.play.narrative.callbacks.map(remapWitnesses),
        },
        recentSceneChoices: archive.play.recentSceneChoices?.flatMap((prompt) =>
          prompt.playerIds.every((id) => playerIds.has(id))
            ? [{ ...prompt, playerIds: prompt.playerIds.map((id) => playerIds.get(id)!) }]
            : []),
        characterKnowledge: archive.play.characterKnowledge?.flatMap(({ fact, characterIds: witnesses }) => {
          const characterIdsInCopy = witnesses.flatMap((id) => {
            const copy = characterIds.get(id);
            return copy ? [copy] : [];
          });
          return characterIdsInCopy.length ? [{ fact, characterIds: characterIdsInCopy }] : [];
        }),
        session: {
          ...archive.play.session,
          playClock: restoredClock(archive.play,archive.exportedAt),
          decisionLeaderQueue: archive.play.session.decisionLeaderQueue?.map((id) => playerIds.get(id)!),
          decisionLeadersServed: archive.play.session.decisionLeadersServed?.map((id) => playerIds.get(id)!),
          sceneDecisionQueues: archive.play.session.sceneDecisionQueues?.map((scene) => ({
            ...scene,
            playerIds: scene.playerIds.map((id) => playerIds.get(id)!),
          })),
          partyScenes: archive.play.session.partyScenes?.map((scene) => ({
            ...scene,
            playerIds: scene.playerIds.map((id) => playerIds.get(id)!),
          })),
          decision: decision
            ? {
                ...decision,
                id: newId(),
                playerId: decision.playerId === null ? null : playerIds.get(decision.playerId)!,
                partyPlayerIds: decision.partyPlayerIds.map((id) => playerIds.get(id)!),
                travelFollowers:decision.travelFollowers?.map(id=>playerIds.get(id)!),
                suggestionAudiences: decision.suggestionAudiences?.map((audience) =>
                  audience && audience.map((id) => playerIds.get(id)!)),
                answers: decision.answers.map((answer) => ({ ...answer, playerId: playerIds.get(answer.playerId)! })),
                rotation: decision.rotation && {
                  travelDestination:decision.rotation.travelDestination,
                  battle:decision.rotation.battle,
                  followerIds: decision.rotation.followerIds.map((id) => playerIds.get(id)!),
                  choices: decision.rotation.choices.map(remapFollower),
                },
                ...(decision.skillCheck && {
                  skillCheck: {
                    ...decision.skillCheck,
                    characterId: characterIds.get(decision.skillCheck.characterId)!,
                    others: decision.skillCheck.others?.map(o => ({
                      ...o, playerId: playerIds.get(o.playerId)!, characterId: characterIds.get(o.characterId)!,
                    })),
                    round: {
                      ...decision.skillCheck.round,
                      actions: decision.skillCheck.round.actions.map((action) => ({ ...action, playerId: playerIds.get(action.playerId)! })),
                       results: decision.skillCheck.round.results.map((result) => ({ ...result, playerId: playerIds.get(result.playerId)! })),
                       followers: decision.skillCheck.round.followers?.map(remapFollower),
                    },
                  },
                }),
                timer: remainingMs === undefined ? undefined : archive.play.session.status === "paused"
                  ? { remainingMs }
                  : { endsAt: Date.now() + remainingMs },
              }
            : null,
        },
      });
    }

    let host: { player: Player; token: string; seatCode: string } | undefined;
    for (const player of archive.players) {
      const restored: Player = {
        ...player,
        id: playerIds.get(player.id)!,
        campaignId,
        characterId: characterIds.get(player.characterId ?? "") ?? null,
      };
      const token = newId();
      const seatCode = uniqueSeatCode(campaignId);
      insertPlayer(restored, token, seatCode);
      if (restored.role === "dm") host = { player: restored, token, seatCode };
    }
    for (const {start,...character} of archive.characters) {
      insertCharacter({
        ...character,
        id: characterIds.get(character.id)!,
        campaignId,
        playerId: playerIds.get(character.playerId ?? "") ?? null,
      },start);
    }
    upgradePrimalChampions(campaignId);
    for (const { sceneImage, ...message } of archive.messages) {
      const rest = shortRestWindow(message);
      if (rest) {
        const event = message.toolEvents[0];
        event.result = { ...event.result as object, rest: { ...rest, leaderId: characterIds.get(rest.leaderId),
          remainingIds: rest.remainingIds.flatMap(id => characterIds.get(id) ?? []) } };
      }
      for (const event of message.toolEvents) {
        if(event.name==="trap_save"){
          const input=z.object({targetId:z.string()}).passthrough().safeParse(event.input);
          if(input.success) event.input={...input.data,targetId:characterIds.get(input.data.targetId)??"missing"};
        }
        if (event.name !== "encounter_loot") continue;
        const result = z.object({ assignment: z.object({ creditedTo: z.string() }).passthrough() }).passthrough().safeParse(event.result);
        if (result.success) {
          const { assignment } = result.data;
          event.result = { ...result.data, assignment: { ...assignment, creditedTo: characterIds.get(assignment.creditedTo) ?? "missing" } };
        }
      }
      const window = messageSpellWindow(message);
      const marker = window?.kind === "combat" ? combatantIds.get(window.marker) : undefined;
      insertMessage({
        ...message,
        id: newId(),
        campaignId,
        authorId: playerIds.get(message.authorId ?? "") ?? null,
        ...(message.combatTurn && message.combatTurn.id === archive.combat?.turn?.id && {
          combatTurn: { ...message.combatTurn, id: turnId },
        }),
        ...(marker && { toolEvents: [{ name: "message_spell", input: {}, result: { ...window, marker } }] }),
        privateTo: message.privateTo?.flatMap((id) => {
          const restored = playerIds.get(id);
          return restored ? [restored] : [];
        }),
      }, sceneImage);
    }
    if (!host) throw new Error("Campaign backup is missing its host.");
    return { ok: true, ...host } as const;
  });
}
