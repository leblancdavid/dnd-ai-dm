import { characterSupplies, type Character, type CombatState, type HealingAllocation } from "@dnd/shared";
import { isUndeadOrConstruct } from "./bestiary";
import { channelDivinityRemaining } from "./class-features";
import { canTakeCombatAction, combatTurn, currentCombatant, heal, isCombatTarget, pendingCombatReaction, spendCombatAction } from "./combat";
import { canSeeCombatant, encounterEffectDistance } from "./encounter-layout";
import { blessedHealerBonus, discipleOfLifeBonus, hasLifeDomain } from "./life-domain";
import { clearCombatConditions } from "./spell-conditions";
import { SPELLS, spellHealingRoll, spellcastingModifier } from "./spells";
import { healHero, healingBlocked, lifeAtZero } from "./vitality";
import type { Rng } from "./dice";

export type AllocatedHealingSource = "preserve_life" | "mass_heal";

export function healingAllocationTargets(state: CombatState, source: AllocatedHealingSource) {
  const caster = currentCombatant(state);
  if (!caster) return [];
  const spell = source === "mass_heal";
  return state.combatants.flatMap((target) => {
    if (!isCombatTarget(target) || isUndeadOrConstruct(target) || healingBlocked(target) ||
      (encounterEffectDistance(state, caster, target) ?? 0) > (spell ? 60 : 30) ||
      (spell && !canSeeCombatant(state, caster, target))) return [];
    const maximum = (spell ? target.maxHp : Math.floor(target.maxHp / 2)) - target.hp;
    return maximum > 0 ? [{ target, maximum }] : [];
  });
}

export function resolveAllocatedHealing(state: CombatState, caster: Character, source: AllocatedHealingSource, allocations: HealingAllocation[]) {
  const actor = currentCombatant(state);
  if (!state.active || actor?.id !== caster.id || !canTakeCombatAction(actor) || pendingCombatReaction(state)) {
    return { ok: false as const, error: "Only the active caster can allocate healing." };
  }
  const spell = source === "mass_heal";
  if (!spell && (!hasLifeDomain(caster, 2) || !channelDivinityRemaining(caster))) {
    return { ok: false as const, error: "Preserve Life requires a Life cleric with Channel Divinity available." };
  }
  const pool = spell ? 700 : caster.level * 5;
  if (!allocations.length || new Set(allocations.map(({ targetId }) => targetId)).size !== allocations.length ||
    allocations.some(({ amount }) => !Number.isInteger(amount) || amount <= 0) ||
    allocations.reduce((sum, { amount }) => sum + amount, 0) > pool) {
    return { ok: false as const, error: `Distribute up to ${pool} HP among distinct targets.` };
  }
  const options = new Map(healingAllocationTargets(state, source).map(({ target, maximum }) => [target.id, { target, maximum }]));
  if (allocations.some(({ targetId, amount }) => amount > (options.get(targetId)?.maximum ?? 0))) {
    return { ok: false as const, error: spell ? "Choose visible, wounded targets in range." : "Preserve Life cannot heal a creature above half its maximum HP." };
  }
  const spend = spendCombatAction(combatTurn(state), spell ? SPELLS.mass_heal : undefined);
  if (!spend.ok) return spend;
  const updates = new Map(allocations.map(({ targetId, amount }) => {
    const { target } = options.get(targetId)!;
    const healed = heal(target, amount + (spell ? discipleOfLifeBonus(caster, 9) : 0));
    const restored = spell ? clearCombatConditions(healed, ["blinded", "deafened", "diseased"]) : { actor: healed, cleared: [] };
    return [targetId, { ...restored, name: target.name, targetId, recovered: healed.hp - target.hp }] as const;
  }));
  const blessed = spell && [...updates.values()].some(({ targetId, recovered }) => targetId !== caster.id && recovered > 0)
    ? blessedHealerBonus(caster, 9) : 0;
  let blessedHealer = 0;
  const combatants = state.combatants.map((target) => {
    const healed = updates.get(target.id)?.actor ?? target;
    if (!blessed || target.id !== caster.id) return healed;
    const result = heal(healed, blessed);
    blessedHealer = result.hp - healed.hp;
    return result;
  });
  const supplies = characterSupplies(caster);
  const character = spell ? caster : { ...caster, supplies: { ...supplies, revision: supplies.revision + 1,
    channelDivinitySpent: (supplies.channelDivinitySpent ?? 0) + 1 } };
  const targets = [...updates.values()].map(({ targetId, name, actor: target, recovered, cleared }) =>
    ({ targetId, name, hp: target.hp, recovered, cleared }));
  return { ok: true as const, state: { ...state, turn: spend.turn, combatants }, character, targets, blessedHealer };
}

export function resolvePrayerOfHealing(caster: Character, recipients: Character[], slotLevel: number, rng?: Rng) {
  const spell = SPELLS.prayer_of_healing;
  if (recipients.length < 1 || recipients.length > 6 || new Set(recipients.map(({ id }) => id)).size !== recipients.length ||
    recipients.some((target) => lifeAtZero(target)?.status === "dead")) {
    return { ok: false as const, error: "Choose up to six distinct living heroes for Prayer of Healing." };
  }
  const roll = spellHealingRoll(spell, slotLevel, spellcastingModifier(caster) ?? 0, rng, hasLifeDomain(caster, 17))!;
  const amount = roll.total + discipleOfLifeBonus(caster, slotLevel);
  const healed = recipients.map((target) => healHero(target, amount));
  const restored = healed.map((target, index) => ({
    targetId: target.id, name: target.name, hp: target.hp, recovered: target.hp - recipients[index].hp,
  }));
  const after = healed.find(({ id }) => id === caster.id) ?? caster;
  const blessed = restored.some(({ targetId, recovered }) => targetId !== caster.id && recovered > 0)
    ? healHero(after, blessedHealerBonus(caster, slotLevel)) : after;
  return { ok: true as const, roll, restored, character: blessed,
    recipients: healed.filter(({ id }) => id !== caster.id), blessedHealer: blessed.hp - after.hp };
}
