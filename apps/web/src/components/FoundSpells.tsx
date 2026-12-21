import { useState } from "react";
import { useConfirmation } from "./PromptDialog";
import { characterSupplies, type Character, type UseSuppliesInput } from "@dnd/shared";
import { hasBookOfAncientSecrets, maxSpellLevelFor, preparableSpellsFor, SPELLS, spellCopyCost, tomeRitualOptions } from "@dnd/rules-engine";

interface Props {
  character: Character;
  disabled: boolean;
  onUse: (input: UseSuppliesInput) => void;
}

export function GrantWrittenSpell({ character, disabled, onUse }: Props) {
   const { ask, dialog } = useConfirmation();
   const [selection, setSelection] = useState("");
   const [scroll, setScroll] = useState(false);
   const { revision, spellbook, ancientRituals, foundSpells, pactTome, spellbookLost, shadowsLost } = characterSupplies(character);
   if (spellbookLost || shadowsLost) return null;
  const tome = hasBookOfAncientSecrets(character);
  const book = tome ? ancientRituals : spellbook;
  const options = (tome ? tomeRitualOptions(9) : preparableSpellsFor("wizard", 20))
    .filter(({ key }) => !book?.includes(key) && !foundSpells?.includes(key))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const spell = options.find(({ key }) => key === selection);
  return <details className="panel">
    <summary>{tome ? "Found ritual" : "Found spellbook"} · {character.name}</summary>
    <label className="field">Written spell available to copy
      <select value={spell?.key ?? ""} onChange={(event) => setSelection(event.target.value)}>
        <option value="" disabled>Choose spell</option>
        {options.map(({ key, level, name }) => <option key={key} value={key}>{level} · {name}</option>)}
      </select>
    </label>
     <label><input type="checkbox" checked={scroll} onChange={event => setScroll(event.target.checked)} /> Spell scroll (Arcana check to copy)</label>
     <button type="button" className="ghost-button" disabled={disabled || !spell || !character.hp}
       onClick={() => spell && onUse({ kind: "found-spell", revision, spell: spell.key, ...(scroll && { scroll: true }) })}>Grant access</button>
     {dialog}
     {(spellbook || pactTome) && <button type="button" className="ghost-button" disabled={disabled}
       onClick={() => ask("Record lost book", `Record the loss of ${character.name}’s ${pactTome ? "Book of Shadows" : "spellbook"}?`,
         () => onUse({ kind: "lose-book", revision }))}>Record lost book</button>}
  </details>;
}

export function CopyWrittenSpell({ character, disabled, onUse }: Props) {
   const { revision, spellbook, foundSpells, foundSpellScrolls, spellbookLost, shadowsLost, copper = 0 } = characterSupplies(character);
   if (spellbookLost || shadowsLost) return <button type="button" className="ghost-button" disabled={disabled || !character.hp}
     onClick={() => onUse({ kind: "replace-book", revision })}>
     {shadowsLost ? "Replace Book of Shadows · one-hour ceremony" : "Replace spellbook from prepared spells · 10 gp and 1 hour per spell level"}
   </button>;
  if (!foundSpells) return null;
  const tome = hasBookOfAncientSecrets(character);
  const maxLevel = tome ? Math.ceil(character.level / 2) : maxSpellLevelFor("wizard", character.level);
  const ready = tome || Boolean(spellbook);
  return <details>
    <summary>Copy found spells</summary>
    {!ready && <p>{character.className === "warlock" ? "Learn Book of Ancient Secrets to copy rituals." : "Save your initial spellbook in spell preparation first."}</p>}
    {foundSpells.map((spell) => {
      const { name, level } = SPELLS[spell];
      const cost = spellCopyCost(character, SPELLS[spell]);
      const locked = level > maxLevel;
      return <button key={spell} type="button" className="ghost-button"
        disabled={disabled || !character.hp || !ready || locked || copper < cost.copper}
        onClick={() => onUse({ kind: "copy-spell", revision, spell })}>
         Copy {name} · {cost.copper / 100} gp · {cost.minutes / 60} {cost.minutes === 60 ? "hour" : "hours"}
         {foundSpellScrolls?.includes(spell) && ` · Arcana DC ${10 + level}`}{locked && ` · Requires rank ${level}`}
      </button>;
    })}
  </details>;
}
