import { expect, it } from "vitest";
import { balanceEncounter, encounterBudget, randomEncounter, scoreEncounter } from "../src/index";

it("adds each conscious hero's own thresholds and scores the enemy action economy", () => {
  const party = [{ level: 1, hp: 1 }, { level: 5, hp: 1 }, { level: 20, hp: 0 }];
  const budget = encounterBudget(party);
  expect(budget.thresholds).toEqual([275, 550, 825, 1200]);
  const foes = [{ kind: "goblin", count: 3 }] as const;
  expect(scoreEncounter(budget, foes)).toMatchObject({ rawXp: 150, adjustedXp: 375, difficulty: "easy" });
  const largerParty = encounterBudget([...party, ...Array(4).fill({ level: 1, hp: 1 })]);
  expect(scoreEncounter(largerParty, foes).adjustedXp).toBe(225);
});

it("reduces a deadly proposal, preserves a fitting roster, and rejects an oversized solo foe", () => {
  const party = Array.from({ length: 4 }, () => ({ level: 1, hp: 1 }));
  const scaled = balanceEncounter(party, [{ kind: "goblin", count: 8 }]);
  expect(scaled?.monsters).toEqual([{ kind: "goblin", count: 3 }]); // 300 XP is closest to the medium band.
  expect(balanceEncounter(party, scaled!.monsters)).toEqual(scaled);
  expect(balanceEncounter(party.slice(0, 1), [{ kind: "ogre", count: 1 }])).toBeNull();
});

it("rolls a roster within the target when the bestiary can supply one, including at both level extremes", () => {
  const solo = [{ level: 1, hp: 1 }];
  expect(randomEncounter(solo, "standard", ["bandit", "jackal"], () => 0)?.score).toMatchObject({
    difficulty: "medium", adjustedXp: 70,
  });
  const veteranParty = Array.from({ length: 8 }, () => ({ level: 20, hp: 1 }));
  expect(randomEncounter(veteranParty, "challenging", undefined, () => 0)?.score.difficulty).toBe("hard");
  expect(randomEncounter(solo, "standard", ["iron_colossus"], () => 0)).toBeNull();
});
