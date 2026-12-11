import { DEFAULT_STORY_LANGUAGE, type StoryLanguage } from "@dnd/shared";

const guidance: Record<StoryLanguage, string> = {
  adult: "Write for adults using clear, natural prose. Use varied sentences and precise vocabulary where they suit the scene.",
  youth: "Write for younger readers. Use familiar words and mostly short, direct sentences. Explain unusual words or fantasy terms in context and make cause and effect clear.",
  children: "Write for children who are early readers. Use everyday words, short sentences with one idea at a time, and short paragraphs. Avoid idioms and explain necessary fantasy terms with simple words. Make it clear who is speaking, what happened, and what each choice means. Keep the voice warm and respectful, without baby talk.",
};

export function storyLanguageGuidance(level: StoryLanguage = DEFAULT_STORY_LANGUAGE): string {
  return `${guidance[level]} Adjust the wording while preserving the story's facts, tone, and game rules.`;
}
