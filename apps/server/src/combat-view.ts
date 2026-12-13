import type { ChatMessage, CombatState, ToolEvent } from "@dnd/shared";
import { monsterStats } from "@dnd/rules-engine";

export function playerCombat(combat: CombatState | null): CombatState | null {
  if (!combat) return null;
  return {
    ...combat,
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

const isEnemyId = (value: unknown) => typeof value === "string" && value.startsWith("monster_");
const privateFields = new Set(["combat", "encounter", "added", "monsterKind", "targetAc", "defeatedXp", "defenders"]);
const targetStats = new Set(["hp", "maxHp", "targetHp", "targetMaxHp", "save", "opposition", "fortitude", "concentration", "absorbed"]);

function publicResult(value: unknown, enemyTarget: boolean): unknown {
  if (Array.isArray(value)) return value.map((entry) => publicResult(entry, enemyTarget));
  if (!value || typeof value !== "object") return value;
  const row = value as Record<string, unknown>;
  const enemy = enemyTarget || isEnemyId(row.targetId);
  return Object.fromEntries(Object.entries(row)
    .filter(([key]) => !privateFields.has(key) && !(enemy && targetStats.has(key)))
    .map(([key, child]) => [key, publicResult(child, enemy)]));
}

export function playerToolEvent(event: ToolEvent): ToolEvent {
  const input = event.input as Record<string, unknown> | undefined;
  const rulingDamage = input?.damage as { targetId?: unknown } | undefined;
  const enemyTarget = isEnemyId(input?.targetId ?? rulingDamage?.targetId);
  return {
    ...event,
    input: event.name === "start_combat" || event.name === "spawn_monster" ? {} : event.input,
    result: publicResult(event.result, enemyTarget),
  };
}

export function playerMessage(message: ChatMessage): ChatMessage {
  return { ...message, toolEvents: message.toolEvents.map((event) => playerToolEvent(event)) };
}
