import { characterSupplies, type Character, type Combatant, type CombatState, type PartyScenes } from "@dnd/shared";
import { abilityModifier, type RollMode } from "./dice";
import { encounterDistance, encounterEffectDistance } from "./encounter-layout";
import { combatConditions } from "./spell-conditions";
import { remainingSlots, spellSlotsFor } from "./spells";
import { healHero, lifeAtZero } from "./vitality";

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

export function actionSurgeRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "fighter" || character.level < 2) return 0;
  return Math.max(0, (character.level >= 17 ? 2 : 1) - (character.supplies?.actionSurgeSpent ?? 0));
}

export function spendActionSurge(character: Character): Character | null {
  if (character.hp <= 0 || !actionSurgeRemaining(character)) return null;
  const supplies = characterSupplies(character);
  return {
    ...character, supplies: {
      ...supplies, revision: supplies.revision + 1, actionSurgeSpent: (supplies.actionSurgeSpent ?? 0) + 1,
    },
  };
}

export function layOnHandsRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  return character.className === "paladin" ? Math.max(0, 5 * character.level - (character.supplies?.layOnHandsSpent ?? 0)) : 0;
}

export function kiRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "monk" || character.level < 2) return 0;
  return Math.max(0, character.level - (character.supplies?.kiSpent ?? 0));
}

export function spendKi(character: Character): Character | null {
  if (character.hp <= 0 || !kiRemaining(character)) return null;
  const supplies = characterSupplies(character);
  return { ...character, supplies: { ...supplies, revision: supplies.revision + 1, kiSpent: (supplies.kiSpent ?? 0) + 1 } };
}

export function channelDivinityUses(level: number): number {
  return level >= 18 ? 3 : level >= 6 ? 2 : level >= 2 ? 1 : 0;
}

export function channelDivinityRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "cleric") return 0;
  return Math.max(0, channelDivinityUses(character.level) - (character.supplies?.channelDivinitySpent ?? 0));
}

/** The encounter catalog uses SRD XP awards as its CR lookup. */
export function destroyUndeadThreshold(level: number): { cr: string; xp: number } | undefined {
  if (level >= 17) return { cr: "4", xp: 1100 };
  if (level >= 14) return { cr: "3", xp: 700 };
  if (level >= 11) return { cr: "2", xp: 450 };
  if (level >= 8) return { cr: "1", xp: 200 };
  if (level >= 5) return { cr: "1/2", xp: 100 };
}

export function divineSmiteSlots(character: Character): number[] {
  if (character.className !== "paladin" || character.level < 2) return [];
  return spellSlotsFor(character.className, character.level)
    .map((_, index) => index + 1)
    .filter((level) => remainingSlots(character, level) > 0);
}

export function divineSmiteDice(slotLevel: number, critical: boolean, creatureType?: string): number {
  const bonus = creatureType === "undead" || creatureType === "fiend" ? 1 : 0;
  return (Math.min(5, slotLevel + 1) + bonus) * (critical ? 2 : 1);
}

export function layOnHands(caster: Character, target: Character, points: number) {
  if (caster.hp <= 0 || !Number.isInteger(points) || points < 1 || points > layOnHandsRemaining(caster)) {
    return { ok: false as const, error: "The paladin does not have enough Lay on Hands points available." };
  }
  if (lifeAtZero(target)?.status === "dead" || points > target.maxHp - target.hp) {
    return { ok: false as const, error: "Choose a living hero and spend no more than their missing hit points." };
  }
  const supplies = characterSupplies(caster);
  const updated = {
    ...caster, supplies: {
      ...supplies, revision: supplies.revision + 1, layOnHandsSpent: (supplies.layOnHandsSpent ?? 0) + points,
    },
  };
  const healed = healHero(caster.id === target.id ? updated : target, points);
  return { ok: true as const, caster: caster.id === target.id ? healed : updated, target: healed };
}

export function layOnHandsTargets(state: CombatState, source: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.kind === "pc" && !target.withdrawn &&
    target.hp < target.maxHp && lifeAtZero(target)?.status !== "dead" &&
    (encounterEffectDistance(state, source, target) ?? 0) <= 5);
}

export function samePartyScene(caster: Character, target: Character, scenes?: PartyScenes): boolean {
  if (caster.id === target.id || !scenes?.length) return true;
  const casterId = caster.playerId;
  const targetId = target.playerId;
  return Boolean(casterId && targetId && scenes.some(({ playerIds }) =>
    playerIds.includes(casterId) && playerIds.includes(targetId)));
}

export function inspirationTargets(state: CombatState, source: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.kind === "pc" && target.id !== source.id &&
    target.hp > 0 && !target.withdrawn && !target.inspiration && !combatConditions(target).includes("deafened") &&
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
    !combatConditions(ally).some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, ally, target) ?? Infinity) <= 5,
  ));
  return threatened ? Math.ceil(character.level / 2) : 0;
}

export const incapacitatingConditions = new Set(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);
