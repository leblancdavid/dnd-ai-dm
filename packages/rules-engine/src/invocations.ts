import type { Character, CharacterSupplies, Invocation, SpellKey } from "@dnd/shared";
import { blastInvocationActive, characterSpells, hasPactChain, SPELLS, type Spell, type SpellPreparer } from "./spells";

export const INVOCATIONS = {
  agonizing_blast: { name: "Agonizing Blast", description: "Add your Charisma modifier to the damage of each Eldritch Blast beam that hits." },
  eldritch_spear: { name: "Eldritch Spear", description: "Extend Eldritch Blast’s range from 120 to 300 feet." },
  repelling_blast: { name: "Repelling Blast", description: "Each Eldritch Blast hit can push its target up to 10 feet directly away from you." },
  beguiling_influence: { name: "Beguiling Influence", description: "Gain proficiency in Deception and Persuasion. Existing proficiencies don’t stack." },
  devils_sight: { name: "Devil’s Sight", description: "See normally in natural and magical darkness out to 120 feet." },
  beast_speech: { name: "Beast Speech", description: "Cast Speak with Animals at will without a spell slot." },
  eldritch_sight: { name: "Eldritch Sight", description: "Cast Detect Magic at will without a spell slot." },
  mask_of_many_faces: { name: "Mask of Many Faces", description: "Cast Disguise Self at will without a spell slot." },
  misty_visions: { name: "Misty Visions", description: "Cast Silent Image at will without a spell slot or material components." },
  armor_of_shadows: { name: "Armor of Shadows", description: "Cast Mage Armor on yourself at will without a spell slot or material components." },
  fiendish_vigor: { name: "Fiendish Vigor", description: "Cast 1st-level False Life on yourself at will without a spell slot or material components." },
  book_of_ancient_secrets: { name: "Book of Ancient Secrets", description: "Add two 1st-level rituals to your Book of Shadows, then copy written rituals up to half your warlock level, rounded up." },
  thief_of_five_fates: { name: "Thief of Five Fates", description: "Cast Bane using a Pact Magic slot once per long rest." },
  eyes_of_the_rune_keeper: { name: "Eyes of the Rune Keeper", description: "Read writing in any language." },
   voice_of_the_chain_master: { name: "Voice of the Chain Master", description: "Communicate telepathically and perceive through your familiar on the same plane. While using its senses, you can speak through it in your own voice." },
   gaze_of_two_minds: { name: "Gaze of Two Minds", description: "Touch a willing humanoid and use their senses until the end of your next turn. Use an action to maintain the connection across any distance on the same plane." },
} satisfies Record<Invocation, { name: string; description: string }>;

const explorationOnlyInvocationSpells: Partial<Record<Invocation, SpellKey>> = {
  beast_speech: "speak_with_animals",
  eldritch_sight: "detect_magic",
  mask_of_many_faces: "disguise_self",
  misty_visions: "silent_image",
};
const combatInvocationSpells: Partial<Record<Invocation, SpellKey>> = {
  armor_of_shadows: "mage_armor",
  fiendish_vigor: "false_life",
};
const explorationInvocationSpells = { ...explorationOnlyInvocationSpells, ...combatInvocationSpells };

export function isAtWillExplorationSpell(key: SpellKey) {
  return Object.values(explorationInvocationSpells).includes(key);
}

export function atWillInvocationSpells(hero: Pick<Character, "className" | "level" | "supplies">, mode: "exploration" | "combat" = "exploration"): Spell[] {
  if (hero.className !== "warlock" || !invocationLimit(hero.level)) return [];
  const grants = mode === "exploration" ? explorationInvocationSpells : combatInvocationSpells;
  return (hero.supplies?.invocations?.known ?? []).flatMap(invocation => {
    const key = grants[invocation];
    if (!key) return [];
    const spell = SPELLS[key];
    return [key === "mage_armor" ? { ...spell, range: "self" } : spell];
  });
}

const socialSkills = ["deception", "persuasion"] as const;

export function invocationLimit(level: number) {
  return level < 2 ? 0 : level < 5 ? 2 : 3;
}

export function hasRepellingBlast(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hero.className === "warlock" && hero.level >= 2 && Boolean(hero.supplies?.invocations?.known.includes("repelling_blast"));
}

export function hasThiefOfFiveFates(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hero.className === "warlock" && hero.level >= 2 && Boolean(hero.supplies?.invocations?.known.includes("thief_of_five_fates"));
}

export function hasEyesOfTheRuneKeeper(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hero.className === "warlock" && hero.level >= 2 && Boolean(hero.supplies?.invocations?.known.includes("eyes_of_the_rune_keeper"));
}

export function hasVoiceOfTheChainMaster(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hasPactChain(hero) && Boolean(hero.supplies?.invocations?.known.includes("voice_of_the_chain_master"));
}

export function hasGazeOfTwoMinds(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hero.className === "warlock" && invocationLimit(hero.level) > 0 &&
    Boolean(hero.supplies?.invocations?.known.includes("gaze_of_two_minds"));
}

export function validInvocations(hero: SpellPreparer & Pick<Character, "skills">) {
  const training = hero.supplies?.invocations;
  if (hero.supplies?.thiefOfFiveFatesSpent && (hero.className !== "warlock" || hero.level < 2 || !training)) return false;
  const rituals = hero.supplies?.ancientRituals;
  if (rituals && (hero.className !== "warlock" || hero.level < 3 || !hero.supplies?.pactTome || !training ||
    rituals.length < 2 || new Set(rituals).size !== rituals.length ||
    rituals.some((key, index) => !SPELLS[key].ritual || SPELLS[key].level > (index < 2 ? 1 : Math.ceil(hero.level / 2))))) return false;
  if (!training) return true;
  const { known, trainedAt, grantedSkills } = training;
  if (hero.className !== "warlock" || trainedAt > hero.level || known.length > invocationLimit(trainedAt) ||
      new Set(known).size !== known.length || new Set(grantedSkills).size !== grantedSkills.length) return false;
  if ((known.includes("book_of_ancient_secrets") && !rituals) ||
    (known.includes("voice_of_the_chain_master") && !hasPactChain(hero)) ||
       (blastInvocationActive(hero) && !hero.supplies?.pactTome?.includes("eldritch_blast") &&
         !characterSpells(hero).some(spell => spell.key === "eldritch_blast"))) return false;
  return known.includes("beguiling_influence")
    ? socialSkills.every(skill => hero.skills.includes(skill)) &&
      !grantedSkills.some(skill => hero.supplies?.background?.skills.includes(skill))
    : !grantedSkills.length;
}

export function chooseInvocation(hero: Character, next: CharacterSupplies, invocation: Invocation, replace?: Invocation, rituals?: [SpellKey, SpellKey]) {
  if (invocation === "voice_of_the_chain_master" && !hasPactChain(hero)) {
    return { ok: false as const, error: "Voice of the Chain Master requires Pact of the Chain." };
  }
  const previous = next.invocations;
  if (replace && (!previous?.known.includes(replace) || previous.trainedAt >= hero.level || replace === invocation)) {
    return { ok: false as const, error: "Replace one known invocation when you gain a warlock level." };
  }
  const needsRituals = invocation === "book_of_ancient_secrets" && !next.ancientRituals;
  if (needsRituals) {
    if (!next.pactTome || !rituals || rituals[0] === rituals[1] || rituals.some(key => SPELLS[key].level !== 1 || !SPELLS[key].ritual)) {
      return { ok: false as const, error: "Choose Pact of the Tome and two different 1st-level ritual spells." };
    }
    next.ancientRituals = rituals;
  } else if (rituals) return { ok: false as const, error: "Choose starting rituals only when first learning Book of Ancient Secrets." };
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
