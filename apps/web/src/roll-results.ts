import { formatModifier } from "@dnd/rules-engine";
import type { ToolEvent } from "@dnd/shared";

interface DiceResult {
  label: string;
  expression: string;
  faces: number[];
  total: number;
  discarded?: number;
  mode?: "advantage" | "disadvantage";
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object") return value as Record<string, unknown>;
}

function diceResult(label: string, value: unknown): DiceResult | undefined {
  const roll = record(value);
  if (!roll || typeof roll.total !== "number") return;
  if (typeof roll.expression === "string" && Array.isArray(roll.rolls) &&
    roll.rolls.every((face): face is number => typeof face === "number")) {
    return { label, expression: roll.expression, faces: roll.rolls, total: roll.total };
  }
  if (typeof roll.natural !== "number" || typeof roll.modifier !== "number") return;
  const discarded = typeof roll.discarded === "number" ? roll.discarded : undefined;
  const mode = roll.mode === "advantage" || roll.mode === "disadvantage" ? roll.mode : undefined;
  return {
    label,
    expression: `${discarded === undefined ? "d20" : "2d20"}${formatModifier(roll.modifier)}`,
    faces: [roll.natural],
    total: roll.total,
    discarded,
    mode,
  };
}

export function toolDice({ name, result }: ToolEvent): DiceResult[] {
  const data = record(result);
  if (!data || data.ok === false || typeof data.error === "string") return [];

  const dice: DiceResult[] = [];
  const add = (label: string, value: unknown) => {
    const roll = diceResult(label, value);
    if (roll) dice.push(roll);
  };

  if (name === "death_save" && typeof data.natural === "number") {
    dice.push({ label: "Death save", expression: "d20", faces: [data.natural], total: data.natural });
    return dice;
  }

  const attack = record(data.attack);
  add("Attack", attack?.attack ?? attack);
  add("Check", data.check);
  add("Save", data.save);
  add("Inspiration", data.inspiration);
  add("Damage", attack?.damage ?? data.damageRoll ?? data.damage);
  add("Sneak Attack", data.sneakAttack);
  add("Healing", data.healing);
  add("Roll", data.roll);

  if (Array.isArray(data.targets)) {
    for (const target of data.targets) {
      const affected = record(target);
      if (typeof affected?.name === "string") add(`${affected.name} save`, affected.save);
    }
  }
  return dice;
}
