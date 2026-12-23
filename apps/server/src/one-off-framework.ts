import type { CampaignPlan, OneOffHours, Scenario } from "@dnd/shared";
import { draftPacing } from "./one-off";
import {nearbyRooms,type ExplorationSet} from "./adventures/nearby";
import { focusScreen, lockDetails, tabRepair, type TabRepair } from "./adventures/screen-locks";
import { compileKeyBank, keyBankDraft } from "./story-key-bank";
import { battleHandoff, travelObstacle } from "./story-route";
import { emptyMemory } from "./story-state";

// The schema checks map connectivity with every edge open. Walk the
// advertised itinerary with only earlier obstacles cleared. This private
// rehearsal must never grant victories or discoveries to a real table.
export function routeProblem(plan:CampaignPlan,requireProgress=false) {
  if(plan.length!=="one-off" || !plan.oneOffRoute) return;
  let current=plan.openingAreaId;
  const settled=new Set<number>();
  const memory=emptyMemory();
  memory.defeatedEncounters=[];
  const site=({kind,index}:NonNullable<CampaignPlan["oneOffRoute"]>[number])=>
    kind==="puzzle" ? plan.preparation!.puzzles[index].areaId : plan.encounters[index].areaId;
  function canReach(target:string) {
    const reachable=new Set([current]);
    for(const area of reachable) {
      if(reachable.has(target)) break;
      for(const edge of plan.routes) {
        const next=edge.from===area ? edge.to : edge.to===area ? edge.from : undefined;
        if(next && !reachable.has(next) && !travelObstacle(plan,area,next,memory,settled)) reachable.add(next);
      }
    }
    return reachable.has(target);
  }
  for(const [i,beat] of plan.oneOffRoute.entries()) {
    const {kind,index}=beat;
    const target=site(beat);
    if(!canReach(target))
      return `Provide an open path from ${current} to ${target} before ${kind} ${index}. Check for a gate whose controls are on the far side.`;
    current=target;
    if(kind==="puzzle") {
      // Fresh one-offs put each early device on the route to the next
      // beat. Check the whole map: a second open path defeats the gate.
      const next=plan.oneOffRoute[i+1];
      const climax=plan.mainStory.climax;
      if(requireProgress && next) {
        if(next.kind==="combat" && next.index===climax?.encounterIndex) {
          if(climax.requiredBattle?.afterPuzzle!==index)
            return `Make puzzle ${index} release the final confrontation with requiredBattle.afterPuzzle=${index}.`;
        } else if(canReach(site(next))) {
          return `Puzzle ${index} is unnecessary: ${site(next)} is already reachable. Gate the forward route with afterPuzzle=${index} and remove open shortcuts.`;
        }
      }
      settled.add(index);
    }
    if(kind==="combat") {
      const prerequisite=plan.mainStory.climax?.encounterIndex===index
        ? plan.mainStory.climax.requiredBattle?.afterPuzzle : undefined;
      if(prerequisite!==undefined && !settled.has(prerequisite))
        return `Combat ${index} requires puzzle ${prerequisite} outside the preceding main route.`;
      const pending=battleHandoff(plan,memory,settled,current);
      if(pending?.index===index && pending.waiting)
        return `Combat ${index} depends on ${pending.waiting.title} before the party can complete it.`;
      memory.defeatedEncounters.push(index);
    }
  }
}

type Choice = [lever:string, price:string, result:string, aftermath:string];
type Speaker = [name:string, role:string, account:string];
export type AdventureTheme = {
  exploration?:ExplorationSet;
  sentry:string;
  passage:string;
  echoRelease:string;
  token:string;
  hazard:{name:string; title:string; warning:string; trigger:string; success:string; setback:string; consequence:string};
};
// Constrain each device to clue styles that make sense when read aloud.
// The key bank still proves uniqueness and that both readings are needed.
export type AdventureStyle = {
  crossing:"elimination"|"sequence"|"traces"|"matching";
  echoes:"sequence"|"testimony";
  keys:"matching"|"allocation"|"experiment"|"adjacency"|"sequence";
  sockets:"adjacency"|"allocation"|"elimination"|"traces"|"experiment";
  post:[name:string,approach:string,atmosphere:string];
  celebration:[reward:string,missed:string,coda:string];
};
type Obstacle = [reason:string,change:string,goal:string];
export type AdventureStory = {
  // A physical problem can replace the standard protective screen. Its
  // cause and purpose precede any description of how to operate it.
  repair?:{subject:string;spare:string;cost:string;leverage:string;warning:string;hazard:AdventureTheme["hazard"];
    tabs?:TabRepair;
    approachSpares?:Partial<Record<keyof typeof lockDetails,string>>;
    device:Partial<Record<keyof typeof lockDetails,string>>};
  resolution?:{target:string;commands:[string,string];ready:string};
  handoffChoice?:{command:string;choice:Choice;scene:readonly [string,string]};
  history?:import("@dnd/shared").StoryBible;
  keeperFollowUp?:{topic:string;answer:string};
  keeperQuestions?:{prompt:string;topic:string;answer:string;question:string;after:"account"|"note"|"previous"}[];
  containment?:{command:string;result:string;question:string};
  locks?:{approach:[Obstacle,Obstacle,Obstacle];screen:Obstacle};
  previousStage?:string;
  explorationOffset?:number;
  style:AdventureStyle;
  places:[opening:string,investigation:string,finale:string];
  witness:Speaker;
  keeper:Speaker;
  introduction:[world:string, community:string, arrival:string];
  shortWorld:string;
  atmosphere:[opening:string,trail:string,final:string];
  reactions:[witness:string,object:string,evidence:string,keeper:string];
  hook:string;
  gesture:string;
  curiosity:[subject:string,finding:string];
  followUp:[subject:string,detail:string,reply:string];
  conversationCoda?:string;
  sideDetails:[[subject:string,finding:string],[subject:string,finding:string]];
  trailReactions?:[record:string,firstDetail:string,secondDetail:string];
  closeStudy?:{subject:string;finding:string};
  keepsake?:{item:string;recipient:number;response:string;coda?:string};
  evidence:[subject:string,appearance:string];
  note:string;
  scene:string;
  trail:string;
  patrol:string;
  quest:string;
  trace:string;
  record:string;
  truth:string;
  foes:string;
  foe:string;
  mission?:import("@dnd/shared").BattleMission;
  symbols:[key:string,socket:string,decoy:string];
  landmarks:[destination:string,other:string,third:string];
  tune:string;
  discovery:string;
  voices:[guide:string,keeper:string];
  alarm:string;
  thanks:string;
  journey:[departure:string,midpoint:string,approach:string];
  threat:string;
  finale:"crossing"|"echoes"|"keys"|"sockets";
  stage:string;
  screen:string;
  lead:[object:string,finding:string,detail:string,success:string,failure:string];
  loss:string;
  choices:[Choice,Choice];
};

type Blueprint=Scenario["blueprint"];
type Area=Blueprint["areas"][number];
type Encounter=Blueprint["encounters"][number];
type Roster=Record<number,Record<number,string[]>>;
type Framework={
  title:string; setting:string; tone:string; hours:OneOffHours; alternate?:boolean;
  story:AdventureStory; theme:AdventureTheme; finalRoster:Roster; patrolRoster:Roster;
};

function speaker([name,role,account]:Speaker,areaId:string,motive:string,voice:string) {
  return {name,role,areaId,motive,portrayal:`Speak as the ${role}. ${voice}`,
    conversation:{knows:account,suspects:"The controls may still work.",mistaken:"Expected an ordinary evening.",
      conceals:"Worries about making things worse.",trade:"Shares the account freely.",initiates:"Asks what the visitors have noticed.",
      voice,reaction:"Answer a hero’s specific concern before asking a new question.",changesMind:"Direct evidence outweighs a guess.",routine:`Works here as ${role}.`},
    agenda:{fear:"Time running out.",belief:motive,offstage:"Stays at this post.",leverage:"Ask about the work here."}};
}

function location(id:string,name:string,description:string,objects:string,goal:string,obstacle:string,evidence:string,departure:string):Area {
  return {id,name,description,atmosphere:"Footsteps echo in the distance.",
    geography:{entry:"A level approach allows a return trip.",distances:"Ten feet to the nearest fittings.",elevation:"Level ground.",
      sight:description,concealed:"Anything beyond a closed barrier is out of sight.",objects,hazards:obstacle},
    discovery:evidence,scene:{goal,obstacle,pressure:"Time is short.",evidence,choice:goal,departure,complete:departure,consequence:"Keep spent supplies and changes on return."}};
}

// Station order follows the pacing table. Use a separate area for the
// patrol: a puzzle opens its own exit, persuasion opens only the next one.
const devices=[
  {device:"crossing",room:"Tile Walk",target:"arch",other:"well",third:"mill",sources:"survey",spare:"silk banner"},
  {device:"echoes",room:"Echo Gallery",target:"chime",other:"drum",third:"pipe",sources:"workshop",spare:"silver whistle"},
  {device:"keys",room:"Clock Room",target:"bolt",other:"fan",third:"lamp",sources:"workshop",spare:"brass medal"},
  {device:"sockets",room:"Switch Hall",target:"screen",other:"clock",third:"bell",sources:"correspondence",spare:"singing clock"},
] as const;

// Older saved plans predate catalog IDs. The final device distinguishes
// their two arrangements, even on routes with several earlier puzzles.
export function savedArrangement(plan:CampaignPlan,story:AdventureStory) {
  const last=plan.preparation?.puzzles.at(-1);
  if(last?.areaId!=="final") return;
  if(story.repair?.tabs && last.title===story.repair.tabs.title) return false;
  const index=devices.findIndex(d=>d.device===story.finale);
  const title=(offset:number)=>`${story.places[0]}: ${devices[(index+offset)%devices.length].room}`;
  if(last.title===title(0)) return false;
  if(last.title===title(2)) return true;
}

const stationDetail={
  crossing:"Three ribbons of tile curl away behind painted screens.",
  echoes:"The brass gongs gleam like three small moons.",
  keys:"Three springs quiver under a row of keys.",
  sockets:"A loose peg rolls against the rim of the glass strip.",
};
const release={
  crossing:"Shutters seal the two unused paths.",
  keys:"With a clunk, the brass bolt slides back.",
  sockets:"A thread of light races along the glass and up the frame.",
};

export function buildOneOff({title,setting,tone,hours,alternate,story:s,theme,finalRoster,patrolRoster}:Framework) {
  const {route,puzzles:count,encounters}=draftPacing(hours);
  const last=count-1,finalIndex=encounters-1;
  const [start,middle,end]=s.places;
  const [guide,role,account]=s.witness;
  const [keeper,job]=s.keeper;
  const [post,approach,watch]=s.style.post;
  const [reward,missed,publicCoda]=s.style.celebration;
  const {sentry}=theme;
  const hazard=s.repair?.hazard??theme.hazard;
  const unique=(values:string[])=>new Set(values.map(v=>v.trim().toLowerCase())).size===values.length;
  if(!unique([guide,keeper]) || !unique(s.choices.map(c=>c[0])) || s.mission && !unique(s.mission.actions))
    throw new Error(`${title}: give each speaker, lever and mission action a distinct name within its group.`);
  if(!unique([s.lead[0],s.curiosity[0],s.followUp[0],"notice"]))
    throw new Error(`${title}: duplicate investigation subject can make an opening or follow-up ambiguous.`);
  const cast=[speaker(s.witness,"start",s.quest,s.voices[0]),speaker(s.keeper,"final",s.keeper[2],s.voices[1])];
  for(const npc of cast) {
    const person=s.history?.entities.find(e=>e.kind==="person" && e.name===npc.name);
    const account=s.history?.world?.witnesses.find(w=>w.person===person?.id);
    if(!person || !account) continue;
    npc.motive=person.purpose;
    npc.agenda.belief=account.believes;
    npc.agenda.offstage=account.absentAction;
    npc.conversation.knows+=` ${person.origin} ${person.knowledge} ${person.limits}`;
    npc.conversation.suspects=account.believes;
  }
  const target=s.resolution?.target??"both levers";
  const choice=([lever,price,result,aftermath]:Choice,command:string)=>{
    return {approach:command,consequence:price,objective:{condition:`lever-${lever}`,commands:[command],result,aftermath,
      explanation:`${command}. ${price}`}};
  };
  const choices=s.choices.map((c,i)=>choice(c,s.resolution?.commands[i]??`Pull the ${c[0]} lever`));
  const decision=choices.map(c=>c.objective.explanation).join(" ");
  const finaleRoutes:NonNullable<CampaignPlan["mainStory"]["climax"]>["routes"]=[...choices];
  if(s.handoffChoice) {
    if(!s.keepsake) throw Error("A handoff choice needs a keepsake.");
    finaleRoutes.push({...choice(s.handoffChoice.choice,s.handoffChoice.command),requiresHandoff:s.keepsake.item});
  }
  const finalDevice=devices.findIndex(d=>d.device===s.finale);
  const deviceAt=(index:number)=>devices[(finalDevice+4-last+index+(alternate ? 2 : 0))%devices.length];
  const stations=route.map(({kind,index})=>{
    if(kind==="investigation") return {id:"trail",name:middle};
    if(kind==="combat") return index===finalIndex ? undefined : {id:"patrol",name:post};
    return index===last ? {id:"final",name:end} : {id:`station-${index}`,name:index===0 ? middle : deviceAt(index).room};
  }).filter(a=>a!==undefined);
  if(!unique([start,...stations.map(a=>a.name)])) throw new Error(`${title}: travel requires distinct room names.`);
  const first=stations[0].name;
  const [object,finding,detail,success,failure]=s.lead;
  const trigger=`${finding} The ${detail} may reveal more to a sharp eye.`;
  const travel=`Travel to ${first}`,ask=`Ask ${guide} what happened`,read="Read the notice",inspect=`Inspect the ${object}`;
  const [curiosity,extra]=s.curiosity;
  const explore=`Inspect the ${curiosity}`;
  const [subject,observation,reply]=s.followUp;
  const closer=`Inspect the ${subject}`, inquire=`Ask ${guide} about the ${subject}`;
  const study=`Study the ${detail}`;
  const check={skill:"perception" as const,dc:10,reason:`Pick out the fine details in the ${detail}.`};
  const startArea=location("start",start,s.scene,`${guide}, notice, ${object}, ${curiosity}`,s.quest,
    trigger,`${account} ${s.trace}`,`${first} is accessible without a roll.`);
  startArea.observations=[
    {kind:"ask",reaction:s.reactions[0],publicIntroduction:true,readableAfter:[detail],subjects:[guide,role],commands:[ask,`Ask ${guide} what needs attention`],
      finding:`${guide} ${s.gesture} “${account}”`,question:"What catches your attention?",suggestions:[read,explore]},
    {kind:"read",subjects:["notice",`notice pointing to ${first}`,`notice that points to ${first}`],readableAfter:[detail],
      commands:[read,"Inspect the notice"],finding:s.trace,
      question:"What stands out to you?",suggestions:[ask,travel]},
    {kind:"inspect",factId:"first-inspection",reaction:s.reactions[1],subjects:[object],commands:[inspect],finding,
      question:`What do you make of the ${detail}?`,suggestions:[explore,travel]},
    {kind:"inspect",factId:"curiosity",readableAfter:[detail],subjects:[curiosity],commands:[explore],finding:extra,
      question:`What do you make of the ${subject}?`,suggestions:[closer,inquire]},
    {kind:"inspect",factId:"closer-look",requiresFact:"curiosity",requires:extra,readableAfter:[detail],subjects:[subject],commands:[closer],finding:observation,
      question:`What might explain that?`,suggestions:[inquire,travel]},
    {kind:"ask",factId:"follow-up",requiresFact:"curiosity",requires:extra,readableAfter:[detail],subjects:[guide,subject],commands:[inquire],finding:`${guide} says, "${reply}"`,
      question:`What do you want to check next?`,suggestions:[closer,travel]}];
  const areas:Area[]=[startArea];
  const puzzles:Blueprint["preparation"]["puzzles"]=[];
  const fights:Encounter[]=[];
  const protect={kind:"protect" as const,rounds:1,goal:"Finish with everyone standing.",success:"Every hero is standing at victory.",failure:"A hero is down at victory."};
  const prep={act:1,partyVariants:[]};
  for(const [i,{id,name}] of stations.entries()) {
    const next=stations[i+1];
    if(id==="trail"){
      const [subject,appearance]=s.evidence;
      const examine=`Inspect the ${subject}`;
      const area=location(id,name,`${s.trail}\n\n${appearance} A framed record hangs beside the path to ${end}.`,`framed record, path, ${subject}`,
        "Check the record or follow the trail.","The writing is faded but legible.",s.record,`The path leads to ${end}.`);
      area.observations=[{kind:"read",onArrival:true,commands:["Read the record","Inspect the record"],subjects:["record","framed record","framed record beside the path"],
        finding:s.record,question:"What stands out to you?",suggestions:[examine,`Travel to ${end}`]},
        {kind:"inspect",onArrival:true,commands:[examine],subjects:[subject],finding:s.discovery,reaction:s.reactions[2],
          question:"What might explain that?",suggestions:["Read the record",`Travel to ${end}`]}];
      for(const [item,finding] of s.sideDetails) area.observations.push({
        kind:"inspect",onArrival:true,commands:[`Inspect the ${item}`],subjects:[item],finding,
        question:`What else catches your eye at ${name}?`,suggestions:["Read the record",examine],
      });
      areas.push(area);
      continue;
    }
    if(id==="patrol"){
      const setup=`${sentry} sentries block the exit to ${next.name}. One raises a hand. “${s.patrol}”`;
      const goal=`Reach ${next.name} by persuasion or victory.`;
      areas.push(location(id,name,setup,`${sentry.toLowerCase()} sentries, shields`,goal,"The sentries guard the exit.",`Their orders are to stop the ${s.foes}.`,
        `Only passage or victory clears the exit to ${next.name}.`));
      fights.push({kind:"combat",areaId:id,setup,objective:goal,monsterKeys:[],alternatives:"Persuade the sentries to allow passage.",
        prep:{...prep,opponentLabel:`${sentry} sentry`,layout:"close-quarters",challenge:protect,trigger:"Attack the sentries or force their exit.",
          passage:{to:next.id,defenders:"sentries",motive:`They fear the ${s.foes} will slip through.`,boundary:"Passage alone, no escort or supplies.",dc:10},
          aftermath:`The exit to ${next.name} is clear.`}});
      continue;
    }
    const index=puzzles.length,final=id==="final";
    const device=deviceAt(index);
    const repair=final?s.repair:undefined;
    const d={...device,spare:repair?.spare??s.repair?.approachSpares?.[device.device]??device.spare};
    // Follow the route, not the device rotation. The same hazard can be
    // controlled by different hardware in the alternate arrangement.
    const obstacle=final ? s.locks?.screen : s.locks?.approach[index];
    const opening=final ? "The screen opens" : `The gate opens to ${next.name}`;
    const purpose=obstacle?.[2] ?? (final ? "open the screen" : `open the gate to ${next.name}`);
    const result=repair && obstacle ? obstacle[1] : final ? [`${opening} and a guard rail rises in front of you.`,obstacle?.[1]].filter(Boolean).join(" ") :
      `${obstacle?.[1] ?? (d.device==="echoes"?theme.echoRelease:release[d.device])} ${opening}.`;
    const cost=repair ? repair.cost : final ? `${opening}, but the ${d.spare} breaks. The guard rail stays down, leaving you exposed.` :
      obstacle ? `The ${d.spare} breaks and you ${purpose}. ${opening}.` :
      `The ${d.spare} breaks and the gate opens to ${next.name}.`;
    const [key,socket,third]=s.symbols;
    const labels=d.device==="crossing" ? {target:s.landmarks[0],other:s.landmarks[1],third:s.landmarks[2]} :
      d.device==="keys" ? {target:key,other:socket,third} :
      d.device==="sockets" ? {target:socket,other:key,third} : {};
    const bypass=`Break the ${d.spare}`;
    const puzzle=repair?.tabs && !alternate ? tabRepair(repair.tabs,id,purpose,result,bypass,cost) :
      compileKeyBank(keyBankDraft.parse({...d,...labels,reasoning:s.style[d.device],areaId:id,title:`${s.places[0]}: ${d.room}`,crossingSurface:"tiles",purpose,result,bypass,cost}));
    puzzle.mechanics!.brokenSpare=d.spare;
    if(!final && d.device==="crossing") puzzle.mechanics!.crossingExit=next.id;
    puzzles.push(puzzle);
    const sources=puzzle.writtenSources!;
    const record=i===0 ? " A framed record hangs on the wall." : "";
    const evidence=i===stations.length-2 ? ` ${s.evidence[1]}` : "";
    if(!final) puzzle.context=lockDetails[d.device];
    const feature=final ? s.stage :
      `${i===0 ? s.trail : stationDetail[d.device]}\n\n${obstacle ? obstacle[0]+" " : ""}A closed gate bars the way to ${next.name}.`;
    const goal=obstacle ? `${obstacle[0]} ${purpose[0].toUpperCase()+purpose.slice(1)}.` : `Use the clues or pay the price to ${purpose}.`;
    const area=location(id,name,`${feature}${record}${evidence}`,
      `${puzzle.setup} ${final ? `note, ${hazard.name}, ${repair?.subject??"screen"}, ${s.resolution?.target??s.choices.map(c=>c[0]+" lever").join(" and ")}` : "gate"}`,goal,
      puzzle.mechanics!.rule,`Both the ${sources[0]} and the ${sources[1]} can be read freely. ${final ? s.note : record}`,
      final ? `${s.containment?"Contain or defeat":"Defeat"} the opposition before using ${target}.` : `The opened gate leads to ${next.name}.`);
    if(final && s.history?.world) area.discovery+=` Private: check permissions, spells and objects first. ${s.history.world.alternatives.map(a=>`${a.approach} ${a.effect} ${a.limit}`).join(" ")}`;
    const options=[`Read the ${sources[0]}`,`Read the ${sources[1]}`];
    area.observations=[];
    if(final) area.observations.push(
      {kind:"read",onArrival:true,commands:["Read the note","Inspect the note"],subjects:["note"],
        finding:s.note,question:"What do you make of that?",suggestions:options},
      {kind:"ask",reaction:s.reactions[3],onArrival:true,publicReply:true,commands:[`Ask ${keeper} what happened`],subjects:[keeper,job],
        finding:`${keeper} says, “${s.keeper[2]}”`,question:"What do you want to know?",suggestions:["Read the note",options[0]]});
    if(final && s.keeperFollowUp) {
      const {topic,answer}=s.keeperFollowUp;
      area.observations.push({kind:"ask",subjects:[keeper,topic],commands:[`Ask ${keeper} about ${topic}`],
        requires:area.observations.find(o=>o.publicReply)!.finding,finding:`${keeper} says, “${answer}”`,
        question:"What do you want to try?",suggestions:[`Inspect the ${s.repair?.subject??"locked screen"}`,"Discuss the next step"]});
    }
    if(final) for(const {prompt,topic,answer,question,after} of s.keeperQuestions??[]) {
      const source=after==="previous" ? area.observations.at(-1) : area.observations.find(o=>after==="note"?o.kind==="read":o.publicReply);
      if(!source) throw Error("Missing source for keeper question");
      area.observations.push({kind:"ask",subjects:[keeper,topic],commands:[prompt],
        requires:source.finding,finding:`${keeper} says, “${answer}”`,
        question,suggestions:[`Inspect the ${s.repair?.subject??"locked screen"}`,"Discuss the next step"]});
    }
    if(record) area.observations.push({kind:"read",onArrival:true,commands:["Read the record"],subjects:["record","framed record"],
      finding:s.record,question:"What stands out to you?",suggestions:options});
    if(evidence) area.observations.push({kind:"inspect",onArrival:true,commands:[`Inspect the ${s.evidence[0]}`],subjects:[s.evidence[0]],
      finding:s.discovery,reaction:s.reactions[2],question:"What might explain that?",suggestions:options});
    if(!area.observations.length) delete area.observations;
    areas.push(area);
  }
  if(s.keepsake) {
    const evidence=areas.flatMap(a=>a.observations??[]).find(o=>o.finding===s.discovery);
    if(!evidence) throw Error("A portable clue needs a visible source.");
    evidence.keepsake=s.keepsake;
  }
  const ambient:Record<string,string>={
    "Tile Walk":"The soles of your boots squeak on the polished tiles. Your voices sound small beneath the high roof.",
    "Echo Gallery":"Every footstep comes back a little softer. The brass hums against the soles of your boots.",
    "Clock Room":"The smell of clock oil hangs in the air. Even the smallest tick carries from one side of the room to the other.",
    "Switch Hall":"The glass catches your reflections at odd angles. A breath leaves a little cloud on its surface.",
  };
  for(const area of areas) area.atmosphere=area.id==="start" ? s.atmosphere[0] : area.id==="final" ? s.atmosphere[2]
    : area.id==="patrol" ? watch : area.name===middle ? s.atmosphere[1] : ambient[area.name] ?? area.atmosphere;
  const exploration=areas[hours===1 ? 1 : 0];
  const investigate:Encounter={kind:"exploration",areaId:exploration.id,setup:exploration.description,objective:"Follow the trail.",
    alternatives:"Inspect the evidence or continue without a roll.",monsterKeys:[],prep:{...prep,trigger:`Enter ${exploration.name}.`,aftermath:exploration.scene!.departure}};
  const opposition=`${s.threat} The ${s.foes} block ${target}. ${s.containment?"They can be contained before they reach it.":"They cannot be persuaded."}`;
  const escalation=`Approaching ${s.resolution?.target??"either lever"} starts combat. Retreat is possible by the return path.`;
  const finale:Encounter={kind:"combat",areaId:"final",setup:opposition,objective:`${s.containment?"Contain or defeat":"Defeat"} the ${s.foes} to reach ${target}.`,monsterKeys:[],
    alternatives:s.containment?.command??"Use any earned cover, focus attacks or fall back.",prep:{...prep,mission:s.mission,opponentLabel:s.foe,layout:"close-quarters",trigger:`After ${s.repair?"the repair or bypass":"the screen opens"}: ${escalation}`,
      aftermath:`${s.resolution?.ready??"Both levers are accessible."} ${decision}`,challenge:{...protect,teamBonus:{minPlayers:6,byRound:4,
        reward,missed,publicCoda}}}};
  const scenario:Scenario={
    title,setting,tone,premise:s.quest,quest:s.quest,worldIntroduction:s.introduction.join("\n\n"),
    openingScene:s.scene,openingHook:s.hook,
    openingDecision:{question:`Where do you start looking for answers?`,suggestions:[ask,inspect,read,explore],suggestionChecks:[null,null,null,null]},
    npcs:cast.map(({name,role})=>({name,role,description:`The ${role} on duty at ${name===guide ? start : end}.`})),
    hooks:[s.quest,s.scene,s.hook],
    blueprint:{environment:setting,openingAreaId:"start",areas,npcs:cast,oneOffRoute:route,
      nearby:theme.exploration && nearbyRooms(areas.filter(a=>a.id!=="patrol").map(a=>a.id),hours,
        theme.exploration,s.explorationOffset??0,hours===1?[]:s.sideDetails),
      routes:stations.map(({id},i)=>({from:areas[i].id,to:id,partyTravelMinutes:1,publicArrival:true,
          ...puzzles.some(p=>p.areaId===areas[i].id) && {afterPuzzle:puzzles.findIndex(p=>p.areaId===areas[i].id)},
         description:id==="final" ? s.journey[2] : id==="patrol" ? approach :
          i===0 ? s.journey[0] : i===stations.length-2 ? s.journey[1] : theme.passage})),
      encounters:hours===1 ? [investigate,finale] : hours===2 ? [finale,investigate] : [...fights,finale],
      mainStory:{conflict:s.truth,stakes:s.loss,milestones:[{areaId:stations[0].id,objective:s.quest,
        clue:{revelation:s.truth,discovery:s.discovery,fallback:"The keeper can describe what happened if asked."},
        skillChallenges:[{areaId:"start",requiresFact:"first-inspection",commands:[study],check,parallelObservations:[ask,read,explore],sharedMiss:`The finer details escape notice.`,
          trigger,success,setback:failure},
          {areaId:"final",commands:[`Secure the ${hazard.name}`],trigger:hazard.warning,
            check:{skill:"athletics",dc:10,reason:`Secure the heavy ${hazard.name}.`},success:hazard.success,setback:hazard.setback}]}],
        climax:{encounterIndex:finalIndex,decision,routes:finaleRoutes,payoff:"Show the chosen cost, any broken devices and witnessed changes.",
          requiredBattle:{identities:[`the ${s.foes}`],afterPuzzle:last,solveCover:true,opposition,escalation,
            leverage:s.repair?.leverage??"Solving the lock raises a guard rail the heroes can shelter behind. Bypassing it leaves the rail down.",
            warning:{text:`{count} ${s.foes} ${s.repair?.warning??"guard the levers."} ${s.threat} ${keeper} calls, “${s.alarm}”`,
              question:s.containment?.question??"Stand and fight, read the note or retreat?",confront:`Face the ${s.foes}`,inspect:"Read the note",
              ...(s.containment && {containment:{command:s.containment.command,result:s.containment.result}})}}},
        endings:[...choices.map(c=>c.objective.aftermath),`Defeat: ${s.loss}`,`Retreat before victory: ${s.loss}`,
          "After victory without a choice the controls remain free but unused. Preserve every cost already paid."]},
      sideStories:[{title:`A closer look at the ${detail}`,areaId:"start",hook:trigger,outcome:`On success: ${success} On a miss: ${failure}`}],
      detourGuidance:"Only check for extra detail after the first inspection. Never require a roll for a public clue.",
      preparation:{puzzles,partyGuidance:"Rotate readers, testers and speakers. Invite quieter voices before a costly choice.",
        invitations:[{areaId:"start",aptitudes:["perception"],opportunity:study,dilemma:"Look closer or follow the trail.",payoff:success}],
        branches:[{areaId:"start",affects:"start",npc:0,subject:detail,commands:[study],minutes:5,
          success,failure,delay:`${guide} waits by the notice.`,detour:`${guide} stays behind.`,negotiation:`${guide} offers a closer look.`,
           publicCoda:{success:`${guide} adds a sketch of the ${detail} to the notice.`,credited:`${guide} ${s.thanks}`,
            failure:`${guide} still puzzles over the ${detail}.`}}],
        mysteries:[{truth:s.truth,timeline:`${s.truth} ${s.scene}`,motive:s.keeper[2],contradiction:s.trace,
          leads:[{areaId:"start",source:"notice",clue:s.trace},{areaId:stations[0].id,source:"record",clue:s.record},{areaId:"final",source:"note",clue:s.note}]}],
        history:[{event:s.truth,presentDayImpact:s.scene}],
        developments:[{areaId:"start",trigger:"departure",npc:0,subject:"notice",change:`${guide} pins down the corners of the notice.`}],
        traps:[{areaId:"final",title:hazard.title,warning:hazard.warning,trigger:hazard.trigger,bypass:"Step around it or secure it.",consequence:hazard.consequence}],
        rewards:[{areaId:"final",title:"A Token of Thanks",condition:"Resolve the crisis after victory.",loot:`${keeper} offers each hero ${theme.token}.`}]}}
  };
  focusScreen(s,scenario.blueprint,deviceAt(last).device);
  const rosters:Record<number,Roster>={[finalIndex]:finalRoster};
  if(fights.length) rosters[0]=patrolRoster;
  return {scenario,rosters};
}
