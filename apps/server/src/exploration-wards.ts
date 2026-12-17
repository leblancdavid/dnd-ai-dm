import { campaignProgress, type CampaignPlay, type CombatState } from "@dnd/shared";

export function syncExplorationWards(play: CampaignPlay, combat: CombatState): CampaignPlay {
  const progress = campaignProgress(play);
  const effects = progress.explorationSpells;
  if (!effects?.some(effect => effect.spell === "false_life" || effect.spell === "mage_armor")) return play;
  const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const updated = effects.flatMap(effect => {
    if (effect.spell !== "false_life" && effect.spell !== "mage_armor") return [effect];
    const heroId = effect.spell === "false_life" ? effect.casterId : effect.wardTargetId;
    const actor = combat.combatants.find(actor => actor.id === heroId && actor.kind === "pc");
    if (!actor) return [effect];
    const pool = effect.spell === "false_life" && actor.temporaryHp?.journalWardId === effect.id ? actor.temporaryHp : undefined;
    const expiresRound = effect.spell === "false_life" ? pool?.expiresRound :
      actor.timedEffects?.find(ward => ward.spell === "mage_armor")?.expiresRound;
    if (expiresRound === undefined || expiresRound <= combat.round || effect.expiresMinute === null) return [];
    const falseLifeHp = pool?.amount;
    if (combat.active) return [falseLifeHp === effect.falseLifeHp ? effect : { ...effect, falseLifeHp }];
    const rounds = Math.min((effect.expiresMinute - now) * 10 - (effect.wardElapsedRounds ?? 0), expiresRound - combat.round);
    if (rounds <= 0) return [];
    const minutes = Math.ceil(rounds / 10);
    const expiresMinute = now + minutes;
    const wardElapsedRounds = minutes * 10 - rounds || undefined;
    return [expiresMinute === effect.expiresMinute && wardElapsedRounds === effect.wardElapsedRounds && falseLifeHp === effect.falseLifeHp
      ? effect : { ...effect, expiresMinute, wardElapsedRounds, falseLifeHp }];
  });
  return updated.length === effects.length && updated.every((effect, index) => effect === effects[index]) ? play :
    { ...play, progress: { ...progress, revision: progress.revision + 1, explorationSpells: updated } };
}
