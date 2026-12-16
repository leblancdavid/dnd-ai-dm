import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CampaignPlanSchema, CampaignPlaySchema, RULESET, type CampaignPlay } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { emptyMemory, trackActions } from "../src/story-state";
import { rememberScene } from "../src/story-memory";
import { turnBrief } from "../src/turn-brief";

test("300 turns: persisted changes, split discoveries and an interrupted promise survive repeated visits", async t => {
  process.env.DB_PATH = join(tmpdir(), `story-endurance-${randomUUID()}.db`);
  const db = await import("../src/db");
  const id = randomUUID(), now = new Date().toISOString();
  db.insertCampaign({ id, name: "Endurance", summary: "", joinCode: "LONG", setting: "", tone: "", premise: "",
    createdAt: now, updatedAt: now }, null);
  const brief = { length: "one-off", oneOffHours: 1, partyRange: { min: 2, max: 2 } } as const;
  const plan = CampaignPlanSchema.parse({ ...mockScenario(brief).blueprint, ...brief, ruleset: RULESET });
  let play: CampaignPlay = { plan, session: { number: 1, status: "active", decision: null },
    progress: { currentAreaId: "inn", visitedAreaIds: ["inn","marsh"], travelledPaths: [], quests: [],
      revision: 0, elapsedMinutes: 0, exploration: [] }, narrative: emptyMemory() };
  const elapsed: number[] = [];
  const sizes: number[] = [];
  const packet = (witnesses: string[]) => turnBrief(plan, { currentAreaId: "inn", quests: [], revision: 0,
    areas: [], paths: [], elapsedMinutes: 0, exploration: [] }, { location: "Drowned Lantern", playerIds: witnesses },
    play.narrative, [], false, [{ playerId: "a", text: "Inspect the compass" }]);
  for (let i = 0; i < 300; i++) {
    const area = plan.areas[i % 2];
    const view = { areaId: area.id, location: area.name, witnesses: i % 7 ? ["a","b"] : ["a"] };
    const quote = i ? `Marker ${i} is above the water.` : "A hidden compass points east.";
    const memory = play.narrative = rememberScene(play.narrative, view, quote, {
      world: [{ subject: i ? `Marker ${i}` : "Compass", quote }], fact: quote });
    trackActions(memory, view.location, { party: false, actions: [{ actionId: `a-${i}`, playerId: "a",
      text: i ? `Read marker ${i}` : "Return the compass" }], results: [] },
      i ? [{ action: 0, status: "resolved", quote }] : undefined, undefined, !i, false, view.witnesses);
    Object.assign(play.progress!, { currentAreaId: area.id, elapsedMinutes: i, revision: i });
    const start = performance.now();
    db.saveCampaignPlay(id, play);
    elapsed.push(performance.now() - start);
    if (i % 25 === 24) play = CampaignPlaySchema.parse(db.getCampaignPlay(id));
    sizes.push(packet(["a","b"]).length);
  }
  assert.equal(play.narrative?.actions?.length, 300);
  assert.equal(play.narrative?.actions?.find(a => a.actionId === "a-0")?.status, "interrupted");
  assert.match(packet(["a"]), /hidden compass points east/);
  assert.doesNotMatch(packet(["b"]), /hidden compass points east|Return the compass/);
  assert.doesNotMatch(packet(["a","b"]), /hidden compass points east|Return the compass/);
  assert.ok(sizes.at(-1)! < sizes[50] + 1500);
  t.diagnostic(JSON.stringify({ saveP95Ms: elapsed.sort((a,b) => a-b)[284], maxBriefChars: Math.max(...sizes),
    savedBytes: Buffer.byteLength(JSON.stringify(play)) }));
});
