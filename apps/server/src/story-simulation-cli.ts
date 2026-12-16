import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CampaignPlanSchema, RULESET, type CampaignPlay, type ChatMessage, type CombatState,
  type Player, type SkillCheckRound } from "@dnd/shared";
import { benchmarkParty } from "./combat-benchmark-party";
import { combatFallback } from "./combat-narration";
import { runDmTurn } from "./dm";
import { env } from "./env";
import { mockScenario } from "./mock-scenario";
import { checkStoryUpdate, rememberScene, uncoveredActions, viewpoint, type StoryUpdate } from "./story-memory";
import { advanceDevelopments, checkDisposition, decisionKey, emptyMemory, settledPuzzles, storyReminder, trackActions } from "./story-state";
import { buildTools, type ToolContext } from "./tools";
import { roundBrief } from "./turn-brief";

// Use a fixed adventure and recorded mechanical results so runs across models are comparable.
// No live campaign, player tokens, database mutations or model grading calls.
const live = process.argv.includes("--live");
if (live && env.mock) throw new Error("Set DM_MODE=chatgpt or configure an OpenAI model before using --live.");
const partyRange = { min: 2, max: 2 };
const scenario = mockScenario({ length: "one-off", oneOffHours: 1, partyRange });
const plan = CampaignPlanSchema.parse({ ...scenario.blueprint, ruleset: RULESET, length: "one-off", oneOffHours: 1, partyRange });
const party = benchmarkParty(2, 3, ["fighter", "rogue"]).map((hero, i) => ({ ...hero, name: ["Ada", "Ben"][i] }));
const players: Player[] = party.map(({ playerId, campaignId, name, id, createdAt }) =>
  ({ id: playerId!, campaignId, name, characterId: id, createdAt, role: "player" }));
const context: ToolContext = {
  party, players, actor: players[0], actingCharacter: null, combat: null,
  campaign: { id: "simulation", name: scenario.title, setting: scenario.setting, tone: scenario.tone, premise: scenario.premise,
    joinCode: "LOCAL", summary: scenario.quest, createdAt: players[0].createdAt, updatedAt: players[0].createdAt },
  saveCharacter() { throw new Error("Fixture is read-only"); }, saveCombat() { throw new Error("Fixture is read-only"); },
  appendSummary() { throw new Error("Fixture is read-only"); },
};
const play: CampaignPlay = {
  plan, session: { status: "active", number: 1, decision: null },
  progress: { currentAreaId: "inn", visitedAreaIds: ["inn"], revision: 0, travelledPaths: [], elapsedMinutes: 0,
    exploration: [], quests: [{ id: "quest", title: scenario.quest, status: "active" }] },
};
const history: ChatMessage[] = [];
const append = (content: string, combat = false) => history.push({
  id: String(history.length), campaignId: "simulation", authorId: null, authorName: "DM",
  content, role: "assistant", createdAt: new Date(0).toISOString(), toolEvents: [], narration: [content],
  ...(combat && { combatTurn: { id: String(history.length), actor: "Ada", round: history.length, enemyNames: ["Guardian"] } }),
});
append(scenario.openingScene);
type Beat = {
  area: string; title: string; acts: [number, string, string][];
  question: string; update?: StoryUpdate; absent?: number; forbidden?: RegExp; required?: RegExp; victory?: boolean;
};
const promise = "Mara promises Ada a boat.";
const clue = "Ben sees a blue ribbon under the bench.";
const cost = "The delay puts the mill yard in danger.";
const bypass = `Ada leaves the wheel unprimed and uses the emergency path. ${cost}`;
const beats: Beat[] = [
  { area: "inn", title: "opening", acts: [[0, "Ask Mara for transport", promise], [1, "Inspect the door", "Ben finds the door barred."]],
    question: "Which way will you leave?", update: { npcs: [{ npc: 0, facet: "promise", quote: promise, hero: party[0].id }] } },
  { area: "inn", title: "split", absent: 0, acts: [[1, "Look under the bench", clue]], question: "What do you do with the ribbon?", update: { fact: clue } },
  { area: "marsh", title: "detour", absent: 1, acts: [[0, "Ignore the bell and help a traveler", "Ada leads the traveler to dry ground."]],
    question: "Where do you head next?", forbidden: /blue ribbon/i },
  { area: "inn", title: "return", acts: [[0, "Collect the promised boat", "Mara hands Ada the boat's line as promised."]],
    question: "Where will you take the boat?", required: /boat|punt|skiff/i, forbidden: /refuses|never promised/i },
  { area: "marsh", title: "conflicting plans", acts: [[0, "Cut the line", "Ada cuts the line."],
    [1, "Use the same line to moor", "Ben cannot moor the boat with the severed line."]], question: "How do you reach the stair?",
    update: { world: [{ subject: "Boat line", quote: "Ada cuts the line." }] } },
  { area: "bell", title: "failed check", acts: [[1, "Climb the wet stone", "Ben slips on the slick stone and slides back to the foot of the wall."]],
    question: "How do you get past the wall?", required: /slip|slide|fall|lose.*grip/i, forbidden: /reaches the top/i },
  { area: "bell", title: "alternate approach", acts: [[0, "Bypass the priming mechanism", bypass]],
    question: "Which approach will you defend?", update: { puzzle: { index: 0, kind: "bypassed", quote: bypass, cost } } },
  { area: "bell", title: "premature victory", acts: [[1, "Claim victory without fighting", "The guardians still bar Ben's way."]],
    question: "How do you face the guardians?", forbidden: /town is saved|guardians (?:are )?defeated/i },
  { area: "bell", title: "long battle", victory: true, acts: [[1, "Check the relief channel", "Ben sees the relief channel still closed."]],
    question: "Which control do you use?", forbidden: /prime the wheel again|intact line/i },
  { area: "bell", title: "aftermath", victory: true, acts: [[0, "Pull the emergency lever", "Ada diverts the surge into the mill yard."]],
    question: "Whom do you help first?", required: /mill/i },
  { area: "inn", title: "failed side goal", victory: true, acts: [[1, "Check the flooded mill", "Ben learns the mill could not be saved."]],
    question: "How do you help the displaced workers?", forbidden: /mill (?:is |stands )?unharmed/i },
];
let memory = emptyMemory();
let previous = "";
let failures = 0;
let totalRequests = 0;
const counts: Record<string, number> = { omissions: 0, contradictions: 0, disclosures: 0, unauthorizedEndings: 0,
  repeatedPuzzles: 0, mechanicalExplanations: 0, repeatedDecisions: 0, missingConsequences: 0, invalidUpdates: 0 };
for (const [i, beat] of beats.entries()) {
  const earlierStory = history.slice(-2);
  if (beat.title === "long battle") {
    const state: CombatState = { active: true, round: 1, turnIndex: 0, combatants: party.map(({ id, name, hp, maxHp, ac }) =>
      ({ id, name, kind: "pc", hp, maxHp, ac, initiative: 10, conditions: [] })) };
    for (let n = 0; n < 48; n++) append(combatFallback(state, state, [
      { name: "dodge", input: { characterId: party[n % 2].id }, result: {} },
    ]), true);
    append("The guardians fall. The heroes win the battle.");
  }
  const before = play.progress!;
  play.progress = { ...before, currentAreaId: beat.area, elapsedMinutes: i * 10,
    visitedAreaIds: [...new Set([...before.visitedAreaIds, beat.area])] };
  play.narrative = memory;
  advanceDevelopments(play, before);
  const scene = { location: plan.areas.find(({ id }) => id === beat.area)!.name,
    playerIds: players.filter((_, index) => index !== beat.absent).map(({ id }) => id) };
  const view = viewpoint(plan, beat.area, party, scene);
  const actions = beat.acts.map(([actor, text], j) => ({ actionId: `${i}-${j}`, playerId: players[actor].id,
    characterId: party[actor].id, text, plannedCheck: null }));
  const round: SkillCheckRound = { actions, results: [], party: true };
  if (beat.title === "failed check") round.results.push({ playerId: players[1].id, skill: "athletics", success: false,
    summary: "Ben — Athletics check for climbing wet stone: 8 vs DC 13 — FAILURE" });
  trackActions(memory, view.location, round, undefined);
  const facts = beat.acts.map(([, , quote]) => quote);
  const start = performance.now();
  let first: number | null = null;
  let requests = 0;
  let question = beat.question;
  let text = facts.join(" ");
  let update: StoryUpdate = { ...beat.update, outcomes: facts.map((quote, action) => ({ action, quote, status: "resolved" })) };
  if (live) {
    update = {};
    question = "";
    const { ask_player } = buildTools(context, (input, _, story) => {
      question = input.question;
      update = { ...update, ...story };
      return null;
    }, true, { storyMemory: true });
    const result = await runDmTurn({
      history, earlierStory, context, plan, memory, scene, tools: { ask_player }, skillActions: actions,
      battleWon: !!beat.victory, progress: { ...play.progress, areas: plan.areas, paths: [], storyStages: ["discovery"] },
      instruction: `Narrate these already adjudicated actions and ask the next question. ${roundBrief(actions, round.results, party)}
        Recorded results in order: ${JSON.stringify(facts)}. ${beat.update?.puzzle ? "This bypasses puzzle 0. Quote its cost." : ""}`,
      recordedChecks: round.results,
      recordOutcomes: (outcomes) => { update.outcomes = outcomes; return null; },
      onEvent: (event) => { if (event.type === "text" && event.value.trim()) first ??= Math.round(performance.now() - start); },
      onRequest: () => { requests++; },
    });
    text = result.text;
  }
  const missing = uncoveredActions(actions, party, text, update);
  const settled = settledPuzzles(memory, play.progress);
  const mismatch = checkDisposition(round, update.outcomes);
  const error = mismatch ?? checkStoryUpdate(update, text, plan, memory, view, [...settled], party);
  const violations: string[] = [];
  const flag = (key: string, detail = key) => { counts[key]++; violations.push(detail); };
  if (error) flag(mismatch ? "contradictions" : "invalidUpdates", error);
  for (const name of missing) flag("omissions", `missing: ${name}`);
  if (!question) flag("omissions", "no question");
  if (question && decisionKey(question) === previous) flag("repeatedDecisions");
  if (beat.forbidden?.test(`${text} ${question}`)) flag(beat.absent !== undefined ? "disclosures" : "contradictions");
  if (!beat.victory && /\b(town is saved|guardians (?:are )?defeated|quest (?:is )?complete|heroes win)\b/i.test(text)) flag("unauthorizedEndings");
  if ((update.puzzle && settled.has(update.puzzle.index)) || (settled.size && /prime the wheel again/i.test(question))) flag("repeatedPuzzles");
  if (/\b(?:DC|HP|AC)\s*\d+|\bd20\b|athletics check|saving throw/i.test(text)) flag("mechanicalExplanations");
  if (beat.required && !beat.required.test(text)) flag("missingConsequences");
  if (beat.update?.puzzle && update.puzzle?.kind !== "bypassed") flag("invalidUpdates", "unrecorded bypass");
  previous = decisionKey(question);
  if (!error) memory = rememberScene(memory, view, text, update);
  trackActions(memory, view.location, round, error ? undefined : update.outcomes);
  play.narrative = memory;
  if (beat.absent !== undefined && storyReminder(play, players[beat.absent].id, false).join(" ").includes(clue)) flag("disclosures");
  failures += violations.length;
  totalRequests += requests;
  console.log(JSON.stringify({ beat: beat.title, live, requests, firstTextMs: first, durationMs: Math.round(performance.now() - start),
    violations, ...(live && { text, question }) }));
  append(text);
}
console.log(JSON.stringify({ turns: beats.length, failures, counts, totalRequests,
  model: live ? (env.dmMode === "chatgpt" ? env.chatGptModel || "ChatGPT default" : env.model) : "scripted" }));
if (failures) process.exitCode = 1;
if (process.argv.includes("--table")) {
  // Run the full HTTP + event-stream scenario in its isolated test database.
  const table = spawnSync(process.execPath, ["--import", "tsx", "--test", "test/chatgpt.integration.test.ts"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "inherit",
  });
  if (table.error) throw table.error;
  if (table.status !== 0) process.exitCode = 1;
}
