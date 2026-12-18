import type { Ability, Combatant, DamageType, SpellKey } from "@dnd/shared";
import { abilityModifier } from "./dice";
import type { DirectionalArea } from "./encounter-layout";
import { SRD_MONSTERS } from "./srd-monsters.generated";
import { REVIEWED_SRD_MONSTERS } from "./srd-monsters-reviewed";
import { animatedObjectStats } from "./animated-objects";

export interface MonsterAttack {
  attackBonus: number;
  damage: string;
  damageType: DamageType;
  knockdownDc?: number;
  knockdownMaxSize?: "Medium";
  targetMaxSize?: "Medium";
  cannotTargetHeld?: true;
  requiresHeldOrIncapacitated?: true;
  magicalWeapon?: true;
  poison?: { dc: number; damage: string; negatedOnSave?: boolean };
  venom?: { dc: number; unconsciousMargin?: number; unconsciousMinutes?: string; wakesOnDamage?: boolean;
    repeatSave?: boolean; blocksHealing?: true; ongoingDamage?: "6d6" } & ({ rounds: number; persistent?: never } | { persistent: true; rounds?: never });
  paralyticOnZero?: "poison" | "hit";
  proneTargetOnly?: boolean;
  sameZoneOnly?: boolean;
  conditionOnHit?: { effect: "cockatrice_bite" | "ghoul_claws" | "ghast_claws" | "paralyzing_touch"; dc: number };
  slaying?: { dc: number; hpLimit: number };
  extraDamage?: { damage: string; damageType: DamageType };
  grapple?: { dc: number; reach: number; capacity: number; restrains: boolean; maxSize?: "Medium" | "Large" | "Huge";
    blinds?: true; escapeDisadvantage?: true; allowAttackWhileFull?: true };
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

interface BreathBase {
  name: string;
  range: number;
  dc: number;
  recharge?: number;
  shape?: DirectionalArea["shape"];
  radius?: number;
  durationRounds?: number;
  magical?: true;
  saveAbility?: "dex" | "con" | "str";
}

export type MonsterBreath = BreathBase & (
  { damage: string; damageType: DamageType; flingOnFailure?: number; visibleTargets?: number; effect?: never; pushFeet?: never } |
  { effect: "blinding_breath" | "sleep_breath" | "paralyzing_breath" | "blinding_spittle" | "petrifying_breath"; damage?: never; damageType?: never; pushFeet?: never; flingOnFailure?: never; visibleTargets?: never } |
  { pushFeet: number; damage?: never; damageType?: never; effect?: never; flingOnFailure?: never; visibleTargets?: never }
);

export interface MonsterSpellcasting {
  level: number;
  modifier: number;
  dc: number;
  attackBonus: number;
  slots: readonly number[];
  prepared: readonly SpellKey[];
  atWill?: readonly SpellKey[];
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
  burrowSpeed?: number;
  size?: "Tiny" | "Small" | "Large" | "Huge" | "Gargantuan";
  passivePerception: number;
  stealth?: number;
  rangedAttack?: MonsterRangedAttack;
  rangedAttacks?: number;
  meleeName?: string;
  meleeReach?: number;
  meleeAttacks?: number;
  meleeAttackDice?: string;
  alternateMelee?: readonly MonsterMeleeAttack[];
  /** Weapon indices in order; -1 is the main melee weapon. */
  meleeSequence?: readonly number[];
  meleeFallback?: number;
  distinctMeleeTargets?: true;
  breath?: MonsterBreath;
  alternateBreath?: MonsterBreath;
  breathNeedsFreeGrapple?: boolean;
  breathAfterMelee?: boolean;
  breathReplacesFirstAttack?: true;
  teleport?: { range: number; recharge: number };
  spellcasting?: MonsterSpellcasting;
  /** Saving throw modifiers for the abilities that spells commonly target. */
  saves?: Partial<Record<Ability, number>>;
  packTactics?: boolean;
  webWalker?: boolean;
  webSense?: boolean;
  recklessAttack?: boolean;
  nimbleEscape?: boolean;
  undeadFortitude?: boolean;
  blindsight?: number;
  tremorsense?: number;
  echolocation?: boolean;
  blindBeyondBlindsight?: boolean;
  deafenedBlindsight?: number;
  flyby?: boolean;
  darkvision?: number;
  keenSenses?: readonly ("hearing" | "smell" | "sight")[];
  creatureType?: string;
  inorganic?: boolean;
  magicResistance?: boolean;
  turnResistance?: true;
  turnDefiance?: true;
  snowCamouflage?: boolean;
  falseAppearance?: boolean;
  sunlightSensitivity?: boolean;
  illumination?: boolean;
  livingIllumination?: boolean;
  devilsSight?: boolean;
  truesight?: number;
  /** A swim speed with no land movement. */
  swimOnly?: boolean;
  underwaterCamouflage?: boolean;
  bloodFrenzy?: boolean;
  harmless?: boolean;
  charge?: { feet: number; damage?: string; dc?: number; swim?: boolean; pushFeet?: number };
  pounce?: boolean;
  followUpOnHit?: boolean;
  sureFooted?: boolean;
  relentless?: number;
  regeneration?: number;
  vampireRegeneration?: number;
  livingRegeneration?: number;
  lightningAbsorption?: true;
  acidAbsorption?: true;
  fireAbsorption?: true;
  fireAura?: { radius: number; damage: string };
  hydraHeads?: number;
  legendaryResistance?: number;
  legendaryAttack?: { uses: number; weapon: MonsterMeleeAttack };
  healingTouch?: { dice: string; uses: number };
  reelFeet?: number;
  tentacleVenomDc?: number;
  stoneCamouflage?: boolean;
  swarm?: { weakenedDamage: string };
  martialAdvantage?: string;
  aggressive?: boolean;
  gnomeCunning?: boolean;
  nonmagicalWeaponResistance?: boolean;
  nonmagicalResistanceTypes?: readonly DamageType[];
  nonmagicalWeaponImmunity?: boolean;
  ignitedIllumination?: boolean;
  shadowStealth?: boolean;
  surpriseAttack?: string;
  ambusher?: boolean;
  assassinate?: true;
  evasion?: true;
  invisible?: true;
  brave?: boolean;
  engulf?: { dc: number; initialDamage: string; ongoingDamage: string };
  swallow?: { maxSize: "Small" | "Medium"; ongoingDamage: string };
  deathGlareDc?: number;
  proneAc?: number;
  advantageOnHeldTarget?: boolean;
  poisonResilience?: boolean;
  cunningAction?: boolean;
  sneakAttack?: string;
  amphibious?: boolean;
  standingLeap?: { longFeet: number; highFeet: number };
  parryBonus?: number;
  shrieker?: boolean;
  bloodDrain?: string;
  grappleDamage?: { damage: string; type: DamageType };
  consumeLifeDc?: number;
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
  ...REVIEWED_SRD_MONSTERS,
  shrieker: {
    key: "shrieker", name: "Shrieker", creatureType: "plant", hp: 13, ac: 5, dex: 1, strength: 1,
    speed: 0, passivePerception: 6, blindsight: 30, xp: 10, harmless: true, shrieker: true, falseAppearance: true,
    attackBonus: 0, damage: "0", damageType: "bludgeoning",
    conditionImmunities: ["blinded", "deafened", "frightened"],
    saves: { str: -5, dex: -5, con: 0, int: -5, wis: -4, cha: -5 },
    blurb: "Stationary fungus with False Appearance and no attack. Nearby creatures or bright light trigger a shriek.",
  },
  giant_rat_diseased: {
    key: "giant_rat_diseased", name: "Giant Rat (Diseased)", creatureType: "beast", size: "Small",
    hp: 7, ac: 12, dex: 15, strength: 7, speed: 30, passivePerception: 10, darkvision: 60,
    attackBonus: 4, damage: "1d4+2", damageType: "piercing", meleeName: "Bite",
    keenSenses: ["smell"], packTactics: true, xp: 25,
    saves: { str: -2, dex: 2, con: 0, int: -4, wis: 0, cha: -3 },
    blurb: "Keen Smell and Pack Tactics. The DM adjudicates its bite’s DC 10 Constitution save against disease and the effects of infection.",
  },
  mule: {
    key: "mule", name: "Mule", creatureType: "beast", hp: 11, ac: 10, dex: 10, strength: 14,
    speed: 40, passivePerception: 10, xp: 25, attackBonus: 2, damage: "1d4+2", damageType: "bludgeoning",
    meleeName: "Hooves", sureFooted: true,
    saves: { str: 2, dex: 0, con: 1, int: -4, wis: 0, cha: -3 },
    blurb: "Sure-Footed. For carrying capacity, the DM treats the Mule as Large (Beast of Burden).",
  },
  noble: {
    key: "noble", name: "Noble", creatureType: "humanoid", hp: 9, ac: 15, dex: 12, strength: 11,
    speed: 30, passivePerception: 12, xp: 25, attackBonus: 3, damage: "1d8+1", damageType: "piercing",
    meleeName: "Rapier", parryBonus: 2,
    saves: { str: 0, dex: 1, con: 0, int: 1, wis: 2, cha: 3 },
    blurb: "Parry: as a reaction, add 2 AC against a melee attack from a visible attacker.",
  },
  stirge: {
    key: "stirge", name: "Stirge", creatureType: "beast", size: "Tiny", hp: 2, ac: 14, dex: 16, strength: 4,
    speed: 10, flySpeed: 40, passivePerception: 9, darkvision: 60, xp: 25,
    attackBonus: 5, damage: "1d4+3", damageType: "piercing", meleeName: "Blood Drain", bloodDrain: "1d4+3",
    saves: { str: -3, dex: 3, con: 0, int: -4, wis: -1, cha: -2 },
    blurb: "Fly 40 ft. Attaches on a hit, drains 1d4+3 HP on each subsequent turn, and detaches after draining 10 HP. An adjacent creature can detach it as an action.",
  },
  crab: {
    key: "crab", name: "Crab", creatureType: "beast", size: "Tiny", hp: 2, ac: 11, dex: 11, strength: 2,
    speed: 20, swimSpeed: 20, passivePerception: 9, stealth: 2, blindsight: 30, xp: 10,
    attackBonus: 0, damage: "1", damageType: "bludgeoning", meleeName: "Claw",
    saves: { str: -4, dex: 0, con: 0, int: -5, wis: -1, cha: -4 },
    blurb: "Amphibious: breathes both air and water. Swim 20 ft; blindsight 30 ft.",
  },
  frog: {
    key: "frog", name: "Frog", creatureType: "beast", size: "Tiny", hp: 1, ac: 11, dex: 13, strength: 1,
    speed: 20, swimSpeed: 20, passivePerception: 11, stealth: 3, darkvision: 30, xp: 0,
     harmless: true, standingLeap: { longFeet: 10, highFeet: 5 }, attackBonus: 0, damage: "0", damageType: "bludgeoning",
    saves: { str: -5, dex: 1, con: -1, int: -5, wis: -1, cha: -4 },
     blurb: "Amphibious with no effective attacks. Can jump 10 ft long or 5 ft high without a run-up.",
  },
  goat: {
    key: "goat", name: "Goat", creatureType: "beast", hp: 4, ac: 10, dex: 10, strength: 12,
    speed: 40, passivePerception: 10, xp: 10, attackBonus: 3, damage: "1d4+1", damageType: "bludgeoning",
    meleeName: "Ram", charge: { feet: 20, damage: "1d4", dc: 10 }, sureFooted: true,
    saves: { str: 1, dex: 0, con: 0, int: -4, wis: 0, cha: -3 },
    blurb: "Charge: after a direct 20 ft approach, a Ram hit adds 1d4 damage and forces a DC 10 Strength save against falling prone. Sure-Footed.",
  },
  homunculus: {
    key: "homunculus", name: "Homunculus", creatureType: "construct", size: "Tiny", hp: 5, ac: 13, dex: 15, strength: 4,
    speed: 20, flySpeed: 40, darkvision: 60, passivePerception: 10, xp: 10,
    attackBonus: 4, damage: "1", damageType: "piercing", meleeName: "Bite",
    venom: { dc: 10, rounds: 10, unconsciousMargin: 5, unconsciousMinutes: "1d10" },
    damageImmunities: ["poison"], conditionImmunities: ["charmed", "poisoned"],
    saves: { str: -3, dex: 2, con: 0, int: 0, wis: 0, cha: -2 },
    blurb: "Fly 40 ft. Bite requires a DC 10 Constitution save against poison and possible unconsciousness. Telepathic Bond is adjudicated by the DM.",
  },
  lemure: {
    key: "lemure", name: "Lemure", creatureType: "fiend", hp: 13, ac: 7, dex: 5, strength: 10,
    speed: 15, darkvision: 120, devilsSight: true, passivePerception: 10, xp: 10,
    attackBonus: 3, damage: "1d4", damageType: "bludgeoning", meleeName: "Fist",
    damageImmunities: ["fire", "poison"], damageResistances: ["cold"], conditionImmunities: ["charmed", "frightened", "poisoned"],
    saves: { str: 0, dex: -3, con: 0, int: -5, wis: 0, cha: -5 },
    blurb: "Devil’s Sight: magical darkness does not block its darkvision. Hellish Rejuvenation is adjudicated by the DM.",
  },
  octopus: {
    key: "octopus", name: "Octopus", creatureType: "beast", size: "Small", hp: 3, ac: 12, dex: 15, strength: 4,
    speed: 5, swimSpeed: 30, darkvision: 30, passivePerception: 12, stealth: 4, xp: 10, underwaterCamouflage: true,
    attackBonus: 4, damage: "1", damageType: "bludgeoning", meleeName: "Tentacles",
    grapple: { dc: 10, reach: 5, capacity: 1, restrains: false },
    saves: { str: -3, dex: 2, con: 0, int: -4, wis: 0, cha: -2 },
    blurb: "Tentacles grapple one creature (escape DC 10). Advantage on Stealth underwater. The DM adjudicates Ink Cloud and the 30-minute hold breath limit.",
  },
  quipper: {
    key: "quipper", name: "Quipper", creatureType: "beast", size: "Tiny", hp: 1, ac: 13, dex: 16, strength: 2,
    speed: 0, swimSpeed: 40, swimOnly: true, darkvision: 60, passivePerception: 8, xp: 10, bloodFrenzy: true,
    attackBonus: 5, damage: "1", damageType: "piercing", meleeName: "Bite",
    saves: { str: -4, dex: 3, con: -1, int: -5, wis: -2, cha: -4 },
    blurb: "Swim 40 ft, no land speed. Blood Frenzy grants advantage on melee attacks against wounded creatures.",
  },
  raven: {
    key: "raven", name: "Raven", creatureType: "beast", size: "Tiny", hp: 1, ac: 12, dex: 14, strength: 2,
    speed: 10, flySpeed: 50, passivePerception: 13, xp: 10,
    attackBonus: 4, damage: "1", damageType: "piercing", meleeName: "Beak",
    saves: { str: -4, dex: 2, con: -1, int: -4, wis: 1, cha: -2 },
    blurb: "Fly 50 ft. The DM adjudicates Mimicry (DC 10 Wisdom [Insight] to recognize the imitation).",
  },
  sea_horse: {
    key: "sea_horse", name: "Sea Horse", creatureType: "beast", size: "Tiny", hp: 1, ac: 11, dex: 12, strength: 1,
    speed: 0, swimSpeed: 20, swimOnly: true, passivePerception: 10, xp: 0,
    harmless: true, attackBonus: 0, damage: "0", damageType: "bludgeoning",
    saves: { str: -5, dex: 1, con: -1, int: -5, wis: 0, cha: -4 },
    blurb: "Swim 20 ft, no land speed and no effective attacks. Breathes only underwater.",
  },
  spider: {
    key: "spider", name: "Spider", creatureType: "beast", size: "Tiny", hp: 1, ac: 12, dex: 14, strength: 2,
    speed: 20, climbSpeed: 20, darkvision: 30, passivePerception: 12, stealth: 4, xp: 10, webWalker: true, webSense: true,
    attackBonus: 4, damage: "1", damageType: "piercing", meleeName: "Bite", poison: { dc: 9, damage: "1d4", negatedOnSave: true },
    saves: { str: -4, dex: 2, con: -1, int: -5, wis: 0, cha: -4 },
    blurb: "Climb 20 ft. Bite adds 1d4 poison damage on a failed DC 9 Constitution save. Ignores Web and senses creatures in the same webbing.",
  },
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
    meleeName: "Bite",
    knockdownDc: 11,
    xp: 50,
    blurb: "Pack Tactics. A creature hit by its bite must pass a DC 11 Strength save or fall prone.",
    packTactics: true,
    saves: { dex: 2, con: 1, wis: 1 },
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
    blurb: "Makes two melee dagger attacks and casts Hold Person, Inflict Wounds, Sacred Flame, or Shield of Faith.",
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

// The imported save modifier cannot distinguish Intelligence 4 from 5.
// These SRD profiles have Intelligence 4, a proficient save, or an older profile without the modifier.
const lowIntelligenceExceptions = new Set([
  "baboon", "dire_wolf", "giant_octopus", "giant_rat", "giant_weasel", "remorhaz", "tarrasque", "wolf",
]);

export function hasLowIntelligence(monster: Monster): boolean {
  return lowIntelligenceExceptions.has(monster.key) || (monster.saves?.int ?? 0) < -3;
}

type FamiliarShape = NonNullable<NonNullable<Combatant["summoned"]>["familiarShape"]>;
type ShapeMovement = Pick<Monster, "speed" | "flySpeed" | "climbSpeed" | "swimSpeed">;
const familiarShapeMovement: Partial<Record<string, Partial<Record<FamiliarShape, ShapeMovement>>>> = {
  imp: {
    rat: { speed: 20 },
    raven: { speed: 20, flySpeed: 60 },
    spider: { speed: 20, climbSpeed: 20 },
  },
  quasit: {
    bat: { speed: 10, flySpeed: 40 },
    centipede: { speed: 40, climbSpeed: 40 },
    toad: { speed: 40, swimSpeed: 40 },
  },
};

export function familiarShapes(profile: string | undefined): FamiliarShape[] {
  return Object.keys(familiarShapeMovement[profile ?? ""] ?? {}) as FamiliarShape[];
}

export function monsterStats(target: Pick<Combatant, "kind" | "monsterKind" | "summoned" | "wildShape">): Monster | undefined {
  if (target.wildShape?.magic) return wildShapeStats(target);
  if (target.summoned?.object) return animatedObjectStats(target.summoned.object);
  const profile = target.kind === "monster" && target.monsterKind && isMonsterKey(target.monsterKind)
    ? BESTIARY[target.monsterKind] : undefined;
  if (!profile || !target.summoned?.familiarSpirit) return profile;
  const shape = target.summoned.familiarShape;
  const movement = shape && familiarShapeMovement[profile.key]?.[shape];
  return { ...profile, creatureType: target.summoned.familiarSpirit, ...(movement && {
    flySpeed: undefined, climbSpeed: undefined, swimSpeed: undefined, ...movement, meleeName: "Bite",
  }) };
}

type FormBearer = { wildShape?: Pick<NonNullable<Combatant["wildShape"]>, "form" | "magic"> };

export function wildShapeStats(target?: FormBearer): Monster | undefined {
  const form = target?.wildShape?.form;
  return form && isMonsterKey(form) ? BESTIARY[form] : undefined;
}

export function hasWebWalker(actor: Parameters<typeof monsterStats>[0]) {
  return Boolean((wildShapeStats(actor) ?? monsterStats(actor))?.webWalker);
}

export function wildShapeAbilityModifier(target: FormBearer | undefined, ability: Ability): number | undefined {
  const form = wildShapeStats(target);
  if (!form) return;
  if (ability === "str") return abilityModifier(form.strength);
  if (ability === "dex") return abilityModifier(form.dex);
  if (ability === "con") return form.saves?.con;
  if (target?.wildShape?.magic?.spell === "polymorph" || target?.wildShape?.magic?.spell === "true_polymorph") return form.saves?.[ability] ?? 0;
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
