import { useEffect, useState } from "react";
import type { Character, PartyLootEntry } from "@dnd/shared";
import { api } from "../api";

function treasureValue(silverValue: number) {
  const gold = Math.floor(silverValue / 10);
  const silver = silverValue % 10;
  return [gold && `${gold} gp`, silver && `${silver} sp`].filter(Boolean).join(" and ");
}

export default function PartyLoot({ token, characters, isDm, live, version }: {
  token: string;
  characters: Character[];
  isDm: boolean;
  live: boolean;
  version: number;
}) {
  const [entries, setEntries] = useState<PartyLootEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.partyLoot(token, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setEntries(result);
      setLoadError(null);
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [token, live, version, reload]);

  const refresh = () => setReload((previous) => previous + 1);

  return (
    <section id="party-treasure" className="panel party-loot" aria-label="Party treasure" tabIndex={-1}>
      <header className="panel-head"><h2>Party treasure</h2></header>
      <p className="muted small">Assigning treasure credits the hero’s purse. Reassigning it takes the same amount back first.</p>
      {loadError && <div>
        <p className="form-error" role="alert">{loadError}</p>
        <button type="button" className="ghost-button" onClick={refresh}>Retry treasure list</button>
      </div>}
      {!entries && !loadError && <p role="status">Loading party treasure…</p>}
      {entries?.length === 0 && <p className="muted">No encounter treasure has been recorded.</p>}
      {entries && entries.length > 0 && <ul className="party-loot-list">
        {entries.map((entry) => <LootRow key={entry.messageId} entry={entry} characters={characters}
          canAssign={isDm} disabled={!live || Boolean(loadError)} onAssign={async (characterId, revision) => {
            await api.assignLoot(token, entry.messageId, characterId, revision);
          }} onSettled={refresh} />)}
      </ul>}
    </section>
  );
}

function LootRow({ entry, characters, canAssign, disabled, onAssign, onSettled }: {
  entry: PartyLootEntry;
  characters: Character[];
  canAssign: boolean;
  disabled: boolean;
  onAssign: (characterId: string | null, revision: number) => Promise<void>;
  onSettled: () => void;
}) {
  const [selection, setSelection] = useState<{ id: string; revision: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = selection?.revision === entry.revision ? selection.id : "";

  async function assign(characterId: string | null) {
    setSaving(true);
    setError(null);
    try {
      await onAssign(characterId, entry.revision);
      setSelection(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn’t update the assignment.");
    } finally {
      setSaving(false);
      onSettled();
    }
  }

  return (
    <li className="party-loot-entry">
      <svg className="loot-coins" viewBox="0 0 48 40" aria-hidden="true">
        <path d="M3 19v13c0 8 28 8 28 0V19" fill="#855427" stroke="#e3bd77"/>
        <path d="M3 24c0 8 28 8 28 0M3 28c0 8 28 8 28 0" fill="none" stroke="#e3bd77"/>
        <ellipse cx="17" cy="19" rx="14" ry="6" fill="#f4cf85"/>
        <circle cx="31" cy="15" r="13" fill="#a67938" stroke="#f4cf85" strokeWidth="3"/>
        <path d="M31 6l6 9-6 9-6-9Z" fill="#f4cf85"/>
      </svg>
      <p><strong>{treasureValue(entry.silverValue)}</strong> · {entry.recipient ? `Assigned to ${entry.recipient}` : "Unclaimed"}</p>
      <time className="muted small" dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString()}</time>
      {canAssign && <form className="party-loot-actions" onSubmit={(event) => {
        event.preventDefault();
        if (picked && !saving && !disabled) void assign(picked);
      }}>
        <label className="field">
          <span>Give to</span>
          <select value={picked} disabled={disabled || saving || !characters.length}
            onChange={(event) => setSelection({ id: event.target.value, revision: entry.revision })}>
            <option value="">Choose a hero</option>
            {characters.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <button type="submit" className="ghost-button" disabled={disabled || saving || !picked}>Assign treasure</button>
        {entry.recipient && <button type="button" className="ghost-button" disabled={disabled || saving}
          onClick={() => void assign(null)}>Mark unclaimed</button>}
      </form>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
