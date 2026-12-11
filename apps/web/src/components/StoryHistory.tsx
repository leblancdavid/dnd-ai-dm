import { useEffect, useState } from "react";
import type { StoryPage } from "@dnd/shared";
import { api } from "../api";
import StoryStream, { type StoryPlayback } from "./StoryStream";

const archivePlayback: StoryPlayback = {
  part: null, queued: new Set(), paceDraft: false, resolving: false,
};

export default function StoryHistory({ token, playerId }: { token: string; playerId: string }) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState<StoryPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const cursor = cursors.at(-1) ?? null;

  useEffect(() => {
    const controller = new AbortController();
    void api.storyPage(token, cursor, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPage(result);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t load the story history.");
    });
    return () => controller.abort();
  }, [cursor, retry, token]);

  function turnPage(next: (string | null)[]) {
    setPage(null);
    setError(null);
    setCursors(next);
  }

  return (
    <div className="panel">
      <header className="panel-head"><h2>Story history</h2></header>
      <p className="muted small">Read the campaign log one page at a time.</p>
      <div className="story-history-actions">
        <button className="ghost-button" type="button" disabled={!page || cursors.length === 1}
          onClick={() => turnPage(cursors.slice(0, -1))}>Newer entries</button>
        <button className="ghost-button" type="button" disabled={!page?.olderCursor}
          onClick={() => page?.olderCursor && turnPage([...cursors, page.olderCursor])}>Older entries</button>
      </div>
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <button className="ghost-button" type="button" onClick={() => { setError(null); setRetry(retry + 1); }}>Retry</button>
        </div>
      ) : !page ? (
        <p role="status">Loading story history…</p>
      ) : page.messages.length === 0 ? (
        <p className="muted">There are no story entries on this page.</p>
      ) : (
        <StoryStream messages={page.messages} token={token} myPlayerId={playerId}
          draft={null} playback={archivePlayback} visible={false} showImages={false} />
      )}
    </div>
  );
}
