# Working on Lorekeeper

Lorekeeper is a local-first AI Dungeon Master for multiplayer D&D 5.1 campaigns.
The host creates and runs a persistent campaign at `#/dm`; players join by code
from their own devices at `#/play`. The AI narrates and requests rule actions.
The rules engine resolves dice and mechanics, and the server owns table state.

## Where to work

This is a TypeScript npm workspace. Use Node.js 22.5 or newer for `node:sqlite`.

| Path | Responsibility |
| --- | --- |
| `apps/server` | Fastify API, table permissions and turn ownership, SQLite persistence, SSE updates, and AI DM orchestration. Start with `src/index.ts` for routes, `src/db.ts` and `src/campaign-archive.ts` for saved state, and `src/dm.ts`, `src/prompt.ts`, and `src/tools.ts` for narration and tool calls. |
| `apps/web` | React/Vite host and player UI. `src/App.tsx` handles navigation, `src/api.ts` handles API calls, and `src/live-table.ts` handles live table state. |
| `packages/rules-engine` | Dice, checks, character progression, spells, combat, and monster behavior. Put reusable game mechanics here. |
| `packages/shared` | Domain types and Zod schemas shared across the server, client, and engine. Update the shared contract when changing a payload or saved state shape. |

## How to change the game

- Keep rules and rolls in the engine. The server validates permissions, turn
  ownership, and state before applying and persisting results. Route AI tools
  and direct player actions through the same mechanics where applicable.
- Keep private campaign plans and unrevealed information out of player-facing
  snapshots and events. When changing live state, check both the initial
  snapshot and subsequent SSE updates.
- When changing persistent state, account for existing SQLite campaigns and
  exported backups. Check the whole save/load and export/import path.
- Use the D&D 5.1 SRD for rules work. Check [the coverage inventory](docs/srd-5.1-coverage.md)
  and update it when a change affects what the game supports.

## Refactor as you go

### Keep story behavior reusable

- Treat a failed adventure as a regression example. Identify the general
  rule or missing state before changing runtime behavior. Keep names, plot
  details, exact dialogue and setting-specific exceptions in plans or tests.
- Prefer structured actions, capabilities and witnessed state over matching
  narration. Share validation between suggestions, custom actions, live
  play and simulation. Keep the rules engine authoritative for mechanics.
- Test the same behavior in a materially different setting and include a
  negative case where it must refuse or ask for clarification. Explain any
  necessary limitation in [story turns](docs/story-turns.md#generic-story-behavior).

### Keep changes focused

When you spot a cleanup in the code you're already working on and it will make
future development easier, go ahead and make it as part of the change. Remove
duplication, clarify names, or simplify tangled logic when there's a clear
benefit. Keep the cleanup focused and easy to review, preserve existing behavior
unless the task calls for changing it, and verify the affected paths. Leave
larger or unrelated rewrites for a separate change.

## Document as you go

- When you discover a non-obvious rule, failure mode, design decision or
  useful debugging technique, record it while the evidence is fresh. Update
  the relevant guide in `docs/` alongside the code. Create a short guide and
  link it from an existing entry point when there is no natural home.
- Explain what must stay true, why it matters, which module owns the decision
  and how to verify it. For a recurring bug, include a minimal example and
  point to the regression test. Label hypotheses and remaining gaps clearly.
- During refactors, update stale examples, commands and links. Keep local
  rationale near the code and cross-system behavior in the guide. Keep this
  file focused on instructions and navigation. Omit session logs, credentials,
  machine-specific paths and private play transcripts.
- For story work, start with [story turn architecture](docs/story-turns.md)
  and [one-off evaluation](docs/one-off-evaluation.md). Check the documented
  commands and links you change before finishing.

## Run and verify

- `npm install`, then `npm run dev` from the root. Vite serves the client on port
  5173 and proxies `/api` to the server on port 8787 by default. Set
  `DM_MODE=mock` to exercise the table without live provider calls.
- `npm test` runs the rules-engine and server suites. To focus on one, use
  `npm test -w packages/rules-engine` or `npm test -w apps/server`.
- `npm run typecheck` checks all workspaces. `npm run check` runs the full CI
  pipeline: tests, typecheck and client build, then Chromium multiplayer tests.
  Install Chromium once with `npx playwright install chromium`.

See [README.md](README.md) for setup and the host/player flows,
[docs/testing.md](docs/testing.md) for test coverage, and
[docs/campaign-generation.md](docs/campaign-generation.md) for campaign
preparation and story replay.
