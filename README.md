# Lorekeeper

An AI Dungeon Master for the whole table. The host creates a world and a join
code; everyone else joins from their own device, builds a character, and plays
through a persistent, narrated campaign.

Lorekeeper keeps the language model on a leash: the AI narrates and decides
*when* a rule applies, but every die roll, hit point, initiative order and turn
change is resolved by a deterministic TypeScript rules engine. The model cannot
invent a roll or quietly heal a character.

## What works today

- **Ready to play** — choose one of [nine Christmas adventures](docs/campaign-generation.md#ready-to-play)
  for 1–4 hours, with alternate puzzles for returning groups, or **The Christmas
  Star That Sneezed** for a one-hour family adventure. All support 2–8 players
  at levels 2–5. [Host rehearsal guide](docs/christmas-rehearsal.md).
- **Pre-game campaign generation** — choose a length and player range. The AI
  prepares the full story through its possible endings, with connected areas,
  history, NPCs, side quests, encounters, puzzles, traps, and loot. The host gets
  the saved private plan; players see the opening and discover the world in play.
- **Session continuity** — new campaigns wait for the host to start. The host
  can also pause or resume a session, and connected players are notified when play begins. Directed
  free-play decisions stay pending while paused. The host or AI can ask one
  player or the whole party.
- **Exploration turns** — the new-campaign screen defaults to one player
  at a time. The host can switch existing tables under **Settings → Player
  actions → Exploration turns**. Each hero keeps their place in the turn
  order when the party splits. The next player can queue, change or cancel
  an action during narration. When a hero chooses a route, companions in
  the same area see the destination and choose **Follow** or **Stay here**.
  Neither choice uses their turn.
  [Location and preparation rules](docs/story-turns.md#individual-exploration).
- **Exploring together** — discoveries narrated to the table are shared,
  even when heroes split up. Look under **More actions** for additional
  leads. A skill label tells you which check an action requires, including
  while you prepare your turn. The acting hero still makes the roll.
- **Shared decisions** — each split-party scene has its own queue. Shared
  prompts take the next three seats by default, starting in join order. The
  host can set a different limit or let everyone answer. The DM and stream
  show who still needs to respond. When leaders leave, waiting heroes can
  join a group or stay behind. Once the prompt resolves, its leaders go to the
  back of the queue, so a four-player scene goes 1–2–3, then 4–1–2, then 3–4–1.
  Leaders can choose a
  suggestion, type or dictate an action, pass, or do nothing.
- **Campaign journal** — the host records travel and travel time, public quests,
  discovered clues, puzzle and trap outcomes, milestones, NPC updates, and claimed rewards.
  A triggered trap can call for a server-rolled Dexterity save and apply damage.
  Pausing a session saves a recap in the journal.
- **Multi-device tables** — host console at `#/dm`, players at `#/play`; join by
  short code or shared invite link. The server owns players, turns and combat.
- **Characters** — all 12 SRD 5.1 base classes and nine ancestry options.
  Assign a standard array or rolled scores, choose skill proficiencies, and
  preview starting HP, AC, attacks and walking speed before joining the party.
- **Rules wiki** — open `#/rules` from the home page or the table. Search
  across rules topics and catalog entries offline, or filter a section by
  details such as spell level, monster challenge rating, item rarity, or ancestry size.
  Each entry has a shareable page and catalog entries show their game support.
  See the [coverage inventory](docs/srd-5.1-coverage.md) and
  [source notices](apps/web/public/srd-5.1-notices.txt).
- **Experience and leveling** — the DM awards XP after fights and milestones
  (host panel or `award_xp` tool). The rules engine derives level from the SRD
  XP table, rolls in average hit-die gains, raises proficiency at tier
  boundaries and caps at level 20.
- **Ability score improvements** — reaching a class ASI level (typically 4, 8,
  12, 16 and 19, with the fighter and rogue getting extras) unlocks a choice of
  +2 to one ability or +1 to two. The engine caps scores at 20 and immediately
  re-derives max HP, current HP and AC, so CON and DEX choices matter on the
  sheet. Players spend their own increases; the host can spend them for any
  hero, including unclaimed ones.
- **Feats** — a level-up choice can be spent on a feat instead of raising
  abilities. Grappler requires Strength 13, gives advantage against a creature
  the hero is grappling, and lets them spend an action to try to pin it.
  Tough, Alert, Observant, and Skilled offer extra HP, better initiative,
  higher passive scores, or new skill proficiencies. Feats are non-repeatable
  and respect the combat lock.
- **Spellcasting** — spellcasting classes get level-appropriate slots and a
  limited playable spell selection. Warlocks recover Pact Magic slots on a
  short or long rest. The `cast_spell` tool spends the slot and rolls
  spell attacks, saving throws, damage and healing in the engine; cantrips
  scale at levels 5, 11 and 17, leveled spells upcast, and a long rest restores
  slots. Sheets show prepared spells, cantrips, save DC and remaining slot pips.
  Owners and the host can change the leveled selection outside combat; the
  engine enforces the class's selection limit against the playable catalog.
- **Saving throws** — class save proficiencies are applied automatically, both
  by the `saving_throw` tool and by spells that force a save (with half damage
  on a success where the spell says so).
- **Timed spells and concentration** — Shield of Faith grants +2 AC, Blur
  interferes with sight-based attacks, and Expeditious Retreat enables
  bonus-action Dashes. Damage can force a Constitution save to maintain
  concentration. Ray of Frost slows its target until the caster's next turn.
  Active combat effects appear in initiative and survive backup and restore.
- **Area spells in positioned combat** — wizards can center Shatter or Fireball
  on an in-range zone and preview the creatures affected, including allies and
  themselves. The engine rolls damage once and resolves a separate save for
  each affected creature. Distances are measured between zones.
- **Player reactions** — a wizard with Shield prepared and a slot available
  can cast or pass when a monster's regular attack would hit. The attack roll
  is saved while the table waits. Shield adds +5 AC against that hit and
  until the wizard's next turn. The host can pass for a disconnected player.
- **Supplies and equipment** — prepared rewards can give a usable healing potion
  or equipment. Heroes can change equipped gear in free
  play and spend Hit Dice on a short rest. Versatile weapons can switch grips
  in free play or during the hero's turn. Fighters can use Second Wind once
  per short or long rest.
- **Market and purses** — the host can give or deduct coins and open the
  market from the Journal. Assigning encounter treasure credits the recipient;
  changing the assignment requires them to return the award. Players can
  buy and sell from Character → Inventory, supplies and short rest. The sheet
  shows known carried weight, reserves equipped copies when selling, and
  offers a one-minute ammunition search after combat.
- **Carrying and throwing** — the host can enable variant encumbrance for
  individual heroes under Journal → Adjust tracked inventory. In combat,
  choose Throw on an eligible attack. Thrown copies are unavailable until
  the encounter ends. Nets restrain instead of dealing damage; use Defense
  & movement to free yourself or a nearby creature.
- **Divine Smite** — starting at level 2, paladins can spend a spell slot
  after a melee weapon hit, including opportunity and readied attacks. The slot adds
  radiant damage, with extra dice against fiends and undead.
- **Monk Martial Arts and ki** — monks can strike unarmed and follow an
  eligible attack with a bonus unarmed strike. From level 2, spend ki for
  Flurry of Blows, Patient Defense, or Step of the Wind. Short and long rests
  restore ki. From level 5, a melee hit can trigger Stunning Strike, including
  on opportunity and readied attacks.
- **Cleric Channel Divinity** — from level 2, Turn Undead forces nearby undead
  to make a Wisdom save or flee. From level 5, weaker undead that fail are
  destroyed. Short and long rests restore Channel Divinity.
- **Backgrounds** — choose Acolyte or a custom background in the supplies
  panel. Skills, languages and tools appear on the sheet. Acolytes receive
  temple equipment and 15 gp once.
- **Spell learning** — wizards record level-up picks in a spellbook and can
  cast unprepared rituals from it. Bards, rangers, sorcerers and warlocks
  confirm known spells and can replace one on level-up. Cantrip choices are
  permanent. Clerics, druids, paladins and wizards can change their prepared
  list after a long rest, spending one minute per spell level.
- **Found spellbooks** — the host grants access to written spells from the
  Journal. Wizards copy them from Supplies for 50 gp and two hours per
  spell level, without spending their level-up picks.
- **Warlocks** — choose Mystic Arcana at levels 11, 13, 15 and 17. The Fiend
  offers an expanded spell list, Dark One’s Blessing and Fiendish Resilience.
- **Rest clock** — individual short rests take an hour. Party long rests take
  eight hours and grant recovery once per hero per 24 hours.
- **Druid Wild Shape** — 68 combat forms unlock in stages from levels 2 to 8.
  Beast Spells and Archdruid relax casting restrictions at levels 18 and 20.
  Each form has its own HP, AC, movement and natural attack. Excess damage
  carries over when a form breaks, and short and long rests restore uses.
- **Bard Jack of All Trades** — from level 2, bards add half their proficiency
  bonus to untrained skill checks and initiative.
- **Expertise and Reliable Talent** — rogues and bards can double proficiency
  for selected skills. From level 11, a rogue treats d20 results below 10 as
  10 on proficient ability checks.
- **Evasion and Stunning Strike** — level-7 rogues and monks avoid or halve
  damage from Dexterity saves that normally deal half damage on success.
  Level-5 monks can spend ki after a melee hit to try to stun the target.
- **Font of Magic** — sorcerers can convert sorcery points and spell slots
  with Flexible Casting. Created slots expire on a long rest.
- **Streaming narration** — token-by-token prose over SSE, with collapsible
  dice/rule tool cards so the table can audit every call. Read aloud is on by
  default; the speaker on the Story tab toggles it.
- **Scene illustrations** — when [local Stable Diffusion](#local-scene-illustrations)
  or OpenAI Images is configured, Lorekeeper illustrates openings and major scene
  changes in the background. Art appears beside the story as soon as it’s ready,
  including during read-aloud. The host can also choose **Illustrate passage**.
  Images are shared for 24 hours and omitted from new campaign backups.
- **Story history** — the live table keeps the latest 80 entries. The **History**
  tab loads older entries on demand, and campaign backups include the full log.
- **Host → Restart campaign** — confirm to clear the story log, journal progress,
  and encounters. Everyone keeps their seat and character identity, including
  personal notes. Heroes return to the opening level with full HP, starting
  stats, spells and equipment. Earned XP, loot and conditions are cleared.
  Older heroes without saved creation choices use class and ancestry defaults.
  Restart loads the latest library edition for prepared adventures. Custom campaigns keep
  their own plan. Export a backup first to keep the old run.
- **Story detail** — choose Concise, Balanced or Rich in Settings. Balanced
  tells the full opening and adds sensory details and reactions to discoveries.
  Balanced and Rich give prepared adventures a closing scene showing how
  the heroes' choice changes daily life. Concise keeps the clues and shortens
  the descriptions and ending. Changing the setting affects upcoming passages.
  During exploration, **More actions** holds extra choices beyond the first three.
- **Settings → Player actions outside combat** — new ready-to-play Christmas
  adventures use **Suggested actions only**. Players can choose a suggestion,
  wait, pass, follow a group or roll when prompted. To allow typed, dictated
  and character-sheet actions, choose consequences or redirection. You can
  switch during play. Combat controls stay available in all three modes.
  A planned skill check appears on the choice before you select it.
- **Combat** — server-rolled initiative, rounds, damage/heal, conditions, downed
  characters, victory/defeat and manual end-combat. **The rules engine runs enemy
  turns** for creatures and named NPCs using their stat blocks. It weighs attacks
  and supported abilities against hit and save odds, cover, and friendly fire.
  Story enemies lean toward basic attacks; Standard enemies use special abilities
  when they look worthwhile; Challenging enemies put more weight on control
  powers and chances to down a hero or break concentration. The server rolls and
  resolves the choice automatically.
- **Monster stat blocks** — monsters in the initiative panel carry their attack
  bonus, damage dice, saving throws, XP and a one-line description, sourced from
  the shared bestiary. The host's summon panel and the DM prompt use the same
  numbers, so the table and the model agree on what each creature can do.
- **Monster actions** — bandits can shoot from range in positioned combat, and
  stone sentinels make two slams that can each trigger a reaction. A wyrmling's
  Fire Breath hits one zone (or one hero without a layout), with one damage roll
  and separate Dexterity saves. It recharges on a 5 or 6 at the start of a later turn.
- **Host combat controls** — the DM can start a fight from the sidebar by
  picking monsters, without waiting for the model to call a tool.
- **Ambush and surprise** — the host can mark individual creatures as surprised
  or roll one side's Stealth against each defender's passive Perception. A surprised
  creature misses its opening turn and cannot react before that turn ends.
- **Positioned encounters** — choose a close-quarters, open-approach, or barricaded
  layout. The barricade provides half cover, and difficult paths cost double
  movement. Players spend movement along paths,
  can Dash, and see which targets are in range. Theater of the mind is still
  available. Monsters use one opportunity attack between their turns when a hero
  leaves reach. Disengage prevents those reactions for the turn. At an exit, a
  hero can spend 5 ft of movement to retreat and leave initiative.
- **Combat effects** — Dodge grants Dexterity save advantage and can impose
  disadvantage on incoming attacks. Positioned wolves, dire wolves and giant
  rats use Pack Tactics. Guiding Bolt grants advantage on the next attack
  against its target for a limited time; Shocking Grasp prevents reactions
  until the target's next turn.
- **Player combat maneuvers** — Grapple and Shove replace one attack. Grappled
  foes can try to escape, and shoves knock a foe prone or push it along a
  suitable 5 ft path. Standing costs movement. Help sets up an ally's attack,
  and Search rolls Perception to find hidden foes.
- **Dying and recovery** — heroes at 0 HP roll death saves on their turn.
  Damage while downed can cause failures or instant death. Allies can use an
  action to attempt a DC 10 Wisdom (Medicine) check or spend one of ten
  healer's kit uses to stabilize without rolling. All four tiers of healing
  potion can be administered to an injured ally within 5 feet.
  The host can resolve pending saves or wait for a stable hero to recover 1 HP
  outside combat. Health states and save counts survive backups.
- **Seat recovery** — every device receives a short recovery code. Lost a
  connection or switched phones? Enter the code at the join screen to reclaim
  the same seat and character. The host can rename seats, rotate recovery codes
  and remove players from the DM console.
- **Campaign backups** — export a JSON backup from a campaign card in the host
  console. **Import backup** opens a separate table with the saved story, heroes,
  seats and encounter. Share the new join code and use the seat manager to give
  returning players their new recovery codes. Backups contain campaign data and
  support files up to 20 MiB.
- **Turn ownership** — free play is open to the party; during combat only the
  active hero's owner can choose a weapon attack or supported spell, select a
  target and slot where applicable, and explicitly end the turn. The server
  tracks actions and bonus-action spells and rejects stale or out-of-turn
  commands. Free-text combat proposals wait for a host ruling. The host can
  ask the AI for an editable draft, then approve a check, saving throw, or
  no-roll outcome. The engine logs the ruling and applies any action cost and
  configured damage. Pending proposals survive reloads and backups.
- **Per-device voice** — browser dictation and read-aloud; each player's audio
  stays on their own machine.
- **Mock mode** — no API key needed. Canned narration lets you exercise the
  whole flow offline.
- **Integration suite** — the multiplayer loop (join, characters, narration,
  combat, turn ownership, seat recovery, host controls) runs against the real
  Fastify routes in mock mode with a throwaway database.

## Requirements

- **Node 22.5+** (uses the built-in `node:sqlite` module; developed on Node 22).
- A modern browser. Chrome or Edge for dictation.
- Optional: an OpenAI API key or an eligible ChatGPT plan for AI campaign generation and live narration.

## Quick start

```bash
npm install
cp .env.example .env        # optional; add OPENAI_API_KEY for real narration
npm run dev
```

- Client (Vite): http://localhost:5173
- Server API: http://localhost:8787 (the Vite client proxies `/api`)

In the default `auto` mode, without a key the server logs `Running in MOCK mode`
and streams canned narration. Everything else — joining, characters, turns,
combat UI — is real.

### Use your ChatGPT plan locally

Set `DM_MODE=chatgpt` in `.env` and restart the server. On the machine running
Lorekeeper, open [the local host console](http://127.0.0.1:8787/#/dm)
(`http://127.0.0.1:5173/#/dm` in development), choose **Continue with ChatGPT**,
and allow plan usage. Return to the host console and create a campaign. Player
tabs join as usual; each player does not need a ChatGPT account. For players on
other devices, use the LAN hosting setup below. The host console can stay at
`127.0.0.1`; the player invite uses the LAN address automatically.

This uses OpenAI's local-app Sign in with ChatGPT flow and counts against the
host's ChatGPT plan allowance. The connection is saved separately from campaigns
and backups in the server user's local app configuration folder. Manage it from
the host console or [ChatGPT usage settings](https://chatgpt.com/settings/usage).

Use **ChatGPT model** in the host console or the DM's **Settings** tab to see
the models available to the connected account. Automatic selection favors
**GPT-6.1 Terra** for responsive live play when the account offers it. The
preference is saved per account and takes effect on the next request.

### Host on your local network

On the device that will run Lorekeeper, install the dependencies, then run:

```bash
npm install
npm run build
npm run start:lan
```

1. Open the **Host console** address printed in the terminal (normally
   `http://127.0.0.1:8787/#/dm`) and create or open a campaign.
2. Use **Copy player link** and send it to your group. The link includes the
   server's LAN address and the table code. If the server has several network
   adapters, select the one your players share in **Host → Invite the table**.
   Players can also open the **Player address** from the terminal and enter
   the table code manually.
3. Players open the link in a browser on the same local IPv4 subnet as the
   server. Their devices need no install. Keep the server running during play.

The site, API, and live updates all use one inbound **TCP port** on the server
device (`8787` by default, configurable with `PORT`). There is no router port
forwarding or firewall setup on player devices. If Windows asks about Node.js,
allow access on **Private networks**. If the firewall still blocks it, an
administrator can add a rule in PowerShell (use your configured port if different):

```powershell
New-NetFirewallRule -DisplayName "Lorekeeper LAN" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8787 -Profile Private -RemoteAddress LocalSubnet
```

On macOS, allow incoming connections for Node.js if prompted. On Linux, if a
firewall is enabled, allow the TCP port from your local subnet. If players
still can't connect, check that they are on the same network segment; guest
Wi-Fi often blocks device-to-device traffic. If the host changes networks or
gets a new address, restart the server and copy a fresh link.

LAN play uses HTTP. Use it on a trusted network. For play on just the server
device, `npm start` serves the built app at `http://127.0.0.1:8787`.

## Playing with a group

1. On the host machine open `#/dm` → **New campaign**. Pick a scenario template
   or use **Surprise me**, then edit its setting, atmosphere, or opening hook as
   desired. Choose **Custom scenario** to write your own prompt; setting and
   atmosphere are optional in that mode. Pick a length and player range
   (1–8; defaults to 3–5). Use the same number for a fixed-size party. Once
   generation completes, review **Campaign plan · Host only** before sharing
   the join code. Mock mode uses a fixed adventure; enable a live DM provider
   to generate a campaign from your brief.
2. The DM console shows a five-character **join code**. Share the code or the
   **Copy player link** button (`#/play?code=…`, code prefilled).
3. Each player opens the link on their device, enters a name, and builds a hero.
   The table also shows that player a **seat recovery code**; it is saved with
   their session and can be entered on another device to reclaim the seat.
   Once everyone is connected, the DM clicks **Start session** to share the
   opening. When returning to a saved campaign, use **Prepare session**, then
   **Resume session** once the group is ready.
4. Use **Story** for narration and actions, **Character** for sheets and
   equipment, and **Journal** for quests and discoveries. In open free play anyone
   can describe an action. For a directed choice, the AI or **Host → Ask for a
   decision** opens a pop-up for the intended players. The host can see who's
   outstanding and pass for a player who can't return.
5. When the host starts combat (**Host → Start combat**, or the model's
   combat tool), the initiative panel appears. The host can load a prepared
   encounter roster and adjust it before starting combat. Rosters are selected
   for the current number of adventuring heroes, using the closest prepared
   size if the group is outside the configured range. Only the active hero's owner can
   submit an action. Enemy turns resolve automatically; the host can still
   advance turns or end the fight.
   **Player experience** in campaign setup or **Settings → Combat display**
   sets the defaults for new heroes and combat. New campaigns created in the
   web app start on Beginner (Quick build and Focused combat). Intermediate
   opens Guided build and Full combat. Existing campaigns keep their settings.
   Both builders list classes from **Easy** to **Advanced** and explain what
   each class asks you to manage. These are suggested learning curves for the
   first few levels. They have no effect on character strength or combat rules.
   Focused puts common actions first; **More actions** reveals the complete
   picker. Pending rolls and reactions still appear when needed. Players can
   override the display under **My combat view** in their own browser.
   For a single target, select a party member or enemy in the combat panel.
   Check the action and target beside the roll button before confirming.
   The encounter map is optional for selecting individual creatures.
   Open **Heal & aid** on your turn for potions, first aid, class abilities
   and shortcuts to prepared support spells. In Full view on a narrow screen,
   use **Action category**. A **Dying** alert leads to the same options.
   - **Restore HP:** choose an injured hero. To give a potion, choose the
     recipient within 5 feet and press the button with their name.
   - **Stabilize:** within 5 feet, attempt a DC 10 Medicine check or spend a
     healer’s kit use. A stable hero stops making death saves and stays at 0 HP.
   - **Help an attack:** choose an enemy within 5 feet to distract. The next
     ally to attack it before your next turn gets advantage. Look for **Help
     on next attack** on the enemy roster.
   - **Help a check:** choose a teammate within 5 feet and a task. Your action
     gives them advantage on their next matching Search, Medicine or encounter
     check before your next turn.
   - **Pass supplies:** choose an item and hand one to a conscious teammate
     within 5 feet. They keep it for later. The first handoff uses your free
     object interaction if available; another costs an action.
   - **Carry to safety:** share a map zone with a dying or stable hero, then
     choose a clear ground path. Moving together costs twice the usual movement.
     Disengage first if leaving would trigger an attack. Death saves continue
     until the hero is stabilized or healed.
   - **Search** and interactions with nearby objects are also under **Heal & aid**.
     For Dodge or Disengage, use **Defend** or **Movement**.
6. If a player changes devices, they join with the table code plus their recovery
   code. The old device is disconnected and a fresh token/code pair is issued.
7. Sessions are remembered per browser tab, so one device can hold both a host
   and a player session without overwriting either.

### Following the adventure

New to the game? Choose **How to play** on the join screen or in the waiting
room. The [five-minute video](apps/web/public/tutorial/adventure.mp4) follows
Ada through character creation, a story choice, a skill check, the journal
and combat. It has English narration, captions, chapter selection and a
transcript. The host can play it for everyone in the waiting room in Stream
mode. Starting the session closes it. Reopen it from **Settings** during play.
Watching is optional and does not mark anyone ready or pause the game.

On a phone, players can use the bottom bar to switch between Story, History,
Character, Journal and Settings. Story switches to crossed swords during combat.
Open **Character → What can I do?** for a quick guide, or pin actions to reach
them in combat. In the transcript, named NPCs appear in blue italics
with a dotted underline. A green highlight and diamond mark story items
and puzzle objects. These cues can appear in the opening narration before
any journal entry. Select a highlighted name to inspect it. The
**Where are we?** card in Journal shows the location, current lead and turn.

During character creation, choose a portrait or leave the default matched
to your class. Tap the portraits beside the turn banner to see who’s online
and whose answer is pending. New players can open **Guide me through a turn**
beside a decision, and **Why am I rolling?** in a skill check.

The **Journal** links to quests, discovered locations, the session chronicle
and party treasure. **People** collects named encounters from journal notes.
The **Bestiary** remembers enemies from public combat logs. During combat,
it also shows active vulnerabilities visible to you. The map marks reachable
destinations and which visible creatures are inside the selected spell area.
Health rings represent broad injury categories. Choose **List view** for a
text description of the same battlefield.

Under **Settings → Appearance → Effects & sound**, choose dice and button
sounds, background music or wind. All three start off. The browser creates
these sounds locally after interaction; effects volume is independent of
the narrator. **Reduce visual effects** skips dice tumbling and decorative
motion. Preferences are saved in this browser.

For a shared display, turn on **Stream mode** on the host, then select
**TV mode** for larger text and controls that fade away. Move the pointer
or press a key to bring controls back. The turn banner stays visible in TV
mode and shows whose turn it is or how many heroes still need to answer,
with their names updated as decisions come in. Names in the story open
only the displayed passage and its label. Use the individual devices for
character information and journal entries.

### Local narrator

Open **Settings → Narrator** at the table. Pick a personality or a voice,
choose Exploration, Dialogue or Combat, and press **Preview voice**. Switching
voices saves the choice on this browser. Select **Read aloud** on the Story
tab to hear the adventure. Audio is generated on the host
computer and played in your browser, including on phones connected to the table.
Kokoro needs an internet connection on first use to download its model. After
that, synthesis uses the cached model and has no API key or per-use fees.
The [optional Supertonic setup and voice benchmark](docs/testing.md#local-voice-comparison)
adds ten English voices to the selector. Kokoro remains the default.
Read aloud covers public story prose and dialogue, plus a short recap after
pauses of 30 minutes or more. Private scenes, announcements and rules logs
stay in the written feed. The host’s spoken reminder uses facts shared by
the current party.

Use **Read** for a distraction-free view. During playback, pause or resume
with the controls beside the speaker. Change speed in the reading view, or
choose **Replay** after narration ends to hear the latest public passage.
Letters fade in as the narrator speaks. The highlighted word follows
the approximate position in each audio clip. Reduced motion skips the fade.
If audio takes more than 3.5 seconds, **Show text** lets you read the
pending clip early. To always preview the first clip on your own device,
uncheck **Sync first line to speech**. Stream mode stays synchronized.
Optional sound effects and ambience automatically get quieter during narration.
When the DM narrates for the table, players follow the host’s playback on
their devices. Pausing narration does not pause the game or its timers.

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
   `saving_throw`, `attack`, `cast_spell`, `long_rest`, `start_combat`,
   `spawn_monster`, `apply_damage`, `heal`, `next_turn`, `end_combat`,
   `remember`.
4. Text deltas and tool results stream over SSE; the finished message and fresh
   state are persisted and broadcast to every device.
5. In combat the player uses the action picker to resolve weapon attacks and
   supported spells without a model call. **End turn** advances initiative and
   resolves following monster turns in the engine until a hero is up or combat
   ends. Those rolls and outcomes appear in the table log.

The AI proposes; the engine disposes. HP changes are written back to the
character record, and the server recomputes whose turn it is from combat state
rather than trusting the model.

## Configuration

`.env` in the repo root (or `apps/server/.env`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENAI_API_KEY` | — | Enables AI campaign generation, live narration, and on-demand scene illustrations via OpenAI Images. Image requests are billed separately from ChatGPT subscriptions. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Any chat model that supports tool calls. |
| `SCENE_IMAGE_AUTO_GENERATE` | `true` | Set to `false` to render only when the host selects **Illustrate passage**. Applies to local and cloud images. |
| `SCENE_IMAGE_LOCAL_URL` | — | Base URL of a local Stable Diffusion WebUI-compatible server. When set, all scene images use this server. |
| `SCENE_IMAGE_LOCAL_PROFILE` | `sd15` | `sd15` renders at 768×512; use `sdxl` (1152×768) when the image server runs an SDXL checkpoint. |
| `SCENE_IMAGE_LOCAL_STEPS` | `28` | Denoising steps for local generation (1–100). More steps take longer; for standard SD 1.5 or SDXL checkpoints, start around 24–32. |
| `SCENE_IMAGE_OPENAI_MODEL` | `gpt-image-1.5` | GPT Image model for cloud illustrations. |
| `SCENE_IMAGE_OPENAI_QUALITY` | `medium` | Cloud image quality: `low`, `medium`, or `high`. Higher quality increases latency and cost. |
| `DM_MODE` | `auto` | `auto` = OpenAI when a key exists, else mock; `openai` = require a key; `mock` = always canned; `chatgpt` = host signs in to use their plan. |
| `CHATGPT_MODEL` | automatic | Optional model slug override for `chatgpt` mode. Leave unset to use the host console or **Settings → ChatGPT model**. |
| `PORT` | `8787` | API and production client port. |
| `DB_PATH` | `data/lorekeeper.db` | SQLite file, resolved from the working directory. |

Campaigns, players, characters, messages and combat state live in that single
SQLite file. Delete it to reset.

### Local scene illustrations

Run an image model on the machine hosting Lorekeeper to avoid per-image API
fees. For Windows with an NVIDIA GPU:

1. Download and extract a Windows build of
   [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp/releases).
   The Vulkan build works with a Vulkan-capable GPU. If you use the CUDA build,
   also extract its matching CUDA runtime archive alongside `sd-server.exe`.
2. Download the
   [Stable Diffusion 1.5 checkpoint](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5/blob/main/v1-5-pruned-emaonly.safetensors)
   and start the server from the folder you extracted:

   ```powershell
   .\sd-server.exe --listen-ip 127.0.0.1 --listen-port 1234 -m "C:\path\to\v1-5-pruned-emaonly.safetensors"
   ```

3. Leave the image server running while you use Lorekeeper. Set
   `SCENE_IMAGE_LOCAL_URL=http://127.0.0.1:1234` in Lorekeeper’s `.env` and
   restart Lorekeeper. An existing WebUI-compatible server with
   `/sdapi/v1/txt2img` works too.
4. Lorekeeper automatically illustrates openings and major scene changes. For existing
   public DM narration, sign in as the host and choose **Illustrate passage**.
   ChatGPT sign-in enables narration; illustrations still need the local
   server configured above or an `OPENAI_API_KEY`.

For better local detail and composition, use an
[SDXL checkpoint](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/sd_xl_base_1.0.safetensors)
if your GPU has enough available memory. Stop the image server and restart it with
`-m` pointing to the downloaded SDXL file, set `SCENE_IMAGE_LOCAL_PROFILE=sdxl`
in `.env`, and restart Lorekeeper. The profile sets the render size; the image
server selects the model. If you prefer OpenAI Images, unset
`SCENE_IMAGE_LOCAL_URL` and set `OPENAI_API_KEY`. These settings apply to new images.

Lorekeeper stores illustrations as compact WebP images and reuses them for
everyone at the table. The first image may take longer while the model loads.
If your version of `sd-server` supports `--vae-tiling`, add it to the launch
command to lower peak GPU memory use during image decoding.
If a local render makes your PC sluggish, set `SCENE_IMAGE_AUTO_GENERATE=false`
and restart Lorekeeper to keep rendering on demand.
Local requests queue while the image server is busy, and narration continues
using the configured `DM_MODE`. When ChatGPT or OpenAI provides narration, it
also turns shared passages into concise visual prompts for the local image
model. If that service is unavailable, Lorekeeper renders from the public prose.

## Scripts

### Story evaluation

Run `npm run simulate:story -w apps/server -- --table` for the offline replay and scripted HTTP/provider tests, including all four ending outcomes. The server test suite also includes a 300-turn SQLite endurance test.

Use `npm run simulate:story -w apps/server -- --live --benchmark` to grade a provider replay, including a separate spoken-only listener and all-turn latency gates. `--matrix --grade` runs five player profiles per synthetic plan and combat seed. See [campaign generation and evaluation](docs/campaign-generation.md) for `STORY_PLAN_INPUTS`, `STORY_COMBAT_SEEDS`, and metrics. Live runs use the configured provider.

`--live --grade` uses the configured provider for narration and independent review. `--autonomous` uses a separate player request to choose actions from public information, including travel and combat. Add `--generated` to play a fresh campaign. These modes make real requests. See [campaign generation and replay](docs/campaign-generation.md#replay-a-story) for player profiles, ending tests, puzzle audits and live browser timing.

| Command | Does |
| --- | --- |
| `npm run dev` | Server + Vite client with watch mode. |
| `npm run dev:server` | API only. |
| `npm run dev:web` | Client only. |
| `npm run build` | Typecheck all workspaces, build the client. |
| `npm start` | Serve the built client and API on the server device only. |
| `npm run start:lan` | Serve the built client and API to the local network and print player addresses. |
| `npm test` | Rules-engine unit tests plus the server integration suite. |
| `npm run simulate:combat` | Run seeded combat balance benchmarks without a server or campaign database. |
| `npm run test:e2e` | Chromium multiplayer test against the built client (`npm run build` first). |
| `npm run check` | Run the rules and server tests, typecheck and build the client, then run the Chromium test. |
| `npm run typecheck` | TypeScript across all workspaces. |

Run `npx playwright install chromium` once before running the browser tests
locally. GitHub Actions runs `npm run check` on pushes and pull requests without
requiring API keys. See the [test coverage map](docs/testing.md) for what each
suite verifies.

### Combat balance benchmarks

Run the default matrix of 1, 2, 4, and 6 heroes at levels 1, 3, 5, and 10
across all three campaign difficulties and player policies:

```sh
npm run simulate:combat
```

Repeat `--monsters` to compare fixed rosters. Omit it to use the game's random
encounter generator (`--rosters 3` draws three rosters per scenario). Pass
`--same-roster` to generate at Standard and hold the roster fixed across
difficulties, or `--balance` to run the game's balancer on a supplied roster.

```sh
npm run simulate:combat -- --players 4 --levels 5 --difficulties standard --policies average --trials 600 --seed 42 --monsters satyr:5 --monsters satyr:8
```

`--weary` starts heroes at 60% HP (rounded up) with half their spell slots spent
(rounded down). `--layout` selects an encounter preset or `none`. For automation,
use `npm run --silent simulate:combat -- --json` for a JSON report with win-rate
confidence intervals, resource use, and example battle seeds for replay via
`simulateBattle` in `apps/server/src/combat-simulation.ts`. The default fight cap
is 60 rounds; override it with `--max-rounds`.

The XP column compares the roster's adjusted XP against the party's budget.
The observed pressure score averages **Easy** (0.5), **Pressured** (1), **Close**
(1.5), and **Deadly** (2) results. A win is Close if a hero goes down or the
party falls to 25% of its combined maximum HP; a death or defeat is Deadly.
Other wins are Pressured if they cost at least 25% of combined maximum HP
before healing, at least 25% of available spell-slot levels, or a limited
class ability. Read the rating distribution alongside the score. Capped
fights are reported as unresolved and leave the pressure score unset.

The benchmark accepts all 12 classes via `--classes`. The scripts use a
limited subset of class abilities and prepared spells, so the results compare
these particular builds and tactics pending calibration against real play.

#### Look for combat patterns

```sh
npm run simulate:combat -- --patterns --trials 50
npm run simulate:combat -- --patterns --levels 3,5,10 --rosters 2 --seed 1729 --trials 50
```

This mode samples seven encounter families: swarms, multiattack bruisers,
ranged foes, spellcasters, breath weapons, durable foes, and creatures that
grapple or knock heroes down. It runs the fighter/cleric/rogue/wizard baseline
and then swaps one hero for each of the eight other classes. Each swap keeps
the roster, layout, level, difficulty, policy, and trial seeds fixed.

The family table shows how often the baseline party won, suffered deaths,
or had a hero go down. The class table shows the percentage-point changes
against paired baselines, counting a roster only once per scenario even if
it fits multiple families. Use more rosters and different seeds to check a
pattern before relying on it; a family can contain creatures with very
different abilities. `--families swarm,breath` and `--classes barbarian,warlock`
focus the study, and `--json` includes every matchup and its creature types.

#### Recommend a roster offline

```sh
npm run simulate:combat -- --select --monsters satyr:5 --monsters satyr:8
npm run simulate:combat -- --select --weary --pool satyr --rosters 8
```

`--select` defaults to four level-5 heroes on Standard. It screens fixed
candidates or draws from the encounter generator (including smaller variants),
using the average policy. Only the top qualifying roster is rerun on an
independent set of rolls. The selector reports why each roster was rejected or
left unvalidated, and can return no recommendation. `--trials` sets the
screening sample (default 100); `--validation-trials` sets the independent
sample (default 500).

The provisional targets are:

| Difficulty | Minimum win rate | Maximum hero-death risk | Required fight mix |
| --- | ---: | ---: | --- |
| Story | 99% | 1% | At least 60% Easy |
| Standard | 95% | 2% | At least 50% Pressured |
| Challenging | 90% | 4% | At least 35% Close |

Validation uses the lower 95% confidence bound for wins and the upper bound
for the chance that at least one hero dies. The fight mix uses the observed
rates, and any unresolved fights prevent a recommendation.

AI campaign creation uses a smaller screening pass: 50 seeded simulations
per roster with benchmark heroes at the act's level and each supported party
size. It can trim duplicate enemies, and asks the model to revise a draft if
the roster still looks too lethal. Before starting a prepared fight whose
opposition is still unrevealed, the DM can run that screen with the actual
heroes, their remaining resources, and the selected difficulty and layout.
These checks flag obvious mismatches; they cannot predict how every party
will play. Mock campaign drafts use their scripted rosters.

## API surface

- `GET /api/health`
- `POST /api/campaigns` — generate and save a complete plan before opening the
  table. Accepts `length` and `partyRange: { min, max }` and returns the host
  token, seat code and state after validation.
- `POST /api/campaigns/import` — restore a JSON backup as a new campaign and
  return a new host session.
- `POST /api/join` — join by code; pass `seatCode` to reclaim an existing seat.
- `GET /api/table` and `GET /api/table/events?token=…` — snapshot and SSE feed.
- `PATCH /api/table/session` — host pauses or resumes the session.
- `PATCH /api/table/progress` — host records travel, quest changes or prepared outcomes using the
  current journal revision.
- `POST /api/table/decisions` — host requests a directed free-play decision.
- `POST /api/table/decisions/:id/answer` — the requested player answers or passes.
- `POST /api/table/decisions/:id/follow` — after a departure choice, a waiting player sends `leaderId` to follow, or `null` to stay.
- `DELETE /api/table/decisions/:id` — host withdraws a pending decision.
- `GET /api/table/export` — host-only JSON backup of the current campaign,
  without session tokens, join codes or seat recovery codes.
- `GET /api/table/seat` — your recovery code.
- `GET /api/table/seats` — host-only list of seats and recovery codes.
- `POST /api/table/characters` — create a hero (blocked during combat).
- `PATCH /api/table/characters/:id` — edit name, ancestry, notes or backstory
  (owner or host).
- `POST /api/table/characters/:id/claim` — claim an unclaimed hero.
- `POST /api/table/characters/:id/xp` — host awards XP; returns the updated hero
  and levels gained.
- `POST /api/table/characters/:id/ability-increase` — spend one pending ability
  score increase (+2 to one ability or +1 to two); owner or host, outside combat.
- `POST /api/table/characters/:id/feat` — spend one pending level-up choice on a
  feat instead; owner or host, outside combat.
- `POST /api/table/characters/:id/prepared-spells` — set the caster's prepared
  leveled spells; owner or host, outside combat.
- `DELETE /api/table/characters/:id` — retire a hero (owner or host).
- `PATCH /api/table/players/:id` — host renames a seat.
- `POST /api/table/players/:id/seat-code` — host rotates a recovery code.
- `DELETE /api/table/players/:id` — host removes a seat and unclaims its hero.
- `POST /api/table/combat/start` — host starts a fight from chosen monsters.
- `POST /api/table/actions` — submit a turn action (202; result arrives via SSE).
- `POST /api/table/combat/rulings` — apply a host ruling to the pending proposal
  or dismiss it. The proposing player can also withdraw it.
- `POST /api/table/combat/rulings/suggest` — host-only AI draft for a pending
  proposal. Drafting doesn't roll dice or change the encounter.
- `POST /api/table/combat/actions` — active player attacks, casts a supported
  spell at a creature or zone, moves, Dashes, Disengages, Dodges, retreats, stabilizes an ally, rolls a
  death save, drinks or administers a potion, uses Second Wind, or ends their turn using the
  current turn ID.
- `POST /api/table/combat/concentration/end` — the caster's owner or the host
  ends the named concentration effect without spending an action.
- `POST /api/table/combat/reactions` — answer a saved reaction prompt by ID.
  The host can pass on optional reactions or roll required damage without
  spending the owner's spell slots or ki.
- `POST /api/table/characters/:id/supplies` — owner or host equips gear, drinks
  a potion, uses Second Wind, or spends Hit Dice outside combat.
- `POST /api/table/characters/:id/recovery` — host resolves a death save or
  waits for natural recovery outside combat.
- `POST /api/table/advance` — host advances the turn (monsters resolve in the
  engine).
- `POST /api/table/end-combat` — host ends combat.
- `DELETE /api/campaigns/:id` — host cleanup.

Auth is a bearer token (or `?token=` for SSE, which cannot set headers).

## Known limitations

- **Voice needs a secure context.** Dictation works on `localhost` or HTTPS.
  Opening `http://<lan-ip>:8787` on a phone will show read-aloud but browsers
  block the microphone. Put the host behind HTTPS (reverse proxy or tunnel) for
  LAN voice.
- The rules engine is a compact 5e-style subset, not a full SRD implementation
  (a short spell list, a small feat list, and no conditions
  beyond the basics or multiclassing).
- One campaign per DM session; no accounts, cloud sync or spectator mode.
- In mock mode the DM's narration is canned and it does not call combat tools;
  use the host **Start combat** panel to exercise the engine, including automatic
  enemy turns, without an API key.
- The DM sends campaign text and character details to OpenAI when enabled.
- Dependencies are pinned to the AI SDK v4 / Zod v3 generation; `npm audit`
  reports advisories whose fixes require a breaking migration. Treat this as a
  trusted-LAN app for now, not a hardened public deployment.

## Roadmap

- [Gameplay and campaign plan](docs/gameplay-and-campaign-plan.md) — rules
  coverage, campaign lengths and generation, session continuity, and player actions.
- [Future play experience](docs/gameplay-and-campaign-plan.md#future-play-experience) — pacing,
  narration, campaign memories, exploration and demo readiness.
- [Prepared scenario framework](docs/scenario-framework.md) — copy a working
  template, author clues and consequences, and rehearse multiplayer decisions.
- [Campaign preparation and replay](docs/campaign-generation.md) — puzzle audits,
  story continuity, recovery, and scripted or live narration evaluation.
- Optional Postgres persistence.
- Host-authenticated LAN access and HTTPS guidance for mobile voice.

## License and attribution

Game rules are implemented against the D&D 5.1 System Reference Document, which
is available under the Creative Commons Attribution 4.0 license. This project is
not affiliated with or endorsed by Wizards of the Coast; avoid using their
trademarks in your own campaign branding.
