import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlanSchema, CampaignPlaySchema, campaignConclusion, RULESET, type CampaignPlay, type SkillCheckRound } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { checkStoryUpdate, recallScene, rememberScene } from "../src/story-memory";
import { advanceDevelopments, availableRoutes, checkDisposition, currentFact, decisionKey, emptyMemory, endingError, unverifiedEnding,
  storyReminder, trackActions } from "../src/story-state";
import { spokenNames } from "../src/story-narration";
import { preparedMove, puzzlePlanError } from "../src/story-puzzles";

function fixture() {
  const brief = { length: "one-off", oneOffHours: 1, partyRange: { min: 2, max: 2 } } as const;
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ...brief, ruleset: RULESET });
  const play: CampaignPlay = { plan, session: { number: 1, status: "active", decision: null }, narrative: emptyMemory(),
    progress: { revision: 0, currentAreaId: "inn", visitedAreaIds: ["inn"], elapsedMinutes: 0, exploration: [], travelledPaths: [], quests: [] } };
  return { play, plan, progress: play.progress!, memory: play.narrative! };
}

test("a completed action survives another player's check; mentions cannot settle the check", () => {
  const { plan, memory } = fixture();
  const round: SkillCheckRound = { actions: [{ playerId: "a", text: "Ring bell", actionId: "1" },
    { playerId: "b", text: "Inspect door", actionId: "2" }], party: true, results: [] };
  const text = "Ada rings the bell beside Ben.";
  const result = { action: 0, quote: text, status: "success" as const };
  trackActions(memory, "Inn", round, [result], "b");
  round.results.push({ playerId: "b", skill: "investigation", summary: "Failed", success: false });
  trackActions(memory, "Inn", round, undefined);
  assert.equal(memory.actions?.find((a) => a.actionId === "1")?.status, "success");
  const outcomes = [result, { action: 1, quote: "Ben", status: "resolved" as const }];
  assert.match(checkDisposition(round, outcomes)!, /contradicts/);
  assert.match(checkStoryUpdate({ outcomes }, text, plan, memory, { location: "Inn", witnesses: ["a", "b"] }, [])!, /observable/);
});

test("a move requires a local mechanism, matching player selection and prepared feedback", () => {
  const { plan, memory } = fixture();
  const prepared = plan.preparation!.puzzles[0];
  assert.equal(puzzlePlanError(prepared), null);
  const view = { areaId: "bell", location: "Bell", witnesses: ["a"] };
  const quote = prepared.mechanics!.moves![0].response;
  assert.equal(preparedMove(plan, "bell", "Slide the peg to reed", new Set())?.kind, "solved");
  assert.equal(preparedMove(plan, "bell", "Slide the peg to fish", new Set())?.kind, "test");
  assert.equal(preparedMove(plan, "bell", "Should I slide the peg to reed?", new Set()), undefined);
  assert.equal(preparedMove(plan, "bell", "Slide the peg to reed", new Set([0])), undefined);
  const puzzle = { index: 0, kind: "solved" as const, moves: [0], quote };
  assert.match(checkStoryUpdate({ puzzle }, quote, plan, memory, { ...view, areaId: "inn" }, [])!, /current scene/);
  assert.match(checkStoryUpdate({ puzzle }, quote, plan, memory, view, [], [], ["Slide the peg to fish"])!, /specific move/);
  assert.equal(checkStoryUpdate({ puzzle }, quote, plan, memory, view, [], [], ["Slide the peg to reed"]), null);
  assert.equal(rememberScene(memory, view, quote, { puzzle }).mechanisms?.[0].completedSteps, 1);
  const fake = "The door opens.";
  assert.match(checkStoryUpdate({ puzzle: { ...puzzle, moves: undefined, quote: fake, alternative: fake } },
    fake, plan, memory, view, [])!, /Separately/);
  prepared.mechanics!.moves![0].action = "Invisible key";
  assert.match(puzzlePlanError(prepared)!, /evidence/);
});

test("host read-aloud uses the current roster, stale facts disappear from scene recall", () => {
  const { play, plan } = fixture();
  const view = { location: plan.areas[0].name, witnesses: ["b"] };
  const fact = "Ben sees the hidden token.";
  play.narrative = rememberScene(undefined, view, fact, { fact, world: [{ subject: "token", quote: fact }] });
  assert.ok(!storyReminder(play, "host", true, ["a", "b"]).includes(fact));
  assert.ok(storyReminder(play, "b", false).includes(fact));
  currentFact(play.narrative, "token", "The token dissolves.", []);
  assert.deepEqual(recallScene(play.narrative, view).scene?.facts, []);
  assert.equal(play.narrative.world?.[0].version, 2);
});

test("journal corrections from a partial loss require victory and a supported route", () => {
  const { play, progress } = fixture();
  progress.quests.push({ id: "main", title: "Rescue the town", status: "failed" });
  progress.storyCheckpoints = [{ index: 0, stage: "resolved", partial: true }];
  assert.equal(campaignConclusion(play), "partial");
  assert.match(endingError(play, progress, ["resolved"], "completed", 0, "The bell rings.", false)!, /battle/);
  assert.match(endingError(play, progress, ["resolved"], "completed", undefined, "The bell rings.", true)!, /eligible/);
  assert.match(endingError(play, progress, ["resolved"], "completed", 0, "The merchant smiles.", true)!, /chosen approach/);
  assert.equal(endingError(play, progress, ["resolved"], "completed", 0, "The bell rings.", true), null);
  assert.equal(unverifiedEnding("Your quest is complete."), true);
  assert.equal(unverifiedEnding("The mill is still in danger."), false);
});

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
  const change = plan.preparation!.developments![0].change;
  const observed = rememberScene(memory, { areaId: "inn", location: "Drowned Lantern", witnesses: ["b"] },
    change, {}, [], plan);
  assert.equal(observed.developments?.[0].shown, true);
  assert.equal(memory.developments?.[0].shown, false);
  assert.deepEqual(observed.world?.find(({ quote }) => quote === change)?.witnesses, ["b"]);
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
  assert.equal(decisionKey("Inspect the sealed gate"), decisionKey("Examine the locked gate"));
  assert.notEqual(decisionKey("Inspect the door"), decisionKey("Check the gate"));
  assert.equal(decisionKey("How do you get past the guard?"), decisionKey("How will you get by the sentry?"));
  assert.notEqual(decisionKey("Unlock the door"), decisionKey("Inspect the door"));
  const memory = rememberScene(undefined, { location: "Inn", witnesses: ["a"] }, "Maeve waits.",
    { pronunciations: [{ name: "Maeve", sounds: "Mayv" }] });
  assert.equal(spokenNames("Maeve waits.", null, memory.pronunciations), "Mayv waits.");
  assert.deepEqual(memory.scenes[0].recent, ["Maeve waits."]);
});
