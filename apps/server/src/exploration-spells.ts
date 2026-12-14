import { campaignProgress, type CampaignPlay, type CampaignProgress, type Character, type ExplorationSpellCast, type ExplorationSpellEffect } from "@dnd/shared";
import { canCastAsRitual, characterSpells, hasHalflingLuck, maxSpellLevelFor, protectionAuraFor, resolvePrayerOfHealing, samePartyScene, savingThrow, savingThrowModifier, spendSpellSlot, SPELLS, type Rng, type Spell } from "@dnd/rules-engine";
import { newId } from "./db";

export function explorationTargetError(spell: Spell, input: Pick<ExplorationSpellCast, "recipients" | "messenger">) {
  if (Boolean(input.messenger) !== (spell.key === "animal_messenger")) {
    return spell.key === "animal_messenger"
      ? "Specify a destination, recipient description, and message of up to 25 words."
      : "Only Animal Messenger accepts delivery instructions.";
  }
  const limit = spell.ritual?.recipientLimit;
  const { recipients } = input;
  if (!limit) return recipients && "This spell does not accept a recipient list.";
  if (!recipients?.length || recipients.length > limit ||
    new Set(recipients.map((name) => name.trim().toLowerCase())).size !== recipients.length) {
    return `Choose up to ${limit} distinct, willing recipients for ${spell.name}.`;
  }
}

export function explorationDurationMinutes(spell: Spell, slotLevel = spell.level): number {
  return (spell.ritual?.durationMinutes ?? 0) + (spell.ritual?.extraMinutesPerSlot ?? 0) * (slotLevel - spell.level);
}

export function resolveExplorationCast(play: CampaignPlay, caster: Character, spell: Spell, cast: ExplorationSpellCast, requestedSlot?: number) {
  const ritual = spell.ritual;
  if (!ritual || caster.hp <= 0 || !characterSpells(caster).some(({ key }) => key === spell.key)) {
    return { ok: false as const, error: "Choose an exploration spell known by a conscious caster." };
  }
  if (cast.ritual && (!canCastAsRitual(caster, spell) || requestedSlot !== undefined)) {
    return { ok: false as const, error: "Ritual casting requires a class with Ritual Casting, and does not use a spell slot." };
  }
  if (ritual.component && !cast.componentAvailable) {
    return { ok: false as const, error: `${spell.name} requires ${ritual.component}. Confirm the component before casting.` };
  }
  if (Boolean(cast.alarm) !== (spell.key === "alarm")) {
    return { ok: false as const, error: "Specify an alarm mode only when casting Alarm." };
  }
  if (cast.loadPounds !== undefined && spell.key !== "floating_disk") {
    return { ok: false as const, error: "Only Floating Disk accepts a cargo weight." };
  }
  const targetError = explorationTargetError(spell, cast);
  if (targetError) return { ok: false as const, error: targetError };

  let character = caster;
  let slotLevel: number | undefined;
  if (!cast.ritual) {
    const level = requestedSlot ?? (caster.className === "warlock" ? maxSpellLevelFor("warlock", caster.level) : spell.level);
    if (level < spell.level) return { ok: false as const, error: `Choose a slot of level ${spell.level} or higher.` };
    const spent = spendSpellSlot(caster, level);
    if (!spent.ok) return spent;
    character = spent.character;
    slotLevel = level;
  }

  const current = campaignProgress(play);
  const castingMinutes = ritual.castingMinutes + (cast.ritual ? 10 : 0);
  const activityMinutes = (current.activityMinutes ?? 0) + castingMinutes;
  const completedMinute = current.elapsedMinutes + activityMinutes;
  const durationMinutes = explorationDurationMinutes(spell, slotLevel);
  const expiresMinute = completedMinute + durationMinutes;
  if (!Number.isSafeInteger(expiresMinute)) return { ok: false as const, error: "Campaign time limit reached." };
  const replacesConcentration = Boolean(castingMinutes || ritual.concentration);
  const active = (current.explorationSpells ?? []).filter((effect) => effect.expiresMinute > completedMinute &&
    !(replacesConcentration && effect.casterId === caster.id && effect.concentration));
  const effect: ExplorationSpellEffect | undefined = durationMinutes ? {
    id: newId(), casterId: caster.id, spell: ritual.spell, target: cast.target,
    areaId: ritual.anchored ? current.currentAreaId : null,
    concentration: ritual.concentration, expiresMinute, alarm: cast.alarm, loadPounds: cast.loadPounds,
    recipients: cast.recipients, messenger: cast.messenger,
    slotLevel: ritual.extraMinutesPerSlot && slotLevel !== undefined && slotLevel > spell.level ? slotLevel : undefined,
  } : undefined;
  if (effect && active.length >= 100) return { ok: false as const, error: "The journal has reached its active spell limit." };
  const progress = { ...current, revision: current.revision + 1, activityMinutes,
    explorationSpells: effect ? [...active, effect] : active };
  return { ok: true as const, character, progress, castingMinutes, completedMinute, slotLevel, effect };
}

export function resolveExplorationConcentration(progress: CampaignProgress, caster: Character, damage: number, rng?: Rng) {
  const active = progress.explorationSpells;
  const effect = active?.find(({ concentration, casterId }) => concentration && casterId === caster.id);
  if (!active || !effect || damage <= 0) return;
  const save = caster.hp > 0 ? savingThrow({
    modifier: savingThrowModifier(caster, "con") + (protectionAuraFor(caster)?.bonus ?? 0),
    dc: Math.max(10, Math.floor(damage / 2)), rng, lucky: hasHalflingLuck(caster.lineage),
  }) : null;
  const ended = !save?.success;
  const name = SPELLS[effect.spell].name;
  const summary = save
    ? `${caster.name} rolls CON ${save.total} vs DC ${save.dc} and ${ended ? "loses" : "keeps"} concentration on ${name}.`
    : `${caster.name} loses concentration on ${name}.`;
  return {
    result: { spell: effect.spell, save, ended, summary },
    progress: ended ? { ...progress, explorationSpells: active.filter(({ id }) => id !== effect.id) } : progress,
  };
}

export function resolveExplorationPrayer(play: CampaignPlay, caster: Character, recipients: Character[], slotLevel: number, rng?: Rng) {
  if (caster.hp <= 0 || !characterSpells(caster).some(({ key }) => key === "prayer_of_healing")) {
    return { ok: false as const, error: "A conscious cleric must prepare Prayer of Healing." };
  }
  if (slotLevel < 2 || recipients.some((hero) => !samePartyScene(caster, hero, play.session.partyScenes))) {
    return { ok: false as const, error: "Use a slot of level 2 or higher and choose heroes in your current scene." };
  }
  const spent = spendSpellSlot(caster, slotLevel);
  if (!spent.ok) return spent;
  const healed = resolvePrayerOfHealing(spent.character, recipients.map((hero) => hero.id === caster.id ? spent.character : hero), slotLevel, rng);
  if (!healed.ok) return healed;
  const progress = campaignProgress(play);
  const activityMinutes = (progress.activityMinutes ?? 0) + 10;
  const now = progress.elapsedMinutes + activityMinutes;
  if (!Number.isSafeInteger(now)) return { ok: false as const, error: "Campaign time limit reached." };
  return { ...healed, progress: { ...progress, revision: progress.revision + 1, activityMinutes,
    explorationSpells: progress.explorationSpells?.filter((effect) => effect.expiresMinute > now &&
      !(effect.concentration && effect.casterId === caster.id)) } };
}
