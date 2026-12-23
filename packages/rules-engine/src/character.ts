import { SKILLS, type Ability, type Character, type ChooseMartialTrainingInput, type ClassName, type CharacterSupplies, type Combatant, type DamageType, type DragonAncestry, type Equipment, type FeatKey, type GearKey, type Lineage, type Skill, type SpellKey } from "@dnd/shared";
import { abilityModifier, parseDice, proficiencyBonus, rollDice, type Rng, defaultRng } from "./dice";
import { FEATS, featHpBonus, meetsFeatPrerequisite } from "./feats";
import { canChooseEvocationSchool, castingAbilityFor, maxSpellLevelFor, normalizePreparedSpells, prepareCapFor, selectableSpellsFor } from "./spells";
import { LINEAGES, lineageSkillChoices } from "./lineages";
import { wildShapeAbilityModifier, wildShapeStats } from "./bestiary";
import { availableFightingStyles, canChooseBerserker, canChooseChampion, canChooseDefensiveTactics, canChooseDevotion, canChooseHunter, canChooseHuntersPrey,
  canChooseMultiattack, canChooseOpenHand, canChooseSuperiorDefense, canChooseThief, hasFightingStyle } from "./martial";
import { progressionHp } from "./exhaustion";
import { canChooseLifeDomain, hasLifeDomain } from "./life-domain";
import type { CharacterStart, NewCharacterInput } from "@dnd/shared";
import { startingSupplies } from "./starting-gear";
import { characterSupplies, gearQuantity, versatileDamage, WeaponKeySchema } from "@dnd/shared";

export interface WeaponPreset {
  name: string;
  damageType: DamageType;
  /** Base damage dice without the ability modifier, e.g. "1d8". */
  damage: string;
  ability: Ability;
  finesse?: boolean;
  light?: boolean;
  heavy?: boolean;
  twoHanded?: boolean;
  reach?: number;
  closeDisadvantage?: boolean;
  ammunition?: "arrow" | "crossbow-bolt" | "sling-bullet" | "blowgun-needle";
  loading?: boolean;
  fixedDamage?: number;
  net?: boolean;
  alwaysThrown?: boolean;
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
  net: { name: "Net", damage: "1d1", fixedDamage: 0, net: true, alwaysThrown: true, damageType: "bludgeoning", ability: "dex", range: 5, longRange: 15 },
  quarterstaff: { name: "Quarterstaff (one-handed)", damage: "1d6", damageType: "bludgeoning", ability: "str" },
  rapier: { name: "Rapier", damage: "1d8", damageType: "piercing", ability: "dex", finesse: true },
  club: { name: "Club", damage: "1d4", damageType: "bludgeoning", ability: "str", light: true },
  dagger: { name: "Dagger", damage: "1d4", damageType: "piercing", ability: "dex", finesse: true, light: true },
  mace: { name: "Mace", damage: "1d6", damageType: "bludgeoning", ability: "str" },
  scimitar: { name: "Scimitar", damage: "1d6", damageType: "slashing", ability: "dex", finesse: true, light: true },
  shortsword: { name: "Shortsword", damage: "1d6", damageType: "piercing", ability: "dex", finesse: true, light: true },
  longsword: { name: "Longsword (one-handed)", damage: "1d8", damageType: "slashing", ability: "str" },
  warhammer: { name: "Warhammer (one-handed)", damage: "1d8", damageType: "bludgeoning", ability: "str" },
  greatsword: { name: "Greatsword", damage: "2d6", damageType: "slashing", ability: "str", twoHanded: true, heavy: true },
  shortbow: { name: "Shortbow", damage: "1d6", damageType: "piercing", ability: "dex", twoHanded: true, range: 80, longRange: 320, ammunition: "arrow" },
  greatclub: { name: "Greatclub", damage: "1d8", damageType: "bludgeoning", ability: "str", twoHanded: true },
  handaxe: { name: "Handaxe", damage: "1d6", damageType: "slashing", ability: "str", light: true },
  javelin: { name: "Javelin", damage: "1d6", damageType: "piercing", ability: "str" },
  light_hammer: { name: "Light Hammer", damage: "1d4", damageType: "bludgeoning", ability: "str", light: true },
  sickle: { name: "Sickle", damage: "1d4", damageType: "slashing", ability: "str", light: true },
  spear: { name: "Spear (one-handed)", damage: "1d6", damageType: "piercing", ability: "str" },
  dart: { name: "Dart", damage: "1d4", damageType: "piercing", ability: "dex", finesse: true, range: 20, longRange: 60, alwaysThrown: true },
  sling: { name: "Sling", damage: "1d4", damageType: "bludgeoning", ability: "dex", range: 30, longRange: 120, ammunition: "sling-bullet" },
  battleaxe: { name: "Battleaxe (one-handed)", damage: "1d8", damageType: "slashing", ability: "str" },
  flail: { name: "Flail", damage: "1d8", damageType: "bludgeoning", ability: "str" },
  greataxe: { name: "Greataxe", damage: "1d12", damageType: "slashing", ability: "str", twoHanded: true, heavy: true },
  maul: { name: "Maul", damage: "2d6", damageType: "bludgeoning", ability: "str", twoHanded: true, heavy: true },
  morningstar: { name: "Morningstar", damage: "1d8", damageType: "piercing", ability: "str" },
  trident: { name: "Trident (one-handed)", damage: "1d6", damageType: "piercing", ability: "str" },
  war_pick: { name: "War Pick", damage: "1d8", damageType: "piercing", ability: "str" },
  longbow: { name: "Longbow", damage: "1d8", damageType: "piercing", ability: "dex", twoHanded: true, heavy: true, range: 150, longRange: 600, ammunition: "arrow" },
  glaive: { name: "Glaive", damage: "1d10", damageType: "slashing", ability: "str", twoHanded: true, heavy: true, reach: 10 },
  halberd: { name: "Halberd", damage: "1d10", damageType: "slashing", ability: "str", twoHanded: true, heavy: true, reach: 10 },
  pike: { name: "Pike", damage: "1d10", damageType: "piercing", ability: "str", twoHanded: true, heavy: true, reach: 10 },
  whip: { name: "Whip", damage: "1d4", damageType: "slashing", ability: "dex", finesse: true, reach: 10 },
  lance: { name: "Lance", damage: "1d12", damageType: "piercing", ability: "str", twoHanded: true, reach: 10, closeDisadvantage: true },
  crossbow_light: { name: "Light Crossbow", damage: "1d8", damageType: "piercing", ability: "dex", twoHanded: true, range: 80, longRange: 320, loading: true, ammunition: "crossbow-bolt" },
  crossbow_heavy: { name: "Heavy Crossbow", damage: "1d10", damageType: "piercing", ability: "dex", twoHanded: true, heavy: true, range: 100, longRange: 400, loading: true, ammunition: "crossbow-bolt" },
  crossbow_hand: { name: "Hand Crossbow", damage: "1d6", damageType: "piercing", ability: "dex", light: true, range: 30, longRange: 120, loading: true, ammunition: "crossbow-bolt" },
  blowgun: { name: "Blowgun", damage: "1d1", fixedDamage: 1, damageType: "piercing", ability: "dex", range: 25, longRange: 100, loading: true, ammunition: "blowgun-needle" },
} satisfies Record<NonNullable<Equipment["weapon"]>, WeaponPreset>;

const MEDIUM_ARMOR_CLASSES: ClassName[] = ["fighter", "barbarian", "ranger", "cleric", "paladin", "druid"];
const LIGHT_ARMOR_CLASSES: ClassName[] = [...MEDIUM_ARMOR_CLASSES, "rogue", "bard", "warlock"];
const METAL_MEDIUM_ARMOR_CLASSES = MEDIUM_ARMOR_CLASSES.filter((name) => name !== "druid");
const ARMOR = {
  padded_armor: { name: "Padded Armor", base: 11, maxDex: Infinity, classes: LIGHT_ARMOR_CLASSES },
  leather_armor: { name: "Leather", base: 11, maxDex: Infinity, classes: LIGHT_ARMOR_CLASSES },
  studded_leather: { name: "Studded Leather", base: 12, maxDex: Infinity, classes: LIGHT_ARMOR_CLASSES },
  hide_armor: { name: "Hide", base: 12, maxDex: 2, classes: MEDIUM_ARMOR_CLASSES },
  chain_shirt: { name: "Chain Shirt", base: 13, maxDex: 2, classes: METAL_MEDIUM_ARMOR_CLASSES },
  breastplate: { name: "Breastplate", base: 14, maxDex: 2, classes: METAL_MEDIUM_ARMOR_CLASSES },
  scale_mail: { name: "Scale Mail", base: 14, maxDex: 2, classes: METAL_MEDIUM_ARMOR_CLASSES },
  half_plate_armor: { name: "Half Plate", base: 15, maxDex: 2, classes: METAL_MEDIUM_ARMOR_CLASSES },
  ring_mail: { name: "Ring Mail", base: 14, maxDex: 0, heavy: true, classes: ["fighter", "paladin"] },
  chain_mail: { name: "Chain Mail", base: 16, maxDex: 0, heavy: true, classes: ["fighter", "paladin"] },
  splint: { name: "Splint", base: 17, maxDex: 0, heavy: true, classes: ["fighter", "paladin"] },
  plate: { name: "Plate", base: 18, maxDex: 0, heavy: true, classes: ["fighter", "paladin"] },
} satisfies Record<NonNullable<Equipment["armor"]>, { name: string; base: number; maxDex: number; classes: ClassName[]; heavy?: true }>;

const MARTIAL_CLASSES: ClassName[] = ["barbarian", "fighter", "paladin", "ranger"];
const SWORD_CLASSES: ClassName[] = ["bard", "rogue"];
const SIMPLE_WEAPON_CLASSES: ClassName[] = [...MARTIAL_CLASSES, ...SWORD_CLASSES, "cleric", "monk", "warlock"];
const WEAPON_PROFICIENCIES: Partial<Record<NonNullable<Equipment["weapon"]>, ClassName[]>> = {
  net: MARTIAL_CLASSES,
  glaive: MARTIAL_CLASSES, halberd: MARTIAL_CLASSES, pike: MARTIAL_CLASSES, whip: MARTIAL_CLASSES,
  lance: MARTIAL_CLASSES, blowgun: MARTIAL_CLASSES, crossbow_heavy: MARTIAL_CLASSES,
  crossbow_hand: [...MARTIAL_CLASSES, ...SWORD_CLASSES],
  crossbow_light: [...SIMPLE_WEAPON_CLASSES, "sorcerer", "wizard"],
  rapier: [...MARTIAL_CLASSES, ...SWORD_CLASSES],
  scimitar: [...MARTIAL_CLASSES, "druid"],
  shortsword: [...MARTIAL_CLASSES, ...SWORD_CLASSES, "monk"],
  longsword: [...MARTIAL_CLASSES, ...SWORD_CLASSES],
  warhammer: MARTIAL_CLASSES,
  greatsword: MARTIAL_CLASSES,
  battleaxe: MARTIAL_CLASSES,
  flail: MARTIAL_CLASSES,
  greataxe: MARTIAL_CLASSES,
  maul: MARTIAL_CLASSES,
  morningstar: MARTIAL_CLASSES,
  trident: MARTIAL_CLASSES,
  war_pick: MARTIAL_CLASSES,
  longbow: MARTIAL_CLASSES,
  greatclub: SIMPLE_WEAPON_CLASSES,
  handaxe: SIMPLE_WEAPON_CLASSES,
  javelin: [...SIMPLE_WEAPON_CLASSES, "druid"],
  light_hammer: SIMPLE_WEAPON_CLASSES,
  sickle: [...SIMPLE_WEAPON_CLASSES, "druid"],
  spear: [...SIMPLE_WEAPON_CLASSES, "druid"],
  dart: [...SIMPLE_WEAPON_CLASSES, "druid", "wizard"],
  sling: [...SIMPLE_WEAPON_CLASSES, "druid", "wizard"],
  shortbow: [...MARTIAL_CLASSES, "bard", "cleric", "monk", "rogue", "warlock"],
  club: ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "warlock"],
  mace: ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "warlock"],
};

export function isGearWeapon(item: GearKey): item is NonNullable<Equipment["weapon"]> {
  return item in WEAPONS;
}

export function isLightMeleeWeapon(item: GearKey): item is NonNullable<Equipment["weapon"]> {
  if (!isGearWeapon(item)) return false;
  const weapon: WeaponPreset = WEAPONS[item];
  return Boolean(weapon.light && !weapon.range && !weapon.twoHanded);
}

export function canDualWield(character: Pick<Character, "className" | "lineage" | "supplies">): boolean {
  const equipment = character.supplies?.equipment;
  if (!equipment?.offhand || equipment.shield || !isLightMeleeWeapon(equipment.offhand)) return false;
  const main = weaponForEquipment(character, equipment.weapon);
  return Boolean(main.light && !main.range && (main !== WEAPONS[equipment.offhand] || gearQuantity(equipment, equipment.offhand) >= 2));
}

export function gearName(item: GearKey): string {
  if (item === "shield") return "Shield";
  return isGearWeapon(item) ? WEAPONS[item].name : ARMOR[item].name;
}

export function canEquipArmor(wearer: ClassName | Pick<Character, "className" | "level" | "divineDomain">, armor: NonNullable<Equipment["armor"]>): boolean {
  const className = typeof wearer === "string" ? wearer : wearer.className;
  const classes: ClassName[] = ARMOR[armor].classes;
  return classes.includes(className) || (typeof wearer !== "string" && "heavy" in ARMOR[armor] && hasLifeDomain(wearer));
}

export function canEquipShield(className: ClassName): boolean {
  return MEDIUM_ARMOR_CLASSES.includes(className);
}

export function mageArmorClass(hero: Character | undefined, actor?: Pick<Combatant, "wildShape">) {
  const gear = hero?.supplies?.equipment;
  if (!hero || actor?.wildShape || hero.supplies?.permanentForm || gear?.armor || (!gear?.startingKit && CLASS_PRESETS[hero.className].armor.base > 10)) return;
  return 13 + abilityModifier(hero.abilities.dex) + (gear?.shield ? 2 : 0);
}

export function weaponForEquipment(character: Pick<Character, "className" | "lineage" | "supplies">, equipped?: Equipment["weapon"]): WeaponPreset {
  if (equipped === null && character.supplies?.equipment?.startingKit) {
    return { name: "Unarmed Strike", damage: "1d1", fixedDamage: 1, damageType: "bludgeoning", ability: "str" };
  }
  return equipped ? WEAPONS[equipped] : startingWeapon(character);
}

export function shillelaghWeapon(character: Pick<Character, "className" | "supplies" | "lineage">): "club" | "quarterstaff" | undefined {
  const weapon = weaponForEquipment(character, character.supplies?.equipment?.weapon);
  return weapon === WEAPONS.club ? "club" : weapon === WEAPONS.quarterstaff ? "quarterstaff" : undefined;
}

export function canUseMartialArts(character: Pick<Character, "className" | "supplies">): boolean {
  const equipment = character.supplies?.equipment;
  const monkWeapons = ["quarterstaff", "club", "dagger", "mace", "shortsword", "handaxe", "javelin", "light_hammer", "sickle", "spear"];
  return character.className === "monk" && !equipment?.armor && !equipment?.shield &&
    (!equipment?.weapon || monkWeapons.includes(equipment.weapon)) && (!equipment?.offhand || monkWeapons.includes(equipment.offhand));
}

type WeaponActor = Pick<Combatant, "shillelagh" | "sacredWeapon" | "wildShape" | "spellConditions" |
  "antimagicSuppressed" | "thrownMain" | "thrownOffhand" | "pactWeapon" | "pactWeaponTwoHanded">;

export function hasPactBlade(hero: Pick<Character, "className" | "level" | "supplies">) {
  return hero.className === "warlock" && hero.level >= 3 && Boolean(hero.supplies?.pactBlade);
}

/** A lance can be held with a shield, but needs a mount to attack in that grip. */
export function weaponFitsShield(character: Pick<Character, "className" | "lineage" | "supplies">, equipped?: Equipment["weapon"]) {
  return equipped === "lance" || !weaponForEquipment(character, equipped).twoHanded;
}

export function boundPactRelic(hero: Pick<Character, "supplies">) {
  return hero.supplies?.pactRelics?.find(relic => relic.id === hero.supplies?.pactBondId);
}

export function pactWeaponOptions(hero: Pick<Character, "className" | "level" | "supplies">) {
  const gear = hero.supplies?.equipment;
  if (!hasPactBlade(hero) || gear?.weapon !== null || gear.offhand) return [];
   const relic = boundPactRelic(hero);
   if (relic) return gear.shield && relic.weapon !== "lance" && (WEAPONS[relic.weapon] as WeaponPreset).twoHanded ? [] : [relic.weapon];
   return WeaponKeySchema.options.filter(key => {
    const weapon: WeaponPreset = WEAPONS[key];
    return !weapon.range && (!gear.shield || key === "lance" || !weapon.twoHanded);
  });
}

type WeaponKey = (typeof WeaponKeySchema.options)[number];
const thrownPactWeapons: ReadonlySet<WeaponKey> =
  new Set(["dagger", "handaxe", "javelin", "light_hammer", "spear", "trident"]);

export function isThrowablePactWeapon(key: WeaponKey) {
  return thrownPactWeapons.has(key);
}

/** A matching offhand copy stays reserved. Ordinary thrown gear is gathered when the encounter ends. */
export function throwableWeapon(character: Pick<Character, "supplies">, actor?: WeaponActor, offhand = false) {
  const gear = character.supplies?.equipment;
  const pact = !offhand && actor?.pactWeapon;
  const key = pact || (offhand ? gear?.offhand : gear?.weapon);
  if (!gear || !key || actor?.wildShape || (pact && actor?.antimagicSuppressed) ||
      (!isThrowablePactWeapon(key) && key !== "dart" && key !== "net")) return;
  const remaining = pact ? 1 : offhand ? Number(!actor?.thrownOffhand)
    : gearQuantity(gear, key) - Number(key === gear.offhand) - (actor?.thrownMain ?? 0);
  return { key, remaining, pact: Boolean(pact), automatic: "alwaysThrown" in WEAPONS[key], range: key === "net" ? 5 : key === "javelin" ? 30 : 20,
    longRange: key === "net" ? 15 : key === "javelin" ? 120 : 60 };
}

export function returnedMissile(hero: Character, projectile: {
  name: string; damageType: DamageType; weaponDie?: number;
}): ReturnType<typeof characterWeapon> {
  const martial = canUseMartialArts(hero);
  const die = martial ? martialArtsDie(hero.level) : 4;
  const sides = Math.max(die, projectile.weaponDie ?? (/^(Spear|Javelin)$/.test(projectile.name) ? 6 : 0));
  const modifier = abilityModifier(hero.abilities.dex);
  const name = /crossbow/i.test(projectile.name) ? "bolt" : /bow/i.test(projectile.name) ? "arrow"
    : projectile.name === "Sling" ? "sling bullet" : projectile.name.toLowerCase();
  return { name: `Caught ${name}`, damageType: projectile.damageType, damage: `1d${sides}`,
    range: 20, longRange: 60, ability: "dex", modifier, magical: false, heavyDisadvantage: false, rerollWeaponDice: false,
    attackBonus: modifier + hero.proficiencyBonus - (hero.supplies?.resurrectionPenalty ?? 0) };
}

const ammunitionNames = {
  arrow: "Arrow", "crossbow-bolt": "Bolt", "sling-bullet": "Sling bullet", "blowgun-needle": "Needle",
} satisfies Record<NonNullable<WeaponPreset["ammunition"]>, string>;

export function heroAmmunitionProjectile(hero: Character, actor: Combatant) {
  const weapon = characterWeapon(hero, actor);
  const ammunition = weapon.ammunition;
  return ammunition && { name: ammunitionNames[ammunition], damageType: weapon.damageType, ammunition };
}

export function heroThrownProjectile(hero: Character, actor: Combatant, offhand?: boolean) {
  const projectile = throwableWeapon(hero, actor, offhand);
  if (!projectile || projectile.pact || projectile.key === "net") return;
  const weapon: WeaponPreset = WEAPONS[projectile.key];
  return { name: weapon.name.replace(" (one-handed)", ""), damageType: weapon.damageType, weaponDie: parseDice(weapon.damage)?.sides };
}

function martialArtsDie(level: number) {
  return level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4;
}

export function wildShapeAttack(actor: Parameters<typeof wildShapeStats>[0], choice?: import("@dnd/shared").NaturalAttack) {
  const beast = wildShapeStats(actor);
  if (choice === "swallow") return beast?.swallow ? { ...beast, meleeName: "Swallow" } : undefined;
  return choice === "ranged" ? beast?.rangedAttack : choice === undefined ? beast : beast?.alternateMelee?.[choice];
}

export function characterWeapon(
  character: Pick<Character, "className" | "level" | "abilities" | "supplies" | "proficiencyBonus" | "lineage" | "martialTraining">,
  actor?: WeaponActor,
  unarmed = false,
  offhand = false,
  thrown = false,
  pounce = false,
  naturalAttack?: import("@dnd/shared").NaturalAttack,
  mounted = false,
) {
  const beast = wildShapeStats(actor ?? { wildShape: character.supplies?.carriedWildShape });
  const form = wildShapeAttack(actor ?? { wildShape: character.supplies?.carriedWildShape },
    pounce && beast?.pounce ? 0 : naturalAttack);
  const harmless = !pounce && beast?.harmless;
  const naturalDamage = form && (harmless || form.damage === "1" ?
    { count: 1, sides: 1, modifier: 0 } : parseDice(form.damage));
  if (form && naturalDamage) {
    const weapon: WeaponPreset = {
      name: harmless ? "No effective attack" : ("name" in form && "range" in form) ? form.name : form.meleeName ?? "Natural Attack",
      damage: `${naturalDamage.count}d${naturalDamage.sides}`,
      damageType: form.damageType, ability: "str",
      ...("range" in form ? { range: form.range, longRange: form.longRange } : { reach: form.meleeReach }),
      ...(harmless ? { fixedDamage: 0 } : form.damage === "1" ? { fixedDamage: 1 } : {}),
    };
    return { ...weapon, modifier: naturalDamage.modifier, attackBonus: form.attackBonus - (character.supplies?.resurrectionPenalty ?? 0),
      magical: false, heavyDisadvantage: false, rerollWeaponDice: false };
  }
  const equipment = character.supplies?.equipment;
  const conjured = actor ? actor.pactWeapon : equipment && character.supplies?.conjuredPactWeapon?.weapon;
  const pactWeapon = !offhand && !actor?.antimagicSuppressed ? conjured : undefined;
  const equipped = pactWeapon ?? (offhand ? equipment?.offhand : equipment?.weapon);
  const projectile = throwableWeapon(character, actor, offhand);
  if ((!thrown && projectile && projectile.remaining <= 0) ||
      ((equipment?.startingKit || (equipment?.weapon === null && hasPactBlade(character))) && !equipped)) unarmed = true;
  const martialArts = canUseMartialArts(character);
  const martialArtsSides = martialArtsDie(character.level);
  const twoHandedGrip = pactWeapon ? (actor ? actor.pactWeaponTwoHanded : character.supplies?.conjuredPactWeapon?.twoHanded) : equipment?.twoHandedGrip;
  const versatile = !unarmed && !offhand && !thrown && twoHandedGrip && versatileDamage(equipped);
   const relic = pactWeapon && boundPactRelic(character);
   const preset = weaponForEquipment(character, equipped);
   const baseWeapon = relic || (equipped === "lance" && mounted)
     ? { ...preset, ...(relic && { name: relic.name }), ...(equipped === "lance" && mounted && { twoHanded: false }) } : preset;
  const weapon: WeaponPreset = unarmed
    ? { name: "Unarmed Strike", damage: `1d${martialArts ? martialArtsSides : 1}`, damageType: "bludgeoning", ability: "str",
      ...(!martialArts && { fixedDamage: 1 }) }
    : versatile ? { ...baseWeapon, damage: versatile, twoHanded: true,
      name: baseWeapon.name.replace("(one-handed)", "(two-handed)") } : baseWeapon;
  const { className, abilities, lineage } = character;
  const proficiency = equipped ? WEAPON_PROFICIENCIES[equipped] : undefined;
  const ancestryProficient = equipped && (
    (lineage?.key === "high_elf" && ["longsword", "shortsword", "shortbow", "longbow"].includes(equipped)) ||
    (lineage?.key === "hill_dwarf" && ["battleaxe", "handaxe", "light_hammer", "warhammer"].includes(equipped))
  );
  const isProficient = unarmed || Boolean(pactWeapon) || !proficiency || proficiency.includes(className) || ancestryProficient;
  const baseAbility = weapon.finesse || martialArts ? (abilities.str > abilities.dex ? "str" : "dex") : weapon.ability;
  const shillelagh = !unarmed && !offhand && !actor?.antimagicSuppressed &&
    Boolean(actor?.shillelagh && actor.shillelagh.weapon === shillelaghWeapon(character));
  const weaponBonus = unarmed || offhand || actor?.antimagicSuppressed ? 0 :
     Math.max(relic ? relic.bonus : 0, ...(actor?.spellConditions ?? []).map(({ weaponBonus }) => weaponBonus ?? 0));
  const sacredBonus = !unarmed && !actor?.antimagicSuppressed && actor?.sacredWeapon?.offhand === offhand
    ? Math.max(1, abilityModifier(abilities.cha)) : 0;
  const magical = (!unarmed && Boolean(pactWeapon)) || shillelagh || weaponBonus > 0 || sacredBonus > 0 ||
    (unarmed && character.className === "monk" && character.level >= 6);
  const castingAbility = shillelagh ? castingAbilityFor(className) : null;
  const ability = castingAbility && abilities[castingAbility] >= abilities[baseAbility] ? castingAbility : baseAbility;
  const abilityBonus = abilityModifier(character.abilities[ability]);
  const offhandPenalty = offhand && !hasFightingStyle(character, "two_weapon_fighting") ? Math.max(0, abilityBonus) : 0;
  const dueling = !unarmed && !offhand && !equipment?.offhand && !weapon.range && !weapon.twoHanded && hasFightingStyle(character, "dueling");
  const archery = Boolean(weapon.range) && hasFightingStyle(character, "archery");
  const rerollWeaponDice = equipped !== "lance" && Boolean(weapon.twoHanded && !weapon.range) && hasFightingStyle(character, "great_weapon_fighting");
  const modifier = abilityBonus + weaponBonus - offhandPenalty + (dueling ? 2 : 0);
  const heavyDisadvantage = Boolean(weapon.heavy && lineage && LINEAGES[lineage.key].size === "Small");
  const baseDamage = shillelagh ? "1d8" : weapon.damage;
  const damage = martialArts && (parseDice(baseDamage)?.sides ?? 0) < martialArtsSides ? `1d${martialArtsSides}` : baseDamage;
  return { ...weapon, damage, magical, ability, modifier, heavyDisadvantage, rerollWeaponDice,
     ...(thrown && projectile && { range: projectile.range, longRange: projectile.longRange, name: `Thrown ${weapon.name}` }),
     attackBonus: abilityBonus + weaponBonus + sacredBonus + (archery ? 2 : 0) + (isProficient ? character.proficiencyBonus : 0) -
       (character.supplies?.resurrectionPenalty ?? 0) };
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
  martialTraining?: Character["martialTraining"];
  divineDomain?: Character["divineDomain"];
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
  draconicBloodline?: DragonAncestry,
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
      (preset.key === "sorcerer" && draconicBloodline ? safeLevel : 0) +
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
  supplies?: Character["supplies"];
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
  const health = progressionHp(character, maxHpFor(
    preset,
    character.abilities,
    targetLevel,
    character.feats ?? [],
    character.lineage,
    character.supplies?.draconicBloodline,
  ));
  const { maxHp } = health;
  const gained = Math.max(0, maxHp - character.maxHp);
  const next = {
    ...character,
    level: targetLevel,
    proficiencyBonus: proficiencyBonus(targetLevel),
    ...health,
    hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
  };
  if (character.className === "warlock" && character.slotsUsed?.some((used) => used > 0)) {
    const oldRank = maxSpellLevelFor("warlock", character.level);
    const newRank = maxSpellLevelFor("warlock", targetLevel);
    next.slotsUsed = Array.from({ length: newRank }, (_, index) =>
      index + 1 === newRank ? character.slotsUsed?.[oldRank - 1] ?? 0 : 0);
  }
  return {
    character: grantPrimalChampion(normalizePreparedSpells(next)),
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
  defense = false,
): number {
  const dexMod = abilityModifier(abilities.dex);
  const shieldBonus = shield ? 2 : 0;
  if (equipped) {
    const armor = ARMOR[equipped];
    return armor.base + ("heavy" in armor ? 0 : Math.min(dexMod, armor.maxDex)) + shieldBonus + Number(defense);
  }
  const armor = lineage && preset.key === "cleric"
    ? { base: 14, addDex: true, maxDex: 2 }
    : preset.armor;
  return (
    armor.base + shieldBonus + Number(defense && armor.base > 10) +
    (armor.addDex ? Math.min(dexMod, armor.maxDex ?? Infinity) : 0) +
    (armor.addCon ? abilityModifier(abilities.con) : 0) +
    (armor.addWis ? abilityModifier(abilities.wis) : 0)
  );
}

export function characterArmorClass(character: Pick<Character, "className" | "abilities" | "lineage" | "supplies" | "martialTraining">): number {
  const preset = CLASS_PRESETS[character.className];
  const { abilities, lineage } = character;
  const equipment = character.supplies?.equipment;
  if (character.className === "sorcerer" && character.supplies?.draconicBloodline && !equipment?.armor) {
    return 13 + abilityModifier(abilities.dex) + (equipment?.shield ? 2 : 0);
  }
  if (equipment?.startingKit && !equipment.armor && !preset.armor.addCon && !preset.armor.addWis) {
    return 10 + abilityModifier(abilities.dex) + (equipment.shield ? 2 : 0);
  }
  return armorClassFor(preset, abilities, equipment?.armor, lineage, equipment?.shield, hasFightingStyle(character, "defense"));
}

export function chooseMartialTraining<T extends CharacterDraft>(character: T, input: ChooseMartialTrainingInput) {
  const training = character.martialTraining ?? { styles: [] };
  if (input.kind === "huntersPrey") {
    if (!canChooseHuntersPrey(character)) return { ok: false as const, error: "Choose Hunter’s Prey once, from Hunter level 3." };
    return { ok: true as const, character: { ...character, martialTraining: { ...training, huntersPrey: input.huntersPrey } } };
  }
  if (input.kind === "defensiveTactics") {
    if (!canChooseDefensiveTactics(character)) return { ok: false as const, error: "Choose Defensive Tactics once, from Hunter level 7." };
    return { ok: true as const, character: { ...character, martialTraining: { ...training, defensiveTactics: input.defensiveTactics } } };
  }
  if (input.kind === "superiorDefense") {
    if (!canChooseSuperiorDefense(character)) return { ok: false as const, error: "Choose Superior Hunter’s Defense once, from Hunter level 15." };
    return { ok: true as const, character: { ...character, martialTraining: { ...training, superiorDefense: input.superiorDefense } } };
  }
  if (input.kind === "multiattack") {
    if (!canChooseMultiattack(character)) return { ok: false as const, error: "Choose Hunter Multiattack once, from level 11." };
    return { ok: true as const, character: { ...character, martialTraining: { ...training, multiattack: input.multiattack } } };
  }
  if (input.kind === "archetype") {
    const eligible = { champion: canChooseChampion, open_hand: canChooseOpenHand, devotion: canChooseDevotion, berserker: canChooseBerserker, thief: canChooseThief, hunter: canChooseHunter };
    if (!eligible[input.archetype](character)) {
      return { ok: false as const, error: "Choose a martial path for your class once, from level 3." };
    }
    const trained = { ...character, martialTraining: { ...training, archetype: input.archetype } };
    return { ok: true as const, character: input.archetype === "devotion" ? normalizePreparedSpells(trained) : trained };
  }
  if (!availableFightingStyles(character).includes(input.style)) {
    return { ok: false as const, error: "Choose an available fighting style you do not already know." };
  }
  const trained = { ...character, martialTraining: { ...training, styles: [...training.styles, input.style] } };
  return { ok: true as const, character: { ...trained, ac: input.style === "defense" ? characterArmorClass(trained) : character.ac } };
}

// Creation only: never refill a deliberately short list on level-up or reload.
const starterPriorities: Partial<Record<ClassName, SpellKey[]>> = {
  bard: ["healing_word", "hypnotic_pattern", "shatter", "faerie_fire", "thunderwave", "invisibility", "sleep", "dispel_magic", "enhance_ability"],
  cleric: ["healing_word", "spirit_guardians", "spiritual_weapon", "guiding_bolt", "bless", "cure_wounds", "aid", "shield_of_faith", "revivify", "command", "hold_person", "dispel_magic", "sanctuary"],
  druid: ["healing_word", "call_lightning", "moonbeam", "entangle", "cure_wounds", "pass_without_trace", "thunderwave", "faerie_fire", "dispel_magic", "goodberry"],
  paladin: ["bless", "cure_wounds", "aid", "shield_of_faith", "command", "divine_favor"],
  ranger: ["hunters_mark", "cure_wounds", "pass_without_trace", "fog_cloud"],
  sorcerer: ["magic_missile", "fireball", "shield", "shatter", "misty_step", "counterspell", "burning_hands"],
  warlock: ["shatter", "counterspell", "misty_step", "hellish_rebuke", "protection_from_evil_and_good", "fly", "invisibility"],
  wizard: ["magic_missile", "fireball", "shield", "web", "mage_armor", "misty_step", "counterspell", "thunderwave", "detect_magic", "sleep", "shatter"],
};

function withStarterSpells(draft: CharacterDraft): CharacterDraft {
  const priorities = starterPriorities[draft.className];
  if (!priorities || draft.level > 5 || (draft.level < 3 && draft.className !== "ranger")) {
    return normalizePreparedSpells(draft);
  }
  const options = selectableSpellsFor(draft).map(spell => spell.key);
  const ranked = new Set([...priorities.filter(key => options.includes(key)), ...options]);
  return { ...draft, preparedSpells: [...ranked].slice(0, prepareCapFor(draft)) };
}

export function characterStartError(input: CharacterStart) {
  if (input.abilityMethod === "point-buy" && (!input.abilities || pointBuyCost(input.abilities) > POINT_BUY_BUDGET))
    return "Point buy requires base ability scores of 8–15 within a budget of 27 points.";
  if (input.lineage && input.abilities && Object.values(input.abilities).some(score => score < 3 || score > 18))
    return "Base ability scores must be between 3 and 18.";
  if (input.classSkills) {
    const options = classSkillOptions(input.className, input.lineage);
    const { count } = CLASS_SKILL_CHOICES[input.className];
    if (input.classSkills.length !== count || new Set(input.classSkills).size !== count ||
        input.classSkills.some(skill => !options.includes(skill)))
      return `Choose ${count} different eligible class skills.`;
  }
}

/** Build from creation inputs, never from the previous run's modified sheet. */
export function restartCampaignCharacter(hero: Character, level: number, start?: CharacterStart): Character {
  const {id, campaignId, playerId, createdAt, name, ancestry, gender, profile, backstory, notes, className} = hero;
  const draft = createCharacterDraft({lineage:hero.lineage, ...start, name, ancestry, className, level, backstory});
  // Late joiners may have selected features above the opening level.
  // Replay each choice in creation order, keeping only eligible training.
  let fresh = draft;
  if (start) for (const key of ["startingDraconicBloodline","startingPath","startingHuntersPrey",
    "startingDefensiveTactics","startingMultiattack","startingSuperiorDefense","startingStyle"] as const) {
    if (!start[key]) continue;
    const trained = startingTraining(fresh, {[key]:start[key]});
    if (trained.ok) fresh = trained.character;
  }
  const supplies = characterSupplies(fresh);
  return {
    ...fresh, id, campaignId, playerId, createdAt, gender, profile, notes,
    supplies: {...supplies, revision: characterSupplies(hero).revision + 1},
  };
}

export function chooseDraconicBloodline<T extends CharacterDraft>(character: T, dragon: DragonAncestry) {
  const supplies = characterSupplies(character);
  if (character.className !== "sorcerer" || supplies.draconicBloodline) {
    return { ok: false as const, error: "Choose a Draconic Bloodline once as a sorcerer." };
  }
  const trained = { ...character, supplies: { ...supplies, draconicBloodline: dragon, revision: supplies.revision + 1 } };
  const normal = character.maxHp + (supplies.exhaustionHpLoss ?? 0) - (supplies.heroesFeast?.extraHp ?? 0);
  const health = progressionHp(trained, normal + character.level);
  const hp = character.hp > 0 ? character.hp + health.maxHp - character.maxHp : 0;
  return { ok: true as const, character: { ...trained, ...health, hp, ac: characterArmorClass(trained) } };
}

export function startingTraining(draft: CharacterDraft, input: Pick<NewCharacterInput,
  "startingPath" | "startingStyle" | "startingHuntersPrey" | "startingMultiattack" | "startingDefensiveTactics" | "startingSuperiorDefense" | "startingDraconicBloodline">) {
  const { startingPath, startingStyle, startingHuntersPrey, startingMultiattack, startingDefensiveTactics, startingSuperiorDefense, startingDraconicBloodline } = input;
  if (startingDraconicBloodline) {
    const result = chooseDraconicBloodline(draft, startingDraconicBloodline);
    if (!result.ok) return result;
    draft = result.character;
  }
  if (startingPath === "evocation") {
    if (!canChooseEvocationSchool(draft)) return { ok: false as const, error: "Only wizards of level 2 or higher can choose the School of Evocation." };
    draft = { ...draft, supplies: { ...characterSupplies(draft), evocationSchool: true } };
  } else if (startingPath === "life") {
    if (!canChooseLifeDomain(draft)) return { ok: false as const, error: "Only clerics can choose the Life Domain." };
    draft = withStarterSpells({ ...draft, divineDomain: startingPath });
  } else if (startingPath) {
    const result = chooseMartialTraining(draft, { kind: "archetype", archetype: startingPath });
    if (!result.ok) return result;
    draft = startingPath === "devotion" ? withStarterSpells(result.character) : result.character;
  }
  if (startingHuntersPrey) {
    const result = chooseMartialTraining(draft, { kind: "huntersPrey", huntersPrey: startingHuntersPrey });
    if (!result.ok) return result;
    draft = result.character;
  }
  if (startingDefensiveTactics) {
    const result = chooseMartialTraining(draft, { kind: "defensiveTactics", defensiveTactics: startingDefensiveTactics });
    if (!result.ok) return result;
    draft = result.character;
  }
  if (startingMultiattack) {
    const result = chooseMartialTraining(draft, { kind: "multiattack", multiattack: startingMultiattack });
    if (!result.ok) return result;
    draft = result.character;
  }
  if (startingSuperiorDefense) {
    const result = chooseMartialTraining(draft, { kind: "superiorDefense", superiorDefense: startingSuperiorDefense });
    if (!result.ok) return result;
    draft = result.character;
  }
  if (startingStyle) return chooseMartialTraining(draft, { kind: "style", style: startingStyle });
  return { ok: true as const, character: draft };
}

export function createCharacterDraft(input: {
  name: string;
  startingLoadout?: string;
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

  const supplies = startingSupplies(draft, Boolean(lineage && LINEAGES[lineage.key].size === "Small"),
    (armor) => armorClassFor(preset, draft.abilities, armor, lineage), input.startingLoadout);
  const equipped = { ...draft, supplies };
  // Pick starting spells after improvements have set the final casting ability.
  return grantPrimalChampion(withStarterSpells({ ...equipped, ac: characterArmorClass(equipped), preparedSpells: [] }));
}

/** The fields a saving throw needs from a character sheet. */
export interface SaveProficient {
  className: ClassName;
  level?: number;
  abilities: Record<Ability, number>;
  proficiencyBonus: number;
  supplies?: Character["supplies"];
}

export function hasSavingThrowProficiency(character: Pick<SaveProficient, "className" | "level">, ability: Ability): boolean {
  return CLASS_PRESETS[character.className].saveProficiencies.includes(ability) ||
    (character.className === "monk" && (character.level ?? 1) >= 14) ||
    (ability === "wis" && character.className === "rogue" && (character.level ?? 1) >= 15);
}

/** d20 modifier for an ability save, including class proficiency. */
export function battlefieldSaves(character: Character, actor?: Combatant) {
  return {
    dex: savingThrowModifier(character, "dex", actor),
    con: savingThrowModifier(character, "con", actor),
    wis: savingThrowModifier(character, "wis", actor),
  };
}

export function savingThrowModifier(
  character: SaveProficient,
  ability: Ability,
  actor?: Pick<Combatant, "spellConditions"> & Parameters<typeof wildShapeAbilityModifier>[0],
): number {
  const feebleminded = (ability === "int" || ability === "cha") && actor?.spellConditions?.some(({ spell }) => spell === "feeblemind");
  return (
    (feebleminded ? -5 : wildShapeAbilityModifier(actor, ability) ?? abilityModifier(character.abilities[ability])) +
    (hasSavingThrowProficiency(character, ability) ? character.proficiencyBonus : 0) -
    (character.supplies?.resurrectionPenalty ?? 0)
  );
}

/* ------------------------------------------------------------------ */
/* Ability Score Improvements                                           */
/* ------------------------------------------------------------------ */

/** Normal ASI cap, before Primal Champion. */
export const ABILITY_SCORE_MAX = 20;

export function abilityScoreCap(hero: Pick<Character, "className" | "level" | "supplies">, ability: Ability) {
  return hero.className === "barbarian" && hero.level === 20 && hero.supplies?.primalChampion &&
    (ability === "str" || ability === "con") ? 24 : ABILITY_SCORE_MAX;
}

/** Apply once, including to sheets created before the capstone was tracked. */
export function grantPrimalChampion<T extends LevelableCharacter>(hero: T): T {
  if (hero.className !== "barbarian" || hero.level !== 20 || hero.supplies?.primalChampion) return hero;
  const abilities = { ...hero.abilities };
  for (const key of ["str", "con"] as const) {
    abilities[key] = Math.max(abilities[key], Math.min(24, abilities[key] + 4));
  }
  // Preserve wounds and any existing maximum HP modifiers.
  const normal = hero.maxHp + (hero.supplies?.exhaustionHpLoss ?? 0) - (hero.supplies?.heroesFeast?.extraHp ?? 0);
  const health = progressionHp(hero, normal + hero.level * (abilityModifier(abilities.con) - abilityModifier(hero.abilities.con)));
  const supplies = health.supplies ?? characterSupplies(hero);
  return { ...hero, abilities, maxHp: health.maxHp, hp: hero.hp ? hero.hp + health.maxHp - hero.maxHp : 0,
    ac: characterArmorClass({ ...hero, abilities }),
    supplies: { ...supplies, primalChampion: true, revision: supplies.revision + 1 } };
}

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
  martialTraining?: Character["martialTraining"];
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
 * to two different abilities, subject to their caps. CON raises max/current HP and DEX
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
    const cap = abilityScoreCap(character, choice.ability);
    if (next > cap) {
      return {
        ok: false,
        error: `${choice.ability.toUpperCase()} cannot be raised above ${cap}.`,
      };
    }
    abilities[choice.ability] = next;
  }

  const preset = CLASS_PRESETS[character.className];
  const health = progressionHp(character, maxHpFor(preset, abilities, character.level, character.feats ?? [], character.lineage,
    character.supplies?.draconicBloodline));
  const { maxHp } = health;
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: normalizePreparedSpells({
      ...character,
      abilities,
      ...health,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: characterArmorClass({ ...character, abilities }),
      asiTaken: character.asiTaken + 1,
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Feats                                                                */
/* ------------------------------------------------------------------ */

/** The fields a feat needs to read and rewrite on a character. */
export interface FeatTaker extends AsiState {
  martialTraining?: Character["martialTraining"];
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
  if (!meetsFeatPrerequisite(character, featKey)) {
    return { ok: false, error: `${feat.name} requires ${feat.prerequisite!.ability.toUpperCase()} ${feat.prerequisite!.minimum}.` };
  }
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
  const health = progressionHp(character, maxHpFor(preset, character.abilities, character.level, feats, character.lineage,
    character.supplies?.draconicBloodline));
  const { maxHp } = health;
  const gained = Math.max(0, maxHp - character.maxHp);

  return {
    ok: true,
    character: {
      ...character,
      feats,
      skills,
      ...health,
      hp: character.hp === 0 ? 0 : Math.min(maxHp, character.hp + gained),
      ac: characterArmorClass(character),
      asiTaken: character.asiTaken + 1,
    },
  };
}
