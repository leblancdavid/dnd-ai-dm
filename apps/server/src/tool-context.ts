import { campaignProgress, type Campaign, type CampaignDifficulty, type Character, type CombatState, type Player } from "@dnd/shared";
import { combatOutcome, damageHero, reconcileSpellConditions, samePartyScene, syncHeroVitality, updateGrapples } from "@dnd/rules-engine";
import { getCampaignPlay, getCharacterById, getCharacters, getCombat, inTransaction, saveCampaignPlay, saveCombat as dbSaveCombat, touchCampaign, updateCampaignSummary, updateCharacter } from "./db";
import { encounterHeroWards, resolveExplorationCast, resolveExplorationConcentration, resolveExplorationPrayer, resolveExplorationRevival, resolveThoughtProbe } from "./exploration-spells";
import { applyProgressCommand } from "./campaign-progress";
import { activateSceneWard } from "./construction-spells";
import { activateTravelEffect, isWindWalkCloud, passWithoutTraceBonus } from "./travel-spells";
import { hasGlibness, resolveInfluenceAction } from "./influence-spells";
import type { ToolContext } from "./tools";

export function createToolContext(
  campaign: Campaign,
  players: Player[],
  party: Character[],
  actor: Player,
  actingCharacterId: string | null,
  difficulty?: CampaignDifficulty,
  onVictory?: (combat: CombatState) => void,
): ToolContext {
  let currentCampaign = { ...campaign };
  let currentParty = party.map((character) => ({ ...character }));
  let currentCombat = getCombat(campaign.id);

  const syncPartyFromCombat = (combat: CombatState | null, persist = true) => {
    if (!combat) return;
    for (const combatant of combat.combatants) {
      if (combatant.kind !== "pc") continue;
      const index = currentParty.findIndex((character) => character.id === combatant.id);
      const existing = currentParty[index];
      if (existing) {
        const updated = syncHeroVitality(existing, combatant);
        if (updated === existing) continue;
        currentParty[index] = updated;
        if (persist) updateCharacter(updated);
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
    stealthWardBonus: (hero) => passWithoutTraceBonus(getCampaignPlay(campaign.id), hero, currentParty),
    glibness: (hero) => hasGlibness(getCampaignPlay(campaign.id), hero.id),
    influenceAction(action, caster, rng) {
      return inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const current = campaignProgress(play);
        const result = resolveInfluenceAction(current, action, caster?.id, rng);
        if (result.ok && result.progress !== current) saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        return result;
      });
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
    castExplorationSpell(caster, spell, cast, slotLevel, rng) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        if (!live || live.campaignId !== campaign.id || getCombat(campaign.id)?.active) {
          return { ok: false as const, error: "The caster must be in exploration in this campaign." };
        }
        const play = getCampaignPlay(campaign.id);
        if (cast.wardTargetId) {
          const recipient = getCharacterById(cast.wardTargetId);
          if (!recipient || recipient.campaignId !== campaign.id || recipient.hp <= 0 ||
            !samePartyScene(live, recipient, play.session.partyScenes)) {
            return { ok: false as const, error: "Choose a living, willing hero in this scene." };
          }
          cast = { ...cast, target: recipient.name };
        }
        if (isWindWalkCloud(play, live.id)) {
          return { ok: false as const, error: "Revert to normal form before casting a spell in Wind Walk." };
        }
        const party = getCharacters(campaign.id);
        const result = resolveExplorationCast(play, live, spell, cast, slotLevel, rng, party);
        if (!result.ok) return result;
        const changed = new Map([[live.id, result.character]]);
        let progress = result.progress;
        const transfer = result.journey.travelResult;
        if (transfer?.teleport?.damageRolls.length) {
          for (const hero of party.filter(({ id }) => transfer.travels.includes(id))) {
            let wounded = changed.get(hero.id) ?? hero;
            for (const { total } of transfer.teleport.damageRolls) {
              wounded = damageHero(wounded, total);
              progress = resolveExplorationConcentration(progress, wounded, total, rng)?.progress ?? progress;
            }
            changed.set(hero.id, wounded);
          }
        }
        for (const hero of changed.values()) if (hero !== live) updateCharacter(hero);
        saveCampaignPlay(campaign.id, { ...play, progress });
        currentParty = currentParty.map((hero) => changed.get(hero.id) ?? hero);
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
    saveExplorationDamage(wounded, damage) {
      const result = inTransaction(() => {
        const play = getCampaignPlay(campaign.id);
        const progress = campaignProgress(play);
        const concentration = resolveExplorationConcentration(progress, wounded, damage);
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
      if (combat) combat = updateGrapples(reconcileSpellConditions(combat));
      else if (currentCombat?.active && currentCombat.combatants.some(({ aid }) => aid)) {
        syncPartyFromCombat(reconcileSpellConditions({ ...currentCombat, active: false }));
      }
      if (onVictory && currentCombat?.active && combat && combatOutcome(combat) === "victory") {
        onVictory(combat);
        syncPartyFromCombat(combat, false);
        currentCombat = null;
        return;
      }
      const writeCombat = () => {
        if (combat?.active) {
          const play = getCampaignPlay(campaign.id);
          const progress = campaignProgress(play);
          const participants = new Set(combat.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id));
          const active = progress.explorationSpells?.filter((effect) => {
            if (!currentCombat?.active) return !effect.concentration || !participants.has(effect.casterId);
            if (!effect.wardTargetId) return true;
            const hadWard = currentCombat.combatants.find(({ id }) => id === effect.wardTargetId)
              ?.timedEffects?.some(({ spell }) => spell === effect.spell);
            return !hadWard || Boolean(combat?.combatants.find(({ id }) => id === effect.wardTargetId)
              ?.timedEffects?.some(({ spell }) => spell === effect.spell));
          });
          if (active?.length !== progress.explorationSpells?.length) {
            saveCampaignPlay(campaign.id, { ...play, progress: { ...progress, revision: progress.revision + 1, explorationSpells: active } });
          }
        }
        syncPartyFromCombat(combat);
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
