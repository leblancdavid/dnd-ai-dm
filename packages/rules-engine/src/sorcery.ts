import { characterSupplies, ReadiedMetamagicSchema, ReadiedSpellKeySchema, TwinnedAttackCantripSchema, type Character, type CombatState, type CombatTurn, type FlexibleCastingInput, type Metamagic, type SpellKey } from "@dnd/shared";
import { abilityModifier } from "./dice";
import { spellRangeFeet, spellTargetCount, spendSpellSlot, supportsCombatSpell, type Spell } from "./spells";

export const FLEXIBLE_CASTING_COSTS = [2, 3, 5, 6, 7] as const;

export const METAMAGIC = {
  quickened: { name: "Quickened Spell", cost: 2, description: "Cast an action spell as a bonus action." },
  distant: { name: "Distant Spell", cost: 1, description: "Double a spell’s range of 5 feet or more, or extend touch range to 30 feet." },
  subtle: { name: "Subtle Spell", cost: 1, description: "Cast without verbal or somatic components. Material components still apply." },
  careful: { name: "Careful Spell", cost: 1, description: "Choose creatures that automatically succeed on their saves against the spell. Successful saves can still take damage." },
  extended: { name: "Extended Spell", cost: 1, description: "Double a spell’s duration of at least 1 minute, up to 24 hours." },
  heightened: { name: "Heightened Spell", cost: 3, description: "Give one target disadvantage on its first saving throw against the spell." },
  twinned: { name: "Twinned Spell", cost: 1, description: "Target a second creature with an eligible single-target spell. Costs 1 point for a cantrip or points equal to the slot level." },
  empowered: { name: "Empowered Spell", cost: 1, description: "After rolling spell damage, reroll up to your Charisma modifier in dice (minimum one) and use the new rolls. Can accompany another Metamagic option." },
} satisfies Record<Metamagic, { name: string; cost: number; description: string }>;

export function metamagicLimit({ className, level }: Pick<Character, "className" | "level">) {
  return className !== "sorcerer" || level < 3 ? 0 : level < 10 ? 2 : level < 17 ? 3 : 4;
}

export function validMetamagic(hero: Pick<Character, "className" | "level" | "supplies">) {
  const options = hero.supplies?.metamagic ?? [];
  return options.length <= metamagicLimit(hero) && new Set(options).size === options.length;
}

const distantSpells = new Set<SpellKey>([
  "acid_splash", "chill_touch", "dancing_lights", "fire_bolt", "light", "minor_illusion", "poison_spray", "ray_of_frost", "shocking_grasp",
  "blindness_deafness", "darkness", "darkvision", "enlarge_reduce", "fog_cloud", "hold_person", "invisibility",
    "jump", "mage_armor", "magic_missile", "scorching_ray", "shatter", "sleep", "spider_climb", "true_strike", "web", "feather_fall",
]);
const carefulSpells = new Set<SpellKey>(["burning_hands", "thunderwave", "shatter"]);
const heightenedSpells = new Set<SpellKey>([
  ...carefulSpells, "acid_splash", "poison_spray", "blindness_deafness", "hold_person", "enlarge_reduce", "light",
]);
const extendedSpells = new Set<SpellKey>([
  "blindness_deafness", "blur", "dancing_lights", "darkness", "darkvision", "enlarge_reduce", "expeditious_retreat", "false_life",
  "fog_cloud", "gust_of_wind", "hold_person", "invisibility", "jump", "light", "mage_armor", "minor_illusion", "mirror_image",
  "see_invisibility", "sleep", "spider_climb", "web", "feather_fall",
]);

export function carefulSpellLimit(character: Pick<Character, "abilities">) {
  return Math.max(1, abilityModifier(character.abilities.cha));
}
// Each supported Subtle spell records whether a material component still makes casting perceptible.
const subtleMaterials: Partial<Record<SpellKey, boolean>> = {
  acid_splash: false, chill_touch: false, fire_bolt: false, poison_spray: false, ray_of_frost: false, shocking_grasp: false,
  blindness_deafness: false, blur: false, burning_hands: false, color_spray: true, darkness: true, darkvision: true,
  enlarge_reduce: true, expeditious_retreat: false, false_life: true, fog_cloud: false, hold_person: true, invisibility: true, jump: true,
  mage_armor: true, magic_missile: false, mirror_image: false, misty_step: false, scorching_ray: false,
  see_invisibility: true, shatter: true, sleep: true, thunderwave: false, web: true,
   dancing_lights: true, light: true, minor_illusion: true, true_strike: false, shield: false, feather_fall: true,
};

const extendedExploration = new Set<SpellKey>([
  "alter_self", "charm_person", "comprehend_languages", "detect_magic", "detect_thoughts", "disguise_self",
  "enhance_ability", "false_life", "jump", "levitate", "mage_armor", "silent_image", "suggestion",
]);
const distantExploration = new Set<SpellKey>([
  "jump", "enhance_ability", "knock", "silent_image", "charm_person", "suggestion", "mending", "prestidigitation", "levitate", "mage_armor",
]);
const subtleExploration: Partial<Record<SpellKey, boolean>> = {
  alter_self: false, charm_person: false, comprehend_languages: true, detect_magic: false, detect_thoughts: true,
  disguise_self: false, enhance_ability: true, false_life: subtleMaterials.false_life, jump: subtleMaterials.jump, knock: false,
  levitate: true, mage_armor: subtleMaterials.mage_armor, mage_hand: false, mending: true, prestidigitation: false,
  silent_image: true, suggestion: true,
};

export function canEmpowerSpell(hero: Character, spell: SpellKey, option?: Metamagic, slotLevel = 0, paid = false) {
  return metamagicLimit(hero) > 0 && hero.supplies?.metamagic?.includes("empowered") &&
    sorceryPointsRemaining(hero) >= METAMAGIC.empowered.cost + (option && !paid ? metamagicCost(option, slotLevel) : 0) &&
    ["acid_splash", "fire_bolt", "chill_touch", "ray_of_frost", "shocking_grasp", "poison_spray", "magic_missile",
      "burning_hands", "thunderwave", "shatter", "scorching_ray", "hellish_rebuke"].includes(spell);
}

export function empoweredDiceLimit(hero: Pick<Character, "abilities">) {
  return Math.max(1, abilityModifier(hero.abilities.cha));
}

export function distantExplorationRange(spell: Spell) {
  const range = spellRangeFeet(spell);
  if (!distantExploration.has(spell.key) || range === null) return;
  return spell.range === "touch" ? 30 : range * 2;
}

export function distantExplorationTargetError(spell: Spell, option: Metamagic | undefined, distance?: number) {
  if (option !== "distant") return distance !== undefined ? "Confirm an extended distance only when using Distant Spell." : undefined;
  const range = distantExplorationRange(spell);
  if (range === undefined) return "Distant Spell does not support this exploration cast.";
  if (distance === undefined || !Number.isInteger(distance) || distance < 0 || distance > range) {
    return `For Distant Spell, confirm that all targets are within ${range} feet of the caster.`;
  }
}

export function supportsExplorationMetamagic(spell: Spell, option: Metamagic) {
  return option === "extended" ? extendedExploration.has(spell.key) : option === "distant" ? distantExplorationRange(spell) !== undefined
    : option === "subtle" && subtleExploration[spell.key] !== undefined;
}

export function canUseExplorationMetamagic(hero: Character, spell: Spell, option: Metamagic) {
  return metamagicLimit(hero) > 0 && Boolean(hero.supplies?.metamagic?.includes(option)) &&
    sorceryPointsRemaining(hero) >= METAMAGIC[option].cost && supportsExplorationMetamagic(spell, option);
}

export function isSubtleCastingUnnoticeable(spell: Spell, option?: Metamagic) {
  return option === "subtle" && (subtleMaterials[spell.key] ?? subtleExploration[spell.key]) === false;
}

export function extendedRounds(rounds: number, option?: Metamagic) {
  return option === "extended" && rounds >= 10 ? Math.min(14400, rounds * 2) : rounds;
}

export function extendedMinutes(minutes: number, option?: Metamagic) {
  return option === "extended" && minutes >= 1 ? Math.min(1440, minutes * 2) : minutes;
}

const twinnedSpells = new Set<SpellKey>([
  ...TwinnedAttackCantripSchema.options,
  "poison_spray", "mage_armor", "darkvision", "spider_climb", "invisibility", "hold_person", "blindness_deafness", "enlarge_reduce", "jump",
]);

export function metamagicCost(option: Metamagic, slotLevel: number) {
  return option === "twinned" ? Math.max(1, slotLevel) : METAMAGIC[option].cost;
}

export function metamagicSpell(spell: Spell, option: Metamagic, slotLevel = spell.level): Spell | undefined {
   const sustainedExtension = spell.key === "gust_of_wind" && option === "extended";
   const reactionOption = (spell.key === "feather_fall" && (option === "distant" || option === "extended")) ||
     ((spell.key === "shield" || spell.key === "feather_fall") && option === "subtle");
   if (option === "empowered" || spell.level > 2 || (!reactionOption && !sustainedExtension && !supportsCombatSpell(spell))) return;
  if (option === "twinned") {
    if (!twinnedSpells.has(spell.key) || spellTargetCount(spell, 1, slotLevel) !== 1) return;
    return { ...spell, group: { kind: "selected", count: 2 }, extraTargetsOnUpcast: undefined, twinned: true };
  }
  if (option === "quickened") return spell.castingTime === "action" ? { ...spell, castingTime: "bonus action" } : undefined;
  if (option === "subtle") return subtleMaterials[spell.key] === undefined ? undefined : spell;
  if (option === "careful") return carefulSpells.has(spell.key) ||
    ["acid_splash", "hold_person", "blindness_deafness"].includes(spell.key) ? spell : undefined;
  if (option === "heightened") return heightenedSpells.has(spell.key) ? spell : undefined;
  if (option === "extended") {
    if (!extendedSpells.has(spell.key)) return;
    return {
      ...spell,
      ...(spell.concentration && { concentration: { ...spell.concentration, rounds: extendedRounds(spell.concentration.rounds, option) } }),
      ...(spell.areaEffect && { areaEffect: { ...spell.areaEffect, rounds: extendedRounds(spell.areaEffect.rounds, option) } }),
      ...(spell.temporaryHp && { temporaryHp: { ...spell.temporaryHp, rounds: extendedRounds(spell.temporaryHp.rounds, option) } }),
       ...(spell.condition?.rounds !== undefined && { condition: { ...spell.condition, rounds: extendedRounds(spell.condition.rounds, option) } }),
       ...(spell.hpPool && { hpPool: { ...spell.hpPool, rounds: extendedRounds(spell.hpPool.rounds, option) } }),
    };
  }
  const range = spellRangeFeet(spell);
  if (!distantSpells.has(spell.key) || range === null || range < 5) return;
  return { ...spell, range: `${spell.range === "touch" ? 30 : range * 2} feet` };
}

export function canUseMetamagic(hero: Character, spell: Spell, option: Metamagic, paid = false, slotLevel = spell.level) {
  const cost = metamagicCost(option, slotLevel);
  return metamagicLimit(hero) > 0 && Boolean(hero.supplies?.metamagic?.includes(option)) &&
    (paid ? (hero.supplies?.sorceryPointsSpent ?? 0) >= cost : sorceryPointsRemaining(hero) >= cost)
    ? metamagicSpell(spell, option, slotLevel) : undefined;
}

export function readyMetamagicSpell(hero: Character, spell: Spell, option: Metamagic, paid = false) {
  if (ReadiedSpellKeySchema.safeParse(spell.key).success && ReadiedMetamagicSchema.safeParse(option).success) {
    return canUseMetamagic(hero, spell, option, paid);
  }
}

export function castMetamagic(turn: CombatTurn | undefined, spell: SpellKey, readied?: boolean) {
  return !readied && turn?.metamagic?.spell === spell ? turn.metamagic.option : undefined;
}

export function heightenedSave(state: CombatState, casterId: string, targetId: string, spell: SpellKey) {
  return castMetamagic(state.turn, spell) === "heightened" &&
    state.combatants[state.turnIndex]?.id === casterId && state.turn?.metamagic?.heightenedTargetId === targetId;
}

export function carefulGroupSave(state: CombatState, casterId: string, targetId: string, spell: SpellKey) {
  return castMetamagic(state.turn, spell) === "careful" &&
    state.combatants[state.turnIndex]?.id === casterId && Boolean(state.turn?.metamagic?.carefulIds?.includes(targetId));
}

export function sorceryPointLimit(character: Pick<Character, "className" | "level">): number {
  return character.className === "sorcerer" && character.level >= 2 ? character.level : 0;
}

export function sorceryPointsRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  return Math.max(0, sorceryPointLimit(character) - (character.supplies?.sorceryPointsSpent ?? 0));
}

export function sorcerousRestorationPoints(character: Pick<Character, "className" | "level" | "supplies">): number {
  return character.className === "sorcerer" && character.level >= 20 ? Math.min(4, character.supplies?.sorceryPointsSpent ?? 0) : 0;
}

export function useFlexibleCasting(character: Character, input: FlexibleCastingInput) {
  if (character.hp <= 0 || !sorceryPointLimit(character)) {
    return { ok: false as const, error: "Flexible Casting requires a conscious sorcerer of level 2 or higher." };
  }
  const { slotLevel } = input;
  const supplies = characterSupplies(character);
  const spent = supplies.sorceryPointsSpent ?? 0;
  const next = { ...supplies, revision: supplies.revision + 1 };

  if (input.direction === "create") {
    const cost = FLEXIBLE_CASTING_COSTS[slotLevel - 1];
    if (cost === undefined || cost > sorceryPointsRemaining(character)) {
      return { ok: false as const, error: "Choose a level 1–5 slot you have enough sorcery points to create." };
    }
    const existing = supplies.createdSpellSlots ?? [];
    const createdSpellSlots = Array.from({ length: Math.max(existing.length, slotLevel) }, (_, index) =>
      (existing[index] ?? 0) + Number(index + 1 === slotLevel));
    return {
      ok: true as const, pointsChanged: -cost,
      character: { ...character, supplies: { ...next, sorceryPointsSpent: spent + cost, createdSpellSlots } },
      action: `spends ${cost} sorcery points to create a level ${slotLevel} spell slot`,
    };
  }

  const points = Math.min(spent, slotLevel);
  if (points <= 0) return { ok: false as const, error: "Your sorcery points are already full." };
  const slot = spendSpellSlot(character, slotLevel);
  if (!slot.ok) return slot;
  return {
    ok: true as const, pointsChanged: points,
    character: { ...slot.character, supplies: { ...next, sorceryPointsSpent: spent - points } },
    action: `converts a level ${slotLevel} spell slot into ${points} sorcery ${points === 1 ? "point" : "points"}`,
  };
}
