import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { lifeAtZero, stabilizeHero } from "@dnd/rules-engine";
import { aidRequest, carefulAccess, command, directRequest, helpAndAsk, interpret, matchesAction, rescueCall } from "./story-intent";
import type { StoryUpdate } from "./story-memory";
import { groupInspection } from "./moving-items";
import { discoveryCredit, matchingObservations } from "./story-shared-actions";
import { partyTravelCommand } from "./story-player-choice";

type Challenge = NonNullable<CampaignPlan["mainStory"]["milestones"][number]["skillChallenges"]>[number];

// Older plans filed every check under an act. Resolve a single explicit location
// before falling back to the milestone, never search every room by skill.
export function challengeArea(plan:CampaignPlan, fallback:string, challenge:Challenge) {
  if (challenge.areaId) return challenge.areaId;
  if (challenge.requiresFact) return fallback;
  const trigger = ` ${command(challenge.trigger)} `;
  const matches = plan.areas.filter(a => trigger.includes(` ${command(a.name)} `) ||
    trigger.includes(` at ${command(a.id)} `) || trigger.includes(` in ${command(a.id)} `));
  return matches.length > 1 ? undefined : matches[0]?.id ?? fallback;
}

export function accessChallenge(plan:CampaignPlan,area:string,text:string) {
  const request=carefulAccess(text);
  if (!request) return;
  type Access={challenge:Challenge;container:string;source:string;puzzle?:number;failureState:"broken"|"stuck";lookup:string};
  const matches = plan.mainStory.milestones.flatMap(m => m.skillChallenges?.flatMap<Access>(challenge=>{
    if (challengeArea(plan,m.areaId,challenge)!==area) return [];
    if (challenge.access) {
      const {container,source,puzzle,failureState}=challenge.access;
      if (command(container)!==request.container || request.source && command(source)!==request.source ||
          !challenge.commands?.some(c=>command(c)===command(text))) return [];
      return [{challenge,container,source,puzzle,failureState,lookup:`Read the ${source}`}];
    }
    // Legacy saves lack the object relation. Require both outcome guarantees
    // and a uniquely named local target before considering a free clue.
    if (challenge.commands?.length || !/\b(?:gently|carefully)\b/i.test(challenge.trigger)) return [];
    const container=request.container.replace(/^(swollen|stuck) /,"");
    const source=command(challenge.setback).match(/\b(\p{L}+) remains readable\b/u)?.[1];
    if (!source || !` ${command(challenge.success)} `.includes(` ${source} `) ||
        !` ${command(challenge.trigger)} `.includes(` ${container} `)) return [];
    const head=container.split(" ").at(-1)!;
    const qualifier=request.source?.split(" ").slice(0,-1).join(" ");
    if (request.source && request.source!==source && (!request.source.endsWith(` ${source}`) || !qualifier ||
        !plan.preparation?.puzzles.some(p=>p.areaId===area && ` ${command(`${p.title} ${p.setup} ${p.clues}`)} `.includes(` ${qualifier} `)))) return [];
    return [{challenge,container:head,source,puzzle:undefined,failureState:command(challenge.setback).includes(`${head} breaks`) ? "broken" : "stuck",
      lookup:`Read the ${source}`}];
  }) ?? []);
  if (matches.length === 1) return matches[0];
}

// Only cosmetic inspection variants, never a different method or a second
// operation. Preserve color, direction, ownership and the named object.
export function inspectionMethod(text:string) {
  const match=text.match(/,?\s+((?:keeping clear of|staying clear of|without touching) ([\p{L} -]+))[.!]?$/iu);
  if (!match || match[2].length>90 || match[2].split(/\s+and\s+/i).some(s=>interpret(s).clarify ||
      /\b(?:or|but|then|instead|except|touch|open|move|press|pull|take|use|turn|push|give|drop|lift|remove|break|cut|to)\b/i.test(s))) return;
  const action=text.slice(0,match.index);
  if (interpret(action).clarify || /[.!]\s*\S/.test(action)) return;
  return {action,precaution:match[1]};
}

export function inspectionSubject(text:string) {
  return (inspectionMethod(text)?.action ?? directRequest(text)).replace(/\s+towards? (?:its |the )?[\p{L}-]+ and [\p{L}-]+ (?:controls|markings|connections)[.!]?$/iu,"")
    .replace(/\s+from a safe distance[.!]?$/i,"")
    .replace(/\s+from its (dry|safe) side\b/i," from the $1 side");
}

function investigation(text:string) {
  text = inspectionSubject(text);
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return;
  return command(text).match(/^(?:inspect|study|trace|examine|investigate|check) ([\p{L} ]+?)(?: from (?:dry|safe) side)?(?: (?:to find (?:obstruction|what is restricting [\p{L} ]+|cause of [\p{L} ]+)|(?:inspecting )?for (?:obstruction|cause of [\p{L} ]+|signs of damage)))?$/u)?.[1]
    .replace(/ upstream$/,"");
}

export function investigationChallenge(plan:CampaignPlan,area:string,text:string) {
  // A longer description can identify the surface in one command and
  // the full landmark in the check reason. Require both on the same task.
  const search=text.trim().match(/^search the ([\p{L}-]+) (?:under|beneath) the ([\p{L}-]+ [\p{L}-]+)[.!]?$/iu);
  if(search && !interpret(text).clarify) {
    const surface=command(search[1]),landmark=command(search[2]);
    const noun=landmark.split(" ").at(-1);
    const tasks=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>
      c.check.skill==="investigation" && !c.coverAt && challengeArea(plan,m.areaId,c)===area &&
      ["under","beneath"].some(prep=>command(c.check.reason).endsWith(` ${prep} ${landmark}`)) &&
      c.commands?.some(s=>command(s)===`search under ${noun}`) &&
      c.commands.some(s=>["examine","search","inspect"].some(v=>command(s)===`${v} ${surface} under ${noun}`))) ?? []);
    if(tasks.length===1) return tasks[0];
  }
  // A comparison can qualify a single authored command with two surfaces.
  // Require the exact pair in the same local trigger, not two independent
  // keyword hits or an additional operation after "and".
  if (/^compare /i.test(text.trim()) && /^[\p{L} -]+[.!]?$/u.test(text.trim())) {
    const comparison=command(text).match(/^(compare [\p{L} -]+?) on ((?:[\p{L}-]+ )?[\p{L}-]+) and ((?:[\p{L}-]+ )?[\p{L}-]+)$/u);
    if (!comparison || comparison[2]===comparison[3] || interpret(comparison[1]).clarify ||
        interpret(text).condition || interpret(text).excluded) return;
    const [,task,left,right]=comparison;
    // Resolve a qualified part only when local authored descriptions name
    // exactly one owner of that part ("the cart's wheels" -> "cart wheel").
    const surface=(label:string)=>{
      const [owner,part]=label.split(" ");
      if (!part) return owner;
      const site=plan.areas.find(a=>a.id===area);
      if (!site) return;
      const owners=new Set([site.description,site.discovery,...(site.observations?.map(o=>o.finding) ?? [])]
        .flatMap(line=>[...command(line ?? "").matchAll(new RegExp(`(\\p{L}+) s ${part}s?(?= |$)`,"gu"))].map(m=>m[1])));
      return owners.size===1 && owners.has(owner) ? part : undefined;
    };
    const a=surface(left),b=surface(right);
    if (!a || !b || a===b) return;
    const candidates=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>
      c.check.skill==="investigation" && challengeArea(plan,m.areaId,c)===area &&
      c.commands?.some(label=>command(label)===task) && c.trigger.split(/[.!?;,]/).some(line=>
        ` ${command(line)} `.includes(` ${a} and ${b} `) && ` ${command(line)} `.includes(` ${task.slice(8)} `))) ?? []);
    return candidates.length===1 ? candidates[0] : undefined;
  }
  const target = investigation(text);
  if (!target) return;
  const local=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>
    c.check.skill==="investigation" && challengeArea(plan,m.areaId,c)===area) ?? []);
  const candidates=local.filter(c=>c.commands?.some(label=>investigation(label)===target));
  if(candidates.length) return candidates.length===1 ? candidates[0] : undefined;
  // A suggestion may use the complete authored trigger instead of the
  // shorter command. Match the whole action, including its subject.
  const verb=command(text).split(" ")[0];
  const thirdPerson=verb==="study" ? "studies" : `${verb}s`;
  if (/^(?:study|examine|inspect|check|trace|investigate) [\p{L} -]+[.!]?$/iu.test(text.trim()) &&
      !/\b(?:and|or|then|before|after|unless|if)\b/.test(target)) {
    const triggered=local.filter(c=>!c.coverAt && command(c.trigger)===`hero ${thirdPerson} ${target}` &&
      c.commands?.some(label=>command(label).startsWith(`${verb} `)));
    if(triggered.length) return triggered.length===1 ? triggered[0] : undefined;
  }
  // A trace can name both its material and its surface. Require the same
  // marks in the task, trigger and reason before binding the location.
  const marks=target.match(/^(\p{L}+) (marks|prints|tracks) on (\p{L}+)$/u);
  if(marks && /^(?:examine|study|trace|investigate)$/.test(verb) &&
      command(text)===`${verb} ${target}` && /^[\p{L} ]+[.!]?$/u.test(text.trim())) {
    const [,material,kind,surface]=marks;
    const traces=local.filter(c=>!c.coverAt &&
      c.commands?.some(label=>command(label)===`follow ${material} ${kind}`) &&
      command(c.check.reason).endsWith(` ${kind} on ${surface}`) &&
      c.trigger.split(/[.!?;]/).some(line=>{
        const description=command(line);
        return ` ${description} `.includes(` ${material} ${kind} `) &&
          ["cross","cover","mark"].some(v=>description.endsWith(` ${v} ${surface}`));
      }));
    if(traces.length===1) return traces[0];
  }
  // "Inspect the ledger: a torn page ..." can ground a suggestion to
  // examine that page in the ledger. Never infer ownership from proximity.
  const part=target.match(/^(\p{L}+ \p{L}+) in (\p{L}+)$/u);
  const discovery=plan.areas.find(a=>a.id===area)?.discovery;
  if(!part || !discovery || !/^[\p{L} ]+[.!]?$/u.test(text.trim())) return;
  const owners=discovery.split(/[.!?;]/).flatMap(line=>{
    const [label,detail,...rest]=line.split(":");
    const owner=command(label).match(/^(?:inspect|examine|study) (\p{L}+)$/u);
    return owner && detail && !rest.length && command(detail).startsWith(`${part[1]} `) ? [owner[1]] : [];
  });
  if(owners.length!==1 || owners[0]!==part[2]) return;
  const tasks=local.filter(c=>!c.coverAt && c.commands?.some(label=>investigation(label)===part[1]));
  if(tasks.length===1) return tasks[0];
}

// Two inspection verbs can name the two authored ways to investigate
// one event. Require both commands on a single local challenge; a shared
// skill or DC alone never merges separate tasks.
export function compoundInspection(plan:CampaignPlan,area:string,text:string) {
  const parts=text.trim().replace(/[.!]$/,"").split(/ and /i);
  if (parts.length!==2 || parts.some(part=>!/^(?:inspect|examine|study|check|trace) [\p{L} -]+$/iu.test(part) ||
      interpret(part).clarify || !investigation(part))) return;
  if (interpret(parts[0]).verb===interpret(parts[1]).verb) return;
  const tasks=plan.mainStory.milestones.flatMap(m=>m.skillChallenges?.filter(c=>
    c.check.skill==="investigation" && challengeArea(plan,m.areaId,c)===area &&
    parts.every(part=>c.commands?.some(label=>{
      if (command(label)===command(part)) return true;
      const {verb,object}=interpret(part);
      return !!object && ` ${command(c.trigger)} `.includes(` ${object} `) &&
        command(label)===`${verb} ${object.split(" ").at(-1)}`;
    }))) ?? []);
  if (tasks.length===1) return tasks[0];
}

/** Resolve the prepared task before asking for a roll. Never select by skill alone. */
export function authoredCheck(plan:CampaignPlan,area:string,text:string) {
  const choices=plan.mainStory.milestones.flatMap((m,i)=>m.skillChallenges?.filter((c,j)=>
    challengeArea(plan,m.areaId,c)===area && challengeId(plan,area,text,c.check)===`check:${i}:${j}`) ?? []);
  return choices.length===1 ? choices[0] : undefined;
}

// A helper may name the full local object where the command uses its
// short name. Require one object and the actual participant in the trigger.
function assisting(plan:CampaignPlan,area:string,text:string,c:Challenge) {
  const request=directRequest(text);
  if (interpret(request).clarify || !/^[\p{L} -]+[.!]?$/u.test(request)) return false;
  const match=command(request).match(/^help (\p{L}+(?: \p{L}+)?) (steady|brace|lift|hold|secure|repair|settle) ([\p{L} ]+)$/u);
  if (!match || !` ${command(c.trigger)} `.includes(` ${match[1]} `)) return false;
  const [,name,verb,item]=match;
  if (plan.npcs.filter(n=>n.areaId===area && (command(n.name)===name || command(n.name).startsWith(`${name} `))).length!==1) return false;
  // The authored reason can supply a fuller object or verb than the short
  // command. Require that exact task, plus the same target in the trigger.
  const noun=item.split(" ").at(-1)!;
  if (command(c.check.reason).replace(/ safely$/,"")===`${verb} ${item}` &&
      command(c.trigger).split(" ").includes(noun) && c.commands?.some(label=>command(label).split(" ").includes(noun))) return true;
  return !!c.commands?.some(label=>{
    const task=command(label);
    if (task===`${verb} ${item}`) return true;
    if (task!==`${verb} ${noun}`) return false;
    const objects=plan.areas.find(a=>a.id===area)?.geography?.objects.split(/[,;.!]/)
      .map(s=>command(s).replace(/^and /,"")).filter(s=>s.split(" ").includes(noun));
    return objects?.length===1 && objects[0]===item;
  });
}

// A suggestion may repeat the ground named in the authored Survival check.
// Match only the exact task plus that location, never a new destination.
function trailInspection(text:string,c:Challenge) {
  if(c.check.skill!=="survival" || c.coverAt || !/^[\p{L} -]+[.!]?$/u.test(text.trim())) return false;
  const match=command(text).match(/^((?:study|trace|inspect|examine) (?:tracks|prints|footprints|marks|trail)) ((?:in|on) [\p{L}-]+)$/u);
  return !!match && c.commands?.some(label=>command(label)===match[1]) &&
    command(c.check.reason).endsWith(` ${match[2]}`);
}

/** Bind at roll time. A successful roll of the same skill is not authority
 * to grant an unrelated discovery, even on the same object. */
export function challengeId(plan:CampaignPlan, area:string, text:string, check:Challenge["check"]) {
  const group=groupInspection(plan.areas.find(a=>a.id===area),text);
  if(group && area===plan.openingAreaId) text=group.task;
  const access = accessChallenge(plan,area,text);
  const inspection = investigationChallenge(plan,area,text) ?? compoundInspection(plan,area,text);
  const help=helpAndAsk(text);
  const choices = plan.mainStory.milestones.flatMap((m,i) => m.skillChallenges?.flatMap((c,j) => {
    if (challengeArea(plan,m.areaId,c) !== area || c.check.skill !== check.skill || c.check.dc !== check.dc) return [];
    const exact = text.trim() === c.trigger.trim();
    const assisted=help && (!help.helper || ` ${command(c.trigger)} `.includes(` ${help.helper} `)) &&
      c.commands?.some(label=>command(label)===help.task);
    if (!exact && !assisted && c !== access?.challenge && c !== inspection && !trailInspection(text,c) && !assisting(plan,area,text,c) &&
        (interpret(text).clarify || !matchesAction(text,c.commands ?? [c.check.reason]))) return [];
    return [`check:${i}:${j}`];
  }) ?? []);
  return choices.length === 1 ? choices[0] : null;
}

export function preparedBenefits(plan:CampaignPlan, area:string, actions:SkillCheckRound["actions"], rolls:SkillCheckRound["results"]) {
  const effects=rolls.flatMap(roll => {
    const action = actions.find(a => a.playerId === roll.playerId);
    if (!action || roll.success === undefined) return [];
    const id = roll.challengeId === undefined && action.plannedCheck
      ? challengeId(plan,area,action.text,action.plannedCheck) : roll.challengeId;
    if (!id?.startsWith("check:")) return [];
    const [,i,j] = id.split(":");
    const c = plan.mainStory.milestones[Number(i)]?.skillChallenges?.[Number(j)];
    if (!c || roll.skill !== c.check.skill || id !== challengeId(plan,area,action.text,c.check)) return [];
    return [{id,playerId:roll.playerId, consequence:roll.success ? c.success : c.setback,
      areaId:c.coverAt ?? area, cover:!!c.coverAt && roll.success, success:roll.success}];
  });
  // An authored shared attempt has one physical result, even if the
  // individual checks disagree. Bind every check before changing the cost.
  const attempts=actions.filter(a=>rolls.some(r=>r.playerId===a.playerId));
  if(attempts.length>1 && rolls.length===attempts.length && effects.length===attempts.length &&
      effects.every(e=>e.id===effects[0].id) && new Set(effects.map(e=>e.playerId)).size===attempts.length &&
      attempts.every(a=>!a.operation && a.text===attempts[0].text)) {
    const task=authoredCheck(plan,area,attempts[0].text);
    const miss=task?.sharedMiss;
    if(miss && task.commands?.includes(attempts[0].text) && /^(catch|study) the [\p{L} -]+$/iu.test(attempts[0].text) &&
        (attempts.length===actions.length || task.check.skill==="perception" &&
          actions.every(a=>attempts.includes(a) || task.parallelObservations?.includes(a.text) ||
            !a.operation && !a.plannedCheck && plan.routes.some(r=>r.from===area && r.publicArrival &&
              plan.areas.some(to=>to.id===r.to && partyTravelCommand(a.text,to.name)))))) {
      const saved=effects.some(e=>e.success);
      return effects.map(e=>({...e,sharedAttempt:true,consequence:saved && !e.success ? miss : e.consequence}));
    }
  }
  return effects;
}

// Mixed rolls on one physical task need compatible consequences. Accept
// incidental noise, delay or spillage, never damage or a change of custody.
function incidentalSetback(line:string) {
  const [event,offer,...extra]=line.replace(/[.!]$/,"").split(/;\s*/);
  if (extra.length || /\b(?:and|but|breaks|snaps|all|last|only|gone|destroyed|injured|gives|hands|takes)\b/i.test(line)) return false;
  if (offer && !/^[\p{L} ’'-]+ offers [\p{L} ’'-]+$/iu.test(offer)) return false;
  return /^[\p{L} -]+ (?:splashes|spills|scatters|echoes|rings out|clatters|rattles)(?: (?:across|onto|over|on|through|in) [\p{L} -]+)?$/iu.test(event) ||
    /^(?:a few |several )?(?:moments|minutes) (?:pass|are lost)$/i.test(event);
}

// The approach describes where the attempt was made. It neither spends
// equipment nor establishes that the location provides mechanical cover.
export function fasteningTarget(text:string) {
  const match=text.trim().match(/^(?:secure|steady|brace) (the [\p{L} -]+?)[.!]?$/iu);
  if (!match || /\b(?:to|for|by|with|using|at|in|on|against|under|over|and|or|then|unless|before|after|until|not|without|instead|while|if|when)\b/i.test(text)) return;
  const target=match[1].replace(/ from (?:the (?:side|left|right)|(?:behind|beside) the [\p{L}-]+(?: [\p{L}-]+){0,2})$/iu,"");
  if (!/\bfrom\b/i.test(target)) return target;
}

/** Compile a complete check round before narration. This path has no mutable
 * tools: the recorded roll, authored consequence and acting seat travel together. */
export function recordedOutcomes(plan:CampaignPlan,area:string,round:Pick<SkillCheckRound,"actions"|"results">,names:string[]) {
  const effects=preparedBenefits(plan,area,round.actions,round.results);
  const outcomes:NonNullable<StoryUpdate["outcomes"]>=[];
  // A physical check can have no authored consequence. Its failure
  // establishes only that this actor couldn't do the requested work.
  const [action]=round.actions;
  const [roll]=round.results;
  if (round.actions.length===1 && round.results.length===1 && names[0] && action.actionId &&
      roll.playerId===action.playerId && roll.success===false && roll.challengeId===null &&
      roll.skill==="athletics" && (action.plannedCheck?.skill===roll.skill ||
        action.plannedCheck===undefined && action.suggestionIndex===undefined && !action.operation &&
         fasteningTarget(action.text)) &&
      !authoredCheck(plan,area,action.text) && !interpret(action.text).condition &&
      !/\b(?:and|or|then|unless|before|after|until|not|without|instead|while)\b/i.test(action.text)) {
    const attempt=action.text.trim().match(/^(clear|brace|lift|steady|secure|repair|shift|raise|lower) ((?:the |a |an )[\p{L} ’'-]+)[.!]?$/iu);
    if (attempt) {
      const quote=`${names[0]} cannot ${attempt[1].toLowerCase()} ${attempt[2]}.`;
      if (quote.length<=400) {
        outcomes.push({action:0,status:"failure",quote});
        return {outcomes,effects};
      }
    }
  }
  if (!effects.length || effects.length!==round.actions.length || effects.length!==round.results.length) return;
  // Older and generated observation tasks may have no shared-miss text.
  // A unanimous result still has a single, unambiguous consequence.
  const check=action.plannedCheck;
  const observation=(check?.skill==="perception" || check?.skill==="investigation") &&
    /^(?:study|inspect|examine|investigate|search|check) the /i.test(action.text) &&
    round.actions.every(a=>a.suggestionIndex!==undefined) &&
    matchingObservations(round.actions).some(g=>g.length===effects.length) &&
    effects.every(e=>e.id===effects[0].id && e.success===effects[0].success && !e.cover) &&
    new Set(effects.map(e=>e.playerId)).size===effects.length &&
    authoredCheck(plan,area,action.text)?.commands?.includes(action.text);
  if ("sharedAttempt" in effects[0] || observation) {
    const request=round.actions[0].text;
    if (names.length!==effects.length || !names.every(Boolean) || new Set(names).size!==names.length ||
        interpret(request).clarify) return;
    const study=observation || /^study /i.test(request);
    const target=request.slice(request.indexOf(" ")+1).replace(/[.!]$/,"");
    // Keep individual evidence when rolls arrive out of order or disagree.
    for (const success of [false,true]) {
      const group=effects.filter(e=>e.success===success);
      if (!group.length) continue;
      const indices=round.actions.flatMap((a,i)=>group.some(e=>e.playerId===a.playerId) ? [i] : []);
      const actors=indices.map(i=>names[i]);
      const subject=actors.length===1 ? actors[0] : `${actors.slice(0,-1).join(", ")} and ${actors.at(-1)}`;
      const miss=group.length<effects.length ? "cannot get a clear look at" : "cannot make out the finer details of";
      const verb=study ? (success ? actors.length===1 ? "studies" : "study" : miss)
        : (success ? actors.length===1 ? "catches" : "catch" : "cannot catch");
      const credit=study && success ? discoveryCredit(indices,round,names) : "";
      const quote=`${subject} ${verb} ${target}. ${credit}${group[0].consequence}`;
      if(quote.length>400) return;
      for(const action of indices) outcomes.push({action,status:success?"success":"failure",quote,
        ...(indices.length>1 && {together:indices})});
    }
    return {outcomes,effects};
  }
  const sameTask=round.actions.length===2 && effects[0].id===effects[1].id;
  if (sameTask && (effects[0].playerId===effects[1].playerId ||
      round.actions[0].text!==round.actions[1].text || !names[0] || !names[1] || names[0]===names[1])) return;
  const pair=sameTask && effects[0].success===effects[1].success;
  if (sameTask && !pair) {
    // Never reorder attempts to manufacture a successful final state.
    const first=effects.find(e=>e.playerId===round.actions[0].playerId);
    const second=effects.find(e=>e.playerId===round.actions[1].playerId);
    if (!first || first.success || !second?.success) return;
    const text=round.actions[0].text;
    const incidental=incidentalSetback(first.consequence) &&
      /^(?:help [\p{L} ’'-]+ )?(?:steady|brace|hold|settle|secure|lift|repair) /iu.test(text);
    // One observer can miss a blurred detail that the next can still
    // compare. Never treat loss or destruction of the evidence this way.
    const comparison=/^compare /i.test(text) && investigationChallenge(plan,area,text);
    const obscured=comparison && /^(?:a|the) \p{L}+ (?:blurs|obscures) (?:the |part of the )?[\p{L} -]+(?:; [\p{L} ’'-]+ remain(?:s)? available)?[.!]$/iu.test(first.consequence) &&
      !/\b(?:all|every|completely|entirely|both|only|and|but)\b/i.test(first.consequence.split(";")[0]) &&
      /^the [\p{L} -]+ (?:align|match|correspond)\b/iu.test(second.consequence) &&
      !/\b(?:never|not|no|cannot|if|unless|might|could|would|may|fail|only)\b/i.test(second.consequence);
    if (!incidental && !obscured) return;
  }
  for (const [action,submission] of round.actions.entries()) {
    const earned=effects.filter(e=>e.playerId===submission.playerId);
    const task=authoredCheck(plan,area,submission.text);
    const actor=names[action];
    const request=directRequest(submission.text).replace(/^I /i,"");
    if (!actor || earned.length!==1 || !task) return;
    const boundInspection=trailInspection(request,task) || pair && compoundInspection(plan,area,submission.text)===task ||
      interpret(request).verb==="compare" && investigationChallenge(plan,area,submission.text)===task;
    if (!boundInspection && interpret(submission.text).clarify) return;
    if (!boundInspection && !assisting(plan,area,request,task) && (!task.commands?.some(c=>command(c)===command(request)) ||
        !/^(?:catch|steady|brace|hold|sort|organize|search|examine|study|trace|inspect|secure|lift|ease|disarm|check|investigate) [\p{L} -]+[.!]?$/iu.test(request))) return;
    const {success,consequence}=earned[0];
    const [verb,...rest]=request.replace(/[.!]$/,"").split(/\s+/);
    const base=verb.toLowerCase();
    const active=pair ? base : base.endsWith("y") ? base.slice(0,-1)+"ies" : base.endsWith("ch") ? base+"es" : base+"s";
    const quote=`${pair ? names.join(" and ") : actor} ${success ? active : `cannot ${base}`} ${rest.join(" ")}. ${consequence}`;
    if (quote.length>400) return;
    outcomes.push({action,status:success ? "success" : "failure",quote,...(pair && {together:[0,1]})});
  }
  return {outcomes,effects};
}

export function recordedPassage(compiled:NonNullable<ReturnType<typeof recordedOutcomes>>,request:string) {
  // Keep individual evidence for misses and successes in the same passage.
  const jointStudy=compiled.effects.some(e=>"sharedAttempt" in e) && /^study /i.test(request);
  return compiled.outcomes.filter(o=>!o.together || o.together[0]===o.action)
    .map(o=>o.quote).join(jointStudy?" ":"\n\n");
}

export function benefitError(plan:CampaignPlan|null, area:string|null|undefined, round:SkillCheckRound, outcomes:StoryUpdate["outcomes"]) {
  if (!plan || !area || !round.results.length) return;
  for (const benefit of preparedBenefits(plan,area,round.actions,round.results)) {
    const outcome = outcomes?.find(o=>round.actions[o.action]?.playerId===benefit.playerId);
    if (outcome && !outcome.quote.includes(benefit.consequence))
      return `Include the recorded check's full consequence in that hero's paragraph and cite it: ${benefit.consequence}`;
  }
}

export function saveBenefits(plan:CampaignPlan, memory:NarrativeMemory, area:string, round:SkillCheckRound, witnesses:string[],
  outcomes?:StoryUpdate["outcomes"]) {
  for (const benefit of preparedBenefits(plan,area,round.actions,round.results)) {
    if (outcomes && !outcomes.some(o=>round.actions[o.action]?.playerId===benefit.playerId &&
        o.status==="success" && o.quote.includes(benefit.consequence))) continue;
    if (!benefit.success || !witnesses.includes(benefit.playerId)) continue;
    const {id,areaId,consequence,cover} = benefit;
    const prior = memory.benefits?.find(b=>b.id===id);
    if (prior) {
      if (prior.areaId===areaId && prior.consequence===consequence)
        prior.witnesses=[...new Set([...prior.witnesses,...witnesses])];
      continue;
    }
    (memory.benefits ??= []).push({id,areaId,consequence,cover,spent:false,witnesses});
  }
}

export function availableCover(memory:NarrativeMemory | undefined, area:string | null | undefined, witnesses:string[]) {
  return memory?.benefits?.find(b => b.areaId === area && b.cover && !b.spent && witnesses.length &&
    witnesses.every(id => b.witnesses.includes(id)));
}

export function heroStatus(hero:Character) {
  return hero.hp > 0 ? hero.supplies?.contactMadness ? "incapacitated" : "standing" : lifeAtZero(hero)?.status ?? "unconscious";
}

// A generic Medicine roll (diagnosis, poison, etc.) is not first aid.
// Resolve only a direct request naming one other hero in the same scene.
export function firstAidPatient(party:Character[],action:SkillCheckRound["actions"][number] & {characterId:string},audience?:string[]) {
  const present=party.filter(h=>h.playerId && (!audience || audience.includes(h.playerId)));
  const medic=present.find(h=>h.id===action.characterId && h.playerId===action.playerId);
  const name=aidRequest(action.text,medic?.name)?.name;
  if (!name) return;
  const targets=present.filter(h=>h.name.toLowerCase()===name.toLowerCase());
  if (medic && heroStatus(medic)==="standing" && targets.length===1 && targets[0].id!==medic.id) return targets[0];
}

export function validRescueCall(text:string,actor:Character,party:Character[],audience:string[]) {
  const call=rescueCall(text);
  if(!call) return true;
  const named=(name:string)=>party.filter(h=>h.playerId && audience.includes(h.playerId) &&
    h.name.toLowerCase()===name.toLowerCase());
  const helpers=named(call.helper),patients=named(call.patient);
  return helpers.length===1 && helpers[0].id!==actor.id && heroStatus(helpers[0])==="standing" &&
    patients.length===1 && heroStatus(patients[0])==="dying";
}

export function inspectedGroupResult(plan:CampaignPlan,area:string,action:SkillCheckRound["actions"][number],
  roll:SkillCheckRound["results"][number],hero:string) {
  const site=plan.areas.find(a=>a.id===area);
  const group=groupInspection(site,action.text);
  if(!group || !site?.movingItems || area!==plan.openingAreaId || !roll.challengeId) return;
  const [effect]=preparedBenefits(plan,area,[action],[roll]);
  if(!effect || effect.playerId!==action.playerId) return;
  const caught=group.motion ? group.target : `the ${site.movingItems.plural}`;
  const subject=group.motion ? `what is pulling them ${site.movingItems.direction}` : group.target;
  const attempt=effect.success ?
    `${hero} catches ${caught}. ${hero} ${group.verb}s ${subject}. ${group.motion ?? site.movingItems.outside}` :
    `${hero} cannot catch ${group.target} for a closer look.`;
  return `${attempt} ${effect.consequence}`;
}

export function stabilizationTarget(...args:Parameters<typeof firstAidPatient>) {
  const target=firstAidPatient(...args);
  if(target && heroStatus(target)==="dying") return target;
}

export function recordedStabilization(target:Character|undefined,check:{skill:string;dc:number},success:boolean) {
  if (target && check.skill==="medicine" && check.dc===10 && success) return stabilizeHero(target) ?? undefined;
}

/** A public victory can leave an urgent choice for the surviving heroes. */
export function rescueDecision(party:Character[],witnesses:string[]) {
  const present=party.filter(h=>h.playerId && witnesses.includes(h.playerId));
  const dying=present.filter(h=>heroStatus(h)==="dying");
  const responders=present.flatMap(h=>heroStatus(h)==="standing" ? [h.playerId!] : []);
  if (!dying.length || !responders.length) return;
  const targets=dying.filter(h=>present.filter(other=>other.name.toLowerCase()===h.name.toLowerCase()).length===1 &&
    /^[\p{L} ’'-]{1,70}$/u.test(h.name)).slice(0,3);
  const names=dying.map(h=>h.name).join(" and ");
  return {playerId:null,responders,question:`${names} ${dying.length===1 ? "is" : "are"} still dying. Anyone on their feet can try first aid, even after a failed attempt. Who helps before you leave?`,
    suggestions:[...targets.map(h=>`Stabilize ${h.name}`),"Call for help"],
    suggestionChecks:[...targets.map(h=>({skill:"medicine" as const,dc:10,reason:`Stabilize ${h.name}`})),null]};
}
