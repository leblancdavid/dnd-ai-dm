import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { lifeAtZero } from "@dnd/rules-engine";
import { command, words } from "./story-intent";

type Challenge = NonNullable<CampaignPlan["mainStory"]["milestones"][number]["skillChallenges"]>[number];

// Older plans filed every check under an act. Resolve a single explicit location
// before falling back to the milestone, never search every room by skill.
export function challengeArea(plan:CampaignPlan, fallback:string, challenge:Challenge) {
  if (challenge.areaId) return challenge.areaId;
  const trigger = ` ${command(challenge.trigger)} `;
  const matches = plan.areas.filter(a => trigger.includes(` ${command(a.name)} `) ||
    trigger.includes(` at ${command(a.id)} `) || trigger.includes(` in ${command(a.id)} `));
  return matches.length > 1 ? undefined : matches[0]?.id ?? fallback;
}

export function preparedBenefits(plan:CampaignPlan, area:string, actions:SkillCheckRound["actions"], rolls:SkillCheckRound["results"]) {
  return rolls.flatMap(roll => {
    const action = actions.find(a => a.playerId === roll.playerId);
    if (!action || roll.success === undefined) return [];
    const terms = new Set(words(action.text).filter(w => w.length > 3 && !/^(this|that|with|from|what|look|find|help|check|inspect|examine|open|gently|about|into|without)$/.test(w)));
    const choices = plan.mainStory.milestones.flatMap((m,i) => m.skillChallenges?.flatMap((c,j) =>
      c.check.skill === roll.skill && challengeArea(plan,m.areaId,c) === area &&
      (action.plannedCheck?.reason === c.check.reason || words(c.check.reason).some(w => terms.has(w)) &&
        words(c.trigger).some(w => terms.has(w))) ? [{c,id:`check:${i}:${j}`}] : []) ?? []);
    if (choices.length !== 1) return [];
    const {c,id} = choices[0];
    return [{id,playerId:roll.playerId, consequence:roll.success ? c.success : c.setback,
      areaId:c.coverAt ?? area, cover:!!c.coverAt && roll.success}];
  });
}

export function saveBenefits(plan:CampaignPlan, memory:NarrativeMemory, area:string, round:SkillCheckRound, witnesses:string[]) {
  for (const benefit of preparedBenefits(plan,area,round.actions,round.results)) {
    if (memory.benefits?.some(b => b.id === benefit.id) ||
        !round.results.some(r => r.playerId === benefit.playerId && r.success)) continue;
    const {id,areaId,consequence,cover} = benefit;
    (memory.benefits ??= []).push({id,areaId,consequence,cover,spent:false,witnesses});
  }
}

export function availableCover(memory:NarrativeMemory | undefined, area:string | null | undefined, witnesses:string[]) {
  return memory?.benefits?.find(b => b.areaId === area && b.cover && !b.spent && witnesses.length &&
    witnesses.every(id => b.witnesses.includes(id)));
}

export function heroStatus(hero:Character) {
  return hero.hp > 0 ? "standing" : lifeAtZero(hero)?.status ?? "unconscious";
}
