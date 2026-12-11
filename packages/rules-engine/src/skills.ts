import type { Ability, Character, Skill } from "@dnd/shared";
import { abilityModifier } from "./dice";

export const SKILL_ABILITY: Record<Skill, Ability> = {
  acrobatics: "dex",
  animalHandling: "wis",
  arcana: "int",
  athletics: "str",
  deception: "cha",
  history: "int",
  insight: "wis",
  intimidation: "cha",
  investigation: "int",
  medicine: "wis",
  nature: "int",
  perception: "wis",
  performance: "cha",
  persuasion: "cha",
  religion: "int",
  sleightOfHand: "dex",
  stealth: "dex",
  survival: "wis",
};

export function skillCheckModifier(
  character: Pick<Character, "abilities" | "skills" | "proficiencyBonus">,
  skill: Skill,
): number {
  return abilityModifier(character.abilities[SKILL_ABILITY[skill]]) +
    (character.skills.includes(skill) ? character.proficiencyBonus : 0);
}
