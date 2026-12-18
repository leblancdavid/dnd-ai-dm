import { characterSupplies, WildShapeFormSchema, type Character, type CharacterSupplies, type Combatant, type CombatState, type WildShapeForm } from "@dnd/shared";
import { BESTIARY, type Monster } from "./bestiary";
import { battlefieldSaves, savingThrowModifier } from "./character";

export function wildShapeRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "druid" || character.level < 2) return 0;
  return character.level === 20 ? Infinity : Math.max(0, 2 - (character.supplies?.wildShapeSpent ?? 0));
}

export function wildShapeForms(level: number): WildShapeForm[] {
  if (level < 2) return [];
  const maxXp = level >= 8 ? 200 : level >= 4 ? 100 : 50;
  return WildShapeFormSchema.options.filter((form) => {
    const stats: Monster = BESTIARY[form];
    return stats.xp <= maxXp && (level >= 8 || !stats.flySpeed) && (level >= 4 || !stats.swimSpeed);
  });
}

export function assumeWildShape(character: Character, actor: Combatant, form: WildShapeForm, round: number) {
  if (actor.id !== character.id || actor.kind !== "pc" || actor.hp <= 0 || actor.moonbeamSuppressed || actor.wildShape?.magic ||
    !wildShapeRemaining(character) || !wildShapeForms(character.level).includes(form)) return null;
  return {
    actor: applyWildShape(character, actor, form, BESTIARY[form].hp, round + wildShapeDuration(character.level)),
    character: spendWildShape(character),
  };
}

function wildShapeDuration(level: number) {
  return Math.floor(level / 2) * 600;
}

function spendWildShape(character: Character, carriedWildShape?: CarriedForm) {
  const supplies = characterSupplies(character);
  return character.level === 20 && !carriedWildShape ? character : {
    ...character, supplies: { ...supplies, revision: supplies.revision + 1,
      ...(character.level < 20 && { wildShapeSpent: (supplies.wildShapeSpent ?? 0) + 1 }),
      ...(carriedWildShape && { carriedWildShape }) },
  };
}

function applyWildShape(character: Character, actor: Combatant, form: WildShapeForm, hp: number, expiresRound: number): Combatant {
  const stats = BESTIARY[form];
  const normal = revertWildShape(actor);
  const wildShape: NonNullable<Combatant["wildShape"]> = {
    form, normalHp: normal.hp, normalMaxHp: normal.maxHp, normalAc: normal.ac,
    concentrationSaveModifier: normal.concentration?.saveModifier,
    normalBattlefieldSaves: normal.battlefieldSaves ?? battlefieldSaves(character),
    normalPassivePerception: normal.passivePerception,
    expiresRound,
  };
  const shifted: Combatant = { ...normal, wildShape, hp, maxHp: stats.hp, ac: stats.ac, shillelagh: undefined,
    passivePerception: Math.max(normal.passivePerception ?? 0, stats.passivePerception) };
  shifted.battlefieldSaves = battlefieldSaves(character, shifted);
  if (normal.concentration) {
    shifted.concentration = { ...normal.concentration, saveModifier: savingThrowModifier(character, "con", shifted) };
  }
  return shifted;
}

type CarriedForm = NonNullable<CharacterSupplies["carriedWildShape"]>;

function withCarriedWildShape(hero: Character, shape?: CarriedForm) {
  const supplies = characterSupplies(hero);
  const before = supplies.carriedWildShape;
  if (before?.form === shape?.form && before?.hp === shape?.hp && before?.rounds === shape?.rounds &&
    before?.minute === shape?.minute && before?.inkSpent === shape?.inkSpent) return hero;
  return { ...hero, supplies: { ...supplies, revision: supplies.revision + 1, carriedWildShape: shape } };
}

export function useExplorationWildShape(hero: Character, minute: number, form?: WildShapeForm) {
  if (form === undefined) {
    if (!hero.supplies?.carriedWildShape) return { ok: false as const, error: "This hero is not in Wild Shape." };
    return { ok: true as const, target: withCarriedWildShape(hero), roll: null, action: "reverts from Wild Shape" };
  }
  if (!hero.hp || hero.supplies?.contactMadness || hero.supplies?.permanentForm ||
    !wildShapeRemaining(hero) || !wildShapeForms(hero.level).includes(form)) {
    return { ok: false as const, error: "Choose a form a conscious druid can use and check the remaining Wild Shape uses." };
  }
  const stats = BESTIARY[form];
  return { ok: true as const, target: spendWildShape(hero,
    { form, hp: stats.hp, rounds: wildShapeDuration(hero.level), minute }), roll: null,
    action: `takes ${stats.name} form with ${stats.hp} HP using Wild Shape` };
}

export function wildShapeAtMinute(hero: Character, minute: number) {
  const shape = hero.supplies?.carriedWildShape;
  if (!shape || minute < shape.minute || hero.hp <= 0) return;
  const rounds = shape.rounds - (minute - shape.minute) * 10;
  return rounds > 0 ? { ...shape, rounds, minute } : undefined;
}

export function expireExplorationWildShape(hero: Character, minute: number) {
  return hero.supplies?.carriedWildShape && !wildShapeAtMinute(hero, minute) ? withCarriedWildShape(hero) : hero;
}

export function explorationVitality(hero: Character) {
  const shape = hero.supplies?.carriedWildShape;
  return shape ? { hp: shape.hp, maxHp: BESTIARY[shape.form].hp, ac: BESTIARY[shape.form].ac } :
    { hp: hero.hp, maxHp: hero.maxHp, ac: hero.ac };
}

export function enterCarriedWildShape(hero: Character, actor: Combatant, minute: number, round: number) {
  const shape = wildShapeAtMinute(hero, minute);
  const rounds = shape ? shape.rounds - (round - 1) : 0;
  if (!shape || rounds <= 0) return actor;
  const shifted = applyWildShape(hero, actor, shape.form, shape.hp, round + rounds);
  return shifted.wildShape && shape.inkSpent ? { ...shifted, wildShape: { ...shifted.wildShape, inkSpent: true as const } } : shifted;
}

export function carryWildShape(hero: Character, combat: CombatState, minute: number) {
  const actor = combat.combatants.find(candidate => candidate.id === hero.id);
  if (!actor) {
    const shape = wildShapeAtMinute(hero, minute);
    const rounds = (shape?.rounds ?? 0) - (combat.round - 1);
    return withCarriedWildShape(hero, shape && rounds > 0 ? { ...shape, rounds } : undefined);
  }
  const shape = actor.wildShape;
  const form = shape && !shape.magic ? WildShapeFormSchema.safeParse(shape.form).data : undefined;
  const rounds = shape ? shape.expiresRound - combat.round : 0;
  return withCarriedWildShape(hero, form && actor.hp > 0 && rounds > 0
    ? { form, hp: actor.hp, rounds, minute, inkSpent: shape?.inkSpent } : undefined);
}

export function revertWildShape(actor: Combatant): Combatant {
  const shape = actor.wildShape;
  if (!shape) return actor;
  const concentration = actor.concentration && shape.concentrationSaveModifier !== undefined
    ? { ...actor.concentration, saveModifier: shape.concentrationSaveModifier } : actor.concentration;
  return { ...actor, hp: shape.normalHp, maxHp: shape.normalMaxHp, ac: shape.normalAc, battlefieldSaves: shape.normalBattlefieldSaves,
    passivePerception: shape.normalPassivePerception ?? actor.passivePerception,
    concentration: shape.normalHp > 0 ? concentration : undefined, wildShape: undefined,
    ...(shape.normalMonsterUses && { monsterSlotsUsed: shape.normalMonsterUses.slots, legendaryResistanceSpent: shape.normalMonsterUses.legendaryResistance,
      legendaryActionsSpent: shape.normalMonsterUses.legendaryActions, healingTouchSpent: shape.normalMonsterUses.healingTouch }),
    ...(shape.normalHp === 0 && { life: { status: "dying" as const, successes: 0, failures: 0 },
      conditions: [...new Set([...actor.conditions, "unconscious"])] }) };
}
