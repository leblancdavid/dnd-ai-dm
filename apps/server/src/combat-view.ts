import { playerToolEvent, type ChatMessage, type CombatState } from "@dnd/shared";
import { monsterStats } from "@dnd/rules-engine";

export function playerCombat(combat: CombatState | null): CombatState | null {
  if (!combat) return null;
  return {
    ...combat,
    travel: combat.travel?.filter(({ aware }) => aware),
    combatants: combat.combatants.map((fighter) => {
      if (fighter.kind !== "monster") {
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
        meleeReaches: stats && !stats.harmless ? [stats.meleeReach ?? 5, ...(stats.alternateMelee ?? []).map(({ meleeReach }) => meleeReach)] : [],
      };
    }),
  };
}

export function playerMessage(message: ChatMessage): ChatMessage {
  return { ...message, toolEvents: message.toolEvents.map((event) => playerToolEvent(event)) };
}
