import { EXPLORATION_LABELS, isNarrationStatusHeading, storyNamePattern, storyNarrationParts, type CampaignPlan, type Character, type ChatMessage, type StoryDetail, type ToolEvent } from "@dnd/shared";

export const openingHookSeparator = "\n\n**The story begins**\n\n";
const openingPartySeparator = "\n\n**The party**\n\n";
const openingSceneSeparator = "\n\n**Opening scene**\n\n";

export function openingBackdrop(opening: string): string {
  const hook = opening.indexOf(openingHookSeparator);
  const backdrop = hook < 0 ? opening : opening.slice(0, hook);
  const party = backdrop.lastIndexOf(openingPartySeparator);
  if (party < 0) return backdrop;
  // Older transcripts placed the party after the scene. A restart must
  // remove just the old cast, whichever order was saved.
  const scene = backdrop.indexOf(openingSceneSeparator, party);
  return backdrop.slice(0, party) + (scene < 0 ? "" : backdrop.slice(scene));
}

type Area=CampaignPlan["areas"][number];

// Atmosphere is public, optional color. Never shorten a clue or rewrite an
// outcome: its exact text is also a receipt for the action that earned it.
function atmosphere(area?:Area) {
  return area?.atmosphere?.trim().split(/(?<=[.!?])\s+/) ?? [];
}

export function openingForDetail(opening:string,plan:CampaignPlan|null,detail:StoryDetail="balanced") {
  const at=opening.indexOf(openingSceneSeparator);
  if(at<0 || !plan) return opening;
  if(detail==="concise" && plan.prepared?.shortWorld)
    return `**The world**\n\n${plan.prepared.shortWorld}${opening.slice(at)}`;
  const line=atmosphere(plan.areas.find(a=>a.id===plan.openingAreaId))[0];
  return detail==="rich" && line && !opening.includes(line) ?
    `${opening.slice(0,at)}\n\n${line}${opening.slice(at)}` : opening;
}

export function arrivalForDetail(description:string,area:Area,detail:StoryDetail="balanced") {
  const lead=atmosphere(area).filter(line=>!description.includes(line))
    .slice(0,detail==="concise" ? 0 : detail==="rich" ? 2 : 1).join(" ");
  return lead ? `${lead}\n\n${description}` : description;
}

export function investigationForDetail(text:string,area:Area|undefined,detail:StoryDetail="balanced",
  history:readonly ChatMessage[],outcomes:readonly {status:string;quote:string}[]=[]) {
  if(detail==="concise") return text;
  const fresh=(line:string)=>!text.includes(line) &&
    !history.some(m=>m.role==="assistant" && !m.privateTo && m.content.includes(line));
  // Insert color only after an exact, resolved observation. Keep each quote
  // contiguous so the same evidence can be validated and replayed.
  const additions=new Map<string,string>();
  for(const {status,quote} of outcomes) {
    if(status!=="resolved" || !text.includes(quote)) continue;
    const matches=area?.observations?.filter(o=>o.reaction && quote.endsWith(o.finding));
    const reaction=matches?.length===1 && matches[0].reaction;
    if(reaction && fresh(reaction)) additions.set(quote,reaction);
    if(additions.size && detail==="balanced") break;
  }
  for(const [quote,reaction] of additions) text=text.replace(quote,()=>`${quote} ${reaction}`);
  return text;
}

export function openingWithParty(opening: string, party: Character[], style:StoryDetail="balanced"): string {
  const hook = opening.indexOf(openingHookSeparator);
  if (hook < 0) return opening;
  const backdrop = openingBackdrop(opening);
  if (!party.length) return backdrop + opening.slice(hook);

  const introductions = party.map(({ name, ancestry, className, profile }, index) => {
    const identity = `${ancestry} ${className}`.replace(/\s+/g, " ");
    const article = /^[aeiou]/i.test(identity) ? "an" : "a";
    const hero = `${name.replace(/\s+/g," ")}, ${article} ${identity}.`;
    if (style === "concise") return hero;

    // Both fields are public. Never fill gaps from notes or private backstory.
    const details = [profile?.appearance, profile?.background]
      .map(text => text?.replace(/\s+/g, " ").trim())
      .filter((text): text is string => !!text)
      .map(text => /[.!?…]["'”’)]*$/.test(text) ? text : `${text}.`);
    const lead = index === 0 ? "Meet " : index === party.length - 1 ? "And here’s " :
      ["There’s also ", "With them is ", "Then there’s ", "Alongside them is ",
        "Next we meet ", "Also in the company is "][index - 1] ?? "There’s also ";
    return [lead + hero, ...new Set(details)].join(" ");
  });
  const scene=backdrop.indexOf(openingSceneSeparator);
  const at=scene<0 ? backdrop.length : scene;
  return backdrop.slice(0,at) + openingPartySeparator + introductions.join("\n\n") + backdrop.slice(at) + opening.slice(hook);
}

export function characterNarrationName(character: Character, party: Character[]): string {
  const firstName = (name: string) => name.trim().split(/\s+/, 1)[0];
  const first = firstName(character.name);
  const shared = party.some((other) =>
    other.id !== character.id && firstName(other.name).toLowerCase() === first.toLowerCase());
  return shared ? character.name : first;
}

export function announceCheck(name:string, label:string, reason:string, intent?:string, introduced=false) {
  const request=`${name}, roll for ${label}`;
  const explanation=/[.!?]$/.test(reason) ? reason : `${reason}.`;
  if (introduced || label!=="Perception") return `${request}: ${explanation}`;
  const subject=intent?.trim().match(/^(?:I )?(?:inspect|study|examine|look (?:closely )?at|check) ([\p{L}\p{M} ’'-]{1,100})[.!]?$/iu)?.[1];
  if (subject && !/\b(?:and|or|if|unless|then|my|our)\b/i.test(subject))
    return `${name} takes a closer look at ${subject}. ${request}.`;
  return `${name} pauses to take in the surroundings. ${request}: ${explanation}`;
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
  if (/^\*\*(?:combat begins|combat ends|initiative|victory|battle won|defeat|retreat|level up|travel|new quest|quest updated)\b/i.test(content.trim())) return [];
  const label = content.trim().match(/^\*\*([^*]+)\.\*\*/)?.[1];
  if (label && legacyJournalHeadings.has(label)) return [];
  if (!content.trim().includes("\n") && legacyRulesLog.test(content)) return [];
  if (events.some(({ result }) => result && typeof result === "object" && "summary" in result && result.summary === content)) return [];
  return storyNarration(content);
}
