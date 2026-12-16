import assert from "node:assert/strict";
import { test } from "node:test";
import type { Combatant, CombatState } from "@dnd/shared";
import { combatFallback, combatFalls, consistentCombatProse } from "../src/combat-narration";

const hero: Combatant = {
  id: "hero", name: "Aster", kind: "pc", hp: 8, maxHp: 8, ac: 12, initiative: 10, conditions: [],
};
const foe: Combatant = {
  id: "foe", name: "Goblin", kind: "monster", hp: 5, maxHp: 5, ac: 12, initiative: 8, conditions: [],
};
const state = (...combatants: Combatant[]): CombatState => ({ active: true, round: 1, turnIndex: 0, combatants });

test("fallback reports visible consequences without rolls, hidden opponents or invented deaths", () => {
  const prose = combatFallback(state(hero, foe), state({ ...hero, hp: 0 }, foe),
    [{ name: "attack", input: { attackerId: foe.id, targetId: hero.id }, result: { attack: { hit: true } } }]);
  assert.equal(prose, "Goblin hits Aster. Aster falls and needs help.");
  const hidden = { ...foe, hiding: { from: [hero.id], stealth: 20 } };
  assert.doesNotMatch(combatFallback(state(hero, hidden), state(hero, { ...hidden, hp: 0 }), []), /Goblin/);
});

test("reject reversed attacks, incorrect hits, false deaths and hidden names", () => {
  const fight = state(hero, foe, { ...foe, id: "hidden", name: "Spy", hiding: { from: [hero.id], stealth: 20 } });
  const events = [{ name: "attack", input: { attackerId: hero.id, targetId: foe.id }, result: { hit: false } }];
  assert.ok(consistentCombatProse("Aster misses the Goblin.", fight, fight, events));
  for (const text of ["Goblin misses Aster.", "Aster hits the Goblin.", "Aster misses the Goblin. It dies.",
    "Aster drives her blade into the Goblin’s chest.", "Aster watches Ben strike the Goblin.", "Aster kills the Goblin.",
    "Aster misses the Goblin. The Spy watches."]) assert.ok(!consistentCombatProse(text, fight, fight, events));
});

test("a reaction cannot change the target in a fallback beat", () => {
  const second = { ...foe, id: "other", name: "Goblin 2" };
  const fight = state(hero, { ...foe, name: "Goblin 1" }, second);
  assert.equal(combatFallback(fight, fight, [{ name: "attack", input: { attackerId: hero.id, targetId: second.id },
    result: { attack: { hit: false }, summary: "Goblin 1 reacts." } }]), "Aster misses Goblin 2.");
});

test("narration distinguishes a hero going down from a later death and does not repeat either", () => {
  const down = { ...hero, hp: 0 };
  const stable: Combatant = { ...down, life: { status: "stable" } };
  const dead: Combatant = { ...down, life: { status: "dead" } };
  assert.deepEqual(combatFalls(state(hero, foe), state(down, foe)), [
    { name: hero.name, status: "dying", alreadyDown: false },
  ]);
  assert.deepEqual(combatFalls(state(down, foe), state(stable, foe)), []);
  assert.deepEqual(combatFalls(state(down, foe), state(dead, foe)), [
    { name: hero.name, status: "dead", alreadyDown: true },
  ]);
  assert.deepEqual(combatFalls(state(dead, foe), state(dead, foe)), []);
});

test("narration reports visible enemy deaths without treating retreat or unconsciousness as death", () => {
  const slain = { ...foe, hp: 0, conditions: ["dead"] };
  assert.deepEqual(combatFalls(state(hero, foe), state(hero, slain)), [
    { name: foe.name, status: "dead", alreadyDown: false },
  ]);
  assert.deepEqual(combatFalls(state(hero, foe), state(hero, { ...foe, withdrawn: true })), []);
  assert.deepEqual(combatFalls(state(hero, foe), state(hero, { ...slain, conditions: ["unconscious"] })), [
    { name: foe.name, status: "unconscious", alreadyDown: false },
  ]);
  const hiding = { stealth: 15, from: [hero.id] };
  assert.deepEqual(combatFalls(state(hero, { ...foe, hiding }), state(hero, { ...slain, hiding })), []);
});
