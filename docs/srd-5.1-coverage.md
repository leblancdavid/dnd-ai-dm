# SRD 5.1 coverage inventory

Lorekeeper targets the D&D 5.1 System Reference Document. Newly generated campaign plans store `srd-5.1` as their ruleset. This inventory records the behavior in the current engine, including simplified and legacy content. It is the starting inventory, not a complete source-entry checklist.

- **Engine-resolved:** the server validates and applies the supported resolution.
- **Partial:** some mechanics resolve, but the feature is incomplete or deviates from the source.
- **Missing:** no dedicated implementation for the mechanic.

| Area | Current coverage | Remaining work |
| --- | --- | --- |
| Ability generation and checks | **Engine-resolved:** standard array and 4d6 drop lowest, ability modifiers, proficiency bonus, skill checks, class saving throws, d20 advantage/disadvantage, and attack rolls with damage dice. | **Partial:** passive score support is limited. Track and verify contested checks, expertise, tools, situational advantage and other modifier sources. |
| Character creation and progression | **Partial:** Barbarian, Cleric, Fighter, Ranger, Rogue, and Wizard have lightweight presets. XP, level, derived HP, proficiency progression, and ability increases are implemented. Fighters can use Second Wind. A small equipment catalog tracks owned and equipped gear and applies weapon/armor proficiency. | Add Bard, Druid, Monk, Paladin, Sorcerer, and Warlock. Expand subclasses, class features and resource pools, ancestry traits, backgrounds, equipment properties and proficiencies, and multiclassing. |
| Feats | **Partial:** the current catalog has Tough, Alert, Observant, and Skilled, each with a subset of its effects and no generic prerequisite system. | Audit existing effects, inventory the licensed baseline separately, and add prerequisite checks. Preserve existing characters when correcting or expanding support. |
| Spells | **Partial:** 16 catalog entries, class slots/preparation, attack/save/auto/heal resolution, cantrip scaling, and supported upcasting. Guiding Bolt and Shocking Grasp have combat effects; Shield of Faith tracks concentration. Shatter and Fireball resolve a zone-centered radius. Shield can react to regular monster attacks. | Extend durations and concentration to other spells and outside initiative. Add area shapes, line-of-effect and object damage, Shatter's inorganic-creature exception, Shield against Magic Missile and other attacks, components, rituals, summons and utility adjudication. |
| Initiative and combat | **Partial:** server initiative, rounds, player ownership, targeted attacks and spells, action budgets, end turn, automatic enemy turns, and optional positions with measured paths, movement, Dash, and range checks. Positioned encounters support difficult terrain and zone-based half cover, automatic monster opportunity attacks, Disengage, and retreat at exits. Dodge, death saves, stabilization and damage while downed are tracked. A saved reaction prompt pauses a monster hit for an eligible Shield caster. | Add visibility, more cover geometries, remaining standard actions, player opportunity attacks and other reaction triggers, the full condition rules, and pursuit after retreat. |
| Bestiary | **Partial:** 10 simplified stat blocks usable in encounters. Monster turns attack through the engine; wolves, dire wolves and giant rats use Pack Tactics in positioned combat. | Verify source equivalents and implement more traits, senses, movement modes, damage interactions, multiattack, spells, recharge, and reactions; then add remaining stat blocks with their mechanics. |
| Recovery and exploration | **Partial:** short rests spend Hit Dice, and long rests restore eligible HP, slots, Hit Dice, and Second Wind. Stable heroes can recover 1 HP after a logged 1d4-hour wait. Players can drink awarded healing potions. The journal tracks travel time, quests, prepared clues, traps, milestones, NPC updates and rewards. The host can tie a trap to an engine-resolved Dexterity save and damage. | Add party rest timing, further class resource recovery, healer's kits, revival spells, wider inventory use, and more environmental hazard and world consequence rules. |

## Existing catalog to audit

- **Spells:** Fire Bolt, Ray of Frost, Shocking Grasp, Sacred Flame, Toll the Dead, Magic Missile, Burning Hands, Thunderwave, Cure Wounds, Healing Word, Guiding Bolt, Inflict Wounds, Shield of Faith, Shatter, Fireball, Shield.
- **Monsters:** Goblin, Wolf, Bandit, Skeleton, Zombie, Giant Rat, Cultist, Dire Wolf, Ogre, Dragon Wyrmling.
- **Source locations:** `packages/shared/src/index.ts`, `packages/rules-engine/src`, and `apps/server/src/tools.ts`.

Build out this inventory entry by entry alongside mechanics. For each source entry, record its status, implementation reference, verification, and any allowed DM judgment. Keep legacy entries distinguishable from verified SRD coverage. Passing regression tests proves the behaviors tested; it does not certify the whole ruleset.
