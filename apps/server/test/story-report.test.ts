import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import { storyReport } from "../src/story-report";
import {compareScheduled,scheduledResults} from "../src/story-comparison";
import {auditCounts} from "../src/story-intent-audit";
import { journalHash } from "../src/story-restart";
import { encounterLayout, missionBrief } from "@dnd/rules-engine";

test("a fair failure can be correct; ambiguous and missing independent judgments remain unknown",()=>{
  const expected=[{ref:"0:0",suggestion:true},{ref:"1:0",suggestion:false}];
  const failed={ref:"0:0",disposition:"correct",routine:false,executable:"yes",reason:"The recorded roll failed."};
  const lost={...failed,ref:"1:0",routine:true,disposition:"incorrect",reason:"An accessible document was ignored."};
  const counts=auditCounts(expected,{judgments:[failed,lost]});
  assert.equal(counts.correct,1);
  assert.equal(counts.correctAndValid,1);
  const rejected=auditCounts([{...expected[0],invalid:true}],{judgments:[failed]});
  assert.equal(rejected.correct,1);
  assert.equal(rejected.correctAndValid,0);
  assert.equal(rejected.executable,1);
  assert.equal(counts.incorrectRoutine,1);
  assert.equal(counts.executable,1);
  for(const judgments of [[failed],[failed,failed],[lost,failed],[]]) {
    const missing=auditCounts(expected,{judgments});
    assert.equal(missing.unclear,2);
    assert.equal(missing.unknownSuggestions,1);
  }
});

test("paired comparisons keep unstarted and failed children and reject changed settings",()=>{
  const trial={runId:randomUUID(),planHash:"a".repeat(64),profile:"curious",composition:"mixed",
    seed:"42",partySize:2,level:3,hours:1,difficulty:"standard",inputMode:"mixed",decisionLimit:100,
    mode:"chatgpt",model:"fixture",flags:["--grade"]};
  const failed=JSON.stringify({matrixRun:{...trial,status:1,dirty:false,revision:"b".repeat(40)}});
  const baseline=scheduledResults([trial],failed);
  const other={...trial,runId:randomUUID()};
  const paired=compareScheduled(baseline,scheduledResults([other],""));
  assert.equal(paired.scheduled,1);
  assert.equal(paired.verified.unknown,1);
  assert.deepEqual(paired.pairs[0].left?.reasons,["missing-summary"]);
  const outage=scheduledResults([trial],JSON.stringify({matrixRun:{...trial,status:76,dirty:false,revision:"b".repeat(40)}}));
  assert.deepEqual(outage.rows[0].diagnosis?.reasons,["missing-summary","provider-interruption"]);
  assert.equal(outage.rows[0].diagnosis?.gameVerified,false);
  const quota=scheduledResults([trial],JSON.stringify({matrixRun:{...trial,status:77,dirty:false,revision:"b".repeat(40)}}));
  assert.deepEqual(quota.rows[0].diagnosis?.reasons,["missing-summary","provider-quota"]);
  assert.throws(()=>compareScheduled(baseline,baseline),/Unmatched/);
  assert.throws(()=>compareScheduled(baseline,scheduledResults([{...other,seed:"53"}],"")),/Unmatched/);
  assert.throws(()=>compareScheduled(baseline,scheduledResults([{...other,evaluationVersion:4}],"")),/Unmatched/);
  assert.throws(()=>scheduledResults([{...trial,inputMode:"custom"}],failed),/mismatched/);
  assert.throws(()=>scheduledResults([trial],JSON.stringify({runId:trial.runId,planHash:trial.planHash,
    start:{profile:"disruptive"}})+"\n"+failed),/settings/);
  assert.throws(()=>scheduledResults([{...trial,goal:"abandoned"}],failed),/mismatched/);
  assert.throws(()=>scheduledResults([{...trial,scenarioHash:"c".repeat(64)}],failed),/mismatched/);
});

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

test("table diagnostics separate low scores from missing judgments and keep the original average",()=>{
  const good=adventure([100],0);
  const weak=good.replace('"narration":5','"narration":4').replace('"partySize":1','"partySize":8,"level":3');
  const {metrics}=storyReport([good,weak]);
  const [first,second]=metrics.diagnostics;
  assert.equal(metrics.narration,4.5);
  assert.deepEqual(first.belowTarget,[]);
  assert.equal(second.level,3);
  assert.equal(second.partySize,8);
  assert.deepEqual(second.belowTarget,["narration"]);
  assert.deepEqual(second.unscored,["participation","engagement","uncertainty"]);
  assert.equal(second.independent?.correctAndValid,0);
});

test("a second grader measures disagreement without changing the original rating",()=>{
  const rows=adventure([100],0).split("\n");
  const repeatReview={...JSON.parse(rows[1]).review,narration:2};
  rows.splice(2,0,JSON.stringify({repeatReview}));
  const {metrics}=storyReport([rows.join("\n")]);
  assert.equal(metrics.narration,5);
  assert.equal(metrics.calibration[0].differences.narration,-3);
  assert.equal(metrics.calibration[0].severeDisagreement,true);
});

test("combat participation distinguishes lost actions from misses and unmeasured old logs",()=>{
  const run=JSON.parse(adventure([100],0).split("\n").at(-1)!);
  const session=(flags:(boolean|undefined)[])=>[
    {difficulty:"standard",battle:"victory",rating:"pressured",rounds:flags.length,
      turns:flags.map((canAct,i)=>({hero:"Ada",round:i+1,changes:[],canAct}))},
    {...run,difficulty:"standard"},
  ].map(row=>JSON.stringify(row)).join("\n");
  const [summary]=storyReport([session([true,false,true]),session([undefined]),session([false,undefined])]).metrics.byDifficulty;
  assert.equal(summary.ratedFights,3);
  assert.equal(summary.observedHeroTurns,3);
  assert.equal(summary.unableToAct,1);
  assert.equal(summary.unableToActShare,1/3);
});

test("only victories with a recorded rescue count toward the three mission grades",()=>{
  const run=JSON.parse(adventure([100],0).split("\n").at(-1)!);
  const rows=["saved","partial","lost",undefined,"saved"].map((result,i)=>({
    difficulty:"standard",battle:i===4?"defeat":"victory",rating:"pressured",rounds:4,objective:{result}}));
  const report=storyReport([[...rows,{...run,difficulty:"standard"}].map(r=>JSON.stringify(r)).join("\n")]);
  assert.deepEqual(report.metrics.byDifficulty[0].missionWins,{saved:1,partial:1,lost:1});
});

test("difficulty targets separate adventure outcomes from close battle wins",()=>{
  const session=(difficulty:string,termination:string,rating:string,battle:string)=>{
    const run=JSON.parse(adventure([100],0).split("\n").at(-1)!);
    return [JSON.stringify({difficulty,battle,rating,rounds:3}),
      JSON.stringify({...run,difficulty,termination,reachedEnding:termination!=="checkpoint-rejected"})].join("\n");
  };
  const {metrics}=storyReport([
    session("story","completed","easy","victory"),
    session("standard","completed","close","victory"),
    session("standard","completed","pressured","victory"),
    session("standard","completed","deadly","victory"),
    session("standard","defeat","deadly","defeat"),
    session("standard","checkpoint-rejected","deadly","defeat"),
    session("challenging","defeat","deadly","defeat"),
  ]);
  const [,standard,challenging]=metrics.byDifficulty;
  assert.deepEqual(metrics.byDifficulty.map(g=>g.victoryTarget),[[.95,1],[.8,.9],[.65,.8]]);
  assert.equal(standard.victoryShareOfDecided,.75);
  assert.equal(standard.otherOrIncomplete,1);
  assert.equal(standard.closeShareOfWins,1/3);
  assert.equal(standard.winsWithDeaths,1);
  assert.equal(challenging.closeShareOfWins,null);
});

test("one poor session remains visible even with a passing average and a short run",()=>{
  const good=adventure([100,200,300],0);
  const bad=adventure([9000],0).replace('"narration":5','"narration":1');
  const report=storyReport([...Array(9).fill(good),bad]);
  const c=report.metrics.consistency;
  assert.equal(report.checks.quality,true);
  assert.equal(report.checks.consistency,true);
  assert.equal(storyReport([bad,bad,...Array(8).fill(good)]).checks.consistency,false);
  assert.equal(c.quality.narration.mean,4.6);
  assert.equal(c.quality.narration.median,5);
  assert.equal(c.quality.narration.variance.withinPlanSD,null);
  const repeated=[good,bad,good,good].map((log,i)=>log.replace('"scenario":',`"planHash":"${i<2?"a":"b"}","scenario":`));
  const variation=storyReport(repeated).metrics.consistency.quality.narration.variance;
  assert.equal(variation.betweenPlanSD,1);
  assert.equal(variation.withinPlanSD,Math.SQRT2);
  assert.ok(Math.abs(c.quality.narration.populationSD!-1.2)<1e-9);
  assert.equal(c.quality.narration.p10,1);
  assert.equal(c.quality.narration.metRate,.9);
  assert.equal(c.medianMs.max,9000);
  assert.equal(c.severe[0].attempt,10);
  assert.deepEqual(c.severe[0].scores,{narration:1});
  assert.equal(c.suggestionFulfillment.metRate,null);
  assert.equal(c.allTargetsRate,0); // legacy reviews omit engagement
  const short=storyReport([good,'{"matrixRun":{"runId":"lost","status":1}}']);
  assert.equal(short.metrics.consistency.quality.narration.p10,null);
  assert.equal(short.metrics.consistency.quality.narration.missing,1);
  assert.equal(short.checks.consistency,false);
});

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

test("invalid, incomplete and truncated runs stay in the action denominator without credit for rejected drafts",()=>{
  const turn={beat:"joint",live:true,durationMs:8000,requests:2,validatedMs:8000,
    submissions:[{seat:"a",choiceSource:"suggestion"},{seat:"b",choiceSource:"custom"}],outcomes:[{action:0,status:"resolved"},{action:1,status:"blocked"}]};
  const failed=JSON.parse(adventure([8000],0).split("\n").at(-1)!);
  Object.assign(failed,{termination:"invalid-turn",reachedEnding:false});
  Object.assign(failed.performance,{submissions:2,fulfillmentRate:1,refused:0,outcomesByStatus:{resolved:2}});
  const logs=[
    [{...turn,validatedMs:null},failed],
    [turn,{...turn,outcomes:[{action:1,status:"success"}]},
      {...turn,outcomes:[turn.outcomes[0],turn.outcomes[0]]},
      {...turn,submissions:[{seat:"a"}],requests:0,validatedMs:10,durationMs:10,outcomes:[turn.outcomes[0]]}],
  ].map(rows=>rows.map(r=>JSON.stringify(r)).join("\n"));
  const {metrics,simulationPassed}=storyReport(logs);
  assert.equal(metrics.submissions,9);
  assert.deepEqual(metrics.byChoiceSource.suggestion,{submissions:4,fulfilled:1,rejected:1,refused:0});
  assert.deepEqual(metrics.byChoiceSource.custom,{submissions:4,fulfilled:1,rejected:1,refused:1});
  assert.equal(metrics.byChoiceSource.unknown.submissions,1);
  assert.equal(metrics.adventures,2);
  assert.equal(metrics.missingSummaries,1);
  assert.equal(metrics.fulfilled,3);
  assert.equal(metrics.fulfillment,3/9);
  assert.equal(metrics.refusal,1/9);
  assert.equal(metrics.rejected,2);
  assert.equal(metrics.omitted,3);
  assert.equal(metrics.invalidSimultaneous,1);
  assert.equal(metrics.simultaneous,4);
  assert.equal(metrics.local.medianMs,10);
  assert.equal(metrics.provider.medianMs,8000);
  const tail=storyReport([logs[1]+'\n{"beat":"truncated']);
  assert.equal(tail.metrics.submissions,7);
  assert.equal(tail.checks.coverage,false);
  assert.throws(()=>storyReport(['{"bad":\n'+logs[1]]),SyntaxError);
  assert.ok(metrics.missingActions && metrics.incomplete);
  assert.equal(simulationPassed,false);
});

test("a complete matrix passes but inflated fulfillment and malformed evidence cannot certify it",()=>{
  const logs=Array.from({length:100},(_,i)=>{
    const rows=adventure([2400],0).split("\n").map(s=>JSON.parse(s));
    const run=rows[4];
    const hours=i%4+1,level=i%3+2;
    Object.assign(rows[1].review,{criticalContinuityErrors:[],unpaidPromises:[],spoilers:[],unsupportedFacts:[],participation:4,engagement:5,uncertainty:4});
    Object.assign(run,{targetMinutes:hours*60,level});
    run.performance.elapsedSessionMs=4000;
    Object.assign(run,{planHash:i.toString(16).padStart(64,"0"),combatSeed:i,scenario:`Adventure ${i}`,
      partySize:1+i%2,profile:i%2 ? "curious" : "impatient",composition:i%2 ? "mixed" : "casters"});
    Object.assign(run.performance,{submissions:1,refused:0,fulfillmentRate:1,outcomesByStatus:{resolved:1}});
    if (run.partySize===2) rows.splice(3,0,{...rows[2],seat:"b"});
    const runId=randomUUID();
    const seats=["a","b"].slice(0,run.partySize);
    const heard=["Two distinct sounds identify the correct control."];
    for (const row of rows) if (row.seat) row.heard=heard;
    Object.assign(rows.at(-2).playable,{heard,log:[
      {command:"Test left",response:"A click.",kind:"test",locked:false,committed:false},
      {command:"Press right",response:"The gate opens.",kind:"solved",committed:true,evidence:"Left clicked once; we need two sounds."}]});
    rows[0].text=rows[0].outcomes[0].quote="Ada opens the gate.";
    rows[0].submissions=[{id:"1",seat:"a",text:"Open the gate",planned:false}];
    Object.assign(rows[0],{startedMs:500,finishedMs:2900,requestTimes:[510],checks:[]});
    rows.splice(1,0,{speech:{content:rows[0].text,addressed:{}}},{ending:"completed",quest:"completed",text:"The families return.",reachedEnding:true,
      finale:{route:0,proof:{actionId:"1",playerId:"a",quote:rows[0].text}},
      checkpoint:{stage:"resolved",route:0,evidence:rows[0].text}},
      {speech:{content:"The families return.",addressed:{}}},{sessionEndMs:4000,openIds:[]});
    Object.assign(run,{turns:2,playerDecisions:3});
    Object.assign(run.performance,{submissions:2,outcomesByStatus:{resolved:2}});
    rows.unshift({start:{hours,level,scenario:run.scenario,seats,heroes:seats,revision:"a".repeat(40),profile:run.profile,composition:run.composition,combatSeed:i}},
      {speech:{content:heard[0],addressed:{}}},
      {turn:0,seatId:"a",player:{action:"Press right",kind:"act"}},
      {freeze:{index:0,heard,hinted:false,seats:seats.map(seat=>({seat,heard}))}},
      {beat:"puzzle",live:true,durationMs:100,validatedMs:100,requests:0,committed:0,
        startedMs:0,finishedMs:100,requestTimes:[],checks:[],
        submissions:[{id:"0",seat:"a",text:"Press right",planned:false}],text:"Ada presses right.",
        outcomes:[{action:0,status:"resolved",quote:"Ada presses right."}]},
      {speech:{content:"Ada presses right.",addressed:{}}},
      {turn:1,seatId:"a",player:{action:"Confront the guard",kind:"fight"}},
      {battle:"victory",seatId:"a",fight:"Confront the guard",rounds:2,combatSeed:i,contributions:seats.map(hero=>({hero,turns:1,hp:10})),
        turns:seats.map(hero=>({hero,round:1,changes:[]})),exchanges:["During a’s turn, Guard falls."],
        transitions:[{actor:"a",target:"Guard",before:2,after:0,reaction:false}]},
      {speech:{content:"During a’s turn, Guard falls.",addressed:{}}},
      {turn:2,seatId:"a",player:{action:"Open the gate",kind:"act"}});
    if (i===1) {
      const saving=randomUUID();
      rows.splice(2,0,{turn:0,seatId:"b",player:{kind:"act",action:"Listen quietly"}},
        {beat:"listen",live:true,durationMs:20,validatedMs:20,requests:0,startedMs:0,finishedMs:20,
          requestTimes:[],checks:[],submissions:[{id:"listen",seat:"b",text:"Listen quietly",planned:false}],
          text:"Ben hears rain.",outcomes:[{action:0,status:"resolved",quote:"Ben hears rain."}]},
        {speech:{content:"Ben hears rain.",addressed:{}}},
        {saving,stateHash:"b".repeat(64)},{restored:saving,stateHash:"b".repeat(64),reconnected:seats,messages:2,
          receipts:seats.map(seat=>({seat,digest:journalHash([...heard,"Ben hears rain."])}))});
      const freeze=rows.find(r=>r.freeze).freeze;
      freeze.heard=[...heard,"Ben hears rain."];
      rows.find(r=>r.playable).playable.heard=freeze.heard;
      for (const listener of freeze.seats) {
        listener.heard=freeze.heard;
        rows.find(r=>r.seat===listener.seat).heard=freeze.heard;
      }
      rows.splice(rows.findIndex(r=>r.beat==="turn 0"),0,{seatId:"b",turn:4,player:{action:"Wait",kind:"act"}});
      let next=0;
      for (const row of rows) if (row.player) row.turn=next++;
      const finale=rows.find(r=>r.beat==="turn 0");
      finale.submissions.push({id:"2",seat:"b",text:"Wait",planned:false});
      finale.outcomes.push({action:1,status:"resolved",quote:"Ben waits."});
      finale.text+=" Ben waits.";
      rows.find(r=>r.speech?.content==="Ada opens the gate.").speech.content=finale.text;
      rows.find(r=>r.beat==="puzzle").startedMs=20;
      rows.find(r=>r.beat==="puzzle").finishedMs=120;
      Object.assign(run,{turns:3,playerDecisions:5});
      Object.assign(run.performance,{routineActions:2,submissions:4,outcomesByStatus:{resolved:4}});
    }
    if (i===0) {
      rows[0].start.encounters=[3,1];
      const earlier=structuredClone(rows.slice(6,9));
      earlier[1].encounterIndex=3;
      rows[7].encounterIndex=1;
      rows[6].turn++;
      rows[9].turn++;
      rows.splice(6,0,...earlier);
      run.playerDecisions++;
    }
    rows.forEach((row,ordinal)=>Object.assign(row,{runId,planHash:run.planHash,ordinal}));
    rows.push({matrixRun:{hours,level,runId,status:0,dirty:false,revision:"a".repeat(40),planHash:run.planHash,
      seed:i,partySize:run.partySize,profile:run.profile,composition:run.composition}});
    return rows.map(row=>JSON.stringify(row)).join("\n");
  });
  assert.equal(storyReport(logs).simulationPassed,true);
  const rescue=logs[2].split("\n").map(line=>JSON.parse(line));
  const index=rescue.findIndex(r=>r.battle);
  const battle=rescue[index];
  const layout=encounterLayout("close-quarters");
  rescue[0].start.missionGoal="Save the boat";
  layout.tasks=[{id:"pump",zoneId:layout.partyStart,kind:"use-object",name:"Work the pump"}];
  layout.mission={goal:"Save the boat",byRound:1,taskIds:["pump"]};
  battle.missionStart=layout;
  battle.rescues=[{actor:"a",round:1,taskId:"pump",at:0}];
  battle.objective={subject:"Save the boat",quote:"Save the boat: fully protected.",result:"saved",byRound:1,done:1,total:1};
  for(const turn of battle.turns) turn.canAct=true;
  for(const hero of battle.contributions) hero.actionOpportunities=1;
  battle.exchanges.unshift("a completes a task: Work the pump.");
  rescue.splice(index+1,1,...[missionBrief({layout,round:1}),...battle.exchanges,battle.objective.quote]
    .map(content=>({speech:{content,addressed:{}},runId:battle.runId,planHash:battle.planHash})));
  rescue.slice(0,-1).forEach((r,i)=>r.ordinal=i);
  const rescued=()=>storyReport([rescue.map(r=>JSON.stringify(r)).join("\n")]).metrics.verifiedGameEndings;
  assert.equal(rescued(),1);
  const panelOnly=rescue.filter((_,i)=>i!==index+1).map((r,ordinal)=>JSON.stringify({...r,ordinal})).join("\n");
  assert.equal(storyReport([panelOnly]).metrics.verifiedGameEndings,1);
  const success=()=>storyReport([rescue.map(r=>JSON.stringify(r)).join("\n"),JSON.stringify(rescue[0])])
    .metrics.byDifficulty.find(g=>g.rescueStarts)!;
  assert.equal(success().fullSuccessRate,.5);
  const withoutReview=rescue.filter(r=>!r.review);
  const gameOnly=withoutReview.map((r,ordinal)=>JSON.stringify({...r,ordinal})).join("\n");
  assert.equal(storyReport([gameOnly]).metrics.byDifficulty.find(g=>g.rescueStarts)?.fullSuccessRate,1);
  battle.rescues[0].round=2;
  assert.equal(rescued(),0);
  assert.equal(success().fullSuccessRate,0);
  battle.rescues[0].round=1;
  rescue[index+1].speech.content="Fight!";
  assert.equal(rescued(),0);
  // A failed ending has no closing receipt. Keep its independent judgments
  // while refusing to certify it, even if the summary claims completion.
  const rejected=logs[2].split("\n").map(line=>JSON.parse(line));
  const close=rejected.find(r=>r.checkpoint);
  delete close.checkpoint;
  Object.assign(close,{reachedEnding:false,quest:"active",unresolvedCheckpoint:{index:0,stage:"climax"}});
  const summaryAt=rejected.findIndex(r=>r.termination);
  const {runId,planHash,ordinal}=rejected[summaryAt];
  rejected[summaryAt].ordinal++;
  rejected.splice(summaryAt,0,{runId,planHash,ordinal,intentAudit:{judgments:["0:0","1:0"].map(ref=>({
    ref,disposition:"correct",routine:true,executable:"yes",reason:"The stated operation took effect.",
  }))}});
  const rejectedReport=()=>storyReport([rejected.map(r=>JSON.stringify(r)).join("\n")]).metrics;
  assert.equal(rejectedReport().independent.correctAndValid,2);
  assert.equal(rejectedReport().verifiedGameEndings,0);
  close.checkpoint={stage:"resolved"};
  assert.equal(rejectedReport().independent.correctAndValid,0);
  assert.equal(rejectedReport().verifiedGameEndings,0);
  const outlier=storyReport([logs[0].replace('"narration":5','"narration":1'),...logs.slice(1)]);
  assert.equal(outlier.metrics.consistency.quality.narration.p10,5);
  assert.equal(outlier.metrics.consistency.quality.narration.min,1);
  assert.equal(outlier.metrics.consistency.severeLimit,5);
  assert.equal(outlier.simulationPassed,true);
  const poor=logs.map((log,i)=>i<6 ? log.replace('"narration":5','"narration":1') : log);
  const recurring=storyReport(poor);
  assert.deepEqual(Object.entries(recurring.checks).filter(([,ok])=>!ok),[["consistency",false]]);
  assert.equal(recurring.simulationPassed,false);
  // Keep the same decisions, but open the gate before confronting the guard.
  // The heroes lose the fight; what they accomplished still matters.
  function lost(log:string) {
    const rows=log.split("\n").map(line=>JSON.parse(line));
    const fight=rows.splice(6,3);
    const battle=fight[1];
    battle.battle="defeat";
    battle.rating="deadly";
    battle.transitions=battle.contributions.map((c:{hero:string;hp:number})=>{
      c.hp=0;
      return {actor:"Guard",target:c.hero,before:2,after:0,reaction:false};
    });
    battle.exchanges=battle.transitions.map((t:{target:string})=>`During Guard’s turn, ${t.target} falls.`);
    const at=rows.findIndex(r=>r.ending);
    const ending=rows[at];
    delete ending.finale;
    ending.text=rows[at+1].speech.content="The guard holds the tower. The families escape through the open gate.";
    ending.ending=ending.quest="failed";
    ending.checkpoint={stage:"resolved",evidence:"The guard holds the tower."};
    rows.splice(at,0,...fight.slice(0,2),...battle.exchanges.map((content:string)=>({speech:{content,addressed:{}}})));
    const run=rows.find(r=>r.termination);
    Object.assign(run,{termination:"defeat",battleWon:false,difficulty:"challenging"});
    rows[0].start.difficulty=battle.difficulty=rows.at(-1).matrixRun.difficulty=run.difficulty;
    let turn=0;
    rows.slice(0,-1).forEach((r,ordinal)=>{
      Object.assign(r,{ordinal,runId:run.runId,planHash:run.planHash});
      if (r.player) r.turn=turn++;
    });
    return rows.map(r=>JSON.stringify(r)).join("\n");
  }
  const mixed=logs.map((log,i)=>i>=40 ? lost(log) : log);
  const report=storyReport(mixed);
  assert.equal(report.metrics.victories,.4);
  assert.equal(report.metrics.endingQuality.defeat.reviewed,60);
  assert.equal(report.metrics.byDifficulty.find(g=>g.difficulty==="challenging")?.ratings.deadly,60);
  assert.equal(report.simulationPassed,true);
  const loss=mixed[40];
  assert.equal(storyReport([loss.replace('"difficulty":"challenging"','"difficulty":"story"')]).metrics.cleanEndings,0);
  assert.equal(storyReport([loss.replace('"hp":0','"hp":1')]).metrics.cleanEndings,0);
  assert.equal(storyReport([loss.replace('"evidence":"The guard holds the tower."','"evidence":"Invented."')]).metrics.cleanEndings,0);
  mixed[40]=loss.replace('"payoff":5','"payoff":2').replace('"narration":5','"narration":2');
  const isolated=storyReport(mixed);
  assert.equal(isolated.metrics.consistency.severe.length,1);
  assert.equal(isolated.simulationPassed,true);
  mixed[40]=loss.replace('"agency":5','"agency":2');
  assert.equal(storyReport(mixed).checks.quality,false);
  // A legacy private transcript still validates independently for each seat,
  // but it cannot certify a release with private actions disabled.
  const legacy=logs[1].split("\n").map(line=>JSON.parse(line));
  const aside=legacy.find(r=>r.beat==="listen");
  aside.privateTo=["b"];
  legacy.find(r=>r.speech?.content===aside.text).speech.privateTo=["b"];
  const freeze=legacy.find(r=>r.freeze).freeze;
  freeze.heard=freeze.heard.slice(0,1);
  freeze.seats[0].heard=freeze.heard;
  legacy.find(r=>r.seat==="a").heard=freeze.heard;
  legacy.find(r=>r.playable).playable.heard=freeze.heard;
  legacy.find(r=>r.receipts).receipts[0].digest=journalHash(freeze.heard);
  const diagnostic=()=>legacy.map(r=>JSON.stringify(r)).join("\n");
  assert.equal(storyReport([diagnostic()]).metrics.cleanEndings,1);
  assert.equal(storyReport([logs[0],diagnostic(),...logs.slice(2)]).checks.coverage,false);
  freeze.seats[0].heard=freeze.seats[1].heard;
  assert.equal(storyReport([diagnostic()]).metrics.cleanEndings,0);
  assert.equal(storyReport(logs).metrics.cleanEndings,100);
  const failedGrade=logs[0].split("\n").map(s=>JSON.parse(s));
  Object.assign(failedGrade.find(r=>r.performance),{gradingError:"Error",gradingStage:"heard_review"});
  const graded=storyReport([failedGrade.map(r=>JSON.stringify(r)).join("\n")]).metrics;
  assert.equal(graded.cleanEndings,0);
  assert.equal(graded.verifiedGameEndings,1);
  assert.equal(graded.diagnostics[0].gradingStage,"heard_review");
  assert.deepEqual(graded.diagnostics[0].reasons,["postgame-audit"]);
  const failedListener=logs[0].split("\n").map(s=>JSON.parse(s));
  const trial=failedListener.find(r=>r.playable).playable;
  trial.solved=false;
  trial.log[1]={command:"Go outside",response:"No recognized operation."};
  failedListener.find(r=>r.performance).goals=[{id:"1",status:"resolved",open:false}];
  const reportTrial=()=>storyReport([failedListener.map(r=>JSON.stringify(r)).join("\n")]);
  const diagnosticTrial=reportTrial();
  assert.equal(diagnosticTrial.metrics.cleanEndings,0);
  assert.equal(diagnosticTrial.metrics.verifiedGameEndings,1);
  assert.equal(diagnosticTrial.metrics.affectedSessions,1);
  assert.deepEqual(diagnosticTrial.metrics.diagnostics[0].reasons,["postgame-audit"]);
  assert.deepEqual(diagnosticTrial.metrics.diagnostics[0].finalGoals,{unknown:1,resolved:1});
  const actions=diagnosticTrial.metrics.diagnostics[0].actions!;
  assert.equal(actions.participation.reduce((n,p)=>n+p.decisions,0),failedListener.find(r=>r.performance).playerDecisions);
  assert.equal(actions.history.length,2);
  assert.equal(actions.history.find(g=>g.id==="1")?.final,"resolved");
  assert.equal(actions.closing?.laterDecisions,0);
  assert.equal(actions.history.flatMap(g=>g.attempts).length,diagnosticTrial.metrics.submissions);
  assert.equal(diagnosticTrial.checks.puzzles,false);
  failedListener.find(r=>r.finale).finale.proof.actionId="unearned";
  assert.equal(reportTrial().metrics.verifiedGameEndings,0);
  assert.equal(reportTrial().metrics.diagnostics[0].actions?.closing,undefined);
  const early=failedListener.find(r=>r.submissions);
  early.earnedFinaleId=early.submissions[0].id;
  const stalled=reportTrial().metrics;
  assert.equal(stalled.verifiedGameEndings,0);
  assert.equal(stalled.diagnostics[0].actions?.closing?.laterDecisions,
    failedListener.filter(r=>r.player && r.ordinal>early.ordinal).length);
  assert.equal(storyReport([logs[0],logs[0]]).metrics.cleanEndings,1);
  const interrupted=logs[3].split("\n");
  const failedChild=JSON.parse(interrupted.at(-1)!);
  failedChild.matrixRun.status=1;
  const prefix=interrupted.slice(0,5).join("\n");
  for (const log of [[prefix,JSON.stringify(failedChild),logs[0]].join("\n"),`${logs[0]}\n${prefix}`]) {
    const {metrics}=storyReport([log]);
    assert.equal(metrics.adventures,2);
    assert.equal(metrics.missingSummaries,1);
    assert.equal(metrics.cleanEndingRate,.5);
    assert.equal(metrics.victories,.5);
    assert.equal(metrics.concluded,.5);
    assert.equal(metrics.simulatedWithinBudget,.5);
  }
  const detour=logs[0].split("\n").map(s=>JSON.parse(s));
  const path={from:"square",to:"mill"};
  const transport=logs[3].split("\n").map(s=>JSON.parse(s));
  transport[0].start.encounters=[0];
  transport[0].start.map={opening:"square",areas:[{id:"mill",name:"Old Mill"},{id:"square",name:"Square"}],
    routes:[path],encounters:["square"]};
  transport[7].encounterIndex=0;
  transport[7].contributions[1].hp=0;
  transport[9].turn++;
  transport.find(r=>r.termination).playerDecisions++;
  transport.splice(9,0,{turn:2,seatId:"a",player:{kind:"travel",action:"Carry b to Old Mill",destination:"Old Mill"}},
    {travel:{...path,carried:["b"]}},{speech:{content:"a travels from Square to Old Mill, carrying b.",addressed:{}}});
  const verifyTravel=()=>storyReport([transport.map((r,ordinal)=>JSON.stringify({...r,ordinal,
    runId:transport[0].runId,planHash:transport[0].planHash})).join("\n")]).metrics.cleanEndings;
  assert.equal(verifyTravel(),1);
  transport[9].player.action="Travel to Old Mill";
  assert.equal(verifyTravel(),0);
  transport[9].player.action="Carry b to Old Mill";
  transport[11].speech.content="a travels from Square to Old Mill.";
  assert.equal(verifyTravel(),0);
  detour[0].start.map={opening:"square",areas:[{id:"mill",name:"Old Mill"},{id:"square",name:"Square"}],
    routes:[path],encounters:["market","mill","mill","store"]};
  detour.splice(6,3,{turn:1,seatId:"a",player:{kind:"travel",action:"Take the lane",destination:"Old Mill"}},
    {travel:path,passage:{...path,encounter:3}});
  const replay=()=>storyReport([detour.map((r,ordinal)=>JSON.stringify({...r,ordinal,
    runId:detour[0].runId,planHash:detour[0].planHash})).join("\n")]).metrics.cleanEndings;
  assert.equal(replay(),1);
  const dormant=structuredClone(detour);
  delete dormant[7].passage;
  dormant[0].start.map.encounters[3]="square";
  dormant[0].start.map.summons=[{encounter:3,station:1}];
  const checkSummons=()=>storyReport([dormant.map((r,ordinal)=>JSON.stringify({...r,ordinal,
    runId:dormant[0].runId,planHash:dormant[0].planHash})).join("\n")]).metrics.cleanEndings;
  assert.equal(checkSummons(),1);
  dormant.find(r=>r.beat).settledStation=1;
  assert.equal(checkSummons(),0);
  delete dormant.find(r=>r.beat).settledStation;
  dormant[0].start.map.summons=[];
  assert.equal(checkSummons(),0);
  const negotiated=structuredClone(detour);
  negotiated[0].start.map.encounters[3]="square";
  delete negotiated[7].passage;
  const action="Ask the guards for passage";
  const reply='Ada asks for passage. A guard nods. “You may pass.”';
  negotiated.splice(6,0,{turn:1,seatId:"a",player:{kind:"act",action}},
    {beat:"request",live:true,startedMs:110,finishedMs:210,validatedMs:100,durationMs:100,requests:0,requestTimes:[],
      submissions:[{id:"pass",seat:"a",text:action,planned:true}],text:reply,
      checks:[{seat:"a",skill:"persuasion",success:true}],outcomes:[{action:0,status:"success",quote:reply}],
      passage:{...path,encounter:3,grant:{actionId:"pass",playerId:"a",quote:reply,witnesses:["a"]}}},
    {speech:{content:reply,addressed:{}}});
  for (const row of negotiated.slice(9)) if (row.player) row.turn++;
  const run=negotiated.find(r=>r.termination);
  run.turns++;
  run.playerDecisions++;
  run.performance.submissions++;
  run.performance.outcomesByStatus.success=1;
  const verifyGrant=()=>storyReport([negotiated.map((r,ordinal)=>JSON.stringify({...r,ordinal,
    runId:negotiated[0].runId,planHash:negotiated[0].planHash})).join("\n")]).metrics.cleanEndings;
  assert.equal(verifyGrant(),1);
  negotiated[7].checks[0].challenge="passage:3:pass";
  assert.equal(verifyGrant(),0);
  negotiated[0].start.map.passageTerms=[{...path,encounter:3,defenders:"guards"}];
  assert.equal(verifyGrant(),1);
  {
    const prepared=structuredClone(negotiated);
    const start=prepared[0].start;
    start.map.passageTerms[0].preparedSetup="The guards stand at the gate.";
    const request="Ask the guards to let the party pass safely to Old Mill.";
    const setRequest=(s:string)=>prepared[6].player.action=prepared[7].submissions[0].text=s;
    setRequest(request);
    const receipt=`${start.heroes[0]} asks the guards for passage. The guards agree to let the party through.`;
    prepared[7].text=prepared[7].outcomes[0].quote=prepared[7].passage.grant.quote=prepared[8].speech.content=receipt;
    const verify=()=>storyReport([prepared.map((r,ordinal)=>JSON.stringify({...r,ordinal,
      runId:prepared[0].runId,planHash:prepared[0].planHash})).join("\n")]).metrics.cleanEndings;
    start.evaluation={version:6};
    assert.equal(verify(),0);
    start.evaluation.version=7;
    assert.equal(verify(),1);
    setRequest(request.replace("Old Mill.","Old Mill for free."));
    assert.equal(verify(),0);
    start.evaluation.version=8;
    assert.equal(verify(),1);
    start.map.passageTerms[0].preparedSetup="The guards block the exit.";
    setRequest("Ask the guards to clear the roped-off exit for the party.");
    assert.equal(verify(),0);
    start.map.passageTerms[0].approach="A roped-off exit leads to the mill.";
    assert.equal(verify(),1);
    setRequest(request.replace("safely","calmly"));
    assert.equal(verify(),0);
    start.evaluation.version=9;
    assert.equal(verify(),1);
    start.evaluation.version=10;
    assert.equal(verify(),1);
    start.evaluation.version=11;
    assert.equal(verify(),1);
    start.evaluation.version=12;
    assert.equal(verify(),1);
    setRequest("Ask the guards to let us pass carefully.");
    assert.equal(verify(),0);
    start.evaluation.version=13;
    assert.equal(verify(),1);
    start.evaluation.version=14;
    assert.equal(verify(),1);
    start.evaluation.version=15;
    assert.equal(verify(),1);
    setRequest("Ask the guards to let us pass to Old Mill so we can help repair the wheel.");
    assert.equal(verify(),1);
    setRequest("Ask the guards to let us pass to New Mill so we can help repair the wheel.");
    assert.equal(verify(),0);
    setRequest(request.replace("Old Mill","New Mill"));
    assert.equal(verify(),0);
    setRequest(request);
    prepared[7].checks[0].challenge="passage:3:other";
    assert.equal(verify(),0);
    prepared[7].checks[0].challenge="passage:3:pass";
    start.heroes[0]="Someone else";
    assert.equal(verify(),0);
  }
  negotiated[7].checks[0].challenge="passage:3:other";
  assert.equal(verifyGrant(),0);
  delete negotiated[7].checks[0].challenge;
  const local=structuredClone(negotiated);
  delete local[7].passage;
  local[0].start.map.localStations=[{encounter:3,station:1,prerequisite:0}];
  local[4].settledStation=0;
  local[7].settledStation=1;
  local[10].passage={...path,encounter:3,station:1};
  const verifyStation=()=>storyReport([local.map((r,ordinal)=>JSON.stringify({...r,ordinal,
    runId:local[0].runId,planHash:local[0].planHash})).join("\n")]).metrics.cleanEndings;
  assert.equal(verifyStation(),1);
  local[10].passage.station=2;
  assert.equal(verifyStation(),0);
  local[10].passage.station=1;
  delete local[7].settledStation;
  assert.equal(verifyStation(),0);
  negotiated[7].passage.grant.actionId="unrelated";
  assert.equal(verifyGrant(),0);
  negotiated[7].passage.grant.actionId="pass";
  negotiated[7].checks[0].skill="investigation";
  assert.equal(verifyGrant(),0);
  detour[7].passage.encounter=1;
  assert.equal(replay(),0);
  detour[7].passage.encounter=3;
  detour[6].player.destination="Elsewhere";
  assert.equal(replay(),0);
  delete detour[7].travel;
  assert.equal(replay(),0);
  assert.equal(storyReport([logs[0].replace('"criticalContinuityErrors":[]','"criticalContinuityErrors":["broken promise"]')]).metrics.cleanEndings,0);
  assert.equal(storyReport(logs.map(log=>log.replace('"reconnected":','"ignored":'))).checks.coverage,false);
  for(const [from,to] of [['"messages":2','"messages":300'],['"digest":"','"digest":"edited'],['"saving":','"missing":']])
    assert.equal(storyReport(logs.map(log=>log.replace(from,to))).simulationPassed,false,to);
  assert.equal(storyReport([logs[0].replaceAll('"heard":["Two','"heard":["Unrelated'),...logs.slice(1)]).simulationPassed,false);
  for (const [from,to] of [['"resolved":2','"deferred":2'],['"status":"resolved"','"status":"blocked"'],
      ['"actionId":"1"','"actionId":"0"'],['"heard":["Two','"heard":["Different'],['"committed":true','"committed":false'],
      ['"action":0','"action":2'],['"tested":true','"tested":"false"'],['"battle":"victory"','"battle":"defeat"'],
      ['"encounterIndex":3','"encounterIndex":1'],['"encounters":[3,1]','"encounters":[3,1,2]'],
      ['"ordinal":2','"ordinal":3'],['"stage":"resolved"','"stage":"climax"'],['"kind":"test"','"kind":"progress"'],
      ['"seatId":"a"','"seatId":"unknown"'],['"log":','"missingLog":'],
      ['"durationMs":2400','"durationMs":0'],['"requests":1','"requests":0'],
      ['"elapsedSessionMs":4000','"elapsedSessionMs":7200000'],['"routineActions":1','"routineActions":0'],
      ['"spoilers":[]','"spoilers":["turn 1"]'],
      ['"unsupportedFacts":[]','"unsupportedFacts":["Undocumented rescue"]'],
      ['"exchanges":','"removed":'],['"after":0','"after":2'],['"text":"The families return."','"text":"The world disappears."'],
      ['"battleWon":true','"battleWon":false'],['"status":0','"status":1']]) {
    assert.equal(storyReport([logs[0].replace(from,to),...logs.slice(1)]).simulationPassed,false,to);
  }
  for (const field of ["battle","ending","freeze","playable","review","seat"]) {
    const rows=logs[0].split("\n").map(s=>JSON.parse(s)).filter(r=>!r[field] || r.termination);
    const tampered=rows.map((r,ordinal)=>JSON.stringify({...r,ordinal})).join("\n");
    assert.equal(storyReport([tampered,...logs.slice(1)]).simulationPassed,false,field);
  }
});

test("replays cannot certify mixed builds, unsupported defeats or hinted-only attempts",()=>{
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
