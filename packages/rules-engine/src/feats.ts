/**
 * A small set of feats that can be taken instead of an Ability Score
 * Improvement. Each feat has effects the engine can apply deterministically:
 * extra hit points, an initiative bonus, passive perception/investigation, or
 * new skill proficiencies.
 */

import type { Ability, Character, FeatKey, Skill } from "@dnd/shared";
import { abilityModifier } from "./dice";
import { skillCheckModifier, type SkilledCharacter } from "./skills";

export interface Feat {
  key: FeatKey;
  name: string;
  description: string;
  /** Extra hit points per character level. */
  hpPerLevel?: number;
  /** Flat bonus to initiative rolls. */
  initiativeBonus?: number;
  /** Bonus to passive Perception and Investigation. */
  passiveBonus?: number;
  /** Number of new skill proficiencies the feat grants. */
  skillChoices?: number;
  prerequisite?: { ability: Ability; minimum: number };
}

export function meetsFeatPrerequisite(character: Pick<Character, "abilities">, key: FeatKey) {
  const requirement = FEATS[key].prerequisite;
  return !requirement || character.abilities[requirement.ability] >= requirement.minimum;
}

export const FEATS: Record<FeatKey, Feat> = {
  grappler: {
    key: "grappler",
    name: "Grappler",
    description: "Requires Strength 13. Gain advantage on attacks against a creature you grapple. Use an action to try to pin it, restraining both of you until the grapple ends.",
    prerequisite: { ability: "str", minimum: 13 },
  },
  tough: {
    key: "tough",
    name: "Tough",
    description:
      "Your hit point maximum increases by 2 for every level you have.",
    hpPerLevel: 2,
  },
  alert: {
    key: "alert",
    name: "Alert",
    description: "You gain +5 initiative, cannot be surprised while conscious, and being unseen by you does not give attackers advantage.",
    initiativeBonus: 5,
  },
  observant: {
    key: "observant",
    name: "Observant",
    description:
      "You gain a +5 bonus to passive Perception and passive Investigation.",
    passiveBonus: 5,
  },
  skilled: {
    key: "skilled",
    name: "Skilled",
    description: "You gain proficiency in three skills of your choice.",
    skillChoices: 3,
  },
};

/** Extra max HP from feats at a given level. */
export function featHpBonus(
  feats: FeatKey[] | undefined,
  level: number,
): number {
  const perLevel = (feats ?? []).reduce(
    (sum, key) => sum + (FEATS[key]?.hpPerLevel ?? 0),
    0,
  );
  return perLevel * Math.max(1, Math.floor(level));
}

/** Flat bonus added to a character's initiative roll. */
export function initiativeBonusFor(feats: FeatKey[] | undefined): number {
  return (feats ?? []).reduce(
    (sum, key) => sum + (FEATS[key]?.initiativeBonus ?? 0),
    0,
  );
}

/** The 10 + modifier passive score for a skill, including Observant. */
export function passiveSkillScore(
  character: SkilledCharacter & { feats?: FeatKey[] },
  skill: Skill,
): number {
  const observant = character.feats?.includes("observant") ?? false;
  const featBonus =
    observant && (skill === "perception" || skill === "investigation")
      ? (FEATS.observant.passiveBonus ?? 0)
      : 0;
  return 10 + skillCheckModifier(character, skill) + featBonus;
}
