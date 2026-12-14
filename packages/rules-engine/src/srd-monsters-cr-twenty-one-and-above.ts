import type { Monster } from "./bestiary";
import { dragonLimits, dragonWeapons } from "./srd-monsters-cr-fourteen-to-twenty";
import { adultDragon } from "./srd-monsters-cr-ten-to-thirteen";

const ancient = { ...adultDragon, ...dragonWeapons(15, 8, true), size: "Gargantuan", ac: 22, strength: 27 } as const;
const copper = { ...ancient, ac: 21, passivePerception: 27, dex: 12, stealth: 8,
  saves: { str: 8, dex: 8, con: 14, int: 5, wis: 10, cha: 11 } } as const;
const bronze = { ...ancient, ...dragonWeapons(16, 9, true), strength: 29, passivePerception: 27, dex: 10, stealth: 7,
  damageImmunities: ["lightning"], saves: { str: 9, dex: 7, con: 15, int: 4, wis: 10, cha: 12 } } as const;
const silver = { ...ancient, ...dragonWeapons(17, 10, true), strength: 30, passivePerception: 26, dex: 10, stealth: 7,
  saves: { str: 10, dex: 7, con: 16, int: 4, wis: 9, cha: 13 } } as const;
const acid = { name: "Acid Breath", shape: "line", range: 90, dc: 22, recharge: 5, damage: "15d8", damageType: "acid" } as const;
const lightning = { name: "Lightning Breath", shape: "line", range: 120, dc: 23, recharge: 5, damage: "16d10", damageType: "lightning" } as const;
const fire = { name: "Fire Breath", shape: "cone", range: 90, dc: 24, recharge: 5, damage: "26d6", damageType: "fire" } as const;
const radiant = { damage: "6d8", damageType: "radiant" } as const;
const tarrasqueTail = { meleeName: "Tail", meleeReach: 20, attackBonus: 19, damage: "4d6+10",
  damageType: "bludgeoning", knockdownDc: 20 } as const;
const krakenTentacle = { meleeName: "Tentacle", meleeReach: 30, attackBonus: 17, damage: "3d6+10",
  damageType: "bludgeoning", grapple: { dc: 18, reach: 30, capacity: 10, restrains: true, allowAttackWhileFull: true } } as const;

export const REVIEWED_CR_TWENTY_ONE_AND_ABOVE = {
  ancient_black_dragon: {
    ...ancient, key: "ancient_black_dragon", name: "Ancient Black Dragon", hp: 367, dex: 14, stealth: 9, passivePerception: 26,
    xp: 33000, amphibious: true, swimSpeed: 40, damageImmunities: ["acid"],
    saves: { str: 8, dex: 9, con: 14, int: 3, wis: 9, cha: 11 },
    extraDamage: { damage: "2d8", damageType: "acid" }, breath: acid,
    blurb: `Amphibious, with Acid Breath, Legendary Resistance, and legendary Tail attacks. ${dragonLimits}`,
  },
  ancient_copper_dragon: {
    ...copper, key: "ancient_copper_dragon", name: "Ancient Copper Dragon", hp: 350, xp: 33000, climbSpeed: 40,
    damageImmunities: ["acid"], breath: { ...acid, damage: "14d8" },
    blurb: `Climbs and uses Acid Breath and legendary Tail attacks. Slowing Breath is adjudicated by the DM. ${dragonLimits}`,
  },
  lich: {
    key: "lich", name: "Lich", creatureType: "undead", hp: 135, ac: 17, speed: 30, strength: 11, dex: 16,
    passivePerception: 19, xp: 33000, truesight: 120, legendaryResistance: 3, nonmagicalWeaponImmunity: true, turnResistance: true,
    damageResistances: ["cold", "lightning", "necrotic"], damageImmunities: ["poison"],
    conditionImmunities: ["charmed", "exhaustion", "frightened", "paralyzed", "poisoned"],
    saves: { str: 0, dex: 3, con: 10, int: 12, wis: 9, cha: 3 },
    attackBonus: 12, damage: "3d6", damageType: "cold", meleeName: "Paralyzing Touch",
    conditionOnHit: { effect: "paralyzing_touch", dc: 18 },
    spellcasting: { level: 18, modifier: 5, dc: 20, attackBonus: 12, slots: [4, 3, 3, 3, 3, 1, 1, 1, 1],
      prepared: ["ray_of_frost", "magic_missile", "thunderwave", "fireball", "blight", "disintegrate", "power_word_stun", "power_word_kill"] },
    blurb: "Paralyzing Touch, Legendary Resistance, and selected wizard spells. Rejuvenation, other spells, and legendary and lair actions are adjudicated by the DM.",
  },
  solar: {
    key: "solar", name: "Solar", creatureType: "celestial", size: "Large", hp: 243, ac: 21, speed: 50, flySpeed: 150,
    strength: 26, dex: 22, passivePerception: 24, xp: 33000, truesight: 120, magicResistance: true, nonmagicalWeaponResistance: true,
    damageResistances: ["radiant"], damageImmunities: ["necrotic", "poison"], conditionImmunities: ["charmed", "exhaustion", "frightened", "poisoned"],
    saves: { str: 8, dex: 6, con: 8, int: 14, wis: 14, cha: 17 },
    attackBonus: 15, damage: "4d6+8", damageType: "slashing", magicalWeapon: true, meleeName: "Greatsword", meleeAttacks: 2, extraDamage: radiant,
    rangedAttack: { name: "Slaying Longbow", attackBonus: 13, damage: "2d8+6", damageType: "piercing", magicalWeapon: true,
      range: 150, longRange: 600, extraDamage: radiant, slaying: { dc: 15, hpLimit: 190 } },
    healingTouch: { dice: "8d8+4", uses: 4 },
    blurb: "Two radiant greatsword attacks, a Slaying Longbow, and four Healing Touch uses. Flying Sword, Divine Awareness, innate spells, legendary actions, and removing curses and diseases are adjudicated by the DM.",
  },
  ancient_bronze_dragon: {
    ...bronze, key: "ancient_bronze_dragon", name: "Ancient Bronze Dragon", hp: 444, xp: 41000, amphibious: true, swimSpeed: 40,
    breath: lightning, alternateBreath: { name: "Repulsion Breath", shape: "cone", range: 30, saveAbility: "str", dc: 23, pushFeet: 60 },
    blurb: `Amphibious, with Lightning and Repulsion Breaths and legendary Tail attacks. Change Shape is adjudicated by the DM. ${dragonLimits}`,
  },
  ancient_green_dragon: {
    ...copper, key: "ancient_green_dragon", name: "Ancient Green Dragon", hp: 385, xp: 41000, amphibious: true, swimSpeed: 40,
    damageImmunities: ["poison"], conditionImmunities: ["poisoned"], extraDamage: { damage: "3d6", damageType: "poison" },
    breath: { name: "Poison Breath", shape: "cone", range: 90, dc: 22, recharge: 5, saveAbility: "con", damage: "22d6", damageType: "poison" },
    blurb: `Amphibious, with Poison Breath and legendary Tail attacks. ${dragonLimits}`,
  },
  ancient_blue_dragon: {
    ...bronze, key: "ancient_blue_dragon", name: "Ancient Blue Dragon", hp: 481, xp: 50000, burrowSpeed: 40,
    extraDamage: { damage: "2d10", damageType: "lightning" }, breath: lightning,
    blurb: `Burrows and uses Lightning Breath and legendary Tail attacks. ${dragonLimits}`,
  },
  ancient_silver_dragon: {
    ...silver, key: "ancient_silver_dragon", name: "Ancient Silver Dragon", hp: 487, xp: 50000, damageImmunities: ["cold"],
    breath: { name: "Cold Breath", shape: "cone", range: 90, dc: 24, recharge: 5, saveAbility: "con", damage: "15d8", damageType: "cold" },
    alternateBreath: { name: "Paralyzing Breath", shape: "cone", range: 90, dc: 24, saveAbility: "con", effect: "paralyzing_breath" },
    blurb: `Cold and Paralyzing Breaths share recharge, with legendary Tail attacks. Change Shape is adjudicated by the DM. ${dragonLimits}`,
  },
  kraken: {
    ...krakenTentacle, key: "kraken", name: "Kraken", creatureType: "monstrosity", size: "Gargantuan", hp: 472, ac: 18, speed: 20,
    swimSpeed: 60, amphibious: true, strength: 30, dex: 11, passivePerception: 14, xp: 50000, truesight: 120,
    nonmagicalWeaponImmunity: true, damageImmunities: ["lightning"], conditionImmunities: ["frightened", "paralyzed"],
    saves: { str: 17, dex: 7, con: 14, int: 13, wis: 11, cha: 5 },
    meleeAttacks: 3, legendaryAttack: { uses: 3, weapon: krakenTentacle },
    breath: { name: "Lightning Storm", range: 120, dc: 23, damage: "4d10", damageType: "lightning", magical: true, visibleTargets: 3 },
    blurb: "Three restraining tentacle attacks, legendary Tentacle attacks, and Lightning Storm against up to three visible heroes. Swallow, Bite, Fling, Freedom of Movement, Siege Monster, other legendary actions, and lair actions are adjudicated by the DM.",
  },
  ancient_gold_dragon: {
    ...silver, key: "ancient_gold_dragon", name: "Ancient Gold Dragon", hp: 546, xp: 62000, dex: 14, stealth: 9, passivePerception: 27,
    amphibious: true, swimSpeed: 40, damageImmunities: ["fire"], saves: { str: 10, dex: 9, con: 16, int: 4, wis: 10, cha: 16 },
    breath: { ...fire, damage: "13d10" },
    blurb: `Amphibious, with Fire Breath and legendary Tail attacks. Weakening Breath and Change Shape are adjudicated by the DM. ${dragonLimits}`,
  },
  ancient_red_dragon: {
    ...silver, key: "ancient_red_dragon", name: "Ancient Red Dragon", hp: 546, xp: 62000, climbSpeed: 40,
    damageImmunities: ["fire"], extraDamage: { damage: "4d6", damageType: "fire" }, breath: fire,
    blurb: `Climbs and uses Fire Breath and legendary Tail attacks. ${dragonLimits}`,
  },
  tarrasque: {
    key: "tarrasque", name: "Tarrasque", creatureType: "monstrosity", size: "Gargantuan", hp: 676, ac: 25, speed: 40,
    strength: 30, dex: 11, passivePerception: 10, xp: 155000, blindsight: 120, magicResistance: true,
    nonmagicalWeaponImmunity: true, damageImmunities: ["fire", "poison"], conditionImmunities: ["charmed", "frightened", "paralyzed", "poisoned"],
    legendaryResistance: 3, saves: { str: 10, dex: 0, con: 10, int: 5, wis: 9, cha: 9 },
    attackBonus: 19, damage: "4d12+10", damageType: "piercing", meleeName: "Bite", meleeReach: 10,
    grapple: { dc: 20, reach: 10, capacity: 1, restrains: true }, meleeSequence: [-1, 0, 0, 1, 2], meleeFallback: 0,
    alternateMelee: [
      { meleeName: "Claw", meleeReach: 15, attackBonus: 19, damage: "4d8+10", damageType: "slashing" },
      { meleeName: "Horns", meleeReach: 10, attackBonus: 19, damage: "4d10+10", damageType: "piercing" },
      tarrasqueTail,
    ],
    legendaryAttack: { uses: 3, weapon: tarrasqueTail },
    blurb: "Five-attack multiattack, restraining Bite, and legendary Tail attacks that can knock targets prone. Reflective Carapace, Swallow, Frightful Presence, Siege Monster, and other legendary actions are adjudicated by the DM.",
  },
} as const satisfies Record<string, Monster>;
