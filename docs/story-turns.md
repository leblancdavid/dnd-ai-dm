# How the server resolves a story turn

The live server, simulator and replay tests share the rules for adjudicating
submitted actions and applying their consequences. Files below are in
`apps/server/src`. The live adapter is `index.ts`; the autonomous adapter is
`story-simulation-cli.ts`. `story-replay.ts` evaluates saved inputs offline.

## Where to change behavior

| Question | Owner |
| --- | --- |
| Who submitted the action, who witnessed it, and which checks have already happened? | The adapter supplies the round, party, viewpoint and progress. `story-adjudication.ts` derives actor names, eligible inspections and settled puzzles. |
| Which control did the player choose? | `story-puzzles.ts` resolves the target and prepares a move. `story-route.ts` checks access and material prerequisites. |
| Is an NPC here, and who witnessed their last move? | `story-presence.ts` reads the latest physical record and prepared starting location. `story-director.ts` applies additional scene and disclosure restrictions. |
| Can the proposed outcome become a fact? | `story-adjudication.ts` checks action ownership, checks, benefits, objective requirements, narrative citations and coverage. `story-memory.ts` validates individual story notes. |
| Which changes survive into the next turn? | `rememberScene` builds the outgoing scene. `story-effects.ts` applies action records, custody, passage, benefits, preparation and branch effects to the working narrative. |
| What gets published or saved? | The live adapter owns the turn journal, SQLite transaction, audience-specific delivery and recovery. The simulator records observations for independent review. |

## Order matters

1. Build `storyAdjudication` from the state before narration. Use the same
   state for simultaneous actions. After a roll, rebuild from the recorded
   result. An unsaved proposal cannot supply evidence for another action.
2. `prepare()` can return a local physical move for one eligible action.
   Resolve a device name across the room before considering its setting.
   Two devices with the same short name still need clarification when only
   one is ready. A missing prepared move grants no permission to narrate success.
3. `bindDecision` joins a prepared result to the spoken response and merges
   staged receipts by action index. `assess` checks the proposal. `missing`
   reports uncovered submissions separately so the host can retain completed
   work during recovery. Replay assesses exactly what was logged and never
   inserts a missing result.
4. Apply `applyRoundEffects` once to the working narrative. A pending check,
   combat interruption or incomplete turn can retain receipts. Only a complete
   round can grant passage or advance a branch. Passage uses the obstacles
   settled before the action; preparation uses the resulting mechanism state.
5. Evaluate the ending and any outstanding commitments before publishing.
   The live adapter also handles host commands, scene handoffs, combat events
   and closing narration. These remain separate from the replay harness.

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

## Remaining boundaries

Some facts still depend on interpreting prose. For example, `locationEvidence`
classifies cited sentences, and negotiated passage still depends on the
wording of the grant. Existing saves with an unknown destination remain
unknown. A new sighting cannot restore someone who actually left.

The next incremental change should give passage a structured proposal with
the granting party, affected edge, witnesses, conditions and action ID.
Validate it against the encounter and check result before narration. Use
the same recorded grant for travel and confrontation decisions. Keep the
actual traversal separate so permission alone cannot move people or cargo.
Apply that pattern to commitments once passage has multi-turn regression
coverage. Any new persisted field needs a shared schema and tests for older
saves, exports, reconnects and restricted audiences.
