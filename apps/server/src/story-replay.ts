import assert from "node:assert/strict";
import { CampaignPlaySchema, type CampaignPlan, type CampaignProgress, type Character, type NarrativeMemory, type SkillCheckRound, type StoryStage } from "@dnd/shared";
import { saveBenefits } from "./story-benefits";
import { storyAdjudication } from "./story-adjudication";
import { achieved, branchEffects, linkEffects } from "./story-director";
import { rememberScene, type StoryUpdate, type viewpoint } from "./story-memory";
import { bindCustody } from "./story-operations";
import { recordPassage } from "./story-route";
import { settledPuzzles, trackActions } from "./story-state";

// Snapshot at the adjudication boundary: checks have already been rolled,
// but no proposed change from the narration has been applied.
export type ReplayTurn = {
  plan:CampaignPlan; progress:CampaignProgress; party:Character[]; memory:NarrativeMemory;
  view:ReturnType<typeof viewpoint>; round:SkillCheckRound; stages:(StoryStage|null)[];
  victory:boolean; privateTurn:boolean; text:string; update:StoryUpdate; question:string;
};

export function assessTurn(t:ReplayTurn) {
  const adjudication=storyAdjudication({...t,allowInspection:!t.privateTurn && !t.victory});
  const {mismatch,error}=adjudication.assess(t.text,t.update);
  const missing=adjudication.missing(t.text,t.update);
  return {mismatch,missing,error,accepted:!error && !missing.length && !!t.question};
}

export function commitTurn(t:ReplayTurn,accepted:boolean) {
  const {plan,party,view,round,update}=t;
  const actors=round.actions.map(a=>party.find(h=>h.playerId===a.playerId)?.name ?? "");
  let memory=t.memory;
  if (accepted) {
    memory=rememberScene(memory,view,t.text,update,[],plan,round.actions);
    if (view.areaId) saveBenefits(plan,memory,view.areaId,round,view.witnesses,update.outcomes ?? []);
    branchEffects(plan,memory,view,round,update.outcomes);
    if (!t.privateTurn) memory.finale ??= achieved(plan,view,round,update.outcomes,undefined,t.victory,actors,t.progress.revision);
  }
  const prior=memory.custody ?? [];
  trackActions(memory,view.location,round,accepted ? update.outcomes : undefined,undefined,false,false,view.witnesses,actors,
    t.privateTurn ? undefined : view.areaId,plan);
  if (accepted && !t.privateTurn && !t.victory && view.areaId)
    recordPassage(plan,memory,view.areaId,round,view.witnesses,settledPuzzles(t.memory,t.progress));
  bindCustody(memory,party,plan,view.areaId,memory.custody?.filter(c=>!prior.includes(c)));
  if (accepted) linkEffects(plan,memory,round,update);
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
