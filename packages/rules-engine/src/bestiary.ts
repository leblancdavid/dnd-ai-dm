import type { Ability, Combatant, DamageType, SpellKey } from "@dnd/shared";
import type { DirectionalArea } from "./encounter-layout";
import { SRD_MONSTERS } from "./srd-monsters.generated";

export interface MonsterAttack {
  attackBonus: number;
  damage: string;
  damageType: DamageType;
  knockdownDc?: number;
  poison?: { dc: number; damage: string };
  extraDamage?: { damage: string; damageType: DamageType };
  grapple?: { dc: number; reach: number; capacity: number; restrains: boolean };
}

export interface MonsterRangedAttack extends MonsterAttack {
  name: string;
  range: number;
  longRange: number;
}

export interface MonsterMeleeAttack extends MonsterAttack {
  meleeName: string;
  meleeReach: number;
}

export interface MonsterBreath {
  name: string;
  range: number;
  damage: string;
  damageType: DamageType;
  dc: number;
  recharge: number;
  shape?: DirectionalArea["shape"];
  saveAbility?: "dex" | "con";
}

export interface MonsterSpellcasting {
  level: number;
  modifier: number;
  dc: number;
  attackBonus: number;
  slots: readonly number[];
  prepared: readonly SpellKey[];
}

export interface Monster extends MonsterAttack {
  key: string;
  name: string;
  hp: number;
  ac: number;
  dex: number;
  strength: number;
  speed?: number;
  climbSpeed?: number;
  swimSpeed?: number;
  flySpeed?: number;
  size?: "Tiny" | "Small" | "Large" | "Huge";
  passivePerception: number;
  stealth?: number;
  rangedAttack?: MonsterRangedAttack;
  rangedAttacks?: number;
  meleeName?: string;
  meleeReach?: number;
  meleeAttacks?: number;
  alternateMelee?: readonly MonsterMeleeAttack[];
  /** Weapon indices in order; -1 is the main melee weapon. */
  meleeSequence?: readonly number[];
  breath?: MonsterBreath;
  teleport?: { range: number; recharge: number };
  spellcasting?: MonsterSpellcasting;
  /** Saving throw modifiers for the abilities that spells commonly target. */
  saves?: Partial<Record<Ability, number>>;
  packTactics?: boolean;
  recklessAttack?: boolean;
  nimbleEscape?: boolean;
  undeadFortitude?: boolean;
  blindsight?: number;
  echolocation?: boolean;
  flyby?: boolean;
  darkvision?: number;
  keenSenses?: readonly ("hearing" | "smell" | "sight")[];
  creatureType?: string;
  inorganic?: boolean;
  magicResistance?: boolean;
  snowCamouflage?: boolean;
  falseAppearance?: boolean;
  sunlightSensitivity?: boolean;
  illumination?: boolean;
  conditionImmunities?: readonly string[];
  damageImmunities?: readonly DamageType[];
  damageResistances?: readonly DamageType[];
  damageVulnerabilities?: readonly DamageType[];
  xp: number;
  blurb: string;
}

export const BESTIARY = {
  // Hand-authored profiles preserve the behavior of existing encounters.
  ...SRD_MONSTERS,
  bystander: {
    creatureType: "humanoid",
    key: "bystander",
    name: "Bystander",
    passivePerception: 10,
    hp: 4,
    ac: 10,
    dex: 10,
    strength: 10,
    attackBonus: 0,
    damage: "1d4",
    damageType: "bludgeoning",
    saves: {},
    xp: 0,
    blurb: "An ordinary noncombatant who tries to get away.",
  },
  goblin: {
    creatureType: "humanoid",
    key: "goblin",
    name: "Goblin",
    passivePerception: 9,
    stealth: 6,
    nimbleEscape: true,
    hp: 7,
    ac: 15,
    dex: 14,
    darkvision: 60,
    strength: 8,
    size: "Small",
    attackBonus: 4,
    damage: "1d6+2",
    damageType: "slashing",
    xp: 50,
    blurb: "Nimble Escape: can Hide or Disengage as a bonus action.",
    saves: { dex: 2 },
  },
  wolf: {
    keenSenses: ["hearing", "smell"],
    key: "wolf",
    name: "Wolf",
    passivePerception: 13,
    stealth: 4,
    hp: 11,
    ac: 13,
    dex: 15,
    strength: 12,
    speed: 40,
    attackBonus: 4,
    damage: "2d4+2",
    damageType: "piercing",
    knockdownDc: 11,
    xp: 50,
    blurb: "Pack Tactics. A creature hit by its bite must pass a DC 11 Strength save or fall prone.",
    packTactics: true,
    saves: { dex: 2, wis: 1 },
  },
  bandit: {
    creatureType: "humanoid",
    key: "bandit",
    name: "Bandit",
    passivePerception: 10,
    hp: 11,
    ac: 12,
    dex: 12,
    strength: 11,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "slashing",
    rangedAttack: { name: "Light Crossbow", attackBonus: 3, damage: "1d8+1", damageType: "piercing", range: 80, longRange: 320 },
    xp: 25,
    blurb: "Light Crossbow: +3 to hit, 1d8+1 piercing, range 80/320 ft.",
    saves: { dex: 1 },
  },
  skeleton: {
    darkvision: 60,
    key: "skeleton",
    name: "Skeleton",
    creatureType: "undead",
    damageImmunities: ["poison"],
    damageVulnerabilities: ["bludgeoning"],
    passivePerception: 9,
    hp: 13,
    ac: 13,
    dex: 14,
    strength: 10,
    attackBonus: 4,
    damage: "1d6+2",
    damageType: "piercing",
    rangedAttack: { name: "Shortbow", attackBonus: 4, damage: "1d6+2", damageType: "piercing", range: 80, longRange: 320 },
    xp: 50,
    blurb: "Shortbow: +4 to hit, 1d6+2 piercing, range 80/320 ft. Immune to poison damage and vulnerable to bludgeoning.",
    saves: { con: 2, dex: 2, int: -2, wis: -1, cha: -3 },
  },
  zombie: {
    darkvision: 60,
    key: "zombie",
    name: "Zombie",
    creatureType: "undead",
    damageImmunities: ["poison"],
    conditionImmunities: ["poisoned"],
    passivePerception: 8,
    hp: 22,
    ac: 8,
    dex: 6,
    strength: 13,
    speed: 20,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "bludgeoning",
    undeadFortitude: true,
    xp: 50,
    blurb: "Undead Fortitude can leave it at 1 HP after a lethal hit, except on critical hits or radiant damage. Immune to poison damage.",
    saves: { str: 1, dex: -2, con: 3, int: -4, cha: -3 },
  },
  giant_rat: {
    darkvision: 60,
    keenSenses: ["smell"],
    key: "giant_rat",
    name: "Giant Rat",
    passivePerception: 10,
    hp: 7,
    ac: 12,
    dex: 14,
    strength: 7,
    size: "Small",
    attackBonus: 4,
    damage: "1d4+2",
    damageType: "piercing",
    xp: 25,
    blurb: "Pack Tactics: advantage against a target within 5 feet of an active ally in a positioned encounter.",
    packTactics: true,
    saves: { dex: 2 },
  },
  cultist: {
    creatureType: "humanoid",
    key: "cultist",
    name: "Cultist",
    passivePerception: 10,
    hp: 9,
    ac: 12,
    dex: 12,
    strength: 11,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "piercing",
    xp: 25,
    blurb: "A true believer with a curved dagger.",
    saves: { dex: 1, wis: 1 },
  },
  acolyte: {
    creatureType: "humanoid",
    key: "acolyte", name: "Acolyte", hp: 9, ac: 10, dex: 10, strength: 10, passivePerception: 12,
    attackBonus: 2, damage: "1d4", damageType: "bludgeoning", meleeName: "Club", xp: 50,
    saves: { wis: 2 },
    spellcasting: { level: 1, modifier: 2, dc: 12, attackBonus: 4, slots: [3], prepared: ["cure_wounds", "sacred_flame"] },
    blurb: "Casts Sacred Flame (DC 12 Dexterity) and can use its spell slots to heal wounded allies with Cure Wounds.",
  },
  cult_fanatic: {
    creatureType: "humanoid",
    key: "cult_fanatic", name: "Cult Fanatic", hp: 22, ac: 13, dex: 14, strength: 11, passivePerception: 11,
    attackBonus: 4, damage: "1d4+2", damageType: "piercing", meleeName: "Dagger", meleeAttacks: 2, xp: 450,
    rangedAttack: { name: "Dagger", attackBonus: 4, damage: "1d4+2", damageType: "piercing", range: 20, longRange: 60 },
    saves: { dex: 2, con: 1, wis: 1, cha: 2 },
    spellcasting: { level: 4, modifier: 1, dc: 11, attackBonus: 3, slots: [4, 3], prepared: ["shield_of_faith", "inflict_wounds", "sacred_flame", "hold_person"] },
    blurb: "Makes two melee dagger attacks and casts Inflict Wounds, Sacred Flame, or Shield of Faith.",
  },
  dire_wolf: {
    keenSenses: ["hearing", "smell"],
    key: "dire_wolf",
    name: "Dire Wolf",
    passivePerception: 13,
    stealth: 4,
    hp: 37,
    ac: 14,
    dex: 15,
    strength: 17,
    speed: 50,
    size: "Large",
    attackBonus: 5,
    damage: "2d6+3",
    damageType: "piercing",
    knockdownDc: 13,
    xp: 200,
    blurb: "Pack Tactics. A creature hit by its bite must pass a DC 13 Strength save or fall prone.",
    packTactics: true,
    saves: { dex: 2, wis: 1 },
  },
  ogre: {
    darkvision: 60,
    key: "ogre",
    name: "Ogre",
    passivePerception: 8,
    hp: 59,
    ac: 11,
    dex: 8,
    strength: 19,
    speed: 40,
    size: "Large",
    attackBonus: 6,
    damage: "2d8+4",
    damageType: "bludgeoning",
    meleeName: "Greatclub",
    alternateMelee: [{ meleeName: "Javelin", meleeReach: 5, attackBonus: 6, damage: "2d6+4", damageType: "piercing" }],
    rangedAttack: { name: "Javelin", attackBonus: 6, damage: "2d6+4", damageType: "piercing", range: 30, longRange: 120 },
    xp: 450,
    blurb: "Greatclub in melee, or a javelin with a range of 30/120 ft.",
    saves: { con: 3, wis: -1 },
  },
  dragon_wyrmling: {
    key: "dragon_wyrmling",
    name: "Dragon Wyrmling",
    passivePerception: 12,
    stealth: 2,
    hp: 33,
    ac: 17,
    dex: 10,
    strength: 15,
    attackBonus: 4,
    damage: "1d10+2",
    damageType: "piercing",
    blindsight: 10,
    breath: { name: "Fire Breath", range: 15, damage: "4d6", damageType: "fire", dc: 11, recharge: 5 },
    xp: 450,
    blurb: "Blindsight 10 ft. Fire Breath (Recharge 5–6): 15 ft, DC 11 Dexterity save, 4d6 fire damage, half on a success.",
    saves: { dex: 2, con: 3, wis: 1 },
  },
  jackal: {
    keenSenses: ["hearing", "smell"],
    key: "jackal",
    name: "Jackal",
    passivePerception: 13,
    hp: 3,
    ac: 12,
    dex: 15,
    strength: 8,
    speed: 40,
    size: "Small",
    attackBonus: 1,
    damage: "1d4-1",
    damageType: "piercing",
    xp: 10,
    packTactics: true,
    blurb: "Uses Pack Tactics in positioned encounters.",
    saves: { str: -1, dex: 2, int: -4, wis: 1, cha: -2 },
  },
  awakened_shrub: {
    key: "awakened_shrub",
    falseAppearance: true,
    name: "Awakened Shrub",
    creatureType: "plant",
    passivePerception: 10,
    hp: 10,
    ac: 9,
    dex: 8,
    strength: 3,
    speed: 20,
    size: "Small",
    attackBonus: 1,
    damage: "1d4-1",
    damageType: "slashing",
    xp: 10,
    damageVulnerabilities: ["fire"],
    damageResistances: ["piercing"],
    blurb: "Plant. Vulnerable to fire and resistant to piercing.",
    saves: { str: -4, dex: -1, int: 0, cha: -2 },
  },
  stone_sentinel: {
    key: "stone_sentinel",
    name: "Stone Sentinel",
    creatureType: "construct",
    inorganic: true,
    passivePerception: 10,
    hp: 90,
    ac: 16,
    dex: 8,
    strength: 20,
    size: "Large",
    attackBonus: 7,
    damage: "2d8+2",
    damageType: "bludgeoning",
    meleeName: "Slam",
    meleeAttacks: 2,
    xp: 1100,
    damageImmunities: ["poison"],
    blurb: "Multiattack: makes two slam attacks. Each hit deals 2d8+2 bludgeoning.",
    saves: { str: 5, con: 5, wis: 0 },
  },
  frost_behemoth: {
    key: "frost_behemoth",
    name: "Frost Behemoth",
    passivePerception: 13,
    hp: 126,
    ac: 16,
    dex: 10,
    strength: 22,
    size: "Huge",
    attackBonus: 8,
    damage: "6d8+6",
    damageType: "slashing",
    xp: 2300,
    damageImmunities: ["cold"],
    blurb: "A massive ice-dweller with claws longer than swords.",
    saves: { str: 6, con: 7, wis: 3 },
  },
  iron_colossus: {
    key: "iron_colossus",
    name: "Iron Colossus",
    creatureType: "construct",
    inorganic: true,
    passivePerception: 14,
    hp: 185,
    ac: 18,
    dex: 8,
    strength: 24,
    size: "Huge",
    attackBonus: 10,
    damage: "8d8+7",
    damageType: "bludgeoning",
    xp: 5000,
    damageImmunities: ["poison"],
    blurb: "A towering war construct with a hammer built into its arm.",
    saves: { str: 7, con: 8, wis: 4 },
  },
  hill_giant: {
    key: "hill_giant", name: "Hill Giant", size: "Huge", hp: 105, ac: 13, dex: 8, strength: 21, speed: 40,
    passivePerception: 12, xp: 1800,
    attackBonus: 8, damage: "3d8+5", damageType: "bludgeoning", meleeName: "Greatclub", meleeReach: 10, meleeAttacks: 2,
    rangedAttack: { name: "Rock", attackBonus: 8, damage: "3d10+5", damageType: "bludgeoning", range: 60, longRange: 240 },
    saves: { str: 5, dex: -1, con: 4, int: -3, wis: -1, cha: -2 },
    blurb: "Multiattack: two greatclub attacks with 10 ft reach. Throws rocks at 60/240 ft.",
  },
  stone_giant: {
    key: "stone_giant", name: "Stone Giant", size: "Huge", hp: 126, ac: 17, dex: 15, strength: 23, speed: 40,
    passivePerception: 14, xp: 2900,
    attackBonus: 9, damage: "3d8+6", damageType: "bludgeoning", meleeName: "Greatclub", meleeReach: 15, meleeAttacks: 2,
    rangedAttack: { name: "Rock", attackBonus: 9, damage: "4d10+6", damageType: "bludgeoning", knockdownDc: 17, range: 60, longRange: 240 },
    saves: { str: 6, dex: 5, con: 8, int: 0, wis: 4, cha: -1 },
    blurb: "Multiattack: two greatclub attacks with 15 ft reach. A rock hit knocks targets prone on a failed DC 17 Strength save.",
  },
  frost_giant: {
    key: "frost_giant", name: "Frost Giant", size: "Huge", hp: 138, ac: 15, dex: 9, strength: 23, speed: 40,
    passivePerception: 13, xp: 3900, damageImmunities: ["cold"],
    attackBonus: 9, damage: "3d12+6", damageType: "slashing", meleeName: "Greataxe", meleeReach: 10, meleeAttacks: 2,
    rangedAttack: { name: "Rock", attackBonus: 9, damage: "4d10+6", damageType: "bludgeoning", range: 60, longRange: 240 },
    saves: { str: 6, dex: -1, con: 8, int: -1, wis: 3, cha: 4 },
    blurb: "Immune to cold. Multiattack: two greataxe attacks with 10 ft reach. Throws rocks at 60/240 ft.",
  },
  fire_giant: {
    key: "fire_giant", name: "Fire Giant", size: "Huge", hp: 162, ac: 18, dex: 9, strength: 25,
    passivePerception: 16, xp: 5000, damageImmunities: ["fire"],
    attackBonus: 11, damage: "6d6+7", damageType: "slashing", meleeName: "Greatsword", meleeReach: 10, meleeAttacks: 2,
    rangedAttack: { name: "Rock", attackBonus: 11, damage: "4d10+7", damageType: "bludgeoning", range: 60, longRange: 240 },
    saves: { str: 7, dex: 3, con: 10, int: 0, wis: 2, cha: 5 },
    blurb: "Immune to fire. Multiattack: two greatsword attacks with 10 ft reach. Throws rocks at 60/240 ft.",
  },
} as const satisfies Record<string, Monster>;

export type MonsterKey = keyof typeof BESTIARY;
export const MONSTER_KEYS = (Object.keys(BESTIARY) as MonsterKey[]).filter((key) => key !== "bystander");

export function isMonsterKey(value: string): value is MonsterKey {
  return Object.hasOwn(BESTIARY, value);
}

export function monsterStats(target: Pick<Combatant, "kind" | "monsterKind">): Monster | undefined {
  return target.kind === "monster" && target.monsterKind && isMonsterKey(target.monsterKind)
    ? BESTIARY[target.monsterKind] : undefined;
}

export function isUndeadOrConstruct(target: Combatant): boolean {
  const type = monsterStats(target)?.creatureType;
  return type === "undead" || type === "construct";
}

/** Compact saving-throw list for display and prompts, e.g. "DEX +2, WIS +1". */
export function formatMonsterSaves(monster: Monster): string {
  const entries = Object.entries(monster.saves ?? {}) as [Ability, number][];
  if (entries.length === 0) return "none";
  return entries
    .map(([ability, value]) => `${ability.toUpperCase()} ${value >= 0 ? "+" : ""}${value}`)
    .join(", ");
}
