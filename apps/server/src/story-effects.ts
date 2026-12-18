import type { CampaignPlan, CampaignProgress, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { saveBenefits } from "./story-benefits";
import { branchEffects } from "./story-director";
import type { StoryUpdate, viewpoint } from "./story-memory";
import { bindCustody } from "./story-operations";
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
