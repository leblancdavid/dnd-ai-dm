import type { Character } from "@dnd/shared";
import { inspirationDie, rageDamage, weaponAttacksPerAction } from "@dnd/rules-engine";

export const classAbilityHelp = {
  actionSurge: "Gain one extra action this turn without spending your bonus action. Uses return after a short or long rest.",
  arcaneRecovery: "Once per long rest, recover expended spell slots during a short rest. The slot levels you recover can total up to half your wizard level (rounded up), and each slot must be level 5 or lower.",
  cunningAction: "Dash, Disengage, or Hide as a bonus action instead of an action.",
  divineSmite: "After hitting with a melee weapon, spend a spell slot to add radiant damage: 2d8 for a 1st-level slot, plus 1d8 per slot level above 1st (up to 5d8). Add another 1d8 against a fiend or undead. A critical hit doubles these dice.",
  flurryOfBlows: "Immediately after attacking, spend 1 ki to make two unarmed strikes as a bonus action. Starting the flurry ends your Attack action.",
  ki: "You have ki points equal to your monk level. Spend them on Flurry of Blows, Patient Defense, or Step of the Wind. You regain spent ki on a short or long rest.",
  layOnHands: "Use an action in combat to heal yourself or a hero within 5 feet. Spend 1 point per HP restored from a pool of 5 points per paladin level. The pool refreshes on a long rest.",
  martialArts: "While you wield only a monk weapon or fight unarmed, and wear no armor or shield, you can use Dexterity and your Martial Arts damage die. After attacking with a monk weapon or unarmed strike, you can make one unarmed strike as a bonus action.",
  patientDefense: "Spend 1 ki to Dodge as a bonus action. Until your next turn, attackers you can see have disadvantage against you, and you have advantage on Dexterity saves.",
  recklessAttack: "On your first Strength-based melee weapon attack, choose to attack recklessly. Your Strength-based melee weapon attacks gain advantage this turn, and attacks against you gain advantage until your next turn.",
  uncannyDodge: "Use your reaction to halve the damage when a visible monster hits you with an attack on its turn.",
  stepOfTheWind: "Spend 1 ki to Dash or Disengage as a bonus action in a positioned encounter. Dash adds movement; Disengage prevents opportunity attacks when you move.",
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
      if (level >= 2) add("Jack of All Trades", "Add half your proficiency bonus, rounded down, to untrained ability checks, including initiative.");
      if (level >= 3) add("Expertise", "Double your proficiency bonus for two chosen skill proficiencies. Choose two more at level 10.");
      break;
    case "druid":
      if (level >= 2) add("Wild Shape", "Spend an action and one use to take a beast form in combat. The form has its own hit points. You can revert as a bonus action, and either rest restores uses.");
      break;
    case "fighter":
      add("Second Wind", classAbilityHelp.secondWind(level));
      if (level >= 2) add("Action Surge", classAbilityHelp.actionSurge);
      break;
    case "monk":
      add("Martial Arts", classAbilityHelp.martialArts);
      if (level >= 2) {
        add("Ki", classAbilityHelp.ki);
        add("Flurry of Blows", classAbilityHelp.flurryOfBlows);
        add("Patient Defense", classAbilityHelp.patientDefense);
        add("Step of the Wind", classAbilityHelp.stepOfTheWind);
        add("Unarmored Movement", "Your walking speed increases while you wear no armor. The bonus starts at 10 feet and increases with monk level.");
      }
      if (level >= 6) add("Ki-Empowered Strikes", "Your unarmed strikes count as magical when checking resistance and immunity.");
      break;
    case "paladin":
      add("Lay on Hands", classAbilityHelp.layOnHands);
      if (level >= 2) add("Divine Smite", classAbilityHelp.divineSmite);
      break;
    case "rogue":
      add("Expertise", "Double your proficiency bonus for two chosen skill proficiencies. Choose two more at level 6.");
      if (level >= 11) add("Reliable Talent", "Treat any d20 roll of 9 or lower as a 10 when you make a proficient ability check.");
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
