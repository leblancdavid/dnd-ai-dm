import type { AreaPlacement, CombatState, SpellArea } from "@dnd/shared";
import { clearPathsFrom, zoneDistance } from "./encounter-layout";
import type { Spell } from "./spells";

export function validWallZones(layout: NonNullable<CombatState["layout"]>, zones: readonly string[], limit: number) {
  if (!zones.length || new Set(zones).size !== zones.length) return false;
  let length = 0;
  for (let index = 1; index < zones.length; index++) {
    const step = clearPathsFrom({ layout }, zones[index - 1]).find(({ zoneId, fly }) => zoneId === zones[index] && !fly);
    if (!step) return false;
    length += step.feet;
  }
  return length <= limit;
}

export function wallHeatChoices(layout: NonNullable<CombatState["layout"]>, zones: readonly string[]) {
  return layout.zones.filter(({ id }) => !zones.includes(id) &&
    zones.some((wall) => zoneDistance(layout, wall, id, true) <= 10));
}

export function validWallHeat(layout: NonNullable<CombatState["layout"]>, zones: readonly string[], hot: readonly string[]) {
  const available = wallHeatChoices(layout, zones);
  return new Set(hot).size === hot.length && hot.every((id) => available.some((zone) => zone.id === id));
}

export function validAreaPlacement(state: CombatState, spell: Spell, originId: string, placement: AreaPlacement | undefined,
  reachable: readonly string[],
) {
  const { layout } = state;
  const shape = spell.areaShape;
  if (!shape) return placement === undefined;
  if (!layout) return false;
  const zones = [originId, ...(placement?.additionalZones ?? [])];
  if (new Set(zones).size !== zones.length || zones.some((zone) => !reachable.includes(zone))) return false;
  if (placement?.hotZones !== undefined && spell.key !== "wall_of_fire") return false;
  if (shape.kind === "wall") return validWallZones(layout, zones, shape.length) &&
    validWallHeat(layout, zones, placement?.hotZones ?? []);
  if (shape.kind === "meteors") return zones.length === Math.min(4, reachable.length);
  return zones.length === 1 || zones.every((zone) => clearPathsFrom(state, zone).some(({ zoneId, feet }) =>
    zoneId !== zone && zones.includes(zoneId) && feet <= 10));
}

export function validStoredWall(state: CombatState, spell: Spell, area: SpellArea) {
  const { layout } = state;
  return Boolean(layout && spell.areaShape?.kind === "wall" && area.zoneIds[0] === area.originId &&
    area.zoneIds.length <= 10 && validWallZones(layout, area.zoneIds, spell.areaShape.length) &&
    validWallHeat(layout, area.zoneIds, area.hotZoneIds ?? []));
}
