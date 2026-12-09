import { useEffect, useState, type FormEvent } from "react";
import type { AwardXpResponse, Character } from "@dnd/shared";
import { levelForXp, xpToNextLevel } from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  characters: Character[];
  onAwarded: (result: AwardXpResponse) => void;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const QUICK_AMOUNTS = [50, 100, 250];

export default function AwardXpPanel({
  token,
  characters,
  onAwarded,
  onError,
}: Props) {
  const [characterId, setCharacterId] = useState(characters[0]?.id ?? "");
  const [amount, setAmount] = useState("50");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!characters.some((character) => character.id === characterId)) {
      setCharacterId(characters[0]?.id ?? "");
    }
  }, [characters, characterId]);

  if (characters.length === 0) {
    return <p className="empty">Create or claim a hero before awarding experience.</p>;
  }

  const selected = characters.find((character) => character.id === characterId);
  const parsed = Number.parseInt(amount, 10);
  const valid = Number.isFinite(parsed) && parsed > 0 && parsed <= 100_000;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !valid || submitting) return;
    setSubmitting(true);
    try {
      const result = await api.awardXp(token, selected.id, {
        amount: parsed,
        reason: reason.trim() || undefined,
      });
      onAwarded(result);
      setReason("");
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="xp-award" onSubmit={(event) => void submit(event)}>
      <label className="field">
        <span>Hero</span>
        <select
          value={characterId}
          onChange={(event) => setCharacterId(event.target.value)}
        >
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name} — level {character.level} ({character.xp} XP)
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>Experience</span>
        <input
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          required
        />
      </label>

      <div className="xp-quick">
        {QUICK_AMOUNTS.map((value) => (
          <button
            key={value}
            type="button"
            className="chip"
            onClick={() => setAmount(String(value))}
          >
            +{value}
          </button>
        ))}
      </div>

      <label className="field">
        <span>Reason (optional)</span>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={200}
          placeholder="Cleared the drowned crypt"
        />
      </label>

      {selected && (
        <p className="muted small">
          {(() => {
            const next = xpToNextLevel(selected.xp);
            const level = levelForXp(selected.xp);
            return next === null
              ? `Level ${level} · maximum level reached.`
              : `Level ${level} · ${next - selected.xp} XP to level ${level + 1}.`;
          })()}
        </p>
      )}

      <button type="submit" className="primary-button" disabled={!valid || submitting}>
        {submitting ? "Awarding…" : "Award experience"}
      </button>
    </form>
  );
}
