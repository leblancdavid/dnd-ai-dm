import type { SkillCheckRound } from "@dnd/shared";

export const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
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

/** A direction for the narrator, not authorization for a state change or a free success. */
export function followThrough(text: string) {
  // Declining a distraction is not a condition on the action that follows.
  const request = text.replace(/^(?:(?:i|we) )?(?:ignore|leave aside|set aside) [^.!?;,]+?\s+and\s+/i, "");
  const action = interpret(request);
  if (action.clarify) return;
  if (/^(check|inspect|investigate|examine|search|watch|look|study|listen|read)$/.test(action.verb))
    return "Observe now. Include safe approach and one concrete finding, its significance and a remaining uncertainty. Don't stop at setting out or ask how to look. If access is actually blocked, show the obstruction and what is observable from here.";
  if (/^(help|assist|aid|rescue|comfort|warn)$/.test(action.verb))
    return "Give immediate, ordinary aid within reach. Show the recipient's response and what improves. For real danger, reveal the specific risk first and stop before committing to it. Do not ask for a method when simple help suffices.";
  if (/^(collect|take|retrieve|pick|accept|return|deliver|bring)$/.test(action.verb))
    return "Complete the handoff if available and authorized. Show where the item ends up; record possession in world. Otherwise give the concrete obstacle.";
  if (/^(ask|tell|talk|speak|greet|thank|offer)$/.test(action.verb))
    return "Let the other person answer in their own voice. Give a useful answer or a specific reason to withhold it, grounded in their knowledge and obligations.";
}

export function subjectMatch(intent: string, quote: string) {
  const stems = (s: string) => words(s).filter(w => w.length > 2 &&
    !/^(the|with|for|into|that|this|and|from|our|their|his|her|try|use|look|inspect|check|search|ask|under|same)$/.test(w))
    .map(w => w.replace(/(?:es|s|ing|ed)$/, ""));
  const objects = stems(interpret(intent).object);
  const result = stems(quote);
  return !objects.length || objects.some(w => result.includes(w));
}

export function completed(round: SkillCheckRound, index: number, status: string) {
  const action = round.actions[index];
  if (!action || !["resolved", "success"].includes(status)) return false;
  const roll = round.results.find(r => r.playerId === action.playerId);
  return roll ? roll.success === true : !action.plannedCheck;
}
