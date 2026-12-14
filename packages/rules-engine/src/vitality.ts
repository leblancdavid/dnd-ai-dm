import type { Combatant, LifeState } from "@dnd/shared";
import { defaultRng, rollD20, rollDie, type Rng } from "./dice";
import { monsterStats } from "./bestiary";
import { reliableTalentMinimum, skillCheckModifier, type SkilledCharacter } from "./skills";

interface Vitality extends Partial<Pick<Combatant, "kind" | "monsterKind">> {
  hp: number;
  maxHp: number;
  life?: LifeState;
  timedEffects?: Combatant["timedEffects"];
  repeatingPoison?: Combatant["repeatingPoison"];
}

export function lifeAtZero(target: Vitality): LifeState | undefined {
  return target.hp > 0 ? undefined : target.life ?? { status: "dying", successes: 0, failures: 0 };
}

export function isDying(target: Vitality): boolean {
  return lifeAtZero(target)?.status === "dying";
}

export function stabilizeHero<T extends Vitality>(target: T): T | null {
  return isDying(target) ? { ...target, life: { status: "stable" } } : null;
}

export function equalLife(left: Vitality, right: Vitality): boolean {
  const a = lifeAtZero(left);
  const b = lifeAtZero(right);
  return a?.status === b?.status &&
    (a?.status !== "dying" || (b?.status === "dying" && a.successes === b.successes && a.failures === b.failures));
}

function addFailures(life: LifeState | undefined, count: number): LifeState {
  const failures = (life?.status === "dying" ? life.failures : 0) + count;
  if (failures >= 3) return { status: "dead" };
  return { status: "dying", successes: life?.status === "dying" ? life.successes : 0, failures };
}

export function damageHero<T extends Vitality>(target: T, amount: number, critical = false): T {
  const damage = Math.max(0, Math.floor(amount));
  const life = lifeAtZero(target);
  if (damage === 0 || life?.status === "dead") return target;
  const remaining = target.hp - damage;
  if (remaining > 0) return { ...target, hp: remaining };
  if (-remaining >= target.maxHp) return { ...target, hp: 0, life: { status: "dead" } };
  return {
    ...target,
    hp: 0,
    life: life ? addFailures(life, critical ? 2 : 1) : { status: "dying", successes: 0, failures: 0 },
  };
}

export function healingBlocked(target: Pick<Vitality, "timedEffects" | "repeatingPoison" | "kind" | "monsterKind">): boolean {
  return Boolean((target.kind === "monster" && monsterStats({ kind: target.kind, monsterKind: target.monsterKind })?.swarm) ||
    target.repeatingPoison?.blocksHealing ||
    target.timedEffects?.some(({ spell, endsAtTurnEnd }) => spell === "chill_touch" && !endsAtTurnEnd));
}

export function healHero<T extends Vitality>(target: T, amount: number): T {
  if (lifeAtZero(target)?.status === "dead" || healingBlocked(target)) return target;
  const hp = Math.min(target.maxHp, target.hp + Math.max(0, Math.floor(amount)));
  return hp > 0 ? { ...target, hp, life: undefined } : target;
}

export function rollDeathSave<T extends Vitality>(target: T, rng: Rng = defaultRng, modifier = 0) {
  const life = lifeAtZero(target);
  if (life?.status !== "dying") return null;
  const natural = rollDie(20, rng);
  if (natural === 20) return { natural, target: healHero(target, 1) };
  if (natural === 1 || natural + modifier < 10) {
    return { natural, target: { ...target, life: addFailures(life, natural === 1 ? 2 : 1) } };
  }
  const successes = life.successes + 1;
  const next: LifeState = successes >= 3 ? { status: "stable" } : { ...life, successes };
  return { natural, target: { ...target, life: next } };
}

export function describeDeathSave(name: string, natural: number, target: Vitality, auraBonus = 0): string {
  const life = lifeAtZero(target);
  const result = !life ? "regains 1 HP"
    : life.status === "dead" ? "dies"
    : life.status === "stable" ? "stabilizes at 0 HP"
    : `${life.successes} successes and ${life.failures} failures`;
  const roll = auraBonus ? `${natural} + ${auraBonus} from Aura of Protection = ${natural + auraBonus}` : String(natural);
  return `${name} rolls ${roll} on a death saving throw — ${result}.`;
}

export function tryStabilize<T extends Vitality>(
  medic: SkilledCharacter,
  target: T,
  rng: Rng = defaultRng,
) {
  if (!isDying(target)) return null;
  const modifier = skillCheckModifier(medic, "medicine");
  const roll = rollD20(modifier, "normal", rng, reliableTalentMinimum(medic, "medicine"));
  const dc = 10;
  const success = roll.total >= dc;
  const next = success ? stabilizeHero(target) ?? target : target;
  return { roll, dc, success, target: next };
}

export function recoverStableHero<T extends Vitality>(target: T, rng: Rng = defaultRng) {
  if (lifeAtZero(target)?.status !== "stable") return null;
  return { hours: rollDie(4, rng), target: healHero(target, 1) };
}
