import { CAMPAIGN_DIFFICULTIES, DEFAULT_CAMPAIGN_DIFFICULTY, type CampaignDifficulty } from "@dnd/shared";

export function heroDifficultyClass(baseDc: number, difficulty = DEFAULT_CAMPAIGN_DIFFICULTY): number {
  return Math.max(1, Math.min(30, baseDc + CAMPAIGN_DIFFICULTIES[difficulty].heroDcModifier));
}

export function monsterAttackDamage(rolledDamage: number, difficulty: CampaignDifficulty = DEFAULT_CAMPAIGN_DIFFICULTY): number {
  if (rolledDamage <= 0) return 0;
  const percent = CAMPAIGN_DIFFICULTIES[difficulty].monsterDamagePercent;
  return Math.max(1, Math.round(rolledDamage * percent / 100));
}
