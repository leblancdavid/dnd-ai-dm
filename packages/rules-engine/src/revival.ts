import { characterSupplies, type Character, type Combatant, type RevivalDetailsSchema } from "@dnd/shared";
import type { z } from "zod";
import type { Spell } from "./spells";
import { lifeAtZero } from "./vitality";

export type RevivalDetails = z.infer<typeof RevivalDetailsSchema>;

export function reviveCreature<T extends Pick<Character, "name" | "hp" | "maxHp" | "life"> | Combatant>(
  target: T, spell: Spell, details: RevivalDetails,
) {
  const revival = spell.revival;
  if (!revival || details.confirmed !== true) {
    return { ok: false as const, error: "Confirm the spell components and that the remains and soul are eligible." };
  }
  if (lifeAtZero(target)?.status !== "dead") return { ok: false as const, error: "Choose a dead creature." };
  if (details.minutesSinceDeath < 0 || !Number.isFinite(details.minutesSinceDeath) ||
    details.minutesSinceDeath > revival.minutesSinceDeath) {
    return { ok: false as const, error: `${target.name} has been dead too long for ${spell.name}.` };
  }
  const hp = revival.fullHp ? target.maxHp : 1;
  return { ok: true as const, target: { ...target, hp, life: undefined } as T };
}

export function withRevivalPenalty(target: Character): Character {
  const supplies = characterSupplies(target);
  return { ...target, supplies: { ...supplies, revision: supplies.revision + 1, resurrectionPenalty: 4 } };
}
