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

Most gameplay branches are verified in the engine or through server routes.
Browser coverage currently focuses on live character sheets. Live provider
behavior, actual audio playback and dictation, and other browsers and mobile
devices are outside this automated check.

Run `npm test` for the fast suites, or install Playwright's Chromium with
`npx playwright install chromium` and run `npm run check` for the full pipeline.
The browser suite starts its own mock-mode server with `data/playwright.db`.
GitHub Actions runs the same pipeline on pushes and pull requests and saves a
Playwright trace when the browser test fails.

### Checking the player interface

Build the web client before running Playwright. Rebuilding while the suite
is running can remove files the test server is serving and cause a 404.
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

### SQLite startup during story tests

If a test file fails before its first assertion with `database is locked`
at `ensureColumn`, inspect `apps/server/src/db.ts`. Importing the module
opens SQLite and applies missing columns. On a fresh checkout, concurrent
test and benchmark processes may race during initialization. Run the
affected suite alone, then rerun `npm test` before starting the story
benchmark. Keep separate processes on distinct disposable `DB_PATH` files
when possible. A successful retry does not establish which process held
the lock. Never delete an existing campaign database to reset a test.
