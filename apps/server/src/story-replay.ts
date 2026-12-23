import assert from "node:assert/strict";
import { CampaignPlaySchema, type CampaignPlan, type CampaignProgress, type Character, type NarrativeMemory, type SkillCheckRound, type StoryStage } from "@dnd/shared";
import { applyRoundEffects } from "./story-effects";
import { actingNamesFor, storyAdjudication } from "./story-adjudication";
import { achieved, linkEffects } from "./story-director";
import { rememberScene, type StoryUpdate, type viewpoint } from "./story-memory";
import { settledPuzzles } from "./story-state";
import { contained } from "./story-progression";

// Snapshot at the adjudication boundary: checks have already been rolled,
// but no proposed change from the narration has been applied.
export type ReplayTurn = {
  plan:CampaignPlan; progress:CampaignProgress; party:Character[]; memory:NarrativeMemory;
  view:ReturnType<typeof viewpoint>; round:SkillCheckRound; stages:(StoryStage|null)[];
  victory:boolean; privateTurn:boolean; text:string; update:StoryUpdate; question:string;
  castResults?: unknown[];
};

export function assessTurn(t:ReplayTurn) {
  const victory=t.victory || contained(t.plan,t.memory);
  const adjudication=storyAdjudication({...t,victory,allowInspection:!t.privateTurn && !victory});
  const {mismatch,error}=adjudication.assess(t.text,t.update);
  const missing=adjudication.missing(t.text,t.update);
  return {mismatch,missing,error,accepted:!error && !missing.length && !!t.question};
}

export function commitTurn(t:ReplayTurn,accepted:boolean) {
  const {plan,party,view,round,update}=t;
  const resolved=t.victory || contained(plan,t.memory);
  const actors=actingNamesFor(round,party);
  const settledBefore=settledPuzzles(t.memory,t.progress);
  const prior=structuredClone(t.memory);
  const memory=accepted ? rememberScene(prior,view,t.text,update,[],plan,round.actions) : prior;
  applyRoundEffects(memory,{
    plan,progress:t.progress,view,party,actors,round,outcomes:accepted ? update.outcomes : undefined,
    settledBefore,sharedArea:!t.privateTurn,allowPreparation:!t.privateTurn,battleWon:resolved,
    phase:accepted ? "complete" : "interrupted",castResults:t.castResults,
  });
  if (accepted) {
    if (!t.privateTurn) memory.finale ??= achieved(plan,view,round,update.outcomes,undefined,resolved,actors,t.progress.revision,t.memory);
    linkEffects(plan,memory,round,update);
  }
  return memory;
}

export type ReplayCase={title:string;before:ReplayTurn;accepted:boolean;after:NarrativeMemory};

export function verifyReplay(c:ReplayCase) {
  const input=structuredClone(c.before);
  const verdict=assessTurn(input);
  assert.equal(verdict.accepted,c.accepted,`${c.title}: ${verdict.error ?? verdict.missing.join(", ")}`);
  const actual=commitTurn(input,verdict.accepted);
  // Undefined optional properties are not persisted in campaign saves.
  const saved=JSON.parse(JSON.stringify(actual));
  assert.deepEqual(saved,c.after);
  // Reject a schema change that silently drops a recorded field on load.
  const restored=CampaignPlaySchema.shape.narrative.parse(saved);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)),c.after);
}
