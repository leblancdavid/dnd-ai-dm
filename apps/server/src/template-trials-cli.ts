import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preparationTiming, templateFlags, templateTrials, verifyTemplateBrief, verifyTemplateTrial } from "./template-trials";
import { scheduledResults } from "./story-comparison";
import { storyReport } from "./story-report";

const [action,path,group="Christmas",duration,id]=process.argv.slice(2);
if(!path || !["run","report","list"].includes(action)) throw Error("Use list|run|report DIRECTORY [GROUP [HOURS [ID]]]");
const root=resolve(path);
const read=(file:string)=>readFileSync(file,"utf8");
const save=(file:string,value:unknown)=>writeFileSync(file,JSON.stringify(value,null,2),{flag:"wx",mode:0o600});
const cells=templateTrials(group,duration===undefined ? undefined : Number(duration),id);
if(action==="list") {
  console.log(JSON.stringify(cells.map(({input,...cell})=>cell)));
  process.exit(0);
}
if(action==="report") {
  const logs:string[]=[];
  const versions=new Set<string>();
  let batchRevision:string|undefined;
  const successfulMs:number[]=[],failedMs:number[]=[];
  let prepared=0,clean=0,failed=0;
  for(const cell of cells) {
    const {id,hours}=cell;
    const dir=join(root,`${id}-${hours}`);
    const plan=join(dir,"plan.json"),manifest=join(dir,"schedule.json"),log=join(dir,"group.jsonl");
    const failure=join(dir,"failed.json"),timing=join(dir,"prepared.json");
    const brief=existsSync(dir) ? JSON.parse(read(join(dir,"brief.json"))) : undefined;
    if(existsSync(dir)) batchRevision=verifyTemplateBrief(cell,brief,batchRevision);
    if(existsSync(failure)) {
      if(existsSync(plan) || existsSync(timing) || existsSync(manifest) || existsSync(log))
        throw Error(`Conflicting preparation records for ${id}-${hours}`);
      failed++;
      const {ms}=JSON.parse(read(failure));
      failedMs.push(ms);
      console.log(JSON.stringify({id,hours,status:"preparation-failed",ms}));
      continue;
    }
    const ms=existsSync(timing) ? JSON.parse(read(timing)).ms : undefined;
    if(existsSync(plan) && ms!==undefined) {
      prepared++;
      successfulMs.push(ms);
    } else if(existsSync(manifest) || existsSync(log)) throw Error(`Missing preparation record for ${id}-${hours}`);
    if(!existsSync(manifest) || !existsSync(log)) {
      console.log(JSON.stringify({id,hours,ms,status:existsSync(plan)?"unplayed":existsSync(dir)?"preparation-incomplete":"missing"}));
      continue;
    }
    const text=read(log);
    const result=scheduledResults(JSON.parse(read(manifest)),text);
    const {revision,rows}=result;
    verifyTemplateTrial(cell,brief,JSON.parse(read(plan)),result);
    if(revision) versions.add(`${revision}:${rows[0].trial.evaluationVersion}`);
    if(versions.size>1) throw Error("Mixed revisions or evaluation versions across template games");
    const diagnosis=rows[0]?.diagnosis;
    if(diagnosis?.clean) clean++;
    logs.push(text);
    console.log(JSON.stringify({id,hours,ms,revision,runId:rows[0].trial.runId,evaluationVersion:rows[0].trial.evaluationVersion,
      clean:diagnosis?.clean ?? false,verified:diagnosis?.gameVerified ?? false,reasons:diagnosis?.reasons ?? ["incomplete"],
      severe:diagnosis?.severe,scores:diagnosis?.scores,belowTarget:diagnosis?.belowTarget,unscored:diagnosis?.unscored,
      independent:diagnosis?.independent}));
  }
  const m=logs.length ? storyReport(logs).metrics : undefined;
  console.log(JSON.stringify({scheduled:cells.length,prepared,failed,clean,verified:m?.verifiedGameEndings,independent:m?.independent,
    revision:batchRevision,preparation:{successful:preparationTiming(successfulMs),failed:preparationTiming(failedMs)},
    severe:m?.consistency.severe,allTargets:m?.consistency.allTargets,quality:m?.consistency.quality,
    continuity:m?.continuity,listenerTrials:m?.listenerTrials,failedTrials:m?.failedTrials,
    narration:m?.narration,coherence:m?.coherence,agency:m?.agency,payoff:m?.payoff,participation:m?.participation,
    fairness:m?.fairness,engagement:m?.engagement,pacing:m?.pacing,unaidedSolveRate:m?.unaidedSolveRate}));
  process.exit(clean===cells.length ? 0 : 1);
}

// Import provider modules only on explicit live runs. Keep each cell private
// and exclusive, including failed generations and incomplete children.
const {env}=await import("./env");
if(env.mock) throw Error("Live template trials need a configured provider.");
const {generateScenario}=await import("./scenario");
const {ChatGptSignInRequired}=await import("./chatgpt-auth");
const revision=spawnSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).stdout.trim();
const status=spawnSync("git",["status","--porcelain"],{encoding:"utf8"});
if(!revision || status.status!==0 || status.stdout) throw Error("Run in a clean worktree and save results outside it.");
mkdirSync(root,{recursive:true,mode:0o700});
let failed=0;
for(const cell of cells) {
  const {id,hours,input,players}=cell;
  const dir=join(root,`${id}-${hours}`);
  mkdirSync(dir,{mode:0o700});
  save(join(dir,"brief.json"),{revision,...cell});
  const start=Date.now();
  const plan=join(dir,"plan.json");
  try {
    const generated=await generateScenario(input);
    save(plan,{...generated,storyLanguage:input.storyLanguage});
  } catch(error) {
    if(error instanceof ChatGptSignInRequired) process.exit(75);
    const message=String(error);
    save(join(dir,"failed.json"),{ms:Date.now()-start,message});
    console.error(JSON.stringify({id,hours,message:message.slice(0,500)}));
    failed++;
    continue;
  }
  const ms=Date.now()-start;
  save(join(dir,"prepared.json"),{ms});
  const out=openSync(join(dir,"group.jsonl"),"wx",0o600),err=openSync(join(dir,"group.err"),"wx",0o600);
  const result=spawnSync(process.execPath,["--import","tsx",fileURLToPath(new URL("./story-simulation-cli.ts",import.meta.url)),
    "--matrix",...templateFlags],{
    stdio:["ignore",out,err],env:{...process.env,DB_PATH:join(dir,"table.sqlite"),STORY_ADVENTURE:undefined,
      STORY_PLAN_INPUT:undefined,STORY_PLAN_OUTPUT:undefined,STORY_PLAN_INPUTS:plan,STORY_MANIFEST_OUTPUT:join(dir,"schedule.json"),
      STORY_REPLAY_DIR:join(dir,"replays"),STORY_PARTY_SIZES:String(players),STORY_PROFILES:"cooperative",
      STORY_PARTIES:"balanced",STORY_COMBAT_SEEDS:"211",STORY_INPUT_MODE:"mixed",STORY_DIFFICULTY:"standard",
      STORY_ENDING:"open",STORY_PLAYER_TURNS:"100"}});
  closeSync(out);
  closeSync(err);
  console.log(JSON.stringify({id,hours,ms,status:result.status}));
  if(result.status===75) process.exit(75);
  if(result.status!==0) failed++;
}
process.exitCode=failed ? 1 : 0;
