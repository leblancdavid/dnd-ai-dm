export const narratorVoiceGroups = {
  Supertonic: {
    st_M1: "Supertonic M1", st_M2: "Supertonic M2", st_M3: "Supertonic M3",
    st_M4: "Supertonic M4", st_M5: "Supertonic M5",
    st_F1: "Supertonic F1", st_F2: "Supertonic F2", st_F3: "Supertonic F3",
    st_F4: "Supertonic F4", st_F5: "Supertonic F5",
  },
  "British English": {
    bf_alice: "Alice",
    bm_daniel: "Daniel",
    bf_emma: "Emma",
    bm_fable: "Fable",
    bm_george: "George",
    bf_isabella: "Isabella",
    bm_lewis: "Lewis",
    bf_lily: "Lily",
  },
  "American English": {
    am_adam: "Adam",
    af_alloy: "Alloy",
    af_aoede: "Aoede",
    af_bella: "Bella",
    am_echo: "Echo",
    am_eric: "Eric",
    am_fenrir: "Fenrir",
    af_heart: "Heart",
    af_jessica: "Jessica",
    af_kore: "Kore",
    am_liam: "Liam",
    am_michael: "Michael",
    af_nicole: "Nicole",
    af_nova: "Nova",
    am_onyx: "Onyx",
    am_puck: "Puck",
    af_river: "River",
    am_santa: "Santa",
    af_sarah: "Sarah",
    af_sky: "Sky",
  },
} as const;

type NarratorVoiceGroups = typeof narratorVoiceGroups;
export type NarratorVoice = {
  [Group in keyof NarratorVoiceGroups]: keyof NarratorVoiceGroups[Group];
}[keyof NarratorVoiceGroups];
export const defaultNarratorVoice: NarratorVoice = "bm_fable";

export function isNarratorVoice(value: unknown): value is NarratorVoice {
  return typeof value === "string"
    && Object.values(narratorVoiceGroups).some((group) => Object.hasOwn(group, value));
}

export const narratorSamples = {
  Exploration: "Beyond the pines, a trail of silver lanterns winds down to the sea.",
  Dialogue: "The lantern flickers. Someone whispers, “You came back. Did anyone follow you?”",
  Combat: "The gates burst open! Shields up! The first volley of arrows strikes the wall.",
};
export type NarratorSample = keyof typeof narratorSamples;
export const narratorPresets = [
  { name: "The Storyteller", voice: "bm_fable", pace: 0.98 },
  { name: "The Chronicler", voice: "bm_george", pace: 0.95 },
  { name: "The Bard", voice: "af_heart", pace: 1.04 },
  { name: "The Enchantress", voice: "bf_emma", pace: 0.96 },
  { name: "The Dungeon Master", voice: "am_michael", pace: 1 },
  { name: "Father Christmas", voice: "am_santa", pace: 0.97 },
] as const satisfies readonly { name: string; voice: NarratorVoice; pace: number }[];
export type NarrationSource = { messageId: string; part: number } | { preview: true; scene?: NarratorSample } | { reminder: true; part: number };
export type NarrationClip = Extract<NarrationSource, { messageId: string }> & {
  durationMs: number;
  /** Position on the original clip timeline when the DM changed playback. */
  offsetMs?: number;
  rate?: number;
};

const statusHeading = /^(?:session \d+\s+(?:paused|resumed|started|ended)\b|previously\b|last in the story\b)/i;
const statusLine = /^(?:(?:latest journal outcome|where you left off|open quests|initiative|combat status|dice rolls?|mechanics|out of character|ooc)\s*:|combat is still underway\b|no new story events were recorded\b|the host (?:withdrew|passed)\b|set OPENAI_API_KEY\b)/i;
const storyHeading = /^(?:the world|opening scene|narration|dialogue)(?:[:.]|$)(?:\s+|$)/i;

export function isNarrationStatusHeading(text: string): boolean {
  return statusHeading.test(text);
}

export function storyParagraphs(text: string): string[] {
  return text.split(/\n{2,}/).filter((paragraph) => paragraph.trim());
}

/** Match whole story names, preferring the longest name at a given position. */
export function storyNamePattern(names: readonly string[]): RegExp {
  const alternatives = [...names].sort((a, b) => b.length - a.length).map((name) =>
    name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(?:${alternatives.join("|")})(?![\\p{L}\\p{M}\\p{N}_])`, "giu");
}

export function fixSentenceSpacing(text: string): string {
  // Keep URLs, email addresses, and code intact. Only repair obvious prose
  // joins; periods inside numbers, abbreviations, and lowercase names are common.
  const literal = /(`+[^`\n]+`+|(?:https?:\/\/|www\.)[^\s<>()]+|[\w.+-]+@[\w.-]+\.[a-z]{2,})/gi;
  const missingSpace = /\p{Ll}[.!?]+[”’"')\]]*(?=[“‘"']?\p{Lu}(?:\p{Ll}|\b))/gu;
  return text.split(literal).map((part, index) => {
    if (index % 2) return part;
    return part.replace(missingSpace, (ending: string, offset: number) => {
      // A straight double quote can open the next sentence or close this one.
      if (ending.endsWith('"') && (part.slice(0, offset).split('"').length - 1) % 2 === 0) {
        return `${ending.slice(0, -1)} "`;
      }
      return `${ending} `;
    });
  }).join("");
}

// After a short lead-in the narrator has only a few seconds to finish
// the next clip, even with concurrent synthesis. Grow the first few clips
// gradually, at natural pauses, until playback has built up a buffer.
function continuationBreak(text: string, previous: number, earlier: number): number | undefined {
  const target = Math.max(48, Math.ceil(previous * 1.2 + earlier * .15));
  if (text.length <= target || target >= 260) return;
  const limit = Math.min(280, Math.max(earlier ? 110 : 72, target + 24));
  for (const match of text.matchAll(/[.!?,;:][”"’']?\s+/gu)) {
    const end = match.index + match[0].length;
    if (end > limit) break;
    if (end < 28 || end === text.length) continue;
    const prefix = text.slice(0, end).trimEnd();
    if (/\b(?:Mr|Mrs|Ms|Dr|St|Sr|Jr|[A-Z])\.$/.test(prefix)) continue;
    if ((prefix.match(/[“”"]/g)?.length ?? 0) % 2) continue;
    if (/[.!?]/.test(match[0])) return end;
    if (end <= target && !/^[“"]/.test(text.slice(end))) return end;
  }
  // A long sentence can otherwise jump from a two-second lead-in to a
  // full 280-character render. Prefer a phrase boundary near the budget.
  // Wait for the whole search window so a growing draft keeps the same cut.
  if (text.length <= limit) return;
  let best: number | undefined;
  for (const match of text.matchAll(/\s+(?=(?:and|but|or|while|as|until|before|after|where|when|with|from|through|into|across|along|under|over|beside|beneath|behind|toward|towards|in|on|at|to|for|past|around|between|beyond|against|that|which|who)\s)/gu)) {
    const end = match.index + match[0].length;
    // Leave enough lookahead to recognize the entire connecting word in
    // a growing draft. A later phrase is preferable to a 250-character jump.
    if (end > limit - 8) break;
    if (end < Math.max(30, target * .6)) continue;
    const prefix = text.slice(0, end);
    if ((prefix.match(/[“”"]/g)?.length ?? 0) % 2) continue;
    if (best === undefined || Math.abs(end - target) < Math.abs(best - target)) best = end;
  }
  return best;
}

/** Extract spoken clips and retain their position in the displayed prose. */
export function storyNarrationParts(content: string): { text: string; paragraph: number }[] {
  const parts: { text: string; paragraph: number }[] = [];
  let fenced = false;
  for (const [paragraph, blockText] of storyParagraphs(content).entries()) {
    for (const line of blockText.split(/\r?\n/)) {
      const block = line.trim();
      if (/^(?:```|~~~)/.test(block)) {
        fenced = !fenced;
        continue;
      }
      if (fenced || !block || /^#{1,6}\s/.test(block) || /^(?:[-*_]\s*){3,}$/.test(block)) continue;

      const mockMarker = block.indexOf("(Mock DM)");
      const text = fixSentenceSpacing(mockMarker >= 0 ? block.slice(mockMarker + "(Mock DM)".length) : block)
        .replace(/^\s*(?:>\s*)+/, "")
        .replace(/^\s*(?:[-+*]|\d+[.)])\s+/, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(storyHeading, "")
        .trim();
      if (!text || statusHeading.test(text) || statusLine.test(text) || /^\([^)]*\)$/.test(text)) continue;
      if (/^(?:\*\*|__)[^.!?“”]+(?:\*\*|__):?$/.test(block)) continue;

      let remaining = text;
      // A stable first clip can start playing while the rest of a long line is streaming.
      // Require the next sentence to have started; never split a title or initial.
      if (!parts.length) {
        const boundary = /[.!?][”"’']?\s+(?=[“"‘']?\p{Lu})/gu;
        for (const match of remaining.matchAll(boundary)) {
          const end = match.index! + match[0].length;
          if (end > 260) break;
          // A full opening sentence can play early. Keep short dialogue
          // exchanges together rather than splitting at a later interjection.
          const sentence = remaining.slice(0,match.index);
          // A short physical action is a natural breath before its result.
          // Keep dialogue, titles and fragments with their surrounding prose.
          const minimum = /[.!?]/.test(sentence) ? 80 :
            /^\p{Lu}[\p{L}’'-]+ (?:reads|asks|examines|inspects|searches|lifts|pulls|pushes|turns|places|opens|closes|sets|selects|finds|hears|sees|spots|notices|follows|steps|reaches|kneels|takes|holds|checks|studies|reviews)\b/u.test(sentence) &&
            !/[“”"]/.test(sentence) ? 24 : 48;
          if (end < minimum || /\b(?:Mr|Mrs|Ms|Dr|St|Sr|Jr|[A-Z])\.$/.test(remaining.slice(0, end).trimEnd())) continue;
          parts.push({ text: remaining.slice(0, end).trimEnd(), paragraph });
          remaining = remaining.slice(end);
          break;
        }
      }
      // Five short lines can still leave very little time to render the
      // next sentence. After startup, split only substantial jumps in length.
      while (parts.length) {
        const previous = parts.at(-1)!.text.length;
        const startup = parts.length < 5;
        const earlier = startup ? parts.slice(0, -1).reduce((sum, part) => sum + part.text.length, 0)
          : parts.at(-2)!.text.length;
        if (!startup && remaining.length <= Math.max(110, (previous + earlier) * 1.5)) break;
        const end = continuationBreak(remaining, previous, earlier);
        if (!end) break;
        parts.push({ text: remaining.slice(0, end).trimEnd(), paragraph });
        remaining = remaining.slice(end);
      }
      while (remaining.length > 280) {
        const prefix = remaining.slice(0, 280);
        const sentenceBreak = [...prefix.matchAll(/[.!?][”"’']?\s/g)].at(-1)?.index;
        const wordBreak = prefix.lastIndexOf(" ");
        const end = sentenceBreak !== undefined && sentenceBreak > 70
          ? prefix.indexOf(" ", sentenceBreak)
          : wordBreak;
        const splitAt = end > 0 ? end : prefix.length;
        parts.push({ text: remaining.slice(0, splitAt), paragraph });
        remaining = remaining.slice(splitAt).trimStart();
      }
      if (remaining) parts.push({ text: remaining, paragraph });
    }
  }
  return parts;
}
