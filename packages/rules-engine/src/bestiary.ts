/**
 * A small, original-ish bestiary using SRD-compatible numbers. Enough to run
 * a first session; swap in the full SRD 5.1 dataset later.
 */

import type { Ability, Combatant, DamageType } from "@dnd/shared";

export interface Monster {
  key: string;
  name: string;
  hp: number;
  ac: number;
  dex: number;
  passivePerception: number;
  attackBonus: number;
  /** Damage dice including the flat modifier, e.g. "1d6+2". */
  damage: string;
  damageType: "bludgeoning" | "piercing" | "slashing";
  /** Saving throw modifiers for the abilities that spells commonly target. */
  saves?: Partial<Record<Ability, number>>;
  packTactics?: boolean;
  creatureType?: "construct" | "plant" | "undead";
  damageImmunities?: readonly DamageType[];
  damageResistances?: readonly DamageType[];
  damageVulnerabilities?: readonly DamageType[];
  xp: number;
  blurb: string;
}

export const BESTIARY = {
  bystander: {
    key: "bystander",
    name: "Bystander",
    passivePerception: 10,
    hp: 4,
    ac: 10,
    dex: 10,
    attackBonus: 0,
    damage: "1d4",
    damageType: "bludgeoning",
    saves: {},
    xp: 0,
    blurb: "An ordinary noncombatant who tries to get away.",
  },
  goblin: {
    key: "goblin",
    name: "Goblin",
    passivePerception: 9,
    hp: 7,
    ac: 15,
    dex: 14,
    attackBonus: 4,
    damage: "1d6+2",
    damageType: "slashing",
    xp: 50,
    blurb: "Small, cunning, and dangerous in numbers.",
    saves: { dex: 2 },
  },
  wolf: {
    key: "wolf",
    name: "Wolf",
    passivePerception: 13,
    hp: 11,
    ac: 13,
    dex: 15,
    attackBonus: 4,
    damage: "2d4+2",
    damageType: "piercing",
    xp: 50,
    blurb: "Pack Tactics: advantage against a target within 5 feet of an active ally in a positioned encounter.",
    packTactics: true,
    saves: { dex: 2, wis: 1 },
  },
  bandit: {
    key: "bandit",
    name: "Bandit",
    passivePerception: 10,
    hp: 11,
    ac: 12,
    dex: 12,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "slashing",
    xp: 25,
    blurb: "A desperate opportunist with a blade.",
    saves: { dex: 1 },
  },
  skeleton: {
    key: "skeleton",
    name: "Skeleton",
    creatureType: "undead",
    damageImmunities: ["poison"],
    damageVulnerabilities: ["bludgeoning"],
    passivePerception: 9,
    hp: 13,
    ac: 13,
    dex: 14,
    attackBonus: 4,
    damage: "1d6+2",
    damageType: "piercing",
    xp: 50,
    blurb: "Undead. Immune to poison damage and vulnerable to bludgeoning.",
    saves: { con: 2, dex: 2, int: -2, wis: -1, cha: -3 },
  },
  zombie: {
    key: "zombie",
    name: "Zombie",
    creatureType: "undead",
    damageImmunities: ["poison"],
    passivePerception: 8,
    hp: 22,
    ac: 8,
    dex: 6,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "bludgeoning",
    xp: 50,
    blurb: "Undead. Immune to poison damage.",
    saves: { str: 1, dex: -2, con: 3, int: -4, cha: -3 },
  },
  giant_rat: {
    key: "giant_rat",
    name: "Giant Rat",
    passivePerception: 10,
    hp: 7,
    ac: 12,
    dex: 14,
    attackBonus: 4,
    damage: "1d4+2",
    damageType: "piercing",
    xp: 25,
    blurb: "Pack Tactics: advantage against a target within 5 feet of an active ally in a positioned encounter.",
    packTactics: true,
    saves: { dex: 2 },
  },
  cultist: {
    key: "cultist",
    name: "Cultist",
    passivePerception: 10,
    hp: 9,
    ac: 12,
    dex: 12,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "piercing",
    xp: 25,
    blurb: "A true believer with a curved dagger.",
    saves: { dex: 1, wis: 1 },
  },
  dire_wolf: {
    key: "dire_wolf",
    name: "Dire Wolf",
    passivePerception: 13,
    hp: 37,
    ac: 14,
    dex: 15,
    attackBonus: 5,
    damage: "2d6+3",
    damageType: "piercing",
    xp: 200,
    blurb: "Pack Tactics: advantage against a target within 5 feet of an active ally in a positioned encounter.",
    packTactics: true,
    saves: { dex: 2, wis: 1 },
  },
  ogre: {
    key: "ogre",
    name: "Ogre",
    passivePerception: 8,
    hp: 59,
    ac: 11,
    dex: 8,
    attackBonus: 6,
    damage: "2d8+4",
    damageType: "bludgeoning",
    xp: 450,
    blurb: "A brute that hits like a falling tree.",
    saves: { con: 3, wis: -1 },
  },
  dragon_wyrmling: {
    key: "dragon_wyrmling",
    name: "Dragon Wyrmling",
    passivePerception: 12,
    hp: 33,
    ac: 17,
    dex: 10,
    attackBonus: 4,
    damage: "1d10+2",
    damageType: "piercing",
    xp: 450,
    blurb: "Young, proud, and already breathing fire.",
    saves: { dex: 2, con: 3, wis: 1 },
  },
  jackal: {
    key: "jackal",
    name: "Jackal",
    passivePerception: 13,
    hp: 3,
    ac: 12,
    dex: 15,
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
    name: "Awakened Shrub",
    creatureType: "plant",
    passivePerception: 10,
    hp: 10,
    ac: 9,
    dex: 8,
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
    passivePerception: 10,
    hp: 90,
    ac: 16,
    dex: 8,
    attackBonus: 7,
    damage: "4d8+5",
    damageType: "bludgeoning",
    xp: 1100,
    damageImmunities: ["poison"],
    blurb: "An animated guardian that crushes intruders with its stone fists.",
    saves: { str: 5, con: 5, wis: 0 },
  },
  frost_behemoth: {
    key: "frost_behemoth",
    name: "Frost Behemoth",
    passivePerception: 13,
    hp: 126,
    ac: 16,
    dex: 10,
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
    passivePerception: 14,
    hp: 185,
    ac: 18,
    dex: 8,
    attackBonus: 10,
    damage: "8d8+7",
    damageType: "bludgeoning",
    xp: 5000,
    damageImmunities: ["poison"],
    blurb: "A towering war construct with a hammer built into its arm.",
    saves: { str: 7, con: 8, wis: 4 },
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
