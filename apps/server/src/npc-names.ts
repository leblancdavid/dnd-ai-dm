import { randomInt } from "node:crypto";
import { characterNamePools } from "@dnd/shared";

/** A fresh shortlist for the prompt, excluding names already in the fiction. */
export function npcNameCandidates(countPerAncestry: number, establishedText: readonly string[]): string {
  const used = new Set<string>();
  for (const text of establishedText) {
    for (const [word] of text.matchAll(/\p{L}+/gu)) {
      used.add(word.toLowerCase());
    }
  }

  const groups: string[] = [];
  for (const [ancestry, { first, last }] of Object.entries(characterNamePools)) {
    const firstNames = [...first.male, ...first.female, ...(first.neutral ?? [])];
    const names: string[] = [];
    for (let index = 0; index < countPerAncestry; index++) {
      const availableFirst = firstNames.filter((name) => !used.has(name.toLowerCase()));
      if (!availableFirst.length) break;
      const given = availableFirst[randomInt(availableFirst.length)];
      const availableLast = last.filter((name) => name !== given && !used.has(name.toLowerCase()));
      if (!availableLast.length) break;
      const family = availableLast[randomInt(availableLast.length)];
      names.push(`${given} ${family}`);
      used.add(given.toLowerCase());
      used.add(family.toLowerCase());
    }
    if (names.length) groups.push(`${ancestry.replaceAll("_", " ")}: ${names.join(", ")}`);
  }
  return groups.join("\n");
}
