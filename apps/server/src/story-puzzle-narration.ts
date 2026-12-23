import type { CampaignPlan, ChatMessage, NarrativeMemory } from "@dnd/shared";
import { puzzleContext } from "./prepared-adventure";
import { heardPuzzleFacts } from "./story-director";
import { readingInspection } from "./story-puzzles";
import { superseded } from "./story-state";

type History=Pick<ChatMessage,"role"|"privateTo"|"content"|"narration">[];

export function publiclySpoken(history:History,line:string) {
  return history.some(m=>m.role==="assistant" && !m.privateTo && m.content.includes(line));
}

// Keep the original inspection intact for validation. Only the surrounding
// narration may refer back to earlier readings by this audience.
export function inspectionPassage(plan:CampaignPlan,index:number,inspection:string,
  memory:NarrativeMemory|undefined,view:{areaId:string;location:string;witnesses:string[]},history:History) {
  const puzzle=plan.preparation?.puzzles[index];
  const instructions=puzzle?.mechanics?.orientation;
  if(!puzzle || puzzle.areaId!==view.areaId || !instructions || !inspection.includes(instructions) ||
      memory?.mechanisms?.some(m=>m.index===index)) return inspection;
  const context=puzzleContext(plan,index);
  // A staged inspection has its own turn. Leave previously read clues
  // to the explicit comparison action, even if another hero read them.
  if(context && plan.areas.find(a=>a.id===view.areaId)?.observations?.some(o=>o.finding===context))
    return inspection;
  const scene=context && !publiclySpoken(history,context) && !superseded(memory,context) && context;
  const facts=!publiclySpoken(history,instructions) && readingInspection(puzzle)
    ? heardPuzzleFacts(plan,index,memory,view,history) : [];
  const recap=facts.filter(f=>!context || !history.filter(m=>m.role==="assistant" && !m.privateTo).at(-1)?.content.includes(f));
  return [scene,inspection,recap.length>0 && `The writing fits these controls. ${recap.join(" ")}`]
    .filter(Boolean).join("\n\n");
}
