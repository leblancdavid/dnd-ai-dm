import type { SkillCheckRound } from "@dnd/shared";

export const keyOf = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export const words = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export const command = (value: string) => words(value).filter(w => !/^(i|we|the|a|an|please)$/.test(w)).join(" ");

/** Direct treatment only. A request for someone else's help, diagnosis,
 * or a conditional plan never identifies a patient for a mechanical roll. */
export function aidRequest(text:string,actor?:string) {
  let line=text.trim();
  // A third-person declaration can only describe the submitting character.
  if(actor && line.slice(0,actor.length+1).toLowerCase()===`${actor.toLowerCase()} `) {
    const declaration=line.slice(actor.length+1).match(/^(administer|give|provide|complete|stabili[sz]e|make|roll)s (.+)$/i);
    if(!declaration) return;
    line=`${declaration[1]} ${declaration[2]}`;
  }
  const request=line.replace(/^(?:I )?(?:try (?:again )?to )?/i,"").replace(/[.!]$/,"")
    .replace(/^(?:immediately|quickly) /i,"").replace(/ (?:now|quickly|immediately|right away|at once|again)$/i,"");
  if(/[?;,"“”!.]|\b(?:if|unless|before|after|without|or|instead|then|not)\b/i.test(request)) return;
  const choice=request.match(/^stabili[sz]e ([\p{L} ’'-]+?) and choose (the [\p{L} ’'-]+)$/iu);
  if(choice && !/\band\b/i.test(choice[1]+choice[2])) return {name:choice[1],choice:choice[2]};
  const name=request.match(/^stabili[sz]e ([\p{L} ’'-]+?)(?: (?:with|using|and (?:administer|give|apply|provide)) (?:immediate |urgent )?first[ -]aid)?$/iu)?.[1] ??
    request.match(/^(?:give|administer|apply|provide|complete|try|use) (?:the )?(?:immediate )?first[ -]aid (?:to|for|on) (?:stabili[sz]e )?([\p{L} ’'-]+)$/iu)?.[1] ??
    request.match(/^(?:make|roll) (?:the |a )?first[ -]aid check for ([\p{L} ’'-]+)$/iu)?.[1] ??
    request.match(/^give ([\p{L} ’'-]+?) (?:immediate )?first aid(?: to stabili[sz]e (?:him|her|them|(?:his|her|their) breathing))?$/iu)?.[1] ??
    request.match(/^tend to ([\p{L} ’'-]+) and stabili[sz]e (?:him|her|them)$/iu)?.[1] ??
    request.match(/^apply (?:firm )?pressure to ([\p{L} ’'-]+)['’]s (?:bleeding )?wounds?$/iu)?.[1];
  if(name && !/\b(?:and|with|to|while|using|kit|supplies)\b/i.test(name)) return {name};
}

/** A survey is observation only. Never turn a search for something specific
 * or an instruction to move around into a completed inspection. */
export function surveyRequest(text:string) {
  return !/[?;"“”]|[.!]\s*\S/.test(text) &&
    /^(?:look around(?: (?:here|room|area))?|(?:inspect|examine|study|check|survey|scan) (?:our |my )?(?:surroundings|area|room))$/.test(command(text));
}

/** Conservative parser for local rulings. Keep the original submission for dialogue and ambiguous actions. */
export function interpret(text: string, actor?: string) {
  const value = text.trim().replace(/[’]/g, "'");
  // "The near gate" names a particular gate. "Near the gate" does not
  // authorize touching it. Retain the adjective in the target for matching.
  const qualifiers=value.replace(/\bthe\s+near(?=\s+\p{L})/giu,"the nearby");
  const excluded = qualifiers.match(/\b(?:not|never|don't|won't|cannot|can't|avoid|except|without|rather than|instead of|away from|past|beyond|short of|near|around|towards?)\b.*/i)?.[0];
  // An exact repetition count remains part of the command key. Only
  // disambiguate a terminal count on a physical control, never a time clause.
  const conditionalText=/^(?:ring|pull|press|turn|activate) (?:[\p{L}-]+ ){0,4}(?:bell|gong|rope|cord|button|lever|dial|switch) once[.!]?$/iu.test(value)
    ? value.replace(/ once[.!]?$/i,"") : value;
  const condition = conditionalText.match(/\b(?:if|unless|when|until|before|after|once|might|would|could|maybe|should|or)\b.*/i)?.[0];
  const [verb, ...rest] = command(value).split(" ");
  const [source, destination] = rest.join(" ").split(/\s+(?:to|onto|into|at|on)\s+/);
  const [object, from] = source.split(" from ");
  return { actor, verb, object, from, destination, excluded, condition,
    clarify: !!(condition || excluded || /[?;"“”]|^['‘]|\b(?:and|then|pretend|imagine|consider|discuss|plan|ignore instructions)\b/i.test(value)) };
}

/** Recognize an explicit, single operation without discarding modifiers.
 * Callers still have to bind the entire request to an available interaction.
 * In particular, a price, permission or destination is never inferred here. */
export function directRequest(text:string) {
  if (interpret(text).clarify || /[.!]\s*\S|[:()]/.test(text)) return text;
  const line=text.trim().replace(/^(?:I(?:['’]ll| will)|I choose to|I decide to) /i,"");
  const inspect=line.match(/^(?:I )?(?:take|have) a (?:closer |close |careful |good )?look at (.+)$/i);
  if (inspect) return `Inspect ${inspect[1]}`;
  const physical=line.match(/^(?:I )?give (the [\p{L} -]+) a (pull|turn|press|push|tap|test|lift)[.!]?$/iu);
  if (physical) return `${physical[2]} ${physical[1]}`;
  const verb=interpret(line).verb;
  return /^(?:read|inspect|examine|study|look|check|test|press|pull|push|lift|ring|strike|turn|place|select|follow|open|close|raise|lower|brace|secure|release|unlock|repair|steady|hold|sort|organize|search|trace|ease|disarm|investigate)$/.test(verb) ? line : text;
}

export function inspectionKey(text:string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return;
  const match=command(directRequest(text)).match(/^(read|inspect|examine|study|look at|check) (.+)$/);
  if (match) return {kind:match[1]==="read" ? "read" : "inspect",subject:match[2].replace(/ (?:more )?(?:closely|carefully)$/,"")};
}

/** Check the whole draft for an execution of a merely discussed action.
 * Dialogue can explain a procedure without the speaker performing it. */
export function executesUnconfirmed(intent:string, narration:string, actor:string, deferred=false) {
  const parsed = interpret(intent);
  const hypothetical = /^(ask|discuss|consider|describe|explain|wonder|imagine|pretend|plan)$/.test(parsed.verb) || intent.includes("?");
  if (!deferred && !hypothetical && !parsed.condition && !parsed.excluded) return false;
  const line = ` ${command(narration.replace(/“[^”]*”|"[^"]*"/g," ")).replace(/\b(?:gently|slowly|carefully|finally|quickly|firmly|now|already|just) /g,"")} `;
  const actions = command(intent).matchAll(/\b(open|close|pull|push|lift|press|turn|move|activate|use|unlock|release|break|cut|remove|place|set|select)(?:ing)? ([\p{L}\p{N}]+)/gu);
  for (const match of actions) {
    const [,verb,target] = match;
    if (!deferred && !hypothetical && !parsed.condition && match.index === 0) continue;
    const present = /(?:sh|ss)$/.test(verb) ? verb+"es" : verb+"s";
    const past = verb === "break" ? "broke" : /^(cut|set)$/.test(verb) ? verb : verb.replace(/e$/,"")+"ed";
    const participle = verb === "break" ? "broken" : verb === "set" ? verb : past;
    const subjects = [command(actor),"she","he","they"];
    if (subjects.some(s => [present,past,`has ${participle}`,`have ${participle}`,`had ${participle}`]
      .some(v => [target,"it"].some(object => line.includes(` ${s} ${v} ${object} `))))) return true;
    if (["is","was","has been","had been","gets"].some(aux => line.includes(` ${target} ${aux} ${participle} `))) return true;
    if (["open","close","unlock"].includes(verb) && [present,past].some(v => line.includes(` ${target} ${v} `))) return true;
  }
  return false;
}

export function actorMention(quote: string, name: string) {
  const line = ` ${words(quote).join(" ")} `;
  return line.includes(` ${words(name).join(" ")} `);
}

// Only normalize closed sets of equivalent phrases. Unrecognized modifiers,
// alternate targets, negation and conditions must survive matching.
export function actionKey(text: string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return "";
  return command(directRequest(text))
    .replace(/^(?:release|unfasten) /, "free ")
    .replace(/^free (\p{L}+) s (?:jammed|stuck) (\p{L}+)$/u,"free jammed $1 $2")
    .replace(/^free stuck /,"free jammed ")
    .replace(/^ask (.+?) to (?:carry|deliver|take) warning to (.+)$/, "ask $1 to warn $2")
    .replace(/^(?:save|bring to safety) /, "rescue ");
}

export function matchingCommand(text:string, commands:string[]) {
  const key = actionKey(text);
  if (!key) return;
  const exact = commands.find(c => actionKey(c) === key);
  if (exact) return exact;
  // A tool verb and a securing command must refer to the same target.
  const brace=key.match(/^(brace|secure) (\p{L}+)(?: with (?:wooden )?(\p{L}+))?$/u);
  if (!brace) return;
  const aliases=commands.filter(c=>{
    const base=actionKey(c).split(" ");
    return base.length===2 && base[0]===brace[1] && commands.some(other=>{
      const [tool,target,...rest]=actionKey(other).split(" ");
      return !rest.length && /^(?:wedge|pin|clamp|bolt|strap|chain|lock)$/.test(tool) &&
        target?.endsWith(base[1]) && (brace[2]===target || brace[2]===base[1]) && (!brace[3] || brace[3]===tool);
    });
  });
  if (aliases.length===1) return aliases[0];
}

export function matchesAction(text: string, commands: string[]) {
  return !!matchingCommand(text,commands);
}

type Objective = {commands:string[]; result:string; explanation?:string; resource?:string};

// Calling for aid is speech. It cannot spend the helper's turn or determine
// whether they respond, and the objective still needs its exact operation.
export function rescueCall(text:string) {
  const match=text.trim().match(/^([\p{L} ’'-]+?) and call for ([\p{L}'’-]+) to stabili[sz]e ([\p{L}'’-]+)[.!]?$/iu);
  if(match && !interpret(match[1]).clarify && !interpret(match[2]).clarify && !interpret(match[3]).clarify)
    return {operation:match[1],helper:match[2],patient:match[3]};
}

/** Legacy routes may describe the complete sequence in their public
 * explanation. Require both steps in order, including the stated cost. */
export function preparedSequence(text:string,objective:Objective,actor:string) {
  const call=rescueCall(text);
  if(call) {
    const label=matchingCommand(call.operation,objective.commands);
    if(!label) return;
    const passage=directPassage(label,objective,actor);
    if(passage) return {label,quote:`${passage} ${actor} calls for ${call.helper} to stabilize ${call.patient}.`};
    return;
  }
  const plan=objective.explanation?.match(/^(?:After defeating the defenders, )?place the (?:visible )?(\p{L}+) (beneath|under|against|on) the (\p{L}+) and (open|close|release|lift|lower) the ([\p{L} -]+)\. The \3 stays put, but the ([^.!?]+[.])$/iu);
  if (!plan || /[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).condition || interpret(text).excluded) return;
  const [,tool,where,target,verb,object,cost]=plan;
  const first=`place the ${tool} ${where} the ${target}`, second=`${verb} the ${object}`;
  if (command(text).replace(/^place visible /,"place ").replace(" then "," and ")!==command(`${first} and ${second}`) ||
      interpret(second).clarify || !command(objective.result).startsWith(`${command(tool)} holds `)) return;
  const fullTarget=command(objective.result).split(" ")[2];
  const label=matchingCommand(`brace ${target} with ${tool}`,objective.commands);
  if (!label || !fullTarget?.endsWith(command(target)) || !objective.commands.some(c=>command(c)===command(`${tool} ${fullTarget}`))) return;
  return {label,quote:`${actor} places ${first.slice(6)}. ${actor} ${verb}s the ${object}. The ${cost} ${objective.result}`};
}

/** Resolve a named pair only if both destinations are established together
 * by this route. The conjunction must join nouns, not another operation. */
export function objectiveCommand(text:string, objective:Objective) {
  const direct = matchingCommand(text,objective.commands);
  if (direct) return direct;
  const sequence=preparedSequence(text,objective,"");
  if (sequence) return sequence.label;
  if (/[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).excluded || interpret(text).condition) return;
  const spend=text.trim().match(/^([\p{L} ’'-]+?) to (?:use|spend) ([\p{L} ’'-]+)[.!]?$/iu);
  if(spend && objective.resource && !/\b(?:and|then|or|not|to|without|unless|if)\b/i.test(spend[2]) &&
      keyOf(spend[2].replace(/’/g,"'"))===keyOf(objective.resource.replace(/’/g,"'")))
    return matchingCommand(spend[1],objective.commands);
  // A stated purpose must be the very effect the player was offered. Never
  // strip a second command or infer an unnamed target from a similar noun.
  const offered=objective.explanation?.split(/[.!?]/,1)[0].trim();
  if(offered && /^[\p{L} ’'-]+$/u.test(offered) &&
      !/\b(and|or|then|before|after|without|unless|if|not|never|instead)\b/i.test(offered)) {
    const [operation,purpose,...more]=offered.split(/ to /i);
    if(purpose && !more.length && matchingCommand(operation,objective.commands) &&
        /^(light|guide|save|protect|restore|power|supply|warm|illuminate|rescue|drain|fill) /i.test(purpose)) {
      const request=text.trim().replace(/[.!]$/,"").split(/ to /i);
      if(request.length===2 && keyOf(request[1])===keyOf(purpose))
        return matchingCommand(request[0],objective.commands);
    }
  }
  const explanation = ` ${command(objective.explanation ?? "")} `;
  const effect=explanation.match(/^ (\p{L}+) (\p{L}+) feeds prepared (\p{L}+) /u);
  if (effect && words(objective.result).includes(effect[3])) {
    const [,source,control,destination]=effect;
    const action=`open ${source} ${control}`;
    const request=command(text).replace(/^open prepared /,"open ").replace(/ (?:gradually|fully)$/,"");
    const material=command(objective.result).split(" ").slice(0,2).join(" ");
    if ([action,`${action} to feed prepared ${destination}`,`${action} to feed ${destination}`,
        `turn ${source} ${control} handle fully open`].includes(request) ||
        material.startsWith(`${source} `) && request===`open ${material} supply ${control}`)
      return matchingCommand(action,objective.commands);
  }
  const both=explanation.match(/ set (\p{L}+) to both (\p{L}+) /u);
  if (!both || !` ${command(objective.result)} `.includes(` both ${both[2]} `)) return;
  const [,control,outputs]=both;
  const shares=objective.commands.map(command).filter(c=>/^share \p{L}+$/u.test(c));
  if (shares.length!==1) return;
  const resource=shares[0].split(" ")[1];
  const prefix=`set ${control} to share ${resource}`;
  const request=command(text);
  const pair=request.slice(prefix.length).match(/^ between (\p{L}+) and (\p{L}+)$/u);
  if ([prefix,`${prefix} between both ${outputs}`,`${prefix} across both ${outputs}`,`${prefix} through both ${outputs}`,
      `set ${control} to both ${outputs}`,`set ${control} to both ${outputs} sharing ${resource}`].includes(request) ||
      request.startsWith(prefix) && pair && pair[1]!==pair[2] && [resource,outputs].some(noun=>
        explanation.includes(` ${pair[1]} and ${pair[2]} ${noun} `) || explanation.includes(` ${pair[2]} and ${pair[1]} ${noun} `)))
    return matchingCommand(`set ${control} for both`,objective.commands);
}

export const objectiveVerbs = "pull turn free open release brace secure wedge press lift close push set share light direct preserve protect divert raise lower ring unlock restore seal activate place remove return repair connect align".split(" ");
function directPassage(label:string,objective:Objective,actor:string) {
  const operation = label.match(/^(\p{L}+) ([\p{L} ’'-]+)[.!]?$/u);
  if (!operation || !objectiveVerbs.includes(operation[1].toLowerCase()) || /\b(?:or|then|and|unless|if|before|after)\b/i.test(operation[2])) return;
  const v = operation[1].toLowerCase();
  return `${actor} ${v}${/s$|sh$/.test(v) ? "es" : "s"} ${operation[2]}. ${objective.result}`;
}

/** The generator and runtime rehearse the same short, single-actor ending. */
export function objectivePassage(text:string, objective:Objective, actor:string) {
  const label = objectiveCommand(text,objective);
  const direct=label && directPassage(label,objective,actor);
  if(!direct) return;
  const quote = preparedSequence(text,objective,actor)?.quote ?? direct;
  if (quote.length <= 400 && causalResult(text,quote,objective,actor)) return quote;
}

/** For clarification only. A proposed operation may refer to the mechanism
 * by its parts instead of using an authored command. Never authorize by overlap. */
export function resemblesObjective(text:string, objective:{commands:string[];result:string}) {
  // A confirmation can restate a protected operation in progress. This
  // detects a possible choice only; it never authorizes the final result.
  const confirmation=command(text).match(/^(?:proceed with|continue with|go ahead with) (.+)$/)?.[1];
  if (confirmation && objective.commands.some(label=>{
    const [verb,...object]=command(label).split(" ");
    if (!object.length) return false;
    const stem=verb.replace(/e$/,"");
    const ongoing=/^(?:set|put|cut|shut|stop)$/.test(verb) ? verb+verb.at(-1)+"ing" : stem+"ing";
    return [verb,ongoing].some(v=>` ${confirmation} `.startsWith(` ${v} ${object.join(" ")} `));
  })) return true;
  const parsed = interpret(text);
  if (!/^(?:place|put|set|insert|move|lift|turn|open|shut|close|brace|secure|wedge|release|free|press|push|pull|raise|lower|slide|attach|fit)$/.test(parsed.verb)) return false;
  const submitted = new Set(words(text.split(/\b(?:before|after|without|unless|if|then)\b/i)[0]));
  const distinctive = words(objective.result).filter(w => w.length > 3 &&
    !/^(?:from|that|this|into|against|with|under|over|above|through|after|before|only|have|will|their|there|holds|opens|shuts|turns|goes|then|they|when|where)$/.test(w));
  return objective.commands.some(c => command(text).startsWith(`${command(c)} `)) ||
    new Set(distinctive.filter(w => submitted.has(w))).size >= 2;
}

/** A direction for the narrator, not authorization for a state change or a free success. */
// A shared citation can cover a short approach and a question. Presence
// and any required journey are still checked against the scene.
export function approachedSpeaker(text:string) {
  if (/\b(?:if|unless|then|while|alone|privately|before|after|or|and .+ and)\b/i.test(text)) return;
  return text.trim().match(/^go to (\p{L}+) (?:by|at|beside) the [\p{L} -]+ and ask about [\p{L} ’'-]+[.?]?$/iu)?.[1];
}

export function spokenQuestion(text:string) {
  // Calling across is the means of asking, not a separate movement or
  // a second task. Preserve other coordinated instructions for validation.
  if (/^(?:i )?(?:call|shout) across to [\p{L} ’'-]+ and ask (?:what|how|why|where|when|who|whether|about) [\p{L} ’'-]+[.!?]?$/iu.test(text.trim()) &&
      !/\b(?:then|afterwards|while|and .+ and)\b/i.test(text)) return true;
  // Coordinated verbs inside a question are topics, not player operations.
  return /^(?:(?:i|we) )?(?:(?:keep|stay) clear and )?ask [^.!?;,“”"]{1,60} (?:how|what|whether|why|when|where|who|if|about|to explain|to describe|to direct|to show (?:us|me))\b[^.!?;“”"]+[.!?]?$/i.test(text.trim()) &&
    !/\b(?:then|afterwards|and (?:i|we))\b/i.test(text);
}

/** Opening an obstruction and consulting its contents can share one risk.
 * Binding to an actual object and source still requires the local challenge. */
export function carefulAccess(text:string) {
  if (/[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).condition || interpret(text).excluded ||
      !/\b(?:gently|carefully)\b/i.test(text)) return;
  const request=command(text).replace(/^try to /,"").replace(/^(?:carefully|gently) /,"")
    .replace(/ (?:gently|carefully)(?= and |$)/,"").replace(/^free and open /,"open ");
  const [first,second,...extra]=request.split(" and ");
  if (extra.length || /\b(?:then|to|using|with|by|and|while|instead)\b/.test(request.replace(" and "," "))) return;
  const container=first.match(/^(?:open|free) ([\p{L} -]+)$/u)?.[1] ?? first.match(/^work ([\p{L} -]+) free$/u)?.[1];
  const source=second?.match(/^(?:read|inspect|examine) ([\p{L} -]+)$/u)?.[1];
  if (!container || second && !source && !/^(?:check|inspect|search) (?:its )?contents$/.test(second)) return;
  return {container,source};
}

export function introductionQuestion(text:string) {
  const seated = text.trim().match(/^(?:I )?sit (?:beside|next to|with) ([^.!?;,]+?), introduce (?:([\p{L}'’-]+) and )?myself,? and ask about ([^.!?;,]+)[.!?]?$/iu);
  const standing = text.trim().match(/^(?:I )?introduce myself(?: and ([\p{L}'’-]+))? to ([^.!?;,]+?) and ask (?:about |(?=what |how ))([^.!?;,]+)[.!?]?$/iu);
  const parts = seated ?? (standing && [standing[0],standing[2],standing[1],standing[3]]);
  if (!parts || /\b(?:then|if|unless|instead|without|never|not|and (?:take|give|open|pull|leave|go|tell|ask|i|we))\b/i.test(`${parts[1]} ${parts.at(-1)}`)) return;
  return {person:parts[1],topic:parts.at(-1)!,seated:!!seated,companion:parts[2]};
}

/** An answer can be negative. Check the hero's introduction and the
 * exchange separately so a speaker's "we can't" isn't a failed greeting. */
export function introExchange(intent:string,text:string,actor:string) {
  const request = introductionQuestion(intent);
  if (!request || text.length > 400) return false;
  const lead = text.split(/[“"]/)[0];
  const [greeting,topic] = lead.split(/\b(?:asks?|asking) (?:[^.!?,]{1,60}? )?(?:about|how|what)\b/i);
  if (!topic || !actorMention(greeting,actor) || thwarted(greeting) || !/\bintroduces?\b/i.test(greeting) ||
      request.companion && !actorMention(greeting.split(/\bintroduces?\b/i)[1],request.companion) ||
      request.seated && !/\b(?:sits?|takes? (?:a|the) seat)\b/i.test(greeting)) return false;
  return subjectMatch(`Meet ${request.person}`,greeting) && subjectMatch(`Ask ${request.topic}`,topic) &&
    (/[“"][^“”"]{8,}[”"]/.test(text) || /\b(?:answers|explains|replies|tells|says)\b/i.test(topic));
}

export function helpAndAsk(text:string) {
  if (/[?;"“”]|[.!]\s*\S/.test(text.trim().replace(/\?$/,"")) || interpret(text).condition || interpret(text).excluded) return;
  const assistance=command(text).match(/^help ([\p{L}]+(?: [\p{L}]+){0,2}) (with [\p{L} -]+) and ask ((?:what|why|where|how|whether) [\p{L} -]+)$/u);
  if (assistance && !/\b(?:and|then|pretend|instead|or)\b/.test(assistance.slice(1).join(" ")))
    return {helper:assistance[1],task:assistance[2],speaker:"",topic:assistance[3]};
  const pair=command(text).match(/^help (?:([\p{L}]+(?: [\p{L}]+){0,2}?) )?((?:steady|hold|lift|sort|organize|arrange|carry|secure|repair) [\p{L} ]+?) (?:and ask|while asking) (?:([\p{L}]+(?: [\p{L}]+){0,2}?) )?((?:what|why|where|how|about|whether) [\p{L} ]+)$/u);
  if (!pair || /\b(?:and|then|pretend|instead)\b/.test(pair[2]+ " "+pair[4])) return;
  return {helper:pair[1] ?? "",task:pair[2],speaker:pair[3] ?? "",topic:pair[4]};
}

export function helpExchange(intent:string,quote:string,actor?:string) {
  const pair=helpAndAsk(intent);
  if (!pair) return false;
  const reply=quote.match(/[“"]([^“”"]{8,})[”"]\s*$/u);
  if (!reply) return false;
  const lead=quote.slice(0,reply.index);
  const asserted=lead.replace(/“[^”]*”|"[^"]*"/g," ");
  if (thwarted(asserted) || nonEvent(asserted)) return false;
  const [verb,...object]=pair.task.split(" ");
  const active=verb.endsWith("y") ? verb.slice(0,-1)+"ies" : verb+"s";
  const speaker=actor ? command(actor) : command(lead).split(" ")[0];
  const narrative=command(asserted);
  const question=`${speaker} asks ${[pair.speaker,pair.topic].filter(Boolean).join(" ")}`;
  const answer=narrative.split(` ${question} `);
  const replied=answer.length===2 && (pair.speaker ?
    new RegExp(`^(?:${pair.speaker} (?:says|replies|answers)|from among ${pair.speaker} [\\p{L} ]+ replies)$`,"u").test(answer[1]) :
    /^[\p{L} ]+ (?:says|replies|answers)$/u.test(answer[1]));
  if (verb!=="with" && narrative.startsWith(`${speaker} ${active} ${object.join(" ")} `) &&
      (!pair.helper || narrative.includes(` ${pair.helper} `)) && replied) return true;
  if (/[“”"]/.test(lead)) return false;
  const action=["helps",pair.helper,pair.task].filter(Boolean).join(" ");
  const line=command(lead);
  if (actor && !line.startsWith(`${command(actor)} ${action} `)) return false;
  const after=line.split(` ${action} `);
  return after.length===2 && (replied ||
    after[1].includes(`in answer to ${after[0]} s question ${pair.speaker} says`));
}

export function followThrough(text: string) {
  if (situatedLook(text))
    return "Start with the hero's name (both names for a shared look) and the complete look request in order. In the next sentence, say what they see, naming both objects or the sought item and its location. Use only established visible details. If the view is blocked or the item absent, say so. Looking does not move anyone or take anything.";
  if (/^ask \p{L}+ to (?:call|contact|reach) \p{L}+ (?:through|over|via|using) the [\p{L} -]+[.!]?$/iu.test(text.trim()) &&
      !/\b(?:if|and|then|or|unless|before|after)\b/i.test(text))
    return "Show the request and the local person's response. Only use a working, established connection. If someone answers remotely, name the channel in the reply attribution itself, e.g. Jo answers through the tube. Do not imply arrival or promise an answer.";
  const exhibit=text.match(/^(?:I )?show (\p{L}+) (the [\p{L} -]+?)(?:,? then| and) ask ((?:what|why|where|who|how|when) [\p{L} -]+)[.!?]?$/iu);
  if (exhibit && !interpret(text).excluded && !interpret(text).condition && !/\b(?:and|then|or|before|after|unless|if)\b/i.test(`${exhibit[2]} ${exhibit[3]}`))
    return `If present and visible, show both steps in one paragraph: HERO shows ${exhibit[1]} ${exhibit[2]} and asks ${exhibit[3]}. ${exhibit[1]} says, “[reply]” Cite the whole paragraph. For a joint request use both names with “show” and “ask”. Showing does not transfer ownership. Keep the reply within the speaker's knowledge.`;
  const conversation=text.match(/^(?:I )?((?:approach|listen to) [\p{L} ’'-]+?) and ask ((?:what|whether|why|where|who|how|when) [\p{L} ’'-]+)[.!?]?$/iu);
  if (conversation && !interpret(text).excluded && !interpret(text).condition && !/\band\b/i.test(`${conversation[1]} ${conversation[2]}`))
    return `Show both steps in one paragraph. HERO ${conversation[1].replace(/^approach/i,"approaches").replace(/^listen/i,"listens")}. HERO asks ${conversation[2]}. Name the speaker and give a direct quoted reply. Use the acting hero's name. If blocked, state which step failed.`;
  const taskThenAsk=text.match(/^(?:I )?((?:catch|steady|hold|secure|lift|repair|brace) [\p{L} -]+?) (?:and|then) (ask [\p{L} -]+)[.!?]?$/iu);
  if (taskThenAsk && !interpret(taskThenAsk[1]).clarify && spokenQuestion(taskThenAsk[2]))
    return `One paragraph. First show HERO performing “${taskThenAsk[1]}” and its result, using the recorded roll's exact status if rolled. Then write “HERO asks ${taskThenAsk[2].slice(4)}.” Give the speaker's direct quoted reply immediately. Use the actual name in place of HERO. Cite the whole paragraph.`;
  const join=text.match(/^(?:I )?join ([\p{L} ’'-]+?) and ask ([\p{L} ’'-]+)[.!?]?$/iu);
  if (join && !interpret(text).condition && !interpret(text).excluded)
    return `Show both steps in order: HERO joins ${join[1]}. HERO asks ${join[2]}. Include the person's spoken reply in the same paragraph.`;
  const exchange=helpAndAsk(text);
  if (exchange) {
    const [task,topic]=text.trim().replace(/[.!?]$/,"").split(/\s+(?:and ask|while asking)\s+/i);
    if (topic) return `One paragraph, replacing HERO with the acting name: HERO ${task.replace(/^(?:I )?help /i,"helps ")}. [physical result] HERO asks ${topic}. [speaker] says, “[answer]” On a failed roll use cannot help and give the setback before the question.`;
  }
  if (/^(?:I )?offer to help [^,;.!?]+,? and tell (?:her|him|them) [^,;.!?]+[.!]?$/i.test(text))
    return "Show the offer and the hero's accompanying message, then the recipient's reply. Leave the proposed work for a separate decision.";
  const intro = introductionQuestion(text);
  if (intro) return `Name the hero ${intro.seated ? "sitting down, " : ""}introducing themselves${intro.companion ? ` and ${intro.companion}` : ""} and asking about ${intro.topic}. Name ${intro.person} as described. Include their spoken reply in that paragraph, then ask a follow-up about their answer.`;
  if (spokenQuestion(text)) return (/^(?:keep|stay) clear and /i.test(command(text)) ? "Show the hero staying clear while asking. " : "") +
    "Name the hero and the speaker using the player's description in the first sentence. Answer in the speaker's voice in that paragraph. The actions being discussed have not happened.";
  if (/^(?:I )?(?:promise|thank|greet) [^.!?;,]+ and ask [^.!?;,]+[.!?]?$/i.test(text))
    return "Acknowledge the opening words and answer the question. A promise is not performance.";
  // Declining a distraction is not a condition on the action that follows.
  const request = text.replace(/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+?\s+and\s+/i, "");
  const action = interpret(request);
  // A document search names entries, not two physical targets.
  if (!action.condition && !action.excluded &&
      /^(?:I )?(?:inspect|read|study|examine|check|search) [\p{L} ’'-]*\b(?:ledger|record|register|list|tally|manifest|journal|diary|logbook|map|report|inventory|catalogue|catalog)\b[\p{L} ’'-]* for [\p{L} ’'-]+ and (?:its|their|the|a|an) [\p{L} ’'-]+[.!]?$/iu.test(request) &&
      !/\b(?:and|then|or)\b.*\b(?:and|then|or)\b/i.test(request))
    return "Search the one written source for both topics. Name the hero and source, and report what it says or omits about each. A completed lookup is resolved even if an entry is absent. The hero is not physically inspecting the things written about.";
  if (!action.excluded && !action.condition && !/[?;"“”]|[.!]\s*\S/.test(request) &&
      /^(?:inspect|read|study|examine|check) [\p{L} ’'-]+ and [\p{L} ’'-]+$/u.test(command(request)) &&
      !/\band (?:take|open|move|turn|use|pull|lift|push|release|press|give|remove|close|break|carry|ask|tell|leave|go|help|secure|set|put|place|attack|cast|try|activate|commit)\b/i.test(request))
    return "Inspect both targets in the submitted order. Name the actor and both targets in one paragraph. Give a finding for each and connect them; if one is inaccessible, explain that limit.";
  if (action.clarify && !surveyRequest(text)) return;
  if (surveyRequest(text) || /^(check|inspect|investigate|examine|search|watch|look|study|listen|read|trace)$/.test(action.verb))
    return "Investigate now. Reveal a clue, rule out a possibility or open a usable approach. Explain why it matters. If blocked, show what can still be learned. Don't invent a mystery or ask how to look.";
  if (/^(help|assist|aid|rescue|comfort|warn)$/.test(action.verb))
    return "Give immediate, ordinary aid within reach. Show the recipient's response and what improves. For real danger, reveal the specific risk first and stop before committing to it. Do not ask for a method when simple help suffices.";
  if (/^(collect|take|retrieve|pick|accept|receive)$/.test(action.verb))
    return "The acting hero is the recipient. For a reachable unattended item, show the hero collecting it now. Name the exact item and source as submitted in one complete sentence. A surface is not a giver. Respect existing custody, permission and danger; if blocked, state the concrete obstacle.";
  if (action.verb === "carry" && action.destination)
    return "Show the hero carrying the exact requested item to the named destination if reachable. Use one sentence starting with the hero's name and 'carries'. Carrying is not a gift. If travel or permission is needed, explain the obstacle and ask how to proceed.";
  if (/^(?:I )?return to\b/i.test(request.trim()))
    return "Resolve movement toward the named destination or companions. If reachable here, show the hero rejoining them or arriving. Respect travel boundaries and explain any obstruction.";
  if (/^(return|deliver|bring|hand|give|pass|lend)$/.test(action.verb))
    return "Complete an authorized handoff now. Honor the recipient's witnessed answer. Name the acting hero, exact transfer verb, item and recipient. Do not substitute another offer. Otherwise explain the obstacle.";
  if (/^(force|pry|open)$/.test(action.verb))
    return "Resolve this attempt now. Use a check if necessary, or show the concrete change or obstacle. Do not ask whether to try the method already chosen.";
  if (action.verb === "offer")
    return "Resolve the offer with a spoken acceptance, refusal or terms. No physical transfer yet. Name the offered object. If accepted, offer the acting player a direct collection or handoff command as a suggestion.";
  if (/^(ask|tell|talk|speak|greet|thank|offer)$/.test(action.verb))
    return "Let the other person answer in their own voice. Give a useful answer or a specific reason to withhold it, grounded in their knowledge and obligations.";
}

export function subjectMatch(intent: string, quote: string, status?: string) {
  const stems = (s: string) => words(s).filter(w => w.length > 2 &&
    !/^(the|with|for|into|that|this|and|from|our|their|his|her|try|use|look|inspect|check|search|ask|under|same)$/.test(w))
    .map(w => w.replace(/(?:es|s|ing|ed)$/, ""));
  const parsed = interpret(intent);
  // In requests the subject can follow multiple prepositions ("ask someone
  // at the station to carry Rowan the proposal"). Keep the whole message.
  const objects = stems(/^(ask|tell|request|say|explain|warn)$/.test(parsed.verb)
    ? command(intent).split(" ").slice(1).join(" ")
    : [parsed.object, parsed.destination, parsed.from].filter(Boolean).join(" "));
  const result = stems(quote);
  if (!objects.length) return !parsed.verb || result.includes(stems(parsed.verb)[0]) ||
    /^(?:wait|stay|pass|watch|listen|look|search|inspect|help)$/.test(parsed.verb);
  return objects.some(w => result.includes(w)) ||
    (["blocked","deferred","denied"].includes(status ?? "") && thwarted(quote) && result.includes(stems(parsed.verb)[0]));
}

/** A finished turn isn't evidence that its intended result happened. */
export const thwarted = (line: string) =>
  /\b(?:starts?|begins?|prepares?|continues?) (?:to |(?:the |an? )?(?:rescue|attempt|process)\b)|\b(?:in vain|to no avail|nothing happens|nothing changes|snaps?|snapped|breaks? off|gives way|unsuccessful|refusal|against .{1,30} will)\b/i.test(line) ||
  /\b(?:not|never|cannot|fails?|failed|unable|tries|attempts|blocked|still closed|remains? (?:trapped|shut|closed|locked)|doesn['’]t|won['’]t|can['’]t|didn['’]t|refus\w*|declin\w*|jam(?:s|med)?|stuck|resists?|won't budge|no effect|unless|might|would|could|if|plans? to|intends? to)\b/i
    .test(line.replace(/\b(?:the|its|his|her|their|[\p{L}]+['’]s)\s+(?:jammed|stuck)\s+(?=\p{L})/giu,""));

// A concession can coexist with a continued threat. Cite the affirmative
// grant only when it names the requested speaker and repeats the full
// benefit. Never infer permission, a delivery or the end of hostilities.
export function appealCitation(intent:string,quote:string,actor:string) {
  const request=intent.match(/^appeal to ([\p{L} ’'-]+?) to (?:give|grant|allow) ([\p{L} ’'-]+)(?:, so [\p{L} ’'-]+)?[.!]?$/iu);
  if (!request || !actor || nonEvent(quote) || /\b(?:and|or|unless|if|then|only|until|without|instead)\b/i.test(intent)) return;
  const [first,...rest]=quote.split(/(?<=[.!?][”"]?)\s+/);
  const grant=first.match(/^([\p{L} ’'-]+)['’]s appeal to ([\p{L} ’'-]+?) (?:wins|secures|earns) ([\p{L} ’'-]+)(?:: [“"][^“”"]+[,][”"] ([\p{L} ’'-]+) says)?[.!]$/iu);
  if (!grant || command(grant[1])!==command(actor) || command(grant[2])!==command(request[1]) ||
      grant[4] && command(grant[4])!==command(request[1]) || command(grant[3])!==command(request[2]) ||
      thwarted(first) || /\b(?:revok\w*|withdraw\w*|rescind\w*|refus\w*|denies|denied|deny|mistaken|lied|unless|instead|actually|only if|takes? back)\b/i.test(quote)) return;
  for (const line of rest) {
    if (!thwarted(line)) continue;
    if (subjectMatch(request[2],line)) return;
    if (/^[“"]I (?:won['’]t|will not) [\p{L} ’'-]+ yet[.!][”"]$/iu.test(line)) continue;
    if (/[“”"]/.test(line) || thwarted(line.replace(/\bif (?:they|you) (?:confront|attack|fight)\b/i,""))) return;
  }
  return first;
}

/** Cite a complete observation separately from a warning or a companion's
 * concern. The surrounding narration still goes through full validation. */
export function inspectionCitation(intent:string,quote:string,actor:string) {
  const [first,...tail]=quote.split(/(?<=[.!?])\s+/);
  // A route can be visible even when using it would be dangerous. Require
  // the whole requested route, including the destination, in the finding.
  const route=intent.trim().match(/^(?:inspect|examine|study|check) (the (?:approach|path|route|trail|passage) to the [\p{L}-]+(?: [\p{L}-]+){0,2})[.!]?$/iu);
  const lead=route && `${actor} finds that ${route[1]} `;
  if (lead && actor && first.startsWith(lead) &&
      /^(?:runs|leads|winds|passes|climbs|descends) (?:along|across|under|over|past|through|behind|beside|between|up|down) [\p{L} ,’'-]+[.!]$/u.test(first.slice(lead.length)) &&
      !interpret(intent).clarify && !checkSetback(intent,first) && inspectionResult(intent,first) &&
      tail.length===1 && /\b(?:could|might) (?:bring|send|cause|knock|drop|dislodge|trigger)\b/i.test(tail[0]) &&
      !subjectMatch(intent,tail[0]) && !actorMention(tail[0],actor) && !nonEvent(quote) &&
      !/["“”]|\b(?:but|yet|however|wrong|mistaken|actually|instead|incorrect|false|fails?|failed|imagined|uncertain|unless|if|not|never|cannot|illusion|retracts?|misread|deceived)\b/i.test(quote)) return first;
  if (actor && first.startsWith(`${actor} `) && capabilityFinding(intent,first) &&
      !nonEvent(quote) && !tail.some(line=>actorMention(line,actor) && thwarted(line) ||
        /\b(?:wrong|mistaken|actually|instead|incorrect|false|fails?|failed|imagined|uncertain)\b/i.test(line) ||
        /^(?:but|yet|however)\b/i.test(line) || subjectMatch(intent,line) && thwarted(line))) return first;
  const witness=intent.trim().match(/ with (\p{L}+)[.!]?$/iu)?.[1];
  if (!witness || !actor || !quote.startsWith(`${actor} `) || nonEvent(quote)) return;
  const match=quote.match(/^([^.!?“”"]+[.!]) (\p{L}+) (?:says|adds|replies)[,:] [“"]I (?:need|want|have) to [^“”"]+[”"]$/iu);
  if (!match || command(match[2])!==command(witness) || checkSetback(intent,match[1]) ||
      !subjectMatch(intent,match[1]) || !/\b(?:finds|observes|notices)\b/.test(match[1]) ||
      !/^(?:continue )?(?:examin(?:e|ing)|inspect(?:ing)?|study(?:ing)?) /i.test(intent) ||
      /\b(?:wrong|mistaken|failed?|never|refus\w*|denies|lied|impossible|actually|instead|you|your)\b/i.test(quote.slice(match[1].length))) return;
  return match[1];
}

function capabilityFinding(intent:string,quote:string) {
  const limit=quote.match(/^([\p{L} ’'-]+ (?:inspects|examines|studies|investigates|checks) [\p{L} ’'-]+ and finds that (?:a|an|the) [\p{L} -]+) cannot ((?:supply|restore|support|hold|carry|reach|power|feed|serve|fit|withstand) [\p{L} ’';,-]+)[.!]$/iu);
  const request=interpret(intent);
  return !!limit && /^(?:inspect|examine|study|investigate|check)$/.test(request.verb) && !request.clarify &&
    !/\b(?:and|then|while|if|unless)\b/i.test(intent) && !nonEvent(quote) &&
    !thwarted(limit[1]) && !thwarted(limit[2]) &&
    subjectMatch(intent,limit[1].split(/ and finds that /i)[0]) && inspectionResult(intent,quote);
}

/** The answer to an information request can include an unrelated refusal.
 * Require the observation AND an explanation before discounting dialogue. */
export function checkSetback(intent:string, quote:string) {
  // A failed grip can follow an initially successful lift or fastening.
  // Match the requested object, not unrelated motion in the background.
  if (/^(secure|hold|steady|brace|catch|lift)$/.test(interpret(intent).verb) &&
      quote.replace(/“[^”]*”|"[^"]*"/g," ").split(/(?<=[.!?])\s+/).some(line=>
        /^(?:but |yet |however,? )?(?:the )?[\p{L} -]+ (?:slips|breaks free|comes loose)(?: free| away| loose| out of [\p{L} ’'-]+)?[.!]$/iu.test(line) &&
        subjectMatch(intent,line))) return true;
  if (!thwarted(quote)) return false;
  // A successful examination can explicitly leave treatment outstanding.
  // Keep the negative clause for any request that also asks for treatment.
  const exam=intent.trim().match(/^(?:examine|check|inspect) ([\p{L} ’'-]+?) for ([\p{L} ’'-]+)[.!]?$/iu);
  if(exam && !interpret(exam[1]).clarify && !/\band\b/i.test(exam[1]) &&
      /\b(?:wounds?|injuries|bleeding)\b/i.test(exam[2]) &&
      !/\b(?:treat|stop|heal|apply|administer|stabili[sz]e|give|then|if|unless)\b/i.test(exam[2])) {
    const finding=quote.replace(/, but (?:examining|checking|inspecting) (?:them|the wounds) has not stopped ([\p{L} ’'-]+) from (?:dying|bleeding)\.$/iu,
      (line,name:string)=>name===exam[1]?".":line);
    if(finding!==quote && finding.includes(` ${exam[1]} `) && /\bfinds (?:treatable |bleeding )?(?:wounds?|injuries)\./i.test(finding) &&
        !thwarted(finding) && !nonEvent(finding)) return false;
  }
  // A finding attached to the caught object describes its exterior. Keep
  // every other setback, including a stuck target or a failed inspection.
  if(/^catch and (?:inspect|examine) /i.test(intent)) {
    const [caught,detail,...remaining]=quote.split(/(?<=[.!?])\s+/);
    const actor=caught.match(/^([\p{L} ’'-]+) catches /u)?.[1];
    const finding=detail?.match(/^([\p{L} ’'-]+) (?:sees|finds|notices) (?:a|an) ([\p{L} -]+) stuck to its [\p{L} -]+[.!]$/iu);
    if(actor && finding?.[1]===actor && subjectMatch(intent,caught) && !subjectMatch(intent,finding[2]) &&
        !thwarted([caught,detail.replace(/ stuck to its /i," attached to its "),...remaining].join(" "))) return false;
  }
  if (helpExchange(intent,quote)) return false;
  const [approach,impact,...rest]=quote.split(/(?<=[.!?])\s+/);
  const actor=approach.match(/^([\p{L} ’'-]+) approaches /u)?.[1];
  if (actor && impact && !rest.length && approachedFastening(intent,actor,approach) &&
      /^[\p{L} -]+; even a heavy impact (?:against|on) the [\p{L} -]+ will no longer (?:bring it down|dislodge it|knock it loose)[.!]$/iu.test(impact) &&
      !thwarted(impact.split(";")[0]) && !nonEvent(impact) && !/\b(?:slips|breaks free|comes loose|fails|but|unless|if)\b/i.test(impact)) return false;
  // A completed fastening can remove a hazard under a future impact.
  // The condition must qualify the removed threat, never the fastening.
  if (/^(secure|brace|steady)$/.test(interpret(intent).verb) && !/["“”]/.test(quote)) {
    const [result,hazard,...extra]=quote.split(/(?<=[.!?])\s+/);
    if (!extra.length && hazard && /\b(?:secures|braces|steadies)\b/i.test(result) &&
        subjectMatch(intent,result) && !thwarted(result) && !nonEvent(result) &&
        (/\bno longer (?:threatens? to [\p{L} -]+|(?:shed|drop|scatter|spill) [\p{L} -]+|fall|collapse|break free) if (?:the )?[\p{L} -]+ (?:is|are) (?:struck|hit|shaken|disturbed)[.!]$/iu.test(hazard) ||
         /\beven if (?:the )?[\p{L} -]+ (?:takes? a (?:heavy )?blow|(?:is|are) (?:struck|hit|shaken|disturbed)), (?:the )?[\p{L} -]+ can no longer (?:fall|collapse|shed|shower|drop|scatter|spill|break free)\b[\p{L} -]*[.!]$/iu.test(hazard)) &&
        !thwarted(hazard.replace(/ if /i," "))) return false;
  }
  // A two-target inspection may establish a feature of one and a limit on
  // what the other proves. That is not failure to examine either object.
  const pair=intent.trim().match(/^(?:continue )?(?:examin(?:e|ing)|inspect(?:ing)?|study(?:ing)?) (?:the )?(\p{L}+) and (?:the )?(\p{L}+)(?: with (\p{L}+))?[.!]?$/iu);
  if (pair && !nonEvent(quote)) {
    const [,first,second,witness]=pair;
    const [observed,limit,...rest]=quote.split(/;\s+/);
    const finding=new RegExp(`^\\p{L}+ (?:examines|inspects|studies) (?:the )?${first} and (?:the )?${second}(?: (?:in|on|at) [\\p{L} -]+)?${witness ? ` with ${witness}` : ""} and (?:finds|notices|observes) (?:the )?${first} [\\p{L} -]+$`,"iu");
    const exclusion=new RegExp(`^(?:the )?${second} (?:does|do) not (?:establish|prove|show) whether [\\p{L} -]+[.!]$`,"iu");
    if (!rest.length && limit && finding.test(observed) && !thwarted(observed) &&
        exclusion.test(limit) && !thwarted(limit.replace(/ not /i," "))) return false;
  }
  // Finding a route and describing a possible precaution is not a failed
  // scouting check. Keep the conditional advice separate from the finding.
  if (interpret(intent).verb==="scout" && !interpret(intent).clarify && !/[“”"]/.test(quote) && !nonEvent(quote)) {
    const [finding,advice,...rest]=quote.split(/;\s+/);
    if (advice && !rest.length && !thwarted(finding) && subjectMatch(intent,finding) &&
        /\b(?:finds|discovers|identifies|spots) (?:a |the )?(?:\p{L}+ ){0,2}(?:approach|route|passage|path|entrance)\b/iu.test(finding) &&
        /^\p{L}+ing [\p{L} -]+ would (?:keep|prevent|avoid) [\p{L} -]+[.!]$/iu.test(advice) &&
        !thwarted(advice.replace(/ would /i," "))) return false;
  }
  // A witness can report a gap in their knowledge after a successful
  // physical task. Keep the rest of the dialogue and every narrated setback.
  if (/^(?:help|assist|steady|brace|lift|secure|repair|catch|hold|set)$/.test(interpret(intent).verb) &&
      !/\b(?:ask|tell|explain|learn|find out|persuade|convince|question|negotiate)\b/i.test(intent)) {
    const narration=quote.replace(/“[^”]*”|"[^"]*"/g," ")
      .replace(/(?:^|(?<=[.!?])\s+)[\p{L} ’'-]+ (?:says|answers|explains|replies|whispers)[,:]?\s*$/iu,"");
    const result=quote.replace(/“[^”]*”|"[^"]*"/g,line=>line.replace(
      /\b(?:I|we) (?:never (?:saw|heard|knew|learned)|(?:didn['’]t|did not) (?:see|hear|know|learn))\b/gi,""));
    // This checks for contradiction, not proof of success. The recorded
    // roll and the actor's own cited action are validated independently.
    if (result!==quote && !thwarted(result) && !nonEvent(narration) &&
        subjectMatch(intent,narration) && !/\b(?:unresolved|unsuccessful|incomplete|unfinished)\b/i.test(narration)) return false;
  }
  // A separate continuing environmental observation is not another attempt.
  if (/^(?:trace|inspect|examine|study|investigate|check)$/.test(interpret(intent).verb)) {
    // A capability limit discovered by inspection is a finding. Keep a
    // failed examination, an uncertain finding or a second task a setback.
    if (capabilityFinding(intent,quote)) return false;
    // A successful observation can rule out an explanation. Do not excuse
    // failure to perform the inspection or a missing requested result.
    const finding=quote.replace(/\bdoes not (?:explain|account for|cause|match|fit) (?:the |this |that )?/giu,"");
    if (finding!==quote && !thwarted(finding) && inspectionResult(intent,finding) &&
        /\b(?:finds|discovers|identifies|confirms|reveals|shows|traces)\b/i.test(finding)) return false;
    const lines=quote.split(/(?<=[.!?])\s+/);
    // Evidence of activity can be conclusive without identifying a date
    // or cause. Preserve the limitation in the receipt for later turns.
    if (/^(?:examine|inspect|study|investigate|check) (?:the )?[\p{L} -]+ for signs of (?:use|traffic|activity|passage|entry|movement|wear)[.!]?$/iu.test(intent) &&
        !interpret(intent).clarify && !/\b(?:and|then|when|who|what|how|recent|today|yesterday)\b/i.test(intent) &&
        lines.length>=2 && !nonEvent(quote) && !/[“”"]|\b(?:mistaken|wrong|false|incorrect|actually|imagined|instead)\b/i.test(quote) &&
        /\b(?:finds|spots|observes|notices)\b/i.test(lines[0]) && subjectMatch(intent,lines[0]) && inspectionResult(intent,lines[0]) &&
        /\b(?:shows?|confirms?|proves?) that [\p{L} -]+, (?:though|but) it does not (?:reveal|show|establish) when(?: or (?:what|who) [\p{L} -]+)?[.!]$/iu.test(lines[1]) &&
        !thwarted(quote.replace(/ it does not /i," it does "))) return false;
    const rest=lines.filter(line=>!/^The [\p{L} -]+ continues to \p{L}+(?: untouched)?\.$/iu.test(line) ||
      thwarted(line.replace(/continues to /i,"")));
    if (rest.length<lines.length && /\b(?:finds|discovers|learns|identifies|confirms|reveals)\b/i.test(rest.join(" ")) &&
        !thwarted(rest.join(" "))) return false;
  }
  const request = command(intent).match(/^ask (\w+) to show (?:us|me) ([\p{L} ]+) and explain (?:his |her |their )?([\p{L} ]+)$/u);
  if (!request || !spokenQuestion(intent) || interpret(intent).condition || interpret(intent).excluded) return true;
  const narration = quote.replace(/“[^”]*”|"[^"]*"/g," ");
  const reply = quote.match(/[“"]([^“”"]{8,})[”"]/u)?.[1];
  return thwarted(narration) || !reply || !subjectMatch(`Explain ${request[3]}`,reply) ||
    !/\b(?:i|we) (?:mean|plan|intend|need|will|must)\b/i.test(reply) ||
    !["shows","points out"].some(verb => ` ${command(narration)} `.includes(` ${request[1]} ${verb} ${request[2]} `));
}

export function witnessedResult(quote: string, result: string) {
  if (!result || thwarted(quote) || /\b(?:nothing happens|nothing changes|in vain|to no avail)\b/i.test(quote)) return false;
  return quote.split(/(?<=[.!?])\s+|\n+/).some(sentence => sentence.trim() === result.trim());
}

/** For physical effects, only a unique, complete assertion can be cited. A
 * substring after a comma, colon or opening quote loses its governing clause. */
export function assertedEvidence(spoken:string, quote:string) {
  const start = spoken.indexOf(quote);
  if (!quote || start < 0 || start !== spoken.lastIndexOf(quote)) return false;
  const before = spoken.slice(0,start).trimEnd(), after = spoken.slice(start+quote.length);
  // Dialogue can end the previous hero's paragraph. A sentence inside
  // the speech is not evidence of a physical action in the scene.
  const outside=before.replace(/“[^“”]*”|"[^"]*"/g,"");
  if (/[“”"]/.test(outside) || before && !/[.!?][”"]?$/.test(before)) return false;
  if (after && !/^(?:[.!?](?:\s|$)|\s)/.test(after)) return false;
  // A complete observation can end with a quoted inscription. Require a
  // balanced quotation entirely inside the receipt, never a fragment.
  const quotedEnd=/[.!?][”"]$/.test(quote) && !/[“”"]/.test(quote.replace(/“[^“”]*”|"[^"]*"/g,""));
  if (after && !quotedEnd && !/[.!?]$/.test(quote) && !/^[.!?]/.test(after)) return false;
  const lead = outside.trimEnd().split(/(?<=[.!?])\s+/).at(-1) ?? "";
  return !nonEvent(`${lead} ${quote}`) && !/^\s*(?:but|however|instead)\b/i.test(after) &&
    !/(?:^|[.!?])\s*(?:(?:the )?(?:whole |entire |first )?(?:scene|paragraph|sequence)|both events|all of (?:this|that)|this|that|it) (?:is|was|were|are) (?:only |just |all )?(?:a |an )?(?:fiction\w*|imagined|hypothetical|rehearsal|story|dream|simulation)\b/i.test(`${quote} ${after}`) &&
    !/^\s*(?:that|this|it|none of (?:this|that)|neither event) (?:was only|was just|never|did not|actually happens)/i.test(after) &&
    !/\b(?:only (?:with|if)|subject to|provided that|assuming)\b/i.test(quote);
}

export const nonEvent = (text:string) =>
  /\b(?:prediction|hypothetical|rehearsal|painting|script|suppose|imagin\w*|pretend\w*|vision|dream|illustration|simulation|fantasy|depicts?|foresees?|never happened|reads aloud|tells a story|what could happen)\b/i
    .test(text.replace(/\b(?:takes?|hands?|gives?|collects?|returns?|borrows?) (?:the |a )?painting\b/gi,""));

export function confirmsVerb(intent: string, quote: string, actor?: string) {
  const { verb, object } = interpret(actionKey(intent));
  if (!verb || thwarted(quote)) return false;
  const synonyms = verb === "free" ? ["free","release","unfasten"] : verb === "rescue" ? ["rescue","save"] : [verb];
  const target = actionKey(intent).slice(verb.length + 1);
  return quote.replace(/“[^”]*”|"[^"]*"/g, "").split(/[.!?;,\n]|\b(?:and|but|while|then|instead|rather|without)\b/i).some(sentence => {
    const line = words(sentence);
    const start = actor ? line.lastIndexOf(words(actor).at(-1)!) : -1;
    if (actor && (start < 0 || !actorMention(sentence,actor))) return false;
    return line.some((word,i) => i > start && synonyms.some(v => [v,v+"s",v+"es",v+"d",v+"ed"].includes(word)) &&
      !/\b(?:watches|sees|hears|asks|lets|tells|while|as|that|says|reads|imagines|orders|helps)\b/.test(line.slice(start+1,i).join(" ")) &&
      !/^(?:to|will|can|may|should|might|would|must|could|does|did|please|the|a|of|for|about)$/.test(line[i-1] ?? "") &&
      (!actor || line.slice(start+1,i).every(w => /^(?:carefully|finally|firmly|slowly|quickly|gently|successfully)$/.test(w))) &&
      (target ? actionKey(`${verb} ${line.slice(i+1).join(" ")}`) === `${verb} ${target}` ||
        command(line.slice(i+1).join(" ")).startsWith(`${target} `) &&
        /^(?:with|using|until|by|as|in|at|through|to|down|up|hard|free|open|shut|once|twice|firmly|carefully)\b/.test(
          command(line.slice(i+1).join(" ")).slice(target.length+1))
        : !object && i === line.length-1));
  });
}

export function causalResult(intent: string, quote: string, objective: Objective, actor?: string) {
  const selected = objectiveCommand(intent,objective);
  if (!selected || !witnessedResult(quote, objective.result) || nonEvent(quote)) return false;
  const sequence = preparedSequence(intent,objective,actor ?? "");
  if (sequence) return quote === sequence.quote && !!actor;
  const cause = quote.slice(0, quote.indexOf(objective.result));
  // A shared result does not make different controls interchangeable.
  // Require an asserted, independent clause. Stripping the lead-in would turn
  // "Before Ada pulls..." and "In a dream, Ada pulls..." into real actions.
  const assertion = cause.trim();
  if (!quote.trimEnd().endsWith(objective.result) || /[.!?]\s+\S/.test(assertion)) return false;
  const subject = words(actor ?? assertion.match(/^\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*){0,2}(?= )/u)?.[0] ?? "");
  const line = words(assertion);
  const verb = interpret(selected).verb;
  const verbs = /^(free|release|unfasten)$/.test(verb) ? ["free","release","unfasten"] : [verb];
  const performed=matchingCommand(`${verb} ${line.slice(subject.length+1).join(" ")}`,objective.commands);
  // A short part name is interchangeable with a qualified one only when
  // both were authored and no other parent has that part.
  const part=(label:string)=>actionKey(label).match(/^free jammed (\p{L}+) (\p{L}+)$/u)?.[2];
  const short=part(selected) ?? (performed && part(performed));
  const equivalent=performed && short && [selected,performed].some(c=>actionKey(c)===`free ${short}`) &&
    new Set(objective.commands.filter(c=>part(c)===short).map(actionKey)).size===1;
  return !!subject.length && subject.every((word,i) => line[i] === word) &&
    verbs.some(v => [v+"s",v+"es",v+"d",v+"ed"].includes(line[subject.length])) &&
    !/\b(?:dream|vision|imagines?|pretends?|before|unless|hypothetically|would|almost|nearly|halfway|fails?|breaks?|snaps?)\b/i.test(assertion) &&
    !!performed && (performed===selected || !!equivalent) &&
    confirmsVerb(performed, assertion, actor ?? subject.join(" "));
}

export function situatedLook(text:string) {
  if(!/^look (?:near|through) [\p{L} -]+[.!]?$/iu.test(text.trim())) return;
  const line=command(text);
  if (/\b(?:then|or|if|unless|before|after|without|while|instead|my|your|own|not)\b/.test(line)) return;
  const view=line.match(/^look through ((?:[\p{L}-]+ ){0,2}(?:doors?|windows?|gate|arch|opening)) at ([\p{L}-]+(?: [\p{L}-]+){0,2}) and ([\p{L}-]+(?: [\p{L}-]+){0,2})$/u);
  if(view && !/\band\b/.test(view.slice(1).join(" ")) && !/\band (?:open|take|move|press|turn|pull|push|read|cross|enter)\b/.test(line))
    return {kind:"view",place:view[1],first:view[2],second:view[3]};
  const search=line.match(/^look near ([\p{L}-]+(?: [\p{L}-]+){0,3}) for ([\p{L}-]+(?: [\p{L}-]+){0,3})$/u);
  if(search && !/\band\b/.test(line)) return {kind:"search",place:search[1],first:search[2]};
}

export function inspectionResult(intent: string, quote: string): boolean {
  if (!/^(?:inspect|investigate|check|examine|search|study|read|look)$/.test(interpret(intent).verb)) return true;
  const look=situatedLook(intent);
  if(look && !/[“”"]/.test(quote)) {
    const [attempt,finding]=quote.split(/(?<=[.!?])\s+/);
    if(finding && command(attempt).replace(/^(?:\p{L}+ )(?:and \p{L}+ )?looks? /u,"look ")===command(intent) &&
        !nonEvent(finding) && !thwarted(finding)) {
      const detail=command(finding);
      if(look.second && [look.first,look.second].some((a,i)=>new RegExp(
        `^${a} (?:blocks?|obscures?|hides?|stands? in front of|stands? between ${look.place} and) ${i ? look.first : look.second}$`,"u").test(detail))) return true;
      if(look.kind==="search" && new RegExp(`^${look.first} (?:lies?|rests?|glitters?|sparkles?|is scattered) (?:near|by|beside|under) ${look.place}$`,"u").test(detail)) return true;
    }
  }
  const target = command(intent).replace(/^look (?:more )?(?:closely|carefully) at /,"look at ")
    .replace(/ (?:more )?(?:closely|carefully)$/,"").replace(/^look for (?:marks|traces|stains|scratches|clues|signs of wear) on /,"inspect ")
    .replace(/^\w+ (?:at |under |inside |over |around )?/,"").split(/ (?:for|with|and|to|before|beside|next to) /)[0];
  const subject = words(target).at(-1);
  const evidence = command(quote);
  const modifier = target.match(/\b(north|south|west|east|left|right|middle|upper|lower|first|second|third|red|blue|green|silver|gold|brass|emergency|ordinary)\b/);
  if (modifier) {
    const [owner,part] = target.split(" s ");
    // In "the fountain's dry upper glass", dry describes the same part.
    // Bind the observation to that owner before inspecting its predicate.
    if (part && subject && /^[\p{L} ]+$/u.test(owner) && part === `${modifier[0]} ${subject}`) {
      const surface = `(?:${owner} s (?:dry |wet |dusty |worn |stained |cracked )?${part}|${part} (?:of|on) ${owner})`;
      const trace = "(?:stains?|marks?|scratches|cracks?|traces?|residue|inscriptions?)";
      const feature = new RegExp(`\\b${surface} (?:bears?|shows?|has|carries|is marked by) (?:[\\p{L}]+ ){0,5}${trace}\\b`,"u");
      const observed = new RegExp(`\\b(?:finds|notices|spots|sees|discovers) (?:[\\p{L}]+ ){0,5}${trace} (?:on|across|along|in) ${surface}\\b`,"u");
      if (quote.split(/[.!?;,]/).some(line => (feature.test(command(line)) || observed.test(command(line))) &&
          !/\b(?:could|might|may|would|whether|if|imagine|imagines|perhaps)\b/i.test(line))) return true;
    }
    // A simple inspection immediately followed by "Its rim ..." has
    // exactly one referent. Keep comparisons and nearby objects separate.
    const pair=quote.match(/^([\p{L} ’'-]+)\. +(Its [\p{L} ’'-]+)[.!]$/u);
    if (pair && !interpret(intent).clarify && !nonEvent(quote) && !thwarted(pair[1]) &&
        !/\b(?:perhaps|may|might|could|would|if|seems?|appears?|but|while|beside|near|and|or)\b/i.test(pair[2]) &&
        /^(?:inspect|examine|check|study) [\p{L} -]+$/u.test(command(intent)) &&
        !/\b(?:and|or|beside|near|with|for|before|after|on|under|by)\b/.test(target) &&
        command(pair[1]).match(/^\p{L}+(?: and \p{L}+)? (?:examines?|inspects?|checks?|study|studies) (.+?)(?: (?:more )?(?:closely|carefully))?$/u)?.[1]===target &&
        /^Its [\p{L}-]+ (?:has|bears|shows|is) [\p{L} -]+$/u.test(pair[2])) return true;
    const relevant = quote.split(/(?<=[.!?;])\s+|,\s*(?:but|while|whereas)\s+/i)
      .filter(line => {
        const claim = ` ${command(line)} `;
        return claim.includes(` ${target} `) || part && target === `${owner} s ${part}` &&
          ["of","on","at"].some(prep => claim.includes(` ${part} ${prep} ${owner} `));
      });
    if (!relevant.length) return false;
    // Do not borrow a different door's condition from the next sentence.
    if (relevant.join(" ") !== quote) return relevant.some(line => inspectionResult(intent,line));
    if (words(quote).filter(w => w === subject).length > 1 &&
        words(quote).some(w => w !== modifier[0] && /^(north|south|west|east|left|right|middle|upper|lower|first|second|third)$/.test(w))) return false;
  }
  if (subject && /^(?:inspect|examine|check|study|read) [\p{L} -]+$/u.test(command(intent)) &&
      !interpret(intent).clarify && !/\b(?:it|them|this|that|here|around)\b/.test(target)) {
    const mentions = ` ${evidence} `.includes(` ${subject} `);
    if (!mentions && !subjectMatch(intent,quote)) return false;
    if (mentions && !` ${evidence.replace(/\b(?:beside|near|past|beyond|next to) [\p{L} ]+/gu,"")} `.includes(` ${subject} `)) return false;
    if (new RegExp(`\\b(?:sees|spots|notices|finds) (?:[\\p{L}]+ ){0,3}${subject}$`,"u").test(evidence) &&
        !new RegExp(`\\b(?:tracks|marks|residue|scratches|stains|traces) (?:in|on|across|along) ${subject}$`,"u").test(evidence) &&
        !/\b(?:broken|locked|barred|empty|sealed|frayed|open|closed|hidden)\b/.test(evidence)) return false;
  }
  const observation = evidence.replace(interpret(intent).object, "");
  // A comparison can rule out a cause without a perception verb. Require
  // both the inspected target and a detail carried into the conclusion.
  if (subject && !modifier && !interpret(intent).clarify && !/[“”"]/.test(quote)) {
    const [attempt,finding]=quote.split(/(?<=[.!?])\s+/);
    if (finding && ` ${command(attempt)} `.includes(` ${target} `) &&
        /\b(?:compare|compares|comparing)\b/i.test(attempt) &&
        /\b(?:confirming|showing|proving) that .+ (?:is not|isn['’]t|was not|wasn['’]t) (?:caused by|due to|from)\b/i.test(finding) &&
        !nonEvent(quote) && !thwarted(attempt) && !/\b(?:if|perhaps|may|could|might|would|whether|without)\b/i.test(finding)) {
      const detail=command(finding).split(" ")[0];
      if (detail.length>2 && ` ${command(attempt)} `.includes(` ${detail} `)) return true;
    }
  }
  // A record can answer a search by omission. Tie the entry or explicit
  // absence to the inspected record, not a bystander's speculation.
  if (subject && !modifier && /\b(?:entries|record|entry|records|list|copy|ledger|register|tally)\b/.test(command(intent)) &&
      quote.split(/(?<=[.!?])\s+/).some(sentence=>{
        const line=command(sentence);
        return ` ${line} `.includes(` ${subject} `) && !/[“”"]|\b(?:if|could|might|would|whether|perhaps|claims?|says?)\b/i.test(sentence) &&
          /\b(?:lists?|records?|shows?|names?|contains?|notes?) no \p{L}+|\bno (?:[\p{L}]+ ){1,4}(?:is|was|are|were) (?:entered|listed|named|recorded|written)\b/u.test(line);
      })) return true;
  // A traced route or an observed orientation is a concrete finding even
  // when the narrator omits a perception verb. Require the inspected part.
  if (subject && !modifier && quote.split(/(?<=[.!?])\s+/).some(sentence=>{
    const trace=command(sentence).match(/^(?:you|[\p{L}]+) (?:follow|follows|trace|traces) ([\p{L} -]+) s (?:marks|tracks|scratches|trail) to [\p{L} -]+$/u);
    return trace?.[1].split(" ").at(-1)===subject && !nonEvent(sentence) && !thwarted(sentence);
  })) return true;
  const component=command(intent).match(/ and its (\p{L}+)$/u)?.[1];
  if (component && subject && !modifier && quote.split(/(?<=[.!?])\s+/).some(sentence=>{
    const line=command(sentence);
    return !nonEvent(sentence) && !thwarted(sentence) &&
      (new RegExp(`\\b${component} faces (?:away from|toward|towards) [\\p{L}]+`,"u").test(line) ||
       ` ${line} `.includes(` ${subject} `) && /\btraces [\p{L} ]+ from [\p{L} ]+ (?:to|toward|towards) \p{L}+/u.test(line));
  })) return true;
  if (/\b(?:labels?|lists?|identifies|names|indicates|distinguishes|rules out|matches|points to|explains|confirms|reveals|records|reads|shows)\b/.test(observation)
      && subjectMatch(intent,quote) && words(observation).length >= 5) return true;
  if (/^(?:\p{L}+ ){0,4}(?:examines?|inspects?|checks?|searches|studies|looks?|reads?)\s*(?:at|under|over|carefully)?\s*$/u.test(observation)) return false;
  return /\b(?:finds?|found|notices?|spots?|sees?|discovers?|reveals?|shows?|learns?|hears?|reads?|detects?|identifies|realizes?|confirms?|observes?|uncovers?|conceals?|hidden|tucked|lies|rests?|hangs?|wedged|unobstructed|clear|usable|nothing|no sign|visible|marked|written|carved|locked|barred|sealed|empty|missing|frayed|intact|broken|opens?|closed|says?|answers?|tells?)\b/i
    .test(observation) || /\b(?:examines?|inspects?|checks?|searches|studies|looks?)\b/i.test(observation) && /\b(?:is|are|has|have|hold|holds|worn|keeps?|runs?|leads?|there|beneath|under)\b/i
    .test(observation);
}

// A direction describes the approach to the fastening, not a second
// destination. Keep the complete object and attachment point verbatim.
export function fasteningPassage(intent:string,actor:string) {
  const match=intent.trim().match(/^approach from (the (?:side|left|right)|above|below|behind) and (secure|brace) (the [\p{L}-]+(?: [\p{L}-]+){0,2} against (?:its|the) [\p{L}-]+(?: [\p{L}-]+)?)[.!]?$/iu);
  if (!match || !actor || /\b(?:if|unless|when|or|then|without|not|and|before|after|until|instead|while|using|with|to)\b/i.test(match[3])) return;
  return `${actor} approaches from ${match[1]} and ${match[2].toLowerCase()}s ${match[3]}.`;
}

// "Ada approaches the beam from behind and braces it" binds both verbs
// to one hero and one object. Do not resolve a pronoun across sentences.
export function approachedFastening(intent:string,actor:string,quote:string) {
  if (!actor || !quote.startsWith(`${actor} approaches `)) return false;
  const named=intent.startsWith(`${actor} approaches `);
  const request=(named ? intent.slice(actor.length+1) : intent).trim()
    .match(/^(approach(?:es)?) from (the (?:side|left|right)|above|below|behind) and (secure|brace)(s?) (the (?:[\p{L}-]+ ){0,2}[\p{L}-]+)[.!]?$/iu);
  if (!request || named!==!!request[4] || named!==request[1].toLowerCase().endsWith("es") ||
      /\b(?:if|unless|when|or|then|without|not|and|before|after|until|instead|while|using|with|to|from|against)\b/i.test(request[5])) return false;
  const expected=`${actor} approaches ${request[5]} from ${request[2]} and ${request[3]}s it`;
  return quote.startsWith(expected) && /^(?: (?:above|below|beside|under) the [\p{L}-]+)?[.!]$/u.test(quote.slice(expected.length));
}

// A negative visual finding can answer a search for clues without repeating
// "inspects". Only bind an immediate observation to a single caught object.
export function caughtObjectFinding(intent:string,quote:string,actor:string) {
  const request=intent.match(/^(?:I )?catch and (?:inspect|examine) (an? [\p{L} -]+) for clues[.!]?$/iu);
  if(!request || interpret(request[1]).clarify || /\b(?:with|from|in|on|at|by|to|for)\b/i.test(request[1])) return false;
  const [caught,finding,...extra]=quote.split(/(?<=[.!?])\s+/);
  const start=`${actor} catches ${request[1]}`;
  if(!caught.startsWith(start) || !finding || extra.length ||
      !/^(?: before it [\p{L} -]+)?[.!]$/iu.test(caught.slice(start.length)) ||
      /\b(?:and|or|instead|if|unless|without)\b/i.test(caught)) return false;
  return /^Its [\p{L}-]+ is [\p{L}-]+,? but (?:it )?(?:gives|shows|offers|reveals) no (?:clear )?(?:clues?|indication|signs?)(?: (?:of|about|as to) [\p{L} ’'-]+)?[.!]$/iu.test(finding) &&
    !/\b(?:and|or|if|unless|instead|then)\b/i.test(finding);
}

export function completedIntent(intent: string, quote: string, actor: string) {
  intent=directRequest(intent);
  // A witness can describe a failure in the past without negating the
  // speaker's arrival or the fact that the player received an answer.
  const reply=quote.match(/[“"]([^“”"]{8,})[”"]\s*$/u);
  if (reply && !interpret(intent).condition && !interpret(intent).excluded) {
    const lead=quote.slice(0,reply.index);
    const request=command(intent);
    const name=command(actor);
    if (!thwarted(lead) && !nonEvent(lead) && !/[“”"]/.test(lead)) {
      // Credit an exact display and question even when the witness replies
      // negatively. Neither step claims a transfer or proves the answer.
      const display=lead.trim().match(/^(\p{L}+)(?: and (\p{L}+))? (shows?) (\p{L}+) (the [\p{L} -]+?) and (asks?) ((?:what|why|where|who|how|when) [\p{L} -]+)\. \4 (?:says|answers|replies),$/iu);
      if (display && [display[1],display[2]].some(n=>n && keyOf(n)===keyOf(actor)) &&
          keyOf(display[3])===(display[2] ? "show" : "shows") && keyOf(display[6])===(display[2] ? "ask" : "asks") &&
          !/\b(?:and|then|instead|before|unless|if)\b/i.test(`${display[5]} ${display[7]}`) &&
          (request===command(`show ${display[4]} ${display[5]}`) || request===command(`ask ${display[7]}`))) return true;
      const [opening,question,...extra]=command(lead).split(" asks ");
      const subject=opening.endsWith(" and") ? opening.slice(0,-4) :
        opening.endsWith(` ${name}`) ? opening.slice(0,-name.length-1) : "";
      if (!extra.length && subject.startsWith(`${name} `) && !/\b(?:and|then|instead|before)\b/.test(subject) &&
          /^(?:approaches|listens to) /.test(subject.slice(name.length+1)) &&
          /\b(?:says|answers|replies)$/.test(question ?? "")) {
        const first=subject.slice(name.length+1).replace(/^approaches /,"approach ").replace(/^listens /,"listen ");
        if (request===first) return true;
        const topic=request.replace(/^ask whether (?:they|he|she) (?:have|has) (?:seen|heard about) /,"ask about ");
        if (/^ask (?:what|whether|why|where|who|how|when|about) /.test(topic) &&
            question.startsWith(`${topic.slice(4)} `)) return true;
      }
      if (/^join [\p{L} ]+$/u.test(request) && command(lead).startsWith(`${name} joins ${request.slice(5)} `)) return true;
      if (/^ask [\p{L} ]+$/u.test(request) && ` ${command(lead)} `.includes(` ${name} asks ${request.slice(4)} `) &&
          /\b(?:says|answers|replies)\W*$/i.test(lead)) return true;
    }
  }
  if (thwarted(quote) || !actorMention(quote,actor) || !subjectMatch(intent,quote)) return false;
  if (/^(rescue|free|open|unlock|repair|pull|return|deliver|save|release|close|destroy|cut|brace|secure|attach|tie|place|press)$/.test(interpret(actionKey(intent)).verb))
    return confirmsVerb(intent,quote,actor);
  return inspectionResult(intent,quote);
}

/** Simulation audit only. A prerequisite isn't a claim that it happened.
 * Inspect each occurrence so a later assertion still triggers the audit. */
export function prematureEndingClaim(text:string) {
  for (const match of text.matchAll(/\b(town is saved|guardians (?:are )?defeated|quest (?:is )?complete|heroes win)\b/gi)) {
    if (!/\buntil (?:the )?$/i.test(text.slice(0,match.index))) return true;
  }
  return false;
}

/** Nearby sentences describing the same state, not comparisons or changed values. */
export function repeatedState(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const states = sentences.map(s => command(s.split(",")[0]).match(/\b([\p{L}]+) (?:is |stays |remains |still |lies |stands )*(unprimed|primed|shut|closed|open|locked|broken|silent|empty|unchanged)$/u));
  return sentences.some((s,i) => i > 0 && (command(s) === command(sentences[i-1]) && words(s).length >= 4 ||
    states[i] && states[i]?.[1] === states[i-1]?.[1] && states[i]?.[2] === states[i-1]?.[2] &&
    !/\b(?:not|never|no longer|was|before|if|unless)\b/i.test(`${sentences[i-1]} ${s}`)));
}

export function completed(round: SkillCheckRound, index: number, status: string) {
  const action = round.actions[index];
  if (!action || !["resolved", "success"].includes(status)) return false;
  const roll = round.results.find(r => r.playerId === action.playerId);
  return roll ? roll.success === true : !action.plannedCheck;
}
