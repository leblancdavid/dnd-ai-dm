import type { Ability, Character, Lineage, Skill } from "@dnd/shared";

interface LineagePreset {
  name: string;
  bonuses: Partial<Record<Ability, number>>;
  speed: number;
  size: "Small" | "Medium";
  skill?: Skill;
  hpPerLevel?: number;
  darkvision?: number;
}

export const LINEAGES: Record<Lineage["key"], LineagePreset> = {
  human: { name: "Human", bonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 }, speed: 30, size: "Medium" },
  hill_dwarf: { name: "Hill Dwarf", bonuses: { con: 2, wis: 1 }, speed: 25, size: "Medium", hpPerLevel: 1, darkvision: 60 },
  high_elf: { name: "High Elf", bonuses: { dex: 2, int: 1 }, speed: 30, size: "Medium", skill: "perception", darkvision: 60 },
  lightfoot_halfling: { name: "Lightfoot Halfling", bonuses: { dex: 2, cha: 1 }, speed: 25, size: "Small" },
  dragonborn: { name: "Dragonborn", bonuses: { str: 2, cha: 1 }, speed: 30, size: "Medium" },
  rock_gnome: { name: "Rock Gnome", bonuses: { int: 2, con: 1 }, speed: 25, size: "Small", darkvision: 60 },
  half_elf: { name: "Half-Elf", bonuses: { cha: 2 }, speed: 30, size: "Medium", darkvision: 60 },
  half_orc: { name: "Half-Orc", bonuses: { str: 2, con: 1 }, speed: 30, size: "Medium", skill: "intimidation", darkvision: 60 },
  tiefling: { name: "Tiefling", bonuses: { int: 1, cha: 2 }, speed: 30, size: "Medium", darkvision: 60 },
};

export function lineageSkillChoices(lineage?: Lineage): Skill[] {
  if (lineage?.key === "half_elf") return [...lineage.skillChoices];
  const skill = lineage && LINEAGES[lineage.key].skill;
  return skill ? [skill] : [];
}

export function walkingSpeedFor(character: Pick<Character, "className" | "level" | "lineage" | "supplies">): number {
  const speed = character.lineage ? LINEAGES[character.lineage.key].speed : 30;
  if (character.className === "barbarian" && character.level >= 5) {
    // The current Barbarian gear list contains only light and medium armor.
    return speed + 10;
  }
  if (character.className === "monk" && character.level >= 2 && !character.supplies?.equipment?.armor) {
    return speed + 10 + 5 * [6, 10, 14, 18].filter((level) => character.level >= level).length;
  }
  return speed;
}
