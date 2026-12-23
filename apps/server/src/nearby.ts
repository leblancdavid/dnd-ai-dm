import {DEFAULT_CAMPAIGN_DIFFICULTY,THIEVES_TOOLS,TRACKED_ITEMS,characterSupplies,type CampaignPlan,type CampaignPlay,type CampaignProgress,type Character,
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
import {inspectionDetail,sceneSite} from "./adventures/scene-sites";
import {winterExploration} from "./adventures/nearby";
import {available,checkFor,hasMirror,introduced,linkedGlimpse,nextDetail,siteEdges,siteOutcome} from "./site-graph";

type State=NonNullable<CampaignProgress["nearby"]>[number];
type Menu=NonNullable<PlayerDecisionView["nearby"]>;
type Resume=NonNullable<PlayerDecision["nearbyReturn"]>;
const startState=(areaId:string,pressure=0,armed=false):State=>({areaId,pressure,armed,status:"untouched",seen:[],tried:[]});
type Fact=NonNullable<State["knowledge"]>[number]["fact"];
export const exploring=(d:PlayerDecision)=>d.answers.some(a=>a.input.kind==="explore");
// The final lock leads straight into the climax. Don't introduce a second
// investigation there. Saved parties can still finish an exposed cache.
export function finalLock(plan:CampaignPlan,areaId:string){
  const index=plan.mainStory.climax?.requiredBattle?.afterPuzzle;
  return index!==undefined && plan.preparation?.puzzles[index]?.areaId===areaId;
}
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


// Call only when committing the returned line to this audience's narration.
export function introduceSite(play:CampaignPlay,areaId:string|null,seats:string[],party:Character[],intent:string,finding:string){
  const {plan,narrative}=play;
  const room=current(play);
  if(!plan || !room?.cache?.glimpse || !play.progress || room.areaId!==areaId || !seats.length ||
      narrative?.finale || finalLock(plan,areaId) || narrative?.mechanisms?.some(m=>m.outcome &&
        plan.preparation?.puzzles[m.index]?.areaId===areaId)) return;
  const area=plan.areas.find(a=>a.id===areaId);
  if(!area) return;
  const subject=observationSubject(plan,narrative,{areaId,location:area.name,witnesses:seats},intent);
  const line=subject && linkedGlimpse(area,room,subject,finding);
  if(!line) return;
  const state=visit(play,room,party.filter(h=>h.playerId && seats.includes(h.playerId)));
  if(!available(state) || introduced(state)) return;
  remember(state,"look",seats);
  play.progress.revision++;
  return line;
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
  const edges=siteEdges(room,state,!!hero && hasTools(hero),exploring(d),!!hero && hasMirror(hero));
  const options=finalLock(play.plan,room.areaId) && !exploring(d) ? edges.filter(o=>o.action!=="look") : edges;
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
  // Validate every resumed action before changing any state. In particular,
  // a successful Perception roll cannot settle an Investigation or disarm.
  const allowed=new Map<string,NearbyAction>();
  for(const a of round.actions) {
    const hero=party.find(h=>h.playerId===a.playerId);
    if(!a.nearby || !hero || heroStatus(hero)!=="standing") continue;
    const legacy=/^detail[0-5]$/.test(a.nearby) && !!room.details[Number(a.nearby.at(-1))];
    if(!legacy && !siteEdges(room,state,hasTools(hero),true,hasMirror(hero)).some(o=>o.action===a.nearby)) continue;
    const expected=checkFor(a.nearby,state.pressure);
    if(expected) {
      const rolls=round.results.filter(r=>r.playerId===a.playerId);
      if(rolls.length!==1 || rolls[0].success===undefined ||
        ("skill" in expected ? rolls[0].skill!==expected.skill : rolls[0].tool!==expected.tool))
        throw Error("A matching exploration roll is required.");
    }
    allowed.set(a.playerId,a.nearby);
  }
  const {status}=state;
  const record=(fact:Fact)=>remember(state,fact,seats);
  progress.revision++;
  const lines:string[]=[];
  const events:ToolEvent[]=[];
  let updated:Character|undefined;
  const name=(h:Character)=>characterNarrationName(h,party);
  const names=(heroes:Character[])=>new Intl.ListFormat("en").format(heroes.map(name));
  const actors=(action:NearbyAction)=>round.actions.flatMap(a=>{
    const hero=party.find(h=>h.playerId===a.playerId);
    return allowed.get(a.playerId)===action && hero?[hero]:[];
  });
  const winners=(action:NearbyAction)=>{
    const rolls=actors(action).flatMap(h=>round.results.flatMap(r=>r.playerId===h.playerId && r.success?[{h,total:r.total??0}]:[]));
    const high=Math.max(...rolls.map(r=>r.total));
    return rolls.filter(r=>r.total===high).map(r=>r.h);
  };
  const looking=actors("look");
  const detail=looking.length?nextDetail(room,state):-1;
  if(looking.length && detail===0 && play.plan){
    const area=play.plan.areas.find(a=>a.id===room.areaId);
    const index=play.plan.preparation?.puzzles.findIndex(p=>p.areaId===room.areaId)??-1;
    if(area && index>=0 && !progress.exploration.some(e=>e.kind==="puzzle" && e.index===index)){
      const hint=puzzleLead(play.plan,index,play.narrative,{areaId:room.areaId,location:area.name,witnesses:seats});
      if(hint) lines.push(hint.lead);
    }
  }
  room.details.forEach(({subject,finding,reaction},i)=>{
    const action=`detail${i}` as NearbyAction;
    const readers=i===detail?looking:actors(action);
    if(!readers.length || state.seen.includes(i)) return;
    state.seen.push(i);
    record(action);
    const color=play.session.storyDetail!=="concise" && reaction ? ` ${reaction}` : "";
    lines.push(`${names(readers)} ${readers.length===1?"studies":"study"} the ${subject}. ${finding}${color}`);
  });
  const cache=room.cache;
  if(looking.length && cache && available(state) && !introduced(state)){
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
        state.recipient=finder.playerId??undefined;
        const item=TRACKED_ITEMS.get(cache.gear)!.name.split(", ").reverse().join(" ").toLowerCase();
        lines.push(`${name(finder)} finds and takes the ${item}.`);
      } else lines.push(`${name(finder)} has no room for another item.`);
    }
    return {text:lines.join("\n\n")||"Everyone takes a moment to look around.",events,updated,elapsed,saved};
  };
  if(cache && status==="left" && actors("reconsider").length) {
    // Reopen the decision, never the contents or the spent checks.
    const knows=(fact:Fact)=>state.knowledge?.some(k=>k.fact===fact);
    state.status=knows("understood")?"understood":state.armed && knows("noticed")?"noticed":"untouched";
    lines.push(`${names(actors("reconsider"))} ${actors("reconsider").length===1?"returns":"return"} to the ${cache.subject}.`);
    if(state.armed && state.status!=="untouched") lines.push("The trigger is still in place.");
    return result();
  }
  if(!cache || !available(state)) return result();
  const {subject,inside,interaction}=cache;
  const verb=interaction?.verb.toLowerCase()??"open";
  const use=`${verb==="cross"?"crosses":verb+"s"} the ${subject}`;
  const trap=state.armed?cache.trap:undefined;
  const [opener]=actors("open");
  const search=actors("search"),mirrors=actors("mirror"),inspect=[...actors("inspect"),...mirrors],tools=actors("disarm");
  const [careful]=actors("bypass");
  if(!allowed.size) return result();
  if(mirrors.length) lines.push(`${names(mirrors)} ${mirrors.length===1?"angles a steel mirror":"angle their steel mirrors"} to see the other side of the ${subject}.`);
  for(const a of ["search","inspect","mirror"] as const){
    if(!actors(a).length) continue;
    if(!state.tried.includes(a)) state.tried.push(a);
    record(a==="mirror"?"inspect":a);
    const failed=actors(a).filter(h=>round.results.some(r=>r.playerId===h.playerId && !r.success));
    if(!failed.length) continue;
    const who=names(failed);
    if(a==="search") {
      lines.push(`${who} ${failed.length===1?"checks":"check"} the area around the ${subject} but can’t pick out any clear sign of danger.`);
      continue;
    }
    const uncertainty=status==="noticed" ? "how to avoid the danger" : `whether it’s safe to ${verb}`;
    if(a==="mirror") {
      lines.push(`Even in the reflection, ${who} can’t tell ${uncertainty}.`);
      continue;
    }
    const area=play.plan?.areas.find(place=>place.id===room.areaId);
    const detail=inspectionDetail(area?.name,subject);
    lines.push([detail,`${who} ${failed.length===1?"studies":"study"} the ${subject} from several angles but can’t tell ${uncertainty}.`]
      .filter(Boolean).join(" "));
  }
  const found=winners("search"),solved=winners(mirrors.length?"mirror":"inspect");
  const difficulty=play.session.difficulty??DEFAULT_CAMPAIGN_DIFFICULTY;
  const spotters=found.length?found:party.filter(h=>!search.includes(h) && heroStatus(h)==="standing" &&
    (!looking.length || opener || tools.length || looking.includes(h)) && passiveTrapNotice(h,difficulty,state.pressure,advantage(h)));
  const disarmed=winners("disarm");
  state.status=siteOutcome(state,{
    open:!!opener,bypass:!!careful,leave:!!actors("leave").length,checking:!!(search.length||inspect.length),
    disarm:!!tools.length,disarmed:!!disarmed.length,spotted:trap?!!spotters.length:!!found.length,understood:!!solved.length,
  });
  // Only suggest a follow-up when this round leaves the question open.
  // A simultaneous discovery, warning or opening should speak for itself.
  if(state.status===status && available(state) && (search.length || inspect.length) && !found.length && !solved.length) {
    const options=siteEdges(room,state,false,false);
    const next=options.find(o=>o.action==="search" || o.action==="inspect")??options.find(o=>o.action==="look");
    if(next) lines.push(`You could ${next.text[0].toLowerCase()}${next.text.slice(1)} or leave it for later.`);
    else if(!state.tried.includes("mirror") && state.tried.includes("inspect") &&
        party.some(h=>h.playerId && seats.includes(h.playerId) && heroStatus(h)==="standing" && hasMirror(h)))
      lines.push("A steel mirror could give you another angle. You can also leave this for later.");
    else lines.push("You can leave this for later and follow another lead.");
  }
  if(state.status==="left"){
    lines.push(`The party leaves the ${subject} alone.`);
    return result();
  }
  if(!trap && (found.length || solved.length)){
    record("understood");
    lines.push(`${names(solved.length?solved:found)} can see it’s safe to ${verb} the ${subject}.`);
  }
  if(trap && (solved.length || status==="untouched" && spotters.length)){
    if(spotters.length && status==="untouched") lines.push(`${names(spotters)} ${spotters.length===1?"spots":"spot"} the danger. ${trap.sign}`);
    if(solved.length) lines.push(`${names(solved)} ${solved.length===1?"works":"work"} out the trick. ${trap.mechanism}`);
    record("noticed");
    if(solved.length) record("understood");
    if(available(state)){
      if(opener) lines.push(`${name(opener)} stops just in time.`);
      return result();
    }
  }
  if(state.status==="bypassed" && careful){
    lines.push(`${name(careful)} finds a way around the trigger and ${use} safely. ${inside}`);
    return result(careful);
  }
  if(state.status==="disarmed"){
    lines.push(`${names(disarmed)} ${disarmed.length===1?"disconnects":"disconnect"} the trigger. ${inside}`);
    return result(disarmed[0]);
  }
  const target=tools[0]??opener;
  if(!target) return result();
  if(state.status==="opened"){
    lines.push(`${name(target)} ${use}. ${inside}`);
    return result(target);
  }
  if(!trap || state.status!=="triggered") return result();
  state.triggeredAt=progress.elapsedMinutes+(progress.activityMinutes??0);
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
