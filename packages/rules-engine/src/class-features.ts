import { characterSupplies, type Character, type Combatant, type CombatState } from "@dnd/shared";
import { abilityModifier, type RollMode } from "./dice";
import { encounterDistance } from "./encounter-layout";

export function rageUses(level: number): number {
  if (level >= 20) return Infinity;
  if (level >= 17) return 6;
  if (level >= 12) return 5;
  if (level >= 6) return 4;
  return level >= 3 ? 3 : 2;
}

export function rageDamage(level: number): number {
  return level >= 16 ? 4 : level >= 9 ? 3 : 2;
}

export function inspirationUses(character: Pick<Character, "abilities">): number {
  return Math.max(1, abilityModifier(character.abilities.cha));
}

export function inspirationDie(level: number): 6 | 8 | 10 | 12 {
  return level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6;
}

export function weaponAttacksPerAction(character: Pick<Character, "className" | "level">): number {
  if (character.level < 5 || !["barbarian", "fighter", "monk", "paladin", "ranger"].includes(character.className)) return 1;
  if (character.className === "fighter" && character.level >= 11) return character.level >= 20 ? 4 : 3;
  return 2;
}

export function spendClassUse(character: Character, feature: "rage" | "inspiration") {
  const supplies = characterSupplies(character);
  const isRage = feature === "rage";
  const field = isRage ? "rageSpent" : "inspirationSpent";
  const used = supplies[field] ?? 0;
  const limit = isRage ? rageUses(character.level) : inspirationUses(character);
  if (character.className !== (isRage ? "barbarian" : "bard") || character.hp <= 0 || used >= limit) return null;
  if (!Number.isFinite(limit)) return character;
  return { ...character, supplies: { ...supplies, [field]: used + 1, revision: supplies.revision + 1 } };
}

export function inspirationTargets(state: CombatState, source: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.kind === "pc" && target.id !== source.id &&
    target.hp > 0 && !target.withdrawn && !target.inspiration && !target.conditions.includes("deafened") &&
    (encounterDistance(state, source, target) ?? 0) <= 60);
}

export function sneakAttackDice(
  character: Pick<Character, "className" | "level">,
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  eligibleWeapon: boolean,
  mode: RollMode,
): number {
  if (character.className !== "rogue" || !eligibleWeapon || mode === "disadvantage") return 0;
  const threatened = mode === "advantage" || (target.kind !== attacker.kind && state.combatants.some((ally) =>
    ally.id !== attacker.id && ally.kind === attacker.kind && ally.hp > 0 && !ally.withdrawn &&
    !ally.conditions.some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterDistance(state, ally, target) ?? Infinity) <= 5,
  ));
  return threatened ? Math.ceil(character.level / 2) : 0;
}

export const incapacitatingConditions = new Set(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);
