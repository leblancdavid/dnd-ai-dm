import type { Ability, ClassName, Skill } from "@dnd/shared";
import { abilityModifier, proficiencyBonus, rollDice, type Rng, defaultRng } from "./dice";

export interface WeaponPreset {
  name: string;
  /** Base damage dice without the ability modifier, e.g. "1d8". */
  damage: string;
  ability: Ability;
}

export interface ArmorPreset {
  base: number;
  addDex: boolean;
  addCon?: boolean;
}

export interface ClassPreset {
  key: ClassName;
  label: string;
  hitDie: number;
  primary: Ability;
  /** Order used to assign the standard array / rolled stats. */
  abilityPriority: Ability[];
  saveProficiencies: Ability[];
  skills: Skill[];
  armor: ArmorPreset;
  weapon: WeaponPreset;
  /** Ability used for spell save DC and spell attacks, if the class casts. */
  spellcasting?: Ability;
  blurb: string;
}

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

export const CLASS_PRESETS: Record<ClassName, ClassPreset> = {
  fighter: {
    key: "fighter",
    label: "Fighter",
    hitDie: 10,
    primary: "str",
    abilityPriority: ["str", "con", "dex", "wis", "cha", "int"],
    saveProficiencies: ["str", "con"],
    skills: ["athletics", "intimidation"],
    armor: { base: 16, addDex: false },
    weapon: { name: "Longsword", damage: "1d8", ability: "str" },
    blurb: "A disciplined warrior in chain mail. Durable and dependable in a fight.",
  },
  rogue: {
    key: "rogue",
    label: "Rogue",
    hitDie: 8,
    primary: "dex",
    abilityPriority: ["dex", "con", "wis", "cha", "int", "str"],
    saveProficiencies: ["dex", "int"],
    skills: ["stealth", "sleightOfHand", "perception"],
    armor: { base: 11, addDex: true },
    weapon: { name: "Shortsword", damage: "1d6", ability: "dex" },
    blurb: "Quick hands and quicker exits. Excels at stealth, locks and precision.",
  },
  wizard: {
    key: "wizard",
    label: "Wizard",
    hitDie: 6,
    primary: "int",
    abilityPriority: ["int", "dex", "con", "wis", "cha", "str"],
    saveProficiencies: ["int", "wis"],
    skills: ["arcana", "history", "investigation"],
    armor: { base: 10, addDex: true },
    weapon: { name: "Fire Bolt", damage: "1d10", ability: "int" },
    spellcasting: "int",
    blurb: "A scholar of the arcane with a fragile body and a devastating mind.",
  },
  cleric: {
    key: "cleric",
    label: "Cleric",
    hitDie: 8,
    primary: "wis",
    abilityPriority: ["wis", "con", "str", "dex", "cha", "int"],
    saveProficiencies: ["wis", "cha"],
    skills: ["medicine", "religion", "insight"],
    armor: { base: 14, addDex: false },
    weapon: { name: "Mace", damage: "1d6", ability: "str" },
    spellcasting: "wis",
    blurb: "A divine agent in scale mail. Heals wounds and channels radiant power.",
  },
  ranger: {
    key: "ranger",
    label: "Ranger",
    hitDie: 10,
    primary: "dex",
    abilityPriority: ["dex", "wis", "con", "str", "int", "cha"],
    saveProficiencies: ["str", "dex"],
    skills: ["survival", "nature", "perception"],
    armor: { base: 12, addDex: true },
    weapon: { name: "Longbow", damage: "1d8", ability: "dex" },
    spellcasting: "wis",
    blurb: "A wilderness hunter who reads tracks, terrain and the moods of beasts.",
  },
  barbarian: {
    key: "barbarian",
    label: "Barbarian",
    hitDie: 12,
    primary: "str",
    abilityPriority: ["str", "con", "dex", "wis", "cha", "int"],
    saveProficiencies: ["str", "con"],
    skills: ["athletics", "survival", "intimidation"],
    armor: { base: 10, addDex: true, addCon: true },
    weapon: { name: "Greataxe", damage: "1d12", ability: "str" },
    blurb: "Unarmoured fury. The biggest hit die and the loudest entrance.",
  },
};

export interface CharacterDraft {
  name: string;
  ancestry: string;
  className: ClassName;
  level: number;
  xp: number;
  slotsUsed: number[];
  abilities: Record<Ability, number>;
  maxHp: number;
  hp: number;
  ac: number;
  proficiencyBonus: number;
  skills: Skill[];
  notes: string;
  backstory: string;
}

/** SRD experience thresholds, index 0 is level 1. */
export const XP_THRESHOLDS = [
  0, 300, 900, 2_700, 6_500, 14_000, 23_000, 34_000, 48_000, 64_000, 85_000,
  100_000, 120_000, 140_000, 165_000, 195_000, 225_000, 265_000, 305_000,
  355_000,
] as const;

export const MAX_LEVEL = XP_THRESHOLDS.length;

/** The level reached by a lifetime XP total (capped at 20). */
export function levelForXp(xp: number): number {
  const total = Math.max(0, Math.floor(xp));
  let level = 1;
  for (let index = 1; index < XP_THRESHOLDS.length; index += 1) {
    if (total < XP_THRESHOLDS[index]) break;
    level = index + 1;
  }
  return level;
}

/** XP needed to reach a level. Levels below 1 clamp to 1. */
export function xpForLevel(level: number): number {
  const index = Math.min(Math.max(1, Math.floor(level)), MAX_LEVEL) - 1;
  return XP_THRESHOLDS[index] ?? 0;
}

/** XP total required for the next level, or null at level 20. */
export function xpToNextLevel(xp: number): number | null {
  const level = levelForXp(xp);
  if (level >= MAX_LEVEL) return null;
  return XP_THRESHOLDS[level] ?? null;
}

/** Max HP for a class/ability spread at a given level (average hit die gains). */
export function maxHpFor(
  preset: ClassPreset,
  abilities: Record<Ability, number>,
  level: number,
): number {
  const conMod = abilityModifier(abilities.con);
  const safeLevel = Math.max(1, Math.floor(level));
  const gainPerLevel = Math.max(1, Math.floor(preset.hitDie / 2) + 1 + conMod);
  return Math.max(1, preset.hitDie + conMod + (safeLevel - 1) * gainPerLevel);
}

/** Everything leveling needs to read and write on a character record. */
export interface LevelableCharacter {
  className: ClassName;
  abilities: Record<Ability, number>;
  level: number;
  xp: number;
  maxHp: number;
  hp: number;
  proficiencyBonus: number;
}

/**
 * Re-derives level and the stats it drives from the character's XP total.
 * Level never decreases, and the HP gained from a level-up is added to the
 * current total (capped at the new maximum).
 */
export function applyLevel<T extends LevelableCharacter>(
  character: T,
): { character: T; levelsGained: number } {
  const targetLevel = levelForXp(character.xp);
  if (targetLevel <= character.level) {
    return { character, levelsGained: 0 };
  }

  const preset = CLASS_PRESETS[character.className];
  const maxHp = maxHpFor(preset, character.abilities, targetLevel);
  const gained = Math.max(0, maxHp - character.maxHp);
  const next = {
    ...character,
    level: targetLevel,
    proficiencyBonus: proficiencyBonus(targetLevel),
    maxHp,
    hp: Math.min(maxHp, character.hp + gained),
  };
  return { character: next, levelsGained: targetLevel - character.level };
}

/** Adds XP and applies any level-ups it unlocks. */
export function awardXp<T extends LevelableCharacter>(
  character: T,
  amount: number,
): { character: T; levelsGained: number } {
  const xp = Math.max(0, Math.floor(character.xp + Math.max(0, amount)));
  return applyLevel({ ...character, xp });
}

export function standardArrayFor(preset: ClassPreset): Record<Ability, number> {
  const scores = {} as Record<Ability, number>;
  preset.abilityPriority.forEach((ability, index) => {
    scores[ability] = STANDARD_ARRAY[index] ?? 8;
  });
  return scores;
}

/** Roll 4d6, drop the lowest, six times, then assign to the class priority. */
export function rollAbilitiesFor(
  preset: ClassPreset,
  rng: Rng = defaultRng,
): Record<Ability, number> {
  const sets: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const roll = rollDice(4, 6, 0, rng);
    const [dropped, ...kept] = [...roll.rolls].sort((a, b) => a - b);
    void dropped;
    sets.push(kept.reduce((sum, value) => sum + value, 0));
  }
  sets.sort((a, b) => b - a);
  const scores = {} as Record<Ability, number>;
  preset.abilityPriority.forEach((ability, index) => {
    scores[ability] = sets[index] ?? 8;
  });
  return scores;
}

export function createCharacterDraft(input: {
  name: string;
  ancestry: string;
  className: ClassName;
  abilities?: Record<Ability, number>;
  backstory?: string;
}): CharacterDraft {
  const preset = CLASS_PRESETS[input.className];
  const abilities = input.abilities
    ? { ...input.abilities }
    : standardArrayFor(preset);

  const maxHp = maxHpFor(preset, abilities, 1);
  const dexMod = abilityModifier(abilities.dex);
  const conMod = abilityModifier(abilities.con);
  const ac =
    preset.armor.base +
    (preset.armor.addDex ? dexMod : 0) +
    (preset.armor.addCon ? conMod : 0);

  return {
    name: input.name,
    ancestry: input.ancestry,
    className: input.className,
    level: 1,
    xp: 0,
    slotsUsed: [],
    abilities,
    maxHp,
    hp: maxHp,
    ac,
    proficiencyBonus: proficiencyBonus(1),
    skills: [...preset.skills],
    notes: "",
    backstory: input.backstory ?? "",
  };
}

/** The fields a saving throw needs from a character sheet. */
export interface SaveProficient {
  className: ClassName;
  abilities: Record<Ability, number>;
  proficiencyBonus: number;
}

/** d20 modifier for an ability save, including class proficiency. */
export function savingThrowModifier(
  character: SaveProficient,
  ability: Ability,
): number {
  const proficient = CLASS_PRESETS[character.className].saveProficiencies.includes(
    ability,
  );
  return (
    abilityModifier(character.abilities[ability]) +
    (proficient ? character.proficiencyBonus : 0)
  );
}
