import assert from "node:assert/strict";
import test from "node:test";
import { narratorSamples, narratorPresets, isNarratorVoice } from "@dnd/shared";
import { performancePlan } from "../src/narrator";

test("delivery follows phrasing and the chosen voice, independent of a speaker's initial", () => {
  for (const p of narratorPresets) assert.ok(isNarratorVoice(p.voice));
  const plan = (text: string) => performancePlan(text, "bm_fable");
  const [lead, line] = plan(narratorSamples.Dialogue);
  assert.ok(lead.pauseMs > 200);
  assert.equal(line.text, "“You came back. Did anyone follow you?”");
  assert.ok(line.speed < plan(narratorSamples.Combat)[0].speed);
  assert.deepEqual(plan('Ada asks, "Is anyone there?"')[1], plan('Bryn asks, "Is anyone there?"')[1]);
  assert.equal(plan('She says, "No."').length, 1);
  assert.equal(plan('He asks, “Stay with me?” Then he leaves.').length, 1);
  assert.ok(plan("Wait…")[0].pauseMs > plan("Wait.")[0].pauseMs);
});

test("spoken game notation preserves word boundaries and ending punctuation", () => {
  assert.equal(performancePlan("Roll 2d6 for HP. Move 10 ft. west, then 1 ft.", "bf_emma")[0].text,
    "Roll 2 dee 6 for H P. Move 10 feet west, then 1 foot.");
  assert.equal(performancePlan("ACORN and D20th.", "bf_emma")[0].text, "ACORN and D20th.");
});
