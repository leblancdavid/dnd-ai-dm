import { encounterMonsters, plannedPartySize, type CampaignPlan, type CombatState, type NarrativeMemory } from "@dnd/shared";
import { BESTIARY, combatConditions, missionProgress, type MonsterGroup } from "@dnd/rules-engine";
import { availableCover } from "./story-benefits";

const numbers=["zero","one","two","three","four","five","six","seven","eight"];

/** A warning only. Recovery must still use the table's supplies or spells. */
export function recoveryReminder(state:Pick<CombatState,"combatants">) {
  const present=state.combatants.filter(c=>c.kind==="pc" && !c.withdrawn);
  if(present.some(c=>c.hp<=0)) return;
  const hurt=present.filter(c=>c.hp*2<=c.maxHp);
  if(!hurt.length) return;
  const subject=hurt.length===1 ? `${hurt[0].name} is` : "Several heroes are";
  return `${subject} badly hurt. Before moving on, check your healing supplies or consider a short rest if you can spare an hour.`;
}

// Keep the announced role when the reviewed stat blocks enter initiative.
const ordinals=["first","second","third","fourth","fifth","sixth","seventh","eighth","ninth",
  "tenth","eleventh","twelfth","thirteenth","fourteenth","fifteenth","sixteenth","seventeenth","eighteenth"];

// A provider can echo the public species as the group's name. Assign
// identities before initiative sorting and keep them after a casualty.
export function storyOpponents(groups:readonly MonsterGroup[],label?:string) {
  const species=(g:MonsterGroup)=>{
    if(g.ghostKey || g.kind==="bystander") return;
    const common=label ?? BESTIARY[g.kind].name;
    if(g.name && g.name.replace(/^the /i,"").toLowerCase()!==common.toLowerCase()) return;
    return common.replace(/^the /i,"").toLowerCase();
  };
  const totals=new Map<string,number>(),seen=new Map<string,number>();
  for(const g of groups) {
    const noun=species(g);
    if(noun) totals.set(noun,(totals.get(noun)??0)+g.count);
  }
  return groups.flatMap(g=>{
    const noun=species(g);
    if(!noun || !label && totals.get(noun)===1) return [g];
    return Array.from({length:g.count},()=>{
      const i=seen.get(noun)??0;
      seen.set(noun,i+1);
      return {...g,count:1,name:totals.get(noun)===1 ? `The ${noun}` : `The ${ordinals[i]} ${noun}`};
    });
  });
}

/** Older plans sometimes put the hidden roster in the public arrival.
 * Keep the barrier visible and leave the reveal to the local mechanism. */
export function arrivalDescription(plan:CampaignPlan,area:CampaignPlan["areas"][number]) {
  const {description}=area;
  const climax=plan.mainStory.climax,battle=climax?.requiredBattle;
  if(plan.length!=="one-off" || !battle || !climax || battle.afterPuzzle===undefined ||
      plan.encounters[climax.encounterIndex]?.areaId!==area.id ||
      plan.preparation?.puzzles[battle.afterPuzzle]?.areaId!==area.id) return description;
  const parts=description.split(/(?<=[.!?])\s+/);
  let changed=false;
  const visible=parts.map(sentence=>{
    const hidden=sentence.match(/^(?:the )?(.+?) (?:stand|wait|hide|are hidden) behind (?:the |a )?((?:[\p{L}'’-]+ ){0,2}closed (?:screen|curtain|door|shutter))[.!]?$/iu);
    if(!hidden || !battle.identities?.some(name=>name.toLowerCase()===hidden[1].toLowerCase())) return sentence;
    changed=true;
    return `The ${hidden[2]} blocks your view.`;
  });
  return changed ? visible.join(" ") : description;
}

// Protect reads final HP. Legacy prose can accidentally promise an audit
// of every round, contradicting the record of a fall followed by healing.
export function challengeAtVictory(encounter:CampaignPlan["encounters"][number]) {
  const challenge=encounter.prep?.challenge;
  if(challenge?.kind!=="protect" || !/\b(?:standing through(?:out)?|throughout|never falls?|remains? standing|keeping (?:all|every)|without (?:falling|losing|anyone)|no one (?:falls|fell))\b/i
    .test(`${challenge.goal} ${challenge.success} ${challenge.failure}`)) return challenge;
  return {...challenge,goal:"Finish with everyone on their feet.",
    success:"Everyone is on their feet when the fight ends.",
    failure:"At least one hero is down when the fight ends."};
}

export function teamBonus(encounter:CampaignPlan["encounters"][number],players:number) {
  const challenge=challengeAtVictory(encounter);
  const bonus=challenge?.teamBonus;
  if(challenge?.kind!=="protect" || !bonus || players<bonus.minPlayers) return;
  const reward=bonus.reward[0].toUpperCase()+bonus.reward.slice(1);
  return {...bonus,goal:`Win by the end of round ${bonus.byRound} with everyone awake and still in the fight`,
    earnedQuote:`${challenge.success} ${reward}`};
}

/** Evaluate only after victory, from the final initiative state. */
export function earnedTeamBonus(state:CombatState,byRound:number) {
  const heroes=state.combatants.filter(c=>c.kind==="pc");
  return state.round<=byRound && heroes.length>0 &&
    heroes.every(h=>h.hp>0 && !h.withdrawn && !combatConditions(h,state).includes("unconscious"));
}

export function combatMission(plan:CampaignPlan,state:CombatState,end:string) {
  const index=plan.mainStory.climax?.encounterIndex;
  if(!state.storyClimax || index===undefined || end!=="victory") return;
  const battle=plan.encounters[index], mission=battle?.prep?.mission;
  const progress=missionProgress(state,true);
  if(!mission || !progress || progress.goal!==mission.goal ||
      progress.taskIds.some((id,i)=>!state.layout?.tasks?.some(t=>t.id===id && t.name===mission.actions[i]))) return;
  const {result,done,total}=progress;
  const helpers=progress.taskIds.flatMap(id=>{
    const task=state.layout?.tasks?.find(t=>t.id===id && t.completed);
    const hero=state.combatants.find(c=>c.kind==="pc" && c.id===task?.rescue?.actorId);
    return hero && task ? [{subject:task.name,quote:`${hero.name} helped with the rescue.`}] : [];
  });
  return {areaId:battle.areaId,subject:mission.goal,quote:missionReceipt(mission.goal,result),
    result,done,total,byRound:progress.byRound,helpers};
}

export function missionReceipt(goal:string,result:"saved"|"partial"|"lost") {
  return `${goal}: ${{saved:"fully protected",partial:"partly protected",lost:"too late"}[result]}.`;
}

/** Public handoff for a local, mandatory battle. Caller verifies that the
 * station has just opened and no prior encounter or preparation is pending. */
export function battleWarning(plan:CampaignPlan,areaId:string,station:number|undefined,size:number,
  canInspect?:(text:string)=>boolean) {
  const climax=plan.mainStory.climax,battle=climax?.requiredBattle;
  const warning=battle?.warning;
  if (!warning || !climax || battle.afterPuzzle!==station || plan.length!=="one-off" ||
      plan.encounters[climax.encounterIndex]?.areaId!==areaId ||
      (station===undefined ? plan.preparation?.puzzles.length!==0 : plan.preparation?.puzzles[station]?.areaId!==areaId)) return;
  const commands=plan.areas.find(a=>a.id===areaId)?.observations?.flatMap(o=>!o.requires && !o.requiresFact &&
    (o.kind==="read" || o.kind==="inspect") ? o.commands ?? [] : []) ?? [];
  const inspect=commands.includes(warning.inspect) ? warning.inspect : canInspect && commands.find(canInspect);
  if(!inspect) return;
  const count=rosterView(plan,climax.encounterIndex,size).opponentCount;
  if (!count || !warning.text.includes("{count}")) return;
  // A second "The screen opens" can read as an unrecorded paid move.
  // Drop only a repeated opening guaranteed by every way through the device.
  // A joined warning must still begin with the actual roster count.
  let announcement=warning.text;
  const opening=announcement.match(/^The ([a-z]+) opens(?: with a (?:snap|click|clack))?(?:\.\s+| and (?=\{count\} ))/i);
  if(opening && station!==undefined) {
    const mechanics=plan.preparation!.puzzles[station].mechanics;
    const last=(mechanics?.steps?.length ?? 0)-1;
    const exits=mechanics?.moves?.filter(m=>m.effect==="bypass" ||
      m.effect==="advance" && m.at===last);
    const repeated=new RegExp(`^The (?:(?:[a-z-]+ )?${opening[1]} opens|[a-z-]+ opens its ${opening[1]})\\b`,"i");
    if(exits?.some(m=>m.effect==="advance") && exits.every(m=>repeated.test(m.response)))
      announcement=announcement.slice(opening[0].length);
  }
  // The visible threat belongs here. The actual rescue clock and available
  // tasks are determined at initiative and shown in the combat panel.
  const text=announcement.replaceAll("{count}",String(count));
  if (contradictsRoster(text,count)) return;
  return {warning:text,question:inspect===warning.inspect ? warning.question : "How do you respond to the threat?",
    suggestions:[warning.confront,...(warning.containment?[warning.containment.command]:[]),inspect]};
}

// Saved plans can describe several table sizes in one paragraph. Select
// explicit variant clauses only; never treat a count of foes as a party size.
export function rosterText(text:string,size:number) {
  const clauses=text.split(/(?<=[.!?;])\s+/);
  let previous=false;
  const selected:string[]=[];
  for (const line of clauses) {
    const prefix=line.match(/^(?:(?:for|against|with) (?:a )?|(?:at|in) (?:a |the )?)(one|two|three|four|five|six|seven|eight|[1-8])([ -](?:heroes|players|hero table|hero version|player table|player version))?(?=,| )/i);
    const marked:boolean=!!prefix && (!!prefix[2] || previous && prefix[0].length===line.indexOf(","));
    previous=marked;
    if (marked && prefix && (Number(prefix[1]) || numbers.indexOf(prefix[1].toLowerCase()))!==size) {
      if (selected.at(-1)?.endsWith(";")) selected[selected.length-1]=selected.at(-1)!.slice(0,-1)+".";
      continue;
    }
    selected.push(line);
  }
  return selected.join(" ").replace(/;$/,".");
}

// A settled prerequisite allows the confrontation to start. Only a witnessed
// solve earns the solve-dependent approach. Never infer it from travel.
export function battleApproach(plan:CampaignPlan,index:number,memory:NarrativeMemory|undefined,audience:string[]) {
  const climax=plan.mainStory.climax;
  const battle=climax?.encounterIndex===index ? climax.requiredBattle : undefined;
  if (battle?.afterPuzzle===undefined) return;
  const receipt=memory?.mechanisms?.find(m=>m.index===battle.afterPuzzle && m.outcome &&
    audience.length && audience.every(id=>m.witnesses?.includes(id)));
  const outcome=receipt?.outcome;
  const site=plan.encounters[index].areaId;
  const coverChecks=plan.mainStory.milestones.flatMap((m,i)=>m.skillChallenges?.flatMap((c,j)=>
    c.coverAt===site ? [`check:${i}:${j}`] : []) ?? []);
  const cover=availableCover(memory,site,audience);
  // A named station may precede the final prerequisite. Use its actual
  // public result instead of supplying both hypothetical outcomes.
  const leverage=battle.leverage.split(/(?<=[.!?])\s+/).flatMap(s=>{
    const named=s.match(/^A solved ([\p{L} -]+ station) (?:gives|grants|provides)\b/iu);
    if (named) {
      const matches=plan.preparation?.puzzles.flatMap((p,i)=>
        p.title.replace(/^the /i,"").toLowerCase()===named[1].toLowerCase() ? [i] : []);
      const result=matches?.length===1 && memory?.mechanisms?.find(m=>m.index===matches[0] && m.outcome &&
        audience.length && audience.every(id=>m.witnesses?.includes(id)));
      return result && result.progress ? [result.progress] : [];
    }
    // A possible source of advice isn't evidence the party consulted them.
    if (/^[\p{L} -]+['’]s (?:advice|guidance|directions|warning)\b/iu.test(s)) return [];
    if(coverChecks.length && !/^(?:solving|bypassing)\b/i.test(s) && /\b(?:cover|shelter(?:s|ed)?|protected approach)\b/i.test(s))
      return cover && coverChecks.includes(cover.id) ? [cover.consequence] : [];
    return (!/^solving\b/i.test(s) || outcome==="solved") && (!/^bypassing\b/i.test(s) || outcome==="bypassed") ? [s] : [];
  }).join(" ");
  const startingCover=cover ? {party:true,evidence:cover.consequence} :
    coverChecks.length || battle.solveCover ? {party:false} : undefined;
  return {outcome,progress:receipt?.progress,leverage,startingCover};
}

// Older definitions express conditional cover in the encounter setup.
// Only bind a named object with an explicit solve condition. A different
// source of cover or a statement that protection was lost is still valid.
const conditionalCover=/\bthe ([\p{L} -]{1,50}?) (?:provides|offers|gives) cover (?:only )?if (?:the )?[\p{L} -]+ (?:is|was|has been) solved\b/iu;
export function unavailableCover(plan:CampaignPlan,areaId:string|null|undefined,memory:NarrativeMemory|undefined,
  audience:string[],text:string) {
  const index=plan.mainStory.climax?.encounterIndex;
  if (index===undefined || plan.encounters[index]?.areaId!==areaId) return false;
  const target=plan.encounters[index].setup.match(conditionalCover)?.[1];
  if (!target) return false;
  const approach=battleApproach(plan,index,memory,audience);
  if (!approach || approach.outcome==="solved") return false;
  const object=`the (?:${target}|${target.split(" ").at(-1)})`;
  const claim=new RegExp(`\\b${object} (?:offers|gives|provides) (?:you )?(?:some |good |solid )?cover\\b`,"iu");
  const invitation=new RegExp(`(?:^|\\b(?:you can|you could|do you|will you|or))\\s*(?:take|find|seek) cover (?:behind|under|at) ${object}\\b`,"iu");
  return claim.test(text) || invitation.test(text);
}

export function rosterView(plan:CampaignPlan,index:number,partySize:number,memory?:NarrativeMemory,audience:string[]=[]) {
  const encounter=plan.encounters[index];
  const size=plan.partyRange ? plannedPartySize(plan.partyRange,partySize) : partySize;
  const monsterKeys=encounterMonsters(encounter,size);
  const climax=plan.mainStory.climax;
  const opposition=climax?.encounterIndex===index ? climax.requiredBattle?.opposition : undefined;
  const select=(text:string)=>plan.length==="one-off" && encounter.prep?.partyVariants?.length
    ? rosterText(text,size) : text;
  const approach=battleApproach(plan,index,memory,audience);
  const setup=select(encounter.setup);
  return {size,monsterKeys,opponentCount:monsterKeys.length,approach,
    setup:approach && approach.outcome!=="solved" ? setup.replace(conditionalCover,"").replace(/;\s*\./g,".").trim() : setup,
    opposition:opposition && select(opposition)};
}

export function contradictsRoster(warning:string,count:number) {
  const prose=warning.replace(/“[^”]*”|"[^"]*"/g,"");
  return count>1 && /\b(?:stands|faces you|waits|fights|guards the [\p{L} -]+) alone\b|\b(?:a|the) (?:lone|solitary) (?:foe|opponent|defender|guard)\b/iu.test(prose) ||
    count===1 && /\b(?:both (?:foes|opponents|defenders|guards)|two (?:foes|opponents|defenders|guards) (?:stand|block|wait|guard))\b/i.test(prose);
}
