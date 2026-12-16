import {
  characterSupplies, gearKeyForReference, gearQuantity, setGearQuantity, HEALERS_KIT, MARKET_DATA,
  MAX_ITEM_QUANTITY, TRACKED_ITEMS, type Character, type CharacterSupplies, type GearKey, type UseSuppliesInput,
} from "@dnd/shared";
import { gearName, type WeaponPreset } from "./character";

import { carriedLoad } from "./load";

export function formatMoney(copper: number) {
  const amounts = [Math.floor(copper / 100), Math.floor(copper % 100 / 10), copper % 10];
  return amounts.flatMap((amount, i) => amount ? [`${amount} ${["gp", "sp", "cp"][i]}`] : []).join(" ") || "0 cp";
}

export function changeCoins(hero: Character, delta: number) {
  const supplies = characterSupplies(hero);
  const copper = (supplies.copper ?? 0) + delta;
  if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(copper) || copper < 0) return undefined;
  return { ...hero, supplies: { ...supplies, copper, revision: supplies.revision + 1 } };
}

export function ammunitionStatus(hero: Character, weapon: WeaponPreset, grappling: boolean) {
  if (!weapon.ammunition) return undefined;
  const item = `equipment:${weapon.ammunition}`;
  const name = TRACKED_ITEMS.get(item)!.name;
  const equipment = hero.supplies?.equipment;
  const quantity = hero.supplies?.inventory?.find((entry) => entry.item === item)?.quantity ?? 0;
  const error = grappling || equipment?.shield || equipment?.offhand ? "Free your other hand to load this weapon."
    : !quantity ? `Out of ammunition: ${name}.` : undefined;
  return { item, quantity, name, error };
}

/** Called only at the initial attack roll, never while resolving a saved hit. */
export function spendAmmunition(hero: Character, weapon: WeaponPreset, grappling: boolean) {
  const ammo = ammunitionStatus(hero, weapon, grappling);
  if (!ammo) return { ok: true as const, character: undefined };
  if (ammo.error) return { ok: false as const, error: ammo.error };
  const supplies = characterSupplies(hero);
  const inventory = supplies.inventory!.flatMap((stack) => stack.item !== ammo.item ? [stack] :
    stack.quantity > 1 ? [{ ...stack, quantity: stack.quantity - 1 }] : []);
  const type = weapon.ammunition!;
  const fired = { ...supplies.fired, [type]: (supplies.fired?.[type] ?? 0) + 1 };
  return { ok: true as const, character: { ...hero, supplies: { ...supplies, inventory, fired, revision: supplies.revision + 1 } } };
}

export function recoverableAmmunition(supplies: CharacterSupplies) {
  return Object.entries(supplies.fired ?? {}).flatMap(([type, count]) => {
    const item = `equipment:${type}`;
    const quantity = Math.floor(count / 2);
    return quantity ? [{ item, quantity, name: TRACKED_ITEMS.get(item)!.name }] : [];
  });
}

interface Product {
  id: string;
  name: string;
  gear?: GearKey;
  price: number;
  weight: number;
  bundle: number;
  category: string;
}

const products: Product[] = Object.entries(MARKET_DATA).map(([id, data]) => {
  const gear = gearKeyForReference(id);
  return { id, ...data, gear, name: gear ? gearName(gear) : TRACKED_ITEMS.get(`equipment:${id}`)!.name };
});
const potionId = "potion-of-healing-common";
products.push({ id: potionId, name: "Potion of Healing", category: "Adventuring Gear", weight: 0.5, price: 5000, bundle: 1 });
export const MARKET = products.filter(({ price }) => price > 0).sort((a, b) => a.name.localeCompare(b.name, "en"));
const byId = new Map(products.map((product) => [product.id, product]));

export function stock(supplies: CharacterSupplies, product: Product) {
  const { equipment } = supplies;
  const { gear, id, bundle } = product;
  const stack = supplies.inventory?.find(({ item }) => item === `equipment:${id}`);
  const owned = gear ? gearQuantity(equipment, gear) : id === potionId ? supplies.healingPotions : stack?.quantity ?? 0;
  const reserved = gear && equipment
    ? [equipment.weapon, equipment.offhand, equipment.armor, equipment.shield].filter((item) => item === gear).length
    : Number(stack?.item === HEALERS_KIT && Boolean(stack.kitUsesSpent));
  return { owned, sellable: Math.floor((owned - reserved) / bundle) };
}

export function tradePrice(product: Product, operation: "buy" | "sell", quantity: number) {
  const value = product.price * quantity;
  return operation === "sell" && product.category !== "Trade goods" ? Math.floor(value / 2) : value;
}

export function trade(hero: Character, input: Extract<UseSuppliesInput, { kind: "trade" }>) {
  const fail = (error: string) => ({ ok: false as const, error });
  const supplies = characterSupplies(hero);
  if (input.revision !== supplies.revision) return fail("Supplies changed. Review the current trade.");
  const product = byId.get(input.item);
  if (!product?.price || !Number.isSafeInteger(input.quantity) || input.quantity < 1) return fail("Choose a valid trade.");
  const buying = input.operation === "buy";
  const { owned, sellable } = stock(supplies, product);
  const amount = input.quantity * product.bundle;
  const count = owned + (buying ? amount : -amount);
  if (!buying && input.quantity > sellable) return fail("Only unequipped, unused stock can be sold in complete lots.");
  if (count > (product.id === potionId ? 99 : MAX_ITEM_QUANTITY)) return fail("That purchase exceeds the item limit.");
  const price = tradePrice(product, input.operation, input.quantity);
  if (!price) return fail("Sell a larger lot worth at least one copper piece.");
  const target = changeCoins(hero, buying ? -price : price);
  if (!target) return fail(buying ? "Not enough coins." : "That sale exceeds the purse limit.");
  const next = target.supplies;
  if (product.gear) next.equipment = setGearQuantity(next.equipment, product.gear, count);
  else if (product.id === potionId) next.healingPotions = count;
  else {
    const item = `equipment:${product.id}`;
    const stack = next.inventory?.find((entry) => entry.item === item);
    next.inventory = (next.inventory ?? []).filter((entry) => entry.item !== item);
    if (count) next.inventory.push({ ...stack, item, quantity: count });
  }
  const load = carriedLoad(target);
  if (buying && load.weight > load.capacity) return fail(`That purchase would exceed your ${load.capacity} lb. carrying capacity.`);
  return { ok: true as const, target, roll: null,
    action: `${buying ? "buys" : "sells"} ${amount} × ${product.name} for ${formatMoney(price)}` };
}
