import type { Ability, Character, Combatant, Skill, SkillCheck } from "@dnd/shared";
import { wildShapeAbilityModifier, wildShapeStats } from "./bestiary";
import { abilityModifier, applyCheckFloor, type D20Result } from "./dice";
import { remarkableAthleteBonus } from "./martial";
import { characterSupplies, LanguageSchema, ToolProficiencySchema } from "@dnd/shared";
import { favorsEnemy, favorsTerrain } from "./ranger";

export function indomitableMight(hero: Pick<Character, "className" | "level" | "abilities">, ability: Ability,
  actor?: Combatant | null) {
  return ability === "str" && hero.className === "barbarian" && hero.level >= 18 && !actor?.wildShape
    ? hero.abilities.str : undefined;
}

export function physicalCheckResult(actor: Combatant, ability: Ability, roll: D20Result) {
  return ability === "str" && !actor.wildShape && actor.strengthCheckFloor
    ? applyCheckFloor(roll, actor.strengthCheckFloor) : roll;
}

export function characterTraining(character: Pick<Character, "className" | "lineage" | "supplies">) {
  const ancestry = character.lineage?.key;
  const native = ancestry && ({
    human: "", half_elf: "Elvish", high_elf: "Elvish", half_orc: "Orc", dragonborn: "Draconic",
    hill_dwarf: "Dwarvish", lightfoot_halfling: "Halfling", rock_gnome: "Gnomish", tiefling: "Infernal",
  })[ancestry];
  const languages = new Set<string>(["Common"]);
  if (native) languages.add(native);
  if (character.className === "sorcerer" && character.supplies?.draconicBloodline) languages.add("Draconic");
  if (character.className === "ranger") {
    for (const { language } of character.supplies?.favoredEnemies ?? []) {
      if (language) languages.add(language);
    }
  }
  const tools = new Set<string>();
  if (character.className === "rogue") {
    languages.add("Thieves’ Cant");
    tools.add("Thieves’ tools");
  }
  if (character.className === "druid") {
    languages.add("Druidic");
    tools.add("Herbalism kit");
  }
  if (ancestry === "rock_gnome") tools.add("Tinker’s tools");
  for (const choice of [...(character.supplies?.background?.training ?? []), ...(character.supplies?.classTools ?? []),
    character.supplies?.ancestryTraining]) {
    if (!choice) continue;
    if (LanguageSchema.safeParse(choice).success) languages.add(choice);
    if (ToolProficiencySchema.safeParse(choice).success) tools.add(choice);
  }
  return { languages: [...languages], tools: [...tools] };
}

type Trainee = Pick<Character, "className" | "lineage" | "supplies">;

export function ancestryTrainingOptions(character: Trainee) {
  const key = character.lineage?.key;
  if (!key || character.supplies?.ancestryTraining) return [];
  const { languages, tools } = characterTraining(character);
  if (key === "hill_dwarf") {
    const options = ["Smith’s tools", "Brewer’s supplies", "Mason’s tools"] as const;
    return options.filter((choice) => !tools.includes(choice));
  }
  if (key === "human" || key === "high_elf" || key === "half_elf") {
    return LanguageSchema.options.filter((choice) => !languages.includes(choice));
  }
  return [];
}

export function classToolOptions(character: Trainee) {
  const { className, supplies } = character;
  const count = supplies?.classTools?.length ?? 0;
  const limit = className === "bard" ? 3 : className === "monk" ? 1 : 0;
  if (count >= limit) return [];
  const { tools } = characterTraining(character);
  const instruments = ["Bagpipes", "Drum", "Dulcimer", "Flute", "Lute", "Lyre", "Horn", "Pan flute", "Shawm", "Viol"];
  return ToolProficiencySchema.options.filter((choice) => !tools.includes(choice) &&
    (instruments.includes(choice) || (className === "monk" && choice !== "Thieves’ tools" && choice !== "Navigator’s tools" &&
      / (tools|supplies|utensils)$/.test(choice))));
}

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

export function ancestryHistory(character: Pick<Character, "lineage">, skill: Skill, subject?: SkillCheck["historySubject"]) {
  if (skill !== "history" || !subject) return false;
  return subject === "stonework" ? character.lineage?.key === "hill_dwarf" : character.lineage?.key === "rock_gnome";
}

export function favoredEnemyAdvantage(hero: SkilledCharacter, { skill, enemySubject }: SkillCheck) {
  return Boolean(enemySubject && (enemySubject.purpose === "track" ? skill === "survival" : SKILL_ABILITY[skill] === "int") &&
    favorsEnemy(hero, enemySubject));
}

export function skillCheckModifier(
  character: SkilledCharacter,
  skill: Skill,
  actor?: Pick<Combatant, "wildShape" | "spellConditions">,
  subject?: SkillCheck["historySubject"],
  withDragon = false,
  relatedTerrain?: SkillCheck["relatedTerrain"],
): number {
  const ability = SKILL_ABILITY[skill];
  const dragonAffinity = withDragon && ability === "cha" && character.className === "sorcerer" && character.supplies?.draconicBloodline;
  const naturalExplorer = (ability === "int" || ability === "wis") && favorsTerrain(character, relatedTerrain);
  const proficiency = ancestryHistory(character, skill, subject) ? 2 * character.proficiencyBonus : character.skills.includes(skill)
    ? character.proficiencyBonus * (dragonAffinity || naturalExplorer || character.expertise?.includes(skill) ? 2 : 1)
    : untrainedCheckBonus(character, ability);
  const feebleminded = (ability === "int" || ability === "cha") && actor?.spellConditions?.some(({ spell }) => spell === "feeblemind");
  const shaped = actor ?? { wildShape: character.supplies?.carriedWildShape };
  const modifier = (feebleminded ? -5 : wildShapeAbilityModifier(shaped, ability) ?? abilityModifier(character.abilities[ability])) + proficiency;
  const beastStealth = skill === "stealth" ? wildShapeStats(shaped)?.stealth : undefined;
  return Math.max(modifier, beastStealth ?? modifier) - (character.supplies?.resurrectionPenalty ?? 0);
}

export function expertiseLimit(character: Pick<Character, "className" | "level">): number {
  if (character.className === "rogue") return character.level >= 6 ? 4 : 2;
  if (character.className === "bard" && character.level >= 3) return character.level >= 10 ? 4 : 2;
  return 0;
}

export function pendingExpertise(character: Pick<Character, "className" | "level" | "skills" | "expertise" | "supplies">): number {
  const used = (character.expertise?.length ?? 0) + Number(Boolean(character.supplies?.thievesExpertise));
  const available = character.skills.length + Number(character.className === "rogue");
  return Math.max(0, Math.min(expertiseLimit(character), available) - used);
}

export function chooseExpertise(character: Character, skills: Skill[], thievesTools = false) {
  if (thievesTools && (character.className !== "rogue" || character.supplies?.thievesExpertise)) {
    return { ok: false as const, error: "Only rogues can choose thieves’ tools for Expertise, once." };
  }
  const count = skills.length + Number(thievesTools);
  if (!count || count > pendingExpertise(character)) {
    return { ok: false as const, error: "Choose no more than the remaining Expertise picks." };
  }
  const alreadyChosen = character.expertise ?? [];
  if (new Set(skills).size !== skills.length ||
    skills.some((skill) => !character.skills.includes(skill) || alreadyChosen.includes(skill))) {
    return { ok: false as const, error: "Choose distinct proficient skills that do not already have Expertise." };
  }
  const supplies = characterSupplies(character);
  return { ok: true as const, character: { ...character, expertise: [...alreadyChosen, ...skills],
    ...(thievesTools && { supplies: { ...supplies, thievesExpertise: true as const, revision: supplies.revision + 1 } }) } };
}

export function reliableTalentMinimum(character: Pick<SkilledCharacter, "className" | "level" | "skills" | "lineage">,
  skill: Skill, subject?: SkillCheck["historySubject"]): 10 | undefined {
  return character.className === "rogue" && (character.level ?? 1) >= 11 &&
    (character.skills.includes(skill) || ancestryHistory(character, skill, subject)) ? 10 : undefined;
}
