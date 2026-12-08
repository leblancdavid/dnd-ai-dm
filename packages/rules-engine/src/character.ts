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
  abilities: Record<Ability, number>;
  maxHp: number;
  hp: number;
  ac: number;
  proficiencyBonus: number;
  skills: Skill[];
  notes: string;
  backstory: string;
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

  const conMod = abilityModifier(abilities.con);
  const dexMod = abilityModifier(abilities.dex);
  const maxHp = Math.max(1, preset.hitDie + conMod);
  const ac =
    preset.armor.base +
    (preset.armor.addDex ? dexMod : 0) +
    (preset.armor.addCon ? conMod : 0);

  return {
    name: input.name,
    ancestry: input.ancestry,
    className: input.className,
    level: 1,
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
