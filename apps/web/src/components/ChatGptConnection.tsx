import { useEffect, useState } from "react";
import { api } from "../api";
import ChatGptModelPicker from "./ChatGptModelPicker";

const signInMessages: Record<string, string> = {
  cancelled: "ChatGPT sign-in was cancelled.",
  failed: "ChatGPT sign-in could not be verified. Try connecting again.",
  consent: "ChatGPT signed you in, but plan usage was not enabled. Connect again and allow plan usage.",
};

export default function ChatGptConnection() {
  const local = window.location.hostname === "127.0.0.1";
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.chatGptStatus>>>();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(() => {
    const result = new URLSearchParams(window.location.hash.split("?")[1]).get("chatgpt");
    return result && Object.hasOwn(signInMessages, result) ? signInMessages[result] : "";
  });

  useEffect(() => {
    if (!local) return;
    let cancelled = false;
    api.chatGptStatus().then((result) => {
      if (cancelled) return;
      setStatus(result);
      setSelected(result.activeClientId ?? "");
    }).catch(() => {
      if (!cancelled) setNotice("Could not read the ChatGPT connection. Reload the host console and try again.");
    });
    return () => { cancelled = true; };
  }, [local]);

  if (!local) {
    const url = new URL(window.location.href);
    url.hostname = "127.0.0.1";
    url.hash = "/dm";
    return (
      <section className="panel">
        <h2>ChatGPT plan</h2>
        <p>Manage the connection from the machine running Lorekeeper.</p>
        <a href={url.href}>Open the local host console</a>
      </section>
    );
  }

  const active = status?.accounts.find(({ clientId }) => clientId === status.activeClientId);

  async function connect() {
    setNotice("");
    setBusy(true);
    try {
      const { url } = await api.connectChatGpt(selected || undefined);
      window.location.assign(url);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not connect to ChatGPT.");
      setBusy(false);
    }
  }

  async function disconnect() {
    setNotice("");
    setBusy(true);
    try {
      const { revoked } = await api.disconnectChatGpt();
      setStatus(await api.chatGptStatus());
      if (!revoked) setNotice("Signed out locally. Open ChatGPT Settings → Usage to confirm remote access was revoked.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign out of ChatGPT.");
    } finally {
      setBusy(false);
    }
  }

  const connection = (
    <section className="panel">
      <h2>ChatGPT plan</h2>
      <p className="muted small">
        {status?.connected
          ? `Connected${active?.email ? ` as ${active.email}` : ""}. Campaign generation and narration use this ChatGPT plan.`
          : status?.needsConsent
            ? "Allow plan usage when you reconnect to enable campaign generation and narration."
            : "The host connects once to use their ChatGPT plan. Players continue joining by invite code."}
      </p>
      {!!status?.accounts.length && (
        <label className="field">
          <span>ChatGPT account</span>
          <select value={selected} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
            {status.accounts.map(({ clientId, email }) => (
              <option key={clientId} value={clientId}>{email || "ChatGPT account"} · {clientId.slice(-8)}</option>
            ))}
            <option value="">Add a ChatGPT account</option>
          </select>
        </label>
      )}
      <div className="topbar-actions">
        <button className="primary-button" type="button" data-oai-siwc-button=""
          disabled={busy || !status} onClick={() => void connect()}>
          Continue with ChatGPT
        </button>
        {active && (status?.connected || status?.needsConsent) && (
          <button className="ghost-button" type="button" disabled={busy} onClick={() => void disconnect()}>
            Sign out
          </button>
        )}
        <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">ChatGPT usage</a>
      </div>
      {notice && <p className="form-error" role="status">{notice}</p>}
    </section>
  );
  return (
    <>
      {connection}
      {status?.connected && <ChatGptModelPicker modeKnown />}
    </>
  );
}
