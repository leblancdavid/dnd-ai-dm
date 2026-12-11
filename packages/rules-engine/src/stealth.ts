import type { Character, Combatant, CombatState } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import { incapacitatingConditions } from "./class-features";
import { abilityModifier, rollD20, type Rng } from "./dice";
import { canSeeCombatant, isHiddenFrom } from "./encounter-layout";
import { skillCheckModifier } from "./skills";
import { combatConditions } from "./spell-conditions";

export function revealCombatant(combatant: Combatant, observerId?: string): Combatant {
  if (!combatant.hiding) return combatant;
  if (observerId && !combatant.hiding.from.includes(observerId)) return combatant;
  const from = observerId ? combatant.hiding.from.filter((id) => id !== observerId) : [];
  return { ...combatant, hiding: from.length ? { ...combatant.hiding, from } : undefined };
}

export function hidingObservers(state: CombatState, actor: Combatant): Combatant[] {
  const exposed = revealCombatant(actor);
  return state.combatants.filter((observer) => observer.kind !== actor.kind && observer.hp > 0 &&
    !observer.withdrawn && !combatConditions(observer).some((condition) => incapacitatingConditions.has(condition)) &&
    !canSeeCombatant(state, observer, exposed));
}

function passivePerception(actor: Combatant): number {
  return actor.passivePerception ?? monsterStats(actor)?.passivePerception ?? 10;
}

export function hasKeenPerception(actor: Combatant): boolean {
  const senses = monsterStats(actor)?.keenSenses;
  return Boolean(senses?.includes("smell") || (senses?.includes("hearing") && !combatConditions(actor).includes("deafened")));
}

export function hidingPerception(actor: Combatant, base = passivePerception(actor)): number {
  const impaired = actor.conditions.some((condition) => condition === "poisoned" || condition === "exhausted");
  const keen = hasKeenPerception(actor);
  return base + (keen === impaired ? 0 : keen ? 5 : -5);
}

function impairedStealth(actor: Combatant): boolean {
  return actor.conditions.some((condition) => condition === "poisoned" || condition === "exhausted");
}

export function rollHeroStealth(actor: Combatant, character: Character, rng?: Rng) {
  // The three starting kits use scale mail or chain mail. Currently all
  // equippable reward armors leave Stealth rolls unaffected.
  const noisyArmor = !character.supplies?.equipment?.armor && ["cleric", "fighter", "paladin"].includes(character.className);
  const disadvantaged = noisyArmor || impairedStealth(actor);
  return rollD20(skillCheckModifier(character, "stealth"), disadvantaged ? "disadvantage" : "normal", rng);
}

export function rollMonsterStealth(actor: Combatant, rng?: Rng, state?: CombatState) {
  const stats = monsterStats(actor);
  const advantage = Boolean(stats?.snowCamouflage && state?.layout?.zones.some(({ id, snowy }) => id === actor.zoneId && snowy));
  const disadvantage = impairedStealth(actor);
  const mode = advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
  return rollD20(stats?.stealth ?? abilityModifier(stats?.dex ?? 10), mode, rng);
}

function rollHide(state: CombatState, actor: Combatant, check: () => ReturnType<typeof rollD20>) {
  const observers = hidingObservers(state, actor);
  if (!observers.length) return null;
  const roll = check();
  const from = observers.filter((observer) =>
    (combatConditions(observer).includes("deafened") && !hasKeenPerception(observer)) ||
    roll.total > hidingPerception(observer)).map(({ id }) => id);
  return { roll, actor: { ...actor, hiding: from.length ? { from, stealth: roll.total } : undefined } };
}

export function rollCombatHide(state: CombatState, actor: Combatant, character: Character, rng?: Rng) {
  return rollHide(state, actor, () => rollHeroStealth(actor, character, rng));
}

export function rollMonsterHide(state: CombatState, actor: Combatant, rng?: Rng) {
  return state.layout ? rollHide(state, actor, () => rollMonsterStealth(actor, rng, state)) : null;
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

export function searchForHidden(state: CombatState, observer: Combatant, rng?: Rng, modifier = passivePerception(observer) - 10) {
  const disadvantaged = observer.conditions.some((condition) => condition === "poisoned" || condition === "exhausted");
  const keen = hasKeenPerception(observer);
  const roll = rollD20(modifier, keen === disadvantaged ? "normal" : keen ? "advantage" : "disadvantage", rng);
  const found = state.combatants.filter((target) => target.hiding && target.hp > 0 && !target.withdrawn &&
    isHiddenFrom(target, observer) && roll.total > target.hiding.stealth &&
    (keen || !combatConditions(observer).includes("deafened") || canSeeCombatant(state, observer, revealCombatant(target))));
  return {
    roll, found,
    state: {
      ...state,
      combatants: state.combatants.map((target) => found.includes(target) ? revealCombatant(target, observer.id) : target),
    },
  };
}
