import assert from "node:assert/strict";
import { it } from "node:test";
import { fixSentenceSpacing } from "@dnd/shared";
import { announceCheck, draftNarration, legacyNarration, openingWithParty, storyNarration } from "../src/story-narration";
import { benchmarkParty, BENCHMARK_PARTY } from "../src/combat-benchmark-party";

it("introduces the attempted inspection without granting a result or adding a second action",()=>{
  const announce=(intent:string)=>announceCheck("Ada","Perception","Make out the markings",intent);
  assert.equal(announce("Study the boot prints"),"Ada takes a closer look at the boot prints. Ada, roll for Perception.");
  assert.match(announce("I look at the harbor wall."),/closer look at the harbor wall\./);
  assert.doesNotMatch(announce("Inspect the wall and take the key"),/key/);
});

it("introduces each hero with their complete public profile and keeps replay reversible", () => {
  const opening = "**The world**\n\nAt sea.\n\n**Opening scene**\n\nA sail!\n\n**The story begins**\n\nA horn sounds.";
  const party = benchmarkParty(8, 3, BENCHMARK_PARTY);
  party[0].profile = { appearance: "A blue coat.  A silver clasp", background: "Once a sailor. Now a cook." };
  party[1].profile = { background: "She calls the ship “Home.”" };
  party[2].profile = { appearance: "A red scarf", background: "A red scarf." };
  for (const style of ["balanced", "rich"] as const) {
    const text = openingWithParty(opening, party, style);
    const spoken = storyNarration(text).join(" ");
    assert.ok(spoken.includes("A blue coat. A silver clasp. Once a sailor. Now a cook."));
    assert.ok(spoken.includes("She calls the ship “Home.”"));
    assert.equal(spoken.match(/A red scarf/g)?.length, 1);
    for (const hero of party) assert.ok(spoken.includes(hero.name));
    assert.equal(openingWithParty(text, party, style), text);
    assert.equal(openingWithParty(text, []), opening);
  }
  assert.doesNotMatch(openingWithParty(opening, party, "concise"), /blue coat|sailor/);
});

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
