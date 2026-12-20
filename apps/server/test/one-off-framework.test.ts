import assert from "node:assert/strict";
import test from "node:test";
import { CampaignPlanSchema, CHRISTMAS_ADVENTURES, NewCampaignSchema, ONE_OFF_PACING } from "@dnd/shared";
import { reviewCampaignEncounters, type RosterCache } from "../src/campaign-encounter-review";
import { checkProseIssues, generateScenario } from "../src/scenario";
import { battleWarning } from "../src/story-roster";
import { bypassDecision, preparedMove, writtenClue } from "../src/story-puzzles";
import { passageTerms } from "../src/story-passage";
import { travelObstacle } from "../src/story-route";
import { objectivePassage } from "../src/story-intent";
import { stories } from "../src/adventures/christmas-stories";
import { routeProblem } from "../src/one-off-framework";

const family={storyLanguage:"children",partyRange:{min:2,max:8},levelRange:{min:3,max:3}};

test("alternate arrangements only apply to flexible prepared adventures",()=>{
  for(const preparedAdventure of [undefined,"christmas-star","remembered-glass"])
    assert.equal(NewCampaignSchema.safeParse({...family,oneOffHours:1,preparedAdventure,
      scenarioPrompt:preparedAdventure ? undefined : "Find the fox.",alternatePuzzles:true}).success,false);
  assert.equal(CHRISTMAS_ADVENTURES.length,9);
});

test("a connected map can still put its opening puzzle behind its own gate",async()=>{
  const {plan}=await generateScenario(NewCampaignSchema.parse({...family,preparedAdventure:"remembered-glass",
    oneOffHours:1,storyLanguage:"adult",partyRange:{min:2,max:4}}));
  const station=plan.preparation!.puzzles[0].areaId;
  const start=plan.openingAreaId;
  assert.notEqual(station,start);
  const blocked=structuredClone(plan);
  blocked.routes=blocked.routes.filter(r=>r.from!==station && r.to!==station);
  blocked.routes.push({from:start,to:station,partyTravelMinutes:1,description:"The bridge opens only after puzzle 0 is solved or bypassed."});
  assert.match(routeProblem(blocked)!,/open path/);
  blocked.routes.push({from:station,to:plan.encounters[0].areaId,partyTravelMinutes:2,description:"A ferry crosses both ways."});
  assert.equal(routeProblem(blocked),undefined);
  assert.equal(routeProblem(plan),undefined);
});

for(const entry of CHRISTMAS_ADVENTURES) for(const hours of entry.supportedHours)
test(`${entry.title}, ${hours}h: both arrangements survive storage and enforce the route`,async()=>{
  const arrangements=[];
  for(const alternatePuzzles of [undefined,true]){
    const brief=NewCampaignSchema.parse({...family,preparedAdventure:entry.id,oneOffHours:hours,alternatePuzzles});
    const {scenario,plan:source}=await generateScenario(brief);
    const plan=CampaignPlanSchema.parse(JSON.parse(JSON.stringify(source)));
    assert.deepEqual(plan,source);
    const story=stories[entry.storyId];
    assert.equal(scenario.title,entry.title);
    assert.ok(!JSON.stringify({...scenario,blueprint:undefined}).includes(story.truth));
    assert.deepEqual(checkProseIssues(plan),[]);
    assert.deepEqual(plan.oneOffRoute!.map(b=>b.kind),ONE_OFF_PACING[hours].beats.map(b=>b.kind));
    const settled=new Set<number>();
    const puzzles=plan.preparation!.puzzles;
    arrangements.push(puzzles.map(p=>p.mechanics!.steps));
    for(const [index,puzzle] of puzzles.entries()){
      const {areaId,mechanics}=puzzle;
      const {moves,steps,proof}=mechanics!;
      assert.equal(puzzle.writtenSources!.length,2);
      for(const name of puzzle.writtenSources!) assert.ok(writtenClue(puzzle,`Read the ${name}`,"Ada"));
      const forward=plan.routes.find(r=>r.from===areaId);
      if(forward) {
        assert.equal(travelObstacle(plan,areaId,forward.to,undefined,settled)?.kind,"puzzle");
        assert.equal(travelObstacle(plan,forward.to,areaId,undefined,settled),undefined);
      }
      const backup=moves!.find(m=>m.effect==="bypass")!;
      assert.equal(preparedMove(plan,areaId,backup.action,settled),undefined);
      const consent=bypassDecision(puzzle,backup.action,"Ada")!.suggestions[0];
      const paid=preparedMove(plan,areaId,consent,settled,[{index,locked:true}]);
      assert.equal(paid?.kind,"bypassed");
      assert.equal(paid?.cost,mechanics!.bypassCost);
      for(const [at,action] of steps!.entries()) {
        const event=preparedMove(plan,areaId,action,settled,[{index,completedSteps:at,setting:steps![at-1]}]);
        assert.equal(event?.kind,at===steps!.length-1 ? "solved":"progress");
        if(event?.kind==="solved") assert.equal(event.quote,proof!.result);
      }
      settled.add(index);
      if(forward) assert.equal(travelObstacle(plan,areaId,forward.to,undefined,settled),undefined);
    }
    if(hours>=3){
      const terms=passageTerms(plan,0)!;
      assert.equal(travelObstacle(plan,terms.from,terms.to,undefined,settled)?.kind,"guard");
      assert.equal(travelObstacle(plan,terms.to,terms.from,undefined,settled),undefined);
    }
    const climax=plan.mainStory.climax!;
    const area=plan.encounters[climax.encounterIndex].areaId;
    for(let size=2;size<=8;size++)assert.ok(battleWarning(plan,area,puzzles.length-1,size));
    const routes=climax.routes!;
    assert.equal(routes.length,2);
    for(const [i,r] of routes.entries()){
      const objective=r.objective!;
      assert.ok(objectivePassage(objective.commands[0],objective,"Ada"));
      assert.ok(!objectivePassage(routes[1-i].objective!.commands[0],objective,"Ada"));
      assert.equal(objective.aftermath,story.choices[i][3]);
    }
  }
  assert.notDeepEqual(arrangements[0],arrangements[1]);
});

test("the earlier patrol and final battle pass roster review at all advertised levels and sizes",async()=>{
  const cache:RosterCache=new Map();
  for(const level of CHRISTMAS_ADVENTURES[0].levels){
    const {plan}=await generateScenario(NewCampaignSchema.parse({...family,levelRange:{min:level,max:level},
      preparedAdventure:CHRISTMAS_ADVENTURES[0].id,oneOffHours:4}));
    const reviewed=await reviewCampaignEncounters(plan,undefined,cache);
    assert.deepEqual(reviewed.encounters,plan.encounters);
  }
});
