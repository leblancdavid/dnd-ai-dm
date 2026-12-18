import type { Ability, Character, DamageType, DragonAncestry, Lineage, Skill, SpellKey } from "@dnd/shared";
import { HEAVY_ARMOR_STRENGTH } from "@dnd/shared";
import { encumbrancePenalty } from "./load";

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

export const DRACONIC_ANCESTRIES: Record<DragonAncestry, { damageType: DamageType; shape: "line" | "cone"; save: "dex" | "con" }> = {
  black: { damageType: "acid", shape: "line", save: "dex" },
  blue: { damageType: "lightning", shape: "line", save: "dex" },
  brass: { damageType: "fire", shape: "line", save: "dex" },
  bronze: { damageType: "lightning", shape: "line", save: "dex" },
  copper: { damageType: "acid", shape: "line", save: "dex" },
  gold: { damageType: "fire", shape: "cone", save: "dex" },
  green: { damageType: "poison", shape: "cone", save: "con" },
  red: { damageType: "fire", shape: "cone", save: "dex" },
  silver: { damageType: "cold", shape: "cone", save: "con" },
  white: { damageType: "cold", shape: "cone", save: "con" },
};

export function draconicAncestry(lineage?: Lineage | null) {
  return lineage?.key === "dragonborn" ? DRACONIC_ANCESTRIES[lineage.dragon ?? "red"] : undefined;
}

export function lineageResists(lineage: Lineage | null | undefined, damage: DamageType): boolean {
  return (lineage?.key === "tiefling" && damage === "fire") ||
    (lineage?.key === "hill_dwarf" && damage === "poison") || draconicAncestry(lineage)?.damageType === damage;
}

export function hasFeyAncestry(lineage?: Lineage | null): boolean {
  return lineage?.key === "high_elf" || lineage?.key === "half_elf";
}

export function hasHalflingLuck(lineage?: Lineage | null): boolean {
  return lineage?.key === "lightfoot_halfling";
}

export function highElfCantrip(lineage?: Lineage | null): SpellKey | undefined {
  return lineage?.key === "high_elf" ? lineage.cantrip ?? "light" : undefined;
}

export function lineageSaveAdvantage(lineage: Lineage | null | undefined, ability: Ability, options: {
  magical?: boolean; poison?: boolean; charm?: boolean; fear?: boolean;
}): boolean {
  return Boolean((options.poison && lineage?.key === "hill_dwarf") ||
    (options.fear && lineage?.key === "lightfoot_halfling") ||
    (options.charm && hasFeyAncestry(lineage)) ||
    (options.magical && lineage?.key === "rock_gnome" && (ability === "int" || ability === "wis" || ability === "cha")));
}

export function lineageTraitNotes(lineage?: Lineage): string[] {
  switch (lineage?.key) {
    case "hill_dwarf": return ["Dwarven Resilience: resist poison damage and roll poison saves with advantage.",
      "Stonecunning: double proficiency on History checks about the origin of stonework."];
    case "high_elf": return ["Fey Ancestry: advantage against charm and immunity to magical sleep.",
      "High Elf Cantrip: your ancestry cantrip uses Intelligence."];
    case "half_elf": return ["Fey Ancestry: advantage against charm and immunity to magical sleep."];
    case "lightfoot_halfling": return ["Lucky: reroll one natural 1 on an attack, check, or save.",
      "Brave: advantage on saves against being frightened."];
    case "rock_gnome": return ["Gnome Cunning: advantage on Intelligence, Wisdom, and Charisma saves against magic.",
      "Artificer’s Lore: double proficiency on History checks about magic items, alchemical objects and technological devices."];
    case "half_orc": return ["Savage Attacks: roll one extra weapon damage die on a melee weapon critical hit.",
      "Relentless Endurance: stay at 1 HP instead of dropping to 0 HP without dying outright, once per long rest."];
    case "tiefling": return ["Hellish Resistance: resist fire damage.",
      "Infernal Legacy: know Thaumaturgy. From level 3, cast Hellish Rebuke at 2nd level once per long rest without a spell slot."];
    case "dragonborn": {
      const ancestry = DRACONIC_ANCESTRIES[lineage.dragon ?? "red"];
      return [`Draconic Ancestry: resist ${ancestry.damageType} damage.`,
        `Breath Weapon: exhale ${ancestry.damageType} in a ${ancestry.shape} once per short or long rest.`];
    }
    default: return [];
  }
}

export function lineageSkillChoices(lineage?: Lineage): Skill[] {
  if (lineage?.key === "half_elf") return [...lineage.skillChoices];
  const skill = lineage && LINEAGES[lineage.key].skill;
  return skill ? [skill] : [];
}

export function walkingSpeedFor(character: Pick<Character, "className" | "level" | "lineage" | "supplies"> &
  Partial<Pick<Character, "abilities">>): number {
  let speed = character.lineage ? LINEAGES[character.lineage.key].speed : 30;
  const armor = character.supplies?.equipment?.armor;
  if (character.className === "barbarian" && character.level >= 5 && !(armor && armor in HEAVY_ARMOR_STRENGTH)) {
    speed += 10;
  }
  if (character.className === "monk" && character.level >= 2 && !armor && !character.supplies?.equipment?.shield) {
    speed += 10 + 5 * [6, 10, 14, 18].filter((level) => character.level >= level).length;
  }
  if (character.supplies?.variantEncumbrance && character.abilities) {
    return Math.max(0, speed - encumbrancePenalty({ abilities: character.abilities, supplies: character.supplies }));
  }
  const minimum = armor && armor in HEAVY_ARMOR_STRENGTH ? HEAVY_ARMOR_STRENGTH[armor as keyof typeof HEAVY_ARMOR_STRENGTH] : 0;
  return character.lineage?.key !== "hill_dwarf" && (character.abilities?.str ?? 10) < minimum ? speed - 10 : speed;
}
