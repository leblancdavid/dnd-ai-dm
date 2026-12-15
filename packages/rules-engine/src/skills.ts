import type { Ability, Character, Combatant, Skill } from "@dnd/shared";
import { wildShapeAbilityModifier } from "./bestiary";
import { abilityModifier } from "./dice";
import { remarkableAthleteBonus } from "./martial";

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

type CheckProficiency = Pick<Character, "proficiencyBonus"> & Partial<Pick<Character, "className" | "level" | "martialTraining">>;
export type SkilledCharacter = CheckProficiency & Pick<Character, "abilities" | "skills" | "expertise" | "lineage" | "supplies">;

export function jackOfAllTradesBonus(character: CheckProficiency): number {
  return character.className === "bard" && (character.level ?? 1) >= 2 ? Math.floor(character.proficiencyBonus / 2) : 0;
}

export function untrainedCheckBonus(character: CheckProficiency, ability: Ability): number {
  const athlete = character.className && character.level
    ? remarkableAthleteBonus({ ...character, className: character.className, level: character.level }, ability) : 0;
  return Math.max(athlete, jackOfAllTradesBonus(character));
}

export function skillCheckModifier(
  character: SkilledCharacter,
  skill: Skill,
  actor?: Pick<Combatant, "wildShape" | "spellConditions">,
): number {
  const ability = SKILL_ABILITY[skill];
  const proficiency = character.skills.includes(skill)
    ? character.proficiencyBonus * (character.expertise?.includes(skill) ? 2 : 1)
    : untrainedCheckBonus(character, ability);
  const feebleminded = (ability === "int" || ability === "cha") && actor?.spellConditions?.some(({ spell }) => spell === "feeblemind");
  return (feebleminded ? -5 : wildShapeAbilityModifier(actor, ability) ?? abilityModifier(character.abilities[ability])) + proficiency -
    (character.supplies?.resurrectionPenalty ?? 0);
}

export function expertiseLimit(character: Pick<Character, "className" | "level">): number {
  if (character.className === "rogue") return character.level >= 6 ? 4 : 2;
  if (character.className === "bard" && character.level >= 3) return character.level >= 10 ? 4 : 2;
  return 0;
}

export function pendingExpertise(character: Pick<Character, "className" | "level" | "skills" | "expertise">): number {
  const used = character.expertise?.length ?? 0;
  return Math.max(0, Math.min(expertiseLimit(character), character.skills.length) - used);
}

export function chooseExpertise(character: Character, skills: Skill[]) {
  if (!skills.length || skills.length > pendingExpertise(character)) {
    return { ok: false as const, error: "Choose no more than the remaining Expertise picks." };
  }
  const alreadyChosen = character.expertise ?? [];
  if (new Set(skills).size !== skills.length ||
    skills.some((skill) => !character.skills.includes(skill) || alreadyChosen.includes(skill))) {
    return { ok: false as const, error: "Choose distinct proficient skills that do not already have Expertise." };
  }
  return { ok: true as const, character: { ...character, expertise: [...alreadyChosen, ...skills] } };
}

export function reliableTalentMinimum(character: Pick<SkilledCharacter, "className" | "level" | "skills">, skill: Skill): 10 | undefined {
  return character.className === "rogue" && (character.level ?? 1) >= 11 && character.skills.includes(skill) ? 10 : undefined;
}
