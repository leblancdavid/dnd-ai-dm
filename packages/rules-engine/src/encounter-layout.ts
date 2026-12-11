import type {
  Combatant,
  CombatState,
  EncounterLayout,
  EncounterPreset,
} from "@dnd/shared";
import { monsterStats } from "./bestiary";
import { combatConditions } from "./spell-conditions";

export function encounterLayout(preset: EncounterPreset): EncounterLayout {
  if (preset === "rocky-escarpment") return {
    zones: [
      { id: "exit", name: "Trailhead", exit: true },
      { id: "party", name: "Lower trail" },
      { id: "middle", name: "Base of the cliff" },
      { id: "ramp", name: "Switchback" },
      { id: "enemy", name: "Upper ledge" },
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

function adjacentPaths(layout: EncounterLayout, zoneId: string, clearPath = false) {
  return layout.paths.flatMap(({ from, to, feet, difficult, climb, blocksLineOfEffect }) => {
    if (clearPath && blocksLineOfEffect) return [];
    const moveCost = difficult ? feet * 2 : feet;
    if (from === zoneId) return [{ zoneId: to, feet, moveCost, climb }];
    if (to === zoneId) return [{ zoneId: from, feet, moveCost, climb }];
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

export function canUseBlindsight(state: CombatState, observer: Combatant, target: Combatant): boolean {
  const range = monsterStats(observer)?.blindsight;
  const distance = encounterEffectDistance(state, observer, target);
  return range !== undefined && distance !== null && distance <= range && !observer.conditions.includes("unconscious");
}

export function canSeeCombatant(state: CombatState, observer: Combatant, target: Combatant): boolean {
  if (observer.id === target.id) return true;
  if (canUseBlindsight(state, observer, target)) return true;
  const zone = state.layout?.zones.find(({ id }) => id === target.zoneId);
  const range = observer.darkvision ?? monsterStats(observer)?.darkvision ?? 0;
  const hasLight = !zone?.darkness || (zone.darkness === "natural" && range > 0 &&
    (encounterEffectDistance(state, observer, target) ?? Infinity) <= range);
  return !combatConditions(observer).some((condition) => condition === "blinded" || condition === "unconscious") &&
    !target.conditions.includes("invisible") && !zone?.obscured && hasLight &&
    hasClearPath(state, observer, target) && !isHiddenFrom(target, observer);
}

export function encounterSpeed(actor: Combatant): number {
  return actor.speed ?? monsterStats(actor)?.speed ?? 30;
}

export function effectiveSpeed(state: CombatState, actor: Combatant, climb = false): number {
  const reduction = actor.timedEffects?.some(({ spell }) => spell === "ray_of_frost") ? 10 : 0;
  const climbSpeed = climb ? monsterStats(actor)?.climbSpeed : undefined;
  const speed = Math.max(0, (climbSpeed ?? encounterSpeed(actor)) - reduction);
  return state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id && grapple.slowsMovement)
    ? Math.floor(speed / 2) : speed;
}

export function remainingMovement(state: CombatState, actor: Combatant, climb = false): number {
  if (combatConditions(actor).some((condition) => ["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious"].includes(condition))) {
    return 0;
  }
  const speed = effectiveSpeed(state, actor, climb);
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
  return state.difficultAreas?.some(({ zoneIds }) => zoneIds.includes(zoneId)) ?? false;
}

function pathMovementCost(state: CombatState, actor: Combatant, from: string, path: AdjacentPath): number {
  const affected = isDifficultArea(state, from) || isDifficultArea(state, path.zoneId);
  const terrainCost = affected ? path.feet * 2 : path.moveCost;
  const climbing = path.climb && !monsterStats(actor)?.climbSpeed;
  const crawling = actor.conditions.includes("prone");
  return terrainCost + (Number(Boolean(climbing)) + Number(crawling)) * path.feet;
}

export function encounterMovementDistance(state: CombatState, actor: Combatant, from: string, to: string): number {
  return state.layout ? zoneDistance(state.layout, from, to, false,
    (start, path) => pathMovementCost(state, actor, start, path)) : Infinity;
}

export function encounterDestinations(state: CombatState, actor: Combatant) {
  const { layout } = state;
  if (!layout || !actor.zoneId) return [];
  const from = actor.zoneId;
  return adjacentPaths(layout, from).map((path) => {
    const zone = layout.zones.find(({ id }) => id === path.zoneId);
    const moveCost = pathMovementCost(state, actor, from, path);
    const movement = remainingMovement(state, actor, path.climb);
    return { ...path, moveCost, movement, name: zone?.name ?? path.zoneId, exit: zone?.exit ?? false };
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
