/**
 * A small, original-ish bestiary using SRD-compatible numbers. Enough to run
 * a first session; swap in the full SRD 5.1 dataset later.
 */

import type { Ability } from "@dnd/shared";

export interface Monster {
  key: string;
  name: string;
  hp: number;
  ac: number;
  dex: number;
  attackBonus: number;
  /** Damage dice including the flat modifier, e.g. "1d6+2". */
  damage: string;
  damageType: "bludgeoning" | "piercing" | "slashing";
  /** Saving throw modifiers for the abilities that spells commonly target. */
  saves?: Partial<Record<Ability, number>>;
  packTactics?: boolean;
  xp: number;
  blurb: string;
}

export const BESTIARY = {
  goblin: {
    key: "goblin",
    name: "Goblin",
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
    hp: 13,
    ac: 13,
    dex: 14,
    attackBonus: 4,
    damage: "1d6+2",
    damageType: "piercing",
    xp: 50,
    blurb: "Restless bones driven by old magic.",
    saves: { dex: 2, con: 2 },
  },
  zombie: {
    key: "zombie",
    name: "Zombie",
    hp: 22,
    ac: 8,
    dex: 6,
    attackBonus: 3,
    damage: "1d6+1",
    damageType: "bludgeoning",
    xp: 50,
    blurb: "Slow, relentless, and hard to put down.",
    saves: { con: 3, wis: -1 },
  },
  giant_rat: {
    key: "giant_rat",
    name: "Giant Rat",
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
} as const satisfies Record<string, Monster>;

export type MonsterKey = keyof typeof BESTIARY;
export const MONSTER_KEYS = Object.keys(BESTIARY) as MonsterKey[];

export function isMonsterKey(value: string): value is MonsterKey {
  return Object.hasOwn(BESTIARY, value);
}

/** Compact saving-throw list for display and prompts, e.g. "DEX +2, WIS +1". */
export function formatMonsterSaves(monster: Monster): string {
  const entries = Object.entries(monster.saves ?? {}) as [Ability, number][];
  if (entries.length === 0) return "none";
  return entries
    .map(([ability, value]) => `${ability.toUpperCase()} ${value >= 0 ? "+" : ""}${value}`)
    .join(", ");
}
