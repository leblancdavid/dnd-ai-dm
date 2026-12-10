/**
 * A small set of feats that can be taken instead of an Ability Score
 * Improvement. Each feat has effects the engine can apply deterministically:
 * extra hit points, an initiative bonus, passive perception/investigation, or
 * new skill proficiencies.
 */

import type { AbilityScores, FeatKey, Skill } from "@dnd/shared";
import { abilityModifier } from "./dice";
import { SKILL_ABILITY } from "./skills";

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
}

export const FEATS: Record<FeatKey, Feat> = {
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
    description: "You gain a +5 bonus to initiative.",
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
  character: {
    abilities: AbilityScores;
    skills: Skill[];
    proficiencyBonus: number;
    feats?: FeatKey[];
  },
  skill: Skill,
): number {
  const ability = SKILL_ABILITY[skill];
  const proficient = character.skills.includes(skill);
  const observant = character.feats?.includes("observant") ?? false;
  const featBonus =
    observant && (skill === "perception" || skill === "investigation")
      ? (FEATS.observant.passiveBonus ?? 0)
      : 0;
  return (
    10 +
    abilityModifier(character.abilities[ability]) +
    (proficient ? character.proficiencyBonus : 0) +
    featBonus
  );
}
