import type { AmbushSide, Character, CombatState } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import { canConcentrate } from "./combat";
import type { Rng } from "./dice";
import { passiveSkillScore } from "./feats";
import { hidingPerception, rollHeroStealth, rollMonsterStealth } from "./stealth";
import { hasTimedCombatEffect } from "./spell-conditions";

/** The DM determines that the entire ambushing side is hidden before rolling. */
export function resolveAmbush(state: CombatState, characters: Character[], side: AmbushSide, rng?: Rng) {
  const ambushers = side === "heroes" ? "pc" : "monster";
  const heroes = new Map(characters.map((character) => [character.id, character]));
  const checks = state.combatants.filter((actor) => actor.kind === ambushers && canConcentrate(actor)).map((actor) => {
    const hero = heroes.get(actor.id);
    const roll = monsterStats(actor)?.falseAppearance ? null
      : hero ? rollHeroStealth(actor, hero, rng) : rollMonsterStealth(actor, rng, state);
    return { id: actor.id, name: actor.name, roll };
  });
  if (!checks.length) return null;

  const weakest = Math.min(...checks.flatMap(({ roll }) => roll ? [roll.total] : []));
  const defenders = state.combatants.filter((actor) => actor.kind !== ambushers && canConcentrate(actor)).map((actor) => {
    const hero = heroes.get(actor.id);
    const passive = hidingPerception(actor, hero ? passiveSkillScore(hero, "perception") : monsterStats(actor)?.passivePerception ?? 10);
    return { id: actor.id, name: actor.name, passive, surprised: !actor.alert && !hasTimedCombatEffect(actor, "foresight") && passive < weakest };
  });
  const surprisedIds = new Set(defenders.filter(({ surprised }) => surprised).map(({ id }) => id));
  return {
    state: { ...state, combatants: state.combatants.map((actor) => surprisedIds.has(actor.id)
      ? { ...actor, surprised: true, ...(state.round === 1 && { surprisedAtStart: true as const }) } : actor) },
    checks,
    defenders,
  };
}

export function describeAmbush(checks: NonNullable<ReturnType<typeof resolveAmbush>>["checks"]): string {
  return `Ambush: ${checks.map(({ name, roll }) => `${name} ${roll ? `Stealth ${roll.total}` : "(False Appearance)"}`).join(", ")}.`;
}
