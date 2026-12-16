import type { Character, Combatant } from "@dnd/shared";

export function exhaustedSpeed(speed: number, level = 0) {
  return level >= 5 ? 0 : level >= 2 ? Math.floor(speed / 2) : speed;
}

/** Keep the exact loss so restoring an odd maximum doesn't lose a hit point. */
export function exhaustedMaximum(normal: number, level = 0) {
  const maxHp = level >= 4 ? Math.max(1, Math.floor(normal / 2)) : normal;
  return { maxHp, exhaustionHpLoss: normal - maxHp || undefined };
}

export function progressionHp(hero: Pick<Character, "supplies">, normal: number) {
  const { supplies } = hero;
  const { maxHp, exhaustionHpLoss } = exhaustedMaximum(normal, supplies?.exhaustion);
  return { maxHp: maxHp + (supplies?.heroesFeast?.extraHp ?? 0),
    ...(supplies && exhaustionHpLoss !== supplies.exhaustionHpLoss && { supplies: { ...supplies, exhaustionHpLoss } }) };
}

/** Clearing the Rage and applying its cost are one transition, including on defeat. */
export function endRage(actor: Combatant): Combatant {
  if (!actor.rage) return actor;
  if (!actor.rage.frenzyFromRound) return { ...actor, rage: undefined };
  const exhaustion = Math.min(6, (actor.exhaustion ?? 0) + 1);
  const next = { ...actor, rage: undefined, exhaustion };
  if (exhaustion === 4) {
    const bonus = (actor.aid?.amount ?? 0) + (actor.feastHp ?? 0) - (actor.harmReduction?.amount ?? 0);
    const normal = (actor.wildShape?.normalMaxHp ?? actor.maxHp) - bonus;
    const { exhaustionHpLoss } = exhaustedMaximum(normal, exhaustion);
    next.exhaustionHpLoss = exhaustionHpLoss;
    const cap = Math.max(1, normal + bonus - (exhaustionHpLoss ?? 0));
    if (actor.wildShape) next.wildShape = { ...actor.wildShape, normalMaxHp: cap, normalHp: Math.min(cap, actor.wildShape.normalHp) };
    else {
      next.maxHp = cap;
      next.hp = Math.min(actor.hp, cap);
    }
  }
  if (exhaustion === 6) {
    next.hp = 0;
    next.life = { status: "dead" };
    next.concentration = undefined;
    next.conditions = [...actor.conditions.filter(c => c !== "unconscious" && c !== "dead"), "dead"];
  }
  return next;
}

export function relieveHeroExhaustion<T extends Pick<Character, "maxHp" | "supplies">>(hero: T): T {
  const supplies = hero.supplies;
  if (!supplies?.exhaustion) return hero;
  const level = supplies.exhaustion;
  return { ...hero, maxHp: hero.maxHp + (level === 4 ? supplies.exhaustionHpLoss ?? 0 : 0),
    supplies: { ...supplies, revision: supplies.revision + 1, exhaustion: level - 1 || undefined,
      exhaustionHpLoss: level === 4 ? undefined : supplies.exhaustionHpLoss } };
}

export function relieveExhaustion(actor: Combatant): Combatant {
  if (!actor.exhaustion) return actor;
  const regained = actor.exhaustion === 4 ? actor.exhaustionHpLoss ?? 0 : 0;
  return { ...actor, exhaustion: actor.exhaustion - 1 || undefined,
    exhaustionHpLoss: actor.exhaustion === 4 ? undefined : actor.exhaustionHpLoss,
    ...(actor.wildShape ? { wildShape: { ...actor.wildShape, normalMaxHp: actor.wildShape.normalMaxHp + regained } }
      : { maxHp: actor.maxHp + regained }) };
}
