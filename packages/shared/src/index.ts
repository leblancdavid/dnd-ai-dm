import { z } from "zod";
import { CHRISTMAS_STORIES } from "./campaign-templates";
import { SummonedCombatantSchema, SummonCastSchema, SummonOrderSchema } from "./summoning";
import {
  CampaignLevelRangeSchema,
  CampaignLengthSchema,
  CharacterLevelSchema,
  DEFAULT_CAMPAIGN_LEVEL_RANGE,
  DEFAULT_PARTY_RANGE,
  DEFAULT_PLAYER_EXPERIENCE,
  DEFAULT_STORY_LANGUAGE,
  DEFAULT_DECISION_LEADER_LIMIT,
  DecisionLeaderLimitSchema,
  EXPLORATION_SPELL_KEYS,
  GeneratedBlueprintSchema,
  OneOffHoursSchema,
  ONE_OFF_HOURS,
  OpeningDecisionSchema,
  PartyRangeSchema,
  PlayerExperienceSchema,
  StoryLanguageSchema,
  type CampaignPlan,
  type CampaignPlayView,
} from "./campaign-play";
import type { EncounterLayout, EncounterPreset, EncounterTaskInput } from "./encounter-layout";
import { EquipmentSchema, GearKeySchema, WeaponKeySchema } from "./equipment";
import { STARTING_LOADOUTS } from "./starting-loadouts";
export { STARTING_LOADOUTS };
import { HealingPotionTierSchema, ItemInventorySchema } from "./item-inventory";
import type { NarrationClip } from "./narration";
import { ABILITIES, AbilitySchema, FavoredCreatureSchema, RangerTerrainSchema, SkillSchema, ToolProficiencySchema,
  type Ability, type Skill, type StoredCheckRoll } from "./skills";

export * from "./campaign-play";
export * from "./story-bible";
export * from "./character-names";
export * from "./encounter-layout";
export * from "./equipment";
export * from "./item-inventory";
export { default as MARKET_DATA } from "./srd-market.generated.json" with { type: "json" };
export * from "./player-tool-event";
export * from "./skills";

/* ------------------------------------------------------------------ */
/* Abilities & skills                                                  */
/* ------------------------------------------------------------------ */

export type AbilityScores = Record<Ability, number>;

export const AbilityScoresSchema = z.object({
  str: z.number().int().min(1).max(30),
  dex: z.number().int().min(1).max(30),
  con: z.number().int().min(1).max(30),
  int: z.number().int().min(1).max(30),
  wis: z.number().int().min(1).max(30),
  cha: z.number().int().min(1).max(30),
});

export const ABILITY_LABELS: Record<Ability, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

export const DamageTypeSchema = z.enum([
  "acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic",
  "piercing", "poison", "psychic", "radiant", "slashing", "thunder",
]);
export type DamageType = z.infer<typeof DamageTypeSchema>;

export const CombatVulnerabilitySchema = z.object({
  type: DamageTypeSchema.or(z.literal("all")),
  source: z.string().trim().min(1).max(100),
});

export const SPELL_KEYS = [
  "fire_bolt",
  "ray_of_frost",
  "shocking_grasp",
  "sacred_flame",
  "toll_the_dead",
  "magic_missile",
  "burning_hands",
  "thunderwave",
  "cure_wounds",
  "healing_word",
  "guiding_bolt",
  "inflict_wounds",
  "shield_of_faith",
  "shatter",
  "fireball",
  "shield",
  "poison_spray",
  "vicious_mockery",
  "blight",
  "blur",
  "expeditious_retreat",
  "spare_the_dying",
  "acid_splash",
  "eldritch_blast",
  "scorching_ray",
  "mass_healing_word",
  "mass_cure_wounds",
  "chain_lightning",
  "hold_person",
  "hold_monster",
  "blindness_deafness",
  "power_word_stun",
  "lesser_restoration",
  "heal",
  "protection_from_poison",
  "protection_from_energy",
  "lightning_bolt",
  "cone_of_cold",
  "misty_step",
  "dimension_door",
  "false_life",
  "heroism",
  "circle_of_death",
  "finger_of_death",
  "sunburst",
  "death_ward",
  "power_word_kill",
  "disintegrate",
  "chill_touch",
  "true_strike",
  "light",
  "produce_flame",
  "shillelagh",
  "guidance",
  "resistance",
  "dancing_lights",
  "message",
  "minor_illusion",
  "druidcraft",
  "prestidigitation",
  "thaumaturgy",
  "mage_hand",
  "mending",
  "ice_storm",
  "flame_strike",
  "sleep",
  "color_spray",
  "bless",
  "bane",
  "barkskin",
  "protection_from_evil_and_good",
  "divine_favor",
  "ray_of_enfeeblement",
  "mage_armor",
  "longstrider",
  "acid_arrow",
  "aid",
  "darkvision",
  "see_invisibility",
  "invisibility",
  "greater_invisibility",
  "fly",
  "spider_climb",
  "stoneskin",
  "magic_weapon",
  "faerie_fire",
  "entangle",
  "hypnotic_pattern",
  "hideous_laughter",
  "grease",
  "darkness",
  "daylight",
  "silence",
  "fog_cloud",
  "freezing_sphere",
  "command", "confusion", "flesh_to_stone", "maze", "divine_word", "feeblemind", "weird", "bestow_curse", "contagion", "branding_smite",
  ...EXPLORATION_SPELL_KEYS,
  "spiritual_weapon", "freedom_of_movement", "revivify", "raise_dead", "resurrection", "true_resurrection",
  "greater_restoration", "remove_curse", "dispel_magic", "speak_with_dead",
  "counterspell",
  "haste", "slow", "mirror_image", "hunters_mark", "enlarge_reduce", "fear", "harm", "banishment",
  "moonbeam", "spike_growth", "insect_plague", "cloudkill", "incendiary_cloud", "web", "stinking_cloud", "spirit_guardians",
  "black_tentacles", "sleet_storm", "wall_of_fire", "blade_barrier", "wall_of_thorns", "wind_wall",
  "guardian_of_faith", "fire_storm", "meteor_swarm", "fire_shield",
  "reincarnate",
  "flame_blade", "vampiric_touch", "arcane_sword", "heat_metal", "call_lightning", "sunbeam", "flaming_sphere", "eyebite", "gust_of_wind", "blink",
  "phantasmal_killer", "irresistible_dance",
  "beacon_of_hope",
  "prayer_of_healing",
  "mass_heal",
  "sanctuary", "warding_bond", "holy_aura", "dispel_evil_and_good", "resilient_sphere", "antilife_shell",
  "globe_of_invulnerability", "forcecage", "wall_of_force", "wall_of_stone",
  "arcane_hand", "compulsion", "delayed_blast_fireball", "earthquake", "prismatic_spray", "reverse_gravity",
  "storm_of_vengeance", "telekinesis", "time_stop", "wall_of_ice",
  "animal_shapes", "polymorph", "shapechange", "true_polymorph", "prismatic_wall", "wish", "feather_fall", "hellish_rebuke",
  "antimagic_field", "astral_projection", "contingency", "magic_jar",
] as const;
export type SpellKey = (typeof SPELL_KEYS)[number];
export const SpellKeySchema = z.enum([...SPELL_KEYS] as [SpellKey, ...SpellKey[]]);

export const SKILL_LABELS: Record<Skill, string> = {
  acrobatics: "Acrobatics",
  animalHandling: "Animal Handling",
  arcana: "Arcana",
  athletics: "Athletics",
  deception: "Deception",
  history: "History",
  insight: "Insight",
  intimidation: "Intimidation",
  investigation: "Investigation",
  medicine: "Medicine",
  nature: "Nature",
  perception: "Perception",
  performance: "Performance",
  persuasion: "Persuasion",
  religion: "Religion",
  sleightOfHand: "Sleight of Hand",
  stealth: "Stealth",
  survival: "Survival",
};

/* ------------------------------------------------------------------ */
/* Characters & players                                                */
/* ------------------------------------------------------------------ */

export const CLASS_NAMES = [
  "fighter",
  "rogue",
  "wizard",
  "cleric",
  "ranger",
  "barbarian",
  "bard",
  "druid",
  "monk",
  "paladin",
  "sorcerer",
  "warlock",
] as const;
export type ClassName = (typeof CLASS_NAMES)[number];
export const ClassNameSchema = z.enum([...CLASS_NAMES] as [ClassName, ...ClassName[]]);

export const FightingStyleSchema = z.enum(["archery", "defense", "dueling", "great_weapon_fighting", "two_weapon_fighting", "protection"]);
export type FightingStyle = z.infer<typeof FightingStyleSchema>;
const MartialArchetypeSchema = z.enum(["champion", "open_hand", "devotion", "berserker", "thief", "hunter"]);
const HunterMultiattackSchema = z.enum(["volley", "whirlwind"]);
export const HuntersPreySchema = z.enum(["colossus_slayer", "giant_killer", "horde_breaker"]);
const DefensiveTacticsSchema = z.enum(["escape_the_horde", "steel_will"]);
const SuperiorDefenseSchema = z.enum(["evasion", "uncanny_dodge"]);
export const MartialTrainingSchema = z.object({
  archetype: MartialArchetypeSchema.optional(),
  huntersPrey: HuntersPreySchema.optional(),
  multiattack: HunterMultiattackSchema.optional(),
  defensiveTactics: DefensiveTacticsSchema.optional(),
  superiorDefense: SuperiorDefenseSchema.optional(),
  styles: z.array(FightingStyleSchema).max(2),
}).refine(({ styles }) => new Set(styles).size === styles.length, "Fighting styles must be distinct.");
export type MartialTraining = z.infer<typeof MartialTrainingSchema>;
export const ChooseMartialTrainingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("huntersPrey"), huntersPrey: HuntersPreySchema }),
  z.object({ kind: z.literal("multiattack"), multiattack: HunterMultiattackSchema }),
  z.object({ kind: z.literal("defensiveTactics"), defensiveTactics: DefensiveTacticsSchema }),
  z.object({ kind: z.literal("superiorDefense"), superiorDefense: SuperiorDefenseSchema }),
  z.object({ kind: z.literal("archetype"), archetype: MartialArchetypeSchema }),
  z.object({ kind: z.literal("style"), style: FightingStyleSchema }),
]);
export type ChooseMartialTrainingInput = z.infer<typeof ChooseMartialTrainingSchema>;
export const ChooseDivineDomainSchema = z.object({ domain: z.literal("life") });

export const LINEAGE_KEYS = [
  "human", "hill_dwarf", "high_elf", "lightfoot_halfling", "dragonborn",
  "rock_gnome", "half_elf", "half_orc", "tiefling",
] as const;
export const DRAGON_ANCESTRIES = ["black", "blue", "brass", "bronze", "copper", "gold", "green", "red", "silver", "white"] as const;
export const DragonAncestrySchema = z.enum(DRAGON_ANCESTRIES);
export type DragonAncestry = z.infer<typeof DragonAncestrySchema>;
export const HIGH_ELF_CANTRIPS = ["fire_bolt", "light", "mage_hand", "message", "minor_illusion", "prestidigitation", "ray_of_frost"] as const;
export const HighElfCantripSchema = z.enum(HIGH_ELF_CANTRIPS);
const LineageSchema = z.discriminatedUnion("key", [
  z.object({
    key: z.literal("half_elf"),
    abilityChoices: z.tuple([z.enum(["str", "dex", "con", "int", "wis"]), z.enum(["str", "dex", "con", "int", "wis"])]),
    skillChoices: z.tuple([SkillSchema, SkillSchema]),
  }),
  z.object({ key: z.literal("dragonborn"), dragon: DragonAncestrySchema.optional() }),
  z.object({ key: z.literal("high_elf"), cantrip: HighElfCantripSchema.optional() }),
  z.object({
    key: z.enum(["human", "hill_dwarf", "lightfoot_halfling", "rock_gnome", "half_orc", "tiefling"]),
  }),
]).superRefine((lineage, context) => {
  if (lineage.key !== "half_elf") return;
  for (const field of ["abilityChoices", "skillChoices"] as const) {
    if (lineage[field][0] === lineage[field][1]) {
      context.addIssue({ code: "custom", path: [field], message: "Choose two different options." });
    }
  }
});
export { LineageSchema };
export type Lineage = z.infer<typeof LineageSchema>;

/** Feats a character can take instead of an Ability Score Improvement. */
export const FEAT_KEYS = ["tough", "alert", "observant", "skilled", "grappler"] as const;
export type FeatKey = (typeof FEAT_KEYS)[number];
export const FeatKeySchema = z.enum([...FEAT_KEYS] as [FeatKey, ...FeatKey[]]);

export const LifeStateSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("dying"),
    successes: z.number().int().min(0).max(2),
    failures: z.number().int().min(0).max(2),
  }),
  z.object({ status: z.literal("stable") }),
  z.object({ status: z.literal("dead") }),
]);
export type LifeState = z.infer<typeof LifeStateSchema>;

export const LanguageSchema = z.enum(["Common", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc",
  "Abyssal", "Celestial", "Draconic", "Deep Speech", "Infernal", "Primordial", "Sylvan", "Undercommon"]);
export const BackgroundSchema = z.object({
  name: z.enum(["Acolyte", "Custom"]),
  skills: z.tuple([SkillSchema, SkillSchema]),
  training: z.tuple([LanguageSchema.or(ToolProficiencySchema), LanguageSchema.or(ToolProficiencySchema)]),
}).refine(({ name, skills, training }) => skills[0] !== skills[1] && training[0] !== training[1] &&
  (name === "Custom" || training.every((choice) => LanguageSchema.safeParse(choice).success)));
export type Background = z.infer<typeof BackgroundSchema>;

const InspirationSides = z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]);
export const InvocationSchema = z.enum([
  "agonizing_blast", "eldritch_spear", "repelling_blast", "beguiling_influence", "devils_sight",
  "beast_speech", "eldritch_sight", "mask_of_many_faces", "misty_visions", "armor_of_shadows", "fiendish_vigor",
   "book_of_ancient_secrets", "thief_of_five_fates", "eyes_of_the_rune_keeper", "voice_of_the_chain_master", "gaze_of_two_minds",
]);
export type Invocation = z.infer<typeof InvocationSchema>;
export const MetamagicSchema = z.enum(["quickened", "distant", "subtle", "careful", "extended", "heightened", "twinned", "empowered"]);
export type Metamagic = z.infer<typeof MetamagicSchema>;
export const LandTerrainSchema = z.enum(["arctic", "coast", "desert", "forest", "grassland", "mountain", "swamp", "underdark"]);
export type LandTerrain = z.infer<typeof LandTerrainSchema>;
const FavoredEnemySchema = z.object({
  enemy: z.union([
    z.object({ type: FavoredCreatureSchema }),
    z.object({ type: z.literal("humanoid"), peoples: z.tuple([
      z.string().trim().min(1).max(60), z.string().trim().min(1).max(60),
    ]) }),
  ]),
  language: LanguageSchema.optional(),
});
// Individual SRD beasts through CR 1 that the game can use as Wild Shape forms.
export const WildShapeFormSchema = z.enum([
  "ape", "axe_beak", "baboon", "badger", "bat", "black_bear", "blood_hawk", "boar", "brown_bear",
  "camel", "cat", "constrictor_snake", "crab", "crocodile", "deer", "dire_wolf", "draft_horse", "eagle", "elk",
  "flying_snake", "frog", "giant_badger", "giant_bat", "giant_centipede", "giant_crab", "giant_eagle", "giant_fire_beetle",
  "giant_frog", "giant_goat", "giant_hyena", "giant_lizard", "giant_octopus", "giant_owl", "giant_poisonous_snake",
  "giant_rat", "giant_rat_diseased", "giant_sea_horse", "giant_spider", "giant_toad", "giant_vulture", "giant_wasp",
  "giant_weasel", "giant_wolf_spider", "goat", "hawk", "hyena", "jackal", "lion", "lizard", "mastiff", "mule",
  "octopus", "owl", "panther", "poisonous_snake", "pony", "quipper", "rat", "raven", "reef_shark", "riding_horse",
  "scorpion", "sea_horse", "spider", "stirge", "tiger", "vulture", "warhorse", "weasel", "wolf",
]);
export type WildShapeForm = z.infer<typeof WildShapeFormSchema>;

const BondableWeaponSchema = z.object({
  weapon: WeaponKeySchema, name: z.string().trim().min(1).max(80),
  bonus: z.number().int().min(0).max(3),
});
export const CharacterSuppliesSchema = z.object({
  favoredEnemies: z.array(FavoredEnemySchema).min(1).max(3).optional(),
  favoredTerrains: z.array(RangerTerrainSchema).min(1).max(3).optional(),
  loreCollege: z.tuple([SkillSchema, SkillSchema, SkillSchema]).optional(),
  evocationSchool: z.literal(true).optional(),
  pactTome: z.tuple([SpellKeySchema, SpellKeySchema, SpellKeySchema]).optional(),
  ancientRituals: z.array(SpellKeySchema).min(2).max(100).optional(),
  pactChain: z.literal(true).optional(),
  pactBlade: z.literal(true).optional(),
  conjuredPactWeapon: z.object({ weapon: WeaponKeySchema, twoHanded: z.literal(true).optional() }).optional(),
  infernalRebukeSpent: z.literal(true).optional(),
   pactRelics: z.array(BondableWeaponSchema.extend({ id: z.string().min(1).max(200) })).max(12).optional(),
   pactBondId: z.string().min(1).max(200).optional(),
  draconicBloodline: DragonAncestrySchema.optional(),
  landCircle: z.object({ terrain: LandTerrainSchema, cantrip: SpellKeySchema }).optional(),
  naturalRecoverySpent: z.literal(true).optional(),
  invocations: z.object({
    known: z.array(InvocationSchema).min(1).max(3),
    trainedAt: z.number().int().min(2).max(20),
    grantedSkills: z.array(z.enum(["deception", "persuasion"])).max(2),
  }).optional(),
  background: BackgroundSchema.optional(),
  ancestryTraining: LanguageSchema.or(ToolProficiencySchema).optional(),
  classTools: z.array(ToolProficiencySchema).min(1).max(3).optional(),
  thievesExpertise: z.literal(true).optional(),
  contactMadness: z.literal(true).optional(),
  heroesFeast: z.object({ extraHp: z.number().int().min(2).max(20), untilMinute: z.number().int().positive().safe() }).optional(),
  resurrectionPenalty: z.number().int().min(1).max(4).optional(),
  auguryCasts: z.number().int().min(1).max(5).optional(),
  communeCasts: z.number().int().min(1).max(5).optional(),
  divinationCasts: z.number().int().min(1).max(5).optional(),
  revision: z.number().int().nonnegative().safe(),
  healingPotions: z.number().int().min(0).max(99),
  copper: z.number().int().nonnegative().safe().optional(),
  variantEncumbrance: z.literal(true).optional(),
  fired: z.partialRecord(z.enum(["arrow", "crossbow-bolt", "blowgun-needle", "sling-bullet"]),
    z.number().int().positive().max(9999)).optional(),
  hitDiceSpent: z.number().int().min(0).max(20),
  secondWindSpent: z.boolean().optional(),
  rageSpent: z.number().int().min(0).max(6).optional(),
  primalChampion: z.literal(true).optional(),
  relentlessRageAttempts: z.number().int().positive().max(1_000_000).optional(),
  exhaustion: z.number().int().min(1).max(6).optional(),
  exhaustionHpLoss: z.number().int().positive().safe().optional(),
  inspirationSpent: z.number().int().nonnegative().safe().optional(),
  carriedInspiration: z.object({
    sides: InspirationSides,
    rounds: z.number().int().min(1).max(100),
    minute: z.number().int().nonnegative().safe(),
  }).optional(),
  actionSurgeSpent: z.number().int().min(0).max(2).optional(),
  layOnHandsSpent: z.number().int().min(0).max(100).optional(),
  cleansingTouchSpent: z.number().int().min(1).max(10).optional(),
  divineSenseSpent: z.number().int().min(1).max(11).optional(),
  holyNimbusSpent: z.literal(true).optional(),
  kiSpent: z.number().int().min(0).max(20).optional(),
  indomitableSpent: z.number().int().min(0).max(3).optional(),
  wholenessSpent: z.literal(true).optional(),
  tranquility: z.literal(true).optional(),
  channelDivinitySpent: z.number().int().min(0).max(3).optional(),
  wildShapeSpent: z.number().int().min(0).max(2).optional(),
  wildShapeRelentlessSpent: z.literal(true).optional(),
  carriedWildShape: z.object({
    form: WildShapeFormSchema, hp: z.number().int().positive(), rounds: z.number().int().min(1).max(6000),
    inkSpent: z.literal(true).optional(),
    minute: z.number().int().nonnegative().safe(),
  }).optional(),
  permanentForm: z.object({ form: z.string().min(1).max(100), hp: z.number().int().positive().max(1000) }).optional(),
  sorceryPointsSpent: z.number().int().min(0).max(20).optional(),
  metamagic: z.array(MetamagicSchema).min(1).max(4).optional(),
  createdSpellSlots: z.array(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 4)).max(5).optional(),
  arcaneRecoverySpent: z.boolean().optional(),
  eldritchMasterSpent: z.boolean().optional(),
  thiefOfFiveFatesSpent: z.literal(true).optional(),
  arcanumSpent: z.array(z.number().int().min(6).max(9)).max(4).optional(),
  arcana: z.array(SpellKeySchema).max(4).optional(),
  learnedAtLevel: z.number().int().min(1).max(20).optional(),
  preparation: z.enum(["spent", "ready"]).optional(),
   spellbook: z.array(SpellKeySchema).max(320).optional(),
   spellbookLost: z.literal(true).optional(),
   shadowsLost: z.literal(true).optional(),
   lostWizardPicks: z.array(z.number().int().min(1).max(9)).max(44).optional(),
  copiedSpells: z.array(SpellKeySchema).min(1).max(320).optional(),
   foundSpells: z.array(SpellKeySchema).min(1).max(320).optional(),
   foundSpellScrolls: z.array(SpellKeySchema).min(1).max(320).optional(),
  fiendPatron: z.literal(true).optional(),
  fiendHp: z.number().int().positive().max(30).optional(),
  lastLongRestMinute: z.number().int().nonnegative().safe().optional(),
  fiendResistance: DamageTypeSchema.optional(),
  resistanceChosen: z.literal(true).optional(),
  breathWeaponSpent: z.literal(true).optional(),
  relentlessEnduranceSpent: z.literal(true).optional(),
  equipment: EquipmentSchema.optional(),
  inventory: ItemInventorySchema.optional(),
});
export type CharacterSupplies = z.infer<typeof CharacterSuppliesSchema>;

export const FlexibleCastingSchema = z.discriminatedUnion("direction", [
  z.object({ direction: z.literal("create"), slotLevel: z.number().int().min(1).max(5) }),
  z.object({ direction: z.literal("convert"), slotLevel: z.number().int().min(1).max(9) }),
]);
export type FlexibleCastingInput = z.infer<typeof FlexibleCastingSchema>;

const GripSchema = z.object({
  kind: z.literal("change-grip"), revision: CharacterSuppliesSchema.shape.revision, twoHanded: z.boolean(),
});
export const UseSuppliesSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("wild-shape"), revision: CharacterSuppliesSchema.shape.revision, form: WildShapeFormSchema, seen: z.literal(true) }),
  z.object({ kind: z.literal("revert-wild-shape"), revision: CharacterSuppliesSchema.shape.revision }),
   z.object({ kind: z.literal("found-spell"), revision: CharacterSuppliesSchema.shape.revision, spell: SpellKeySchema, scroll: z.literal(true).optional() }),
   z.object({ kind: z.literal("lose-book"), revision: CharacterSuppliesSchema.shape.revision }),
   z.object({ kind: z.literal("replace-book"), revision: CharacterSuppliesSchema.shape.revision }),
   z.object({ kind: z.literal("copy-spell"), revision: CharacterSuppliesSchema.shape.revision, spell: SpellKeySchema }),
  z.object({ kind: z.literal("ancestry-training"), revision: CharacterSuppliesSchema.shape.revision, choice: LanguageSchema.or(ToolProficiencySchema) }),
  z.object({ kind: z.literal("class-tool"), revision: CharacterSuppliesSchema.shape.revision, choice: ToolProficiencySchema }),
  z.object({ kind: z.literal("background"), revision: CharacterSuppliesSchema.shape.revision, background: BackgroundSchema }),
  z.object({ kind: z.literal("choose-arcanum"), revision: CharacterSuppliesSchema.shape.revision, spell: SpellKeySchema }),
  z.object({ kind: z.literal("fiend-patron"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("evocation-school"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("favored-enemy"), revision: CharacterSuppliesSchema.shape.revision, choice: FavoredEnemySchema }),
  z.object({ kind: z.literal("favored-terrain"), revision: CharacterSuppliesSchema.shape.revision, terrain: RangerTerrainSchema }),
  z.object({ kind: z.literal("lore-college"), revision: CharacterSuppliesSchema.shape.revision,
    skills: CharacterSuppliesSchema.shape.loreCollege.unwrap() }),
  z.object({ kind: z.literal("pact-tome"), revision: CharacterSuppliesSchema.shape.revision,
    cantrips: CharacterSuppliesSchema.shape.pactTome.unwrap() }),
   z.object({ kind: z.literal("pact-chain"), revision: CharacterSuppliesSchema.shape.revision }),
    z.object({ kind: z.literal("pact-blade"), revision: CharacterSuppliesSchema.shape.revision }),
     z.object({ kind: z.literal("grant-pact-relic"), revision: CharacterSuppliesSchema.shape.revision, relic: BondableWeaponSchema }),
     z.object({ kind: z.literal("bind-pact-relic"), revision: CharacterSuppliesSchema.shape.revision, relicId: z.string().min(1).max(200) }),
     z.object({ kind: z.literal("unbind-pact-relic"), revision: CharacterSuppliesSchema.shape.revision }),
     z.object({ kind: z.literal("pact-weapon"), revision: CharacterSuppliesSchema.shape.revision,
      change: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("conjure"), weapon: WeaponKeySchema }),
        z.object({ kind: z.literal("dismiss") }),
        z.object({ kind: z.literal("grip"), twoHanded: z.boolean() }),
      ]),
    }),
  z.object({ kind: z.literal("land-circle"), revision: CharacterSuppliesSchema.shape.revision,
    terrain: LandTerrainSchema, cantrip: SpellKeySchema }),
  z.object({ kind: z.literal("draconic-bloodline"), revision: CharacterSuppliesSchema.shape.revision,
    dragon: DragonAncestrySchema }),
   z.object({ kind: z.literal("invocation"), revision: CharacterSuppliesSchema.shape.revision,
     invocation: InvocationSchema, replace: InvocationSchema.optional(),
     rituals: z.tuple([SpellKeySchema, SpellKeySchema]).optional() }),
  z.object({ kind: z.literal("fiend-resistance"), revision: CharacterSuppliesSchema.shape.revision, damageType: DamageTypeSchema }),
  z.object({ kind: z.literal("recover-ammunition"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("trade"), revision: CharacterSuppliesSchema.shape.revision,
    operation: z.enum(["buy", "sell"]), item: z.string().min(1).max(120), quantity: z.number().int().min(1).max(9999) }),
  GripSchema,
  z.object({ kind: z.literal("drink-potion"), revision: CharacterSuppliesSchema.shape.revision, tier: HealingPotionTierSchema.optional() }),
  z.object({
    kind:z.literal("healing-spell"), revision:CharacterSuppliesSchema.shape.revision,
    spell:z.enum(["cure_wounds","healing_word"]), targetId:z.string().min(1).max(200),
    targetHp:z.number().int().nonnegative(), slotsUsed:z.number().int().nonnegative(),
  }),
  z.object({ kind: z.literal("second-wind"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("wholeness-of-body"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("eldritch-master"), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("flexible-casting"), revision: CharacterSuppliesSchema.shape.revision, conversion: FlexibleCastingSchema }),
  z.object({ kind: z.literal("metamagic"), revision: CharacterSuppliesSchema.shape.revision, option: MetamagicSchema }),
  z.object({
    kind: z.literal("lay-on-hands"),
    revision: CharacterSuppliesSchema.shape.revision,
    targetId: z.string().min(1).max(200),
    points: z.number().int().min(1).max(100),
  }),
  z.object({
    kind: z.literal("equip"),
    revision: CharacterSuppliesSchema.shape.revision,
    slot: z.enum(["weapon", "offhand", "armor", "shield"]),
    item: GearKeySchema.nullable(),
  }),
  z.object({
    kind: z.literal("short-rest"),
    revision: CharacterSuppliesSchema.shape.revision,
    progressRevision: z.number().int().nonnegative().optional(),
    joinRestId: z.string().min(1).max(200).optional(),
    performSong: z.literal(true).optional(),
    skipSong: z.literal(true).optional(),
    hitDice: z.number().int().min(0).max(20),
    recoverSlots: z.array(z.number().int().min(0).max(4)).max(5).optional(),
  }),
]);
export type UseSuppliesInput = z.infer<typeof UseSuppliesSchema>;

export function characterSupplies(character: Pick<Character, "supplies">): CharacterSupplies {
  return character.supplies ?? { revision: 0, healingPotions: 0, hitDiceSpent: 0 };
}

export const MAX_CHARACTER_PROFILE_LENGTH = 300;
const profileText = z.string().trim().max(MAX_CHARACTER_PROFILE_LENGTH).optional();
export const CharacterProfileSchema = z.object({
  portrait: z.enum(["helm", "hood", "crown", "hat"]).optional(),
  appearance: profileText,
  background: profileText,
}).transform(({ appearance, background, portrait }) =>
  appearance || background || portrait ? { ...(appearance && { appearance }), ...(background && { background }),
    ...(portrait && { portrait }) } : undefined);
export type CharacterProfile = NonNullable<z.output<typeof CharacterProfileSchema>>;

export const CharacterGenderSchema = z.enum(["male", "female"]);
export type CharacterGender = z.infer<typeof CharacterGenderSchema>;
export const CHARACTER_GENDERS = {
  male: { label: "Male", subject: "he", object: "him", possessive: "his", reflexive: "himself" },
  female: { label: "Female", subject: "she", object: "her", possessive: "her", reflexive: "herself" },
} as const satisfies Record<CharacterGender, {
  label: string;
  subject: string;
  object: string;
  possessive: string;
  reflexive: string;
}>;

export interface Character {
  id: string;
  campaignId: string;
  /** The owning player, or null for an unclaimed character. */
  playerId: string | null;
  name: string;
  gender?: CharacterGender;
  ancestry: string;
  lineage?: Lineage;
  className: ClassName;
  martialTraining?: MartialTraining;
  divineDomain?: "life";
  level: number;
  /** Experience points earned; level is derived from this total. */
  xp: number;
  /**
   * Spell slots expended per spell level; index 0 is level 1. Cantrips are
   * free, and a long rest clears the whole array.
   */
  slotsUsed: number[];
  /**
   * Leveled spells the character has prepared, in any order. Cantrips are
   * always available. Casting a leveled spell requires it to be prepared.
   */
  preparedSpells: SpellKey[];
  cantrips?: SpellKey[];
  /** Ability Score Improvements already spent (feats consume the same slots). */
  asiTaken: number;
  /** Feats chosen instead of Ability Score Improvements. */
  feats: FeatKey[];
  abilities: AbilityScores;
  maxHp: number;
  hp: number;
  /** State at zero hit points. Older records may not have this field. */
  life?: LifeState;
  supplies?: CharacterSupplies;
  ac: number;
  proficiencyBonus: number;
  skills: Skill[];
  expertise?: Skill[];
  notes: string;
  backstory: string;
  profile?: CharacterProfile;
  createdAt: string;
}

export type PlayerRole = "dm" | "player";

export interface Player {
  id: string;
  campaignId: string;
  name: string;
  role: PlayerRole;
  characterId: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/* Combat                                                              */
/* ------------------------------------------------------------------ */

export type CombatantKind = "pc" | "monster";

export const GuidingLightSchema = z.object({
  sourceId: z.string().min(1),
  expiresRound: z.number().int().positive(),
});

export const EnergyDamageTypeSchema = z.enum(["acid", "cold", "fire", "lightning", "thunder"]);
export type EnergyDamageType = z.infer<typeof EnergyDamageTypeSchema>;

const lightZoneId = z.string().min(1).max(80);
export const DancingLightsZonesSchema = z.array(lightZoneId).min(1).max(4);
export const SUSTAINED_CONCENTRATION_KEYS = ["flame_blade", "vampiric_touch", "arcane_sword", "heat_metal",
  "call_lightning", "sunbeam", "flaming_sphere", "eyebite", "gust_of_wind"] as const;
export const SustainedSpellKeySchema = z.enum([...SUSTAINED_CONCENTRATION_KEYS, "blink"]);
export type SustainedSpellKey = z.infer<typeof SustainedSpellKeySchema>;
export const EyebiteModeSchema = z.enum(["asleep", "panicked", "sickened"]);
const sustainedTarget = z.string().min(1).max(200);
export const SustainedSpellInputSchema = z.object({
  spell: SustainedSpellKeySchema,
  step: z.enum(["cast", "use", "dismiss", "release-blade", "evoke-blade"]),
  metamagic: z.literal("extended").optional().describe("Extended Spell is available on the initial cast of Gust of Wind."),
  targetId: sustainedTarget.optional(),
  zoneId: lightZoneId.optional(),
  slotLevel: z.number().int().min(1).max(9).optional(),
  metal: z.object({ name: z.string().trim().min(1).max(100), worn: z.boolean() }).optional(),
  eyebite: EyebiteModeSchema.optional(),
  skyConfirmed: z.literal(true).optional(),
  stormy: z.literal(true).optional(),
  componentConfirmed: z.literal(true).optional(),
});
export type SustainedSpellInput = z.infer<typeof SustainedSpellInputSchema>;

export const ReadyTriggerSchema = z.string().trim().min(1).max(200);
export const ReadyEnemyDistanceSchema = z.number().int().min(5).max(120);
export const ReadyPreparationSchema = z.object({
  trigger: ReadyTriggerSchema, enemyTurnWithinFeet: ReadyEnemyDistanceSchema.optional(),
  enemyEntersWithinFeet: ReadyEnemyDistanceSchema.optional(),
  enemyCastsWithinFeet: ReadyEnemyDistanceSchema.optional(),
  enemyAttacksWithinFeet: ReadyEnemyDistanceSchema.optional(),
});
export type ReadyPreparation = z.infer<typeof ReadyPreparationSchema>;
export function automaticReadyDistance({ enemyTurnWithinFeet, enemyEntersWithinFeet, enemyCastsWithinFeet, enemyAttacksWithinFeet }: ReadyPreparation) {
  return enemyTurnWithinFeet ?? enemyEntersWithinFeet ?? enemyCastsWithinFeet ?? enemyAttacksWithinFeet;
}
export function hasMultipleAutomaticReadyTriggers(preparation: ReadyPreparation) {
  return [preparation.enemyTurnWithinFeet, preparation.enemyEntersWithinFeet, preparation.enemyCastsWithinFeet, preparation.enemyAttacksWithinFeet]
    .filter((distance) => distance !== undefined).length > 1;
}
export function readyEnemyTurnDescription(feet: number) {
  return `A visible enemy starts its turn within ${feet} feet`;
}
export function readyTriggerDescription({ trigger, enemyTurnWithinFeet, enemyEntersWithinFeet, enemyCastsWithinFeet, enemyAttacksWithinFeet }: ReadyPreparation) {
  if (enemyAttacksWithinFeet) return `A visible enemy finishes a weapon attack within ${enemyAttacksWithinFeet} feet`;
  if (enemyCastsWithinFeet) return `A visible enemy finishes casting a spell within ${enemyCastsWithinFeet} feet`;
  if (enemyEntersWithinFeet) return `A visible enemy moves within ${enemyEntersWithinFeet} feet`;
  return enemyTurnWithinFeet ? readyEnemyTurnDescription(enemyTurnWithinFeet) : trigger;
}
export const NaturalAttackSchema = z.union([z.number().int().min(0).max(8), z.enum(["ranged", "swallow"])]);
export type NaturalAttack = z.infer<typeof NaturalAttackSchema>;
export const ReadiedSpellKeySchema = z.enum([
  "acid_arrow", "chill_touch", "fire_bolt", "guiding_bolt", "inflict_wounds", "ray_of_frost", "shocking_grasp",
  "blight", "disintegrate", "harm", "poison_spray", "sacred_flame", "vicious_mockery",
   "cure_wounds", "heal", "spare_the_dying", "mage_armor", "darkvision", "jump",
   "acid_splash", "eldritch_blast", "magic_missile", "scorching_ray",
  "burning_hands", "thunderwave", "shatter", "sleep", "color_spray", "entangle", "faerie_fire",
  "grease", "fog_cloud", "darkness", "silence", "moonbeam", "spike_growth", "web",
  "false_life", "mirror_image", "protection_from_poison",
  "aid", "bane", "bless", "heroism", "hold_person", "hideous_laughter", "longstrider",
  "barkskin", "blur", "guidance", "invisibility", "protection_from_evil_and_good", "resistance", "see_invisibility", "spider_climb",
  "blindness_deafness", "lesser_restoration",
]);
export const RestorableConditionSchema = z.enum(["blinded", "deafened", "paralyzed", "poisoned", "diseased", "feebleminded"]);
export type RestorableCondition = z.infer<typeof RestorableConditionSchema>;
export const ReadiedMetamagicSchema = z.enum(["distant", "subtle", "extended"]);
export type ReadiedMetamagic = z.infer<typeof ReadiedMetamagicSchema>;
export const ReactionMetamagicSchema = z.enum(["distant", "subtle", "extended"]);
export type ReactionMetamagic = z.infer<typeof ReactionMetamagicSchema>;
export const CombatConcentrationSchema = z.object({
  sharedWithSteed: z.literal(true).optional(),
  id: z.string().min(1).max(200),
  spell: z.enum(["shield_of_faith", "blur", "expeditious_retreat", "hold_person", "hold_monster", "protection_from_energy",
    "heroism", "true_strike", "guidance", "resistance", "dancing_lights", "bless", "bane", "barkskin",
    "protection_from_evil_and_good", "divine_favor", "ray_of_enfeeblement", "invisibility", "greater_invisibility",
    "fly", "spider_climb", "stoneskin", "magic_weapon", "faerie_fire", "entangle", "hypnotic_pattern", "hideous_laughter",
     "darkness", "silence", "fog_cloud", "beacon_of_hope", "haste", "slow", "enlarge_reduce", "fear", "banishment", "hunters_mark",
     "moonbeam", "spike_growth", "insect_plague", "cloudkill", "incendiary_cloud", "web", "stinking_cloud", "spirit_guardians",
     "black_tentacles", "sleet_storm", "wall_of_fire", "blade_barrier", "wall_of_thorns", "wind_wall",
        "phantasmal_killer", "irresistible_dance", "confusion", "flesh_to_stone", "maze", "weird", "bestow_curse", "branding_smite",
        "animate_objects", "conjure_animals", "conjure_celestial", "conjure_elemental", "conjure_fey", "conjure_minor_elementals",
         "conjure_woodland_beings", "giant_insect", "dispel_evil_and_good", "holy_aura", "resilient_sphere",
         "wall_of_force", "wall_of_stone", "antilife_shell", "globe_of_invulnerability",
         "arcane_hand", "compulsion", "delayed_blast_fireball", "earthquake", "reverse_gravity", "storm_of_vengeance", "telekinesis", "wall_of_ice",
          "animal_shapes", "polymorph", "shapechange", "true_polymorph", "antimagic_field",
        ...SUSTAINED_CONCENTRATION_KEYS, ...ReadiedSpellKeySchema.options]),
  targetId: z.string().min(1).max(200),
  expiresRound: z.number().int().positive().safe(),
  saveModifier: z.number().int(),
  slotLevel: z.number().int().min(1).max(9).optional(),
  readiedTrigger: ReadyTriggerSchema.optional(),
  readiedMetamagic: ReadiedMetamagicSchema.optional(),
  readiedEnemyTurnWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readiedEnemyEntersWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readiedEnemyCastsWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readiedEnemyAttacksWithinFeet: ReadyEnemyDistanceSchema.optional(),
  energyType: EnergyDamageTypeSchema.optional(),
  directionZoneId: lightZoneId.optional(),
  hand: z.object({
    zoneId: lightZoneId,
    hp: z.number().int().positive().max(1000),
    targetId: z.string().min(1).max(200).optional(),
    mode: z.enum(["grip", "cover"]).optional(),
  }).optional(),
  dancingLights: DancingLightsZonesSchema.optional(),
  distantDancingLights: z.literal(true).optional(),
  sustained: z.object({
    zoneId: lightZoneId.optional(),
    stormy: z.literal(true).optional(),
    bladeReleased: z.literal(true).optional(),
    metal: SustainedSpellInputSchema.shape.metal,
    metalDropped: z.literal(true).optional(),
    initialTurnId: sustainedTarget.optional(),
    resistedIds: z.array(sustainedTarget).max(100).optional(),
  }).optional(),
});
export type CombatConcentration = z.infer<typeof CombatConcentrationSchema>;

export const EndConcentrationSchema = CombatConcentrationSchema.pick({ id: true }).extend({
  characterId: z.string().min(1).max(200),
});
export type EndConcentrationInput = z.infer<typeof EndConcentrationSchema>;

const AttackD20Schema = z.object({
  natural: z.number().int().min(1).max(20),
  discarded: z.number().int().min(1).max(20).nullable(),
  modifier: z.number().int(),
  total: z.number().int(),
  mode: z.enum(["normal", "advantage", "disadvantage"]),
});

const MonkStrikeSchema = z.enum(["unarmed", "martial-arts", "flurry-of-blows", "flurry-follow-up"]);
const OpenHandSchema = z.union([z.literal("prone"), z.literal("deny-reactions"), z.object({ pushTo: z.string().min(1).max(200) })]);
export type OpenHandTechnique = z.infer<typeof OpenHandSchema>;
export const ReadiedAttackSchema = ReadyPreparationSchema;
export const ReadiedMoveSchema = ReadyPreparationSchema;
const MovementZoneSchema = z.string().min(1).max(80);
const ReadiedRunUpSchema = z.union([z.literal(0), z.literal(5), z.literal(10)]).optional();
export const MAX_READIED_PATHS = 20;
const ReadiedRouteSchema = z.array(MovementZoneSchema).min(1).max(MAX_READIED_PATHS);
const DepartureSchema = z.object({ kind: z.literal("departure"), destination: MovementZoneSchema.nullable(),
  readied: z.object({
    zoneIds: z.array(MovementZoneSchema).max(MAX_READIED_PATHS - 1),
    movementSpent: z.number().int().min(0).safe(),
    runUpFeet: ReadiedRunUpSchema,
  }).optional(),
});
export const RepellingBeamsSchema = z.array(z.boolean()).min(1).max(4).optional();
export const TwinnedAttackCantripSchema = z.enum(["fire_bolt", "chill_touch", "ray_of_frost", "shocking_grasp"]);
export const SpellAttackSequenceKeySchema = z.enum(["eldritch_blast", "scorching_ray", ...TwinnedAttackCantripSchema.options]);
const SpellRaysSchema = z.object({
  spell: SpellAttackSequenceKeySchema,
  slotLevel: z.number().int().min(0).max(9),
  targetIds: z.array(z.string().min(1).max(200)).min(1).max(20),
  advantage: z.literal(true).optional(),
  repellingBeams: RepellingBeamsSchema,
  wish: z.literal(true).optional(),
  readied: z.literal(true).optional(),
  readiedMetamagic: ReadiedMetamagicSchema.optional(),
  empoweredDiceUsed: z.number().int().min(0).max(10).optional(),
});

export const PactWeaponDropSchema = z.object({
  weapon: WeaponKeySchema,
  zoneId: z.string().min(1).max(80),
  separatedAt: z.object({ round: z.number().int().positive().safe(), turnIndex: z.number().int().min(0).max(200) }).optional(),
});
export type SpellRays = z.infer<typeof SpellRaysSchema>;
const DamageReactionContinuationSchema = z.discriminatedUnion("kind", [
  DepartureSchema,
  z.object({ kind: z.literal("advance") }),
  z.object({ kind: z.literal("finish-monster-attack"), bonus: z.boolean() }),
  z.object({ kind: z.literal("after-legendary-attack") }),
  z.object({ kind: z.literal("spell-rays"), cast: SpellRaysSchema }),
  z.object({ kind: z.literal("after-end-hazards") }),
  z.object({ kind: z.literal("delayed-acid") }),
  z.object({ kind: z.literal("after-opening-hazards") }),
  z.object({ kind: z.literal("after-monster-spell"), endTurn: z.boolean() }),
  z.object({ kind: z.literal("after-monster-attack"), next: z.enum(["continue", "finish", "advance"]) }),
  z.object({
    kind: z.literal("readied-route"),
    moverId: z.string().min(1).max(200),
    zoneIds: ReadiedRouteSchema,
     movementSpent: z.number().int().min(1).max(100000),
     runUpFeet: ReadiedRunUpSchema,
  }),
]);
export type DamageReactionContinuation = z.infer<typeof DamageReactionContinuationSchema>;
export type TurnDamageContinuation = Exclude<DamageReactionContinuation, { kind: "departure" | "after-legendary-attack" | "spell-rays" }>;

export const PendingShieldReactionSchema = z.object({
  id: z.string().min(1).max(200),
  attackerId: z.string().min(1).max(200),
  targetId: z.string().min(1).max(200),
  targetAc: z.number().int(),
  attack: AttackD20Schema,
  ranged: z.literal(true).optional(),
  meleeOption: z.number().int().min(0).max(9).optional(),
  monsterSpell: z.object({ key: SpellKeySchema, slotLevel: z.number().int().min(0).max(9) }).optional(),
  departure: DepartureSchema.optional(),
  summonedAttack: z.literal(true).optional(),
  legendaryAttack: z.literal(true).optional(),
  heroRays: SpellRaysSchema.optional(),
   heroWeapon: z.object({
     hordeBreaker: z.literal(true).optional(),
     thrown: z.literal(true).optional(),
     ammunition: z.literal(true).optional(),
     deflectableThrow: z.literal(true).optional(),
     monkStrike: MonkStrikeSchema.optional(), offhand: z.literal(true).optional(), frenzy: z.literal(true).optional(),
      pounce: z.literal(true).optional(), naturalAttack: NaturalAttackSchema.optional(), interactive: z.boolean(),
    volleyZoneId: z.string().min(1).max(80).optional(),
    criticalThreshold: z.number().int().min(18).max(20),
    readied: z.literal(true).optional(),
  }).optional(),
    heroSpell: z.object({
      key: SpellKeySchema, slotLevel: z.number().int().min(0).max(9), wish: z.literal(true).optional(), interactive: z.boolean(),
      familiarId: z.string().min(1).max(200).optional(),
     readied: z.literal(true).optional(),
     metamagic: MetamagicSchema.optional(),
  }).optional(),
});
export type PendingShieldReaction = z.infer<typeof PendingShieldReactionSchema>;

export const PendingAttackReactionSchema = PendingShieldReactionSchema.extend({
  kind: z.enum(["shield", "uncanny-dodge", "deflect-missiles"]),
});
export type PendingAttackReaction = z.infer<typeof PendingAttackReactionSchema>;

export const RequestCombatSaveSchema = z.object({
  targetId: z.string().min(1).max(200),
  ability: AbilitySchema,
  dc: z.number().int().min(1).max(40),
  reason: z.string().trim().min(1).max(200),
  againstPoison: z.boolean().optional(),
  magical: z.boolean().optional(),
  againstCharm: z.boolean().optional(),
  againstFear: z.boolean().optional(),
  visibleEffect: z.boolean().optional(),
});
export type RequestCombatSaveInput = z.infer<typeof RequestCombatSaveSchema>;

const HeroCounterspellCastSchema = z.object({
  targetIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(20),
  familiarId: PendingShieldReactionSchema.shape.targetId.optional(),
  grouped: z.literal(true).optional(),
  duplicate: SpellKeySchema.optional(),
  advantage: z.literal(true).optional(),
  interactive: z.literal(true).optional(),
  repellingBeams: RepellingBeamsSchema,
  metamagic: MetamagicSchema.optional(),
  readyTrigger: ReadyTriggerSchema.optional(),
  readyEnemyTurnWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readyEnemyEntersWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readyEnemyCastsWithinFeet: ReadyEnemyDistanceSchema.optional(),
  readyEnemyAttacksWithinFeet: ReadyEnemyDistanceSchema.optional(),
});
export type HeroCounterspellCast = z.infer<typeof HeroCounterspellCastSchema>;
export const FallingCreaturesSchema = z.array(z.object({
  targetId: PendingShieldReactionSchema.shape.targetId, feet: z.number().int().min(5).max(2000),
})).min(1).max(100);
export const CombatFallSchema = z.object({
  turnId: z.string().min(1), revision: z.number().int().nonnegative().safe(), falling: FallingCreaturesSchema,
});
export type CombatFallInput = z.infer<typeof CombatFallSchema>;
const SpellGroupProtectionSchema = z.array(z.object({
  targetId: PendingShieldReactionSchema.shape.targetId,
  blockedBy: z.enum(["Sanctuary", "Globe of Invulnerability"]),
})).max(20);
export type SpellGroupProtection = z.infer<typeof SpellGroupProtectionSchema>;
const HeroMissilesCastSchema = z.object({
  targetIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(20),
  protection: SpellGroupProtectionSchema,
  declined: z.array(PendingShieldReactionSchema.shape.targetId).max(20),
  wish: z.literal(true).optional(),
  readied: z.literal(true).optional(),
  metamagic: MetamagicSchema.optional(),
});
export type HeroMissilesCast = z.infer<typeof HeroMissilesCastSchema>;
 const HellishRebukePromptSchema = PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
   kind: z.literal("hellish-rebuke"), refresh: z.literal(true).optional(),
   empowered: z.object({ slot: z.number().int().min(0).max(9),
     metamagic: ReactionMetamagicSchema.optional(), dice: z.array(z.number().int().min(1).max(10)).min(2).max(10) }).optional(),
  continuation: DamageReactionContinuationSchema.optional(),
  remainingTargets: z.array(PendingShieldReactionSchema.shape.targetId).max(100).optional(),
  remainingDamage: z.array(z.object({
    sourceId: PendingShieldReactionSchema.shape.attackerId, targetId: PendingShieldReactionSchema.shape.targetId,
  })).max(100).optional(),
});
 const RetaliationPromptSchema = HellishRebukePromptSchema.omit({ refresh: true, empowered: true }).extend({
  kind: z.literal("retaliation"),
  giantKiller: z.object({ tookDamage: z.boolean() }).optional(),
});
export type RetaliationPrompt = z.infer<typeof RetaliationPromptSchema>;
const FeatherFallPromptSchema = z.object({
  kind: z.literal("feather-fall"), id: PendingShieldReactionSchema.shape.id, targetId: PendingShieldReactionSchema.shape.targetId,
  falling: FallingCreaturesSchema,
});
const MagicReactionPromptSchema = z.discriminatedUnion("kind", [HellishRebukePromptSchema, FeatherFallPromptSchema]);
export type MagicReactionPrompt = z.infer<typeof MagicReactionPromptSchema>;
const MissileShieldPromptSchema = PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
  kind: z.literal("magic-missile-shield"), slotLevel: z.number().int().min(1).max(9),
  heroCast: HeroMissilesCastSchema.optional(),
});
const ShieldCastPromptSchema = z.discriminatedUnion("kind", [
  PendingShieldReactionSchema.extend({ kind: z.literal("shield") }), MissileShieldPromptSchema,
]);
export type ShieldCastPrompt = z.infer<typeof ShieldCastPromptSchema>;
const CounterspellPromptSchema = PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
  kind: z.literal("counterspell"),
  spellTargetId: PendingShieldReactionSchema.shape.targetId,
  spell: SpellKeySchema,
  slotLevel: z.number().int().min(0).max(9),
  originId: z.string().min(1).max(80).optional(),
  declined: z.array(PendingShieldReactionSchema.shape.targetId).max(100).optional(),
  heroCast: HeroCounterspellCastSchema.optional(),
   magicCast: z.object({
     prompt: MagicReactionPromptSchema,
     protectedIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(5).optional(),
      metamagic: ReactionMetamagicSchema.optional(),
      innate: z.literal(true).optional(),
  }).optional(),
  shieldCast: ShieldCastPromptSchema.optional(),
});
export type CounterspellPrompt = z.infer<typeof CounterspellPromptSchema>;
const CounterspellLayerSchema = z.object({
  casterId: PendingShieldReactionSchema.shape.attackerId,
  slotLevel: z.number().int().min(3).max(9),
  declined: z.array(PendingShieldReactionSchema.shape.targetId).max(100).optional(),
});
export type CounterspellLayer = z.infer<typeof CounterspellLayerSchema>;
export const PendingCounterspellSchema = CounterspellPromptSchema.extend({
  chain: z.object({ root: CounterspellPromptSchema, attempts: z.array(CounterspellLayerSchema).min(1).max(100) }).optional(),
});
export type PendingCounterspell = z.infer<typeof PendingCounterspellSchema>;

const AutomaticReadySchema = z.union([z.literal(true), z.literal("enemy-entered-range"),
  z.literal("enemy-finished-spell"), z.literal("enemy-finished-attack")]);
export type AutomaticReadyTrigger = z.infer<typeof AutomaticReadySchema>;
export function automaticReadyTrigger(preparation: ReadyPreparation): AutomaticReadyTrigger | undefined {
  if (preparation.enemyEntersWithinFeet) return "enemy-entered-range";
  if (preparation.enemyCastsWithinFeet) return "enemy-finished-spell";
  if (preparation.enemyAttacksWithinFeet) return "enemy-finished-attack";
  if (preparation.enemyTurnWithinFeet) return true;
}
const ReadyReactionPromptSchema = PendingShieldReactionSchema.pick({ id: true, targetId: true }).extend({
  automatic: AutomaticReadySchema.optional(),
  triggerSourceId: PendingShieldReactionSchema.shape.attackerId.optional(),
});
const CleansingTouchChoiceSchema = z.object({
  kind: z.literal("cleansing-touch"), targetId: PendingShieldReactionSchema.shape.targetId,
  effect: SpellKeySchema, instance: z.number().int().min(0).max(500),
});
export const InitialSaveSpellSchema = z.enum(["faerie_fire", "entangle", "hypnotic_pattern", "fear", "slow", "bane", "compulsion",
  "blindness_deafness", "hold_person", "hold_monster", "banishment", "hideous_laughter", "phantasmal_killer"]);
// Concentration DCs can exceed the limit for host-requested saves.
const PendingSaveDc = z.number().int().positive().safe();
export const MonsterAreaSpellSchema = z.enum(["fireball", "ice_storm", "cone_of_cold", "flame_strike", "lightning_bolt", "thunderwave"]);
const MonsterAreaCastSchema = z.object({
  kind: z.literal("area"), sourceId: PendingShieldReactionSchema.shape.attackerId,
  spell: MonsterAreaSpellSchema, originId: MovementZoneSchema, slotLevel: z.number().int().min(1).max(9),
  dice: z.array(z.array(z.number().int().positive()).max(100)).max(2),
  targets: z.array(PendingShieldReactionSchema.shape.targetId).max(200),
  completed: z.array(AttackD20Schema.nullable()).max(200),
  cuttingWords: z.object({ part: z.number().int().min(0).max(1), penalty: z.number().int().min(1).max(12) }).optional(),
});
const CuttingWordsDamageRollSchema = z.object({
  count: z.number().int().min(1).max(100),
  expression: z.string().max(40),
  rolls: z.array(z.number().int().min(1).max(100)).min(1).max(100),
  sides: z.number().int().min(1).max(100),
  modifier: z.number().int().min(-100).max(100),
  total: z.number().int().min(-100).max(10000),
});
const FocusHitsSchema = z.array(z.object({ targetId: PendingShieldReactionSchema.shape.targetId,
  damage: z.number().int().positive().safe() })).min(1).max(200);
const PlayerBurstSchema = z.object({
  sourceId: PendingShieldReactionSchema.shape.attackerId, spell: SpellKeySchema,
  slotLevel: z.number().int().min(0).max(9),
  readied: z.literal(true).optional(),
  readiedMetamagic: ReadiedMetamagicSchema.optional(),
});
export const PendingCombatReactionSchema = z.discriminatedUnion("kind", [
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({ kind: z.literal("gaze-consent") }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
     kind: z.literal("empowered-spell"),
     spell: SpellKeySchema,
     slotLevel: z.number().int().min(0).max(9),
     rays: SpellRaysSchema.optional(),
     metamagic: MetamagicSchema.optional(),
     readied: z.literal(true).optional(),
     missiles: HeroMissilesCastSchema.pick({ targetIds: true, protection: true }).optional(),
     recipientId: PendingShieldReactionSchema.shape.targetId.optional(),
     group: z.object({
       selected: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(2),
       affected: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(2),
     }).optional(),
    zoneId: MovementZoneSchema.optional(),
    attack: AttackD20Schema.optional(),
    uncannyDodge: z.literal(true).optional(),
    heightenedTargetId: PendingShieldReactionSchema.shape.targetId.optional(),
    carefulIds: z.array(PendingShieldReactionSchema.shape.targetId).max(20).optional(),
    dice: z.array(z.number().int().min(1).max(1000)).min(1).max(100),
  }),
  CleansingTouchChoiceSchema.extend({ id: PendingShieldReactionSchema.shape.id, attackerId: PendingShieldReactionSchema.shape.attackerId }),
  PendingCounterspellSchema,
  PendingAttackReactionSchema,
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("spell-check-inspiration"),
    challenge: z.discriminatedUnion("spell", [
      z.object({ spell: z.literal("minor_illusion"), illusionId: z.string().min(1).max(200) }),
      z.object({ spell: z.literal("maze") }),
      z.object({ spell: z.literal("web") }),
      z.object({ spell: z.literal("entangle") }),
      z.object({ spell: z.literal("black_tentacles"), ability: z.enum(["str", "dex"]) }),
    ]),
    roll: AttackD20Schema.extend({ effectiveFace: z.number().int().min(1).max(20).optional() }),
    guidanceBonus: z.number().int().min(1).max(4).optional(),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("maneuver-inspiration"),
    attempt: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("grapple") }),
      z.object({ kind: z.literal("pin") }),
      z.object({ kind: z.literal("shove"), zoneId: z.string().min(1).max(80).optional() }),
      z.object({ kind: z.literal("escape-grapple"), skill: z.enum(["athletics", "acrobatics"]) }),
      z.object({ kind: z.literal("hold-grapple") }),
    ]),
    roll: AttackD20Schema.extend({ effectiveFace: z.number().int().min(1).max(20).optional() }),
    guidanceBonus: z.number().int().min(1).max(4).optional(),
    escapeCheck: z.object({ roll: AttackD20Schema, penalty: z.number().int().min(0).max(12) }).optional(),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("death-save-inspiration"), roll: AttackD20Schema,
    auraBonus: z.number().int().min(0).max(10), spellBonus: z.number().int().min(-4).max(5),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("check-inspiration"), skill: z.enum(["stealth", "perception", "medicine", "encounter-task"]),
    patientId: PendingShieldReactionSchema.shape.targetId.optional(),
    taskId: z.string().min(1).max(80).optional(),
    budget: z.enum(["action", "bonus", "haste"]),
    roll: AttackD20Schema.extend({ effectiveFace: z.number().int().min(1).max(20).optional() }),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true, attack: true }).extend({
    kind: z.literal("ray-inspiration"), cast: SpellRaysSchema,
  }),
   PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true, attack: true, ranged: true, meleeOption: true,
     monsterSpell: true, departure: true, legendaryAttack: true }).extend({
    kind: z.literal("cutting-words"), victimId: PendingShieldReactionSchema.shape.targetId,
    passed: z.array(PendingShieldReactionSchema.shape.targetId).max(200).optional(),
    netEscape: z.literal(true).optional(),
     grappleEscape: z.literal(true).optional(),
     stealthCheck: z.enum(["search", "hide"]).optional(),
     damageRoll: CuttingWordsDamageRollSchema.optional(),
     extraDamageRoll: CuttingWordsDamageRollSchema.extend({ type: DamageTypeSchema }).optional(),
     poisonDamageRoll: CuttingWordsDamageRollSchema.optional(),
     uncannyDodge: z.literal(true).optional(),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("cutting-words-area"),
    areaCast: MonsterAreaCastSchema,
    passed: z.array(PendingShieldReactionSchema.shape.targetId).max(200).optional(),
  }),
   PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true, ranged: true, meleeOption: true, departure: true, legendaryAttack: true, monsterSpell: true }).extend({
    kind: z.literal("protection"), victimId: PendingShieldReactionSchema.shape.targetId,
    passed: z.array(PendingShieldReactionSchema.shape.targetId).max(200).optional(),
  }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
      kind: z.literal("return-missile"), next: z.enum(["continue", "advance", "finish", "hero-turn", "readied-attack"]),
     thrownHand: z.enum(["weapon", "offhand"]).optional(),
  }),
   MissileShieldPromptSchema,
  RequestCombatSaveSchema.extend({ id: PendingShieldReactionSchema.shape.id, kind: z.literal("save"),
    dc: PendingSaveDc,
    monsterSave: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("breath"), sourceId: PendingShieldReactionSchema.shape.attackerId,
        aimId: PendingShieldReactionSchema.shape.targetId, toward: MovementZoneSchema.optional(), alternate: z.boolean(),
        dice: z.array(z.array(z.number().int().positive()).max(100)).max(3),
        targets: z.array(PendingShieldReactionSchema.shape.targetId).max(200),
        completed: z.array(AttackD20Schema.nullable()).max(200) }),
       MonsterAreaCastSchema,
      z.object({ kind: z.literal("spell"), sourceId: PendingShieldReactionSchema.shape.attackerId,
        spell: z.enum(["sacred_flame", "vicious_mockery", "blight", "disintegrate"]),
        // Player projections hide the dice; pendingMonsterSave requires the exact count on restore.
        slotLevel: z.number().int().min(0).max(9), dice: z.array(z.number().int().positive()).max(100) }),
      z.object({ kind: z.literal("concentration"), sourceId: PendingShieldReactionSchema.shape.attackerId,
        concentrationId: z.string().min(1).max(200),
         damage: z.number().int().positive().safe(),
         attackTarget: z.literal(true).optional(),
        next: z.union([z.enum(["spell", "breath", "continue", "advance", "finish", "legendary"]), DepartureSchema,
          z.object({ kind: z.literal("readied-departure"), zoneIds: ReadiedRouteSchema,
            movementSpent: z.number().int().min(0).max(100000) })]),
        areaHits: FocusHitsSchema.optional() }),
    ]).optional(),
    fallFocus: z.object({ concentrationId: z.string().min(1).max(200), hits: FocusHitsSchema }).optional(),
    playerBurst: z.discriminatedUnion("kind", [
      PlayerBurstSchema.extend({ kind: z.literal("direct"), targetId: PendingShieldReactionSchema.shape.targetId,
        dice: z.array(z.number().int().positive()).max(100) }),
       PlayerBurstSchema.extend({ kind: z.literal("group"), spell: z.enum(["chain_lightning", "acid_splash", "poison_spray"]),
        selected: z.array(PendingShieldReactionSchema.shape.targetId).max(7),
        targets: z.array(PendingShieldReactionSchema.shape.targetId).max(7),
        dice: z.array(z.number().int().positive()).max(10),
        completed: z.array(AttackD20Schema.nullable()).max(7) }),
       PlayerBurstSchema.extend({ kind: z.literal("burst"), originId: MovementZoneSchema,
         additionalZones: z.array(MovementZoneSchema).max(9).optional(), upcastDamageType: DamageTypeSchema.optional(),
          sculptedIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(10).optional(),
          carefulIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(20).optional(),
        dice: z.array(z.array(z.number().int().positive()).max(100)).max(2),
        targets: z.array(PendingShieldReactionSchema.shape.targetId).max(200),
        completed: z.array(AttackD20Schema.nullable()).max(200) }),
      PlayerBurstSchema.extend({ kind: z.literal("focus"), concentrationId: z.string().min(1).max(200), hits: FocusHitsSchema,
        rays: SpellRaysSchema.optional() }),
    ]).optional(),
    hazard: z.object({
      phase: z.discriminatedUnion("trigger", [
        z.object({ trigger: z.literal("acid") }),
        z.object({ trigger: z.literal("start") }),
        z.object({ trigger: z.literal("end") }),
        z.object({ trigger: z.literal("entry"), from: MovementZoneSchema, feet: z.number().int().positive().safe(),
          flying: z.boolean(), readied: z.object({ movementSpent: z.number().int().min(1).max(100000),
             zoneIds: z.array(MovementZoneSchema).max(MAX_READIED_PATHS - 1), runUpFeet: ReadiedRunUpSchema }).optional() }),
      ]),
      index: z.number().int().min(0).max(100),
      hits: z.array(z.object({ sourceId: PendingShieldReactionSchema.shape.attackerId,
        targetId: PendingShieldReactionSchema.shape.targetId })).max(300),
      focus: z.object({ concentrationId: z.string().min(1).max(200), damage: z.number().int().positive().safe() }).optional(),
    }).optional(),
    danceConcentrationId: z.string().min(1).max(200).optional(),
     initialSpell: z.object({
      spell: InitialSaveSpellSchema,
      casterId: PendingShieldReactionSchema.shape.attackerId,
      casterSave: z.number().int().min(-30).max(30),
      slotLevel: z.number().int().min(1).max(9),
       originId: MovementZoneSchema.optional(),
       readied: z.literal(true).optional(),
       readiedMetamagic: ReadiedMetamagicSchema.optional(),
      choice: z.enum(["blinded", "deafened"]).optional(),
      targets: z.array(z.object({
        id: PendingShieldReactionSchema.shape.targetId,
        modifier: z.number().int().min(-30).max(30),
        immune: z.literal(true).optional(),
        roll: AttackD20Schema.optional(),
      })).min(1).max(200),
    }).optional(),
    grease: z.discriminatedUnion("trigger", [
      z.object({ trigger: z.literal("cast") }),
      z.object({ trigger: z.literal("end") }),
      z.object({
         trigger: z.literal("entry"), from: MovementZoneSchema,
         feet: z.number().int().positive().safe(),
         mountId: z.string().min(1).max(200).optional(),
        readied: z.object({
          movementSpent: z.number().int().min(1).max(100000),
           zoneIds: z.array(MovementZoneSchema).max(MAX_READIED_PATHS - 1),
           runUpFeet: ReadiedRunUpSchema,
        }).optional(),
      }),
    ]).optional(),
    endTurn: z.object({
      key: z.string().min(1).max(80),
      completed: z.array(AttackD20Schema.extend({
        key: z.string().min(1).max(80), dc: RequestCombatSaveSchema.shape.dc,
      })).max(110),
    }).optional(),
    inspired: AttackD20Schema.extend({ dc: PendingSaveDc }).optional(),
    failed: z.object({
      natural: z.number().int().min(1).max(20), modifier: z.number().int().min(-50).max(60),
      discarded: AttackD20Schema.shape.discarded.optional(),
      mode: z.enum(["normal", "advantage", "disadvantage"]), dc: PendingSaveDc,
    }).optional(),
  }),
    ReadyReactionPromptSchema.extend({ kind: z.literal("ready-attack"),
      bardicRoll: z.object({ victimId: PendingShieldReactionSchema.shape.targetId, attack: AttackD20Schema,
        thrown: z.literal(true).optional(), naturalAttack: NaturalAttackSchema.optional() }).optional(),
     hit: z.object({ victimId: PendingShieldReactionSchema.shape.targetId, attack: AttackD20Schema,
        critical: z.boolean(), uncannyDodge: z.literal(true).optional(), naturalAttack: NaturalAttackSchema.optional() }).optional() }),
   ReadyReactionPromptSchema.extend({ kind: z.literal("ready-move") }),
   ReadyReactionPromptSchema.extend({
     kind: z.literal("ready-spell"),
     spellRoll: z.object({ spell: ReadiedSpellKeySchema, slotLevel: z.number().int().min(1).max(9).optional(),
       metamagic: ReadiedMetamagicSchema.optional(), victimId: PendingShieldReactionSchema.shape.targetId, attack: AttackD20Schema }).optional(),
   }),
   HellishRebukePromptSchema,
   RetaliationPromptSchema,
   FeatherFallPromptSchema,
   FeatherFallPromptSchema.extend({ kind: z.literal("slow-fall"),
     accepted: z.array(PendingShieldReactionSchema.shape.targetId).max(99) }),
  PendingShieldReactionSchema.pick({ id: true, attackerId: true, targetId: true }).extend({
    kind: z.literal("opportunity"),
     hit: z.object({ attack: AttackD20Schema, critical: z.boolean(), naturalAttack: NaturalAttackSchema.optional() }).optional(),
  }),
]);
export type PendingCombatReaction = z.infer<typeof PendingCombatReactionSchema>;

const reactionId = PendingShieldReactionSchema.shape.id;
export const ShieldReactionInputSchema = z.discriminatedUnion("response", [
    z.object({ response: z.literal("cast"), id: reactionId, slotLevel: z.number().int().min(0).max(9),
      protectedIds: z.array(z.string().min(1).max(200)).min(1).max(5).optional(), metamagic: ReactionMetamagicSchema.optional() }),
  z.object({ response: z.literal("pass"), id: reactionId }),
]);
export type ShieldReactionInput = z.infer<typeof ShieldReactionInputSchema>;
export const CombatReactionInputSchema = ShieldReactionInputSchema.or(
  z.object({ response: z.literal("uncanny-dodge"), id: reactionId }),
).or(z.object({ response: z.literal("roll-save"), id: reactionId, useResistance: z.boolean().optional() }))
  .or(z.object({ response: z.literal("accept-gaze"), id: reactionId }))
  .or(z.object({ response: z.literal("deflect-missiles"), id: reactionId }))
  .or(z.object({ response: z.literal("return-missile"), id: reactionId, targetId: PendingShieldReactionSchema.shape.targetId }))
  .or(z.object({ response: z.literal("reroll-save"), id: reactionId }))
  .or(z.object({ response: z.literal("accept-cleansing-touch"), id: reactionId }))
  .or(z.object({ response: z.literal("inspire-save"), id: reactionId }))
  .or(z.object({ response: z.literal("inspire-ray"), id: reactionId }))
  .or(z.object({ response: z.literal("inspire-check"), id: reactionId }))
  .or(z.object({ response: z.literal("counterspell"), id: reactionId, slotLevel: z.number().int().min(3).max(9) }))
    .or(z.object({ response: z.literal("opportunity-attack"), id: reactionId, naturalAttack: NaturalAttackSchema.optional() }))
   .or(z.object({ response: z.literal("retaliate"), id: reactionId }))
    .or(z.object({ response: z.literal("cutting-words"), id: reactionId, damagePart: z.number().int().min(0).max(2).optional() }))
    .or(z.object({ response: z.literal("protection"), id: reactionId }))
    .or(z.object({ response: z.literal("empower-spell"), id: reactionId,
      dice: z.array(z.number().int().min(0).max(99)).min(1).max(100) }))
   .or(z.object({ response: z.literal("slow-fall"), id: reactionId }))
     .or(z.object({ response: z.literal("ready-attack"), id: reactionId, targetId: PendingShieldReactionSchema.shape.targetId,
       thrown: z.literal(true).optional(), naturalAttack: NaturalAttackSchema.optional() }))
    .or(z.object({ response: z.literal("finish-ready-attack"), id: reactionId, spendInspiration: z.boolean() }))
    .or(z.object({ response: z.literal("finish-ready-spell"), id: reactionId, spendInspiration: z.boolean() }))
    .or(z.object({ response: z.literal("ready-spell"), id: reactionId, repellingBeams: RepellingBeamsSchema }).and(z.union([
      z.object({ targetId: PendingShieldReactionSchema.shape.targetId, targetIds: z.never().optional(),
        restoreCondition: RestorableConditionSchema.optional(), condition: z.never().optional(),
        zoneId: z.never().optional(), sculptedIds: z.never().optional() }),
      z.object({ targetIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(20), targetId: z.never().optional(),
        condition: z.enum(["blinded", "deafened"]).optional(), restoreCondition: z.never().optional(),
        zoneId: z.never().optional(), sculptedIds: z.never().optional() }),
      z.object({ zoneId: MovementZoneSchema, targetId: z.never().optional(), targetIds: z.never().optional(),
        condition: z.never().optional(), restoreCondition: z.never().optional(),
        repellingBeams: z.never().optional(), sculptedIds: z.array(PendingShieldReactionSchema.shape.targetId).min(1).max(10).optional() }),
   ])))
   .or(z.object({ response: z.literal("ready-move"), id: reactionId }).and(z.union([
     z.object({ zoneIds: ReadiedRouteSchema, zoneId: z.never().optional() }),
     z.object({ zoneId: MovementZoneSchema, zoneIds: z.never().optional() }),
   ])))
  .or(z.object({ response: z.enum(["roll-opportunity-damage", "roll-ready-damage"]), id: reactionId,
    smiteSlot: z.number().int().min(1).max(5).optional(), stunningStrike: z.literal(true).optional() }));
export type CombatReactionInput = z.infer<typeof CombatReactionInputSchema>;

const AcidArrowDiceSchema = z.number().int().min(1).max(9);
export const AcidArrowSchema = AcidArrowDiceSchema.or(z.object({
  dice: AcidArrowDiceSchema, sourceId: z.string().min(1).max(200),
}));

const roundNumber = z.number().int().positive().safe();
export const GazeLinkSchema = PendingShieldReactionSchema.pick({ targetId: true }).extend({
  expiresRound: roundNumber, familiar: z.literal(true).optional(),
});
export const RageSchema = z.object({
  expiresRound: roundNumber, persistent: z.boolean().optional(), relentless: z.literal(true).optional(),
  frenzyFromRound: roundNumber.optional(),
});
export const InspirationSchema = z.object({
  sides: InspirationSides,
  expiresRound: roundNumber,
});
export const HidingSchema = z.object({
  stealth: z.number().int(),
  from: z.array(z.string().min(1).max(200)).min(1),
});

const grappleSource = z.object({
  sourceId: z.string().min(1).max(200),
  slowsMovement: z.boolean(),
});
export const GrappleSchema = z.union([
  grappleSource.extend({ athletics: z.number().int(), reliableTalent: z.literal(true).optional(),
    grappler: z.literal(true).optional(), restrains: z.literal(true).optional() }),
  grappleSource.extend({
    escapeDc: z.number().int().positive(),
    reach: z.number().int().positive(),
    restrains: z.boolean(),
    blinds: z.literal(true).optional(),
    escapeDisadvantage: z.literal(true).optional(),
     engulfed: z.literal(true).optional(),
     swallowed: z.literal(true).optional(),
  }),
]);

export const TimedCombatEffectSchema = z.object({
   spell: z.enum(["ray_of_frost", "chill_touch", "mage_armor", "longstrider", "jump", "darkvision", "see_invisibility", "freedom_of_movement",
      "foresight", "mind_blank", "haste", "true_seeing", "fire_shield", "regenerate", "heroes_feast", "blink",
        "sanctuary", "warding_bond", "holy_aura", "holy_aura_blindness"]),
  sourceId: z.string().min(1).max(200),
  expiresRound: roundNumber,
  endsAtTurnEnd: z.literal(true).optional(),
  tranquility: z.literal(true).optional(),
  armorClass: z.number().int().min(1).max(40).optional(),
  slotLevel: z.number().int().min(1).max(9).optional(),
  shieldResistance: z.enum(["fire", "cold"]).optional(),
  dc: z.number().int().positive().max(40).optional(),
  concentrationId: z.string().min(1).max(200).optional(),
}).refine((effect) => (!effect.tranquility || (effect.spell === "sanctuary" && effect.expiresRound === Number.MAX_SAFE_INTEGER && !effect.slotLevel)) &&
   (effect.armorClass !== undefined) === (effect.spell === "mage_armor") &&
   (effect.shieldResistance !== undefined) === (effect.spell === "fire_shield") &&
   (effect.dc !== undefined) === (effect.spell === "sanctuary" || effect.spell === "holy_aura") &&
   (effect.concentrationId !== undefined) === (effect.spell === "holy_aura" || effect.spell === "holy_aura_blindness"));

export const VenomEffectSchema = z.object({
  expiresRound: roundNumber,
  unconsciousUntilRound: roundNumber.optional(),
  sleepUntilRound: roundNumber.optional(),
  paralyzedUntilRound: roundNumber.optional(),
}).refine(({ expiresRound, unconsciousUntilRound, sleepUntilRound, paralyzedUntilRound }) =>
  Math.max(unconsciousUntilRound ?? 0, sleepUntilRound ?? 0, paralyzedUntilRound ?? 0) <= expiresRound);

export const RepeatingPoisonSchema = z.object({
  expiresRound: roundNumber.optional(),
  dc: z.number().int().min(1).max(30),
  saveModifier: z.number().int().min(-30).max(30),
  blocksHealing: z.literal(true).optional(),
  ongoingDamage: z.literal("6d6").optional(),
}).refine(({ expiresRound, ongoingDamage }) => expiresRound !== undefined || ongoingDamage !== undefined);

export const HydraStateSchema = z.object({
  heads: z.number().int().nonnegative().safe(),
  lostHeads: z.number().int().nonnegative().safe(),
  damageThisTurn: z.number().int().nonnegative().safe(),
  damageTurnId: z.string().min(1).max(600).optional(),
  fireSinceTurn: z.boolean(),
});

export const MonsterAilmentSchema = z.object({
  effect: z.enum(["cockatrice_bite", "ghoul_claws", "ghast_claws", "blinding_breath", "blinding_spittle", "sleep_breath", "paralyzing_breath", "chuul_tentacles", "petrifying_breath", "paralyzing_touch", "quasit_scare"]),
  condition: z.enum(["restrained", "petrified", "paralyzed", "blinded", "unconscious", "poisoned", "frightened"]),
  expiresRound: roundNumber.optional(),
  dc: z.number().int().min(1).max(30),
  saveModifier: z.number().int().min(-30).max(30),
  sourceId: z.string().min(1).max(200).optional(),
}).refine(({ effect, condition, expiresRound }) =>
  expiresRound !== undefined || (effect === "petrifying_breath" && condition === "petrified"));
export type MonsterAilment = z.infer<typeof MonsterAilmentSchema>;

export const BlindnessDeafnessChoiceSchema = z.enum(["blinded", "deafened"]);
export const GreaterRestorationChoiceSchema = z.enum(["charmed", "petrified", "curse", "maximum-hp", "ability-score", "exhaustion", "contact madness", "feebleminded"]);
export const RevivalDetailsSchema = z.object({
  newLineage: LineageSchema.optional(),
  minutesSinceDeath: z.number().nonnegative().max(110_000_000)
    .describe("Host-confirmed minutes since death, excluding any time covered by Gentle Repose."),
  confirmed: z.literal(true).describe("The DM confirmed the required diamonds, willing soul, and eligible remains and cause of death."),
});
export const CommandWordSchema = z.enum(["approach", "drop", "flee", "grovel", "halt"]);
export const CurseChoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ability"), ability: z.enum(ABILITIES) }),
  z.object({ kind: z.literal("attacks") }),
  z.object({ kind: z.literal("inaction") }),
  z.object({ kind: z.literal("damage") }),
]);
export const ContagionDiseaseSchema = z.enum(["blinding sickness", "filth fever", "flesh rot", "mindfire", "seizure", "slimy doom"]);
export const ControlCastSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("command"), word: CommandWordSchema,
    understoodAndSafe: z.literal(true).describe("All selected creatures understand the command, and obeying it is not directly harmful.") }),
  z.object({ kind: z.literal("bestow_curse"), curse: CurseChoiceSchema }),
  z.object({ kind: z.literal("contagion"), disease: ContagionDiseaseSchema }),
  z.object({ kind: z.literal("flesh_to_stone"), flesh: z.literal(true) }),
  z.object({ kind: z.literal("divine_word"), awayFromHome: z.array(z.string().min(1).max(200)).max(100)
    .describe("Selected celestials, elementals, fey, and fiends confirmed to be away from their home plane.") }),
]);
export type ControlCast = z.infer<typeof ControlCastSchema>;

export const SpellConditionSchema = z.object({
  sourceId: z.string().min(1).max(200),
  spell: z.enum(["hold_person", "hold_monster", "blindness_deafness", "power_word_stun", "sunburst",
    "sleep", "color_spray", "bless", "bane", "ray_of_enfeeblement", "invisibility", "greater_invisibility", "fly", "spider_climb", "magic_weapon",
     "faerie_fire", "entangle", "hypnotic_pattern", "hideous_laughter", "beacon_of_hope", "haste", "slow", "fear", "banishment", "enlarge_reduce",
        "web", "black_tentacles", "phantasmal_killer", "irresistible_dance", "sunbeam", "eyebite", "heat_metal",
         "command", "confusion", "flesh_to_stone", "maze", "divine_word", "feeblemind", "weird", "bestow_curse", "contagion", "branding_smite",
         "compulsion", "prismatic_spray", "prismatic_wall", "reverse_gravity", "storm_of_vengeance", "telekinesis", "arcane_hand"]),
  condition: z.enum(["paralyzed", "blinded", "deafened", "stunned", "unconscious", "blessed", "baned", "enfeebled",
     "invisible", "flying", "spider climbing", "weapon enchanted", "outlined", "restrained", "hypnotized", "laughing", "hopeful",
       "hasted", "slowed", "frightened", "banished", "enlarged", "reduced", "dancing", "sickened", "heated",
        "commanded", "confused", "petrified", "feebleminded", "cursed", "diseased", "branded", "compelled", "suspended", "grappled"]),
  concentrationId: z.string().min(1).max(200).optional(),
  expiresRound: roundNumber.optional(),
  dc: z.number().int().positive().optional(),
  saveModifier: z.number().int().optional(),
  slotLevel: z.number().int().min(1).max(9).optional(),
  weaponBonus: z.number().int().min(1).max(3).optional(),
  command: CommandWordSchema.optional(),
  curse: CurseChoiceSchema.optional(),
  disease: ContagionDiseaseSchema.optional(),
  progress: z.object({ successes: z.number().int().min(0).max(2), failures: z.number().int().min(0).max(3) }).optional(),
  stunUntilRound: roundNumber.optional(),
  startsRound: roundNumber.optional(),
}).refine((effect) =>
  (effect.weaponBonus !== undefined) === (effect.spell === "magic_weapon") &&
  Boolean(effect.command) === (effect.spell === "command") &&
  (effect.startsRound !== undefined) === (effect.spell === "command") &&
  Boolean(effect.curse) === (effect.spell === "bestow_curse") &&
  Boolean(effect.disease) === (effect.spell === "contagion") &&
  (effect.stunUntilRound === undefined || effect.disease === "slimy doom") &&
   (!effect.progress || effect.spell === "flesh_to_stone" || effect.spell === "contagion" ||
     effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall"));
export type SpellCondition = z.infer<typeof SpellConditionSchema>;

export const LightSpellSchema = z.object({
  targetId: z.string().min(1).max(200),
  expiresRound: roundNumber,
});

export const SpiritualWeaponSchema = z.object({
  zoneId: z.string().min(1).max(200).optional(),
  expiresRound: roundNumber,
  slotLevel: z.number().int().min(2).max(9),
});
export const MirrorImageSchema = z.object({
  duplicates: z.number().int().min(1).max(3),
  armorClass: z.number().int().min(0).max(20),
  expiresRound: roundNumber,
});
export const HarmReductionSchema = z.object({
  amount: z.number().int().positive(),
  expiresRound: roundNumber,
});
export const SizeChangeSchema = z.enum(["enlarged", "reduced"]);

export const ShillelaghEffectSchema = z.object({
  weapon: z.enum(["club", "quarterstaff"]),
  expiresRound: roundNumber,
});

export const MinorIllusionInputSchema = z.object({
  kind: z.enum(["image", "sound"]),
  description: z.string().trim().min(1).max(120),
});
export const MinorIllusionEffectSchema = MinorIllusionInputSchema.extend({
  id: z.string().min(1).max(200),
  zoneId: z.string().min(1).max(80),
  dc: z.number().int().positive(),
  expiresRound: roundNumber,
  discernedBy: z.array(z.string().min(1).max(200)).max(100),
});

export const TemporaryHitPointsSchema = z.object({
  fiend: z.literal(true).optional(),
  journalWardId: z.string().min(1).max(200).optional(),
  amount: z.number().int().positive(),
  expiresRound: roundNumber.optional(),
  concentrationId: z.string().min(1).max(200).optional(),
});

export const HeroismEffectSchema = z.object({
  sourceId: z.string().min(1).max(200),
  concentrationId: z.string().min(1).max(200),
  amount: z.number().int().nonnegative(),
});

export const DifficultAreaSchema = z.object({
  sourceId: z.string().min(1).max(200),
  zoneIds: z.array(z.string().min(1).max(80)).min(1).max(20),
  expiresRound: roundNumber,
});

export const SpellAreaSchema = z.object({
  spell: z.enum(["entangle", "grease", "darkness", "daylight", "silence", "fog_cloud",
    "moonbeam", "spike_growth", "insect_plague", "cloudkill", "incendiary_cloud", "web", "stinking_cloud", "spirit_guardians",
    "black_tentacles", "sleet_storm", "wall_of_fire", "blade_barrier", "wall_of_thorns", "wind_wall", "guardian_of_faith",
     "flaming_sphere", "gust_of_wind", "globe_of_invulnerability", "wall_of_force", "wall_of_stone", "forcecage",
      "delayed_blast_fireball", "earthquake", "reverse_gravity", "storm_of_vengeance", "wall_of_ice", "prismatic_wall", "antimagic_field"]),
  sourceId: z.string().min(1).max(200),
  originId: z.string().min(1).max(80),
  zoneIds: z.array(z.string().min(1).max(80)).min(1).max(20),
  expiresRound: roundNumber,
  slotLevel: z.number().int().min(1).max(9),
  concentrationId: z.string().min(1).max(200).optional(),
  dc: z.number().int().positive().optional(),
  exemptIds: z.array(z.string().min(1).max(200)).max(100).optional(),
  guardianDamageType: z.enum(["radiant", "necrotic"]).optional(),
  driftFeet: z.number().int().positive().max(600).multipleOf(5).optional(),
  hotZoneIds: z.array(z.string().min(1).max(80)).max(20).optional(),
  guardianDamageDealt: z.number().int().min(1).max(59).optional(),
  permanent: z.literal(true).optional(),
  cageForm: z.enum(["box", "bars"]).optional(),
  panelDamage: z.record(z.string().min(1).max(80), z.number().int().min(1).max(180)).optional(),
  charge: z.number().int().min(0).max(10).optional(),
  ceilingFeet: z.number().int().min(5).max(100).optional(),
  anchorIds: z.array(z.string().min(1).max(200)).max(100).optional(),
  lightningIds: z.array(z.string().min(1).max(200)).max(6).optional(),
  castZoneId: lightZoneId.optional(),
  layersRemoved: z.number().int().min(1).max(6).optional(),
});
export type SpellArea = z.infer<typeof SpellAreaSchema>;
export const AreaPlacementSchema = z.object({
  additionalZones: z.array(z.string().min(1).max(80)).max(9).optional(),
  hotZones: SpellAreaSchema.shape.hotZoneIds,
  cageForm: z.enum(["box", "bars"]).optional(),
  ceilingFeet: SpellAreaSchema.shape.ceilingFeet,
  anchorIds: SpellAreaSchema.shape.anchorIds,
  lightningIds: SpellAreaSchema.shape.lightningIds,
});
export type AreaPlacement = z.infer<typeof AreaPlacementSchema>;

export const TurnedUndeadSchema = z.object({
  sourceId: z.string().min(1).max(200),
  expiresRound: roundNumber,
});

export const IntimidatingPresenceSchema = z.object({
  sourceId: z.string().min(1).max(200), expiresRound: roundNumber, resisted: z.boolean(),
});
export const QuiveringPalmSchema = z.object({
  id: reactionId, targetId: z.string().min(1).max(200), expiresRound: roundNumber,
});
export const KiStunSchema = z.object({
  sourceId: z.string().min(1).max(200),
  expiresRound: roundNumber,
});

export const BattlefieldSavesSchema = z.object({ dex: z.number().int(), con: z.number().int(), wis: z.number().int() });

export const WildShapeSchema = z.object({
  inkSpent: z.literal(true).optional(),
  normalBattlefieldSaves: BattlefieldSavesSchema.optional(),
  normalPassivePerception: z.number().int().optional(),
  form: z.string().min(1).max(100),
  normalHp: z.number().int().nonnegative(),
  normalMaxHp: z.number().int().positive(),
  normalAc: z.number().int().nonnegative(),
  concentrationSaveModifier: z.number().int().optional(),
  expiresRound: roundNumber,
  normalMonsterUses: z.object({
    slots: z.array(z.number().int().nonnegative()).max(9).optional(),
    legendaryResistance: z.number().int().nonnegative().optional(),
    legendaryActions: z.number().int().nonnegative().optional(),
    healingTouch: z.number().int().nonnegative().optional(),
  }).optional(),
  magic: z.object({
    spell: z.enum(["animal_shapes", "polymorph", "shapechange", "true_polymorph"]),
    sourceId: z.string().min(1).max(200),
    concentrationId: z.string().min(1).max(200).optional(),
  }).optional(),
});

export const CheckHelpSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("search") }),
  z.object({ kind: z.literal("medicine"), patientId: z.string().min(1).max(200) }),
  z.object({ kind: z.literal("task"), taskId: z.string().min(1).max(80) }),
]);
export type CheckHelp = z.infer<typeof CheckHelpSchema>;
export const PendingCheckHelpSchema = z.object({ targetId: z.string().min(1).max(200), check: CheckHelpSchema });

export interface Combatant {
  visibleHumanoid?: true;
  possession?: { targetId: string };
  possessedBy?: string;
  possessionSpent?: true;
  possessionImmunity?: string[];
  ghostKey?: string;
  possessionImmunityExpiry?: { heroId: string; expiresRound: number }[];
  battlefieldSaves?: z.infer<typeof BattlefieldSavesSchema>;
   strengthScore?: number;
   dexterityScore?: number;
  /** Public challenge limit for the form picker when the monster profile is hidden. */
  formLimitXp?: number;
  moonbeamSuppressed?: true;
  antimagicSuppressed?: true;
  id: string;
  name: string;
  kind: CombatantKind;
   guidingLight?: z.infer<typeof GuidingLightSchema>;
   gaze?: z.infer<typeof GazeLinkSchema>;
  concentration?: CombatConcentration;
  /** Owning player id for player characters. */
  playerId?: string | null;
  /** Bestiary key for monsters. */
  monsterKind?: string;
  /** Vulnerabilities granted by effects for this encounter. */
  vulnerabilities?: z.infer<typeof CombatVulnerabilitySchema>[];
  breathSpent?: boolean;
  teleportSpent?: boolean;
  monsterSlotsUsed?: number[];
  helpedBy?: string[];
  checkHelp?: z.infer<typeof PendingCheckHelpSchema>;
  grapple?: z.infer<typeof GrappleSchema>;
  pinning?: true;
  weaponReach?: 10;
  pactWeapon?: z.infer<typeof WeaponKeySchema>;
  pactWeaponTwoHanded?: true;
  pactWeaponDrop?: z.infer<typeof PactWeaponDropSchema>;
  /** Thrown copies no longer accounted for by the equipped hands. */
  thrownStowed?: Partial<Record<z.infer<typeof WeaponKeySchema>, number>>;
  thrownMain?: number;
  thrownOffhand?: true;
  net?: { sourceId: string; hp: number };
  heavilyEncumbered?: true;
  fiendResistance?: DamageType;
  size?: "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan";
  /** Observable reach used when previewing movement for players. */
  meleeReaches?: number[];
  shedsLight?: boolean;
  timedEffects?: z.infer<typeof TimedCombatEffectSchema>[];
  /** Mirrored damage awaiting settlement after the current damage batch. */
  bondDamage?: { sourceId: string; amount: number }[];
  resurrectionPenalty?: number;
  spiritualWeapon?: z.infer<typeof SpiritualWeaponSchema>;
  mirrorImage?: z.infer<typeof MirrorImageSchema>;
  harmReduction?: z.infer<typeof HarmReductionSchema>;
  huntersMarkTurnId?: string;
  aid?: { amount: number; expiresRound: number };
   acidArrows?: z.infer<typeof AcidArrowSchema>[];
  venom?: z.infer<typeof VenomEffectSchema>;
  repeatingPoison?: z.infer<typeof RepeatingPoisonSchema>;
  persistentPoison?: true;
  monsterAilments?: MonsterAilment[];
  turnedUndead?: z.infer<typeof TurnedUndeadSchema>;
  kiStuns?: z.infer<typeof KiStunSchema>[];
  openHandBlocks?: z.infer<typeof KiStunSchema>[];
  quiveringPalm?: z.infer<typeof QuiveringPalmSchema>;
  intimidatingPresence?: z.infer<typeof IntimidatingPresenceSchema>[];
  wildShape?: z.infer<typeof WildShapeSchema>;
  elf?: true;
  ignited?: true;
  surprisedAtStart?: true;
  surpriseAttackSpent?: true;
  relentlessSpent?: true;
  wildShapeRelentlessSpent?: true;
  regenerationSuppressed?: true;
  hydra?: z.infer<typeof HydraStateSchema>;
  legendaryResistanceSpent?: number;
  legendaryActionsSpent?: number;
  healingTouchSpent?: number;
  /** Present while a shrieker is sounding; tail is turns left after the trigger leaves. */
  shriek?: { tail?: number };
  bloodDrain?: { targetId: string; drained: number };
  spellConditions?: SpellCondition[];
  summoned?: z.infer<typeof SummonedCombatantSchema>;
  temporaryHp?: z.infer<typeof TemporaryHitPointsSchema>;
  heroism?: z.infer<typeof HeroismEffectSchema>[];
  surprised?: boolean;
  alert?: boolean;
  evasion?: boolean;
  blindsense?: boolean;
  elusive?: boolean;
  purityOfBody?: boolean;
  divineHealth?: boolean;
  auraOfCourage?: boolean;
  devotionLevel?: number;
  devotionProtected?: true;
  diamondSoulBonus?: number;
  emptyBodyExpiresRound?: number;
  landsStride?: boolean;
  thiefLevel?: number;
  escapeTheHorde?: boolean;
  steelWill?: boolean;
  feralSenses?: boolean;
  devilsSight?: true;
  protectionAura?: { bonus: number; radius: 10 | 30 } | null;
  survivorHealing?: number;
  strengthCheckFloor?: number;
  dangerSense?: boolean;
  mindlessRage?: boolean;
  lineage?: Lineage | null;
  relentlessEnduranceSpent?: true;
  relentlessRageAttempts?: number;
  exhaustion?: number;
  exhaustionHpLoss?: number;
  feastHp?: number;
  passivePerception?: number;
  darkvision?: number;
  poisonProtectionExpiresRound?: number;
  deathWardExpiresRound?: number;
  lightSpell?: z.infer<typeof LightSpellSchema>;
  produceFlameExpiresRound?: number;
  shillelagh?: z.infer<typeof ShillelaghEffectSchema>;
  sacredWeapon?: { offhand: boolean; expiresRound: number };
  divineSenseEndsRound?: number;
  holyNimbusExpiresRound?: number;
  minorIllusion?: z.infer<typeof MinorIllusionEffectSchema>;
  speed?: number;
  hp: number;
  life?: LifeState;
  maxHp: number;
  ac: number;
  initiative: number;
  awaitingInitiative?: true;
  pendingInitiative?: StoredCheckRoll;
  conditions: string[];
  zoneId?: string;
  /** Remains in the combat log and roster, but no longer participates in the encounter. */
  withdrawn?: boolean;
  /** A reaction spent or unavailable until the combatant's next turn begins. */
    reactionSpent?: boolean;
    landOnFeetFromMount?: true;
    readiedAttack?: z.infer<typeof ReadiedAttackSchema>;
    readiedMove?: z.infer<typeof ReadiedMoveSchema>;
  shielded?: boolean;
  rage?: z.infer<typeof RageSchema>;
  tookDamage?: boolean;
  reckless?: boolean;
  inspiration?: z.infer<typeof InspirationSchema>;
  hiding?: z.infer<typeof HidingSchema>;
  mockeryExpiresRound?: number;
}

export function combatantReadiness({ hp, maxHp, withdrawn }: Pick<Combatant, "hp" | "maxHp" | "withdrawn">): string {
  if (withdrawn) return "Retreated";
  if (hp <= 0) return "Down";
  if (hp >= maxHp) return "Unhurt";
  if (hp <= maxHp / 4) return "Badly wounded";
  return "Wounded";
}

export const DEFAULT_COMBAT_APPROACH_FEET = 120;
const combatApproachFeet = z.number().int().positive().max(1_000_000);
export const CombatApproachesSchema = z.array(z.object({
  location: z.string().trim().min(1).max(120),
  distanceFeet: combatApproachFeet,
  aware: z.boolean().optional(),
})).refine((approaches) => new Set(approaches.map(({ location }) => location)).size === approaches.length,
  "Provide one distance per location.");
export type CombatApproaches = z.infer<typeof CombatApproachesSchema>;

export const CombatTravelSchema = z.array(z.object({
  characterId: z.string().min(1).max(200),
  remainingFeet: combatApproachFeet,
  aware: z.boolean(),
  actedRound: z.number().int().nonnegative().safe(),
}));
export const CombatTravelInputSchema = z.object({
  characterId: z.string().min(1).max(200),
  turnId: reactionId,
  choice: z.enum(["walk", "dash", "hold", "notify"]),
});
export type CombatTravelInput = z.infer<typeof CombatTravelInputSchema>;

export const InkCloudSchema = z.object({
  zoneIds: z.array(z.string().min(1).max(80)).min(1).max(30),
  expiresRound: roundNumber,
});

export interface CombatState {
  /** Computed for the sensing player's view only. No creature identifiers. */
  divineSenseReadings?: { type: "celestial" | "fiend" | "undead" | "consecrated" | "desecrated"; zoneId?: string; name?: string }[];
  /** Internal link to the prepared final encounter, preserved across combat saves. */
  storyClimax?: true;
  storyEncounter?: number;
  active: boolean;
  round: number;
  turnIndex: number;
  combatants: Combatant[];
  travel?: z.infer<typeof CombatTravelSchema>;
  /** Missing on encounters saved before action tracking was added. */
  turn?: CombatTurn;
  layout?: EncounterLayout;
  difficultAreas?: z.infer<typeof DifficultAreaSchema>[];
  inkClouds?: z.infer<typeof InkCloudSchema>[];
  spellAreas?: SpellArea[];
  pendingShield?: PendingShieldReaction;
  pendingReaction?: PendingCombatReaction;
  timeStop?: z.infer<typeof TimeStopSchema>;
}

export const TimeStopSchema = z.object({ casterId: z.string().min(1).max(200), turns: z.number().int().min(1).max(5),
  originId: lightZoneId.optional() });

const combatActionKind = z.enum(["other", "cantrip", "leveled-spell"]);
const combatTargetId = z.string().min(1).max(200);
export const CombatVulnerabilityInputSchema = CombatVulnerabilitySchema.extend({
  targetId: combatTargetId,
  turnId: reactionId,
  operation: z.enum(["add", "remove"]),
});
export type CombatVulnerabilityInput = z.infer<typeof CombatVulnerabilityInputSchema>;

export const FormSpellInputSchema = z.object({
  spell: z.enum(["animal_shapes", "polymorph", "shapechange", "true_polymorph"]),
  targets: z.array(z.object({ targetId: combatTargetId, form: z.string().min(1).max(100), willing: z.literal(true).optional() })).min(1).max(100),
  reuse: z.literal(true).optional(),
  sceneConfirmed: z.literal(true).optional(),
  slotLevel: z.number().int().min(4).max(9).optional(),
});
export type FormSpellInput = z.infer<typeof FormSpellInputSchema>;
export const PrismaticLayerEvidenceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("damage"), damageType: z.enum(["cold", "fire", "force"]), amount: z.number().int().min(1).max(1000) }),
  z.object({ kind: z.enum(["strong-wind", "portal", "daylight", "dispel-magic", "rod-of-cancellation"]) }),
]);
export const DefensiveMagicUseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("dismiss-bond") }),
  z.object({ kind: z.literal("roll-sphere"), zoneId: lightZoneId }),
  z.object({ kind: z.literal("attack-wall"), sourceId: combatTargetId, originId: lightZoneId, zoneId: lightZoneId }),
  z.object({ kind: z.literal("break-enchantment"), targetId: combatTargetId }),
  z.object({ kind: z.literal("dismiss-outsider"), targetId: combatTargetId, awayFromHome: z.literal(true) }),
]);
export type DefensiveMagicUse = z.infer<typeof DefensiveMagicUseSchema>;
export const BattlefieldMagicSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("direct-compulsion"), zoneId: lightZoneId }),
  z.object({ kind: z.literal("touch-bead"), sourceId: combatTargetId, destinationId: lightZoneId.optional() }),
  z.object({ kind: z.literal("telekinesis"), targetId: combatTargetId, destinationId: lightZoneId.optional(),
    cast: z.literal(true).optional(), slotLevel: z.number().int().min(5).max(9).optional() }),
  z.object({ kind: z.literal("arcane-hand"), zoneId: lightZoneId, targetId: combatTargetId.optional(), destinationId: lightZoneId.optional(),
    command: z.enum(["fist", "push", "grasp", "crush", "cover"]).optional(),
    cast: z.literal(true).optional(), slotLevel: z.number().int().min(5).max(9).optional() }),
  z.object({ kind: z.literal("attack-hand"), sourceId: combatTargetId }),
  z.object({ kind: z.literal("escape-hand"), sourceId: combatTargetId, skill: z.enum(["athletics", "acrobatics"]) }),
]);
export type BattlefieldMagic = z.infer<typeof BattlefieldMagicSchema>;
export const MAX_SPELL_TARGETS = 11;
export const MAX_HEALING_TARGETS = 100;
export const HealingAllocationsSchema = z.array(z.object({
  targetId: z.string().min(1).max(200),
  amount: z.number().int().min(1).max(700),
})).min(1).max(MAX_HEALING_TARGETS);
export type HealingAllocation = z.infer<typeof HealingAllocationsSchema>[number];
export const CombatProposalSchema = z.object({
  id: reactionId,
  content: z.string().trim().min(1).max(2000),
});
export type CombatProposal = z.infer<typeof CombatProposalSchema>;

const rulingText = z.string().trim().min(1).max(300);
export const CombatRulingDraftSchema = z.object({
  kind: z.enum(["check", "save", "ruling"]),
  ability: AbilitySchema,
  skill: SkillSchema.nullable(),
  dc: z.number().int().min(1).max(30),
  spendAction: z.boolean(),
  success: rulingText,
  failure: rulingText,
});
export type CombatRulingDraft = z.infer<typeof CombatRulingDraftSchema>;

export const CombatRulingInputSchema = z.union([
  z.object({ kind: z.literal("dismiss"), id: reactionId, reason: rulingText }),
  CombatRulingDraftSchema.extend({
    id: reactionId,
    damage: z.object({
      targetId: combatTargetId,
      amount: z.number().int().min(1).max(200),
      type: DamageTypeSchema,
      on: z.enum(["success", "failure"]),
    }).optional(),
  }),
]);
export type CombatRulingInput = z.infer<typeof CombatRulingInputSchema>;

export type MonkStrike = z.infer<typeof MonkStrikeSchema>;

export const CombatTurnSchema = z.object({
  hordeBreaker: z.object({
    targetId: combatTargetId, weaponName: z.string().min(1).max(120),
    offhand: z.literal(true).optional(), thrown: z.literal(true).optional(),
  }).optional(),
  hordeBreakerSpent: z.literal(true).optional(),
  metamagic: z.object({ spell: SpellKeySchema, option: MetamagicSchema, heightenedTargetId: combatTargetId.optional(),
    carefulIds: z.array(combatTargetId).min(1).max(20).optional() }).optional(),
  supremeSneak: z.literal(true).optional(),
  objectInteractionUsed: z.literal(true).optional(),
  netAttack: z.literal(true).optional(),
  surgeNetAttack: z.literal(true).optional(),
  fallRevision: z.number().int().nonnegative().safe().optional(),
  hasted: z.literal(true).optional(),
  hasteActionUsed: z.literal(true).optional(),
  slowed: z.literal(true).optional(),
  retching: z.literal(true).optional(),
  control: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("command"), word: CommandWordSchema, sourceId: combatTargetId }),
    z.object({ kind: z.literal("confusion"), roll: z.number().int().min(1).max(10),
      direction: z.number().int().min(1).max(8).optional(), targetId: combatTargetId.optional(), previousZone: lightZoneId.optional() }),
    z.object({ kind: z.literal("curse") }),
  ]).optional(),
  hazardEntries: z.array(z.object({ targetId: combatTargetId, concentrationId: z.string().min(1).max(200) })).max(300).optional(),
  id: z.string().min(1),
  action: combatActionKind.nullable(),
  actionSurged: z.boolean().optional(),
  surgeAction: combatActionKind.optional(),
  surgeWeaponAttacks: z.number().int().min(1).max(4).optional(),
  bonusSpell: z.boolean(),
  bonusActionUsed: z.boolean().optional(),
   movementSpent: z.number().int().nonnegative().optional(),
   steedMovementSpent: z.number().int().nonnegative().optional(),
   beastMultiattack: z.enum(["ape", "black_bear", "giant_badger"]).optional(),
   steedAction: z.enum(["dash", "disengage", "dodge"]).optional(),
   shareSteedSpell: z.literal(true).optional(),
   jumpRunUp: z.object({ zoneId: z.string().min(1).max(80), feet: z.union([z.literal(5), z.literal(10)]) }).optional(),
   stepOfTheWind: z.literal(true).optional(),
  chargeFrom: z.string().min(1).max(80).optional(),
  opportunityDestination: z.string().min(1).max(80).optional(),
  opportunityPassed: z.array(z.string().min(1).max(200)).optional(),
  readyQueue: z.array(combatTargetId).min(1).max(100).optional(),
  readyQueueFromMovement: z.literal(true).optional(),
  readyQueueFromSpell: z.literal(true).optional(),
  readyQueueFromAttack: z.literal(true).optional(),
  readyQueueSourceId: combatTargetId.optional(),
  legendaryReadyResumeIndex: z.number().int().nonnegative().optional(),
  readyDeparture: DepartureSchema.extend({ attackerId: combatTargetId }).optional(),
  finishAfterTeleport: z.literal(true).optional(),
  finishAfterSpellReady: z.literal(true).optional(),
  finishAfterAttackReady: z.enum(["finish", "advance"]).optional(),
  turnedUndeadFlight: z.literal(true).optional(),
  monsterAttacks: z.number().int().positive().optional(),
  monsterAttackLimit: z.number().int().min(1).max(4).optional(),
  monsterSneakAttackSpent: z.literal(true).optional(),
  pounceTargetId: combatTargetId.optional(),
  monsterFollowUpTargetId: combatTargetId.optional(),
  monsterPreviousTargetId: combatTargetId.optional(),
  monsterRangedVolley: z.literal(true).optional(),
  monsterReeled: z.literal(true).optional(),
  rechargeChecked: z.literal(true).optional(),
  dashed: z.boolean().optional(),
  extraDashes: z.number().int().min(1).max(2).optional(),
  disengaged: z.boolean().optional(),
  attackedHostile: z.boolean().optional(),
  weaponAttacks: z.number().int().min(1).max(4).optional(),
  martialArtsReady: z.literal(true).optional(),
  offhandReady: z.literal(true).optional(),
  frenzyAttacked: z.literal(true).optional(),
  heroSneakAttackSpent: z.literal(true).optional(),
  colossusSlayers: z.array(z.string().min(1).max(200)).optional(),
  volley: z.object({
    zoneId: z.string().min(1).max(80), originId: z.string().min(1).max(80),
    targetIds: z.array(z.string().min(1).max(200)).min(1),
  }).optional(),
  whirlwind: z.object({
    originId: z.string().min(1).max(80), targetIds: z.array(z.string().min(1).max(200)).min(1),
  }).optional(),
  lifeDivineStrikeSpent: z.literal(true).optional(),
  survivorRestored: z.number().int().positive().max(10).optional(),
  flurryReady: z.literal(true).optional(),
  flurryStrikes: z.union([z.literal(1), z.literal(2)]).optional(),
  proposal: CombatProposalSchema.optional(),
  pendingAttack: z.object({
    hordeBreaker: z.literal(true).optional(),
    whirlwind: z.literal(true).optional(),
    volleyZoneId: z.string().min(1).max(80).optional(),
    thrown: z.literal(true).optional(),
    id: reactionId,
    targetId: z.string().min(1).max(200),
    attack: AttackD20Schema,
    monkStrike: MonkStrikeSchema.optional(),
     frenzy: z.literal(true).optional(),
      pounce: z.literal(true).optional(),
      naturalAttack: NaturalAttackSchema.optional(),
    offhand: z.literal(true).optional(),
    damage: z.object({
      expression: z.string().min(1),
      critical: z.boolean(),
      sneakDice: z.number().int().nonnegative().optional(),
      uncannyDodge: z.literal(true).optional(),
    }).optional(),
     spell: z.object({
       key: SpellKeySchema,
       familiarId: z.string().min(1).max(200).optional(),
       slotLevel: z.number().int().min(1).max(9).optional(),
       metamagic: MetamagicSchema.optional(),
    }).optional(),
  }).optional(),
});
export type CombatTurn = z.infer<typeof CombatTurnSchema>;

export const CombatActionSchema = z.discriminatedUnion("kind", [
   z.object({ kind: z.literal("gaze-of-two-minds"), turnId: z.string().min(1), targetId: combatTargetId }),
   z.object({ kind: z.literal("familiar-senses"), turnId: z.string().min(1), targetId: combatTargetId }),
  z.object({ kind: z.literal("maintain-gaze"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("end-gaze"), turnId: z.string().min(1) }),
    ReadyPreparationSchema.extend({ kind: z.literal("ready-attack"), turnId: z.string().min(1) }),
    ReadyPreparationSchema.extend({ kind: z.literal("ready-move"), turnId: z.string().min(1) }),
    ReadyPreparationSchema.extend({ kind: z.literal("ready-spell"), turnId: z.string().min(1),
       spell: ReadiedSpellKeySchema, slotLevel: z.number().int().min(1).max(9).optional(), metamagic: ReadiedMetamagicSchema.optional() }),
  z.object({ kind: z.literal("attack"), turnId: z.string().min(1), targetId: combatTargetId,
    approach:z.object({path:z.array(z.string().min(1).max(80)).min(1).max(32),
      expectedMovementSpent:z.number().int().nonnegative(),cost:z.number().int().positive()}).optional(),
     hordeBreaker: z.literal(true).optional(),
    whirlwind: z.literal(true).optional(),
    volleyZoneId: z.string().min(1).max(80).optional(),
    thrown: z.literal(true).optional(),
      reckless: z.boolean().optional(), monkStrike: MonkStrikeSchema.optional(), offhand: z.literal(true).optional(),
      frenzy: z.literal(true).optional(), pounce: z.literal(true).optional(), naturalAttack: NaturalAttackSchema.optional() }),
  z.object({ kind: z.literal("chain-familiar-attack"), turnId: z.string().min(1), familiarId: combatTargetId, targetId: combatTargetId,
    ranged: z.literal(true).optional() }),
  z.object({ kind: z.literal("finish-inspired-attack"), turnId: z.string().min(1), id: reactionId, spend: z.boolean() }),
  z.object({ kind: z.literal("roll-attack-damage"), turnId: z.string().min(1), id: reactionId,
    smiteSlot: z.number().int().min(1).max(5).optional(), stunningStrike: z.literal(true).optional(), openHand: OpenHandSchema.optional(),
    quiveringPalm: z.literal(true).optional() }),
  z.object({ kind: z.literal("quivering-palm"), turnId: z.string().min(1), id: reactionId, dismiss: z.boolean() }),
  z.object({ kind: z.literal("intimidating-presence"), turnId: z.string().min(1), targetId: z.string().min(1), extend: z.boolean() }),
  z.object({ kind: z.literal("inspire"), turnId: z.string().min(1), targetId: combatTargetId }),
  z.object({
     kind: z.literal("spell"),
     turnId: z.string().min(1),
     targetId: combatTargetId,
     familiarId: combatTargetId.optional(),
    spell: SpellKeySchema,
    condition: BlindnessDeafnessChoiceSchema.optional(),
    control: ControlCastSchema.optional(),
    restoreCondition: RestorableConditionSchema.optional(),
    greaterRestoration: GreaterRestorationChoiceSchema.optional(),
    componentsConfirmed: z.literal(true).optional(),
    sizeChange: SizeChangeSchema.optional(),
    energyType: EnergyDamageTypeSchema.optional(),
    slotLevel: z.number().int().min(1).max(9).optional(),
    metamagic: MetamagicSchema.optional(),
  }),
  z.object({
     kind: z.literal("area-spell"),
    turnId: z.string().min(1),
    spell: SpellKeySchema,
    zoneId: z.string().min(1).max(80),
    companionId: combatTargetId.optional(),
    additionalLightZones: z.array(lightZoneId).max(3).optional(),
    minorIllusion: MinorIllusionInputSchema.optional(),
    upcastDamageType: DamageTypeSchema.optional(),
    exemptIds: SpellAreaSchema.shape.exemptIds,
     guardianDamageType: SpellAreaSchema.shape.guardianDamageType,
      sculptedIds: z.array(combatTargetId).min(1).max(10).optional(),
      carefulIds: z.array(combatTargetId).min(1).max(20).optional(),
      heightenedTargetId: combatTargetId.optional(),
     areaPlacement: AreaPlacementSchema.optional(),
     componentsConfirmed: z.literal(true).optional(),
     slotLevel: z.number().int().min(1).max(9).optional(),
     metamagic: MetamagicSchema.optional(),
  }),
  z.object({
     kind: z.literal("multi-spell"),
     turnId: z.string().min(1),
     spell: SpellKeySchema,
     targetIds: z.array(combatTargetId).min(1).max(MAX_HEALING_TARGETS),
     familiarId: combatTargetId.optional(),
    zoneId: z.string().min(1).max(80).optional(),
     condition: BlindnessDeafnessChoiceSchema.optional(),
     sizeChange: SizeChangeSchema.optional(),
    control: ControlCastSchema.optional(),
    componentsConfirmed: z.literal(true).optional(),
    slotLevel: z.number().int().min(1).max(9).optional(),
    metamagic: MetamagicSchema.optional(),
     heightenedTargetId: combatTargetId.optional(),
     repellingBeams: RepellingBeamsSchema,
     carefulIds: z.array(combatTargetId).min(1).max(20).optional(),
  }),
  z.object({ kind: z.literal("defensive-magic"), turnId: z.string().min(1), use: DefensiveMagicUseSchema }),
  z.object({ kind: z.literal("battlefield-magic"), turnId: z.string().min(1), use: BattlefieldMagicSchema }),
  z.object({ kind: z.literal("form-spell"), turnId: z.string().min(1), use: FormSpellInputSchema }),
  z.object({ kind: z.literal("wish-duplicate"), turnId: z.string().min(1), spell: SpellKeySchema,
    targetId: combatTargetId.optional(), targetIds: z.array(combatTargetId).min(1).max(100).optional(), zoneId: lightZoneId.optional() }),
  z.object({ kind: z.literal("end-turn"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("cast-summon"), turnId: z.string().min(1), summoning: SummonCastSchema,
    zoneId: lightZoneId.optional(), sceneConfirmed: z.literal(true), slotLevel: z.number().int().min(1).max(9).optional() }),
  z.object({ kind: z.literal("order-summons"), turnId: z.string().min(1),
    memberIds: z.array(combatTargetId).min(1).max(100), order: SummonOrderSchema }),
  z.object({ kind: z.literal("dismiss-insect"), turnId: z.string().min(1), memberId: combatTargetId }),
  z.object({ kind: z.literal("spiritual-weapon"), turnId: z.string().min(1), moving: z.boolean(),
    zoneId: lightZoneId.optional(), targetId: combatTargetId.optional(), slotLevel: z.number().int().min(2).max(9).optional() }),
  SustainedSpellInputSchema.extend({ kind: z.literal("sustained-spell"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("revivify"), turnId: z.string().min(1), targetId: combatTargetId, revival: RevivalDetailsSchema,
    slotLevel: z.number().int().min(3).max(9).optional() }),
   z.object({ kind: z.literal("freedom-escape"), turnId: z.string().min(1) }),
   z.object({ kind: z.literal("exit-swallowed"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("haste-action"), turnId: z.string().min(1), action: z.enum(["dash", "disengage", "hide", "drink-potion"]),
    supremeSneak: z.literal(true).optional() }),
  z.object({ kind: z.literal("move-moonbeam"), turnId: z.string().min(1), zoneId: z.string().min(1).max(80) }),
  z.object({ kind: z.literal("escape-web"), turnId: z.string().min(1), useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("escape-black-tentacles"), turnId: z.string().min(1), ability: z.enum(["str", "dex"]), useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("escape-dance"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("escape-maze"), turnId: z.string().min(1), useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("dismiss-mirror-image"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("dismiss-fire-shield"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("retarget-hunters-mark"), turnId: z.string().min(1), targetId: combatTargetId }),
  z.object({ kind: z.literal("dispel-area"), turnId: z.string().min(1), zoneId: lightZoneId,
     areaSpell: SpellAreaSchema.shape.spell, sourceId: combatTargetId, slotLevel: z.number().int().min(3).max(9).optional(),
     disintegrate: z.literal(true).optional() }),
  z.object({ kind: z.literal("allocate-healing"), turnId: z.string().min(1),
    source: z.enum(["preserve_life", "mass_heal"]), allocations: HealingAllocationsSchema }),
  z.object({ kind: z.literal("dismiss-light"), turnId: z.string().min(1), spell: z.enum(["light", "produce_flame"]) }),
  z.object({ kind: z.literal("move-dancing-lights"), turnId: z.string().min(1), zoneIds: DancingLightsZonesSchema }),
  z.object({ kind: z.literal("dismiss-minor-illusion"), turnId: z.string().min(1) }),
  z.object({
    kind: z.literal("inspect-minor-illusion"), turnId: z.string().min(1), illusionId: z.string().min(1).max(200),
    method: z.enum(["investigate", "touch"]), useGuidance: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("death-save"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("stabilize"), turnId: z.string().min(1), targetId: combatTargetId, useKit: z.boolean().optional(), fastHands: z.literal(true).optional(),
    useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("detach-stirge"), turnId: z.string().min(1), targetId: combatTargetId }),
  z.object({ kind: z.literal("wake-venom"), turnId: z.string().min(1), targetId: combatTargetId }),
  z.object({
    kind: z.literal("move"),
    turnId: z.string().min(1),
    zoneId: z.string().min(1).max(80),
    expectedMovementSpent: z.number().int().nonnegative(),
  }),
  z.object({ kind: z.literal("dash"), turnId: z.string().min(1), bonus: z.boolean().optional() }),
  z.object({ kind: z.literal("disengage"), turnId: z.string().min(1), bonus: z.boolean().optional() }),
  z.object({ kind: z.literal("hide"), turnId: z.string().min(1), bonus: z.boolean().optional(), useGuidance: z.boolean().optional(),
    supremeSneak: z.literal(true).optional() }),
  z.object({ kind: z.literal("dodge"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("patient-defense"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("breath-weapon"), turnId: z.string().min(1),
    aim: z.object({ zoneId: z.string().min(1) }).or(z.object({ targetId: combatTargetId })) }),
  z.object({ kind: z.literal("empty-body"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("stillness-of-mind"), turnId: z.string().min(1), effect: z.string().min(1).max(500) }),
  z.object({ kind: z.literal("turn-undead"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("turn-unholy"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("sacred-weapon"), turnId: z.string().min(1), offhand: z.boolean() }),
  z.object({ kind: z.literal("divine-sense"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("holy-nimbus"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("end-sacred-weapon"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("flexible-casting"), turnId: z.string().min(1), conversion: FlexibleCastingSchema }),
    z.object({ kind: z.literal("wild-shape"), turnId: z.string().min(1), form: WildShapeFormSchema }),
    z.object({ kind: z.literal("ink-cloud"), turnId: z.string().min(1), dash: z.boolean().optional() }),
    z.object({ kind: z.literal("beast-multiattack"), turnId: z.string().min(1) }),
   z.object({ kind: z.literal("conjure-pact-weapon"), turnId: z.string().min(1), weapon: WeaponKeySchema }),
    z.object({ kind: z.literal("dismiss-pact-weapon"), turnId: z.string().min(1) }),
    z.object({ kind: z.literal("retrieve-pact-weapon"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("revert-wild-shape"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("step-of-the-wind"), turnId: z.string().min(1), movement: z.enum(["dash", "disengage"]) }),
  z.object({ kind: z.literal("search"), turnId: z.string().min(1), useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("stand"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("ride-steed"), turnId: z.string().min(1),
     action: z.enum(["mount", "dismount", "dash", "disengage", "dodge", "share-spell", "land-on-feet"]) }),
  z.object({ kind: z.literal("help"), turnId: z.string().min(1), targetId: combatTargetId }),
  PendingCheckHelpSchema.extend({ kind: z.literal("help-check"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("pass-supply"), turnId: z.string().min(1), targetId: combatTargetId,
    item: z.string().min(1).max(200), revision: CharacterSuppliesSchema.shape.revision }),
  z.object({ kind: z.literal("carry-ally"), turnId: z.string().min(1), targetId: combatTargetId,
    zoneId: z.string().min(1).max(80), expectedMovementSpent: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("free-net"), turnId: z.string().min(1), targetId: combatTargetId, method: z.enum(["strength", "cut"]) }),
  z.object({ kind: z.literal("encounter-task"), turnId: z.string().min(1), taskId: z.string().min(1).max(80),
    fastHands: z.literal(true).optional() }),
  z.object({ kind: z.literal("shove"), turnId: z.string().min(1), targetId: combatTargetId, zoneId: z.string().min(1).max(80).optional(),
    useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("grapple"), turnId: z.string().min(1), targetId: combatTargetId, useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("pin"), turnId: z.string().min(1), targetId: combatTargetId, useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("release-grapple"), turnId: z.string().min(1), targetId: combatTargetId }),
  GripSchema.extend({ turnId: z.string().min(1) }),
  z.object({ kind: z.literal("change-weapon"), turnId: z.string().min(1), revision: CharacterSuppliesSchema.shape.revision,
    hand: z.enum(["weapon", "offhand"]), item: WeaponKeySchema.nullable(), spendAction: z.boolean(), fastHands: z.literal(true).optional() }),
  z.object({ kind: z.literal("escape-entangle"), turnId: z.string().min(1), useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("escape-grapple"), turnId: z.string().min(1), skill: z.enum(["athletics", "acrobatics"]),
    useGuidance: z.boolean().optional() }),
  z.object({ kind: z.literal("second-wind"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("wholeness-of-body"), turnId: z.string().min(1) }),
  CleansingTouchChoiceSchema.extend({ turnId: z.string().min(1) }),
  z.object({ kind: z.literal("lay-on-hands-cure"), turnId: z.string().min(1), targetId: combatTargetId,
    cures: z.array(z.string().min(1).max(100)).min(1).max(20) }),
  z.object({ kind: z.literal("action-surge"), turnId: z.string().min(1) }),
  z.object({
    kind: z.literal("lay-on-hands"),
    turnId: z.string().min(1),
    targetId: combatTargetId,
    points: z.number().int().min(1).max(100),
  }),
  z.object({ kind: z.literal("rage"), turnId: z.string().min(1), relentless: z.boolean().optional(), frenzy: z.boolean().optional() }),
  z.object({ kind: z.literal("end-rage"), turnId: z.string().min(1) }),
  z.object({ kind: z.literal("drink-potion"), turnId: z.string().min(1), tier: HealingPotionTierSchema.optional(),
    targetId: combatTargetId.optional() }),
  z.object({
    kind: z.literal("retreat"),
    turnId: z.string().min(1),
    expectedMovementSpent: z.number().int().nonnegative(),
  }),
]);
export type CombatActionInput = z.infer<typeof CombatActionSchema>;

export const RecoveryInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("death-save"),
    successes: z.number().int().min(0).max(2),
    failures: z.number().int().min(0).max(2),
  }),
  z.object({ kind: z.literal("wait-for-recovery") }),
]);
export type RecoveryInput = z.infer<typeof RecoveryInputSchema>;

/* ------------------------------------------------------------------ */
/* Campaign & chat                                                     */
/* ------------------------------------------------------------------ */

export interface Campaign {
  id: string;
  name: string;
  setting: string;
  tone: string;
  premise: string;
  summary: string;
  /** Short code players type to join from their own devices. */
  joinCode: string;
  createdAt: string;
  updatedAt: string;
}

export type ChatRole = "user" | "assistant";

export interface ToolEvent {
  name: string;
  input: unknown;
  result: unknown;
}

const messageSpellText = z.string().trim().min(1).max(500);
export const CastMessageSpellSchema = z.object({
  targetId: z.string().min(1).max(200),
  content: messageSpellText,
  turnId: z.string().min(1).optional(),
});
export type CastMessageSpellInput = z.infer<typeof CastMessageSpellSchema>;
export const ReplyToMessageSpellSchema = z.object({ content: messageSpellText });
const messageReplyState = { replied: z.literal(true).optional() };
export const MessageSpellWindowSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("exploration"), expiresAt: z.number().int().nonnegative(), ...messageReplyState }),
  z.object({ kind: z.literal("combat"), round: z.number().int().positive(), marker: z.string().min(1), ...messageReplyState }),
]);
export type MessageSpellWindow = z.infer<typeof MessageSpellWindowSchema>;

export function messageSpellWindow(message: ChatMessage): MessageSpellWindow | undefined {
  const event = message.toolEvents.find(({ name }) => name === "message_spell");
  return MessageSpellWindowSchema.safeParse(event?.result).data;
}

const ShortRestWindowSchema = z.object({
  id: z.string().min(1).max(200),
  leaderId: z.string().min(1).max(200),
  remainingIds: z.array(z.string().min(1).max(200)),
  progressRevision: z.number().int().nonnegative(),
  song: z.literal(true).optional(),
});
export type ShortRestWindow = z.infer<typeof ShortRestWindowSchema>;

/** Only consecutive public rest entries can share one hour. */
export function shortRestWindow(message?: ChatMessage): ShortRestWindow | undefined {
  if (message?.role !== "assistant" || message.privateTo || message.toolEvents.length !== 1) return;
  const event = message.toolEvents[0];
  if (event.name !== "short-rest" || !event.result || typeof event.result !== "object" || !("rest" in event.result)) return;
  return ShortRestWindowSchema.safeParse(event.result.rest).data;
}

export * from "./narration";

export const CombatLogTurnSchema = z.object({
  id: z.string().min(1),
  actor: z.string().min(1),
  round: z.number().int().positive(),
  announcement: z.literal(true).optional(),
  enemyNames: z.array(z.string()).optional(),
});
export type CombatLogTurn = z.infer<typeof CombatLogTurnSchema>;

export interface ChatMessage {
  id: string;
  campaignId: string;
  role: ChatRole;
  /** Set for messages typed by a real person (player or host). */
  authorId: string | null;
  authorName: string | null;
  content: string;
  /** Restricted to these seats and the host. An empty list is host-only. */
  privateTo?: string[];
  /** Character who made the roll recorded in this mechanical result. */
  playerRollBy?: string;
  /** Only newly narrated split scenes explicitly shared on the host display. */
  sharedScene?: boolean;
  /** Spoken story excerpts in playback order. Empty for table announcements and rules logs. */
  narration?: string[];
  /** Presentation only: names literally present in this delivered narration. */
  storyNames?: CampaignPlayView["progress"]["storyNames"];
  combatTurn?: CombatLogTurn;
  hasSceneImage?: true;
  toolEvents: ToolEvent[];
  createdAt: string;
}

export const STORY_PAGE_SIZE = 80;

export interface StoryPage {
  messages: ChatMessage[];
  olderCursor: string | null;
}

export interface PartyLootEntry {
  messageId: string;
  createdAt: string;
  silverValue: number;
  recipient: string | null;
  revision: number;
}

/* ------------------------------------------------------------------ */
/* Turn ownership & table state                                        */
/* ------------------------------------------------------------------ */

export type TurnMode = "exploration" | "combat" | "resolving";

export interface TurnInfo {
  narrationMessageId?: string;
  mode: TurnMode;
  /** Player allowed to act, or null when anyone may act. */
  activePlayerId: string | null;
  activeCombatantId: string | null;
}

export interface LobbyReadiness {
  readyPlayerIds: string[];
  countdown: { endsAt: number; serverTime: number } | null;
}

export interface TableState {
  /** The player whose token produced this snapshot. */
  me: Player;
  campaign: Campaign;
  players: Player[];
  characters: Character[];
  combat: CombatState | null;
  messages: ChatMessage[];
  turn: TurnInfo;
  onlinePlayerIds: string[];
  lobby: LobbyReadiness;
  play: CampaignPlayView;
  /** Present when the host can generate scene illustrations. */
  sceneImagesEnabled?: true;
  /** Present when the host can ask the AI for a combat ruling draft. */
  combatRulingSuggestionsEnabled?: true;
  /** Present only in the host's own snapshot. */
  plan?: CampaignPlan;
}

/* ------------------------------------------------------------------ */
/* Scenario generation                                                 */
/* ------------------------------------------------------------------ */

export const ScenarioSchema = z.object({
  title: z.string().describe("Evocative campaign title"),
  premise: z.string().describe("Two or three spoiler-free sentences introducing the situation as it appears at the start"),
  setting: z.string().describe("Where and when the story takes place"),
  tone: z.string().describe("The emotional register, e.g. grim, heroic, whimsical"),
  worldIntroduction: z.string().trim().min(1).max(1000)
    .describe("Spoiler-free read-aloud prose that zooms from the world and continent through the country or territory to the starting region"),
  openingScene: z
    .string().trim().min(1)
    .describe("Second-person read-aloud narration establishing the party's immediate surroundings and shared situation before character introductions"),
  openingHook: z.string().trim().min(1)
    .describe("A short read-aloud beat after character introductions inviting the party to engage with the starting area; by default at most one subtle hint"),
  openingDecision: OpeningDecisionSchema.optional()
    .describe("One question and two to four suggested actions tied to the immediate opening scene"),
  quest: z.string().trim().min(1).max(300).describe("The public starting journal objective, based on what players know from the opening"),
  hooks: z.array(z.string()).describe("Three plot hooks or rumours"),
  npcs: z
    .array(
      z.object({
        name: z.string(),
        role: z.string(),
        description: z.string(),
      }),
    )
    .describe("Two or three starting NPCs"),
  blueprint: GeneratedBlueprintSchema,
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/* ------------------------------------------------------------------ */
/* API inputs                                                          */
/* ------------------------------------------------------------------ */

export const MAX_SCENARIO_PROMPT_LENGTH = 2_000;

// Only spoiler-free catalog data belongs in the client bundle.
export const CHRISTMAS_ADVENTURES=CHRISTMAS_STORIES.map(({id,name,opening})=>({
  id:`ready-${id}` as const,storyId:id,title:name,description:opening,guided:true,
  hours:1,supportedHours:ONE_OFF_HOURS,levels:[2,3,4,5],minPlayers:2,maxPlayers:8,language:"children",
} as const));
export const PREPARED_ADVENTURES = [{
  id:"remembered-glass", title:"The Glass That Remembered Stone",hours:1,
  levels:[2,3,4],minPlayers:2,maxPlayers:4,language:"adult",
  description:"A market morning in a river town of glassmakers. A mystery, a hands-on puzzle and a fight over the town’s future.",
},{
  id:"christmas-star",title:"The Christmas Star That Sneezed",hours:1,guided:true,
  levels:[2,3,4,5],minPlayers:2,maxPlayers:8,language:"children",
  description:"The lights of Sugarpine have vanished up a star’s nose! Follow a trail of feathers, solve a musical mystery and face the wind-up guards before the last sleigh arrives.",
},...CHRISTMAS_ADVENTURES] as const;

export const NewCampaignSchema = z.object({
  preparedAdventure:z.enum(PREPARED_ADVENTURES.map(a=>a.id)).optional(),
  alternatePuzzles:z.literal(true).optional(),
  flavor:z.string().trim().min(1).max(240).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  setting: z.string().trim().min(1).max(80).optional(),
  tone: z.string().trim().min(1).max(80).optional(),
  premise: z.string().trim().max(500).optional(),
  scenarioPrompt: z.string().trim().min(1).max(MAX_SCENARIO_PROMPT_LENGTH).optional(),
  dmName: z.string().trim().min(1).max(40).optional(),
  length: CampaignLengthSchema.default("one-off"),
  oneOffHours: OneOffHoursSchema.optional(),
  storyLanguage: StoryLanguageSchema.default(DEFAULT_STORY_LANGUAGE),
  playerExperience: PlayerExperienceSchema.default(DEFAULT_PLAYER_EXPERIENCE),
  decisionLeaderLimit: DecisionLeaderLimitSchema.default(DEFAULT_DECISION_LEADER_LIMIT),
  partyRange: PartyRangeSchema.default(DEFAULT_PARTY_RANGE),
  levelRange: CampaignLevelRangeSchema.default(DEFAULT_CAMPAIGN_LEVEL_RANGE),
}).superRefine(({ scenarioPrompt, setting, tone, premise, length, levelRange, oneOffHours, preparedAdventure, alternatePuzzles, flavor, partyRange, storyLanguage }, ctx) => {
  if(alternatePuzzles && !CHRISTMAS_ADVENTURES.some(a=>a.id===preparedAdventure))
    ctx.addIssue({code:"custom",path:["alternatePuzzles"],message:"Choose a Christmas adventure with alternate puzzles."});
  if (preparedAdventure) {
    const entry=PREPARED_ADVENTURES.find(a=>a.id===preparedAdventure)!;
    const supportsHours="supportedHours" in entry ? oneOffHours && entry.supportedHours.includes(oneOffHours) : oneOffHours===entry.hours;
    if (length!=="one-off" || !supportsHours || levelRange.min!==levelRange.max ||
        !entry.levels.some(l=>l===levelRange.min) || partyRange.min<entry.minPlayers || partyRange.max>entry.maxPlayers ||
        storyLanguage!==entry.language || scenarioPrompt || setting || tone || premise)
      ctx.addIssue({code:"custom",path:["preparedAdventure"],message:"Use the prepared adventure’s duration, language, party sizes and levels. For minor changes use flavor."});
    return;
  }
  if (flavor) ctx.addIssue({code:"custom",path:["flavor"],message:"Choose a prepared adventure first."});
  if (length === "one-off" && levelRange.min !== levelRange.max) {
    ctx.addIssue({ code: "custom", path: ["levelRange"], message: "One-off campaigns require a single character level." });
  }
  if (length !== "one-off" && oneOffHours !== undefined) {
    ctx.addIssue({ code: "custom", path: ["oneOffHours"], message: "Only one-off campaigns have a target duration in hours." });
  }
  if (scenarioPrompt) return;
  if (!setting) ctx.addIssue({ code: "custom", path: ["setting"], message: "Enter a setting or a custom scenario prompt." });
  if (!tone) ctx.addIssue({ code: "custom", path: ["tone"], message: "Enter an atmosphere or a custom scenario prompt." });
});
export type NewCampaignInput = z.input<typeof NewCampaignSchema>;

export const JoinGameSchema = z.object({
  code: z.string().trim().min(3).max(12),
  name: z.string().trim().min(1).max(40),
  /** Optional recovery code that reclaims an existing seat on a new device. */
  seatCode: z.string().trim().min(4).max(16).optional(),
});
export type JoinGameInput = z.infer<typeof JoinGameSchema>;

export const UpdatePlayerSchema = z.object({
  name: z.string().trim().min(1).max(40),
});
export type UpdatePlayerInput = z.infer<typeof UpdatePlayerSchema>;

/** Host-only view of a seat, including its recovery code. */
export interface SeatInfo {
  playerId: string;
  name: string;
  role: PlayerRole;
  seatCode: string;
}

export const EncounterSurpriseSchema = z.object({
  heroIds: z.array(z.string().min(1).max(200)).max(64),
  monsterIndices: z.array(z.number().int().nonnegative().safe()).max(64),
});
export type EncounterSurprise = z.infer<typeof EncounterSurpriseSchema>;
export const AmbushSideSchema = z.enum(["heroes", "monsters"]);
export type AmbushSide = z.infer<typeof AmbushSideSchema>;

export interface StartCombatInput {
  approaches?: CombatApproaches;
  surprise?: EncounterSurprise;
  ambushBy?: AmbushSide;
  monsters: { kind: string; count: number; name?: string; ghostKey?: string }[];
  balance?: boolean;
  reason?: string;
  layout?: EncounterPreset;
  tasks?: EncounterTaskInput[];
}

// Immutable creation choices only. Never copy a live inventory or effects
// into the inputs used to rebuild a hero on restart.
export const CharacterStartSchema = z.object({
  className: ClassNameSchema,
  level: CharacterLevelSchema.optional(),
  abilities: AbilityScoresSchema.optional(),
  abilityMethod: z.enum(["standard", "rolled", "point-buy"]).optional(),
  startingLoadout: z.string().min(1).max(32).optional(),
  startingStyle: FightingStyleSchema.optional(),
  startingPath: z.enum([...MartialArchetypeSchema.options, "life", "evocation"]).optional(),
  startingDraconicBloodline: DragonAncestrySchema.optional(),
  startingMultiattack: HunterMultiattackSchema.optional(),
  startingHuntersPrey: HuntersPreySchema.optional(),
  startingDefensiveTactics: DefensiveTacticsSchema.optional(),
  startingSuperiorDefense: SuperiorDefenseSchema.optional(),
  lineage: LineageSchema.optional(),
  classSkills: z.array(SkillSchema).optional(),
}).refine(({ startingLoadout, className }) => startingLoadout === undefined ||
  STARTING_LOADOUTS[className].some(option => option.id === startingLoadout),
  { path: ["startingLoadout"], message: "Choose starting equipment for this class." });
export type CharacterStart = z.output<typeof CharacterStartSchema>;
export const NewCharacterSchema = CharacterStartSchema.safeExtend({
  name: z.string().trim().min(1).max(60),
  gender: CharacterGenderSchema.optional(),
  ancestry: z.string().trim().min(1).max(60),
  backstory: z.string().trim().max(2000).optional(),
  profile: CharacterProfileSchema.optional(),
});
export type NewCharacterInput = z.input<typeof NewCharacterSchema>;

export const UpdateCharacterSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  gender: CharacterGenderSchema.optional(),
  ancestry: z.string().trim().min(1).max(60).optional(),
  backstory: z.string().trim().max(2000).optional(),
  notes: z.string().trim().max(2000).optional(),
  profile: CharacterProfileSchema.optional(),
});
export type UpdateCharacterInput = z.input<typeof UpdateCharacterSchema>;

export const AwardXpSchema = z.object({
  amount: z.number().int().min(1).max(100_000),
  reason: z.string().trim().max(200).optional(),
});
export type AwardXpInput = z.infer<typeof AwardXpSchema>;

export const AbilityIncreaseChoiceSchema = z.object({
  ability: AbilitySchema,
  amount: z.number().int().min(1).max(2),
});
export const AbilityIncreaseSchema = z.object({
  increases: z.array(AbilityIncreaseChoiceSchema).min(1).max(2),
});
export type AbilityIncreaseInput = z.infer<typeof AbilityIncreaseSchema>;

export const TakeFeatSchema = z.object({
  feat: FeatKeySchema,
  /** Required (and only used) for feats that grant new skill proficiencies. */
  skills: z.array(SkillSchema).max(3).optional(),
});
export type TakeFeatInput = z.infer<typeof TakeFeatSchema>;

export const ChooseExpertiseSchema = z.object({
  skills: z.array(SkillSchema).max(4),
  thievesTools: z.literal(true).optional(),
}).refine(({ skills, thievesTools }) => skills.length > 0 || thievesTools);
export type ChooseExpertiseInput = z.infer<typeof ChooseExpertiseSchema>;

export const PrepareSpellsSchema = z.object({
  additions: z.array(SpellKeySchema).max(44).optional(),
  spells: z.array(SpellKeySchema).max(30),
  cantrips: z.array(SpellKeySchema).min(1).max(6).optional(),
});
export type PrepareSpellsInput = z.infer<typeof PrepareSpellsSchema>;

/** Returned after experience is awarded to one character. */
export interface AwardXpResponse {
  character: Character;
  levelsGained: number;
}

export const SendMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  turnId: z.string().min(1).optional(),
});
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

/** Returned when a host creates or a player joins/reclaims a campaign. */
export interface SessionResponse {
  token: string;
  /** Short recovery code for reclaiming this seat on another device. */
  seatCode: string;
  state: TableState;
}

export const CAMPAIGN_CREATION_STREAM = "application/x-ndjson";

export type CampaignCreationStage = "story" | "editing" | "discoveries" | "reading" | "drafting" | "retrying" | "checking" | "endings" | "rehearsing" | "saving";

export type CampaignCreationEvent =
  | { type: "progress"; stage: CampaignCreationStage }
  | { type: "complete"; session: SessionResponse }
  | { type: "error"; message: string };

export interface ChatGptModelSettings {
  clientId: string;
  models: { slug: string; name: string }[];
  recommendedModel: string | null;
  savedModel: string | null;
  effectiveModel: string | null;
  environmentOverride: boolean;
}

/* ------------------------------------------------------------------ */
/* Streaming events (server -> clients over SSE)                       */
/* ------------------------------------------------------------------ */

export type DmEvent =
  | { type: "text"; value: string; publicTable?: boolean }
  | { type: "tool-call"; name: string; input: unknown }
  | { type: "tool-result"; name: string; result: unknown }
  | {
      type: "state";
      characters: Character[];
      combat: CombatState | null;
    }
  | { type: "error"; message: string }
  | { type: "done"; messageId: string };

/** Everything a connected client can receive on the campaign event stream. */
export type TableEvent =
  | { type: "snapshot"; state: TableState }
  | { type: "message"; message: ChatMessage; updated?: boolean }
  | { type: "party-loot" }
  | { type: "player-roll"; messageId: string; characterName: string; toolEvents: ToolEvent[] }
  | { type: "narration-draft"; messageId: string; part: number; text: string; storyNames?: ChatMessage["storyNames"] }
  | { type: "narration-clip"; clip: NarrationClip; elapsedMs?: number }
  | { type: "scene-image"; messageId: string; draft?: true }
  | { type: "scene-images-expired"; messageIds: string[] }
  | { type: "turn"; turn: TurnInfo }
  | { type: "presence"; onlinePlayerIds: string[] }
  | { type: "lobby-readiness"; lobby: LobbyReadiness }
  | { type: "campaign-play"; play: CampaignPlayView }
  | { type: "players"; players: Player[] }
  | DmEvent;
export * from "./summoning";
