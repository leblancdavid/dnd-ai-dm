import { formatModifier, parseDice } from "@dnd/rules-engine";
import { SKILL_LABELS, type Skill, type ToolEvent } from "@dnd/shared";

export interface DiceResult {
  label: string;
  expression: string;
  sides: number;
  faces: number[];
  modifier: number;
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
    const sides = typeof roll.sides === "number" ? roll.sides : parseDice(roll.expression)?.sides ?? 20;
    return {
      label, expression: roll.expression, sides, faces: roll.rolls,
      modifier: roll.total - roll.rolls.reduce((sum, face) => sum + face, 0), total: roll.total,
    };
  }
  if (typeof roll.natural !== "number" || typeof roll.modifier !== "number") return;
  const discarded = typeof roll.discarded === "number" ? roll.discarded : undefined;
  const mode = roll.mode === "advantage" || roll.mode === "disadvantage" ? roll.mode : undefined;
  return {
    label,
    expression: `${discarded === undefined ? "d20" : "2d20"}${formatModifier(roll.modifier)}`,
    sides: 20,
    faces: [roll.natural],
    modifier: roll.modifier,
    total: roll.total,
    discarded,
    mode,
  };
}

export function toolDice({ name, input, result }: ToolEvent): DiceResult[] {
  const data = record(result);
  if (!data || data.ok === false || typeof data.error === "string") return [];

  const dice: DiceResult[] = [];
  const add = (label: string, value: unknown) => {
    const roll = diceResult(label, value);
    if (roll) dice.push(roll);
  };

  if (name === "death_save" && typeof data.natural === "number") {
    dice.push({ label: "Death save", expression: "d20", sides: 20, faces: [data.natural], modifier: 0, total: data.natural });
    return dice;
  }

  const attack = record(data.attack);
  if (!data.attackAlreadyRolled) add("Attack", attack?.attack ?? attack);
  const skill = record(input)?.skill;
  const checkLabel = typeof skill === "string" && Object.hasOwn(SKILL_LABELS, skill)
    ? `${SKILL_LABELS[skill as Skill]} check` : "Check";
  add(checkLabel, data.check);
  add("Opposed check", data.opposition);
  add("Save", data.save);
  add("Undead Fortitude", data.fortitude ?? record(data.damage)?.fortitude);
  add("Strength save", record(data.knockdown)?.save);
  const poison = record(data.poison);
  const venom = record(data.venom);
  add("Poison save", poison?.save);
  if (!venom?.sharedSave) add("Venom save", venom?.save);
  add("Condition save", record(data.ailment)?.save);
  add("Poison damage", poison?.roll);
  const extra = record(data.extraDamage);
  if (typeof extra?.type === "string") add(`${extra.type} damage`, extra.roll);
  add("Inspiration", data.inspiration);
  if (Array.isArray(data.damageParts) && data.damageParts.length > 1) {
    for (const part of data.damageParts) {
      const damage = record(part);
      if (typeof damage?.type === "string") add(`${damage.type} damage`, damage.roll);
    }
  } else {
    add("Damage", attack?.damage ?? data.damageRoll ?? data.damage);
  }
  add("Sneak Attack", data.sneakAttack);
  add("Divine Smite (radiant)", data.divineSmite);
  add("Healing", data.healing);
  add("Roll", data.roll);
  add("Guidance", data.guidance);
  add("Resistance", data.resistance);

  const ambush = record(data.ambush) ?? data;
  if (Array.isArray(ambush.checks)) {
    for (const check of ambush.checks) {
      const entrant = record(check);
      if (typeof entrant?.name === "string") add(`${entrant.name} Stealth`, entrant.roll);
    }
  }

  if (Array.isArray(data.targets)) {
    for (const target of data.targets) {
      const affected = record(target);
      if (typeof affected?.name === "string") {
        const attack = record(affected.attack);
        add(`${affected.name} attack`, attack?.attack);
        add(`${affected.name} damage`, attack?.damage);
        add(`${affected.name} save`, affected.save);
        add(`${affected.name} Undead Fortitude`, affected.fortitude);
      }
    }
  }
  return dice;
}
