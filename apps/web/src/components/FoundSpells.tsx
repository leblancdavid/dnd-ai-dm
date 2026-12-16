import { useState } from "react";
import { characterSupplies, type Character, type UseSuppliesInput } from "@dnd/shared";
import { maxSpellLevelFor, preparableSpellsFor, SPELLS, spellCopyCost } from "@dnd/rules-engine";

interface Props {
  character: Character;
  disabled: boolean;
  onUse: (input: UseSuppliesInput) => void;
}

export function GrantWrittenSpell({ character, disabled, onUse }: Props) {
  const [selection, setSelection] = useState("");
  const { revision, spellbook, foundSpells } = characterSupplies(character);
  const options = preparableSpellsFor("wizard", 20)
    .filter(({ key }) => !spellbook?.includes(key) && !foundSpells?.includes(key))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const spell = options.find(({ key }) => key === selection);
  return <details className="panel">
    <summary>Found spellbook · {character.name}</summary>
    <label className="field">Written spell available to copy
      <select value={spell?.key ?? ""} onChange={(event) => setSelection(event.target.value)}>
        <option value="" disabled>Choose spell</option>
        {options.map(({ key, level, name }) => <option key={key} value={key}>{level} · {name}</option>)}
      </select>
    </label>
    <button type="button" className="ghost-button" disabled={disabled || !spell || !character.hp}
      onClick={() => spell && onUse({ kind: "found-spell", revision, spell: spell.key })}>Grant access</button>
  </details>;
}

export function CopyWrittenSpell({ character, disabled, onUse }: Props) {
  const { revision, spellbook, foundSpells, copper = 0 } = characterSupplies(character);
  if (!foundSpells) return null;
  return <details>
    <summary>Copy found spells</summary>
    {!spellbook && <p>Save your initial spellbook in spell preparation first.</p>}
    {foundSpells.map((spell) => {
      const { name, level } = SPELLS[spell];
      const cost = spellCopyCost(character, SPELLS[spell]);
      const locked = level > maxSpellLevelFor("wizard", character.level);
      return <button key={spell} type="button" className="ghost-button"
        disabled={disabled || !character.hp || !spellbook || locked || copper < cost.copper}
        onClick={() => onUse({ kind: "copy-spell", revision, spell })}>
        Copy {name} · {cost.copper / 100} gp · {cost.minutes / 60} {cost.minutes === 60 ? "hour" : "hours"}{locked && ` · Requires rank ${level}`}
      </button>;
    })}
  </details>;
}
