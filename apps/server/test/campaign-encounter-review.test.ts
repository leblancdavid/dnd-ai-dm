import assert from "node:assert/strict";
import { it } from "node:test";
import { CampaignPlanSchema, DEFAULT_ONE_OFF_HOURS, RULESET } from "@dnd/shared";
import { encounterLayout } from "@dnd/rules-engine";
import { BENCHMARK_PARTY, benchmarkParty } from "../src/combat-benchmark-party";
import { CampaignEncounterReviewError, reviewCampaignEncounters, reviewEncounterRoster } from "../src/campaign-encounter-review";
import { mockScenario } from "../src/mock-scenario";
import { finaleRosterEdit, rosterPassages } from "../src/scenario";

const layout = encounterLayout("close-quarters");

it("a burst failure at one size can change only that proposal and its warning prose",async()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:7,max:8},levelRange:{min:3,max:3}} as const;
  const draft=mockScenario(brief);
  const encounterIndex=draft.blueprint.mainStory.climax.encounterIndex;
  const fight=draft.blueprint.encounters[encounterIndex];
  fight.monsterKeys=Array(4).fill("magmin");
  const weak=Array<string>(6).fill("rat");
  fight.prep.partyVariants=[{players:8,monsterKeys:weak}];
  const plan=()=>CampaignPlanSchema.parse({...draft.blueprint,...brief,ruleset:RULESET});
  await assert.rejects(reviewCampaignEncounters(plan()),error=>{
    assert.ok(error instanceof CampaignEncounterReviewError);
    assert.deepEqual(error.underpowered,[{encounterIndex,variantIndex:0,monsterKeys:weak}]);
    const edit=finaleRosterEdit(draft,error)!;
    const descriptions=Object.fromEntries(edit.passages.map(p=>[p.key,p.text]));
    for(const rosters of [[weak],[["wolf"]],[["rat","bystander"]],[["rat","wolf","bat","skeleton"]],[]])
      assert.equal(edit.schema.safeParse({rosters,descriptions}).success,false);
    const next=edit.apply(edit.schema.parse({rosters:[["rat","wolf"]],descriptions}));
    assert.deepEqual(next.blueprint.encounters[encounterIndex].prep.partyVariants[0].monsterKeys,["rat","wolf"]);
    assert.deepEqual(next.blueprint.encounters[encounterIndex].monsterKeys,fight.monsterKeys);
    assert.deepEqual(next.blueprint.preparation,draft.blueprint.preparation);
    assert.deepEqual(fight.prep.partyVariants[0].monsterKeys,weak);
    assert.equal(finaleRosterEdit(draft,new CampaignEncounterReviewError(["unrelated",...error.issues],[],error.underpowered)),undefined);
    return true;
  });
});

it("rehearses mixed support when another copy would overshoot the finale safety limit",async()=>{
  const brief={length:"one-off",oneOffHours:1,partyRange:{min:6,max:8},levelRange:{min:3,max:3}} as const;
  const draft=mockScenario(brief);
  const index=draft.blueprint.mainStory.climax.encounterIndex;
  const fight=draft.blueprint.encounters[index];
  const original=["magmin","magmin","magmin"];
  fight.monsterKeys=original;
  for(const variant of fight.prep.partyVariants) variant.monsterKeys=original;
  fight.prep.partyVariants[1].monsterKeys=[...original,"magmin"];
  const plan=CampaignPlanSchema.parse({...draft.blueprint,...brief,ruleset:RULESET});
  await assert.rejects(reviewCampaignEncounters(plan),error=>{
    assert.ok(error instanceof CampaignEncounterReviewError);
    assert.equal(error.replacements.length,3);
    assert.ok(rosterPassages(draft,error));
    const encounter=plan.encounters[index];
    for(const {variantIndex,monsterKeys} of error.replacements) {
      assert.equal(monsterKeys[0],"magmin");
      const target=variantIndex===undefined ? encounter : encounter.prep!.partyVariants[variantIndex];
      target.monsterKeys=monsterKeys;
    }
    assert.ok(encounter.monsterKeys.includes("steam_mephit"));
    assert.deepEqual(encounter.prep!.partyVariants[1].monsterKeys,["magmin","magmin","azer"]);
    return true;
  });
  assert.deepEqual((await reviewCampaignEncounters(plan)).encounters,plan.encounters);
  assert.deepEqual(fight.monsterKeys,original);
});

it("keeps a reasonable roster and trims a more punishing roster instead of adding enemies to reach an XP target", () => {
  const party = benchmarkParty(4, 5, BENCHMARK_PARTY);
  const ready = reviewEncounterRoster({ party, layout }, [{ kind: "satyr", count: 5 }]);
  assert.deepEqual(ready.monsters, [{ kind: "satyr", count: 5 }]);
  const trimmed = reviewEncounterRoster({ party, layout }, [{ kind: "satyr", count: 8 }]);
  assert.deepEqual(trimmed.monsters, ready.monsters);
  const weary = reviewEncounterRoster({ party: benchmarkParty(4, 5, BENCHMARK_PARTY, true), layout }, ready.monsters!);
  assert.ok(weary.monsters?.[0] && weary.monsters[0].count < 5);
});

it("declines an unsafe solo boss without changing its stat block or removing a named foe", () => {
  const party = benchmarkParty(1, 1, BENCHMARK_PARTY);
  const result = reviewEncounterRoster({ party, layout }, [{ kind: "ogre", count: 1, name: "The Gatekeeper" }]);
  assert.equal(result.monsters, null);
  assert.match(result.reason!, /wins.*hero death/);
});

function campaignPlan() {
  const partyRange = { min: 4, max: 5 };
  const { blueprint } = mockScenario({ length: "one-off", partyRange });
  const encounters = blueprint.encounters.map((encounter, index) => index === 0 ? {
    ...encounter,
    monsterKeys: Array<string>(6).fill("satyr"),
    prep: { ...encounter.prep, partyVariants: [{ players: 5, monsterKeys: Array<string>(6).fill("satyr") }] },
  } : encounter);
  return CampaignPlanSchema.parse({
    ...blueprint, ruleset: RULESET, length: "one-off", oneOffHours: DEFAULT_ONE_OFF_HOURS,
    partyRange, levelRange: { min: 5, max: 5 }, encounters,
  });
}

it("reviews each party-size variant without rewriting objectives, encounters, or the required finale", async () => {
  const original = campaignPlan();
  const reviewed = await reviewCampaignEncounters(original);
  assert.deepEqual(reviewed.encounters[0]?.monsterKeys, Array<string>(5).fill("satyr"));
  assert.equal(reviewed.encounters[0]?.prep?.partyVariants[0]?.players, 5);
  assert.equal(reviewed.encounters[0]?.prep?.partyVariants[0]?.monsterKeys.length, 6);
  assert.equal(original.encounters[0]?.monsterKeys.length, 6);
  assert.deepEqual(reviewed.mainStory, original.mainStory);
  assert.deepEqual(reviewed.encounters.slice(1), original.encounters.slice(1));
  assert.doesNotThrow(() => CampaignPlanSchema.parse(reviewed));
});

it("returns actionable drafting feedback when a party-size variant has no reasonable version", async () => {
  const plan = campaignPlan();
  plan.levelRange = { min: 1, max: 1 };
  plan.encounters[0]!.monsterKeys = ["skeleton", "skeleton"];
  plan.encounters[0]!.prep!.partyVariants[0]!.monsterKeys = ["iron_colossus"];
  await assert.rejects(reviewCampaignEncounters(plan), /encounters\[0\]\.prep\.partyVariants\[0\].*5 level-1 heroes.*Choose weaker opposition/);
});

it("requires a level-three one-off finale to hold up for each party size but allows an easy earlier fight", async () => {
  const partyRange = { min: 2, max: 3 };
  const { blueprint } = mockScenario({ length: "one-off", oneOffHours: 3, partyRange });
  const plan = CampaignPlanSchema.parse({
    ...blueprint, ruleset: RULESET, length: "one-off", oneOffHours: 3,
    partyRange, levelRange: { min: 3, max: 3 },
  });
  const finaleIndex = plan.mainStory.climax!.encounterIndex;
  const finale = plan.encounters[finaleIndex]!;
  const earlierFight = plan.encounters.find((encounter, index) => index !== finaleIndex && encounter.kind === "combat")!;
  earlierFight.prep!.partyVariants[0]!.monsterKeys = ["rat"];
  const variant = finale.prep!.partyVariants[0]!;
  variant.monsterKeys = ["skeleton", "skeleton"];
  earlierFight.monsterKeys = ["animated_armor"];
  finale.monsterKeys = ["animated_armor"];
  await assert.rejects(reviewCampaignEncounters(plan), ({ message }: Error) => {
    const [finaleIssue, earlierIssue] = message.split("\n");
    assert.match(earlierIssue!, /78% wins, 16% with a hero death.*pass for this field: \["flying_sword"\]/);
    assert.match(finaleIssue!, /78% wins, 16% with a hero death.*pass for this field: \["homunculus","homunculus","homunculus"\]/);
    return true;
  });
  earlierFight.monsterKeys = ["flying_sword"];
  finale.monsterKeys = ["homunculus", "homunculus", "homunculus"];
  assert.deepEqual((await reviewCampaignEncounters(plan)).encounters, plan.encounters);

  earlierFight.monsterKeys = ["rat"];
  finale.monsterKeys = ["gray_ooze"];
  await assert.rejects(reviewCampaignEncounters(plan), (error:Error)=>{
    assert.ok(error instanceof CampaignEncounterReviewError);
    assert.match(error.message,/monsterKeys, 2 level-3 heroes: The one-off finale is too easy .*150 adjusted XP .*\d+% first-round wins/);
    assert.deepEqual(error.replacements,[{encounterIndex:finaleIndex,variantIndex:undefined,monsterKeys:["gray_ooze","gray_ooze"]}]);
    return true;
  });
  assert.deepEqual(finale.monsterKeys,["gray_ooze"]);

  finale.monsterKeys = ["gray_ooze", "gray_ooze"];
  variant.monsterKeys = ["zombie"];
  await assert.rejects(reviewCampaignEncounters(plan), /partyVariants\[0\]\.monsterKeys, 3 level-3 heroes: The one-off finale is too easy/);

  variant.monsterKeys = ["skeleton", "skeleton"];
  assert.deepEqual((await reviewCampaignEncounters(plan)).encounters, plan.encounters);
});
