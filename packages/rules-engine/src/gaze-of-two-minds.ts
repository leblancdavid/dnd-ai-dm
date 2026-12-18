import type { Character, Combatant, CombatState, PendingCombatReaction } from "@dnd/shared";
import { canTakeCombatAction, combatTurn, currentCombatant, pendingCombatReaction, randomId, spendCombatAction } from "./combat";
import { creatureType, sphereAround } from "./defensive-magic";
import { antimagicAt, encounterDistance, encounterEffectDistance } from "./encounter-layout";
import { hasGazeOfTwoMinds, hasVoiceOfTheChainMaster } from "./invocations";
import { combatConditions } from "./spell-conditions";
import { updateHiding } from "./stealth";

type GazeConsent = Extract<PendingCombatReaction, { kind: "gaze-consent" }>;

function present(actor: Combatant) {
  const conditions = combatConditions(actor);
  return !actor.withdrawn && actor.life?.status !== "dead" &&
    !conditions.some(condition => condition === "banished" || condition === "blink ethereal");
}

/** A linked creature can move out of touch range or change form after consenting. */
export function linkedGazeTarget(state: CombatState, caster: Combatant) {
  const link = caster.gaze;
  if (!link || !state.active || link.expiresRound < state.round || !present(caster)) return;
  return state.combatants.find(target => target.id === link.targetId && target.id !== caster.id && present(target) &&
    (link.familiar ? target.hp > 0 && target.summoned?.spell === "find_familiar" && target.summoned.casterId === caster.id
       : target.kind === "pc" || target.visibleHumanoid || creatureType(target) === "humanoid"));
}

function activeGazeTarget(state: CombatState, caster: Combatant) {
  const target = linkedGazeTarget(state, caster);
  return target && !antimagicAt(state, caster.zoneId) && !antimagicAt(state, target.zoneId) ? target : undefined;
}

/** Borrow perception without changing the Warlock's position, reach, or range. */
export function gazeSenseObserver(state: CombatState, observer: Combatant): Combatant {
  const target = observer.hp > 0 && !combatConditions(observer).includes("unconscious") && activeGazeTarget(state, observer);
  if (!target) return observer;
  // A second Gaze does not relay senses from a third creature.
  const conditions = activeGazeTarget(state, target) ? [...target.conditions, "blinded", "deafened"] : target.conditions;
  return { ...target, gaze: undefined, conditions };
}

export function reconcileGazeLinks(state: CombatState) {
  const expired = new Set(state.combatants.filter(actor => actor.gaze && !linkedGazeTarget(state, actor)).map(actor => actor.id));
  return expired.size ? { ...state, combatants: state.combatants.map(actor =>
    expired.has(actor.id) ? { ...actor, gaze: undefined } : actor) } : state;
}

function senseAction(state: CombatState, hero: Character) {
  const actor = currentCombatant(state);
  if (!state.active || !state.layout || state.timeStop || pendingCombatReaction(state) || actor?.id !== hero.id ||
      !actor.zoneId || actor.wildShape?.magic || !canTakeCombatAction(actor) ||
      !present(actor) || antimagicAt(state, actor.zoneId)) return;
  const spent = spendCombatAction(combatTurn(state));
  if (spent.ok) return { actor, turn: spent.turn };
}

export function gazeTouchTargets(state: CombatState, hero: Character) {
  const ready = hasGazeOfTwoMinds(hero) && senseAction(state, hero);
  if (!ready || ready.actor.gaze || sphereAround(state, ready.actor)) return [];
  return state.combatants.filter(target => (target.kind === "pc" ? Boolean(target.playerId) : target.visibleHumanoid || creatureType(target) === "humanoid") &&
    target.id !== ready.actor.id &&
    !target.wildShape && target.hp > 0 && present(target) && !combatConditions(target).includes("unconscious") &&
    !antimagicAt(state, target.zoneId) && !sphereAround(state, target) &&
    (encounterEffectDistance(state, ready.actor, target) ?? Infinity) <= 5);
}

export function offerGazeConsent(state: CombatState, hero: Character, targetId: string) {
  const target = gazeTouchTargets(state, hero).find(actor => actor.id === targetId);
  if (target) return {
    ...state, pendingReaction: { kind: "gaze-consent", id: randomId(), attackerId: hero.id, targetId } satisfies GazeConsent,
  };
}

export function validGazeConsent(state: CombatState, hero: Character, prompt: GazeConsent) {
  return hero.id === prompt.attackerId &&
    gazeTouchTargets({ ...state, pendingReaction: undefined }, hero).some(target => target.id === prompt.targetId);
}

function setGaze(state: CombatState, actor: Combatant, targetId?: string, familiar?: true) {
  const gaze = targetId ? { targetId, expiresRound: state.round + 1, ...(familiar && { familiar }) } : undefined;
  return updateHiding({ ...state, combatants: state.combatants.map(candidate => candidate.id === actor.id ? { ...candidate, gaze } : candidate) });
}

export function respondGazeConsent(state: CombatState, hero: Character, prompt: GazeConsent, accept: boolean) {
  const ready = { ...state, pendingReaction: undefined };
  if (!accept) return ready;
  if (!validGazeConsent(state, hero, prompt)) return;
  const action = senseAction(ready, hero);
  if (action) return setGaze({ ...ready, turn: action.turn }, action.actor, prompt.targetId);
}

export function maintainGaze(state: CombatState, hero: Character) {
  const action = hasGazeOfTwoMinds(hero) && senseAction(state, hero);
  const subject = action && !action.actor.gaze?.familiar && activeGazeTarget(state, action.actor);
  if (action && subject) return setGaze({ ...state, turn: action.turn }, action.actor, subject.id);
}

export function familiarSenseTargets(state: CombatState, hero: Character) {
  const action = senseAction(state, hero);
  if (!action || action.actor.gaze) return [];
  return state.combatants.filter(target => target.hp > 0 && target.zoneId && present(target) &&
    target.summoned?.spell === "find_familiar" && target.summoned.casterId === hero.id &&
    !antimagicAt(state, target.zoneId) &&
    (hasVoiceOfTheChainMaster(hero) || (encounterDistance(state, action.actor, target) ?? Infinity) <= 100));
}

export function useFamiliarSenses(state: CombatState, hero: Character, targetId: string) {
  const action = senseAction(state, hero);
  if (action && familiarSenseTargets(state, hero).some(target => target.id === targetId)) {
    return setGaze({ ...state, turn: action.turn }, action.actor, targetId, true);
  }
}

export function endGaze(state: CombatState, actor: Combatant) {
  if (actor.gaze) return setGaze(state, actor);
}
