import { z } from "zod";

export const WeaponKeySchema = z.enum([
  "quarterstaff", "rapier", "club", "dagger", "mace", "scimitar", "shortsword", "longsword", "warhammer",
  "greatsword", "shortbow", "greatclub", "handaxe", "javelin", "light_hammer", "sickle", "spear", "dart",
  "sling", "battleaxe", "flail", "greataxe", "maul", "morningstar", "trident", "war_pick", "longbow",
  "glaive", "halberd", "pike", "whip", "lance", "crossbow_hand", "crossbow_heavy", "crossbow_light", "blowgun", "net",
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

/** Prior campaigns recorded these as ordinary inventory stacks. Convert before validating the new catalog. */
export function upgradeEquipment(value: unknown) {
  if (!value || typeof value !== "object" || !("inventory" in value) || !Array.isArray(value.inventory)) return value;
  const legacy = value.inventory.filter((stack) => typeof stack?.item === "string" &&
    /^equipment:(glaive|halberd|pike|whip|lance|crossbow-(hand|heavy|light)|blowgun|net)$/.test(stack.item));
  if (!legacy.length) return value;
  const parsed = EquipmentSchema.optional().safeParse("equipment" in value ? value.equipment : undefined);
  if (!parsed.success) return value;
  let equipment = parsed.data;
  for (const stack of legacy) {
    const key = gearKeyForReference(stack.item.slice(10))!;
    if (!Number.isInteger(stack.quantity) || stack.quantity < 1 || gearQuantity(equipment, key)) return value;
    equipment = setGearQuantity(equipment, key, stack.quantity);
  }
  return { ...value, equipment, inventory: value.inventory.filter((stack) => !legacy.includes(stack)) };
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
  quantities: z.partialRecord(GearKeySchema, z.number().int().min(2).max(9999)).optional(),
  weapon: WeaponKeySchema.nullable(),
  twoHandedGrip: z.literal(true).optional(),
  offhand: WeaponKeySchema.nullable().optional(),
  armor: ArmorKeySchema.nullable(),
  shield: z.literal("shield").nullable().optional(),
  startingKit: z.literal(true).optional(),
}).refine(({ items, quantities, weapon, offhand, armor, shield, startingKit, twoHandedGrip }) =>
  Object.keys(quantities ?? {}).every((key) => items.includes(key as GearKey)) &&
  (!twoHandedGrip || (versatileDamage(weapon) && !shield && !offhand)) &&
  new Set(items).size === items.length && (weapon === null || items.includes(weapon)) &&
  (!startingKit || weapon !== null || !offhand) &&
  (!offhand || ((offhand !== weapon || quantities?.[offhand]) && items.includes(offhand) && !shield)) &&
  (armor === null || items.includes(armor)) && (!shield || items.includes(shield)), "Equipped gear must belong to the hero and use available hands.");
export type Equipment = z.infer<typeof EquipmentSchema>;

export function gearQuantity(equipment: Equipment | undefined, item: GearKey) {
  return equipment?.items.includes(item) ? equipment.quantities?.[item] ?? 1 : 0;
}

export function setGearQuantity(equipment: Equipment | undefined, item: GearKey, count: number): Equipment {
  const current = equipment ?? { items: [], weapon: null, armor: null };
  const quantities = { ...current.quantities };
  if (count > 1) quantities[item] = count;
  else delete quantities[item];
  const items = !count ? current.items.filter((key) => key !== item)
    : current.items.includes(item) ? current.items : [...current.items, item];
  return { ...current, items, quantities: Object.keys(quantities).length ? quantities : undefined };
}
