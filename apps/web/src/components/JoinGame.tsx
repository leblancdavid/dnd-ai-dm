import { useState, useRef, type FormEvent } from "react";
import { api } from "../api";
import {
  loadSessions,
  removeSession,
  type StoredSession,
} from "../session";
import { timeAgo } from "../format";
import Brand from "./Brand";

interface Props {
  onJoined: (session: StoredSession) => void;
  onBack: () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Shared invite links look like `#/play?code=ABC123`. */
function codeFromHash(): string {
  const [, query = ""] = window.location.hash.split("?");
  return (new URLSearchParams(query).get("code") ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 8);
}

export default function JoinGame({ onJoined, onBack }: Props) {
  const [sessions, setSessions] = useState<StoredSession[]>(() =>
    loadSessions().filter((session) => session.role === "player"),
  );
  const [code, setCode] = useState(codeFromHash);
  const [name, setName] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seatCodeInput = useRef<HTMLInputElement>(null);
  const seatCodeRef = useRef<string>("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedCode || !name.trim() || joining) return;
    setJoining(true);
    setError(null);
    try {
      const { token, seatCode, state } = await api.joinGame({
        code: trimmedCode,
        name: name.trim(),
        seatCode: seatCodeInput.current?.value || undefined,
      });
      onJoined({
        campaignId: state.campaign.id,
        campaignName: state.campaign.name,
        joinCode: state.campaign.joinCode,
        token,
        seatCode,
        role: state.me.role,
        playerName: state.me.name,
        playerId: state.me.id,
        updatedAt: new Date().toISOString(),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setJoining(false);
    }
  };

  const forget = (token: string) => {
    removeSession(token);
    setSessions(loadSessions().filter((session) => session.role === "player"));
  };

  return (
    <div className="page form-page">
      <header className="topbar">
        <Brand compact />
        <button type="button" className="ghost-button" onClick={onBack}>
          ← Back
        </button>
      </header>

      <main className="form-main split-main">
        <form className="form-card" onSubmit={(event) => void submit(event)}>
          <p className="eyebrow">Player device</p>
          <h1>Join a table</h1>
          <p className="lede small">
            Ask the host for the five-letter code shown in their DM console.
          </p>

          <label className="field">
            <span>Table code</span>
            <input
              className="code-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ABCDE"
              maxLength={12}
              autoCapitalize="characters"
              autoComplete="off"
              required
            />
          </label>

          <label className="field">
            <span>Seat recovery</span>
            <p className="muted small">
              If you played before from another device, enter the 6-character recovery
              code that was shown in the original session to reclaim your seat on this
              device.
            </p>
            <input
              className="code-input"
              placeholder="ABCDEF"
              maxLength={16}
              autoCapitalize="characters"
              autoComplete="off"
              value={seatCodeRef.current}
              onChange={(event) =>
                seatCodeRef.current = event.target.value.toUpperCase()
              }
            />
            <div
              ref={seatCodeInput}
              className="code-input"
              style={{ display: "none" }}
            ></div>
          </label>

          <label className="field">
            <span>Your name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="What should the table call you?"
              maxLength={40}
              required
            />
          </label>

          {error && <p className="form-error">{error}</p>}

          <button
            type="submit"
            className="primary-button"
            disabled={joining || !code.trim() || !name.trim()}
          >
            {joining ? "Joining…" : "Join the table"}
          </button>
        </form>

        <section className="form-card resume-card">
          <p className="eyebrow">On this device</p>
          <h2>Your tables</h2>
          {sessions.length === 0 ? (
            <p className="muted">
              No saved tables yet. Once you join a game, it appears here so you can
              return without the code.
            </p>
          ) : (
            <ul className="session-list">
              {sessions.map((session) => (
                <li key={session.campaignId} className="session-item">
                  <div>
                    <strong>{session.campaignName}</strong>
                    <p className="session-meta">
                      {session.playerName} · code {session.joinCode} ·{" "}
                      {timeAgo(session.updatedAt)}
                    </p>
                  </div>
                  <div className="session-actions">
                    <button
                      type="button"
                      className="primary-button small-button"
                      onClick={() => onJoined(session)}
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      className="ghost-button small-button"
                      onClick={() => forget(session.token)}
                    >
                      Forget
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
