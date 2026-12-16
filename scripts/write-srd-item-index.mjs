import { writeFile } from "node:fs/promises";

export async function writeSrdItemIndex(equipment, magicItems) {
  const items = {
    equipment: equipment.filter(({ subtitle }) => subtitle !== "Weapon property"),
    magicItems: magicItems.filter(({ facets }) => !facets.rarity.includes("Varies")),
  };
  const groups = Object.entries(items).map(([category, entries]) => {
    const rows = [...entries].sort((first, second) => first.name.localeCompare(second.name, "en"))
      .map(({ id, name }) => `    ${JSON.stringify([id, name])}`);
    return `  "${category}": [\n${rows.join(",\n")}\n  ]`;
  });
  await writeFile(new URL("../packages/shared/src/srd-item-index.generated.json", import.meta.url),
    `{\n${groups.join(",\n")}\n}\n`);

  const denominations = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
  const weights = new Map(equipment.map(({ name, facts }) => [name,
    Number(facts.find((fact) => fact.startsWith("Weight:"))?.split(" ")[1] ?? 0)]));
  const market = items.equipment.map(({ id, facts, subtitle, facets }) => {
    const [, amount, unit] = facts[0].match(/^Cost: ([\d.]+) ([csegp]p)/);
    const price = Math.round(Number(amount) * denominations[unit]);
    const bundle = subtitle === "Ammunition" ? (id === "blowgun-needle" ? 50 : 20) : 1;
    const contents = facts.find((fact) => fact.startsWith("Contents: "));
    const weight = contents ? contents.slice(10).split(/, (?=\d+ × )/).reduce((sum, entry) => {
      const [count, name] = entry.split(" × ");
      if (!weights.has(name)) throw new Error(`Unknown pack component: ${name}`);
      return sum + Number(count) * weights.get(name);
    }, 0) : facts[0].endsWith("per 1 lb.") ? 1 : Number(facts.find((fact) => fact.startsWith("Weight:"))?.split(" ")[1] ?? 0);
    if (!Number.isSafeInteger(price) || !Number.isFinite(weight)) throw new Error(`Invalid market data: ${id}`);
    return `  ${JSON.stringify(id)}: ${JSON.stringify({ price, weight, bundle, category: facets.type[0] })}`;
  });
  await writeFile(new URL("../packages/shared/src/srd-market.generated.json", import.meta.url),
    `{\n${market.join(",\n")}\n}\n`);
}
