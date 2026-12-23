# New campaign prompts and seeds

**Status:** Prepared adventures, editable scenario templates and custom prompts are available. The structured creative seed below is proposed.

## From fiction to a playable campaign

`apps/server/src/narrative/authoring.ts` starts live generation with a private
short story, people, places, objects, rules and a chronological timeline.
Work backwards from the hook: why now, what changed, who could act, what did
they know, and what trace did that leave? Each event cites earlier causes.
The editor checks motives, custody, costs, obvious repairs and spells before
the author plans how the party can learn the story.

New live drafts must supply an initial owner, place and condition for each
important object. Changes cite events in order, including the new holder or
the place where the object was left. A firsthand account requires the
witness's presence in the event. Record ordinary solutions, magic and what
happens if nobody intervenes. The editor still needs to judge whether someone
could actually see or hear what happened.

Discoveries have a separate order. A party can see a broken wing before
learning what frightened the bird. An essential discovery cannot depend on
an optional one. The story and the discovery plan each get an initial draft
and up to three revisions. Unresolved defects stop creation before saving.
`scenario.ts` compiles approved material and retains the existing mechanical
checks and bounded repairs.

For generated one-offs, `draftPacing` keeps at most one physical deduction
per hour. Each unused slot becomes an investigation of the same duration.
With no devices the final arrival supplies the warning, a local inspection
and the confrontation choice. One-offs still require a final battle.
Prepared adventures retain their authored arrangements.

`narrative/playback.ts` records the first impression before revealing more.
It follows up to three eligible opening choices through the same observation
and memory code as play. A roll, travel or unsupported request stops this
sample. Separate readings cover a direct route using bypasses and a curious
route with observations and written evidence. Each sees the journey before
the decision, and each ending gets a separate reading. Only the alignment
review sees the private story alongside these impressions. It must cite
a passage per beat and assess voice, emotion, curiosity, pacing, agency,
payoff and originality. The later scenes are grouped excerpts.

Each puzzle also gets an isolated `device_reading` alongside the opening
review. The reader receives only the local arrival, public context and
control explanation. A missing goal, unclear operation or quotation absent
from those passages stops playback before the solution is shown. The
server checks that quotations exist; interpreting them still depends on the
reviewer. This adds one provider request per puzzle to live preparation.
This samples comprehension; it cannot prove every route, failed check or
custom spell works. Keep the separate play simulations and multiplayer tests.

### What changes because of the choice?

Two happy endings can give a town different traditions. Establish why the
difference matters before commitment and show it afterward. In new live
drafts, `narrative/authoring.ts` requires each resolution to list `unresolved`
central goals. Use `[]` for a future that protects them all. If any route
leaves a loss, at least one playable route must protect all those goals
together. It can take ingenuity, preparation or effort. Avoid erasing a loss
at dawn or spending the same resource twice.

Compile routes in resolution order. `narrative/playback.ts` compares each
reviewed outcome with the approved goals and checks a distinct quotation
from its aftermath. The reviewer judges meaning and reachability; the server
checks the references. `narrative.test.ts` covers equally happy futures and
competing losses. Older saved reports can omit `unresolved`.

`CampaignPlay.authoring` stores the accepted material, revision findings,
bindings and reader summaries in saves and host backups. Never use these as
evidence a player heard something. Mock fixtures and prepared adventures
skip live writing. Hollybrook has a versioned offline story and checked
bindings in `adventures/hollybrook.ts`; it has no synthetic reader ratings.
Older plans and other catalog entries can omit the report.

From `apps/server`, run `node --import tsx --test test/narrative.test.ts
test/nearby.integration.test.ts test/chatgpt.integration.test.ts` for the
offline editorial, persistence, custody and provider contract tests.

## Ready to play

For the authoring contract, runtime behavior, compatibility and release
checks, see [Authoring a prepared adventure](scenario-framework.md).

**New campaign** opens on **Ready to play**. Choose a **Campaign template**,
then review **Campaign length** and **Target session duration**. All prepared
templates are one-offs. Unsupported options stay visible but disabled. Switching
to a one-hour template resets a longer duration to one hour.

Nine Christmas templates support **1–4 hours** and levels 2–5 for 2–8 players.
Level 3 is the default. For a
returning group, **Use alternate puzzles** changes the mechanisms and clues
while keeping the story and its endings. The original *The Christmas Star
That Sneezed* supports one hour only. Click **Load adventure** to start. For a new story, choose
**Generate a campaign → Scenario template → Christmas** or **Custom scenario**.
The two modes keep separate duration, level and party settings. Only the
generated mode sends the editable brief; prepared selections send a catalog ID.

The [one-off builder](../apps/server/src/one-off-framework.ts) takes private
[story content](../apps/server/src/adventures/christmas-stories.ts), duration,
mechanism selection and reviewed rosters. It builds a regular scenario; no
runtime branching on story names is needed. `draftPacing` supplies the same
beat indices to generation and the builder. The puzzle compiler owns evidence,
answers and costs. Three and four hours add a negotiable patrol guarding
one exit. The final battle gates both choices. Only solving the final
mechanism raises cover. Changing the roster table requires rerunning the
engine review for both encounters.

For a new story, write a sensory detail for the first trail, the
sentries' challenge and a first-person account the keeper can safely
say on arrival. Check that all three make sense before and after an
optional rescue. Patrol dialogue should ask for the heroes' purpose and
reflect the defenders' motive. Avoid inventing entry conditions such as
weapon deposits or passwords: players reasonably try to satisfy them.
Give a speaking bystander a local role and limits on what they know.
For example, a noise behind a wall should not become an unplanned
confession by someone who has never appeared at that location.
Declare stable reading aliases on the same observation
and list only branch subjects that cannot change the document in
`readableAfter`. A new landmark must be local to that observation.

The builder marks each expendable backup with `brokenSpare`. Only use
this for immediate breakage that cannot affect either prepared ending.
`preparedEnding` requires matching recorded costs and witnesses for
every broken spare. It recalls the loss alongside the chosen outcome;
other costs, pending promises and older campaigns without this field
retain live endings after bypass. Check both outcomes with every
backup spent and with missing or contradictory evidence.

Run `node --import tsx --test test/one-off-framework.test.ts` from `apps/server`
to check both arrangements, route gates, clue readings, accepted bypasses,
saved plans, battle warnings and objective commands. These tests do not
measure actual play time or prove that a human listener finds a clue fair.

User-written briefs still use the live writer and independent rehearsals.
Both paths pass through `preparePlan` and `readyScenario` before persistence.
`routeProblem` checks for an accessible path to each advertised beat using
the same `travelObstacle` rules as live play. A connected map can still
put a bridge control across its own locked bridge. The test uses the glass
workshop and checks that a second, accessible path fixes the problem.
The rehearsal assumes success at each earlier beat and discards its
temporary state. It does not require players to follow that itinerary.
`readyScenario` checks the final spoken outcomes after repairs and builds the
interaction and puzzle vocabularies. A checked custom lobby can be reused via
the private backup workflow below. It does not become a public catalog entry.

In **New campaign → Ready to play → Campaign template**, choose **The Glass That Remembered Stone**. Allow about an hour for 2–4 characters at a single level from 2 through 4. The opening uses adult story language. Leave mood and setting blank for local preparation. Live narration still uses the table's normal provider.

With a preference such as “a playful winter morning”, the [loader](../apps/server/src/prepared-adventure.ts) sends only that preference and two lists of public labels to the configured model. It accepts nullable indices into authored details. Missing or invalid selections keep the corresponding original text. Mock mode, provider failure and timeout (12 seconds) leave the original intact. Only the setting, tone, world introduction and opening scene can change. The lobby saves the resulting opening and full plan, so a resume or import needs no new selection.

### Preparing another definition

Keep public metadata in `PREPARED_ADVENTURES` in shared code. Register the private [scenario](../apps/server/src/adventures/remembered-glass.json) and [variants](../apps/server/src/adventures/remembered-glass.ts) in the server library. Author the discoveries, negotiation limits, branch commands, follow-ups, puzzle moves and costs, battle prerequisites, objective evidence and ending images together. Avoid fixed enemy counts in narration. Supply a roster for each combat index, level and player count; the requested minimum becomes the base roster. Run `node --import tsx --test test/prepared-adventure.test.ts` from `apps/server` to check encounter simulations and the example's branch outcomes, reversible attempts, priced exit and ending gates. These checks cover prepared actions. Novel approaches still require live adjudication.

For generated one-offs, `STORY_PREP_MODEL` selects the author and `STORY_PREP_REVIEW_MODEL` selects the reviewer (defaults to the author). Unset both to retain provider defaults. These overrides leave live play, optional flavor, simulated players and independent grading unchanged. Earlier combat encounters can declare `prep.passage` for a single onward exit negotiable by persuasion alone. Describe the defenders, motive, boundary and DC; conditional bargains stay with the DM. The required finale cannot grant passage.

### Prepare a private backup

Save this as `brief.json` at the repository root:

```json
{"preparedAdventure":"remembered-glass","oneOffHours":1,"levelRange":{"min":3,"max":3},"partyRange":{"min":2,"max":4}}
```

From the root in PowerShell, run `npm run prepare:one-off -w apps/server -- "$PWD/brief.json" "$PWD/lobby.json"`. Choose a new output filename. For a generated one-off replace `preparedAdventure` with a `scenarioPrompt` and configure a provider. Explicit `DM_MODE=mock` allows a sample. Keep the backup private: it contains solutions. **Import backup** creates an independent waiting room with fresh credentials each time.

For [evaluation](one-off-evaluation.md), use a separate frozen `{scenario,plan}` file. From `apps/server` in PowerShell:

```powershell
$env:STORY_ADVENTURE="remembered-glass"
$env:STORY_PARTY_SIZES="2,3,4"
$env:STORY_PLAN_OUTPUT="glass-frozen.json"
node --import tsx src/story-simulation-cli.ts --prepare-only
Remove-Item Env:STORY_ADVENTURE, Env:STORY_PLAN_OUTPUT, Env:STORY_PARTY_SIZES
```

This uses level 3 by default. Set `STORY_LEVEL` to freeze another level. Use one source at a time; clear seed and plan inputs before selecting an adventure.

## How generation works today

The [New Campaign form](../apps/web/src/components/NewCampaign.tsx) starts with a random pick from the [scenario template library](../apps/web/src/components/campaign-templates.ts). Each template supplies an editable setting, atmosphere, and opening hook. **Surprise me** switches to a different template. **Custom scenario** uses a free-form prompt and lets the host leave setting and atmosphere for the model to infer. Both paths collect a campaign length, player range, and optional title. The host's display name is saved separately and is not part of the creative brief.

[`generateScenario`](../apps/server/src/scenario.ts) sends the brief, length-specific scope, and party-size requirements alongside system instructions for writing a public introduction and opening and a complete private blueprint. The system instructions also supply the supported monster catalog. The server checks the structured output and can request one fresh draft with validation feedback before reporting an error. The campaign and pending opening are saved after generation succeeds. There is no separate creative seed today; repeated live requests with the same brief rely on model variation. [Mock mode](../apps/server/src/mock-scenario.ts) uses the fixed Drowned Lantern adventure for repeatable tests.

New blueprints also prepare spoken geography, local hazards and sight lines, NPC knowledge and misconceptions, personal opportunities keyed to character aptitudes, and mysteries with at least three distinct sources. Each branch links a decision to a later area and specifies consequences for success, failure, negotiation, delay and departure. These fields are optional when loading older saves.

During generation, four separate `puzzle_audit` requests solve the spoken puzzle in their own words. Two see setup, orientation and clues alone; one also gets the notice hint, and one gets both notice and compare. None receives action labels, move effects or the intended solution. A separate reviewer compares their answers with the solution and checks the evidence, cost of alternatives and hint spoilers. All four must solve it, both blind listeners must rate it fair and moderate, and there must be no confirmed defects. Otherwise the puzzle goes back for repair. Set `STORY_AUDIT_METRICS=1` to log blind success rate, first successful hint level and missed reasoning. The trials use different prompts with the same configured provider.

Prepared control sequences can be narrated locally from their ordered operations and exact feedback. A reversible socket preview can include `demonstration` for a wrong handle pull on a freely resettable practice device. Missing settings on older devices can prompt clarification without moving the controls. A delayed bypass can name a `pendingCommand` that only a later confirmed objective by that player fulfills. New player-earned objective records link to the original submission, actor, revision and spoken result. Older saves can still load without those fields.

### What the runtime narrator receives

New plans include a dramatic purpose per area (goal, obstacle, pressure, evidence, choice, departure, completion and consequence), sensory details, and an NPC agenda (fear, belief, offstage action and leverage). The runtime packet includes local agendas and mechanisms, nearby places, the active milestone and recent references. A private `consult_scene` lookup handles detours. Older plans still load without these fields.

The [scene notebook](../apps/server/src/story-memory.ts) saves short excerpts of public narration with the witnessing seats. `ask_player.story` batches goals, dangers, facts, action outcomes, character knowledge, NPC reactions, journal updates, nonfinal milestones and puzzle evidence alongside the next question. `start_combat.puzzle` carries a puzzle-to-combat transition. The server checks excerpts against the outgoing prose, keeps split groups' notes separate, and remaps seats on import.

Each public hero action has an ID that follows it through checks, interruptions and deferred work. Completed actions stay complete through later rolls. The DM supplies an indexed status and result excerpt in the decision batch or `record_outcomes`. Recorded checks require the matching success or failure. Missing outcomes get one recovery pass without mechanical tools. A verbatim public opening fact or prepared sensory sentence can stream and start audio preparation early. Consequential prose and illustration cues wait for validation. The checks verify references, recorded roll dispositions and excerpts; they do not prove the meaning of arbitrary prose.

Split groups receive separate messages at each handoff. Neither group’s private narration goes to the public journal, shared speech or illustrations. The host can inspect both messages, but the read-aloud reminder uses the current seated party as its audience. After a pause of at least 30 minutes the resumed session includes up to three spoken recap parts.

The [story state](../apps/server/src/story-state.ts) keeps current world facts separate from what heroes witnessed. Prepared developments fire once on departure, return, a puzzle outcome or crossing a campaign-minute threshold. Only the campaign clock counts, not model latency or time spent discussing options. A prepared ending route can depend on a discovery, a settled puzzle or a development that has not happened yet. The table reminder uses witnessed notes and public journal information without calling a model.

For a required one-off battle, `start_combat` identifies the finale explicitly. Only an engine victory for that encounter unlocks successful completion. The checkpoint and journal use the same gate, including corrections after defeat. Where routes exist, success requires the original eligible route index and a quoted result. Failure, abandonment and partial victory (main objective lost, lesser goal saved) remain distinct. Previously completed saves retain their endings.

New puzzles have a spoken orientation and an ordered [move table](../apps/server/src/story-puzzles.ts). Each step has one standard advance, a reversible test and distinct responses. Reset returns to zero; bypass requires a cost. The server matches clear manipulations locally, checks area, step order, intent and feedback, and persists the physical setting across groups. Creative alternatives require separate causal evidence. Language matching is heuristic. Assistance stays with witnesses. `notice` draws attention to something observable; `compare` helps players connect evidence. Older saves can still use their clues, solution and fallback.

The server builds a [private turn brief](../apps/server/src/turn-brief.ts) from the current viewpoint, journal, milestone and puzzle records. It pairs submitted actions with their recorded checks and selects tools for the current phase, prepared spells and ongoing effects. This needs no extra model request. The brief is a reference: a prepared clue or encounter is not evidence that the heroes have found it. After a long fight, the DM also receives the last two public story beats outside combat if they have fallen out of recent history.

The [local director](../apps/server/src/story-director.ts) ranks current facts, recent setbacks, contributions and personal opportunities. It distinguishes player deductions from confirmed discoveries and selects witnessed consequences for the epilogue. World versions, character discoveries, actions, relationships and callbacks persist beyond the recent conversation window. A previous visit is not evidence of anyone's current position. Branch effects start as private world changes until observed.

For a new prepared ending, a confirmed direct player action or explicit host command in the final area must match a route objective. Quoting the result alone cannot unlock it. Combat challenges (escape, protection or holding out) have separate outcomes from victory. The engine supplies consequential combat prose. Split-scene messages, combat logs and treasure follow their audiences; only public drafts can reach the shared stream.

Unambiguous solo reversible tests with prepared narration and eligible preplanned checks can skip the narrator request. New areas can also prepare `observations`: fixed, visible landmark details with aliases and a follow-up decision. A matching first inspection can run locally. A changed landmark, an active danger, a split party, an outstanding action in the scene or a repeated inspection goes back to normal adjudication. The private observation list is omitted from ordinary scene packets.

Alternative puzzle solutions must connect the submitted method to the required physical elements and exact observable result. A local priced bypass requires a commitment to the specific alternative and its cost. Quoted, negated or conditional commands should be clarified before a consequential change. These checks use language heuristics; the separate review remains useful for missed implications and continuity errors.

For a short turn the narrator can point `ask_player.story.outcomes[].quote` and other story notes (except puzzle evidence) at a zero-based spoken paragraph. Audio clips within one paragraph count together. The server expands the reference before checking attribution and roll results and saves the spoken text. Exact excerpts are still supported for longer paragraphs or separate results in one paragraph.

Prepared interactions can also cover reading, harmless tests, factual questions, witnessed recall and collection of an explicitly available narrative prop. Consequential actions use the full context. A finished attempt does not establish an objective: the chosen command, observable result, roll, location and applicable prerequisites must agree. An unfinished action survives departure. Its owner can explicitly submit `Cancel <original action>` to withdraw it. A pending roll uses the roll controls.

Use several equivalent imperative commands for each objective. A matching command identifies intent; it does not prove success. Narrate the acting character, completed action and object before the prepared result. Conditional or ambiguous requests need clarification from the acting seat. For a courier, `requestAreas` permits the request outside the primary area; `dispatch.commands` and `dispatch.result` distinguish a promise from departure. A dispatched courier fulfills the commitment on arrival in `affects`. Commitments retain their witnesses across reloads.

To direct a non-victory conclusion as host, use **Abandon the quest**, **End the quest in failure**, or **End the quest with partial success**. A recorded final battle defeat can also authorize failure. An ordinary setback or player suggestion is insufficient.

### Interrupted turns

SQLite records pending story turns alongside submissions, then records reported tool results and the validated delivery. On startup or after an interruption the server checks the message ID, delivers saved validated narration once, or preserves the action and available roll history with a pause notice. An outstanding planned check may reopen. Recovery does not replay mechanical tools to reconstruct missing prose. Restarting the story clears its pending turn.

### Replay a story

Puzzle reviews can trigger a focused repair before play. A wording problem revises the spoken setup, clues, orientation, proof excerpt and hints. A trivial or unbalanced mechanism can instead be redesigned in place. Its area, title and index stay fixed so other campaign references remain valid. Both repairs go back through structural validation, all four listener trials and grading before acceptance.

Run `npm run simulate:story -w apps/server` from the repository root. This replays fixed, adjudicated beats in memory and prints JSON lines. A failed check, a split party, a changed promise or object, a bypass, a premature victory claim and a long combat exercise continuity. The summary counts missing actions, contradictory or disclosed facts, unauthorized endings, repeated puzzle prompts, rules jargon and repeated decisions. A violation sets a nonzero exit code.

Add `-- --live` to send synthetic player intentions through the configured ChatGPT or OpenAI provider. The model chooses how to resolve them, requests checks and records evidence. The harness supplies locations, prepared physical responses, the requested die result and the long battle outcome. It restores between puzzle attempts and checks four ending branches separately. Add `-- --live --grade` for a separate model review of clarity, fairness, engagement and continuity. Both options make real provider requests; `-- --table` instead runs the HTTP and event-stream scenario with a scripted provider and isolated database.

The grader also scores intent, participation, agency, uncertainty, payoff and spoken solvability, with examples and unsupported facts. Set `STORY_GRADER_MODEL` to choose a different model for this separate request. The simulated narrator has a narrower tool set than a full table; check the HTTP scenario separately.

Use `-- --autonomous` for a separate player model (`STORY_PLAYER_MODEL`) choosing from recent public history, public suggestions and available exits. The scenario quest is labeled as the opening invitation. Until victory, the player retains the first public warning and its location even after leaving the scene. `STORY_PLAYER_TURNS` defaults to 16 (1–300). The harness handles movement, rolls and simulated battles. It checks narrated outcomes against a serialized campaign after each accepted turn and requires a closing checkpoint. HTTP tests separately exercise persistence and delivery.

- `STORY_PROFILE`: `cooperative` (default), `curious`, `cautious`, `impatient` or `disruptive`.
- `STORY_PARTY`: `martial` (fighter/rogue, default), `mixed` (fighter/wizard), or `casters` (cleric/wizard). In matrix mode, `STORY_PARTIES=martial,mixed,casters` runs each profile, seed and plan with all three parties.
- `validationRate` measures accepted narration. `fulfillmentRate` counts only resolved submissions and successful rolls. `inputTokensPerFulfillment` includes the cost of refusals, repairs and unfinished turns in its numerator and is null when usage is incomplete or nothing was fulfilled.
- `STORY_ENDING`: `open` (default), `failed`, `abandoned` or `partial`. The last three are directed tests: the simulated host authorizes the requested ending after a hero proposes conceding.
- `npm run simulate:story -w apps/server -- --autonomous --generated --grade` generates a new one-hour campaign, plays it and requests an independent review. Change `STORY_SEED` for each setting. Use synthetic prompts; generation, play and grading use real provider requests.
- `--matrix` in place of `--autonomous` runs all five profiles sequentially, each with fresh state. With `--generated` the five runs share one generated plan so their choices are comparable. The command fails if any run fails.
- `STORY_COMBAT_SEED` (default 42) controls battle randomness. For a matrix use comma-separated `STORY_COMBAT_SEEDS` and semicolon-separated `STORY_PLAN_INPUTS` paths. Each combination runs all five personalities. The model and exploration checks remain stochastic. Combat uses the party-size roster and records HP changes during each hero's turns, end conditions and resource spending. Choosing cover requires witnessed evidence. Choosing commitment permits early spending; the combat policy controls individual actions.
- `npm run simulate:story -w apps/server -- --live --benchmark` adds quality gates. Replace `--live` with `--autonomous` or `--matrix` for player-driven runs (default 100-decision **limit**, not a mandatory campaign length). `--grade` and `--benchmark` run a separate listener on public narration, party questions and unrestricted suggestions. `beforeCommit:true` means the listener's transcript ends immediately before the first public solve; otherwise it includes the full public history. The benchmark fails on violations, incomplete campaigns, any of the ten grader ratings below 4, encountered puzzle solvability or clarity below 4, at least 10% multi-request turns, at least 1% unresolved routine actions, or all-turn median ≥3 s or p95 ≥8 s. Routine actions are recognized follow-through requests with no planned or recorded check. Deferrals and partial results count as unresolved even when the decision was valid. These are simulation thresholds, not browser measurements.
- Set `STORY_PLAN_OUTPUT` to a new private file path with `--generated` to retain the reviewed synthetic plan before play begins. To repeat the evaluation without regenerating, set `STORY_PLAN_INPUT` to that file and omit `--generated`. The file contains hidden campaign material, including puzzle solutions.
- Add `--playable` to a graded run for a fresh listener trial per encountered public puzzle, including recognized moves whose narration stalls. The listener gets the public transcript up to commitment or the end of an unfinished attempt, then up to seven commands from neutral. It can use prepared controls and explicitly free written sources. The benchmark requires a reversible test and a solve. This measures execution separately from deduction and costs up to seven extra provider requests per puzzle, outside narrator timings.
- `--seats` adds a separate blind review per participating seat and puzzle, cut before a solve or bypass. Each sees only shared and addressed narration, questions and eligible suggestions. This tests the simulated audiences, not browser rendering.
- `decisionsByKind` counts player decisions including travel and combat outside narrated submissions. `blockedFights` records premature battle requests. Two consecutive requests blocked by the same outstanding prerequisite end the run with `blocked-fight-loop`. An evaluator exception sets `gradingError` and fails the run while preserving the gameplay summary.

Run `npm run test:e2e -- --grep "story timing"` against the built web app. Set `STORY_AUDIO_TEST=1` for local speech synthesis and playback. `STORY_LIVE_TEST=1` uses a synthetic opening and the configured live narrator for the player's answer; otherwise the DM is mocked. `story:submission` measures submission to resolving, `story:decision` submission to the next decision frame, and `story:audio-ready` the audio request. `story:first-render` measures from click to the first frame containing new rendered DM prose. **Sync first line to speech** defaults to on. Set `STORY_SYNC_TEST=0` with audio enabled to test the optional first-clip preview. The scripted 100-action test follows an evacuation, a courier and a final choice through repeated reloads. The 300-turn SQLite test reports save p95, maximum brief characters and serialized save bytes.

Compare `requests`, reported token counts, `firstProviderTextMs`, `validatedMs` and `durationMs`. Each live beat lists rejected tools and reasons. The summary separates local, single-request and multi-request turns. `medianValidatedMs` includes successful local turns; `medianProviderTurnMs` excludes them. Neither includes failed validation. Provider text can arrive well before release. For real table timing, inspect `performance.getEntriesByType("measure")` in the playing browser: `story:first-text` measures receipt of released prose, `story:first-audio` the first playback start during resolution, and `story:turn` the resolving interval. These do not measure device speaker latency. Set `STORY_SYNC_TEST=1` alongside `STORY_AUDIO_TEST=1` to test synchronized reveal.

`medianAllMs`, `p90Ms`, `p95Ms` and `worstMs` include failed narrated turns. `medianRecoveryMs` starts at the first rejected tool on subsequently validated turns. Requests and reported input tokens per turn exclude the autonomous player, grading, introduction and closing checkpoint. Browser runs attach `story-timing.json` with captured and missing milestones even when an assertion fails.

`elapsedSessionMs` includes play and the closing checkpoint, excluding plan generation and grading. Autonomous `medianDecisionCycleMs` and `p95DecisionCycleMs` include player deliberation, travel, combat and introductions. `packetCharacters` reports ChatGPT request section lengths, not token estimates. Incomplete usage reporting makes `inputTokensPerTurn` null. `outcomesByStatus` counts each action at submission; `openActions` shows the outstanding ledger at the end. `missingExpectedEndings` distinguishes rejected expected results from unauthorized successes.

`validationRate` measures accepted turns without violations. `fulfillmentRate` counts resolved or successful submissions divided by all submissions, including refusals, failed rolls and deferrals. A pending effect linked to a later action stays pending in the original submission count but closes in the ledger.

Autonomous summaries include the combat seed and `termination`: the saved ending, a confirmed defeat, a rejected checkpoint, a combat timeout, an invalid turn, or an unfinished run. A matrix forwards `--playable` and `--seats` to each graded campaign. `--grade` reports independent ratings and trial results; only `--benchmark` enforces their thresholds. Each `matrixRun` records the child exit status, elapsed time, input hash, revision and working tree status even when a provider exception prevents a gameplay summary. Use a clean pinned checkout for comparisons.

With personal read-aloud enabled, the browser asks the server to load the speech model when resolution starts. That request contains no story text. For a cold/warm comparison, start a fresh server and add `--repeat-each=2 --workers=1` to the timing test. The second run shares the server's model and clip cache, so repeated identical prose can be a cache hit.

Audio responses include `Server-Timing` with the clip source (`cache`, `shared` or `render`). For generated clips, `queueMs`, `modelMs` and `synthesisMs` describe the original job, not the remaining wait for a shared request. Model time measures waiting inside the worker; synthesis includes WAV encoding.

New checks can specify matching `commands` and `coverAt` for a sheltered approach. A unique match to the submitted action, skill, base DC and area binds the roll to that challenge. A success grants automatic starting cover for one encounter in the specified area when the whole group witnessed the benefit. Prepared combat layouts apply in simulation and at the table. Previously saved plans still load without these fields.

### Interpreting a campaign evaluation

Run the same synthetic plans with fresh memory per player profile. For example, in PowerShell:

```powershell
$env:STORY_PLAN_INPUTS = 'D:\private\rail.json;D:\private\glass.json'
$env:STORY_COMBAT_SEEDS = '17,29'
$env:STORY_PLAYER_TURNS = '100'
npm run simulate:story -w apps/server -- --matrix --benchmark
```

This starts 20 provider-backed campaigns. Compare `playerDecisions` with `turns`: travel, combat choices and concessions are decisions but do not each generate a narrator sample. Check `reachedEnding` independently of `battleWon`. A valid defeat has a recorded outcome and a persisted closing checkpoint. Reaching the turn limit without a checkpoint fails even if every individual exchange validated.

Use the listener's cited evidence to check what was knowable before each commitment. A high listener score with a stalled campaign can mean that the evidence was sufficient but the table failed to interpret a command. Keep failed transcripts in the sample. A scripted endurance test, an isolated combat trial and an autonomous campaign answer different questions.

## Build the creative seed

Treat the host's brief as the source of truth. Preserve any concrete details it sets, including an explicitly requested familiar trope. Use a versioned, hand-authored catalog to fill open creative slots. Each catalog entry should describe something the model can put into a scene.

| Slot | What it adds | Example ingredients |
| --- | --- | --- |
| Opening place and activity | A place where people are already doing something | Pilots trading shift tokens at a ferry terminal; riggers testing rescue lines on a skybridge |
| Local rule | A feature of the setting that affects an action or a route | Lift cables carry weight only while bells ring; roads across a salt flat survive only while shaded |
| Pressure | A visible change and what happens if it goes unchecked | A relief convoy is about to lose its crossing; a disputed gate closes at the next tide |
| Competing needs | Two understandable demands on the same resource or decision | A clinic needs the lift for patients; the harbor needs it for fresh water |

1. **Start with the validated brief.** Choose a fresh server-side random key per creation request. Keep the same key and resolved ingredients for that request's validation retry.
2. **Sample eligible entries in a fixed slot order.** Use a seeded sampler and stable entry IDs. Tag entries by compatible settings and scale, and filter out conflicts with earlier picks. Keep some setting-neutral options. If nothing fits, omit the slot and let the model fill it from the brief. Free-form briefs won't always map to catalog tags; treat picks as suggestions and tell the model to discard any that contradict an explicit host detail.
3. **Connect the ingredients.** Ask the model to show how the local rule causes or complicates the pressure, and why the competing needs lead to different plausible actions. Aim for one strong distinctive rule with consequences. A one-off can revolve around one decision and its aftermath; a longer campaign can revisit the same rule at different sites or with different factions.

A template's prefilled values are part of the brief once submitted. The seed generator should work with repeated settings and tones as well as with new ones. For a custom scenario, treat concrete details in the prompt as part of the host's brief.

### What the seed reproduces

Use **seed key** for the random input and **creative seed** for the resolved ingredients. Given the same validated brief, seed key, and catalog/sampler version, the server should pick the same ingredients. That does not guarantee identical model output, even with the same model configuration. The saved campaign remains the source of truth for play and restore.

For troubleshooting and comparison, propose saving optional host-only generation metadata with the plan: the seed key, catalog/sampler and prompt versions, provider/model identifier when available, and selected entry IDs and resolved text. Older campaigns and mocks can omit it. If included in host backups, restore it as metadata alongside the saved plan. A user-facing seed input is unnecessary for the first pass; a development override is enough to replay ingredient selection.

## Assemble the prompt

Keep the existing structured response and validation path. Add a stable instruction block to the system prompt and a creative seed block to the request-specific brief.

**System prompt addition:**

> Honor the host's setting, tone, and explicit premise details. Use the creative seed where it fits; discard any ingredient that conflicts with the host's brief. Show one distinctive feature of everyday life through something people are doing. Make that feature matter to a route, risk, objective, or decision. Start in a place where the problem is already visible and give the party at least two plausible ways to respond with different consequences. Ask one open question without requiring either choice. Keep hidden causes and future revelations in the private plan.

**Request prompt order:**

1. **Host brief:** title and premise when supplied, setting, and tone, serialized as data.
2. **Creative seed:** labeled ingredients as data. Send the resolved descriptions; the random key and catalog metadata are for the server.
3. **Scope and output:** existing act and content counts, party range and roster sizes, and public opening/private blueprint requirements.
4. **Validation feedback (retry only):** append the failed fields or checks and ask for a complete corrected draft with the same brief and seed.

Keep the existing constraints on connected areas, independent ways to learn essential clues, endings reachable without optional content, and supported encounter rosters. In the opening, show the place and the immediate problem before asking what the party does. An inn or missing person can work when it belongs to the brief; avoid reaching for either as a default.

## Example: same brief, different campaigns

**Brief:** Floating city above an endless storm · heroic and hopeful · one-off · 3–5 players · no premise supplied.

| Seed | What players see | First decision |
| --- | --- | --- |
| Rescue lines on a skybridge; bells keep lift cables taut; the emergency clapper cracks; a clinic and a water crew both need the lift | Patients are halfway across when the bell skips a beat. The water crew has a spare clapper, but mounting it on the bridge means their supply platform will lose its lift. | Help secure the patients in place, negotiate for the spare, or find another way across before the next missed beat. |
| Rooftop kitchens packing meals; tethered kites mark safe air corridors; a gust tears the last route marker loose; pilots need it for both a relief flight and an evacuation | A marker kite snags on a chimney below the kitchens. Two pilot crews can see it, but each needs it in a different corridor before the gusts return. | Recover the kite for one crew, try to mark another corridor, or find a way to combine the trips. |

These are planning sketches. The player-facing opening would show the stakes in plain language and end with a question such as “What do you do before the next gust?”

## Evaluate before changing the defaults

- **Check selection separately from writing.** Replay a fixed brief and key under the same catalog version and compare selected IDs. Simulate a validation retry and confirm that only feedback changes. Exercise missing, narrow, and unusual premises, including one that explicitly requests a familiar opening.
- **Compare batches with the current generator.** Start with six different keys for the default brief and six for a contrasting setting and tone, and compare against equally sized batches using the current prompt and the same provider/model settings. Label each opening by starting activity, source of pressure, first decision, and stakes. As an initial target, look for at least four distinct first-decision situations per six-draft batch. Renamed locations or NPCs do not count.
- **Review fit and playability.** Can a reader explain what makes the place unusual, what needs attention now, and two ways to act? Does the distinctive rule change a later route, encounter, or outcome? Check fidelity to the host's brief, spoiler boundaries, and whether stakes and scope fit the intended length. Include at least one long-campaign sample to check continuity through the finale.
- **Track generation cost.** Compare validation failures, retries, and end-to-end creation time against the baseline. Keep the initial seed selection local and retain the existing generation call and validation retry.
