// One row per attempted story turn, even when multiple provider proposals
// were rejected. Audio and decisions may have IDs unrelated to a turn.
type Turn = {
  started:boolean; finished?:number; validated?:number; run?:number; version?:number;
  requests:number; rejected:boolean; clarified:boolean; timeout:boolean; error:boolean;
};

function timings(values:number[]) {
  values.sort((a,b)=>a-b);
  const percentile=(q:number)=>values[Math.ceil(values.length*q)-1] ?? null;
  return {samples:values.length,medianMs:percentile(.5),p95Ms:percentile(.95)};
}

function summarize(turns:Turn[]) {
  const count=(test:(t:Turn)=>boolean)=>turns.filter(test).length;
  const validation=(provider:boolean)=>timings(turns.flatMap(t=>
    t.validated!==undefined && !!t.requests===provider ? [t.validated] : []));
  return {turns:turns.length,unfinished:count(t=>t.finished===undefined),
    unvalidated:count(t=>t.validated===undefined),requests:turns.reduce((n,t)=>n+t.requests,0),
    providerTurns:count(t=>t.requests>0),rejectedTurns:count(t=>t.rejected),
    clarifications:count(t=>t.clarified),playbackTimeouts:count(t=>t.timeout),errors:count(t=>t.error),
    localValidation:validation(false),providerValidation:validation(true),
    includingPlayback:timings(turns.flatMap(t=>t.finished===undefined ? [] : [t.finished]))};
}

export async function playthroughMetrics(lines:AsyncIterable<string>|Iterable<string>) {
  const campaigns=new Map<string,Map<string,Turn>>();
  let malformed=0;
  for await(const line of lines) {
    if(!line.trim()) continue;
    let row;
    try {row=JSON.parse(line);} catch {malformed++;continue;}
    const tag=(s:unknown)=>typeof s==="string" && /^[a-f0-9]{16}$/.test(s);
    if(!tag(row?.campaign)||!tag(row.id)){malformed++;continue;}
    if(!["start","finish","validated","request","rejection","clarification","timeout","error"].includes(row.event)) continue;
    const table=campaigns.get(row.campaign) ?? new Map<string,Turn>();
    campaigns.set(row.campaign,table);
    const turn:Turn=table.get(row.id) ?? {started:false,requests:0,rejected:false,clarified:false,timeout:false,error:false};
    table.set(row.id,turn);
    const ms=Number.isSafeInteger(row.elapsedMs) && row.elapsedMs>=0 ? row.elapsedMs : undefined;
    switch(row.event){
      case "start":
        turn.started=true;
        if(Number.isSafeInteger(row.version)) turn.version=row.version;
        break;
      case "validated":
        turn.validated=ms;
        if(Number.isSafeInteger(row.run)) turn.run=row.run;
        break;
      case "finish": turn.finished=ms; break;
      case "request": turn.requests++; break;
      case "rejection": turn.rejected=true; break;
      case "clarification": turn.clarified=true; break;
      case "timeout": turn.timeout=true; break;
      case "error": turn.error=true; break;
    }
  }
  const all:Turn[]=[];
  const groups=[];
  for(const [campaign,table] of campaigns){
    const runs=new Map<string,Turn[]>();
    for(const t of table.values()){
      if(!t.started) continue;
      all.push(t);
      const key=`${t.version}:${t.run}`;
      const group=runs.get(key) ?? [];
      group.push(t);
      runs.set(key,group);
    }
    for(const group of runs.values()) groups.push({campaign,version:group[0].version??null,
      run:group[0].run??null,...summarize(group)});
  }
  return {malformed,total:summarize(all),groups};
}
