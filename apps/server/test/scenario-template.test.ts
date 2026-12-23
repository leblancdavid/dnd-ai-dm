import assert from "node:assert/strict";
import test from "node:test";
import {ONE_OFF_HOURS,encounterMonsters} from "@dnd/shared";
import {compileTemplate,puzzleContext} from "../src/prepared-adventure";
import {prepareAdventure} from "../src/scenario";
import {harbor} from "./fixtures/harbor-template";

test("preview an unpublished harbor story through production preparation without a catalog identity",()=>{
  for(const hours of ONE_OFF_HOURS) for(const level of [2,3,4,5]) for(const alternate of [false,true]){
    const {brief,scenario}=compileTemplate(harbor,hours,level,alternate);
    const {plan}=prepareAdventure(brief,scenario);
    assert.equal(plan.prepared,undefined);
    const context=puzzleContext(plan,plan.preparation!.puzzles.length-1)!;
    assert.ok(context.includes(harbor.story.screen));
    assert.ok(!plan.areas.at(-1)!.description.includes(context));
    assert.ok(plan.areas.at(-1)!.observations?.some(o=>o.finding===context));
    assert.ok(!context.includes(harbor.story.truth));
    assert.equal(plan.nearby?.flatMap(room=>room.details).length,4*hours);
    assert.ok(plan.nearby!.filter(room=>room.cache?.trap).length>=hours+1);
    assert.doesNotMatch(JSON.stringify(plan),/snow sack|Christmas|Tin sentries|snow off the lintel/i);
    assert.ok(!scenario.openingScene.includes(harbor.story.truth));
    assert.equal(plan.areas.some(a=>a.name==="Customs House"),hours>=3);
    for(const e of plan.encounters.filter(e=>e.kind==="combat"))
      for(let n=2;n<=8;n++) assert.ok(encounterMonsters(e,n).length);
  }
});

test("refuse ambiguous destinations, duplicated levers and inaccessible follow-ups before publishing",()=>{
  const draft=structuredClone(harbor);
  draft.story.style.post[0]=draft.story.places[0];
  assert.throws(()=>compileTemplate(draft,4,3),/distinct room/);
  draft.story.choices[1][0]=draft.story.choices[0][0];
  assert.throws(()=>compileTemplate(draft,1,3),/lever/);
  const blocked=structuredClone(harbor);
  blocked.story.followUp[0]=blocked.story.curiosity[0];
  assert.throws(()=>compileTemplate(blocked,1,3),/duplicate investigation/);
});
