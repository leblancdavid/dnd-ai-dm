import { useEffect, useState, type FormEvent } from "react";
import { type Character, type SpellKey } from "@dnd/shared";
import {
  SPELLS,
  cantripsFor,
  prepareCapFor,
  preparableSpellsFor,
} from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  character: Character;
  onPrepared: (character: Character) => void;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function PreparedSpellsPanel({
  token,
  character,
  onPrepared,
  onError,
}: Props) {
  const options = preparableSpellsFor(character.className, character.level);
  const cap = prepareCapFor(character);
  const cantrips = cantripsFor(character.className, character.level);

  const initial = () => {
    const valid = character.preparedSpells.filter((key) =>
      options.some((spell) => spell.key === key),
    );
    return valid.length > 0
      ? valid
      : options.slice(0, cap).map((spell) => spell.key);
  };

  const [selected, setSelected] = useState<SpellKey[]>(initial);
  const [saving, setSaving] = useState(false);

  // Reset whenever the character or their spell list changes underneath us.
  useEffect(() => {
    setSelected(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, character.level, character.asiTaken]);

  const toggle = (key: SpellKey) => {
    setSelected((current) =>
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : current.length < cap
          ? [...current, key]
          : current,
    );
  };

  const valid = selected.length <= cap && selected.length > 0 && cap > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const updated = await api.prepareSpells(token, character.id, {
        spells: selected,
      });
      onPrepared(updated);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (cap <= 0) {
    return (
      <p className="muted small">
        No leveled spells are available to prepare yet.
      </p>
    );
  }

  return (
    <form className="prepared-panel" onSubmit={(event) => void submit(event)}>
      <p className="muted small">
        Prepare {selected.length}/{cap} leveled spells. Cantrips are always
        available. Spells can be changed outside combat.
      </p>

      {cantrips.length > 0 && (
        <div className="prepared-cantrips">
          <span className="prepared-label">Cantrips</span>
          <p className="spell-list">
            {cantrips.map((spell) => (
              <span
                key={spell.key}
                className="spell-chip spell-level-0"
                title={`${spell.range} · ${spell.description}`}
              >
                {spell.name}
              </span>
            ))}
          </p>
        </div>
      )}

      <div className="prepared-grid">
        {options.map((spell) => {
          const checked = selected.includes(spell.key);
          return (
            <label
              key={spell.key}
              className={`prepared-option${checked ? " chosen" : ""}`}
              title={`${spell.school} · ${spell.range} · ${spell.description}`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(spell.key)}
                disabled={!checked && selected.length >= cap}
              />
              <span className="prepared-name">{spell.name}</span>
              <span className="prepared-level">L{spell.level}</span>
            </label>
          );
        })}
      </div>

      <p className="muted small">
        {selected.length > 0
          ? selected.map((key) => SPELLS[key]?.name ?? key).join(", ")
          : "Choose at least one spell."}
      </p>

      <button
        type="submit"
        className="primary-button"
        disabled={!valid || saving}
      >
        {saving ? "Preparing…" : "Prepare spells"}
      </button>
    </form>
  );
}
