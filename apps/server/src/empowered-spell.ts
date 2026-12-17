import { ReadiedSpellKeySchema, type Character, type CombatState, type PendingCombatReaction } from "@dnd/shared";
import {
   activeWard, attackHits, canEmpowerSpell, canLocateCombatant, canTakeCombatAction, canUseMetamagic, carefulSpellLimit, characterSpells, combatArmorClass,
  combatTargetBlocker, combatTurn, conditionCriticalOnHit, currentCombatant, encounterEffectDistance,
  isCombatTarget, parseDice, remainingSlots, rollDie, spellAreaDamageExpressions, spellAreaOrigins, spellAreaTargets,
   empoweredDiceLimit, globeBlocks, partySide, rayMetamagic, raySpell, readyMetamagicSpell, spellDamageExpression, spellRangeFeet, spellUsesZones, spendCombatAction, SPELLS,
   storedDamage, unprotectedMissileTargetIds, validPendingRays, validSaveFace, validateSpellGroupTargets,
} from "@dnd/rules-engine";

export type EmpoweredSpellPrompt = Extract<PendingCombatReaction, { kind: "empowered-spell" }>;

export function pendingEmpoweredDamage(combat: CombatState, caster: Character, prompt: EmpoweredSpellPrompt) {
  const { spell: key, slotLevel, metamagic, recipientId, zoneId, attack, carefulIds, heightenedTargetId, group, missiles, readied } = prompt;
  const source = readied ? combat.combatants.find(actor => actor.id === caster.id) : currentCombatant(combat);
  if (!combat.active || source?.id !== caster.id || source.kind !== "pc" || !canTakeCombatAction(source) || !caster.playerId ||
    prompt.targetId !== caster.id || prompt.attackerId !== caster.id || combat.turn?.pendingAttack) return null;
  if (prompt.rays) {
    const { rays } = prompt;
    const recipient = combat.combatants.find(actor => actor.id === recipientId);
    const used = rays.empoweredDiceUsed;
    if (used === undefined || used >= empoweredDiceLimit(caster) || !attack || !recipient || !isCombatTarget(recipient) ||
        rays.spell !== key || rays.slotLevel !== slotLevel || rays.readied !== readied || rays.targetIds[0] !== recipientId ||
        rayMetamagic(combat, rays) !== metamagic || zoneId || group || missiles || carefulIds || heightenedTargetId ||
        !validPendingRays(combat, rays, caster.id, caster) || !validSaveFace(attack) ||
        attack.total !== attack.natural + attack.modifier || !attackHits(attack, combatArmorClass(combat, recipient, source)) ||
        (prompt.uncannyDodge && (recipient.kind !== "pc" || !recipient.reactionSpent))) return null;
    const spell = raySpell(combat, caster, rays);
    const distance = encounterEffectDistance(combat, source, recipient) ?? (spell ? spellRangeFeet(spell) : null) ?? Infinity;
    const critical = attack.natural === 20 || conditionCriticalOnHit(recipient, distance);
    return storedEmpoweredRoll(key, caster.level, slotLevel, prompt.dice, critical);
  }
  if (!canEmpowerSpell(caster, key, metamagic, slotLevel, readied)) return null;
  if (readied && (combat.timeStop || !source.reactionSpent || source.concentration?.readiedTrigger ||
    !ReadiedSpellKeySchema.safeParse(key).success)) return null;
  const base = readied ? SPELLS[key] : characterSpells(caster).find(spell => spell.key === key);
  if (!base || (base.level ? slotLevel < base.level || !(readied ? caster.slotsUsed[slotLevel - 1] : remainingSlots(caster, slotLevel))
    : slotLevel !== 0)) return null;
  const spell = !metamagic ? base : readied ? readyMetamagicSpell(caster, base, metamagic, true)
    : canUseMetamagic(caster, base, metamagic, false, slotLevel);
  if (!spell || (!readied && !spendCombatAction(combatTurn(combat), spell).ok)) return null;
  if (Boolean(carefulIds) !== (metamagic === "careful") ||
     (heightenedTargetId && metamagic !== "heightened")) return null;

  if (missiles) {
    if (spell.key !== "magic_missile" || group || recipientId || zoneId || attack || prompt.uncannyDodge ||
        validateSpellGroupTargets(combat, caster, spell, slotLevel, missiles.targetIds, undefined, readied)) return null;
    const protectedIds = new Map(missiles.protection.map(ward => [ward.targetId, ward.blockedBy]));
    if (protectedIds.size !== missiles.protection.length ||
        missiles.protection.some(ward => !missiles.targetIds.includes(ward.targetId))) return null;
    let affected = false;
    for (const id of new Set(missiles.targetIds)) {
      const target = combat.combatants.find(actor => actor.id === id)!;
      const blockedBy = protectedIds.get(id);
      if (globeBlocks(combat, source.zoneId, target.zoneId, spell.level) !== (blockedBy === "Globe of Invulnerability") ||
          (blockedBy === "Sanctuary" && (partySide(source) === partySide(target) || !activeWard(combat, target, "sanctuary")))) return null;
      affected ||= !blockedBy && !target.shielded;
    }
    return affected ? storedDamage(spellDamageExpression(spell, caster.level, slotLevel) ?? "", prompt.dice) : null;
  }
  if (group) {
    if (spell.key !== "acid_splash" || recipientId || zoneId || attack || prompt.uncannyDodge ||
      validateSpellGroupTargets(combat, caster, spell, slotLevel, group.selected, undefined, readied)) return null;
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
  const critical = attack && (attack.natural === 20 || conditionCriticalOnHit(recipient, distance ?? range ?? Infinity));
  return storedEmpoweredRoll(key, caster.level, slotLevel, prompt.dice, Boolean(critical));
}

function storedEmpoweredRoll(key: EmpoweredSpellPrompt["spell"], level: number, slotLevel: number, dice: number[], critical: boolean) {
  const expression = spellDamageExpression(SPELLS[key], level, slotLevel);
  if (!expression) return null;
  if (!critical) return storedDamage(expression, dice);
  const parsed = parseDice(expression);
  if (!parsed) return null;
  return storedDamage(`${parsed.count * 2}d${parsed.sides}${parsed.modifier < 0 ? parsed.modifier : `+${parsed.modifier}`}`, dice);
}

export function resolveEmpoweredDamage(caster: Character, roll: NonNullable<ReturnType<typeof pendingEmpoweredDamage>>, indices: number[], alreadyRerolled = 0) {
  if (!indices.length) return roll;
  const chosen = new Set(indices);
  const limit = empoweredDiceLimit(caster) - alreadyRerolled;
  if (chosen.size !== indices.length || chosen.size > limit || indices.some(index => index >= roll.count)) return null;
  const rolls = roll.rolls.map((face, index) => chosen.has(index) ? rollDie(roll.sides) : face);
  return { ...roll, rolls, total: rolls.reduce((sum, face) => sum + face, roll.modifier) };
}

export function empoweredMissileDice(combat: CombatState, prompt: EmpoweredSpellPrompt) {
  const { missiles } = prompt;
  return missiles && unprotectedMissileTargetIds(missiles.targetIds, missiles.protection)
    .map(id => combat.combatants.find(actor => actor.id === id));
}
