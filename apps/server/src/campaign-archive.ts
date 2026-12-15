import {
  AbilityScoresSchema,
  CampaignPlaySchema,
  CharacterGenderSchema,
  CharacterProfileSchema,
  CharacterSuppliesSchema,
  ClassNameSchema,
  CombatConcentrationSchema,
  CombatLogTurnSchema,
  CombatTurnSchema,
  CombatTravelSchema,
  CombatVulnerabilitySchema,
  DifficultAreaSchema,
  GrappleSchema,
  HeroismEffectSchema,
  TemporaryHitPointsSchema,
  TimedCombatEffectSchema,
  TurnedUndeadSchema,
  KiStunSchema,
  WildShapeSchema,
  VenomEffectSchema,
  RepeatingPoisonSchema,
  MonsterAilmentSchema,
  HydraStateSchema,
  EncounterLayoutSchema,
  GuidingLightSchema,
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
  SpellAreaSchema,
  MartialTrainingSchema,
  HEAVY_ARMOR_STRENGTH,
  SpellKeySchema,
  decisionPlayerIds,
  messageSpellWindow,
  type Campaign,
  type Player,
  type ToolEvent,
} from "@dnd/shared";
import { EMPTY_BODY_KI_COST, FLEXIBLE_CASTING_COSTS, SPELLS, allowedFightingStyles, attackHits, canDualWield, canEquipShield, canSeeCombatant, canUseMartialArts, channelDivinityUses, characterWeapon, combatArmorClass, combatClassFeatures, divineSmiteSlots, expertiseLimit, fightingStyleLimit, isChampion, kiRemaining, monsterStats, mysticArcanumSpells, pendingCombatReaction, reliableTalentMinimum, shillelaghWeapon, sorceryPointLimit, spellAreaZoneIds, spellSlotCapacity, spendWeaponAttack, stunningStrikeDC, validCantripSelection, weaponForEquipment, wildShapeForms, wildShapeStats, zoneDistance } from "@dnd/rules-engine";
import { z } from "zod";
import {
  getCharacters,
  getCombat,
  getCampaignPlay,
  getMessages,
  getPlayers,
  inTransaction,
  insertCampaign,
  insertCharacter,
  insertMessage,
  insertPlayer,
  newId,
  saveCampaignPlay,
  uniqueJoinCode,
  uniqueSeatCode,
} from "./db";
import { usesSupportedMonsters } from "./scenario";
import { explorationDurationMinutes, explorationTargetError } from "./exploration-spells";
import { canEquipArmor, hasLifeDomain, maxSpellLevelFor } from "@dnd/rules-engine";
import { SceneImageSchema } from "./scene-image";

export const CAMPAIGN_ARCHIVE_LIMIT = 20 * 1024 * 1024;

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
    supplies: CharacterSuppliesSchema.optional(),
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
    round: nonnegative,
    turnIndex: nonnegative,
    turn: CombatTurnSchema.optional(),
    travel: CombatTravelSchema.optional(),
    layout: EncounterLayoutSchema.optional(),
    difficultAreas: z.array(DifficultAreaSchema).max(100).optional(),
    spellAreas: z.array(SpellAreaSchema).max(100).optional(),
    pendingShield: PendingShieldReactionSchema.optional(),
    pendingReaction: PendingCombatReactionSchema.optional(),
    combatants: z.array(z.object({
      id,
      name: z.string(),
      kind: z.enum(["pc", "monster"]),
      playerId: id.nullable().optional(),
      monsterKind: z.string().optional(),
      vulnerabilities: z.array(CombatVulnerabilitySchema).optional(),
      breathSpent: z.boolean().optional(),
      teleportSpent: z.boolean().optional(),
      monsterSlotsUsed: z.array(z.number().int().nonnegative().safe()).max(9).optional(),
      helpedBy: z.array(id).optional(),
      grapple: GrappleSchema.optional(),
  size: z.enum(["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"]).optional(),
      timedEffects: z.array(TimedCombatEffectSchema).optional(),
      aid: z.object({
        amount: z.number().int().min(5).max(40).multipleOf(5),
        expiresRound: z.number().int().positive().safe(),
      }).optional(),
      acidArrows: z.array(z.number().int().min(2).max(9)).min(1).max(100).optional(),
      venom: VenomEffectSchema.optional(),
      repeatingPoison: RepeatingPoisonSchema.optional(),
      persistentPoison: z.literal(true).optional(),
       monsterAilments: z.array(MonsterAilmentSchema).max(9).optional(),
       turnedUndead: TurnedUndeadSchema.optional(),
       kiStuns: z.array(KiStunSchema).max(100).optional(),
       wildShape: WildShapeSchema.optional(),
       elf: z.literal(true).optional(),
       lineage: LineageSchema.nullable().optional(),
       relentlessEnduranceSpent: z.literal(true).optional(),
      ignited: z.literal(true).optional(),
      surprisedAtStart: z.literal(true).optional(),
      surpriseAttackSpent: z.literal(true).optional(),
      relentlessSpent: z.literal(true).optional(),
      regenerationSuppressed: z.literal(true).optional(),
      hydra: HydraStateSchema.optional(),
      legendaryResistanceSpent: z.number().int().positive().max(3).optional(),
      legendaryActionsSpent: z.number().int().positive().max(3).optional(),
      healingTouchSpent: z.number().int().positive().max(4).optional(),
      shriek: z.object({ tail: z.number().int().min(0).max(3).optional() }).optional(),
      bloodDrain: z.object({ targetId: z.string().min(1), drained: z.number().int().min(0).max(9) }).optional(),
      spellConditions: z.array(SpellConditionSchema).max(100).optional(),
      heroism: z.array(HeroismEffectSchema).max(100).optional(),
      temporaryHp: TemporaryHitPointsSchema.optional(),
      surprised: z.boolean().optional(),
       alert: z.boolean().optional(),
       evasion: z.boolean().optional(),
       blindsense: z.boolean().optional(),
       elusive: z.boolean().optional(),
       purityOfBody: z.boolean().optional(),
       landsStride: z.boolean().optional(),
       feralSenses: z.boolean().optional(),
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
      minorIllusion: MinorIllusionEffectSchema.optional(),
      speed: z.number().int().positive().optional(),
      ...health,
      life: LifeStateSchema.optional(),
      initiative: z.number().int(),
      awaitingInitiative: z.literal(true).optional(),
      conditions: z.array(z.string()),
      zoneId: id.optional(),
      withdrawn: z.boolean().optional(),
      reactionSpent: z.boolean().optional(),
      shielded: z.boolean().optional(),
      rage: RageSchema.optional(),
      tookDamage: z.boolean().optional(),
      reckless: z.boolean().optional(),
      inspiration: InspirationSchema.optional(),
      guidingLight: GuidingLightSchema.optional(),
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
  if (archive.play?.plan && !usesSupportedMonsters(archive.play.plan)) return false;
  if (archive.play?.session.status === "lobby" && (combat || messages.length > 0)) return false;
  if (combat?.combatants.some((fighter) => fighter.awaitingInitiative &&
    (!combat.active || combat.round !== 1 || !combat.turn || combat.turn.pendingAttack ||
      combat.pendingReaction || combat.pendingShield || fighter.kind !== "pc" || fighter.withdrawn ||
      !fighter.playerId || fighter.playerId !== charactersById.get(fighter.id)?.playerId))) return false;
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
  if (decision && (combat?.active
    || [...decisionPlayerIds(decision), ...(decision.rotation?.followerIds ?? [])].some((id) => !isPlayer(id)))) {
    return false;
  }
  if (archive.play?.session.decisionLeaderQueue?.some((id) => !isPlayer(id)) ||
    archive.play?.session.decisionLeadersServed?.some((id) => !isPlayer(id))) return false;
  if (archive.play?.session.sceneDecisionQueues?.some(({ location, playerIds }) => {
    const scene = archive.play?.session.partyScenes?.find((entry) => entry.location === location);
    return !scene || playerIds.some((id) => !isPlayer(id) || !scene.playerIds.includes(id));
  })) return false;
  const check = decision?.skillCheck;
  if (check && (charactersById.get(check.characterId)?.playerId !== decision.playerId ||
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
  const progress = archive.play?.progress;
  if (progress) {
    const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
    const effects = progress.explorationSpells ?? [];
    if (!Number.isSafeInteger(now) || !uniqueIds(effects) || effects.some((effect) => {
      const caster = charactersById.get(effect.casterId);
      const spell = SPELLS[effect.spell];
      return !caster || !spell.classes.includes(caster.className) || !spell.ritual?.durationMinutes ||
        (effect.slotLevel !== undefined && (!spell.ritual.extraMinutesPerSlot || effect.slotLevel <= spell.level ||
          effect.slotLevel > maxSpellLevelFor(caster.className, caster.level))) ||
        effect.expiresMinute - now > explorationDurationMinutes(spell, effect.slotLevel) ||
        Boolean(effect.concentration) !== Boolean(spell.ritual.concentration) ||
        Boolean(effect.alarm) !== (spell.key === "alarm") || (effect.loadPounds !== undefined && spell.key !== "floating_disk") ||
        Boolean(explorationTargetError(spell, effect)) ||
        (effect.areaId !== null && (!spell.ritual.anchored || !archive.play?.plan?.areas.some(({ id }) => id === effect.areaId)));
    }) || new Set(effects.filter(({ concentration }) => concentration).map(({ casterId }) => casterId)).size !==
      effects.filter(({ concentration }) => concentration).length) return false;
  }
  if (characters.some((character) => character.cantrips && !validCantripSelection(character, character.cantrips))) return false;
  if (characters.some((character) => {
    const { expertise, skills } = character;
    return expertise && (expertise.length > expertiseLimit(character) ||
      new Set(expertise).size !== expertise.length || expertise.some((skill) => !skills.includes(skill)));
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
    return (equipment?.shield && (!canEquipShield(character.className) || weaponForEquipment(character, equipment.weapon).twoHanded)) ||
      (equipment?.offhand && !canDualWield(character)) ||
      (equipment?.armor && equipment.armor in HEAVY_ARMOR_STRENGTH && !canEquipArmor(character, equipment.armor)) ||
      (character.divineDomain && !hasLifeDomain(character));
  })) return false;
  if (characters.some((character) => {
    const training = character.martialTraining;
    return training && ((training.archetype && !isChampion(character)) ||
      training.styles.length > fightingStyleLimit(character) ||
      training.styles.some((style) => !allowedFightingStyles(character.className).includes(style)));
  })) return false;
  if (characters.some((character) => {
    const spent = character.supplies?.arcanumSpent ?? [];
    if (!spent.length) return false;
    const ranks = new Set(mysticArcanumSpells(character).map(({ level }) => level));
    return new Set(spent).size !== spent.length || spent.some((level) => !ranks.has(level));
  })) return false;
  if (characters.some(({ lineage, supplies }) =>
    (supplies?.breathWeaponSpent && lineage?.key !== "dragonborn") ||
    (supplies?.relentlessEnduranceSpent && lineage?.key !== "half_orc"))) return false;
  if (characters.some(({ className, level, supplies }) => supplies &&
    (supplies.hitDiceSpent > level || (supplies.secondWindSpent && className !== "fighter") ||
      (supplies.rageSpent && className !== "barbarian") ||
      (supplies.inspirationSpent && className !== "bard") ||
      (supplies.arcaneRecoverySpent && className !== "wizard") ||
      (supplies.eldritchMasterSpent && (className !== "warlock" || level < 20)) ||
       (supplies.kiSpent && (className !== "monk" || level < 2 || supplies.kiSpent > level)) ||
       (supplies.channelDivinitySpent && (className !== "cleric" || supplies.channelDivinitySpent > channelDivinityUses(level))) ||
       (supplies.wildShapeSpent && (className !== "druid" || level < 2)) ||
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
    if (combat.combatants.some(({ withdrawn, kind, hp, zoneId }) =>
      withdrawn && (kind !== "pc" || hp <= 0 || !zoneId || !exits.has(zoneId)),
    )) return false;
  } else if (combat?.difficultAreas?.length || combat?.combatants.some(({ withdrawn }) => withdrawn)) {
    return false;
  }
  if (combat?.combatants.some(({ kind, zoneId, grapple, conditions }) => {
    if (!grapple) return false;
    const source = combat.combatants.find(({ id }) => id === grapple.sourceId);
    const holder = charactersById.get(grapple.sourceId);
    return !source || source.kind === kind || !conditions.includes("grappled") ||
      ("engulfed" in grapple && grapple.engulfed && (!monsterStats(source)?.engulf || source.zoneId !== zoneId)) ||
      ("reliableTalent" in grapple && grapple.reliableTalent && (!holder || !reliableTalentMinimum(holder, "athletics"))) ||
      source.kind !== ("escapeDc" in grapple ? "monster" : "pc");
  })) return false;
  if (combat?.combatants.some(({ monsterAilments }) => monsterAilments?.some(({ effect, sourceId }) =>
    effect === "blinding_spittle" ? !combat.combatants.some((source) =>
      source.id === sourceId && monsterStats(source)?.breath?.effect === effect) : sourceId !== undefined))) return false;
  if (combat?.combatants.some(({ timedEffects }) => timedEffects?.some(({ sourceId, spell, endsAtTurnEnd }) =>
    (endsAtTurnEnd && spell !== "chill_touch") || !combat.combatants.some(({ id }) => id === sourceId)))) return false;
  if (combat?.combatants.some(({ lightSpell }) => lightSpell &&
    !combat.combatants.some(({ id }) => id === lightSpell.targetId))) return false;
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
    (!combat.layout?.zones.some((zone) => zone.id === minorIllusion.zoneId) ||
      new Set(minorIllusion.discernedBy).size !== minorIllusion.discernedBy.length ||
      minorIllusion.discernedBy.some((observer) => observer === id || !combat.combatants.some((actor) => actor.id === observer))))) return false;
  if (combat?.active && combat.combatants.some(({ kind, id, hp, shillelagh }) => {
    if (!shillelagh) return false;
    const character = charactersById.get(id);
    return kind !== "pc" || hp <= 0 || !character || shillelaghWeapon(character) !== shillelagh.weapon;
  })) return false;
  if (combat?.spellAreas?.some((area) => {
    const spell = SPELLS[area.spell];
    const source = combat.combatants.find(({ id }) => id === area.sourceId);
    const zones = spellAreaZoneIds(combat, area.originId, spell, area.slotLevel);
    return !combat.layout?.zones.some(({ id }) => id === area.originId) || area.expiresRound <= combat.round ||
      area.slotLevel < spell.level || zones.length !== area.zoneIds.length || new Set(area.zoneIds).size !== zones.length ||
      area.zoneIds.some((zone) => !zones.includes(zone)) || Boolean(area.dc) !== (area.spell === "grease") ||
      Boolean(area.concentrationId) !== Boolean(spell.concentration) ||
      (area.concentrationId !== undefined && (source?.concentration?.id !== area.concentrationId ||
        source.concentration.spell !== area.spell || source.concentration.expiresRound !== area.expiresRound));
  })) return false;
  if (combat?.combatants.some((actor) => actor.spellConditions?.some((effect) => {
    if (effect.spell === "sleep" || effect.spell === "color_spray") {
      return effect.condition !== (effect.spell === "sleep" ? "unconscious" : "blinded") ||
        effect.concentrationId !== undefined || effect.expiresRound === undefined ||
        effect.dc !== undefined || effect.saveModifier !== undefined;
    }
    const source = combat.combatants.find(({ id }) => id === effect.sourceId);
    const definition = SPELLS[effect.spell].condition;
    if (definition?.noRepeatSave) {
      return effect.condition !== definition.default ||
        !effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
        source.concentration.spell !== effect.spell || effect.expiresRound !== undefined ||
        (effect.dc !== undefined) !== (effect.spell === "entangle") || effect.saveModifier !== undefined;
    }
    if (effect.dc === undefined || effect.saveModifier === undefined) return true;
    if (effect.spell === "hideous_laughter") {
      return effect.condition !== "laughing" || !effect.concentrationId || source?.concentration?.id !== effect.concentrationId ||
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
    const cleric = charactersById.get(turning.sourceId);
    return monsterStats(actor)?.creatureType !== "undead" || actor.hp <= 0 || actor.withdrawn ||
      cleric?.className !== "cleric" || cleric.level < 2 ||
      !combat.combatants.some(({ id }) => id === turning.sourceId) ||
      turning.expiresRound < combat.round || turning.expiresRound > combat.round + 10;
  })) return false;
  if (combat?.turn?.turnedUndeadFlight) {
    const mover = combat.combatants[combat.turnIndex];
    if (!mover || monsterStats(mover)?.creatureType !== "undead" || !combat.turn.dashed || combat.turn.action !== "other") return false;
  }
  if (combat?.combatants.some((actor) => {
    const shape = actor.wildShape;
    if (!shape) return false;
    const druid = charactersById.get(actor.id);
    const stats = wildShapeStats(actor)!;
    return actor.kind !== "pc" || actor.hp <= 0 || actor.withdrawn || actor.maxHp !== stats.hp || actor.ac !== stats.ac ||
      druid?.className !== "druid" || !wildShapeForms(druid.level).includes(shape.form) ||
      (druid.level < 20 && !druid.supplies?.wildShapeSpent) ||
      druid.hp !== Math.min(druid.maxHp, shape.normalHp) || druid.maxHp + (actor.aid?.amount ?? 0) !== shape.normalMaxHp ||
      druid.ac !== shape.normalAc ||
      shape.expiresRound < combat.round;
  })) return false;

  const reaction = pendingCombatReaction(combat);
  if (combat?.pendingShield && combat.pendingReaction) return false;
  if (combat && reaction?.kind === "save") {
    if (!combat.active || !combat.combatants.some(({ id, kind, withdrawn }) =>
      id === reaction.targetId && kind === "pc" && !withdrawn)) return false;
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
      const { attack } = reaction.hit;
      const hasChoice = character && (divineSmiteSlots(character).length ||
        (stunningStrikeDC(character) !== null && kiRemaining(character) > 0));
      if (!character || !hasChoice || characterWeapon(character, hero).range ||
        attack.total !== attack.natural + attack.modifier || !attackHits(attack, combatArmorClass(combat, mover, hero))) return false;
    }
  } else if (combat && (reaction?.kind === "shield" || reaction?.kind === "uncanny-dodge")) {
    const { attackerId, targetId, attack, targetAc, kind } = reaction;
    const attacker = combat.combatants[combat.turnIndex];
    const target = combat.combatants.find(({ id }) => id === targetId);
    if (!combat.active || attacker?.id !== attackerId || attacker.kind !== "monster" || attacker.hp <= 0 ||
      target?.kind !== "pc" || target.hp <= 0 || target.withdrawn || target.reactionSpent ||
      (kind === "shield" && (target.shielded || target.rage)) ||
      attack.total !== attack.natural + attack.modifier || !attackHits(attack, targetAc)) return false;
    if (reaction.meleeOption !== undefined &&
      (reaction.ranged || reaction.monsterSpell || !monsterStats(attacker)?.alternateMelee?.[reaction.meleeOption])) return false;
    if (combat.turn?.monsterAttacks && (reaction.monsterSpell ||
      Boolean(reaction.ranged) !== Boolean(combat.turn.monsterRangedVolley))) return false;
    const sequence = monsterStats(attacker)?.meleeSequence;
    if (sequence && !reaction.ranged && !reaction.monsterSpell) {
      const step = sequence[combat.turn?.monsterAttacks ?? 0];
      if (step === undefined || reaction.meleeOption !== (step < 0 ? undefined : step)) return false;
    }
    if (reaction.monsterSpell) {
      const { key, slotLevel } = reaction.monsterSpell;
      if (reaction.ranged || SPELLS[key].resolution !== "attack" || slotLevel < SPELLS[key].level ||
        !monsterStats(attacker)?.spellcasting?.prepared.includes(key) || !(attacker.monsterSlotsUsed?.[slotLevel - 1] ?? 0)) return false;
    }
    if (kind === "uncanny-dodge") {
      const rogue = charactersById.get(target.id);
      if (rogue?.className !== "rogue" || rogue.level < 5 ||
        !canSeeCombatant(combat, target, attacker)) return false;
    }
  }
  const turn = combat?.turn;
  if (combat && turn?.monsterReeled && (!monsterStats(combat.combatants[combat.turnIndex])?.reelFeet || turn.monsterAttacks !== 4)) return false;
  if (combat && turn?.chargeFrom) {
    const attacker = combat.combatants[combat.turnIndex];
    const charge = attacker && monsterStats(attacker)?.charge;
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
    if (!attacker || !monsterStats(attacker)?.pounce || turn.bonusActionUsed ||
      !combat.combatants.some(({ id, kind }) => id === turn.pounceTargetId && kind === "pc")) return false;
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
  if (combat?.turn?.pendingAttack) {
    const { targetId, attack, spell, damage, monkStrike, offhand } = combat.turn.pendingAttack;
    const attacker = combat.combatants[combat.turnIndex];
    const target = combat.combatants.find(({ id }) => id === targetId);
    const character = attacker && charactersById.get(attacker.id);
    if (!combat.active || reaction || attacker?.kind !== "pc" || !character ||
      (!spell && !spendWeaponAttack({ ...combat.turn, pendingAttack: undefined }, character, monkStrike, offhand).ok) ||
      (spell && (monkStrike || offhand || !damage || SPELLS[spell.key].resolution !== "attack" || Boolean(SPELLS[spell.key].group))) ||
      (!damage && (!attacker.inspiration || attacker.inspiration.expiresRound <= combat.round)) || attacker.hp <= 0 ||
      !target || target.withdrawn || target.id === attacker.id || target.life?.status === "dead" ||
      (target.kind === "monster" && target.hp <= 0) || attack.total !== attack.natural + attack.modifier) return false;
  }

  return !combat || (
    uniqueIds(combat.combatants) &&
    (!combat.active || combat.combatants.every((actor) => {
      if (actor.lineage === undefined && actor.relentlessEnduranceSpent === undefined) return true;
      const character = charactersById.get(actor.id);
      return actor.kind === "pc" && character !== undefined &&
        (actor.lineage === undefined || JSON.stringify(actor.lineage) === JSON.stringify(character.lineage ?? null)) &&
        (!actor.relentlessEnduranceSpent || Boolean(character.supplies?.relentlessEnduranceSpent));
    })) &&
     combat.combatants.every(({ hp, maxHp, kind, life, rage, inspiration, id, aid, wildShape }) =>
       hp <= maxHp && (!life || (hp === 0 && kind === "pc")) &&
       (!aid || (kind === "pc" && aid.expiresRound > combat.round && (wildShape?.normalMaxHp ?? maxHp) > aid.amount &&
         (!combat.active || (wildShape?.normalMaxHp ?? maxHp) === (charactersById.get(id)?.maxHp ?? 0) + aid.amount))) &&
      (!rage || (kind === "pc" && hp > 0 && (!combat.active || charactersById.get(id)?.className === "barbarian"))) &&
      (!inspiration || kind === "pc"),
    ) &&
    combat.combatants.every(({ guidingLight }) => !guidingLight ||
      combat.combatants.some(({ id }) => id === guidingLight.sourceId)) &&
    combat.combatants.every(({ kiStuns }) => !kiStuns ||
      (new Set(kiStuns.map(({ sourceId }) => sourceId)).size === kiStuns.length &&
        kiStuns.every(({ sourceId, expiresRound }) => {
          const monk = charactersById.get(sourceId);
          return monk?.className === "monk" && monk.level >= 5 && expiresRound >= combat.round && expiresRound <= combat.round + 1 &&
            combat.combatants.some((actor) => actor.id === sourceId && actor.kind === "pc");
        }))) &&
     (!combat.active || combat.combatants.every(({ id, kind, evasion, blindsense, elusive, purityOfBody, emptyBodyExpiresRound, landsStride, feralSenses, protectionAura, survivorHealing }) => {
       if (evasion === undefined && blindsense === undefined && elusive === undefined &&
         purityOfBody === undefined && emptyBodyExpiresRound === undefined &&
          landsStride === undefined && feralSenses === undefined && protectionAura === undefined && survivorHealing === undefined) return true;
       const character = charactersById.get(id);
       if (kind !== "pc" || !character) return false;
       const features = combatClassFeatures(character);
        return (evasion === undefined || evasion === features.evasion) &&
          (survivorHealing === undefined || survivorHealing === features.survivorHealing) &&
         (blindsense === undefined || blindsense === features.blindsense) &&
         (elusive === undefined || elusive === features.elusive) &&
         (purityOfBody === undefined || purityOfBody === features.purityOfBody) &&
         (landsStride === undefined || landsStride === features.landsStride) &&
         (feralSenses === undefined || feralSenses === features.feralSenses) &&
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
      return !concentration || (actor.hp > 0 && !actor.withdrawn &&
        Boolean(concentration.energyType) === (concentration.spell === "protection_from_energy") &&
        Boolean(concentration.dancingLights) === (concentration.spell === "dancing_lights") &&
        (!concentration.dancingLights || (new Set(concentration.dancingLights).size === concentration.dancingLights.length &&
          concentration.dancingLights.every((id) => combat.layout?.zones.some((zone) => zone.id === id)))) &&
        (actor.kind === "pc" || monsterStats(actor)?.spellcasting?.prepared.includes(concentration.spell)) &&
        (concentration.spell === "heroism" ? combat.combatants.some((target) => target.id === concentration.targetId &&
          target.heroism?.some(({ concentrationId }) => concentrationId === concentration.id))
           : concentration.spell === "shield_of_faith" || concentration.spell === "protection_from_energy" || concentration.spell === "true_strike" ||
              concentration.spell === "guidance" || concentration.spell === "resistance" ||
               concentration.spell === "barkskin" || concentration.spell === "protection_from_evil_and_good" || concentration.spell === "stoneskin"
          ? combat.combatants.some(({ id }) => id === concentration.targetId)
             : SPELLS[concentration.spell].areaEffect ? concentration.targetId === actor.id &&
               combat.spellAreas?.some((area) => area.concentrationId === concentration.id)
             : concentration.spell === "hold_person" || concentration.spell === "hold_monster" || concentration.spell === "bless" ||
              concentration.spell === "bane" || concentration.spell === "ray_of_enfeeblement" ||
              concentration.spell === "hideous_laughter" ||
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

export function exportCampaign(campaign: Campaign): z.input<typeof ArchiveSchema> {
  const { joinCode: _joinCode, ...metadata } = campaign;
  return {
    version: 10,
    exportedAt: Date.now(),
    play: getCampaignPlay(campaign.id),
    campaign: metadata,
    players: getPlayers(campaign.id),
    characters: getCharacters(campaign.id),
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
    const characterIds = new Map(
      archive.characters.map((character) => [character.id, newId()]),
    );
    const combatantIds = new Map(archive.combat?.combatants.map(({ id, kind }) =>
      [id, (kind === "pc" ? characterIds.get(id) : undefined) ?? newId()],
    ));
    const concentrationIds = new Map(archive.combat?.combatants.flatMap(({ concentration }) =>
      concentration ? [[concentration.id, newId()] as const] : []));
    const turnId = newId();
    const combat = archive.combat && {
      ...archive.combat,
      travel: archive.combat.travel?.map((entry) => ({ ...entry, characterId: characterIds.get(entry.characterId)! })),
      ...(archive.combat.turn && {
        turn: {
          ...archive.combat.turn,
           id: turnId,
          ...(archive.combat.turn.proposal && { proposal: { ...archive.combat.turn.proposal, id: newId() } }),
          ...(archive.combat.turn.opportunityPassed && {
            opportunityPassed: archive.combat.turn.opportunityPassed.map((id) => combatantIds.get(id)!),
          }),
           ...(archive.combat.turn.pounceTargetId && { pounceTargetId: combatantIds.get(archive.combat.turn.pounceTargetId)! }),
           ...(archive.combat.turn.monsterFollowUpTargetId && {
             monsterFollowUpTargetId: combatantIds.get(archive.combat.turn.monsterFollowUpTargetId)!,
           }),
           ...(archive.combat.turn.monsterPreviousTargetId && {
             monsterPreviousTargetId: combatantIds.get(archive.combat.turn.monsterPreviousTargetId)!,
           }),
          ...(archive.combat.turn.pendingAttack && { pendingAttack: {
            ...archive.combat.turn.pendingAttack,
            id: newId(),
            targetId: combatantIds.get(archive.combat.turn.pendingAttack.targetId)!,
          } }),
        },
      }),
      ...(archive.combat.pendingShield && {
        pendingShield: {
          ...archive.combat.pendingShield,
          id: newId(),
          attackerId: combatantIds.get(archive.combat.pendingShield.attackerId)!,
          targetId: combatantIds.get(archive.combat.pendingShield.targetId)!,
        },
      }),
      ...(archive.combat.pendingReaction && {
        pendingReaction: archive.combat.pendingReaction.kind === "save" ? {
          ...archive.combat.pendingReaction,
          id: newId(),
          targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
        } : {
          ...archive.combat.pendingReaction,
          id: newId(),
          attackerId: combatantIds.get(archive.combat.pendingReaction.attackerId)!,
          targetId: combatantIds.get(archive.combat.pendingReaction.targetId)!,
        },
      }),
      difficultAreas: archive.combat.difficultAreas?.map((area) => ({ ...area, sourceId: combatantIds.get(area.sourceId)! })),
      spellAreas: archive.combat.spellAreas?.map((area) => ({ ...area,
        sourceId: combatantIds.get(area.sourceId) ?? area.sourceId,
        concentrationId: area.concentrationId ? concentrationIds.get(area.concentrationId)! : undefined,
      })),
      combatants: archive.combat.combatants.map((combatant) => ({
         ...combatant,
         id: combatantIds.get(combatant.id)!,
         hydra: combatant.hydra ? { ...combatant.hydra,
           damageTurnId: combatant.hydra.damageTurnId && combatant.hydra.damageTurnId === archive.combat?.turn?.id ? turnId : undefined,
         } : undefined,
        helpedBy: combatant.helpedBy?.map((id) => combatantIds.get(id)).filter((id): id is string => id !== undefined),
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
         timedEffects: combatant.timedEffects?.map((effect) => ({ ...effect, sourceId: combatantIds.get(effect.sourceId)! })),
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
          ? { ...combatant.concentration, id: concentrationIds.get(combatant.concentration.id)!, targetId: combatantIds.get(combatant.concentration.targetId)! }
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
        progress: archive.play.progress && {
          ...archive.play.progress,
          explorationSpells: archive.play.progress.explorationSpells?.map((effect) => ({ ...effect, casterId: characterIds.get(effect.casterId)! })),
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
                suggestionAudiences: decision.suggestionAudiences?.map((audience) =>
                  audience && audience.map((id) => playerIds.get(id)!)),
                answers: decision.answers.map((answer) => ({ ...answer, playerId: playerIds.get(answer.playerId)! })),
                rotation: decision.rotation && {
                  followerIds: decision.rotation.followerIds.map((id) => playerIds.get(id)!),
                  choices: decision.rotation.choices.map(remapFollower),
                },
                ...(decision.skillCheck && {
                  skillCheck: {
                    ...decision.skillCheck,
                    characterId: characterIds.get(decision.skillCheck.characterId)!,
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
    for (const character of archive.characters) {
      insertCharacter({
        ...character,
        id: characterIds.get(character.id)!,
        campaignId,
        playerId: playerIds.get(character.playerId ?? "") ?? null,
      });
    }
    for (const { sceneImage, ...message } of archive.messages) {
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
