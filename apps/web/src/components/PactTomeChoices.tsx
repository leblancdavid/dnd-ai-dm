import { useState } from "react";
import { characterSupplies, type Character, type SpellKey, type UseSuppliesInput } from "@dnd/shared";
import { pactTomeCantrips, SPELLS, tomeCantripOptions } from "@dnd/rules-engine";
import { SpellHelp } from "./RuleHelp";

export default function PactTomeChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [picks, setPicks] = useState<(SpellKey | undefined)[]>([undefined, undefined, undefined]);
  const tome = pactTomeCantrips(character);
  const options = tomeCantripOptions(character).sort((first, second) => first.name.localeCompare(second.name));
  const [first, second, third] = picks.map(key => options.find(spell => spell.key === key)?.key);

  return <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
    <legend>Pact of the Tome</legend>
    <p className="small">Choose three bonus cantrips from any class for your Book of Shadows. You cast them with Charisma.</p>
    {tome.length ? <ul>{tome.map(key => <li key={key}>{SPELLS[key].name} <SpellHelp spell={SPELLS[key]} /></li>)}</ul> :
      <>
        {[first, second, third].map((pick, index) => <label className="field" key={index}>Tome cantrip {index + 1}
          <select value={pick ?? ""} onChange={event => {
            const selected = options.find(spell => spell.key === event.target.value)?.key;
            setPicks(picks.map((previous, position) => position === index ? selected : previous));
          }}>
            <option value="">Choose a cantrip</option>
            {options.map(spell => <option key={spell.key} value={spell.key}
              disabled={spell.key !== pick && picks.includes(spell.key)}>{spell.name}</option>)}
          </select>
        </label>)}
        <button type="button" className="ghost-button" disabled={!first || !second || !third}
          onClick={() => first && second && third && onUse({ kind: "pact-tome", revision: characterSupplies(character).revision,
            cantrips: [first, second, third] })}>Choose Pact of the Tome permanently</button>
      </>}
  </fieldset>;
}
