import { z } from "zod";

export const SKILLS = [
  "acrobatics",
  "animalHandling",
  "arcana",
  "athletics",
  "deception",
  "history",
  "insight",
  "intimidation",
  "investigation",
  "medicine",
  "nature",
  "perception",
  "performance",
  "persuasion",
  "religion",
  "sleightOfHand",
  "stealth",
  "survival",
] as const;
export type Skill = (typeof SKILLS)[number];
export const SkillSchema = z.enum(SKILLS);

export const RangerTerrainSchema = z.enum(["arctic", "coast", "desert", "forest", "grassland", "mountain", "swamp", "underdark"]);
export const FavoredCreatureSchema = z.enum([
  "aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend",
  "giant", "monstrosity", "ooze", "plant", "undead",
]);
export const EnemySubjectSchema = z.union([
  z.object({ type: FavoredCreatureSchema }),
  z.object({ type: z.literal("humanoid"), people: z.string().trim().min(1).max(60) }),
]);

export const SkillCheckSchema = z.object({
  skill: SkillSchema,
  historySubject: z.enum(["stonework", "magic-item", "alchemy", "technology"]).optional()
    .describe("History only: origin of stonework, or magical items, alchemical objects or technological devices."),
  withDragon: z.literal(true).optional().describe("True for a Charisma check while directly interacting with a creature the hero knows is a dragon."),
  relatedTerrain: RangerTerrainSchema.optional().describe("The terrain this Intelligence or Wisdom check concerns. Omit for checks unrelated to the terrain."),
  enemySubject: z.object({ creature: EnemySubjectSchema, purpose: z.enum(["track", "recall"]) }).optional()
    .describe("Only for Wisdom (Survival) to track a creature or an Intelligence check to recall information about it. Do not use for first discovering its identity."),
  dc: z.number().int().min(1).max(30).describe("Base DC: 10 easy, 15 medium, 20 hard."),
  reason: z.string().trim().min(1).max(200).describe("What the hero is attempting, in a short phrase."),
  advantage: z.boolean().optional(),
  disadvantage: z.boolean().optional(),
});
export type SkillCheck = z.infer<typeof SkillCheckSchema>;
