import type { Character, ClassName } from "@dnd/shared";
import { createCharacterDraft, normalizePreparedSpells, SPELL_KEYS, spellSlotsFor } from "@dnd/rules-engine";

export const BENCHMARK_PARTY: readonly ClassName[] = ["fighter", "cleric", "rogue", "wizard"];

const prepared: Partial<Record<ClassName, readonly string[]>> = {
  bard: ["healing_word", "shatter", "hold_person", "blight"],
  cleric: ["healing_word", "guiding_bolt", "cure_wounds"],
  druid: ["healing_word", "hold_person", "blight", "ice_storm"],
  paladin: ["cure_wounds"],
  ranger: ["cure_wounds"],
  sorcerer: ["magic_missile", "shield", "shatter", "fireball", "disintegrate"],
  warlock: ["shatter", "hold_person", "blight", "hold_monster"],
  wizard: ["magic_missile", "shield", "burning_hands", "fireball", "blight", "disintegrate"],
};

export function benchmarkParty(players: number, level: number, classes: readonly ClassName[], weary = false): Character[] {
  return Array.from({ length: players }, (_, index) => {
    const className = classes[index % classes.length]!;
    const draft = createCharacterDraft({ name: `Hero ${index + 1}`, ancestry: "Human", className, level });
    const preparedSpells = (prepared[className] ?? []).flatMap((name) => {
      const key = SPELL_KEYS.find((key) => key === name);
      return key ? [key] : [];
    });
    return normalizePreparedSpells({
      ...draft, id: `hero-${index + 1}`, playerId: `player-${index + 1}`, campaignId: "simulation",
      createdAt: new Date(0).toISOString(), preparedSpells,
      ...(weary && {
        hp: Math.max(1, Math.ceil(draft.maxHp * 0.6)),
        slotsUsed: spellSlotsFor(className, level).map((slots) => Math.floor(slots / 2)),
      }),
    });
  });
}
