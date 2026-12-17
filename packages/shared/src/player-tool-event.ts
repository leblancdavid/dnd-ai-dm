import type { ToolEvent } from "./index";

const isEnemyId = (value: unknown) => typeof value === "string" && value.startsWith("monster_");
const privateFields = new Set(["combat", "encounter", "storyClimax", "added", "monsterKind", "targetAc", "defeatedXp", "defenders",
  "auguryReading", "divinationReading", "communeSilent", "sendingDelivered", "influenceOutcome", "influence", "affectedNames", "truthBoundNames",
  "environmentOutcome", "demiplaneId", "planarOutcome", "planar", "chestState", "dreamStatus", "jarState", "recoveryOutcome",
  "auraSubjects", "geasViolationDay", "memoryCommitted", "sceneMagic", "sceneMagicState", "sceneMagicOutcome"]);
const targetStats = new Set(["hp", "maxHp", "targetHp", "targetMaxHp", "save", "opposition", "fortitude", "concentration", "absorbed"]);
const privateInputs = new Set(["start_combat", "spawn_monster", "activate_scene_ward", "resolve_influence_spell",
  "resolve_environment_spell", "resolve_planar_spell", "resolve_recovery_spell", "resolve_scene_magic"]);

export function privateConstruction(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && "spell" in value && (value.spell === "arcane_lock" || value.spell === "magic_mouth"));
}

export function privateRecovery(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && "spell" in value && value.spell === "faithful_hound");
}

export function privateEnvironment(value: unknown): boolean {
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
  const exploration = input?.explorationSpell as Record<string, unknown> | undefined;
  const safeInput = exploration ? { ...input, explorationSpell: { ...exploration, influence: undefined, sceneMagic: undefined, planar: undefined,
    recovery: privateRecovery(exploration.recovery) ? undefined : exploration.recovery,
    environment: privateEnvironment(exploration.environment) ? undefined : exploration.environment,
    construction: privateConstruction(exploration.construction) ? undefined : exploration.construction } }
     : input?.sculptedIds || input?.carefulIds || input?.heightenedTargetId
       ? { ...input, sculptedIds: undefined, carefulIds: undefined, heightenedTargetId: undefined } : event.input;
  return {
    ...event,
    input: privateInputs.has(event.name) ? {} : safeInput,
    result: event.name === "resolve_scene_magic" ? { summary: "Scene spell resolved." } :
      enchantmentEvent ? { summary: "Scene enchantment resolved." } : publicResult(event.result, enemyTarget),
  };
}
