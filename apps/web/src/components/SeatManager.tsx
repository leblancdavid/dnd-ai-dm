import { useCallback, useEffect, useState } from "react";
import type { SeatInfo } from "@dnd/shared";
import { api } from "../api";
import { useConfirmation } from "./PromptDialog";

interface Props {
  token: string;
  myPlayerId: string;
  onlinePlayerIds: string[];
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Host-only seat management: rename players, hand out fresh recovery codes,
 * and remove seats that have gone quiet.
 */
export default function SeatManager({
  token,
  myPlayerId,
  onlinePlayerIds,
  onError,
}: Props) {
  const [seats, setSeats] = useState<SeatInfo[]>([]);
  const { ask, dialog } = useConfirmation();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { seats: next } = await api.seats(token);
      setSeats(next);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await action();
      await load();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const beginRename = (seat: SeatInfo) => {
    setEditingId(seat.playerId);
    setDraftName(seat.name);
  };

  const saveRename = (seat: SeatInfo) => {
    const name = draftName.trim();
    if (!name || name === seat.name) {
      setEditingId(null);
      return;
    }
    void run(seat.playerId, async () => {
      await api.renamePlayer(token, seat.playerId, name);
      setEditingId(null);
    });
  };

  const rotate = (seat: SeatInfo) => {
    ask("Issue new code", `Issue a new recovery code for ${seat.name}? Their old code stops working immediately.`,
      () => void run(seat.playerId, () => api.rotateSeatCode(token, seat.playerId)));
  };

  const kick = (seat: SeatInfo) => {
    ask("Remove player", `Remove ${seat.name} from the table? Their character becomes unclaimed and their device is disconnected.`,
      () => void run(seat.playerId, () => api.kickPlayer(token, seat.playerId)));
  };

  const copy = async (seat: SeatInfo) => {
    try {
      await navigator.clipboard.writeText(seat.seatCode);
      setCopiedId(seat.playerId);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard permissions may be denied; the code stays visible.
    }
  };

  if (loading) {
    return <p className="muted small">Reading the guest list…</p>;
  }

  if (seats.length === 0) {
    return <p className="muted small">No seats yet.</p>;
  }

  return (
    <>{dialog}<ul className="seat-list">
      {seats.map((seat) => {
        const online = onlinePlayerIds.includes(seat.playerId);
        const isMe = seat.playerId === myPlayerId;
        const busy = busyId === seat.playerId;
        const editing = editingId === seat.playerId;
        return (
          <li key={seat.playerId} className="seat-row">
            <div className="seat-main">
              <div className="seat-line">
                <span
                  className={`online-dot${online ? " online" : ""}`}
                  title={online ? "Online" : "Offline"}
                />
                {editing ? (
                  <input
                    className="seat-name-input"
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") saveRename(seat);
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    maxLength={40}
                    autoFocus
                  />
                ) : (
                  <strong>{seat.name}</strong>
                )}
                {isMe && <span className="you-tag">you</span>}
                <span className={`role-tag ${seat.role}`}>
                  {seat.role === "dm" ? "DM" : "PC"}
                </span>
              </div>
              <button
                type="button"
                className="seat-code"
                onClick={() => void copy(seat)}
                title="Copy recovery code"
              >
                {copiedId === seat.playerId
                  ? "copied"
                  : `recovery ${seat.seatCode}`}
              </button>
            </div>

            <div className="seat-actions">
              {editing ? (
                <>
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => saveRename(seat)}
                    disabled={busy}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => beginRename(seat)}
                    disabled={busy}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => rotate(seat)}
                    disabled={busy}
                  >
                    New code
                  </button>
                  {seat.role !== "dm" && (
                    <button
                      type="button"
                      className="ghost-button small-button danger"
                      onClick={() => kick(seat)}
                      disabled={busy}
                    >
                      Remove
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul></>
  );
}
