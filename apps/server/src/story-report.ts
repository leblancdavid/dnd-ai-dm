import { z } from "zod";

const count = z.number().int().nonnegative();
const score = z.number().int().min(1).max(5);
const summary = z.object({
  turns:count, playerDecisions:count, partySize:count.positive(), reachedEnding:z.boolean(),
  scenario:z.string(), planHash:z.string().optional(),profile:z.string(), composition:z.string(), combatSeed:count,
  termination:z.string(), withinBudget:z.boolean().optional(), counts:z.record(z.string(),count),
  performance:z.object({routineActions:count,unresolvedRoutine:count,openActions:count}),
});
const beat = z.object({beat:z.string(),live:z.literal(true),durationMs:count,validatedMs:count.nullable(),requests:count});
const review = z.object({narration:score,coherence:score,npcConsistency:score,pacing:score,
  fairness:score,clarity:score,continuity:score,agency:score,spokenSolvability:score,
  payoff:score.optional(),intent:score.optional(),criticalContinuityErrors:z.array(z.string()).optional(),
  unpaidPromises:z.array(z.string()).optional()});
const listener = z.object({seat:z.string(),index:count,assessment:z.object({clarity:score,solvability:score.nullable()})});

/** Aggregate raw samples, never averages of per-adventure percentages or medians.
 * Matrix children write their own summary before the parent writes matrixRun. */
export function storyReport(logs:string[]) {
  const runs:z.infer<typeof summary>[] = [];
  const reviews:z.infer<typeof review>[] = [];
  const samples:z.infer<typeof beat>[] = [];
  const seats:z.infer<typeof listener>[] = [];
  let incomplete = 0, missingReviews = 0, missingListeners = 0, failedTrials = 0;
  let aidedTrials = 0, unaidedTrials = 0, unaidedSolves = 0;
  const configurations = new Set<string>();
  for (const log of logs) {
    const initial = runs.length;
    let turns = 0, reviewed = false, finished = false;
    const groups = new Map<number,Set<string>>();
    const trials = new Set<number>();
    for (const line of log.replace(/^\uFEFF/,"").split(/\r?\n/)) {
      if (!line.startsWith("{")) continue;
      const row = JSON.parse(line);
      if (row.beat) {
        samples.push(beat.parse(row));
        turns++;
      } else if (row.review) {
        reviews.push(review.parse(row.review));
        reviewed = true;
      } else if (row.seat) {
        const seat = listener.parse(row);
        seats.push(seat);
        const group = groups.get(seat.index) ?? new Set<string>();
        group.add(seat.seat);
        groups.set(seat.index,group);
      } else if (row.playable) {
        if (row.playable.hinted===true) aidedTrials++;
        if (row.playable.hinted===false) {
          unaidedTrials++;
          if (row.playable.solved && row.playable.tested) unaidedSolves++;
        }
        trials.add(row.playable.index);
        if (!row.playable.tested || !row.playable.solved) failedTrials++;
      } else if (row.termination) {
        const run = summary.parse(row);
        configurations.add(JSON.stringify([run.planHash ?? run.scenario,run.profile,run.composition,run.combatSeed,run.partySize]));
        runs.push(run);
        if (turns !== run.turns || row.gradingError) incomplete++;
        if (!reviewed) missingReviews++;
        if (!groups.size || groups.size !== trials.size ||
            [...groups].some(([index,g]) => g.size !== run.partySize || !trials.has(index))) missingListeners++;
        finished = true;
        turns = 0;
        reviewed = false;
        groups.clear();
        trials.clear();
      } else if (row.matrixRun) {
        if (!finished) incomplete++;
        finished = false;
      }
    }
    if (turns || reviewed || groups.size || runs.length === initial) incomplete++;
  }
  const durations = samples.map(s=>s.durationMs).sort((a,b)=>a-b);
  const n = durations.length;
  const ratio = (a:number,b:number) => b ? a/b : null;
  const average = (key:Exclude<keyof z.infer<typeof review>,"criticalContinuityErrors"|"unpaidPromises">) => {
    const scores = reviews.flatMap(r=>r[key] ?? []);
    return ratio(scores.reduce((sum,r)=>sum+r,0),scores.length);
  };
  const total = (key:keyof z.infer<typeof summary>["performance"]) => runs.reduce((sum,r)=>sum+r.performance[key],0);
  const violations = runs.reduce((sum,r)=>sum+Object.values(r.counts).reduce((a,b)=>a+b,0),0);
  const lowSeats = seats.filter(s=>s.assessment.clarity<4 || (s.assessment.solvability ?? 0)<4).length;
  const metrics = {
    adventures:runs.length, distinctConfigurations:configurations.size, turns:n, incomplete, missingReviews, missingListeners, violations,
    validation:ratio(samples.filter(s=>s.validatedMs!==null).length,n),
    localOrSingle:ratio(samples.filter(s=>s.requests<2).length,n),
    unresolvedRoutine:ratio(total("unresolvedRoutine"),total("routineActions")),openActions:total("openActions"),
    concluded:ratio(runs.filter(r=>r.reachedEnding).length,runs.length),
    simulatedWithinBudget:ratio(runs.filter(r=>r.reachedEnding && r.withinBudget).length,runs.length),
    medianMs:n ? (durations[Math.floor((n-1)/2)]+durations[Math.floor(n/2)])/2 : null,
    p95Ms:durations[Math.ceil(n*.95)-1] ?? null,
    narration:average("narration"),coherence:average("coherence"),npcConsistency:average("npcConsistency"),
    pacing:average("pacing"),fairness:average("fairness"),clarity:average("clarity"),
    continuity:average("continuity"),agency:average("agency"),spokenSolvability:average("spokenSolvability"),
    listenerTrials:seats.length,lowSeats,failedTrials,aidedTrials,unaidedTrials,unaidedSolveRate:ratio(unaidedSolves,unaidedTrials),
    payoff:average("payoff"),intent:average("intent"),
    criticalContinuityErrors:reviews.flatMap(r=>r.criticalContinuityErrors ?? []).length,
    forgottenPromises:reviews.flatMap(r=>r.unpaidPromises ?? []).length,
    incompleteAudits:reviews.filter(r=>!r.criticalContinuityErrors || !r.unpaidPromises).length,
    unfinishedEndings:runs.filter(r=>r.reachedEnding && r.performance.openActions>0).length,
  };
  const checks = {
    coverage:configurations.size>=100 && !incomplete && !missingReviews && !missingListeners && !metrics.incompleteAudits &&
      (["scenario","profile","composition","combatSeed","partySize"] as const).every(key=>new Set(runs.map(r=>r[key])).size>1),
    validation:(metrics.validation ?? 0)>=.995 && !violations,
    routine:(metrics.unresolvedRoutine ?? 1)<.01,
    conclusions:(metrics.concluded ?? 0)>=.95 && (metrics.simulatedWithinBudget ?? 0)>=.9 && !metrics.unfinishedEndings,
    quality:!metrics.criticalContinuityErrors && !metrics.forgottenPromises &&
       (metrics.narration ?? 0)>=4.5 && (metrics.coherence ?? 0)>=4.5 &&
      (metrics.npcConsistency ?? 0)>=4 && (metrics.pacing ?? 0)>=4 &&
       reviews.every(r=>r.agency>=4 && r.continuity>=4 && (r.payoff ?? 0)>=4 && (r.intent ?? 0)>=4),
    puzzles:!!seats.length && !lowSeats && !failedTrials && !missingListeners &&
      (metrics.fairness ?? 0)>=4 && (metrics.clarity ?? 0)>=4 && (metrics.spokenSolvability ?? 0)>=4,
    speed:(metrics.medianMs ?? Infinity)<3000 && (metrics.p95Ms ?? Infinity)<8000 && (metrics.localOrSingle ?? 0)>.9,
  };
  return {metrics,checks,simulationPassed:Object.values(checks).every(Boolean)};
}
