import { campaignProgress, characterSupplies, type Campaign, type CampaignDifficulty, type Character, type CombatState, type Player } from "@dnd/shared";
import { clearContactMadness, combatOutcome, damageHero, reconcileSpellConditions, relieveHeroExhaustion, samePartyScene, savingThrowModifier, syncHeroVitality, updateGrapples } from "@dnd/rules-engine";
import { carryGhostPossessionImmunities, getCampaignPlay, getCharacterById, getCharacters, getCombat, inTransaction, saveCampaignPlay, saveCombat as dbSaveCombat, touchCampaign, updateCampaignSummary, updateCharacter } from "./db";
import { encounterHeroWards, resolveExplorationCast, resolveExplorationConcentration, resolveExplorationPrayer, resolveExplorationRevival, resolveThoughtProbe } from "./exploration-spells";
import { syncExplorationWards } from "./exploration-wards";
import { applyProgressCommand } from "./campaign-progress";
import { activateSceneWard } from "./construction-spells";
import { activateTravelEffect, isWindWalkCloud, passWithoutTraceBonus } from "./travel-spells";
import { hasGlibness, resolveInfluenceAction } from "./influence-spells";
import { resolveEnvironmentAction } from "./environment-spells";
import { resolveSceneMagicAction } from "./scene-magic";
import { resolveSummonJournal, syncSummonJournal } from "./summon-journal";
import { carryInspiration, carryWildShape, deployFamiliars, deployJournalSummons, expireExplorationWildShape,
  explorationFamiliarDeliveryError, inspirationAtMinute, inspirationDie, settleStoppedTime, spendClassUse } from "@dnd/rules-engine";
import { magicJarEffect, resolvePlanarAction } from "./planar-spells";
import { abilityModifier, antimagicAt, applyTimedEffect, CLASS_PRESETS, grantTemporaryHp, healHero, pendingCombatReaction,
  rollExpression, SPELLS, spellcastingModifier, spellHealingRoll, spellTemporaryHpExpression } from "@dnd/rules-engine";
import { activeEnhancement, consumeEndurance, resolveRecoveryAction } from "./recovery-spells";
import type { ToolContext } from "./tools";

export function createToolContext(
  campaign: Campaign,
  players: Player[],
  party: Character[],
  actor: Player,
  actingCharacterId: string | null,
  difficulty?: CampaignDifficulty,
  onVictory?: (combat: CombatState) => void,
  initialCombat?: CombatState,
): ToolContext {
  let currentCampaign = { ...campaign };
  let currentParty = party.map((character) => ({ ...character }));
  let currentCombat = initialCombat ?? getCombat(campaign.id);

  const syncPartyFromCombat = (combat: CombatState | null) => {
    if (!combat) return;
    for (const combatant of combat.combatants) {
      if (combatant.kind !== "pc") continue;
      const index = currentParty.findIndex((character) => character.id === combatant.id);
      const existing = currentParty[index];
      if (existing) {
        const updated = syncHeroVitality(existing, combatant);
        if (updated === existing) continue;
        currentParty[index] = updated;
        updateCharacter(updated);
      }
    }
  };

  return {
    difficulty,
    players,
    actor,
    get campaign() {
      return currentCampaign;
    },
    get party() {
      return currentParty;
    },
    get actingCharacter() {
      return currentParty.find((character) => character.id === actingCharacterId) ?? null;
    },
    get combat() {
      return currentCombat;
    },
    heroWards: () => encounterHeroWards(getCampaignPlay(campaign.id)),
    campaignMinute() {
      const progress = campaignProgress(getCampaignPlay(campaign.id));
      return progress.elapsedMinutes + (progress.activityMinutes ?? 0);
    },
    ghostPossessionImmunities() {
      return campaignProgress(getCampaignPlay(campaign.id)).ghostPossessionImmunities;
    },
    grantExplorationInspiration(bardId, targetId) {
      return inTransaction(() => {
        const bard = getCharacterById(bardId);
        const target = getCharacterById(targetId);
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
        const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
        if (getCombat(campaign.id)?.active || bard?.campaignId !== campaign.id || bard.supplies?.contactMadness ||
          bard.supplies?.carriedWildShape || bard.supplies?.permanentForm || target?.campaignId !== campaign.id ||
          target.id === bard.id || target.hp <= 0 || !samePartyScene(bard, target, play.session.partyScenes) ||
          inspirationAtMinute(target, minute)) {
          return { ok: false as const, error: "Choose another conscious ally in the bard’s scene who has no Bardic Inspiration die." };
        }
        const spent = spendClassUse(bard, "inspiration");
        if (!spent) return { ok: false as const, error: "The bard cannot spend a Bardic Inspiration use." };
        const sides = inspirationDie(bard.level);
        const supplies = characterSupplies(target);
        const inspired = { ...target, supplies: { ...supplies, revision: supplies.revision + 1,
          carriedInspiration: { sides, rounds: 100, minute } } };
        updateCharacter(spent);
        updateCharacter(inspired);
        currentParty = currentParty.map(hero => hero.id === spent.id ? spent : hero.id === inspired.id ? inspired : hero);
        touchCampaign(campaign.id);
        return { ok: true as const, sides };
      });
    },
    hasExplorationJump(heroId) {
      const progress = campaignProgress(getCampaignPlay(campaign.id));
      const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
      return progress.explorationSpells?.some(effect => effect.spell === "jump" && effect.wardTargetId === heroId &&
        effect.expiresMinute !== null && effect.expiresMinute > now) ?? false;
    },
    finishLongRest(heroes) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const advance = applyProgressCommand(play, { kind: "advance-time", revision: campaignProgress(play).revision, minutes: 480 }, []);
        if (!advance.ok) return advance.error;
        for (const hero of heroes) updateCharacter(hero);
        // Clock advancement can expire Heroes' Feast or apply Regenerate to any party member.
        saveCampaignPlay(campaign.id, { ...play, progress: advance.progress });
        currentParty = currentParty.map((hero) => getCharacterById(hero.id) ?? hero);
        touchCampaign(campaign.id);
        return undefined;
      });
    },
    unavailableForInitiative: (heroId) => Boolean(magicJarEffect(campaignProgress(getCampaignPlay(campaign.id)), heroId)),
    deploySummons(combat) {
      const progress = campaignProgress(getCampaignPlay(campaign.id));
      const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
      const summoned = deployJournalSummons(combat, progress.explorationSpells ?? [], minute);
      return deployFamiliars(summoned, progress.spellCompanions ?? [], undefined, minute);
    },
    enhancement: (hero, ability) => activeEnhancement(campaignProgress(getCampaignPlay(campaign.id)), hero, ability),
    absorbEndurance(hero, damage) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const result = consumeEndurance(current, hero.id, damage);
        if (result.absorbed) saveCampaignPlay(campaign.id, { ...play, progress: { ...result.progress, revision: current.revision + 1 } });
        return result.absorbed;
      });
    },
    recoveryAction(action, caster, rng) {
      return inTransaction(() => {
        if (getCombat(campaign.id)?.active) return { ok: false as const, error: "Resolve this journal action during exploration." };
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const live = caster && getCharacterById(caster.id);
        const result = resolveRecoveryAction(current, action, getCharacters(campaign.id), {
          casterId: live?.campaignId === campaign.id && live.hp > 0 && !live.supplies?.contactMadness ? live.id : undefined, rng,
        });
        if (!result.ok) return result;
        if ("character" in result && result.character) {
          updateCharacter(result.character);
          currentParty = currentParty.map((hero) => hero.id === result.character!.id ? result.character! : hero);
        }
        if (result.progress !== current) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    stealthWardBonus: (hero) => passWithoutTraceBonus(getCampaignPlay(campaign.id), hero, currentParty),
    glibness: (hero) => hasGlibness(getCampaignPlay(campaign.id), hero.id),
    influenceAction(action, caster, rng) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const live = caster && getCharacterById(caster.id);
        const result = resolveInfluenceAction(current, action,
          live?.campaignId === campaign.id && live.hp > 0 && !live.supplies?.contactMadness ? live.id : undefined, rng);
        if (result.ok && result.progress !== current) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    sceneMagicAction(action, caster, rng) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const live = caster && getCharacterById(caster.id);
        const result = resolveSceneMagicAction(current, action, live?.campaignId === campaign.id ? live : undefined, rng);
        if (result.ok && result.progress !== current) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    summonJournalAction(action, caster) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const live = caster && getCharacterById(caster.id);
        const result = resolveSummonJournal(campaignProgress(play), action, live?.campaignId === campaign.id ? live : undefined);
        if (result.ok) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    environmentAction(action, caster, rng) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const target = current.explorationSpells?.find(({ id }) => id === action.effectId);
        const live = caster && getCharacterById(caster.id);
        const result = resolveEnvironmentAction(current, action, {
          casterId: live && live.campaignId === campaign.id && live.hp > 0 ? live.id : undefined,
          wardCasterName: target && getCharacterById(target.casterId)?.name, rng,
        });
        if (result.ok && result.progress !== current) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    planarAction(action, caster, rng) {
      return inTransaction(() => {
        const combat = getCombat(campaign.id);
        if (combat?.active && action.kind !== "release-contingency") {
          return { ok: false as const, error: "Use planar journal effects during exploration." };
        }
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const effect = current.explorationSpells?.find(({ id }) => id === action.effectId);
        if (action.kind === "deliver-dream") {
          const id = effect?.planar?.spell === "dream" ? effect.planar.targetHeroId : undefined;
          const target = id && getCharacterById(id);
          if (target && target.campaignId === campaign.id) action = { ...action, wisdomSaveModifier: savingThrowModifier(target, "wis") };
        }
        const subject = effect && getCharacterById(effect.casterId);
        if (action.kind === "leave-possessed-body" && subject && action.hostDied) {
          action = { ...action, charismaSaveModifier: savingThrowModifier(subject, "cha") };
        }
        const live = caster && getCharacterById(caster.id);
        const casterId = live && live.campaignId === campaign.id && live.hp > 0 && !live.supplies?.contactMadness ? live.id : undefined;
        const result = resolvePlanarAction(current, action, casterId, rng);
        if (!result.ok) return result;
        let progress = result.progress;
        if (action.kind === "release-contingency" && action.reason === "trigger" && effect?.planar?.spell === "contingency" && subject) {
          const spell = SPELLS[effect.planar.companion];
          const actor = combat?.active ? combat.combatants.find(({ id, withdrawn }) => id === subject.id && !withdrawn) : undefined;
          if (combat?.active && (!actor || pendingCombatReaction(combat) || combat.turn?.pendingAttack || antimagicAt(combat, actor.zoneId))) {
            return { ok: false as const, error: "Wait for the caster to be outside antimagic in the encounter, with no pending roll." };
          }
          if (spell.key === "cure_wounds") {
            const roll = spellHealingRoll(spell, effect.planar.slotLevel, spellcastingModifier(subject, spell) ?? 0, rng)!;
            if (actor && combat) {
              currentCombat = { ...combat, combatants: combat.combatants.map((entry) => entry.id === actor.id ? healHero(actor, roll.total) : entry) };
              dbSaveCombat(campaign.id, currentCombat);
              syncPartyFromCombat(currentCombat);
            } else {
              const healed = healHero(subject, roll.total);
              updateCharacter(healed);
              currentParty = currentParty.map((entry) => entry.id === healed.id ? healed : entry);
            }
          } else {
            if (!actor || !combat) return { ok: false as const, error: "Use this companion spell in a tracked encounter." };
            const rounds = combat.round;
            const dex = abilityModifier(subject.abilities.dex);
            let affected = actor;
            if (spell.key === "false_life") {
              const roll = rollExpression(spellTemporaryHpExpression(spell, effect.planar.slotLevel)!, rng);
              affected = grantTemporaryHp(actor, { amount: roll.total, expiresRound: rounds + spell.temporaryHp!.rounds });
            } else if (spell.key === "mirror_image") {
              affected = { ...actor, mirrorImage: { duplicates: 3, armorClass: 10 + dex, expiresRound: rounds + 10 } };
            } else if (spell.key === "mage_armor") {
              const equipment = subject.supplies?.equipment;
              if (!actor.wildShape && !equipment?.armor && (equipment?.startingKit || CLASS_PRESETS[subject.className].armor.base <= 10)) {
                affected = applyTimedEffect(actor, "mage_armor", actor.id, rounds + 4800, undefined, 13 + dex + (equipment?.shield ? 2 : 0));
              }
            }
            currentCombat = { ...combat, combatants: combat.combatants.map((entry) => entry.id === actor.id ? affected : entry) };
            dbSaveCombat(campaign.id, currentCombat);
          }
        }
        if ("deathId" in result && result.deathId) {
          const hero = getCharacterById(result.deathId);
          if (!hero || hero.campaignId !== campaign.id) return { ok: false as const, error: "Choose a traveler from this campaign." };
           const dead = expireExplorationWildShape({ ...hero, hp: 0, life: { status: "dead" } },
             progress.elapsedMinutes + (progress.activityMinutes ?? 0));
          updateCharacter(dead);
          currentParty = currentParty.map((entry) => entry.id === dead.id ? dead : entry);
        }
        if ("damage" in result && result.damage?.amount) {
          const { heroId, amount } = result.damage;
          const hero = getCharacterById(heroId);
          if (!hero || hero.campaignId !== campaign.id) return { ok: false as const, error: "Choose a traveler from this campaign." };
           const protection = hero.hp > 0 ? consumeEndurance(progress, heroId, amount) : { progress, absorbed: 0 };
           progress = protection.progress;
           const wounded = damageHero(hero, amount - protection.absorbed);
          updateCharacter(wounded);
          currentParty = currentParty.map((entry) => entry.id === heroId ? wounded : entry);
           progress = resolveExplorationConcentration(progress, wounded, amount, rng, hero)?.progress ?? progress;
        }
        if (progress !== current) saveCampaignPlay(campaign.id, { ...play, progress });
        return { ...result, progress };
      });
    },
    activeNightmares() {
      return (campaignProgress(getCampaignPlay(campaign.id)).explorationSpells ?? []).flatMap(({ id, planar, dreamStatus }) =>
        planar?.spell === "dream" && planar.targetHeroId && dreamStatus === "nightmare" ? [{ id, heroId: planar.targetHeroId }] : []);
    },
    activateTravelEffect(caster, action) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
        const live = getCharacterById(caster.id);
        const effect = progress.explorationSpells?.find(({ id }) => id === action.effectId);
        if (getCombat(campaign.id)?.active || live?.campaignId !== campaign.id || live.hp <= 0 || !effect ||
          (action.kind === "tree-stride-step" && effect.casterId !== live.id) ||
          (action.kind === "wind-walk-form" && action.heroIds.some((id) => {
            const hero = getCharacterById(id);
            return hero?.campaignId !== campaign.id || hero.hp <= 0 || !samePartyScene(live, hero, play.session.partyScenes);
          }))) return { ok: false as const, error: "Choose an active travel effect and its eligible heroes during exploration." };
        const result = activateTravelEffect(progress, { ...action, revision: progress.revision });
        if (result.ok) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    activateSceneWard(action) {
      return inTransaction(() => {
        if (getCombat(campaign.id)?.active) return { ok: false as const, error: "Resolve a journal ward during exploration." };
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
        const result = activateSceneWard(progress, { ...action, revision: progress.revision });
        if (result.ok) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    moveArcaneEye(caster, movement) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
        if (live?.campaignId !== campaign.id || live.hp <= 0 || getCombat(campaign.id)?.active ||
          !progress.explorationSpells?.some(({ id, casterId }) => id === movement.effectId && casterId === live.id)) {
          return { ok: false as const, error: "Choose the caster's own active Arcane Eye during exploration." };
        }
        const result = applyProgressCommand(play, { ...movement, kind: "move-arcane-eye", revision: progress.revision }, [live]);
        if (result.ok) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    probeThoughts(caster, effectId, wisdomSaveModifier, rng) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        if (live?.campaignId !== campaign.id || live.hp <= 0 || getCombat(campaign.id)?.active) {
          return { ok: false as const, error: "The caster must be in exploration in this campaign." };
        }
        const play = getCampaignPlay(campaign.id);
        const result = resolveThoughtProbe(play, live, effectId, wisdomSaveModifier, rng);
        if (result.ok && result.save.success) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
    },
    validateExplorationFamiliar(caster, spell, delivery) {
      const progress = campaignProgress(getCampaignPlay(campaign.id));
      return explorationFamiliarDeliveryError(progress.spellCompanions, caster.id, spell, delivery);
    },
    castExplorationSpell(caster, spell, cast, slotLevel, rng, metamagic) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        if (!live || live.campaignId !== campaign.id || getCombat(campaign.id)?.active) {
          return { ok: false as const, error: "The caster must be in exploration in this campaign." };
        }
        const play = getCampaignPlay(campaign.id);
        const patientId = cast.reduceExhaustionId ?? cast.cureContactMadnessId;
        const patient = patientId ? getCharacterById(patientId) : undefined;
        if (cast.reduceExhaustionId && (!patient?.supplies?.exhaustion || patient.campaignId !== campaign.id ||
          patient.life?.status === "dead" || !samePartyScene(live, patient, play.session.partyScenes))) {
          return { ok: false as const, error: "Choose a living, exhausted hero in the caster's scene." };
        }
        if (cast.cureContactMadnessId && (!patient?.supplies?.contactMadness || patient.campaignId !== campaign.id || patient.hp <= 0 ||
          !samePartyScene(live, patient, play.session.partyScenes))) {
          return { ok: false as const, error: "Choose a living hero affected by Contact Other Plane in the caster's scene." };
        }
        if (patient) cast = { ...cast, target: patient.name };
        if (cast.planar?.spell === "dream" && cast.planar.targetHeroId) {
          const target = getCharacterById(cast.planar.targetHeroId);
          if (target?.campaignId !== campaign.id) return { ok: false as const, error: "Choose a target from this campaign." };
          cast = { ...cast, target: target.name };
        }
        if (cast.wardTargetId) {
          const recipient = getCharacterById(cast.wardTargetId);
          if (!recipient || recipient.campaignId !== campaign.id || (recipient.hp <= 0 &&
            (spell.key !== "regenerate" || recipient.life?.status === "dead")) ||
            !samePartyScene(live, recipient, play.session.partyScenes)) {
            return { ok: false as const, error: "Choose a living, willing hero in this scene." };
          }
          cast = { ...cast, target: recipient.name };
        }
        if (isWindWalkCloud(play, live.id)) {
          return { ok: false as const, error: "Revert to normal form before casting a spell in Wind Walk." };
        }
        const party = getCharacters(campaign.id);
        const result = resolveExplorationCast(play, live, spell, cast, slotLevel, rng, party, metamagic);
        if (!result.ok) return result;
        const changed = new Map([[live.id, result.character]]);
        for (const hero of result.recoveredHeroes ?? []) changed.set(hero.id, hero);
        if (patient) {
          const recipient = changed.get(patient.id) ?? patient;
          changed.set(patient.id, cast.reduceExhaustionId ? relieveHeroExhaustion(recipient) : clearContactMadness(recipient));
        }
        let progress = result.progress;
        const transfer = result.journey.travelResult;
        if (transfer?.teleport?.damageRolls.length) {
          for (const hero of party.filter(({ id }) => transfer.travels.includes(id))) {
            let wounded = changed.get(hero.id) ?? hero;
            for (const { total } of transfer.teleport.damageRolls) {
               const protection = wounded.hp > 0 ? consumeEndurance(progress, wounded.id, total) : { progress, absorbed: 0 };
               progress = protection.progress;
               wounded = damageHero(wounded, total - protection.absorbed);
              progress = resolveExplorationConcentration(progress, wounded, total, rng)?.progress ?? progress;
            }
            changed.set(hero.id, wounded);
          }
        }
        for (const hero of changed.values()) if (hero !== live) updateCharacter(hero);
        saveCampaignPlay(campaign.id, { ...play, progress });
        currentParty = currentParty.map((hero) => result.castingMinutes > 0 ? getCharacterById(hero.id) ?? hero : changed.get(hero.id) ?? hero);
        return { ...result, character: changed.get(live.id)!, progress };
      });
    },
    castExplorationPrayer(caster, targetIds, slotLevel, rng) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        const targets = targetIds.map(getCharacterById);
        if (!live || live.campaignId !== campaign.id || getCombat(campaign.id)?.active ||
          !targets.every((target): target is Character => target?.campaignId === campaign.id)) {
          return { ok: false as const, error: "Choose heroes in this campaign during exploration." };
        }
        const play = getCampaignPlay(campaign.id);
        const cast = resolveExplorationPrayer(play, live, targets, slotLevel, rng);
        if (!cast.ok) return cast;
        const changed = [cast.character, ...cast.recipients];
        for (const hero of changed) updateCharacter(hero);
        saveCampaignPlay(campaign.id, { ...play, progress: cast.progress });
        currentParty = currentParty.map((hero) => changed.find(({ id }) => id === hero.id) ?? hero);
        return cast;
      });
    },
    castExplorationRevival(caster, targetId, spell, slotLevel, details) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        const patient = getCharacterById(targetId);
        if (live?.campaignId !== campaign.id || patient?.campaignId !== campaign.id || getCombat(campaign.id)?.active) {
          return { ok: false as const, error: "Choose heroes in this campaign during exploration." };
        }
        const play = getCampaignPlay(campaign.id);
        const cast = resolveExplorationRevival(play, live, patient, spell, slotLevel, details);
        if (!cast.ok) return cast;
        updateCharacter(cast.character);
        updateCharacter(cast.patient);
        saveCampaignPlay(campaign.id, { ...play, progress: cast.progress });
        currentParty = currentParty.map((hero) => hero.id === live.id ? cast.character : hero.id === patient.id ? cast.patient : hero);
        return cast;
      });
    },
     saveExplorationDamage(wounded, damage, before) {
      const result = inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
         const concentration = resolveExplorationConcentration(progress, wounded, damage, undefined, before);
        if (concentration?.result.ended) {
          saveCampaignPlay(campaign.id, { ...play, progress: { ...concentration.progress, revision: progress.revision + 1 } });
        }
        updateCharacter(wounded);
        return concentration?.result;
      });
      currentParty = currentParty.map((hero) => hero.id === wounded.id ? wounded : hero);
      return result;
    },
    saveCombat(combat, initiativeRecoveries = []) {
      if (combat) combat = settleStoppedTime(currentCombat, updateGrapples(reconcileSpellConditions(combat)));
      else if (currentCombat?.active && currentCombat.combatants.some(({ aid }) => aid)) {
        syncPartyFromCombat(reconcileSpellConditions({ ...currentCombat, active: false }));
      }
      if (onVictory && currentCombat?.active && combat && !pendingCombatReaction(combat) && combatOutcome(combat) === "victory") {
        onVictory(combat);
        currentParty = currentParty.map(hero => getCharacterById(hero.id) ?? hero);
        currentCombat = null;
        return;
      }
      const writeCombat = () => {
        if (combat?.active) {
          const original = getCampaignPlay(campaign.id);
           const play = syncExplorationWards(syncSummonJournal(original, combat), combat);
          const progress = campaignProgress(play);
          const participants = new Set(combat.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id));
          const active = progress.explorationSpells?.filter((effect) => {
             if (!currentCombat?.active) return effect.summons || !effect.concentration || !participants.has(effect.casterId);
            if (!effect.wardTargetId) return true;
            const hadWard = currentCombat.combatants.find(({ id }) => id === effect.wardTargetId)
              ?.timedEffects?.some(({ spell }) => spell === effect.spell);
            return !hadWard || Boolean(combat?.combatants.find(({ id }) => id === effect.wardTargetId)
              ?.timedEffects?.some(({ spell }) => spell === effect.spell));
          });
          if (active?.length !== progress.explorationSpells?.length) {
            saveCampaignPlay(campaign.id, { ...play, progress: { ...progress, revision: progress.revision + 1, explorationSpells: active } });
          } else if (original !== play) saveCampaignPlay(campaign.id, play);
        } else if (combat || currentCombat?.active) {
          const original = getCampaignPlay(campaign.id);
          const closing = combat ?? reconcileSpellConditions({ ...currentCombat!, active: false });
           const synced = syncExplorationWards(syncSummonJournal(original, closing), closing);
           const play = currentCombat?.active ? carryGhostPossessionImmunities(synced, closing) : synced;
          if (play !== original) saveCampaignPlay(campaign.id, play);
        }
        syncPartyFromCombat(combat);
        if (currentCombat?.active && !combat?.active) {
          const closing = combat ?? currentCombat;
          const progress = campaignProgress(getCampaignPlay(campaign.id));
          currentParty = currentParty.map(hero => {
             const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
             const updated = carryWildShape(carryInspiration(hero, closing, minute), closing, minute);
            if (updated !== hero) updateCharacter(updated);
            return updated;
          });
        }
        dbSaveCombat(currentCampaign.id, combat);
      };
      if (initiativeRecoveries.length) {
        const previousParty = currentParty;
        const recovered = new Map(initiativeRecoveries.map((character) => [character.id, character]));
        currentParty = previousParty.map((character) => recovered.get(character.id) ?? character);
        try {
          inTransaction(() => {
            for (const character of initiativeRecoveries) updateCharacter(character);
            writeCombat();
          });
        } catch (error) {
          currentParty = previousParty;
          throw error;
        }
      } else if (currentCombat?.active && !combat?.active) {
        inTransaction(writeCombat);
      } else {
        writeCombat();
      }
      currentCombat = combat;
    },
    saveCharacter(next) {
      const index = currentParty.findIndex((character) => character.id === next.id);
      if (index >= 0) currentParty[index] = next;
      else currentParty.push(next);
      updateCharacter(next);
    },
    appendSummary(fact) {
      const next = appendFact(currentCampaign.summary, fact);
      currentCampaign = { ...currentCampaign, summary: next, updatedAt: new Date().toISOString() };
      updateCampaignSummary(currentCampaign.id, next);
      touchCampaign(currentCampaign.id);
    },
  };
}

function appendFact(summary: string, fact: string): string {
  const line = `- ${fact.trim()}`;
  const next = summary.trim() ? `${summary.trim()}\n${line}` : line;
  return next.slice(-6000);
}
