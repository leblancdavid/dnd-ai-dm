import assert from "node:assert/strict";
import { it } from "node:test";
import type { ClassName } from "@dnd/shared";
import { createCharacterDraft, encounterLayout, normalizePreparedSpells, spellSlotsFor, type MonsterGroup, type SpellKey } from "@dnd/rules-engine";
import { drawEncounterCandidates, selectEncounter } from "../src/encounter-selection";

const classes: ClassName[] = ["fighter", "cleric", "rogue", "wizard"];
const prepared: Partial<Record<ClassName, SpellKey[]>> = {
  cleric: ["healing_word", "guiding_bolt", "cure_wounds"],
  wizard: ["magic_missile", "shield", "burning_hands", "fireball"],
};
const party = classes.map((className, index) => normalizePreparedSpells({
  ...createCharacterDraft({ name: `Hero ${index + 1}`, ancestry: "Human", className, level: 5 }),
  id: `hero-${index + 1}`, playerId: `player-${index + 1}`, campaignId: "test",
  createdAt: new Date(0).toISOString(), preparedSpells: prepared[className] ?? [],
}));
const scenario = { party, layout: encounterLayout("close-quarters"), difficulty: "standard" as const };
const options = { seed: 42, screeningTrials: 100, validationTrials: 250 };

function satyrs(count: number): MonsterGroup[] {
  return [{ kind: "satyr", count }];
}

it("validates the best screened roster separately and explains a rejected XP match", () => {
  const result = selectEncounter(scenario, [satyrs(5), satyrs(8), satyrs(5), satyrs(13)], options);
  assert.deepEqual(result.recommendation, satyrs(5));
  const [chosen, tooHard, invalid] = result.candidates;
  assert.equal(result.candidates.length, 3);
  assert.equal(chosen?.status, "recommended");
  assert.equal(chosen?.screening?.trials, options.screeningTrials);
  assert.equal(chosen?.validation?.trials, options.validationTrials);
  assert.notEqual(chosen?.screening?.seed, chosen?.validation?.seed);
  assert.equal(tooHard?.status, "screen-rejected");
  assert.match(tooHard!.reasons.join(" "), /Death rate/);
  assert.equal(invalid?.status, "invalid");
});

it("returns no recommendation when a holdout is too small to verify the risk limits", () => {
  const result = selectEncounter(scenario, [satyrs(5)], { ...options, validationTrials: 5 });
  assert.equal(result.recommendation, null);
  assert.equal(result.candidates[0]?.status, "validation-rejected");
  assert.match(result.candidates[0]!.reasons.join(" "), /95% upper death bound/);
});

it("uses current party resources and can recommend a smaller candidate for a weary party", () => {
  const weary = party.map((hero) => ({
    ...hero, hp: Math.ceil(hero.maxHp * 0.6),
    slotsUsed: spellSlotsFor(hero.className, hero.level).map((slots) => Math.floor(slots / 2)),
  }));
  const result = selectEncounter({ ...scenario, party: weary }, [satyrs(3), satyrs(5)], options);
  assert.deepEqual(result.recommendation, satyrs(3));
  assert.equal(result.candidates[1]?.status, "screen-rejected");
});

it("draws reproducible, smaller alternatives within the supplied monster pool", () => {
  const candidates = drawEncounterCandidates(scenario, 2, 42, ["satyr"]);
  assert.deepEqual(candidates, drawEncounterCandidates(scenario, 2, 42, ["satyr"]));
  assert.ok(candidates.length >= 2);
  assert.ok(candidates.every((roster) => roster.length === 1 && roster[0]?.kind === "satyr"));
  assert.ok(candidates[1]![0]!.count < candidates[0]![0]!.count);
});
