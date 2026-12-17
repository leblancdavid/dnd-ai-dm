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
Prepare the plans before measuring play. Put distinct adventure briefs in
`briefs.txt`, one per line. Vary settings, opening problems, stakes, NPC
relationships and puzzle types. Use a new directory if you change the briefs.
Repeat the loop to retry missing files after a provider interruption.

```powershell
$briefs = @(Get-Content D:\fixtures\briefs.txt | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique)
if ($briefs.Count -lt 100) { throw 'Need at least 100 distinct briefs' }
New-Item -ItemType Directory -Force D:\fixtures\release | Out-Null
for ($i=0; $i -lt $briefs.Count; $i++) {
  $env:STORY_SEED = $briefs[$i]
  $env:STORY_PLAN_OUTPUT = 'D:\fixtures\release\{0:D3}.json' -f $i
  if (Test-Path $env:STORY_PLAN_OUTPUT) { continue }
  node --env-file=../../.env --import tsx src/story-simulation-cli.ts --prepare-only
  if ($LASTEXITCODE) { throw "Preparation failed for brief $i" }
}
$env:STORY_PLAN_INPUTS = (Get-ChildItem D:\fixtures\release\*.json | Sort-Object Name).FullName -join ';'
node --env-file=../../.env --import tsx src/story-simulation-cli.ts --matrix --coverage --grade --seats --playable > "$env:TEMP\coverage.jsonl"
npm run report:story -- "$env:TEMP\coverage.jsonl" "$env:TEMP\matrix.jsonl"
```

Certification requires matching child metadata, successful exits, one clean
revision, and 100 distinct parsed plan hashes. The diagnostic thresholds are
at least 80% fulfilled submissions, below 10% refused, at least 50% victories
and 95% legitimate conclusions. The puzzle gate requires precommit evidence
for each listener and at least one unaided trial per two runs overall.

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
the underlying outcome counts.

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
