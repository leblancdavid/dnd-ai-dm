import type { Character, Combatant, CombatState } from "@dnd/shared";
import { characterWeapon } from "./character";
import { ammunitionStatus } from "./market";
import { loadDisadvantage } from "./load";
import {
  canTakeCombatAction,
  combatTargetBlocker,
  combatTurn,
  currentCombatant,
  isCombatTarget,
  meleeApproach,
  pendingCombatReaction,
  rangedAttackThreatened,
  spendCombatAction,
  spendWeaponAttack,
} from "./combat";
import { encounterEffectDistance, mountedSteed, underwaterDisadvantage, weaponDistanceLimit } from "./encounter-layout";
import { huntersPrey } from "./martial";
import { canCastInForm, characterSpells, mysticArcanumStatus, spellRangeFeet, spellSlotCapacity, spellUsesZones, supportsCombatSpell, type Spell } from "./spells";

export function combatSpellSlotLevels(character: Character, spell: Spell): number[] {
  if (!spell.level) return [];
  const arcanum = mysticArcanumStatus(character, spell);
  if (arcanum) return arcanum === "available" ? [spell.level] : [];
  return spellSlotCapacity(character).flatMap((maximum, index) => {
    const level = index + 1;
    return level >= spell.level && maximum > (character.slotsUsed[index] ?? 0) ? [level] : [];
  });
}

export function hordeBreakerTargets(state: CombatState, hero: Character, attacker: Combatant) {
  const turn = combatTurn(state);
  const trigger = turn.hordeBreaker;
  const first = state.combatants.find(actor => actor.id === trigger?.targetId);
  if (!state.active || !state.layout || !trigger || !first || turn.hordeBreakerSpent || turn.slowed || turn.control ||
    currentCombatant(state)?.id !== attacker.id || huntersPrey(hero) !== "horde_breaker" ||
    !canTakeCombatAction(attacker)) return [];
  const weapon = characterWeapon(hero, attacker, false, trigger.offhand, trigger.thrown);
  const grip = / \((?:one|two)-handed\)$/;
  if (weapon.name.replace(grip, "") !== trigger.weaponName.replace(grip, "")) return [];
  return state.combatants.filter(actor => actor.id !== first.id && actor.id !== attacker.id && isCombatTarget(actor) &&
    (encounterEffectDistance(state, first, actor) ?? Infinity) <= 5 &&
    (encounterEffectDistance(state, attacker, actor) ?? Infinity) <= weaponDistanceLimit(state, attacker, weapon) &&
    !combatTargetBlocker(state, attacker, actor));
}

/** The same target and turn checks used to submit a weapon attack or single-target spell. */
export function combatEnemyActions(state: CombatState, character: Character, actor: Combatant, enemy: Combatant) {
  const turn = combatTurn(state);
  const weapon = characterWeapon(character, actor, false, false, false, false, undefined, Boolean(mountedSteed(state, actor)));
  const distance = encounterEffectDistance(state, actor, enemy);
  const normalRange = weapon.range ?? weapon.reach ?? 5;
  const turnBlocker = pendingCombatReaction(state) ? "Finish the pending reaction first."
    : !canTakeCombatAction(actor) ? "You cannot take a combat action." : null;

  const targetBlocker = (range: number | null, spell?: Spell) => {
    const blocked = combatTargetBlocker(state, actor, enemy, spell);
    if (blocked) return blocked;
    if (distance !== null && (range === null || distance > range)) {
      return range === null ? "No single-target range." : `Out of range (${range} ft max).`;
    }
    return null;
  };

  const attackBudget = spendWeaponAttack(turn, character);
  const approach=attackBudget.ok && !turnBlocker && actor.id===character.id && distance!==null && distance>normalRange
    ? meleeApproach(state,character,enemy.id) : undefined;
  const grappling = state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id);
  const handsBlocked = weapon.twoHanded && grappling;
  const attackBlocker = turnBlocker ?? ammunitionStatus(character, weapon, grappling)?.error ??
    (weapon.twoHanded && character.supplies?.equipment?.shield ? "Your shield occupies the other hand." : null) ??
    (handsBlocked ? "Release your grapple before using a two-handed weapon." : null) ??
    (attackBudget.ok ? null : attackBudget.error) ??
    (approach ? null : targetBlocker(weaponDistanceLimit(state, actor, weapon)));
  const longRange = distance !== null && distance > normalRange;
  const threatened = rangedAttackThreatened(state, actor);
  return [
    {
      key: "attack",
      name: `${approach ? "Move and attack" : "Attack"} · ${weapon.name}`,
      cost: approach ? `${approach.cost} ft movement + Attack` : "Attack",
      blocker: attackBlocker,
      note: longRange && weapon.range ? "Long range imposes disadvantage."
        : underwaterDisadvantage(state, actor, weapon) ? "Underwater attacks with this weapon have disadvantage."
        : loadDisadvantage(!actor.wildShape && actor.heavilyEncumbered, weapon.ability) ? "Heavy encumbrance imposes disadvantage."
        : weapon.closeDisadvantage && (distance ?? 5) <= 5 ? "Within 5 feet, the lance has disadvantage."
        : weapon.range && threatened ? "A nearby enemy imposes disadvantage." : null,
    },
    ...characterSpells(character).filter((spell) => canCastInForm(character, actor.wildShape, spell))
      .filter((spell) => supportsCombatSpell(spell) && !spellUsesZones(spell) && (!spell.group || spell.group.kind === "darts") &&
        spell.resolution !== "heal" && spell.resolution !== "restore" && spell.resolution !== "stabilize" && spell.resolution !== "ward")
      .map((spell) => {
        const budget = spendCombatAction(turn, spell);
        const blocker = turnBlocker ?? (actor.rage ? "You cannot cast spells while raging." : null) ??
          (budget.ok ? null : budget.error) ??
          (spell.level && !combatSpellSlotLevels(character, spell).length
            ? mysticArcanumStatus(character, spell) === "spent" ? "Mystic Arcanum is spent until a long rest." : "No spell slots available."
            : null) ??
          targetBlocker(spellRangeFeet(spell), spell);
        return {
          key: spell.key,
          name: spell.name,
          cost: spell.castingTime,
          blocker,
          note: spell.attackType === "ranged" && threatened ? "A nearby enemy imposes disadvantage." : null,
        };
      }),
  ];
}
