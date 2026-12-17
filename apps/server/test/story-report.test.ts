import assert from "node:assert/strict";
import test from "node:test";
import { storyReport } from "../src/story-report";

function adventure(durations:number[],unresolved:number) {
  return [
    ...durations.map((durationMs,i)=>({beat:`turn ${i}`,live:true,durationMs,validatedMs:durationMs,requests:1,
      outcomes:[{action:0,status:"resolved"}]})),
    {review:{narration:5,coherence:5,npcConsistency:4,pacing:4,fairness:5,clarity:4,continuity:5,agency:5,spokenSolvability:5,payoff:5,intent:5}},
    {seat:"a",index:0,beforeCommit:true,assessment:{clarity:5,solvability:4}},
    {playable:{index:0,tested:true,solved:true,hinted:false,informed:true}},
    {turns:durations.length,playerDecisions:durations.length,partySize:1,scenario:"Daybreak",combatSeed:42,
      composition:"mixed",profile:"curious",termination:"completed",battleWon:true,reachedEnding:true,withinBudget:true,counts:{},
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
  const guess=storyReport([sample.replace('"informed":true','"informed":false')]);
  assert.equal(guess.metrics.unaidedSolveRate,0);
  assert.equal(guess.checks.puzzles,false);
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

test("a complete matrix passes but inflated fulfillment and malformed evidence cannot certify it",()=>{
  const logs=Array.from({length:100},(_,i)=>{
    const rows=adventure([2400],0).split("\n").map(s=>JSON.parse(s));
    const run=rows[4];
    Object.assign(rows[1].review,{criticalContinuityErrors:[],unpaidPromises:[]});
    Object.assign(run,{planHash:i.toString(16).padStart(64,"0"),combatSeed:i,scenario:`Adventure ${i}`,
      partySize:1+i%2,profile:i%2 ? "curious" : "impatient",composition:i%2 ? "mixed" : "casters"});
    Object.assign(run.performance,{submissions:1,refused:0,fulfillmentRate:1,outcomesByStatus:{resolved:1}});
    if (run.partySize===2) rows.splice(3,0,{...rows[2],seat:"b"});
    rows.push({matrixRun:{status:0,dirty:false,revision:"a".repeat(40),planHash:run.planHash,
      seed:i,partySize:run.partySize,profile:run.profile,composition:run.composition}});
    return rows.map(row=>JSON.stringify(row)).join("\n");
  });
  assert.equal(storyReport(logs).simulationPassed,true);
  for (const [from,to] of [['"resolved":1','"deferred":1'],['"status":"resolved"','"status":"blocked"'],
      ['"action":0','"action":2'],['"tested":true','"tested":"false"'],
      ['"battleWon":true','"battleWon":false'],['"status":0','"status":1']]) {
    assert.equal(storyReport([logs[0].replace(from,to),...logs.slice(1)]).simulationPassed,false,to);
  }
});

test("replays cannot certify mixed builds, all defeats or hinted-only attempts",()=>{
  const logs=Array.from({length:100},(_,i)=>{
    const rows=adventure([250],0).split("\n").map(s=>JSON.parse(s));
    Object.assign(rows[1].review,{criticalContinuityErrors:[],unpaidPromises:[]});
    rows[2].beforeCommit=false;
    rows[3].playable.hinted=true;
    Object.assign(rows[4],{planHash:`plan${i%2}`,combatSeed:i,termination:"defeat"});
    Object.assign(rows[4].performance,{submissions:1,refused:1,fulfillmentRate:0});
    rows.push({matrixRun:{status:1,dirty:true,revision:`build${i%2}`}});
    return rows.map(row=>JSON.stringify(row)).join("\n");
  });
  const {metrics,checks}=storyReport(logs);
  assert.equal(metrics.distinctPlans,2);
  assert.equal(metrics.badSources,100);
  assert.equal(metrics.revisions,2);
  assert.equal(metrics.missingSnapshots,100);
  assert.ok(!checks.routine && !checks.coverage && !checks.conclusions && !checks.puzzles);
});
