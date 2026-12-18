import { EXPLORATION_LABELS, isNarrationStatusHeading, storyNamePattern, storyNarrationParts, type CampaignPlan, type Character, type ToolEvent } from "@dnd/shared";

export const openingHookSeparator = "\n\n**The story begins**\n\n";
const openingPartySeparator = "\n\n**The party**\n\n";

export function openingBackdrop(opening: string): string {
  const hook = opening.indexOf(openingHookSeparator);
  const backdrop = hook < 0 ? opening : opening.slice(0, hook);
  const party = backdrop.lastIndexOf(openingPartySeparator);
  return party < 0 ? backdrop : backdrop.slice(0, party);
}

export function openingWithParty(opening: string, party: Character[]): string {
  const hook = opening.indexOf(openingHookSeparator);
  if (hook < 0) return opening;
  const backdrop = openingBackdrop(opening);
  if (!party.length) return backdrop + opening.slice(hook);

  const introductions = party.map(({ name, ancestry, className, profile }) => {
    const identity = `${ancestry} ${className}`.replace(/\s+/g, " ");
    const article = /^[aeiou]/i.test(identity) ? "an" : "a";
    const details = [profile?.appearance, profile?.background]
      .filter((detail): detail is string => Boolean(detail))
      .map((detail) => {
        const line = detail.replace(/\s+/g, " ").trim();
        return /[.!?…]["'”’)]*$/.test(line) ? line : `${line}.`;
      });
    return [`Here with you is ${name.replace(/\s+/g, " ")}, ${article} ${identity}.`, ...details].join(" ");
  });
  return backdrop + openingPartySeparator + [
    ...introductions,
    "As you get your bearings, picture what the others can see your character doing.",
  ].join("\n\n") + opening.slice(hook);
}

export function characterNarrationName(character: Character, party: Character[]): string {
  const firstName = (name: string) => name.trim().split(/\s+/, 1)[0];
  const first = firstName(character.name);
  const shared = party.some((other) =>
    other.id !== character.id && firstName(other.name).toLowerCase() === first.toLowerCase());
  return shared ? character.name : first;
}

const legacyRulesLog = /(?:\b\d+ vs (?:AC|DC) \d+\b|\bends their turn\.$|\bDodges until the start of their next turn\.$|\bends concentration on\b|\bregains \d+ HP\b|\bmoves \d+ ft to\b)/i;
const legacyJournalHeadings = new Set(Object.values(EXPLORATION_LABELS));

export function storyNarration(content: string): string[] {
  return storyNarrationParts(content).map(({ text }) => text);
}

// Copy the actual published characters back into the receipt. Curly and
// straight quotation marks are interchangeable, words and negations aren't.
export function checkpointExcerpt(passage:string,quote:string) {
  const typography=(s:string)=>s.replace(/[‘’]/g,"'").replace(/[“”]/g,'"');
  const at=typography(passage).indexOf(typography(quote));
  return at<0 ? "" : passage.slice(at,at+quote.length);
}

export function draftNarration(content: string): string[] {
  const complete = storyNarration(content.slice(0, content.lastIndexOf("\n") + 1));
  if (complete.length && content.endsWith("\n")) return complete;
  // Do not synthesize a partial word/markdown link or a still-growing sentence.
  const parts = storyNarration(content);
  return parts.length > complete.length + 1 && !content.includes("[") && !content.includes("`")
    ? parts.slice(0, -1) : complete;
}

/** Pronunciation substitutions are audio-only; the visible story keeps the exact spelling. */
export function spokenNames(text: string, plan: CampaignPlan | null, learned: { name: string; sounds: string }[] = []): string {
  const names = new Map<string, string>();
  for (const { name, pronunciation } of [...plan?.areas ?? [], ...plan?.npcs ?? [],
    ...learned.map(({ name, sounds }) => ({ name, pronunciation: sounds }))]) {
    if (pronunciation && /^[\p{L}\p{M} '’-]+$/u.test(pronunciation)) {
      names.set(name.toLowerCase().replace(/\s+/g, " "), pronunciation);
    }
  }
  return names.size ? text.replace(storyNamePattern([...names.keys()]), (name) =>
    names.get(name.toLowerCase().replace(/\s+/g, " ")) ?? name) : text;
}

/** Older saves have no spoken content field. Skip complete legacy recap and status entries. */
export function legacyNarration(content: string, events: ToolEvent[] = []): string[] {
  const firstLine = content.trim().split(/\r?\n/, 1)[0].replace(/^[#*_>\s]+/, "");
  if (isNarrationStatusHeading(firstLine)) return [];
  if (/^\*\*(?:combat begins|combat ends|initiative|victory|defeat|retreat|level up|travel|new quest|quest updated)\b/i.test(content.trim())) return [];
  const label = content.trim().match(/^\*\*([^*]+)\.\*\*/)?.[1];
  if (label && legacyJournalHeadings.has(label)) return [];
  if (!content.trim().includes("\n") && legacyRulesLog.test(content)) return [];
  if (events.some(({ result }) => result && typeof result === "object" && "summary" in result && result.summary === content)) return [];
  return storyNarration(content);
}
