import type {
  Combatant,
  CombatState,
  EncounterLayout,
  EncounterPreset,
} from "@dnd/shared";
import { isMonsterKey, type MonsterKey } from "./bestiary";

const groundSpeeds: Partial<Record<MonsterKey, number>> = {
  wolf: 40,
  zombie: 20,
  dire_wolf: 50,
  ogre: 40,
};

export function encounterLayout(preset: EncounterPreset): EncounterLayout {
  const spacing = preset === "close-quarters" ? 5 : 20;
  const barricaded = preset === "barricaded-approach";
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

function adjacentPaths(layout: EncounterLayout, zoneId: string) {
  return layout.paths.flatMap(({ from, to, feet, difficult }) => {
    const moveCost = difficult ? feet * 2 : feet;
    if (from === zoneId) return [{ zoneId: to, feet, moveCost }];
    if (to === zoneId) return [{ zoneId: from, feet, moveCost }];
    return [];
  });
}

/** Shortest combined path length; zones have no internal distances. */
export function zoneDistance(layout: EncounterLayout, from: string, to: string): number {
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
    for (const path of adjacentPaths(layout, nearest)) {
      const next = distance + path.feet;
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
  return state.layout?.zones.some(({ id, halfCover }) => id === target.zoneId && halfCover) ? 2 : 0;
}

export function encounterSpeed(actor: Combatant): number {
  const key = actor.monsterKind;
  return actor.speed ?? (key && isMonsterKey(key) ? groundSpeeds[key] : undefined) ?? 30;
}

export function remainingMovement(state: CombatState, actor: Combatant): number {
  if (actor.conditions.some((condition) => ["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious"].includes(condition))) {
    return 0;
  }
  const speed = encounterSpeed(actor);
  const dashes = state.turn?.dashed ? 1 + (state.turn.extraDashes ?? 0) : 0;
  return Math.max(0, speed * (1 + dashes) - (state.turn?.movementSpent ?? 0));
}

export const RETREAT_MOVEMENT_FEET = 5;

export function isEncounterExit(state: CombatState, actor: Combatant): boolean {
  return state.layout?.zones.some(({ id, exit }) => id === actor.zoneId && exit) ?? false;
}

export function encounterDestinations(state: CombatState, actor: Combatant) {
  const { layout } = state;
  if (!layout || !actor.zoneId) return [];
  return adjacentPaths(layout, actor.zoneId).map((path) => {
    const zone = layout.zones.find(({ id }) => id === path.zoneId);
    return { ...path, name: zone?.name ?? path.zoneId, exit: zone?.exit ?? false };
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
