import type { CombatState, PrismaticLayerEvidenceSchema } from "@dnd/shared";
import type { z } from "zod";

export function removePrismaticLayer(state: CombatState, sourceId: string, originId: string,
  evidence: z.infer<typeof PrismaticLayerEvidenceSchema>,
) {
  const wall = state.spellAreas?.find((area) => area.spell === "prismatic_wall" && area.sourceId === sourceId &&
    area.originId === originId && area.expiresRound > state.round);
  if (!wall) return { ok: false as const, error: "Choose an active Prismatic Wall." };
  const cleared = wall.layersRemoved ?? 0;
  const cancels = evidence.kind === "rod-of-cancellation";
  const correct = evidence.kind === "damage" ? cleared === 0 && evidence.damageType === "cold" && evidence.amount >= 25 ||
    cleared === 2 && evidence.damageType === "force" && evidence.amount >= 60 ||
    cleared === 4 && evidence.damageType === "fire" && evidence.amount >= 25 :
    (["", "strong-wind", "", "portal", "", "daylight", "dispel-magic"] as const)[cleared] === evidence.kind;
  if (!cancels && !correct) return { ok: false as const, error: "This effect does not destroy the outermost intact layer." };
  const colors = ["red", "orange", "yellow", "green", "blue", "indigo", "violet"];
  return { ok: true as const, state: { ...state, spellAreas: state.spellAreas!.flatMap((area) =>
    area !== wall ? [area] : cancels || cleared === 6 ? [] : [{ ...area, layersRemoved: cleared + 1 }]) },
    summary: cancels ? "The rod of cancellation destroys Prismatic Wall." : `The ${colors[cleared]} layer of Prismatic Wall is destroyed.` };
}
