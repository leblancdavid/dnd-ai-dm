import { STORY_PAGE_SIZE, type ChatMessage, type TableEvent, type TableState } from "@dnd/shared";
import { api } from "./api";
import { narrationSupported } from "./voice";

interface LiveTable {
  state: TableState | null;
  connection: "connecting" | "live" | "reconnecting";
  loadError: string | null;
  lootVersion: number;
}

export const initialLiveTable: LiveTable = {
  state: null,
  connection: "connecting",
  loadError: null,
  lootVersion: 0,
};

type LiveTableUpdate =
  | { type: "initial-response"; state: TableState }
  | { type: "load-error"; message: string }
  | { type: "disconnected" }
  | { type: "stream-mode"; enabled: boolean }
  | { type: "feed"; event: TableEvent };

function upsertMessage(messages: ChatMessage[], next: ChatMessage): ChatMessage[] {
  const index = messages.findIndex((message) => message.id === next.id);
  if (index < 0) return [...messages, next].slice(-STORY_PAGE_SIZE);
  const copy = [...messages];
  copy[index] = next;
  return copy;
}

export function reconcileLiveTable(table: LiveTable, update: LiveTableUpdate): LiveTable {
  const { state, lootVersion } = table;
  switch (update.type) {
    case "initial-response":
      // A late HTTP response must not overwrite a live snapshot or later events.
      return { ...table, state: state ?? update.state, loadError: null };
    case "load-error":
      return { ...table, loadError: update.message };
    case "disconnected":
      return { ...table, connection: "reconnecting" };
    case "stream-mode":
      return state ? {
        ...table,
        state: { ...state, play: { ...state.play, session: { ...state.play.session, streamMode: update.enabled } } },
      } : table;
    case "feed":
      break;
  }

  const { event } = update;
  switch (event.type) {
    case "snapshot":
      return { ...table, state: event.state, connection: "live", loadError: null };
    case "party-loot":
      return { ...table, lootVersion: lootVersion + 1 };
    case "message": {
      const nextLootVersion = event.message.toolEvents.some(({ name }) => name === "encounter_loot")
        ? lootVersion + 1 : lootVersion;
      // Updates to archived messages must not pull them into the live window.
      const inLiveWindow = state && (!event.updated || state.messages.some(({ id }) => id === event.message.id));
      if (!inLiveWindow && nextLootVersion === lootVersion) return table;
      return {
        ...table,
        lootVersion: nextLootVersion,
        state: inLiveWindow ? { ...state, messages: upsertMessage(state.messages, event.message) } : state,
      };
    }
    default:
      break;
  }
  if (!state) return table;

  switch (event.type) {
    case "scene-image":
      return event.draft ? table : {
        ...table,
        state: {
          ...state,
          messages: state.messages.map((message) =>
            message.id === event.messageId ? { ...message, hasSceneImage: true } : message),
        },
      };
    case "scene-images-expired": {
      const expired = new Set(event.messageIds);
      return {
        ...table,
        state: {
          ...state,
          messages: state.messages.map((message) =>
            expired.has(message.id) ? { ...message, hasSceneImage: undefined } : message),
        },
      };
    }
    case "turn":
      return { ...table, state: { ...state, turn: event.turn } };
    case "presence":
      return { ...table, state: { ...state, onlinePlayerIds: event.onlinePlayerIds } };
    case "lobby-readiness":
      return { ...table, state: { ...state, lobby: event.lobby } };
    case "players":
      return {
        ...table,
        state: { ...state, players: event.players, me: event.players.find(({ id }) => id === state.me.id) ?? state.me },
      };
    case "campaign-play":
      return { ...table, state: { ...state, play: event.play } };
    case "state":
      return { ...table, state: { ...state, characters: event.characters, combat: event.combat } };
    default:
      return table;
  }
}

export function connectLiveTable(
  token: string,
  dispatch: (update: LiveTableUpdate) => void,
  callbacks: {
    onEvent(event: TableEvent): void;
    onDisconnect(): void;
    onSeat(seatCode: string): void;
  },
): () => void {
  let active = true;

  void api.table(token).then((state) => {
    if (active) dispatch({ type: "initial-response", state });
  }).catch((error) => {
    if (active) dispatch({ type: "load-error", message: error instanceof Error ? error.message : String(error) });
  });

  void api.seat(token).then(({ seatCode }) => {
    if (active) callbacks.onSeat(seatCode);
  }).catch(() => {
    // Recovery codes are optional; ignore if the endpoint is unavailable.
  });

  const source = new EventSource(
    `/api/table/events?token=${encodeURIComponent(token)}${narrationSupported() ? "&narrator=1" : ""}`,
  );
  source.onerror = () => {
    if (!active) return;
    callbacks.onDisconnect();
    dispatch({ type: "disconnected" });
  };
  source.onmessage = (message) => {
    if (!active || !message.data) return;
    try {
      const event = JSON.parse(message.data) as TableEvent;
      callbacks.onEvent(event);
      dispatch({ type: "feed", event });
    } catch {
      // Ignore malformed frames; the server retries on its own.
    }
  };

  return () => {
    active = false;
    source.close();
  };
}
