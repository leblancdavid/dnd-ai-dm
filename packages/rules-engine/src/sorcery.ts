import { characterSupplies, type Character, type FlexibleCastingInput } from "@dnd/shared";
import { spendSpellSlot } from "./spells";

export const FLEXIBLE_CASTING_COSTS = [2, 3, 5, 6, 7] as const;

export function sorceryPointLimit(character: Pick<Character, "className" | "level">): number {
  return character.className === "sorcerer" && character.level >= 2 ? character.level : 0;
}

export function sorceryPointsRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  return Math.max(0, sorceryPointLimit(character) - (character.supplies?.sorceryPointsSpent ?? 0));
}

export function sorcerousRestorationPoints(character: Pick<Character, "className" | "level" | "supplies">): number {
  return character.className === "sorcerer" && character.level >= 20 ? Math.min(4, character.supplies?.sorceryPointsSpent ?? 0) : 0;
}

export function useFlexibleCasting(character: Character, input: FlexibleCastingInput) {
  if (character.hp <= 0 || !sorceryPointLimit(character)) {
    return { ok: false as const, error: "Flexible Casting requires a conscious sorcerer of level 2 or higher." };
  }
  const { slotLevel } = input;
  const supplies = characterSupplies(character);
  const spent = supplies.sorceryPointsSpent ?? 0;
  const next = { ...supplies, revision: supplies.revision + 1 };

  if (input.direction === "create") {
    const cost = FLEXIBLE_CASTING_COSTS[slotLevel - 1];
    if (cost === undefined || cost > sorceryPointsRemaining(character)) {
      return { ok: false as const, error: "Choose a level 1–5 slot you have enough sorcery points to create." };
    }
    const existing = supplies.createdSpellSlots ?? [];
    const createdSpellSlots = Array.from({ length: Math.max(existing.length, slotLevel) }, (_, index) =>
      (existing[index] ?? 0) + Number(index + 1 === slotLevel));
    return {
      ok: true as const, pointsChanged: -cost,
      character: { ...character, supplies: { ...next, sorceryPointsSpent: spent + cost, createdSpellSlots } },
      action: `spends ${cost} sorcery points to create a level ${slotLevel} spell slot`,
    };
  }

  const points = Math.min(spent, slotLevel);
  if (points <= 0) return { ok: false as const, error: "Your sorcery points are already full." };
  const slot = spendSpellSlot(character, slotLevel);
  if (!slot.ok) return slot;
  return {
    ok: true as const, pointsChanged: points,
    character: { ...slot.character, supplies: { ...next, sorceryPointsSpent: spent - points } },
    action: `converts a level ${slotLevel} spell slot into ${points} sorcery ${points === 1 ? "point" : "points"}`,
  };
}
