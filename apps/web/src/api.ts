import type {
  Character,
  JoinGameInput,
  NewCampaignInput,
  NewCharacterInput,
  SeatInfo,
  SessionResponse,
  StartCombatInput,
  TableState,
  TurnInfo,
} from "@dnd/shared";

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

async function request<T>(
  url: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? authHeaders(token) : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the status message when the body is not JSON.
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export const api = {
  health: () =>
    request<{ ok: boolean; mode: string; model: string | null }>("/api/health"),

  createCampaign: (input: NewCampaignInput) =>
    request<{ token: string; seatCode: string; state: TableState }>(
      "/api/campaigns",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    ),

  joinGame: (input: JoinGameInput) =>
    request<{ token: string; seatCode: string; state: TableState }>(
      "/api/join",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    ),

  table: (token: string) => request<TableState>("/api/table", {}, token),

  createCharacter: (token: string, input: NewCharacterInput) =>
    request<Character>(
      "/api/table/characters",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  sendAction: (token: string, content: string) =>
    request<{ ok: boolean; turn: TurnInfo }>(
      "/api/table/actions",
      { method: "POST", body: JSON.stringify({ content }) },
      token,
    ),

  advanceTurn: (token: string) =>
    request<{ ok: boolean; turn: TurnInfo }>(
      "/api/table/advance",
      { method: "POST" },
      token,
    ),

  endCombat: (token: string) =>
    request<{ ok: boolean }>("/api/table/end-combat", { method: "POST" }, token),
};
