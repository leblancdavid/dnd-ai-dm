import assert from "node:assert/strict";
import { it } from "node:test";
import { fixSentenceSpacing, storyNarrationParts } from "@dnd/shared";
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

it("gives a short opening a playable continuation while preserving paragraph citations", () => {
  const action = "Ada examines the old wooden door.";
  const finding = "The keyhole is full of fresh white wax.";
  const rest = "A trail of tiny footprints runs along the threshold and disappears under a loose floorboard.";
  for (const separator of [" ", "\n\n"]) {
    const text = `${action}${separator}${finding} ${rest}`;
    const parts = storyNarrationParts(text);
    assert.deepEqual(parts.map(p => p.text), [action, finding, rest]);
    assert.deepEqual(parts.map(p => p.paragraph), separator === " " ? [0, 0, 0] : [0, 1, 1]);
    assert.deepEqual(draftNarration(text.slice(0, -10)), [action, finding]);
  }
  const dialogue = "The note from the office of Dr. Vell says, “Stay here. I will return before dawn.”";
  assert.deepEqual(storyNarration(`${action} ${dialogue}`), [action, dialogue]);
});

it("starts a medium continuation during a short action and keeps the draft boundary", () => {
  const action = "Mira checks the airlock.";
  const phrase = "The pressure gauge needle trembles slowly";
  const text = `${action} ${phrase} between the red markers on the outer hatch of the station.`;
  assert.deepEqual(storyNarration(text), [action, phrase, "between the red markers on the outer hatch of the station."]);
  assert.deepEqual(draftNarration(text.slice(0, -8)), [action, phrase]);
});

it("paces a long sentence after two short clips without cutting quoted speech", () => {
  const lead = "Ada examines the dispatch record.\n\nThe ink is still wet here.";
  const sentence = "A line of muddy footprints crosses the floor and disappears beneath the great brass counter where a pair of worn leather boots stands beside a stack of unopened letters addressed to the captain of the watch.";
  const parts = storyNarrationParts(`${lead}\n\n${sentence}`);
  assert.equal(parts[2].text, "A line of muddy footprints crosses the floor");
  assert.equal(parts.slice(2).map(p => p.text).join(" "), sentence);
  assert.ok(parts.slice(2).every(p => p.paragraph === 2));
  assert.deepEqual(draftNarration(`${lead}\n\n${sentence.slice(0, 115)}`), parts.slice(0, 3).map(p => p.text));
  assert.equal(storyNarration(`${lead}\n\n“${sentence}”`)[2], `“${sentence}”`);
});

it("keeps a short runway after the fifth clip from forcing a full-length render", () => {
  const lead = ["The engine stops.", "A light blinks.", "Silence.", "A hatch opens.", "Cold air pours in."];
  const sentence = "The emergency beacon flashes twice before the crew can reach the outer airlock and close the heavy door behind them.";
  const parts = storyNarrationParts([...lead, sentence].join("\n\n"));
  assert.equal(parts[5].text, "The emergency beacon flashes twice");
  assert.equal(parts.slice(5).map(p => p.text).join(" "), sentence);
  assert.ok(parts.slice(5).every(p => p.paragraph === 5));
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
