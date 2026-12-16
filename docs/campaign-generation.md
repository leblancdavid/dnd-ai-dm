# New campaign prompts and seeds

**Status:** Scenario templates and custom prompts are available. The structured creative seed below is proposed. It should change what players do at the table: where they start, what is going wrong, and what tradeoff they face.

## How generation works today

The [New Campaign form](../apps/web/src/components/NewCampaign.tsx) starts with a random pick from the [scenario template library](../apps/web/src/components/campaign-templates.ts). Each template supplies an editable setting, atmosphere, and opening hook. **Surprise me** switches to a different template. **Custom scenario** uses a free-form prompt and lets the host leave setting and atmosphere for the model to infer. Both paths collect a campaign length, player range, and optional title. The host's display name is saved separately and is not part of the creative brief.

[`generateScenario`](../apps/server/src/scenario.ts) sends the brief, length-specific scope, and party-size requirements alongside system instructions for writing a public introduction and opening and a complete private blueprint. The system instructions also supply the supported monster catalog. The server checks the structured output and can request one fresh draft with validation feedback before reporting an error. The campaign and pending opening are saved after generation succeeds. There is no separate creative seed today; repeated live requests with the same brief rely on model variation. [Mock mode](../apps/server/src/mock-scenario.ts) uses the fixed Drowned Lantern adventure for repeatable tests.

### What the runtime narrator receives

New plans include sensory details for each area, a portrayal for each NPC (speech, behavior, knowledge and motivation), and optional pronunciation spellings used only for speech. The narrator gets full preparation for the current area, its neighbors, the active milestone and recently mentioned places. A private `consult_scene` lookup handles detours. Older plans still load without these fields.

The [scene notebook](../apps/server/src/story-memory.ts) saves short excerpts of public narration with the witnessing seats. `ask_player.story` batches goals, dangers, facts, action outcomes, character knowledge, NPC reactions, journal updates, nonfinal milestones and puzzle evidence alongside the next question. `start_combat.puzzle` carries a puzzle-to-combat transition. The server checks excerpts against the outgoing prose, keeps split groups' notes separate, and remaps seats on import.

Each public hero action has an ID that follows it through checks, interruptions and deferred work. An actor's name alone does not settle an action. The DM supplies an indexed status and quote in the decision batch or `record_outcomes`. Missing outcomes get one recovery pass without mechanical tools. Submitted rounds and turns eligible for a finale hold draft prose, audio and illustration cues for validation. The checks verify references, recorded roll dispositions and excerpts; they do not prove the meaning of arbitrary prose.

The [story state](../apps/server/src/story-state.ts) keeps current world facts separate from what heroes witnessed. Prepared developments fire once on departure, return, a puzzle outcome or crossing a campaign-minute threshold. Only the campaign clock counts, not model latency or time spent discussing options. A prepared ending route can depend on a discovery, a settled puzzle or a development that has not happened yet. The table reminder uses witnessed notes and public journal information without calling a model.

For a required one-off battle, `start_combat` identifies the finale explicitly. Only an engine victory for that encounter unlocks successful completion. Ending combat manually, fleeing, or winning an earlier fight does not qualify. A genuine failure can still conclude the story. Previously completed saves retain their endings; older victories without an encounter marker cannot establish a new finale victory.

New campaigns prepare ordered steps, a distinguishing test, partial feedback, an alternate solution and a bypass cost. Physical settings persist across groups. The server checks step order and requires quoted evidence for alternate solutions and bypass costs. Assistance and discoveries stay with their witnesses. `notice` draws attention to something observable; `compare` helps players connect evidence or try a reversible test. Older saves can still use their clues, solution and fallback.

The server builds a [private turn brief](../apps/server/src/turn-brief.ts) from the current viewpoint, journal, milestone and puzzle records. It pairs submitted actions with their recorded checks and selects tools for the current phase, prepared spells and ongoing effects. This needs no extra model request. The brief is a reference: a prepared clue or encounter is not evidence that the heroes have found it. After a long fight, the DM also receives the last two public story beats outside combat if they have fallen out of recent history.

### Replay a story

Run `npm run simulate:story -w apps/server` from the repository root. This replays fixed, adjudicated beats in memory and prints JSON lines. A failed check, a split party, a changed promise or object, a bypass, a premature victory claim and a long combat exercise continuity. The summary counts missing actions, contradictory or disclosed facts, unauthorized endings, repeated puzzle prompts, rules jargon and repeated decisions. A violation sets a nonzero exit code.

Add `-- --live` to narrate the same results through the configured ChatGPT or OpenAI provider. This makes real requests. Compare `requests`, `firstTextMs` (first provider prose, before table validation or speech synthesis) and `durationMs`. Read the transcripts as well: phrase checks are scenario-specific and cannot score literary quality. Add `-- --table` to include the end-to-end HTTP and event-stream scenario with a scripted provider and an isolated test database.

## Build the creative seed

Treat the host's brief as the source of truth. Preserve any concrete details it sets, including an explicitly requested familiar trope. Use a versioned, hand-authored catalog to fill open creative slots. Each catalog entry should describe something the model can put into a scene.

| Slot | What it adds | Example ingredients |
| --- | --- | --- |
| Opening place and activity | A place where people are already doing something | Pilots trading shift tokens at a ferry terminal; riggers testing rescue lines on a skybridge |
| Local rule | A feature of the setting that affects an action or a route | Lift cables carry weight only while bells ring; roads across a salt flat survive only while shaded |
| Pressure | A visible change and what happens if it goes unchecked | A relief convoy is about to lose its crossing; a disputed gate closes at the next tide |
| Competing needs | Two understandable demands on the same resource or decision | A clinic needs the lift for patients; the harbor needs it for fresh water |

1. **Start with the validated brief.** Choose a fresh server-side random key per creation request. Keep the same key and resolved ingredients for that request's validation retry.
2. **Sample eligible entries in a fixed slot order.** Use a seeded sampler and stable entry IDs. Tag entries by compatible settings and scale, and filter out conflicts with earlier picks. Keep some setting-neutral options. If nothing fits, omit the slot and let the model fill it from the brief. Free-form briefs won't always map to catalog tags; treat picks as suggestions and tell the model to discard any that contradict an explicit host detail.
3. **Connect the ingredients.** Ask the model to show how the local rule causes or complicates the pressure, and why the competing needs lead to different plausible actions. Aim for one strong distinctive rule with consequences. A one-off can revolve around one decision and its aftermath; a longer campaign can revisit the same rule at different sites or with different factions.

A template's prefilled values are part of the brief once submitted. The seed generator should work with repeated settings and tones as well as with new ones. For a custom scenario, treat concrete details in the prompt as part of the host's brief.

### What the seed reproduces

Use **seed key** for the random input and **creative seed** for the resolved ingredients. Given the same validated brief, seed key, and catalog/sampler version, the server should pick the same ingredients. That does not guarantee identical model output, even with the same model configuration. The saved campaign remains the source of truth for play and restore.

For troubleshooting and comparison, propose saving optional host-only generation metadata with the plan: the seed key, catalog/sampler and prompt versions, provider/model identifier when available, and selected entry IDs and resolved text. Older campaigns and mocks can omit it. If included in host backups, restore it as metadata alongside the saved plan. A user-facing seed input is unnecessary for the first pass; a development override is enough to replay ingredient selection.

## Assemble the prompt

Keep the existing structured response and validation path. Add a stable instruction block to the system prompt and a creative seed block to the request-specific brief.

**System prompt addition:**

> Honor the host's setting, tone, and explicit premise details. Use the creative seed where it fits; discard any ingredient that conflicts with the host's brief. Show one distinctive feature of everyday life through something people are doing. Make that feature matter to a route, risk, objective, or decision. Start in a place where the problem is already visible and give the party at least two plausible ways to respond with different consequences. Ask one open question without requiring either choice. Keep hidden causes and future revelations in the private plan.

**Request prompt order:**

1. **Host brief:** title and premise when supplied, setting, and tone, serialized as data.
2. **Creative seed:** labeled ingredients as data. Send the resolved descriptions; the random key and catalog metadata are for the server.
3. **Scope and output:** existing act and content counts, party range and roster sizes, and public opening/private blueprint requirements.
4. **Validation feedback (retry only):** append the failed fields or checks and ask for a complete corrected draft with the same brief and seed.

Keep the existing constraints on connected areas, independent ways to learn essential clues, endings reachable without optional content, and supported encounter rosters. In the opening, show the place and the immediate problem before asking what the party does. An inn or missing person can work when it belongs to the brief; avoid reaching for either as a default.

## Example: same brief, different campaigns

**Brief:** Floating city above an endless storm · heroic and hopeful · one-off · 3–5 players · no premise supplied.

| Seed | What players see | First decision |
| --- | --- | --- |
| Rescue lines on a skybridge; bells keep lift cables taut; the emergency clapper cracks; a clinic and a water crew both need the lift | Patients are halfway across when the bell skips a beat. The water crew has a spare clapper, but mounting it on the bridge means their supply platform will lose its lift. | Help secure the patients in place, negotiate for the spare, or find another way across before the next missed beat. |
| Rooftop kitchens packing meals; tethered kites mark safe air corridors; a gust tears the last route marker loose; pilots need it for both a relief flight and an evacuation | A marker kite snags on a chimney below the kitchens. Two pilot crews can see it, but each needs it in a different corridor before the gusts return. | Recover the kite for one crew, try to mark another corridor, or find a way to combine the trips. |

These are planning sketches. The player-facing opening would show the stakes in plain language and end with a question such as “What do you do before the next gust?”

## Evaluate before changing the defaults

- **Check selection separately from writing.** Replay a fixed brief and key under the same catalog version and compare selected IDs. Simulate a validation retry and confirm that only feedback changes. Exercise missing, narrow, and unusual premises, including one that explicitly requests a familiar opening.
- **Compare batches with the current generator.** Start with six different keys for the default brief and six for a contrasting setting and tone, and compare against equally sized batches using the current prompt and the same provider/model settings. Label each opening by starting activity, source of pressure, first decision, and stakes. As an initial target, look for at least four distinct first-decision situations per six-draft batch. Renamed locations or NPCs do not count.
- **Review fit and playability.** Can a reader explain what makes the place unusual, what needs attention now, and two ways to act? Does the distinctive rule change a later route, encounter, or outcome? Check fidelity to the host's brief, spoiler boundaries, and whether stakes and scope fit the intended length. Include at least one long-campaign sample to check continuity through the finale.
- **Track generation cost.** Compare validation failures, retries, and end-to-end creation time against the baseline. Keep the initial seed selection local and retain the existing generation call and validation retry.
