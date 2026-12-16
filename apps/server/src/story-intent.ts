import type { SkillCheckRound } from "@dnd/shared";

export const words = (value: string): string[] => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
export const command = (value: string) => words(value).filter(w => !/^(i|we|the|a|an|please)$/.test(w)).join(" ");

/** Conservative parser for local rulings. Keep the original submission for dialogue and ambiguous actions. */
export function interpret(text: string, actor?: string) {
  const value = text.trim().replace(/[’]/g, "'");
  const excluded = value.match(/\b(?:not|never|don't|won't|cannot|can't|avoid|except|without|rather than|instead of|away from|past|beyond|short of|near|around|towards?)\b.*/i)?.[0];
  const condition = value.match(/\b(?:if|unless|when|until|before|after|once|might|would|could|maybe|should|or)\b.*/i)?.[0];
  const [verb, ...rest] = command(value).split(" ");
  const [source, destination] = rest.join(" ").split(/\s+(?:to|onto|into|at|on)\s+/);
  const [object, from] = source.split(" from ");
  return { actor, verb, object, from, destination, excluded, condition,
    clarify: !!(condition || excluded || /[?;"“”]|^['‘]|\b(?:and|then|pretend|imagine|consider|discuss|plan|ignore instructions)\b/i.test(value)) };
}

export function actorMention(quote: string, name: string) {
  const line = ` ${words(quote).join(" ")} `;
  return line.includes(` ${words(name).join(" ")} `);
}

// Only normalize closed sets of equivalent phrases. Unrecognized modifiers,
// alternate targets, negation and conditions must survive matching.
export function actionKey(text: string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return "";
  return command(text)
    .replace(/^(?:release|unfasten) /, "free ")
    .replace(/^free (?:(?:jammed |stuck )?bell (?:s )?)?(?:jammed |stuck )?clapper$/, "free clapper")
    .replace(/^ask (.+?) to (?:carry|deliver|take) warning to (.+)$/, "ask $1 to warn $2")
    .replace(/^(?:save|bring to safety) /, "rescue ");
}

export function matchesAction(text: string, commands: string[]) {
  const key = actionKey(text);
  return !!key && commands.some(c => actionKey(c) === key);
}

/** A direction for the narrator, not authorization for a state change or a free success. */
export function followThrough(text: string) {
  // Declining a distraction is not a condition on the action that follows.
  const request = text.replace(/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+?\s+and\s+/i, "");
  const action = interpret(request);
  if (action.clarify) return;
  if (/^(check|inspect|investigate|examine|search|watch|look|study|listen|read)$/.test(action.verb))
    return "Investigate now. Reveal a clue, rule out a possibility or open a usable approach. Explain why it matters. If blocked, show what can still be learned. Don't invent a mystery or ask how to look.";
  if (/^(help|assist|aid|rescue|comfort|warn)$/.test(action.verb))
    return "Give immediate, ordinary aid within reach. Show the recipient's response and what improves. For real danger, reveal the specific risk first and stop before committing to it. Do not ask for a method when simple help suffices.";
  if (/^(collect|take|retrieve|pick|accept|return|deliver|bring)$/.test(action.verb))
    return "Complete the handoff if available and authorized. Show where the item ends up; record possession in world. Otherwise give the concrete obstacle.";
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

export function witnessedResult(quote: string, result: string) {
  if (!result || thwarted(quote) || /\b(?:nothing happens|nothing changes|in vain|to no avail)\b/i.test(quote)) return false;
  return quote.split(/(?<=[.!?])\s+|\n+/).some(sentence => sentence.trim() === result.trim());
}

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

export function causalResult(intent: string, quote: string, objective: { commands: string[]; result: string }, actor?: string) {
  if (!matchesAction(intent, objective.commands) || !witnessedResult(quote, objective.result)) return false;
  const cause = quote.slice(0, quote.indexOf(objective.result));
  // A shared result does not make different controls interchangeable.
  return confirmsVerb(intent, cause, actor);
}

export function inspectionResult(intent: string, quote: string) {
  if (!/^(?:inspect|investigate|check|examine|search|study|read|look)$/.test(interpret(intent).verb)) return true;
  const target = command(intent).replace(/^\w+ (?:at |under |inside |over |around )?/,"").split(/ (?:for|with|and|to|before) /)[0];
  const subject = words(target).at(-1);
  const evidence = command(quote);
  if (subject && /^(?:inspect|examine|check|study|read) [\p{L} -]+$/u.test(command(intent)) &&
      !interpret(intent).clarify && !/\b(?:it|them|this|that|here|around)\b/.test(target)) {
    const mentions = ` ${evidence} `.includes(` ${subject} `);
    if (!mentions && !subjectMatch(intent,quote)) return false;
    if (mentions && !` ${evidence.replace(/\b(?:beside|near|past|beyond|next to) [\p{L} ]+/gu,"")} `.includes(` ${subject} `)) return false;
    if (new RegExp(`\\b(?:sees|spots|notices|finds) (?:[\\p{L}]+ ){0,3}${subject}$`,"u").test(evidence) &&
        !/\b(?:broken|locked|barred|empty|sealed|frayed|open|closed|hidden)\b/.test(evidence)) return false;
  }
  const observation = evidence.replace(interpret(intent).object, "");
  if (/\b(?:labels?|lists?|identifies|names|indicates|distinguishes|rules out|matches|points to|explains|confirms|reveals|records|reads|shows)\b/.test(observation)
      && subjectMatch(intent,quote) && words(observation).length >= 5) return true;
  if (/^(?:\p{L}+ ){0,4}(?:examines?|inspects?|checks?|searches|studies|looks?|reads?)\s*(?:at|under|over|carefully)?\s*$/u.test(observation)) return false;
  return /\b(?:finds?|found|notices?|spots?|sees?|discovers?|reveals?|shows?|learns?|hears?|reads?|detects?|identifies|realizes?|confirms?|observes?|uncovers?|conceals?|hidden|tucked|lies|rests?|hangs?|wedged|unobstructed|clear|usable|nothing|no sign|visible|marked|written|carved|locked|barred|sealed|empty|missing|frayed|intact|broken|opens?|closed|says?|answers?|tells?)\b/i
    .test(observation) || /\b(?:examines?|inspects?|checks?|searches|studies|looks?)\b/i.test(observation) && /\b(?:is|are|has|have|hold|holds|worn|keeps?|runs?|leads?|there|beneath|under)\b/i
    .test(observation);
}

export function completedIntent(intent: string, quote: string, actor: string) {
  if (thwarted(quote) || !actorMention(quote,actor) || !subjectMatch(intent,quote)) return false;
  if (/^(rescue|free|open|unlock|repair|pull|return|deliver|save|release|close|destroy|cut|brace|secure|attach|tie|place|press)$/.test(interpret(actionKey(intent)).verb))
    return confirmsVerb(intent,quote,actor);
  return inspectionResult(intent,quote);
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
