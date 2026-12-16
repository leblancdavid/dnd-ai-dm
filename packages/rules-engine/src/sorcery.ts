import { characterSupplies, type Character, type CombatTurn, type FlexibleCastingInput, type Metamagic, type SpellKey } from "@dnd/shared";
import { spellRangeFeet, spendSpellSlot, supportsCombatSpell, type Spell } from "./spells";

export const FLEXIBLE_CASTING_COSTS = [2, 3, 5, 6, 7] as const;

export const METAMAGIC = {
  quickened: { name: "Quickened Spell", cost: 2, description: "Cast an action spell as a bonus action." },
  distant: { name: "Distant Spell", cost: 1, description: "Double a spell’s range of 5 feet or more, or extend touch range to 30 feet." },
  subtle: { name: "Subtle Spell", cost: 1, description: "Cast without verbal or somatic components. Material components still apply." },
} satisfies Record<Metamagic, { name: string; cost: number; description: string }>;

export function metamagicLimit({ className, level }: Pick<Character, "className" | "level">) {
  return className !== "sorcerer" || level < 3 ? 0 : level < 10 ? 2 : level < 17 ? 3 : 4;
}

export function validMetamagic(hero: Pick<Character, "className" | "level" | "supplies">) {
  const options = hero.supplies?.metamagic ?? [];
  return options.length <= metamagicLimit(hero) && new Set(options).size === options.length;
}

const distantSpells = new Set<SpellKey>([
  "acid_splash", "chill_touch", "fire_bolt", "poison_spray", "ray_of_frost", "shocking_grasp",
  "blindness_deafness", "darkness", "darkvision", "enlarge_reduce", "fog_cloud", "hold_person", "invisibility",
  "mage_armor", "magic_missile", "scorching_ray", "shatter", "sleep", "web",
]);
// Each supported Subtle spell records whether a material component still makes casting perceptible.
const subtleMaterials: Partial<Record<SpellKey, boolean>> = {
  acid_splash: false, chill_touch: false, fire_bolt: false, poison_spray: false, ray_of_frost: false, shocking_grasp: false,
  blindness_deafness: false, blur: false, burning_hands: false, color_spray: true, darkness: true, darkvision: true,
  enlarge_reduce: true, expeditious_retreat: false, false_life: true, fog_cloud: false, hold_person: true, invisibility: true,
  mage_armor: true, magic_missile: false, mirror_image: false, misty_step: false, scorching_ray: false,
  see_invisibility: true, shatter: true, sleep: true, thunderwave: false, web: true,
};

export function isSubtleCastingUnnoticeable(spell: Spell, option?: Metamagic) {
  return option === "subtle" && subtleMaterials[spell.key] === false;
}

export function metamagicSpell(spell: Spell, option: Metamagic): Spell | undefined {
  if (spell.level > 2 || !supportsCombatSpell(spell)) return;
  if (option === "quickened") return spell.castingTime === "action" ? { ...spell, castingTime: "bonus action" } : undefined;
  if (option === "subtle") return subtleMaterials[spell.key] === undefined ? undefined : spell;
  const range = spellRangeFeet(spell);
  if (!distantSpells.has(spell.key) || range === null || range < 5) return;
  return { ...spell, range: `${spell.range === "touch" ? 30 : range * 2} feet` };
}

export function canUseMetamagic(hero: Character, spell: Spell, option: Metamagic, paid = false) {
  const cost = METAMAGIC[option].cost;
  return metamagicLimit(hero) > 0 && Boolean(hero.supplies?.metamagic?.includes(option)) &&
    (paid ? (hero.supplies?.sorceryPointsSpent ?? 0) >= cost : sorceryPointsRemaining(hero) >= cost)
    ? metamagicSpell(spell, option) : undefined;
}

export function castMetamagic(turn: CombatTurn | undefined, spell: SpellKey, readied?: boolean) {
  return !readied && turn?.metamagic?.spell === spell ? turn.metamagic.option : undefined;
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
