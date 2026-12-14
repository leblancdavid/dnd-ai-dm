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
}
