import { EXPLORATION_LABELS, type ToolEvent } from "@dnd/shared";

const statusHeading = /^(?:session \d+\s+(?:paused|resumed|started|ended)\b|previously\b|last in the story\b)/i;
const statusLine = /^(?:(?:latest journal outcome|where you left off|open quests|initiative|combat status|dice rolls?|mechanics|out of character|ooc)\s*:|combat is still underway\b|no new story events were recorded\b|the host (?:withdrew|passed)\b|set OPENAI_API_KEY\b)/i;
const storyHeading = /^(?:the world|opening scene|narration|dialogue)(?:[:.]|$)(?:\s+|$)/i;
const legacyRulesLog = /(?:\b\d+ vs (?:AC|DC) \d+\b|\bends their turn\.$|\bDodges until the start of their next turn\.$|\bends concentration on\b|\bregains \d+ HP\b|\bmoves \d+ ft to\b)/i;
const legacyJournalHeadings = new Set(Object.values(EXPLORATION_LABELS));

/** Extract speech from DM prose without changing the displayed story. */
export function storyNarration(content: string): string[] {
  const parts: string[] = [];
  let fenced = false;
  for (const line of content.split(/\r?\n/)) {
    const block = line.trim();
    if (/^(?:```|~~~)/.test(block)) {
      fenced = !fenced;
      continue;
    }
    if (fenced || !block || /^#{1,6}\s/.test(block) || /^(?:[-*_]\s*){3,}$/.test(block)) continue;

    const mockMarker = block.indexOf("(Mock DM)");
    const text = (mockMarker >= 0 ? block.slice(mockMarker + "(Mock DM)".length) : block)
      .replace(/^\s*(?:>\s*)+/, "")
      .replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(storyHeading, "")
      .trim();
    if (!text || statusHeading.test(text) || statusLine.test(text) || /^\([^)]*\)$/.test(text)) continue;
    // Standalone bold titles and labels, unlike full sentences or dialogue.
    if (/^(?:\*\*|__)[^.!?“”]+(?:\*\*|__):?$/.test(block)) continue;

    let remaining = text;
    while (remaining.length > 280) {
      const prefix = remaining.slice(0, 280);
      const sentenceBreak = [...prefix.matchAll(/[.!?][”"’']?\s/g)].at(-1)?.index;
      const wordBreak = prefix.lastIndexOf(" ");
      const end = sentenceBreak !== undefined && sentenceBreak > 70
        ? prefix.indexOf(" ", sentenceBreak)
        : wordBreak;
      const splitAt = end > 0 ? end : prefix.length;
      parts.push(remaining.slice(0, splitAt));
      remaining = remaining.slice(splitAt).trimStart();
    }
    if (remaining) parts.push(remaining);
  }
  return parts;
}

/** Older saves have no spoken content field. Skip complete legacy recap and status entries. */
export function legacyNarration(content: string, events: ToolEvent[] = []): string[] {
  const firstLine = content.trim().split(/\r?\n/, 1)[0].replace(/^[#*_>\s]+/, "");
  if (statusHeading.test(firstLine)) return [];
  if (/^\*\*(?:combat begins|combat ends|initiative|victory|defeat|retreat|level up|travel|new quest|quest updated)\b/i.test(content.trim())) return [];
  const label = content.trim().match(/^\*\*([^*]+)\.\*\*/)?.[1];
  if (label && legacyJournalHeadings.has(label)) return [];
  if (!content.trim().includes("\n") && legacyRulesLog.test(content)) return [];
  if (events.some(({ result }) => result && typeof result === "object" && "summary" in result && result.summary === content)) return [];
  return storyNarration(content);
}
