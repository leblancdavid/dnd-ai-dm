import { z } from "zod";
import { storyReport } from "./story-report";

// Match the scheduled inputs, never the subset of games that finished.
const label=z.string().min(1);
const trial=z.object({
  runId:z.uuid(),planHash:z.string().regex(/^[a-f0-9]{64}$/),profile:label,composition:label,
  seed:label,partySize:z.number().int().positive(),level:z.number().int().positive(),
  hours:z.number().int().positive(),difficulty:label,inputMode:label,decisionLimit:z.number().int().positive(),
  storyLanguage:label.optional(),mode:label,model:label,playerModel:label.optional(),graderModel:label.optional(),
  flags:z.array(label),
  evaluationVersion:z.number().int().positive().optional(),
  goal:z.enum(["open","abandoned","failed","partial"]).optional(),
  scenarioHash:z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
type Trial=z.infer<typeof trial>;
function key({runId,...settings}:Trial) {
  return JSON.stringify(settings);
}

export function scheduledResults(manifest:unknown,log:string) {
  const schedule=z.array(trial).nonempty().parse(manifest);
  const ids=new Map(schedule.map(t=>[t.runId,t]));
  if(ids.size!==schedule.length) throw new Error("Duplicate scheduled run ID");
  const seen=new Set<string>(),revisions=new Set<string>();
  const lines=log.replace(/^\uFEFF/,"").trimEnd().split(/\r?\n/);
  let active:string|undefined;
  for(const [index,line] of lines.entries()) {
    if(!line.startsWith("{")) continue;
    let row;
    try { row=JSON.parse(line); }
    catch(error) {
      if(index===lines.length-1) break;
      throw error;
    }
    if(row.runId && !ids.has(row.runId)) throw new Error("Unscheduled event");
    if(row.runId) {
      active??=row.runId;
      if(active!==row.runId || seen.has(row.runId)) throw new Error("Interleaved children");
      const planned=ids.get(row.runId)!;
      if(row.planHash!==planned.planHash) throw new Error("Event plan mismatch");
      if(row.start) {
        const s=row.start,e=s.evaluation;
        if(s.profile!==planned.profile || s.composition!==planned.composition || s.seats?.length!==planned.partySize ||
            s.inputMode!==planned.inputMode || s.combatSeed!==Number(planned.seed) || s.difficulty!==planned.difficulty ||
            s.level!==planned.level || s.hours!==planned.hours || s.scenarioHash!==planned.scenarioHash ||
            s.goal!==planned.goal || e?.decisionLimit!==planned.decisionLimit || e.mode!==planned.mode ||
            e.configuredModel!==planned.model || e.storyLanguage!==planned.storyLanguage ||
            (planned.evaluationVersion ?? 3)!==(e.version ?? 3) ||
            (e.playerOverride ?? undefined)!==planned.playerModel || (e.graderOverride ?? undefined)!==planned.graderModel ||
            !!e.intentAudit!==planned.flags.includes("--intent-audit") || !!e.repeatGrade!==planned.flags.includes("--repeat-grade"))
          throw new Error("Child settings differ from schedule");
        revisions.add(s.revision);
      }
    }
    if(!row.matrixRun) continue;
    const recorded=trial.parse(row.matrixRun);
    const expected=ids.get(recorded.runId);
    if(!expected || active && active!==recorded.runId || seen.has(recorded.runId) || key(expected)!==key(recorded))
      throw new Error("Duplicate, unscheduled or mismatched child");
    active=undefined;
    if(row.matrixRun.dirty!==false || !/^[a-f0-9]{40}$/.test(row.matrixRun.revision))
      throw new Error("Comparison requires a clean revision");
    revisions.add(row.matrixRun.revision);
    seen.add(recorded.runId);
  }
  if(revisions.size>1) throw new Error("Mixed revisions within one arm");
  const {diagnostics}=storyReport([log]).metrics;
  const byId=new Map(diagnostics.map(d=>[d.runId,d]));
  if(byId.size!==diagnostics.length) throw new Error("Duplicate summary");
  return {revision:[...revisions][0] ?? null,rows:schedule.map(t=>{
    const d=seen.has(t.runId) ? byId.get(t.runId) : undefined;
    if(d?.planHash && d.planHash!==t.planHash) throw new Error("Summary plan mismatch");
    return {trial:t,diagnosis:d};
  })};
}

export function compareScheduled(a:ReturnType<typeof scheduledResults>,b:ReturnType<typeof scheduledResults>) {
  if(a.rows.length!==b.rows.length) throw new Error("Different schedule sizes");
  const prior=new Set(a.rows.map(r=>r.trial.runId));
  const pairs=a.rows.map(({trial,diagnosis:left},i)=>{
    const {trial:other,diagnosis:right}=b.rows[i];
    if(key(trial)!==key(other) || prior.has(other.runId)) throw new Error(`Unmatched trial ${i+1}`);
    return {baseline:trial.runId,candidate:other.runId,left,right};
  });
  function transitions(metric:"gameVerified"|"clean"|"severe") {
    const counts={both:0,baselineOnly:0,candidateOnly:0,neither:0,unknown:0};
    for(const {left,right} of pairs) {
      const x=left?.[metric],y=right?.[metric];
      if(x==null || y==null) counts.unknown++;
      else if(x) counts[y?"both":"baselineOnly"]++;
      else counts[y?"candidateOnly":"neither"]++;
    }
    return counts;
  }
  return {scheduled:pairs.length,revisions:[a.revision,b.revision],
    verified:transitions("gameVerified"),clean:transitions("clean"),severe:transitions("severe"),pairs};
}
