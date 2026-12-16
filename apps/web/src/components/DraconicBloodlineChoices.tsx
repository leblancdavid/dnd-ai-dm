import { useState } from "react";
import { characterSupplies, DragonAncestrySchema, DRAGON_ANCESTRIES, type Character, type DragonAncestry, type UseSuppliesInput } from "@dnd/shared";

export function DraconicBloodlineField({ dragon, onChange }: {
  dragon?: DragonAncestry; onChange: (dragon?: DragonAncestry) => void;
}) {
  return <label className="field">
    <span>Sorcerer dragon ancestor (permanent)</span>
    <select value={dragon ?? ""} onChange={event => onChange(DragonAncestrySchema.safeParse(event.target.value).data)}>
      <option value="">Choose later</option>
      {DRAGON_ANCESTRIES.map(key => <option key={key} value={key}>{key[0].toUpperCase() + key.slice(1)}</option>)}
    </select>
  </label>;
}

export default function DraconicBloodlineChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [dragon, setDragon] = useState<DragonAncestry>();
  const { draconicBloodline, revision } = characterSupplies(character);
  return <details className="sheet-supplies">
    <summary>Draconic Bloodline</summary>
    <p className="small">Gain 1 HP per sorcerer level and an Armor Class of 13 + Dexterity modifier when you aren’t wearing armor. You learn Draconic.</p>
    {draconicBloodline ? <p className="small">Dragon ancestor: {draconicBloodline}.</p> :
      <fieldset disabled={disabled || !character.hp} className="combat-action-fields">
        <legend>Choose a dragon ancestor</legend>
        <DraconicBloodlineField dragon={dragon} onChange={setDragon} />
        <button type="button" className="ghost-button" disabled={!dragon}
          onClick={() => dragon && onUse({ kind: "draconic-bloodline", dragon, revision })}>Choose Draconic Bloodline</button>
      </fieldset>}
  </details>;
}
