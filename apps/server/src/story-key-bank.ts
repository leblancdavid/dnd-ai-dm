import { createHash } from "node:crypto";
import { z } from "zod";
import type { Scenario } from "@dnd/shared";

// A compact draft format, never a new save format. The writer owns the
// fiction and price. One layout supplies every clue, move and proof.
const circuit = z.string().trim().regex(/^[a-z]{3,16}$/).describe("One concrete lowercase noun, not a position.");
export const keyBankDraft = z.object({
  areaId:z.string(), title:z.string(), target:circuit, other:circuit, third:circuit,
  purpose:z.string().trim().min(6).max(70).describe("Verb phrase after 'To', e.g. prime the harbor pump"),
  result:z.string().trim().min(10).max(140).describe("Spoken success at this station, not the finale."),
  bypass:z.string().trim().min(4).max(60).describe("Direct imperative, e.g. Open the bypass valve"),
  cost:z.string().trim().min(10).max(150).describe("Complete spoken consequence of taking this alternative."),
}).superRefine(({target,other,third},ctx)=>{
  const names = [target,other,third];
  if (new Set(names).size !== 3 || names.some(s=>/^(left|middle|right|first|second|third|key|pin|test)$/.test(s)))
    ctx.addIssue({code:"custom",message:"Give the three circuits distinct non-positional names."});
});

const positions = ["left","middle","right"];
const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];

export function compileKeyBank(seed:z.infer<typeof keyBankDraft>):Scenario["blueprint"]["preparation"]["puzzles"][number] {
  const {areaId,title,target,other,third,purpose,result,bypass,cost} = seed;
  const hash = createHash("sha256").update(JSON.stringify(seed)).digest();
  const circuits = [target,other,third];
  const [a,b,c] = permutations[hash[0]%6];
  const excluded = hash[1]%2 ? 0 : 2;
  const adjacent = (order:number[])=>order.indexOf(a)+1===order.indexOf(b);
  const allowed = (order:number[])=>order[excluded]!==c;
  const solutions = permutations.filter(order=>adjacent(order) && allowed(order));
  if (solutions.length !== 1 || [adjacent,allowed].some(rule=>
      new Set(permutations.filter(rule).map(order=>order.indexOf(0))).size < 2))
    throw new Error("Key bank needs both observations and a unique answer.");
  const order = solutions[0];
  const answer = positions[order.indexOf(0)];
  const setup = `A brass plaque and a logbook sit beside three spring keys. Each pushes the exposed pin beneath it. You can press a pin directly. Backup instructions read: “${bypass.replace(/[.!]$/,"")}. The price: ${cost}”`;
  const orientation = `To ${purpose.replace(/[.!]$/,"")}, press the ${target} key. Left, middle and right serve ${[...circuits].sort().join(", ")}, one each in unknown order. Light tests are safe. A wrong press locks all keys and pins. Only the backup will work then. Read the plaque and logbook.`;
  const clues = `The plaque says the ${circuits[a]} key is immediately to the left of the ${circuits[b]} key. The logbook says the ${circuits[c]} key is not on the ${positions[excluded]} end. Both clues are available without a roll.`;
  const step = `Press the ${answer} key`;
  return {areaId,title,setup,clues,
    solution:`The adjacent pair leaves the ${circuits[c]} key at an end. The logbook rules out the ${positions[excluded]} end. From left to right the circuits are ${order.map(i=>circuits[i]).join(", ")}. ${step}.`,
    fallback:`${bypass}. ${cost}`,
    hints:{notice:"Check both the brass plaque and the logbook.",compare:"Where can the pair fit, and which end does that leave for the remaining key?"},
    mechanics:{orientation,steps:[step],rule:"A full press engages one pin. Only the target circuit latches. A light test never engages a pin. A wrong full press locks all keys and pins until bypass.",
      misconception:"The order of the circuit names is not a wiring diagram.",
      partialFeedback:"A light test checks the spring without identifying the circuit. After a lock, explain the backup and ask before paying its price.",
      distinguishingTest:"Compare the two possible placements of the adjacent pair against the logbook.",
      alternative:`Press the exposed ${answer} pin directly.`,bypassCost:cost,
      proof:{evidence:clues,condition:`Depress the pin under the ${answer} key.`,requirements:[[answer],["pin"]],result},
      moves:[
        ...positions.map((position,i)=>order[i]===0 ?
          {at:0,action:step,effect:"advance" as const,response:result} :
          {at:0,action:`Press the ${position} key`,effect:"test" as const,attempt:`presses the ${position} key.`,
            response:`The ${position} key sinks with a hollow clack. A steel bar locks all keys and pins. Only the backup remains.`}),
        ...positions.map(position=>({at:0,action:`Test the ${position} key`,effect:"test" as const,
          attempt:`tests the ${position} key.`,response:`The ${position} spring gives a little. Its pin stays still.`})),
        {at:0,action:bypass,effect:"bypass",response:cost},
      ]}};
}
