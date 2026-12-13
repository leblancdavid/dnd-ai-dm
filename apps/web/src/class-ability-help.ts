import type { Character } from "@dnd/shared";
import { inspirationDie, rageDamage, weaponAttacksPerAction } from "@dnd/rules-engine";

export const classAbilityHelp = {
  actionSurge: "Gain one extra action this turn without spending your bonus action. Uses return after a short or long rest.",
  arcaneRecovery: "Once per long rest, recover expended spell slots during a short rest. The slot levels you recover can total up to half your wizard level (rounded up), and each slot must be level 5 or lower.",
  cunningAction: "Dash, Disengage, or Hide as a bonus action instead of an action.",
  layOnHands: "Use an action in combat to heal yourself or a hero within 5 feet. Spend 1 point per HP restored from a pool of 5 points per paladin level. The pool refreshes on a long rest.",
  recklessAttack: "On your first Strength-based melee weapon attack, choose to attack recklessly. Your Strength-based melee weapon attacks gain advantage this turn, and attacks against you gain advantage until your next turn.",
  uncannyDodge: "Use your reaction to halve the damage when a visible monster hits you with an attack on its turn.",
  inspiration: (level: number) => `As a bonus action, give an ally who can hear you within 60 feet a d${inspirationDie(level)} to add to one weapon attack roll. Uses return after ${level >= 5 ? "a short or long rest" : "a long rest"}.`,
  rage: (level: number) => `Enter Rage as a bonus action. Gain advantage on Strength checks and saves, deal +${rageDamage(level)} damage with Strength-based melee weapon attacks, and resist bludgeoning, piercing, and slashing damage. You can’t cast or concentrate on spells while raging. Uses return after a long rest.`,
  secondWind: (level: number) => `Regain 1d10 + ${level} HP (your fighter level) as a bonus action in combat. Recharges after a short or long rest.`,
};

export function characterClassAbilityHelp(character: Character) {
  const { className, level } = character;
  const entries: { name: string; description: string }[] = [];
  const add = (name: string, description: string) => entries.push({ name, description });

  switch (className) {
    case "barbarian":
      add("Rage", classAbilityHelp.rage(level));
      if (level >= 2) add("Reckless Attack", classAbilityHelp.recklessAttack);
      if (level >= 5) add("Fast Movement", "Your walking speed increases by 10 feet.");
      break;
    case "bard":
      add("Bardic Inspiration", classAbilityHelp.inspiration(level));
      break;
    case "fighter":
      add("Second Wind", classAbilityHelp.secondWind(level));
      if (level >= 2) add("Action Surge", classAbilityHelp.actionSurge);
      break;
    case "monk":
      if (level >= 2) add("Unarmored Movement", "Your walking speed increases while you wear no armor. The bonus starts at 10 feet and increases with monk level.");
      break;
    case "paladin":
      add("Lay on Hands", classAbilityHelp.layOnHands);
      break;
    case "rogue":
      add("Sneak Attack", `Once per turn, deal an extra ${Math.ceil(level / 2)}d6 damage on a hit with a finesse or ranged weapon if you have advantage, or if an eligible ally is within 5 feet of the target. The attack can’t have disadvantage.`);
      if (level >= 2) add("Cunning Action", classAbilityHelp.cunningAction);
      if (level >= 5) add("Uncanny Dodge", classAbilityHelp.uncannyDodge);
      break;
    case "warlock":
      add("Pact Magic", "Your Pact Magic spell slots all share the same level. You regain them after a short or long rest.");
      break;
    case "wizard":
      add("Arcane Recovery", classAbilityHelp.arcaneRecovery);
      break;
  }

  const attacks = weaponAttacksPerAction(character);
  if (attacks > 1) add("Extra Attack", `You can make ${attacks} weapon attacks when you take the Attack action.`);
  return entries;
}
