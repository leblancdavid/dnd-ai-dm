import { test } from "node:test";
import assert from "node:assert/strict";
import { CampaignPlanSchema, ONE_OFF_PACING, RULESET, ScenarioSchema } from "@dnd/shared";
import { createHash, randomUUID } from "node:crypto";
import { scheduledResults } from "../src/story-comparison";
import { CAMPAIGN_TEMPLATE_GROUPS } from "@dnd/shared/campaign-templates";
import { catalogChecks, preparationTiming, templateFlags, templateTrials, verifyReadyScenario, verifyTemplateBrief, verifyTemplateTrial } from "../src/template-trials";
import { loadAdventure } from "../src/prepared-adventure";
import { storyReport } from "../src/story-report";
import { draftGuard, fillDraftRosters, fillDraftRoute, guardedExitSchema, oneOffTimingBrief } from "../src/scenario";
import { mockScenario } from "../src/mock-scenario";

test("failed preparations retain their brief and revision and have separate timing samples",()=>{
  const [cell,other]=templateTrials("Christmas",4);
  const brief={...cell,revision:"f".repeat(40)};
  assert.equal(verifyTemplateBrief(cell,brief),brief.revision);
  assert.throws(()=>verifyTemplateBrief(other,brief));
  assert.throws(()=>verifyTemplateBrief(cell,brief,"a".repeat(40)));
  assert.deepEqual(preparationTiming([600000,300000,200000,400000]),{n:4,medianMs:350000,p90Ms:null,maxMs:600000,
    overFiveMinutes:2,atLeastTenMinutes:1});
  assert.equal(preparationTiming([10,1,2,3,4,5,6,7,8,9]).p90Ms,9);
  assert.deepEqual(preparationTiming([]),{n:0});
  assert.throws(()=>preparationTiming([-1]));
});

test("guard repairs bind one plural role from the actual encounter setup",()=>{
  const schema=guardedExitSchema("Two canal workers guard the lock.");
  const request=(defenders:string)=>schema.parse({eligible:true,terms:{defenders,dc:12,
    motive:"Keep the canal safe.",boundary:"The workers remain at the lock."}});
  assert.equal(request("Workers").terms?.defenders,"workers");
  assert.throws(()=>request("guards"));
  assert.throws(()=>request("canal workers"));
  assert.throws(()=>guardedExitSchema("A lone keeper at the lock."));
  assert.equal(schema.parse({eligible:false}).terms,undefined);
});

test("Christmas generation uses the same nine editable briefs at every supported duration",()=>{
  const all=templateTrials("Christmas");
  assert.equal(new Set(all.map(c=>`${c.id}:${c.hours}`)).size,36);
  for(const {id,hours,input,players} of all) {
    const t=CAMPAIGN_TEMPLATE_GROUPS.find(g=>g.name==="Christmas")!.templates.find(t=>t.id===id)!;
    assert.equal(input.premise,t.premise);
    assert.ok(`${t.premise} End with a shared feast.`.length<=500,`Leave room for host edits: ${id}`);
    assert.equal(input.setting,t.setting);
    assert.equal(input.tone,t.tone);
    assert.equal(input.preparedAdventure,undefined);
    assert.equal(input.scenarioPrompt,undefined);
    assert.equal(input.oneOffHours,hours);
    assert.ok(players>=6 && players<=8);
    assert.deepEqual(templateTrials("Christmas",hours,id),[{id,hours,input,players}]);
  }
  assert.throws(()=>templateTrials("Christmas",5));
  assert.throws(()=>templateTrials("Christmas",1,"christmas-star"));
});

test("catalog trials separate the two prepared arrangements from editable briefs",async()=>{
  const ordinary=templateTrials("Ready"),alternate=templateTrials("ReadyAlternate");
  assert.equal(ordinary.length,36);
  assert.equal(alternate.length,36);
  for(const [i,cell] of ordinary.entries()){
    const other=alternate[i];
    assert.equal(cell.input.preparedAdventure,cell.id);
    assert.deepEqual(other,{...cell,input:{...cell.input,alternatePuzzles:true}});
    assert.deepEqual(templateTrials("Ready",cell.hours,cell.id),[cell]);
    assert.deepEqual(cell.input.partyRange,{min:cell.players,max:cell.players});
    assert.equal(cell.players,templateTrials("Christmas",cell.hours,cell.id.slice(6))[0].players);
  }
  const scenario=await loadAdventure(ordinary[0].input);
  await verifyReadyScenario(ordinary[0],JSON.parse(JSON.stringify(scenario)));
  await assert.rejects(verifyReadyScenario(alternate[0],scenario),/arrangement/);
  assert.throws(()=>templateTrials("Ready",1,"christmas-star"));
  assert.throws(()=>templateTrials("Ready",1,"gingerbread-uprising"));
});

test("catalog checks keep missing games and unknown intentions below target",()=>{
  const report=storyReport([]);
  assert.equal(catalogChecks(36,report).complete,false);
  assert.equal(catalogChecks(36,report).intentions,false);
  assert.equal(catalogChecks(36,report).suggestions,false);
  report.metrics.cleanEndings=34;
  assert.equal(catalogChecks(36,report).clean,false);
  report.metrics.cleanEndings=35;
  assert.equal(catalogChecks(36,report).clean,true);
  assert.equal(catalogChecks(36,report).complete,false);
});

test("a same-duration schedule cannot borrow a different template, frozen story or party",()=>{
  const [cell,other]=templateTrials("Christmas",1);
  const brief={...cell,revision:"f".repeat(40)};
  const scenario=ScenarioSchema.parse(mockScenario(cell.input));
  const plan=CampaignPlanSchema.parse({...scenario.blueprint,...cell.input,ruleset:RULESET});
  const frozen={scenario,plan,storyLanguage:"children"};
  const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const schedule=[{runId:randomUUID(),planHash:digest(plan),scenarioHash:digest(scenario),hours:1,level:3,
    partySize:6,profile:"cooperative",composition:"balanced",seed:"211",inputMode:"mixed",difficulty:"standard",
    goal:"open",decisionLimit:100,storyLanguage:"children",flags:templateFlags,mode:"chatgpt",model:"fixture"}];
  const result=scheduledResults(schedule,"");
  verifyTemplateTrial(cell,brief,frozen,result);
  assert.throws(()=>verifyTemplateTrial(other,brief,frozen,result),/brief/);
  assert.throws(()=>verifyTemplateTrial(cell,brief,{...frozen,scenario:{...scenario,title:"Changed"}},result),/schedule/);
  result.rows[0].trial.partySize++;
  assert.throws(()=>verifyTemplateTrial(cell,brief,frozen,result),/schedule/);
});

test("missing draft sizes reuse a smaller proposal for review without changing existing variant indices",()=>{
  const partyRange={min:6,max:8};
  const {encounters}=mockScenario({length:"one-off",oneOffHours:1,partyRange}).blueprint;
  const combat=encounters.find(e=>e.kind==="combat")!;
  const eight={players:8,monsterKeys:["animated_armor","flying_sword"]};
  combat.prep.partyVariants=[eight];
  fillDraftRosters(encounters,partyRange);
  assert.deepEqual(combat.prep.partyVariants,[eight,{players:7,monsterKeys:combat.monsterKeys}]);
  assert.notEqual(combat.prep.partyVariants[1].monsterKeys,combat.monsterKeys);
  combat.prep.partyVariants=[eight,eight];
  fillDraftRosters(encounters,partyRange);
  assert.deepEqual(combat.prep.partyVariants,[eight,eight]);
});

test("an optional opening investigation stays off the two-hour route and ambiguous layouts are left for review",()=>{
  const draft=mockScenario({length:"one-off",oneOffHours:2,partyRange:{min:2,max:2}}).blueprint;
  draft.encounters.splice(1,1);
  draft.encounters[1].areaId=draft.openingAreaId;
  draft.mainStory.climax.requiredBattle!.afterPuzzle=1;
  const expected=[{kind:"puzzle",index:0},{kind:"puzzle",index:1},{kind:"combat",index:0}] as const;
  draft.oneOffRoute=[{kind:"investigation",index:1},...expected];
  fillDraftRoute(draft,2);
  assert.deepEqual(draft.oneOffRoute,expected);
  delete draft.oneOffRoute;
  fillDraftRoute(draft,2);
  assert.deepEqual(draft.oneOffRoute,expected);
  delete draft.oneOffRoute;
  draft.encounters.push(draft.encounters[0]);
  fillDraftRoute(draft,2);
  assert.equal(draft.oneOffRoute,undefined);
});

test("new guarded routes protect the immediate device and never substitute a later exit",()=>{
  const draft=mockScenario({length:"one-off",oneOffHours:3,partyRange:{min:2,max:2}}).blueprint;
  assert.throws(()=>draftGuard(draft),/distinct area/);
  const entry=draft.encounters[3];
  entry.areaId="inn";
  delete entry.prep.passage;
  assert.deepEqual(draftGuard(draft),{entry,to:"marsh"});
  entry.prep.passage={to:"bell",defenders:"scouts",motive:"Keep watch",boundary:"Stay here",dc:10};
  assert.throws(()=>draftGuard(draft),/passage.to/);
  entry.prep.passage.to="marsh";
  assert.equal(draftGuard(draft)?.entry.prep.passage?.dc,10);
  draft.routes=[];
  assert.throws(()=>draftGuard(draft),/adjacent/);
  draft.oneOffRoute=draft.oneOffRoute!.filter(b=>b.kind!=="combat" || b.index===0);
  assert.equal(draftGuard(draft),undefined);
});

test("the author gets duration-specific indices into separate encounter and puzzle arrays",()=>{
  for(const hours of [1,2,3,4] as const) {
    const text=oneOffTimingBrief(hours);
    const {beats,opening,payoff}=ONE_OFF_PACING[hours];
    assert.equal(beats.reduce((total,b)=>total+b.minutes,opening+payoff),hours*60);
    const route=JSON.parse(text.match(/oneOffRoute=(\[.*?\])\./)![1]);
    let puzzles=0,encounters=0;
    for(const [i,{kind}] of beats.entries())
      assert.deepEqual(route[i],{kind,index:kind==="puzzle"?puzzles++:encounters++});
    assert.equal(route.length,beats.length);
    assert.equal(text.includes("one each of crossing, echoes, keys and sockets"),puzzles===4);
    assert.ok(text.includes(`climax.encounterIndex=${encounters-1}; requiredBattle.afterPuzzle=${puzzles-1}`));
  }
});
