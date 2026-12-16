import { characterSupplies, gearKeyForReference, gearQuantity, MARKET_DATA, type Ability, type Character } from "@dnd/shared";

export const COIN_VALUES = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
const weights = new Map(Object.entries(MARKET_DATA));
const gearWeights = new Map([...weights].flatMap(([id, { weight }]) => {
  const gear = gearKeyForReference(id);
  return gear ? [[gear, weight] as const] : [];
}));

type Carrier = Pick<Character, "supplies" | "abilities">;

export function carriedLoad(hero: Carrier) {
  const { equipment, inventory, healingPotions, copper = 0 } = characterSupplies(hero);
  // The purse makes change automatically, using the fewest coins. Fifty coins weigh one pound.
  let remaining = copper;
  let weight = healingPotions * 0.5;
  for (const value of Object.values(COIN_VALUES)) {
    weight += Math.floor(remaining / value) / 50;
    remaining %= value;
  }
  for (const gear of equipment?.items ?? []) weight += gearQuantity(equipment, gear) * (gearWeights.get(gear) ?? 0);
  for (const { item, quantity } of inventory ?? []) {
    const [category, id] = item.split(":");
    const product = category === "equipment" ? weights.get(id) : undefined;
    if (product) weight += product.weight * quantity / product.bundle;
    else if (item.startsWith("magicItems:potion-")) weight += quantity * 0.5;
  }
  return { weight: Math.round(weight * 1000) / 1000, capacity: 15 * hero.abilities.str };
}

export function encumbrancePenalty(hero: Carrier) {
  if (!hero.supplies?.variantEncumbrance) return 0;
  const { weight } = carriedLoad(hero);
  return weight > 10 * hero.abilities.str ? 20 : weight > 5 * hero.abilities.str ? 10 : 0;
}

export function loadDisadvantage(heavy: boolean | undefined, ability: Ability) {
  return Boolean(heavy && (ability === "str" || ability === "dex" || ability === "con"));
}
