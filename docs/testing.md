# Gameplay test coverage

The tests cover the main game systems at different layers. Test counts describe
the scenarios exercised; there is no measured percentage of mechanics covered.
See the [SRD coverage map](srd-5.1-coverage.md) for which rules the game implements.

| System | Automated verification |
| --- | --- |
| Dice and character rules | Fixed rolls, attack/check/save math, ancestry and class choices, XP and derived stats, ability increases, feats, equipment, and spell preparation and scaling. |
| Combat and recovery | Initiative, turn ownership and action budgets; attacks, spells, monster turns, reactions and concentration; movement, cover, opportunity attacks and retreat; class features including Action Surge, Lay on Hands and Uncanny Dodge; death saves, healing, rests, and resource persistence. |
| Campaign and multiplayer | Campaign generation and validation with mock providers, join codes and seat recovery, host permissions, start/pause/resume, timed and private decisions, split parties, quest and exploration outcomes, and SQLite backup/restore. |
| Live character sheets | A server integration test holds narration open and verifies that damage already reached the player feed. A two-player Chromium test verifies XP and level updates, spell slot spending, temporary armor, and saved state on a fresh connection. It also verifies that a delayed HTTP response cannot overwrite newer live XP. |
| Provider and narration | ChatGPT authorization, token refresh, model selection, streamed tool calls, and recap generation with a stubbed provider. Tests also cover narration text extraction, access and stream-mode behavior. |

For campaign restarts, `restartCampaignCharacter` rebuilds the sheet at
the campaign's opening level. The character build tests in `engine.test.ts`
cover spell use, ancestry bonuses, conditions and higher-level training.
`table.integration.test.ts` checks late joiners, fallen heroes and a steel
mirror acquired during play. Importing a backup should keep that mirror;
restarting the imported campaign should remove it, including for older saves.
The DM restart test in `live-character.spec.ts` checks permissions, cancellation,
the live return to the lobby, and replaying the opening.

Most gameplay branches are verified in the engine or through server routes.
Chromium also covers exploration, travel consent, queued actions and session
settings. The mobile preparation case in `live-character.spec.ts` checks
that removing the previous hero’s action leaves the right skill label on
the next choice. `individual-turns.integration.test.ts` checks that even
a change in the required DC invalidates a queued action.

Two phone regressions to watch in `live-character.spec.ts`:

- During shared narration, `TableView` keys the entire preparation section
  by ID. Giving its menu and composer the same sibling key caused React to
  leave duplicate buttons after live updates. Queue and cancel a choice
  using its accessible name; exactly one button should match.
- At 320×568, the header and tab bar can leave about 250 pixels for combat.
  The short-screen rule in `table-presentation.css` lets the fields scroll
  within the turn panel. Check that **Map** is visible before tapping it
  and that a rejected move leaves the destination and error accessible.

Live provider
behavior, actual audio playback and dictation, and other browsers and mobile
devices are outside this automated check.

Run `npm test` for the fast suites, or install Playwright's Chromium with
`npx playwright install chromium` and run `npm run check` for the full pipeline.
The browser suite starts its own mock-mode server with `data/playwright.db`.
GitHub Actions runs the same pipeline on pushes and pull requests and saves a
Playwright trace when the browser test fails.

### Checking the player interface

If the player still sees “Waiting for the next passage…” after the DM has
moved on, check whether the live connection dropped during narration.
`TableView` must reconcile shared playback and unfinished text on both turn
events and reconnect snapshots. Otherwise the latest entry can keep showing
an old passage even when the new messages have arrived. The “a reconnect
snapshot” test in `live-character.spec.ts` simulates missing the end of a passage.

Build the web client before running Playwright. Rebuilding while the suite
is running can remove files the test server is serving and cause a 404.
Run one Playwright command at a time. Separate commands start competing
servers on the same `data/playwright.db`, which can cause `database is locked`.
Workers within one command share one server.

#### Player tutorial

The tutorial is a local static video. `PlayerTutorial` mounts its media
only after the viewer opens it. The waiting-room player unmounts when the
host starts play. The `optional player tutorial` test in
`apps/web/test/character-builder.spec.ts` checks phone playback, captions,
seeking, the transcript fallback and returning to play. On a physical phone,
also check fullscreen captions and that the first game narration is audible.

To refresh the tutorial after changing the interface, run these commands
from the repository root with Chromium installed and FFmpeg with libx264
and AAC on the path:

```sh
npm run build -w apps/web
node scripts/tutorial/capture.mjs
node scripts/tutorial/narrate.mjs
node scripts/tutorial/render.mjs
npm run build -w apps/web
npx playwright test -g "optional player tutorial"
```

`capture.mjs` uses the built app with a fresh mock campaign and disposable
database. Never substitute a real table or account. Review the screenshots
in `data/tutorial` for clipped controls and changes to the example story.
`chapters.mjs` holds the script. Each line is a spoken caption. `narrate.mjs`
uses the local Kokoro worker and George voice; the first run may download
the model. Delete the cached WAVs in `data/tutorial` if changing the voice.
`render.mjs` uses the clip lengths for the chapter index, captions and slides,
and adjusts the tempo without shifting pitch. Keep the generated MP4 and VTT
in `apps/web/public/tutorial` together with `apps/web/src/components/tutorial.json`.

#### Themes and table controls

`character-builder.spec.ts` checks the beginner defaults and saved theme.
`appearance.spec.ts` checks the Christmas Tree and Santa choices and the
picker alignment. Browsers with CSS `base-select` center menus over their
controls, shifting them near screen edges. Forced colors and unsupported
browsers use the native picker. Keep the `christmas` storage
key for the green Tree palette so existing preferences survive the rename.
The phone and campaign experience tests in `live-character.spec.ts` check
touch navigation, selecting between two similar enemies without a map,
and reaching advanced actions. The live character sheets test selects an
ally for a protective spell.

`CombatActionsPanel` owns the selection for the roster, form and map. Use
the engine's `partySide` for labels and automatic enemy selection: friendly
summons can also be monsters. Show only readiness for monsters on the
player roster and use `canLocateCombatant` before listing enemies. The
roster selects a target; only the confirmation button submits the action.
`EncounterLayoutPanel` uses the same preview, including the visible subset
of `spellAreaTargets`. Map rings use `combatantReadiness` even on the host.
Check both the zone list and map after choosing an area spell or moving.

`TableView` clears transient dice when combat starts or ends. The final
action response can arrive after the live combat update, so display its
result only in the mode that requested it. The `enemy options update`
browser test ends combat after a saving throw and checks that the latest
roll disappears while the attack remains in History.

`StoryDetails` on the shared display must have no `table` prop. Stream
mode runs in the host browser, where the full host state is available.
The story emphasis test opens the same hero in Story and Stream and verifies
that class information is absent in Stream. Never use campaign plans or
future encounters to fill in name cards. Dialogue portraits require an
explicit highlighted speaker; general narration does not identify speakers.
The Stream portrait provider receives only the fields needed to render the
art. Keep the name dialog independent of this provider.

An opening speaker can be named long before a journal entry exists.
`campaign-play-view.ts` builds a server-side lookup from the saved plan.
`index.ts` sends only names matched in each delivered narration, including
drafts, live messages, snapshots and History. Keep this metadata local to
the passage: player guesses must not confirm a name, and highlighting
does not record a discovery. The bakery opening test checks Clem and the
iron hook with an empty journal. The restore test checks a player guess
and the same name in a later DM introduction.

`AdventureBook` combines current visible foes with the public names in the
campaign's combat logs. `publicEnemyNames` in `db.ts` excludes private
messages even for the DM. The story emphasis test imports a private fight
and a public one, then checks the bestiary endpoint and journal together.
The optional portrait lives in `CharacterProfileSchema`. The quick build
test checks selection, and the server's Marsh Hero profile test covers
SQLite, export/import and the text read aloud at session start.

### Local voice comparison

Use **Settings → Narrator** to compare the same public samples at the same
playback speed. Personalities pair a Kokoro voice with a base pace. The
server applies `performancePlan` after campaign pronunciation substitutions,
then `narrator-worker.mjs` assembles phrases into a single WAV. This keeps
saved clip IDs stable. Check a quoted question, a whispered line, a shouted
warning and the start of the next clip for clipped consonants and odd gaps.
Punctuation guides pace; there is no emotion classifier. The preview endpoint
accepts only named samples, never client-supplied prose.

For pauses **within** a passage, compare `gapMs` and `waitMs` in
[playthrough diagnostics](story-turns.md#playthrough-diagnostics). When both
are high, compare the delayed part's `synthesisMs` with the audio left to
play when synthesis began. Check part 2 and later too: two short clips can
leave only a few seconds to render a 240-character sentence. The serial
worker on smaller hosts must finish the entire clip before synchronized text can advance.
`storyNarrationParts` prefers punctuation, then looks for a nearby phrase
boundary outside dialogue based on the previous two clips, including after
the fifth clip. Keep the first clip
stable for draft playback and retain paragraph
indices for story citations (`story-narration.test.ts`). The Kokoro worker
limits ONNX inference to four threads. With eight or more available logical
CPUs, `narrator.ts` starts a second Kokoro worker on demand so the next clip
can render during the first. This uses an extra model copy. Supertonic stays
on one Python process. Check overlapping, uncached requests: two Kokoro
clips submitted together to an idle pool should both have near-zero `queueMs`,
and duplicate requests for one clip should report `shared`. Compare on the
target CPU using the same voice, passage and playback speed; a long sentence
with no suitable break or uninterrupted dialogue can still exhaust the buffer.
Use fresh narration to test splitting; replay can reuse saved clips and cached audio.

When controls lag at the same time, compare consecutive `playback` timestamps
with the previous clip's duration at the selected speed plus `gapMs`. A late
update followed immediately by another can indicate connection contention.
HTTP/1 tabs on the same origin share connections with the live event streams.
`voice.ts` keeps one WAV download in flight per playback and asks the host
to render ahead with short prefetch requests. In the `stalled narration`
Chromium test, hold the first WAV open, switch tabs and check that the next
clip is prefetched. `StoryStream` offers **Show text** after 3.5 seconds.
Only a click should preview the pending clip with synchronization enabled.
A short message may fit in one clip, so automatic preview can display the
whole passage before speech begins. After 25 seconds without progress
the browser stops playback and acknowledges the shared turn. An explicit
pause suspends this browser timeout; the server still has its own deadline.

If the DM loses the last words while player devices still show them, check
the media clock in `voice.ts`. Calling `load()` to release a finished WAV
resets `currentTime`. Preserve the final duration for the transcript until
the next clip starts. The local-table test holds the second WAV and checks
the DM's completed line and that the following clip waits for playback.

Optional Supertonic 3 setup (Python 3.12, `uv`, Windows PowerShell, repo root):

```powershell
uv venv --python 3.12 data/voice-lab
uv pip install --python data/voice-lab/Scripts/python.exe supertonic==1.3.1
data/voice-lab/Scripts/python.exe -c "from supertonic import TTS; TTS(auto_download=True)"
$env:SUPERTONIC_PYTHON = (Resolve-Path data/voice-lab/Scripts/python.exe).Path
npm run dev
```

Review the [model license](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE).
To persist the setting, put `SUPERTONIC_PYTHON` with the absolute interpreter
path in the host's ignored `.env`. Use the same OS account that downloaded
the model. The server launches a local Python process on first use; no model
download occurs in that process. Remove the setting and restart to disable
the extra voices. A previously selected Supertonic voice falls back to Fable
when the host has disabled the engine.

Run `node --import tsx scripts/benchmark-voices.mjs` for Kokoro. To compare
with Piper and Supertonic, also install `piper-tts==1.9.2` in that environment
and save [Lessac medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium)
and its JSON sidecar as `data/lessac.onnx` and `data/lessac.onnx.json`.
Run `node --import tsx scripts/benchmark-voices.mjs data/voice-lab/Scripts/python.exe`.
Compare WAVs in `data/auditions`. Kokoro includes the game's phrasing;
the two Python engines use their standalone defaults. Compare render time
with audio duration and separate first use from subsequent clips. These
measurements exclude browser playback and network latency.

### Shared narrator timing

The `shared split narration` browser test checks both groups' access after
an inspection. The public announcement and outcome should reach the other
group. The separate `playerRollBy` message with the die and modifiers stays
in the acting scene. Compare message IDs, since both the story and the roll
can mention the same hero and skill.

`voice.ts` measures elapsed audio on the original clip timeline. A rate
change saves the position before updating the audio source. Rate zero
pauses the clip. `TableView` sends changes in order; a reconnecting phone
adds the server's rate-adjusted elapsed time to the last offset. Avoid
applying the rate twice. `StoryStream` estimates letter positions from clip
duration and text length; the voice provider supplies no word timings.
`InkWord` lays out the current word before fading in its letters so it
cannot jump to a new line partway through. Check the reconnect test for
paused letter offsets and the local-table test for reduced motion, which
shows whole words without the glow. Previews use a short stagger while
waiting for audio. Keep the same line key when its audio starts.
Use native media with `preservesPitch` where available. If the browser
blocks native playback before it starts, the Web Audio fallback can change
voice pitch at speeds other than 1×.

The local-table test in `live-character.spec.ts` uses silent WAV clips
to check that the DM's pause and speed reach a second browser, that player
devices stay silent and that prompts wait for narration. For a manual
check, refresh a player during a pause, then resume from the DM browser.
Use **Pause session** for long breaks. The server's shared narration safety
timeout still releases the table if playback never finishes.

### Phone and effects checks

The phone test exercises the bottom bar and map at 320 × 568. Keep the
bar outside scrolling story content and reserve its height in the workspace.
The text-size test checks that reduced effects persist across a reload.
For a listening check, enable the sounds separately, change volume, switch
tabs and leave the table. `TableEffects` suspends background audio when
hidden and closes its audio context on unmount. A natural die face is a
visual cue only; the outcome still comes from the rules engine.

### SQLite startup during story tests

If a test file fails before its first assertion with `database is locked`
at `ensureColumn`, inspect `apps/server/src/db.ts`. Importing the module
opens SQLite and applies missing columns. On a fresh checkout, concurrent
test and benchmark processes may race during initialization. Run the
affected suite alone, then rerun `npm test` before starting the story
benchmark. Keep separate processes on distinct disposable `DB_PATH` files
when possible. A successful retry does not establish which process held
the lock. Never delete an existing campaign database to reset a test.
