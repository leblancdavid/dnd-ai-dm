import { z } from "zod";

export const WeaponKeySchema = z.enum(["quarterstaff", "rapier"]);
export const ArmorKeySchema = z.enum(["studded_leather", "breastplate"]);
export const GearKeySchema = z.enum([...WeaponKeySchema.options, ...ArmorKeySchema.options]);
export type GearKey = z.infer<typeof GearKeySchema>;

export const EquipmentSchema = z.object({
  items: z.array(GearKeySchema).max(GearKeySchema.options.length),
  weapon: WeaponKeySchema.nullable(),
  armor: ArmorKeySchema.nullable(),
}).refine(({ items, weapon, armor }) =>
  new Set(items).size === items.length && (weapon === null || items.includes(weapon)) &&
  (armor === null || items.includes(armor)), "Equipped gear must belong to the hero.");
export type Equipment = z.infer<typeof EquipmentSchema>;
