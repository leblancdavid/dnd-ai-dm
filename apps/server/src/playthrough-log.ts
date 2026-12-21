import { createHash } from "node:crypto";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./env";
import type { runDmTurn } from "./dm";

// Diagnostics live outside campaign saves, so a replay cannot erase the
// timings. Never serialize prompts, tool payloads, player input or errors.
const root=env.dbPath ? path.dirname(path.resolve(env.dbPath)) : fileURLToPath(new URL("../../../data/",import.meta.url));
const directory=process.env.PLAYTHROUGH_LOG_DIR ?? (process.env.LOREKEEPER_NO_LISTEN==="1" ? "" : path.join(root,"diagnostics"));
type Event="decision"|"travel"|"start"|"request"|"usage"|"first-text"|"rejection"|"reset"|"generation"|
  "validated"|"recovery"|"clarification"|"finish"|"error"|"audio"|"playback"|"timeout"|"combat"|"message";
type Metrics=Record<string,number|boolean|undefined>;
const tag=(value:string)=>createHash("sha256").update(value).digest("hex").slice(0,16);
let stream:WriteStream|undefined;
let day="";
let warned=false;
function unavailable() {
  if (!warned) console.warn("Playthrough diagnostics unavailable. Check the log directory and disk space.");
  warned=true;
}

export function logPlay(campaign:string,id:string,event:Event,values:Metrics={}) {
  if (!directory) return;
  try {
    const at=new Date().toISOString();
    if (day!==at.slice(0,10)) {
      stream?.end();
      day=at.slice(0,10);
      mkdirSync(directory,{recursive:true});
      stream=createWriteStream(path.join(directory,`play-${day}.jsonl`),{flags:"a",mode:0o600});
      stream.on("error",unavailable);
    }
    if (!stream || stream.destroyed || stream.writableNeedDrain) return unavailable();
    const metrics:Metrics={};
    for (const [key,value] of Object.entries(values)) {
      if (typeof value==="boolean") metrics[key]=value;
      if (typeof value==="number" && Number.isFinite(value)) metrics[key]=Math.round(value);
    }
    stream.write(JSON.stringify({at,campaign:tag(campaign),id:tag(id),event,...metrics})+"\n");
  } catch { unavailable(); } // A logging failure must never fail a turn.
}

export function closePlayLog() {
  const current=stream;
  stream=undefined;
  day="";
  if (current && !current.destroyed) return new Promise<void>(resolve=>current.end(resolve));
}

export function rejectionKind(reason:string) {
  return {
    scene:/scene|handoff|spotlight/i.test(reason),
    evidence:/quote|evidence|cite|outcome|narrat/i.test(reason),
    check:/roll|skill|check\b/i.test(reason),
    choice:/prompt|suggestion|decision|option/i.test(reason),
    knowledge:/witness|knowledge|secret/i.test(reason),
  };
}

// A generation may include several provider steps or resolve entirely locally.
export async function measureGeneration(campaign:string,id:string,phase:"main"|"repair"|"handoff"|"prompt"|"ending"|"private",
  generate:typeof runDmTurn,args:Parameters<typeof runDmTurn>[0]) {
  const started=performance.now();
  let requests=0, rejections=0, firstText=false, completed=false;
  let requestStarted:number|undefined;
  const record=(event:Event,metrics:Metrics={})=>logPlay(campaign,id,event,{
    [phase]:true,elapsedMs:performance.now()-started,requests,...metrics,
  });
  try {
    const result=await generate({...args,
      onRequest(){ requests++; requestStarted=performance.now(); record("request"); args.onRequest?.(); },
      onUsage(inputTokens,outputTokens){
        const requestMs=requestStarted===undefined ? undefined : performance.now()-requestStarted;
        record("usage",{inputTokens,outputTokens,requestMs});
        args.onUsage?.(inputTokens,outputTokens);
      },
      onToolRejection(name,reason){
        rejections++;
        record("rejection",{...rejectionKind(reason),ask:name==="ask_player"});
        args.onToolRejection?.(name,reason);
      },
      onEvent(event){
        if(!firstText && event.type==="text" && event.value.trim()) { firstText=true; record("first-text"); }
        args.onEvent(event);
      },
    });
    completed=true;
    return result;
  } finally {
    record("generation",{rejections,completed});
  }
}
