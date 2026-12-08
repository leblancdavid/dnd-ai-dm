import { describe, expect, it } from "vitest";
import type { Character, Combatant, CombatState } from "@dnd/shared";
import {
  abilityCheck,
  abilityModifier,
  advanceTurn,
  applyDamage,
  CLASS_PRESETS,
  createCharacterDraft,
  heal,
  parseDice,
  proficiencyBonus,
  rollAbilitiesFor,
  rollAttack,
  rollDice,
  rollExpression,
  startCombat,
  type Rng,
  type MonsterKey,
} from "../src";

/** Deterministic RNG from a list of [0,1) values. */
function seq(...values: number[]): Rng {
  let index = 0;
  return () => {
    const value = values[index] ?? 0.5;
    index += 1;
    return value;
  };
}

const character: Character = {
  id: "pc-1",
  campaignId: "c-1",
  playerId: "player-1",
  name: "Kael",
  ancestry: "Human",
  className: "fighter",
  level: 1,
  abilities: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
  maxHp: 12,
  hp: 12,
  ac: 16,
  proficiencyBonus: 2,
  skills: ["athletics", "intimidation"],
  notes: "",
  backstory: "",
  createdAt: new Date(0).toISOString(),
};

describe("dice", () => {
  it("parses dice expressions", () => {
    expect(parseDice("2d6+3")).toEqual({ count: 2, sides: 6, modifier: 3 });
    expect(parseDice("1d20 - 2")).toEqual({ count: 1, sides: 20, modifier: -2 });
    expect(parseDice("nonsense")).toBeNull();
  });

  it("rolls dice deterministically for a fixed rng", () => {
    const roll = rollDice(2, 6, 3, seq(0.5, 0.5));
    expect(roll.rolls).toEqual([4, 4]);
    expect(roll.total).toBe(11);
    expect(roll.expression).toBe("2d6+3");
  });

  it("rejects invalid expressions", () => {
    expect(() => rollExpression("1d")).toThrow();
  });
});

describe("modifiers", () => {
  it("computes ability modifiers", () => {
    expect(abilityModifier(1)).toBe(-5);
    expect(abilityModifier(8)).toBe(-1);
    expect(abilityModifier(10)).toBe(0);
    expect(abilityModifier(15)).toBe(2);
    expect(abilityModifier(20)).toBe(5);
  });

  it("computes proficiency bonus by level", () => {
    expect(proficiencyBonus(1)).toBe(2);
    expect(proficiencyBonus(4)).toBe(2);
    expect(proficiencyBonus(5)).toBe(3);
    expect(proficiencyBonus(17)).toBe(6);
  });
});

describe("checks and attacks", () => {
  it("treats a natural 20 as a success and a natural 1 as a failure", () => {
    const crit = abilityCheck({ modifier: -5, dc: 30, rng: seq(0.99) });
    expect(crit.natural).toBe(20);
    expect(crit.success).toBe(true);

    const fumble = abilityCheck({ modifier: 50, dc: 1, rng: seq(0) });
    expect(fumble.natural).toBe(1);
    expect(fumble.success).toBe(false);
  });

  it("uses advantage and disadvantage", () => {
    const advantage = abilityCheck({
      modifier: 0,
      dc: 10,
      mode: "advantage",
      rng: seq(0.05, 0.7),
    });
    expect(advantage.natural).toBe(15);
    expect(advantage.discarded).toBe(2);

    const disadvantage = abilityCheck({
      modifier: 0,
      dc: 10,
      mode: "disadvantage",
      rng: seq(0.05, 0.7),
    });
    expect(disadvantage.natural).toBe(2);
    expect(disadvantage.discarded).toBe(15);
  });

  it("doubles damage dice on a critical hit", () => {
    const result = rollAttack({
      attackBonus: 5,
      targetAc: 15,
      damage: "1d8+3",
      rng: seq(0.99, 0, 0),
    });
    expect(result.critical).toBe(true);
    expect(result.hit).toBe(true);
    expect(result.damage?.count).toBe(2);
    expect(result.damage?.total).toBe(5);
  });

  it("misses and rolls no damage on a low attack", () => {
    const result = rollAttack({
      attackBonus: 0,
      targetAc: 15,
      damage: "1d8+3",
      rng: seq(0.05),
    });
    expect(result.hit).toBe(false);
    expect(result.damage).toBeNull();
  });
});

describe("characters", () => {
  it("builds a level 1 fighter from the standard array", () => {
    const draft = createCharacterDraft({
      name: "Kael",
      ancestry: "Human",
      className: "fighter",
    });
    expect(draft.abilities).toEqual({ str: 15, con: 14, dex: 13, wis: 12, cha: 10, int: 8 });
    expect(draft.maxHp).toBe(12);
    expect(draft.ac).toBe(16);
    expect(draft.skills).toEqual(["athletics", "intimidation"]);
  });

  it("rolls 4d6-drop-lowest and assigns by class priority", () => {
    const preset = CLASS_PRESETS.rogue;
    const abilities = rollAbilitiesFor(
      preset,
      seq(0.5, 0.5, 0.5, 0.5, 0.5, 0.5),
    );
    const draft = createCharacterDraft({
      name: "Vex",
      ancestry: "Elf",
      className: "rogue",
      abilities,
    });
    expect(Object.values(draft.abilities)).toEqual([12, 12, 12, 12, 12, 12]);
    expect(draft.maxHp).toBe(9);
  });
});

describe("combat", () => {
  it("sorts initiative and starts combat", () => {
    const state = startCombat({
      characters: [character],
      monsters: [{ kind: "goblin", count: 2 }],
      rng: seq(0.5, 0.5, 0.5),
    });
    expect(state.combatants).toHaveLength(3);
    expect(state.round).toBe(1);
    expect(state.turnIndex).toBe(0);
    // Goblins: d20 11 + dex 2 = 13, PC: d20 11 + dex 1 = 12.
    expect(state.combatants.map((combatant) => combatant.initiative)).toEqual([
      13, 13, 12,
    ]);
    expect(state.combatants[0]?.kind).toBe("monster");
    expect(state.combatants[2]?.kind).toBe("pc");
  });

  it("advances turns, wraps rounds and skips the fallen", () => {
    const base: CombatState = {
      active: true,
      round: 1,
      turnIndex: 2,
      combatants: [
        { ...pcCombatant, initiative: 15 },
        { ...monsterCombatant, initiative: 10, hp: 0 },
        {
          ...monsterCombatant,
          id: "mon-2",
          name: "Goblin Two",
          initiative: 8,
        },
      ],
    };
    const result = advanceTurn(base);
    expect(result.outcome).toBe("ongoing");
    expect(result.state.turnIndex).toBe(0);
    expect(result.state.round).toBe(2);
  });

  it("ends combat when one side is wiped out", () => {
    const state: CombatState = {
      active: true,
      round: 1,
      turnIndex: 0,
      combatants: [pcCombatant, { ...monsterCombatant, hp: 0 }],
    };
    expect(advanceTurn(state).outcome).toBe("victory");

    const defeat = advanceTurn({
      ...state,
      combatants: [{ ...pcCombatant, hp: 0 }, monsterCombatant],
    });
    expect(defeat.outcome).toBe("defeat");
  });

  it("clamps damage at zero and heals back up", () => {
    const downed = applyDamage(monsterCombatant, 99);
    expect(downed.hp).toBe(0);
    expect(downed.conditions).toContain("dead");

    const revived = heal(
      { ...pcCombatant, hp: 0, conditions: ["unconscious"] },
      5,
    );
    expect(revived.hp).toBe(5);
    expect(revived.conditions).not.toContain("unconscious");
  });
});

const pcCombatant: Combatant = {
  id: "pc-1",
  name: "Kael",
  kind: "pc",
  hp: 12,
  maxHp: 12,
  ac: 16,
  initiative: 12,
  conditions: [],
};

const monsterCombatant: Combatant = {
  id: "mon-1",
  name: "Goblin",
  kind: "monster",
  monsterKind: "goblin" as MonsterKey,
  hp: 7,
  maxHp: 7,
  ac: 15,
  initiative: 13,
  conditions: [],
};
