import { CHARACTER_GENDERS, DEFAULT_STORY_LANGUAGE, type CharacterGender, type StoryLanguage } from "@dnd/shared";

const guidance: Record<StoryLanguage, string> = {
  adult: "Write for adults using clear, natural prose. Use varied sentences and precise vocabulary where they suit the scene.",
  youth: "Write for younger readers. Use familiar words and mostly short, direct sentences. Explain unusual words or fantasy terms in context and make cause and effect clear.",
  children: "Write for children who are early readers. Use everyday words, short sentences with one idea at a time, and short paragraphs. Avoid idioms and explain necessary fantasy terms with simple words. Make it clear who is speaking, what happened, and what each choice means. Keep the voice warm and respectful, without baby talk.",
};

export const sceneClarityGuidance = [
  "Anchor each new scene in the heroes' position and point of view. Place important people, hazards, and exits relative to that position in the order the heroes encounter them.",
  "Use a clear subject and verb for each new action. Name the object again if a pronoun could refer to more than one thing. Use the same words for recurring objects; distinguish separate objects explicitly (such as the chain the party recovered and a second chain attached to a shutter).",
  "Describe the ordinary rhythm of the place and the detail that breaks it. Let players hear, touch or see the consequence of their action. Connect simultaneous actions through the surroundings or a witness’s reaction.",
  "Let the players make the deduction. Describe evidence, not its interpretation. A witness can tell what they saw or want, not an itinerary. Leave identity, cause and motive open until established. Offer different things to investigate in the menu, without prescribing a next step in the prose. Give a hint when requested.",
].join(" ");

export const characterPronounGuidance =
  "When referring to one player character in the third person, use that character's listed pronouns or name. Use the current pronouns even if earlier story text used different ones. If no pronouns are listed or the reference would be unclear, use the character's name. Use plural they/them normally for groups.";

export function narrationPronouns(gender?: CharacterGender): string | undefined {
  if (!gender) return undefined;
  const { subject, object, possessive, reflexive } = CHARACTER_GENDERS[gender];
  return `${subject}/${object}/${possessive}/${reflexive}`;
}

export function storyLanguageGuidance(level: StoryLanguage = DEFAULT_STORY_LANGUAGE): string {
  return `${guidance[level]} Adjust the wording while preserving the story's facts, tone, and game rules. Stay in the world of the story. Never mention alternate endings, missed branches, hidden objectives or how many outcomes exist. Describe the stakes the heroes can perceive.`;
}
