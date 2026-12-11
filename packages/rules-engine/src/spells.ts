/**
 * A compact, SRD-compatible spell list. Cantrips are unlimited; leveled spells
 * spend spell slots that a long rest restores. Resolution is deliberately
 * narrow: attacks, saves, automatic damage and healing are rolled here, while
 * utility spells are left to the DM's narration.
 */

import type { Ability, ClassName, CombatConcentration, DamageType, Lineage } from "@dnd/shared";
import { SPELL_KEYS, type SpellKey } from "@dnd/shared";
import {
  abilityModifier,
  defaultRng,
  formatModifier,
  parseDice,
  rollExpression,
  type Rng,
  type Roll,
} from "./dice";
import { CLASS_PRESETS } from "./character";

export { SPELL_KEYS, type SpellKey };

export type SpellResolution = "attack" | "save" | "auto" | "heal" | "stabilize" | "ward" | "utility";

export interface Spell {
  key: SpellKey;
  name: string;
  /** 0 for cantrips, 1-9 for leveled spells. */
  level: number;
  school: string;
  classes: ClassName[];
  castingTime: "action" | "bonus action" | "reaction";
  range: string;
  duration: string;
  requiresSight?: boolean;
  concentration?: { spell: CombatConcentration["spell"]; rounds: number };
  /** Radius about a chosen position in a positioned encounter. */
  areaRadiusFeet?: number;
  resolution: SpellResolution;
  attackType?: "melee" | "ranged";
  saveAbility?: Ability;
  /** Damage dice at the spell's base level, e.g. "1d10". */
  damage?: string;
  damageType?: DamageType;
  /** A successful save halves the damage instead of negating it. */
  halfOnSave?: boolean;
  /** Healing dice at the spell's base level. */
  heal?: string;
  /** Extra damage or healing dice per slot level above the spell's level. */
  upcastDice?: number;
  upcastFlat?: number;
  description: string;
}

/** The combat picker needs an explicit target and an implemented resolution. */
export function supportsCombatSpell(spell: Spell): boolean {
  return spell.castingTime !== "reaction" && spell.resolution !== "utility" &&
    (!spell.concentration || spell.resolution === "ward") &&
    (spell.range === "self" || !spell.range.startsWith("self"));
}

export function spellRangeFeet(spell: Spell): number | null {
  if (spell.range === "touch") return 5;
  if (spell.range === "self") return 0;
  const feet = /^(\d+) feet$/.exec(spell.range);
  return feet ? Number(feet[1]) : null;
}

export const SPELLS: Record<SpellKey, Spell> = {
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
    damage: "3d4+3",
    upcastDice: 1,
    upcastFlat: 1,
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
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "dex",
    damage: "3d6",
    damageType: "fire",
    halfOnSave: true,
    upcastDice: 1,
    description: "A cone of flame erupts from the caster's hands.",
  },
  thunderwave: {
    key: "thunderwave",
    name: "Thunderwave",
    level: 1,
    school: "evocation",
    classes: ["bard", "druid", "wizard", "sorcerer"],
    castingTime: "action",
    range: "self (15-foot cube)",
    duration: "instantaneous",
    resolution: "save",
    saveAbility: "con",
    damage: "2d8",
    damageType: "thunder",
    halfOnSave: true,
    upcastDice: 1,
    description: "A wave of thunderous force pushes nearby creatures away.",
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
    description: "Creatures within 10 feet of the chosen point make a Constitution save, taking half damage on a success.",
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
  return [...cantripsFor(className, level), ...preparableSpellsFor(className, level)];
}

/** Cantrips a class can cast at a level. These are always available. */
export function cantripsFor(className: ClassName, level: number): Spell[] {
  if (maxSpellLevelFor(className, level) <= 0) return [];
  const base = className === "sorcerer" ? 4 : className === "wizard" || className === "cleric" ? 3 : 2;
  const limit = base + Number(level >= 4) + Number(level >= 10);
  return SPELL_KEYS.map((key) => SPELLS[key])
    .filter((spell) => spell.classes.includes(className) && spell.level === 0)
    .slice(0, limit);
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
    preparableSpellsFor(character.className, character.level).length,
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
  const options = preparableSpellsFor(
    character.className,
    character.level,
  ).map((spell) => spell.key);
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
  if (castingAbilityFor(character.className) === null) return [];
  const prepared = new Set(normalizePreparedSpells(character).preparedSpells);
  const leveled = preparableSpellsFor(
    character.className,
    character.level,
  ).filter((spell) => prepared.has(spell.key));
  const cantrips = cantripsFor(character.className, character.level)
    .filter((spell) => !character.lineage || spell.key !== "toll_the_dead");
  return [...cantrips, ...leveled];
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
  const ordered = SPELL_KEYS.filter((key) => spells.includes(key));
  return { ok: true, character: { ...character, preparedSpells: ordered } };
}

/** Everything spellcasting needs from a character sheet. */
export interface SpellCaster {
  className: ClassName;
  level: number;
  abilities: Record<Ability, number>;
  proficiencyBonus: number;
  slotsUsed: number[];
}

/** The ability modifier used for this character's spells. */
export function spellcastingModifier(character: SpellCaster): number | null {
  const ability = castingAbilityFor(character.className);
  if (!ability || maxSpellLevelFor(character.className, character.level) === 0) return null;
  return abilityModifier(character.abilities[ability]);
}

export function spellSaveDC(character: SpellCaster): number | null {
  const modifier = spellcastingModifier(character);
  if (modifier === null) return null;
  return 8 + character.proficiencyBonus + modifier;
}

export function spellAttackBonus(character: SpellCaster): number | null {
  const modifier = spellcastingModifier(character);
  if (modifier === null) return null;
  return character.proficiencyBonus + modifier;
}

/** Cantrip damage dice multiply at levels 5, 11 and 17. */
export function cantripDiceMultiplier(characterLevel: number): number {
  const level = clampLevel(characterLevel);
  return 1 + (level >= 5 ? 1 : 0) + (level >= 11 ? 1 : 0) + (level >= 17 ? 1 : 0);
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
  const extra =
    spell.level === 0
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

export function spellHealingExpression(
  spell: Spell,
  slotLevel: number,
  castingModifier: number,
): string | null {
  if (!spell.heal) return null;
  const extra = Math.max(0, slotLevel - spell.level) * (spell.upcastDice ?? 0);
  return diceExpression(spell.heal, extra, castingModifier);
}

/** Healing dice for a cast, adding the caster's spellcasting modifier. */
export function spellHealingRoll(
  spell: Spell,
  slotLevel: number,
  castingModifier: number,
  rng: Rng = defaultRng,
): Roll | null {
  const expression = spellHealingExpression(spell, slotLevel, castingModifier);
  return expression ? rollExpression(expression, rng) : null;
}

/** Slots still available at a spell level. */
export function remainingSlots(
  character: SpellCaster,
  spellLevel: number,
): number {
  const max = spellSlotsFor(character.className, character.level)[spellLevel - 1] ?? 0;
  return Math.max(0, max - (character.slotsUsed[spellLevel - 1] ?? 0));
}

export function shieldSpellSlots(character: SpellCaster & SpellPreparer): number[] {
  if (!characterSpells(character).some(({ key }) => key === "shield")) return [];
  return spellSlotsFor(character.className, character.level)
    .map((_, index) => index + 1)
    .filter((level) => remainingSlots(character, level) > 0);
}

export type SpendSlotResult<T> =
  | { ok: true; character: T; remaining: number }
  | { ok: false; error: string };

/** Marks one slot of the given level as spent. */
export function spendSpellSlot<T extends SpellCaster>(
  character: T,
  spellLevel: number,
): SpendSlotResult<T> {
  const max = spellSlotsFor(character.className, character.level)[spellLevel - 1] ?? 0;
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
