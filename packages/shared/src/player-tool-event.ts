import type { ToolEvent } from "./index";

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
