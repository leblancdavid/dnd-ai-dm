import assert from "node:assert/strict";
import { it } from "node:test";
import { fixSentenceSpacing } from "@dnd/shared";
import { draftNarration, legacyNarration, storyNarration } from "../src/story-narration";

it("warms a short action separately without changing what is heard or splitting dialogue", () => {
  const action = "Ada examines the dispatch record.";
  const result = "The ink has faded along one edge.";
  assert.deepEqual(draftNarration(`${action} The`),[action]);
  assert.deepEqual(storyNarration(`${action} ${result}`),[action,result]);
  assert.deepEqual(draftNarration("Ada asks, “Can you hear me?” Ben"),[]);
  assert.deepEqual(draftNarration("Ada examines the note from Dr. Vell"),[]);
});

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

it("restores sentence spacing in spoken prose without changing intentional punctuation", () => {
  const prose = "“Let’s find that roof,” she says quietly.The neighbor calls, “Wait!”Then the door opens.";
  const corrected = "“Let’s find that roof,” she says quietly. The neighbor calls, “Wait!” Then the door opens.";
  assert.deepEqual(storyNarration(prose), [corrected]);
  assert.equal(fixSentenceSpacing(corrected), corrected);
  assert.equal(fixSentenceSpacing('She steps back."Run!"The door opens.'), 'She steps back. "Run!" The door opens.');

  const literals = "Dr. Vell rolls 1d20. The beam is 2.5 feet wide.\n\nSee https://example.org/Go.Next or `door.Open()`.";
  assert.equal(fixSentenceSpacing(literals), literals);
});
