import type {
  Combatant,
  CombatState,
  EncounterLayout,
  EncounterPreset,
} from "@dnd/shared";
import { monsterStats, wildShapeStats } from "./bestiary";
import { combatConditions } from "./spell-conditions";

export function encounterLayout(preset: EncounterPreset): EncounterLayout {
  if (preset === "submerged-grotto") return {
    zones: [
      { id: "exit", name: "Dry bank", exit: true },
      { id: "party", name: "Submerged entrance", underwater: true },
      { id: "middle", name: "Pool", underwater: true },
      { id: "enemy", name: "Deep grotto", underwater: true },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10, swim: true },
      { from: "party", to: "middle", feet: 20, swim: true },
      { from: "middle", to: "enemy", feet: 10, swim: true },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "earthen-bank") return {
    zones: [
      { id: "exit", name: "Open field", exit: true },
      { id: "party", name: "Foot of the bank" },
      { id: "bend", name: "Path around the bank" },
      { id: "enemy", name: "Hollow beyond the bank" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "enemy", feet: 5, burrow: true },
      { from: "party", to: "bend", feet: 15, blocksLineOfEffect: true },
      { from: "bend", to: "enemy", feet: 15 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "broken-bridge") return {
    zones: [
      { id: "exit", name: "Road", exit: true },
      { id: "party", name: "Near bridgehead" },
      { id: "bend", name: "Ravine path" },
      { id: "enemy", name: "Far bridgehead" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "enemy", feet: 20, fly: true },
      { from: "party", to: "bend", feet: 25 },
      { from: "bend", to: "enemy", feet: 25 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "sunlit-clearing") {
    const approach = encounterLayout("open-approach");
    return {
      ...approach,
      zones: [
        { id: "exit", name: "Shaded trail", exit: true },
        { id: "party", name: "Clearing edge", sunlight: true },
        { id: "middle", name: "Open clearing", sunlight: true },
        { id: "enemy", name: "Shaded treeline" },
      ],
    };
  }
  if (preset === "snowbound-pass") return {
    zones: [
      { id: "exit", name: "Sheltered bend", exit: true },
      { id: "party", name: "Snow-covered trail", snowy: true },
      { id: "middle", name: "Icy drift", snowy: true, halfCover: true },
      { id: "enemy", name: "Snowbank", snowy: true },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10, blocksLineOfEffect: true },
      { from: "party", to: "middle", feet: 10, difficult: true },
      { from: "middle", to: "enemy", feet: 5 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "flooded-crossing") return {
    zones: [
      { id: "exit", name: "Dry path", exit: true },
      { id: "party", name: "Near bank" },
      { id: "ford", name: "Flooded channel", underwater: true },
      { id: "bridge", name: "Footbridge" },
      { id: "enemy", name: "Far bank" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "ford", feet: 10, swim: true },
      { from: "ford", to: "enemy", feet: 10, swim: true },
      { from: "party", to: "bridge", feet: 15 },
      { from: "bridge", to: "enemy", feet: 15 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "rocky-escarpment") return {
    zones: [
      { id: "exit", name: "Trailhead", exit: true },
      { id: "party", name: "Lower trail", rocky: true },
      { id: "middle", name: "Base of the cliff", rocky: true },
      { id: "ramp", name: "Switchback", rocky: true },
      { id: "enemy", name: "Upper ledge", rocky: true },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "middle", feet: 10 },
      { from: "middle", to: "enemy", feet: 20, climb: true },
      { from: "middle", to: "ramp", feet: 15 },
      { from: "ramp", to: "enemy", feet: 15 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "unlit-cavern") return {
    zones: [
      { id: "exit", name: "Cave mouth", exit: true },
      { id: "party", name: "Upper passage", darkness: "natural" },
      { id: "middle", name: "Cavern floor", darkness: "natural" },
      { id: "enemy", name: "Far ledge", darkness: "natural" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "middle", feet: 30 },
      { from: "middle", to: "enemy", feet: 40 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  const spacing = preset === "close-quarters" ? 5 : 20;
  const barricaded = preset === "barricaded-approach";
  if (preset === "shadowed-ruins") return {
    zones: [
      { id: "exit", name: "Around the corner", exit: true },
      { id: "party", name: "Courtyard" },
      { id: "middle", name: "Foggy rubble", obscured: "heavy", threeQuartersCover: true },
      { id: "enemy", name: "Broken arch" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10, blocksLineOfEffect: true },
      { from: "party", to: "middle", feet: 10 },
      { from: "middle", to: "enemy", feet: 5 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  return {
    zones: [
      { id: "exit", name: "Exit", exit: true },
      { id: "party", name: "Party approach" },
      barricaded ? { id: "middle", name: "Barricade", halfCover: true } : { id: "middle", name: "Midfield" },
      { id: "enemy", name: "Enemy line" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "middle", feet: barricaded ? 10 : spacing, ...(barricaded && { difficult: true }) },
      { from: "middle", to: "enemy", feet: spacing },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
}

export function suffersSunlightSensitivity(state: CombatState, actor: Combatant): boolean {
  return Boolean(monsterStats(actor)?.sunlightSensitivity &&
    state.layout?.zones.some(({ id, sunlight, darkness }) => id === actor.zoneId && sunlight && !darkness));
}

function adjacentPaths(layout: EncounterLayout, zoneId: string, clearPath = false) {
  return layout.paths.flatMap(({ from, to, feet, difficult, climb, swim, fly, burrow, blocksLineOfEffect }) => {
    if (clearPath && (blocksLineOfEffect || burrow)) return [];
    const moveCost = difficult ? feet * 2 : feet;
    if (from === zoneId) return [{ zoneId: to, feet, moveCost, climb, swim, fly, burrow, blocksLineOfEffect }];
    if (to === zoneId) return [{ zoneId: from, feet, moveCost, climb, swim, fly, burrow, blocksLineOfEffect }];
    return [];
  });
}

type AdjacentPath = ReturnType<typeof adjacentPaths>[number];

/** Shortest combined path length; zones have no internal distances. */
export function zoneDistance(
  layout: EncounterLayout, from: string, to: string, clearPath = false,
  pathCost: (from: string, path: AdjacentPath) => number = (_, path) => path.feet,
): number {
  const remaining = new Set(layout.zones.map(({ id }) => id));
  if (!remaining.has(from) || !remaining.has(to)) return Infinity;
  const distances = new Map([[from, 0]]);
  while (remaining.size > 0) {
    let nearest: string | undefined;
    let distance = Infinity;
    for (const zone of remaining) {
      const candidate = distances.get(zone) ?? Infinity;
      if (candidate >= distance) continue;
      nearest = zone;
      distance = candidate;
    }
    if (nearest === undefined || nearest === to) return distance;
    remaining.delete(nearest);
    for (const path of adjacentPaths(layout, nearest, clearPath)) {
      const next = distance + pathCost(nearest, path);
      if (next < (distances.get(path.zoneId) ?? Infinity)) distances.set(path.zoneId, next);
    }
  }
  return Infinity;
}

export interface DirectionalArea {
  shape: "cone" | "line" | "cube";
  length: number;
}

/** A cone follows the selected branch; a line follows one shortest clear route to its extent. */
export function directionalAreaChoices(layout: EncounterLayout, from: string, area: DirectionalArea) {
  const local = layout.zones.find(({ id }) => id === from);
  if (!local) return [];
  const nearby = [{ ...local, distance: 0 }];
  if (area.shape !== "line") {
    for (const path of adjacentPaths(layout, from, true)) {
      const zone = layout.zones.find(({ id }) => id === path.zoneId);
      if (zone && path.feet <= area.length) nearby.push({ ...zone, distance: path.feet });
    }
    return nearby;
  }
  const distances = new Map(layout.zones.map(({ id }) => [id, zoneDistance(layout, from, id, true)]));
  for (const zone of layout.zones) {
    const distance = distances.get(zone.id)!;
    if (distance === 0 || distance > area.length) continue;
    const continues = adjacentPaths(layout, zone.id, true).some((path) =>
      distance + path.feet <= area.length && distances.get(path.zoneId) === distance + path.feet);
    if (!continues) nearby.push({ ...zone, distance });
  }
  return nearby;
}

export function directionalAreaZoneIds(layout: EncounterLayout, from: string, toward: string, area: DirectionalArea): string[] {
  if (from === toward) return [from];
  if (area.shape !== "line") {
    const entrance = adjacentPaths(layout, from, true).find(({ zoneId }) => zoneId === toward);
    if (!entrance || entrance.feet > area.length) return [];
    return [from, ...layout.zones.filter(({ id }) => {
      const distance = entrance.feet + zoneDistance(layout, toward, id, true);
      return distance <= area.length && distance === zoneDistance(layout, from, id, true);
    }).map(({ id }) => id)];
  }
  const distance = zoneDistance(layout, from, toward, true);
  if (distance > area.length) return [];
  const route = [from];
  let remaining = distance;
  while (remaining > 0) {
    const step = adjacentPaths(layout, route[route.length - 1], true).find(({ zoneId, feet }) =>
      feet + zoneDistance(layout, zoneId, toward, true) === remaining);
    if (!step) return [];
    route.push(step.zoneId);
    remaining -= step.feet;
  }
  return route;
}

export function clearPathsFrom(state: CombatState, from: string) {
  return state.layout ? adjacentPaths(state.layout, from, true) : [];
}

export function encounterDistance(state: CombatState, from: Combatant, to: Combatant): number | null {
  if (!state.layout) return null;
  return from.zoneId && to.zoneId ? zoneDistance(state.layout, from.zoneId, to.zoneId) : Infinity;
}

/** The zone model treats a barricade as half cover from every other zone. */
export function encounterCoverBonus(state: CombatState, source: Combatant, target: Combatant): number {
  if (!source.zoneId || !target.zoneId || source.zoneId === target.zoneId) return 0;
  const zone = state.layout?.zones.find(({ id }) => id === target.zoneId);
  return zone?.threeQuartersCover ? 5 : zone?.halfCover ? 2 : 0;
}

export function encounterEffectDistance(state: CombatState, source: Combatant, target: Combatant): number | null {
  if (!state.layout) return null;
  return source.zoneId && target.zoneId ? zoneDistance(state.layout, source.zoneId, target.zoneId, true) : Infinity;
}

export function hasClearPath(state: CombatState, source: Combatant, target: Combatant): boolean {
  return Number.isFinite(encounterEffectDistance(state, source, target) ?? 0);
}

export function isHiddenFrom(target: Combatant, observer: Combatant): boolean {
  return target.hiding?.from.includes(observer.id) ?? false;
}

export function canUseBlindsense(state: CombatState, observer: Combatant, target: Combatant): boolean {
  return Boolean(observer.blindsense && observer.hp > 0 && !observer.withdrawn &&
    !isSilenced(state, observer) &&
    !combatConditions(observer).some((condition) => condition === "deafened" || condition === "unconscious") &&
    (isHiddenFrom(target, observer) || combatConditions(target).includes("invisible")) &&
    (encounterEffectDistance(state, observer, target) ?? Infinity) <= 10);
}

export function canSenseInvisibleCreature(state: CombatState, observer: Combatant, target: Combatant): boolean {
  return Boolean(observer.feralSenses && observer.hp > 0 && !observer.withdrawn &&
    !isSilenced(state, observer) &&
    !combatConditions(observer).some((condition) => condition === "blinded" || condition === "deafened" || condition === "unconscious") &&
    combatConditions(target).includes("invisible") && !isHiddenFrom(target, observer) &&
    (encounterEffectDistance(state, observer, target) ?? Infinity) <= 30);
}

export function canLocateCombatant(state: CombatState, observer: Combatant, target: Combatant): boolean {
  return !isHiddenFrom(target, observer) || canUseBlindsight(state, observer, target) || canUseBlindsense(state, observer, target);
}

export function canUseBlindsight(state: CombatState, observer: Combatant, target: Combatant): boolean {
  const stats = wildShapeStats(observer) ?? monsterStats(observer);
  if (stats?.blindsight === undefined) return false;
  const conditions = combatConditions(observer);
  if (conditions.includes("unconscious")) return false;
  const range = conditions.includes("deafened") || isSilenced(state, observer)
    ? stats.deafenedBlindsight ?? (stats.echolocation ? -1 : stats.blindsight) : stats.blindsight;
  const distance = encounterEffectDistance(state, observer, target);
  return (distance ?? (stats.blindBeyondBlindsight ? 5 : Infinity)) <= range;
}

/** Light spreads from each bearer along paths that admit line of effect. */
export function spellAreaAt(state: CombatState, zoneId: string, spell: NonNullable<CombatState["spellAreas"]>[number]["spell"]) {
  return state.spellAreas?.find((area) => area.spell === spell && area.expiresRound > state.round &&
    area.zoneIds.includes(zoneId) && (!area.concentrationId || state.combatants.some((source) =>
      source.id === area.sourceId && source.hp > 0 && !source.withdrawn && source.concentration?.id === area.concentrationId)));
}

export function isSilenced(state: CombatState | undefined | null, actor: Combatant): boolean {
  return Boolean(state && actor.zoneId && spellAreaAt(state, actor.zoneId, "silence"));
}

export function zoneDarkness(state: CombatState, zoneId: string) {
  return spellAreaAt(state, zoneId, "darkness") ? "magical" : state.layout?.zones.find(({ id }) => id === zoneId)?.darkness;
}

export function zoneObscured(state: CombatState, zoneId: string) {
  return Boolean(spellAreaAt(state, zoneId, "fog_cloud") || state.layout?.zones.find(({ id }) => id === zoneId)?.obscured);
}

export function encounterIllumination(state: CombatState, zoneId: string): "bright" | "dim" | undefined {
  const { layout } = state;
  if (!layout || zoneDarkness(state, zoneId) === "magical") return;
  if (spellAreaAt(state, zoneId, "daylight")) return "bright";
  let dim = false;
  dim ||= Boolean(state.spellAreas?.some((area) => area.spell === "daylight" && area.expiresRound > state.round &&
    zoneDistance(layout, area.originId, zoneId, true) <= 120));
  for (const actor of state.combatants) {
    const concentration = actor.concentration;
    if (concentration?.dancingLights && actor.hp > 0 && !actor.withdrawn && concentration.expiresRound > state.round) {
      dim ||= concentration.dancingLights.some((id) => zoneDistance(layout, id, zoneId, true) <= 10);
    }
    const shortLight = (actor.produceFlameExpiresRound ?? 0) > state.round || actor.shedsLight ||
      monsterStats(actor)?.illumination || (actor.hp > 0 && (monsterStats(actor)?.livingIllumination || actor.ignited));
    const light = actor.lightSpell;
    const bearer = light && light.expiresRound > state.round ? state.combatants.find(({ id }) => id === light.targetId) : undefined;
    if (actor.zoneId && !actor.withdrawn && actor.hp > 0 && combatConditions(actor).includes("outlined")) {
      dim ||= zoneDistance(layout, actor.zoneId, zoneId, true) <= 10;
    }
    for (const [source, bright] of [[shortLight ? actor : undefined, 10], [bearer, 20]] as const) {
      if (!source?.zoneId || source.withdrawn) continue;
      const distance = zoneDistance(layout, source.zoneId, zoneId, true);
      if (distance <= bright) return "bright";
      dim ||= distance <= bright * 2;
    }
  }
  return dim ? "dim" : undefined;
}

export function canSeeCombatant(state: CombatState, observer: Combatant, target: Combatant, useBlindsight = true): boolean {
  if (observer.id === target.id) return true;
  if (useBlindsight && canUseBlindsight(state, observer, target)) return true;
  const zone = state.layout?.zones.find(({ id }) => id === target.zoneId);
  const darkness = zone && zoneDarkness(state, zone.id);
  const form = wildShapeStats(observer);
  const stats = form ?? monsterStats(observer);
  if (stats?.shrieker || stats?.blindBeyondBlindsight) return false;
  const granted = observer.timedEffects?.some(({ spell }) => spell === "darkvision") ? 60 : 0;
  const range = Math.max(granted, (form ? form.darkvision : observer.darkvision ?? stats?.darkvision) ?? 0);
  const seesInvisible = observer.timedEffects?.some(({ spell }) => spell === "see_invisibility");
  const truesight = stats?.truesight !== undefined && (encounterEffectDistance(state, observer, target) ?? 0) <= stats.truesight;
  const hasDarkvision = Boolean(darkness && range > 0 && (encounterEffectDistance(state, observer, target) ?? Infinity) <= range);
  const hasLight = !darkness || (darkness === "natural" && Boolean(zone && encounterIllumination(state, zone.id))) ||
    (hasDarkvision && (darkness === "natural" || Boolean(stats?.devilsSight)));
  const conditions = combatConditions(target);
  return !combatConditions(observer).some((condition) => condition === "blinded" || condition === "unconscious") &&
    (truesight || seesInvisible || conditions.includes("outlined") || !conditions.includes("invisible")) &&
    !(observer.zoneId && spellAreaAt(state, observer.zoneId, "fog_cloud")) &&
    !(zone && zoneObscured(state, zone.id)) && (truesight || hasLight) &&
    hasClearPath(state, observer, target) && !isHiddenFrom(target, observer);
}

export function encounterSpeed(actor: Combatant): number {
  return wildShapeStats(actor)?.speed ?? actor.speed ?? monsterStats(actor)?.speed ?? 30;
}

type PathMode = "climb" | "swim" | "fly" | "burrow";

function specializedSpeed(actor: Combatant, mode?: PathMode): number | undefined {
  if (!mode) return undefined;
  const stats = wildShapeStats(actor) ?? monsterStats(actor);
  if (mode === "fly") return combatConditions(actor).includes("flying") ? Math.max(60, stats?.flySpeed ?? 0) : stats?.flySpeed;
  if (mode === "burrow") return stats?.burrowSpeed;
  if (mode === "climb" && combatConditions(actor).includes("spider climbing")) return Math.max(encounterSpeed(actor), stats?.climbSpeed ?? 0);
  return mode === "climb" ? stats?.climbSpeed : stats?.swimSpeed;
}

function pathMode(actor: Combatant, path: AdjacentPath): PathMode | undefined {
  if (path.burrow) return "burrow";
  if (path.climb) return "climb";
  if (path.swim) return "swim";
  const flySpeed = specializedSpeed(actor, "fly") ?? 0;
  if (flySpeed > 0 && !actor.conditions.includes("prone") &&
    (path.fly || encounterSpeed(actor) === 0 || (!path.blocksLineOfEffect && flySpeed > encounterSpeed(actor)))) return "fly";
  return undefined;
}

export function effectiveSpeed(state: CombatState, actor: Combatant, mode?: PathMode): number {
  const reduction = actor.timedEffects?.some(({ spell }) => spell === "ray_of_frost") ? 10 : 0;
  const longstrider = actor.timedEffects?.some(({ spell }) => spell === "longstrider") ? 10 : 0;
  const speed = Math.max(0, (specializedSpeed(actor, mode) ?? encounterSpeed(actor)) + longstrider - reduction);
  return state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id && grapple.slowsMovement)
    ? Math.floor(speed / 2) : speed;
}

export function remainingMovement(state: CombatState, actor: Combatant, mode?: PathMode): number {
  if (combatConditions(actor).some((condition) => ["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious", "hypnotized"].includes(condition))) {
    return 0;
  }
  const speed = effectiveSpeed(state, actor, mode);
  const dashes = state.turn?.dashed ? 1 + (state.turn.extraDashes ?? 0) : 0;
  return Math.max(0, speed * (1 + dashes) - (state.turn?.movementSpent ?? 0));
}

export const RETREAT_MOVEMENT_FEET = 5;

export function retreatMovementCost(actor: Combatant, state?: CombatState): number {
  const difficult = Boolean(state && actor.zoneId && isDifficultArea(state, actor.zoneId));
  return RETREAT_MOVEMENT_FEET * (1 + Number(actor.conditions.includes("prone")) + Number(difficult));
}

export function isEncounterExit(state: CombatState, actor: Combatant): boolean {
  return state.layout?.zones.some(({ id, exit }) => id === actor.zoneId && exit) ?? false;
}

export function isDifficultArea(state: CombatState, zoneId: string): boolean {
  if (spellAreaAt(state, zoneId, "entangle") || spellAreaAt(state, zoneId, "grease")) return true;
  return state.difficultAreas?.some(({ zoneIds }) => zoneIds.includes(zoneId)) ?? false;
}

function pathMovementCost(state: CombatState, actor: Combatant, from: string, path: AdjacentPath, mode: PathMode | undefined): number {
  if (path.fly && mode !== "fly") return Infinity;
  if (mode === "burrow" && !specializedSpeed(actor, mode)) return Infinity;
  if (monsterStats(actor)?.swimOnly && (!path.swim || !state.layout?.zones.some(({ id, underwater }) => id === path.zoneId && underwater))) {
    return Infinity;
  }
  const affected = isDifficultArea(state, from) || isDifficultArea(state, path.zoneId);
  const pathCost = actor.landsStride ? path.feet : path.moveCost;
  const terrainCost = mode === "fly" ? path.feet : affected ? path.feet * 2 : pathCost;
  const extraEffort = Boolean(mode && !specializedSpeed(actor, mode));
  const crawling = actor.conditions.includes("prone");
  return terrainCost + (Number(extraEffort) + Number(crawling)) * path.feet;
}

export function encounterMovementDistance(state: CombatState, actor: Combatant, from: string, to: string): number {
  return state.layout ? zoneDistance(state.layout, from, to, false,
    (start, path) => pathMovementCost(state, actor, start, path, pathMode(actor, path))) : Infinity;
}

export function encounterDestinations(state: CombatState, actor: Combatant) {
  const { layout } = state;
  if (!layout || !actor.zoneId) return [];
  const from = actor.zoneId;
  return adjacentPaths(layout, from).flatMap((path) => {
    const mode = pathMode(actor, path);
    const moveCost = pathMovementCost(state, actor, from, path, mode);
    if (!Number.isFinite(moveCost)) return [];
    const zone = layout.zones.find(({ id }) => id === path.zoneId);
    const movement = remainingMovement(state, actor, mode);
    return [{ ...path, moveCost, movement, flying: mode === "fly", name: zone?.name ?? path.zoneId, exit: zone?.exit ?? false }];
  });
}

export function placeCombatant(state: CombatState, actor: Combatant, zoneId: string): CombatState {
  return {
    ...state,
    combatants: state.combatants.map((candidate) =>
      candidate.id === actor.id ? { ...candidate, zoneId } : candidate,
    ),
  };
}
