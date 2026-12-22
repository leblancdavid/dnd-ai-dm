# Christmas host rehearsals

## Offline suggestion routes

From `apps/server` in PowerShell:

```powershell
$env:GUIDED_MATRIX='all'
$env:GUIDED_NEARBY='1'
$env:GUIDED_REPORT=Join-Path $env:TEMP "routes-$(New-Guid).jsonl"
node --import tsx --test test/suggestion-route.integration.test.ts
Get-Content $env:GUIDED_REPORT | ConvertFrom-Json | Group-Object id,result | Format-Table Count,Name
Remove-Item Env:GUIDED_MATRIX,Env:GUIDED_REPORT,Env:GUIDED_NEARBY
```

`GUIDED_NEARBY` adds an optional detour on each related-choice route.
At each site one hero acts immediately and two investigate. Check that
the first hero waits for both rolls, then use the safe approach if armed.
The diagnostic counts these sites separately from main decisions.
`GUIDED_REPORT` is optional. It appends one JSON line per recorded stop.
Use a fresh file in an existing directory. Rows identify the plan hash,
duration, arrangement, seat count, pattern and decision count. Flexible
finale rows add the combat seed, outcome, rounds, mission grade, knockdowns,
deaths and participation. These are level-three fighter parties on Standard
using the base roster. A failed assertion can leave an incomplete report;
require a passing test and check the counts.

The full run covers nine stories, four durations and six patterns of
choices at level 3. Without the variable it runs the first flexible story.
Both modes also run the two classics at their minimum and maximum sizes,
starting with an NPC, reading or direct travel. Those twelve checks end
at the confrontation prompt. Every exploration action uses an index or
nearby action key from the visible menu. The test
knows the puzzle solutions so it can check they are reachable. It tests
identical and related choices, separate and shared readings, and higher,
tied, mixed and failed Perception rolls. Two routes per duration deliberately
compare the clues at every station or commit a wrong move, step away with
one seat, and explicitly accept the backup cost with another. On the two
longer durations a seventh test stops at the refusal menu after everyone
fails Persuasion. Check those 18 refusals separately from the 216 routes
to the confrontation. The `split` pattern divides investigations within
one location. Separate tests cover group travel, reunion and privacy.
Network requests fail the test.

For flexible stories the API portion ends at the final confrontation prompt. The combat simulator
then exercises the finale with the table's heroes, and after a victory the
test checks both offered endings on copies of the saved story. These stages
do not exercise live combat narration, the browser or the combat-to-story
handoff. Use live rehearsals to assess comprehension and pacing.

## Nine ready-to-play stories

Confirm live narration works in a disposable campaign before inviting a
group. Loading an authored adventure is local; a successful load alone
doesn't test the provider.

For the first comparison, run **The Midnight Sleigh Express** twice with
independent adult groups. At `#/dm` select the ready-to-play entry, one
hour, level 3, six balanced heroes including a healer, Standard, blank
flavor and the default puzzles. Choose **Load adventure** and join at
`#/play`. Use fresh campaigns and the same settings for both groups.
Allow extra setup time. Check everyone's comfort with possible hero death.

* Time from opening narration. Let players choose suggestions or use
  their own words. If players split between examining evidence and
  questioning a witness, ask each what they learned. Record any missing
  answer without supplying it.
* Have someone reconnect. Check whether the party can describe the
  current decision, the clues, and the consequences of a wrong attempt
  aloud. Record confusion, hints and any manual repair.
* During battle, note who gets to act and whether the group can explain
  its tactics. At the end ask what changed, what it cost and whether
  anyone felt left out. Record a fair defeat as a valid outcome.
* In the Express finale, ask what could happen to the mail and how much
  time is left. At six seats on Standard the deadline is round five, or
  six with the rail. Winning in time saves the mail. If rescue tasks are
  offered, heroes can also finish them at the starting point under
  **Heal & aid**. Check the count after reconnecting. Record the
  rescue (full, partial, lost), victory, casualties and bells separately.
  Check that the mail's fate makes sense alongside the parcel decision.
* Before combat, show the group **Heal & aid → Stabilize**. A hero
  within reach can spend an action to try a DC 10 Medicine check. Success
  stops death saves at 0 HP; the ally still needs healing to fight again.
  This is especially important when nobody prepared healing spells.
* Use [Recording results](#recording-results) below. Require two
  independent repair-free adult tables before supervised child testing.
  Keep timing, story, arrangement and provider interruptions in anonymous
  notes alongside the results.

For a longer follow-up, try **The Gingerbread Uprising** at three hours
with eight heroes. Check whether players understand the patrol's concern,
recognize both peaceful and combat options, and have resources left at
the finale. For returning players try **Use alternate puzzles for a
returning group**. Keep these results separate from the initial comparison.

## The Christmas Star That Sneezed

Start with two separate adult tables. Allow extra time for character creation.
The one-hour target covers the adventure itself. For the first group, try
level 3 with six players. For the second, try eight players and a different
mix of heroes. Use a fresh campaign each time.

1. At `#/dm` choose **Ready to play → Campaign template → The Christmas Star That Sneezed**.
   Leave the optional flavor blank and choose **Load adventure**. Check the
   player range. Invite players at `#/play` with the join code.
2. Check **Campaign difficulty** before starting. Use Standard for the first
   rehearsal with a balanced group. Include someone who can heal a fallen
   friend, such as a cleric with Healing Word. Choose Story for a gentler
   game, especially for a group without healing. Heroes can still die in
   combat, even if the party wins. Check that everyone is comfortable with
   that possibility before starting.
3. Start the clock with the opening narration. Give each person a chance to
   describe an idea before the group acts. New Christmas tables start with
   **Suggested actions only**. Check that a planned roll shows its skill on
   the button. To try a custom action, change **Settings → Player actions
   outside combat**. To travel, choose the same destination or follow
   someone going there.
4. Ask different players to repeat what they heard about the puzzle. Let the
   group explain its reasoning before committing. Avoid supplying a solution.
5. Pause and reconnect one player. Check that the same question, discoveries
   and consequences are still available. During combat, check that players
   know whose turn it is and what they can do. At six to eight seats, listen
   for the toy band's bonus. Win by the end of round four with everyone awake
   and still in the fight to hear the march. Either way, a victory opens both
   choices. Ask whether the deadline made helping a friend more exciting or
   made people feel rushed. Record anyone who never got to choose an action.
6. At the ending ask, “What did your choice change?” and “What did it cost?”
   Record a well-earned loss as a valid conclusion. Ask each person privately
   what they enjoyed, what confused them and whether they would play again.

## Recording results

Before play, create a local `schedule.json` containing anonymous table IDs,
for example `["adult-a","adult-b"]`. Keep results outside the repository.
Add one line per table to `results.jsonl`. Example format only:

```json
{"id":"adult-a","ending":"defeat","justified":true,"repairs":0,"minutes":57,"seats":[{"turn":true,"enjoyment":4},{"turn":true,"enjoyment":5}]}
```

Use `completed`, `defeat`, `partial`, `failed`, `abandoned`, `voluntary-exit`
or `unfinished`. `justified` requires witnessed evidence for the result and
its consequences. A voluntary exit means the group chose to stop without a
story conclusion. Count manual fixes to unblock play, repair state, supply a
missing clue or force an ending. Ordinary narration, pausing, approving an
earned concession and explaining the controls are normal hosting duties.
Use `null` for unknown evidence. Include every seat, even someone who missed
a meaningful choice (`turn:false`) or declined a rating (`enjoyment:null`).
Use a 1–5 scale. Omit names, private dialogue and contact information.

From `apps/server`, run
`node --import tsx src/rehearsal-report-cli.ts schedule.json results.jsonl`.
The denominator includes missing tables. Review individual problems before
supervised family play, even after two successful adult rehearsals.
See [evaluation notes](one-off-evaluation.md#christmas-rehearsal) for the
automated evidence and remaining limitations.
