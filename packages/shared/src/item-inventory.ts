import { z } from "zod";
import { gearKeyForReference } from "./equipment";
import itemIndex from "./srd-item-index.generated.json" with { type: "json" };

export const COMMON_HEALING_POTION_ID = "potion-of-healing-common";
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
export const TrackedItemStackSchema = z.object({ item: trackedItemKey, quantity: ItemQuantitySchema });
export const ItemInventorySchema = z.array(TrackedItemStackSchema).max(TRACKED_ITEMS.size)
  .refine((items) => new Set(items.map(({ item }) => item)).size === items.length, "Item quantities must be combined by item.");
