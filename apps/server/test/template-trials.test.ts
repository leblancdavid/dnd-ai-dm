import { test } from "node:test";
import assert from "node:assert/strict";
import { ONE_OFF_PACING } from "@dnd/shared";
import { CAMPAIGN_TEMPLATE_GROUPS } from "@dnd/shared/campaign-templates";
import { templateTrials } from "../src/template-trials";
import { fillDraftRosters, oneOffTimingBrief } from "../src/scenario";
import { mockScenario } from "../src/mock-scenario";

test("Christmas generation uses the same nine editable briefs at every supported duration",()=>{
  const all=templateTrials("Christmas");
  assert.equal(new Set(all.map(c=>`${c.id}:${c.hours}`)).size,36);
  for(const {id,hours,input,players} of all) {
    const t=CAMPAIGN_TEMPLATE_GROUPS.find(g=>g.name==="Christmas")!.templates.find(t=>t.id===id)!;
    assert.equal(input.premise,t.premise);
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
    assert.ok(text.includes(`climax.encounterIndex=${encounters-1}; requiredBattle.afterPuzzle=${puzzles-1}`));
  }
});
