import { storyNamePattern, type TableState } from "@dnd/shared";

type HighlightKind = "hero" | "npc" | "enemy" | "object";
type StorySpan = { text: string; index: number; kind?: HighlightKind };
export type StoryHighlighter = (text: string) => StorySpan[];
export type StoryHighlights = (enemyNames?: string[]) => StoryHighlighter | undefined;

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function createStoryHighlights(
  characters: TableState["characters"],
  combat: TableState["combat"],
  storyNames: TableState["play"]["progress"]["storyNames"],
): StoryHighlights {
  const names = new Map<string, HighlightKind>();
  const firstNames = characters.map(({ name }) => nameKey(name).split(" ", 1)[0]);
  for (const [index, { name }] of characters.entries()) {
    names.set(nameKey(name), "hero");
    const first = firstNames[index];
    if (firstNames.indexOf(first) === firstNames.lastIndexOf(first)) names.set(first, "hero");
  }
  for (const { name, kind } of storyNames ?? []) {
    const key = nameKey(name);
    if (!names.has(key)) names.set(key, kind);
  }
  names.delete("");

  const liveEnemies = combat?.combatants.filter(({ kind, monsterKind, meleeReaches }) =>
    kind === "monster" && monsterKind !== "bystander" && meleeReaches?.length !== 0).map(({ name }) => name) ?? [];
  const byEncounter = new Map<string, StoryHighlighter | undefined>();
  return (enemyNames = liveEnemies) => {
    const key = JSON.stringify(enemyNames);
    if (!byEncounter.has(key)) {
      const encounterNames = new Map(names);
      for (const name of enemyNames.map(nameKey)) {
        if (name && encounterNames.get(name) !== "hero") encounterNames.set(name, "enemy");
      }
      byEncounter.set(key, compileHighlights(encounterNames));
    }
    return byEncounter.get(key);
  };
}

function compileHighlights(names: Map<string, HighlightKind>): StoryHighlighter | undefined {
  if (!names.size) return undefined;

  const pattern = storyNamePattern([...names.keys()]);
  return (text) => {
    const spans: StorySpan[] = [];
    let start = 0;
    for (const { 0: name, index } of text.matchAll(pattern)) {
      const kind = names.get(nameKey(name));
      if (!kind) continue;
      if (start < index) spans.push({ text: text.slice(start, index), index: start });
      spans.push({ text: name, index, kind });
      start = index + name.length;
    }
    if (start < text.length) spans.push({ text: text.slice(start), index: start });
    return spans;
  };
}
