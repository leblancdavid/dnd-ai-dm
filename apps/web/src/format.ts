import type { LifeState } from "@dnd/shared";

export function lifeLabel(life: LifeState | undefined): string {
  if (!life) return "";
  if (life.status === "stable") return "Stable";
  if (life.status === "dead") return "Dead";
  return `Dying · ${life.successes}/3 successes · ${life.failures}/3 failures`;
}

/** Ability modifier for a score (10-11 => +0, 12-13 => +1, ...). */
export function mod(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function signed(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function timeAgo(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "just now";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

const TOOL_LABELS: Record<string, string> = {
  roll_dice: "Rolled dice",
  ability_check: "Ability check",
  saving_throw: "Saving throw",
  cast_spell: "Spell cast",
  combat_ruling: "Combat ruling",
  start_combat: "Combat begins",
  spawn_monster: "Reinforcements",
  attack: "Attack",
  attack_damage: "Damage",
  opportunity_attack: "Opportunity attack",
  death_save: "Death save",
  stabilize: "Stabilize",
  stable_recovery: "Recovery",
  apply_damage: "Damage",
  heal: "Healing",
  next_turn: "Next turn",
  end_combat: "Combat ends",
  remember: "Noted",
};

export function toolLabel(name: string): string {
  return Object.hasOwn(TOOL_LABELS, name)
    ? TOOL_LABELS[name]
    : name.replace(/_/g, " ");
}

export function toolSummary(result: unknown): string | null {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return null;
  const record = result as Record<string, unknown>;
  if (typeof record.summary === "string") return record.summary;
  if (typeof record.error === "string") return record.error;
  return null;
}

export function toolFailed(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const record = result as Record<string, unknown>;
  return record.ok === false || typeof record.error === "string";
}
