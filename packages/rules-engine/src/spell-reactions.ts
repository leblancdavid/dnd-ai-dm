import type { Character, Combatant, CombatReactionInput, CombatState, DamageReactionContinuation, PendingCombatReaction } from "@dnd/shared";
import {
  auraOfProtectionBonus, automaticallyFailsCombatSave, canReact, combatSavingThrow, combatTurn, damageForSavingThrow,
  damageSaveMode, isCombatTarget, randomId, resolveCombatDamage, useLegendaryResistance,
} from "./combat";
import { antimagicAt, canSeeCombatant, encounterEffectDistance, isSilenced, prismaticBarrier } from "./encounter-layout";
import { combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { defaultRng, rollDice, type Rng } from "./dice";
import { characterSpells, SPELLS, spellSaveDC, spendSpellSlot } from "./spells";
import { combatSpellSlotLevels } from "./combat-options";
import { globeBlocks, sphereAround } from "./defensive-magic";
import { hasHalflingLuck } from "./lineages";
import { monsterStats } from "./bestiary";

type MagicReaction = Extract<PendingCombatReaction, { kind: "hellish-rebuke" | "feather-fall" }>;
const fail = (error: string) => ({ ok: false as const, error });
const replace = (state: CombatState, target: Combatant) => ({ ...state,
  combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor) });
export function canReachReactionTarget(state: CombatState, caster: Combatant, target: Combatant) {
  return (encounterEffectDistance(state, caster, target) ?? 0) <= 60 && !sphereAround(state, caster) && !sphereAround(state, target) &&
    !antimagicAt(state, target.zoneId) &&
    !prismaticBarrier(state, caster.zoneId, target.zoneId, 6);
}

export function spellReactionSlots(state: CombatState, actor: Combatant, character: Character, spell: "hellish_rebuke" | "feather_fall") {
  return canReact(actor) && !actor.rage && !actor.wildShape && !isSilenced(state, actor) && !antimagicAt(state, actor.zoneId) &&
    !combatConditions(actor).includes("feebleminded") && !state.timeStop && characterSpells(character).some(({ key }) => key === spell)
    ? combatSpellSlotLevels(character, SPELLS[spell]) : [];
}

export function offerHellishRebuke(before: CombatState, after: CombatState, sourceId: string, targetId: string, character: Character) {
  const previous = before.combatants.find(({ id }) => id === targetId);
  const caster = after.combatants.find(({ id }) => id === targetId);
  const source = after.combatants.find(({ id }) => id === sourceId);
   if (!after.active || after.pendingShield || after.pendingReaction || !previous || !caster || !character.playerId ||
     caster.kind !== "pc" || !source || source.id === caster.id ||
    !isCombatTarget(source) || !canReachReactionTarget(after, caster, source) || !canSeeCombatant(after, caster, source) ||
    !spellReactionSlots(after, { ...caster, reactionSpent: previous.reactionSpent }, character, "hellish_rebuke").length) return after;
  const refresh = combatTurn(before).id !== combatTurn(after).id && after.combatants[after.turnIndex]?.id === targetId;
  return { ...after, pendingReaction: { kind: "hellish-rebuke" as const, id: randomId(), attackerId: sourceId, targetId,
    ...(refresh && { refresh: true as const }) } };
}

export type DamageReactionOffer = (
  state: CombatState, sourceId: string, hits: readonly { targetId: string; damage?: number }[],
  continuation?: DamageReactionContinuation,
) => CombatState;

export function offerDamageReactions(
  state: CombatState, sourceId: string, targets: readonly string[], findCharacter: (id: string) => Character | null | undefined,
  continuation?: DamageReactionContinuation,
): CombatState {
  const damaged = new Set(targets);
  const recipients = state.combatants.filter(({ id, kind }) => kind === "pc" && id !== sourceId && damaged.has(id)).map(({ id }) => id);
  for (const [index, targetId] of recipients.entries()) {
    const character = findCharacter(targetId);
    if (!character) continue;
    const offered = offerHellishRebuke(state, state, sourceId, targetId, character);
    if (offered !== state && offered.pendingReaction?.kind === "hellish-rebuke") {
      return { ...offered, pendingReaction: {
        ...offered.pendingReaction, continuation, remainingTargets: recipients.slice(index + 1),
      } };
    }
  }
  return state;
}

export function offerFeatherFall(state: CombatState, caster: Character, falling: Extract<MagicReaction, { kind: "feather-fall" }>["falling"]) {
  const reactor = state.combatants.find(({ id }) => id === caster.id);
  const fallingIds = new Set(falling.map(({ targetId }) => targetId));
  if (!state.active || state.pendingReaction || state.pendingShield || state.turn?.pendingAttack || !caster.playerId || !reactor ||
    fallingIds.size !== falling.length || falling.some(({ targetId }) => !state.combatants.some((actor) => actor.id === targetId && isCombatTarget(actor))) ||
    !spellReactionSlots(state, reactor, caster, "feather_fall").length ||
    !state.combatants.some((actor) => fallingIds.has(actor.id) && canReachReactionTarget(state, reactor, actor))) return fail("Choose an eligible Feather Fall caster and falling creatures in the encounter.");
  return { ok: true as const, state: { ...state, pendingReaction: { kind: "feather-fall" as const, id: randomId(), targetId: reactor.id, falling } } };
}

export function landCreature(state: CombatState, target: Combatant, feet: number, rng: Rng) {
  const dice = Math.min(20, Math.floor(feet / 10));
  if (!dice) return { target, damage: 0 };
  const impact = resolveCombatDamage(target, rollDice(dice, 6, 0, rng).total, false, rng, "bludgeoning", state);
  const prone = monsterProneImmune(target) ? impact.target.conditions : [...new Set([...impact.target.conditions, "prone"])];
  return { target: { ...impact.target, conditions: prone }, damage: impact.damage };
}

function monsterProneImmune(target: Combatant) {
  return monsterStats(target)?.conditionImmunities?.includes("prone");
}

export function resolveMagicReaction(state: CombatState, caster: Character, prompt: MagicReaction, input: CombatReactionInput,
  dexteritySave: (target: Combatant) => number, rng: Rng = defaultRng,
) {
  const actor = state.combatants.find(({ id }) => id === caster.id);
  if (!actor || actor.id !== prompt.targetId || input.id !== prompt.id || (input.response !== "cast" && input.response !== "pass")) {
    return fail("Choose whether to cast the offered reaction spell or pass.");
  }
  const feather = prompt.kind === "feather-fall";
  const key = feather ? "feather_fall" : "hellish_rebuke";
  const cast = input.response === "cast";
  let next: CombatState = { ...state, pendingReaction: undefined };
  const spent = cast && spellReactionSlots(state, actor, caster, key).includes(input.slotLevel) ? spendSpellSlot(caster, input.slotLevel) : undefined;
  if (cast && !spent?.ok) return fail("That reaction slot is unavailable.");
  const summary = [`${actor.name} ${cast ? `casts ${SPELLS[key].name}` : `passes on ${SPELLS[key].name}`}.`];
  if (cast) next = replace(next, { ...actor, reactionSpent: feather || !prompt.refresh });
  if (feather) {
    const eligible = state.combatants.filter((target) => prompt.falling.some(({ targetId }) => targetId === target.id) &&
      canReachReactionTarget(state, actor, target));
    const protectedIds = new Set(cast ? input.protectedIds ?? eligible.slice(0, 5).map(({ id }) => id) : []);
    if (cast && (!protectedIds.size || protectedIds.size > 5 || (input.protectedIds && protectedIds.size !== input.protectedIds.length) ||
      [...protectedIds].some((id) => !eligible.some((target) => target.id === id)))) return fail("Choose up to five falling creatures in range.");
    for (const { targetId, feet } of prompt.falling) {
      const recipient = next.combatants.find(({ id }) => id === targetId);
      if (!recipient) continue;
      if (protectedIds.has(targetId)) {
        summary.push(`${recipient.name} lands safely.`);
        continue;
      }
      const result = landCreature(next, recipient, feet, rng);
      next = replace(next, result.target);
      summary.push(`${recipient.name} takes ${result.damage} falling damage.`);
    }
  } else if (cast) {
    const target = next.combatants.find(({ id }) => id === prompt.attackerId);
    const dc = spellSaveDC(caster, SPELLS.hellish_rebuke);
    if (!target || !isCombatTarget(target) || dc === null || !canReachReactionTarget(state, actor, target) || !canSeeCombatant(state, actor, target)) {
      return fail("The attacker is no longer a valid target.");
    }
    if (globeBlocks(state, actor.zoneId, target.zoneId, 1)) summary.push(`${target.name} is protected by Globe of Invulnerability.`);
    else {
      const rolled = automaticallyFailsCombatSave(target, "dex") ? null : combatSavingThrow(state, target, {
        ability: "dex", dc, modifier: dexteritySave(target) + auraOfProtectionBonus(state, target),
        mode: damageSaveMode(target, "dex", "fire", true), rng, lucky: hasHalflingLuck(target.lineage),
      });
      const check = useLegendaryResistance(target, rolled);
      const damage = damageForSavingThrow(target, "dex", rollDice(1 + input.slotLevel, 10, 0, rng).total, check.success, true);
      const impact = resolveCombatDamage(check.target, damage, false, rng, "fire", next);
      next = replace(next, impact.target);
      summary.push(`${target.name} takes ${impact.damage} fire damage.`);
    }
  }
  return { ok: true as const, state: reconcileSpellConditions(next), summary: summary.join(" "), caster: spent?.ok ? spent.character : undefined };
}
