import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { saveBenefits } from "./story-benefits";
import { branchEffects } from "./story-director";
import type { StoryUpdate, viewpoint } from "./story-memory";
import { bindCustody, equipmentOffer, permissionFor } from "./story-operations";
import { command } from "./story-intent";
import { caughtItemQuote, movingRequest } from "./moving-items";
import { savePreparation } from "./story-readiness";
import { recordPassage } from "./story-route";
import { trackActions } from "./story-state";
import { finaleHere, settledPuzzles, storyProgression } from "./story-progression";

type RoundEffects = {
  plan: CampaignPlan | null;
  progress: CampaignProgress;
  view: ReturnType<typeof viewpoint>;
  party: Character[];
  actors: string[];
  round?: SkillCheckRound;
  outcomes: StoryUpdate["outcomes"];
  // Passage uses access at submission, preparation uses the resulting board.
  settledBefore: Set<number>;
  sharedArea: boolean;
  allowPreparation: boolean;
  battleWon: boolean;
  phase: "complete" | "interrupted" | "combat" | "check";
  awaiting?: string;
  mock?: boolean;
};

function saveCaughtItems(next:NarrativeMemory,turn:RoundEffects) {
  const {plan,round,view,actors,outcomes,party}=turn;
  if(!round || !outcomes || turn.phase!=="complete" || !turn.sharedArea || turn.mock || turn.battleWon ||
      plan?.length!=="one-off" || view.areaId!==plan.openingAreaId || next.finale ||
      next.branchResults?.length || next.custody?.length) return;
  const items=plan.areas.find(a=>a.id===view.areaId)?.movingItems;
  if(!items?.portable) return;
  for(const [i,a] of round.actions.entries()) {
    const actor=actors[i];
    const result=outcomes.find(o=>o.action===i);
    const entry=next.actions?.find(r=>r.actionId===a.actionId);
    if(!actor || !a.actionId || a.plannedCheck || !view.witnesses.includes(a.playerId) ||
        party.filter(h=>h.playerId===a.playerId).length!==1 ||
        result?.status!=="success" || entry?.status!=="success" || entry.conflict || entry.evidence!==result.quote ||
        !round.results.some(r=>r.playerId===a.playerId && r.challengeId===null && r.skill===items.check.skill &&
          r.success && entry.check===r.summary.slice(0,400))) continue;
    const request=movingRequest(items,view.location,a.text);
    if(request?.kind!=="catch" || result.quote!==caughtItemQuote(items,actor,request)) continue;
    next.custody=[...next.custody ?? [],{item:items.singular,mode:"possession",holder:command(actor),
      objectId:`prop:${a.actionId}`,witnesses:view.witnesses,quote:result.quote}];
  }
}

// Mutates only the working narrative. A partial round can retain completed
// actions and custody but cannot confer passage, benefits or branch effects.
export function applyRoundEffects(next: NarrativeMemory, turn: RoundEffects) {
  const {plan, progress, round, outcomes, view, actors, party, phase} = turn;
  if (round) {
    bindCustody(next, party);
    const prior = next.custody ?? [];
    trackActions(next, view.location, round, outcomes, turn.awaiting, phase === "combat", turn.mock,
      view.witnesses, actors, turn.sharedArea ? view.areaId : undefined, plan);
    if (phase==="complete" && plan?.length==="one-off" && turn.sharedArea && view.areaId && !turn.mock &&
        round.actions.length===1 && !round.results.length && !round.actions[0].plannedCheck) {
      const [action]=round.actions;
      const entry=next.actions?.find(a=>a.actionId===action.actionId);
      const result=outcomes?.find(o=>o.action===0);
      if (entry && result && entry.status===result.status && !entry.conflict && !entry.check && !entry.pendingCommand) {
        const offer=equipmentOffer(next,party,action.playerId,action.text,view.witnesses,plan,view.areaId);
        if (offer && result.status==="deferred" && result.quote===offer.quote) {
          const {item,holder,who,quote}=offer;
          const held:NonNullable<NarrativeMemory["custody"]>[number]=offer.prior ??
            {item,holder,owner:holder,mode:"possession",objectId:`gear:${item}`,quote,witnesses:view.witnesses};
          if (!offer.prior) next.custody=[held,...next.custody ?? []];
          held.permission={recipient:command(who),recipientId:offer.recipient.id,location:view.location,witnesses:view.witnesses,
            quote,loanActionId:entry.actionId};
        }
        if (result.status==="resolved" && /^decline /i.test(action.text)) {
          const held=permissionFor(next,actors[0],action.text.replace(/^decline /i,"Accept "),view.location,view.witnesses,party,action.playerId);
          const loan=held?.permission?.loanActionId && next.actions?.find(a=>a.actionId===held.permission!.loanActionId);
          if (held && loan && command(result.quote)===`${command(actors[0])} declines ${held.item} from ${held.holder}`) {
            loan.status="denied";
            delete held.permission;
            for (const scene of next.scenes) if (scene.location===view.location && scene.witnesses.length===view.witnesses.length &&
                view.witnesses.every(id=>scene.witnesses.includes(id)))
              scene.deferred=scene.deferred?.filter(line=>line!==loan.evidence);
            loan.evidence=result.quote;
          }
        }
      }
    }
    saveCaughtItems(next,turn);
    bindCustody(next, party, plan, view.areaId, next.custody?.filter(c => !prior.includes(c)));
  }
  if (!plan || phase !== "complete") return;
  if (round && view.areaId) {
    if (turn.sharedArea && !turn.battleWon)
      recordPassage(plan, next, view.areaId, round, view.witnesses, turn.settledBefore,actors);
    saveBenefits(plan, next, view.areaId, round, view.witnesses, outcomes ?? []);
    if (turn.allowPreparation && finaleHere(storyProgression(plan,next,settledPuzzles(next,progress),view.areaId,turn.battleWon),view.areaId))
      savePreparation(plan, next, view.areaId, view.witnesses, round, actors, outcomes);
  }
  branchEffects(plan, next, view, round, outcomes,undefined,actors);
}
