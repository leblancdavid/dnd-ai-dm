import type { CampaignPlan, Character, NarrativeMemory, RequestDecisionInput, SkillCheckRound } from "@dnd/shared";
import { accessChallenge, authoredCheck, compoundInspection, fasteningTarget, firstAidPatient, heroStatus, inspectedGroupResult, investigationChallenge, recordedOutcomes, recordedPassage, rescueDecision } from "./story-benefits";
import { localContacts, preparedObservation, publicAccount } from "./story-director";
import { aidRequest, command, fasteningPassage, interpret, matchesAction, witnessedResult, words } from "./story-intent";
import { checkStoryUpdate, uncoveredActions, type StoryUpdate } from "./story-memory";
import { characterNarrationName } from "./story-narration";
import { observationGraph, studyTarget } from "./story-graph";
import {keepsakeAction} from "./story-keepsakes";
import { caughtItemQuote, groupInspection, helpCommand, movingRequest, openingQuestionsOnly } from "./moving-items";
import { clauses, equipmentOffer, namedTool, openingHandoff, permissionFor } from "./story-operations";
import { clueDecision, puzzleQuestion, readingInspection, socketDecision, writtenClue } from "./story-puzzles";
import { informationRound, proofFor, type InspectionProof } from "./story-round";
import { blockedStations, preparedPassageGrant, travelObstacle, travelParty } from "./story-route";
import { currentOption, passageOption, preparedAppeal } from "./story-options";
import { checkDisposition, controlSnapshot, copyWithdrawalPattern, decisionKey, deferredRetry, journeyOffer, journeyOptions, openAction, pendingDecision, preparedRelease, proposedTripText, superseded, unverifiedEnding, withdrawIntent } from "./story-state";

type Action=SkillCheckRound["actions"][number] & {characterId:string};
type LocalRound={
  plan:CampaignPlan; area:CampaignPlan["areas"][number]; memory?:NarrativeMemory;
  party:Character[]; actions:Action[]; results:SkillCheckRound["results"];
  settled:Set<number>; puzzleScene:boolean; battleWon:boolean;
  victoryMenu?:Pick<RequestDecisionInput,"question"|"suggestions"|"suggestionChecks">;
  previousDecisionKey?:string;
};
type Proposal=
  | {kind:"check"; check:NonNullable<Action["plannedCheck"]> & {characterId:string}}
  | {kind:"decision"; text:string; prompt:RequestDecisionInput & {story:StoryUpdate}};

// Fresh public actions only. A resumed roll or partly completed request
// needs its own recovery policy, even when its wording matches a new task.
function freshRequests(memory:NarrativeMemory,area:LocalRound["area"],actions:Action[],witnesses:string[]) {
  const controls=controlSnapshot(memory);
  return new Set(actions.map(a=>a.actionId)).size===actions.length &&
    new Set(actions.map(a=>a.playerId)).size===actions.length &&
    !memory.actions?.some(r=>openAction(r) && !actions.some(a=>a.actionId===r.actionId)) &&
    actions.every(a=>{
      const pending=memory.actions?.find(r=>r.actionId===a.actionId);
      return a.actionId && !a.operation && !a.plannedCheck && pending?.status==="pending" &&
        !pending.conflict && !pending.check && !pending.evidence && !pending.steps?.some(s=>s.done) &&
        pending.playerId===a.playerId && pending.intent===a.text && pending.location===area.name &&
        pending.controlSnapshot===controls && pending.witnesses?.length===witnesses.length &&
        witnesses.every(id=>pending.witnesses!.includes(id));
    });
}

// Before a name has been spoken, a role or visible description can identify
// the sole opening speaker. Never infer a private answer from that identity.
function openingGreeting({plan,area,memory,actions,results}:LocalRound,names:string[],witnesses:string[]) {
  const request=actions[0].text.trim().match(/^(?:talk|speak) to the (\p{L}+|(?:person|woman|man|figure) (?:in|with) the [\p{L}-]+ [\p{L}-]+|(\p{L}+)-(coated|capped|cloaked) (?:figure|person|woman|man))[.!]?$/iu);
  if(!request || !memory?.openingAccount || memory.finale || results.length || actions.length>2 ||
      plan.openingAreaId!==area.id || !freshRequests(memory,area,actions,witnesses) ||
      memory.actions?.length!==actions.length ||
      !witnesses.every(id=>memory.openingAccount!.witnesses.includes(id)) ||
      !actions.every(a=>a.text===actions[0].text) || authoredCheck(plan,area.id,actions[0].text)) return;
  const label=command(request[1]);
  if(!` ${command(memory.openingAccount.text)} `.includes(` ${label} `)) return;
  const speakers=plan.npcs.filter(n=>n.areaId===area.id);
  const entries=area.observations?.filter(o=>o.kind==="ask" && o.publicIntroduction && !o.requires);
  if(speakers.length!==1 || entries?.length!==1) return;
  const [entry]=entries;
  const contacts=localContacts(plan,memory,{areaId:area.id,location:area.name,witnesses},entry.subjects[0]);
  if(contacts.length!==1 || !contacts[0].names.includes(command(entry.subjects[0])) ||
      memory.relationships?.some(r=>r.npc===contacts[0].index && r.facet!=="objective") ||
      !publicAccount(entry.finding,contacts[0].names) || superseded(memory,entry.finding) ||
      unverifiedEnding(entry.finding)) return;
  const detail=request[3] ? command(`${request[2]} ${request[3].replace(/p?ed$/i,"")}`) :
    label.match(/^(?:person|woman|man|figure) (?:in|with) (.+)$/)?.[1];
  // The introduction may name the visible detail in its subjects and
  // refer to it more briefly in speech. Never borrow another lead's labels.
  if(detail ? !` ${command(entry.finding)} `.includes(` ${detail} `) &&
        !entry.subjects.slice(1).some(s=>command(s)===detail) :
      command(speakers[0].role).split(" ").at(-1)!==label &&
        !(command(speakers[0].role).startsWith(`${label} and `) &&
          entry.subjects.slice(1).some(s=>command(s)===label))) return;
  const quote=`${names.join(" and ")} ${names.length===1?"talks":"talk"} to the ${request[1]}. ${entry.finding}`;
  if(quote.length>400) return;
  const outcomes=actions.map((_,action)=>({action,quote,status:"resolved" as const,
    ...(actions.length===2 && {together:[0,1]})}));
  return {quote,outcomes,entry,description:request[1]};
}

// Several seats may request the same intervention. The NPC's authored
// attempt is the negotiation outcome, never the heroes' successful check.
function requestCatch({plan,area,memory,actions,results}:LocalRound,names:string[],witnesses:string[]):Proposal|undefined {
  const items=area.movingItems;
  if(!items || !memory || memory.finale || results.length || actions.length>2 ||
      area.id!==plan.openingAreaId || new Set(names.map(command)).size!==actions.length ||
      !freshRequests(memory,area,actions,witnesses) || memory.actions?.some(r=>r.location!==area.name) ||
      memory.world?.some(f=>words(f.subject).some(w=>w===items.plural || w===items.singular)) ||
      memory.custody?.some(c=>words(c.item).some(w=>w===items.plural || w===items.singular))) return;
  const branches=plan.preparation?.branches?.filter(b=>b.areaId===area.id && b.subject===items.plural);
  if(branches?.length!==1) return;
  const [branch]=branches;
  if(!branch.immediateHelp || branch.dispatch || branch.affects!==area.id || branch.npc===undefined ||
      memory.branchResults?.some(r=>r.subject===branch.subject) || memory.commitments?.some(c=>c.subject===branch.subject) ||
      memory.ledger?.some(e=>e.kind==="branch" && e.subject===branch.subject) ||
      memory.relationships?.some(r=>r.npc===branch.npc && ["broken","grievance","promise"].includes(r.facet)) ||
      superseded(memory,branch.negotiation) || unverifiedEnding(branch.negotiation)) return;
  const view={areaId:area.id,location:area.name,witnesses};
  let request="",warning=-1;
  for(const [i,a] of actions.entries()) {
    const text=a.text.trim().replace(/[.!]$/,"");
    const canonical=helpCommand(items,text);
    const match=canonical.match(/^ask ([\p{L} ’'-]+) to (catch|stop|safely stop|warn people away from) the (.+)$/iu);
    const targets=[items.plural,`${items.plural} sliding toward ${items.destination}`,
      `${items.plural} before they reach ${items.destination}`];
    if(items.hazard) targets.push(`${items.plural} before they reach the ${items.hazard.split(" ").at(-1)}`);
    if(!match || !targets.includes(match[3].toLowerCase()) ||
        authoredCheck(plan,area.id,text) || accessChallenge(plan,area.id,text) || investigationChallenge(plan,area.id,text)) return;
    const contacts=localContacts(plan,memory,view,match[1]);
    if(contacts.length!==1 || contacts[0].index!==branch.npc || !contacts[0].names.includes(command(match[1])) ||
        !contacts[0].names.some(n=>command(branch.negotiation).startsWith(n+" "))) return;
    if(match[2].toLowerCase()==="warn people away from") {
      if(warning!==-1 || !branch.warning || branch.warning.command.toLowerCase()!==text.toLowerCase() ||
          !contacts[0].names.some(n=>command(branch.warning!.result).startsWith(n+" ")) ||
          superseded(memory,branch.warning.result) || unverifiedEnding(branch.warning.result)) return;
      warning=i;
    } else {
      if(!branch.commands.some(c=>c.toLowerCase()===canonical)) return;
      if(text.length-4>request.length) request=text.slice(4);
    }
  }
  if(!request) return;
  if(warning!==-1 && branch.warning) {
    const outcomes=actions.map((a,action)=>({action,status:"resolved" as const,
      quote:`${names[action]} asks ${a.text.trim().replace(/[.!]$/,"").slice(4)}. ${action===warning?branch.warning!.result:branch.negotiation}`}));
    if(outcomes.some(o=>o.quote.length>400) || !witnessedResult(outcomes[1-warning].quote,branch.negotiation)) return;
    return {kind:"decision",text:[outcomes[warning],outcomes[1-warning]].map(o=>o.quote).join("\n\n"),
      prompt:{playerId:null,question:items.question,suggestions:items.suggestions,suggestionChecks:[null,null],story:{outcomes}}};
  }
  const text=`${names.join(" and ")} ${names.length===1?"asks":"ask"} ${request}. ${branch.negotiation}`;
  if(text.length>400 || !witnessedResult(text,branch.negotiation)) return;
  const outcomes=actions.map((_,action)=>({action,status:"resolved" as const,quote:text,
    ...(actions.length===2 && {together:[0,1]})}));
  return {kind:"decision",text,prompt:{playerId:null,question:items.question,suggestions:items.suggestions,
    suggestionChecks:[null,null],story:{outcomes}}};
}

// Independent objects in the opening scene. The first physical round
// spends the opportunity; a later visit cannot replenish the supply.
function movingItemRound({plan,area,memory,actions,results}:LocalRound,names:string[],witnesses:string[]):Proposal|undefined {
  const items=area.movingItems;
  if(!items || area.id!==plan.openingAreaId || !memory || memory.finale || items.check.skill!=="sleightOfHand" ||
      memory.branchResults?.length || memory.custody?.length || memory.mechanisms?.length ||
      new Set(actions.map(a=>a.playerId)).size!==actions.length ||
      new Set(actions.map(a=>a.actionId)).size!==actions.length ||
      new Set(results.map(r=>r.playerId)).size!==results.length ||
      !openingQuestionsOnly(area,memory,new Set(actions.map(a=>a.actionId)),witnesses) ||
      actions.some(a=>!a.actionId || a.operation || a.plannedCheck!==undefined || a.suggestionIndex!==undefined ||
         authoredCheck(plan,area.id,a.text) && !groupInspection(area,a.text) || !memory.actions?.some(r=>r.actionId===a.actionId &&
          r.playerId===a.playerId && r.intent===a.text && r.location===area.name &&
          (r.status==="pending" || r.status==="awaiting-roll") && !r.conflict && !r.evidence &&
          !r.steps?.some(s=>s.done) && r.witnesses?.length===witnesses.length && witnesses.every(id=>r.witnesses!.includes(id)) &&
          (!r.check || results.some(result=>result.playerId===a.playerId && result.summary.slice(0,400)===r.check))))) return;
  const {singular,plural,direction,destination,check}=items;
  if(![singular,plural,direction].every(s=>/^[\p{L}-]+$/u.test(s)) ||
      memory.world?.some(f=>words(f.subject).some(w=>w===singular || w===plural)) ||
      [items.outside,items.inside,items.arrival,items.motion,items.concealed].some(s=>s && superseded(memory,s))) return;
  const parsed=actions.map(a=>groupInspection(area,a.text) ? {kind:"group" as const} : movingRequest(items,area.name,a.text));
  const group=parsed.findIndex(p=>p?.kind==="group");
  if(group!==-1 && parsed.some((p,i)=>i!==group && p?.kind!=="follow" &&
      !(parsed.length===2 && (p?.kind==="catch" || p?.kind==="observe")))) return;
  const groupRoll=group===-1 ? undefined : results.find(r=>r.playerId===actions[group].playerId);
  const caughtMotion=group!==-1 && groupInspection(area,actions[group].text)?.motion && groupRoll?.success;
  // Two people reaching for the nearest object may mean the same one.
  if(parsed.filter(p=>p?.kind==="catch" && p.target.startsWith("the ")).length>1) return;
  if(parsed.some(p=>!p) || results.some(r=>r.skill!==check.skill || r.success===undefined ||
      r!==groupRoll && (r.challengeId!==null || !actions.some((a,i)=>a.playerId===r.playerId && parsed[i]?.kind==="catch")))) return;
  const motionReaders=parsed.filter(p=>p && "motion" in p && p.motion);
  const sharedExterior=parsed.length===2 && parsed.every(p=>p?.kind==="observe") && motionReaders.length===1;
  const details=items.motion?.split(/(?<=[.!?])\s+/) ?? [];
  const route=parsed.length===2 && parsed.every(p=>p?.kind==="observe" && p.motion) &&
    parsed.filter(p=>p?.kind==="observe" && p.destination).length===1 ?
    parsed.findIndex(p=>p?.kind==="observe" && p.destination) : -1;
  const motion=(index:number)=>route!==-1 ? (index===route ? items.motion : undefined) :
    motionReaders.length===2 && actions.length===2 && details.length===2 ? details[index] : items.motion;
  const exteriorSeen=groupRoll?.success && !caughtMotion || parsed.some((p,i)=>p?.kind==="catch" && p.verb && p.verb!=="open" &&
    results.some(r=>r.playerId===actions[i].playerId && r.success));
  const outcomes:NonNullable<StoryUpdate["outcomes"]>=[];
  for(const [action,a] of actions.entries()) {
    const hero=names[action],request=parsed[action]!;
    if(request.kind==="group") {
      const task=authoredCheck(plan,area.id,a.text);
      if(!task || task.check.skill!==check.skill || !task.commands?.some(c=>command(c)===`catch ${plural}`) ||
          memory.benefits?.some(b=>b.consequence===task.success) || superseded(memory,task.success)) return;
      if(!groupRoll) return {kind:"check",check:{...task.check,characterId:a.characterId}};
      const quote=inspectedGroupResult(plan,area.id,a,groupRoll,hero);
      if(!quote) return;
      outcomes.push({action,status:groupRoll.success?"success":"failure",quote});
      continue;
    }
    if(request.kind!=="catch") {
      const quote=request.kind==="follow" ?
        `${hero} follows the ${request.trail?`${direction} trail of sliding ${plural}`:`sliding ${plural} ${direction}`}${request.visual?" by sight":""} to ${destination}${request.inspection ? ` and inspects ${request.inspection}` : ""}. ${request.motion?motion(action):items.arrival}${request.inspection==="them" && !exteriorSeen ? ` ${items.outside}` : ""}` :
        request.kind==="source" ? `${hero} follows the trail of ${plural} back to their source: ${items.source}.` :
        [`${hero} inspects the ${plural} sliding ${direction}.`,request.source && `They come from ${items.source}.`,
          request.destination && `They are headed for ${destination}.`,action!==route && !((sharedExterior || exteriorSeen) && request.motion) && items.outside,request.motion && !caughtMotion && motion(action),
          request.contents && items.concealed].filter(Boolean).join(" ");
      outcomes.push({action,status:"resolved",quote});
      continue;
    }
    const roll=results.find(r=>r.playerId===a.playerId);
    if(!roll) return {kind:"check",check:{...check,characterId:a.characterId}};
    const quote=roll.success ? caughtItemQuote(items,hero,request) :
      `${hero} cannot catch ${request.target}. It slips past, out of reach.`;
    outcomes.push({action,status:roll.success?"success":"failure",quote});
  }
  if(outcomes.some(o=>o.quote.length>400) || checkDisposition({actions,results,party:true},outcomes,names)) return;
  // Describe what was moving before the catch or setback ends the motion.
  if(group!==-1) outcomes.push(...outcomes.splice(group,1));
  return {kind:"decision",text:outcomes.map(o=>o.quote).join("\n\n"),prompt:{playerId:null,question:items.question,
    suggestions:items.suggestions,suggestionChecks:[null,null],story:{outcomes}}};
}

// Both players share at least one explicitly authored operation. Distinct
// physical receipts keep later inspections from restoring the old scene.
function jointCleanup({plan,area,memory,actions,results}:LocalRound,names:string[],witnesses:string[]) {
  const task=area.jointCleanup;
  if(!task || !memory || memory.finale || results.length || actions.length!==2 ||
      new Set(names.map(command)).size!==2 || !freshRequests(memory,area,actions,witnesses) ||
      plan.preparation?.puzzles.some(p=>p.areaId===area.id) ||
      memory.developments?.some(d=>!d.shown && plan.preparation?.developments?.[d.index]?.areaId===area.id)) return;
  const normalize=(s:string)=>s.trim().replace(/[.!]$/,"").replace(/’/g,"'").toLowerCase();
  const split=task.clearFirst;
  const requests=actions.map(a=>normalize(a.text));
  // Two full requests can share both steps. Require authored commands
  // agreeing on the debris, repair and tool; only the surface alias varies.
  const brushes=requests.map(t=>t.match(/^brush the ([\p{L} -]+) away from the ([\p{L} -]+) and (plug the [\p{L} '-]+ with the [\p{L} -]+)$/u));
  const surface=normalize(task.changes[1].subject);
  const full=brushes[0];
  const together=full && brushes.every((m,i)=>m && m[1]===full[1] && m[3]===full[3] &&
    (m[2]===surface || surface.endsWith(` ${m[2]}`)) &&
    !/\b(?:and|or|then|if|unless|without|before|after|not|while)\b/.test(m.slice(1).join(" ")) &&
    task.commands.some(c=>normalize(c)===requests[i]));
  const finisher=split ? requests.indexOf(normalize(`${split.clear} and ${split.seal}`)) : -1;
  const separate=split && finisher!==-1 && requests[1-finisher]===normalize(split.clear) &&
    /^brush the [\p{L} -]+ away from the [\p{L} -]+$/u.test(normalize(split.clear)) &&
    /^seal the [\p{L} -]+ with the [\p{L} -]+$/u.test(normalize(split.seal)) &&
    normalize(split.clear).endsWith(` from the ${normalize(task.changes[1].subject)}`) &&
    normalize(split.seal).startsWith(`seal the ${normalize(task.changes[0].subject)} with the `) &&
    !/\b(?:and|or|then|if|unless|without|before|after|not)\b/i.test(`${split.clear} ${split.seal}`);
  for(const a of actions) {
    if(!separate && !together && (!task.commands.some(c=>normalize(c)===normalize(a.text)) ||
        !/^(?:seal|plug) the [\p{L} -]+ and clear [\p{L} -]+ from the [\p{L} -]+$/u.test(normalize(a.text)) ||
        interpret(a.text).condition || interpret(a.text).excluded)) return;
    const parts=separate ? [split.clear,split.seal] : clauses(a.text);
    if([a.text,...parts].some(t=>authoredCheck(plan,area.id,t) || accessChallenge(plan,area.id,t) ||
        investigationChallenge(plan,area.id,t) || plan.preparation?.branches?.some(b=>matchesAction(t,b.commands)))) return;
  }
  const touched=new Set(task.changes.flatMap(c=>[...words(c.subject),...words(c.result).filter(w=>w.length>3)]));
  const changed=(s:string)=>words(s).some(w=>touched.has(w));
  if(memory.world?.some(f=>changed(f.subject)) || memory.custody?.some(c=>changed(c.item))) return;
  const world=full && together ? [
    {subject:task.changes[1].subject,quote:`${names.join(" and ")} brush the ${full[1]} away from the ${surface}.`},
    {subject:task.changes[0].subject,quote:`They ${full[3]}.`},
  ] : separate ? [
    {subject:task.changes[1].subject,quote:`${names.join(" and ")} ${normalize(split.clear)}.`},
    {subject:task.changes[0].subject,quote:`${names[finisher]} ${normalize(split.seal).replace(/^seal /,"seals ")}.`},
  ] : task.changes.map(({subject,result},i)=>({subject,quote:`${i?"They":names.join(" and ")} ${result}`}));
  const text=world.map(c=>c.quote).join(" ");
  if(text.length>400 || superseded(memory,text) || unverifiedEnding([text,task.question,...task.suggestions].join(" "))) return;
  const outcomes=actions.map((_,action)=>({action,status:"resolved" as const,quote:text,together:[0,1]}));
  return {text,prompt:{playerId:null,question:task.question,suggestions:task.suggestions,
    suggestionChecks:[null,null],story:{world,outcomes}}};
}

// A table may divide the visible documents between several readers.
// Require the complete set of freely readable sources at one fresh station.
// Never include an unrequested source or turn a reading into a setting.
function sharedReadings({plan,area,actions,memory,settled}:LocalRound,names:string[],witnesses:string[]) {
  const sites=plan.preparation?.puzzles.flatMap((p,index)=>p.areaId===area.id ? [{p,index}] : []);
  if(!memory || sites?.length!==1 || memory.finale || memory.mechanisms?.some(m=>m.index===sites[0].index) ||
      new Set(names.map(command)).size!==actions.length || new Set(actions.map(a=>a.playerId)).size!==actions.length ||
      new Set(actions.map(a=>a.actionId)).size!==actions.length ||
      actions.some(a=>!a.actionId || a.operation || a.plannedCheck || !/^read the [\p{L} -]+[.!]?$/iu.test(a.text) ||
        authoredCheck(plan,area.id,a.text) || accessChallenge(plan,area.id,a.text) ||
        plan.preparation?.branches?.some(b=>matchesAction(a.text,b.commands)))) return;
  const {p,index}=sites[0],sources=p.writtenSources;
  const question=puzzleQuestion(p);
  if(!question || !sources?.length || settled.has(index) || blockedStations(plan,memory,settled).has(index)) return;
  const priorClues=memory.puzzles.filter(m=>m.index===index && m.clues.length);
  const singleSource=sources.length===2 && actions.every(a=>a.suggestionIndex!==undefined && a.text===actions[0].text) &&
    sources.find(s=>actions[0].text===`Read the ${s}`);
  const otherSource=singleSource && sources.find(s=>s!==singleSource);
  const other=otherSource && writtenClue(p,`Read the ${otherSource}`,"Reader");
  if(priorClues.length && (!other || priorClues.length!==1 || priorClues[0].outcome ||
      !witnesses.every(id=>priorClues[0].witnesses.includes(id)) ||
      priorClues[0].clues.length!==1 || priorClues[0].clues[0]!==other.finding || superseded(memory,other.finding))) return;
  const prior=memory.actions?.filter(r=>!actions.some(a=>a.actionId===r.actionId && a.playerId===r.playerId &&
    a.text===r.intent && r.location===area.name && r.status==="pending" && !r.check && !r.evidence &&
    !r.pendingCommand && !r.steps?.length && r.witnesses?.length===witnesses.length && witnesses.every(id=>r.witnesses!.includes(id))));
  if(prior?.some(r=>actions.some(a=>r.actionId===a.actionId) || r.location===area.name && openAction(r))) return;
  const snapshot={...memory,actions:prior};
  const remaining=new Set(sources.map(command));
  const paragraphs:string[]=[],clues:string[]=[];
  const outcomes:NonNullable<StoryUpdate["outcomes"]>=[];
  let fact:string|undefined;
  for(const [i,a] of actions.entries()) {
    const together=actions.flatMap((other,j)=>command(other.text)===command(a.text) ? [j] : []);
    if(together[0]!==i) continue;
    const target=command(a.text).slice("read ".length);
    const clue=writtenClue(p,a.text,names[i]);
    let quote:string;
    const labels=clue ? [clue.target,...(clue.second ? [clue.second] : [])] : [];
    if(clue && labels.join(" and ")===target && labels.every(label=>remaining.has(label))) {
      for(const label of labels) remaining.delete(label);
      if(superseded(memory,clue.finding) || memory.world?.some(f=>labels.some(label=>words(label).some(w=>words(f.subject).includes(w))) ||
          ` ${command(clue.finding)} `.includes(` ${command(f.subject)} `))) return;
      quote=clue.quote;
    } else {
      if(clue || fact || !area.observations?.some(o=>o.onArrival && o.kind==="read" && !o.requires &&
          o.commands?.some(c=>command(c)===command(a.text)))) return;
      const observation=preparedObservation(plan,area.id,snapshot,a.text,names[i],undefined,witnesses);
      if(!observation || !("fact" in observation.prompt.story) || !observation.prompt.story.fact) return;
      fact=observation.prompt.story.fact;
      quote=observation.text;
    }
    if(together.length>1) {
      const prefix=`${names[i]} reads `;
      if(!quote.startsWith(prefix)) return;
      const group=together.map(j=>names[j]);
      quote=`${group.slice(0,-1).join(", ")} and ${group.at(-1)} read ${quote.slice(prefix.length)}`;
    }
    if(quote.length>400) return;
    (clue ? clues : paragraphs).push(quote);
    for(const action of together) outcomes.push({action,status:"resolved",quote,...(together.length>1 && {together})});
  }
  // When everyone chose just one document, only record that source. The
  // second reading must still be selected before offering a deduction.
  const isolated=other && writtenClue(p,actions[0].text,names[0]);
  const quote=isolated ? isolated.finding : clues.join(" ");
  if(remaining.size && !isolated || !quote || quote.length>400) return;
  const story:StoryUpdate={outcomes:outcomes.sort((a,b)=>a.action-b.action),fact,puzzle:{index,kind:"clue",quote}};
  if(isolated && other && !priorClues.length) return {text:clues.join(" "),prompt:{playerId:null,
    question:`What does the ${other.target} say?`,suggestions:[`Read the ${other.target}`],suggestionChecks:[null],story}};
  const inspect=p.context && readingInspection(p);
  if(inspect && !superseded(memory,p.mechanics!.orientation!))
    return {text:[...paragraphs,...clues].join("\n\n"),prompt:{playerId:null,question:inspect.question,
      suggestions:[inspect.suggestion],suggestionChecks:[null],story}};
  const choice=clueDecision(p);
  const suggestions=choice?.suggestions ?? ["Compare the clues","Examine the controls"];
  return {text:[...paragraphs,...clues].join("\n\n"),prompt:{playerId:null,question:choice?.question ?? question,story,
    suggestions,suggestionChecks:suggestions.map(()=>null)}};
}

// The DM owns the NPC's decision. Only the server selects the requested
// companion and leg, writes the receipt and offers travel as a separate act.
type TravelTurn=Omit<LocalRound,"puzzleScene"|"battleWon">;

function invitationActor(turn:TravelTurn) {
  const {plan,area,memory,party,actions,results}=turn;
  const [a]=actions;
  if (!memory || actions.length!==1 || !a.actionId || results.length || a.plannedCheck ||
      memory.actions?.some(m=>m.actionId===a.actionId && !openAction(m) || m.conflict && openAction(m))) return;
  const hero=party.find(h=>h.id===a.characterId && h.playerId===a.playerId);
  if (!hero || heroStatus(hero)!=="standing" || authoredCheck(plan,area.id,a.text)) return;
  const witnesses=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  const actor=characterNarrationName(hero,party);
  return {actor,witnesses,a,memory};
}

export function accompaniment(turn:TravelTurn) {
  const {plan,area,party,actions,settled}=turn;
  const context=invitationActor(turn);
  if (!context) return;
  const {actor,witnesses,a,memory}=context;
  if (a.operation && (a.operation.kind!=="invite" || !currentOption({plan,here:area.id,memory,party,settled},a))) return;
  const offer=journeyOffer(plan,memory,area.id,actor,a.text,witnesses);
  if (!offer || travelObstacle(plan,area.id,offer.trip.to,memory,settled) || travelParty(party).error ||
      party.some(h=>h.name.split(" ")[0]===offer.person)) return;
  const {quote,person,destination,trip}=offer;
  const manifest="preparationId" in trip && memory.transports?.find(t=>t.preparationId===trip.preparationId);
  const companion=manifest ? `${person} and the ${manifest.group}` : person;
  const story:StoryUpdate={outcomes:[{action:0,status:"resolved",quote}]};
  const view={areaId:area.id,location:area.name,witnesses};
  if (checkStoryUpdate(story,quote,plan,memory,view,[...settled],party,[a.text],[a.playerId]) ||
      uncoveredActions(actions,party,quote,story,memory).length) return;
  return {trip,person:companion,destination,text:quote,prompt:{playerId:null,
    question:`Do you travel to ${destination} with ${companion} now, or stay here?`,
    suggestions:[`Travel to ${destination}`,"Stay here"],suggestionChecks:[null,null],story}};
}

// A semantic match proposed by the DM is weaker than a verified invitation.
// Re-read the current options by identity and ask the owner to confirm.
export function clarifyJourney(turn:TravelTurn,choice:{npc:number;from:string;to:string;preparationId?:string}) {
  const {plan,area,party,actions,settled}=turn;
  const context=invitationActor(turn);
  if (!context || choice.from!==area.id) return;
  const {actor,witnesses,a,memory}=context;
  const leg=journeyOptions(plan,memory,area.id,party,settled).find(o=>o.npc===choice.npc && o.to===choice.to && o.preparationId===choice.preparationId);
  if (!leg || memory.actions?.some(m=>m.actionId===a.actionId &&
      (m.check || m.pendingCommand || m.steps?.some(s=>s.done) || m.proposedJourney))) return;
  const {npc,from,to,preparationId}=leg;
  const text=proposedTripText(actor,leg);
  const story:StoryUpdate={outcomes:[{action:0,status:"deferred",quote:text,proposedJourney:{npc,from,to,preparationId}}]};
  const view={areaId:area.id,location:area.name,witnesses};
  if (checkStoryUpdate(story,text,plan,memory,view,[...settled],party,[a.text],[a.playerId]) ||
      uncoveredActions(actions,party,text,story,memory).length) return;
  return {text,prompt:{playerId:a.playerId,
    question:`${actor}, do you mean to ${leg.request[0].toLowerCase()+leg.request.slice(1)}? Confirm just that invitation or clarify your request.`,
    suggestions:[leg.request],suggestionChecks:[null],story}};
}

// A matching roll for a partner confirms the offer, never its result for
// this hero. A second operation still needs independent adjudication.
function offeredCheck({plan,area,memory,actions,results}:LocalRound) {
  for (const a of actions) {
    const check=a.plannedCheck;
    if (!check || results.some(r=>r.playerId===a.playerId) ||
        memory?.actions?.some(r=>r.actionId===a.actionId && (r.check || !openAction(r)))) continue;
    const {verb,clarify,condition}=interpret(a.text);
    // Selected checks already have terms. Request the roll only; this
    // confers no authority to complete a second step or grant a reward.
    if (a.suggestionIndex!==undefined && !condition && clauses(a.text).length===1 &&
        !/[?;"“”]|[.!]\s*\S/.test(a.text)) return a;
    const partner=actions.length===2 && results.length===1 && actions.find(other=>
      other.playerId!==a.playerId && other.text===a.text && other.plannedCheck?.skill===check.skill &&
      other.plannedCheck.dc===check.dc && other.plannedCheck.reason===check.reason &&
      results[0].playerId===other.playerId && results[0].skill===check.skill && results[0].success!==undefined);
    if (partner && !condition && !/[?;"“”]|[.!]\s*\S/.test(a.text)) return a;
    if (check.skill==="persuasion" && /^(reassure|calm|persuade|convince|encourage|appeal)$/.test(verb)) {
      const parts=clauses(a.text);
      if (parts.length<=2 && parts.every(part=>!interpret(part).clarify && !!interpret(part).object) &&
          (parts.length===1 || interpret(parts[1]).verb==="ask") && !/[.!]\s*\S/.test(a.text)) return a;
      continue;
    }
    if (!clarify) {
      if (/^(inspect|look|examine|study|read|trace|help|assist|check|search|steady|brace)$/.test(verb)) return a;
      continue;
    }
    const inspection=compoundInspection(plan,area.id,a.text) ?? investigationChallenge(plan,area.id,a.text);
    if (inspection) {
      if (inspection.check.skill===check.skill && inspection.check.dc===check.dc) return a;
      continue;
    }
    // A deadline or two landmarks can still describe a single task.
    const rescue=a.text.match(/^((?:steady|brace) [\p{L} ’'-]+) before it (?:tips|falls|slips|collapses|breaks|spills)[.!]?$/iu);
    if (rescue && !interpret(rescue[1]).clarify && clauses(rescue[1]).length===1) return a;
    const pair=a.text.match(/^((?:I )?(?:inspect|examine|study|check|search) [\p{L} -]+) and (?:the )?[\p{L}-]+[.!]?$/iu);
    if (pair && !interpret(pair[1]).clarify && clauses(a.text).length===1) return a;
  }
}

// Duplicate choices still have independent rolls. Unbound failed approaches
// establish only that the party couldn't pass unnoticed.
function failedApproach({actions,results,memory}:LocalRound,names:string[]) {
  const [first]=actions;
  const check=first.plannedCheck;
  if (first.suggestionIndex===undefined || check?.skill!=="stealth" ||
      results.length!==actions.length || new Set(actions.map(a=>a.playerId)).size!==actions.length ||
      !actions.every(a=>a.suggestionIndex===first.suggestionIndex && a.text===first.text &&
        a.plannedCheck?.skill===check.skill && a.plannedCheck.dc===check.dc && a.plannedCheck.reason===check.reason &&
        !memory?.actions?.some(m=>m.actionId===a.actionId && !openAction(m)) &&
        results.some(r=>r.playerId===a.playerId && r.skill===check.skill && r.success===false && r.challengeId===null))) return;
  const approach=first.text.match(/^approach (the [\p{L} ’'-]+)(?:, [\p{L} ’'-]+)?[.!]?$/iu);
  if (!approach || interpret(first.text).condition || /\b(?:and|then|without|unseen|unnoticed)\b/i.test(first.text)) return;
  return names.map((name,action)=>({action,status:"failure" as const,
    quote:`${name} cannot approach ${approach[1]} unseen.`}));
}

// A roll may explain an already visible object. It cannot establish that
// object, pay for another operation, or replace an authored challenge.
function closeStudy({area,plan,memory,results}:LocalRound,action:Action,witnesses:string[]) {
  const [roll]=results;
  if(!memory || results.length>1 || action.operation ||
      (roll ? roll.skill!=="investigation" || roll.playerId!==action.playerId || roll.challengeId :
        action.plannedCheck?.skill!=="investigation") ||
      authoredCheck(plan,area.id,action.text) || memory.finale ||
      memory.actions?.some(a=>a.actionId===action.actionId && !openAction(a))) return;
  const subject=studyTarget(action.text);
  if(!subject || observationGraph(area,memory,witnesses).studyState(subject)!=="available") return;
  return area.observations?.find(o=>o.closeStudy && command(o.closeStudy.subject)===subject)?.closeStudy;
}

// Read-only planning for an eligible shared round. No provider, roll, text
// stream or save writes. Execution still goes through the table's tools.
export function localProposal(turn:LocalRound):Proposal|undefined {
  const {plan,area,memory,party,actions,results,settled,puzzleScene,battleWon}=turn;
  if (!actions.length || plan.length!=="one-off") return;
  const cast=party.filter(h=>h.playerId && heroStatus(h)==="standing");
  const witnesses=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  const names=actions.map(a=>{
    const h=cast.find(c=>c.id===a.characterId && c.playerId===a.playerId);
    return h ? characterNarrationName(h,party) : "";
  });
  if (!names.every(Boolean)) return;
  if (actions.some(a=>a.operation && !currentOption({plan,here:area.id,memory,party,settled},a))) return;
  const solo=actions.length===1 ? actions[0] : undefined;
  const round={actions,results,party:true};
  const view={areaId:area.id,location:area.name,witnesses};
  const danger=memory?.scenes.some(s=>s.location===area.name && s.danger);
  const conflict=memory?.actions?.some(a=>a.conflict && openAction(a));
  const valid=(text:string,story:StoryUpdate,proof?:InspectionProof)=>
    !checkStoryUpdate(story,text,plan,memory,view,[...settled],party,actions.map(a=>a.text),actions.map(a=>a.playerId),proof) &&
    !uncoveredActions(actions,party,text,story,memory,proof).length;
  const shared=(text:string,question:string,suggestions:string[],outcomes:StoryUpdate["outcomes"]):Proposal=>
    ({kind:"decision",text,prompt:{playerId:null,question,suggestions,suggestionChecks:suggestions.map(()=>null),story:{outcomes}}});

  if(solo && !danger && !conflict && !battleWon) {
    const prop=memory && !results.length && !solo.plannedCheck && !solo.operation &&
      keepsakeAction(plan,memory,area.id,witnesses,solo.characterId,solo.text);
    if(prop) {
      const quote=`${names[0]} ${prop.result}`;
      const text=prop.reply?`${quote} ${prop.reply}`:quote;
      const outcomes=[{action:0,status:"resolved" as const,quote}];
      if(valid(text,{outcomes})) return shared(text,`What do you do next at ${area.name}?`,["Discuss the next step"],outcomes);
    }
    const study=closeStudy(turn,solo,witnesses);
    if(study && !results.length && solo.plannedCheck)
      return {kind:"check",check:{...solo.plannedCheck,characterId:solo.characterId}};
    if(study && results[0]?.success) {
      const text=`${names[0]} looks closely at the ${study.subject}. ${study.finding}`;
      const story:StoryUpdate={fact:study.finding,outcomes:[{action:0,status:"success",quote:text}]};
      if(text.length<=400 && !checkDisposition(round,story.outcomes,names) && valid(text,story))
        return {kind:"decision",text,prompt:{playerId:null,question:`What do you make of the ${study.subject}?`,
          suggestions:["Discuss the next step"],suggestionChecks:[null],story}};
    } else if(study && results.length && solo.plannedCheck) {
      const text=`${names[0]} examines the ${study.subject} but finds nothing new.`;
      const outcomes=[{action:0,status:"failure" as const,quote:text}];
      if(!checkDisposition(round,outcomes,names) && valid(text,{outcomes}))
        return shared(text,"What do you do next?",["Discuss the next step"],outcomes);
    }
  }

  // A solved fork is no longer an active puzzle. Only describe closed
  // branches when the group actually witnessed that physical change.
  const path=solo?.text.trim().match(/^(?:I )?(?:follow|take) the (left|middle|right) path(?: towards? the ([\p{L}-]+)| without knowing where it leads)?[.!]?$/iu);
  if(memory && path && solo?.actionId && !solo.operation && !solo.plannedCheck && !danger && !conflict &&
      !battleWon && !results.length && !authoredCheck(plan,area.id,solo.text) &&
      !memory.actions?.some(a=>a.actionId===solo.actionId && (a.check || a.evidence || !openAction(a)))) {
    const side=path[1].toLowerCase();
    for(const m of memory.mechanisms ?? []) {
      const puzzle=plan.preparation?.puzzles[m.index],device=puzzle?.mechanics;
      if(!settled.has(m.index) || m.outcome!=="solved" || puzzle?.areaId!==area.id ||
          !witnesses.every(id=>m.witnesses?.includes(id)) || !device?.crossingExit ||
          !device?.moves?.some(move=>move.effect==="advance" && move.action===m.setting && move.response===m.progress) ||
          !device.moves.some(move=>move.locksUntilBypass && move.action===`Follow the ${side} path`)) continue;
      const exit=plan.areas.find(a=>a.id===device.crossingExit &&
        plan.routes.some(r=>r.from===area.id && r.to===a.id));
      if(!exit || travelObstacle(plan,area.id,exit.id,memory,settled) || travelParty(party).error) continue;
      const text=`${names[0]} tries to follow the ${side} path, but its shutter is still down. The gate to ${exit.name} stands open.`;
      const outcomes=[{action:0,status:"blocked" as const,quote:text}];
      if(valid(text,{outcomes})) return shared(text,`Go through the gate to ${exit.name} or stay here?`,
        [`Travel to ${exit.name}`,"Stay here"],outcomes);
    }
  }

  const greeting=!danger && !conflict && !battleWon && openingGreeting(turn,names,witnesses);
  if(greeting && valid(greeting.quote,{outcomes:greeting.outcomes})) {
    const {question,suggestions}=greeting.entry;
    const key=decisionKey(question);
    return shared(greeting.quote,key && key!==turn.previousDecisionKey ? question :
      `What do you do after talking to the ${greeting.description}?`,
      suggestions,greeting.outcomes);
  }

  // Leaving room for a conversation neither starts it nor settles it.
  const space=actions[0].text.trim().match(/^give ([\p{L}’'-]+) and ([\p{L}’'-]+) (?:a quiet moment|some space|space) to talk[.!]?$/iu);
  if(space && !danger && !conflict && !battleWon && !results.length &&
      actions.every(a=>a.text===actions[0].text && !a.operation && !a.plannedCheck &&
        !authoredCheck(plan,area.id,a.text) && !memory?.actions?.some(m=>m.actionId===a.actionId &&
          (m.check || m.evidence || !openAction(m))))) {
    const contacts=space.slice(1).map(name=>localContacts(plan,memory,view,name));
    if(contacts.every((c,i)=>c.length===1 && c[0].names.includes(command(space[i+1]))) &&
        contacts[0][0].index!==contacts[1][0].index) {
      const outcomes=names.map((name,action)=>({action,status:"resolved" as const,
        quote:`${name} steps back to give ${space[1]} and ${space[2]} a quiet moment to talk.`}));
      const text=outcomes.map(o=>o.quote).join("\n\n");
      if(valid(text,{outcomes})) return shared(text,"What do you do while you wait?",
        ["Look around","Wait nearby"],outcomes);
    }
  }

  // A stale or ambiguous treatment cannot become a generic Medicine roll.
  // Close only this attempt and offer the actual patients still needing care.
  if(solo && battleWon && !danger && !conflict && !results.length && !solo.operation &&
      !memory?.actions?.some(a=>a.actionId===solo.actionId && (a.check || a.evidence || !openAction(a)))) {
    const request=aidRequest(solo.text,party.find(h=>h.id===solo.characterId)?.name);
    const urgent=rescueDecision(party,witnesses);
    const target=request && firstAidPatient(party,solo,witnesses);
    if(request && !request.choice && urgent && (!target || heroStatus(target)!=="dying") &&
        /^[\p{L}][\p{L}'’-]{0,69}$/u.test(request.name)) {
      const quote=`${names[0]} cannot stabilize ${request.name}. No single dying companion here matches that name.`;
      const story:StoryUpdate={outcomes:[{action:0,status:"blocked",quote}]};
      if(valid(quote,story) && !checkDisposition(round,story.outcomes!,names))
        return {kind:"decision",text:quote,prompt:{...urgent,story,playerId:solo.playerId,responders:undefined,
          question:`${names[0]}, which dying companion do you want to help?`}};
    }
  }
  // The engine has already applied the roll. Never infer a recovery from
  // a Medicine result alone, or let narration restore hit points.
  if(solo && battleWon && (memory?.finale || turn.victoryMenu) && !danger && !conflict && results.length===1 &&
      results[0].playerId===solo.playerId && results[0].skill==="medicine" && results[0].challengeId===null) {
    const patient=firstAidPatient(party,solo,witnesses);
    const {success}=results[0];
    if(patient && typeof success==="boolean" && heroStatus(patient)===(success?"stable":"dying")) {
      const name=characterNarrationName(patient,party);
      const choice=aidRequest(solo.text,party.find(h=>h.id===solo.characterId)?.name)?.choice;
      if(choice && (!turn.victoryMenu || !turn.victoryMenu.suggestions.some(s=>
          ` ${command(choice)} `.startsWith(` ${command(s).split(" ").slice(1).join(" ")} `)))) return;
      const care=success ? `${names[0]} stabilizes ${name} with first aid. ${name} is breathing steadily but still unconscious.` :
        `${names[0]} tries to stabilize ${name} with first aid, but ${name} is still dying.`;
      const quote=choice ? `${care} ${names[0]} chooses ${choice}.` : care;
      const story:StoryUpdate={outcomes:[{action:0,status:success?"success":"failure",quote}]};
      const urgent=rescueDecision(party,witnesses);
      const resume=urgent ?? turn.victoryMenu;
      let question=resume?.question ?? "What do you do for your companions now?";
      if(decisionKey(question)===turn.previousDecisionKey)
        question=urgent ? `${name} still needs help. Who tries first aid next, or do you call for help?` :
          `${name} is stable. Which option do you act on now?`;
      if(valid(quote,story) && !checkDisposition(round,story.outcomes!,names))
        return {kind:"decision",text:quote,prompt:{playerId:null,story,
          question,suggestions:resume?.suggestions ?? ["Check on the party","Review the outcome"],
          suggestionChecks:resume?.suggestionChecks ?? [null,null]}};
    }
  }
  if(area.movingItems && !puzzleScene && !danger && !conflict && !battleWon) {
    const batch=movingItemRound(turn,names,witnesses) ?? requestCatch(turn,names,witnesses);
    if(batch && (batch.kind==="check" || valid(batch.text,batch.prompt.story))) return batch;
  }
  if(area.jointCleanup && !puzzleScene && !danger && !conflict && !battleWon) {
    const batch=jointCleanup(turn,names,witnesses);
    if(batch && valid(batch.text,batch.prompt.story)) return {kind:"decision",...batch};
  }
  if(!solo && puzzleScene && !danger && !conflict && !battleWon && !results.length) {
    const batch=sharedReadings(turn,names,witnesses);
    if(batch && valid(batch.text,batch.prompt.story)) return {kind:"decision",...batch};
  }
  if (solo && memory && !solo.plannedCheck && !results.length) {
    if (!danger && !conflict && !solo.operation && solo.actionId && !authoredCheck(plan,area.id,solo.text)) {
      const handoff=openingHandoff(solo.text);
      if(handoff && area.id===plan.openingAreaId && area.movingItems?.portable && area.movingItems.singular===handoff.item &&
          memory.actions?.some(a=>a.actionId===solo.actionId && a.status==="pending" && a.intent===solo.text &&
            a.playerId===solo.playerId && a.location===area.name && !a.check && !a.evidence) &&
          !puzzleScene && !battleWon && !memory.finale && !memory.world?.some(f=>command(f.subject)===handoff.item)) {
        const held=memory.custody?.filter(c=>c.item===handoff.item);
        const receivers=cast.filter(h=>h.playerId!==solo.playerId && command(characterNarrationName(h,party))===handoff.recipient);
        const waiting=memory.actions?.filter(a=>a.playerId===receivers[0]?.playerId && a.status==="deferred" &&
          a.location===area.name && !a.check && !a.conflict && !a.steps?.some(s=>s.done) &&
          a.witnesses?.length===witnesses.length && witnesses.every(id=>a.witnesses!.includes(id)) &&
          [`open the ${handoff.item}`,`open the caught ${handoff.item}`].some(prefix=>
            [prefix,`${prefix} and inspect its contents`].includes(a.intent.trim().replace(/[.!]$/,"").toLowerCase())));
        if(receivers.length===1 && waiting?.length===1 && held?.length===1 && held[0].holderId===solo.characterId &&
            held[0].mode==="possession" && !held[0].permission && !held[0].quantity &&
            witnesses.every(id=>held[0].witnesses.includes(id)) &&
            memory.actions?.some(a=>`prop:${a.actionId}`===held[0].objectId && a.status==="success" &&
              a.evidence===held[0].quote && a.check && /^catch (?!and open )/i.test(a.intent))) {
          const who=characterNarrationName(receivers[0],party);
          const quote=`${names[0]} hands the ${handoff.item} to ${who}. ${names[0]} agrees that ${who} may open it.`;
          const story:StoryUpdate={outcomes:[{action:0,status:"resolved",quote}]};
          if(valid(quote,story)) return {kind:"decision",text:quote,prompt:{playerId:receivers[0].playerId,
            question:`${who}, do you open the ${handoff.item} now?`,
            suggestions:[waiting[0].intent,`Keep the ${handoff.item} closed`],suggestionChecks:[null,null],story}};
        }
      }
      const tool=namedTool(memory,party,solo.text);
      if (tool && tool.holderId===tool.owner.id && tool.owner.playerId && tool.owner.playerId!==solo.playerId &&
          !interpret(solo.text).condition && !interpret(solo.text).excluded &&
          !/[?;"“”]|[.!]\s*\S|\b(?:or|unless|instead|without|not)\b/i.test(solo.text)) {
        const lend=`Lend ${names[0]} the ${tool.item}`;
        const possible=equipmentOffer(memory,party,tool.owner.playerId,lend,witnesses,plan,area.id);
        if (possible) {
          const quote=`${names[0]} needs the ${tool.item} first. It remains with ${possible.name}.`;
          const story:StoryUpdate={outcomes:[{action:0,status:"deferred",quote}]};
          if (valid(quote,story)) return {kind:"decision",text:quote,prompt:{playerId:tool.owner.playerId,
            question:`${possible.name}, do you lend ${names[0]} the ${tool.item}?`,
            suggestions:[lend,`Keep the ${tool.item}`],suggestionChecks:[null,null],story}};
        }
      }
      const offer=equipmentOffer(memory,party,solo.playerId,solo.text,witnesses,plan,area.id);
      if (offer) {
        const {quote,item,name,who,recipient}=offer;
        const story:StoryUpdate={outcomes:[{action:0,status:"deferred",quote}]};
        if (valid(quote,story)) return {kind:"decision",text:quote,prompt:{playerId:recipient.playerId,
          question:`${who}, do you accept the ${item} from ${name}?`,
          suggestions:[`Accept the ${item} from ${name}`,`Decline the ${item} from ${name}`],suggestionChecks:[null,null],story}};
      }
      const decline=/^decline /i.test(solo.text);
      const consent=permissionFor(memory,names[0],solo.text.replace(/^decline /i,"Accept "),area.name,witnesses,party,solo.playerId);
      const lender=consent && cast.find(h=>h.id===consent.holderId);
      if (consent?.permission?.loanActionId && lender && /^(accept|take|decline) (?:the )?[\p{L} ’'-]+[.!]?$/iu.test(solo.text) &&
          clauses(solo.text).length===1) {
        const source=characterNarrationName(lender,party);
        const quote=`${names[0]} ${decline ? "declines" : "takes"} the ${consent.item} from ${source}.`;
        const story:StoryUpdate={outcomes:[{action:0,status:"resolved",quote}]};
        const resume=memory.actions?.filter(a=>{
          if (a.playerId!==solo.playerId || a.status!=="deferred" || a.intent.length>160 ||
              deferredRetry(memory,solo.playerId,area.name,witnesses,a.intent)!==a.actionId) return false;
          const tool=namedTool(memory,party,a.intent);
          return tool?.owner===lender && tool.item===consent.item;
        });
        const next=resume?.length===1 ? resume[0].intent : `Inspect the ${consent.item}`;
        if (valid(quote,story)) return {kind:"decision",text:quote,prompt:{playerId:solo.playerId,
          question:decline ? "What do you try instead?" : `How do you use the ${consent.item}?`,
          suggestions:decline ? ["Look around for another approach"] : [next],suggestionChecks:[null],story}};
      }
    }
    if (battleWon && !plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>
        matchesAction(solo.text,[c.trigger,c.check.reason,...c.commands ?? []])))) {
      const quote=preparedRelease(plan,memory,area.id,true,witnesses,solo.text,names[0]);
      if (quote) return shared(quote,"With the restraints off, whose safety do you check first?",
        ["Check on the rescued party","Check on the others"],[{action:0,status:"resolved",quote}]);
    }
    if (/^withdraw my action: /i.test(solo.text) && solo.text.length<180) {
      const copy=structuredClone(memory);
      const id=withdrawIntent(copy,solo.playerId,solo.text,witnesses);
      const previous=memory.actions?.find(a=>a.actionId===id);
      const reference=/^withdraw my action: reference [a-f0-9]{10}[.!]?$/i.test(solo.text);
      if (!previous || !reference && !witnesses.every(p=>previous.witnesses?.includes(p))) return;
      const group=solo.text.trim().match(copyWithdrawalPattern);
      const quote=group ? `${names[0]} withdraws all ${group[1]} copies of the unfinished request.` :
        reference ? `${names[0]} withdraws an unfinished action.` :
        `${names[0]} withdraws the unfinished request: “${previous.intent}”`;
      const follow=pendingDecision({...copy,actions:copy.actions?.filter(a=>a.actionId!==solo.actionId)},
        witnesses,cast.map(h=>h.playerId!));
      const next=cast.find(h=>h.playerId===follow?.playerId);
      if (follow && next && follow.playerId!==solo.playerId)
        follow.question=`${characterNarrationName(next,party)}, ${follow.question.replace(/^Your /,"your ")}`;
      const stations=plan.preparation?.puzzles.flatMap((p,index)=>p.areaId===area.id && !settled.has(index) ? [{p,index}] : []);
      const station=stations?.length===1 && !battleWon && !danger && puzzleScene ? stations[0] : undefined;
      const device=station && memory.mechanisms?.find(m=>m.index===station.index);
      const choice=station && device && !device.locked && !device.outcome && !superseded(memory,device.progress) &&
        witnesses.every(id=>device.witnesses?.includes(id)) && socketDecision(station.p,device.setting);
      const resume=choice || (battleWon && memory.finale ?
        {question:"What do you do about the remaining consequences?",suggestions:["Review the outcome","Check on the people affected"]} :
        {question:`What do you do next at ${area.name}?`,suggestions:["Look around","Discuss the next step"]});
      return {kind:"decision",text:quote,prompt:{...(follow ?? {playerId:null,...resume,suggestionChecks:resume.suggestions.map(()=>null)}),
        story:{outcomes:[{action:0,status:"abandoned",quote}]}}};
    }
  }
  if (!battleWon && !conflict) {
    if (actions.length && actions.every(a=>a.actionId && a.suggestionIndex===undefined && a.plannedCheck===undefined) &&
        results.every(r=>r.challengeId?.startsWith("passage:"))) {
      const checks=actions.map(a=>preparedAppeal({plan,here:area.id,memory,settled},a.text));
      const i=actions.findIndex(a=>!results.some(r=>r.playerId===a.playerId) &&
        !memory?.actions?.some(m=>m.actionId===a.actionId && (m.check || !openAction(m))));
      if (checks.every(Boolean) && checks[i]) return {kind:"check",check:{...checks[i],characterId:actions[i].characterId}};
    }
    if (actions.every(a=>a.operation?.kind==="passage")) {
      const pending=actions.find(a=>!results.some(r=>r.playerId===a.playerId) &&
        !memory?.actions?.some(m=>m.actionId===a.actionId && (m.check || !openAction(m))));
      if (pending?.plannedCheck) return {kind:"check",check:{...pending.plannedCheck,characterId:pending.characterId}};
    }
    if (!solo && !puzzleScene && !danger) {
      const pending=offeredCheck(turn);
      if (pending?.plannedCheck) return {kind:"check",check:{characterId:pending.characterId,...pending.plannedCheck}};
      const outcomes=failedApproach(turn,names);
      if (outcomes) {
        const text=outcomes.map(o=>o.quote).join("\n\n");
        if (valid(text,{outcomes})) return shared(text,"Stealth has failed. What do you do now?",
          ["Call out openly","Look for another approach"],outcomes);
      }
    }
    if (results.some(r=>r.challengeId?.startsWith("passage:"))) {
      const batch=preparedPassageGrant(plan,area.id,memory,settled,round,names,witnesses);
      const exit=batch && !batch.refused && passageOption({plan,here:area.id,memory,settled})?.terms.to;
      const destination=exit && plan.areas.find(a=>a.id===exit && plan.routes.some(r=>
        r.from===area.id && r.to===exit && r.partyTravelMinutes));
      if (batch && valid(batch.text,{outcomes:batch.outcomes})) return shared(batch.text,
        batch.refused ? "The way is still blocked. Do you confront the defenders or step back?" :
          "Do you take the open route or stay here a little longer?",
        batch.refused ? ["Confront the opposition","Step back for now"] :
          [destination ? `Travel to ${destination.name}` : "Check the way ahead","Look around"],batch.outcomes);
    }
    if (memory && results.length<actions.length) {
      const batch=informationRound(plan,area.id,memory,round,names,witnesses);
      if (batch && valid(batch.text,batch.prompt.story,proofFor(batch,round))) return {kind:"decision",...batch};
    }
  }
  if (!results.length || solo && investigationChallenge(plan,area.id,solo.text)) return;
  // Only a bound, successful check establishes both steps. Preserve the
  // witnessed placement without inventing cover or clearing scene danger.
  const [roll]=results;
  if (solo?.actionId && memory && !danger && !conflict && !battleWon && !puzzleScene &&
      solo.suggestionIndex!==undefined && !solo.operation && solo.plannedCheck?.skill==="athletics" &&
      results.length===1 && roll.success===true && roll.playerId===solo.playerId &&
      roll.challengeId===null && roll.skill===solo.plannedCheck.skill &&
      !authoredCheck(plan,area.id,solo.text) && memory.actions?.some(a=>a.actionId===solo.actionId &&
        a.playerId===solo.playerId && a.intent===solo.text && a.location===area.name &&
        openAction(a) && !a.steps?.some(s=>s.done) && witnesses.every(id=>a.witnesses?.includes(id)))) {
    const quote=fasteningPassage(solo.text,names[0]);
    if (quote && quote.length<=280) {
      const story:StoryUpdate={fact:quote,outcomes:[{action:0,status:"success",quote}]};
      if (valid(quote,story)) return {kind:"decision",text:quote,prompt:{
        playerId:null,question:`What do you do next at ${area.name}?`,
        suggestions:["Examine the result","Look around"],suggestionChecks:[null,null],story}};
    }
  }
  const compiled=recordedOutcomes(plan,area.id,round,names);
  if (!compiled || compiled.effects.some(e=>superseded(memory,e.consequence)) ||
      actions.some(a=>interpret(a.text).verb==="help" && (danger || localContacts(plan,memory,view,a.text).length!==1))) return;
  const text=recordedPassage(compiled,actions[0].text);
  const cover=compiled.effects.some(e=>e.cover);
  const moving=area.movingItems;
  if(moving && area.id===plan.openingAreaId && !battleWon && !danger && !conflict &&
      compiled.effects.length && actions.every(a=>command(a.text)===`catch ${moving.plural}`))
    return shared(text,moving.question,moving.suggestions,compiled.outcomes);
  if(!moving && area.id===plan.openingAreaId && !battleWon && !danger && !conflict && !puzzleScene &&
      compiled.effects.length && actions.every(a=>a.text===actions[0].text)) {
    const task=authoredCheck(plan,area.id,actions[0].text);
    const snapshot=memory && {...memory,actions:memory.actions?.filter(r=>!actions.some(a=>a.actionId===r.actionId && a.playerId===r.playerId))};
    const leads=task?.parallelObservations?.filter(label=>!authoredCheck(plan,area.id,label) &&
      area.observations?.some(o=>!o.requires && (o.kind==="read" || o.kind==="inspect" || o.kind==="ask" && o.publicIntroduction) &&
        o.commands?.includes(label)) && preparedObservation(plan,area.id,snapshot,label,names[0],undefined,witnesses));
    if(leads?.length) return shared(text,`What do you want to find out next at ${area.name}?`,leads,compiled.outcomes);
  }
  const target=solo && !compiled.effects.length && fasteningTarget(solo.text);
  return shared(text,cover ? "Do you use the sheltered approach or keep exploring here?" :
    `What do you do next at ${area.name} in light of that result?`,
    [cover ? "Examine the sheltered approach" : target && target.length<=152 ? `Examine ${target}` : "Examine the result","Discuss the next step"],compiled.outcomes);
}
