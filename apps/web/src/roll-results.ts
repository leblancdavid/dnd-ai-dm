import { formatModifier, parseDice } from "@dnd/rules-engine";
import { DamageTypeSchema, SKILL_LABELS, type DamageType, type Skill, type ToolEvent } from "@dnd/shared";

export interface DiceResult {
  label: string;
  expression: string;
  sides: number;
  faces: number[];
  modifier: number;
  total: number;
  outcome?: string;
  damageType?: DamageType;
  discarded?: number;
  effectiveFace?: number;
  rolledTotal?: number;
  mode?: "advantage" | "disadvantage";
}

export function rollOutcome(events: ToolEvent[]): string[] {
  return events.flatMap(({ name, result }) => {
    const data = record(result);
    if (!data || data.ok === false) return [];
    const attack = record(data.attack);
    const check = record(data.check) ?? record(data.save);
    const attackTotal = (record(attack?.attack) ?? attack)?.total;
    const hit = attack?.hit === true;
    const damage = typeof data.appliedDamage === "number" ? data.appliedDamage
      : typeof data.damage === "number" ? data.damage : undefined;
    const damageText = damage !== undefined && `${damage}${typeof data.damageType === "string" ? ` ${data.damageType}` : ""} damage dealt`;
    if (data.pendingDamage === true) {
      return [`Hit${typeof attackTotal === "number" ? ` · ${attackTotal} to hit` : ""} · Roll damage next`];
    }
    if (data.pendingInspiration === true && typeof attackTotal === "number") {
      return [`Attack roll · ${attackTotal} · Choose whether to spend Bardic Inspiration`];
    }
    if (hit || attack?.hit === false) {
      return [[
        hit ? attack.critical ? "Critical hit" : "Hit" : "Miss",
        typeof attackTotal === "number" && `${attackTotal} to hit`,
        hit && damageText,
        hit && (data.downed === true ? "Target went down" : typeof data.targetReadiness === "string" && `Target: ${data.targetReadiness}`),
      ].filter(Boolean).join(" · ")];
    }
    if (damageText) return [[damageText, data.downed === true && "Target went down"].filter(Boolean).join(" · ")];
    if (typeof check?.success === "boolean" && typeof check.total === "number") {
      const label = name === "tool_check" ? "Tool check" : name !== "ability_check" && record(data.save) ? "Saving throw" : "Check";
      return [`${label} ${check.success ? "succeeded" : "failed"} · Rolled ${check.total}`];
    }
    return [];
  });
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
    effectiveFace: typeof roll.effectiveFace === "number" ? roll.effectiveFace : undefined,
    rolledTotal: typeof roll.rolledTotal === "number" ? roll.rolledTotal : undefined,
    mode,
  };
}

export function toolDice({ name, input, result }: ToolEvent): DiceResult[] {
  const data = record(result);
  if (!data || data.ok === false || typeof data.error === "string") return [];

  const dice: DiceResult[] = [];
  const add = (label: string, value: unknown, outcome?: string, type?: unknown) => {
    const roll = diceResult(label, value);
    if (!roll?.faces.length) return;
    const damageType = typeof type === "string" ? DamageTypeSchema.safeParse(type).data : undefined;
    dice.push({ ...roll, outcome, damageType });
  };

  const attackOutcome = (attack: Record<string, unknown> | undefined) =>
    attack?.critical ? "Critical hit" : attack?.hit === true ? "Hit" : attack?.hit === false ? "Miss" : undefined;
  if (name === "death_save" && typeof data.natural === "number") {
    if (data.roll) {
      add("Death save", data.roll);
      add("Inspiration", data.inspiration);
      return dice;
    }
    const modifier = (typeof data.auraBonus === "number" ? data.auraBonus : 0) +
      (typeof data.spellBonus === "number" ? data.spellBonus : 0);
    dice.push({ label: "Death save", expression: `d20${formatModifier(modifier)}`, sides: 20,
      faces: [data.natural], modifier, total: data.natural + modifier });
    return dice;
  }

  const attack = record(data.attack);
  if (!data.attackAlreadyRolled) add("Attack", attack?.attack ?? attack, attackOutcome(attack));
  add("Damage", attack?.damage, undefined, data.damageType ?? attack?.damageType);
  const skill = record(input)?.skill;
  const tool = name === "tool_check" ? record(input)?.tool : undefined;
  const checkLabel = typeof tool === "string" ? `${tool} check` :
    typeof skill === "string" && Object.hasOwn(SKILL_LABELS, skill) ? `${SKILL_LABELS[skill as Skill]} check` : "Check";
  add(checkLabel, data.check);
  add("Opposed check", data.opposition);
  add("Save", data.save);
  add("Exploration concentration save", record(data.explorationConcentration)?.save);
  add("Undead Fortitude", data.fortitude ?? record(data.damage)?.fortitude);
  add("Relentless Rage", data.relentlessRage ?? record(data.damage)?.relentlessRage);
  add("Strength save", record(data.knockdown)?.save);
  const poison = record(data.poison);
  const venom = record(data.venom);
  add("Poison save", poison?.save);
  if (!venom?.sharedSave) add("Venom save", venom?.save);
  add("Condition save", record(data.ailment)?.save);
  add("Poison damage", poison?.roll, undefined, "poison");
  const extra = record(data.extraDamage);
  if (typeof extra?.type === "string") add(`${extra.type} damage`, extra.roll, undefined, extra.type);
  add("Inspiration", data.inspiration);
  if (Array.isArray(data.dartRolls)) {
    for (const [index, value] of data.dartRolls.entries()) {
      const dart = record(value);
      if (typeof dart?.name === "string") {
        add(`Dart ${index + 1} → ${dart.name}`, dart.roll, dart.blocked ? "Blocked by Shield" : "Force damage", "force");
      }
    }
  } else if (Array.isArray(data.damageParts) && data.damageParts.length > 1) {
    for (const part of data.damageParts) {
      const damage = record(part);
      if (typeof damage?.type === "string") add(`${damage.type} damage`, damage.roll, undefined, damage.type);
    }
  } else if (!attack?.damage) {
    add("Damage", data.damageRoll ?? data.damage, undefined, data.damageType);
  }
  add("Sneak Attack", data.sneakAttack);
  add("Brutal Critical", data.brutalCritical);
  add("Savage Attacks", data.savageAttacks);
  add("Divine Smite (radiant)", data.divineSmite, undefined, "radiant");
  add("Improved Divine Smite (radiant)", data.improvedDivineSmite, undefined, "radiant");
  add("Divine Favor (radiant)", data.divineFavor, undefined, "radiant");
  add("Divine Strike (radiant)", data.lifeDivineStrike, undefined, "radiant");
  add("Hit point pool", data.hpPool);
  add("Acid Arrow splash", data.splash, undefined, "acid");
  if (name === "acid_arrow_damage" && Array.isArray(data.rolls)) {
    for (const roll of data.rolls) add("Acid Arrow lingering damage", roll, undefined, "acid");
  }
  const stunning = record(data.stunningStrike);
  add("Stunning Strike save", stunning?.save, stunning?.stunned ? "Stunned" : "Resisted");
  add("Healing", data.healing);
  add(name === "initiative" ? "Initiative" : "Roll", data.roll);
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
        add(`${affected.name} attack`, attack?.attack, attackOutcome(attack));
        add(`${affected.name} damage`, attack?.damage);
        add(`${affected.name} save`, affected.save);
        add(`${affected.name} Undead Fortitude`, affected.fortitude);
        add(`${affected.name} Relentless Rage`, affected.relentlessRage);
      }
    }
  }
  return dice;
}
