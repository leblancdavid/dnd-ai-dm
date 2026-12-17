import { atWillInvocationSpells, bookRituals, canCastInForm, canUseExplorationMetamagic, distantExplorationTargetError,
  explorationFamiliarDeliveryError, extendedMinutes, METAMAGIC } from "@dnd/rules-engine";
import { campaignProgress, characterSupplies, isExplorationSpellActive, type CampaignPlay, type CampaignProgress, type Character,
   type ConstructionSpell, type ExplorationSpellCast, type ExplorationSpellEffect, type Metamagic } from "@dnd/shared";
import { abilityModifier, canCastAsRitual, characterSpells, hasHalflingLuck, maxSpellLevelFor, mysticArcanumStatus, protectionAuraFor, resolvePrayerOfHealing, reviveCreature, rollDie, samePartyScene, savingThrow, savingThrowModifier, spellInterruptionCheck, spellSaveDC, spendMysticArcanum, spendSpellSlot, SCENE_MAGIC_SPELLS, SPELLS, withRevivalPenalty, type RevivalDetails, type Rng, type Spell } from "@dnd/rules-engine";
import { newId } from "./db";
import { constructionError, constructionSummary, creationDuration, lockSuppression, renewSanctum, sameSanctum } from "./construction-spells";
import { resolveTravelSpell } from "./travel-spells";
import { hasGlibness, influenceError, influenceTargets, renewMagicAura } from "./influence-spells";
import { environmentCastingMinutes, environmentDuration, keepsPhysicalResult, prepareEnvironment } from "./environment-spells";
import { hasPlanarStatus, magicJarEffect, planarDuration, preparePlanar, secretChestLoss, settleSecretChests } from "./planar-spells";
import { reincarnateHero, spellAttackBonus, type startCombat } from "@dnd/rules-engine";
import { prepareRecovery } from "./recovery-spells";
import { enchantmentDuration, enchantmentError, enduringEnchantment, isSceneEnchantment } from "./scene-enchantments";
import { prepareSceneMagic, sceneMagicNeedsConfirmation, sceneMagicRecordsDc } from "./scene-magic";
import { breakJournalFocus, prepareJournalSummons } from "./summon-journal";
import { undeadSummon } from "@dnd/rules-engine";
import { explorationJumpLimits, mageArmorClass, rollExpression, spellTemporaryHpExpression } from "@dnd/rules-engine";

export function explorationTargetError(spell: Spell, input: Pick<ExplorationSpellCast, "recipients" | "messenger" | "sense" | "wardTargetId" | "thoughtFocus">) {
  if (Boolean(input.wardTargetId) !== (spell.key === "foresight" || spell.key === "mind_blank" || spell.key === "true_seeing" ||
    spell.key === "jump" || spell.key === "regenerate" || spell.key === "mage_armor")) {
    return "Supply a willing hero only for a spell that tracks a single recipient.";
  }
  if (Boolean(input.thoughtFocus) !== (spell.key === "detect_thoughts")) {
    return spell.key === "detect_thoughts" ? "Choose surface thoughts or search for thinking creatures." : "Only Detect Thoughts accepts a thought focus.";
  }
  if (Boolean(input.sense) !== (spell.key === "clairvoyance")) {
    return spell.key === "clairvoyance" ? "Choose whether the Clairvoyance sensor sees or hears." : "Only Clairvoyance chooses a sense.";
  }
  if (Boolean(input.messenger) !== (spell.key === "animal_messenger")) {
    return spell.key === "animal_messenger"
      ? "Specify a destination, recipient description, and message of up to 25 words."
      : "Only Animal Messenger accepts delivery instructions.";
  }
  const limit = (spell.ritual ?? spell.exploration)?.recipientLimit;
  const { recipients } = input;
  if (!limit) return recipients && "This spell does not accept a recipient list.";
  if (!recipients?.length || recipients.length > limit ||
    new Set(recipients.map((name) => name.trim().toLowerCase())).size !== recipients.length) {
    return `Choose up to ${limit} distinct, willing recipients for ${spell.name}.`;
  }
}

export function explorationDurationMinutes(spell: Spell, slotLevel = spell.level, details?: ConstructionSpell,
  environment?: ExplorationSpellCast["environment"],
  planar?: ExplorationSpellCast["planar"],
): number {
  if (spell.key === "mass_suggestion") return ([1, 10, 30, 366][slotLevel - 6] ?? 1) * 1440;
  const duration = enchantmentDuration(spell.key, slotLevel);
  if (duration !== undefined) return duration;
  const effect = spell.ritual ?? spell.exploration;
  return planarDuration(spell.key, slotLevel, planar) ?? environmentDuration(environment) ?? creationDuration(details) ??
    ((effect?.durationMinutes ?? 0) + (effect?.extraMinutesPerSlot ?? 0) * (slotLevel - spell.level));
}

export function recordsExplorationDc(spell: Spell): boolean {
  return sceneMagicRecordsDc(spell.key) || isSceneEnchantment(spell.key) || ["detect_thoughts", "disguise_self", "magic_circle", "hallucinatory_terrain", "silent_image", "major_image",
    "programmed_illusion", "project_image", "seeming", "suggestion", "mass_suggestion", "zone_of_truth", "dream", "magic_jar"].includes(spell.key);
}

export function permanentMajorImage(spell: Spell, slotLevel = spell.level) {
  return spell.key === "major_image" && slotLevel >= 6;
}

export function resolveExplorationCast(play: CampaignPlay, caster: Character, spell: Spell, cast: ExplorationSpellCast,
   requestedSlot?: number, rng?: Rng, party = [caster], metamagic?: Metamagic,
) {
  const exploration = spell.ritual ?? spell.exploration;
  if (caster.supplies?.permanentForm || !canCastInForm(caster, caster.supplies?.carriedWildShape, spell)) {
    return { ok: false as const, error: "Revert from the current form before casting this spell." };
  }
  const sceneRemedy = SCENE_MAGIC_SPELLS.has(spell.key);
  const atWill = !cast.ritual && atWillInvocationSpells(caster).some(({ key }) => key === spell.key);
  if (cast.familiarDelivery) {
    if ((atWill && spell.key === "mage_armor") || metamagic === "distant" || cast.familiarJump || !cast.sceneConfirmed) {
      return { ok: false as const, error: "Familiar delivery needs a confirmed touch cast and cannot be combined with Distant Spell." };
    }
    const error = explorationFamiliarDeliveryError(campaignProgress(play).spellCompanions, caster.id, spell, cast.familiarDelivery);
    if (error) return { ok: false as const, error };
  }
  if (cast.familiarJump && (spell.key !== "jump" || metamagic === "distant" || cast.ritual ||
    !cast.familiarJump.samePlane || !cast.familiarJump.touchingRecipient ||
    !Number.isInteger(cast.familiarJump.distanceFeet) || cast.familiarJump.distanceFeet < 0 || cast.familiarJump.distanceFeet > 100 ||
    !campaignProgress(play).spellCompanions?.some(familiar =>
      familiar.kind === "familiar" && familiar.casterId === caster.id && familiar.status === "present"))) {
    return { ok: false as const, error: "Jump needs your present familiar within 100 feet and in contact with the recipient." };
  }
  if ((!exploration && !sceneRemedy) || caster.hp <= 0 || caster.supplies?.contactMadness ||
    (!atWill && !characterSpells(caster).some(({ key }) => key === spell.key) &&
      !(cast.ritual && bookRituals(caster).some(({ key }) => key === spell.key)))) {
    return { ok: false as const, error: "Choose an exploration spell known by a conscious caster." };
  }
  if (cast.ritual && (!canCastAsRitual(caster, spell) || requestedSlot !== undefined)) {
    return { ok: false as const, error: "Ritual casting requires a class with Ritual Casting, and does not use a spell slot." };
  }
  if ((sceneRemedy || spell.exploration || sceneMagicNeedsConfirmation(spell.key) || spell.key === "commune" || spell.key === "divination" || spell.key === "magic_mouth" ||
    spell.key === "contact_other_plane" || spell.key === "instant_summons" || spell.key === "find_familiar") &&
    !cast.sceneConfirmed) {
    return { ok: false as const, error: "Confirm the eligible scene target and intended effect." };
  }
  const questionLimit = spell.key === "speak_with_dead" || spell.key === "contact_other_plane" ? 5
    : spell.key === "commune" ? 3 : spell.key === "divination" ? 1 : 0;
  if (questionLimit ? !cast.questions?.length || cast.questions.length > questionLimit : cast.questions !== undefined) {
    return { ok: false as const, error: questionLimit
      ? `Provide ${questionLimit === 1 ? "one question" : `up to ${questionLimit} questions`} for ${spell.name}.`
      : "This spell does not accept questions." };
  }
  if (Boolean(cast.sending) !== (spell.key === "sending")) {
    return { ok: false as const, error: "Provide a message and the recipient's plane only when casting Sending." };
  }
  if (Boolean(cast.water) !== (spell.key === "create_or_destroy_water")) {
    return { ok: false as const, error: "Choose a water effect only when casting Create or Destroy Water." };
  }
  const restoration = spell.key === "remove_curse" || spell.key === "greater_restoration";
  if (cast.reduceExhaustionId && (spell.key !== "greater_restoration" || cast.effectId || cast.cureContactMadnessId)) {
    return { ok: false as const, error: "Only Greater Restoration can reduce exhaustion, in place of another effect." };
  }
  if (metamagic && (cast.ritual || !canUseExplorationMetamagic(caster, spell, metamagic))) {
    return { ok: false as const, error: "Choose a learned Metamagic option you can afford for this exploration spell." };
  }
  const rangeError = distantExplorationTargetError(spell, metamagic, cast.distantFeet);
  if (rangeError) return { ok: false as const, error: rangeError };
  if (atWill && requestedSlot !== undefined) {
    return { ok: false as const, error: "Omit the spell slot when casting at will through an Eldritch Invocation." };
  }
  if ((spell.key === "dispel_magic" && !cast.effectId) || (cast.effectId && !restoration && spell.key !== "dispel_magic" && spell.key !== "knock")) {
    return { ok: false as const, error: "Select a journal effect only for Dispel Magic, Knock, or an applicable restoration spell." };
  }
  if (cast.wardPart && spell.key !== "dispel_magic") return { ok: false as const, error: "Only Dispel Magic chooses a ward component." };
  if (cast.cureContactMadnessId && spell.key !== "greater_restoration") {
    return { ok: false as const, error: "Only Greater Restoration can end this madness." };
  }
  if (spell.key === "greater_restoration" && !cast.componentAvailable) {
    return { ok: false as const, error: "Confirm diamond dust worth 100 gp before casting Greater Restoration." };
  }
  if (exploration?.component && !cast.componentAvailable) {
    return { ok: false as const, error: `${spell.name} requires ${exploration.component}. Confirm the component before casting.` };
  }
  if (Boolean(cast.alarm) !== (spell.key === "alarm")) {
    return { ok: false as const, error: "Specify an alarm mode only when casting Alarm." };
  }
  if (cast.loadPounds !== undefined && spell.key !== "floating_disk") {
    return { ok: false as const, error: "Only Floating Disk accepts a cargo weight." };
  }
  const targetError = explorationTargetError(spell, cast) ?? influenceError(spell.key, cast.influence);
  if (targetError) return { ok: false as const, error: targetError };
  if (spell.key === "mage_armor") {
    const recipient = party.find(hero => hero.id === cast.wardTargetId);
    if (!recipient || recipient.hp <= 0 || mageArmorClass(recipient) === undefined ||
      !samePartyScene(caster, recipient, play.session.partyScenes) || (atWill && recipient.id !== caster.id)) {
      return { ok: false as const, error: atWill ? "Armor of Shadows requires an unarmored caster and targets only yourself."
        : "Choose a willing unarmored hero in your scene for Mage Armor." };
    }
  }

  let character = caster;
  let slotLevel: number | undefined;
  if (!cast.ritual && !atWill) {
    const arcanum = mysticArcanumStatus(caster, spell);
    const level = requestedSlot ?? (caster.className === "warlock" && !arcanum ? maxSpellLevelFor("warlock", caster.level) : spell.level);
    if (level < spell.level) return { ok: false as const, error: `Choose a slot of level ${spell.level} or higher.` };
    const spent = arcanum ? spendMysticArcanum(caster, spell, level) : spendSpellSlot(caster, level);
    if (!spent.ok) return spent;
    character = spent.character;
    slotLevel = level;
  }
  if (metamagic) {
    const supplies = characterSupplies(character);
    character = { ...character, supplies: { ...supplies, revision: supplies.revision + 1,
      sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + METAMAGIC[metamagic].cost } };
  }

  const upcast = (slotLevel ?? spell.level) - spell.level;
  const invalidEnchantment = enchantmentError(cast.influence, slotLevel ?? spell.level);
  if (invalidEnchantment) return { ok: false as const, error: invalidEnchantment };
  const construction = cast.construction;
  const invalidConstruction = constructionError(spell, construction, slotLevel);
  if (invalidConstruction) return { ok: false as const, error: invalidConstruction };
  const journey = resolveTravelSpell(play, caster, spell, cast, party, rng);
  if (!journey.ok) return journey;
  let waterEffect: string | undefined;
  if (cast.water) {
    const { mode } = cast.water;
    if ("gallons" in cast.water) {
      const limit = 10 * (upcast + 1);
      if (cast.water.gallons > limit) return { ok: false as const, error: `This slot can affect up to ${limit} gallons.` };
      waterEffect = `${mode === "create" ? "Creates" : "Destroys"} ${cast.water.gallons} gallons of water in ${cast.target}.`;
    } else {
      const size = 30 + upcast * 5;
      waterEffect = `${mode === "rain" ? "Makes rain fall" : "Clears fog"} in a ${size}-foot cube at ${cast.target}.`;
    }
  }

  let unreliableReading = false;
  const counter = spell.key === "augury" ? "auguryCasts" : spell.key === "commune" ? "communeCasts"
    : spell.key === "divination" ? "divinationCasts" : undefined;
  if (counter) {
    const supplies = characterSupplies(character);
    const previous = supplies[counter] ?? 0;
    unreliableReading = previous > 0 && rollDie(100, rng) <= previous * 25;
    character = { ...character, supplies: { ...supplies, revision: supplies.revision + 1, [counter]: Math.min(5, previous + 1) } };
  }
  const auguryReading = unreliableReading && spell.key === "augury"
    ? ["weal", "woe", "weal and woe", "nothing"][rollDie(4, rng) - 1] : undefined;
  const divinationReading = unreliableReading && spell.key === "divination"
    ? ["A broken key.", "A candle burning in daylight.", "Three ripples on still water.", "A bell rings once."][rollDie(4, rng) - 1] : undefined;
  const communeSilent = unreliableReading && spell.key === "commune";
  const sendingDelivered = cast.sending && (!cast.sending.otherPlane || rollDie(100, rng) > 5);
  const current = campaignProgress(play);
  const jar = magicJarEffect(current, caster.id);
  if (jar && !jar.jarState?.host) return { ok: false as const, error: "A soul inside a Magic Jar cannot cast spells." };
  if (hasPlanarStatus(current, caster, "sequester")) return { ok: false as const, error: "A sequestered caster is in suspended animation." };
  const castingMinutes = (environmentCastingMinutes(cast.environment) ?? exploration?.castingMinutes ?? 0) + (cast.ritual ? 10 : 0);
  const activityMinutes = (current.activityMinutes ?? 0) + castingMinutes;
  const completedMinute = current.elapsedMinutes + activityMinutes;
   const baseDuration = explorationDurationMinutes(spell, slotLevel, construction, cast.environment, cast.planar);
   const durationMinutes = extendedMinutes(baseDuration, metamagic);
  const durationEnd = completedMinute + durationMinutes;
  if (!Number.isSafeInteger(durationEnd)) return { ok: false as const, error: "Campaign time limit reached." };
  const environment = prepareEnvironment(current, spell.key, cast.environment, caster.id, cast.target, completedMinute, newId, rng);
  if (!environment.ok) return environment;
  const { setup } = environment;
  const checkDc = recordsExplorationDc(spell) ? spellSaveDC(caster, spell) ?? undefined : undefined;
  const scene = prepareSceneMagic(current, character, spell.key, cast.target, cast.sceneMagic, slotLevel ?? spell.level, completedMinute, checkDc, rng);
  if (!scene.ok) return scene;
  const sceneSetup = scene.setup;
  character = sceneSetup.character;
  const summoning = prepareJournalSummons(current, spell.key, caster.id, cast.summoning, slotLevel ?? spell.level, completedMinute, newId);
  if (!summoning.ok) return summoning;
  const summon = summoning.setup;
  const permanentImage = permanentMajorImage(spell, slotLevel);
  const concentration = permanentImage ? undefined : exploration?.concentration;
  const replacesConcentration = Boolean(castingMinutes || concentration);
  const chests = settleSecretChests(current.explorationSpells, completedMinute, rng);
   let active = (chests.effects ?? []).filter((effect) => isExplorationSpellActive(effect, completedMinute))
    .flatMap((effect) => replacesConcentration && effect.casterId === caster.id && effect.concentration ? breakJournalFocus(effect) : [effect])
    .map((effect) => effect.casterId === caster.id && effect.sceneMagicState?.kind === "mislead" && effect.sceneMagicState.invisible
      ? { ...effect, sceneMagicState: { ...effect.sceneMagicState, invisible: false } } : effect);
  const planar = preparePlanar({ ...current, explorationSpells: active }, character, spell.key, cast, slotLevel ?? spell.level, completedMinute,
    spellSaveDC(caster, spell) ?? undefined, party, play.session.partyScenes, rng);
  if (!planar.ok) return planar;
   const planarSetup = planar.setup;
   active = planarSetup.damagedEffects ?? active;
  character = planarSetup.character;
  const recovery = prepareRecovery(current, character, spell.key, cast, slotLevel ?? spell.level, completedMinute, durationMinutes,
    party.map((hero) => hero.id === character.id ? character : hero), play.session.partyScenes, newId, spellAttackBonus(caster, spell), rng);
  if (!recovery.ok) return recovery;
  const recoverySetup = recovery.setup;
  const previousFalseLife = spell.key === "false_life" ? active.find(effect =>
    effect.spell === "false_life" && effect.casterId === caster.id) : undefined;
  const falseLifeRoll = spell.key === "false_life"
    ? rollExpression(spellTemporaryHpExpression(spell, slotLevel ?? spell.level)!, rng) : undefined;
  const existingTemp = falseLifeRoll ? Math.max(previousFalseLife?.falseLifeHp ?? 0, character.supplies?.fiendHp ?? 0,
    ...active.map(effect => effect.endurancePools?.find(pool => pool.heroId === caster.id)?.hp ?? 0)) : 0;
  const keepTemp = falseLifeRoll !== undefined && falseLifeRoll.total < existingTemp;
  if (falseLifeRoll && !keepTemp) {
    active = active.map(entry => !entry.endurancePools?.some(pool => pool.heroId === caster.id && pool.hp) ? entry : {
      ...entry, endurancePools: entry.endurancePools.map(pool => pool.heroId === caster.id ? { ...pool, hp: 0 } : pool),
    });
    if (character.supplies?.fiendHp) {
      const supplies = characterSupplies(character);
      character = { ...character, supplies: { ...supplies, revision: supplies.revision + 1, fiendHp: undefined } };
    }
  }
  const endurancePools = recoverySetup.effect?.endurancePools?.map(pool => ({
    ...pool, hp: active.some(entry => entry.spell === "false_life" && entry.casterId === pool.heroId &&
      (entry.falseLifeHp ?? 0) >= pool.hp) ? 0 : pool.hp,
  }));
  if (endurancePools) active = active.filter(entry => entry.spell !== "false_life" ||
    !endurancePools.some(pool => pool.heroId === entry.casterId && pool.hp > 0));
  const journalTarget = active.find(({ id }) => id === cast.effectId);
  if (cast.effectId && !journalTarget) return { ok: false as const, error: "Choose an active journal spell." };
  const restored = restoration && journalTarget;
  if (restored && ((restored.spell !== "geas" && !restored.memoryCommitted) ||
    !restored.affectedNames?.some((name) => name.toLowerCase() === cast.target.toLowerCase()) || cast.cureContactMadnessId)) {
    return { ok: false as const, error: "Choose the affected creature's Geas or completed Modify Memory." };
  }
  const lock = spell.key === "knock" ? journalTarget : undefined;
  if (lock && (lock.spell !== "arcane_lock" || (lock.areaId !== null && lock.areaId !== current.currentAreaId))) {
    return { ok: false as const, error: "Choose an Arcane Lock in this area for Knock." };
  }
  const suppressedLock = lock && lockSuppression(lock, completedMinute, 10);
  if (lock && !suppressedLock) return { ok: false as const, error: "Campaign time limit reached." };
  const dispelTarget = spell.key === "dispel_magic" ? journalTarget : undefined;
  if (dispelTarget?.spell === "magic_jar" || dispelTarget?.spell === "astral_projection") {
    return { ok: false as const, error: "Resolve the dispel and its affected traveler or vessel through the planar spell tool." };
  }
  if (dispelTarget?.sceneMagic?.spell === "imprisonment" && (slotLevel !== 9 ||
    ![dispelTarget.sceneMagic.component, "prison"].some((name) => name.toLowerCase() === cast.target.toLowerCase()))) {
    return { ok: false as const, error: "Use ninth-level Dispel Magic and target the prison or its named special component." };
  }
  if (dispelTarget?.spell === "geas" && dispelTarget.slotLevel === 9) {
    return { ok: false as const, error: "A ninth-level Geas requires Remove Curse, Greater Restoration, or Wish." };
  }
  if (dispelTarget && (keepsPhysicalResult(dispelTarget.spell) || dispelTarget.spell === "secret_chest" ||
    dispelTarget.spell === "planar_ally" || dispelTarget.spell === "heroes_feast" || dispelTarget.spell === "clone" ||
    undeadSummon(dispelTarget.spell) || dispelTarget.memoryCommitted)) {
    return { ok: false as const, error: "The casting has ended; this result cannot be dispelled." };
  }
  if (Boolean(cast.wardPart) !== (dispelTarget?.spell === "guards_and_wards") ||
    (cast.wardPart && (dispelTarget?.dispelledWardParts?.includes(cast.wardPart) ||
      (cast.wardPart === "extra effect" && (dispelTarget?.environment?.spell !== "guards_and_wards" || !dispelTarget.environment.extra))))) {
    return { ok: false as const, error: "Choose a magical component of Guards and Wards that has not already been dispelled." };
  }
  const targetLevel = dispelTarget && (dispelTarget.slotLevel ?? SPELLS[dispelTarget.spell].level);
  const glibness = ["bard", "sorcerer", "warlock", "paladin"].includes(caster.className) && hasGlibness(play, caster.id);
  const check = targetLevel ? spellInterruptionCheck(caster, slotLevel ?? spell.level, targetLevel, rng, glibness ? 15 : undefined) : undefined;
  const dispelled = dispelTarget && (check?.success ?? true);
  const dispelledPart = dispelled && cast.wardPart && dispelTarget
    ? { ...dispelTarget, dispelledWardParts: [...(dispelTarget.dispelledWardParts ?? []), cast.wardPart] } : undefined;
  const influenceResults = influenceTargets(cast.influence, checkDc, rng);
  const affectedNames = influenceResults?.filter(({ affected }) => affected).map(({ name }) => name);
  const jumper = spell.key === "jump" ? party.find(({ id }) => id === cast.wardTargetId) : undefined;
   const limits = jumper && explorationJumpLimits(jumper, 10, true);
   const jump = limits && { runningLongFeet: limits.longFeet, runningHighFeet: limits.highFeet };
  const matchesSanctum = (entry: ExplorationSpellEffect) => construction?.spell === "private_sanctum" &&
    entry.construction?.spell === "private_sanctum" && sameSanctum(
      { ...entry.construction, areaId: entry.areaId, target: entry.target },
      { ...construction, areaId: current.currentAreaId, target: cast.target },
    );
  const permanentSanctum = active.some((entry) => entry.expiresMinute === null && matchesSanctum(entry));
  const renewal = construction?.spell === "private_sanctum" && !permanentSanctum
    ? renewSanctum(current, caster.id, cast.target, completedMinute, construction) : undefined;
  if (renewal && renewal.renewals.length > 100) return { ok: false as const, error: "The journal has reached its active sanctum renewal limit." };
  const aura = cast.influence?.spell === "arcanists_magic_aura"
    ? renewMagicAura(current, caster.id, cast.target, completedMinute, cast.influence) : undefined;
  if (aura && aura.renewals.length > 100) return { ok: false as const, error: "The journal has reached its active aura renewal limit." };
  const indefinite = Boolean(exploration?.untilDispelled || renewal?.days === 365 || permanentImage || aura?.days === 30 ||
    setup.indefinite || sceneSetup.indefinite || enduringEnchantment(spell.key, slotLevel) || undeadSummon(spell.key));
  const effect: ExplorationSpellEffect | undefined = exploration && (durationMinutes || indefinite) && !permanentSanctum &&
     !aura?.priorPermanent && !planarSetup.blocked && !sceneSetup.resisted && !summon.renewedIds && !keepTemp &&
    (affectedNames === undefined || affectedNames.length > 0) ? {
     id: newId(), casterId: caster.id, spell: exploration.spell, target: spell.key === "false_life" ? caster.name : cast.target,
    areaId: exploration.anchored && (cast.influence?.spell !== "antipathy_sympathy" || cast.influence.focus.kind === "area")
      ? current.currentAreaId : null,
     concentration, expiresMinute: indefinite ? null : durationEnd, alarm: cast.alarm,
     ...(metamagic === "extended" && { extended: true }),
     ...(falseLifeRoll && { falseLifeHp: falseLifeRoll.total }),
    loadPounds: cast.loadPounds, sense: cast.sense, recipients: cast.recipients, messenger: cast.messenger,
    wardTargetId: cast.wardTargetId, thoughtFocus: cast.thoughtFocus, checkDc, construction, travel: cast.travel,
    influence: cast.influence, affectedNames,
    ...setup.effect,
    ...planarSetup.effect,
     ...recoverySetup.effect,
     ...(endurancePools && { endurancePools }),
    ...sceneSetup.effect,
    summons: summon.members,
    slotLevel: slotLevel !== undefined && slotLevel > spell.level ? slotLevel : undefined,
  } : undefined;
  const replacesPrevious = spell.key === "foresight" || spell.key === "disguise_self" || spell.key === "wind_walk" ||
    spell.key === "glibness" || spell.key === "speak_with_animals";
  const sameWard = (entry: ExplorationSpellEffect) =>
    !replacesPrevious && cast.wardTargetId && entry.spell === spell.key && entry.wardTargetId === cast.wardTargetId;
  const remaining = active.filter((entry) => !(replacesPrevious && entry.spell === spell.key && entry.casterId === caster.id) &&
     !(falseLifeRoll && !keepTemp && entry === previousFalseLife) &&
    !setup.replaces?.(entry) &&
    !planarSetup.replaces?.(entry) &&
    !recoverySetup.replaces?.(entry) &&
    !sceneSetup.replaces?.(entry) &&
    !(aura?.matches(entry) && entry.spell === spell.key && entry.expiresMinute !== null) &&
    !(sameWard(entry) && entry.expiresMinute !== null && entry.expiresMinute <= durationEnd) &&
    !(entry.casterId === caster.id && matchesSanctum(entry)));
  const alreadyWarded = remaining.some((entry) => sameWard(entry) && (entry.expiresMinute === null || entry.expiresMinute > durationEnd));
  if (effect && !alreadyWarded && remaining.length >= 100) return { ok: false as const, error: "The journal has reached its active spell limit." };
  const progress: CampaignProgress = { ...current, revision: current.revision + 1, activityMinutes,
    ...setup.progress,
    ...sceneSetup.progress,
    ...(renewal && { sanctumRenewals: renewal.renewals }),
    ...(aura && { auraRenewals: aura.renewals }),
    ...(journey.recallSanctuaries && { recallSanctuaries: journey.recallSanctuaries }),
    ...(planarSetup.scryingBlocks && { scryingBlocks: planarSetup.scryingBlocks }),
    ...(recoverySetup.companions && { spellCompanions: recoverySetup.companions }),
    ...(journey.arrivalId && {
      currentAreaId: journey.arrivalId, visitedAreaIds: [...new Set([...current.visitedAreaIds, journey.arrivalId])],
    }),
     explorationSpells: summon.renewedIds ? active.map((entry) => !entry.summons?.some(({ id }) => summon.renewedIds?.has(id)) ? entry : {
       ...entry, summons: entry.summons.map((member) => summon.renewedIds!.has(member.id)
         ? { ...member, controlledUntilMinute: completedMinute + 1440 } : member),
     }) : effect && !alreadyWarded ? [...remaining, effect]
       : dispelledPart ? active.map((entry) => entry.id === dispelledPart.id ? dispelledPart : entry)
        : dispelled || restored ? active.filter(({ id }) => id !== cast.effectId)
        : suppressedLock ? active.map((entry) => entry.id === suppressedLock.id ? suppressedLock : entry)
        : sceneSetup.replaces ? active.filter((entry) => !sceneSetup.replaces?.(entry)) : active };
  return { ok: true as const, character, progress, castingMinutes, completedMinute, slotLevel, atWill, effect: alreadyWarded ? undefined : effect,
    auguryReading, divinationReading, communeSilent, sendingDelivered, waterEffect, checkDc,
    constructionEffect: constructionSummary(cast.target, construction), sanctumDays: renewal?.days,
     journey, jump, influenceResults, auraDays: aura?.days, environmentSummary: setup.summary,
      falseLife: falseLifeRoll && { roll: falseLifeRoll, amount: keepTemp ? existingTemp : falseLifeRoll.total, kept: keepTemp },
     planarSummary: planarSetup.summary, planarDetail: planarSetup.detail, chestLosses: chests.lost.map(secretChestLoss),
     recoverySummary: recoverySetup.summary, recoveredHeroes: recoverySetup.updates,
    suppressedLock: suppressedLock && { target: suppressedLock.target, until: suppressedLock.suppressedUntilMinute },
     dispel: dispelTarget && { spell: dispelTarget.spell, ended: Boolean(dispelled), check, wardPart: cast.wardPart },
     restoredEnchantment: restored ? restored.spell : undefined, sceneMagicOutcome: sceneSetup.outcome, summonSummary: summon.summary };
}

export function resolveExplorationConcentration(progress: CampaignProgress, caster: Character, damage: number, rng?: Rng, before = caster) {
  const active = progress.explorationSpells;
  const effect = active?.find(({ concentration, casterId }) => concentration && casterId === caster.id);
  if (!active || !effect || damage <= 0) return;
  const save = caster.hp > 0 ? savingThrow({
     modifier: savingThrowModifier(caster, "con", { wildShape: before.supplies?.carriedWildShape }) + (protectionAuraFor(caster)?.bonus ?? 0),
    dc: Math.max(10, Math.floor(damage / 2)), rng, lucky: hasHalflingLuck(caster.lineage),
  }) : null;
  const ended = !save?.success;
  const name = SPELLS[effect.spell].name;
  const summary = save
    ? `${caster.name} rolls CON ${save.total} vs DC ${save.dc} and ${ended ? "loses" : "keeps"} concentration on ${name}.`
    : `${caster.name} loses concentration on ${name}.`;
  return {
    result: { spell: effect.spell, save, ended, summary },
    progress: ended ? { ...progress, explorationSpells: active.flatMap((entry) => entry.id === effect.id ? breakJournalFocus(entry) : [entry]) } : progress,
  };
}

export function resolveExplorationPrayer(play: CampaignPlay, caster: Character, recipients: Character[], slotLevel: number, rng?: Rng) {
  if (caster.hp <= 0 || !characterSpells(caster).some(({ key }) => key === "prayer_of_healing")) {
    return { ok: false as const, error: "A conscious cleric must prepare Prayer of Healing." };
  }
  if (slotLevel < 2 || recipients.some((hero) => !samePartyScene(caster, hero, play.session.partyScenes))) {
    return { ok: false as const, error: "Use a slot of level 2 or higher and choose heroes in your current scene." };
  }
  const spent = spendSpellSlot(caster, slotLevel);
  if (!spent.ok) return spent;
  const healed = resolvePrayerOfHealing(spent.character, recipients.map((hero) => hero.id === caster.id ? spent.character : hero), slotLevel, rng);
  if (!healed.ok) return healed;
  const progress = campaignProgress(play);
  const activityMinutes = (progress.activityMinutes ?? 0) + 10;
  const now = progress.elapsedMinutes + activityMinutes;
  if (!Number.isSafeInteger(now)) return { ok: false as const, error: "Campaign time limit reached." };
  return { ...healed, progress: { ...progress, revision: progress.revision + 1, activityMinutes,
     explorationSpells: progress.explorationSpells?.filter((effect) => isExplorationSpellActive(effect, now))
       .flatMap((effect) => effect.concentration && effect.casterId === caster.id ? breakJournalFocus(effect) : [effect]) } };
}

export function resolveThoughtProbe(play: CampaignPlay, caster: Character, effectId: string, wisdomSaveModifier: number, rng?: Rng) {
  const progress = campaignProgress(play);
  const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const effect = progress.explorationSpells?.find(({ id, spell, casterId, expiresMinute, thoughtFocus }) =>
    id === effectId && spell === "detect_thoughts" && casterId === caster.id && expiresMinute !== null && expiresMinute > now && thoughtFocus === "surface");
  if (!effect?.checkDc || caster.hp <= 0) return { ok: false as const, error: "Choose your active Detect Thoughts focused on a creature." };
  const save = savingThrow({ dc: effect.checkDc, modifier: wisdomSaveModifier, rng });
  const updated = save.success ? { ...progress, revision: progress.revision + 1,
    explorationSpells: progress.explorationSpells?.filter(({ id }) => id !== effectId) } : progress;
  return { ok: true as const, save, progress: updated, target: effect.target };
}

export function encounterHeroWards(play: CampaignPlay) {
  const progress = campaignProgress(play);
  const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  type Ward = NonNullable<Parameters<typeof startCombat>[0]["heroWards"]>[number];
  return (progress.explorationSpells ?? []).flatMap<Ward>(({ id, casterId, wardTargetId, spell, expiresMinute, recovery,
    falseLifeHp, wardElapsedRounds }) => {
    if (expiresMinute === null || expiresMinute <= now) return [];
     const rounds = (expiresMinute - now) * 10 - (wardElapsedRounds ?? 0);
     if (spell === "false_life" && falseLifeHp) return [{ heroId: casterId, spell, rounds, journalWardId: id, amount: falseLifeHp }];
    if (recovery?.spell === "heroes_feast") return recovery.heroIds.map((heroId) => ({ heroId, spell: "heroes_feast" as const, rounds }));
     if (wardTargetId && (spell === "foresight" || spell === "mind_blank" || spell === "true_seeing" || spell === "regenerate" || spell === "mage_armor")) {
      return [{ heroId: wardTargetId, spell, rounds }];
    }
    return [];
  });
}

export function resolveExplorationRevival(
  play: CampaignPlay, caster: Character, patient: Character, spell: Spell, slotLevel: number, details: RevivalDetails,
) {
  if (!spell.revival || caster.hp <= 0 || !characterSpells(caster).some(({ key }) => key === spell.key)) {
    return { ok: false as const, error: "A conscious caster must have this revival spell prepared." };
  }
  if (slotLevel < spell.level || !samePartyScene(caster, patient, play.session.partyScenes)) {
    return { ok: false as const, error: "Choose a sufficient slot and a dead hero in this scene." };
  }
  if (Boolean(details.newLineage) !== (spell.key === "reincarnate")) {
    return { ok: false as const, error: "Choose a supported new lineage only for Reincarnate." };
  }
  const revived = reviveCreature(patient, spell, details);
  if (!revived.ok) return revived;
  const spent = spendSpellSlot(caster, slotLevel);
  if (!spent.ok) return spent;
  const progress = campaignProgress(play);
  const castingMinutes = spell.revival.castingMinutes;
  const activityMinutes = (progress.activityMinutes ?? 0) + castingMinutes;
  const now = progress.elapsedMinutes + activityMinutes;
  if (!Number.isSafeInteger(now)) return { ok: false as const, error: "Campaign time limit reached." };
  return { ok: true as const, character: spent.character,
     patient: details.newLineage ? reincarnateHero(revived.target, details.newLineage)
       : spell.revival.penalty ? withRevivalPenalty(revived.target) : revived.target, castingMinutes,
    progress: { ...progress, revision: progress.revision + 1, activityMinutes,
       explorationSpells: progress.explorationSpells?.filter((effect) => isExplorationSpellActive(effect, now) &&
        !(castingMinutes && effect.concentration && effect.casterId === caster.id)) } };
}
