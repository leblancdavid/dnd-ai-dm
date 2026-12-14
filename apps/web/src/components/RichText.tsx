import { Fragment, memo, type ReactNode } from "react";
import { storyParagraphs } from "@dnd/shared";

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
const BOLD_LINE = /^\*\*[^*\n]+\*\*$/;

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={key}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return <code key={key}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("*") && token.endsWith("*")) {
      return <em key={key}>{token.slice(1, -1)}</em>;
    }
    return <Fragment key={key}>{token}</Fragment>;
  });
}

/**
 * Renders narration as paragraphs with a tiny subset of markdown:
 * **bold**, *italic* and `code`. Newlines are preserved inside paragraphs.
 */
function RichText({ text }: { text: string }) {
  const paragraphs = storyParagraphs(text);
  if (paragraphs.length === 0) return null;

  return (
    <div className="rich-text">
      {paragraphs.map((paragraph, paragraphIndex) => {
        const lines = paragraph.split("\n");
        return (
          <p key={paragraphIndex} data-story-paragraph={paragraphIndex}
            className={BOLD_LINE.test(paragraph) ? "story-subheading" : undefined}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {renderInline(line, `${paragraphIndex}-${lineIndex}`)}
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
