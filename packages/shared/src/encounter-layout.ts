import { z } from "zod";

export const EncounterPresetSchema = z.enum([
  "close-quarters", "open-approach", "barricaded-approach", "shadowed-ruins", "unlit-cavern",
  "rocky-escarpment", "flooded-crossing", "snowbound-pass", "sunlit-clearing", "broken-bridge", "earthen-bank",
  "submerged-grotto", "raised-landing",
]);
export type EncounterPreset = z.infer<typeof EncounterPresetSchema>;

const zoneId = z.string().min(1).max(80);
export const DivineSenseSiteSchema = z.object({
  zoneId,
  name: z.string().trim().min(1).max(80),
  type: z.enum(["consecrated", "desecrated"]),
});
export type DivineSenseSite = z.infer<typeof DivineSenseSiteSchema>;
export const EncounterTaskKindSchema = z.enum(["lock", "trap", "sleight-of-hand", "use-object"]);
export const ENCOUNTER_TASK_LABELS = {
  lock: "Open lock", trap: "Disarm trap", "sleight-of-hand": "Sleight of Hand", "use-object": "Use Object",
} satisfies Record<z.infer<typeof EncounterTaskKindSchema>, string>;
export const EncounterTaskInputSchema = z.object({
  kind: EncounterTaskKindSchema,
  name: z.string().trim().min(1).max(80),
  zoneId,
  dc: z.number().int().min(1).max(30).optional(),
}).refine(({ kind, dc }) => kind === "use-object" ? dc === undefined : dc !== undefined,
  "Set a DC for checks; Use Object tasks require no roll.");
export type EncounterTaskInput = z.infer<typeof EncounterTaskInputSchema>;
const taskText=z.string().trim().min(3).max(80);
const consequence=z.string().trim().min(5).max(140);
export const BattleMissionSchema=z.object({
  goal:taskText,
  // Only prepared close-quarters rosters opt into the calibrated clocks.
  rosterLevel:z.number().int().min(2).max(5).optional(),
  actions:z.tuple([taskText,taskText,taskText]),
  saved:consequence,partial:consequence,lost:consequence,
}).refine(m=>new Set(m.actions).size===3,"Choose three distinct rescue actions.");
export type BattleMission=z.infer<typeof BattleMissionSchema>;
const EncounterTaskSchema = EncounterTaskInputSchema.safeExtend({
  id: zoneId,
  completed: z.literal(true).optional(),
  rescue:z.object({actorId:zoneId,round:z.number().int().positive()}).optional(),
});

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
      jumpable: z.literal(true).optional(),
      jumpHeight: z.number().int().min(1).max(30).optional(),
    burrow: z.literal(true).optional(),
    blocksLineOfEffect: z.boolean().optional(),
  })).min(1).max(60),
  partyStart: zoneId,
  enemyStart: zoneId,
   tasks: z.array(EncounterTaskSchema).max(12).optional(),
   mission:z.object({goal:taskText,byRound:z.number().int().min(1).max(10),
     taskIds:z.array(zoneId).max(3)}).optional(),
   divineSenseSites: z.array(DivineSenseSiteSchema).max(12).optional(),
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
  if (layout.tasks && (new Set(layout.tasks.map(task => task.id)).size !== layout.tasks.length ||
      layout.tasks.some(task => !ids.has(task.zoneId)))) {
    ctx.addIssue({ code: "custom", path: ["tasks"], message: "Encounter tasks need unique IDs and defined zones." });
    return;
  }
  const mission=layout.mission;
  if(layout.tasks?.some(t=>t.rescue && (!t.completed || !mission?.taskIds.includes(t.id) ||
      t.rescue.round>mission.byRound)))
    ctx.addIssue({code:"custom",path:["tasks"],message:"A rescue requires a completed mission task within the deadline."});
  if(mission && (new Set(mission.taskIds).size!==mission.taskIds.length ||
      mission.taskIds.some(id=>!layout.tasks?.some(t=>t.id===id && t.zoneId===layout.partyStart && t.kind==="use-object"))))
    ctx.addIssue({code:"custom",path:["mission"],message:"Mission tasks must be distinct objects at the party start."});
   if (layout.paths.some(({ climb, swim, fly, burrow }) => [climb, swim, fly, burrow].filter(Boolean).length > 1)) {
    ctx.addIssue({ code: "custom", path: ["paths"], message: "A path can require only one of climbing, swimming, flying, or burrowing." });
   }
   if (layout.divineSenseSites?.some(site => !ids.has(site.zoneId))) {
     ctx.addIssue({ code: "custom", path: ["divineSenseSites"], message: "Divine Sense sites must reference encounter zones." });
   }
    if (layout.paths.some(({ jumpable, fly, blocksLineOfEffect }) => jumpable && (!fly || blocksLineOfEffect))) {
     ctx.addIssue({ code: "custom", path: ["paths"], message: "A jumpable path must be an open gap marked for flight." });
   }
  const connected = new Set([layout.partyStart]);
  for (const _zone of layout.zones) {
    for (const { from, to } of layout.paths) {
      if (connected.has(from)) connected.add(to);
      if (connected.has(to)) connected.add(from);
    }
    if (layout.paths.some(path => path.jumpHeight !== undefined && (!path.jumpable || path.jumpHeight > path.feet))) {
      ctx.addIssue({ code: "custom", path: ["paths"], message: "Set a jump height no greater than the movement cost on a jumpable path." });
    }
  }
  if (connected.size !== ids.size) {
    ctx.addIssue({ code: "custom", path: ["paths"], message: "Encounter zones must be connected." });
  }
});
export type EncounterLayout = z.infer<typeof EncounterLayoutSchema>;
