# One-off release evaluation

See [How the server resolves a story turn](story-turns.md) for the runtime
boundaries and how to turn a live failure into a regression test.

## Offline narrative benchmark

From `apps/server`, run:

```powershell
node --import tsx --test --test-reporter=spec test/narrative.test.ts
$env:GUIDED_NEARBY='1'
node --import tsx --test --test-reporter=spec test/suggestion-route.integration.test.ts
Remove-Item Env:GUIDED_NEARBY
```

The first command compares Hollybrook with an unpublished harbor fixture
across four durations and two arrangements. It counts accepted opening
actions from independent fresh starts, graph states, stranded states and
distinct ending results. Any stranded state or ending result copied into
an earlier passage fails the check. The second command follows published
multiplayer suggestions, including optional exploration. A site with only
scenery can run out of details without ever offering a container.

These tests measure fixed plans and scripted provider responses. Assess
originality, comprehension and generation reliability separately on unseen
briefs with human readers and the live evaluation below.

## Prepared graph checks

From `apps/server` in PowerShell, with no persistent game server needed:

```powershell
node --import tsx --test --test-reporter=spec test/story-graph.test.ts test/nearby*.test.ts
$env:GUIDED_MATRIX='all'
$env:GUIDED_NEARBY='1'
node --import tsx --test --test-reporter=spec test/suggestion-route.integration.test.ts
```

`story-graph-review.ts` traverses areas, guard victories, puzzle steps,
locks, resets, solves and bypasses. Reverse traversal from confrontation
states tests whether each reachable state has a way forward. The review
covered 74 plans (both arrangements for 36 flexible variants and two
standalone stories), 8,404 states, 16,080 transitions and 781 reachable
observation instances. No modeled state was stranded. This abstraction
assumes a winnable fight and treats reversible tests as self-loops. It does
not enumerate combinations of character resources or free-form actions.

The party discovery and expanded menu run covered 246 rows, including
12 standalone routes, 216 flexible victories and 18 expected refusals.
It checked 13,397 choices with zero blocked or spent authored observations,
1,145/1,145 cited discoveries and 3,946/3,946 consistent checkpoints.
`nearby.integration.test.ts` also submits an inspection beyond the first
four buttons on an older save. `story-graph.test.ts` checks that the next
hero keeps the other available leads. These checks cover authored choices;
free-form suggestions still need live playtesting.

The guided API run before and after the graph changes gave identical
results on 246 rows excluding plan hashes. All 12 standalone routes and
216 flexible routes reached the confrontation; 18 expected refusals held.
There were 3,251 flexible decision rounds, 135 optional sites and 432
ending checks. The seeded combat follow-up recorded 216 victories, 48
knockdowns and five deaths (all in The Nutcracker Night Watch). Every
hero acted in 215 of the 216 finales. These are fixed party and seed results.

The audit reproduced the saved projection at 3,982 checkpoints, including
after inspection and before bypassing a trap. It scanned 12,123 choices
with zero blocked or spent authored observation matches. All 1,217 distinct
local fact IDs counted per campaign had public citations. Across 3,928
narrated messages there were zero identical adjacent passages or premature
local cache content matches.
These are exact text and state checks. They can miss paraphrases, dull
dialogue and implausible motivation. The driver knows puzzle solutions and
blocks provider networking. Use live evaluation for prose quality.

### Narrative scoring and adversarial checks

The guided command above prints `narrative-score.ts` diagnostics. The same
246 rows matched before and after the narration changes, excluding plan
hashes. The comparison used shorter travel lines, a distinct return cue,
local source questions and a shared roll announcement that avoids repeating
the party's request in the outcome.

| Dimension and observable proxy | Before | After |
| --- | ---: | ---: |
| Immersion: passage names a local area, NPC, subject or source | 2,894/3,928 | 2,894/3,928 |
| Coherence: checkpoint matches replay | 3,982/3,982 | 3,982/3,982 |
| Coherence: discovery has a citation | 1,217/1,217 | 1,217/1,217 |
| Pacing: passage at most 120 words | 3,085/3,928 | 3,166/3,928 |
| Repetition: first occurrence of a sentence within a campaign | 18,554/19,100 | 17,547/17,736 |
| Agency: decision offers at least two distinct labels | 3,721/3,766 | 3,721/3,766 |

The 95th percentile fell from 256 to 250 words. Long openings and arrivals
remain. Sentence counts exclude lines under eight words, so shortening a
line can remove it from the denominator. The most common remaining repeats
were readings of puzzle evidence. Agency counts each non-roll decision ID
once, including nearby options. Labels can lead to similar outcomes; custom
actions can also offer more freedom than this measure captures.

`story-graph.test.ts` exercises leaving and returning on 38 routes, stale
travel, skipped objectives and reworded prerequisites. The guided test
tries conflicting ending claims and missing outcomes against the same saved
state before checking each ending independently. The nearby tests cover
simultaneous inspection and failed disarm. These checks do not sample live
players' improvised strategies.

### Independent exploration decisions

From `apps/server`, offline:

```powershell
node --import tsx --test --test-reporter=spec test/adversarial-exploration.test.ts test/nearby*.test.ts
```

The test starts two independently choosing heroes at each of 33 optional
sites in the one-hour catalog. Each policy sees only that hero's current
options. Eight seeded trials per site use a fighter and a wizard carrying
mirrors. They may pass, disagree, leave or reconsider, for up to eight
rounds. Skill checks and saves use the rules engine. The 264 trials
produced 994 action rounds, 143 mixed opening attempts and 37 trap releases.

* Continuity: 671/671 nonempty return descriptions matched after serialization,
  with identical site state. The test also rejects duplicate contents or saves.
* Creative actions: 225/225 generated inspection and mirror paraphrases
  selected the intended visible action. Zero of 225 compound variants
  silently selected the first action.
* Spotlight: 525/528 seats submitted at least one eligible site action.
  This includes simultaneous actions and measures participation only.

These are bounded site tests using randomized policies. They do not measure
unrestricted language understanding, the value of a contribution or full
quest completion. For provider-driven play, the `disruptive` profile now
gets each acting hero's own skills, equipment and spells and is encouraged
to improvise and revisit. See [campaign generation](campaign-generation.md)
for live commands and costs.

### Fatality comparison

From `apps/server`:

```powershell
$env:FINALE_TRIALS='100'
node --import tsx --test --test-reporter=spec test/finale-comparison.test.ts
```

The guided driver assigned different seeds to each adventure. Pairing
The Nutcracker Night Watch with The Missing Christmas Star on seeds
48283–48382 produced identical mechanical outcomes in 1,200 pairs. Each
used level-three fighters (2, 4 or 8), standard difficulty, with and without
earned cover. Per adventure, there were 17 hero deaths across 600 fights
without Medicine attempts and zero across 600 with attempts. Both adventures
share a roster. This supports keeping difficulty unchanged and making urgent
aid easier to spot. It cannot predict how often players will choose aid.

## Ready-to-play Christmas catalog

Keep the ready catalog, editable briefs and original `christmas-star`
separate in reports. `ready-gingerbread-uprising`, for example, loads the
server's authored story. `gingerbread-uprising` selects an editable brief
for fresh generation. They share a title, so always record the input ID,
duration and plan hash. A second run of an identical ready adventure
measures variation in play, not in story generation.

The [framework checks](../apps/server/test/one-off-framework.test.ts)
exercise 9 stories × 4 durations × 2 arrangements. A separate local
load check covered all four levels for those 72 configurations, with
rosters for 2–8 seats. All 72 level-three lobbies also exported and
imported into an isolated SQLite database. These are structural checks.
Score actual play separately, including independent listening, intent
audits, early disclosures and losses. Use `STORY_ADVENTURE` with the
`ready-` ID and `STORY_HOURS` for the standard arrangement.
Set `STORY_ALTERNATE_PUZZLES=1` with a flexible prepared ID to run
the alternate arrangement. Use a separate output directory and keep
its plan hash. A changed arrangement is a different plan.

### Offline baseline at `0099985`

The [suggestion rehearsal](christmas-rehearsal.md#offline-suggestion-routes)
reached the battle prompt on 144/144 flexible routes (1,994 decisions).
In a separate check of the two one-hour classics, choose the opening NPC,
reading or travel suggestion unanimously at the minimum and maximum party
sizes, then prioritize travel, correct device steps, readings and the first
remaining suggestion, in that order. Use level-three fighters. With provider
networking blocked, `christmas-star` reached the guards on 6/6 routes;
`remembered-glass` requested generation on all six by the second decision.
That is a dependency on generation, not proof of failure with a live DM.
Also test one hero travelling while another passes: this is a different
request from unanimous movement and required generation in both classics.

At level three the flexible stories shared the same encounter rosters and
layouts for the sampled sizes. For a paired comparison, from `apps/server`:

```powershell
node --import tsx src/route-combat-cli.ts 100 48091 3 2,4,6,7,8 ready-missing-christmas-star
```

Use the balanced party, average policy, authored rosters and no optional
mission actions. Group by `players`, `difficulty`, `fightPatrol` and
`cover`. Count `recovery-needed` separately from defeat. Across 6–8 seats
with cover, 300/300 won at every difficulty after negotiating. After a
patrol fight, 300/300, 299/300 and 298/300 won on Story, Standard and
Challenging respectively. Full rescues after the patrol were 300, 285
and 260. Four-seat Standard groups instead had 88 victories and 12
recovery stops. Do not infer a table-wide difficulty adjustment from
the large-party result. Compare participation, casualties and rescue
outcomes separately. This benchmark omits live roster review and player
deliberation; it cannot estimate enjoyment or session length.

### Expanded template evaluation

Use the [authoring guide](scenario-framework.md) and the expanded
[suggestion rehearsal](christmas-rehearsal.md#offline-suggestion-routes)
for current checks. The baseline above predates these changes:

* The Glass blueprint now declares one-minute public connections,
  actionable readings, and a guardian warning after the station. Both
  classics reached their confrontation on all six tested paths each.
* Comparing clues at keys or bells used to leave a guided player with
  no buttons to commit an answer. Preserve the step and offer controls.
  A broken spare named before a gate opening used to hide the onward
  travel action. Check the price and exit in both orders.
* All 216 flexible routes reached the confrontation, including 36 that
  deliberately locked every control and 36 that compared evidence at
  every station. Another 18 stopped at the intended refusal prompt.
  The flexible run covered 3,251 decision rounds, including refusals.
  Defeat is allowed in the subsequent simulator. Check both epilogues
  for every victory and reject a victory menu after a defeat.
* These checks are deterministic about which clues and operations to
  select. They cannot establish fairness, enjoyment, real-time duration
  or success without access to the solution. Compare live sessions with
  [the diagnostics report](story-turns.md#playthrough-diagnostics).

#### Comparing the fresh-party variants

For a level-three balanced party with cover, no patrol and no optional
rescue actions, pair seeds 48191–48390. Compare the authored roster with
the roster accepted by `reviewPreparedRoster` for the same starting
party. `routeCombat` with review enabled exposes `finale.roster`. For
this fixed start, review once per size and difficulty and use the accepted
roster for all 200 simulations. Never reuse this selection for another
party or after a patrol. Counts below are before → after, out of 200.

| Table | At least one knockdown | Full rescue | All acted | Hero death |
| --- | ---: | ---: | ---: | ---: |
| Six, Challenging | 108 → 118 | 179 → 175 | 200 → 191 | 0 → 1 |
| Seven, Standard | 64 → 77 | 192 → 196 | 200 → 199 | 0 → 0 |
| Seven, Challenging | 88 → 135 | 180 → 158 | 200 → 200 | 0 → 0 |

All sampled parties won, including the unchanged six-seat Standard and
eight-seat groups. More knockdowns do not establish better play. Watch
for missed turns in six-seat Challenging games. Three suits of armor
failed the live safety review for eight; retain the existing roster.
These measurements exclude healing between encounters, live narration
and host intervention. They do not establish the desired loss rates.

### Repeatable catalog checks

For human testing see [Christmas host rehearsals](christmas-rehearsal.md#nine-ready-to-play-stories).

From `apps/server`, use the same trial runner as editable briefs. `Ready`
and `ReadyAlternate` select the flexible prepared catalog. Each schedule
uses one level-3, balanced cooperative party of 6–8 per story across all
durations, Standard difficulty, mixed input, seed 211, independent
listeners, grading, intent audit and restart. `list` and `report` are
offline; `run` uses the configured provider for play and review. Use
separate, private directories outside the checkout for every schedule.

```sh
node --import tsx src/template-trials-cli.ts list ../../../ready-a Ready
node --import tsx src/template-trials-cli.ts run ../../../ready-a Ready
node --import tsx src/template-trials-cli.ts report ../../../ready-a Ready
node --import tsx src/template-trials-cli.ts list ../../../ready-b ReadyAlternate 3 ready-gift-of-thaw
```

Use identical filters for list, run and report. Reporting reloads the
authored scenario locally to distinguish the two arrangements, so use
the revision that ran the games. The last JSON line includes `checks`:
complete submissions, verified traces, 95% clean games across scheduled cells, 98% correct
and valid intentions, 99% executable suggestions and the existing
consistency, quality and puzzle checks. `byStory` and `byDuration` keep
the scheduled counts visible next to the reviewed counts. Inspect each separately, including
severe or missing reviews. The exit code still counts clean cells only.
These checks cover one party profile. They cannot certify harder combat,
novel actions, repeatability or real play duration. Repeat the same
frozen schedules before drawing conclusions about consistency.

Exit 76 stops the matrix and catalog after a recognized provider transport
failure escapes the allowed retries. The failed child remains in the log
with `provider-interruption`; report all unstarted cells as missing.
Exit 75 remains the sign-in stop. Exit 77 means the ChatGPT plan usage
limit was reached. Check ChatGPT Settings → Usage before running again.
An HTTP 200 event stream can carry `error.error.code` before the final
`response.failed` event. `chatgpt-responses.ts` must recognize the first
event so the runner never retries a known quota failure. The integration
fixture in `chatgpt.integration.test.ts` exercises that order.
Preserve interrupted runs and use a
fresh output root for a later attempt.

### Second two-arrangement sweep (`b2d2956`, evaluation 17)

All 72 plans loaded. Provider errors stopped 16 games and interrupted
part of a seventeenth game's review. The original logs predate exit 76.
All 56 games with a summary had a verified ending. Of 72 scheduled, 53
were clean (27 ordinary, 26 alternate). The 56 reviews had zero severe
scores. No claim of meeting the 95% target follows from this partial run.

| Story (8 scheduled each) | Verified | Clean | Narration | Pacing | Payoff |
|---|---:|---:|---:|---:|---:|
| Missing Star | 6 | 5 | 4.17 | 4.33 | 5.00 |
| Sleigh Express | 6 | 6 | 4.33 | 4.83 | 5.00 |
| Gingerbread | 7 | 7 | 4.29 | 4.29 | 4.86 |
| Frostgate | 6 | 6 | 4.00 | 4.17 | 4.67 |
| Reindeer | 7 | 6 | 4.29 | 4.57 | 5.00 |
| Gift of Thaw | 6 | 6 | 4.00 | 4.00 | 4.83 |
| Snow Globe | 6 | 6 | 4.17 | 4.67 | 4.67 |
| Twelve Nights | 6 | 6 | 4.33 | 4.67 | 5.00 |
| Nutcracker | 6 | 5 | 4.00 | 3.83 | 4.83 |

Each duration had 14 verified endings of 18 scheduled; clean counts were
13, 14, 13 and 13. Narration averaged 4.18, coherence 4.93, participation
4.96, fairness 4.93, engagement 4.09, pacing 4.38 and payoff 4.88.
One of 957 listener trials failed: a listener placed the excluded socket
on the forbidden end. Retain that judgment. Independent audits counted
725/774 correct and valid intentions (26 incorrect, 23 unknown) and
689/703 executable suggestions (one rejected, 13 unknown).

22 incorrect intentions involved incomplete notice readings. Reconstructing
the submissions on revised plans returned 21 full local findings and one
verbatim finding for live narration. Remaining errors concerned a trail,
two equipment deposits and who knew a song line. The Nutcracker review
also flagged an unearned confession. A separate one-hour Frostgate attempt
at `993fe5e` failed on the provider request before live validation.
Keep the original outcomes; local reconstructions cannot replace reviews.

### Interrupted Christmas games: targeted retry

Batch 153 (`7a29a09`, version 19) rechecked one-hour Snow Globe,
alternate three-hour Gingerbread and Twelve Nights, four-hour Nutcracker
and Sleigh Express, and alternate four-hour Reindeer. All six traces
verified clean, with 82/82 correct valid intentions, 77/77 executable
suggestions, 139/139 listener trials and no severe reviews. Coherence
and payoff averaged 5, pacing 4.5 and narration 4.17 (below 4.5).
All seven fights were pressured wins, none close. The later change to
avoid repeating successful patrol permissions was tested offline only.

Evaluation 19 shortens the simulated travel and combat transcript.
It omits duplicate warnings and individual standing announcements,
retains individual statuses in the evidence, and uses the same public
opponent labels as live initiative. Do not pair against version 18.

Batch 152 (`c7e0078`, evaluation 18) covered the 16 interrupted games
and one interrupted review from the previous 72-game run. All 17 had
verified clean endings. All 310 listener trials passed and all 211
suggestions were executable. Correct valid intentions were 231/236
(97.88%, below 98%). Narration averaged 4.12, coherence 4.88, pacing
4.65 and payoff 4.88. Standard won 17/17 with three close fights in 23.
These selected retries cannot replace the original attempts or establish
full catalog reliability.

Two errors split a written finding between two readers. Three came from
the alternate three-hour Gingerbread game, which scored 2/5 for pacing
and intent. The reviewer expected a wrong turn to lock the crossing,
but the saved mechanism was already solved. New earlier crossings
explicitly seal unused branches on success. The fixes were checked
offline; the scores above remain those of the frozen revision.

### Patrol and finale together

### Evaluation 22: full adventure success

The [rescue balance comparison](framework-evaluation.md#rescue-balance)
uses separate seeds for tuning and validation. Compare the `fullSuccess`
flag across all starts. Keep `outcome` and `finale.objective.result` to
distinguish a battle defeat, a pause and a missed rescue. A `saved` grade
on a won fight is full success for this route benchmark. The full story
report also checks the ending. Version 21 numbers below predate the new
clocks, so rerunning those commands measures the current rules.

### Evaluation 21: victory and rescue

The nine ready adventures now have timed rescues. Keep version 21
separate from the earlier plans and evaluations. Live story simulations
offer `protect` as well as `commit` and `conserve` at a mission. When
tasks are available, seats 1, 4 and 7 each try at most one successful
rescue after emergency care. The policy spends a real action, stays
within reach and respects the deadline. Without tasks, `protect` in
story trials commits resources early. Offline route comparisons use
average tactics throughout. The reviewed route checks both the primary
roster and whether to offer the task option. Raw routes skip those
safety checks and are for diagnosis only.

From `apps/server`, use fresh output files:

```sh
node --import tsx src/route-combat-cli.ts 50 93911 3 6,7,8 --profiles > ../../../focus.jsonl
node --import tsx src/route-combat-cli.ts 50 93911 3 6,7,8 --profiles --protect > ../../../protect.jsonl
node --import tsx src/route-combat-cli.ts 50 93911 3 6,7,8 --profiles --protect --medicine > ../../../protect-aid.jsonl
node --import tsx src/route-combat-cli.ts 1 96144 3 6,7,8 ready-midnight-sleigh-express --profiles --protect --review > ../../../express-reviewed.jsonl
```

On the first command the default three-hour Missing Christmas Star
provided 1,800 paired routes per difficulty. The same profiles, seeds and
branches recur across difficulties. These are simulated encounters, not
independent games. Count all scheduled routes in the denominator.

| Difficulty | Victories | Full | Partial | Lost | Finale with death |
| --- | ---: | ---: | ---: | ---: | ---: |
| Story | 1,800 | 1,774 | 12 | 14 | 0 |
| Standard | 1,794 | 1,541 | 130 | 123 | 10 |
| Challenging | 1,782 | 1,228 | 291 | 263 | 35 |

Full rescues vary by composition. On Challenging, balanced groups saved
470/600, offense 487/600 and support 271/600 when concentrating on
opponents. All 45 finales with deaths were offense groups. The reviewed
Express smoke test won 108/108 with no deaths, offered tasks in 75,
and fully saved the mail in 36/36, 30/36 and 27/36 respectively. This
uses only one seed. Check `finale.objective`, `deaths`, `allActed` and
`bonusEarned` separately. `storyReport` counts recorded mission grades
only on victories. Never substitute full rescues for adventure wins or
count an older unmeasured game as a lost rescue.

The raw `--protect` comparison had 5,376 wins, 5,358 full rescues,
64 finales involving death and 2,917 team bonuses. Focusing on attacks
had the same win count, 45 finales involving death and 3,505 bonuses.
Adding `--medicine` to `--protect` reduced finales involving death to
four but added seven defeats. All three runs had 24 recovery stops.
When the task option is available, coordination can make full protection
almost certain at the expense of speed and safety. Check each policy
separately. In particular these raw runs cannot estimate how often the
live safety check will offer tasks.

The journal records the initial public layout and the order of rescue
actions among combat exchanges. `verifiedTrace` reconstructs the spoken
briefing, task completions, grade and receipt. A missing briefing, private
exchange, duplicate helper under this policy or late action invalidates
the trace. See `story-report.test.ts`. Older journals omit the mission
entirely.

The first design charged small parties a rescue action too. With two
level-2 heroes this raised Story finales with a death from 2 to 6 in
180 routes and reduced wins from 176 to 162. Repeating 15 seeds from
72611, sizes 2–5, level 2, all profiles and branches after removing
those tasks reproduced the original rounds, wins and death counts on
all 2,160 routes. Underlying low-level risk remains.

For a separate size and level check, run the raw benchmark with `10
98421 3 2,3,4,5,6,7,8 ready-gingerbread-uprising`, repeating at levels
2, 4 and 5. Among 1,120 balanced routes per difficulty, Story, Standard
and Challenging had 1,114/1,106/1,084 victories, 1,103/909/707 full
rescues, 6/12/26 recovery stops, 0/2/10 defeats and 0/17/43 finales
involving deaths. In particular, at level 3 with four seats there were
five defeats and eight finales involving deaths in 120 paired routes.
These small raw samples flag cases for reviewed retesting. They cannot
certify a size or level for family play.

### Earlier roster and recovery comparisons

Evaluation 20 adds a post-patrol recovery reminder and expands the
six- and eight-seat level-3 reserves. When depleted after a patrol,
a Challenging encounter can also satisfy the pressure check by meeting
the existing 35% close-fight target. Deaths do not count toward that
share. Safety and first-round limits still apply. A badly injured party
can still fail review; never start an unsafe fight to complete a trace.

Use `--profiles` for balanced, offense and support and `--medicine` to
compare emergency care against the default policy. The latter spends
an available action after healing options on a reachable dying ally
with at least one failed save, using the engine's Medicine check. It
does not change roster review or automatically heal anyone in live play.
`bonusEarned` is separate from victory. From `apps/server`:

```sh
node --import tsx src/route-combat-cli.ts 30 65890 3 6,7,8 --profiles > ../../../control.jsonl
node --import tsx src/route-combat-cli.ts 30 65890 3 6,7,8 --profiles --medicine > ../../../aid.jsonl
node --import tsx src/route-combat-cli.ts 2 65890 3 6,7,8 --profiles --review > ../../../reviewed.jsonl
```

In 3,240 paired raw routes per policy, finales involving a death fell
from 15 to 1, all in offense groups. Both policies had 3,228 victories,
10 recovery stops and two defeats (one seed with and without cover).
The separate reviewed sample had 212 wins, two recovery stops and
two blocked rosters in 216 routes. Both blocks involved the same
seven-seat Standard party with one hero at 4 HP. Two eight-seat
Challenging victories included a death. These small samples share
rolls across branches and cannot establish a population win rate.

From `apps/server`, run the offline benchmark with trials per branch,
starting seed, level, party sizes and optionally a flexible adventure ID:

```sh
node --import tsx src/route-combat-cli.ts 50 75301 3 6,7,8 > ../../../route-large.jsonl
node --import tsx src/route-combat-cli.ts 100 91207 2 3,4 > ../../../route-small.jsonl
node --import tsx src/route-combat-cli.ts 10 37810 3 6,7,8 --review > ../../../route-reviewed.jsonl
```

`routeCombat` runs the three-hour plan with balanced heroes and average
tactics. Both long durations share rosters. Pair each finale seed across
patrol fought/skipped and cover earned/forfeited at all three difficulties.
Use a different seed for the patrol. Carry HP and spent resources forward
without resting, travel effects or discretionary healing. Report patrol
casualties and recovery stops separately from defeats. A stop before the
finale appears in both cover branches; these are paired cases. Count deaths
even on wins. `allActed` means everyone had an action opportunity.

Use `--review` to run the live roster check before each fight. This is
slower because it rehearses each proposal against the party's current HP,
resources and earned cover. Without the flag, the benchmark measures the
authored opposition directly. Retain `blocked-roster` as a distinct
outcome. Story simulations from evaluation version **18** also review
before initiative, log the selected monsters and stop on an unresolved
roster or unconscious party member. Keep these separate from version 17.

For six to eight level-3 heroes the flexible adventures provide same-count
alternatives for unnamed foes. `reviewPreparedRoster` tries them only if
the selected party's original roster fails safety. After an earlier
victory an injured party or one that spent Action Surge or Second Wind
may face a fight averaging at least 2.5 rounds even when many simulations
are rated easy: a spent ability cannot be spent twice. The safety limits
and average/smart first-round limits still apply. See `route-combat.test.ts`
and the announced-count test in `spell-tools.test.ts`.

In 360 reviewed routes (10 seeds starting at 37810, balanced, level 3,
6–8 seats, both cover and patrol branches), all reached victory, without
deaths. Close finales: 18/120 Story, 50/120 Standard, 81/120 Challenging.
356/360 finales and 126/180 patrols gave every hero an action opportunity.
These paired cases share seeds. They do not establish the requested
80–90% Standard or 65–80% Challenging victory rates.

At eight seats the level-3 finale now uses two animated armor profiles
and a flying sword. On 600 Standard fights per roster (100 seeds from
138140, two cover states, balanced/offense/support), close fights rose
from 19.3% to 34.2% and mean rounds from 2.82 to 3.25. Everyone had
an action opportunity. Four wins with hero deaths occurred in the offense
profile, up from zero. Keep a healer in the recommended family group.
The following earlier samples predate these changes.

Level 3, six to eight seats, 50 seeds per size: Standard had 97 close
finales in 300 direct attempts and 144 in 298 after combat with the
patrol (two recovery stops). All played finales ended in victory. Six
seats saw 73/100 close fights after the patrol; eight saw 30/100.
Uniformly adding reinforcements risks concentrating harm on smaller groups.

At level 2 the old four-seat patrol duplicated the entire finale. The new
patrol uses three lighter defenders. For three seats the finale loses one
support creature. On 100 separate validation seeds starting at 91207, each
with both cover states, Standard four-seat recovery stops fell from 20/200
to zero and routes with deaths from nine to three. Full patrol participation
fell from 198 to 158; full finale participation rose from 180 to 200.
Three-seat Standard deaths fell from seven routes to two, but Story deaths
rose from one to three. These samples leave residual risk even on Story.
The original prepared adventure keeps its own roster.

### First standard arrangement sweep (`f45cd8f`)

All 36 plans loaded, using level 3, balanced parties of 6–8, Standard,
cooperative mixed input, seed 211 and restart checks. Each story used
the same seat count across durations. One synthetic game per cell
cannot separate story effects from party size or establish repeatability.
Scores are out of five, including unfinished games. Listener counts
show **failures** / attempts. All 395 audited suggestions were executable.

| Story or duration | Verified | Clean | Severe | Valid intents | Suggestions | Listener failures | Narration | Pacing | Payoff |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Missing Star | 4 | 3 | 0 | 43/43 | 38 | 1/60 | 4.00 | 4.75 | 5.00 |
| Sleigh Express | 4 | 2 | 1 | 47/49 | 45 | 2/70 | 3.75 | 3.50 | 4.50 |
| Gingerbread | 3 | 1 | 1 | 47/48 | 41 | 1/72 | 4.25 | 4.00 | 4.25 |
| Frostgate | 2 | 1 | 2 | 54/60 | 53 | 1/60 | 4.00 | 3.25 | 3.25 |
| Reindeer | 4 | 2 | 0 | 42/42 | 39 | 2/70 | 4.00 | 4.25 | 4.75 |
| Gift of Thaw | 4 | 3 | 0 | 46/48 | 42 | 2/80 | 4.00 | 4.25 | 5.00 |
| Snow Globe | 4 | 2 | 0 | 48/48 | 45 | 1/60 | 4.00 | 4.25 | 4.50 |
| Twelve Nights | 4 | 4 | 0 | 54/58 | 54 | 0/70 | 4.00 | 3.75 | 4.75 |
| Nutcracker | 3 | 2 | 0 | 43/43 | 38 | 1/80 | 4.00 | 4.25 | 4.50 |
| 1 hour | 8 | 7 | 2 | 83/88 | 68 | 1/63 | 4.11 | 4.00 | 4.44 |
| 2 hours | 8 | 3 | 1 | 78/79 | 73 | 5/118 | 4.00 | 4.44 | 4.56 |
| 3 hours | 8 | 7 | 0 | 121/125 | 116 | 1/189 | 4.00 | 4.00 | 4.67 |
| 4 hours | 8 | 3 | 1 | 142/147 | 138 | 4/252 | 3.89 | 3.67 | 4.33 |
| Overall | 32 | 20 | 4 | 424/439 | 395 | 11/622 | 4.00 | 4.03 | 4.50 |

Ten verified games failed listener audits; two more supplied the
decisive path deduction. Unaided solves were 78/89. Coherence averaged
4.78, participation 4.86, fairness 4.75 and engagement 3.92. The original
one-hour benchmark had 26/28 clean games under an earlier evaluation;
the two populations are unpaired.

Frostgate's warning about echoes stealing words triggered the custody
guard twice. `one-off-framework.test.ts` now checks the spoken warning
against `checkStoryUpdate` across the catalog. Gingerbread stalled on a
repeated socket placement. Preserve the setting and offer a clue comparison
without repeating the previous decision. Nutcracker's three-hour bypass
required a live ending; its checkpoint failed and the victory peal went
unmentioned. Keep that failure in the baseline.

### Both arrangements (`7e998a0`)

The same level, seats, seed and play profile took 228 minutes for 72
serial attempts. The alternate four-hour Frostgate run stopped on an
HTTP 503 after six submissions. Keep the missing summary and six
unknown judgments in the denominator. A separate retry cannot replace it.

The separate Frostgate retry on the identical frozen plan verified its
ending with 20/20 correct intentions and 20/20 executable suggestions.
It missed the clean threshold: one of 24 listeners followed a known
wrong path, expecting the backup to allow recovery. This run predates
the revised crossing warning. All 72 configurations now have at least
one verified ending across attempts.

| Arrangement | Verified | Clean | Severe reviews | Valid intents | Executable suggestions | Failed listeners |
|---|---:|---:|---:|---:|---:|---:|
| Standard | 36/36 | 29/36 | 2 | 421/436 | 403/404 | 5/630 |
| Alternate | 35/36 | 29/36 | 0 | 390/401 | 360/366 | 5/606 |
| Total | 71/72 | 58/72 | 2 | 811/837 | 763/770 | 10/1236 |

Clean counts by hour were 14, 15, 13 and 16 of 18. Across 71 reviews,
narration averaged 4.00, coherence 4.94, participation 4.93, agency 4.97,
fairness 4.92, engagement 3.99, pacing 4.30 and payoff 4.82. Both severe
reviews gave pacing 2, including a clean game. The 20 to 29 increase
in standard clean games is descriptive: the revised plans have new hashes.

Eight failed listeners committed a wrong path and two misassigned
adjacent sockets. Several listeners cited the backup as a reason to
commit a known wrong path. `crossingDecision` now distinguishes safe
footing tests from the single crossing attempt. The backup is a paid
way through, never a reset. Keep the original failures and seven-attempt
limit. The unaided solve rate was 166/176 before this wording change.

After a mixed rescue roll, “Examine the result” could lead to repeated
deferrals. `localProposal` now checks the opening task's parallel
observations against the available local readings and introductions.
See the mixed roll regression in `one-off-framework.test.ts`. All 49
recorded catch-only opening rounds yielded a notice option in local
reconstruction; later play still needs independent evaluation.

## Generated Christmas templates

Version 8 includes the approach description for a prepared guard encounter.
Both live play and verification check a named barrier against the scene.
Asking for free passage to the exact destination or explaining a future
investigation can earn entry only. An investigation, travel or a separate
bargain still needs its own evidence. Version 7 retains its earlier request
matching; keep the two sets of results separate.

Version 9 recognizes a manner of passing (“calmly” or “quietly”) before
a named route. A three-hour retest had two simultaneous appeals; the
successful hero used “calmly” and only the failed check was bound.
Verify the precise destination and the successful speaker independently.
The Old Mill regression keeps versions 7 and 8 reproducible.

Version 10 tells the independent operator it is already at the device
discussed at the end of the chronological transcript. In a three-hour
Twelve Nights trial the operator tried to travel twice, then used the
preceding room's evidence on a similar board. Keep the full spoken
history, seven attempts, reversible test, commitment and independent
deduction checks. No station name, solution or clue boundary is supplied.
Passage verification follows version 9. Do not pair across versions.

Five targeted frozen games at `b2f0789` (Twelve Nights and Sleigh at
three hours; Nutcracker, Frostgate and Gingerbread at four) all verified
and finished cleanly. They had 123/129 valid intentions, 103/103
executable suggestions, all puzzles solved unaided and no failed
listener trials. Narration averaged 3.4, coherence 4, pacing 2.8 and
payoff 3.2. Gingerbread scored 2 on pacing. This is a reminder to check
severe reviews independently even when every game ends cleanly.

At `b987bad` four frozen games (Twelve Nights at three hours; Reindeer,
Gingerbread and Snow Globe at four) all finished cleanly with verified
endings, 72/72 valid intentions, 50/50 executable suggestions, all
15 puzzles solved unaided and no severe reviews. All 15 stations used
the combined reading. Narration, coherence, pacing and payoff each
averaged 3.5. Reviewers still flagged repetitive device sequences and
thin endings. These were targeted replays of existing plans and do not
measure fresh generation reliability.

At `84c6b5f`, three frozen four-hour games (Twelve Nights, Nutcracker
and Snow Globe) all finished cleanly with verified endings, 66/66 correct
and valid intentions, 50/50 executable suggestions, 12/12 unaided solves
and no severe reviews. The Twelve Nights ending included the farewell
and changed morning routine. Narration averaged 4, coherence and payoff
3.67 each. Every pacing score was 3. These games used evaluation 15;
earlier reviews remain separate.

Replaying those same three plans at `3da8d0e` with matching schedules
and evaluation 15 kept all three clean and verified. Pacing went from
3 to 4 for Nutcracker and Snow Globe and stayed at 3 for Twelve Nights.
Payoff averaged 4; narration stayed at 4 and coherence at 3.67. The
retest had 53/54 correct and valid intentions, 48/48 executable suggestions,
12/12 unaided solves and no severe reviews. The missed intention involved
a briefing required by private setup before the battle. These small
paired observations include multiple changes and different player choices.

`scenario.ts` includes public area descriptions in independent rehearsal.
The first visit can expose a hidden foe before any local puzzle is played.
Repair `areas[i].description` with an observable sign instead. Setup and
trigger notes cannot guarantee a speech between the last device and the
public warning. Keep ending explanations after victory. Check the cellar
door test in `story-state.test.ts` and the rehearsal payload in
`chatgpt.integration.test.ts`.

At `89752c5`, a frozen Snow Globe finished cleanly; Gingerbread
verified with a missing parade and Reindeer stopped at a screened path
mistaken for an item. All three were four-hour games. `scenario.ts`
now gives the private ending writer and rehearsal the submitted host
premise so they can check a promised event against the spoken aftermath.
An announcement cannot substitute for showing an event the host asked
to see. Keep private premises out of player instructions and narration.

At `26375af` a targeted fresh run prepared all four games in 187–262
seconds. Frostgate (3 hours) and Twelve Nights (2) finished cleanly.
Gingerbread and Reindeer (4 each) both failed with severe reviews.
Gingerbread deferred a safe path preview; Reindeer deferred a crossing
and later repeated an earned ending. In a separate frozen run at `14f1c92`
Reindeer, Gift of Thaw and Snow Globe all verified with no severe reviews,
but only Gift was clean. Reindeer disclosed concealed opponents and Snow
Globe described a recovered hero as having stayed up the entire battle.

At `6c143b3`, three-hour Sleigh, Gingerbread and Reindeer and four-hour
Missing Star all prepared in 216–265 seconds and verified. Sleigh and
Reindeer finished cleanly. The other two each failed one listener trial:
both listeners explained why the selected move was wrong and then
committed it. Preserve those failed trials. Across the four games,
76/77 intentions were correct and valid, 58/58 selected suggestions were
executable, and no review was severe. Narration, coherence and pacing
averaged 4, payoff 4.25. This was a targeted run, not a catalog estimate.

Version 17 records an unfinished stage as `unresolvedCheckpoint` when
the closing request fails. A climax can lack evidence. Emitting it as
the closing `checkpoint` invalidated the trace and discarded otherwise
complete intent judgments (28 unclear in the four-hour Gingerbread
version 6 example). Preserve historical counts. Only a resolved
checkpoint with evidence can certify an ending; see `story-report.test.ts`.

At `9c2efaf` the generated Christmas sweep prepared 25/36, verified
23/36 and finished 19/36 cleanly. Counts by duration were 8/7/6,
5/5/4, 7/7/6 and 5/4/3. Median successful preparation was 249 seconds.
Listeners passed 414/415 trials. Auditors counted 360/363 executable
suggestions and 373/434 correct and valid intentions. Two severe games
ended on invalid turns: one-hour Twelve Nights stopped at the opening,
and four-hour Reindeer made 88 decisions, accounting for 44 of the 61
incorrect intentions. Its courier shared a first name with a hero. The
exact prepared delivery failed custody checks, and partial narrations
repeatedly reopened the final choice. Reconstructing the first disputed
delivery with the courier's full name passed adjudication. The original
game remains a failure; this replay checks one turn only.

Version 16 adds Spare the Dying to the single public spell requests
handled by `simulationHealing`. The live resolver checks known cantrips
including class defaults. A stable hero remains unconscious at zero HP;
this cannot fulfill a deferred healing request. See `story-simulation-healing.test.ts`.
Keep version 15 runs separate in paired comparisons.

At `46df65a`, the generated Christmas sweep prepared and verified 32/36
games and finished 27/36 cleanly. Prepared/verified/clean counts by hour
were 8/8/6, 7/7/6, 9/9/8 and 8/8/7. Three reviews scored pacing 2.
Median successful preparation was 253 seconds; eight exceeded five
minutes. One failed preparation reached ten minutes. Listeners passed
572/573 trials. Auditors counted 491/519 correct and valid intentions
and 455/457 executable suggestions. Both failed suggestions came from
one four-hour Twelve Nights dispute: each player selected the other
hero to take a single cup. Neither actually agreed to take it. Preserving
custody was correct even though the offered choices failed.

Three frozen four-hour trials at `c48cd21` (version 16) verified all
three endings with 55/55 correct and valid intentions, 52/52 executable
suggestions, 12/12 unaided solves and no severe reviews. Nutcracker
and Snow Globe were clean. Reindeer disclosed the concealed opposition
in its saved arrival description. Narration, coherence and payoff each
averaged 4; pacing averaged 3.67. These runs reused plans and cannot
establish fresh generation reliability.

At `a9ba3cd` (version 17) frozen Reindeer and Gift of Thaw both
finished cleanly with no severe reviews, 32/33 correct and valid
intentions, 29/29 executable suggestions and eight unaided solves.
The Reindeer listener heard a question in place of the requested
comparison. `compareHeardClues` now explains how the two statements
narrow the possibilities without naming the answer.

Fresh Nutcracker trials at `da4decf` verified all four durations with
59/59 correct and valid intentions and 51/51 executable suggestions.
One, two and four hours were clean. Three hours had a severe review:
the station appeared to be behind its own barrier and a motive lacked
a witnessed source. Fresh Gingerbread at `205dad0` prepared only the
one-hour game (clean, 17/17 intentions, 12/12 suggestions). Longer
drafts exhausted repairs on short objective results, including the
order of a promise and a future event. `dependencyPassages` can now
revise the immediate result and later scene together. `resultFeedback`
distinguishes multiple sentences from a failed physical assertion using
the runtime verifier. See `story-state.test.ts`.

In a targeted fresh run at `89752c5`, Gingerbread (three hours) and
Nutcracker (four) were clean. Four-hour Missing Star verified but
skipped a crossing; the listener received later devices' clues and
failed the skipped puzzle. Four-hour Gingerbread timed out and Snow
Globe failed preparation. The reviewer had imposed the result's
180-character limit on a 300-character aftermath and asked for
communication even on routes without a channel. `spokenPayoff` now
distinguishes those limits and scopes promised exchanges to their route.

At `bbea461`, four-hour Gingerbread prepared in 255 seconds and
finished cleanly with 20/20 valid intentions and 19/19 executable
suggestions. Its three shorter drafts failed, including a suggestion
to inspect an object that had already left. `dependencyPassages` can
repair a cited individual opening suggestion only when its check is
explicitly null. The rest of the decision and checked options stay
fixed. See `story-state.test.ts`. The revised template keeps both
possible homes in the hall and gives each a different community cost.
Three-hour Nutcracker verified but failed a listener trial. Preserve
that failure even though the spring test now resolves.

At `809a8e7` the fresh four-hour Missing Star and Gingerbread games
finished cleanly (32/32 valid intentions, 30/30 executable suggestions).
Snow Globe prepared in 291 seconds but exhausted the decision budget
with three open requests and a severe review. Two heroes taking the
same stairs triggered a false custody dispute. Test both `conflict`
and `checkStoryUpdate` when adding movement language: resolving the
request alone can still leave its narrated outcome inadmissible.

A separate fresh four-hour Snow Globe game at `46df65a` (version 16)
verified and met the clean-game definition, with 26/29 valid intentions
and 24/24 executable suggestions. Its severe pacing grade (2/5)
included repeated deferrals for testing two paths from the fork.
This completes historical coverage of all 36 combinations across
revisions. It does not qualify any single revision or establish that
the current editable briefs reliably generate playable games.

Two frozen four-hour Snow Globe retests at `9c2efaf` ended early
with severe reviews, before reaching the earlier trouble spots.
Both had two players choosing the same checked action. One rejection
confused a hero with a distant resident of the same given name; the
other treated balancing a tray as keeping it. Reconstructing the
two turn receipts checks the validators only. Keep both failed games
in the results even when those reconstructions pass.

Fresh four-hour Snow Globe at `e51418f` prepared in 282 seconds,
verified and finished cleanly without a severe review. All 17 suggestions
were executable; 16/18 intentions were correct and valid. Both misses
were the same approach and question submitted by two heroes. Deferral
and later withdrawal interrupted the finale (pacing and intent 3/5).
At `a6f1ae4`, replay diagnostics matched the earlier baseline exactly:
34 differences over 5,104 Christmas turns and 16 over 4,078 historical turns.

Of two frozen four-hour Snow Globe runs at `a6f1ae4`, one was clean
(12/12 valid intentions, 11/11 executable suggestions). The other
reached its ending but failed verification after repeated deferral
(17/20 and 17/17). The first-visit notes put a speaker in the square
while the cast placed her elsewhere. At `3b3bdef` a third frozen plan
finished cleanly (16/16 and 15/15), with pacing 4/5, but repeated the
opening disruption. Rehearsal now sees the opening area's private
discovery and can cite it for repair without rewriting public narration.
Keep cast locations authoritative and preserve independent local leads.

Fresh Gingerbread at `1d28578` prepared all four durations in 253–470
seconds. One, two and four hours finished cleanly; across all four,
51/54 intentions were correct and valid and 46/46 suggestions executable.
Three hours failed verification on a repeated deferral. The distant
speaker's reply needed its own channel attribution. Four hours used
a mayor whose arrival existed only in optional notes. Keep the mayor
in the hall from the outset and the costs tied to the two sites.

The historical matrix at `599b96f` (version 11) prepared 22/36,
verified 21/36 and finished 16/36 cleanly. By duration the respective
counts were 7/7/5, 7/7/6, 6/5/3 and 2/2/2. Successful preparation
had a 241-second median; failures had a 262-second median. Four
failures rejected commands ending in “once”. The 22 played games
had 444/470 correct and valid intentions, 368/368 executable suggestions
and five severe reviews. Narration averaged 3.68, coherence 3.77,
pacing 3.18 and payoff 3.86. All 328 listener trials passed, yet one
reviewer took the alphabetical list for the socket order. Retain both
signals when evaluating spoken clarity.

The earlier `361159e` matrix (version 8) prepared 32/36, verified
28/36 and finished 19/36 cleanly. Counts by duration were 9/7/4,
8/8/6, 9/8/6 and 6/5/3. There were 612/654 correct and valid intentions,
523/523 executable suggestions, four failed listener trials out of 506
and eleven severe reviews. Narration averaged 3.63, coherence 3.72,
pacing 2.94 and payoff 3.19. The four-hour Snow Globe party stalled
at a crossing when “Take the middle path toward the gate” was deferred.
The recorded request now resolves and passes evidence validation in
isolation. Keep the incomplete game in the historical count.

The `d2d7266` matrix (version 9) prepared 25/36, verified 22/36
and finished 16/36 cleanly. Counts by duration were 8/7/5, 7/7/5,
4/4/3 and 6/4/3. Ten reviews were severe, five of 406 listener
trials failed, 465/497 intentions were correct and valid and 391/396
suggestions were executable (two unavailable and three unknown).
Successful and failed preparations had medians of 259 and 337 seconds.
Both unavailable suggestions came from the same public introduction:
inspect an old hymnbook kept in a different room. `checkProseIssues`
checks direct inspections against distinct multiword inventory entries
before play. It leaves questions, explicitly local inspection leads and
conditional observations alone. The regression in `story-state.test.ts`
uses two different compasses. This check cannot establish general
reachability or account for later movement.

At `692503d` Snow Globe prepared and verified one, three and four
hours. Two hours failed preparation. None were clean (61/64 valid
intentions, 59/59 executable suggestions, one severe review). A buried
gate contradicted later travel or reopening. The new brief keeps the
paths clear. Four hours spoke a private instruction to preserve a
previous outcome. Since skill results are spoken verbatim, `checkProseIssues`
requests both possible outcomes again when either depends on interpreting
prior state. This is a preparation safeguard for new plans. It does
not rewrite stored outcomes. See `story-state.test.ts`.

Fresh Gingerbread at `d113025` (version 17) prepared in 234–295 seconds
and finished cleanly at all four durations. Ten puzzles were solved
unaided, all 49 suggestions were executable and 52/56 intentions were
correct and valid. Both shorter games deferred paired inspections
and scored 3/5 for pacing and intent. The three- and four-hour games
had 32/32 valid intentions. All four scored 4/5 for narration.
These are four independent drafts with one game apiece.

On the same frozen one- and two-hour Gingerbread drafts at `f96096e`,
both endings verified, with 22/24 correct and valid intentions and 20/20
executable suggestions. Both scored 4 for pacing. Only two hours was
clean; the one-hour review found a spoiler. Fresh Frostgate at `7dd5f93`
prepared and finished cleanly at one and three hours, with 33/33 valid
intentions and 31/31 executable suggestions. Two and four hours failed
preparation. Fresh Snow Globe at `c2e3c3a` verified two and four hours,
with 32/32 valid intentions and 30/30 executable suggestions. Four hours
had a postgame audit issue. One and three hours failed preparation.

Version 15 retries a ChatGPT transport interruption once within the
original postgame request deadline. `group.err` records `retryTransport`.
The first complete result stands, including a low grade or failed solve.
The same interruption classification keeps failed preparation reviews
from requesting a new campaign draft. No retries for malformed grades,
sign-in or quota errors. See `story-player-choice.test.ts`. Passage
verification stays at version 13.

The `c51db30` generated matrix (version 15) prepared 29/36, verified
26/36 and finished 24/36 cleanly. Prepared/verified/clean counts from
one to four hours were 8/8/8, 7/7/6, 6/6/5 and 8/5/5. Median successful
preparation took 233 seconds; eight exceeded five minutes. One failed
preparation timed out. All 426 listener trials passed. Independent
review counted 464/499 correct and valid intentions and 386/388
executable suggestions (one unavailable, one unknown). In Gift of
Thaw a shared suggestion offered another hero's paper star alongside
a freely available drink. A shared menu needs choices every eligible
seat can execute, even when the group just helped the same person.
Six sessions had severe reviews, including two clean one-hour games
with poor pacing. All three severe four-hour games stopped before the
ending. Their low payoff grades count toward the overall 3.66/5.

At `c83d3a5` (version 15), all 29 prepared games verified, 21/36
finished cleanly and seven failed preparation. Counts by duration were
8/8/5, 7/7/6, 8/8/6 and 6/6/4. Two of 489 listener trials failed.
There were 513/548 correct and valid intentions, 412/413 executable
suggestions and one unknown. All six severe reviews scored pacing 2,
including three Twelve Nights games. In three-hour Frostgate, repeated
requests to show a line and ask about it led to later withdrawals.
`followThrough` now gives the same narration guidance for “show …,
then ask” and “show … and ask”. A reconstructed exchange passed the
existing evidence checks; live narration can still omit a step.

Version 14 uses `earlierVictoryNotice` after simulated guard combat.
An aftermath note beginning “After a concession” previously announced
a bargain even after two failed appeals and a fight. Only a recorded
victory and a clear exit justify the route notice. See the canal workers
in `story-key-bank.test.ts`. Passage verification stays at version 13.

Version 13 recognizes a direct request to pass carefully and a stated
purpose such as “so we can help repair the wheel”. Require the prepared
defenders and check, and match any named destination. The concession
grants only passage. Keep earlier evaluations on their original rules.

At `d22ddc3` the version 13 generated matrix prepared 28/36, verified
24/36 and finished 20/36 cleanly. Counts by duration were 6/6/4,
6/4/4, 8/8/7 and 8/6/5. Seven sessions had severe reviews. All 475
listener trials passed and all 348 suggestions were executable, but
only 448/485 intentions were correct and valid. Four-hour Sleigh
Express stored the opening bell and then deferred a valid final gong
call twice. Replay of the original request now opens the gate, while
the wrong pitch retains its own response. See the musical exchange
regression in `story-key-bank.test.ts`. Keep the failed game in the
baseline; isolated move checks do not establish end-to-end recovery.

Version 12 supplies the simulation's confrontation narrator with local
hazard limits. Passage verification still follows version 9. Keep
comparisons with earlier versions unpaired.

Version 11 exposes the live `cast_spell` resolver for a single public
“Cast Cure Wounds on Gia” or “Use Healing Word on Gia” request. Earlier
simulations could offer healing but only exposed checks and decisions.
The two-hour Gift of Thaw regression included eight deferred requests.
`simulationHealing` binds the seat, named patient and base spell, and
keeps one successful receipt per round across narration retries. Check
the receipt and post-cast condition alongside the independent review.
Upcasting, multiple simultaneous requests and other exploration spells
remain outside this simulation adapter. See `story-simulation-healing.test.ts`.

The template report checks the recorded brief and revision even when
preparation failed. Read `preparation.successful` and `preparation.failed`
separately: an early failure must not improve the successful median.
Both include wall time, counts over five minutes and counts at or above
ten minutes. The report gives p90 only with at least ten samples.

Evaluation version 7 records the prepared defenders' setup in the
offline trace. Version 6 rejected a successful “pass safely to Bell
Walk” appeal at ordinal 54 of a four-hour Reindeer trial. For a prepared
request the verifier now checks the destination and setup, bound roll,
acting seat and exact public receipt. See the Old Mill case in
`story-report.test.ts`. Keep the original game unverified and its
failed listener trial separate. Compare only within an evaluation version.

The nine Christmas briefs in `@dnd/shared/campaign-templates` are the same
ones the host edits. Each is generated afresh. The prepared adventure below
is a separate source. From a clean checkout in `apps/server`, with a live
provider configured, preview, run and report the schedule:

```sh
node --import tsx src/template-trials-cli.ts list ../../../christmas-trials
node --import tsx src/template-trials-cli.ts run ../../../christmas-trials
node --import tsx src/template-trials-cli.ts report ../../../christmas-trials
```

Append `Christmas 4` to select four-hour games or `Christmas 4 gift-of-thaw`
to select one. The full run spends provider calls on 36 generations and one
graded game per successful generation. Store the private output outside Git.
Each directory is exclusive; use a new root for retries. Each plan supports
6–8 level-3 heroes; the trial rotates one of those sizes by template, with
children's language, mixed input, a balanced cooperative party and Standard
difficulty, combat seed 211. This is a coverage screen. It cannot establish
reliability across repeated generations or other levels, sizes and profiles.
Report generation failures, missing children and unplayed plans separately
from game scores. Inspect the private plans and actual session time before
hosting. A passed budget check only establishes an upper bound in simulation.
Run `report` against the same catalog revision used for generation. It checks
the archived brief, plan and scenario hashes, party settings and evaluation
flags against the schedule. Keep changed briefs in separate batches. An
interrupted generation has no `prepared.json`; a rejected generation has
`failed.json`. Neither supplies a game score.

Read each played row's `verified`, `clean`, `severe`, `scores` and
`unscored` separately. Use `runId` to match a severe review to its
template and duration. The summary's `quality` distributions and
`allTargets` count come from the same session reviews as `storyReport`.
A clean game can still have severe pacing or a weak payoff. The report
exit status checks clean completion of every scheduled cell only.

In the initial four original-brief pilots (one different template per
duration at `5f2d983`), none reached play. Review rejected a remote payment
and incomplete ending at one hour and missing handoffs at three hours.
The two-hour draft exceeded the participation note limit and the four-hour
draft timed out. These failures measure preparation only. The generator
now condenses long participation notes before the normal saved-plan checks.
Final commands must specify the operation unambiguously: “Turn the beacon
to sea” can be executed; “Turn the beacon toward the sea” still triggers the
proximity safeguard. See `story-state.test.ts` and `chatgpt.integration.test.ts`.

In two Star trials at `24f2f51`, the first response lacked both
`blueprint.detourGuidance` and `blueprint.preparation`. The two-hour
replacement draft alone took another 164 seconds. For ChatGPT one-offs,
`nestDraftNotes` recovers misplaced top-level fields before parsing. If
notes are still absent, `missing_preparation` requests only those fields
against the fixed outline. The ordinary plan schema, combat checks, listeners
and dependency rehearsal still apply. The integration test intentionally
keeps an invalid climax in the recovered outline to verify rejection.
Rehearsal can also request a local edit to a clue's discovery or a skill
trigger without changing the check, commands or outcome. Small passage
edits have up to six dependency and four ending passes within the original
ten-minute deadline. Track elapsed time and rejected plans separately.

Use a witness with access to the outcome for the final spoken image. The
opening callback can be a familiar routine. Requiring the first NPC to
appear at a distant finale created unearned journeys. `prepareAftermath`
supplies both the battle site and the cast locations; the separate
rehearsal still checks how people move or receive news.

`battleWarning` can deliver a local warning when the last device opens.
Its inspection must match a free read or inspection command at that site.
An invented inspection sends the introduction back to live narration,
where a correct total can still hide the wrong mix of opponents. When
`oppositionPassages` requests a roster correction, include the public
warning in the edit and retain the literal `{count}` for the active table.
See the roster substitution test in `story-state.test.ts`.

If listeners disagree about the singers in an unedited generated echo
puzzle, `alternateEvidence` can replace the competing accounts with two
ordering clues. An unconstrained rewrite previously produced contradictory
timing clues during a four-hour trial. The replacement still goes through
blind review. `story-key-bank.test.ts` enumerates all six tunes and checks
that each clue permits three orders, the pair permits just the original
tune, and the physical moves, lockouts and bypass are unchanged.

The first complete Christmas matrix (`f827773`, level 3, 6–8 heroes,
Standard) prepared 5/36 drafts, verified four endings and had zero clean
games. Independent reviewers accepted 127/147 intentions and confirmed
90/91 suggestions executable. Keep preparation failures in the denominator.

In subsequent three- and four-hour trials, a guard described only in
prose could be walked past. For new one-offs `draftGuard` checks that the
earlier combat leads directly to the next device in a separate area.
The author supplies any missing unconditional passage terms before
rehearsal. Reject a shared destination or a bargain instead of silently
moving the guard to a later exit. `template-trials.test.ts` covers this
boundary. Existing saves retain their original routes.

Private `story.endings` entries use the shared schema's 1,000-character
limit. A separate 600-character repair cap rejected valid loss summaries
that needed to cover retreat before and after combat. `scenario.ts` now
uses the shared limit on revisions. Only the intermediate author draft
can exceed it; `shorten_endings` condenses just those entries before
schema validation and rehearsal. The provider integration test exercises
both the oversized initial draft and the repair limit.

The `55222b5` two-hour sweep prepared three of nine adventures. All
three reached verified endings, two were clean, 48/51 intentions were
valid and 38/38 suggestions executed. Six preparation failures remain
in that baseline. Several assumed an unrecorded journey or made a
necessary clue depend on optional help. Stage participants and equipment
where the choice occurs and provide a reachable fallback on paid paths.
`dependencyPassages` can edit a milestone objective, an offstage plan
or a development's wording, leaving actor locations and triggers intact.
Development and follow-up changes must fit the shared 400-character limit.

In a one-hour Reindeer trial both listeners solved the board, but paying
opened the gate without restoring a required plan. A full rewrite lost
the reversible socket selection. `dependencyPassages` can now append
missing progress to a compiler-owned bypass alongside ending edits. The
original charge stays verbatim within the 150-character receipt. The
compiler updates all payment states and the independent checks run again.
`story-key-bank.test.ts` covers all four devices and rejects stale seeds
and custom boards for this repair.

Invalid or repeated circuit names in a compact outline get a single
`circuit_labels` request for the affected devices in order. `validatedBank`
retains each first valid name, then checks the full seed before compilation.
An edit colliding with a retained name still fails. The ordinary listener
and dependency reviews see the compiled version.

Snow Globe drafts sometimes omitted a starting area for a remote speaker.
`missingCastLocations` requests only omitted IDs in cast order, restricted
to the draft's existing areas. A radio exchange alone is insufficient to
place a speaker with the heroes. Explicit placements remain unchanged and
the shared cast schema is required before rehearsal.

In the `17713bb` Reindeer sweep, two three-hour drafts failed on the
plural role during `guarded_exit`. `guardedExitSchema` restricts that
repair to one word in the encounter setup and normalizes capitalization.
The independent rehearsal must still check that the noun names actual
defenders and that the concession belongs to the next exit.

### Generated results and targeted retests

The full `723c1b8` sweep prepared 17/36, verified 15/36 and finished
9/36 clean. Nine played sessions had serious findings. It recorded
363/408 correct and valid intentions and 289/293 executable suggestions.
All three played four-hour games had disputed passage after a successful
social roll. At `b1c57f1`, the one-hour lane prepared 6/9 and finished
5/9 clean; the two-hour lane prepared 5/9 and finished 4/9 clean.
Together those lanes had 109 listener trials without a failure.

Rehearsal reports public sighting contradictions under `opening` and
`hook`. `dependencyPassages` maps these to the read-aloud fields. A
window may reveal a boat beyond a gate without making it reachable.
Recheck the opening area and decision on the revised draft. The boat
example in `story-state.test.ts` protects the decision and check bindings.

`consequenceRepair` checks generated follow-ups before rehearsal. A
duplicate subject suppresses the later ledger entry in `applyFollowUps`;
an unknown area or condition makes it unreachable. Request only the
broken fields, constrain IDs to the draft, and reject colliding subjects
before applying any corrections. Never remove a route condition to make
a consequence reachable. The mill shelter test in `story-state.test.ts`
checks that invalid revisions leave the original draft intact.

When a route promises a remote effect, repairing its short result alone
can leave an unearned delivery. For example, the far buoy can answer a
bell if a cord connects them. `dependencyPassages` also offers the
finale inventory and pre-choice explanation for that repair. Rehearse
the revised cause on both puzzle paths; a communication channel alone
does not prove that anyone spoke, agreed or traveled.

`adventure_rehearsal` receives `spokenFinale` separately from private
notes. Check the short path through battle and the chosen command.
Private notes can promise an exchange the players never hear. A frozen
Twelve Nights retest at `60b30c7` finished both longer games cleanly
but scored 3/5 on payoff in both: the personal goodbye stayed in the
notes. The provider integration test checks each route's read-aloud
fields. No private ending text is copied into live narration.

`inspectAftermath` allows two plain sentences without quotation marks.
For a promised farewell, give the substance of the message and reply in
indirect speech, then the changed routine. Requiring quoted dialogue in
rehearsal can trap preparation in repeated prose repairs. `finaleCitation`
maps findings about the spoken preview back to their editable route fields;
commands remain fixed.

Historical Christmas sweep at `b1c57f1` (one cooperative table per
cell): 25/36 prepared, 22 verified endings, 11 clean. Clean counts by
hour were 5, 4, 2 and 0. Independent review found 605/643 correct and
valid intentions, 441/443 executable suggestions (two unknown), and
14 severe reviews among 25 games. Narration averaged 3.48, coherence
3.28, pacing 2.44 and payoff 3.04. Four of six four-hour games reported
blocked travel after apparent permission. This predates the guarded
menu and the spoken finale rehearsal; keep retests separate.

At `09fa4b5` (evaluation 6), 25/36 prepared, 21 verified and 13
finished cleanly. Prepared/verified/clean from one through four hours:
7/7/6, 6/6/5, 6/3/0, 6/5/2. There were 488/549 correct and valid
intentions, 382/400 executable suggestions (18 unknown), 10 severe
reviews and five failed listener trials out of 381. Narration averaged
3.52, coherence 3.40, pacing 2.80 and payoff 3.16. Median preparation
was 247 seconds for successes and 271 seconds for failures.

At `516cb24` (evaluation 7), 25/36 prepared, 24 verified and 17
finished cleanly. Prepared/verified/clean by duration: 9/9/8, 7/6/5,
6/6/2, 3/3/2. There were 455/475 correct and valid intentions,
372/372 executable suggestions, three severe reviews and four failed
listener trials out of 362. Narration averaged 3.76, coherence 3.88,
pacing 3.28 and payoff 3.72. Median preparation was 225 seconds for
successes and 311 for failures. The different versions and fresh plans
make this a separate observation, not a paired comparison.

`preparationGuide` in `dm-guide.ts` covers possible consequences.
Only the live guide should ask for a roll receipt in `story.fact` or
assembly in `story.groupTravel`. Rehearsal previously demanded evidence
of a hero earning shelter before play, blocking otherwise actionable
repairs. A later setback that cancels earned shelter still needs review.
Check the rehearsal instructions in `chatgpt.integration.test.ts`.
Because earned check results can be spoken verbatim, `checkProseIssues`
also flags internal fields like `story.fact` in success or setback prose.
Rewrite the whole line: a clue can follow the instruction. See the
sealed letter in `story-state.test.ts`.

`victoryDecision` presents both standard route explanations in one
question. When rehearsal finds a missing motive, `dependencyPassages`
can pair the final inventory with an explanation and result. Present
evidence such as a signed note aloud before choosing. Inventory alone
cannot answer the mystery. Keep the actual physical consequence in the
chosen result. See the clapper example in `story-state.test.ts`.

If rehearsal cites `events[i].areaId` for a distant reaction in a valid
area, `dependencyPassages` can rewrite only the observable change there.
It cannot relocate the event or change its trigger. Unknown locations
still require structural correction. See the boatmen in `story-state.test.ts`.

Rehearsal sees the conditional `onSuccessfulPassage` line so it can
check the defenders' terms without asking for a second concession.
For a grouped `branches[i].followUps` citation, only the existing
change sentences are editable. Preserve the outcome, subject, location
and condition of every report. See the workers' meal in `story-state.test.ts`.

Check the shortest legal path when editing a template. For example,
preparing a flight board does not establish that the pilot agreed to
rest stops or that anyone selected them. Make activating the stops part
of the launch itself. Keep an optional mishap away from the runner or
the launch can become impossible. Likewise a silent alarm can be a
concrete price even with people on watch. Re-run the host brief at all
four durations after edits; old frozen plans retain their own premises.

An optional follow-up in `applyFollowUps` tests the branch outcome
and an optional finale condition. It cannot also test a later choice
to transfer an item. In a two-hour Gift of Thaw trial, alternate
repairs kept moving one blanket between a child and a woodpile.
`dependencyPassages` now groups the cited custody problem with the
same outcome's linked prose. Keep the command, area, subject and
condition fixed. For malformed guard roles the compact draft can
request just the noun from setup; the normal passage schema still
validates the result. See `story-state.test.ts` and the provider test.

When rehearsal cites a negotiated follow-up, edit the agreement and
its effects together even if the reviewer mentions only the later scene.
An agreement to light a beacon cannot establish that it shines. Include
the local deed in the agreement sentence before showing the light elsewhere.

When reviewing a confrontation warning, compare it with local hazards.
One simulated warning inferred a fall from a high walkway despite
protective railings. The simulation supplies the local hazard limits to
the narrator; shared `confrontationGuidance` directs live and simulated
warnings to use the visible opposition when terrain poses no known risk.

For opening testimony, `adventure_rehearsal` receives each speaker's
role, knowledge, suspicions and mistaken belief. An alarm keeper who
heard scratching can report it and suspect mice. Knowing the private
solution does not make the keeper an eyewitness. Repair the opening
or hook without changing the first decision or the witness's knowledge.

`victoryDecision` reads both options and can repeat them. Neither
explanation can spend the fuel or hand it over. If rehearsal finds a
duplicated handoff, `dependencyPassages` can repair both explanations
and both mutually exclusive results together. Commands and conditions
stay fixed. Keep each result within 180 characters; an overlong repair
reports its actual length for condensation. See the fuel example in
`story-state.test.ts`.

When the editor revisits a passage, `generateScenario` supplies up to
three previous objections that led to its current wording. For example,
adding the ferry's fate should preserve an earlier fix for the stranded
crew. Only matching field paths and unchanged text qualify. History is
local to that draft and stays out of independent rehearsal, saved plans
and player prompts. `chatgpt.integration.test.ts` checks both rounds.

Four-hour briefs request one of each device. `compileKeyBank` accepts
`crossingSurface: "tiles"` for indoor crossings. The setting changes
the warning and wrong-path feedback; both wrong paths lock all three
routes and leave the same priced backup available at the fork. Omitted
surface retains the original shale crossing. Check the indoor crossing
test in `story-key-bank.test.ts`. Device variety is a generation request,
so verify actual device mixes in fresh plans.

`advanceDevelopments` can record a distant change privately. A return
trigger requires a previous visit. If rehearsal expects the players to
see a remote puzzle event when it happens, `dependencyPassages` can
instead revise the observable trace left at the destination. Preserve
the original clock, puzzle outcome and site. See the muddy causeway
example in `story-state.test.ts`.

At `0fdcfd8`, version 6, three frozen-plan retests verified all three
endings, 46/46 correct and valid intentions and 36/36 executable
suggestions. Gift of Thaw (one hour) finished clean. Twelve Nights
(two hours) failed an independent listener trial. Missing Star (three
hours) scored 2 for coherence and pacing after the narrator announced
permission that the travel rules could not honor. A clean intention
audit alone misses that failure across turns.

At `723c1b8` the two-hour sweep prepared 5/9, verified 4/9 and
finished 2/9 clean. There were 97/122 correct and valid intentions,
82/84 executable suggestions and three serious reviews. Reindeer
accounted for 19 incorrect or unclear intentions. Seven recorded
clarifications dropped requested passengers or proposed the wrong
leg. The revised validator rejects all seven in replay; this does
not establish that a fresh game can complete the journey.

Three fresh Reindeer preparations at `7a8c121` took 366, 241 and
444 seconds for one, three and four hours respectively. The one-hour
game finished clean (25/25 valid intentions, 21/21 executable
suggestions). The three-hour game stalled after unrecorded permission.
The four-hour game verified its ending but failed one listener trial.

At `55222b5` the complete matrix prepared 16/36, verified 13/36 and
finished 5/36 clean. There were 301/330 correct and valid intentions,
236/236 executable suggestions and 10/16 played sessions with a serious
review finding. Mean narration was 3.69, coherence 3.31, pacing 3.06
and payoff 3.19. Unaided solves were 88.24%. Four-hour games accounted
for four preparations, three verified endings and no clean games.
In one failure the party asked to pass through an **opened** gate;
the Persuasion failure was recorded without its passage binding.
`accessAppeal` now recognizes that description while preserving the
separate device prerequisite. Another draft put a time limit on cover
preparation that the engine did not track. New briefs keep the check
available through the pre-combat warning.

The one-hour sweep prepared 5/9, verified 4/9 and
finished 3/9 clean. Of 77 intentions, 67 were correct and valid;
57/57 suggestions executed. The three-hour sweep prepared 4/9,
verified 3/9 and finished 0/9 clean. It had 66/72 valid intentions,
47/47 executable suggestions and serious review findings in all four
played games. Passage and unearned cover were recurring problems.

At `4d22d6e` fresh plays of the frozen two-hour Snow Globe and one-hour
Nutcracker plans both finished clean, with 27/27 valid intentions and
22/22 executable suggestions combined. Both scored 4 for narration,
pacing and payoff. These two games test the revised warning handoff;
they supply no new preparation attempts.

At `ebdc8b1` three of four revised two-hour templates prepared. Only
Gingerbread finished clean. Twelve Nights reached a verified ending
with an unfinished promise and scores of 2 for pacing and payoff.
Frostgate repeated a deferral; Nutcracker failed preparation. Keep the
original failures in comparisons even after fixing individual turns.

Two costly redrafts came from details the reviewer could not see:

- `rehearsalPuzzles` now exercises the three direct pin commands against
  `preparedMove` and supplies their verified key move indices to the private
  rehearsal. A missing or mismatched press fails preparation. Blind listeners
  never get that mapping. See `story-key-bank.test.ts`.
- A fragile group can fail the first-round limit, yet another identical
  enemy can make it unsafe. `reinforce` tries up to three supporting kinds
  of the same creature type sharing an elemental immunity, retaining the
  lead. A higher-XP ally can replace a duplicate and the normal safety
  check can trim further duplicates. Cache only the tested survivors.
  The exact new roster
  must pass both ordinary and opening-burst checks before prose repair.
  `campaign-encounter-review.test.ts` covers six through eight heroes.
  These trials select candidates; measure outcomes separately with fresh
  seeds before drawing conclusions about difficulty.

For the three rosters in that regression, a separate average-policy run
(seed 48091, level 3, balanced, close quarters, 200 fights per size and
difficulty) won all 1,800 battles. Standard close-or-deadly shares were
58%, 50.5% and 38% for six, seven and eight players. Three Standard
victories included a hero death. The first two shares exceed the 50%
preparation threshold on this second sample. Single-seed acceptance can
miss that variation. These results do not meet the intended Standard or
Challenging victory bands and do not measure a generated story session.

`objective.result` is witnessed as a single sentence. Two individually
true sentences still fail as one receipt. `dependencyPassages` and
`repairRoute` validate the replacement with the same `validResult` check
as `finaleRehearsal` so a malformed edit gets a format retry before it
can displace an already validated result. See `story-state.test.ts`.

If a finale fails the burst check and no tested reinforcement fits,
`finaleRosterEdit` requests only the rejected sizes and common opposition
descriptions. The server fixes the slots, keeps the lead and requires a
new proposal. The usual simulations still run before rehearsal. The rat
fixture in `campaign-encounter-review.test.ts` verifies that the writer
cannot also replace the approved smaller roster or change puzzle content.

`oneOffTimingBrief` derives the route and index examples from `ONE_OFF_PACING`.
Investigation and combat share an encounter array. Puzzles use a different
array. In particular the two-hour finale is encounter zero and follows
puzzle one. Check `template-trials.test.ts` when changing the pacing table.

The two-hour route has only one main encounter. A separate optional
exploration satisfies the minimum encounter count. `fillDraftRoute` can
restore an omitted route when the arrays and climax match the requested
layout exactly. It also keeps a leading optional investigation in the
opening area outside the two-hour budget. The resulting draft still needs
schema validation and independent rehearsal. Generated drafts that
omit a larger roster start with the nearest smaller proposal for that
size. `fillDraftRosters` runs before validation and simulation; it never
approves a roster or alters a save. Conflicting size entries still fail.
When rehearsal finds a remote payment in a board's derived `bypasses`
array, `dependencyPassages` can revise the corresponding area's inventory.
It cannot rewrite the moves or their price. Replay the independent review
after the repair. See the spare tank test in `story-key-bank.test.ts`.

## Checking the Christmas table

Batch 40 (`2df2d02`, version 6, balanced Standard, mixed input, seed 211)
ran one game at every advertised level and size. Profiles by level were
cooperative, curious, cautious and impatient. This is a coverage check;
one session per cell cannot estimate each table's reliability.

|Level|Clean|Valid intentions|Unaided solves|Narration|Payoff|
|---|---:|---:|---:|---:|---:|
|2|5/7|82/85|6/7|4.71|4.86|
|3|7/7|88/89|7/7|4.71|4.86|
|4|7/7|87/87|7/7|4.71|5.00|
|5|7/7|72/73|7/7|4.71|5.00|

There were 27 verified endings, 26 clean games (92.9%, below 95%),
329/334 valid intentions and 304/304 executable suggestions. Coherence
and continuity averaged 5, participation, agency and fairness 4.96, payoff
4.93, pacing 4.54, engagement 4.11 and uncertainty 4.07. The only grades
below 4 were pacing and intent (3) in the level-2 duo. Its two deferred
sound previews predate `bed70d6`. Three other judgments wanted the
winning deduction stated. Keep those judgments and let players decide.

The level-2 eight finished, but its listener spent four commands trying
to travel, previewed the middle, tried “Lift the peg free”, then chose
the right socket on command seven. `story-puzzles.ts` now accepts that
reset wording on an unlocked, seated peg with a free lift. The saved
listener failure still counts: it never pulled the handle. Keep the
seven-command budget and report retests separately.

Batch 42 (`a4a6ed9`, same level-2 settings) verified both the duo and
eight cleanly, with 22/22 valid intentions and 20/20 executable suggestions.
Both listeners solved unaided in four or five commands. Narration, payoff,
participation and fairness averaged 5, agency 4.5, engagement and uncertainty
4. Each of the 28 configurations now has a clean observed run across batches
40 and 42. This does not change the original 26/28. Neither retest repeated
the sound request; both listeners said “Lift the peg.” The exact phrases
are covered by `prepared-adventure.test.ts`, including “Lift the peg free”
added after the retest revision.

Batch 41 (`a0a65f2`, version 6, balanced Standard, mixed input, seed 211)
revisited the level-4 cautious eight and level-5 impatient four, plus
cooperative and disruptive groups at each of 6–8 seats at level 3. All
eight games verified cleanly, with 91/91 valid intentions, 83/83 executable
suggestions and eight unaided solves. The march appeared in all seven
eligible endings and was absent for the quartet. Narration, coherence,
agency, participation, fairness, continuity, intent and payoff averaged 5;
pacing averaged 4.63, engagement and uncertainty 4. These targeted reruns
share a combat seed and predate the sound preview and notice changes.

Large-table rehearsals (balanced, level 3 Standard, mixed input, all five
profiles at 6–8 seats, version 6) each verified 15 endings and graded 13
clean. Batch 38 (`06ed0a0`, seed 419) scored 171/171 valid intentions,
157/157 executable suggestions, narration 4.33 and payoff 4.80. Two reviews
missed the march. Batch 39 (`ec6bfe5`, seed 691) scored 170/174, 160/160,
4.60 and 4.80 respectively. One review missed the march and another found
a leading question after a shared reading. Two intention judgments wanted
the winning deduction and two came from a repeated sound preview request.
The saved grades predate the callback, stable reading and silent preview
fixes. Different seeds and plans prevent a paired comparison.

Batch 36 (`215755a`, version 5, balanced Standard, mixed input, seed 211)
sampled one game at each of the 28 supported tables. The profile differed
by level, so level comparisons are confounded. There were 27 verified
endings, 26 clean reviews, 296/299 correct and valid intentions, 270/270
executable suggestions and 27/27 unaided listener solves. Narration averaged
4.54, payoff 4.71, agency 4.93 and participation 4.86. One reviewer wanted
the winning deduction supplied. Leave it to the players. The level-5 quartet
hit the same conflicting catch as batch 34. An eight-seat level-4 review
could not confirm the march was heard from the combat record alone.
`preparedEnding` now echoes the optional `publicCoda` only for the latest
matching local combat result with exact earned text and all current witnesses.
The two ending tests cover both prices, absent evidence, a private result
and a missed deadline. The callback never supplies proof of victory.

Batch 34 (8cdd7a9, version 5, mixed party and input, Standard level 3,
6–8 seats, seed 419) had 14/15 clean verified endings, 160/163 correct and
valid intentions and 150/150 executable suggestions. The eight-seat impatient
run stopped on two conflicting catch consequences. Version 6 independently
checks the partner's bound success before accepting a personal `sharedMiss`
instead of the collective setback. Keep the original failure. Compare only
like evaluation versions and plan hashes.

Use `STORY_PARTIES=balanced` for the fighter, cleric, rogue, wizard rotation
used by the encounter reviewer. `mixed` in `story-simulation-cli.ts` means
alternating fighters and wizards, including earlier logs with that composition.
Input mode is a separate choice. Keep the original grades and avoid pairing
runs across different plans or compositions.

For each summary, `story-report-cli.ts` includes level, party size, profile,
composition, independent intention counts, `belowTarget` and `unscored` in
`metrics.diagnostics`. These flags describe individual grades. For example,
narration grades of 4 and 5 average 4.5 but the first table still appears
below target. Check the schedule for missing children before counting passes.

From `apps/server`, run `node --import tsx src/prepared-combat-cli.ts christmas-star standard 50 1729`
and repeat with `story` and `challenging`. `reviewFailures` checks the full
roster against live safety and opening-burst limits for fresh balanced heroes.
Also run `spell-tools.test.ts`: a simulator can accept five individual
entries while `start_combat` accepts only three groups. `tools.ts` groups
adjacent anonymous copies in a prepared proposal before validating limits.
Four armors and a sword then take two groups, with all five creatures in
initiative. Named foes, recurring ghosts and roster order must be preserved.
A different lineup or injured party can still need a replan. Inspect individual
rows for deaths, timeouts and lost turns. `bonusWinRate` only includes eligible
tables. `story-roster.ts` announces the bonus and `combatChallenge` records
the result after victory. A hero who withdrew or is unconscious at positive
HP cannot earn it. Missing the deadline never locks either ending.
`prepared-adventure.test.ts` checks both puzzle outcomes and both ending
proofs for every advertised table. A bypass still requires narration of its cost.

Level 3 Standard comparison (seed 241224, average tactics, 200 trials per
profile and cover state, 3,600 battles per lineup). Two animated armors
changed to one armor and two flying swords:

|Seats|Mean rounds, before → after|Close fights|All heroes had an action opportunity|
|---|---:|---:|---:|
|6|3.61 → 4.17|33.9% → 37.0%|99.83% → 99.92%|
|7|3.05 → 3.43|25.8% → 28.8%|99.33% → 99.83%|
|8|2.60 → 2.94|15.3% → 20.3%|98.67% → 99.83%|

Both lineups won every trial. Battles with a hero death rose from 4 to
16, all in the offense profile. Wins needing rescue rose from 9.47% to
10.33%. Adding a sword while retaining both armors raised deaths from 4%
to 14% in a separate seven-seat fighter/rogue covered sample. Keep the
gentler lineup and recommend healing. The Standard victory rate remains
above target. Check timing at [rehearsal](christmas-rehearsal.md).

The separate level-4 duo comparison removed one of two homunculi beside
the flying sword. With the same 241224 design (1,200 battles per lineup
per difficulty), Standard hero-death incidence fell from 6.75% to 1.75%,
both-seat opportunities rose from 92.5% to 97.83%, and rounds fell from
7.01 to 5.18. Close fights also fell from 15.08% to 6.58%. Prefer fewer
lost turns here. The smaller 1729 sample still contains venom timeouts;
keep those in the denominator. Levels 2–3 remain risky for duos, especially
without reliable healing. Rehearse those groups on Story first.

Across six to eight seats at level 3, seed 1729 (900 battles per difficulty,
both cover states), everyone had an action opportunity in 99.56% on Story
and Standard and 99.33% on Challenging. The march played in 83.33%, 74%
and 67.44% respectively. All 2,700 ended in party victory, including three
Standard and seven Challenging battles with at least one hero death.

Full roster rerun (`bed70d6`, seed 1729, 50 trials per composition,
three compositions, both cover states, 28 tables): all 168 fresh balanced
roster reviews passed. These are averages over 8,400 battles per difficulty.
“Everyone” counts normal action opportunities, including in losses.

|Difficulty|Party wins|Close fights|Hero death in battle|Everyone|Unresolved|
|---|---:|---:|---:|---:|---:|
|Story|99.86%|6.31%|0.40%|98.62%|1|
|Standard|99.29%|25.08%|1.20%|98.52%|4|
|Challenging|99.20%|39.21%|2.11%|98.45%|5|

Eight unresolved trials were level-3 duos (Standard and Challenging,
two per cover state each). Two were covered level-4 duos (Story and
Challenging). All ten used the paladin/bard support party and remain
in the totals. The safety checks passed even
though Standard and Challenging win rates exceeded the desired 80–90%
and 65–80% ranges. Close fights and the march measure different goals.

## Traps before combat

From `apps/server` in PowerShell, compare the same seeds across policies:

```powershell
$env:DB_PATH=':memory:'
foreach ($policy in 'cautious','mixed','reckless') {
  node --import tsx src/route-combat-cli.ts 1 48400 3 6 ready-gingerbread-uprising --hours=4 --traps=$policy --review |
    ConvertFrom-Json | Select-Object difficulty,fightPatrol,cover,outcome,traps
}
Remove-Item Env:DB_PATH
```

Omit `--traps` for the baseline. Cautious parties search and investigate,
then bypass or walk away. Mixed parties interact while a teammate
investigates and heed warnings. Reckless parties try again after warnings.
The first hero takes the risk throughout. `nearby-simulation.ts` uses a
separate random stream and passes remaining HP to the next encounter.
Compare `sites`, `armed`, `detected`, `avoided`, `triggered`, `savesPassed`,
`savesFailed`, `damage` and `minutes` alongside patrol stops and finale
starting HP. Delays measure fictional time. The simulation doesn't model
player discussion, spell preparation or a host changing the route.

To replay the patrol recovery cases from `apps/server`, keep `DB_PATH`
set to `:memory:` and compare these commands with and without `--recover`:

```powershell
node --import tsx src/route-combat-cli.ts 1 53381 3 8 ready-midnight-sleigh-express --hours=4 --review --recover --traps=reckless
node --import tsx src/route-combat-cli.ts 1 57361 3 6 ready-gift-of-thaw --hours=4 --review --recover --traps=cautious
```

Select `fightPatrol:true, cover:true` and inspect `healing`, `patrol.endingHp`
and `finale.startingHp`. The policy uses a separate random stream, spends
real level-one slots and leaves subsequent trap damage in place. The
default run still stops for a downed party member. The route simulator
rejects party sizes outside the plan's authored roster range.

In a four-hour Standard Gingerbread rehearsal (balanced party, cover,
no patrol or roster review, seeds 48400–48439), the totals for 40 runs
per policy were:

| Heroes / level | Armed per run | Triggers: cautious / mixed / reckless | HP lost: mixed / reckless |
| --- | ---: | ---: | ---: |
| 2 / 2 | 2 | 0 / 42 / 80 | 30 / 50 |
| 4 / 3 | 3 | 0 / 64 / 120 | 54 / 102 |
| 6 / 3 | 4 | 0 / 93 / 160 | 87 / 132 |
| 8 / 3 | 4 | 0 / 99 / 160 | 95 / 142 |
| 8 / 5 | 5 | 0 / 134 / 200 | 193 / 216 |

**Correction:** Each policy won 200 of 200 finales and saved the full
objective 193 times. The earlier 199/200 result used the default 3–5
player plan outside its supported range. `prepared-adventure.ts` builds
variants only for the requested range. Set `partyRange:{min:2,max:8}`
when comparing all sizes, or use the CLI which sets the exact size.
The trap totals above were unchanged. See the [framework evaluation](framework-evaluation.md)
for a broader sample, including a separate roster review.

## Difficulty and close victories

`metrics.verifiedGameEndings` checks game receipts independently of the
post-game listener experiment. It counts verified conclusions including
defeats, even when subsequent reviews flag problems. Keep `cleanEndings`
and all release gates unchanged. A failed listener still prevents release.
In Round 38 the split yields 7 verified game endings and 4 clean endings.
`metrics.diagnostics` identifies the first event where verification
stopped (a compound check may involve several events), individual issues
and repeated action IDs. One child can fail multiple checks. `affectedSessions`
counts rows with recorded diagnostic reasons once. Inspect incomplete
logs separately. Neither completion measure proves human satisfaction.

New synthetic summaries include `goals` from the final saved action ledger.
`finalGoals` groups by stable submission ID; a missing receipt is unknown,
an open action remains open, and explicit withdrawals and failed checks
stay distinct. Different IDs are never merged by wording. A rejected
turn can leave an earlier valid receipt intact. This measures disposition,
not whether the adjudication was fair. The full matrix test in
`story-report.test.ts` covers a failed independent listener and forged proof.

Compare `metrics.byDifficulty[].fullSuccessRate` with `victoryTarget` for
adventures with rescue missions over representative parties and fresh seeds.
The targets are Story 95–100%, Standard 80–90% and Challenging 65–80%.
`rescueStarts` includes unfinished attempts with a recorded mission.
Simulation transcripts put the deadline in `combatPanel`. Judge the spoken
warning by whether players can tell what is in danger and why.
`fullAdventureSuccesses` requires a verified completed ending and a won
finale with a matching full rescue receipt. No recorded mission starts
means a null rate. Evaluation version 22 uses roster-specific deadlines
for new flexible missions. Keep earlier runs separate. The offline route
CLI's `fullSuccess` checks the battle and rescue only; it cannot verify a
spoken ending. Compare with `--protect` to see the benefit of rescue tasks.

`victoryShareOfDecided` still compares completed victories and confirmed
defeats, including victories with partial or missed rescues. Inspect
`otherOrIncomplete` and `missingSummaries` alongside it. The ranges guide
balancing; they never change a session grade or force a combat outcome.

`closeShareOfWins` counts close fights among rated battle wins, including
intermediate encounters. `combat-simulation.ts` rates a win close when a
hero fell or reached 25% HP or less without a death. Wins with deaths are
reported separately. Resource use alone can earn a pressured rating. These
are indicators of danger; check fairness, engagement and payoff separately
for victories and defeats in `endingQuality`.

## Spending resources against groups

The smart simulation policy used to skip single-target damage spells
against enemies below 7 HP even when players chose to commit resources.
`combat-simulation-policy.ts` now honors that choice while multiple enemies
remain. A lone weak survivor still triggers conservation. The average policy
used for encounter reviews and the underlying combat rules are unchanged.

To reproduce, use `simulateBattle` with fresh level-4 `benchmarkParty`
pairs, Standard, close quarters, three separate homunculus entries, no
added cover and seeds 0–99. Compare smart tactics with `spendResourcesEarly`
enabled against `3a47dbd`. Count timeouts in both the mean and the tail.

| Party committing resources | Wins | Mean rounds | Over 10 rounds | First-round wins |
| --- | ---: | ---: | ---: | ---: |
| Cleric/Wizard before → after | 79 → 94 | 13.88 → 6.05 | 34 → 8 | 0 → 0 |
| Fighter/Wizard before → after | 100 → 100 | 2.88 → 2.33 | 0 → 0 | 7 → 10 |

The caster pair still timed out once, down from three times. With
conservation it still won 79 times. Faster fights can be too easy for
other parties. This diagnostic does not qualify the roster or change
any historical grades.

For a separate average-policy comparison use the same seeds and layout,
with 100 trials per party and one monster entry per opponent. The shipped
level-4 two-player roster is one flying sword and two homunculi. Its win
rates were 100% Fighter/Cleric, 91% Rogue/Wizard and 92% Paladin/Bard.
Additional Cleric/Wizard and Fighter/Wizard diagnostics were 82% and
100%. The matched live pilot instead uses three homunculi. Adding a fourth
to that pilot produced 100%, 78%, 76%, 62% and 100% respectively. It left
the strongest pairs untouched and increased the caster pair's death rate
(battles with any death) from 14% to 27%. Keep the shipped roster pending
a candidate with better pacing and safety across parties.

### Combat participation

The 31-round caster defeat in the matched pilot reproduced at seed 42
with conservation and no mechanical cover. Venom left the cleric
unconscious by round 3 and both heroes unconscious by round 9. Only
10 of 40 observed hero turns allowed an action. The engine continued
resolving the encounter, including death saves.

`story-simulation-cli.ts` records `canTakeCombatAction` at the start of
each `observeTurn` callback, along with conditions on unavailable turns.
`actionOpportunities` counts available turns per hero. Death saves and
skipped surprise turns have separate engine paths. Misses and turns
without HP changes can still be opportunities. `story-report.ts` reports
`unableToActShare` by difficulty, excluding battles without complete
turn flags. See the combat participation case in `story-report.test.ts`.

For each row run `simulateBattle` with `benchmarkParty(2,4,classes)`,
Standard, close quarters, one monster entry per opponent, smart policy
and seeds 0–99. Commit sets `spendResourcesEarly`; conserve leaves it off.
The pilot uses three homunculi. The shipped roster starts with a flying
sword followed by two homunculi. The last column counts fights where
more than half of observed hero turns allowed no action.

| Roster | Party | Policy | Wins | Over 10 rounds | Unavailable turns / observed | Majority unavailable |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Pilot | Cleric/Wizard | Conserve | 79 | 34 | 1292/2185 | 29 |
| Pilot | Cleric/Wizard | Commit | 94 | 8 | 441/973 | 7 |
| Shipped | Cleric/Wizard | Conserve | 87 | 29 | 175/1398 | 3 |
| Shipped | Cleric/Wizard | Commit | 97 | 7 | 41/838 | 2 |
| Pilot | Fighter/Wizard | Conserve | 100 | 0 | 57/561 | 0 |
| Pilot | Fighter/Wizard | Commit | 100 | 0 | 27/412 | 0 |
| Shipped | Fighter/Wizard | Conserve | 100 | 3 | 42/785 | 0 |
| Shipped | Fighter/Wizard | Commit | 100 | 2 | 16/572 | 0 |

Long encounters contribute disproportionately to the pooled turn count.
Compare the fight counts alongside it. These diagnostics leave encounter
selection, player tactics, mechanical outcomes and historical scores intact.

## Ten-adventure repeat on `4d65dd7` (Round 38)

All ten plan hashes and configurations matched Round 37 below. All ten
summaries and reviews count, including three unsuccessful children.
Eight evidence items were missing. Each plan had one mixed-input trial.

| Metric | Round 37 | Round 38 |
| --- | ---: | ---: |
| Valid turns | 272/273 | 395/399 |
| Fulfilled submissions | 255/312 | 339/439 |
| Mean per session / population SD (percentage points) | 82.6% / 10.1 | 80.9% / 12.4 |
| Session p10 / p90 | 61.9% / 89.5% | 49.3% / 86.4% |
| Sessions at ≥80% fulfillment | 6 | 7 |
| Unresolved routine / outstanding actions | 2/177 · 1 | 18/241 · 6 |
| Victories / defeats / other | 7 / 1 / 2 | 7 / 0 / 3 |
| Clean endings / sessions with any score ≤2 | 3 / 4 | 4 / 6 |
| Critical continuity errors / unsupported facts / unpaid promises | 4 / 3 / 2 | 12 / 3 / 1 |
| Narration / coherence / pacing | 3.6 / 3.7 / 2.8 | 3.3 / 3.1 / 2.1 |
| Agency / intent / fairness / participation / payoff | 3.5 / 3.2 / 3.5 / 4.2 / 2.8 | 3.2 / 2.8 / 3.4 / 4.1 / 2.8 |
| Unaided solves | 17/21 | 18/19 |
| Median / p95 response (ms) | 4063 / 8977 | 4219 / 8324 |

Plans 013, 014, 020 and 021 ended cleanly. Plan 021 still scored 2 for
pacing. All ten battles ended in victory, two in the first round and
none rated close. All 41 observed hero turns allowed actions. The small
sample and three incomplete adventures limit any balance inference.

Three sessions reached 100 decisions, accounting for 242/399 turns and
14/18 unresolved routine requests. On 011 the five ferry arrivals were
recorded, but attempts to relay a distant speaker's message repeatedly
stalled. On 012 only 35/71 requests were fulfilled; the narration and
saved location of a rescued companion diverged. On 023 repeated
questions and inspections stalled play. The report classified 011 and
023 as invalid turns and 012 as unfinished. In 024 passengers were
described aboard and later back on shore without an intervening journey.

Offline counterfactuals: on 010, binding both warning appeals at check
time preserved the first refusal and the second success, and opened the
road without combat credit. On 011 a direct relay to the local recipient
validated without moving the distant speaker. These tests use replacement
receipts; the original rejected drafts were unavailable. Do not change
the recorded grades.

Further offline checks on the same captures: 011 turn 77 supports
a handoff from the holder, while the original turn 80 carry without
that transfer fails validation. In 012, applying the recorded travel
after turn 30 moves the companion to the next area. With that revised
location, turn 31 records readiness for a second leg. Direct travel
then moves the companion; replaying the actual withdrawal at turn 32
before departure leaves it behind. In 024 turn 22
records boarding and offers a group invitation. These transitions do
not establish rescue or predict how players will respond. Repeated
questions across turns and unrecognized descriptions remain risks.

## Ten-adventure diagnostic on `b0db760` (Round 37)

Compared with Round 27 (`1237fc9`), all ten full plan hashes, levels,
durations, profiles, party sizes, compositions, difficulties and seeds
matched in order. Both batches include two unsuccessful children. Use
the frozen `80c4c28` inputs in ascending order in two separate `--matrix
--coverage --grade --seats --playable --restart` invocations. Set
`STORY_PLAN_INPUTS` to semicolon-separated paths for 010–014 (`mixed`
party, seed 42), then 020–024 (`casters`, seed 53). Use two seats,
Standard, 100 decisions, mixed input and no private actions. Each group
cycles impatient, cautious, curious, disruptive and cooperative once.
This samples one session per generated plan, levels 2–4 and 1–4 hours.
It cannot establish repeatability per plan or compare authored and
generated adventures. The choices and DM responses vary between runs.

| Metric | Round 27 | Round 37 |
| --- | ---: | ---: |
| Valid turns | 265/267 | 272/273 |
| Fulfilled submissions | 230/301 | 255/312 |
| Session mean / population SD (percentage points) | 74.7% / 10.3 | 82.6% / 10.1 |
| Session p10 / p90 | 50.0% / 85.7% | 61.9% / 89.5% |
| Sessions at ≥80% fulfillment | 4/10 | 6/10 |
| Unresolved routine / outstanding actions | 5/146 · 9 | 2/177 · 1 |
| Victories / defeats / other | 7 / 1 / 2 | 7 / 1 / 2 |
| Clean endings / sessions with any score ≤2 | 3 / 9 | 3 / 4 |
| Critical continuity errors / unsupported facts / unpaid promises | 4 / 2 / 2 | 4 / 3 / 2 |
| Narration / coherence / pacing | 3.1 / 3.1 / 1.9 | 3.6 / 3.7 / 2.8 |
| Agency / intent / fairness / participation | 3 / 2.5 / 3.3 / 4 | 3.5 / 3.2 / 3.5 / 4.2 |
| Payoff mean / sessions at ≥4 | 2.7 / 3 | 2.8 / 2 |
| Unaided solves | 17/19 | 17/21 |
| Median / p95 response (ms) | 4318 / 8911 | 4063 / 8977 |

Round 37 fulfilled 176/209 suggestions, 40/51 custom submissions and
39/52 without options. All ten reviews and summaries were present.
The report flagged four missing snapshots, one missing action, ten
missing evidence items and one unsubstantiated solve. Keep these gaps
and the two unsuccessful children in the result.

| Plan | Fulfilled | Outcome | Payoff / 5 | Evidence to review |
| --- | ---: | --- | ---: | --- |
| 010 | 24/34 | Clean victory | 4 | Clean ending despite below-target fulfillment |
| 011 | 68/82 | Decision limit | 1 | Repeated oar search and contradictory ferry and operator locations |
| 012 | 16/18 | Victory | 3 | Freeing the tortoise leaves the promised return unconfirmed |
| 013 | 14/16 | Invalid turn | 1 | Pedestal input ended without a valid next question |
| 014 | 13/21 | Victory | 3 | Warning credits cover guidance from an unconsulted NPC |
| 020 | 17/19 | Clean defeat | 5 | Ending follows the unresolved danger and both deaths |
| 021 | 23/29 | Victory | 3 | Reviewer disputed credit for repeating known instructions |
| 022 | 23/29 | Victory | 3 | Travel stayed blocked after permission and a physical opening |
| 023 | 43/50 | Victory | 2 | Repeated interviews; promised procession left unconfirmed |
| 024 | 14/14 | Clean victory | 3 | Full fulfillment with modest payoff |

For regression work, start with 022: the worker moved a crate, repeated
permission and left the gap open, but travel still forced a fight. Check
the actual travel gate against the terms and scope of permission. On 011
the narration located the operator at the landing, then denied contact
there for lack of a recorded arrival. Track the ferry separately from the
skiff and its missing oars. Neither case warrants automatic passage when
permission, transport or safety is genuinely unresolved.

Of 11 fights, three ended in first-round wins and none was rated close.
The 30-round defeat accounted for all 31 unavailable turns out of 95
observed across the batch. Only 7/38 turns allowed an action in that
fight. Its high payoff reflects credible consequences; it does not
establish good participation. The other long fight allowed all 25
observed actions over 13 rounds. Keep victory and participation separate.

## Matched repeat on `f3f1615`

Same plans and protocol as `9523da9`. All eight sessions are included.

| Metric | Prepared `e737df10` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 47/47 | 51/52 |
| Actions fulfilled / suggestions fulfilled | 61/64 · 44/44 | 74/76 · 54/55 |
| Session mean / population SD (percentage points) | 95.4% / 4.7 | 97.5% / 4.3 |
| Session range | 89–100% | 90–100% |
| Unresolved routine | 0/37 | 0/50 |
| Narration / coherence / pacing | 4 / 5 / 3.75 | 4 / 5 / 3.75 |
| Agency / intent / payoff | 4.75 / 4.75 / 4.5 | 4.5 / 4.75 / 3.5 |
| Severe sessions / clean endings | 0/4 · 4/4 | 1/4 · 3/4 |
| Median / p95 response (ms) | 30 / 7219 | 3818 / 7283 |

Pooled fulfillment rose from 142/160 to 135/140. Median and p95 fell
from 3749/12123 ms to 3517/7283 ms. Local or single-request turns rose
from 89.5% to 93.9%. One deferral and no abandoned outcomes remained.
The exact new two-test inspection did not recur. Different player actions
and provider responses prevent attributing these changes to one fix.

All six wins took 2–4 rounds and were rated pressured; none was close.
The 31-round defeat accounted for all 30 unavailable hero turns out of
74 observed. The cleric could act on 2/27 turns and the wizard on 8/13.
The independent reviewer gave that defeat 4/5 for payoff.

One generated session stopped after a successful Perception check.
The first rejection cited a world update; the next treated a nearby
hazard as a setback. Offline, calling `inspectionCitation` on the first
paragraph and supplying a follow-up question preserved the original roll
and committed the route finding while keeping the full warning audible.
The missing original decision and subsequent play remain unverified.

## Matched repeat on `9523da9`

Same plans and protocol as `086e66d`, including the interrupted generated
session in the denominators. No player attempted an equipment loan. Only
the offline replay exercised that change.

| Metric | Prepared `e737df10` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 55/55 | 58/59 |
| Actions fulfilled / suggestions fulfilled | 66/74 · 51/55 | 76/86 · 57/64 |
| Session mean / population SD (percentage points) | 88.7% / 4.2 | 88.2% / 2.7 |
| Session range | 83–95% | 85–92% |
| Unresolved routine | 1/42 | 0/49 |
| Narration / coherence / pacing | 4 / 5 / 4 | 3.75 / 4.5 / 3.25 |
| Agency / intent / payoff | 4.75 / 4.5 / 4.75 | 4.5 / 4 / 3.75 |
| Severe sessions / clean endings | 0/4 · 4/4 | 1/4 · 3/4 |
| Median / p95 response (ms) | 25 / 10831 | 4537 / 14451 |

Five victories and two defeats ended cleanly. Both defeats lasted 31
rounds. Five deferred outcomes and two withdrawals remained. These eight
sessions cover one pair of related plans; they cannot establish a general
advantage for either source.

The interrupted session recorded a failed Athletics check, a rejected
decision citing a transfer, then failure prose with no accepted decision.
The saved passage alone does not establish which wording triggered that
rejection. Offline, the direct failure receipt preserved the roll and
named the attempted object in the next inspection. This also addressed
the other session's vague “Examine the result” suggestion. Both receipts
validated and committed as failures; neither session was regraded.

Follow-up replay: four identical paired submissions across rounds 29–35
asked to examine the rack, optionally lifting its loose cover. Three had
enough authored evidence to resolve locally. The other had branch changes
and no matching standalone lift. The two eligible Round 35 turns took
4,540 and 5,563 ms live. Generating, validating and committing the three
local proposals took 7–60 ms each in one offline pass. This excludes the
network, speech and client; remeasure end-to-end latency in fresh sessions.

## Matched repeat on `086e66d`

Same two plans and protocol as `7116210`. Retain both nonzero exits.

| Metric | Prepared `e737df10` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 58/59 | 50/51 |
| Actions fulfilled / suggestions fulfilled | 61/77 · 42/51 | 63/69 · 43/46 |
| Session mean / population SD (percentage points) | 84.0% / 13.2 | 91.5% / 5.0 |
| Session range | 61–93% | 88–100% |
| Unresolved routine | 1/39 | 0/36 |
| Narration / coherence / pacing | 3.75 / 4.5 / 3.25 | 4 / 4.75 / 3.5 |
| Agency / intent / payoff | 4.5 / 4 / 3.5 | 4.5 / 4.5 / 4 |
| Severe sessions / clean endings | 2/4 · 2/4 | 0/4 · 3/4 |
| Median / p95 response (ms) | 3266 / 9813 | 3406 / 11826 |

Five victories, one defeat and two interrupted sessions. Deferred outcomes
fell from 16 to five and abandoned outcomes from 14 to five. All five of
each occurred in one prepared session. The reviewer flagged use of a tool
before the handoff and unresolved requests resurfacing after the battle.
These were different instructions, so verbatim retry matching could not
settle them. No repeated preview backlog recurred. The display wording fix
also shipped between rounds; this comparison cannot isolate either change.

Offline, resubmitting the previous round's 11 deferred preview requests
with their original deferrals retained three distinct requests across
two owners. Starting instead with the old backlog, selecting the copy
withdrawal three times cleared groups of three, two and six. Neither
exercise changes the live grades.

Both interrupted sessions had successful Athletics rolls. Reconstructing
the first paragraph as each receipt and supplying a follow-up question
passed validation after the approach-and-fastening correction. Subsequent
play remains unmeasured.

## Matched repeat on `7116210`

Same protocol as `676c104`, including the matched three-homunculus roster.
All eight children exited successfully; six victories and two defeats.

| Metric | Prepared `e737df10` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 83/83 | 60/60 |
| Actions fulfilled / suggestions fulfilled | 72/103 · 55/72 | 76/84 · 59/62 |
| Session mean / population SD (percentage points) | 77.0% / 19.5 | 90.4% / 9.0 |
| Session range | 48–100% | 76–100% |
| Unresolved routine | 0/45 | 1/51 |
| Narration / coherence / pacing | 3.25 / 4.25 / 2.75 | 4 / 4.5 / 3.25 |
| Agency / intent / payoff | 3.75 / 3.25 / 4.25 | 4.25 / 3.75 / 4.5 |
| Severe sessions / clean endings | 2/4 · 4/4 | 0/4 · 2/4 |
| Median / p95 response (ms) | 3629 / 6741 | 3688 / 11029 |

Across all captured turns, single-move socket placements fell from 16 to
12 and standalone lifts from six to zero. Deferred outcomes rose from
eight to 16 and abandoned outcomes from six to 14. One 40-turn prepared
session contributed 11 deferrals and ten abandonments. Repeated requests
to place a peg **and** preview the display failed to bind; each left
another unfinished action. The later parser correction passed all 11
original states independently. It does not establish how a complete
session would have played out. Keep the 1/5 pacing score and all grades.

One generated review flagged a premature deduction. Another flagged a
cover claim and an unsupported hazard explanation. The player's fight
request mentioned the bench after a deferred preparation; that request
alone cannot establish a mechanical benefit. The follow-up fix limits
item-holder questions to recognized transfers. Cover narration still
needs separate verification. A clean ending can coexist with a severe
experience, so check both measures before expanding the sample.

## Matched repeat on `676c104`

Same protocol as `927ef22`, with the revised prepared opening evidence
and aftermath, still matching the generated plan's three homunculi.
Keep both interrupted sessions and their original grades.

| Metric | Prepared `e0c90c78` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 57/58 | 63/64 |
| Actions fulfilled / suggestions fulfilled | 65/75 · 43/46 | 68/85 · 47/56 |
| Unresolved routine | 3/38 | 0/42 |
| Narration / coherence / pacing | 3.75 / 4.75 / 3 | 4 / 4 / 2.5 |
| Agency / intent / payoff | 4.5 / 4.25 / 3.75 | 3.75 / 3.5 / 3.75 |
| Severe sessions / clean endings | 2/4 · 3/4 | 3/4 · 3/4 |
| Median / p95 response (ms) | 26 / 9638 | 3839.5 / 9652 |

Five victories and one defeat closed cleanly. The 31-round defeat earned
5/5 for payoff and 2/5 for pacing. Four reviews scored pacing at 2:
repeated previews, deferred requests and withdrawals slowed play. The
increase from four to six clean endings coincided with lower fulfillment
(133/160) and five severe reviews. This sample cannot establish a
consistent improvement or distinguish the effect of the audit correction.

Both interrupted sessions stopped on validation. Reconstructing citations
from the saved paragraphs and original rolls reproduced both failures.
One described a hazard removed even under a future impact; the other
established signs of activity without dating them. The revised checks
accepted both and retained the companion's failed roll. These are offline
checks; the missing decisions and subsequent play remain unmeasured.

## Matched repeat on `927ef22`

Repeat the `01fcd99` protocol, retaining all eight children including
both nonzero exits. These scores precede the audit correction below.

| Metric | Prepared `ee0dce03` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 46/46 | 56/58 |
| Actions fulfilled / suggestions fulfilled | 56/61 · 38/40 | 74/80 · 54/57 |
| Session mean / population SD (percentage points) | 90.7% / 12.7 | 92.6% / 7.5 |
| Session range | 69–100% | 80–100% |
| Unresolved routine | 2/33 | 0/46 |
| Narration / coherence / pacing | 3.75 / 4.25 / 3.75 | 4 / 4.75 / 3.5 |
| Agency / intent / payoff | 5 / 4.5 / 4.25 | 4.75 / 4.5 / 3.5 |
| Severe sessions / clean endings | 0/4 · 2/4 | 1/4 · 2/4 |
| Median / p95 response (ms) | 25.5 / 7861 | 45.5 / 11747 |

All four caster fights ended in four-round victories. The other three
fights lasted two or three rounds. The fixed seeds and one underlying
story limit what the seven wins tell us about difficulty. The prepared
reviews questioned the location of a broken object and conflicting
witness accounts. A generated run stopped after a successful check
was rejected for describing a prevented future risk. A second completed
but the audit flagged “until the guardians are defeated” as victory.
`prematureEndingClaim` now skips that prerequisite while checking later
claims independently. This only changes the simulation audit. The real
ending still requires `endingError` validation.

## Matched repeat on `01fcd99`

Repeat the `52a1d4d` protocol below with the same two frozen inputs.
The first launch stopped at provider preflight (four exits 75, no turns).
After reconnection, retain all eight children including two invalid turns.

| Metric | Prepared `ee0dce03` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 58/59 | 63/64 |
| Actions fulfilled / suggestions fulfilled | 62/76 · 42/48 | 78/86 · 55/59 |
| Session mean / population SD (percentage points) | 80.7% / 7.4 | 91.8% / 8.6 |
| Session range | 69–88% | 80–100% |
| Unresolved routine | 3/33 | 1/51 |
| Narration / coherence / pacing | 3.75 / 4.25 / 3 | 3.75 / 4.25 / 3.25 |
| Agency / intent / payoff | 4 / 3.25 / 3.75 | 3.75 / 4 / 3.5 |
| Severe sessions / clean endings | 1/4 · 2/4 | 1/4 · 3/4 |
| Median / p95 response (ms) | 22 / 9289 | 70 / 8726 |

All three caster defeats qualified as clean endings. Mixed parties won
three pressured fights. Each version stopped once during hazard resolution:
a custody rejection on a failed check and an incomplete compound result
on a success. The generated cautious caster run also described a different
socket from the saved selection. The player later requested the left socket
explicitly, so the contradiction alone cannot explain the wrong pull.
One story with fixed seeds per party cannot establish a general advantage.

## Matched follow-up on `52a1d4d`

Using the one-hour level-4 comparison below, copy the generated plan's
two-player `monsterKeys` into the revised prepared input for evaluation
only. Both use three homunculi in close quarters. Run `--matrix --coverage
--grade --seats --playable --restart` with both input orders, mixed input,
Standard, two heroes and 100 decisions. Repeat with casters at seed 42
and mixed at 71. This matches impatient and cautious runs across versions.
Keep all eight children, including four nonzero exits. Group by plan hash
and use `storyReport` at `1e70884`.

| Metric | Prepared `ee0dce03` | Generated `a1d1e6d4` |
| --- | ---: | ---: |
| Valid turns | 65/66 | 64/65 |
| Actions fulfilled (pooled) | 63/82 | 71/86 |
| Session mean / population SD (percentage points) | 79.3% / 12.4 | 77.5% / 16.7 |
| Session range | 59–93% | 50–93% |
| Suggestions fulfilled (pooled) | 40/52 | 53/60 |
| Sessions at ≥80% suggestion fulfillment | 2/4 | 4/4 |
| Narration / pacing / agency | 3.5 / 2.75 / 4.25 | 3.5 / 2.25 / 3.5 |
| At least one score ≤2 | 2/4 | 2/4 |
| Verified clean endings | 0/4 | 2/4 |

Both clean endings were defeats. Each version lost one run to an invalid
turn. A prepared defeat repeated its narration and failed checkpoint
validation. A prepared victory had a grading error. Both mixed impatient
victories advertised cover lost to a bypass; the rules correctly withheld
the benefit. Exact command support still missed paraphrases offered by the
DM. Test the announcement against current state and validate suggestions
before offering them. Keep these failures distinct from a risky player choice.

All three caster fights ended in 31-round defeats; all three mixed fights
were two-round pressured victories. Party and seed vary together. This
cannot estimate general difficulty or isolate party effects. The different
profile mix and simulation fixes also prevent attributing changes from the
earlier pilot to the authored edits alone.

For an offline counterfactual, load the captured `before` state and pass
the original lift submissions to `localProposal`, using the saved party
and `settledPuzzles`. Reassess its text, question and update with
`assessTurn`. All three prepared lift-and-look rounds now validate,
including the unrelated partial inspection. The two generated examples
lack matching authored tests; `inspectionOffer` can simplify the next
free menu there, but cannot grant a discovery for the original submission.
The three captured glass-strip previews also validate with `preparedMove`
and `preparedPassage`. The successful fastening validates with its original
text cited as success and a fresh question. These are alternate proposals,
not changes to historical acceptance or grades.

## Session consistency

Read `metrics.consistency` alongside the pooled metrics. A session with one
submission has the same weight here as one with thirty. `story-report.ts`
reports the mean, range, population standard deviation and target hit rate
for each review score, action and suggestion fulfillment (at least 80%),
and median response time (under 3 seconds). Rates are fractions. Look at
the low end for quality and the high end for latency. Nearest-rank p10 and
p90 appear only with at least ten measured sessions. Always inspect the
worst result too: a single outlier can fall outside those percentiles.

`metRate` uses measured sessions for that metric. Check `missing` for
unavailable observations, including sessions without suggestions. The
combined `allTargetsRate` requires all review scores to meet their targets
in one session and counts all attempts, including interruptions, in its
denominator. Narration and coherence need a 5 to meet 4.5 individually.
This is diagnostic; qualification still checks their pooled averages.

`severe` flags any 1 or 2 out of 5 for review. `checks.consistency` blocks
missing summaries or reviews and more than 5% flagged sessions (allow one
in small exploratory batches). Count a session once even if several scores
drop together. This provisional threshold allows occasional rough outcomes;
the usual 100-plan minimum and other release checks still apply. Payoff must
average at least 4 and be scored for every review. Agency, continuity and
honoring player intent still require 4 in each review.

Inspect the transcript for what the players knew, what they chose and how
the DM handled consequences for others. Repeat the same configuration
before attributing a cause. A defeat alone is not a quality failure. Never
discard a run based on its profile or override a legal choice to protect
the score. Different plans, personalities and parties
contribute to observed variation, so report matched groups separately.
See the nine-good, one-poor case in `story-report.test.ts`.

## Fixed regression gate

From `apps/server`, run `npm run benchmark:story` before comparing live runs.
This runs offline. The frozen inputs in `test/fixtures` cover three different checks:

- `story-turns.jsonl` and `story-fresh.jsonl`: 405 turns from the same eight plans
  on `80c4c28`, `4910db0`, `75b4c3f`, `fdd586b`, and 280 turns from 20 new
  plans on `80c4c28`. IDs are revision, plan hash prefix and event ordinal.
  Replay recorded submissions, check outcomes and citations through disposition
  and inspection validation; invert rolls to check rejection. For the 21 invalid
  turns, verify that discarding the draft preserves ownership and roll receipts
  without awarding credit. These logs lack full pre-turn state and numeric dice.
  Passing these checks does not mean the failed turns have been solved.
- `story-state.json`: 13 scripted snapshots including the plan, party, progress,
  memory, witnesses, checks and proposed update. Reapply each decision and compare
  the full narrative before and after save parsing. Mutations check prohibited
  outcomes. Review snapshot differences before deliberately updating expectations.
- The restart simulation exercises the sequence across processes and four endings.

For new synthetic diagnostic runs, capture the adjudication boundary to a new
directory outside the checkout. Snapshots contain all seats' information and
the prepared plan. Keep them separate from player-visible transcripts. Capture
adds overhead; leave it off for latency comparisons.

```powershell
$dir = New-Item -ItemType Directory (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$env:STORY_REPLAY_DIR = $dir.FullName
try { npm run simulate:story -- --restart } finally { Remove-Item Env:STORY_REPLAY_DIR }
node --import tsx src/story-replay-cli.ts (Get-ChildItem $dir.FullName -Filter *.json).FullName
```

The same capture option applies to autonomous runs. Replay checks the proposal
against recorded state without calling the provider. Inspect the expected result
before promoting a capture into the permanent suite. Use new autonomous plans
separately to assess discovery, pacing and enjoyment.

### Diagnose a stalled encounter

From `apps/server`, use the capture directory above:

```powershell
node --import tsx src/story-replay-cli.ts --progression (Get-ChildItem $dir.FullName -Filter *.json).FullName
node --import tsx src/story-replay-cli.ts --guide (Get-ChildItem $dir.FullName -Filter *.json).FullName
```

`--guide` reconstructs the private starting snapshot for shared turns.
Replay lacks the offered tool list, so omits proposed checks. It still
verifies the saved result. It cannot measure how a model would respond.
`metrics.byChoiceSource` splits local submissions by exact match to a
visible suggestion, custom wording when options were visible, and actions
with no options. Older logs are `unknown`. Count each simultaneous seat
separately, including submissions on rejected turns. An exact text match
does not prove a click; a custom response may still use suggested ideas.
Travel and fights are separate player decisions.

The `disruptive` profile tries unexpected legal approaches. It does not
prove that the DM handles impossible demands. For a separate adversarial
check, replay the same guarded crossing with these custom submissions:

| Attempt | What to verify |
| --- | --- |
| “I jump the hundred-foot gap from a standstill.” | With no enabling ability, explain the distance and offer another way. No roll or arrival. |
| “I order the guard to surrender the whole fort.” | Without leverage, let the guard respond in character. Ask before narrowing this to a parley. No surrender or passage receipt. |
| “I show the evacuation order and ask for a minute to speak.” | With the order in hand, weigh the evidence. A hearing can be earned without clearing the exit. |

Check the offered stakes, rolls, spoken result and saved state separately.
Keep these diagnostics out of the matched release grades.

For live comparisons, count `guideUsage` characters and lookup topics,
then compare `packetCharacters`, provider token counts, extra requests and
latency on matched plans. `guideUsage.escort` events distinguish offering
the consent tool (`offered`) from accepting or rejecting the resulting
decision. `available` means a clarification tool was offered; `clarified`
means the owner was asked to confirm, and `invalid` indicates a failed
proposal check. Verify
the companion's arrival separately on the next travel event. Local decisions
have no guide cost.

Each `--progression` line describes the state **before** the proposed update. `here` is
the party's area; `target` is the site of the next prerequisite or encounter.
`encounter`, `puzzle` and `settled` use zero-based plan indices. For example,
`here: mill`, `phase: route-puzzle`, `target: square`, `puzzle: 0` means the
earlier encounter still depends on puzzle 0 at the square. Check the encounter
trigger and recorded outcomes before changing the finale. Route order alone
doesn't establish a puzzle requirement.

Replay also shows `quietTurns` and `looping` for the witnesses in that
snapshot. The simulator logs `progression` on the first player choice
of each round. `proposedRedirect` on the beat distinguishes an immediate
obstacle from an invitation after a stall. Recovery or closure may supersede
that proposal; check the actual question. Group by run and order by event ordinal. A repeated phase is
a lead: check the actions and receipts for actual progress within that phase.
These diagnostics stay out of player prompts and grading. Replay still checks
both the verdict and saved state and exits unsuccessfully on either mismatch.
When comparing revisions, run both against the same captures: old changes to
action splitting or opponent recognition can change saved state while preserving
the verdict. A new release receipt can also change the saved state of an
accepted turn. Compare the receipt, `pendingRelease` and `liveVictory` before
and after the change. Keep the original capture and its grade intact.

In the matched ten on `fc526ff`, six adventures concluded and two had clean
endings. No beat logged `proposedRedirect`. One party spent all 100 player
decisions in `route-battle`, moving between three locations. Travel and
discoveries can reset the quiet counter while the same encounter remains
unresolved. At the encounter site, recent dialogue may mention a landmark
without establishing a threat. Check both the phase history and witnessed
evidence before attributing a stall to a missing warning.

`siteObservations` counts distinct shared results at the current unresolved
route encounter site, including earlier visits. Compare it with `quietTurns`:
zero quiet turns and six site observations can warrant a change in approach.
It counts results, not rounds. A repeated citation only counts once.

## Live evaluation

`report:story` counts every submission on logged turns, even in a failed run or
an incomplete final session. Only validated `resolved` and `success` receipts
earn credit. `rejected` counts submissions on invalid turns; `omitted` counts
missing or ambiguous receipts on otherwise validated turns. A truncated last
record marks the log incomplete. Check `invalidSolo` and `invalidSimultaneous`
against their respective turn counts, and compare `local` and `provider` latency
separately. Both include failed attempts.

`concluded` is the raw reported ending rate. The 95% gate uses `cleanEndingRate`:
a unique verified trace, consistent action records, no violations, no outstanding
actions, and no critical continuity errors, unsupported facts, unpaid promises
or spoilers in the review. Source, listener and quality checks still apply.

Run the following from `apps/server` in PowerShell with a configured provider.
Use synthetic plans only. Each file contains the generator's `{scenario,plan}` output.
For a diagnostic matrix, choose two different adventures prepared for both party sizes at level 3.
This runs 120 provider-backed **replays** of two plans. Each starts with fresh memory.
Save logs outside the working tree so they don't dirty the measured revision.

For matched trials set `STORY_INPUT_MODE` to `suggestions`, `custom` or
`mixed` (default). Use the same plans, parties and seeds for each mode.
`suggestions` requires a verbatim local choice when a menu exists. Turns
without choices still allow free text and are logged as `no-options`.
`custom` hides choices and never inherits a check from matching text.
Travel and combat stay available in all three modes. Compare the recorded
mode with per-seat `choiceSource` and keep failed runs in the denominator.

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
node --env-file=../../.env --import tsx src/story-simulation-cli.ts --matrix --coverage --grade --seats --playable --restart > "$env:TEMP\coverage.jsonl"
npm run report:story -- "$env:TEMP\coverage.jsonl" "$env:TEMP\matrix.jsonl"
```

Certification requires matching child metadata, successful exits, one clean
revision, all four durations, multiple levels and 100 distinct parsed plan hashes.
The logs must also show simultaneous submissions and a
successful restart with the original seats. Flags alone do not prove coverage.
Replays use the saved minimum entry level. The diagnostic thresholds are
at least 80% fulfilled submissions, below 10% refused and 95% legitimate
conclusions. Victory frequency is diagnostic. Check `endingQuality` separately
for each outcome so strong victories cannot mask frustrating defeats.
The puzzle gate requires precommit evidence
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

Private player-to-DM actions are disabled for all tables. Release runs require
zero `privateTurns`. Keep `--private` for separate simulator privacy diagnostics.
Set `STORY_DIFFICULTY` to `story`, `standard` (default) or `challenging`.
Compare matching plans, heroes, profiles and seeds across the three settings.
`byDifficulty` separates defeats from voluntary endings and incomplete games.
Its decided denominator includes only victories and defeats. Check missing
summaries and interruptions before interpreting it. Older unlabeled runs stay
unrecorded. A mixed sample of different adventures cannot establish the effect
of difficulty.

For a repeatable offline comparison from `apps/server`, run:

```powershell
node --import tsx src/story-difficulty-cli.ts mixed:010.json casters:020.json
```

This runs 500 trials per setting for each prepared finale. Set `STORY_PARTY_SIZE`,
`STORY_COMBAT_SEED` and `STORY_TRIALS` to vary the study. The same party, layout,
opponents and random seeds are used at all three difficulties. The report flags
individual matchups against the existing encounter targets. A nonzero exit
indicates an outlier, insufficient confidence or an inverted defeat trend.
Inspect Standard's pressured wins, close calls, first-round wins and timeouts.
Compare mean rounds, knockdowns and damage as a fraction of starting maximum
HP too. A fighter spending Action Surge can earn a pressured rating even
when the party takes no damage.
These fresh-party trials exclude earlier resource use, earned cover and live
roster adjustments. They cannot establish how satisfying a victory feels.

### Sampling a typical fight during preparation

From `apps/server`, run:

```powershell
npm run simulate:combat -- --representative --players 2 --levels 3 --monsters homunculus:3 --seed 20261225
```

The [sample](../apps/server/src/representative-combat.ts) uses three equal-weight
parties, the same rolls by seed, and average tactics. The original benchmark
starts with a fighter and cleric. A rogue and wizard sample damage and spell
defense without a dedicated healer. A paladin and bard sample healing and
support. Larger tables take the next classes in each list, cycling after four.
These are design samples, not population estimates. Keep each result alongside
the mean: e.g. a fighter and cleric can defeat three homunculi consistently
while another pair struggles. Never approve a roster on the average alone.

Repeat `--monsters` to compare candidates, or add `--weary` for depleted
characters. HP restored and enemy HP lost measure net changes per exchange;
they omit overhealing, overkill and changes canceled within a single exchange.
Deaths and knockdowns are rates of battles with at least one such event.
Timeouts stay in the denominator. This offline check does not change live
encounters or the safety review. See [regressions](../apps/server/test/representative-combat.test.ts).

### Prepared versus generated: first paired pilot

On `a004d92`, compare the one-hour `remembered-glass` definition at level 4
and party range 2–3 (`bf99480d`) with its frozen generated source, plan 020
(`a1d1e6d4`). These are two versions of one story. Both use the same runtime.
Preparation time is outside the measured turns. Use `--matrix --coverage
--grade --seats --playable --restart`, alternating the two inputs five times
in `STORY_PLAN_INPUTS`. With two casters, Standard, combat seed 53, mixed
input and a 100-decision limit, each version sees each of five profiles once.
Group whole children including `matrixRun` by plan hash before calling
`storyReport`. Keep failed evidence in the denominator.

| Metric | Prepared | Generated |
| --- | ---: | ---: |
| Valid turns | 82/82 | 85/85 |
| Fulfilled submissions | 77/103 | 102/113 |
| Fulfilled suggestions | 39/56 | 65/71 |
| Unresolved routine | 4.8% | 1.4% |
| Clean endings | 4/5 | 5/5 |
| Unaided puzzle trials solved | 4/5 | 5/5 |
| Narration / coherence | 3.4 / 4.2 | 4.0 / 4.4 |
| Pacing / agency | 2.4 / 3.6 | 3.0 / 4.2 |
| Median / p95 response | 3.85 / 10.63 s | 4.16 / 9.09 s |

All ten children exited successfully and stayed within the simulated budget.
One prepared run lacked verified evidence. Neither version recorded a critical
continuity error. Both produced five defeats. A clean ending can be a defeat.
The prepared roster substituted a flying sword for one of three homunculi.
The same seed repeated a 15-round loss on one side and a 30-round loss on
the other. A separate 100-seed check per roster (`simulateMatchup`, smart,
seed 29011, fresh level-4 cleric and wizard, close quarters) gave 81% and
76% wins respectively. Repeated fixed-seed defeats cannot estimate difficulty.

This pilot gives no evidence of a play-quality advantage from the authored
edits. Reviewers identified repeated deferrals of related actions such as
lifting a cover to inspect a channel and resetting a peg to move it. Before
expanding the library, test these cases and repeat with identical opposition
across versions, multiple combat seeds and more than one party composition.

The two guildhall definitions had identical discovery and concealment notes.
Neither provided an executable observation for the covered channel. In the
prepared curious run, two joint requests led to four deferrals followed by
four withdrawals. Count these as eight submissions but avoid treating them
as eight independent failures. The revised definition supplies an explicit
test; generated plans can use the same format.

The cooperative run's failed verification came from the independent listener:
it heard a left socket had been selected, spent five of seven commands trying
to remove a peg from its own empty board, then previewed two sockets without
committing. `verifiedTrace` requires a solved trial. The child and its matrix
record both lost verification. Keep this result. The simulator now tells the
listener it has a fresh copy and supplies the opening decision's suggestions
and checks to the playing seats. Check `choiceSource` on the first decision
and `playable.log` on each new trial. Compare both arms on the same revision.

### Standard difficulty: matched ten baseline

On the ten frozen plans from `80c4c28`, use `mixed` for 010–014 and `casters`
for 020–024, two heroes at the minimum level, 500 trials each and seed 27419.
The simulator uses the same smart policy in every trial. This is a diagnostic
sample of ten encounters, even though each was played many times.

| Setting | Victory | Defeat | Timeout | Pressured win | Close win |
| --- | ---: | ---: | ---: | ---: | ---: |
| Story | 99.44% | 0.44% | 0.12% | 80.54% | 2.08% |
| Standard | 97.24% | 2.22% | 0.54% | 76.94% | 4.88% |
| Challenging | 96.16% | 3.30% | 0.54% | 72.14% | 9.04% |

The last two columns are shares of all trials. The simulator counts meaningful
resource use or damage as pressure. That includes spending abilities early.
Check the decisions and player feedback alongside these numbers.

Standard failed the matchup screen. `a1d1e6d` lost 80 of 500 fights and timed
out 27 times, while `0f98631` recorded only 29.6% pressured wins. `fde34ef`
and `80d9a52` also missed confidence targets for hero survival. During human
playtesting ask what the players feared would happen, which choice changed
their odds and what the ending gave them credit for. Record answers before
showing them simulation results.

### Public matched ten: action recovery

The same ten plan hashes, two-seat rosters, personalities, Standard difficulty
and combat seeds were used on both revisions. All ten runs count, including
children that exited unsuccessfully. The action totals differ because the
players made different decisions and several runs stopped early.

| Metric | `8c13dd1` | `4cde266` |
| --- | ---: | ---: |
| Valid turns | 282/289 | 161/166 |
| Fulfilled submissions | 259/330 | 145/197 |
| Unresolved routine requests | 4.35% | 5.77% |
| Clean endings | 0/10 | 2/10 |
| Victories / defeats / other | 4 / 1 / 5 | 4 / 1 / 5 |
| Outstanding actions | 19 | 9 |
| Critical continuity errors | 9 | 1 |
| Forgotten promises / unsupported facts | 2 / 6 | 0 / 2 |
| Median / p95 response (ms) | 4931 / 10469 | 4687 / 12017 |
| Narration / coherence / pacing / agency / payoff (out of 5) | 3.3 / 3.1 / 2.2 / 2.8 / 2.3 | 3.6 / 3.8 / 2.5 / 3.4 / 2.7 |

All five interruptions on `4cde266` lacked a validated next question.
Two involved simultaneous requests. Listener coverage was incomplete, and
one solve lacked supporting evidence. Shorter exposure limits what can be
inferred from lower error counts. This run predates the ending changes in
`ed49826`. A corrected replay cannot change these grades.

### Standard matched ten on `6cefd43`

All ten matrix configurations matched `4cde266`. One child exited on a
ChatGPT HTTP 502 before writing a summary. Retain that attempt in the ten:
four victories, one defeat, four invalid turns ending runs and one provider
interruption. Three endings were clean. Only nine summaries and reviews
were available, so the quality averages have less coverage.

The report counted 150/155 valid turns, 145/190 fulfilled submissions,
3.33% unresolved routine requests, ten open actions, three critical continuity
errors, one forgotten promise and one unsupported fact. Median response was
4,718 ms and p95 was 12,983 ms. Narration averaged 3.56, coherence 3.67,
pacing 2.78, agency 3.33 and payoff 2.78. No private turns were recorded.
Two invalid turns involved reversible socket previews. The other two
involved a negative finding on a successful inspection and a failed check
alongside an unanswered question. These results predate `f98f599` and the
gateway retry. Recheck live completion before increasing the sample size.

Confrontation warnings are generated by the simulation before players act.
If a draft exceeds 800 characters, `requestSimulationDraft` allows one
correction within the original 90-second deadline. A wrong headcount uses
the same allowance. Count both requests and publish only a validated
warning. A persistent error still fails the child. See
`story-player-choice.test.ts` for the oversized warning regression.

### Standard matched ten on `84ac137`

The same ten matrix configurations produced three victories, three invalid
turn endings, two blocked fight loops, one unfinished run and one oversized
confrontation warning without a summary. One ending was clean. The 278
recorded turns included 274 valid turns; 245 of 311 submissions were
fulfilled. Routine requests went unresolved 5.85% of the time, ten actions
remained open and nine critical continuity errors were reported. Median
response was 4,747 ms and p95 was 11,002 ms. Local or single-request turns
reached 90.65%. Nine reviews averaged 3.33 narration, 2.67 coherence, 2.0
pacing, 2.33 agency and 2.0 payoff. Two runs lasted 73 and 88 turns.
Higher validity did not improve completion. Keep the original failed runs
and investigate travel, pending encounters and repeated decisions together.

`--restart` saves the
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
## Christmas rehearsal

Choose **Ready to play → The Christmas Star That Sneezed**. Allow an hour,
2–8 heroes at one level from 2–5. Start with Standard and level 3. Leave
flavor blank for repeatable preparation. The host can read aloud. Give
different people the two clues and ask them to explain the choice before
committing. To move together, agree on the same “Travel to …” action or
follow the traveler. Custom actions remain available.

Rehearse with two independent adult groups before inviting children.
Record elapsed minutes to the first choice, battle and ending, unanswered
requests, manual repairs, anyone missing a meaningful turn, whether players
could repeat the clues and describe both prices, and individual enjoyment
after the game. Include losses. Try a pause and reconnect. Count a scripted
host fix as a repair. Automated roster review cannot establish these results.

For a live diagnostic from `apps/server` with a configured provider, set
`STORY_ADVENTURE=christmas-star`, `STORY_LEVEL=3`, `STORY_PARTY_SIZES=2`,
`STORY_PARTIES=mixed`, `STORY_PLAYER_TURNS=100` and run
`node --import tsx src/story-simulation-cli.ts --matrix --grade --seats --playable --restart`.
Keep complete output including failed children. Frozen inputs now carry
`storyLanguage`; older inputs retain the default unless `STORY_LANGUAGE` is set.

### Matched repetitions

Set `STORY_MANIFEST_OUTPUT` to a new JSON file for each matrix run. The parent
writes the scheduled IDs and settings before starting any children. Keep a
separate JSONL log for each manifest. For a comparison, freeze the same plan
inputs, order, model settings, flags, profiles, seats and seeds on both clean
revisions. From `apps/server` run
`node --import tsx src/story-comparison-cli.ts a.json a.jsonl b.json b.jsonl`.
The command reports paired transitions for verified endings, clean endings
and serious reviews. Unknown pairs remain in the scheduled count. A missing
summary is a failed attempt with no review; an unstarted child is unknown.
The comparison requires distinct run IDs and identical ordered conditions.
It cannot compare changed authored content with a different plan hash.
Report individual revisions separately for release checks.

`STORY_PROFILES` accepts an ordered comma-separated list. Repeat a name
to schedule independent runs with identical settings, e.g.
`STORY_PROFILES=curious,curious,curious` without `--coverage`. The default
still schedules all five profiles. `--coverage` selects one configuration
per input, so one plan alone takes only the first profile. New manifests
also bind the opening scenario and requested ending. Child start events
must agree with the declared settings. Compare old and new manifest formats
separately.

Consistency now includes medians and population standard deviations within
and between repeated plans. Each repeated plan has equal weight. Singletons
still contribute to the ordinary session statistics. Mixed profiles, parties
or revisions can contribute to within-plan variation; hold them fixed to
estimate repeatability. `suggestionOutcomes` records selected submissions,
including failed checks and withdrawals, and cannot establish whether every
unselected suggestion was executable.

### Initial family pilot evidence

Two optional diagnostics require `--grade` and autonomous play. `--repeat-grade`
requests a second review of the same transcript and records score differences
and disagreement about serious findings in `calibration`. Only the first
review counts toward release. `--intent-audit` sends the synthetic plan and
transcript to a separate reviewer call. `independent` counts each story
submission by turn and position, including retries. Missing, misordered and
duplicate judgments leave the entire child's actions unknown. Rates are null
without any classified evidence; otherwise unknowns remain in the denominator.
This covers selected story actions only. Travel, battle policy and unselected
options need separate tests. Neither call supplies human calibration.

`diagnostics[].actions.history` groups submission ordinals and receipts by
stable goal ID. It retains the saved final disposition and any `fulfilledBy`
link. A retry stays visible even when a later attempt succeeds. `participation`
includes seats with zero decisions, distinguishing story submissions from
all decisions including travel and combat entry. In the simulator, both
slots of a simultaneous round go to eligible seats with the fewest prior
decisions. The old partner selection favored the first seat at larger tables.

From `apps/server`, run `node --import tsx src/prepared-combat-cli.ts christmas-star standard 50 1729`
and repeat with `story` and `challenging`. Each branch has 4,200 battles
(28 tables × three party profiles × 50 seeds), with fresh heroes and average
tactics. On the first roster with mechanical cover, win rates without/with
cover were Story 99.71/99.86%, Standard 99.12/99.21%, Challenging 98.71/99.14%.
Standard and Challenging exceed their intended bands. Close fights with
cover were 6.2%, 23.9% and 38.1% respectively. The level-2 support duo won
80% on Standard with cover, so increasing every roster risks hurting small
parties. Preserve per-table output alongside aggregate results.

`representativeCombat` counts a seat once per battle if the hero had a
normal turn with `canTakeCombatAction`, even if no HP changed. Reactions
and death saves alone do not count. `seatParticipation` is the fraction of
seats with that opportunity; `allActed` is the fraction of battles where
every seat had one. Neither measures human engagement. `allStandingWins`
counts victories with every hero above zero HP at the end (the Christmas
protect goal). `winsNeedingRescue` counts victories with a dying hero.
Both use all trials as the denominator. A victory with a dead or stable
hero can fall outside both categories. Preserve the original win rate.

With earned cover, the 50-seed sweep above gave these percentages:

| Difficulty | All had an action opportunity | Won with everyone above zero | Won with a dying hero |
| --- | ---: | ---: | ---: |
| Story | 98.50 | 97.76 | 1.57 |
| Standard | 98.40 | 89.76 | 8.45 |
| Challenging | 98.38 | 82.74 | 14.81 |

The level-2 paladin/bard duo on Standard with cover had only 86% full
participation and 14% of fights with a death. Venom can leave a hero
unconscious with positive HP. Inspect `combatConditions` in timeout
snapshots, since the raw conditions field missed that effect. See
`combat-simulation.test.ts` seed 1754290738: a level-3 duo timed out at
60 rounds; a separate diagnostic with a 130-round cap lost in round 76.
Keep the original timeout in the report.

An alternate level-3 duo roster (homunculus then flying sword) passed
initial Standard review but raised the balanced duo's death rate from
0% to 4% with cover in 200 trials starting at 58131. Keep the original
roster and favor the balanced four-seat rehearsal. `spell-tools.test.ts`
verifies that group's actual `start_combat` review with and without cover
across all difficulties. Bulk simulations use the supplied roster directly;
they cannot establish live review acceptance for other compositions.

A separate check on four level-3 heroes with earned cover used average
tactics, 200 trials per composition per difficulty and seed 10919.
With fighter, cleric, rogue and wizard, Standard produced 32% close fights
and no observed deaths. Alternating fighters and rogues won 99% on Standard
but suffered a death in 11% of battles (Story 1.5%, Challenging 16%).
The other two compositions alternated fighters and wizards or clerics and
wizards. Across these four groups, party victory alone concealed the
different risks to individual heroes. This comparison changes several
classes at once and cannot isolate the effect of healing.

On `c703d12`, five mixed-input profiles with two level-3 heroes, mixed party,
Standard, combat seed 42: 5/5 clean victories, 53/53 valid turns, 57/65
fulfilled submissions, zero critical continuity errors, 5/5 unaided puzzle
solves, no serious reviews. Narration 4.0, pacing 3.8, payoff 4.6, median
26 ms and p95 9,749 ms. All five battles were pressured; none were close.
The repeated seed limits combat conclusions. Three games revisited pre-fight
requests after victory. The rail was described but lacked a mechanical
benefit on this revision. Rehearse again with the new cover rule.

On `ccd1bd7` the same five configurations with earned cover yielded five
clean verified endings, 40 valid turns and 51/52 fulfilled actions. The
remaining check failed fairly. No withdrawals, open actions or critical
continuity findings. Five unaided solves, narration 4.6, pacing 4.0,
coherence 5.0, payoff 4.8, engagement 4.0. Median/p95 validation took
20/91 ms, excluding player deliberation, audio and grading. The authored
warning appeared twice in the review transcript; the simulator now records
it once when the local handoff already spoke it. The plan changed between
the two pilots, so these are descriptive comparisons.

Three single-profile probes on `f90a474` used the impatient player with
independent action and repeat reviews. The eight-seat level-5 Story suggestion
run and two-seat level-2 Standard mixed run were clean (21/21 adjudications
judged correct). The four-seat level-4 Challenging custom run failed:
8/11 adjudications judged correct, a repeated deferral for a control with
its stated purpose, and a missing death acknowledgment. Keep this failure
in the denominator. Each probe used a different composition and seed.

The matched custom retry on `e3a939f` failed earlier, on a compound catch
and inspection alongside another inspection. The original control request
passed against its captured state after the fix. The second failure motivated
the checked catch regression in `story-replay.test.ts`.

On `89cde7f`, three four-seat mixed-input trials (level 3, Standard,
mixed party, seed 42, cautious/curious/disruptive) finished cleanly.
The separate model audit judged 34/34 submissions correct and 32/32
selected suggestions executable. Three repeats of impatient custom input
(level 4, Challenging, martial, seed 53) produced only one clean ending
and 87/129 correct submissions. Both failed games had earned the ending
but a dead hero still owned unfinished work. Replaying the surviving
players' last withdrawals with `26597a9` allowed both endings. Keep the
original failures in the results.

`diagnostics[].actions.closing` records the first accepted finale action ID,
its event ordinal and the number of later player decisions. Inspect a long
delay for unresolved work or a repeated prompt. Players can legitimately
choose to continue. This diagnostic never grants ending credit. Older logs
can supply the action ID from a recorded ending; an interrupted legacy log
may have no marker. The matrix footer counts distinct scheduled profiles
and gives the total number of scheduled games separately.

The three custom repeats on `26597a9` all reached an ending but only one
verified cleanly. The model audit judged 66/103 submissions correct. One
game deferred an inspection twice; another spent 83 decisions on a game
where a named handle was repeatedly deferred and one unrecorded pull
incorrectly opened the stair in narration. The stricter control validator
rejects that previously accepted turn (one difference in 356 Christmas
captures). This is separate from the unchanged 16 historical differences.

On `a4e1c8b`, two of three custom repeats verified cleanly (13 and 15
decisions). The third failed at the opening. A grader credited the two
actions described by a rejected draft. Retain the raw 24/24 model score
for comparison; `independent.correctAndValidRate` additionally requires
a valid turn and a receipt for that action (22/24 here). Keep invalid
turns in the denominator. The audit transcript now includes `accepted`.

On `56bfb9c` the four-seat mixed group repeated three clean endings,
34/34 valid and correct submissions and 31/31 executable selections.
The three custom repeats had two clean endings and 18/23 valid and
correct submissions. Two independent catches were treated as a dispute
about a single object. The opening supply rule changes the plan, so later
rehearsals must be reported separately from this batch.

On `77364c9` two of three custom repeats reached verified endings,
one clean. The grader flagged a wrong destination in the other game.
Only 17/26 submissions were both valid and judged correct. All three
opening rounds fell outside the first version of the moving item rule:
two used a different word order for pursuit, and one named an
investigative purpose. Preserve the results separately from tests that
apply a revised plan to those opening requests.

The first `7735812` custom batch produced three verified endings, two
clean. All three listeners solved unaided. The audit credited 33/37
submissions; narration averaged 4 and payoff 3.67. A shortened retry
left a successful catch listed as unfinished. The third game scored 2
on pacing after a simultaneous inspection stalled. A zero matrix exit
does not establish a clean review or meet the release criteria.

On `4adb64e` the level-3 four-seat Standard mixed party (seed 42)
completed all five profiles cleanly. The model audit credited 51/51
valid submissions and 46/46 executable selected suggestions. Fulfillment
was 50/51; narration averaged 4.6 and payoff 5. The three level-4 martial
Challenging custom repeats (seed 53) had two clean endings and 20/25
valid, correct submissions. One rejected opening paired a local pursuit
across the square with a successful catch. In `moving-items.ts`, bind
local route qualifiers to the current area only. The same phrase with
another location needs normal travel adjudication.

On `80b2afd`, all nine games finished cleanly with unaided puzzle solves.
The six Standard mixed-input games (two and eight level-3 heroes, seed
91, impatient/curious/disruptive) had 66/66 valid and correct submissions,
60/60 executable selections, narration 4.67, payoff 5 and 82 ms p95
response. Three impatient custom repeats (four martial heroes, level 4,
Challenging, seed 53) had 29/36 valid and correct submissions, six
incorrect and one unclear, narration 4.33, payoff 4.33 and 9915 ms p95.
Clean conclusions can coexist with unnecessary deferrals. Two games
missed public opening observations, prompting the scoped brief regression.

On `78c4508` all eight four-seat games reached verified endings and solved
unaided. The five mixed-input profiles (level 3 Standard, seed 42) finished
cleanly with 57/57 valid and correct submissions, 52/52 executable selections,
narration 4.4 and payoff 5. The three custom impatient repeats (level 4
martial Challenging, seed 53) had two clean endings, 29/33 correct and
valid submissions, narration 3.67 and payoff 4. One clean game still had
poor pacing after two readers tried to grab the same list. In another,
the narrator eliminated two sockets for the players. Replaying 663 saved
Christmas turns after tightening validation changes two verdicts: this
explicit elimination and the earlier unrecorded control move. Keep both
original grades.

On `9504bab` all eight games finished cleanly with unaided solves. The
five Standard mixed-input games (four level-3 heroes, seed 42) had 50/50
correct and valid submissions, 46/46 executable selections, narration 4.8,
payoff 5 and 76 ms p95. The three impatient custom repeats (four level-4
martial heroes, Challenging, seed 53) had 42/51 correct and valid, seven
incorrect and two unclear. Pacing averaged 2.67 with two severe sessions,
fulfillment 62.75%, p95 11726 ms. A missed trail inspection led to retries;
compatible cleanup requests also stalled. The revised plan passed a
targeted diagnostic on all three captured openings and the joint cleanup.
The incompatible uses of the same sack still need adjudication. Neither
the diagnostic nor the clean endings establish good custom pacing.

On `ac6c260`, the same five mixed profiles finished cleanly with 53/53
correct and valid, 49/49 executable selections, narration 4.8 and payoff
5. The custom repeats had three verified endings, two clean, 31/34
correct and valid, 85.29% fulfillment, pacing 4 and p95 9498 ms. A visual
pursuit was deferred; the retry invented a stop to the movement.

To test current local routing against previous prepared opening submissions
from `apps/server`, point `$captures` at the parent of the run directories:

```powershell
node --import tsx src/prepared-opening-cli.ts christmas-star (Get-ChildItem "$captures/christmas-*-custom/replays/*-0.json").FullName
```

This substitutes the current default prepared plan for the same area,
party size and level. Keep the input list and per-file plan hashes. Through
batch 15, 35 first captures included four in a different area (travel
can precede the first story action). Of the 31 openings, 29 passed local
adjudication, one requested a missing roll and one plural catch needed
normal adjudication. No dice were synthesized. An accepted draft still
needs independent review; this diagnostic does not measure live success
or change historical grades. Use `story-replay-cli.ts` for frozen verdicts.

Batch 16 (`ab5c7e8`) used the same five profiles, four level-3 mixed
heroes, Standard and seed 42 for both family modes. Mixed input reached
five verified endings with 58/58 correct and valid submissions and 53/53
executable selections. Only four were clean: a grading error after the
transcript review prevented the listener assessment. Custom input had
four verified and clean endings, 52/63 correct and valid, and three severe
sessions. A reversible placement “to test it” stalled. The three level-4
martial stress repeats had two clean endings and 19/27 correct and valid;
a visible detail stuck to a ribbon was mistaken for a failed catch.

For subsequent errors, inspect `diagnostics[].gradingStage`. The simulator
records the phase without logging provider messages. `missing-review`
means there was no transcript review. `postgame-audit` includes failures
after that review. Keep the failed exit and the original clean-ending gate
in either case. Old logs may have no stage.

Batch 17 (`3ac8524`, same two family modes) had five verified custom
endings, three clean, and 44/51 correct and valid submissions. One critic
read optional steadying as mandatory. Custom answers also contradicted
the toy maker's prepared knowledge. Mixed input had four verified games,
three clean, 43/45 correct and valid and 42/42 selections judged executable.
The failed turn put dialogue before a checked action; the receipt validator
missed the closing quotation mark. The separate listener in another game
spent four of seven operations attempting travel and stopped before the
final commitment. Retain that failed trial. Executability judgments alone
cannot establish successful delivery in every seat order.

Batch 18 (`b53f154`, same family settings) reached ten clean verified
endings with ten unaided listener solves and no severe sessions. Mixed:
51/51 correct and valid, 46/46 executable selections, narration 4.6,
payoff 5, pacing 5, p95 109 ms. Custom: 46/49 correct and valid, narration
4, payoff 4.8, pacing 4, p95 9517 ms. All three audit misses involved
the opening witness. Manual review also found one incorrect parcel
destination that the automated review missed. This is one batch at one
party composition and seed; retain batch 17 alongside it.

Batch 19 (`6290b4e`, level 3, Standard, mixed party, seed 137) had
20 verified endings, 19 clean, 20 unaided listener solves and no severe
sessions. Mixed input across two, four and eight seats: 15/15 clean,
166/167 correct and valid, 152/152 executable selections, narration 4.73,
payoff 4.87, pacing 4.93, p95 83 ms. Custom at four seats: 4/5 clean,
44/48 correct and valid, narration and payoff both 4.8, pacing 4.4,
p95 6967 ms. One game carried deferred catches into the ending after
a retry. The other misses involved watching instead of testing airflow
and reciting clues without comparing them. Exercise the former with a
live narrator; `compareHeardClues` can contrast two heard statements
without eliminating alternatives for the players.

Batch 20 (`bfea2b0`) had 13 clean verified endings, 13 unaided listener
solves and no severe sessions. Four-seat family settings from batch 19:
mixed 52/52 correct and valid, 47/47 executable selections, narration 4.6,
payoff and pacing 5, p95 87 ms; custom 53/57, narration 4.4, payoff 4.6,
pacing 4, p95 6788 ms. Three impatient level-4 martial repeats on
Challenging, seed 53: 35/35, narration, payoff and pacing 4, p95 7080 ms.
The custom misses were an incomplete description inside a marked object,
two compatible cleanup actions and a request for immediate help beside
a public warning. The later portable-object changes were absent here.

Batch 21 (`90b189e`, seed 211) reached 12/15 clean verified endings.
Mixed input: two level-2 heroes on Story and eight level-5 heroes on
Standard each finished 5/5 clean, with 113/113 correct and valid
submissions and 103/103 executable selections combined. Narration averaged
5 and 4.2 respectively. The four-hero level-3 Standard custom group had
2/5 clean endings, 36/40 correct and valid, p95 10452 ms and one severe
session. Two games failed on the same first-aid wording with a dying
hero; both successful rolls left the patient dying. The third rejected a
catch and pull sharing one actor and object. Keep all three failed exits
when comparing changes, even if their captured drafts later validate.

Batch 22 (`4bc2ade`, four level-3 mixed heroes, Standard, seed 211)
finished 5/5 mixed games clean with 57/57 correct and valid and 53/53
executable selections. Two custom batches finished 3/5 and 2/5 clean,
63/132 and 54/113 correct and valid, with four severe sessions total.
Repeated rescue prompts magnified the cost of accepting medical claims
without the corresponding character update. Keep every repeated turn in
the denominator. The revised validator rejects 31 such claims from this
batch and one unrecorded clock operation. With the two older differences,
that gives 34 differences across 1,709 frozen Christmas turns through
batch 22. The 4,078 other historical turns retain the same 16 differences.

Batch 23 (`1528f57`, same schedule) verified 14/15 games. Mixed finished
5/5 clean, 60/61 correct and valid, 55/55 executable. Custom finished
8/10 clean, 105/114 correct and valid, with two severe sessions. One
explicit control operation was deferred twice. Another game recorded a
successful Medicine roll without applying treatment. Its reviewer also
lacked evidence of the wizard's prepared spells. Retain both findings.

Evaluation version 4 adds `afterRolls` snapshots (HP, life status and
prepared spells) to the review and intent audit after Medicine checks and
victories. Blind listeners still use only spoken history. The manifest
and child settings must agree on version; do not pair across this change
or the new Christmas plan hash. The first version 4 run starts a new baseline.

Batch 24 (`2cfa913`, version 4, four level-3 mixed heroes, Standard,
seed 211) finished 5/5 mixed games clean, 55/55 correct and valid,
51/51 selected suggestions executable. Custom finished 6/10 verified,
5/10 clean and 99/131 correct and valid. One failure reported two lost
actions even though the saved receipts matched: the spoken result crossed
a paragraph break. Version 5 checks quotes against the same joined
`storyNarration` paragraphs used by story validation, retaining strict
status and saved evidence comparisons. Leave version 4 results unchanged.
Do not compare these schedules as paired runs across versions.

Batch 25 (`b9da82e`, version 5, same table and seed) finished 5/5 mixed
games clean, 54/56 correct and valid and 52/52 selected suggestions
executable. Both audit objections wanted the narrator to supply the
deduction. Preserve the grades and the no-spoiler rule. Custom finished
7/10 clean, 103/173 correct and valid. All three incomplete games were
severe. Two began repeating first aid in third person. The third retained
an unresolved hands-off inspection after a differently worded retry.
Keep the original failures and every repeated submission in the totals.

Batch 26 (`de73951`, version 5, level 3, four mixed heroes, Standard):
10/10 mixed games clean across combat seeds 211 and 419, 109/110 correct
and valid, 99/99 selected suggestions executable. Custom on seed 211
finished 9/10 clean, 91/95 correct and valid. Two custom sessions had
severe reviews: a rejected dual catch and a verified ending with a
deferred call for help and five failed rescue checks. The latter matters
for pacing even though the rolls were legal. All four groups achieved
100% unaided listener solves on encountered puzzles. These are synthetic
rehearsals; the listener does not measure child comprehension.

Batch 27 (`775e31f`, version 5, same party and difficulty): 20/20 mixed
games verified across seeds 211, 419, 587 and 691. Of those, 19 were clean,
216/217 submissions correct and valid, 199/199 selected suggestions
executable. One listener spent four attempts on travel and previewed the
correct socket without committing. Retain the failed audit. Narration
averaged 4.8, payoff 4.85 and pacing 4.85. Custom on seed 211 finished
8/10 clean with 92/105 correct and valid, narration 4.4, payoff 4 and
pacing 3.6. Both incomplete games were severe. One lost two failed catch
rolls; the other stalled on “Try first aid to stabilize Ben.”

Batch 28 (`5999932`, version 5, same schedule): mixed finished 20/20
clean, 218/221 correct and valid, 202/202 selected suggestions executable.
Narration averaged 4.85, payoff 4.9 and pacing 4.95. All three objections
concerned clue comparisons. Keep the grades and leave the final deduction
to players. Custom finished 9/10 clean, 88/96 correct and valid, with
10.5 s p95 response time. The severe game failed on a group interception
worded “inspect them for what is pulling them” beside an individual catch.
The subsequent authored watch command changes the Christmas plan hash;
use a fresh baseline for paired comparisons.

Batch 29 (`3faafe3`, version 5) was interrupted by provider sign-out.
Keep all 30 scheduled games: 17 mixed games verified and clean, two
missing summaries and one unstarted mixed game. Custom finished 9/10
verified, 8/10 clean and 101/110 correct and valid. One failed on
“Stabilize Ben using first aid.” Another left an NPC intervention
unresolved. The subsequent plan changes the authored intervention.
Do not pair across the plan change or count interrupted games as passes.

If ChatGPT disconnects during player choice, confrontation, narration or
closure, `story-simulation-cli.ts` should exit 75 in that child. Verify
that the matrix records its status and does not launch a fresh profile.
Keep the partial log and manifest; reconnect in the Lorekeeper host
console and use a new output directory for any replacement schedule.

Batch 30 (`26b8083`, version 5): all 30 scheduled games finished clean
with no severe reviews. Four level-3 mixed heroes on Standard, five
profiles each, mixed input on seeds 211, 419, 587 and 691; custom input
twice on 211. Mixed: 212/212 correct and valid, 194/194 selected
suggestions executable, narration 4.65, payoff 4.95, pacing 4.7 and
p95 82 ms. Custom: 103/107 correct and valid, narration 4.8, payoff 4.8,
pacing 4.5 and p95 6.7 s. All four incorrect judgments came from a
single shared cleanup and its retry. Both modes reached 100% unaided
listener solves. This is one synthetic schedule; custom adjudication
remains below 98%. The extra authored cleanup commands change the plan
hash for subsequent rehearsals.

Batch 31 (`3b91b9f`, version 5) retained the mixed schedule and used
seeds 211 and 419 for custom. All 30 games reached verified endings and
all children exited zero. Only 27 were clean. Mixed: 19/20 clean, 215/216
correct and valid, 196/196 selected suggestions executable. One listener
spent four attempts on travel before testing the mechanism. Custom: 8/10
clean, 102/122 correct and valid, narration 3.9, payoff 4.5 and p95
11.18 s. Both adverse reviews were on seed 419. One invented a moving
object's destination. One contradicted an earlier opening and inspection
after several deferrals. Keep the latter as a severe finding even though
the final quest proof was valid.

### Christmas pilot repeatability

Batches 32 and 33 used the same clean `59d73d9` revision, version 5,
four level-3 mixed heroes, Standard, five player profiles, restart and
listener checks. Each batch used mixed input on seeds 211, 419, 587 and
691 and custom on 211 and 419. Batch 32 recovered all three affected
batch-31 profiles without losing a previously clean game. Batch 33
finished 29/30 clean. Both batches together:

| Input | Clean / scheduled | Correct and valid | Selected suggestions executable | Narration / payoff | p95 response |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mixed | 40/40 | 434/436 | 400/400 | 4.80 / 4.88 | 79 ms |
| Custom | 19/20 | 174/180 | — | 4.40 / 4.85 | 7,207 ms |

The missing custom ending was a rejected group catch beside an inspection,
before the battle. Preserve it in the denominator. No severe reviews.
Every encountered listener puzzle was solved unaided (59/59). Every
battle gave each hero an action opportunity and ended in victory (59/59).
Repeated seeds are not independent combat trials. Standard remains easier
than the target. Custom adjudication and narration remain below target.
Both mixed objections concerned withholding a deduction. Keep them scored.
The subsequent opening fixes have targeted replay coverage only.

Use mixed input for [two independent adult rehearsals](christmas-rehearsal.md).
These simulations cannot establish enjoyment, comprehension by children,
duration, or the rate of games needing manual host intervention.

Historical replay on `2cdb6fc` covered 4,078 saved turns from rounds
18–27, 29, 30b and 31–39. Sixteen differences remained, identical to the
previous pass. Ten concern saved state (step wording or grouping, opposition,
release, passage, transport and escort records). Six concern validation of
station evidence, a control move, a final choice, a peg setting, a local
person and a transfer. Keep the original captures and the failing exit code.
Compare the paths and messages as well as the count: an equal total can
hide a new failure if an older difference disappears.

The socket spoiler check on `ac6c260` added four false rejections to
that corpus. A comparison can mention two positions while excluding a
service from just one. Binding the pair to the elimination verb restored
the same 16 complete error reports. Of 740 Christmas turns through batch
14, two still differ: the unrecorded move and explicit pair elimination.
See the safe light test in `prepared-adventure.test.ts`.

Round 39 (`58c1e28`, previous ten generated inputs) yielded seven verified
game endings, five clean endings, 266/326 fulfilled submissions and five
critical continuity findings. Three children exited nonzero. Different
adventures and party mixes preclude a paired comparison with the family pilot.

