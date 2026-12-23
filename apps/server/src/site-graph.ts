import {characterSupplies,TRACKED_ITEMS,type Character,type CampaignPlan,type CampaignProgress,type NearbyAction,type PlayerDecisionView} from "@dnd/shared";

type Site=NonNullable<CampaignPlan["nearby"]>[number];
type State=NonNullable<CampaignProgress["nearby"]>[number];
type Option=NonNullable<PlayerDecisionView["nearby"]>["options"][number];

// Only normalize a complete request for one visible action. Keep conditions,
// tools, extra steps and risky commitments for explicit adjudication.
export function siteRequest(options:Option[]|undefined,text:string) {
  const request=text.trim().replace(/[.!]$/,"").toLowerCase().replace(/^i /,"").replace(/\s+/g," ");
  const matches=options?.filter(({action,text})=>{
    const label=text.toLowerCase();
    if(request===label) return true;
    if(action==="disarm" && /^(?:use (?:my )?thieves['’] tools to (?:disconnect|disarm) the trigger|(?:disconnect|disarm) the trigger with (?:my )?thieves['’] tools)$/.test(request))
      return true;
    if(action==="mirror") {
      const subject=label.slice("inspect the ".length,-" with a steel mirror".length);
      const using=request.match(/^(?:use (?:my|a|the) (?:steel )?mirror to (?:inspect|examine|study|check) (?:the )?(.+)|(?:inspect|examine|study|check) (?:the )?(.+) (?:using|with) (?:my|a|the) (?:steel )?mirror)$/);
      return !!using && (using[1]??using[2])===subject;
    }
    if(action==="search" && label.startsWith("search around the "))
      return request.replace(/^(?:look|check|search) (?:closely )?around (?:the )?/,"search around the ")===label;
    if(action==="inspect" && label.startsWith("inspect the ")) {
      const subject=label.slice("inspect the ".length);
      const target=request.replace(/^(?:carefully )?(?:inspect|examine|investigate|study|look closely at|take a closer look at) (?:the )?/,"");
      return target!==request && target===subject;
    }
    return action==="look" && ["look around here","survey the area","look around carefully"].includes(request);
  });
  return matches?.length===1 ? matches[0] : undefined;
}

export const introduced=(state:State)=>!!state.knowledge?.some(k=>k.fact==="look");
export const available=(state:State)=>["untouched","noticed","understood"].includes(state.status);
export const nextDetail=(site:Site,state:State)=>site.details.findIndex((_,i)=>!state.seen.includes(i));

// Only a unique, published inspection can open this edge. The ordinary
// survey remains available even when the plan has no links.
export function linkedGlimpse(area:CampaignPlan["areas"][number],site:Site,subject:string,finding:string) {
  const link=site.cache?.glimpse;
  if(!link || site.areaId!==area.id) return;
  const matches=area.observations?.filter(o=>o.factId===link.afterFact);
  if(matches?.length!==1) return;
  const [source]=matches;
  if(source.kind==="inspect" && source.finding===finding && source.subjects.some(s=>s.toLowerCase()===subject))
    return link.line;
}

// A return is a reminder, never another interaction or inventory award.
export function siteReturn(plan:CampaignPlan|undefined|null,progress:CampaignProgress|undefined,areaId:string) {
  const state=progress?.nearby?.find(s=>s.areaId===areaId);
  const cache=plan?.nearby?.find(s=>s.areaId===areaId)?.cache;
  if(!cache || !state || !introduced(state)) return;
  const object=`the ${cache.subject}`;
  switch(state.status) {
    case "left": return `There’s ${object}, just where you left it.`;
    case "triggered": {
      const elapsed=progress && state.triggeredAt!==undefined ?
        progress.elapsedMinutes+(progress.activityMinutes??0)-state.triggeredAt : undefined;
      const detail=elapsed!==undefined && cache.trap?.aftermath?.[elapsed<10?"recent":"later"];
      return detail || `This is where you set off the trap on ${object}.`;
    }
    case "disarmed": return `The trigger on ${object} hangs loose where you disconnected it.`;
    case "bypassed": return `You recognize ${object}. Last time you managed to get around its trigger.`;
    case "opened": return `You’ve already searched ${object}.`;
    case "noticed": return `You remember spotting danger at ${object}.`;
    case "understood": return state.armed ? `You remember how to avoid the trigger on ${object}.` :
      `You already checked ${object} and found it safe.`;
  }
}

// The recipient is historical. Do not assume the item is still held, or
// create a second reward when a campaign concludes.
export function explorationCoda(plan:CampaignPlan,progress:CampaignProgress,seats:string[],party:Character[]) {
  for(const state of progress.nearby??[]) {
    if(!state.recipient || !seats.includes(state.recipient) || !introduced(state) || available(state) || state.status==="left") continue;
    const hero=party.find(h=>h.playerId===state.recipient);
    const cache=plan.nearby?.find(r=>r.areaId===state.areaId)?.cache;
    const area=plan.areas.find(a=>a.id===state.areaId);
    const item=cache?.gear && TRACKED_ITEMS.get(cache.gear);
    if(!hero || !area || !item || party.filter(h=>h.name===hero.name).length!==1) continue;
    const gear=item.name.split(", ").reverse().join(" ").toLowerCase();
    const detail=state.status==="triggered" ? `, even after the trap went off` :
      state.status==="disarmed" ? ` by disconnecting the trigger` :
      state.status==="bypassed" ? ` without setting off the trap` : "";
    return `One story worth retelling is how ${hero.name} recovered the ${gear} at ${area.name}${detail}.`;
  }
}

export function siteKnowledge(room:Site,state?:State) {
  const observations=state?.seen.flatMap(i=>room.details[i]?.finding ?? [])??[];
  const cache=room.cache;
  const visible=cache && state && introduced(state);
  const spent=visible && ["opened","triggered","bypassed","disarmed"].includes(state.status);
  const understood=visible && state.knowledge?.some(k=>k.fact==="understood");
  const recall=visible ? {observations,object:cache.subject,status:state.status,
    ...(spent && {contents:cache.inside}),
    ...(understood && state.armed && {mechanism:cache.trap?.mechanism}),
    ...(understood && !state.armed && {safe:true})} : observations.length ? {observations} : undefined;
  const hidden=[...room.details.filter((_,i)=>!state?.seen.includes(i)).map(d=>d.finding),
    !visible && cache?.warning,!visible && cache?.glimpse?.line,
    ...Object.values(cache?.trap?.aftermath??{}),
    !spent && cache?.inside,!(understood && state?.armed) && cache?.trap?.mechanism,
    state?.status!=="triggered" && cache?.trap?.release].filter((s):s is string=>!!s);
  return {recall,hidden};
}

// A check belongs to the edge. The projection may show only its label;
// resolution uses the frozen difficulty of this visit.
const checks={
  search:{skill:"perception",dc:12,reason:"Spot anything unusual nearby"},
  inspect:{skill:"investigation",dc:12,reason:"Work out whether it is safe to proceed"},
  disarm:{tool:"Thieves’ tools",ability:"dex",available:true,dc:13,reason:"Disconnect the trigger"},
} as const;
export function checkFor(action:NearbyAction|undefined,pressure:number) {
  if(action==="mirror") return {...checks.inspect,dc:checks.inspect.dc+pressure-2,reason:"Examine the hidden angles in the reflection"};
  if(action!=="search" && action!=="inspect" && action!=="disarm") return;
  return {...checks[action],dc:checks[action].dc+pressure-2};
}

export function hasMirror(hero:Character) {
  return !hero.supplies?.carriedWildShape && !!characterSupplies(hero).inventory?.some(i=>i.item==="equipment:mirror-steel" && i.quantity>0);
}

export function siteEdges(site:Site,state:State,tools:boolean,active:boolean,mirror=false):Option[] {
  const {cache}=site;
  const options:Option[]=[];
  const add=(action:NearbyAction,text:string,check?:string)=>options.push({action,text,check});
  if(nextDetail(site,state)>=0 || cache && available(state) && !introduced(state)) add("look","Look around");
  if(cache && state.status==="left" && introduced(state)) add("reconsider",`Return to the ${cache.subject}`);
  if(!cache || !available(state) || !introduced(state)) return options;
  const known=state.status!=="untouched";
  if((!site.details.length || state.seen.length) && !known && !state.tried.includes("search"))
    add("search",cache.searchLabel??`Search around the ${cache.subject}`,"Perception");
  if(state.status!=="understood" && !state.tried.includes("inspect"))
    add("inspect",`Inspect the ${cache.subject}`,"Investigation");
  if(mirror && state.status!=="understood" && state.tried.includes("inspect") && !state.tried.includes("mirror"))
    add("mirror",`Inspect the ${cache.subject} with a steel mirror`,"Investigation");
  if(known && state.armed && cache.trap){
    if(tools) add("disarm","Disarm the trigger","Dexterity (Thieves’ tools)");
    if(state.status==="understood") add("bypass",cache.trap.bypass);
  }
  add("open",`${cache.interaction?.verb??"Open"} the ${cache.subject}${known && state.armed?" despite the trap":""}`);
  if(known || active || state.tried.length) add("leave",`Leave the ${cache.subject} alone`);
  return options;
}

// Resolve a simultaneous round against one pre-action snapshot. A warning
// interrupts an impatient opener. A failed disarm still has a consequence:
// it cannot be undone by someone else identifying the trap at the same time.
export function siteOutcome(state:State,intent:{
  open:boolean; bypass:boolean; leave:boolean; checking:boolean; disarm:boolean;
  disarmed:boolean; spotted:boolean; understood:boolean;
}):State["status"] {
  if(!available(state)) return state.status;
  if(intent.leave && !intent.open && !intent.bypass && !intent.checking && !intent.disarm) return "left";
  if(state.armed) {
    if(intent.bypass && state.status==="understood") return "bypassed";
    if(intent.disarm && state.status!=="untouched") return intent.disarmed?"disarmed":"triggered";
    if(intent.understood && state.status!=="understood") return "understood";
    if(intent.spotted && state.status==="untouched") return "noticed";
    if(intent.open) return "triggered";
  } else {
    if(intent.open) return "opened";
    if(intent.understood || intent.spotted) return "understood";
  }
  return state.status;
}
