import { useEffect, useState } from "react";
import { api } from "../api";
import { timeAgo } from "../format";
import {
  loadSessions,
  removeSession,
  type StoredSession,
} from "../session";
import Brand from "./Brand";

interface Props {
  onNew: () => void;
  onOpen: (session: StoredSession) => void;
  onBack: () => void;
}

interface Health {
  ok: boolean;
  mode: string;
  model: string | null;
}

export default function DmHome({ onNew, onOpen, onBack }: Props) {
  const [sessions, setSessions] = useState<StoredSession[]>(() =>
    loadSessions().filter((session) => session.role === "dm"),
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((result) => {
        if (!cancelled) setHealth(result);
      })
      .catch(() => {
        if (!cancelled) setOffline(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const forget = (token: string) => {
    removeSession(token);
    setSessions(loadSessions().filter((session) => session.role === "dm"));
  };

  const copyCode = async (session: StoredSession) => {
    try {
      await navigator.clipboard.writeText(session.joinCode);
      setCopiedId(session.campaignId);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard access can be denied; the code is visible either way.
    }
  };

  return (
    <div className="page dm-home">
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          {offline ? (
            <span className="status-badge status-offline">Server offline</span>
          ) : health ? (
            <span
              className={`status-badge${health.mode === "mock" ? " status-mock" : " status-live"}`}
            >
              {health.mode === "mock"
                ? "Mock mode · no API key"
                : `OpenAI · ${health.model ?? "ready"}`}
            </span>
          ) : (
            <span className="status-badge">Checking server…</span>
          )}
          <button type="button" className="ghost-button" onClick={onBack}>
            ← Home
          </button>
        </div>
      </header>

      <main className="dm-main">
        <section className="dm-hero">
          <div>
            <p className="eyebrow">Host console</p>
            <h1>Your campaigns</h1>
            <p className="lede small">
              The server runs on this device. Open a console to get the join code,
              watch the table, and steer the story.
            </p>
          </div>
          <button type="button" className="primary-button" onClick={onNew}>
            + New campaign
          </button>
        </section>

        {sessions.length === 0 ? (
          <section className="empty-card">
            <h2>No campaigns on this device yet</h2>
            <p className="muted">
              Create one and the Dungeon Master will generate a scenario, an
              opening scene and a starting quest. Players join with a five-letter
              code.
            </p>
            <button type="button" className="primary-button" onClick={onNew}>
              Create your first campaign
            </button>
            {offline && (
              <p className="form-error">
                The game server is not reachable. Start it with{" "}
                <code>npm run dev</code> in the project folder.
              </p>
            )}
          </section>
        ) : (
          <ul className="campaign-grid">
            {sessions.map((session) => (
              <li key={session.campaignId} className="campaign-card">
                <div className="campaign-card-head">
                  <span className="eyebrow">Hosted by {session.playerName}</span>
                  <button
                    type="button"
                    className="code-pill"
                    onClick={() => void copyCode(session)}
                    title="Copy the join code"
                  >
                    {session.joinCode}
                    <span>{copiedId === session.campaignId ? "copied" : "copy"}</span>
                  </button>
                </div>
                <h2>{session.campaignName}</h2>
                <p className="campaign-card-meta">
                  Last opened {timeAgo(session.updatedAt)}
                </p>
                <div className="campaign-card-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => onOpen(session)}
                  >
                    Open console →
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => forget(session.token)}
                  >
                    Forget on this device
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
