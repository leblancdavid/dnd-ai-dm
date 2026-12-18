import { useEffect, useState, type FormEvent } from "react";
import ActionIcon, { spellSymbol } from "./ActionIcon";
import { type Character, type SpellKey } from "@dnd/shared";
import {
  SPELLS,
  cantripLimit,
  classCantripOptions,
  blastInvocationActive,
  spellForCaster,
  characterSpells,
  prepareCapFor,
  preparationMinutes,
  selectableSpellsFor,
  alwaysPreparedSpells,
  pactTomeCantrips,
  learnsSpells,
  spellbookLimit,
  validSpellbook,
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
  const alwaysPrepared = alwaysPreparedSpells(character);
  const tome = pactTomeCantrips(character);
  const cap = prepareCapFor(character);
  const cantripCap = cantripLimit(character.className, character.level);
  const availableCantrips = classCantripOptions(character).map(spell => spellForCaster(character, spell));
  const requiresBlast = blastInvocationActive(character);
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
  const [additions, setAdditions] = useState<SpellKey[]>([]);
  const wizard = character.className === "wizard";
  const learned = character.supplies?.learnedAtLevel;
  const known = learnsSpells(character.className);
  const minutes = preparationMinutes(character, selected);
  const locked = character.supplies?.preparation === "spent";
  const book = character.supplies?.spellbook ?? [];
  const nextBook = [...new Set([...book, ...selected, ...additions])];
  const bookValid = !wizard || validSpellbook(character, nextBook);
  const removed = character.preparedSpells.filter((key) => !selected.includes(key)).length;
  const replacement = learned && character.level > learned ? 1 : 0;
  const knownValid = !learned || (removed <= replacement && selected.length >= character.preparedSpells.length);
  const [selectedCantrips, setSelectedCantrips] = useState<SpellKey[]>(() => cantrips.map(({ key }) => key));
  const [saving, setSaving] = useState(false);

  // State events can bring a new spell list or leave an in-progress selection alone.
  const preparedKeys = character.preparedSpells.join(",");
  useEffect(() => {
    setSelected(initial());
    setAdditions([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, character.level, cap, preparedKeys, character.divineDomain, character.martialTraining?.archetype, character.supplies?.landCircle?.terrain]);
  useEffect(() => {
    setSelectedCantrips(cantrips.map(({ key }) => key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, cantripKeys, requiresBlast]);

  const toggle = (key: SpellKey) => {
    setSelected((current) =>
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : current.length < cap
          ? [...current, key]
          : current,
    );
  };

  const valid = knownValid && bookValid && selected.length <= cap && (cap === 0 || selected.length > 0) &&
    (availableCantrips.length === 0 || selectedCantrips.length > 0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      await api.prepareSpells(token, character.id, {
        spells: selected,
        ...(wizard && { additions }),
        ...(selectedCantrips.length > 0 && { cantrips: selectedCantrips }),
      });
      setAdditions([]);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (cap <= 0 && availableCantrips.length === 0 && alwaysPrepared.length === 0) {
    return (
      <p className="muted small">
        No leveled spells are available to prepare yet.
      </p>
    );
  }

  return (
    <form className="prepared-panel" onSubmit={(event) => void submit(event)}>
      <p className="muted small">
        {known ? "Learn" : "Prepare"} {selected.length}/{cap} leveled spells. {known
          ? !learned ? "Saving confirms these choices. You may replace one spell when you level up."
            : replacement ? "You can replace one known spell this level." : "You can fill open slots. Replacement unlocks at your next level."
          : locked ? "Finish a long rest to change this list."
          : character.supplies?.preparation ? `One list change available. Preparation takes ${minutes} minutes.`
          : "Saving confirms the initial list. Change it after a long rest."}
      </p>
      {!knownValid && <p role="alert">Keep your existing spells or swap up to {replacement} this level.</p>}
      {wizard && <fieldset>
        <legend>Spellbook ({nextBook.length - (character.supplies?.copiedSpells?.length ?? 0)}/{spellbookLimit(character.level)} free picks)</legend>
        <p className="small">Saving permanently records prepared spells and additions. You can cast recorded rituals without preparing them.</p>
        <p className="small">{book.map((key) => SPELLS[key].name).join(", ") || "No spells recorded yet."}</p>
        <label className="field">Add without preparing
          <select value="" onChange={(event) => setAdditions([...additions, event.target.value as SpellKey])}>
            <option value="" disabled>Choose a spell</option>
            {options.filter(({ key }) => !nextBook.includes(key)).map(({ key, name }) =>
              <option key={key} value={key} disabled={!validSpellbook(character, [...nextBook, key])}>{name}</option>)}
          </select>
        </label>
        {additions.map((key) => <button className="ghost-button" key={key} type="button"
          onClick={() => setAdditions(additions.filter((entry) => entry !== key))}>Remove {SPELLS[key].name}</button>)}
        {!bookValid && <p role="alert">Choose up to six first-level spells plus two per level gained, available at that level.</p>}
      </fieldset>}
      {alwaysPrepared.length > 0 && <p className="muted small">Always prepared ({character.className === "paladin" ? "Oath of Devotion"
        : character.className === "druid" ? "Circle of the Land" : "Life Domain"}): {alwaysPrepared.map(({ name }) => name).join(", ")}.</p>}
      {tome.length > 0 && <p className="muted small">Book of Shadows (bonus cantrips): {tome.map(key => SPELLS[key].name).join(", ")}.</p>}

      {availableCantrips.length > 0 && (
        <fieldset>
          <legend className="prepared-label">Cantrips ({selectedCantrips.length}/{cantripCap})</legend>
          <p className="small">Saving makes these choices permanent. New choices unlock at levels 4 and 10.</p>
          <div className="prepared-grid">
            {availableCantrips.map((spell) => {
              const checked = selectedCantrips.includes(spell.key);
              return (
                <div key={spell.key} className={`prepared-option${checked ? " chosen" : ""}`}>
                  <label>
                    <input type="checkbox" checked={checked} disabled={character.cantrips && cantrips.some(({ key }) => key === spell.key)
                      || (spell.key === "eldritch_blast" && requiresBlast)
                      || (!checked && selectedCantrips.length >= cantripCap)}
                      onChange={() => setSelectedCantrips((current) => checked
                        ? current.filter((key) => key !== spell.key) : [...current, spell.key])} />
                    <span className="prepared-name"><ActionIcon kind={spellSymbol(spell)} />{spell.name}</span>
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
                    disabled={locked || (!checked && selected.length >= cap)}
                  />
                  <span className="prepared-name"><ActionIcon kind={spellSymbol(spell)} />{spell.name}</span>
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
        {saving ? "Saving…" : known ? "Learn spells" : "Prepare spells"}
      </button>
    </form>
  );
}
