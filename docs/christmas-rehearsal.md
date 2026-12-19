# The Christmas Star That Sneezed: host rehearsal

Start with two separate adult tables. Allow extra time for character creation.
The one-hour target covers the adventure itself. For the first group, try
level 3 with four players. For the second, change the group size or try a
different mix of heroes. Use a fresh campaign each time.

1. At `#/dm` choose **Ready to play → The Christmas Star That Sneezed**.
   Leave the optional flavor blank and choose **Load adventure**. Check the
   player range. Invite players at `#/play` with the join code.
2. Check **Campaign difficulty** before starting. Use Standard for the first
   rehearsal with a balanced group. Include someone who can heal a fallen
   friend, such as a cleric with Healing Word. Choose Story for a gentler
   game, especially for a group without healing. Heroes can still die in
   combat, even if the party wins. Check that everyone is comfortable with
   that possibility before starting.
3. Start the clock with the opening narration. Give each person a chance to
   describe an idea before the group acts. Suggestions and custom actions
   are both available. To travel, choose the same destination or follow
   someone going there.
4. Ask different players to repeat what they heard about the puzzle. Let the
   group explain its reasoning before committing. Avoid supplying a solution.
5. Pause and reconnect one player. Check that the same question, discoveries
   and consequences are still available. During combat, check that players
   know whose turn it is and what they can do.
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
