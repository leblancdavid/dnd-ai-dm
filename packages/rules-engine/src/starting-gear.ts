import { HEAVY_ARMOR_STRENGTH, type Character, type CharacterSupplies, type ClassName, type Equipment, type GearKey } from "@dnd/shared";

type Armor = NonNullable<Equipment["armor"]>;

const STARTING_KITS: Record<ClassName, {
  weapon: NonNullable<Equipment["weapon"]>;
  armor?: Armor;
  gear?: GearKey[];
  pack: string;
  items?: string[];
}> = {
  barbarian: { weapon: "greataxe", gear: ["handaxe", "javelin"], pack: "explorers-pack" },
  bard: { weapon: "rapier", armor: "leather_armor", gear: ["dagger"], pack: "entertainers-pack", items: ["lute"] },
  cleric: { weapon: "mace", armor: "scale_mail", gear: ["shield", "sling"], pack: "priests-pack", items: ["amulet", "sling-bullet"] },
  druid: { weapon: "scimitar", armor: "leather_armor", gear: ["quarterstaff"], pack: "explorers-pack", items: ["sprig-of-mistletoe", "herbalism-kit"] },
  fighter: { weapon: "longsword", armor: "chain_mail", gear: ["shield", "javelin"], pack: "dungeoneers-pack" },
  monk: { weapon: "shortsword", gear: ["dart"], pack: "explorers-pack" },
  paladin: { weapon: "longsword", armor: "chain_mail", gear: ["shield", "javelin"], pack: "priests-pack", items: ["emblem"] },
  ranger: { weapon: "longbow", armor: "leather_armor", gear: ["shortsword", "shortbow"], pack: "explorers-pack", items: ["quiver"] },
  rogue: { weapon: "shortsword", armor: "leather_armor", gear: ["dagger", "shortbow"], pack: "burglars-pack", items: ["thieves-tools", "quiver"] },
  sorcerer: { weapon: "dagger", gear: ["sling"], pack: "dungeoneers-pack", items: ["component-pouch", "sling-bullet"] },
  warlock: { weapon: "quarterstaff", armor: "leather_armor", gear: ["dagger"], pack: "scholars-pack", items: ["crystal"] },
  wizard: { weapon: "quarterstaff", gear: ["dagger"], pack: "scholars-pack", items: ["spellbook", "wand"] },
};

function armorOptions(className: ClassName, level: number): Armor[] {
  if (className === "fighter" || className === "paladin") {
    return level >= 11 ? ["plate", "breastplate"] : level >= 5 ? ["splint", "breastplate"] : [];
  }
  if (level < 5) return [];
  switch (className) {
    case "cleric": return level >= 11 ? ["breastplate", "half_plate_armor"] : ["breastplate"];
    case "ranger": return level >= 11 ? ["studded_leather", "breastplate", "half_plate_armor"] : ["studded_leather"];
    case "druid": return ["hide_armor"];
    case "rogue":
    case "bard":
    case "warlock": return ["studded_leather"];
    default: return [];
  }
}

export function startingSupplies(
  character: Pick<Character, "className" | "level" | "abilities" | "lineage">,
  small: boolean,
  armorClass: (armor: Armor) => number,
): CharacterSupplies {
  const { className, level, abilities, lineage } = character;
  const kit = STARTING_KITS[className];
  let weapon = kit.weapon;
  if (small && className === "barbarian") weapon = "handaxe";
  if (small && className === "ranger") weapon = "shortbow";

  const baseArmor = kit.armor === "chain_mail" && abilities.str < HEAVY_ARMOR_STRENGTH.chain_mail && lineage?.key !== "hill_dwarf"
    ? "scale_mail" : kit.armor;
  const armorOptionsForHero = [...armorOptions(className, level), baseArmor]
    .filter((armor): armor is Armor => Boolean(armor))
    .filter((armor) => lineage?.key === "hill_dwarf" ||
      abilities.str >= (HEAVY_ARMOR_STRENGTH[armor as keyof typeof HEAVY_ARMOR_STRENGTH] ?? 0));
  const armor = armorOptionsForHero.reduce<Armor | null>((best, candidate) =>
    !best || armorClass(candidate) > armorClass(best) ? candidate : best, null);
  const items = [...new Set([weapon, ...(kit.gear ?? []), ...armorOptionsForHero])];

  const inventory = [`equipment:${kit.pack}`, ...(kit.items ?? []).map((item) => `equipment:${item}`)]
    .map((item) => ({ item, quantity: item === "equipment:sling-bullet" ? 20 : 1 }));
  if (className === "ranger" || className === "rogue") inventory.push({ item: "equipment:arrow", quantity: 20 });
  if (level >= 5) inventory.push({ item: "equipment:healers-kit", quantity: 1 });
  if (level >= 11) inventory.push({ item: "magicItems:potion-of-healing-greater", quantity: 1 });
  if (level >= 17) inventory.push({ item: "magicItems:potion-of-flying", quantity: 1 });

  return {
    revision: 0, hitDiceSpent: 0, healingPotions: level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0,
    equipment: { items, weapon, armor, startingKit: true },
    inventory,
  };
}
