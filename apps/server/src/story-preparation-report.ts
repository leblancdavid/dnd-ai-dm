import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CampaignPlanSchema } from "@dnd/shared";
import { journalHash } from "./story-restart";

// A failed process may never emit JSON. Count the scheduled briefs rather
// than inferring the denominator from successful output files.
const dir=process.argv[2];
if (!dir) throw Error("Supply the preparation directory containing attempts.txt and numbered plans.");
const briefs=new Set(readFileSync(new URL("../../../docs/one-off-briefs.txt",import.meta.url),"utf8")
  .split(/\r?\n/).map(s=>s.trim()).filter(Boolean));
const attempts=new Map<number,Map<number,number>>();
for (const line of readFileSync(join(dir,"attempts.txt"),"utf8").trim().split(/\r?\n/).filter(Boolean)) {
  const match=line.match(/^\S+ (\d+) (\d+) (-?\d+)$/);
  if (!match) throw Error(`Invalid attempt: ${line}`);
  const [,pass,index,status]=match.map(Number);
  const runs=attempts.get(index) ?? new Map<number,number>();
  if (!pass || index>=briefs.size || runs.has(pass)) throw Error(`Unexpected attempt: ${line}`);
  runs.set(pass,status);
  attempts.set(index,runs);
}
const hashes=new Set<string>(),rosters=new Set<string>(),patterns=new Set<string>();
const durations=[1,2,3,4].map(hours=>({hours,scheduled:0,firstPass:0,prepared:0}));
const failed:number[]=[],unreachable:number[]=[],missingRoster:number[]=[];
const successfulMs:number[]=[],timedOut:number[]=[];
const interruptedFirstPass:number[]=[];
let attemptedFirstPass=0;
for(let i=0;i<briefs.size;i++) {
  const group=durations[i%4];
  group.scheduled++;
  const runs=attempts.get(i);
  if (runs?.has(1)) attemptedFirstPass++;
  const name=String(i).padStart(3,"0");
  const success=runs && [...runs.entries()].find(([pass,status])=>{
    const log=readFileSync(join(dir,`${name}.json.${pass}.log`),"utf8");
    if (status!==0) {
      if (pass===1 && (status===75 || log.includes("ChatGptSignInRequired [Error]"))) interruptedFirstPass.push(i);
      if (log.includes("Preparation reached the ten-minute limit")) timedOut.push(i);
      return false;
    }
    const record=log.split(/\r?\n/).find(line=>line.startsWith('{"prepared":true,'));
    if (!record) return false;
    const {prepared,durationMs}=JSON.parse(record);
    if (prepared!==true) return false;
    if (Number.isFinite(durationMs) && durationMs>0) successfulMs.push(durationMs);
    return true;
  });
  if (!success) { failed.push(i); continue; }
  const plan=CampaignPlanSchema.parse(JSON.parse(readFileSync(join(dir,`${name}.json`),"utf8")).plan);
  if (plan.oneOffHours!==group.hours || plan.levelRange?.min!==2+i%3 || plan.length!=="one-off")
    throw Error(`Unexpected scope for brief ${i}`);
  hashes.add(journalHash(plan));
  group.prepared++;
  if (success[0]===1) group.firstPass++;
  const seen=new Set([plan.openingAreaId]);
  for (const id of seen) for(const edge of plan.routes) {
    if (edge.from===id) seen.add(edge.to);
    if (edge.to===id) seen.add(edge.from);
  }
  const combat=plan.encounters[plan.mainStory.climax!.encounterIndex];
  const puzzles=plan.preparation!.puzzles;
  if (!seen.has(combat.areaId) || puzzles.some(p=>!seen.has(p.areaId))) unreachable.push(i);
  if (combat.kind!=="combat" || !combat.monsterKeys.length || !plan.partyRange ||
      Array.from({length:plan.partyRange.max-plan.partyRange.min},(_,n)=>plan.partyRange!.min+n+1)
        .some(n=>!combat.prep?.partyVariants.some(v=>v.players===n && v.monsterKeys.length))) missingRoster.push(i);
  rosters.add([...combat.monsterKeys].sort().join(","));
  for (const p of puzzles) patterns.add(JSON.stringify([p.mechanics?.steps?.length,
    p.mechanics?.moves?.map(m=>[m.at,m.effect,!!m.locksUntilBypass,!!m.demonstration]),p.writtenSources]));
}
const firstPass=durations.reduce((n,g)=>n+g.firstPass,0);
const completedFirstPass=attemptedFirstPass-interruptedFirstPass.length;
successfulMs.sort((a,b)=>a-b);
const middle=Math.floor(successfulMs.length/2);
const medianMs=!successfulMs.length ? null : successfulMs.length%2 ? successfulMs[middle] :
  (successfulMs[middle-1]+successfulMs[middle])/2;
const passed=hashes.size>=100 && firstPass>=briefs.size*.95 && !failed.length && !unreachable.length && !missingRoster.length;
console.log(JSON.stringify({scheduled:briefs.size,attempted:attempts.size,firstPassRate:firstPass/briefs.size,
  observed:{attemptedFirstPass,firstPass,rate:attemptedFirstPass ? firstPass/attemptedFirstPass : null,
    completedFirstPass,interruptedFirstPass,completedRate:completedFirstPass ? firstPass/completedFirstPass : null,
    measured:successfulMs.length,medianMs,overFiveMinutes:successfulMs.filter(ms=>ms>300_000).length,timedOut},
  retries:[...attempts.values()].reduce((n,r)=>n+r.size-Number(r.has(1)),0),distinctPlans:hashes.size,
  distinctBaseRosters:rosters.size,distinctPuzzleStructuresAndSources:patterns.size,durations,
  failedOrMissing:failed,unreachable,missingRoster,passed},null,2));
if (!passed) process.exitCode=1;
