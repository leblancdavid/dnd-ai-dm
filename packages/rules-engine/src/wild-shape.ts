import { characterSupplies, WildShapeFormSchema, type Character, type Combatant, type WildShapeForm } from "@dnd/shared";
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
  const stats = BESTIARY[form];
  const normal = revertWildShape(actor);
  const wildShape: NonNullable<Combatant["wildShape"]> = {
    form, normalHp: normal.hp, normalMaxHp: normal.maxHp, normalAc: normal.ac,
    concentrationSaveModifier: normal.concentration?.saveModifier,
    normalBattlefieldSaves: normal.battlefieldSaves ?? battlefieldSaves(character),
    expiresRound: round + Math.floor(character.level / 2) * 600,
  };
  const shifted: Combatant = { ...normal, wildShape, hp: stats.hp, maxHp: stats.hp, ac: stats.ac, shillelagh: undefined };
  shifted.battlefieldSaves = battlefieldSaves(character, shifted);
  if (normal.concentration) {
    shifted.concentration = { ...normal.concentration, saveModifier: savingThrowModifier(character, "con", shifted) };
  }
  const supplies = characterSupplies(character);
  return {
    actor: shifted,
    character: character.level === 20 ? character : {
      ...character, supplies: { ...supplies, revision: supplies.revision + 1, wildShapeSpent: (supplies.wildShapeSpent ?? 0) + 1 },
    },
  };
}

export function revertWildShape(actor: Combatant): Combatant {
  const shape = actor.wildShape;
  if (!shape) return actor;
  const concentration = actor.concentration && shape.concentrationSaveModifier !== undefined
    ? { ...actor.concentration, saveModifier: shape.concentrationSaveModifier } : actor.concentration;
  return { ...actor, hp: shape.normalHp, maxHp: shape.normalMaxHp, ac: shape.normalAc, battlefieldSaves: shape.normalBattlefieldSaves,
    concentration: shape.normalHp > 0 ? concentration : undefined, wildShape: undefined,
    ...(shape.normalMonsterUses && { monsterSlotsUsed: shape.normalMonsterUses.slots, legendaryResistanceSpent: shape.normalMonsterUses.legendaryResistance,
      legendaryActionsSpent: shape.normalMonsterUses.legendaryActions, healingTouchSpent: shape.normalMonsterUses.healingTouch }),
    ...(shape.normalHp === 0 && { life: { status: "dying" as const, successes: 0, failures: 0 },
      conditions: [...new Set([...actor.conditions, "unconscious"])] }) };
}
