import type { Combatant, CombatState } from "@dnd/shared";
import { encounterEffectDistance, zoneDistance } from "./encounter-layout";

export function pactWeaponWithinReach(state: CombatState, actor: Combatant, zoneId: string) {
  return !actor.withdrawn && (encounterEffectDistance(state, actor, { zoneId }) ?? Infinity) <= 5;
}

function nearDroppedWeapon(state: CombatState, actor: Combatant, zoneId: string) {
  return !actor.withdrawn && Boolean(state.layout && actor.zoneId && zoneDistance(state.layout, actor.zoneId, zoneId) <= 5);
}

export function dropPactWeapon(state: CombatState, actor: Combatant, zoneId: string): Combatant {
  if (!actor.pactWeapon) return actor;
  return { ...actor, pactWeapon: undefined, pactWeaponTwoHanded: undefined, weaponReach: undefined,
    pactWeaponDrop: { weapon: actor.pactWeapon, zoneId, separatedAt: nearDroppedWeapon(state, actor, zoneId)
      ? undefined : { round: state.round, turnIndex: state.turnIndex } },
  };
}

function updatePactWeaponDrop(state: CombatState, actor: Combatant): Combatant {
  const drop = actor.pactWeaponDrop;
  if (!drop) return actor;
  const { separatedAt } = drop;
  if (actor.life?.status === "dead" || (separatedAt &&
      (state.round > separatedAt.round + 10 ||
        (state.round === separatedAt.round + 10 && state.turnIndex >= separatedAt.turnIndex)))) {
    return { ...actor, pactWeaponDrop: undefined };
  }
  const nearWeapon = nearDroppedWeapon(state, actor, drop.zoneId);
  if (nearWeapon === !separatedAt) return actor;
  return { ...actor, pactWeaponDrop: { ...drop, separatedAt: nearWeapon ? undefined : { round: state.round, turnIndex: state.turnIndex } } };
}

export function reconcileDroppedPactWeapons(state: CombatState): CombatState {
  if (!state.combatants.some(actor => actor.pactWeaponDrop)) return state;
  return { ...state, combatants: state.combatants.map(actor => updatePactWeaponDrop(state, actor)) };
}
