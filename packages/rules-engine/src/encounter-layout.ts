import type {
  Combatant,
  CombatState,
  EncounterLayout,
  EncounterPreset,
} from "@dnd/shared";
import { hasWebWalker, monsterStats, wildShapeStats } from "./bestiary";
import { combatConditions, hasFreedomOfMovement, hasTimedCombatEffect } from "./spell-conditions";
import { abilityModifier } from "./dice";
import { gazeSenseObserver } from "./gaze-of-two-minds";
import { isConcentratingOn } from "./combat";
import { activeWard, creatureType, lifeShellBlocks, lifeShellCrossing, sphereAround } from "./defensive-magic";
import { exhaustedSpeed } from "./exhaustion";
import { compulsionDirection, handBlocksMovement } from "./battlefield-magic";
import { stormPhase } from "./battlefield-hazards";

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
       { from: "party", to: "enemy", feet: 20, fly: true, jumpable: true },
      { from: "party", to: "bend", feet: 25 },
      { from: "bend", to: "enemy", feet: 25 },
    ],
    partyStart: "party",
    enemyStart: "enemy",
  };
  if (preset === "raised-landing") return {
    zones: [
      { id: "exit", name: "Road", exit: true },
      { id: "party", name: "Courtyard" },
      { id: "stairs", name: "Stone stairs" },
      { id: "enemy", name: "Raised landing" },
    ],
    paths: [
      { from: "exit", to: "party", feet: 10 },
      { from: "party", to: "enemy", feet: 5, fly: true, jumpable: true, jumpHeight: 4 },
      { from: "party", to: "stairs", feet: 15 },
      { from: "stairs", to: "enemy", feet: 10 },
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

export function nimbusSource(state: CombatState, zoneId?: string) {
  if (!state.active || (zoneId && zoneDarkness(state, zoneId) === "magical") || antimagicAt(state, zoneId)) return;
  return state.combatants.find(source => source.holyNimbusExpiresRound && !source.withdrawn &&
    !source.conditions.includes("blink ethereal") && !combatConditions(source).includes("banished") &&
    !antimagicAt(state, source.zoneId) && (encounterEffectDistance(state, source, { zoneId }) ?? 0) <= 30);
}

export function suffersSunlightSensitivity(state: CombatState, actor: Combatant): boolean {
  const { layout } = state;
  const target = actor.zoneId;
  return Boolean(monsterStats(actor)?.sunlightSensitivity && (nimbusSource(state, target) || layout && target &&
    (layout.zones.some(({ id, sunlight, darkness }) => id === target && sunlight && !darkness) ||
      state.combatants.some((source) => source.zoneId && source.hp > 0 && !source.conditions.includes("blink ethereal") &&
        source.concentration?.spell === "sunbeam" &&
        source.concentration.expiresRound > state.round && zoneDistance(layout, source.zoneId, target, true) <= 30))));
}

function adjacentPaths(layout: EncounterLayout, zoneId: string, clearPath = false) {
    return layout.paths.flatMap(({ from, to, feet, difficult, climb, swim, fly, jumpable, jumpHeight, burrow, blocksLineOfEffect }) => {
    if (clearPath && (blocksLineOfEffect || burrow)) return [];
    const moveCost = difficult ? feet * 2 : feet;
      if (from === zoneId) return [{ zoneId: to, feet, moveCost, climb, swim, fly, jumpable, jumpHeight, burrow, blocksLineOfEffect }];
      if (to === zoneId) return [{ zoneId: from, feet, moveCost, climb, swim, fly, jumpable, jumpHeight, burrow, blocksLineOfEffect }];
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

export function clearPathsFrom(state: Pick<CombatState, "layout">, from: string) {
  return state.layout ? adjacentPaths(state.layout, from, true) : [];
}

export function encounterDistance(state: CombatState, from: Combatant, to: Combatant): number | null {
  if (!state.layout) return null;
  return from.zoneId && to.zoneId ? zoneDistance(state.layout, from.zoneId, to.zoneId) : Infinity;
}

/** The zone model treats a barricade as half cover from every other zone. */
export function encounterCoverBonus(state: CombatState, source: Combatant, target: Combatant): number {
  if (!source.zoneId || !target.zoneId || source.zoneId === target.zoneId) return 0;
  if (wallBetween(state, source.zoneId, target.zoneId, "blade_barrier")) return 5;
  const zone = state.layout?.zones.find(({ id }) => id === target.zoneId);
  return zone?.threeQuartersCover ? 5 : zone?.halfCover ? 2 : 0;
}

type CombatPosition = Pick<Combatant, "zoneId"> & Partial<Pick<Combatant, "id" | "grapple">>;

export function swallowedBy(actor?: Partial<Pick<Combatant, "grapple">>) {
  const link = actor?.grapple;
  return link && "swallowed" in link && link.swallowed ? link.sourceId : undefined;
}

export function encounterEffectDistance(state: CombatState, source: CombatPosition, target: CombatPosition): number | null {
  const swallower = swallowedBy(source);
  if ((!source.id || source.id !== target.id) && (swallowedBy(target) || (swallower && swallower !== target.id))) return Infinity;
  if (!state.layout) return null;
  return source.zoneId && target.zoneId ? zoneDistance(state.layout, source.zoneId, target.zoneId, true,
    (from, path) => solidBarrierBlocks(state, from, path.zoneId) ? Infinity : path.feet) : Infinity;
}

export function solidBarrierBlocks(state: CombatState, from: string, to: string) {
  return state.spellAreas?.some((area) => {
    if (!area.permanent && area.expiresRound <= state.round && area.spell !== "wall_of_stone") return false;
    const first = area.zoneIds.includes(from) && area.panelDamage?.[from] !== wallPanelMax(area.spell) &&
      (area.permanent || !antimagicAt(state, from));
    const second = area.zoneIds.includes(to) && area.panelDamage?.[to] !== wallPanelMax(area.spell) &&
      (area.permanent || !antimagicAt(state, to));
    return area.spell === "forcecage" ? area.cageForm !== "bars" && first !== second :
      (area.spell === "wall_of_force" || area.spell === "wall_of_stone" || area.spell === "wall_of_ice") && (first || second);
  });
}

export function wallPanelMax(spell: string) {
  return spell === "wall_of_ice" ? 30 : 180;
}

export function hasClearPath(state: CombatState, source: Combatant, target: Combatant): boolean {
  return Number.isFinite(encounterEffectDistance(state, source, target) ?? 0);
}

export function encounterSightDistance(state: CombatState, observer: Combatant, target: Combatant): number | null {
  const { layout } = state;
  if (!layout) return null;
  if (!observer.zoneId || !target.zoneId) return Infinity;
  const stone = (state.spellAreas ?? []).filter(({ spell }) => spell === "wall_of_stone" || spell === "wall_of_ice");
  return zoneDistance(layout, observer.zoneId, target.zoneId, true, (from, path) =>
    stone.some(({ spell, zoneIds, panelDamage }) => (zoneIds.includes(from) && panelDamage?.[from] !== wallPanelMax(spell)) ||
      (zoneIds.includes(path.zoneId) && panelDamage?.[path.zoneId] !== wallPanelMax(spell))) ? Infinity : path.feet);
}

export function isHiddenFrom(target: Combatant, observer: Combatant): boolean {
  return target.hiding?.from.includes(observer.id) ?? false;
}

export function canUseBlindsense(state: CombatState, observer: Combatant, target: Combatant): boolean {
  observer = gazeSenseObserver(state, observer);
  return Boolean(observer.blindsense && observer.hp > 0 && !observer.withdrawn &&
    !isSilenced(state, observer) &&
    !combatConditions(observer).some((condition) => condition === "deafened" || condition === "unconscious") &&
    (isHiddenFrom(target, observer) || combatConditions(target).includes("invisible")) &&
    (encounterEffectDistance(state, observer, target) ?? Infinity) <= 10);
}

export function canSenseInvisibleCreature(state: CombatState, observer: Combatant, target: Combatant): boolean {
  observer = gazeSenseObserver(state, observer);
  return Boolean(observer.feralSenses && observer.hp > 0 && !observer.withdrawn &&
    !isSilenced(state, observer) &&
    !combatConditions(observer).some((condition) => condition === "blinded" || condition === "deafened" || condition === "unconscious") &&
    combatConditions(target).includes("invisible") && !isHiddenFrom(target, observer) &&
    (encounterEffectDistance(state, observer, target) ?? Infinity) <= 30);
}

export function canLocateCombatant(state: CombatState, observer: Combatant, target: Combatant): boolean {
  if (observer.id !== target.id) observer = gazeSenseObserver(state, observer);
  return !combatConditions(target).includes("banished") && !target.conditions.includes("blink ethereal") &&
    (!isHiddenFrom(target, observer) || canUseBlindsight(state, observer, target) || canUseBlindsense(state, observer, target) ||
       canUseTremorsense(state, observer, target) || canUseWebSense(state, observer, target));
}

/** Web Sense provides a location through shared webbing, even without sight. */
export function canUseWebSense(state: CombatState, observer: Combatant, target: Combatant): boolean {
  observer = gazeSenseObserver(state, observer);
  const { zoneId: from } = observer;
  const { zoneId: to } = target;
  if (!from || !to || !observer.hp || observer.withdrawn || target.withdrawn || swallowedBy(observer) || swallowedBy(target) ||
    !(wildShapeStats(observer) ?? monsterStats(observer))?.webSense ||
    combatConditions(observer).includes("unconscious") ||
    [observer, target].some(actor => combatConditions(actor).some(condition => condition === "banished" || condition === "blink ethereal")) ||
    antimagicAt(state, to)) return false;
  return Boolean(spellAreaAt(state, from, "web", area => area.zoneIds.includes(to)));
}

/** Vibrations travel through connected ground, including burrow paths, but do not grant sight or line of effect. */
export function canUseTremorsense(state: CombatState, observer: Combatant, target: Combatant) {
  observer = gazeSenseObserver(state, observer);
  const range = (wildShapeStats(observer) ?? monsterStats(observer))?.tremorsense;
  if (!range || !state.layout || !observer.zoneId || !target.zoneId || !observer.hp || observer.withdrawn ||
    combatConditions(observer).includes("unconscious")) return false;
  for (const actor of [observer, target]) {
    const stats = wildShapeStats(actor) ?? monsterStats(actor);
    if (combatConditions(actor).some((condition) => ["flying", "levitating", "blink ethereal", "banished"].includes(condition)) ||
      (stats?.speed === 0 && stats.flySpeed) || (stats && ["ghost", "specter", "wraith", "will_o_wisp"].includes(stats.key))) return false;
  }
  return zoneDistance(state.layout, observer.zoneId, target.zoneId, false,
    (_, path) => path.fly || path.swim ? Infinity : path.feet) <= range;
}

export function canUseBlindsight(state: CombatState, observer: Combatant, target: Combatant): boolean {
  observer = gazeSenseObserver(state, observer);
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
export function spellAreaAt(state: CombatState, zoneId: string, spell: NonNullable<CombatState["spellAreas"]>[number]["spell"],
  matches?: (area: NonNullable<CombatState["spellAreas"]>[number]) => boolean) {
  if (spell !== "antimagic_field" && spell !== "prismatic_wall" && antimagicAt(state, zoneId)) return undefined;
  return state.spellAreas?.find((area) => area.spell === spell && area.expiresRound > state.round &&
    area.zoneIds.includes(zoneId) && (!matches || matches(area)) && (!area.concentrationId || state.combatants.some((source) =>
      source.id === area.sourceId && source.hp > 0 && !source.withdrawn && source.concentration?.id === area.concentrationId)));
}

export function isSilenced(state: CombatState | undefined | null, actor: Combatant): boolean {
  return Boolean(state && actor.zoneId && spellAreaAt(state, actor.zoneId, "silence"));
}

export function canHearInCombat(state: CombatState, actor: Combatant) {
  const listener = gazeSenseObserver(state, actor);
  return !isSilenced(state, listener) &&
    !combatConditions(listener).some(condition => condition === "deafened" || condition === "unconscious");
}

export function zoneDarkness(state: CombatState, zoneId: string) {
  return spellAreaAt(state, zoneId, "darkness") ? "magical" : state.layout?.zones.find(({ id }) => id === zoneId)?.darkness;
}

const obscuringClouds = ["fog_cloud", "cloudkill", "incendiary_cloud", "stinking_cloud"] as const;

function inObscuringCloud(state: CombatState, zoneId: string): boolean {
  return Boolean(spellAreaAt(state, zoneId, "sleet_storm") ||
    state.inkClouds?.some(cloud => cloud.expiresRound > state.round && cloud.zoneIds.includes(zoneId)) ||
    (!spellAreaAt(state, zoneId, "wind_wall") && !spellAreaAt(state, zoneId, "gust_of_wind") &&
      obscuringClouds.some((spell) => spellAreaAt(state, zoneId, spell))));
}

export function antimagicAt(state: CombatState | undefined | null, zoneId: string | undefined): boolean {
  if (!state?.active || !state.layout || !zoneId) return false;
  const layout = state.layout;
  return Boolean(state.spellAreas?.some((area) => area.spell === "antimagic_field" && area.concentrationId && area.expiresRound > state.round &&
    state.combatants.some((source) => source.id === area.sourceId && source.hp > 0 && !source.withdrawn && source.zoneId &&
      source.concentration?.id === area.concentrationId && zoneDistance(layout, source.zoneId, zoneId, true) <= 10)));
}

function wallBetween(state: CombatState, from: string, to: string, spell: "blade_barrier" | "wall_of_fire" | "wall_of_thorns" | "wind_wall") {
  const { layout } = state;
  if (!layout || from === to) return false;
  const walls = new Set(layout.zones.filter(({ id }) => spellAreaAt(state, id, spell)).map(({ id }) => id));
  if (!walls.size) return false;
  if (walls.has(from) || walls.has(to)) return true;
  const direct = zoneDistance(layout, from, to, true);
  return Number.isFinite(direct) && direct < zoneDistance(layout, from, to, true,
    (start, path) => walls.has(start) || walls.has(path.zoneId) ? Infinity : path.feet);
}

export function windWallDeflects(state: CombatState, source: Combatant, target: Combatant, weaponName: string) {
  return Boolean(source.zoneId && target.zoneId && (violentStormAt(state, source.zoneId) || violentStormAt(state, target.zoneId) ||
    /bow|sling|arrow|bolt|dart/i.test(weaponName) && windWallBetween(state, source.zoneId, target.zoneId)));
}

export function prismaticBarrier(state: CombatState, from: string | undefined, to: string | undefined, layer: number) {
  const layout = state.layout;
  if (!layout || !from || !to || from === to) return false;
  const walls = new Set(state.spellAreas?.filter((area) => area.spell === "prismatic_wall" && area.expiresRound > state.round &&
    (area.layersRemoved ?? 0) < layer).flatMap(({ zoneIds }) => zoneIds));
  if (!walls.size) return false;
  const direct = zoneDistance(layout, from, to, true);
  return Number.isFinite(direct) && direct < zoneDistance(layout, from, to, true,
    (start, path) => walls.has(start) || walls.has(path.zoneId) ? Infinity : path.feet);
}

export function windWallBetween(state: CombatState, from: string, to: string) {
  return wallBetween(state, from, to, "wind_wall");
}

export function zoneObscured(state: CombatState, zoneId: string) {
  return violentStormAt(state, zoneId) || inObscuringCloud(state, zoneId) || Boolean(state.layout?.zones.find(({ id }) => id === zoneId)?.obscured);
}

function violentStormAt(state: CombatState, zoneId: string) {
  return Boolean(state.spellAreas?.some((area) => area.expiresRound > state.round && stormPhase(state, area) >= 5 && area.zoneIds.includes(zoneId)));
}
export function encounterIllumination(state: CombatState, zoneId: string): "bright" | "dim" | undefined {
  const { layout } = state;
  if (!layout || zoneDarkness(state, zoneId) === "magical") return;
  if (spellAreaAt(state, zoneId, "daylight")) return "bright";
  let dim = Boolean(spellAreaAt(state, zoneId, "moonbeam"));
  for (const area of state.spellAreas ?? []) {
    if (area.spell === "prismatic_wall" && area.expiresRound > state.round) {
      const distance = Math.min(...area.zoneIds.map((id) => zoneDistance(layout, id, zoneId, true)));
      if (distance <= 100) return "bright";
      dim ||= distance <= 200;
    }
    if (area.spell !== "flaming_sphere" || !spellAreaAt(state, area.originId, area.spell)) continue;
    const distance = zoneDistance(layout, area.originId, zoneId, true);
    if (distance <= 20) return "bright";
    dim ||= distance <= 40;
  }
  dim ||= Boolean(state.spellAreas?.some((area) => area.spell === "daylight" && area.expiresRound > state.round &&
    zoneDistance(layout, area.originId, zoneId, true) <= 120));
  for (const actor of state.combatants) {
    if (actor.conditions.includes("blink ethereal")) continue;
    const concentration = actor.concentration;
    if (concentration?.dancingLights && actor.hp > 0 && !actor.withdrawn && concentration.expiresRound > state.round) {
      dim ||= concentration.dancingLights.some((id) => zoneDistance(layout, id, zoneId, true) <= 10);
    }
    const shortLight = (actor.produceFlameExpiresRound ?? 0) > state.round || actor.shedsLight ||
      monsterStats(actor)?.illumination || (actor.hp > 0 && (monsterStats(actor)?.livingIllumination || actor.ignited));
    const shield = actor.timedEffects?.some(({ spell, expiresRound }) => spell === "fire_shield" && expiresRound >= state.round);
    const fireBlade = actor.concentration?.spell === "flame_blade" && !actor.concentration.sustained?.bladeReleased &&
      actor.concentration.expiresRound > state.round;
    const sunbeam = actor.concentration?.spell === "sunbeam" && actor.concentration.expiresRound > state.round;
    const light = actor.lightSpell;
    const sacred = actor.sacredWeapon && !actor.antimagicSuppressed && actor.hp > 0;
    if (actor.holyNimbusExpiresRound && !actor.withdrawn && !combatConditions(actor).includes("banished") &&
      !antimagicAt(state, actor.zoneId) && !antimagicAt(state, zoneId)) {
      const distance = encounterEffectDistance(state, actor, { zoneId });
      if (distance !== null && distance <= 30) return "bright";
      dim ||= distance !== null && distance <= 60;
    }
    const bearer = light && light.expiresRound > state.round ? state.combatants.find(({ id }) => id === light.targetId) : undefined;
     if (actor.zoneId && !actor.withdrawn && actor.hp > 0 && combatConditions(actor).includes("outlined")) {
       dim ||= zoneDistance(layout, actor.zoneId, zoneId, true) <= 10;
     }
      if (actor.zoneId && !actor.withdrawn && actor.hp > 0 &&
        (combatConditions(actor).includes("branded") || activeWard(state, actor, "holy_aura"))) {
       dim ||= zoneDistance(layout, actor.zoneId, zoneId, true) <= 5;
     }
    for (const [source, bright] of [[shortLight || shield || fireBlade ? actor : undefined, 10],
      [bearer, 20], [sacred ? actor : undefined, 20], [sunbeam ? actor : undefined, 30]] as const) {
      if (!source?.zoneId || source.withdrawn) continue;
      const distance = zoneDistance(layout, source.zoneId, zoneId, true);
      if (distance <= bright) return "bright";
      dim ||= distance <= bright * 2;
    }
  }
  return dim ? "dim" : undefined;
}

export function canUseTruesight(state: CombatState, observer: Combatant, target: Combatant): boolean {
  observer = gazeSenseObserver(state, observer);
  const natural = (wildShapeStats(observer) ?? monsterStats(observer))?.truesight ?? 0;
  const granted = observer.timedEffects?.some(({ spell }) => spell === "true_seeing") ? 120 : 0;
  const range = Math.max(natural, granted);
  return range > 0 && (encounterEffectDistance(state, observer, target) ?? 0) <= range;
}

export function seesFearSource(actor: Combatant, state?: CombatState | null): boolean {
  if (!combatConditions(actor, state).includes("frightened")) return false;
  if (state && actor.monsterAilments?.some(effect => effect.effect === "quasit_scare" && state.combatants.some(source =>
    source.id === effect.sourceId && !source.withdrawn && source.hp > 0 && canSeeCombatant(state, actor, source)))) return true;
  if (state && actor.intimidatingPresence?.some(effect => !effect.resisted && state.combatants.some(source =>
    source.id === effect.sourceId && !source.withdrawn && canSeeCombatant(state, actor, source)))) return true;
  if (actor.antimagicSuppressed || !actor.spellConditions) return false;
  return actor.spellConditions.some(({ spell, condition, sourceId }) => {
    if (condition !== "frightened") return false;
    if (spell === "phantasmal_killer" || spell === "weird") return true;
    const source = state?.combatants.find(candidate => candidate.id === sourceId);
    return Boolean(state && source && !source.withdrawn && canSeeCombatant(state, actor, source));
  });
}

export function canSeeCombatant(state: CombatState, observer: Combatant, target: Combatant, useBlindsight = true): boolean {
  if (observer.id === target.id) return true;
  observer = gazeSenseObserver(state, observer);
  if (swallowedBy(target) || (swallowedBy(observer) && swallowedBy(observer) !== target.id)) return false;
  if (combatConditions(target).includes("banished") || combatConditions(observer).includes("banished") ||
    target.conditions.includes("blink ethereal")) return false;
  if (useBlindsight && canUseBlindsight(state, observer, target)) return true;
  const zone = state.layout?.zones.find(({ id }) => id === target.zoneId);
  const darkness = zone && zoneDarkness(state, zone.id);
  const form = wildShapeStats(observer);
  const stats = form ?? monsterStats(observer);
  if (stats?.shrieker || stats?.blindBeyondBlindsight) return false;
  const granted = observer.timedEffects?.some(({ spell }) => spell === "darkvision") ? 60 : 0;
  const range = Math.max(granted, (form ? form.darkvision : observer.darkvision ?? stats?.darkvision) ?? 0);
  const seesInvisible = observer.timedEffects?.some(({ spell }) => spell === "see_invisibility");
  const truesight = canUseTruesight(state, observer, target);
  const sightDistance = encounterSightDistance(state, observer, target);
  const hasDarkvision = range > 0 && (sightDistance ?? Infinity) <= range;
  const devilsSight = observer.devilsSight && (sightDistance ?? Infinity) <= 120;
  const hasLight = !darkness || (darkness === "natural" && Boolean(zone && encounterIllumination(state, zone.id))) ||
    devilsSight || (hasDarkvision && (darkness === "natural" || Boolean(stats?.devilsSight)));
  const conditions = combatConditions(target);
  return !combatConditions(observer).some((condition) => condition === "blinded" || condition === "unconscious") &&
    (truesight || seesInvisible || conditions.includes("outlined") || !conditions.includes("invisible")) &&
     !(observer.zoneId && inObscuringCloud(state, observer.zoneId)) &&
     !(target.id !== "prismatic-wall" && !state.spellAreas?.some((area) => area.spell === "prismatic_wall" && target.zoneId &&
       area.zoneIds.includes(target.zoneId)) && prismaticBarrier(state, observer.zoneId, target.zoneId, 7)) &&
    !(observer.zoneId && target.zoneId && (wallBetween(state, observer.zoneId, target.zoneId, "wall_of_fire") ||
      wallBetween(state, observer.zoneId, target.zoneId, "wall_of_thorns"))) &&
    !(zone && zoneObscured(state, zone.id)) && (truesight || hasLight) &&
     Number.isFinite(sightDistance ?? 0) && !isHiddenFrom(target, observer);
}

export function encounterSpeed(actor: Combatant): number {
  return wildShapeStats(actor)?.speed ?? actor.speed ?? monsterStats(actor)?.speed ?? 30;
}

type PathMode = "climb" | "swim" | "fly" | "burrow";

export function submerged(state: CombatState | undefined, actor: Combatant) {
  return Boolean(state?.layout?.zones.some(({ id, underwater }) => id === actor.zoneId && underwater));
}

type AttackProfile = { name: string; range?: number; longRange?: number; reach?: number };

export function weaponDistanceLimit(state: CombatState, actor: Combatant, weapon: AttackProfile) {
  return (submerged(state, actor) ? undefined : weapon.longRange) ?? weapon.range ?? weapon.reach ?? 5;
}

export function underwaterDisadvantage(state: CombatState, actor: Combatant, weapon: AttackProfile) {
  if (!submerged(state, actor) || hasFreedomOfMovement(actor)) return false;
  if (weapon.range) return !/\b(crossbow|net|javelin|spear|trident|dart)\b/i.test(weapon.name);
  return !specializedSpeed(actor, "swim") && !/\b(dagger|javelin|shortsword|spear|trident)\b/i.test(weapon.name);
}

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
  const conditions = combatConditions(actor);
  if (conditions.includes("banished") || conditions.includes("dancing") || actor.timedEffects?.some(({ spell }) => spell === "haste")) return 0;
  const reduction = !hasFreedomOfMovement(actor) && actor.timedEffects?.some(({ spell }) => spell === "ray_of_frost") ? 10 : 0;
  const longstrider = actor.timedEffects?.some(({ spell }) => spell === "longstrider") ? 10 : 0;
  const speed = Math.floor(Math.max(0, (specializedSpeed(actor, mode) ?? encounterSpeed(actor)) + longstrider - reduction) *
    (conditions.includes("hasted") ? 2 : 1) / (conditions.includes("slowed") && !hasFreedomOfMovement(actor) ? 2 : 1));
  const guarded = !hasFreedomOfMovement(actor) && state.spellAreas?.some((area) => area.spell === "spirit_guardians" &&
    area.sourceId !== actor.id && !area.exemptIds?.includes(actor.id) && actor.zoneId && area.zoneIds.includes(actor.zoneId));
  const slowed = exhaustedSpeed(guarded ? Math.floor(speed / 2) : speed, actor.exhaustion);
  return state.combatants.some(({ grapple }) => grapple?.sourceId === actor.id && grapple.slowsMovement)
    ? Math.floor(slowed / 2) : slowed;
}

export function canSupremeSneak(state: CombatState, actor: Combatant) {
  return (actor.thiefLevel ?? 0) >= 9 && state.combatants[state.turnIndex]?.id === actor.id &&
    (state.turn?.movementSpent ?? 0) <= Math.floor(effectiveSpeed(state, actor) / 2);
}

export function remainingMovement(state: CombatState, actor: Combatant, mode?: PathMode, readied = false): number {
  if (combatConditions(actor).some((condition) => ["grappled", "restrained", "paralyzed", "petrified", "stunned", "unconscious", "hypnotized"].includes(condition))) {
    return 0;
  }
  const speed = effectiveSpeed(state, actor, mode);
  if (readied) return speed;
  const dashes = state.turn?.dashed ? 1 + (state.turn.extraDashes ?? 0) : 0;
  const budget = state.turn?.supremeSneak && state.combatants[state.turnIndex]?.id === actor.id
    ? Math.min(speed, Math.floor(effectiveSpeed(state, actor) / 2)) : speed * (1 + dashes);
  return Math.max(0, budget - (state.turn?.movementSpent ?? 0));
}

export const RETREAT_MOVEMENT_FEET = 5;

export function retreatMovementCost(actor: Combatant, state?: CombatState): number {
  const difficult = Boolean(state && actor.zoneId && !hasFreedomOfMovement(actor) && isDifficultArea(state, actor.zoneId, actor));
  return RETREAT_MOVEMENT_FEET * (1 + Number(actor.conditions.includes("prone")) + Number(difficult));
}

export function isEncounterExit(state: CombatState, actor: Combatant): boolean {
  return state.layout?.zones.some(({ id, exit }) => id === actor.zoneId && exit) ?? false;
}

export function isDifficultArea(state: CombatState, zoneId: string, actor?: Combatant): boolean {
  const spells = ["entangle", "grease", "spike_growth", "web", "insect_plague", "black_tentacles", "sleet_storm", "blade_barrier", "wall_of_thorns", "earthquake"] as const;
  if (violentStormAt(state, zoneId) || spells.some(spell => !(spell === "web" && actor && hasWebWalker(actor)) &&
    spellAreaAt(state, zoneId, spell))) return true;
  return state.difficultAreas?.some(({ zoneIds }) => zoneIds.includes(zoneId)) ?? false;
}

function canJumpPath(state: CombatState, actor: Combatant, path: AdjacentPath, readiedRunUp?: number) {
  const form = wildShapeStats(actor) ?? monsterStats(actor);
  if (!path.jumpable || (actor.kind !== "pc" && !form?.standingLeap) ||
      (readiedRunUp === undefined && state.combatants[state.turnIndex]?.id !== actor.id) ||
      combatConditions(actor).includes("prone") || submerged(state, actor) ||
      state.layout?.zones.some(({ id, underwater }) => id === path.zoneId && underwater) ||
      state.combatants.some(target => target.grapple?.sourceId === actor.id)) return false;
  const strength = form?.strength ?? actor.strengthScore;
  if (strength === undefined) return false;
  const runUp = state.turn?.jumpRunUp;
  const running = readiedRunUp === undefined ? runUp?.zoneId === actor.zoneId && runUp?.feet === 10 : readiedRunUp === 10;
  const secondStory = running && actor.thiefLevel ? Math.max(0, abilityModifier(form?.dex ?? actor.dexterityScore ?? 10)) : 0;
  const high = path.jumpHeight !== undefined;
  const distance = high ? Math.max(0, 3 + abilityModifier(strength)) : strength;
  const standingLeap = high ? form?.standingLeap?.highFeet : form?.standingLeap?.longFeet;
  const base = standingLeap ?? ((running ? distance : Math.floor(distance / 2)) + secondStory);
  const step = readiedRunUp === undefined && state.turn?.stepOfTheWind ? 2 : 1;
  return (path.jumpHeight ?? path.feet) <= base * step * (hasTimedCombatEffect(actor, "jump") ? 3 : 1);
}

export function mountedSteed(state: CombatState, rider: Combatant) {
  return state.combatants.find(actor => actor.summoned?.spell === "find_steed" && actor.summoned.mounted &&
    actor.summoned.casterId === rider.id && actor.zoneId === rider.zoneId && actor.hp > 0 && !actor.withdrawn &&
    rider.hp > 0 && !rider.withdrawn && !rider.wildShape &&
     !combatConditions(actor).includes("prone") &&
     ![rider, actor].some(entry => combatConditions(entry).some(condition =>
       ["banished", "blink ethereal", "unconscious", "paralyzed", "petrified"].includes(condition))));
}

function pathMovementCost(state: CombatState, actor: Combatant, from: string, path: AdjacentPath, mode: PathMode | undefined, jumping = false): number {
  if (solidBarrierBlocks(state, from, path.zoneId) || lifeShellBlocks(state, actor, from, path.zoneId)) return Infinity;
  const hand = handBlocksMovement(state, actor, path.zoneId);
  if (hand === "blocked") return Infinity;
  if (state.spellAreas?.some((area) => area.spell === "forcecage" && area.expiresRound > state.round &&
    area.cageForm === "bars" && area.zoneIds.includes(from) !== area.zoneIds.includes(path.zoneId))) return Infinity;
   if (path.fly && mode !== "fly" && !jumping) return Infinity;
  if (mode === "burrow" && !specializedSpeed(actor, mode)) return Infinity;
   if ((wildShapeStats(actor) ?? monsterStats(actor))?.swimOnly && (!path.swim || !state.layout?.zones.some(({ id, underwater }) => id === path.zoneId && underwater))) {
     return Infinity;
   }
   if (jumping) return path.feet;
  const affected = hand === "difficult" || isDifficultArea(state, from, actor) || isDifficultArea(state, path.zoneId, actor);
  const thorny = spellAreaAt(state, from, "wall_of_thorns") || spellAreaAt(state, path.zoneId, "wall_of_thorns");
  const gust = spellAreaAt(state, from, "gust_of_wind");
  const againstGust = gust && state.layout && gust.sourceId !== actor.id && gust.zoneIds.includes(path.zoneId) &&
    zoneDistance(state.layout, gust.originId, path.zoneId, true) < zoneDistance(state.layout, gust.originId, from, true);
  const wind = spellAreaAt(state, from, "wind_wall") || spellAreaAt(state, path.zoneId, "wind_wall");
  const size = wildShapeStats(actor)?.size ?? actor.size ?? monsterStats(actor)?.size;
  if (wind && mode === "fly" && (size === "Tiny" || size === "Small")) return Infinity;
  const pathCost = actor.landsStride ? path.feet : path.moveCost;
  const terrainCost = hasFreedomOfMovement(actor) ? path.feet : thorny ? path.feet * 4
    : mode === "fly" ? path.feet : affected ? path.feet * 2 : pathCost;
  const extraEffort = Boolean(mode && !specializedSpeed(actor, mode) && !(mode === "swim" && hasFreedomOfMovement(actor)) &&
    !(mode === "climb" && actor.thiefLevel));
  const crawling = actor.conditions.includes("prone");
  return terrainCost + (Number(extraEffort) + Number(crawling) + Number(Boolean(againstGust && !hasFreedomOfMovement(actor)))) * path.feet;
}

export function encounterMovementDistance(state: CombatState, actor: Combatant, from: string, to: string): number {
  return state.layout ? zoneDistance(state.layout, from, to, false,
     (start, path) => pathMovementCost(state, actor, start, path, pathMode(actor, path), start === actor.zoneId && canJumpPath(state, actor, path))) : Infinity;
}

export function encounterDestinations(state: CombatState, actor: Combatant, readied = false, forced = false, readiedRunUp = 0) {
  const { layout } = state;
  if (!layout || !actor.zoneId || swallowedBy(actor) || sphereAround(state, actor) || combatConditions(actor).includes("suspended")) return [];
  const from = actor.zoneId;
  const mount = !forced && mountedSteed(state, actor);
  if (mount && readied) return [];
  const threats = !forced && combatConditions(actor, state).includes("frightened")
    ? state.combatants.filter(source => source.zoneId && !source.withdrawn && (
       actor.intimidatingPresence?.some(effect => !effect.resisted && effect.sourceId === source.id) ||
       actor.monsterAilments?.some(effect => effect.effect === "quasit_scare" && effect.sourceId === source.id) ||
      (!actor.antimagicSuppressed && actor.spellConditions?.some(effect => effect.condition === "frightened" &&
        (effect.spell === "fear" || effect.spell === "eyebite") && effect.sourceId === source.id)))) : [];
  const paths = adjacentPaths(layout, from).flatMap((path) => {
    if (threats.some(source => zoneDistance(layout, path.zoneId, source.zoneId!) < zoneDistance(layout, from, source.zoneId!))) return [];
      const mover = mount || actor;
      const mode = pathMode(mover, path);
      const jumping = !mount && !mode && !forced && canJumpPath(state, actor, path, readied ? readiedRunUp : undefined);
      const moveCost = pathMovementCost(state, mover, from, path, mode, jumping);
    if (!Number.isFinite(moveCost)) return [];
    const zone = layout.zones.find(({ id }) => id === path.zoneId);
     const movement = mount
       ? Math.max(0, remainingMovement(state, mount, mode, true) * (state.turn?.steedAction === "dash" ? 2 : 1) -
           (state.turn?.steedMovementSpent ?? 0))
       : remainingMovement(state, actor, mode, readied);
     return [{ ...path, moveCost, movement, flying: mode === "fly", jumping, name: zone?.name ?? path.zoneId, exit: zone?.exit ?? false }];
  });
  const rule = state.combatants[state.turnIndex]?.id === actor.id ? state.turn?.control : undefined;
  if (rule?.kind === "command") {
    if (rule.word !== "approach" && rule.word !== "flee") return [];
    const source = state.combatants.find(({ id }) => id === rule.sourceId);
    if (!source?.zoneId) return [];
    if (rule.word === "approach") {
      if (zoneDistance(layout, from, source.zoneId, true) <= 5) return [];
      const distance = encounterMovementDistance(state, actor, from, source.zoneId);
      return paths.filter((path) => path.moveCost + encounterMovementDistance(state, actor, path.zoneId, source.zoneId!) === distance);
    }
    const distance = zoneDistance(layout, from, source.zoneId);
    return paths.filter(({ zoneId }) => zoneDistance(layout, zoneId, source.zoneId!) > distance);
  }
  if (rule?.kind === "confusion" && rule.roll < 9) {
    if (rule.direction === undefined) return [];
    const available = paths.filter(({ zoneId, moveCost, movement }) => zoneId !== rule.previousZone && moveCost <= movement)
      .sort((left, right) => left.zoneId.localeCompare(right.zoneId));
    return available.length ? [available[(rule.direction - 1) % available.length]] : [];
  }
  const direction = state.combatants[state.turnIndex]?.id === actor.id ? compulsionDirection(state, actor) : undefined;
  if (direction) {
    const distance = encounterMovementDistance(state, actor, from, direction);
    return paths.filter(({ zoneId }) => encounterMovementDistance(state, actor, zoneId, direction) < distance &&
      !state.spellAreas?.some((area) => ["wall_of_fire", "spike_growth", "incendiary_cloud", "cloudkill", "reverse_gravity"].includes(area.spell) &&
        area.zoneIds.includes(zoneId)));
  }
  return paths;
}

export function placeCombatant(state: CombatState, actor: Combatant, zoneId: string): CombatState {
  const shellCrossed = actor.zoneId && isConcentratingOn(actor, "antilife_shell") && state.combatants.some((other) =>
    other.id !== actor.id && other.hp > 0 && !other.withdrawn && other.zoneId &&
    lifeShellCrossing(state, other.zoneId, actor.zoneId!, zoneId) &&
    !["construct", "undead"].includes(creatureType(other) ?? ""));
  return {
    ...state,
    combatants: state.combatants.map((candidate) =>
      candidate.id === actor.id ? { ...candidate, zoneId, ...(shellCrossed && { concentration: undefined }) } : candidate,
    ),
  };
}
