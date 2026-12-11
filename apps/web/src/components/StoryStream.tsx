import { useLayoutEffect, useRef } from "react";
import { storyNarrationParts, type ChatMessage, type NarrationSource, type ToolEvent } from "@dnd/shared";
import { formatClock } from "../format";
import RichText from "./RichText";
import SceneIllustration from "./SceneIllustration";
import ToolChip from "./ToolChip";

export interface DraftTurn {
  text: string;
  tools: ToolEvent[];
}

export type SpokenPart = Extract<NarrationSource, { messageId: string }>;

interface Props {
  messages: ChatMessage[];
  draft: DraftTurn | null;
  myPlayerId: string;
  visible: boolean;
  token: string;
  canIllustrate?: boolean;
  speaking: SpokenPart | null;
  narrationOnly?: boolean;
}

export default function StoryStream({ messages, draft, myPlayerId, visible, token, canIllustrate, speaking, narrationOnly }: Props) {
  const feed = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const autoScrollTop = useRef(0);
  const previousPart = useRef<SpokenPart | null>(null);
  const atOpening = messages.length <= 1 && !draft;
  const lastMessageId = messages.at(-1)?.id;
  const spokenText = speaking && !narrationOnly
    ? messages.find(({ id }) => id === speaking.messageId)?.content
    : undefined;

  const onScroll = () => {
    const element = feed.current;
    if (!element) return;
    if (Math.abs(element.scrollTop - autoScrollTop.current) < 1) return;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };

  useLayoutEffect(() => {
    const element = feed.current;
    const ended = previousPart.current && !speaking;
    previousPart.current = speaking;
    if (!element || !visible || !pinned.current) return;

    if (speaking) {
      const article = element.querySelector(`[data-message-id="${CSS.escape(speaking.messageId)}"]`);
      const paragraphIndex = narrationOnly ? speaking.part
        : storyNarrationParts(spokenText ?? "")[speaking.part]?.paragraph;
      const paragraph = article?.querySelector(`[data-story-paragraph="${paragraphIndex}"]`) ?? article;
      if (!paragraph) return;
      const offset = paragraph.getBoundingClientRect().top - element.getBoundingClientRect().top;
      if (offset < 0 || offset > element.clientHeight / 2) {
        element.scrollTop += offset - element.clientHeight / 5;
      }
    } else if (!ended) {
      element.scrollTop = atOpening ? 0 : element.scrollHeight;
    }
    autoScrollTop.current = element.scrollTop;
  }, [visible, atOpening, lastMessageId, draft?.text, draft?.tools, speaking, spokenText, narrationOnly]);

  return (
    <div className="story-feed" ref={feed} onScroll={onScroll}>
      {messages.map((message) => {
        if (message.role === "assistant") {
          return (
            <article key={message.id} className="message message-dm" data-message-id={message.id}>
              <header className="message-meta">
                <span className="dm-sigil" aria-hidden="true">
                  20
                </span>
                <span className="message-author">Dungeon Master</span>
                {message.privateTo && <span>Secret</span>}
                <time>{formatClock(message.createdAt)}</time>
              </header>
              {message.toolEvents.length > 0 && (
                <div className="tool-row">
                  {message.toolEvents.map((event, index) => (
                    <ToolChip key={`${message.id}-${index}`} event={event} />
                  ))}
                </div>
              )}
              {message.content && <RichText text={message.content} />}
              {(message.hasSceneImage || (canIllustrate && !message.privateTo && Boolean(message.narration?.length))) && (
                <SceneIllustration token={token} messageId={message.id} hasImage={Boolean(message.hasSceneImage)} />
              )}
            </article>
          );
        }

        const mine = message.authorId === myPlayerId;
        return (
          <article key={message.id} className={`message message-user${mine ? " message-mine" : ""}`}>
            <header className="message-meta">
              <span className="message-author">
                {mine ? "You" : message.authorName ?? "Player"}
              </span>
              {message.privateTo && <span>Secret</span>}
              <time>{formatClock(message.createdAt)}</time>
            </header>
            <p className="message-line">{message.content}</p>
          </article>
        );
      })}

      {draft && (draft.text || draft.tools.length > 0) && (
        <article className="message message-dm message-draft">
          <header className="message-meta">
            <span className="dm-sigil" aria-hidden="true">
              20
            </span>
            <span className="message-author">Dungeon Master</span>
            <span className="writing">writing…</span>
          </header>
          {draft.tools.length > 0 && (
            <div className="tool-row">
              {draft.tools.map((event, index) => (
                <ToolChip key={`draft-${index}`} event={event} />
              ))}
            </div>
          )}
          {draft.text ? (
            <RichText text={draft.text} />
          ) : (
            <span className="typing-dots" aria-label="The Dungeon Master is thinking">
              <i />
              <i />
              <i />
            </span>
          )}
        </article>
      )}
    </div>
  );
}
