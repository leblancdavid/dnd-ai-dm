// Offline comparison: hold each authored finale, party and sequence of rolls
// fixed across difficulties. Never substitute a roster or discard a timeout.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { CampaignDifficultySchema, CampaignPlanSchema, encounterMonsters } from "@dnd/shared";
import { encounterLayout, isMonsterKey } from "@dnd/rules-engine";
import { benchmarkParty } from "./combat-benchmark-party";
import { simulateMatchup } from "./combat-simulation";
import { ENCOUNTER_TARGETS } from "./encounter-selection";

const trials=z.coerce.number().int().min(1).parse(process.env.STORY_TRIALS ?? 500);
const seed=z.coerce.number().int().min(0).max(4294967295).parse(process.env.STORY_COMBAT_SEED ?? 27419);
const size=z.coerce.number().int().min(1).max(8).parse(process.env.STORY_PARTY_SIZE ?? 2);
const parties={martial:["fighter","rogue"],mixed:["fighter","wizard"],casters:["cleric","wizard"]} as const;
const inputs=process.argv.slice(2);
if (!inputs.length) throw new Error("Supply party:path for each frozen one-off, e.g. mixed:010.json");
const seen=new Set<string>();
const rows=inputs.flatMap(input=>{
  const split=input.indexOf(":");
  const composition=z.enum(["martial","mixed","casters"]).parse(input.slice(0,split));
  const plan=CampaignPlanSchema.parse(JSON.parse(readFileSync(input.slice(split+1),"utf8")).plan);
  const hash=createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  if (seen.has(`${composition}:${hash}`)) throw new Error(`Duplicate matchup: ${input}`);
  seen.add(`${composition}:${hash}`);
  const encounter=plan.encounters[plan.mainStory.climax?.encounterIndex ?? -1];
  if (plan.length!=="one-off" || !encounter || !plan.levelRange ||
      plan.partyRange && (size<plan.partyRange.min || size>plan.partyRange.max)) throw new Error(`Unsupported matchup: ${input}`);
  const monsters=encounterMonsters(encounter,size).map(kind=>{
    if (!isMonsterKey(kind)) throw new Error(`Unknown opponent: ${kind}`);
    return {kind,count:1};
  });
  const matchSeed=(seed+Number.parseInt(hash.slice(0,8),16))>>>0;
  return CampaignDifficultySchema.options.map(difficulty=>{
    const party=benchmarkParty(size,plan.levelRange!.min,parties[composition]);
    const layout=encounterLayout(encounter.prep?.layout ?? "close-quarters");
    const r=simulateMatchup({party,difficulty,layout,monsters},"smart",trials,matchSeed);
    const target=ENCOUNTER_TARGETS[difficulty];
    const flags=[
      r.ratings.unresolved>0 && "timeout",
      r.winInterval95[0]<target.win && "win floor unconfirmed",
      r.deathInterval95[1]>target.death && "death ceiling unconfirmed",
      r.ratings[target.rating]<target.share && `too few ${target.rating} fights`,
      difficulty==="standard" && r.firstRoundWinRate>.3 && "frequent first-round wins",
    ].filter(Boolean);
    return {hash,composition,level:plan.levelRange!.min,matchSeed,difficulty,flags,win:r.winRate,defeat:r.defeatRate,
      firstRoundWin:r.firstRoundWinRate,heroDeath:r.deathRate,rounds:r.meanRounds,
      damageFraction:r.meanDamageFraction,knockdown:r.knockdownRate,...r.ratings};
  });
});
const totals=CampaignDifficultySchema.options.map(difficulty=>{
  const group=rows.filter(r=>r.difficulty===difficulty);
  const mean=(key:"win"|"defeat"|"heroDeath"|"firstRoundWin"|"knockdown"|keyof ReturnType<typeof simulateMatchup>["ratings"])=>
    group.reduce((n,r)=>n+Math.round(r[key]*trials),0)/(group.length*trials);
  return {difficulty,trials:group.length*trials,win:mean("win"),defeat:mean("defeat"),heroDeath:mean("heroDeath"),
    rounds:group.reduce((sum,r)=>sum+r.rounds,0)/group.length,
    damageFraction:group.reduce((sum,r)=>sum+r.damageFraction,0)/group.length,
    knockdown:mean("knockdown"),firstRoundWin:mean("firstRoundWin"),easy:mean("easy"),pressured:mean("pressured"),close:mean("close"),
    deadly:mean("deadly"),unresolved:mean("unresolved")};
});
const ordered=totals.every((t,i)=>!i || totals[i-1].defeat<=t.defeat);
console.log(JSON.stringify({scope:"fresh party, prepared finale only",size,seed,trials,ordered,totals,rows},null,2));
if (!ordered || rows.some(r=>r.flags.length)) process.exitCode=1;
