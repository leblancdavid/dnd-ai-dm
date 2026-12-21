import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fixSentenceSpacing, storyNarrationParts, type ChatMessage, type NarrationClip, type ToolEvent } from "@dnd/shared";
import { formatClock } from "../format";
import { toolDice } from "../roll-results";
import type { StoryHighlighter, StoryHighlights } from "../story-highlights";
import RichText, { highlightedText } from "./RichText";
import RollResults from "./RollResults";
import SceneIllustration, { IllustratePassage } from "./SceneIllustration";
import ToolChip from "./ToolChip";
import { Portrait } from "./CombatantToken";
import { StoryName } from "./StoryDetails";

export interface DraftTurn {
  publicTable?: boolean;
  messageId?: string;
  narration?: string[];
  hasSceneImage?: boolean;
  text: string;
  tools: ToolEvent[];
}

export type TimedClip = NarrationClip & { elapsedMs: () => number };

export interface StoryPlayback {
  unlockAudio?: () => void;
  part: TimedClip | null;
  queued: ReadonlySet<string>;
  sharedMessageId?: string;
  paceDraft: boolean;
  previewFirst?: boolean;
  resolving: boolean;
}

interface Props {
  replayPassage?: (message:ChatMessage)=>void;
  messages: ChatMessage[];
  authorLabel?: (message: ChatMessage) => string | undefined;
  draft: DraftTurn | null;
  myPlayerId: string;
  visible: boolean;
  token: string;
  playback: StoryPlayback;
  highlights?: StoryHighlights;
  narrationOnly?: boolean;
  canIllustrate?: boolean;
  showImages?: boolean;
  pinSceneImage?: boolean;
  latestOnly?: boolean;
}

function StoryWaiting({ label }: { label: string }) {
  return <div className="story-waiting" role="status">
    <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
    <span>{label}</span>
  </div>;
}

function NarratedPassage({ parts, clip, onReveal, highlight, previewFirst, unlockAudio }: {
  unlockAudio?: () => void;
  previewFirst?: boolean;
  parts: string[];
  clip: TimedClip | null;
  onReveal?: (element: HTMLElement) => void;
  highlight?: StoryHighlighter;
}) {
  const passage = useRef<HTMLDivElement>(null);
  const preview = previewFirst && (!clip || clip.part === 0) && !!parts[0];
  const [sample, setSample] = useState<{ clip: TimedClip; elapsed: number }>();
  useEffect(() => {
    if (!clip || clip.rate === 0) return;
    const samplePlayback = () => {
      const elapsed = clip.elapsedMs();
      setSample({ clip, elapsed });
      if (elapsed >= clip.durationMs) window.clearInterval(timer);
    };
    const timer = window.setInterval(samplePlayback, 50);
    samplePlayback();
    return () => window.clearInterval(timer);
  }, [clip, preview]);

  const elapsed = clip ? (sample?.clip === clip ? sample.elapsed : clip.elapsedMs()) : 0;
  const activeText = clip ? parts[clip.part] : undefined;
  const { groups, words } = useMemo(() => {
    const text = activeText ?? "";
    const words = Array.from(text.matchAll(/\S+/gu), match=>match.index);
    const groups = (highlight?.(text) ?? [{ text, index: 0 }]).map(({ text, index, kind, playerName }) => {
      const tokens=Array.from(text.matchAll(/\s+|\S+/gu),match=>({value:match[0],offset:index+match.index}));
      return { index, kind, tokens, playerName, nameEnd:index+text.length };
    });
    return { groups, words };
  }, [activeText, highlight]);
  // Audio supplies a clip clock, not word timestamps. Reveal complete words,
  // including punctuation and highlighted name fragments, in a single paint.
  const duration=clip ? Math.max(1,clip.durationMs-Math.min(200,clip.durationMs*.08)) : Infinity;
  const cursor=elapsed/duration*(activeText?.length ?? 0);
  const next=words.findIndex(start=>start>cursor);
  const current=Math.max(0,(next<0 ? words.length : next)-1);
  const end=words[current+1] ?? Infinity;
  const revealed=!activeText ? 0 : preview ? Infinity : end;
  const waiting = !clip || elapsed >= clip.durationMs;
  const completed = clip ? parts.slice(0, clip.part) : preview ? [parts[0]] : [];
  useLayoutEffect(() => {
    if (passage.current) onReveal?.(passage.current);
  }, [onReveal, clip?.part, completed.length, revealed, waiting]);

  return (
    <div ref={passage}>
      <div className="rich-text">
        {completed.map((text, part) => <p className={preview ? "spoken-now" : "spoken-before"} key={part}>{highlightedText(text, highlight)}</p>)}
        {revealed > 0 && (
          <p key={clip?.part} className="spoken-now" data-paused={clip?.rate === 0 || undefined} data-speed={clip?.rate}>
            {groups.filter(({ index }) => index < revealed).map(({ index, kind, tokens, playerName, nameEnd }) => {
              const visible = tokens.filter(t=>t.offset<revealed).map(({value,offset}) =>
                value.trim() ? <span key={offset} data-spoken={!waiting && offset>=words[current] && offset<end || undefined}
                  className={preview ? undefined : "narration-word"}>{value}</span> : value);
              return kind
                ? <StoryName key={index} kind={kind} playerName={nameEnd<=revealed ? playerName : undefined}>{visible}</StoryName>
                : <span key={index} className={kind ? `story-mention-${kind}` : undefined}>{visible}</span>;
            })}
          </p>
        )}
      </div>
      {waiting && (unlockAudio
        ? <button type="button" className="primary-button" onClick={unlockAudio}>Start narration</button>
        : <StoryWaiting label={clip ? "Waiting for the next passage…" : "Waiting for narration…"} />)}
    </div>
  );
}

export default function StoryStream({
  messages, draft, myPlayerId, visible, token, playback, narrationOnly, canIllustrate, showImages = true, pinSceneImage,
  latestOnly = false, highlights, authorLabel, replayPassage,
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
  const hasDraftContent = Boolean(draft && (draft.text || draft.narration?.length || draft.tools.length));
  const waitingForDraft = resolving && !hasDraftContent && !paced;
  let latestIndex = messages.length - 1;
  while (latestIndex > 0 && messages[latestIndex].combatTurn?.announcement) latestIndex--;
  const activeMessageId = part?.messageId ?? sharedMessageId;
  const activeMessage = latestOnly && activeMessageId ? messages.find(({ id }) => id === activeMessageId) : undefined;
  const latest = activeMessage ?? messages[latestIndex];
  const visibleMessages = !latestOnly ? messages : latest && !hasDraftContent ? [latest] : [];
  const currentPassage = activeMessageId && activeMessageId !== draft?.messageId
    ? messages.find(({ id }) => id === activeMessageId)
    : hasDraftContent ? draft : messages.filter(({ narration, hasSceneImage }) => narration?.length || hasSceneImage).at(-1);
  const pinnedImageId = pinSceneImage && showImages && currentPassage?.hasSceneImage
    ? ("id" in currentPassage ? currentPassage.id : currentPassage.messageId)
    : undefined;
  const followLatest = useCallback((passage?: HTMLElement) => {
    const element = feed.current;
    if (!element || !visible || !pinned.current) return;
    if (passage && !latestOnly) {
      const bounds = element.getBoundingClientRect();
      const bottom = passage.getBoundingClientRect().bottom;
      const target = bounds.bottom - 16;
      if (bottom > target || bottom < bounds.top) element.scrollTop += bottom - target;
    } else {
      element.scrollTop = element.scrollHeight;
    }
    autoScrollTop.current = element.scrollTop;
  }, [latestOnly, visible]);

  const onScroll = () => {
    const element = feed.current;
    if (!element || latestOnly) return;
    if (Math.abs(element.scrollTop - autoScrollTop.current) < 1) return;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
  };

  useLayoutEffect(() => {
    const element = feed.current;
    const ended = previouslyPaced.current && !paced;
    previouslyPaced.current = paced;
    if (!element || !visible) return;
    if (latestOnly) {
      pinned.current = true;
      followLatest();
      return;
    }
    if (!pinned.current) return;
    if (!paced) {
      if (atOpening && !waitingForDraft && !ended) {
        element.scrollTop = 0;
        autoScrollTop.current = element.scrollTop;
      } else {
        followLatest();
      }
    }
  }, [visible, latestOnly, atOpening, lastMessageId, latest?.id, draft, paced, waitingForDraft, followLatest]);

  useLayoutEffect(() => {
    const element = feed.current;
    if (!element || !visible || !latestOnly) return;
    // The player transcript changes height when the action panel opens or closes.
    const observer = new ResizeObserver(() => followLatest());
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible, latestOnly, followLatest]);

  const storyFeed = (
    <div className="story-feed" ref={feed} onScroll={onScroll}>
      {visibleMessages.map((message, index) => {
        if (message.role === "assistant") {
          const narration = message.narration ?? [];
          const dice = narrationOnly && message.playerRollBy && !message.privateTo
            ? message.toolEvents.flatMap(toolDice) : [];
          const playerRoll = dice.length > 0 && (
            <section className="latest-roll roll-outcome" aria-label={`${message.playerRollBy}’s roll`}>
              <h3>{message.playerRollBy} · Dice roll</h3>
              <RollResults dice={dice} />
            </section>
          );
          if (narrationOnly && !narration.length) {
            return playerRoll ? <article key={message.id} data-message-id={message.id}>{playerRoll}</article> : null;
          }
          const combatTurn = message.combatTurn;
          const highlight = highlights?.(combatTurn?.enemyNames);
          const continuesTurn = combatTurn && visibleMessages[index - 1]?.combatTurn?.id === combatTurn.id;
          const narrating = narration.length > 0 && (queued.has(message.id) || sharedMessageId === message.id || part?.messageId === message.id);
          const illustrated = showImages && message.hasSceneImage && message.id !== pinnedImageId;
          const showRules = !latestOnly && combatTurn && !combatTurn.announcement && !narrationOnly && message.content &&
            (message.toolEvents.length > 0 || (narration.length > 0 && narration.join(" ") !== message.content));
          return (
            <article key={message.id}
              className={`message message-dm${combatTurn ? " message-combat" : ""}${continuesTurn ? " message-combat-continuation" : ""}`}
              data-message-id={message.id}>
              {combatTurn ? !continuesTurn && (
                  <header className="message-meta">
                  <Portrait name={combatTurn.actor} enemy={combatTurn.enemyNames?.includes(combatTurn.actor)} />
                  <span className="message-author">Round {combatTurn.round} · {combatTurn.actor}</span>
                  <time>{formatClock(message.createdAt)}</time>
                </header>
              ) : (
                <header className="message-meta story-byline">
                  <span className="dm-sigil" aria-hidden="true" />
                  <span className="message-author">Dungeon Master</span>
                  {message.privateTo && <span>Secret</span>}
                  <time>{formatClock(message.createdAt)}</time>
                  {replayPassage && !message.privateTo && narration.length>0 &&
                    <button type="button" className="ghost-button small-button" onClick={()=>replayPassage(message)}>
                      Replay passage
                    </button>}
                </header>
              )}
              {playerRoll}
              {!narrationOnly && !latestOnly && message.toolEvents.length > 0 && (
                <div className="tool-row">
                  {message.toolEvents.map((event, index) => (
                    <ToolChip key={`${message.id}-${index}`} event={event} />
                  ))}
                </div>
              )}
              <div className={illustrated ? "illustrated-passage" : undefined}>
                <div>
                  {!combatTurn?.announcement && (narrating ? (
                    <NarratedPassage
                      unlockAudio={playback.unlockAudio}
                      previewFirst={playback.previewFirst && (!activeMessageId || activeMessageId === message.id)}
                      parts={narration} clip={part?.messageId === message.id ? part : null}
                      highlight={highlight}
                      onReveal={!part || part.messageId === message.id ? followLatest : undefined}
                    />
                  ) : combatTurn && narration.length > 0 ? (
                    <RichText text={narration.join("\n\n")} highlight={highlight} />
                  ) : !showRules && message.content && (
                    <RichText text={message.content} highlight={narration.length ? highlight : undefined} />
                  ))}
                  {showRules && (
                    <details className="combat-rules-log">
                      <summary>Rules log</summary>
                      <RichText text={message.content} />
                    </details>
                  )}
                </div>
                {illustrated && <SceneIllustration token={token} messageId={message.id} />}
              </div>
              {!narrating && canIllustrate && !combatTurn?.announcement && !message.hasSceneImage && !message.privateTo && narration.length > 0 && (
                <IllustratePassage token={token} messageId={message.id} />
              )}
            </article>
          );
        }

        const mine = message.authorId === myPlayerId;
        return (
          <article key={message.id} className={`message message-user${mine ? " message-mine" : ""}`} data-message-id={message.id}>
            <header className="message-meta">
              <Portrait name={message.authorName || "Player"} />
              <span className="message-author">
                {authorLabel?.(message) ?? (mine ? "You" : message.authorName ?? "Player")}
              </span>
               {message.privateTo && <span>{message.toolEvents.some(({ name }) =>
                 name === "message_spell" || name === "message_spell_reply") ? "Message · private" : "Secret"}</span>}
              <time>{formatClock(message.createdAt)}</time>
            </header>
            <p className="message-line">{message.content}</p>
          </article>
        );
      })}

      {draft && hasDraftContent && (
        <article className="message message-dm message-draft" data-message-id={draft.messageId}>
          <header className="message-meta story-byline">
            <span className="dm-sigil" aria-hidden="true" />
            <span className="message-author">Dungeon Master</span>
            <span className="writing">writing…</span>
          </header>
          {!latestOnly && draft.tools.length > 0 && (
            <div className="tool-row">
              {draft.tools.map((event, index) => (
                <ToolChip key={`draft-${index}`} event={event} />
              ))}
            </div>
          )}
          <div className={showImages && draft.hasSceneImage && draft.messageId !== pinnedImageId ? "illustrated-passage" : undefined}>
            <div>
              {pacedDraft ? (
                <NarratedPassage
                  unlockAudio={playback.unlockAudio}
                  previewFirst={playback.previewFirst}
                  parts={draft.narration ?? []}
                  clip={part && part.messageId === draft.messageId ? part : null}
                  highlight={highlights?.()}
                  onReveal={!part || part.messageId === draft.messageId ? followLatest : undefined}
                />
              ) : draft.text ? (
                <RichText highlight={highlights?.()}
                  text={narrationOnly ? storyNarrationParts(draft.text).map(({ text }) => text).join("\n\n") : fixSentenceSpacing(draft.text)} />
              ) : (
                <StoryWaiting label="The Dungeon Master is thinking…" />
              )}
            </div>
            {showImages && draft.hasSceneImage && draft.messageId && draft.messageId !== pinnedImageId && (
              <SceneIllustration token={token} messageId={draft.messageId} />
            )}
          </div>
        </article>
      )}
      {waitingForDraft && <StoryWaiting label="The Dungeon Master is thinking…" />}
    </div>
  );

  if (!pinSceneImage) return storyFeed;
  return (
    <div className="story-reading">
      {pinnedImageId && (
        <div className="story-reading-art">
          <SceneIllustration key={pinnedImageId} token={token} messageId={pinnedImageId} />
        </div>
      )}
      {storyFeed}
    </div>
  );
}
