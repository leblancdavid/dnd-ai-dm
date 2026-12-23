import { z } from "zod";
import { CampaignDifficultySchema, EncounterLayoutSchema } from "@dnd/shared";
import { missionBrief, missionProgress } from "@dnd/rules-engine";
import { missionReceipt } from "./story-roster";
import { followThrough } from "./story-intent";
import { journalHash } from "./story-restart";
import { passageGrant } from "./story-route";
import { accessAppeal, inspectionAppeal, matchesPreparedRequest } from "./story-passage";
import { auditCounts } from "./story-intent-audit";
import { quotaExit, transportExit } from "./provider-interruption";

const count = z.number().int().nonnegative();
const score = z.number().int().min(1).max(5);
const summary = z.object({
  difficulty:CampaignDifficultySchema.optional(),
  turns:count, playerDecisions:count, partySize:count.positive(), reachedEnding:z.boolean(),
  scenario:z.string(), planHash:z.string().optional(),profile:z.string(), composition:z.string(), combatSeed:count,
  termination:z.string(), withinBudget:z.boolean().optional(), counts:z.record(z.string(),count),
  targetMinutes:count.optional(),level:count.optional(),
  performance:z.object({routineActions:count,unresolvedRoutine:count,openActions:count,elapsedSessionMs:count.optional()}),
});
const beat = z.object({beat:z.string(),live:z.literal(true),durationMs:count,validatedMs:count.nullable(),requests:count});
const result = z.object({action:count,status:z.enum(["success","failure","resolved","blocked","attempted",
  "deferred","partial","denied","pending-effect","abandoned"])});
function latency(samples:z.infer<typeof beat>[]) {
  const ms=samples.map(s=>s.durationMs).sort((a,b)=>a-b);
  const n=ms.length;
  return {turns:n,medianMs:n ? (ms[Math.floor((n-1)/2)]+ms[Math.floor(n/2)])/2 : null,
    p95Ms:ms[Math.ceil(n*.95)-1] ?? null};
}
const review = z.object({narration:score,coherence:score,npcConsistency:score,pacing:score,
  participation:score.optional(),engagement:score.optional(),uncertainty:score.optional(),unsupportedFacts:z.array(z.string()).optional(),
  fairness:score,clarity:score,continuity:score,agency:score,spokenSolvability:score,
  payoff:score.optional(),intent:score.optional(),criticalContinuityErrors:z.array(z.string()).optional(),
  unpaidPromises:z.array(z.string()).optional(),spoilers:z.array(z.string()).optional()});
const listener = z.object({seat:z.string(),index:count,assessment:z.object({clarity:score,solvability:score.nullable()})});
const line=z.string().trim().min(1);
const heard=z.array(line).min(1);
const edge=z.object({from:line,to:line});
const trace=z.array(z.object({runId:z.uuid(),planHash:z.string().regex(/^[a-f0-9]{64}$/),ordinal:count,
  start:z.object({difficulty:CampaignDifficultySchema.optional(),scenario:line,seats:heard,heroes:heard,revision:line,combatSeed:count,profile:line,composition:line,
    evaluation:z.object({version:count.optional()}).optional(),missionGoal:line.optional(),
    map:z.object({opening:line,areas:z.array(z.object({id:line,name:line})),routes:z.array(edge),encounters:heard,
       passageTerms:z.array(edge.extend({encounter:count,defenders:line,preparedSetup:line.optional(),approach:line.optional()})).optional(),
       localStations:z.array(z.object({encounter:count,station:count,prerequisite:count})).optional(),
      summons:z.array(z.object({encounter:count,station:count})).optional()}).optional(),
    encounters:z.array(count).min(1).optional(),hours:count.min(1).max(4),level:count.min(1).max(20)}).optional(),
  speech:z.object({content:line,privateTo:heard.optional(),publicQuestion:line.optional(),addressed:z.record(line,line)}).optional(),
  sessionEndMs:count.optional(),openIds:z.array(line).optional(),privateTo:heard.optional(),hintIndex:count.optional(),
  reconnected:heard.optional(),messages:count.optional(),
  saving:z.uuid().optional(),restored:z.uuid().optional(),stateHash:line.optional(),
  receipts:z.array(z.object({seat:line,digest:line})).optional(),
  startedMs:count.optional(),finishedMs:count.optional(),durationMs:count.optional(),requestTimes:z.array(count).optional(),
  requests:count.optional(),validatedMs:count.nullable().optional(),checks:z.array(z.object({seat:line,skill:line,success:z.boolean(),challenge:line.nullish()})).optional(),
  freeze:z.object({index:count,heard,hinted:z.boolean(),seats:z.array(z.object({seat:line,heard}))}).optional(),
  committed:count.optional(),settledStation:count.optional(),index:count.optional(),fight:line.optional(),
  earnedFinaleId:line.optional(),
  finale:z.object({route:count,proof:z.object({actionId:line,playerId:line,quote:line})}).optional(),
  travel:edge.extend({carried:z.array(line).optional()}).optional(),passage:edge.extend({encounter:count,station:count.optional(),grant:z.object({actionId:line,playerId:line,quote:line,witnesses:heard}).optional()}).optional(),
  turn:count.optional(),seatId:line.optional(),player:z.object({action:line,kind:line,destination:z.string().nullish()}).optional(),
  beat:line.optional(),text:line.optional(),submissions:z.array(z.object({id:line,seat:line,text:line,planned:z.boolean()})).optional(),
  outcomes:z.array(z.object({action:count,quote:line,status:line})).optional(),
  battle:line.optional(),difficulty:CampaignDifficultySchema.optional(),encounterIndex:count.optional(),rounds:count.optional(),combatSeed:count.optional(),
  exchanges:heard.optional(),transitions:z.array(z.object({actor:line,target:line,before:count,after:count,reaction:z.boolean()})).optional(),
  missionStart:EncounterLayoutSchema.optional(),
  rescues:z.array(z.object({actor:line,round:count.positive(),taskId:line,at:count})).optional(),
  objective:z.object({subject:line,quote:line,byRound:count,result:z.enum(["saved","partial","lost"]),done:count,total:count}).optional(),
  turns:z.union([count,z.array(z.object({hero:line,round:count,changes:z.array(line),canAct:z.boolean().optional()}))]).optional(),
  contributions:z.array(z.object({hero:line,turns:count,hp:count,actionOpportunities:count.optional()})).optional(),
  ending:line.optional(),reachedEnding:z.boolean().optional(),quest:line.optional(),
  host:line.optional(),concession:line.optional(),
  checkpoint:z.object({stage:line,evidence:line,route:count.optional(),partial:z.boolean().optional()}).optional(),
  review:z.object({}).optional(),seat:line.optional(),heard:heard.optional(),
  playable:z.object({index:count,hinted:z.boolean(),heard,log:z.array(z.object({command:line,response:line,kind:line.optional(),committed:z.boolean().optional(),
    locked:z.boolean().optional(),evidence:line.optional()})).min(2)}).optional(),
  termination:line.optional(),
}));

// Older logs remain useful for diagnostics. Certification requires the events
// themselves, in order, even when every counter in the summary agrees.
function verifiedTrace(data:z.infer<typeof trace>|undefined,run:z.infer<typeof summary>,
  scope:"release"|"game"="release", cursor?:{ordinal:number}) {
  const start=data?.[0]?.start;
  if (!data || !start || start.scenario!==run.scenario || start.profile!==run.profile ||
      start.composition!==run.composition || start.combatSeed!==run.combatSeed || start.difficulty!==run.difficulty ||
      new Set(start.heroes).size!==run.partySize || start.heroes.length!==run.partySize ||
      new Set(start.seats).size!==run.partySize || start.seats.length!==run.partySize) return;
  if (run.targetMinutes!==start.hours*60 || run.level!==start.level) return;
  let decisions=0, battle="", ended=false, reviewed=false, elapsed=0, stopped=false;
  const publicLines:string[]=[];
  const bySeat=new Map(start.seats.map(id=>[id,[] as string[]]));
  const delivered=new Map(start.seats.map(id=>[id,[] as string[]]));
  const saves=new Set<string>();
  let speechCount=0;
  let expectedBattle:string[]=[];
  let encounter=0;
  const map=start.map;
  const settledStations=new Set<number>();
  const stationSites=new Map<number,{area:string;ordinal:number}>();
  const summons=new Map(map?.summons?.map(s=>[s.encounter,s.station]));
  if (summons.size!==(map?.summons?.length ?? 0) ||
      [...summons.keys()].some(index=>!start.encounters?.slice(0,-1).includes(index) || !map?.encounters[index])) return;
  let location=map?.opening;
  if (start.encounters && new Set(start.encounters).size!==start.encounters.length) return;
  const hints=new Set<number>();
  let pending:typeof data[number]|undefined;
  let concession:string|undefined;
  const snapshots=new Map<number,NonNullable<typeof data[number]["freeze"]>>();
  const trials=new Set<number>();
  const same=(a?:string[],b?:string[])=>!!a && !!b && a.length===b.length && a.every((v,i)=>b[i]===v);
  const results=new Map<string,{seat:string;quote:string}>();
  const submitted=new Map<string,string>();
  const acting=new Set<string>();
  for (const [i,r] of data.entries()) {
    if (cursor) cursor.ordinal=i;
    if (r.ordinal!==i || r.runId!==data[0].runId || r.planHash!==run.planHash || i && r.start ||
        r.termination && i!==data.length-1 || ended && (r.beat || r.player || r.battle)) return;
    if (r.speech) {
      const s=r.speech;
      if (expectedBattle.length && (s.privateTo || s.content!==expectedBattle.shift())) return;
      const audience=s.privateTo ?? start.seats;
      if (stopped || s.privateTo && s.publicQuestion || audience.some(id=>!bySeat.has(id)) ||
          Object.keys(s.addressed).some(id=>!audience.includes(id)) ||
          pending && (pending.text!==s.content || !same(pending.privateTo ?? [],s.privateTo ?? []))) return;
      pending=undefined;
      speechCount++;
      for (const id of audience) delivered.get(id)!.push(s.content);
      if (!s.privateTo) publicLines.push(s.content,...s.publicQuestion ? [s.publicQuestion] : []);
      for (const id of audience) bySeat.get(id)!.push(s.content,...s.addressed[id] ? [s.addressed[id]] : []);
    }
    if (r.saving) {
      if (ended || stopped || pending || !speechCount || !decisions || saves.has(r.saving) ||
          !/^[a-f0-9]{64}$/.test(r.stateHash ?? "") || data[i+1]?.restored!==r.saving) return;
      saves.add(r.saving);
    }
    if (r.reconnected || r.restored || r.receipts) {
      if (!r.restored || data[i-1]?.saving!==r.restored || data[i-1].stateHash!==r.stateHash ||
          r.messages!==speechCount || !same(r.reconnected,start.seats) || r.receipts?.length!==start.seats.length ||
          start.seats.some((id,j)=>r.receipts![j].seat!==id || r.receipts![j].digest!==journalHash(delivered.get(id)))) return;
    }
    if (r.sessionEndMs!==undefined) {
      if (!ended || stopped || pending || expectedBattle.length || r.sessionEndMs<elapsed || r.sessionEndMs!==run.performance.elapsedSessionMs ||
          r.openIds?.length!==run.performance.openActions || run.withinBudget!==(r.sessionEndMs<=start.hours*3600000)) return;
      stopped=true;
    }
    if (r.player) {
      if (battle==="defeat") return;
      if (r.turn!==decisions++ || !r.seatId || !start.seats.includes(r.seatId)) return;
      if (acting.size && (r.player.kind!=="act" || acting.has(r.seatId))) return;
      if (r.player.kind==="act") acting.add(r.seatId);
      else submitted.clear();
      submitted.set(r.seatId,r.player.action);
    }
    if (r.host || r.concession) {
      const prior=data[i-1];
      if (concession || !r.host || !r.concession || prior?.player?.kind!=="concede" ||
          prior.seatId!==r.seatId || prior.player.action!==r.concession) return;
      concession=r.host;
    }
    if (r.freeze) {
      const f=r.freeze;
      if (pending || !same(publicLines,f.heard) || f.hinted!==hints.has(f.index) ||
          f.seats.some(s=>!same(bySeat.get(s.seat),s.heard)) ||
          snapshots.has(f.index) || data[i+1]?.committed!==f.index || !data[i+1].beat ||
          f.seats.length!==run.partySize || !start.seats.every(s=>f.seats.some(entry=>entry.seat===s))) return;
      snapshots.set(f.index,f);
    }
    if (r.beat) {
      if (pending || !r.checks || !r.requestTimes || r.startedMs===undefined || r.finishedMs===undefined ||
          r.startedMs<elapsed || r.finishedMs-r.startedMs!==r.durationMs || r.validatedMs!==r.durationMs ||
          r.requestTimes.length!==r.requests || r.requestTimes.some((v,j)=>v<(r.requestTimes![j-1] ?? r.startedMs!) || v>r.finishedMs!)) return;
      elapsed=r.finishedMs;
      pending=r;
      if (!r.privateTo && r.hintIndex!==undefined && r.hintIndex!==r.committed) hints.add(r.hintIndex);
      if (!r.text || !r.submissions?.length || r.submissions.length!==r.outcomes?.length ||
          new Set(r.submissions.map(s=>s.seat)).size!==r.submissions.length ||
          new Set(r.submissions.map(s=>s.id)).size!==r.submissions.length ||
          [...acting].some(id=>!r.submissions!.some(s=>s.seat===id)) ||
          r.submissions.some(s=>submitted.get(s.seat)!==s.text) ||
          r.outcomes.some(o=>!r.text!.replace(/[*_`]/g,"").replace(/\s+/g," ").includes(o.quote.replace(/\s+/g," ")))) return;
      if (r.committed!==undefined && data[i-1]?.freeze?.index!==r.committed) return;
      if (r.settledStation!==undefined) {
        settledStations.add(r.settledStation);
        if (location) stationSites.set(r.settledStation,{area:location,ordinal:r.ordinal});
      }
      if (r.checks.some(c=>{
            const action=r.submissions!.findIndex(s=>s.seat===c.seat);
            return action<0 || r.outcomes!.find(o=>o.action===action)?.status!==(c.success ? "success" : "failure");
          }) || r.submissions.some((s,j)=>s.planned && !r.checks!.some(c=>c.seat===s.seat) &&
            r.outcomes!.find(o=>o.action===j)?.status!=="blocked") ||
          new Set(r.checks.map(c=>c.seat)).size!==r.checks.length ||
          r.privateTo && (r.privateTo.length>=start.seats.length || r.submissions.some(s=>!r.privateTo!.includes(s.seat)))) return;
      if (battle==="victory") for (const o of r.outcomes) {
        const s=r.submissions[o.action];
        if (!s) return;
        if (["resolved","success"].includes(o.status)) results.set(s.id,{seat:s.seat,quote:o.quote});
      }
      submitted.clear();
      acting.clear();
    }
    if (r.travel || r.passage) {
      const path=r.travel ?? r.passage!;
      const destination=map?.areas.find(a=>a.id===path.to);
      if (!map || !destination || ended || battle && r.passage || path.from!==location ||
          !map.routes.some(e=>e.from===location && e.to===path.to || e.to===location && e.from===path.to)) return;
      if (r.travel) {
        const choice=data[i-1]?.player;
        if (choice?.kind!=="travel" || choice.destination!==destination.name || r.beat || r.battle) return;
        const carried=r.travel.carried;
        if (carried?.length) {
          const names=carried.join(" and ");
          const speech=data[i+1]?.speech;
          const mover=start.heroes[start.seats.indexOf(data[i-1].seatId!)];
          if (carried.includes(mover) || new Set(carried).size!==carried.length || carried.some(name=>!start.heroes.includes(name)) ||
              choice.action.replace(/[.!]$/,"").toLowerCase()!==`Carry ${names} to ${destination.name}`.toLowerCase() ||
              !speech || speech.privateTo || !speech.content.includes(` to ${destination.name}, carrying ${names}.`)) return;
        } else if (data[i+1]?.speech?.content.includes(` to ${destination.name}, carrying `)) return;
        location=path.to;
      }
      if (r.passage) {
        const {grant,encounter:index,from,to}=r.passage;
        if (!start.encounters || start.encounters[encounter]!==index || encounter>=start.encounters.length-1 ||
            !map.encounters[index] || from!==path.from || to!==path.to || r.privateTo) return;
        if (r.passage.station!==undefined) {
          const local=map.localStations?.filter(s=>s.encounter===index);
          const site=stationSites.get(r.passage.station);
          if (grant || !r.travel || local?.length!==1 || local[0].station!==r.passage.station ||
              !site || site.area!==from || (stationSites.get(local[0].prerequisite)?.ordinal ?? Infinity)>=site.ordinal ||
              from!==map.encounters[index] ||
              to!==map.encounters[start.encounters.at(-1)!] || from===to) return;
        } else if (grant) {
          const j=r.submissions?.findIndex(s=>s.id===grant.actionId && s.seat===grant.playerId) ?? -1;
          const roll=r.checks?.find(c=>c.seat===grant.playerId);
          if (r.travel || r.privateTo || !r.beat || from!==map.encounters[index] || j<0 || !same(grant.witnesses,start.seats) ||
              roll?.skill!=="persuasion" || !roll.success ||
              !r.outcomes?.some(o=>o.action===j && o.quote===grant.quote && o.status==="success")) return;
          const intent=r.submissions![j].text;
          const bound=roll.challenge===`passage:${index}:${grant.actionId}`;
          const terms=map.passageTerms?.find(t=>t.encounter===index && t.from===from && t.to===to);
          // Listener orientation, healing and terrain context leave passage rules unchanged.
          const evaluation=start.evaluation?.version;
          const version=evaluation===10 || evaluation===11 || evaluation===12 ? 9 :
            evaluation===14 || evaluation===15 ? 13 : evaluation;
          if ((version===7 || version===8 || version===9 || version===13) && terms?.preparedSetup &&
              (accessAppeal(intent,version) || inspectionAppeal(intent))) {
            const actor=start.heroes[start.seats.indexOf(grant.playerId)];
            if (!bound || !actor || !matchesPreparedRequest(intent,terms.defenders,destination.name,terms.preparedSetup,version,terms.approach) ||
                grant.quote!==`${actor} asks the ${terms.defenders} for passage. The ${terms.defenders} agree to let the party through.`) return;
          } else {
            const role=passageGrant(intent,grant.quote,destination.name,bound);
            if (!role || roll.challenge?.startsWith("passage:") &&
                (!bound || !map.passageTerms?.some(t=>t.encounter===index && t.from===from && t.to===to &&
                  t.defenders===`${role.toLowerCase()}s`))) return;
          }
        } else if (!r.travel || [from,to].includes(map.encounters[index]) || to!==map.encounters[start.encounters.at(-1)!]) return;
        encounter++;
      }
    }
    if (r.battle) {
      if (r.battle==="defeat" && r.contributions?.some(c=>c.hp>0)) return;
      if (map && map.encounters[r.encounterIndex!]!==location) return;
      if (map && start.encounters) {
        while (encounter<start.encounters.length-1) {
          const index=start.encounters[encounter], station=summons.get(index);
          if (station===undefined || settledStations.has(station)) break;
          if (r.encounterIndex!==start.encounters.at(-1) || map.encounters[index]===location) return;
          encounter++;
        }
      }
      const turns=r.turns;
      if (expectedBattle.length || !Array.isArray(turns) || !turns.length || !r.transitions?.length || !r.exchanges ||
          turns.some((t,j)=>t.round<(turns[j-1]?.round ?? 1) || t.round>r.rounds!) ||
          r.contributions?.some(c=>turns.filter(t=>t.hero===c.hero).length!==c.turns ||
            (c.actionOpportunities!==undefined || turns.some(t=>t.canAct!==undefined)) &&
            (turns.some(t=>t.canAct===undefined) || c.actionOpportunities!==turns.filter(t=>t.hero===c.hero && t.canAct).length)) ||
          r.transitions.some(t=>(t.before>0)===(t.after>0))) return;
      expectedBattle=r.transitions.map(t=>`${t.reaction ? "As the reaction resolves" : `During ${t.actor}’s turn`}, ${t.target} ${t.after ? "regains consciousness" : "falls"}.`);
      // The journal speaks the briefing before any exchanges. Rebuild each
      // task from the initial layout and a legal hero turn, in spoken order.
      // Release and game verification may both replay the same journal.
      // Completing a task here must not mutate the second replay's start.
      const layout=r.missionStart && structuredClone(r.missionStart);
      const goal=r.encounterIndex===start.encounters?.at(-1) ? start.missionGoal : undefined;
      if(goal!==layout?.mission?.goal) return;
      const brief=missionBrief({layout,round:1});
      if(layout) {
        if(!brief || !r.rescues || !r.rounds || layout.tasks?.some(t=>t.completed)) return;
        let last=-1;
        const actors=new Set<string>();
        for(const action of r.rescues) {
          const task=layout.tasks?.find(t=>t.id===action.taskId);
          if(!task || task.completed || !layout.mission?.taskIds.includes(task.id) ||
              action.round>layout.mission.byRound || action.at<=last || action.at>expectedBattle.length ||
              actors.has(action.actor) || !start.heroes.includes(action.actor) ||
              !turns.some(t=>t.hero===action.actor && t.canAct && t.round===action.round)) return;
          task.completed=true;
          actors.add(action.actor);
          last=action.at;
          expectedBattle.splice(last,0,`${action.actor} completes a task: ${task.name}.`);
        }
        const m=missionProgress({layout,round:r.rounds},true)!;
        const o=r.objective;
        if(r.battle==="victory" ? !o || o.subject!==m.goal || o.result!==m.result ||
          o.done!==m.done || o.total!==m.total || o.byRound!==m.byRound ||
          o.quote!==missionReceipt(m.goal,m.result) : !!o) return;
      } else if(r.objective || r.rescues) return;
      if(!same(r.exchanges,expectedBattle)) return;
      // Older journals spoke the combat panel instructions before the fight.
      if(brief && data[i+1]?.speech?.content===brief) expectedBattle.unshift(brief);
      if(r.objective) expectedBattle.push(r.objective.quote);
      if (battle || start.encounters?.[encounter]!==r.encounterIndex ||
          !r.rounds || !r.seatId || !r.fight || data[i-1]?.player?.kind!=="fight" ||
          data[i-1].seatId!==r.seatId || submitted.get(r.seatId)!==r.fight ||
          r.combatSeed!==run.combatSeed || r.difficulty!==run.difficulty || r.contributions?.length!==run.partySize ||
          !start.heroes.every(hero=>r.contributions!.some(c=>c.hero===hero)) ||
          !r.contributions.some(c=>c.turns) || !["victory","defeat"].includes(r.battle)) return;
      encounter++;
      if (!start.encounters || encounter===start.encounters.length || r.battle==="defeat") battle=r.battle;
      submitted.clear();
    }
    if (r.ending && !r.termination) {
      const spoken=data[i+1]?.speech;
      if (ended || pending || expectedBattle.length || acting.size || !r.text || !r.reachedEnding ||
          spoken?.content!==r.text || spoken.privateTo || data[i+2]?.sessionEndMs===undefined || r.checkpoint?.stage!=="resolved" ||
          r.quest!==(r.ending==="partial" ? "failed" : r.ending) || !!r.checkpoint.partial!==(r.ending==="partial")) return;
      if (concession) {
        const command=r.ending==="partial" ? "End the quest with partial success" : r.ending==="failed" ?
          "End the quest in failure" : r.ending==="abandoned" ? "Abandon the quest" : undefined;
        if (concession!==command || run.termination!==r.ending || !r.text.includes(r.checkpoint.evidence)) return;
      } else if (r.ending==="completed" ? battle!=="victory" || r.checkpoint.route===undefined || run.termination!=="completed" :
          r.ending!=="failed" || battle!=="defeat" || run.termination!=="defeat" ||
          r.finale || r.checkpoint.route!==undefined || !r.text.includes(r.checkpoint.evidence)) return;
      const proof=r.finale?.proof;
      const result=proof && results.get(proof.actionId);
      if (r.ending==="completed" && (!result || !proof || r.finale?.route!==r.checkpoint.route ||
          result.seat!==proof.playerId || result.quote!==proof.quote ||
          !proof.quote.includes(r.checkpoint.evidence) && !r.text.includes(r.checkpoint.evidence))) return;
      ended=true;
    }
    if (r.review) {
      if (!ended || !stopped || reviewed) return;
      reviewed=true;
    }
    // Post-game experiments cannot establish or invalidate a witnessed ending.
    // Still check their event envelopes and the entire original release trace.
    if (scope==="game") continue;
    if (r.seat && (!reviewed || r.index===undefined ||
        !same(snapshots.get(r.index)?.seats.find(s=>s.seat===r.seat)?.heard,r.heard))) return;
    if (r.playable) {
      const attempts=r.playable.log;
      const last=attempts.at(-1)!;
      const f=snapshots.get(r.playable.index);
      const first=attempts.findIndex(a=>a.committed);
      const explanation=attempts[first]?.evidence;
      if (!reviewed || !f || !same(f.heard,r.playable.heard) || f.hinted!==r.playable.hinted ||
          last.kind!=="solved" || !last.committed || !explanation || /^guess[.!]?$/i.test(explanation) ||
          !attempts.slice(0,first).some(a=>a.kind==="test" && a.locked===false && a.committed===false) ||
          attempts.slice(0,-1).some(a=>a.kind==="solved" || a.kind==="bypassed" || a.locked)) return;
      trials.add(f.index);
    }
  }
  if ((scope==="game" || trials.size===snapshots.size && reviewed) &&
      decisions===run.playerDecisions && run.reachedEnding && ended && stopped)
    return {id:data[0].runId,revision:start.revision};
}

// Descriptive only: a single loss says nothing about the quality of a game.
const victoryTargets:Record<z.infer<typeof CampaignDifficultySchema>,readonly [number,number]>={
  story:[.95,1],standard:[.8,.9],challenging:[.65,.8],
};
const qualityTargets = {
  narration:4.5, coherence:4.5, npcConsistency:4, pacing:4, participation:4,
  engagement:4, uncertainty:4, fairness:4, clarity:4, continuity:4, agency:4,
  spokenSolvability:4, payoff:4, intent:4,
};
type QualityKey=keyof typeof qualityTargets;
const qualityKeys=Object.keys(qualityTargets) as QualityKey[];
type Session={
  attempt:number; runId?:string; planHash?:string; profile:string; composition:string; combatSeed:number;
  scores:Partial<Record<QualityKey,number>>;
  fulfillment:number|null; suggestionFulfillment:number|null; medianMs:number|null;
};

// A long session gets the same weight as a short one here. Keep the pooled
// turn and action metrics below for throughput and validation checks.
function sessionConsistency(sessions:Session[],attempts:number) {
  function spread(raw:(number|null|undefined)[],meets:(n:number)=>boolean) {
    const values=raw.filter((n):n is number=>n!=null).sort((a,b)=>a-b);
    const n=values.length;
    const mean=n ? values.reduce((sum,x)=>sum+x,0)/n : null;
    const met=values.filter(meets).length;
    const groups=new Map<string,number[]>();
    raw.forEach((v,i)=>{
      const id=sessions[i].planHash;
      if(!id || v==null) return;
      if(!groups.has(id)) groups.set(id,[]);
      groups.get(id)!.push(v);
    });
    const repeated=[...groups.values()].filter(g=>g.length>=2);
    const means=repeated.map(g=>g.reduce((a,b)=>a+b,0)/g.length);
    const center=means.reduce((a,b)=>a+b,0)/means.length;
    // Equal plan weight, then equal weight per session within each plan.
    const variance={repeatedPlans:means.length,sessions:repeated.flat().length,
      withinPlanSD:means.length ? Math.sqrt(repeated.reduce((sum,g,i)=>
        sum+g.reduce((a,b)=>a+(b-means[i])**2,0)/g.length,0)/means.length) : null,
      betweenPlanSD:means.length>1 ? Math.sqrt(means.reduce((sum,v)=>sum+(v-center)**2,0)/means.length) : null};
    return {measured:n,missing:attempts-n,mean,median:n ? (values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2 : null,
      min:values[0] ?? null,max:values.at(-1) ?? null,variance,
      populationSD:mean===null ? null : Math.sqrt(values.reduce((sum,x)=>sum+(x-mean)**2,0)/n),
      p10:n>=10 ? values[Math.ceil(n*.1)-1] : null,
      p90:n>=10 ? values[Math.ceil(n*.9)-1] : null,
      met,metRate:n ? met/n : null};
  }
  const severe=sessions.flatMap(({scores,attempt,runId,profile,composition,combatSeed})=>{
    const low=qualityKeys.filter(k=>(scores[k] ?? 5)<=2);
    return low.length ? [{attempt,runId,profile,composition,combatSeed,
      scores:Object.fromEntries(low.map(k=>[k,scores[k]]))}] : [];
  });
  const allTargets=sessions.filter(s=>qualityKeys.every(k=>(s.scores[k] ?? 0)>=qualityTargets[k])).length;
  // One decision may affect several scores. Count affected sessions once,
  // without inferring blame from a defeat or a player's profile.
  const severeLimit=Math.max(1,Math.floor(attempts*.05));
  return {attempts,allTargets,allTargetsRate:attempts ? allTargets/attempts : null,severe,severeLimit,
    quality:Object.fromEntries(qualityKeys.map(k=>[k,{target:qualityTargets[k],
      ...spread(sessions.map(s=>s.scores[k]),v=>v>=qualityTargets[k])}])),
    fulfillment:spread(sessions.map(s=>s.fulfillment),v=>v>=.8),
    suggestionFulfillment:spread(sessions.map(s=>s.suggestionFulfillment),v=>v>=.8),
    medianMs:spread(sessions.map(s=>s.medianMs),v=>v<3000)};
}

/** Aggregate raw samples, never averages of per-adventure percentages or medians.
 * Matrix children write their own summary before the parent writes matrixRun. */
// An action ID survives an untouched retry. Preserve unresolved and missing
// receipts; identical wording by itself never merges two separate decisions.
function sessionActions(events:z.infer<typeof trace>,raw:unknown) {
  const seats=events[0]?.start?.seats;
  if(!seats?.length) return;
  const participation=seats.map(seat=>({seat,decisions:0,submissions:0,firstDecision:null as number|null}));
  const goals=new Map<string,{id:string;seat:string;attempts:{ordinal:number;status:string}[]}>();
  let closing:{actionId:string;ordinal:number;laterDecisions:number}|undefined;
  const endingId=events.find(e=>e.finale)?.finale?.proof.actionId;
  for(const e of events) {
    if(e.player) {
      if(closing) closing.laterDecisions++;
      const owner=participation.find(p=>p.seat===e.seatId);
      if(!owner) return;
      owner.decisions++;
      owner.firstDecision??=e.turn ?? null;
    }
    for(const [i,s] of (e.submissions ?? []).entries()) {
      const owner=participation.find(p=>p.seat===s.seat);
      if(!owner) return;
      owner.submissions++;
      const goal=goals.get(s.id) ?? {id:s.id,seat:s.seat,attempts:[]};
      if(goal.seat!==s.seat) return;
      const receipts=e.outcomes?.filter(o=>o.action===i);
      const status=e.validatedMs===null ? "rejected" : receipts?.length===1 ? receipts[0].status : "unknown";
      // Failed sessions may never emit the closing checkpoint. Keep this
      // timing diagnostic independent of verification of the actual ending.
      if((e.earnedFinaleId ?? endingId)===s.id && (status==="success" || status==="resolved"))
        closing??={actionId:s.id,ordinal:e.ordinal,laterDecisions:0};
      goal.attempts.push({ordinal:e.ordinal,status});
      goals.set(s.id,goal);
    }
  }
  const rows=z.array(z.object({id:line,status:line,open:z.boolean(),fulfilledBy:line.optional()})).safeParse(raw);
  const map=new Map(rows.data?.map(g=>[g.id,g]));
  const usable=rows.success && map.size===rows.data.length && goals.size>0;
  const counts:Record<string,number>={};
  const history=Array.from(goals.values(),goal=>{
    const g=usable ? map.get(goal.id) : undefined;
    const key=!g ? "unknown" : g.open ? "open" : g.status;
    counts[key]=(counts[key] ?? 0)+1;
    return {...goal,final:key,fulfilledBy:g?.fulfilledBy};
  });
  return {participation,history,closing,finalGoals:usable ? counts : undefined};
}

export function storyReport(logs:string[]) {
  const diagnostics:{runId?:string;planHash?:string;termination:string;gameVerified:boolean;
    level?:number;partySize?:number;composition?:string;profile?:string;
    independent?:ReturnType<typeof auditCounts>;belowTarget?:QualityKey[];unscored?:QualityKey[];
    clean?:boolean;severe?:boolean;decisions?:number;decisionLimitReached?:boolean;gradingStage?:string;
    scores?:Session["scores"];fulfillment?:number|null;
    reasons:string[];firstInvalidOrdinal?:number;failedChecks:number;withdrawals:number;retries:number;
    actions?:ReturnType<typeof sessionActions>;finalGoals?:Record<string,number>}[]=[];
  const games=new Set<string>();
  const sessions:Session[]=[];
  const runs:z.infer<typeof summary>[] = [];
  // Include unfinished rescue attempts. Only a verified ending with the
  // matching finale receipt can add a success to this denominator.
  const missionStarts:string[]=[];
  const fullSuccesses:string[]=[];
  const reviews:z.infer<typeof review>[] = [];
  const endingReviews=new Map<string,z.infer<typeof review>[]>();
  const battles:{difficulty:string;rating:string;won:boolean;firstRoundWin:boolean;observed:number;unable:number;
    objective?:string;bonus?:boolean;offeredTasks:boolean;usedTasks:boolean}[]=[];
  const samples:z.infer<typeof beat>[] = [];
  const seats:z.infer<typeof listener>[] = [];
  let incomplete = 0, missingReviews = 0, missingListeners = 0, failedTrials = 0;
  let aidedTrials = 0, unaidedTrials = 0, unaidedSolves = 0, unsubstantiatedSolves = 0;
  const configurations = new Set<string>();
  const plans=new Set<string>(), revisions=new Set<string>();
  const seenRuns=new Set<string>();
  let missingEvidence=0;
  let timingErrors=0,actionErrors=0,budgetErrors=0,speechErrors=0;
  let simultaneous=0,privateTurns=0,reconnections=0;
  let badSources=0, matrixRuns=0, missingSnapshots=0, missingActions=0;
  let submissions=0, fulfilled=0, refused=0, rejected=0, omitted=0;
  const bucket=()=>({submissions:0,fulfilled:0,rejected:0,refused:0});
  const byChoiceSource={suggestion:bucket(),custom:bucket(),"no-options":bucket(),unknown:bucket()};
  const suggestionOutcomes:Record<string,number>={};
  const independent=auditCounts([],undefined);
  const calibration:{runId?:string;differences:Partial<Record<QualityKey,number>>;severeDisagreement:boolean}[]=[];
  const completeAudit=(expected:Parameters<typeof auditCounts>[0],value:unknown)=>{
    const counts=auditCounts(expected,value);
    for(const k of Object.keys(independent) as (keyof typeof independent)[]) independent[k]+=counts[k];
    expected.length=0;
    return counts;
  };
  let solo=0, invalidSolo=0, invalidSimultaneous=0, cleanEndings=0, adventures=0;
  for (const log of logs) {
    const initial = runs.length;
    let turns = 0, reviewed = false, finished = false, malformedRun=false, started=false;
    const observed=new Map<string,number>();
    let suggestions=0, deliveredSuggestions=0;
    const expected:Parameters<typeof auditCounts>[0]=[];
    const audits:unknown[]=[];
    const repeats:unknown[]=[];
    const groups = new Map<number,Set<string>>();
    const trials = new Set<number>();
    const rows:unknown[]=[];
    let verified:ReturnType<typeof verifiedTrace>;
    let diagnosis:typeof diagnostics[number]|undefined;
    const lines=log.replace(/^\uFEFF/,"").trimEnd().split(/\r?\n/);
    for (const [lineIndex,line] of lines.entries()) {
      if (!line.startsWith("{")) continue;
      let row;
      try { row=JSON.parse(line); }
      catch (error) {
        if (lineIndex!==lines.length-1) throw error;
        incomplete++;
        break;
      }
      // A child can die before writing its summary. Count the attempt once,
      // including legacy logs that begin with a turn instead of a start row.
      if (row.start || !started && (row.beat || row.termination)) {
        if(row.start?.missionGoal) missionStarts.push(row.start.difficulty ?? "unrecorded");
        diagnosis=undefined;
        adventures++;
        started=true;
        finished=false;
      }
      if (!row.matrixRun && !row.profiles) rows.push(row);
      if (row.battle && ["easy","pressured","close","deadly","unresolved"].includes(row.rating)) {
        const turns:{canAct?:boolean}[]=Array.isArray(row.turns) ? row.turns : [];
        const measured=turns.every(t=>typeof t?.canAct==="boolean");
        battles.push({difficulty:row.difficulty ?? "unrecorded",rating:row.rating,won:row.battle==="victory",
          objective:row.battle==="victory" ? row.objective?.result : undefined,
          bonus:typeof row.challenge?.earned==="boolean" ? row.challenge.earned : undefined,
          offeredTasks:row.objective?.total>0,usedTasks:row.objective?.done>0,
          observed:measured ? turns.length : 0,unable:measured ? turns.filter(t=>!t.canAct).length : 0,
          firstRoundWin:row.battle==="victory" && row.rounds===1});
      }
      if (row.beat) {
        const sample=beat.parse(row);
        const size=Array.isArray(row.submissions) ? row.submissions.length : 0;
        const invalid=sample.validatedMs===null || !!row.violations?.length;
        if (invalid) sample.validatedMs=null;
        if (size>1) {
          simultaneous++;
          if (invalid) invalidSimultaneous++;
        } else if (size===1) {
          solo++;
          if (invalid) invalidSolo++;
        }
        if (row.privateTo?.length) privateTurns++;
        samples.push(sample);
        // Measure attempts even if the run never produces a usable summary.
        // Never give credit for a rejected draft or a duplicate citation.
        submissions+=size;
        const outcomes=Array.isArray(row.outcomes) ? row.outcomes : [];
        const byAction=new Map<number,string>();
        let malformed=!size || outcomes.length!==size;
        for (const raw of outcomes) {
          const parsed=result.safeParse(raw);
          if (!parsed.success || parsed.data.action>=size) {
            malformed=true;
            if (Number.isInteger(raw?.action) && raw.action>=0 && raw.action<size) byAction.set(raw.action,"omitted");
            continue;
          }
          const {action,status}=parsed.data;
          if (byAction.has(action)) { malformed=true; byAction.set(action,"omitted"); }
          else byAction.set(action,status);
        }
        if (malformed) { missingActions++; malformedRun=true; }
        for (let i=0;i<size;i++) {
          const status=invalid ? "rejected" : byAction.get(i) ?? "omitted";
          const source:unknown=row.submissions[i]?.choiceSource;
          const group=byChoiceSource[source==="suggestion" || source==="custom" || source==="no-options" ? source : "unknown"];
          expected.push({ref:`${turns}:${i}`,suggestion:source==="suggestion",invalid:invalid || status==="omitted"});
          group.submissions++;
          if (group===byChoiceSource.suggestion) {
            suggestions++;
            suggestionOutcomes[status]=(suggestionOutcomes[status] ?? 0)+1;
            if (status==="resolved" || status==="success") deliveredSuggestions++;
          }
          if (status==="resolved" || status==="success") group.fulfilled++;
          if (status==="denied" || status==="blocked") group.refused++;
          if (status==="rejected") group.rejected++;
          observed.set(status,(observed.get(status) ?? 0)+1);
          if (status==="resolved" || status==="success") fulfilled++;
          if (status==="denied" || status==="blocked") refused++;
          if (status==="rejected") rejected++;
          if (status==="omitted") omitted++;
        }
        turns++;
      } else if (row.repeatReview) {
        repeats.push(row.repeatReview);
      } else if (row.intentAudit) {
        audits.push(row.intentAudit);
      } else if (row.review) {
        if (reviewed) incomplete++;
        reviews.push(review.parse(row.review));
        reviewed = true;
      } else if (row.seat) {
        const seat = listener.parse(row);
        if (row.beforeCommit!==true) missingSnapshots++;
        seats.push(seat);
        const group = groups.get(seat.index) ?? new Set<string>();
        if (group.has(seat.seat)) incomplete++;
        group.add(seat.seat);
        groups.set(seat.index,group);
      } else if (row.playable) {
        if (trials.has(row.playable.index) || typeof row.playable.hinted!=="boolean" ||
            typeof row.playable.tested!=="boolean" || typeof row.playable.solved!=="boolean") incomplete++;
        if (row.playable.hinted===true) aidedTrials++;
        if (row.playable.hinted===false) {
          unaidedTrials++;
          if (row.playable.solved && row.playable.tested && row.playable.informed===true) unaidedSolves++;
        }
        if (row.playable.solved && row.playable.informed!==true) unsubstantiatedSolves++;
        trials.add(row.playable.index);
        if (!row.playable.tested || !row.playable.solved) failedTrials++;
      } else if (row.termination) {
        const run = summary.parse(row);
        const events=trace.safeParse(rows).data;
        const sessionAudit=completeAudit(expected,audits.length===1 && events?.every(e=>e.runId===row.runId) ? audits[0] : undefined);
        audits.length=0;
        const cursor={ordinal:0};
        verified=verifiedTrace(events,run,"release",cursor);
        if (run.termination==="defeat" && row.battleWon!==false) verified=undefined;
        if (events?.[0]?.start) {
          const start=events[0].start;
          const session=events.find(r=>r.sessionEndMs!==undefined);
          const elapsed=session?.sessionEndMs;
          const within=elapsed!==undefined && run.reachedEnding && elapsed<=start.hours*3600000;
          if (elapsed===undefined || elapsed!==run.performance.elapsedSessionMs || run.targetMinutes!==start.hours*60 ||
              run.withinBudget!==within) budgetErrors++;
          run.withinBudget=within;
          const turns=events.filter(r=>r.beat);
          if (turns.some(r=>r.startedMs===undefined || r.finishedMs===undefined ||
              r.durationMs!==r.finishedMs-r.startedMs || r.requests!==r.requestTimes?.length)) timingErrors++;
          let routine=0,unresolved=0;
          for (const t of turns) for (const [index,s] of (t.submissions ?? []).entries()) {
            if (s.planned || t.checks?.some(c=>c.seat===s.seat) || !followThrough(s.text)) continue;
            routine++;
            const status=t.outcomes?.find(o=>o.action===index)?.status;
            if (t.validatedMs===null || !status || ["deferred","attempted","pending","partial","pending-effect"].includes(status)) unresolved++;
          }
          if (routine!==run.performance.routineActions || unresolved!==run.performance.unresolvedRoutine) {
            actionErrors++;
            verified=undefined;
          }
          run.performance.routineActions=routine;
          run.performance.unresolvedRoutine=unresolved;
        }
        if (row.targetMinutes!==undefined && !verified && events?.some(r=>r.freeze)) speechErrors++;
        const unique=verified && !seenRuns.has(verified.id);
        if (!unique) missingEvidence++;
        if (verified) seenRuns.add(verified.id);
        rows.length=0;
        if (run.planHash) plans.add(run.planHash);
        const p=row.performance;
        const statuses=z.record(z.string(),count).safeParse(p.outcomesByStatus);
        const totals=statuses.success ? statuses.data : undefined;
        const completed=(totals?.resolved ?? 0)+(totals?.success ?? 0);
        if (!totals || [...observed].some(([status,n])=>totals[status]!==n) ||
            Object.entries(totals).some(([status,n])=>n!==(observed.get(status) ?? 0)) ||
            Object.values(totals).reduce((a,b)=>a+b,0)!==p.submissions ||
            (totals.denied ?? 0)+(totals.blocked ?? 0)!==p.refused || completed/p.submissions!==p.fulfillmentRate ||
            !Number.isInteger(p.submissions) || p.submissions<run.turns || p.submissions<1 || !Number.isInteger(p.refused) ||
            p.routineActions>p.submissions || p.unresolvedRoutine>p.routineActions ||
            p.refused<0 || !Number.isFinite(p.fulfillmentRate) || p.fulfillmentRate<0 ||
            p.fulfillmentRate+p.refused/p.submissions>1.000001) { missingActions++; malformedRun=true; }
        const audit=reviewed ? reviews.at(-1) : undefined;
        const repeated=review.safeParse(repeats.length===1 ? repeats[0] : null);
        repeats.length=0;
        if(audit && repeated.success) {
          const second=repeated.data;
          const differences=Object.fromEntries(qualityKeys.flatMap(k=>audit[k]!=null && second[k]!=null ?
            [[k,second[k]-audit[k]]] : []));
          const severe=(r:typeof second)=>qualityKeys.some(k=>(r[k] ?? 5)<=2);
          calibration.push({runId:row.runId,differences,severeDisagreement:severe(audit)!==severe(second)});
        }
        const game=verified ?? verifiedTrace(events,run,"game");
        const start=events?.[0]?.start;
        if(game && !games.has(game.id) && start?.missionGoal && run.termination==="completed" &&
          row.battleWon===true && events?.some(e=>e.battle==="victory" && e.encounterIndex===start.encounters?.at(-1) &&
            e.objective?.result==="saved" && e.objective.subject===start.missionGoal))
          fullSuccesses.push(start.difficulty ?? "unrecorded");
        const reasons=new Set<string>();
        if (!run.reachedEnding) reasons.add("unfinished");
        if (!game || run.termination==="defeat" && row.battleWon!==false ||
            run.termination==="completed" && row.battleWon!==true) reasons.add("unverified-game");
        if (game && games.has(game.id)) reasons.add("duplicate");
        if (game) games.add(game.id);
        if (malformedRun || turns!==run.turns) reasons.add("inconsistent-actions");
        if (run.performance.openActions) reasons.add("open-actions");
        if (observed.has("rejected") || observed.has("omitted")) reasons.add("invalid-action");
        if (!audit) reasons.add("missing-review");
        if (audit && row.gradingError) reasons.add("postgame-audit");
        if (audit?.criticalContinuityErrors?.length) reasons.add("continuity");
        if (audit?.unsupportedFacts?.length) reasons.add("unsupported-fact");
        if (audit?.unpaidPromises?.length) reasons.add("forgotten-promise");
        if (audit?.spoilers?.length) reasons.add("spoiler");
        if (game && !verified && events?.some(e=>e.playable || e.seat)) reasons.add("postgame-audit");
        const ids=events?.flatMap(e=>e.submissions?.map(s=>s.id) ?? []) ?? [];
        const actions=events && sessionActions(events,row.goals);
        diagnosis={runId:row.runId,planHash:run.planHash,termination:run.termination,
          level:run.level,partySize:run.partySize,composition:run.composition,profile:run.profile,independent:sessionAudit,
          ...(row.gradingError && ["story_review","heard_review","seat_review","spoken_operation","deduction_audit"].includes(row.gradingStage)
            ? {gradingStage:row.gradingStage} : {}),
          gameVerified:!!game && !["unverified-game","duplicate","inconsistent-actions"].some(r=>reasons.has(r)),
          reasons:[...reasons],firstInvalidOrdinal:events && !verified ? cursor.ordinal : undefined,
          failedChecks:observed.get("failure") ?? 0,withdrawals:observed.get("abandoned") ?? 0,
          retries:ids.length-new Set(ids).size,actions,finalGoals:actions?.finalGoals};
        diagnostics.push(diagnosis);
        const size=Array.from(observed.values()).reduce((sum,n)=>sum+n,0);
        sessions.push({attempt:adventures,planHash:run.planHash,runId:typeof row.runId==="string" ? row.runId : undefined,
          profile:run.profile,composition:run.composition,combatSeed:run.combatSeed,
          scores:Object.fromEntries(qualityKeys.flatMap(k=>audit?.[k]===undefined ? [] : [[k,audit[k]]])),
          fulfillment:size ? ((observed.get("resolved") ?? 0)+(observed.get("success") ?? 0))/size : null,
          suggestionFulfillment:suggestions ? deliveredSuggestions/suggestions : null,
          medianMs:latency(samples.slice(samples.length-turns)).medianMs});
        suggestions=deliveredSuggestions=0;
        if (unique && audit && run.reachedEnding) {
          const group=endingReviews.get(run.termination) ?? [];
          group.push(audit);
          endingReviews.set(run.termination,group);
        }
        const session=sessions.at(-1)!;
        diagnosis.scores=session.scores;
        // Descriptive only: retain the original release gates and separate missing judgments.
        diagnosis.belowTarget=qualityKeys.filter(k=>(session.scores[k] ?? Infinity)<qualityTargets[k]);
        diagnosis.unscored=qualityKeys.filter(k=>session.scores[k]===undefined);
        diagnosis.fulfillment=session.fulfillment;
        diagnosis.decisions=run.playerDecisions;
        if(Number.isInteger(row.decisionLimit)) diagnosis.decisionLimitReached=!run.reachedEnding && run.playerDecisions>=row.decisionLimit;
        if(audit) diagnosis.severe=qualityKeys.some(k=>(session.scores[k] ?? 5)<=2);
        diagnosis.clean=!!(unique && !malformedRun && turns===run.turns && !row.gradingError &&
            run.reachedEnding && !run.performance.openActions && !row.failures && audit &&
            !observed.has("rejected") && !observed.has("omitted") && !Object.values(run.counts).some(Boolean) &&
            audit.criticalContinuityErrors?.length===0 &&
            audit.unsupportedFacts?.length===0 && audit.unpaidPromises?.length===0 && audit.spoilers?.length===0 &&
            ["completed","defeat","failed","partial","abandoned"].includes(run.termination));
        if(diagnosis.clean) cleanEndings++;
        configurations.add(JSON.stringify([run.planHash ?? run.scenario,run.profile,run.composition,run.combatSeed,run.partySize,run.difficulty]));
        runs.push(run);
        if (turns !== run.turns || row.gradingError || row.failures>0 ||
            run.termination==="completed" && row.battleWon!==true) incomplete++;
        if (!reviewed) missingReviews++;
        if (!groups.size || groups.size !== trials.size ||
            [...groups].some(([index,g]) => g.size !== run.partySize || !trials.has(index))) missingListeners++;
        finished = true;
        started=false;
        observed.clear();
        malformedRun=false;
        turns = 0;
        reviewed = false;
        groups.clear();
        trials.clear();
      } else if (row.reconnected) reconnections++;
      else if (row.matrixRun) {
        if (!finished || !diagnosis) diagnostics.push({runId:row.matrixRun.runId,planHash:row.matrixRun.planHash,
          termination:"interrupted",gameVerified:false,reasons:["missing-summary"],withdrawals:0,failedChecks:0,retries:0});
        else if (row.matrixRun.status!==0) diagnosis.reasons.push("child-exit");
        if(row.matrixRun.status===transportExit) diagnostics.at(-1)!.reasons.push("provider-interruption");
        if(row.matrixRun.status===quotaExit) diagnostics.at(-1)!.reasons.push("provider-quota");
        if (!finished) {
          repeats.length=0;
          completeAudit(expected,undefined);
          audits.length=0;
          incomplete++;
          if (!started && row.matrixRun.runId) adventures++;
          // A failed child's partial evidence cannot belong to the next run.
          started=false;
          turns=0;
          reviewed=malformedRun=false;
          verified=undefined;
          suggestions=deliveredSuggestions=0;
          rows.length=0;
          observed.clear();
          groups.clear();
          trials.clear();
        }
        const source=row.matrixRun;
        if (source.runId!==verified?.id || source.revision!==verified?.revision) missingEvidence++;
        matrixRuns++;
        const run=runs.at(-1);
        if (!finished || source.status!==0 || source.dirty!==false || !/^[a-f0-9]{40}$/.test(source.revision ?? "") ||
            source.error || source.signal || !run || source.planHash!==run.planHash || source.profile!==run.profile ||
            source.partySize!==run.partySize || source.level!==run.level || source.hours*60!==run.targetMinutes ||
            Number(source.seed)!==run.combatSeed || source.composition!==run.composition || source.difficulty!==run.difficulty) badSources++;
        if (source.revision) revisions.add(source.revision);
        finished = false;
      }
    }
    completeAudit(expected,undefined);
    if (turns || reviewed || groups.size || trials.size || rows.length || runs.length === initial) incomplete++;
  }
  const n = samples.length;
  const ratio = (a:number,b:number) => b ? a/b : null;
  const average = (key:Exclude<keyof z.infer<typeof review>,"criticalContinuityErrors"|"unpaidPromises"|"spoilers"|"unsupportedFacts">,group=reviews) => {
    const scores = group.flatMap(r=>r[key] ?? []);
    return ratio(scores.reduce((sum,r)=>sum+r,0),scores.length);
  };
  const total = (key:"unresolvedRoutine"|"routineActions"|"openActions") => runs.reduce((sum,r)=>sum+r.performance[key],0);
  const violations = runs.reduce((sum,r)=>sum+Object.values(r.counts).reduce((a,b)=>a+b,0),0);
  const lowSeats = seats.filter(s=>s.assessment.clarity<4 || (s.assessment.solvability ?? 0)<4).length;
  const metrics = {
    diagnostics,
    verifiedGameEndings:diagnostics.filter(d=>d.gameVerified).length,
    affectedSessions:diagnostics.filter(d=>d.reasons.length).length,
    consistency:sessionConsistency(sessions,adventures),
    byChoiceSource,suggestionOutcomes,
    calibration,
    independent:{...independent,correctRate:independent.submissions===independent.unclear ? null : ratio(independent.correct,independent.submissions),
      correctAndValidRate:independent.submissions===independent.unclear ? null : ratio(independent.correctAndValid,independent.submissions),
      executableRate:independent.suggestions===independent.unknownSuggestions ? null : ratio(independent.executable,independent.suggestions)},
    distinctPlans:plans.size,revisions:revisions.size,badSources,matrixRuns,missingSnapshots,missingActions,missingEvidence,
    simultaneous,privateTurns,reconnections,timingErrors,actionErrors,budgetErrors,
    submissions,fulfilled,refused,rejected,omitted,cleanEndings,cleanEndingRate:ratio(cleanEndings,adventures),
    solo,invalidSolo,invalidSimultaneous,
    fulfillment:ratio(fulfilled,submissions),refusal:ratio(refused,submissions),
    victories:ratio(runs.filter(r=>r.reachedEnding && r.termination==="completed").length,adventures),
    endingQuality:Object.fromEntries([...endingReviews].map(([outcome,group])=>[outcome,{
      reviewed:group.length,agency:average("agency",group),payoff:average("payoff",group),
      fairness:average("fairness",group),engagement:average("engagement",group),pacing:average("pacing",group),
    }])),
    byDifficulty:([...CampaignDifficultySchema.options,"unrecorded"] as const).flatMap(difficulty=>{
      const group=runs.filter(r=>(r.difficulty ?? "unrecorded")===difficulty);
      const defeats=group.filter(r=>r.reachedEnding && r.termination==="defeat").length;
      const victories=group.filter(r=>r.reachedEnding && r.termination==="completed").length;
      const fights=battles.filter(b=>b.difficulty===difficulty);
      const observedHeroTurns=fights.reduce((sum,f)=>sum+f.observed,0);
      const unableToAct=fights.reduce((sum,f)=>sum+f.unable,0);
      const wins=fights.filter(f=>f.won);
      const closeWins=wins.filter(f=>f.rating==="close").length;
      const victoryTarget=difficulty==="unrecorded" ? null : victoryTargets[difficulty];
      const victoryShareOfDecided=ratio(victories,victories+defeats);
      const rescueStarts=missionStarts.filter(d=>d===difficulty).length;
      const fullAdventureSuccesses=fullSuccesses.filter(d=>d===difficulty).length;
      return group.length || rescueStarts ? [{difficulty,summaries:group.length,victories,defeats,
        rescueStarts,fullAdventureSuccesses,fullSuccessRate:ratio(fullAdventureSuccesses,rescueStarts),
        victoryTarget,victoryShareOfDecided,
        ratedBattleWins:wins.length,closeWins,closeShareOfWins:ratio(closeWins,wins.length),
        missionWins:Object.fromEntries(["saved","partial","lost"].map(result=>[result,wins.filter(f=>f.objective===result).length])),
        winsOfferingRescueTasks:wins.filter(f=>f.offeredTasks).length,winsUsingRescueTasks:wins.filter(f=>f.usedTasks).length,
        teamBonusEligibleWins:wins.filter(f=>f.bonus!==undefined).length,teamBonusEarned:wins.filter(f=>f.bonus).length,
        winsWithDeaths:wins.filter(f=>f.rating==="deadly").length,
        ratedFights:fights.length,firstRoundWins:fights.filter(f=>f.firstRoundWin).length,
        observedHeroTurns,unableToAct,unableToActShare:ratio(unableToAct,observedHeroTurns),
        ratings:Object.fromEntries(["easy","pressured","close","deadly","unresolved"].map(key=>[key,fights.filter(f=>f.rating===key).length])),
        otherOrIncomplete:group.length-victories-defeats,defeatShareOfDecided:ratio(defeats,victories+defeats)}] : [];
    }),
    adventures,missingSummaries:adventures-runs.length, distinctConfigurations:configurations.size, incomplete, missingReviews, missingListeners, violations,
    validation:ratio(samples.filter(s=>s.validatedMs!==null).length,n),
    localOrSingle:ratio(samples.filter(s=>s.requests<2).length,n),
    unresolvedRoutine:ratio(total("unresolvedRoutine"),total("routineActions")),openActions:total("openActions"),
    concluded:ratio(runs.filter(r=>r.reachedEnding && ["completed","defeat","failed","partial","abandoned"].includes(r.termination)).length,adventures),
    simulatedWithinBudget:ratio(runs.filter(r=>r.reachedEnding && r.withinBudget).length,adventures),
    ...latency(samples),local:latency(samples.filter(s=>!s.requests)),provider:latency(samples.filter(s=>s.requests>0)),
    narration:average("narration"),coherence:average("coherence"),npcConsistency:average("npcConsistency"),
    pacing:average("pacing"),fairness:average("fairness"),clarity:average("clarity"),
    continuity:average("continuity"),agency:average("agency"),spokenSolvability:average("spokenSolvability"),
    listenerTrials:seats.length,lowSeats,failedTrials,aidedTrials,unaidedTrials,unsubstantiatedSolves,unaidedSolveRate:ratio(unaidedSolves,unaidedTrials),
    payoff:average("payoff"),intent:average("intent"),
    criticalContinuityErrors:reviews.flatMap(r=>r.criticalContinuityErrors ?? []).length,
    forgottenPromises:reviews.flatMap(r=>r.unpaidPromises ?? []).length,
    spoilers:reviews.flatMap(r=>r.spoilers ?? []).length,
    unsupportedFacts:reviews.flatMap(r=>r.unsupportedFacts ?? []).length,
    participation:average("participation"),engagement:average("engagement"),uncertainty:average("uncertainty"),
    incompleteAudits:reviews.filter(r=>!r.criticalContinuityErrors || !r.unpaidPromises || !r.spoilers ||
      !r.unsupportedFacts || !r.participation || !r.engagement || !r.uncertainty).length,
    unfinishedEndings:runs.filter(r=>r.reachedEnding && r.performance.openActions>0).length,
  };
  const checks = {
    consistency:adventures>0 && sessions.length===adventures && !missingReviews &&
      metrics.consistency.severe.length<=metrics.consistency.severeLimit,
    coverage:plans.size>=100 && matrixRuns===adventures && adventures===runs.length && !badSources && !missingEvidence && revisions.size===1 &&
      runs.every(r=>/^[a-f0-9]{64}$/.test(r.planHash ?? "") && r.turns>0) && !incomplete && !missingReviews && !missingListeners && !metrics.incompleteAudits &&
      simultaneous>0 && privateTurns===0 && reconnections>0 && new Set(runs.map(r=>r.targetMinutes)).size===4 &&
      (["scenario","profile","composition","combatSeed","partySize","level"] as const).every(key=>new Set(runs.map(r=>r[key])).size>1),
    validation:(metrics.validation ?? 0)>=.995 && !violations,
    routine:!actionErrors && (metrics.unresolvedRoutine ?? 1)<.01 && !missingActions && (metrics.fulfillment ?? 0)>=.8 && (metrics.refusal ?? 1)<.1,
    conclusions:!budgetErrors && (metrics.cleanEndingRate ?? 0)>=.95 && (metrics.simulatedWithinBudget ?? 0)>=.9 && !metrics.unfinishedEndings,
    quality:!metrics.criticalContinuityErrors && !metrics.forgottenPromises && !metrics.unsupportedFacts &&
       Object.values(metrics.endingQuality).every(group=>[group.fairness,group.engagement,group.pacing].every(n=>n!==null && n>=4)) &&
       [metrics.engagement,metrics.participation,metrics.uncertainty].every(n=>n===null || n>=4) &&
       (metrics.narration ?? 0)>=4.5 && (metrics.coherence ?? 0)>=4.5 &&
      (metrics.npcConsistency ?? 0)>=4 && (metrics.pacing ?? 0)>=4 &&
        (metrics.payoff ?? 0)>=4 && reviews.every(r=>r.agency>=4 && r.continuity>=4 && r.payoff!==undefined && (r.intent ?? 0)>=4),
    puzzles:!speechErrors && !metrics.spoilers && !!seats.length && !missingSnapshots && unaidedTrials>=adventures*.5 && !lowSeats && !failedTrials && !unsubstantiatedSolves && !missingListeners &&
      (metrics.fairness ?? 0)>=4 && (metrics.clarity ?? 0)>=4 && (metrics.spokenSolvability ?? 0)>=4,
    speed:!timingErrors && (metrics.medianMs ?? Infinity)<3000 && (metrics.p95Ms ?? Infinity)<8000 && (metrics.localOrSingle ?? 0)>.9,
  };
  return {metrics,checks,simulationPassed:Object.values(checks).every(Boolean)};
}
