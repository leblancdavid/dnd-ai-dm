import type { Character, Combatant } from "@dnd/shared";
import type { Roll } from "./dice";

type DomainCharacter = Pick<Character, "className" | "level" | "divineDomain">;

export function hasLifeDomain(character: DomainCharacter, level = 1): boolean {
  return character.className === "cleric" && character.level >= level && character.divineDomain === "life";
}

export function canChooseLifeDomain(character: DomainCharacter): boolean {
  return character.className === "cleric" && !character.divineDomain;
}

export function discipleOfLifeBonus(character: DomainCharacter, slotLevel: number): number {
  return slotLevel > 0 && hasLifeDomain(character) ? 2 + slotLevel : 0;
}

export function blessedHealerBonus(character: DomainCharacter, slotLevel: number): number {
  return slotLevel > 0 && hasLifeDomain(character, 6) ? 2 + slotLevel : 0;
}

export function lifeDivineStrikeDice(character: DomainCharacter, critical: boolean): number {
  return hasLifeDomain(character, 8) ? (character.level >= 14 ? 2 : 1) * (critical ? 2 : 1) : 0;
}

export function hasBeaconOfHope(actor?: Pick<Combatant, "spellConditions"> | null): boolean {
  return Boolean(actor?.spellConditions?.some(({ spell }) => spell === "beacon_of_hope"));
}

export function healingRollAmount(roll: Roll, target?: Pick<Combatant, "spellConditions"> | null): number {
  return hasBeaconOfHope(target) && roll.count > 0 ? roll.count * roll.sides + roll.modifier : roll.total;
}
