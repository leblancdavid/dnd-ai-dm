import {
  DEFAULT_COMBAT_APPROACH_FEET,
  type Character,
  type CombatApproaches,
  type CombatState,
  type PartyScenes,
} from "@dnd/shared";

export function prepareCombatTravel(
  scenes: PartyScenes | undefined,
  party: Character[],
  approaches: CombatApproaches = [],
): { travel?: CombatState["travel"]; error?: never } | { error: string; travel?: never } {
  const distantScenes = scenes?.slice(1) ?? [];
  if (approaches.some(({ location }) => !distantScenes.some((scene) => scene.location === location))) {
    return { error: "Set approach distances only for recorded scenes outside this encounter." };
  }
  const travel = distantScenes.flatMap(({ location, playerIds }) => {
    const approach = approaches.find((entry) => entry.location === location);
    return party.flatMap(({ id, playerId, hp }) => hp > 0 && playerId && playerIds.includes(playerId)
      ? [{ characterId: id, remainingFeet: approach?.distanceFeet ?? DEFAULT_COMBAT_APPROACH_FEET, aware: approach?.aware ?? false, actedRound: 0 }] : []);
  });
  return travel.length ? { travel } : {};
}
