import { DEFAULT_STORY_LANGUAGE, type StoryLanguage } from "@dnd/shared";

const guidance: Record<StoryLanguage, string> = {
  adult: "Write for adults using clear, natural prose. Use varied sentences and precise vocabulary where they suit the scene.",
  youth: "Write for younger readers. Use familiar words and mostly short, direct sentences. Explain unusual words or fantasy terms in context and make cause and effect clear.",
  children: "Write for children who are early readers. Use everyday words, short sentences with one idea at a time, and short paragraphs. Avoid idioms and explain necessary fantasy terms with simple words. Make it clear who is speaking, what happened, and what each choice means. Keep the voice warm and respectful, without baby talk.",
};

export const sceneClarityGuidance = [
  "Anchor each new scene in the heroes' position and point of view. Place important people, hazards, and exits relative to that position in the order the heroes encounter them.",
  "Use a clear subject and verb for each new action. Name the object again if a pronoun could refer to more than one thing. Use the same words for recurring objects; distinguish separate objects explicitly (such as the chain the party recovered and a second chain attached to a shutter).",
  "Say what changed, who or what caused it when the heroes can tell, and why it matters right now. For a clue or puzzle, distinguish what the heroes see from what it might mean. Give them a concrete next step or a clear trade-off without revealing the solution.",
].join(" ");

export function storyLanguageGuidance(level: StoryLanguage = DEFAULT_STORY_LANGUAGE): string {
  return `${guidance[level]} Adjust the wording while preserving the story's facts, tone, and game rules.`;
}
