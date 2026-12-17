import type { Character, CombatState, PendingCombatReaction } from "@dnd/shared";
import {
  abilityModifier, activeWard, attackHits, canEmpowerSpell, canLocateCombatant, canTakeCombatAction, canUseMetamagic, carefulSpellLimit, characterSpells, combatArmorClass,
  combatTargetBlocker, combatTurn, conditionCriticalOnHit, currentCombatant, encounterEffectDistance,
  isCombatTarget, parseDice, remainingSlots, rollDie, spellAreaDamageExpressions, spellAreaOrigins, spellAreaTargets,
  globeBlocks, partySide, spellDamageExpression, spellRangeFeet, spellUsesZones, spendCombatAction, SPELLS, storedDamage, validateSpellGroupTargets,
} from "@dnd/rules-engine";

export type EmpoweredSpellPrompt = Extract<PendingCombatReaction, { kind: "empowered-spell" }>;

export function pendingEmpoweredDamage(combat: CombatState, caster: Character, prompt: EmpoweredSpellPrompt) {
  const { spell: key, slotLevel, metamagic, recipientId, zoneId, attack, carefulIds, heightenedTargetId, group } = prompt;
  const source = currentCombatant(combat);
  if (!combat.active || source?.id !== caster.id || !canTakeCombatAction(source) || !caster.playerId ||
    prompt.targetId !== caster.id || prompt.attackerId !== caster.id || combat.turn?.pendingAttack ||
    !canEmpowerSpell(caster, key, metamagic, slotLevel)) return null;
  const base = characterSpells(caster).find(spell => spell.key === key);
  if (!base || (base.level ? slotLevel < base.level || !remainingSlots(caster, slotLevel) : slotLevel !== 0)) return null;
  const spell = metamagic ? canUseMetamagic(caster, base, metamagic, false, slotLevel) : base;
  if (!spell || !spendCombatAction(combatTurn(combat), spell).ok) return null;
  if (Boolean(carefulIds) !== (metamagic === "careful") ||
     (heightenedTargetId && metamagic !== "heightened")) return null;

  if (group) {
    if (spell.key !== "acid_splash" || recipientId || zoneId || attack || prompt.uncannyDodge ||
      validateSpellGroupTargets(combat, caster, spell, slotLevel, group.selected)) return null;
    const affected = new Set(group.affected);
    const ordered = group.selected.filter(id => affected.has(id));
    if (ordered.length !== group.affected.length || ordered.some((id, index) => id !== group.affected[index])) return null;
    const canChoose = (id: string) => group.selected.includes(id) && combat.combatants.some(actor =>
      actor.id === id && canLocateCombatant(combat, source, actor));
    const heightened = heightenedTargetId ?? (group.selected.length === 1 ? group.selected[0] : "");
    if ((metamagic === "heightened" && !canChoose(heightened)) ||
      (carefulIds && (!carefulIds.length || carefulIds.length > carefulSpellLimit(caster) ||
        new Set(carefulIds).size !== carefulIds.length || !carefulIds.every(canChoose)))) return null;
    for (const id of group.selected) {
      const target = combat.combatants.find(actor => actor.id === id)!;
      const blocked = globeBlocks(combat, source.zoneId, target.zoneId, spell.level);
      if (affected.has(id) ? blocked : !blocked &&
        !(partySide(source) !== partySide(target) && activeWard(combat, target, "sanctuary"))) return null;
    }
    return storedDamage(spellDamageExpression(spell, caster.level, slotLevel) ?? "", prompt.dice);
  }
  if (spell.group) return null;
  const recipient = combat.combatants.find(actor => actor.id === recipientId);
  if (zoneId) {
    if (recipientId || attack || prompt.uncannyDodge || !spellUsesZones(spell) ||
      !spellAreaOrigins(combat, source, spell).some(zone => zone.id === zoneId)) return null;
    const targets = spellAreaTargets(combat, zoneId, spell, slotLevel);
    const canChoose = (id: string) => targets.some(actor => actor.id === id &&
      (actor.id === source.id || canLocateCombatant(combat, source, actor)));
    if ((metamagic === "heightened" && (!heightenedTargetId || !canChoose(heightenedTargetId))) ||
      (carefulIds && (!carefulIds.length || carefulIds.length > carefulSpellLimit(caster) ||
        new Set(carefulIds).size !== carefulIds.length || !carefulIds.every(canChoose)))) return null;
    const [part, ...others] = spellAreaDamageExpressions(spell, caster.level, slotLevel);
    return part && !others.length ? storedDamage(part.expression, prompt.dice) : null;
  }

  if (!recipient || carefulIds || (heightenedTargetId && heightenedTargetId !== recipient.id) ||
    !isCombatTarget(recipient) || combatTargetBlocker(combat, source, recipient, spell) ||
    (attack && (attack.total !== attack.natural + attack.modifier ||
      !attackHits(attack, combatArmorClass(combat, recipient, source)))) ||
    Boolean(attack) !== (spell.resolution === "attack") ||
    (prompt.uncannyDodge && (!attack || recipient.kind !== "pc" || !recipient.reactionSpent))) return null;
  const distance = encounterEffectDistance(combat, source, recipient);
  const range = spellRangeFeet(spell);
  if (distance !== null && range !== null && distance > range) return null;
  const expression = spellDamageExpression(SPELLS[key], caster.level, slotLevel);
  if (!expression) return null;
  if (!attack || !(attack.natural === 20 || conditionCriticalOnHit(recipient, distance ?? range ?? Infinity))) {
    return storedDamage(expression, prompt.dice);
  }
  const parsed = parseDice(expression);
  if (!parsed) return null;
  return storedDamage(`${parsed.count * 2}d${parsed.sides}${parsed.modifier < 0 ? parsed.modifier : `+${parsed.modifier}`}`, prompt.dice);
}

export function resolveEmpoweredDamage(caster: Character, roll: NonNullable<ReturnType<typeof pendingEmpoweredDamage>>, indices: number[]) {
  if (!indices.length) return roll;
  const chosen = new Set(indices);
  const limit = Math.max(1, abilityModifier(caster.abilities.cha));
  if (chosen.size !== indices.length || chosen.size > limit || indices.some(index => index >= roll.count)) return null;
  const rolls = roll.rolls.map((face, index) => chosen.has(index) ? rollDie(roll.sides) : face);
  return { ...roll, rolls, total: rolls.reduce((sum, face) => sum + face, roll.modifier) };
}
