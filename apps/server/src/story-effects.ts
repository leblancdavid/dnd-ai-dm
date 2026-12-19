import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { saveBenefits } from "./story-benefits";
import { branchEffects } from "./story-director";
import type { StoryUpdate, viewpoint } from "./story-memory";
import { bindCustody, equipmentOffer, permissionFor } from "./story-operations";
import { command } from "./story-intent";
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
  branchEffects(plan, next, view, round, outcomes);
}
