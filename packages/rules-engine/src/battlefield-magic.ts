import type { Ability, BattlefieldMagic, Character, Combatant, CombatConcentration, CombatState } from "@dnd/shared";
import {
  applySpellCondition, canTakeCombatAction, canTargetCombatant, combatArmorClass, combatAttackMode, combatCheckMode, combatTurn,
  currentCombatant, offerReadyAfterMovement, pendingCombatReaction, randomId, resolveCombatDamage, spellRollModifier, spendBonusAction, spendCombatAction,
  spendWeaponAttack, updateGrapples,
} from "./combat";
import {
  antimagicAt, canSeeCombatant, encounterDistance, encounterEffectDistance, isSilenced, placeCombatant, zoneDistance,
  underwaterDisadvantage, weaponDistanceLimit,
} from "./encounter-layout";
import { abilityModifier, defaultRng, rollAttack, rollD20, rollDice, type Rng } from "./dice";
import { characterWeapon } from "./character";
import { physicalCheckResult } from "./skills";
import { loadDisadvantage } from "./load";
import { monsterStats, wildShapeStats } from "./bestiary";
import {
  characterSpells, SPELLS, spellAttackBonus, spellcastingModifier, spendSpellSlot,
} from "./spells";
import { detonateBead, saveAgainstArea } from "./battlefield-hazards";
import { offerDamageEvents, type DamageReactionOffer } from "./spell-reactions";
import { breakInvisibility, combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { breakSanctuary, sphereAround } from "./defensive-magic";
import { revealCombatant } from "./stealth";
import { controlAllows } from "./combat-control";

const fail = (error: string) => ({ ok: false as const, error });
const replace = (state: CombatState, target: Combatant) => ({
  ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor),
});
const sizes = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
const sizeOf = (actor: Combatant) => sizes.indexOf(wildShapeStats(actor)?.size ?? actor.size ?? monsterStats(actor)?.size ?? "Medium");

export function compulsionDirection(state: CombatState, actor: Combatant) {
  const effect = actor.spellConditions?.find(({ spell }) => spell === "compulsion");
  if (!effect || !combatConditions(actor, state).includes("compelled")) return undefined;
  const focus = effect && state.combatants.find(({ id }) => id === effect.sourceId)?.concentration;
  return focus?.id === effect?.concentrationId ? focus?.directionZoneId : undefined;
}

export function settleStoppedTime(previous: CombatState | null | undefined, state: CombatState): CombatState {
  const time = previous?.timeStop;
  if (!time || !state.timeStop || time.casterId !== state.timeStop.casterId) return state;
  const caster = state.combatants.find(({ id }) => id === time.casterId);
  const comparable = (actor: Combatant) => [
    actor.hp, actor.maxHp, actor.zoneId, actor.withdrawn, actor.conditions, actor.spellConditions, actor.timedEffects, actor.grapple,
    actor.temporaryHp, actor.turnedUndead, actor.concentration, actor.inspiration,
  ];
  const distance = time.originId && caster?.zoneId && state.layout ? zoneDistance(state.layout, time.originId, caster.zoneId) : 0;
  const changed = state.combatants.some((actor) => {
    if (actor.id === time.casterId) return false;
    const before = previous.combatants.find(({ id }) => id === actor.id);
    return !before || JSON.stringify(comparable(before)) !== JSON.stringify(comparable(actor));
  });
  return !caster?.hp || caster.withdrawn || changed || (Number.isFinite(distance) && distance > 1000) ||
    (state.turn?.attackedHostile && !previous.turn?.attackedHostile) ? { ...state, timeStop: undefined } : state;
}

export function activeArcaneHand(actor: Combatant) {
  return actor.concentration?.spell === "arcane_hand" ? actor.concentration.hand : undefined;
}

export function handCover(state: CombatState, target: Combatant, source: Combatant) {
  const hand = activeArcaneHand(target);
  return hand?.mode === "cover" && hand.targetId === source.id && target.concentration!.expiresRound > state.round;
}

export function handBlocksMovement(state: CombatState, mover: Combatant, zoneId: string) {
  const covered = state.combatants.find((actor) => {
    const hand = activeArcaneHand(actor);
    return hand?.mode === "cover" && hand.targetId === mover.id && hand.zoneId === zoneId;
  });
  return covered ? (monsterStats(mover)?.strength ?? mover.strengthScore ?? 10) <= 26 ? "blocked" : "difficult" : undefined;
}

function reachable(state: CombatState, from: string | undefined, to: string, feet: number) {
  const distance = encounterEffectDistance(state, { zoneId: from }, { zoneId: to }) ?? Infinity;
  return Number.isFinite(distance) && distance <= feet;
}

export function battlefieldSpellZones(state: CombatState, actor: Combatant, mode: "cast-hand" | "move-hand" | "compulsion") {
  const hand = activeArcaneHand(actor);
  const origin = mode === "move-hand" ? hand?.zoneId : actor.zoneId;
  const feet = mode === "move-hand" ? 60 : mode === "cast-hand" ? 120 : Infinity;
  return state.layout?.zones.filter(({ id }) => reachable(state, origin, id, feet) &&
    (mode !== "cast-hand" || (canSeeCombatant(state, actor, { ...actor, id: "spell-point", zoneId: id }) &&
      !state.combatants.some((target) => target.zoneId === id && target.hp > 0 && !target.withdrawn)))) ?? [];
}

export function resolveBattlefieldMagic(state: CombatState, character: Character, use: BattlefieldMagic,
  saveModifier: (target: Combatant, ability: Ability) => number,
  physicalCheck: (target: Combatant, skill?: "athletics" | "acrobatics") => number, rng: Rng = defaultRng,
  offerDamage?: DamageReactionOffer,
) {
  const actor = currentCombatant(state);
  if (!state.active || actor?.id !== character.id || !canTakeCombatAction(actor) || pendingCombatReaction(state) || state.turn?.pendingAttack) {
    return fail("Wait for an eligible turn.");
  }
  const turn = combatTurn(state);
  const isCast = "cast" in use && use.cast;
  const key = use.kind === "telekinesis" ? "telekinesis" : "arcane_hand";
  const spell = SPELLS[key];
  const bonus = use.kind === "direct-compulsion" || use.kind === "arcane-hand" && !isCast;
  if (!controlAllows(state, bonus ? "bonus-action" : isCast ? "spell" : "action")) return fail("The spell controlling this turn prevents that action.");
  const spent = use.kind === "attack-hand" ? spendWeaponAttack(turn, character) :
    bonus ? spendBonusAction(turn) : spendCombatAction(turn, isCast ? spell : undefined);
  if (!spent.ok) return spent;
  const finish = (next: CombatState, summary: string, caster?: Character) => ({
    ok: true as const, state: updateGrapples(reconcileSpellConditions({ ...next, turn: spent.turn })), summary, caster,
  });
  if (use.kind === "direct-compulsion") {
    if (actor.concentration?.spell !== "compulsion" || !battlefieldSpellZones(state, actor, "compulsion").some(({ id }) => id === use.zoneId)) {
      return fail("Choose a direction on the map while concentrating on Compulsion.");
    }
    return finish(replace(state, { ...actor, concentration: { ...actor.concentration, directionZoneId: use.zoneId } }),
      `${actor.name} directs the compelled creatures toward ${state.layout?.zones.find(({ id }) => id === use.zoneId)?.name}.`);
  }
  if (use.kind === "touch-bead") {
    const bead = state.spellAreas?.find(({ spell, sourceId }) => spell === "delayed_blast_fireball" && sourceId === use.sourceId);
    if (!bead?.dc || !reachable(state, actor.zoneId, bead.originId, 5)) return fail("Choose a glowing bead within reach.");
    if (use.destinationId && !reachable(state, bead.originId, use.destinationId, 40)) return fail("Choose a place to throw the bead within 40 feet.");
    const caught = saveAgainstArea(state, actor, "dex", bead.dc, rng, bead.sourceId, saveModifier);
    if (caught.success && !use.destinationId) return finish(replace(state, caught.target), `${actor.name} touches the bead without detonating it.`);
    const burst = detonateBead(replace(state, caught.target), bead, caught.success ? use.destinationId : undefined, rng, saveModifier);
    const done = finish(burst.state, `${actor.name} ${caught.success && use.destinationId ? "throws the bead" : "touches the bead"}. ${burst.events.map(({ summary }) => summary).join(" ")}`);
    return { ...done, state: offerDamageEvents(done.state, burst.events, offerDamage) };
  }
  if (use.kind === "escape-hand") {
    const owner = state.combatants.find(({ id }) => id === use.sourceId);
    const hand = owner && activeArcaneHand(owner);
    if (!hand || hand.mode !== "grip" || hand.targetId !== actor.id || !actor.spellConditions?.some(({ spell, sourceId }) =>
      spell === "arcane_hand" && sourceId === owner.id)) return fail("That hand is not holding you.");
    const ability = use.skill === "athletics" ? "str" : "dex";
    const check = physicalCheckResult(actor, ability, rollD20(physicalCheck(actor, use.skill), combatCheckMode(actor, ability, false, false, state), rng));
    const opposed = rollD20(8, sizeOf(actor) <= 2 ? "advantage" : "normal", rng);
    const next = check.total > opposed.total ? replace(replace(state, { ...actor,
      spellConditions: actor.spellConditions.filter(({ spell, sourceId }) => spell !== "arcane_hand" || sourceId !== owner.id),
    }), { ...owner, concentration: { ...owner.concentration!, hand: { ...hand, mode: undefined, targetId: undefined } } }) : state;
    return finish(next, `${actor.name} ${next === state ? "fails to escape" : "escapes"} Arcane Hand (${check.total} vs ${opposed.total}).`);
  }
  if (use.kind === "attack-hand") {
    const owner = state.combatants.find(({ id }) => id === use.sourceId);
    const hand = owner && activeArcaneHand(owner);
    const weapon = characterWeapon(character, actor);
    if (weapon.alwaysThrown) return fail("Choose a creature for this thrown attack.");
    if (!hand || sphereAround(state, actor) || !reachable(state, actor.zoneId, hand.zoneId, weaponDistanceLimit(state, actor, weapon))) {
      return fail("Choose a hand within weapon reach.");
    }
    const attack = rollAttack({ attackBonus: weapon.attackBonus + spellRollModifier(state, actor, rng), targetAc: 20, damage: weapon.damage,
      mode: combatAttackMode(actor, null, false, weapon.heavyDisadvantage || underwaterDisadvantage(state, actor, weapon) ||
        loadDisadvantage(!actor.wildShape && actor.heavilyEncumbered, weapon.ability), null, state), rng });
    const hp = hand.hp - (attack.damage?.total ?? 0);
    const updated = { ...owner, concentration: hp > 0 ? { ...owner.concentration!, hand: { ...hand, hp } } : undefined };
    return finish(replace(replace(state, updated), revealCombatant(breakInvisibility(breakSanctuary(actor)))),
      `${actor.name} attacks the hand. ${!attack.hit ? "Miss." : hp > 0 ? `${hp} HP remain.` : "The hand is destroyed."}`);
  }
  if (sphereAround(state, actor)) return fail("The sphere blocks your reach.");
  if (isCast && (actor.rage || actor.wildShape || isSilenced(state, actor) || antimagicAt(state, actor.zoneId) ||
    !characterSpells(character).some(({ key: known }) => known === key))) return fail("You cannot cast that spell now.");
  if (!isCast && (use.slotLevel || actor.concentration?.spell !== key)) return fail("You are not concentrating on that spell.");
  const slot = isCast ? use.slotLevel ?? 5 : actor.concentration?.slotLevel ?? 5;
  const slotSpent = isCast ? spendSpellSlot(character, slot) : undefined;
  if (slotSpent && !slotSpent.ok) return slotSpent;
  const focus: CombatConcentration = isCast ? { id: randomId(), spell: key, targetId: actor.id, expiresRound: state.round + spell.concentration!.rounds,
    saveModifier: saveModifier(actor, "con"), slotLevel: slot } : actor.concentration!;
  const power = spellcastingModifier(character) ?? 0;
  const hand = focus.hand;
  const from = use.kind === "arcane-hand" ? use.zoneId : actor.zoneId;
  const target = "targetId" in use ? state.combatants.find(({ id }) => id === use.targetId) : undefined;
  const zones = use.kind === "arcane-hand" ? battlefieldSpellZones(state, actor, isCast ? "cast-hand" : "move-hand") : undefined;
  if (use.kind === "arcane-hand" && (!zones?.some(({ id }) => id === use.zoneId) || (!isCast && !hand))) return fail("Choose a legal hand position.");
  const command = use.kind === "arcane-hand" ? use.command : undefined;
  const needsTarget = use.kind === "telekinesis" || Boolean(command);
  if (needsTarget && (!target || target.id === actor.id || target.hp <= 0 || target.withdrawn ||
    !canTargetCombatant(state, from === actor.zoneId ? actor : { ...actor, zoneId: from }, target, spell) ||
    (encounterEffectDistance(state, { zoneId: from }, target) ?? 0) > (use.kind === "telekinesis" ? 60 : command === "cover" ? 120 : 5))) {
    return fail("Choose a visible creature in reach of the spell.");
  }
  if (target && (use.kind === "telekinesis" || command === "grasp") && sizeOf(target) > 4) return fail("Choose a Huge or smaller creature.");
  if (command === "grasp" && target && monsterStats(target)?.conditionImmunities?.includes("grappled")) return fail("That creature cannot be grappled.");
  if (use.kind === "arcane-hand" && command === "crush" && (hand?.mode !== "grip" || hand.targetId !== target?.id || hand.zoneId !== use.zoneId)) {
    return fail("Choose the creature already held by the hand.");
  }
  const forced = use.kind === "telekinesis" || command === "push";
  const limit = use.kind === "telekinesis" ? 30 : Math.max(0, 5 + 5 * power);
  if (use.destinationId && (!forced || !target || !reachable(state, target.zoneId, use.destinationId, limit) ||
    (use.kind === "telekinesis" && !reachable(state, actor.zoneId, use.destinationId, 60)))) return fail("Choose a reachable destination within the spell's limits.");
  let next: CombatState = { ...state, combatants: state.combatants.map((entry) => ({
    ...entry, spellConditions: entry.spellConditions?.filter((effect) =>
      effect.sourceId !== actor.id || effect.spell !== key || (command === "crush" && entry.id === target?.id)),
  })) };
  const source = next.combatants.find(({ id }) => id === actor.id)!;
  let detail = "";
  let position = use.kind === "arcane-hand" ? use.zoneId : undefined;
  const attackOrigin = { ...source, zoneId: from };
  let held = command === "crush" ? hand?.targetId : undefined;
  if (target) {
    const recipient = next.combatants.find(({ id }) => id === target.id)!;
    if (command === "fist" || command === "crush") {
      const damage = command === "fist" ? rollAttack({ attackBonus: (spellAttackBonus(character) ?? 0) + spellRollModifier(next, source, rng),
        targetAc: combatArmorClass(next, recipient, attackOrigin), damage: `${4 + 2 * (slot - 5)}d8`,
        mode: combatAttackMode(source, recipient, false, false, 5, next), rng }).damage?.total ?? 0 :
        Math.max(0, rollDice(2 + 2 * (slot - 5), 6, power, rng).total);
      const hit = resolveCombatDamage(recipient, damage, false, rng, command === "fist" ? "force" : "bludgeoning", next);
      next = replace(next, hit.target);
      detail = ` ${target.name} takes ${hit.damage} damage.`;
      if (!hit.target.hp) held = undefined;
    } else if (forced || command === "grasp") {
      const defender = physicalCheckResult(recipient, "str",
        rollD20(physicalCheck(recipient, use.kind === "arcane-hand" ? "athletics" : undefined), combatCheckMode(recipient, "str", false, false, next), rng));
      const attacker = rollD20(use.kind === "telekinesis" ? power : 8, use.kind === "arcane-hand" && sizeOf(recipient) <= 2 ? "advantage" : "normal", rng);
      if (attacker.total > defender.total) {
        if (use.destinationId) next = placeCombatant(next, recipient, use.destinationId);
        if (command === "push") position = use.destinationId ?? position;
        if (use.kind === "telekinesis" || command === "grasp") {
          const moved = next.combatants.find(({ id }) => id === target.id)!;
          next = replace(next, applySpellCondition(moved, { spell: key, condition: command === "grasp" ? "grappled" : "restrained",
            sourceId: actor.id, concentrationId: focus.id,
            ...(use.kind === "telekinesis" && { expiresRound: state.round + 1 }) }));
          if (command === "grasp") held = target.id;
        }
        detail = ` ${target.name} loses the contest${forced && use.destinationId ? " and is moved" : command === "push" ? "" : " and is held"}.`;
      } else detail = ` ${target.name} resists.`;
    }
  }
  const casterAfter = next.combatants.find(({ id }) => id === actor.id)!;
  const concentration = position ? { ...focus, hand: { zoneId: position, hp: hand?.hp ?? actor.maxHp,
    ...(command === "cover" ? { mode: "cover" as const, targetId: target?.id } : held ? { mode: "grip" as const, targetId: held } : {}) } } : focus;
  const updated = { ...casterAfter, concentration };
  const result = finish(replace(next, isCast || target ? revealCombatant(breakInvisibility(target ? breakSanctuary(updated) : updated)) : updated),
    `${actor.name} ${isCast ? "casts" : "uses"} ${spell.name}.${detail}`, slotSpent?.character);
  return forced && target && use.destinationId
    ? { ...result, state: offerReadyAfterMovement(state, result.state, target) } : result;
}
