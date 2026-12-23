import type { CampaignPlan, CampaignProgress, Character, CombatState, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { saveBenefits } from "./story-benefits";
import { branchEffects } from "./story-director";
import type { StoryUpdate, viewpoint } from "./story-memory";
import { bindCustody, equipmentOffer, permissionFor } from "./story-operations";
import { command } from "./story-intent";
import { caughtItemQuote, movingRequest } from "./moving-items";
import { savePreparation } from "./story-readiness";
import { recordPassage } from "./story-route";
import { finishHealingRequest, trackActions } from "./story-state";
import { z } from "zod";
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
  castResults?: unknown[];
};

// Only public menu commands can initiate the group invitation. Never
// infer intent from a mention of combat in a longer player request.
export function confrontationCommand(plan:CampaignPlan|null|undefined,text:string) {
  return text===plan?.mainStory.climax?.requiredBattle?.warning?.confront ||
    /^Confront the opposition(?: at the (?:gate|shutter|bridge|door|passage))?$/.test(text);
}

// Initiative fulfills the request to confront the defenders. It says
// nothing about victory or anything else a hero wanted to accomplish.
export function confrontationActions(plan:CampaignPlan|null,view:RoundEffects["view"],
  round:SkillCheckRound,combat:Pick<CombatState,"storyClimax"|"storyEncounter"|"combatants">,party:Character[]) {
  const climax=plan?.mainStory.climax;
  const index=combat.storyClimax ? climax?.encounterIndex : combat.storyEncounter;
  if(index===undefined || !view.areaId || plan?.encounters[index]?.areaId!==view.areaId) return [];
  return round.actions.flatMap((a,action)=>a.actionId && confrontationCommand(combat.storyClimax ? plan : null,a.text) &&
    !a.plannedCheck && !a.operation &&
    view.witnesses.includes(a.playerId) && !round.results.some(r=>r.playerId===a.playerId) &&
    combat.combatants.some(c=>c.kind==="pc" && party.some(h=>h.id===c.id && h.playerId===a.playerId)) ? [action] : []);
}

export function healingRequest(party:Character[],action:SkillCheckRound["actions"][number],witnesses:string[]) {
  const match=/^(?:cast|use) (cure wounds|healing word|spare the dying) on ([\p{L} ’'-]+)[.!]?$/iu.exec(action.text.trim());
  if(!match || action.plannedCheck || action.operation || !witnesses.includes(action.playerId)) return;
  const casters=party.filter(h=>h.playerId===action.playerId);
  const targets=party.filter(h=>h.playerId && witnesses.includes(h.playerId) &&
    h.name.toLowerCase()===match[2].toLowerCase());
  if(casters.length!==1 || targets.length!==1) return;
  return {caster:casters[0],target:targets[0],spell:match[1].toLowerCase().replaceAll(" ","_")};
}

const healingCast=z.object({ok:z.literal(true),spell:z.string(),casterId:z.string(),targetId:z.string(),
  recovered:z.number().positive(),targetHp:z.number().positive()});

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
        if(turn.castResults?.length && entry.evidence===result.quote && entry.location===view.location &&
            entry.playerId===action.playerId && entry.intent===action.text) {
          const requested=healingRequest(party,action,view.witnesses);
          if(requested && turn.castResults.some(event=>{
            const cast=healingCast.safeParse(event).data;
            return cast && cast.spell===requested.spell && cast.targetId===requested.target.id &&
              cast.casterId===requested.caster.id;
          })) finishHealingRequest(next,entry,requested.target.name,view.witnesses);
        }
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
