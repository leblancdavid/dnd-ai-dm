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
| The Glass That Remembered Stone | `remembered-glass` | 1 hour, levels 2–4, 2–4 seats | Standalone blueprint; some ordinary suggestions need generation |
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

Start with the `AdventureStory` type. The following fields work together.
Keep every claim safe at the earliest turn when it can be spoken.

| Author supplies | What the players should experience |
| --- | --- |
| `places`, `introduction`, `shortWorld`, `scene`, `hook`, `quest` | World, community, reason to be present, a visible change and a reason to act. No private explanation. |
| `atmosphere`, `journey`, `trail`, `stage`, `reactions` | A sensory arrival, a recognizable landmark on the way back, and a reaction to a specific action. Keep atmosphere out of routine receipts. |
| `witness`, `gesture`, `keeper`, `voices`, `thanks` | Each speaker has a local role, first-person account and distinctive voice. Use `{hero}` for witnessed credit. |
| `truth`, `trace`, `record`, `note`, `evidence`, `discovery` | A private cause supported by public sources. Allow travel without passing an optional check. |
| `lead` | Visible object → free finding → detail → optional Perception success or setback. A miss cannot erase the free finding. |
| `curiosity`, `followUp`, `sideDetails` | An optional discovery unlocks an inspection and a question. The opening must make its subject visible. |
| `finale`, `symbols`, `landmarks`, `tune` | A spoken deduction using two readable sources. `story-key-bank.ts` compiles controls, evidence, hints, solutions and bypass consequences. |
| `patrol`, `foe`, `foes`, `threat`, `alarm`, `mission` | A credible reason to negotiate, a distinct unavoidable threat, a timed rescue with actions and saved/partial/lost consequences. |
| `choices`, `loss` | Two distinct controls with price, exact result and later consequence. Explain the trade before commitment. Preserve defeat and retreat. |

Example for a different setting: a ferryman points to a wet tally board.
Reading it reveals a missing crossing. Inspecting the rope reveals blue
fibers, unlocking a question about the sailmaker. Perception can identify
a knot; a miss still leaves the ferry route open. The party can persuade
the harbor watch or fight. The final choice might flood a dry dock to save
the ferry or preserve the boats and wait for low tide. A hero who stayed
on the opposite bank cannot claim to have inspected the fibers.

## Runtime contract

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
* `privateTo` protects knowledge. `shareSceneNarration` allows public split
  scenes to be heard together. Preserve legacy private messages; new private
  player actions are disabled. Ownership labels default to transcript only.
  Replay is local, interruptible and must never resubmit an action.
* Solving the last flexible station earns half cover and one rescue round.
  Bypassing it breaks a spare and forfeits both. Both endings require victory.
  The engine owns dice, initiative, damage and mission progress. `tools.ts`
  reviews the actual party before combat. Keep advertised enemy counts and
  use only authorized reserves. `story-state.ts` checks the objective receipt
  and audience before the epilogue. Recall only witnessed costs and help.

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
level and route. Target ordinary wins of 95–100% Story, 80–90% Standard and
65–80% Challenging. Never lower a safety gate to reach a target. Collect
anonymous pacing and fairness feedback before claiming family readiness.
