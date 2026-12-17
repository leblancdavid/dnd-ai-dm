import { z } from "zod";
import { gearKeyForReference } from "./equipment";
import itemIndex from "./srd-item-index.generated.json" with { type: "json" };

export const COMMON_HEALING_POTION_ID = "potion-of-healing-common";
export const HEALERS_KIT = "equipment:healers-kit";
export const THIEVES_TOOLS = "equipment:thieves-tools";
export const HealingPotionTierSchema = z.enum(["greater", "superior", "supreme"]);
export const HEALING_POTIONS = {
  greater: { dice: 4, bonus: 4 },
  superior: { dice: 8, bonus: 8 },
  supreme: { dice: 10, bonus: 20 },
};
export function healingPotionKey(tier: z.infer<typeof HealingPotionTierSchema>) {
  return `magicItems:potion-of-healing-${tier}`;
}
export function usableInventoryItem(item: string) {
  return item === HEALERS_KIT || HealingPotionTierSchema.options.some((tier) => healingPotionKey(tier) === item);
}
export const MAX_ITEM_QUANTITY = 9999;

export const TRACKED_ITEM_GROUPS = (["equipment", "magicItems"] as const).map((category) => ({
  category,
  label: category === "equipment" ? "Equipment and trade goods" : "Magic items",
  items: itemIndex[category]
    .filter(([id]) => category === "equipment" ? !gearKeyForReference(id) : id !== COMMON_HEALING_POTION_ID)
    .map(([id, name]) => ({ key: `${category}:${id}`, id, name })),
}));

export const TRACKED_ITEMS = new Map(TRACKED_ITEM_GROUPS.flatMap(({ items }) => items.map((item) => [item.key, item] as const)));
const trackedItemKey = z.string().refine((key) => TRACKED_ITEMS.has(key), "Choose a tracked SRD item.");
export const ItemQuantitySchema = z.number().int().min(1).max(MAX_ITEM_QUANTITY);
export const TrackedItemStackSchema = z.object({
  item: trackedItemKey, quantity: ItemQuantitySchema,
  kitUsesSpent: z.number().int().min(1).max(9).optional(),
}).refine(({ item, kitUsesSpent }) => !kitUsesSpent || item === HEALERS_KIT);
export const ItemInventorySchema = z.array(TrackedItemStackSchema).max(TRACKED_ITEMS.size)
  .refine((items) => new Set(items.map(({ item }) => item)).size === items.length, "Item quantities must be combined by item.");
type Inventory = z.infer<typeof ItemInventorySchema>;

export function remainingKitUses(inventory?: Inventory) {
  const kit = inventory?.find(({ item }) => item === HEALERS_KIT);
  return kit ? kit.quantity * 10 - (kit.kitUsesSpent ?? 0) : 0;
}

export function ownedHealingPotions(inventory?: Inventory) {
  return HealingPotionTierSchema.options.flatMap((tier) => {
    const key = healingPotionKey(tier);
    const stack = inventory?.find(({ item }) => item === key);
    return stack ? [{ tier, name: TRACKED_ITEMS.get(key)!.name, quantity: stack.quantity, ...HEALING_POTIONS[tier] }] : [];
  });
}
