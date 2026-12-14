import { campaignProgress, type Campaign, type CampaignDifficulty, type Character, type CombatState, type Player } from "@dnd/shared";
import { combatOutcome, reconcileSpellConditions, syncHeroVitality, updateGrapples } from "@dnd/rules-engine";
import { getCampaignPlay, getCharacterById, getCombat, inTransaction, saveCampaignPlay, saveCombat as dbSaveCombat, touchCampaign, updateCampaignSummary, updateCharacter } from "./db";
import { resolveExplorationCast, resolveExplorationConcentration, resolveExplorationPrayer } from "./exploration-spells";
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
    castExplorationSpell(caster, spell, cast, slotLevel) {
      return inTransaction(() => {
        const live = getCharacterById(caster.id);
        if (!live || live.campaignId !== campaign.id || getCombat(campaign.id)?.active) {
          return { ok: false as const, error: "The caster must be in exploration in this campaign." };
        }
        const play = getCampaignPlay(campaign.id);
        const result = resolveExplorationCast(play, live, spell, cast, slotLevel);
        if (!result.ok) return result;
        if (result.character !== live) updateCharacter(result.character);
        saveCampaignPlay(campaign.id, { ...play, progress: result.progress });
        currentParty = currentParty.map((hero) => hero.id === caster.id ? result.character : hero);
        return result;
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
        if (!currentCombat?.active && combat?.active) {
          const play = getCampaignPlay(campaign.id);
          const progress = campaignProgress(play);
          const participants = new Set(combat.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id));
          const active = progress.explorationSpells?.filter((effect) => !effect.concentration || !participants.has(effect.casterId));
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
