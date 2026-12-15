import { useState, type FormEvent } from "react";
import { api } from "../api";
import {
  loadSessions,
  removeSession,
  type StoredSession,
} from "../session";
import { timeAgo } from "../format";
import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";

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
  const [seatCode, setSeatCode] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedCode || !name.trim() || joining) return;
    setJoining(true);
    setError(null);
    try {
      const { token, seatCode: issuedSeatCode, state } = await api.joinGame({
        code: trimmedCode,
        name: name.trim(),
        seatCode: seatCode.trim().toUpperCase() || undefined,
      });
      onJoined({
        campaignId: state.campaign.id,
        campaignName: state.campaign.name,
        joinCode: state.campaign.joinCode,
        token,
        seatCode: issuedSeatCode,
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
        <div className="topbar-actions">
          <ThemeSelect />
          <button type="button" className="ghost-button" onClick={onBack}>
            ← Back
          </button>
        </div>
      </header>

      <main className="form-main split-main">
        <form className="form-card" onSubmit={(event) => void submit(event)}>
          <p className="eyebrow">Player device</p>
          <h1>Join a table</h1>
          <p className="lede small">
            Enter the host’s five-letter table code and your name to join as a new player.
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
            <span>Your name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="What should the table call you?"
              maxLength={40}
              required
            />
          </label>

          <details className="seat-recovery">
            <summary>{seatCode.trim() ? "Recovery code entered" : "Recover an existing seat"}</summary>
            <p className="muted small" id="seat-recovery-help">
              If you can’t resume from Saved seats, use your 6-character recovery code to reclaim your seat.
            </p>
            <label className="field">
              <span>Seat recovery code</span>
              <input
                className="code-input"
                placeholder="ABCDEF"
                maxLength={16}
                autoCapitalize="characters"
                autoComplete="off"
                aria-describedby="seat-recovery-help"
                value={seatCode}
                onChange={(event) => setSeatCode(event.target.value.toUpperCase())}
              />
            </label>
          </details>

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
          <div className="resume-card-heading">
            <p className="eyebrow">On this device</p>
            <h2>Saved seats</h2>
          </div>
          {sessions.length === 0 ? (
            <p className="muted">
              No saved seats yet. After joining, you can resume your seat here
              without entering a code.
            </p>
          ) : (
            <ul className="session-list">
              {sessions.map((session) => (
                <li key={session.token} className="session-item">
                  <div>
                    <strong>{session.campaignName}</strong>
                    <p className="session-meta">
                      {session.playerName} · code {session.joinCode} ·{" "}
                      {timeAgo(session.updatedAt)}
                      {session.seatCode ? (
                        <> · recovery {session.seatCode}</>
                      ) : null}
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
