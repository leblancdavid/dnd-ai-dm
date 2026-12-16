import type { CampaignPlan } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { keyOf } from "./story-state";
import { command, interpret } from "./story-intent";

type Puzzle = NonNullable<CampaignPlan["preparation"]>["puzzles"][number];
type Event = NonNullable<StoryUpdate["puzzle"]>;
const terms = (text: string) => keyOf(text).match(/[\p{L}\p{N}]+/gu)?.filter((word) =>
  !/^(the|an?|to|by|on|with|use|using|it|and|of|at|is|for|in|that|this|from|when|you|your|as|into)$/.test(word)) ?? [];
const overlaps = (left: string, right: string) => terms(left).some((term) => terms(right).includes(term));

// Compile bounded spoken aliases from the actual controls. Numbered positions
// are equivalent to left/middle/right only on an explicitly three-way scale.
const vocabularies = new WeakMap<Puzzle, Map<string,Set<string>>>();
export function controlVocabulary(puzzle:Puzzle) {
  const cached = vocabularies.get(puzzle);
  if (cached) return cached;
  const map = new Map<string,Set<string>>();
  const description = command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`);
  const three = /\b(?:three|3) (?:\w+ )?sockets\b/.test(description) ||
    /\bleft\b.*\bmiddle\b.*\bright\b/.test(description);
  for (const move of puzzle.mechanics?.moves ?? []) {
    if (move.effect === "bypass") continue;
    const label = command(move.action);
    const aliases = new Set([label]);
    const setting = label.match(/^(?:place peg in|test) (\w+) socket$/)?.[1];
    if (setting && /\bpreview\w*/i.test(puzzle.mechanics?.rule ?? "") &&
        (move.effect === "test" || move.at+1 < (puzzle.mechanics?.steps?.length ?? 0))) {
      const positions = [setting];
      if (setting === "middle") positions.push("center","centre");
      if (three) {
        const index = ["left","middle","right"].indexOf(setting);
        if (index >= 0) positions.push(["first","second","third"][index]);
        if (index === 1) aliases.add("place peg between other two");
      }
      for (const position of positions) {
        for (const noun of ["socket","hole","position",""]) {
          const target = `${position} ${noun}`.trim();
          for (const verb of ["put peg in","insert peg into","move peg to","place peg in","set peg in","try"])
            aliases.add(`${verb} ${target}`);
          if (/\bpeg\b/.test(description) && !/\b(?:two|three|several) pegs\b/.test(description))
            for (const verb of ["insert it into","set it in","move it to"]) aliases.add(`${verb} ${target}`);
        }
      }
    }
    map.set(label,aliases);
  }
  vocabularies.set(puzzle,map);
  return map;
}

function operation(intent: string, puzzle: Puzzle) {
  // Watching a known readout is part of the move. Do not discard a second
  // operation, a condition, or an inspection of an unrelated object.
  const suffix = intent.match(/(?:,\s*then|\s+and(?: then)?)\s+(?:inspect|observe|watch|check|examine) (?:its|the) ([\p{L} -]+?)[.!]?$/iu);
  if (!suffix || interpret(suffix[1]).clarify) return intent;
  const display = command(suffix[1]);
  const publicControls = command(`${puzzle.setup} ${puzzle.mechanics?.orientation ?? ""}`);
  if (display === "preview" && /\bpreview\w*\b/i.test(puzzle.mechanics?.rule ?? "") ||
      /\b(?:strip|lamp|indicator|pointer|gauge|display|dial|light)$/.test(display) &&
      ` ${publicControls} `.includes(` ${display} `)) return intent.slice(0,suffix.index);
  return intent;
}

function selected(action: string, intent: string, puzzle: Puzzle) {
  const request = operation(intent,puzzle).replace(/\s+to prime (?:it|the wheel)[.!]?$/i, "");
  // Excluding a distinct commitment is positive evidence for a preview,
  // never permission to pull it. Match the whole request, not a substring.
  const selector = command(action).match(/^(?:select|choose|test) ([\p{L}\p{N}]+)$/u);
  if (selector && /\bselector\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`) &&
      puzzle.mechanics?.moves?.some(m => m.action === action && (m.effect === "test" ||
        m.effect === "advance" && m.at + 1 < (puzzle.mechanics?.steps?.length ?? 0))) &&
      puzzle.mechanics.moves.some(m => /^pull (?:signal )?lever$/.test(command(m.action))) &&
      !/[?;"“”]|[.!]\s*\S/.test(intent)) {
    const preview = command(request).match(/^(?:(?:set|turn|move) selector to |(?:select|choose) )(?:marked )?([\p{L}\p{N}]+)(?: siding)?(?: position| setting)? without pulling (?:signal )?lever$/u);
    if (preview) return preview[1] === selector[1];
  }
  const parsed = interpret(request);
  if (parsed.clarify || /[.!]\s*\S/.test(intent)) return false;
  const label = command(action);
  if (controlVocabulary(puzzle).get(label)?.has(command(request))) return true;
  // A purpose clause may restate the recorded selection but never change
  // it. Require the preceding advance and the exact same named setting.
  const commit = command(request).match(/^pull (signal )?(handle|lever) to (?:commit|send) ([\p{L}\p{N}]+)(?: (socket|signal|selection|siding))?$/u);
  if (commit && label === `pull ${commit[2]}` && (!commit[1] || /\bsignal lever\b/i.test(puzzle.setup))) {
    const at = puzzle.mechanics?.moves?.find(m => m.action === action)?.at;
    return !!at && !!puzzle.mechanics?.moves?.some(m => m.at === at-1 && m.effect === "advance" &&
      (command(m.action) === `place peg in ${commit[3]} socket` && commit[4] === "socket" ||
       command(m.action) === `select ${commit[3]}` && commit[4] !== "socket"));
  }
  // A preview places the peg but never commits the handle. Only recognize
  // this distinction when the prepared rule explicitly establishes it.
  if (/\bpreview\w*\b/i.test(puzzle.mechanics?.rule ?? "") && /\bhandle\b/i.test(puzzle.mechanics?.orientation ?? "")) {
    const placement = command(request).match(/^(?:place|put|move|set|insert) peg (?:in|into|to) ([\p{L}\p{N}]+) socket(?: to preview (?:its |that )?channel(?: on ([\p{L} ]+))?)?$/u);
    if (placement?.[2] && !` ${command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)} `.includes(` ${placement[2]} `)) return false;
    if (placement && (label === `place peg in ${placement[1]} socket` || label === `test ${placement[1]} socket`) &&
        puzzle.mechanics?.moves?.some(m => m.action === action && (m.effect === "test" ||
          m.effect === "advance" && m.at + 1 < (puzzle.mechanics?.steps?.length ?? 0)))) return true;
  }
  const selection = label.match(/^(?:select|choose|test) ([\p{L}\p{N}]+)$/u);
  if (selection && /\bselector\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)) {
    const setting = command(request).match(/^(?:(?:set|turn|move) selector to |(?:select|choose) )([\p{L}\p{N}]+)$/u);
    if (setting) return setting[1] === selection[1];
  }
  if (label === "pull lever" && command(request) === "pull signal lever" &&
      /\bsignal lever\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)) return true;
  const target = parsed.destination ?? parsed.object;
  if (terms(action).length === 1) {
    if (parsed.from || command(request).split(/\s+(?:to|onto|into|at|on)\s+/).length > 2) return false;
    if (parsed.destination && !/^((?:wheel s )?peg|dial|switch|lever|slider|pointer|wheel|marker)$/.test(parsed.object)) return false;
    if (!parsed.destination && !/\b(mark|setting|button|symbol|lever|slot|dial|wheel)\b/.test(target)) return false;
    return /^(slide|move|push|pull|set|turn|try|press|match|select|choose)$/.test(parsed.verb) &&
      target.replace(/ instead$/, "").replace(/ (mark|setting|button|symbol|lever|slot|dial|wheel)$/, "") === label;
  }
  return command(request) === label || (/^(try|select|choose)$/.test(parsed.verb) && parsed.object === label &&
    !parsed.destination && !parsed.from);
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

// A single hero may explicitly perform consecutive prepared steps. Match
// every clause in order; never cherry-pick a setting from a longer request.
function sequence(puzzle: Puzzle, start: number, intent: string) {
  const moves = puzzle.mechanics?.moves;
  if (!moves || interpret(intent).excluded || /[.!]\s*\S/.test(intent)) return;
  const clauses = operation(intent,puzzle).trim().split(/\s*,\s*(?:(?:and|then)\s+)?|\s+(?:and then|and|then)\s+/i);
  if (!start && command(clauses[0]) === `reset ${command(puzzle.title)}` &&
      /\breset freely\b/i.test(puzzle.mechanics!.rule) && !interpret(clauses[0]).clarify) clauses.shift();
  if (clauses.length < 2 || clauses.length > 4) return;
  const indices: number[] = [];
  for (const [i,clause] of clauses.entries()) {
    const matches = moves.flatMap((m,j) => m.at === start+i && selected(m.action,clause,puzzle) ? [j] : []);
    if (matches.length !== 1 || moves[matches[0]].effect !== "advance") return;
    indices.push(matches[0]);
  }
  return indices;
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
    const chain = sequence(puzzle,at,intent);
    if (chain) {
      const result: Event = {index, moves:chain,
        kind:at + chain.length === puzzle.mechanics?.steps?.length ? "solved" : "progress",
        quote:chain.map(i => puzzle.mechanics!.moves![i].response).join(" ")};
      if (result.quote.length <= 400 && !puzzleTransition(puzzle,at,result,[intent])) candidates.push(result);
      return;
    }
    puzzle.mechanics?.moves?.forEach((move, i) => {
      if (move.at !== at && !reselect(puzzle,at,i)) return;
      const bypass = move.effect === "bypass";
      if (bypass ? !acceptsBypass(intent, move.action, move.response) : !selected(move.action, intent,puzzle)) return;
      const kind = bypass ? "bypassed" : move.effect === "advance" ? at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress"
        : move.effect === "test" ? "test" : "progress";
      const result: Event = { index, moves: [i], kind, quote: move.response, ...(bypass && { cost: move.response }) };
      if (!puzzleTransition(puzzle, at, result, [intent])) candidates.push(result);
    });
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

function reselect(puzzle:Puzzle, start:number, index:number) {
  const m = puzzle.mechanics?.moves?.[index];
  if (start === 1 && m?.effect === "test" && m.at <= 1 && /^test \w+$/.test(command(m.action)) &&
      /\bselector\b/i.test(puzzle.setup) && /\bcommits? (?:the )?(?:currently )?selected\b/i.test(puzzle.mechanics!.rule) &&
      /\blamp\b/i.test(m.response)) return true;
  return start === 1 && m?.at === 0 && m.effect === "test" &&
    /\breset freely\b/i.test(puzzle.mechanics!.rule) &&
    /\bpreview\w*/i.test(puzzle.mechanics!.rule) && /^test \w+ socket$/.test(command(m.action));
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
  let evidence = `${puzzle.setup} ${puzzle.mechanics.orientation} ${puzzle.clues}`;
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
  const chain = intents.length === 1 && event.moves.length > 1 ? sequence(puzzle,start,intents[0]) : undefined;
  if (chain && (event.moves.length !== chain.length || event.moves.some((m,i) => m !== chain[i])))
    return "Use the exact submitted move sequence.";
  for (const index of event.moves) {
    const move = moves[index];
    const replaced = event.moves.length === 1 && reselect(puzzle,start,index);
    if (replaced) at = move.at;
    if (!move || move.at !== at || kind === "bypassed" || kind === "solved") return `Choose an available move at step ${at}.`;
    // A common noun ("peg") cannot override the chosen setting ("fish").
    const competing = moves.filter((other) => other.at === at && other !== move);
    if (!chain && !intents.some((intent) => {
      const choice = move.effect === "bypass"
        ? acceptsBypass(intent, move.action, move.response)
        : selected(move.action, intent,puzzle);
      // Compare full commands. Shared words like "peg" and "socket" must
      // not outweigh an explicitly selected position.
      return choice && competing.every(other => other.effect === "bypass"
        ? !acceptsBypass(intent,other.action,other.response) : !selected(other.action,intent,puzzle));
    })) return "Use the specific move attempted. Ask for clarification if the setting is ambiguous.";
    answers.push(move.response);
    if (replaced) at = 0;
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
