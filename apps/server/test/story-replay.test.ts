import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CampaignPlaySchema, type SkillCheckRound } from "@dnd/shared";
import { inspectionResult } from "../src/story-intent";
import { recallScene, rememberScene, viewpoint, type StoryUpdate } from "../src/story-memory";
import { assessTurn, commitTurn, verifyReplay, type ReplayCase, type ReplayTurn } from "../src/story-replay";
import { storyReport } from "../src/story-report";
import { checkDisposition, emptyMemory, endingError, openAction, trackActions, withdrawIntent } from "../src/story-state";

const fixture=(file:string)=>readFileSync(new URL(`fixtures/${file}`,import.meta.url),"utf8");
const fixed:Pick<ReplayTurn,"plan"|"party"> & {turns:ReplayCase[]}=JSON.parse(fixture("story-state.json"));
function snapshot(title:string) {
  const row=fixed.turns.find(t=>t.title===title)!;
  return structuredClone({...row,before:{...row.before,plan:fixed.plan,party:fixed.party}});
}

test("13 frozen adjudications preserve the entire saved narrative",()=>{
  assert.equal(new Set(fixed.turns.map(t=>t.title)).size,13);
  for (const {title} of fixed.turns) verifyReplay(snapshot(title));
});

test("same-named areas keep separate witnessed memories through a reload, including legacy saves",()=>{
  const west={location:"Landing",areaId:"west",witnesses:["a"]};
  const east={...west,areaId:"east"};
  const note="The door is barred.";
  const first=rememberScene(emptyMemory(),west,note,{fact:note,callback:{quote:note}});
  const second=rememberScene(first,east,"The stairs are clear.",{fact:"The stairs are clear."});
  const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(second)))!;
  assert.deepEqual(recallScene(saved,west).scene?.facts,[note]);
  assert.deepEqual(recallScene(saved,east).scene?.facts,["The stairs are clear."]);
  assert.equal(saved.callbacks[0].areaId,"west");
  const plan=structuredClone(fixed.plan);
  plan.areas[0].name=plan.areas[1].name="Landing";
  const ambiguous=viewpoint(plan,null,[],{location:"Landing",playerIds:["a"]});
  assert.equal(ambiguous.areaId,null);
  assert.equal(recallScene(saved,ambiguous).scene,undefined);
  assert.equal(recallScene(saved,{...west,witnesses:["a","b"]}).scene,undefined);
  const legacy={...first,scenes:first.scenes.map(({areaId,...scene})=>scene)};
  assert.deepEqual(recallScene(legacy,west).scene?.facts,[note]);
});

test("counterfactuals cannot invert checks, force conflicting actions or claim the finale before combat",()=>{
  for (const title of ["failed check","conflicting plans","aftermath"]) {
    const {before:t}=snapshot(title);
    if (title==="aftermath") t.victory=false;
    else for (const o of t.update.outcomes!) o.status=title==="failed check" ? "success" : "resolved";
    const verdict=assessTurn(t);
    assert.equal(verdict.accepted,false,title);
    const next=commitTurn(t,verdict.accepted);
    assert.ok(!next.finale);
    for (const a of t.round.actions) assert.ok(next.actions?.some(r=>r.actionId===a.actionId && openAction(r)),title);
  }
});

test("save boundaries preserve private discoveries, irreversible costs, and individual withdrawal rights",()=>{
  const restore=(title:string)=>{
    const t=snapshot(title).before;
    return CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(commitTurn(t,assessTurn(t).accepted))))!;
  };
  assert.deepEqual(restore("split").ledger?.find(r=>r.kind==="discovery")?.witnesses,["player-2"]);
  assert.equal(restore("restore and retry").mechanisms?.[0].outcome,undefined);
  const paid=restore("alternate approach").mechanisms![0];
  assert.equal(paid.outcome,"bypassed");
  assert.equal(paid.cost,fixed.plan.preparation!.puzzles[0].mechanics!.bypassCost);
  assert.equal(restore("aftermath").mechanisms![0].cost,paid.cost);
  const memory=restore("conflicting plans");
  const {plan,progress,round}=snapshot("conflicting plans").before;
  const [a,b]=round.actions;
  const cancel=`Withdraw my action: ${a.text}`;
  withdrawIntent(memory,b.playerId,cancel);
  assert.equal(memory.actions!.filter(openAction).length,2);
  withdrawIntent(memory,a.playerId,cancel);
  assert.deepEqual(memory.actions!.filter(openAction).map(r=>r.playerId),[b.playerId]);
  const play={plan,progress,narrative:memory,session:{status:"active" as const,number:1,decision:null}};
  assert.match(endingError(play,progress,[],"failed",undefined,undefined,false,{confirmed:"failed"})!,/outstanding/);
});

type Historical={
  id:string; submissions:{id:string;seat:string;text:string;planned:boolean}[];
  checks:{seat:string;skill:NonNullable<SkillCheckRound["results"][number]["skill"]>;success:boolean}[];
  outcomes:NonNullable<StoryUpdate["outcomes"]>|null; draft?:string; privateTo?:string[];
};
const turns:Historical[]=["story-turns.jsonl","story-fresh.jsonl"].flatMap(file=>
  fixture(file).trim().split("\n").map(line=>JSON.parse(line)));

test("fresh batch action counts are reproducible even without valid run summaries",()=>{
  const beats=turns.slice(405).map(({id,submissions,outcomes})=>JSON.stringify({
    beat:id,live:true,durationMs:1,requests:1,validatedMs:outcomes ? 1 : null,submissions,outcomes,
  }));
  const {metrics,simulationPassed}=storyReport([beats.join("\n")]);
  assert.equal(metrics.submissions,326);
  assert.equal(metrics.fulfilled,266);
  assert.equal(metrics.rejected,15);
  assert.equal(metrics.fulfillment,266/326);
  assert.equal(metrics.solo,234);
  assert.equal(metrics.invalidSolo,5);
  assert.equal(metrics.simultaneous,46);
  assert.equal(metrics.invalidSimultaneous,5);
  assert.equal(simulationPassed,false);
});

function historicalRound(t:Historical):SkillCheckRound {
  return {party:true,actions:t.submissions.map(s=>({
    actionId:s.id,playerId:s.seat,text:s.text,
    // Old traces store only the presence of a plan. These placeholders are
    // never used to authorize or roll a check.
    plannedCheck:s.planned ? {skill:(t.checks.find(c=>c.seat===s.seat) ?? t.checks[0]).skill,
      dc:10,reason:"Historical presence flag"} : null,
  })),results:t.checks.map(c=>({playerId:c.seat,skill:c.skill,success:c.success,summary:c.success?"Passed":"Failed"}))};
}

test("664 accepted historical turns preserve disposition and findings; reversing a recorded roll must fail",()=>{
  assert.equal(new Set(turns.map(t=>t.id)).size,685);
  const accepted=turns.filter(t=>t.outcomes);
  assert.equal(accepted.length,664);
  for (const t of accepted) {
    const round=historicalRound(t);
    const outcomes=t.outcomes!;
    assert.equal(checkDisposition(round,outcomes),null,t.id);
    for (const o of outcomes) if (o.status==="resolved" || o.status==="success")
      assert.ok(inspectionResult(round.actions[o.action].text,o.quote),t.id);
    for (const roll of round.results) {
      const changed=round.results.map(r=>r===roll ? {...r,success:!r.success} : r);
      assert.ok(checkDisposition({...round,results:changed},outcomes),t.id);
    }
  }
});

test("21 rejected drafts never grant credit; recorded checks remain with their owners",()=>{
  for (const t of turns.filter(t=>!t.outcomes)) {
    const round=historicalRound(t);
    const memory=emptyMemory();
    trackActions(memory,"Fixture",round,undefined,undefined,false,false,t.privateTo ?? round.actions.map(a=>a.playerId));
    const saved=CampaignPlaySchema.shape.narrative.parse(JSON.parse(JSON.stringify(memory)))!;
    assert.equal(saved.actions!.filter(openAction).length,round.actions.length,t.id);
    for (const a of round.actions) {
      const entry=saved.actions!.find(r=>r.actionId===a.actionId)!;
      assert.equal(entry.playerId,a.playerId);
      assert.equal(entry.check,round.results.find(r=>r.playerId===a.playerId)?.summary);
      assert.equal(entry.evidence,undefined);
      if (a.plannedCheck && !entry.check)
        assert.match(checkDisposition(round,[{action:round.actions.indexOf(a),quote:t.draft!,status:"resolved"}])!,/planned skill check/);
    }
  }
  const comparison=turns.find(t=>t.id==="fdd586b:d995d57c:31")!;
  assert.equal(checkDisposition(historicalRound(comparison),[{action:0,status:"failure",
    quote:comparison.draft!.replaceAll("**","").split(" A worker")[0]}]),null);
});
