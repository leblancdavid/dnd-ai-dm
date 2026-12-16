import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlanSchema, RULESET, type Character } from "@dnd/shared";
import { mockScenario } from "../src/mock-scenario";
import { compileKeyBank, keyBankDraft } from "../src/story-key-bank";
import { checkStoryUpdate, rememberScene, uncoveredActions } from "../src/story-memory";
import { preparedMove, preparedPassage, puzzleActionEvidence, puzzlePlanError, puzzleTransition, writtenClue } from "../src/story-puzzles";
import { emptyMemory } from "../src/story-state";
import { heardPuzzleFacts } from "../src/story-director";

const seed = {areaId:"inn",title:"Pump house",target:"intake",other:"vent",third:"drain",
  purpose:"fill the reservoir",result:"The water climbs to the brass rim.",
  bypass:"Use the spare tank",cost:"The last tank of clean water empties."};
const positions = ["left","middle","right"];

test("a listener can identify the key from the two actual readings and neither reading alone",()=>{
  const layouts = new Set<string>();
  for (let i=0;i<120;i++) {
    const puzzle = compileKeyBank({...seed,title:`Pump ${i}`});
    const plaque = writtenClue(puzzle,"Read the plaque.","Ada")!.finding;
    const book = writtenClue(puzzle,"Read the logbook.","Ada")!.finding;
    const [,first,second] = plaque.match(/the (\w+) key is immediately to the left of the (\w+) key/)!;
    const [,remaining,end] = book.match(/the (\w+) key is not on the (\w+) end/)!;
    const circuits = [seed.target,seed.other,seed.third];
    const possible = circuits.flatMap(x=>circuits.flatMap(y=>circuits.map(z=>[x,y,z]))).filter(row=>new Set(row).size===3);
    const left = possible.filter(row=>row.join(" ").includes(`${first} ${second}`));
    const right = possible.filter(row=>row[positions.indexOf(end)]!==remaining);
    for (const choices of [left,right]) assert.ok(new Set(choices.map(row=>row.indexOf(seed.target))).size>1);
    const solutions = left.filter(row=>right.includes(row));
    assert.equal(solutions.length,1);
    layouts.add(solutions[0].join(" "));
    assert.deepEqual(puzzle.mechanics.steps,[`Press the ${positions[solutions[0].indexOf(seed.target)]} key`]);
    assert.equal(puzzlePlanError(puzzle),null);
  }
  assert.equal(layouts.size,6);
  assert.ok(!keyBankDraft.safeParse({...seed,other:seed.target}).success);
});

test("reversible tests, near miss, paid bypass and final press use the normal saved move protocol",()=>{
  const brief = {length:"one-off",oneOffHours:1,partyRange:{min:2,max:2}} as const;
  const draft = mockScenario(brief).blueprint;
  const puzzle = compileKeyBank(seed);
  draft.preparation.puzzles[0] = puzzle;
  const plan = CampaignPlanSchema.parse({...draft,...brief,ruleset:RULESET});
  const view = {location:"Inn",areaId:"inn",witnesses:["a"]};
  const party = [{name:"Ada",hp:10,playerId:"a"}] as Character[];
  let memory = emptyMemory();
  const read = "Read the brass plaque and the logbook aloud.";
  const pair = writtenClue(puzzle,read,"Ada")!;
  const notes = {puzzle:{index:0,kind:"clue" as const,quote:pair.finding},outcomes:[{action:0,status:"resolved" as const,quote:pair.quote}]};
  assert.equal(checkStoryUpdate(notes,pair.quote,plan,memory,view,[],party,[read],["a"]),null);
  memory = rememberScene(memory,view,pair.quote,notes,[],plan);
  const history = [{role:"assistant" as const,narration:[pair.quote]}];
  assert.equal(heardPuzzleFacts(plan,0,memory,view,history).length,2);
  assert.deepEqual(heardPuzzleFacts(plan,0,memory,{...view,witnesses:["a","b"]},history),[]);
  assert.equal(writtenClue(puzzle,"Read the plaque and logbook then press the left key.","Ada"),undefined);
  const move = (s:string)=>preparedMove(plan,"inn",s,new Set(),memory.mechanisms);
  const answer = puzzle.mechanics.steps![0];
  const position = answer.split(" ")[2];
  assert.equal(move(`Fully press the ${position} spring key.`)?.kind,"solved");
  for (const request of ["Lightly select the left spring key to inspect its response.","Press the left spring key lightly.","Lightly test the left key."]) {
    assert.deepEqual(move(request),move("Test the left key"),request);
  }
  assert.equal(move("Lightly select the left spring key then press it."),undefined);
  const missing = structuredClone(puzzle);
  missing.mechanics.moves = missing.mechanics.moves!.filter(m=>!m.action.startsWith("Press") || m.effect==="advance");
  assert.match(puzzlePlanError(missing)!,/executable full press/);
  const alternative = {index:0,kind:"solved" as const,quote:seed.result,
    alternative:`Ada engages the circuit by pressing the ${position} pin directly.`};
  assert.equal(puzzleTransition(puzzle,0,alternative,[puzzle.mechanics.alternative]),null);
  assert.ok(puzzleTransition(puzzle,0,alternative,[`Press the drain key while examining the ${position} pin`]));
  assert.equal(move(seed.bypass),undefined);
  assert.equal(move(`${seed.bypass} and accept ${seed.cost}`)?.kind,"bypassed");
  for (const request of [`${answer} if safe`,`${answer} and press another key`,`Do not ${answer}`]) assert.equal(move(request),undefined);
  for (const m of [...puzzle.mechanics.moves!.filter(m=>m.effect==="test"),puzzle.mechanics.moves!.find(m=>m.effect==="advance")!]) {
    const event = move(m.action)!;
    const quote = preparedPassage(puzzle,event,"Ada") ?? `Ada ${m.attempt} ${event.quote}`;
    const update = {puzzle:event,outcomes:[{action:0,status:"resolved" as const,quote}]};
    assert.equal(checkStoryUpdate(update,quote,plan,memory,view,[],party,[m.action],["a"]),null,m.action);
    assert.deepEqual(uncoveredActions([{text:m.action,playerId:"a"}],party,quote,update),[]);
    assert.ok(!puzzleActionEvidence(puzzle,event,"Ada","Ada presses the other key."));
    const previous = memory;
    memory = JSON.parse(JSON.stringify(rememberScene(memory,view,quote,update,[],plan)));
    assert.equal(memory.mechanisms![0].outcome,m.action===answer ? "solved" : undefined);
    if (m.effect==="test" && m.action.startsWith("Press")) {
      assert.equal(move(answer),undefined);
      assert.equal(move("Test the left key"),undefined);
      assert.ok(puzzleTransition(puzzle,0,alternative,[puzzle.mechanics.alternative],memory.mechanisms![0].setting));
      assert.equal(move(seed.bypass),undefined);
      assert.equal(move(`${seed.bypass} and accept ${seed.cost}`)?.kind,"bypassed");
      memory = previous;
    }
  }
});
