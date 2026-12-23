import { createHash } from "node:crypto";
import { z } from "zod";
import type { Scenario } from "@dnd/shared";

// The writer owns the fiction and price. One layout supplies every clue, move and proof.
const circuit = z.string().trim().regex(/^[a-z]{3,16}$/)
  .refine(s=>!/^(left|middle|right|first|second|third|key|pin|test)$/.test(s),"Use a non-positional name.")
  .describe("One concrete lowercase noun, not a position.");
const labels=z.object({target:circuit,other:circuit,third:circuit});
function distinct({target,other,third}:z.infer<typeof labels>,ctx:z.RefinementCtx) {
  const names = [target,other,third];
  if (new Set(names).size !== 3)
    ctx.addIssue({code:"custom",message:"Give the three circuits distinct non-positional names."});
}
export const circuitLabels=labels.superRefine(distinct);
// Functions travel with the names, never with their hidden physical positions.
const use=z.string().trim().min(5).max(40).regex(/^[a-z][a-z ’'-]+$/)
  .describe("Short verb phrase for this label, e.g. opens the mill sluice");
const controlUses=z.object({target:use,other:use,third:use,
  problem:z.string().trim().min(10).max(90).describe("Public sentence explaining why the labels can no longer be matched to positions.")})
  .superRefine((value,ctx)=>{
    if(new Set([value.target,value.other,value.third]).size!==3)
      ctx.addIssue({code:"custom",message:"Give each control a different ordinary job."});
    if(Object.values(value).some(text=>/\b(left|middle|right|first|second|third|last|centre|center)\b/i.test(text)))
      ctx.addIssue({code:"custom",message:"Keep positions out of the public explanation."});
  });
export type ControlUses=z.infer<typeof controlUses>;
export const keyBankDraft = z.object({
  device:z.enum(["keys","sockets","echoes","crossing"]).optional(),
  controlUses:controlUses.optional(),
  crossingSurface:z.enum(["shale","tiles"]).optional().describe("Only for crossing: loose shale outdoors or tiled paths with shutters indoors."),
  sources:z.enum(["workshop","testimony","survey","correspondence"]).optional(),
  reasoning:z.enum(["adjacency","elimination","testimony","sequence","matching","experiment","allocation","traces"]).optional(),
  areaId:z.string(), title:z.string(), ...labels.shape,
  purpose:z.string().trim().min(6).max(70).describe("Verb phrase after 'To', e.g. prime the harbor pump"),
  result:z.string().trim().min(10).max(140).describe("Spoken success at this station, not the finale."),
  bypass:z.string().trim().min(4).max(60).describe("Direct imperative, e.g. Open the bypass valve"),
  cost:z.string().trim().min(10).max(150).describe("Spoken consequence: state what access this opens AND what is lost immediately."),
}).superRefine(distinct);

// Only the initial outline can contain unreviewed labels. Compile after
// validating the full seed, including any correction to these three words.
const proposedLabel=z.string().trim().min(1).max(80);
export const proposedBank=z.object({...keyBankDraft.shape,target:proposedLabel,other:proposedLabel,third:proposedLabel});

export function validatedBank(proposal:z.infer<typeof proposedBank>,edit?:z.infer<typeof circuitLabels>) {
  const seed={...proposal};
  const seen=new Set<string>();
  for(const key of ["target","other","third"] as const) {
    const value=proposal[key];
    if(edit && (seen.has(value) || !circuit.safeParse(value).success)) seed[key]=edit[key];
    seen.add(value);
  }
  return keyBankDraft.parse(seed);
}

export function liveBank(proposal:z.infer<typeof proposedBank>,edit?:z.infer<typeof circuitLabels>) {
  const seed=validatedBank(proposal,edit);
  if((!seed.device || seed.device==="keys" || seed.device==="sockets") && !seed.controlUses)
    throw new SyntaxError(`Explain ${seed.title} with controlUses: give target, other and third different everyday jobs and problem the reason the labels are unreadable.`);
  return seed;
}

export function explainControls(seed:Pick<z.infer<typeof keyBankDraft>,"target"|"other"|"third"|"controlUses">) {
  const uses=seed.controlUses;
  if(!uses) return;
  return (["target","other","third"] as const).slice().sort((a,b)=>seed[a].localeCompare(seed[b]))
    .map(key=>`${seed[key][0].toUpperCase()}${seed[key].slice(1)} ${uses[key]}.`).join(" ");
}

const positions = ["left","middle","right"];
const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];

// The order of the calls, not the arrangement of the instruments, matters.
// Test taps are free. Each full note commits exactly one part of the exchange.
function echoPuzzle(seed:z.infer<typeof keyBankDraft>,order:number[],reverse:boolean):ReturnType<typeof compileKeyBank> {
  const {areaId,title,purpose,result,bypass,cost}=seed;
  const pitches=["low","middle","high"];
  const [first,second,last]=order.map(i=>pitches[i]);
  const opening=reverse ? second : first;
  const closing=reverse ? last : second;
  const testimony=permutations.filter(row=>(pitches[row[0]]===opening)!==(pitches[row[2]]===closing));
  const consistent=testimony.filter(row=>row.indexOf(order[0])<row.indexOf(order[2]));
  if (testimony.length!==2 || consistent.length!==1 || consistent[0].some((v,i)=>v!==order[i]))
    throw new Error("The two accounts must uniquely resolve the order.");
  const sequence=seed.reasoning==="sequence";
  const clues=sequence ?
    `The score says the ${second} note came before the ${last} note. The diary says the ${second} note came after the ${first} note. Both clues are available without a roll.` :
    `The score says the ${first} note came before the ${last} note. The diary says exactly one singer was right: one said the ${opening} note came first, the other said the ${closing} note came last. Both clues are available without a roll.`;
  const deduction=sequence ? `The ${second} note needs a note on either side.` :
    `The diary permits ${testimony.map(row=>row.map(i=>pitches[i]).join(", ")).join(" or ")}.`;
  const steps=[`Ring the ${first} bell`,`Strike the ${last} gong`];
  const moves=["bell","gong"].flatMap((instrument,at)=>{
    const verb=at ? "Strike" : "Ring";
    const note=at ? last : first;
    return [
      ...pitches.map(p=>p===note ?
        {at,action:steps[at],effect:"advance" as const,response:at ? result :
          "The first note hangs in the air. The bells fall silent. The gongs are ready for the last call."} :
        {at,action:`${verb} the ${p} ${instrument}`,effect:"test" as const,locksUntilBypass:true as const,
          attempt:`${verb.toLowerCase()}s the ${p} ${instrument}.`,
          response:`The ${p} note dies with a rattle. The dampers lock both instruments. Only the backup remains.`}),
      ...pitches.map(p=>({at,action:`Test the ${p} ${instrument}`,effect:"test" as const,
        attempt:`tests the ${p} ${instrument}.`,response:`A soft ${p} note sounds. The dampers stay raised.`})),
      {at,action:bypass,effect:"bypass" as const,response:cost},
    ];
  });
  return {areaId,title,setup:`A score and a diary lie between the bells and gongs. Each set has low, middle and high pitches. A test sounds just the pitch you name. Backup: ${bypass}. The price: ${cost}`,
    writtenSources:["score","diary"],clues,solution:`${deduction} Only ${first}, ${second}, ${last} fits the score and diary. ${steps.join(", then ")}.`,
    fallback:`${bypass}. ${cost}`,hints:{notice:"Compare the score with the diary.",compare:sequence ?
      "Which pitch needs room for another note both before it and after it?" :
      "Try believing each singer in turn. When one is right, the other must be wrong. Which order fits the score?"},
    mechanics:{steps,moves,bypassCost:cost,
      orientation:`To ${purpose.replace(/[.!]$/,"")}, replay only the first and last calls. The tune used each pitch once. Say “test” with a pitch and instrument to listen safely. Ring a bell to commit the first note, then strike a gong for the last. A wrong note locks both sets until bypass.`,
      rule:"The bell commits the opening call. The gong must answer with the final call. Neither can be undone.",
      misconception:"Pitch is not chronological order.",partialFeedback:"The opening call persists until the answer or bypass.",
      distinguishingTest:sequence ? "Check both timing clues against the same tune." : "Check the singers’ competing claims against the order in the score.",alternative:`Sound the ${first} bell followed by the ${last} gong.`,
      proof:{evidence:clues,condition:`Sound the ${first} bell then the ${last} gong.`,requirements:[[last],["gong"]],result}}};
}

export function compileKeyBank(seed:z.infer<typeof keyBankDraft>, practice=false):Scenario["blueprint"]["preparation"]["puzzles"][number] {
  const {areaId,title,target,other,third,purpose,result,bypass,cost} = seed;
  const hash = createHash("sha256").update(JSON.stringify([areaId,title,target,other,third])).digest();
  const circuits = [target,other,third];
  const inventory=`Names in ABC order: ${[...circuits].sort().join(", ")}.`;
  const positionsBrief=`${inventory} Use clues for left, middle, right.`;
  const sources=seed.sources ?? (seed.device==="crossing" ? "survey" : "workshop");
  const [one,two]={
    workshop:["plaque","logbook"],testimony:["deposition","witness statement"],
    survey:["trail marker","field journal"],correspondence:["letter","reply"]
  }[sources];
  const writtenSources=[one,two];
  const pair=`A ${one==="plaque" ? "brass plaque" : one} and a ${two}`;
  const jobs=explainControls(seed);
  const context=jobs && `${seed.controlUses!.problem} ${jobs} The ${one} and ${two} may help.`;
  const evidence=(a:string,b:string)=>`The ${one} says ${a}. The ${two} says ${b}. Both clues are available without a roll.`;
  const [a,b,c] = permutations[hash[0]%6];
  if (seed.device==="echoes") return echoPuzzle(seed,[a,b,c],!!(hash[1]%2));
  const excluded = hash[1]%2 ? 0 : 2;
  let adjacent = (order:number[])=>order.indexOf(a)+1===order.indexOf(b);
  let allowed = (order:number[])=>order[excluded]!==c;
  let plaque = `the ${circuits[a]} key is immediately to the left of the ${circuits[b]} key`;
  let book = `the ${circuits[c]} key is not on the ${positions[excluded]} end`;
  let compare = "Where can the pair fit, and which end does that leave for the remaining key?";
  let deduction = `The adjacent pair leaves the ${circuits[c]} key at an end. The ${two} rules out the ${positions[excluded]} end.`;
  const [x,y,z] = [other,target,third];
  const end = positions[excluded];
  // All templates are checked against all six permutations. In particular,
  // neither source by itself may determine the target position.
  if (seed.reasoning==="allocation") {
    // The two keys sharing a supply must exhaust it exactly.
    const loads = [1,2,3];
    plaque = `the ${end} and middle keys together draw exactly three units of power: ${y} draws one, ${x} two and ${z} three`;
    book = `the ${end} key draws less power than the middle key`;
    adjacent = order=>loads[order[excluded]]+loads[order[1]]===3;
    allowed = order=>loads[order[excluded]]<loads[order[1]];
    compare = "Which two loads add up, and which one is smaller?";
    deduction = `Only ${y} and ${x} add up to three. The smaller load, ${y}, goes on the ${end}.`;
  } else if (seed.reasoning==="elimination") {
    const second = 2-excluded;
    adjacent = order=>order[1]!==2;
    allowed = order=>order[second]===1;
    plaque = `the middle key cannot serve ${z}`;
    book = `the ${positions[second]} key serves ${x}`;
    compare = "Cross off the assigned key first. Which of the remaining functions can fit in the middle?";
    deduction = `${x} occupies the ${positions[second]} end. The middle cannot serve ${z}, leaving only ${y} there.`;
  } else if (seed.reasoning==="sequence") {
    adjacent = order=>order.indexOf(a)<order.indexOf(b);
    allowed = order=>order.indexOf(b)<order.indexOf(c);
    plaque = `reading from left to right, ${circuits[a]} comes before ${circuits[b]}`;
    book = `on that same row ${circuits[c]} comes after ${circuits[b]}`;
    compare = "Which key needs room on both sides?";
    deduction = `${circuits[b]} must have ${circuits[a]} to its left and ${circuits[c]} to its right.`;
  } else if (seed.reasoning==="testimony") {
    adjacent = order=>(order[excluded]===1)!==(order[1]===0);
    allowed = order=>order[1]===2;
    plaque = `exactly one keeper told the truth: one claimed ${x} was on the ${end}, the other said ${y} was in the middle`;
    book = `the middle key serves ${z}`;
    compare = "Which position does the true claim occupy? What does the other record exclude?";
    deduction = `The second keeper was wrong because ${z} occupies the middle. So ${x} is on the ${end}.`;
  } else if (seed.reasoning && seed.reasoning!=="adjacency") {
    const pair = seed.reasoning==="traces" ? "bear traces of blue dye" :
      seed.reasoning==="experiment" ? "gave two clicks in the last bench test" : "carry a crescent mark";
    const side = positions[2-excluded];
    adjacent = order=>order[excluded]!==0 && order[excluded]!==1;
    allowed = order=>order[2-excluded]!==0;
    plaque = `only ${x} and ${y} ${pair}`;
    book = `the middle and ${side} keys ${pair}, and the ${side} key is not ${y}`;
    compare = "Which two keys share the same feature, and what distinguishes them?";
    deduction = `The middle and ${side} keys must be ${x} and ${y}. Only the middle can be ${y}.`;
  }
  // Except for genuinely ordered clues the positions are interchangeable.
  // Apply the same bijection to the spoken clues and both proof predicates.
  if (seed.reasoning && !["adjacency","sequence"].includes(seed.reasoning)) {
    const mapping=permutations[hash[2]%6];
    const rename=(line:string)=>line.replace(/\b(left|middle|right)(?: end)?\b/g,
      (_,side:string)=>positions[mapping[positions.indexOf(side)]]);
    [plaque,book,compare,deduction]=[plaque,book,compare,deduction].map(rename);
    const reorder=(rule:typeof adjacent)=>(order:number[])=>rule(mapping.map(i=>order[i]));
    adjacent=reorder(adjacent);
    allowed=reorder(allowed);
  }
  const solutions = permutations.filter(order=>adjacent(order) && allowed(order));
  if (new Set(solutions.map(order=>order.indexOf(0))).size !== 1 || [adjacent,allowed].some(rule=>
      new Set(permutations.filter(rule).map(order=>order.indexOf(0))).size < 2))
    throw new Error("Key bank needs both observations and a unique answer.");
  const order = solutions[0];
  const answer = positions[order.indexOf(0)];
  if (seed.device==="crossing") {
    const tiled=seed.crossingSurface==="tiles";
    const fork=tiled ? "Three tiled paths bend out of sight behind screens." : "Three paths wind through loose shale.";
    const risk=tiled ? "A wrong turn shuts all shutters." : "A wrong turn blocks all paths.";
    const trail=(s:string)=>s.replace(/\bkeys\b/g,"paths").replace(/\bkey\b/g,"path")
      .replace(/\bserves\b/g,"leads to").replace(/\bserve\b/g,"lead to");
    const clues=evidence(trail(plaque),trail(book));
    const step=`Follow the ${answer} path`;
    return {areaId,title,clues,writtenSources,
      setup:`${fork} ${pair} mark the fork. Backup: ${bypass}. The price: ${cost}`,
      solution:`${trail(deduction)} ${step}.`,fallback:`${bypass}. ${cost}`,
      hints:{notice:`Compare the ${one} with the ${two}.`,compare:trail(compare)},
      mechanics:{steps:[step],bypassCost:cost,
        orientation:`To ${purpose.replace(/[.!]$/,"")}, reach the ${target}. Left, middle and right paths go to different places. ${inventory} Use clues for order. Test the footing safely from here. ${risk} No retries. Only the backup works.`,
        rule:`Testing the ${tiled ? "first tile" : "shale"} is safe. Following a path commits the crossing.`,
        misconception:"The destinations are not listed in path order.",
        partialFeedback:"A foothold tells you nothing about the destination.",
        distinguishingTest:trail(compare),alternative:`Traverse the ${answer} path.`,
        proof:{evidence:clues,condition:`Cross on the ${answer} path.`,requirements:[[answer],["path","trail"]],result},
        moves:[...positions.map(p=>p===answer ? {at:0,action:step,effect:"advance" as const,response:result} :
          {at:0,action:`Follow the ${p} path`,effect:"test" as const,locksUntilBypass:true as const,
            attempt:`follows the ${p} path.`,response:tiled ?
              `A tile clicks on the ${p} path. You step back as shutters block all three paths. Only the backup remains.` :
              `Shale slips on the ${p} path. You scramble back as debris blocks all three paths. Only the backup remains.`}),
          ...positions.map(p=>({at:0,action:`Test the ${p} path`,effect:"test" as const,attempt:`tests the ${p} path.`,
            response:`The first foothold on the ${p} path holds firm. Its far end is out of sight.`})),
          {at:0,action:bypass,effect:"bypass" as const,response:cost}]}};
  }
  if (seed.device==="sockets") {
    const sockets = (text:string)=>text.replace(/\bkeys\b/g,"sockets").replace(/\bkey\b/g,"socket");
    const clues = evidence(sockets(plaque),sockets(book));
    const select = `Place the peg in the ${answer} socket`;
    const previews = ["blue","amber","green"] as const;
    const backup = (at:number)=>({at,action:bypass,effect:"bypass" as const,response:cost});
    return {areaId,title,clues,writtenSources,...(context && {context}),fallback:`${bypass}. ${cost}`,
      setup:`${pair} flank a loose peg and a handle. Three sockets run left to right. One peg fits all three. It connects the handle to one mechanism at a time. Backup: ${bypass}. The price: ${cost}`,
      solution:`${sockets(deduction)} ${select}, then pull the handle.`,
      hints:{notice:`Read both the ${one} and the ${two}.`,compare:sockets(compare)},
      mechanics:{socketBoard:{reset:"free",commit:"handle",previews:[...previews],...(!practice && {wrongCommit:"lock" as const})},
        orientation:`To ${purpose.replace(/[.!]$/,"")}, find the ${target} socket. ${positionsBrief} One peg fits all three. Place the peg to preview a light on the glass strip. Lift to reset. Pull the handle to commit. ${practice ? "Retries are free." : "Wrong pulls jam it."}`,
        rule:practice ? "Resting the peg previews its channel’s color. A wrong commitment opens the demonstration for that channel and can be reset freely." :
          "The light identifies only the position. Lift the peg freely before pulling. A wrong pull locks the peg and handle until bypass.",
        misconception:"The colors distinguish positions, not their functions.",partialFeedback:"Lift the peg to clear the selection.",
        steps:[select,"Pull the handle"],distinguishingTest:sockets(compare),alternative:`Move the peg to the ${answer} socket, then pull the handle.`,
        bypassCost:cost,proof:{evidence:clues,condition:`Pull the handle with the peg in the ${answer} socket.`,requirements:[["handle"],["pull"]],result},
        moves:[...positions.map((side,i)=>{
          const response=`${previews[i]==="amber" ? "An" : "A"} ${previews[i]} line appears while the peg rests there.`;
          return side===answer ? {at:0,action:select,effect:"advance" as const,response} :
            {at:0,action:`Test the ${side} socket`,effect:"test" as const,response,
               ...(practice && {demonstration:`The ${side} channel clicks through a practice cycle. Lift the peg to reset it freely.`})};
        }),backup(0),{at:1,action:"Pull the handle",effect:"advance",response:result},
          {at:1,action:"Lift the peg",effect:"test",response:"The peg comes free. No socket is selected."},backup(1)]}};
  }
  const setup = `${pair} sit beside three spring keys. Each key pushes down the exposed pin beneath it. Pressing that pin directly has the same effect. Backup instructions read: “${bypass.replace(/[.!]$/,"")}. The price: ${cost}”`;
  const orientation = `To ${purpose.replace(/[.!]$/,"")}, press the ${target} key. ${positionsBrief} Test a key safely to feel its spring. A wrong press locks all keys and pins until bypass. Read the ${one} and ${two}.`;
  const clues = evidence(plaque,book);
  const step = `Press the ${answer} key`;
  return {areaId,title,setup,clues,writtenSources,...(context && {context}),
    solution:`${deduction} ${step}.`,
    fallback:`${bypass}. ${cost}`,
    hints:{notice:`Check both the ${one} and the ${two}.`,compare},
    mechanics:{keyBank:{circuits:order.map(i=>circuits[i]),target,wrongPress:"lock",directPins:true},
      orientation,steps:[step],rule:"A full press engages one pin. Only the target circuit latches. A light test never engages a pin. A wrong full press locks all keys and pins until bypass.",
      misconception:"The order of the circuit names is not a wiring diagram.",
      partialFeedback:"A light test checks the spring without identifying the circuit. After a lock, explain the backup and ask before paying its price.",
      distinguishingTest:compare,
      alternative:`Press the exposed ${answer} pin directly.`,bypassCost:cost,
      proof:{evidence:clues,condition:`Depress the pin under the ${answer} key.`,requirements:[[answer],["pin"]],result},
      moves:[
        ...positions.map((position,i)=>order[i]===0 ?
          {at:0,action:step,effect:"advance" as const,response:result} :
          {at:0,action:`Press the ${position} key`,effect:"test" as const,locksUntilBypass:true as const,attempt:`presses the ${position} key.`,
            response:`The ${position} pin sinks with a hollow clack. A steel bar locks all keys and pins. Only the backup remains.`}),
        ...positions.map(position=>({at:0,action:`Test the ${position} key`,effect:"test" as const,
          attempt:`tests the ${position} key.`,response:`The ${position} spring gives a little. Its pin stays still.`})),
        {at:0,action:bypass,effect:"bypass",response:cost},
      ]}};
}

/** Keep the entire physical table fixed while trying a different deduction.
 * Never apply to a custom device or an edited set of moves. */
export function alternateEvidence(seed:z.infer<typeof keyBankDraft>, current:ReturnType<typeof compileKeyBank>) {
  const layout=(p:typeof current)=>JSON.stringify([p.areaId,p.title,p.setup,p.fallback,p.mechanics.orientation,
    p.mechanics.steps,p.mechanics.keyBank?.circuits,p.mechanics.moves?.map(m=>
      [m.action,m.at,m.effect,m.response,m.attempt,m.locksUntilBypass,m.pendingCommand])]);
  const original=compileKeyBank(seed);
  if (layout(original)!==layout(current) || original.clues!==current.clues) return;
  if(seed.device==="echoes") return {...seed,reasoning:seed.reasoning==="sequence" ? "testimony" as const : "sequence" as const};
  for (const reasoning of ["adjacency","testimony","sequence","traces","elimination"] as const) {
    for (const [other,third] of [[seed.other,seed.third],[seed.third,seed.other]]) {
      const uses=seed.controlUses;
      const next={...seed,reasoning,other,third,...(uses && other!==seed.other &&
        {controlUses:{...uses,other:uses.third,third:uses.other}})};
      const candidate=compileKeyBank(next);
      if (layout(current)===layout(candidate) && current.clues!==candidate.clues &&
          current.hints?.compare!==candidate.hints?.compare) return next;
    }
  }
}
