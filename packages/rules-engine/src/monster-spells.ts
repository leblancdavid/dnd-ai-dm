import type { Combatant, CombatState } from "@dnd/shared";
import { isUndeadOrConstruct, type Monster } from "./bestiary";
import { canSeeCombatant, encounterEffectDistance, hasClearPath, isHiddenFrom } from "./encounter-layout";
import { SPELLS, spellRangeFeet, spellUsesZones, type Spell } from "./spells";

export interface MonsterSpellChoice {
  spell: Spell;
  target: Combatant;
  slotLevel: number;
}

function monsterCastLevel(caster: Combatant, stats: Monster, spell: Spell): number | null {
  if (spell.level === 0) return 0;
  const index = stats.spellcasting?.slots.findIndex((maximum, index) =>
    index + 1 >= spell.level && (caster.monsterSlotsUsed?.[index] ?? 0) < maximum) ?? -1;
  return index < 0 ? null : index + 1;
}

export function monsterSlotsAfterCast(caster: Combatant, slotLevel: number): number[] | undefined {
  if (slotLevel === 0) return caster.monsterSlotsUsed;
  const used = [...(caster.monsterSlotsUsed ?? [])];
  while (used.length < slotLevel) used.push(0);
  used[slotLevel - 1] += 1;
  return used;
}

export function monsterSpellOptions(
  state: CombatState, caster: Combatant, stats: Monster, heroes: Combatant[],
): MonsterSpellChoice[] {
  const options: MonsterSpellChoice[] = [];
  if (!stats.spellcasting || state.turn?.monsterAttacks) return options;
  for (const key of stats.spellcasting.prepared) {
    const spell = SPELLS[key];
    if (spell.group && !spell.condition) continue;
    const bonus = spell.castingTime === "bonus action";
    if (bonus ? state.turn?.bonusSpell || state.turn?.bonusActionUsed : state.turn?.action) continue;
    if (spell.level > 0 && !bonus && state.turn?.bonusSpell) continue;
    const slotLevel = monsterCastLevel(caster, stats, spell);
    const range = spellRangeFeet(spell);
    if (slotLevel === null || range === null) continue;
    const reachable = (target: Combatant) => hasClearPath(state, caster, target) &&
      (encounterEffectDistance(state, caster, target) ?? 0) <= range &&
      (spell.requiresSight ? canSeeCombatant(state, caster, target) : !isHiddenFrom(target, caster));

    if (key === "shield_of_faith" && !caster.concentration) {
      options.push({ spell, target: caster, slotLevel });
    } else if (spell.resolution === "heal") {
      const target = state.combatants
        .filter((candidate) => candidate.kind === caster.kind && candidate.hp > 0 && !candidate.withdrawn &&
          candidate.hp <= candidate.maxHp / 2 && !isUndeadOrConstruct(candidate) && reachable(candidate))
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (target) options.push({ spell, target, slotLevel });
    } else if (!spellUsesZones(spell) && (spell.resolution === "attack" || spell.resolution === "save" || (spell.condition && !caster.concentration))) {
      for (const target of heroes.filter(reachable)) options.push({ spell, target, slotLevel });
    }
  }
  return options;
}
