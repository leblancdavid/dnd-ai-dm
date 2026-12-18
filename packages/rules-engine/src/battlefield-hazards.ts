import type { Ability, Combatant, CombatState, SpellArea } from "@dnd/shared";
import { hasWebWalker, monsterStats } from "./bestiary";
import {
  applySpellCondition, auraOfProtectionBonus, automaticallyFailsCombatSave, combatSavingThrow, combatSaveMode,
   combatTurn, damageForSavingThrow, damageSaveMode, dangerSenseAdvantage, isCombatTarget, protectedFromCreature, resolveCombatDamage, resolveMountDisplacement, spellAreaZoneIds,
  spendCombatAction, useLegendaryResistance,
} from "./combat";
import { abilityModifier, defaultRng, rollDice, type Rng, type Roll } from "./dice";
import { antimagicAt, canSeeCombatant, clearPathsFrom, directionalAreaZoneIds, spellAreaAt, swallowedBy, windWallBetween, zoneDistance } from "./encounter-layout";
import { hasHalflingLuck } from "./lineages";
import { combatConditions, hasFreedomOfMovement, hasPoisonImmunity, reconcileSpellConditions } from "./spell-conditions";
import { SPELLS, spellDamageRoll } from "./spells";
import { revertWildShape } from "./wild-shape";
import { globeBlocks, reconcileDefensiveMagic, sphereAround } from "./defensive-magic";
import { landCreature } from "./spell-reactions";
import { nimbusSpellAdvantage } from "./paladin";

type Trigger = "cast" | "entry" | "start" | "end";
export function stormPhase(state: CombatState, area: SpellArea) {
  return area.spell === "storm_of_vengeance" ? 11 + state.round - area.expiresRound : 0;
}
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
  earthquake: ["cast", "start"],
  reverse_gravity: ["cast", "entry"],
  wall_of_ice: ["cast", "entry"],
  storm_of_vengeance: ["cast"],
};

const gasHazards = new Set<SpellArea["spell"]>(["cloudkill", "incendiary_cloud", "stinking_cloud"]);

export type HeroAreaSave = (target: Combatant, ability: Ability) => number;
export type AreaEvent = {
  deferredFocus?: boolean;
  spell: SpellArea["spell"] | "phantasmal_killer" | "weird" | "blink" | "prismatic_spray" | "acid_arrow" | "holy_nimbus" | "swallow";
  sourceId?: string;
  targetId: string;
  name: string;
  summary: string;
  save?: ReturnType<typeof combatSavingThrow> | null;
  damageRoll?: Roll;
  damage?: number;
};

export function spellAreaNeedsDc(spell: SpellArea["spell"]): boolean {
  return spell === "grease" || spell === "forcecage" || spell === "delayed_blast_fireball" || spell === "prismatic_wall" || Object.hasOwn(triggers, spell);
}

export function areaContains(area: SpellArea, target: Combatant): boolean {
  return Boolean(target.zoneId && area.zoneIds.includes(target.zoneId) &&
    (area.spell !== "spirit_guardians" || (target.id !== area.sourceId && !area.exemptIds?.includes(target.id))));
}

export function saveAgainstArea(state: CombatState, target: Combatant, ability: Ability, dc: number, rng: Rng,
  sourceId: string, heroSave?: HeroAreaSave, mode = combatSaveMode(target, ability, "spell", false, undefined, true,
    dangerSenseAdvantage(state, target, ability) || nimbusSpellAdvantage(target, state.combatants.find(actor => actor.id === sourceId)))) {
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
    const footing = saveAgainstArea(state, updated, "dex", area.dc, rng, area.sourceId, heroSave);
    save = footing.save;
    updated = footing.success ? footing.target : { ...footing.target, conditions: [...footing.target.conditions, "prone"] };
    summary.push(footing.success ? "keeps their footing" : "falls prone");
  }
  if (updated.concentration) {
    const focus = saveAgainstArea(state, updated, "con", area.dc, rng, area.sourceId, heroSave);
    save ??= focus.save;
    updated = focus.success ? focus.target : { ...focus.target, concentration: undefined };
    summary.push(focus.success ? "keeps concentration" : "loses concentration");
  }
  if (!summary.length) return null;
  return { updated, retching: false, event: { spell: area.spell, targetId: target.id, name: target.name, save,
    summary: `Sleet Storm: ${target.name} ${summary.join(" and ")}.` } };
}

function prepareHazard(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger) {
  const spell = SPELLS[area.spell];
  const ability = spell.saveAbility;
  if (area.dc === undefined || !ability || !triggers[area.spell]?.includes(trigger) ||
    ["earthquake", "reverse_gravity", "wall_of_ice", "storm_of_vengeance", "sleet_storm"].includes(area.spell)) return null;
  const stats = monsterStats(target);
  if (area.spell === "web" && (hasWebWalker(target) || hasFreedomOfMovement(target) || stats?.conditionImmunities?.includes("restrained") ||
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
  const caster = state.combatants.find(actor => actor.id === area.sourceId);
  const mode = area.spell === "stinking_cloud" ? combatSaveMode(target, "con", "poison", false, "poisoned", true, nimbusSpellAdvantage(target, caster))
    : damageSaveMode(target, ability, damageType, true, shapechanged, caster, state);
  return { ability, mode, dc: area.dc, damageType, shapechanged, alreadyBound, automatic };
}

export function hazardCheck(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, heroSave?: HeroAreaSave) {
  const prepared = prepareHazard(state, target, area, trigger);
  if (!prepared || prepared.automatic || automaticallyFailsCombatSave(target, prepared.ability)) return null;
  const { ability, dc, mode } = prepared;
  const base = ability === "dex" || ability === "con" || ability === "wis" ? target.battlefieldSaves?.[ability] : undefined;
  return { reason: SPELLS[area.spell].name, ability, dc, mode,
    modifier: (heroSave?.(target, ability) ?? base ?? 0) + auraOfProtectionBonus(state, target) };
}

type HazardChoice = (check: NonNullable<ReturnType<typeof hazardCheck>>) => ReturnType<typeof combatSavingThrow> | undefined;

function resolveHazard(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, rng: Rng, heroSave?: HeroAreaSave,
  choose?: HazardChoice) {
  if (area.dc === undefined) return null;
  if (area.spell === "earthquake" || area.spell === "reverse_gravity" || area.spell === "wall_of_ice" || area.spell === "storm_of_vengeance") {
    return specialHazard(state, target, area, trigger, rng, heroSave);
  }
  if (area.spell === "sleet_storm") return resolveSleet(state, target, area, trigger, rng, heroSave);
  const prepared = prepareHazard(state, target, area, trigger);
  if (!prepared) return null;
  const { ability, mode, damageType, shapechanged, alreadyBound, automatic } = prepared;
  const spell = SPELLS[area.spell];
  const stats = monsterStats(target);
  const check = choose && hazardCheck(state, target, area, trigger, heroSave);
  const rolled = check && choose?.(check);
  if (check && !rolled) return null;
  const resisted = automatic ? { target, save: undefined, success: false } : rolled ? useLegendaryResistance(target, rolled)
    : saveAgainstArea(state, target, ability, area.dc, rng, area.sourceId, heroSave, mode);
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
    const hit = resolveCombatDamage(updated, amount, false, rng, damageType, state,
      undefined, undefined, false, false, choose ? "defer" : undefined);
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
    ...(choose && damage && { deferredFocus: true }),
    summary: `${spell.name}: ${target.name} ${outcome}.` };
  return { updated, retching, event, pushedFeet: 0 };
}

function airborne(target: Combatant) {
  return combatConditions(target).some((condition) => condition === "flying" || condition === "suspended") ||
    Boolean(monsterStats(target)?.flySpeed && !combatConditions(target).includes("prone"));
}

function specialHazard(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, rng: Rng, heroSave?: HeroAreaSave) {
  let updated = target;
  let save: AreaEvent["save"];
  let damage: number | undefined;
  let outcome: string;
  const dc = area.dc!;
  if (area.spell === "earthquake") {
    if (airborne(target)) return null;
    if (target.concentration && target.concentration.id !== area.concentrationId) {
      const focus = saveAgainstArea(state, target, "con", dc, rng, area.sourceId, heroSave);
      save = focus.save;
      updated = focus.success ? focus.target : { ...focus.target, concentration: undefined };
    }
    if (trigger === "start") {
      if (updated.concentration === target.concentration) return null;
      outcome = "loses concentration";
    } else {
      const dex = saveAgainstArea(state, updated, "dex", dc, rng, area.sourceId, heroSave,
        combatSaveMode(updated, "dex", "prone", false, "prone", true,
          dangerSenseAdvantage(state, updated, "dex") || nimbusSpellAdvantage(updated, state.combatants.find(actor => actor.id === area.sourceId))));
      save = dex.save;
      updated = dex.success || monsterStats(updated)?.conditionImmunities?.includes("prone") ? dex.target :
        { ...dex.target, conditions: [...new Set([...dex.target.conditions, "prone"])] };
      outcome = `${dex.success ? "keeps their footing" : "is shaken"}${target.concentration && !updated.concentration ? " and loses concentration" : ""}`;
    }
  } else if (area.spell === "reverse_gravity") {
    if (airborne(target) || !area.concentrationId) return null;
    if (area.anchorIds?.includes(target.id)) {
      const grab = saveAgainstArea(state, target, "dex", dc, rng, area.sourceId, heroSave);
      updated = grab.target;
      save = grab.save;
      if (grab.success) return { updated, retching: false, event: { spell: area.spell, targetId: target.id, name: target.name,
        save, summary: `Reverse Gravity: ${target.name} grabs an anchor.` } };
    }
    if (area.ceilingFeet && area.ceilingFeet >= 10) {
      const hit = resolveCombatDamage(updated, rollDice(Math.floor(area.ceilingFeet / 10), 6, 0, rng).total, false, rng, "bludgeoning", state);
      updated = hit.target;
      damage = hit.damage;
    }
    updated = applySpellCondition(updated, { spell: "reverse_gravity", condition: "suspended", sourceId: area.sourceId,
      concentrationId: area.concentrationId });
    outcome = `falls upward${damage !== undefined ? ` and takes ${damage} bludgeoning damage` : ""}`;
  } else if (area.spell === "wall_of_ice") {
    if (trigger !== "cast" && (!target.zoneId || area.panelDamage?.[target.zoneId] !== 30)) return null;
    const ability = trigger === "cast" ? "dex" : "con";
    const check = saveAgainstArea(state, target, ability, dc, rng, area.sourceId, heroSave);
    const dice = trigger === "cast" ? 10 + 2 * (area.slotLevel - 6) : 5 + area.slotLevel - 6;
    const hit = resolveCombatDamage(check.target, damageForSavingThrow(check.target, ability, rollDice(dice, 6, 0, rng).total,
      check.success, true), false, rng, "cold", state);
    updated = hit.target;
    damage = hit.damage;
    save = check.save;
    outcome = `takes ${damage} cold damage`;
  } else {
    const phase = stormPhase(state, area);
    if (phase === 3 && !area.lightningIds?.includes(target.id)) return null;
    const ability = phase === 1 ? "con" : phase === 3 ? "dex" : undefined;
    const check = ability ? saveAgainstArea(state, target, ability, dc, rng, area.sourceId, heroSave) : undefined;
    const type = phase === 1 ? "thunder" : phase === 2 ? "acid" : phase === 3 ? "lightning" : phase === 4 ? "bludgeoning" : "cold";
    const total = rollDice(phase === 3 ? 10 : phase === 1 || phase === 4 ? 2 : 1, 6, 0, rng).total;
    const amount = ability ? damageForSavingThrow(check!.target, ability, total, check!.success, phase === 3) : total;
    const hit = resolveCombatDamage(check?.target ?? target, amount, false, rng, type, state);
    updated = hit.target;
    damage = hit.damage;
    save = check?.save;
    if (phase === 1 && !check?.success && !monsterStats(target)?.conditionImmunities?.includes("deafened")) {
      updated = applySpellCondition(updated, { spell: "storm_of_vengeance", condition: "deafened", sourceId: area.sourceId, expiresRound: state.round + 50 });
    }
    if (phase >= 5 && updated.concentration && damage === 0) {
      const focus = saveAgainstArea(state, updated, "con", dc, rng, area.sourceId, heroSave);
      if (!focus.success) updated = { ...focus.target, concentration: undefined };
    }
    outcome = `takes ${damage} ${type} damage`;
  }
  return { updated, retching: false, event: { spell: area.spell, targetId: target.id, name: target.name,
    save, damage, summary: `${SPELLS[area.spell].name}: ${target.name} ${outcome}.` } };
}

export function initialBattlefieldPulse(state: CombatState, area: SpellArea, rng: Rng, heroSave?: HeroAreaSave) {
  if (!["earthquake", "reverse_gravity", "wall_of_ice", "storm_of_vengeance"].includes(area.spell)) return;
  return specialBattlefieldPulse(state, area, "cast", rng, heroSave);
}

function specialBattlefieldPulse(state: CombatState, area: SpellArea, trigger: Trigger, rng: Rng, heroSave?: HeroAreaSave) {
  const events: AreaEvent[] = [];
  const combatants = state.combatants.map((target) => {
    if (!areaContains(area, target) || swallowedBy(target) || sphereAround(state, target) || !isCombatTarget(target) ||
      globeBlocks(state, area.castZoneId, target.zoneId, SPELLS[area.spell].level)) return target;
    const impact = specialHazard(state, target, area, trigger, rng, heroSave);
    if (impact) events.push({ ...impact.event, sourceId: area.sourceId });
    return impact?.updated ?? target;
  });
  return { state: { ...state, combatants }, events };
}

const withoutArea = (state: CombatState, area: SpellArea): CombatState => ({
  ...state, spellAreas: state.spellAreas?.filter((entry) => entry !== area),
  combatants: state.combatants.map((actor) => actor.concentration && actor.concentration.id === area.concentrationId
    ? { ...actor, concentration: undefined } : actor),
});
const replaceActor = (state: CombatState, target: Combatant): CombatState => ({
  ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor),
});

export function detonateBead(state: CombatState, area: SpellArea, zoneId = area.originId, rng: Rng = defaultRng, heroSave?: HeroAreaSave) {
  const zones = new Set(spellAreaZoneIds(state, zoneId, SPELLS.delayed_blast_fireball));
  const total = rollDice(12 + area.slotLevel - 7 + (area.charge ?? 0), 6, 0, rng).total;
  let next = withoutArea(state, area);
  const events: AreaEvent[] = [];
  for (const target of next.combatants) {
    if (!target.zoneId || !zones.has(target.zoneId) || swallowedBy(target) || !isCombatTarget(target) || sphereAround(next, target)) continue;
    const check = saveAgainstArea(next, target, "dex", area.dc!, rng, area.sourceId, heroSave);
    const hit = resolveCombatDamage(check.target, damageForSavingThrow(check.target, "dex", total, check.success, true), false, rng, "fire", next);
    next = replaceActor(next, hit.target);
    events.push({ spell: area.spell, sourceId: area.sourceId, targetId: target.id, name: target.name, save: check.save, damage: hit.damage,
      summary: `Delayed Blast Fireball explodes: ${target.name} takes ${hit.damage} fire damage.` });
  }
  return { state: next, events };
}

/** These areas leave a final effect behind when their source stops maintaining them. */
export function resolveEndingBattlefields(state: CombatState, concentrating: (actor: Combatant) => boolean, rng: Rng) {
  let next = state;
  while (true) {
    const ended = next.spellAreas?.find((area) => (area.spell === "delayed_blast_fireball" || area.spell === "reverse_gravity") &&
      (area.expiresRound <= next.round || !next.combatants.some((actor) => actor.id === area.sourceId &&
        actor.concentration?.id === area.concentrationId && concentrating(actor))));
    if (!ended) return next;
    if (ended.spell === "delayed_blast_fireball") {
      next = reconcileDefensiveMagic(detonateBead(next, ended, ended.originId, rng).state, rng);
      continue;
    }
    next = withoutArea(next, ended);
    for (const target of next.combatants) {
      const lifted = target.spellConditions?.find(({ spell, concentrationId }) => spell === "reverse_gravity" && concentrationId === ended.concentrationId);
      if (!lifted) continue;
      const landed = { ...target, spellConditions: target.spellConditions?.filter((effect) => effect !== lifted) };
      next = replaceActor(next, isCombatTarget(landed) ? landCreature(next, landed, ended.ceilingFeet ?? 100, rng).target : landed);
    }
    next = reconcileDefensiveMagic(next, rng);
  }
}

export function battlefieldTurnPulse(state: CombatState, actor: Combatant | null, phase: "start" | "end", rng: Rng, heroSave?: HeroAreaSave) {
  let next = state;
  const events: AreaEvent[] = [];
  if (phase === "end" && actor?.concentration?.spell === "telekinesis") {
    next = { ...next, combatants: next.combatants.map((target) => {
      const effects = target.spellConditions?.filter((effect) => effect.concentrationId !== actor.concentration?.id ||
        (effect.expiresRound ?? Infinity) > state.round);
      return effects?.length === target.spellConditions?.length ? target : { ...target, spellConditions: effects };
    }) };
  }
  if (phase === "start" && actor) {
    for (const target of next.combatants) {
      const violet = target.spellConditions?.find(({ spell, condition, sourceId, dc }) =>
        (spell === "prismatic_spray" || spell === "prismatic_wall") && dc !== undefined &&
        condition === "blinded" && (sourceId === actor.id || !next.combatants.some((entry) => entry.id === sourceId && entry.hp > 0 && !entry.withdrawn)));
      if (violet?.dc === undefined || (violet.expiresRound ?? Infinity) > state.round) continue;
      const resisted = saveAgainstArea(next, target, "wis", violet.dc, rng, violet.sourceId, heroSave);
      next = replaceActor(next, { ...resisted.target, spellConditions: resisted.target.spellConditions?.filter((effect) => effect !== violet),
        ...(resisted.success ? {} : { withdrawn: true, concentration: undefined }) });
      events.push({ spell: violet.spell === "prismatic_wall" ? "prismatic_wall" : "prismatic_spray", targetId: target.id, name: target.name,
        save: resisted.save, summary: `${SPELLS[violet.spell].name}: ${target.name} ${resisted.success ? "regains their sight" : "is transported to another plane"}.` });
    }
  }
  const area = next.spellAreas?.find(({ concentrationId }) => concentrationId && concentrationId === actor?.concentration?.id);
  if (!area) return { state: next, events };
  if (area.spell === "delayed_blast_fireball" && phase === "end") {
    next = { ...next, spellAreas: next.spellAreas?.map((entry) => entry === area ? { ...entry, charge: Math.min(10, (entry.charge ?? 0) + 1) } : entry) };
  }
  if ((area.spell === "earthquake" && phase === "end") ||
    (area.spell === "storm_of_vengeance" && phase === "start" && stormPhase(next, area) > 1)) {
    const result = specialBattlefieldPulse(next, area, phase, rng, heroSave);
    next = reconcileSpellConditions(result.state);
        events.push(...result.events.map((event) => ({ ...event, sourceId: area.sourceId })));
  }
  return { state: next, events };
}

export function prismaticSpray(state: CombatState, caster: Combatant, originId: string, dc: number, rng: Rng, heroSave: HeroAreaSave) {
  const zones = new Set(spellAreaZoneIds(state, originId, SPELLS.prismatic_spray));
  const colors = ["red", "orange", "yellow", "green", "blue", "indigo", "violet"];
  const types = ["fire", "acid", "lightning", "poison", "cold"] as const;
  const targets: AreaEvent[] = [];
  for (const target of state.combatants) {
    if (target.id === caster.id || !target.zoneId || !zones.has(target.zoneId) || !isCombatTarget(target) ||
      sphereAround(state, target) || globeBlocks(state, caster.zoneId, target.zoneId, 7)) continue;
    const check = saveAgainstArea(state, target, "dex", dc, rng, caster.id, heroSave);
    let updated = check.target;
    const first = rollDice(1, 8, 0, rng).total;
    const rays = first === 8 ? [rollDice(1, 7, 0, rng).total, rollDice(1, 7, 0, rng).total] : [first];
    for (const ray of rays) {
      const type = types[ray - 1];
      let description = "resists";
      let damage: number | undefined;
      if (type) {
        const hit = resolveCombatDamage(updated, damageForSavingThrow(updated, "dex", rollDice(10, 6, 0, rng).total, check.success, true),
          false, rng, type, state);
        updated = hit.target;
        damage = hit.damage;
        description = `takes ${damage} ${type} damage`;
      } else if (!check.success && updated.hp > 0) {
        const condition = ray === 6 ? "restrained" : "blinded";
        if (!monsterStats(updated)?.conditionImmunities?.includes(condition)) {
          updated = applySpellCondition(updated, { spell: "prismatic_spray", condition, sourceId: caster.id, dc,
            ...(ray === 6 ? { saveModifier: heroSave(target, "con"), progress: { successes: 0, failures: 0 } } :
              { expiresRound: state.round + 1 }) });
          description = `is ${condition}`;
        }
      }
      targets.push({ spell: "prismatic_spray", targetId: target.id, name: target.name, save: check.save, damage,
        summary: `${colors[ray - 1]} ray: ${target.name} ${description}.` });
    }
    state = replaceActor(state, updated);
  }
  return { state: reconcileSpellConditions(state), targets };
}

function prismaticWallImpact(state: CombatState, target: Combatant, area: SpellArea, trigger: Trigger, rng: Rng,
  options: { heroSave?: HeroAreaSave; previousZone?: string },
) {
  const layout = state.layout;
  const dc = area.dc;
  const events: AreaEvent[] = [];
  if (!layout || !dc || !target.zoneId || target.id === area.sourceId || area.exemptIds?.includes(target.id) ||
    (trigger !== "entry" && trigger !== "start")) return { state, events };
  let updated = target;
  const near = (zoneId: string) => area.zoneIds.some((id) => zoneDistance(layout, zoneId, id, true) <= 20);
  const visible = near(target.zoneId) && area.zoneIds.some((zoneId) => canSeeCombatant(state, target,
    { ...target, id: "prismatic-wall", zoneId, conditions: [], spellConditions: undefined, hiding: undefined }));
  if (visible && (trigger === "start" || !options.previousZone || !near(options.previousZone)) &&
    !combatConditions(target).includes("blinded") && !monsterStats(target)?.conditionImmunities?.includes("blinded")) {
    const check = saveAgainstArea(state, updated, "con", dc, rng, area.sourceId, options.heroSave);
    updated = check.success ? check.target : applySpellCondition(check.target, { spell: "prismatic_wall", condition: "blinded",
      sourceId: area.sourceId, expiresRound: state.round + 10 });
    events.push({ spell: "prismatic_wall", targetId: target.id, name: target.name, save: check.save,
      summary: `Prismatic Wall: ${target.name} ${check.success ? "withstands the light" : "is blinded by the light"}.` });
  }
  if (trigger !== "entry" || !area.zoneIds.includes(target.zoneId) || options.previousZone && area.zoneIds.includes(options.previousZone)) {
    return { state: updated === target ? state : saveAreaTarget(state, updated), events };
  }
  const types = ["fire", "acid", "lightning", "poison", "cold"] as const;
  const colors = ["Red", "Orange", "Yellow", "Green", "Blue", "Indigo", "Violet"];
  for (let i = area.layersRemoved ?? 0; i < colors.length && isCombatTarget(updated); i++) {
    const check = saveAgainstArea(state, updated, "dex", dc, rng, area.sourceId, options.heroSave);
    updated = check.target;
    let damage: number | undefined;
    let result = "resists the layer";
    const type = types[i];
    if (type) {
      const hit = resolveCombatDamage(updated, damageForSavingThrow(updated, "dex", rollDice(10, 6, 0, rng).total, check.success, true),
        false, rng, type, state);
      updated = hit.target;
      damage = hit.damage;
      result = `takes ${damage} ${type} damage`;
    } else if (!check.success && updated.hp > 0) {
      const condition = i === 5 ? "restrained" : "blinded";
      if (!monsterStats(updated)?.conditionImmunities?.includes(condition)) {
        updated = applySpellCondition(updated, { spell: "prismatic_wall", condition, sourceId: area.sourceId, dc,
          ...(i === 5 ? { saveModifier: options.heroSave?.(target, "con") ?? monsterStats(target)?.saves?.con ?? target.battlefieldSaves?.con ?? 0,
            progress: { successes: 0, failures: 0 } } : { expiresRound: state.round + 1 }) });
        result = `is ${condition}`;
      }
    }
    events.push({ spell: "prismatic_wall", targetId: target.id, name: target.name, save: check.save, damage,
      summary: `${colors[i]} layer: ${target.name} ${result}.` });
  }
  return { state: saveAreaTarget(state, updated), events };
}

export function hazardReaches(state: CombatState, target: Combatant, area: SpellArea) {
  if (!isCombatTarget(target) || swallowedBy(target) || area.expiresRound <= state.round ||
    (area.spell !== "prismatic_wall" && antimagicAt(state, target.zoneId)) || (area.spell === "web" && hasWebWalker(target))) return false;
  const source = state.combatants.find(actor => actor.id === area.sourceId);
  if (sphereAround(state, target) || globeBlocks(state, area.castZoneId ?? source?.zoneId, target.zoneId, SPELLS[area.spell].level)) return false;
  if (area.spell === "gust_of_wind" && area.sourceId === target.id) return false;
  if (area.spell === "guardian_of_faith" && (!source || source.kind === target.kind)) return false;
  const zone = target.zoneId;
  return !zone || !gasHazards.has(area.spell) || !(state.spellAreas?.some(storm =>
    stormPhase(state, storm) >= 5 && storm.zoneIds.includes(zone)) ||
    spellAreaAt(state, zone, "wind_wall") || spellAreaAt(state, zone, "gust_of_wind") ||
    windWallBetween(state, area.originId, zone));
}

export function applyAreaHazards(state: CombatState, targetId: string, trigger: Trigger, rng: Rng,
  options: { heroSave?: HeroAreaSave; previousZone?: string; feet?: number; flying?: boolean; only?: SpellArea; choose?: HazardChoice } = {},
) {
  const events: AreaEvent[] = [];
  const areas = options.only ? [options.only] : state.spellAreas ?? [];
  for (const area of areas) {
    const target = state.combatants.find(({ id }) => id === targetId);
    if (!target || !state.spellAreas?.includes(area) || !hazardReaches(state, target, area)) continue;
     if (area.spell === "prismatic_wall") {
       const result = prismaticWallImpact(state, target, area, trigger, rng, options);
       state = result.state;
       events.push(...result.events);
       continue;
     }
    const inside = areaContains(area, target) ||
      (area.spell === "wall_of_fire" && trigger === "end" && area.hotZoneIds?.includes(target.zoneId ?? ""));
    const wasInside = Boolean(options.previousZone && area.zoneIds.includes(options.previousZone));
    if (area.spell === "spike_growth" && trigger === "entry" && !options.flying && (inside || wasInside)) {
      const increments = Math.floor((options.feet ?? 0) / 5);
      if (!increments) continue;
      const damageRoll = rollDice(2 * increments, 4, 0, rng);
      const hit = resolveCombatDamage(target, damageRoll.total, false, rng, "piercing", state,
        undefined, undefined, false, false, options.choose ? "defer" : undefined);
      state = saveAreaTarget(state, hit.target);
      events.push({ spell: area.spell, sourceId: area.sourceId, targetId, name: target.name, damageRoll, damage: hit.damage,
        summary: `Spike Growth: ${target.name} takes ${hit.damage} piercing damage.` });
      continue;
    }
    if (!inside || !triggers[area.spell]?.includes(trigger) || (area.spell === "black_tentacles" && options.flying)) continue;
    if (area.spell === "guardian_of_faith" && !options.feet) continue;
    if (trigger === "entry") {
      if ((wasInside && area.spell !== "guardian_of_faith" && area.spell !== "wall_of_ice") ||
        (area.spell === "web" && state.combatants[state.turnIndex]?.id !== targetId)) continue;
      const turn = combatTurn(state);
      const id = area.concentrationId ?? `guardian:${area.originId}`;
      if (turn.hazardEntries?.some((entry) => entry.targetId === targetId && entry.concentrationId === id)) continue;
      state = { ...state, turn: { ...turn, hazardEntries: [...(turn.hazardEntries ?? []), { targetId, concentrationId: id }] } };
    }
    const impact = resolveHazard(state, target, area, trigger, rng, options.heroSave, options.choose);
    if (!impact) continue;
    if (impact.retching) state = { ...state, turn: { ...combatTurn(state), action: "other", retching: true } };
    const beforeImpact = state;
    const updated = { ...state, combatants: state.combatants.map(actor => actor.id === targetId ? impact.updated : actor) };
    state = "pushedFeet" in impact && impact.pushedFeet ? updated
      : reconcileSpellConditions(resolveMountDisplacement(state, updated, rng, options.heroSave));
    if (area.spell === "guardian_of_faith" && impact.event.damage) {
      const dealt = (area.guardianDamageDealt ?? 0) + impact.event.damage;
      state = { ...state, spellAreas: state.spellAreas?.flatMap((entry) => entry !== area ? [entry]
        : dealt >= 60 ? [] : [{ ...entry, guardianDamageDealt: dealt }]) };
      if (dealt >= 60) impact.event.summary += " The guardian vanishes.";
    }
    events.push({ ...impact.event, sourceId: area.sourceId });
    if ("pushedFeet" in impact && impact.pushedFeet) {
      const crossed = applyMovementHazards(beforeImpact, state, impact.pushedFeet, false, rng, options.heroSave);
      state = crossed.state;
      events.push(...crossed.events);
    }
  }
  return { state, events };
}

export function applyMovementHazards(previous: CombatState, moved: CombatState, distance: number | ReadonlyMap<string, number>,
  flying: boolean, rng: Rng, heroSave?: HeroAreaSave,
  interactive?: { moverId: string; cross: (state: CombatState, from: string, prior: AreaEvent[]) => { state: CombatState; events: AreaEvent[] } }) {
  let state = reconcileSpellConditions(distance ? resolveMountDisplacement(previous, moved, rng, heroSave) : moved);
  const events: AreaEvent[] = [];
  if (!state.spellAreas?.length) return { state, events };
  // Resolve the other moved creatures before an interactive save can pause the route.
  // A resumed entry reconstructs only the prompted mover's former position.
  const movers = interactive ? [
    ...previous.combatants.filter(actor => actor.id !== interactive.moverId),
    ...previous.combatants.filter(actor => actor.id === interactive.moverId),
  ] : previous.combatants;
  const carriedDistances = new Map<string, number>();
  if (typeof distance !== "number") for (const former of previous.combatants) {
    if (!former.summoned?.mounted || !distance.has(former.id)) continue;
    const mount = state.combatants.find(actor => actor.id === former.id);
    const rider = state.combatants.find(actor => actor.id === former.summoned?.casterId);
    if (mount && rider && mount.zoneId === rider.zoneId) carriedDistances.set(rider.id, distance.get(former.id)!);
  }
  for (const actor of movers) {
    if (!actor.zoneId || !state.combatants.some(({ id, zoneId }) => id === actor.id && zoneId !== actor.zoneId)) continue;
    const feet = typeof distance === "number" ? distance : distance.get(actor.id) ?? carriedDistances.get(actor.id) ?? 0;
    const crossed = interactive?.moverId === actor.id ? interactive.cross(state, actor.zoneId, events)
      : applyAreaHazards(state, actor.id, "entry", rng, { previousZone: actor.zoneId, feet, flying, heroSave });
    state = crossed.state;
    events.push(...crossed.events);
    if (state.pendingReaction) break;
  }
  return { state, events };
}

function saveAreaTarget(state: CombatState, target: Combatant) {
  return reconcileSpellConditions({ ...state, combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor) });
}

export function followHazardSource(state: CombatState, area: SpellArea): SpellArea {
  if (area.spell !== "spirit_guardians" && area.spell !== "gust_of_wind" && area.spell !== "antimagic_field") return area;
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

export function resolvePhantasmalKiller(state: CombatState, target: Combatant, rng: Rng = defaultRng, key: "phantasmal_killer" | "weird" = "phantasmal_killer") {
  const effect = target.spellConditions?.find(({ spell }) => spell === key);
  if (!effect?.dc || effect.saveModifier === undefined || !isCombatTarget(target) ||
    !combatConditions(target, state).includes("frightened")) return { state, events: [] as AreaEvent[] };
  const source = state.combatants.find(actor => actor.id === effect.sourceId);
  const save = combatSavingThrow(state, target, { ability: "wis", dc: effect.dc, rng,
    modifier: effect.saveModifier + auraOfProtectionBonus(state, target),
    mode: combatSaveMode(target, "wis", "spell", false, "frightened", true,
       Boolean(source && protectedFromCreature(state, target, source)) || nimbusSpellAdvantage(target, source)),
     lucky: hasHalflingLuck(target.lineage) });
  const result = useLegendaryResistance(target, save);
  const spell = SPELLS[key];
  if (result.success) {
    const updated = { ...result.target, spellConditions: target.spellConditions?.filter((entry) => entry !== effect) };
    const event: AreaEvent = { spell: key, targetId: target.id, name: target.name,
      save: result.save, summary: `${target.name} shakes off ${spell.name}.` };
    return { state: saveAreaTarget(state, updated), events: [event] };
  }
  const damageRoll = spellDamageRoll(spell, 1, effect.slotLevel ?? spell.level, rng)!;
  const hit = resolveCombatDamage(result.target, damageRoll.total, false, rng, "psychic", state);
  const event: AreaEvent = { spell: key, sourceId: effect.sourceId, targetId: target.id, name: target.name, save: result.save,
    damageRoll, damage: hit.damage, summary: `${spell.name}: ${target.name} takes ${hit.damage} psychic damage.` };
  return { state: saveAreaTarget(state, hit.target), events: [event] };
}
