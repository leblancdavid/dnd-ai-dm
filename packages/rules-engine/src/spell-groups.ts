import type { Ability, Character, Combatant, CombatState } from "@dnd/shared";
import {
  auraOfProtectionBonus,
  automaticallyFailsCombatSave, clearMockery, combatActionTargets, combatArmorClass, combatAttackMode, combatSaveMode,
  combatTargetBlocker, conditionCriticalOnHit, consumeAttackAdvantages, consumeTrueStrike, currentCombatant, describeDamageEffects, heal, rangedAttackThreatened,
  damageForSavingThrow, randomId, resolveCombatDamage, resolveConditionSpell, spellAreaOrigins, spellAreaTargets, useLegendaryResistance, type DamageEffects,
} from "./combat";
import { defaultRng, rollAttack, savingThrow, type Rng } from "./dice";
import { encounterCoverBonus, encounterEffectDistance } from "./encounter-layout";
import {
  spellAttackBonus, spellcastingModifier, spellDamageExpression, spellDamageRoll, spellDartRolls, spellHealingRoll,
  spellRangeFeet, spellSaveDC, spellTargetCount, type Spell,
} from "./spells";
import { revealCombatant } from "./stealth";
import { lifeAtZero } from "./vitality";
import { reconcileSpellConditions } from "./spell-conditions";
import { monsterStats } from "./bestiary";

export function spellChainSecondaryTargets(state: CombatState, spell: Spell, primary: Combatant): Combatant[] {
  if (spell.group?.kind !== "chain" || !state.layout) return [];
  const { jumpFeet } = spell.group;
  return combatActionTargets(state, { ...spell, requiresSight: false }).filter((target) =>
    target.id !== primary.id && (encounterEffectDistance(state, primary, target) ?? Infinity) <= jumpFeet);
}

export function validateSpellGroupTargets(
  state: CombatState, caster: Character, spell: Spell, slotLevel: number, targetIds: string[], zoneId?: string,
) {
  const actor = currentCombatant(state);
  if (!actor || actor.id !== caster.id || !spell.group) return "Choose a spell that accepts a target group.";
  const max = spellTargetCount(spell, caster.level, slotLevel);
  const multipleHits = spell.group.kind === "rays" || spell.group.kind === "darts";
  if (multipleHits && targetIds.length !== max) {
    return `Assign a target to each of the ${max} ${spell.group.kind === "darts" ? "darts" : "spell attacks"}.`;
  }
  if (targetIds.length < 1 || targetIds.length > max) return `Choose between 1 and ${max} targets.`;
  if (!multipleHits && new Set(targetIds).size !== targetIds.length) return "Choose each creature only once.";
  if (spell.areaRadiusFeet && !spellAreaOrigins(state, actor, spell).some(({ id }) => id === zoneId)) {
    return `Choose a center zone within ${spell.range} for ${spell.name}.`;
  }
  if (!spell.areaRadiusFeet && zoneId !== undefined) return `${spell.name} does not target a zone.`;
  const area = zoneId === undefined ? undefined : new Set(spellAreaTargets(state, zoneId, spell).map(({ id }) => id));
  const range = spellRangeFeet(spell);
  if (range === null) return "This spell has no supported range.";
  const primary = spell.group.kind === "chain" ? state.combatants.find(({ id }) => id === targetIds[0]) : undefined;
  const secondary = primary ? new Set(spellChainSecondaryTargets(state, spell, primary).map(({ id }) => id)) : undefined;
  for (const [index, id] of targetIds.entries()) {
    const target = state.combatants.find((candidate) => candidate.id === id);
    if (!target) return "Choose a creature in this encounter.";
    if (index > 0 && secondary && spell.group.kind === "chain") {
      if (!secondary.has(id)) return `Choose a secondary target within ${spell.group.jumpFeet} feet of the first in a positioned encounter.`;
      continue;
    }
    const blocked = combatTargetBlocker(state, actor, target, spell);
    if (blocked) return blocked;
    if (area ? !area.has(id) : (encounterEffectDistance(state, actor, target) ?? 0) > range) {
      return `${target.name} is outside ${spell.name}'s ${area ? "area" : "range"}.`;
    }
  }
  if (spell.group.kind === "adjacent" && targetIds.length === 2) {
    const first = state.combatants.find(({ id }) => id === targetIds[0])!;
    const second = state.combatants.find(({ id }) => id === targetIds[1])!;
    if ((encounterEffectDistance(state, first, second) ?? Infinity) > 5) {
      return "Choose two creatures within 5 feet of each other in a positioned encounter, or choose one creature.";
    }
  }
  if (spell.group.kind === "cluster" && spell.group.spreadFeet !== undefined && targetIds.length > 1) {
    const { spreadFeet } = spell.group;
    const targets = targetIds.map((id) => state.combatants.find((actor) => actor.id === id)!);
    if (targets.some((target, index) => targets.slice(index + 1).some((other) =>
      (encounterEffectDistance(state, target, other) ?? Infinity) > spreadFeet))) {
      return `Choose targets within ${spreadFeet} feet of one another in a positioned encounter.`;
    }
  }
}

interface TargetResult extends DamageEffects {
  name: string;
  targetId: string;
  summary: string;
  attack?: ReturnType<typeof rollAttack>;
  save?: ReturnType<typeof savingThrow> | null;
  damage?: number;
  hp: number;
}

export function resolveSpellGroup(
  state: CombatState, caster: Character, spell: Spell, slotLevel: number, targetIds: string[],
  saveModifier: (target: Combatant, ability: Ability) => number, advantage = false, rng: Rng = defaultRng, zoneId?: string,
  condition?: "blinded" | "deafened",
) {
  const error = validateSpellGroupTargets(state, caster, spell, slotLevel, targetIds, zoneId);
  if (error) return { ok: false as const, error };
  if (condition && spell.key !== "blindness_deafness") return { ok: false as const, error: `${spell.name} does not choose a condition.` };
  if (spell.key === "heroism" && spell.concentration) {
    const source = currentCombatant(state)!;
    const id = randomId();
    const concentration = {
      id, spell: spell.concentration.spell, targetId: targetIds[0],
      expiresRound: state.round + spell.concentration.rounds, saveModifier: saveModifier(source, "con"),
    };
    const effect = { sourceId: source.id, concentrationId: id, amount: Math.max(0, spellcastingModifier(caster) ?? 0) };
    const selected = new Set(targetIds);
    const combatants = state.combatants.map((actor) => ({
      ...actor,
      ...(actor.id === source.id && { concentration }),
      ...(selected.has(actor.id) && { heroism: [...(actor.heroism ?? []), effect] }),
    }));
    return {
      ok: true as const, state: reconcileSpellConditions({ ...state, combatants }), damageRoll: null, healing: null,
      targets: combatants.filter(({ id }) => selected.has(id)).map(({ id, name, hp }) => ({
        name, targetId: id, hp, summary: `${name} is protected from fear and can gain ${effect.amount} temporary HP at the start of each turn.`,
      })),
    };
  }
  if (spell.condition) {
    const actor = currentCombatant(state)!;
    const dc = spellSaveDC(caster);
    const targets = targetIds.map((id) => state.combatants.find((candidate) => candidate.id === id)!);
    const resolved = dc === null ? null : resolveConditionSpell(state, actor, spell, targets, dc, saveModifier,
      saveModifier(actor, "con"), rng, condition);
    if (!resolved) return { ok: false as const, error: `${spell.name}'s condition could not be applied.` };
    return { ok: true as const, ...resolved, damageRoll: null, healing: null };
  }
  if (spell.group?.kind === "darts" && spell.damage) {
    const { damageRoll, rolls } = spellDartRolls(spell, caster.level, slotLevel, rng);
    const allocations = new Map<string, { count: number; total: number }>();
    const dartRolls = targetIds.map((targetId, index) => {
      const target = state.combatants.find((actor) => actor.id === targetId)!;
      const roll = rolls[index];
      const { count, total } = allocations.get(targetId) ?? { count: 0, total: 0 };
      allocations.set(targetId, { count: count + 1, total: total + roll.total });
      return { targetId, name: target.name, roll, blocked: Boolean(target.shielded) };
    });
    const updated = new Map<string, Combatant>();
    const targets: TargetResult[] = [];
    for (const [id, { count, total }] of allocations) {
      const target = state.combatants.find((actor) => actor.id === id)!;
      const hit = resolveCombatDamage(target, target.shielded ? 0 : total, false, rng, spell.damageType, state);
      updated.set(id, hit.target);
      const outcome = target.shielded ? "blocked by Shield" : `${hit.damage} ${spell.damageType} damage`;
      targets.push({
        name: target.name, targetId: id, hp: hit.target.hp, damage: hit.damage,
        concentration: hit.concentration, fortitude: hit.fortitude, absorbed: hit.absorbed,
        summary: `${target.name}: ${count} ${count === 1 ? "dart" : "darts"}, ${outcome}.${describeDamageEffects(target.name, hit, target.kind === "monster")}`,
      });
    }
    return {
      ok: true as const, state: { ...state, combatants: state.combatants.map((actor) => updated.get(actor.id) ?? actor) },
      targets, damageRoll, dartRolls, healing: null,
    };
  }
  const damageRoll = spell.resolution === "save" ? spellDamageRoll(spell, caster.level, slotLevel, rng) : null;
  const healing = spell.resolution === "heal" ? spellHealingRoll(spell, slotLevel, spellcastingModifier(caster) ?? 0, rng) : null;
  const attackDamage = spell.resolution === "attack" ? spellDamageExpression(spell, caster.level, slotLevel) : null;
  const bonus = spellAttackBonus(caster);
  const dc = spellSaveDC(caster);
  let next = state;
  const targets: TargetResult[] = [];
  for (const id of targetIds) {
    const target = next.combatants.find((actor) => actor.id === id)!;
    const source = currentCombatant(next)!;
    const result = { targetId: id, name: target.name, hp: target.hp };
    let affected = target;
    if (attackDamage && bonus !== null) {
      if (target.hp === 0 && (target.kind === "monster" || lifeAtZero(target)?.status === "dead")) {
        targets.push({ ...result, summary: `${target.name} is already down.` });
        continue;
      }
      const distance = encounterEffectDistance(next, source, target) ?? spellRangeFeet(spell);
      const downed = target.kind === "pc" && target.hp === 0;
      const attack = rollAttack({
        attackBonus: bonus, targetAc: combatArmorClass(next, target, source), damage: attackDamage,
        mode: combatAttackMode(source, target, advantage || downed,
          spell.attackType === "ranged" && rangedAttackThreatened(next, source), distance, next),
        criticalOnHit: conditionCriticalOnHit(target, distance ?? Infinity), rng,
      });
      const hit = resolveCombatDamage(consumeAttackAdvantages(next, source, target), attack.damage?.total ?? 0, attack.critical, rng, spell.damageType, next);
      affected = hit.target;
      const summary = `${target.name}: ${attack.attack.total}${target.kind === "pc" ? ` vs AC ${attack.targetAc}` : ""} — ${attack.hit
        ? `${attack.critical ? "critical hit" : "hit"} for ${hit.damage} damage` : "miss"}.${describeDamageEffects(target.name, hit, target.kind === "monster")}`;
      targets.push({ ...result, hp: affected.hp, attack, damage: hit.damage, concentration: hit.concentration,
        fortitude: hit.fortitude, absorbed: hit.absorbed, summary });
      next = { ...next, combatants: next.combatants.map((actor) => actor.id === source.id
        ? clearMockery(revealCombatant(consumeTrueStrike(next, actor, target))) : actor) };
    } else if (damageRoll && spell.saveAbility && dc !== null) {
      const ability = spell.saveAbility;
      const primary = spell.group?.kind === "chain" && id !== targetIds[0]
        ? next.combatants.find(({ id }) => id === targetIds[0]) : undefined;
      const cover = ability === "dex" ? encounterCoverBonus(next, primary ?? source, target) : 0;
      const rolled = automaticallyFailsCombatSave(target, ability) ? null : savingThrow({
        modifier: saveModifier(target, ability) + cover + auraOfProtectionBonus(next, target),
        dc, mode: combatSaveMode(target, ability, "spell"), rng,
      });
       const resisted = useLegendaryResistance(target, rolled,
         !spell.damageType || !monsterStats(target)?.damageImmunities?.includes(spell.damageType));
       const { save, success } = resisted;
       const dealt = damageForSavingThrow(target, ability, damageRoll.total, success, spell.halfOnSave);
       const hit = resolveCombatDamage(resisted.target, dealt, false, rng, spell.damageType, next);
      affected = hit.target;
       const check = resisted.legendaryResistance ? "save succeeds with Legendary Resistance"
         : target.kind === "monster" ? (success ? "save succeeds" : "save fails")
        : save ? `${save.total} vs DC ${dc}` : `automatic failure vs DC ${dc}`;
      const summary = `${target.name}: ${ability.toUpperCase()} ${check}, ${hit.damage} damage.${describeDamageEffects(target.name, hit, target.kind === "monster")}`;
      targets.push({ ...result, hp: affected.hp, save, damage: hit.damage, concentration: hit.concentration,
        fortitude: hit.fortitude, absorbed: hit.absorbed, summary });
    } else if (healing) {
      affected = heal(target, healing.total);
      targets.push({ ...result, hp: affected.hp, summary: `${target.name} regains ${affected.hp - target.hp} HP.` });
    } else {
      return { ok: false as const, error: `${spell.name}'s group effect is not implemented.` };
    }
    next = reconcileSpellConditions({ ...next, combatants: next.combatants.map((actor) => actor.id === id ? affected : actor) });
  }
  return { ok: true as const, state: next, targets, damageRoll, healing };
}
