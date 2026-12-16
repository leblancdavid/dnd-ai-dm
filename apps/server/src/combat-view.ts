import { playerToolEvent, privateConstruction, privateEnvironment, privateRecovery,
  type ChatMessage, type CombatState, type ExplorationSpellEffect } from "@dnd/shared";
import { monsterStats, partySide } from "@dnd/rules-engine";

export function playerCombat(combat: CombatState | null): CombatState | null {
  if (!combat) return null;
  return {
    ...combat,
    storyClimax: undefined,
    travel: combat.travel?.filter(({ aware }) => aware),
    combatants: combat.combatants.map((fighter) => {
       if (partySide(fighter)) {
        const grapple = fighter.grapple;
        return grapple && "escapeDc" in grapple ? { ...fighter, grapple: { ...grapple, escapeDc: 0 } } : fighter;
      }
      const stats = monsterStats(fighter);
      // Keep eligibility and the readiness band available to the client-side action picker.
      const hp = fighter.hp <= 0 ? 0 : fighter.hp >= fighter.maxHp ? 4 : fighter.hp <= fighter.maxHp / 4 ? 1 : 2;
      return {
        ...fighter, hp, maxHp: 4, ac: 0, initiative: 0,
        monsterKind: undefined, monsterSlotsUsed: undefined, passivePerception: undefined,
        breathSpent: undefined, teleportSpent: undefined, temporaryHp: undefined, heroism: undefined,
        spellConditions: fighter.spellConditions?.map((effect) => ({ ...effect, saveModifier: 0 })),
        hiding: fighter.hiding && { ...fighter.hiding, stealth: 0 },
         size: stats?.size, shedsLight: stats?.illumination,
         formLimitXp: monsterStats({ ...fighter, wildShape: undefined })?.xp,
        meleeReaches: stats && !stats.harmless ? [stats.meleeReach ?? 5, ...(stats.alternateMelee ?? []).map(({ meleeReach }) => meleeReach)] : [],
      };
    }),
  };
}

export function playerExplorationSpell(effect: ExplorationSpellEffect): ExplorationSpellEffect {
  return { ...effect, influence: undefined, affectedNames: undefined, truthBoundNames: undefined,
    auraSubjects: undefined, geasViolationDay: undefined, memoryCommitted: undefined, sceneMagic: undefined, sceneMagicState: undefined,
    environment: privateEnvironment(effect.environment) ? undefined : effect.environment, demiplaneId: undefined,
    planar: undefined, chestState: undefined, dreamStatus: undefined, jarState: undefined,
    recovery: privateRecovery(effect.recovery) ? undefined : effect.recovery,
    construction: privateConstruction(effect.construction) ? undefined : effect.construction };
}

export function playerMessage(message: ChatMessage): ChatMessage {
  return { ...message, toolEvents: message.toolEvents.map((event) => playerToolEvent(event)) };
}
