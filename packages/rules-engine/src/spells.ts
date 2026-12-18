/**
 * A compact, SRD-compatible spell list. Cantrips are unlimited; leveled spells
 * spend spell slots that a long rest restores. Resolution is deliberately
 * narrow: attacks, saves, automatic damage and healing are rolled here, while
 * utility spells are left to the DM's narration.
 */

import type { Ability, Character, CharacterSupplies, ClassName, CombatConcentration, DamageType, Lineage, RestorableCondition, SpellCondition } from "@dnd/shared";
import { characterSupplies, SPELL_KEYS, SustainedSpellKeySchema, type SpellKey } from "@dnd/shared";
import { hasHalflingLuck, highElfCantrip } from "./lineages";
import { isDevotion } from "./martial";
import {
  abilityModifier,
  abilityCheck,
  defaultRng,
  fixedRoll,
  formatModifier,
  parseDice,
  rollExpression,
  type Rng,
  type Roll,
} from "./dice";
import { CLASS_PRESETS } from "./character";
import { jackOfAllTradesBonus } from "./skills";
import type { DirectionalArea } from "./encounter-layout";

export { SPELL_KEYS, type SpellKey };

export type SpellResolution = "attack" | "save" | "auto" | "heal" | "restore" | "stabilize" | "ward" | "condition" | "teleport" | "kill" | "utility" | "revive" | "dispel";

export const EXPLORATION_CANTRIP_EFFECTS = {
  weather: { label: "Forecast local weather", rule: "A harmless sensory sign within range reveals the local weather for the next 24 hours. The sign lasts 1 round." },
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

interface ExplorationMagic {
  spell: import("@dnd/shared").ExplorationSpellKey;
  castingMinutes: 0 | 1 | 10 | 60 | 70 | 480 | 720 | 1440;
  durationMinutes: number;
  untilDispelled?: true;
  extraMinutesPerSlot?: number;
  anchored?: true;
  recipientLimit?: number;
  concentration?: true;
  component?: string;
  targetLabel: string;
}

export interface Spell {
  key: SpellKey;
  name: string;
  /** 0 for cantrips, 1-9 for leveled spells. */
  level: number;
  school: string;
  classes: ClassName[];
  castingTime: "action" | "bonus action" | "reaction" | "1 minute" | "10 minutes" | "1 hour" | "8 hours" | "12 hours" | "24 hours";
  range: string;
  duration: string;
  requiresSight?: boolean;
  concentration?: { spell: CombatConcentration["spell"]; rounds: number };
  /** Radius about a chosen position in a positioned encounter. */
  areaRadiusFeet?: number;
  areaRadiusPerSlot?: number;
  areaEffect?: { spell: import("@dnd/shared").SpellArea["spell"]; rounds: number; upcastRadiusFeet?: number };
  areaShape?: { kind: "wall"; length: number } | { kind: "storm" } | { kind: "meteors" };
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
  twinned?: true;
  resolution: SpellResolution;
  explorationEffects?: readonly ExplorationCantripEffect[];
  ritual?: ExplorationMagic;
  exploration?: ExplorationMagic;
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
  revival?: { minutesSinceDeath: number; castingMinutes: number; fullHp?: true; penalty?: true; component: string };
  /** Extra damage or healing dice per slot level above the spell's level. */
  upcastDice?: number;
  upcastFlat?: number;
  description: string;
}

/** The combat picker needs an explicit target and an implemented resolution. */
export function supportsCombatSpell(spell: Spell): boolean {
  return (spell.castingTime === "action" || spell.castingTime === "bonus action") && spell.resolution !== "utility" &&
    spell.resolution !== "revive" && spell.key !== "spiritual_weapon" && !SustainedSpellKeySchema.safeParse(spell.key).success &&
    (!spell.exploration || ["true_seeing", "mage_armor", "false_life", "jump"].includes(spell.key)) &&
    (!spell.concentration || spell.resolution === "ward" || spell.resolution === "condition" || spell.key === "ray_of_enfeeblement") &&
    (Boolean(spell.directionalArea) || spell.range === "self" || !spell.range.startsWith("self"));
}

export function spellUsesZones(spell?: Spell): boolean {
  return Boolean(spell?.areaRadiusFeet || spell?.areaShape || spell?.directionalArea || spell?.teleport ||
    spell?.key === "dancing_lights" || spell?.key === "minor_illusion");
}

const silentSpells = new Set<SpellKey>(["hypnotic_pattern", "minor_illusion", "true_strike", "counterspell", "mislead"]);

const druidMaterials = new Set<SpellKey>([
  "flame_blade", "heat_metal", "sunbeam", "flaming_sphere", "gust_of_wind", "goodberry", "heroes_feast",
  "regenerate", "enhance_ability", "reincarnate", "awaken", "scrying", "planar_binding", "control_water",
  "control_weather", "move_earth", "conjure_elemental", "conjure_woodland_beings", "sleet_storm", "wall_of_fire",
  "wall_of_thorns", "wind_wall", "animal_friendship", "antipathy_sympathy", "plane_shift", "wind_walk",
  "pass_without_trace", "jump", "hallucinatory_terrain", "stone_shape", "moonbeam", "spike_growth", "insect_plague",
  "confusion", "feeblemind", "create_or_destroy_water", "foresight", "find_the_path", "locate_creature", "locate_object",
  "freedom_of_movement", "true_resurrection", "greater_restoration", "animal_messenger", "locate_animals_or_plants",
  "water_breathing", "water_walk", "detect_poison_and_disease", "darkvision", "stoneskin", "barkskin", "polymorph",
  "shapechange", "earthquake", "reverse_gravity", "wall_of_stone", "longstrider", "mending", "resistance",
  "shillelagh", "sunburst", "hold_person", "ice_storm",
]);
const costlyDruidMaterials = new Set<SpellKey>(["heroes_feast", "reincarnate", "awaken", "scrying", "planar_binding",
  "plane_shift", "find_the_path", "true_resurrection", "greater_restoration", "stoneskin", "shapechange"]);

type SpellUser = Pick<Character, "className" | "level">;

export function canCastInForm(caster: SpellUser, form: Pick<NonNullable<import("@dnd/shared").Combatant["wildShape"]>, "form" | "magic"> | undefined, spell: Spell) {
  if (!form) return true;
  if (form.magic || caster.className !== "druid" || caster.level < 18 || !spell.classes.includes("druid")) return false;
  return !(caster.level >= 20 ? costlyDruidMaterials : druidMaterials).has(spell.key);
}

export function hasVerbalComponent(spell: Spell, caster?: SpellUser): boolean {
  if (caster?.className === "druid" && caster.level >= 20 && spell.classes.includes("druid")) return false;
  return !silentSpells.has(spell.key) && spell.key !== "illusory_script";
}

const ritualCastingClasses = new Set<ClassName>(["bard", "cleric", "druid", "wizard"]);
export const SCENE_MAGIC_SPELLS = new Set<SpellKey>(["speak_with_dead", "remove_curse", "greater_restoration", "dispel_magic"]);

export function hasPactChain(character: Pick<Character, "className"> & Partial<Pick<Character, "level" | "supplies">>): boolean {
  return character.className === "warlock" && (character.level ?? 0) >= 3 && Boolean(character.supplies?.pactChain);
}

export function canCastAsRitual(character: Parameters<typeof hasPactChain>[0], spell: Spell): boolean {
  if (character.className === "wizard" && character.supplies?.spellbookLost) return false;
  return Boolean(spell.ritual && (ritualCastingClasses.has(character.className) || (spell.key === "find_familiar" && hasPactChain(character)) ||
    (hasBookOfAncientSecrets(character) && (spell.classes.includes("warlock") || character.supplies?.ancientRituals?.includes(spell.key)))));
}

export function spellRangeFeet(spell: Spell): number | null {
  if (spell.range === "sight") return Infinity;
  if (spell.range === "touch") return 5;
  if (spell.range === "self") return 0;
  if (spell.range === "1 mile") return 5280;
  const feet = /^(\d+) feet$/.exec(spell.range);
  return feet ? Number(feet[1]) : null;
}

export const SPELLS: Record<SpellKey, Spell> = {
  antimagic_field: {
    key: "antimagic_field", name: "Antimagic Field", level: 8, school: "abjuration", classes: ["cleric", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 hour", resolution: "ward", areaRadiusFeet: 10,
    concentration: { spell: "antimagic_field", rounds: 600 }, areaEffect: { spell: "antimagic_field", rounds: 600 },
    description: "A movable 10-foot sphere suppresses spells and magical effects without ending their durations.",
  },
  astral_projection: {
    key: "astral_projection", name: "Astral Projection", level: 9, school: "necromancy", classes: ["cleric", "warlock", "wizard"],
    castingTime: "1 hour", range: "10 feet", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "astral_projection", castingMinutes: 60, durationMinutes: 0, untilDispelled: true,
      targetLabel: "Projection departure point", component: "a 1,000 gp jacinth and a 100 gp ornate silver bar per traveler, consumed" },
    description: "Project yourself and up to eight willing creatures onto the Astral Plane, leaving bodies behind in suspended animation.",
  },
  contingency: {
    key: "contingency", name: "Contingency", level: 6, school: "evocation", classes: ["wizard"],
    castingTime: "10 minutes", range: "self", duration: "10 days", resolution: "utility",
    exploration: { spell: "contingency", castingMinutes: 10, durationMinutes: 14400,
      targetLabel: "Caster", component: "a 1,500 gp ivory statuette of the caster decorated with gems" },
    description: "Spend both slots to set a qualifying spell that takes effect on you the first time its stated circumstance occurs within 10 days.",
  },
  magic_jar: {
    key: "magic_jar", name: "Magic Jar", level: 6, school: "necromancy", classes: ["wizard"],
    castingTime: "1 minute", range: "self", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "magic_jar", castingMinutes: 1, durationMinutes: 0, untilDispelled: true,
      targetLabel: "Caster's body", component: "a gem, crystal, reliquary, or ornamental container worth at least 500 gp" },
    description: "Leave your body and use a container to attempt to possess a humanoid. Your original body remains catatonic.",
  },
  flame_blade: {
    key: "flame_blade", name: "Flame Blade", level: 2, school: "evocation", classes: ["druid"],
    castingTime: "bonus action", range: "self", duration: "Concentration, up to 10 minutes", resolution: "attack", attackType: "melee",
    concentration: { spell: "flame_blade", rounds: 100 }, damage: "3d6", damageType: "fire",
    description: "Conjure a fiery blade in a free hand. Use an action for a melee spell attack dealing 3d6 fire damage plus 1d6 per two higher slot levels. It lights the area; if released, evoke it again with a bonus action.",
  },
  vampiric_touch: {
    key: "vampiric_touch", name: "Vampiric Touch", level: 3, school: "necromancy", classes: ["warlock", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 minute", resolution: "attack", attackType: "melee",
    concentration: { spell: "vampiric_touch", rounds: 10 }, damage: "3d6", damageType: "necrotic", upcastDice: 1,
    description: "Make a melee spell attack that deals 3d6 necrotic damage and restores HP equal to half the damage dealt. Repeat as an action while concentrating.",
  },
  arcane_sword: {
    key: "arcane_sword", name: "Arcane Sword", level: 7, school: "evocation", classes: ["bard", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "attack", attackType: "melee",
    concentration: { spell: "arcane_sword", rounds: 10 }, damage: "3d10", damageType: "force",
    description: "Place a blade of force and make a melee spell attack within 5 feet of it for 3d10 force damage. On your later turns, move it up to 20 feet and repeat the attack as a bonus action. Requires a miniature platinum sword worth 250 gp.",
  },
  heat_metal: {
    key: "heat_metal", name: "Heat Metal", level: 2, school: "transmutation", classes: ["bard", "druid"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "save", saveAbility: "con",
    concentration: { spell: "heat_metal", rounds: 10 }, damage: "2d8", damageType: "fire", upcastDice: 1,
    description: "Heat a visible manufactured metal object. A creature touching it takes fire damage. If it is held or worn, a Constitution save determines whether it is dropped. A holder who retains it has disadvantage on attacks and ability checks until your next turn. Reheat with a bonus action on later turns.",
  },
  call_lightning: {
    key: "call_lightning", name: "Call Lightning", level: 3, school: "conjuration", classes: ["druid"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 10 minutes", resolution: "save", saveAbility: "dex",
    concentration: { spell: "call_lightning", rounds: 100 }, requiresSight: true, areaRadiusFeet: 5,
    damage: "3d10", damageType: "lightning", halfOnSave: true, upcastDice: 1,
    description: "If a storm cloud can fit overhead, strike a point beneath it. Each creature within 5 feet takes 3d10 lightning, half on a Dexterity save. Using an existing outdoor storm adds 1d10. Call down another bolt as an action.",
  },
  sunbeam: {
    key: "sunbeam", name: "Sunbeam", level: 6, school: "evocation", classes: ["druid", "sorcerer", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 minute", resolution: "save", saveAbility: "con",
    concentration: { spell: "sunbeam", rounds: 10 }, directionalArea: { shape: "line", length: 60 },
    damage: "6d8", damageType: "radiant", halfOnSave: true,
    condition: { spell: "sunbeam", default: "blinded", rounds: 1, noRepeatSave: true },
    description: "Fire a 60-foot line of light dealing 6d8 radiant damage and blinding until your next turn. A Constitution save halves damage and prevents blindness. Undead and oozes save at disadvantage. Repeat as an action while the sunlight mote lasts.",
  },
  flaming_sphere: {
    key: "flaming_sphere", name: "Flaming Sphere", level: 2, school: "conjuration", classes: ["druid", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "ward", saveAbility: "dex",
    concentration: { spell: "flaming_sphere", rounds: 10 }, areaEffect: { spell: "flaming_sphere", rounds: 10 }, areaRadiusFeet: 5,
    damage: "2d6", damageType: "fire", halfOnSave: true, upcastDice: 1,
    description: "Place a sphere of fire. Creatures ending their turn within 5 feet save for half damage. Move it up to 30 feet as a bonus action and optionally ram one creature, which immediately makes the save. It sheds bright and dim light.",
  },
  eyebite: {
    key: "eyebite", name: "Eyebite", level: 6, school: "necromancy", classes: ["bard", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 minute", resolution: "condition", saveAbility: "wis",
    concentration: { spell: "eyebite", rounds: 10 },
    description: "A visible creature within 60 feet saves with Wisdom or becomes asleep, panicked, or sickened. Use an action to affect another creature while concentrating. A creature that has saved against this casting cannot be targeted again.",
  },
  gust_of_wind: {
    key: "gust_of_wind", name: "Gust of Wind", level: 2, school: "evocation", classes: ["druid", "sorcerer", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 minute", resolution: "ward", saveAbility: "str",
    concentration: { spell: "gust_of_wind", rounds: 10 }, areaEffect: { spell: "gust_of_wind", rounds: 10 },
    directionalArea: { shape: "line", length: 60 },
    description: "A 60-foot line of wind pushes creatures that start in it up to 15 feet on a failed Strength save. Moving toward you in the line costs double. It disperses gas and can extinguish flames. Redirect it with a bonus action.",
  },
  blink: {
    key: "blink", name: "Blink", level: 3, school: "transmutation", classes: ["sorcerer", "wizard"],
    castingTime: "action", range: "self", duration: "1 minute", resolution: "ward",
    description: "Roll a d20 at the end of each turn. On 11 or higher you vanish into the Ethereal Plane until your next turn, returning near the space you left. Dismiss it as an action.",
  },
  goodberry: {
    key: "goodberry", name: "Goodberry", level: 1, school: "transmutation", classes: ["druid", "ranger"],
    castingTime: "action", range: "touch", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "goodberry", castingMinutes: 0, durationMinutes: 1440, targetLabel: "Batch or bearer of the enchanted berries" },
    description: "Create up to ten berries. Eating one takes an action, restores 1 HP, and nourishes a creature for a day. They lose their magic after 24 hours.",
  },
  heroes_feast: {
    key: "heroes_feast", name: "Heroes’ Feast", level: 6, school: "conjuration", classes: ["cleric", "druid"],
    castingTime: "10 minutes", range: "30 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "heroes_feast", castingMinutes: 70, durationMinutes: 1440, component: "a gem-encrusted bowl worth at least 1,000 gp (consumed)",
      targetLabel: "Place where the group eats for one hour" },
    description: "After ten minutes to conjure the feast and an hour to eat, diners are cured of poison and disease. For 24 hours they gain 2d10 current and maximum HP, poison and fear immunity, and advantage on Wisdom saves.",
  },
  regenerate: {
    key: "regenerate", name: "Regenerate", level: 7, school: "transmutation", classes: ["bard", "cleric", "druid"],
    castingTime: "1 minute", range: "touch", duration: "1 hour", resolution: "utility",
    exploration: { spell: "regenerate", castingMinutes: 1, durationMinutes: 60, targetLabel: "Living hero to regenerate" },
    description: "Restore 4d8 + 15 HP immediately, then 1 HP at the start of each turn or 10 per exploration minute. A severed limb grows back after two minutes or reattaches immediately if held to the stump.",
  },
  enhance_ability: {
    key: "enhance_ability", name: "Enhance Ability", level: 2, school: "transmutation", classes: ["bard", "cleric", "druid", "sorcerer"],
    castingTime: "action", range: "touch", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "enhance_ability", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Willing heroes touched" },
    description: "Grant advantage on checks using one ability. Constitution also grants 2d6 temporary HP, Strength doubles carrying capacity, and Dexterity prevents damage from a fall of 20 feet or less while conscious. Higher slots add one target per level.",
  },
  alter_self: {
    key: "alter_self", name: "Alter Self", level: 2, school: "transmutation", classes: ["sorcerer", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "alter_self", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Your transformed form" },
    description: "Adapt to water, change appearance within the same size and body plan, or grow a magical natural weapon dealing 1d6 damage with +1 to attack and damage. Switch options as an action.",
  },
  reincarnate: {
    key: "reincarnate", name: "Reincarnate", level: 5, school: "transmutation", classes: ["druid"],
    castingTime: "1 hour", range: "touch", duration: "Instantaneous", resolution: "revive",
    revival: { minutesSinceDeath: 14400, castingMinutes: 60, fullHp: true, component: "rare oils and unguents worth at least 1,000 gp (consumed)" },
    description: "Restore a willing soul to a new adult body using remains of a humanoid dead for no more than ten days. Keep class abilities and memories, and replace ancestry traits with the new body's traits.",
  },
  find_familiar: {
    key: "find_familiar", name: "Find Familiar", level: 1, school: "conjuration", classes: ["wizard"],
    castingTime: "1 hour", range: "10 feet", duration: "Instantaneous", resolution: "utility",
    ritual: { spell: "find_familiar", castingMinutes: 60, durationMinutes: 0,
      component: "charcoal, incense, and herbs worth 10 gp (consumed)", targetLabel: "Familiar’s name" },
    description: "Bind one celestial, fey, or fiend spirit in an eligible animal form. It obeys but cannot attack. It can be dismissed temporarily and recalled, or recast to return after being lost or to change form.",
  },
  find_steed: {
    key: "find_steed", name: "Find Steed", level: 2, school: "conjuration", classes: ["paladin"],
    castingTime: "10 minutes", range: "30 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "find_steed", castingMinutes: 10, durationMinutes: 0, targetLabel: "Steed’s name" },
    description: "Bond with one loyal celestial, fey, or fiend mount with at least Intelligence 6. Reciting the spell again summons the same steed at full HP. You can dismiss it or release its bond.",
  },
  awaken: {
    key: "awaken", name: "Awaken", level: 5, school: "transmutation", classes: ["bard", "druid"],
    castingTime: "8 hours", range: "touch", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "awaken", castingMinutes: 480, durationMinutes: 0, component: "an agate worth at least 1,000 gp (consumed)",
      targetLabel: "Eligible beast or plant to awaken" },
    description: "A Huge or smaller beast or plant with Intelligence 3 or lower, or no Intelligence score, gains Intelligence 10 and a language you know. It is charmed by you for 30 days or until your group harms it.",
  },
  faithful_hound: {
    key: "faithful_hound", name: "Faithful Hound", level: 4, school: "conjuration", classes: ["wizard"],
    castingTime: "action", range: "30 feet", duration: "8 hours", resolution: "utility",
    exploration: { spell: "faithful_hound", castingMinutes: 0, durationMinutes: 480, anchored: true, targetLabel: "Visible, unoccupied space for the watchdog" },
    description: "An invisible watchdog that cannot be harmed barks when a Small or larger creature comes within 30 feet without the password. On your turns it can bite a hostile creature within 5 feet for 4d8 piercing. It vanishes if you move more than 100 feet away.",
  },
  contact_other_plane: {
    key: "contact_other_plane", name: "Contact Other Plane", level: 5, school: "divination", classes: ["warlock", "wizard"],
    castingTime: "1 minute", range: "self", duration: "1 minute", resolution: "utility",
    ritual: { spell: "contact_other_plane", castingMinutes: 1, durationMinutes: 0, targetLabel: "Extraplanar entity to question" },
    description: "Make a DC 15 Intelligence save. On success ask up to five questions. Failure deals 6d6 psychic damage and leaves you unable to act or communicate normally until a long rest or Greater Restoration.",
  },
  scrying: {
    key: "scrying", name: "Scrying", level: 5, school: "divination", classes: ["bard", "cleric", "druid", "warlock", "wizard"],
    castingTime: "10 minutes", range: "self", duration: "Concentration, up to 10 minutes", resolution: "utility",
    exploration: { spell: "scrying", castingMinutes: 10, durationMinutes: 10, concentration: true,
      component: "a focus worth at least 1,000 gp", targetLabel: "Creature on this plane or previously seen place" },
    description: "See and hear through a sensor at a known location, or within 10 feet of a target creature. Knowledge and personal connections modify the creature's Wisdom save. A successful save blocks another attempt for 24 hours.",
  },
  dream: {
    key: "dream", name: "Dream", level: 5, school: "illusion", classes: ["bard", "warlock", "wizard"],
    castingTime: "1 minute", range: "special", duration: "8 hours", resolution: "utility",
    exploration: { spell: "dream", castingMinutes: 1, durationMinutes: 480, targetLabel: "Known creature on this plane that sleeps" },
    description: "A willing messenger in trance reaches a sleeping target to converse or deliver a nightmare of up to ten words. On a failed Wisdom save, the nightmare ruins the rest and deals 3d6 psychic damage on waking. A body part imposes disadvantage.",
  },
  etherealness: {
    key: "etherealness", name: "Etherealness", level: 7, school: "transmutation", classes: ["bard", "cleric", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "self", duration: "8 hours", resolution: "utility",
    exploration: { spell: "etherealness", castingMinutes: 0, durationMinutes: 480, targetLabel: "Crossing into the Border Ethereal" },
    description: "Enter the Border Ethereal, passing through material obstacles. On returning inside an occupied space, take 2 force damage per foot you are shunted. Level 8 and 9 slots allow three or six willing travelers including you.",
  },
  sequester: {
    key: "sequester", name: "Sequester", level: 7, school: "transmutation", classes: ["wizard"],
    castingTime: "action", range: "touch", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "sequester", castingMinutes: 0, durationMinutes: 0, untilDispelled: true, anchored: true,
      component: "gem dust worth at least 5,000 gp (consumed)", targetLabel: "Willing creature or object to hide" },
    description: "Hide the target from sight and divination; a creature enters suspended animation. Damage ends the spell, as does a chosen release condition that occurs or is visible within one mile.",
  },
  planar_binding: {
    key: "planar_binding", name: "Planar Binding", level: 5, school: "abjuration", classes: ["bard", "cleric", "druid", "wizard"],
    castingTime: "1 hour", range: "60 feet", duration: "24 hours", resolution: "utility",
    exploration: { spell: "planar_binding", castingMinutes: 60, durationMinutes: 1440,
      component: "a jewel worth at least 1,000 gp (consumed)", targetLabel: "Celestial, elemental, fey, or fiend held in range" },
    description: "The eligible creature must remain in range for the full hour, then makes a Charisma save. On failure it serves you. Slots 6–9 extend service to 10, 30, 180, or 366 days.",
  },
  gate: {
    key: "gate", name: "Gate", level: 9, school: "conjuration", classes: ["cleric", "sorcerer", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "gate", castingMinutes: 0, durationMinutes: 1, concentration: true, anchored: true,
      component: "a diamond worth at least 5,000 gp", targetLabel: "Visible unoccupied space for the near portal" },
    description: "Open a two-sided portal, 5 to 20 feet in diameter, to a precise point on another plane. Only the front of each end allows transit. A creature called by its true name can be drawn through from another plane, but you do not control it.",
  },
  secret_chest: {
    key: "secret_chest", name: "Secret Chest", level: 4, school: "conjuration", classes: ["wizard"],
    castingTime: "action", range: "touch", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "secret_chest", castingMinutes: 0, durationMinutes: 0, untilDispelled: true,
      component: "a chest worth at least 5,000 gp and a matching replica worth at least 50 gp", targetLabel: "Chest holding up to 12 cubic feet of nonliving material" },
    description: "Hide a chest on the Ethereal Plane. Touch its replica to recall it; touch both to send it back. After 60 days, the chance the link ends rises by five percentage points per day. If the link ends while hidden, the chest is lost.",
  },
  instant_summons: {
    key: "instant_summons", name: "Instant Summons", level: 6, school: "conjuration", classes: ["wizard"],
    castingTime: "1 minute", range: "touch", duration: "Until dispelled", resolution: "utility",
    ritual: { spell: "instant_summons", castingMinutes: 1, durationMinutes: 0, untilDispelled: true,
      component: "a separate sapphire worth at least 1,000 gp", targetLabel: "Object to mark for retrieval" },
    description: "Mark an object no heavier than 10 pounds and no longer than 6 feet. Speak its name and crush the inscribed sapphire to retrieve it. If another creature holds it, you learn who and roughly where instead.",
  },
  planar_ally: {
    key: "planar_ally", name: "Planar Ally", level: 6, school: "conjuration", classes: ["cleric"],
    castingTime: "10 minutes", range: "60 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "planar_ally", castingMinutes: 10, durationMinutes: 0, targetLabel: "Known extraplanar patron to petition" },
    description: "Petition a known power for a celestial, elemental or fiend. It may bargain for a task, but you cannot compel it. Service ends once complete or when the agreed duration expires.",
  },
  create_food_and_water: {
    key: "create_food_and_water", name: "Create Food and Water", level: 3, school: "conjuration", classes: ["cleric", "druid", "paladin"],
    castingTime: "action", range: "30 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "create_food_and_water", castingMinutes: 0, durationMinutes: 1440, anchored: true, targetLabel: "Ground or containers for the provisions" },
    description: "Create 45 pounds of nourishing food and 30 gallons of clean water, enough for fifteen humanoids or five steeds for a day. Uneaten food spoils after 24 hours; the water does not.",
  },
  plant_growth: {
    key: "plant_growth", name: "Plant Growth", level: 3, school: "transmutation", classes: ["bard", "druid", "ranger"],
    castingTime: "action", range: "150 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "plant_growth", castingMinutes: 0, durationMinutes: 0, anchored: true, targetLabel: "Center of the affected vegetation" },
    description: "Overgrow ordinary plants in a 100-foot radius, leaving any areas you choose untouched. Moving through the growth costs four feet per foot. Alternatively, spend eight hours to double yields within a half-mile radius for one year.",
  },
  speak_with_plants: {
    key: "speak_with_plants", name: "Speak with Plants", level: 3, school: "transmutation", classes: ["bard", "druid", "ranger"],
    castingTime: "action", range: "self", duration: "10 minutes", resolution: "utility",
    exploration: { spell: "speak_with_plants", castingMinutes: 0, durationMinutes: 10, anchored: true, targetLabel: "Plants or terrain within 30 feet" },
    description: "Question plants about the past day, ask for simple help, or clear or create difficult terrain where plants are present. You can speak with plant creatures but do not control them. Entangling plants can release their hold.",
  },
  control_water: {
    key: "control_water", name: "Control Water", level: 4, school: "transmutation", classes: ["cleric", "druid", "wizard"],
    castingTime: "action", range: "300 feet", duration: "Concentration, up to 10 minutes", resolution: "utility",
    exploration: { spell: "control_water", castingMinutes: 0, durationMinutes: 10, anchored: true, concentration: true, targetLabel: "Freestanding body of water" },
    description: "Control water in a cube up to 100 feet on a side. Flood it or send a wave, part it, change its flow, or create a whirlpool in sufficiently deep water. You can repeat or change the effect with an action.",
  },
  control_weather: {
    key: "control_weather", name: "Control Weather", level: 8, school: "transmutation", classes: ["cleric", "druid", "wizard"],
    castingTime: "10 minutes", range: "self", duration: "Concentration, up to 8 hours", resolution: "utility",
    exploration: { spell: "control_weather", castingMinutes: 10, durationMinutes: 480, concentration: true, targetLabel: "Outdoors with a clear path to the sky" },
    description: "Control precipitation, temperature and wind within five miles, changing each by at most one stage. Changes take 1d4 × 10 minutes before another change can begin. The spell ends if you lose your clear path to the sky.",
  },
  move_earth: {
    key: "move_earth", name: "Move Earth", level: 6, school: "transmutation", classes: ["druid", "sorcerer", "wizard"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 2 hours", resolution: "utility",
    exploration: { spell: "move_earth", castingMinutes: 0, durationMinutes: 120, concentration: true, anchored: true, targetLabel: "First area of loose earth" },
    description: "Reshape dirt, sand or clay in a patch up to 40 feet on a side. The change takes ten minutes and can extend by at most half the patch's largest dimension. Choose another patch after each completed interval.",
  },
  mirage_arcane: {
    key: "mirage_arcane", name: "Mirage Arcane", level: 7, school: "illusion", classes: ["bard", "druid", "wizard"],
    castingTime: "10 minutes", range: "sight", duration: "10 days", resolution: "utility",
    exploration: { spell: "mirage_arcane", castingMinutes: 10, durationMinutes: 14400, anchored: true, targetLabel: "Visible terrain to transform" },
    description: "Change how up to a square mile of terrain looks, sounds, smells and feels, including structures. Keep its general outline and leave creatures unchanged. Truesight reveals the original terrain without removing the tactile illusion.",
  },
  magnificent_mansion: {
    key: "magnificent_mansion", name: "Magnificent Mansion", level: 7, school: "conjuration", classes: ["bard", "wizard"],
    castingTime: "1 minute", range: "300 feet", duration: "24 hours", resolution: "utility",
    exploration: { spell: "magnificent_mansion", castingMinutes: 1, durationMinutes: 1440, anchored: true,
      component: "an ivory portal, polished marble, and silver spoon worth at least 5 gp each", targetLabel: "Entrance to the mansion" },
    description: "Conjure a furnished dwelling of up to fifty 10-foot cubes, with a banquet for 100 and 100 harmless servants. Only you and designated guests can enter. You can open or close the portal from within 30 feet. On expiry, occupants are expelled.",
  },
  demiplane: {
    key: "demiplane", name: "Demiplane", level: 8, school: "conjuration", classes: ["warlock", "wizard"],
    castingTime: "action", range: "60 feet", duration: "1 hour", resolution: "utility",
    exploration: { spell: "demiplane", castingMinutes: 0, durationMinutes: 60, anchored: true, targetLabel: "Visible flat, solid surface for the shadow door" },
    description: "Open a door to a 30-foot room of wood or stone. Create a room, reopen your own, or connect to one whose nature and contents you know. When the door disappears, whatever remains inside stays there.",
  },
  animate_dead: {
    key: "animate_dead", name: "Animate Dead", level: 3, school: "necromancy", classes: ["cleric", "wizard"],
    castingTime: "1 minute", range: "10 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "animate_dead", castingMinutes: 1, durationMinutes: 0, targetLabel: "Site of the remains or controlled undead" },
    description: "Raise skeletons or zombies, or renew control over ones you previously animated. Control lasts 24 hours.",
  },
  create_undead: {
    key: "create_undead", name: "Create Undead", level: 6, school: "necromancy", classes: ["cleric", "warlock", "wizard"],
    castingTime: "1 minute", range: "10 feet", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "create_undead", castingMinutes: 1, durationMinutes: 0, targetLabel: "Site of the remains or controlled undead",
      component: "grave dirt, brackish water, and a 150 gp black onyx per corpse" },
    description: "At night, raise ghouls or higher-slot undead servants, or renew 24-hour control over existing servants.",
  },
  animate_objects: {
    key: "animate_objects", name: "Animate Objects", level: 5, school: "transmutation", classes: ["bard", "sorcerer", "wizard"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "animate_objects", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Where the unattended objects are" },
    description: "Animate nonmagical objects within a size-based budget. Command the creatures with a bonus action.",
  },
  conjure_animals: {
    key: "conjure_animals", name: "Conjure Animals", level: 3, school: "conjuration", classes: ["druid", "ranger"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_animals", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Where the beasts appear" },
    description: "Summon a group of fey beast spirits using a selected count and challenge rating tier.",
  },
  conjure_celestial: {
    key: "conjure_celestial", name: "Conjure Celestial", level: 7, school: "conjuration", classes: ["cleric"],
    castingTime: "1 minute", range: "90 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_celestial", castingMinutes: 1, durationMinutes: 60, concentration: true, targetLabel: "Where the celestial appears" },
    description: "Summon a celestial of CR 4 or lower, or CR 5 at slot level 9. It obeys orders in keeping with its alignment.",
  },
  conjure_elemental: {
    key: "conjure_elemental", name: "Conjure Elemental", level: 5, school: "conjuration", classes: ["druid", "wizard"],
    castingTime: "1 minute", range: "90 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_elemental", castingMinutes: 1, durationMinutes: 60, concentration: true, targetLabel: "Ten-foot cube of the chosen element" },
    description: "Summon an elemental matching its source. If concentration breaks early, it becomes hostile until the original duration ends.",
  },
  conjure_fey: {
    key: "conjure_fey", name: "Conjure Fey", level: 6, school: "conjuration", classes: ["druid", "warlock"],
    castingTime: "1 minute", range: "90 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_fey", castingMinutes: 1, durationMinutes: 60, concentration: true, targetLabel: "Where the fey appears" },
    description: "Summon a fey or a beast-shaped fey spirit. It becomes hostile if concentration breaks before the duration ends.",
  },
  conjure_minor_elementals: {
    key: "conjure_minor_elementals", name: "Conjure Minor Elementals", level: 4, school: "conjuration", classes: ["druid", "wizard"],
    castingTime: "1 minute", range: "90 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_minor_elementals", castingMinutes: 1, durationMinutes: 60, concentration: true, targetLabel: "Where the elementals appear" },
    description: "Summon elementals using a count and challenge rating tier. Higher slots can multiply the group.",
  },
  conjure_woodland_beings: {
    key: "conjure_woodland_beings", name: "Conjure Woodland Beings", level: 4, school: "conjuration", classes: ["druid", "ranger"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "conjure_woodland_beings", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Where the woodland beings appear" },
    description: "Summon woodland fey using a count and challenge rating tier. Supply one holly berry per creature.",
  },
  giant_insect: {
    key: "giant_insect", name: "Giant Insect", level: 4, school: "transmutation", classes: ["druid"],
    castingTime: "action", range: "30 feet", duration: "Concentration, up to 10 minutes", resolution: "utility",
    exploration: { spell: "giant_insect", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "Location of the living insects" },
    description: "Transform eligible insects into giant forms. They obey verbal orders and act on the caster's initiative.",
  },
  forbiddance: {
    key: "forbiddance", name: "Forbiddance", level: 6, school: "abjuration", classes: ["cleric"],
    castingTime: "10 minutes", range: "touch", duration: "1 day", resolution: "utility",
    ritual: { spell: "forbiddance", castingMinutes: 10, durationMinutes: 1440, anchored: true,
      targetLabel: "Site and exact warded footprint", component: "holy water, rare incense, and powdered ruby worth at least 1,000 gp" },
    description: "Wards a site against magical entry and deals 5d10 radiant or necrotic damage to designated creature types.",
  },
  hallow: {
    key: "hallow", name: "Hallow", level: 5, school: "evocation", classes: ["cleric"],
    castingTime: "24 hours", range: "touch", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "hallow", castingMinutes: 1440, durationMinutes: 0, untilDispelled: true, anchored: true,
      targetLabel: "Center of the hallowed site", component: "herbs, oils, and incense worth at least 1,000 gp, consumed" },
    description: "Hallow an area against designated outsiders and optionally bind a secondary effect.",
  },
  glyph_of_warding: {
    key: "glyph_of_warding", name: "Glyph of Warding", level: 3, school: "abjuration", classes: ["bard", "cleric", "wizard"],
    castingTime: "1 hour", range: "touch", duration: "Until dispelled or triggered", resolution: "utility",
    exploration: { spell: "glyph_of_warding", castingMinutes: 60, durationMinutes: 0, untilDispelled: true, anchored: true,
      targetLabel: "Surface or closable object", component: "incense and powdered diamond worth at least 200 gp, consumed" },
    description: "Place a hidden glyph that explodes or releases a prepared spell when triggered.",
  },
  symbol: {
    key: "symbol", name: "Symbol", level: 7, school: "abjuration", classes: ["bard", "cleric", "wizard"],
    castingTime: "1 minute", range: "touch", duration: "Until dispelled or triggered", resolution: "utility",
    exploration: { spell: "symbol", castingMinutes: 1, durationMinutes: 0, untilDispelled: true, anchored: true,
      targetLabel: "Surface or closable object", component: "mercury, phosphorus, and powdered diamond and opal worth at least 1,000 gp, consumed" },
    description: "Place a hidden glyph that creates a harmful 60-foot sphere for ten minutes after activation.",
  },
  imprisonment: {
    key: "imprisonment", name: "Imprisonment", level: 9, school: "abjuration", classes: ["warlock", "wizard"],
    castingTime: "1 minute", range: "30 feet", duration: "Until dispelled", resolution: "utility", saveAbility: "wis",
    exploration: { spell: "imprisonment", castingMinutes: 1, durationMinutes: 0, untilDispelled: true, targetLabel: "Visible creature to imprison",
      component: "a likeness of the target and the form's special component worth at least 500 gp per target Hit Die" },
    description: "Bind a creature on a failed Wisdom save in one of five prisons, optionally with a release condition.",
  },
  mislead: {
    key: "mislead", name: "Mislead", level: 5, school: "illusion", classes: ["bard", "wizard"],
    castingTime: "action", range: "self", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "mislead", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Starting location of your double" },
    description: "Become invisible and move a speaking illusory double whose senses you can borrow.",
  },
  gaseous_form: {
    key: "gaseous_form", name: "Gaseous Form", level: 3, school: "transmutation", classes: ["sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "touch", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "gaseous_form", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Willing, corporeal creature" },
    description: "Transform a willing creature into mist with a 10-foot flying speed until concentration ends or it falls to 0 HP.",
  },
  levitate: {
    key: "levitate", name: "Levitate", level: 2, school: "transmutation", classes: ["sorcerer", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 10 minutes", resolution: "utility", saveAbility: "con",
    exploration: { spell: "levitate", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "Visible creature or object" },
    description: "Suspend up to 500 pounds and adjust altitude up to 20 feet at a time. An unwilling creature can resist.",
  },
  clone: {
    key: "clone", name: "Clone", level: 8, school: "necromancy", classes: ["wizard"],
    castingTime: "1 hour", range: "touch", duration: "Instantaneous", resolution: "utility",
    exploration: { spell: "clone", castingMinutes: 60, durationMinutes: 0, anchored: true, targetLabel: "Living creature to clone",
      component: "a 1,000 gp diamond and a cubic inch of flesh, consumed, and a sealable vessel worth at least 2,000 gp" },
    description: "Grow an inert clone over 120 days. A free and willing soul can transfer to it after death.",
  },
  simulacrum: {
    key: "simulacrum", name: "Simulacrum", level: 7, school: "illusion", classes: ["wizard"],
    castingTime: "12 hours", range: "touch", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "simulacrum", castingMinutes: 720, durationMinutes: 0, untilDispelled: true, targetLabel: "Beast or humanoid to duplicate",
      component: "snow or ice, a piece of the subject, and powdered ruby worth 1,500 gp, consumed" },
    description: "Make one obedient duplicate with half the original's maximum HP. Laboratory repairs cost 100 gp per HP.",
  },
  guards_and_wards: {
    key: "guards_and_wards", name: "Guards and Wards", level: 6, school: "abjuration", classes: ["bard", "wizard"],
    castingTime: "10 minutes", range: "touch", duration: "24 hours", resolution: "utility",
    exploration: { spell: "guards_and_wards", castingMinutes: 10, durationMinutes: 1440, anchored: true,
      component: "a silver rod worth at least 10 gp", targetLabel: "Contiguous stronghold areas you can walk through" },
    description: "Ward up to 2,500 square feet, with fogged corridors, magically locked doors and webbed stairs, plus an optional additional effect. Name exempt creatures or a password. Daily recasting for a year makes the ward permanent.",
  },
  black_tentacles: {
    key: "black_tentacles", name: "Black Tentacles", level: 4, school: "conjuration", classes: ["wizard"],
    castingTime: "action", range: "90 feet", requiresSight: true, duration: "Concentration, up to 1 minute",
    resolution: "ward", concentration: { spell: "black_tentacles", rounds: 10 }, areaEffect: { spell: "black_tentacles", rounds: 10 },
    areaRadiusFeet: 10, damage: "3d6", damageType: "bludgeoning", saveAbility: "dex",
    description: "Tentacles fill a 20-foot square of ground with difficult terrain. Entering or starting there calls for a Dexterity save against 3d6 bludgeoning and restraint. Already restrained creatures take that damage at the start of their turn. Escape with a Strength or Dexterity check as an action.",
  },
  sleet_storm: {
    key: "sleet_storm", name: "Sleet Storm", level: 3, school: "conjuration", classes: ["druid", "sorcerer", "wizard"],
    castingTime: "action", range: "150 feet", duration: "Concentration, up to 1 minute", resolution: "ward",
    concentration: { spell: "sleet_storm", rounds: 10 }, areaEffect: { spell: "sleet_storm", rounds: 10 },
    areaRadiusFeet: 40, saveAbility: "dex",
    description: "A 40-foot-radius storm heavily obscures its area, douses exposed flames and makes the ground difficult terrain. Creatures entering or starting there save with Dexterity against falling prone. Concentrating creatures there must also save with Constitution or lose concentration.",
  },
  wall_of_fire: {
    key: "wall_of_fire", name: "Wall of Fire", level: 4, school: "evocation", classes: ["druid", "sorcerer", "wizard"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 1 minute", resolution: "ward",
    concentration: { spell: "wall_of_fire", rounds: 10 }, areaEffect: { spell: "wall_of_fire", rounds: 10 },
    areaShape: { kind: "wall", length: 60 }, saveAbility: "dex", damage: "5d8", damageType: "fire", halfOnSave: true, upcastDice: 1,
    description: "Place an opaque wall and designate the hot side. Creatures in the wall when it appears save for half. Entering the wall or ending a turn inside or within 10 feet on the hot side deals fire damage without a save.",
  },
  blade_barrier: {
    key: "blade_barrier", name: "Blade Barrier", level: 6, school: "evocation", classes: ["cleric"],
    castingTime: "action", range: "90 feet", duration: "Concentration, up to 10 minutes", resolution: "ward",
    concentration: { spell: "blade_barrier", rounds: 100 }, areaEffect: { spell: "blade_barrier", rounds: 100 },
    areaShape: { kind: "wall", length: 100 }, saveAbility: "dex", damage: "6d10", damageType: "slashing", halfOnSave: true,
    description: "The whirling blades grant three-quarters cover and make their space difficult terrain. Entering or starting a turn in the wall calls for a Dexterity save against 6d10 slashing damage, half on success.",
  },
  wall_of_thorns: {
    key: "wall_of_thorns", name: "Wall of Thorns", level: 6, school: "conjuration", classes: ["druid"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 10 minutes", resolution: "ward",
    concentration: { spell: "wall_of_thorns", rounds: 100 }, areaEffect: { spell: "wall_of_thorns", rounds: 100 },
    areaShape: { kind: "wall", length: 60 }, saveAbility: "dex", damage: "7d8", damageType: "piercing", halfOnSave: true, upcastDice: 1,
    description: "A sight-blocking wall costs four feet of movement per foot traveled through it. Creatures save for half damage: piercing when the wall appears, slashing when entering it or ending a turn inside.",
  },
  wind_wall: {
    key: "wind_wall", name: "Wind Wall", level: 3, school: "evocation", classes: ["druid", "ranger"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 1 minute", resolution: "ward",
    concentration: { spell: "wind_wall", rounds: 10 }, areaEffect: { spell: "wind_wall", rounds: 10 },
    areaShape: { kind: "wall", length: 50 }, saveAbility: "str", damage: "3d8", damageType: "bludgeoning", halfOnSave: true,
    description: "A continuous wall of wind deals 3d8 bludgeoning damage on creation, half on a Strength save. It deflects ordinary projectiles and keeps gases and small flyers from passing through.",
  },
  guardian_of_faith: {
    key: "guardian_of_faith", name: "Guardian of Faith", level: 4, school: "conjuration", classes: ["cleric"],
    castingTime: "action", range: "30 feet", requiresSight: true, duration: "8 hours", resolution: "ward",
    areaRadiusFeet: 10, areaEffect: { spell: "guardian_of_faith", rounds: 4800 }, saveAbility: "dex", damageType: "radiant", halfOnSave: true,
    description: "Place a stationary guardian in an unoccupied space. Hostile creatures moving within 10 feet save against 20 radiant damage, half on success. The guardian vanishes after dealing 60 damage.",
  },
  fire_storm: {
    key: "fire_storm", name: "Fire Storm", level: 7, school: "evocation", classes: ["cleric", "druid", "sorcerer"],
    castingTime: "action", range: "150 feet", duration: "Instantaneous", resolution: "save",
    areaShape: { kind: "storm" }, saveAbility: "dex", damage: "7d10", damageType: "fire", halfOnSave: true,
    description: "Arrange up to ten 10-foot cubes. Each creature in the flames saves against 7d10 fire damage, half on success. You may spare plant life.",
  },
  meteor_swarm: {
    key: "meteor_swarm", name: "Meteor Swarm", level: 9, school: "evocation", classes: ["sorcerer", "wizard"],
    castingTime: "action", range: "1 mile", requiresSight: true, duration: "Instantaneous", resolution: "save",
    areaShape: { kind: "meteors" }, areaRadiusFeet: 40, saveAbility: "dex", damage: "20d6", damageType: "fire",
    secondaryAreaDamage: { type: "bludgeoning", dice: "20d6" }, halfOnSave: true,
    description: "Choose four visible impact points within a mile. Each creature within 40 feet of any impact saves against 20d6 fire and 20d6 bludgeoning damage, half on success. Overlap affects a creature only once.",
  },
  fire_shield: {
    key: "fire_shield", name: "Fire Shield", level: 4, school: "evocation", classes: ["wizard"],
    castingTime: "action", range: "self", duration: "10 minutes", resolution: "ward",
    description: "Warm flames grant cold resistance and deal 2d8 fire damage to nearby melee attackers who hit you. Chill flames grant fire resistance and deal 2d8 cold instead. Either version sheds light.",
  },
  silent_image: {
    key: "silent_image", name: "Silent Image", level: 1, school: "illusion", classes: ["bard", "sorcerer", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 10 minutes", resolution: "utility",
    exploration: { spell: "silent_image", castingMinutes: 0, durationMinutes: 10, concentration: true, anchored: true, targetLabel: "Image location" },
    description: "Create and move a purely visual image no larger than a 15-foot cube. Touch or a successful Investigation check reveals it.",
  },
  major_image: {
    key: "major_image", name: "Major Image", level: 3, school: "illusion", classes: ["bard", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 10 minutes", resolution: "utility",
    exploration: { spell: "major_image", castingMinutes: 0, durationMinutes: 10, concentration: true, anchored: true, targetLabel: "Visible image location" },
    description: "Create and move an illusion up to a 20-foot cube, with harmless sound, smell and temperature. At slot level 6 or higher it lasts until dispelled without concentration.",
  },
  programmed_illusion: {
    key: "programmed_illusion", name: "Programmed Illusion", level: 6, school: "illusion", classes: ["bard", "wizard"],
    castingTime: "action", range: "120 feet", duration: "Until dispelled", resolution: "utility",
    exploration: { spell: "programmed_illusion", castingMinutes: 0, durationMinutes: 0, untilDispelled: true, anchored: true,
      component: "jade dust worth at least 25 gp", targetLabel: "Location of the programmed image" },
    description: "Script an illusion up to a 30-foot cube. A visible or audible trigger within 30 feet starts up to five minutes of performance, followed by ten dormant minutes.",
  },
  seeming: {
    key: "seeming", name: "Seeming", level: 5, school: "illusion", classes: ["bard", "sorcerer", "wizard"],
    castingTime: "action", range: "30 feet", duration: "8 hours", resolution: "utility",
    exploration: { spell: "seeming", castingMinutes: 0, durationMinutes: 480, targetLabel: "Group to disguise" },
    description: "Give visible creatures and their equipment an illusory appearance. Preserve the basic limb arrangement and vary height by at most one foot. Unwilling targets save with Charisma. Touch or Investigation reveals the disguise.",
  },
  project_image: {
    key: "project_image", name: "Project Image", level: 7, school: "illusion", classes: ["bard", "wizard"],
    castingTime: "action", range: "500 miles", duration: "Concentration, up to 24 hours", resolution: "utility",
    exploration: { spell: "project_image", castingMinutes: 0, durationMinutes: 1440,
      concentration: true, component: "a replica of yourself worth at least 5 gp", targetLabel: "Previously seen location within 500 miles" },
    description: "Project an intangible copy of yourself that can move, speak and gesture. Switch between your own senses and the copy's. Any damage to the copy ends the spell.",
  },
  arcanists_magic_aura: {
    key: "arcanists_magic_aura", name: "Arcanist’s Magic Aura", level: 2, school: "illusion", classes: ["wizard"],
    castingTime: "action", range: "touch", duration: "24 hours", resolution: "utility",
    exploration: { spell: "arcanists_magic_aura", castingMinutes: 0, durationMinutes: 1440, targetLabel: "Willing creature or eligible object" },
    description: "Falsify the target's magical aura, apparent type or alignment, or both. Repeating the same casting on the target daily for 30 days makes it last until dispelled.",
  },
  suggestion: {
    key: "suggestion", name: "Suggestion", level: 2, school: "enchantment", classes: ["bard", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "30 feet", duration: "Concentration, up to 8 hours", resolution: "utility",
    exploration: { spell: "suggestion", castingMinutes: 0, durationMinutes: 480, concentration: true, targetLabel: "Creature that can hear and understand you" },
    description: "Suggest a reasonable, non-harmful course of action to one visible creature. On a failed Wisdom save it follows the instruction until completed, hurt by your group, or the spell ends. Charm immunity prevents the effect.",
  },
  animal_friendship: {
    key: "animal_friendship", name: "Animal Friendship", level: 1, school: "enchantment", classes: ["bard", "druid", "ranger"],
    castingTime: "action", range: "30 feet", duration: "24 hours", resolution: "utility",
    exploration: { spell: "animal_friendship", castingMinutes: 0, durationMinutes: 1440, targetLabel: "Visible beasts that can see and hear you" },
    description: "A beast with Intelligence 3 or lower makes a Wisdom save or is charmed. Harm from your group breaks the charm. Affect one beast per slot level.",
  },
  charm_person: {
    key: "charm_person", name: "Charm Person", level: 1, school: "enchantment", classes: ["bard", "druid", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "30 feet", duration: "1 hour", resolution: "utility",
    exploration: { spell: "charm_person", castingMinutes: 0, durationMinutes: 60, targetLabel: "Visible humanoids within 30 feet of one another" },
    description: "A humanoid makes a Wisdom save with advantage if fighting your group. On failure you are a friendly acquaintance until the spell ends or your group harms it; afterward it knows it was charmed. Affect one humanoid per slot level.",
  },
  geas: {
    key: "geas", name: "Geas", level: 5, school: "enchantment", classes: ["bard", "cleric", "druid", "paladin", "wizard"],
    castingTime: "1 minute", range: "60 feet", duration: "30 days", resolution: "utility",
    exploration: { spell: "geas", castingMinutes: 1, durationMinutes: 43_200, targetLabel: "Visible creature that understands your command" },
    description: "A creature that fails its Wisdom save is charmed and takes 5d10 psychic damage the first time each day it defies your command. A suicidal order ends the spell. Slots 7–8 last a year, and slot 9 lasts until ended.",
  },
  modify_memory: {
    key: "modify_memory", name: "Modify Memory", level: 5, school: "enchantment", classes: ["bard", "wizard"],
    castingTime: "action", range: "30 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "modify_memory", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Visible creature that can understand your description" },
    description: "On a failed Wisdom save, charm and incapacitate a creature while describing changes to a memory of an event lasting up to 10 minutes. Damage or another spell interrupts the edit. Complete the description before concentration ends; Remove Curse or Greater Restoration restores the memory.",
  },
  enthrall: {
    key: "enthrall", name: "Enthrall", level: 2, school: "enchantment", classes: ["bard", "warlock"],
    castingTime: "action", range: "60 feet", duration: "1 minute", resolution: "utility",
    exploration: { spell: "enthrall", castingMinutes: 0, durationMinutes: 1, targetLabel: "Visible creatures that can hear you" },
    description: "Creatures that fail a Wisdom save have disadvantage on Perception checks to notice anyone other than you. Fighting targets save with advantage; charm immunity prevents the effect. It ends for listeners who can no longer hear you or for everyone if you cannot speak.",
  },
  calm_emotions: {
    key: "calm_emotions", name: "Calm Emotions", level: 2, school: "enchantment", classes: ["bard", "cleric"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "calm_emotions", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Humanoids in a 20-foot-radius sphere" },
    description: "Humanoids in the sphere make Charisma saves, which they can choose to fail. Suppress charm and fear or make each failed target indifferent toward named creatures. Harm or witnessing friends be harmed can end indifference.",
  },
  dominate_beast: {
    key: "dominate_beast", name: "Dominate Beast", level: 4, school: "enchantment", classes: ["druid", "sorcerer"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "dominate_beast", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Visible beast" },
    description: "Charm a beast on a failed Wisdom save. Issue orders telepathically while conscious and on the same plane. Fighting targets save with advantage at casting; the beast saves again each time damaged.",
  },
  dominate_person: {
    key: "dominate_person", name: "Dominate Person", level: 5, school: "enchantment", classes: ["bard", "sorcerer", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", resolution: "utility",
    exploration: { spell: "dominate_person", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Visible humanoid" },
    description: "Charm a humanoid on a failed Wisdom save and issue telepathic orders while conscious and on the same plane. Fighting targets save with advantage at casting; the target saves again each time damaged. Higher slots extend the duration.",
  },
  dominate_monster: {
    key: "dominate_monster", name: "Dominate Monster", level: 8, school: "enchantment", classes: ["bard", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 hour", resolution: "utility",
    exploration: { spell: "dominate_monster", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Visible creature" },
    description: "Charm a creature on a failed Wisdom save and issue telepathic orders while conscious and on the same plane. Fighting targets save with advantage at casting; the target saves again each time damaged. Slot 9 lasts up to 8 hours.",
  },
  antipathy_sympathy: {
    key: "antipathy_sympathy", name: "Antipathy/Sympathy", level: 8, school: "enchantment", classes: ["druid", "wizard"],
    castingTime: "1 hour", range: "60 feet", duration: "10 days", resolution: "utility",
    exploration: { spell: "antipathy_sympathy", castingMinutes: 60, durationMinutes: 14_400, anchored: true, targetLabel: "Creature, object, or area to enchant" },
    description: "Enchant a focus to repel or attract a specified kind of intelligent creature. Exposure within 60 feet or sight calls for a Wisdom save. Saves can recur after leaving its influence, daily, or after harm from a sympathetic focus. Success grants 1 minute of immunity.",
  },
  mass_suggestion: {
    key: "mass_suggestion", name: "Mass Suggestion", level: 6, school: "enchantment", classes: ["bard", "sorcerer", "warlock", "wizard"],
    castingTime: "action", range: "60 feet", duration: "24 hours", resolution: "utility",
    exploration: { spell: "mass_suggestion", castingMinutes: 0, durationMinutes: 1440, targetLabel: "Group that can hear and understand you" },
    description: "Suggest a reasonable, non-harmful course of action to up to twelve visible creatures. Each saves with Wisdom and charm immunity applies. Slots 7, 8 and 9 extend the duration to 10, 30 and 366 days respectively.",
  },
  zone_of_truth: {
    key: "zone_of_truth", name: "Zone of Truth", level: 2, school: "enchantment", classes: ["bard", "cleric", "paladin"],
    castingTime: "action", range: "60 feet", duration: "10 minutes", resolution: "utility",
    exploration: { spell: "zone_of_truth", castingMinutes: 0, durationMinutes: 10, anchored: true, targetLabel: "Center of the 15-foot-radius sphere" },
    description: "A creature entering or starting its turn in the sphere saves with Charisma. On failure it can't speak deliberate lies while inside. Affected creatures are aware and may remain silent or evasive.",
  },
  glibness: {
    key: "glibness", name: "Glibness", level: 8, school: "transmutation", classes: ["bard", "warlock"],
    castingTime: "action", range: "self", duration: "1 hour", resolution: "utility",
    exploration: { spell: "glibness", castingMinutes: 0, durationMinutes: 60, targetLabel: "Yourself" },
    description: "Treat a lower Charisma check roll as 15. Magic that determines whether you are speaking truthfully reads your statements as truthful.",
  },
  teleport: {
    key: "teleport", name: "Teleport", level: 7, school: "conjuration", classes: ["bard", "sorcerer", "wizard"],
    range: "10 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "teleport", castingMinutes: 0, durationMinutes: 0, targetLabel: "Same-plane destination" },
    description: "Teleport yourself and up to eight willing creatures you can see, or send one visible object that fits a 10-foot cube. Familiarity determines whether you arrive on target, off target, in a similar place, or suffer a force-damage mishap and reroll.",
  },
  teleportation_circle: {
    key: "teleportation_circle", name: "Teleportation Circle", level: 5, school: "conjuration", classes: ["bard", "sorcerer", "wizard"],
    range: "10 feet", duration: "1 round", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "teleportation_circle", castingMinutes: 1, durationMinutes: 0,
      component: "rare gem-infused chalks and inks worth 50 gp (consumed)", targetLabel: "Permanent circle with a known sigil sequence" },
    description: "Draw a short-lived portal to a permanent circle on the same plane whose sigils you know. Creatures entering before the end of your next turn arrive near the destination circle.",
  },
  plane_shift: {
    key: "plane_shift", name: "Plane Shift", level: 7, school: "conjuration", classes: ["cleric", "druid", "sorcerer", "warlock", "wizard"],
    range: "touch", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "plane_shift", castingMinutes: 0, durationMinutes: 0,
      component: "a 250 gp forked metal rod attuned to the destination plane", targetLabel: "Destination on another plane" },
    description: "Transport yourself and up to eight willing creatures linking hands. Arrive in or near the stated destination, or at a known circle on that plane. Offensive uses require a melee spell attack and a Charisma save and are DM-adjudicated.",
  },
  word_of_recall: {
    key: "word_of_recall", name: "Word of Recall", level: 6, school: "conjuration", classes: ["cleric"],
    range: "5 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "word_of_recall", castingMinutes: 0, durationMinutes: 0, targetLabel: "Sanctuary to designate or recall to" },
    description: "Cast at a site dedicated to your deity to designate a sanctuary, then cast again to return there with up to five willing creatures within 5 feet. Without a sanctuary the cast has no effect.",
  },
  transport_via_plants: {
    key: "transport_via_plants", name: "Transport via Plants", level: 6, school: "conjuration", classes: ["druid"],
    range: "10 feet", duration: "1 round", castingTime: "action", resolution: "utility",
    exploration: { spell: "transport_via_plants", castingMinutes: 0, durationMinutes: 0, targetLabel: "Destination plant seen or touched before" },
    description: "For one round, link a nearby Large or larger plant to another plant on the same plane that you've seen or touched. Any creature can spend 5 feet of movement to use the link.",
  },
  tree_stride: {
    key: "tree_stride", name: "Tree Stride", level: 5, school: "conjuration", classes: ["druid", "ranger"],
    range: "self", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "utility",
    exploration: { spell: "tree_stride", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Grove or area you are crossing" },
    description: "Once per round, spend 5 feet of movement to enter a living tree and emerge through another living tree of the same kind within 500 feet. Both must be at least your size. Spend another 5 feet to exit and end each turn outside a tree.",
  },
  wind_walk: {
    key: "wind_walk", name: "Wind Walk", level: 6, school: "transmutation", classes: ["druid"],
    range: "30 feet", duration: "8 hours", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "wind_walk", castingMinutes: 1, durationMinutes: 480, targetLabel: "Traveling group or intended route" },
    description: "You and up to ten willing creatures take cloud form, with 300-foot flying speed and resistance to nonmagical weapon damage. Cloud forms can only Dash or revert. Changing between forms takes one minute of immobility and incapacitation; a flying cloud descends safely for up to one minute when the spell ends.",
  },
  rope_trick: {
    key: "rope_trick", name: "Rope Trick", level: 2, school: "transmutation", classes: ["wizard"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "rope_trick", castingMinutes: 0, durationMinutes: 60, anchored: true, targetLabel: "Rope or location of the hidden entrance" },
    description: "Raise a rope up to 60 feet long to an extradimensional refuge for up to eight Medium or smaller creatures. You can pull the rope inside. Attacks and spells cannot cross the opening. When the spell ends, everything still inside drops out.",
  },
  pass_without_trace: {
    key: "pass_without_trace", name: "Pass without Trace", level: 2, school: "abjuration", classes: ["druid", "ranger"],
    range: "self", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "pass_without_trace", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Group or route to conceal" },
    description: "Chosen creatures within 30 feet receive +10 to Dexterity (Stealth) checks and leave no tracks or other traces. They cannot be tracked except by magic.",
  },
  jump: {
    key: "jump", name: "Jump", level: 1, school: "transmutation", classes: ["druid", "ranger", "sorcerer", "wizard"],
    range: "touch", duration: "1 minute", castingTime: "action", resolution: "ward",
    exploration: { spell: "jump", castingMinutes: 0, durationMinutes: 1, targetLabel: "Hero whose jump distance triples" },
    description: "Triple the distance a touched creature can jump. Running jumps still need a 10-foot run-up, and every foot jumped still costs movement.",
  },
  arcane_lock: {
    key: "arcane_lock", name: "Arcane Lock", level: 2, school: "abjuration", classes: ["wizard"],
    range: "touch", duration: "Until dispelled", castingTime: "action", resolution: "utility",
    exploration: { spell: "arcane_lock", castingMinutes: 0, durationMinutes: 0, untilDispelled: true, anchored: true,
      component: "gold dust worth 25 gp (consumed)", targetLabel: "Closed entryway or container to lock" },
    description: "The caster and designated creatures can open the object normally. It adds 10 to the DC to break it or pick its lock. A password spoken within 5 feet suppresses the ward for 1 minute; Knock suppresses it for 10 minutes.",
  },
  continual_flame: {
    key: "continual_flame", name: "Continual Flame", level: 2, school: "evocation", classes: ["cleric", "wizard"],
    range: "touch", duration: "Until dispelled", castingTime: "action", resolution: "utility",
    exploration: { spell: "continual_flame", castingMinutes: 0, durationMinutes: 0, untilDispelled: true,
      component: "ruby dust worth 50 gp (consumed)", targetLabel: "Object to give permanent light" },
    description: "A torch-bright flame appears on the object. It gives no heat and uses no oxygen. It can be covered, but cannot be smothered or quenched.",
  },
  creation: {
    key: "creation", name: "Creation", level: 5, school: "illusion", classes: ["sorcerer", "wizard"],
    range: "30 feet", duration: "1 minute to 24 hours by material", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "creation", castingMinutes: 1, durationMinutes: 0, targetLabel: "Familiar nonliving object to create" },
    description: "Conjure a temporary object of a familiar shape and material. It must fit a 5-foot cube, plus 5 feet per slot level above 5th. Mixed materials use the shortest duration. Created matter cannot serve as a spell component.",
  },
  fabricate: {
    key: "fabricate", name: "Fabricate", level: 4, school: "transmutation", classes: ["wizard"],
    range: "120 feet", duration: "Instantaneous", castingTime: "10 minutes", resolution: "utility",
    exploration: { spell: "fabricate", castingMinutes: 10, durationMinutes: 0, targetLabel: "Nonmagical object to make" },
    description: "Transform visible raw materials into a nonmagical object. Use at most eight connected 5-foot cubes, or just one for mineral materials. Work requiring advanced craftsmanship also requires the relevant artisan's tools proficiency.",
  },
  hallucinatory_terrain: {
    key: "hallucinatory_terrain", name: "Hallucinatory Terrain", level: 4, school: "illusion", classes: ["bard", "druid", "warlock", "wizard"],
    range: "300 feet", duration: "24 hours", castingTime: "10 minutes", resolution: "utility",
    exploration: { spell: "hallucinatory_terrain", castingMinutes: 10, durationMinutes: 1440, anchored: true, targetLabel: "Natural terrain to disguise" },
    description: "Change the appearance, sounds, and smells of up to a 150-foot cube of natural terrain. Touch, creatures, equipment, and built structures are unchanged. An Investigation check against your spell save DC can reveal the illusion.",
  },
  magic_circle: {
    key: "magic_circle", name: "Magic Circle", level: 3, school: "abjuration", classes: ["cleric", "paladin", "warlock", "wizard"],
    range: "10 feet", duration: "1 hour", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "magic_circle", castingMinutes: 1, durationMinutes: 60, extraMinutesPerSlot: 60, anchored: true,
      component: "holy water or powdered silver and iron worth 100 gp (consumed)", targetLabel: "Visible point on the ground for the circle" },
    description: "Ward a 10-foot-radius, 20-foot-tall cylinder against chosen creature types. They cannot enter willingly without magic, must pass a Charisma save to enter by teleportation or planar travel, attack into it with disadvantage, and cannot charm, frighten, or possess its occupants. Reverse it to contain them instead. Each higher slot adds an hour.",
  },
  magic_mouth: {
    key: "magic_mouth", name: "Magic Mouth", level: 2, school: "illusion", classes: ["bard", "wizard"],
    range: "30 feet", duration: "Until dispelled or its message is delivered once", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "magic_mouth", castingMinutes: 1, durationMinutes: 0, untilDispelled: true,
      component: "honeycomb and jade dust worth 10 gp (consumed)", targetLabel: "Visible object to hold the message" },
    description: "Record up to 25 words on an object not carried or worn by another creature. It speaks when a visual or audible trigger occurs within 30 feet. The caster can choose one delivery or a repeating trigger.",
  },
  passwall: {
    key: "passwall", name: "Passwall", level: 5, school: "transmutation", classes: ["wizard"],
    range: "30 feet", duration: "1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "passwall", castingMinutes: 0, durationMinutes: 60, anchored: true, targetLabel: "Visible wood, plaster, or stone surface" },
    description: "Open a passage up to 5 feet wide, 8 feet tall, and 20 feet deep without destabilizing the structure. When it ends, creatures and objects still inside are safely ejected to the nearest open space by the original surface.",
  },
  private_sanctum: {
    key: "private_sanctum", name: "Private Sanctum", level: 4, school: "abjuration", classes: ["wizard"],
    range: "120 feet", duration: "24 hours", castingTime: "10 minutes", resolution: "utility",
    exploration: { spell: "private_sanctum", castingMinutes: 10, durationMinutes: 1440, anchored: true, targetLabel: "Area to protect" },
    description: "Protect a 5- to 100-foot cube with chosen barriers against sound, sight, divination sensors, divination targeting, teleportation, or planar travel. Each higher slot adds 100 feet to the maximum side. Daily casting in the same place for a year can make the ward permanent.",
  },
  stone_shape: {
    key: "stone_shape", name: "Stone Shape", level: 4, school: "transmutation", classes: ["cleric", "druid", "wizard"],
    range: "touch", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "stone_shape", castingMinutes: 0, durationMinutes: 0, targetLabel: "Stone object or section to reshape" },
    description: "Reshape a Medium or smaller stone object or a section at most 5 feet in any dimension. The result can have at most two hinges and a latch, with no finer mechanical detail.",
  },
  moonbeam: {
    key: "moonbeam", name: "Moonbeam", level: 2, school: "evocation", classes: ["druid"],
    range: "120 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 5, areaEffect: { spell: "moonbeam", rounds: 10 }, concentration: { spell: "moonbeam", rounds: 10 },
    saveAbility: "con", damage: "2d10", damageType: "radiant", halfOnSave: true, upcastDice: 1,
    description: "This beam deals radiant damage on first entry each turn or when a creature starts its turn in it. A Constitution save halves damage. Shapechangers save with disadvantage and revert on a failure. Use an action on a later turn to move the beam up to 60 feet.",
  },
  spike_growth: {
    key: "spike_growth", name: "Spike Growth", level: 2, school: "transmutation", classes: ["druid", "ranger"],
    range: "150 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "spike_growth", rounds: 100 }, concentration: { spell: "spike_growth", rounds: 100 },
    damage: "2d4", damageType: "piercing",
    description: "The camouflaged spikes make the ground difficult terrain and deal 2d4 piercing damage per 5 feet traveled through them. The DM adjudicates spotting the camouflage.",
  },
  insect_plague: {
    key: "insect_plague", name: "Insect Plague", level: 5, school: "conjuration", classes: ["cleric", "druid", "sorcerer"],
    range: "300 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "insect_plague", rounds: 100 }, concentration: { spell: "insect_plague", rounds: 100 },
    saveAbility: "con", damage: "4d10", damageType: "piercing", halfOnSave: true, upcastDice: 1,
    description: "Locusts create lightly obscured difficult terrain. They deal piercing damage when the swarm appears, on first entry each turn, and at the end of a creature's turn. A Constitution save halves damage.",
  },
  cloudkill: {
    key: "cloudkill", name: "Cloudkill", level: 5, school: "conjuration", classes: ["sorcerer", "wizard"],
    range: "120 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "cloudkill", rounds: 100 }, concentration: { spell: "cloudkill", rounds: 100 },
    saveAbility: "con", damage: "5d8", damageType: "poison", halfOnSave: true, upcastDice: 1,
    description: "Heavily obscuring fog deals poison damage on first entry each turn or at the start of a turn within, even to creatures that don't breathe. A Constitution save halves damage. The cloud drifts up to 10 feet away from you on your turn.",
  },
  incendiary_cloud: {
    key: "incendiary_cloud", name: "Incendiary Cloud", level: 8, school: "conjuration", classes: ["sorcerer", "wizard"],
    range: "150 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "incendiary_cloud", rounds: 10 }, concentration: { spell: "incendiary_cloud", rounds: 10 },
    saveAbility: "dex", damage: "10d8", damageType: "fire", halfOnSave: true,
    description: "Heavily obscuring smoke deals fire damage when it appears, on first entry each turn, and at the end of a creature's turn inside. A Dexterity save halves damage. The cloud drifts up to 10 feet away on your turn; the DM adjudicates wind.",
  },
  web: {
    key: "web", name: "Web", level: 2, school: "conjuration", classes: ["sorcerer", "wizard"],
    range: "60 feet", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 10, areaEffect: { spell: "web", rounds: 600 }, concentration: { spell: "web", rounds: 600 }, saveAbility: "dex",
    description: "Layer sticky webs across a surface or between anchors. The webs are lightly obscured difficult terrain. Creatures entering on their own turn or starting their turn there make a Dexterity save or are restrained until they leave or use an action to break free with a Strength check.",
  },
  stinking_cloud: {
    key: "stinking_cloud", name: "Stinking Cloud", level: 3, school: "conjuration", classes: ["bard", "sorcerer", "wizard"],
    range: "90 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "stinking_cloud", rounds: 10 }, concentration: { spell: "stinking_cloud", rounds: 10 }, saveAbility: "con",
    description: "Heavily obscuring gas forces a Constitution save at the start of a creature's turn in it. On a failure, it spends its action retching. Creatures immune to poison or that don't need to breathe are unaffected.",
  },
  spirit_guardians: {
    key: "spirit_guardians", name: "Spirit Guardians", level: 3, school: "conjuration", classes: ["cleric"],
    range: "self", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 15, areaEffect: { spell: "spirit_guardians", rounds: 100 }, concentration: { spell: "spirit_guardians", rounds: 100 },
    saveAbility: "wis", damage: "3d8", damageType: "radiant", halfOnSave: true, upcastDice: 1,
    description: "Guardians follow you in a 15-foot aura. Creatures you did not exempt move at half speed while inside and take damage when they enter for the first time each turn or start their turn there. A Wisdom save halves the radiant or necrotic damage.",
  },
  command: {
    key: "command", name: "Command", level: 1, school: "enchantment", classes: ["cleric", "paladin"],
    castingTime: "action", range: "60 feet", duration: "1 round", requiresSight: true, resolution: "condition",
    group: { kind: "cluster", count: 1, spreadFeet: 30 }, extraTargetsOnUpcast: true, saveAbility: "wis",
    condition: { spell: "command", default: "commanded", noRepeatSave: true },
    description: "A creature that understands the command follows it on its next turn if it fails a Wisdom save. Undead are immune.",
  },
  confusion: {
    key: "confusion", name: "Confusion", level: 4, school: "enchantment", classes: ["bard", "druid", "sorcerer", "wizard"],
    castingTime: "action", range: "90 feet", duration: "Concentration, up to 1 minute", resolution: "condition",
    areaRadiusFeet: 10, areaRadiusPerSlot: 5, saveAbility: "wis",
    concentration: { spell: "confusion", rounds: 10 }, condition: { spell: "confusion", default: "confused" },
    description: "Affected creatures lose reactions, roll a d10 for behavior each turn, and can repeat their Wisdom save at turn end.",
  },
  flesh_to_stone: {
    key: "flesh_to_stone", name: "Flesh to Stone", level: 6, school: "transmutation", classes: ["warlock", "wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 1 minute", requiresSight: true, resolution: "condition",
    saveAbility: "con", concentration: { spell: "flesh_to_stone", rounds: 10 }, condition: { spell: "flesh_to_stone", default: "restrained" },
    description: "Restrain a creature made of flesh. Three failed follow-up saves petrify it; three successes free it.",
  },
  maze: {
    key: "maze", name: "Maze", level: 8, school: "conjuration", classes: ["wizard"],
    castingTime: "action", range: "60 feet", duration: "Concentration, up to 10 minutes", requiresSight: true, resolution: "condition",
    concentration: { spell: "maze", rounds: 100 }, condition: { spell: "maze", default: "banished", noRepeatSave: true },
    description: "Banish a creature to a maze without a save. It can spend an action on a DC 20 Intelligence check to escape.",
  },
  divine_word: {
    key: "divine_word", name: "Divine Word", level: 7, school: "evocation", classes: ["cleric"],
    castingTime: "bonus action", range: "30 feet", duration: "Instantaneous", requiresSight: true, resolution: "condition",
    group: { kind: "selected", count: 100 }, saveAbility: "cha",
    description: "Creatures that hear you save against effects based on current HP. A failed save also banishes eligible extraplanar creatures.",
  },
  feeblemind: {
    key: "feeblemind", name: "Feeblemind", level: 8, school: "enchantment", classes: ["bard", "druid", "warlock", "wizard"],
    castingTime: "action", range: "150 feet", duration: "Instantaneous", requiresSight: true, resolution: "condition",
    saveAbility: "int", damage: "4d6", damageType: "psychic", condition: { spell: "feeblemind", default: "feebleminded", noRepeatSave: true },
    description: "Deal 4d6 psychic damage and, on a failed Intelligence save, reduce Intelligence and Charisma to 1 and prevent spellcasting.",
  },
  weird: {
    key: "weird", name: "Weird", level: 9, school: "illusion", classes: ["wizard"],
    castingTime: "action", range: "120 feet", duration: "Concentration, up to 1 minute", resolution: "condition",
    areaRadiusFeet: 30, saveAbility: "wis", damage: "4d10", damageType: "psychic",
    concentration: { spell: "weird", rounds: 10 }, condition: { spell: "weird", default: "frightened" },
    description: "Frightened creatures save at the start of each turn, taking 4d10 psychic damage on a failure or ending the spell on a success.",
  },
  bestow_curse: {
    key: "bestow_curse", name: "Bestow Curse", level: 3, school: "necromancy", classes: ["bard", "cleric", "wizard"],
    castingTime: "action", range: "touch", duration: "Concentration, up to 1 minute", resolution: "condition",
    saveAbility: "wis", concentration: { spell: "bestow_curse", rounds: 10 },
    condition: { spell: "bestow_curse", default: "cursed", noRepeatSave: true },
    description: "Curse a creature with an ability penalty, hinder attacks against you, threaten its action each turn, or add necrotic damage.",
  },
  contagion: {
    key: "contagion", name: "Contagion", level: 5, school: "necromancy", classes: ["cleric", "druid"],
    castingTime: "action", range: "touch", duration: "7 days", resolution: "attack", attackType: "melee", saveAbility: "con",
    condition: { spell: "contagion", default: "diseased" },
    description: "On a melee spell hit, track three Constitution failures to establish disease or three successes to end it.",
  },
  branding_smite: {
    key: "branding_smite", name: "Branding Smite", level: 2, school: "evocation", classes: ["paladin"],
    castingTime: "bonus action", range: "self", duration: "Concentration, up to 1 minute", resolution: "ward",
    damage: "2d6", damageType: "radiant", upcastDice: 1, concentration: { spell: "branding_smite", rounds: 10 },
    description: "Your next weapon hit deals extra radiant damage and reveals the target for the remaining duration.",
  },
  phantasmal_killer: {
    key: "phantasmal_killer", name: "Phantasmal Killer", level: 4, school: "illusion", classes: ["wizard"],
    range: "120 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition", requiresSight: true,
    concentration: { spell: "phantasmal_killer", rounds: 10 }, condition: { spell: "phantasmal_killer", default: "frightened" },
    saveAbility: "wis", damage: "4d10", damageType: "psychic", upcastDice: 1,
    description: "A creature that fails a Wisdom save is frightened by a private nightmare. At the start of each of its turns, it repeats the save; success ends the spell and failure deals psychic damage.",
  },
  irresistible_dance: {
    key: "irresistible_dance", name: "Irresistible Dance", level: 6, school: "enchantment", classes: ["bard", "wizard"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition", requiresSight: true,
    concentration: { spell: "irresistible_dance", rounds: 10 },
    condition: { spell: "irresistible_dance", default: "dancing", noRepeatSave: true },
    description: "A creature that can be charmed dances in place, has disadvantage on attacks and Dexterity saves, and grants advantage to attackers. It can spend its action to make a Wisdom save to end the spell.",
  },
  arcane_eye: {
    key: "arcane_eye", name: "Arcane Eye", level: 4, school: "divination", classes: ["wizard"],
    range: "30 feet", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "arcane_eye", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Initial position within 30 feet" },
    description: "Place an invisible eye with all-around vision and 30 feet of darkvision. Move it up to 30 feet per action on the same plane. It fits through openings at least 1 inch wide; solid barriers block it.",
  },
  commune: {
    key: "commune", name: "Commune", level: 5, school: "divination", classes: ["cleric"],
    range: "self", duration: "1 minute", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "commune", castingMinutes: 1, durationMinutes: 0, targetLabel: "Deity or divine proxy to contact" },
    description: "Ask up to three yes/no questions. The answers are truthful within the deity's knowledge. Each additional casting before a long rest adds a cumulative 25% chance of getting no answers.",
  },
  create_or_destroy_water: {
    key: "create_or_destroy_water", name: "Create or Destroy Water", level: 1, school: "transmutation", classes: ["cleric", "druid"],
    range: "30 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "create_or_destroy_water", castingMinutes: 0, durationMinutes: 0, targetLabel: "Open container or affected area" },
    description: "Create clean water or destroy water in an open container, make rain, or clear fog. The limit is 10 gallons or a 30-foot cube, plus 10 gallons or 5 feet per slot level above 1st.",
  },
  detect_evil_and_good: {
    key: "detect_evil_and_good", name: "Detect Evil and Good", level: 1, school: "divination", classes: ["cleric", "paladin"],
    range: "self", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "utility",
    exploration: { spell: "detect_evil_and_good", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "Nearby area to sense" },
    description: "Within 30 feet, sense and locate aberrations, celestials, elementals, fey, fiends, and undead, and sense magically consecrated or desecrated places or objects. Blocked by 1 foot of stone, 1 inch of common metal, thin lead, or 3 feet of wood or dirt.",
  },
  detect_thoughts: {
    key: "detect_thoughts", name: "Detect Thoughts", level: 2, school: "divination", classes: ["bard", "sorcerer", "wizard"],
    range: "self", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "utility",
    exploration: { spell: "detect_thoughts", castingMinutes: 0, durationMinutes: 1, concentration: true, targetLabel: "Creature to read or area to search" },
    description: "Read surface thoughts or search for thinking creatures within 30 feet. Creatures with Intelligence 3 or less or no language are unaffected. A deeper probe allows a Wisdom save and alerts the target; an opposed Intelligence check can end the spell.",
  },
  disguise_self: {
    key: "disguise_self", name: "Disguise Self", level: 1, school: "illusion", classes: ["bard", "sorcerer", "wizard"],
    range: "self", duration: "1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "disguise_self", castingMinutes: 0, durationMinutes: 60, targetLabel: "Describe your illusory appearance" },
    description: "Change how you and your worn gear look. Keep the same basic arrangement of limbs and vary apparent height by no more than 1 foot. Touch reveals mismatches; a creature inspecting the disguise can make an Investigation check against your spell save DC.",
  },
  divination: {
    key: "divination", name: "Divination", level: 4, school: "divination", classes: ["cleric"],
    range: "self", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    ritual: { spell: "divination", castingMinutes: 0, durationMinutes: 0, component: "incense and a sacrificial offering worth at least 25 gp in total",
      targetLabel: "Goal, event, or activity in the next seven days" },
    description: "Ask one question about a specific event or activity within seven days. The reply is truthful unless a repeat casting produces a random reading. The chance increases by 25% per additional casting before a long rest.",
  },
  legend_lore: {
    key: "legend_lore", name: "Legend Lore", level: 5, school: "divination", classes: ["bard", "cleric", "wizard"],
    range: "self", duration: "Instantaneous", castingTime: "10 minutes", resolution: "utility",
    exploration: { spell: "legend_lore", castingMinutes: 10, durationMinutes: 0,
      component: "250 gp of incense and four ivory strips worth at least 50 gp each", targetLabel: "Person, place, or object of legendary importance" },
    description: "Learn accurate, possibly figurative lore about a named or described person, place, or object of legendary importance. Prior knowledge improves the detail. The incense is consumed; the ivory is reusable.",
  },
  sending: {
    key: "sending", name: "Sending", level: 3, school: "evocation", classes: ["bard", "cleric", "wizard"],
    range: "unlimited", duration: "1 round", castingTime: "action", resolution: "utility",
    exploration: { spell: "sending", castingMinutes: 0, durationMinutes: 0, targetLabel: "Familiar creature to contact" },
    description: "Send up to 25 words to a familiar creature with Intelligence 1 or higher. It can reply immediately in up to 25 words. Same-plane delivery is reliable; a different plane has a 5% chance of failure.",
  },
  true_seeing: {
    key: "true_seeing", name: "True Seeing", level: 6, school: "divination", classes: ["bard", "cleric", "sorcerer", "warlock", "wizard"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "ward",
    exploration: { spell: "true_seeing", castingMinutes: 0, durationMinutes: 60, component: "eye ointment worth 25 gp (consumed)",
      targetLabel: "Willing hero to grant truesight" },
    description: "Give a willing creature truesight out to 120 feet, reveal magically hidden doors, and let it see into the Ethereal Plane within that range.",
  },
  haste: {
    key: "haste", name: "Haste", level: 3, school: "transmutation", classes: ["sorcerer", "wizard"],
    range: "30 feet", requiresSight: true, duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    concentration: { spell: "haste", rounds: 10 }, condition: { spell: "haste", default: "hasted", noRepeatSave: true },
    description: "Double a willing creature's speed, grant +2 AC and advantage on Dexterity saves, and grant one extra action for one weapon attack, Dash, Disengage, Hide, or Use an Object. When it ends, the target cannot move or act until after its next turn.",
  },
  slow: {
    key: "slow", name: "Slow", level: 3, school: "transmutation", classes: ["sorcerer", "wizard"],
    range: "120 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    areaRadiusFeet: 20, group: { kind: "selected", count: 6 }, saveAbility: "wis",
    concentration: { spell: "slow", rounds: 10 }, condition: { spell: "slow", default: "slowed" },
    description: "Up to six chosen creatures in a 40-foot cube save against halved speed, −2 AC and Dexterity saves, no reactions, one attack per turn, and the choice of an action or bonus action. Repeat the Wisdom save at each turn's end. The delayed-casting rule is host-adjudicated.",
  },
  mirror_image: {
    key: "mirror_image", name: "Mirror Image", level: 2, school: "illusion", classes: ["sorcerer", "warlock", "wizard"],
    range: "self", duration: "1 minute", castingTime: "action", resolution: "ward",
    description: "Three duplicates can redirect sight-based attacks. Roll a d20: 6+ with three images, 8+ with two, or 11+ with one. The struck image has AC 10 + your Dexterity modifier. An image vanishes if hit; blindsight and truesight bypass the illusion.",
  },
  hunters_mark: {
    key: "hunters_mark", name: "Hunter's Mark", level: 1, school: "divination", classes: ["ranger"],
    range: "90 feet", requiresSight: true, duration: "Concentration, up to 1 hour", castingTime: "bonus action", resolution: "ward",
    concentration: { spell: "hunters_mark", rounds: 600 },
    description: "Mark a creature you can see, dealing an extra 1d6 on your weapon hits against it. You have advantage on Perception and Survival checks to find it. After it drops to 0 HP, use a bonus action on a later turn to mark another creature. Slots 3–4 extend concentration to 8 hours; slot 5 or higher extends it to 24 hours.",
  },
  enlarge_reduce: {
    key: "enlarge_reduce", name: "Enlarge/Reduce", level: 2, school: "transmutation", classes: ["sorcerer", "wizard"],
    range: "30 feet", requiresSight: true, duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    saveAbility: "con", concentration: { spell: "enlarge_reduce", rounds: 10 },
    condition: { spell: "enlarge_reduce", default: "enlarged", noRepeatSave: true },
    description: "Change a creature's size by one category. Unwilling creatures can resist with a Constitution save. Enlarge adds advantage on Strength checks and saves and 1d4 weapon damage; Reduce imposes disadvantage and subtracts 1d4, to a minimum of 1.",
  },
  fear: {
    key: "fear", name: "Fear", level: 3, school: "illusion", classes: ["bard", "sorcerer", "warlock", "wizard"],
    range: "self (30-foot cone)", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    saveAbility: "wis", directionalArea: { shape: "cone", length: 30 }, concentration: { spell: "fear", rounds: 10 },
    condition: { spell: "fear", default: "frightened" },
    description: "A failed Wisdom save frightens creatures in the cone. They drop held gear and Dash away when possible. They repeat the save at the end of a turn only if they cannot see the caster. Gear drops and compelled player movement are host-adjudicated.",
  },
  harm: {
    key: "harm", name: "Harm", level: 6, school: "necromancy", classes: ["cleric"],
    range: "60 feet", requiresSight: true, duration: "Instantaneous", castingTime: "action", resolution: "save",
    saveAbility: "con", damage: "14d6", damageType: "necrotic", halfOnSave: true,
    description: "A Constitution save halves the necrotic damage. This spell cannot reduce HP below 1. On a failed save, the damage also reduces maximum HP for one hour or until the disease is cured.",
  },
  banishment: {
    key: "banishment", name: "Banishment", level: 4, school: "abjuration", classes: ["cleric", "paladin", "sorcerer", "warlock", "wizard"],
    range: "60 feet", requiresSight: true, duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition",
    saveAbility: "cha", concentration: { spell: "banishment", rounds: 10 },
    condition: { spell: "banishment", default: "banished", noRepeatSave: true },
    group: { kind: "selected", count: 1 }, extraTargetsOnUpcast: true,
    description: "A failed Charisma save removes the creature from the encounter until concentration ends. Each higher slot adds a target. Whether a creature native to another plane remains there after a full minute is host-adjudicated.",
  },
  foresight: {
    key: "foresight", name: "Foresight", level: 9, school: "divination", classes: ["bard", "druid", "warlock", "wizard"],
    range: "touch", duration: "8 hours", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "foresight", castingMinutes: 1, durationMinutes: 480, targetLabel: "Willing hero to grant foresight" },
    description: "The touched creature cannot be surprised and has advantage on attacks, ability checks, and saves. Attacks against it have disadvantage. Recasting ends your previous Foresight.",
  },
  mind_blank: {
    key: "mind_blank", name: "Mind Blank", level: 8, school: "abjuration", classes: ["bard", "wizard"],
    range: "touch", duration: "24 hours", castingTime: "action", resolution: "ward",
    exploration: { spell: "mind_blank", castingMinutes: 0, durationMinutes: 1440, targetLabel: "Willing hero to protect" },
    description: "Give a willing creature immunity to psychic damage, charm, and magical effects that read its thoughts or emotions or gather information about it through divination.",
  },
  counterspell: {
    key: "counterspell", name: "Counterspell", level: 3, school: "abjuration", classes: ["sorcerer", "warlock", "wizard"],
    range: "60 feet", duration: "Instantaneous", castingTime: "reaction", resolution: "utility", requiresSight: true,
    description: "Interrupt a creature you can see casting a spell within 60 feet. The spell fails if its level is at or below the slot used for Counterspell. Otherwise make a spellcasting ability check against DC 10 + the interrupted spell's level.",
  },
  augury: {
    key: "augury", name: "Augury", level: 2, school: "divination", classes: ["cleric"],
    range: "self", duration: "Instantaneous", castingTime: "1 minute", resolution: "utility",
    ritual: { spell: "augury", castingMinutes: 1, durationMinutes: 0, component: "divination tokens worth at least 25 gp",
      targetLabel: "A specific course of action within the next 30 minutes" },
    description: "Receive an omen of weal, woe, both, or nothing for a specific course of action in the next 30 minutes. Each casting after the first before a long rest adds a cumulative 25 percent chance of a random reading. Later changes in circumstances are outside the omen.",
  },
  clairvoyance: {
    key: "clairvoyance", name: "Clairvoyance", level: 3, school: "divination", classes: ["bard", "cleric", "sorcerer", "wizard"],
    range: "1 mile", duration: "Concentration, up to 10 minutes", castingTime: "10 minutes", resolution: "utility",
    exploration: { spell: "clairvoyance", castingMinutes: 10, durationMinutes: 10, concentration: true,
      component: "a jeweled horn or glass eye worth at least 100 gp", targetLabel: "A familiar or obvious sensor location within 1 mile" },
    description: "Place an invisible, intangible sensor at a familiar or obvious location. See or hear through it from its position, and switch senses as an action. Seeing the sensor requires magic that reveals it.",
  },
  find_the_path: {
    key: "find_the_path", name: "Find the Path", level: 6, school: "divination", classes: ["bard", "cleric", "druid"],
    range: "self", duration: "Concentration, up to 24 hours", castingTime: "1 minute", resolution: "utility",
    exploration: { spell: "find_the_path", castingMinutes: 1, durationMinutes: 1440, concentration: true,
      component: "divination tools worth 100 gp and an object from the destination", targetLabel: "A familiar, fixed destination on this plane" },
    description: "Learn the direction and distance to a specific, familiar, fixed location on the same plane and which route is shortest and most direct at each choice. The spell doesn't guarantee the safest route.",
  },
  find_traps: {
    key: "find_traps", name: "Find Traps", level: 2, school: "divination", classes: ["cleric", "druid", "ranger"],
    range: "120 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "find_traps", castingMinutes: 0, durationMinutes: 0, targetLabel: "Visible area to check for traps" },
    description: "Sense deliberately created traps in line of sight within range. Learn the general nature of the danger, without locating individual traps. The spell doesn't detect natural hazards.",
  },
  knock: {
    key: "knock", name: "Knock", level: 2, school: "transmutation", classes: ["bard", "sorcerer", "wizard"],
    range: "60 feet", duration: "Instantaneous", castingTime: "action", resolution: "utility",
    exploration: { spell: "knock", castingMinutes: 0, durationMinutes: 0, targetLabel: "Visible locked, stuck, or barred object" },
    description: "Release one mundane lock, bar, or obstruction on a visible object, or suppress Arcane Lock for ten minutes. A loud knock from the object is audible up to 300 feet away.",
  },
  locate_creature: {
    key: "locate_creature", name: "Locate Creature", level: 4, school: "divination", classes: ["bard", "cleric", "druid", "paladin", "ranger", "wizard"],
    range: "self", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "locate_creature", castingMinutes: 0, durationMinutes: 60, concentration: true, targetLabel: "Familiar creature or kind of creature" },
    description: "Sense the direction and movement of a familiar creature within 1,000 feet, or the nearest creature of a kind you have seen within 30 feet. A creature in a different form, or separated by at least 10 feet of running water across the direct path, is not detected.",
  },
  locate_object: {
    key: "locate_object", name: "Locate Object", level: 2, school: "divination", classes: ["bard", "cleric", "druid", "paladin", "ranger", "wizard"],
    range: "self", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "utility",
    exploration: { spell: "locate_object", castingMinutes: 0, durationMinutes: 10, concentration: true, targetLabel: "Familiar object or kind of object" },
    description: "Sense the direction and movement of a familiar object within 1,000 feet, or the nearest object of the specified kind. You must have seen a specific object within 30 feet before. Lead of any thickness blocks the spell.",
  },
  nondetection: {
    key: "nondetection", name: "Nondetection", level: 3, school: "abjuration", classes: ["bard", "ranger", "wizard"],
    range: "touch", duration: "8 hours", castingTime: "action", resolution: "utility",
    exploration: { spell: "nondetection", castingMinutes: 0, durationMinutes: 480, component: "diamond dust worth 25 gp",
      targetLabel: "Willing creature or place or object no larger than 10 feet" },
    description: "Protect a willing creature or an object or place no larger than 10 feet in any dimension from being targeted by divination spells or perceived by magical scrying sensors. Consumes diamond dust worth 25 gp.",
  },
  tongues: {
    key: "tongues", name: "Tongues", level: 3, school: "divination", classes: ["bard", "cleric", "sorcerer", "warlock", "wizard"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "utility",
    exploration: { spell: "tongues", castingMinutes: 0, durationMinutes: 60, targetLabel: "Creature to grant understanding" },
    description: "The touched creature understands any spoken language it hears, and any listener who knows at least one language understands its speech. This does not translate writing.",
  },
  spiritual_weapon: {
    key: "spiritual_weapon", name: "Spiritual Weapon", level: 2, school: "evocation", classes: ["cleric"],
    range: "60 feet", duration: "1 minute", castingTime: "bonus action", resolution: "attack", attackType: "melee",
    damage: "1d8", damageType: "force",
    description: "Create a floating weapon. On casting, make a melee spell attack against a creature within 5 feet of it for 1d8 + your spellcasting modifier force damage. On later turns, use a bonus action to move the weapon up to 20 feet and attack again. The damage gains 1d8 every two slot levels above 2nd.",
  },
  freedom_of_movement: {
    key: "freedom_of_movement", name: "Freedom of Movement", level: 4, school: "abjuration", classes: ["bard", "cleric", "druid", "ranger"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "ward",
    description: "A willing target ignores difficult terrain, magical speed reductions, and magical paralysis and restraint. It can spend 5 feet of movement to escape a nonmagical grapple or restraint. Underwater movement and attacks incur no penalties.",
  },
  revivify: {
    key: "revivify", name: "Revivify", level: 3, school: "necromancy", classes: ["cleric", "paladin"],
    range: "touch", duration: "Instantaneous", castingTime: "action", resolution: "revive",
    revival: { minutesSinceDeath: 1, castingMinutes: 0, component: "diamonds worth 300 gp" },
    description: "Return a touched creature that died within the last minute to life with 1 HP. Cannot restore missing body parts or reverse death from old age. Consumes diamonds worth 300 gp.",
  },
  raise_dead: {
    key: "raise_dead", name: "Raise Dead", level: 5, school: "necromancy", classes: ["bard", "cleric", "paladin"],
    range: "touch", duration: "Instantaneous", castingTime: "1 hour", resolution: "revive",
    revival: { minutesSinceDeath: 14400, castingMinutes: 60, penalty: true, component: "a diamond worth 500 gp" },
    description: "Restore a willing creature dead for no more than ten days to 1 HP. Neutralizes poisons and nonmagical diseases, but cannot restore missing vital organs or return undead. The target's recovery penalty starts at −4 and decreases by 1 per long rest. Consumes a 500 gp diamond.",
  },
  resurrection: {
    key: "resurrection", name: "Resurrection", level: 7, school: "necromancy", classes: ["bard", "cleric"],
    range: "touch", duration: "Instantaneous", castingTime: "1 hour", resolution: "revive",
    revival: { minutesSinceDeath: 52_560_000, castingMinutes: 60, fullHp: true, penalty: true, component: "a diamond worth 1,000 gp" },
    description: "Return a willing creature dead no more than a century to full HP, restoring body parts and curing normal poison and disease. It cannot raise undead or reverse old age. Recovery imposes a −4 penalty, reduced by 1 per long rest. If the death was at least a year ago, the caster cannot cast and has disadvantage on attacks, saves, and checks until a long rest. Consumes a 1,000 gp diamond.",
  },
  true_resurrection: {
    key: "true_resurrection", name: "True Resurrection", level: 9, school: "necromancy", classes: ["cleric", "druid"],
    range: "touch", duration: "Instantaneous", castingTime: "1 hour", resolution: "revive",
    revival: { minutesSinceDeath: 105_120_000, castingMinutes: 60, fullHp: true, component: "holy water and diamonds worth 25,000 gp" },
    description: "Return a willing creature dead no more than two centuries to full HP unless it died of old age. Ends poisons, diseases, and curses, restores missing parts, and can create a new body if the original no longer exists and you name the creature. Consumes holy water and diamonds worth 25,000 gp.",
  },
  greater_restoration: {
    key: "greater_restoration", name: "Greater Restoration", level: 5, school: "abjuration", classes: ["bard", "cleric", "druid"],
    range: "touch", duration: "Instantaneous", castingTime: "action", resolution: "restore",
    description: "Reduce exhaustion by one level or end one charm, petrification, curse, ability-score reduction, or maximum-HP reduction. Consumes diamond dust worth 100 gp.",
  },
  remove_curse: {
    key: "remove_curse", name: "Remove Curse", level: 3, school: "abjuration", classes: ["cleric", "paladin", "warlock", "wizard"],
    range: "touch", duration: "Instantaneous", castingTime: "action", resolution: "restore",
    description: "End all curses affecting a creature or object. For a cursed magic item, break the owner's attunement so it can be removed or discarded; the item's curse remains.",
  },
  dispel_magic: {
    key: "dispel_magic", name: "Dispel Magic", level: 3, school: "abjuration", classes: ["bard", "cleric", "druid", "paladin", "sorcerer", "warlock", "wizard"],
    range: "120 feet", duration: "Instantaneous", castingTime: "action", resolution: "dispel",
    description: "Choose a creature, object, or magical effect. Spells at or below the slot you use end on that target. For each higher-level spell, make a spellcasting ability check against DC 10 + that spell's level.",
  },
  speak_with_dead: {
    key: "speak_with_dead", name: "Speak with Dead", level: 3, school: "necromancy", classes: ["bard", "cleric"],
    range: "10 feet", duration: "10 minutes", castingTime: "action", resolution: "utility",
    description: "Ask up to five questions of a corpse with a mouth that is not undead and has not been targeted by this spell in the past ten days. Answers reflect what the creature knew in life. It cannot learn new information and need not be truthful toward a hostile caster.",
  },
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
  animal_shapes: {
    key: "animal_shapes", name: "Animal Shapes", level: 8, school: "transmutation", classes: ["druid"], range: "30 feet",
    duration: "Concentration, up to 24 hours", castingTime: "action", resolution: "utility",
    concentration: { spell: "animal_shapes", rounds: 14400 },
    description: "Transform willing creatures into Large or smaller beasts of CR 4 or less. Spend another action to change their forms.",
  },
  polymorph: {
    key: "polymorph", name: "Polymorph", level: 4, school: "transmutation", classes: ["bard", "druid", "sorcerer", "wizard"],
    range: "60 feet", requiresSight: true, duration: "Concentration, up to 1 hour", castingTime: "action",
    resolution: "utility", saveAbility: "wis", concentration: { spell: "polymorph", rounds: 600 },
    description: "Change a creature into a beast of no higher challenge than its challenge rating or level. Unwilling creatures make a Wisdom save.",
  },
  shapechange: {
    key: "shapechange", name: "Shapechange", level: 9, school: "transmutation", classes: ["druid", "wizard"], range: "self",
    duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "utility", concentration: { spell: "shapechange", rounds: 600 },
    description: "Assume a familiar creature form of CR no higher than your level. Change form again as an action without gaining current HP.",
  },
  true_polymorph: {
    key: "true_polymorph", name: "True Polymorph", level: 9, school: "transmutation", classes: ["bard", "warlock", "wizard"],
    range: "30 feet", requiresSight: true, duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "utility",
    saveAbility: "wis", concentration: { spell: "true_polymorph", rounds: 600 },
    description: "Transform a creature into another creature of no higher challenge. If you maintain concentration for the full hour, it can be dispelled but no longer needs concentration.",
  },
  prismatic_wall: {
    key: "prismatic_wall", name: "Prismatic Wall", level: 9, school: "abjuration", classes: ["wizard"], range: "60 feet",
    duration: "10 minutes", castingTime: "action", resolution: "ward", requiresSight: true, saveAbility: "dex",
    areaShape: { kind: "wall", length: 90 }, areaEffect: { spell: "prismatic_wall", rounds: 100 },
    description: "Place a seven-layer wall of light. Designated creatures cross safely. Others risk blindness nearby and a save against each intact layer when they cross.",
  },
  wish: {
    key: "wish", name: "Wish", level: 9, school: "conjuration", classes: ["sorcerer", "wizard"], range: "self",
    duration: "Instantaneous", castingTime: "action", resolution: "utility",
    description: "Duplicate another spell of 8th level or lower without preparation or components. Other wishes are resolved by the DM.",
  },
  feather_fall: {
    key: "feather_fall", name: "Feather Fall", level: 1, school: "transmutation", classes: ["bard", "sorcerer", "wizard"], range: "60 feet",
    duration: "1 minute", castingTime: "reaction", resolution: "ward",
    description: "React when creatures fall. Up to five falling creatures in range descend slowly and take no falling damage if they land before the spell ends.",
  },
  hellish_rebuke: {
    key: "hellish_rebuke", name: "Hellish Rebuke", level: 1, school: "evocation", classes: ["warlock"], range: "60 feet",
    duration: "Instantaneous", castingTime: "reaction", resolution: "save", saveAbility: "dex", requiresSight: true,
    damage: "2d10", damageType: "fire", upcastDice: 1, halfOnSave: true,
    description: "React when a creature you can see damages you, dealing fire damage with a Dexterity save for half.",
  },
  arcane_hand: {
    key: "arcane_hand", name: "Arcane Hand", level: 5, school: "evocation", classes: ["wizard"],
    range: "120 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "utility",
    concentration: { spell: "arcane_hand", rounds: 10 },
    description: "Create a hand of force. Move and command it on casting and as a bonus action: strike, push, grasp, crush, or interpose.",
  },
  compulsion: {
    key: "compulsion", name: "Compulsion", level: 4, school: "enchantment", classes: ["bard"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "condition", requiresSight: true,
    group: { kind: "selected", count: 100 }, saveAbility: "wis", condition: { spell: "compulsion", default: "compelled" },
    concentration: { spell: "compulsion", rounds: 10 },
    description: "Choose creatures you can see that can hear you. Use a bonus action to direct affected creatures to move on their next turn.",
  },
  delayed_blast_fireball: {
    key: "delayed_blast_fireball", name: "Delayed Blast Fireball", level: 7, school: "evocation", classes: ["sorcerer", "wizard"],
    range: "150 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 20, areaEffect: { spell: "delayed_blast_fireball", rounds: 10 },
    concentration: { spell: "delayed_blast_fireball", rounds: 10 }, saveAbility: "dex", halfOnSave: true,
    damage: "12d6", damageType: "fire", upcastDice: 1,
    description: "Place a glowing bead that gains 1d6 fire damage at the end of each of your turns and explodes when concentration ends.",
  },
  earthquake: {
    key: "earthquake", name: "Earthquake", level: 8, school: "evocation", classes: ["cleric", "druid", "sorcerer"],
    range: "500 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward", requiresSight: true,
    areaRadiusFeet: 100, areaEffect: { spell: "earthquake", rounds: 10 }, concentration: { spell: "earthquake", rounds: 10 }, saveAbility: "dex",
    description: "Shake a 100-foot area of ground into difficult terrain, knocking creatures prone and disrupting concentration.",
  },
  prismatic_spray: {
    key: "prismatic_spray", name: "Prismatic Spray", level: 7, school: "evocation", classes: ["sorcerer", "wizard"],
    range: "self", duration: "Instantaneous", castingTime: "action", resolution: "save", saveAbility: "dex",
    directionalArea: { shape: "cone", length: 60 }, halfOnSave: true,
    description: "A 60-foot cone hits each creature with one or two randomly determined rays of damage, petrification, or planar exile.",
  },
  reverse_gravity: {
    key: "reverse_gravity", name: "Reverse Gravity", level: 7, school: "transmutation", classes: ["druid", "sorcerer", "wizard"],
    range: "100 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 50, areaEffect: { spell: "reverse_gravity", rounds: 10 }, concentration: { spell: "reverse_gravity", rounds: 10 }, saveAbility: "dex",
    description: "Unanchored creatures fall upward, then fall back when the spell ends. Confirm reachable anchors and any ceiling with the DM.",
  },
  storm_of_vengeance: {
    key: "storm_of_vengeance", name: "Storm of Vengeance", level: 9, school: "conjuration", classes: ["druid"],
    range: "sight", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward", requiresSight: true,
    areaRadiusFeet: 360, areaEffect: { spell: "storm_of_vengeance", rounds: 10 },
    concentration: { spell: "storm_of_vengeance", rounds: 10 }, saveAbility: "con",
    description: "A vast storm escalates through thunder, acid rain, chosen lightning strikes, hail, and freezing wind.",
  },
  telekinesis: {
    key: "telekinesis", name: "Telekinesis", level: 5, school: "transmutation", classes: ["sorcerer", "wizard"],
    range: "60 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "utility", requiresSight: true,
    concentration: { spell: "telekinesis", rounds: 100 },
    description: "Contest the Strength of a Huge or smaller creature to move it up to 30 feet and restrain it until the end of your next turn.",
  },
  time_stop: {
    key: "time_stop", name: "Time Stop", level: 9, school: "transmutation", classes: ["sorcerer", "wizard"],
    range: "self", duration: "Instantaneous", castingTime: "action", resolution: "ward",
    description: "Take 1d4 + 1 extra turns without advancing initiative. The effect ends when you affect another creature.",
  },
  wall_of_ice: {
    key: "wall_of_ice", name: "Wall of Ice", level: 6, school: "evocation", classes: ["wizard"],
    range: "120 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaShape: { kind: "wall", length: 100 }, areaEffect: { spell: "wall_of_ice", rounds: 100 },
    concentration: { spell: "wall_of_ice", rounds: 100 }, saveAbility: "dex", halfOnSave: true,
    damage: "10d6", damageType: "cold", upcastDice: 2,
    description: "Build a breakable wall that damages creatures it displaces. Breached panels leave a sheet of damaging frigid air.",
  },
  sanctuary: {
    key: "sanctuary", name: "Sanctuary", level: 1, school: "abjuration", classes: ["cleric"],
    range: "30 feet", duration: "1 minute", castingTime: "bonus action", resolution: "ward",
    description: "Ward a creature against direct attacks and harmful spells unless the attacker passes a Wisdom save.",
  },
  warding_bond: {
    key: "warding_bond", name: "Warding Bond", level: 2, school: "abjuration", classes: ["cleric"],
    range: "touch", duration: "1 hour", castingTime: "action", resolution: "ward",
    description: "While within 60 feet, the other creature gains +1 AC and saves and resistance to damage. The caster shares its damage.",
  },
  dispel_evil_and_good: {
    key: "dispel_evil_and_good", name: "Dispel Evil and Good", level: 5, school: "abjuration", classes: ["cleric", "paladin"],
    range: "self", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    concentration: { spell: "dispel_evil_and_good", rounds: 10 },
    description: "Celestials, elementals, fey, fiends, and undead have disadvantage attacking you. End the ward to break an enchantment or dismiss an outsider.",
  },
  holy_aura: {
    key: "holy_aura", name: "Holy Aura", level: 8, school: "abjuration", classes: ["cleric"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    group: { kind: "selected", count: 100 }, concentration: { spell: "holy_aura", rounds: 10 },
    description: "Choose nearby creatures. They gain advantage on saves, attacks against them have disadvantage, and fiends and undead risk blindness on melee hits.",
  },
  resilient_sphere: {
    key: "resilient_sphere", name: "Resilient Sphere", level: 4, school: "evocation", classes: ["wizard"],
    range: "30 feet", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    concentration: { spell: "resilient_sphere", rounds: 10 }, saveAbility: "dex",
    description: "Enclose a Large or smaller creature in a force sphere. An unwilling target can make a Dexterity save.",
  },
  antilife_shell: {
    key: "antilife_shell", name: "Antilife Shell", level: 5, school: "abjuration", classes: ["druid"],
    range: "self", duration: "Concentration, up to 1 hour", castingTime: "action", resolution: "ward",
    concentration: { spell: "antilife_shell", rounds: 600 },
    description: "A moving 10-foot barrier keeps living creatures from crossing it or reaching through it with ordinary melee attacks.",
  },
  globe_of_invulnerability: {
    key: "globe_of_invulnerability", name: "Globe of Invulnerability", level: 6, school: "abjuration", classes: ["sorcerer", "wizard"],
    range: "self", duration: "Concentration, up to 1 minute", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 10, areaEffect: { spell: "globe_of_invulnerability", rounds: 10 },
    concentration: { spell: "globe_of_invulnerability", rounds: 10 },
    description: "A stationary globe blocks spells cast outside it of 5th level or lower. A higher slot raises the threshold.",
  },
  wall_of_force: {
    key: "wall_of_force", name: "Wall of Force", level: 5, school: "evocation", classes: ["wizard"],
    range: "120 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaShape: { kind: "wall", length: 100 }, areaEffect: { spell: "wall_of_force", rounds: 100 },
    concentration: { spell: "wall_of_force", rounds: 100 },
    description: "An invisible wall blocks creatures and effects. Dispel Magic cannot remove it; Disintegrate destroys it.",
  },
  forcecage: {
    key: "forcecage", name: "Forcecage", level: 7, school: "evocation", classes: ["bard", "warlock", "wizard"],
    range: "100 feet", duration: "1 hour", castingTime: "action", resolution: "ward",
    areaRadiusFeet: 5, areaEffect: { spell: "forcecage", rounds: 600 },
    description: "Enclose a zone in a solid force box. Magical travel through it requires a Charisma save.",
  },
  wall_of_stone: {
    key: "wall_of_stone", name: "Wall of Stone", level: 5, school: "evocation", classes: ["druid", "sorcerer", "wizard"],
    range: "120 feet", duration: "Concentration, up to 10 minutes", castingTime: "action", resolution: "ward",
    areaShape: { kind: "wall", length: 100 }, areaEffect: { spell: "wall_of_stone", rounds: 100 },
    concentration: { spell: "wall_of_stone", rounds: 100 },
    description: "Create a stone wall joined to solid stone. It becomes permanent if concentration lasts for the full duration.",
  },
  protection_from_evil_and_good: {
    key: "protection_from_evil_and_good", name: "Protection from Evil and Good", level: 1, school: "abjuration",
    classes: ["cleric", "paladin", "warlock", "wizard"], range: "touch", duration: "Concentration, up to 10 minutes",
    castingTime: "action", resolution: "ward", concentration: { spell: "protection_from_evil_and_good", rounds: 100 },
     description: "Aberrations, celestials, elementals, fey, fiends, and undead have disadvantage on attacks against the protected creature and cannot charm, frighten, or possess it. The target has advantage on new saves against such effects already in place.",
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
    exploration: { spell: "mage_armor", castingMinutes: 0, durationMinutes: 480, targetLabel: "Willing unarmored hero" },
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
    resolution: "utility", explorationEffects: ["weather", "bloom", "sensory", "ignite", "extinguish"],
    description: "Forecast the local weather, open a bud, flower, or seed pod, create a harmless sensory effect, or light or snuff out a small flame.",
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
    exploration: { spell: "false_life", castingMinutes: 0, durationMinutes: 60, targetLabel: "Yourself" },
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
    duration: "Instantaneous", resolution: "restore", restores: ["blinded", "deafened", "paralyzed", "poisoned", "diseased"],
    description: "Touch a creature to end one supported condition: blinded, deafened, paralyzed, or poisoned.",
  },
  heal: {
    key: "heal", name: "Heal", level: 6, school: "evocation",
    classes: ["cleric", "druid"], castingTime: "action", range: "60 feet", requiresSight: true,
    duration: "Instantaneous", resolution: "heal", fixedHealing: { amount: 70, perSlot: 10 }, restores: ["blinded", "deafened", "diseased", "feebleminded"],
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

function lineageCantrip(lineage?: Lineage): SpellKey | undefined {
  return lineage?.key === "tiefling" ? "thaumaturgy" : highElfCantrip(lineage);
}

export function cantripOptions(className: ClassName, lineage?: Lineage): Spell[] {
  const racial = lineageCantrip(lineage);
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
  supplies?: CharacterSupplies;
  className: ClassName;
  level: number;
  abilities: Record<Ability, number>;
  lineage?: Lineage;
  preparedSpells?: SpellKey[];
  cantrips?: SpellKey[];
  divineDomain?: Character["divineDomain"];
  martialTraining?: Character["martialTraining"];
}

const lifeDomainSpellKeys = ["bless", "cure_wounds", "lesser_restoration", "spiritual_weapon", "beacon_of_hope", "revivify",
  "death_ward", "freedom_of_movement", "mass_cure_wounds", "raise_dead"] as const;

const devotionSpellKeys = ["protection_from_evil_and_good", "sanctuary", "lesser_restoration", "zone_of_truth",
  "beacon_of_hope", "dispel_magic", "freedom_of_movement", "guardian_of_faith", "commune", "flame_strike"] as const;

const landSpells: Record<NonNullable<CharacterSupplies["landCircle"]>["terrain"], readonly SpellKey[]> = {
  arctic: ["hold_person", "spike_growth", "sleet_storm", "slow", "freedom_of_movement", "ice_storm", "commune_with_nature", "cone_of_cold"],
  coast: ["mirror_image", "misty_step", "water_breathing", "water_walk", "control_water", "freedom_of_movement", "conjure_elemental", "scrying"],
  desert: ["blur", "silence", "create_food_and_water", "protection_from_energy", "blight", "hallucinatory_terrain", "insect_plague", "wall_of_stone"],
  forest: ["barkskin", "spider_climb", "call_lightning", "plant_growth", "divination", "freedom_of_movement", "commune_with_nature", "tree_stride"],
  grassland: ["invisibility", "pass_without_trace", "daylight", "haste", "divination", "freedom_of_movement", "dream", "insect_plague"],
  mountain: ["spider_climb", "spike_growth", "lightning_bolt", "meld_into_stone", "stone_shape", "stoneskin", "passwall", "wall_of_stone"],
  swamp: ["acid_arrow", "darkness", "stinking_cloud", "water_walk", "freedom_of_movement", "locate_creature", "insect_plague", "scrying"],
  underdark: ["spider_climb", "web", "gaseous_form", "stinking_cloud", "greater_invisibility", "stone_shape", "cloudkill", "insect_plague"],
};

export function landCircleFor(character: Pick<SpellPreparer, "className" | "level" | "supplies">) {
  return character.className === "druid" && character.level >= 2 ? character.supplies?.landCircle : undefined;
}

export function canChooseEvocationSchool(character: Pick<Character, "className" | "level" | "supplies">): boolean {
  return character.className === "wizard" && character.level >= 2 && !character.supplies?.evocationSchool;
}

export function spellCopyCost(character: Pick<Character, "className" | "supplies">, spell: Spell) {
  const scale = character.className === "wizard" && character.supplies?.evocationSchool && spell.school === "evocation" ? 1 : 2;
  return { copper: 2500 * scale * spell.level, minutes: 60 * scale * spell.level };
}

export function sculptSpellLimit(character: Pick<Character, "className" | "level" | "supplies">, spell: Spell, slotLevel: number): number {
  return character.className === "wizard" && character.level >= 2 && character.supplies?.evocationSchool &&
    spell.school === "evocation" && spell.resolution === "save" && spell.halfOnSave && spellUsesZones(spell) &&
    spell.duration.toLowerCase() === "instantaneous" && spell.key !== "prismatic_spray" && slotLevel >= spell.level
    ? slotLevel + 1 : 0;
}

export function classCantripOptions(character: SpellPreparer) {
  const bonus = landCircleFor(character)?.cantrip;
  const tome = pactTomeCantrips(character);
  return cantripOptions(character.className, character.lineage).filter(spell => spell.key !== bonus && !tome.includes(spell.key));
}

export function domainSpellsFor(character: Pick<SpellPreparer, "className" | "level" | "divineDomain" | "martialTraining">): Spell[] {
  if (isDevotion(character)) return devotionSpellKeys.map(key => SPELLS[key])
    .filter(spell => spell.level <= maxSpellLevelFor("paladin", character.level));
  if (character.className !== "cleric" || character.divineDomain !== "life") return [];
  const maximum = maxSpellLevelFor(character.className, character.level);
  return lifeDomainSpellKeys.map((key) => SPELLS[key]).filter(({ level }) => level <= maximum);
}

const FIEND_SPELLS: SpellKey[] = ["burning_hands", "command", "blindness_deafness", "scorching_ray", "fireball",
  "stinking_cloud", "fire_shield", "wall_of_fire", "flame_strike", "hallow"];

export function isFiendSpell(character: Pick<Character, "className" | "supplies">, key: SpellKey) {
  return character.className === "warlock" && character.supplies?.fiendPatron === true && FIEND_SPELLS.includes(key);
}

export function alwaysPreparedSpells(character: SpellPreparer): Spell[] {
  const land = landCircleFor(character);
  return land ? landCircleSpells(land.terrain, character.level) : domainSpellsFor(character);
}

export function landCircleSpells(terrain: keyof typeof landSpells, level: number): Spell[] {
  return landSpells[terrain].map(key => SPELLS[key]).filter(spell => spell.level <= maxSpellLevelFor("druid", level));
}

export function selectableSpellsFor(character: SpellPreparer): Spell[] {
  const domain = new Set(alwaysPreparedSpells(character).map(({ key }) => key));
  const options = preparableSpellsFor(character.className, character.level).filter(({ key }) => !domain.has(key));
  if (character.className === "warlock" && character.supplies?.fiendPatron) {
    const maximum = maxSpellLevelFor("warlock", character.level);
    options.push(...FIEND_SPELLS.map((key) => SPELLS[key]).filter((spell) => spell.level <= maximum));
  }
  return options;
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

export function blastInvocationActive(character: Pick<SpellPreparer, "supplies">) {
  return character.supplies?.invocations?.known.some(key => key === "agonizing_blast" || key === "eldritch_spear" || key === "repelling_blast");
}

/** Apply to the base spell, including when a saved beam resumes from its key. */
export function spellForCaster(character: SpellPreparer, spell: Spell): Spell {
  if (spell.key !== "eldritch_blast" || character.className !== "warlock" || character.level < 2) return spell;
  const known = character.supplies?.invocations?.known;
  if (!known) return spell;
  return { ...spell,
    range: known.includes("eldritch_spear") ? "300 feet" : SPELLS.eldritch_blast.range,
    damage: SPELLS.eldritch_blast.damage! + (known.includes("agonizing_blast") ? formatModifier(abilityModifier(character.abilities.cha)) : ""),
  };
}

export function pactTomeCantrips(character: Pick<SpellPreparer, "className" | "level" | "supplies">): readonly SpellKey[] {
  return character.className === "warlock" && character.level >= 3 && !character.supplies?.shadowsLost ? character.supplies?.pactTome ?? [] : [];
}

export function hasBookOfAncientSecrets(character: Parameters<typeof hasPactChain>[0]) {
  return character.className === "warlock" && (character.level ?? 0) >= 3 && Boolean(character.supplies?.pactTome && !character.supplies.shadowsLost &&
    character.supplies.invocations?.known.includes("book_of_ancient_secrets") && character.supplies.ancientRituals);
}

export function tomeRitualOptions(maxLevel: number) {
  return Object.values(SPELLS).filter(spell => spell.ritual && spell.level <= maxLevel);
}

function isTomeCantrip(spell: Spell) {
  return spell.level === 0 && spell.classes.length > 0 && spell.key !== "toll_the_dead";
}

export function tomeCantripOptions(character: SpellPreparer): Spell[] {
  const known = new Set(characterSpells(character).map(spell => spell.key));
  return SPELL_KEYS.map(key => SPELLS[key]).filter(spell => isTomeCantrip(spell) && !known.has(spell.key));
}

export function validPactTome(character: SpellPreparer): boolean {
  const tome = character.supplies?.pactTome;
  return !tome || (character.className === "warlock" && character.level >= 3 && tome.length === 3 && new Set(tome).size === 3 &&
    tome.every(key => isTomeCantrip(SPELLS[key]) && !character.cantrips?.includes(key)));
}

/** Cantrips plus the prepared leveled spells, ready to display or cast. */
export function characterSpells(character: SpellPreparer): Spell[] {
  const ancestryCantrip = lineageCantrip(character.lineage);
  const racial = ancestryCantrip ? [SPELLS[ancestryCantrip]] : [];
  if (castingAbilityFor(character.className) === null) return racial;
  const prepared = new Set(normalizePreparedSpells(character).preparedSpells);
  const leveled = selectableSpellsFor(character).filter((spell) => prepared.has(spell.key));
  const options = classCantripOptions(character);
  const limit = cantripLimit(character.className, character.level);
  const cantrips = character.cantrips ? options.filter(({ key }) => character.cantrips!.includes(key)).slice(0, limit)
    : options.slice(0, limit);
  // Older characters may have used a class pick on a cantrip now granted by their lineage.
  if (ancestryCantrip && character.cantrips?.includes(ancestryCantrip) && cantrips.length < limit) {
    const replacement = options.find(({ key }) => !cantrips.some((cantrip) => cantrip.key === key));
    if (replacement) cantrips.push(replacement);
  }
  const bonus = landCircleFor(character)?.cantrip;
  const granted = bonus ? [bonus] : pactTomeCantrips(character);
  return [...racial, ...[...cantrips, ...granted.map(key => SPELLS[key])].filter(spell => !racial.some(entry => entry.key === spell.key))
    .map(spell => spellForCaster(character, spell)),
     ...leveled, ...alwaysPreparedSpells(character), ...(hasPactChain(character) ? [SPELLS.find_familiar] : []),
     ...mysticArcanumSpells(character)];
}

const MYSTIC_ARCANUM_SPELLS = ["circle_of_death", "finger_of_death", "power_word_stun", "power_word_kill"] as const;

export function arcanumOptions(rank: number) {
  return SPELL_KEYS.map((key) => SPELLS[key]).filter((spell) =>
    rank >= 6 && spell.level === rank && spell.classes.includes("warlock"));
}

/** Old saves and undecided ranks retain the original defaults. */
export function mysticArcanumSpells({ className, level, supplies }: Pick<SpellPreparer, "className" | "level" | "supplies">): Spell[] {
  if (className !== "warlock" || level < 11) return [];
  return MYSTIC_ARCANUM_SPELLS.slice(0, 1 + Math.floor((level - 11) / 2)).map((key) =>
    SPELLS[supplies?.arcana?.find((choice) => SPELLS[choice].level === SPELLS[key].level) ?? key]);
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
  const options = selectableSpellsFor(character).map((spell) => spell.key);
  if (new Set(spells).size !== spells.length) {
    return { ok: false, error: "Choose each spell only once." };
  }
  const domain = new Set(alwaysPreparedSpells(character).map(({ key }) => key));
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
  if (cantrips && blastInvocationActive(character) && !cantrips.includes("eldritch_blast") && !pactTomeCantrips(character).includes("eldritch_blast")) {
    return { ok: false, error: "Keep Eldritch Blast while you have an invocation that requires it." };
  }
  if (cantrips !== undefined && !validCantripSelection(character, cantrips)) {
    return { ok: false, error: `Choose up to ${cantripLimit(character.className, character.level)} different cantrips available to this character.` };
  }
  const ordered = SPELL_KEYS.filter((key) => spells.includes(key));
  return { ok: true, character: { ...character, preparedSpells: ordered, ...(cantrips && { cantrips }) } };
}

export function learnsSpells(className: ClassName) {
  return KNOWN_SPELL_LIMITS[className] !== undefined;
}

/** Initial character choices are free. Subsequent lists take one minute per spell level. */
export function preparationMinutes(character: Character, keys: SpellKey[]) {
  if (!character.supplies?.preparation || (keys.length === character.preparedSpells.length &&
    keys.every((key) => character.preparedSpells.includes(key)))) return 0;
  return keys.reduce((sum, key) => sum + SPELLS[key].level, 0);
}

export function spellbookLimit(level: number) {
  return 6 + 2 * (level - 1);
}

export function validSpellbook(character: SpellPreparer, book: SpellKey[]) {
  const copied = new Set(character.supplies?.copiedSpells);
  const free = book.filter((key) => !copied.has(key));
  const previous = character.supplies?.lostWizardPicks ?? [];
  if (character.className !== "wizard" || new Set(book).size !== book.length ||
    copied.size !== (character.supplies?.copiedSpells?.length ?? 0) || free.length + copied.size !== book.length ||
      free.length + previous.length > spellbookLimit(character.level) || book.some((key) =>
      !SPELLS[key].classes.includes("wizard") || !SPELLS[key].level ||
      SPELLS[key].level > maxSpellLevelFor("wizard", character.level))) return false;
  // A level-up pick cannot be assigned to a spell unavailable at that level.
  for (let rank = 2; rank <= 9; rank++) {
    const picks = 2 * Math.max(0, character.level - (rank * 2 - 2));
    if (free.filter((key) => SPELLS[key].level >= rank).length + previous.filter(level => level >= rank).length > picks) return false;
  }
  return true;
}

export function bookRituals(character: Character) {
  if (hasBookOfAncientSecrets(character)) return character.supplies!.ancientRituals!.map(key => SPELLS[key]);
  if (character.className !== "wizard") return [];
  return (character.supplies?.spellbook ?? []).map((key) => SPELLS[key])
    .filter((spell) => canCastAsRitual(character, spell) && !character.preparedSpells.includes(spell.key));
}

/** First explicit save confirms a new or legacy hero's choices, replacing generated defaults. */
export function learnSpells(character: Character, spells: SpellKey[], cantrips?: SpellKey[], additions: SpellKey[] = []): PrepareSpellsResult<Character> {
  if (character.className === "wizard" && character.supplies?.spellbookLost) {
    return { ok: false, error: "Replace the lost spellbook before preparing spells." };
  }
  const racial = lineageCantrip(character.lineage);
  const classCantrips = new Set(classCantripOptions(character).map(spell => spell.key));
  const current = characterSpells(character).filter(({ key }) => classCantrips.has(key)).map(({ key }) => key);
  if (character.cantrips && cantrips && current.some((key) => !cantrips.includes(key))) {
    return { ok: false, error: "Keep previously learned cantrips. You may fill open choices." };
  }
  if (cantrips && racial && cantrips.includes(racial)) return { ok: false, error: "Choose class cantrips separately from your ancestry." };
  const result = prepareSpells(character, spells, cantrips);
  if (!result.ok) return result;
  const supplies = characterSupplies(character);
  if (character.className === "wizard") {
    const spellbook = [...new Set([...(supplies.spellbook ?? []), ...spells, ...additions])];
    if (!validSpellbook(character, spellbook)) return { ok: false, error:
      "Choose six 1st-level spells and up to two more per wizard level, available at the level learned." };
    const remaining = supplies.foundSpells?.filter((key) => !spellbook.includes(key));
     const scrolls = supplies.foundSpellScrolls?.filter(key => remaining?.includes(key));
     return { ok: true, character: { ...result.character, supplies: { ...supplies, spellbook,
       foundSpells: remaining?.length ? remaining : undefined, foundSpellScrolls: scrolls?.length ? scrolls : undefined,
       revision: supplies.revision + 1 } } };
  }
  if (additions.length) return { ok: false, error: "Only wizards can add spells to a spellbook." };
  if (!learnsSpells(character.className)) return result;
  const removed = character.preparedSpells.filter((key) => !spells.includes(key)).length;
  const previous = supplies.learnedAtLevel;
  if (previous && (spells.length < character.preparedSpells.length || removed > Number(character.level > previous))) {
    return { ok: false, error: "Keep your known spells. You can replace one when you gain a level." };
  }
  const learnedAtLevel = !previous || removed ? character.level : previous;
  return { ok: true, character: { ...result.character, supplies: { ...supplies, learnedAtLevel, revision: supplies.revision + 1 } } };
}

export function validCantripSelection(character: SpellPreparer, cantrips: SpellKey[]): boolean {
  const options = classCantripOptions(character);
  const legacyRacial = character.lineage?.key === "high_elf" && !character.lineage.cantrip ||
    character.lineage?.key === "tiefling" && character.className === "cleric" ? lineageCantrip(character.lineage) : undefined;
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
  if (spell && spell.key === highElfCantrip(character.lineage) && !pactTomeCantrips(character).includes(spell.key)) {
    return abilityModifier(character.abilities.int);
  }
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
  return character.proficiencyBonus + modifier - (character.supplies?.resurrectionPenalty ?? 0);
}

/** Cantrip damage dice multiply at levels 5, 11 and 17. */
export function cantripDiceMultiplier(characterLevel: number): number {
  const level = clampLevel(characterLevel);
  return 1 + (level >= 5 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
}

export function spellUsesAttackSequence(spell: Spell) {
  return spell.group?.kind === "rays" || (spell.twinned === true && spell.resolution === "attack");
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

export function spellDartRolls(spell: Spell, casterLevel: number, slotLevel: number, rng: Rng, savedDamage?: Roll) {
  const damageRoll = savedDamage ?? spellDamageRoll(spell, casterLevel, slotLevel, rng)!;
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

/** Duplications that can be expressed with the combat target, group, or zone picker. */
export function wishCanDuplicate(spell: Spell): boolean {
  return spell.level >= 1 && spell.level <= 8 && supportsCombatSpell(spell) &&
    !["command", "bestow_curse", "contagion", "flesh_to_stone", "enlarge_reduce", "protection_from_energy", "fire_shield",
      "greater_restoration", "minor_illusion", "spiritual_weapon", "hunters_mark"].includes(spell.key);
}

export function counterspellSlots(character: SpellCaster & SpellPreparer): number[] {
  if (!characterSpells(character).some(({ key }) => key === "counterspell")) return [];
  return spellSlotCapacity(character).flatMap((_, index) => index >= 2 && remainingSlots(character, index + 1) > 0 ? [index + 1] : []);
}

export function spellInterruptionCheck(caster: Character, slotLevel: number, castLevel: number, rng?: Rng, minimumFace?: number) {
  return castLevel > slotLevel ? abilityCheck({
    modifier: (spellcastingModifier(caster) ?? 0) + jackOfAllTradesBonus(caster) - (caster.supplies?.resurrectionPenalty ?? 0),
    dc: 10 + castLevel, rng, minimumFace, lucky: hasHalflingLuck(caster.lineage),
  }) : undefined;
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
