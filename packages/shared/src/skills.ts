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

export const SkillCheckSchema = z.object({
  skill: SkillSchema,
  historySubject: z.enum(["stonework", "magic-item", "alchemy", "technology"]).optional()
    .describe("History only: origin of stonework, or magical items, alchemical objects or technological devices."),
  withDragon: z.literal(true).optional().describe("True for a Charisma check while directly interacting with a creature the hero knows is a dragon."),
  dc: z.number().int().min(1).max(30).describe("Base DC: 10 easy, 15 medium, 20 hard."),
  reason: z.string().trim().min(1).max(200).describe("What the hero is attempting, in a short phrase."),
  advantage: z.boolean().optional(),
  disadvantage: z.boolean().optional(),
});
export type SkillCheck = z.infer<typeof SkillCheckSchema>;
