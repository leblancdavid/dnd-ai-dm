import { COMMON_HEALING_POTION_ID, SpellKeySchema, TRACKED_ITEMS, gearKeyForReference, usableInventoryItem } from "@dnd/shared";
import { MONSTER_KEYS } from "@dnd/rules-engine";
import counts from "./reference-data/counts.json";

export type WikiCategory = keyof typeof counts;
export interface WikiEntry {
  id: string;
  name: string;
  subtitle: string;
  facts: string[];
  text: string[];
  facets: Record<string, string[]>;
  features?: { id: string; name: string; level: number; text: string[] }[];
}

interface Facet {
  key: string;
  label: string;
  order?: string[];
  format?: (value: string) => string;
}

interface WikiSection {
  slug: string;
  title: string;
  description: string;
  facets: Facet[];
  load: () => Promise<{ default: WikiEntry[] }>;
}

const itemType = { key: "type", label: "Item type" };
export const WIKI_SECTIONS: Record<WikiCategory, WikiSection> = {
  rules: {
    slug: "topics", title: "Rules topics", description: "Ability checks, combat, adventuring, and spellcasting rules.",
    facets: [{ key: "topic", label: "Topic" }],
    load: () => import("./reference-data/rules.json"),
  },
  spells: {
    slug: "spells", title: "Spells", description: "Casting requirements, effects, and higher-level casting.",
    facets: [
      { key: "level", label: "Level", format: (value) => value === "0" ? "Cantrip" : `Level ${value}` },
      { key: "caster", label: "Class" },
      { key: "school", label: "School" },
      { key: "ritual", label: "Ritual" },
      { key: "concentration", label: "Concentration" },
    ],
    load: () => import("./reference-data/spells.json"),
  },
  monsters: {
    slug: "monsters", title: "Monsters", description: "Stat blocks, traits, actions, and encounter support.",
    facets: [
      { key: "type", label: "Creature type" },
      { key: "size", label: "Size", order: ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"] },
      { key: "rating", label: "Challenge rating", order: ["0", "1/8", "1/4", "1/2", ...Array.from({ length: 30 }, (_, index) => String(index + 1))] },
    ],
    load: () => import("./reference-data/monsters.json"),
  },
  equipment: {
    slug: "equipment", title: "Equipment", description: "Weapons, armor, adventuring gear, tools, and trade goods.",
    facets: [itemType],
    load: () => import("./reference-data/equipment.json"),
  },
  magicItems: {
    slug: "magic-items", title: "Magic items", description: "Potions, rings, enchanted gear, and artifacts.",
    facets: [
      itemType,
      { key: "rarity", label: "Rarity", order: ["Common", "Uncommon", "Rare", "Very Rare", "Legendary", "Artifact", "Varies"] },
    ],
    load: () => import("./reference-data/magicItems.json"),
  },
  classes: {
    slug: "classes", title: "Classes", description: "Proficiencies, Hit Dice, and class and subclass features by level.",
    facets: [
      { key: "hitDie", label: "Hit Die", format: (value) => `d${value}` },
      { key: "spellcasting", label: "Spellcasting" },
    ],
    load: () => import("./reference-data/classes.json"),
  },
  ancestry: {
    slug: "ancestries", title: "Ancestries", description: "Ability bonuses, walking speeds, languages, and ancestry traits.",
    facets: [
      { key: "size", label: "Size" },
      { key: "speed", label: "Walking speed", format: (value) => `${value} ft.` },
    ],
    load: () => import("./reference-data/ancestry.json"),
  },
  backgrounds: {
    slug: "backgrounds", title: "Backgrounds", description: "Starting proficiencies, equipment, and background features.",
    facets: [],
    load: () => import("./reference-data/backgrounds.json"),
  },
};

export const WIKI_CATEGORIES = Object.keys(WIKI_SECTIONS) as WikiCategory[];
export const WIKI_COUNTS = counts;
export const TRACKED_ITEM_COVERAGE = "Tracked inventory · DM adjudication";

export function wikiUrl(category?: WikiCategory, id?: string): string {
  return `#/rules${category ? `/${WIKI_SECTIONS[category].slug}` : ""}${id ? `/${id}` : ""}`;
}

export function coverage(category: WikiCategory, id: string): string {
  if (category === "spells" && SpellKeySchema.safeParse(id.replaceAll("-", "_")).success) return "Partial engine support";
  if (category === "monsters") {
    const key = id.replaceAll("-", "_");
    if (MONSTER_KEYS.some((kind) => kind === key)) return "Partial engine support";
  }
  if (category === "equipment" && gearKeyForReference(id)) return "Equippable";
  if (category === "magicItems" && id === COMMON_HEALING_POTION_ID) return "Usable in play";
  if (usableInventoryItem(`${category}:${id}`)) return "Usable in play";
  if (TRACKED_ITEMS.has(`${category}:${id}`)) return TRACKED_ITEM_COVERAGE;
  if (category === "classes" || category === "ancestry") return "Available in character builder";
  if (category === "rules") return "SRD rules text";
  return "Reference only";
}
