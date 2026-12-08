/**
 * A small, original-ish bestiary using SRD-compatible numbers. Enough to run
 * a first session; swap in the full SRD 5.1 dataset later.
 */

export interface Monster {
  key: string;
  name: string;
  hp: number;
  ac: number;
  dex: number;
  attackBonus: number;
  /** Damage dice including the flat modifier, e.g. "1d6+2". */
  damage: string;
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
    xp: 50,
    blurb: "Small, cunning, and dangerous in numbers.",
  },
  wolf: {
    key: "wolf",
    name: "Wolf",
    hp: 11,
    ac: 13,
    dex: 15,
    attackBonus: 4,
    damage: "2d4+2",
    xp: 50,
    blurb: "A pack hunter that knocks its prey prone.",
  },
  bandit: {
    key: "bandit",
    name: "Bandit",
    hp: 11,
    ac: 12,
    dex: 12,
    attackBonus: 3,
    damage: "1d6+1",
    xp: 25,
    blurb: "A desperate opportunist with a blade.",
  },
  skeleton: {
    key: "skeleton",
    name: "Skeleton",
    hp: 13,
    ac: 13,
    dex: 14,
    attackBonus: 4,
    damage: "1d6+2",
    xp: 50,
    blurb: "Restless bones driven by old magic.",
  },
  zombie: {
    key: "zombie",
    name: "Zombie",
    hp: 22,
    ac: 8,
    dex: 6,
    attackBonus: 3,
    damage: "1d6+1",
    xp: 50,
    blurb: "Slow, relentless, and hard to put down.",
  },
  giant_rat: {
    key: "giant_rat",
    name: "Giant Rat",
    hp: 7,
    ac: 12,
    dex: 14,
    attackBonus: 4,
    damage: "1d4+2",
    xp: 25,
    blurb: "A sewer-dweller with a nasty bite.",
  },
  cultist: {
    key: "cultist",
    name: "Cultist",
    hp: 9,
    ac: 12,
    dex: 12,
    attackBonus: 3,
    damage: "1d6+1",
    xp: 25,
    blurb: "A true believer with a curved dagger.",
  },
  dire_wolf: {
    key: "dire_wolf",
    name: "Dire Wolf",
    hp: 37,
    ac: 14,
    dex: 15,
    attackBonus: 5,
    damage: "2d6+3",
    xp: 200,
    blurb: "A horse-sized predator with a lethal bite.",
  },
  ogre: {
    key: "ogre",
    name: "Ogre",
    hp: 59,
    ac: 11,
    dex: 8,
    attackBonus: 6,
    damage: "2d8+4",
    xp: 450,
    blurb: "A brute that hits like a falling tree.",
  },
  dragon_wyrmling: {
    key: "dragon_wyrmling",
    name: "Dragon Wyrmling",
    hp: 33,
    ac: 17,
    dex: 10,
    attackBonus: 4,
    damage: "1d10+2",
    xp: 450,
    blurb: "Young, proud, and already breathing fire.",
  },
} as const satisfies Record<string, Monster>;

export type MonsterKey = keyof typeof BESTIARY;
export const MONSTER_KEYS = Object.keys(BESTIARY) as MonsterKey[];

export function isMonsterKey(value: string): value is MonsterKey {
  return value in BESTIARY;
}
