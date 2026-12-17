import { ABILITY_LABELS, SKILL_LABELS, type LifeState, type ToolEvent } from "@dnd/shared";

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
  tool_check: "Tool check",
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
  "turn-undead": "Turn Undead",
  "breath-weapon": "Breath Weapon",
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
    : name.replace(/[_-]/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

export function toolSummary(result: unknown): string | null {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return null;
  const record = result as Record<string, unknown>;
  if (typeof record.error === "string") return record.error;
  if (typeof record.summary === "string") return record.summary;
  return null;
}

export function toolFailed(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const record = result as Record<string, unknown>;
  return record.ok === false || typeof record.error === "string";
}

function toolRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function namedValue<T extends string>(labels: Record<T, string>, value: unknown): string | undefined {
  return typeof value === "string" && Object.hasOwn(labels, value) ? labels[value as T] : undefined;
}

export function toolDetails({ name, input, result }: ToolEvent) {
  const request = toolRecord(input);
  const data = toolRecord(result);
  const failed = toolFailed(result);
  const note = name === "remember" && typeof request?.fact === "string" ? request.fact : null;
  const summary = (!failed && note) || toolSummary(result) || (failed ? "Could not resolve this action." : null);
  const facts: { label: string; value: string }[] = [];
  const add = (label: string, value: unknown) => {
    if (typeof value === "string" && value.trim()) facts.push({ label, value });
  };

  add("Reason", request?.reason);
  if (name === "combat_ruling") add("Proposal", request?.intent);
  add("Skill", namedValue(SKILL_LABELS, request?.skill));
  add("Ability", namedValue(ABILITY_LABELS, request?.ability));

  if (data && !failed) {
    const check = toolRecord(data.check) ?? toolRecord(data.save) ?? toolRecord(data.roll);
    // Use the resolved DC: campaign difficulty can change the requested one.
    const dc = check?.dc ?? data.dc;
    const success = check?.success ?? data.success;
    if (typeof success === "boolean" && (name !== "combat_ruling" || typeof dc === "number")) {
      const outcome = success ? "Success" : "Failure";
      add("Outcome", typeof dc === "number" ? `${outcome} against DC ${dc}` : outcome);
    } else if (typeof dc === "number") {
      add("Difficulty", `DC ${dc}`);
    }
    if (typeof data.proficient === "boolean") {
      add("Proficiency", data.proficient ? "Proficient" : "Not proficient");
    }

    const attack = toolRecord(data.attack);
    if (typeof attack?.hit === "boolean") {
      add("Attack", attack.hit ? (attack.critical ? "Critical hit" : "Hit") : "Miss");
    }
    const damage = toolRecord(data.damage)?.amount ?? data.damage;
    if (typeof damage === "number" && attack?.hit !== false) add("Damage dealt", `${damage} HP`);
    if (typeof data.hpRestored === "number") add("Healing", `${data.hpRestored} HP restored`);
  }

  return { summary, facts, failed };
}
