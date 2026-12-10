import type { Ability, Character, ClassName, CharacterSupplies, Equipment, FeatKey, GearKey, Skill, SpellKey } from "@dnd/shared";
import { abilityModifier, proficiencyBonus, rollDice, type Rng, defaultRng } from "./dice";
import { FEATS, featHpBonus } from "./feats";
import { normalizePreparedSpells } from "./spells";

export interface WeaponPreset {
  name: string;
  /** Base damage dice without the ability modifier, e.g. "1d8". */
  damage: string;
  ability: Ability;
  range?: number;
  longRange?: number;
}

export interface ArmorPreset {
  base: number;
  addDex: boolean;
  addCon?: boolean;
}

const WEAPONS = {
  quarterstaff: { name: "Quarterstaff (one-handed)", damage: "1d6", ability: "str" },
  rapier: { name: "Rapier", damage: "1d8", ability: "dex" },
} satisfies Record<NonNullable<Equipment["weapon"]>, WeaponPreset>;

const ARMOR = {
  studded_leather: { name: "Studded Leather", base: 12, maxDex: Infinity, classes: ["fighter", "barbarian", "rogue", "ranger", "cleric"] },
  breastplate: { name: "Breastplate", base: 14, maxDex: 2, classes: ["fighter", "barbarian", "ranger", "cleric"] },
} satisfies Record<NonNullable<Equipment["armor"]>, { name: string; base: number; maxDex: number; classes: ClassName[] }>;

export function isGearWeapon(item: GearKey): item is NonNullable<Equipment["weapon"]> {
  return item in WEAPONS;
}

export function gearName(item: GearKey): string {
  return isGearWeapon(item) ? WEAPONS[item].name : ARMOR[item].name;
}

export function canEquipArmor(className: ClassName, armor: NonNullable<Equipment["armor"]>): boolean {
  const classes: ClassName[] = ARMOR[armor].classes;
  return classes.includes(className);
}

export function characterWeapon(character: Pick<Character, "className" | "abilities" | "supplies" | "proficiencyBonus">) {
  const equipped = character.supplies?.equipment?.weapon;
  const weapon: WeaponPreset = equipped ? WEAPONS[equipped] : CLASS_PRESETS[character.className].weapon;
  const isProficient = equipped !== "rapier" || ["fighter", "barbarian", "rogue", "ranger"].includes(character.className);
  const ability = equipped === "rapier" && character.abilities.str > character.abilities.dex ? "str" : weapon.ability;
  const modifier = abilityModifier(character.abilities[ability]);
  return { ...weapon, ability, modifier, attackBonus: modifier + (isProficient ? character.proficiencyBonus : 0) };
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
  /** Levels that grant an Ability Score Improvement (SRD progression). */
  asiLevels: number[];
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
    asiLevels: [4, 6, 8, 12, 14, 16, 19],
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
    asiLevels: [4, 8, 10, 12, 16, 19],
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
    weapon: { name: "Fire Bolt", damage: "1d10", ability: "int", range: 120 },
    spellcasting: "int",
    asiLevels: [4, 8, 12, 16, 19],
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
    asiLevels: [4, 8, 12, 16, 19],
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
    weapon: { name: "Longbow", damage: "1d8", ability: "dex", range: 150, longRange: 600 },
    spellcasting: "wis",
    asiLevels: [4, 8, 12, 16, 19],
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
    asiLevels: [4, 8, 12, 16, 19],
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
  /** Leveled spells prepared; cantrips are always available. */
  preparedSpells: SpellKey[];
  /** Ability Score Improvements already spent. */
  asiTaken: number;
  /** Feats chosen instead of Ability Score Improvements. */
  feats: FeatKey[];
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
  feats: FeatKey[] = [],
): number {
  const conMod = abilityModifier(abilities.con);
  const safeLevel = Math.max(1, Math.floor(level));
  const gainPerLevel = Math.max(1, Math.floor(preset.hitDie / 2) + 1 + conMod);
  return Math.max(
    1,
    preset.hitDie +
      conMod +
      (safeLevel - 1) * gainPerLevel +
      featHpBonus(feats, safeLevel),
  );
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
  feats?: FeatKey[];
  preparedSpells?: SpellKey[];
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
  const maxHp = maxHpFor(
    preset,
    character.abilities,
    targetLevel,
    character.feats ?? [],
  );
  const gained = Math.max(0, maxHp - character.maxHp);
  const next = {
    ...character,
    level: targetLevel,
    proficiencyBonus: proficiencyBonus(targetLevel),
    maxHp,
    hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
  };
  return {
    character: normalizePreparedSpells(next),
    levelsGained: targetLevel - character.level,
  };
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

/** Armour class for a class preset and ability spread. */
export function armorClassFor(
  preset: ClassPreset,
  abilities: Record<Ability, number>,
  equipped?: Equipment["armor"],
): number {
  const dexMod = abilityModifier(abilities.dex);
  if (equipped) return ARMOR[equipped].base + Math.min(dexMod, ARMOR[equipped].maxDex);
  const conMod = abilityModifier(abilities.con);
  return (
    preset.armor.base +
    (preset.armor.addDex ? dexMod : 0) +
    (preset.armor.addCon ? conMod : 0)
  );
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
  const ac = armorClassFor(preset, abilities);

  return normalizePreparedSpells({
    name: input.name,
    ancestry: input.ancestry,
    className: input.className,
    level: 1,
    xp: 0,
    slotsUsed: [],
    preparedSpells: [],
    asiTaken: 0,
    feats: [],
    abilities,
    maxHp,
    hp: maxHp,
    ac,
    proficiencyBonus: proficiencyBonus(1),
    skills: [...preset.skills],
    notes: "",
    backstory: input.backstory ?? "",
  });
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

/* ------------------------------------------------------------------ */
/* Ability Score Improvements                                           */
/* ------------------------------------------------------------------ */

/** The hard cap on a raised ability score. */
export const ABILITY_SCORE_MAX = 20;

/** Levels that grant an Ability Score Improvement for a class. */
export function asiLevelsFor(className: ClassName): number[] {
  return [...CLASS_PRESETS[className].asiLevels];
}

/** How many Ability Score Improvements a class has unlocked by a level. */
export function asiSlotsFor(className: ClassName, level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return CLASS_PRESETS[className].asiLevels.filter((asiLevel) => asiLevel <= safeLevel)
    .length;
}

/** The fields needed to tell whether an Ability Score Improvement is pending. */
export interface AsiState {
  className: ClassName;
  level: number;
  asiTaken: number;
}

/** How many Ability Score Improvements the character may still spend. */
export function pendingAbilityIncreases(character: AsiState): number {
  const spent = Math.max(0, Math.floor(character.asiTaken ?? 0));
  return Math.max(0, asiSlotsFor(character.className, character.level) - spent);
}

export interface AbilityIncreaseChoice {
  ability: Ability;
  /** Points spent on this ability; one choice spends 2, or two choices spend 1 each. */
  amount: number;
}

/** The stats that an Ability Score Improvement can change. */
export interface AbilityIncreasable extends AsiState {
  abilities: Record<Ability, number>;
  maxHp: number;
  hp: number;
  ac: number;
  feats?: FeatKey[];
  preparedSpells?: SpellKey[];
  supplies?: CharacterSupplies;
}

export type AbilityIncreaseResult<T> =
  | { ok: true; character: T }
  | { ok: false; error: string };

/**
 * Spends one pending Ability Score Improvement: either +2 to one ability or +1
 * to two different abilities, capped at 20. CON raises max/current HP and DEX
 * or CON can raise AC, so those derived stats are recomputed.
 */
export function applyAbilityIncrease<T extends AbilityIncreasable>(
  character: T,
  choices: AbilityIncreaseChoice[],
): AbilityIncreaseResult<T> {
  if (pendingAbilityIncreases(character) <= 0) {
    return {
      ok: false,
      error: `${character.className} has no Ability Score Improvement pending.`,
    };
  }
  if (choices.length < 1 || choices.length > 2) {
    return { ok: false, error: "Choose one ability to raise by 2 or two abilities by 1." };
  }

  const seen = new Set<Ability>();
  for (const choice of choices) {
    if (!Number.isInteger(choice.amount) || choice.amount < 1 || choice.amount > 2) {
      return { ok: false, error: "Each ability must be raised by 1 or 2 points." };
    }
    if (seen.has(choice.ability)) {
      return { ok: false, error: "Choose two different abilities when spending one point each." };
    }
    seen.add(choice.ability);
  }

  const total = choices.reduce((sum, choice) => sum + choice.amount, 0);
  if (total !== 2) {
    return { ok: false, error: "An Ability Score Improvement spends exactly 2 points." };
  }

  const abilities = { ...character.abilities };
  for (const choice of choices) {
    const next = abilities[choice.ability] + choice.amount;
    if (next > ABILITY_SCORE_MAX) {
      return {
        ok: false,
        error: `${choice.ability.toUpperCase()} cannot be raised above ${ABILITY_SCORE_MAX}.`,
      };
    }
    abilities[choice.ability] = next;
  }

  const preset = CLASS_PRESETS[character.className];
  const maxHp = maxHpFor(preset, abilities, character.level, character.feats ?? []);
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: normalizePreparedSpells({
      ...character,
      abilities,
      maxHp,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: armorClassFor(preset, abilities, character.supplies?.equipment?.armor),
      asiTaken: character.asiTaken + 1,
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Feats                                                                */
/* ------------------------------------------------------------------ */

/** The fields a feat needs to read and rewrite on a character. */
export interface FeatTaker extends AsiState {
  feats: FeatKey[];
  supplies?: CharacterSupplies;
  skills: Skill[];
  abilities: Record<Ability, number>;
  maxHp: number;
  hp: number;
  ac: number;
}

export type FeatResult<T> =
  | { ok: true; character: T }
  | { ok: false; error: string };

/**
 * Spends one pending level-up choice on a feat instead of an Ability Score
 * Improvement. Feats are non-repeatable; Skilled also needs exactly three new
 * skill proficiencies. Tough and other HP feats re-derive max and current HP.
 */
export function applyFeat<T extends FeatTaker>(
  character: T,
  featKey: FeatKey,
  options: { skills?: Skill[] } = {},
): FeatResult<T> {
  const feat = FEATS[featKey];
  if (!feat) {
    return { ok: false, error: "Unknown feat." };
  }
  if (pendingAbilityIncreases(character) <= 0) {
    return {
      ok: false,
      error: `${character.className} has no level-up choice pending.`,
    };
  }

  const ownedFeats = character.feats ?? [];
  if (ownedFeats.includes(featKey)) {
    return { ok: false, error: `This character already has ${feat.name}.` };
  }

  let skills = [...character.skills];
  if (feat.skillChoices) {
    const picks = options.skills ?? [];
    if (picks.length !== feat.skillChoices) {
      return {
        ok: false,
        error: `${feat.name} requires exactly ${feat.skillChoices} skill choices.`,
      };
    }
    if (new Set(picks).size !== picks.length) {
      return { ok: false, error: "Choose three different skills." };
    }
    for (const skill of picks) {
      if (character.skills.includes(skill)) {
        return {
          ok: false,
          error: `This character is already proficient in ${skill}.`,
        };
      }
    }
    skills = [...skills, ...picks];
  }

  const feats = [...ownedFeats, featKey];
  const preset = CLASS_PRESETS[character.className];
  const maxHp = maxHpFor(preset, character.abilities, character.level, feats);
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: {
      ...character,
      feats,
      skills,
      maxHp,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: armorClassFor(preset, character.abilities, character.supplies?.equipment?.armor),
      asiTaken: character.asiTaken + 1,
    },
  };
}
