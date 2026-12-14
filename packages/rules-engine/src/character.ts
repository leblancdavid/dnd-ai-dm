import { SKILLS, type Ability, type Character, type ClassName, type CharacterSupplies, type Combatant, type DamageType, type Equipment, type FeatKey, type GearKey, type Lineage, type Skill, type SpellKey } from "@dnd/shared";
import { abilityModifier, parseDice, proficiencyBonus, rollDice, type Rng, defaultRng } from "./dice";
import { FEATS, featHpBonus } from "./feats";
import { castingAbilityFor, maxSpellLevelFor, normalizePreparedSpells } from "./spells";
import { LINEAGES, lineageSkillChoices } from "./lineages";
import { wildShapeAbilityModifier, wildShapeStats } from "./bestiary";

export interface WeaponPreset {
  name: string;
  damageType: DamageType;
  /** Base damage dice without the ability modifier, e.g. "1d8". */
  damage: string;
  ability: Ability;
  finesse?: boolean;
  heavy?: boolean;
  twoHanded?: boolean;
  range?: number;
  longRange?: number;
}

export interface ArmorPreset {
  base: number;
  addDex: boolean;
  addCon?: boolean;
  addWis?: boolean;
  maxDex?: number;
}

const WEAPONS = {
  quarterstaff: { name: "Quarterstaff (one-handed)", damage: "1d6", damageType: "bludgeoning", ability: "str" },
  rapier: { name: "Rapier", damage: "1d8", damageType: "piercing", ability: "dex", finesse: true },
  club: { name: "Club", damage: "1d4", damageType: "bludgeoning", ability: "str" },
  dagger: { name: "Dagger", damage: "1d4", damageType: "piercing", ability: "dex", finesse: true },
  mace: { name: "Mace", damage: "1d6", damageType: "bludgeoning", ability: "str" },
  scimitar: { name: "Scimitar", damage: "1d6", damageType: "slashing", ability: "dex", finesse: true },
  shortsword: { name: "Shortsword", damage: "1d6", damageType: "piercing", ability: "dex", finesse: true },
  longsword: { name: "Longsword (one-handed)", damage: "1d8", damageType: "slashing", ability: "str" },
  warhammer: { name: "Warhammer (one-handed)", damage: "1d8", damageType: "bludgeoning", ability: "str" },
} satisfies Record<NonNullable<Equipment["weapon"]>, WeaponPreset>;

const MEDIUM_ARMOR_CLASSES: ClassName[] = ["fighter", "barbarian", "ranger", "cleric", "paladin", "druid"];
const LIGHT_ARMOR_CLASSES: ClassName[] = [...MEDIUM_ARMOR_CLASSES, "rogue", "bard", "warlock"];
const ARMOR = {
  leather_armor: { name: "Leather", base: 11, maxDex: Infinity, classes: LIGHT_ARMOR_CLASSES },
  studded_leather: { name: "Studded Leather", base: 12, maxDex: Infinity, classes: LIGHT_ARMOR_CLASSES },
  hide_armor: { name: "Hide", base: 12, maxDex: 2, classes: MEDIUM_ARMOR_CLASSES },
  chain_shirt: { name: "Chain Shirt", base: 13, maxDex: 2, classes: MEDIUM_ARMOR_CLASSES.filter((name) => name !== "druid") },
  breastplate: { name: "Breastplate", base: 14, maxDex: 2, classes: MEDIUM_ARMOR_CLASSES.filter((name) => name !== "druid") },
} satisfies Record<NonNullable<Equipment["armor"]>, { name: string; base: number; maxDex: number; classes: ClassName[] }>;

const MARTIAL_CLASSES: ClassName[] = ["barbarian", "fighter", "paladin", "ranger"];
const SWORD_CLASSES: ClassName[] = ["bard", "rogue"];
const WEAPON_PROFICIENCIES: Partial<Record<NonNullable<Equipment["weapon"]>, ClassName[]>> = {
  rapier: [...MARTIAL_CLASSES, ...SWORD_CLASSES],
  scimitar: [...MARTIAL_CLASSES, "druid"],
  shortsword: [...MARTIAL_CLASSES, ...SWORD_CLASSES, "monk"],
  longsword: [...MARTIAL_CLASSES, ...SWORD_CLASSES],
  warhammer: MARTIAL_CLASSES,
  club: ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "warlock"],
  mace: ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "warlock"],
};

export function isGearWeapon(item: GearKey): item is NonNullable<Equipment["weapon"]> {
  return item in WEAPONS;
}

export function gearName(item: GearKey): string {
  if (item === "shield") return "Shield";
  return isGearWeapon(item) ? WEAPONS[item].name : ARMOR[item].name;
}

export function canEquipArmor(className: ClassName, armor: NonNullable<Equipment["armor"]>): boolean {
  const classes: ClassName[] = ARMOR[armor].classes;
  return classes.includes(className);
}

export function canEquipShield(className: ClassName): boolean {
  return MEDIUM_ARMOR_CLASSES.includes(className);
}

export function weaponForEquipment(character: Pick<Character, "className" | "lineage">, equipped?: Equipment["weapon"]): WeaponPreset {
  return equipped ? WEAPONS[equipped] : startingWeapon(character);
}

export function shillelaghWeapon(character: Pick<Character, "className" | "supplies" | "lineage">): "club" | "quarterstaff" | undefined {
  const weapon = weaponForEquipment(character, character.supplies?.equipment?.weapon);
  return weapon === WEAPONS.club ? "club" : weapon === WEAPONS.quarterstaff ? "quarterstaff" : undefined;
}

export function canUseMartialArts(character: Pick<Character, "className" | "supplies">): boolean {
  const equipment = character.supplies?.equipment;
  return character.className === "monk" && !equipment?.armor && !equipment?.shield &&
    (!equipment?.weapon || ["quarterstaff", "club", "dagger", "mace", "shortsword"].includes(equipment.weapon));
}

export function characterWeapon(
  character: Pick<Character, "className" | "level" | "abilities" | "supplies" | "proficiencyBonus" | "lineage">,
  actor?: Pick<Combatant, "shillelagh" | "wildShape">,
  unarmed = false,
) {
  const form = wildShapeStats(actor);
  const naturalDamage = form && parseDice(form.damage);
  if (form && naturalDamage) {
    const weapon: WeaponPreset = {
      name: form.meleeName ?? "Natural Attack", damage: `${naturalDamage.count}d${naturalDamage.sides}`,
      damageType: form.damageType, ability: "str",
    };
    return { ...weapon, modifier: naturalDamage.modifier, attackBonus: form.attackBonus, magical: false, heavyDisadvantage: false };
  }
  const equipped = character.supplies?.equipment?.weapon;
  const martialArts = canUseMartialArts(character);
  const martialArtsSides = character.level >= 17 ? 10 : character.level >= 11 ? 8 : character.level >= 5 ? 6 : 4;
  const weapon: WeaponPreset = unarmed
    ? { name: "Unarmed Strike", damage: `1d${martialArtsSides}`, damageType: "bludgeoning", ability: "str" }
    : weaponForEquipment(character, equipped);
  const { className, abilities, lineage } = character;
  const proficiency = equipped ? WEAPON_PROFICIENCIES[equipped] : undefined;
  const ancestryProficient = (lineage?.key === "high_elf" && (equipped === "longsword" || equipped === "shortsword")) ||
    (lineage?.key === "hill_dwarf" && equipped === "warhammer");
  const isProficient = unarmed || !proficiency || proficiency.includes(className) || ancestryProficient;
  const baseAbility = weapon.finesse || martialArts ? (abilities.str > abilities.dex ? "str" : "dex") : weapon.ability;
  const shillelagh = !unarmed && Boolean(actor?.shillelagh && actor.shillelagh.weapon === shillelaghWeapon(character));
  const magical = shillelagh || (unarmed && character.className === "monk" && character.level >= 6);
  const castingAbility = shillelagh ? castingAbilityFor(className) : null;
  const ability = castingAbility && abilities[castingAbility] >= abilities[baseAbility] ? castingAbility : baseAbility;
  const modifier = abilityModifier(character.abilities[ability]);
  const heavyDisadvantage = Boolean(weapon.heavy && lineage && LINEAGES[lineage.key].size === "Small");
  const baseDamage = shillelagh ? "1d8" : weapon.damage;
  const damage = martialArts && (parseDice(baseDamage)?.sides ?? 0) < martialArtsSides ? `1d${martialArtsSides}` : baseDamage;
  return { ...weapon, damage, magical, ability, modifier, heavyDisadvantage,
    attackBonus: modifier + (isProficient ? character.proficiencyBonus : 0) };
}

function startingWeapon(character: Pick<Character, "className" | "lineage">): WeaponPreset {
  if (character.lineage && character.className === "wizard") return WEAPONS.quarterstaff;
  return CLASS_PRESETS[character.className].weapon;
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
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_SCORES = [8, 9, 10, 11, 12, 13, 14, 15] as const;
const POINT_BUY_COSTS = [0, 1, 2, 3, 4, 5, 7, 9] as const;

export function pointBuyCost(abilities: Character["abilities"]): number {
  return Object.values(abilities).reduce((cost, score) => cost + (POINT_BUY_COSTS[score - 8] ?? Infinity), 0);
}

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
    weapon: { name: "Longsword", damage: "1d8", damageType: "slashing", ability: "str" },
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
    weapon: WEAPONS.shortsword,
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
    weapon: { name: "Fire Bolt", damage: "1d10", damageType: "fire", ability: "int", range: 120 },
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
    weapon: WEAPONS.mace,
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
    weapon: { name: "Longbow", damage: "1d8", damageType: "piercing", ability: "dex", range: 150, longRange: 600, heavy: true, twoHanded: true },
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
    weapon: { name: "Greataxe", damage: "1d12", damageType: "slashing", ability: "str", heavy: true, twoHanded: true },
    asiLevels: [4, 8, 12, 16, 19],
    blurb: "Unarmoured fury. The biggest hit die and the loudest entrance.",
  },
  bard: {
    key: "bard", label: "Bard", hitDie: 8, primary: "cha",
    abilityPriority: ["cha", "dex", "con", "wis", "int", "str"],
    saveProficiencies: ["dex", "cha"], skills: ["performance", "persuasion", "deception"],
    armor: { base: 11, addDex: true },
    weapon: WEAPONS.rapier,
    spellcasting: "cha", asiLevels: [4, 8, 12, 16, 19],
    blurb: "A performer and storyteller whose words carry magic.",
  },
  druid: {
    key: "druid", label: "Druid", hitDie: 8, primary: "wis",
    abilityPriority: ["wis", "con", "dex", "int", "cha", "str"],
    saveProficiencies: ["int", "wis"], skills: ["nature", "survival"],
    armor: { base: 11, addDex: true },
    weapon: WEAPONS.scimitar,
    spellcasting: "wis", asiLevels: [4, 8, 12, 16, 19],
    blurb: "A keeper of the wild who draws magic from nature.",
  },
  monk: {
    key: "monk", label: "Monk", hitDie: 8, primary: "dex",
    abilityPriority: ["dex", "wis", "con", "str", "int", "cha"],
    saveProficiencies: ["str", "dex"], skills: ["acrobatics", "insight"],
    armor: { base: 10, addDex: true, addWis: true },
    weapon: WEAPONS.shortsword,
    asiLevels: [4, 8, 12, 16, 19],
    blurb: "An unarmored martial artist trained in speed and discipline.",
  },
  paladin: {
    key: "paladin", label: "Paladin", hitDie: 10, primary: "str",
    abilityPriority: ["str", "cha", "con", "wis", "dex", "int"],
    saveProficiencies: ["wis", "cha"], skills: ["athletics", "persuasion"],
    armor: { base: 16, addDex: false },
    weapon: { name: "Longsword", damage: "1d8", damageType: "slashing", ability: "str" },
    spellcasting: "cha", asiLevels: [4, 8, 12, 16, 19],
    blurb: "An armored champion who gains divine magic with experience.",
  },
  sorcerer: {
    key: "sorcerer", label: "Sorcerer", hitDie: 6, primary: "cha",
    abilityPriority: ["cha", "con", "dex", "wis", "int", "str"],
    saveProficiencies: ["con", "cha"], skills: ["arcana", "persuasion"],
    armor: { base: 10, addDex: true },
    weapon: WEAPONS.dagger,
    spellcasting: "cha", asiLevels: [4, 8, 12, 16, 19],
    blurb: "A spellcaster whose magic comes from an innate gift.",
  },
  warlock: {
    key: "warlock", label: "Warlock", hitDie: 8, primary: "cha",
    abilityPriority: ["cha", "con", "dex", "wis", "int", "str"],
    saveProficiencies: ["wis", "cha"], skills: ["arcana", "deception"],
    armor: { base: 11, addDex: true },
    weapon: WEAPONS.quarterstaff,
    spellcasting: "cha", asiLevels: [4, 8, 12, 16, 19],
    blurb: "A pact caster who recovers spell slots on a short rest.",
  },
};

export const CLASS_SKILL_CHOICES: Record<ClassName, { count: number; options: readonly Skill[] }> = {
  barbarian: { count: 2, options: ["animalHandling", "athletics", "intimidation", "nature", "perception", "survival"] },
  bard: { count: 3, options: SKILLS },
  cleric: { count: 2, options: ["history", "insight", "medicine", "persuasion", "religion"] },
  druid: { count: 2, options: ["arcana", "animalHandling", "insight", "medicine", "nature", "perception", "religion", "survival"] },
  fighter: { count: 2, options: ["acrobatics", "animalHandling", "athletics", "history", "insight", "intimidation", "perception", "survival"] },
  monk: { count: 2, options: ["acrobatics", "athletics", "history", "insight", "religion", "stealth"] },
  paladin: { count: 2, options: ["athletics", "insight", "intimidation", "medicine", "persuasion", "religion"] },
  ranger: { count: 3, options: ["animalHandling", "athletics", "insight", "investigation", "nature", "perception", "stealth", "survival"] },
  rogue: { count: 4, options: ["acrobatics", "athletics", "deception", "insight", "intimidation", "investigation", "perception", "performance", "persuasion", "sleightOfHand", "stealth"] },
  sorcerer: { count: 2, options: ["arcana", "deception", "insight", "intimidation", "persuasion", "religion"] },
  warlock: { count: 2, options: ["arcana", "deception", "history", "intimidation", "investigation", "nature", "religion"] },
  wizard: { count: 2, options: ["arcana", "history", "insight", "investigation", "medicine", "religion"] },
};

export function classSkillOptions(className: ClassName, lineage?: Lineage): Skill[] {
  const inherited = lineageSkillChoices(lineage);
  return CLASS_SKILL_CHOICES[className].options.filter((skill) => !inherited.includes(skill));
}

export function defaultClassSkills(className: ClassName, lineage?: Lineage): Skill[] {
  const options = classSkillOptions(className, lineage);
  return [...new Set([...CLASS_PRESETS[className].skills, ...options])]
    .filter((skill) => options.includes(skill))
    .slice(0, CLASS_SKILL_CHOICES[className].count);
}

export interface CharacterDraft {
  name: string;
  ancestry: string;
  lineage?: Lineage;
  className: ClassName;
  level: number;
  xp: number;
  slotsUsed: number[];
  /** Leveled spells prepared; cantrips are always available. */
  preparedSpells: SpellKey[];
  supplies?: CharacterSupplies;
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
  lineage?: Lineage,
): number {
  const conMod = abilityModifier(abilities.con);
  const safeLevel = Math.max(1, Math.floor(level));
  const gainPerLevel = Math.max(1, Math.floor(preset.hitDie / 2) + 1 + conMod);
  return Math.max(
    1,
    preset.hitDie +
      conMod +
      (safeLevel - 1) * gainPerLevel +
      featHpBonus(feats, safeLevel) +
      (lineage ? LINEAGES[lineage.key].hpPerLevel ?? 0 : 0) * safeLevel,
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
  lineage?: Lineage;
  slotsUsed?: number[];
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
    character.lineage,
  );
  const gained = Math.max(0, maxHp - character.maxHp);
  const next = {
    ...character,
    level: targetLevel,
    proficiencyBonus: proficiencyBonus(targetLevel),
    maxHp,
    hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
  };
  if (character.className === "warlock" && character.slotsUsed?.some((used) => used > 0)) {
    const oldRank = maxSpellLevelFor("warlock", character.level);
    const newRank = maxSpellLevelFor("warlock", targetLevel);
    next.slotsUsed = Array.from({ length: newRank }, (_, index) =>
      index + 1 === newRank ? character.slotsUsed?.[oldRank - 1] ?? 0 : 0);
  }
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
  lineage?: Lineage,
  shield?: Equipment["shield"],
): number {
  const dexMod = abilityModifier(abilities.dex);
  const shieldBonus = shield ? 2 : 0;
  if (equipped) return ARMOR[equipped].base + Math.min(dexMod, ARMOR[equipped].maxDex) + shieldBonus;
  const armor = lineage && preset.key === "cleric"
    ? { base: 14, addDex: true, maxDex: 2 }
    : preset.armor;
  return (
    armor.base + shieldBonus +
    (armor.addDex ? Math.min(dexMod, armor.maxDex ?? Infinity) : 0) +
    (armor.addCon ? abilityModifier(abilities.con) : 0) +
    (armor.addWis ? abilityModifier(abilities.wis) : 0)
  );
}

export function createCharacterDraft(input: {
  name: string;
  ancestry: string;
  className: ClassName;
  level?: number;
  abilities?: Record<Ability, number>;
  lineage?: Lineage;
  classSkills?: Skill[];
  backstory?: string;
}): CharacterDraft {
  const preset = CLASS_PRESETS[input.className];
  const abilities = input.abilities
    ? { ...input.abilities }
    : standardArrayFor(preset);

  const { lineage } = input;
  if (lineage) {
    for (const ability of Object.keys(LINEAGES[lineage.key].bonuses) as Ability[]) {
      abilities[ability] += LINEAGES[lineage.key].bonuses[ability] ?? 0;
    }
    if (lineage.key === "half_elf") {
      for (const ability of lineage.abilityChoices) abilities[ability] += 1;
    }
  }
  const xp = xpForLevel(input.level ?? 1);
  const level = levelForXp(xp);
  const maxHp = maxHpFor(preset, abilities, level, [], lineage);
  const ac = armorClassFor(preset, abilities, undefined, lineage);

  let draft: CharacterDraft = {
    name: input.name,
    ancestry: lineage ? LINEAGES[lineage.key].name : input.ancestry,
    ...(lineage && { lineage }),
    className: input.className,
    level,
    xp,
    slotsUsed: [],
    preparedSpells: [],
    ...(input.className === "druid" && {
      supplies: { revision: 0, healingPotions: 0, hitDiceSpent: 0, equipment: { items: ["quarterstaff"], armor: null, weapon: null } },
    }),
    asiTaken: 0,
    feats: [],
    abilities,
    maxHp,
    hp: maxHp,
    ac,
    proficiencyBonus: proficiencyBonus(level),
    skills: [
      ...(input.classSkills ?? (lineage ? defaultClassSkills(input.className, lineage) : preset.skills)),
      ...lineageSkillChoices(lineage),
    ],
    notes: "",
    backstory: input.backstory ?? "",
  };

  // A higher-level starter spends improvements in the class's recommended order.
  while (pendingAbilityIncreases(draft) > 0) {
    const [first, second] = preset.abilityPriority.filter((ability) => draft.abilities[ability] < ABILITY_SCORE_MAX);
    if (!first) break;
    const choices: AbilityIncreaseChoice[] = draft.abilities[first] <= ABILITY_SCORE_MAX - 2
      ? [{ ability: first, amount: 2 }]
      : second ? [{ ability: first, amount: 1 }, { ability: second, amount: 1 }] : [];
    if (choices.length === 0) break;
    const result = applyAbilityIncrease(draft, choices);
    if (!result.ok) break;
    draft = result.character;
  }

  // Pick starting spells after improvements have set the final casting ability.
  return normalizePreparedSpells({ ...draft, preparedSpells: [] });
}

/** The fields a saving throw needs from a character sheet. */
export interface SaveProficient {
  className: ClassName;
  level?: number;
  abilities: Record<Ability, number>;
  proficiencyBonus: number;
}

export function hasSavingThrowProficiency(character: Pick<SaveProficient, "className" | "level">, ability: Ability): boolean {
  return CLASS_PRESETS[character.className].saveProficiencies.includes(ability) ||
    (ability === "wis" && character.className === "rogue" && (character.level ?? 1) >= 15);
}

/** d20 modifier for an ability save, including class proficiency. */
export function savingThrowModifier(
  character: SaveProficient,
  ability: Ability,
  actor?: Pick<Combatant, "wildShape">,
): number {
  return (
    (wildShapeAbilityModifier(actor, ability) ?? abilityModifier(character.abilities[ability])) +
    (hasSavingThrowProficiency(character, ability) ? character.proficiencyBonus : 0)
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
  lineage?: Lineage;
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
  const maxHp = maxHpFor(preset, abilities, character.level, character.feats ?? [], character.lineage);
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: normalizePreparedSpells({
      ...character,
      abilities,
      maxHp,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: armorClassFor(preset, abilities, character.supplies?.equipment?.armor, character.lineage, character.supplies?.equipment?.shield),
      asiTaken: character.asiTaken + 1,
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Feats                                                                */
/* ------------------------------------------------------------------ */

/** The fields a feat needs to read and rewrite on a character. */
export interface FeatTaker extends AsiState {
  lineage?: Lineage;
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
  const maxHp = maxHpFor(preset, character.abilities, character.level, feats, character.lineage);
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: {
      ...character,
      feats,
      skills,
      maxHp,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: armorClassFor(preset, character.abilities, character.supplies?.equipment?.armor, character.lineage, character.supplies?.equipment?.shield),
      asiTaken: character.asiTaken + 1,
    },
  };
}
