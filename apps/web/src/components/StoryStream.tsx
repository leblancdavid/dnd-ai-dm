import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fixSentenceSpacing, storyNarrationParts, type ChatMessage, type NarrationClip, type ToolEvent } from "@dnd/shared";
import { formatClock } from "../format";
import RichText from "./RichText";
import SceneIllustration, { IllustratePassage } from "./SceneIllustration";
import ToolChip from "./ToolChip";

export interface DraftTurn {
  messageId?: string;
  text: string;
  tools: ToolEvent[];
}

export type TimedClip = NarrationClip & { elapsedMs: () => number };

export interface StoryPlayback {
  part: TimedClip | null;
  queued: ReadonlySet<string>;
  sharedMessageId?: string;
  paceDraft: boolean;
  resolving: boolean;
}

interface Props {
  messages: ChatMessage[];
  draft: DraftTurn | null;
  myPlayerId: string;
  visible: boolean;
  token: string;
  playback: StoryPlayback;
  narrationOnly?: boolean;
  canIllustrate?: boolean;
  showImages?: boolean;
}

function StoryWaiting({ label }: { label: string }) {
  return <div className="story-waiting" role="status">
    <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
    <span>{label}</span>
  </div>;
}

const narrationLetters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function NarratedPassage({ parts, clip, onReveal }: {
  parts: string[];
  clip: TimedClip | null;
  onReveal?: (element: HTMLElement) => void;
}) {
  const passage = useRef<HTMLDivElement>(null);
  const [sample, setSample] = useState<{ clip: TimedClip; elapsed: number }>();
  useEffect(() => {
    if (!clip) return;
    const samplePlayback = () => {
      const elapsed = clip.elapsedMs();
      setSample({ clip, elapsed });
      if (elapsed >= clip.durationMs) window.clearInterval(timer);
    };
    const timer = window.setInterval(samplePlayback, 25);
    samplePlayback();
    return () => window.clearInterval(timer);
  }, [clip]);

  const elapsed = clip ? (sample?.clip === clip ? sample.elapsed : clip.elapsedMs()) : 0;
  const activeText = clip ? parts[clip.part] : undefined;
  const words = useMemo(() => Array.from((activeText ?? "").matchAll(/(\S+)(\s*)/g), ([, word, spacing]) => ({
    letters: Array.from(narrationLetters.segment(word), ({ segment }) => segment),
    spacing,
  })), [activeText]);
  // Clips have no word timestamps. Estimate from their duration and build up a
  // small visual lead so the first few words don't all appear at once.
  const wordMs = clip ? clip.durationMs / Math.max(1, words.length) : Infinity;
  const revealTime = Math.min(elapsed * 1.8, elapsed + 240);
  const revealed = Math.min(words.length, 1 + Math.floor(revealTime / wordMs));
  const waiting = !clip || elapsed >= clip.durationMs;
  const completed = clip ? parts.slice(0, clip.part) : [];
  useLayoutEffect(() => {
    if (passage.current) onReveal?.(passage.current);
  }, [onReveal, clip?.part, completed.length, revealed, waiting]);

  return (
    <div ref={passage}>
      <div className="rich-text">
        {completed.map((text, part) => <p key={part}>{text}</p>)}
        {revealed > 0 && (
          <p key={clip?.part}>
            {words.slice(0, revealed).map(({ letters, spacing }, index) => {
              const letterDelay = Math.min(22, Math.min(100, wordMs / 2) / letters.length);
              return (
                <Fragment key={index}>
                  {letters.map((letter, letterIndex) => (
                    <span key={letterIndex} className="narration-letter" style={{ animationDelay: `${letterIndex * letterDelay}ms` }}>
                      {letter}
                    </span>
                  ))}
                  {index < revealed - 1 && spacing}
                </Fragment>
              );
            })}
          </p>
        )}
      </div>
      {waiting && <StoryWaiting label={clip ? "Waiting for the next passage…" : "Waiting for narration…"} />}
    </div>
  );
}

export default function StoryStream({
  messages, draft, myPlayerId, visible, token, playback, narrationOnly, canIllustrate, showImages = true,
}: Props) {
  const feed = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const autoScrollTop = useRef(0);
  const previouslyPaced = useRef(false);
  const atOpening = messages.length <= 1 && !draft;
  const lastMessageId = messages.at(-1)?.id;
  const { part, queued, sharedMessageId, paceDraft, resolving } = playback;
  const pacedDraft = Boolean(draft && paceDraft);
  const paced = pacedDraft || Boolean(sharedMessageId) || queued.size > 0;
  const waitingForDraft = resolving && !draft && !paced;
  const followLatest = useCallback((passage?: HTMLElement) => {
    const element = feed.current;
    if (!element || !visible || !pinned.current) return;
    if (passage) {
      const bounds = element.getBoundingClientRect();
      const bottom = passage.getBoundingClientRect().bottom;
      const target = bounds.bottom - 16;
      if (bottom > target || bottom < bounds.top) element.scrollTop += bottom - target;
    } else {
      element.scrollTop = element.scrollHeight;
    }
    autoScrollTop.current = element.scrollTop;
  }, [visible]);

  const onScroll = () => {
    const element = feed.current;
    if (!element) return;
    if (Math.abs(element.scrollTop - autoScrollTop.current) < 1) return;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };

  useLayoutEffect(() => {
    const element = feed.current;
    const ended = previouslyPaced.current && !paced;
    previouslyPaced.current = paced;
    if (!element || !visible || !pinned.current) return;
    if (!paced) {
      if (atOpening && !waitingForDraft && !ended) {
        element.scrollTop = 0;
        autoScrollTop.current = element.scrollTop;
      } else {
        followLatest();
      }
    }
  }, [visible, atOpening, lastMessageId, draft, paced, waitingForDraft, followLatest]);

  return (
    <div className="story-feed" ref={feed} onScroll={onScroll}>
      {messages.map((message) => {
        if (message.role === "assistant") {
          const narration = message.narration ?? [];
          const narrating = narration.length > 0 && (queued.has(message.id) || sharedMessageId === message.id);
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
              {narrating ? (
                <NarratedPassage
                  parts={narration} clip={part?.messageId === message.id ? part : null}
                  onReveal={!part || part.messageId === message.id ? followLatest : undefined}
                />
              ) : message.content && <RichText text={message.content} />}
              {!narrating && showImages && message.hasSceneImage && (
                <SceneIllustration token={token} messageId={message.id} />
              )}
              {!narrating && canIllustrate && !message.hasSceneImage && !message.privateTo && narration.length > 0 && (
                <IllustratePassage token={token} messageId={message.id} />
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
        <article className="message message-dm message-draft" data-message-id={draft.messageId}>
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
          {pacedDraft ? (
            <NarratedPassage
              parts={storyNarrationParts(draft.text).map(({ text }) => text)}
              clip={part && part.messageId === draft.messageId ? part : null}
              onReveal={!part || part.messageId === draft.messageId ? followLatest : undefined}
            />
          ) : draft.text ? (
            <RichText text={narrationOnly ? storyNarrationParts(draft.text).map(({ text }) => text).join("\n\n") : fixSentenceSpacing(draft.text)} />
          ) : (
            <StoryWaiting label="The Dungeon Master is thinking…" />
          )}
        </article>
      )}
      {waitingForDraft && <StoryWaiting label="The Dungeon Master is thinking…" />}
    </div>
  );
}
