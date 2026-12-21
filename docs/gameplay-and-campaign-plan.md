# Lorekeeper gameplay and campaign plan

Lorekeeper should run a complete D&D campaign for a group playing from separate devices. The AI prepares the adventure, portrays the world, and adjudicates open-ended intent. The server owns the rules, turns, and saved state. A table should be able to stop mid-session, come back on another day, and pick up at the same decision or combat turn.

## Future play experience

These are planning notes. Check existing story, narrator and campaign work
before starting a new implementation. Use observed playtest problems to
prioritize changes to the current interface.

- **Adventure Director:** explore optional host presets. Storybook emphasizes
  conversation, exploration, puzzles and forgiving fights. Balanced mixes
  those with combat. Adventure increases tactical challenges. Epic connects
  longer arcs and lasting consequences. Keep pacing distinct from character
  creation guidance and combat display preferences.
- **Session length:** try 30, 60, 90 or 120 minute targets. Aim for a natural
  stopping point and a resumable decision. Never force an ending, skip a
  player's response or change a roll to meet a time target.
- **Narration:** compare pronunciation of fantasy names, pauses, dialogue
  delivery, pitch-preserving speed changes and more precise sentence timing
  with listeners on phones and a shared television.
- **Continuity and suggestions:** test whether promises, relationships,
  equipment and prior choices meaningfully change later scenes. Check
  suggested actions against current capabilities and the same validation
  used for a typed answer.
- **Visual continuity:** reuse portraits and location art across visits.
  Explore an illustrated travel map that grows with discovered paths.
- **Campaign memories:** link highlights, close calls and heroic deeds to
  recorded events. Respect audience boundaries when showing memories,
  illustrations and map updates, including after restore.
- **Demo readiness:** run a complete beginner session with a family-sized
  group, a shared display and real phones. Try reconnecting during a turn,
  losing narrator audio and resuming from a saved session. Record where
  someone needs help even after the optional tutorial.

## Starting point

The app already has multiplayer seats, live character sheets, combat initiative and turn ownership, automatic monster turns, streamed narration, SQLite persistence, and campaign export/import. It supports six classes and a small spell, feat, and monster catalog. Campaign generation currently makes an opening scenario, and campaign memory is largely the transcript plus a text summary. Combat already shows **Your turn** and names the active player on other screens, but actions are mostly free text and a submitted player message generally advances combat. Use these foundations and preserve existing campaigns.

## 1. Rules and content coverage

**Proposed rules baseline: D&D SRD 5.1**, the 2014-era rules the project already targets. “All” means every rule and playable catalog entry within that versioned baseline. The SRD does not contain every entry from the published books. Additional material needs its own source and permission to distribute; support for a newer rules edition should be an explicit version choice. Pin each campaign to a ruleset version so an update cannot silently change the rules mid-campaign.

| Area | Coverage to track |
| --- | --- |
| Characters | Classes and subclasses, ancestries, backgrounds, equipment and proficiency, level progression, feats, multiclassing and prerequisites, rests and resource recovery. |
| Rolls and abilities | Ability checks, skills, tools, saving throws, contested and passive checks, advantage/disadvantage, proficiency and expertise, attack rolls, damage and healing. Store dice, modifiers, DC or defense, and outcome. |
| Combat | Initiative, surprise, movement and terrain, range and reach, cover and visibility, actions and bonus actions, reactions and their timing, attacks of opportunity, conditions, grapples, death saves, recovery, retreat, and encounter outcomes. |
| Spells | Every SRD spell and cantrip, with class access, known/prepared rules, targets or areas, components, slot use, scaling, saves, attacks, duration and concentration. Include utility and noncombat effects, rituals, summons, and interruption where applicable. |
| Monsters | Every SRD stat block, including senses, movement, traits, resistances and immunities, multiattack, spellcasting, recharge, reactions, and legendary or lair mechanics where present. Monster tactics may choose among legal actions; they use the same resolution rules as players. |

Maintain a versioned coverage inventory keyed to the source: **missing**, **reference only**, **playable with explicit DM adjudication**, or **engine-resolved**. Catalog text alone doesn't count as playable. Verify each entry against the source and test each distinct mechanic, shared mechanic interactions, and exceptional cases. For effects that depend on fiction, specify what the DM must decide, which choices the engine validates, and what the outcome records. The UI should surface unsupported actions as such.

See the [starting SRD 5.1 coverage inventory](srd-5.1-coverage.md) for the current catalog and known gaps.

The model can suggest a check, target, DC, or fictional consequence. The server validates ownership, timing, targets, prerequisites and resources, then rolls and applies the mechanical result. The model may narrate that result; it must not roll independently, quietly change HP, or spend resources on a player's behalf. When a rule genuinely calls for a judgment, record the ruling and apply it consistently for that campaign. A legal action needs to resolve and be logged even if narration times out.

## 2. Campaign generation

At creation, the host chooses a length, setting, tone, optional premise, and a party size or range. These length bands are planning targets:

| Length | Initial shape |
| --- | --- |
| One-off | One session; one central problem, a short route to a finale, and at most one substantial optional thread. |
| Short | 2–4 sessions; one main arc, a few connected areas, and optional threads that can be skipped. |
| Medium | 5–10 sessions; several linked acts with recurring NPCs or factions, and milestones where the party can change course. |
| Long | 11+ sessions; multiple developed acts with connected encounters and a prepared finale. |

See [New campaign prompts and seeds](campaign-generation.md) for the proposed approach to generating more varied settings and opening situations.

Generate and validate the complete structured plan before issuing a join code. The host can review the saved plan in the host console. During play, the DM narrates from this plan and the campaign journal. The planned ending must be reachable without completing optional content. Prepare the encounters and key revelations of every act, including the finale.

Each plan includes:

- **Main story:** central conflict, stakes, current objective, milestones, essential revelations, escalation triggers, and possible success, compromise, or failure endings. Milestones describe changes in the world without prescribing player choices.
- **Side stories:** hooks, NPC or faction ties, locations, rewards or consequences, and how a thread can close, expire, or be left unresolved.
- **Environment and map:** a connected area map with stable location IDs, links, travel constraints, landmarks, hazards, and revealed versus hidden regions. Start with a region/area graph. For early tactical play, use encounter layouts with explicit distances, movement paths, terrain, and cover; a visual grid can follow.
- **NPCs and factions:** identities, roles, motives, relationships, what each knows, what they want from the party, and how they respond to changes. When mechanics matter, reference catalog stats or explicitly validated custom stats supported by the engine.
- **Encounters:** combat, social, exploration, and hazards placed in areas or tied to triggers. Include objectives, participants, terrain, alternatives to fighting, reinforcements or retreat conditions, and what follows from different outcomes.
- **History, puzzles, traps, and treasure:** past events that bear on current stakes, puzzles with clues and fallback paths, telegraphed traps with triggers and bypasses, and loot tied to a place and an earning condition.
- **Player count:** one prepared combat roster per supported size. Use the number of adventuring heroes to pick a roster, with the closest prepared size as the fallback. Include guidance for noncombat challenges and rewards across the range.
- **Opening scene and pacing:** an immediate decision, a few useful leads, and fallback routes to the next milestone. Validate that links and references resolve and that the planned encounters use mechanics the campaign supports.

### Handling unexpected actions

Let the party take an unplanned route and respect its consequences. Use established motives and locations to find a plausible connection back to an open thread. Give essential clues multiple routes: an NPC may know one version, a site may hold evidence, or a faction's response may reveal the same fact. A missed opportunity can advance a threat, close a branch, or lead to a different ending. It should not force an identical outcome.

Give each length a budget for active threads, new locations, and detour depth. The DM can improvise a small detour inside that budget, offer clear routes back, or ask the host to approve a larger scope change. Use a brief clarification when player intent is ambiguous. Record improvised facts that enter play, respect host-set boundaries, and keep departing, retreating, or abandoning an objective legitimate choices.

## 3. Save, pause, and resume

Persist three distinct records:

| Record | What it holds |
| --- | --- |
| **Campaign plan** | Versioned blueprint, map, NPC and encounter definitions, future milestones, and host-only material. |
| **Live progress** | Session number and status, current time and location, discovered map, objective states, revealed clues, NPC/faction changes, character resources, encounter/initiative state, and pending prompts or reactions. |
| **Activity log** | Ordered decisions, rolls and results, state changes, host rulings, and narration, tied to a session and actor where applicable. Keep full history and derive a recent-activity view and recap. |

Offer host controls to end a session, review its recap, and begin the next one. Save authoritative changes as each action resolves, including mid-combat; a recap is a convenience, not a save operation. Reconnecting players get the current state, the latest activity, and any decisions still waiting for them. A recap covers where the party is, what changed, open threads, and the next pending action, and can be rebuilt from saved records. Supply the model with the current state, relevant plan details, and recent events instead of relying on an ever-growing transcript.

Commit each accepted action's effects and log together. Use stable action IDs and state revisions so retries, stale clients, server restarts, and duplicate delivery cannot reroll dice or spend resources twice. Publish updates after the save. Keep hidden plan details out of player API responses, event streams, maps, and recaps. Extend host exports to cover the new records; preserve older imports and give existing campaigns an explicit path to add a plan without rewriting their history.

## 4. Multiplayer decisions and turns

### Character sheet and turn signals

- Keep each player's live sheet available during narration and combat: HP, saves, skills, conditions, equipment, abilities, spells, and remaining resources. Use it as an entry point for legal actions; show unavailable choices with the reason.
- Show a persistent **Your turn** or **Your decision** on the relevant player's device. Show everyone else who's acting, plus the round and initiative order in combat. Keep ownership visible while the server is resolving an action. Announce turn changes accessibly and offer an opt-in sound. After reconnect, show the current owner without replaying old alerts.
- Let the host see outstanding decisions and recover a blocked table by passing, deferring, or reassigning a prompt. Log interventions. Start with no mandatory turn timer; a disconnect does not silently choose for a player.

### Combat

A turn is a sequence of legal decisions, not a single chat message. Offer movement and destinations, attacks with weapon and target selection, spellcasting with slot and target selection, supported class abilities, and standard options such as Dash, Disengage, Dodge, Help, Ready, and Hide as their rules are implemented. The server tracks remaining action, bonus action, movement and reaction availability. Prompt eligible players for reactions at the appropriate trigger without handing them the active turn. Allow free-text or dictated intent as another way to propose an action. If it needs a target or interpretation, ask before rolling or spending anything.

Use an explicit **End turn** after a player finishes, or **Pass** if they choose to take no action. **Flee** expresses an intent to escape: show available routes and resolve movement, opportunity attacks, and pursuit or a chase if relevant. Disengage and successfully leaving an encounter are separate outcomes. Keep deterministic monster turns and report what happened to the table.

### Exploration and conversation

Keep open discussion available when nobody is being prompted. The DM can open a decision for a specific player or the party: state the question, give a few meaningful suggestions, and always allow typed or dictated intent, **Pass**, or **Do nothing**. Pass yields the spotlight; doing nothing is a decision that can have a fictional consequence. Suggestions may cite a relevant skill or ability; the DM and rules determine whether a roll is warranted. Persist prompts with their intended responder and status so reconnects and repeats can't resolve the same decision twice. Avoid treating another player's discussion as the active player's answer.

## Implementation order and acceptance

1. **Rules baseline and coverage inventory.** Pin the ruleset, inventory current entries and gaps, and establish the action, roll, and state-change records. Capture regression tests for existing character, spell, initiative, and backup behavior.
2. **Campaign/session vertical slice.** Generate and validate all four lengths, show a host plan preview and a revealed player map, run and save a one-off, then pause and restore with a pending decision. Test a detour and an abandoned side thread. Verify export/import, restart, and existing-campaign compatibility.
3. **Playable multiplayer turns.** Deliver combat actions, targeting and turn signals alongside directed exploration prompts. Test across multiple browsers: act, react, attempt an out-of-turn action, pass, retreat, disconnect, reconnect, and resume an active fight. Verify that narration failure and repeated submissions do not duplicate mechanics.
4. **Close the SRD inventory.** Expand in playable groups (e.g. martial turns, spell effects and concentration, monster traits), adding content and its mechanics together. Only claim complete baseline coverage when every tracked entry is playable, its intended adjudication is documented, and applicable rules and interactions are verified.
5. **Live-table validation.** Run a real one-off with OpenAI enabled, then a multi-session campaign with a detour, a missed objective, and reconnects. Check narration against authoritative results, spoiler boundaries, session handoffs, and whether the chosen length fits the actual pace. Keep mock-mode scenarios for repeatable regression testing.

**First implementation milestone:** agree on the rules baseline, start the coverage inventory, and deliver one end-to-end flow: generate a one-off, show the host its plan, present a decision on a player's device, then pause and resume that decision with the same state. The length bands, notification defaults, and later grid UI can be adjusted from playtest feedback.
