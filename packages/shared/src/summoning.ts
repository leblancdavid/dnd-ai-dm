import { z } from "zod";

export const SUMMONING_SPELLS = [
  "animate_dead", "animate_objects", "conjure_animals", "conjure_celestial", "conjure_elemental", "conjure_fey",
  "conjure_minor_elementals", "conjure_woodland_beings", "create_undead", "giant_insect",
] as const;
export const SummoningSpellSchema = z.enum(SUMMONING_SPELLS);
export type SummoningSpell = z.infer<typeof SummoningSpellSchema>;
const id = z.string().min(1).max(200);
const label = z.string().trim().min(1).max(160);
const minute = z.number().int().nonnegative().safe();
const creatureGroup = z.object({
  profile: id, count: z.number().int().min(1).max(32),
});
export const AnimatedObjectSchema = z.object({
  size: z.enum(["Tiny", "Small", "Medium", "Large", "Huge"]),
  mobility: z.enum(["walk", "fly", "fixed"]),
  damageType: z.enum(["bludgeoning", "piercing", "slashing"]).optional(),
});
export const InsectProfileSchema = z.enum(["giant_centipede", "giant_spider", "giant_wasp", "giant_scorpion"]);
const undeadOperation = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("create"), bodies: z.array(z.object({ remains: label,
    profile: z.enum(["skeleton", "zombie", "ghoul", "ghast", "wight", "mummy"]) })).min(1).max(16) }),
  z.object({ mode: z.literal("renew"), memberIds: z.array(id).min(1).max(16) }),
]);
export const SummonCastSchema = z.discriminatedUnion("spell", [
  z.object({ spell: z.enum(["conjure_animals", "conjure_minor_elementals", "conjure_woodland_beings"]),
    tier: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8)]), roster: z.array(creatureGroup).min(1).max(32) }),
  z.object({ spell: z.enum(["conjure_celestial", "conjure_fey"]), profile: id }),
  z.object({ spell: z.literal("conjure_elemental"), profile: id, element: z.enum(["air", "earth", "fire", "water"]) }),
  z.object({ spell: z.literal("giant_insect"), profile: InsectProfileSchema, count: z.number().int().min(1).max(10) }),
  z.object({ spell: z.literal("animate_objects"), objects: z.array(AnimatedObjectSchema.extend({
    count: z.number().int().min(1).max(18),
  })).min(1).max(18) }),
  z.object({ spell: z.literal("animate_dead"), operation: undeadOperation }),
  z.object({ spell: z.literal("create_undead"), operation: undeadOperation, atNight: z.literal(true) }),
]);
export type SummonCast = z.infer<typeof SummonCastSchema>;

export const FamiliarShapeSchema = z.enum(["true-form", "rat", "raven", "spider", "bat", "centipede", "toad"]);
export const AlternateFamiliarShapeSchema = FamiliarShapeSchema.exclude(["true-form"]);

export const SummonOrderSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("defend") }),
  z.object({ kind: z.literal("attack"), targetId: id }),
  z.object({ kind: z.literal("move"), zoneId: id }),
  z.object({ kind: z.literal("help"), targetId: id }),
  z.object({ kind: z.literal("shapechange"), shape: FamiliarShapeSchema }),
  z.object({ kind: z.literal("invisibility") }),
  z.object({ kind: z.literal("scare"), targetId: id }),
]);
const summonFields = {
  id, name: label, hp: z.number().int().min(1).max(1000), instruction: label.optional(),
  controlledUntilMinute: minute.optional(), remains: label.optional(),
};
export const SummonMemberSchema = z.discriminatedUnion("kind", [
  z.object({ ...summonFields, kind: z.literal("creature"), profile: id }),
  z.object({ ...summonFields, kind: z.literal("object"), object: AnimatedObjectSchema }),
]);
export type SummonMember = z.infer<typeof SummonMemberSchema>;

export const SummonedCombatantSchema = z.object({
  spell: z.enum([...SUMMONING_SPELLS, "find_familiar", "find_steed"]), casterId: id, concentrationId: id.optional(), memberId: id,
  familiarSpirit: z.enum(["celestial", "fey", "fiend"]).optional(),
  familiarShape: AlternateFamiliarShapeSchema.optional(),
  familiarScareSpent: z.literal(true).optional(),
  mounted: z.literal(true).optional(),
  expiresRound: z.number().int().positive().safe().optional(),
  object: AnimatedObjectSchema.optional(), order: SummonOrderSchema.optional(), hostile: z.literal(true).optional(),
});

export const SummonJournalActionSchema = z.object({
  kind: z.literal("summon-journal"), effectId: id, sceneConfirmed: z.literal(true),
  event: z.discriminatedUnion("type", [
    z.object({ type: z.literal("order"), memberIds: z.array(id).min(1).max(32), instruction: label,
      farthestFeet: z.number().min(0).max(500).optional() }),
    z.object({ type: z.literal("damage"), memberId: id, damage: z.number().int().min(1).max(1000) }),
    z.object({ type: z.literal("dismiss-insect"), memberId: id }),
  ]),
});
export type SummonJournalAction = z.infer<typeof SummonJournalActionSchema>;
