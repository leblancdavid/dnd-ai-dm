import type {CampaignPlan, CampaignPlay, NarrativeMemory, RequestDecisionInput} from "@dnd/shared";
import {superseded} from "./story-state";
import {npcPresence} from "./story-presence";
import {siteKnowledge} from "./site-graph";
import {command,inspectionKey,interpret,nonEvent,thwarted} from "./story-intent";
import {authoredCheck,challengeArea} from "./story-benefits";
import {settledPuzzles} from "./story-progression";
import {travelObstacle, unavailableStations} from "./story-route";

type Area=CampaignPlan["areas"][number];
type Observation=NonNullable<Area["observations"]>[number];
type Receipt=NonNullable<NarrativeMemory["ledger"]>[number];

export function studyTarget(text:string) {
  const target=text.trim().match(/^(?:I )?(?:inspect|examine|study|investigate|look (?:more )?closely at|look at) (?:the )?([\p{L} -]+?)(?: (?:more )?(?:closely|carefully))?[.!]?$/iu)?.[1];
  if(target && !interpret(text).clarify) return command(target);
}

// The saved plan is the graph definition. Compile a local view from the
// latest committed state; do not maintain another set of mutable unlocks.
export function observationGraph(area:Area,memory:NarrativeMemory|undefined,seats:string[]) {
  // A witness establishes publication, not exclusive knowledge. Empty
  // audiences are still offstage, and a matching fact ID alone is local.
  const receipts=memory?.ledger?.filter(e=>e.areaId===area.id && e.kind==="discovery" &&
    seats.length && e.witnesses.length && !superseded(memory,e.quote)) ?? [];
  const known=new Set(receipts.map(e=>e.quote));
  const legacy=new Set(receipts.filter(e=>!e.factId).map(e=>e.quote));
  const ids=new Set(receipts.flatMap(e=>e.factId ? [e.factId] : []));
  const entries=area.observations ?? [];
  const heard=(o:Observation)=>!superseded(memory,o.finding) &&
    (o.factId ? ids.has(o.factId) || legacy.has(o.finding) : known.has(o.finding));
  const hasFact=(id:string)=>entries.some(o=>o.factId===id && heard(o));
  const unlocked=(o:Observation)=>{
    if(superseded(memory,o.finding)) return false;
    if(o.requiresFact) return hasFact(o.requiresFact) || !!o.alternativeFact && hasFact(o.alternativeFact);
    return !o.requires || known.has(o.requires);
  };
  const byCommand=new Map<string,Observation[]>();
  for(const o of entries) for(const text of o.commands??[]) {
    const key=command(text);
    byCommand.set(key,[...byCommand.get(key)??[],o]);
  }
  // Match only a whole local subject. "Other" can refer to the rest of a
  // group, but never collapse two named objects or a separate operation.
  function inspection(label:string) {
    const exact=byCommand.get(command(label));
    if(exact) return exact;
    const key=inspectionKey(label);
    if(!key) return;
    const candidates=(subject:string)=>entries.filter(o=>(o.kind??"inspect")===key.kind &&
      o.subjects.some(s=>command(s)===subject));
    const direct=candidates(key.subject);
    if(direct.length) return direct;
    if(key.kind==="inspect" && /^other .+s$/.test(key.subject))
      return candidates(key.subject.slice(6));
  }
  // A completed inspection can be narrated differently from the prepared
  // finding. Retire the button without granting the unspoken fact or its exits.
  const completed=new Set<Observation>();
  const shortNames=new Set<string>();
  if(seats.length && entries.length) for(const a of memory?.actions??[]) {
    if(a.location!==area.name || !a.witnesses?.length || !a.evidence ||
        !["resolved","success"].includes(a.status) || superseded(memory,a.evidence)) continue;
    const key=command(a.intent);
    let matches=inspection(a.intent);
    // A shortened object name needs both a unique local inspection and
    // the full subject in the committed result. Never use this to unlock it.
    const noun=!matches && key.match(/^inspect (\p{L}+)$/u)?.[1];
    if(noun) {
      const candidates=entries.filter(o=>(o.kind??"inspect")==="inspect" &&
        o.subjects.some(s=>command(s).endsWith(` ${noun}`)));
      const result=` ${command(a.evidence)} `;
      if(candidates.length===1 && candidates[0].subjects.some(s=>command(s).endsWith(` ${noun}`) &&
          result.includes(` ${command(s)} `))) {
        matches=candidates;
        shortNames.add(key);
      }
    }
    if(matches?.length===1 && ["inspect","read","ask"].includes(matches[0].kind??"inspect"))
      completed.add(matches[0]);
  }
  const spent=(o:Observation)=>heard(o) || completed.has(o);
  const studies=new Map<string,Observation|undefined>();
  for(const o of entries) if(o.closeStudy) {
    const key=command(o.closeStudy.subject);
    studies.set(key,studies.has(key)?undefined:o);
  }
  function studyState(subject:string) {
    const source=studies.get(subject);
    if(!source?.closeStudy) return;
    const study=source.closeStudy;
    if(!memory || !seats.length || memory.finale || superseded(memory,source.finding) ||
        superseded(memory,study.finding) || memory.world?.some(f=>command(f.subject)===subject) ||
        memory.custody?.some(c=>command(c.item)===subject)) return "blocked";
    if(receipts.some(e=>e.quote.includes(study.finding)) ||
        memory.actions?.some(a=>a.location===area.name && a.witnesses?.length && a.evidence &&
          !superseded(memory,a.evidence) && (a.status==="success" || a.status==="failure") &&
          studyTarget(a.intent)===subject)) return "spent";
    const known=heard(source) || memory.actions?.some(a=>a.location===area.name && a.witnesses?.length &&
      (a.status==="resolved" || a.status==="success") && a.evidence && !superseded(memory,a.evidence) &&
      /^(inspect|examine|study|look|investigate)$/.test(interpret(a.intent).verb) &&
      !nonEvent(a.evidence) && !thwarted(a.evidence) && !/\b(?:no|absent|missing|gone|without|whether)\b/i.test(a.evidence) &&
      ` ${command(a.evidence)} `.includes(` ${subject} `));
    return known ? "available" : "blocked";
  }
  // A first inspection and a deeper study may share a subject. Keep a
  // separate identity for each so only aliases of the same action merge.
  function target(label:string) {
    const matches=inspection(label);
    if(matches?.length===1) return matches[0];
    if(matches?.length || !studies.size) return;
    const subject=studyTarget(label);
    if(subject && studies.get(subject)) return subject;
  }
  function state(label:string) {
    const key=command(label);
    if(shortNames.has(key)) return "spent";
    const o=target(label);
    if(!o) return;
    if(typeof o==="string") return studyState(o);
    if(heard(o)) return "spent";
    if(superseded(memory,o.finding) || o.requiresFact && !unlocked(o)) return "blocked";
    if(completed.has(o)) return "spent";
    if(unlocked(o)) return "available";
  }
  return {receipts,heard,spent,hasFact,unlocked,state,studyState,target};
}

export function localActions(plan:CampaignPlan,area:Area,memory:NarrativeMemory|undefined,seats:string[]) {
  const graph=observationGraph(area,memory,seats);
  const gated=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(task=>
    task.requiresFact && challengeArea(plan,m.areaId,task)===area.id && !graph.hasFact(task.requiresFact))??[]);
  function state(label:string) {
    if(gated.length) {
      const task=authoredCheck(plan,area.id,label);
      if(task && gated.includes(task)) return "blocked";
    }
    return graph.state(label);
  }
  return {...graph,state};
}

export function blockedRequest(play:CampaignPlay,seat:string,text:string) {
  if(!play.plan?.prepared) return false;
  const scene=play.session.partyScenes?.find(s=>s.playerIds.includes(seat));
  const area=play.plan.areas.find(a=>scene?a.name===scene.location:a.id===play.progress?.currentAreaId);
  return !!area && localActions(play.plan,area,play.narrative,[seat]).state(text)==="blocked";
}

// Bind only a verified, verbatim discovery at its recorded location. An
// action, a question, a failed search and a plan entry are never evidence.
export function bindDiscoveries(area:Area,receipts:Receipt[]) {
  for(const e of receipts) {
    if(e.areaId!==area.id || e.kind!=="discovery" || e.factId) continue;
    const source=area.observations?.filter(o=>o.finding===e.quote);
    if(source?.length===1 && source[0].factId) e.factId=source[0].factId;
  }
}

// Project a prompt AFTER the accepted transition, including parallel
// investigations. Keep the index of each check paired with its command.
export function graphChoices(play:CampaignPlay,seats:string[],prompt:RequestDecisionInput):RequestDecisionInput {
  const {plan,progress,narrative}=play;
  if(!plan?.prepared || !progress || !prompt.suggestions.length || prompt.timed || prompt.timeLimitSeconds ||
      prompt.suggestionAudiences || prompt.responders || prompt.playerId || !seats.length) return prompt;
  const scene=prompt.scene ?? play.session.partyScenes?.[0]?.location;
  const area=plan.areas.find(a=>scene?a.name===scene:a.id===progress.currentAreaId);
  if(!area?.observations) return prompt;
  const graph=localActions(plan,area,narrative,seats);
  const fresh=prompt.suggestions.flatMap((label,i)=>{
    const status=graph.state(label);
    if(status==="blocked" || status==="spent" && (!prompt.suggestionChecks?.[i] ||
        typeof graph.target(label)==="string")) return [];
    return [i];
  });
  if(fresh.length===prompt.suggestions.length) return prompt;
  if(!fresh.length && prompt.suggestions.every(label=>graph.state(label)==="spent"))
    return {...prompt,question:`What do you do next at ${area.name}?`,
      suggestions:["Discuss the next step"],suggestionChecks:[null]};
  return {...prompt,question:`What do you do next at ${area.name}?`,
    suggestions:fresh.map(i=>prompt.suggestions[i]),
    suggestionChecks:prompt.suggestionChecks && fresh.map(i=>prompt.suggestionChecks![i])};
}

// This is the only optional-site context passed to the narrator. In
// particular the existence of a trap in the plan is not knowledge of it.
export function siteRecall(play:CampaignPlay,areaId:string|null|undefined) {
  const room=play.plan?.nearby?.find(r=>r.areaId===areaId);
  const state=play.progress?.nearby?.find(s=>s.areaId===areaId);
  if(room && state) return siteKnowledge(room,state).recall;
}

type Event=NonNullable<CampaignPlay["storyEvents"]>[number];
type Change=Event["changes"][number];
type Snapshot=Map<string,Change>;
const address=({node,playerId}:Change)=>JSON.stringify([node,playerId]);

// Private diagnostic projection. Keep stable IDs in the history, never
// raw player input, private dialogue, solution text or generated prose.
export function graphSnapshot(play:CampaignPlay):Snapshot {
  const nodes:Snapshot=new Map();
  const {plan,progress,narrative:memory,session}=play;
  if(!plan || !progress) return nodes;
  function put(node:string,value:string,playerId?:string) {
    const change={node,value,...playerId && {playerId}};
    nodes.set(address(change),change);
  }
  put("location",progress.currentAreaId??"unknown");
  put("minutes",String(progress.elapsedMinutes+(progress.activityMinutes??0)));
  for(const scene of session.partyScenes??[]) for(const id of scene.playerIds)
    put("location",plan.areas.find(a=>a.name===scene.location)?.id??"unmapped",id);
  for(const id of progress.visitedAreaIds) put(`area/${id}`,"visited");
  for(const area of plan.areas) {
    for(const [i,o] of (area.observations??[]).entries()) {
      const earned=memory?.ledger?.some(e=>e.areaId===area.id && e.kind==="discovery" &&
        (e.factId ? e.factId===o.factId : e.quote===o.finding) && e.witnesses.length);
      if(earned) put(`area/${area.id}/fact/${o.factId??i}`,superseded(memory,o.finding)?"obsolete":"discovered");
    }
  }
  const settled=settledPuzzles(memory,progress);
  const blocked=unavailableStations(plan,memory,settled);
  for(const [i,edge] of plan.routes.entries()) {
    for(const [from,to] of [[edge.from,edge.to],[edge.to,edge.from]])
      put(`route/${i}/${from}`,travelObstacle(plan,from,to,memory,settled)?.kind??"open");
  }
  for(const [i] of (plan.preparation?.puzzles??[]).entries()) {
    const m=memory?.mechanisms?.find(p=>p.index===i);
    put(`puzzle/${i}`,m?.outcome??(settled.has(i)?"settled":blocked.has(i)?"blocked":m?.locked?"locked":"available"));
    if(m) put(`puzzle/${i}/step`,String(m.completedSteps??0));
    if(m?.setting) put(`puzzle/${i}/setting`,m.setting);
    const evidence=memory?.puzzles.filter(p=>p.index===i)??[];
    put(`puzzle/${i}/clues`,String(new Set(evidence.flatMap(p=>p.clues)).size));
  }
  for(const [i] of plan.npcs.entries()) {
    const presence=npcPresence(plan,memory,i);
    put(`npc/${i}`,presence.dead?"dead":!presence.available?"absent":presence.areaId??"unknown");
  }
  for(const site of progress.nearby??[]) {
    const key=`site/${site.areaId}`;
    put(key,site.status);
    if(site.triggeredAt!==undefined) put(`${key}/triggeredAt`,String(site.triggeredAt));
    if(site.recipient) put(`${key}/gear`,"awarded",site.recipient);
    for(const detail of site.seen) put(`${key}/detail/${detail}`,"discovered");
    for(const fact of site.knowledge??[]) put(`${key}/knowledge/${fact.fact}`,"known");
    for(const action of site.tried) put(`${key}/attempt/${action}`,"tried");
  }
  for(const a of memory?.actions??[]) put(`action/${a.actionId}`,a.status,a.playerId);
  for(const f of memory?.world??[]) put(`world/${f.subject}`,`${f.version??1}:${f.condition??"changed"}`);
  for(const b of memory?.branchResults??[]) put(`branch/${b.subject}`,b.outcome);
  for(const d of memory?.developments??[]) put(`event/${d.index}`,d.shown?"shown":"due");
  for(const i of memory?.defeatedEncounters??[]) put(`battle/${i}`,"won");
  for(const p of memory?.passages??[]) put(`passage/${p.encounter}`,p.to);
  for(const [i,q] of progress.quests.entries()) put(`quest/${i}`,q.status);
  for(const s of progress.storyCheckpoints??[]) put(`act/${s.index}`,s.stage);
  if(memory?.finale) put("ending",String(memory.finale.route));
  return nodes;
}

export function replayGraph(events:Event[]) {
  const nodes:Snapshot=new Map();
  for(const event of events) for(const change of event.changes) {
    if(change.value===null) nodes.delete(address(change));
    else nodes.set(address(change),change);
  }
  return nodes;
}

// A fresh import may already contain history. Reconcile against that history
// once; normal writes compare two snapshots in the same SQLite transaction.
export function journalGraph(previous:CampaignPlay,play:CampaignPlay) {
  if(!play.plan?.prepared || !play.progress || play.session.status==="lobby") return;
  const same=previous.session.storyRun===play.session.storyRun && previous.plan?.prepared?.id===play.plan.prepared.id;
  const history=same ? previous.storyEvents??[] : !previous.plan ? play.storyEvents??[] : [];
  const before=same && previous.storyEvents ? graphSnapshot(previous) : replayGraph(history);
  const after=graphSnapshot(play);
  const changes=[...after.values()].filter(c=>before.get(address(c))?.value!==c.value);
  for(const [id,c] of before) if(!after.has(id)) changes.push({...c,value:null});
  play.storyEvents=changes.length ? [...history,{revision:play.progress.revision,changes}] : history;
}
