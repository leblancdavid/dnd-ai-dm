import type { Monster } from "./bestiary";
import { adultDragon } from "./srd-monsters-cr-ten-to-thirteen";

export function dragonWeapons(attackBonus: number, strengthBonus: number, ancient = false) {
  return {
    attackBonus, damage: `2d10+${strengthBonus}`, meleeReach: ancient ? 15 : 10,
    alternateMelee: [{ meleeName: "Claw", meleeReach: ancient ? 10 : 5, attackBonus,
      damage: `2d6+${strengthBonus}`, damageType: "slashing" }],
    legendaryAttack: { uses: 3, weapon: { meleeName: "Tail", meleeReach: ancient ? 20 : 15, attackBonus,
      damage: `2d8+${strengthBonus}`, damageType: "bludgeoning" } },
  } as const;
}

const dragon = { ...adultDragon, ac: 19 } as const;
const ancientDragon = {
  ...dragon, ...dragonWeapons(14, 8, true), size: "Gargantuan", ac: 20, stealth: 6, xp: 25000, burrowSpeed: 40,
} as const;
const strongerDragon = { ...dragon, ...dragonWeapons(12, 7), strength: 25, passivePerception: 22 } as const;
const greaterDragon = { ...dragon, ...dragonWeapons(14, 8), strength: 27, hp: 256, xp: 18000, damageImmunities: ["fire"] } as const;
const adultBlueBreath = { name: "Lightning Breath", shape: "line", range: 90, dc: 19, recharge: 5,
  damage: "12d10", damageType: "lightning" } as const;
const adultAcid = { name: "Acid Breath", shape: "line", range: 60, dc: 18, recharge: 5, damage: "12d8", damageType: "acid" } as const;
export const dragonLimits = "Frightful Presence, Detect, Wing Attack, and lair actions are adjudicated by the DM.";
const fiend = {
  creatureType: "fiend", size: "Large", magicResistance: true, nonmagicalWeaponResistance: true, conditionImmunities: ["poisoned"],
} as const;
const ice = { damage: "3d6", damageType: "cold" } as const;

export const REVIEWED_CR_FOURTEEN_TO_TWENTY = {
  adult_black_dragon: {
    ...dragon, key: "adult_black_dragon", name: "Adult Black Dragon", hp: 195, dex: 14, stealth: 7,
    swimSpeed: 40, amphibious: true, xp: 11500, damageImmunities: ["acid"],
    saves: { str: 6, dex: 7, con: 10, int: 2, wis: 6, cha: 8 }, extraDamage: { damage: "1d8", damageType: "acid" },
    breath: adultAcid, blurb: `Amphibious, with Acid Breath, Legendary Resistance, and legendary Tail attacks. ${dragonLimits}`,
  },
  adult_copper_dragon: {
    ...dragon, key: "adult_copper_dragon", name: "Adult Copper Dragon", hp: 184, ac: 18, dex: 12, stealth: 6,
    climbSpeed: 40, passivePerception: 22, xp: 11500, damageImmunities: ["acid"],
    saves: { str: 6, dex: 6, con: 10, int: 4, wis: 7, cha: 8 }, breath: adultAcid,
    blurb: `Climbing dragon with Acid Breath and legendary Tail attacks. Slowing Breath is adjudicated by the DM. ${dragonLimits}`,
  },
  ice_devil: {
    ...fiend, key: "ice_devil", name: "Ice Devil", hp: 180, ac: 18, speed: 40, strength: 21, dex: 14, passivePerception: 12,
    xp: 11500, darkvision: 120, blindsight: 60, devilsSight: true, damageImmunities: ["fire", "poison"],
    saves: { str: 5, dex: 7, con: 9, int: 4, wis: 7, cha: 9 },
    attackBonus: 10, damage: "2d6+5", damageType: "piercing", meleeName: "Bite", extraDamage: ice, meleeSequence: [-1, 0, 1],
    alternateMelee: [
      { meleeName: "Claws", meleeReach: 5, attackBonus: 10, damage: "2d4+5", damageType: "slashing", extraDamage: ice },
      { meleeName: "Tail", meleeReach: 10, attackBonus: 10, damage: "2d6+5", damageType: "bludgeoning", extraDamage: ice },
    ],
    blurb: "A bite, claws, and tail, each dealing additional cold damage. Wall of Ice and the silvered-weapon exception are adjudicated by the DM.",
  },
  adult_bronze_dragon: {
    ...strongerDragon, key: "adult_bronze_dragon", name: "Adult Bronze Dragon", hp: 212, swimSpeed: 40, amphibious: true,
    xp: 13000, damageImmunities: ["lightning"], saves: { str: 7, dex: 5, con: 11, int: 3, wis: 7, cha: 9 },
    breath: adultBlueBreath,
    alternateBreath: { name: "Repulsion Breath", shape: "cone", range: 30, saveAbility: "str", dc: 19, pushFeet: 60 },
    blurb: `Amphibious. Lightning and Repulsion Breaths share recharge, with legendary Tail attacks. ${dragonLimits}`,
  },
  adult_green_dragon: {
    ...dragon, key: "adult_green_dragon", name: "Adult Green Dragon", hp: 207, dex: 12, stealth: 6,
    swimSpeed: 40, amphibious: true, passivePerception: 22, xp: 13000, damageImmunities: ["poison"], conditionImmunities: ["poisoned"],
    saves: { str: 6, dex: 6, con: 10, int: 4, wis: 7, cha: 8 }, extraDamage: { damage: "2d6", damageType: "poison" },
    breath: { name: "Poison Breath", shape: "cone", range: 60, saveAbility: "con", dc: 18, recharge: 5, damage: "16d6", damageType: "poison" },
    blurb: `Amphibious, with poison damage and legendary Tail attacks. ${dragonLimits}`,
  },
  mummy_lord: {
    key: "mummy_lord", name: "Mummy Lord", creatureType: "undead", hp: 97, ac: 17, speed: 20,
    strength: 18, dex: 10, passivePerception: 14, xp: 13000, darkvision: 60, magicResistance: true,
    nonmagicalWeaponImmunity: true, damageVulnerabilities: ["fire"], damageImmunities: ["necrotic", "poison"],
    conditionImmunities: ["charmed", "exhaustion", "frightened", "paralyzed", "poisoned"],
    saves: { str: 4, dex: 0, con: 8, int: 5, wis: 9, cha: 8 },
    attackBonus: 9, damage: "3d6+4", damageType: "bludgeoning", meleeName: "Rotting Fist", extraDamage: { damage: "6d6", damageType: "necrotic" },
    spellcasting: { level: 10, modifier: 4, dc: 17, attackBonus: 9, slots: [4, 3, 3, 3, 2, 1],
      prepared: ["sacred_flame", "guiding_bolt", "shield_of_faith", "hold_person"] },
    blurb: "Rotting Fist and selected spells. Mummy rot, Dreadful Glare, Rejuvenation, other spells, and legendary and lair actions are adjudicated by the DM.",
  },
  purple_worm: {
    key: "purple_worm", name: "Purple Worm", creatureType: "monstrosity", size: "Gargantuan", hp: 247, ac: 18, speed: 50, burrowSpeed: 30,
    strength: 28, dex: 7, passivePerception: 9, xp: 13000, blindsight: 30, blindBeyondBlindsight: true,
    saves: { str: 9, dex: -2, con: 11, int: -5, wis: 4, cha: -3 },
    attackBonus: 9, damage: "3d8+9", damageType: "piercing", meleeName: "Bite", meleeReach: 10, meleeSequence: [-1, 0],
    alternateMelee: [{ meleeName: "Tail Stinger", meleeReach: 10, attackBonus: 9, damage: "3d6+9", damageType: "piercing",
      poison: { dc: 19, damage: "12d6" } }],
    tremorsense: 60,
    blurb: "Tremorsense 60 ft. Burrows and attacks with bite and a poisonous stinger. Swallow and making new tunnels are adjudicated by the DM.",
  },
  adult_blue_dragon: {
    ...strongerDragon, key: "adult_blue_dragon", name: "Adult Blue Dragon", hp: 225, burrowSpeed: 30, xp: 15000,
    damageImmunities: ["lightning"], saves: { str: 7, dex: 5, con: 11, int: 3, wis: 7, cha: 9 },
    extraDamage: { damage: "1d10", damageType: "lightning" }, breath: adultBlueBreath,
    blurb: `Burrowing dragon with lightning damage and legendary Tail attacks. ${dragonLimits}`,
  },
  adult_silver_dragon: {
    ...dragon, ...dragonWeapons(13, 8), key: "adult_silver_dragon", name: "Adult Silver Dragon", hp: 243, strength: 27, xp: 15000,
    damageImmunities: ["cold"], saves: { str: 8, dex: 5, con: 12, int: 3, wis: 6, cha: 10 },
    breath: { name: "Cold Breath", shape: "cone", range: 60, saveAbility: "con", dc: 20, recharge: 5, damage: "13d8", damageType: "cold" },
    alternateBreath: { name: "Paralyzing Breath", shape: "cone", range: 60, saveAbility: "con", dc: 20, effect: "paralyzing_breath" },
    blurb: `Cold and Paralyzing Breaths share recharge, with legendary Tail attacks. ${dragonLimits}`,
  },
  iron_golem: {
    key: "iron_golem", name: "Iron Golem", creatureType: "construct", size: "Large", inorganic: true,
    hp: 210, ac: 20, speed: 30, strength: 24, dex: 9, passivePerception: 10, xp: 15000, darkvision: 120,
    fireAbsorption: true, magicResistance: true, nonmagicalWeaponImmunity: true, damageImmunities: ["fire", "poison", "psychic"],
    conditionImmunities: ["charmed", "exhaustion", "frightened", "paralyzed", "petrified", "poisoned"],
    saves: { str: 7, dex: -1, con: 5, int: -4, wis: 0, cha: -5 },
    attackBonus: 13, damage: "3d10+7", damageType: "slashing", meleeName: "Sword", meleeReach: 10, magicalWeapon: true, meleeAttacks: 2,
    breath: { name: "Poison Breath", shape: "cone", range: 15, saveAbility: "con", dc: 19, recharge: 6, damage: "10d8", damageType: "poison" },
    blurb: "Absorbs fire to heal, uses two magical sword attacks, and has Poison Breath. Slam, Immutable Form, and the adamantine exception are adjudicated by the DM.",
  },
  marilith: {
    ...fiend, key: "marilith", name: "Marilith", hp: 189, ac: 18, speed: 40, strength: 18, dex: 20,
    passivePerception: 13, xp: 15000, truesight: 120, damageResistances: ["cold", "fire", "lightning"], damageImmunities: ["poison"],
    saves: { str: 9, dex: 5, con: 10, int: 4, wis: 8, cha: 10 }, parryBonus: 5,
    attackBonus: 9, damage: "2d8+4", damageType: "slashing", meleeName: "Longsword", magicalWeapon: true,
    meleeSequence: [-1, -1, -1, -1, -1, -1, 0],
    alternateMelee: [{ meleeName: "Tail", meleeReach: 10, attackBonus: 9, damage: "2d10+4", damageType: "bludgeoning",
      magicalWeapon: true, grapple: { dc: 19, reach: 10, capacity: 1, restrains: true, maxSize: "Medium" } }],
    blurb: "Six magical longsword attacks and a restraining tail, combat truesight, and +5 Parry. Reactive, Teleport, and the tail’s automatic hit against a held target are adjudicated by the DM.",
  },
  planetar: {
    key: "planetar", name: "Planetar", creatureType: "celestial", size: "Large", hp: 200, ac: 19, speed: 40, flySpeed: 120,
    strength: 24, dex: 20, passivePerception: 21, xp: 15000, truesight: 120, magicResistance: true, nonmagicalWeaponResistance: true,
    damageResistances: ["radiant"], conditionImmunities: ["charmed", "exhaustion", "frightened"],
    saves: { str: 7, dex: 5, con: 12, int: 4, wis: 11, cha: 12 },
    attackBonus: 12, damage: "4d6+7", damageType: "slashing", meleeName: "Greatsword", magicalWeapon: true, meleeAttacks: 2,
    extraDamage: { damage: "5d8", damageType: "radiant" }, healingTouch: { dice: "6d8+3", uses: 4 },
    spellcasting: { level: 1, modifier: 7, dc: 20, attackBonus: 12, slots: [0, 0, 0, 0, 3], prepared: ["flame_strike"] },
    blurb: "Two magical radiant greatsword attacks, four Healing Touch uses, and three Flame Strikes. Divine Awareness, other spells, and removing curses and diseases are adjudicated by the DM.",
  },
  adult_gold_dragon: {
    ...greaterDragon, key: "adult_gold_dragon", name: "Adult Gold Dragon", dex: 14, stealth: 8,
    swimSpeed: 40, amphibious: true, passivePerception: 24, saves: { str: 8, dex: 8, con: 13, int: 3, wis: 8, cha: 13 },
    breath: { name: "Fire Breath", shape: "cone", range: 60, dc: 21, recharge: 5, damage: "12d10", damageType: "fire" },
    blurb: `Amphibious, with Fire Breath and legendary Tail attacks. Weakening Breath and Change Shape are adjudicated by the DM. ${dragonLimits}`,
  },
  adult_red_dragon: {
    ...greaterDragon, key: "adult_red_dragon", name: "Adult Red Dragon", stealth: 6, climbSpeed: 40, passivePerception: 23,
    saves: { str: 8, dex: 6, con: 13, int: 3, wis: 7, cha: 11 }, extraDamage: { damage: "2d6", damageType: "fire" },
    breath: { name: "Fire Breath", shape: "cone", range: 60, dc: 21, recharge: 5, damage: "18d6", damageType: "fire" },
    blurb: `Climbing and flying dragon with Fire Breath and legendary Tail attacks. ${dragonLimits}`,
  },
  androsphinx: {
    key: "androsphinx", name: "Androsphinx", creatureType: "monstrosity", size: "Large", hp: 199, ac: 17, speed: 40, flySpeed: 60,
    strength: 22, dex: 10, passivePerception: 20, xp: 18000, truesight: 120, nonmagicalWeaponImmunity: true,
    damageImmunities: ["psychic"], conditionImmunities: ["charmed", "frightened"],
    saves: { str: 6, dex: 6, con: 11, int: 9, wis: 10, cha: 6 },
    attackBonus: 12, damage: "2d10+6", damageType: "slashing", meleeName: "Claw", magicalWeapon: true, meleeAttacks: 2,
    spellcasting: { level: 12, modifier: 4, dc: 18, attackBonus: 10, slots: [4, 3, 3, 3, 2, 1], prepared: ["sacred_flame", "flame_strike"] },
    blurb: "Two magical claw attacks, combat truesight, Sacred Flame, and Flame Strike. Roar, Inscrutable, other spells, and legendary and lair actions are adjudicated by the DM.",
  },
  dragon_turtle: {
    key: "dragon_turtle", name: "Dragon Turtle", creatureType: "dragon", size: "Gargantuan", hp: 341, ac: 20, speed: 20, swimSpeed: 40,
    strength: 25, dex: 10, passivePerception: 11, xp: 18000, amphibious: true, darkvision: 120, damageResistances: ["fire"],
    saves: { str: 7, dex: 6, con: 11, int: 0, wis: 7, cha: 1 },
    attackBonus: 13, damage: "3d12+7", damageType: "piercing", meleeName: "Bite", meleeReach: 15, meleeSequence: [-1, 0, 0],
    alternateMelee: [{ meleeName: "Claw", meleeReach: 10, attackBonus: 13, damage: "2d8+7", damageType: "slashing" }],
    breath: { name: "Steam Breath", shape: "cone", range: 60, saveAbility: "con", dc: 18, recharge: 5, damage: "15d6", damageType: "fire" },
    blurb: "Amphibious with a bite, two claws, and Steam Breath. The tail option is adjudicated by the DM.",
  },
  balor: {
    ...fiend, key: "balor", name: "Balor", size: "Huge", hp: 262, ac: 19, speed: 40, flySpeed: 80,
    strength: 26, dex: 15, passivePerception: 13, xp: 22000, truesight: 120,
    damageImmunities: ["fire", "poison"], damageResistances: ["cold", "lightning"],
    saves: { str: 14, dex: 2, con: 12, int: 5, wis: 9, cha: 12 }, fireAura: { radius: 5, damage: "3d6" },
    attackBonus: 14, damage: "3d8+8", damageType: "slashing", meleeName: "Longsword", meleeReach: 10,
    magicalWeapon: true, extraDamage: { damage: "3d8", damageType: "lightning" }, meleeSequence: [-1, 0],
    alternateMelee: [{ meleeName: "Whip", meleeReach: 30, attackBonus: 14, damage: "2d6+8", damageType: "slashing",
      magicalWeapon: true, extraDamage: { damage: "3d6", damageType: "fire" } }],
    blurb: "Fire Aura damages nearby creatures at turn start. Uses a magical longsword and whip. Death Throes, aura contact and ignition, special critical damage, the whip pull, and Teleport are adjudicated by the DM.",
  },
  ancient_brass_dragon: {
    ...ancientDragon, key: "ancient_brass_dragon", name: "Ancient Brass Dragon", hp: 297, strength: 27, passivePerception: 24,
    damageImmunities: ["fire"], saves: { str: 8, dex: 6, con: 13, int: 3, wis: 8, cha: 10 },
    breath: { name: "Fire Breath", shape: "line", range: 90, dc: 21, recharge: 5, damage: "16d6", damageType: "fire" },
    alternateBreath: { name: "Sleep Breath", shape: "cone", range: 90, saveAbility: "con", dc: 21, effect: "sleep_breath", durationRounds: 100 },
    blurb: `Fire and Sleep Breath share recharge, with 20-foot legendary Tail attacks. Change Shape is adjudicated by the DM. ${dragonLimits}`,
  },
  ancient_white_dragon: {
    ...ancientDragon, key: "ancient_white_dragon", name: "Ancient White Dragon", hp: 333, strength: 26, passivePerception: 23, swimSpeed: 40,
    damageImmunities: ["cold"], saves: { str: 8, dex: 6, con: 14, int: 0, wis: 7, cha: 8 }, extraDamage: { damage: "2d8", damageType: "cold" },
    breath: { name: "Cold Breath", shape: "cone", range: 90, saveAbility: "con", dc: 22, recharge: 5, damage: "16d8", damageType: "cold" },
    blurb: `Cold Breath and 20-foot legendary Tail attacks. Ice Walk is adjudicated by the DM. ${dragonLimits}`,
  },
  pit_fiend: {
    ...fiend, key: "pit_fiend", name: "Pit Fiend", hp: 300, ac: 19, speed: 30, flySpeed: 60,
    strength: 26, dex: 14, passivePerception: 14, xp: 25000, truesight: 120, damageResistances: ["cold"], damageImmunities: ["fire", "poison"],
    saves: { str: 8, dex: 8, con: 13, int: 6, wis: 10, cha: 7 },
    attackBonus: 14, damage: "4d6+8", damageType: "piercing", meleeName: "Bite", magicalWeapon: true,
    venom: { dc: 21, persistent: true, repeatSave: true, blocksHealing: true, ongoingDamage: "6d6" },
    meleeSequence: [-1, 0, 1, 2],
    alternateMelee: [
      { meleeName: "Claw", meleeReach: 10, attackBonus: 14, damage: "2d8+8", damageType: "slashing", magicalWeapon: true },
      { meleeName: "Mace", meleeReach: 10, attackBonus: 14, damage: "2d6+8", damageType: "bludgeoning", magicalWeapon: true, extraDamage: { damage: "6d6", damageType: "fire" } },
      { meleeName: "Tail", meleeReach: 10, attackBonus: 14, damage: "3d10+8", damageType: "bludgeoning", magicalWeapon: true },
    ],
    spellcasting: { level: 1, modifier: 7, dc: 21, attackBonus: 13, slots: [0, 0, 0, 0, 3], prepared: ["fireball", "hold_monster"], atWill: ["fireball"] },
    blurb: "Four magical attacks, at-will Fireball, and limited Hold Monster. Bite poison blocks healing and deals damage at the start of the victim’s turn until a repeat save succeeds. Fear Aura, other spells, and the silvered-weapon exception are adjudicated by the DM.",
  },
} as const satisfies Record<string, Monster>;
