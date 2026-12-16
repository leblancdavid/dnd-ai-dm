import type { CampaignPlan } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { keyOf } from "./story-state";
import { command, interpret } from "./story-intent";

type Puzzle = NonNullable<CampaignPlan["preparation"]>["puzzles"][number];
type Event = NonNullable<StoryUpdate["puzzle"]>;
const terms = (text: string) => keyOf(text).match(/[\p{L}\p{N}]+/gu)?.filter((word) =>
  !/^(the|an?|to|by|on|with|use|using|it|and|of|at|is|for|in|that|this|from|when|you|your|as|into)$/.test(word)) ?? [];
const overlaps = (left: string, right: string) => terms(left).some((term) => terms(right).includes(term));

function selected(action: string, intent: string) {
  const parsed = interpret(intent);
  if (parsed.clarify) return false;
  const label = command(action);
  const target = parsed.destination ?? parsed.object;
  if (terms(action).length === 1) {
    if (parsed.destination && !/^(peg|dial|switch|lever|slider|pointer|wheel|marker)$/.test(parsed.object)) return false;
    if (!parsed.destination && !/\b(mark|setting|button|symbol|lever|slot|dial|wheel)\b/.test(target)) return false;
    return /^(slide|move|push|pull|set|turn|try|press|match|select|choose)$/.test(parsed.verb) &&
      target.replace(/ instead$/, "").replace(/ (mark|setting|button|symbol|lever|slot|dial|wheel)$/, "") === label;
  }
  return command(intent) === label || (/^(slide|move|push|pull|set|turn|try|press|open|release|match|select|choose|follow|compare|nudge|signal|find|identify|sing|check)$/.test(parsed.verb) &&
    (target === label || terms(action).every(word => terms(intent).includes(word))));
}

/** A priced alternative needs an explicit commitment mentioning the specific cost.
 * A future consequence ("after …") is distinct from a condition on the choice. */
function acceptsBypass(intent: string, action: string, cost: string) {
  const [request, price, extra] = intent.split(/\b(?:accept|accepting|pay|paying)\b/i);
  if (!price || extra !== undefined) return false;
  if (interpret(intent).excluded || /[?;"“”‘’']/.test(intent)) return false;
  const choice = request.trim().replace(/(?:\s+and|,|\.)\s*(?:I|we)?$/i, "").trim();
  const label = command(action);
  // A later use is not a present activation. Only bind a separate commitment
  // clause when it names the prepared alternative, not an unrelated action.
  const commitment = choice.match(/^bypass ([\w ]+)\. leave ([\w ]+) and commit to using ([\w ]+?)(?: after [\w]+)?$/i);
  if (commitment) {
    if (interpret(commitment[1]).clarify || interpret(commitment[2]).clarify ||
        interpret(commitment[3]).clarify || label !== `bypass with ${command(commitment[3])}`) return false;
  } else if (interpret(choice).clarify || command(choice) !== label) return false;
  if (command(price) === command(cost)) return true;
  const payment = command(price);
  if (interpret(price).clarify || /[.!]\s*\S/.test(price)) return false;
  const affected = payment.match(/^cost to (.+)$/)?.[1];
  if (affected) return terms(affected).length >= 2 && command(cost).endsWith(` ${affected}`);
  // Allow a shortened description of the actual harm ("flooding the mill yard").
  const harm = payment.replace(/^(\w+)ing /, "$1 ");
  return terms(harm).length >= 3 && command(cost).endsWith(` ${harm}`);
}

/** Recognize only explicit, unambiguous choices. Observations and creative
 * methods still go through normal adjudication. */
export function preparedMove(plan: CampaignPlan | null, areaId: string | null, intent: string,
  settled: Set<number>, mechanisms: { index: number; completedSteps?: number }[] = []) {
  if (!areaId || !plan?.preparation) return;
  const candidates: Event[] = [];
  plan.preparation.puzzles.forEach((puzzle, index) => {
    if (puzzle.areaId !== areaId || settled.has(index)) return;
    const at = mechanisms.find((item) => item.index === index)?.completedSteps ?? 0;
    puzzle.mechanics?.moves?.forEach((move, i) => {
      if (move.at !== at) return;
      const bypass = move.effect === "bypass";
      if (bypass ? !acceptsBypass(intent, move.action, move.response) : !selected(move.action, intent)) return;
      const kind = bypass ? "bypassed" : move.effect === "advance" ? at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress"
        : move.effect === "test" ? "test" : "progress";
      const result: Event = { index, moves: [i], kind, quote: move.response, ...(bypass && { cost: move.response }) };
      if (!puzzleTransition(puzzle, at, result, [intent])) candidates.push(result);
    });
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** A bounded, ordered graph. A test loops; reset returns to zero. Every ordinary
 * state must be reachable without first knowing a later state's answer. */
export function puzzlePlanError(puzzle: Puzzle, young = false) {
  const { steps, moves } = puzzle.mechanics ?? {};
  if (!steps?.length || !moves?.length || steps.length > (young ? 2 : 4)) return "Supply age-appropriate steps and moves.";
  if (!puzzle.mechanics?.orientation || /\b(?:as shown|see (?:the )?(?:image|picture)|shown (?:above|below)|click here)\b/i.test(
    `${puzzle.setup} ${puzzle.clues} ${puzzle.mechanics.orientation}`))
    return "Describe all visual evidence in words.";
  if (moves.some((move) => move.at >= steps.length)) return "A move references an unreachable state.";
  const proof = puzzle.mechanics.proof;
  if (proof && !`${puzzle.mechanics.orientation} ${puzzle.clues}`.includes(proof.evidence))
    return "The spoken evidence must contain the distinguishing observation.";
  let evidence = `${puzzle.setup} ${puzzle.clues}`;
  for (const [i, step] of steps.entries()) {
    const local = moves.filter((move) => move.at === i);
    const advance = local.filter((move) => move.effect === "advance");
    const hints = `${puzzle.hints?.notice ?? ""} ${puzzle.hints?.compare ?? ""}`;
    if (advance.some(m => hints.split(/[.?!]/).some(s => command(s) === command(m.action) ||
        /\b(?:answer is|choose|solution is|correct mark is)\b/i.test(s) && command(s).endsWith(command(m.action)))))
      return "A hint gives away the winning move; point to contrasting evidence instead.";
    if (advance.length !== 1 || !overlaps(advance[0].action, step) || !overlaps(advance[0].action, evidence))
      return `Step ${i} needs one matching advance supported by earlier spoken evidence.`;
    if (!local.some((move) => move.effect === "test") ||
        new Set(local.map((move) => keyOf(move.action))).size !== local.length ||
        new Set(local.map((move) => keyOf(move.response))).size !== local.length)
      return `Step ${i} needs distinct actions and feedback including a reversible test.`;
    evidence += ` ${advance[0].response}`;
  }
  if (!moves.some((move) => move.effect === "bypass")) return "Prepare a bypass and observable cost.";
  return null;
}

export function puzzleTransition(puzzle: Puzzle, start: number, event: Event, intents: string[]) {
  const { moves, steps, rule, bypassCost, alternative } = puzzle.mechanics!;
  if (!moves || !steps) return null;
  if (!event.moves?.length) {
    if (event.kind === "clue" && !event.steps && !event.reset) return null;
    const proof = puzzle.mechanics?.proof;
    const method = event.alternative;
    if (event.kind === "solved" && method && !event.steps && !interpret(method).excluded && !interpret(method).condition &&
        intents.some(intent => !interpret(intent).clarify &&
          !/^(look|ask|inspect|read|say|describe|think|examine|watch|study|notice|discuss)$/.test(interpret(intent).verb) &&
          (proof ? proof.requirements.every(group => group.some(term => terms(intent).includes(keyOf(term)) && terms(method).includes(keyOf(term))))
            : terms(alternative).filter(term => terms(intent).includes(term) && terms(method).includes(term)).length >= 2)) &&
        (proof ? event.quote === proof.result : overlaps(event.quote, `${rule} ${steps.join(" ")}`))) return null;
    return "Use the local move indices or quote an attempted alternative that meets the prepared rule.";
  }
  let at = start;
  let kind: Event["kind"] = "test";
  const advanced: number[] = [];
  const answers: string[] = [];
  for (const index of event.moves) {
    const move = moves[index];
    if (!move || move.at !== at || kind === "bypassed" || kind === "solved") return `Choose an available move at step ${at}.`;
    // A common noun ("peg") cannot override the chosen setting ("fish").
    const competing = moves.filter((other) => other.at === at && other !== move);
    if (!intents.some((intent) => {
      const words = new Set(terms(intent));
      const score = (action: string) => terms(action).filter((word) => words.has(word)).length;
      const match = score(move.action);
      const choice = move.effect === "bypass"
        ? acceptsBypass(intent, move.action, move.response)
        : selected(move.action, intent);
      return choice && match > 0 && competing.every((other) => score(other.action) < match);
    })) return "Use the specific move attempted. Ask for clarification if the setting is ambiguous.";
    answers.push(move.response);
    if (move.effect === "advance") {
      advanced.push(at++);
      kind = at === steps.length ? "solved" : "progress";
    } else if (move.effect === "bypass") {
      if (!event.cost || !overlaps(event.cost, bypassCost) || !event.cost.includes(move.response)) return "Quote the prepared bypass consequence.";
      kind = "bypassed";
    } else if (move.effect === "reset") {
      if (event.moves.length !== 1) return "Resolve a reset on its own.";
      at = 0;
      kind = "progress";
    }
  }
  if (kind !== event.kind || answers.some((answer) => !event.quote.includes(answer)))
    return `Record ${kind} and narrate the exact responses: ${answers.join(" ")}`;
  // Only the server sets the resulting physical position.
  event.steps = advanced.length ? advanced : undefined;
  event.reset = at < start;
  return null;
}
