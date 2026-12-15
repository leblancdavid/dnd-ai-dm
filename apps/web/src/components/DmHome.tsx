import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { timeAgo } from "../format";
import {
  loadSessions,
  removeSession,
  saveSession,
  toStoredSession,
  type StoredSession,
} from "../session";
import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";
import ChatGptConnection from "./ChatGptConnection";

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
  const backupInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [campaignError, setCampaignError] = useState<string | null>(null);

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

  const importBackup = async (backup: File) => {
    setImporting(true);
    setCampaignError(null);
    try {
      const { token, seatCode, state } = await api.importCampaign(backup);
      const imported = toStoredSession(state, token, seatCode);
      saveSession(imported);
      setSessions(loadSessions().filter((session) => session.role === "dm"));
      await api.setSessionStatus(token, "paused");
      onOpen(imported);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : String(error));
    } finally {
      setImporting(false);
    }
  };

  const prepareSession = async (session: StoredSession) => {
    setOpeningId(session.campaignId);
    setCampaignError(null);
    try {
      await api.setSessionStatus(session.token, "paused");
      onOpen(session);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : String(error));
    } finally {
      setOpeningId(null);
    }
  };

  const exportBackup = async (session: StoredSession) => {
    setExportingId(session.campaignId);
    setCampaignError(null);
    try {
      const backup = await api.exportCampaign(session.token);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `lorekeeper-${session.joinCode}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setCampaignError(error instanceof Error ? error.message : String(error));
    } finally {
      setExportingId(null);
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
                : health.mode === "chatgpt"
                  ? "ChatGPT plan"
                  : `OpenAI · ${health.model ?? "ready"}`}
            </span>
          ) : (
            <span className="status-badge">Checking server…</span>
          )}
          <ThemeSelect />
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
              The server runs on this device. Open a campaign to gather your players
              before you start or resume the session.
            </p>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="ghost-button"
              disabled={importing || exportingId !== null || openingId !== null}
              onClick={() => backupInput.current?.click()}
            >
              {importing ? "Importing…" : "Import backup"}
            </button>
            <input
              ref={backupInput}
              type="file"
              accept=".json,application/json"
              aria-label="Campaign backup file"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void importBackup(file);
              }}
            />
            <button type="button" className="primary-button" onClick={onNew}>
              + New campaign
            </button>
          </div>
        </section>
        {health?.mode === "chatgpt" && <ChatGptConnection />}
        {campaignError && <p className="form-error" role="alert">{campaignError}</p>}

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
                  <div className="campaign-card-title">
                    <p className="eyebrow">Hosted by {session.playerName}</p>
                    <h2>{session.campaignName}</h2>
                  </div>
                  <div className="campaign-card-code">
                    <span className="eyebrow">Table code</span>
                    <button
                      type="button"
                      className="code-pill"
                      onClick={() => void copyCode(session)}
                      aria-label={`Copy table code ${session.joinCode}`}
                    >
                      {session.joinCode}
                      <span role="status">{copiedId === session.campaignId ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
                <p className="campaign-card-meta">
                  Last opened {timeAgo(session.updatedAt)}
                </p>
                <div className="campaign-card-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={importing || openingId !== null}
                    onClick={() => void prepareSession(session)}
                  >
                    {openingId === session.campaignId ? "Opening…" : "Prepare session →"}
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    disabled={importing || exportingId !== null}
                    onClick={() => void exportBackup(session)}
                  >
                    {exportingId === session.campaignId ? "Exporting…" : "Export backup"}
                  </button>
                  <button
                    type="button"
                    className="ghost-button campaign-card-forget"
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
