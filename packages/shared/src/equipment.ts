import { z } from "zod";

export const WeaponKeySchema = z.enum([
  "quarterstaff", "rapier", "club", "dagger", "mace", "scimitar", "shortsword", "longsword", "warhammer",
]);
export const ArmorKeySchema = z.enum(["studded_leather", "breastplate", "leather_armor", "hide_armor", "chain_shirt"]);
export const GearKeySchema = z.enum([...WeaponKeySchema.options, ...ArmorKeySchema.options, "shield"]);
export type GearKey = z.infer<typeof GearKeySchema>;

export const EquipmentSchema = z.object({
  items: z.array(GearKeySchema).max(GearKeySchema.options.length),
  weapon: WeaponKeySchema.nullable(),
  armor: ArmorKeySchema.nullable(),
  shield: z.literal("shield").nullable().optional(),
}).refine(({ items, weapon, armor, shield }) =>
  new Set(items).size === items.length && (weapon === null || items.includes(weapon)) &&
  (armor === null || items.includes(armor)) && (!shield || items.includes(shield)), "Equipped gear must belong to the hero.");
export type Equipment = z.infer<typeof EquipmentSchema>;
