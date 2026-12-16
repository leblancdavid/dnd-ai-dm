# One-off release evaluation

Run the following from `apps/server` in PowerShell with a configured provider.
Use synthetic plans only. Each file contains the generator's `{scenario,plan}` output.
Choose two different adventures prepared for both party sizes at level 3.
This matrix runs 120 provider-backed adventures: two settings, two sizes, three
compositions, two combat seeds and five personalities. Each starts with fresh memory.

```powershell
$env:STORY_PLAN_INPUTS = 'D:\fixtures\first.json;D:\fixtures\second.json'
$env:STORY_PARTY_SIZES = '2,3'
$env:STORY_PARTIES = 'martial,mixed,casters'
$env:STORY_COMBAT_SEEDS = '42,53'
$env:STORY_PLAYER_TURNS = '100'
node --env-file=../../.env --import tsx src/story-simulation-cli.ts --matrix --grade --seats --playable > matrix.jsonl
npm run report:story -- matrix.jsonl
```

The matrix continues after an unsuccessful adventure. Run the report even
when the matrix exits nonzero. You can supply several logs together from the
same revision. Inspect `matrixRun` records for provider errors and revision drift.
Repeated configurations count once toward coverage. Missing reviews, listener
trials or truncated runs fail the gate. An ending can be a defeat; inspect
`termination` for the distribution of outcomes. `openActions` is a count, not a rate.
An ending with outstanding actions fails the conclusions gate. Look for
`repeatedDeferrals` and `lostBenefits` in the individual run's `counts`.
The independent grader cites critical continuity errors and forgotten public
promises; either fails quality even when scores are high. Logs predating these
audits still load, but cannot certify release coverage.

The listener snapshot freezes before the first irreversible move, including a
wrong press that locks the controls. `unaidedSolveRate` excludes trials that
received a recorded hint and legacy logs with unknown hint status. Compare
`aidedTrials` and `unaidedTrials` before interpreting the rate.

The report measures simulated elapsed time and validated turn duration.
It cannot certify human table duration, actual rendering or first audio.
Measure those separately from the repository root:

```powershell
$env:STORY_LIVE_TEST = '1'
$env:STORY_AUDIO_TEST = '1'
node --env-file=.env node_modules/@playwright/test/cli.js test -g 'story timing' --repeat-each=5 --workers=1
```

Check first render and first audio against the 3 s and 5 s median targets.
Run human playtests for spoken comprehension, session length, choice ownership,
relationship continuity and payoff before release.
