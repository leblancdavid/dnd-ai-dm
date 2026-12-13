import { z } from "zod";

export const EncounterPresetSchema = z.enum([
  "close-quarters", "open-approach", "barricaded-approach", "shadowed-ruins", "unlit-cavern",
  "rocky-escarpment", "flooded-crossing", "snowbound-pass", "sunlit-clearing", "broken-bridge", "earthen-bank",
  "submerged-grotto",
]);
export type EncounterPreset = z.infer<typeof EncounterPresetSchema>;

const zoneId = z.string().min(1).max(80);
export const EncounterLayoutSchema = z.object({
  zones: z.array(z.object({
    id: zoneId,
    name: z.string().min(1).max(80),
    exit: z.boolean().optional(),
    halfCover: z.boolean().optional(),
    threeQuartersCover: z.boolean().optional(),
    obscured: z.literal("heavy").optional(),
    darkness: z.enum(["natural", "magical"]).optional(),
    snowy: z.literal(true).optional(),
    sunlight: z.literal(true).optional(),
    underwater: z.literal(true).optional(),
    rocky: z.literal(true).optional(),
  })).min(2).max(20),
  paths: z.array(z.object({
    from: zoneId,
    to: zoneId,
    feet: z.number().int().min(5).max(600).multipleOf(5),
    difficult: z.boolean().optional(),
    climb: z.literal(true).optional(),
    swim: z.literal(true).optional(),
    fly: z.literal(true).optional(),
    burrow: z.literal(true).optional(),
    blocksLineOfEffect: z.boolean().optional(),
  })).min(1).max(60),
  partyStart: zoneId,
  enemyStart: zoneId,
}).superRefine((layout, ctx) => {
  const ids = new Set(layout.zones.map(({ id }) => id));
  const paths = new Set(layout.paths.map(({ from, to }) => JSON.stringify([from, to].sort())));
  const invalid = ids.size !== layout.zones.length ||
    paths.size !== layout.paths.length ||
    !ids.has(layout.partyStart) || !ids.has(layout.enemyStart) ||
    layout.paths.some(({ from, to }) => from === to || !ids.has(from) || !ids.has(to));
  if (invalid) {
    ctx.addIssue({ code: "custom", message: "Encounter paths and starts must reference distinct, defined zones." });
    return;
  }
  if (layout.paths.some(({ climb, swim, fly, burrow }) => [climb, swim, fly, burrow].filter(Boolean).length > 1)) {
    ctx.addIssue({ code: "custom", path: ["paths"], message: "A path can require only one of climbing, swimming, flying, or burrowing." });
  }
  const connected = new Set([layout.partyStart]);
  for (const _zone of layout.zones) {
    for (const { from, to } of layout.paths) {
      if (connected.has(from)) connected.add(to);
      if (connected.has(to)) connected.add(from);
    }
  }
  if (connected.size !== ids.size) {
    ctx.addIssue({ code: "custom", path: ["paths"], message: "Encounter zones must be connected." });
  }
});
export type EncounterLayout = z.infer<typeof EncounterLayoutSchema>;
