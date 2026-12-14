/**
 * A compact, SRD-compatible spell list. Cantrips are unlimited; leveled spells
 * spend spell slots that a long rest restores. Resolution is deliberately
 * narrow: attacks, saves, automatic damage and healing are rolled here, while
 * utility spells are left to the DM's narration.
 */

import type { Ability, Character, CharacterSupplies, ClassName, CombatConcentration, DamageType, Lineage, RestorableCondition, SpellCondition } from "@dnd/shared";
import { characterSupplies, SPELL_KEYS, type SpellKey } from "@dnd/shared";
import { highElfCantrip } from "./lineages";
import {
  abilityModifier,
  defaultRng,
  fixedRoll,
  formatModifier,
  parseDice,
  rollExpression,
  type Rng,
  type Roll,
} from "./dice";
import { CLASS_PRESETS } from "./character";
import type { DirectionalArea } from "./encounter-layout";

export { SPELL_KEYS, type SpellKey };

export type SpellResolution = "attack" | "save" | "auto" | "heal" | "restore" | "stabilize" | "ward" | "condition" | "teleport" | "kill" | "utility";

export const EXPLORATION_CANTRIP_EFFECTS = {
  bloom: { label: "Open a bud, flower, or seed pod", rule: "Make an existing flower bloom, leaf bud open, or seed pod open. This does not grow or create a plant." },
  sensory: { label: "Create a harmless sensory effect", rule: "Create a harmless, instantaneous sensory effect that fits in a 5-foot cube." },
  ignite: { label: "Light a small flame", rule: "Light an existing candle, torch, or small campfire. This does not ignite creatures or other objects." },
  extinguish: { label: "Snuff out a small flame", rule: "Snuff out a candle, torch, or small campfire." },
  clean: { label: "Clean a small object", rule: "Clean an object no larger than 1 cubic foot. This does not repair it or remove magical effects." },
  soil: { label: "Soil a small object", rule: "Soil an object no larger than 1 cubic foot. This does not damage it or make it poisonous." },
  sound: { label: "Create a brief sound", rule: "Create an instantaneous sound at a point in range. The sound does not deal damage or inflict conditions." },
  open: { label: "Open an unlocked door or window", rule: "Cause an unlocked door or window to fly open. This does not unlock or break it." },
  close: { label: "Close an unlocked door or window", rule: "Cause an unlocked door or window to slam shut. This does not lock or break it." },
  manipulate: { label: "Manipulate an object", rule: "Use the hand on an object within 30 feet. It cannot attack, activate magic items, or carry more than 10 pounds." },
  open_with_hand: { label: "Open an unlocked door or container", rule: "Use the hand to open an unlocked door or container within 30 feet. It cannot pick a lock or force it open." },
  stow: { label: "Stow an item in an open container", rule: "Use the hand to put an item weighing no more than 10 pounds into an open container within 30 feet." },
  retrieve: { label: "Retrieve an item from an open container", rule: "Use the hand to retrieve an item weighing no more than 10 pounds from an open container within 30 feet." },
  pour: { label: "Pour out a vial", rule: "Use the hand to pour out a vial within 30 feet. It cannot attack or activate a magic item." },
  repair: { label: "Mend a single break or tear", rule: "Spend 1 uninterrupted minute touching the object. The break must be at most 1 foot in every dimension. Mending repairs physical damage without restoring lost magic or creature HP." },
} as const;

export type ExplorationCantripEffect = keyof typeof EXPLORATION_CANTRIP_EFFECTS;

export interface Spell {
  key: SpellKey;
  name: string;
  /** 0 for cantrips, 1-9 for leveled spells. */
  level: number;
  school: string;
  classes: ClassName[];
  castingTime: "action" | "bonus action" | "reaction" | "1 minute" | "10 minutes";
  range: string;
  duration: string;
  requiresSight?: boolean;
  concentration?: { spell: CombatConcentration["spell"]; rounds: number };
  /** Radius about a chosen position in a positioned encounter. */
  areaRadiusFeet?: number;
  areaEffect?: { spell: import("@dnd/shared").SpellArea["spell"]; rounds: number; upcastRadiusFeet?: number };
  directionalArea?: DirectionalArea;
  areaPushFeet?: number;
  hpPool?: { count: number; sides: number; upcast: number; condition: "unconscious" | "blinded"; rounds: number };
  temporaryHp?: { dice: string; upcastBonus: number; rounds: number };
  teleport?: { feet: number; requiresSight?: boolean; companion?: boolean };
  areaDifficultTerrain?: boolean;
  /** A second damage type dealt simultaneously by an area spell. */
  secondaryAreaDamage?: { type: DamageType; dice: string; chooseUpcast?: boolean };
  condition?: {
    spell: SpellCondition["spell"];
    default: SpellCondition["condition"];
    rounds?: number;
    humanoidOnly?: boolean;
    startingHpLimit?: number;
    noRepeatSave?: true;
  };
  /** Selected creatures, adjacent creatures, or individually aimed rays or darts. */
  group?: { kind: "selected" | "adjacent" | "rays" | "darts"; count: number }
    | { kind: "chain"; count: number; jumpFeet: number }
    | { kind: "cluster"; count: number; spreadFeet?: number };
  extraTargetsOnUpcast?: true;
  resolution: SpellResolution;
  explorationEffects?: readonly ExplorationCantripEffect[];
  ritual?: {
    spell: import("@dnd/shared").ExplorationSpellKey;
    castingMinutes: 0 | 1;
    durationMinutes: number;
    extraMinutesPerSlot?: number;
    anchored?: true;
    recipientLimit?: number;
    concentration?: true;
    component?: string;
    targetLabel: string;
  };
  attackType?: "melee" | "ranged";
  saveAbility?: Ability;
  /** Damage dice at the spell's base level, e.g. "1d10". */
  damage?: string;
  damageType?: DamageType;
  /** A successful save halves the damage instead of negating it. */
  halfOnSave?: boolean;
  /** Healing dice at the spell's base level. */
  heal?: string;
  fixedHealing?: { amount: number; perSlot: number };
  restores?: readonly RestorableCondition[];
  /** Extra damage or healing dice per slot level above the spell's level. */
  upcastDice?: number;
  upcastFlat?: number;
  description: string;
}

/** The combat picker needs an explicit target and an implemented resolution. */
export function supportsCombatSpell(spell: Spell): boolean {
  return (spell.castingTime === "action" || spell.castingTime === "bonus action") && spell.resolution !== "utility" &&
    (!spell.concentration || spell.resolution === "ward" || spell.resolution === "condition" || spell.key === "ray_of_enfeeblement") &&
    (Boolean(spell.directionalArea) || spell.range === "self" || !spell.range.startsWith("self"));
}

export function spellUsesZones(spell?: Spell): boolean {
  return Boolean(spell?.areaRadiusFeet || spell?.directionalArea || spell?.teleport ||
    spell?.key === "dancing_lights" || spell?.key === "minor_illusion");
}

const silentSpells = new Set<SpellKey>(["hypnotic_pattern", "minor_illusion", "true_strike"]);

export function hasVerbalComponent(spell: Spell): boolean {
  return !silentSpells.has(spell.key) && spell.key !== "illusory_script";
}

const ritualCastingClasses = new Set<ClassName>(["bard", "cleric", "druid", "wizard"]);

export function canCastAsRitual(character: Pick<Character, "className">, spell: Spell): boolean {
  return Boolean(spell.ritual && ritualCastingClasses.has(character.className));
}

export function spellRangeFeet(spell: Spell): number | null {
  if (spell.range === "touch") return 5;
  if (spell.range === "self") return 0;
  const feet = /^(\d+) feet$/.exec(spell.range);
  return feet ? Number(feet[1]) : null;
}

export const SPELLS: Record<SpellKey, Spell> = {
  animal_messenger: {
    key: "animal_messenger", name: "Animal Messenger", level: 2, school: "enchantment", classes: ["bard", "druid", "ranger"],
    range: "30 feet", duration: "24 hours", castingTime: "action", resolution: "utility",
    ritual: { spell: "animal_messenger", castingMinutes: 0, durationMinutes: 1440, extraMinutesPerSlot: 2880, targetLabel: "Visible Tiny beast" },
    description: "Send a visible Tiny beast to a place you have visited, to deliver up to 25 words in your voice to a recipient matching your description. It travels about 50 miles per day if flying or 25 otherwise. If the spell expires before it arrives, the message is lost and the beast returns. Each higher slot adds 48 hours.",
  },
  commune_with_nature: {
    key: "commune_with_nature", name: "Commune with Nature", level: 5, school: "divination", classes: ["druid", "ranger"],
    range: "self", duration: "Instantaneous", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "commune_with_nature", castingMinutes: 1, durationMinutes: 0, targetLabel: "Up to three facts to learn about the surroundings" },
    description: "Learn up to three facts about terrain or waters, prevalent life or minerals, powerful celestials, fey, fiends, elementals or undead, planar influence, or buildings. Reach extends 3 miles outdoors or 300 feet in natural underground settings. Fails where construction has replaced nature.",
  },
  gentle_repose: {
    key: "gentle_repose", name: "Gentle Repose", level: 2, school: "necromancy", classes: ["cleric", "wizard"],
    range: "touch", duration: "10 days", castingTime: "action", resolution: "utility",
    ritual: { spell: "gentle_repose", castingMinutes: 0, durationMinutes: 14400, component: "a pinch of salt and a copper piece for each eye", targetLabel: "Corpse or remains to preserve" },
    description: "Protect touched remains against decay and becoming undead for ten days. Keep the copper pieces in place for the duration. Time under this spell does not count toward resurrection deadlines.",
  },
  locate_animals_or_plants: {
    key: "locate_animals_or_plants", name: "Locate Animals or Plants", level: 2, school: "divination", classes: ["bard", "druid", "ranger"],
    range: "self", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    ritual: { spell: "locate_animals_or_plants", castingMinutes: 0, durationMinutes: 0, targetLabel: "Kind of beast or plant to locate" },
    description: "Learn the direction and distance to the nearest beast or plant of the chosen kind within 5 miles, if one is present.",
  },
  meld_into_stone: {
    key: "meld_into_stone", name: "Meld into Stone", level: 3, school: "transmutation", classes: ["cleric"],
    range: "touch", duration: "8 hours", castingTime: "action", resolution: "utility",
    ritual: { spell: "meld_into_stone", castingMinutes: 0, durationMinutes: 480, anchored: true, targetLabel: "Stone surface large enough to contain you" },
    description: "Step into touched stone with your gear. Nonmagical senses cannot detect you; you cannot see out and have disadvantage to hear outside. You can cast spells on yourself and exit where you entered. Destruction that leaves too little room expels you prone for 6d6 bludgeoning damage, or 50 if the stone is completely destroyed or transmuted.",
  },
  phantom_steed: {
    key: "phantom_steed", name: "Phantom Steed", level: 3, school: "illusion", classes: ["wizard"],
    range: "30 feet", duration: "1 hour", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "phantom_steed", castingMinutes: 1, durationMinutes: 60, targetLabel: "Unoccupied ground and chosen rider" },
    description: "Conjure a Large riding-horse-like mount with tack, a speed of 100 feet, and a travel pace of 10 miles per hour (13 at a fast pace). It ends if dismissed as an action or damaged. When the spell ends, the rider has one minute to dismount.",
  },
  telepathic_bond: {
    key: "telepathic_bond", name: "Telepathic Bond", level: 5, school: "divination", classes: ["wizard"],
    range: "30 feet", duration: "1 hour", castingTime: "action", resolution: "utility",
    ritual: { spell: "telepathic_bond", castingMinutes: 0, durationMinutes: 60, recipientLimit: 8, targetLabel: "Purpose of the bond" },
    description: "Link up to eight willing creatures with Intelligence above 2. They can communicate telepathically across any distance on the same plane without a shared language.",
  },
  tiny_hut: {
    key: "tiny_hut", name: "Tiny Hut", level: 3, school: "evocation", classes: ["bard", "wizard"],
    range: "self (10-foot radius)", duration: "8 hours", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "tiny_hut", castingMinutes: 1, durationMinutes: 480, anchored: true, targetLabel: "Where you make camp and who is inside" },
    description: "Create a stationary, comfortable 10-foot-radius dome. The spell fails if more than nine creatures or any Large or larger creature is inside. Creatures and objects present at casting can pass through; others and magical effects cannot. The dome is opaque from outside and ends if you leave.",
  },
  water_breathing: {
    key: "water_breathing", name: "Water Breathing", level: 3, school: "transmutation", classes: ["druid", "ranger", "sorcerer", "wizard"],
    range: "30 feet", duration: "24 hours", castingTime: "action", resolution: "utility",
    ritual: { spell: "water_breathing", castingMinutes: 0, durationMinutes: 1440, recipientLimit: 10, targetLabel: "Purpose of the cast" },
    description: "Up to ten willing creatures you can see can breathe underwater without losing their usual ability to breathe.",
  },
  water_walk: {
    key: "water_walk", name: "Water Walk", level: 3, school: "transmutation", classes: ["cleric", "druid", "ranger", "sorcerer"],
    range: "30 feet", duration: "1 hour", castingTime: "action", resolution: "utility",
    ritual: { spell: "water_walk", castingMinutes: 0, durationMinutes: 60, recipientLimit: 10, targetLabel: "Liquid or crossing ahead" },
    description: "Up to ten willing creatures you can see can walk on liquids as if on solid ground; heat can still harm them. Submerged recipients rise toward the surface at 60 feet per round.",
  },
  beacon_of_hope: {
    key: "beacon_of_hope", name: "Beacon of Hope", level: 3, school: "abjuration", classes: ["cleric"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    group: { kind: "selected", count: 100 }, concentration: { spell: "beacon_of_hope", rounds: 10 },
    condition: { spell: "beacon_of_hope", default: "hopeful", noRepeatSave: true },
    description: "Chosen creatures have advantage on Wisdom saves and death saves, and receive the maximum hit points from healing.",
  },
  prayer_of_healing: {
    key: "prayer_of_healing", name: "Prayer of Healing", level: 2, school: "evocation", classes: ["cleric"],
    range: "30 feet", duration: "Instantaneous", castingTime: "10 minutes", resolution: "heal", requiresSight: true,
    group: { kind: "selected", count: 6 }, heal: "2d8", upcastDice: 1,
    description: "Spend ten minutes healing up to six visible creatures within range. Undead and constructs are unaffected. Each higher slot adds 1d8.",
  },
  mass_heal: {
    key: "mass_heal", name: "Mass Heal", level: 9, school: "conjuration", classes: ["cleric"],
    range: "60 feet", duration: "Instantaneous", castingTime: "action", resolution: "heal", requiresSight: true,
    restores: ["blinded", "deafened"],
    description: "Distribute up to 700 HP among visible creatures within range. Healed creatures lose blindness and deafness. Undead and constructs are unaffected; disease cures are host-adjudicated.",
  },
  alarm: {
    key: "alarm", name: "Alarm", level: 1, school: "abjuration", classes: ["ranger", "wizard"],
    range: "30 feet", duration: "8 hours", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "alarm", castingMinutes: 1, durationMinutes: 480, anchored: true, targetLabel: "Door, window, or area to ward" },
    description: "Ward a door, window, or area no larger than a 20-foot cube. A non-exempt creature of Tiny size or larger that enters or touches the ward triggers a mental alert within 1 mile or a bell audible within 60 feet.",
  },
  comprehend_languages: {
    key: "comprehend_languages", name: "Comprehend Languages", level: 1, school: "divination", classes: ["bard", "sorcerer", "warlock", "wizard"],
    range: "self", duration: "1 hour", castingTime: "action", resolution: "utility",
    ritual: { spell: "comprehend_languages", castingMinutes: 0, durationMinutes: 60, targetLabel: "Speech or writing to understand" },
    description: "Understand the literal meaning of speech you hear and writing you touch. Read about a page per minute. This grants neither speech in the language nor a way to decipher codes or unrelated glyphs.",
  },
  detect_magic: {
    key: "detect_magic", name: "Detect Magic", level: 1, school: "divination", classes: ["bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "wizard"],
    range: "self (30-foot radius)", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "utility",
    ritual: { spell: "detect_magic", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "What do you examine for magic?" },
    description: "Sense magic within 30 feet. Use an action to see auras on visible creatures and objects and learn their schools. A foot of stone, an inch of common metal, a thin sheet of lead, or three feet of wood or dirt blocks the spell.",
  },
  detect_poison_and_disease: {
    key: "detect_poison_and_disease", name: "Detect Poison and Disease", level: 1, school: "divination", classes: ["cleric", "druid", "paladin", "ranger"],
    range: "self (30-foot radius)", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "utility",
    ritual: { spell: "detect_poison_and_disease", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "What do you examine for poison or disease?" },
    description: "Locate and identify poison, poisonous creatures, and disease within 30 feet. A foot of stone, an inch of common metal, a thin sheet of lead, or three feet of wood or dirt blocks the spell.",
  },
  floating_disk: {
    key: "floating_disk", name: "Floating Disk", level: 1, school: "conjuration", classes: ["wizard"],
    range: "30 feet", duration: "1 hour", castingTime: "action", resolution: "utility",
    ritual: { spell: "floating_disk", castingMinutes: 0, durationMinutes: 60, targetLabel: "Visible place to summon the disk and intended cargo" },
    description: "Create a 3-foot disk of force 3 feet above the ground. It carries up to 500 pounds, follows 20 feet behind, cannot cross elevation changes of 10 feet or more, and ends if separated from you by more than 100 feet.",
  },
  identify: {
    key: "identify", name: "Identify", level: 1, school: "divination", classes: ["bard", "wizard"],
    range: "touch", duration: "Instantaneous", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "identify", castingMinutes: 1, durationMinutes: 0, component: "a pearl worth at least 100 gp (not consumed)",
      targetLabel: "Object or creature you touch throughout the casting" },
    description: "Learn a touched object's magic properties, use, attunement, charges, and spells affecting or creating it. For a creature, learn which spells currently affect it.",
  },
  illusory_script: {
    key: "illusory_script", name: "Illusory Script", level: 1, school: "illusion", classes: ["bard", "warlock", "wizard"],
    range: "touch", duration: "10 days", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "illusory_script", castingMinutes: 1, durationMinutes: 14_400, component: "lead-based ink worth at least 10 gp (consumed)",
      targetLabel: "Public description of the document; omit the secret text" },
    description: "Designate who can read your true writing. Others see unreadable marks or a false text in a language you know. Truesight reveals the true text; dispelling the spell erases both versions.",
  },
  purify_food_and_drink: {
    key: "purify_food_and_drink", name: "Purify Food and Drink", level: 1, school: "transmutation", classes: ["cleric", "druid", "paladin"],
    range: "10 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    ritual: { spell: "purify_food_and_drink", castingMinutes: 0, durationMinutes: 0, targetLabel: "Nonmagical food and drink to purify" },
    description: "Remove poison and disease from all nonmagical food and drink in a 5-foot-radius sphere. This does not cure anyone who has already consumed it.",
  },
  speak_with_animals: {
    key: "speak_with_animals", name: "Speak with Animals", level: 1, school: "divination", classes: ["bard", "druid", "ranger"],
    range: "self", duration: "10 minutes", castingTime: "action", resolution: "utility",
    ritual: { spell: "speak_with_animals", castingMinutes: 0, durationMinutes: 10, targetLabel: "Beast you intend to speak with" },
    description: "Understand and speak with beasts. They can tell you what they have perceived and may agree to a small favor at the DM's discretion. This spell does not control them.",
  },
  unseen_servant: {
    key: "unseen_servant", name: "Unseen Servant", level: 1, school: "conjuration", classes: ["bard", "warlock", "wizard"],
    range: "60 feet", duration: "1 hour", castingTime: "action", resolution: "utility",
    ritual: { spell: "unseen_servant", castingMinutes: 0, durationMinutes: 60, targetLabel: "Place to summon the servant and the simple task" },
    description: "Create an invisible servant that follows simple commands. As a bonus action, direct it to move up to 15 feet and interact with an object. It cannot attack and ends at 0 HP or if a task takes it more than 60 feet away.",
  },
  faerie_fire: {
    key: "faerie_fire", name: "Faerie Fire", level: 1, school: "evocation", classes: ["bard", "druid"],
    range: "60 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    areaRadiusFeet: 10, saveAbility: "dex", concentration: { spell: "faerie_fire", rounds: 10 },
    condition: { spell: "faerie_fire", default: "outlined", noRepeatSave: true },
    description: "Creatures in the area that fail a Dexterity save shed dim light, lose the benefit of invisibility, and grant advantage to attackers who see them.",
  },
  entangle: {
    key: "entangle", name: "Entangle", level: 1, school: "conjuration", classes: ["druid"],
    range: "90 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    areaRadiusFeet: 10, areaEffect: { spell: "entangle", rounds: 10 }, saveAbility: "str", concentration: { spell: "entangle", rounds: 10 },
    condition: { spell: "entangle", default: "restrained", noRepeatSave: true },
    description: "Plants create difficult terrain and restrain creatures that fail the initial Strength save. Restrained creatures can use an action to make a Strength check to break free.",
  },
  hypnotic_pattern: {
    key: "hypnotic_pattern", name: "Hypnotic Pattern", level: 3, school: "illusion", classes: ["bard", "sorcerer", "warlock", "wizard"],
    range: "120 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    areaRadiusFeet: 15, saveAbility: "wis", concentration: { spell: "hypnotic_pattern", rounds: 10 },
    condition: { spell: "hypnotic_pattern", default: "hypnotized", noRepeatSave: true },
    description: "Creatures that see the pattern make Wisdom saves. A failure charms and incapacitates the creature and reduces its speed to 0 until it takes damage, is shaken awake, or the spell ends.",
  },
  hideous_laughter: {
    key: "hideous_laughter", name: "Hideous Laughter", level: 1, school: "enchantment", classes: ["bard", "wizard"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition", requiresSight: true,
    saveAbility: "wis", concentration: { spell: "hideous_laughter", rounds: 10 },
    condition: { spell: "hideous_laughter", default: "laughing" },
    description: "A creature with Intelligence above 4 that fails its Wisdom save falls prone and is incapacitated. It repeats the save at the end of its turn and with advantage when damaged.",
  },
  grease: {
    key: "grease", name: "Grease", level: 1, school: "conjuration", classes: ["wizard"],
    range: "60 feet", duration: "1 minute", castingTime: "action", resolution: "ward", saveAbility: "dex",
    areaRadiusFeet: 5, areaEffect: { spell: "grease", rounds: 10 },
    description: "Coat the ground in difficult terrain. Creatures standing in, entering, or ending their turns in the grease make Dexterity saves or fall prone.",
  },
  darkness: {
    key: "darkness", name: "Darkness", level: 2, school: "evocation", classes: ["sorcerer", "warlock", "wizard"],
    range: "60 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 15, areaEffect: { spell: "darkness", rounds: 100 }, concentration: { spell: "darkness", rounds: 100 },
    description: "Create magical darkness that ordinary light and darkvision cannot penetrate. Overlapping light spells of level 2 or lower are dispelled.",
  },
  daylight: {
    key: "daylight", name: "Daylight", level: 3, school: "evocation", classes: ["cleric", "druid", "paladin", "ranger", "sorcerer"],
    range: "60 feet", duration: "1 hour", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 60, areaEffect: { spell: "daylight", rounds: 600 },
    description: "Create bright light out to 60 feet and dim light for another 60 feet. Overlapping Darkness spells cast at level 3 or lower are dispelled.",
  },
  silence: {
    key: "silence", name: "Silence", level: 2, school: "illusion", classes: ["bard", "cleric", "ranger"],
    range: "120 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "silence", rounds: 100 }, concentration: { spell: "silence", rounds: 100 },
    description: "Creatures inside cannot hear, are immune to thunder damage, and cannot cast spells with verbal components.",
  },
  fog_cloud: {
    key: "fog_cloud", name: "Fog Cloud", level: 1, school: "conjuration", classes: ["druid", "ranger", "sorcerer", "wizard"],
    range: "120 feet", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "fog_cloud", rounds: 600, upcastRadiusFeet: 20 },
    concentration: { spell: "fog_cloud", rounds: 600 },
    description: "Create a heavily obscured area. Each slot above 1st adds 20 feet to its radius. Wind dispersal is host-adjudicated.",
  },
  freezing_sphere: {
    key: "freezing_sphere", name: "Freezing Sphere", level: 6, school: "evocation", classes: ["wizard"],
    range: "300 feet", duration: "Instantaneous", castingTime: "action", resolution: "save",
    areaRadiusFeet: 60, saveAbility: "con", halfOnSave: true, damage: "10d6", damageType: "cold", upcastDice: 1,
    description: "Burst in a 60-foot radius. Creatures make Constitution saves for half cold damage. Freezing water and delayed detonation are host-adjudicated.",
  },
  acid_arrow: {
    key: "acid_arrow", name: "Acid Arrow", level: 2, school: "evocation", classes: ["wizard"],
    range: "90 feet", duration: "Instantaneous", castingTime: "action", resolution: "attack", attackType: "ranged",
    damage: "4d4", damageType: "acid", upcastDice: 1,
    description: "A hit deals acid damage now and another 2d4 at the end of the target's next turn. A miss deals half the initial damage only. Both rolls gain 1d4 per higher slot.",
  },
  aid: {
    key: "aid", name: "Aid", level: 2, school: "abjuration", classes: ["cleric", "paladin"],
    range: "30 feet", duration: "8 hours", castingTime: "action", resolution: "ward", group: { kind: "selected", count: 3 },
    description: "Increase up to three allies' current and maximum HP by 5, plus 5 per higher slot, during the encounter.",
  },
  darkvision: {
    key: "darkvision", name: "Darkvision", level: 2, school: "transmutation", classes: ["druid", "ranger", "sorcerer", "wizard"],
    range: "touch", duration: "8 hours", castingTime: "action", resolution: "ward",
    description: "Grant a willing creature darkvision out to 60 feet.",
  },
  see_invisibility: {
    key: "see_invisibility", name: "See Invisibility", level: 2, school: "divination", classes: ["bard", "sorcerer", "wizard"],
    range: "self", duration: "1 hour", castingTime: "action", resolution: "ward",
    description: "See invisible creatures in combat. Ethereal sight is adjudicated by the host.",
  },
  invisibility: {
    key: "invisibility", name: "Invisibility", level: 2, school: "illusion", classes: ["bard", "sorcerer", "warlock", "wizard"],
    range: "touch", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "condition",
    concentration: { spell: "invisibility", rounds: 600 },
    condition: { spell: "invisibility", default: "invisible", noRepeatSave: true },
    group: { kind: "selected", count: 1 }, extraTargetsOnUpcast: true,
    description: "A creature becomes invisible until it attacks, casts a spell, or the spell ends. Each higher slot adds one target.",
  },
  greater_invisibility: {
    key: "greater_invisibility", name: "Greater Invisibility", level: 4, school: "illusion", classes: ["bard", "sorcerer", "wizard"],
    range: "touch", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    concentration: { spell: "greater_invisibility", rounds: 10 },
    condition: { spell: "greater_invisibility", default: "invisible", noRepeatSave: true },
    description: "A creature becomes invisible and can attack and cast spells without breaking the effect.",
  },
  fly: {
    key: "fly", name: "Fly", level: 3, school: "transmutation", classes: ["sorcerer", "warlock", "wizard"],
    range: "touch", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "condition",
    concentration: { spell: "fly", rounds: 100 }, condition: { spell: "fly", default: "flying", noRepeatSave: true },
    group: { kind: "selected", count: 1 }, extraTargetsOnUpcast: true,
    description: "Give a willing creature a flying speed of 60 feet. Each higher slot adds one target.",
  },
  spider_climb: {
    key: "spider_climb", name: "Spider Climb", level: 2, school: "transmutation", classes: ["sorcerer", "warlock", "wizard"],
    range: "touch", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    concentration: { spell: "spider_climb", rounds: 600 },
    condition: { spell: "spider_climb", default: "spider climbing", noRepeatSave: true },
    description: "Give a willing creature a climbing speed equal to its walking speed, leaving its hands free.",
  },
  stoneskin: {
    key: "stoneskin", name: "Stoneskin", level: 4, school: "abjuration", classes: ["druid", "ranger", "sorcerer", "wizard"],
    range: "touch", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    concentration: { spell: "stoneskin", rounds: 600 },
    description: "A willing creature gains resistance to nonmagical bludgeoning, piercing, and slashing damage.",
  },
  magic_weapon: {
    key: "magic_weapon", name: "Magic Weapon", level: 2, school: "transmutation", classes: ["paladin", "wizard"],
    range: "touch", duration: "Concentration, up to 1 hour", castingTime: "bonus action", resolution: "ward",
    concentration: { spell: "magic_weapon", rounds: 600 },
    condition: { spell: "magic_weapon", default: "weapon enchanted", noRepeatSave: true },
    description: "Enchant a hero's nonmagical weapon, giving it +1 to attack and damage rolls. A slot of level 4 or higher gives +2; level 6 or higher gives +3.",
  },
  sleep: {
    key: "sleep", name: "Sleep", level: 1, school: "enchantment", classes: ["bard", "sorcerer", "wizard"],
    range: "90 feet", duration: "1 minute", castingTime: "action", resolution: "condition", areaRadiusFeet: 20,
    hpPool: { count: 5, sides: 8, upcast: 2, condition: "unconscious", rounds: 10 },
    description: "Spend a 5d8 hit point pool on creatures in order of lowest current HP. Magical sleepers wake on damage or when shaken awake. Undead, creatures immune to charm, and creatures immune to magical sleep are unaffected.",
  },
  color_spray: {
    key: "color_spray", name: "Color Spray", level: 1, school: "illusion", classes: ["sorcerer", "wizard"],
    range: "self (15-foot cone)", duration: "1 round", castingTime: "action", resolution: "condition",
    directionalArea: { shape: "cone", length: 15 }, hpPool: { count: 6, sides: 10, upcast: 2, condition: "blinded", rounds: 1 },
    description: "Spend a 6d10 hit point pool on creatures in the cone in order of lowest current HP, blinding eligible creatures until the start of your next turn.",
  },
  bless: {
    key: "bless", name: "Bless", level: 1, school: "enchantment", classes: ["cleric", "paladin"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    group: { kind: "selected", count: 3 }, extraTargetsOnUpcast: true, concentration: { spell: "bless", rounds: 10 },
    condition: { spell: "bless", default: "blessed", noRepeatSave: true },
    description: "Up to three creatures add 1d4 to attack rolls and saving throws. Each higher slot level adds one target.",
  },
  bane: {
    key: "bane", name: "Bane", level: 1, school: "enchantment", classes: ["bard", "cleric"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition", requiresSight: true,
    group: { kind: "selected", count: 3 }, extraTargetsOnUpcast: true, concentration: { spell: "bane", rounds: 10 }, saveAbility: "cha",
    condition: { spell: "bane", default: "baned", noRepeatSave: true },
    description: "Up to three visible creatures make Charisma saves. On a failure, they subtract 1d4 from attack rolls and saving throws. Each higher slot level adds one target.",
  },
  barkskin: {
    key: "barkskin", name: "Barkskin", level: 2, school: "transmutation", classes: ["druid", "ranger"],
    range: "touch", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    concentration: { spell: "barkskin", rounds: 600 },
    description: "The willing creature's AC cannot be lower than 16 until the spell ends.",
  },
  protection_from_evil_and_good: {
    key: "protection_from_evil_and_good", name: "Protection from Evil and Good", level: 1, school: "abjuration",
    classes: ["cleric", "paladin", "warlock", "wizard"], range: "touch", duration: "Concentration, up to 10 minutes",
    castingTime: "action", resolution: "ward", concentration: { spell: "protection_from_evil_and_good", rounds: 100 },
    description: "Aberrations, celestials, elementals, fey, fiends, and undead have disadvantage on attacks against the protected creature. The host adjudicates its protection from those creatures' charm, fear, and possession.",
  },
  divine_favor: {
    key: "divine_favor", name: "Divine Favor", level: 1, school: "evocation", classes: ["paladin"],
    range: "self", duration: "Concentration, up to 1 minute", castingTime: "bonus action", resolution: "ward",
    concentration: { spell: "divine_favor", rounds: 10 },
    description: "Your weapon hits deal an extra 1d4 radiant damage until the spell ends.",
  },
  ray_of_enfeeblement: {
    key: "ray_of_enfeeblement", name: "Ray of Enfeeblement", level: 2, school: "necromancy", classes: ["warlock", "wizard"],
    range: "60 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "attack", attackType: "ranged",
    concentration: { spell: "ray_of_enfeeblement", rounds: 10 }, saveAbility: "con",
    description: "On a ranged spell hit, the target's Strength-based weapon attacks deal half damage. The target can end the spell with a Constitution save at the end of its turn.",
  },
  mage_armor: {
    key: "mage_armor", name: "Mage Armor", level: 1, school: "abjuration", classes: ["sorcerer", "wizard"],
    range: "touch", duration: "8 hours", castingTime: "action", resolution: "ward",
    description: "An unarmored creature can use 13 + its Dexterity modifier as its base AC.",
  },
  longstrider: {
    key: "longstrider", name: "Longstrider", level: 1, school: "transmutation", classes: ["bard", "druid", "ranger", "wizard"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "ward", group: { kind: "selected", count: 1 }, extraTargetsOnUpcast: true,
    description: "A creature's speed increases by 10 feet. Each higher slot level adds one target.",
  },
  mage_hand: {
    key: "mage_hand", name: "Mage Hand", level: 0, school: "conjuration",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "30 feet", duration: "1 minute",
    resolution: "utility", explorationEffects: ["manipulate", "open_with_hand", "stow", "retrieve", "pour"],
    description: "Conjure a hand to handle objects within 30 feet. It cannot attack, activate magic items, or carry more than 10 pounds.",
  },
  mending: {
    key: "mending", name: "Mending", level: 0, school: "transmutation",
    classes: ["bard", "cleric", "druid", "sorcerer", "wizard"], castingTime: "1 minute", range: "touch", duration: "Instantaneous",
    resolution: "utility", explorationEffects: ["repair"],
    description: "Repair one break or tear no larger than 1 foot in any dimension in an object you touch. This cannot restore lost magic.",
  },
  druidcraft: {
    key: "druidcraft", name: "Druidcraft", level: 0, school: "transmutation",
    classes: ["druid"], castingTime: "action", range: "30 feet", duration: "Instantaneous",
    resolution: "utility", explorationEffects: ["bloom", "sensory", "ignite", "extinguish"],
    description: "Open a bud, flower, or seed pod; create a harmless sensory effect; or light or snuff out a small flame.",
  },
  prestidigitation: {
    key: "prestidigitation", name: "Prestidigitation", level: 0, school: "transmutation",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "10 feet", duration: "Up to 1 hour",
    resolution: "utility", explorationEffects: ["sensory", "ignite", "extinguish", "clean", "soil"],
    description: "Create a harmless sensory effect, light or snuff out a small flame, or clean or soil a small object.",
  },
  thaumaturgy: {
    key: "thaumaturgy", name: "Thaumaturgy", level: 0, school: "transmutation",
    classes: ["cleric"], castingTime: "action", range: "30 feet", duration: "Up to 1 minute",
    resolution: "utility", explorationEffects: ["sound", "open", "close"],
    description: "Create a brief sound at a point in range, or open or close an unlocked door or window.",
  },
  minor_illusion: {
    key: "minor_illusion", name: "Minor Illusion", level: 0, school: "illusion",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "30 feet", duration: "1 minute",
    resolution: "ward",
    description: "Create a sound or an image of an object no larger than a 5-foot cube. A creature can investigate it, and touching an image reveals the illusion.",
  },
  message: {
    key: "message", name: "Message", level: 0, school: "transmutation",
    classes: ["bard", "sorcerer", "wizard"], castingTime: "action", range: "120 feet", duration: "1 round",
    resolution: "utility",
    description: "Whisper to another player character. Only that seat and the host receive it, and the recipient can whisper one reply.",
  },
  dancing_lights: {
    key: "dancing_lights", name: "Dancing Lights", level: 0, school: "evocation",
    classes: ["bard", "sorcerer", "wizard"], castingTime: "action", range: "120 feet", duration: "Concentration, up to 1 minute",
    resolution: "ward", concentration: { spell: "dancing_lights", rounds: 10 },
    description: "Place up to four lights, each shedding dim light for 10 feet. Move them up to 60 feet as a bonus action while concentrating.",
  },
  guidance: {
    key: "guidance", name: "Guidance", level: 0, school: "divination",
    classes: ["cleric", "druid"], castingTime: "action", range: "touch", duration: "Concentration, up to 1 minute",
    resolution: "ward", concentration: { spell: "guidance", rounds: 10 },
    description: "A willing creature can add 1d4 to one supported ability check before the spell ends.",
  },
  resistance: {
    key: "resistance", name: "Resistance", level: 0, school: "abjuration",
    classes: ["cleric", "druid"], castingTime: "action", range: "touch", duration: "Concentration, up to 1 minute",
    resolution: "ward", concentration: { spell: "resistance", rounds: 10 },
    description: "A willing creature can add 1d4 to one host-requested saving throw in combat before the spell ends.",
  },
  shillelagh: {
    key: "shillelagh", name: "Shillelagh", level: 0, school: "transmutation",
    classes: ["druid"], castingTime: "bonus action", range: "self", duration: "1 minute",
    resolution: "ward",
    description: "Enchant a club or quarterstaff you are holding. It deals 1d8 magical damage and can use your spellcasting ability for melee attack and damage rolls.",
  },
  light: {
    key: "light", name: "Light", level: 0, school: "evocation",
    classes: ["bard", "cleric", "sorcerer", "wizard"], castingTime: "action", range: "touch", duration: "1 hour",
    resolution: "ward",
    description: "Light an object carried by a creature. It sheds bright light for 20 feet and dim light for 20 more. An enemy can avoid the spell with a Dexterity save.",
  },
  produce_flame: {
    key: "produce_flame", name: "Produce Flame", level: 0, school: "conjuration",
    classes: ["druid"], castingTime: "action", range: "30 feet", duration: "10 minutes",
    resolution: "attack", attackType: "ranged", damage: "1d8", damageType: "fire",
    description: "Target yourself to hold a flame that sheds bright light for 10 feet and dim light for 10 more. Target another creature to hurl the flame, ending the light.",
  },
  chill_touch: {
    key: "chill_touch", name: "Chill Touch", level: 0, school: "necromancy",
    classes: ["sorcerer", "warlock", "wizard"], castingTime: "action", range: "120 feet", duration: "1 round",
    resolution: "attack", attackType: "ranged", damage: "1d8", damageType: "necrotic",
    description: "On a hit, the target cannot regain HP until your next turn. Undead also have disadvantage on attacks against you through the end of that turn.",
  },
  true_strike: {
    key: "true_strike", name: "True Strike", level: 0, school: "divination",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "30 feet", duration: "Concentration, up to 1 round",
    resolution: "ward", concentration: { spell: "true_strike", rounds: 1 },
    description: "On your next turn, gain advantage on your first attack roll against the chosen target while concentrating.",
  },
  fire_bolt: {
    key: "fire_bolt",
    name: "Fire Bolt",
    level: 0,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "120 feet",
    duration: "instantaneous",
    resolution: "attack",
    attackType: "ranged",
    damage: "1d10",
    damageType: "fire",
    description: "Hurl a mote of fire at one creature or object.",
  },
  ray_of_frost: {
    key: "ray_of_frost",
    name: "Ray of Frost",
    level: 0,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "60 feet",
    duration: "instantaneous",
    resolution: "attack",
    attackType: "ranged",
    damage: "1d8",
    damageType: "cold",
    description: "A freezing beam that slows the target's movement.",
  },
  shocking_grasp: {
    key: "shocking_grasp",
    name: "Shocking Grasp",
    level: 0,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "touch",
    duration: "instantaneous",
    resolution: "attack",
    attackType: "melee",
    damage: "1d8",
    damageType: "lightning",
    description: "Lightning springs from a touch to jolt one creature.",
  },
  sacred_flame: {
    key: "sacred_flame",
    name: "Sacred Flame",
    requiresSight: true,
    level: 0,
    school: "evocation",
    classes: ["cleric"],
    castingTime: "action",
    range: "60 feet",
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "dex",
    damage: "1d8",
    damageType: "radiant",
    description: "Flame-like radiance descends, avoiding the protection of cover.",
  },
  toll_the_dead: {
    key: "toll_the_dead",
    name: "Toll the Dead",
    requiresSight: true,
    level: 0,
    school: "necromancy",
    classes: ["cleric"],
    castingTime: "action",
    range: "60 feet",
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "wis",
    damage: "1d8",
    damageType: "necrotic",
    description: "A mournful bell tolls, and the target withers.",
  },
  magic_missile: {
    key: "magic_missile",
    name: "Magic Missile",
    requiresSight: true,
    level: 1,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "120 feet",
    duration: "instantaneous",
    resolution: "auto",
    damage: "1d4+1",
    group: { kind: "darts", count: 3 },
    damageType: "force",
    description: "Three glowing darts strike unerringly, each dealing 1d4+1 force damage.",
  },
  burning_hands: {
    key: "burning_hands",
    name: "Burning Hands",
    level: 1,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "self (15-foot cone)",
    directionalArea: { shape: "cone", length: 15 },
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "dex",
    damage: "3d6",
    damageType: "fire",
    halfOnSave: true,
    upcastDice: 1,
    description: "A cone of flame erupts from the caster's hands.",
  },
  lightning_bolt: {
    key: "lightning_bolt", name: "Lightning Bolt", level: 3, school: "evocation",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "self (100-foot line)", duration: "Instantaneous",
    directionalArea: { shape: "line", length: 100 }, resolution: "save", saveAbility: "dex",
    damage: "8d6", damageType: "lightning", halfOnSave: true, upcastDice: 1,
    description: "A line of lightning deals damage to creatures along its path.",
  },
  cone_of_cold: {
    key: "cone_of_cold", name: "Cone of Cold", level: 5, school: "evocation",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "self (60-foot cone)", duration: "Instantaneous",
    directionalArea: { shape: "cone", length: 60 }, resolution: "save", saveAbility: "con",
    damage: "8d8", damageType: "cold", halfOnSave: true, upcastDice: 1,
    description: "Creatures in a cone of freezing air make Constitution saves against cold damage.",
  },
  thunderwave: {
    key: "thunderwave",
    name: "Thunderwave",
    level: 1,
    school: "evocation",
    classes: ["bard", "druid", "wizard", "sorcerer"],
    castingTime: "action",
    range: "self (15-foot cube)",
    directionalArea: { shape: "cube", length: 15 },
    areaPushFeet: 10,
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "con",
    damage: "2d8",
    damageType: "thunder",
    halfOnSave: true,
    upcastDice: 1,
    description: "A wave of thunderous force pushes nearby creatures away.",
  },
  misty_step: {
    key: "misty_step", name: "Misty Step", level: 2, school: "conjuration",
    classes: ["sorcerer", "warlock", "wizard"], castingTime: "bonus action", range: "self", duration: "Instantaneous",
    resolution: "teleport", teleport: { feet: 30, requiresSight: true },
    description: "Teleport to an open spot in a visible zone within 30 feet.",
  },
  dimension_door: {
    key: "dimension_door", name: "Dimension Door", level: 4, school: "conjuration",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "500 feet", duration: "Instantaneous",
    resolution: "teleport", teleport: { feet: 500, companion: true },
    description: "Teleport to a zone within 500 feet, optionally bringing one nearby willing ally of your size or smaller.",
  },
  false_life: {
    key: "false_life", name: "False Life", level: 1, school: "necromancy",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "self", duration: "1 hour", resolution: "ward",
    temporaryHp: { dice: "1d4+4", upcastBonus: 5, rounds: 600 },
    description: "Gain 1d4 + 4 temporary hit points, plus 5 for each slot above first.",
  },
  heroism: {
    key: "heroism", name: "Heroism", level: 1, school: "enchantment",
    classes: ["bard", "paladin"], castingTime: "action", range: "touch", duration: "Concentration, up to 1 minute",
    resolution: "ward", concentration: { spell: "heroism", rounds: 10 }, group: { kind: "cluster", count: 1 },
    description: "Protect willing allies from fear and renew their temporary hit points at the start of each turn.",
  },
  cure_wounds: {
    key: "cure_wounds",
    name: "Cure Wounds",
    level: 1,
    school: "evocation",
    classes: ["bard", "cleric", "druid", "paladin", "ranger"],
    castingTime: "action",
    range: "touch",
    duration: "instantaneous",
    resolution: "heal",
    heal: "1d8",
    upcastDice: 1,
    description: "A creature touched regains hit points.",
  },
  healing_word: {
    key: "healing_word",
    name: "Healing Word",
    requiresSight: true,
    level: 1,
    school: "evocation",
    classes: ["bard", "cleric", "druid"],
    castingTime: "bonus action",
    range: "60 feet",
    duration: "instantaneous",
    resolution: "heal",
    heal: "1d4",
    upcastDice: 1,
    description: "A word of power restores hit points at a distance.",
  },
  guiding_bolt: {
    key: "guiding_bolt",
    name: "Guiding Bolt",
    level: 1,
    school: "evocation",
    classes: ["cleric"],
    castingTime: "action",
    range: "120 feet",
    duration: "1 round",
    resolution: "attack",
    attackType: "ranged",
    damage: "4d6",
    damageType: "radiant",
    upcastDice: 1,
    description: "The next attack against a creature hit by the bolt has advantage until the end of your next turn.",
  },
  inflict_wounds: {
    key: "inflict_wounds",
    name: "Inflict Wounds",
    level: 1,
    school: "necromancy",
    classes: ["cleric"],
    castingTime: "action",
    range: "touch",
    duration: "instantaneous",
    resolution: "attack",
    attackType: "melee",
    damage: "3d10",
    damageType: "necrotic",
    upcastDice: 1,
    description: "Necrotic energy withers a creature at the caster's touch.",
  },
  shield_of_faith: {
    key: "shield_of_faith",
    name: "Shield of Faith",
    level: 1,
    school: "abjuration",
    classes: ["cleric", "paladin"],
    castingTime: "bonus action",
    range: "60 feet",
    duration: "Up to 10 minutes",
    concentration: { spell: "shield_of_faith", rounds: 100 },
    resolution: "ward",
    description: "A creature gains +2 AC while you concentrate, for up to 10 minutes in combat.",
  },
  shatter: {
    key: "shatter",
    name: "Shatter",
    level: 2,
    school: "evocation",
    classes: ["bard", "wizard", "sorcerer", "warlock"],
    castingTime: "action",
    range: "60 feet",
    duration: "Instantaneous",
    resolution: "save",
    areaRadiusFeet: 10,
    saveAbility: "con",
    damage: "3d8",
    damageType: "thunder",
    halfOnSave: true,
    upcastDice: 1,
    description: "Creatures within 10 feet make a Constitution save, with disadvantage for inorganic creatures. Success halves the damage.",
  },
  fireball: {
    key: "fireball",
    name: "Fireball",
    level: 3,
    school: "evocation",
    classes: ["wizard", "sorcerer"],
    castingTime: "action",
    range: "150 feet",
    duration: "Instantaneous",
    resolution: "save",
    areaRadiusFeet: 20,
    saveAbility: "dex",
    damage: "8d6",
    damageType: "fire",
    halfOnSave: true,
    upcastDice: 1,
    description: "Creatures within 20 feet of the chosen point make a Dexterity save, taking half damage on a success.",
  },
  circle_of_death: {
    key: "circle_of_death", name: "Circle of Death", level: 6, school: "necromancy",
    classes: ["sorcerer", "warlock", "wizard"], castingTime: "action", range: "150 feet", duration: "Instantaneous",
    resolution: "save", areaRadiusFeet: 60, saveAbility: "con", damage: "8d6", damageType: "necrotic", halfOnSave: true,
    upcastDice: 2,
    description: "Creatures within 60 feet make a Constitution save against necrotic damage, taking half damage on a success.",
  },
  finger_of_death: {
    key: "finger_of_death", name: "Finger of Death", level: 7, school: "necromancy",
    classes: ["sorcerer", "warlock", "wizard"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    requiresSight: true, resolution: "save", saveAbility: "con", damage: "7d8+30", damageType: "necrotic", halfOnSave: true,
    description: "A visible creature makes a Constitution save against necrotic damage, taking half damage on a success. If this kills a humanoid, the host adjudicates it rising as a zombie.",
  },
  sunburst: {
    key: "sunburst", name: "Sunburst", level: 8, school: "evocation",
    classes: ["druid", "sorcerer", "wizard"], castingTime: "action", range: "150 feet", duration: "Instantaneous",
    resolution: "save", areaRadiusFeet: 60, saveAbility: "con", damage: "12d6", damageType: "radiant", halfOnSave: true,
    condition: { spell: "sunburst", default: "blinded", rounds: 10 },
    description: "Creatures within 60 feet take radiant damage and are blinded on a failed Constitution save. Undead and oozes have disadvantage on the initial save. Success halves damage and prevents blindness.",
  },
  death_ward: {
    key: "death_ward", name: "Death Ward", level: 4, school: "abjuration",
    classes: ["cleric", "paladin"], castingTime: "action", range: "touch", duration: "8 hours",
    resolution: "ward",
    description: "Once during the duration, the target drops to 1 HP instead of 0 from damage, or avoids an effect that would kill it without damage.",
  },
  disintegrate: {
    key: "disintegrate", name: "Disintegrate", level: 6, school: "transmutation",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    requiresSight: true, resolution: "save", saveAbility: "dex", damage: "10d6+40", damageType: "force", upcastDice: 3,
    description: "A visible creature takes force damage on a failed Dexterity save and disintegrates if the damage drops it to 0 HP.",
  },
  power_word_kill: {
    key: "power_word_kill", name: "Power Word Kill", level: 9, school: "enchantment",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    requiresSight: true, resolution: "kill",
    description: "A visible creature with 100 current HP or fewer dies instantly unless a ward protects it.",
  },
  shield: {
    key: "shield",
    name: "Shield",
    level: 1,
    school: "abjuration",
    classes: ["wizard", "sorcerer"],
    castingTime: "reaction",
    range: "Self",
    duration: "Until the start of your next turn",
    resolution: "utility",
    description: "React to a monster's hit for +5 AC against that attack and until your next turn starts.",
  },
  poison_spray: {
    key: "poison_spray", name: "Poison Spray", level: 0, school: "conjuration", requiresSight: true,
    classes: ["druid", "sorcerer", "warlock", "wizard"], castingTime: "action",
    range: "10 feet", duration: "instantaneous", resolution: "save", saveAbility: "con",
    damage: "1d12", damageType: "poison",
    description: "A creature you can see must save against a puff of noxious gas.",
  },
  vicious_mockery: {
    key: "vicious_mockery", name: "Vicious Mockery", level: 0, school: "enchantment",
    classes: ["bard"], castingTime: "action", range: "60 feet", duration: "instantaneous",
    requiresSight: true, resolution: "save", saveAbility: "wis", damage: "1d4", damageType: "psychic",
    description: "A creature that can hear you takes psychic damage on a failed Wisdom save and has disadvantage on its next attack roll before the end of its next turn.",
  },
  blight: {
    key: "blight", name: "Blight", level: 4, school: "necromancy",
    classes: ["druid", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "30 feet", duration: "instantaneous",
    requiresSight: true, resolution: "save", saveAbility: "con", damage: "8d8", damageType: "necrotic",
    halfOnSave: true, upcastDice: 1,
    description: "Withers a creature for necrotic damage, halved on a successful Constitution save. Plant creatures save at disadvantage and take maximum damage. Undead and constructs are unaffected.",
  },
  blur: {
    key: "blur", name: "Blur", level: 2, school: "illusion",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "self",
    duration: "Up to 1 minute", concentration: { spell: "blur", rounds: 10 }, resolution: "ward",
    description: "Attacks from creatures that rely on sight have disadvantage against you while you concentrate.",
  },
  expeditious_retreat: {
    key: "expeditious_retreat", name: "Expeditious Retreat", level: 1, school: "transmutation",
    classes: ["sorcerer", "warlock", "wizard"], castingTime: "bonus action", range: "self",
    duration: "Up to 10 minutes", concentration: { spell: "expeditious_retreat", rounds: 100 }, resolution: "ward",
    description: "Dash when you cast this spell, and as a bonus action on later turns while you concentrate.",
  },
  spare_the_dying: {
    key: "spare_the_dying", name: "Spare the Dying", level: 0, school: "necromancy",
    classes: ["cleric"], castingTime: "action", range: "touch", duration: "Instantaneous", resolution: "stabilize",
    description: "Stabilize a dying creature you touch without restoring hit points.",
  },
  acid_splash: {
    key: "acid_splash", name: "Acid Splash", level: 0, school: "conjuration",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    resolution: "save", saveAbility: "dex", damage: "1d6", damageType: "acid", group: { kind: "adjacent", count: 2 },
    description: "Choose one creature, or two creatures within 5 ft of each other. Each must save or take acid damage.",
  },
  eldritch_blast: {
    key: "eldritch_blast", name: "Eldritch Blast", level: 0, school: "evocation",
    classes: ["warlock"], castingTime: "action", range: "120 feet", duration: "Instantaneous",
    resolution: "attack", attackType: "ranged", damage: "1d10", damageType: "force", group: { kind: "rays", count: 1 },
    description: "Fire separately aimed beams. You gain a beam at levels 5, 11, and 17.",
  },
  scorching_ray: {
    key: "scorching_ray", name: "Scorching Ray", level: 2, school: "evocation",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "120 feet", duration: "Instantaneous",
    resolution: "attack", attackType: "ranged", damage: "2d6", damageType: "fire", group: { kind: "rays", count: 3 },
    description: "Fire three separately aimed rays, plus one ray per slot level above 2nd.",
  },
  mass_healing_word: {
    key: "mass_healing_word", name: "Mass Healing Word", level: 3, school: "evocation",
    classes: ["cleric"], castingTime: "bonus action", range: "60 feet", duration: "Instantaneous", requiresSight: true,
    resolution: "heal", heal: "1d4", upcastDice: 1, group: { kind: "selected", count: 6 },
    description: "Heal up to six creatures you can see. Undead and constructs are unaffected.",
  },
  mass_cure_wounds: {
    key: "mass_cure_wounds", name: "Mass Cure Wounds", level: 5, school: "evocation",
    classes: ["bard", "cleric", "druid"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    resolution: "heal", heal: "3d8", upcastDice: 1, areaRadiusFeet: 30, group: { kind: "selected", count: 6 },
    description: "Choose up to six creatures in a 30-foot radius to heal. Undead and constructs are unaffected.",
  },
  chain_lightning: {
    key: "chain_lightning", name: "Chain Lightning", level: 6, school: "evocation",
    classes: ["sorcerer", "wizard"], castingTime: "action", range: "150 feet", duration: "Instantaneous", requiresSight: true,
    resolution: "save", saveAbility: "dex", damage: "10d8", damageType: "lightning", halfOnSave: true,
    group: { kind: "chain", count: 4, jumpFeet: 30 },
    description: "Lightning strikes a visible creature, then jumps to up to three other creatures within 30 feet of the first. Upcasting adds jumps.",
  },
  hold_person: {
    key: "hold_person", name: "Hold Person", level: 2, school: "enchantment",
    classes: ["bard", "cleric", "druid", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "60 feet",
    duration: "Concentration, up to 1 minute", requiresSight: true,
    resolution: "condition", saveAbility: "wis", concentration: { spell: "hold_person", rounds: 10 },
    condition: { spell: "hold_person", default: "paralyzed", rounds: 10, humanoidOnly: true },
    group: { kind: "cluster", count: 1, spreadFeet: 30 },
    description: "Paralyze a visible humanoid that fails a Wisdom save. Upcast to hold more humanoids.",
  },
  hold_monster: {
    key: "hold_monster", name: "Hold Monster", level: 5, school: "enchantment",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "90 feet",
    duration: "Concentration, up to 1 minute", requiresSight: true,
    resolution: "condition", saveAbility: "wis", concentration: { spell: "hold_monster", rounds: 10 },
    condition: { spell: "hold_monster", default: "paralyzed", rounds: 10 },
    group: { kind: "cluster", count: 1, spreadFeet: 30 },
    description: "Paralyze a visible creature that fails a Wisdom save. Undead are unaffected.",
  },
  blindness_deafness: {
    key: "blindness_deafness", name: "Blindness/Deafness", level: 2, school: "necromancy",
    classes: ["bard", "cleric", "sorcerer", "wizard"], castingTime: "action", range: "30 feet",
    duration: "1 minute", requiresSight: true, resolution: "condition", saveAbility: "con",
    condition: { spell: "blindness_deafness", default: "blinded", rounds: 10 },
    group: { kind: "cluster", count: 1 },
    description: "Blind or deafen a visible creature that fails a Constitution save. Upcast to affect more creatures.",
  },
  power_word_stun: {
    key: "power_word_stun", name: "Power Word Stun", level: 8, school: "enchantment",
    classes: ["bard", "sorcerer", "warlock", "wizard"], castingTime: "action", range: "60 feet",
    duration: "Instantaneous", requiresSight: true, resolution: "condition", saveAbility: "con",
    condition: { spell: "power_word_stun", default: "stunned", startingHpLimit: 150 },
    group: { kind: "selected", count: 1 },
    description: "Stun a visible creature with 150 or fewer hit points. It can make a Constitution save at the end of each turn.",
  },
  lesser_restoration: {
    key: "lesser_restoration", name: "Lesser Restoration", level: 2, school: "abjuration",
    classes: ["bard", "cleric", "druid", "paladin", "ranger"], castingTime: "action", range: "touch",
    duration: "Instantaneous", resolution: "restore", restores: ["blinded", "deafened", "paralyzed", "poisoned"],
    description: "Touch a creature to end one supported condition: blinded, deafened, paralyzed, or poisoned.",
  },
  heal: {
    key: "heal", name: "Heal", level: 6, school: "evocation",
    classes: ["cleric", "druid"], castingTime: "action", range: "60 feet", requiresSight: true,
    duration: "Instantaneous", resolution: "heal", fixedHealing: { amount: 70, perSlot: 10 }, restores: ["blinded", "deafened"],
    description: "Restore 70 hit points and end blindness and deafness. Add 10 hit points per higher slot. Undead and constructs are unaffected.",
  },
  protection_from_poison: {
    key: "protection_from_poison", name: "Protection from Poison", level: 2, school: "abjuration",
    classes: ["cleric", "druid", "paladin", "ranger"], castingTime: "action", range: "touch",
    duration: "1 hour", resolution: "ward",
    description: "Neutralize poison, grant resistance to poison damage, and grant advantage on saves against becoming poisoned.",
  },
  protection_from_energy: {
    key: "protection_from_energy", name: "Protection from Energy", level: 3, school: "abjuration",
    classes: ["cleric", "druid", "ranger", "sorcerer", "wizard"], castingTime: "action", range: "touch",
    duration: "Concentration, up to 1 hour", resolution: "ward", concentration: { spell: "protection_from_energy", rounds: 600 },
    description: "Grant a willing creature resistance to acid, cold, fire, lightning, or thunder damage.",
  },
  ice_storm: {
    key: "ice_storm", name: "Ice Storm", level: 4, school: "evocation",
    classes: ["druid", "sorcerer", "wizard"], castingTime: "action", range: "300 feet", duration: "Instantaneous",
    resolution: "save", saveAbility: "dex", damage: "2d8", damageType: "bludgeoning", halfOnSave: true, upcastDice: 1,
    areaRadiusFeet: 20, secondaryAreaDamage: { type: "cold", dice: "4d6" }, areaDifficultTerrain: true,
    description: "Hail deals bludgeoning and cold damage. It leaves difficult terrain until the end of your next turn.",
  },
  flame_strike: {
    key: "flame_strike", name: "Flame Strike", level: 5, school: "evocation",
    classes: ["cleric"], castingTime: "action", range: "60 feet", duration: "Instantaneous",
    resolution: "save", saveAbility: "dex", damage: "4d6", damageType: "fire", halfOnSave: true, upcastDice: 1,
    areaRadiusFeet: 10, secondaryAreaDamage: { type: "radiant", dice: "4d6", chooseUpcast: true },
    description: "A column deals fire and radiant damage. When upcast, choose which damage type gains dice.",
  },
};

/** SRD spell slots for full casters (wizard, cleric), indexed by level - 1. */
const FULL_CASTER_SLOTS: readonly number[][] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** SRD spell slots for half casters, indexed by level - 1. */
const HALF_CASTER_SLOTS: readonly number[][] = [
  [],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

function clampLevel(level: number): number {
  return Math.min(20, Math.max(1, Math.floor(level) || 1));
}

/** Which ability powers a class's spells, or null for non-casters. */
export function castingAbilityFor(className: ClassName): Ability | null {
  return CLASS_PRESETS[className].spellcasting ?? null;
}

/** Maximum spell slots per spell level for a class at a level. */
export function spellSlotsFor(className: ClassName, level: number): number[] {
  if (!castingAbilityFor(className)) return [];
  const classLevel = clampLevel(level);
  if (className === "warlock") {
    const rank = Math.min(5, Math.ceil(classLevel / 2));
    const count = classLevel === 1 ? 1 : classLevel < 11 ? 2 : classLevel < 17 ? 3 : 4;
    return [...Array<number>(rank - 1).fill(0), count];
  }
  const table = className === "ranger" || className === "paladin" ? HALF_CASTER_SLOTS : FULL_CASTER_SLOTS;
  return [...table[classLevel - 1]];
}

const KNOWN_SPELL_LIMITS: Partial<Record<ClassName, readonly number[]>> = {
  bard: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
  sorcerer: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
};

/** Highest spell level the class can currently cast (0 when none). */
export function maxSpellLevelFor(className: ClassName, level: number): number {
  return spellSlotsFor(className, level).length;
}

/** Spells this class knows at a level, granted automatically for now. */
export function knownSpellsFor(className: ClassName, level: number): Spell[] {
  return [...cantripsFor(className, level), ...preparableSpellsFor(className, level), ...mysticArcanumSpells({ className, level })];
}

export function cantripLimit(className: ClassName, level: number): number {
  if (className === "paladin" || className === "ranger" || maxSpellLevelFor(className, level) <= 0) return 0;
  const base = className === "sorcerer" ? 4 : className === "wizard" || className === "cleric" ? 3 : 2;
  return base + Number(level >= 4) + Number(level >= 10);
}

export function cantripOptions(className: ClassName, lineage?: Lineage): Spell[] {
  const racial = highElfCantrip(lineage);
  return SPELL_KEYS.map((key) => SPELLS[key])
    .filter((spell) => spell.classes.includes(className) && spell.level === 0 &&
      (!lineage || spell.key !== "toll_the_dead") && spell.key !== racial);
}

/** Default cantrips for a character with no explicit selection. */
export function cantripsFor(className: ClassName, level: number): Spell[] {
  return cantripOptions(className).slice(0, cantripLimit(className, level));
}

/** Leveled spells of the class a character could prepare right now. */
export function preparableSpellsFor(
  className: ClassName,
  level: number,
): Spell[] {
  const highest = maxSpellLevelFor(className, level);
  if (highest <= 0) return [];
  return SPELL_KEYS.map((key) => SPELLS[key]).filter(
    (spell) =>
      spell.classes.includes(className) &&
      spell.level > 0 &&
      spell.level <= highest,
  );
}

/** Everything preparing and casting spells needs from a character sheet. */
export interface SpellPreparer {
  className: ClassName;
  level: number;
  abilities: Record<Ability, number>;
  lineage?: Lineage;
  preparedSpells?: SpellKey[];
  cantrips?: SpellKey[];
  divineDomain?: Character["divineDomain"];
}

const lifeDomainSpellKeys = ["bless", "cure_wounds", "lesser_restoration", "beacon_of_hope", "death_ward", "mass_cure_wounds"] as const;

export function domainSpellsFor(character: Pick<SpellPreparer, "className" | "level" | "divineDomain">): Spell[] {
  if (character.className !== "cleric" || character.divineDomain !== "life") return [];
  const maximum = maxSpellLevelFor(character.className, character.level);
  return lifeDomainSpellKeys.map((key) => SPELLS[key]).filter(({ level }) => level <= maximum);
}

export function selectableSpellsFor(character: SpellPreparer): Spell[] {
  const domain = new Set(domainSpellsFor(character).map(({ key }) => key));
  return preparableSpellsFor(character.className, character.level).filter(({ key }) => !domain.has(key));
}

/**
 * Limits for the engine's leveled spell selection, before catalog availability.
 */
export function maxPreparedSpells(character: SpellPreparer): number {
  const ability = castingAbilityFor(character.className);
  if (!ability) return 0;
  const level = clampLevel(character.level);
  const known = KNOWN_SPELL_LIMITS[character.className]?.[level - 1];
  if (known !== undefined) return known;
  const effectiveLevel = character.className === "paladin" ? Math.floor(level / 2) : level;
  if (!effectiveLevel) return 0;
  return Math.max(
    1,
    effectiveLevel + abilityModifier(character.abilities[ability]),
  );
}

/** The practical preparation cap, limited by the class's current spell list. */
export function prepareCapFor(character: SpellPreparer): number {
  return Math.min(
    maxPreparedSpells(character),
    selectableSpellsFor(character).length,
  );
}

/**
 * Keeps a prepared list legal: unknown or too-high-level spells are dropped,
 * duplicates collapse, and an empty list is filled with defaults. Existing
 * choices are never replaced, so a player's selection survives level-ups.
 */
export function normalizePreparedSpells<T extends SpellPreparer>(
  character: T,
): T {
  const options = selectableSpellsFor(character).map((spell) => spell.key);
  const cap = prepareCapFor(character);
  const chosen = [
    ...new Set(
      (character.preparedSpells ?? []).filter((key) => options.includes(key)),
    ),
  ].slice(0, cap);
  if (chosen.length === 0) {
    chosen.push(...options.slice(0, cap));
  }
  return { ...character, preparedSpells: chosen };
}

/** Cantrips plus the prepared leveled spells, ready to display or cast. */
export function characterSpells(character: SpellPreparer): Spell[] {
  const highElf = highElfCantrip(character.lineage);
  const racial = highElf ? [SPELLS[highElf]] : [];
  if (castingAbilityFor(character.className) === null) return racial;
  const prepared = new Set(normalizePreparedSpells(character).preparedSpells);
  const leveled = preparableSpellsFor(
    character.className,
    character.level,
  ).filter((spell) => prepared.has(spell.key));
  const options = cantripOptions(character.className, character.lineage);
  const limit = cantripLimit(character.className, character.level);
  const cantrips = character.cantrips ? options.filter(({ key }) => character.cantrips!.includes(key)).slice(0, limit)
    : options.slice(0, limit);
  // Older high elves may have selected Light as a class cantrip before it was granted separately.
  if (highElf && character.cantrips?.includes(highElf) && cantrips.length < limit) {
    const replacement = options.find(({ key }) => !cantrips.some((cantrip) => cantrip.key === key));
    if (replacement) cantrips.push(replacement);
  }
  return [...racial, ...cantrips, ...leveled, ...domainSpellsFor(character), ...mysticArcanumSpells(character)];
}

const MYSTIC_ARCANUM_SPELLS = ["circle_of_death", "finger_of_death", "power_word_stun", "power_word_kill"] as const;

/** The supported Warlock arcanum at each rank is granted outside the Pact Magic list. */
export function mysticArcanumSpells({ className, level }: Pick<SpellPreparer, "className" | "level">): Spell[] {
  if (className !== "warlock" || level < 11) return [];
  return MYSTIC_ARCANUM_SPELLS.slice(0, 1 + Math.floor((level - 11) / 2)).map((key) => SPELLS[key]);
}

export function mysticArcanumStatus(character: Pick<Character, "className" | "level" | "supplies">, spell: Spell):
  "available" | "spent" | null {
  if (!mysticArcanumSpells(character).some(({ key }) => key === spell.key)) return null;
  return character.supplies?.arcanumSpent?.includes(spell.level) ? "spent" : "available";
}

export type PrepareSpellsResult<T> =
  | { ok: true; character: T }
  | { ok: false; error: string };

/**
 * Replaces a caster's prepared leveled spells. Unknown, too-high-level and
 * duplicate picks are rejected, as is preparing more than the class allows.
 */
export function prepareSpells<T extends SpellPreparer>(
  character: T,
  spells: SpellKey[],
  cantrips?: SpellKey[],
): PrepareSpellsResult<T> {
  if (castingAbilityFor(character.className) === null) {
    return {
      ok: false,
      error: `${character.className} does not prepare spells.`,
    };
  }
  const options = preparableSpellsFor(
    character.className,
    character.level,
  ).map((spell) => spell.key);
  if (new Set(spells).size !== spells.length) {
    return { ok: false, error: "Choose each spell only once." };
  }
  const domain = new Set(domainSpellsFor(character).map(({ key }) => key));
  spells = spells.filter((key) => !domain.has(key));
  for (const key of spells) {
    if (!options.includes(key)) {
      const spell = SPELLS[key];
      return {
        ok: false,
        error: `${spell?.name ?? key} cannot be prepared at this level.`,
      };
    }
  }
  const cap = prepareCapFor(character);
  if (spells.length > cap) {
    return {
      ok: false,
      error: `This character can prepare at most ${cap} spell${cap === 1 ? "" : "s"}.`,
    };
  }
  if (spells.length === 0 && cap > 0) {
    return { ok: false, error: "Prepare at least one spell." };
  }
  if (cantrips !== undefined && !validCantripSelection(character, cantrips)) {
    return { ok: false, error: `Choose up to ${cantripLimit(character.className, character.level)} different cantrips available to this character.` };
  }
  const ordered = SPELL_KEYS.filter((key) => spells.includes(key));
  return { ok: true, character: { ...character, preparedSpells: ordered, ...(cantrips && { cantrips }) } };
}

export function validCantripSelection(character: SpellPreparer, cantrips: SpellKey[]): boolean {
  const options = cantripOptions(character.className, character.lineage);
  const legacyRacial = character.lineage?.key === "high_elf" && !character.lineage.cantrip ? highElfCantrip(character.lineage) : undefined;
  return cantrips.length > 0 && cantrips.length <= cantripLimit(character.className, character.level) &&
    new Set(cantrips).size === cantrips.length && cantrips.every((key) => key === legacyRacial || options.some((spell) => spell.key === key));
}
/** Everything spellcasting needs from a character sheet. */
export interface SpellCaster {
  className: ClassName;
  level: number;
  abilities: Record<Ability, number>;
  proficiencyBonus: number;
  slotsUsed: number[];
  supplies?: CharacterSupplies;
  lineage?: Lineage;
}

/** Base slots plus slots created until the next long rest. */
export function spellSlotCapacity(character: Pick<SpellCaster, "className" | "level" | "supplies">): number[] {
  const base = spellSlotsFor(character.className, character.level);
  const created = character.className === "sorcerer" ? character.supplies?.createdSpellSlots : undefined;
  if (!created?.some(Boolean)) return base;
  return Array.from({ length: Math.max(base.length, created.length) }, (_, index) =>
    (base[index] ?? 0) + (created[index] ?? 0));
}

/** The ability modifier used for this character's spells. */
export function spellcastingModifier(character: SpellCaster, spell?: Pick<Spell, "key">): number | null {
  if (spell && spell.key === highElfCantrip(character.lineage)) return abilityModifier(character.abilities.int);
  const ability = castingAbilityFor(character.className);
  if (!ability || maxSpellLevelFor(character.className, character.level) === 0) return null;
  return abilityModifier(character.abilities[ability]);
}

export function spellSaveDC(character: SpellCaster, spell?: Pick<Spell, "key">): number | null {
  const modifier = spellcastingModifier(character, spell);
  if (modifier === null) return null;
  return 8 + character.proficiencyBonus + modifier;
}

export function spellAttackBonus(character: SpellCaster, spell?: Pick<Spell, "key">): number | null {
  const modifier = spellcastingModifier(character, spell);
  if (modifier === null) return null;
  return character.proficiencyBonus + modifier;
}

/** Cantrip damage dice multiply at levels 5, 11 and 17. */
export function cantripDiceMultiplier(characterLevel: number): number {
  const level = clampLevel(characterLevel);
  return 1 + (level >= 5 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
}

export function spellTargetCount(spell: Spell, casterLevel: number, slotLevel: number): number {
  const group = spell.group;
  if (!group) return 1;
  if (group.kind === "darts" || group.kind === "chain" || group.kind === "cluster" || spell.extraTargetsOnUpcast) {
    return group.count + Math.max(0, slotLevel - spell.level);
  }
  if (group.kind !== "rays") return group.count;
  return spell.level === 0 ? group.count * cantripDiceMultiplier(casterLevel)
    : group.count + Math.max(0, slotLevel - spell.level);
}

function diceExpression(
  base: string,
  extraDice: number,
  flatModifier: number,
): string {
  const parsed = parseDice(base);
  if (!parsed) {
    throw new Error(`Invalid spell dice expression "${base}".`);
  }
  const count = Math.max(1, parsed.count + extraDice);
  return `${count}d${parsed.sides}${formatModifier(
    parsed.modifier + flatModifier,
  )}`;
}

/**
 * Damage dice for a cast, accounting for cantrip scaling and upcasting.
 * Returns null for spells that do not deal damage.
 */
export function spellDamageExpression(
  spell: Spell,
  casterLevel: number,
  slotLevel: number,
): string | null {
  if (!spell.damage) return null;
  if (spell.group?.kind === "darts") {
    const base = parseDice(spell.damage);
    if (!base) throw new Error(`Invalid dart dice expression "${spell.damage}".`);
    const additionalDarts = spellTargetCount(spell, casterLevel, slotLevel) - 1;
    return diceExpression(spell.damage, base.count * additionalDarts, base.modifier * additionalDarts);
  }
  const extra =
    spell.level === 0 && spell.group?.kind !== "rays"
      ? ((parseDice(spell.damage)?.count ?? 1) *
          (cantripDiceMultiplier(casterLevel) - 1))
      : Math.max(0, slotLevel - spell.level) * (spell.upcastDice ?? 0);
  return diceExpression(spell.damage, extra, Math.max(0, slotLevel - spell.level) * (spell.upcastFlat ?? 0));
}

export function spellDamageRoll(
  spell: Spell,
  casterLevel: number,
  slotLevel: number,
  rng: Rng = defaultRng,
): Roll | null {
  const expression = spellDamageExpression(spell, casterLevel, slotLevel);
  if (!expression) return null;
  return rollExpression(expression, rng);
}

export function spellDartRolls(spell: Spell, casterLevel: number, slotLevel: number, rng: Rng) {
  const damageRoll = spellDamageRoll(spell, casterLevel, slotLevel, rng)!;
  const expression = spell.damage!;
  const { count, modifier } = parseDice(expression)!;
  const { sides } = damageRoll;
  const rolls = Array.from({ length: damageRoll.count / count }, (_, index): Roll => {
    const faces = damageRoll.rolls.slice(index * count, (index + 1) * count);
    return { expression, count, sides, modifier, rolls: faces, total: faces.reduce((sum, face) => sum + face, modifier) };
  });
  return { damageRoll, rolls };
}

export function areaUpcastDamageTypes(spell: Spell, slotLevel: number): DamageType[] {
  return spell.secondaryAreaDamage?.chooseUpcast && spell.damageType && slotLevel > spell.level
    ? [spell.damageType, spell.secondaryAreaDamage.type] : [];
}

export function spellAreaDamageExpressions(spell: Spell, casterLevel: number, slotLevel: number, upcastType?: DamageType) {
  const secondary = spell.secondaryAreaDamage;
  const upcastSecondary = secondary?.chooseUpcast && upcastType === secondary.type;
  const primary = spellDamageExpression(upcastSecondary ? { ...spell, upcastDice: 0 } : spell, casterLevel, slotLevel);
  if (!primary || !spell.damageType) return [];
  const damage = [{ type: spell.damageType, expression: primary }];
  if (secondary) {
    const extra = upcastSecondary ? Math.max(0, slotLevel - spell.level) * (spell.upcastDice ?? 0) : 0;
    damage.push({ type: secondary.type, expression: diceExpression(secondary.dice, extra, 0) });
  }
  return damage;
}

export function spellHealingExpression(
  spell: Spell,
  slotLevel: number,
  castingModifier: number,
): string | null {
  if (spell.fixedHealing) return String(spell.fixedHealing.amount + Math.max(0, slotLevel - spell.level) * spell.fixedHealing.perSlot);
  if (!spell.heal) return null;
  const extra = Math.max(0, slotLevel - spell.level) * (spell.upcastDice ?? 0);
  return diceExpression(spell.heal, extra, castingModifier);
}

export function spellTemporaryHpExpression(spell: Spell, slotLevel: number): string | null {
  const temporary = spell.temporaryHp;
  if (!temporary) return null;
  return diceExpression(temporary.dice, 0, Math.max(0, slotLevel - spell.level) * temporary.upcastBonus);
}

/** Healing dice for a cast, adding the caster's spellcasting modifier. */
export function spellHealingRoll(
  spell: Spell,
  slotLevel: number,
  castingModifier: number,
  rng: Rng = defaultRng,
  maximize = false,
): Roll | null {
  const expression = spellHealingExpression(spell, slotLevel, castingModifier);
  if (!expression) return null;
  return spell.fixedHealing ? fixedRoll(Number(expression)) : rollExpression(expression, maximize ? () => 1 - Number.EPSILON : rng);
}

/** Slots still available at a spell level. */
export function remainingSlots(
  character: SpellCaster,
  spellLevel: number,
): number {
  const max = spellSlotCapacity(character)[spellLevel - 1] ?? 0;
  return Math.max(0, max - (character.slotsUsed[spellLevel - 1] ?? 0));
}

export function shieldSpellSlots(character: SpellCaster & SpellPreparer): number[] {
  if (!characterSpells(character).some(({ key }) => key === "shield")) return [];
  return spellSlotCapacity(character)
    .map((_, index) => index + 1)
    .filter((level) => remainingSlots(character, level) > 0);
}

export type SpendSlotResult<T> =
  | { ok: true; character: T; remaining: number }
  | { ok: false; error: string };

export function spendMysticArcanum(character: Character, spell: Spell, level: number): SpendSlotResult<Character> {
  if (level !== spell.level) return { ok: false, error: "Mystic Arcanum can only be cast at its own spell level." };
  const status = mysticArcanumStatus(character, spell);
  if (!status) return { ok: false, error: "This spell is not one of your Mystic Arcanum." };
  if (status === "spent") return { ok: false, error: "This Mystic Arcanum is spent until you finish a long rest." };
  const supplies = characterSupplies(character);
  return {
    ok: true,
    character: { ...character, supplies: { ...supplies, revision: supplies.revision + 1,
      arcanumSpent: [...(supplies.arcanumSpent ?? []), spell.level] } },
    remaining: 0,
  };
}

/** Marks one slot of the given level as spent. */
export function spendSpellSlot<T extends SpellCaster>(
  character: T,
  spellLevel: number,
): SpendSlotResult<T> {
  const max = spellSlotCapacity(character)[spellLevel - 1] ?? 0;
  if (max <= 0) {
    return {
      ok: false,
      error: `${character.className} has no level ${spellLevel} spell slots yet.`,
    };
  }
  const used = character.slotsUsed[spellLevel - 1] ?? 0;
  if (used >= max) {
    return {
      ok: false,
      error: `No level ${spellLevel} spell slots remain. Take a ${character.className === "warlock" ? "short or long" : "long"} rest to recover them.`,
    };
  }

  const slotsUsed = Array.from(
    { length: Math.max(character.slotsUsed.length, spellLevel) },
    (_, index) => character.slotsUsed[index] ?? 0,
  );
  slotsUsed[spellLevel - 1] = used + 1;

  return {
    ok: true,
    character: { ...character, slotsUsed },
    remaining: max - used - 1,
  };
}

/** A long rest clears every expended slot. */
export function restoreSpellSlots<T extends { slotsUsed: number[] }>(
  character: T,
): T {
  return { ...character, slotsUsed: [] };
}
