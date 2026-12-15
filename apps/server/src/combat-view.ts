import type { ChatMessage, CombatState, ExplorationSpellEffect, ToolEvent } from "@dnd/shared";
import { monsterStats, partySide } from "@dnd/rules-engine";

export function playerCombat(combat: CombatState | null): CombatState | null {
  if (!combat) return null;
  return {
    ...combat,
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

const isEnemyId = (value: unknown) => typeof value === "string" && value.startsWith("monster_");
const privateFields = new Set(["combat", "encounter", "added", "monsterKind", "targetAc", "defeatedXp", "defenders",
  "auguryReading", "divinationReading", "communeSilent", "sendingDelivered", "influenceOutcome", "influence", "affectedNames", "truthBoundNames",
   "environmentOutcome", "demiplaneId", "planarOutcome", "planar", "chestState", "dreamStatus", "recoveryOutcome",
   "auraSubjects", "geasViolationDay", "memoryCommitted", "sceneMagic", "sceneMagicState", "sceneMagicOutcome"]);
const targetStats = new Set(["hp", "maxHp", "targetHp", "targetMaxHp", "save", "opposition", "fortitude", "concentration", "absorbed"]);

function privateConstruction(value: unknown): boolean {
  if (!value || typeof value !== "object" || !("spell" in value)) return false;
  return value.spell === "arcane_lock" || value.spell === "magic_mouth";
}

function privateRecovery(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && "spell" in value && value.spell === "faithful_hound");
}

export function playerExplorationSpell(effect: ExplorationSpellEffect): ExplorationSpellEffect {
  return { ...effect, influence: undefined, affectedNames: undefined, truthBoundNames: undefined,
    auraSubjects: undefined, geasViolationDay: undefined, memoryCommitted: undefined, sceneMagic: undefined, sceneMagicState: undefined,
    environment: privateEnvironment(effect.environment) ? undefined : effect.environment, demiplaneId: undefined,
    planar: undefined, chestState: undefined, dreamStatus: undefined,
    recovery: privateRecovery(effect.recovery) ? undefined : effect.recovery,
    construction: privateConstruction(effect.construction) ? undefined : effect.construction };
}

function privateEnvironment(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && "spell" in value &&
    (value.spell === "guards_and_wards" || value.spell === "demiplane" || value.spell === "mirage_arcane" || value.spell === "magnificent_mansion"));
}

function publicResult(value: unknown, enemyTarget: boolean): unknown {
  if (Array.isArray(value)) return value.map((entry) => publicResult(entry, enemyTarget));
  if (!value || typeof value !== "object") return value;
  const row = value as Record<string, unknown>;
  const enemy = enemyTarget || isEnemyId(row.targetId);
  return Object.fromEntries(Object.entries(row)
    .filter(([key, child]) => !privateFields.has(key) && !(enemy && targetStats.has(key)) &&
       !(key === "construction" && privateConstruction(child)) && !(key === "environment" && privateEnvironment(child)) &&
       !(key === "recovery" && privateRecovery(child)))
    .map(([key, child]) => [key, publicResult(child, enemy)]));
}

export function playerToolEvent(event: ToolEvent): ToolEvent {
  const input = event.input as Record<string, unknown> | undefined;
  const rulingDamage = input?.damage as { targetId?: unknown } | undefined;
  const enemyTarget = isEnemyId(input?.targetId ?? rulingDamage?.targetId);
  const influenceAction = input?.action as { kind?: unknown } | undefined;
  const enchantmentEvent = event.name === "resolve_influence_spell" && influenceAction?.kind === "enchantment-event";
  const sceneEvent = event.name === "resolve_scene_magic";
  const exploration = input?.explorationSpell as Record<string, unknown> | undefined;
  const safeInput = exploration ? { ...input, explorationSpell: { ...exploration, influence: undefined, sceneMagic: undefined,
    planar: undefined,
    recovery: privateRecovery(exploration.recovery) ? undefined : exploration.recovery,
    environment: privateEnvironment(exploration.environment) ? undefined : exploration.environment,
    construction: privateConstruction(exploration.construction) ? undefined : exploration.construction } } : event.input;
  return {
    ...event,
    input: event.name === "start_combat" || event.name === "spawn_monster" || event.name === "activate_scene_ward" ||
      event.name === "resolve_influence_spell" || event.name === "resolve_environment_spell" || event.name === "resolve_planar_spell" ||
      event.name === "resolve_recovery_spell" || sceneEvent ? {} : safeInput,
    result: sceneEvent ? { summary: "Scene spell resolved." } :
      enchantmentEvent ? { summary: "Scene enchantment resolved." } : publicResult(event.result, enemyTarget),
  };
}

export function playerMessage(message: ChatMessage): ChatMessage {
  return { ...message, toolEvents: message.toolEvents.map((event) => playerToolEvent(event)) };
}
