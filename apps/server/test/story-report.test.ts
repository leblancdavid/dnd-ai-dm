import assert from "node:assert/strict";
import test from "node:test";
import { storyReport } from "../src/story-report";

function adventure(durations:number[],unresolved:number) {
  return [
    ...durations.map((durationMs,i)=>({beat:`turn ${i}`,live:true,durationMs,validatedMs:durationMs,requests:1})),
    {review:{narration:5,coherence:5,npcConsistency:4,pacing:4,fairness:5,clarity:4,continuity:5,agency:5,spokenSolvability:5,payoff:5,intent:5}},
    {seat:"a",index:0,assessment:{clarity:5,solvability:4}},
    {playable:{index:0,tested:true,solved:true}},
    {turns:durations.length,playerDecisions:durations.length,partySize:1,scenario:"Daybreak",combatSeed:42,
      composition:"mixed",profile:"curious",termination:"completed",reachedEnding:true,withinBudget:true,counts:{},
      performance:{routineActions:durations.length,unresolvedRoutine:unresolved,openActions:unresolved}},
  ].map(row=>JSON.stringify(row)).join("\n");
}

test("release report weights by turn and refuses duplicated runs or missing seats",()=>{
  const sample = adventure([100,200,300],0);
  const {metrics,checks} = storyReport([sample,adventure([9000],1)]);
  assert.equal(metrics.medianMs,250);
  assert.equal(metrics.p95Ms,9000);
  assert.equal(metrics.unresolvedRoutine,.25);
  assert.equal(checks.puzzles,true);
  assert.equal(checks.conclusions,false);
  assert.equal(metrics.unfinishedEndings,1);
  assert.equal(storyReport([sample]).checks.quality,true);
  assert.equal(storyReport([sample.replace('"payoff":5','"payoff":2')]).checks.quality,false);
  assert.equal(storyReport([sample.replace('"fairness":5','"fairness":2')]).checks.puzzles,false);
  assert.equal(storyReport([sample.replace('"continuity":5','"continuity":1')]).checks.quality,false);
  const extraTrial = '{"playable":{"index":1,"tested":true,"solved":true}}\n';
  assert.equal(storyReport([extraTrial+sample]).checks.puzzles,false);
  assert.equal(storyReport(Array(100).fill(sample)).checks.coverage,false);
  assert.equal(storyReport([sample.replace('"partySize":1','"partySize":2')]).checks.puzzles,false);
  assert.equal(storyReport([sample+'\n{"matrixRun":{}}\n{"matrixRun":{"status":1}}']).metrics.incomplete,1);
});
