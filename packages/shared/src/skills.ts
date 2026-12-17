import { z } from "zod";

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];
export const AbilitySchema = z.enum(ABILITIES);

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

export const ToolProficiencySchema = z.enum(["Alchemist’s supplies", "Brewer’s supplies", "Calligrapher’s supplies",
  "Carpenter’s tools", "Cartographer’s tools", "Cobbler’s tools", "Cook’s utensils", "Glassblower’s tools",
  "Jeweler’s tools", "Leatherworker’s tools", "Mason’s tools", "Painter’s supplies", "Potter’s tools", "Smith’s tools",
  "Tinker’s tools", "Weaver’s tools", "Woodcarver’s tools", "Disguise kit", "Forgery kit", "Herbalism kit",
  "Navigator’s tools", "Poisoner’s kit", "Thieves’ tools", "Dice set", "Playing card set", "Bagpipes", "Drum",
  "Dulcimer", "Flute", "Lute", "Lyre", "Horn", "Pan flute", "Shawm", "Viol", "Land vehicles", "Water vehicles"]);

export const ToolCheckSchema = z.object({
  tool: ToolProficiencySchema,
  ability: AbilitySchema,
  dc: z.number().int().min(1).max(30),
  reason: z.string().trim().min(1).max(200),
  available: z.literal(true).describe("The DM confirmed the hero can use this tool in the scene."),
  advantage: z.boolean().optional(),
  disadvantage: z.boolean().optional(),
  relatedTerrain: RangerTerrainSchema.optional().describe("Only for Intelligence or Wisdom checks related to the terrain."),
});
export type ToolCheck = z.infer<typeof ToolCheckSchema>;
export type ExplorationCheck = SkillCheck | ToolCheck;

const d20Face = z.number().int().min(1).max(20);
export const StoredCheckRollSchema = z.object({
  natural: d20Face,
  discarded: d20Face.nullable(),
  effectiveFace: d20Face.optional(),
  modifier: z.number().int().min(-100).max(100),
  total: z.number().int().min(-100).max(120),
  rolledTotal: z.number().int().min(-100).max(120).optional(),
  mode: z.enum(["normal", "advantage", "disadvantage"]),
}).refine(roll => {
  const { natural, discarded, effectiveFace, modifier, total, rolledTotal, mode } = roll;
  return (mode === "normal" ? discarded === null : discarded !== null &&
    (mode === "advantage" ? natural >= discarded : natural <= discarded)) &&
    (effectiveFace === undefined || effectiveFace > natural) &&
    (rolledTotal ?? total) === (effectiveFace ?? natural) + modifier &&
    (rolledTotal === undefined || rolledTotal < total);
}, "The saved check must match the rolled faces and modifiers.");
export type StoredCheckRoll = z.infer<typeof StoredCheckRollSchema>;
