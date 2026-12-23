import type { CampaignPlan, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import type { StoryUpdate } from "./story-memory";
import { controlSnapshot, decisionKey, deferredRetry, keyOf } from "./story-state";
import { accessInspection } from "./story-operations";
import { missingStationInput, stationDependency } from "./story-route";
import { command, directRequest, inspectionKey, interpret, words, nonEvent, thwarted, objectiveCommand, surveyRequest } from "./story-intent";

type Puzzle = NonNullable<CampaignPlan["preparation"]>["puzzles"][number];
type Event = NonNullable<StoryUpdate["puzzle"]> & {pin?:string; reposition?:"lift"|"keep"; inspected?:true};
const sides = ["left","middle","right"];
const silentPreview=" No sound plays until you pull the handle.";
const freeReset = (p:Puzzle)=>p.mechanics?.socketBoard?.reset==="free" || /\breset freely\b/i.test(p.mechanics?.rule ?? "");
const hasPreview = (p:Puzzle)=>!!p.mechanics?.socketBoard || /\bpreview\w*/i.test(p.mechanics?.rule ?? "");
function bankSide(puzzle:Puzzle) {
  const bank = puzzle.mechanics?.keyBank;
  if (bank) return sides[bank.circuits.indexOf(bank.target)];
  // Legacy compiler output before keyBank was stored. Require the complete
  // signature; unrelated mechanisms can also have left/right controls.
  return puzzle.mechanics?.proof?.condition.match(/^Depress the pin under the (left|middle|right) key\.$/)?.[1];
}
function circuits(puzzle:Puzzle) {
  return puzzle.mechanics?.keyBank?.circuits ??
    puzzle.mechanics?.socketBoard?.vocabulary?.labels ??
    puzzle.mechanics?.orientation?.match(/\bNames in (?:alphabetical|ABC) order: ([a-z]+, [a-z]+, [a-z]+)\./)?.[1].split(", ") ??
    puzzle.mechanics?.orientation?.match(/\bserve ([\p{L}, ]+?), one each/iu)?.[1].split(/,\s*/);
}
function socketTarget(puzzle:Puzzle) {
  const vocabulary=puzzle.mechanics?.socketBoard?.vocabulary;
  if(vocabulary) return vocabulary.labels.includes(vocabulary.target) ? vocabulary.target : undefined;
  const orientation=puzzle.mechanics?.orientation ?? "";
  return orientation.match(/\bfind the ([\p{L} -]+) socket\./iu)?.[1] ??
    command(orientation).match(/\bfind (\p{L}+) socket\b/u)?.[1];
}
function directPin(text:string) {
  if (interpret(text).clarify || /[.!]\s*\S/.test(text)) return;
  const match = command(text).match(/^(?:fully )?(?:press|push|depress|hold) (?:down )?(?:exposed )?(?:(left|middle|right) (?:exposed )?pin|pin (?:under|beneath) (left|middle|right) key)(?: directly| fully(?: down)?| down)?( with (?:my )?(?:finger|thumb|stick|pencil|rod|stylus|dowel))?$/);
  if (match) return {side:match[1] ?? match[2],tool:match[3]?.replace(/^ with (?:my )?/,"")};
}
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
  // Some older boards store "Select" for all three physical placements.
  // Require a single loose peg, a reversible selection and a separate pull.
  const pegSelector=!puzzle.mechanics?.socketBoard && /\bloose peg\b/.test(description) &&
    !/\bpegs\b/.test(description) && /\beach socket holds the peg\b/i.test(puzzle.mechanics?.rule ?? "") &&
    command(puzzle.mechanics?.steps?.[1] ?? "")==="pull handle" &&
    sides.every(side=>puzzle.mechanics?.moves?.some(m=>!m.at && !m.locksUntilBypass &&
      ["test","advance"].includes(m.effect) && command(m.action)===`select ${side} socket`)) &&
    [0,1].every(at=>puzzle.mechanics?.moves?.some(m=>m.at===at && m.effect==="reset" && command(m.action)==="lift peg"));
  for (const move of puzzle.mechanics?.moves ?? []) {
    if (move.effect === "bypass") continue;
    const label = command(move.action);
    const aliases = new Set([label]);
    if(/^press (left|middle|right) tab$/.test(label)) {
      for(const verb of ["push","press"]) for(const noun of ["tab","brass tab"])
        aliases.add(`${verb} ${label.split(" ")[1]} ${noun}`);
    }
    if(pegSelector && /^select (left|middle|right) socket$/.test(label) && !move.at) {
      for(const verb of ["put peg in","place peg in","insert peg into"])
        aliases.add(label.replace("select",verb));
    }
    const trail=label.match(/^(follow|test) (left|middle|right) path$/);
    if (trail && /\bfooting\b/.test(description)) {
      const nouns=["path","trail"];
      if (/\bthree tiled paths bend out of sight behind screens\b/.test(command(puzzle.setup)))
        nouns.push("screened path","tiled path");
      for (const noun of nouns) {
        const target=`${trail[2]} ${noun}`;
        if (trail[1]==="test") {
          for (const prefix of ["test","test footing on","test footing of","check footing on","check footing of","probe"]) {
            aliases.add(`${prefix} ${target}`);
            if (/\bfrom here\b/.test(description)) {
              aliases.add(`${prefix} ${target} from here`);
              aliases.add(`${prefix} ${target} from station`);
            }
          }
        } else {
          const goal=description.match(/\breach (\p{L}+) left middle and right paths\b/u)?.[1];
          for (const prefix of ["traverse","take","follow","walk along","cross on","commit to"]) {
            aliases.add(`${prefix} ${target}`);
            if (goal) aliases.add(`${prefix} ${target} to ${goal}`);
          }
        }
      }
    }
    const pitch=label.match(/^(ring|strike|test) (low|middle|high) (bell|gong)$/);
    // The second call is the last of two commitments, not the middle
    // pitch of the three-note tune. Keep the pitch and instrument exact.
    if(move.at===1 && pitch?.[1]==="strike" && pitch[3]==="gong" &&
        puzzle.mechanics?.steps?.length===2 && /^ring (low|middle|high) bell$/.test(command(puzzle.mechanics.steps[0])) &&
        /^strike (low|middle|high) gong$/.test(command(puzzle.mechanics.steps[1])) &&
        /\b(?:first and last calls|final call)\b/.test(description)) {
      for(const role of ["last","final","second"]) {
        aliases.add(`${label} for ${role} call`);
        for(const verb of ["play","sound"]) aliases.add(`${verb} ${role} call on ${pitch[2]} gong`);
      }
    }
    if (pitch && /\bpitch\b/.test(description)) {
      aliases.add(`${pitch[1]} ${pitch[3]} for ${pitch[2]} note`);
      if (pitch[1]==="test" && move.effect==="test" && !move.locksUntilBypass) {
        aliases.add(`test ${pitch[2]} ${pitch[3]} note`);
        aliases.add(`play soft test on ${pitch[2]} ${pitch[3]}`);
        aliases.add(`${label} pitch`);
        aliases.add(`${label} as isolated pitch`);
        aliases.add(`${label} softly`);
        aliases.add(`${label} safely`);
        aliases.add(`softly ${label}`);
      } else if (pitch[1]!=="test") {
        const instrument=`${pitch[2]} ${pitch[3]}`;
        if (pitch[3]==="bell" && pitch[1]==="ring" && /\bring bell to commit\b/.test(description)) {
          aliases.add(`strike ${instrument}`);
          aliases.add(`strike ${instrument} with its clapper`);
          aliases.add(`strike ${instrument} firmly`);
        }
        if (pitch[3]==="gong" && pitch[1]==="strike" && /\bstrike gong\b/.test(description))
          aliases.add(`ring ${instrument}`);
        aliases.add(`${label} firmly`);
        aliases.add(`firmly ${label}`);
        for (const noun of [instrument,`${instrument} note`]) {
          for (const verb of ["play","sound",pitch[1],"complete"]) {
            for (const mode of ["committed","full"]) aliases.add(`${verb} ${mode} ${noun}`);
          }
          aliases.add(`commit ${noun}`);
          aliases.add(`commit to ${noun}`);
        }
        aliases.add(`sound ${pitch[2]} ${pitch[3]}`);
        if (/\bfirst and last calls\b/.test(description)) {
          const role=move.at===0 ? "first" : "last";
          for (const verb of [pitch[1],"play","sound"]) aliases.add(`${verb} ${instrument} ${role}`);
        }
        for (const role of move.at===0 ? ["opening","first"] : ["last","final"]) {
          for (const type of ["note","call"]) {
            aliases.add(`commit ${instrument} as ${role} ${type}`);
            for (const verb of [pitch[1],"sound"]) for (const prep of ["as","for"])
              aliases.add(`${verb} ${pitch[2]} ${pitch[3]} ${prep} ${role} ${type}`);
            for (const verb of ["ring","strike"]) if (aliases.has(`${verb} ${instrument}`))
              aliases.add(`${verb} ${instrument} to commit ${role} ${type}`);
          }
        }
      }
      // "High-pitched" describes the selected note, never its place in the tune.
      for (const phrase of [...aliases]) for (const descriptor of ["pitch","pitched"])
        aliases.add(phrase.replace(`${pitch[2]} ${pitch[3]}`,`${pitch[2]} ${descriptor} ${pitch[3]}`));
    }
    const setting = label.match(/^(?:place peg in|test) (\w+) socket$/)?.[1];
    if (setting && hasPreview(puzzle) &&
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

/** Circuit names can sound like loose pieces. Explain the actual control
 * without confirming the proposed mapping or choosing a socket. */
export function keyClarification(puzzle:Puzzle,intent:string,actor:string) {
  const match=intent.trim().match(/^(?:test|inspect|check) (?:the )?(left|middle|right) (?:spring )?key['’]s light[.!]?$/i);
  const device=puzzle.mechanics;
  if (!match || !device?.keyBank?.directPins || !/\b(?:light tests are safe|test a key safely to feel its spring)\b/i.test(device.orientation ?? "") ||
      /\b(?:lamp|glow|indicator|lights up)\b/i.test(`${puzzle.setup} ${device.orientation}`) ||
      !sides.every(side=>device.moves?.some(m=>!m.at && !m.locksUntilBypass && m.effect==="test" &&
        command(m.action)===`test ${side} key` && /pin stays still/i.test(m.response)))) return;
  return {quote:`${actor} pauses at the ${match[1].toLowerCase()} key. A light test means easing the spring without moving its pin. Nothing has been pressed.`,
    question:"Do you want to feel a spring, or check the written clues first?",
    suggestions:["Test the left key","Test the middle key","Test the right key","Compare the clues"]};
}

// The question describes the choice of action, never a favored setting.
// Once the players have compared their clues, offer operations in physical
// order. A test and an advance can both leave the peg seated.
export function socketDecision(puzzle:Puzzle,setting?:string,repeated=false) {
  const m=puzzle.mechanics;
  const target=socketTarget(puzzle);
  if (m?.socketBoard?.reset!=="free" || m.socketBoard.commit!=="handle" ||
      !target || !circuits(puzzle)?.includes(target) ||
      !m.moves?.some(move=>move.at===1 && command(move.action)==="pull handle") ||
      !m.moves.some(move=>move.at===1 && command(move.action)==="lift peg" && move.effect==="test" && !move.locksUntilBypass) ||
      !sides.every(side=>m.moves!.some(move=>!move.locksUntilBypass && socketPreview(puzzle,move.action)?.position===side))) return;
  if (!setting) return {
    question:`Which socket do you think is ${target}? Placing the peg is safe. The handle locks in your choice.`,
    suggestions:sides.map(side=>`Place the peg in the ${side} socket`),
  };
  const current=socketPreview(puzzle,setting);
  if (current) return {
    question:repeated ? `The peg is still in the ${current.position} socket.${m.socketBoard.wrongCommit==="lock" ? " A wrong pull locks the board." : ""} Do you want to compare the clues before pulling the handle?` :
      `The peg is in the ${current.position} socket. The light only shows the position.${m.socketBoard.wrongCommit==="lock" ? " A wrong pull locks the board." : ""} Do you pull the handle or move the peg?`,
    suggestions:["Pull the handle",...sides.filter(s=>s!==current.position).map(s=>`Place the peg in the ${s} socket`)],
  };
}

// A document can be read before anyone has examined the device. Only defer
// instructions when the offered inspection can actually recover them.
export function readingInspection(puzzle:Puzzle,multiple=false) {
  const m=puzzle.mechanics;
  if(!puzzle.writtenSources || !m?.orientation) return;
  if(!m.socketBoard && !m.keyBank) {
    if(tabChoices(puzzle) && puzzle.context) return {suggestion:"Examine the tabs",question:"How does the lid open?"};
    if(multiple || !puzzle.context || !inspectControls(puzzle,"Examine the controls","Reader")?.includes(m.orientation)) return;
    return {suggestion:"Examine the controls",question:"How does the lock work?"};
  }
  const subject=m.socketBoard ? "sockets and handle" : "spring keys";
  const suggestion=multiple ? `Inspect the ${subject}` : "Examine the controls";
  if(!inspectControls(puzzle,suggestion,"Reader")?.includes(m.orientation)) return;
  return {suggestion,question:`What can you learn by examining the ${subject}?`};
}

export function puzzleQuestion(puzzle:Puzzle,step=0) {
  const m=puzzle.mechanics;
  if(!step && tabChoices(puzzle)) return "Which tab releases the lid?";
  if (m?.keyBank && !step)
    return "Which key do you choose: left, middle or right? Say “test” for a light touch or “press” to commit.";
  if (m?.socketBoard?.reset==="free")
    return step ? "Do you pull the handle to commit, or lift the peg to try another socket?" :
      "Which socket would you like to preview: left, middle or right? The peg can still be lifted before you pull the handle.";
  if (/\bfirst and last calls\b/i.test(m?.orientation ?? ""))
    return step ? "Which gong will you strike for the last call: low, middle or high?" :
      "Which bell will you ring for the first call: low, middle or high?";
  if (/\btest the footing safely from here\b/i.test(m?.orientation ?? ""))
    return "Do you test the footing from here or take a path? Choose left, middle or right.";
}

// Explain the contrast between an assignment and an exclusion without
// supplying the remaining assignment. Only use the facts heard at the table.
export function compareHeardClues(facts:string[],result?:string) {
  if(facts.length!==2) return;
  if(result!==undefined) {
    if(/^The (left|middle|right) spring gives a little\. Its pin stays still\.$/.test(result) &&
        facts.every(f=>/\bkeys?\b/.test(f)))
      return "The test tells you the spring works. Only the clues tell you what the key controls.";
    if(/^The first foothold on the (left|middle|right) path holds firm\. Its far end is out of sight\.$/.test(result) &&
        facts.every(f=>/\bpaths?\b/.test(f)))
      return "The footing tells you where you can stand. The clues tell you where the paths lead.";
    return;
  }
  const notes=facts.map(f=>f.match(/^The (?:score|diary) says the (low|middle|high) note came (before|after) the (low|middle|high) note\.$/));
  const [one,two]=notes;
  if(one && two && one[1]===two[1] && one[2]!==two[2] && new Set([one[1],one[3],two[3]]).size===3)
    return "Both clues start with the same note. It needs a note on each side of it, so it must be the second sound.";
  const labels=facts.map(f=>f.match(/^The [\p{L} -]+ says only ([\p{L}-]+) and ([\p{L}-]+) (bear traces of blue dye|gave two clicks in the last bench test|carry a crescent mark)\.$/u)).find(Boolean);
  const pair=facts.map(f=>f.match(/^The [\p{L} -]+ says the (left|middle|right) and (left|middle|right) (path|key|socket)s (bear traces of blue dye|gave two clicks in the last bench test|carry a crescent mark), and the (left|middle|right) \3 is not ([\p{L}-]+)\.$/u)).find(Boolean);
  if(labels && pair && labels[3]===pair[4] && labels[1]!==labels[2] && pair[1]!==pair[2] &&
      [pair[1],pair[2]].includes(pair[5]) && [labels[1],labels[2]].includes(pair[6]))
    return `You have two names for two ${pair[3]}s. The name ruled out on one of them must belong to the other.`;
  const clauses=facts.map(f=>f.match(/^The [\p{L} -]+ says the (left|middle|right) (socket|key|path) (plays|serves|leads to|cannot lead to|cannot play|cannot serve) (?:the )?([\p{L}-]+)\.$/u));
  const [a,b]=clauses;
  if(!a || !b || a[1]===b[1] || a[2]!==b[2] || a[3].startsWith("cannot")===b[3].startsWith("cannot")) return;
  if(a[2]==="path" && clauses.every(c=>c?.[3].endsWith(" to")))
    return a[4]===b[4] ? undefined :
      "One clue gives a known destination. The other rules out a different destination on a different path. Each destination belongs to just one path.";
  const verb=a[2]==="socket" && clauses.every(c=>c?.[3].includes("play")) ? "plays" : "controls";
  return `One clue tells you what a ${a[2]} ${verb}. The other rules out just one possibility for a different ${a[2]}. Try naming what still fits there.`;
}

// A request to compare evidence leaves the controls unchanged. If players
// just declined the operating question, give them a deduction to discuss.
export function comparisonQuestion(operation:string|undefined,previousKey?:string) {
  const deduction="Which options can you rule out using both clues, and what would you try next?";
  if (operation && decisionKey(operation)!==previousKey) return operation;
  return decisionKey(deduction)===previousKey ?
    "Do you inspect the controls for more evidence or ask for a hint?" : deduction;
}

export function socketClarification(puzzle:Puzzle,intent:string,actor:string) {
  const board=puzzle.mechanics?.socketBoard;
  const labels=circuits(puzzle);
  const target=socketTarget(puzzle);
  if (!board || board.commit!=="handle" || !labels || !target || !labels.includes(target) ||
      !/^(?:put|place|insert) [\p{L} -]+[.!]?$/iu.test(intent.trim())) return;
  const parts=command(intent).replace(/^(?:put|place|insert) /,"").split(" and ");
  if (parts.length!==2 || !parts.every(part=>{
    const placement=part.match(/^(.+?) (?:peg )?in(?:to)? (?:left|middle|right) socket$/);
    return placement && labels.some(label=>command(label)===placement[1]);
  })) return;
  return {quote:`${actor} finds just one peg. The names ${labels.slice(0,-1).join(", ")} and ${labels.at(-1)} describe what the sockets control, not pieces to put in them. The peg stays where it is.`,
    question:`Which socket would you like to preview with the peg as you look for the ${target} socket: left, middle or right?`,
    suggestions:["Place the peg in the left socket","Place the peg in the middle socket","Place the peg in the right socket"]};
}

/** A proposed tune is not permission to choose which calls to perform.
 * Explain the available controls without evaluating the proposed order. */
export function noteClarification(puzzle:Puzzle,intent:string,actor:string) {
  const gentle=intent.trim().match(/^(?:gently|lightly|softly) (?:strike|ring) (?:the )?(low|middle|high) bell(?: while (?:keeping|staying) clear of the raised dampers)?[.!]?$/i);
  const tune=intent.trim().replace(/^play (?:the )?(?:signal )?notes in (?:the )?order:? ([\w, ]+?)[.!]?$/i,"play $1 notes");
  const sequence=/^play (?:(?:the )?(?:low|middle|high)(?: note)?,? (?:then |and )?){2}(?:the )?(?:low|middle|high) notes?(?: on (?:the )?(?:(?:signal )?instruments|bells and gongs))?[.!]?$/i;
  if ((!gentle && !sequence.test(tune)) ||
      puzzle.mechanics?.steps?.length!==2 || !/\bfirst and last calls\b/i.test(puzzle.mechanics.orientation ?? "")) return;
  const moves=puzzle.mechanics.moves ?? [];
  for (const pitch of ["low","middle","high"]) {
    if (!moves.some(m=>m.at===0 && m.effect==="test" && !m.locksUntilBypass &&
        command(m.action)===`test ${pitch} bell`)) return;
    if (![["ring","bell"],["strike","gong"]].every(([verb,noun],at)=>moves.some(m=>
      m.at===at && (m.effect==="advance" || m.locksUntilBypass) && command(m.action)===`${verb} ${pitch} ${noun}`))) return;
  }
  if (gentle) return {quote:`${actor} pauses at the ${gentle[1].toLowerCase()} bell. Nothing sounds yet.`,
    question:"Do you mean a safe test or a committed first call? Say “test” or “ring” and name the bell.",
    suggestions:["Compare the clues","Ask for a hint"]};
  return {quote:`${actor} cannot play all three notes on the signal instruments. Only the first and last calls are needed. Nothing sounds.`,
    question:"Which pitch do you choose for the bell? Say “test” to listen safely or “ring” to commit.",
    suggestions:["Compare the clues","Ask for a hint"]};
}

/** Ask about the next playable instrument, never the solution pitch. */
export function noteDecision(puzzle:Puzzle,event:Event,completed=0) {
  const m=puzzle.mechanics;
  if (!m?.moves || !/\bfirst and last calls\b/i.test(m.orientation ?? "") || event.moves?.length!==1) return;
  const move=m.moves[event.moves[0]];
  if (!move || move.locksUntilBypass) return;
  const test=event.kind==="test" && move.effect==="test" &&
    command(move.action).match(/^test (low|middle|high) (bell|gong)$/);
  const opening=event.kind==="progress" && move.effect==="advance" && !completed &&
    /^ring (low|middle|high) bell$/.test(command(move.action));
  if (!test && !opening) return;
  const at=opening ? 1 : completed;
  const [verb,noun]=at ? ["strike","gong"] : ["ring","bell"];
  if (!["low","middle","high"].every(p=>m.moves!.some(x=>x.at===at &&
      (x.effect==="advance" || x.locksUntilBypass) && command(x.action)===`${verb} ${p} ${noun}`))) return;
  const lead=test ? `That was a test of the ${test[1]} ${test[2]}. ${at ? "The opening call still stands." : "No note is committed."}` :
    "The opening call is set.";
  return `${lead} Which ${noun} do you ${verb} for the ${at ? "last" : "first"} call: low, middle or high? You can also test a pitch or review the clues.`;
}

/** A selector's labels belong to its instructions. Do not turn a destination
 * or a payload from another selector into a local command. */
export function selectorTerms(puzzle:Puzzle) {
  const description=command(`${puzzle.setup} ${puzzle.mechanics?.orientation ?? ""} ${puzzle.mechanics?.rule ?? ""}`);
  const destination=description.match(/\b(?:choose|select|currently selected) (\p{L}+) (?:for|with|using|by)\b/u)?.[1] ??
    description.match(/\b(\p{L}+) selector\b/u)?.[1];
  const payload=description.match(/\bsends waiting ([\p{L} ]+?) (?:there|down|to|along)\b/u)?.[1];
  const instructions=`${puzzle.mechanics?.orientation ?? ""} ${puzzle.setup}`;
  const list=instructions.match(/\b(?:turn|set|move) (?:the (?:\p{L}+ )?selector )?to (\p{L}+)(?:, (\p{L}+))?,? (?:or|and) (\p{L}+)\b/iu);
  const positions=list?.slice(1).filter(Boolean).map(command);
  return {destination,payload,positions};
}

/** A legacy preview may have no authored commitment. Report only the saved
 * position, and only for a matching control and requested destination. */
export function unboundPreview(puzzle:Puzzle,setting:string,intent:string) {
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent)) return;
  const {positions,destination}=selectorTerms(puzzle);
  const preview=command(setting).match(/^test (\p{L}+)$/u)?.[1];
  const request=command(intent).match(/^pull ((?:signal )?lever|handle)(?: to commit (\p{L}+) (\p{L}+))?$/u);
  if (!preview || !positions?.includes(preview) || !request ||
      request[2] && (request[2]!==preview || request[3]!==destination) ||
      !puzzle.mechanics?.moves?.some(m=>m.action===setting && m.effect==="test" && !m.locksUntilBypass)) return;
  const controls=` ${command(`${puzzle.setup} ${puzzle.mechanics.orientation ?? ""}`)} `;
  if (controls.includes(" selector ") && controls.includes(` ${request[1]} `)) return {preview,control:request[1]};
}

/** Find a missing position from a family of parallel authored commands.
 * Use the spoken ordering, never the move order (which can reveal the answer).
 * The new submission still has to resolve independently to one exact move. */
export function unnamedControl(puzzle:Puzzle,intent:string,step=0) {
  if(!step && pathSweep(puzzle,intent)) return;
  return controlPositions(puzzle,intent,step);
}

function controlPositions(puzzle:Puzzle,intent:string,step:number) {
  if (!step && puzzle.mechanics?.socketBoard && /^(?:place|put|insert|set) (?:the )?peg (?:in|into) (?:a|the) socket(?: to preview (?:the )?(?:glass strip|light))? without pulling (?:the )?handle[.!]?$/i.test(intent))
    intent="Choose a socket for the peg";
  if (puzzle.mechanics?.socketBoard && /^(?:choose|select) (?:a |the )?socket and place (?:the )?peg to preview (?:its )?(?:setting|light)[.!]?$/i.test(intent))
    intent="Choose a socket for the peg";
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent)) return;
  let label=command(operation(intent,puzzle));
  const moves=puzzle.mechanics?.moves ?? [];
  if (/^test footing(?: safely)?(?: from here)?$/.test(label) &&
      /\btest the footing safely from here\b/i.test(puzzle.mechanics?.orientation ?? "")) label="test path";
  if (!step && puzzle.mechanics?.socketBoard && /^(?:(?:choose|select) socket for peg|(?:place|put|insert|set) peg (?:in|into) socket(?: to preview (?:glass strip|light))?)$/.test(label)) {
    const positions=sides.map(position=>({position,index:moves.findIndex(m=>
      m.at===0 && !m.locksUntilBypass && (m.effect==="test" && command(m.action)===`test ${position} socket` ||
        m.effect==="advance" && command(m.action)===`place peg in ${position} socket`))}));
    if (positions.every(p=>p.index>=0)) return {object:"socket",positions};
  }
  const functional=label.match(/^(press|test) (\p{L}+) (?:spring )?key(?: (?:identified|indicated) by (?:two |both )?(?:instructions|clues|records))?$/u);
  if (functional && bankSide(puzzle) && circuits(puzzle)?.includes(functional[2]))
    label=`${functional[1]} key`;
  const attributed=label.match(/^(press|test) key (?:\p{L}+ ){1,2}identifies as (\p{L}+)(?: key)?$/u);
  if (attributed && bankSide(puzzle) && circuits(puzzle)?.includes(attributed[2]) &&
      !words(label).some(w=>sides.includes(w))) label=`${attributed[1]} key`;
  const [verb,object,...extra]=label.split(" ");
  if (!object || extra.length || !/^(press|test|turn|slide|pull|push|lift|select|ring|strike)$/.test(verb)) return;
  if (moves.some(m=>m.at===step && command(m.action)===label)) return;
  const positions=moves.flatMap((m,index)=>{
    const [op,position,noun,...rest]=command(m.action).split(" ");
    return m.at===step && op===verb && noun===object && !rest.length &&
      (m.effect==="advance" || m.effect==="test") ? [{index,position}] : [];
  });
  if (positions.length<2 || new Set(positions.map(p=>p.position)).size!==positions.length) return;
  const spoken=words(`${puzzle.mechanics?.orientation ?? ""} ${puzzle.setup}`);
  if (positions.some(p=>!spoken.includes(p.position))) return;
  return {object,positions:positions.sort((a,b)=>spoken.indexOf(a.position)-spoken.indexOf(b.position))};
}

// Only the compiled first-foothold tests are independent of carried
// supplies. Following a path can lock every exit and is never a preview.
export function footingTests(puzzle:Puzzle) {
  const moves=puzzle.mechanics?.moves;
  const selection=controlPositions(puzzle,"Test the footing safely from here",0);
  if(!moves || selection?.object!=="path" || selection.positions.length!==3 ||
      !selection.positions.every(({index,position})=>{
        const move=moves[index];
        return sides.includes(position) && move.effect==="test" && !move.locksUntilBypass &&
          move.response===`The first foothold on the ${position} path holds firm. Its far end is out of sight.`;
      })) return;
  return selection.positions.map(({index})=>({index,action:moves[index].action}));
}

export function crossingDecision(puzzle:Puzzle) {
  if (!footingTests(puzzle)) return;
  const suggestions=sides.map(side=>`Follow the ${side} path`);
  if (!lockingChoices(puzzle,suggestions,0)) return;
  return {question:"You can test the footing safely. Following a path is your one chance. A wrong turn blocks all three. Which path leads to your goal?",suggestions};
}

function tabChoices(puzzle:Puzzle) {
  const actions=sides.map(side=>`Press the ${side} tab`);
  return lockingChoices(puzzle,actions,0) ? actions : undefined;
}

function lockingChoices(puzzle:Puzzle,actions:string[],step:number) {
  const moves=puzzle.mechanics?.moves?.filter(m=>m.at===step && actions.includes(m.action)) ?? [];
  return moves.length===3 && new Set(moves.map(m=>m.action)).size===3 &&
    moves.filter(m=>m.effect==="advance" && !m.locksUntilBypass).length===1 &&
    moves.filter(m=>m.effect==="test" && m.locksUntilBypass).length===2;
}

// After hearing both sources, players can act directly or compare them.
// Use physical order throughout, independent of the solution and move order.
export function clueDecision(puzzle:Puzzle,step=0) {
  if (puzzle.writtenSources?.length!==2 || step<0 || step>1) return;
  const tabs=!step && tabChoices(puzzle);
  if(tabs) return {question:"Which tab releases the lid? Leave the two holding the glass alone.",suggestions:[...tabs,"Compare the clues"]};
  const choice=!step && (socketDecision(puzzle) ?? crossingDecision(puzzle));
  if (choice) return {...choice,suggestions:[...choice.suggestions,"Compare the clues"]};
  const keys=puzzle.mechanics?.keyBank && !step;
  if (!keys && !/\bfirst and last calls\b/i.test(puzzle.mechanics?.orientation ?? "")) return;
  const suggestions=keys ? sides.map(side=>`Press the ${side} key`) :
    ["low","middle","high"].map(pitch=>step ? `Strike the ${pitch} gong` : `Ring the ${pitch} bell`);
  if (!lockingChoices(puzzle,suggestions,step)) return;
  const question=keys ? "Which key will you press? A wrong press locks the keys. You can test a spring first." :
    `Which ${step ? "gong will you strike for the last call" : "bell will you ring for the first call"}? A wrong note locks the instruments. You can test a pitch first.`;
  return {question,suggestions:[...suggestions,"Compare the clues"]};
}

function listeningTest(intent:string,puzzle:Puzzle) {
  if (!/\bsay [“"]test[”"] with a pitch and instrument to listen safely/i.test(puzzle.mechanics?.orientation ?? "")) return;
  intent=intent.replace(/\b(low|middle|high)[ -]pitch(?:ed)? (bell|gong)\b/i,"$1 $2")
    .replace(/^say [“"]test[”"] with (?:the )?(low|middle|high) pitch and (?:the )?(bell|gong)[.!]?$/i,"test $1 $2 to listen safely");
  const target=intent.match(/^say [“"]test (?:the )?((?:low|middle|high)[ -](?:bell|gong))[.!]?[”"](?: to listen safely| to hear (?:the )?\1)?[.!]?$/i)?.[1]
    ?? intent.match(/^(?:safely test|(?:continue|complete) (?:the )?safe test of) (?:the )?((?:low|middle|high)[ -](?:bell|gong))[.!]?$/i)?.[1]
    ?? intent.match(/^(?:carry out|do|perform|complete|continue) (?:the )?((?:low|middle|high)[ -](?:bell|gong)) test[.!]?$/i)?.[1]
    ?? intent.match(/^test (?:the )?((?:low|middle|high)[ -](?:bell|gong)) (?:aloud|to listen safely|without committing a note)[.!]?$/i)?.[1];
  if (!target) return;
  const label=`test ${target.toLowerCase().replace("-"," ")}`;
  const matches=puzzle.mechanics?.moves?.filter(m=>command(m.action)===label);
  if (matches?.length && matches.every(m=>m.effect==="test" && !m.locksUntilBypass)) return label;
}

function operation(intent: string, puzzle: Puzzle) {
  intent=directRequest(intent);
  const moves=puzzle.mechanics?.moves;
  if (/\bpull\b/i.test(puzzle.mechanics?.orientation ?? "") &&
      moves?.some(m=>command(m.action)==="pull handle") &&
      !moves.some(m=>/^pull\b/.test(command(m.action)) && command(m.action)!=="pull handle"))
    intent=intent.replace(/^((?:put|place) (?:the )?peg in (?:the )?(?:left|middle|right) socket (?:and|then|and then) pull)[.!]?$/i,"$1 the handle");
  // Resolve an exact device name before parsing a placement plus preview.
  // Keep the selected side and any conditions intact.
  if (puzzle.mechanics?.socketBoard && command(puzzle.title).endsWith(" peg"))
    intent=intent.replace(/^((?:place|put|move|insert|set|lift|remove) (?:the )?)([\p{L} -]+? peg)\b/iu,
      (whole,verb,title)=>command(title)===command(puzzle.title) ? `${verb}peg` : whole);
  if (/\btest the footing safely from here\b/i.test(puzzle.mechanics?.orientation ?? "")) {
    const tiled=/\bthree tiled paths bend out of sight behind screens\b/i.test(puzzle.setup);
    const cross=intent.match(/^(take|follow) the (left|right|middle)(-hand)? (?:(tile|tiled|screened) )?path(?: (across|through the screened fork|to reach the (\p{L}+)))?[.!]?$/iu);
    if(cross && !(cross[3] && cross[2].toLowerCase()==="middle") &&
        (tiled || !cross[4] && !/^through/i.test(cross[5] ?? "")) &&
        (!cross[6] || command(puzzle.mechanics?.orientation ?? "").includes(`reach ${cross[6].toLowerCase()} left middle and right paths`)))
      intent=`Follow the ${cross[2]} path`;
    const tap=tiled && intent.match(/^(?:safely )?tap the first tile of the (left|right|middle)(?:-hand)? path(?: safely)?[.!]?$/i);
    if(tap && puzzle.mechanics?.moves?.some(m=>!m.at && m.effect==="test" && !m.locksUntilBypass &&
        command(m.action)===`test ${tap[1].toLowerCase()} path`))
      intent=`Test the ${tap[1]} path`;
    // A destination on a preview is a hypothesis. Require a physical side
    // and a named possibility; the first foothold never proves the far end.
    const preview=intent.match(/^(?:safely )?test the (left|middle|right) path(?: towards? the (\p{L}+))?[.!]?$/iu);
    if (preview && (!preview[2] || circuits(puzzle)?.includes(preview[2].toLowerCase())) &&
        puzzle.mechanics?.moves?.some(m=>!m.at && m.effect==="test" && !m.locksUntilBypass &&
          command(m.action)===`test ${preview[1].toLowerCase()} path`))
      intent=`Test the ${preview[1]} path`;
    if (/\b(?:at|mark|marks) the fork\b/i.test(puzzle.setup))
      intent=intent.replace(/^(test [\p{L} ’'-]+) from the fork[.!]?$/iu,"$1 from here");
    intent=intent.replace(/^test (?:the )?(left|middle|right) path['’]s footing(?: safely)?( from here)?[.!]?$/i,"test the footing of the $1 path$2")
      .replace(/^test the footing (?:of|on) the (left|middle|right) (path|trail) (?:safely|cautiously) from here[.!]?$/i,"test the footing of the $1 $2 from here")
      .replace(/^test the footing cautiously from here[.!]?$/i,"test the footing safely from here")
      .replace(/^test the footing of the paths( safely)?( from here)?[.!]?$/i,"test footing$1$2");
    // A stated goal cannot select a side. Accept a named barrier only
    // when opening it is the station's public purpose.
    const goal=intent.match(/^((?:take|follow) the (?:left|middle|right) (?:path|trail)) towards? the (release|gate|door|hatch|bridge|shutter)[.!]?$/i);
    if(goal) {
      const obstacle=goal[2].toLowerCase();
      const orientation=puzzle.mechanics?.orientation ?? "";
      if(obstacle==="release" ? /\brelease\b/i.test(orientation) :
          new RegExp(`^To (?:open|unlock|raise|lower) the ${obstacle}\\b`,"i").test(orientation))
        intent=goal[1];
    }
  }
  if (puzzle.mechanics?.socketBoard) {
    // A mistaken expectation about a safe preview is not a commitment.
    // Only accept it if this very setting explains the limit to the player.
    const sound=intent.match(/^((?:place|put|insert|set|move) (?:the )?peg (?:in|into|to) (?:the )?(left|middle|right) socket) to preview (?:its|the) sound[.!]?$/i);
    if(sound && puzzle.mechanics.moves?.some(m=>!m.at && !m.locksUntilBypass &&
        m.response.endsWith(silentPreview) && socketPreview(puzzle,m.action)?.position===sound[2].toLowerCase()))
      intent=sound[1];
    // A terminal count is unambiguous. "Once the lamp lights" is a
    // condition and must still reach the normal clarification guard.
    intent=intent.replace(/^(pull (?:the )?(?:[\p{L}-]+ )?handle) once[.!]?$/iu,"$1");
    // Reading the automatic light between two unconditional commands is
    // already covered by the placement response. Keep the explicit pull.
    if (puzzle.mechanics.socketBoard.reset==="free" && /\bglass strip\b/i.test(puzzle.mechanics.orientation ?? "")) {
      intent=intent.replace(/^(.*\bsocket) (?:and|to) preview (?:the |its )?glass[ -]strip(?: light)?(?= without pulling (?:the )?handle[.!]?$|[.!]?$)/i,"$1 to preview the light");
      // Keep the explicit exclusion for the reset-and-place validator. It
      // still requires a selected peg and an available free lift.
      if (puzzle.mechanics.moves?.some(m=>m.at===1 && command(m.action)==="pull handle"))
        intent=intent.replace(/^((?:lift|remove) (?:the )?peg, (?:place|put|insert|set) (?:it|the peg) (?:in|into) (?:the )?(?:left|middle|right) socket),? and (?:observe|read|inspect|watch) the glass[ -]strip,? (without pulling (?:the )?handle)[.!]?$/i,"$1 $2");
      if (/\bpreview light on glass strip\b/.test(command(puzzle.mechanics.orientation ?? "")))
        intent=intent.replace(/^((?:place|put|insert|set) (?:the )?peg (?:in|into) (?:the )?(?:left|middle|right) socket) and (?:read|inspect|observe) the preview light on the glass[ -]strip[.!]?$/i,"$1");
      const chain=intent.match(/^((?:place|put|move|insert|set) (?:the )?peg (?:in|into|to) (?:the )?(left|middle|right) socket), (?:inspect|read|watch|check) the glass strip, (?:and|then) pull the handle[.!]?$/i);
      if (chain && puzzle.mechanics.moves?.some(m=>!m.at && !m.locksUntilBypass &&
          socketPreview(puzzle,m.action)?.position===chain[2].toLowerCase()))
        intent=`${chain[1]} then pull the handle`;
    }
    // A named hypothesis never selects the socket or confirms its service.
    const trial=intent.match(/^((?:place|put|move|insert|set) (?:the )?peg (?:in|into|to) (?:the )?(left|middle|right) socket) (?:and preview it|to (?:(?:preview|test) it|(?:test|check) (?:its|the) light|test (?:the )?(\p{L}+) setting))[.!]?$/iu);
    if (trial && puzzle.mechanics.socketBoard.reset==="free" &&
        (!trial[3] || circuits(puzzle)?.some(label=>label.toLowerCase()===trial[3].toLowerCase())) &&
        puzzle.mechanics.moves?.some(m=>!m.at && !m.locksUntilBypass &&
          socketPreview(puzzle,m.action)?.position===trial[2].toLowerCase())) intent=trial[1];
    if (puzzle.mechanics.socketBoard.reset==="free" && puzzle.mechanics.moves?.some(m=>
        m.at===1 && m.effect==="test" && !m.locksUntilBypass && command(m.action)==="lift peg"))
      intent=intent.replace(/^(?:lift|remove) (?:the )?peg(?: free| to reset(?: it| the board| the selection)?)?[.!]?$/i,"Lift the peg");
    intent=intent.replace(/^physically (?=(?:place|put|move|insert) )/i,"")
      .replace(/^((?:place|put|move|insert|set) (?:the )?peg (?:in|into|to) (?:the )?(?:left|middle|right) socket) (?:and|to) preview (?:the |its )?light(?: on the glass[ -]strip)?[.!]?$/i,"$1")
      .replace(/^try to (?=pull (?:the )?handle\b)/i,"");
    if (/\bglass strip\b/i.test(puzzle.mechanics.orientation ?? ""))
      intent=intent.replace(/^((?:place|put|move|insert|set) (?:the )?peg (?:in|into|to) (?:the )?(?:left|middle|right) socket)(?:,? then| and(?: then)?) (?:inspect|observe|watch|check|examine|read|look at) (?:the |its )?(?:glass[ -]strip(?:(?:['’]s)? (?:preview(?: light)?|light|line|colou?r))?|preview(?: on the glass[ -]strip)?)[.!]?$/i,"$1");
  }
  intent=listeningTest(intent,puzzle) ?? intent;
  if (/\bfirst and last calls\b/i.test(puzzle.mechanics?.orientation ?? "")) {
    if (puzzle.mechanics?.moves?.some(m=>m.locksUntilBypass && /\bdampers\b/i.test(m.response)))
      intent=intent.replace(/^((?:ring|strike|test) (?:the )?(?:low|middle|high) (?:bell|gong)) while (?:keeping|staying) clear of the raised dampers[.!]?$/i,"$1");
    intent=intent.replace(/^(?:try to|attempt to|continue trying to|(?:continue|complete) the attempt to) (?=(?:strike|ring|test) )/i,"")
      .replace(/^continue (strik|ring|test)ing /i,(_,stem)=>`${stem.toLowerCase()==="strik" ? "strike" : stem} `)
      .replace(/^((?:ring|strike|test) )(?:the )?(low|middle|high) (?:note|pitch) on (?:the )?(bell|gong)\b/i,"$1$2 $3")
      .replace(/^((?:ring|strike|test) (?:the )?(?:low|middle|high))[ -]note (bell|gong)[.!]?$/i,"$1 $2")
      .replace(/^((?:ring|strike) (?:the )?(?:low|middle|high)(?:[ -]pitch(?:ed)?)? (?:bell|gong)) firmly(?= (?:as|for|to commit|with its) )/i,"$1")
      .replace(/^((?:ring|strike) (?:the )?(?:low|middle|high)(?:[ -]pitch(?:ed)?)? (?:bell|gong)) with its mallet[.!]?$/i,"$1");
  }
  const controls = `${puzzle.setup} ${puzzle.mechanics?.orientation ?? ""}`;
  const listen=intent.match(/^([^?;"“”.!]+?) (?:and |while )(?:listen|listening) (?:to|for) (?:its|the) (?:response|sound|note|pitch)[.!]?$/i);
  if (listen && !interpret(listen[1]).clarify && puzzle.mechanics?.moves?.some(m=>
      m.effect==="test" && !m.locksUntilBypass && command(m.action).startsWith("test ") &&
      (command(m.action)===command(listen[1]) || /\b(?:bell|gong)$/.test(command(m.action)) &&
        controlVocabulary(puzzle).get(command(m.action))?.has(command(listen[1]))))) intent=listen[1];
  // A purpose is not a second operation. Only remove it when the spoken
  // instructions give that same goal. Never infer the control from the goal.
  if (!interpret(intent).clarify && !/[.!]\s*\S/.test(intent)) {
    const goal=intent.match(/\s+to ((?:(?!\bto\b)[\p{L} -])+)[.!]?$/iu);
    if (goal) {
      const purposes=[...new Set([puzzle.setup,puzzle.mechanics?.orientation ?? ""].flatMap(line=>
        [...line.matchAll(/(?:^|[.!?]\s+)To ([\p{L} -]+), /giu)].map(m=>command(m[1]))))];
      const requested=command(goal[1]);
      const [verb,...target]=requested.split(" ");
      if (purposes.includes(requested) || target.length===1 && purposes.length===1 &&
          purposes[0].startsWith(`${verb} `) && purposes[0].endsWith(` ${target[0]}`))
        intent=intent.slice(0,goal.index);
    }
  }
  // Nominal test requests may bind only to a reversible authored test.
  const test=command(intent).match(/^(?:make|do|perform|complete|continue) (?:light |gentle )?test of (.+)$/);
  if (test && !interpret(intent).clarify && !/[.!]\s*\S/.test(intent)) {
    const target=test[1].replace(/\bspring key$/,"key");
    const previews=puzzle.mechanics?.moves?.filter(m=>m.effect==="test" && !m.locksUntilBypass &&
      command(m.action)===`test ${target}`);
    if (previews?.length===1 && !lockedKeys(puzzle,previews[0].action)) return previews[0].action;
  }
  if (/\bpeg\b/i.test(controls))
    intent = intent.replace(/^((?:place|put|insert|move|set|lift|remove) (?:the )?)([\p{L} -]+?)(?:['’]s)? peg\b/iu,
      (whole,verb,title)=>command(title)===command(puzzle.title) ? `${verb}peg` : whole);
  if (/\bglass strip\b/i.test(controls) && /\bhandle\b/i.test(controls) && /\bchannel\b/i.test(controls))
    intent = intent.replace(/(\bhandle)(?:,\s*reading|,?\s+(?:and|then) read) (?:the )?glass strip[.!]?$/i,"$1")
      .replace(/,\s*(?:and )?pull (?:the )?handle$/i," and pull the handle");
  if (/\bloose peg\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`))
    intent = intent.replace(/^((?:(?:I|we) )?(?:place|put|insert|move|set|lift|remove) (?:the )?)loose peg\b/i,"$1peg");
  if (/\bselector\b/i.test(puzzle.setup)) {
    const {destination}=selectorTerms(puzzle);
    const matches=(name:string)=>command(name)===destination || command(name)==="signal" && /\bsignal lever\b/i.test(controls);
    intent=intent.replace(/^((?:(?:I|we) )?(?:set|turn|move) (?:the )?)(\p{L}+) selector\b/iu,
      (whole,verb,name)=>matches(name) ? `${verb}selector` : whole)
      .replace(/^((?:turn|set|move) (?:the )?selector to \p{L}+)(?: for a reversible test)?,? leaving (?:the )?(signal lever|lever) untouched[.!]?$/iu,"$1 without pulling the $2")
      .replace(/^((?:select|choose) (?:the )?\p{L}+) (\p{L}+) on (?:the )?(?:(\p{L}+) )?selector[.!]?$/iu,
        (whole,verb,place,name)=>command(place)===destination && (!name || matches(name)) ? verb : whole);
    if (destination && !interpret(destination).clarify)
      intent=intent.replace(/^((?:turn|set|move) (?:the )?selector to (?:the )?\p{L}+|(?:select|choose) (?:the )?\p{L}+) (\p{L}+)(?=\s|[.!]?$)/iu,
        (whole,verb,place)=>command(place)===destination ? verb : whole);
  }
  if (/\bpreview\w*\b/i.test(puzzle.mechanics?.rule ?? "")) {
    // A comparison is safe only for the authored display and reference.
    const reference = `${puzzle.clues} ${puzzle.mechanics?.distinguishingTest} ${puzzle.setup}`;
    if (/\bledger\b/i.test(reference) && /\bsamples?\b/i.test(reference))
      intent = intent.replace(/\s+(?:to preview its colou?r against|and compare its preview with) the ledger samples[.!]?$/i,"");
  }
  // Watching a known readout is part of the move. Do not discard a second
  // operation, a condition, or an inspection of an unrelated object.
  const suffix = intent.match(/(?:(?:,\s*then|,?\s+and(?: then)?)\s+(?:inspect|observe|watch|check|examine)|,\s*(?:inspecting|observing|watching|checking|examining)) (?:its|the) ([\p{L} -]+?)[.!]?$/iu);
  if (!suffix || interpret(suffix[1]).clarify) return intent;
  const display = command(suffix[1]);
  const publicControls = command(`${puzzle.setup} ${puzzle.mechanics?.orientation ?? ""}`);
  if (puzzle.mechanics?.socketBoard?.reset==="free" && display==="glass strip preview" &&
      /\bpreview light on glass strip\b/.test(publicControls) &&
      /\b(?:left|middle|right) socket$/i.test(intent.slice(0,suffix.index))) return intent.slice(0,suffix.index);
  if (display === "channel line" && /\bchannel on glass strip\b/.test(publicControls) &&
      /\bpreviews? its channel['’]s colou?r\b/i.test(puzzle.mechanics?.rule ?? "") &&
      puzzle.mechanics?.moves?.some(m => m.effect === "test" && /\bline appears\b/i.test(m.response)))
    return intent.slice(0,suffix.index);
  if (display === "indicator lamp" && /\bselector\b/.test(publicControls) &&
      /\blamp shows (?:selected position|selection)\b/.test(publicControls)) return intent.slice(0,suffix.index);
  if (display === "preview" && (puzzle.mechanics?.socketBoard || /\bpreview\w*\b/i.test(puzzle.mechanics?.rule ?? "")) ||
      /\b(?:strip|lamp|indicator|pointer|gauge|display|dial|light)$/.test(display) &&
      ` ${publicControls} `.includes(` ${display} `)) return intent.slice(0,suffix.index);
  return intent;
}

// A device can be named in full or by its authored type. Resolve that name
// against the room before inspecting progress: a selected socket, lock or
// hidden prerequisite must never decide which device the player meant.
function controlNames(puzzle:Puzzle) {
  const title = command(puzzle.title);
  const names = new Set([title]);
  if (title.endsWith(" shutter")) names.add("shutter");
  if (puzzle.mechanics?.socketBoard) {
    const device=title.split(" ").at(-1)!;
    if (["selector","board","panel","console","mechanism","station"].includes(device)) names.add(device);
    // A short device name needs independent support in the public setup.
    if (/^\p{L}{4,}$/u.test(device) && ` ${command(puzzle.setup)} `.includes(` ${device} `)) names.add(device);
    if (title.endsWith(" peg")) names.add(title.slice(0,-4)+" board");
  }
  return names;
}

function namedControl(text:string,puzzle:Puzzle) {
  if (!/^(?:please |i )?pull\b/i.test(text.trim()) || /[?;"“”]|[.!]\s*\S/.test(text) || interpret(text).clarify) return text;
  const request = command(text);
  for (const name of controlNames(puzzle)) {
    const prefix = `pull ${name} `;
    if (!name || !request.startsWith(prefix)) continue;
    const control=request.slice(prefix.length);
    if (/^handle\b/.test(control) || name===command(puzzle.title) && /^lever\b/.test(control))
      return `pull ${control}`;
  }
  return text;
}

const surveyPrefix=/^(?:inspect|examine|check) (?:the )?(?:mechanism|controls|board|control station) (?:and|then|and then) /i;
const previewCommand=/^preview (?:the )?(left|middle|right) socket(?: with (?:the )?peg)?[.!]?$/i;

export function inspectionPreview(puzzle:Puzzle,intent:string) {
  if (puzzle.mechanics?.socketBoard?.reset!=="free" ||
      !/\bplace the peg to preview a light on the glass strip\b/i.test(puzzle.mechanics.orientation ?? "")) return;
  const request=intent.trim();
  if (!surveyPrefix.test(request)) return;
  const operation=request.replace(surveyPrefix,"");
  const preview=operation.match(previewCommand);
  if (preview) return `Place the peg in the ${preview[1].toLowerCase()} socket`;
  return operation.match(/^((?:place|put|insert) (?:the )?peg (?:in|into) (?:the )?(?:left|middle|right) socket(?: to preview (?:the |its )?(?:glass strip|light))?)[.!]?$/i)?.[1];
}

export function inspectionPassage(actor:string) {
  return `${actor} examines the mechanism. The peg previews a light on the glass strip; the handle commits the choice.`;
}

function selected(action: string, intent: string, puzzle: Puzzle, setting?:string): boolean {
  const placement=inspectionPreview(puzzle,intent);
  if (placement) return !setting && !!socketPreview(puzzle,action) && selected(action,placement,puzzle);
  const request = namedControl(operation(intent,puzzle),puzzle);
  if (puzzle.mechanics?.keyBank) {
    const spring=request.match(/^test (?:the )?(left|middle|right) key['’]s spring(?: for (?:the )?(\p{L}+))?[.!]?$/iu) ??
      (puzzle.mechanics.keyBank.directPins ? request.match(/^test (?:the )?(left|middle|right) (?:key )?spring(?: for (?:the )?(\p{L}+))?[.!]?$/iu) : null);
    if(spring?.[2] && !circuits(puzzle)?.includes(spring[2].toLowerCase())) return false;
    const safe=spring ?? request.match(/^(?:safely )?light[ -]test (?:the )?(left|middle|right) (?:spring )?key[.!]?$/i) ??
      request.match(/^test (?:the )?(left|middle|right) (?:spring )?key['’]s light without pressing it[.!]?$/i) ??
      (puzzle.mechanics.keyBank.directPins ? request.match(/^(?:lightly )?test (?:the )?(left|middle|right) (?:spring )?key without (?:engaging|moving|depressing) (?:its|the) pin[.!]?$/i) : null) ??
      request.match(/^(?:lightly )?test (?:the )?(left|middle|right) (?:spring )?key (?:with a light (?:press|touch)|without pressing it (?:fully|down))[.!]?$/i) ??
      request.match(/^(?:use|make|perform) a (?:safe )?light test (?:on|of) (?:the )?(left|middle|right) (?:spring )?key(?: to identify (?:its service|what it serves))?[.!]?$/i);
    if (safe) return command(action)===`test ${safe[1].toLowerCase()} key` &&
      !!puzzle.mechanics.moves?.some(m=>m.action===action && m.effect==="test" && !m.locksUntilBypass);
  }
  const replace=request.match(/^(?:lift|remove) (?:the )?peg(?: to reset(?: it| the board)?)?(?:,? then| and(?: then)?|,) (?:place|put|insert|set) (?:it|the peg) (?:in|into) (?:the )?(left|middle|right) socket(?: to preview (?:its |the )?(?:light( on the glass strip)?|colou?r|setting))?(?: without pulling (?:the )?handle)?[.!]?$/i);
  if (replace) {
    const board=puzzle.mechanics?.socketBoard;
    return board?.reset==="free" && !!socketPreview(puzzle,setting) &&
      (!replace[2] || /\bglass strip\b/i.test(puzzle.mechanics?.orientation ?? "")) &&
      !!puzzle.mechanics?.moves?.some(m=>m.at===1 && m.effect==="test" && !m.locksUntilBypass && command(m.action)==="lift peg") &&
      selected(action,`Place the peg in the ${replace[1]} socket`,puzzle);
  }
  const previewOnly = request.match(/^([^.!?;"“”]+?)\s*,?\s+(?:without pulling|but (?:do not|don['’]t) pull) (?:the )?(signal lever|lever|handle)[.!]?$/i);
  if (previewOnly) {
    const control = command(previewOnly[2]).replace(/^signal /,"");
    // Strip only a witnessed readout, before testing the remaining choice.
    const choice = operation(previewOnly[1].replace(/,$/,""),puzzle);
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
    const preview = command(request).match(/^(?:(?:set|turn|move) selector to |(?:select|choose) )(?:marked )?([\p{L}\p{N}]+)(?: position| setting)? without pulling (?:signal )?lever$/u);
    if (preview) return preview[1] === selector[1];
  }
  const keep = command(request).match(/^leave selector at (\p{L}+) and send signal$/u);
  if (keep && !/[?;"“”]|[.!]\s*\S/.test(intent))
    return selected(action,`Pull the signal lever to commit the lit ${keep[1]} selection`,puzzle,setting);
  const parsed = interpret(request);
  if (parsed.clarify || /[.!]\s*\S/.test(intent) && !listeningTest(intent,puzzle)) return false;
  const label = command(action);
  if (/^(?:press|test|select) (?:left|middle|right) key$/.test(label) && (puzzle.mechanics?.keyBank || /\bspring keys\b/i.test(puzzle.setup))) {
    const pin = bankSide(puzzle) && directPin(request);
    if (pin) return label===`press ${pin.side} key`;
    const purpose=command(puzzle.mechanics?.orientation?.split(",")[0] ?? "");
    const raw=command(request);
    // A player can name the product without repeating its provenance
    // ("prepare a wax impression" for "prepare a wax impression of the seal").
    // Match the purpose only; the selected side still determines the result.
    const product=purpose.match(/^(to (?:prepare|make|create) (?:\p{L}+ ){0,2}\p{L}+) of [\p{L} ]+$/u)?.[1];
    const suffix=[purpose,product].find(p=>p?.startsWith("to ") && raw.endsWith(` ${p}`));
    const key = (suffix ? raw.slice(0,-suffix.length-1) : raw)
      .replace(/\b(?:center|centre)\b/,"middle").replace(/ key directly$/," key").replace(/\bspring key$/,"key");
    // The position is the player's selection. A stated function is a
    // hypothesis, never permission to silently move to the winning side.
    const named=key.match(/^(press|test) (left|middle|right) (\p{L}+) key$/u);
    const functions=circuits(puzzle);
    const probe=key.match(/^(?:lightly )?test (left|middle|right) key for (\p{L}+)$/u);
    if (probe && functions?.includes(probe[2])) return label===`test ${probe[1]} key` &&
      !!puzzle.mechanics?.moves?.some(m=>m.action===action && m.effect==="test" && !m.locksUntilBypass);
    if (named && functions?.includes(named[3])) return label===`${named[1]} ${named[2]} key`;
    const test=key.match(/^(?:lightly )?test (left|middle|right) ([\p{L} ]+) key$/u);
    if (test && command(puzzle.title)===`${test[2]} keys` && label===`test ${test[1]} key`)
      return !!puzzle.mechanics?.moves?.some(m=>m.action===action && m.effect==="test" && !m.locksUntilBypass);
    if (key === label) return true;
    if (puzzle.mechanics?.keyBank || /\b(?:light test|light selection|select lightly)\b/i.test(`${puzzle.mechanics?.rule} ${puzzle.mechanics?.orientation}`)) {
      const light = key.match(/^(lightly )?(select|test|press) (left|middle|right) (?:spring )?key( lightly)?(?: to inspect (?:it|its response))?$/);
      if (light && (light[1] || light[4] || light[2]==="test")) {
        const side = light[3];
        const preview = puzzle.mechanics?.moves?.find(m=>m.at===0 && command(m.action)===`test ${side} key` && m.effect==="test") ??
          puzzle.mechanics?.moves?.find(m=>m.at===0 && command(m.action)===`select ${side} key` &&
            (m.effect==="test" || m.effect==="advance" && puzzle.mechanics!.steps!.length>1));
        return preview?.action===action;
      }
      const press = key.match(/^(?:fully (?:press|depress) (left|middle|right) key|(?:press|depress) (left|middle|right) (?:spring )?key (?:fully|down))$/);
      if (press) return label === `press ${press[1] ?? press[2]} key`;
    }
    return false;
  }
  const active = setting && command(setting).match(/^(?:select|test|place peg in) (\w+)(?: socket)?$/)?.[1];
  const dispatch = command(request).match(/^pull signal lever to (?:commit lit (\p{L}+) selection|send ([\p{L} ]+) down selected (\p{L}+) (\p{L}+))$/u);
  if (dispatch) return label === "pull lever" && !!setting && active === (dispatch[1] ?? dispatch[3]) &&
    /\bsignal lever\b/i.test(puzzle.setup) && /\blamp shows the selected position\b/i.test(puzzle.setup) &&
    (!dispatch[2] || dispatch[2]===selectorTerms(puzzle).payload && dispatch[4]===selectorTerms(puzzle).destination) &&
    puzzle.mechanics?.moves?.some(m => !m.at && m.action === setting && m.effect === "advance" &&
      command(setting) === `select ${active}`) === true;
  if (label === "pull lever" && active && /\bsignal lever\b/i.test(puzzle.setup) &&
      (command(request)==="pull signal lever firmly" || selectorTerms(puzzle).payload &&
       command(request)===`pull signal lever to signal ${selectorTerms(puzzle).payload} to depart`)) return true;
  // A purpose can name the load without naming a different destination.
  // Only accept a load explicitly identified in the spoken instructions.
  const send = command(request).match(/^pull (?:signal )?lever to (?:route|send) ([\p{L} -]+)$/u);
  if (send && /^pull (?:signal )?lever$/.test(label) && active &&
      /\bselector\b/i.test(puzzle.setup) && /\bsignal lever\b/i.test(puzzle.setup)) {
    const load = command(puzzle.mechanics?.orientation ?? "").match(/\b(?:choose|select) \p{L}+ for ([\p{L} -]+?) selector\b/u)?.[1];
    if (send[1] === load || send[1] === "signal" && /\bpull lever to send signal\b/.test(command(puzzle.mechanics?.orientation ?? ""))) return true;
  }
  const restated = command(request).match(/^pull (?:signal )?lever (?:with|while) (?:(?:(\w+) )?selector (?:is )?(?:set to|at|on|pointing to) (\w+)|(\w+)(?: (\w+))? (?:is )?selected)$/);
  if (restated) return /^pull (?:signal )?lever$/.test(label) && active === (restated[2] ?? restated[3]) &&
    (!restated[1] || restated[1]===selectorTerms(puzzle).destination || restated[1]==="signal") &&
    (!restated[4] || restated[4]===selectorTerms(puzzle).destination) &&
    /\bselector\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`);
  if (label==="pull handle" && puzzle.mechanics?.socketBoard?.commit==="handle" &&
      /^pull handle (?:to commit peg s (?:current )?(?:selection|setting)|to commit(?: (?:current|selected|active) (?:setting|selection|socket|position))?|with peg (?:where it is|in (?:its )?current (?:socket|position)))$/.test(command(request)))
    return !!socketPreview(puzzle,setting);
  if (label === "pull handle" && (puzzle.mechanics?.socketBoard || /\bchannel\b/i.test(puzzle.mechanics?.orientation ?? ""))) {
    const commitSetting = command(request).match(/^pull handle to commit (left|middle|right) (?:setting|socket)$/);
    if (commitSetting && setting) return active === commitSetting[1] &&
      puzzle.mechanics?.moves?.some(m => !m.at && m.action === setting && ["test","advance"].includes(m.effect) &&
        command(setting).endsWith(`${active} socket`)) === true;
    if (command(request) === "pull handle to test channel" && freeReset(puzzle)) return true;
    const restatedPeg = command(request).match(/^pull handle (?:(?:with|while) peg (?:is )?|to commit peg )in (left|middle|right) socket$/);
    if (restatedPeg) return !!setting && active === restatedPeg[1] &&
      /^(?:test|place peg in) \w+ socket$/.test(command(setting)) &&
      puzzle.mechanics?.moves?.some(m => !m.at && m.action === setting && ["test","advance"].includes(m.effect)) === true;
    const reveal = command(request).match(/^pull handle to (?:show|reveal) (?:(\w+) socket s |its )?channel$/);
    if (reveal?.[1] && setting) return active === reveal[1];
    if (reveal) return !reveal[1] || !!puzzle.mechanics?.moves?.some(m => m.at === 0 &&
      m.effect === "advance" && command(m.action) === `place peg in ${reveal[1]} socket`);
  }
  const fromSocket = command(request).match(/^(lift|remove|withdraw) peg from (left|middle|right) socket$/);
  if (fromSocket) return label === `${fromSocket[1]} peg` && !!setting && active === fromSocket[2] &&
    freeReset(puzzle) &&
    puzzle.mechanics?.moves?.some(m => !m.at && m.action === setting && ["test","advance"].includes(m.effect) &&
      command(setting).endsWith(`${active} socket`)) === true;
  if (/^(?:lift|remove|withdraw) peg$/.test(label) && freeReset(puzzle) &&
      (command(request) === `reset ${command(puzzle.title)}` || command(request) === "reset peg")) return true;
  if (controlVocabulary(puzzle).get(label)?.has(command(request))) return true;
  // A purpose clause may restate the recorded selection but never change
  // it. Require the preceding advance and the exact same named setting.
  const commit = command(request).match(/^pull (signal )?(handle|lever) to (?:commit|send) ([\p{L}\p{N}]+)(?: (\p{L}+))?$/u);
  if (commit && label === `pull ${commit[2]}` && (!commit[1] || /\bsignal lever\b/i.test(puzzle.setup))) {
    if (commit[4] && !["socket","signal","selection",selectorTerms(puzzle).destination].includes(commit[4])) return false;
    if (active && active !== commit[3]) return false;
    const at = puzzle.mechanics?.moves?.find(m => m.action === action)?.at;
    return !!at && !!puzzle.mechanics?.moves?.some(m => m.at === at-1 && m.effect === "advance" &&
      (command(m.action) === `place peg in ${commit[3]} socket` && commit[4] === "socket" ||
       command(m.action) === `select ${commit[3]}` && commit[4] !== "socket"));
  }
  // A preview places the peg but never commits the handle. Only recognize
  // this distinction when the prepared rule explicitly establishes it.
  if (hasPreview(puzzle) && (puzzle.mechanics?.socketBoard || /\bhandle\b/i.test(puzzle.mechanics?.orientation ?? ""))) {
    const shift = command(request).match(/^move peg from (left|middle|right) socket (?:to|into) (left|middle|right) socket$/);
    if (shift) return !!setting && active === shift[1] && shift[1] !== shift[2] &&
      puzzle.mechanics?.moves?.some(m => !m.at && m.action === setting &&
        ["test","advance"].includes(m.effect) && command(setting).endsWith(`${active} socket`)) === true &&
      freeReset(puzzle) && selected(action,`Move peg to ${shift[2]} socket`,puzzle);
    const goal=socketTarget(puzzle);
    const placementRequest=puzzle.mechanics?.socketBoard ? command(request)
      .replace(/^(?:choose|select) (left|middle|right) socket to preview$/,"place peg in $1 socket")
      .replace(/ socket to preview ([\p{L} ]+ (?:strip|display|indicator|gauge))$/u,(suffix,display)=>
        ` ${command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)} `.includes(` ${display} `) ? " socket" : suffix)
      .replace(/ socket to preview (\p{L}+) light$/u,(suffix,name)=>name===goal ? " socket" : suffix)
      .replace(/ socket to preview (?:its |that )?(?:light|setting|colou?r|selection)$/," socket") : command(request);
    const placement = placementRequest.match(/^(?:place|put|move|set|insert) peg (?:in|into|to) ([\p{L}\p{N}]+) socket(?: to preview (?:its |that )?channel(?: on ([\p{L} ]+))?)?$/u);
    if (placement?.[2] && !` ${command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)} `.includes(` ${placement[2]} `)) return false;
    if (placement && (label === `place peg in ${placement[1]} socket` || label === `test ${placement[1]} socket`) &&
        puzzle.mechanics?.moves?.some(m => m.action === action && (m.effect === "test" ||
          m.effect === "advance" && m.at + 1 < (puzzle.mechanics?.steps?.length ?? 0)))) return true;
  }
  const selection = label.match(/^(?:select|choose|test) ([\p{L}\p{N}]+)(?: position| setting)?$/u);
  if (selection && /\bselector\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`)) {
    const setting = command(request).match(/^(?:(?:set|turn|move) selector to |(?:select|choose) )(?:marked )?([\p{L}\p{N}]+)(?: position| setting)?$/u);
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
  if (interpret(request).excluded || /[?;"“”‘’']/.test(request) || /[?"“”]/.test(price)) return false;
  const choice = request.trim().replace(/(?:\s+and|,|\.)\s*(?:I|we)?$/i, "").trim();
  const label = command(action);
  // A later use is not a present activation. Only bind a separate commitment
  // clause when it names the prepared alternative, not an unrelated action.
  const commitment = choice.match(/^bypass ([\w ]+)\. leave ([\w ]+) and commit to using ([\w ]+?)(?: after [\w]+)?$/i);
  if (commitment) {
    if (interpret(commitment[1]).clarify || interpret(commitment[2]).clarify ||
        interpret(commitment[3]).clarify || label !== `bypass with ${command(commitment[3])}`) return false;
  } else if (interpret(choice).clarify || command(choice) !== label &&
      !(/^open \w+ bypass$/.test(label) && command(choice)===`${label} fully`)) return false;
  if (price.trim().replace(/^that\s+/i,"").replace(/[.!]$/,"").toLowerCase() === cost.trim().replace(/[.!]$/,"").toLowerCase()) return true;
  if (/[;‘’']/.test(price) || interpret(price).excluded) return false;
  const payment = command(price).replace(/^that /,"");
  // A conjunction is a set of obligations, not a choice. Reordering is
  // harmless only when each full clause still occurs exactly once.
  const paid=payment.split(" and ");
  const required=command(cost).split(" and ");
  if (required.length>1 && paid.length===required.length && !interpret(price).condition &&
      !/[.!]\s*\S/.test(price) && !/\b(?:but|except|instead|only|then|or)\b/i.test(price)) {
    if (required.slice().sort().join("|")===paid.slice().sort().join("|")) return true;
    // Legacy linked effects: a material spills and damages a second object.
    const loss=required[0].match(/^(?:some )?(?:stored )?([\p{L} ]+) spills into [\p{L} ]+$/u);
    const impact=required[1].match(/^(flood|damage|stain|ruin|destroy|block)s ([\p{L} ]+)$/u);
    if (loss && impact && paid.length===2) {
      const verb=impact[1];
      const affected=`${verb}${verb.endsWith("e") ? "d" : "ed"} ${impact[2]}`;
      return paid.includes(affected) && paid.some(p=>p===`spilled ${loss[1]}` || p===`${loss[1]} spill` ||
        p===`${loss[1].replaceAll(" ","")} spill`);
    }
  }
  if (/\band\b/i.test(cost)) return false;
  if (interpret(price).clarify || /[.!]\s*\S/.test(price)) return false;
  const affected = payment.match(/^cost to (.+)$/)?.[1];
  if (affected) return terms(affected).length >= 2 && command(cost).endsWith(` ${affected}`);
  // Allow a shortened description of the actual harm ("flooding the mill yard").
  const harm = payment.replace(/^(\w+)ing /, "$1 ");
  return terms(harm).length >= 3 && command(cost).endsWith(` ${harm}`);
}

// A single hero may explicitly perform consecutive prepared steps. Match
// every clause in order; never cherry-pick a setting from a longer request.
// A free lift belongs to the replacement, not to a third mechanism step.
// Validate it against the prior setting before parsing either kind of pull.
function replacementPull(puzzle:Puzzle,request:string,setting?:string) {
  const match=request.match(/^((?:lift|remove) (?:the )?peg(?:,? then| and(?: then)?|,) (?:place|put|insert|set) (?:it|the peg) (?:in|into) (?:the )?(left|middle|right) socket),? (?:and then|and|then) pull (?:the )?handle[.!]?$/i);
  if (!match || !puzzle.mechanics?.moves?.some(m=>!m.at && socketPreview(puzzle,m.action)?.position===match[2].toLowerCase() &&
      selected(m.action,match[1],puzzle,setting))) return request;
  return `Place the peg in the ${match[2]} socket then pull the handle`;
}

function sequence(puzzle: Puzzle, start: number, intent: string, setting?:string) {
  const moves = puzzle.mechanics?.moves;
  if (!moves || interpret(intent).excluded || /[.!]\s*\S/.test(intent)) return;
  const request=replacementPull(puzzle,operation(intent,puzzle).trim(),setting);
  const calls=/\bfirst and last calls\b/i.test(puzzle.mechanics?.orientation ?? "") &&
    request.match(/^((?:play|sound) (?:the )?(?:low|middle|high) bell first) (?:and|then|and then) (?:the )?((?:low|middle|high) gong last)[.!]?$/i);
  const clauses = calls ? [calls[1],`play ${calls[2]}`] :
    request.split(/\s*,\s*(?:(?:and|then)\s+)?|\s+(?:and then|and|then)\s+/i);
  if (!start && command(clauses[0]) === `reset ${command(puzzle.title)}` &&
      freeReset(puzzle) && !interpret(clauses[0]).clarify) clauses.shift();
  if (clauses.length < 2 || clauses.length > 4) return;
  // A player can repeat the currently selected position before committing.
  // Keep both verbs in the narration, but credit only the new step.
  const repeat = start === 1 && clauses.length === 2 && moves.some((m,index) =>
    m.at === 0 && m.effect === "advance" && m.action === setting && reselect(puzzle,start,index) &&
    selected(m.action,clauses[0],puzzle));
  const indices: number[] = [];
  for (const [i,clause] of clauses.entries()) {
    const prior = i ? moves[indices[i-1]].action : setting;
    const matches = moves.flatMap((m,j) => m.at === (repeat ? i : start+i) && selected(m.action,clause,puzzle,prior) ? [j] : []);
    if (matches.length !== 1) return;
    const move=moves[matches[0]];
    if (move.effect !== "advance" && !(move.effect==="test" && move.locksUntilBypass && move.attempt)) return;
    indices.push(matches[0]);
  }
  // Validate every clause before executing anything. A physical lock stops
  // the remaining operations, even when they were explicitly requested.
  const stop=indices.findIndex(i=>moves[i].locksUntilBypass);
  return stop<0 ? indices : indices.slice(0,stop+1);
}

// Older practice devices describe a free, reversible demonstration in their
// rule but only store a preview and the winning handle response. Never borrow
// that response (or infer a free reset on a device with a real cost).
function demonstration(puzzle:Puzzle,intent:string,start:number,setting?:string) {
  const {rule,moves,steps} = puzzle.mechanics ?? {};
  if (!moves || steps?.length !== 2 || start > 1) return;
  const parts = replacementPull(puzzle,operation(intent,puzzle).trim(),setting).split(/\s+(?:and then|and|then)\s+/i);
  if (parts.length !== 2 || /[?;"“”]|[.!]\s*\S/.test(intent) || interpret(intent).excluded || interpret(intent).condition) return;
  // A saved selector can model the failed pull as its own step-zero reset.
  if (!start && command(parts[1])==="pull handle") {
    const placements=moves.flatMap((m,i)=>!m.at && m.effect==="test" && selectorPeg(puzzle,m.action) &&
      selected(m.action,parts[0],puzzle) ? [i] : []);
    const pulls=moves.flatMap((m,i)=>!m.at && command(m.action)==="pull handle" &&
      (m.effect==="reset" || m.effect==="test" && !m.locksUntilBypass && /\bpeg pops loose\b/i.test(m.response)) ? [i] : []);
    if(placements.length===1 && pulls.length===1) {
      const indices=[placements[0],pulls[0]];
      const quote=indices.map(i=>moves[i].response).join(" ");
      if(quote.length<=280) return {moves:indices,quote,reset:true};
    }
  }
  if (!freeReset(puzzle)) return;
  const tests = moves.flatMap((m,i) => m.at === 0 && m.effect === "test" && /^test \w+ socket$/.test(command(m.action)) &&
    selected(m.action,parts[0],puzzle) && (!start || reselect(puzzle,start,i)) ? [i] : []);
  if (tests.length !== 1) return;
  const preview = moves[tests[0]];
  const handles = moves.flatMap((m,i) => m.at === 1 && m.effect === "advance" && command(m.action) === "pull handle" &&
    selected(m.action,parts[1],puzzle,preview.action) ? [i] : []);
  if (handles.length !== 1) return;
  const position = command(preview.action).split(" ")[1];
  const response = puzzle.mechanics?.socketBoard?.wrongCommit==="lock"
    ? `A catch clicks inside the ${position} socket. The peg and handle lock. Only the backup remains.`
    : preview.demonstration ?? (/\bwrong commitment opens the demonstration for that channel\b/i.test(rule ?? "")
    ? `The ${position} channel opens for a demonstration. You can reset it freely.` : undefined);
  if (!response) return;
  const quote = `${preview.response} ${response}`;
  if (quote.length > 280) return;
  return {moves:[tests[0],handles[0]],quote};
}

// A wrong socket has a real physical position even though it earned zero
// solution steps. Never use the winning handle response for that position.
function previewFollowUp(puzzle:Puzzle,setting:string|undefined,intent:string) {
  const position = setting && command(setting).match(/^test (\w+) socket$/)?.[1];
  const mechanics = puzzle.mechanics;
  if (!position || !mechanics?.moves || !freeReset(puzzle)) return;
  const preview = mechanics.moves.find(m => m.at === 0 && m.effect === "test" && m.action === setting);
  if (!preview) return;
  const lift = mechanics.moves.findIndex(m => m.at === 1 && m.effect === "test" &&
    /^(lift|remove|withdraw) peg$/.test(command(m.action)) && selected(m.action,intent,puzzle,setting));
  if (lift >= 0) return {moves:[lift],quote:"The peg comes free. No socket is selected.",reset:true};
  if (!selected("Pull handle",intent,puzzle,setting)) return;
  const demo = demonstration(puzzle,`Place peg in ${position} socket and ${intent}`,0);
  if (demo) return {moves:[demo.moves[1]],quote:demo.quote.slice(preview.response.length).trim(),reset:false};
}

export function freeEvidence(puzzle:Puzzle) {
  const evidence = puzzle.mechanics?.proof?.evidence;
  if (!evidence || puzzle.clues.trim() !== evidence.trim()) return [];
  // A single source being free does not authorize the other sources. Legacy
  // plans use a final sentence to explicitly grant access to all of them.
  const lines = evidence.trim().split(/(?<=[.!?])\s+/);
  const access = lines.pop() ?? "";
  if (!/^(?:both|all)(?: (?:facts|sources|clues))? are (?:freely accessible|available without a roll)(?:; either can be (?:heard|consulted) first)?[.!]?$/i.test(access)) return [];
  return lines;
}

/** Preserve the proposition verbatim so dialogue can be checked against
 * both the saved callback and the public transcript, including old saves. */
export function witnessReply(fact:string) {
  const match = fact.match(/^(\p{Lu}[\p{L}'’-]*) (?:independently )?recalls that ([a-z][a-z -]+)\.$/u);
  if (!match ||
      /\b(?:he|she|they|his|her|their|you|we|if|might|could)\b/.test(match[2])) return fact;
  return `${match[1]} says, “I remember this much: ${match[2]}.”`;
}

/** The source can live in a different area from the puzzle. Only the
 * explicitly addressed, present witness can supply their own recollection. */
export function witnessClue(puzzle:Puzzle,intent:string,names:string[]) {
  const request = command(intent);
  const question = request.match(/^ask (.+?) (?:about|what (?:she|he|they) (?:recalls?|remembers?|knows?) about) (.+)$/);
  const assignment = request.match(/^ask (.+?) which (\p{L}+) (?:holds|carries|serves|contains|leads to|is assigned to) ([\p{L} ]+)$/u);
  const person = question?.[1] ?? assignment?.[1];
  if (!person || !names.includes(person) || interpret(intent.trim().replace(/\?$/,"")).clarify || /[.!]\s*\S/.test(intent)) return;
  const topic = terms(question?.[2] ?? `${assignment![2]} ${assignment![3]}`).filter(t => t.length > 3 && !/^(?:assignments?|order|positions?|layout)$/.test(t));
  const facts = freeEvidence(puzzle).filter(line => {
    const speaker = command(line).match(/^(.+?) (?:independently )?recalls (?:that )?(.+)$/);
    if (!speaker || !names.includes(speaker[1])) return false;
    if (assignment && (!` ${speaker[2]} `.includes(` ${assignment[3]} `) || !words(speaker[2]).includes(assignment[2]))) return false;
    const context = new Set(terms(`${puzzle.setup} ${speaker[2]}`).map(t => t.replace(/s$/,"")));
    return topic.length && topic.every(t => context.has(t.replace(/s$/,"")));
  });
  if (facts.length === 1) return facts[0];
}

/** An indirect clue can help without implying the witness knows the answer. */
export function relatedRecollection(puzzle:Puzzle,intent:string,names:string[]) {
  if (interpret(intent.replace(/\?$/,"")).clarify || /[.!]\s*\S/.test(intent)) return;
  const query=command(intent).match(/^ask (.+?) which (\p{L}+) (?:holds|carries|serves|contains|leads to|is assigned to) ([\p{L} ]+)$/u);
  if (!query || !names.includes(query[1]) || !command(puzzle.setup).includes(`${query[3]} ${query[2]}`)) return;
  const facts=freeEvidence(puzzle).filter(f=>command(f).startsWith(`${query[1]} recalls `) ||
    command(f).startsWith(`${query[1]} independently recalls `));
  if (facts.length===1 && words(facts[0]).includes(query[2]) && witnessReply(facts[0])!==facts[0]) return facts[0];
}

/** Legacy plans sometimes put public written observations and private NPC
 * recollections in one field. Read only a requested, explicitly free source. */
export function writtenClue(puzzle:Puzzle,intent:string,actor:string) {
  intent=directRequest(intent);
  if (/[?;"“”]|[.!]\s*\S/.test(intent) || interpret(intent).condition || interpret(intent).excluded) return;
  // Only openly readable sources qualify. Retain the player's precaution
  // without claiming that the hazard itself is safe or has changed.
  const cautious=intent.match(/^(read [\p{L} -]+?) while (?:keeping|staying) clear of the ([\p{L}-]+(?: [\p{L}-]+){0,2})[.!]?$/iu);
  if (cautious) {
    if (!puzzle.writtenSources || interpret(cautious[1]).clarify || interpret(cautious[2]).clarify) return;
    intent=cautious[1];
  }
  const socket=puzzle.mechanics?.socketBoard && socketTarget(puzzle);
  const tune=puzzle.writtenSources && /\b(?:tune|pitch)\b/i.test(puzzle.mechanics?.orientation ?? "") &&
    puzzle.mechanics?.moves?.some(m=>/^ring (?:low|middle|high) bell$/.test(command(m.action)));
  const request = command(intent).replace(/ for (?:(?:lost )?tune s )?(?:pitch|note|call) order$/u,
    suffix=>tune ? "" : suffix).replace(/ for (?:clues? to )?(\p{L}+) socket(?: assignment| clues?)?$/u,
    (suffix,target)=>socket && socket===target ? "" : suffix);
  const read=request.match(/^(?:read|inspect|study|examine|check) (?:both )?([\p{L} ]+?)( aloud)?(?: (?:beside|in|near|at) ([\p{L} ]+)| for clues(?: (?:identifying|to) (\p{L}+) key)?| to (?:identify|locate|find) (\p{L}+) key)?$/u);
  if (read) {
    const setup=` ${command(puzzle.setup)} `;
    const purpose=read[4] ?? read[5];
    const title=command(puzzle.title);
    const device=read[3] && puzzle.writtenSources && /\b(?:beside|at|near)\b/.test(request) &&
      (title===read[3] || title.split(" ").at(-1)===read[3] ||
        `${title.split(" ").at(-1)} station`===read[3] || tune && ["instruments","controls"].includes(read[3]) &&
        /\bbells and gongs\b/i.test(puzzle.setup));
    if (read[3] && !device && !setup.includes(` ${read[3]} `) || purpose &&
        !command(puzzle.mechanics?.orientation ?? "").includes(`press ${purpose} key`)) return;
    const labels=read[1].split(/ (?:and then|and|then) (?:read )?/);
    const facts=freeEvidence(puzzle);
    const names=(puzzle.writtenSources ?? ["plaque","logbook","ledger","tablet","chart","map","scroll","inscription","notice","sign"]).map(command);
    const sources=labels.map(label=>{
      const candidates=names.filter(name=>setup.includes(` ${label} `) && (label===name || label.endsWith(` ${name}`)));
      return candidates.length===1 ? candidates[0] : "";
    });
    if (labels.length<=2 && sources.every(Boolean) && new Set(sources).size===labels.length) {
      const readings=sources.map(name=>facts.filter(f=>/^The /i.test(f) && command(f).startsWith(`${name} says `)));
      if (readings.every(group=>group.length===1)) {
        const finding=readings.flat().join(" ");
        const quote=`${actor}${cautious ? " stays back and" : ""} reads the ${labels.join(" and the ")}${read[2] ?? ""}. ${finding}`;
        if (quote.length<=400) return {quote,finding,target:sources[0],second:sources[1]};
      }
    }
  }
  if (puzzle.writtenSources) return;
  const aloud = request.match(/^read ((?:\p{L}+ )?record) aloud$|^(?:inspect|search|examine) (\p{L}+) for (\p{L}+)( order)? record and read it aloud$/u);
  const underLedger = /^(?:look (?:under|beneath) ledger(?: for (?:other papers|notes?))?|lift ledger and (?:look|check) (?:beneath|underneath|under) it(?: for (?:socket order clue|notes?))?)$/.test(request);
  const drawer = request.match(/^open (desk drawer|drawer)( gently)? and (?:check|inspect|search) (?:its )?contents(?: for ([\p{L} ]+))?$/u);
  const search=request.match(/^(?:inspect|examine|check|search) (?:(\p{L}+) (?:s )?)?desk for (?:public )?(?:(\p{L}+) )?records?(?: identifying (\p{L}+) (\p{L}+)| about (\p{L}+)s| of (\p{L}+) assignments)?$/u);
  const lookup=request.match(/^(?:inspect|examine|read|check|study|search) (?:(\p{L}+) (?=ledger\b|record\b))?(ledger|desk|record|note|logbook|plaque|inscription|journal|register|sign|notice|letter|tablet|scroll|chart|map)(?: for (?:clues identifying )?(\p{L}+) (\p{L}+)(?: s (?:socket|location))?)?$/u);
  const target=underLedger ? "note" : drawer || search ? "desk" : aloud ? "record" : lookup?.[2];
  if (!target) return;
  const lines = freeEvidence(puzzle).flatMap(line => {
    const source=line.match(/^(?:The |[\p{L}]+['’]s )?((?:\p{L}+ )?record|\p{L}+)( in the desk| under the ledger)? says\b/iu);
    if (!source) return [];
    const label=command(source[1]);
    if (target==="desk" ? source[2]!==" in the desk" || !/\brecord$/.test(label) :
        label!==target && !(target==="record" && label.endsWith(" record"))) return [];
    return [{line,label,location:source[2]}];
  });
  if (lines.length !== 1) return;
  const [{line:finding,label,location}]=lines;
  const publicWords=words(`${puzzle.title} ${puzzle.setup} ${puzzle.areaId} ${label}`);
  const facts=words(finding).map(w=>w.replace(/s$/,""));
  if (!/^(?:ledger|desk|record|note)$/.test(target) &&
      (!finding.toLowerCase().startsWith(`the ${target} says `) || !words(puzzle.setup).includes(target))) return;
  if ([search?.[1],search?.[2],lookup?.[1],aloud?.[2]].some(w=>w && w!=="open" && !publicWords.includes(w))) return;
  if (aloud?.[1] && aloud[1]!==label && aloud[1]!=="record") return;
  if (aloud?.[2] && (location!==" in the desk" || (aloud[4] ?
      !/\b(?:before|after|precedes|follows)\b.*\border\b/i.test(finding) : !label.startsWith(`${aloud[3]} `)))) return;
  if (underLedger && location!==" under the ledger") return;
  if ([lookup?.[3],lookup?.[4],search?.[3],search?.[5],search?.[6]].some(w=>w && !facts.includes(w))) return;
  if (search?.[4] && search[4]!=="route" && !command(finding).includes(`${search[3]} ${search[4]}`)) return;
  const action = aloud ? (request.startsWith("read ") ? `reads the ${label} aloud` :
    `${request.startsWith("search ") ? "searches" : `${request.split(" ")[0]}s`} the ${aloud[2]}, finds the ${label} in the desk and reads it aloud`) :
    underLedger ? `${request.startsWith("lift") ? "lifts the ledger and" : ""} finds a note beneath the ledger`.trim() :
    drawer ? `opens the ${drawer[1]}${drawer[2] ?? ""} and checks its contents${drawer[3] ? ` for a ${drawer[3]}` : ""}` :
    search ? `searches the desk and finds the ${label}` :
    `${request.startsWith("read ") ? "reads" : "examines"} the ${target}`;
  const quote = `${actor} ${action}. ${finding}`;
  if (quote.length <= 400) return {quote,finding,target};
}

/** Describe what the controls do, never which setting to choose. Use only
 * advertised behavior; an orientation may describe a stale initial state. */
export function inspectControls(puzzle:Puzzle,intent:string,actor:string,setting?:string,oriented=false) {
  if (/[?;"“”]|[.!]\s*\S/.test(intent)) return;
  const request = command(intent);
  const {orientation,rule,moves} = puzzle.mechanics ?? {};
  if (!orientation || !rule || !moves) return;
  if(!setting && tabChoices(puzzle) && /^(inspect|examine|study|check) (?:brass )?(tabs|controls)$/.test(request)) {
    const line=`${actor} examines the tabs. ${orientation}`;
    if(line.length<=400) return line;
  }
  if(!setting && puzzle.context && !puzzle.mechanics?.keyBank && !puzzle.mechanics?.socketBoard &&
      /^(inspect|examine) controls$/.test(request) && clueDecision(puzzle)) {
    const line=`${actor} examines the controls. ${orientation}`;
    if(line.length<=400) return line;
  }
  if (bankSide(puzzle) && /^(inspect|examine|study|check) (?:controls|keys|spring keys|backup|manual bypass)$/.test(request)) {
    const locked = lockedKeys(puzzle,setting);
    const line = locked || /(?:backup|bypass)$/.test(request) ?
      `${actor} examines the backup instructions. ${locked ? "The steel bar still locks the keys and pins. " : ""}The instructions read: “${puzzle.fallback}”` :
      `${actor} examines the controls. ${orientation}`;
    if (line.length<=400) return line;
  }
  const subject=request.match(/^(?:inspect|examine|study|check) (.+?)(?: closely)?$/)?.[1];
  if (!subject) return;
  const display=orientation.match(/\b(lamp|pointer|indicator|display|dial) shows the (?:selection|selected position)\b/i)?.[1];
  const positions=selectorTerms(puzzle).positions;
  const selector=subject.match(/^(?:(\p{L}+) )?selector(?: and (?:its |indicator )?(\p{L}+))?$/u);
  if (display && positions && /\bselector\b/i.test(puzzle.setup) &&
      (subject==="controls" || selector && (!selector[1] || words(puzzle.setup).includes(selector[1])) &&
        (!selector[2] || selector[2]===command(display)))) {
    const position=setting && command(setting).match(/^(?:select|test) (\p{L}+)$/u)?.[1];
    if (setting && (!position || !positions.some(p=>command(p)===position) ||
        !moves.some(m=>m.action===setting && (m.effect==="advance" || m.effect==="test")))) return;
    const line=`${actor} examines the selector. The settings are ${positions.join(", ")}. The ${display} shows ${position ?? "the selected position"}.`;
    if (line.length<=400) return line;
  }
  if ([command(puzzle.title),`${command(puzzle.title)} controls`,"controls","sockets and handle"].includes(subject) &&
      /\bsockets?\b/i.test(orientation) && /\bhandle\b/i.test(`${puzzle.setup} ${orientation}`) &&
      hasPreview(puzzle) && !/\b(?:currently|initially|at first|starts?|already)\b/i.test(orientation)) {
    if(oriented && !setting && puzzle.mechanics?.socketBoard?.wrongCommit==="lock" &&
        rule.startsWith("The light identifies only the position.") && socketDecision(puzzle)) {
      return `${actor} examines the controls. The light shows the peg’s position, not the socket’s function. You can lift the peg freely. A wrong pull locks the board until bypass.`;
    }
    const line=`${actor} examines the controls. ${orientation}`;
    if (line.length<=400) return line;
  }
}

/** Asking to use an alternate route is not acceptance of its price.
 * Only present a price for a unique operation at the current step. */
// Recognize a request for pricing, never consent. A cautious approach or
// continuation still cannot enact the alternative through a generic outcome.
function bypassRequest(intent:string,action:string,cost?:string) {
  const label=command(action);
  const [verb,...object]=label.split(" ");
  if (!object.length) return false;
  const gerund=verb.replace(/e$/,"")+"ing";
  const request=command(intent).replace(/^continue (\p{L}+) /u, (whole,v)=>v===gerund ? `${verb} ` : whole)
    .replace(/^(\p{L}+) marked /u,"$1 ");
  // A player can name the expendable and intended result without knowing
  // where to pour it. Offer the actual operation and cost, never execute it.
  const use=request.match(/^use (?:(?:bag|sack|jar|bottle|bucket) of )?([\p{L}-]+) to open ([\p{L} -]+)$/u);
  if(use && cost && verb==="pour" && object[0]===use[1] && object[1]==="into" &&
      command(cost).startsWith(`${use[1]} is spent and ${use[2]} opens `)) return true;
  // A spare identified by the price may prompt a quote, never payment.
  if (cost && ` ${command(cost)} `.includes(` spare ${object.at(-1)} `) &&
      request.replace(/^(\p{L}+) spare /u,"$1 ").split(" to ")[0]===label) return true;
  return request===label || request.startsWith(`${label} `);
}

export function bypassConsent(action:string,cost:string) {
  const start=`${action.replace(/[.!]$/,"")} and accept`;
  const sentence=`${start} that ${cost.replace(/^(The|A|An|You|Your|It|All|Both|Each|We) /,word=>word.toLowerCase())}`;
  // Keep the shorter legacy wording when the conjunction would push the
  // full price past the suggestion limit. Never clip a second obligation.
  return sentence.length<=160 ? sentence : `${start} ${cost}`;
}

export function bypassDecision(puzzle:Puzzle,intent:string,actor:string,step=0) {
  const mechanics=puzzle.mechanics;
  if (!mechanics || /[?;"“”]|[.!]\s*\S/.test(intent)) return;
  const choice=intent.replace(/\s+from (?:a |the )?(?:safe|sheltered) (?:position|distance)(?:,? clear of [\p{L} -]+)?[.!]?$/iu,"");
  if (interpret(choice).clarify) return;
  const matches=mechanics.moves?.filter(m=>m.at===step && (command(m.action)===command(choice) ||
    m.effect==="bypass" && bypassRequest(choice,m.action,mechanics.bypassCost)));
  if (matches?.length!==1 || matches[0].effect!=="bypass") return;
  const action=matches[0].action.replace(/[.!]$/,"");
  const price=mechanics.bypassCost;
  const accept=bypassConsent(action,price);
  const quote=`${actor} cannot ${action[0].toLowerCase()+action.slice(1)} without accepting the cost.`;
  const question=`${action}? The cost: ${price} Do you accept it or step away?`;
  if (quote.length<=400 && question.length<=500 && acceptsBypass(accept,matches[0].action,price))
    return {quote,question,suggestions:[accept.length<=160 ? accept : "Review the cost","Step away"]};
}

/** A locked bank can give a useful answer even when the player did not
 * accept the exact price. Never treat a request for information as payment. */
export function lockedDecision(puzzle:Puzzle,intent:string,actor:string,setting?:string,locked=false) {
  if (!locked && !lockedKeys(puzzle,setting) || /[?;"“”]|[.!]\s*\S/.test(intent)) return;
  const at=puzzle.mechanics?.moves?.find(m=>m.action===setting)?.at ?? 0;
  const backup = puzzle.mechanics?.moves?.find(m=>m.at===at && m.effect==="bypass" && !m.pendingCommand);
  if (!backup || !puzzle.mechanics) return;
  const price = puzzle.mechanics.bypassCost;
  const request = command(intent);
  const payment = request===command(backup.action) || request.startsWith(`${command(backup.action)} `);
  const bank=bankSide(puzzle);
  const control = bank ? /^(?:fully |lightly )?(?:press|push|depress|test|select) (?:left|middle|right) (?:spring )?(?:pin|key)(?: fully| lightly)?$/.test(request) :
    puzzle.mechanics.moves?.some(m=>m.effect!=="bypass" && controlVocabulary(puzzle).get(command(m.action))?.has(request));
  if (!payment && !control || acceptsBypass(intent,backup.action,price)) return;
  const quote = !bank ? `${actor} cannot ${request}. The controls are still locked.` :
    payment ? `${actor} cannot ${backup.action.replace(/[.!]$/,"").toLowerCase()} without paying its price. The keys and pins are still locked.` :
    `${actor} cannot move the ${request.includes("pin") ? "pin" : "key"}. The steel bar locks all three keys and their pins.`;
  const accept = bypassConsent(backup.action,price);
  const question = `The backup reads: “${backup.action.replace(/[.!]$/,"")}.” The price: ${price} Do you accept that cost or step away?`;
  if (quote.length<=400 && question.length<=500) return {quote,question,suggestions:[accept.length<=160 ? accept : "Examine the backup","Step away"]};
}

/** An advertised setting without a prepared transition cannot safely be
 * inferred from the winning move or a different position's feedback. */
export function missingSetting(puzzle:Puzzle,intent:string) {
  const request = operation(intent,puzzle);
  if (interpret(request).clarify || /[.!]\s*\S/.test(intent)) return;
  const label = command(request);
  // A logical description is not a physical position. Asking for the
  // coordinate keeps the deduction with the player, even on a retry.
  const controls = `${puzzle.setup} ${puzzle.mechanics?.orientation ?? ""}`;
  if (/\bthree sockets\b/i.test(controls) && /\bleft to right\b/i.test(controls) &&
      /^(?:place|put|move|insert) peg (?:in|into|to) socket immediately (?:left|right) of \w+ socket$/.test(label))
    return "the peg in the requested socket";
  const assigned=label.match(/^(?:turn|set|move) selector to (?:[\p{L} ]+ )?assigned (\p{L}+)$/u);
  if (assigned && /\bselector\b/i.test(controls) && assigned[1]===selectorTerms(puzzle).destination)
    return `the selector at the requested ${assigned[1]}`;
  const ordinal = /\bthree sockets\b/i.test(`${puzzle.setup} ${puzzle.mechanics?.orientation}`) &&
    label.match(/^try (first|second|third) socket$/)?.[1];
  const socket = ordinal ? ["left","middle","right"][["first","second","third"].indexOf(ordinal)] :
    label.match(/^(?:(?:place|put|insert|move|set) peg (?:in|into|to)|try) (left|middle|right) (?:socket|hole)$/)?.[1];
  const selector = label.match(/^(?:select |choose |(?:turn|set|move) selector to )(\p{L}+)$/u)?.[1];
  const position = socket ?? selector;
  const description = command(`${puzzle.setup} ${puzzle.mechanics?.orientation}`);
  const orderedSockets = socket && /\bthree sockets\b/.test(description) && /\bleft to right\b/.test(description);
  if (!position || !words(description).includes(position) && !orderedSockets ||
      !(socket ? /\bsockets?\b/ : /\bselector\b/).test(description)) return;
  if (puzzle.mechanics?.moves?.some((m,i) => (!m.at || neutralLamp(puzzle,i)) && selected(m.action,intent,puzzle))) return;
  return socket ? `the peg in the ${socket} socket` : `the selector at ${selector}`;
}

// Some saved selectors describe a lamp only as replacing another lamp.
// At neutral retain the authored effect, without claiming a prior selection.
function neutralLamp(puzzle:Puzzle,index:number) {
  const mechanics = puzzle.mechanics;
  const move = mechanics?.moves?.[index];
  if (!mechanics || move?.at !== 1 || move.effect !== "test" ||
      move.locksUntilBypass || !/\bselector\b/i.test(puzzle.setup) || !/\bcommits? the currently selected \w+\b/i.test(mechanics.rule)) return;
  const position = command(move.action).match(/^test (\p{L}+)$/u)?.[1];
  const change = move.response.match(/^The (\p{L}+) lamp replaces the (\p{L}+) lamp; (no \p{L}+ \p{L}+\.)$/iu);
  if (position && change && change[1].toLowerCase() === position && !mechanics.moves?.some(m => !m.at &&
      command(m.action) === command(move.action))) return `The ${position} lamp lights. ${change[3].replace(/^n/,"N")}`;
}

/** Recognize only explicit, unambiguous choices. Observations and creative
 * methods still go through normal adjudication. */
function pathSweep(puzzle:Puzzle,intent:string) {
  const pair=intent.trim().match(/^test the footing (?:of|on) the (left|middle|right) and (left|middle|right) paths(?: from here)?[.!]?$/i);
  const all=/^test the footing (?:of|on) (?:each path|all three paths|the paths)(?: safely)?(?: from here)?[.!]?$/i.test(intent.trim());
  if(!pair && !all) return;
  const tests=footingTests(puzzle);
  const positions=pair ? pair.slice(1).map(s=>s.toLowerCase()) : sides;
  if(!tests || new Set(positions).size!==positions.length) return;
  const moves=positions.map(s=>tests.find(t=>command(t.action)===`test ${s} path`)?.index ?? -1);
  const table=puzzle.mechanics!.moves!;
  if(moves.some(i=>i<0 || table[i].at || table[i].pendingCommand)) return;
  return {moves,quote:moves.map(i=>table[i].response).join(" ")};
}

// A sweep is only a sequence of authored, reversible tests. Never substitute
// a selection, full press or inferred pin response for a missing test.
function keySweep(puzzle:Puzzle,intent:string) {
  const trace=intent.match(/^((?:I )?(?:lightly )?test each (?:spring )?key(?: lightly)?) and trace its spring(?: to identify the (\p{L}+) pin)?[.!]?$/iu);
  const bank=puzzle.mechanics?.keyBank;
  if (trace && bank?.directPins && (!trace[2] || command(trace[2])===bank.target)) intent=trace[1];
  if (!bankSide(puzzle) || !/^(?:I )?(?:lightly )?test (?:each (?:spring )?key|all (?:three )?(?:spring )?keys)(?: lightly)?(?: and (?:observe|watch|see) which pins? moves?)?[.!]?$/i.test(intent.trim())) return;
  const table=puzzle.mechanics!.moves ?? [];
  const moves=sides.map(side=>table.findIndex(m=>!m.at && m.effect==="test" && !m.locksUntilBypass &&
    command(m.action)===`test ${side} key`));
  if (moves.includes(-1)) return;
  const quote=moves.map(i=>table[i].response).join(" ");
  if (quote.length<=300) return {moves,quote};
}

// The order governs committed calls, not listening. Only allow the
// compiler's complete, explicitly safe set of soft taps before the bell.
function earlyGong(puzzle:Puzzle,index:number) {
  const m=puzzle.mechanics;
  const move=m?.moves?.[index];
  if (!move || !/^test (low|middle|high) gong$/.test(command(move.action)) ||
      !/^Ring the (?:low|middle|high) bell$/i.test(m?.steps?.[0] ?? "") ||
      !/\b(?:listen safely|tests are safe)\b/i.test(m?.orientation ?? "")) return false;
  return ["low","middle","high"].every(pitch=>{
    const matches=m?.moves?.filter(candidate=>command(candidate.action)===`test ${pitch} gong`);
    if (matches?.length!==1) return false;
    const [tap]=matches;
    return tap.at===1 && tap.effect==="test" && !tap.locksUntilBypass && !tap.pendingCommand &&
      tap.response===`A soft ${pitch} note sounds. The dampers stay raised.`;
  });
}

function handleRequest(puzzle:Puzzle,text:string) {
  // A player may name the device while operating its handle. Only use
  // a name the station itself supplies; keep any stated peg position so
  // the transition still checks it against the witnessed setting.
  const pull=text.trim().match(/^pull (?:the )?(?:([\p{L}-]+(?: [\p{L}-]+){0,3})(?:['’]s)? )?handle(?: firmly)?( with the peg in the (?:left|middle|right) socket)?[.!]?$/iu);
  const mechanism=puzzle.mechanics;
  if(pull && mechanism?.socketBoard?.commit==="handle" &&
      mechanism.moves?.some(m=>m.at===1 && command(m.action)==="pull handle")) {
    if(pull[1]) {
      const device=pull[1].toLowerCase();
      const matches=mechanism.moves.filter(m=>m.effect==="bypass" && /^break the /i.test(m.action) &&
        (m.action.toLowerCase()===`break the ${device}` ||
          /^\p{L}{4,}$/u.test(device) && m.action.toLowerCase().endsWith(` ${device}`) &&
          ` ${command(puzzle.setup)} `.includes(` ${device} `)));
      // The same bypass may be available both before and after placement.
      if(new Set(matches.map(m=>command(m.action))).size!==1) return;
    }
    return `Pull the handle${pull[2] ?? ""}`;
  }
}

// Number the complete local route, never just the remaining controls.
// A qualifier identifies a station; it cannot supply a missing choice.
export function stationRequest(plan:CampaignPlan,index:number,text:string) {
  const puzzles=plan.preparation?.puzzles;
  const area=puzzles?.[index]?.areaId;
  if(puzzles?.[index] && puzzles.filter(p=>p.areaId===area).length===1) {
    const pull=handleRequest(puzzles[index],text);
    if(pull) return pull;
  }
  // A spoken location may qualify a key, but never disambiguates two
  // devices or changes a test into a press.
  const located=text.trim().match(/^((?:press|test) the (?:left|middle|right) key) (?:at|on) the (?:control )?(pedestal|panel|console|instrument|board)[.!]?$/i);
  if (located) {
    const site=plan.areas.find(a=>a.id===area);
    if (site && puzzles?.[index]?.mechanics?.keyBank && puzzles.filter(p=>p.areaId===area).length===1 &&
        new RegExp(`\\bcontrol ${located[2]}\\b`,"i").test(site.description)) return located[1];
    return;
  }
  // A bare position can identify a key only when there is one device in
  // the room. Resolve before filtering out completed or unavailable devices.
  const short=text.trim().match(/^(press|test) (?:the )?(left|middle|right)[.!]?$/i);
  if (short && area && puzzles?.[index]?.mechanics?.keyBank &&
      puzzles.filter(p=>p.areaId===area).length===1)
    return `${short[1]} the ${short[2]} key`;
  // The spoken menu asks which socket to preview. Resolve that answer to
  // an authored reversible placement before excluding settled stations.
  const socket=text.trim().replace(surveyPrefix,"").match(previewCommand);
  const guess=text.trim().match(/^preview the (\p{L}+) socket on the (left|middle|right)[.!]?$/iu);
  if ((socket || guess) && puzzles && area) {
    const boards=puzzles.filter(p=>p.areaId===area && p.mechanics?.socketBoard);
    const board=puzzles[index];
    if (boards.length!==1 || boards[0]!==board || board.mechanics?.socketBoard?.reset!=="free") return;
    if (surveyPrefix.test(text.trim())) return inspectionPreview(board,text) ? text : undefined;
    // A named circuit is a hypothesis. Only the explicit side selects a
    // reversible preview, and its response establishes no circuit mapping.
    if(guess && !circuits(board)?.includes(guess[1].toLowerCase())) return;
    const side=(socket?.[1] ?? guess![2]).toLowerCase();
    const move=board.mechanics.moves?.find(m=>!m.at && !m.locksUntilBypass &&
      socketPreview(board,m.action)?.position===side);
    if (move && (move.effect==="test" || move.effect==="advance" && (board.mechanics.steps?.length ?? 0)>1))
      return move.action;
    return;
  }
  const preview=text.trim().match(/^((?:place|put|insert|move|set) (?:the )?)(loose )?(peg (?:in|into|to) (?:the )?(?:left|middle|right) socket) to preview (?:the )?([\p{L}\p{N} -]+) selection[.!]?$/iu);
  if (preview && puzzles && area) {
    const targets=puzzles.filter(p=>p.areaId===area && controlNames(p).has(command(preview[4])));
    if (targets.length!==1 || targets[0]!==puzzles[index] || !targets[0].mechanics?.socketBoard ||
        preview[2] && !/\bloose peg\b/i.test(`${targets[0].setup} ${targets[0].mechanics.orientation}`)) return;
    return `${preview[1]}${preview[3]} to preview it`;
  }
  const qualified=command(text).match(/(?:^| )pull ([\p{L}\p{N} -]+?) handle\b/u);
  if (qualified && puzzles && area) {
    const targets=puzzles.filter(p=>p.areaId===area && controlNames(p).has(qualified[1]) &&
      p.mechanics?.moves?.some(m=>command(m.action)==="pull handle"));
    if (targets.length>1 || targets.length===1 && targets[0]!==puzzles[index]) return;
  }
  const match=text.trim().match(/^([\p{L} ’'-]+?) (?:on|at|beside|near) (?:the )?(first|second|third|fourth) (?:(\p{L}+) )?(instrument|station|mechanism)[.!]?$/iu);
  if (!match) return text;
  if (!puzzles || !area) return;
  // A room can name its devices collectively ("two preservation stations").
  // Do not discard an unrecognized qualifier or infer order from what remains.
  if (match[3]) {
    const room=plan.areas.find(a=>a.id===area);
    const label=command(`${match[3]} ${match[4]}`);
    if (!room || !` ${command(room.description)} `.includes(` ${label}s `)) return;
  }
  const order=plan.oneOffRoute?.flatMap(b=>b.kind==="puzzle" && puzzles[b.index]?.areaId===area ? [b.index] : []);
  if (!order || order.length!==puzzles.filter(p=>p.areaId===area).length || new Set(order).size!==order.length) return;
  if (order[["first","second","third","fourth"].indexOf(match[2].toLowerCase())]===index) return match[1];
}

function candidateMove(plan: CampaignPlan | null, areaId: string | null, request: string,
  settled: Set<number>, mechanisms: { index: number; completedSteps?: number; setting?:string; locked?:boolean }[] = [],
  station?:number) {
  if (!areaId || !plan?.preparation) return;
  const candidates: Event[] = [];
  plan.preparation.puzzles.forEach((puzzle, index) => {
    if (station!==undefined && station!==index) return;
    if (puzzle.areaId !== areaId || settled.has(index)) return;
    const intent=stationRequest(plan,index,request);
    if (!intent) return;
    const physical = mechanisms.find(item => item.index === index);
    const at = physical?.completedSteps ?? 0;
    if (physical?.locked || lockedKeys(puzzle,physical?.setting)) {
      const cost = puzzle.mechanics!.bypassCost;
      puzzle.mechanics?.moves?.forEach((move,i)=>{
        if (move.at!==at || move.effect!=="bypass" || !acceptsBypass(intent,move.action,cost)) return;
        const event:Event = {index,kind:"bypassed",moves:[i],quote:move.response,cost};
        if (!puzzleTransition(puzzle,at,event,[intent],physical?.setting)) candidates.push(event);
      });
      return;
    }
    const sweep = at===0 && (keySweep(puzzle,intent) ?? pathSweep(puzzle,intent));
    if (sweep) {
      candidates.push({index,kind:"test",...sweep});
      return;
    }
    const follow = at === 0 && previewFollowUp(puzzle,physical?.setting,intent);
    if (follow) {
      candidates.push({index,kind:"test",...follow});
      return;
    }
    const reposition=(first:number)=>{
      const prior=socketPreview(puzzle,physical?.setting);
      const placement=socketPreview(puzzle,puzzle.mechanics?.moves?.[first]?.action);
      return puzzle.mechanics?.socketBoard?.reset==="free" && prior && placement &&
        (prior.position!==placement.position || /^(lift|remove) peg /.test(command(intent)))
        ? {reposition:"lift" as const} : {};
    };
    const demo = demonstration(puzzle,intent,at,physical?.setting);
    if (demo) {
      candidates.push({index,moves:demo.moves,quote:demo.quote,kind:"test",reset:at > 0 || !!demo.reset,...reposition(demo.moves[0])});
      return;
    }
    const chain = sequence(puzzle,at,intent,physical?.setting);
    if (chain) {
      const result: Event = {index, moves:chain,...reposition(chain[0]),
        kind:puzzle.mechanics!.moves![chain.at(-1)!].locksUntilBypass ? "test" :
          puzzle.mechanics!.moves![chain.at(-1)!].at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress",
        quote:chain.map(i => puzzle.mechanics!.moves![i].response).join(" ")};
      if (result.quote.length <= 400 && !puzzleTransition(puzzle,at,result,[intent],physical?.setting)) candidates.push(result);
      return;
    }
    puzzle.mechanics?.moves?.forEach((move, i) => {
      const lamp = at === 0 ? neutralLamp(puzzle,i) : undefined;
      if (move.at !== at && !lamp && !reselect(puzzle,at,i) && (at!==0 || !earlyGong(puzzle,i))) return;
      const bypass = move.effect === "bypass";
      const cost = puzzle.mechanics!.bypassCost;
      if (bypass ? !acceptsBypass(intent, move.action, cost) : !selected(move.action, intent,puzzle,physical?.setting)) return;
      const kind = bypass ? "bypassed" : move.effect === "advance" ? move.at + 1 === puzzle.mechanics?.steps?.length ? "solved" : "progress"
        : move.effect === "test" ? "test" : "progress";
      const pin = !bypass && bankSide(puzzle) && directPin(intent);
      const result: Event = { index, moves: [i], kind, quote: lamp ?? move.response, ...(bypass && { cost }),
        ...(pin && {pin:`${pin.side} pin${pin.tool ? ` with a ${pin.tool}` : ""}`}) };
      const preview=!move.at && puzzle.mechanics?.socketBoard?.reset==="free" && socketPreview(puzzle,move.action);
      if (preview && inspectionPreview(puzzle,intent)) result.inspected=true;
      if (preview && socketPreview(puzzle,physical?.setting)) {
        result.reposition=physical?.setting!==move.action || /^(lift|remove) peg /.test(command(intent)) ? "lift" : "keep";
        if (result.reposition==="keep") result.quote=`The ${preview.color} line stays lit.`;
      }
      if (!puzzleTransition(puzzle, at, result, [intent],physical?.setting)) candidates.push(result);
    });
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

// The same operation needs its input on a wrong setting too. Otherwise
// asking to operate an empty device would reveal the correct position.
export function needsStationInput(puzzle:Puzzle,event:Event) {
  if (commitsChoice(puzzle,event)) return true;
  const steps=puzzle.mechanics?.steps;
  const last=steps?.at(-1);
  return !!last && !!event.moves?.some(i=>{
    const move=puzzle.mechanics?.moves?.[i];
    return move && move.at===steps!.length-1 &&
      command(move.action).split(" ")[0]===command(last).split(" ")[0];
  });
}

// Hidden stations are excluded from selection. Only completed stations
// can supply a required item, even when the producer itself is hidden.
export function preparedMove(plan:CampaignPlan|null,areaId:string|null,request:string,unavailable:Set<number>,
  mechanisms?:Parameters<typeof candidateMove>[4],station?:number,settled=unavailable) {
  const event=candidateMove(plan,areaId,request,unavailable,mechanisms,station);
  if (event && plan && needsStationInput(plan.preparation!.puzzles[event.index],event) &&
      missingStationInput(plan,event.index,settled)) return;
  return event;
}

export function inputDecision(plan:CampaignPlan,area:string,request:string,actor:string,
  settled:Set<number>,unavailable:Set<number>,mechanisms:NarrativeMemory["mechanisms"]) {
  if (!plan.preparation?.puzzles.some((p,i)=>p.areaId===area && !unavailable.has(i) &&
      missingStationInput(plan,i,settled))) return;
  const event=candidateMove(plan,area,request,unavailable,mechanisms);
  if (!event || !needsStationInput(plan.preparation.puzzles[event.index],event)) return;
  const dependency=stationDependency(plan,event.index,settled);
  if (!dependency || request.length>250) return;
  const {input,source}=dependency;
  const action=request.trim().replace(/[.!]$/,"");
  const pause=/^pull (?:the )?handle$/i.test(action) ? `${actor} cannot pull the handle yet.` :
    `${actor} pauses. The request “${action}” is blocked.`;
  const quote=`${pause} There is no ${input} to work on. The settings stay as they were.`;
  if (quote.length>400) return;
  const producer=plan.preparation.puzzles[source];
  const device=mechanisms?.find(m=>m.index===source);
  if (!unavailable.has(source) && !device?.locked && producer.mechanics?.keyBank &&
      !lockedKeys(producer,device?.setting)) {
    const suggestions=sides.map(side=>`Press the ${side} key`);
    if (suggestions.every(label=>candidateMove(plan,area,label,unavailable,mechanisms)?.index===source))
      return {quote,question:`The spring keys make the ${input}. Which key do you choose? A wrong press locks the keys. You can also reread the clues.`,
        suggestions};
  }
  return {quote,question:`How do you want to make the ${input} first?`,
    suggestions:["Examine the other station","Look around"]};
}

/** Generic story notes cannot execute a control, including a handle whose
 * prerequisite is no longer met. It must pass through the move validator. */
export function isControlRequest(plan:CampaignPlan|null, area:string|null|undefined, text:string) {
  return plan?.preparation?.puzzles.some(p => p.areaId === area && requestsControl(p,text));
}
export function requestsControl(p:Puzzle,text:string) {
  return !!(handleRequest(p,text) || keySweep(p,text) || pathSweep(p,text) || unnamedControl(p,text) || missingSetting(p,text) || p.mechanics?.moves?.some(m => {
      const request = command(namedControl(operation(text,p),p));
      const label = command(m.action);
      if (m.effect === "bypass") return bypassRequest(request,label,p.mechanics?.bypassCost) || request===label || request.startsWith(`${label} `);
      if (/^pull (?:signal )?lever$/.test(label) && /^pull (?:signal )?lever(?: |$)/.test(request)) return true;
      if (label==="pull lever" && /^leave selector at \w+ and send signal$/.test(request)) return true;
      if (label === "pull handle" && /^pull (?:shutter )?handle(?: |$)/.test(request)) return true;
      if (/\bsocket\b/.test(label) && /^move peg from \w+ socket /.test(request)) return true;
      if (/\bsocket\b/.test(label) && /^(?:try|test|place|put|move|set|insert) (?:peg (?:in|into|to) )?\w+ (?:socket|hole)(?: |$)/.test(request)) return true;
      return selected(m.action,text,p);
    }));
}

/** Reuse only one outstanding, unrolled request by the same player in the
 * same audience. A continuation cannot silently pick a different setting. */
export function resumeOperation(plan:CampaignPlan|null, memory:NarrativeMemory|undefined,
  view:{areaId?:string|null;location:string;witnesses:string[]}, action:SkillCheckRound["actions"][number]) {
  if (!plan || !memory || action.plannedCheck || !view.witnesses.includes(action.playerId)) return;
  // A verbatim retry can still require clarification. Bind its identity
  // before asking the parser whether the request is executable.
  if (plan.length==="one-off" && !action.operation && view.areaId &&
      plan.areas.filter(a=>a.name===view.location).length===1 &&
      plan.areas.some(a=>a.id===view.areaId && a.name===view.location)) {
    const id=deferredRetry(memory,action.playerId,view.location,view.witnesses,action.text);
    if (id) {
      action.actionId=id;
      return;
    }
  }
  const text = action.text.replace(/^(?:complete|continue) (?:the |my )?attempt to /i,"")
    .replace(/^(?:continue|keep|complete) (placing|pulling|turning|setting|forcing|moving|trying|pressing|testing) /i,
    (_,verb:string) => ({placing:"place",pulling:"pull",turning:"turn",setting:"set",forcing:"force",moving:"move",trying:"try",pressing:"press",testing:"test"} as Record<string,string>)[verb.toLowerCase()]+" ");
  if (interpret(text).condition || /[?;"“”]|[.!]\s*\S/.test(text) &&
      !plan.preparation?.puzzles.some(p=>p.areaId===view.areaId && listeningTest(text,p))) return;
  const settled=new Set([...memory.mechanisms ?? [],...memory.puzzles].filter(m=>m.outcome).map(m=>m.index));
  const move = (s:string) => preparedMove(plan,view.areaId ?? null,s,settled,memory.mechanisms);
  const current = move(text);
  const control=current || isControlRequest(plan,view.areaId,text);
  const snapshot=control && controlSnapshot(memory);
  // "Toward" is not arrival. It can continue an approach only when both
  // its route and its destination repeat the same unqualified request.
  const approach=!control && !interpret(text.replace(/\btowards?\b/i,"to")).clarify &&
    command(text).match(/^continue along ([\p{L} -]+) towards? ([\p{L} -]+)$/u);
  const routes = plan.mainStory.climax?.routes?.filter(r=>r.objective && objectiveCommand(text,r.objective));
  if (interpret(text).excluded && !current && !approach) return;
  const area=plan.areas.find(area=>area.id===view.areaId && area.name===view.location);
  const observation=(intent:string)=>{
    if (interpret(intent).clarify || /[.!]\s*\S/.test(intent)) return;
    const request=inspectionKey(intent);
    if (!request) return;
    const matches=area?.observations?.filter(o=>!o.requires && ["inspect","read"].includes(o.kind ?? "inspect") &&
      (o.kind==="read" || request.kind!=="read") && o.subjects.some(s=>command(s)===request.subject));
    if (matches?.length===1) return matches[0];
  };
  const target=!current && !routes?.length && observation(text);
  const pair=accessInspection(text) ?? text.split(/\s+and\s+/i);
  const inspectionRetry=!control && !routes?.length && pair.length===2 &&
    /^(?:open|lift|raise|uncover) [\p{L} ’'-]+$/iu.test(pair[0]) &&
    /^(?:inspect|examine|read|check|look at) [\p{L} ’'-]+[.!]?$/iu.test(pair[1]) &&
    pair.every(part=>!interpret(part).clarify && !isControlRequest(plan,view.areaId,part));
  const collectionRetry=!control && !routes?.length && !memory.custody?.length &&
    /^(?:take|collect|pick up) (?:a|an|the) [\p{L}-]+(?: [\p{L}-]+){0,2} and (?:inspect|examine|check) it(?: for (?:damage|wear|fit|cracks|defects)(?: and (?:damage|wear|fit|cracks|defects))?)?[.!]?$/iu.test(text) &&
    !interpret(pair[0]).clarify && !isControlRequest(plan,view.areaId,pair[0]);
  // A repeated two-part request may expand the object to its full local
  // name. Require one inventory match and an unchanged second instruction.
  const expanded=!control && !routes?.length && area && command(text).match(/^(open|close|lift|inspect|examine) (\p{L}+(?: \p{L}+){1,2}) and ((?:call|look|listen|check|inspect|examine|read) [\p{L} ]+)$/u);
  const retry=expanded && area?.geography?.objects.split(/[,;.!]/).map(s=>command(s).replace(/^and /,""));
  const matches = memory.actions?.filter(a => {
    if (a.playerId !== action.playerId || a.location !== view.location || a.conflict || a.check || a.pendingCommand ||
        !["attempted","deferred","interrupted"].includes(a.status) ||
        !a.witnesses || a.witnesses.length !== view.witnesses.length || !view.witnesses.every(id => a.witnesses!.includes(id)) ||
        a.steps?.some(s=>s.done) || snapshot && a.controlSnapshot && a.controlSnapshot!==snapshot) return false;
    if ((inspectionRetry || collectionRetry) && a.status==="deferred" && a.controlSnapshot===controlSnapshot(memory) &&
        text===a.intent && a.steps?.length===2) return true;
    if (approach && a.status==="deferred" && a.controlSnapshot===controlSnapshot(memory) &&
        !interpret(a.intent).clarify && command(a.intent)===`approach ${approach[2]} along ${approach[1]}`) return true;
    if (current && current.kind !== "bypassed") {
      const prior = move(a.intent);
      if (!prior && a.witnesses && current.moves?.length===1 && !current.pin) {
        const candidates=plan.preparation?.puzzles.flatMap((p,index)=>{
          if (p.areaId!==view.areaId || memory.mechanisms?.some(m=>m.index===index && (m.locked || m.outcome))) return [];
          const group=unnamedControl(p,a.intent,memory.mechanisms?.find(m=>m.index===index)?.completedSteps);
          return group ? [{index,group}] : [];
        });
        return candidates?.length===1 && candidates[0].index===current.index &&
          candidates[0].group.positions.some(p=>p.index===current.moves![0]);
      }
      return prior?.index === current.index && (!prior.inspected || current.inspected) && prior.moves?.join() === current.moves?.join();
    }
    if (a.witnesses && routes?.length===1 && routes[0].objective &&
        objectiveCommand(a.intent,routes[0].objective) && plan.mainStory.climax?.routes?.filter(r=>
          r.objective && objectiveCommand(a.intent,r.objective)).length===1) return true;
    if (target && a.witnesses && !a.steps?.some(s=>s.done)) {
      if (observation(a.intent)===target && inspectionKey(a.intent)?.kind===inspectionKey(text)?.kind) return true;
      if (surveyRequest(a.intent) && target.subjects.some(s=>` ${command(area!.description)} `.includes(` ${command(s)} `))) return true;
    }
    if (expanded && retry && a.status==="deferred" && !/[?;"“”]|[.!]\s*\S/.test(a.intent)) {
      const [,verb,object,follow]=expanded;
      const noun=object.split(" ").at(-1)!;
      if (command(a.intent)===`${verb} ${noun} and ${follow}` && retry.includes(object) &&
          retry.filter(s=>s.split(" ").includes(noun)).length===1) return true;
    }
    // An explicit retry of the same unanswered request is still the same
    // operation. A fresh audience or an ambiguous legacy record is not.
    if (text!==action.text && a.witnesses && !current) {
      const same=plan.preparation?.puzzles.filter(p=>p.areaId===view.areaId &&
        unnamedControl(p,text) && unnamedControl(p,a.intent) &&
        command(a.intent).replace(/ (?:identified|indicated) by (?:two |both )?(?:instructions|clues|records)$/,"")===command(text));
      if (same?.length===1) return true;
    }
    if (!control && a.status==="deferred" && a.controlSnapshot===controlSnapshot(memory) &&
        text===a.intent && /^(?:thank|greet) [\p{L} ’'-]+ and (?:ask|check) (?:whether|when|where|who|what|how) [\p{L} ’'-]+[.!]?$/iu.test(text) &&
        !/\b(?:and|then|or)\b.*\b(?:and|then|or)\b/i.test(text)) return true;
    return (text !== action.text || a.status === "deferred" && !!a.witnesses) &&
      command(text) === command(a.intent) && !interpret(a.intent).clarify;
  });
  if (matches?.length === 1) {
    action.actionId = matches[0].actionId;
    action.text = text;
  }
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
    freeReset(puzzle) && hasPreview(puzzle) && /^test \w+ socket$/.test(command(m.action));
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
  if (puzzle.writtenSources?.some(label=>writtenClue(puzzle,`Read the ${label}`,"Listener")?.target!==command(label)))
    return "Each written source needs a unique name in setup and one freely readable spoken fact in both clues and proof.";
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
    if (!local.some((move) => move.effect === "test" && !move.locksUntilBypass))
      return `Step ${i} needs a reversible test with effect test, separate from reset, advance and bypass.`;
    if (local.some(m=>m.locksUntilBypass && (m.effect!=="test" || m.demonstration ||
        moves.some(other=>other!==m && command(other.action)===command(m.action)) ||
        !local.some(other=>other.effect==="bypass"))))
      return `Step ${i} needs a distinct wrong commitment and an accessible paid bypass at the same step.`;
    for (const field of ["action","response"] as const) {
      const duplicate = local.find((m,j)=>local.slice(0,j).some(other=>keyOf(other[field])===keyOf(m[field])));
      if (duplicate) return `Step ${i} repeats ${field} "${duplicate[field]}". Give each move a distinct ${field}.`;
    }
    evidence += ` ${advance[0].response}`;
  }
  if (!moves.some((move) => move.effect === "bypass")) return "Prepare a bypass and observable cost.";
  // Check the spoken command path, not just reachability by array index.
  // Existing saves remain playable even if their preparation is incomplete.
  for (const [i,m] of moves.entries()) {
    if (m.effect === "bypass") {
      const cost = puzzle.mechanics.bypassCost;
      if (m.response !== cost || !acceptsBypass(`${m.action} and accept ${cost}`,m.action,cost))
        return "Use the exact bypass cost as feedback and a direct command that can accept it.";
      continue;
    }
    const intent = terms(m.action).length === 1 ? `Try the ${m.action} mark` : m.action;
    const event:Event = {index:0, moves:[i], quote:m.response, kind:m.effect === "test" ? "test" :
      m.effect === "advance" && m.at+1 === steps.length ? "solved" : "progress"};
    const error = puzzleTransition(puzzle,m.at,event,[intent]);
    if (error) {
      const conflicts = moves.filter(other=>other !== m && other.at === m.at && other.effect !== "bypass" &&
        selected(other.action,intent,puzzle));
      if (conflicts.length && selected(m.action,intent,puzzle))
        return `Step ${m.at} repeats a spoken choice: "${m.action}" also matches ${conflicts.map(c=>`"${c.action}"`).join(", ")}. Use only one move per setting.`;
      return `Use an unambiguous spoken command for ${m.action} at step ${m.at}. ${error}`;
    }
    if (m.effect === "test" && m.attempt && !puzzleActionEvidence(puzzle,event,"Hero",`Hero ${m.attempt} ${m.response}`))
      return `Step ${m.at} needs an active third-person attempt for "${m.action}" instead of "${m.attempt}". Use the same verb and exact setting, e.g. Select middle position becomes selects the middle position.`;
    if (m.demonstration) {
      const position = command(m.action).match(/^test (\w+) socket$/)?.[1];
      if (!position || !demonstration(puzzle,`Place peg in ${position} socket and pull handle`,0))
        return "A demonstration needs a reversible socket preview, a handle and brief free-reset feedback.";
    }
  }
  const controls = `${puzzle.setup} ${puzzle.mechanics.orientation}`;
  const bank = puzzle.mechanics.keyBank;
  const board = puzzle.mechanics.socketBoard;
  if (board && (bank || steps.length!==2 || !moves.some(m=>m.at===1 && m.effect==="advance" &&
      command(m.action)==="pull handle" && m.response===proof?.result) ||
      !moves.some(m=>m.at===1 && m.effect==="test" && command(m.action)==="lift peg") ||
      sides.some((side,i)=>!moves.some(m=>!m.at && [".","."+silentPreview].some(end=>
        m.response.replace(/^An /,"A ")===`A ${board.previews[i]} line appears while the peg rests there${end}`) &&
        (m.effect==="advance" && command(m.action)===`place peg in ${side} socket` ||
         m.effect==="test" && (board.wrongCommit ? !m.demonstration : !!m.demonstration) && command(m.action)===`test ${side} socket`)))))
    return "The socket previews, demonstrations, reset, handle and final proof must agree.";
  if (bank) {
    const side = bankSide(puzzle);
    const press = moves.find(m=>m.effect==="advance");
    if (!side || new Set(bank.circuits).size!==3 || steps.length!==1 || !press ||
        command(press.action)!==`press ${side} key` || press.response!==proof?.result ||
        !proof.requirements.some(group=>group.length===1 && group[0]===side) ||
        sides.some(s=>!moves.some(m=>m.effect==="test" && !m.locksUntilBypass && command(m.action)===`test ${s} key`)))
      return "The key bank layout, proof, spring tests and winning press must agree.";
  }
  if ((bank || /\bwrong (?:full press|commitment|key press)\b/i.test(`${controls} ${puzzle.mechanics.rule}`) &&
      /\bkeys?\b/i.test(controls) && /\bleft\b.*\bmiddle\b.*\bright\b/i.test(controls)) &&
      ["left","middle","right"].some(side=>!moves.some(m=>command(m.action)===`press ${side} key`)))
    return "Give each key an executable full press with the stated consequence, distinct from the reversible light test.";
  if (steps.length === 2 && /\b(?:selector|sockets?)\b/i.test(controls)) {
    const positions = /\bselector\b/i.test(controls) ? selectorTerms(puzzle).positions ?? [] : sides;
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

/** Legacy plans sometimes store the readout in partial feedback, separate
 * from the move. Never use the solution, a reset, or another socket's light. */
export function socketPreview(puzzle:Puzzle, setting:string|undefined) {
  const mechanics = puzzle.mechanics;
  if (!setting || !mechanics || !mechanics.socketBoard && !/\bpreviews? its channel['’]s colou?r\b/i.test(mechanics.rule)) return;
  const position = command(setting).match(/^(?:place peg in|test) (left|middle|right) socket$/)?.[1];
  if (!position) return;
  const moves = mechanics.moves?.filter(m => !m.at && ["advance","test"].includes(m.effect) &&
    command(m.action).endsWith(`${position} socket`));
  if (moves?.length !== 1 || moves[0].action !== setting) return;
  const response = moves[0].response;
  if (mechanics.socketBoard) return {position,color:mechanics.socketBoard.previews[sides.indexOf(position)],finding:response};
  const line = response.match(/^(?:A|The) (?:pale )?([a-z]+(?:-colou?red)?) line appears while the peg rests there\.$/i);
  if (line) return {position,color:line[1].toLowerCase(),finding:response};
  const detail = mechanics.partialFeedback.match(/^The (left|middle|right) socket gives a (red|green|blue|white|yellow|amber|violet|gold|orange) preview(?:; lifting the peg preserves all clues)?\.$/i);
  if (detail && detail[1].toLowerCase() === position && command(response) === `peg sits in ${position} socket`)
    return {position,color:detail[2].toLowerCase(),finding:`The ${position} socket gives a ${detail[2].toLowerCase()} preview.`};
}

export function inspectPreview(puzzle:Puzzle,setting:string|undefined,intent:string,actor:string) {
  if (interpret(intent).clarify || /[.!]\s*\S/.test(intent) || !/\bglass strip\b/i.test(puzzle.mechanics?.orientation ?? "")) return;
  const request = command(intent).match(/^(?:inspect|examine|check|study|look at) (?:glass strip|preview)(?: for (left|middle|right) socket s preview)?$/);
  const preview = socketPreview(puzzle,setting);
  if (!request || !preview || request[1] && request[1] !== preview.position) return;
  return `${actor} examines the glass strip. With the peg in the ${preview.position} socket, it shows a ${preview.color} preview.`;
}

/** Explain a named color only when the rule identifies it as a channel
 * preview. Never guess a channel from a generic color like green. */
export function socketFinding(puzzle:Puzzle,event:Event) {
  if (event.kind !== "test" || !event.moves?.length || !/\bpreviews? its channel['’]s colou?r\b/i.test(puzzle.mechanics?.rule ?? "")) return "";
  const preview = puzzle.mechanics?.moves?.[event.moves[0]];
  if (!preview || !event.quote.includes(preview.response)) return "";
  const position = command(preview.action).match(/^test (left|middle|right) socket$/)?.[1];
  const channel = preview.response.match(/^(?:A |The )?(?:pale )?(\w+)-colou?red line appears\b/i)?.[1];
  if (!position || !channel || !freeEvidence(puzzle).some(line => {
    const inventory = line.match(/^The ledger says .+ serve the (.+) channels, one each/i);
    return inventory && words(inventory[1]).includes(channel);
  })) return "";
  return ` The ${position} socket serves the ${channel} channel.`;
}

/** Compose only from validated move coordinates. Keep the exact feedback
 * together so one citation proves both the actor and the ordered effects. */
function selectorPeg(puzzle:Puzzle,action:string) {
  const label=command(action);
  return /^select (left|middle|right) socket$/.test(label) &&
    controlVocabulary(puzzle).get(label)?.has(label.replace("select","place peg in"));
}

export function preparedPassage(puzzle:Puzzle,event:Event,actor:string):string|undefined {
  if (event.reposition==="lift" && event.moves && event.moves.length>1 &&
      puzzle.mechanics?.socketBoard?.reset==="free" && socketPreview(puzzle,puzzle.mechanics.moves?.[event.moves[0]]?.action)) {
    const placement=preparedPassage(puzzle,{...event,reposition:undefined},actor);
    const passage=`${actor} lifts the peg free. ${placement}`;
    if (placement && passage.length<=400 && puzzleActionEvidence(puzzle,event,actor,passage)) return passage;
    return;
  }
  if (event.inspected) {
    const placement=preparedPassage(puzzle,{...event,inspected:undefined},actor);
    if (!placement) return;
    const passage=`${inspectionPassage(actor)} ${placement}`;
    if (passage.length<=400 && puzzleActionEvidence(puzzle,event,actor,passage)) return passage;
    return;
  }
  if (event.kind==="test" && event.moves?.length===1) {
    const tap=puzzle.mechanics?.moves?.[event.moves[0]];
    if (tap && selectorPeg(puzzle,tap.action) && tap.response===event.quote) {
      const line=`${actor} places the peg in the ${command(tap.action).slice(7)}. ${event.quote}`;
      if(line.length<=400 && puzzleActionEvidence(puzzle,event,actor,line)) return line;
    }
    if (tap?.effect==="test" && tap.attempt && tap.response===event.quote &&
        (/^(test|press) (left|middle|right) tab$/.test(command(tap.action)) && tabChoices(puzzle) ||
         /^test (?:(low|middle|high) (bell|gong)|(left|middle|right) (path|key))$/.test(command(tap.action)) && !tap.locksUntilBypass ||
         tap.locksUntilBypass && /^(?:ring (low|middle|high) bell|strike (low|middle|high) gong|follow (left|middle|right) path)$/.test(command(tap.action)))) {
      const line=`${actor} ${tap.attempt} ${event.quote}`;
      if (line.length<=400 && puzzleActionEvidence(puzzle,event,actor,line)) return line;
    }
  }
  if (event.reposition && event.moves?.length===1 && puzzle.mechanics?.socketBoard?.reset==="free") {
    const preview=socketPreview(puzzle,puzzle.mechanics.moves?.[event.moves[0]]?.action);
    if (!preview || event.quote!==(event.reposition==="keep" ? `The ${preview.color} line stays lit.` : preview.finding)) return;
    const line=event.reposition==="keep"
      ? `${actor} checks the peg already seated in the ${preview.position} socket. ${event.quote}`
      : `${actor} lifts the peg free. ${actor} places the peg in the ${preview.position} socket. ${event.quote}`;
    if (line.length<=400 && puzzleActionEvidence(puzzle,event,actor,line)) return line;
    return;
  }
  if(event.kind==="test" && event.moves && event.moves.length>1 && footingTests(puzzle)) {
    const attempts=event.moves.map(i=>puzzle.mechanics!.moves![i]?.attempt);
    if(attempts.some(a=>!a)) return;
    const line=`${attempts.map(a=>`${actor} ${a}`).join(" ")} ${event.quote}`;
    if(line.length<=400 && puzzleActionEvidence(puzzle,event,actor,line)) return line;
    return;
  }
  if (event.kind==="test" && event.moves?.length===3 && bankSide(puzzle)) {
    const finding=puzzle.mechanics?.keyBank?.directPins ? " The springs give no sign of which circuit each pin serves." : "";
    const line=`${actor} tests the left key, tests the middle key and tests the right key. ${event.quote}${finding}`;
    if (line.length<=400 && puzzleActionEvidence(puzzle,event,actor,line)) return line;
  }
  if (event.kind==="bypassed" && event.moves?.length===1 && event.cost===event.quote) {
    const move = puzzle.mechanics?.moves?.[event.moves[0]];
    const operation = move?.effect==="bypass" && !move.pendingCommand &&
      move.action.match(/^(Open|Use|Pull|Press|Turn|Break|Release|Cut|Lift|Remove|Force|Pry|Push|Smash|Drop|Lower|Raise|Ring|Strike|Take|Cross|Shout|Sound|Call) ((?:the )?[\p{L} -]+)$/iu);
    if (operation && !interpret(operation[0]).clarify) {
      const verb = operation[1].toLowerCase();
      const active=verb==="pry" ? "pries" : verb+(/(?:ss|sh)$/.test(verb) ? "es" : "s");
      const line = `${actor} ${active} ${operation[2]}. ${event.quote}`;
      if (line.length<=400) return line;
    }
  }
  if (event.pin && event.moves?.length===1) {
    const passage = `${actor} presses the ${event.pin}. ${event.quote}`;
    if (passage.length<=400 && puzzleActionEvidence(puzzle,event,actor,passage)) return passage;
  }
  if (event.kind === "test" && event.moves?.length === 1) {
    const move = puzzle.mechanics?.moves?.[event.moves[0]];
    if (!move || move.attempt && !event.reset) return;
    const label = command(move.action);
    const socket = label.match(/^test (\w+) socket$/)?.[1];
    const action = socket ? `places the peg in the ${socket} socket` :
      /^(lift|remove|withdraw) peg$/.test(label) ? "lifts the peg" :
      label === "pull handle" ? "pulls the handle" :
      /^test \p{L}+$/u.test(label) && /\bselector\b/i.test(puzzle.setup) ? `turns the selector to ${label.split(" ")[1]}` : undefined;
    if (!action) return;
    const device = event.reset && /^(lift|remove|withdraw) peg$/.test(label) ? ` to reset ${puzzle.title}` : "";
    const result = `${actor} ${action}${device}. ${event.quote}${socketFinding(puzzle,event)}`;
    return result.length <= 400 && puzzleActionEvidence(puzzle,event,actor,result) ? result : undefined;
  }
  const locked=event.moves?.length && puzzle.mechanics?.moves?.[event.moves.at(-1)!]?.locksUntilBypass;
  if (event.kind === "test" && event.moves?.length === 2 && !locked) {
    const label = puzzle.mechanics?.moves?.[event.moves[0]]?.action;
    const position = label && (selectorPeg(puzzle,label) ? command(label).split(" ")[1] : command(label).match(/^test (\w+) socket$/)?.[1]);
    if (!position) return;
    const result = `${actor} places the peg in the ${position} socket, then pulls the handle. ${event.quote}${socketFinding(puzzle,event)}`;
    return result.length <= 400 && puzzleActionEvidence(puzzle,event,actor,result) ? result : undefined;
  }
  if (!event.moves?.length || !locked && !["solved","progress"].includes(event.kind)) return;
  const phrases:string[] = [];
  for (const index of event.moves) {
    const move = puzzle.mechanics?.moves?.[index];
    if (move?.locksUntilBypass && move.attempt) {
      phrases.push(move.attempt.replace(/[.!]$/,""));
      continue;
    }
    if (!move || !["advance","reset"].includes(move.effect)) return;
    const label = command(move.action);
    if (selectorPeg(puzzle,label)) {
      phrases.push(`places the peg in the ${label.slice(7)}`);
      continue;
    }
    const verb = label.match(/^(place|select|press|turn|slide|move|insert|pull|reset|push|lift|open|close|raise|lower|ring|strike|follow) (.+)$/);
    if (verb) {
      const object = verb[2].replace(/^peg in (\w+) socket$/,"peg in the $1 socket");
      phrases.push(`${verb[1]}${/^(press|push)$/.test(verb[1]) ? "es" : "s"} ${verb[1] === "select" ? "" : "the "}${object}`);
    } else if (/^\w+$/.test(label) && /\bslide the peg\b/i.test(puzzle.mechanics?.orientation ?? "")) {
      phrases.push(`slides the peg to the ${label} mark`);
    } else return;
  }
  const result = `${actor} ${phrases.join(", then ")}. ${event.quote}`;
  if (event.kind === "progress" && phrases.length === 1 && /^places the peg in the \w+ socket$/.test(phrases[0]) &&
      event.quote.toLowerCase() === phrases[0].replace("places the peg","the peg sits")+"." &&
      /\bpulling the handle commits that socket\b/i.test(puzzle.mechanics?.rule ?? "") &&
      /\bany peg can be lifted before commitment\b/i.test(puzzle.mechanics?.rule ?? "")) {
    const display = socketPreview(puzzle,puzzle.mechanics?.moves?.[event.moves[0]]?.action);
    const preview = `${result}${display ? ` ${display.finding}` : ""} You can still lift it out. Pulling the handle commits that choice.`;
    if (preview.length <= 400 && puzzleActionEvidence(puzzle,event,actor,preview)) return preview;
  }
  return result.length <= 400 && puzzleActionEvidence(puzzle,event,actor,result) ? result : undefined;
}

// A saved selection and commitment may have been spoken in one turn.
// Rebind the actual request before crediting that operator in the coda.
export function solvedMoves(puzzle:Puzzle,progress:string,setting:string|undefined,intent:string) {
  const moves=puzzle.mechanics?.moves;
  if (!moves) return;
  const single=moves.flatMap((m,i)=>m.effect==="advance" && m.response===progress ? [i] : []);
  if (single.length) return single.length===1 ? single : undefined;
  const chain=sequence(puzzle,0,intent,setting);
  if (chain?.length===2 && moves[chain[0]].action===setting && chain.every(i=>moves[i].effect==="advance") &&
      chain.map(i=>moves[i].response).join(" ")===progress) return chain;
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
  if (operation && puzzle.mechanics?.socketBoard) {
    const preview=socketPreview(puzzle,operation.action);
    if (preview && event.quote===`The ${preview.color} line stays lit.`)
      return quote===`${actor} checks the peg already seated in the ${preview.position} socket. ${event.quote}`;
  }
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
    if (operation && /^(?:follow|test) (left|middle|right) path$/.test(command(operation.action)))
      return command(action.replace(/^(follow|test)s /,"$1 "))===command(operation.action);
    if (operation && /^(?:ring|strike|test) (?:low|middle|high) (?:bell|gong)$/.test(command(operation.action)))
      return selected(operation.action,action.replace(/^(ring|strike|test)s /,"$1 "),puzzle);
    if (operation && /^(?:press|test) (?:left|middle|right) (?:key|tab)$/.test(command(operation.action)))
      return selected(operation.action,action.replace(/^presses /,"press ").replace(/^tests /,"test "),puzzle);
    if (target) return selected(operation!.action,action.replace(/^pull(?:s|ed) /,"pull "),puzzle);
    if (operation && terms(operation.action).length === 1)
      return /^(?:slides?|moves?|sets?|turns?|presses|selects?|chooses?|tries|pushes?|matches|pulls?) /.test(action) &&
        tokens.includes(command(operation.action));
    if (operation && (/^(?:select|place peg in|test (?:left|middle|right)\b)/.test(command(operation.action)) ||
        /^test \p{L}+$/u.test(command(operation.action)) && /\bselector\b/i.test(puzzle.setup))) {
      const request = action.replace(/^([a-z]+)s /,"$1 ");
      return selected(operation.action,request,puzzle);
    }
    return !/^(?:sees?|watches?|hears?|asks?|tells?|considers?|thinks?|tries|attempts?|wants?|plans?|might|would|could|will|looks?|reads?|says?|discusses?|notices?)\b/.test(action)
      && action.split(" ").length >= 2;
  });
}

// The recorded setting survives a reload and a change of audience. A light
// test must never overwrite a lock or let a direct pin press evade it.
export function lockedKeys(puzzle:Puzzle, setting?:string) {
  if (setting && puzzle.mechanics?.moves?.some(m=>m.action===setting && m.locksUntilBypass)) return true;
  return !!setting && (puzzle.mechanics?.keyBank?.wrongPress==="lock" ||
    !!bankSide(puzzle) && puzzle.mechanics?.moves?.some(m=>m.response.includes("A steel bar locks all keys and pins."))) &&
    puzzle.mechanics?.moves?.some(m=>m.action===setting && m.effect==="test" &&
      /^press (left|middle|right) key$/.test(command(setting)));
}

/** Only a validated wrong pull locks a board, never placing or lifting the peg. */
export function locksBoard(puzzle:Puzzle,event:Event) {
  const m=puzzle.mechanics;
  return m?.socketBoard?.wrongCommit==="lock" && event.kind==="test" &&
    command(m.moves?.[event.moves?.at(-1) ?? -1]?.action ?? "")==="pull handle";
}

// The first irreversible step can precede the solution by several turns.
export function commitsChoice(puzzle:Puzzle,event:Event) {
  if (event.kind==="solved" || event.kind==="bypassed" || locksBoard(puzzle,event)) return true;
  const moves=puzzle.mechanics?.moves ?? [];
  return !!event.moves?.some(i=>{
    const m=moves[i];
    return m && (lockedKeys(puzzle,m.action) || event.kind==="progress" && m.effect==="advance" &&
      moves.some(other=>other.at===m.at && other.locksUntilBypass) &&
      !moves.some(other=>other.at===m.at+1 && other.effect==="reset"));
  });
}

export function puzzleTransition(puzzle: Puzzle, start: number, event: Event, intents: string[], setting?:string) {
  const { moves, steps, rule, bypassCost, alternative } = puzzle.mechanics!;
  if (!moves || !steps) return null;
  if (lockedKeys(puzzle,setting) && event.kind !== "clue" && event.kind !== "bypassed")
    return "The controls are locked. Offer the backup and its price; wait for explicit acceptance.";
  if(!start && event.kind==="test" && event.moves && event.moves.length>1 && footingTests(puzzle)) {
    const sweep=intents.length===1 && pathSweep(puzzle,intents[0]);
    if(!sweep || event.quote!==sweep.quote || event.moves.length!==sweep.moves.length ||
        event.moves.some((m,i)=>m!==sweep.moves[i]) || event.reset || event.steps || event.cost || event.alternative || event.pin)
      return "Use only the reversible footing tests this hero requested, in order.";
    return null;
  }
  if (!start && event.kind==="test" && event.moves?.length===3 && bankSide(puzzle)) {
    const sweep=intents.length===1 && keySweep(puzzle,intents[0]);
    if (!sweep || event.quote!==sweep.quote || event.moves.some((m,i)=>m!==sweep.moves[i]) ||
        event.reset || event.steps || event.cost || event.alternative || event.pin)
      return "Use exactly the three reversible spring tests requested by one hero.";
    return null;
  }
  if (!start && event.kind === "test" && event.moves?.length === 1 && intents.length === 1) {
    const follow = previewFollowUp(puzzle,setting,intents[0]);
    if (follow) {
      if (event.moves[0] !== follow.moves[0] || event.quote !== follow.quote || event.steps || event.cost || event.alternative)
        return "Use the recorded socket's reversible response.";
      event.reset = follow.reset;
      return null;
    }
  }
  if (event.kind === "test" && event.moves?.length === 2 && intents.length === 1 && !moves[event.moves[1]]?.locksUntilBypass) {
    const demo = demonstration(puzzle,intents[0],start,setting);
    if (!demo || demo.quote !== event.quote || event.moves.some((m,i) => m !== demo.moves[i]) ||
        event.steps || event.cost || event.alternative) return "Use only the reversible demonstration for this setting.";
    event.reset = start > 0 || !!demo.reset;
    return null;
  }
  if (!event.moves?.length) {
    if (event.kind === "clue" && !event.steps && !event.reset) return null;
    const proof = puzzle.mechanics?.proof;
    const method = event.alternative;
    // With exposed pins, naming a pin while pressing a different control
    // cannot prove the same operation. Bind the position to the actual press.
    const pin = bankSide(puzzle);
    const engagesPin = (text:string) => !pin || directPin(text)?.side===pin;
    if (event.kind === "solved" && method && !event.steps && !interpret(method).excluded && !interpret(method).condition &&
        intents.some(intent => !interpret(intent).clarify && engagesPin(intent) &&
          /^(match|align|connect|fit|wedge|brace|pin|turn|push|pull|hold|tie|secure|attach|press|depress|place|insert|lift|slide|set|move|use)$/.test(interpret(intent).verb) &&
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
  const chain = intents.length === 1 && (event.moves.length > 1 || moves[event.moves[0]]?.locksUntilBypass)
    ? sequence(puzzle,start,intents[0],setting) : undefined;
  if (event.moves.length > 1 && !chain) return "Use one explicit ordered sequence from the acting hero.";
  if (chain && (event.moves.length !== chain.length || event.moves.some((m,i) => m !== chain[i])))
    return "Use the exact submitted move sequence.";
  for (const index of event.moves) {
    const move = moves[index];
    if (!start && event.moves.length===1 && earlyGong(puzzle,index)) {
      if (event.kind!=="test" || event.quote!==move.response || event.steps || event.reset || event.alternative ||
          event.cost || intents.length!==1 || !selected(move.action,intents[0],puzzle))
        return "Use only the requested soft test without committing a note.";
      return null;
    }
    const lamp = start === 0 && event.moves.length === 1 && neutralLamp(puzzle,index);
    if (lamp) {
      if (event.kind !== "test" || event.quote !== lamp || event.cost || event.alternative || event.steps ||
          intents.length !== 1 || !selected(move.action,intents[0],puzzle)) return "Use the neutral selector's lamp response.";
      event.reset = false;
      return null;
    }
    const replaced = (event.moves.length === 1 || chain?.[0] === index && move.at < start) && reselect(puzzle,start,index);
    if (replaced) at = move.at;
    if (!move || move.at !== at || kind === "bypassed" || kind === "solved") return `Choose an available move at step ${at}.`;
    // A common noun ("peg") cannot override the chosen setting ("fish").
    const competing = moves.filter((other) => other.at === at && other !== move);
    if (!chain && !intents.some((intent) => {
      const choice = move.effect === "bypass"
        ? acceptsBypass(intent, move.action, bypassCost)
          : selected(move.action, intent,puzzle,setting);
      // Compare full commands. Shared words like "peg" and "socket" must
      // not outweigh an explicitly selected position.
      return choice && competing.every(other => other.effect === "bypass"
        ? !acceptsBypass(intent,other.action,bypassCost) : !selected(other.action,intent,puzzle));
    })) return "Use the specific move attempted. Ask for clarification if the setting is ambiguous.";
    const held=event.moves.length===1 && puzzle.mechanics?.socketBoard?.reset==="free" &&
      setting===move.action && !intents.some(s=>/^(lift|remove) peg /.test(command(s))) && socketPreview(puzzle,setting);
    answers.push(held && event.quote===`The ${held.color} line stays lit.` ? event.quote : move.response);
    if (replaced) at = 0;
    if (move.effect === "advance") {
      if (replaced) at = start; // Repeating the active selection is idempotent.
      else advanced.push(at++);
      kind = at === steps.length ? "solved" : "progress";
    } else if (move.locksUntilBypass) {
      kind="test";
    } else if (move.effect === "bypass") {
      if (event.cost !== bypassCost) return "Quote the prepared bypass consequence.";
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
