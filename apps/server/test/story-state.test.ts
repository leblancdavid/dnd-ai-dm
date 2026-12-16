import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlanSchema, CampaignPlaySchema, RULESET, type CampaignPlay, type SkillCheckRound } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { checkStoryUpdate, recallScene, rememberScene } from "../src/story-memory";
import { advanceDevelopments, availableRoutes, checkDisposition, currentFact, decisionKey, emptyMemory,
  storyReminder, trackActions } from "../src/story-state";
import { spokenNames } from "../src/story-narration";

function fixture() {
  const brief = { length: "one-off", oneOffHours: 1, partyRange: { min: 2, max: 2 } } as const;
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ...brief, ruleset: RULESET });
  const play: CampaignPlay = { plan, session: { number: 1, status: "active", decision: null }, narrative: emptyMemory(),
    progress: { revision: 0, currentAreaId: "inn", visitedAreaIds: ["inn"], elapsedMinutes: 0, exploration: [], travelledPaths: [], quests: [] } };
  return { play, plan, progress: play.progress!, memory: play.narrative! };
}

test("persistent action follows the roll, rejects contradictions and survives interruption and restore", () => {
  const { play, memory } = fixture();
  const round: SkillCheckRound = { actions: [{ actionId: "act", playerId: "a", text: "Climb" }], party: true, results: [] };
  trackActions(memory, "Inn", round, undefined, "a");
  assert.equal(memory.actions?.[0].status, "awaiting-roll");
  round.results.push({ playerId: "a", skill: "athletics", success: false, summary: "Failed climb" });
  assert.match(checkDisposition(round, [{ action: 0, status: "success", quote: "Ada ascends." }])!, /contradicts/);
  trackActions(memory, "Inn", round, undefined, undefined, true);
  const restored = CampaignPlaySchema.parse(JSON.parse(JSON.stringify(play))).narrative!;
  assert.equal(restored.actions?.length, 1);
  assert.equal(restored.actions?.[0].status, "interrupted");
  const resumed = rememberScene(restored, { location: "Inn", witnesses: ["a"] }, "Ada slides back.",
    { complete: [{ actionId: "act", quote: "Ada slides back." }] });
  assert.equal(resumed.actions?.[0].status, "resolved");
  assert.equal(resumed.actions?.[0].check, "Failed climb");
});

test("background changes trigger once, expire routes, and stay private until observed", () => {
  const { play, plan, progress, memory } = fixture();
  const routes = plan.mainStory.climax!.routes!;
  routes[0].blockedByEvent = 1;
  routes[1].puzzle = 0;
  const before = { ...progress };
  progress.currentAreaId = "marsh";
  progress.visitedAreaIds.push("marsh");
  progress.activityMinutes = 30;
  advanceDevelopments(play, before);
  advanceDevelopments(play, before);
  assert.deepEqual(memory.developments?.map(({ index }) => index), [0, 1]);
  assert.equal(availableRoutes(plan, memory, [], progress)?.length, 0);
  assert.doesNotMatch(storyReminder(play, "a", false).join(" "), /lower stones/);
  memory.mechanisms = [{ index: 0, progress: "The lever moves.", outcome: "bypassed" }];
  assert.deepEqual(availableRoutes(plan, memory, [], progress), [routes[1]]);
  currentFact(memory, "Causeway", "The stones are under water.", ["a"]);
  assert.ok(storyReminder(play, "a", false).includes("The stones are under water."));
  assert.ok(!storyReminder(play, "b", false).includes("The stones are under water."));
  currentFact(memory, "causeway", "The water recedes.", ["b"]);
  assert.ok(!storyReminder(play, "a", false).includes("The stones are under water."));
  assert.equal(memory.world?.[0].history.length, 2);
});

test("puzzle settings persist across groups; shared clues merge without granting private hints on reunion", () => {
  const { plan } = fixture();
  plan.preparation!.puzzles[0].mechanics!.steps = ["Turn", "Lift"];
  const all = { location: "Gate", witnesses: ["a", "b"] };
  const a = { ...all, witnesses: ["a"] };
  const b = { ...all, witnesses: ["b"] };
  const shared = { index: 0, kind: "clue" as const, hint: "notice" as const, quote: "A ring." };
  let memory = rememberScene(undefined, all, shared.quote, { puzzle: shared });
  memory = rememberScene(memory, a, "A notch.", { puzzle: { ...shared, hint: "compare", quote: "A notch." } });
  assert.equal(recallScene(memory, a).puzzles.length, 1);
  assert.equal(recallScene(memory, a).puzzles[0].nextHintIfStalled, "fallback");
  assert.deepEqual(recallScene(memory, all).puzzles[0].clues, ["A ring."]);
  assert.equal(recallScene(memory, all).puzzles[0].nextHintIfStalled, "compare");
  const finish = { index: 0, kind: "solved" as const, quote: "The gate lifts.", steps: [1] };
  assert.match(checkStoryUpdate({ puzzle: finish }, finish.quote, plan, memory, b, [])!, /consecutive/);
  memory = rememberScene(memory, a, "The ring turns.", { puzzle: { index: 0, kind: "progress", quote: "The ring turns.", steps: [0] } });
  assert.equal(checkStoryUpdate({ puzzle: finish }, finish.quote, plan, memory, b, []), null);
  memory = rememberScene(memory, b, finish.quote, { puzzle: finish });
  assert.equal(recallScene(memory, a).puzzles[0].nextHintIfStalled, undefined);
  assert.match(checkStoryUpdate({ puzzle: shared }, shared.quote, plan, memory, a, [])!, /settled/);
});

test("intent comparisons preserve the action, and learned pronunciations affect only spoken names", () => {
  assert.equal(decisionKey("Inspect the sealed gate"), decisionKey("Examine the locked door"));
  assert.notEqual(decisionKey("Unlock the door"), decisionKey("Inspect the door"));
  const memory = rememberScene(undefined, { location: "Inn", witnesses: ["a"] }, "Maeve waits.",
    { pronunciations: [{ name: "Maeve", sounds: "Mayv" }] });
  assert.equal(spokenNames("Maeve waits.", null, memory.pronunciations), "Mayv waits.");
  assert.deepEqual(memory.scenes[0].recent, ["Maeve waits."]);
});
