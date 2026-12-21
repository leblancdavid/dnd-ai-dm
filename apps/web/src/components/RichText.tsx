import { Fragment, memo, type ReactNode } from "react";
import { storyParagraphs } from "@dnd/shared";
import type { StoryHighlighter } from "../story-highlights";
import { StoryName } from "./StoryDetails";
import { Portrait } from "./CombatantToken";

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
const BOLD_LINE = /^\*\*[^*\n]+\*\*$/;

export function highlightedText(text: string, highlight?: StoryHighlighter): ReactNode {
  return highlight ? highlight(text).map(({ text, index, kind, playerName }) => kind
    ? <StoryName key={index} kind={kind} playerName={playerName}>{text}</StoryName>
    : text) : text;
}

function renderInline(text: string, keyPrefix: string, highlight?: StoryHighlighter): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={key}>{highlightedText(token.slice(2, -2), highlight)}</strong>;
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return <code key={key}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return <em key={key}>{highlightedText(token.slice(1, -1), highlight)}</em>;
    }
    return <Fragment key={key}>{highlightedText(token, highlight)}</Fragment>;
  });
}

/**
 * Renders narration as paragraphs with a tiny subset of markdown:
 * **bold**, *italic* and `code`. Newlines are preserved inside paragraphs.
 */
function RichText({ text, highlight }: { text: string; highlight?: StoryHighlighter }) {
  const paragraphs = storyParagraphs(text);
  if (paragraphs.length === 0) return null;

  return (
    <div className="rich-text">
      {paragraphs.map((paragraph, paragraphIndex) => {
        const lines = paragraph.split("\n");
        // Only attribute dialogue when the passage explicitly labels the speaker.
        const speaker = /^(?:\*\*)?([^:\n*]{1,60})(?:\*\*)?:(?:\*\*)?\s*[“"]/.exec(paragraph)?.[1];
        const mention = speaker && highlight?.(speaker).find(span => span.text === speaker && span.kind !== "object");
        return (
          <p key={paragraphIndex} data-story-paragraph={paragraphIndex}
            className={BOLD_LINE.test(paragraph) ? "story-subheading" : mention || /^[“"]/.test(paragraph) ? "story-quote" : undefined}>
            {mention && <Portrait name={mention.text} npc={mention.kind === "npc"} enemy={mention.kind === "enemy"} />}
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {renderInline(line, `${paragraphIndex}-${lineIndex}`, highlight)}
                {lineIndex < lines.length - 1 && <br />}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

// Saved passages keep the same text while the latest DM passage streams.
export default memo(RichText);
