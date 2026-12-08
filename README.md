# Lorekeeper

An AI Dungeon Master for the whole table. The host creates a world and a join
code; everyone else joins from their own device, builds a character, and plays
through a persistent, narrated campaign.

Lorekeeper keeps the language model on a leash: the AI narrates and decides
*when* a rule applies, but every die roll, hit point, initiative order and turn
change is resolved by a deterministic TypeScript rules engine. The model cannot
invent a roll or quietly heal a character.

## What works today

- **Scenario generation** — name, setting, tone and optional pitch produce a
  premise, opening scene and campaign notes.
- **Multi-device tables** — host console at `#/dm`, players at `#/play`; join by
  short code or shared invite link. The server owns players, turns and combat.
- **Characters** — six SRD-style classes, standard array or 4d6-drop-lowest,
  derived AC/HP/attack, skills and backstory. Sheet and party update live.
- **Streaming narration** — token-by-token prose over SSE, with collapsible
  dice/rule tool cards so the table can audit every call.
- **Combat** — server-rolled initiative, rounds, monster turns, damage/heal,
  conditions, downed characters, victory/defeat and manual end-combat.
- **Turn ownership** — free play is open to the party; during combat only the
  active hero's owner may act, and the server rejects out-of-turn actions.
- **Per-device voice** — browser dictation and read-aloud; each player's audio
  stays on their own machine.
- **Mock mode** — no API key needed. Canned narration lets you exercise the
  whole flow offline.

## Requirements

- **Node 22.5+** (uses the built-in `node:sqlite` module; developed on Node 22).
- A modern browser. Chrome or Edge for dictation.
- Optional: an OpenAI API key for the real Dungeon Master.

## Quick start

```bash
npm install
cp .env.example .env        # optional; add OPENAI_API_KEY for real narration
npm run dev
```

- Client (Vite): http://localhost:5173
- Server API: http://localhost:8787 (the Vite client proxies `/api`)

Without a key the server logs `Running in MOCK mode` and streams canned
narration. Everything else — joining, characters, turns, combat UI — is real.

### Production-style run

```bash
npm run build
npm start
```

The server serves the built client and API together on http://localhost:8787.
It listens on all interfaces, so other devices on the LAN can open
`http://<host-ip>:8787`.

## Playing with a group

1. On the host machine open `#/dm` → **New campaign**.
2. The DM console shows a five-character **join code**. Share the code or the
   **Copy player link** button (`#/play?code=…`, code prefilled).
3. Each player opens the link on their device, enters a name, and builds a hero.
4. In free play anyone can describe an action; the DM calls for rolls and
   narrates. The host can also direct scenes and voice NPCs.
5. When the DM starts combat, the initiative panel appears. Only the active
   hero's owner can submit an action; the host advances enemy turns or ends the
   fight.
6. Sessions are remembered per browser tab, so one device can hold both a host
   and a player session without overwriting either.

## Architecture

```
apps/server        Fastify API, SSE stream, DM orchestration, SQLite
apps/web           React + Vite client (host console and player table)
packages/rules-engine   Pure TypeScript dice, checks, characters, combat
packages/shared    Domain types and Zod schemas shared by both sides
```

Request flow for an action:

1. `POST /api/table/actions` validates the player's turn and stores the message.
2. The server builds a system prompt with the campaign, party and combat state,
   then calls OpenAI (`streamText`, six tool steps max) or mock narration.
3. Tool calls hit the deterministic engine — `roll_dice`, `ability_check`,
   `attack`, `start_combat`, `spawn_monster`, `apply_damage`, `heal`,
   `next_turn`, `end_combat`, `remember`.
4. Text deltas and tool results stream over SSE; the finished message and fresh
   state are persisted and broadcast to every device.

The AI proposes; the engine disposes. HP changes are written back to the
character record, and the server recomputes whose turn it is from combat state
rather than trusting the model.

## Configuration

`.env` in the repo root (or `apps/server/.env`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENAI_API_KEY` | — | Enables real narration. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Any chat model that supports tool calls. |
| `DM_MODE` | `auto` | `auto` = OpenAI when a key exists, else mock; `openai` = require a key; `mock` = always canned. |
| `PORT` | `8787` | API and production client port. |
| `DB_PATH` | `data/lorekeeper.db` | SQLite file, resolved from the working directory. |

Campaigns, players, characters, messages and combat state live in that single
SQLite file. Delete it (or the campaign from the DM home) to reset.

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Server + Vite client with watch mode. |
| `npm run dev:server` | API only. |
| `npm run dev:web` | Client only. |
| `npm run build` | Typecheck all workspaces, build the client. |
| `npm start` | Serve the built client and API. |
| `npm test` | Rules-engine unit tests (deterministic RNG). |
| `npm run typecheck` | TypeScript across all workspaces. |

## API surface

- `GET /api/health`
- `POST /api/campaigns` — create a campaign, returns host token and state.
- `POST /api/join` — join by code.
- `GET /api/table` and `GET /api/table/events?token=…` — snapshot and SSE feed.
- `POST /api/table/characters` — create a hero (blocked during combat).
- `POST /api/table/actions` — submit a turn action (202; result arrives via SSE).
- `POST /api/table/advance` / `POST /api/table/end-combat` — host combat controls.
- `DELETE /api/campaigns/:id` — host cleanup.

Auth is a bearer token (or `?token=` for SSE, which cannot set headers).

## Known limitations

- **Voice needs a secure context.** Dictation works on `localhost` or HTTPS.
  Opening `http://<lan-ip>:8787` on a phone will show read-aloud but browsers
  block the microphone. Put the host behind HTTPS (reverse proxy or tunnel) for
  LAN voice.
- The rules engine is a compact 5e-style subset, not a full SRD implementation
  (no spells, saves, conditions beyond the basics, or multiclassing).
- One campaign per DM session; no accounts, cloud sync or spectator mode.
- Mock mode never starts combat; use a real key to exercise the DM's combat
  tools, or drive combat through the host controls.
- The DM sends campaign text and character details to OpenAI when enabled.
- Dependencies are pinned to the AI SDK v4 / Zod v3 generation; `npm audit`
  reports advisories whose fixes require a breaking migration. Treat this as a
  trusted-LAN app for now, not a hardened public deployment.

## Roadmap

- Character leveling, spells and saving throws.
- Monster stat blocks surfaced in the initiative panel.
- Campaign export/import and optional Postgres persistence.
- Host-authenticated LAN access and HTTPS guidance for mobile voice.
- Automated end-to-end tests for the multiplayer turn loop.

## License and attribution

Game rules are implemented against the D&D 5.1 System Reference Document, which
is available under the Creative Commons Attribution 4.0 license. This project is
not affiliated with or endorsed by Wizards of the Coast; avoid using their
trademarks in your own campaign branding.
