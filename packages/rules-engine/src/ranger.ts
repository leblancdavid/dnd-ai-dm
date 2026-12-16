import type { Character, CharacterSupplies, SkillCheck } from "@dnd/shared";

export function rangerTrainingLimit({ className, level }: Pick<Character, "className" | "level">) {
  return className !== "ranger" ? 0 : level >= 14 ? 3 : level >= 6 ? 2 : 1;
}

function enemyKeys(choice: NonNullable<CharacterSupplies["favoredEnemies"]>[number]) {
  const { enemy } = choice;
  return enemy.type === "humanoid" ? enemy.peoples.map(people => `humanoid:${people.trim().toLowerCase()}`) : [enemy.type];
}

export function validRangerTraining(hero: Pick<Character, "className" | "level" | "supplies">) {
  const enemies = hero.supplies?.favoredEnemies ?? [];
  const terrains = hero.supplies?.favoredTerrains ?? [];
  const limit = rangerTrainingLimit(hero);
  const keys = enemies.flatMap(enemyKeys);
  const languages = enemies.flatMap(({ language }) => language ? [language] : []);
  return enemies.length <= limit && terrains.length <= limit &&
    new Set(keys).size === keys.length && new Set(terrains).size === terrains.length && new Set(languages).size === languages.length;
}

export function favorsTerrain(hero: Partial<Pick<Character, "className" | "supplies">>, terrain?: SkillCheck["relatedTerrain"]) {
  return hero.className === "ranger" && terrain !== undefined && Boolean(hero.supplies?.favoredTerrains?.includes(terrain));
}

export function favorsEnemy(hero: Partial<Pick<Character, "className" | "supplies">>, subject?: SkillCheck["enemySubject"]) {
  if (hero.className !== "ranger" || !subject) return false;
  const { creature } = subject;
  const key = creature.type === "humanoid" ? `humanoid:${creature.people.trim().toLowerCase()}` : creature.type;
  return Boolean(hero.supplies?.favoredEnemies?.some(choice => enemyKeys(choice).includes(key)));
}

export function naturalExplorerTravel(hero: Character, terrain: SkillCheck["relatedTerrain"], minutes: number, alone: boolean) {
  if (hero.hp <= 0 || minutes < 60 || !favorsTerrain(hero, terrain)) return;
  return {
    ignoreDifficultTerrain: true,
    cannotBecomeLostExceptByMagic: true,
    remainsAlertWhileOccupied: true,
    mayMoveStealthilyAtNormalPace: alone,
    foragingMultiplier: 2,
    learnsTrackCountSizesAndAge: true,
  };
}
