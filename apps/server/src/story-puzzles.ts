import type { CampaignPlan } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { keyOf } from "./story-state";

type Puzzle = NonNullable<CampaignPlan["preparation"]>["puzzles"][number];
type Event = NonNullable<StoryUpdate["puzzle"]>;
const terms = (text: string) => keyOf(text).match(/[\p{L}\p{N}]+/gu)?.filter((word) =>
  !/^(the|an?|to|by|on|with|use|using|it|and|of|at|is|for|in|that|this|from|when|you|your|as|into)$/.test(word)) ?? [];
const overlaps = (left: string, right: string) => terms(left).some((term) => terms(right).includes(term));

/** Recognize only an explicit, unambiguous manipulation. Observations and creative
 * methods still go through normal adjudication. Never choose a bypass for a player. */
export function preparedMove(plan: CampaignPlan | null, areaId: string | null, intent: string,
  settled: Set<number>, mechanisms: { index: number; completedSteps?: number }[] = []) {
  if (!areaId || !plan?.preparation || /\?|\b(?:not|don't|never|if|unless|or|then|instead of|without|before|after|and|catch)\b/i.test(intent) ||
      !/^(?:(?:I|we)\s+)?(?:slide|move|push|pull|set|turn|try|press|open|release|match|select|choose)\b/i.test(intent)) return;
  const words = new Set(terms(intent));
  const candidates: Event[] = [];
  plan.preparation.puzzles.forEach((puzzle, index) => {
    if (puzzle.areaId !== areaId || settled.has(index)) return;
    const at = mechanisms.find((item) => item.index === index)?.completedSteps ?? 0;
    puzzle.mechanics?.moves?.forEach((move, i) => {
      const required = terms(move.action);
      if (move.at !== at || move.effect === "bypass" || !required.every((word) => words.has(word))) return;
      if (required.length === 1 && !/\b(?:mark|peg|setting|button|switch|symbol|lever|slot|dial|wheel)\b/i.test(intent)) return;
      const kind = move.effect === "advance" ? at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress"
        : move.effect === "test" ? "test" : "progress";
      const result: Event = { index, moves: [i], kind, quote: move.response };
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
  let evidence = `${puzzle.setup} ${puzzle.clues}`;
  for (const [i, step] of steps.entries()) {
    const local = moves.filter((move) => move.at === i);
    const advance = local.filter((move) => move.effect === "advance");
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
    if (event.kind === "solved" && event.alternative && !event.steps && intents.some((intent) => overlaps(intent, event.alternative!)) &&
        overlaps(event.alternative, `${rule} ${alternative} ${steps.join(" ")}`)) return null;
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
      return match > 0 && competing.every((other) => score(other.action) < match);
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
