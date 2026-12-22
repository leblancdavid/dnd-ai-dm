import {DEFAULT_CAMPAIGN_DIFFICULTY,THIEVES_TOOLS,TRACKED_ITEMS,characterSupplies,type CampaignPlay,type CampaignProgress,type Character,
  type NearbyAction,type PlayerDecision,type PlayerDecisionView,type SkillCheckRound,type ToolEvent} from "@dnd/shared";
import {damageHero,explorationTrap,passiveTrapNotice,trapProfile,type Rng} from "@dnd/rules-engine";
import {applyProgressCommand,changeInventory} from "./campaign-progress";
import {observationSubject,puzzleLead} from "./story-director";
import {newId} from "./db";
import {resolveExplorationConcentration} from "./exploration-spells";
import {consumeEndurance} from "./recovery-spells";
import {heroStatus} from "./story-benefits";
import {viewpoint} from "./story-memory";
import {characterNarrationName} from "./story-narration";
import {sceneSite} from "./adventures/scene-sites";
import {winterExploration} from "./adventures/nearby";

type State=NonNullable<CampaignProgress["nearby"]>[number];
type Menu=NonNullable<PlayerDecisionView["nearby"]>;
type Resume=NonNullable<PlayerDecision["nearbyReturn"]>;
const checks={
  search:{skill:"perception",dc:12,reason:"Spot anything unusual nearby"},
  inspect:{skill:"investigation",dc:12,reason:"Work out whether it is safe to proceed"},
  disarm:{tool:"Thieves’ tools",ability:"dex",available:true,dc:13,reason:"Disconnect the trigger"},
} as const;
const checkFor=(action:NearbyAction|undefined,pressure:number)=>{
  if(action!=="search" && action!=="inspect" && action!=="disarm") return;
  return {...checks[action],dc:checks[action].dc+pressure-2};
};
const startState=(areaId:string,pressure=0,armed=false):State=>({areaId,pressure,armed,status:"untouched",seen:[],tried:[]});
type Fact=NonNullable<State["knowledge"]>[number]["fact"];
function hasWitness(state:State,fact:Fact,seats:string[]){
  const record=state.knowledge?.find(k=>k.fact===fact);
  return !record || record.witnesses.some(id=>seats.includes(id));
}
function localStatus(state:State,seats:string[]){
  if(state.status!=="noticed" && state.status!=="understood") return state.status;
  if(hasWitness(state,state.status,seats)) return state.status;
  return state.knowledge?.some(k=>k.fact==="noticed" && k.witnesses.some(id=>seats.includes(id)))?"noticed":"untouched";
}
export const exploring=(d:PlayerDecision)=>d.answers.some(a=>a.input.kind==="explore");
export function hasTools(h:Character){
  return !h.supplies?.carriedWildShape && !!characterSupplies(h).inventory?.some(i=>i.item===THIEVES_TOOLS && i.quantity>0);
}
function current(play:CampaignPlay){
  const scene=play.session.partyScenes?.[0];
  const area=viewpoint(play.plan,play.progress?.currentAreaId??null,[],scene).areaId;
  if(scene && !play.plan?.areas.some(a=>a.id===area && a.name===scene.location)) return;
  const room=play.plan?.nearby?.find(r=>r.areaId===area);
  // Older library saves rotated props across areas. Preserve any site already
  // visited: its check, knowledge and detail indices refer to the saved props.
  if(room?.cache?.rank && play.plan?.prepared && !play.progress?.nearby?.some(s=>s.areaId===area) &&
      winterExploration.caches.some(c=>c.subject===room.cache!.subject && c.warning===room.cache!.warning)){
    const place=play.plan.areas.find(a=>a.id===area);
    if(place) return sceneSite(place.id,place.name,room.cache.rank)??room;
  }
  return room;
}

type Room=NonNullable<ReturnType<typeof current>>;
function visit(play:CampaignPlay,room:Room,party:Character[]){
  const states=play.progress!.nearby??=[];
  const existing=states.find(s=>s.areaId===room.areaId);
  if(existing) return existing;
  const rooms=play.plan!.nearby!;
  rooms[rooms.findIndex(r=>r.areaId===room.areaId)]=room;
  const profile=trapProfile(party,play.plan!.oneOffHours??1);
  const state=startState(room.areaId,profile.pressure,!!room.cache?.trap && (room.cache.rank??1)<=profile.count);
  states.push(state);
  return state;
}

function remember(state:State,fact:Fact,seats:string[]){
  const records=state.knowledge??=[];
  const record=records.find(k=>k.fact===fact);
  if(record) record.witnesses=[...new Set([...record.witnesses,...seats])];
  else records.push({fact,witnesses:seats});
}

// An absent record means *unseen* for introductions. Older saves can have
// checks but no record of who heard a description. Reintroduce it safely.
function introduced(state:State,seats:string[]){
  const audience=state.knowledge?.find(k=>k.fact==="look")?.witnesses;
  return !!audience && seats.every(id=>audience.includes(id));
}
function nextDetail(room:Room,state:State,seats:string[]){
  return room.details.findIndex((_,i)=>!state.seen.includes(i) || !hasWitness(state,`detail${i}` as NearbyAction,seats));
}
function available(state:State){
  return ["untouched","noticed","understood"].includes(state.status);
}

export function inspectedScenery(play:CampaignPlay,view:ReturnType<typeof viewpoint>,intent:string){
  const {plan,narrative}=play;
  if(!plan?.nearby || narrative?.finale) return false;
  const area=plan.areas.find(a=>a.id===view.areaId);
  if(!area?.observations || narrative?.mechanisms?.some(m=>m.outcome &&
    plan.preparation?.puzzles[m.index]?.areaId===view.areaId)) return false;
  const subject=observationSubject(plan,narrative,view,intent);
  return !!subject && area.observations.some(obs=>obs.kind==="inspect" && obs.subjects.some(s=>s.toLowerCase()===subject));
}

// Call only when committing the returned line to this audience's narration.
export function introduceSite(play:CampaignPlay,areaId:string|null,seats:string[],party:Character[]){
  const room=current(play);
  if(!room?.cache || !play.progress || room.areaId!==areaId || !seats.length) return;
  const state=visit(play,room,party.filter(h=>h.playerId && seats.includes(h.playerId)));
  if(!available(state) || introduced(state,seats)) return;
  remember(state,"look",seats);
  play.progress.revision++;
  return room.cache.warning;
}

// Derive choices from the active scene for both projections and submissions.
// No hidden cache data or check terms belong in the player view.
export function nearbyMenu(play:CampaignPlay,d:PlayerDecision,hero?:Character):Menu|undefined {
  if(!play.plan?.nearby || !play.progress || d.playerId!==null || d.targeted || d.timer || d.suggestionAudiences ||
      d.scene!==play.session.partyScenes?.[0]?.location || d.operations?.some(Boolean) ||
      d.answers.some(a=>a.input.kind==="custom" || a.input.kind==="suggestion") ||
      play.narrative?.finale || play.session.status==="lobby") return;
  const room=current(play);
  if(!room || play.narrative?.mechanisms?.some(m=>m.outcome && play.plan?.preparation?.puzzles[m.index]?.areaId===room.areaId)) return;
  const state=play.progress.nearby?.find(s=>s.areaId===room.areaId)??startState(room.areaId);
  const seats=[...d.partyPlayerIds,...d.rotation?.followerIds??[]];
  const status=localStatus(state,seats);
  const tried=(a:NearbyAction)=>state.tried.includes(a) && hasWitness(state,a,seats);
  const options:Menu["options"]=[];
  const add=(action:NearbyAction,text:string,check?:string)=>options.push({action,text,check});
  const {cache}=room;
  const visible=introduced(state,seats);
  if(nextDetail(room,state,seats)>=0 || cache && available(state) && !visible) add("look","Look around");
  if(cache && available(state) && visible){
    const known=status!=="untouched";
    const surveyed=!room.details.length || state.seen.some(i=>hasWitness(state,`detail${i}` as NearbyAction,seats));
    if(surveyed && !known && !tried("search")) add("search",cache.searchLabel??`Search around the ${cache.subject}`,"Perception");
    if(status!=="understood" && !tried("inspect")) add("inspect",`Inspect the ${cache.subject}`,"Investigation");
    if(known && state.armed && cache.trap){
      if(hero && hasTools(hero)) add("disarm","Disarm the trigger","Dexterity (Thieves’ tools)");
      if(status==="understood") add("bypass",cache.trap.bypass);
    }
    add("open",`${cache.interaction?.verb??"Open"} the ${cache.subject}${known && state.armed?" despite the trap":""}`);
    if(known || exploring(d)) add("leave",`Leave the ${cache.subject} alone`);
  }
  if(options.length || exploring(d)) return {options,active:exploring(d)};
}

export function nearbyRound(play:CampaignPlay,d:PlayerDecision,party:Character[]){
  const room=current(play)!;
  const state=visit(play,room,party);
  const resume:Resume={areaId:room.areaId,question:d.question,suggestions:d.suggestions,
    suggestionChecks:d.suggestionChecks,operations:d.operations,automatic:d.automatic};
  const actions=d.partyPlayerIds.map(playerId=>{
    const input=d.answers.find(a=>a.playerId===playerId)?.input;
    const hero=party.find(h=>h.playerId===playerId);
    const choice=input?.kind==="explore" && hero && heroStatus(hero)==="standing"?
      nearbyMenu(play,d,hero)?.options.find(o=>o.action===input.action):undefined;
    const check=checkFor(choice?.action,state.pressure);
    return {playerId,nearby:choice?.action,text:choice?.text??"Wait here",
      ...(check && "skill" in check && {plannedCheck:check,suggestionIndex:0})};
  });
  const round:SkillCheckRound={party:true,actions,results:[],
    followers:d.rotation?.followerIds.map(playerId=>({playerId,leaderId:null}))};
  return {round,resume};
}

export function resumeNearby(resume:Resume,round:SkillCheckRound,scene?:string):PlayerDecision {
  const {areaId,...prompt}=resume;
  return {...prompt,scene,id:newId(),playerId:null,answers:[],partyPlayerIds:round.actions.map(a=>a.playerId),
    rotation:round.followers?.length?{followerIds:round.followers.map(f=>f.playerId),choices:[]}:undefined};
}

export function nextNearbyCheck(play:CampaignPlay,resume:Resume,round:SkillCheckRound,party:Character[],scene?:string):PlayerDecision|undefined {
  const pressure=play.progress!.nearby!.find(s=>s.areaId===resume.areaId)!.pressure;
  const pending=round.actions.filter(a=>checkFor(a.nearby,pressure) && !round.results.some(r=>r.playerId===a.playerId));
  const first=pending[0],check=checkFor(first?.nearby,pressure);
  if(!check) return;
  const group=pending.filter(a=>a.nearby===first.nearby);
  const [leader,...others]=group.map(({playerId})=>({playerId,characterId:party.find(h=>h.playerId===playerId)!.id}));
  return {id:newId(),scene,playerId:leader.playerId,partyPlayerIds:[],answers:[],suggestions:[],
    question:first.text,nearbyReturn:resume,skillCheck:{check,round,characterId:leader.characterId,
      others:others.length?others:undefined}};
}

// A new warning interrupts even an earlier request to open the container.
// Only one physical interaction can fire, in stable seat order.
export function resolveNearby(play:CampaignPlay,resume:Resume,round:SkillCheckRound,party:Character[],
    advantage:(h:Character)=>boolean=()=>false,rng?:Rng){
  const room=current(play);
  if(!room || room.areaId!==resume.areaId || !play.progress) throw Error("The exploration scene has changed.");
  const progress=play.progress;
  const state=progress.nearby!.find(s=>s.areaId===room.areaId)!;
  const seats=[...round.actions,...round.followers??[]].map(a=>a.playerId);
  const status=localStatus(state,seats);
  const record=(fact:Fact)=>remember(state,fact,seats);
  progress.revision++;
  const lines:string[]=[];
  const events:ToolEvent[]=[];
  let updated:Character|undefined;
  const name=(h:Character)=>characterNarrationName(h,party);
  const names=(heroes:Character[])=>new Intl.ListFormat("en").format(heroes.map(name));
  const actors=(action:NearbyAction)=>round.actions.flatMap(a=>{
    const hero=party.find(h=>h.playerId===a.playerId);
    return a.nearby===action && hero && heroStatus(hero)==="standing"?[hero]:[];
  });
  const winners=(action:NearbyAction)=>{
    const rolls=actors(action).flatMap(h=>round.results.flatMap(r=>r.playerId===h.playerId && r.success?[{h,total:r.total??0}]:[]));
    const high=Math.max(...rolls.map(r=>r.total));
    return rolls.filter(r=>r.total===high).map(r=>r.h);
  };
  const looking=actors("look");
  const detail=looking.length?nextDetail(room,state,seats):-1;
  if(looking.length && detail===0 && play.plan){
    const area=play.plan.areas.find(a=>a.id===room.areaId);
    const index=play.plan.preparation?.puzzles.findIndex(p=>p.areaId===room.areaId)??-1;
    if(area && index>=0 && !progress.exploration.some(e=>e.kind==="puzzle" && e.index===index)){
      const hint=puzzleLead(play.plan,index,play.narrative,{areaId:room.areaId,location:area.name,witnesses:seats});
      if(hint) lines.push(hint.lead);
    }
  }
  room.details.forEach(({subject,finding},i)=>{
    const action=`detail${i}` as NearbyAction;
    const readers=i===detail?looking:actors(action);
    if(!readers.length || state.seen.includes(i) && hasWitness(state,action,seats)) return;
    if(!state.seen.includes(i)) state.seen.push(i);
    record(action);
    lines.push(`${names(readers)} ${readers.length===1?"studies":"study"} the ${subject}. ${finding}`);
  });
  const cache=room.cache;
  if(looking.length && cache && available(state) && !introduced(state,seats)){
    record("look");
    lines.push(cache.warning);
  }
  let elapsed=false;
  let saved:boolean|undefined;
  const result=(finder?:Character)=>{
    // Only an interaction that spent the site can yield gear. Apply it to
    // the post-save hero so inventory never rolls back damage or lost focus.
    if(finder && cache?.gear){
      const change=changeInventory([updated??finder],{recipientId:finder.id,item:cache.gear,quantity:1},"add");
      if(change.ok){
        updated=change.character;
        const item=TRACKED_ITEMS.get(cache.gear)!.name.split(", ").reverse().join(" ").toLowerCase();
        lines.push(`${name(finder)} finds and takes the ${item}.`);
      } else lines.push(`${name(finder)} has no room for another item.`);
    }
    return {text:lines.join("\n\n")||"Everyone takes a moment to look around.",events,updated,elapsed,saved};
  };
  if(!cache || !available(state)) return result();
  const {subject,inside,interaction}=cache;
  const verb=interaction?.verb.toLowerCase()??"open";
  const use=`${verb==="cross"?"crosses":verb+"s"} the ${subject}`;
  const trap=state.armed?cache.trap:undefined;
  const [opener]=actors("open");
  const search=actors("search"),inspect=actors("inspect"),tools=actors("disarm");
  if(!opener && !search.length && !inspect.length && !tools.length && !actors("bypass").length){
    if(actors("leave").length){
      state.status="left";
      lines.push(`The party leaves the ${subject} alone.`);
    }
    if(!looking.length || state.status==="left") return result();
  }
  for(const a of ["search","inspect"] as const){
    if(!actors(a).length) continue;
    if(!state.tried.includes(a)) state.tried.push(a);
    record(a);
    const failed=actors(a).filter(h=>round.results.some(r=>r.playerId===h.playerId && !r.success));
    if(failed.length) lines.push(`${names(failed)} can’t tell ${a==="search"?"whether anything is out of place":"what will happen next"}.`);
  }
  const found=winners("search"),solved=winners("inspect");
  const difficulty=play.session.difficulty??DEFAULT_CAMPAIGN_DIFFICULTY;
  const spotters=found.length?found:party.filter(h=>!search.includes(h) && heroStatus(h)==="standing" &&
    (!looking.length || opener || tools.length || looking.includes(h)) && passiveTrapNotice(h,difficulty,state.pressure,advantage(h)));
  if(!trap && (found.length || solved.length)){
    state.status="understood";
    record("understood");
    lines.push(`${names(solved.length?solved:found)} can see it’s safe to ${verb} the ${subject}.`);
  }
  if(trap && (solved.length || status==="untouched" && spotters.length)){
    if(spotters.length && status==="untouched") lines.push(`${names(spotters)} ${spotters.length===1?"spots":"spot"} the danger. ${trap.sign}`);
    if(solved.length) lines.push(`${names(solved)} ${solved.length===1?"works":"work"} out the trick. ${trap.mechanism}`);
    record("noticed");
    if(solved.length) record("understood");
    if(state.status!=="understood") state.status=solved.length?"understood":"noticed";
    if(opener) lines.push(`${name(opener)} stops just in time.`);
    return result();
  }
  const [careful]=actors("bypass");
  if(trap && careful && status==="understood"){
    state.status="bypassed";
    lines.push(`${name(careful)} finds a way around the trigger and ${use} safely. ${inside}`);
    return result(careful);
  }
  const disarmed=winners("disarm");
  if(trap && disarmed.length){
    state.status="disarmed";
    lines.push(`${names(disarmed)} ${disarmed.length===1?"disconnects":"disconnect"} the trigger. ${inside}`);
    return result(disarmed[0]);
  }
  const target=tools[0]??opener;
  if(!target) return result();
  if(!trap){
    state.status="opened";
    lines.push(`${name(target)} ${use}. ${inside}`);
    return result(target);
  }
  state.status="triggered";
  const hit=explorationTrap(target,difficulty,trap.effect,state.pressure,rng);
  const save=hit.save;
  saved=save.success;
  lines.push(`${name(target)} ${tools.length?"slips while working on the trigger":use}. ${trap.release}`);
  lines.push(`${name(target)} ${save.success?"reacts in time":"is caught"} (${hit.ability==="dex"?"Dexterity":"Constitution"} save: ${save.total}).`);
  if(!save.success) lines.push(trap.miss);
  let damage=0;
  if(hit.amount){
    const protection=consumeEndurance(progress,target.id,hit.amount);
    progress.explorationSpells=protection.progress.explorationSpells;
    damage=hit.amount-protection.absorbed;
    updated=damageHero(target,damage);
    lines.push(`${name(target)} takes ${damage} damage.`);
    const focus=resolveExplorationConcentration(progress,updated,damage,rng,target);
    if(focus) lines.push(focus.result.summary);
  }
  if(hit.minutes){
    const delay=applyProgressCommand(play,{kind:"advance-time",revision:progress.revision,minutes:hit.minutes},party);
    if(delay.ok){
      play.progress=delay.progress;
      elapsed=true;
      lines.push(`${hit.minutes===1?"A minute passes":`${hit.minutes} minutes pass`} before everyone is ready to move on.`);
    }
  }
  events.push({name:"trap_save",input:{targetId:target.id},result:{...hit,appliedDamage:damage,hp:updated?.hp??target.hp}});
  lines.push(inside);
  return result(target);
}
