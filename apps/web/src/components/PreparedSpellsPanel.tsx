import { useEffect, useState, type FormEvent } from "react";
import { type Character, type SpellKey } from "@dnd/shared";
import {
  SPELLS,
  cantripLimit,
  cantripOptions,
  characterSpells,
  prepareCapFor,
  selectableSpellsFor,
  domainSpellsFor,
} from "@dnd/rules-engine";
import { api } from "../api";
import { SpellHelp } from "./RuleHelp";

interface Props {
  token: string;
  character: Character;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function PreparedSpellsPanel({
  token,
  character,
  onError,
}: Props) {
  const options = selectableSpellsFor(character);
  const domain = domainSpellsFor(character);
  const cap = prepareCapFor(character);
  const cantripCap = cantripLimit(character.className, character.level);
  const availableCantrips = cantripOptions(character.className, character.lineage);
  const cantrips = characterSpells(character).filter(({ key, level }) =>
    level === 0 && availableCantrips.some((spell) => spell.key === key));
  const cantripKeys = cantrips.map(({ key }) => key).join(",");

  const initial = () => {
    const valid = character.preparedSpells.filter((key) =>
      options.some((spell) => spell.key === key),
    );
    return valid.length > 0
      ? valid
      : options.slice(0, cap).map((spell) => spell.key);
  };

  const [selected, setSelected] = useState<SpellKey[]>(initial);
  const [selectedCantrips, setSelectedCantrips] = useState<SpellKey[]>(() => cantrips.map(({ key }) => key));
  const [saving, setSaving] = useState(false);

  // State events can bring a new spell list or leave an in-progress selection alone.
  const preparedKeys = character.preparedSpells.join(",");
  useEffect(() => {
    setSelected(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, character.level, cap, preparedKeys, character.divineDomain]);
  useEffect(() => {
    setSelectedCantrips(cantrips.map(({ key }) => key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, cantripKeys]);

  const toggle = (key: SpellKey) => {
    setSelected((current) =>
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : current.length < cap
          ? [...current, key]
          : current,
    );
  };

  const valid = selected.length <= cap && (cap === 0 || selected.length > 0) &&
    (availableCantrips.length === 0 || selectedCantrips.length > 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      await api.prepareSpells(token, character.id, {
        spells: selected,
        ...(selectedCantrips.length > 0 &&
          (selectedCantrips.length !== cantrips.length || cantrips.some(({ key }) => !selectedCantrips.includes(key))) &&
          { cantrips: selectedCantrips }),
      });
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (cap <= 0 && availableCantrips.length === 0 && domain.length === 0) {
    return (
      <p className="muted small">
        No leveled spells are available to prepare yet.
      </p>
    );
  }

  return (
    <form className="prepared-panel" onSubmit={(event) => void submit(event)}>
      <p className="muted small">
        Prepare {selected.length}/{cap} leveled spells. Selections can be changed outside combat.
      </p>
      {domain.length > 0 && <p className="muted small">Always prepared (Life Domain): {domain.map(({ name }) => name).join(", ")}.</p>}

      {availableCantrips.length > 0 && (
        <fieldset>
          <legend className="prepared-label">Cantrips ({selectedCantrips.length}/{cantripCap})</legend>
          <div className="prepared-grid">
            {availableCantrips.map((spell) => {
              const checked = selectedCantrips.includes(spell.key);
              return (
                <div key={spell.key} className={`prepared-option${checked ? " chosen" : ""}`}>
                  <label>
                    <input type="checkbox" checked={checked} disabled={!checked && selectedCantrips.length >= cantripCap}
                      onChange={() => setSelectedCantrips((current) => checked
                        ? current.filter((key) => key !== spell.key) : [...current, spell.key])} />
                    <span className="prepared-name">{spell.name}</span>
                  </label>
                  <SpellHelp spell={spell} />
                </div>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="prepared-label">Leveled spells</legend>
        <div className="prepared-grid">
          {options.map((spell) => {
            const checked = selected.includes(spell.key);
            return (
              <div key={spell.key} className={`prepared-option${checked ? " chosen" : ""}`}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(spell.key)}
                    disabled={!checked && selected.length >= cap}
                  />
                  <span className="prepared-name">{spell.name}</span>
                  <span className="prepared-level">L{spell.level}</span>
                </label>
                <SpellHelp spell={spell} />
              </div>
            );
          })}
        </div>
      </fieldset>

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
