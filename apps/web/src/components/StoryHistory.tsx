import { useEffect, useRef, useState } from "react";
import type { ChatMessage, StoryPage } from "@dnd/shared";
import { api } from "../api";
import type { StoryHighlights } from "../story-highlights";
import StoryStream, { type StoryPlayback } from "./StoryStream";

const archivePlayback: StoryPlayback = {
  part: null, queued: new Set(), paceDraft: false, resolving: false,
};

export default function StoryHistory({ token, playerId, highlights, authorLabel }: {
  token: string;
  playerId: string;
  highlights?: StoryHighlights;
  authorLabel?: (message: ChatMessage) => string | undefined;
}) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState<StoryPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [around, setAround] = useState("");
  const context = useRef<HTMLDivElement>(null);
  const cursor = cursors.at(-1) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    void api.storyPage(token, around ? null : cursor, controller.signal, search, around).then((result) => {
      if (!controller.signal.aborted) setPage(result);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t load the story history.");
    });
    return () => controller.abort();
  }, [around, cursor, retry, search, token]);

  useEffect(() => {
    if (!around || !page) return;
    const passage = context.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(around)}"]`);
    if (passage) {
      passage.tabIndex = -1;
      passage.dataset.historyMatch = "true";
      passage.focus();
      passage.scrollIntoView({ block: "center" });
    }
  }, [around, page]);

  function turnPage(next: (string | null)[]) {
    setPage(null);
    setError(null);
    setCursors(next);
  }

  return (
    <div className="panel">
      <header className="panel-head"><h2>Story history</h2></header>
      <form className="story-history-actions" role="search" onSubmit={(event) => {
        event.preventDefault();
        const term = draft.trim();
        if (!around && term === search && cursors.length === 1 && !error) return;
        setAround("");
        setSearch(term);
        setRetry((previous) => previous + 1);
        turnPage([null]);
      }}>
        <label className="field">
          <span>Search story history</span>
          <input type="search" value={draft} maxLength={160} placeholder="Name or phrase"
            onChange={(event) => setDraft(event.target.value)} />
        </label>
        <button className="ghost-button" type="submit">Search</button>
        {search && <button className="ghost-button" type="button" onClick={() => {
          setDraft("");
          setSearch("");
          setAround("");
          turnPage([null]);
        }}>Clear search</button>}
      </form>
      {around ? <button className="ghost-button" type="button" onClick={() => {
        setPage(null);
        setError(null);
        setAround("");
      }}>Back to results</button> :
      <div className="story-history-actions">
        <button className="ghost-button" type="button" disabled={!page || cursors.length === 1}
          onClick={() => turnPage(cursors.slice(0, -1))}>{search ? "Newer matches" : "Newer entries"}</button>
        <button className="ghost-button" type="button" disabled={!page?.olderCursor}
          onClick={() => page?.olderCursor && turnPage([...cursors, page.olderCursor])}>{search ? "Older matches" : "Older entries"}</button>
      </div>}
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <button className="ghost-button" type="button" onClick={() => { setError(null); setRetry(retry + 1); }}>Retry</button>
        </div>
      ) : !page ? (
        <p role="status">Loading story history…</p>
      ) : page.messages.length === 0 ? (
        <p className="muted">{around ? "This passage is no longer available." : search ? `No matches for “${search}”.` : "There are no story entries on this page."}</p>
      ) : search && !around ? (
        <ul className="story-search-results">
          {[...page.messages].reverse().map((message) => {
            const passages = [...(message.narration ?? []), message.content];
            const lower = search.toLowerCase();
            const text = passages.find((part) => part.toLowerCase().includes(lower)) ?? passages[0] ?? "";
            const start = Math.max(0, text.toLowerCase().indexOf(lower) - 60);
            return <li key={message.id}>
              <button className="ghost-button" type="button" onClick={() => { setPage(null); setAround(message.id); }}>
                <strong>{authorLabel?.(message) ?? message.authorName ?? "Dungeon Master"}</strong>
                <span>{start > 0 && "…"}{text.slice(start, start + 210)}{text.length > start + 210 && "…"}</span>
                <span className="small muted">Open in story</span>
              </button>
            </li>;
          })}
        </ul>
      ) : (
        <div className="story-history-context" ref={context}><StoryStream messages={page.messages} token={token} myPlayerId={playerId}
          draft={null} playback={archivePlayback} visible={false} showImages={false} highlights={highlights}
          authorLabel={authorLabel} /></div>
      )}
    </div>
  );
}
