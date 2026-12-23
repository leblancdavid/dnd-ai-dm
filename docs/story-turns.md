# How the server resolves a story turn

The live server, simulator and replay tests share the rules for adjudicating
submitted actions and applying their consequences. Files below are in
`apps/server/src`. The live adapter is `index.ts`; the autonomous adapter is
`story-simulation-cli.ts`. `story-replay.ts` evaluates saved inputs offline.

## Where to change behavior

| Question | Owner |
| --- | --- |
| What prevents the next encounter, and where can the party address it? | `story-progression.ts` reads the current area, settled puzzles, narrative and recorded battle result. `story-route.ts` owns physical access and earlier encounter triggers. `story-readiness.ts` verifies a preparation against its original action. |
| Who submitted the action, who witnessed it, and which checks have already happened? | The adapter supplies the round, party, viewpoint and progress. `story-adjudication.ts` derives actor names, eligible inspections and settled puzzles. |
| Can this shared round be handled locally? | `story-local.ts` returns one proposed check or decision for eligible rounds. `dm.ts` controls tool availability and executes the proposal. `story-round.ts` supplies the evidence for simultaneous inspections. |
| Which control did the player choose? | `story-puzzles.ts` resolves the target and prepares a move. `story-route.ts` checks access and material prerequisites. |
| Is an NPC here, and who witnessed their last move? | `story-presence.ts` reads the latest physical record and prepared starting location. `story-director.ts` applies additional scene and disclosure restrictions. |
| Can the proposed outcome become a fact? | `story-adjudication.ts` checks action ownership, checks, benefits, objective requirements, narrative citations and coverage. `story-memory.ts` validates individual story notes. |
| Which changes survive into the next turn? | `rememberScene` builds the outgoing scene. `story-effects.ts` applies action records, custody, passage, benefits, preparation and branch effects to the working narrative. |
| What gets published or saved? | The live adapter owns the turn journal, SQLite transaction, audience-specific delivery and recovery. The simulator records observations for independent review. |

## Prepared adventure graph

The saved plan defines the graph for that run. `story-route.ts` checks
travel and access, `story-graph.ts` checks discoveries, and `site-graph.ts`
defines the exploration choices and resolves simultaneous attempts. Keep
the canonical records in progress, narrative memory and character inventories.
Changing an option label or narrating a guess cannot award an item.

`observationGraph` separates completed actions (`spent`) from established
facts (`heard`). A resolved local inspection with narrated evidence can
retire a button even when the narrator paraphrases the finding. Only the
actual discovery receipt unlocks a dependent fact. For example, spotting
a mark does not establish where it leads. See the narrated inspection
regression in `story-graph.test.ts`.

`observationGraph` reads the party's current discovery receipts for the area.
A narrated discovery with at least one witness is known to every hero,
including heroes elsewhere and players who join later. This also applies to
older saves. Empty witness lists can represent unseen developments. Never
turn those into clues. Check prerequisites against the state **before**
the round, then build the next menu from the committed results. Two simultaneous
requests cannot satisfy one another's prerequisites. `rememberScene` binds
unique authored findings to IDs after validation. Older quote-only records
still work. An offstage event, a deduction and an obsolete fact each have a
regression in `test/story-graph.test.ts`. A site can be known throughout the
party while the tools, roll and resulting gear belong to a single hero.

`siteRequest` accepts a complete, unambiguous request for a visible action
when custom actions are enabled. For example, “I carefully examine the brass
hatch” can request Investigation. Adding “and lift it” leaves the compound
action for the story adjudicator. `siteRecall` gives the narrator only local
details already revealed and the current object status. A successful inspection
can warn an opener. If a hero was already trying to disarm a known trap,
another hero's inspection cannot cancel a failed disarm. See `test/nearby.test.ts`.

### Revisits, setbacks and recognition

An opening menu can shrink to a single exit when earlier suggestions are
spent. `explorationMenu` in `story-journey.ts` also checks public exits for
unfinished local leads. On load, `restoreExplorationMenu` can append choices to
an unanswered exploration prompt without changing its ID or existing indices.
Rebuild from the opening, current observations, earned follow-ups, available
checks, readable sources and published routes. Never restore a stale raw
command just because it was offered before. `MAX_DECISION_CHOICES` allows
24 story choices, with matching check, operation and answer indices. Nearby
objects have their own options. Targeted responses, urgent decisions and
exclusive device moves retain their own rules. A route's public `travelHint` explains
the destination without changing the command. For example, inspecting the
bakery ladder leaves the hero in the bakery. Either local `requiresFact` or
`alternativeFact` must be witnessed before offering that inspection. See
`test/nearby.integration.test.ts` and `test/story-graph.test.ts`.

`resolveNearby` in `nearby.ts` writes failed search and inspection narration
directly. For example, a low Investigation roll at a tin should describe
the obscured seam and the uncertainty about opening it. `scene-sites.ts`
supplies visible color independent of the trap roll. Derive follow-up leads
from `siteEdges` after resolving simultaneous actions. Never suggest another
search of an object someone just opened. `test/nearby.test.ts` compares
armed and harmless versions of the same prop and checks an impatient opener.

Leaving an optional object alone keeps the attempt history. Returning to it
is a separate action. `nearby.ts` restores the strongest verified warning
from site knowledge; the return cannot open the object. After an unsuccessful
inspection, a hero carrying a steel mirror can make one further Investigation
check from a different angle. This is an adventure ruling. It uses the same
difficulty, consumes the site's mirror attempt even on failure, and never
changes the normal rules for spellcasting or tool checks. Recheck the gear
at submission, roll and resolution. A compound custom request still goes
through adjudication.

`siteReturn` projects a public reminder from the recorded status. For a
triggered trap with authored aftermath, `triggeredAt` is the sum of travel
and activity minutes before applying the trap delay. Show the later detail
after ten game minutes. Older saves without that time use a generic reminder.
Only the initial resolution can award equipment or cause a save. Archive
and replay coverage lives in `test/nearby.integration.test.ts`.

`story-direction.ts` uses the two most recent completed local actions for
setback guidance. Two heroes can stall in one round. The spotlight cue
counts completed local story actions; it omits incapacitated and off-scene
heroes. Relationship cues require a present speaker and evidence witnessed
by the whole audience. These are instructions to the narrator, with no
authority to change the recipient, roll, inventory or turn order.

In `story-state.ts`, a prepared conversation epilogue requires the linked
local conversation receipt and current evidence. An
unavailable or contradicted speaker suppresses the callback. Optional gear
credit records who recovered an item, without assuming current custody.
Neither callback settles a quest or replaces the chosen objective.

For Balanced and Rich, `preparedClosingScene` in `prepared-adventure.ts`
checks the library identity, cast, conflict and chosen route against the
saved plan. Keep the longer scenes in `adventures/closing-scenes.ts` on the
server. `preparedEnding` still needs victory, witnessed proof and compatible
world state. Place earned callbacks between the immediate response and the
last scene so the story closes on the consequences of the choice. Return to
the opening problem on both routes: show where the missing object ends up
and what happens to anyone depending on it. Concise uses `shortClosings`
when available, otherwise the validated aftermath. Unmatched routes keep
their original aftermath. Cover both
routes, rescue grades and an edited save in `one-off-framework.test.ts`
and `prepared-adventure.test.ts`.

### Connecting clues across turns

Check the shortest route first. A player who skips optional checks should
still understand what went wrong, why the obstacle matters and what is at
risk when combat starts. Keep the public explanation in the relevant
conversation. `publicAccount` rejects words that can signal a transfer or
promise, even in everyday speech. For example, “Give them time” can remove
a speaker from the arrival menu. Check the locked screen regression in
`one-off-framework.test.ts` after changing dialogue.

Use `adventures/clue-connections.ts` for extra recognition earned by
exploring. Reference the two authored findings, including the successful
check result if applicable. Write a line that works in either order, or
provide `onReturn` so a distant speaker never talks during a return visit.
Keep these lines out of the saved plan and avoid new objectives, possession
claims and puzzle answers. The actor who saw an object may never have
picked it up.

`discoveryConnection` compares the previous and accepted ledgers in live
play and simulation. One finding must be new in the current area, the other
already witnessed by every listener. Skip simultaneous discoveries, stale
facts and repeats. The extra paragraph does not become mechanical evidence
or change available actions. The helper in `test/story-connection-checks.ts`
checks both orders and missing evidence across the catalog. The multiplayer
test in `nearby.integration.test.ts` follows the feather from first sight
to the shared introduction and checks the puzzle options survive.

Generated stories use the same writing guidance in `scenario.ts` and
`prompt.ts`. Only matching prepared plans have authored connections.

Give ordinary scenery an everyday explanation. Inspecting the pans in
Hollybrook used to point back to a hook the party could already have
searched. `adventures/scene-sites.ts` now closes that observation with
undisturbed flour. Optional containers can still have traps or usable gear;
keep those discoveries separate from the main clue. A basic observation
can earn recognition even when the closer check fails. When both qualify,
prefer the specific finding and mention the object once.

A solo inspection can name the object in one sentence and describe it in
the next. For example, the silver thread in Hollybrook’s red wool used to
trigger a retry because the description did not repeat the colour.
`inspectionProof` in `story-round.ts` replays the local observation and
checks the full quote, action and actor. Keep the ordinary prose checks
for unmatched text. `story-graph.test.ts` covers substituted findings and
`nearby.integration.test.ts` retries an already deferred inspection.

Review the shortest route first, including a broken lock and skipped
conversations. A player must know why a choice is exclusive before making
it. Put that constraint at the scene or controls, and leave history and
personal details for later questions. Trace who made the device, why its
keeper needs help, where each warning comes from and what prevents an
obvious alternative. Follow each important object through its handovers,
damage and repairs. Check both ending lengths against the opening promise
and each possible rescue result. For example, Pip must have his wing fixed
before he flies, and restarting his heart cannot depend on a successful
coal rescue. See the arrival and ending cases in `one-off-framework.test.ts`.

For public confrontation choices, `finishDecision` holds the action before
rotating the turn. `rotation.battle` uses the follow endpoint: the first
seat initiates, each other standing hero here chooses to join or run away.
An earlier answer in a simultaneous round is not consent. A timeout or
host pass leaves the companion out. Running away means taking shelter for
this encounter; it does not spend movement, change the party's location,
or abandon the quest. Distant scenes retain their usual travel rules.
`runTurnChain` filters the combat roster, and `dm.ts` submits a prepared
encounter only when progression and location match. Check the partial
invitation archive and actual initiative in `individual-turns.integration.test.ts`.
Host-started combat and surprise encounters do not use this invitation.

`meleeApproach` in the rules engine previews the cheapest ordinary path
into weapon reach. Opportunity attacks, jumps, mounts, dragging and active
spell areas require manual movement. The server rechecks the path, cost and
movement spent, then stages each move before resolving the normal attack.
The stale-path regression in `table.integration.test.ts` uses 20 feet of
travel costing 30 feet of movement. A rejected route must leave the hero
where they started.

After a climactic win, `index.ts` checks `victoryDecision` before saving
the next public prompt. Preserve rescue, private and unfinished requests.
In individual mode only one seat receives the choice; the aftermath panel
identifies that seat to the other players without copying its question.
Winning a fight alone never chooses a route.

`storyOpponents` assigns ordinals to shared species labels before initiative
sorting. Count across stat blocks, including when the narrator supplied the
species as the name. Never renumber surviving enemies. `combatFallback`
varies attack descriptions from the recorded turn and roll, keeping falls,
conditions and spell targets grounded in visible combat state. See
`combat-narration.test.ts` and `spell-tools.test.ts`.

`saveCampaignPlay` records changed graph values in private `storyEvents` in
the SQLite transaction that writes the play. Array order matters: several
commits can have the same progress revision. A null value removes a node,
for example when a split party regroups. First save of an active legacy game
starts with a snapshot; restart begins a new history. Import remaps player
IDs. Never send the log to a client or use it to grant a reward. `replayGraph`
reconstructs this projection for comparison to `graphSnapshot`; complete
inventory, dialogue, rolls and pending actions still need the campaign archive.
See [the offline checks](one-off-evaluation.md#prepared-graph-checks).

## What the DM can see

`dm.ts` resolves local proposals first. For shared one-off submissions that
reach a model, `dm-guide.ts` adds a private operating guide after the scene
brief. The provider's actual tool schemas define what it can call. The
guide describes the starting state; accepted tool results take precedence.
`travelObstacle` evaluates each adjacent edge independently of the next
story beat. `pendingJourney` rechecks the same consent before preview and
travel. A witnessed group preparation can add companions to a specific
journey. Avoid plans that depend on simulating capacity or independent trips.

`consult_guide` retrieves rules, shared promises or known NPC positions on
demand. Neither tool events nor results go to players. A missing record is
unknown. Keep the guide out of split scenes, private actions, combat and
public epilogues. A rejected decision starts a smaller request with only
`ask_player`; carry the original snapshot there so the draft cannot replace
the server's facts. An unbound roll still counts, but provides no verified
authored consequence. Investigate its check binding before changing prose.

Tests: `DM lookup` in `story-replay.test.ts`, `an invitation survives` in
`story-state.test.ts` and `a request for access` in `story-key-bank.test.ts`.

## Individual exploration

The web creation form sends `decisionLeaderLimit: "individual"`. A numeric
limit of 1 retains the older leader and follower rules. Older saves and
API requests that omit the setting keep their existing defaults. Switch
at a fresh decision in **Settings → Player actions → Exploration turns**.

`finishDecision` moves the acting seat to the back of `decisionLeaderQueue`
once. `focusNextHero` selects that queue's next standing hero and puts their
location first for the existing scene and witness code. Keep the outgoing
location active until the action and its rolls resolve. Explicit personal
prompts and checks retain their owners. Ordinary passes rotate locally.
Individual turns have no spotlight countdown, transition speech or separate
recap request. Combat still uses initiative.

`individual-turns.ts` checks voluntary travel on a mapped route with
`partyTravelMinutes`. Before rotating the queue, `finishDecision` checks
the public suggestion or typed move and saves the actor's answer with
`rotation.travelDestination`. Only standing companions in the same area
without an open action get the choice. The destination is visible to them
without exposing the actor's menu. Host passes and expired replies mean stay.
After replies, validate travel again with just the consenting companions.
Older saves can still contain `travelFollowers`; ask again for the actual
destination. Verify reload, export and regrouping in `individual-turns.integration.test.ts`.
The saved scene roster records each
seat's location. A player sees their own area and group. The common map,
clock and cargo advance when the last travellers join the others. This
supports two adjacent areas; regroup before advancing to a third.
Unmapped or ambiguous journeys still require clarification or host handling.
`individualMenu` reserves space for a validated return journey before
limiting the menu to `MAX_DECISION_CHOICES`. A full menu must still match
existing choices to their authored checks. In `explorationMenu`, apply
the limit only when appending. `restoreExplorationMenu` also fills missing
checks when no new labels fit, preserving existing checks and indices.
Individual arrivals use the host's story detail setting just like group
travel. On a shared crossing, publish `arrivalBrief.reminder` with the
arrival and derive the first menu from that same brief. During a split,
the next hero may still be at the origin. Wait for the common crossing
before offering a party puzzle menu. Regrouping does not replay the
first description.

While the DM resolves an answer, only the next seat receives a provisional
menu. `livePlayView` sends it on both reconnect and live updates. Project
skill names from the filtered preview options, since removing a spent or
private action changes the remaining indices. Keep the DC and reason
server-side. A queued
answer stays in server memory until release; a restart discards it. No roll,
device operation or private suggestion can be queued. `preparedAnswer`
checks the owner, character, location, input mode and actual prompt. It
rematches suggestions by text and check plan. A changed choice, interruption
or required roll leaves the actual decision for its owner. Custom actions
still require normal adjudication. The server may replace the preview with
the confirmed menu during shared speech.

Verify `individual-turns.integration.test.ts` for queue order, location,
archive remapping, privacy and speech completion. The preparation and
campaign settings cases in `live-character.spec.ts` exercise the browser.

## Generic story behavior

An inspection can declare a `keepsake`: a unique loose object, the index
of a recipient and a short response. `story-keepsakes.ts` derives pickup
from a public discovery at the source. A closer Investigation is optional.
The hero spends a separate turn taking it. After the recipient's local
account, only the carrier gets the handoff. `story-memory.ts` checks custom
transfers against the same evidence. Standard custody records persist and
remap on import. `playView` projects only the viewer's own carried clues
into Inventory. These objects do not grant equipment or spell effects.

`keepsakeCoda` in `story-state.ts` checks current custody and the resolved
handoff at the recipient's location. Every listener must have witnessed it.
In Hollybrook, noticing the feather, carrying it and returning it are three
separate events. Only the last can earn the extra closing moment.

At a device, a follow-up question can share an information round only when
its prerequisite was already witnessed. `story-round.ts` checks that
snapshot before combining replies. `firstDeviceChoice` in `story-options.ts`
keeps a single operator once the controls are ready, even when an optional
question remains. Test both orders in `suggestion-route.integration.test.ts`.
The private scene notes about repairs and spells guide adjudication; they
cannot grant an item, cast a spell or settle a device on their own.

Keep the handoff optional: a missed clue must leave a coherent ending.
The automatic suggestions currently cover individual exploration turns
with the party together. See `test/narrative.test.ts` for a different
object and wrong-holder checks, and `test/nearby.integration.test.ts`
for the full Hollybrook exchange. See [campaign generation](campaign-generation.md)
for why the private story cannot establish a discovery.

An authored containment action is available on the public confrontation
menu before initiative. `containmentOption` in `story-progression.ts`
checks the exact command, location, phase and witnesses to the opening.
`index.ts` checks the acting seat and commits the action, `containedEncounter`
and the next decision together. This clears the threat without a combat
victory event, loot or rescue credit. The ending still needs its own
action and evidence. See the net example in `story-key-bank.test.ts`
and the multiplayer route in `nearby.integration.test.ts`. Freshly
invented diversions still need adjudication; a narration alone cannot
grant containment.

Keep the group’s location separate from its knowledge. A clue one hero
heard can point the others back to a familiar location. `obstacleDecision`
still checks that the audience knows the site and that it is adjacent.
`storyReminder` looks back through public clues for the latest one that
still applies at this location. A changed fact should retire its old
description without erasing earlier evidence. See the obstacle guidance
and returning player cases in `story-state.test.ts`.

Reading a source and examining its controls are separate actions. For
example, reading a reply about a socket can establish one clue before
anyone has learned how the lock works. `readingInspection` in
`story-puzzles.ts` defers instructions only when the server can resolve
the suggested inspection. Other puzzles keep their existing introduction.
Keep the exact reading in the witness record. On inspection, use
`heardPuzzleFacts` to reconnect evidence already narrated to the party.
Keep the inspection receipt separate from the surrounding narration.
Players can divide the readings in one round. At a staged device,
`sharedReadings` offers a separate inspection of the controls. One reading
alone leaves the other source available. `explorationMenu` uses witnessed
instructions and the current setting to recover moves after a conversation
or note. On reload, append missing options and bind new operations without
changing published indices. See the workshop in `nearby.integration.test.ts`.

`puzzle.context` holds public scenery. `prepared-adventure.ts` supplies
the authored purpose for older matching catalog finales. Never substitute
private setup, proof or outcomes. Check the prepared inspection in
`chatgpt.integration.test.ts` and both arrangements in
`scenario-template.test.ts` and `one-off-framework.test.ts`.

`storyAdjudication.decision` checks each seat's visible suggestions
after filtering `suggestionAudiences`. “Jo takes the compass” is Jo's
choice. Other heroes can offer it to Jo or decline their own claim.
Keep the custody and consent checks when resolving the resulting turn.
The named-recipient test in `prepared-adventure.test.ts` covers this
boundary. An imperative such as “Accept the gift” has no explicit actor;
the narrator must target a personal offer separately from public ones.

An NPC and a hero may share a first name. Before freezing a new one-off,
`preparePlan` uses `nameTransferActors` to expand a unique cast first
name in a direct transfer clause such as “Mara delivers the medicine”.
The blueprint and plan must agree because the exact result is used as
evidence. Keep the original for ambiguous names, unrecognized wording
or a result that would exceed 180 characters. Existing saves and exact
full-name collisions remain possible sources of ambiguity. The NPC
courier regression in `story-state.test.ts` also verifies that an
additional unauthorized player pickup still fails.

`decisionGroups` in `campaign-play-view.ts` groups the leaders' completed
public answers by explicit destination. The live adapter uses the same groups
as the snapshot and event stream. Staying in one room needs no follow requests.
If any leader leaves, waiting seats can follow a group or stay. When every
leader leaves, the stay option has no leader and sends `leaderId: null`.
A group describes intent; it cannot open a locked route. Detection is
conservative: conditional, compound or indirect travel requests may need DM
clarification. Test the eight-seat rotation in `table.integration.test.ts`.

`story-journey.ts` handles a shared move only on a one-off route with
`partyTravelMinutes`. Every leader must name the same adjacent destination.
Silence, conflicting plans, split scenes
and ambiguous names leave the round for normal adjudication. Host travel and
simulations use the same progress validation and `arrive` for cargo and witnesses.
The simulator chooses an exit for the table; it cannot measure human agreement.
`onArrival` offers public commands on first entry; `publicReply` permits a local
witness's unconditional account. Keep gated evidence in `requires`. Verify with
`prepared-adventure.test.ts` and the Christmas party API test.

The nine flexible Christmas adventures introduce the world, community and
party before the incident. `one-off-framework.ts` keeps visible objects in
the scene and their findings in observations. A witness, two objects and a
notice give four free leads. Close study can earn extra evidence. A first
arrival can show a glint in soot; only an inspection identifies the feather.
Keep the private explanation out of the quest, narration and final choice.
State the cost of each choice even if the party skipped the investigation.
`one-off-framework.test.ts` checks spoken order, hidden findings, recovery
and concurrent leads. `opening-round.integration.test.ts` blocks network
requests and plays through the first two locations with four heroes.

Keep each turn focused on one situation. Give it depth through a local
habit, the way a sound changes along a journey or an NPC reacting in their
own words. Avoid introducing another object just to add detail. The investigation can
include harmless local details with no check or plot reward. `explorationMenu`
can append unspent prepared leads without changing existing suggestion indices.
Keep timed, targeted and witness-restricted options intact. `DecisionOptions`
shows up to three primary choices on compact menus, retaining the original
indices under **More actions**. `DecisionPrompt`
uses Wait here, Pass and, when enabled, custom input to fill short group menus after filtering;
these remain separate answer types so they cannot grant travel consent.

**Player actions outside combat** uses the saved `disruptiveActions` field.
`campaign-lobby.ts` applies the catalog's `guided` default at creation only.
Keep existing settings through restarts and imports. `collectDecisionAnswer`
checks the current mode even for stale clients; already accepted answers
stand. Host requests, rolls and combat have separate controls. An empty
automatic group prompt gets safe observation and discussion options in guided
mode. Supply concrete suggestions for puzzles and clarifications since players
cannot type a solution in this mode.

`playView` derives `suggestionSkills` from the same filtered index list as
the visible options. Only a planned skill is public. Never expose the DC,
reason, hidden options or future results. Keep the annotation separate from
the submitted command so prepared actions still match. See the guided actions
test in `live-character.spec.ts` for a mid-prompt switch and filtered indices.

`story-narration.ts` varies the public introduction, atmosphere and reactions
without changing an action receipt. Only a resolved observation can add its
reaction. Room atmosphere belongs at the opening or on arrival. Never prepend
unused room details to an investigation or puzzle reading: they interrupt
the exchange and can sound like new evidence. `one-off-framework.test.ts`
checks the first spoken action across the nine stories and all detail settings.
`includePreparedDetails` adds reactions to matching records and nearby
details in new and saved editions. `closeStudy` is separate evidence: only
a successful, unbound solo Investigation of an already discovered local
subject can earn it through `localProposal`. Never include it as atmosphere
or grant it from a failed check. The two heroes in `one-off-framework.test.ts`
exercise this distinction across all nine adventures.

`story-graph.ts` matches an inspection to a unique local subject, including
“the other” before a plural group unless the plan names a separate target.
The completed action retires equivalent buttons even when the narrator
paraphrases the result. It cannot establish a missing fact. See the chimney
pots and signal flags cases in `story-graph.test.ts`.

`story-journey.ts` offers **Investigate** for an available `closeStudy`
subject on subsequent free exploration turns at that location. This is
distinct from the initial inspection, which may have the same subject.
The optional DC 12 Investigation uses the acting hero's roll. A public
success or failure spends the attempt; an interrupted action does not.
`nearby.integration.test.ts` follows two players through discovery, two
unrelated turns and the second player's roll without a provider call.

For free-form investigations, `recentInvestigations` supplies the last five
distinct, current results from this location to the narrator. The adjudicator
requests a rewrite when a new search copies an earlier closing clause of
four or more words. An explicit recap, a puzzle response or a required check
result can repeat. This guard detects copied wording; paraphrases still
depend on the narrator following the guidance.

Describe marks on a letter as writing on the page. For instance, a writer
can cross out several lines while trying to finish a letter. Calling them
“endings” can sound like a report on missed choices. `story-language.ts`
keeps narration in character, and `story-adjudication.ts` rejects explicit
announcements that the players missed or unlocked an ending. Previously
narrated text and saved discovery quotes stay intact.

Keep clues out of optional text. The server saves the unabridged
opening in `originalOpening` before rendering it; otherwise replaying after
a Concise run permanently loses the longer opening. Older saves fall back to
the published opening with the previous party removed. `openingWithParty`
reads the complete public appearance and background in Balanced and Rich.
Concise keeps just the name, ancestry and class. Never use private backstory
or notes to fill a missing profile. `story-narration.test.ts` checks that
replaying an eight-hero introduction neither duplicates nor truncates it.

`story-journey.ts` can resolve two heroes inspecting the same public landmark
while a third takes a prepared exit with optional followers. It checks the
route and the two inspection receipts against the same pre-turn state. The
server checks the scene roster, action outcomes and next question before
committing either group. The whole-party position stays put. Compound
requests, gated exits and unresolved checks still need adjudication. Build
the remaining group's menu from its witnessed discoveries, including the
joint inspection about to be published. `inspectionChoices` checks each
follow-up against its `requires` quote and only offers a closer Perception
check after the related finding. If no local option survives, defer to
normal adjudication instead of giving the group a travel-only menu. See
`opening-round.integration.test.ts` for offline multiplayer coverage.

Clearing the split alone leaves the party at its old map location. When the
last group chooses the other group's destination, `reunionTravel` validates
the complete moving roster and route. `finishDecision` merges the queues and
commits the path, elapsed time and next prompt together. The first group's
private history stays private. Never infer arrival from prose or a request
to clear scenes. Unmapped locations and ambiguous movement still require
adjudication. Check the persisted area, path and next investigation after
reunion; `one-off-framework.test.ts` also checks a blocked route. For an
all-deferred clarification, preserve the individual receipts but play one
spoken question instead of reading the list of unfinished actions.

An unanswered request from the waiting group used to block even a unanimous
move by the other group. Allow it to stay open only when `deferredRetry`
still identifies that exact request at the destination for that audience,
with no steps or outstanding loan. Preserve the original witnesses. Checks,
conflicts and unfinished actions by the travellers still block this shortcut.
`publicReadingMemory` leaves those private deferrals out of the temporary
snapshot for public arrival leads. Keep them in the saved action list.
Rechecking a stable observation everyone witnessed gives a short confirmation;
an explicit recall can still repeat the finding.
“Take the stairs to East Gate” and “Climb the ladder to East Gate” can share
a destination. “Climb the ladder” alone cannot establish which area to use.
See `one-off-framework.test.ts` and `opening-round.integration.test.ts`.

`index.ts` builds one short transition from the incoming location and roster.
`sceneHandoff` marks the next question for that group; its text is never
played. The server can supply a guided recovery or a checked travel menu.
Without a suitable prompt, use the automatic scene decision. Neither the
transition nor its fallback requires another model call. The offline
opening-round test forces a cut after one turn and rejects provider traffic.

`index.ts` publishes completed story narration to the whole table, including
individual turns and split scenes. Pass the party roster to `rememberScene`
for that narration and record discoveries for every seated hero. Keep the
local viewpoint for actions, rolls, physical effects and turn permissions.
Private messages, legacy secrets and unfinished scene drafts retain their
audience. **Settings → Narrate both groups** lets the shared screen also
play marked scene transitions and rolls. It does not gate discoveries.
When a cut follows a result, wait for the second passage to finish. Check
`live-character.spec.ts` and the split-scene archive test in `table.integration.test.ts`.

For slow turns, compare the final answer or follow submission with the saved
assistant message time, then check `/api/table/narration` Server-Timing for
queue and synthesis time. Clip requests overlap playback; adding their
durations overstates the wait.

`decisionDestination` in the shared package identifies explicit departures
for both the walking icon in `DecisionPrompt` and the server's follower
groups. This is a warning, not a prediction of success. “Go to the wharf”
can separate heroes; “Go to the window” and “Read the sign” stay local.
Only classify visible suggestions. Keep the label out of submitted actions.

“Take the lighthouse stairs to the harbor” describes movement. Treating
the stairs as inventory can create a false dispute between players who
chose the same route. `routeDestination` is shared by grouping, transfer
checks and travel. Only a unique matching destination with an available
edge, travel time and consent can advance the party. “Take the trail map”
remains an item action. Local arrivals must hold the shared turn until
speech finishes or expires. Check `opening-round.integration.test.ts` and
the stair and custody cases in `story-state.test.ts`.

`DecisionPrompt` uses the built-in **Wait here** (`nothing`) for plain
“Wait” or “Wait here” suggestions without checks. Keep specific actions
such as “Wait for the guard” and preserve original suggestion indices so
the next button still submits the correct action and skill.

### Transcript labels

Player names beside hero mentions are display-only. `story-highlights.ts`
matches the current roster by seat and accepts a first name only when unique.
`StoryStream` reveals the label after the final word of the name. Keep it
outside the clickable hero name and out of saved text, clip data and speech
timing. Settings → Character names controls this per browser, including Stream
mode. Check the Story, History and Stream test in `live-character.spec.ts`.

### Nearby exploration

`nearby.ts` derives the same options for player snapshots, SSE and
server validation. `campaign-play-view.ts` publishes action keys, labels and
check names to the scene. The trigger, tier, DC,
unearned explanation and findings remain private. `sceneBlueprint` omits
the collection. An exact custom label in open play can select a visible
option; a paraphrase still needs adjudication. Use the buttons to guarantee
the local path.

**Narrate a feature before offering an action on it.** All stories with
`plan.nearby` use this sequence. A prepared room alone grants no knowledge.
For example, a bakery may have a biscuit tin in the plan. The first menu
can offer “Look around”; an attempted `explore/open` at this point gets a
409. There are two ways to introduce the tin:

1. `resolveNearby` runs a voluntary **Look around** without a roll. The
   group gets one unseen observation, the public introduction if still
   needed, and a chance to spot danger with passive Perception. The first
   observation can also point to an available source via `puzzleLead`.
   Additional observations take another look. Once exhausted the survey
   disappears. `nearby-simulation.ts` surveys before testing interaction
   policies, using the same resolution path.
2. Optionally author one `cache.glimpse` with `afterFact` and a short
   `line` in the room plan. For example, following a ladder down to a
   window brings the tin on the sill into view. Examining the iron hook
   has no such connection. Prefer leaving the link absent to inventing
   a reason. `adventures/scene-sites.ts` supplies library links.
   `index.ts` requires one completed public inspection, its finding in
   the action result and spoken passage, and no roll, puzzle move, combat
   or scene change. `linkedGlimpse` in `site-graph.ts` requires a unique
   local fact ID, matching subject and exact finding. `introduceSite`
   records the sighting with its message. A sighting never spends a
   survey detail, opens a container or reveals its contents. Both paths
   use the same `look` record so the introduction happens once.
   See `nearby.integration.test.ts` for the bakery and `nearby.test.ts`
   for the radio hut, market, wrong subject and mismatched finding.

`knowledge` fact `look` records the introduction. Once any hero has heard
it, `nearbyMenu` can name the object for anyone at the site. Observations,
attempts and trap knowledge are shared, including in older saves. Witness
IDs record who was present. Only the acting hero acquires loot or takes damage.
Missing records in old saves allow a fresh introduction. `detail0` through
`detail5` identify completed observations for storage and older rounds.
They are never a list of objects to advertise on arrival. Replaying audio,
requesting snapshots or reconnecting cannot advance discovery.

`DecisionPrompt` renders local actions alongside suggestions, keeping their
action keys and the original suggestion indices separate. A withdrawal
choice appears once a search is underway or a result is known. For older
library saves, `nearby.ts` projects the current area's authored site for
unvisited rooms with legacy props and saves it on first exploration.
Keep visited sites intact: their witnesses, checks and findings refer to
the saved objects. See the roof regression in `nearby.test.ts`.

`storyReminder` removes a repeated fact when the latest visible passage
starts with it and adds a reaction. Filter by audience before comparing
lines. `TableView` must give the reminder and the story stream distinct
React keys; otherwise toggling narration can leave stale reminders mounted.
The shared arrival test in `live-character.spec.ts` checks the host view.

The first substantive choice determines whether the group explores nearby
or answers the main prompt. During exploration, the other leaders can join,
wait or pass. A conflicting main answer gets a 409. A nearby round preserves
the main question, seat order and followers and returns with a new ID.
Checks use normal skill dialogs, modifiers and Bardic Inspiration. Identical
checks run together; different checks run in groups before a single
resolution. The pending `nearbyReturn` and skill round survive archive
remapping. The host can withdraw a check to restore the prompt.

A search can reveal danger. Investigation reveals the mechanism and
unlocks a specific safe approach. A hero carrying thieves’ tools may
attempt a disarm after detection. Each search method is available for one
group attempt per site. A failed search gives no assurance. A new warning,
including passive notice by an observer, stops a simultaneous risky action.
In a later round a safe approach takes precedence, then a successful
disarm. A failed disarm or an unprotected interaction can trigger a single
save, with seat order breaking ties. A lone decision to leave the site
retires it. Split groups get scene-scoped messages. A group entering later
needs a witness to use a previous discovery, or it must investigate for
itself. The archive remaps witnesses to the new seats. Spent hazards stay
spent for everyone. Use the exact authored area name for a split scene.

`progress.nearby` stores the first visit's tier and armed flag, observations,
attempts and outcomes. `commitPlayUpdate` saves the result, roll and any
HP, inventory or clock changes together. A site with `gear` gives one
tracked item to the first successful interactor or the hero who set it
off. `changeInventory` operates on the post-save character; using the
original character would restore lost HP. Terminal site status prevents
another award, including after import. Shared speech holds the next turn. Verify
with `nearby.integration.test.ts` (including a partial-roll backup and a
split group) and `nearby.test.ts`. The [authoring guide](scenario-framework.md#optional-discoveries-and-traps)
describes the family table rules.

### Playthrough diagnostics

`apps/server/src/playthrough-log.ts` appends UTC daily files beside the
database (`diagnostics/play-YYYY-MM-DD.jsonl`). They survive campaign restarts
and are separate from campaign exports. Set `PLAYTHROUGH_LOG_DIR` to change
the directory, or set it to an empty string to disable logging. Hosts can
delete older daily files; there is no automatic expiry. Writes are best
effort: disk failure or excessive backlog can drop events without stopping play.

In PowerShell, from the repository root with the default database:

```powershell
Get-Content (Get-ChildItem data/diagnostics/play-*.jsonl | Sort-Object Name | Select-Object -Last 1).FullName -Tail 100 | ConvertFrom-Json | Format-Table at,event,id,elapsedMs,part,queueMs,synthesisMs,waitMs,gapMs
```

Group by hashed campaign and message `id`. Decisions have their own IDs.
Compare `start` to `validated` for story work and `finish` for the full turn
including shared playback. `generation` includes local processing; `requests`
counts provider steps. Compare `request`, `first-text`, `usage`, `rejection`
and `reset` within each phase. Rejection categories are hints, not verbatim
errors. `audio` captures server queue, model and synthesis times when available;
shared requests can refer to the same render. On shared DM playback, the
browser reports `headersMs`, `bufferMs`, time still waiting for audio (`waitMs`)
and time from the last clip ending to the next starting (`gapMs`). Filter
`betweenMessages:true` separately: that interval can include player decisions.
Browser events cannot measure speaker output. Pause and speed updates have no
new gap. The diagnostic file excludes names, prose, tool arguments and tokens.

For a read-only comparison, from the repository root:

```powershell
$files = @(Get-ChildItem data/diagnostics/play-*.jsonl | Sort-Object Name | Select-Object -ExpandProperty FullName)
node --import tsx apps/server/src/playthrough-metrics-cli.ts @files
```

Supply each day once, including adjacent days for turns crossing midnight.
The report joins events by campaign hash and turn ID, requires a `start`,
and groups by run and reporting version. Version 1 starts with the guided
backup and comparison changes. Older logs have a null version; unvalidated
turns may have no run. Count a turn rejected once even after multiple
failed proposals. Compare median and nearest-rank p95 validation times
for turns with and without logged requests. A missing finish or validation
is counted separately and contributes no artificial zero. Timeouts here
are playback timeouts. A truncated JSON line increments `malformed`.
Logs are best effort; compare similar samples and keep simulation logs
outside the live directory. See `playthrough-log.test.ts`.

If only later parts were prefetched and no `playback` arrived before
`timeout`, check for suspended browser audio after a refresh. `voice.ts`
buffers the first clip while waiting for a gesture. Select **Start narration**
on the DM passage. When the server releases a shared message, `TableView`
must cancel any unacknowledged queue for it, or the next click can start an
old story over a new roll. **Replay passage** on a public DM story entry
plays that entry locally without resubmitting a turn. See the suspended host
test in `live-character.spec.ts`.

### Guided split investigations

For a group inspection plus travel, `inspectionSplit` waits for both rolls
when two heroes choose the same guided Perception task. A different companion
observation must be explicitly allowed by the task. After the split, `sceneStudy`
rechecks the offer against the party's discoveries in that location.
`sceneInvestigation` uses the same validated outcomes for simultaneous guided
observations in a split scene. An inspection and an NPC reply can both yield
discoveries. Either group can establish a prerequisite before the turn.
Only a hero in the correct scene can perform the follow-up.

`story-shared-actions.ts` groups identical public observation choices with
the same planned check. Each waiting seat gets its own modifier and Inspiration
choice. `collectDecisionAnswer` saves each roll and removes that seat from the
prompt without changing the decision ID. Only the final roll resumes narration.
Keep individual outcomes even when a single paragraph cites several actions.
`recordedPassage` prints a shared finding once. For mixed study rolls it
keeps separate failure and success citations in the same paragraph. Use the
authored `sharedMiss` when a companion succeeds; older tasks without it can
combine unanimous observations but may require separate adjudication for
incompatible consequences.
Revalidate any rewritten paragraph before publication. Verified spoken facts
and information-bearing results use `recordCharacterKnowledge` to include
every player character. Playback settings have no effect on knowledge.
Keep the final modified total with the roll. Among successful observers
the highest total earns first credit; ties share it. When an old save lacks
totals, keep collective credit. Identical prepared appeals for passage can
also roll together. Only one concession opens the route.
See `shared-actions.test.ts` and `opening-round.integration.test.ts`.

For guided device menus `firstDeviceChoice` in `story-options.ts` marks
one shared move. The first eligible player to select a suggestion closes
that decision immediately. Wait and pass leave the choice to the others.
Revalidate the saved operation before accepting it. A late click with the
old decision ID cannot operate the next control. A device menu can still
include a note or conversation. Initial readings, checks and travel retain
separate responses before the party starts operating the device.

When three investigations leave only an exit, `informationRound` asks
about that destination. Repeating the previous question verbatim can cause
`repeatsAnsweredDecision` to reject an otherwise valid round. A duplicate
follow-up requires the whole audience to have witnessed the prerequisite
before this round. For a guided route regression, see
[Christmas rehearsals](christmas-rehearsal.md#offline-suggestion-routes).

For a united guided party, `guidedRetryMenu` can add an exact retry beside
withdrawal when the owner, location, audience and untouched request still
match. Reusing the action ID prevents duplicate unfinished requests.

An all-deferred generated fallback can otherwise trap guided players in a
loop. For a prepared opening with two groups, `sceneRecovery` can offer the
original owner an exact retry or withdrawal of an untouched request. On
startup, `resumeSceneRecovery` replaces only the unstarted generic fallback;
never replace answered, timed or restricted menus. Withdrawal preserves the
record and grants no finding. Unprepared requests may still require a model.
Run `node --import tsx --test test/opening-round.integration.test.ts` from
`apps/server` for both roll results, scene privacy, withdrawal and reunion.

`POST /api/table/story/restart` always refreshes a prepared adventure before
clearing progress, including requests from older clients. A missing catalog
ID for a marked adventure blocks the restart. Custom campaigns keep their
own plan. `prepared-adventure.ts` uses the stored catalog ID or recognizes legacy
plans from the authored setting, cast and route. A title alone is insufficient.
The refresh uses local content, retains the arrangement and compatible flavor,
and replaces the opening, menu, quest and plan together. Check the legacy
replay/import test in `table.integration.test.ts` and the latest-edition
browser test in `live-character.spec.ts`.

Restart also rebuilds every hero inside the same SQLite transaction.
`db.ts` stores the original base scores, loadout and build choices in
`characters.start_json` at creation. Ordinary sheet updates leave that
column alone. `campaign-archive.ts` exports it as the optional character
field `start`; player snapshots omit it. `restartCampaignCharacter` uses
the rules engine's creation path so a previous run's loot cannot unlock
an early action in the next one. Keep supply revisions increasing so a
stale inventory edit cannot overwrite the fresh kit.

Use the campaign's opening level even for late joiners, keeping only
training available at that level. Without a campaign level range use the
recorded creation level, defaulting to 1. Old characters lack the original
inputs: use the class defaults with their recorded lineage. Current scores
may already include advancement, and current inventory can include loot.
Never infer the starting build from either. Seats, identity, profile,
backstory and personal notes survive.

An older save may have three interrupted actions after a recorded check
while a fourth seat stayed put. `opening-recovery.ts` can reassemble an
untouched public opening at startup only if the saved roll, hero, check terms,
audience and recorded intentions agree. It validates the local proposal before
committing the missing outcomes and next prompt. It never rerolls.

`story-round.ts` can combine a recorded physical check and an independent
reading or public reply when `parallelObservations` explicitly names that
command. Each seat still needs its own receipt. Identical public questions
share one spoken answer. A second topic, dispatch, stale branch or missing
roll needs independent adjudication. Suggestions drop just-used leads.

At a local finale, `requiredBattle.warning` can present an authored warning
using the actual roster count. `solveCover` opts into the existing starting
zone half-cover rule. `rememberScene` records a benefit only on a final
advance matching the proof. Preview, bypass and incomplete audiences cannot
grant it to the table. Spending it at combat start survives save and reload.
For linked stations, `stationDependency` identifies a unique earlier producer.
An early pull leaves the selection unchanged and offers all three spring
keys only when every press would bind to that producer. See the casting
regression in `story-key-bank.test.ts`.

The optional branch `publicCoda` gives a checked side task a short callback
before the route's final sentence. `preparedEnding` requires a matching
branch result, a unique checked action, the full authored success or setback
and a shared audience. A branch flag on its own cannot expose an outcome.
The original route price and restrictions on automatic endings still apply.
See `prepared-adventure.test.ts` for partial audiences and both roll results.

For a large investigation round, `informationRound` first checks each seat
individually. It can then speak one finding for a group that used the same
public command. Distinct actors and action IDs are required; each gets a
receipt with the indices of that group. A second witness or an additional
operation needs separate adjudication. The eight-investigator regression
checks both the spoken paragraphs and the persisted evidence.

`objectiveCommand` accepts a control with a purpose when the first sentence
of its public explanation specifies that exact purpose after a recognized
command. For example, “Open the sluice to fill the irrigation channels.”
Changing the purpose, attaching conditions or adding another operation
doesn't authorize the control. The existing battle and proof gates still
apply. `preparedEnding` checks the current party for deaths among the public
witnesses; an earlier fall alone does not justify a memorial.

A victorious party can include a dead hero. An outstanding personal request
from that seat used to prevent closure forever because only standing heroes
could answer a withdrawal prompt. After a recorded climactic victory both
the server and simulator call `blockAfterDeath` to mark that hero's ordinary
unfinished work blocked. Preserve evidence, completed steps, pending rolls,
paid effects, disputed actions and escort decisions. Never mark it successful
or withdrawn. See the victory regression in `story-state.test.ts`.
An unconscious hero may recover, so leave ordinary requests open. The
exception is a deferred single commitment to a mechanism the entire party
witnessed being bypassed at its exact price. That choice is no longer
available even after healing. Preserve the cost and block the stale move;
see the downed hero test in `story-key-bank.test.ts`.

For “Hand the ripe apples you have to Mara”, two heroes can each
contribute a share. `gatheredShares` requires a separate successful,
witnessed gathering as each giver's latest work at this location.
`requestedServing` checks the local recipient. `trackActions` records
one combined handoff with no inferred quantity or change of ownership.
Keep missing evidence, disputed custody and a unique object out of
this path. See the harvest regression in `story-state.test.ts`.

`checkStoryUpdate` checks the full narration even for an unresolved
handoff. For a distant fixture, require an explicit immobility rule in
the site's discovery, a unique listed object and witnessed evidence at
that site. One person's failed attempt to lift it cannot establish that
rule. This narrow safeguard covers direct possession and placement
claims; it cannot identify every paraphrase or indirect inspection.
See the fixed anvil regression in `story-state.test.ts`.

For older plans `arrivalDescription` masks a standalone sentence
identifying the final opponents behind a closed barrier at the final
device. Use it in live travel, simulation and room surveys. Keep the
authored plan intact for the actual reveal and battle warning. See the
mill door case in `prepared-adventure.test.ts`.

`combatChallenge` scores protection from each hero's hit points at victory.
Healing a fallen hero before the last blow can earn it. `challengeAtVictory`
corrects older claims about standing throughout combat for the narrator
and the receipt, including the team bonus, without rewriting a saved plan.
See the secondary combat objective test in `story-state.test.ts`.

### Timed rescues

An optional `prep.mission` on a prepared finale supplies a public goal,
three possible Use Object actions and three private ending passages.
Keep the last three out of the encounter layout, tool announcements and
player state. `battleWarning` gives the actual opponent count and the
visible danger. Explain what needs saving in the scene. Leave deadlines,
task counts and scoring rules to `EncounterLayoutPanel` at initiative.
Never append `missionBrief` to the DM's warning or combat opening.
`story-report.ts` also accepts older journals that spoke the brief.
For new flexible plans, `mission.rosterLevel` selects the prepared
opposition's level table. Party size, difficulty and the actual starting
position determine the saved clock within that table. Older missions
without this field use their existing deadlines. The guard rail from
a solved final puzzle grants half cover and one extra round;
paying the bypass price forfeits both.

`missionField` checks a second policy against the chosen opponents and
current heroes after roster review. Offer tasks only at six or more seats,
all level 3 or higher and conscious, when diverting actions passes the
win, death, unresolved and severe-fight limits. Smaller or less resilient
groups can still protect the goal by winning quickly. A two-hero party
can lose half its round to a single rescue action.

`battle-mission.ts` owns the clock, progress and grade. Victory on time
or finishing all tasks on time earns a full rescue. Victory one round
late or any timely task earns a partial rescue if the full rescue was
missed. A later victory without tasks loses the rescue. Defeat, retreat
and host termination cannot mint a victory receipt. Neither final choice
is locked out by a missed rescue. This clock is independent of the
round-four team bonus and of heroes' health at victory.

`encounterTask` enforces proximity and expiry on the server. Persist the
task's round and actor and remap that actor on import. `combatMission`
checks the authored goal and action names. `preparedEnding` requires the
same area, a unique matching grade and witnesses for the whole audience.
Only a witnessed task with a matching hero can receive individual credit.
Keep tests in `battle-mission.test.ts`, `one-off-framework.test.ts`,
`table.integration.test.ts` and the ferry case in `live-character.spec.ts`.

If the narrator cites just the first sentence of a checked action followed
by an inspection, `expandEvidence` can recover the unique complete actor
paragraph. It must pass the usual validation. If the response ends with
an explicitly unresolved second inspection, `interruptedExchange` can keep
the complete first result and ask the other owner to continue or withdraw.
Neither a successful die alone nor an unspoken second step suffices.
For checked actions followed by an inspection, the narrator should show
what the same hero can still examine after a setback, or explain why
access was lost. Automatic recovery of a successful catch requires the
next sentence to connect that hero and the inspected object. An unrelated
finding or another person's inspection cannot stand in for it.

For “catch and inspect a rolling bottle for clues”, the ordering check
also accepts an immediate detail about its surface and an explicit lack
of clues following the named catch. `caughtObjectFinding` only relaxes
the repeated verb requirement. The ordinary inspection evidence and roll
checks still apply. An adjective alone does not answer the search.

An opening area can opt into `movingItems` for a supply of separate,
freely openable objects. `movingItemRound` handles the first physical
round. `openingQuestionsOnly` also permits preceding resolved public
questions in the same location with the same audience and no intervening
physical changes. A player can follow the group, inspect it, or catch
one object with an optional inspection or opening. Request a separate
Sleight of Hand check per catcher.
Only an actual successful opening reveals the contents. A missed object
slips out of reach. Keep the group rescue and its later payoff separate.
With `portable: true`, `applyRoundEffects` records a separate story object
per successful catcher. This requires the matching roll and the exact
`caughtItemQuote` for that action. It establishes possession without
assigning ownership or changing combat inventory. Existing plans without
the flag keep their previous behavior. A handoff to a waiting reader
transfers the same object ID. The recipient still chooses whether to open
it. The parcel and bottle regression checks persistence across a JSON
round trip and a change of location, both seat outcomes, and consent.
Other earlier actions, particular contested objects, other operations and
unsupported checks need normal adjudication. The prepared adventure
regression covers every pair of die outcomes with parcels and bottles.
`moving-items.ts` binds the full target and distinguishes following a
trail back to its source from watching where it goes. A listed topic
can qualify a search; the finding still comes from the item, and a
purpose cannot add a new operation, a condition or another person's help.
`sceneBlueprint` omits the opening supply. For a relevant opening
request `turnBrief` supplies its visible motion and destination, and
only supplies the interior description for an explicit opening request.
Asking whether a closed object has unusual contents reveals the exterior
and the limit on visibility. See the opening brief regression.
For a later opening, `turnBrief` supplies the interior to the narrator
only for a matching witnessed label in the original area or a verified
holder with a witnessed catch. `laterOpening` grants no access or new roll.
Following by sight is observation within the room. Two catches explicitly
targeting the nearest object cannot assume two distinct objects. After a
rejected opening, `turnBrief` can retain evidence for the same audience
when every earlier request has the exact `unansweredQuote` and no check,
completed step or changed world state. This does not automatically
resolve the earlier requests or renew the local catch opportunity.
For an earlier deferred grab, `trackActions` can link a later checked catch
by the same hero when its evidence explicitly beats the authored hazard.
Require the same nearest group, scene, witnesses and control state. A
different deadline or a second unfinished operation stays open.

Public inspection commands may identify visible contents and a nearby
landmark. `pairedObservations` merges these readings only when both bind
to the same unconditional arrival observation. Keep each reader's receipt
and say the finding once. See the basket and sack tests in
`prepared-adventure.test.ts`.

For a loose public notice, `steadyToRead` allows two simultaneous readers.
At least one must ask to grab and read that notice. Name only those who
asked to steady it as handlers. `above` lists valid landmark descriptions.
`informationRound` checks the authored hazard, access and custody before
issuing the joint receipt. The validator regenerates that receipt; changed
narration, taking the notice away or another hazard require adjudication.
The steadying action is optional. A plain reading follows the observation's
own prerequisites.

Keep a speaker's `conversation.knows` consistent with their public replies.
For “show Mai the copper seal and ask why the stamp is missing,”
`followThrough` and `completedIntent` use the same two verbs in order,
the same recipient replying, and the actual actor or pair of actors.
An uncertain reply still completes the conversation. Showing an object
does not give it away. See the copper seal test in `story-state.test.ts`.
For direct custom questions, `publicAnswers` gives the narrator the
unconditional account and the relevant action indices, including questions
beside another hero's inspection. It grants no automatic delivery. A
different speaker, absent contact or gated account cannot supply this
context. Physical receipts following a completed quotation must still
stand on their own outside the quotation. Exercise both seat orders in
the checked parcel and public lead regression.
Opening witnesses use the same brief rule only before leaving the opening
area. Asking a witness to intervene is separate from asking what they know.
`immediateHelp` opts a local moving-object branch into an immediate attempt
by its named NPC. One or two exact requests can share the same attempt.
An optional `warning` can run alongside the attempt. Keep the warning
separate from the negotiation receipt and test both submission orders.
`branchEffects` records negotiation once, never a successful player check.
See the parcel and bottle cases in `prepared-adventure.test.ts`.

After a climactic victory, a successful Medicine roll can still leave a
patient dying if the request did not identify them. `firstAidPatient`
binds direct requests such as “Stabilize Ada with first aid” to a unique
present ally. `stabilizationTarget` requires a dying patient before the
roll. The server and simulator apply `recordedStabilization` for a successful
DC 10 Medicine check. `localProposal` checks the resulting life status
before narrating first aid after a finale. Stable heroes stay at zero hit
points. Giving first aid moves no possessions; giving a first aid kit
requires a transfer. See `chatgpt.integration.test.ts` for roll staging
and `prepared-adventure.test.ts` for both outcomes.
`aidRequest` also recognizes immediate treatment, pressure on a named
hero's wounds and first aid with an explicit stabilization purpose. Choosing
an option alongside treatment can express a preference; the actual control
still needs its own action. `storyAdjudication` rejects explicit recovery
claims that contradict a dying character sheet and vice versa. After a
failed roll, the next prompt must allow another attempt. A successful
diagnosis alone does not treat the patient. The prepared coda acknowledges
stable heroes who still need care.
`operationCheck` guards both live and simulated first aid before a roll:
if the check proposes stabilization without a uniquely bound dying ally,
ask for a direct command. A diagnosis remains possible separately.
“Stabilize Mira and give first aid” describes a single treatment. A request
to involve helpers still needs their participation. `travelParty` blocks
one-off travel that would advance minutes with a dying passenger, since
the travel clock cannot resolve intervening death saves. Stabilize or heal
the patient first; stable passengers still need explicit carrying consent.
Zero-minute moves remain possible. See the whole-party travel regression
in `story-state.test.ts`.

First-person and third-person declarations use the submitting character's
ID and player ID. “Dax administers first aid to Ben” binds only for Dax.
An unknown single name in a direct rescue attempt can be blocked with a
fresh choice of present patients. No roll or item transfer follows from a
missing target. See `chatgpt.integration.test.ts` and the post-victory
first-aid test in `prepared-adventure.test.ts`.

A player may append “and call for Mira to stabilize Jo” to a direct
ending operation. `preparedSequence` cites both the operation and the
call. `validRescueCall` requires a distinct standing helper and a dying
patient in the scene. The call never accepts on Mira's behalf, rolls for
her or stabilizes Jo. Preserve the earned route proof while the table
decides how to respond. `preparedEnding` waits for rescue to be resolved.

In `movingItemRound`, when one player catches a single item while another
tries to catch and inspect the group, resolve the individual item first
in narration. Match rolls by player, regardless of arrival order. Only the
authored group check decides the fate of the remaining supply. Only an
individual success can grant possession. The plural catch test in
`prepared-adventure.test.ts` checks both seat orders and all four outcomes.

“Examine the mill wheel and watch what happens to the leaves” requires a
matching authored watch command on one unconditional public inspection.
`visibleObservation` accepts “inspect” and “examine” interchangeably here.
A static description alone cannot establish motion. Existing saves without
that command retain their original observations. See the two-witness
regression in `prepared-adventure.test.ts`.

For `immediateHelp`, a deadline such as “before they reach the mill”
must match both the moving supply and an exact branch command. Author
the NPC's negotiation result as one complete sentence. `witnessedResult`
matches individual sentences; a two-sentence result can sound right but
fail to persist. The opening witness test checks both the branch and
the saved world fact. An NPC stopping the supply grants no individual
custody or player check success.

`jointCleanup` can resolve two complete “brush … and plug …” requests
together when both match authored commands, the debris and repair agree,
and the surface names identify the same channel. A request assigning the
repair to another hero does not authorize that hero's part. Check both
world facts and both action records in the compatible cleanup test.

For moving supplies, a local pursuit with “inspect them” can reveal the
authored destination and exterior beside a failed catch. It establishes
neither possession nor an opened object. When two investigators ask for
a clue and a destination plus cause, keep the full motion evidence with
the route question. The distinct moving objects test checks both seat
orders. `helpCommand` preserves the named helper and deadline when
matching “stop the sliding …” to a prepared intervention.

An independent observer can inspect the supply while a group catch is
rolled. Keep motion evidence with the observer and avoid repeating the
exterior description when the catcher already inspected it. On a miss,
the observer can still see the exterior. A public notice at the destination
requires a matching authored arrival, readable notice and local landmark.
See the plural catch and destination notice tests in `prepared-adventure.test.ts`.

`visibleObservation` in `story-director.ts` binds a hands-off look or a
room-qualified reading only to a unique unconditional arrival observation
with a matching command. Secondary discoveries use the same subject lookup
as the proposal. Test both seat orders and check the saved facts; a valid
paragraph alone does not establish that both leads survived.

An objective can name a public `resource` consumed by its operation.
`objectiveCommand` accepts “Open the sluice to spend the stored water”
only when the command and resource match the same route. The resource
alone never selects a route, creates inventory or supplies ending proof.
See the offered-purpose test in `prepared-adventure.test.ts`.

`groupInspection` binds a plural catch followed by inspection to an
existing group challenge. `inspectedGroupResult` requires the corresponding
challenge ID and consequence. An individual catch or an unrelated roll
cannot trigger the group branch. A group rescue grants no individual
custody. Test both outcomes with the parcels and bottles regression.

`jointCleanup` is an optional two-person task for sealing a container
and clearing debris. Author equivalent commands in the same order, with
materials already present and free to use. Optionally set `clearFirst`
for a shared clearing followed by just one hero sealing the container.
The longer request identifies that hero in either seat order.
`story-local.ts` requires two
fresh matching requests and no competing check, danger or change to the
objects. It records separate witnessed `world` facts for the container
and the channel. Reusing the container as a plug for the channel is a
different plan. Never credit it as both operations. See the shop and mill
cases in `prepared-adventure.test.ts`.
An inspection of both objects can explain how to clean up without changing
either object. `publicInspection` requires a matching combined command and
two independently visible subjects. A change to either subject invalidates
the combined observation. See the crate and drain regression.

For a three-way socket board with two written clues, leave the elimination
to the players. `story-memory.ts` checks narration and prompts for explicit
elimination of a pair. This catches common formulations, not every paraphrase.

An inspection of an object and a detail at its edge can use one finding
when the authored command and both subject aliases match at the same site.
See the marble basin regression in `prepared-adventure.test.ts`.

For a single socket board, `stationRequest` accepts a possessive handle
name matching the device in its authored break command. “Firmly” changes
no setting. A restated position must still match the saved peg. Keep
`requestsControl` in sync: otherwise a generic resolved receipt can say
the stair opened while the stored board still awaits a pull. The socket
tests require the physical move on both prepared adventures.

On a fresh puzzle, `story-local.ts` can resolve simultaneous readings of
all the freely available written sources. It records the spoken clues
together, keeps a separate receipt for each reader and can include one
independent public arrival reading. A missing source, blocked station or
additional operation needs normal adjudication. Reading never selects or
commits a setting. The shared puzzle reading test exercises 2, 3 and 8 seats.

When a replay fails, describe the missing capability without proper names,
locations or quoted commands. For example, “a group can travel with a
guide after a witnessed preparation and explicit agreement” applies to
evacuees on a vessel, pilgrims walking a pass and researchers leaving a
station. A particular ferrymaster, a fixed list of vehicles or a required
sentence about boarding would make that rule depend on one adventure.

Use this review checklist for changes to the DM, generator and simulator:

1. **Identify the invariant.** Which actor, object, evidence, permission
   or state transition matters? Which module owns it? Keep scenario facts
   in authored data. Never branch on a fixture ID, title, NPC name or seed.
2. **Separate interpretation from authority.** The DM can interpret free
   text and propose a narrower action. The server validates the operation,
   its audience and the current world. A paraphrase, a successful roll or
   an offered option cannot by itself establish an unrelated world change.
3. **Reuse the operation.** A menu selection and a custom request reaching
   the same action should have the same prerequisites and consequences.
   Explicit server commands may have a stable syntax. Avoid requiring the
   narrator or a player to reproduce a particular sentence. Keep legacy
   text recognition isolated and conservative.
4. **Try to disprove the fix.** Keep the original failure as a test. Change
   the situation, vocabulary and participants in a second test. Include
   a near miss, such as missing consent, an unavailable actor, a different
   destination or a private witness. Check save/load and archive import
   when adding persistent facts. Never teach the evaluator to overlook
   a failure or change a historical grade.
5. **Record limits.** If only one scenario works, leave the case open and
   document the unsupported capability. Avoid solving it with a growing
   list of special phrases or a hidden exception in a prompt.

### Selected options and free text

`story-options.ts` compiles eligible one-off choices against the shared
scene. A passage binds a guarded edge, a device binds a station, moves
and control snapshot, and an invitation binds a guide, destination and
optional group preparation. These fields stay on the server. Revalidate
them when the player selects an index and when adjudicating the round.
Stale choices must never silently switch targets. Older saves and
unrecognized choices use the ordinary adjudication path.

`story-ruling.ts` lets the DM use `explain_limit` on an impossible solo
custom attempt. The response identifies the obstacle and offers the owner
a new choice. No roll, permission or cost follows from the proposal.
Feasibility is still a judgment by the DM. See “an impossible demand” in
`story-key-bank.test.ts`.

A check reason can omit the destination named in a player's appeal.
`passageCheckId` must pass the candidate exit to the same `appeal` check
used at resolution, or a successful roll can leave the exit blocked.
Likewise, `stationRequest` resolves a numbered device before pricing a
bypass or applying a move. Allow a collective label from the room
description and keep the full route order even after one device is solved.
See the access and numbered instrument cases in `story-key-bank.test.ts`.

`selectedTerms` binds the visible option index and check together. Live
custom submissions never inherit a menu check, even with identical text.
Simulated selections require a unique visible match. The optional index in
`SkillCheckRound` survives roll continuations; old saves can omit it.
`localProposal` may request an offered check directly. Each hero still
needs a separate result. See “option terms belong to the visible index”
in `story-replay.test.ts` for duplicate labels and mixed rolls.

`attemptLimits` in `prompt.ts` applies to both paths. Judge feasibility
from the situation. For example, flattery might earn a hearing with a
hostile ruler. If the hero demands the crown, explain the obstacle and
offer the hearing before rolling. This is DM guidance; authoritative
checks for travel, puzzle changes and ending evidence still apply.

### Companion consent

`story-transport.ts` validates `story.groupTravel` for a single witnessed
preparation. A prior shared local action must establish the group and any
vehicle. The guide must be present and the adjacent destination previously
visited by the party. `journeyOptions` keeps invitations for the guide
alone separate from invitations including a prepared group. Only the
confirmed preparation ID can move that group in `witnessTravel`. The
server records the arrival across reloads and remaps witnesses on import.

If the DM omits `groupTravel`, `saveGroup` can recover a witnessed
boarding when a named guide's vehicle identifies one adjacent two-way
route. Both the request and the outcome must identify the boarding.
The same evidence checks apply. `recoverAfterRound` offers the group
invitation when the road is clear. A completed boarding grants neither
consent nor arrival.

For a released companion outside the NPC roster, `trackActions` can
bind `nextEscort` to the original release, the current location version
and one known adjacent destination. An explicit readiness result can
leave the journey partial. `witnessTravel` rechecks the evidence and
audience on actual party travel and records the new location. Another
action outcome or departure expires the agreement. Each further leg
needs fresh assent. Ambiguous descriptions and old saves missing the
location evidence require clarification. See the boarding, basket and
pack mule regressions in `story-state.test.ts`.

`story-operations.ts` separates common route phrases from the carried
object so a route cannot bypass custody. A blocked carrier's latest
finished request can support a handoff when the evidence identifies
the current holder as the obstacle. The carrier still chooses the next
action. For shared menus `story-adjudication.ts` removes an immediately
repeated resolved inspection when another option remains. This leaves
explicit retries, targeted questions, checks and custom input available.
See “a completed inspection” in `story-replay.test.ts`.

This does not model vehicle capacity, individual group members, offscreen
travel or automatic rescue credit. Group and vehicle labels must still
match prior evidence, so paraphrases can miss a preparation. See both
“a prepared group” tests in `story-state.test.ts` for travel on foot and
by vessel, missing shared evidence, stale preparation and reload.

For a shared solo request, `story-local.ts` builds an optional
`accompaniment` proposal. `journeyOffer` binds the actor, NPC and adjacent
destination before the model decides. “Ask Mara to cross with us” needs
one adjacent destination; a blocked second exit still makes this ambiguous.
`sharedCrossing` treats a meeting at the far end as a purpose only. It
cannot establish another person's arrival or authorize a second action
such as boarding passengers.
The DM can decline, request a necessary check, or call `agree_to_accompany`
with no arguments. The server supplies the agreed sentence and ordinary
`ask_player` decision. This tool neither moves anyone nor lets a model
select a different passenger. The existing action's `nextJourney` survives
reload. `pendingJourney` rechecks the receipt, witnesses and physical
presence before `witnessTravel` consumes it on the next whole-party leg.
Older witnessed acceptances still use the original dialogue checks.

When the wording is unfamiliar, `journeyOptions` lists companions known
to all seats and reachable adjacent places they have visited together.
The DM can call `propose_journey` with an option index. The server checks
the leg again and records `proposedJourney` on the deferred action. Only
the owner's exact invitation with the same witnesses can resume that
record. A proposal, a bare “yes” or travel alone cannot establish consent.
The confirmation goes through ordinary invitation and consent checks.

If the DM reports consent but the party arrives alone, inspect the accepted
outcome, `nextJourney`, and the next leg separately. See `consent tool` in
`chatgpt.integration.test.ts` and `a companion is bound` in `story-state.test.ts`.
Permission to travel past guards is separate: `story-passage.ts` binds a
successful persuasion check to its speaker and guarded edge. A purpose such
as “so you can check on the miners” grants no credit for helping them.

## Encounter progression

Check the protected operation even when an action confirms an earlier
choice. “Proceed with opening the relief channel” can otherwise bypass the
exact command check and leave an unearned world fact after defeat.
`resemblesObjective` can defer such requests but cannot authorize a result.
See `a restated finale operation` in `story-replay.test.ts`. For a full
key press, `story-puzzles.ts` can match a shortened product name from the
spoken purpose. The requested position still controls success or lockout;
test all three positions in `story-key-bank.test.ts`.

`storyProgression` derives the next step from existing save data. Recompute
it after travel, passage, a completed puzzle, preparation or victory. The
current area matters: a patrol that was never summoned can remain behind
when the party takes a different route. A puzzle's area can also differ
from the encounter it activates.

Use `finaleHere` to decide whether to present the opposition. During
`preparation` the party can see the threat but `climaxBlock` still prevents
initiative. The live adapter can include a validated same-turn puzzle result
when identifying a summoned encounter. The finale uses committed results.
Keep movement checks in `story-route.ts`: a pending encounter by itself
doesn't close an exit. Victory still needs independent combat evidence.

See `progression distinguishes` in `story-key-bank.test.ts` and the
[replay diagnostics](one-off-evaluation.md#diagnose-a-stalled-encounter).

## Order matters

1. Call `submitStoryRound` once for new input. Match retries against the
   existing action records before registering any seat. A roll continuation
   or replay already has IDs; never submit it again.
   Build `storyAdjudication` from the state before narration. Use the same
   state for simultaneous actions. After a roll, rebuild from the recorded
   result. An unsaved proposal cannot supply evidence for another action.
2. `prepare()` can return a local physical move for one eligible action.
   Resolve a device name across the room before considering its setting.
   Two devices with the same short name still need clarification when only
   one is ready. A missing prepared move grants no permission to narrate success.
   `stationRequest` also accepts a direct answer to the spoken preview menu,
   such as “Preview the left socket with the peg.” It requires a unique local
   board with a free reset and an authored reversible move. The handle still
   needs a separate commitment. Check all three sides and the duplicate-board
   case in `story-key-bank.test.ts`. A valid preview can record `progress`;
   verify `commitsChoice` and the saved outcome before treating it as a solve.
3. `storyAdjudication().decision` binds the prepared result to the spoken
   response, merges receipts by action index, checks the proposal and pending
   rolls, then validates the options each recipient can see. `missing`
   reports uncovered submissions separately so the host can retain completed
   work during recovery. Replay assesses exactly what was logged and never
   inserts a missing result.
4. Apply `applyRoundEffects` once to the working narrative. A pending check,
   combat interruption or incomplete turn can retain receipts. Only a complete
   round can grant passage or advance a branch. Passage uses the obstacles
   settled before the action; preparation uses the resulting mechanism state.
   When initiative begins, `confrontationActions` in `story-effects.ts`
   matches the exact confrontation command to the actual climactic battle,
   location and participating hero. Resolve that submission before recording
   interruptions. Otherwise a victorious hero can be asked to withdraw the
   request to face a defeated foe. Preserve unrelated and compound requests.
   See “starting the requested fight” in `one-off-framework.test.ts`.
5. `recoverAfterRound` reads the resulting ledger. It can return an unfinished
   task to its owner, preserving targeted, timed and checked questions.
   A puzzle setting in the task uses an opaque withdrawal reference so the
   prompt can't suggest a position. Evaluate the ending before publishing.
   The live adapter also handles host commands, scene handoffs, combat events
   and closing narration. These remain separate from the replay harness.

## Carrying progress into the next choice

Two heroes can report the same warning and request access in different
words. `warningAppeal` in `story-passage.ts` identifies the defenders and
barrier for the check and the grant. `recordPassage` verifies the acting
seat, roll, audience, exit and successful citation. A worker hearing the
warning alone gives no permission. Recheck `travelObstacle` after committing
the round. See `a shared warning` in `story-key-bank.test.ts`.

When one appeal succeeds and another fails, `passageDecision` checks each
roll against its own action ID. It keeps the original action indices and
speaks the grant last. Only the successful speaker can supply the passage
receipt. For other Persuasion successes, cite the sentence establishing the
concession separately from any refusal on a different matter. See the
simultaneous appeals and persuasion retry tests in `story-key-bank.test.ts`.

“Tell the workers we will inspect the pump before starting it; ask for
passage” is one appeal. `inspectionAppeal` keeps the future precaution
inside the speech. Require the prepared defenders, destination, Persuasion
reason and DC when binding the roll. `passageReceipt` checks the same
speaker's actual grant before `recordPassage` opens the exit. No inspection,
payment or attack is resolved by the appeal. An unrelated roll and a spoken
invitation alone leave the guard in place. Test the mixed rolls in
`story-key-bank.test.ts` and check travel after the turn commits.

Two players can also acknowledge a danger when asking for the same exit.
`preparedRequest` checks any named destination against the exit and a
qualified role such as “canal workers” against the encounter setup.
`localProposal` requests each speaker's prepared roll in turn. Acknowledging
a risk does not establish a bargain, payment or attempted rescue.

`nonPossessive` in `story-operations.ts` distinguishes preserving a
condition (“keeps the mud undisturbed”) from taking custody (“keeps the
ring”). Check later verbs independently. `story-state.test.ts` covers a
successful inspection followed by an unauthorized collection.

For a battle with an authored `coverAt` check, `battleApproach` uses the
matching unspent benefit and its witnesses when describing sheltered access.
A solved device alone cannot establish that a separate precaution was taken.
Named puzzle outcomes still describe their own physical changes.
The private confrontation brief carries `startingCover.party` for a
prepared cover opportunity. Use the same `availableCover` record as
combat setup. A successful preparation protects the group's starting
zone; it does not travel with an individual hero.

When an action citation ends with a question, the answer can survive in
the scene's recent narration. `endingAccounts` in `turn-brief.ts` passes
up to six distinct, witnessed replies to both closing paths so that the
ending can acknowledge an exchange even when it never became a promise.
Keep attribution and distinguish spoken plans from completed deeds.
`story-endurance.test.ts` covers a farewell, an acceptance and two replies
that must remain private.

In a room with a spring-key station and a socket board, “Examine the controls”
can establish the two devices without selecting one. The named inspections
then use the ordinary single-device validation. `chatgpt.integration.test.ts`
checks that the survey gives away no position and that each follow-up records
the correct clue. For musical devices, `story-puzzles.ts` treats “high-note
bell” and “high bell” alike while preserving the difference between a test
and a commitment.

Keep the physical context when combining an inspection and a preview.
`stationRequest` checks board uniqueness before `inspectionPreview` binds
the selected socket. The receipt needs both the inspection and the placement;
otherwise a later handle pull has no saved setting. `turnBrief` lists local
written sources and `checkStoryUpdate` checks a direct reading against the
station receiving the clue. A logbook at another station cannot stand in for
the local letter. See the combined preview and logbook cases in
`story-key-bank.test.ts`.

`socketDecision` in `story-puzzles.ts` uses the public goal and the actual
peg position. Both a test and a successful placement can leave a peg in
place. After a comparison or reset, offer direct placements in physical
order. When seated, offer the handle and the other positions. Players can
still lift the peg separately, request a hint or review a clue. Withdrawing
an unresolved request leaves the device unchanged. `story-local.ts` may
resume its prompt only when the setting is shared with the entire audience.

“Preview the sail socket on the right” identifies the right position even
if the sailor's theory is wrong. Require a known label, a unique board
and a reversible move. Describe the preview and ask whether to move or
commit without suggesting that the chosen side serves the target circuit.
For pitch puzzles “ring the bell for the high note” uses the same committed
move as “ring the high bell”, including any lockout. A conditional request
still needs clarification. See `story-key-bank.test.ts`.
After a test note, `dm.ts` checks `puzzleLead` before offering comparison.
With only a score in shared memory, offer the unread diary. Otherwise a
request to compare can remain unfinished all the way to the ending.
`chatgpt.integration.test.ts` exercises this through the local music turn.

Giving two local people space to talk resolves the submitting heroes'
choice to step back. It earns no dialogue, agreement, farewell or travel.
`localProposal` checks each contact separately and leaves absent people
and compound actions for adjudication. The two-miner regression is in
`story-key-bank.test.ts`.

`preparedEnding` can recall one completed favor before the chosen
route's later routine. Require a shared, resolved help action by the
recorded hero with the same public evidence as the favor. Recall only
the completed help; a thank-you establishes no repayment. Ambiguity,
private witnesses or a future obligation still require live narration.
See the net-mending case in `story-state.test.ts`. This preserves the
chosen ending when an unrelated act of kindness occurred earlier.

A paid bypass may repeat the entire normal result (“The hatch opens to
the dock and the spare line snaps”). `checkStoryUpdate` excludes one
exact recorded payment from the same device's ordinary move detection.
An extra opening claim, a different station or an unaccepted cost still
requires its own proof. See the paid backup regression in
`story-key-bank.test.ts`.

Compact scene packets omit side stories and detour guidance. An inspection
can therefore miss a visible detail mentioned only in a hook. `turnBrief`
retrieves relevant local notes as private `inspectionContext`, separate
from unconditional findings. Keep timing clauses intact and apply current
state before describing anything. This lookup does not grant a discovery.
See the folded flag and whistle cases in `story-endurance.test.ts`.

`confrontationMenu` keeps an authored battle warning when its inspection
label is missing from the local commands but another unconditional read
or inspection passes `preparedObservation`. Both live turns and the
simulation use this check. Throwing away the whole warning previously
let a replacement narration award unearned cover. See the tower notice
test in `prepared-adventure.test.ts` for gated and collection exclusions.

An opening repeated in the next sentence can look like a second unpaid
operation. `battleWarning` drops a standalone opening sentence when the
final advance and every backup already report it. Keep the full move
receipt and the roster warning. The shared shutter test in
`story-key-bank.test.ts` verifies that an extra opening still fails
adjudication and an unrelated gate remains in the warning.

`readingFollowUps` supplies private narrator context for a named local
speaker asked about the text of a sign or label. A resolved reading and
its words must already have been narrated. The narrator still
checks the authored prerequisite; this grants no dialogue or progress.
See the harbor pilot case in `story-endurance.test.ts`.

On a guarded approach, `roundBrief` distinguishes a bound passage check
from success on another social task. `turnBrief` supplies the separate
request when a negotiation leaves access unresolved. A stated purpose
such as finding a valve beyond a gate earns no search result. The canal
workers test in `story-key-bank.test.ts` keeps payments, conditions and
other destinations outside that shortcut.

After a battle, `victoryDecision` gives a standing player first say when
their unfinished public step names one of two options spending the same
resource. Both options remain available. The prompt commits neither and
does not close the earlier request. Private work, multiple claimants and
incapacitated authors leave the shared choice intact. See the final
charge test in `story-state.test.ts`.

An NPC with an unseen scheduled development is reserved by `companionLeg`.
In a Twelve Nights trial, an offstage event described a walk and a later
conversation, but neither was recorded during travel. Keep optional
companions free of scheduled duties. An invitation to walk to a uniquely
named landing can establish consent for one adjacent leg; the social
purpose is still pending. The companion test in `story-state.test.ts`
covers ambiguous destinations and reserved speakers.

`trailInspection` in `story-benefits.ts` binds a Survival command with
the same terrain as its authored check reason. Without that binding a
failed roll could erase an established direction. The ferry tracks test
in `story-state.test.ts` checks that the full setback survives and a
different surface or a second action cannot inherit the result.

In `turn-brief.ts`, `publicPayoff` can include the selected public
aftermath after a witnessed victory even when an unrelated promise
requires live narration. Keep the exchange and changed routine separate
from any outstanding obligation. `liveRouteImage` withholds the image
after paid routes, transport or a conflicting relationship. See the
ferry and roof promise in `story-endurance.test.ts`.

`openingGreeting` in `story-local.ts` resolves identical first greetings
with one shared public introduction. The speaker must be unique and
identified by a witnessed role or a description repeated in the finding
or the same introduction's subjects. For example, “her cap” suffices if
the opening and the introduction's labels both specify “green cap”.
For “green-capped figure”, the opening must use that description and
the introduction must independently identify the green cap.
`localProposal` grounds a generic follow-up question in the visible role
before `ask_player` checks it. Keep the original suggestions.
The river pilot test in `story-key-bank.test.ts` checks limited audiences,
ambiguous speakers, conditional accounts and extra actions.

At a guarded exit, `obstacleDecision` can offer a separate Persuasion
attempt after two public conversations with the defenders. Asking for
information earns no passage. The canal test in `story-key-bank.test.ts`
also checks that a private conversation cannot trigger this offer.

A three-hour trial lost fourteen turns to repeated travel attempts after
a successful general Persuasion roll was narrated as permission to pass.
`accessAppeal` treats “let the party pass and help repair the canal lock”
as a request for entry only. `story-adjudication.ts` rejects direct
spoken permission following an unrelated social success on that guarded
route. Permission still needs the specific passage roll and receipt.
`purposeAppeal` also handles a stated preparation goal or an intention
to avoid frightening others. It does not establish anyone's reaction.
“Let us pass carefully” requests entry without guaranteeing safety.
“Let us pass to the lock so we can help repair the wheel” requires the
named exit and grants no repair, payment or second action.
The canal test checks both simultaneous requests and added conditions.

`guardedMenu` in `story-options.ts` gives a checked appeal alongside
confrontation and withdrawal at an active prepared exit. The local
device handoff and simulation warning use the same menu. Recheck the
exit when compiling the selected action. A closed puzzle, defeated
defenders or a different location must not offer this concession.

For saved socket selectors, `story-puzzles.ts` binds “put the peg in
the middle socket” to “select the middle socket” only with a single
loose peg, three matching controls, a separate handle and an available
lift at both steps. An explicit pull uses the response for that setting.
The saved-selector test in `story-key-bank.test.ts` checks the cost and
saved position on all three paths. In new preparation, `repairEvidence`
keeps compiled socket and key controls intact during clue revisions.

`preservesPassengers` treats “across the ridge” in “lead us across the
ridge to inspect the beacon” as route information. Keep additional
travelers before that phrase in the proposed group. A clarification
still records no consent or departure. See the crossing example in
`story-state.test.ts` and the historical replay comparison.

When the narrator omits `groupTravel` after a request to guide a group,
`waitingGroup` can recover preparation from an explicit statement that
the named passengers wait at the current site ready to travel. It still
requires `groupEvidence`, including an earlier public sighting. A guide's
quoted offer is insufficient. The Summit Refuge case exercises this
boundary. The prepared invitation and the journey remain separate turns.

In `checkStoryUpdate`, a seated hero and an absent NPC may share a
given name. For a resolved question, match the hero, action and recipient
before excluding the hero's opening attribution from the NPC presence
check. Keep checking replies and full names. See the two Maras in
`story-state.test.ts`.

For simultaneous inspections, cite each hero's own ordered verbs in
one paragraph. The correction identifies the action and missing step.
`roundBrief` also flags mixed rolls on identical requests: if one hero
steadies a cart while another loses their grip, preserve both results
and describe one final state for the cart. This advice awards no check.

`inspectionResult` accepts an immediate part description such as
“Ada examines the left wheel. Its rim has a dent.” The first sentence
must isolate that target. With two objects in view, name the owner of
the finding explicitly. See the wheel cases in `story-state.test.ts`.

After an earlier combat victory, `clearedGuard` checks the local route
and any remaining barriers before identifying an open exit. The private
turn brief retires the alternative negotiation. A conditional aftermath
can otherwise leave a party asking fallen guards for permission. Victory
alone proves neither death nor travel. See the Warehouse Towpath test
in `story-key-bank.test.ts`.

When a player names a supply and its intended exit, `bypassDecision`
can quote the prepared pouring action if the cost explicitly spends
that supply and opens that exit. “Use the bottle of oil to open the
canal gate” still needs price confirmation. Pouring oil somewhere else
is a distinct request. See the canal gate regression in
`story-key-bank.test.ts`.

When “Heal Lin” is deferred for a spell choice, a later public “Cast
Cure Wounds on Lin” can settle both records. `applyRoundEffects` checks
the resolver's caster, target, spell and positive recovery. The original
request must be unique, untouched and from the same seat, location,
control state and audience. `finishHealingRequest` links it to the
specific action so the ending does not demand withdrawal. Replay uses
the saved spell result; narration alone cannot settle it. See
`story-simulation-healing.test.ts`.

For a more specific search, `investigationChallenge` can combine a
prepared surface and the full landmark in the same check reason.
An explicit discovery such as “Inspect the ledger: a torn page bears
a date” also lets a player qualify “Examine the torn page” with “in
the ledger”. An exact single-action trigger such as “A hero studies
the faint marks on the torn ledger page” can also identify a unique
local investigation with a matching command verb. For tracks, require
the same material in the prepared command and trigger, and the surface
in both the trigger and check reason. Two owners, a different object or
an extra action cannot
inherit that check. See the ledger and cargo bench cases
in `story-key-bank.test.ts`.

`preservesPassengers` filters both the DM's proposed journey options
and the saved clarification. When a player asks a guide to bring a
group, offering to take the guide alone can strand the group. Resolve
assembly first if needed. The prepared group tests in `story-state.test.ts`
check that a different exit or missing passengers cannot replace the request.

`battleWarning` checks every final move before removing a redundant
opening. “The console opens its shutter” and “The shutter opens” can
establish the same change. Repeating it before the opponent count can
look like a second, unpaid move. The shared opening test checks that a
different hatch never qualifies.

The device compiler announces names in ABC order and explicitly asks
players to match them to positions. A reviewer interpreted two parallel
lists as a left-to-right mapping. `story-puzzles.ts` also reads the older
alphabetical phrasing. `story-key-bank.test.ts` checks the 360-character
spoken limit with three 16-letter labels and a 70-character purpose.

When comparing a witnessed spring or foothold test with two heard clues,
`compareHeardClues` distinguishes physical feedback from the mapping the
players must deduce. Only the exact non-informative test qualifies; a
custom preview may actually identify a circuit. Never name the winning
position in the comparison.

“Lift the peg, place it in the middle socket, and pull the handle” is a
single submission on a board with a free lift and a seated peg. Check the
prior setting before evaluating the placement and pull. Apply the same rule
to wrong commitments, including lockout. Watching the preview light alone
never commits. Check the greenhouse example in `prepared-adventure.test.ts`.
Both “and preview the glass strip” and “to preview the glass strip”
describe watching the same automatic display. Restrict this normalization
to a matching readout and preserve any condition or additional operation.
In `dm.ts` use `transfer` before asking who holds an item after a rejected
turn. “Take cover” does not request a transfer.

For simultaneous investigations, an authored lift alone can expose a
feature. `sharedInspection` in `story-round.ts` requires its own matching
test command and subject. A deeper inspection can have a different result:
raising a flap can reveal a trail without establishing where it goes.
See the tent test in `story-replay.test.ts` and the two submission orders
in `prepared-adventure.test.ts`.

When heroes submit the same “Examine the fishing boat and lift its loose
hatch” request, `exteriorTest` requires separate unambiguous tests for
examining the boat and lifting the boat's hatch. The shared paragraph
contains both findings in order. `inspectionProof` verifies that paragraph
against each submission before both heroes receive credit. A locked hatch,
an outstanding check or a missing standalone lift leaves adjudication to
the DM. `sharedRequest` also guides narration when apostrophe typography
differs, or one inspector adds the exact current room to an otherwise
identical search. A joint look or showing a visible detail to the others
can use one paragraph. Each seat still needs a validated outcome, and
independent rolls stay separate. See the fishing boat and
shared narration cases in `story-replay.test.ts`.

For a directed passage request, `passageRequest` distinguishes the stated
purpose from an immediate second act. Permission to pass so the party can
help a crew leaves the rescue outstanding. The check must match the defenders
and destination. Test `a request for access` through the saved travel gate.

“Speak to the scout about the lost child and request passage to the shrine”
is one appeal. `story-passage.ts` binds the Persuasion check to that
action and exit. For a narrated grant, `story-route.ts` and `story-report.ts`
require that binding and matching evidence of permission. The scout test
in `story-key-bank.test.ts` checks that a conditional invitation, unrelated
speaker or missing binding leaves the gate closed. An old unbound roll
does not retroactively open a route.

For simultaneous warnings, `warningAppeal` checks the named destination
of an urgent demand. A stated purpose such as “to confirm the sailors are
safe” grants no rescue or inspection credit. `passageDecision` retains
each roll and narrates the winning appeal last. See the mixed-roll case
in `story-key-bank.test.ts`.

In “Ben tells Iris that Mara says the grain is ready”, `story-memory.ts`
excludes the embedded attribution from its local presence check. An
additional gesture or reply by Mara still requires her presence. See
the relay and departure checks in `story-state.test.ts`.

`stationRequest` accepts a position and key at a control panel named in
the room description only for a single local key bank. Count all devices
before filtering out settled ones. The panel regression covers a locked
bank, a second station and the distinction between testing and pressing.

`witnessTravel` records the last observed endpoint of a party crossing
when one route explicitly specifies a vehicle crossing and duration.
Companion journeys retain their own arrival records. A crossing alone
cannot establish the operator's location, a mooring, a return trip or a
rescue. The raft case in `story-state.test.ts` checks reload and reversal.
An available resident at their starting location needs no arrival event.
`story-memory.ts` rejects narration denying their presence while allowing
quoted testimony and respecting witnessed departures.

For battle narration, `battleApproach` uses public progress for a named
solved station when it can identify that station uniquely. The final
prerequisite alone says nothing about an earlier device. Conditional
NPC guidance in the plan cannot establish a conversation. Check the
lookout and private bypass cases in `prepared-adventure.test.ts`.
Victory narration should revisit the opening stakes and acknowledge
unfinished work without converting an open road into a completed journey.

When a station is solved, `remainingControls` in `story-progression.ts`
recomputes the next prerequisite with that station settled. If it is the
only available device in the same room, `dm.ts` can offer inspection before
the party tries to confront opponents whose trigger has yet to occur. The
inspection is optional and leaves the board unchanged. See `a solved local
device` in `story-key-bank.test.ts`.

## When conversation stalls

`audiencePace` reads the quiet turns and recent travel for the exact group.
The narration can shorten optional exchanges as pressure builds. After three
quiet turns, `stalledDecision` has one opportunity to replace an ordinary
follow-up with an approach to a landmark mentioned twice in shared evidence,
or a return to an adjacent, accessible place where the group was blocked.
The current action must already have an outcome. New facts, device changes
and targeted decisions take priority. No movement or combat is applied.

The invitation is deliberately narrow: declining it must leave the players
free to keep exploring. Test `a stalled party` in `story-key-bank.test.ts`
and the local planning, audience and deferral cases in `story-replay.test.ts`.

`routeFocus` separately counts distinct, current results heard by everyone
at the active route encounter's site. It reads the saved action ledger across
visits. This is a measure of activity at that site; older actions can predate
the encounter. Only `storyProgression` determines whether access is unsettled.
After six such results the private brief reminds the narrator to check the
trigger and respect concessions. At exactly six, an ordinary shared question
with room can also retain its options and add an approach to a landmark named
in the objective, setup and trigger and heard in two distinct results. No
private trigger text goes into that option. See `an unresolved encounter`
in `story-key-bank.test.ts`.

## Testing a failure

Start with the original submission, pre-turn state, checks and witnesses.
Reproduce it with `assessTurn`, then make the smallest counterfactual change
that should alter the verdict. For a multi-turn failure, feed the committed
memory through JSON and `CampaignPlaySchema.shape.narrative` before the next
step. Loading each archived turn independently reintroduces old mistakes.
Keep the original captures unchanged.

For example, a location note about a conversation once removed a speaker
because a different sentence described where water goes. The regression in
`story-state.test.ts` follows the conversation through reload, a real departure,
a conditional return, a witnessed arrival and a change of audience. The
control test in `story-replay.test.ts` covers preview, reload, ambiguous
targets, missing receipts, commitment and retry.

Run the [one-off evaluation](one-off-evaluation.md) and the workspace tests.
Review changes to both acceptance and saved state before using a new baseline.

## Debugging unfinished requests

Follow the action ID through submission, roll, outcome and reload. A pending
check stores the whole round. Withdrawing the second hero's check used to
block the first hero's unfinished work too. `withdrawCheck` in `story-state.ts`
uses the addressed seat and action ID. `trackActions` preserves partial steps
and pending effects when a later draft provides no receipt. See “withdrawing a
check” in `story-state.test.ts`.

`arrivalBrief` marks the pair of public sources only after verifying that
their shared reading is available. `firstArrival` may offer those readings
even without other `onArrival` actions. A generic reminder, blocked device
or superseded source grants no such permission. Verify all four device
types in the arrival test in `story-key-bank.test.ts`.

For a prepared screen, introduce the keeper and the immediate obstacle.
Inspecting the screen reveals the device and its written sources. Keep
the keeper's account independent of the inspection, even when two heroes
choose them together. Leave the backup and its price for the bypass decision. In
`screen-locks.ts`, keep the socket names and target in `vocabulary` when
changing the spoken instructions. The order of the labels must never
encode the solution. `one-off-framework.test.ts` checks the opening pair
of choices and the transition from two unread sources to one.

Give every main puzzle a job. In `christmas-stories.ts`, each `locks`
entry supplies the visible reason, the change on success and a verb
phrase for the controls. `one-off-framework.ts` selects these by route
position, so changing the device keeps the same story problem. A raised
bridge, for example, must block a real crossing. Lowering it reveals the
exit; it never moves the party. Keep the named opening last in both
results. `revealedExit` treats phrases like “bridge into place” as a
possible second destination, so verify **both** results in the arrangement
tests in `one-off-framework.test.ts`.

For newly generated one-offs `routeProblem` checks reachability before
and after each required puzzle. An open shortcut to the next beat makes
an earlier puzzle redundant. The final puzzle must release the required
confrontation. Older editions retain their saved route and move receipts.

`DecisionOptions` in the web client puts additional exploration and
nearby actions under **More actions**. It groups rendered buttons, leaving
the original submission indices and checks intact. Timed prompts, active
searches and first-response controls stay expanded. Verify the nearby
exploration case in `live-character.spec.ts`.

At the puzzle identified by `requiredBattle.afterPuzzle`, `nearby.ts`
suppresses fresh room surveys and automatic cache introductions. Otherwise
the final lock can send players off to investigate an unrelated container.
An accepted survey can finish, and exposed containers retain their remaining
actions across reload. `nearby-simulation.ts` skips this site for new parties.
See the final lock regression in `nearby.test.ts`.

Keep both individual readings available. Add a combined reading when
both are freely available and it fits without displacing another lead.
`sharedReadings` can credit several heroes making that same request
with one spoken reading. For a position-only socket board, repeat
inspection after a public orientation explains the light, reset and
lock risk. Keep the full orientation for a first inspection, a seated
peg or a different preview rule.

`interpret` keeps a terminal count in the action key for named physical
controls. “Press the pump button once” can match that exact command.
Leaving off the count, pressing twice or waiting until “once the crew
leaves” cannot authorize it. Use distinct control names in new finales
when possible. See the terminal count test in `story-state.test.ts`.

An unresolved handoff in another room must not prevent a reversible
footing test. `footingTests` recognizes the three compiled first-step
responses and offers only those tests for an unspecified path. `dm.ts`
keeps the remote dispute open. A local conflict, a move that locks the
crossing, or a commitment to follow a path gets no exception. Verify
the crossing cases in `story-key-bank.test.ts`.

After comparing both clues, `crossingDecision` offers all three paths in
physical order and warns about the lock. A screened path is a valid
description only at the tiled fork. Following it commits; testing the
footing does not. “Take the right-hand tile path” is movement, while
“take the right-hand path map” is a custody request. `checkStoryUpdate`
rejects a narrated shutter drop without the wrong move that caused it.
`takingRoute` also keeps identical stair descents out of `conflict`.
Two heroes taking the same stairs can still need travel or hazard
checks; neither acquires the stairs. See `story-state.test.ts`.

For a checked request such as “Ask the sailors for passage”, a hero
may share an absent resident's first name. `checkStoryUpdate` excludes
only the acting hero's matching attribution from the NPC presence
check. The reply still needs a local speaker. The outcome cannot grant
passage without the usual successful check. Likewise, “keep it level”
describes balance; “keep the basket” still needs custody evidence.

Two identical requests to approach a named person at a landmark and
ask about a topic can share a paragraph. `expandEvidence` requires both
heroes as subjects, the full request in order and that person's direct
reply immediately afterward. It supplies both outcome indices. Presence,
travel and individual checks still apply. See the shared question test
in `story-state.test.ts`.

When a local witness calls someone remotely, `followThrough` asks for
the channel in the reply sentence itself. “Iris calls Mara over the radio.
Mara answers through the radio” keeps Mara remote. A bare “Mara answers”
can instead imply local presence. The connection must already exist;
the request alone establishes neither contact nor a reply.
“The screen opens a path to the mill” names the same exit as “The
path opens to the mill”. `openedDestination` binds both the gate and
the travel suggestion, even when the proof notes an unused supply.
Check the partial tune and revealed exit cases in `story-key-bank.test.ts`.
`passageGate` also checks named tracks, trails and
exits: “The track opens to Port” blocks travel to Port until resolution.
A conditional opening or a different destination leaves that journey
alone. The partial tune test exercises this through `applyProgressCommand`.
After the solve, `revealedExit` uses the same destination check to
offer travel. A paid backup must state the same opening in its own
result. The destination still has to be unique, adjacent and accessible.
This gives players the choice to move or stay without moving them.
`bypassConsent` keeps the whole cost in the suggested action, including
both clauses when the backup opens a way and consumes an item.

`puzzlePromptError` checks pitch recommendations for each instrument
even before the first call. Offering a single safe gong test can hint
at the last note. A report of a test already made is still allowed.
`clueDecision` offers all three positions or pitches in physical order
after a combined reading, with a fourth option to compare clues. Offer
the closing gongs only after a recorded first call and two shared facts.
On a two-call bell and gong device, “play the final call on the low
gong” and “strike the low gong for the second call” use the same move.
`controlVocabulary` preserves the recorded pitch response, including a
wrong commitment. Selecting a gong, adding a condition or asking for
the second *note* of a longer tune does not commit that call.
For a locking choice, require one advance and two wrong moves that lock,
and warn before commitment. See the arrival and musical exchange tests.
For sockets, “pull the handle with the peg where it is” commits only
a recognized saved preview and incurs the normal wrong-pull cost.
For a safe path preview, a named destination is a hypothesis. Require
explicit sides for a pair of footing tests, or an explicit request for
each path. `pathSweep` verifies the recorded order and responses against
`footingTests`; it cannot include a crossing or change a lock. See the
indoor crossings test in `story-key-bank.test.ts`. For a single test require
the side and a listed destination when one is supplied. Never confirm
the far end in the response. The same rule applies to testing a key's
spring for a named circuit. A spring test never presses the pin or
confirms the circuit. A commitment such as “Take the right path toward
the gate” still needs an explicit side and a gate named in the public
goal. A condition or additional operation prevents this shorthand.
For “look through the window at the sail and the wheel”, a finding
such as “The sail blocks the wheel” relates both targets. `situatedLook`
also recognizes searches beside a named landmark. Only matching requests
can share narration. See `story-replay.test.ts` for changed viewpoints,
unrelated findings and additional actions.

A greeting can use the first occupation
in a compound role if the opening and public introduction both name it.
`compareHeardClues` can relate two matching marks, a fixed destination
and an exclusion, or a note with an earlier and later neighbor. It uses
only the two heard statements. Keep the position, pitch and final
deduction out of its guidance. See `prepared-adventure.test.ts`.
See the musical exchange and socket tests in `story-key-bank.test.ts`.

For a socket puzzle, put public labels and the requested function in
`socketBoard.vocabulary` so the read-aloud orientation can vary. Labels
carry no positional meaning. `story-puzzles.ts` still reads the old
“find the … socket” and “serve …, one each” wording for saved plans
without vocabulary. Named previews and reading requests must use the same
target as the menu. A target outside the labels must not produce a menu.
For inspections with a color qualifier, keep the color, object and a
concrete finding in one sentence. “A draft tugs at your sleeves” alone
cannot establish which tube was examined. Check every authored alias with
the public receipt test in `prepared-adventure.test.ts`.
See the greenhouse example in `prepared-adventure.test.ts`.

Hearing a sound and previewing a light are distinct operations. For the
singing clock, “place the peg in the right socket to preview its sound”
places it once and explains the silence. `story-puzzles.ts` requires that
explanation in the selected move's feedback. A different board without it
still needs clarification. Never infer permission to pull the handle.

In `story-director.ts`, `readableAfter` lists the branch subjects that
leave a public notice and its leads intact. Include the matching follow-up
subjects as well. For example, wet wrapping paper leaves the delivery list
readable. An unlisted change, combat or conflicting world fact still blocks
the prepared reading. See the ferry notice in `prepared-adventure.test.ts`.

The same declaration can preserve an opening witness's public introduction.
For example, if one hero reads a notice while another interviews the helper
after a rescue, the helper's name in the rescue outcome can otherwise
block the whole round. Require the helper's own authored success or failure
in both public branch and world records. A changed account, grievance or
prior callback still blocks the introduction. If a separate custom action
requires narration, `witnessedReplies` supplies the full available finding
for a stable document so its direction cannot stand in for the clue.
See the mixed rescue test in `one-off-framework.test.ts`.

Two readers can refer to the same framed record by the path beside it
or ask to read it aloud. `visibleObservation` accepts a destination only
when the public local description names that path and the document has
the corresponding landmark alias. `pairedObservations` delivers the full
finding once and credits both readers. Splitting the sentences across
separate readings can leave each hero with only half the clue. See the
two-reader regression in `one-off-framework.test.ts`.

After a crossing is solved, following an unused path must never replay
the penalty for a wrong first attempt. `one-off-framework.ts` records
`crossingExit` for gates where success seals those paths. Keep the
destination in the last sentence of the success text: `openedDestination`
uses it to identify the gated route. `localProposal` requires a witnessed
solution and a reachable exit before pointing the group through it.
Older saves without that rule retain live adjudication. “Return to the
others at the gate” describes movement; `transfer` requires cargo.
See the crossing revisit and returning-to-companions tests.

`witnessTravel` speaks a route's `publicArrival` description only on
the first forward visit with a single matching edge. Keep private route
conditions out of that text. `storyOpponents` gives unnamed opponents
their public role and a unique number after roster review. An enemy can
use different statistics after a patrol without changing its identity
mid-scene. The announced-count test in `spell-tools.test.ts` checks
both the actual monster kind and the names entering initiative.

When several prepared passage appeals succeed together, the first
successful action in submission order holds the permission. Speak the
other acknowledgements before it. A nod alone cannot authorize travel:
`story-adjudication.ts` requires the full permission in the same update
and `recordPassage` still checks the speaker's individual roll. See the
two-appeal test in `story-key-bank.test.ts`.

Several heroes may choose the same physical rescue. One miss cannot destroy
the very object the other just saved. `preparedBenefits` in `story-benefits.ts`
uses a challenge's optional `sharedMiss` only for distinct heroes with
the same exact authored command, no separate operation and mixed results
on the same bound check. The miss describes the actors alone. `recordedOutcomes`
keeps each check with its owner and narrates the miss first. `branchEffects`
uses the verified success regardless of submission order. All failures still
incur the full setback. Leave other commands and unmarked checks under the
existing rules. See the same-stack test in `prepared-adventure.test.ts`.

For a failed offered Athletics check, `recordedOutcomes` in `story-benefits.ts`
can report a single unsuccessful physical attempt without granting cover or
inventing a cost. Authored setbacks still take precedence. For a clarification
about selected controls, use an opaque withdrawal reference: echoing the
selection in a menu can look like the DM recommending an answer. Both paths
have regressions in `story-replay.test.ts`.

For a custom “Secure the cracked mast”, a recorded failed Athletics
check with an explicit null challenge ID can establish the failed attempt.
An unrolled action, checked suggestion and explicit no-check choice have
different terms. Never infer success from a custom description.

When a checked suggestion pairs an approach direction with fastening
an object against a support, `story-local.ts` can cite both predicates
under one actor after a successful Athletics roll. `fasteningPassage`
keeps the direction, target and support intact. `story-memory.ts` accepts
that exact sentence and records it among the scene's witnessed facts.
The roll and both completed steps survive reload. This grants no combat
benefit or custody and cannot clear an active danger. See the mast and
rail tests in `story-replay.test.ts`.

After a successful fastening, distinguish “Ada braces the beam if the
wall is struck” from “Ada braces the beam. Even if the wall is struck,
the roof can no longer collapse.” `checkSetback` in `story-intent.ts`
allows the second description when the impact qualifies a removed risk.
The first statement remains conditional. A later slip or break still
contradicts success. See the prevented risk test in `story-state.test.ts`.
For a combined approach and fastening, `approachedFastening` also accepts
“Ada approaches the loose mast from behind and braces it.” Both verbs
must share the actor, direction and object within one sentence. Verify
the matching and conflicting cases in `story-replay.test.ts`.

For an inspection, “Ben finds tracks in the ford” can answer a request
for signs of passage even when the next sentence says the tracks cannot
be dated. Keep both sentences and the original roll. Finding the ford
alone is insufficient, and a request for **recent** passage still needs
evidence of timing. See the undated inspection in `story-state.test.ts`.

For “Compare the clues”, check both the saved puzzle notes and the public
assistant messages. `heardPuzzleFacts` in `story-director.ts` requires both.
A narrator can join two sources with a semicolon and follow them with a
sensory detail. The full reading must match one public message; combining
private readings across seats would leak evidence. See `story-key-bank.test.ts`.

Check the question as well as the citation. A valid comparison can fail
when it repeats the operating question the players just answered. Live and
simulated turns pass the previous decision key to `comparisonQuestion` so
the DM can invite a deduction without moving a control or naming a solution.

For “Lift and inspect the dish”, `accessInspection` in `story-operations.ts`
binds both verbs to the dish. `checkStoryUpdate` checks the actor, order,
object and finding; lifting a different item cannot count. The same parsed
steps let `resumeOperation` reuse an untouched deferred request with the
same owner and witnesses. See the shared object and comparison regressions
in `story-state.test.ts`.

### Route inspections

Seeing a route and safely taking it are separate events. When a successful
Perception or Investigation citation includes a second sentence about a
possible nearby hazard, `inspectionCitation` can isolate the named hero's
complete observation of the route and destination. The full draft still
needs validation. The citation grants no movement, safety or cover.
See the lighthouse case in `story-state.test.ts` for mismatched targets,
retractions and uncertainty.

### Failed fastening attempts

`recordedOutcomes` can preserve a failed custom Athletics check such as
“Brace the cracked mast from behind the raised deck.” `fasteningTarget`
separates the object from the approach for the next inspection suggestion.
The failure establishes neither cover nor damage. A conditional request,
a second step or spending a tool still requires separate adjudication.
See the failed custom fastening test in `story-replay.test.ts`.

### Borrowing equipment

For a shared one-off, “Use Ben’s shortbow to hook the line” can prompt
Ben to lend it. `story-operations.ts` checks the character sheets for a
single weapon, then checks current custody. `story-local.ts` asks the
recipient to accept or decline. An offer leaves the weapon with Ben.
`story-effects.ts` binds permission to the deferred offer, recipient,
location and witnesses. Travel clears permission. Withdrawal or refusal
ends the offer. A witnessed pickup in `story-state.ts` settles that specific
offer and preserves ownership. The recipient can select their original
unfinished task again when it is unambiguous. The handoff earns no check
or progress on that task.

This tracks story custody only. Combat loadouts and inventory counts stay
unchanged. Counted stacks, duplicate weapons, worn armor, ambiguous names
and conditional offers need separate adjudication. Verify the equipment
loan in `story-replay.test.ts` and the split-party backup round trip in
`table.integration.test.ts`. Imports must remap both character IDs and
witnesses while retaining the link to the saved action.

### Repeated unfinished requests

`submitStoryRound` calls `resumeOperation` before registering new actions.
For a verbatim retry in a one-off, `deferredRetry` can reuse a single
untouched deferred action ID even when the parser still needs clarification.
For example, repeating “Signal the ferryman if the fog lifts, then wait
for his reply” leaves one open request. It does not establish that the fog
lifted or that a signal was sent. The next deferral can then trigger
`recoveryDecision` and remains visible to the repeated-deferral audit.

This match requires the owner, witness group, unique location, wording and
saved control state to agree. A changed condition or a different setting
needs fresh adjudication. Checked actions, costs, conflicts, journeys and
completed steps stay outside this shortcut. Server-bound choices and
recognized continuations retain their own validation. The ledger keeps the
latest deferral for the request; previous messages remain in the transcript.

An older save can already contain identical deferred entries. Recovery
offers the owner a second option to withdraw the matching copies together.
`withdrawIntent` checks the audience and recomputes the group from the
current records. A changed set invalidates the choice. Single withdrawals
still target one ID. No copies are removed on load, and no hero receives
credit for cancelling them. See the verbatim retry and duplicate request
cases in `story-replay.test.ts`.

### Socket previews

For socket boards, “place the peg in the left socket to preview it” names
a position and requests only the reversible preview. `story-puzzles.ts`
requires a free reset and a matching nonlocking preview. Keep conditions
and extra operations intact; the handle still needs a separate commitment.
If a preview names a station, match it against all local titles before
considering availability. A duplicate title stays ambiguous after a solve.

When a check is already recorded, distinguish the outcome of the attempt
from what it established. A successful inspection can reveal that a proposed
repair cannot restore service. `inspectionCitation` can retain that complete
finding while excluding unrelated narration. A failed inspection or an
actual request to perform the repair needs its own evidence.

For a loose surface that can be lifted briefly to see underneath, put the
complete two-step command in a local `test` observation. Name the surface
in `subjects`. Prose in `geography.concealed` alone cannot establish that
lifting it is safe. `sharedInspection` in `story-round.ts` requires a unique
command and checks the pre-turn state. Identical requests share a finding
with credit for each actor. An independent reading gets its own citation.
The test records a discovery only: it cannot grant access, move inventory,
or leave a barrier open. Use a checked action or mechanism for those effects.
See the covered feature and tent flap tests in `prepared-adventure.test.ts`
and `story-replay.test.ts`. The socket reset test separately checks that
inspecting the preview after repositioning never commits a choice.

For example, “Lift the peg, place it in the middle socket, and observe
the glass strip without pulling the handle” must record the new position
on a free-reset board with a selected peg. `story-puzzles.ts` resolves
that request as a preview. An observation alone cannot change the saved
position. `story-memory.ts` checks direct position claims and each named
light: a matching first color can mask a contradictory second one.
See the saved socket regression in `prepared-adventure.test.ts`.

`story-round.ts` recognizes an alternate landmark name only when a single
unconditional local observation supplies it. An unrelated partial inspection
stays open on its owner's ledger. The server may shorten an unsupported
lift-and-look suggestion to the lift **before** showing a free shared menu.
`story-adjudication.ts` does this before building the spoken and addressed
choices. Checked, targeted, conditional and submitted actions keep their
terms. A shortened suggestion still needs adjudication; it grants no result.

For a battle linked by `requiredBattle.afterPuzzle`, a bypass can enable
combat while costing a tactical opportunity. `story-roster.ts` selects
solve and bypass leverage from the witnessed mechanism receipt, including
after reload. Explicit setup clauses such as “The stone parapet offers
cover only if the lock is solved” also constrain warnings, narrated results
and offers. This compatibility check recognizes named conditional cover
and direct claims, not arbitrary terrain prose. It does not create a combat
benefit. Keep the actual rules benefit in `story-benefits.ts`. Verify with
the bypass and split-witness examples in `prepared-adventure.test.ts`.

An opening can establish evidence before the first decision. For example,
if the party heard a rope snap and a porter blamed the ferryman, the sound
and the accusation have different evidentiary value. `rememberOpening`
retains up to 2,400 characters of complete trailing paragraphs from the
public scene and hook. It excludes the world introduction and party profiles.
`turn-brief.ts` supplies them for investigations, conversations and closing
narration when everyone present heard them. This is historical context;
neither the allegation nor an object's present location becomes a world
fact. Current state still takes precedence. The narrator may still err.

Opening presence expires on travel. The witnessed account survives it.
`campaign-archive.ts` remaps seat IDs for the account, community and
opening roles on import. Older saves lacking the account remain playable;
the server does not reconstruct it from private plans. Check the harbor
example in `story-endurance.test.ts` and the import in `table.integration.test.ts`.

When a single submission both selects a setting and commits it,
`witnessedStations` can credit its operator from the ordered pair of
prepared responses, saved setting and actor's shared receipt. Ambiguous
matches carry no attribution. Live endings receive this evidence; ordinary
prepared endings retain their route-specific closing image. Use a personal
detail from the opening to show who bears the cost. If a named participant
has since moved or become unavailable, leave the closing to live narration.

At a final checkpoint `dm.ts` checks the outcome and epilogue separately.
`checkpointExcerpt` tolerates straight versus curly quotes and returns the
characters actually narrated. A mismatched citation calls for a tool-only
retry. If the provider repeats the prose, replace the still-held draft only
when the adapter can safely discard it. Host authorization, recorded defeat
and earned victory requirements remain in `endingError`. The failed ending
in `chatgpt.integration.test.ts` exercises a fabricated citation followed
by a repeated draft and checks the single saved narration.

If a correction ends without a decision, `interruptedExchange` in
`story-round.ts` can preserve two separate paragraphs: one recorded failure
and one explicitly unanswered question. It resubmits the original evidence
to the decision validator and leaves the question open for its speaker.
See `story-replay.test.ts` for swapped paragraphs and mismatched checks.

`appealCitation` handles a successful persuasion check followed by a
continued threat. Only the complete sentence granting the requested benefit
can support the roll. Keep subsequent speech in the narration and revalidate
the decision. The concession alone grants no travel or combat clearance.

For an encounter summoned by a station, `travelObstacle` checks the
authored departure trigger before allowing downstream travel. Without that
check the party could reach a finale that still required an earlier patrol,
then repeatedly be told to turn back. The trigger must name the current
site or refer to departure without naming a site. Check the dormant,
active, defeated and reverse directions in `story-key-bank.test.ts`.

The final rescue still requires the player's command. `preparedRelease`
accepts the exact offered action after victory with shared route proof,
one visibly bound subject and no independent hazard. A defeated opponent's
weapon blocking the approach can be retired with that opponent; a separate
hazard stays active. The usual action validator and persisted release
receipt still gate the ending. See the mare rescue in `story-state.test.ts`.

For narrated rescues, `releaseRequest` and `releaseTarget` bind the command
and the actor's deed. `pendingRelease` checks the saved receipt against the
objective. For example, “Free the young mare from the tether” can satisfy
“free the mare” when the area describes exactly one mare and identifies the
young mare as restrained. Keep the descriptive name in the receipt. A second
mare makes the short reference ambiguous. A missed match can leave a party
in aftermath even after a witnessed rescue; check `pendingRelease` and
`liveVictory` on the committed turn before changing the narration.

### Gateway failures during narration

A 502 or 504 before a ChatGPT response stream opens can interrupt an
adventure after a tool has already run. `streamWithChatGpt` allows one
additional HTTP attempt per turn, with the same request body, prior tool
outputs and deadline. Both attempts count toward request metrics. Never
restart the turn or retry an opened stream through this path. Preparation
has its own retry budget. The gateway regression in `chatgpt.integration.test.ts`
checks one roll across a failed continuation and a bounded persistent outage.

An invalid `ask_player` can be the provider's last tool call. Waiting for a
second rejection left some rounds without a question. `dm.ts` can use
`unansweredRound` in `story-round.ts` at stream end or at the retry limit.
It needs the original public submissions and an adapter-approved draft
reset. Revalidate the replacement through the same tool. A clarification
keeps every request open and earns no fulfillment credit. The “rejected
simultaneous draft” regression in `story-replay.test.ts` checks this boundary.

## Debugging a blocked journey

Start at the turn that granted access. A later failed travel command often
just exposes a missing grant. In one simultaneous appeal, the successful
hero's paragraph described the guards clearing a cart and the other hero's
paragraph contained the invitation. Reading the whole scene made the outcome
obvious, but neither action had both the check and the permission evidence.
Combining arbitrary paragraphs could give one player credit for another
player's roll.

Check the acting seat, check result, action ID, witnessed outcome and
`memory.passages` before and after reload. Then check the exact direction of
the journey and any independent puzzle gate. A grant lets the party choose
whether to cross. It grants no loot, moves nobody and leaves the defenders
in place. A detour requires actual travel and does not open the guarded exit.

### Which module to inspect

1. `story-passage.ts` finds the next distinct connected area on the authored
   route. `passageTerms` recognizes simple, unconditional alternatives such
   as “Persuade the workers to open the gate.” A conditional bargain or a
   request involving payment needs live adjudication.
2. `story-adjudication.ts` binds the roll while the check reason is available.
   Authored skill challenges take precedence. A recognized appeal uses
   `passage:<encounter>:<actionId>` in the existing `challengeId` field.
   Never infer this ID from a saved dice summary.
3. `dm.ts` can render the successful appeal locally when the guard is the
   active obstacle. `passageDecision` gives the permission sentence to the
   successful speaker. Supporting appeals get their own acknowledgments.
4. `story-route.ts` checks the cited evidence in `recordPassage` after the
   round completes. `encounterPassage` validates the saved edge for both
   battle selection and narration. `travelObstacle` checks puzzle locks
   before defenders for live travel, simulated travel and exit hints.
5. `story-report.ts` checks the trace against the starting map, submitted
   action, roll, citation and audience. Older traces lack the structured
   check ID and can only be checked against their recorded evidence.

From `apps/server`, run
`node --import tsx --test test/story-key-bank.test.ts test/story-report.test.ts`.
The “simultaneous appeals” test covers reload and a separate puzzle lock.
The report tests change the check ID and remove the authored terms to
verify that the evaluator rejects unsupported grants.

## Debugging an omitted promise

Look for `earlierTerms` in the final turn brief and in `publicPayoff`.
`story-director.ts` builds it from witnessed actions, NPC relationship notes
and branch commitments. `turn-brief.ts` uses the same accounts for both
closing paths. An NPC can promise a crossing in response to a request even
when the heroes never use the word “promise.” A joint request can produce
one relationship note per hero. Filter by audience before grouping identical
notes: two private copies never establish a shared exchange.

A reported offer remains testimony. A withdrawn action cannot prove that
the offer was carried out. Keep dispatch separate from arrival and retain
the actual quotes for fulfilled or broken promises: returning a tool says
nothing about whether its owner ferried anyone to safety. The “live victory
narration” test in `story-endurance.test.ts` checks these distinctions. This
guides the narrator; independent review still needs to check what the
players heard. Older relationship records have no per-promise identifier.

## Remaining boundaries

Some facts still depend on interpreting prose. For example, `locationEvidence`
classifies cited sentences, and negotiated passage still depends on the
wording of the grant. Existing saves with an unknown destination remain
unknown. A new sighting cannot restore someone who actually left.

The local passage path covers a single successful persuasion check with
compatible supporting appeals, or independently bound failures for every
speaker. Mixed outcomes still rely on the model
and citation checks. A future commitment record should distinguish an offer,
acceptance and fulfillment, including who witnessed each step. Any new
persisted field needs a shared schema and tests for older saves, exports,
reconnects and restricted audiences.
