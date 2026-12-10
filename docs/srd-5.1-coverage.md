# SRD 5.1 coverage inventory

Lorekeeper targets the D&D 5.1 System Reference Document. Newly generated campaign plans store `srd-5.1` as their ruleset. This inventory records the behavior in the current engine, including simplified and legacy content. It is the starting inventory, not a complete source-entry checklist.

- **Engine-resolved:** the server validates and applies the supported resolution.
- **Partial:** some mechanics resolve, but the feature is incomplete or deviates from the source.
- **Missing:** no dedicated implementation for the mechanic.

| Area | Current coverage | Remaining work |
| --- | --- | --- |
| Ability generation and checks | **Engine-resolved:** standard array and 4d6 drop lowest, ability modifiers, proficiency bonus, skill checks, class saving throws, d20 advantage/disadvantage, and attack rolls with damage dice. | **Partial:** passive score support is limited. Track and verify contested checks, expertise, tools, situational advantage and other modifier sources. |
| Character creation and progression | **Partial:** Barbarian, Cleric, Fighter, Ranger, Rogue, and Wizard have lightweight presets. XP, level, derived HP, proficiency progression, and ability increases are implemented. | Add Bard, Druid, Monk, Paladin, Sorcerer, and Warlock. Expand every class to its SRD subclasses, level features, resource pools, and choice rules. Implement ancestry traits, backgrounds, proficiencies, equipment, and multiclassing. |
| Feats | **Partial:** the current catalog has Tough, Alert, Observant, and Skilled, each with a subset of its effects and no generic prerequisite system. | Audit existing effects, inventory the licensed baseline separately, and add prerequisite checks. Preserve existing characters when correcting or expanding support. |
| Spells | **Partial:** 12 catalog entries, class slots/preparation, attack/save/auto/heal resolution, cantrip scaling, and supported upcasting. | Verify each spell's class, target, area, range, dice and effects. Add duration, concentration, targeting and area rules, components, reactions, rituals, summons and utility adjudication; then close the remaining source catalog. |
| Initiative and combat | **Partial:** server initiative, rounds, player ownership, targeted attacks and spells, action budgets, end turn, automatic enemy turns, and optional positions with measured paths, movement, Dash, and range checks. | Extend the zone model with terrain, cover and visibility, standard actions beyond attack, spellcasting and Dash, reactions and opportunity attacks, conditions, death saves, and retreat resolution. |
| Bestiary | **Partial:** 10 simplified stat blocks usable in encounters. Monster turns can attack through the engine. | Verify source equivalents and implement traits, senses, movement modes, damage interactions, multiattack, spells, recharge, and reactions; then add remaining stat blocks with their mechanics. |
| Recovery and exploration | **Partial:** long rests restore HP and spell slots; the journal records host-adjudicated travel and quests. | Add short rests, Hit Dice, class resource recovery, inventory use, travel time and environmental hazards with explicit rules. |

## Existing catalog to audit

- **Spells:** Fire Bolt, Ray of Frost, Shocking Grasp, Sacred Flame, Toll the Dead, Magic Missile, Burning Hands, Thunderwave, Cure Wounds, Healing Word, Guiding Bolt, Inflict Wounds.
- **Monsters:** Goblin, Wolf, Bandit, Skeleton, Zombie, Giant Rat, Cultist, Dire Wolf, Ogre, Dragon Wyrmling.
- **Source locations:** `packages/shared/src/index.ts`, `packages/rules-engine/src`, and `apps/server/src/tools.ts`.

Build out this inventory entry by entry alongside mechanics. For each source entry, record its status, implementation reference, verification, and any allowed DM judgment. Keep legacy entries distinguishable from verified SRD coverage. Passing regression tests proves the behaviors tested; it does not certify the whole ruleset.
