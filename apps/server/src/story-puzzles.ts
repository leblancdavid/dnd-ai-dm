import type { CampaignPlan } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { keyOf } from "./story-state";
import { command, interpret, words, nonEvent, thwarted } from "./story-intent";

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

function namedControl(text:string,puzzle:Puzzle) {
  const title = command(puzzle.title);
  if (!title || /[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).clarify) return text;
  const request = command(text);
  const prefix = `pull ${title} `;
  return request.startsWith(prefix) && /^(handle|lever)\b/.test(request.slice(prefix.length))
    ? `pull ${request.slice(prefix.length)}` : text;
}

function selected(action: string, intent: string, puzzle: Puzzle): boolean {
  const request = namedControl(operation(intent,puzzle),puzzle).replace(/\s+to prime (?:it|the wheel)[.!]?$/i, "");
  const previewOnly = request.match(/^([^.!?;"“”]+?)\s*,?\s+(?:without pulling|but (?:do not|don['’]t) pull) (?:the )?(signal lever|lever|handle)[.!]?$/i);
  if (previewOnly) {
    const control = command(previewOnly[2]).replace(/^signal /,"");
    const choice = previewOnly[1].replace(/,$/,"");
    return !interpret(choice).clarify && /^(?:put|place|set|move|turn|insert|select|choose|try|test) /.test(command(choice)) &&
      !!puzzle.mechanics?.moves?.some(m => m.action === action && m.at === 0 && ["advance","test"].includes(m.effect)) &&
      puzzle.mechanics.moves.some(m => m.at === 1 && command(m.action).replace("signal ","") === `pull ${control}`) &&
      selected(action,choice,puzzle);
  }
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
  if (/^(?:lift|remove|withdraw) peg$/.test(label) && /\breset freely\b/i.test(puzzle.mechanics?.rule ?? "") &&
      (command(request) === `reset ${command(puzzle.title)}` || command(request) === "reset peg")) return true;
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
    const setting = command(request).match(/^(?:(?:set|turn|move) selector to |(?:select|choose) )(?:marked )?([\p{L}\p{N}]+)(?: siding)?(?: position| setting)?$/u);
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

// Older practice devices describe a free, reversible demonstration in their
// rule but only store a preview and the winning handle response. Never borrow
// that response (or infer a free reset on a device with a real cost).
function demonstration(puzzle:Puzzle,intent:string,start:number) {
  const {rule,moves,steps} = puzzle.mechanics ?? {};
  if (!moves || steps?.length !== 2 || start > 1 || !/\breset freely\b/i.test(rule ?? "")) return;
  const parts = intent.trim().split(/\s+(?:and then|and|then)\s+/i);
  if (parts.length !== 2 || /[?;"“”]|[.!]\s*\S/.test(intent) || interpret(intent).excluded || interpret(intent).condition) return;
  const tests = moves.flatMap((m,i) => m.at === 0 && m.effect === "test" && /^test \w+ socket$/.test(command(m.action)) &&
    selected(m.action,parts[0],puzzle) && (!start || reselect(puzzle,start,i)) ? [i] : []);
  const handles = moves.flatMap((m,i) => m.at === 1 && m.effect === "advance" && command(m.action) === "pull handle" &&
    selected(m.action,parts[1],puzzle) ? [i] : []);
  if (tests.length !== 1 || handles.length !== 1) return;
  const preview = moves[tests[0]];
  const position = command(preview.action).split(" ")[1];
  const response = preview.demonstration ?? (/\bwrong commitment opens the demonstration for that channel\b/i.test(rule ?? "")
    ? `The ${position} channel opens for a demonstration. You can reset it freely.` : undefined);
  if (!response) return;
  const quote = `${preview.response} ${response}`;
  if (quote.length > 280) return;
  return {moves:[tests[0],handles[0]],quote};
}

/** An advertised setting without a prepared transition cannot safely be
 * inferred from the winning move or a different position's feedback. */
export function missingSetting(puzzle:Puzzle,intent:string) {
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent)) return;
  const label = command(intent);
  const socket = label.match(/^(?:place|put|insert|move|set) peg (?:in|into|to) (left|middle|right) socket$/)?.[1];
  const selector = label.match(/^(?:select |choose |(?:turn|set|move) selector to )(north|middle|south)$/)?.[1];
  const position = socket ?? selector;
  const description = command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`);
  if (!position || !words(description).includes(position) ||
      !(socket ? /\bsockets?\b/ : /\bselector\b/).test(description)) return;
  if (puzzle.mechanics?.moves?.some(m => !m.at && selected(m.action,intent,puzzle))) return;
  return socket ? `the peg in the ${socket} socket` : `the selector at ${selector}`;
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
    const demo = demonstration(puzzle,intent,at);
    if (demo) {
      candidates.push({index,moves:demo.moves,quote:demo.quote,kind:"test",reset:at > 0});
      return;
    }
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
      const kind = bypass ? "bypassed" : move.effect === "advance" ? move.at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress"
        : move.effect === "test" ? "test" : "progress";
      const result: Event = { index, moves: [i], kind, quote: move.response, ...(bypass && { cost: move.response }) };
      if (!puzzleTransition(puzzle, at, result, [intent])) candidates.push(result);
    });
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

function reselect(puzzle:Puzzle, start:number, index:number) {
  const m = puzzle.mechanics?.moves?.[index];
  if (start === 1 && m?.at === 0 && m.effect === "advance" && puzzle.mechanics?.steps?.length === 2 &&
      /^(?:select \w+|place peg in \w+ socket)$/.test(command(m.action))) return true;
  if (start === 1 && m?.at === start && m.effect === "test" &&
      /^(?:lift|remove|withdraw) (?:the )?peg\b/i.test(m.action)) return true;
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
  // Check the spoken command path, not just reachability by array index.
  // Existing saves remain playable even if their preparation is incomplete.
  for (const [i,m] of moves.entries()) {
    if (m.effect === "bypass") continue;
    const intent = terms(m.action).length === 1 ? `Try the ${m.action} mark` : m.action;
    const event:Event = {index:0, moves:[i], quote:m.response, kind:m.effect === "test" ? "test" :
      m.effect === "advance" && m.at+1 === steps.length ? "solved" : "progress"};
    if (puzzleTransition(puzzle,m.at,event,[intent])) return `Use an unambiguous spoken command for ${m.action} at step ${m.at}.`;
    if (m.effect === "test" && m.attempt && !puzzleActionEvidence(puzzle,event,"Hero",`Hero ${m.attempt} ${m.response}`))
      return `Write an active third-person attempt for ${m.action} that names its exact control and setting.`;
    if (m.demonstration) {
      const position = command(m.action).match(/^test (\w+) socket$/)?.[1];
      if (!position || !demonstration(puzzle,`Place peg in ${position} socket and pull handle`,0))
        return "A demonstration needs a reversible socket preview, a handle and brief free-reset feedback.";
    }
  }
  const controls = `${puzzle.setup} ${puzzle.mechanics.orientation}`;
  if (steps.length === 2 && /\b(?:selector|sockets?)\b/i.test(controls)) {
    const positions = /\bselector\b/i.test(controls) ? ["north","middle","south"] : ["left","middle","right"];
    for (const position of positions) {
      if (!new RegExp(`\\b${position}\\b`,"i").test(controls)) continue;
      const choice = moves.find(m => m.at === 0 && /^(test|advance)$/.test(m.effect) && terms(m.action).includes(position));
      if (!choice || !reselect(puzzle,1,moves.indexOf(choice)) &&
          !moves.some(m => m.at === 1 && m.effect === "reset"))
        return `Prepare a reversible ${position} selection at step zero and allow reselection or reset after choosing.`;
    }
    if (/\breset freely\b/i.test(puzzle.mechanics.rule) && !moves.some(m => m.at === 1 &&
        (m.effect === "reset" || /^(?:lift|remove|withdraw) peg$/.test(command(m.action)))))
      return "Supply an explicit reset move at step one for the advertised free reset.";
  }
  return null;
}

/** Compose only from validated move coordinates. Keep the exact feedback
 * together so one citation proves both the actor and the ordered effects. */
export function preparedPassage(puzzle:Puzzle,event:Event,actor:string) {
  if (event.kind === "test" && event.moves?.length === 2) {
    const label = puzzle.mechanics?.moves?.[event.moves[0]]?.action;
    const position = label && command(label).match(/^test (\w+) socket$/)?.[1];
    if (!position) return;
    const result = `${actor} places the peg in the ${position} socket, then pulls the handle. ${event.quote}`;
    return result.length <= 400 && puzzleActionEvidence(puzzle,event,actor,result) ? result : undefined;
  }
  if (!event.moves?.length || !["solved","progress"].includes(event.kind)) return;
  const phrases:string[] = [];
  for (const index of event.moves) {
    const move = puzzle.mechanics?.moves?.[index];
    if (!move || !["advance","reset"].includes(move.effect)) return;
    const label = command(move.action);
    const verb = label.match(/^(place|select|press|turn|slide|move|insert|pull|reset|push|lift|open|close|raise|lower) (.+)$/);
    if (verb) {
      const object = verb[2].replace(/^peg in (\w+) socket$/,"peg in the $1 socket");
      phrases.push(`${verb[1]}${/^(press|push)$/.test(verb[1]) ? "es" : "s"} ${verb[1] === "select" ? "" : "the "}${object}`);
    } else if (/^\w+$/.test(label) && /\bslide the peg\b/i.test(puzzle.mechanics?.orientation ?? "")) {
      phrases.push(`slides the peg to the ${label} mark`);
    } else return;
  }
  const result = `${actor} ${phrases.join(", then ")}. ${event.quote}`;
  return result.length <= 400 && puzzleActionEvidence(puzzle,event,actor,result) ? result : undefined;
}

/** Feedback alone is not the player's action. Keep the subject attached to
 * the active verb; a bystander, a quotation or an unsuccessful attempt cannot
 * supply a missing physical operation. */
export function puzzleActionEvidence(puzzle:Puzzle,event:Event,actor:string,quote:string) {
  const moves = puzzle.mechanics?.moves ?? [];
  const assertion = (event.moves ?? []).reduce((line,i) => line.replace(moves[i]?.response ?? "",""),quote)
    .replace(/“[^”]*”|"[^"]*"/g,"").trim();
  if (!assertion || nonEvent(assertion) || /\b(?:cannot|unable|never|fails?|did not|does not|doesn['’]t|can['’]t|before)\b/i.test(assertion)) return false;
  if (event.kind !== "bypassed" && (thwarted(assertion) ||
      /\b(?:without (?:moving|engaging|activating)|in vain|but it|only partly)\b/i.test(assertion))) return false;
  const subject = words(actor);
  if (event.moves && event.moves.length > 1) {
    // A coordinated verb can inherit the actor within one sentence only.
    let next = 0;
    for (const sentence of assertion.split(/[.!?;]+/)) {
      let inherited = false;
      for (const clause of sentence.trim().split(/\s*,\s*|\s+(?:and then|and|then)\s+/i)) {
        const tokens = words(clause.replace(/^(?:and then|then|and) /i,""));
        const named = subject.every((w,i) => w === tokens[i]);
        if (!named && !inherited) break;
        const line = named ? tokens.join(" ") : `${actor} ${tokens.join(" ")}`;
        if (!puzzleActionEvidence(puzzle,{...event,moves:[event.moves[next]]},actor,line)) break;
        if (++next === event.moves.length) return true;
        inherited = true;
      }
    }
    return false;
  }
  const operation = event.moves?.length === 1 ? moves[event.moves[0]] : undefined;
  if (operation?.effect === "test" && operation.at > 0 && /^(lift|remove|withdraw) peg$/.test(command(operation.action)))
    return assertion.split(/[.!?;]+/).some(s => {
      const tokens = words(s);
      return subject.every((w,i) => w === tokens[i]) &&
        /^(lifts?|removes?|withdraws?|takes? out) peg\b/.test(command(tokens.slice(subject.length).join(" ")));
    });
  if (event.kind !== "solved" && event.kind !== "progress" && event.kind !== "test") return true;
  const target = operation && command(operation.action).match(/^pull (?:signal )?(lever|handle)$/)?.[1];
  return assertion.split(/[.!?;]\s*/).some(sentence => {
    const tokens = words(sentence);
    if (!subject.every((w,i) => w === tokens[i])) return false;
    const action = tokens.slice(subject.length).join(" ").replace(/^(?:carefully|slowly|firmly|finally|gently) /,"");
    if (target) return selected(operation!.action,action.replace(/^pull(?:s|ed) /,"pull "),puzzle);
    if (operation && terms(operation.action).length === 1)
      return /^(?:slides?|moves?|sets?|turns?|presses|selects?|chooses?|tries|pushes?|matches|pulls?) /.test(action) &&
        tokens.includes(command(operation.action));
    if (operation && /^(?:select|place peg in|test (?:north|middle|south|left|right)\b)/.test(command(operation.action))) {
      const request = action.replace(/^([a-z]+)s /,"$1 ");
      return selected(operation.action,request,puzzle);
    }
    return !/^(?:sees?|watches?|hears?|asks?|tells?|considers?|thinks?|tries|attempts?|wants?|plans?|might|would|could|will|looks?|reads?|says?|discusses?|notices?)\b/.test(action)
      && action.split(" ").length >= 2;
  });
}

export function puzzleTransition(puzzle: Puzzle, start: number, event: Event, intents: string[]) {
  const { moves, steps, rule, bypassCost, alternative } = puzzle.mechanics!;
  if (!moves || !steps) return null;
  if (event.kind === "test" && event.moves?.length === 2 && intents.length === 1) {
    const demo = demonstration(puzzle,intents[0],start);
    if (!demo || demo.quote !== event.quote || event.moves.some((m,i) => m !== demo.moves[i]) ||
        event.steps || event.cost || event.alternative) return "Use only the reversible demonstration for this setting.";
    event.reset = start > 0;
    return null;
  }
  if (!event.moves?.length) {
    if (event.kind === "clue" && !event.steps && !event.reset) return null;
    const proof = puzzle.mechanics?.proof;
    const method = event.alternative;
    if (event.kind === "solved" && method && !event.steps && !interpret(method).excluded && !interpret(method).condition &&
        intents.some(intent => !interpret(intent).clarify &&
          /^(match|align|connect|fit|wedge|brace|pin|turn|push|pull|hold|tie|secure|attach|press|place|insert|lift|slide|set|move|use)$/.test(interpret(intent).verb) &&
          !/\b(?:beside|next to|above|below|opposite|outside|pretend|mention|picture|dream)\b/i.test(intent) &&
          (steps.length === 1 || start === steps.length-1 && selected(moves.find(m => m.at === start && m.effect === "advance")?.action ?? "",intent,puzzle)) &&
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
  if (event.moves.length > 1 && !chain) return "Use one explicit ordered sequence from the acting hero.";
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
      if (replaced) at = start; // Repeating the active selection is idempotent.
      else advanced.push(at++);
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
