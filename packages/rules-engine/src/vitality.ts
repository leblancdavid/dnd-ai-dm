import { characterSupplies, type Character, type Combatant, type LifeState, type Lineage } from "@dnd/shared";
import { defaultRng, rollD20, rollDie, type D20Result, type Rng, type RollMode } from "./dice";
import { BESTIARY, monsterStats, wildShapeStats } from "./bestiary";
import { reliableTalentMinimum, skillCheckModifier, type SkilledCharacter } from "./skills";
import { hasHalflingLuck } from "./lineages";

interface Vitality extends Partial<Pick<Combatant, "kind" | "monsterKind" | "diamondSoulBonus">>,
  Partial<Pick<Character, "className" | "level" | "proficiencyBonus">> {
  hp: number;
  maxHp: number;
  life?: LifeState;
  timedEffects?: Combatant["timedEffects"];
  repeatingPoison?: Combatant["repeatingPoison"];
  lineage?: Lineage | null;
  supplies?: Character["supplies"];
  relentlessEnduranceSpent?: true;
  resurrectionPenalty?: number;
  exhaustion?: number;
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
  if (!target.kind && target.supplies?.fiendHp) {
    const supplies = target.supplies;
    const pool = target.supplies.fiendHp;
    const reduced = { ...target, supplies: { ...supplies, revision: supplies.revision + 1,
      fiendHp: pool > damage ? pool - damage : undefined } };
    return damage > pool ? damageHero(reduced, damage - pool, critical) : reduced;
  }
  const shape = !target.kind ? target.supplies?.carriedWildShape : undefined;
  if (shape) {
    const supplies = characterSupplies(target);
    const hp = shape.hp - damage;
    const threshold = wildShapeStats({ wildShape: shape })?.relentless ?? 0;
    if (hp <= 0 && !supplies.wildShapeRelentlessSpent && damage <= threshold) {
      return { ...target, supplies: { ...supplies, revision: supplies.revision + 1,
        wildShapeRelentlessSpent: true, carriedWildShape: { ...shape, hp: 1 } } };
    }
    const updated = { ...target, supplies: { ...supplies, revision: supplies.revision + 1,
      carriedWildShape: hp > 0 ? { ...shape, hp } : undefined } };
    return hp >= 0 ? updated : damageHero(updated, -hp, critical);
  }
  const remaining = target.hp - damage;
  if (remaining > 0) return { ...target, hp: remaining };
  if (-remaining >= target.maxHp) return { ...target, hp: 0, life: { status: "dead" } };
  if (!life && target.lineage?.key === "half_orc" && !target.relentlessEnduranceSpent && !target.supplies?.relentlessEnduranceSpent) {
    if (target.kind === "pc") return { ...target, hp: 1, relentlessEnduranceSpent: true };
    const supplies = characterSupplies(target);
    return { ...target, hp: 1, supplies: { ...supplies, revision: supplies.revision + 1, relentlessEnduranceSpent: true } };
  }
  return {
    ...target,
    hp: 0,
    life: life ? addFailures(life, critical ? 2 : 1) : { status: "dying", successes: 0, failures: 0 },
  };
}

export function syncHeroVitality(character: Character, actor: Combatant): Character {
  const supplies = characterSupplies(character);
  const magic = actor.wildShape?.magic;
  const permanentForm = actor.wildShape && magic?.spell === "true_polymorph" && !magic.concentrationId && actor.hp > 0
    ? { form: actor.wildShape.form, hp: actor.hp } : undefined;
  const fiendHp = actor.temporaryHp?.fiend ? actor.temporaryHp.amount : undefined;
  const formChanged = permanentForm?.form !== supplies.permanentForm?.form || permanentForm?.hp !== supplies.permanentForm?.hp;
  const lostTranquility = supplies.tranquility && !actor.timedEffects?.some((effect) => effect.tranquility);
  const attempts = actor.relentlessRageAttempts ?? 0;
  const triedRage = character.className === "barbarian" && character.level >= 11 && attempts > (supplies.relentlessRageAttempts ?? 0);
  const spentRelentless = actor.wildShapeRelentlessSpent && !supplies.wildShapeRelentlessSpent;
  const fatigueChanged = actor.exhaustion !== supplies.exhaustion;
  const pactChanged = actor.pactWeapon !== supplies.conjuredPactWeapon?.weapon ||
    actor.pactWeaponTwoHanded !== supplies.conjuredPactWeapon?.twoHanded;
  const maxHp = Math.max(1, character.maxHp + (supplies.exhaustionHpLoss ?? 0) - (actor.exhaustionHpLoss ?? 0));
  const withForm = formChanged || supplies.fiendHp !== fiendHp || lostTranquility || triedRage || spentRelentless || fatigueChanged || pactChanged
    ? { ...character, maxHp, supplies: { ...supplies, revision: supplies.revision + 1, permanentForm, fiendHp,
       ...(fatigueChanged && { exhaustion: actor.exhaustion, exhaustionHpLoss: actor.exhaustionHpLoss }),
       ...(pactChanged && { conjuredPactWeapon: actor.pactWeapon ? { weapon: actor.pactWeapon, twoHanded: actor.pactWeaponTwoHanded } : undefined }),
       ...(triedRage && { relentlessRageAttempts: attempts }),
       ...(spentRelentless && { wildShapeRelentlessSpent: true as const }),
      ...(lostTranquility && { tranquility: undefined }) } } : character;
  if (actor.wildShape) {
    const hp = Math.min(maxHp, actor.wildShape.normalHp);
    return hp === character.hp ? withForm : { ...withForm, hp, life: lifeAtZero({ hp, maxHp: character.maxHp }) };
  }
  const enduranceSpent = actor.relentlessEnduranceSpent && !character.supplies?.relentlessEnduranceSpent;
  const hp = Math.min(maxHp, actor.hp);
  if (!enduranceSpent && character.hp === hp && equalLife(character, actor)) return withForm;
  return { ...withForm, hp, life: actor.life,
    ...(enduranceSpent && { supplies: { ...characterSupplies(withForm), revision: supplies.revision + 1, relentlessEnduranceSpent: true } }) };
}

export function healingBlocked(target: Pick<Vitality, "timedEffects" | "repeatingPoison" | "kind" | "monsterKind">): boolean {
  return Boolean((target.kind === "monster" && monsterStats({ kind: target.kind, monsterKind: target.monsterKind })?.swarm) ||
    target.repeatingPoison?.blocksHealing ||
    target.timedEffects?.some(({ spell, endsAtTurnEnd }) => spell === "chill_touch" && !endsAtTurnEnd));
}

export function healHero<T extends Vitality>(target: T, amount: number): T {
  if (lifeAtZero(target)?.status === "dead" || healingBlocked(target)) return target;
  const shape = !target.kind ? target.supplies?.carriedWildShape : undefined;
  if (shape) {
    const hp = Math.min(BESTIARY[shape.form].hp, shape.hp + Math.max(0, Math.floor(amount)));
    if (hp === shape.hp) return target;
    const supplies = characterSupplies(target);
    return { ...target, supplies: { ...supplies, revision: supplies.revision + 1, carriedWildShape: { ...shape, hp } } };
  }
  const hp = Math.min(target.maxHp, target.hp + Math.max(0, Math.floor(amount)));
  return hp > 0 ? { ...target, hp, life: undefined } : target;
}

function deathSaveProficiency(target: Vitality) {
  return target.diamondSoulBonus ?? (target.className === "monk" && (target.level ?? 0) >= 14 ? target.proficiencyBonus ?? 0 : 0);
}

export function deathSaveRoll(target: Vitality, rng: Rng = defaultRng, modifier = 0, advantage = false) {
  const penalty = target.resurrectionPenalty ?? target.supplies?.resurrectionPenalty ?? 0;
  const bonus = deathSaveProficiency(target);
  const disadvantage = (target.exhaustion ?? target.supplies?.exhaustion ?? 0) >= 3;
  return rollD20(modifier + bonus - penalty, advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage",
    rng, undefined, hasHalflingLuck(target.lineage));
}

export function rollDeathSave<T extends Vitality>(target: T, rng: Rng = defaultRng, modifier = 0, advantage = false) {
  if (!isDying(target)) return null;
  return applyDeathSaveRoll(target, deathSaveRoll(target, rng, modifier, advantage));
}

export function applyDeathSaveRoll<T extends Vitality>(target: T, rolled: D20Result) {
  const life = lifeAtZero(target);
  if (life?.status !== "dying") return null;
  const { natural } = rolled;
  const faces = { roll: rolled };
  if (natural === 20) return { natural, ...faces, target: healHero(target, 1) };
  if (natural === 1 || rolled.total < 10) {
    return { natural, ...faces, target: { ...target, life: addFailures(life, natural === 1 ? 2 : 1) } };
  }
  const successes = life.successes + 1;
  const next: LifeState = successes >= 3 ? { status: "stable" } : { ...life, successes };
  return { natural, ...faces, target: { ...target, life: next } };
}

export function describeDeathSave(name: string, natural: number, target: Vitality, auraBonus = 0, spellBonus = 0, inspiration = 0): string {
  const life = lifeAtZero(target);
  const result = !life ? "regains 1 HP"
    : life.status === "dead" ? "dies"
    : life.status === "stable" ? "stabilizes at 0 HP"
    : `${life.successes} successes and ${life.failures} failures`;
  const penalty = target.resurrectionPenalty ?? target.supplies?.resurrectionPenalty ?? 0;
  const bonus = deathSaveProficiency(target);
  const modifiers = (bonus ? ` + ${bonus} from Diamond Soul` : "") + (auraBonus ? ` + ${auraBonus} from Aura of Protection` : "") +
    (spellBonus > 0 ? ` + ${spellBonus} from spell effects` : spellBonus < 0 ? ` − ${-spellBonus} from spell effects` : "") +
    (inspiration ? ` + ${inspiration} from Bardic Inspiration` : "") + (penalty ? ` − ${penalty} from resurrection recovery` : "");
  const roll = modifiers ? `${natural}${modifiers} = ${natural + bonus + auraBonus + spellBonus + inspiration - penalty}` : String(natural);
  return `${name} rolls ${roll} on a death saving throw — ${result}.`;
}

export function tryStabilize<T extends Vitality>(
  medic: SkilledCharacter,
  target: T,
  rng: Rng = defaultRng,
  mode: RollMode = "normal",
) {
  if (!isDying(target)) return null;
  return applyMedicineCheck(target, rollMedicineCheck(medic, mode, rng));
}

export function rollMedicineCheck(medic: SkilledCharacter, mode: RollMode, rng: Rng = defaultRng, bonus = 0, actor?: Combatant) {
  const modifier = skillCheckModifier(medic, "medicine", actor) + bonus;
  return rollD20(modifier, mode, rng, reliableTalentMinimum(medic, "medicine"), hasHalflingLuck(medic.lineage));
}

export function applyMedicineCheck<T extends Vitality>(target: T, roll: D20Result) {
  if (!isDying(target)) return null;
  const dc = 10;
  const success = roll.total >= dc;
  const next = success ? stabilizeHero(target) ?? target : target;
  return { roll, dc, success, target: next };
}

export function recoverStableHero<T extends Vitality>(target: T, rng: Rng = defaultRng) {
  if (lifeAtZero(target)?.status !== "stable") return null;
  return { hours: rollDie(4, rng), target: healHero(target, 1) };
}
