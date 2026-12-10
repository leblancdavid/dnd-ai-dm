import { useState, type FormEvent } from "react";
import type { Character } from "@dnd/shared";
import { api } from "../api";
import { ANCESTRIES } from "../ancestries";

interface Props {
  token: string;
  character: Character;
  onSaved: (character: Character) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function CharacterEditor({
  token,
  character,
  onSaved,
  onCancel,
  onError,
}: Props) {
  const [name, setName] = useState(character.name);
  const [ancestry, setAncestry] = useState(character.ancestry);
  const [backstory, setBackstory] = useState(character.backstory);
  const [notes, setNotes] = useState(character.notes);
  const [saving, setSaving] = useState(false);

  const dirty =
    name.trim() !== character.name ||
    ancestry.trim() !== character.ancestry ||
    backstory.trim() !== character.backstory ||
    notes.trim() !== character.notes;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !ancestry.trim() || saving) return;
    setSaving(true);
    try {
      const updated = await api.updateCharacter(token, character.id, {
        name: name.trim(),
        ancestry: ancestry.trim(),
        backstory: backstory.trim(),
        notes: notes.trim(),
      });
      onSaved(updated);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="character-editor" onSubmit={(event) => void submit(event)}>
      <div className="field-grid">
        <label className="field">
          <span>Name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>Ancestry</span>
          <input
            value={ancestry}
            onChange={(event) => setAncestry(event.target.value)}
            list="editor-ancestry-options"
            readOnly={!!character.lineage}
            maxLength={60}
            required
          />
          <datalist id="editor-ancestry-options">
            {ANCESTRIES.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </label>
      </div>

      <label className="field">
        <span>Backstory</span>
        <textarea
          value={backstory}
          onChange={(event) => setBackstory(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="A debt, a vow, a name you left behind…"
        />
      </label>

      <label className="field">
        <span>Notes</span>
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
          maxLength={2000}
          placeholder="Goals, bonds, injuries, loot…"
        />
      </label>

      <p className="muted small">
        Class and level are set by the rules engine. Ability score increases are
        chosen through the level-up panel when one is available.
      </p>

      <div className="editor-actions">
        <button
          type="submit"
          className="primary-button"
          disabled={saving || !dirty || !name.trim() || !ancestry.trim()}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
