import { useState } from "react";
import { characterSupplies, DamageTypeSchema, type Character, type SpellKey, type UseSuppliesInput } from "@dnd/shared";
import { arcanumOptions, mysticArcanumSpells, SPELLS } from "@dnd/rules-engine";

export default function WarlockChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [choices, setChoices] = useState<Record<number, SpellKey>>({});
  const supplies = characterSupplies(character);
  const { revision, fiendPatron, fiendResistance, resistanceChosen } = supplies;
  const [damageType, setDamageType] = useState(fiendResistance ?? "fire" as const);
  const ranks = mysticArcanumSpells(character);
  return <details className="sheet-supplies">
    <summary>Warlock · Patron and Mystic Arcanum</summary>
    <fieldset disabled={disabled || !character.hp} className="combat-action-fields">
      <legend>{fiendPatron ? "The Fiend" : "Otherworldly patron"}</legend>
      <p className="small">The Fiend adds ten spells to your class list as you level. Dark One’s Blessing grants temporary HP
        when you reduce a hostile creature to 0 HP.</p>
      {!fiendPatron ? <button type="button" className="ghost-button"
        onClick={() => onUse({ kind: "fiend-patron", revision })}>Choose the Fiend permanently</button> :
        <p className="small">Dark One’s Blessing: {supplies.fiendHp ?? 0} temporary HP</p>}
      {fiendPatron && character.level >= 10 && <>
        <p className="small">Fiendish Resilience: {fiendResistance ?? "not chosen"}. Choose once after each rest.</p>
        {!resistanceChosen && <><label className="field">Damage type
          <select value={damageType} onChange={(event) => setDamageType(DamageTypeSchema.parse(event.target.value))}>
            {DamageTypeSchema.options.map((type) => <option key={type}>{type}</option>)}
          </select></label>
          <button type="button" className="ghost-button" onClick={() => onUse({ kind: "fiend-resistance", revision, damageType })}>
            Resist {damageType}
          </button></>}
      </>}
    </fieldset>
    {ranks.length > 0 && <p className="small">Each arcanum is usable once per long rest without a Pact slot.
      Keep the default or permanently choose a spell at each rank. Spent ranks must recover first.</p>}
    {ranks.map(({ key, level }) => {
      const choice = choices[level] ?? key;
      const spent = supplies.arcanumSpent?.includes(level);
      return <fieldset key={level} className="combat-action-fields" disabled={disabled || !character.hp || spent}>
        <legend>Mystic Arcanum {level} · {spent ? "spent" : "available"}</legend>
        {supplies.arcana?.includes(key) ? <p>{SPELLS[key].name} · chosen</p> : <>
          <label className="field">Level {level} spell
            <select value={choice} onChange={(event) => setChoices({ ...choices, [level]: event.target.value as SpellKey })}>
              {arcanumOptions(level).map((spell) => <option key={spell.key} value={spell.key}>{spell.name}</option>)}
            </select>
          </label>
          <p className="small">{SPELLS[choice].description}</p>
          <button type="button" className="ghost-button" onClick={() => onUse({ kind: "choose-arcanum", spell: choice, revision })}>
            Permanently choose {SPELLS[choice].name}
          </button>
        </>}
      </fieldset>;
    })}
  </details>;
}
