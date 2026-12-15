import { z } from "zod";

export const WeaponKeySchema = z.enum([
  "quarterstaff", "rapier", "club", "dagger", "mace", "scimitar", "shortsword", "longsword", "warhammer",
  "greatsword", "shortbow", "greatclub", "handaxe", "javelin", "light_hammer", "sickle", "spear", "dart",
  "sling", "battleaxe", "flail", "greataxe", "maul", "morningstar", "trident", "war_pick", "longbow",
]);
export const ArmorKeySchema = z.enum(["studded_leather", "breastplate", "leather_armor", "hide_armor", "chain_shirt",
  "ring_mail", "chain_mail", "splint", "plate", "padded_armor", "scale_mail", "half_plate_armor"]);
export const HEAVY_ARMOR_STRENGTH = { ring_mail: 0, chain_mail: 13, splint: 15, plate: 15 } as const;
export const GearKeySchema = z.enum([...WeaponKeySchema.options, ...ArmorKeySchema.options, "shield"]);
export type GearKey = z.infer<typeof GearKeySchema>;

const EQUIPMENT_REFERENCE_ALIASES: Record<string, GearKey> = {
  "plate-armor": "plate",
  "splint-armor": "splint",
  "studded-leather-armor": "studded_leather",
};

export function gearKeyForReference(id: string): GearKey | undefined {
  const result = GearKeySchema.safeParse(EQUIPMENT_REFERENCE_ALIASES[id] ?? id.replaceAll("-", "_"));
  return result.success ? result.data : undefined;
}

const versatileDice: Partial<Record<z.infer<typeof WeaponKeySchema>, string>> = {
  quarterstaff: "1d8", spear: "1d8", trident: "1d8",
  battleaxe: "1d10", longsword: "1d10", warhammer: "1d10",
};
export function versatileDamage(weapon: z.infer<typeof WeaponKeySchema> | null | undefined) {
  return weapon ? versatileDice[weapon] : undefined;
}

export const EquipmentSchema = z.object({
  items: z.array(GearKeySchema).max(GearKeySchema.options.length),
  weapon: WeaponKeySchema.nullable(),
  twoHandedGrip: z.literal(true).optional(),
  offhand: WeaponKeySchema.nullable().optional(),
  armor: ArmorKeySchema.nullable(),
  shield: z.literal("shield").nullable().optional(),
  startingKit: z.literal(true).optional(),
}).refine(({ items, weapon, offhand, armor, shield, startingKit, twoHandedGrip }) =>
  (!twoHandedGrip || (versatileDamage(weapon) && !shield && !offhand)) &&
  new Set(items).size === items.length && (weapon === null || items.includes(weapon)) &&
  (!startingKit || weapon !== null) &&
  (!offhand || (offhand !== weapon && items.includes(offhand) && !shield)) &&
  (armor === null || items.includes(armor)) && (!shield || items.includes(shield)), "Equipped gear must belong to the hero and use available hands.");
export type Equipment = z.infer<typeof EquipmentSchema>;
