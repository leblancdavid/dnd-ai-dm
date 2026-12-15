import type { Ability, Combatant, CombatState, SpellArea } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import {
  applySpellCondition, auraOfProtectionBonus, automaticallyFailsCombatSave, combatSavingThrow, combatSaveMode,
  combatTurn, damageForSavingThrow, damageSaveMode, isCombatTarget, resolveCombatDamage, spellAreaZoneIds,
  spendCombatAction, useLegendaryResistance,
} from "./combat";
import { abilityModifier, defaultRng, rollDice, type Rng, type Roll } from "./dice";
import { clearPathsFrom, directionalAreaZoneIds, spellAreaAt, windWallBetween, zoneDistance } from "./encounter-layout";
import { hasHalflingLuck } from "./lineages";
import { hasFreedomOfMovement, hasPoisonImmunity, reconcileSpellConditions } from "./spell-conditions";
import { SPELLS, spellDamageRoll } from "./spells";
import { revertWildShape } from "./wild-shape";

type Trigger = "cast" | "entry" | "start" | "end";
const triggers: Partial<Record<SpellArea["spell"], readonly Trigger[]>> = {
  moonbeam: ["entry", "start"],
  spirit_guardians: ["entry", "start"],
  cloudkill: ["entry", "start"],
  insect_plague: ["cast", "entry", "end"],
  incendiary_cloud: ["cast", "entry", "end"],
  stinking_cloud: ["start"],
  web: ["entry", "start"],
  black_tentacles: ["entry", "start"],
  sleet_storm: ["cast", "entry", "start"],
  wall_of_fire: ["cast", "entry", "end"],
  blade_barrier: ["entry", "start"],
  wall_of_thorns: ["cast", "entry", "end"],
  wind_wall: ["cast"],
  guardian_of_faith: ["entry"],
  flaming_sphere: ["cast", "end"],
  gust_of_wind: ["start"],
};

const gasHazards = new Set<SpellArea["spell"]>(["cloudkill", "incendiary_cloud", "stinking_cloud"]);

export type HeroAreaSave = (target: Combatant, ability: Ability) => number;
export type AreaEvent = {
  spell: SpellArea["spell"] | "phantasmal_killer" | "blink";
  targetId: string;
  name: string;
  summary: string;
  save?: ReturnType<typeof combatSavingThrow> | null;
  damageRoll?: Roll;
  damage?: number;
};

export function spellAreaNeedsDc(spell: SpellArea["spell"]): boolean {
  return spell === "grease" || Object.hasOwn(triggers, spell);
}

export function areaContains(area: SpellArea, target: Combatant): boolean {
  return Boolean(target.zoneId && area.zoneIds.includes(target.zoneId) &&
    (area.spell !== "spirit_guardians" || (target.id !== area.sourceId && !area.exemptIds?.includes(target.id))));
}

function saveAgainstArea(state: CombatState, target: Combatant, ability: Ability, dc: number, rng: Rng,
  heroSave?: HeroAreaSave, mode = combatSaveMode(target, ability, "spell")) {
  const stats = monsterStats(target);
  const base = ability === "dex" || ability === "con" || ability === "wis" ? target.battlefieldSaves?.[ability] : undefined;
  const modifier = target.kind === "pc" ? heroSave?.(target, ability) ?? base ?? 0
    : stats?.saves?.[ability] ?? abilityModifier((ability === "str" ? stats?.strength : ability === "dex" ? stats?.dex : undefined) ?? 10);
  const save = automaticallyFailsCombatSave(target, ability) ? null : combatSavingThrow(state, target, {
    ability, modifier: modifier + auraOfProtectionBonus(state, target), dc, mode, rng, lucky: hasHalflingLuck(target.lineage),
  });
  return useLegendaryResistance(target, save);
}

function resolveSleet(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, rng: Rng, heroSave?: HeroAreaSave):
  { updated: Combatant; retching: false; event: AreaEvent } | null {
  if (!area.dc) return null;
  let updated = target;
  const summary: string[] = [];
  let save: AreaEvent["save"];
  if (trigger !== "cast" && !target.conditions.includes("prone") && !monsterStats(target)?.conditionImmunities?.includes("prone")) {
    const footing = saveAgainstArea(state, updated, "dex", area.dc, rng, heroSave);
    save = footing.save;
    updated = footing.success ? footing.target : { ...footing.target, conditions: [...footing.target.conditions, "prone"] };
    summary.push(footing.success ? "keeps their footing" : "falls prone");
  }
  if (updated.concentration) {
    const focus = saveAgainstArea(state, updated, "con", area.dc, rng, heroSave);
    save ??= focus.save;
    updated = focus.success ? focus.target : { ...focus.target, concentration: undefined };
    summary.push(focus.success ? "keeps concentration" : "loses concentration");
  }
  if (!summary.length) return null;
  return { updated, retching: false, event: { spell: area.spell, targetId: target.id, name: target.name, save,
    summary: `Sleet Storm: ${target.name} ${summary.join(" and ")}.` } };
}

function resolveHazard(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, rng: Rng, heroSave?: HeroAreaSave) {
  const spell = SPELLS[area.spell];
  const ability = spell.saveAbility;
  if (area.dc === undefined || !ability) return null;
  if (area.spell === "sleet_storm") return resolveSleet(state, target, area, trigger, rng, heroSave);
  const stats = monsterStats(target);
  if (area.spell === "web" && (hasFreedomOfMovement(target) || stats?.conditionImmunities?.includes("restrained") ||
    target.spellConditions?.some(({ spell, concentrationId }) => spell === "web" && concentrationId === area.concentrationId))) return null;
  if (area.spell === "stinking_cloud" && (hasPoisonImmunity(target) || stats?.conditionImmunities?.includes("poisoned") ||
    stats?.damageImmunities?.includes("poison") ||
    (stats?.creatureType && ["construct", "undead", "elemental"].includes(stats.creatureType)))) return null;
  const damageType = area.spell === "wall_of_thorns" && trigger !== "cast" ? "slashing" : area.guardianDamageType ?? spell.damageType;
  if (damageType && area.spell !== "black_tentacles" &&
    (stats?.damageImmunities?.includes(damageType) || (hasPoisonImmunity(target) && damageType === "poison"))) return null;
  const shapechanged = area.spell === "moonbeam" && Boolean(target.wildShape);
  const alreadyBound = area.spell === "black_tentacles" && target.spellConditions?.some(({ spell, concentrationId }) =>
    spell === area.spell && concentrationId === area.concentrationId);
  const automatic = (area.spell === "wall_of_fire" && trigger !== "cast") || (alreadyBound && trigger === "start");
  const mode = area.spell === "stinking_cloud" ? combatSaveMode(target, "con", "poison", false, "poisoned", true)
    : damageSaveMode(target, ability, damageType, true, shapechanged);
  const resisted = automatic ? { target, save: undefined, success: false } : saveAgainstArea(state, target, ability, area.dc, rng, heroSave, mode);
  let updated = resisted.target;
  let retching = false;
  const damageRoll = spellDamageRoll(spell, 1, area.slotLevel, rng) ?? undefined;
  let damage: number | undefined;
  const success = resisted.success;
  let outcome = success ? "resists the effect" : "fails the save";
  if (damageRoll || area.spell === "guardian_of_faith") {
    if (!success && shapechanged) updated = { ...revertWildShape(updated), moonbeamSuppressed: true };
    const raw = damageRoll?.total ?? 20;
    const amount = automatic ? raw : damageForSavingThrow(updated, ability, raw, success, spell.halfOnSave);
    const hit = resolveCombatDamage(updated, amount, false, rng, damageType, state);
    updated = hit.target;
    damage = hit.damage;
    outcome = `takes ${damage} ${damageType} damage${!success && shapechanged ? " and reverts" : ""}`;
    if (area.spell === "black_tentacles" && !success && !alreadyBound && area.concentrationId && isCombatTarget(updated) &&
      !hasFreedomOfMovement(updated) && !stats?.conditionImmunities?.includes("restrained")) {
      updated = applySpellCondition(updated, { sourceId: area.sourceId, spell: "black_tentacles", condition: "restrained",
        concentrationId: area.concentrationId, dc: area.dc });
      outcome += " and is restrained";
    }
  } else if (!success && area.spell === "web") {
    updated = applySpellCondition(updated, { sourceId: area.sourceId, spell: "web", condition: "restrained",
      concentrationId: area.concentrationId, dc: area.dc });
    outcome = "is restrained";
  } else if (!success && area.spell === "gust_of_wind") {
    const direction = area.zoneIds.indexOf(updated.zoneId ?? "");
    let moved = updated.zoneId;
    let feet = 0;
    for (const zone of area.zoneIds.slice(direction + 1)) {
      const step = moved && clearPathsFrom(state, moved).find(({ zoneId }) => zoneId === zone);
      if (!step || step.feet + feet > 15) break;
      moved = zone;
      feet += step.feet;
    }
    if (feet) {
      updated = { ...updated, zoneId: moved, bloodDrain: undefined };
      outcome = `is pushed ${feet} ft`;
    }
    const event: AreaEvent = { spell: area.spell, targetId: target.id, name: target.name, save: resisted.save,
      summary: `Gust of Wind: ${target.name} ${outcome}.` };
    return { updated, retching, event, pushedFeet: feet };
  } else if (!success && area.spell === "stinking_cloud") {
    retching = true;
    outcome = "spends their action retching";
  }
  const event: AreaEvent = { spell: area.spell, targetId: target.id, name: target.name, save: resisted.save, damageRoll, damage,
    summary: `${spell.name}: ${target.name} ${outcome}.` };
  return { updated, retching, event, pushedFeet: 0 };
}

export function applyAreaHazards(state: CombatState, targetId: string, trigger: Trigger, rng: Rng,
  options: { heroSave?: HeroAreaSave; previousZone?: string; feet?: number; flying?: boolean; only?: SpellArea } = {},
) {
  const events: AreaEvent[] = [];
  const areas = options.only ? [options.only] : state.spellAreas ?? [];
  for (const area of areas) {
    const target = state.combatants.find(({ id }) => id === targetId);
    if (!target || !isCombatTarget(target) || area.expiresRound <= state.round || !state.spellAreas?.includes(area)) continue;
    if (target.zoneId && gasHazards.has(area.spell) &&
      (spellAreaAt(state, target.zoneId, "wind_wall") || spellAreaAt(state, target.zoneId, "gust_of_wind") ||
        windWallBetween(state, area.originId, target.zoneId))) continue;
    const inside = areaContains(area, target) ||
      (area.spell === "wall_of_fire" && trigger === "end" && area.hotZoneIds?.includes(target.zoneId ?? ""));
    const wasInside = Boolean(options.previousZone && area.zoneIds.includes(options.previousZone));
    if (area.spell === "spike_growth" && trigger === "entry" && !options.flying && (inside || wasInside)) {
      const increments = Math.floor((options.feet ?? 0) / 5);
      if (!increments) continue;
      const damageRoll = rollDice(2 * increments, 4, 0, rng);
      const hit = resolveCombatDamage(target, damageRoll.total, false, rng, "piercing", state);
      state = saveAreaTarget(state, hit.target);
      events.push({ spell: area.spell, targetId, name: target.name, damageRoll, damage: hit.damage,
        summary: `Spike Growth: ${target.name} takes ${hit.damage} piercing damage.` });
      continue;
    }
    if (!inside || !triggers[area.spell]?.includes(trigger) || (area.spell === "black_tentacles" && options.flying)) continue;
    if (area.spell === "gust_of_wind" && area.sourceId === targetId) continue;
    if (area.spell === "guardian_of_faith") {
      const source = state.combatants.find(({ id }) => id === area.sourceId);
      if (!source || source.kind === target.kind || !options.feet) continue;
    }
    if (trigger === "entry") {
      if ((wasInside && area.spell !== "guardian_of_faith") ||
        (area.spell === "web" && state.combatants[state.turnIndex]?.id !== targetId)) continue;
      const turn = combatTurn(state);
      const id = area.concentrationId ?? `guardian:${area.originId}`;
      if (turn.hazardEntries?.some((entry) => entry.targetId === targetId && entry.concentrationId === id)) continue;
      state = { ...state, turn: { ...turn, hazardEntries: [...(turn.hazardEntries ?? []), { targetId, concentrationId: id }] } };
    }
    const impact = resolveHazard(state, target, area, trigger, rng, options.heroSave);
    if (!impact) continue;
    if (impact.retching) state = { ...state, turn: { ...combatTurn(state), action: "other", retching: true } };
    state = saveAreaTarget(state, impact.updated);
    if (area.spell === "guardian_of_faith" && impact.event.damage) {
      const dealt = (area.guardianDamageDealt ?? 0) + impact.event.damage;
      state = { ...state, spellAreas: state.spellAreas?.flatMap((entry) => entry !== area ? [entry]
        : dealt >= 60 ? [] : [{ ...entry, guardianDamageDealt: dealt }]) };
      if (dealt >= 60) impact.event.summary += " The guardian vanishes.";
    }
    events.push(impact.event);
    if ("pushedFeet" in impact && impact.pushedFeet) {
      const crossed = applyAreaHazards(state, target.id, "entry", rng, {
        previousZone: target.zoneId, feet: impact.pushedFeet, heroSave: options.heroSave,
      });
      state = crossed.state;
      events.push(...crossed.events);
    }
  }
  return { state, events };
}

export function applyMovementHazards(previous: CombatState, moved: CombatState, feet: number, flying: boolean, rng: Rng, heroSave?: HeroAreaSave) {
  let state = reconcileSpellConditions(moved);
  const events: AreaEvent[] = [];
  if (!state.spellAreas?.length) return { state, events };
  for (const actor of previous.combatants) {
    if (!actor.zoneId || !state.combatants.some(({ id, zoneId }) => id === actor.id && zoneId !== actor.zoneId)) continue;
    const crossed = applyAreaHazards(state, actor.id, "entry", rng, { previousZone: actor.zoneId, feet, flying, heroSave });
    state = crossed.state;
    events.push(...crossed.events);
  }
  return { state, events };
}

function saveAreaTarget(state: CombatState, target: Combatant) {
  return reconcileSpellConditions({ ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor) });
}

export function followHazardSource(state: CombatState, area: SpellArea): SpellArea {
  if (area.spell !== "spirit_guardians" && area.spell !== "gust_of_wind") return area;
  const source = state.combatants.find(({ id }) => id === area.sourceId);
  if (area.spell === "gust_of_wind" && state.layout && source?.zoneId && source.zoneId !== area.originId) {
    const aim = source.concentration?.sustained?.zoneId ?? source.zoneId;
    const zones = directionalAreaZoneIds(state.layout, source.zoneId, aim, SPELLS.gust_of_wind.directionalArea!);
    return { ...area, originId: source.zoneId, zoneIds: zones.length ? zones : [source.zoneId] };
  }
  return source?.zoneId && source.zoneId !== area.originId ? relocateArea(state, area, source.zoneId) : area;
}

function relocateArea(state: CombatState, area: SpellArea, originId: string): SpellArea {
  return { ...area, originId, zoneIds: spellAreaZoneIds(state, originId, SPELLS[area.spell], area.slotLevel) };
}

export function driftSpellClouds(state: CombatState, source: Combatant): CombatState {
  const { layout } = state;
  const from = source.zoneId;
  if (!layout || !from || !state.spellAreas?.some(({ spell, sourceId }) =>
    sourceId === source.id && (spell === "cloudkill" || spell === "incendiary_cloud"))) return state;
  const spellAreas = state.spellAreas.map((area) => {
    if (area.sourceId !== source.id || (area.spell !== "cloudkill" && area.spell !== "incendiary_cloud")) return area;
    let originId = area.originId;
    let remaining = (area.driftFeet ?? 0) + 10;
    while (remaining > 0) {
      const distance = zoneDistance(layout, from, originId);
      const path = clearPathsFrom(state, originId).filter(({ zoneId, feet, fly }) =>
        !fly && !windWallBetween(state, originId, zoneId) && zoneDistance(layout, from, zoneId) === distance + feet && Number.isFinite(distance))
        .sort((a, b) => a.feet - b.feet)[0];
      if (!path) {
        remaining = 0;
        break;
      }
      if (path.feet > remaining) break;
      remaining -= path.feet;
      originId = path.zoneId;
    }
    if (originId === area.originId && (area.driftFeet ?? 0) === remaining) return area;
    return { ...relocateArea(state, area, originId), driftFeet: remaining || undefined };
  });
  return { ...state, spellAreas };
}

export function moonbeamDestinations(state: CombatState, source: Combatant) {
  const { layout } = state;
  const area = state.spellAreas?.find(({ spell, sourceId }) => spell === "moonbeam" && sourceId === source.id);
  if (!layout || !area || area.expiresRound <= state.round || area.expiresRound === state.round + 10) return [];
  return layout.zones.filter(({ id }) => id !== area.originId && zoneDistance(layout, area.originId, id, true) <= 60);
}

export function moveMoonbeam(state: CombatState, source: Combatant, zoneId: string) {
  const destination = moonbeamDestinations(state, source).find(({ id }) => id === zoneId);
  if (!destination || state.combatants[state.turnIndex]?.id !== source.id) {
    return { ok: false as const, error: "On a later turn, choose a destination within 60 feet of the active Moonbeam." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const spellAreas = state.spellAreas?.map((area) => area.spell === "moonbeam" && area.sourceId === source.id
    ? relocateArea(state, area, zoneId) : area);
  return { ok: true as const, state: { ...state, spellAreas, turn: spent.turn }, destination };
}

export function resolvePhantasmalKiller(state: CombatState, target: Combatant, rng: Rng = defaultRng) {
  const effect = target.spellConditions?.find(({ spell }) => spell === "phantasmal_killer");
  if (!effect?.dc || effect.saveModifier === undefined || !isCombatTarget(target)) return { state, events: [] as AreaEvent[] };
  const save = combatSavingThrow(state, target, { ability: "wis", dc: effect.dc, rng,
    modifier: effect.saveModifier + auraOfProtectionBonus(state, target),
    mode: combatSaveMode(target, "wis", "spell", false, "frightened"), lucky: hasHalflingLuck(target.lineage) });
  const result = useLegendaryResistance(target, save);
  const spell = SPELLS.phantasmal_killer;
  if (result.success) {
    const updated = { ...result.target, spellConditions: target.spellConditions?.filter((entry) => entry !== effect) };
    const event: AreaEvent = { spell: "phantasmal_killer", targetId: target.id, name: target.name,
      save: result.save, summary: `${target.name} shakes off Phantasmal Killer.` };
    return { state: saveAreaTarget(state, updated), events: [event] };
  }
  const damageRoll = spellDamageRoll(spell, 1, effect.slotLevel ?? spell.level, rng)!;
  const hit = resolveCombatDamage(result.target, damageRoll.total, false, rng, "psychic", state);
  const event: AreaEvent = { spell: "phantasmal_killer", targetId: target.id, name: target.name, save: result.save,
    damageRoll, damage: hit.damage, summary: `Phantasmal Killer: ${target.name} takes ${hit.damage} psychic damage.` };
  return { state: saveAreaTarget(state, hit.target), events: [event] };
}
