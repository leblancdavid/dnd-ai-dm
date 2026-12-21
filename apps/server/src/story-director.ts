import type { CampaignPlan, CampaignProgress, Character, ChatMessage, CombatState, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { npcNames, npcPresence } from "./story-presence";
import { characterNarrationName } from "./story-narration";
import { actorMention, causalResult, command, completed, confirmsVerb, directRequest, inspectionKey, interpret, matchesAction as matches, objectiveCommand, surveyRequest, thwarted, witnessedResult, words } from "./story-intent";
import { currentFact, decisionKey, openAction, superseded, unverifiedEnding } from "./story-state";
import { freeEvidence, witnessClue, witnessReply, writtenClue } from "./story-puzzles";
import { gatheredShares, servingQuote, sharedServing } from "./story-operations";
import { groupInspection, helpCommand } from "./moving-items";
import { inspectedGroupResult, preparedBenefits } from "./story-benefits";
import { arrivalDescription, battleWarning, challengeAtVictory, earnedTeamBonus, teamBonus } from "./story-roster";

type View = { areaId?: string | null; location: string; witnesses: string[] };
type Entry = NonNullable<NarrativeMemory["ledger"]>[number];
const same = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));

/** The question is already public. Only its delivery can be predicted;
 * the speaker's answer and any change of attitude still need adjudication. */
export function questionLead(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,intent:string,actor:string) {
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent) ||
      memory?.scenes.some(s=>s.location===view.location && s.danger)) return;
  const question = intent.trim().match(/^(?:I )?ask ([\p{L}’' -]+?) about ([\p{L}’' -]{2,65})[.!]?$/iu);
  if (!question || /\b(?:to|for|that|whether|how|secretly|privately)\b/i.test(question[2])) return;
  const contacts = localContacts(plan,memory,view,intent);
  if (contacts.length!==1 || !contacts[0].names.includes(command(question[1]))) return;
  const contact = contacts[0].name;
  const name = words(question[1]).length===1 ? contact.split(" ")[0] : contact;
  const line = `${actor} asks ${name} about ${question[2]}.`;
  if (line.length>=24 && line.length<=95) return line;
}

// A surface and its markings must identify the very same observation.
// A nearby person's name locates it; it does not authorize a conversation.
export function observationSubject(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,intent:string) {
  const subject=inspectionKey(intent)?.subject;
  const area=plan.length==="one-off" && plan.areas.find(a=>a.id===view.areaId);
  const qualifiedLead=area && visibleObservation(area,intent);
  if(qualifiedLead) return command(qualifiedLead.subjects[0]);
  if (!subject || plan.length!=="one-off") return subject;
  const qualified=subject.match(/^([\p{L} -]+?) on ([\p{L} -]+?)(?: beside ([\p{L} -]+))?$/u);
  if (!qualified || /[?;"“”]|\b(?:and|or|then|while|before|after|without|if|unless)\b/i.test(intent)) return subject;
  const [,item,surface,person]=qualified;
  const options=plan.areas.find(a=>a.id===view.areaId)?.observations?.filter(o=>
    o.subjects.some(s=>[item,surface,subject].includes(command(s))));
  if (options?.length!==1 || options[0].requires || ![item,surface].every(label=>
      options[0].subjects.some(s=>command(s)===label))) return subject;
  if (person) {
    const contacts=localContacts(plan,memory,view,person);
    if (contacts.length!==1 || !contacts[0].names.includes(person)) return subject;
  }
  return item;
}

// A second discovery in one round must be earned before the round began.
// A simultaneous action or another group's knowledge cannot unlock it.
export function witnessedRequirement(memory:NarrativeMemory|undefined,view:View,requires?:string) {
  return !requires || (!!view.witnesses.length && !superseded(memory,requires) &&
    !!memory?.ledger?.some(e=>e.kind==="discovery" && e.areaId===view.areaId && e.quote===requires &&
      view.witnesses.every(id=>e.witnesses.includes(id))));
}

function visibleObservation(area:CampaignPlan["areas"][number],text:string) {
  const request=text.trim().replace(/[.!]$/,"").toLowerCase();
  // A landmark can distinguish two copies of a document. Only collapse
  // labels explicitly attached to the same freely readable observation.
  const document=request.match(/^(?:read|inspect|examine) the ([\p{L} -]+)$/u);
  if(document && !interpret(request).clarify && !/\b(?:and|then|or|if|unless|without)\b/.test(document[1])) {
    const label=request.startsWith("read ") ? document[1].replace(/ aloud$/,"") : document[1];
    // A reader can name the destination printed in the local description.
    // Never infer it from an arbitrary exit or discard a second action.
    const landmark=label.match(/^(.+ beside the path) to (?:the )?([\p{L} -]+)$/u);
    const local=landmark && area.description.toLowerCase().includes(` path to ${landmark[2]}.`);
    const entries=area.observations?.filter(o=>o.subjects.some(s=>s.toLowerCase()===label ||
      local && s.toLowerCase()===landmark[1]));
    const entry=entries?.[0];
    if(entries?.length===1 && entry?.kind==="read" && !entry.requires && !entry.steadyToRead &&
        entry.subjects.some(s=>/\b(?:beside|pointing to|that points to)\b/i.test(s)) &&
        entry.commands?.some(c=>command(c)===`read ${command(entry.subjects[0])}`)) return entry;
  }
  const notice=request.match(/^read the ([\p{L} -]+) (?:at|beside) (the [\p{L} -]+)$/u);
  if(notice && notice[2]===area.movingItems?.destination && !interpret(notice[1]).clarify) {
    const matches=area.observations?.filter(o=>o.kind==="read" && !o.requires && o.steadyToRead &&
      o.subjects[0].toLowerCase()===notice[1] && o.commands?.some(c=>c.toLowerCase()===`read the ${notice[1]}`) &&
      area.movingItems?.arrival.toLowerCase().includes(` ${notice[1]} `));
    if(matches?.length===1) return matches[0];
    return;
  }
  // Require an authored watch command. A static description of a detail
  // alone cannot establish what happens to it.
  const watch=request.match(/^(?:inspect|examine) the ([\p{L} -]+) and watch what happens to the ([\p{L} -]+)$/u);
  if(watch && watch.slice(1).every(s=>!interpret(s).clarify)) {
    const canonical=request.replace(/^examine /,"inspect ");
    const matches=area.observations?.filter(o=>o.kind==="inspect" && o.onArrival && !o.requires &&
      o.subjects[0].toLowerCase()===watch[1] &&
      o.commands?.some(c=>c.toLowerCase().replace(/^examine /,"inspect ")===canonical));
    if(matches?.length===1) return matches[0];
    return;
  }
  // Only a visible, unconditional observation supports a hands-off look.
  // A place suffix may identify this room, never a remote discovery.
  const visual=request.match(/^(?:look (?:closely )?at|inspect|examine) the ([\p{L} -]+) without touching it$/u);
  const reading=request.match(/^read the ([\p{L} -]+?) in the ([\p{L} -]+)$/u);
  const place=command(area.name);
  if(visual || reading && (reading[2]===place || reading[2]===area.id && place.endsWith(` ${reading[2]}`))) {
    const subject=(visual ?? reading)![1];
    if(interpret(subject).clarify) return;
    const candidates=area.observations?.filter(o=>o.subjects.some(s=>s.toLowerCase()===subject));
    const [only]=candidates ?? [];
    if(candidates?.length===1 && only.onArrival && !only.requires && only.kind===(visual?"inspect":"read") &&
        only.commands?.some(c=>command(c)===`${only.kind} ${subject}`)) return only;
  }
}

// An authored inspection may explicitly cover visible contents or name
// the adjacent landmark. Only merge labels bound to the same public fact.
export function publicInspection(area:CampaignPlan["areas"][number],text:string) {
  const visible=visibleObservation(area,text);
  if(visible) return visible;
  const request=text.trim().replace(/[.!]$/,"").toLowerCase();
  // A joint survey is read-only. Require independent public access to
  // each object and an exact authored question about the combination.
  const pair=request.match(/^(?:inspect|examine) the ([\p{L} -]+?) and ([\p{L} -]+?) for ([\p{L} -]+?)(?: and a way to clear them)?$/u);
  if(pair && pair.slice(1).every(s=>!interpret(s).clarify && !/\b(?:and|or|then|if|unless|without)\b/.test(s)) &&
      pair.slice(1,3).every(s=>area.observations?.some(o=>o.kind==="inspect" && o.onArrival && !o.requires &&
        o.subjects[0].toLowerCase()===s))) {
    const matches=area.observations?.filter(o=>o.kind==="inspect" && !o.requires &&
      o.subjects[0].toLowerCase()===`${pair[1]} and ${pair[2]}` && o.commands?.some(c=>c.toLowerCase()===request));
    if(matches?.length===1) return matches[0];
  }
  const match=request.match(/^(?:inspect|examine) the ([\p{L} -]+?)(?: and its contents| beside the [\p{L} -]+)?(?: for clues(?: about [\p{L} -]+)?)?$/u);
  if(!match || interpret(match[1]).clarify || interpret(request.replace(" and its contents","")).clarify) return;
  const choices=area.observations?.filter(o=>o.kind==="inspect" && o.onArrival && !o.requires &&
    o.subjects[0].toLowerCase()===match[1] &&
    o.commands?.some(c=>c.toLowerCase()===request || c.toLowerCase()===request.replace(/ for clues$/,"") ||
      c.toLowerCase()===request.replace(/ beside the [\p{L} -]+?(?= for clues about )/u,"") &&
      o.commands?.some(base=>base.toLowerCase()===request.split(" for clues about ")[0])));
  if(choices?.length===1) return choices[0];
}

export function publicAccount(finding:string,names:string[]) {
  return names.some(n=>command(finding).startsWith(n+" ")) && /[“"][^“”"]{8,}[”"]/.test(finding) &&
    !/\b(?:secret|privately|promise|give|accept|agree|hand over)\b/i.test(finding);
}

// Private context only. Keep a conditional account separate from free replies:
// the narrator must compare the actual reading with the authored prerequisite.
export function readingFollowUps(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,
  actions:SkillCheckRound["actions"]) {
  const area=plan.areas.find(a=>a.id===view.areaId);
  if(!area || !view.witnesses.length || !memory || memory.finale || plan.length!=="one-off") return [];
  return area.observations?.flatMap(o=>{
    if(o.kind!=="ask" || !o.requires || superseded(memory,o.finding) || superseded(memory,o.requires)) return [];
    const match=command(o.requires).match(/^([\p{L} -]+) says ([\p{L} -]+)$/u);
    if(!match || !o.subjects.some(s=>command(s)===match[2])) return [];
    const [,source,topic]=match;
    const reading=memory.actions?.find(a=>a.location===area.name && a.status==="resolved" &&
      view.witnesses.every(id=>a.witnesses?.includes(id)) && a.evidence && !superseded(memory,a.evidence) &&
      `${command(a.intent)} `.startsWith(`read ${source} `) &&
      ["read","reads"].some(verb=>` ${command(a.evidence!)} `.includes(` ${verb} ${source} `)) &&
      ` ${command(a.evidence)} `.includes(` ${source.split(" ").at(-1)} says ${topic} `));
    if(!reading) return [];
    const asked=actions.flatMap((a,i)=>{
      const request=directRequest(a.text);
      const question=command(request).match(/^ask (.+?) (?:about|if|whether|where|what|how) (.+)$/);
      if(!question || !view.witnesses.includes(a.playerId) || !` ${question[2]} `.includes(` ${topic} `)) return [];
      const contacts=localContacts(plan,memory,view,request).filter(c=>c.names.includes(question[1]));
      if(contacts.length!==1 || !publicAccount(o.finding,contacts[0].names) ||
        !o.commands?.some(c=>command(c)===`ask ${question[1]} about ${topic}`)) return [];
      return [i];
    });
    return asked.length ? [{actions:asked,requires:o.requires,heard:reading.evidence,account:o.finding}] : [];
  }) ?? [];
}

/** A custom question can use the same public knowledge as a menu reply.
 * This is narrator context only; it grants neither disclosure nor a receipt. */
export function publicAnswers(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,
  actions:SkillCheckRound["actions"]) {
  const area=plan.areas.find(a=>a.id===view.areaId);
  if(!area || !view.witnesses.length || memory?.finale || plan.length!=="one-off") return [];
  return area.observations?.flatMap(o=>{
    const opening=o.publicIntroduction && area.id===plan.openingAreaId &&
      !memory?.actions?.some(a=>a.location!==area.name);
    if(!(opening || o.publicReply) || o.requires || o.kind!=="ask" || superseded(memory,o.finding)) return [];
    const asked=actions.flatMap((a,index)=>{
      if(!view.witnesses.includes(a.playerId)) return [];
      const intent=directRequest(a.text);
      const question=command(intent).match(/^ask (.+?) (?:about|what|why|where|whether|how|when|who) /);
      if(!question) return [];
      const contacts=localContacts(plan,memory,view,intent).filter(c=>c.names.includes(question[1]));
      if(contacts.length!==1) return [];
      const [speaker]=contacts;
      if(plan.npcs[speaker.index].areaId!==area.id || !speaker.names.includes(command(o.subjects[0])) ||
          !publicAccount(o.finding,speaker.names) ||
          memory?.relationships?.some(r=>r.npc===speaker.index && ["broken","grievance","promise","availability"].includes(r.facet))) return [];
      return [index];
    });
    return asked.length ? [{actions:asked,speaker:o.subjects[0],account:o.finding}] : [];
  }) ?? [];
}

// An unmatched inspection label shouldn't discard a roster-correct warning.
// A replacement must be playable here without a roll or a state change.
export function confrontationMenu(plan:CampaignPlan,areaId:string,station:number,size:number,
  memory:NarrativeMemory|undefined,audience:string[],actionId?:string,clock?:Parameters<typeof battleWarning>[5]) {
  return battleWarning(plan,areaId,station,size,text=>!!audience.length &&
    !!preparedObservation(plan,areaId,memory,text,"Hero",actionId,audience),clock);
}

/** Prepared first observations and witnessed recalls. Changes and danger need adjudication. */
export function preparedObservation(plan: CampaignPlan, areaId: string | null, memory: NarrativeMemory | undefined,
  intent: string, actor: string, actionId?: string, audience: string[] = []) {
  intent=directRequest(intent);
  if (/[?;"“”]|[.!]\s*\S/.test(intent)) return;
  const lift = command(intent).match(/^(?:carefully )?lift ((?:\p{L}+ ){0,2}(\p{L}+))(?: (?:and |to )(?:inspect|look|check) (behind|under|beneath|underneath)(?: it)?)?$/u);
  const survey=surveyRequest(intent);
  const site = plan.areas.find(a => a.id === areaId);
  const area = site && {...site,description:arrivalDescription(plan,site)};
  const explicit=area && publicInspection(area,intent);
  if(explicit?.subjects[0].includes(" and ") && explicit.subjects[0].split(" and ").some(s=>
      memory?.world?.some(f=>command(f.subject)===command(s)) || memory?.custody?.some(c=>command(c.item)===command(s)))) return;
  // A thing and a detail on it may be one authored inspection. Require
  // both exact subject aliases on the same observation, including the
  // referent of "its". Never drop a second operation or a condition.
  const pair=intent.match(/^(?:inspect|examine) the ([\p{L} -]+) and the ([\p{L} -]+) at its ([\p{L}-]+)[.!]?$/iu);
  const detail=pair && pair.slice(1).every(s=>!interpret(s).clarify) &&
    area?.observations?.filter(o=>o.kind==="inspect" && !o.requires &&
      o.commands?.some(c=>command(c)===command(intent)) &&
      [pair[1],`${pair[2]} at the ${pair[3]} of the ${pair[1]}`].every(label=>
        o.subjects.some(s=>command(s)===command(label))));
  if (!lift && !survey && !explicit && interpret(intent).clarify && (!detail || detail.length!==1)) return;
  const subject = command(intent).match(/^(?:inspect|examine|study|look at|check|read|recall|remember|revisit|test|collect|take|ask) (.+)$/)?.[1] ??
    (explicit && command(explicit.subjects[0]));
  const recallResult=plan.length==="one-off" && /^(?:inspect|examine|check|look at) result$/.test(command(intent));
  if (!area || memory?.scenes.some(s => s.location === area.name && s.danger) ||
      memory?.actions?.some(a => a.actionId !== actionId && a.location === area.name && openAction(a) &&
        (!recallResult || a.status!=="deferred" || a.conflict || a.check)) ||
      !recallResult && memory?.developments?.some(d => plan.preparation?.developments?.[d.index]?.areaId === areaId && !d.shown)) return;
  // Legacy geography can contain a complete, explicit reveal. Only the
  // matching operation can disclose it; leave reading or taking it for later.
  if (lift) {
    const hidden = area.geography?.concealed?.match(/^((?:A|An) [\p{L} -]+ lies (behind|under|beneath) the ([\p{L} -]+)), found by lifting it\.$/u);
    const relation=(s:string)=>s==="behind" ? s : "under";
    const targets=area.observations?.filter(o=>o.subjects.some(s=>command(s)===lift[1]));
    if (!hidden || targets?.length!==1 || targets[0].requires || !targets[0].subjects.some(s=>command(s)===command(hidden[3])) ||
        lift[3] && relation(lift[3])!==relation(hidden[2]) ||
        plan.preparation?.puzzles.some(p=>p.areaId===areaId) ||
        plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matches(intent,c.commands ?? []))) ||
        memory?.world?.some(f=>words(f.subject).includes(lift[2])) ||
        memory?.custody?.some(c=>words(c.item).some(w=>words(hidden[1]).includes(w)))) return;
    const finding = hidden[1]+".";
    const text = `${actor} lifts the ${lift[1]}${lift[3] ? ` and inspects ${hidden[2]} it` : ""}. ${finding}`;
    if (text.length>400 || superseded(memory,finding) || unverifiedEnding(text)) return;
    const item = hidden[1].split(" lies ")[0].replace(/^An? /,"");
    return {text,prompt:{playerId:null,question:`What do you want to learn from the ${item}?`,
      suggestions:[`Examine the ${item}`,`Inspect the ${lift[1]}`],suggestionChecks:[null,null],
      story:{fact:finding,outcomes:[{action:0,status:"resolved" as const,quote:text}]}}};
  }
  const verb = interpret(intent).verb;
  const shared = (e: { witnesses: string[] }) => audience.length && audience.every(id => e.witnesses.includes(id));
  // The post-solve suggestion refers to the just-witnessed result, not a
  // fresh investigation or another operation of the mechanism.
  if (recallResult) {
    const scene=memory?.scenes.find(shared);
    const last=scene?.location===area.name && scene.recent.at(-1);
    const matches=memory?.mechanisms?.flatMap(m=>{
      const puzzle=plan.preparation?.puzzles[m.index];
      if (!m.outcome || !m.progress || !m.witnesses || !shared({witnesses:m.witnesses}) ||
          !last || puzzle?.areaId!==areaId || superseded(memory,m.progress)) return [];
      if (m.outcome==="bypassed")
        return m.cost && m.cost===m.progress && last.includes(m.cost) ? [m.cost] : [];
      const effect=puzzle.mechanics?.proof?.result;
      const result=effect && m.progress.endsWith(effect) ? effect : m.progress;
      return last.includes(result) ? [result] : [];
    });
    if (matches?.length!==1) return;
    const result=matches[0];
    const text=`${actor} examines the result and confirms what changed. ${result}`;
    if (text.length>400 || unverifiedEnding(text)) return;
    return {text,prompt:{playerId:null,question:`How do you use that result at ${area.name}, or where do you go next?`,
      suggestions:["Discuss the next step","Look around"],suggestionChecks:[null,null],
      story:{outcomes:[{action:0,status:"resolved" as const,quote:text}]}}};
  }
  const known = memory?.ledger?.filter(e => e.areaId === areaId && e.kind === "discovery" && shared(e) && !superseded(memory, e.quote)) ?? [];
  // A broad survey can point out a visible landmark. Never search a container,
  // read a document or reveal a concealed feature on the player's behalf.
  if (survey && audience.length &&
      !plan.preparation?.puzzles.some(p=>p.areaId===areaId) && !memory?.finale &&
      !memory?.ledger?.some(e=>e.areaId===areaId && ["branch","combat"].includes(e.kind))) {
    const visible=` ${command(area.description)} `;
    const options=area.observations?.flatMap(o=>{
      if (o.requires || o.kind && !["inspect","read"].includes(o.kind)) return [];
      const label=o.subjects.map(command).filter(s=>s && visible.includes(` ${s} `) &&
        !memory?.world?.some(f=>words(s).some(w=>words(f.subject).includes(w))) &&
        !memory?.custody?.some(c=>words(s).some(w=>words(c.item).includes(w)))).sort((a,b)=>b.length-a.length)[0];
      return label ? [{label,kind:o.kind ?? "inspect"}] : [];
    }) ?? [];
    const option=options.find(o=>!memory?.actions?.some(a=>a.location===area.name && a.witnesses && shared({witnesses:a.witnesses}) &&
      a.evidence && command(a.evidence).includes(o.label))) ?? options[0];
    if (option && !superseded(memory,area.description) && !unverifiedEnding(area.description) &&
        !/\b(?:hidden|concealed|secret|missing|absent|no|not|once|formerly|removed|destroyed)\b/i.test(area.description)) {
      const {label,kind}=option;
      const text=`${actor} examines the ${command(intent).match(/\b(room|area)$/)?.[1] ?? "surroundings"} and spots the ${label}. ${area.description}`;
      const suggestion=`${kind==="read" ? "Read" : "Inspect"} the ${label}`;
      if (text.length<=400 && suggestion.length<=160 && !memory?.actions?.some(a=>a.evidence===text))
        return {text,prompt:{playerId:null,question:`Do you take a closer look at the ${label} or move on?`,
          suggestions:[suggestion,"Discuss the next step"],suggestionChecks:[null,null],
          story:{outcomes:[{action:0,status:"resolved" as const,quote:text}]}}};
    }
  }
  if (!subject) return;
  const recall = ["recall","remember","revisit"].includes(verb);
  const recognition=verb==="ask" && command(intent).match(/^ask ([\p{L} ’'-]+?) (?:whether|if) (?:she|he|they) recogni[sz]es? ([\p{L} ’'-]+)$/u);
  const subjectHere=observationSubject(plan,memory,{areaId,location:area.name,witnesses:audience},intent);
  const help=verb==="ask" && command(intent).match(/^ask ([\p{L} -]+?) what (?:urgent |immediate )?(?:trouble|problem|issue) ([\p{L}-]+) needs help with$/u);
  const choices = area.observations?.filter(o => {
    const kind = o.kind ?? "inspect";
    if (recall) return ["inspect","read","ask"].includes(kind) && known.some(e => e.quote === o.finding) &&
      o.subjects.some(alias => command(alias) === subject);
    if (kind === "inspect" || kind === "read") return (/^(inspect|examine|study|look|check)$/.test(verb) || kind === verb) &&
      (o===explicit || detail && detail.includes(o) || o.subjects.some(alias => command(alias) === (subjectHere ?? subject)) || matches(intent,o.commands ?? []));
    if (kind==="ask" && help && o.publicIntroduction && !o.requires && memory?.openingCommunity &&
        shared(memory.openingCommunity) && command(memory.openingCommunity.name)===help[2] &&
        command(o.subjects[0])===help[1] && o.commands?.some(c=>command(c)===`ask ${help[1]} what needs attention`)) return true;
    if (kind==="ask" && recognition && o.requires && command(o.subjects[0])===recognition[1] &&
        !/\b(?:and|or|then|instead|without)\b/.test(recognition[2])) {
      const [topic,landmark,...extra]=recognition[2].split(/ (?:on|at|in|from) /);
      const proof=` ${command(o.requires)} `;
      return proof.includes(` ${topic} `) && o.subjects.slice(1).some(s=>` ${topic}`.endsWith(` ${command(s)}`)) &&
        !extra.length && (!landmark || proof.includes(` ${landmark} `));
    }
    return (verb === kind || kind === "collect" && verb === "take") && o.commands?.some(c => command(c) === command(intent));
  }) ?? [];
  if (choices.length !== 1) return;
  const { finding, question, suggestions, subjects, kind = "inspect", requires,publicIntroduction,publicReply } = choices[0];
  const contact = kind==="ask" && !recall ? localContacts(plan,memory,{areaId,location:area.name,witnesses:audience},intent) : [];
  const speaker = contact.length===1 ? contact[0] : undefined;
  if (kind==="ask" && !recall && (!speaker || !speaker.names.includes(command(subjects[0])) ||
      !speaker.names.some(n=>command(finding).startsWith(n+" ")) ||
      memory?.relationships?.some(r=>r.npc===speaker.index && ["broken","grievance","promise","availability"].includes(r.facet)))) return;
  if ((publicIntroduction || publicReply) && !recall && (kind!=="ask" || publicIntroduction && areaId!==plan.openingAreaId || !audience.length ||
      publicReply && (requires || plan.length!=="one-off" || !speaker || plan.npcs[speaker.index]?.areaId!==areaId) ||
      !/^ask [\p{L} ’'-]+ (?:about|what|why|where|whether|how) /u.test(command(intent)) ||
      !speaker || !publicAccount(finding,speaker.names) ||
      memory?.finale || memory?.callbacks.some(c=>c.npc===speaker?.index) ||
      publicIntroduction && memory?.actions?.some(a=>a.actionId!==actionId && a.location!==area.name) ||
      plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matches(intent,c.commands ?? []))))) return;
  const prerequisite = memory?.world?.find(f => f.quote === requires && shared(f));
  const heard=requires && !superseded(memory,requires) && known.some(e=>e.quote===requires ||
    kind==="ask" && e.quote.split(/(?<=[.!?])\s+/).includes(requires));
  if ((requires && !prerequisite && !heard) ||
      (kind === "collect" && (!prerequisite || !subjects.some(s => command(s) === subject) ||
        !subjects.some(s => ` ${command(prerequisite.subject)} `.includes(` ${command(s)} `)) ||
        !/\b(?:available|offered|free to take)\b/i.test(prerequisite.quote) || thwarted(prerequisite.quote))) ||
      (kind === "ask" && !requires && !publicIntroduction && !publicReply) ||
      plan.preparation?.puzzles.some(p => p.areaId === areaId && p.mechanics?.moves?.some(m => command(m.action) === command(intent))) ||
      plan.preparation?.branches?.some(b => matches(intent,b.commands) || matches(intent,b.dispatch?.commands ?? [])) ||
      plan.mainStory.climax?.routes?.some(r => r.objective && objectiveCommand(intent,r.objective))) return;
  // Rechecking a public, stable finding is not a fresh discovery or a new
  // chance to roll. Prefer a visible, unexamined lead over the old question.
  if (plan.length==="one-off" && !recall && ["inspect","read"].includes(kind) &&
      known.some(e=>e.quote===finding) && !memory?.finale &&
      !memory?.ledger?.some(e=>e.areaId===areaId && ["branch","combat"].includes(e.kind)) &&
      !plan.preparation?.puzzles.some(p=>p.areaId===areaId) &&
      !plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matches(intent,[c.trigger,...c.commands ?? []]))) &&
      !memory?.world?.some(f=>f!==prerequisite && subjects.some(s=>words(f.subject).some(w=>words(s).includes(w)))) &&
      !memory?.custody?.some(c=>subjects.some(s=>words(c.item).some(w=>words(s).includes(w)))) &&
      !unverifiedEnding(finding)) {
    const visible=` ${command(area.description)} `;
    const lead=area.observations?.flatMap(o=>{
      if (o.requires || !["inspect","read"].includes(o.kind ?? "inspect") || superseded(memory,o.finding) ||
          known.some(e=>e.quote===o.finding)) return [];
      const name=o.subjects.find(s=>visible.includes(` ${command(s)} `) &&
        !memory?.world?.some(f=>words(f.subject).some(w=>words(s).includes(w))) &&
        !memory?.custody?.some(c=>words(c.item).some(w=>words(s).includes(w))));
      return name ? [`${o.kind==="read" ? "Read" : "Inspect"} the ${name}`] : [];
    }).find(s=>s.length<=160 && !plan.mainStory.milestones.some(m=>
      m.skillChallenges?.some(c=>matches(s,[c.trigger,...c.commands ?? []]))));
    const text=`${actor} ${kind==="read" ? "reads" : "examines"} the ${subject} again. ${finding}`;
    if (text.length<=400) return {text,prompt:{playerId:null,
      question:lead ? `The ${subject} tells you nothing new. Do you ${lead[0].toLowerCase()+lead.slice(1)} or move on?` :
        `What do you do with what you learned from the ${subject}?`,
      suggestions:lead ? [lead,"Discuss the next step"] : ["Discuss the next step"],suggestionChecks:lead ? [null,null] : [null],
      story:{outcomes:[{action:0,status:"resolved" as const,quote:text}]}}};
  }
  const unchanged=!recall && ((!requires && (kind==="read" || kind==="inspect" || kind==="ask" && publicIntroduction)) ||
    (requires && heard && (kind==="inspect" || kind==="ask"))) && choices[0].readableAfter;
  if (!decisionKey(question) || unverifiedEnding([finding,question,...suggestions].join(" ")) || superseded(memory, finding) ||
      memory?.ledger?.some(e => e.areaId === areaId && ((!recall && e.quote === finding) ||
        e.kind === "branch" && !(unchanged && unchanged.includes(e.subject)) || e.kind === "combat")) ||
      memory?.world?.some(f => {
        if(f===prerequisite) return false;
        // A helper named in a rescue result can still give an unchanged
        // introduction. Require the exact public outcome in both records.
        if(publicIntroduction && unchanged && unchanged.includes(f.subject) && !f.witnesses.length &&
            !subjects.some(s=>command(f.subject).includes(command(s))) &&
            memory.ledger?.some(e=>e.kind==="branch" && e.areaId===areaId && e.subject===f.subject &&
              e.quote===f.quote && !e.witnesses.length) &&
            plan.preparation?.branches?.some(b=>b.areaId===areaId && b.subject===f.subject &&
              b.npc===speaker?.index && [b.success,b.failure].includes(f.quote))) return false;
        return subjects.some(alias=>command(`${f.subject} ${f.quote}`).includes(command(alias)));
      })) return;
  const action = recall ? "recalls the" : { inspect: "examines the", collect: "takes the", test: "tests the",
    read:verb==="read" ? "reads the" : "examines the", ask: "asks" }[kind];
  const label=explicit || detail || subjectHere && subjectHere!==subject ? intent.trim().replace(/^(?:I )?(?:read|inspect|examine|study|look (?:closely )?at|check) (?:the )?/i,"").replace(/[.!]$/,"") :
    kind==="read" ? subjects.find(s=>command(s)===subject && /\bthe\b/i.test(s))?.replace(/^the /i,"") ?? subject : subject;
  const lead = speaker ? `${actor} asks ${intent.trim().replace(/^(?:I )?ask /i,"").replace(/[.!]$/,"")}.` :
    `${actor} ${action} ${explicit ? label.replace(/ and watch what happens to /i," and watches what happens to ") : label}.`;
  const text = `${lead} ${finding}`;
  if (text.length > 400) return;
  // Keep explicit re-inspections available, but stop prompting the whole
  // table to rediscover a lead every listener has already heard.
  const spent=new Set(area.observations?.flatMap(o=>known.some(e=>e.quote===o.finding)
    ? o.commands?.map(command) ?? [] : []));
  const fresh=suggestions.filter(s=>!spent.has(command(s)));
  const options=fresh.length ? fresh : suggestions;
  return { text, prompt: { playerId: null, question:options.length===suggestions.length ? question : `What do you do next at ${area.name}?`,
    suggestions:options, suggestionChecks: options.map(() => null),
    story: { fact: finding, ...(speaker && {callback:{npc:speaker.index,quote:finding}}),
      ...(kind === "collect" && prerequisite && { world: [{ subject: prerequisite.subject, quote: lead }] }),
      outcomes: [{ action: 0, status: "resolved" as const, quote: text }] } } };
}

export function record(memory: NarrativeMemory, view: View, kind: Entry["kind"], subject: string, quote: string) {
  const item = { subject: subject.slice(0, 80), quote: quote.slice(0, 400).trim(), kind,
    witnesses: view.witnesses, areaId: view.areaId ?? undefined };
  if (!item.quote || memory.ledger?.some(e => e.kind === kind && e.subject === item.subject &&
    e.quote === item.quote && same(e.witnesses, view.witnesses))) return;
  memory.ledger = [item, ...memory.ledger ?? []];
}

/** Mixed turns still need the earned answer even when a teammate's roll
 * prevents local narration. Never use another submission as evidence. */
export function witnessedReplies(plan:CampaignPlan,areaId:string,memory:NarrativeMemory,
  actions:(SkillCheckRound["actions"][number] & {characterId:string})[],party:Character[],audience:string[]) {
  const snapshot={...memory,actions:memory.actions?.filter(r=>!actions.some(a=>a.actionId===r.actionId &&
    a.playerId===r.playerId && r.status==="pending" && !r.check && !r.conflict && !r.evidence))};
  return actions.flatMap((a,index)=>{
    if (a.plannedCheck || !audience.includes(a.playerId)) return [];
    const ask=/^ask\b/i.test(a.text);
    const document=!ask && actions.length>1 && plan.areas.find(area=>area.id===areaId)?.observations?.find(o=>
      o.kind==="read" && !o.requires && o.readableAfter?.length &&
      o.subjects.some(s=>command(s)===command(a.text).replace(/^(?:read|examine|inspect|look at) /,"")));
    if(!ask && !document) return [];
    const hero=party.find(h=>h.playerId===a.playerId && h.id===a.characterId && h.hp>0);
    if (!hero) return [];
    const reply=preparedObservation(plan,areaId,snapshot,a.text,characterNarrationName(hero,party),undefined,audience);
    const story=reply?.prompt.story;
    if(document && story && "fact" in story && story.fact===document.finding)
      return [{index,answer:document.finding}];
    return story && "callback" in story && story.callback ? [{index,answer:story.callback.quote}] : [];
  });
}

/** Resolve simultaneous, independent observations against the same snapshot.
 * Neither hero can unlock a prerequisite for the other in this pass. */
export function pairedObservations(plan:CampaignPlan,areaId:string,memory:NarrativeMemory,
  actions:SkillCheckRound["actions"],names:string[],audience:string[]) {
  const area=plan.areas.find(a=>a.id===areaId);
  const source=area && actions.length===2 && publicInspection(area,actions[0].text);
  const same=area && source && source===publicInspection(area,actions[1].text);
  if (actions.length!==2 || new Set(actions.map(a=>a.playerId)).size!==2 ||
      plan.preparation?.puzzles.some(p=>p.areaId===areaId) || memory.finale ||
      actions.some((a,i)=>!a.actionId || !names[i] || a.plannedCheck || !audience.includes(a.playerId) ||
        !same && !inspectionKey(a.text) ||
        plan.mainStory.milestones.some(m=>m.skillChallenges?.some(c=>matches(a.text,[c.trigger,...c.commands ?? []]))))) return;
  const snapshot={...memory,actions:memory.actions?.filter(r=>!actions.some(a=>a.actionId===r.actionId &&
    a.playerId===r.playerId && r.status==="pending" && !r.check && !r.conflict && !r.evidence))};
  const [first,second]=actions.map((a,i)=>preparedObservation(plan,areaId,snapshot,a.text,names[i],undefined,audience));
  if (!first || !second || !("fact" in first.prompt.story) || !("fact" in second.prompt.story)) return;
  if (first.prompt.story.fact===second.prompt.story.fact) {
    const fact=first.prompt.story.fact;
    const [a,b]=actions.map(action=>inspectionKey(action.text)!);
    if (!fact || !first.text.endsWith(fact) || !second.text.endsWith(fact) || names[0]===names[1] ||
        !same && (a.kind!==b.kind || a.subject!==b.subject)) return;
    const aloud=same && source.kind==="read" && actions.every(a=>/^read /i.test(a.text)) &&
      actions.some(a=>/ aloud[.!]?$/i.test(a.text));
    const lead=aloud ? `read the ${source.subjects[0]} aloud. ${fact}` :
      same && actions.some(a=>/\band its contents\b/i.test(a.text)) ?
      `examine the ${source.subjects[0]} and its contents. ${fact}` :
      first.text.slice(names[0].length+1).replace(/^(examines|reads) /,(_,v:string)=>v.slice(0,-1)+" ")
        .replace(/^([^.!?]+) and watches what happens to /,"$1 and watch what happens to ");
    const quote=`${names[0]} and ${names[1]} ${lead}`;
    if (quote.length>400) return;
    return {text:quote,prompt:{...first.prompt,story:{fact,outcomes:[0,1].map(action=>({
      action,together:[0,1],status:"resolved" as const,quote}))}}};
  }
  const outcomes=[first,second].map((v,action)=>({action,status:"resolved" as const,quote:v.text}));
  return {text:outcomes.map(o=>o.quote).join("\n\n"),prompt:{...second.prompt,story:{outcomes}}};
}

/** The final act's investigation and its required battle may be in different areas. */
export function climaxArea(plan: CampaignPlan) {
  const climax = plan.mainStory.climax;
  return (climax?.requiredBattle && plan.encounters[climax.encounterIndex]?.areaId)
    ?? plan.mainStory.milestones.at(-1)?.areaId;
}

/** Identify a threat at the moment it is reported, not by assuming that
 * every danger at the battle site disappears when combat ends. */
export function oppositionAt(plan:CampaignPlan|undefined|null, area:string|null|undefined, danger?:string) {
  const climax = plan?.mainStory.climax;
  // Two movements of the same armed opponent are one obstruction. Keep
  // separate hazards and additional actors out of this normalization.
  const obstruction=danger?.match(/^(\p{Lu}\p{L}+) steps across the (?:approach|path|way) and holds (?:his|her|their) (?:[\p{L}-]+ )?(?:staff|sword|spear|axe|shield) in the way[.!]$/u);
  if (obstruction) danger=`${obstruction[1]} blocks the way.`;
  if (!danger || !plan || plan.length!=="one-off" || !climax?.requiredBattle || climaxArea(plan)!==area ||
      /\b(?:and|also|while|beside|which|hazard|danger|jammed|disconnected|barred|obstructed|fire|smoke|trap|flood|falling|collapse|unstable|poison|gas|locked|broken|damaged|missing|needs?|must)\b/i.test(danger)) return;
  // Legacy paragraph citations may include a completed preparation before
  // the opponent's action. A second threat must never be retired with them.
  const lines=danger.split(/(?<=[.!?])\s+/);
  if (lines.length===2 && /^\p{Lu}[\p{L}’'-]+ (?:readies|prepares) [\p{L} -]+, leaving (?:its|the) [\p{L} -]+ (?:closed|idle|untouched)(?:; [\p{L} -]+ is set to [\p{L} -]+, but none [\p{L} -]+ yet)?\.$/u.test(lines[0]))
    danger=lines[1];
  danger=danger.replace(/^(?:Behind|Beyond|Across) the [\p{L} -]+, /iu,"");
  if (/[;]|[.!?]\s*\S|\bwater\b/i.test(danger)) return;
  const enemy = command(danger).match(/^(?:armed )?([\p{L} ]+?) (?:is |are )?(?:bars? way|blocks?|blocking|threatens?|threatening|guards?|guarding|attacks?|attacking|charges?|approaches?|advances?|steps? forward|stands? in way|drags?|dragging|refuses?|demands?|holds?|grips?|wields?|raises?|won t let|will attack)\b/u)?.[1];
  const encounter = plan.encounters[climax.encounterIndex];
  const identities=[...encounter?.monsterKeys ?? [],...climax.requiredBattle.identities ?? []].map(command);
  const described=command(climax.requiredBattle.opposition).match(/^(\w+) (?:guards?|blocks?|bars?|will|refuses?|stands?|attacks?|threatens?)\b/)?.[1];
  const shortName=enemy && command(climax.requiredBattle.opposition).startsWith(`${enemy} and `) &&
    climax.requiredBattle.identities?.filter(name=>command(name).endsWith(` ${enemy}`) ||
      obstruction && name.startsWith(`${obstruction[1]} `) && /^\p{Lu}\p{L}+ \p{Lu}[\p{L}’-]+$/u.test(name)).length===1;
  if (enemy && (identities.includes(enemy) || enemy===described || shortName))
    return climax.encounterIndex;
}

export function retireOpposition(plan:CampaignPlan, memory:NarrativeMemory, view:View) {
  const index = plan.mainStory.climax?.encounterIndex;
  if (index===undefined || view.areaId!==climaxArea(plan)) return;
  for (const scene of memory.scenes) {
    if (scene.location!==view.location || scene.opposition!==index || !same(scene.witnesses,view.witnesses)) continue;
    delete scene.danger;
    delete scene.opposition;
  }
}

/** Only a prepared bypass can link a pending effect to a later objective.
 * Preserve the original evidence and point to the actual fulfilling action. */
export function linkEffects(plan:CampaignPlan,memory:NarrativeMemory,round:SkillCheckRound|undefined,update?:StoryUpdate) {
  const puzzle = update?.puzzle;
  if (round && puzzle?.kind === "bypassed" && puzzle.moves?.length === 1) {
    const move = plan.preparation?.puzzles[puzzle.index]?.mechanics?.moves?.[puzzle.moves[0]];
    const pending = update?.outcomes?.filter(o => o.status === "pending-effect" && o.quote.includes(puzzle.quote));
    const id = pending?.length === 1 && round.actions[pending[0].action]?.actionId;
    const entry = memory.actions?.find(a => a.actionId === id && a.status === "pending-effect");
    if (entry && move?.effect === "bypass" && move.pendingCommand) entry.pendingCommand = move.pendingCommand;
  }
  const proof = memory.finale?.proof;
  if (!proof || !round?.actions.some(a => a.actionId === proof.actionId)) return;
  const pending=memory.actions?.filter(a=>a.status==="pending-effect" && a.pendingCommand && a.playerId===proof.playerId &&
    (!proof.areaId || a.location===plan.areas.find(area=>area.id===proof.areaId)?.name) &&
    !a.conflict && matches(proof.intent,[a.pendingCommand]) &&
    (!a.witnesses || !!proof.witnesses && same(a.witnesses,proof.witnesses)));
  if (pending?.length===1) {
    const a=pending[0];
    a.fulfilledBy = proof.actionId;
    a.status = "resolved";
  }
}

/** Only exact player commands with confirmed outcomes or explicit host directions can set a terminal condition. */
export function achieved(plan: CampaignPlan | null, view: View, round: SkillCheckRound | undefined,
  outcomes: StoryUpdate["outcomes"], host: string | undefined, battleReady: boolean, actors?: string[],revision?:number) {
  if (!plan || !battleReady || view.areaId !== climaxArea(plan)) return;
  const choices = plan.mainStory.climax?.routes?.flatMap(({ objective }, route) => {
    if (!objective) return [];
    const sources = round && outcomes?.filter(o => round.actions[o.action] &&
      completed(round, o.action, o.status) && (!actors || !!actors[o.action]) &&
      causalResult(round.actions[o.action].text, o.quote, objective,actors?.[o.action]));
    const source = sources?.length === 1 ? sources[0] : undefined;
    if (!source && !(host && objectiveCommand(host, objective))) return [];
    const action = source && round?.actions[source.action];
    const actor = source && actors?.[source.action];
    const proof = action?.actionId && source && actor && revision !== undefined ?
      {actionId:action.actionId,playerId:action.playerId,actor,revision,intent:action.text,quote:source.quote,
        areaId:view.areaId ?? undefined,witnesses:[...view.witnesses]} : undefined;
    if (proof && !proof.witnesses.includes(proof.playerId)) return [];
    return [{ route, condition: objective.condition, ...(proof && {proof}) }];
  });
  if (choices?.length === 1) return choices[0];
}

export function branchEffects(plan: CampaignPlan, memory: NarrativeMemory, view: View,
  round?: SkillCheckRound, outcomes?: StoryUpdate["outcomes"], clock?: { minute: number; departed: boolean },actors?:string[]) {
  for (const branch of plan.preparation?.branches ?? []) {
    if (memory.ledger?.some(e => e.kind === "branch" && e.subject === branch.subject)) continue;
    const prior = memory.commitments?.find(c => c.subject === branch.subject);
    const local = view.areaId === branch.areaId;
    const arrival = clock && prior?.phase === "dispatched" && view.areaId === branch.affects;
    if (!local && !arrival && !branch.requestAreas?.includes(view.areaId ?? "")) continue;
    const attempts=round && local && outcomes?.some(o=>o.status==="failure") &&
      outcomes.some(o=>o.status==="success") && preparedBenefits(plan,branch.areaId,round.actions,round.results);
    const winner=attempts && attempts.find(e=>"sharedAttempt" in e && e.success);
    const outcome = round && outcomes?.find(o => {
      const action = round.actions[o.action];
      if(winner && (action?.playerId!==winner.playerId || o.status!=="success" || !o.quote.includes(winner.consequence))) return false;
      const group=action && local && view.areaId===plan.openingAreaId &&
        groupInspection(plan.areas.find(a=>a.id===view.areaId),action.text);
      if(group && actors?.[o.action] && matches(group.task,branch.commands) && ["success","failure"].includes(o.status) &&
          round.results.some(r=>r.playerId===action.playerId && r.success===(o.status==="success") &&
            o.quote===inspectedGroupResult(plan,branch.areaId,action,r,actors[o.action]))) return true;
      const text = action?.text;
      // A destination in an exact request for help can look like an
      // exclusion ("toward the mill"). Require the witnessed attempt too.
      if(text && local && branch.immediateHelp && !branch.dispatch && /^ask /i.test(text.trim()) &&
          branch.commands.some(c=>c.toLowerCase()===helpCommand(plan.areas.find(a=>a.id===branch.areaId)?.movingItems,text)) &&
          witnessedResult(o.quote,branch.negotiation)) return true;
      return !!text && ((local || /^(ask|persuade|negotiate|bargain|offer)/.test(command(text))) && matches(text, branch.commands) ||
        (prior?.phase === "accepted" && view.witnesses.every(id => prior.witnesses.includes(id)) && matches(text, branch.dispatch?.commands ?? [])));
    });
    const submitted = outcome && round?.actions[outcome.action]?.text;
    const inspection = submitted && view.areaId===plan.openingAreaId ?
      groupInspection(plan.areas.find(a=>a.id===view.areaId),submitted) : undefined;
    const intent = inspection?.motion ? `Catch ${inspection.target}` : inspection?.task ?? submitted;
    const negotiation = intent && /^(ask|persuade|negotiate|bargain|offer)/.test(command(intent));
    if (outcome && round && intent && branch.dispatch && completed(round,outcome.action,outcome.status) && !thwarted(outcome.quote)) {
      const phase = negotiation && !prior && /\b(?:agrees?|accepts?|promises?|i['’]ll|i will)\b/i.test(outcome.quote)
        && !witnessedResult(outcome.quote, branch.negotiation) ? "accepted"
        : prior?.phase === "accepted" && matches(intent, branch.dispatch.commands) && witnessedResult(outcome.quote, branch.dispatch.result) ? "dispatched" : undefined;
      if (phase) {
        memory.commitments = [{ subject: branch.subject, phase, quote: outcome.quote, witnesses: view.witnesses,
          playerId: prior?.playerId ?? round.actions[outcome.action].playerId }, ...memory.commitments?.filter(c => c !== prior) ?? []];
        continue;
      }
    }
    const result = arrival ? "negotiation" : clock ? !local || prior?.phase === "dispatched" ? undefined
      : clock.minute >= branch.minutes ? "delay" : clock.departed ? "detour" : undefined
      : outcome && round && intent ? outcome.status === "failure" || (outcome.status === "denied" && thwarted(outcome.quote)) ? "failure"
        : !completed(round, outcome.action, outcome.status) || thwarted(outcome.quote) ? undefined
        : negotiation ? witnessedResult(outcome.quote, branch.negotiation) ? "negotiation" : undefined
        : confirmsVerb(intent, outcome.quote) ? "success" : undefined : undefined;
    if (!result) continue;
    const effect = branch[result];
    if (prior) prior.phase = result === "success" || result === "negotiation" ? "fulfilled" : "failed";
    (memory.branchResults ??= []).push({ subject: branch.subject, outcome: result });
    record(memory, { ...view, areaId: branch.affects, witnesses: [] }, "branch", branch.subject, effect);
    currentFact(memory, branch.subject, effect.slice(0, 400).trim(), []);
    if (branch.npc !== undefined) memory.relationships = [{ npc: branch.npc, facet: "objective", witnesses: [],
      quote: effect.slice(0, 400).trim() }, ...memory.relationships ?? []];
  }
}

export function applyFollowUps(plan: CampaignPlan, memory: NarrativeMemory, areaId: string | null) {
  for (const branch of plan.preparation?.branches ?? []) {
    const prior = memory.branchResults?.find(b => b.subject === branch.subject);
    if (!prior) continue;
    for (const link of branch.followUps ?? []) {
      if (link.areaId !== areaId || link.outcome !== prior.outcome ||
          (link.condition && link.condition !== memory.finale?.condition) ||
          memory.ledger?.some(e => e.kind === "branch" && e.subject === link.subject)) continue;
      record(memory, { areaId, location: areaId, witnesses: [] }, "branch", link.subject, link.change);
      currentFact(memory, link.subject, link.change, []);
    }
  }
}

export function direct(memory: NarrativeMemory, view: View, update: StoryUpdate, arrived: boolean, before?: NarrativeMemory) {
  const prior = memory.pace?.find(e => same(e.witnesses, view.witnesses));
  const trail = prior?.trail ?? [];
  const moved = !!view.areaId && trail[0] !== view.areaId;
  const visible = (e:{witnesses:string[]}) => view.witnesses.every(id => e.witnesses.includes(id));
  const event = update.puzzle;
  const known=(quote:string)=>before?.ledger?.some(e=>visible(e) && command(e.quote)===command(quote));
  const gained = arrived && !trail.includes(view.areaId ?? "") || event && (["progress","solved","bypassed"].includes(event.kind) ||
    event.kind === "clue" && !before?.puzzles.some(p => p.index === event.index && visible(p) && p.clues.includes(event.quote))) ||
    update.callback && !before?.callbacks.some(c => visible(c) && c.npc === update.callback!.npc && command(c.quote)===command(update.callback!.quote)) ||
    update.fact && !known(update.fact) && !before?.scenes.some(s => visible(s) && s.facts.includes(update.fact!)) ||
    update.npcs?.some(n=>!before?.relationships?.some(r=>visible(r) && r.npc===n.npc && r.hero===n.hero &&
      r.facet===n.facet && command(r.quote)===command(n.quote))) ||
    update.deduction && !known(update.deduction) ||
    update.world?.some(f => !before?.world?.some(w => visible(w) && w.subject === f.subject && w.quote === f.quote)) ||
    update.complete?.length || update.outcomes?.some(o => o.status === "success" && !known(o.quote));
  const quietTurns = gained ? 0 : Math.min(20,(prior?.quietTurns ?? 0) + Number(moved || !!update.outcomes?.length));
  const beat = update.danger === null || update.puzzle?.kind === "solved" ? "release"
    : update.danger ? "pressure" : update.outcomes?.some(o => o.status === "failure") ? "complication"
    : update.fact || update.knowledge?.length ? "discovery" : arrived ? "arrival" : update.npcs?.length ? "reflection" : "curiosity";
  memory.pace = [{ beat, witnesses: view.witnesses, streak: prior?.beat === beat ? prior.streak + 1 : 1,
    quietTurns, trail:moved ? [view.areaId!,...trail].slice(0,5) : trail },
    ...(memory.pace ?? []).filter(e => e !== prior)].slice(0, 24);
  for (const note of update.npcs ?? []) record(memory, view, "obligation", `${note.npc}: ${note.facet}`, note.quote);
  for (const fact of update.world ?? []) record(memory, view, "choice", fact.subject, fact.quote);
  if (update.fact) record(memory, view, "discovery", view.location, update.fact);
  if (update.deduction) record(memory, view, "deduction", view.location, update.deduction);
  for (const o of update.outcomes ?? []) if (o.status === "success" || o.status === "failure" ||
    o.status === "resolved" && /\b(?:helps?|rescues?|saves?|repairs?|comforts?|delivers?|warns?|tends?)\b/i.test(o.quote))
    record(memory, view, "personal", o.status, o.quote);
}

/** A blocked errand does not remove its recipient. A recorded move, even
 * one witnessed by another group, supersedes the prepared starting area. */
export function localContacts(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,submission:string) {
  return plan.npcs.flatMap((npc,index) => {
    const {areaId,moved,available,witnessedBy}=npcPresence(plan,memory,index);
    if (!view.areaId || areaId !== view.areaId || !available || !witnessedBy(view.witnesses) ||
        memory?.world?.some(f => actorMention(f.subject,npc.name) && /\b(location|availability)\b/i.test(f.subject)) ||
        memory?.developments?.some(d => {
          const event = plan.preparation?.developments?.[d.index];
          if (event?.npc !== index) return false;
          // A later witnessed journey supersedes the earlier scene's staging.
          if (d.shown && moved && moved.areaId===view.areaId && moved.quote===`${npc.name.split(" ")[0]} travels with the party to ${view.location}.`) return false;
          if (d.shown && event.trigger==="departure" && moved?.quote===event.change && moved.areaId===view.areaId) return false;
          // A spoken warning alone doesn't move the witness. A second
          // action or an ambiguous report still needs adjudication.
          const warning = event.change.match(/^([\p{L}'’-]+) warns ([\p{L}'’-]+) that [^.!?;,]+[.!]$/u);
          return !warning || event.areaId !== view.areaId || warning[1] !== npc.name.split(" ")[0] ||
            /\b(?:and|then|before|after|leaves?|departs?|goes|walks?|dies|flees|disappears?)\b/i.test(event.change);
        }) ||
        /\b(hidden|missing|absent|concealed|disguised|opposing|dead)\b/i.test(npc.role)) return [];
    const names = npcNames(plan,index);
    if (!names.some(name => name && actorMention(submission,name))) return [];
    return [{index,name:npc.name,names}];
  });
}

/** A request for ordinary hospitality can be answered jointly. Require a
 * direct request heard by this audience, not a private preference or rumor. */
export function requestedServing(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,
  gift:NonNullable<ReturnType<typeof sharedServing>>,party:Character[],actorIds:(string|undefined)[]) {
  const actors=actorIds.map(id=>party.find(h=>id && h.playerId===id && view.witnesses.includes(id) &&
    h.hp>0 && !h.supplies?.contactMadness));
  const names=actors.flatMap(h=>h ? [characterNarrationName(h,party)] : []);
  const contacts=localContacts(plan,memory,view,gift.recipient);
  if (names.length!==2 || new Set(names.map(command)).size!==2 || contacts.length!==1 ||
      !contacts[0].names.includes(gift.holder) || party.some(h=>command(h.name).split(" ")[0]===gift.holder) ||
      memory?.custody?.some(c=>c.item.split(" ").some(w=>gift.item.split(" ").includes(w) && w!=="of"))) return;
  const npc=contacts[0].index;
  if(gift.shares) return gatheredShares(memory,gift.item,view.location,view.witnesses,actorIds,names)
    ? servingQuote(gift,names) : undefined;
  const substance=gift.item.split(" ").at(-1)!;
  const request=new RegExp(`^(?:${substance},? please|please (?:bring|give) me ${gift.serving})[.!?]`,"iu");
  const heard=memory?.relationships?.some(r=>r.npc===npc && r.facet==="disclosed" &&
    view.witnesses.every(id=>r.witnesses.includes(id)) && !superseded(memory,r.quote) &&
    [...r.quote.matchAll(/[“"]([^“”"]+)[”"]/g)].some(m=>request.test(m[1])));
  if (heard) return servingQuote(gift,names);
}

// Bind a spoken reading to its actual source and entire proposition. Keep
// negations, numbers and ordering intact, including inside direct quotes.
function spokenReading(fact:string,line:string) {
  const source=fact.match(/^The ([\p{L} -]+) says (.+[.!])$/u);
  const reading=line.replace(/[*_`]/g,"").match(/^[\p{L}’'-]+(?: [\p{L}’'-]+)? reads the ([\p{L} -]+?)(?: (?:on|beside|near|at) the [\p{L} -]+)?: (?:“([^”]+)”|"([^"]+)"|([^“”"]+))$/u);
  if (!source || !reading || ![source[1],`brass ${source[1]}`,`stone ${source[1]}`].includes(reading[1])) return false;
  const claim=(s:string)=>s.toLowerCase().replace(/^only the /,"only ");
  return claim(reading[2] ?? reading[3] ?? reading[4])===claim(source[2]);
}

/** Only replay whole prepared facts already recorded for this audience.
 * A rumor, an overlapping noun or another group's notes aren't a citation. */
export function heardPuzzleFacts(plan:CampaignPlan,index:number,memory:NarrativeMemory|undefined,view:View,
  history:Pick<ChatMessage,"role"|"privateTo"|"narration">[]) {
  const puzzle = plan.preparation?.puzzles[index];
  if (!puzzle || !memory || !view.witnesses.length || puzzle.areaId !== view.areaId ||
      memory.mechanisms?.some(m => m.index === index && m.outcome)) return [];
  const visible = (entry:{witnesses:string[]}) => view.witnesses.every(id => entry.witnesses.includes(id));
  const local = memory.puzzles.filter(p => p.index === index && visible(p));
  if (local.some(p => p.outcome)) return [];
  const readings=history.flatMap(m=>m.role==="assistant" && !m.privateTo && m.narration ?
    [m.narration.join(" ").split(/(?<=[.!?][”"]?)\s+/)] : []);
  const spoken = new Set(readings.flat());
  const prepared = new Set(freeEvidence(puzzle));
  // A reading can join two complete written citations with a semicolon.
  // Verify the entire reading in both records before restoring punctuation.
  const [first,second]=[...prepared];
  const pair=prepared.size===2 && /^The .+ says .+\.$/.test(first) && /^The .+ says .+\.$/.test(second)
    ? `${first.slice(0,-1)}; the ${second.slice(4)}` : undefined;
  // A survey of several stations can cite two sources inline. Accept only
  // the two complete propositions in order, with a separate instruction
  // clause. Never turn the rest of the survey into additional evidence.
  const inline=pair && `${first.slice(4,-1)}, ${second.slice(4,-1)}, `;
  const order=plan.oneOffRoute?.flatMap(b=>b.kind==="puzzle" && plan.preparation?.puzzles[b.index]?.areaId===view.areaId ? [b.index] : []);
  const recorded = new Set(local.flatMap(p=>p.clues.flatMap(line=>{
    if (superseded(memory,line)) return [];
    const facts = line.split(/(?<=[.!?][”"]?)\s+/);
    // Shared readings alternate an attribution and the exact public fact.
    // Require the complete sequence in a single witnessed message.
    if (facts.length===4 && [0,2].every(i=>{
      const source=facts[i+1].match(/^The ([\p{L} -]+) says /u)?.[1];
      return source && prepared.has(facts[i+1]) && /^[\p{L} ,’'-]+ reads? the /u.test(facts[i]) &&
        facts[i].endsWith(` the ${source}.`);
    }) && readings.some(lines=>lines.some((_,i)=>facts.every((f,j)=>lines[i+j]===f))))
      return [facts[1],facts[3]];
    const survey=inline && facts.length===1 && spoken.has(line) &&
      line.match(/^At the (first|second|third|fourth)(?: station)?, (.+)$/u);
    const sources=survey && survey[2].replace(/(^|, )(?:a|an|the) (?=[\p{L} -]+ says )/gu,"$1");
    if (inline && survey && sources && order?.[["first","second","third","fourth"].indexOf(survey[1])]===index &&
        sources.startsWith(inline) && /^and (?:the )?(?:instructions|directions) (?:say|explain|describe) /u.test(sources.slice(inline.length)) &&
        !/\b(?:false|wrong|incorrect|forged|untrue|lie|lies|unreliable|misleading)\b/i.test(line)) {
      spoken.add(first);
      spoken.add(second);
      return [first,second];
    }
    const reading=facts[0].replace(/[*_`]/g,"");
    if (readings.some(lines=>lines.some(s=>s.replace(/[*_`]/g,"")===reading))) {
      const fact=[...prepared].find(f=>spokenReading(f,reading));
      if (fact) {
        spoken.add(fact);
        return [fact];
      }
    }
    // The reader may describe the pages after quoting both sources. Match
    // the entire saved passage in one public message, including that suffix.
    const start=/^[\p{L} '-]+ reads the [^?!;“.]+\.$/u.test(facts[0]) ? 1 : 0;
    const joined=facts[start];
    const suffix=facts.slice(start+1).join(" ");
    const citation=(s:string)=>s.replace(/\b(serve|serves) the /g,"$1 ");
    if (pair && joined && citation(joined)===citation(pair) && !superseded(memory,pair) &&
        !/[?!;“”"]|\b(?:but|except|if|unless|not|false|wrong|mistaken|incorrect|lie|lies|forged|untrue|correction|instead|perhaps|might|unreliable)\b/i.test(suffix) &&
        readings.some(lines=>lines.some((s,i)=>s===facts[0] && facts.every((f,j)=>lines[i+j]===f)))) {
      spoken.add(first);
      spoken.add(second);
      return [first,second];
    }
    return facts.every(f=>prepared.has(f)) ? facts : [];
  })));
  return [...prepared].filter(fact => {
    const reply = witnessReply(fact);
    if (superseded(memory,fact) || superseded(memory,reply)) return false;
    const speaker = command(fact).match(/^(.+?) (?:independently )?recalls /)?.[1];
    if (!speaker) return spoken.has(fact) && recorded.has(fact);
    const candidates = plan.npcs.filter(n => command(n.name) === speaker || command(n.name).split(" ")[0] === speaker);
    if (candidates.length !== 1) return false;
    return memory.callbacks.some(c => {
      if (c.npc === undefined || !visible(c) || !spoken.has(c.quote) || c.quote !== fact && c.quote !== reply) return false;
      return plan.npcs[c.npc] === candidates[0];
    });
  });
}

/** A return visit should resume the deduction rather than reset the device
 * or imply that its current setting has already been committed. */
export function puzzleReturn(plan:CampaignPlan,memory:NarrativeMemory|undefined,view:View,settled:Set<number>,
  history:Pick<ChatMessage,"role"|"privateTo"|"narration">[]) {
  const open = plan.preparation?.puzzles.flatMap((p,i) => p.areaId === view.areaId && !settled.has(i) ? [i] : []);
  if (open?.length !== 1 || !memory || memory.scenes.some(s => s.location === view.location && s.danger)) return;
  const index = open[0];
  const physical = memory.mechanisms?.find(m=>m.index===index);
  if (physical?.locked && view.witnesses.length && view.witnesses.every(id=>physical.witnesses?.includes(id))) {
    const puzzle = plan.preparation!.puzzles[index];
    const backup = puzzle.mechanics?.moves?.find(m=>m.at===(physical.completedSteps ?? 0) && m.effect==="bypass");
    if (backup) return {reminder:`${puzzle.title} is still locked. ${physical.progress}`,
      question:`The backup is “${backup.action}”. The cost: ${puzzle.mechanics!.bypassCost} Do you accept it or step away?`};
  }
  const facts = heardPuzzleFacts(plan,index,memory,view,history);
  if (facts.length < 2 || memory.mechanisms?.some(m => m.index === index &&
      !view.witnesses.every(id => m.witnesses?.includes(id)))) return;
  const puzzle = plan.preparation!.puzzles[index];
  const reminder = `You have ${facts.length === 2 ? "two" : "several"} clues to compare. ${facts.join(" ")}`;
  if (reminder.length > 400 || unverifiedEnding(reminder)) return;
  const choice=puzzle.setup.match(/^Choose (?:an? )?([\p{L} -]{1,40}) with the selector\b/iu)?.[1];
  return {reminder,question:choice && !interpret(choice).clarify ?
    `Which ${choice} do you select, or do you check the controls first?` :
    `How do you want to test those clues at ${puzzle.title}?`};
}

/** Point to a source, never reveal its answer. Reconstruct the audience's
 * evidence from witnessed passages, including discoveries made elsewhere. */
export function puzzleLead(plan:CampaignPlan, index:number, memory:NarrativeMemory|undefined,
  view:View, current = "") {
  const puzzle = plan.preparation?.puzzles[index];
  if (!puzzle || puzzle.areaId !== view.areaId || !view.witnesses.length || !freeEvidence(puzzle).length ||
      memory?.mechanisms?.some(m => m.index === index && m.outcome)) return;
  const visible = (entry:{witnesses?:string[]}) => view.witnesses.every(id => entry.witnesses?.includes(id));
  const heard = [current,...memory?.puzzles.filter(p => p.index === index && visible(p)).flatMap(p => p.clues) ?? [],
    ...memory?.callbacks.filter(visible).map(c => c.quote) ?? [],
    ...memory?.actions?.filter(a => visible(a) && ["success","resolved","partial"].includes(a.status)).map(a => a.evidence ?? "") ?? []]
    .filter(line => line && !superseded(memory,line));
  // A narrator may cite "the entry says ..." rather than repeat the full
  // source description. Match the complete proposition, not overlapping nouns.
  const known = (fact:string) => {
    if (memory?.puzzles.some(p=>p.index===index && visible(p) && p.clues.some(line=>
        !superseded(memory,line) && spokenReading(fact,line.split(/(?<=[.!?][”"]?)\s+/)[0])))) return true;
    const claim = command(fact).split(/\b(?:says|recalls) (?:that )?/).at(-1)!;
    return heard.some(line => {
      const passage = ` ${command(line)} `;
      if (passage.includes(` ${command(fact)} `) || passage.includes(` ${command(witnessReply(fact))} `) ||
          words(claim).length >= 5 && passage.includes(` says ${claim} `)) return true;
      // An inventory is known when the same source lists all its categories
      // and explicitly leaves their positions unassigned.
      const inventory = fact.match(/^The ledger says .+ serve the (.+) channels, one each, but does not assign/i);
      return !!inventory && /\bledger (?:lists|assigns|names|(?:among workshop papers )?three sockets serve)\b.*\bdoes not (?:assign|say which socket)\b/.test(passage) &&
        words(inventory[1]).filter(w => w !== "and").every(w => passage.includes(` ${w} `));
    });
  };
  const notice = puzzle.hints?.notice ?? "";
  for (const target of puzzle.writtenSources ?? []) {
    const suggestion=`Read the ${target}`;
    const clue=writtenClue(puzzle,suggestion,"Reader");
    if (clue && suggestion.length<=160 && !known(clue.finding) && !superseded(memory,clue.finding) &&
        !memory?.world?.some(f=>words(target).some(w=>words(f.subject).includes(w))))
      return {lead:`You can read the ${target} here.`,suggestion};
  }
  for (const fact of freeEvidence(puzzle)) {
    const target = fact.match(/^The (plaque|inscription|journal|register|sign|notice|letter|logbook) says /i)?.[1].toLowerCase();
    if (!target || known(fact) || superseded(memory,fact) || memory?.world?.some(f => words(f.subject).includes(target))) continue;
    const suggestion = `Read the ${target}`;
    if (writtenClue(puzzle,suggestion,"Reader")?.finding === fact)
      return {lead:`You can read the ${target} here.`,suggestion};
  }
  const ledger = writtenClue(puzzle,"Read the ledger","Reader");
  const note = writtenClue(puzzle,"Read the note","Reader");
  const desk = writtenClue(puzzle,"Examine the desk","Reader");
  if (!memory?.world?.some(f => /\b(?:ledger|record|desk|drawer|note)\b/i.test(f.subject))) {
    if (ledger && !known(ledger.finding) && !superseded(memory,ledger.finding) && /\bledger\b/i.test(notice))
      return {lead:"The ledger is here to consult.",suggestion:"Read the ledger"};
    if (ledger && known(ledger.finding) && note && !known(note.finding) && !superseded(memory,note.finding) &&
        /\bnote under the ledger\b/i.test(note.finding))
      return {lead:"A note peeks out from under the ledger.",suggestion:"Read the note"};
    if (desk && !known(desk.finding) && !superseded(memory,desk.finding) && /\bdesk\b/i.test(notice))
      return {lead:"The desk might hold a record of the arrangement.",suggestion:"Examine the desk"};
  }
  const subject = puzzle.setup.match(/\b(?:three|four|five|six|several|two) (?:[\p{L}-]+ ){0,2}?([\p{L}-]{3,}s)\b/iu)?.[1].toLowerCase() ??
    puzzle.setup.match(/\b(?:stations|channels|dials|bells|markers|switches|valves|gates|lanterns|symbols|tiles|locks)\b/i)?.[0].toLowerCase();
  if (!subject) return;
  for (const npc of plan.npcs) {
    const place = plan.areas.find(a => a.id === npc.areaId);
    if (!place) continue;
    const here = place.id === view.areaId;
    if (!here && !memory?.scenes.some(s => s.location === place.name && visible(s))) continue;
    const contact = localContacts(plan,memory,{...view,areaId:place.id,location:place.name},npc.name);
    if (contact.length !== 1) continue;
    const name = npc.name.split(" ")[0];
    if (!actorMention(`${notice} ${puzzle.hints?.compare ?? ""}`,name) && !heard.some(line => actorMention(line,name))) continue;
    const ask = `Ask ${name} about the ${subject}`;
    const fact = witnessClue(puzzle,ask,contact[0].names);
    if (!fact || known(fact) || superseded(memory,fact)) continue;
    if (here) return {lead:`${name} may remember the arrangement of the ${subject}.`,suggestion:ask};
    if (plan.routes.some(r => r.from === place.id && r.to === view.areaId || r.to === place.id && r.from === view.areaId))
      return {lead:`You could ask ${name} at ${place.name} about the ${subject}.`,suggestion:`Return to ${place.name}`,
        arrival:{areaId:place.id,reminder:`You could ask ${name} here about the ${subject}.`}};
  }
}

// An offer isn't a promise, and a promise isn't a receipt for the work.
// Include the whole exchange so the answer survives into the ending.
export function witnessedTerms(memory:NarrativeMemory|undefined,seats:string[]) {
  if (!memory || !seats.length) return;
  const visible=(entry:{witnesses:string[];quote:string})=>
    seats.every(id=>entry.witnesses.includes(id)) && !superseded(memory,entry.quote);
  // NPC notes are often recorded once per hero. Filter BEFORE grouping:
  // two private copies do not constitute a public conversation.
  const testimony=memory.relationships?.flatMap(r=>{
    if (!visible(r)) return [];
    const kind=r.facet==="attitude" && /\b(?:offered|promised|pledged|swore)\s+(?:me|us)\b/i.test(r.quote)
      ? "reported offer" : r.facet;
    if (!["promise","fulfilled","broken","reported offer"].includes(kind)) return [];
    return [{npc:r.npc,kind,quote:r.quote}];
  }) ?? [];
  const accounts=testimony.filter((r,i)=>testimony.findIndex(other=>
    other.npc===r.npc && other.kind===r.kind && other.quote===r.quote)===i);
  const commitments=memory.commitments?.filter(visible).map(({phase,quote})=>({phase,quote})) ?? [];
  const exchanges=memory.actions?.flatMap(a=>{
    if (!a.evidence || !a.witnesses?.includes(a.playerId) || !seats.every(id=>a.witnesses!.includes(id)) ||
        !["resolved","success","partial"].includes(a.status) || superseded(memory,a.evidence) ||
        !/\b(?:promise|pledge|swear|offer|offering|agree|assure|assuring|undertake)\b/i.test(a.intent) ||
        !/\b(?:offers?|promises?|pledges?|swears?|agrees?|assures?|accepts?|gives? (?:his|her|their) word)\b/i.test(a.evidence)) return [];
    if (accounts.some(r=>r.quote===a.evidence) || commitments.some(c=>c.quote===a.evidence)) return [];
    return [{location:a.location,exchange:a.evidence}];
  }) ?? [];
  if (!accounts.length && !commitments.length && !exchanges.length) return;
  return {accounts,commitments,exchanges,
    direction:"Address each public promise in the ending. Say what remains to be done when no matching outcome was witnessed. A reported offer is testimony, not acceptance. Do not reinstate a withdrawn request. Dispatch does not prove arrival. Never infer fulfillment from victory or another promise to the same person."};
}

/** A distant answer remains testimony; its speaker hasn't followed the party. */
export function recalledAnswers(memory:NarrativeMemory|undefined,location:string,seats:string[],request:string) {
  if (!seats.length) return [];
  const terms=(s:string)=>new Set(command(s).split(" ").filter(w=>w.length>3 &&
    !/^(?:what|when|where|whether|about|that|this|they|their|them|from|with|would|could|should|need|help|party|again|tell|speak|there|here|into|have|does|know|more|which)$/.test(w)));
  const topic=terms(request);
  return (memory?.actions ?? []).flatMap(a=>{
    if (!a.evidence || !["resolved","success","denied"].includes(a.status) ||
        !a.witnesses?.includes(a.playerId) || !seats.every(id=>a.witnesses!.includes(id)) ||
        superseded(memory,a.evidence) || !/^(?:ask|talk|speak|tell|negotiate|discuss|offer|persuade)$/.test(interpret(a.intent).verb)) return [];
    const subject=terms(a.intent);
    const matches=[...terms(`${a.intent} ${a.evidence}`)].filter(w=>topic.has(w));
    if (a.location!==location && matches.length<2) return [];
    const score=matches.reduce((n,w)=>n+(subject.has(w) ? 2 : 1),Number(a.location===location));
    return [{score,location:a.location,topic:a.intent.slice(0,100),answer:a.evidence}];
  }).sort((a,b)=>b.score-a.score).filter((a,i,all)=>all.findIndex(b=>a.answer===b.answer)===i)
    .slice(0,3).map(({location,topic,answer})=>({location,topic,answer}));
}

export function directorBrief(plan: CampaignPlan, memory: NarrativeMemory | undefined, view: View, party: Character[], crisis: boolean,
  submissions = "") {
  const shared = (e: { witnesses: string[] }) => !!view.witnesses.length && view.witnesses.every(id => e.witnesses.includes(id));
  const pace = memory?.pace?.find(e => same(e.witnesses, view.witnesses));
  const next = crisis ? "Crisis: immediate choice and consequence." : pace?.beat === "release" ? "Reflection: give someone affected a voice."
    : pace && pace.streak >= 3 ? ["pressure","complication"].includes(pace.beat) ? "Offer respite if safe." :
      "Change mode: surface an earned clue or have a local NPC initiate." : undefined;
  const area = plan.areas.find(a => a.id === view.areaId);
  const cast = party.filter(h => h.hp > 0 && h.playerId && view.witnesses.includes(h.playerId));
  const recent = (memory?.actions ?? []).filter(a => a.witnesses && shared({witnesses:a.witnesses})).slice(0, 40);
  const profiles = cast.map(h => {
    const background = h.profile?.background || h.backstory || "";
    const traits = new Set(words([h.ancestry, h.className, ...(h.skills ?? []), background].join(" ")));
    const hook = plan.preparation?.invitations?.find(i => i.areaId === view.areaId && i.aptitudes.some(a => traits.has(a.toLowerCase())));
    const personal = background.split(/(?<=[.!?])\s+/).filter(s => /\b(wants?|hopes?|fears?|owe|seeks?|family|friend|promise|lost)\b/i.test(s));
    const mine = recent.filter(a => a.playerId === h.playerId);
    const last = recent.findIndex(a => a.playerId === h.playerId && !openAction(a) && a.status !== "blocked");
    const conversations = memory?.relationships?.filter(e => e.hero === h.id && shared(e)).slice(0, 4) ?? [];
    const setbacks = mine.filter(a => ["deferred","interrupted","failure"].includes(a.status)).length;
    const contributions = mine.filter(a => ["success","resolved"].includes(a.status)).length;
    return { h, score: (last === -1 ? 41 : last) + 4 * setbacks - contributions - conversations.length + (hook ? 3 : 0),
      invitation: { hero: h.name, ancestry: h.ancestry, vocation: h.className, strengths: h.expertise?.length ? h.expertise : h.skills,
        background: (personal.join(" ") || background).slice(0, 260) || undefined, hook: hook ?? area?.scene?.choice,
        connections: conversations.map(c => c.npc), setbacks, contributions } };
  }).sort((a,b) => b.score - a.score);
  const localSubjects = new Set(memory?.ledger?.filter(e => e.areaId === view.areaId && (shared(e) || !e.witnesses.length)).map(e => e.subject));
  const relevant = new Set(words(`${view.location} ${area?.description} ${area?.scene?.goal}`).filter(w => w.length > 4));
  const mentioned = new Set(words(submissions).filter(w => w.length > 2 && !/^(the|and|with|from|for|our|that|this)$/.test(w)));
  const ranked = memory?.world?.filter(e => shared(e) || (!e.witnesses.length && localSubjects.has(e.subject))).map(e => ({
    e, score: words(`${e.subject} ${e.quote}`).filter(w => relevant.has(w)).length +
      (words(e.subject).some(w => mentioned.has(w)) ? 10 : 0) +
      (localSubjects.has(e.subject) ? 5 : 0),
  })).sort((a,b) => b.score - a.score).slice(0, 10).map(({ e }) => ({ subject: e.subject, quote: e.quote, known: shared(e) }));
  // Stop checking old quotes once the packet has enough current examples.
  const excerpts = (kind: Entry["kind"], max: number) => {
    const lines: string[] = [];
    for (const e of memory?.ledger ?? []) {
      if (e.kind !== kind || !shared(e) || superseded(memory, e.quote)) continue;
      lines.push(e.quote);
      if (lines.length === max) break;
    }
    return lines;
  };
  return {
    pace: pace && { previous: pace.beat, streak: pace.streak, next },
    offers:memory?.offers?.filter(o=>shared(o) && o.location===view.location && !superseded(memory,o.quote))
      .map(o=>({speaker:plan.npcs[o.npc]?.name,to:cast.find(h=>h.playerId===o.playerId)?.name,item:o.item,promise:o.promise})),
    relationships:memory?.relationships?.filter(r=>shared(r) && !superseded(memory,r.quote) &&
      (crisis || plan.npcs[r.npc]?.areaId===view.areaId || r.areaId===view.areaId ||
        words(plan.npcs[r.npc]?.name ?? "").some(w=>mentioned.has(w))))
      .slice(0,6).map(r=>({person:plan.npcs[r.npc]?.name,hero:cast.find(h=>h.id===r.hero)?.name,facet:r.facet,evidence:r.quote})),
    invitation: profiles[0]?.invitation,
    currentFacts: ranked,
    earnedCallbacks: excerpts("personal",2).filter(line => !memory?.scenes[0]?.recent.some(t => t.includes(line))),
    heroContributions: crisis && plan.length!=="one-off" ? party.filter(h => h.playerId && view.witnesses.includes(h.playerId)).map(h =>
      ({hero:h.name, evidence:recent.find(a => a.playerId === h.playerId &&
      ["resolved","success","failure"].includes(a.status) && a.evidence && !superseded(memory,a.evidence))?.evidence})) : undefined,
    leadsToRevisit: excerpts("discovery", 4).filter(line =>
      !memory?.scenes.some(s => shared(s) && s.location === view.location && s.recent.some(t => t.includes(line)))).slice(0,2),
    deductionsNotTruth: excerpts("deduction", 3),
    consequences: memory?.ledger?.filter(e => e.areaId === view.areaId && ["branch","combat"].includes(e.kind) && !superseded(memory, e.quote) &&
      (shared(e) || !e.witnesses.length)).slice(0, 5).map(e => e.quote),
    epilogue: crisis && memory?.finale ? [...new Set((["personal","obligation","choice","discovery","combat","branch"] as const)
      .flatMap(kind => excerpts(kind, 2)))] : undefined,
    mysteries: plan.preparation?.mysteries?.flatMap(({ leads, ...caseFile }) => {
      const local = leads.filter(l => l.areaId === view.areaId);
      return local.length ? [{ ...caseFile, leads: local }] : [];
    }),
    commitments: memory?.commitments?.filter(shared).slice(0, 6),
    decisions: plan.preparation?.branches?.filter(b => (b.areaId === view.areaId || b.requestAreas?.includes(view.areaId ?? "")) &&
      !memory?.ledger?.some(e => e.kind === "branch" && e.subject === b.subject))
      .map(b => ({ subject: b.subject, commands: b.areaId === view.areaId ? b.commands : b.commands.filter(c => /^ask/i.test(c)),
        dispatch: memory?.commitments?.some(c => c.subject === b.subject && c.phase === "accepted" && shared(c)) ? b.dispatch : undefined,
        negotiatedResult: !b.dispatch && matches(submissions,b.commands) ? b.negotiation : undefined,
        agreement: b.dispatch && matches(submissions,b.commands) ? "Show agreement or refusal. Agreement is a promise, not delivery. Offer dispatch as a separate choice." : undefined })),
  };
}

export function combatChallenge(plan: CampaignPlan, progress: CampaignProgress, state: CombatState, end: string) {
  const index = state.storyClimax ? plan.mainStory.climax?.encounterIndex : state.storyEncounter;
  if (index === undefined) return;
  const bound = plan.encounters[index];
  const challenge = bound && challengeAtVictory(bound);
  if (!challenge) return;
  const heroes = state.combatants.filter(f => f.kind === "pc");
  if (!heroes.length) return;
  // Protect is scored at victory. Its authored failure may describe
  // winning with casualties, which is not evidence of what happened on a loss.
  if (challenge.kind==="protect" && end!=="victory") {
    if (end!=="defeat") return;
    return {areaId:bound!.areaId,subject:challenge.goal,quote:"The party was defeated before it could finish protecting everyone."};
  }
  const standing = heroes.some(h => h.hp > 0 && !h.withdrawn);
  const success = challenge.kind === "escape" ? heroes.every(h => h.withdrawn && h.hp > 0)
    : challenge.kind === "protect" ? heroes.every(h => h.hp > 0) && end === "victory"
    : standing && (state.round > challenge.rounds || end === "victory");
  const bonus=teamBonus(bound,heroes.length);
  const quote=success ? challenge.success : challenge.failure;
  if(bonus && end==="victory") {
    const earned=earnedTeamBonus(state,bonus.byRound);
    return {areaId:bound.areaId,subject:bonus.goal,quote:earned ? bonus.earnedQuote : `${quote} ${bonus.missed}`,earned};
  }
  return { areaId: bound.areaId, subject: challenge.goal, quote };
}
