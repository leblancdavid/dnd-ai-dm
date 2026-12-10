import assert from "node:assert/strict";
import { it } from "node:test";
import { legacyNarration, storyNarration } from "../src/story-narration";

it("keeps action and dialogue while stripping formatted headings and status lines", () => {
  assert.deepEqual(storyNarration([
    "# The inn",
    "Opening scene: The door opens.",
    "**Initiative:** 17.",
    "> “Come in,” says **Mara**.",
    "Last in the story: an old quote.",
    "```",
    "HP: 8",
    "```",
  ].join("\n")), ["The door opens.", "“Come in,” says Mara."]);
});

it("does not read legacy pause and resume messages, including recap prose", () => {
  assert.deepEqual(legacyNarration("**Session 1 paused.**"), []);
  assert.deepEqual(legacyNarration("**Session 2 resumed.**\n\n**Previously · Session 1**\n\nThe party reached the inn."), []);
  assert.deepEqual(legacyNarration("Goblin attacks Mara: 14 vs AC 10 — hit."), []);
  assert.deepEqual(legacyNarration("**The world**\n\nRain falls.\n\n**Opening scene**\n\n“Are you lost?”"), [
    "Rain falls.", "“Are you lost?”",
  ]);
});
