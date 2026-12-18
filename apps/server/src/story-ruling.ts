import type { Character, RequestDecisionInput, SkillCheckRound } from "@dnd/shared";
import { z } from "zod";
import { subjectMatch } from "./story-intent";
import type { StoryUpdate } from "./story-memory";
import { characterNarrationName } from "./story-narration";
import { passageOption } from "./story-options";

// The DM judges feasibility. This branch cannot roll, spend resources,
// change an object or silently replace the submitted goal.
export const limitSchema=z.object({
  obstacle:z.string().trim().min(8).max(200).describe("One sentence naming the attempted target and the concrete visible limit. No action, outcome or hidden information."),
  alternative:z.string().trim().min(3).max(160).optional().describe("A feasible routine action without a roll. Omit when offering passage."),
  passageDC:z.number().int().min(5).max(30).optional().describe("Only to offer a separate negotiation for passage with the known defenders."),
}).strict();

export function boundedAttempt(scene:Parameters<typeof passageOption>[0],hero:Character,party:Character[],
  action:SkillCheckRound["actions"][number],input:z.infer<typeof limitSchema>) {
  if (!action.actionId || action.playerId!==hero.playerId || action.operation || action.plannedCheck!==undefined ||
      action.suggestionIndex!==undefined || hero.hp<=0 ||
      scene.memory?.actions?.some(m=>m.actionId===action.actionId && (m.status!=="pending" || m.check || m.conflict)) ||
      /[?"“”;\n]|[.!]\s*\S/.test(input.obstacle) || !subjectMatch(action.text,input.obstacle,"blocked")) return;
  const name=characterNarrationName(hero,party);
  const text=`${name} cannot do that here. ${input.obstacle}`;
  const passage=input.passageDC!==undefined ? passageOption(scene) : undefined;
  if (input.passageDC!==undefined && (!passage || input.alternative) || !input.alternative && !passage) return;
  const story:StoryUpdate={outcomes:[{action:0,status:"blocked",quote:text}]};
  const prompt:RequestDecisionInput & {story:StoryUpdate}={
    playerId:action.playerId,question:`${name}, what do you try instead?`,
    suggestions:input.alternative ? [input.alternative] : [],suggestionChecks:[null],story,
  };
  if (passage && input.passageDC!==undefined) {
    prompt.suggestions=[passage.text];
    prompt.suggestionChecks=[{skill:"persuasion",dc:passage.prepared?.dc ?? input.passageDC,reason:passage.reason}];
    prompt.question=`${name}, do you ask for passage alone, or try another approach?`;
  }
  return {text,prompt};
}
