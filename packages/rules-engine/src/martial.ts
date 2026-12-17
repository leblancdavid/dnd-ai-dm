import type { Ability, Character, ClassName, FightingStyle } from "@dnd/shared";

export const FIGHTING_STYLES: Record<FightingStyle, { name: string; description: string }> = {
  archery: { name: "Archery", description: "+2 to attack rolls with ranged weapons." },
  defense: { name: "Defense", description: "+1 AC while wearing armor." },
  dueling: { name: "Dueling", description: "+2 damage with a one-handed melee weapon when you wield no other weapon." },
  great_weapon_fighting: { name: "Great Weapon Fighting", description: "Reroll each 1 or 2 on the base damage dice of a two-handed melee weapon once." },
  two_weapon_fighting: { name: "Two-Weapon Fighting", description: "Add your ability modifier to the damage of your bonus-action offhand attack." },
  protection: { name: "Protection", description: "While wielding a shield, use your reaction to impose disadvantage when an attacker you can see attacks someone else within 5 feet of you." },
};

const stylesByClass: Partial<Record<ClassName, readonly FightingStyle[]>> = {
  fighter: ["archery", "defense", "dueling", "great_weapon_fighting", "two_weapon_fighting", "protection"],
  paladin: ["defense", "dueling", "great_weapon_fighting", "protection"],
  ranger: ["archery", "defense", "dueling", "two_weapon_fighting"],
};
type MartialCharacter = Pick<Character, "className" | "level" | "martialTraining">;

export function isChampion(character: MartialCharacter, featureLevel = 3): boolean {
  return character.className === "fighter" && character.level >= featureLevel && character.martialTraining?.archetype === "champion";
}

export function weaponCriticalThreshold(character: MartialCharacter): number {
  return isChampion(character, 15) ? 18 : isChampion(character) ? 19 : 20;
}

export function remarkableAthleteBonus(character: MartialCharacter & Pick<Character, "proficiencyBonus">, ability: Ability): number {
  return isChampion(character, 7) && (ability === "str" || ability === "dex" || ability === "con")
    ? Math.ceil(character.proficiencyBonus / 2) : 0;
}

export function hasMartialChoices(character: MartialCharacter): boolean {
  return canChooseHuntersPrey(character) || canChooseDefensiveTactics(character) || canChooseMultiattack(character) || canChooseSuperiorDefense(character) ||
    canChooseHunter(character) || canChooseThief(character) || canChooseBerserker(character) || canChooseChampion(character) || canChooseDevotion(character) ||
    canChooseOpenHand(character) || availableFightingStyles(character).length > 0;
}

export function canChooseHunter(character: MartialCharacter): boolean {
  return character.className === "ranger" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function isHunter(character: MartialCharacter, level = 3): boolean {
  return character.className === "ranger" && character.level >= level && character.martialTraining?.archetype === "hunter";
}

export function canChooseHuntersPrey(character: MartialCharacter) {
  return isHunter(character) && !character.martialTraining?.huntersPrey;
}

export function huntersPrey(character: MartialCharacter) {
  return isHunter(character) ? character.martialTraining?.huntersPrey ?? "colossus_slayer" : undefined;
}

export function canChooseMultiattack(character: MartialCharacter) {
  return isHunter(character, 11) && !character.martialTraining?.multiattack;
}

export function canChooseDefensiveTactics(character: MartialCharacter) {
  return isHunter(character, 7) && !character.martialTraining?.defensiveTactics;
}

export function canChooseSuperiorDefense(character: MartialCharacter) {
  return isHunter(character, 15) && !character.martialTraining?.superiorDefense;
}

export function hunterTactics(character: MartialCharacter) {
  return isHunter(character, 7) ? character.martialTraining?.defensiveTactics ?? "escape_the_horde" : undefined;
}

export function hasUncannyDodge(character: MartialCharacter) {
  return (character.className === "rogue" && character.level >= 5) ||
    (isHunter(character, 15) && character.martialTraining?.superiorDefense === "uncanny_dodge");
}

export function hunterMultiattack(character: MartialCharacter) {
  return isHunter(character, 11) ? character.martialTraining?.multiattack ?? "volley" : undefined;
}

export function canChooseThief(character: MartialCharacter): boolean {
  return character.className === "rogue" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function isThief(character: MartialCharacter, level = 3): boolean {
  return character.className === "rogue" && character.level >= level && character.martialTraining?.archetype === "thief";
}

export function canChooseBerserker(character: MartialCharacter): boolean {
  return character.className === "barbarian" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function isBerserker(character: MartialCharacter, featureLevel = 3): boolean {
  return character.className === "barbarian" && character.level >= featureLevel && character.martialTraining?.archetype === "berserker";
}

export function canChooseChampion(character: MartialCharacter): boolean {
  return character.className === "fighter" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function canChooseOpenHand(character: MartialCharacter): boolean {
  return character.className === "monk" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function canChooseDevotion(character: MartialCharacter): boolean {
  return character.className === "paladin" && character.level >= 3 && !character.martialTraining?.archetype;
}

export function isDevotion(character: MartialCharacter, featureLevel = 3): boolean {
  return character.className === "paladin" && character.level >= featureLevel && character.martialTraining?.archetype === "devotion";
}

export function isOpenHand(character: MartialCharacter, featureLevel = 3): boolean {
  return character.className === "monk" && character.level >= featureLevel && character.martialTraining?.archetype === "open_hand";
}

export function fightingStyleLimit(character: MartialCharacter): number {
  if (character.className === "fighter") return isChampion(character, 10) ? 2 : 1;
  return character.level >= 2 && stylesByClass[character.className] ? 1 : 0;
}

export function allowedFightingStyles(className: ClassName): readonly FightingStyle[] {
  return stylesByClass[className] ?? [];
}

export function availableFightingStyles(character: MartialCharacter): FightingStyle[] {
  const selected = character.martialTraining?.styles ?? [];
  return selected.length < fightingStyleLimit(character)
    ? allowedFightingStyles(character.className).filter((style) => !selected.includes(style)) : [];
}

export function hasFightingStyle(character: Pick<Character, "martialTraining">, style: FightingStyle): boolean {
  return character.martialTraining?.styles.includes(style) ?? false;
}
