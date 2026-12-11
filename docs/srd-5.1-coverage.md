# SRD 5.1 coverage inventory

Lorekeeper targets the [D&D System Reference Document 5.1](https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf), based on the 2014 rules. Newly generated campaign plans store `srd-5.1` as their ruleset. The in-app rules reference (`#/rules`) distinguishes playable content from reference entries.

- **Engine-resolved:** the server validates and applies the supported resolution.
- **Partial:** some mechanics resolve, but the feature is incomplete or deviates from the source.
- **Missing:** no dedicated implementation for the mechanic.

| Area | Current coverage | Remaining work |
| --- | --- | --- |
| Ability generation and checks | **Engine-resolved:** standard array, 4d6 drop lowest, 27-point buy, ability modifiers, proficiency bonus, skill checks, class saving throws, d20 advantage/disadvantage, and attack rolls with damage dice. | **Partial:** passive score support is limited. Track and verify contested checks, expertise, tools, situational advantage and other modifier sources. |
| Character creation and progression | **Partial:** all 12 base classes and nine SRD ancestry options are selectable. The engine applies starting stats, class skill and save proficiencies, selected ancestry traits, XP, HP, proficiency progression and ASIs. Playable class features include Rage, Reckless Attack, Sneak Attack, Cunning Action (Dash, Disengage, and Hide), Uncanny Dodge against regular monster attacks, Bardic Inspiration for weapon attacks, Second Wind, Action Surge, Lay on Hands healing, Extra Attack, Arcane Recovery, and the Monk and Barbarian movement increases. | Background and subclass selection, most racial traits and class features, language and tool choices, full starting inventories, and multiclassing. Add Bardic Inspiration on ability checks, saving throws and spell attacks, and tracking its duration across encounters. The simplified starter kits provide an attack and AC rather than a complete set of items. |
| Feats | **Partial:** the current catalog has Tough, Alert, Observant, and Skilled, each with a subset of its effects and no generic prerequisite system. | Audit existing effects, inventory the licensed baseline separately, and add prerequisite checks. Preserve existing characters when correcting or expanding support. |
| Spells | **Partial:** 34 engine entries (33 SRD spells and one legacy spell) and 319 SRD reference entries. Full/half-caster and Pact Magic slots, short-rest Pact Magic and Arcane Recovery, limited spell choices, attack/save/auto/heal resolution, cantrip scaling, supported upcasting, and stabilization. Targeting includes zone-centered damage, selected healing, split darts, and secondary targets. Hold Person, Hold Monster, Blindness/Deafness, and Power Word Stun track conditions and end-of-turn saves. | Cantrip selection, spellbooks, on-level spell replacement, domain spells, Mystic Arcanum, other effects and targeting, components, rituals, durations outside encounters, and the rest of the catalog. The game uses one preparation interface for both prepared and known spells. |
| Items | **Partial:** 15 reward/equipment entries and the common Potion of Healing are usable. Weapon proficiency, finesse, base weapon damage, and equipped AC are applied. Shields use a separate slot, require proficiency and a free weapon hand, and add 2 AC. The reference catalogs 260 equipment/trade entries, 11 weapon properties and 363 magic-item entries including variants. | Currency and shopping, item quantities, encumbrance, thrown/ammunition and versatile modes, attunement, and most active item effects. |
| Initiative and combat | **Partial:** server initiative, per-creature surprise, rounds, player ownership, targeted attacks and spells, action budgets, automatic enemy turns, movement and ranges. Positioned encounters support difficult terrain, cover, blocked line of effect, darkness and darkvision, heavy obscurity, and ranged-attack disadvantage near visible threats. Search, Hide, combat Help, Grapple, Shove, Dodge, Disengage, retreat, death saves, and stabilization are implemented. Both sides can make opportunity attacks in positioned combat. Saved prompts hold attacks for Shield, Uncanny Dodge, or Bardic Inspiration. | Ready and other remaining actions, detailed sight and light geometry, portable light sources, remaining special senses, attacking a guessed location, more reaction triggers, the full condition rules, and pursuit after retreat. |
| Bestiary | **Partial:** 334 monster reference entries, 41 with playable counterparts. The encounter roster has 45 stat blocks including custom and generic creatures. The importer supports basic melee and ranged weapons, alternative single melee attacks, repeated melee multiattack, common damage traits, darkvision, Keen Hearing and Smell, simple knockdown attacks, and climb speeds. Satyrs have Magic Resistance on spell saves. Wyrmlings have rechargeable Fire Breath, zombies have Undead Fortitude, and acolytes and cult fanatics can spend spell slots. | Audit the reference snapshot, then implement False Appearance, other senses and traits (including Dark Devotion and Stone Camouflage), flight, swimming and burrowing, more multiattack and recharge abilities, remaining monster spells, reactions (including Rock Catching), legendary and lair actions, and the remaining stat blocks. |
| Recovery and exploration | **Partial:** short rests spend Hit Dice, and long rests restore eligible HP, slots, Hit Dice, and Second Wind. Stable heroes can recover 1 HP after a logged 1d4-hour wait. Players can drink awarded healing potions. The journal tracks travel time, quests, prepared clues, traps, milestones, NPC updates and rewards. The host can tie a trap to an engine-resolved Dexterity save and damage. | Add party rest timing, further class resource recovery, healer's kits, revival spells, wider inventory use, and more environmental hazard and world consequence rules. |

## Existing catalog to audit

- **Spells:** Fire Bolt, Ray of Frost, Shocking Grasp, Sacred Flame, Magic Missile, Burning Hands, Thunderwave, Cure Wounds, Healing Word, Guiding Bolt, Inflict Wounds, Shield of Faith, Shatter, Fireball, Shield, Poison Spray, Vicious Mockery, Blight, Blur, Expeditious Retreat, Spare the Dying, Acid Splash, Eldritch Blast, Scorching Ray, Mass Healing Word, Ice Storm, Flame Strike, Mass Cure Wounds, Chain Lightning, Hold Person, Hold Monster, Blindness/Deafness, and Power Word Stun. Toll the Dead is a legacy game entry that is only granted to clerics without a rules-based ancestry.
- **Monsters:** [Hand-authored profiles](../packages/rules-engine/src/bestiary.ts) and [imported profiles](../packages/rules-engine/src/srd-monsters.generated.ts), with hand-authored profiles taking precedence for existing encounters.
- **Source locations:** `packages/shared/src/index.ts`, `packages/rules-engine/src`, and `apps/server/src/tools.ts`.

Build out coverage by shared mechanics. Keep legacy entries distinguishable from verified SRD coverage. Passing regression tests proves the behaviors tested; it does not certify the whole ruleset.

## Sources and verification

- Reference data in `apps/web/src/reference-data/` comes from the English 2014 snapshot of [5e-bits/5e-database](https://github.com/5e-bits/5e-database/tree/a6212beb4b278917c2cff41c2b04c4ef4f3e0d6f/src/2014/en), adapted by `node scripts/import-srd-5.1.mjs`. Normal builds use the local snapshot. [License and attribution notices](../apps/web/public/srd-5.1-notices.txt) ship with the app.
- The 319 spell headings were matched against the official PDF (pp. 114–193). The magic shield family and trade goods table were checked against the PDF and added to the snapshot. The reference is an adapted catalog; individual descriptions and structured properties have not all been independently audited.
- Class profiles, skill choices, lineage bonuses, and slot progressions use the SRD character chapters (pp. 3–57). The new rules-engine tests cover derived lineage HP and speed, ancestral weapon proficiency, and Pact Magic progression and recovery.

### Class features and encounter limits

- **Barbarian:** Rage is a bonus action with long-rest recovery, Strength check/save advantage, extra damage on Strength-based melee weapon attacks, physical damage resistance, and casting/concentration restrictions. The engine tracks ending Rage on inactivity or unconsciousness and the ten-round limit. Reckless Attack is declared with the first Strength-based melee weapon attack and leaves the barbarian exposed until their next turn.
- **Rogue:** Sneak Attack applies its separate damage dice on an eligible hit, including on a critical hit. In positioned combat a conscious ally within 5 feet of the target can qualify the attack; without positions the server needs advantage to establish eligibility. Cunning Action supplies bonus-action Dash, Disengage, or Hide.
- **Rogue reactions:** At level 5, Uncanny Dodge halves damage from a visible attack on a regular monster turn. It shares the saved reaction workflow with Shield; other attack sources, including opportunity attacks, are not yet covered.
- **Fighter:** Action Surge gives a second action from level 2, with a separate Extra Attack budget if used to attack. Uses recover on a short or long rest. From level 17 it has two uses per rest, with a limit of one per turn.
- **Paladin:** Lay on Hands spends a pool of 5 HP per level to heal a hero within touch range in positioned combat, or in the same free-play scene. The pool refreshes on a long rest. Disease and poison cures are not implemented.
- **Bard:** Give a die to another eligible ally during combat. Their next supported weapon attack can pause after the roll so they can spend or keep it. Uses recover on a long rest, or a short rest from level 5. Dice last up to 100 combat rounds in the encounter; the app does not carry them between scenes.
- **Extra Attack:** Fighter, Barbarian, Monk, Paladin, and Ranger can make two weapon attacks with the Attack action from level 5. Fighter progression beyond level 5 also applies. Extra attacks do not grant additional actions.
- **Wizard:** During a short rest, Arcane Recovery restores chosen expended slots totaling up to half wizard level (rounded up), excluding slots of level 6 or higher. The game resets the use on a long rest.
- **Vicious Mockery and Blight:** Vicious Mockery tracks the next-attack penalty during encounters. Blight supports creatures, including its special rules for plant creatures and immunity for undead and constructs. Targeting noncreature plants is left to narration.

### Visibility and hiding

- **Shadowed ruins** is a positioned encounter preset with fog and three-quarters cover in the rubble, plus a walkable corner that blocks direct attacks and spells. Paths are an abstraction for line of effect; the engine does not trace sight rays through individual squares.
- **Unlit cavern** has naturally dark zones. Eligible ancestries and monster stat blocks can see in natural darkness within their darkvision range. Darkvision does not see through fog or magical darkness. The zone model doesn't track illumination from equipment or detailed dim-light sight checks.
- **Hide** rolls Stealth once against the passive Perception of each foe who cannot see the hero. Finding a hidden hero by Search takes a monster's turn and compares Perception to that Stealth result. Hiding ends for an observer when the hero comes into plain view, and ends for everyone when the hero attacks or casts a supported verbal spell.
- An unseen creature whose location is known can still be attacked through a clear path, with the appropriate advantage or disadvantage. The app does not accept guesses at a hidden creature's location. Spells that expressly require sight use the same visibility check as monster opportunity attacks and Uncanny Dodge.
- Heroes can spend an action to Search for hidden foes with Wisdom (Perception).
- Monsters with supported Keen Hearing or Smell gain advantage when searching for creatures and use the corresponding passive bonus against Hide and ambush. Encounter checks abstract hearing and scent; they do not model acoustic barriers or wind.
- For surprise, the host can mark individual creatures or choose a whole-side ambush roll. The server rolls each ambusher's Stealth and compares it to each defender's passive Perception. Anyone who notices at least one threat acts normally. The host determines who is eligible to hide before the fight.
- A surprised creature cannot move, act, or take a reaction before the end of its first turn. The game skips that turn automatically and still permits required death saves. Alert protects eligible heroes against surprise and against advantage gained solely from being unseen.

### Grapple, Shove, and Help

- Heroes can replace an attack with an Athletics contest. They can hold one enemy with a free hand, knock an enemy prone, or push it along a suitable 5 ft path. Grappled monsters spend their action attempting to escape. Dragging normally halves the holder's speed. The action picker can release a grapple immediately.
- Standing spends half the creature's speed. Crawling adds 1 ft of movement cost per foot traveled.
- **Rocky escarpment** offers a climbable shortcut and a longer walking route. On climbing paths, ordinary creatures spend one extra foot per foot climbed. Creatures with a climb speed use that speed and still share movement already spent on other paths. Monster path selection weighs the movement costs; the encounter treats the climb as one zone-to-zone step.
- Combat Help applies to the next attack by another ally against the chosen nearby enemy, before the helper's next turn. Help on ability checks remains a DM ruling.

### Timed spells and concentration

- Ray of Frost reduces speed by 10 feet on a hit in combat. Multiple casts do not stack; each cast expires at the start of its caster's next turn.
- Blur imposes disadvantage on sight-based attacks against the caster for up to 10 rounds. Wyrmlings can bypass it with blindsight within 10 feet in positioned encounters. Truesight is still unimplemented.
- Expeditious Retreat grants a Dash on casting and enables a bonus-action Dash on later turns while concentrating, for up to 100 rounds. Movement budgets apply in positioned encounters.
- Spare the Dying stabilizes a dying creature at touch range without making a Medicine check or restoring HP.
- Hold Person paralyzes eligible humanoids. Hold Monster extends this to other creatures except undead. Upcasting adds targets within 30 feet of one another. Targets repeat their Wisdom saves independently at the ends of their turns, and losing concentration releases every remaining target.
- Blindness/Deafness applies the chosen condition without concentration. Power Word Stun immediately stuns a target at or below 150 current HP. Targets of either spell repeat Constitution saves at the ends of their turns; Power Word Stun has no round limit while combat continues. Spell conditions and linked concentration survive backup and restore.

### Selected-target spells

- Acid Splash can target one creature, or two within 5 feet of each other in a positioned encounter. Targets make separate Dexterity saves against one damage roll.
- Eldritch Blast adds beams at levels 5, 11, and 17. Scorching Ray adds rays when upcast. Aim each attack separately; a cast spends one action and, for Scorching Ray, one slot.
- Mass Healing Word uses one bonus action and heals up to six visible creatures. These target lists are supported for player casts in combat.
- Mass Cure Wounds chooses a center and up to six creatures within 30 feet of it. A single healing roll applies to each selected creature. Undead and constructs cannot be healed by it.
- Magic Missile assigns each dart separately, including extra darts from upcasting. The darts share a damage roll, and damage is combined per creature for one impact. An already active Shield blocks the darts.
- Chain Lightning chooses a visible first creature and up to three others within 30 feet of that first target. Each slot above sixth adds one allowed jump. Each creature saves separately against shared damage. The spell targets combatants; objects are left to adjudication.

### Area spells

- Ice Storm and Flame Strike use ground-level zone radii in positioned encounters. Each target rolls one save; immunities and resistances apply per damage type before one combined hit and concentration check.
- Flame Strike can add upcast dice to fire or radiant damage. Ice Storm always adds bludgeoning dice; its hail doubles movement cost on paths touching the affected zones until the end of the caster's next turn. The terrain survives backup and restore.

### Monster traits and reference

- Undead Fortitude makes a Constitution save against DC 5 + damage when a hit would reduce a zombie to 0 HP. Radiant damage and critical hits bypass it. The same rule applies to weapon attacks, spells, and direct damage.
- Goblins use Nimble Escape to Hide when terrain conceals them or Disengage when moving out of a hero's reach. Hero passive Perception is used to resolve the Hide.
- Acolytes use Sacred Flame and can spend a slot on Cure Wounds for themselves or a wounded ally. Cult fanatics use Sacred Flame, Inflict Wounds, Shield of Faith, and Hold Person. They consider Hold Person against one of multiple active heroes when they aren't already concentrating. Monster slots and concentration survive backup and restore, as do spell attack rolls waiting for a player reaction.
- Wolf and dire wolf bites can knock a standing hero prone on a failed Strength save. When a bite interrupts movement, remaining movement determines whether the hero can finish the move by crawling.
- The [Monsters section](../apps/web/src/rules-wiki.ts) lists the pinned SRD snapshot separately from the game's simplified stat blocks. It marks available monsters as partial engine support and the rest as reference only. It does not count reference entries as playable.
- `node scripts/import-srd-5.1.mjs --combat-only --report-combat` regenerates the combat catalog and prints per-creature conversion blockers. The importer converts 32 profiles; eight already have hand-authored versions. A blocker means the importer cannot convert an entry automatically; some blocked entries already have hand-authored support.
