# Authoring and verifying a prepared adventure

This is the implementation guide for the authored one-off library. The
[catalog baseline](one-off-evaluation.md#offline-baseline-at-0099985) records
what was measured before extending the framework. Use [campaign generation](campaign-generation.md)
for editable briefs, [story turns](story-turns.md) for adjudication, and
[host rehearsals](christmas-rehearsal.md) for listening tests.

## What ships

| Family | Catalog key | Supported tables | Creation path |
| --- | --- | --- | --- |
| Nine flexible Christmas stories | `ready-` + story ID | 1–4 hours, levels 2–5, 2–8 seats | `buildOneOff`, standard or alternate puzzles |
| The Christmas Star That Sneezed | `christmas-star` | 1 hour, levels 2–5, 2–8 seats | Standalone blueprint, guided by default |
| The Glass That Remembered Stone | `remembered-glass` | 1 hour, levels 2–4, 2–4 seats | Standalone blueprint, open input by default |
| Editable Christmas briefs | Unprefixed story ID | Generated campaign settings | A brief the host can change; generation requires a provider |

Ready campaigns load locally with blank flavor. Optional flavor can involve
a provider selecting an authored setting and mood. Live narration, audio,
art and unscripted actions can have separate provider requirements. Loading
a campaign does not exercise those services.

## From an idea to a saved table

1. Keep the catalog ID stable. Public titles, description, language and
   limits live in `packages/shared/src/index.ts` and `campaign-templates.ts`.
   `NewCampaign.tsx` selects a public entry. `NewCampaignSchema` validates
   the request. Never put solutions, DCs or hidden facts in catalog text.
2. Write private content under `apps/server/src/adventures`. The typed
   [story collection](../apps/server/src/adventures/christmas-stories.ts)
   is a set of complete examples. `prepared-adventure.ts` selects the
   definition, parses a fresh `ScenarioSchema` tree and attaches rosters
   for the selected level and every advertised seat count.
3. [The builder](../apps/server/src/one-off-framework.ts) uses `draftPacing`
   from `one-off.ts`. One hour includes investigation, a puzzle and a
   battle. Longer routes add stations; three and four hours have a patrol.
   Follow `oneOffRoute` indices, since blueprint array order varies.
   `routeProblem` walks reachable edges with only preceding gates cleared.
   A connected map can still have the key on the far side of its own gate.
4. `scenario.ts` prepares the plan. `campaign-lobby.ts` creates play state.
   `db.ts` persists the table; `campaign-archive.ts` validates backups and
   remaps IDs on import. Keep state changes optional or migrate old saves.
   Check both player snapshots and SSE projections. The host plan is private.
5. Resume continues saved progress. **Restart campaign** discards story
   progress and refreshes a recognized, compatible library plan, retaining
   seats, characters, levels, equipment and compatible settings. Custom
   plans stay custom. `preparedSource` uses saved IDs, with stricter legacy
   matching on cast, locations, conflict and station titles. Preserve legacy
   recognition when changing devices. Restarting a story does not reload
   running server code. Back up before working on real tables.

## Writing sheet

### Copy a working draft

Copy [The Ferry on the Roof](../apps/server/test/fixtures/harbor-template.ts)
and [its preparation test](../apps/server/test/scenario-template.test.ts).
Keep both under `apps/server/test` while drafting. Rename the export and
import, then change the content. Run from `apps/server`:

```powershell
node --import tsx --test test/scenario-template.test.ts
```

`compileTemplate(template, hours, level, alternate)` builds an unpublished
children's adventure for 2–8 seats. Pass the returned `brief` and `scenario`
to `prepareAdventure` from `src/scenario.ts`. The example checks both
arrangements, hours 1–4, levels 2–5, and all seat variants. Compilation
uses no campaign ID, provider, or live table. It refuses ambiguous room
names, speakers, levers, rescue actions and opening subjects. A missing
roster is an error. The draft has no catalog identity or automatic restart
binding. Keep private drafts out of the web bundle.

`AdventureTemplate` joins title, setting, tone, `AdventureTheme` and
`AdventureStory`. Theme fields supply the sentry description, connecting
passage, echo release, reward token and a harmless hazard that can be
secured with Athletics. The harbor example uses a cargo net and corks.
The Christmas collection uses a snow sack. This framework assumes a
linear journey, visible documents, optional patrol, close-quarters
construct encounters, a timed rescue and two lever endings. An adventure
with a different structure can use a standalone blueprint.

To publish a new collection, add public metadata and constraints in shared
code, register the private template and compatible moods/settings in
`prepared-adventure.ts`, and extend the catalog selection and restart
tests. Review the Christmas-specific alternate option check in
`NewCampaignSchema`, as well as `edition` and legacy `preparedSource`.
Run the menu tests on actual published IDs. A draft passing preparation
alone is insufficient for release.

### Content fields

Start with the `AdventureStory` type. The following fields work together.
Keep every claim safe at the earliest turn when it can be spoken.

| Author supplies | What the players should experience |
| --- | --- |
| `places`, `introduction`, `shortWorld`, `scene`, `hook`, `quest` | World, community, reason to be present, a visible change and a reason to act. No private explanation. |
| `atmosphere`, `journey`, `trail`, `stage`, `reactions` | A sensory arrival, a recognizable landmark on the way back, and a reaction to a specific action. Keep atmosphere out of routine receipts. |
| `screen` | Show why the barrier matters. Give players something visible on their side, such as a diagram showing what the levers control. Leave the choice, costs, hidden opposition and solution for later. The framework adds the matching lock and reading locations from `adventures/screen-locks.ts` for either arrangement. |
| `witness`, `gesture`, `keeper`, `voices`, `thanks` | Each speaker has a local role, first-person account and distinctive voice. Use `{hero}` for witnessed credit. |
| `truth`, `trace`, `record`, `note`, `evidence`, `discovery` | A private cause supported by public sources. Allow travel without passing an optional check. |
| `lead` | Visible object → free finding → detail → optional Perception success or setback. A miss cannot erase the free finding. |
| `curiosity`, `followUp`, `sideDetails` | An optional discovery unlocks an inspection and a question. The opening must make its subject visible. |
| `finale`, `symbols`, `landmarks`, `tune` | A spoken deduction using two readable sources. `story-key-bank.ts` compiles controls, evidence, hints, solutions and bypass consequences. |
| `patrol`, `foe`, `foes`, `threat`, `alarm`, `mission` | A credible reason to negotiate, a distinct unavoidable threat, a timed rescue with actions and saved/partial/lost consequences. |
| `choices`, `loss` | Two distinct controls with price, exact result and later consequence. Explain the trade before commitment. Preserve defeat and retreat. |

In the harbor example, inspecting the hook reveals blue fibers and unlocks
a question about the sail loft. Perception can identify the knots on a
separate rope; a miss still leaves the route open. The party can persuade
the harbor watch or fight. Lowering the ferry into the dock destroys
the stalls; launching it into the bay costs the morning market.

## Runtime contract

### Authoring prerequisites

Give an observation a stable `factId` within its area and put that ID in
`requiresFact` on each dependent observation. `instantiate` fills in the
matching `requires` sentence for older readers. It assigns edition-local
IDs to unnamed observations and converts a legacy sentence only when it
matches one local source. Keep explicit IDs when reordering authored content.
The plan schema rejects duplicate IDs, missing sources, mismatches and cycles.

Skill challenges can also name a local `requiresFact`. `localActions` uses
the same challenge resolver as the roll, including recognized custom requests.
Leave the trigger free to explain the situation. Older menus can still use
the original finding at the beginning of the trigger.

For a station behind a barrier, set `mechanics.accessibleAfter` to the
earlier `{kind:"combat"|"puzzle", index}`. For a device that can be examined
before its input exists, use `mechanics.inputFrom`, for example
`{puzzle:0, item:"ceramic blank"}`. Pass separate unavailable and completed
sets to `preparedMove`: a hidden producer has supplied nothing. Verify with
the partial tune regression in `test/story-key-bank.test.ts`. Existing plans
without these links still use the legacy result and aftermath checks.

For a forward exit that opens on a solve or bypass, set `afterPuzzle` on
the route to the zero-based puzzle index in its `from` area. Leave the
return journey available. Older plans without the field retain the existing
route and proof text checks. Run [the graph review](one-off-evaluation.md#prepared-graph-checks)
after changing the station order, travel links, or device moves.

### Choosing a style

`AdventureStyle` selects a deduction for each device independently of
which room it lands in. The compiler checks all six arrangements. A single
source must leave alternatives; together the clues must determine the
target. Musical testimony uses two competing claims and a timing fact.
Check the sequence of moves across the collection too. The key bank
uses the room identity and ordered symbols to place the answer. Two
different deductions can still lead to the same button. Reorder symbols
or landmarks and recompile both clues together. `one-off-framework.test.ts`
checks nine distinct one-hour solutions in each Christmas arrangement.
Longer games can reuse individual moves.

Before giving positional clues, establish what a device normally does.
`liveBank` in `story-key-bank.ts` requires `controlUses` for generated
key and socket boards: a verb phrase per label and a public explanation
for why their positions are uncertain. These jobs stay with their labels
when evidence changes. The compiler lists them alphabetically. Check the
actual arrival text in `story-key-bank.test.ts` with the pump fixture.

For a staged repair, `screen-locks.ts` separates the obstacle from the
control inspection. Hollybrook’s standard lantern has a bent catch. The
glassmaker’s correspondence identifies two tabs that hold the glass.
The remaining tab opens the lid in one press. A light touch is safe;
releasing a glass clip wedges the lid. Both opening the lantern and
breaking its casing expose the light to the same threat. The arrival must
show an earlier sign even if the party skipped every optional clue.
`one-off-framework.test.ts` checks that sequence. Keep the same object
names across arrival, repair, bypass and warning.

`requiredBattle.warning.containment` can offer a specific physical action
before initiative. Establish its tools and the behavior it exploits even
on the shortest route. In Hollybrook the sprites follow light, so the
shiny scoop can draw them into the ash bucket. Keep the final choice
separate. This option is suitable for a certain, immediate action without
a roll, spell, inventory cost or optional preparation.

`post` provides a unique room name, approach and sensory detail.
`celebration` provides a lowercase reward clause, a missed opportunity and
one complete public sentence for the ending. The rescue and the celebration
are independent: do not assume the rescue succeeded in either line.

### Earned endings

Keep the basic choice meaningful even when the party goes straight to the
finale. A prepared `handoffChoice` adds a route to the two ordinary choices.
Its `requiresHandoff` names the exact keepsake. Keep its explanation out of
the ordinary decision and encounter text. `story-state.ts` checks current
custody, the local recipient, the resolved transfer and the audience. The
same evidence is needed for a typed action, replay and closure. Discovering
or carrying a clue alone cannot perform the handoff. Players still choose
the final action after victory.

In Hollybrook the returned reed can carry a signal while the star powers
Pip. `nearby.integration.test.ts` exercises the actual transfer and checks
the final choice with and without its evidence. `one-off-framework.test.ts`
checks both ordinary endings across puzzle arrangements.

### Resolving a turn

* `index.ts` owns eligibility, timing and persistence. The guided setting
  restricts exploration input; combat keeps tactical choices. Rotate
  decision leaders. Stationary work needs no follower input. Unanimous
  travel moves the group; divergent routes require follower choices.
  `decisionDestination` and `routeDestination` also drive departure warnings.
  Show skill names only for visible choices. Keep wait and pass available
  where the menu permits them.
* `story-options.ts` binds operations to location and current control state.
  On exclusive guided device menus the first eligible suggestion closes
  the prompt. A pass leaves it open for others. Late clicks carry the old
  ID and receive HTTP 409. Readings and checks retain separate submissions.
  On a locked device **Step away** yields that seat's turn. Only explicit
  acceptance can spend the spare. `revealedExit` in `turn-brief.ts` checks
  the paid opening against the proof destination, adjacency and outstanding
  barriers. For “The brass seal breaks and the gate opens to High Lock
  Chamber”, strip the price only when it matches the authored spare and
  the whole result matches the bypass cost. See `story-key-bank.test.ts`.
  After comparing both witnessed clues, `dm.ts` offers playable controls
  for the current step. It must not skip straight to the correct answer.
* `story-round.ts`, `story-local.ts` and `story-shared-actions.ts` resolve
  compatible public requests together. Only previously witnessed facts
  unlock dependent actions. Retain per-seat modifiers, Inspiration, rolls,
  results and evidence. Wait for required rolls, including after reconnect.
  Highest successful total gets first credit; ties share it. Without saved
  totals use collective credit. No success means no earned finding.
  Share verified discoveries with present followers and unsuccessful
  observers. Never manufacture evidence for a different request.
* `story-passage.ts` and `story-route.ts` require matching defenders, exit
  and evidence. One successful concession opens that edge. A refusal cannot
  undo a companion's success. Permission is neither movement nor victory.
* `story-memory.ts` validates citations. `story-state.ts` retains unresolved
  receipts. An untouched eligible request can be retried by its owner or
  withdrawn. Never repeat a completed transfer, consumed item or roll.
  Repeating an answered prompt can invalidate a good result: offer a fresh
  question about the next available lead or destination.
* Public narration teaches the entire party, even across split scenes.
  `shareSceneNarration` adds scene transitions and rolls to shared playback.
  Preserve legacy private messages via `privateTo`; new private
  player actions are disabled. Ownership labels default to transcript only.
  Replay is local, interruptible and must never resubmit an action.
* Solving the last flexible station earns half cover and one rescue round.
  Bypassing it breaks a spare and forfeits both. Both endings require victory.
  Give a missed rescue a specific cost and a memorable response from the
  people affected. For example, a band that lost its instruments can lead
  a parade with pots and spoons. Preserve both final choices and give the
  party credit for the fight. Keep these details in the mission's authored
  `lost` and `partial` lines, private until the appropriate ending.
  The engine owns dice, initiative, damage and mission progress. `tools.ts`
  reviews the actual party before combat. Keep advertised enemy counts and
  use only authorized reserves. `story-state.ts` checks the objective receipt
  and audience before the epilogue. Recall only witnessed costs and help.

### Optional discoveries and traps

For a first draft, aim for about 40% essential discoveries, 25% optional
leads, 25% atmosphere and 10% potential hazards. Count distinct discoveries
across the whole adventure, once each regardless of party size. Review
4–6, 8–12, 12–18 or 16–24 atmospheric details for one to four hours.
These are editing targets. Review the whole scene, including details in
spoken descriptions. The library compiler does not enforce percentages.

All eleven prepared adventures mix local discoveries into ordinary shared
choices. The [scene catalog](../apps/server/src/adventures/scene-sites.ts) pairs each
library area with a visible feature, an interaction and a discovery. Add a
site when adding or renaming an area. Write `searchLabel` as an action
based on a visible detail in `warning`; it must fit both safe and armed
versions of the site. `prepared-adventure.ts` rotates the
difficulty rank only. Longer routes place the two authored `sideDetails`
at the first station; one-hour routes already offer them on the trail.
Keep optional sites out of mandatory routes and away from timed choices, active controls,
patrol negotiations and victory choices. Players should be able to skip
every site without losing a required clue.

#### Adding progressive discovery to a story

1. Provide one `blueprint.nearby` entry per eligible `areaId`. The prepared
   library fills these from `scene-sites.ts`. A custom scenario can supply
   the same data directly. Stories without this collection retain their
   existing choices. No scene-specific UI or turn handler is needed.
2. Write `details` in discovery order. Each `{subject, finding}` is one
   short narrated observation. Make the first useful: a reflection might
   draw attention to something already visible, for example. Later details
   can reward curiosity or suggest a plausible but unimportant lead. Keep
   these valid before and after the main investigation. They cannot grant
   a quest fact, solve a mechanism or substitute for a required roll.
3. Give the optional `cache` a neutral `warning` suitable for reading
   aloud after an inspection or a survey. Introduce the object and the
   physical detail used by `searchLabel`. A glint under a chimney cover
   can invite investigation. Reserve what it actually is for `inside`.
   A red herring can cost time or expose a hazard; never say an unsafe
   action is safe or give false puzzle rules.
4. Choose rewards independently of trap rank. `gear` optionally names one
   tracked item (`equipment:mirror-steel`, `equipment:tinderbox`,
   `equipment:healers-kit` or `equipment:thieves-tools`). Reserve these
   for places someone would actually store them. The item is awarded on
   physical interaction, even if a save was required. A survey alone
   cannot spend a trap or collect gear. The rules engine controls passive
   detection, saves and costs; never roll again just for reopening a menu.
5. Check both ways into the scene: investigate an existing object, then
   repeat from a fresh save using only “Look around”. Verify speech,
   the next hero's options, a distant player's transcript and a repeat visit. From the
   repository root run `node --import tsx --test apps/server/test/nearby.test.ts apps/server/test/nearby.integration.test.ts`.
   See [the shared turn contract](story-turns.md#nearby-exploration).

For an unpublished template with details that fit **every** eligible room,
copy `theme.exploration` from the [harbor draft](../apps/server/test/fixtures/harbor-template.ts).
`nearbyRooms` in [the exploration collection](../apps/server/src/adventures/nearby.ts)
distributes four short observations per hour across the available rooms.
Provide sixteen unique `[subject, finding]` pairs for a four-hour template.
Give each observation a payoff of its own: a worn spot on a toy, a repaired
handle or a letter someone never sent. Avoid puzzle vocabulary and
instructions to search again. An ordinary observation costs no roll.

Supply at least one more potential hazard than the duration in hours.
Each entry needs a visible subject, a `warning` that also makes sense
when harmless, and `inside` describing the discovery after interaction.
Use `interaction.verb` and `part` for a bridge, winding key or curtain.
For a trap write separate signs, an explanation of how it works, a
specific safe approach, a release and a failed-save consequence. The
cost belongs to the engine. A trap can be spent only once. Keep this
collection separate from the host journal's manually adjudicated traps.
`explorationOffset` rotates the hazards and their placement.

`trapProfile` in `packages/rules-engine/src/exploration-trap.ts` uses the
heroes present, including followers, on first exploration of each room.
The tier is `round((seats - 2 + 2 × (mean level - 2)) / 3)`, clamped
to 0–4. The number armed interpolates between `ceil(hours / 2)` and
`hours + 1`. Each site's rank determines whether it is armed. For a stable
party the following counts apply before players choose which sites to skip:

| Heroes / level | Tier | 1 h | 2 h | 3 h | 4 h |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 / 2 | 0 | 1 | 1 | 2 | 2 |
| 4 / 3 | 1 | 1 | 2 | 3 | 3 |
| 6 / 3 | 2 | 2 | 2 | 3 | 4 |
| 8 / 3 | 3 | 2 | 3 | 4 | 4 |
| 8 / 5 | 4 | 2 | 3 | 4 | 5 |

Base DCs are 10 + tier for active searches, investigation and saves,
11 + tier for thieves’ tools and 13 + tier for passive notice. Apply the
table difficulty modifier once. Impact damage ranges from 1d4 to 1d8 on
Standard and 1d6 to 1d10 on Challenging. A single hit costs at most a
quarter of maximum HP rounded up and always leaves at least 1 HP.
Story uses a one-minute delay on a miss. Alarms, sleep and tangles cost
in-world minutes; Challenging tangles can also deal damage. Describe
recovery during the delay. These temporary setbacks end before play
resumes. They don't spawn enemies or apply ongoing combat conditions.

See [the turn contract](story-turns.md#nearby-exploration) and
[the offline comparison](one-off-evaluation.md#traps-before-combat).

### Combat review

In flexible level-three templates, `reserveRosters[].preferredFor`
offers a same-count candidate for six heroes on Challenging and seven
on Standard or Challenging. Eight already face two suits of armor and
a sword. `reviewPreparedRoster` checks the authored enemy list and
considers the preference before the first battle, even if an optional
trap cost HP. It runs the full safety and opening burst checks with the
party's actual HP and remaining resources. A previous battle still rules
out the preference. Story, smaller parties and older saves without preferences
retain their original behavior. Named foes and unrelated proposals cannot
trigger swaps. A failed candidate falls back to the ordinary review and
then eligible safety reserves. Keep difficulty preferences out of the
ordinary reserve list. `route-combat.test.ts` covers the fallback.

Use `--review` with `route-combat-cli.ts` to exercise this path. Without
it the simulator uses the base roster. Live review requires at least
99%, 95% and 90% simulated wins on Story, Standard and Challenging,
plus separate death, severity and first-round limits. These per-fight
limits protect players in every encounter. Full success also requires
saving the entire rescue objective. Missing it can still leave a won
battle, a completed quest and a memorable ending.

`prepared-adventure.ts` stamps the selected enemy table's `rosterLevel`
on new flexible missions. `battle-mission.ts` uses that level and the
number of heroes to set the deadline. Enemy lists change in steps, so a
larger party can need more time. Changing HP, spending slots, and taking a
patrol never change the clock for a given table. `battleWarning` announces
the same deadline that `missionLayout` snapshots at initiative. Keep the
separate team bonus clearly labeled. An on-time victory or all timely
rescue tasks plus a victory saves everything. A win one round late or
some timely tasks saves part. Later wins with no tasks lose the rescue.
Older plans without the level keep their original clocks, and saved
battles use the existing `byRound`. Check `battle-mission.test.ts`,
`one-off-framework.test.ts` and [the results](framework-evaluation.md).

After a patrol, the victory panel highlights living heroes at half HP or
less. Before anyone answers the next automatic prompt, use **Open supplies**
to cast a prepared healing spell, spend other available resources or rest.
Live players control every expenditure. `--recover` opts into a rehearsal
policy that spends available first-level slots on the most injured heroes
first, stopping above half HP. It tries Cure Wounds, then Healing Word.
It never invents a caster, rest or slot. Missing healing can still leave a
recovery stop or a rejected roster. See [the evaluation](framework-evaluation.md).

## Release checklist

Run from `apps/server` with dependencies installed:

```powershell
node --import tsx --test test/one-off-framework.test.ts test/prepared-adventure.test.ts test/shared-actions.test.ts test/opening-round.integration.test.ts
$env:GUIDED_MATRIX='all'
node --import tsx --test test/suggestion-route.integration.test.ts
Remove-Item Env:GUIDED_MATRIX
```

Verify both arrangements, all durations, storage, party variants, wrong
answers, hints, bypass, refusal, duplicate submissions, mixed checks,
negative knowledge cases, split/reunion, resume and both endings. Include
a different setting in rule tests. Run workspace typechecking and a web
build from the root. Keep provider tests opt-in.

Report menu reachability, actual combat simulation, ending validation,
and human listening separately. A known-answer traversal cannot measure
whether a child can solve a puzzle. Record participation, knockdowns,
deaths, recovery stops, rescue grades and victories by size, difficulty,
level and route. Target full successes of 95–100% Story, 80–90% Standard and
65–80% Challenging. Never lower a safety gate to reach a target. Collect
anonymous pacing and fairness feedback before claiming family readiness.
