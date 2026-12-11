import type { Character, Combatant, CombatState } from "@dnd/shared";
import { BESTIARY, isMonsterKey } from "./bestiary";
import { incapacitatingConditions } from "./class-features";
import { abilityModifier, rollD20, type Rng } from "./dice";
import { canSeeCombatant, isHiddenFrom } from "./encounter-layout";

export function revealCombatant(combatant: Combatant, observerId?: string): Combatant {
  if (!combatant.hiding) return combatant;
  if (observerId && !combatant.hiding.from.includes(observerId)) return combatant;
  const from = observerId ? combatant.hiding.from.filter((id) => id !== observerId) : [];
  return { ...combatant, hiding: from.length ? { ...combatant.hiding, from } : undefined };
}

export function hidingObservers(state: CombatState, actor: Combatant): Combatant[] {
  const exposed = revealCombatant(actor);
  return state.combatants.filter((observer) => observer.kind !== actor.kind && observer.hp > 0 &&
    !observer.withdrawn && !observer.conditions.some((condition) => incapacitatingConditions.has(condition)) &&
    !canSeeCombatant(state, observer, exposed));
}

function monsterPerception(actor: Combatant): number {
  return actor.monsterKind && isMonsterKey(actor.monsterKind) ? BESTIARY[actor.monsterKind].passivePerception : 10;
}

export function rollCombatHide(state: CombatState, actor: Combatant, character: Character, rng?: Rng) {
  const observers = hidingObservers(state, actor);
  if (!observers.length) return null;
  const modifier = abilityModifier(character.abilities.dex) +
    (character.skills.includes("stealth") ? character.proficiencyBonus : 0);
  // The three starting kits use scale mail or chain mail. Currently all
  // equippable reward armors leave Stealth rolls unaffected.
  const noisyArmor = !character.supplies?.equipment?.armor && ["cleric", "fighter", "paladin"].includes(character.className);
  const roll = rollD20(modifier, noisyArmor || actor.conditions.includes("poisoned") ? "disadvantage" : "normal", rng);
  const from = observers.filter((observer) =>
    observer.conditions.includes("deafened") || roll.total > monsterPerception(observer)).map(({ id }) => id);
  return { roll, actor: { ...actor, hiding: from.length ? { from, stealth: roll.total } : undefined } };
}

/** Remove hiding when a creature comes into an observer's plain view. */
export function updateHiding(state: CombatState): CombatState {
  if (!state.combatants.some(({ hiding }) => hiding)) return state;
  return {
    ...state,
    combatants: state.combatants.map((actor) => {
      if (!actor.hiding) return actor;
      const exposed = revealCombatant(actor);
      const from = actor.hiding.from.filter((id) => {
        const observer = state.combatants.find((candidate) => candidate.id === id);
        return observer && !observer.withdrawn && observer.hp > 0 && !canSeeCombatant(state, observer, exposed);
      });
      if (from.length === actor.hiding.from.length) return actor;
      return { ...actor, hiding: from.length ? { ...actor.hiding, from } : undefined };
    }),
  };
}

export function searchForHidden(state: CombatState, observer: Combatant, rng?: Rng) {
  const roll = rollD20(monsterPerception(observer) - 10, observer.conditions.includes("poisoned") ? "disadvantage" : "normal", rng);
  const found = state.combatants.filter((target) => target.hiding && target.hp > 0 && !target.withdrawn &&
    isHiddenFrom(target, observer) && roll.total > target.hiding.stealth &&
    (!observer.conditions.includes("deafened") || canSeeCombatant(state, observer, revealCombatant(target))));
  return {
    roll, found,
    state: {
      ...state,
      combatants: state.combatants.map((target) => found.includes(target) ? revealCombatant(target, observer.id) : target),
    },
  };
}
