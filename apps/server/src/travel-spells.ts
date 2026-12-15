import {
  campaignProgress, isExplorationSpellActive, TravelSpellSchema, type CampaignPlay, type CampaignProgress, type CampaignProgressCommand,
  type Character, type ExplorationSpellCast, type ExplorationSpellEffect, type TravelSpell,
} from "@dnd/shared";
import { lifeAtZero, resolveTeleport, samePartyScene, type Rng, type Spell } from "@dnd/rules-engine";

const travelSpells = new Set<string>(TravelSpellSchema.options.map((option) => option.shape.spell.value));
const companionLimit = { teleport: 8, plane_shift: 8, word_of_recall: 5, wind_walk: 10, teleportation_circle: 20, transport_via_plants: 20 };

export function travelError(spell: Spell, travel: TravelSpell | undefined) {
  if (travelSpells.has(spell.key) && travel?.spell !== spell.key) return `Specify the travel options for ${spell.name}.`;
  if (!travel) return;
  if (travel.spell !== spell.key) return `Those travel options do not belong to ${spell.name}.`;
  if ("companionIds" in travel && travel.companionIds && travel.companionIds.length > companionLimit[travel.spell]) {
    return `${spell.name} allows up to ${companionLimit[travel.spell]} companions.`;
  }
  if (travel.spell === "teleport" && travel.object && travel.companionIds?.length) return "Choose either an object or travelers for Teleport.";
  if (travel.spell === "word_of_recall" && travel.mode === "designate" && travel.companionIds?.length) {
    return "Sanctuary designation does not transport companions.";
  }
  const ids = travelHeroIds(travel);
  if (new Set(ids).size !== ids.length) return "List each chosen creature once.";
}

export function travelHeroIds(travel: TravelSpell | undefined): string[] {
  if (!travel) return [];
  if ("recipientIds" in travel) return travel.recipientIds;
  return "companionIds" in travel ? travel.companionIds ?? [] : [];
}

type Journey = { destination: string; travels: string[]; object?: string; teleport?: ReturnType<typeof resolveTeleport> };

export function resolveTravelSpell(play: CampaignPlay, caster: Character, spell: Spell, cast: ExplorationSpellCast,
  party: Character[], rng?: Rng,
): { ok: false; error: string } | { ok: true; travelResult?: Journey; summary?: string; arrivalId?: string;
  recallSanctuaries?: CampaignProgress["recallSanctuaries"] } {
  const { travel } = cast;
  const error = travelError(spell, travel);
  if (error) return { ok: false as const, error };
  if (!travel || travel.spell === "rope_trick") return { ok: true as const };
  const ids = travelHeroIds(travel);
  if (ids.some((id) => {
    const hero = party.find((candidate) => candidate.id === id);
    return !hero || hero.campaignId !== caster.campaignId || lifeAtZero(hero)?.status === "dead" ||
      !samePartyScene(caster, hero, play.session.partyScenes) || (hero.id === caster.id && travel.spell !== "pass_without_trace");
  })) return { ok: false as const, error: "Choose eligible heroes in the caster's current scene. Companion lists exclude the caster." };
  if (travel.spell === "pass_without_trace" || travel.spell === "wind_walk") return { ok: true as const };

  const progress = campaignProgress(play);
  let destinationAreaId = "destinationAreaId" in travel ? travel.destinationAreaId : undefined;
  let destination = cast.target;
  let recallSanctuaries: CampaignProgress["recallSanctuaries"];
  if (travel.spell === "word_of_recall") {
    if (travel.mode === "designate") {
      recallSanctuaries = [...(progress.recallSanctuaries ?? []).filter(({ casterId }) => casterId !== caster.id),
        { casterId: caster.id, target: cast.target, areaId: progress.currentAreaId }];
      return { ok: true as const, recallSanctuaries, summary: `${cast.target} is now ${caster.name}'s sanctuary.` };
    }
    const sanctuary = progress.recallSanctuaries?.find(({ casterId }) => casterId === caster.id);
    if (!sanctuary) return { ok: true as const, summary: `${caster.name} has no designated sanctuary. The spell has no effect.` };
    destinationAreaId = sanctuary.areaId ?? undefined;
    destination = sanctuary.target;
  }
  const area = destinationAreaId ? play.plan?.areas.find(({ id }) => id === destinationAreaId) : undefined;
  if (destinationAreaId && !area) return { ok: false as const, error: "Choose a destination in this campaign's area list." };

  const object = travel.spell === "teleport" ? travel.object : undefined;
  const travels = object ? [] : [...(("stayBehind" in travel && travel.stayBehind) ? [] : [caster.id]), ...ids];
  const teleport = travel.spell === "teleport" ? resolveTeleport(travel.familiarity, rng) : undefined;
  const onTarget = !teleport || teleport.outcome === "on target";
  const partyMembers = party.filter((hero) => (hero.playerId !== null || hero.id === caster.id) && lifeAtZero(hero)?.status !== "dead");
  const sharedArrival = Boolean(area && onTarget && travels.length && partyMembers.every(({ id }) => travels.includes(id)));
  const summary = teleport?.outcome === "off target" ? `Arrival is ${teleport.percent}% of the intended travel distance ${teleport.direction} of ${destination}.`
    : teleport?.outcome === "similar area" ? `The spell reaches a place similar to ${destination}.`
      : teleport?.outcome === "unresolved" ? "The DM must resolve the final destination."
        : object ? `${object.name} arrives at ${destination}.` : travels.length ? `The travelers reach ${destination}.` : `A portal opens to ${destination}. No heroes cross.`;
  return { ok: true as const, travelResult: { destination, travels, ...(object && { object: object.name }), teleport },
    summary, arrivalId: sharedArrival ? area?.id : undefined };
}

export type TravelEffectCommand = Extract<CampaignProgressCommand, { kind: "tree-stride-step" | "wind-walk-form" }>;

export function activateTravelEffect(current: CampaignProgress, command: TravelEffectCommand) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const effect = current.explorationSpells?.find((entry) => entry.id === command.effectId && isExplorationSpellActive(entry, now));
  if (!effect) return { ok: false as const, error: "Choose an active travel spell in the journal." };
  let replacement: ExplorationSpellEffect;
  let activityMinutes = current.activityMinutes;
  let log: string;

  if (command.kind === "tree-stride-step") {
    const uses = effect.treeStrideUses ?? 0;
    if (effect.spell !== "tree_stride" || !command.treesConfirmed || uses >= 10 ||
      command.fromTree.toLowerCase() === command.toTree.toLowerCase()) {
      return { ok: false as const, error: "Choose two eligible trees for a remaining Tree Stride crossing." };
    }
    log = `**Tree Stride.** The caster crosses ${command.distanceFeet} ft from ${command.fromTree} to ${command.toTree}.`;
    replacement = { ...effect, treeStrideUses: uses + 1 };
  } else {
    if (effect.travel?.spell !== "wind_walk" || !command.willingConfirmed || new Set(command.heroIds).size !== command.heroIds.length) {
      return { ok: false as const, error: "Choose willing recipients of the same Wind Walk." };
    }
    const normal = new Set(effect.normalFormIds ?? []);
    const affected = new Set([effect.casterId, ...(effect.travel.companionIds ?? [])]);
    if (!command.heroIds.every((id) => affected.has(id) && normal.has(id) !== (command.form === "normal"))) {
      return { ok: false as const, error: "Choose affected heroes who can switch to the requested form." };
    }
    if (effect.expiresMinute !== null && now + 1 > effect.expiresMinute) {
      return { ok: false as const, error: "Wind Walk will expire before the transformation finishes." };
    }
    activityMinutes = (activityMinutes ?? 0) + 1;
    if (!Number.isSafeInteger(now + 1)) return { ok: false as const, error: "Campaign time limit reached." };
    for (const id of command.heroIds) {
      if (command.form === "normal") normal.add(id);
      else normal.delete(id);
    }
    log = `**Wind Walk.** ${command.heroIds.length === 1 ? "One recipient shifts" : `${command.heroIds.length} recipients shift`} to ${command.form} form over one minute.`;
    replacement = { ...effect, normalFormIds: [...normal] };
  }
  return { ok: true as const, log, progress: { ...current, revision: current.revision + 1, activityMinutes,
    explorationSpells: current.explorationSpells?.map((entry) => entry.id === effect.id ? replacement : entry)
      .filter((entry) => isExplorationSpellActive(entry, current.elapsedMinutes + (activityMinutes ?? 0))) } };
}

export function passWithoutTraceBonus(play: CampaignPlay, hero: Character, party: Character[]) {
  return (campaignProgress(play).explorationSpells ?? []).some((effect) => {
    if (effect.travel?.spell !== "pass_without_trace" || !effect.travel.recipientIds.includes(hero.id)) return false;
    const caster = party.find(({ id }) => id === effect.casterId);
    return caster && caster.hp > 0 && samePartyScene(caster, hero, play.session.partyScenes);
  }) ? 10 : 0;
}

export function isWindWalkCloud(play: CampaignPlay, heroId: string): boolean {
  const effect = campaignProgress(play).explorationSpells?.filter((entry) =>
    entry.travel?.spell === "wind_walk" && (entry.casterId === heroId || entry.travel.companionIds?.includes(heroId))).at(-1);
  return Boolean(effect && !effect.normalFormIds?.includes(heroId));
}
