# One-off release evaluation

Run the following from `apps/server` in PowerShell with a configured provider.
Use synthetic plans only. Each file contains the generator's `{scenario,plan}` output.
For a diagnostic matrix, choose two different adventures prepared for both party sizes at level 3.
This runs 120 provider-backed **replays** of two plans. Each starts with fresh memory.
Save logs outside the working tree so they don't dirty the measured revision.

```powershell
$env:STORY_PLAN_INPUTS = 'D:\fixtures\first.json;D:\fixtures\second.json'
$env:STORY_PARTY_SIZES = '2,3'
$env:STORY_PARTIES = 'martial,mixed,casters'
$env:STORY_COMBAT_SEEDS = '42,53'
$env:STORY_PLAYER_TURNS = '100'
node --env-file=../../.env --import tsx src/story-simulation-cli.ts --matrix --grade --seats --playable > "$env:TEMP\matrix.jsonl"
npm run report:story -- "$env:TEMP\matrix.jsonl"
```

For release coverage, use at least 100 independently generated plans, each
supporting all requested sizes. Keep the sizes, parties, seeds and turn budget
above. `--coverage` assigns one configuration per plan, cycling through the matrix.
Prepare the plans before measuring play. `one-off-briefs.txt` supplies 100
distinct starting situations, independent of the runtime and regression
fixtures. Each still needs generation, rehearsal and blind review. Use a new
directory if you change the briefs. Repeat the loop to retry missing files
after a provider interruption. Keep unsuccessful preparation logs for analysis.

For a preparation pilot run the first 5–10 numbered briefs with the same
level and duration rotation. `observed.rate` uses completed first attempts,
whereas `firstPassRate` always uses the full scheduled set. `observed.medianMs`
and `overFiveMinutes` cover successful preparations with timings; `timedOut`
lists brief indices that reached the ten-minute generation limit. A pilot
cannot certify release, so the report still exits nonzero for missing plans.
Run gameplay only on saved plans, with a clean, fixed source revision.

```powershell
$briefs = @(Get-Content ../../docs/one-off-briefs.txt | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique)
$env:STORY_AUDIT_METRICS = '1'
if ($briefs.Count -lt 100) { throw 'Need at least 100 distinct briefs' }
New-Item -ItemType Directory -Force D:\fixtures\release | Out-Null
for ($i=0; $i -lt $briefs.Count; $i++) {
  $env:STORY_SEED = $briefs[$i]
  $env:STORY_HOURS = [string](1 + $i % 4)
  $env:STORY_LEVEL = [string](2 + $i % 3)
  $env:STORY_PLAN_OUTPUT = 'D:\fixtures\release\{0:D3}.json' -f $i
  if (Test-Path $env:STORY_PLAN_OUTPUT) { continue }
  $pass = 1
  while (Test-Path "$env:STORY_PLAN_OUTPUT.$pass.log") { $pass++ }
  node --env-file=../../.env --import tsx src/story-simulation-cli.ts --prepare-only *> "$env:STORY_PLAN_OUTPUT.$pass.log"
  Add-Content D:\fixtures\release\attempts.txt "$(Get-Date -Format o) $pass $i $LASTEXITCODE"
  if ($LASTEXITCODE -eq 75) { throw 'Reconnect the provider before resuming preparation' }
  if ($LASTEXITCODE) { Write-Warning "Preparation failed for brief $i" }
}
$plans = @(Get-ChildItem D:\fixtures\release\*.json | Sort-Object Name)
node --import tsx src/story-preparation-report.ts D:\fixtures\release
if ($plans.Count -ne $briefs.Count) { throw 'Retry missing preparations before coverage' }
$env:STORY_PLAN_INPUTS = $plans.FullName -join ';'
node --env-file=../../.env --import tsx src/story-simulation-cli.ts --matrix --coverage --grade --seats --playable --restart --private > "$env:TEMP\coverage.jsonl"
npm run report:story -- "$env:TEMP\coverage.jsonl" "$env:TEMP\matrix.jsonl"
```

Certification requires matching child metadata, successful exits, one clean
revision, all four durations, multiple levels and 100 distinct parsed plan hashes.
The logs must also show simultaneous submissions, a restricted turn and a
successful restart with the original seats. Flags alone do not prove coverage.
Replays use the saved minimum entry level. The diagnostic thresholds are
at least 80% fulfilled submissions, below 10% refused, at least 50% victories
and 95% legitimate conclusions. The puzzle gate requires precommit evidence
for each listener and at least one unaided trial per two runs overall.

Keep the original JSONL ordering. Each child starts with its revision, plan
hash, seats, heroes and configuration. A run ID and consecutive ordinals bind
the submissions, adjudications, battle, restored checkpoint and reviews.
The `freeze` event precedes the first irreversible operation, including a wrong
lock or an intermediate committed step. Listener transcripts must match that
snapshot and reconstruct from the public and seat-addressed `speech` records.
Turn start, finish, provider request timestamps, submitted check plans, actual
rolls and the session end clock are reconciled independently of the summary.
The playable audit requires a safe test before commitment and grades
the explanation supplied before feedback. Older logs are diagnostic only.
For preparation, count every fresh brief once, including provider interruptions;
report retries separately from first-attempt success. `prepared` records include
repair counts and elapsed milliseconds. A missing terminal record is not success.
The preparation report uses the entire brief list as its denominator. Check
first-pass success (at least 95%), retries, duration groups, route connectivity,
roster coverage and puzzle diversity separately from play quality. Connectivity
does not establish that every prerequisite is obtainable; retain the blind
rehearsals and inspect actual combat outcomes by party size and seed.

Keep save/restore pairs together. Each restart checks hero ownership, HP, spell
slots, persisted play and ordered seat-visible history. The report reconstructs
each seat's speech digest and compares the matching checkpoint hashes. These
checks detect inconsistent logs, not a forged transcript rewritten in full.
Battle exchanges must match consciousness changes and subsequent public speech.
An ending must match the last public passage. Audits include unsupported facts,
participation, engagement and uncertainty, even when no defects are found.

`--private` requests a private question outside puzzle and battle scenes; inspect
`privateTurns` to confirm the actor actually chose one. `--restart` saves the
play state and message history into a disposable SQLite database, exits the
writer and reconnects each simulated seat in a fresh reader before resuming.
Use `--restart` on the offline scripted simulation too. `simultaneous` counts
independently submitted multi-hero turns. Run `STORY_ENDING` values `partial`,
`abandoned` and `failed` as separate diagnostics; early withdrawals can lack
puzzle evidence and should not substitute for full-length release runs.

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
The playable listener explains its choices before seeing the response. A
separate judge receives only the precommit transcript, attempts and explanation.
Correct guesses count as physical solves but fail the deduction gate
(`unsubstantiatedSolves`). Fulfillment and refusal rates are checked against
the underlying outcome counts and the indexed outcomes in every turn.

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
