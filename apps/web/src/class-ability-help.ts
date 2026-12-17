import type { Character } from "@dnd/shared";
import { INVOCATIONS } from "@dnd/rules-engine";
import { brutalCriticalDice, hasEvasion, hasFeralInstinct, hasImprovedDivineSmite, hasUncannyDodge, huntersPrey, hunterTactics, inspirationDie, protectionAuraFor, rageDamage, weaponAttacksPerAction } from "@dnd/rules-engine";

export const classAbilityHelp = {
  actionSurge: "Gain one extra action this turn without spending your bonus action. Uses return after a short or long rest.",
  arcaneRecovery: "Once per long rest, recover expended spell slots during a short rest. The slot levels you recover can total up to half your wizard level (rounded up), and each slot must be level 5 or lower.",
  naturalRecovery: "Once per long rest, recover expended spell slots during a short rest. The slot levels you recover can total up to half your druid level (rounded up), and each slot must be level 5 or lower.",
  cunningAction: "Dash, Disengage, or Hide as a bonus action instead of an action.",
  divineSmite: "After hitting with a melee weapon, spend a spell slot to add radiant damage: 2d8 for a 1st-level slot, plus 1d8 per slot level above 1st (up to 5d8). Add another 1d8 against a fiend or undead. A critical hit doubles these dice.",
  emptyBody: "Spend 4 ki and an action to become invisible for 1 minute and gain resistance to all damage except force. Attacking does not end the effect.",
  eldritchMaster: "Spend 1 minute entreating your patron outside combat to restore all expended Pact Magic slots. Once per long rest. Mystic Arcanum uses are not restored.",
  flurryOfBlows: "Immediately after attacking, spend 1 ki to make two unarmed strikes as a bonus action. Starting the flurry ends your Attack action.",
  ki: "You have ki points equal to your monk level. Spend them on Flurry of Blows, Patient Defense, or Step of the Wind. You regain spent ki on a short or long rest.",
  layOnHands: "Use an action in combat to heal yourself or a hero within 5 feet. Spend 1 point per HP restored or 5 points per poison or disease cured. The pool of 5 points per paladin level refreshes on a long rest.",
  martialArts: "While you wield only a monk weapon or fight unarmed, and wear no armor or shield, you can use Dexterity and your Martial Arts damage die. After attacking with a monk weapon or unarmed strike, you can make one unarmed strike as a bonus action.",
  patientDefense: "Spend 1 ki to Dodge as a bonus action. Until your next turn, attackers you can see have disadvantage against you, and you have advantage on Dexterity saves.",
  recklessAttack: "On your first Strength-based melee weapon attack, choose to attack recklessly. Your Strength-based melee weapon attacks gain advantage this turn, and attacks against you gain advantage until your next turn.",
  uncannyDodge: "When an attacker you can see hits you, use your reaction to halve the attack’s damage.",
  stepOfTheWind: "Spend 1 ki to Dash or Disengage as a bonus action in a positioned encounter. Dash adds movement; Disengage prevents opportunity attacks when you move.",
  vanish: "Use Hide as a bonus action. You cannot be tracked by nonmagical means unless you choose to leave a trail.",
  inspiration: (level: number) => `As a bonus action, give an ally who can hear you within 60 feet a d${inspirationDie(level)} for 10 minutes, even across encounters. Choose after a roll but before the result. Spend it on one attack (each ray counts separately), combat death save, host-requested combat save, condition save, or supported spell or concentration save. For example, you can pass on Sacred Flame and save the die to maintain concentration if you take damage. Eligible checks include Hide, Search, Stabilize, Shove, Grapple, Pin, holding or escaping a grapple, investigating Minor Illusion, and escaping Maze, Web, Entangle or Black Tentacles. Uses return after ${level >= 5 ? "a short or long rest" : "a long rest"}.`,
  rage: (level: number) => `Enter Rage as a bonus action. Gain advantage on Strength checks and saves, deal +${rageDamage(level)} damage with Strength-based melee weapon attacks, and resist bludgeoning, piercing, and slashing damage. You can’t cast or concentrate on spells while raging. Uses return after a long rest.`,
  secondWind: (level: number) => `Regain 1d10 + ${level} HP (your fighter level) as a bonus action in combat. Recharges after a short or long rest.`,
};

export function characterClassAbilityHelp(character: Pick<Character, "className" | "level" | "abilities" | "martialTraining" | "supplies">) {
  const { className, level } = character;
  const entries: { name: string; description: string }[] = [];
  const add = (name: string, description: string) => entries.push({ name, description });

  switch (className) {
    case "barbarian":
      add("Rage", classAbilityHelp.rage(level));
      if (character.martialTraining?.archetype === "berserker") add("Frenzy", "Choose Frenzy when entering Rage. Starting next turn, you can make one melee weapon attack as a bonus action each turn. Gain one level of exhaustion when the Rage ends.");
      if (level >= 2) add("Danger Sense", "You have advantage on Dexterity saves against effects you can see unless blinded, deafened or incapacitated.");
      if (level >= 2) add("Reckless Attack", classAbilityHelp.recklessAttack);
      if (level >= 5) add("Fast Movement", "Your walking speed increases by 10 feet.");
      if (level >= 6 && character.martialTraining?.archetype === "berserker") add("Mindless Rage", "You can't be charmed or frightened while raging. An existing charm or fear is suppressed until your rage ends.");
      if (level >= 10 && character.martialTraining?.archetype === "berserker") add("Intimidating Presence", "Use an action to frighten a visible enemy within 30 feet that sees or hears you. A failed Wisdom save lasts through your next turn. Extend it with another action. Fear ends if the enemy ends its turn beyond 60 feet or out of sight. A successful save prevents another attempt for 24 hours.");
      if (hasFeralInstinct(character)) add("Feral Instinct", "Roll initiative with advantage. If surprised at the start of combat, you can enter Rage before doing anything else and take the rest of your first turn.");
      if (level >= 9) add("Brutal Critical", `On a melee weapon critical hit, roll ${brutalCriticalDice(character)} extra weapon damage ${level < 13 ? "die" : "dice"}.`);
      if (level >= 11) add("Relentless Rage", "When entering Rage, choose whether to attempt Constitution saves to stay at 1 HP when damage would drop you to 0 without killing you outright. The DC starts at 10, rises by 5 per attempt and resets on a short or long rest.");
      if (level >= 14 && character.martialTraining?.archetype === "berserker") add("Retaliation", "When an enemy within 5 feet damages you, you can spend your reaction to make one melee weapon attack against it, even outside Rage.");
      if (level >= 15) add("Persistent Rage", "Your rage no longer ends early from inactivity. It still ends if you fall unconscious or choose to end it.");
      if (level >= 18) add("Indomitable Might", "If a Strength check totals less than your Strength score, use that score instead. This doesn't affect attacks or saving throws.");
      if (level >= 20) add("Primal Champion", "Your Strength and Constitution each increase by 4, to a maximum of 24. These bonuses are included on your sheet.");
      break;
    case "bard":
      if (character.supplies?.loreCollege) add("Cutting Words", "Use your reaction and one Bardic Inspiration die to reduce a monster’s weapon attack roll. The attacker must be within 60 feet, visible to you, able to hear you, and susceptible to charm.");
      add("Bardic Inspiration", classAbilityHelp.inspiration(level));
      if (level >= 2) add("Jack of All Trades", "Add half your proficiency bonus, rounded down, to untrained ability checks, including initiative.");
      if (level >= 2) add("Song of Rest", "Start a short rest from Supplies and perform for the party. You and allies who hear you each roll one extra healing die if you regain HP by spending Hit Dice.");
      if (level >= 3) add("Expertise", "Double your proficiency bonus for two chosen skill proficiencies. Choose two more at level 10.");
      if (level >= 20) add("Superior Inspiration", "When you roll initiative with no Bardic Inspiration uses left, regain one use.");
      break;
    case "druid":
      if (character.supplies?.landCircle) add("Natural Recovery", classAbilityHelp.naturalRecovery);
      if (level >= 2) add("Wild Shape", "Spend an action and one use to take a beast form in combat. The form has its own hit points. You can revert as a bonus action, and either rest restores uses.");
      break;
    case "fighter":
      add("Second Wind", classAbilityHelp.secondWind(level));
      if (level >= 2) add("Action Surge", classAbilityHelp.actionSurge);
      if (level >= 9) add("Indomitable", "Reroll a failed host-requested combat save and keep the new result. One use per long rest, two at level 13 and three at level 17.");
      break;
    case "monk":
      if (character.martialTraining?.archetype === "open_hand") {
        add("Open Hand Technique", "On each Flurry of Blows hit, knock the target prone on a failed Dexterity save, push it up to 15 feet on a failed Strength save, or prevent reactions through the end of your next turn without a save.");
        if (level >= 6) add("Wholeness of Body", `As an action, regain up to ${3 * level} HP once per long rest.`);
        if (level >= 11) add("Tranquility", "Finish a long rest to gain Sanctuary until your next long rest begins. Attacking or casting a harmful spell ends the ward early.");
        if (level >= 17) add("Quivering Palm", "On an unarmed hit, spend 3 ki to mark one creature. Use an action on the same plane to force a Constitution save: 0 HP on failure or 10d10 necrotic damage on success. End the mark harmlessly for free. Track marks outside combat at the table.");
      }
      if (level >= 3) add("Deflect Missiles", "Use a reaction to reduce a ranged weapon hit by 1d10 + Dexterity modifier + monk level. At zero damage, catch a small projectile with a free hand and optionally spend 1 ki to throw it (20/60 ft.).");
      if (level >= 4) add("Slow Fall", "Use your reaction when falling to reduce the damage by five times your monk level. Avoid all falling damage to land without being knocked prone.");
      if (level >= 7) add("Stillness of Mind", "Use your action to end one effect causing you to be charmed or frightened.");
      if (level >= 14) add("Diamond Soul", "Gain proficiency in every saving throw, including death saves. Spend 1 ki to reroll a failed host-requested combat save and keep the new result.");
      add("Martial Arts", classAbilityHelp.martialArts);
      if (level >= 2) {
        add("Ki", classAbilityHelp.ki);
        add("Flurry of Blows", classAbilityHelp.flurryOfBlows);
        add("Patient Defense", classAbilityHelp.patientDefense);
        add("Step of the Wind", classAbilityHelp.stepOfTheWind);
        add("Unarmored Movement", "Your walking speed increases while you wear no armor. The bonus starts at 10 feet and increases with monk level.");
      }
      if (level >= 6) add("Ki-Empowered Strikes", "Your unarmed strikes count as magical when checking resistance and immunity.");
      if (level >= 5) add("Stunning Strike", "After a melee hit, spend 1 ki. The target must pass a Constitution save or be stunned through the end of your next turn.");
      if (level >= 10) add("Purity of Body", "You are immune to poison damage, the poisoned condition, venom effects, and disease. The host adjudicates disease.");
      if (level >= 18) add("Empty Body", classAbilityHelp.emptyBody);
      if (level >= 20) add("Perfect Self", "When you roll initiative with no ki left, regain 4 ki points.");
      break;
    case "paladin": {
      add("Lay on Hands", classAbilityHelp.layOnHands);
      add("Divine Sense", "Use an action to sense the type and location of celestials, fiends and undead within 60 feet unless behind total cover. Lasts through your next turn. Uses equal 1 + your Charisma modifier per long rest.");
      if (level >= 3) add("Divine Health", "You are immune to disease. This does not protect you from poison.");
      if (level >= 2) add("Divine Smite", classAbilityHelp.divineSmite);
      const aura = protectionAuraFor(character);
      if (character.martialTraining?.archetype === "devotion") {
        add("Oath of Devotion", "Your oath spells are always prepared and don't count against your daily limit.");
        add("Sacred Weapon", "Use an action and Channel Divinity to make one held weapon magical for 1 minute. Add your Charisma modifier (minimum +1) to attacks, not damage. It casts bright light for 20 feet and dim light for another 20.");
        add("Turn the Unholy", "Use an action and Channel Divinity to turn fiends and undead within 30 feet that can see or hear you. On a failed Wisdom save they flee for 1 minute or until damaged. Channel Divinity recharges on a short or long rest.");
        if (aura && level >= 7) add("Aura of Devotion", `While you are conscious, you and allies within ${aura.radius} feet cannot be charmed.`);
        if (level >= 15) add("Purity of Spirit", "You have continuous Protection from Evil and Good without concentrating or spending a spell slot.");
        if (level >= 20) add("Holy Nimbus", "Once per long rest, use an action to radiate sunlight for 1 minute. Enemies starting their turns within the 30-foot bright light take 10 radiant damage. You have advantage on saves against spells cast by fiends and undead.");
      }
      if (aura) add("Aura of Protection", `While you are conscious, you and allies within ${aura.radius} feet gain +${aura.bonus} to saving throws. Only the strongest nearby Aura of Protection applies.`);
      if (aura && level >= 10) add("Aura of Courage", `While you are conscious, you and allies within ${aura.radius} feet cannot be frightened. Existing fear is suppressed within the aura.`);
      if (level >= 14) add("Cleansing Touch", "Use an action to end one spell on yourself or a willing hero within 5 feet. Uses equal your Charisma modifier (minimum one) per long rest.");
      if (hasImprovedDivineSmite(character)) add("Improved Divine Smite", "Your melee weapon hits deal 1d8 extra radiant damage, or 2d8 on a critical hit. This does not spend a spell slot and stacks with Divine Smite.");
      break;
    }
    case "ranger":
      add("Favored Enemy", "Choose a creature type or two kinds of humanoids in Supplies. Gain advantage on checks to track those enemies or recall information about them, and learn an eligible language.");
      add("Natural Explorer", "Choose a favored terrain in Supplies. Double existing proficiency on related Intelligence and Wisdom checks and gain benefits for travel lasting an hour or longer there.");
      if (level >= 3) add("Primeval Awareness", "Spend a spell slot to sense certain creature types within 1 mile, or 6 miles in favored terrain, for 1 minute per slot level. You learn presence without location or numbers.");
      if (character.martialTraining?.archetype === "hunter") {
        const prey = huntersPrey(character);
        if (prey === "giant_killer") add("Giant Killer", "When a visible Large or larger monster within 5 feet hits or misses you, spend your reaction to attack it.");
        else if (prey === "horde_breaker") add("Horde Breaker", "Once on your turn, follow a weapon attack with another attack using the same weapon against a different creature within 5 feet of the first target.");
        else add("Colossus Slayer", "Your first weapon hit each turn against a creature below its maximum HP deals an extra 1d8 damage, or 2d8 on a critical hit.");
        if (hunterTactics(character) === "steel_will") add("Steel Will", "You have advantage on saving throws against being frightened.");
        else if (level >= 7) add("Escape the Horde", "Opportunity attacks against you have disadvantage.");
        if (level >= 11 && character.martialTraining.multiattack === "whirlwind") {
          add("Whirlwind Attack", "Instead of the Attack action, make one melee attack per enemy within 5 feet of you. Roll separately from the same position. This does not enable a bonus offhand attack.");
        } else if (level >= 11) add("Volley", "Instead of the Attack action, choose a center in range and make one ranged attack per enemy within 10 feet. Roll each shot separately from the same position with a bow or sling.");
      }
      if (level >= 8) add("Land’s Stride", "Nonmagical difficult terrain costs no extra movement. The host adjudicates protection from nonmagical plants and advantage on saves against magical plants that impede movement.");
      if (level >= 14) add("Vanish", classAbilityHelp.vanish);
      if (level >= 18) add("Feral Senses", "Being unable to see a creature does not impose disadvantage on your attacks against it. While neither blinded nor deafened, you can locate invisible creatures within 30 feet on an encounter map unless they are hidden from you.");
      break;
    case "rogue":
      if (character.martialTraining?.archetype === "thief") {
        add("Fast Hands", "Spend your bonus action to stabilize an ally with a healer’s kit or make a second weapon interaction.");
        add("Second-Story Work", "Climbing costs no extra movement. Difficult terrain still costs extra.");
        if (level >= 9) add("Supreme Sneak", "When you Hide, limit movement this turn to half your speed for advantage on Stealth.");
      }
      add("Expertise", "Double your proficiency bonus for two chosen skill proficiencies. Choose two more at level 6.");
      if (level >= 11) add("Reliable Talent", "Treat any d20 roll of 9 or lower as a 10 when you make a proficient ability check.");
      add("Sneak Attack", `Once per turn, deal an extra ${Math.ceil(level / 2)}d6 damage on a hit with a finesse or ranged weapon if you have advantage, or if an eligible ally is within 5 feet of the target. The attack can’t have disadvantage.`);
      if (level >= 2) add("Cunning Action", classAbilityHelp.cunningAction);
      if (level >= 14) add("Blindsense", "While you can hear, you know the location of hidden or invisible creatures within 10 feet on an encounter map. You still can’t see them.");
      if (level >= 15) add("Slippery Mind", "You gain proficiency in Wisdom saving throws.");
      if (level >= 18) add("Elusive", "Attack rolls against you can’t have advantage while you aren’t incapacitated.");
      break;
    case "sorcerer":
      if (character.supplies?.draconicBloodline) add("Draconic Resilience", "Your maximum HP increases by 1 per sorcerer level. When unarmored, your Armor Class is 13 + Dexterity modifier.");
      if (character.supplies?.draconicBloodline) add("Dragon Ancestor", "You know Draconic and double your proficiency bonus on Charisma checks when interacting with dragons, if the check already uses your proficiency.");
      if (level >= 2) {
        add("Font of Magic", "You have sorcery points equal to your sorcerer level. A long rest restores all spent points.");
        add("Flexible Casting", "As a bonus action in combat, spend sorcery points to create a spell slot of level 1–5, or spend a slot to regain points equal to its level, up to your maximum. Created slots vanish on a long rest.");
      }
      if (level >= 3) add("Metamagic", "Learn options in Supplies and choose one when casting a supported spell. Heightened costs 3 points; Quickened costs 2; Distant, Subtle, Careful, and Extended cost 1. Twinned costs 1 point for a cantrip or the slot's level.");
      if (level >= 20) add("Sorcerous Restoration", "A short rest restores up to 4 spent sorcery points.");
      break;
    case "warlock":
      if (level >= 2) add("Eldritch Invocations", "Choose two invocations in Supplies. You can replace one when you level up and choose a third at level 5.");
      for (const key of character.supplies?.invocations?.known ?? []) add(INVOCATIONS[key].name, INVOCATIONS[key].description);
      if (level >= 3 && !character.supplies?.pactChain && !character.supplies?.pactBlade) add("Pact of the Tome", "Choose three bonus cantrips from any class in Supplies. Your Book of Shadows lets you cast them with Charisma without spending a spell slot.");
      if (level >= 3 && !character.supplies?.pactTome && !character.supplies?.pactBlade) add("Pact of the Chain", "Learn Find Familiar and cast it as a ritual. You can also choose an imp, pseudodragon, quasit, or sprite as a familiar.");
      if (level >= 3 && !character.supplies?.pactTome && !character.supplies?.pactChain) add("Pact of the Blade", "Conjure a magical melee weapon as an action with your main hand empty. You are proficient with it.");
      add("Pact Magic", "Your Pact Magic spell slots all share the same level. You regain them after a short or long rest.");
      if (level >= 11) add("Mystic Arcanum", "Cast each of your granted 6th–9th-level arcanum spells once per long rest without spending a Pact Magic slot. A new rank unlocks at levels 11, 13, 15, and 17.");
      if (level >= 20) add("Eldritch Master", classAbilityHelp.eldritchMaster);
      break;
    case "wizard":
      if (character.supplies?.evocationSchool) {
        add("Sculpt Spells", "When casting a supported area evocation, protect visible creatures other than yourself, up to the slot level plus one. They automatically succeed and take no damage.");
        add("Evocation Savant", "Copy evocation spells into your spellbook for half the usual gold and time.");
      }
      add("Arcane Recovery", classAbilityHelp.arcaneRecovery);
      break;
  }

  const attacks = weaponAttacksPerAction(character);
  if (hasUncannyDodge(character)) add("Uncanny Dodge", classAbilityHelp.uncannyDodge);
  if (hasEvasion(character)) add("Evasion", "On a Dexterity save that normally deals half damage on a success, take no damage on a success and half on a failure.");
  if (attacks > 1) add("Extra Attack", `You can make ${attacks} weapon attacks when you take the Attack action.`);
  return entries;
}
