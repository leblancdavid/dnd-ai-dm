# AI Dungeon Master review 8 — e166768

**Assessment: 7.5/10.** The scripted scenario is clearer and uses about 21% fewer input tokens per turn. In both autonomous replays, players understood more than the game could execute. Neither reached combat. The highest priority is to establish events independently of narrator prose.

## Evidence

One live 13-turn script, four scripted ending checks, two synthetic saved campaigns with 36-decision limits, isolated server checks with schema reload, and a combat sweep. Graders used separate requests, not necessarily different models. Live runs overlapped; latency is indicative. The two older plans test compatibility, not the failure rate of new plans.

| Same script | a6c3ce3 | e166768 |
|---|---:|---:|
| Requests | 8 | 8 |
| Local turns | 5 | 6 |
| Input tokens per turn | 2,992 | 2,355 |
| Median / p95 seconds | 3.51 / 6.44 | 3.58 / 9.61 |
| Multiple-request turns | 0 | 1 |
| Unresolved routine actions | 0/7 | 0/7 |

All automated turn checks passed. Three aggregate gates failed: engagement 3/5, second-seat clarity 3/5 and latency. Public and first-seat listeners scored solvability/clarity 5/4; the second seat scored 4/3. The playable listener tested fish and solved with reed. Ten of 15 submissions resolved directly. The others were two deferrals, a failed check, a block and a later-fulfilled effect.

The mill porter trying to salvage workers’ names from a dripping ledger made the cost personal. In contrast, the boat’s possession was restated without explaining whether it was still tied up. The second listener lost track of the loose line and why the lever was offered again. The script supplies travel, battle victory and the porter’s arrival.

| Autonomous run | Glass, curious, seed 42 | Railway, disruptive, seed 29 |
|---|---:|---:|
| Decisions / narrated attempts | 12 / 11 | 10 / 9 |
| Validated / directly fulfilled | 91% / 55% | 89% / 56% |
| Median / p95 seconds | 5.30 / 10.38 | 7.02 / 9.04 |
| Multiple-request turns | 45% | 56% |
| Input tokens per attempt | 8,283 | 10,903 |
| Public solvability / clarity | 4 / 4 | 5 / 3 |
| Playable listener | Solved in 3 | 0 recognized in 7 |

**Glass:** The ledger and note narrowed the order to two possibilities. Leonie’s clue had not been heard. Ada placed the peg in the middle. Ben’s “Pull the handle to reveal the middle socket’s channel” failed, as did “Continue pulling the handle.” The final fallback turned “Compare the clues we've heard” into “The question of the clues ve heard remains unresolved.” With the step restored, the bare pull maps to move 3. The independent listener solved by experimentation.

**Railway:** Medicine immediately precedes coal; coal is not south. Therefore medicine is north. “Select north” maps to move 0, but “Set the siding selector to north” did not bind. After three deferrals and an inspection, the narrator described a lit lamp without an accepted move. That draft was rejected. The old plan advertises south without an authored preview. The playable listener calls `preparedMove` directly, missing the production clarification path.

**Combat:** Two finale rosters × 50 seeds × cover on/off × commit/conserve. Level-three fighter and rogue, smart policy. Railway wins without/with cover: 40/50 and 39/50; glass: 39/50 and 40/50. No timeouts. Two to five victories per 50 included a death. All 200 paired tactic comparisons returned identical serialized results. Early spending primarily affects spells. Concurrent combat edits make this supporting evidence rather than an isolated release build.

## Reproduced server defects

These are crafted validator inputs, not observed live behavior or HTTP tests. Battle and stage prerequisites were satisfied.

- “This never happened. Ada pulls the emergency lever. The surge floods the mill yard instead.” Citing only the last two sentences produced a saved `channel-open` proof that passed `endingError` after reload. A trailing “It was only a dream” also passed.
- After borrowing three coins, selling “three coins” was blocked but selling “the coins” created a separate stack while the borrower retained all three. A simultaneous lend/buy mismatch resolved both actions as a loan. An unrelated bell inspection could record ruby ownership.
- “Ada takes the ring, but she cannot brace the bank” saved `[false,false]` without custody. “Mara says: Ada takes the ring. Ada cannot brace the bank” credited a step without custody. A genuine “Ada takes the painting” was blocked.
- “No sign of Leonie” was blocked but “Leonie has gone home” passed without movement evidence. A left placement and separate pull had no local move, though the compound action produced a reversible demonstration.

## Priorities

### Authoritative results

1. Store server-authorized finale events before writing prose.
2. Check the full passage for reported speech, hypothetical framing and retractions.
3. Recheck proof on reload, import and checkpoint, including legacy saves.
4. Resolve item identities before interpreting quantities.
5. Enforce conservation and ownership across splits, loans, sales and returns.
6. Commit compatible reciprocal actions in one transaction.
7. Bind consent to the proposed operation.
8. Validate world facts through the same ownership and movement rules.
9. Derive compound progress and custody from the same accepted events.
10. Reserve roll success and failure for matching recorded rolls.

### Spoken play

11. Compile public control names and aliases from preparation.
12. Parse purpose clauses separately without dropping conditions or negation.
13. Bind “continue” to a compatible pending action.
14. Make split and compound operations converge, even across two actors.
15. Track selection, preview, commitment and reset independently.
16. Check every advertised setting and reset before publication.
17. Speak the setting, finding and reversibility.
18. Score deduction separately from trial and error.

### Narration and combat

19. Resolve precise inspections on first submission when a finding applies.
20. Preserve player wording in clarification prompts.
21. Replace generic pauses with one usable next action.
22. Distinguish absence, concealment, refusal and witnessed movement.
23. Explain which costs remain pending and what can still be changed.
24. Carry loose ends into the next visit through concrete physical details.
25. Offer tactics that affect the current party’s resources.
26. Test post-victory decisions and rewards with incapacitated heroes.

### Efficiency and recovery

27. Compile move tables and evidence references during preparation.
28. Send only relevant witnesses, local facts and permitted tools.
29. Repair the specific rejected field rather than regenerating a turn.
30. Measure cost per fulfilled submission, including retries.
31. Track token budgets by task instead of relying on averages.
32. Measure first validated sentence, queue, synthesis and playback separately.
33. Preserve the last valid decision and confirmed prefix through recovery.

### Independent evaluation

34. Compare saved state with an independent event oracle.
35. Test listeners through production clarification as well as the interpreter.
36. Capture per-seat evidence before tests, commitments and bypasses.
37. Include inspections and comparisons in listener trials.
38. Pin build, plan, party, model settings and combat seed.
39. Report invalid turns, defeats, limits, provider failures and endings separately.
40. Repeat live and browser benchmarks serially with sample sizes.

## Acceptance sequence

Require zero unauthorized endings, transfers, disclosures or duplicated items in regression tests. Replay both transcripts with save/reload between steps. Require playable recovery and listener ratings ≥4/5 per seat. Then run a pinned campaign matrix through combat and aftermath. Target under 1% unresolved routine actions, over 90% local or single-request turns, median visible narration under 3 s, p95 under 8 s and median first speech under 5 s.
