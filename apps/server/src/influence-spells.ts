import { campaignProgress, InfluenceSpellSchema, isExplorationSpellActive, type CampaignPlay, type CampaignProgress,
  type ExplorationSpellEffect, type InfluenceActionSchema, type InfluenceSpell } from "@dnd/shared";
import { abilityCheck, savingThrow, SPELLS, type Rng } from "@dnd/rules-engine";
import type { z } from "zod";
import { resolveEnchantmentEvent, validEnchantmentState } from "./scene-enchantments";

export type InfluenceAction = z.infer<typeof InfluenceActionSchema>;
const influenceKeys = new Set<string>(InfluenceSpellSchema.options.map(({ shape }) => shape.spell.value));
const images = new Set(["silent_image", "major_image", "programmed_illusion", "project_image"]);
const nameKey = (name: string) => name.toLowerCase();

export function influenceError(spell: string, details?: InfluenceSpell) {
  if ((influenceKeys.has(spell) && !details) || (details && details.spell !== spell)) {
    return `Specify only the matching illusion or influence options for ${spell}.`;
  }
  if (details?.spell === "arcanists_magic_aura" && !details.falseAura && !details.mask) {
    return "Choose a false aura, a mask, or both.";
  }
  if (details && "targets" in details && new Set(details.targets.map(({ name }) => nameKey(name))).size !== details.targets.length) {
    return "List each creature once using a distinct scene name.";
  }
}

export function influenceTargets(details: InfluenceSpell | undefined, dc: number | undefined, rng?: Rng) {
  if (!details || !("targets" in details) || dc === undefined) return;
  return details.targets.map((target) => {
    const immune = ("immuneToCharm" in target && Boolean(target.immuneToCharm)) ||
      ("intelligence" in target && target.intelligence >= 4);
    const willing = "willing" in target && target.willing;
    const mode = "fighting" in target && target.fighting ? "advantage" : "normal";
    const save = immune || willing ? undefined : savingThrow({ dc, modifier: target.saveModifier, rng, mode });
    return { name: target.name, affected: !immune && !save?.success, immune, save };
  });
}

export function validInfluenceState(effect: ExplorationSpellEffect, now: number) {
  if (influenceError(effect.spell, effect.influence) || !validEnchantmentState(effect, now)) return false;
  const targets = effect.influence && "targets" in effect.influence ? effect.influence.targets : undefined;
  const affected = effect.affectedNames;
  if (Boolean(targets) !== Boolean(affected) || (affected && (!uniqueNames(affected) ||
    affected.some((name) => !targets?.some((target) => target.name === name))))) return false;
  if (effect.truthBoundNames && (effect.spell !== "zone_of_truth" || !uniqueNames(effect.truthBoundNames))) return false;
  if (effect.projectedSenses && effect.spell !== "project_image") return false;
  return effect.performanceUntilMinute === undefined || (effect.influence?.spell === "programmed_illusion" &&
    effect.performanceUntilMinute - now <= effect.influence.performanceMinutes &&
    Number.isSafeInteger(effect.performanceUntilMinute + 10));
}

function uniqueNames(names: string[]) {
  return new Set(names.map(nameKey)).size === names.length;
}

type MagicAura = Extract<InfluenceSpell, { spell: "arcanists_magic_aura" }>;

function sameAura(left: MagicAura, right: MagicAura) {
  return left.mask === right.mask && left.falseAura?.appearance === right.falseAura?.appearance &&
    Boolean(left.falseAura?.apparentOnHandling) === Boolean(right.falseAura?.apparentOnHandling);
}

export function renewMagicAura(current: CampaignProgress, casterId: string, target: string, minute: number, aura: MagicAura) {
  const matches = (entry: { casterId: string; target: string }) => entry.casterId === casterId && nameKey(entry.target) === nameKey(target);
  const priorPermanent = current.explorationSpells?.some((effect) => matches(effect) &&
    effect.expiresMinute === null && effect.influence?.spell === aura.spell && sameAura(effect.influence, aura));
  const day = Math.floor(minute / 1440);
  const renewals = (current.auraRenewals ?? []).filter(({ lastDay }) => lastDay >= day - 1);
  const prior = renewals.find(matches);
  const days = priorPermanent ? 30 : prior && sameAura(prior.aura, aura) ? prior.days + Number(prior.lastDay < day) : 1;
  return { days, priorPermanent, matches, renewals: [
    ...renewals.filter((entry) => !matches(entry)),
    ...(days < 30 ? [{ casterId, target, aura, lastDay: day, days }] : []),
  ] };
}

export function hasGlibness(play: CampaignPlay, casterId: string) {
  return Boolean(campaignProgress(play).explorationSpells?.some((effect) => effect.spell === "glibness" && effect.casterId === casterId));
}

function fail(error: string) { return { ok: false as const, error }; }

export function resolveInfluenceAction(current: CampaignProgress, action: InfluenceAction, casterId?: string, rng?: Rng) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const effects = current.explorationSpells ?? [];
  const effect = effects.find((entry) => entry.id === action.effectId && isExplorationSpellActive(entry, now));
  if (!effect || (effect.areaId !== null && effect.areaId !== current.currentAreaId)) {
    return fail("Choose an active spell in the current scene.");
  }
  const name = SPELLS[effect.spell].name;
  const unchanged = { ok: true as const, progress: current };
  const update = (log: string, replacement?: ExplorationSpellEffect, detail?: unknown) => ({
    ok: true as const, log, detail, progress: { ...current, revision: current.revision + 1,
      explorationSpells: effects.flatMap((entry) => entry.id !== effect.id ? [entry] : replacement ? [replacement] : []) },
  });
  switch (action.kind) {
    case "enchantment-event": {
      const event = resolveEnchantmentEvent(effect, action.event, now, casterId, rng);
      return event.ok ? update(event.log, event.replacement, event.detail) : event;
    }
    case "trigger-programmed-illusion": {
      if (effect.influence?.spell !== "programmed_illusion" || !action.triggerConfirmed) return fail("Confirm the programmed illusion's trigger.");
      if (effect.performanceUntilMinute !== undefined && now < effect.performanceUntilMinute + 10) {
        return fail("This illusion is still performing or dormant.");
      }
      const until = now + effect.influence.performanceMinutes;
      if (!Number.isSafeInteger(until + 10)) return fail("Campaign time limit reached.");
      return update(`**Programmed Illusion.** The image performs at ${effect.target}.`, { ...effect, performanceUntilMinute: until },
        { performance: effect.influence.image, until });
    }
    case "inspect-illusion": {
      if ((!images.has(effect.spell) && !["seeming", "disguise_self", "hallucinatory_terrain"].includes(effect.spell)) ||
        !effect.checkDc || (effect.spell === "programmed_illusion" && (effect.performanceUntilMinute ?? 0) <= now)) {
        return fail("Choose a perceptible illusion or disguise.");
      }
      const check = abilityCheck({ dc: effect.checkDc, modifier: action.investigationModifier, rng });
      return { ...unchanged, log: `${name} was examined.`, detail: { observer: action.observer, check } };
    }
    case "truth-save": {
      if (effect.spell !== "zone_of_truth" || !effect.checkDc) return fail("Choose an active Zone of Truth.");
      const bound = effect.truthBoundNames ?? [];
      if (bound.some((entry) => nameKey(entry) === nameKey(action.creature))) {
        return { ...unchanged, log: "Zone of Truth resolved.", detail: { bound: true } };
      }
      const save = savingThrow({ dc: effect.checkDc, modifier: action.charismaSaveModifier, rng });
      const detail = { save, bound: !save.success };
      if (save.success) return { ...unchanged, log: "Zone of Truth resolved.", detail };
      if (bound.length >= 100) return fail("This zone has reached its tracked creature limit.");
      return update("Zone of Truth resolved.", { ...effect, truthBoundNames: [...bound, action.creature] }, detail);
    }
    case "end-suggestion": {
      if (effect.spell !== "suggestion" && effect.spell !== "mass_suggestion") return fail("Choose an active suggestion.");
      const affectedNames = effect.affectedNames?.filter((entry) => nameKey(entry) !== nameKey(action.creature));
      if (!affectedNames || affectedNames.length === effect.affectedNames?.length) return fail("Choose an affected creature.");
      return update(`**${name}.** One creature is no longer affected.`, affectedNames.length ? { ...effect, affectedNames } : undefined);
    }
    case "move-image":
      if (casterId !== effect.casterId || !images.has(effect.spell) || effect.spell === "programmed_illusion") {
        return fail("Only the caster can move their active image.");
      }
      return update(`**${name}.** The location changes.`, { ...effect, target: action.destination });
    case "projected-senses":
      if (effect.spell !== "project_image" || casterId !== effect.casterId) return fail("Choose the caster's active projection.");
      return update(`**Project Image.** The caster uses ${action.useProjection ? "the copy's" : "their own"} senses.`,
        { ...effect, projectedSenses: action.useProjection ? true : undefined });
    case "damage-projection":
      if (effect.spell !== "project_image") return fail("Choose an active projection that took damage.");
      return update("**Project Image.** The damaged copy disappears.");
  }
}
