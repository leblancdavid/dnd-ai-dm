import { storyNamePattern, type TableState } from "@dnd/shared";

type HighlightKind = "hero" | "npc" | "enemy" | "object";
type StorySpan = { text: string; index: number; kind?: HighlightKind; playerName?:string };
export type StoryHighlighter = (text: string) => StorySpan[];
export type StoryHighlights = (enemyNames?: string[], narrated?: TableState["play"]["progress"]["storyNames"]) => StoryHighlighter | undefined;

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

export function createStoryHighlights(
  characters: TableState["characters"],
  combat: TableState["combat"],
  storyNames: TableState["play"]["progress"]["storyNames"],
  players?: TableState["players"],
): StoryHighlights {
  const names = new Map<string, HighlightKind>();
  const owners = new Map<string,string>();
  const playerNames = new Map(players?.filter(p=>p.role==="player").map(p=>[p.id,p.name]));
  const firstNames = characters.map(({ name }) => nameKey(name).split(" ", 1)[0]);
  for (const [index, { name,playerId }] of characters.entries()) {
    const full=nameKey(name);
    names.set(full, "hero");
    const first = firstNames[index];
    const unique=firstNames.indexOf(first) === firstNames.lastIndexOf(first);
    if (unique) names.set(first, "hero");
    const owner=playerId && playerNames.get(playerId);
    if (!owner || characters.some((c,i)=>i!==index && nameKey(c.name)===full)) continue;
    if (full!==nameKey(owner) && (full!==first || unique)) owners.set(full,owner);
    if (unique && first!==nameKey(owner)) owners.set(first,owner);
  }
  for (const { name, kind } of storyNames ?? []) {
    const key = nameKey(name);
    if (!names.has(key)) names.set(key, kind);
  }
  names.delete("");

  const liveEnemies = combat?.combatants.filter(({ kind, monsterKind, meleeReaches }) =>
    kind === "monster" && monsterKind !== "bystander" && meleeReaches?.length !== 0).map(({ name }) => name) ?? [];
  const byPassage = new Map<string, StoryHighlighter | undefined>();
  return (enemyNames = liveEnemies, narrated) => {
    const key = JSON.stringify([enemyNames, narrated]);
    if (!byPassage.has(key)) {
      const encounterNames = new Map(names);
      for (const { name, kind } of narrated ?? []) {
        const id = nameKey(name);
        if (!encounterNames.has(id)) encounterNames.set(id, kind);
      }
      for (const name of enemyNames.map(nameKey)) {
        if (name && encounterNames.get(name) !== "hero") encounterNames.set(name, "enemy");
      }
      byPassage.set(key, compileHighlights(encounterNames,owners));
    }
    return byPassage.get(key);
  };
}

function compileHighlights(names: Map<string, HighlightKind>,owners:Map<string,string>): StoryHighlighter | undefined {
  if (!names.size) return undefined;

  const pattern = storyNamePattern([...names.keys()]);
  return (text) => {
    const spans: StorySpan[] = [];
    let start = 0;
    for (const { 0: name, index } of text.matchAll(pattern)) {
      const kind = names.get(nameKey(name));
      if (!kind) continue;
      if (start < index) spans.push({ text: text.slice(start, index), index: start });
      const playerName=owners.get(nameKey(name));
      spans.push({ text: name, index, kind, playerName });
      start = index + name.length;
    }
    if (start < text.length) spans.push({ text: text.slice(start), index: start });
    return spans;
  };
}
