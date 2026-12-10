import type { PlayerRole } from "@dnd/shared";

export interface StoredSession {
  campaignId: string;
  campaignName: string;
  joinCode: string;
  token: string;
  /** Recovery code for reclaiming this seat on another device. */
  seatCode?: string;
  role: PlayerRole;
  playerName: string;
  playerId: string;
  updatedAt: string;
}

const SESSIONS_KEY = "lorekeeper.sessions.v1";
const CURRENT_KEY = "lorekeeper.current.v1";
const TAB_CHANNEL = "lorekeeper.tabs.v1";

type TabSessionMessage = {
  type: "checking" | "in-use";
  token: string;
  requestId: string;
};

function isSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.campaignId === "string" &&
    typeof candidate.token === "string" &&
    typeof candidate.campaignName === "string" &&
    typeof candidate.playerName === "string" &&
    (candidate.role === "dm" || candidate.role === "player")
  );
}

export function loadSessions(): StoredSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isSession)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

function writeSessions(sessions: StoredSession[]): void {
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

/**
 * Sessions are keyed by token, not campaign: one device can hold a host
 * session and several player sessions without overwriting each other.
 */
export function saveSession(session: StoredSession): void {
  const sessions = loadSessions().filter(
    (existing) => existing.token !== session.token,
  );
  sessions.unshift(session);
  writeSessions(sessions);
}

export function removeSession(token: string): void {
  writeSessions(loadSessions().filter((session) => session.token !== token));
  if (sessionStorage.getItem(CURRENT_KEY) === token) {
    sessionStorage.removeItem(CURRENT_KEY);
  }
}

export function setCurrentSession(token: string): void {
  sessionStorage.setItem(CURRENT_KEY, token);
}

export function getCurrentSession(): StoredSession | null {
  const token = sessionStorage.getItem(CURRENT_KEY);
  if (!token) return null;
  const sessions = loadSessions();
  const direct = sessions.find((session) => session.token === token);
  if (direct) return direct;

  // Older builds stored the campaign id as the current pointer. Recover it
  // and upgrade the pointer to the token without losing the table.
  const legacy = sessions.find((session) => session.campaignId === token);
  if (legacy) {
    setCurrentSession(legacy.token);
    return legacy;
  }
  return null;
}

/** A duplicated tab can inherit sessionStorage. Check before opening its seat. */
export function watchTabSession(onReady: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") {
    onReady();
    return () => {};
  }

  const channel = new BroadcastChannel(TAB_CHANNEL);
  const inheritedToken = getCurrentSession()?.token;
  const requestId = crypto.getRandomValues(new Uint32Array(4)).join("-");
  let checking = Boolean(inheritedToken);
  let timer: number | undefined;

  const finish = () => {
    window.clearTimeout(timer);
    checking = false;
    onReady();
  };

  channel.onmessage = ({ data }: MessageEvent<TabSessionMessage>) => {
    const currentToken = sessionStorage.getItem(CURRENT_KEY);
    if (!data || data.token !== currentToken) return;

    if (data.type === "checking") {
      // An open tab takes priority. If both tabs are restoring, break the tie.
      if (!checking || requestId < data.requestId) {
        channel.postMessage({ ...data, type: "in-use" } satisfies TabSessionMessage);
      }
    } else if (checking && data.type === "in-use" && data.requestId === requestId) {
      sessionStorage.removeItem(CURRENT_KEY);
      finish();
    }
  };

  if (inheritedToken) {
    channel.postMessage({
      type: "checking",
      token: inheritedToken,
      requestId,
    } satisfies TabSessionMessage);
    timer = window.setTimeout(finish, 200);
  } else {
    finish();
  }

  return () => {
    window.clearTimeout(timer);
    channel.close();
  };
}

export function toStoredSession(state: {
  campaign: { id: string; name: string; joinCode: string };
  me: { role: PlayerRole; name: string; id: string };
}, token: string, seatCode?: string): StoredSession {
  return {
    campaignId: state.campaign.id,
    campaignName: state.campaign.name,
    joinCode: state.campaign.joinCode,
    token,
    seatCode,
    role: state.me.role,
    playerName: state.me.name,
    playerId: state.me.id,
    updatedAt: new Date().toISOString(),
  };
}
