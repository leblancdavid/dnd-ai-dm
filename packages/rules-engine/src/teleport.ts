import type { TeleportFamiliarity } from "@dnd/shared";
import { defaultRng, rollDice, rollDie, type Rng, type Roll } from "./dice";

const thresholds: Record<TeleportFamiliarity, readonly [mishap: number, similar: number, offTarget: number]> = {
  "permanent circle": [0, 0, 0],
  "associated object": [0, 0, 0],
  "very familiar": [5, 13, 24],
  "seen casually": [33, 43, 53],
  "viewed once": [43, 53, 73],
  description: [43, 53, 73],
  "false destination": [50, 100, 100],
};
const directions = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;

export function resolveTeleport(familiarity: TeleportFamiliarity, rng: Rng = defaultRng) {
  const [mishap, similar, offTarget] = thresholds[familiarity];
  const rolls: number[] = [];
  const damageRolls: Roll[] = [];
  if (!offTarget) return { outcome: "on target" as const, rolls, damageRolls };
  for (let attempt = 0; attempt < 64; attempt++) {
    const roll = rollDie(100, rng);
    rolls.push(roll);
    if (roll <= mishap) {
      damageRolls.push(rollDice(3, 10, 0, rng));
      continue;
    }
    if (roll <= similar) return { outcome: "similar area" as const, rolls, damageRolls };
    if (roll <= offTarget) {
      const percent = rollDie(10, rng) * rollDie(10, rng);
      const direction = directions[rollDie(8, rng) - 1];
      return { outcome: "off target" as const, rolls, damageRolls, percent, direction };
    }
    return { outcome: "on target" as const, rolls, damageRolls };
  }
  // Leave resolution to the DM if a custom roller produces an unending run of mishaps.
  return { outcome: "unresolved" as const, rolls, damageRolls };
}
