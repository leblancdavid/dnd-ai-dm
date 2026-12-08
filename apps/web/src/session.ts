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
  setCurrentSession(session.token);
}

export function removeSession(token: string): void {
  writeSessions(loadSessions().filter((session) => session.token !== token));
  if (currentToken() === token) {
    sessionStorage.removeItem(CURRENT_KEY);
    localStorage.removeItem(CURRENT_KEY);
  }
}

/**
 * The current session is remembered per tab (sessionStorage) and mirrored to
 * localStorage so a new tab can resume the last table.
 */
export function setCurrentSession(token: string): void {
  sessionStorage.setItem(CURRENT_KEY, token);
  localStorage.setItem(CURRENT_KEY, token);
}

function currentToken(): string | null {
  return (
    sessionStorage.getItem(CURRENT_KEY) ??
    localStorage.getItem(CURRENT_KEY)
  );
}

export function getCurrentSession(): StoredSession | null {
  const token = currentToken();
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
