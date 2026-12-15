import type { Character, CombatState } from "@dnd/shared";
import { attackHits, defaultRng, formatModifier, rollAttackDamage, rollD20, type Rng } from "./dice";
import {
  canTakeCombatAction, clearMockery, combatArmorClass, combatAttackMode, combatTurn, conditionCriticalOnHit,
  consumeAttackAdvantages, consumeTrueStrike, currentCombatant, describeDamageEffects, isCombatTarget, pendingCombatReaction,
  resolveCombatDamage, spellRollModifier, spendBonusAction, spendCombatAction,
} from "./combat";
import { encounterCoverBonus, encounterEffectDistance, isHiddenFrom, isSilenced, zoneDistance } from "./encounter-layout";
import { hasHalflingLuck } from "./lineages";
import { SPELLS, spellAttackBonus, spellcastingModifier, spendSpellSlot } from "./spells";
import { breakInvisibility } from "./spell-conditions";
import { revealCombatant } from "./stealth";

export const SPIRITUAL_WEAPON_MOVEMENT = 20;
export const SPIRITUAL_WEAPON_RANGE = 60;

export function activeSpiritualWeapon(state: CombatState, actor = currentCombatant(state)) {
  return actor?.spiritualWeapon && actor.spiritualWeapon.expiresRound > state.round ? actor.spiritualWeapon : undefined;
}

export function resolveSpiritualWeapon(
  state: CombatState, caster: Character, input: { moving: boolean; zoneId?: string; targetId?: string; slotLevel?: number },
  rng: Rng = defaultRng,
) {
  const actor = currentCombatant(state);
  const spell = SPELLS.spiritual_weapon;
  if (!state.active || !actor || actor.id !== caster.id || !canTakeCombatAction(actor) || pendingCombatReaction(state)) {
    return { ok: false as const, error: "The active caster must be able to act." };
  }
  const weapon = activeSpiritualWeapon(state, actor);
  if (input.moving && (!weapon || input.slotLevel !== undefined)) {
    return { ok: false as const, error: "There is no active Spiritual Weapon to move without a slot." };
  }
  if (!input.moving && (actor.rage || actor.wildShape || isSilenced(state, actor))) {
    return { ok: false as const, error: "The caster cannot cast Spiritual Weapon right now." };
  }
  const turn = combatTurn(state);
  const budget = input.moving ? spendBonusAction(turn) : spendCombatAction(turn, spell);
  if (!budget.ok) return budget;
  const slotLevel = weapon && input.moving ? weapon.slotLevel : input.slotLevel ?? spell.level;
  if (slotLevel < spell.level) return { ok: false as const, error: "Choose a slot of level 2 or higher." };
  const target = state.combatants.find(({ id }) => id === input.targetId);
  if (input.targetId && (!target || !isCombatTarget(target) || target.id === actor.id || isHiddenFrom(target, actor))) {
    return { ok: false as const, error: "Choose a reachable combatant." };
  }
  const from = input.moving ? weapon?.zoneId : actor.zoneId;
  const zoneId = input.zoneId ?? target?.zoneId ?? from;
  if (state.layout) {
    if (!from || !zoneId || zoneDistance(state.layout, from, zoneId, true) >
      (input.moving ? SPIRITUAL_WEAPON_MOVEMENT : SPIRITUAL_WEAPON_RANGE)) {
      return { ok: false as const, error: "Choose a clear zone within the weapon's placement or movement range." };
    }
    if (target && (encounterEffectDistance(state, { ...actor, zoneId }, target) ?? Infinity) > 5) {
      return { ok: false as const, error: "Choose a target within 5 feet of the weapon." };
    }
  } else if (input.zoneId) return { ok: false as const, error: "This encounter does not use zones." };
  const spend = input.moving ? undefined : spendSpellSlot(caster, slotLevel);
  if (spend && !spend.ok) return spend;
  const revealed = input.moving && !target ? actor : revealCombatant(breakInvisibility(actor));
  const wielding = target ? clearMockery(consumeTrueStrike(state, revealed, target)) : revealed;
  const holder = { ...wielding, spiritualWeapon: { zoneId, slotLevel, expiresRound: input.moving ? weapon!.expiresRound : state.round + 10 } };
  let next = { ...state, turn: budget.turn, combatants: state.combatants.map((candidate) => candidate.id === actor.id ? holder : candidate) };
  const summary = `${caster.name} ${input.moving ? "directs" : "casts"} Spiritual Weapon.`;
  if (!target) return { ok: true as const, state: next, caster: spend?.character, summary };
  const mode = combatAttackMode(actor, target, false, false, 5, state);
  const modifier = (spellAttackBonus(caster) ?? 0) + spellRollModifier(state, actor, rng);
  const roll = rollD20(modifier, mode, rng, undefined, hasHalflingLuck(actor.lineage));
  const ac = combatArmorClass(state, target) + encounterCoverBonus(state, { ...actor, zoneId }, target);
  const landed = attackHits(roll, ac);
  const critical = landed && (roll.natural === 20 || conditionCriticalOnHit(target, 5));
  const attack = { attack: roll, targetAc: ac, hit: landed, critical, criticalMiss: roll.natural === 1 };
  const defended = consumeAttackAdvantages(state, actor, target);
  next = { ...next, combatants: next.combatants.map((candidate) => candidate.id === target.id ? defended : candidate) };
  if (!landed) return { ok: true as const, state: next, caster: spend?.character, attack, summary: `${summary} It misses ${target.name}.` };
  const dice = 1 + Math.floor((slotLevel - 2) / 2);
  const damage = rollAttackDamage(`${dice}d8${formatModifier(spellcastingModifier(caster) ?? 0)}`, critical, rng);
  const hit = resolveCombatDamage(defended, damage.total, critical, rng, "force", next);
  next = { ...next, combatants: next.combatants.map((candidate) => candidate.id === target.id ? hit.target : candidate) };
  return { ok: true as const, state: next, caster: spend?.character, attack, damage,
    summary: `${summary} It hits ${target.name} for ${hit.damage} force damage.${describeDamageEffects(target.name, hit)}` };
}
