import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { accessChallenge, authoredCheck, challengeId, heroStatus, investigationChallenge, recordedOutcomes, recordedPassage } from "./story-benefits";
import { observationSubject, pairedObservations, preparedObservation, publicInspection } from "./story-director";
import { observationGraph } from "./story-graph";
import { actorMention, approachedSpeaker, command, completedIntent, inspectionKey, interpret, matchesAction, nonEvent, objectiveCommand, situatedLook, subjectMatch, surveyRequest, words } from "./story-intent";
import type { StoryUpdate } from "./story-memory";
import { checkDisposition, clarificationDecision, controlSnapshot, openAction, publicReadingMemory, superseded, unverifiedEnding } from "./story-state";
import { characterNarrationName } from "./story-narration";

type Outcome=NonNullable<StoryUpdate["outcomes"]>[number];
type Prompt={question:string;suggestions:string[]};
type Decision={outcome:Outcome;fact?:string;callback?:StoryUpdate["callback"];prompt?:Prompt};

// Following a leader only affects movement. These exact public operations
// all stay in the same room; followers neither act nor supply extra rolls.
export function stationaryOpening(plan:CampaignPlan|null,areaId:string|null|undefined,round?:SkillCheckRound) {
  if (!round?.party || !round.actions.length || plan?.length!=="one-off" || areaId!==plan.openingAreaId) return false;
  const area=plan.areas.find(a=>a.id===areaId);
  return round.actions.every(a=>{
    if (a.operation) return false;
    const task=authoredCheck(plan,areaId,a.text);
    if (task) return !!task.parallelObservations?.length && task.commands?.includes(a.text) &&
      /^(catch|secure|steady|brace|hold|trace|study|inspect|examine) the /i.test(a.text);
    return !a.plannedCheck && area?.observations?.some(o=>!o.requires && o.commands?.includes(a.text) &&
      (o.kind==="read" || o.kind==="inspect" || o.kind==="ask" && o.publicIntroduction));
  });
}

export const fallbackChoices=["Inspect the surroundings","Reconsider the plan"];

export function unansweredQuote(actor:string,text:string) {
  return `${actor} pauses. The request “${text.trim().replace(/[.!?]+$/,"")}” is still unresolved.`;
}

export function deferredOutcomes(actions:SkillCheckRound["actions"],names:string[]) {
  return actions.map((a,action)=>({action,status:"deferred" as const,
    quote:unansweredQuote(names[action],a.text)}));
}

// Reconstruct from the original public submissions only. No text or effects
// from the rejected proposal survive. The caller must still reset the draft
// and submit this through the normal decision validator.
export function unansweredRound(memory:NarrativeMemory|undefined, location:string, party:Character[],
  actions:(SkillCheckRound["actions"][number] & {characterId:string})[]) {
  if (!actions.length || actions.some(a=>a.text.length>240 || /[“”"\r\n]/.test(a.text))) return;
  const witnesses=party.flatMap(h=>h.playerId ? [h.playerId] : []);
  const names=actions.map(a=>{
    const h=party.find(h=>h.id===a.characterId && h.playerId===a.playerId && heroStatus(h)==="standing");
    return h ? characterNarrationName(h,party) : "";
  });
  const owner=clarificationDecision(memory,location,witnesses,actions,names);
  if (!owner) return;
  const outcomes=deferredOutcomes(actions,names);
  return {text:outcomes.map(o=>o.quote).join("\n\n"),prompt:{...owner,story:{outcomes}}};
}

// A correction may stop after a checked action and an explicitly unanswered
// request. Keep both paragraphs verbatim. Only the second task can be retried.
export function interruptedExchange(memory:NarrativeMemory,location:string,party:Character[],
  actions:Parameters<typeof unansweredRound>[3],results:SkillCheckRound["results"],text:string) {
  const [roll]=results;
  const quotes=text.trim().split(/\n\s*\n/);
  if (actions.length!==2 || quotes.length!==2 || results.length!==1 || roll.success===undefined ||
      roll.challengeId || nonEvent(text) || /[“”"]/.test(text)) return;
  const names=actions.map(a=>{
    const hero=party.find(h=>h.id===a.characterId && h.playerId===a.playerId && heroStatus(h)==="standing");
    return hero ? characterNarrationName(hero,party) : "";
  });
  const outcomes:Outcome[]=[];
  let decision;
  for (const [action,a] of actions.entries()) {
    const quote=quotes[action].trim();
    const record=memory.actions?.find(r=>r.actionId===a.actionId);
    const inspection=quote.startsWith(`${names[action]}’s inspection of `) || quote.startsWith(`${names[action]}'s inspection of `);
    if (!names[action] || !names[1-action] || !inspection && !quote.startsWith(`${names[action]} `) || quote.length>400 ||
        actorMention(quote,names[1-action]) || !subjectMatch(a.text,quote) ||
        !record || record.playerId!==a.playerId || record.location!==location || record.intent!==a.text ||
        record.status!=="pending" || record.conflict || record.steps?.some(s=>s.done) || record.pendingCommand || record.evidence ||
        record.check && (a.playerId!==roll.playerId || record.check!==roll.summary.slice(0,400)) ||
        party.some(h=>h.playerId && !record.witnesses?.includes(h.playerId))) return;
    if (a.playerId===roll.playerId) {
      if (inspection || a.operation) return;
      if(roll.success) {
        // Preserve the complete physical result, never infer a follow-up
        // inspection from the die or award a whole batch for one object.
        const request=a.text.match(/^(?:I )?(catch|steady|lift) and (inspect|examine) ((?:an?|the) [\p{L} -]+)[.!]?$/iu);
        if(!request || a.plannedCheck && a.plannedCheck.skill!==roll.skill ||
            !["sleightOfHand","athletics","acrobatics"].includes(roll.skill ?? "") ||
            record.steps?.length!==2 || /\b(?:and|or|then|if|before|after)\b/i.test(request[3])) return;
        const verb=({catch:"catches",steady:"steadies",lift:"lifts"} as Record<string,string>)[request[1].toLowerCase()];
        const start=`${names[action]} ${verb} ${request[3]}`;
        const follow=quote.slice(start.length).split(/(?<=[.!?])\s+/);
        const inspectionLine=follow[1] ?? "";
        const lead=inspectionLine.match(/^(.+?) (inspect|examine)s? (.+)$/iu);
        if(!lead || lead[1]!==names[action] && !/^(she|he|they)$/i.test(lead[1])) return;
        const object=request[3].trim().toLowerCase().replace(/^\S+ /,"");
        const inspected=lead[3].toLowerCase().replace(/^the /,"");
        const sameObject=/^(it|its|them|their)\b/i.test(lead[3]) ||
          [object,object.split(/\s+/).at(-1)!].some(label=>inspected.startsWith(label) &&
            /^[ .,!]/.test(inspected.slice(label.length)));
        if(!quote.startsWith(start) || !/^[ .,!]/.test(quote.slice(start.length)) ||
            !sameObject || lead[2].toLowerCase()!==request[2].toLowerCase() ||
            !completedIntent(`${request[2]} ${request[3]}`,quote,names[action])) return;
        outcomes.push({action,status:"success",quote});
      } else {
        if (record.steps?.length || a.plannedCheck?.skill!==roll.skill ||
            !/\b(?:fails?|cannot|blocked|refuses?|spots?|stops?|slips?)\b/i.test(quote)) return;
        outcomes.push({action,status:"failure",quote});
      }
    } else {
      const [request,remaining,...extra]=quote.split(/(?<=[.!?])\s+/);
      if(record.steps?.length || a.operation || a.plannedCheck) return;
      if(inspection) {
        const subject=quote.match(/ inspection of ([\p{L} -]+) is still to be resolved[.!]$/u)?.[1];
        if(!subject || !/^inspect /i.test(a.text) || !command(subject) ||
            !words(command(subject)).every(w=>words(a.text).includes(w))) return;
      } else if (a.plannedCheck!==null || !/^ask /i.test(a.text) || extra.length || !remaining ||
          command(request)!==`${command(names[action])} ${command(a.text).replace(/^ask /,"asks ")}` ||
          !/^(?:the (?:request|question) remains? (?:unanswered|unresolved)|whether [\p{L} ’',-]+ remains? uncertain)[.!]$/iu.test(remaining)) return;
      decision=clarificationDecision(memory,location,party.flatMap(h=>h.playerId?[h.playerId]:[]),[a],[names[action]]);
      if (decision && inspection && /^inspect (?:the |an? )?[\p{L} ’'-]{2,110}[.!]?$/iu.test(a.text) &&
          !interpret(a.text).clarify && !/\b(?:left|right|middle|high|low|and|or|then|unless|if)\b/i.test(a.text)) {
        decision.question=`${names[action]}, your inspection is still open. Do you want to continue it or withdraw the request?`;
        decision.suggestions.unshift(a.text);
        decision.suggestionChecks.unshift(null);
      }
      outcomes.push({action,status:"deferred",quote});
    }
  }
  if (!decision || checkDisposition({party:true,actions,results},outcomes,names)) return;
  return {...decision,story:{outcomes}};
}

// Only the engine can supply this proof. A narrator's status, action number
// or copy of a prepared fact alone is insufficient. Match the complete
// rendered receipt, including actor, attempt and outcome, on each use.
export type InspectionProof=(entry:Outcome,text:string,playerId?:string,operation?:"steadyToRead")=>boolean;

export function inspectionProof(plan:CampaignPlan|null,view:{areaId?:string|null;witnesses:string[]},
  memory:NarrativeMemory|undefined,round:SkillCheckRound|undefined,party:Character[]):InspectionProof|undefined {
  if (!plan || !view.areaId || !memory || !round?.actions.length) return;
  const names=round.actions.map(a=>{
    const hero=party.find(h=>h.playerId===a.playerId && heroStatus(h)==="standing");
    return hero ? characterNarrationName(hero,party) : "";
  });
  // An authored description may name the object only in its opening
  // sentence. Verify the complete local observation instead of guessing
  // which object a later sentence describes.
  if(round.actions.length===1) {
    const [a]=round.actions;
    if(!names[0] || !view.witnesses.includes(a.playerId) || a.plannedCheck || a.operation || round.results.length) return;
    const area=plan.areas.find(o=>o.id===view.areaId);
    if(!area?.observations?.some(o=>["inspect","read"].includes(o.kind??"inspect") && o.commands?.includes(a.text))) return;
    const expected=preparedObservation(plan,area.id,memory,a.text,names[0],a.actionId,view.witnesses);
    if(!expected || !("fact" in expected.prompt.story)) return;
    return (entry,text,id,operation)=>!operation && entry.action===0 && !entry.together && id===a.playerId &&
      text===a.text && entry.status==="resolved" && entry.quote===expected.text;
  }
  // An authored observation can state the clue in its own sentence, without
  // "finds". Bind the full group receipt to every independently earned roll.
  if (round.party && round.results.length === round.actions.length && names.every(Boolean) &&
      round.actions.every(a => a.actionId && !a.operation && a.text === round.actions[0].text &&
        (a.plannedCheck?.skill === "perception" || a.plannedCheck?.skill === "investigation") && view.witnesses.includes(a.playerId)) &&
      new Set(round.actions.map(a=>a.playerId)).size === round.actions.length) {
    const receipts = recordedOutcomes(plan,view.areaId,round,names)?.outcomes;
    if (receipts?.every(o=>!superseded(memory,o.quote))) return (entry,text,id,operation)=>{
      const expected = receipts.find(o=>o.action===entry.action);
      const actor = round.actions[entry.action];
      return !operation && !!expected && actor.playerId === id && actor.text === text &&
        expected.quote === entry.quote && expected.status === entry.status &&
        JSON.stringify(expected.together) === JSON.stringify(entry.together);
    };
  }
  return proofFor(informationRound(plan,view.areaId,memory,round,names,view.witnesses),round);
}

export function proofFor(batch:ReturnType<typeof informationRound>,round:SkillCheckRound):InspectionProof|undefined {
  if (!batch) return;
  const receipts=round.actions.map(({playerId,text},index)=>{
    const expected=batch.prompt.story.outcomes?.find(o=>o.action===index);
    return {playerId,text,status:expected?.status,quote:expected?.quote};
  });
  return (entry,text,playerId,operation)=>{
    if(operation && (!("steadyToRead" in batch) || !batch.steadyToRead)) return false;
    const r=receipts[entry.action];
    return !!r && r.playerId===playerId && r.text===text && r.status===entry.status && r.quote===entry.quote;
  };
}

type Area=CampaignPlan["areas"][number];
const normalize=(s:string)=>s.trim().replace(/[.!]$/,"").replace(/’/g,"'").toLowerCase();

// This changes narration guidance only. Each seat still needs a validated
// receipt, and independent checks must retain their individual results.
export function sharedRequest(actions:SkillCheckRound["actions"],results:SkillCheckRound["results"],location?:string) {
  if (actions.length!==2 || results.length || actions.some(a=>a.plannedCheck || a.operation) ||
      actions[0].playerId===actions[1].playerId) return false;
  const [first,second]=actions.map(a=>a.text.trim().replace(/’/g,"'").replace(/[.!]$/,""));
  if (first===second && /^(?:ask|help|assist|inspect|examine|read|study|lift|raise)\b/i.test(first)) return true;
  if (first===second && /^go to the (?:[\p{L}-]+ ){1,3}(?:entrance|door|window|counter|bench) and (?:examine|inspect|study) the (?:[\p{L}-]+ ){0,3}[\p{L}-]+$/iu.test(first) &&
      !/\b(?:and .+ and|then|after|before|if|unless|or|without|my|your|own)\b/i.test(first)) return true;
  const [short,long]=first.length<=second.length ? [first,second] : [second,first];
  if (!/^[\p{L} ’'-]+$/u.test(long) || /\b(?:my|mine|your|own|if|unless|instead|then|before|after|without|or)\b/i.test(long)) return false;
  if (first===second) return !!approachedSpeaker(first) || !!situatedLook(first) || /^(?:look (?:closely )?at the .+|show the .+ to the others)$/i.test(first);
  // The room qualifier must name this exact scene. Never treat a different
  // vantage point or an extra inspected object as a shared observation.
  return !!location && /^(?:inspect|examine|study|look (?:closely )?at) the /i.test(short) &&
    long.startsWith(`${short} at `) &&
    normalize(long.slice(short.length+4)).replace(/^the /,"")===normalize(location).replace(/^the /,"");
}
function inspectionParts(text:string) {
  const parts=normalize(text).match(/^(lift|raise) (the [\p{L} '-]+) (?:and|to) (inspect|examine|check) ([\p{L} '-]+)$/u);
  if (parts && !interpret(parts[2]).clarify && !interpret(parts[4]).clarify) return parts;
}

// Only an unambiguous local alias can rename the landmark. Never drop a
// modifier on the surface or use a nearby landmark to infer another object.
function surfaceKey(area:Area,surface:string) {
  const match=surface.match(/^(.+?) (beneath|under) the ([\p{L} -]+)$/u);
  if (!match) return surface;
  const aliases=area.observations?.filter(o=>o.subjects.some(s=>normalize(s)===match[3]));
  if (!aliases?.length) return surface;
  if (aliases.length===1 && !aliases[0].requires)
    return `${match[1]} ${match[2]} the ${normalize(aliases[0].subjects[0])}`;
}

function sameInspection(area:Area,parts:RegExpMatchArray,labels:string[]) {
  const alternatives=labels.map(inspectionParts).filter((p):p is RegExpMatchArray=>
    !!p && p[1]===parts[1] && p[3]===parts[3]);
  const surface=surfaceKey(area,parts[2]);
  if (!surface || !alternatives.some(p=>surfaceKey(area,p[2])===surface)) return false;
  const underneath=/^what lies (?:under it|beneath it|underneath(?: it)?)$/;
  if (!underneath.test(parts[4])) return alternatives.some(p=>surfaceKey(area,p[2])===surface && p[4]===parts[4]);
  const base=surface.split(/ (?:beneath|under) the /)[0];
  return alternatives.some(p=>underneath.test(p[4]) && (p[2]===base || surfaceKey(area,p[2])===surface));
}

// Before publishing a free suggestion, offer just the lift if the plan
// cannot resolve both steps together. Never shorten a submitted action.
export function inspectionOffer(plan:CampaignPlan,area:Area,label:string) {
  const parts=inspectionParts(label);
  if (!parts || plan.length!=="one-off" || plan.preparation?.puzzles.some(p=>p.areaId===area.id) ||
      area.observations?.some(o=>o.commands && sameInspection(area,parts,o.commands))) return label;
  const first=label.trim().slice(0,parts[1].length+1+parts[2].length);
  if ([label,first,`${parts[3]} ${parts[4]}`].some(text=>authoredCheck(plan,area.id,text) ||
      accessChallenge(plan,area.id,text) || investigationChallenge(plan,area.id,text) ||
      plan.mainStory.climax?.routes?.some(r=>r.objective && objectiveCommand(text,r.objective)) ||
      plan.preparation?.branches?.some(b=>matchesAction(text,b.commands) || matchesAction(text,b.dispatch?.commands ?? [])))) return label;
  return first;
}

// "Examine X and lift its Y" requires independent prepared tests for
// both actions. Never borrow the result of a deeper search beneath Y.
function exteriorTest(area:Area,request:string) {
  const match=request.match(/^(examine|inspect) the ([\p{L}-]+(?: [\p{L}-]+){0,3})(?: and lift its ([\p{L}-]+(?: [\p{L}-]+){0,2}))?$/u);
  if (!match) return;
  const [,verb,object,lid]=match;
  const first=`${verb} the ${object}`;
  const options=area.observations?.filter(o=>o.subjects.some(s=>normalize(s)===object) ||
    o.commands?.some(c=>normalize(c)===first));
  if (options?.length!==1 || options[0].kind!=="test" || options[0].requires ||
      !options[0].subjects.some(s=>normalize(s)===object) || !options[0].commands?.some(c=>normalize(c)===first) ||
      interpret(first).clarify) return;
  const test=options[0];
  if (!lid) return {test,steps:[first]};
  const part=`${object}'s ${lid}`;
  const lift=`lift the ${part}`;
  const lifts=area.observations?.filter(o=>o.commands?.some(c=>normalize(c)===lift));
  if (lifts?.length!==1 || lifts[0]===test || lifts[0].kind!=="test" || lifts[0].requires ||
      !lifts[0].subjects.some(s=>normalize(s)===part) || interpret(lift).clarify ||
      area.observations?.some(o=>o.commands?.some(c=>normalize(c)===request))) return;
  const [second]=lifts;
  const finding=`${test.finding} ${second.finding}`;
  const suggestions=second.suggestions.filter(s=>normalize(s)!==first);
  return {steps:[first,`lift its ${lid}`,lift,`lift the ${lid}`],
    test:{...second,subjects:[...test.subjects,...second.subjects],finding,
      suggestions:suggestions.length ? suggestions : ["Discuss the next step"]}};
}

// A reversible test may explicitly pair lifting a surface with looking
// underneath. Keep the submitted wording in the receipt for both steps.
// Only a reader who asks to steady the notice handles it. No transfer.
function jointReading(area:Area,requests:string[]) {
  if(requests.length!==2 || !requests.some(text=>text.startsWith("grab "))) return;
  const matches=area.observations?.filter(o=>{
    if(o.kind!=="read" || !o.steadyToRead || o.requires) return false;
    const subject=normalize(o.subjects[0]),hazard=normalize(o.steadyToRead.hazard);
    if(![subject,hazard].every(s=>/^[\p{L} -]+$/u.test(s) && !interpret(s).clarify)) return false;
    const labels=[subject,`flapping ${subject}`].flatMap(s=>[s,...(o.steadyToRead!.above ?? []).map(place=>`${s} above the ${normalize(place)}`)]);
    return requests.every(text=>labels.some(label=>[""," aloud"].some(aloud=>
      text===`read the ${label}${aloud}` ||
      ["",` before it falls into the ${hazard}`].some(deadline=>
        text===`grab the ${label} and read it${aloud}${deadline}` ||
        text===`grab and read the ${label}${aloud}${deadline}`))));
  });
  if(matches?.length===1) return matches[0];
}

// Keep individual receipts for retry and withdrawal. Only shorten playback of
// the exact all-deferred fallback, never a narrated obstacle or partial success.
export function clarificationNarration(text:string,actions:SkillCheckRound["actions"],party:Character[],owner:string|null) {
  if (!actions.length || owner!==null && !actions.some(a=>a.playerId===owner)) return;
  const names=actions.map(a=>{
    const hero=party.find(h=>h.playerId===a.playerId);
    return hero && characterNarrationName(hero,party);
  });
  if (names.some(n=>!n) || text!==actions.map((a,i)=>unansweredQuote(names[i]!,a.text)).join("\n\n")) return;
  if (owner===null) return `${new Intl.ListFormat("en").format(names as string[])}, we’ll come back to your plans when we return here.`;
  const name=names[actions.findIndex(a=>a.playerId===owner)];
  return `Let’s pause here. ${name}, walk me through what you want to try first.`;
}

function sharedInspection(plan:CampaignPlan,area:Area,memory:NarrativeMemory,
  round:SkillCheckRound,names:string[]) {
  const {actions}=round;
  const request=normalize(actions[0].text);
  const parts=inspectionParts(actions[0].text);
  // Lifting alone may reveal a feature. Only an explicit standalone test
  // authorizes that finding; never borrow the result of a deeper search.
  const lift=!parts && request.match(/^(lift|raise) (the [\p{L} '-]+)$/u);
  const exterior=actions.length>1 && !parts && !lift ? exteriorTest(area,request) : undefined;
  const requests=actions.map(a=>normalize(a.text));
  const notice=jointReading(area,requests);
  const surface=notice ? ["","steady",notice.subjects[0]] : parts ?? lift ?? (exterior && request.match(/^(examine|inspect) (.+)$/u));
  if (!surface ||
      round.results.length || actions.some(a=>a.plannedCheck || a.operation || !notice && normalize(a.text)!==request) ||
      memory.scenes.some(s=>s.location===area.name && s.danger) ||
      memory.developments?.some(d=>plan.preparation?.developments?.[d.index]?.areaId===area.id && !d.shown)) return;
  const options=notice ? [notice] : exterior ? [exterior.test] : area.observations?.filter(o=>o.commands && (parts ? sameInspection(area,parts,o.commands) :
    !interpret(request).clarify && o.commands.some(c=>normalize(c)===request) &&
    o.subjects.some(s=>command(s)===command(surface[2]))));
  if (options?.length!==1 || !notice && options[0].kind!=="test" || options[0].requires) return;
  const {subjects,finding,question,suggestions}=options[0];
  const steps=notice ? [...requests,`grab the ${subjects[0]}`,`read the ${subjects[0]}`] :
    exterior?.steps ?? (parts ? [`${parts[1]} ${parts[2]}`,`${parts[3]} ${parts[4]}`] : [request]);
  const relevant=(s:string)=>subjects.some(label=>words(command(label)).some(w=>words(command(s)).includes(w)));
  // An unrelated partial look stays on its owner's ledger. Never work
  // around an outstanding roll, a physical change or the same subject.
  if (memory.actions?.some(a=>a.location===area.name && openAction(a) &&
      (a.status!=="partial" || a.check || a.pendingCommand || a.steps?.length ||
       !/^(inspect|examine|study|read)$/.test(interpret(a.intent).verb) || relevant(a.intent)))) return;
  if (!relevant(surface[2]) || memory.world?.some(f=>relevant(f.subject)) || memory.custody?.some(c=>relevant(c.item)) ||
      superseded(memory,finding) || unverifiedEnding([finding,question,...suggestions].join(" ")) ||
      memory.ledger?.some(e=>e.areaId===area.id && (e.kind==="branch" || e.kind==="combat" ||
        exterior && e.kind==="discovery" && (finding.includes(e.quote) || e.quote.includes(finding)))) ||
      [request,...steps].some(text=>authoredCheck(plan,area.id,text) || accessChallenge(plan,area.id,text) ||
        investigationChallenge(plan,area.id,text) || plan.mainStory.climax?.routes?.some(r=>r.objective && objectiveCommand(text,r.objective))) ||
      // The final look can share a subject with a standalone branch. It
      // earns only this observation; never perform a branch to gain access.
      [request,...(exterior || notice ? steps : [steps[0]])].some(text=>plan.preparation?.branches?.some(b=>
        matchesAction(text,b.commands) || matchesAction(text,b.dispatch?.commands ?? [])))) return;
  const together=actions.length>1 ? actions.map((_,i)=>i) : undefined;
  const actors=together ? `${names.slice(0,-1).join(", ")} and ${names.at(-1)}` : names[0];
  const suffix=together ? "" : "s";
  const look=parts ? ` and ${parts[3]}${suffix} ${parts[4]}` : "";
  const holders=names.filter((_,i)=>requests[i].startsWith("grab "));
  const steady=notice && holders.length ?
    `${holders.join(" and ")} ${holders.length===1?"steadies":"steady"} the flapping ${subjects[0]} in place, clear of the ${notice.steadyToRead!.hazard}. ` : "";
  const text=notice ?
    `${steady}${actors} read the ${subjects[0]}${requests.some(s=>s.includes(" aloud"))?" aloud":""}. ${finding}` :
    `${actors} ${surface[1]}${suffix} ${surface[2]}${look}. ${finding}`;
  if (text.length>400) return;
  const outcomes=actions.map((_,action)=>({action,status:"resolved" as const,quote:text,...(together && {together})}));
  if (checkDisposition(round,outcomes,names)) return;
  return {text,steadyToRead:!!notice,prompt:{playerId:null,question,suggestions,suggestionChecks:suggestions.map(()=>null),
    story:{fact:finding,outcomes}}};
}

/** Compile independent information requests from one pre-turn snapshot.
 * A prepared reply cannot consume a discovery made by another seat this turn.
 * If any action still needs adjudication, return no draft or state changes. */
export function informationRound(plan:CampaignPlan,areaId:string,memory:NarrativeMemory,
  round:SkillCheckRound,names:string[],audience:string[]) {
  const {actions,results}=round;
  const area=plan.areas.find(a=>a.id===areaId);
  const stations=plan.preparation?.puzzles.filter(p=>p.areaId===areaId)??[];
  // A witness can speak while another hero examines the outside of a
  // device. Never combine this with an operation or an unearned reading.
  const arrival=stations.length===1 && stations[0].context && !results.length &&
    actions.every(a=>a.suggestionIndex!==undefined && !a.operation && !a.plannedCheck &&
      area?.observations?.some(o=>o.commands?.includes(a.text) &&
        (o.onArrival && !o.requires && (o.publicReply || o.kind==="inspect" && o.finding===stations[0].context) ||
          o.kind==="ask" && o.requires && observationGraph(area,memory,audience).unlocked(o))));
  if (!area || !actions.length || actions.length===1 && !/^(lift|raise) /i.test(actions[0].text) ||
      plan.length!=="one-off" || memory.finale ||
      stations.length && !arrival || checkDisposition(round,[],names) ||
      new Set(names.map(command)).size!==actions.length ||
      new Set(actions.map(a=>a.playerId)).size!==actions.length ||
      new Set(actions.map(a=>a.actionId)).size!==actions.length ||
      actions.some((a,i)=>!a.actionId || !names[i] || !audience.includes(a.playerId)) ||
      memory.actions?.some(r=>r.conflict && openAction(r))) return;

  const pending=new Set<string>();
  const controls=controlSnapshot(memory);
  for (const a of actions) {
    const prior=memory.actions?.find(r=>r.actionId===a.actionId);
    if (!prior) continue;
    const roll=results.find(r=>r.playerId===a.playerId);
    if (prior.status!=="pending" || prior.evidence || prior.intent!==a.text ||
        prior.check && prior.check!==roll?.summary.slice(0,400) ||
        prior.controlSnapshot && prior.controlSnapshot!==controls ||
        prior.playerId!==a.playerId || prior.location!==area.name ||
        prior.witnesses && (prior.witnesses.length!==audience.length || !audience.every(id=>prior.witnesses!.includes(id)))) return;
    pending.add(prior.actionId);
  }
  const publicLeads=!results.length && actions.every(a=>!a.plannedCheck && !a.operation &&
    area.observations?.some(o=>o.onArrival && !o.requires && (o.kind==="inspect" || o.kind==="read") &&
      o.commands?.includes(a.text)));
  const prior=publicLeads ? publicReadingMemory(memory,area.name,audience) : memory;
  const snapshot={...prior,actions:prior.actions?.filter(r=>!pending.has(r.actionId))};
  const joint=sharedInspection(plan,area,snapshot,round,names);
  if (joint || actions.length===1) return joint;
  if (snapshot.actions?.some(r=>r.location===area.name && openAction(r))) return;
  const decisions:Decision[]=[];
  let inspection:Decision|undefined;
  const checked=actions.flatMap((a,i)=>results.some(r=>r.playerId===a.playerId)?[i]:[]);
  // Compile a shared observation separately from parallel, unrolled leads.
  // Map the local citations back to the original seats, even for A/B/A.
  const sharedRolls=checked.length>1 && checked.length<actions.length && results.length===checked.length &&
    checked.every(i=>actions[i].text===actions[checked[0]].text && actions[i].plannedCheck?.skill==="perception" &&
      actions[i].suggestionIndex!==undefined && !actions[i].operation) ?
    recordedOutcomes(plan,areaId,{actions:checked.map(i=>actions[i]),results},checked.map(i=>names[i])) : undefined;
  if(results.length>1 && !sharedRolls) return;
  for (const [action,a] of actions.entries()) {
    const roll=results.find(r=>r.playerId===a.playerId);
    const task=authoredCheck(plan,areaId,a.text);
    // A physical task can run beside explicitly independent public leads.
    // Never infer independence from a successful roll or a different noun.
    const parallel=roll && task?.commands?.some(c=>normalize(c)===normalize(a.text)) &&
      actions.every((other,i)=>other===a || sharedRolls && checked.includes(i) || task.parallelObservations?.some(c=>normalize(c)===normalize(other.text)) &&
        area.observations?.some(o=>!o.requires && (o.publicIntroduction || o.publicReply ||
          ["read","inspect"].includes(o.kind ?? "inspect")) && o.commands?.some(c=>normalize(c)===normalize(other.text))));
    if (accessChallenge(plan,areaId,a.text) ||
        plan.preparation?.branches?.some(b=>matchesAction(a.text,b.commands) && (!parallel || b.dispatch || b.areaId!==areaId ||
          memory.branchResults?.some(r=>r.subject===b.subject)) || matchesAction(a.text,b.dispatch?.commands ?? [])) ||
        plan.mainStory.climax?.routes?.some(r=>r.objective && objectiveCommand(a.text,r.objective))) return;
    if (roll) {
      // Do not split a shared task into independent successes. All-rolled
      // rounds use recordedOutcomes' compatibility and ordering checks.
      if (!task || (sharedRolls ? !parallel : !parallel && task!==investigationChallenge(plan,areaId,a.text)) ||
          !roll.challengeId || roll.challengeId!==challengeId(plan,areaId,a.text,task.check) ||
          a.plannedCheck && (a.plannedCheck.dc!==task.check.dc || a.plannedCheck.skill!==task.check.skill)) return;
      if(sharedRolls) {
        const row=sharedRolls.outcomes.find(o=>o.action===checked.indexOf(action));
        if(!row || superseded(memory,row.quote)) return;
        decisions.push({outcome:{...row,action,together:row.together?.map(i=>checked[i])}});
        continue;
      }
      const compiled=recordedOutcomes(plan,areaId,{actions:[a],results:[roll]},[names[action]]);
      if (!compiled || superseded(memory,compiled.effects[0].consequence)) return;
      decisions.push({outcome:{...compiled.outcomes[0],action}});
      continue;
    }
    if (a.plannedCheck || task || investigationChallenge(plan,areaId,a.text) ||
        plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matchesAction(a.text,[c.trigger,...c.commands ?? []])))) return;
    if (results.length===0 && /^(lift|raise) /i.test(a.text)) {
      // Secondary citations can recover ordinary readings only. Keep the
      // covered discovery in the update's single explicit fact slot.
      if (inspection) return;
      const single=sharedInspection(plan,area,snapshot,{...round,actions:[a]},[names[action]]);
      if (!single) return;
      inspection={outcome:{action,status:"resolved",quote:single.text},fact:single.prompt.story.fact,prompt:single.prompt};
      decisions.push(inspection);
      continue;
    }
    const survey=surveyRequest(a.text);
    const key=inspectionKey(a.text) ?? publicInspection(area,a.text);
    if (!key && !survey && interpret(a.text).verb!=="ask") return;
    const observation=preparedObservation(plan,areaId,snapshot,a.text,names[action],undefined,audience);
    if (!observation) return;
    const {prompt,text}=observation;
    const story:StoryUpdate=prompt.story;
    if (story.world || !story.fact && !survey || !key && !survey && !story.callback) return;
    decisions.push({outcome:{action,status:"resolved",quote:text},fact:story.fact,callback:story.callback,prompt});
  }

  // The story update can carry one callback. Secondary discoveries are
  // recovered from exact authored citations by rememberScene.
  // A large table can split between several leads. Merge only identical
  // public requests after validating every seat; retain one receipt per seat.
  const leads:Decision[]=[];
  const graph=observationGraph(area,snapshot,audience);
  for(const d of decisions) {
    if(d.outcome.together && d.outcome.together[0]!==d.outcome.action) continue;
    const group=d.fact ? decisions.filter(other=>other.fact===d.fact) : [d];
    if(group.length>1 && (actions.length>2 || d.callback || arrival)) {
      if(group[0]!==d) continue;
      const together=group.map(g=>g.outcome.action);
      const first=together[0],request=normalize(actions[first].text);
      const source=area.observations?.filter(o=>graph.unlocked(o) && o.finding===d.fact &&
        o.commands?.some(c=>normalize(c)===request));
      if(source?.length!==1 || !group.every(g=>!actions[g.outcome.action].operation && normalize(actions[g.outcome.action].text)===request &&
          g.callback?.npc===d.callback?.npc && g.outcome.status==="resolved")) return;
      const [o]=source;
      if(d.callback ? !(o.publicIntroduction || o.publicReply || o.kind==="ask" && o.requires) : !["read","inspect"].includes(o.kind ?? "inspect")) return;
      const line=d.outcome.quote;
      if(!line.startsWith(`${names[first]} `) || !line.endsWith(o.finding)) return;
      const phrase=line.slice(names[first].length+1);
      if(!/^(asks|reads|examines) /.test(phrase)) return;
      const actors=together.map(i=>names[i]);
      const quote=`${actors.slice(0,-1).join(", ")} and ${actors.at(-1)} ${phrase.replace(/^(ask|read|examine)s /,"$1 ")}`;
      if(quote.length>400) return;
      for(const g of group) Object.assign(g.outcome,{quote,together});
    }
    leads.push(d);
  }
  const replies=leads.filter(d=>d.callback);
  if (replies.length>1) return;
  const facts=leads.flatMap(d=>d.fact ? [d.fact] : []);
  if (new Set(facts).size!==facts.length) {
    if (!results.length && !replies.length) return pairedObservations(plan,areaId,memory,actions,names,audience);
    return;
  }
  const primary=inspection ?? replies[0] ?? decisions.find(d=>d.fact) ?? decisions.find(d=>d.prompt);
  if (!primary?.prompt || decisions.filter(d=>!d.fact && d.prompt).length>1) return;
  for (const d of leads) {
    if (!d.fact || d===primary) continue;
    const subject=observationSubject(plan,snapshot,{areaId,location:area.name,witnesses:audience},actions[d.outcome.action].text);
    if (!subject || !area.observations?.some(o=>graph.unlocked(o) && o.finding===d.fact &&
        (o.kind==="read" || (o.kind ?? "inspect")==="inspect") && o.subjects.some(s=>command(s)===subject))) return;
  }
  const outcomes=decisions.map(d=>d.outcome);
  if (checkDisposition(round,outcomes,names)) return;
  const story:StoryUpdate={outcomes,...(primary.fact && {fact:primary.fact}),...(primary.callback && {callback:primary.callback})};
  let {question,suggestions}=primary.prompt;
  // An answer to one hero can be another hero's proposed next step.
  // Suppress the spent lead and its aliases after a simultaneous discovery.
  const spent=new Set(actions.map(a=>normalize(a.text)));
  for(const o of area.observations ?? []) if(facts.includes(o.finding))
    for(const label of o.commands ?? []) spent.add(normalize(label));
  if(suggestions.some(s=>spent.has(normalize(s)))) {
    suggestions=[...new Set([primary,...decisions].flatMap(d=>d.prompt?.suggestions ?? []))]
      .filter(s=>!spent.has(normalize(s)));
    if (!suggestions.length) return;
    const exit=suggestions.find(s=>s.startsWith("Travel to "));
    question=exit && suggestions.length===1 ? `Are you ready to leave for ${exit.slice(10)}?` : `What do you do next at ${area.name}?`;
  }
  const passages=leads.flatMap(({outcome})=>{
    if(!sharedRolls || !checked.includes(outcome.action)) return [outcome.quote];
    return outcome.action===checked[0] ? [recordedPassage(sharedRolls,actions[checked[0]].text)] : [];
  });
  return {text:passages.join("\n\n"),
    prompt:{playerId:null,question,suggestions,suggestionChecks:suggestions.map(()=>null),story}};
}
