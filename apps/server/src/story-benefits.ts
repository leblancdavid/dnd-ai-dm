import type { CampaignPlan, Character, NarrativeMemory, SkillCheckRound } from "@dnd/shared";
import { lifeAtZero } from "@dnd/rules-engine";
import { carefulRecordSearch, command, interpret, matchesAction } from "./story-intent";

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

// Some older plans describe the check in prose and omit commands. Only
// identify the careful method when both outcomes leave the record readable.
export function recordDrawerChallenge(plan:CampaignPlan,area:string,text:string) {
  if (!carefulRecordSearch(text)) return;
  const matches = plan.mainStory.milestones.flatMap(m => m.skillChallenges?.filter(c =>
    !c.commands?.length && challengeArea(plan,m.areaId,c) === area && /\bdrawer\b/i.test(c.trigger) &&
    /\b(?:gently|carefully)\b/i.test(c.trigger) && /\brecord\b/i.test(c.success) &&
    /\brecord remains readable\b/i.test(c.setback)) ?? []);
  if (matches.length === 1) return matches[0];
}

/** Bind at roll time. A successful roll of the same skill is not authority
 * to grant an unrelated discovery, even on the same object. */
export function challengeId(plan:CampaignPlan, area:string, text:string, check:Challenge["check"]) {
  const drawer = recordDrawerChallenge(plan,area,text);
  const choices = plan.mainStory.milestones.flatMap((m,i) => m.skillChallenges?.flatMap((c,j) => {
    if (challengeArea(plan,m.areaId,c) !== area || c.check.skill !== check.skill || c.check.dc !== check.dc) return [];
    const exact = text.trim() === c.trigger.trim();
    if (!exact && c !== drawer && (interpret(text).clarify || !matchesAction(text,c.commands ?? [c.check.reason]))) return [];
    return [`check:${i}:${j}`];
  }) ?? []);
  return choices.length === 1 ? choices[0] : null;
}

export function preparedBenefits(plan:CampaignPlan, area:string, actions:SkillCheckRound["actions"], rolls:SkillCheckRound["results"]) {
  return rolls.flatMap(roll => {
    const action = actions.find(a => a.playerId === roll.playerId);
    if (!action || roll.success === undefined) return [];
    const id = roll.challengeId === undefined && action.plannedCheck
      ? challengeId(plan,area,action.text,action.plannedCheck) : roll.challengeId;
    if (!id) return [];
    const [,i,j] = id.split(":");
    const c = plan.mainStory.milestones[Number(i)]?.skillChallenges?.[Number(j)];
    if (!c || roll.skill !== c.check.skill || id !== challengeId(plan,area,action.text,c.check)) return [];
    return [{id,playerId:roll.playerId, consequence:roll.success ? c.success : c.setback,
      areaId:c.coverAt ?? area, cover:!!c.coverAt && roll.success, success:roll.success}];
  });
}

export function saveBenefits(plan:CampaignPlan, memory:NarrativeMemory, area:string, round:SkillCheckRound, witnesses:string[]) {
  for (const benefit of preparedBenefits(plan,area,round.actions,round.results)) {
    if (!benefit.success || !witnesses.includes(benefit.playerId) || memory.benefits?.some(b => b.id === benefit.id)) continue;
    const {id,areaId,consequence,cover} = benefit;
    (memory.benefits ??= []).push({id,areaId,consequence,cover,spent:false,witnesses});
  }
}

export function availableCover(memory:NarrativeMemory | undefined, area:string | null | undefined, witnesses:string[]) {
  return memory?.benefits?.find(b => b.areaId === area && b.cover && !b.spent && witnesses.length &&
    witnesses.every(id => b.witnesses.includes(id)));
}

export function heroStatus(hero:Character) {
  return hero.hp > 0 ? hero.supplies?.contactMadness ? "incapacitated" : "standing" : lifeAtZero(hero)?.status ?? "unconscious";
}
