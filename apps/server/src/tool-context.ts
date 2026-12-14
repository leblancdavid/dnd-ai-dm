import type { Campaign, CampaignDifficulty, Character, CombatState, Player } from "@dnd/shared";
import { combatOutcome, equalLife, reconcileSpellConditions, updateGrapples } from "@dnd/rules-engine";
import { getCombat, inTransaction, saveCombat as dbSaveCombat, touchCampaign, updateCampaignSummary, updateCharacter } from "./db";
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
      if (combatant.kind !== "pc" || combatant.wildShape) continue;
      const index = currentParty.findIndex((character) => character.id === combatant.id);
      const existing = currentParty[index];
      if (existing && (existing.hp !== combatant.hp || !equalLife(existing, combatant))) {
        const updated = { ...existing, hp: combatant.hp, life: combatant.life };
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
    saveCombat(combat, initiativeRecoveries = []) {
      if (combat) combat = updateGrapples(reconcileSpellConditions(combat));
      if (onVictory && currentCombat?.active && combat && combatOutcome(combat) === "victory") {
        onVictory(combat);
        syncPartyFromCombat(combat, false);
        currentCombat = null;
        return;
      }
      const writeCombat = () => {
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
