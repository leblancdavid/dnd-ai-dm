import type { Character, CharacterSupplies, Invocation } from "@dnd/shared";
import { blastInvocationActive, characterSpells, type SpellPreparer } from "./spells";

export const INVOCATIONS = {
  agonizing_blast: { name: "Agonizing Blast", description: "Add your Charisma modifier to the damage of each Eldritch Blast beam that hits." },
  eldritch_spear: { name: "Eldritch Spear", description: "Extend Eldritch Blast’s range from 120 to 300 feet." },
  beguiling_influence: { name: "Beguiling Influence", description: "Gain proficiency in Deception and Persuasion. Existing proficiencies don’t stack." },
  devils_sight: { name: "Devil’s Sight", description: "See normally in natural and magical darkness out to 120 feet." },
} satisfies Record<Invocation, { name: string; description: string }>;

const socialSkills = ["deception", "persuasion"] as const;

export function invocationLimit(level: number) {
  return level < 2 ? 0 : level < 5 ? 2 : 3;
}

export function validInvocations(hero: SpellPreparer & Pick<Character, "skills">) {
  const training = hero.supplies?.invocations;
  if (!training) return true;
  const { known, trainedAt, grantedSkills } = training;
  if (hero.className !== "warlock" || trainedAt > hero.level || known.length > invocationLimit(trainedAt) ||
      new Set(known).size !== known.length || new Set(grantedSkills).size !== grantedSkills.length) return false;
  if (blastInvocationActive(hero) && !characterSpells(hero).some(spell => spell.key === "eldritch_blast")) return false;
  return known.includes("beguiling_influence")
    ? socialSkills.every(skill => hero.skills.includes(skill)) &&
      !grantedSkills.some(skill => hero.supplies?.background?.skills.includes(skill))
    : !grantedSkills.length;
}

export function chooseInvocation(hero: Character, next: CharacterSupplies, invocation: Invocation, replace?: Invocation) {
  const previous = next.invocations;
  if (replace && (!previous?.known.includes(replace) || previous.trainedAt >= hero.level || replace === invocation)) {
    return { ok: false as const, error: "Replace one known invocation when you gain a warlock level." };
  }
  const known = [...(previous?.known ?? []).filter(key => key !== replace), invocation];
  // A later replacement must preserve skills learned from class, ancestry or background.
  const skills = replace === "beguiling_influence"
    ? hero.skills.filter(skill => !previous?.grantedSkills.some(grant => grant === skill)) : hero.skills;
  const grantedSkills = invocation === "beguiling_influence" ? socialSkills.filter(skill => !skills.includes(skill))
    : replace === "beguiling_influence" ? [] : previous?.grantedSkills ?? [];
  next.invocations = { known, grantedSkills, trainedAt: hero.level };
  const target = { ...hero, supplies: next, skills: invocation === "beguiling_influence" ? [...skills, ...grantedSkills] : skills };
  if (!validInvocations(target)) return { ok: false as const, error: "Choose an available warlock invocation and satisfy its cantrip prerequisite." };
  const action = replace ? `replaces ${INVOCATIONS[replace].name} with` : "learns";
  return { ok: true as const, target, roll: null, action: `${action} ${INVOCATIONS[invocation].name}` };
}
